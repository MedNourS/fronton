# Changelog

## 0.1.0

- Initial release: scaffolds a Vite + React 19 + TypeScript + Tailwind v4 project, with `@mednours/fronton`'s obfuscation and compression plugins wired into `vite.config.ts` by default and a `vercel.json` pinning Bun as the install/build tool.
- Detects a sibling backon backend (`backend/`, `server/`, or `api/`, checked for a real `@mednours/backon` dependency in its own `package.json`) and wires the dev-server proxy automatically, reading the backend's port from its `.env`/`.env.example` — verified against a real, running backon backend, not just the detection logic in isolation: a request through the generated project's dev server actually reaches the real backend process.
