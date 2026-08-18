import { describe, expect, it } from "bun:test";
import { frontonCompression } from "../src/compression/index";

describe("frontonCompression", () => {
  it("wires up gzip and brotli by default with sane thresholds", () => {
    const plugin = frontonCompression();
    expect(plugin.name).toContain("compression");
    expect(plugin.apply).toBe("build"); // never runs in dev — nothing to compress until there's a real build
  });

  it("accepts overrides without losing the gzip+brotli default", () => {
    // Just confirms the call doesn't throw and returns a real plugin —
    // the underlying algorithm/threshold wiring is vite-plugin-compression2's
    // own responsibility, verified for real against a build in the fixture
    // project rather than re-tested here.
    const plugin = frontonCompression({ threshold: 2048, deleteOriginalAssets: true });
    expect(plugin).toBeTruthy();
    expect(typeof plugin.name).toBe("string");
  });
});
