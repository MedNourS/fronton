import { compression } from "vite-plugin-compression2";
import type { Plugin } from "vite";
import type { ViteCompressionPluginOption } from "vite-plugin-compression2";

export interface FrontonCompressionOptions {
  /**
   * Minimum file size (bytes) before a compressed copy is even attempted.
   * Compressing a 200-byte chunk just adds build time and a slightly
   * bigger deploy for no real win. Default 1024 (1 KiB).
   */
  threshold?: number;
  /**
   * Keep both the original and compressed assets in the build output
   * (default) so a host that doesn't serve precompressed files still
   * works — set to true only if you know your host always serves the
   * compressed variant when the client accepts it (e.g. it rewrites
   * Accept-Encoding: br to *.br transparently) and you want the smaller
   * deploy.
   */
  deleteOriginalAssets?: boolean;
  /** Passed straight through to vite-plugin-compression2 for anything not covered above. */
  overrides?: Partial<ViteCompressionPluginOption>;
}

/**
 * Gzip + Brotli compression for the production build, on by default in
 * every fronton-scaffolded project. One plugin, both algorithms — most
 * static hosts (Vercel included) will serve whichever the browser's
 * Accept-Encoding actually asks for, so there's no real reason to ship
 * only one.
 */
export function frontonCompression(options: FrontonCompressionOptions = {}): Plugin {
  const { threshold = 1024, deleteOriginalAssets = false, overrides = {} } = options;

  return compression({
    algorithms: ["gzip", "brotliCompress"],
    threshold,
    deleteOriginalAssets,
    skipIfLargerOrEqual: true,
    ...overrides,
  });
}
