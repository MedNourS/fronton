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
 * import a tiny dedicated wrapper module (./dom-animation, ./dom-max) that
 * statically re-exports just that one feature bundle, giving Rollup a
 * module boundary that isn't already claimed elsewhere.
 * fronton's own build (esbuild with `--splitting`) preserves that boundary
 * as a real separate output chunk rather than inlining it back together —
 * confirmed by building this package for real and feeding its actual
 * output into a real downstream Vite build.
 *
 * That static re-export inside the wrappers is also why these two live on
 * their own entry point (`@mednours/fronton/motion`) rather than on
 * `/client` — see motion.ts's header comment for the build failure that
 * caused.
 *
 * Usage:
 * ```tsx
 * import { LazyMotion, m } from "motion/react";
 * import { lazyDomAnimation } from "@mednours/fronton/motion";
 *
 * <LazyMotion features={lazyDomAnimation}>
 *   <m.div animate={{ opacity: 1 }} initial={{ opacity: 0 }} />
 * </LazyMotion>
 * ```
 *
 * `motion` is an optional peer dependency (`bun add motion`) — install it
 * before importing this entry point at all, not just before calling one of
 * these.
 */
export const lazyDomAnimation = (): Promise<import("motion/react").FeatureBundle> =>
  import("./dom-animation").then((mod) => mod.default);
export const lazyDomMax = (): Promise<import("motion/react").FeatureBundle> =>
  import("./dom-max").then((mod) => mod.default);
