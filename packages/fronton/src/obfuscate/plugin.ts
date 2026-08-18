import type { Plugin, Rollup } from "vite";
import { buildClassMap } from "./hash";
import { collectClassesFromCss, rewriteCssClasses } from "./rewrite-css";
import { rewriteTextOutput } from "./rewrite-text";

export interface ObfuscateTailwindOptions {
  /** Turn the whole plugin off without removing it from vite.config.ts — useful for a one-off debug build. Default true. */
  enabled?: boolean;
  /**
   * Specific class names to never rename — for classes an external
   * stylesheet, an end-to-end test selector, or a third-party script
   * depends on by their real Tailwind name.
   */
  safelist?: string[];
  /**
   * Mixed into every class's hash. Two fronton projects with an identical
   * safelist and class set otherwise produce identical hashes; set this
   * (e.g. to the project name) if that's not what you want.
   */
  salt?: string;
}

const CSS_EXT = /\.css$/;
const JS_HTML_EXT = /\.(?:m?js|html)$/;

/**
 * Build-only Vite plugin: after Tailwind's CSS and the JS bundle are both
 * fully generated, hashes every real Tailwind utility class Tailwind
 * actually emitted and rewrites both the stylesheet and known-safe
 * class-bearing text in the JS/HTML output to match. Deliberately does
 * nothing in dev (`apply: "build"`) — hashing classes on every HMR update
 * would make dev tools useless without buying anything, since dev output
 * never ships.
 *
 * Runs in `generateBundle`, strictly after Tailwind's own plugin has
 * finished generating CSS and Rollup/Rolldown has finished bundling and
 * minifying JS — so there's no ordering dependency on how @tailwindcss/vite
 * scans source files for content, and no dependency on any particular
 * class-merging helper's name surviving minification (it usually doesn't —
 * `clsx(...)` routinely comes out the other side as `u(...)`). This plugin
 * never looks at source at all; it only ever rewrites finished output,
 * matched against the real generated CSS.
 */
export function obfuscateTailwind(options: ObfuscateTailwindOptions = {}): Plugin {
  const { enabled = true, safelist = [], salt = "" } = options;

  return {
    name: "fronton:obfuscate-tailwind",
    apply: "build",
    enforce: "post",
    generateBundle(_outputOptions, bundle) {
      if (!enabled) return;

      const cssAssets = Object.values(bundle).filter(
        (item): item is Rollup.OutputAsset => item.type === "asset" && CSS_EXT.test(item.fileName)
      );
      if (cssAssets.length === 0) return; // nothing to rename against — leave everything alone rather than guess

      const allClasses = new Set<string>();
      for (const asset of cssAssets) {
        const source = typeof asset.source === "string" ? asset.source : Buffer.from(asset.source).toString("utf-8");
        for (const className of collectClassesFromCss(source)) allClasses.add(className);
      }
      for (const skip of safelist) allClasses.delete(skip);
      if (allClasses.size === 0) return;

      const map = buildClassMap(allClasses, salt);

      for (const asset of cssAssets) {
        const source = typeof asset.source === "string" ? asset.source : Buffer.from(asset.source).toString("utf-8");
        asset.source = rewriteCssClasses(source, map);
      }

      let renamedTokens = 0;
      for (const item of Object.values(bundle)) {
        if (!JS_HTML_EXT.test(item.fileName)) continue;
        if (item.type === "chunk") {
          const chunk = item as Rollup.OutputChunk;
          const { code, count } = rewriteTextOutput(chunk.code, map);
          chunk.code = code;
          renamedTokens += count;
        } else {
          const source = typeof item.source === "string" ? item.source : Buffer.from(item.source).toString("utf-8");
          const { code, count } = rewriteTextOutput(source, map);
          item.source = code;
          renamedTokens += count;
        }
      }

      this.info(
        `[fronton] obfuscated ${map.size} Tailwind class name(s) across ${cssAssets.length} stylesheet(s) (${renamedTokens} usage site(s) rewritten in built JS/HTML)`
      );
    },
  };
}
