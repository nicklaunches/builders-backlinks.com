"use client";

import { useEffect, useRef } from "react";

/**
 * @file The one polling loop every live number in `/app` runs on.
 *
 * The badge, the thread list and the open thread each used to run a fixed
 * `setInterval`, so an inbox left open on an idle thread cost the same as one
 * mid-conversation. Here the delay grows by {@link BACKOFF} after every tick
 * that saw nothing new, up to a ceiling, and snaps back to the base the moment
 * something changes, an event says to look, or the tab comes back into view.
 *
 * Hidden tabs never tick. Ticks never overlap: the next one is scheduled when
 * the last one settles, which `setInterval` could not promise on a slow link.
 */

/** How much longer each quiet wait is than the one before. */
const BACKOFF = 1.5;

export type PollOptions = {
    /** The delay while things are moving, and after any wake-up. */
    baseMs: number;
    /** The longest the delay grows to while nothing changes. */
    maxMs: number;
    /** `window` events that mean "look now", such as `READ_EVENT`. */
    events?: readonly string[];
    /** False stops the loop, as for a thread nobody can write to. */
    enabled?: boolean;
    /** A change here restarts the loop at full speed: the thread id, or its newest message. */
    restartOn?: string | null;
};

/**
 * Runs `tick` on the loop above. `tick` resolves true when it saw something new.
 *
 * A rejected tick counts as a quiet one: an older view is better than an error
 * state, and the next tick tries again.
 */
export function usePoll(tick: (signal: AbortSignal) => Promise<boolean>, options: PollOptions): void {
    const { baseMs, maxMs, enabled = true, restartOn = null } = options;
    const events = options.events?.join(" ") ?? "";

    // The newest `tick` without restarting the loop each render to get it.
    const latest = useRef(tick);
    useEffect(() => {
        latest.current = tick;
    });

    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        let delay = baseMs;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let running = false;

        async function run() {
            clearTimeout(timer);
            // Hidden: stop here. `visibilitychange` wakes the loop again.
            if (running || document.visibilityState !== "visible") return;
            running = true;
            let changed = false;
            try {
                changed = await latest.current(controller.signal);
            } catch {
                // Quiet, per the doc above.
            }
            running = false;
            if (controller.signal.aborted) return;
            delay = changed ? baseMs : Math.min(maxMs, Math.round(delay * BACKOFF));
            timer = setTimeout(run, delay);
        }

        function wake() {
            delay = baseMs;
            void run();
        }

        const names = events ? events.split(" ") : [];
        timer = setTimeout(run, baseMs);
        document.addEventListener("visibilitychange", wake);
        for (const name of names) window.addEventListener(name, wake);
        return () => {
            controller.abort();
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", wake);
            for (const name of names) window.removeEventListener(name, wake);
        };
    }, [enabled, baseMs, maxMs, events, restartOn]);
}
