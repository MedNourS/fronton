# Changelog

## 0.11.1

- `sync-api` resolves generated controller schema aliases and nested schema references when inlining types, allowing clients generated from Backon's auth scaffold to sync without importing backend files or Zod. Circular schema references fail with a clear error.

## 0.11.0

- `sync-api` now inlines generated Backon controller schemas as local TypeScript aliases, including array responses, so the copied client typechecks without the backend or Zod installed. Unsupported schema expressions and missing controller declarations fail with a specific error instead of leaving a broken backend import.
- Added a Tasks tab to `bun run studio`: it lists package scripts, streams output, reports exit status, and stops running tasks (including their child processes) on request or when the TUI exits. The non-interactive Studio menu can run scripts too.
- Auth API requests now reject non-2xx responses with the backend's error message when available, while allowing successful empty responses such as 204 logout responses.
- Added automatic publishing on `main` when a published package version changes. The workflow checks the workspace and publishes only bumped packages; manual releases use `bun publish`.

## 0.10.0

- Added opt-in cookie authentication with `--auth` and a default-off prompt. It generates an `AuthProvider`/`useAuth()`, a declarative `ProtectedRoute`, and an API request helper that sends cookies; auth enables routing automatically. The generated Vercel config includes the same-origin `/api/*` rewrite, and the README documents the expected auth endpoints and production `VITE_API_BASE_URL=/api` setting.
- Synced API clients now export their standalone request helper as `apiRequest`, preserving response generics (including array responses) and letting generated auth code use the synced client without backend imports. Generated-client typechecking is covered with an array route and an unschematized route in a frontend-only project.

## 0.8.0

- Added a flag for every scaffold question: `--routing`, `--pwa`, `--compiler` (each with a `--no-` form), `--deploy=vercel|hostinger|other`, `--native=none|capacitor|tauri`, `--description=<text>`. A flag answers its own question and skips that prompt; `--yes` answers everything left with the default. This closes a real gap in 0.7.0: `--yes` alone took the defaults for everything, and routing defaults to off, so there was no way at all to scaffold a routed project without a TTY — any CI job or script that wanted one had to bypass the CLI and call `generateProject()` directly. Found while using the CLI for real rather than by reading it.

## 0.7.0

- Every generated project now gets an error boundary at `src/components/shared/ErrorBoundary.tsx`, wrapped around the app outside `Suspense`. Since every route is lazily imported, deploying while a tab is open leaves that tab requesting chunk filenames that no longer exist — the import rejects, throws during render, and React unmounts the tree. Verified against a real build by 404ing one chunk: a completely blank body with only `Failed to fetch dynamically imported module` in the console. The boundary recognises that case specifically, says a new version was deployed and offers a reload; verified fixed the same way. It never reloads automatically, because a chunk missing for any other reason would become an unbreakable refresh loop.
- Added `bun run lint` (oxlint) with `react-hooks/rules-of-hooks` and `react-hooks/exhaustive-deps` as errors, verified against a file breaking both. oxlint rather than ESLint for a reason that will expire: linting TypeScript through ESLint requires `typescript-eslint`, whose current release declares `typescript: >=4.8.4 <6.1.0` while this scaffold generates TypeScript 7. oxlint parses TypeScript itself. These rules matter more with React Compiler enabled, since the compiler silently skips code it can't prove safe.
- Added `bun run doctor`, mirroring create-backon's. It checks the seams rather than the code: a proxy pointing at a port the backend's `.env` no longer declares, a synced `src/lib/api.ts` missing a route the backend now mounts, a route that lost its `lazy()` wrapper and quietly moved into the main bundle, and `routes.tsx` missing the markers `add-page` inserts at. Each of those fails silently otherwise.

- `add-component` now groups components by page: `src/components/<page or shared>/<Name>.tsx`. `add-component home/hero` goes to `home/`, a bare `add-component hero` goes to `shared/`. A group matching no page in `src/routes.tsx` warns rather than refusing — `hom/hero` is usually a typo, but grouping by feature instead of route is legitimate. The same component name in two groups is allowed, since that's the normal case rather than a collision.

- Added an opt-in React Compiler option, off by default: it wires `react({ compiler: true })` and adds `oxc-transform-react`, the Rust port that `@vitejs/plugin-react` 6 loads as an optional peer. Verified engaged on a real build (a memo cache allocated per component, plus a `compiler-runtime` chunk), not just configured. Off by default for two reasons worth stating: the Vite plugin still labels native compiler support experimental, and the trade isn't free — it grows each compiled component (450 bytes to 977 in a real build here), buying fewer re-renders rather than a smaller bundle. Generated components carry no `memo`/`useCallback`/`useMemo` either way, since on React 19 that's the compiler's job or, on a component that renders a div, costs more than it saves.

