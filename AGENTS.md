# Fronton Repository Rules

`fronton` is a Bun workspace (`packages/*`) containing two public packages under MIT license:
- `packages/fronton` (`@mednours/fronton`) — Vite 8 + React 19 + Tailwind v4 runtime pieces split into three intentional entry points:
  - `.` (Vite plugins: Tailwind class obfuscation, gzip/brotli compression, `backonProxy`)
  - `./client` (browser-safe helpers such as `resolveApiBaseUrl`)
  - `./motion` (`lazyDomAnimation`, `lazyDomMax` — kept separate because `motion` is an optional peer dependency and static bundler resolution fails if imported alongside `/client`)
- `packages/create-fronton` (`create-fronton`) — CLI scaffolder and project commands (`sync-api`, `add-page`, `add-component`, `doctor`).

## Architectural Rules

1. **Intentional entry-point isolation**: Never import Node/Vite-only plugins into `./client` or `./motion`, and never pull optional peer `motion/react` into `./client`.
2. **Deliberate v1 scope**: Keep the scaffold lean (Vite + React 19 + TypeScript 7 + Tailwind v4 + `oxlint`). Heavy additions (like Storybook or data-fetching libraries) should be opt-in prompts/flags, not unconditional defaults.
3. **Linting**: Generated projects use `oxlint` (not ESLint) because TypeScript 7 is used by default.
4. **Native targets (Capacitor & Tauri)**: Maintain Capacitor and Tauri scaffolding strictly inside `packages/create-fronton/`. Never modify `pass-mobile` for Tauri or native work.
5. **Markers are load-bearing**: `create-fronton add-page` relies on `// fronton:pages` and `// fronton:routes` markers in `src/routes.tsx`, and `doctor` validates those seams alongside proxy port, `sync-api` coverage, lazy imports, and `vercel.json` placeholder replacement.
6. **Docs**: See [coding-with-fronton.md](./docs/coding-with-fronton.md).

## Verification & Publishing

- `bun run check` — runs `typecheck`, `build`, and `bun test` across all workspace packages.
- `bun run release <fronton|create-fronton>` — runs [scripts/release.sh](./scripts/release.sh). Never invoke `npm publish` directly from the repo root.
