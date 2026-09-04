import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { componentNameFor, insertRoute, renderPage, routePathFor } from "./templates/router";

export interface AddPageResult {
  componentName: string;
  routePath: string;
  /** Absolute path of the created page component. */
  pagePath: string;
  routesPath: string;
}

const VALID_SLUG = /^[a-z0-9]+(?:[-_][a-z0-9]+)*(?:\/:?[a-z0-9]+(?:[-_][a-z0-9]+)*)*$/i;

export async function addPage(slug: string, cwd: string = process.cwd()): Promise<AddPageResult> {
  const cleaned = slug.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!cleaned || !VALID_SLUG.test(cleaned)) {
    throw new Error(
      `"${slug}" isn't a usable route. Use lowercase segments, optionally nested, with :params — e.g. \`about\`, \`blog/post\`, \`users/:id\`.`
    );
  }

  const routesPath = join(cwd, "src", "routes.tsx");
  let routesSource: string;
  try {
    routesSource = await readFile(routesPath, "utf-8");
  } catch {
    throw new Error(
      "No src/routes.tsx here — this project was scaffolded without routing. Add react-router and a route table by hand, or scaffold a new project and answer yes to the routing question."
    );
  }

  const componentName = componentNameFor(cleaned);
  const routePath = routePathFor(cleaned);
  const pagePath = join(cwd, "src", "pages", `${componentName}.tsx`);

  // Check the component file separately from the route table: a page whose
  // file exists but isn't routed is a real state to be in (someone deleted
  // the route entry, or wrote the component first), and silently
  // overwriting their component to fix the route would be the wrong repair.
  let pageExists = false;
  try {
    await access(pagePath);
    pageExists = true;
  } catch {
    // doesn't exist — the normal case
  }
  if (pageExists) {
    throw new Error(`src/pages/${componentName}.tsx already exists. Delete it first, or pick another name.`);
  }

  const { code, conflict } = insertRoute(routesSource, componentName, routePath);
  if (conflict) throw new Error(conflict);

  await mkdir(dirname(pagePath), { recursive: true });
  await writeFile(pagePath, renderPage(componentName, routePath));
  await writeFile(routesPath, code);

  return { componentName, routePath, pagePath, routesPath };
}
