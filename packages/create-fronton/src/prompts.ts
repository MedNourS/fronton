import { cancel, intro, isCancel, log, text } from "@clack/prompts";
import type { Answers } from "./generate";

const NAME_PATTERN = /^[a-z0-9][a-z0-9-_]*$/;

function validateProjectName(value: string | undefined): string | undefined {
  if (!value) return "A project name is required.";
  if (value === ".") return undefined;
  if (!NAME_PATTERN.test(value)) {
    return "Use lowercase letters, numbers, hyphens, or underscores (or \".\" for the current directory).";
  }
  return undefined;
}

/** Interactive prompt for a project name when one wasn't given on the command line. */
export async function promptForAnswers(): Promise<Answers> {
  intro("create-fronton");

  const projectName = await text({
    message: "Project name",
    placeholder: "my-app",
    validate: validateProjectName,
  });

  if (isCancel(projectName)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  return { projectName };
}

export function logScaffoldStart(projectName: string): void {
  log.step(`Scaffolding ${projectName === "." ? "into the current directory" : projectName}...`);
}
