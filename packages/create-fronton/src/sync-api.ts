import { spawnSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { detectBackonBackend, type BackonBackend } from "./backon-detect";

/**
 * Pulls the typed API client backon generates into the frontend.
 *
 * backon already writes one: `bun run generate-client` reads its own
 * src/endpoints/ and emits client/api.ts, one function per mounted method.
 * That file is exactly what a frontend wants — and it's stranded, because
 * it lands inside the backend project (gitignored there, since it's a build
 * artifact) with no way to reach the frontend but copy-paste, which
 * reintroduces the drift the generator existed to prevent.
 *
 * Copying it verbatim doesn't work either. Three things in it are shaped
 * for Node, and each fails differently in a Vite browser bundle — see
 * rewriteForFrontend() for what they are and why.
 */

const BASE_URL_LINE = /^const BASE_URL = .*$/m;
const ZOD_TYPE_IMPORT = /^import type \{ z \} from "zod";\n/m;
const SCHEMA_IMPORT = /^import type \{ ([^}]+) \} from "\.\.\/src\/endpoints\/([^/]+)\/\2\.controller";\n/gm;

type SchemaType = string;

class SchemaTypeParser {
  private index = 0;

  constructor(
    private readonly source: string,
    private readonly resolveSchema: (name: string) => SchemaType
  ) {}

  parse(): SchemaType {
    const type = this.parseSchema();
    this.skipWhitespace();
    if (this.index !== this.source.length) {
      throw new Error(`Unsupported response schema near "${this.source.slice(this.index, this.index + 40)}".`);
    }
    return type;
  }

  private parseSchema(): SchemaType {
    let type = this.parseBase();
    while (true) {
      this.skipWhitespace();
      if (this.source[this.index] !== ".") return type;
      this.index++;
      const method = this.readIdentifier();
      if (method === "optional") {
        this.skipCall();
        type += " | undefined";
      } else if (method === "nullish") {
        this.skipCall();
        type += " | null | undefined";
      } else if (method === "nullable") {
        this.skipCall();
        type += " | null";
      } else if (method === "default") this.skipCall();
      else if (
        method === "min" ||
        method === "max" ||
        method === "length" ||
        method === "positive" ||
        method === "negative" ||
        method === "nonnegative" ||
        method === "nonpositive" ||
        method === "multipleOf" ||
        method === "int" ||
        method === "finite" ||
        method === "nonempty" ||
        method === "trim" ||
        method === "toLowerCase" ||
        method === "toUpperCase" ||
        method === "startsWith" ||
        method === "endsWith" ||
        method === "includes" ||
        method === "email" ||
        method === "url" ||
        method === "uuid" ||
        method === "datetime" ||
        method === "regex" ||
        method === "strict" ||
        method === "describe" ||
        method === "meta" ||
        method === "refine" ||
        method === "superRefine"
      ) {
        this.skipCall();
      } else if (method === "catch") {
        this.skipCall();
      } else if (method === "array") {
        this.expect("(");
        this.expect(")");
        type = `(${type})[]`;
      } else if (method === "pipe") {
        this.expect("(");
        type = this.parseSchema();
        this.expect(")");
      } else {
        throw new Error(`Unsupported response schema modifier ".${method}()".`);
      }
    }
  }

  private parseBase(): SchemaType {
    this.skipWhitespace();
    const namespace = this.readIdentifier();
    if (namespace !== "z") return this.resolveSchema(namespace);
    this.expect(".");
    const name = this.readIdentifier();
    if (name === "object") return this.parseObject();
    if (name === "array") return this.parseArray();
    if (name === "enum") return this.parseEnum();
    if (name === "union") return this.parseUnion();
    if (name === "preprocess") return this.parsePreprocess();
    if (name === "coerce") {
      this.expect(".");
      const coerced = this.readIdentifier();
      if (coerced === "date") {
        this.expect("(");
        this.expect(")");
        return "Date";
      }
      if (coerced === "number") {
        this.expect("(");
        this.expect(")");
        return "number";
      }
      throw new Error(`Unsupported coerced schema "z.coerce.${coerced}".`);
    }
    if (name === "iso") {
      this.expect(".");
      const iso = this.readIdentifier();
      if (iso !== "date" && iso !== "datetime") throw new Error(`Unsupported schema "z.iso.${iso}".`);
      this.expect("(");
      this.expect(")");
      return "string";
    }
    this.expect("(");
    this.expect(")");
    if (name === "string" || name === "uuid" || name === "email" || name === "url") return "string";
    if (name === "int" || name === "number") return "number";
    if (name === "boolean" || name === "stringbool") return "boolean";
    if (name === "date") return "Date";
    if (name === "null") return "null";
    if (name === "unknown" || name === "any") return "unknown";
    throw new Error(`Unsupported response schema "z.${name}()".`);
  }

