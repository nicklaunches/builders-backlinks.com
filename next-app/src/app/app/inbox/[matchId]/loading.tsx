/**
 * @file The right pane while a thread loads.
 *
 * It sits inside `inbox/layout.tsx`, so the list stays put and only the pane
 * shows this. It is also what lets a thread link prefetch: Next fetches a
 * dynamic route ahead of the click only as far as its nearest loading boundary.
 *
 * Anything past this boundary is streamed after a 200 has gone out, which is
 * why the checks that must answer 404 live in `layout.tsx` beside it.
 */

export default function ThreadLoading() {
    return (
        <div aria-busy="true" className="flex h-full min-h-0 flex-col">
            <p role="status" className="sr-only">
                Loading the thread
            </p>
            <div className="border-line border-b px-5 py-4 sm:px-6">
                <div className="bg-surface-2 h-4 w-48 animate-pulse rounded-sm" />
                <div className="bg-surface-2 mt-2.5 h-3 w-32 animate-pulse rounded-sm" />
            </div>
            <div className="border-line bg-bg/60 h-28 shrink-0 border-b" />
        </div>
    );
}
