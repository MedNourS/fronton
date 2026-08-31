// Mobile (Capacitor/Android) scaffolding — opt-in via the "Add mobile app
// support" prompt. Kept in its own module rather than folded into
// templates/base.ts so the always-on scaffold's templates don't grow a
// mobile-conditional branch in every single render function; only
// generate.ts and the handful of base.ts render functions that genuinely
// differ when mobile is on (package.json, vite.config.ts, index.css,
// .gitignore, README.md) take the flag.
//
// Deliberately narrow, matching the rest of v1: Android only, no iOS yet
// (no Mac in CI to build it, and no user of this template has asked for it
// yet — see the monorepo README's "grow one feature at a time" note), no
// release signing (debug APK only — signing needs a keystore this CLI has
// no business generating or storing), and no native platform folder is
// written to disk at scaffold time. That last one matters: writing a real
// android/ directory here would mean shelling out to `cap add android`
// (needs @capacitor/android already resolved, and touches the network) in
// the middle of an otherwise pure, offline, string-templating scaffold —
// a failure there would leave `create-fronton` half-finished for reasons
// that have nothing to do with writing files. Instead capacitor.config.ts
// and the CI workflow are generated up front, and the workflow itself runs
// `cap add android` on demand (see renderMobileWorkflow below) — so a
// fresh scaffold builds successfully in CI on its very first push, and a
// developer working locally runs the one documented `bunx cap add android`
// command whenever they're ready for a real native project on disk.

function sanitizeAppIdSegment(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/^[0-9]+/, ""); // a Java/Kotlin package segment can't start with a digit
  return cleaned || "app";
}

function toDisplayName(name: string): string {
  return name
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
}

// appId is a placeholder on purpose, not a working default: Android (and
// the Play Store, if this ever ships there) treats it as the app's
// permanent identity — changing it later means every install is treated
// as a different app. "com.example.*" is the same "obviously not real,
// change me" convention Android Studio's own new-project wizard uses, so
// it reads as a placeholder rather than something someone forgets to swap.
export function renderCapacitorConfig(packageName: string): string {
  const appIdSlug = sanitizeAppIdSegment(packageName);
  const displayName = toDisplayName(packageName);
  return `import type { CapacitorConfig } from "@capacitor/cli";

// appId is a placeholder — change it before your first real build. Once an
// app has shipped anywhere with an appId, changing it later is a new app
// as far as Android (and the Play Store) is concerned, not a rename.
const config: CapacitorConfig = {
  appId: "com.example.${appIdSlug}",
  appName: "${displayName}",
  webDir: "dist",
};

export default config;
`;
}

// Runs on every push/PR, matching the root ci.yml's own triggers. Builds a
// debug APK (no signing) and uploads it as a workflow artifact — enough to
// hand a teammate an installable build or sanity-check that the native
// project still compiles, without this template taking a position on
// release signing/keystores.
//
// Deliberately tolerant of android/ not existing yet: a real native
// project (android/) is usually committed once you've customized it
// (added a native plugin, changed an icon, etc. — see fronton's own
// sibling project this feature was proven out in), but nothing here
// requires that. If it's missing, the workflow generates it fresh with
// `cap add android` before syncing, so `git push` on a brand new
// `create-fronton --mobile` scaffold produces a working CI build with no
// extra local setup first.
export function renderMobileWorkflow(): string {
  return `name: Mobile build

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

jobs:
  android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install dependencies
        run: bun install

      - name: Build web assets
        run: bun run build

      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "21"

      - uses: android-actions/setup-android@v4

      # android/ is only committed once someone has customized the native
      # project — a fresh scaffold doesn't have it yet, so generate it from
      # capacitor.config.ts + the just-built dist/ instead of failing.
      - name: Add Android platform (only if not already committed)
        run: test -d android || bunx cap add android

      - name: Sync web build into the native project
        run: bunx cap sync android

      - name: Build debug APK
        working-directory: android
        run: |
          chmod +x ./gradlew
          ./gradlew assembleDebug

      - uses: actions/upload-artifact@v4
        with:
          name: app-debug
          path: android/app/build/outputs/apk/debug/app-debug.apk
`;
}
