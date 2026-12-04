import type { Metadata } from "next";

import { InboxSignedOut } from "@/app/app/inbox/inbox-shell";
import { getSessionMember } from "@/lib/session";

/**
 * @file `/app/inbox` — the list with nothing open.
 *
 * On a wide screen this is the two-pane inbox with an empty right side; on a
 * phone it is just the list. Signed in, `inbox/layout.tsx` draws all of it,
 * the empty pane included, so this page only exists to own the URL and the
 * signed-out prompt.
 */

export const metadata: Metadata = {
    title: "Inbox",
    description: "Your link exchanges, one thread each.",
    alternates: { canonical: "/app/inbox" },
    robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function InboxPage() {
    const member = await getSessionMember();
    return member ? null : <InboxSignedOut callbackUrl="/app/inbox" />;
}
