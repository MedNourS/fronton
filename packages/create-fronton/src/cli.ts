#!/usr/bin/env node
import { log, outro } from "@clack/prompts";
import { generateProject } from "./generate";
import { logScaffoldStart, promptForAnswers } from "./prompts";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const positional = args.find((arg) => !arg.startsWith("-"));

  const answers = positional ? { projectName: positional } : await promptForAnswers();

  logScaffoldStart(answers.projectName);

  const { root, filesWritten, backend } = await generateProject(answers, process.cwd());

  log.success(`Wrote ${filesWritten.length} files to ${root}`);
  if (backend) {
    log.info(`Found a backon backend at ../${backend.name} — dev server proxy wired to port ${backend.port}.`);
  } else {
    log.info("No sibling backon backend found — scaffolded without proxy wiring (see the README to add one later).");
  }

  const cdHint = answers.projectName === "." ? "" : `cd ${answers.projectName} && `;
  outro(`Done. Next: ${cdHint}bun install && bun run dev`);
}

main().catch((err) => {
  log.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
