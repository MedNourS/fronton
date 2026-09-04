/// <reference types="vite/client" />

// This is fronton's browser-runtime entry point (`@mednours/fronton/client`),
// kept deliberately separate from the root entry point
// (obfuscateTailwind/frontonCompression/backonProxy — all Node-side, only
// ever imported from vite.config.ts). The root entry pulls in postcss,
// magic-string, and vite-plugin-compression2, none of which belong in a
// browser bundle; importing resolveApiBaseUrl from the SAME entry as those
// used to mean Vite's dependency scanner tried to resolve node:crypto,
// node:fs, and zlib for the browser too (harmless in practice, since the
// unused code path never runs, but a legitimately bad sign — a build
// shouldn't warn about externalizing Node built-ins just because a
// component imported one small function). Splitting the entry point fixes
// that at the root instead of hoping tree-shaking cleans it up.

/**
 * Reads the API base URL a fronton project's own components should call
 * against, at runtime, in the browser.
 *
 * This exists to fix a real gap: a plain `process.env.API_BASE_URL` check
 * (the pattern backon's own generated `generate-client` script uses,
 * correctly, since that script runs under Node/Bun) does nothing useful in
 * a Vite-built browser bundle — `process` isn't defined there, so the
 * check just silently falls through. Vite's own env mechanism is
 * `import.meta.env`, statically replaced at build time, and only
 * `VITE_`-prefixed variables are ever exposed to client code (Vite drops
 * everything else on purpose, so a backend secret sitting in the same
 * .env file never leaks into the browser bundle).
 *
 * Returns "" (relative requests) when unset — correct for same-origin
 * deployment or a dev-server proxy (see backonProxy in the root entry
 * point); set VITE_API_BASE_URL explicitly when the frontend and backend
 * are on different origins.
 */
export function resolveApiBaseUrl(): string {
  const value = import.meta.env?.VITE_API_BASE_URL;
  return typeof value === "string" && value.length > 0 ? value : "";
}

// lazyDomAnimation/lazyDomMax used to live here too. They now have their
// own entry point (`@mednours/fronton/motion`, see ../src/motion.ts) —
// they reach the optional `motion` peer dependency through statically
// importing wrapper modules, which made merely importing THIS file break
// `vite build` for any project that hadn't installed `motion`, including
// every create-fronton scaffold that detected a backon backend (its
// App.tsx imports resolveApiBaseUrl from here). Keeping this entry point
// free of anything but plain browser-safe helpers is the whole point of
// it, so nothing with a peer dependency belongs in this file.
