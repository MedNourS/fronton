import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { detectBackonBackend } from "./backon-detect";
import { BACKEND_URL_PLACEHOLDER } from "./templates/base";

/**
 * Checks the handful of things that go wrong in a fronton project without
 * announcing themselves — where the symptom is a request that 502s, a
 * client that's missing a route you added, or a page that never renders,
 * and nothing says why.
 *
 * Deliberately not a linter and not a typechecker: `bun run lint` and
 * `bun run typecheck` already do those better. This only looks at the
 * seams between the frontend, the backend next to it, and the generated
 * files that connect them — the places where two things drift apart and
 * neither one is wrong on its own.
 */

export type CheckStatus = "ok" | "warn" | "info";

export interface Check {
  status: CheckStatus;
  label: string;
  detail: string;
}

export interface DoctorReport {
  checks: Check[];
  /** True when nothing needs attention. */
  healthy: boolean;
}

async function readIfPresent(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf-8");
  } catch {
    return undefined;
  }
}

/** Route names mounted in a backon backend's endpoints index — the same source generate-client reads. */
function mountedRoutes(endpointsIndex: string): string[] {
  return Array.from(endpointsIndex.matchAll(/endpoints\.(?:route|use)\("\/([a-z0-9-]+)"/g)).map(
    (m) => m[1] as string
  );
}

/** Endpoint objects a synced client exports, e.g. "usersApi" -> "users". */
function syncedRoutes(apiClient: string): string[] {
  return Array.from(apiClient.matchAll(/^export const (\w+?)Api = \{/gm)).map((m) =>
    (m[1] as string).toLowerCase()
  );
}

export async function runDoctor(cwd: string = process.cwd()): Promise<DoctorReport> {
  const checks: Check[] = [];

  const viteConfig = await readIfPresent(join(cwd, "vite.config.ts"));
  if (viteConfig === undefined) {
    checks.push({
      status: "warn",
      label: "project",
      detail: "No vite.config.ts here — run this from the root of a fronton project.",
    });
    return { checks, healthy: false };
  }

  const backend = await detectBackonBackend(cwd);
  const proxyTarget = viteConfig.match(/backonProxy\("http:\/\/localhost:(\d+)"\)/);

  if (!backend) {
    checks.push({
      status: proxyTarget ? "warn" : "info",
      label: "backend",
      detail: proxyTarget
        ? `vite.config.ts proxies to port ${proxyTarget[1]}, but there's no sibling backend/, server/ or api/ depending on @mednours/backon any more. Requests to /api will 502.`
        : "No sibling backon backend, and no proxy configured. Nothing to check.",
    });
  } else {
    checks.push({ status: "ok", label: "backend", detail: `../${backend.name}, port ${backend.port}` });

    // The drift that actually happens: the backend's PORT is changed in
    // .env long after scaffolding, and vite.config.ts still points at the
    // old one. Every request 502s and the proxy says nothing about why.
    if (!proxyTarget) {
      checks.push({
        status: "warn",
        label: "proxy",
        detail: `Found ../${backend.name} but vite.config.ts has no backonProxy() entry — add server: { proxy: backonProxy("http://localhost:${backend.port}") }.`,
      });
    } else if (Number(proxyTarget[1]) !== backend.port) {
      checks.push({
        status: "warn",
        label: "proxy",
        detail: `vite.config.ts proxies to port ${proxyTarget[1]}, but ../${backend.name} declares PORT=${backend.port}. Requests will 502 until they match.`,
      });
    } else {
      checks.push({ status: "ok", label: "proxy", detail: `/api -> localhost:${backend.port}` });
    }

    // A synced client goes stale the moment a route is added on the
    // backend. Nothing breaks loudly — the function you want simply isn't
    // there, which reads as "I haven't written it yet".
    const apiClient = await readIfPresent(join(cwd, "src", "lib", "api.ts"));
    const endpointsIndex = await readIfPresent(join(backend.dir, "src", "endpoints", "index.ts"));
    if (apiClient === undefined) {
      checks.push({
        status: "info",
        label: "api client",
        detail: "No src/lib/api.ts — run `bun run sync-api` to generate a typed client from the backend.",
      });
    } else if (endpointsIndex !== undefined) {
      const missing = mountedRoutes(endpointsIndex).filter((r) => !syncedRoutes(apiClient).includes(r));
      checks.push(
        missing.length > 0
          ? {
              status: "warn",
              label: "api client",
              detail: `src/lib/api.ts is missing ${missing.join(", ")} — re-run \`bun run sync-api\`.`,
            }
          : { status: "ok", label: "api client", detail: "src/lib/api.ts covers every mounted route" }
      );
    }
  }

  // add-page edits routes.tsx at these comments. Delete them and the
  // command stops working, with the failure landing at the moment you're
  // trying to add a page rather than now.
  const routes = await readIfPresent(join(cwd, "src", "routes.tsx"));
  if (routes !== undefined) {
    const intact = routes.includes("fronton:pages") && routes.includes("fronton:routes");
    checks.push(
      intact
        ? { status: "ok", label: "routes", detail: "src/routes.tsx markers intact — add-page will work" }
        : {
            status: "warn",
            label: "routes",
            detail: "src/routes.tsx has lost its fronton:pages / fronton:routes markers, so add-page can't insert into it.",
          }
    );

    // A route that isn't lazy still works — it just quietly moves that
    // page into the main bundle, which is the one thing this setup is
    // arranged to avoid.
    const eager = Array.from(routes.matchAll(/^import (\w+) from "\.\/pages\//gm)).map((m) => m[1]);
    if (eager.length > 0) {
      checks.push({
        status: "warn",
        label: "code splitting",
        detail: `${eager.join(", ")} ${eager.length === 1 ? "is" : "are"} imported eagerly in src/routes.tsx, so ${eager.length === 1 ? "it ships" : "they ship"} in the main bundle instead of ${eager.length === 1 ? "its own chunk" : "their own chunks"}. Use lazy(() => import(...)).`,
      });
    }
  }

  const envExample = await readIfPresent(join(cwd, ".env.example"));
  const env = await readIfPresent(join(cwd, ".env"));
  if (envExample?.includes("VITE_API_BASE_URL") && env?.match(/^VITE_API_BASE_URL=\S/m)) {
    checks.push({
      status: "info",
      label: "env",
      detail: "VITE_API_BASE_URL is set locally, which overrides the dev proxy. Leave it empty unless you're pointing at a deployed backend.",
    });
  }

  // The /api rewrite in vercel.json ships pointing at a placeholder host
  // that never resolves. Left in place, every API call fails in production
  // while working fine locally through the dev proxy, which only shows up
  // after a deploy.
  const vercelJson = await readIfPresent(join(cwd, "vercel.json"));
  if (vercelJson?.includes(BACKEND_URL_PLACEHOLDER)) {
    checks.push({
      status: "warn",
      label: "vercel.json",
      detail: `The /api rewrite still points at ${BACKEND_URL_PLACEHOLDER}. Replace it with your deployed backend's URL, or API calls will fail in production.`,
    });
  }

  return { checks, healthy: !checks.some((c) => c.status === "warn") };
}
