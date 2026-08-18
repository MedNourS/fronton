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
