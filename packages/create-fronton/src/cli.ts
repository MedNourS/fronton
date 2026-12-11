// No shebang here on purpose — the published bin is the bundled
// dist/cli.js esbuild produces (see package.json's "build" script), which
// gets its own "#!/usr/bin/env node" shebang from esbuild's --banner flag.
// A shebang on this file too made esbuild preserve *this* one as well
// (esbuild auto-carries a shebang already present in the entry file), so
// the built dist/cli.js ended up with the shebang twice — Node only strips
// the first line, so the second "#!/usr/bin/env node" was left behind as
// literal source and broke on `bun create fronton@latest`/`npx
// create-fronton` with "Invalid or unexpected token". Fixed by matching
// create-backon's src/cli.ts, which never had a shebang for this reason.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { confirm, intro, isCancel, log, outro, select, text } from "@clack/prompts";
import { detectBackonBackend } from "./backon-detect";
import { generateProject } from "./generate";
import { addComponent } from "./add-component";
import { parseFlags } from "./flags";
import { runDoctor } from "./doctor";
import { addPage } from "./add-page";
import { syncApiClient } from "./sync-api";
import { logScaffoldStart, promptForAnswers } from "./prompts";
import { BACKEND_URL_PLACEHOLDER } from "./templates/base";
import {
  listProjectComponents,
  listProjectTasks,
  parseRoutesSummary,
  readProjectName,
  runFrontonStudioTui,
  startProjectTask,
} from "./tui";

async function runSyncApi(): Promise<void> {
  intro("create-fronton sync-api");
  const { backend, outputPath, regenerated, exports, notes } = await syncApiClient(process.cwd());

  log.success(
    `Synced ${exports.length > 0 ? exports.join(", ") : "the API client"} from ../${backend.name}${
      regenerated ? " (regenerated first)" : ""
    } into src/lib/api.ts`
  );
  for (const note of notes) log.warn(note);
  outro(
    exports.length > 0
      ? `Import it: import { ${exports[0]} } from "./lib/api";`
      : "Nothing was exported — does the backend have any mounted methods yet?"
  );
}

async function runAddPage(slug: string | undefined): Promise<void> {
  if (!slug) {
    throw new Error("Which page? e.g. `bun run add-page about`, `bun run add-page users/:id`.");
  }
  intro("create-fronton add-page");
  const { componentName, routePath } = await addPage(slug, process.cwd());
  log.success(`Created src/pages/${componentName}.tsx and routed it at ${routePath}`);
  outro("It's lazy-loaded, so it ships as its own chunk.");
}

async function runAddComponent(name: string | undefined): Promise<void> {
  if (!name) {
    throw new Error("Which component? e.g. `bun run add-component button`.");
  }
  intro("create-fronton add-component");
  const { componentName, group, notes } = await addComponent(name, process.cwd());
  log.success(`Created src/components/${group}/${componentName}.tsx`);
  for (const note of notes) log.warn(note);
  outro(`Import it: import { ${componentName} } from "../components/${group}/${componentName}";`);
}

async function runDoctorCommand(): Promise<void> {
  intro("create-fronton doctor");
  const { checks, healthy } = await runDoctor(process.cwd());

  for (const check of checks) {
    const line = `${check.label}: ${check.detail}`;
    if (check.status === "warn") log.warn(line);
    else if (check.status === "ok") log.success(line);
    else log.info(line);
  }

  const problems = checks.filter((check) => check.status === "warn").length;
  outro(
    healthy ? "Nothing needs attention." : `${problems} ${problems === 1 ? "thing needs" : "things need"} attention.`
  );
}

