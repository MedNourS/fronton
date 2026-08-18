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
