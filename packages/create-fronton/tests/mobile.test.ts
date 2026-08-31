import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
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
  const dir = await mkdtemp(join(tmpdir(), "create-fronton-mobile-test-"));
  cleanupDirs.push(dir);
  return dir;
}

describe("generateProject — mobile (Capacitor)", () => {
  it("adds nothing native-related when no native target is picked (the default)", async () => {
    const cwd = await makeTmpDir();
    const { root, filesWritten } = await generateProject({ projectName: "my-app" }, cwd);

    expect(filesWritten.length).toBe(11); // 10 base files + vercel.json, same as the non-mobile default
    expect(filesWritten).not.toContain(join(root, "capacitor.config.ts"));
    expect(filesWritten).not.toContain(join(root, ".github/workflows/mobile.yml"));

    const pkgJson = JSON.parse(await readFile(join(root, "package.json"), "utf-8"));
    expect(pkgJson.dependencies["@capacitor/core"]).toBeUndefined();
    expect(pkgJson.devDependencies["@capacitor/android"]).toBeUndefined();
    expect(pkgJson.scripts["cap:sync"]).toBeUndefined();

    const viteConfig = await readFile(join(root, "vite.config.ts"), "utf-8");
    expect(viteConfig).not.toContain('base: "./"');

    const indexCss = await readFile(join(root, "src/index.css"), "utf-8");
    expect(indexCss).not.toContain("safe-area-inset");

    const tsconfig = JSON.parse(await readFile(join(root, "tsconfig.json"), "utf-8"));
    expect(tsconfig.include).not.toContain("capacitor.config.ts");

    const gitignore = await readFile(join(root, ".gitignore"), "utf-8");
    expect(gitignore).not.toContain("android/");

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).not.toContain("Mobile (Capacitor)");
  });

  it("writes the full Capacitor/Android scaffold when nativeTarget is capacitor", async () => {
    const cwd = await makeTmpDir();
    const { root, filesWritten } = await generateProject({ projectName: "my-app", nativeTarget: "capacitor" }, cwd);

    expect(filesWritten.length).toBe(13); // 11 (base + vercel.json) + capacitor.config.ts + mobile.yml
    expect(filesWritten).toContain(join(root, "capacitor.config.ts"));
    expect(filesWritten).toContain(join(root, ".github/workflows/mobile.yml"));

    const capacitorConfig = await readFile(join(root, "capacitor.config.ts"), "utf-8");
    expect(capacitorConfig).toContain('appId: "com.example.myapp"');
    expect(capacitorConfig).toContain('appName: "My App"');
    expect(capacitorConfig).toContain('webDir: "dist"');

    const workflow = await readFile(join(root, ".github/workflows/mobile.yml"), "utf-8");
    expect(workflow).toContain("android-actions/setup-android@v4");
    expect(workflow).toContain("test -d android || bunx cap add android");
    expect(workflow).toContain("bunx cap sync android");
    expect(workflow).toContain("./gradlew assembleDebug");
    expect(workflow).toContain("actions/upload-artifact@v4");

    const pkgJson = JSON.parse(await readFile(join(root, "package.json"), "utf-8"));
    expect(pkgJson.dependencies["@capacitor/core"]).toBe("^8.5.0");
    expect(pkgJson.devDependencies["@capacitor/android"]).toBe("^8.5.0");
    expect(pkgJson.devDependencies["@capacitor/cli"]).toBe("^8.5.0");
    expect(pkgJson.scripts["cap:add:android"]).toBe("cap add android");
    expect(pkgJson.scripts["cap:sync"]).toBe("cap sync android");
    expect(pkgJson.scripts["cap:open:android"]).toBe("cap open android");

    const viteConfig = await readFile(join(root, "vite.config.ts"), "utf-8");
    expect(viteConfig).toContain('base: "./"');

    const indexCss = await readFile(join(root, "src/index.css"), "utf-8");
    expect(indexCss).toContain("@import \"tailwindcss\";");
    expect(indexCss).toContain("env(safe-area-inset-top)");
    expect(indexCss).toContain("env(safe-area-inset-bottom)");

    const tsconfig = JSON.parse(await readFile(join(root, "tsconfig.json"), "utf-8"));
    expect(tsconfig.include).toContain("capacitor.config.ts");

    const gitignore = await readFile(join(root, ".gitignore"), "utf-8");
    expect(gitignore).toContain("android/local.properties");
    expect(gitignore).toContain("android/app/build/");

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("## Mobile (Capacitor)");
    expect(readme).toContain("bun run cap:add:android");
    expect(readme).toContain("com.example.*");
    expect(readme).toContain("iOS isn't wired in yet");
  });

  it("derives a sanitized appId and a title-cased appName from odd project names", async () => {
    const cwd = await makeTmpDir();
    const { root } = await generateProject({ projectName: "2cool_pass-app", nativeTarget: "capacitor" }, cwd);

    const capacitorConfig = await readFile(join(root, "capacitor.config.ts"), "utf-8");
    // Leading digit stripped (not a legal Java/Kotlin package segment start), underscores/hyphens dropped.
    expect(capacitorConfig).toContain('appId: "com.example.coolpassapp"');
    expect(capacitorConfig).toContain('appName: "2cool Pass App"');
  });

  it("keeps the mobile deps out of the skeleton count for a non-vercel deploy target too", async () => {
    const cwd = await makeTmpDir();
    const { filesWritten } = await generateProject(
      { projectName: "my-app", deployTarget: "other", nativeTarget: "capacitor" },
      cwd
    );

    expect(filesWritten.length).toBe(12); // 10 base files (no vercel.json/.htaccess) + capacitor.config.ts + mobile.yml
  });
});
