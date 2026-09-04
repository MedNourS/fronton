/// <reference types="vite/client" />

// Third entry point (`@mednours/fronton/motion`), split off from ./client.ts
// for the same reason ./client.ts was split off from ./index.ts — one entry
// point must never drag another's dependencies into a build that didn't ask
// for them.
//
// The specific bug that forced this split, found by building a real
// generated project rather than theorized: `motion` is an *optional* peer
// dependency, so a scaffolded project that doesn't animate anything doesn't
// have it installed. Vite resolves an absent optional peer to a stub module
// with no exports — and because the two loaders below reach `motion/react`
// through wrapper modules that import it *statically* (see the comment on
// lazyDomAnimation for why that indirection is required), those wrappers are
// in the module graph as soon as anything imports the entry point they live
// on, whether or not the loaders are ever called. Tree-shaking doesn't save
// it: resolution happens first, and it fails hard with
// "MISSING_EXPORT: domAnimation is not exported by
// __vite-optional-peer-dep:motion/react".
//
// While these lived on ./client.ts, that meant importing resolveApiBaseUrl —
// which create-fronton's generated App.tsx does whenever it detects a backon
// backend — was enough to break `bun run build` for every project that
// hadn't installed `motion`. Keeping them here means /client stays exactly
// what its own docs claim: browser-safe, with nothing else attached.
export { lazyDomAnimation, lazyDomMax } from "./motion/loaders";
