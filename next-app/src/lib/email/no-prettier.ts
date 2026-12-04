/**
 * @file Stands in for prettier inside the app bundle.
 *
 * `@react-email/render` imports prettier at the top of its module, for a
 * `pretty` option this app never passes, and that alone made prettier a third
 * of the Worker: 4.9 MB of a 14.8 MB handler, parsed by every cold isolate.
 * `next.config.ts` aliases both of its imports here. `plugins/html` resolves to
 * this same module: it has no `printers`, which is the one property the library
 * checks before touching it.
 *
 * The `pnpm format` CLI is untouched: the alias exists only inside Next's build.
 */

/**
 * @throws always. Reaching this means someone passed `pretty: true` to
 *   `render()`; drop it, or remove the alias in `next.config.ts`.
 */
export function format(): never {
    throw new Error("prettier is not bundled; render emails without `pretty`");
}
