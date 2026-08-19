import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { createMediaCache, DEFAULT_CACHE_DIR } from "./cache";
import { extname, formatBytes } from "./format-bytes";
import { walkFiles } from "./walk-files";

export interface CompressVideosOptions {
  /** Default true — set false to disable without removing the plugin from vite.config.ts. */
  enabled?: boolean;
  /**
   * libx264's own quality knob — lower is higher quality and a bigger file.
   * Default 28: noticeably smaller than x264's own default of 23, with a
   * quality loss that's a fair trade for a web-delivered background/hero
   * video (not archival footage).
   */
  crf?: number;
  /**
   * libx264 preset — trades encode time for compression efficiency at a
   * given crf. Default "slow": this cost is paid once per unique input (see
   * the cache in cache.ts), so it's worth spending more of it than ffmpeg's
   * own "medium" default to land a meaningfully smaller file.
   */
  preset?: string;
  /** Which output-directory file extensions to touch. Default [".mp4"] — see the plugin doc comment for why other containers aren't included by default. */
  extensions?: string[];
  /** Where re-encoded output is cached across builds, keyed by content hash + these options. */
  cacheDir?: string;
}

const DEFAULT_EXTENSIONS = [".mp4"];

async function loadFfmpeg() {
  try {
    const [{ default: ffmpeg }, { default: ffmpegPath }] = await Promise.all([import("fluent-ffmpeg"), import("ffmpeg-static")]);
    return { ffmpeg, ffmpegPath: ffmpegPath as unknown as string | undefined };
  } catch {
    return undefined;
  }
}

type FfmpegFn = NonNullable<Awaited<ReturnType<typeof loadFfmpeg>>>["ffmpeg"];

async function transcode(ffmpeg: FfmpegFn, source: Buffer, ext: string, crf: number, preset: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "fronton-video-"));
  const inputPath = join(dir, `input${ext}`);
  const outputPath = join(dir, `output${ext}`);
  try {
    await writeFile(inputPath, source);
    await new Promise<void>((resolve, reject) => {
      ffmpeg(inputPath)
        .videoCodec("libx264")
        .outputOptions([
          `-crf ${crf}`,
          `-preset ${preset}`,
          "-pix_fmt yuv420p", // widest-compatibility pixel format — some source footage decodes to one Safari/older devices won't play back
          "-movflags +faststart", // moves the moov atom to the front so playback can start before the whole file has downloaded
        ])
        .audioCodec("aac")
        .audioBitrate("128k")
        .on("error", (err: Error) => reject(err))
        .on("end", () => resolve())
        .save(outputPath);
    });
    return await readFile(outputPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Build-only Vite plugin (`apply: "build"`) that re-encodes `.mp4` video
 * files in the finished output directory through ffmpeg (H.264/AAC,
 * faststart), in place, overwriting each file only if the result comes out
 * smaller — same contract compressImages and frontonCompression use. No
 * markup changes needed: `<video src="/hero.mp4">` keeps pointing at the
 * same path.
 *
 * Runs in `closeBundle`, same as compressImages and for the same reason: a
 * video dropped in `public/` (by far the common case for a hero/background
 * video — nobody `import`s a multi-megabyte video from a component) is
 * copied to `outDir` by Vite as a step outside Rollup's own bundle
 * entirely, and a `generateBundle` hook never sees it. Walking the real
 * output directory once everything is actually on disk is the only way to
 * reach it.
 *
 * Only `.mp4`/H.264 by default, deliberately: a `.webm` source is almost
 * always already VP9/AV1, and re-encoding it through libx264 would silently
 * change codec and often container semantics rather than just compress it.
 * Add other extensions via `extensions` only if you've confirmed libx264 is
 * the right target codec for them.
 *
 * `fluent-ffmpeg` and `ffmpeg-static` are peer dependencies, not bundled —
 * install them yourself (`bun add fluent-ffmpeg ffmpeg-static`, plus
 * `bun add -D @types/fluent-ffmpeg` for types) to use this plugin. Left
 * uninstalled, this plugin logs a warning and does nothing, rather than
 * failing the build. `ffmpeg-static` ships a prebuilt ffmpeg binary as the
 * npm package itself, so nothing needs to be separately installed or on
 * `PATH` — that's the point of using it over shelling out to a system
 * `ffmpeg`.
 *
 * Re-encoding is genuinely slow — this is the reason cache.ts exists at
 * all. A build with unchanged video assets should cost close to nothing
 * after the first one.
 */
export function compressVideos(options: CompressVideosOptions = {}): Plugin {
  const { enabled = true, crf = 28, preset = "slow", extensions = DEFAULT_EXTENSIONS, cacheDir = DEFAULT_CACHE_DIR } = options;

  const cache = createMediaCache(cacheDir);
  const extSet = new Set(extensions.map((e) => e.toLowerCase()));
  let outDir = "";

  return {
    name: "fronton:compress-videos",
    apply: "build",
    configResolved(config: ResolvedConfig) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      if (!enabled) return;

      const loaded = await loadFfmpeg();
      if (!loaded) {
        this.warn(
          '[fronton] compressVideos is enabled but "fluent-ffmpeg"/"ffmpeg-static" aren\'t installed — skipping video compression. Run `bun add fluent-ffmpeg ffmpeg-static` to use it.'
        );
        return;
      }
      const { ffmpeg, ffmpegPath } = loaded;
      if (!ffmpegPath) {
        this.warn("[fronton] ffmpeg-static didn't resolve a binary for this platform — skipping video compression.");
        return;
      }
      ffmpeg.setFfmpegPath(ffmpegPath);

      const files = await walkFiles(outDir, extSet);

      let originalBytes = 0;
      let compressedBytes = 0;
      let touched = 0;

      for (const filePath of files) {
        const ext = extname(filePath);
        const source = await readFile(filePath);
        const salt = `${ext}:crf${crf}:${preset}`;
        let result = await cache.get(source, salt);
        if (!result) {
          try {
            result = await transcode(ffmpeg, source, ext, crf, preset);
          } catch (err) {
            this.warn(`[fronton] failed to compress ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
            continue;
          }
          await cache.set(source, salt, result);
        }

        if (result.length < source.length) {
          await writeFile(filePath, result);
          originalBytes += source.length;
          compressedBytes += result.length;
          touched++;
        }
      }

      if (touched > 0) {
        const pct = Math.round((1 - compressedBytes / originalBytes) * 100);
        this.info(`[fronton] compressed ${touched} video(s): ${formatBytes(originalBytes)} -> ${formatBytes(compressedBytes)} (-${pct}%)`);
      }
    },
  };
}
