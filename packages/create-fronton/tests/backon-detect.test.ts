import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectBackonBackend } from "../src/backon-detect";

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length) {
    const dir = cleanupDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

async function makeWorkspace(): Promise<{ root: string; frontendDir: string }> {
  const root = await mkdtemp(join(tmpdir(), "create-fronton-detect-test-"));
  cleanupDirs.push(root);
  const frontendDir = join(root, "frontend");
  await mkdir(frontendDir, { recursive: true });
  return { root, frontendDir };
}

describe("detectBackonBackend", () => {
  it("finds a sibling backend/ that depends on @mednours/backon", async () => {
    const { root, frontendDir } = await makeWorkspace();
    const backendDir = join(root, "backend");
    await mkdir(backendDir, { recursive: true });
    await writeFile(
      join(backendDir, "package.json"),
      JSON.stringify({ name: "backend", dependencies: { "@mednours/backon": "^1.0.0" } })
    );
    await writeFile(join(backendDir, ".env.example"), "PORT=4100\nDATABASE_URL=\n");

    const result = await detectBackonBackend(frontendDir);
    expect(result).toEqual({ dir: backendDir, name: "backend", port: 4100 });
  });

  it("also checks server/ and api/ as sibling names", async () => {
    const { root, frontendDir } = await makeWorkspace();
    const serverDir = join(root, "server");
    await mkdir(serverDir, { recursive: true });
    await writeFile(
      join(serverDir, "package.json"),
      JSON.stringify({ name: "server", dependencies: { "@mednours/backon": "^1.0.0" } })
    );

    const result = await detectBackonBackend(frontendDir);
    expect(result?.name).toBe("server");
  });

  it("defaults to port 3000 when the backend has no PORT declared", async () => {
    const { root, frontendDir } = await makeWorkspace();
    const backendDir = join(root, "backend");
    await mkdir(backendDir, { recursive: true });
    await writeFile(
      join(backendDir, "package.json"),
      JSON.stringify({ name: "backend", dependencies: { "@mednours/backon": "^1.0.0" } })
    );

    const result = await detectBackonBackend(frontendDir);
    expect(result?.port).toBe(3000);
  });

  it("ignores a sibling backend/ that isn't actually a backon project", async () => {
    const { root, frontendDir } = await makeWorkspace();
    const backendDir = join(root, "backend");
    await mkdir(backendDir, { recursive: true });
    await writeFile(join(backendDir, "package.json"), JSON.stringify({ name: "backend", dependencies: { express: "^4.0.0" } }));

    const result = await detectBackonBackend(frontendDir);
    expect(result).toBeUndefined();
  });

  // A PORT line that doesn't parse falls through to the 3000 default, which
  // points the dev proxy at a port nothing is listening on and gives no hint
  // why every request 502s — so the shapes an ordinary hand-edited .env
  // actually uses all need to be read, not just the bare `PORT=3000` that
  // create-backon happens to generate.
  it.each([
    ['PORT="4321"'],
    ["PORT='4321'"],
    ["PORT = 4321"],
    ["  PORT=4321"],
    ["export PORT=4321"],
  ])("reads the port from %j", async (line) => {
    const { root, frontendDir } = await makeWorkspace();
    const backendDir = join(root, "backend");
    await mkdir(backendDir, { recursive: true });
    await writeFile(
      join(backendDir, "package.json"),
      JSON.stringify({ name: "backend", dependencies: { "@mednours/backon": "^1.0.0" } })
    );
    await writeFile(join(backendDir, ".env"), `${line}\n`);

    const result = await detectBackonBackend(frontendDir);
    expect(result?.port).toBe(4321);
  });

  it("skips a commented-out PORT and falls through to .env.example", async () => {
    const { root, frontendDir } = await makeWorkspace();
    const backendDir = join(root, "backend");
    await mkdir(backendDir, { recursive: true });
    await writeFile(
      join(backendDir, "package.json"),
      JSON.stringify({ name: "backend", dependencies: { "@mednours/backon": "^1.0.0" } })
    );
    await writeFile(join(backendDir, ".env"), "# PORT=1234\nALLOWED_ORIGINS=\n");
    await writeFile(join(backendDir, ".env.example"), "PORT=8080\n");

    const result = await detectBackonBackend(frontendDir);
    expect(result?.port).toBe(8080);
  });

  it("returns undefined when there's no sibling backend at all", async () => {
    const { frontendDir } = await makeWorkspace();
    const result = await detectBackonBackend(frontendDir);
    expect(result).toBeUndefined();
  });
});