  private parseObject(): SchemaType {
    this.expect("(");
    this.expect("{");
    const fields: string[] = [];
    while (!this.consume("}")) {
      this.skipWhitespace();
      if (this.consume(",")) continue;
      const key = this.readPropertyName();
      this.expect(":");
      const type = this.parseSchema();
      const optional = type.endsWith(" | undefined");
      fields.push(`${JSON.stringify(key)}${optional ? "?" : ""}: ${optional ? type.slice(0, -" | undefined".length) : type};`);
      this.skipWhitespace();
      this.consume(",");
    }
    this.expect(")");
    return `{ ${fields.join(" ")} }`;
  }

  private parseArray(): SchemaType {
    this.expect("(");
    const item = this.parseSchema();
    this.expect(")");
    return `(${item})[]`;
  }

  private parseEnum(): SchemaType {
    this.expect("(");
    this.expect("[");
    const values: string[] = [];
    while (!this.consume("]")) {
      this.skipWhitespace();
      if (this.consume(",")) continue;
      values.push(this.readLiteral());
      this.skipWhitespace();
      this.consume(",");
    }
    this.expect(")");
    return values.length ? values.join(" | ") : "never";
  }

  private parseUnion(): SchemaType {
    this.expect("(");
    this.expect("[");
    const variants: string[] = [];
    while (!this.consume("]")) {
      this.skipWhitespace();
      if (this.consume(",")) continue;
      variants.push(this.parseSchema());
      this.skipWhitespace();
      this.consume(",");
    }
    this.expect(")");
    return variants.join(" | ");
  }

  private parsePreprocess(): SchemaType {
    this.expect("(");
    let depth = 0;
    while (this.index < this.source.length) {
      const char = this.source[this.index++]!;
      if (char === "(" || char === "{" || char === "[") depth++;
      else if (char === ")" || char === "}" || char === "]") depth--;
      else if (char === "," && depth === 0) break;
    }
    const type = this.parseSchema();
    this.expect(")");
    return type;
  }

  private skipCall(): void {
    this.expect("(");
    let depth = 1;
    let quote: string | undefined;
    while (depth > 0 && this.index < this.source.length) {
      const char = this.source[this.index++]!;
      if (quote) {
        if (char === "\\") this.index++;
        else if (char === quote) quote = undefined;
      } else if (char === '"' || char === "'" || char === "`") quote = char;
      else if (char === "(") depth++;
      else if (char === ")") depth--;
    }
    if (depth !== 0) throw new Error("Unterminated schema modifier call.");
  }

  private readPropertyName(): string {
    this.skipWhitespace();
    const char = this.source[this.index];
    if (char === '"' || char === "'") return this.readString();
    return this.readIdentifier();
  }

  private readLiteral(): string {
    this.skipWhitespace();
    if (this.source[this.index] === '"' || this.source[this.index] === "'") return JSON.stringify(this.readString());
    const match = this.source.slice(this.index).match(/^(?:-?\d+(?:\.\d+)?|true|false|null)\b/);
    if (!match) throw new Error(`Unsupported enum value near "${this.source.slice(this.index, this.index + 24)}".`);
    this.index += match[0].length;
    return match[0];
  }

  private readString(): string {
    const quote = this.source[this.index++]!;
    let value = "";
    while (this.index < this.source.length) {
      const char = this.source[this.index++]!;
      if (char === quote) return value;
      if (char === "\\") {
        const escaped = this.source[this.index++]!;
        value += escaped === "n" ? "\n" : escaped === "r" ? "\r" : escaped === "t" ? "\t" : escaped;
      } else value += char;
    }
    throw new Error("Unterminated string in generated response schema.");
  }

  private readIdentifier(): string {
    this.skipWhitespace();
    const match = this.source.slice(this.index).match(/^[A-Za-z_$][\w$]*/);
    if (!match) throw new Error(`Expected an identifier near "${this.source.slice(this.index, this.index + 24)}".`);
    this.index += match[0].length;
    return match[0];
  }

  private expect(token: string): void {
    this.skipWhitespace();
    if (!this.source.startsWith(token, this.index)) {
      throw new Error(`Expected "${token}" near "${this.source.slice(this.index, this.index + 24)}".`);
    }
    this.index += token.length;
  }

  private consume(token: string): boolean {
    this.skipWhitespace();
    if (!this.source.startsWith(token, this.index)) return false;
    this.index += token.length;
    return true;
  }

  private skipWhitespace(): void {
    while (/\s/.test(this.source[this.index] ?? "") && this.index < this.source.length) this.index++;
  }
}

