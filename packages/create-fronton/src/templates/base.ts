import type { BackonBackend } from "../backon-detect";
import type { DeployTarget, NativeTarget } from "../generate";
import { renderPwaPlugin, renderPwaSection } from "./pwa";
import { renderRoutingSection } from "./router";
import { renderAuthSection } from "./auth";

export function renderPackageJson(
  name: string,
  nativeTarget: NativeTarget = "none",
  pwa = false,
  hasBackend = false,
  routing = false,
  compiler = false
): string {
  const pkg = {
    name,
    private: true,
    version: "0.1.0",
    type: "module",
    scripts: {
      dev: "vite",
      build: "vite build",
      preview: "vite preview",
      typecheck: "tsc --noEmit",
      lint: "oxlint",
      doctor: "bunx create-fronton doctor",
      studio: "bunx create-fronton studio",
      // Thin alias over `bunx create-fronton sync-api`, same convention
      // create-backon uses for its own subcommands — shorter to remember
      // from inside the project than the full invocation.
      ...(hasBackend ? { "sync-api": "bunx create-fronton sync-api" } : {}),
      ...(routing ? { "add-page": "bunx create-fronton add-page" } : {}),
      "add-component": "bunx create-fronton add-component",
      ...(nativeTarget === "capacitor"
        ? {
            "cap:add:android": "cap add android",
            "cap:sync": "cap sync android",
            "cap:open:android": "cap open android",
          }
        : {}),
      ...(nativeTarget === "tauri" ? { tauri: "tauri" } : {}),
    },
    dependencies: {
      "@mednours/fronton": "^0.4.0",
      clsx: "^2.1.1",
      react: "^19.3.1",
      "react-dom": "^19.3.1",
      ...(routing ? { "react-router": "^8.5.3" } : {}),
      ...(nativeTarget === "capacitor" ? { "@capacitor/core": "^8.5.0" } : {}),
      ...(nativeTarget === "tauri"
        ? { "@tauri-apps/api": "^2.11.1", "@tauri-apps/plugin-opener": "^2.5.5" }
        : {}),
    },
    devDependencies: {
      "@tailwindcss/vite": "^4.3.5",
      "@types/bun": "latest",
      "@types/react": "^19.3.3",
      "@types/react-dom": "^19.3.0",
      "@vitejs/plugin-react": "^6.3.1",
      tailwindcss: "^4.3.5",
      oxlint: "^1.96.0",
      typescript: "^7.0.2",
      vite: "^8.4.1",
      ...(nativeTarget === "capacitor" ? { "@capacitor/android": "^8.5.0", "@capacitor/cli": "^8.5.0" } : {}),
      ...(nativeTarget === "tauri" ? { "@tauri-apps/cli": "^2.11.4" } : {}),
      ...(pwa ? { "vite-plugin-pwa": "^1.3.0" } : {}),
      // The Rust port of React Compiler, which @vitejs/plugin-react's
      // `compiler` option loads as an optional peer dependency.
      ...(compiler ? { "oxc-transform-react": "^0.148.0" } : {}),
    },
  };
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

export function renderTsconfig(nativeTarget: NativeTarget = "none"): string {
  // Tauri's own project files (src-tauri/, tauri.conf.json) are a separate
  // Cargo crate tsc has no business touching — nothing to add here for it.
  // Capacitor's config file is plain TypeScript that imports a type from
  // @capacitor/cli, so it does need to be in tsc's scope.
  const mobileInclude = nativeTarget === "capacitor" ? ', "capacitor.config.ts"' : "";
  return `{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "types": ["vite/client", "bun"],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true
  },
  "include": ["src", "vite.config.ts"${mobileInclude}]
}
`;
}

// text()'s value can contain a raw `"` or `<` — escape it before it lands
// inside an HTML attribute, otherwise a description like `A "modern" site`
// breaks the tag it's sitting in instead of just rendering oddly.
function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Every real fronton-adjacent project ends up hand-writing this exact block
// (13-16 og:/twitter: tags, checked across six real projects, five of which
// have it and none of which use a helper library like react-helmet) — so it
// starts here instead of getting bolted on per-project later. og:url and
// twitter:site are deliberately left out: neither the deploy domain nor a
// Twitter handle is known at scaffold time, and a wrong guess is worse than
// an absent tag. og:image points at a path that doesn't exist yet on
// purpose — same "placeholder to fill in" pattern as public/.htaccess for
// Hostinger — rather than silently omitting the tag and leaving the social
// preview blank with no reminder that it's missing.
export function renderIndexHtml(projectName: string, description: string): string {
  const title = escapeHtmlAttr(projectName);
  const desc = escapeHtmlAttr(description);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${desc}" />

    <!-- Open Graph / Twitter card — replace og:image once you have a real
         1200x630 image at public/og-image.png (Vite copies public/ into
         dist/ untouched, so the path below just works once the file exists). -->
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${desc}" />
    <meta property="og:image" content="/og-image.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${desc}" />
    <meta name="twitter:image" content="/og-image.png" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
}

// The obfuscation plugin and compression preset are always on — that's
// the entire point of scaffolding with fronton instead of a bare `bun
// create vite`. Both are safe to disable per-project by editing this file
// directly (obfuscateTailwind({ enabled: false }) or removing the
// frontonCompression() line) — there's no separate config flag for it,
// on purpose: this file *is* the config.
export function renderViteConfig(
  backend: BackonBackend | undefined,
  nativeTarget: NativeTarget = "none",
  pwa = false,
  projectName = "app",
  description = "",
  compiler = false
): string {
  const backonImport = backend ? ", backonProxy" : "";
  const pwaImport = pwa ? '\nimport { VitePWA } from "vite-plugin-pwa";' : "";

  // Capacitor's WebView loads the built app from a file:// origin, not
  // from a web server root — Vite's default root-absolute asset URLs
  // (/assets/...) resolve against file:// and 404 there, even though
  // they're exactly what a normal web deployment needs. A relative base
  // works in both places, so it's safe to leave on for a web deploy too —
  // just know that if this project later adds client-side routing, the
  // router needs its own basename handling, same as any relative Vite
  // base does. Tauri doesn't need this: it serves the built app through a
  // custom protocol, not raw file://, so root-absolute asset URLs resolve
  // fine there without it.
  const base = nativeTarget === "capacitor" ? `\n  base: "./",` : "";

  // Tauri expects a fixed, predictable dev server (tauri.conf.json's
  // devUrl points at it) and needs Vite to leave `src-tauri/` alone so its
  // own file watcher doesn't trigger endless rebuild loops when `cargo`
  // writes into target/. TAURI_DEV_HOST supports live-reloading on a
  // physical Android device during `tauri android dev` — unset in normal
  // desktop dev, where it's a no-op. Matches the official Tauri + React +
  // TS template's vite.config.ts (verified against the current template
  // in tauri-apps/create-tauri-app) so `tauri dev`/`tauri android dev`
  // behave exactly as their own docs describe.
  const tauriPreamble =
    nativeTarget === "tauri"
      ? `\n// @ts-expect-error type error without @types/node package\nimport process from "node:process";\nconst host = process.env.TAURI_DEV_HOST;\n`
      : "";

  const serverProps: string[] = [];
  if (nativeTarget === "tauri") {
    serverProps.push(
      "    port: 1420",
      "    strictPort: true",
      "    host: host || false",
      "    hmr: host ? { protocol: \"ws\", host, port: 1421 } : undefined",
      "    watch: { ignored: [\"**/src-tauri/**\"] }"
    );
  }
  if (backend) {
    serverProps.push(`    proxy: backonProxy("http://localhost:${backend.port}")`);
  }
  const server = serverProps.length > 0 ? `\n  server: {\n${serverProps.join(",\n")},\n  },` : "";
  const clearScreen = nativeTarget === "tauri" ? "\n  clearScreen: false," : "";

  // VitePWA goes last: it needs to see the final asset list to precache it,
  // and obfuscateTailwind/frontonCompression both rewrite or add output
  // files. Ordering it earlier precaches names that no longer exist.
  // With the PWA block in it, the plugin list is far too long for one line,
  // so it breaks across lines instead — and the block itself is indented to
  // sit correctly at that depth.
  // React Compiler auto-memoizes, which is why the components this
  // scaffold generates carry no memo/useCallback of their own. It is not
  // free: it emits a small runtime chunk and grows each compiled component,
  // so it wins on re-render cost, not on bundle size.
  const reactPlugin = compiler ? "react({ compiler: true })" : "react()";
  const basePlugins = `${reactPlugin}, tailwindcss(), obfuscateTailwind(), frontonCompression()`;
  const plugins = pwa
    ? `[\n    ${basePlugins},\n    ${renderPwaPlugin(projectName, description)},\n  ]`
    : `[${basePlugins}]`;

  return `import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";${pwaImport}
import { frontonCompression, obfuscateTailwind${backonImport} } from "@mednours/fronton";
${tauriPreamble}
export default defineConfig({
  plugins: ${plugins},${base}${clearScreen}${server}
});
`;
}

// Where the /api rewrite below points until the real backend URL is known.
// .example.com is reserved (RFC 2606) and never resolves, so forgetting to
// replace it fails loudly instead of quietly proxying to someone else's
// server. `create-fronton doctor` flags it too.
export const BACKEND_URL_PLACEHOLDER = "https://your-backend.example.com";

// Vercel auto-detects a Vite project with zero config, but leaving package
// manager detection to guesswork risks it reaching for npm/pnpm/yarn on a
// project that only ever had a bun.lock committed — pinning both commands
// keeps local dev and the deployed build using the same tool.
export function renderVercelJson(routing = false, backend?: BackonBackend, auth = false): string {
  // With client-side routing, a deep link or a refresh on /about asks the
  // host for a file that isn't there. Vercel applies rewrites only after
  // the filesystem check, so this catch-all can't shadow the real assets in
  // /assets — it only catches what would otherwise 404. Same job the
  // Hostinger .htaccess does; omitted without routing, where nothing needs
  // it.
  // Order matters: Vercel uses the first rewrite that matches, so the /api
  // proxy has to come before the SPA catch-all, or the catch-all would
  // swallow it and answer every API call with index.html. The proxy exists
  // so the browser only ever talks to this project's own origin: a cookie
  // set by a response from a different origin is dropped unless CORS
  // credentials are configured on both sides, and same-origin needs none
  // of that (no preflight requests either).
  const rewrites: Array<{ source: string; destination: string }> = [];
  if (backend || auth) {
    rewrites.push({ source: "/api/:path*", destination: `${BACKEND_URL_PLACEHOLDER}/:path*` });
  }
  if (routing) {
    rewrites.push({ source: "/(.*)", destination: "/index.html" });
  }

  const config = {
    $schema: "https://openapi.vercel.sh/vercel.json",
    installCommand: "bun install",
    buildCommand: "bun run build",
    // Vite hashes every file under /assets, so a changed file always gets a
    // new URL and a year-long cache can never serve stale code. Vercel sets
    // this header on its own for some frameworks, but not for Vite.
    headers: [
      {
        source: "/assets/(.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ],
    ...(rewrites.length > 0 ? { rewrites } : {}),
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function renderGitignore(
  deployTarget: DeployTarget = "vercel",
  nativeTarget: NativeTarget = "none",
  pwa = false
): string {
  const vercelLine = deployTarget === "vercel" ? "\n.vercel" : "";
  // vite-plugin-pwa's dev-mode output directory — build output, never source.
  const pwaLines = pwa ? "\ndev-dist/" : "";
  // android/ itself is meant to be committed, same as any real Capacitor
  // project — it's where a custom native plugin would eventually live, not
  // just disposable build output — so only the machine-specific/generated
  // parts of it are excluded here.
  const capacitorLines =
    nativeTarget === "capacitor"
      ? `
android/app/build/
android/build/
android/.gradle/
android/local.properties
android/captures/
android/.cxx/`
      : "";
  // Same "the generated native project is committed, only its build
  // output isn't" convention as Capacitor's android/ above — matches
  // create-tauri-app's own src-tauri/.gitignore (/target, /gen/schemas)
  // plus the Android-specific build output src-tauri/gen/android picks up
  // once `tauri android init` has run.
  const tauriLines =
    nativeTarget === "tauri"
      ? `
src-tauri/target/
src-tauri/gen/schemas/
src-tauri/gen/android/app/build/
src-tauri/gen/android/build/
src-tauri/gen/android/.gradle/
src-tauri/gen/android/local.properties
src-tauri/gen/android/captures/
src-tauri/gen/android/.cxx/`
      : "";
  return `node_modules/
dist/
*.log
.env
.env.local${vercelLine}${pwaLines}${capacitorLines}${tauriLines}
`;
}

// Apache-style shared hosts (Hostinger and similar) serve dist/ as static
// files with no SPA-aware routing of their own — without this, refreshing
// any route but "/" 404s, because the server looks for a matching file
// instead of falling back to index.html. Placed in public/ so Vite copies
// it to dist/ untouched; there's no equivalent needed for Vercel (it
// already falls back to index.html for a Vite/SPA output by default).
export function renderHtaccess(): string {
  return `<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule ^ index.html [L]
</IfModule>
`;
}

export function renderEnvExample(backend: BackonBackend | undefined): string {
  if (backend) {
    return `# Leave VITE_API_BASE_URL unset locally — vite.config.ts already proxies
# /api to the backon backend it found at ../${backend.name} during scaffolding
# (see server.proxy), and requests are same-origin in most production
# deployments too. Only set this if the frontend and backend end up
# deployed to different origins. On Vercel, set it to /api in the project's
# environment variables so requests go through the rewrite in vercel.json
# (see the README) and cookies stay first-party.
VITE_API_BASE_URL=
`;
  }
  return `# No backon backend was detected next to this project at scaffold time
# (fronton looks for a sibling backend/, server/, or api/ folder that
# depends on @mednours/backon). Set this to your API's base URL once you
# have one — see resolveApiBaseUrl() from @mednours/fronton/client.
VITE_API_BASE_URL=
`;
}

export function renderMainTsx(): string {
  return `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./components/shared/ErrorBoundary";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
`;
}

// Demonstrates the two things worth showing on first run: a clsx()-driven
// conditional class list (the case that actually broke a naive,
// name-based version of the obfuscation plugin — see its own source
// comments — so it's worth having real coverage of it in every generated
// project, not just fronton's own test suite), and, when a backon backend
// was found, a real fetch through the wired-up dev proxy rather than a
// placeholder claiming it works.
export function renderAppTsx(backend: BackonBackend | undefined, asPage = false): string {
  // With routing on, this same content is the Home *page* rather than the
  // app root: a default export (React.lazy needs one) named Home instead of
  // a named App export. Same demo either way — there's no reason for the
  // two variants to drift.
  const open = asPage ? "export default function Home()" : "export function App()";
  if (backend) {
    return `import clsx from "clsx";
import { useEffect, useState } from "react";
import { resolveApiBaseUrl } from "@mednours/fronton/client";

${open} {
  const [status, setStatus] = useState<"checking" | "up" | "down">("checking");

  useEffect(() => {
    // A resolved fetch() alone doesn't prove the backend answered: when
    // Vite's dev-server proxy can't reach the target at all (nothing
    // listening — ECONNREFUSED), it doesn't let the request fail at the
    // network level, it answers the browser itself with a synthetic 502,
    // same as any other HTTP response fetch() would resolve on. So "up"
    // has to mean "the response wasn't Vite's own proxy-failure 502" —
    // a real 404 from the backend for an unmatched route (no route is
    // guaranteed to exist at "/" yet) still counts as "up", since it
    // proves the proxy actually reached the backend process; only that
    // one specific status means the proxy itself gave up.
    fetch(\`\${resolveApiBaseUrl()}/api\`)
      .then((res) => setStatus(res.status === 502 ? "down" : "up"))
      .catch(() => setStatus("down"));
  }, []);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold text-slate-900">fronton + backon</h1>
      <p className="text-slate-600">
        This project was scaffolded next to a backon backend (\`../${backend.name}\`) — the dev server
        already proxies <code className="rounded bg-slate-100 px-1 py-0.5 text-sm">/api</code> to it, so
        the request below runs with no extra setup.
      </p>
      <p
        className={clsx(
          "rounded-md px-3 py-2 text-sm font-semibold",
          status === "up" && "bg-green-100 text-green-800",
          status === "down" && "bg-red-100 text-red-800",
          status === "checking" && "bg-slate-100 text-slate-600"
        )}
      >
        Backend: {status}
      </p>
    </div>
  );
}
`;
  }

  return `import clsx from "clsx";
import { useState } from "react";

${open} {
  const [active, setActive] = useState(false);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold text-slate-900">fronton</h1>
      <p className="text-slate-600">
        Vite + React + TypeScript + Tailwind, with build-time class obfuscation and gzip/brotli
        compression already wired in — see vite.config.ts and the README.
      </p>
      <button
        type="button"
        className={clsx(
          "rounded-md px-4 py-2 text-sm font-semibold text-white",
          active ? "bg-slate-900" : "bg-slate-600 hover:bg-slate-700"
        )}
        onClick={() => setActive((v) => !v)}
      >
        {active ? "Active" : "Click me"}
      </button>
    </div>
  );
}
`;
}

export function renderIndexCss(nativeTarget: NativeTarget = "none"): string {
  // Both native targets are Android WebViews under the hood (Capacitor
  // always; Tauri on Android specifically — its desktop windows don't
  // need this) and both draw edge-to-edge by default, so without this,
  // content can sit under the status bar / gesture nav bar.
  // env(safe-area-inset-*) resolves to 0px outside a context that defines
  // it, so this is inert (not just harmless — literally a no-op) in a
  // normal browser tab or a Tauri desktop window, no @supports guard
  // needed.
  const safeArea =
    nativeTarget !== "none"
      ? `

:root {
  color-scheme: light dark;
}

body {
  margin: 0;
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
  overscroll-behavior: none;
}`
      : "";

  return `@import "tailwindcss";${safeArea}
`;
}

function renderDeploySection(deployTarget: DeployTarget): string {
  if (deployTarget === "hostinger") {
    return `## Deploying

Build locally and upload the output — Hostinger (and similar shared/Apache-style hosts) doesn't
auto-detect a Vite build the way Vercel does:

\`\`\`
bun run build
\`\`\`

Upload the contents of \`dist/\` (not the folder itself) to your domain's \`public_html\` via
Hostinger's File Manager or FTP. \`public/.htaccess\` is already included and gets copied into
\`dist/\` on build — it rewrites unmatched routes back to \`index.html\`, which client-side routing
needs on Apache (without it, refreshing anything but \`/\` 404s).
`;
  }

  if (deployTarget === "other") {
    return `## Deploying

No specific host was picked at scaffold time. Build with:

\`\`\`
bun run build
\`\`\`

then deploy the contents of \`dist/\` to whatever static host you land on (Netlify, Cloudflare
Pages, GitHub Pages, S3 + a CDN, your own server, ...). If it's an Apache-style host with
client-side routing, you'll want an SPA fallback rule (see the \`.htaccess\` create-fronton adds
for Hostinger, as a starting point) — most other platforms handle this automatically.
`;
  }

  return `## Deploying

\`vercel.json\` pins \`bun install\`/\`bun run build\` as the install/build commands — connect the repo
at [vercel.com/new](https://vercel.com/new) or run \`vercel deploy\`; Vite's static output needs
nothing else.
`;
}

// Only rendered when a native target was picked. Deliberately doesn't
// promise a finished app — the config/CI files are real and generated,
// but the native project on disk (android/, or src-tauri/gen/android) is
// a separate, explicit step (see templates/mobile.ts and templates/
// tauri.ts's own header comments for why create-fronton doesn't shell out
// to generate it during scaffolding itself).
function renderNativeSection(nativeTarget: NativeTarget): string {
  if (nativeTarget === "capacitor") {
    return `
## Mobile (Capacitor)

This project was scaffolded with mobile app support — \`capacitor.config.ts\` and
\`.github/workflows/mobile.yml\` are already in place, but the native \`android/\` project isn't
generated on disk yet (that step needs network access and \`@capacitor/android\` resolved, so it's
left as an explicit step rather than run automatically during scaffolding):

\`\`\`
bun install
bun run cap:add:android   # generates android/ from capacitor.config.ts
bun run build
bun run cap:sync          # copies dist/ into the native project
bun run cap:open:android  # opens it in Android Studio, if installed
\`\`\`

\`.github/workflows/mobile.yml\` builds a debug APK on every push/PR and uploads it as a workflow
artifact — it works even before you've run \`cap:add:android\` locally, since it generates the
native project fresh in CI if \`android/\` isn't committed yet.

Two things to do before this is a real app rather than a placeholder: change \`appId\` in
\`capacitor.config.ts\` away from the \`com.example.*\` placeholder (Android — and the Play Store, if
it ever ships there — treats this as the app's permanent identity, not something safe to change
after the fact), and add real signing once you need a release build — the CI workflow only
produces an unsigned debug APK.

iOS isn't wired in yet — Capacitor supports it, but building it needs a Mac, which this template's
CI doesn't have.
`;
  }

  if (nativeTarget === "tauri") {
    return `
## Desktop + Android (Tauri)

This project was scaffolded with Tauri support — one Rust crate (\`src-tauri/\`) that serves both a
native desktop app and an Android app from the same \`run()\` (see \`src-tauri/src/lib.rs\`), unlike
Capacitor's mobile-only, WebView-wrapper approach. Requires Rust — see
[rust-lang.org/tools/install](https://www.rust-lang.org/tools/install) — everything else is already
wired up:

\`\`\`
bun install
bun run tauri dev      # desktop app, with hot reload
bun run tauri build    # desktop installer/bundle for your current OS
\`\`\`

Android needs a one-time local setup Tauri can't skip — the Android SDK, NDK, and \`ANDROID_HOME\`/
\`NDK_HOME\` env vars (see
[Tauri's prerequisites guide](https://v2.tauri.app/start/prerequisites/#configure-for-mobile-targets));
once that's done:

\`\`\`
bun run tauri android init    # generates src-tauri/gen/android, one time
bun run tauri android dev     # live-reloading dev build on a device/emulator
bun run tauri android build --apk --debug
\`\`\`

\`.github/workflows/tauri.yml\` builds desktop bundles for macOS (Intel + Apple Silicon), Linux, and
Windows, plus a debug Android APK, on every push/PR — the Android job generates
\`src-tauri/gen/android\` fresh in CI if it isn't committed yet, same as the desktop jobs need no
local setup at all.

Two things to do before this is a real app rather than a placeholder: change \`identifier\` in
\`src-tauri/tauri.conf.json\` away from the \`com.example.*\` placeholder (same permanent-identity
caveat as Capacitor's \`appId\`), and swap \`src-tauri/icons/icon.png\` — a solid-color placeholder
right now, just enough for the project to compile — for a real icon with \`bun run tauri icon
/path/to/art.png\`. Release builds also need code signing, which this template doesn't set up (see
[Tauri's distribution docs](https://v2.tauri.app/distribute/)).
`;
  }

  return "";
}

// Only rendered for the Vercel deploy target: the rewrite it describes lives
// in vercel.json, which no other target generates.
const VERCEL_BACKEND_SECTION = `### Deploying with a backend on Vercel

A frontend and a backend deployed as two Vercel projects sit on different origins, and browsers
drop cookies set by a response from another origin unless CORS credentials are configured on both
sides. \`vercel.json\` sidesteps that: it rewrites \`/api/*\` to your backend, so the browser only ever
talks to this project's own origin. Two things to fill in:

1. Replace \`https://your-backend.example.com\` in \`vercel.json\` with your backend's deployed URL.
2. In this project's Vercel environment variables, set \`VITE_API_BASE_URL=/api\`.

\`bun run doctor\` warns while the placeholder is still there.

`;

export function renderReadme(
  projectName: string,
  backend: BackonBackend | undefined,
  deployTarget: DeployTarget = "vercel",
  nativeTarget: NativeTarget = "none",
  pwa = false,
  routing = false,
  auth = false
): string {
  const backendSection = backend
    ? `## Backend

A backon backend was found at \`../${backend.name}\` while this project was scaffolded, so
\`vite.config.ts\` already proxies \`/api\` to it during \`bun run dev\` (see \`server.proxy\`, backed by
\`backonProxy()\` from \`@mednours/fronton\`) — no CORS setup or hardcoded port needed locally. In
production, set \`VITE_API_BASE_URL\` if the frontend and backend deploy to different origins;
leave it unset for same-origin deployments.

${deployTarget === "vercel" ? VERCEL_BACKEND_SECTION : ""}### Typed API client

\`\`\`
bun run sync-api
\`\`\`

Regenerates the backend's typed client (\`bun run generate-client\` over there) and copies it here as
\`src/lib/api.ts\` — one function per mounted route, so calling the API is \`usersApi.getUser(id)\`
rather than a hand-written \`fetch\` you have to keep in step with the backend. Re-run it whenever
routes change on the backend.

Three things are rewritten on the way across, because backon generates that file for Node and this
is a browser bundle: its \`process.env.API_BASE_URL\` lookup becomes \`resolveApiBaseUrl()\` (in a Vite
bundle \`process\` doesn't exist, and the original falls through to \`""\` silently rather than
failing); the base URL picks up the \`/api\` prefix in dev, since the generated paths are the
backend's real ones and it's the proxy that owns that prefix — without it requests miss the proxy
entirely and Vite answers with \`index.html\`; and an unused \`import type { z } from "zod"\` is
dropped, since it would otherwise fail \`bun run typecheck\` on a project that has no reason to
install zod.

\`src/lib/api.ts\` is committed, not gitignored: a deploy builds this project alone, with no backend
checkout beside it to regenerate from.
`
    : `## Connecting a backend

No backon backend was detected next to this project at scaffold time. If you add one later as a
sibling \`backend/\`, \`server/\`, or \`api/\` folder, re-run \`bunx create-fronton\` in a fresh directory
to get the proxy wired automatically, or add it by hand in \`vite.config.ts\`:

\`\`\`ts
import { backonProxy } from "@mednours/fronton";

export default defineConfig({
  // ...
  server: { proxy: backonProxy("http://localhost:3000") },
});
\`\`\`
`;

  return `# ${projectName}

Generated by \`create-fronton\` — Vite + React 19 + TypeScript + Tailwind v4, opinionated by default.

## Getting started

\`\`\`
bun install
bun run dev
\`\`\`

## What's already wired in

- **Tailwind class obfuscation** (\`obfuscateTailwind()\` from \`@mednours/fronton\`, in
  \`vite.config.ts\`) — production builds only (\`bun run dev\` stays fully readable). After
  Tailwind's CSS and the JS bundle are both fully built, every real Tailwind utility class gets
  hashed to a short opaque name (\`bg-red-500\` → something like \`f3a91c2\`) in both the stylesheet
  and the built JS/HTML — shrinks output a bit further than minification alone, and makes the
  Tailwind usage non-obvious from devtools. It rewrites \`className\`/\`class\` values directly,
  including through \`clsx()\`-style calls, even after those get renamed by minification (see the
  plugin's own source comments for why that specific case matters). What it can't reach: a class
  list built at runtime from an array/object with no literal strings in scope, or a template
  literal with real \`\${}\` interpolation — those are left exactly as-is rather than guessed at. Turn
  it off entirely with \`obfuscateTailwind({ enabled: false })\` if you'd rather ship readable class
  names (e.g. classes referenced by an end-to-end test suite or an external stylesheet — or use
  \`safelist\` to exempt just those).
- **Gzip + Brotli compression** (\`frontonCompression()\`) — both algorithms, every production build,
  running after obfuscation so the compressed files reflect the hashed output. Skips tiny files
  (under 1 KiB by default) where compressing doesn't pay for itself.
- **SEO / social preview meta tags** (\`index.html\`) — title, description, and the full Open Graph +
  Twitter card block, prefilled from the project name and the description given at scaffold time.
  Add a real \`public/og-image.png\` (1200x630) when you have one; \`og:image\`/\`twitter:image\` already
  point at it. \`og:url\` and a Twitter handle are left out on purpose — neither is known yet.

\`@mednours/fronton\` (the root import, used in \`vite.config.ts\`) and \`@mednours/fronton/client\`
(used in application code, like \`src/App.tsx\`) are separate entry points on purpose — the root one
pulls in Node-only build tooling that has no business in a browser bundle, so anything meant to be
called from your components (right now, just \`resolveApiBaseUrl()\`) is kept on the \`/client\` path
instead, with nothing else attached to it. There's a third, \`@mednours/fronton/motion\`, for the
\`lazyDomAnimation()\`/\`lazyDomMax()\` animation loaders — it needs \`bun add motion\` first, which is
why it's kept off \`/client\`: importing an entry point should never oblige you to install
something.
${backendSection}
${routing ? renderRoutingSection(backend) : ""}
${auth ? renderAuthSection(Boolean(backend), deployTarget) : ""}
${pwa ? renderPwaSection() : ""}
${renderNativeSection(nativeTarget)}
${renderDeploySection(deployTarget)}
## Requirements

Bun >= 1.3.
`;
}
