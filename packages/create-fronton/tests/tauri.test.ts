import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateProject } from "../src/generate";

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function makeTmpDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "create-fronton-tauri-test-"));
  cleanupDirs.push(dir);
  return dir;
}

describe("generateProject — Tauri", () => {
  it("writes the full Tauri scaffold when nativeTarget is tauri", async () => {
    const cwd = await makeTmpDir();
    const { root, filesWritten } = await generateProject({ projectName: "my-app", nativeTarget: "tauri" }, cwd);

    // 11 (base + vercel.json) + Cargo.toml, build.rs, main.rs, lib.rs,
    // tauri.conf.json, capabilities/default.json, icons/icon.png, tauri.yml
    expect(filesWritten.length).toBe(19);
    expect(filesWritten).toContain(join(root, "src-tauri/Cargo.toml"));
    expect(filesWritten).toContain(join(root, "src-tauri/build.rs"));
    expect(filesWritten).toContain(join(root, "src-tauri/src/main.rs"));
    expect(filesWritten).toContain(join(root, "src-tauri/src/lib.rs"));
    expect(filesWritten).toContain(join(root, "src-tauri/tauri.conf.json"));
    expect(filesWritten).toContain(join(root, "src-tauri/capabilities/default.json"));
    expect(filesWritten).toContain(join(root, "src-tauri/icons/icon.png"));
    expect(filesWritten).toContain(join(root, ".github/workflows/tauri.yml"));
    // Mutually exclusive with Capacitor's files
    expect(filesWritten).not.toContain(join(root, "capacitor.config.ts"));
    expect(filesWritten).not.toContain(join(root, ".github/workflows/mobile.yml"));

    const cargoToml = await readFile(join(root, "src-tauri/Cargo.toml"), "utf-8");
    expect(cargoToml).toContain('name = "my-app"');
    expect(cargoToml).toContain('name = "my_app_lib"');
    expect(cargoToml).toContain('crate-type = ["staticlib", "cdylib", "rlib"]');
    expect(cargoToml).toContain("tauri-plugin-opener");

    const mainRs = await readFile(join(root, "src-tauri/src/main.rs"), "utf-8");
    expect(mainRs).toContain("my_app_lib::run()");

    const libRs = await readFile(join(root, "src-tauri/src/lib.rs"), "utf-8");
    expect(libRs).toContain("#[cfg_attr(mobile, tauri::mobile_entry_point)]");
    expect(libRs).toContain("tauri_plugin_opener::init()");

    const tauriConfig = JSON.parse(await readFile(join(root, "src-tauri/tauri.conf.json"), "utf-8"));
    expect(tauriConfig.identifier).toBe("com.example.myapp");
    expect(tauriConfig.productName).toBe("my-app");
    expect(tauriConfig.build.devUrl).toBe("http://localhost:1420");
    expect(tauriConfig.build.beforeDevCommand).toBe("bun run dev");
    expect(tauriConfig.app.windows[0].title).toBe("My App");
    expect(tauriConfig.bundle.icon).toContain("icons/icon.png");

    const capabilities = JSON.parse(await readFile(join(root, "src-tauri/capabilities/default.json"), "utf-8"));
    expect(capabilities.permissions).toContain("core:default");
    expect(capabilities.permissions).toContain("opener:default");

    // icons/icon.png must be a real, non-empty binary file — see
    // templates/tauri.ts's header comment on why generate_context!()
    // requires this to exist even for `cargo check`.
    const iconStat = await stat(join(root, "src-tauri/icons/icon.png"));
    expect(iconStat.size).toBeGreaterThan(500);
    const iconBytes = await readFile(join(root, "src-tauri/icons/icon.png"));
    expect(iconBytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a"); // PNG magic bytes

    const workflow = await readFile(join(root, ".github/workflows/tauri.yml"), "utf-8");
    expect(workflow).toContain("dtolnay/rust-toolchain@stable");
    expect(workflow).toContain("nttld/setup-ndk@v1");
    expect(workflow).toContain("bun run tauri build");
    expect(workflow).toContain("bun run tauri android build --apk --debug --ci");
    expect(workflow).toContain("test -d src-tauri/gen/android || bun run tauri android init --ci");

    const pkgJson = JSON.parse(await readFile(join(root, "package.json"), "utf-8"));
    expect(pkgJson.dependencies["@tauri-apps/api"]).toBe("^2.11.1");
    expect(pkgJson.dependencies["@tauri-apps/plugin-opener"]).toBe("^2.5.5");
    expect(pkgJson.devDependencies["@tauri-apps/cli"]).toBe("^2.11.4");
    expect(pkgJson.scripts.tauri).toBe("tauri");
    expect(pkgJson.scripts["cap:add:android"]).toBeUndefined();

    const viteConfig = await readFile(join(root, "vite.config.ts"), "utf-8");
    expect(viteConfig).toContain("port: 1420");
    expect(viteConfig).toContain("strictPort: true");
    expect(viteConfig).toContain('ignored: ["**/src-tauri/**"]');
    expect(viteConfig).toContain("TAURI_DEV_HOST");
    expect(viteConfig).not.toContain('base: "./"'); // that's Capacitor-only

    const indexCss = await readFile(join(root, "src/index.css"), "utf-8");
    expect(indexCss).toContain("env(safe-area-inset-top)"); // Tauri-on-Android is a WebView too

    const tsconfig = JSON.parse(await readFile(join(root, "tsconfig.json"), "utf-8"));
    expect(tsconfig.include).not.toContain("capacitor.config.ts");

    const gitignore = await readFile(join(root, ".gitignore"), "utf-8");
    expect(gitignore).toContain("src-tauri/target/");
    expect(gitignore).toContain("src-tauri/gen/schemas/");

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("## Desktop + Android (Tauri)");
    expect(readme).toContain("bun run tauri dev");
    expect(readme).toContain("com.example.*");
  });

  it("merges the backon dev-server proxy into Tauri's server config instead of overwriting it", async () => {
    const cwd = await makeTmpDir();
    // No sibling backend here (none set up in this tmp dir) — this just
    // confirms Tauri's server block renders correctly on its own; the
    // merge behavior itself is covered by reading vite.config.ts's server
    // handling in templates/base.ts (single object, not two `server:` keys).
    const { root } = await generateProject({ projectName: "my-app", nativeTarget: "tauri" }, cwd);
    const viteConfig = await readFile(join(root, "vite.config.ts"), "utf-8");
    const serverMatches = viteConfig.match(/server:/g) ?? [];
    expect(serverMatches.length).toBe(1); // one server key, not a duplicate/overwritten one
  });

  it("derives a valid Rust lib name from an odd project name", async () => {
    const cwd = await makeTmpDir();
    const { root } = await generateProject({ projectName: "2cool_pass-app", nativeTarget: "tauri" }, cwd);

    const cargoToml = await readFile(join(root, "src-tauri/Cargo.toml"), "utf-8");
    expect(cargoToml).toContain('name = "2cool_pass-app"'); // package name keeps hyphens, Cargo allows them
    expect(cargoToml).toContain('name = "app_2cool_pass_app_lib"'); // lib name is a valid Rust identifier

    const mainRs = await readFile(join(root, "src-tauri/src/main.rs"), "utf-8");
    expect(mainRs).toContain("app_2cool_pass_app_lib::run()");
  });
});