async function promptSetVercelBackendUrl(cwd: string): Promise<string | void> {
  const vercelPath = join(cwd, "vercel.json");
  let contents: string;
  try {
    contents = await readFile(vercelPath, "utf-8");
  } catch {
    log.info("No vercel.json found here.");
    return;
  }
  if (!contents.includes(BACKEND_URL_PLACEHOLDER)) {
    log.info("vercel.json has no placeholder URL left to replace.");
    return;
  }
  const url = await text({
    message: "Deployed backend URL (no trailing slash)",
    placeholder: "https://my-api.vercel.app",
    validate: (value) => {
      if (!value) return "Required.";
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "Must start with https:// or http://";
        return undefined;
      } catch {
        return "Enter a valid URL (e.g. https://my-api.vercel.app).";
      }
    },
  });
  if (isCancel(url)) return;
  const clean = url.replace(/\/+$/, "");
  await writeFile(vercelPath, contents.replaceAll(BACKEND_URL_PLACEHOLDER, clean));
  return `Updated vercel.json -> ${clean}`;
}

async function runStudioCommand(): Promise<void> {
  const cwd = process.cwd();
  const loadSnapshot = async () => {
    const [projectName, backend, components, doctorReport, tasks] = await Promise.all([
      readProjectName(cwd),
      detectBackonBackend(cwd),
      listProjectComponents(cwd),
      runDoctor(cwd),
      listProjectTasks(cwd),
    ]);
    let routingEnabled = false;
    let pages: ReturnType<typeof parseRoutesSummary> = [];
    try {
      const routesSource = await readFile(join(cwd, "src", "routes.tsx"), "utf-8");
      routingEnabled = true;
      pages = parseRoutesSummary(routesSource);
    } catch {
      routingEnabled = false;
    }
    let hasVercelPlaceholder = false;
    try {
      const vercel = await readFile(join(cwd, "vercel.json"), "utf-8");
      hasVercelPlaceholder = vercel.includes(BACKEND_URL_PLACEHOLDER);
    } catch {
      hasVercelPlaceholder = false;
    }
    return {
      root: cwd,
      projectName,
      routingEnabled,
      pages,
      components,
      backend,
      hasVercelPlaceholder,
      checks: doctorReport.checks,
      healthy: doctorReport.healthy,
      tasks,
    };
  };

  const interactiveAddPage = async () => {
    const slug = await text({
      message: "New page route slug",
      placeholder: "e.g. about or users/:id",
      validate: (value) => (!value ? "Required." : undefined),
    });
    if (isCancel(slug)) return;
    const res = await addPage(slug, cwd);
    return `Added ${res.routePath} (${res.componentName})`;
  };

  const interactiveAddComponent = async () => {
    const name = await text({
      message: "Component name (or group/name)",
      placeholder: "e.g. shared/Button",
      validate: (value) => (!value ? "Required." : undefined),
    });
    if (isCancel(name)) return;
    const res = await addComponent(name, cwd);
    return `Added src/components/${res.group}/${res.componentName}.tsx`;
  };

  const interactiveSyncApi = async () => {
    const res = await syncApiClient(cwd);
    return `Synced ${res.exports.length} endpoint(s) from ../${res.backend.name}`;
  };

  const interactiveRunTask = async (name: string) => {
    const task = startProjectTask(cwd, name, (chunk) => process.stdout.write(chunk));
    const result = await task.done;
    if (result.error) throw result.error;
    if (result.exitCode !== 0) throw new Error(`\`bun run ${name}\` exited with ${result.exitCode ?? result.signal}.`);
    return `Finished bun run ${name}.`;
  };

  if (process.stdin.isTTY && process.stdout.isTTY) {
    await runFrontonStudioTui({
      loadSnapshot,
      addPage: interactiveAddPage,
      addComponent: interactiveAddComponent,
      syncApi: interactiveSyncApi,
      setVercelBackendUrl: () => promptSetVercelBackendUrl(cwd),
      startTask: (name, onOutput) => startProjectTask(cwd, name, onOutput),
    });
    return;
  }

  intro("create-fronton studio");
  while (true) {
    const snap = await loadSnapshot();
    const action = await select({
      message: `${snap.projectName} (${snap.pages.length} pages, ${snap.components.length} components)`,
      options: [
        { value: "add-page", label: "Add a page" },
        { value: "add-component", label: "Add a component" },
        { value: "sync-api", label: "Sync API client from backon" },
        { value: "doctor", label: "Run doctor checks" },
        { value: "task", label: "Run a package script" },
        { value: "vercel", label: "Set Vercel backend URL" },
        { value: "exit", label: "Exit" },
      ],
    });
    if (isCancel(action) || action === "exit") break;
    if (action === "add-page") await interactiveAddPage();
    else if (action === "add-component") await interactiveAddComponent();
    else if (action === "sync-api") await interactiveSyncApi();
    else if (action === "doctor") await runDoctorCommand();
    else if (action === "task") {
      if (snap.tasks.length === 0) log.info("No package scripts found.");
      else {
        const name = await select({
          message: "Choose a package script",
          options: snap.tasks.map((task) => ({ value: task.name, label: `${task.name} — ${task.command}` })),
        });
        if (!isCancel(name)) await interactiveRunTask(name);
      }
    }
    else if (action === "vercel") await promptSetVercelBackendUrl(cwd);
    const cont = await confirm({ message: "Continue in studio?", initialValue: true });
    if (isCancel(cont) || !cont) break;
  }
  outro("Done.");
}

