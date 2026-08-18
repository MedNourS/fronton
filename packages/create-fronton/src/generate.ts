import { mkdir, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { detectBackonBackend, type BackonBackend } from "./backon-detect";
import {
  renderAppTsx,
  renderEnvExample,
  renderGitignore,
  renderIndexCss,
  renderIndexHtml,
  renderMainTsx,
  renderPackageJson,
  renderReadme,
  renderTsconfig,
  renderVercelJson,
  renderViteConfig,
} from "./templates/base";

export interface Answers {
  projectName: string;
}

async function write(path: string, contents: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
}

// Same convention create-backon uses: a handful of entries a target
// directory is allowed to already have without tripping the "not empty"
// guard, so scaffolding right after `git init` (or into a fresh
// GitHub-created repo with a README/.gitignore/LICENSE already in it)
// doesn't get blocked over nothing.
const IGNORABLE_ENTRIES = new Set([
  ".git",
  ".gitignore",
  ".github",
  ".idea",
  ".vscode",
  ".DS_Store",
  "LICENSE",
  "LICENSE.md",
  "README.md",
]);

async function ensureSafeToWrite(root: string): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    throw err;
  }

  const meaningful = entries.filter((name) => !IGNORABLE_ENTRIES.has(name));
  if (meaningful.length > 0) {
    const shown = meaningful.slice(0, 5).join(", ") + (meaningful.length > 5 ? ", ..." : "");
    throw new Error(
      `Refusing to scaffold into ${root} — it already has files in it (${shown}). Clear it out first, or pick an empty/new directory.`
    );
  }
}

export interface GenerateResult {
  root: string;
  filesWritten: string[];
  backend?: BackonBackend;
}

/**
 * Writes the whole scaffold to `<cwd>/<projectName>` — or straight into
 * `cwd` itself when projectName is ".", same convention `bun create
 * vite@latest .` (and create-backon) use.
 *
 * Every generated project gets the same opinionated stack: Vite + React
 * 19 + TypeScript + Tailwind v4, with build-time class obfuscation and
 * gzip/brotli compression wired in by default — there's no prompt to turn
 * these off during scaffolding, because the entire point of fronton is
 * not re-deciding this per project. (They're not hard-locked in the
 * generated code, just not offered as a choice up front — see the README
 * fronton writes for how to disable either one.)
 *
 * If a sibling backon backend is detected (see backon-detect.ts), the dev
 * server proxy and VITE_API_BASE_URL wiring are included automatically;
 * otherwise the project is generated exactly the same way, just without
 * that piece.
 */
export async function generateProject(answers: Answers, cwd: string = process.cwd()): Promise<GenerateResult> {
  const root = answers.projectName === "." ? cwd : join(cwd, answers.projectName);
  const packageName = answers.projectName === "." ? basename(root) || "app" : answers.projectName;

  await ensureSafeToWrite(root);

  const backend = await detectBackonBackend(root);

  const files: Array<[string, string]> = [
    [join(root, "package.json"), renderPackageJson(packageName)],
    [join(root, "tsconfig.json"), renderTsconfig()],
    [join(root, "index.html"), renderIndexHtml(packageName)],
    [join(root, "vite.config.ts"), renderViteConfig(backend)],
    [join(root, "vercel.json"), renderVercelJson()],
    [join(root, ".gitignore"), renderGitignore()],
    [join(root, ".env.example"), renderEnvExample(backend)],
    [join(root, "src/main.tsx"), renderMainTsx()],
    [join(root, "src/App.tsx"), renderAppTsx(backend)],
    [join(root, "src/index.css"), renderIndexCss()],
    [join(root, "README.md"), renderReadme(packageName, backend)],
  ];

  const filesWritten: string[] = [];
  for (const [path, contents] of files) {
    await write(path, contents);
    filesWritten.push(path);
  }

  return { root, filesWritten, backend };
}
