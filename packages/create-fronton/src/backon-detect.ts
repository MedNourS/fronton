import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface BackonBackend {
  /** Absolute path to the detected backend project's root. */
  dir: string;
  /** Directory name relative to the parent scanned (e.g. "backend") — what create-fronton tells the user it found. */
  name: string;
  /** Port the backend's .env.example declares, or 3000 (backon's own scaffold default) if none is found. */
  port: number;
}

const CANDIDATE_NAMES = ["backend", "server", "api"];

async function readJson(path: string): Promise<Record<string, unknown> | undefined> {
  try {
    return JSON.parse(await readFile(path, "utf-8"));
  } catch {
    return undefined;
  }
}

// Deliberately tolerant about how PORT is written, because getting this
// wrong is silent: an unmatched line falls through to the 3000 default and
// wires the dev proxy at a backend that isn't there, with nothing to
// explain why every request 502s. Handles leading whitespace, a `export `
// prefix, spaces around `=`, and single/double quotes around the value —
// all of which are ordinary in a hand-edited .env and none of which the
// original anchored `/^PORT=(\d+)/` matched. A commented-out `# PORT=...`
// still correctly does not match.
const PORT_LINE = /^[ \t]*(?:export[ \t]+)?PORT[ \t]*=[ \t]*["']?(\d+)["']?[ \t]*$/m;

async function readPort(backendDir: string): Promise<number> {
  for (const file of [".env", ".env.example"]) {
    try {
      const contents = await readFile(join(backendDir, file), "utf-8");
      const match = contents.match(PORT_LINE);
      if (match) return Number(match[1]);
    } catch {
      // file doesn't exist — try the next one, or fall through to the default below
    }
  }
  return 3000; // create-backon's own generated .env.example default
}

/**
 * Looks for a backon backend as a sibling of `cwd` (the fronton project
 * being scaffolded) — the monorepo layout a `backend/` + `frontend/` pair
 * naturally falls into. Checks a short list of common directory names
 * rather than requiring one specific name, and confirms it's really a
 * backon project (not just any folder called "backend") by checking its
 * package.json for `@mednours/backon` as a real dependency, so an
 * unrelated sibling folder never gets wired up by accident.
 *
 * Returns undefined rather than throwing when nothing is found — no
 * backend present yet, or scaffolding a frontend-only project, are both
 * completely normal outcomes here, not errors.
 */
export async function detectBackonBackend(cwd: string): Promise<BackonBackend | undefined> {
  const parent = dirname(cwd);

  for (const name of CANDIDATE_NAMES) {
    const dir = join(parent, name);
    const pkg = await readJson(join(dir, "package.json"));
    if (!pkg) continue;

    const deps = { ...(pkg.dependencies as Record<string, string> | undefined) };
    if (!("@mednours/backon" in deps)) continue;

    return { dir, name, port: await readPort(dir) };
  }

  return undefined;
}
