import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { compressImages } from "../src/media/images";

// These exercise the real configResolved -> closeBundle lifecycle against a
// real output directory on disk (not just the plugin's option plumbing) —
// the same standard obfuscateTailwind's plugin.ts was held to (verified
// against a real Vite build there). A real Vite build was also run once
// against this plugin directly (see the fronton-fixture sandbox project) to
// confirm public/ files and Rollup-emitted assets both actually get
// touched — that's what caught the original generateBundle-based design
// never seeing public/ files at all, which these tests alone wouldn't have.

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function makeWorkDir(): Promise<{ root: string; outDir: string; cacheDir: string }> {
  const root = await mkdtemp(join(tmpdir(), "fronton-media-images-test-"));
  cleanupDirs.push(root);
  const outDir = join(root, "dist");
  await mkdir(outDir, { recursive: true });
  return { root, outDir, cacheDir: join(root, "cache") };
}

// A flat-color 300x300 PNG: real sharp output, not a hand-written fixture —
// and exactly the kind of image palette quantization compresses hardest, so
// a regression that silently stopped compressing would be caught here.
async function makeTestPng(): Promise<Buffer> {
  return sharp({ create: { width: 300, height: 300, channels: 3, background: { r: 180, g: 60, b: 60 } } })
    .png()
    .toBuffer();
}

function fakeContext() {
  const warnings: string[] = [];
  const infos: string[] = [];
  return {
    warnings,
    infos,
    context: {
      warn(msg: string | { message: string }) {
        warnings.push(typeof msg === "string" ? msg : msg.message);
      },
      info(msg: string | { message: string }) {
        infos.push(typeof msg === "string" ? msg : msg.message);
      },
    },
  };
}

// outDir is always derived by the plugin itself (resolve(root, "dist")) —
// callers only ever need to pass the workspace root.
async function run(plugin: ReturnType<typeof compressImages>, root: string, context: object) {
  (plugin.configResolved as any).call(context, { root, build: { outDir: "dist" } });
  await (plugin.closeBundle as any).call(context);
}

describe("compressImages", () => {
  it("re-encodes a real PNG written straight to outDir (the public/ copy path) and overwrites it when smaller", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const png = await makeTestPng();
    await writeFile(join(outDir, "photo.png"), png);

    const { context, infos } = fakeContext();
    await run(compressImages({ cacheDir }), root, context);

    const result = await readFile(join(outDir, "photo.png"));
    expect(result.length).toBeLessThan(png.length);
    expect(infos.some((m) => m.includes("compressed 1 image"))).toBe(true);
  });

  it("also reaches a nested file (assets/ subfolder, the Rollup-emitted-asset path)", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const png = await makeTestPng();
    await mkdir(join(outDir, "assets"), { recursive: true });
    await writeFile(join(outDir, "assets", "photo-abc123.png"), png);

    await run(compressImages({ cacheDir }), root, fakeContext().context);

    const result = await readFile(join(outDir, "assets", "photo-abc123.png"));
    expect(result.length).toBeLessThan(png.length);
  });

  it("serves the second build from cache — identical output bytes, no re-encode needed", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const png = await makeTestPng();
    await writeFile(join(outDir, "photo.png"), png);
    await run(compressImages({ cacheDir }), root, fakeContext().context);
    const firstResult = await readFile(join(outDir, "photo.png"));

    // Simulate a second, independent build: fresh workspace, same original
    // source bytes, same cache directory.
    const { root: root2, outDir: outDir2 } = await makeWorkDir();
    await writeFile(join(outDir2, "photo.png"), png);
    await run(compressImages({ cacheDir }), root2, fakeContext().context);
    const secondResult = await readFile(join(outDir2, "photo.png"));

    expect(secondResult.equals(firstResult)).toBe(true);
  });

  it("leaves non-matching extensions untouched", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const original = Buffer.from("not a real font, doesn't matter");
    await writeFile(join(outDir, "font.woff2"), original);

    await run(compressImages({ cacheDir }), root, fakeContext().context);

    const after = await readFile(join(outDir, "font.woff2"));
    expect(after.equals(original)).toBe(true);
  });

  it("does nothing at all when disabled", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const png = await makeTestPng();
    await writeFile(join(outDir, "photo.png"), png);

    await run(compressImages({ enabled: false, cacheDir }), root, fakeContext().context);

    const after = await readFile(join(outDir, "photo.png"));
    expect(after.equals(png)).toBe(true);
  });
});
