import { InboxShell, NoThreadSelected } from "@/app/app/inbox/inbox-shell";
import { asJson } from "@/app/app/inbox/shared";
import { listThreads } from "@/lib/services/threads";
import { getSessionMember } from "@/lib/session";

/**
 * @file The inbox shell, drawn once for the list and every thread under it.
 *
 * A layout and not part of each page because a layout survives a soft
 * navigation: opening another thread renders `[matchId]/page.tsx` alone, one
 * `getThread`, instead of the whole list again beside it. The list keeps itself
 * current by polling (`thread-list.tsx`).
 *
 * Signed out it draws nothing of its own. Each page shows its own sign-in
 * prompt, because only the page knows the `callbackUrl` that brings a member
 * back to the thread an email linked them to.
 */

export const dynamic = "force-dynamic";

export default async function InboxLayout({ children }: { children: React.ReactNode }) {
    const member = await getSessionMember();
    if (!member) return children;

    const threads = await listThreads(member);

    return (
        <InboxShell threads={asJson(threads)} empty={<NoThreadSelected hasThreads={threads.length > 0} />}>
            {children}
        </InboxShell>
    );
}
