import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Media re-encoding (sharp for images, ffmpeg for video) is real CPU work —
// seconds per file for images, potentially much longer per video — and the
// input rarely changes between builds. Without a cache, every `vite build`
// (including every CI run) pays that cost again for assets that are
// byte-for-byte identical to last time. Keyed off a hash of the asset's own
// content plus the encode settings (so changing quality/crf options busts
// the cache correctly, same idea as buildClassMap's salt), not off a
// filename or mtime — a renamed-but-identical file still hits the cache, and
// changed encode options never serve a stale result.
function hashKey(content: Buffer, salt: string): string {
  return createHash("sha256").update(salt).update(content).digest("hex");
}

export interface MediaCache {
  get(content: Buffer, salt: string): Promise<Buffer | undefined>;
  set(content: Buffer, salt: string, result: Buffer): Promise<void>;
}

export function createMediaCache(cacheDir: string): MediaCache {
  return {
    async get(content, salt) {
      const path = join(cacheDir, hashKey(content, salt));
      if (!existsSync(path)) return undefined;
      try {
        return await readFile(path);
      } catch {
        return undefined;
      }
    },
    async set(content, salt, result) {
      await mkdir(cacheDir, { recursive: true });
      await writeFile(join(cacheDir, hashKey(content, salt)), result);
    },
  };
}

// Lives under node_modules/.cache by convention (same place Vite, Babel, and
// most other build tooling put their own caches) — safe to delete any time,
// gitignored by default since node_modules/ already is.
export const DEFAULT_CACHE_DIR = "node_modules/.cache/fronton-media";
