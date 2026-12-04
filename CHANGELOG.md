# Changelog

One version per deploy. `main` deploys on push, so a push members would notice
gets the next version and an entry here; a push they would not — a typo, a test,
a refactor — rides along under the one that follows it. The version in
`next-app/package.json` is the newest entry below, and the two move in the same
commit.

The member-facing half of each entry is published at
[builders-backlinks.com/changelog](https://builders-backlinks.com/changelog) and
in the app at `/app/changelog`, from `next-app/src/content/changelog.ts`; keep
the two in the same words. **Internal** notes live here only.

Versions before 0.6.0 were reconstructed from the git history on 2026-09-16 and
are deliberately coarse: they name the release a member would remember, not
every push that went out that week.

## 0.6.10 — 2026-12-03 — A lighter app

The app is a third smaller on the server and asks for less while you are not doing anything, so pages start faster.

- Pages that have not been opened in a while load faster, because the app has a third less code to start up.
- Your inbox list loads with fewer trips to the database.
- An open inbox checks for news less often while nothing is happening, and goes back to full speed the moment something does.
- The star count in the header comes back within minutes if GitHub briefly fails to answer.

### Internal

- prettier left the server bundle: `@react-email/render` imports it at module top for a `pretty` option we never pass. `next.config.ts` aliases `prettier/standalone` and `prettier/plugins/html` to `src/lib/email/no-prettier.ts`. `handler.mjs` went from 14.8 MB to 9.6 MB (4.1 MB to 2.6 MB gzipped). `wrangler check startup` shows ~40 ms, but it profiles only the `worker.js` wrapper; the handler loads on an isolate's first request.
- `listThreads` is two round trips: matches with both sites joined, then links, unread counts and previews in parallel (three statements, under the pool's five). `mySiteIds` is now a subquery shared with `unreadCount`.
- The badge, thread list and message polls share `app/inbox/use-poll.ts`: back off ×1.5 per quiet tick (messages 6 s to 30 s, list and badge 30 s to 2 min), reset on change, on `READ_EVENT` / `THREAD_EVENT`, and on the tab becoming visible. Ticks no longer overlap.
- The daily recheck cron sweeps expired `rate_limits` windows (bounded at 50,000 rows a run), before the link crawl so `maxDuration` cannot skip it. Nothing deleted them before.
- The GitHub star count retries a failed lookup after 5 minutes instead of serving the failure for the full hour.

## 0.6.9 — 2026-12-03 — Switch threads without the wait

Opening another conversation now redraws only the conversation, and the rest of the app no longer waits on your unread count.

- Picking a thread swaps the right side at once and leaves your thread list where it was.
- Thread links load ahead as you browse, so most threads are ready by the time you click.
- Pages in the app start drawing before the unread number on the Inbox tab is ready.

### Internal

- The inbox shell moved into `app/inbox/layout.tsx`, so a switch between threads renders `[matchId]/page.tsx` alone: one `getThread`, no `listThreads` beside it. The list refreshes on `READ_EVENT` instead, and which thread is open comes from `useSelectedLayoutSegment` in `inbox-panes.tsx`.
- `[matchId]/loading.tsx` draws the pane while a thread loads, and is the boundary Link prefetch fills up to. The malformed-id and ownership checks moved to `[matchId]/layout.tsx`, outside that boundary, because a `notFound()` inside it streams after a 200: the page checks stay 404s.
- The `/app` layout passes the unread count to `AppTabs` as a promise and the badge streams behind its own Suspense. The badge no longer refetches on every navigation, and `unreadCount` is one statement, with the member's sites as a subquery.
- Rode along from 41e71d0: `loadThread` is one query with both sites joined, the thread pane skips the `/read` POST after the viewer's own send, and the GitHub stars pill streams behind Suspense with a 1.5 s fetch timeout.

## 0.6.8 — 2026-12-03 — A faster app, wherever you are

The app now runs beside your data in Finland, so pages and the inbox load faster the further away you are.

- Each page now makes one trip to Finland instead of one for every database lookup.
- Replies and unread badges are never served from a cache, so what you see is current.
- Leaving the inbox open no longer uses up your agent's allowance for reading messages.

### Internal

- `wrangler.jsonc` sets `placement.region` to `gcp:europe-north1` (Hamina), next to the Helsinki box, so a request's sequential queries no longer each cross from the visitor's colo. Verify with the `cf-placement` response header (`remote-<colo>`). Not `host`: the Tunnel hostname is anycast.
- Hyperdrive caching disabled on `builders-backlinks-db` in the dashboard (was 60s max age, 15s stale-while-revalidate, no invalidation on writes). Over the prior 24h it served 23 hits of ~15k queries, the rest uncacheable. Not in git; it is Settings → Caching.
- `GET /api/inbox/threads/[matchId]/messages` no longer calls `enforceMemberLimit`: the 6s poll cost a sequential `rate_limits` write per tick and drained the `list_messages` bucket the member's agent shares. The MCP tool keeps its 1800/h; the POST keeps `send_message`.
- Baseline before this deploy (24h): Worker wall time P50 493 ms, CPU P50 66 ms / P90 383 ms; Hyperdrive query latency 37 ms average.

## 0.6.7 — 2026-11-27 — Know when someone is waiting on you

When the other side of a match accepts first, you now hear about it right away, with how long you have left to answer.

- When a site accepts your match first, we email you its Domain Rating and category and how long the match stays open. Neither side is revealed until you accept too.
- If you still have not answered with under 48 hours to go, you get one last reminder. It is the only one.
- The match page shows the same countdown next to the accept button.

### Internal

- New template `emails/match-waiting.tsx`, masked like `match-proposed`. `respondToMatch` sends it to the waiting side on the `proposed → a_accepted|b_accepted` write; the recheck cron sends it once more (`lastCall`) when under 48h remain, skipped if the first accept was itself inside that window.
- Migration `0006`: nullable `exchange_matches.waiting_last_call_at`, additive. Kept apart from `last_nudged_at`, whose NULL the placement nudge reads as "never nudged".
- `timeLeft()` in `lib/exchange.ts` is the one countdown; the email and the decision panel both read it.

## 0.6.6 — 2026-11-01 — Your data now lives in the EU

Everything Builders Backlinks stores about you moved to a database we run ourselves, on servers in Finland.

- Member data moved from a US database provider to Hetzner servers in Finland.
- Nothing changes in how you use the site: the same listings, matches, inbox and API keys.
- The privacy notice now names the new host.

### Internal

- Production Postgres moved from Neon (us-east-2) to `builders_backlinks` on the shared Hetzner box in Helsinki. Hyperdrive config `builders-backlinks-db` keeps its id; only its origin changed, to `pg.builders-backlinks.com`, the `hetzner-db` Cloudflare Tunnel behind an Access app that admits two service tokens (Hyperdrive, GitHub Actions). Postgres 5432 stays closed; TLS was switched on because Hyperdrive refuses a plaintext origin even through a tunnel.
- The deploy job opens `cloudflared access tcp` to `127.0.0.1:15432` before `db:migrate`, with `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. Workstations reach the same database through `ssh -fN db-tunnel` on the same port.
- `scripts/database-url.ts` makes that port count as production: `seed.ts` refuses it outright, `assert-prod-db.ts` accepts it. Every other localhost port is still a throwaway database.
- Data was copied with a `postgres:18` `pg_dump` (Neon runs 18, the box 17) and checked row for row after the cutover. `.env.e2e` still points at its Neon branch.

## 0.6.5 — 2026-10-16 — Domain Rating from our own cache

The same Ahrefs Domain Rating, read from a service we run ourselves, so every
listing is checked daily and nothing waits on someone else's quota.

- Domain Rating is still Ahrefs Domain Rating. We now read it from a cache we run ourselves instead of an outside vendor.
- Every active site's DR is re-read about once a day, up from twice a week.
- Matching pairs sites on that same DR, the number you see on every listing.
- A site we could not rate yet is asked about again at the next refresh, not days later.
- The privacy notice and terms now say where the rating comes from.

### Internal

- VerifiedDR is gone. `lib/analyze/verifieddr.ts` is replaced by `lib/analyze/dr-checker.ts`, a client for our own DR checker service: one `POST /dr` per batch, results keyed by `query ?? domain`, the body checked with Zod so a moved field logs its path instead of quietly reading nulls. A 403 is the DR checker's nginx IP allowlist refusing the caller, not a token problem, and is logged as an error.
- TrueDR has no replacement: the DR checker returns DR only. `trueDr` is gone from `SiteAnalysis` and `MatchableSite`, and `scoreDrBand` bands on `domain_rating`. Only sites approved on VerifiedDR ever had a TrueDR, so most pairs were already banding on DR through the old fallback.
- `exchange_sites.true_dr` stays in the schema, unread and unwritten, and still holds the old values. Dropping it is the second deploy of the usual two-pass change.
- The refresh sends its whole batch in one call: `REFRESH_BATCH` 500, `STALE_AFTER_DAYS` 0.75 (daily per site on a twelve-hour schedule, with room for the seconds a run takes), and `MAX_BATCH` 1,000 on manual runs. No per-minute window, no monthly quota, so a backfill is one `stale=0` run.
- Only an answer is written. `ok` writes the DR, zero included; `unrated` stamps `dr_checked_at` and keeps the stored score; `pending` and every failure write nothing, so the site is asked again next run. `dr_checked_at` now means "when the DR checker last answered", not "when we asked".
- `VERIFIEDDR_API_KEY` is replaced by `DR_CHECKER_URL` and `DR_CHECKER_TOKEN`.

## 0.6.4 — 2026-09-19 — An agreed exchange no longer runs out of time

Both of you said yes. Nothing should close that but one of you, so the countdown
now belongs to the decision and stops the moment the decision is made.

- Once both sides accept, the exchange stays open until the links go live or one of you withdraws.
- A match you accept late is a real agreement now, instead of one that could lapse the same night.
- An unanswered proposal still lapses after 14 days, and both sites go straight back into the pool.
- The reminder about a link you still owe keeps coming — weekly for the first month, monthly after that — and says how to step out.
- A thread shows a date to decide by only while there is still a decision to make.

### Internal

- `OPEN_MATCH_STATES` split in two. `UNDECIDED_MATCH_STATES` is the expiry sweep's list; `OPEN_MATCH_STATES` is it plus `agreed` and still answers "is this site busy?" for the digest, the re-pair pass and `selectPartner`. The split is the fix: `expires_at` is stamped once at proposal and nothing ever moves it, so sweeping `agreed` closed an agreement against a deadline set two weeks before it existed.
- The reported case, exactly: proposed day 0, one side accepted day 0, the other accepted on day 14 — inside the gap between the deadline passing and the daily sweep, so `respondToMatch`'s state guard let it through — and the next cron run expired the eight-hour-old agreement. Late acceptance is now durable rather than something the following run tears down, which is why no accept-time deadline check was added.
- The placement nudge backs off instead of stopping: weekly from day 3, monthly past day 30, forever. An agreed match has no deadline any more, so this mail is the only thing keeping a forgotten one visible, and holding one keeps both sites out of the pool. Every send still honours unsubscribe in `email/send.ts`.
- `match-expired` lost `wasAgreed` and `placement-pending` lost its "Match expires" row: both were branches on a state that can no longer reach them.
- Known gap, deliberately left: `assertNothingLive` refuses a withdrawal once either link is live, so an agreement where one side placed and the other never does has no release at all now. It nudges monthly forever and both sites stay out of the pool. Giving the side that placed a way out is the follow-up.

## 0.6.3 — 2026-09-16 — An account menu, a star count, and DR that stays current

Three things the product was missing: somewhere to see whose account you are in,
a way to find the code, and a Domain Rating that does not quietly go stale.

- The header ends in an account menu: who you are signed in as, the way back to your dashboard, your sites, your key, and sign out.
- The footer is on every dashboard page now, not only on the marketing side.
- A star count in the header, linking to the repository.
- Every active site's DR is re-read about twice a week.
- A lookup that fails leaves your score exactly as it was rather than blanking it.

### Internal

- The footer hangs off `PageFrame`, not the layout: the inbox sizes itself to the viewport, and anything the layout put under it would give the page a second scrollbar.
- Both bars blur what is behind them, and `backdrop-filter` makes an element its own stacking context — so the header is `z-20` and the tab bar `z-10` explicitly. Left to DOM order the tab bar wins and the account menu opens behind it.
- `callbacks.jwt` takes `name` and `picture` from the adapter's `users` row on the sign-in pass, so an edit to a member's display name survives the next OAuth sign-in instead of being overwritten by the provider.
- The star count is cached per isolate for an hour on top of `revalidate`, because this ships on workerd with no incremental cache configured — without it a header that renders on every request is a GitHub call on every request, against a sixty-an-hour limit on an IP shared with the whole colo. Every failure path still renders the link, without a number.
- `content/links.ts` owns the off-site addresses; the footer and the badge were about to hold two copies of the repository URL.
- `/api/cron/authority` at 02:30 and 14:30 UTC, taking the 24 stalest sites older than 3.5 days, oldest first, NULLS FIRST. The age filter is what makes the cadence per-site; the batch is what keeps a run inside VerifiedDR's 60-a-minute window. Sequential by design — a `Promise.all` over the batch is a burst for no gain on a job nobody waits for.
- Watch the monthly quota: ~95 sites twice a week is roughly 820 units a month before submissions, against 1,000 on the Pro plan. `STALE_AFTER_DAYS` is the one number to raise; seven halves it.
- A failed DR lookup stamps `dr_checked_at` and writes no scores, so a permanently failing domain cannot sit at the head of the queue burning a unit per run. That column means "when we last asked".
- Only `active` sites are refreshed. A rejected or banned listing is never in a pool, and a paused one rejoins the cadence when it comes back.

## 0.6.0 — 2026-09-16 — A way out of an accept, and a floor on who you match with

Accepting was one click that could agree an exchange outright, with no way back.
And DR only ever nudged the ranking, so a DR 66 site could be offered a partner
with no authority at all.

- Accept asks once more, and says what the click commits you to.
- Withdraw from an exchange you already agreed to, until one of the two links goes live. Your partner is told, both sites go back in the pool, and nothing is owed either way.
- Set a minimum partner DR on each site. Nothing below it is proposed to you, and the floor applies in both directions.
- The control counts your pool as you move the number, and says so when a floor would leave you with nobody.
- Your listed sites open one at a time, with the floor visible on the closed row.
- Agents get set_matching_preferences, and respond_to_match now withdraws.

### Internal

- `exchange_sites` gains `min_partner_dr` and `skip_unrated`; `exchange_matches` gains `withdrawn_at` and `withdrawn_by_id`. All four additive, and a withdrawal is still stored as `declined`.
- The floor is `lib/matching/floor.ts`: pure, unit tested, the only DR rule that removes a candidate rather than scoring one. `selectPartner`, the digest sweep and both controls read it, and it is never restated in SQL.
- `respondToMatch` handles the withdrawal rather than a second service function, so the route and the MCP tool needed no new wiring. It deletes any placement row that was never live, because the recheck cron would otherwise keep crawling a link nobody is owed.
- Every script, Drizzle Kit and Playwright take `ENV_FILE`, and `pnpm dev:env` runs the dev server on the same file, so a suite and the server it drives cannot end up on different databases. Seeding refuses a remote database unless `DISPOSABLE_DB_HOST` names that exact host.
- `pnpm test:inbox` covers the withdraw window and its refusal once a link is live; the browser suite walks the confirm step, a withdrawal from both sides, and the sites list.

## 0.5.2 — 2026-09-14 — Inbox corrections

- A thread stopped asking for a decision you had already made.
- Badges and the overview were rebuilt around a green that is legible on paper.

## 0.5.1 — 2026-09-06 — Who has accepted, on the thread

- Acceptance states on every thread, and the waiting state that goes with them.

## 0.5.0 — 2026-09-04 — An inbox for every match, and a new dashboard

Two members could accept each other and then had no way, inside the product, to
say which page either link was going on.

- Every match is a thread: accept it, agree where the two links go, paste your page back for verification.
- Messaging opens only after you both accept. Until then neither side knows who the other is.
- A four-step rail on every thread: Decide, Agree, Add links, Live.
- Overview replaces the match cards, opening with what needs you and why.
- A Sites page listing everything you have submitted, and this changelog.
- Agents get list_messages and send_message, under the same rule as the browser.

## 0.4.3 — 2026-08-09 — Told the moment a link goes live

- Both sides are emailed when a placement is confirmed live, and when one comes down.

## 0.4.2 — 2026-08-07 — Nudges, instead of silence

- A reminder when an exchange is waiting on your link, at most one per match per night.
- A note when a match expires, saying both sites are back in the pool.

## 0.4.1 — 2026-08-06 — Matching got a heartbeat

Pairing ran once, at approval, so a site that missed that instant was invisible
to matching for good — 26 of 33 active sites had never been matched.

- Pairing runs nightly over every idle site, not only at approval.
- An agreed match can no longer be reopened by a stray decline.

## 0.4.0 — 2026-08-03 — Standing you cannot inflate

- Standing is counted from links that are actually live, in both directions.
- A match from an adjacent category says so on the match itself.
- Anchors are stripped of anything that could become markup on a partner's page.

## 0.3.0 — 2026-07-31 — Review before matching

- A site is matched only once a human has approved it.
- Both sides can accept in the same instant without one acceptance being lost.
- Re-reporting a placement corrects the first one instead of counting twice.

## 0.2.0 — 2026-07-28 — Workers, Postgres, and a dashboard

- Moved to Cloudflare Workers and Postgres, and the repository was opened.
- An /app dashboard, an admin review queue, and the four emails nobody was getting.
- Domain Rating is read correctly, and a missing score is treated as missing rather than as zero.

## 0.1.0 — 2026-07-27 — First build

- The MCP server: search, submit, match, place, verify.
- The landing page, the docs, sign-in, and the house rules.
