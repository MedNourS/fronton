import { gzipSync } from "node:zlib";
import type { Plugin } from "vite";

export interface BundleReportOptions {
  /** Warn when an uncompressed JS/CSS asset exceeds this size in KB. Defaults to 250. */
  warnThresholdKb?: number;
  /** Disable console output while still collecting metrics (e.g. in custom reporters/tests). */
  silent?: boolean;
  /** Optional callback receiving the computed chunk entries sorted largest-first. */
  onReport?: (entries: BundleAssetReport[]) => void;
}

export interface BundleAssetReport {
  fileName: string;
  rawBytes: number;
  gzipBytes: number;
  oversized: boolean;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

/** Computes raw and gzip byte sizes for every emitted JS/CSS bundle asset. */
export function summarizeBundleAssets(
  bundle: Record<string, { type: string; code?: string; source?: string | Uint8Array }>,
  warnThresholdKb = 250
): BundleAssetReport[] {
  const thresholdBytes = warnThresholdKb * 1024;
  const reports: BundleAssetReport[] = [];

  for (const [fileName, item] of Object.entries(bundle)) {
    if (!/\.(?:m?js|css)$/.test(fileName)) continue;
    const raw =
      item.type === "chunk"
        ? Buffer.from(item.code ?? "", "utf-8")
        : typeof item.source === "string"
          ? Buffer.from(item.source, "utf-8")
          : Buffer.from(item.source ?? new Uint8Array());
    const gzipBytes = gzipSync(raw).length;
    reports.push({
      fileName,
      rawBytes: raw.length,
      gzipBytes,
      oversized: raw.length > thresholdBytes,
    });
  }

  reports.sort((a, b) => b.rawBytes - a.rawBytes);
  return reports;
}

/**
 * Zero-dependency Vite plugin that logs a sorted raw + gzip bundle breakdown
 * at the end of `vite build` and flags oversized chunks that need lazy splitting.
 */
export function bundleReport(options: BundleReportOptions = {}): Plugin {
  const warnThresholdKb = options.warnThresholdKb ?? 250;

  return {
    name: "fronton:bundle-report",
    apply: "build",
    generateBundle(_outputOptions, bundle) {
      const entries = summarizeBundleAssets(bundle as Record<string, any>, warnThresholdKb);
      options.onReport?.(entries);
      if (options.silent || entries.length === 0) return;

      console.log("\n[fronton] Bundle report:");
      for (const entry of entries) {
        const flag = entry.oversized ? `  [> ${warnThresholdKb} kB — consider lazy()]` : "";
        console.log(`  ${entry.fileName.padEnd(38)} ${formatKb(entry.rawBytes).padStart(10)}  (gzip ${formatKb(entry.gzipBytes)})${flag}`);
      }
      console.log();
    },
  };
}
