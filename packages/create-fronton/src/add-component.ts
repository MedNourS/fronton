import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { componentNameFor, pageGroupsFrom, renderComponent } from "./templates/router";

export interface AddComponentResult {
  componentName: string;
  /** The directory under src/components/ this landed in. */
  group: string;
  /** Absolute path of the created component. */
  path: string;
  /** Non-fatal observations — e.g. a group that matches no known page. */
  notes: string[];
}

const SEGMENT = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/i;

/** Where a component with no explicit group goes: used by more than one page, or not tied to one yet. */
export const DEFAULT_GROUP = "shared";

export async function addComponent(input: string, cwd: string = process.cwd()): Promise<AddComponentResult> {
  // Empty segments are not filtered out: "home/" would otherwise collapse
  // to a bare "home" and quietly produce shared/Home.tsx, which is a
  // component the user never asked for, in a group they didn't mean.
  const parts = input.trim().split("/");

  if (parts.length > 2 || parts.length === 0 || !parts.every((part) => SEGMENT.test(part))) {
    throw new Error(
      `"${input}" isn't a usable component name. Use <name> or <group>/<name> — e.g. \`button\`, \`shared/nav-bar\`, \`home/hero\`. The group is the page it belongs to, or "shared".`
    );
  }

  const group = (parts.length === 2 ? (parts[0] as string) : DEFAULT_GROUP).toLowerCase();
  const componentName = componentNameFor(parts[parts.length - 1] as string);
  const path = join(cwd, "src", "components", group, `${componentName}.tsx`);

  const notes: string[] = [];

  // A group that matches no page and isn't "shared" is usually a typo
  // ("hom/hero"), and the symptom otherwise is a component that's simply
  // somewhere you won't look for it later. Worth saying, not worth
  // blocking on: grouping by something other than a route (a feature, a
  // layout) is a legitimate choice.
  if (group !== DEFAULT_GROUP) {
    try {
      const pages = pageGroupsFrom(await readFile(join(cwd, "src", "routes.tsx"), "utf-8"));
      if (pages.length > 0 && !pages.includes(group)) {
        notes.push(
          `"${group}" doesn't match any page in src/routes.tsx (${pages.join(", ")}). Fine if that's deliberate — otherwise check the spelling, or use "${DEFAULT_GROUP}".`
        );
      }
    } catch {
      // No routes.tsx — a project scaffolded without routing has no pages
      // to check a group against, and grouping is still useful there.
    }
  }

  let exists = false;
  try {
    await access(path);
    exists = true;
  } catch {
    // doesn't exist — the normal case
  }
  if (exists) {
    throw new Error(`src/components/${group}/${componentName}.tsx already exists.`);
  }

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, renderComponent(componentName, group));

  return { componentName, group, path, notes };
}