async function main(): Promise<void> {
  // Flags answer scaffold questions directly; --yes takes the default for
  // whatever they didn't answer. @clack/prompts needs a real TTY and throws
  // ERR_TTY_INIT_FAILED without one, so between them this is what makes the
  // CLI usable from CI or any other non-interactive caller.
  const { overrides, skipPrompts, positional, secondPositional } = parseFlags(process.argv.slice(2));

  // Subcommands, so a project can't be named "sync-api", "add-page",
  // "add-component" or "doctor" — same
  // trade-off create-backon makes for its own subcommands, and worth it to
  // keep `bunx create-fronton sync-api` working the way `bun run sync-api`
  // in a generated project does.
  if (positional === "sync-api") {
    await runSyncApi();
    return;
  }
  if (positional === "add-page") {
    await runAddPage(secondPositional);
    return;
  }
  if (positional === "add-component") {
    await runAddComponent(secondPositional);
    return;
  }
  if (positional === "doctor") {
    await runDoctorCommand();
    return;
  }
  if (positional === "studio" || positional === "project") {
    await runStudioCommand();
    return;
  }

  const answers = await promptForAnswers(positional, skipPrompts, overrides);

  logScaffoldStart(answers.projectName);

  const { root, filesWritten, backend, pwa, routing, compiler } = await generateProject(answers, process.cwd());

  log.success(`Wrote ${filesWritten.length} files to ${root}`);
  if (backend) {
    log.info(`Found a backon backend at ../${backend.name} — dev server proxy wired to port ${backend.port}.`);
  } else {
    log.info("No sibling backon backend found — scaffolded without proxy wiring (see the README to add one later).");
  }
  if (routing) {
    log.info("Routing added — `bun run add-page <name>` scaffolds a page and routes it.");
  }
  if (compiler) {
    log.info("React Compiler enabled — leave memo/useCallback out of components unless a profile says otherwise.");
  }
  if (pwa) {
    log.info('PWA support added — see the README\'s "Installable app (PWA)" section for what to change before shipping.');
  }
  if (answers.nativeTarget === "capacitor") {
    log.info('Mobile app support added (Capacitor/Android) — see the README\'s "Mobile (Capacitor)" section for next steps.');
  } else if (answers.nativeTarget === "tauri") {
    log.info('Tauri support added (Android + desktop) — see the README\'s "Desktop + Android (Tauri)" section for next steps.');
  }

  const cdHint = answers.projectName === "." ? "" : `cd ${answers.projectName} && `;
  outro(`Done. Next: ${cdHint}bun install && bun run dev`);
}

main().catch((err) => {
  log.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
