// A dedicated module for exactly one re-export, on purpose — see the doc
// comment on lazyDomAnimation in ./loaders.ts for why. In short: this file
// existing as its own module, statically importing domAnimation and
// nothing else, is what gives Rollup (and esbuild's --splitting, in this
// package's own build) a boundary it's actually willing to split into a
// separate chunk. Folding this straight into loaders.ts, or dynamically
// importing "motion/react" directly instead of this file, both collapse
// back into one chunk — confirmed against real builds, not assumed.
export { domAnimation as default } from "motion/react";
