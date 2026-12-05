import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDoctor } from "../src/doctor";
import { generateProject } from "../src/generate";
import { BACKEND_URL_PLACEHOLDER } from "../src/templates/base";

const cleanupDirs: string[] = [];
afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function scaffold(options: { backend?: boolean; routing?: boolean; deployTarget?: "vercel" | "hostinger" }) {
  const cwd = await mkdtemp(join(tmpdir(), "create-fronton-vercel-test-"));
  cleanupDirs.push(cwd);

  if (options.backend) {
    const backendDir = join(cwd, "backend");
    await mkdir(backendDir, { recursive: true });
    await writeFile(
      join(backendDir, "package.json"),
      JSON.stringify({ name: "backend", dependencies: { "@mednours/backon": "^1.0.0" } })
    );
  }

  const { root } = await generateProject(
    { projectName: "frontend", routing: options.routing, deployTarget: options.deployTarget },
    cwd
  );
  const read = (rel: string) => readFile(join(root, rel), "utf-8");
  return { root, read, vercelJson: async () => JSON.parse(await read("vercel.json")) };
}

describe("vercel.json asset caching", () => {
  // Vite hashes everything under /assets, so a year-long cache can't go
  // stale. Vercel doesn't add this header for Vite on its own.
  it("caches hashed assets for a year, immutable", async () => {
    const { vercelJson } = await scaffold({});
    expect((await vercelJson()).headers).toEqual([
      {
        source: "/assets/(.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ]);
  });
});

describe("vercel.json /api rewrite", () => {
  it("proxies /api to the backend when one is detected, and strips the prefix", async () => {
    const { vercelJson } = await scaffold({ backend: true });
    expect((await vercelJson()).rewrites).toEqual([
      { source: "/api/:path*", destination: `${BACKEND_URL_PLACEHOLDER}/:path*` },
    ]);
  });

  // Vercel uses the first rewrite that matches. With the SPA catch-all
  // first, it would answer every API call with index.html.
  it("puts the /api rewrite ahead of the SPA fallback", async () => {
    const { vercelJson } = await scaffold({ backend: true, routing: true });
    const sources = (await vercelJson()).rewrites.map((r: { source: string }) => r.source);
    expect(sources).toEqual(["/api/:path*", "/(.*)"]);
  });

  it("adds no /api rewrite without a backend", async () => {
    const { vercelJson } = await scaffold({ routing: true });
    expect((await vercelJson()).rewrites).toEqual([{ source: "/(.*)", destination: "/index.html" }]);
  });

  it("uses a host that can never resolve as the placeholder", () => {
    expect(new URL(BACKEND_URL_PLACEHOLDER).hostname.endsWith(".example.com")).toBe(true);
  });

  it("documents the two steps in the README, for Vercel only", async () => {
    const vercel = await scaffold({ backend: true });
    const readme = await vercel.read("README.md");
    expect(readme).toContain("Deploying with a backend on Vercel");
    expect(readme).toContain("VITE_API_BASE_URL=/api");

    const hostinger = await scaffold({ backend: true, deployTarget: "hostinger" });
    expect(await hostinger.read("README.md")).not.toContain("Deploying with a backend on Vercel");
  });
});

describe("doctor and the rewrite placeholder", () => {
  it("warns while the placeholder is still in vercel.json", async () => {
    const { root } = await scaffold({ backend: true });
    const report = await runDoctor(root);
    const check = report.checks.find((c) => c.label === "vercel.json");
    expect(check?.status).toBe("warn");
    expect(check?.detail).toContain(BACKEND_URL_PLACEHOLDER);
    expect(report.healthy).toBe(false);
  });

  it("stops warning once the real backend URL is filled in", async () => {
    const { root, read } = await scaffold({ backend: true });
    const filled = (await read("vercel.json")).replace(BACKEND_URL_PLACEHOLDER, "https://api.mysite.com");
    await writeFile(join(root, "vercel.json"), filled);

    const report = await runDoctor(root);
    expect(report.checks.find((c) => c.label === "vercel.json")).toBeUndefined();
    expect(report.healthy).toBe(true);
  });

  it("has nothing to say about vercel.json in a project with no backend", async () => {
    const { root } = await scaffold({});
    const report = await runDoctor(root);
    expect(report.checks.find((c) => c.label === "vercel.json")).toBeUndefined();
  });
});