- Added opt-in routing: react-router 8, an explicit route table at `src/routes.tsx`, pages under `src/pages/`, and a `bun run add-page <slug>` command that writes the component and inserts its lazy import and route entry above the catch-all. `add-page about` gives `/about`; `add-page users/:id` gives `/users/:id`. Also `bun run add-component <name>` for `src/components/` — honestly a convention-keeper rather than a time-saver, since a component has no route entry to wire, but it keeps the location and shape identical across projects. Routing also adds an SPA fallback rewrite to `vercel.json`, without which a refresh or shared deep link 404s. Chose an explicit table over file-based routing (vite-plugin-pages, generouted) deliberately: one less build plugin to misbehave, no filename conventions to remember, and a single file that answers "what routes exist". File-based routing's real advantage — a lazy chunk per page — isn't given up, because every generated route is `React.lazy()` and `add-page` writes new ones the same way. Verified on a real build and in a browser: four pages come out as four chunks, a first paint loads only the landed route's chunk, deep links and `:params` and the 404 catch-all all resolve, and obfuscated Tailwind classes still apply on lazily-loaded pages.

- Added `sync-api`, which brings backon's generated typed client into the frontend as `src/lib/api.ts` — re-running `generate-client` in the sibling backend first, so a route added minutes ago is actually in what gets synced. Generated projects with a detected backend get a `bun run sync-api` alias. This is a command rather than a doc note because copying that file verbatim doesn't work, and fails confusingly: backon generates it for Node, so `process.env.API_BASE_URL` is inert in a Vite bundle and falls through to `""` in silence; the generated paths are the backend's real ones, so without picking up the dev proxy's `/api` prefix every request misses the proxy and gets `index.html` back, dying on `Unexpected token '<', "<!doctype "...`; and its unused `import type { z } from "zod"` fails `bun run typecheck` on a frontend that has no reason to install zod. All three are rewritten on the way across, and all three were found by running the verbatim copy against a real dev server and watching it break. The synced file is committed rather than gitignored, unlike backon's own copy, since a deploy builds the frontend with no backend checkout beside it.

## 0.6.0

- Added opt-in PWA support, via [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) 1.3 (the first line to declare Vite 8 support, which is what this scaffold generates). Answering yes to "Make it installable as a PWA?" adds the plugin, an inline web manifest built from the project name and description, real placeholder PNG icons at 192 and 512 in `public/`, and `dev-dist/` to `.gitignore`. `bun run build` then emits a service worker precaching the built app shell. Verified rather than assumed: a generated project builds, registers its service worker in a real browser, serves a valid manifest with fetchable icons including a maskable one, and still renders — styles and all — after going offline and reloading. Scoped deliberately narrowly, same as the rest of create-fronton: no push, no background sync, and no runtime caching for API calls, since the right policy there depends on the backend's data and a wrong one serves stale responses with no obvious cause. `registerType` is `"prompt"`, not `"autoUpdate"`, so a new version never reloads the page under someone mid-task. Only offered when no native wrapper was picked — Capacitor and Tauri already produce an installed app serving its assets locally, and `generateProject()` enforces that too rather than trusting the prompt order.

- Generated projects now depend on `@mednours/fronton` ^0.3.0, which fixes a build failure that affected every project scaffolded next to a backon backend: the generated `App.tsx` imports `resolveApiBaseUrl` from `@mednours/fronton/client`, and that entry point used to drag in the optional `motion` peer dependency, so `bun run build` failed with `MISSING_EXPORT: "domAnimation" is not exported by "__vite-optional-peer-dep:motion/react"` unless `motion` happened to be installed. Scaffolding still works on 0.2.0; building the result did not.

- `PORT` detection in a sibling backend's `.env`/`.env.example` now tolerates the shapes a hand-edited env file actually uses — `PORT="4321"`, `PORT='4321'`, `PORT = 4321`, leading whitespace, and an `export ` prefix. The old anchored `/^PORT=(\d+)/` matched none of them and fell through to the 3000 default, which wires the dev proxy at a port nothing is listening on and gives no hint why every request 502s. A commented-out `# PORT=...` still correctly doesn't match, and falls through to the next file.

- Generated dev-server proxies now forward WebSocket upgrades, via `backonProxy()`'s new default (see `@mednours/fronton` 0.3.0) — a backon `defineWebSocket()` route previously hung through `bun run dev`.

- CI now builds both packages, and scaffolds a project against a real sibling backon backend and builds *that*, which is the check that would have caught the `/client` failure above before it shipped.

## 0.5.0

