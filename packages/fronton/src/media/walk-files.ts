import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { extname } from "./format-bytes";

/**
 * Recursively lists every file under `dir` whose extension is in `extSet`.
 *
 * Why this walks the real output directory instead of Rollup's in-memory
 * bundle (what obfuscateTailwind's generateBundle hook does): Vite copies
 * `public/` straight to `outDir` as a separate step outside Rollup's own
 * bundle machinery entirely — those files never appear in a `generateBundle`
 * hook's bundle object at all. A hero video or photo dropped in `public/`
 * (the common case — that's exactly how lestudioevents' own Hero_Video.mp4
 * is set up) would silently never get touched by a generateBundle-based
 * version of this plugin. Walking `outDir` after everything (Rollup's own
 * output *and* the public/ copy) has actually been written to disk is the
 * only way to reach both.
 */
export async function walkFiles(dir: string, extSet: Set<string>): Promise<string[]> {
  let entries: Array<{ name: string; isDirectory(): boolean; isFile(): boolean }>;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(full, extSet)));
    } else if (entry.isFile() && extSet.has(extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}
