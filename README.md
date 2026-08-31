# fronton

An opinionated frontend toolkit for Bun, published as two packages:

- **[`@mednours/fronton`](packages/fronton)** — Vite plugins and runtime helpers: build-time Tailwind class obfuscation, gzip/brotli compression, and dev-server proxy wiring for a [backon](https://github.com/mednours/backon) backend.
- **[`create-fronton`](packages/create-fronton)** — a CLI that scaffolds a Vite + React 19 + TypeScript + Tailwind v4 project with all of the above wired in by default, auto-detecting a sibling backon backend if there is one, with an optional native app wrapper — Capacitor (Android only) or Tauri (Android + desktop, one Rust crate) — and a matching GitHub Actions CI workflow either way.

## Quick start

```
bun create fronton my-app
cd my-app
bun install
bun run dev
```

Scaffold next to an existing [backon](https://github.com/mednours/backon) backend (as a sibling `backend/`, `server/`, or `api/` folder) and the dev-server proxy is wired up automatically — no CORS setup or hardcoded port needed. See each package's own README for details.

This repo is a Bun workspace — `bun install` at the root installs both packages together for local development.

## Why "fronton"

The counterpart to `backon` (back + on, spelled one letter off from "bacon"). "Front" + "on" happens to already be a real word — the front wall in a pelota/jai alai court — so the naming pattern carries over cleanly.

## Scope, for now

v1 is deliberately narrow: Vite only, React only, wiring-level backon integration (proxy + env, not generated data-fetching hooks). See [`packages/create-fronton`](packages/create-fronton)'s README for what that means in practice, and its CHANGELOG for what's likely to grow next — the same way `create-backon` grew one deliberate feature at a time rather than shipping everything at once.