- Added Tauri as a second native-app option alongside Capacitor. The old "Add mobile app support
  (Capacitor, Android)?" yes/no prompt is now a three-way "Add a native app wrapper?" choice: none,
  Capacitor (Android only, unchanged from 0.4.0), or Tauri (Android *and* desktop — macOS, Linux,
  Windows — from one Rust crate). `Answers.mobile: boolean` is now `Answers.nativeTarget: "none" |
  "capacitor" | "tauri"`; existing callers passing `mobile: true`/`false` need to switch to
  `nativeTarget: "capacitor"`/`"none"`.
- Picking Tauri adds a full `src-tauri/` Rust crate (`Cargo.toml`, `build.rs`, `src/main.rs`,
  `src/lib.rs`, `tauri.conf.json`, `capabilities/default.json`, and a real placeholder
  `icons/icon.png` — `tauri::generate_context!()` is a compile-time macro that requires a real icon
  file to exist even for `cargo check`, independent of `tauri.conf.json`'s `bundle.icon`), Tauri's
  own `vite.config.ts` requirements (fixed dev-server port 1420, `clearScreen: false`, ignoring
  `src-tauri/` in Vite's watcher, `TAURI_DEV_HOST` support for on-device testing — merged with the
  existing backon proxy config rather than replacing it), `@tauri-apps/api` /
  `@tauri-apps/plugin-opener` / `@tauri-apps/cli` in `package.json`, and
  `.github/workflows/tauri.yml`: a cross-platform desktop build (macOS Intel + Apple Silicon, Linux,
  Windows) plus an Android debug-APK build, both adapted from Tauri's own official CI recipes rather
  than guessed at — the desktop job from `tauri-action`'s documented GitHub Actions guide (converted
  from a release-creation workflow into a build+upload-artifact one, since this runs on every
  push/PR, not just a release branch), and the Android job from `tauri-apps/tauri`'s own
  `test-android.yml`, the workflow that actually builds this exact Android template in Tauri's own
  CI (fetched from the live file, not assumed — there's no dedicated Android CI page in Tauri's
  docs the way there is for desktop). Same "don't require the native project to be committed"
  tolerance as Capacitor's workflow: both jobs generate `src-tauri/gen/android` fresh if it isn't
  there yet, so a brand new scaffold gets a working CI build on its first push.
- Verified end to end, not just against the docs: the generated `src-tauri/` scaffold matches
  `tauri-apps/create-tauri-app`'s current v2 React+TS template, and a project generated by
  `generateProject()` with `nativeTarget: "tauri"` was confirmed to `cargo check` and `cargo build`
  successfully (after installing the Linux system deps the CI workflow also installs). Current
  package versions checked live against npm and crates.io at write time: `@tauri-apps/cli` 2.11.4,
  `@tauri-apps/api` 2.11.1, `@tauri-apps/plugin-opener` 2.5.5, `tauri` 2.11.5, `tauri-build` 2.6.3,
  `tauri-plugin-opener` 2.5.5.
- Capacitor is unchanged apart from the field rename above — same files, same behavior, same
  Android-only/no-signing/no-`android/`-on-disk scope as 0.4.0.

## 0.4.0

- Added opt-in mobile app support: a new "Add mobile app support (Capacitor, Android)?" prompt
  (always asked, defaulting to no) that, when accepted, adds `capacitor.config.ts` (appId defaults
  to a `com.example.*` placeholder — Android treats appId as the app's permanent identity, so it's
  never guessed at as something real), a relative `base: "./"` in `vite.config.ts` and safe-area
  CSS in `src/index.css` (both specific to a Capacitor WebView, which loads the built app from a
  `file://` origin and draws edge-to-edge under the status bar by default), `@capacitor/core` /
  `@capacitor/android` / `@capacitor/cli` in `package.json` plus `cap:add:android` / `cap:sync` /
  `cap:open:android` scripts, and `.github/workflows/mobile.yml`, which builds a debug APK on every
  push/PR and uploads it as a workflow artifact. Deliberately narrow for a first pass: Android only
  (no iOS — that needs a Mac, which this template's CI doesn't have), no release signing (debug APK
  only), and no native `android/` directory written to disk during scaffolding itself — that step
  needs network access and `@capacitor/android` already resolved, so it's a documented
  `bun run cap:add:android` a developer runs when ready, rather than something that can fail
  scaffolding for reasons that have nothing to do with writing files. The CI workflow doesn't
  require that step to have happened first either: it runs `cap add android` itself when the
  directory isn't already committed, so a brand new scaffold with mobile support gets a working CI
  build on its very first push. Proven out first in a real Capacitor + native-Kotlin-plugin Android
  app (a `pass`-compatible password manager) before being extracted here, per the monorepo README's
  "grow one feature at a time" approach — same as every other feature this package has added.

## 0.3.0

