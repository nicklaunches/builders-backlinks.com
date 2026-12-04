import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { InboxSignedOut } from "@/app/app/inbox/inbox-shell";
import { asJson } from "@/app/app/inbox/shared";
import { ThreadPane } from "@/app/app/inbox/thread-pane";
import type { ExchangeMember } from "@/lib/db/schema";
import { ThreadError, getThread } from "@/lib/services/threads";
import { getSessionMember } from "@/lib/session";

/**
 * @file `/app/inbox/<match>` — one open thread.
 *
 * The URL the reply email links to, which is why the thread is a route rather
 * than client state: a member arriving from their mail lands on the
 * conversation itself, signed in or not. This renders the right pane only; the
 * list beside it is `inbox/layout.tsx`, which a switch between threads keeps.
 *
 * A thread that is missing, or belongs to someone else, is a 404 either way.
 * Distinguishing the two would confirm that an id exists to whoever guessed it.
 */

export const metadata: Metadata = {
    title: "Inbox",
    robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ThreadPage({ params }: { params: Promise<{ matchId: string }> }) {
    // `layout.tsx` has already refused a malformed id, or one this member is not in.
    const { matchId } = await params;

    // The callback is this thread, not the inbox: the reply email links here,
    // and a member who signs in from it should land on the conversation.
    const member = await getSessionMember();
    if (!member) return <InboxSignedOut callbackUrl={`/app/inbox/${matchId}`} />;

    // The fetch is what can fail, so only the fetch is guarded: JSX built inside
    // a try does not have its render errors caught by it, and React says so.
    const thread = await load(member, matchId);
    if (!thread) notFound();

    return <ThreadPane initial={asJson(thread)} />;
}

/** The open thread, or null when it is not this member's. */
async function load(member: ExchangeMember, matchId: string) {
    try {
        return await getThread({ member, matchId });
    } catch (err) {
        if (err instanceof ThreadError) return null;
        throw err;
    }
}
