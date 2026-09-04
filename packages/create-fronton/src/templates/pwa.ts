// PWA support, opt-in at scaffold time. Built on vite-plugin-pwa (the
// standard Vite approach — it wraps Workbox rather than reimplementing
// service-worker generation, and is what the Vite ecosystem actually
// converges on), pinned to the v1 line, which is the first to declare
// support for Vite 8, the version this scaffold generates.
//
// Deliberately narrow, matching how the rest of create-fronton is scoped:
// what you get is an installable app with a precached app shell, and
// nothing else. No push notifications, no background sync, no runtime
// caching rules for API calls — a stale-while-revalidate rule pointed at a
// backend is a decision about *that* backend's data, not something a
// scaffolder can guess, and getting it wrong means serving stale data with
// no obvious cause. The generated vite.config.ts is where you add one when
// you actually want it.
//
// registerType is "prompt", not "autoUpdate", on purpose. autoUpdate
// swaps the service worker out from under an open tab, which reloads the
// page mid-use; "prompt" leaves the running app alone and hands you a
// callback to decide with (see the generated README). It's the less
// surprising default, especially for something a user has installed.

/** Placeholder app icons — real PNGs, solid slate with a centered mark, so a
 * fresh scaffold is genuinely installable (Chrome refuses to offer install
 * with a missing or unfetchable icon, and a broken icon is a confusing
 * first run). 192 and 512 are the two sizes the install prompt actually
 * requires. Swap both for real artwork before shipping — same
 * "obviously a placeholder" spirit as Tauri's icon.png and the
 * com.example.* appId. */
export const PWA_ICON_192_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAIAAADdvvtQAAACfklEQVR42u3cPU7DQBSF0XhEnzJ7iITo2b/oERuiQ3RICYn97j2nRsLj+fLs/G7ny/UEt1pOAQJCQAgIAYGAEBACQkAgIASEgBAQCAgBISAEBAJCQAgIASEgEBACQkAICASEgBAQAgIBISAEhIBAQAgIASEgBAQCQkAICAGBgBAQAkJAICAEhIAQEAgIASEgBAQC4i4vTsFvX58ff/7N69u7E/VjO1+uirlHeU+lAd3fjZJKA3pEOs0ZFQX06HQ6M6oI6JnptGW01BP5r02gqP0LHkVLPUaRgAZsWGpDSz0OTEBjNimvoaUeBymgYRuT1NBSjwNuD2joZmQ0tNTj4F3CEFDrI3j6EpZTbyEuYQiodfxMX44JRF9Ake9KDl2UCURZQMEfzpq4NBMIASEg16+hCzSBEBACQkAIyA2mZZpACAgBISAQEAJCQAgIBISAEBAC2kPJr3fPWqYJhIAQEAJCQG4wLdAEQkAIyJDvWJoJRF9AkUNo6KJMICoDChtCc5djAtEaUMwQGr2Q5dRbgksYAqp8BAdM0IQJNHQbMu7hQi5h4zYj5hlAzj3QoC1JehEr6iZ6xMaEvQSa9izs4NuT9y5e4NP4w25S5HvAma8DHXCrUj/GFPtC4qE2LPhDcNv5cj1F2/dHT+O/BZD/VsaOW9jwXez8CbTLKCr5Gn9XQM/JqCed0oAel1FbOtUB/WNJnd0I6PaeyosREJ7GIyAEBAJCQAgIASEgEBACQkAICASEgBAQAgIBISAEhIBAQAgIASEgBAQCQkAICAGBgBAQAkJAICAEhIAQEAgIASEgBISAQEAICAEhIBAQAkJACAgEhIAQEAICASEgjuMbX+2S1UCB1+0AAAAASUVORK5CYII=";

export const PWA_ICON_512_BASE64 =
  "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";

/**
 * The `VitePWA({...})` call that goes into the generated vite.config.ts.
 * The manifest is written inline rather than shipped as a static
 * public/manifest.webmanifest so there's exactly one place the app's name
 * and colors live — vite-plugin-pwa generates the webmanifest from this at
 * build time and injects the <link rel="manifest"> itself, so index.html
 * needs nothing added to it either.
 */
export function renderPwaPlugin(projectName: string, description: string): string {
  const json = (value: string) => JSON.stringify(value);
  return `VitePWA({
      registerType: "prompt",
      includeAssets: ["icon-192.png", "icon-512.png"],
      manifest: {
        name: ${json(projectName)},
        short_name: ${json(projectName.slice(0, 12))},
        description: ${json(description)},
        theme_color: "#0f172a",
        background_color: "#0f172a",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          // A maskable copy of the same file: Android crops the icon to the
          // launcher's own shape, and without a maskable entry it gets
          // letterboxed inside a white rounded square instead. The art is
          // inside the safe zone, so one file serves both purposes.
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // The built app shell. Deliberately not including the compressed
        // .gz/.br copies frontonCompression() emits — precaching both would
        // roughly triple the cache for no benefit, since the service worker
        // serves the plain file and the host handles content negotiation.
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
      },
    })`;
}

/** Documentation for the generated README, rendered only when PWA is on. */
export function renderPwaSection(): string {
  return `
## Installable app (PWA)

This project was scaffolded with PWA support, via
[vite-plugin-pwa](https://vite-pwa-org.netlify.app/). \`bun run build\` emits a service worker and a
web manifest alongside the normal output, which makes the app installable from the browser — no
extra setup.

The service worker only runs in a production build. To try it locally:

\`\`\`
bun run build
bun run preview
\`\`\`

Two things to change before shipping: swap \`public/icon-192.png\` and \`public/icon-512.png\` for
real artwork (they're solid-color placeholders, sized so the install prompt accepts them), and
adjust \`name\`/\`theme_color\` in the \`VitePWA\` manifest in \`vite.config.ts\` if the defaults taken
from the project name aren't what you want.

Updates use \`registerType: "prompt"\` rather than \`"autoUpdate"\`: a new version waits instead of
reloading the page under someone mid-task. Nothing surfaces that prompt yet — wire it up when you
want it:

\`\`\`ts
import { registerSW } from "virtual:pwa-register";

const updateSW = registerSW({
  onNeedRefresh() {
    // show your own "a new version is available" UI, then:
    // updateSW(true);
  },
});
\`\`\`

Precaching covers the built app shell (JS, CSS, HTML, icons, fonts) and nothing else. API responses
are deliberately not cached — the right policy depends on your data, and a wrong one serves stale
responses with no obvious cause. Add a \`workbox.runtimeCaching\` rule in \`vite.config.ts\` when you
know what you want.
`;
}
