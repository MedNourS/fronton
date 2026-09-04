import { describe, expect, it } from "bun:test";
import { backonProxy } from "../src/backon/index";

describe("backonProxy", () => {
  it("defaults to proxying /api and stripping the prefix before forwarding", () => {
    const proxy = backonProxy("http://localhost:3000");
    expect(Object.keys(proxy)).toEqual(["/api"]);
    const entry = proxy["/api"]!;
    expect(entry.target).toBe("http://localhost:3000");
    expect(entry.changeOrigin).toBe(true);
    expect(typeof entry.rewrite).toBe("function");
    expect(entry.rewrite!("/api/users")).toBe("/users");
    expect(entry.rewrite!("/api/users/42")).toBe("/users/42");
  });

  // backon ships defineWebSocket(); without ws forwarding, such a route
  // answers fine on the backend's own port but hangs through the dev
  // server, silently, with nothing logged on either side.
  it("forwards WebSocket upgrades by default", () => {
    expect(backonProxy("http://localhost:3000")["/api"]!.ws).toBe(true);
  });

  it("can opt out of WebSocket forwarding", () => {
    expect(backonProxy("http://localhost:3000", { ws: false })["/api"]!.ws).toBe(false);
  });

  // Stripping the prefix off a request to the bare prefix leaves "", which
  // is not a valid request target — coercing that to "/" is the difference
  // between hitting the backend's root route and depending on whatever the
  // underlying HTTP client does with an empty string.
  it("rewrites a request to the bare prefix to /", () => {
    expect(backonProxy("http://localhost:3000")["/api"]!.rewrite!("/api")).toBe("/");
    expect(backonProxy("http://localhost:4000", { prefix: "/backend" })["/backend"]!.rewrite!("/backend")).toBe("/");
  });

  it("honors a custom prefix", () => {
    const proxy = backonProxy("http://localhost:4000", { prefix: "/backend" });
    expect(Object.keys(proxy)).toEqual(["/backend"]);
    expect(proxy["/backend"]!.rewrite!("/backend/orders")).toBe("/orders");
  });

  it("leaves the path alone when stripPrefix is false", () => {
    const proxy = backonProxy("http://localhost:3000", { stripPrefix: false });
    expect(proxy["/api"]!.rewrite).toBeUndefined();
  });
});
