import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDoctor } from "../src/doctor";
import { generateProject } from "../src/generate";
import { BACKEND_URL_PLACEHOLDER } from "../src/templates/base";

const cleanupDirs: string[] = [];
afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

/** A minimal backon backend, as detection and doctor see one. Written before
 * the project is generated when the project should detect it. */
async function writeBackend(workspace: string, opts: { port?: number; routes?: string[] } = {}) {
  const dir = join(workspace, "backend");
  await mkdir(join(dir, "src", "endpoints"), { recursive: true });
  await writeFile(join(dir, "package.json"), JSON.stringify({ dependencies: { "@mednours/backon": "latest" } }));
  await writeFile(join(dir, ".env"), `PORT=${opts.port ?? 3000}\n`);
  await writeFile(
    join(dir, "src", "endpoints", "index.ts"),
    (opts.routes ?? []).map((r) => `endpoints.route("/${r}", ${r}Routes);`).join("\n")
  );
  return dir;
}

/**
 * `backend` writes the sibling backend BEFORE scaffolding, so the generated
 * vite.config.ts actually gets a proxy entry — which is what the drift
 * checks below are about. `backendPort` then rewrites the backend's PORT
 * afterwards, reproducing the real sequence: scaffold, then change the port
 * on the backend and forget the frontend.
 */
async function project(
  opts: { routing?: boolean; backend?: { port?: number; routes?: string[] }; backendPort?: number } = {}
) {
  const workspace = await mkdtemp(join(tmpdir(), "create-fronton-quality-test-"));
  cleanupDirs.push(workspace);
  if (opts.backend) await writeBackend(workspace, opts.backend);
  const result = await generateProject({ projectName: "app", routing: opts.routing ?? true }, workspace);
  if (opts.backendPort !== undefined) {
    await writeFile(join(workspace, "backend", ".env"), `PORT=${opts.backendPort}\n`);
  }
  return { root: result.root, result, read: (rel: string) => readFile(join(result.root, rel), "utf-8") };
}

const find = (checks: Awaited<ReturnType<typeof runDoctor>>["checks"], label: string) =>
  checks.find((c) => c.label === label);

describe("error boundary", () => {
  // Verified against a real build before this was written: 404ing one route
  // chunk left a completely blank body with only a console error.
  it("is generated for every project and wired into main.tsx", async () => {
    for (const routing of [true, false]) {
      const { read } = await project({ routing });
      const boundary = await read("src/components/shared/ErrorBoundary.tsx");
      expect(boundary).toContain("static getDerivedStateFromError");
      expect(await read("src/main.tsx")).toContain("<ErrorBoundary>");
    }
  });

  // Outside Suspense, or it only catches errors thrown once a route has
  // already loaded — not the import failing, which is the common case.
  it("wraps Suspense rather than sitting inside it", async () => {
    const { read } = await project({ routing: true });
    const main = await read("src/main.tsx");
    expect(main.indexOf("<ErrorBoundary>")).toBeLessThan(main.indexOf("<Suspense"));
  });

  it("recognises a stale chunk separately from an ordinary error", async () => {
    const { read } = await project();
    const boundary = await read("src/components/shared/ErrorBoundary.tsx");
    expect(boundary).toContain("dynamically imported module");
    expect(boundary).toContain("This page needs a refresh");
    // Never reload automatically: if the chunk is missing for any other
    // reason that's an unbreakable refresh loop.
    expect(boundary).not.toMatch(/useEffect|componentDidMount/);
  });
});

describe("lint config", () => {
  it("enables both hooks rules as errors", async () => {
    const { read } = await project();
    const config = JSON.parse(await read(".oxlintrc.json"));
    expect(config.plugins).toContain("react");
    expect(config.rules["react-hooks/rules-of-hooks"]).toBe("error");
    expect(config.rules["react-hooks/exhaustive-deps"]).toBe("error");
  });

  // oxlint rather than ESLint because linting TS through ESLint needs
  // typescript-eslint, whose current release declares typescript <6.1.0
  // while this scaffold generates TypeScript 7.
  it("adds oxlint and a lint script", async () => {
    const { read } = await project();
    const pkg = JSON.parse(await read("package.json"));
    expect(pkg.devDependencies.oxlint).toBeTruthy();
    expect(pkg.scripts.lint).toBe("oxlint");
    expect(pkg.devDependencies["typescript-eslint"]).toBeUndefined();
  });
});

describe("doctor", () => {
  it("reports a healthy project cleanly", async () => {
    const { root } = await project({ backend: {} });
    const vercelPath = join(root, "vercel.json");
    const vercel = await readFile(vercelPath, "utf-8");
    await writeFile(vercelPath, vercel.replace(BACKEND_URL_PLACEHOLDER, "https://api.example.com"));
    const { checks, healthy } = await runDoctor(root);
    expect(healthy).toBe(true);
    expect(find(checks, "proxy")?.status).toBe("ok");
  });

  // The drift that actually happens: PORT changes in the backend's .env
  // long after scaffolding, and every request 502s with nothing saying why.
  it("catches a proxy pointing at the wrong port", async () => {
    const { root } = await project({ backend: { port: 3000 }, backendPort: 4400 });
    const { checks, healthy } = await runDoctor(root);
    expect(healthy).toBe(false);
    expect(find(checks, "proxy")?.detail).toMatch(/3000.*4400|4400.*3000/);
  });

  it("catches a synced client missing a route the backend now mounts", async () => {
    const { root } = await project({ backend: { routes: ["users", "orders"] } });
    await mkdir(join(root, "src", "lib"), { recursive: true });
    await writeFile(join(root, "src", "lib", "api.ts"), "export const usersApi = {\n};\n");
    const { checks } = await runDoctor(root);
    expect(find(checks, "api client")?.status).toBe("warn");
    expect(find(checks, "api client")?.detail).toContain("orders");
  });

  it("says nothing is wrong when the client covers every route", async () => {
    const { root } = await project({ backend: { routes: ["users"] } });
    await mkdir(join(root, "src", "lib"), { recursive: true });
    await writeFile(join(root, "src", "lib", "api.ts"), "export const usersApi = {\n};\n");
    expect(find((await runDoctor(root)).checks, "api client")?.status).toBe("ok");
  });

  // An eager route import still works — it just silently moves that page
  // into the main bundle, undoing the one thing this setup arranges for.
  it("catches a route that lost its lazy import", async () => {
    const { root } = await project();
    const routesPath = join(root, "src", "routes.tsx");
    const source = await readFile(routesPath, "utf-8");
    await writeFile(routesPath, source.replace(/const Home = lazy\([^;]+;/, 'import Home from "./pages/Home";'));
    const { checks } = await runDoctor(root);
    expect(find(checks, "code splitting")?.detail).toContain("Home");
  });

  it("catches routes.tsx losing the markers add-page needs", async () => {
    const { root } = await project();
    const routesPath = join(root, "src", "routes.tsx");
    const source = await readFile(routesPath, "utf-8");
    await writeFile(routesPath, source.replace(/^.*fronton:(pages|routes).*$/gm, ""));
    expect(find((await runDoctor(root)).checks, "routes")?.status).toBe("warn");
  });

  it("explains itself when run outside a fronton project", async () => {
    const empty = await mkdtemp(join(tmpdir(), "create-fronton-doctor-empty-"));
    cleanupDirs.push(empty);
    const { checks, healthy } = await runDoctor(empty);
    expect(healthy).toBe(false);
    expect(find(checks, "project")?.detail).toMatch(/vite\.config\.ts/);
  });
});
