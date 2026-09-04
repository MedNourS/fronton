import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
  const dir = await mkdtemp(join(tmpdir(), "create-fronton-test-"));
  cleanupDirs.push(dir);
  return dir;
}

describe("generateProject", () => {
  it("writes the full skeleton with no backend detected", async () => {
    const cwd = await makeTmpDir();
    const { root, filesWritten, backend } = await generateProject({ projectName: "my-app" }, cwd);

    expect(root).toBe(join(cwd, "my-app"));
    expect(backend).toBeUndefined();
    expect(filesWritten.length).toBe(13);

    const pkgJson = JSON.parse(await readFile(join(root, "package.json"), "utf-8"));
    expect(pkgJson.name).toBe("my-app");
    expect(pkgJson.dependencies["@mednours/fronton"]).toBeTruthy();
    expect(pkgJson.devDependencies["@tailwindcss/vite"]).toBeTruthy();
    expect(pkgJson.scripts.dev).toBe("vite");

    const viteConfig = await readFile(join(root, "vite.config.ts"), "utf-8");
    expect(viteConfig).toContain("obfuscateTailwind()");
    expect(viteConfig).toContain("frontonCompression()");
    expect(viteConfig).not.toContain("backonProxy");
    expect(viteConfig).not.toContain("server:");

    const app = await readFile(join(root, "src/App.tsx"), "utf-8");
    expect(app).not.toContain("resolveApiBaseUrl");

    const envExample = await readFile(join(root, ".env.example"), "utf-8");
    expect(envExample).toContain("No backon backend was detected");

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("No backon backend was detected");

    const indexHtml = await readFile(join(root, "index.html"), "utf-8");
    expect(indexHtml).toContain("<title>my-app</title>");
    expect(indexHtml).toContain('<meta name="description" content="my-app — built with fronton." />');
    expect(indexHtml).toContain('<meta property="og:title" content="my-app" />');
    expect(indexHtml).toContain('<meta property="og:image" content="/og-image.png" />');
    expect(indexHtml).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it("uses a given site description for the meta tags, and escapes it", async () => {
    const cwd = await makeTmpDir();
    const { root } = await generateProject(
      { projectName: "my-app", siteDescription: 'A "modern" site & more' },
      cwd
    );

    const indexHtml = await readFile(join(root, "index.html"), "utf-8");
    expect(indexHtml).toContain(
      '<meta name="description" content="A &quot;modern&quot; site &amp; more" />'
    );
    expect(indexHtml).toContain(
      '<meta property="og:description" content="A &quot;modern&quot; site &amp; more" />'
    );
    expect(indexHtml).not.toContain("built with fronton");
  });

  it("falls back to the default description when siteDescription is blank", async () => {
    const cwd = await makeTmpDir();
    const { root } = await generateProject({ projectName: "my-app", siteDescription: "   " }, cwd);

    const indexHtml = await readFile(join(root, "index.html"), "utf-8");
    expect(indexHtml).toContain('content="my-app — built with fronton."');
  });

  it("wires the dev-server proxy and backend-aware App.tsx when a sibling backon backend is found", async () => {
    const cwd = await makeTmpDir();
    const backendDir = join(cwd, "backend");
    await mkdir(backendDir, { recursive: true });
    await writeFile(
      join(backendDir, "package.json"),
      JSON.stringify({ name: "backend", dependencies: { "@mednours/backon": "^1.0.0" } })
    );
    await writeFile(join(backendDir, ".env.example"), "PORT=4200\n");

    const frontendCwd = cwd; // "frontend" gets created as a sibling of "backend" under cwd
    const { root, backend } = await generateProject({ projectName: "frontend" }, frontendCwd);

    expect(backend).toEqual({ dir: backendDir, name: "backend", port: 4200 });

    const viteConfig = await readFile(join(root, "vite.config.ts"), "utf-8");
    expect(viteConfig).toContain('import { frontonCompression, obfuscateTailwind, backonProxy } from "@mednours/fronton";');
    expect(viteConfig).toContain('proxy: backonProxy("http://localhost:4200")');

    const app = await readFile(join(root, "src/App.tsx"), "utf-8");
    expect(app).toContain("resolveApiBaseUrl");
    expect(app).toContain("../backend");
    // Locks in the real fix: a resolved fetch() isn't proof the backend
    // answered — Vite's dev-server proxy resolves with its own synthetic
    // 502 (not a network-level rejection) when the target is unreachable,
    // confirmed against a real Vite dev server pointed at both a live and
    // a killed backend (curl showed a real 404 passing through untouched,
    // and a genuine ECONNREFUSED coming back as 502). Only that status
    // means "down" — a real 404 from the backend still counts as "up".
    expect(app).toContain('res.status === 502 ? "down" : "up"');
    expect(app).not.toContain('.then(() => setStatus("up"))');

    const envExample = await readFile(join(root, ".env.example"), "utf-8");
    expect(envExample).toContain("../backend");

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("backonProxy()");
  });

  it('scaffolds into the current directory when projectName is "."', async () => {
    const cwd = await makeTmpDir();
    const { root } = await generateProject({ projectName: "." }, cwd);
    expect(root).toBe(cwd);

    const pkgJson = JSON.parse(await readFile(join(root, "package.json"), "utf-8"));
    expect(pkgJson.name).toBe(cwd.split("/").pop());
  });

  it('allows scaffolding into "." when it only has ignorable entries', async () => {
    const cwd = await makeTmpDir();
    await mkdir(join(cwd, ".git"));
    await writeFile(join(cwd, "README.md"), "# placeholder\n");

    const { root } = await generateProject({ projectName: "." }, cwd);
    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("Generated by `create-fronton`");
  });

  it("refuses to scaffold into a non-empty directory with real files in it", async () => {
    const cwd = await makeTmpDir();
    await writeFile(join(cwd, "existing.txt"), "don't clobber me");

    await expect(generateProject({ projectName: "." }, cwd)).rejects.toThrow(/already has files/);
  });

  it("defaults to Vercel when deployTarget is omitted — vercel.json, no .htaccess", async () => {
    const cwd = await makeTmpDir();
    const { root, filesWritten } = await generateProject({ projectName: "my-app" }, cwd);

    expect(filesWritten.length).toBe(13);
    expect(filesWritten).toContain(join(root, "vercel.json"));
    expect(filesWritten).not.toContain(join(root, "public/.htaccess"));

    const gitignore = await readFile(join(root, ".gitignore"), "utf-8");
    expect(gitignore).toContain(".vercel");

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("vercel.json");
    expect(readme).toContain("vercel.com/new");
  });

  it("writes public/.htaccess instead of vercel.json for Hostinger", async () => {
    const cwd = await makeTmpDir();
    const { root, filesWritten } = await generateProject({ projectName: "my-app", deployTarget: "hostinger" }, cwd);

    expect(filesWritten.length).toBe(13);
    expect(filesWritten).toContain(join(root, "public/.htaccess"));
    expect(filesWritten).not.toContain(join(root, "vercel.json"));

    const htaccess = await readFile(join(root, "public/.htaccess"), "utf-8");
    expect(htaccess).toContain("RewriteEngine On");
    expect(htaccess).toContain("index.html");

    const gitignore = await readFile(join(root, ".gitignore"), "utf-8");
    expect(gitignore).not.toContain(".vercel");

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("Hostinger");
    expect(readme).toContain("public_html");
  });

  it("skips both vercel.json and .htaccess when deployTarget is other", async () => {
    const cwd = await makeTmpDir();
    const { root, filesWritten } = await generateProject({ projectName: "my-app", deployTarget: "other" }, cwd);

    expect(filesWritten.length).toBe(12);
    expect(filesWritten).not.toContain(join(root, "vercel.json"));
    expect(filesWritten).not.toContain(join(root, "public/.htaccess"));

    const readme = await readFile(join(root, "README.md"), "utf-8");
    expect(readme).toContain("No specific host was picked");
  });
});
