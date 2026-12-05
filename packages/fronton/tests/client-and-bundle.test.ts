import { describe, expect, it } from "bun:test";
import { ApiError, createApiClient, createPrefetchHandlers, preloadChunk } from "../src/client";
import { bundleReport, summarizeBundleAssets } from "../src/bundle-report/index";

describe("createApiClient + ApiError", () => {
  it("serializes JSON bodies, builds query params, and handles 204 responses", async () => {
    let seenUrl = "";
    let seenInit: RequestInit | undefined;

    const client = createApiClient({
      baseUrl: "/api",
      fetch: (async (url: string | URL | Request, init?: RequestInit) => {
        seenUrl = String(url);
        seenInit = init;
        if (seenUrl.includes("empty")) return new Response(null, { status: 204 });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }) as typeof fetch,
    });

    const created = await client.post<{ ok: boolean }>("/users", { name: "Ada" }, { query: { active: true } });
    expect(created).toEqual({ ok: true });
    expect(seenUrl).toBe("/api/users?active=true");
    expect(seenInit?.method).toBe("POST");
    expect(seenInit?.body).toBe('{"name":"Ada"}');
    expect(new Headers(seenInit?.headers).get("content-type")).toBe("application/json");

    const empty = await client.delete("/users/empty", { headers: { "X-Test": "1" } });
    expect(empty).toBeUndefined();
  });

  it("unwraps backon error JSON into ApiError", async () => {
    const client = createApiClient({
      baseUrl: "/api",
      fetch: (async () =>
        new Response(
          JSON.stringify({
            error: { code: "invalid_body", message: "Validation failed", details: { fieldErrors: { email: ["Required"] } } },
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        )) as typeof fetch,
    });

    try {
      await client.post("/login", {});
      throw new Error("Expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(400);
      expect(apiErr.code).toBe("invalid_body");
      expect(apiErr.message).toBe("Validation failed");
      expect(apiErr.details).toEqual({ fieldErrors: { email: ["Required"] } });
    }
  });
});

describe("preloadChunk + createPrefetchHandlers", () => {
  it("deduplicates concurrent/repeated preloads and retries after rejection", async () => {
    let calls = 0;
    const okLoader = async () => {
      calls++;
      return { default: "ok" };
    };
    const handlers = createPrefetchHandlers(okLoader);
    handlers.onMouseEnter();
    handlers.onFocus();
    handlers.onTouchStart();
    expect(calls).toBe(1);

    let failOnce = true;
    const flakyLoader = async () => {
      if (failOnce) {
        failOnce = false;
        throw new Error("network");
      }
      return { default: "recovered" };
    };
    preloadChunk(flakyLoader);
    await new Promise((r) => setTimeout(r, 5));
    preloadChunk(flakyLoader);
    await new Promise((r) => setTimeout(r, 5));
    expect(failOnce).toBe(false);
  });
});

describe("bundleReport + summarizeBundleAssets", () => {
  it("computes raw/gzip sizes sorted descending and flags oversized chunks", () => {
    const big = "x".repeat(2048);
    const reports = summarizeBundleAssets(
      {
        "assets/small.js": { type: "chunk", code: "console.log(1);" },
        "assets/big.js": { type: "chunk", code: big },
        "assets/logo.png": { type: "asset", source: new Uint8Array([1, 2, 3]) },
      },
      1 // 1 KB threshold
    );

    expect(reports.map((r) => r.fileName)).toEqual(["assets/big.js", "assets/small.js"]);
    expect(reports[0]!.oversized).toBe(true);
    expect(reports[1]!.oversized).toBe(false);
    expect(reports[0]!.gzipBytes).toBeGreaterThan(0);

    let captured = 0;
    const plugin = bundleReport({ silent: true, onReport: (entries) => (captured = entries.length) });
    (plugin.generateBundle as any).call({}, {}, { "assets/a.css": { type: "asset", source: "body{}" } });
    expect(captured).toBe(1);
  });
});
