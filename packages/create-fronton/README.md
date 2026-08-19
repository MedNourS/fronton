# create-fronton

Scaffolds a new frontend project on [@mednours/fronton](https://www.npmjs.com/package/@mednours/fronton) — like `bun create vite@latest`, but opinionated by default: Vite + React 19 + TypeScript + Tailwind v4, with build-time Tailwind class obfuscation and gzip/brotli compression already wired in, and a [backon](https://github.com/mednours/backon) backend's dev-server proxy set up automatically if one is found next to it.

## Usage

```
bun create fronton my-app
```

Or, without the `bun create` shorthand:

```
bunx create-fronton my-app
```

Leave the name off (or use `.` to scaffold into the current directory, same as `bun create vite@latest .`) to be prompted for one:

```
bunx create-fronton
```

Generates:

```
my-app/
  package.json
  tsconfig.json
  index.html
  vite.config.ts
  vercel.json
  .env.example
  src/
    main.tsx
    App.tsx
    index.css
```

## What's opinionated, and why there's no prompt for it

Unlike `create-backon` (which asks about framework, database, and deploy target), `create-fronton` doesn't ask much — the entire point is not re-deciding the same handful of things per project:

- **React only**, on Vite. No framework prompt.
- **Tailwind class obfuscation and gzip/brotli compression are always on** in the generated `vite.config.ts`. Both are one line to disable if you don't want them (`obfuscateTailwind({ enabled: false })`, or remove the `frontonCompression()` line) — see [`@mednours/fronton`](../fronton)'s README for exactly what each one does and its limitations.
- **Vercel-pinned by default** (`vercel.json` sets `bun install`/`bun run build` as the install/build commands) — matches this toolkit's own default deploy target rather than asking.

None of this is hard-locked into the generated code — it's all just the starting `vite.config.ts`, plain and editable. The opinion is about what you get without asking, not about taking anything away.

Not wired in by default: `@mednours/fronton` also ships `compressImages()` and `compressVideos()` (sharp and ffmpeg-based build-time media compression). They're left out of the generated `vite.config.ts` on purpose — their dependencies are large native binaries most projects have no use for — see [`@mednours/fronton`](../fronton)'s README for how to add either one.

## Backend detection

If a sibling `backend/`, `server/`, or `api/` folder exists next to where you're scaffolding, and its `package.json` depends on `@mednours/backon`, `create-fronton` wires up the dev-server proxy automatically:

```
workspace/
  backend/    <- a backon project, package.json depends on @mednours/backon
  frontend/   <- scaffolded here — proxy to ../backend is wired in automatically
```

The generated `vite.config.ts` gets a `server.proxy` entry (via `backonProxy()` from `@mednours/fronton`) pointed at the backend's port — read from its `.env`/`.env.example`, defaulting to 3000 (`create-backon`'s own default) if neither declares one. `src/App.tsx` also gets a small real example: a `fetch` through the proxy on mount, showing whether the backend actually responded, instead of a placeholder claiming it works.

No backend detected? The project generates exactly the same way, just without that piece — the README it writes explains how to add the proxy by hand later.

This is intentionally the extent of the backon integration for now — wiring (proxy, env, CORS guidance), not generated data-fetching hooks around backon's own `generate-client` output. See the [monorepo README](../../README.md#scope-for-now) for where that might go next.

## Requirements

Bun >= 1.3.

Part of the [fronton monorepo](https://github.com/mednours/fronton).