function schemaDeclaration(controllerSource: string, schemaName: string): string | undefined {
  const escapedName = schemaName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const marker = new RegExp(`\\b(?:export\\s+)?const\\s+${escapedName}\\s*=`);
  const match = marker.exec(controllerSource);
  if (!match) return undefined;
  let index = match.index + match[0].length;
  let depth = 0;
  let quote: string | undefined;
  for (; index < controllerSource.length; index++) {
    const char = controllerSource[index]!;
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "(" || char === "{" || char === "[") depth++;
    else if (char === ")" || char === "}" || char === "]") depth--;
    else if (char === ";" && depth === 0) return controllerSource.slice(match.index + match[0].length, index).trim();
  }
  return undefined;
}

function schemaType(
  controllerSource: string,
  schemaName: string,
  references: string[] = []
): SchemaType {
  if (references.includes(schemaName)) {
    throw new Error(`Circular schema reference: ${[...references, schemaName].join(" -> ")}.`);
  }
  const declaration = schemaDeclaration(controllerSource, schemaName);
  if (!declaration) throw new Error(`Could not find generated schema "${schemaName}" in the controller.`);

  const nextReferences = [...references, schemaName];
  return new SchemaTypeParser(declaration, (referencedName) =>
    schemaType(controllerSource, referencedName, nextReferences)
  ).parse();
}

