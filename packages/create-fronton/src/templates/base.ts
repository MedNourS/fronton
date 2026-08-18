import type { BackonBackend } from "../backon-detect";

export function renderPackageJson(name: string): string {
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
    },
    dependencies: {
      "@mednours/fronton": "^0.1.0",
      clsx: "^2.1.1",
      react: "^19.2.8",
      "react-dom": "^19.2.8",
    },
    devDependencies: {
      "@tailwindcss/vite": "^4.3.3",
      "@types/bun": "latest",
      "@types/react": "^19.2.18",
      "@types/react-dom": "^19.2.4",
      "@vitejs/plugin-react": "^6.0.5",
      tailwindcss: "^4.3.3",
      typescript: "^7.0.2",
      vite: "^8.2.1",
    },
  };
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

export function renderTsconfig(): string {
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
  "include": ["src", "vite.config.ts"]
}
`;
}

export function renderIndexHtml(projectName: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName}</title>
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
export function renderViteConfig(backend: BackonBackend | undefined): string {
  const backonImport = backend ? ", backonProxy" : "";
  const server = backend
    ? `
  server: {
    proxy: backonProxy("http://localhost:${backend.port}"),
  },`
    : "";

  return `import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { frontonCompression, obfuscateTailwind${backonImport} } from "@mednours/fronton";

export default defineConfig({
  plugins: [react(), tailwindcss(), obfuscateTailwind(), frontonCompression()],${server}
});
`;
}

// Vercel auto-detects a Vite project with zero config, but leaving package
// manager detection to guesswork risks it reaching for npm/pnpm/yarn on a
// project that only ever had a bun.lock committed — pinning both commands
// keeps local dev and the deployed build using the same tool.
export function renderVercelJson(): string {
  return `{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "installCommand": "bun install",
  "buildCommand": "bun run build"
}
`;
}

export function renderGitignore(): string {
  return `node_modules/
dist/
*.log
.env
.env.local
.vercel
`;
}

export function renderEnvExample(backend: BackonBackend | undefined): string {
  if (backend) {
    return `# Leave VITE_API_BASE_URL unset locally — vite.config.ts already proxies
# /api to the backon backend it found at ../${backend.name} during scaffolding
# (see server.proxy), and requests are same-origin in most production
# deployments too. Only set this if the frontend and backend end up
# deployed to different origins.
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
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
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
export function renderAppTsx(backend: BackonBackend | undefined): string {
  if (backend) {
    return `import clsx from "clsx";
import { useEffect, useState } from "react";
import { resolveApiBaseUrl } from "@mednours/fronton/client";

export function App() {
  const [status, setStatus] = useState<"checking" | "up" | "down">("checking");

  useEffect(() => {
    // Any response at all — even a 404, since no route is guaranteed to
    // exist at "/" yet — proves the proxy actually reaches the backend
    // process. Only a network-level failure (nothing listening, CORS
    // blocked) means "down".
    fetch(\`\${resolveApiBaseUrl()}/api\`)
      .then(() => setStatus("up"))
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

export function App() {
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

export function renderIndexCss(): string {
  return `@import "tailwindcss";
`;
}

export function renderReadme(projectName: string, backend: BackonBackend | undefined): string {
  const backendSection = backend
    ? `## Backend

A backon backend was found at \`../${backend.name}\` while this project was scaffolded, so
\`vite.config.ts\` already proxies \`/api\` to it during \`bun run dev\` (see \`server.proxy\`, backed by
\`backonProxy()\` from \`@mednours/fronton\`) — no CORS setup or hardcoded port needed locally. In
production, set \`VITE_API_BASE_URL\` if the frontend and backend deploy to different origins;
leave it unset for same-origin deployments.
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

\`@mednours/fronton\` (the root import, used in \`vite.config.ts\`) and \`@mednours/fronton/client\`
(used in application code, like \`src/App.tsx\`) are separate entry points on purpose — the root one
pulls in Node-only build tooling that has no business in a browser bundle, so anything meant to be
called from your components (right now, just \`resolveApiBaseUrl()\`) is kept on the \`/client\` path
instead, with nothing else attached to it.
${backendSection}
## Deploying

\`vercel.json\` pins \`bun install\`/\`bun run build\` as the install/build commands — connect the repo
at [vercel.com/new](https://vercel.com/new) or run \`vercel deploy\`; Vite's static output needs
nothing else.

## Requirements

Bun >= 1.3.
`;
}
