import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateProject, type Answers } from "../src/generate";

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function scaffold(overrides: Partial<Answers> = {}) {
  const cwd = await mkdtemp(join(tmpdir(), "create-fronton-pwa-test-"));
  cleanupDirs.push(cwd);
  const result = await generateProject({ projectName: "app", pwa: true, ...overrides }, cwd);
  const read = (rel: string) => readFile(join(result.root, rel), "utf-8");
  return { result, read };
}

describe("PWA support", () => {
  it("wires VitePWA into vite.config.ts", async () => {
    const { result, read } = await scaffold();
    expect(result.pwa).toBe(true);
    const config = await read("vite.config.ts");
    expect(config).toContain('import { VitePWA } from "vite-plugin-pwa";');
    expect(config).toContain("VitePWA({");
    expect(config).toContain('registerType: "prompt"');
  });

  // VitePWA precaches whatever assets exist at the end of the build, and
  // obfuscateTailwind rewrites file contents while frontonCompression adds
  // files — running the PWA plugin before either would precache a list that
  // no longer matches what shipped.
  it("registers VitePWA after the obfuscation and compression plugins", async () => {
    const { read } = await scaffold();
    const config = await read("vite.config.ts");
    expect(config.indexOf("obfuscateTailwind()")).toBeLessThan(config.indexOf("VitePWA({"));
    expect(config.indexOf("frontonCompression()")).toBeLessThan(config.indexOf("VitePWA({"));
  });

  it("adds vite-plugin-pwa as a devDependency", async () => {
    const { read } = await scaffold();
    const pkg = JSON.parse(await read("package.json"));
    expect(pkg.devDependencies["vite-plugin-pwa"]).toBeTruthy();
    expect(pkg.dependencies["vite-plugin-pwa"]).toBeUndefined();
  });

  // Chrome won't offer to install an app whose manifest icons don't fetch,
  // so these have to be real image bytes, at the two sizes the install
  // prompt requires — not placeholder text with a .png name.
  it("writes real PNG icons at both required sizes", async () => {
    const { result } = await scaffold();
    for (const [name, expectedSize] of [
      ["public/icon-192.png", 192],
      ["public/icon-512.png", 512],
    ] as const) {
      const bytes = await readFile(join(result.root, name));
      expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      // IHDR width/height, big-endian, at a fixed offset in every PNG.
      expect(bytes.readUInt32BE(16)).toBe(expectedSize);
      expect(bytes.readUInt32BE(20)).toBe(expectedSize);
    }
  });

  it("declares a maskable icon so Android doesn't letterbox it", async () => {
    const { read } = await scaffold();
    expect(await read("vite.config.ts")).toContain('purpose: "maskable"');
  });

  it("uses the project name and description in the manifest", async () => {
    const { read } = await scaffold({ projectName: "my-app", siteDescription: "Does a thing" });
    const config = await read("vite.config.ts");
    expect(config).toContain('name: "my-app"');
    expect(config).toContain('description: "Does a thing"');
  });

  it("ignores vite-plugin-pwa's dev output in .gitignore", async () => {
    const { read } = await scaffold();
    expect(await read(".gitignore")).toContain("dev-dist/");
  });

  it("documents it in the generated README", async () => {
    const { read } = await scaffold();
    expect(await read("README.md")).toContain("## Installable app (PWA)");
  });
});

describe("PWA is off by default", () => {
  it("changes nothing when not asked for", async () => {
    const { result, read } = await scaffold({ pwa: undefined });
    expect(result.pwa).toBe(false);
    const config = await read("vite.config.ts");
    expect(config).not.toContain("VitePWA");
    expect(JSON.parse(await read("package.json")).devDependencies["vite-plugin-pwa"]).toBeUndefined();
    expect(result.filesWritten.some((f) => f.includes("icon-192.png"))).toBe(false);
    expect(await read("README.md")).not.toContain("## Installable app (PWA)");
  });
});

// A Capacitor or Tauri build already ships its assets locally, so a service
// worker precaching the same shell is a second caching layer with its own
// invalidation rules and no benefit. The prompt doesn't offer both, and
// generateProject() enforces it too, so an embedder passing both directly
// can't end up with a half-wired project.
describe("PWA and a native wrapper are mutually exclusive", () => {
  it.each(["capacitor", "tauri"] as const)("ignores pwa when nativeTarget is %s", async (nativeTarget) => {
    const { result, read } = await scaffold({ nativeTarget });
    expect(result.pwa).toBe(false);
    expect(await read("vite.config.ts")).not.toContain("VitePWA");
    expect(result.filesWritten.some((f) => f.includes("icon-192.png"))).toBe(false);
  });
});
