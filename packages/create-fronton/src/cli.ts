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
import { intro, log, outro } from "@clack/prompts";
import { generateProject } from "./generate";
import { addComponent } from "./add-component";
import { runDoctor } from "./doctor";
import { addPage } from "./add-page";
import { syncApiClient } from "./sync-api";
import { logScaffoldStart, promptForAnswers } from "./prompts";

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

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const positional = args.find((arg) => !arg.startsWith("-"));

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
    await runAddPage(args.filter((arg) => !arg.startsWith("-"))[1]);
    return;
  }
  if (positional === "add-component") {
    await runAddComponent(args.filter((arg) => !arg.startsWith("-"))[1]);
    return;
  }
  if (positional === "doctor") {
    await runDoctorCommand();
    return;
  }

  // --yes/-y: take every default instead of prompting. @clack/prompts needs
  // a real TTY and throws ERR_TTY_INIT_FAILED without one, so this is what
  // makes the CLI usable from CI or any other non-interactive caller.
  const skipPrompts = args.includes("--yes") || args.includes("-y");

  const answers = await promptForAnswers(positional, skipPrompts);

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
