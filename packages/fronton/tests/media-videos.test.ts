import { afterEach, describe, expect, it } from "bun:test";
import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { compressVideos } from "../src/media/videos";

const execFileAsync = promisify(execFile);

// Real ffmpeg end to end, same standard as the images test: a genuinely
// encoded source video, run through the actual configResolved -> closeBundle
// lifecycle against a real output directory on disk — the same lifecycle a
// real Vite build drives (verified once directly, in the fronton-fixture
// sandbox project, that a public/ video actually gets touched by this).

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function makeWorkDir(): Promise<{ root: string; outDir: string; cacheDir: string }> {
  const root = await mkdtemp(join(tmpdir(), "fronton-media-videos-test-"));
  cleanupDirs.push(root);
  const outDir = join(root, "dist");
  await mkdir(outDir, { recursive: true });
  return { root, outDir, cacheDir: join(root, "cache") };
}

// A 1-second synthetic color-bars clip, encoded at a deliberately wasteful
// crf so compressVideos' own (higher-crf) re-encode has real bytes to save —
// generated with lavfi's testsrc. Calls the ffmpeg-static binary directly
// via child_process rather than going through fluent-ffmpeg: fluent-ffmpeg
// gates every input against its own parsed `ffmpeg -formats` capability
// list, and its parser doesn't recognize the "D d lavfi" line this
// particular ffmpeg build (7.0.2-static) prints (an extra device-input flag
// column newer ffmpeg versions add) — a fluent-ffmpeg/ffmpeg-version parsing
// gap in test-fixture generation, unrelated to compressVideos itself, which
// never touches lavfi (it only ever reads real video files handed to it).
async function makeTestMp4(): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "fronton-media-videos-fixture-"));
  const outputPath = join(dir, "source.mp4");
  await execFileAsync(ffmpegPath as unknown as string, [
    "-f",
    "lavfi",
    "-i",
    "testsrc=size=320x240:rate=15:duration=1",
    "-c:v",
    "libx264",
    "-crf",
    "10", // intentionally large/high-quality source, so there's real headroom for compressVideos to save bytes
    "-pix_fmt",
    "yuv420p",
    "-y",
    outputPath,
  ]);
  const buffer = await readFile(outputPath);
  await rm(dir, { recursive: true, force: true });
  return buffer;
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

async function run(plugin: ReturnType<typeof compressVideos>, root: string, context: object) {
  (plugin.configResolved as any).call(context, { root, build: { outDir: "dist" } });
  await (plugin.closeBundle as any).call(context);
}

describe("compressVideos", () => {
  it("re-encodes a real high-crf-source .mp4 written straight to outDir and overwrites it when smaller", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const mp4 = await makeTestMp4();
    await writeFile(join(outDir, "clip.mp4"), mp4);

    const { context, infos } = fakeContext();
    await run(compressVideos({ cacheDir }), root, context);

    const result = await readFile(join(outDir, "clip.mp4"));
    expect(result.length).toBeLessThan(mp4.length);
    expect(infos.some((m) => m.includes("compressed 1 video"))).toBe(true);
  }, 30_000);

  it("serves the second build from cache — identical output bytes, no second encode", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const mp4 = await makeTestMp4();
    await writeFile(join(outDir, "clip.mp4"), mp4);
    await run(compressVideos({ cacheDir }), root, fakeContext().context);
    const firstResult = await readFile(join(outDir, "clip.mp4"));

    const { root: root2, outDir: outDir2 } = await makeWorkDir();
    await writeFile(join(outDir2, "clip.mp4"), mp4);
    const start = Date.now();
    await run(compressVideos({ cacheDir }), root2, fakeContext().context);
    const elapsedMs = Date.now() - start;
    const secondResult = await readFile(join(outDir2, "clip.mp4"));

    expect(secondResult.equals(firstResult)).toBe(true);
    // A cache hit is a file read, not a re-encode — generous but meaningful
    // upper bound so a regression that silently stopped hitting the cache
    // (and re-encoded instead) actually fails this test.
    expect(elapsedMs).toBeLessThan(2_000);
  }, 30_000);

  it("does nothing at all when disabled", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const mp4 = await makeTestMp4();
    await writeFile(join(outDir, "clip.mp4"), mp4);

    await run(compressVideos({ enabled: false, cacheDir }), root, fakeContext().context);

    const after = await readFile(join(outDir, "clip.mp4"));
    expect(after.equals(mp4)).toBe(true);
  }, 30_000);

  it("leaves a .webm file untouched by default (only .mp4 is in scope)", async () => {
    const { root, outDir, cacheDir } = await makeWorkDir();
    const original = Buffer.from("not real webm, doesn't matter");
    await writeFile(join(outDir, "clip.webm"), original);

    await run(compressVideos({ cacheDir }), root, fakeContext().context);

    const after = await readFile(join(outDir, "clip.webm"));
    expect(after.equals(original)).toBe(true);
  });
});
