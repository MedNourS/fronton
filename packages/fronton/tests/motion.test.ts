import { describe, expect, it } from "bun:test";
import { lazyDomAnimation, lazyDomMax } from "../src/motion";

// These exercise the real dynamic import against the real "motion" package
// (a devDependency here) — proof the wrapper modules (./motion/dom-animation,
// ./motion/dom-max) actually resolve to the real feature bundles, not just
// that the function signatures compile. What this suite can't verify —
// real Rollup/esbuild chunk-splitting — was checked separately by building
// this package for real (esbuild --splitting) and feeding its actual
// dist/motion.js output into a real downstream Vite build; see the doc
// comment on lazyDomAnimation in motion/loaders.ts for those numbers.
describe("lazyDomAnimation / lazyDomMax", () => {
  it("resolves to the real domAnimation feature bundle", async () => {
    const bundle = await lazyDomAnimation();
    expect(bundle).toHaveProperty("renderer");
    expect(bundle).toHaveProperty("animation");
    // domAnimation deliberately excludes layout/drag — domMax's superset.
    expect(bundle).not.toHaveProperty("layout");
    expect(bundle).not.toHaveProperty("drag");
  });

  it("resolves to the real domMax feature bundle — a strict superset of domAnimation", async () => {
    const bundle = await lazyDomMax();
    expect(bundle).toHaveProperty("renderer");
    expect(bundle).toHaveProperty("animation");
    expect(bundle).toHaveProperty("layout");
    expect(bundle).toHaveProperty("drag");
  });

  it("domAnimation and domMax are distinct bundles", async () => {
    const [animation, max] = await Promise.all([lazyDomAnimation(), lazyDomMax()]);
    expect(animation).not.toBe(max);
  });
});
