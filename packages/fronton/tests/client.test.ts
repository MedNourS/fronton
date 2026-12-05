import { describe, expect, it } from "bun:test";
import { resolveApiBaseUrl } from "../src/client";

describe("resolveApiBaseUrl", () => {
  it("returns a string without throwing, even with no VITE_API_BASE_URL set", () => {
    // Runs under plain `bun test`, not a real Vite build, so import.meta.env
    // won't have Vite's usual replacement — this only proves the function
    // degrades to "" safely rather than throwing when the env var is
    // missing, which is the behavior that actually matters (see the
    // process.env-in-the-browser bug this function exists to avoid).
    expect(typeof resolveApiBaseUrl()).toBe("string");
  });
});

// Guards the split that gives this entry point its whole reason to exist:
// /client must not reach the optional `motion` peer dependency, directly or
// through a re-export. It did once (lazyDomAnimation/lazyDomMax lived here),
// and the cost was that `vite build` failed outright in any project that
// hadn't installed `motion` — including every create-fronton scaffold with a
// detected backon backend, whose App.tsx imports resolveApiBaseUrl from here.
describe("the /client entry point's dependency surface", () => {
  it("exports only browser-safe client helpers and nothing that pulls in `motion`", async () => {
    const mod = await import("../src/client");
    expect(Object.keys(mod).sort()).toEqual([
      "ApiError",
      "createApiClient",
      "createPrefetchHandlers",
      "preloadChunk",
      "resolveApiBaseUrl",
    ]);
  });

  it("has no import of motion anywhere in its source", async () => {
    const source = await Bun.file(new URL("../src/client.ts", import.meta.url)).text();
    const importLines = source.split("\n").filter((line) => /^\s*(?:import|export)\s.*\sfrom\s/.test(line));
    expect(importLines.filter((line) => line.includes("motion"))).toEqual([]);
  });
});
