import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateProject } from "../src/generate";
import { listProjectComponents, parseRoutesSummary, renderFrontonTuiFrame, type FrontonSnapshot } from "../src/tui";

const cleanupDirs: string[] = [];
afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe("fronton studio TUI helpers", () => {
  it("parses routes, lists components, includes studio script, and renders tabs", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "create-fronton-studio-test-"));
    cleanupDirs.push(cwd);

    const { root } = await generateProject({ projectName: "studio-app", routing: true }, cwd);
    const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf-8"));
    expect(pkg.scripts.studio).toBe("bunx create-fronton studio");

    const routesSource = await readFile(join(root, "src/routes.tsx"), "utf-8");
    const pages = parseRoutesSummary(routesSource);
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.every((p) => p.lazy)).toBe(true);

    await mkdir(join(root, "src/components/shared"), { recursive: true });
    await writeFile(join(root, "src/components/shared/Button.tsx"), "export function Button() { return null; }\n");
    const components = await listProjectComponents(root);
    expect(components.some((c) => c.group === "shared" && c.name === "Button")).toBe(true);

    const snapshot: FrontonSnapshot = {
      root,
      projectName: "studio-app",
      routingEnabled: true,
      pages,
      components,
      hasVercelPlaceholder: false,
      checks: [{ status: "ok", label: "routes", detail: "markers intact" }],
      healthy: true,
    };

    expect(renderFrontonTuiFrame(snapshot, { tab: "pages", selectedIndex: 0 }, 100, 24)).toContain("fronton studio");
    expect(renderFrontonTuiFrame(snapshot, { tab: "components", selectedIndex: 0 }, 100, 24)).toContain("shared/Button");
    expect(renderFrontonTuiFrame(snapshot, { tab: "doctor", selectedIndex: 0 }, 100, 24)).toContain("markers intact");
  });
});
