import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { componentNameFor, renderComponent } from "./templates/router";

export interface AddComponentResult {
  componentName: string;
  /** Absolute path of the created component. */
  path: string;
}

const VALID_NAME = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/i;

export async function addComponent(name: string, cwd: string = process.cwd()): Promise<AddComponentResult> {
  const cleaned = name.trim();
  if (!cleaned || !VALID_NAME.test(cleaned)) {
    throw new Error(
      `"${name}" isn't a usable component name. Use a single word, or hyphen/underscore-separated words — e.g. \`button\`, \`nav-bar\`, \`UserCard\`.`
    );
  }

  const componentName = componentNameFor(cleaned);
  const path = join(cwd, "src", "components", `${componentName}.tsx`);

  try {
    await access(path);
    throw new Error(`src/components/${componentName}.tsx already exists.`);
  } catch (err) {
    // access() rejects when the file doesn't exist, which is the case we
    // want — only the explicit "already exists" above should propagate.
    if (err instanceof Error && err.message.includes("already exists")) throw err;
  }

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, renderComponent(componentName));

  return { componentName, path };
}
