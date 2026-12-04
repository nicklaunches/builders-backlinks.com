/**
 * @file What shipped, one entry per version worth telling members about.
 *
 * This array is the single source for `/changelog` and `/app/changelog`, and
 * the root `CHANGELOG.md` mirrors it by hand for people reading the repository.
 * When an entry is added here, add it there too, in the same words.
 *
 * ONE VERSION PER DEPLOY. `main` deploys on push, so a push members would
 * notice gets the next version and an entry; a push they would not — a typo, a
 * test, a refactor — rides along under the one that follows it. The number in
 * `next-app/package.json` is the version at the top of this list, and the two
 * move in the same commit.
 *
 * Versions before 0.6.0 were reconstructed from the git history on 2026-09-16
 * and are deliberately coarse: they name the release a member would remember,
 * not every push that went out that week.
 *
 * SLUGS ARE STABLE ONCE PUBLISHED. `2026-09-04-inbox` keeps its date-shaped
 * anchor because an announcement email already points at it; everything else is
 * anchored by version.
 *
 * Entries are written for a member, not for the engineer who built the thing:
 * what they can now do, in as few lines as that takes. Internal changes go in
 * `CHANGELOG.md` under "Internal", not here.
 */

export type ChangelogEntry = {
    /** The version this shipped as. Matches `package.json` for the newest entry. */
    version: string;
    /** ISO date of the deploy. */
    date: string;
    /** Anchor id. Stable once published: emails link to it. */
    slug: string;
    title: string;
    /** One line. Why this release happened, in the member's terms. */
    summary: string;
    /** What changed. One line each, no sub-headings. */
    items: readonly string[];
};

