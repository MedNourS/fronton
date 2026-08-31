/// <reference types="vite/client" />

// This is fronton's browser-runtime entry point (`@mednours/fronton/client`),
// kept deliberately separate from the root entry point
// (obfuscateTailwind/frontonCompression/backonProxy — all Node-side, only
// ever imported from vite.config.ts). The root entry pulls in postcss,
// magic-string, and vite-plugin-compression2, none of which belong in a
// browser bundle; importing resolveApiBaseUrl from the SAME entry as those
// used to mean Vite's dependency scanner tried to resolve node:crypto,
// node:fs, and zlib for the browser too (harmless in practice, since the
// unused code path never runs, but a legitimately bad sign — a build
// shouldn't warn about externalizing Node built-ins just because a
// component imported one small function). Splitting the entry point fixes
// that at the root instead of hoping tree-shaking cleans it up.

/**
 * Reads the API base URL a fronton project's own components should call
 * against, at runtime, in the browser.
 *
 * This exists to fix a real gap: a plain `process.env.API_BASE_URL` check
 * (the pattern backon's own generated `generate-client` script uses,
 * correctly, since that script runs under Node/Bun) does nothing useful in
 * a Vite-built browser bundle — `process` isn't defined there, so the
 * check just silently falls through. Vite's own env mechanism is
 * `import.meta.env`, statically replaced at build time, and only
 * `VITE_`-prefixed variables are ever exposed to client code (Vite drops
 * everything else on purpose, so a backend secret sitting in the same
 * .env file never leaks into the browser bundle).
 *
 * Returns "" (relative requests) when unset — correct for same-origin
 * deployment or a dev-server proxy (see backonProxy in the root entry
 * point); set VITE_API_BASE_URL explicitly when the frontend and backend
 * are on different origins.
 */
export function resolveApiBaseUrl(): string {
  const value = import.meta.env?.VITE_API_BASE_URL;
  return typeof value === "string" && value.length > 0 ? value : "";
}

/**
 * Pre-built `<LazyMotion features={...}>` loaders for `motion` (the
 * animation library, née Framer Motion) — `lazyDomAnimation` for
 * `domAnimation` (drag/hover/tap/enter-exit), `lazyDomMax` for `domMax`
 * (adds layout animations, on top of everything `domAnimation` covers).
 *
 * Why this exists: `motion`'s own `<LazyMotion features={domAnimation}>`
 * pattern only saves anything if `features` is a function that *dynamically*
 * imports the feature bundle — passing the bundle directly (a plain, static
 * `import { domAnimation } from "motion/react"`) still pulls the whole
 * animation engine into the main bundle, identical in cost to using
 * `motion.div` outright. Verified against a real Vite build: the static
 * form produced one 265.81 KB chunk (85.91 KB gzip); switching to a real
 * dynamic loader dropped the main chunk to 231.51 KB (74.58 KB gzip) and
 * moved the rest into its own 37.42 KB chunk (14.18 KB gzip) that only
 * loads once something on the page actually animates.
 *
 * The less obvious trap, also verified against a real build: it's not
 * enough for *this* function to dynamically import `"motion/react"` —
 * every component using `<LazyMotion>`/`<m.div>` also has to statically
 * import `LazyMotion`/`m` from `"motion/react"` (there's no lazy way to get
 * those), and Rollup refuses to split a module into its own chunk if
 * *anything* in the build graph already imports that exact same module
 * specifier statically (an "ineffective dynamic import" — confirmed by
 * reproducing it: dynamically importing `"motion/react"` directly, even
 * from a completely different file than the static import, still collapsed
 * back into one chunk). That's why `lazyDomAnimation`/`lazyDomMax` don't
 * dynamically import `"motion/react"` themselves — they each dynamically
 * import a tiny dedicated wrapper module (./motion/dom-animation,
 * ./motion/dom-max) that statically re-exports just that one feature bundle,
 * giving Rollup a module boundary that isn't already claimed elsewhere.
 * fronton's own build (esbuild with `--splitting`) preserves that boundary
 * as a real separate output chunk rather than inlining it back together —
 * confirmed by building this package for real and feeding its actual
 * `dist/client.js` output into a real downstream Vite build.
 *
 * Usage:
 * ```tsx
 * import { LazyMotion, m } from "motion/react";
 * import { lazyDomAnimation } from "@mednours/fronton/client";
 *
 * <LazyMotion features={lazyDomAnimation}>
 *   <m.div animate={{ opacity: 1 }} initial={{ opacity: 0 }} />
 * </LazyMotion>
 * ```
 *
 * `motion` is an optional peer dependency (`bun add motion`) — these two
 * exports are the only things in this file that need it, and only if you
 * actually call one.
 */
export const lazyDomAnimation = (): Promise<import("motion/react").FeatureBundle> =>
  import("./motion/dom-animation").then((mod) => mod.default);
export const lazyDomMax = (): Promise<import("motion/react").FeatureBundle> =>
  import("./motion/dom-max").then((mod) => mod.default);
