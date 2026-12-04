import { AppTabs } from "@/app/app/app-tabs";
import { SiteHeader } from "@/components/web/site-header";
import { errorDetail } from "@/lib/log";
import { unreadCount } from "@/lib/services/threads";
import { getSessionMember } from "@/lib/session";

/**
 * @file The chrome every `/app` page shares: the site header and the tab bar.
 *
 * ONE STICKY BLOCK, NOT TWO. The header is sticky on the marketing pages by
 * itself; here it is told not to be and the two bars are pinned together, so
 * there is one z-index and one edge for content to scroll under.
 *
 * INSIDE that block the two bars are ordered explicitly — the header `z-20`,
 * the tab bar `z-10` — because each one blurs what is behind it, and
 * `backdrop-filter` makes an element its own stacking context. Left to DOM
 * order the tab bar wins, and the account menu hanging out of the header opens
 * BEHIND it.
 *
 * THE CHROME HEIGHT IS PUBLISHED ONCE, as `--app-chrome`. The inbox is bound to
 * the viewport rather than the document and needs to know how much of it the
 * bars take, and a constant in the inbox that had to be kept in step with two
 * class names in two other files is how the composer ends up under the fold.
 * A layout gets no pathname, so which tab is current is decided client-side in
 * `app-tabs.tsx`.
 *
 * THE UNREAD COUNT IS NOT AWAITED. The layout hands `AppTabs` the promise and
 * the badge streams in behind its own Suspense, so no `/app` page waits on a
 * number in the tab bar before it can start sending HTML.
 *
 * Signed out there is no tab bar and no unread query. The pages keep rendering
 * their own sign-in prompt, because only a page knows the `callbackUrl` that
 * brings someone back to the exact thread they clicked in an email.
 */

/**
 * Header `h-14` plus tab bar `h-11`, plus the two hairlines under them.
 *
 * Keep in step with those two classes. This is the only place the number lives.
 */
const APP_CHROME_HEIGHT = "calc(3.5rem + 2.75rem + 2px)";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
    const member = await getSessionMember();
    // Caught here: a rejected promise would reach the badge's `use()` and take
    // the whole tab bar down with it, for a number that is only decoration.
    const unread = member
        ? unreadCount(member).catch((err) => {
              console.error(`app layout: unread count failed: ${errorDetail(err)}`);
              return 0;
          })
        : null;

    return (
        <div className="flex min-h-dvh flex-col" style={{ "--app-chrome": APP_CHROME_HEIGHT } as React.CSSProperties}>
            <div className="sticky top-0 z-40">
                <SiteHeader sticky={false} />
                {unread ? <AppTabs unread={unread} /> : null}
            </div>
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </div>
    );
}
