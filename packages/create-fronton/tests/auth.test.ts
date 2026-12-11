import { afterEach, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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

describe("cookie auth scaffolding", () => {
  it("generates typed auth helpers and typechecks without a backend checkout", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "create-fronton-auth-test-"));
    cleanupDirs.push(cwd);
    const { root, auth, routing } = await generateProject({ projectName: "app", auth: true }, cwd);

    expect(auth).toBe(true);
    expect(routing).toBe(true);
    const main = await readFile(join(root, "src/main.tsx"), "utf-8");
    expect(main).toContain("<AuthProvider>");
    expect(main).toContain("useRoutes(routes)");
    expect(main).not.toContain("RouterProvider");
    expect(await readFile(join(root, "src/lib/auth.tsx"), "utf-8")).toContain("export function useAuth()");
    expect(await readFile(join(root, "src/lib/auth.tsx"), "utf-8")).toContain('"/auth/login"');
    expect(await readFile(join(root, "src/components/shared/ProtectedRoute.tsx"), "utf-8")).toContain(
      'from "react-router"'
    );
    const apiClient = await readFile(join(root, "src/lib/api.ts"), "utf-8");
    expect(apiClient).toContain('credentials: init?.credentials ?? "include"');
    expect(apiClient).toContain("if (!res.ok)");
    expect(apiClient).toContain('typeof errorValue.message === "string"');
    expect(apiClient).toContain("await res.text()");
    const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf-8"));
    expect(packageJson.dependencies["@mednours/backon"]).toBeUndefined();
    expect(JSON.parse(await readFile(join(root, "vercel.json"), "utf-8")).rewrites).toContainEqual({
      source: "/api/:path*",
      destination: "https://your-backend.example.com/:path*",
    });

    const usagePath = join(root, "src", "auth-usage.tsx");
    const typesPath = join(root, "src", "auth-types.d.ts");
    const configPath = join(root, "tsconfig.auth-test.json");
    await writeFile(
      usagePath,
      `import { AuthProvider, useAuth } from "./lib/auth";
import { ProtectedRoute } from "./components/shared/ProtectedRoute";

function Account() {
  const { user, loading, login, register, logout } = useAuth();
  const email: unknown = user?.email;
  const isLoading: boolean = loading;
  void [email, isLoading, register, logout];
  return <ProtectedRoute><button onClick={() => login({ email: "a@example.com", password: "secret" })} /></ProtectedRoute>;
}

export function AuthUsage() {
  return <AuthProvider><Account /></AuthProvider>;
}
`
    );
    await writeFile(
      typesPath,
      `declare namespace JSX {
  interface Element {}
  interface ElementChildrenAttribute { children: {} }
  interface IntrinsicElements { [elementName: string]: Record<string, unknown> }
}
declare module "react" {
  export type ReactNode = unknown;
  export interface Context<T> {
    Provider: (props: { value: T; children?: ReactNode }) => JSX.Element;
  }
  export function createContext<T>(value: T): Context<T>;
  export function useContext<T>(context: Context<T>): T;
  export function useEffect(effect: () => void | (() => void), deps: readonly unknown[]): void;
  export function useState<T>(initial: T): [T, (next: T | ((previous: T) => T)) => void];
}
declare module "react/jsx-runtime" {
  export function jsx(type: unknown, props: unknown, key?: unknown): JSX.Element;
  export function jsxs(type: unknown, props: unknown, key?: unknown): JSX.Element;
  export const Fragment: unknown;
}
declare module "react-router" {
  export function Navigate(props: { to: string; state?: unknown; replace?: boolean }): JSX.Element;
  export function useLocation(): unknown;
}
declare module "@mednours/fronton/client" {
  export function resolveApiBaseUrl(): string | undefined;
}
interface ImportMetaEnv { readonly DEV: boolean; }
interface ImportMeta { readonly env: ImportMetaEnv; }
`
    );
    await writeFile(
      configPath,
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          strict: true,
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "bundler",
          jsx: "react-jsx",
          lib: ["ES2022", "DOM"],
          skipLibCheck: true,
          types: [],
        },
        files: [
          join(root, "src/lib/api.ts"),
          join(root, "src/lib/auth.tsx"),
          join(root, "src/components/shared/ProtectedRoute.tsx"),
          usagePath,
          typesPath,
        ],
      })
    );
    const result = spawnSync(process.execPath, ["x", "tsc", "--noEmit", "-p", configPath], {
      cwd: process.cwd(),
      encoding: "utf-8",
    });
    expect(result.status).toBe(0);
    expect(result.stderr + result.stdout).toBe("");
  });

  it("leaves auth files and routing absent by default", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "create-fronton-no-auth-test-"));
    cleanupDirs.push(cwd);
    const { root, filesWritten } = await generateProject({ projectName: "app" }, cwd);

    expect(filesWritten.length).toBe(13);
    expect(filesWritten).not.toContain(join(root, "src/lib/auth.tsx"));
    expect(filesWritten).not.toContain(join(root, "src/components/shared/ProtectedRoute.tsx"));
    expect(filesWritten).not.toContain(join(root, "src/routes.tsx"));
  });
});
