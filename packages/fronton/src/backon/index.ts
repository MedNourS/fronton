import type { ProxyOptions } from "vite";

// resolveApiBaseUrl() deliberately does NOT live in this file, even though
// it's conceptually "the other half" of backonProxy below — see
// src/client.ts for why. Node-side config helpers (this file) and browser
// runtime helpers (client.ts) are shipped as two separate package entry
// points on purpose, so importing one never drags the other's
// dependencies into the wrong bundle.

export interface BackonProxyOptions {
  /** Path prefix on the dev server that gets forwarded to the backend. Default "/api". */
  prefix?: string;
  /**
   * Strip `prefix` before forwarding, so a request to `/api/users` reaches
   * the backend as `/users` — matching how backon mounts routes at their
   * real path (`endpoints.route("/users", ...)`), not under an `/api`
   * namespace of their own. Default true.
   */
  stripPrefix?: boolean;
}

/**
 * Builds a Vite dev-server `server.proxy` entry pointed at a backon
 * backend, so `fetch("/api/users")` from the frontend during `bun run dev`
 * reaches the real backend without a CORS round-trip or hardcoded port —
 * only the production build needs `VITE_API_BASE_URL` (or same-origin
 * deployment) at all. `target` is a full origin, e.g.
 * `http://localhost:3000` — create-fronton fills this in automatically
 * when it detects a sibling backon backend at scaffold time; set it by
 * hand otherwise.
 */
export function backonProxy(target: string, options: BackonProxyOptions = {}): Record<string, ProxyOptions> {
  const { prefix = "/api", stripPrefix = true } = options;

  return {
    [prefix]: {
      target,
      changeOrigin: true,
      ...(stripPrefix ? { rewrite: (path: string) => path.replace(new RegExp(`^${prefix}`), "") } : {}),
    },
  };
}
