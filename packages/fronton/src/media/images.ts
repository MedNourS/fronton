import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { createMediaCache, DEFAULT_CACHE_DIR } from "./cache";
import { extname, formatBytes } from "./format-bytes";
import { walkFiles } from "./walk-files";

export interface CompressImagesOptions {
  /** Default true — set false to disable without removing the plugin from vite.config.ts. */
  enabled?: boolean;
  /**
   * 0-100, passed to sharp's own jpeg/webp/png encoders. Default 75 — sharp's
   * own reasonable middle ground, not a fronton-specific tuning.
   */
  quality?: number;
  /** Which output-directory file extensions to touch. Default [".jpg", ".jpeg", ".png", ".webp"]. */
  extensions?: string[];
  /** Where re-encoded output is cached across builds, keyed by content hash + these options. */
  cacheDir?: string;
}

const DEFAULT_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

async function loadSharp() {
  try {
    return (await import("sharp")).default;
  } catch {
    return undefined;
  }
}

type SharpFn = NonNullable<Awaited<ReturnType<typeof loadSharp>>>;

async function reencode(sharp: SharpFn, source: Buffer, ext: string, quality: number): Promise<Buffer> {
  const image = sharp(source);
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return image.jpeg({ quality, mozjpeg: true }).toBuffer();
    case ".webp":
      return image.webp({ quality }).toBuffer();
    case ".png":
      // palette: true is sharp's pngquant-equivalent lossy quantization —
      // real PNG size wins usually come from this, not from cranking
      // compressionLevel on a lossless re-encode. Safe here specifically
      // because the caller only ever keeps the result if it's smaller than
      // the original (see compressImages below), so a case where
      // quantization loses more than it saves just falls back to the
      // untouched original instead of shipping worse output.
      return image.png({ quality, palette: true, compressionLevel: 9 }).toBuffer();
    default:
      throw new Error(`unsupported extension "${ext}"`);
  }
}

/**
 * Build-only Vite plugin (`apply: "build"`) that re-encodes raster images in
 * the finished output directory through sharp, in place, overwriting each
 * file only if the result comes out smaller — same "never make it worse"
 * contract frontonCompression's skipIfLargerOrEqual uses. No markup changes
 * needed: this rewrites the same file at the same path, so both
 * `<img src="/photo.jpg">` (a public/ file, copied verbatim by Vite) and a
 * `import photo from "./photo.jpg"` reference (processed by Rollup, unless
 * it's small enough to get base64-inlined — see the note on
 * `build.assetsInlineLimit` below) keep working exactly as written.
 *
 * Runs in `closeBundle`, the last hook Vite/Rollup fire — by then `outDir`
 * has everything: Rollup's own emitted assets *and* the verbatim `public/`
 * copy, which happens as a separate step outside Rollup's bundle entirely
 * and would never show up in a `generateBundle` hook. Walking the real
 * output directory on disk is the only way to reach both.
 *
 * This is a fixed-dimension, same-format squeeze, not a responsive-image
 * pipeline — it doesn't generate multiple sizes, `srcset`, or `<picture>`
 * markup with format fallbacks. If you need that, reach for
 * `@responsive-image/vite-plugin` or `vite-imagetools` instead; this plugin
 * is for the common case of "the image is already the right dimensions,
 * just ship fewer bytes for it." It also can't reach an image small enough
 * to fall under Vite's own `build.assetsInlineLimit` (4 KiB by default) —
 * those get base64-inlined directly into JS/CSS text before this plugin
 * ever runs, so there's no standalone file left to compress. That's rarely
 * a real photo or hero image in practice; lower `assetsInlineLimit` if it
 * matters for your project.
 *
 * `sharp` is a peer dependency, not bundled — install it yourself
 * (`bun add sharp`) to use this plugin. Left uninstalled, this plugin logs a
 * warning and does nothing, rather than failing the build.
 */
export function compressImages(options: CompressImagesOptions = {}): Plugin {
  const { enabled = true, quality = 75, extensions = DEFAULT_EXTENSIONS, cacheDir = DEFAULT_CACHE_DIR } = options;

  const cache = createMediaCache(cacheDir);
  const extSet = new Set(extensions.map((e) => e.toLowerCase()));
  let outDir = "";

  return {
    name: "fronton:compress-images",
    apply: "build",
    configResolved(config: ResolvedConfig) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      if (!enabled) return;

      const sharp = await loadSharp();
      if (!sharp) {
        this.warn(
          '[fronton] compressImages is enabled but "sharp" isn\'t installed — skipping image compression. Run `bun add sharp` to use it.'
        );
        return;
      }

      const files = await walkFiles(outDir, extSet);

      let originalBytes = 0;
      let compressedBytes = 0;
      let touched = 0;

      for (const filePath of files) {
        const ext = extname(filePath);
        const source = await readFile(filePath);
        const salt = `${ext}:q${quality}`;
        let result = await cache.get(source, salt);
        if (!result) {
          try {
            result = await reencode(sharp, source, ext, quality);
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
        this.info(`[fronton] compressed ${touched} image(s): ${formatBytes(originalBytes)} -> ${formatBytes(compressedBytes)} (-${pct}%)`);
      }
    },
  };
}
