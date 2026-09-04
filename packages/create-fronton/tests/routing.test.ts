import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addComponent } from "../src/add-component";
import { addPage } from "../src/add-page";
import { generateProject } from "../src/generate";
import { componentNameFor, insertRoute, renderRoutesTsx, routePathFor } from "../src/templates/router";

const cleanupDirs: string[] = [];
afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function project(routing = true) {
  const cwd = await mkdtemp(join(tmpdir(), "create-fronton-routing-test-"));
  cleanupDirs.push(cwd);
  const result = await generateProject({ projectName: "app", routing }, cwd);
  return { result, read: (rel: string) => readFile(join(result.root, rel), "utf-8"), root: result.root };
}

describe("slug parsing", () => {
  it.each([
    ["about", "About", "/about"],
    ["nav-bar", "NavBar", "/nav-bar"],
    ["blog/post", "BlogPost", "/blog/post"],
    ["users/:id", "UsersId", "/users/:id"],
  ])("%s -> %s at %s", (slug, name, path) => {
    expect(componentNameFor(slug)).toBe(name);
    expect(routePathFor(slug)).toBe(path);
  });
});

describe("insertRoute", () => {
  // The catch-all has to stay last or it swallows everything after it —
  // which is the entire reason insertion is anchored to a marker sitting
  // above it rather than appended to the array.
  it("inserts above the catch-all, not after it", () => {
    const { code } = insertRoute(renderRoutesTsx(), "About", "/about");
    expect(code.indexOf('path: "/about"')).toBeLessThan(code.indexOf('path: "*"'));
  });

  it("adds the lazy import in the same form as the generated ones", () => {
    const { code } = insertRoute(renderRoutesTsx(), "About", "/about");
    expect(code).toContain('const About = lazy(() => import("./pages/About"));');
  });

  it("keeps both markers so a second add-page still works", () => {
    const once = insertRoute(renderRoutesTsx(), "About", "/about").code;
    const twice = insertRoute(once, "Contact", "/contact");
    expect(twice.conflict).toBeUndefined();
    expect(twice.code).toContain('path: "/about"');
    expect(twice.code).toContain('path: "/contact"');
  });

  it.each([
    ["About", "/other", /already imported/],
    ["Other", "/about", /already routed/],
  ])("refuses to duplicate an existing %s", (name, path, message) => {
    const once = insertRoute(renderRoutesTsx(), "About", "/about").code;
    expect(insertRoute(once, name, path).conflict).toMatch(message);
  });

  it("reports a helpful conflict when the markers are gone", () => {
    const stripped = renderRoutesTsx().replace(/^.*fronton:(pages|routes).*$/gm, "");
    expect(insertRoute(stripped, "About", "/about").conflict).toMatch(/marker/);
  });
});

describe("generateProject with routing", () => {
  it("generates a route table and pages instead of a flat App.tsx", async () => {
    const { result, read } = await project();
    expect(result.routing).toBe(true);
    const written = result.filesWritten.map((f) => f.replace(result.root + "/", ""));
    expect(written).toContain("src/routes.tsx");
    expect(written).toContain("src/pages/Home.tsx");
    expect(written).toContain("src/pages/NotFound.tsx");
    expect(written).not.toContain("src/App.tsx");
    // React.lazy needs a default export.
    expect(await read("src/pages/Home.tsx")).toContain("export default function Home()");
  });

  it("adds react-router and the add-page alias", async () => {
    const { read } = await project();
    const pkg = JSON.parse(await read("package.json"));
    expect(pkg.dependencies["react-router"]).toBeTruthy();
    expect(pkg.scripts["add-page"]).toBe("bunx create-fronton add-page");
  });

  // Without this, a refresh or a shared deep link asks Vercel for a file
  // that isn't there and 404s. Vercel applies rewrites only after the
  // filesystem check, so it can't shadow the hashed assets.
  it("adds an SPA fallback rewrite to vercel.json", async () => {
    const { read } = await project();
    expect(JSON.parse(await read("vercel.json")).rewrites).toEqual([
      { source: "/(.*)", destination: "/index.html" },
    ]);
  });

  it("leaves the flat structure and vercel.json alone when routing is off", async () => {
    const { result, read } = await project(false);
    expect(result.routing).toBe(false);
    const written = result.filesWritten.map((f) => f.replace(result.root + "/", ""));
    expect(written).toContain("src/App.tsx");
    expect(written).not.toContain("src/routes.tsx");
    expect(JSON.parse(await read("package.json")).dependencies["react-router"]).toBeUndefined();
    expect(JSON.parse(await read("vercel.json")).rewrites).toBeUndefined();
  });
});

describe("addPage", () => {
  it("writes the page and routes it", async () => {
    const { root, read } = await project();
    const { componentName, routePath } = await addPage("about", root);
    expect(componentName).toBe("About");
    expect(routePath).toBe("/about");
    expect(await read("src/pages/About.tsx")).toContain("export default function About()");
    expect(await read("src/routes.tsx")).toContain('path: "/about"');
  });

  it("handles a param route", async () => {
    const { root, read } = await project();
    await addPage("users/:id", root);
    expect(await read("src/routes.tsx")).toContain('path: "/users/:id"');
    expect(await read("src/pages/UsersId.tsx")).toBeTruthy();
  });

  it.each(["", "Not A Slug", "about!"])("rejects %j as a route", async (slug) => {
    const { root } = await project();
    await expect(addPage(slug, root)).rejects.toThrow(/usable route/);
  });

  // Overwriting a component to repair a missing route entry would destroy
  // work to fix bookkeeping — the wrong trade.
  it("refuses to overwrite an existing page component", async () => {
    const { root } = await project();
    await mkdir(join(root, "src", "pages"), { recursive: true });
    await writeFile(join(root, "src", "pages", "About.tsx"), "// mine\n");
    await expect(addPage("about", root)).rejects.toThrow(/already exists/);
    expect(await readFile(join(root, "src", "pages", "About.tsx"), "utf-8")).toBe("// mine\n");
  });

  it("explains itself in a project scaffolded without routing", async () => {
    const { root } = await project(false);
    await expect(addPage("about", root)).rejects.toThrow(/without routing/);
  });
});

describe("addComponent", () => {
  it("writes a named-export component with typed props", async () => {
    const { root, read } = await project();
    const { componentName } = await addComponent("nav-bar", root);
    expect(componentName).toBe("NavBar");
    const source = await read("src/components/NavBar.tsx");
    expect(source).toContain("export function NavBar(");
    expect(source).toContain("export interface NavBarProps");
    expect(source).not.toContain("export default");
  });

  it("works without routing — a component isn't a route", async () => {
    const { root } = await project(false);
    await expect(addComponent("button", root)).resolves.toBeTruthy();
  });

  it("refuses to overwrite an existing component", async () => {
    const { root } = await project();
    await addComponent("button", root);
    await expect(addComponent("button", root)).rejects.toThrow(/already exists/);
  });

  it.each(["", "nav bar", "nav/bar"])("rejects %j as a name", async (name) => {
    const { root } = await project();
    await expect(addComponent(name, root)).rejects.toThrow(/usable component name/);
  });
});