function responseTypesFor(source: string, controllerSources: Record<string, string>): { code: string; notes: string[] } {
  const imports = Array.from(source.matchAll(SCHEMA_IMPORT));
  if (imports.length === 0) return { code: source, notes: [] };
  const notes: string[] = [];
  const types = new Map<string, string>();
  for (const match of imports) {
    const route = match[2]!;
    const controllerSource = controllerSources[route];
    if (!controllerSource) {
      throw new Error(`Could not read ../${route}/${route}.controller.ts to inline its generated client types.`);
    }
    for (const specifier of match[1]!.split(",").map((part) => part.trim())) {
      const [schemaName, alias] = specifier.split(/\s+as\s+/);
      if (!schemaName) continue;
      const localName = alias ?? schemaName;
      try {
        const type = schemaType(controllerSource, schemaName);
        const existing = types.get(localName);
        if (existing !== undefined && existing !== type) {
          throw new Error(`Multiple imported schemas named "${localName}" have different types.`);
        }
        types.set(localName, type);
      } catch (error) {
        throw new Error(
          `Could not convert generated schema "${schemaName}" from ../${route}/${route}.controller.ts: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
  }

  let code = source.replace(SCHEMA_IMPORT, "");
  for (const [name, type] of types) {
    code = code.replace(new RegExp(`z\\.infer<typeof\\s+${name}\\s*>`, "g"), name);
  }
  const declarations = Array.from(types, ([name, type]) => `export type ${name} = ${type};`).join("\n");
  const insertionPoint = code.indexOf("\n\n");
  code = insertionPoint >= 0
    ? `${code.slice(0, insertionPoint)}\n${declarations}\n${code.slice(insertionPoint)}`
    : `${declarations}\n${code}`;
  return { code, notes };
}

export interface SyncResult {
  backend: BackonBackend;
  /** Where the frontend client was written, absolute. */
  outputPath: string;
  /** Whether `bun run generate-client` was re-run in the backend first. */
  regenerated: boolean;
  /** Endpoint object names found in the client (e.g. ["usersApi"]). */
  exports: string[];
  /** Anything the caller should tell the user about — never fatal. */
  notes: string[];
}

export function rewriteForFrontend(
  source: string,
  controllerSources: Record<string, string> = {}
): { code: string; notes: string[] } {
  const notes: string[] = [];
  const typed = responseTypesFor(source, controllerSources);
  notes.push(...typed.notes);
  let code = typed.code;

  // 1. BASE_URL. backon's generated line reads process.env.API_BASE_URL,
  //    which is correct under Node but inert in a Vite bundle — `process`
  //    doesn't exist there, and the guard makes it fall through to "" in
  //    silence rather than throwing. That silence is the problem: "" is a
  //    *plausible* value, so a split-origin deploy just quietly calls its
  //    own origin and 404s.
  //
  //    The replacement covers all three deployments a fronton project
  //    actually has. VITE_API_BASE_URL set wins (frontend and backend on
  //    different origins). Otherwise, in dev, "/api" — because the paths
  //    below are backend-real ("/users"), and it's the dev proxy that owns
  //    the /api prefix and strips it again before forwarding. Without this
  //    the request never matches the proxy at all: Vite serves index.html
  //    for it as an SPA fallback, and res.json() dies on "<!doctype html>"
  //    rather than telling you the route was wrong. Otherwise "" — a
  //    same-origin production deploy, where the paths are already right.
  if (!BASE_URL_LINE.test(code)) {
    notes.push(
      "Couldn't find backon's `const BASE_URL = ...` line to rewrite, so it was left as-is. If it still reads process.env, requests will go to the wrong origin — set it by hand to `resolveApiBaseUrl() || (import.meta.env.DEV ? \"/api\" : \"\")`."
    );
  } else {
    code = code.replace(
      BASE_URL_LINE,
      `const BASE_URL = resolveApiBaseUrl() || (import.meta.env.DEV ? "/api" : "");`
    );
  }

  // 2. The zod type import. backon emits it whether or not the client
  //    actually references `z`, and an unused one still has to resolve —
  //    so on a frontend without zod installed (the default scaffold), it's
  //    a hard `bun run typecheck` failure on a file the user didn't write.
  //    Drop it when nothing uses it; keep it, and say so, when something
  //    does. Backon's generated controller schema imports are converted
  //    above into standalone TypeScript aliases, so no backend or zod import
  //    survives into the deployed frontend.
  if (ZOD_TYPE_IMPORT.test(code)) {
    const withoutImport = code.replace(ZOD_TYPE_IMPORT, "");
    if (/\bz\s*[.<]/.test(withoutImport)) {
      notes.push("This client references zod types — run `bun add zod` in the frontend or typecheck will fail.");
    } else {
      code = withoutImport;
    }
  }

  // 3. The fronton import, added after backon's own header comment so the
  //    file still opens with an explanation of what it is.
  const header = `// Synced from the backon backend by \`bunx create-fronton sync-api\` — do not edit.
// Re-run that after changing routes in the backend. Committed rather than
// gitignored on purpose: a deploy builds this project on its own, with no
// backend checkout next to it to regenerate from.

import { resolveApiBaseUrl } from "@mednours/fronton/client";
export { request as apiRequest };
`;
  // Drop backon's own "Auto-generated by bun run generate-client" banner —
  // it names a command that doesn't exist in this project and a source
  // directory that isn't here, which is worse than no banner.
  code = code.replace(/^\/\/[^\n]*\n(?:\/\/[^\n]*\n)*\n?/, "");

  return { code: header + "\n" + code.trimStart(), notes };
}

/** Endpoint objects the client exports, so the CLI can say what came across. */
export function clientExports(code: string): string[] {
  return Array.from(code.matchAll(/^export const (\w+) = \{/gm)).map((m) => m[1] as string);
}

async function controllerSourcesFor(client: string, backendDir: string): Promise<Record<string, string>> {
  const routes = new Set(Array.from(client.matchAll(SCHEMA_IMPORT), (match) => match[2]!));
  const entries = await Promise.all(
    Array.from(routes, async (route) => {
      for (const extension of ["ts", "js"]) {
        const path = join(backendDir, "src", "endpoints", route, `${route}.controller.${extension}`);
        try {
          return [route, await readFile(path, "utf-8")] as const;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
      throw new Error(
        `Could not find ../${route}/${route}.controller.ts, which the generated client imports for its types.`
      );
    })
  );
  return Object.fromEntries(entries);
}

export async function syncApiClient(cwd: string = process.cwd()): Promise<SyncResult> {
  // The same detection the scaffolder uses. It resolves siblings of the
  // path it's given, and sync-api runs from inside an existing project, so
  // the project directory itself is the right argument here.
  const backend = await detectBackonBackend(cwd);
  if (!backend) {
    throw new Error(
      "No backon backend found next to this project. `sync-api` looks for a sibling backend/, server/, or api/ folder whose package.json depends on @mednours/backon."
    );
  }

  const notes: string[] = [];

  // Regenerate first so a route added in the backend two minutes ago is
  // actually in what gets synced — forgetting that step is precisely the
  // drift this command exists to remove. Best-effort: a backend with no
  // dependencies installed yet shouldn't turn this into a hard failure when
  // a perfectly good client/api.ts is already sitting there.
  let regenerated = false;
  const gen = spawnSync("bun", ["run", "generate-client"], { cwd: backend.dir, encoding: "utf-8" });
  if (gen.status === 0) {
    regenerated = true;
  } else {
    notes.push(
      `Couldn't re-run \`bun run generate-client\` in ../${backend.name} (${(gen.stderr || gen.error?.message || "").trim().split("\n")[0] || "unknown error"}). Syncing the client that's already there — re-run it yourself if the backend's routes changed.`
    );
  }

  const sourcePath = join(backend.dir, "client", "api.ts");
  let source: string;
  try {
    source = await readFile(sourcePath, "utf-8");
  } catch {
    throw new Error(
      `No generated client at ../${backend.name}/client/api.ts. Run \`bun run generate-client\` in that project first — it builds the client this command copies over.`
    );
  }

  const controllerSources = await controllerSourcesFor(source, backend.dir);
  const { code, notes: rewriteNotes } = rewriteForFrontend(source, controllerSources);
  const outputPath = join(cwd, "src", "lib", "api.ts");
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, code);

  return { backend, outputPath, regenerated, exports: clientExports(code), notes: [...notes, ...rewriteNotes] };
}
