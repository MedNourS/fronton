import { mkdir, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { detectBackonBackend, type BackonBackend } from "./backon-detect";
import {
  renderAppTsx,
  renderEnvExample,
  renderGitignore,
  renderHtaccess,
  renderIndexCss,
  renderIndexHtml,
  renderMainTsx,
  renderPackageJson,
  renderReadme,
  renderTsconfig,
  renderVercelJson,
  renderViteConfig,
} from "./templates/base";
import { renderCapacitorConfig, renderMobileWorkflow } from "./templates/mobile";
import { PWA_ICON_192_BASE64, PWA_ICON_512_BASE64 } from "./templates/pwa";
import { renderMainTsxWithRouter, renderNotFoundPage, renderRoutesTsx } from "./templates/router";
import { renderErrorBoundary, renderOxlintConfig } from "./templates/quality";
import { renderAuthApiClient, renderAuthProvider, renderProtectedRoute } from "./templates/auth";
import {
  ICON_PNG_BASE64,
  renderBuildRs,
  renderCapabilitiesDefault,
  renderCargoToml,
  renderLibRs,
  renderMainRs,
  renderTauriConfig,
  renderTauriWorkflow,
} from "./templates/tauri";

/**
 * "vercel" is the default and the only target that gets its own config file
 * today — "hostinger" (shared/Apache-style static hosting) gets a
 * public/.htaccess with an SPA fallback rewrite instead of vercel.json,
 * since there's no zero-config auto-detection to lean on there. "other"
 * skips host-specific files entirely; the README just says "build dist/ and
 * deploy it wherever". Optional, defaulting to "vercel" wherever it's read,
 * so any existing caller building an Answers object without this field
 * (tests, an external embedder) keeps today's behavior unchanged.
 */
export type DeployTarget = "vercel" | "hostinger" | "other";

/**
 * Which native-app wrapper (if any) to scaffold — mutually exclusive,
 * picked at scaffold time same as deployTarget.
 *
 * - "none" (default): the plain web project, nothing else.
 * - "capacitor": Android only, via a WebView wrapper around the built web
 *   app. See templates/mobile.ts for exactly what this generates.
 * - "tauri": Android *and* desktop (macOS/Linux/Windows), from one Rust
 *   crate — the "one codebase for both" option. Needs Rust installed
 *   locally; Android additionally needs the Android SDK/NDK. See
 *   templates/tauri.ts.
 *
 * Neither wrapper is offered alongside a third "just build everything"
 * option on purpose — see the two modules' own header comments for why
 * each is scoped the way it is; a project that outgrows one can still add
 * the other by hand later, this just isn't something create-fronton
 * offers as a single combined choice.
 */
export type NativeTarget = "none" | "capacitor" | "tauri";

export interface Answers {
  projectName: string;
  deployTarget?: DeployTarget;
  /** Falls back to `"<projectName> — built with fronton."` when omitted or blank. */
  siteDescription?: string;
  /**
   * Opt-in native-app scaffolding. Optional and defaults to "none", so any
   * existing caller building an Answers object without it (tests, an
   * external embedder) keeps today's behavior unchanged.
   */
  nativeTarget?: NativeTarget;
  /**
   * Opt-in PWA installability — a web manifest, generated icons, and a
   * service worker that precaches the app shell, via vite-plugin-pwa. See
   * templates/pwa.ts for exactly what this generates and what it
   * deliberately leaves out.
   *
   * Only meaningful when `nativeTarget` is "none". A Capacitor or Tauri
   * build is already an installed app loading its assets from local
   * storage, so a service worker precaching that same shell adds a second
   * caching layer with its own invalidation rules and buys nothing —
   * generateProject() ignores this flag rather than honoring it when a
   * native target is set, so the two can never be wired in together by a
   * caller that sets both.
   */
  pwa?: boolean;
  /**
   * Opt-in client-side routing: react-router, an explicit route table at
   * src/routes.tsx, and page components under src/pages/. Optional and
   * defaults to false, so an existing caller building an Answers object
   * without it keeps today's flat single-page output.
   *
   * See templates/router.ts for why this is an explicit table rather than
   * file-based routing, and why every page is generated lazy-loaded.
   */
  routing?: boolean;
  /**
   * Opt-in React Compiler, via @vitejs/plugin-react's `compiler` option
   * (the Rust `oxc-transform-react` port). Auto-memoizes components, so
   * hand-written memo/useCallback stop being something to think about.
   *
   * Off by default and asked as its own question rather than assumed: the
   * Vite plugin still labels native compiler support experimental, and the
   * trade isn't free — it adds a runtime chunk and grows each compiled
   * component, buying fewer re-renders rather than a smaller bundle.
   */
  compiler?: boolean;
  /**
   * Opt-in cookie-auth helpers. Authentication needs React Router, so this
   * also enables routing when the caller hasn't enabled it separately.
   */
  auth?: boolean;
}

async function write(path: string, contents: string | Buffer): Promise<void> {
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
  /** Whether PWA files were actually written — see Answers.pwa for when a requested one is ignored. */
  pwa: boolean;
  /** Whether the router, route table and pages/ directory were generated. */
  routing: boolean;
  /** Whether React Compiler was wired into vite.config.ts. */
  compiler: boolean;
  /** Whether cookie-auth scaffolding was generated. */
  auth: boolean;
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
  const deployTarget = answers.deployTarget ?? "vercel";
  const description = answers.siteDescription?.trim() || `${packageName} — built with fronton.`;
  const nativeTarget = answers.nativeTarget ?? "none";
  // See Answers.pwa: a native wrapper already ships its own assets locally,
  // so the two are mutually exclusive by construction, not by prompt order.
  const pwa = (answers.pwa ?? false) && nativeTarget === "none";
  const auth = answers.auth ?? false;
  const routing = (answers.routing ?? false) || auth;
  const compiler = answers.compiler ?? false;

  await ensureSafeToWrite(root);

  const backend = await detectBackonBackend(root);

  const files: Array<[string, string | Buffer]> = [
    [join(root, "package.json"), renderPackageJson(packageName, nativeTarget, pwa, Boolean(backend), routing, compiler)],
    [join(root, "tsconfig.json"), renderTsconfig(nativeTarget)],
    [join(root, "index.html"), renderIndexHtml(packageName, description)],
    [join(root, "vite.config.ts"), renderViteConfig(backend, nativeTarget, pwa, packageName, description, compiler)],
    [join(root, ".gitignore"), renderGitignore(deployTarget, nativeTarget, pwa)],
    [join(root, ".env.example"), renderEnvExample(backend)],
    // With routing, the demo content becomes the Home *page* and main.tsx
    // mounts the router instead of App directly — same content either way.
    ...(routing
      ? ([
          [join(root, "src/main.tsx"), renderMainTsxWithRouter(auth)],
          [join(root, "src/routes.tsx"), renderRoutesTsx()],
          [join(root, "src/pages/Home.tsx"), renderAppTsx(backend, true)],
          [join(root, "src/pages/NotFound.tsx"), renderNotFoundPage()],
        ] as Array<[string, string | Buffer]>)
      : ([
          [join(root, "src/main.tsx"), renderMainTsx()],
          [join(root, "src/App.tsx"), renderAppTsx(backend)],
        ] as Array<[string, string | Buffer]>)),
    [join(root, "src/index.css"), renderIndexCss(nativeTarget)],
    // Generated for every project, routing or not: a render error anywhere
    // unmounts the tree and leaves a blank page otherwise. With routing it
    // also covers a lazily-imported route chunk that no longer exists,
    // which is what a deploy does to an already-open tab.
    [join(root, "src/components/shared/ErrorBoundary.tsx"), renderErrorBoundary()],
    ...(auth
      ? ([
          [join(root, "src/lib/api.ts"), renderAuthApiClient()],
          [join(root, "src/lib/auth.tsx"), renderAuthProvider()],
          [join(root, "src/components/shared/ProtectedRoute.tsx"), renderProtectedRoute()],
        ] as Array<[string, string | Buffer]>)
      : []),
    [join(root, ".oxlintrc.json"), renderOxlintConfig()],
    [join(root, "README.md"), renderReadme(packageName, backend, deployTarget, nativeTarget, pwa, routing, auth)],
  ];

  if (deployTarget === "vercel") {
    files.push([join(root, "vercel.json"), renderVercelJson(routing, backend, auth)]);
  } else if (deployTarget === "hostinger") {
    // Lives in public/ so Vite copies it to dist/ verbatim on build — same
    // "files Vite copies straight through, untouched by Rollup" mechanism
    // documented at length over in @mednours/fronton's compressImages()/
    // compressVideos() (see that package's media/images.ts) — Apache-style
    // static hosts like Hostinger need this file sitting right next to the
    // built index.html, not bundled into anything.
    files.push([join(root, "public/.htaccess"), renderHtaccess()]);
  }

  if (pwa) {
    // public/, so Vite copies them into dist/ untouched and the manifest's
    // root-relative icon paths resolve — the same passthrough mechanism
    // public/.htaccess relies on. Real PNG bytes:
    // Chrome won't offer to install an app whose icons don't fetch.
    files.push([join(root, "public/icon-192.png"), Buffer.from(PWA_ICON_192_BASE64, "base64")]);
    files.push([join(root, "public/icon-512.png"), Buffer.from(PWA_ICON_512_BASE64, "base64")]);
  }

  if (nativeTarget === "capacitor") {
    files.push([join(root, "capacitor.config.ts"), renderCapacitorConfig(packageName)]);
    files.push([join(root, ".github/workflows/mobile.yml"), renderMobileWorkflow()]);
  } else if (nativeTarget === "tauri") {
    files.push([join(root, "src-tauri/Cargo.toml"), renderCargoToml(packageName)]);
    files.push([join(root, "src-tauri/build.rs"), renderBuildRs()]);
    files.push([join(root, "src-tauri/src/main.rs"), renderMainRs(packageName)]);
    files.push([join(root, "src-tauri/src/lib.rs"), renderLibRs()]);
    files.push([join(root, "src-tauri/tauri.conf.json"), renderTauriConfig(packageName)]);
    files.push([join(root, "src-tauri/capabilities/default.json"), renderCapabilitiesDefault()]);
    // The one binary file in an otherwise pure-string-template scaffold —
    // see templates/tauri.ts's header comment for why it has to be real.
    files.push([join(root, "src-tauri/icons/icon.png"), Buffer.from(ICON_PNG_BASE64, "base64")]);
    files.push([join(root, ".github/workflows/tauri.yml"), renderTauriWorkflow()]);
  }

  const filesWritten: string[] = [];
  for (const [path, contents] of files) {
    await write(path, contents);
    filesWritten.push(path);
  }

  return { root, filesWritten, backend, pwa, routing, compiler, auth };
}
