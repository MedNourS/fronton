// Tauri (desktop + Android, one codebase) scaffolding — opt-in via the
// native-target prompt, mutually exclusive with Capacitor (templates/
// mobile.ts). Kept in its own module for the same reason mobile.ts is:
// generate.ts and the handful of base.ts render functions that genuinely
// differ per target take a `nativeTarget` param, but the bulk of what's
// Tauri-specific (the whole src-tauri/ Rust crate) has nothing to do with
// the rest of the scaffold and shouldn't grow branches into it.
//
// Verified against the real toolchain, not just the docs: the exact Rust
// scaffold below (Cargo.toml/build.rs/main.rs/lib.rs/tauri.conf.json/
// capabilities) matches tauri-apps/create-tauri-app's current v2 React+TS
// template byte-for-byte (fetched 2026-08, dev branch), and a generated
// copy of it was confirmed to `cargo check`/`cargo build` successfully
// after installing the Linux system deps listed in the CI workflow below.
// Current versions verified live against the npm registry and crates.io
// on the same date: @tauri-apps/cli 2.11.4, @tauri-apps/api 2.11.1,
// @tauri-apps/plugin-opener 2.5.5, tauri 2.11.5, tauri-build 2.6.3,
// tauri-plugin-opener 2.5.5.
//
// Same "don't shell out during scaffold" discipline as Capacitor: nothing
// here runs `cargo` or `tauri android init` — src-tauri/ is written as
// pure templated files (plus one real binary icon.png, see below), and
// the native `src-tauri/gen/android` project is generated on demand, same
// as Capacitor's `android/` (see renderTauriWorkflow's own comments).
//
// One genuine difference from Capacitor worth calling out: Tauri needs a
// *real* icon file to exist even to `cargo check`, not just to bundle —
// `tauri::generate_context!()` is a compile-time proc macro that reads
// `icons/icon.png` off disk unconditionally. That's the one place this
// module can't stay pure string-templates; ICON_PNG_BASE64 below is a
// real (solid-color placeholder) 512x512 PNG, decoded to bytes by
// generate.ts. Swap it for a real app icon before shipping — same
// "obviously a placeholder, change me" spirit as the appId below, just
// enforced by the compiler instead of by convention.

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

// Cargo's `[package] name` allows hyphens, but a Rust identifier (what the
// lib name has to be, since main.rs references it as `{lib_name}::run()`)
// can't — matches create-tauri-app's own `{% lib_name %}` convention of
// appending `_lib` to a sanitized, underscore-joined project name.
function toLibName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[0-9]/, "app_$&");
  return `${cleaned || "app"}_lib`;
}

export function renderCargoToml(packageName: string): string {
  const libName = toLibName(packageName);
  return `[package]
name = "${packageName}"
version = "0.1.0"
description = "A Tauri app, scaffolded by create-fronton"
edition = "2021"

# See more keys and their definitions at https://doc.rust-lang.org/cargo/reference/manifest.html

[lib]
# The _lib suffix keeps this crate's name distinct from the bin target
# (src/main.rs) — cargo otherwise conflates the two on Windows.
# See https://github.com/rust-lang/cargo/issues/8519
name = "${libName}"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { version = "2.6.3", features = [] }

[dependencies]
tauri = { version = "2.11.5", features = [] }
tauri-plugin-opener = "2.5.5"
serde = { version = "1", features = ["derive"] }
serde_json = "1"

# Read the optimization guideline for more details: https://tauri.app/concept/size/#cargo-configuration
[profile.release]
codegen-units = 1
lto = true
opt-level = 3
panic = "abort"
strip = true
`;
}

export function renderBuildRs(): string {
  return `fn main() {
    tauri_build::build()
}
`;
}

export function renderMainRs(packageName: string): string {
  const libName = toLibName(packageName);
  return `// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    ${libName}::run()
}
`;
}

export function renderLibRs(): string {
  return `// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

// #[cfg_attr(mobile, ...)] is how this one \`run()\` serves both desktop and
// Android builds from the same crate — the actual "one codebase" part of
// what Tauri offers over Capacitor. Nothing else in src-tauri/ branches on
// platform; the Android project generated by \`tauri android init\` just
// calls into this same run() through a thin Kotlin/JNI shim.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
`;
}

