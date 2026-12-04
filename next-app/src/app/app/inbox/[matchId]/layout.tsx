import { notFound } from "next/navigation";
import { z } from "zod";

import { canOpenThread } from "@/lib/services/threads";
import { getSessionMember } from "@/lib/session";

/**
 * @file Refuses a thread the viewer cannot open, before the pane starts streaming.
 *
 * It cannot live in the page: the page renders inside `loading.tsx`'s boundary,
 * and by then the response has gone out as a 200, so a refusal there is a soft
 * 404. Here it is a real one. Prefetching a thread link runs this too, so the
 * check is usually done before the click.
 *
 * A malformed id never reaches Postgres, where it would be a uuid cast error
 * and a 500. A missing thread and someone else's answer the same 404, because
 * telling them apart would confirm to a guesser that an id exists. Signed out
 * passes through: the page shows the prompt whose `callbackUrl` is this thread.
 */

const MATCH_ID = z.uuid();

export default async function ThreadLayout({
    params,
    children,
}: {
    params: Promise<{ matchId: string }>;
    children: React.ReactNode;
}) {
    const { matchId } = await params;
    if (!MATCH_ID.safeParse(matchId).success) notFound();

    const member = await getSessionMember();
    if (member && !(await canOpenThread(member, matchId))) notFound();

    return children;
}
