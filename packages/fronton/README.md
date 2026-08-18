# @mednours/fronton

Vite plugins and runtime helpers for a fronton-scaffolded project — installed automatically by [`create-fronton`](../create-fronton), or add by hand to an existing Vite project.

```
bun add @mednours/fronton
```

Two separate entry points, deliberately not one:

- **`@mednours/fronton`** (the root import) — Node-side, meant for `vite.config.ts` only: `obfuscateTailwind()`, `frontonCompression()`, `backonProxy()`.
- **`@mednours/fronton/client`** — browser-safe, meant for application code: `resolveApiBaseUrl()`.

Mixing these into one entry point was the first version's actual design, and it broke in a specific, findable way: importing `resolveApiBaseUrl` from a component pulled the *entire* bundle — including `postcss`, `magic-string`, and `vite-plugin-compression2` — into the client dependency graph, since esbuild had already flattened everything into a single file before Vite's bundler ever got a chance to tree-shake it. Vite's dependency scanner then warned about externalizing `node:crypto`, `node:fs`, and `zlib` for the browser, and the shipped JS bundle was measurably bigger for it (in one test project, 338 KB vs. 191 KB after the split — that's not a rounding error). Splitting the entry point at the source fixes it structurally instead of relying on a bundler to clean it up.

## `obfuscateTailwind(options?)`

A build-only Vite plugin (`apply: "build"` — `bun run dev` stays fully readable). After Tailwind's CSS and the JS bundle are both fully generated, it collects every real class selector Tailwind actually emitted, hashes each one to a short opaque name, and rewrites both the stylesheet and known-safe class-bearing text in the built JS/HTML to match:

```ts
import { obfuscateTailwind } from "@mednours/fronton";

export default defineConfig({
  plugins: [react(), tailwindcss(), obfuscateTailwind()],
});
```

It runs in `generateBundle`, strictly after Tailwind and Rollup/Rolldown have both finished — so there's no ordering dependency on how `@tailwindcss/vite` scans source for content, and no dependency on a class-merging helper's *name* surviving minification (it usually doesn't: `clsx(...)` routinely comes out the other side as `u(...)`, with no trace of the string "clsx" left anywhere). Class-bearing values are found by **position** — the value of a `className`/`class` property, however it got there — not by naming known helpers, which is what makes it keep working after minification renames everything around it.

What it rewrites:

- `className="..."` / `class="..."` (a plain string or template literal, in either compiled `className:"..."`/`className:\`...\`` object-property form or raw HTML attribute form)
- string-literal arguments inside *any* expression used as a `className`/`class` value — a `clsx()`/`cn()` call, a ternary, a logical expression — regardless of what produced it or what it's been renamed to

What it leaves alone, on purpose:

- a class list built at runtime from an array or object with no literal strings in scope
- a template literal with real `${}` interpolation

Every rewrite is checked against the real set of classes Tailwind's own generated CSS defines — a token only ever gets renamed if it's provably a real class, never a guess based on pattern-matching arbitrary text. That's what makes the failure mode "under-obfuscates a dynamic string" rather than "corrupts unrelated text somewhere in the bundle."

Options:

- `enabled` (default `true`) — turn the whole plugin off for a one-off debug build without editing `vite.config.ts`.
- `safelist` (default `[]`) — specific class names to never rename, for classes an external stylesheet, an end-to-end test selector, or a third-party script depends on by their real Tailwind name.
- `salt` (default `""`) — mixed into every class's hash. Two fronton projects with an identical class set otherwise produce identical hashes; set this if that's not what you want.

## `frontonCompression(options?)`

Gzip + Brotli, every production build, on by default:

```ts
import { frontonCompression } from "@mednours/fronton";

export default defineConfig({
  plugins: [react(), tailwindcss(), obfuscateTailwind(), frontonCompression()],
});
```

Order matters — list it after `obfuscateTailwind()` (as above) so the compressed files reflect the already-obfuscated output, not the pre-rename one. Options: `threshold` (default 1024 bytes — skip files too small for compression to pay for itself), `deleteOriginalAssets` (default `false` — keep the uncompressed copy alongside `.gz`/`.br` so a host that doesn't serve precompressed files still works), `overrides` (passed straight through to the underlying [`vite-plugin-compression2`](https://github.com/tomjs/vite-plugin-compression) for anything not covered above).

## `backonProxy(target, options?)`

Builds a Vite dev-server `server.proxy` entry pointed at a [backon](https://github.com/mednours/backon) backend:

```ts
import { backonProxy } from "@mednours/fronton";

export default defineConfig({
  server: { proxy: backonProxy("http://localhost:3000") },
});
```

`fetch("/api/users")` during `bun run dev` reaches the real backend with no CORS round-trip or hardcoded port baked into application code. `target` is a full origin; `create-fronton` fills this in automatically when it detects a sibling backon backend at scaffold time. Options: `prefix` (default `"/api"`), `stripPrefix` (default `true` — a request to `/api/users` reaches the backend as `/users`, matching how backon mounts routes at their real path rather than under an `/api` namespace of their own).

## `resolveApiBaseUrl()` (from `@mednours/fronton/client`)

```ts
import { resolveApiBaseUrl } from "@mednours/fronton/client";

fetch(`${resolveApiBaseUrl()}/api/users`);
```

Reads `import.meta.env.VITE_API_BASE_URL`, returning `""` (relative requests) when it's unset — correct for same-origin deployment or the dev-server proxy above. This exists because the obvious alternative, a `process.env` check (the pattern backon's own generated `generate-client` script uses, correctly, since that script runs under Node/Bun), does nothing useful in a browser bundle: `process` isn't defined there, so the check just silently falls through. Only `VITE_`-prefixed variables are ever exposed to client code — Vite drops everything else on purpose, so a backend secret sitting in the same `.env` file never leaks into the browser bundle.

## Requirements

Bun >= 1.3, Vite >= 8 (peer dependency — not bundled, so your project's own Vite is what actually runs).