- `index.html` now always ships a full SEO/social-preview meta block — `<meta name="description">` plus the Open Graph and Twitter card tags (`og:type`, `og:title`, `og:description`, `og:image`, `twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`) — instead of just `charset`/`viewport`/`title`. Added a new always-asked prompt ("one-line site description") to fill it in; leaving it blank falls back to `"<projectName> — built with fronton."` rather than blocking. Backed by a real grep across six of my own fronton-adjacent frontend projects: five hand-write 13-16 of these exact tags directly in `index.html`, none use a helper library (`react-helmet`, `react-helmet-async`, `unhead` — zero hits anywhere), so it's boilerplate worth generating instead of retyping per project. `og:url` and a Twitter handle are left out — neither the deploy domain nor a handle is known at scaffold time. `og:image`/`twitter:image` point at `/og-image.png`, which doesn't exist yet on purpose (same "placeholder to fill in" pattern as Hostinger's `public/.htaccess`) rather than omitting the tags and leaving social previews silently blank with no reminder. Values are HTML-attribute-escaped, so a description containing `"` or `&` can't break the tag it's sitting in.
- Added `.github/workflows/ci.yml` at the monorepo root (typecheck + test + `bun pm pack --dry-run`, matrixed across `fronton` and `create-fronton`, mirroring `backon`'s workflow exactly) — fronton had no CI at all until now, despite `backon` having had one from early on.

## 0.2.2

- Bumped the generated `package.json`'s `@mednours/fronton` dependency pin from `^0.1.0` to `^0.2.0`, matching `@mednours/fronton`'s new release (adds `lazyDomAnimation()`/`lazyDomMax()`). Worth doing precisely: for a pre-1.0 package, a `^0.1.0` range only allows patch bumps (`0.1.x`) under semver — it would never have picked up `0.2.0` on its own.

## 0.2.1

- Fixed the scaffolded App.tsx's backend health check reporting "up" even when no backend was running. The old logic (`fetch(...).then(() => setStatus("up")).catch(() => setStatus("down"))`) assumed only a network-level failure could mean "down" — but confirmed against a real Vite dev server (backonProxy pointed at both a live plain-HTTP backend and a killed one): when the proxy target is unreachable (ECONNREFUSED), Vite's dev server doesn't let the request fail at the network level, it resolves it with its own synthetic `502` response, same as any other HTTP response `fetch()` would resolve on — so the promise never rejected either way, and "up" got set regardless. A real backend response (even a 404 for an unmatched route) passes through the proxy with its own status untouched, confirmed the same way. Fixed by checking `res.status === 502` specifically for "down"; everything else (including a real 404) still counts as "up".

## 0.2.0

- Added a "Where's this deploying?" prompt (Vercel / Hostinger (or another static/shared host) / Other / not sure yet) — always asked, even when a project name is given as a CLI arg, since a positional arg only ever covered skipping the name question. Vercel keeps today's behavior (`vercel.json`). Hostinger swaps that for `public/.htaccess` (an SPA fallback rewrite — Apache-style static hosts 404 on any route but `/` without one; Vite copies it from `public/` straight into `dist/` untouched, unlike a Rollup-processed asset). Other skips host-specific files entirely and the README just says to build `dist/` and deploy it wherever. `Answers.deployTarget` is optional and defaults to `"vercel"` so any code building an `Answers` object without it (existing tests included) keeps the old behavior unchanged.

## 0.1.1

- Fixed `bun create fronton@latest` / `npx create-fronton` crashing with `SyntaxError: Invalid or unexpected token` on the published package. `src/cli.ts` had its own `#!/usr/bin/env node` shebang on top of the one esbuild's `--banner:js` flag already adds — esbuild auto-preserves a shebang already present in the entry file, so the built `dist/cli.js` ended up with the shebang twice, and Node only strips the first line. Fixed by removing the shebang from `src/cli.ts` (matching `create-backon`'s `src/cli.ts`, which never had one for this exact reason). Verified by pulling the actual `0.1.0` tarball off npm, confirming the duplicate shebang in the real published bytes, then running the rebuilt `dist/cli.js` end to end with real `node` to confirm it scaffolds successfully.

## 0.1.0

- Initial release: scaffolds a Vite + React 19 + TypeScript + Tailwind v4 project, with `@mednours/fronton`'s obfuscation and compression plugins wired into `vite.config.ts` by default and a `vercel.json` pinning Bun as the install/build tool.
- Detects a sibling backon backend (`backend/`, `server/`, or `api/`, checked for a real `@mednours/backon` dependency in its own `package.json`) and wires the dev-server proxy automatically, reading the backend's port from its `.env`/`.env.example` — verified against a real, running backon backend, not just the detection logic in isolation: a request through the generated project's dev server actually reaches the real backend process.