/** Newest first. The first entry is the current version. */
export const CHANGELOG: readonly ChangelogEntry[] = [
    {
        version: "0.6.10",
        date: "2026-12-03",
        slug: "v0-6-10",
        title: "A lighter app",
        summary:
            "The app is a third smaller on the server and asks for less while you are not doing anything, so pages start faster.",
        items: [
            "Pages that have not been opened in a while load faster, because the app has a third less code to start up.",
            "Your inbox list loads with fewer trips to the database.",
            "An open inbox checks for news less often while nothing is happening, and goes back to full speed the moment something does.",
            "The star count in the header comes back within minutes if GitHub briefly fails to answer.",
        ],
    },
    {
        version: "0.6.9",
        date: "2026-12-03",
        slug: "v0-6-9",
        title: "Switch threads without the wait",
        summary:
            "Opening another conversation now redraws only the conversation, and the rest of the app no longer waits on your unread count.",
        items: [
            "Picking a thread swaps the right side at once and leaves your thread list where it was.",
            "Thread links load ahead as you browse, so most threads are ready by the time you click.",
            "Pages in the app start drawing before the unread number on the Inbox tab is ready.",
        ],
    },
    {
        version: "0.6.8",
        date: "2026-12-03",
        slug: "v0-6-8",
        title: "A faster app, wherever you are",
        summary:
            "The app now runs beside your data in Finland, so pages and the inbox load faster the further away you are.",
        items: [
            "Each page now makes one trip to Finland instead of one for every database lookup.",
            "Replies and unread badges are never served from a cache, so what you see is current.",
            "Leaving the inbox open no longer uses up your agent's allowance for reading messages.",
        ],
    },
    {
        version: "0.6.7",
        date: "2026-11-27",
        slug: "v0-6-7",
        title: "Know when someone is waiting on you",
        summary:
            "When the other side of a match accepts first, you now hear about it right away, with how long you have left to answer.",
        items: [
            "When a site accepts your match first, we email you its Domain Rating and category and how long the match stays open. Neither side is revealed until you accept too.",
            "If you still have not answered with under 48 hours to go, you get one last reminder. It is the only one.",
            "The match page shows the same countdown next to the accept button.",
        ],
    },
    {
        version: "0.6.6",
        date: "2026-11-01",
        slug: "v0-6-6",
        title: "Your data now lives in the EU",
        summary:
            "Everything Builders Backlinks stores about you moved to a database we run ourselves, on servers in Finland.",
        items: [
            "Member data moved from a US database provider to Hetzner servers in Finland.",
            "Nothing changes in how you use the site: the same listings, matches, inbox and API keys.",
            "The privacy notice now names the new host.",
        ],
    },
    {
        version: "0.6.5",
        date: "2026-10-16",
        slug: "v0-6-5",
        title: "Domain Rating from our own cache",
        summary:
            "The same Ahrefs Domain Rating, read from a service we run ourselves, so every listing is checked daily and " +
            "nothing waits on someone else's quota.",
        items: [
            "Domain Rating is still Ahrefs Domain Rating. We now read it from a cache we run ourselves instead of an outside vendor.",
            "Every active site's DR is re-read about once a day, up from twice a week.",
            "Matching pairs sites on that same DR, the number you see on every listing.",
            "A site we could not rate yet is asked about again at the next refresh, not days later.",
            "The privacy notice and terms now say where the rating comes from.",
        ],
    },
    {
        version: "0.6.4",
        date: "2026-09-19",
        slug: "v0-6-4",
        title: "An agreed exchange no longer runs out of time",
        summary:
            "Both of you said yes. Nothing should close that but one of you, so the countdown now belongs to the " +
            "decision and stops the moment the decision is made.",
        items: [
            "Once both sides accept, the exchange stays open until the links go live or one of you withdraws.",
            "A match you accept late is a real agreement now, instead of one that could lapse the same night.",
            "An unanswered proposal still lapses after 14 days, and both sites go straight back into the pool.",
            "The reminder about a link you still owe keeps coming — weekly for the first month, monthly after that — and says how to step out.",
            "A thread shows a date to decide by only while there is still a decision to make.",
        ],
    },
    {
        version: "0.6.3",
        date: "2026-09-16",
        slug: "v0-6-3",
        title: "An account menu, a star count, and DR that stays current",
        summary:
            "Three things the product was missing: somewhere to see whose account you are in, a way to find the code, " +
            "and a Domain Rating that does not quietly go stale.",
        items: [
            "The header ends in an account menu: who you are signed in as, the way back to your dashboard, your sites, your key, and sign out.",
            "The footer is on every dashboard page now, not only on the marketing side.",
            "A star count in the header, linking to the repository.",
            "Every active site's DR is re-read about twice a week.",
            "A lookup that fails leaves your score exactly as it was rather than blanking it.",
        ],
    },
    {
        version: "0.6.0",
        date: "2026-09-16",
        slug: "v0-6-0",
        title: "A way out of an accept, and a floor on who you match with",
        summary:
            "Accepting was one click that could agree an exchange outright, with no way back. And DR only ever nudged " +
            "the ranking, so a DR 66 site could be offered a partner with no authority at all.",
        items: [
            "Accept asks once more, and says what the click commits you to.",
            "Withdraw from an exchange you already agreed to, until one of the two links goes live. Your partner is told, both sites go back in the pool, and nothing is owed either way.",
            "Set a minimum partner DR on each site. Nothing below it is proposed to you, and the floor applies in both directions.",
            "The control counts your pool as you move the number, and says so when a floor would leave you with nobody.",
            "Your listed sites open one at a time, with the floor visible on the closed row.",
            "Agents get set_matching_preferences, and respond_to_match now withdraws.",
        ],
    },
    {
        version: "0.5.2",
        date: "2026-09-14",
        slug: "v0-5-2",
        title: "Inbox corrections",
        summary: "Two things the inbox got wrong in its first week.",
        items: [
            "A thread stopped asking for a decision you had already made.",
            "Badges and the overview were rebuilt around a green that is legible on paper.",
        ],
    },
    {
        version: "0.5.1",
        date: "2026-09-06",
        slug: "v0-5-1",
        title: "Who has accepted, on the thread",
        summary: "A thread now says which side has answered rather than leaving you to guess.",
        items: ["Acceptance states on every thread, and the waiting state that goes with them."],
    },
    {
        version: "0.5.0",
        date: "2026-09-04",
        slug: "2026-09-04-inbox",
        title: "An inbox for every match, and a new dashboard",
        summary:
            "Two members could accept each other and then had no way, inside the product, to say which page either " +
            "link was going on.",
        items: [
            "Every match is a thread: accept it, agree where the two links go, paste your page back for verification.",
            "Messaging opens only after you both accept. Until then neither side knows who the other is.",
            "A four-step rail on every thread: Decide, Agree, Add links, Live.",
            "Overview replaces the match cards, opening with what needs you and why.",
            "A Sites page listing everything you have submitted, and this changelog.",
            "Agents get list_messages and send_message, under the same rule as the browser.",
        ],
    },
    {
        version: "0.4.3",
        date: "2026-08-09",
        slug: "v0-4-3",
        title: "Told the moment a link goes live",
        summary: "Verification used to happen quietly.",
        items: ["Both sides are emailed when a placement is confirmed live, and when one comes down."],
    },
    {
        version: "0.4.2",
        date: "2026-08-07",
        slug: "v0-4-2",
        title: "Nudges, instead of silence",
        summary: "An agreed exchange could sit waiting on a link with nobody saying so.",
        items: [
            "A reminder when an exchange is waiting on your link, at most one per match per night.",
            "A note when a match expires, saying both sites are back in the pool.",
        ],
    },
    {
        version: "0.4.1",
        date: "2026-08-06",
        slug: "v0-4-1",
        title: "Matching got a heartbeat",
        summary:
            "Pairing ran once, at approval, so a site that missed that instant was invisible to matching for good — " +
            "26 of 33 active sites had never been matched.",
        items: [
            "Pairing runs nightly over every idle site, not only at approval.",
            "An agreed match can no longer be reopened by a stray decline.",
        ],
    },
    {
        version: "0.4.0",
        date: "2026-08-03",
        slug: "v0-4-0",
        title: "Standing you cannot inflate",
        summary: "Given and received were stored counters that two write paths disagreed about.",
        items: [
            "Standing is counted from links that are actually live, in both directions.",
            "A match from an adjacent category says so on the match itself.",
            "Anchors are stripped of anything that could become markup on a partner's page.",
        ],
    },
    {
        version: "0.3.0",
        date: "2026-07-31",
        slug: "v0-3-0",
        title: "Review before matching",
        summary: "/terms promised every listing is reviewed. Submitting matched you before anyone had looked.",
        items: [
            "A site is matched only once a human has approved it.",
            "Both sides can accept in the same instant without one acceptance being lost.",
            "Re-reporting a placement corrects the first one instead of counting twice.",
        ],
    },
    {
        version: "0.2.0",
        date: "2026-07-28",
        slug: "v0-2-0",
        title: "Workers, Postgres, and a dashboard",
        summary: "The exchange moved to its production runtime and grew the screens it was missing.",
        items: [
            "Moved to Cloudflare Workers and Postgres, and the repository was opened.",
            "An /app dashboard, an admin review queue, and the four emails nobody was getting.",
            "Domain Rating is read correctly, and a missing score is treated as missing rather than as zero.",
        ],
    },
    {
        version: "0.1.0",
        date: "2026-07-27",
        slug: "v0-1-0",
        title: "First build",
        summary: "The exchange, and the agent surface that drives it.",
        items: [
            "The MCP server: search, submit, match, place, verify.",
            "The landing page, the docs, sign-in, and the house rules.",
        ],
    },
];

/** The version now in production. The first entry, by definition. */
export const CURRENT_VERSION = CHANGELOG[0]!.version;
