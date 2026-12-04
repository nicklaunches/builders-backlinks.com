"use client";

import { useSelectedLayoutSegment } from "next/navigation";

import type { ThreadSummaryJson } from "@/app/app/inbox/shared";
import { ThreadList } from "@/app/app/inbox/thread-list";
import { cn } from "@/components/web/cn";

/**
 * @file The two panes inside the inbox shell, and which of them a phone shows.
 *
 * Client-side only for one reason: the shell is drawn by `inbox/layout.tsx`,
 * and a layout is not told which child is open. The segment under it is the
 * match id, or null on `/app/inbox` itself, and it changes the moment a link is
 * clicked, so the list highlights and the phone swaps panes before the thread
 * has loaded.
 */

export function InboxPanes({
    threads,
    empty,
    children,
}: {
    threads: ThreadSummaryJson[];
    /** The right pane on `/app/inbox`, drawn by the layout because it already holds the list. */
    empty: React.ReactNode;
    children: React.ReactNode;
}) {
    const selectedId = useSelectedLayoutSegment();

    return (
        <>
            <div
                className={cn("border-line flex min-h-0 flex-col lg:border-r", selectedId ? "hidden lg:flex" : "flex")}>
                <div className="border-line flex items-center gap-2 border-b px-5 py-4">
                    <h2 className="text-[15px] font-semibold">Inbox</h2>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto">
                    <ThreadList initial={threads} selectedId={selectedId} />
                </div>
            </div>

            <div className={cn("min-h-0", selectedId ? "flex flex-col" : "hidden lg:flex lg:flex-col")}>
                {selectedId ? children : empty}
            </div>
        </>
    );
}
