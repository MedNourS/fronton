import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMediaCache } from "../src/media/cache";

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function makeCacheDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "fronton-media-cache-test-"));
  cleanupDirs.push(dir);
  return dir;
}

describe("createMediaCache", () => {
  it("returns undefined on a miss, then the stored bytes on a hit with the same content + salt", async () => {
    const cache = createMediaCache(await makeCacheDir());
    const content = Buffer.from("original bytes");
    const result = Buffer.from("compressed bytes");

    expect(await cache.get(content, "salt-a")).toBeUndefined();
    await cache.set(content, "salt-a", result);
    expect(await cache.get(content, "salt-a")).toEqual(result);
  });

  it("misses when the content differs, even with the same salt", async () => {
    const cache = createMediaCache(await makeCacheDir());
    await cache.set(Buffer.from("content 1"), "salt", Buffer.from("result 1"));
    expect(await cache.get(Buffer.from("content 2"), "salt")).toBeUndefined();
  });

  it("misses when the salt differs, even with identical content — so changing encode options busts the cache", async () => {
    const cache = createMediaCache(await makeCacheDir());
    const content = Buffer.from("same content");
    await cache.set(content, "quality:75", Buffer.from("result at q75"));
    expect(await cache.get(content, "quality:60")).toBeUndefined();
  });

  it("creates the cache directory lazily on first set, not on construction", async () => {
    const dir = await makeCacheDir();
    const cacheDir = join(dir, "nested", "cache");
    const cache = createMediaCache(cacheDir);
    await cache.set(Buffer.from("x"), "s", Buffer.from("y"));
    expect(await cache.get(Buffer.from("x"), "s")).toEqual(Buffer.from("y"));
  });
});
