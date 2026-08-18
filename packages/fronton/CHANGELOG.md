# Changelog

## 0.1.0

- Initial release: `obfuscateTailwind()`, `frontonCompression()`, and `backonProxy()` (all from the root `@mednours/fronton` entry point, Node-side only), plus `resolveApiBaseUrl()` (from the separate `@mednours/fronton/client` entry point, browser-safe). The two entry points are split on purpose — see the README's opening section for the specific bug that happens when they're not (a real one, found by actually building a generated project, not theorized: importing the browser-safe helper from the same bundle as the Node-only plugins pulled `postcss`/`magic-string`/`vite-plugin-compression2` into the client bundle, nearly doubling its size).
- `obfuscateTailwind()` matches class-bearing values by position (the value of a `className`/`class` property) rather than by naming known merge helpers like `clsx`/`cn` — a minifier renames local bindings by default, so a name-based first attempt at this stopped matching almost everything real the moment minification was turned on (`clsx(...)` → `u(...)`, no trace of the name left). Verified against a real Vite + React + Tailwind v4 build, not just unit tests against hand-written fixtures.
