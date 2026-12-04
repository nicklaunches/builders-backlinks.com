import { and, eq, gte, inArray, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { exchangeLinks, exchangeMatches, exchangeSites } from "@/lib/db/schema";
import { isAuthorizedCron } from "@/lib/email/cron-auth";
import {
    notifyLinkRemoved,
    notifyLinkVerified,
    notifyMatchExpired,
    notifyMatchWaiting,
    notifyPlacementPending,
} from "@/lib/email/notify";
import { GIVE_UP_AFTER_CHECKS, OPEN_MATCH_STATES, UNDECIDED_MATCH_STATES, nextCheckAt } from "@/lib/exchange";
import { errorDetail } from "@/lib/log";
import { sweepRateLimits } from "@/lib/rate-limit";
import { briefFor } from "@/lib/services/links";
import { autoPair, previewPair } from "@/lib/services/matches";
import { verifyLink } from "@/lib/verify";

/**
 * @file The daily maintenance run: expire stale matches, re-pair the idle pool,
 * then recheck links.
 *
 * Three jobs, all time-based, all cheap, so they share one trigger rather than
 * spending a cron slot each. The order is not arbitrary and should not be
 * shuffled: expiry frees sites back into the pool, the re-pair pass then picks
 * them up in the same run, and only then does the slow link crawling start. Each
 * is unrelated to the next; see the comment on each for why it exists.
 *
 * The re-pair pass is the newest and the one with the least obvious reason to be
 * here. It exists because `autoPair` used to be reachable only at the instant a
 * site was approved, so a site that missed that instant was never reconsidered
 * by anything. That is not theoretical: it had silently stranded 26 of 33 active
 * sites by 2026-08-06. Pairing needed a heartbeat, and this file is where the
 * daily heartbeat already was.
 *
 * Before the link crawl it also sweeps expired `rate_limits` windows, which
 * nothing else deletes (`lib/rate-limit.ts`).
 *
 * Two mail passes ride along after the re-pair: the placement nudge for agreed
 * matches still missing a link, and the last call for half-accepted matches
 * under 48 hours from expiry. Both stamp a column on the match so a nightly run
 * cannot mail nightly.
 *
 * The recheck loop proper: day 7, day 30, then monthly for a live link, and a
 * tighter retry for one that is `promised` or `missing`. The schedule itself
 * lives in `nextCheckAt` (`lib/exchange.ts`), which is where the reasoning about
 * anchoring on the last check rather than the first sighting is written down.
 *
 * This is the half of the promise nobody else in the category makes. Verifying
 * a link the day it goes in is easy and most competitors do some version of it.
 * Noticing six weeks later that it quietly came down is the part that makes the
 * record worth anything, and it only works if this actually runs.
 *
 * BOTH OUTCOMES ARE REPORTED, and for a long time only one of them was. A link
 * confirmed live here is a link whose first report came back inconclusive, so
 * the last thing its two members heard was that we could not find it. Writing
 * `live` and staying quiet left that standing indefinitely. Confirmation is
 * mailed to both sides once, on the transition, and never again on the day 7 /
 * day 30 / monthly rechecks that follow.
 *
 * A REMOVAL IS NOT AN ACCUSATION. Links come down for ordinary reasons: a
 * redesign, a moved page, a CMS migration. Both sides are told, in those terms.
 * The member who lost the link usually did not mean to, and the member who lost
 * the benefit is the one who most needs to know.
 *
 * Inconclusive is not the same as removed. A crawl that fails (timeout, a block
 * page, a site briefly down) leaves the link alone and tries again next run.
 * Marking a live link removed because a fetch flaked would be the worst bug
 * this file could have: it would email two people to say someone broke a
 * promise they kept.
 */

export const maxDuration = 60;

/** Kept small so one run cannot exhaust the send quota or the function budget. */
const BATCH = 40;

/**
 * Idle sites considered per run by the re-pair pass.
 *
 * Lower than {@link BATCH} because pairing is the expensive half: each match
 * sends TWO `match-proposed` emails, and `autoPair` voids them onto `waitUntil`
 * rather than awaiting, so a large batch turns into a burst against an SES
 * account capped at fourteen sends a second. Twenty-five idle sites is at most
 * twelve matches and twenty-four sends, which clears comfortably.
 */
const PAIR_BATCH = 25;

export async function GET(request: Request) {
    if (!isAuthorizedCron(request)) {
        return NextResponse.json({ error: "unauthorized" }, { status: 403 });
    }

    const now = new Date();

    // Expire first. The weekly digest SKIPS anyone holding an open match, so an
    // unanswered proposal that never expires ends that member's digest for good.
    // Only the UNDECIDED states, never `agreed`: `expires_at` is stamped at
    // proposal and nothing moves it, so sweeping an agreement would close one
    // reached on the last day against a deadline that predates it.
    const expired = await db()
        .update(exchangeMatches)
        .set({ state: "expired", updatedAt: now })
        .where(and(inArray(exchangeMatches.state, [...UNDECIDED_MATCH_STATES]), lt(exchangeMatches.expiresAt, now)))
        .returning({
            id: exchangeMatches.id,
            siteAId: exchangeMatches.siteAId,
            siteBId: exchangeMatches.siteBId,
            category: exchangeMatches.category,
        });

    if (expired.length > 0) {
        console.log(`recheck: expired ${expired.length} match(es) past their deadline`);

        // One member's missing row must not abort the sweep, and the sweep is
        // what frees sites back into the pool for the re-pair pass below.
        try {
            const siteIds = [...new Set(expired.flatMap((m) => [m.siteAId, m.siteBId]))];
            const sites = await db().select().from(exchangeSites).where(inArray(exchangeSites.id, siteIds));
            const byId = new Map(sites.map((s) => [s.id, s]));

            for (const match of expired) {
                for (const id of [match.siteAId, match.siteBId]) {
                    const site = byId.get(id);
                    if (!site) continue;
                    void notifyMatchExpired({ site, category: match.category });
                }
            }
        } catch (err) {
            console.error(`recheck: expiry notifications failed: ${errorDetail(err)}`);
        }
    }

    // Re-pair the idle pool: the safety net for a site that failed to pair on
    // approval. Deliberately AFTER the expiry sweep, which returns a stale
    // match's two sites to the pool; the other order makes every freshly expired
    // site wait another day. Safe daily because a repeat call is silent.
    const dryRun = new URL(request.url).searchParams.get("dry") === "1";

    const idle = await db()
        .select()
        .from(exchangeSites)
        .where(
            and(
                eq(exchangeSites.status, "active"),
                notExists(
                    db()
                        .select({ one: sql`1` })
                        .from(exchangeMatches)
                        .where(
                            and(
                                or(
                                    eq(exchangeMatches.siteAId, exchangeSites.id),
                                    eq(exchangeMatches.siteBId, exchangeSites.id),
                                ),
                                inArray(exchangeMatches.state, [...OPEN_MATCH_STATES]),
                            ),
                        ),
                ),
            ),
        )
        // NULLS FIRST for the same reason every other sweep in this codebase asks
        // for it: a site that has never been matched has waited longest of all,
        // and an ascending sort in Postgres would bury exactly those.
        .orderBy(sql`${exchangeSites.lastMatchedAt} asc nulls first`)
        .limit(PAIR_BATCH);

    // A site paired earlier in this loop is no longer idle, whatever the query
    // said. PASSED DOWN AS WELL AS CHECKED HERE, and it must be both: checking
    // only at the top stops a site being the SUBJECT twice while leaving it free
    // to be CHOSEN twice. The dry run needs the hint — it writes nothing for
    // `selectPartner`'s own query to see.
    const spokenFor = new Set<string>();
    let paired = 0;
    let failed = 0;

    // Returned in the response, not just logged: an operator who has to dig
    // through Worker logs to read the rehearsal will skip the rehearsal. The
    // live run reports the same shape so the two are comparable.
    const pairs: { site: string; partner?: string; score?: number; matchId?: string; skipped?: string }[] = [];

    for (const site of idle) {
        if (spokenFor.has(site.id)) continue;

        // One site must not end the run: everything below this loop is the link
        // recheck, so a single failing pair would silently stop every link in
        // the batch from being verified that day. Isolate, log, keep going.
        try {
            if (dryRun) {
                const preview = await previewPair(site, spokenFor);
                console.log(
                    preview.ok
                        ? `recheck: [dry] would pair ${site.domain} with ${preview.partnerSite.domain} (score ${preview.score})`
                        : `recheck: [dry] no pair for ${site.domain} (${preview.reason})`,
                );
                if (preview.ok) {
                    spokenFor.add(site.id).add(preview.partnerSite.id);
                    paired++;
                    pairs.push({ site: site.domain, partner: preview.partnerSite.domain, score: preview.score });
                } else {
                    pairs.push({ site: site.domain, skipped: preview.reason });
                }
                continue;
            }

            const result = await autoPair(site, spokenFor);
            if (result.matched) {
                spokenFor
                    .add(site.id)
                    .add(result.match.siteAId === site.id ? result.match.siteBId : result.match.siteAId);
                paired++;
                pairs.push({ site: site.domain, matchId: result.match.id, score: result.match.score });
                console.log(`recheck: paired ${site.domain} (match ${result.match.id})`);
            } else {
                pairs.push({ site: site.domain, skipped: result.reason });
                console.log(`recheck: no pair for ${site.domain} (${result.reason})`);
            }
        } catch (err) {
            failed++;
            const detail = errorDetail(err);
            pairs.push({ site: site.domain, skipped: `threw: ${detail}` });
            console.error(`recheck: autoPair threw for ${site.domain}: ${detail}`);
        }
    }

    if (failed > 0) {
        console.error(`recheck: re-pair pass had ${failed} failure(s), see the lines above`);
    }

    if (idle.length > 0) {
        console.log(
            `recheck: ${dryRun ? "[dry] " : ""}re-pair pass looked at ${idle.length} idle site(s), paired ${paired}`,
        );
    }
    // A full batch means there is more backlog than one run can clear. Say so
    // rather than letting a silent cap read as "the pool is drained".
    if (idle.length === PAIR_BATCH) {
        console.log(`recheck: re-pair batch was full at ${PAIR_BATCH}, more idle sites remain for tomorrow`);
    }

    // Nudge agreed matches still missing a link — without this a member who
    // agreed and forgot hears nothing until the match vanishes. Only the side
    // that owes something is mailed, and `lastNudgedAt` is the high-water mark
    // stopping a nightly pass from mailing nightly.
    let nudged = 0;
    if (!dryRun) {
        try {
            nudged = await nudgePendingPlacements(now);
            if (nudged > 0) console.log(`recheck: nudged ${nudged} member(s) sitting on an unplaced link`);
        } catch (err) {
            console.error(`recheck: placement nudge pass failed: ${errorDetail(err)}`);
        }
    }

    // The waiting side's last call, once per match, under 48 hours from expiry.
    let lastCalls = 0;
    if (!dryRun) {
        try {
            lastCalls = await sendLastCalls(now);
            if (lastCalls > 0) console.log(`recheck: sent ${lastCalls} last call(s) on half-accepted matches`);
        } catch (err) {
            console.error(`recheck: last-call pass failed: ${errorDetail(err)}`);
        }
    }

    // Housekeeping, before the link crawl that can run into `maxDuration`. A
    // failure here costs disk only, so it is logged and the run goes on.
    let rateLimitsSwept = 0;
    if (!dryRun) {
        try {
            const sweep = await sweepRateLimits(now);
            rateLimitsSwept = sweep.deleted;
            if (sweep.full) console.log(`recheck: rate-limit sweep was full at ${sweep.deleted}, more remain`);
        } catch (err) {
            console.error(`recheck: rate-limit sweep failed: ${errorDetail(err)}`);
        }
    }

    // Oldest checked first, NULLS FIRST explicitly, or Postgres sorts the
    // never-checked links to the back. `promised` is in the set because an
    // inconclusive first report lands there. The second clause drops links
    // `nextCheckAt` gave up on and must be in the query: this ordering keeps
    // them at the front forever, so a JavaScript filter would still fetch them.
    const candidates = await db()
        .select()
        .from(exchangeLinks)
        .where(
            and(
                inArray(exchangeLinks.status, ["promised", "live", "missing"]),
                or(isNotNull(exchangeLinks.firstSeenAt), lt(exchangeLinks.checkCount, GIVE_UP_AFTER_CHECKS)),
            ),
        )
        .orderBy(sql`${exchangeLinks.lastCheckedAt} asc nulls first`)
        .limit(BATCH * 3);

    const due = candidates
        .filter((link) => {
            const at = nextCheckAt(link);
            return at === null ? false : at <= now;
        })
        .slice(0, BATCH);

    let checked = 0;
    let confirmed = 0;
    let removed = 0;
    let inconclusive = 0;

    for (const link of due) {
        if (!link.pageUrl) continue;

        const sites = await db()
            .select()
            .from(exchangeSites)
            .where(inArray(exchangeSites.id, [link.fromSiteId, link.toSiteId]));
        const hostSite = sites.find((s) => s.id === link.fromSiteId);
        const beneficiarySite = sites.find((s) => s.id === link.toSiteId);
        if (!hostSite || !beneficiarySite) continue;

        const result = await verifyLink({
            pageUrl: link.pageUrl,
            targetDomain: beneficiarySite.domain,
        });
        checked++;

        // Every branch below writes these three, so they are the base of each patch.
        const touched = {
            lastCheckedAt: now,
            checkCount: link.checkCount + 1,
            lastMessage: result.message,
            updatedAt: now,
        };

        if (result.error !== null) {
            // Inconclusive. Leave the status alone and try again next run.
            inconclusive++;
            await db().update(exchangeLinks).set(touched).where(eq(exchangeLinks.id, link.id));
            continue;
        }

        if (result.found) {
            // Whether this run is the first confirmation, read BEFORE the write
            // below overwrites the answer. It decides two things at once: whether
            // to stamp `firstSeenAt`, and whether anyone hears about this.
            const firstConfirmation = !link.firstSeenAt;

            // Stamp `firstSeenAt` on first confirmation, as `markLinkPlaced`
            // does. Leaving it null while moving to `live` is a trap:
            // `nextCheckAt` gives up on a link never confirmed live, so a
            // genuinely live one would drop out of the schedule. Filled only
            // when unset, so a later miss cannot move it.
            await db()
                .update(exchangeLinks)
                .set({
                    ...touched,
                    status: "live",
                    placement: result.placement,
                    rel: [...result.rel],
                    ...(firstConfirmation ? { firstSeenAt: now } : {}),
                })
                .where(eq(exchangeLinks.id, link.id));

            // Tell both sides on the transition to live: a link whose first
            // report was inconclusive lands `promised` and is confirmed here
            // days later, and without this the only email either party got was
            // "we could not confirm that link yet". Guarded on the FIRST
            // confirmation, since a live link is rechecked monthly forever.
            if (firstConfirmation) {
                const report = {
                    pageUrl: link.pageUrl,
                    targetDomain: beneficiarySite.domain,
                    hostDomain: hostSite.domain,
                    found: true,
                    inconclusive: false,
                    placement: result.placement,
                    rel: result.rel,
                    anchorText: result.anchorText,
                    sitewide: result.sitewide,
                    message: result.message,
                };
                void notifyLinkVerified({ ...report, site: hostSite, direction: "given" });
                void notifyLinkVerified({ ...report, site: beneficiarySite, direction: "received" });
                confirmed++;
            }
            continue;
        }

        // Confirmed absent. `removed` is reserved for a link that WAS live and
        // went away — the word the ledger and the email use, carrying a
        // `removedAt`. One never confirmed live has nothing to have been removed,
        // so it goes to `missing` and stays in the retry schedule.
        const wasLive = link.status === "live";
        await db()
            .update(exchangeLinks)
            .set(wasLive ? { ...touched, status: "removed", removedAt: now } : { ...touched, status: "missing" })
            .where(eq(exchangeLinks.id, link.id));

        if (wasLive) {
            removed++;
            // Nothing to decrement: standing is a COUNT over links that are
            // live right now (`services/standing.ts`), so writing `removed`
            // above has already changed it. The counter columns this used to
            // maintain are what issue #6 was about.
            void notifyLinkRemoved({
                matchId: link.matchId,
                hostSite,
                beneficiarySite,
                pageUrl: link.pageUrl,
                anchorText: link.anchorText,
                firstSeenAt: link.firstSeenAt,
                removedAt: now,
            });
        }
    }

    return NextResponse.json({
        expired: expired.length,
        repair: { dryRun, idle: idle.length, paired, failed, pairs },
        nudged,
        lastCalls,
        due: due.length,
        checked,
        confirmed,
        removed,
        inconclusive,
        rateLimitsSwept,
    });
}

/** Wait this long after agreement before the first nudge. */
const NUDGE_AFTER_DAYS = 3;
/** And this long between nudges, so the second lands around day 10. */
const NUDGE_EVERY_DAYS = 7;
/** After this long agreed, the weekly nudge drops to {@link NUDGE_SLOW_EVERY_DAYS}. */
const NUDGE_SLOW_AFTER_DAYS = 30;
/**
 * The slow cadence, which never stops.
 *
 * An agreed match no longer expires, so this mail is the only thing that keeps
 * a forgotten one visible — and holding one keeps BOTH sites out of the pool.
 * Stopping the nudge would leave them there silently. Monthly rather than
 * weekly because nothing is going to change on its own, and every send honours
 * the member's unsubscribe in `email/send.ts`.
 */
const NUDGE_SLOW_EVERY_DAYS = 30;
/** Matches considered per run, matching the restraint of {@link PAIR_BATCH}. */
const NUDGE_BATCH = 25;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Mails whoever owes a link on an agreed match, and stamps the match.
 *
 * A match leaves `agreed` only when BOTH directions are live, so every row this
 * finds has at least one side outstanding. Which side is decided per match from
 * the links actually recorded, and only that side hears about it: a nudge that
 * reaches the member who already placed reads as an accusation.
 *
 * @returns how many members were mailed.
 */
async function nudgePendingPlacements(now: Date): Promise<number> {
    const agreedBefore = new Date(now.getTime() - NUDGE_AFTER_DAYS * DAY_MS);
    const slowAfter = new Date(now.getTime() - NUDGE_SLOW_AFTER_DAYS * DAY_MS);
    const nudgedBefore = new Date(now.getTime() - NUDGE_EVERY_DAYS * DAY_MS);
    const slowNudgedBefore = new Date(now.getTime() - NUDGE_SLOW_EVERY_DAYS * DAY_MS);

    const due = await db()
        .select()
        .from(exchangeMatches)
        .where(
            and(
                eq(exchangeMatches.state, "agreed"),
                lt(exchangeMatches.agreedAt, agreedBefore),
                // Which cadence a match is on is decided by its age, not by a
                // counter: a month in, weekly mail about a link nobody is going
                // to place is noise the member did not ask for.
                or(
                    isNull(exchangeMatches.lastNudgedAt),
                    and(gte(exchangeMatches.agreedAt, slowAfter), lt(exchangeMatches.lastNudgedAt, nudgedBefore)),
                    and(lt(exchangeMatches.agreedAt, slowAfter), lt(exchangeMatches.lastNudgedAt, slowNudgedBefore)),
                ),
            ),
        )
        .limit(NUDGE_BATCH);

    if (due.length === 0) return 0;

    const siteIds = [...new Set(due.flatMap((m) => [m.siteAId, m.siteBId]))];
    const [sites, links] = await Promise.all([
        db().select().from(exchangeSites).where(inArray(exchangeSites.id, siteIds)),
        db()
            .select()
            .from(exchangeLinks)
            .where(
                inArray(
                    exchangeLinks.matchId,
                    due.map((m) => m.id),
                ),
            ),
    ]);
    const siteById = new Map(sites.map((s) => [s.id, s]));

    let sent = 0;
    for (const match of due) {
        const mine = links.filter((l) => l.matchId === match.id);
        const liveFrom = new Set(mine.filter((l) => l.status === "live").map((l) => l.fromSiteId));

        for (const [debtorId, creditorId] of [
            [match.siteAId, match.siteBId],
            [match.siteBId, match.siteAId],
        ]) {
            if (liveFrom.has(debtorId)) continue;

            const debtorSite = siteById.get(debtorId);
            const creditorSite = siteById.get(creditorId);
            if (!debtorSite || !creditorSite) continue;

            // The brief is built from the CREDITOR's site: the debtor links to
            // them, not to themselves. Same rule as `notifyMatchAgreed`.
            const brief = briefFor(creditorSite, { matchId: match.id });

            void notifyPlacementPending({
                matchId: match.id,
                debtorSite,
                creditorSite,
                targetUrl: brief.targetUrl,
                anchorOptions: brief.anchorOptions,
                partnerPlaced: liveFrom.has(creditorId),
            });
            sent++;
        }

        await db().update(exchangeMatches).set({ lastNudgedAt: now }).where(eq(exchangeMatches.id, match.id));
    }

    return sent;
}

/** The last call goes out once less than this remains before expiry. */
const LAST_CALL_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * Mails the waiting side of a half-accepted match that is about to lapse, and
 * stamps `waitingLastCallAt` so it goes once.
 *
 * Skipped when the first accept landed inside the window too: that member got
 * the accept mail, with the same countdown, less than two days ago.
 *
 * @returns how many members were mailed.
 */
async function sendLastCalls(now: Date): Promise<number> {
    const windowEnd = new Date(now.getTime() + LAST_CALL_WINDOW_MS);
    const acceptedBefore = new Date(now.getTime() - LAST_CALL_WINDOW_MS);

    // A NULL accept time is a match accepted before the column existed, which
    // is long enough ago by definition.
    const due = await db()
        .select()
        .from(exchangeMatches)
        .where(
            and(
                isNull(exchangeMatches.waitingLastCallAt),
                gte(exchangeMatches.expiresAt, now),
                lt(exchangeMatches.expiresAt, windowEnd),
                or(
                    and(
                        eq(exchangeMatches.state, "a_accepted"),
                        or(isNull(exchangeMatches.aAcceptedAt), lt(exchangeMatches.aAcceptedAt, acceptedBefore)),
                    ),
                    and(
                        eq(exchangeMatches.state, "b_accepted"),
                        or(isNull(exchangeMatches.bAcceptedAt), lt(exchangeMatches.bAcceptedAt, acceptedBefore)),
                    ),
                ),
            ),
        )
        .limit(NUDGE_BATCH);
    if (due.length === 0) return 0;

    const siteIds = [...new Set(due.flatMap((m) => [m.siteAId, m.siteBId]))];
    const sites = await db().select().from(exchangeSites).where(inArray(exchangeSites.id, siteIds));
    const siteById = new Map(sites.map((s) => [s.id, s]));

    let sent = 0;
    for (const match of due) {
        const [acceptedId, waitingId] =
            match.state === "a_accepted" ? [match.siteAId, match.siteBId] : [match.siteBId, match.siteAId];
        const acceptedSite = siteById.get(acceptedId);
        const waitingSite = siteById.get(waitingId);

        if (acceptedSite && waitingSite) {
            void notifyMatchWaiting({
                matchId: match.id,
                waitingSite,
                acceptedSite,
                expiresAt: match.expiresAt,
                lastCall: true,
            });
            sent++;
        }

        // Stamped even when a site row is gone, or the match would be picked up every night.
        await db().update(exchangeMatches).set({ waitingLastCallAt: now }).where(eq(exchangeMatches.id, match.id));
    }

    return sent;
}