// identifier is a placeholder for the same reason capacitor.config.ts's
// appId is: Android (and the Play Store) treats it as the app's permanent
// identity, not something safe to rename post-launch.
export function renderTauriConfig(packageName: string): string {
  const identifierSlug = sanitizeAppIdSegment(packageName);
  const displayName = toDisplayName(packageName);
  const config = {
    $schema: "https://schema.tauri.app/config/2",
    productName: packageName,
    version: "0.1.0",
    identifier: `com.example.${identifierSlug}`,
    build: {
      beforeDevCommand: "bun run dev",
      devUrl: "http://localhost:1420",
      beforeBuildCommand: "bun run build",
      frontendDist: "../dist",
    },
    app: {
      windows: [
        {
          title: displayName,
          width: 800,
          height: 600,
        },
      ],
      security: {
        csp: null,
      },
    },
    bundle: {
      active: true,
      targets: "all",
      icon: ["icons/icon.png"],
    },
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function renderCapabilitiesDefault(): string {
  const capability = {
    $schema: "../gen/schemas/desktop-schema.json",
    identifier: "default",
    description: "Capability for the main window",
    windows: ["main"],
    permissions: ["core:default", "opener:default"],
  };
  return `${JSON.stringify(capability, null, 2)}\n`;
}

// A real, solid-color 512x512 RGBA PNG — not a placeholder string, an
// actual decodable image. tauri::generate_context!() (a compile-time proc
// macro) reads icons/icon.png off disk unconditionally; the project
// doesn't compile without a real file there, independent of whatever
// tauri.conf.json's bundle.icon says. Swap it for a real icon whenever —
// `bun run tauri icon /path/to/art.png` regenerates this plus every other
// platform-specific size/format Tauri's bundler wants.
export const ICON_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAYAAAD0eNT6AAAIYklEQVR4nO3WMQHAIADAsDFDfBz498VcjKOJgp4de83zAAAp7+0AAOB/BgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABAkAEAgCADAABBBgAAggwAAAQZAAAIMgAAEGQAACDIAABA0AeedwWetlckJgAAAABJRU5ErkJggg==";

// Runs on every push/PR, matching the root ci.yml's / mobile.yml's own
// triggers. Two independent jobs: a cross-platform desktop build (adapted
// from Tauri's own official GitHub Actions guide — normally a
// release-creation workflow using tauri-apps/tauri-action@v1, converted
// here into a plain build+upload-artifact job so it runs safely on every
// push/PR instead of only on a release branch), and an Android build
// (adapted from tauri-apps/tauri's own test-android.yml, the workflow
// that actually exercises this exact Android template in Tauri's own CI —
// fetched and verified against the live file rather than assumed, since
// there's no dedicated "Android CI" page in Tauri's docs the way there is
// for desktop).
//
// Same "don't require android/ to be committed" tolerance as
// mobile.yml's Capacitor workflow: `tauri android init` generates
// src-tauri/gen/android fresh if it isn't already there, so a brand new
// scaffold builds in CI on its first push with no local setup first.
export function renderTauriWorkflow(): string {
  return `name: Tauri build

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

jobs:
  desktop:
    strategy:
      fail-fast: false
      matrix:
        include:
          - platform: macos-latest
            target: aarch64-apple-darwin
            name: macos-arm64
          - platform: macos-latest
            target: x86_64-apple-darwin
            name: macos-x64
          - platform: ubuntu-22.04
            target: ""
            name: linux-x64
          - platform: windows-latest
            target: ""
            name: windows-x64

    runs-on: \${{ matrix.platform }}
    steps:
      - uses: actions/checkout@v4

      - name: Install Linux system dependencies
        if: matrix.platform == 'ubuntu-22.04'
        run: |
          sudo apt-get update
          sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install Rust stable
        uses: dtolnay/rust-toolchain@stable
        with:
          targets: \${{ matrix.target }}

      - uses: Swatinem/rust-cache@v2
        with:
          workspaces: "./src-tauri -> target"

      - name: Install dependencies
        run: bun install

      - name: Build
        run: bun run tauri build \${{ matrix.target && format('--target {0}', matrix.target) || '' }}

      - uses: actions/upload-artifact@v4
        with:
          name: tauri-\${{ matrix.name }}
          path: |
            src-tauri/target/release/bundle/**
            src-tauri/target/*/release/bundle/**
          if-no-files-found: error

  android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install dependencies
        run: bun install

      - name: Install Rust stable
        uses: dtolnay/rust-toolchain@stable
        with:
          targets: aarch64-linux-android,armv7-linux-androideabi,i686-linux-android,x86_64-linux-android

      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "25"
          cache: gradle

      - name: Setup Android NDK
        uses: nttld/setup-ndk@v1
        id: setup-ndk
        with:
          ndk-version: r29
          local-cache: true

      # Workaround for https://github.com/nttld/setup-ndk/issues/518
      # (still open) — local-cache leaves the NDK's prebuilt toolchain
      # symlinks pointing at paths that don't survive the cache, which
      # breaks Rust's linker invocation. Same fix used in tauri-apps/
      # tauri's own test-android.yml, which builds this exact template.
      - name: Restore NDK toolchain symlinks
        run: |
          directory="\${{ steps.setup-ndk.outputs.ndk-path }}/toolchains/llvm/prebuilt/linux-x86_64/bin"
          find "$directory" -type l | while read -r link; do
            current_target=$(readlink "$link")
            new_target="$directory/$(basename "$current_target")"
            ln -sf "$new_target" "$link"
          done

      - uses: Swatinem/rust-cache@v2
        with:
          workspaces: "./src-tauri -> target"

      # gen/android is only committed once someone has customized the
      # native project — a fresh scaffold doesn't have it yet, so generate
      # it fresh here. \`tauri android init\` also installs any missing
      # rustup Android targets itself, so the explicit ones above are
      # (harmless) belt-and-suspenders.
      - name: Init Android project (only if not already committed)
        run: test -d src-tauri/gen/android || bun run tauri android init --ci
        env:
          NDK_HOME: \${{ steps.setup-ndk.outputs.ndk-path }}

      - name: Build debug APK
        run: bun run tauri android build --apk --debug --ci
        env:
          NDK_HOME: \${{ steps.setup-ndk.outputs.ndk-path }}

      - uses: actions/upload-artifact@v4
        with:
          name: android-debug
          path: src-tauri/gen/android/app/build/outputs/apk/**/*.apk
          if-no-files-found: error
`;
}
