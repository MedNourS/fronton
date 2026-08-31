import { cancel, intro, isCancel, log, select, text } from "@clack/prompts";
import type { Answers, DeployTarget, NativeTarget } from "./generate";

const NAME_PATTERN = /^[a-z0-9][a-z0-9-_]*$/;

function validateProjectName(value: string | undefined): string | undefined {
  if (!value) return "A project name is required.";
  if (value === ".") return undefined;
  if (!NAME_PATTERN.test(value)) {
    return "Use lowercase letters, numbers, hyphens, or underscores (or \".\" for the current directory).";
  }
  return undefined;
}

/**
 * Interactive prompt for whatever wasn't already given on the command line.
 * `providedName` comes from a positional CLI arg (`create-fronton my-app`)
 * — when set, the name question is skipped, but the deploy-target and
 * native-target questions still run either way: unlike the project name,
 * there's no CLI shorthand for either yet, and both are things not safe to
 * guess (vercel.json vs. a Hostinger-style .htaccess vs. neither is one;
 * Capacitor vs. Tauri vs. neither is very much another).
 */
export async function promptForAnswers(providedName?: string): Promise<Answers> {
  intro("create-fronton");

  let projectName = providedName;
  if (!projectName) {
    const answer = await text({
      message: "Project name",
      placeholder: "my-app",
      validate: validateProjectName,
    });

    if (isCancel(answer)) {
      cancel("Cancelled.");
      process.exit(1);
    }

    projectName = answer;
  }

  const deployTarget = await select({
    message: "Where's this deploying?",
    options: [
      { value: "vercel", label: "Vercel", hint: "adds vercel.json — zero-config deploy" },
      {
        value: "hostinger",
        label: "Hostinger (or another static/shared host)",
        hint: "adds public/.htaccess for client-side routing, no vercel.json",
      },
      { value: "other", label: "Other / not sure yet", hint: "no host-specific files — deploy dist/ wherever" },
    ],
  });

  if (isCancel(deployTarget)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  const siteDescription = await text({
    message: "One-line site description (for SEO / social previews)",
    placeholder: "leave blank to fill in later",
  });

  if (isCancel(siteDescription)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  const nativeTarget = await select({
    message: "Add a native app wrapper?",
    initialValue: "none",
    options: [
      { value: "none", label: "No, web only" },
      {
        value: "capacitor",
        label: "Capacitor",
        hint: "Android only — wraps the built web app in a WebView",
      },
      {
        value: "tauri",
        label: "Tauri",
        hint: "Android + desktop (macOS/Linux/Windows) from one Rust crate — needs Rust installed",
      },
    ],
  });

  if (isCancel(nativeTarget)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  return {
    projectName,
    deployTarget: deployTarget as DeployTarget,
    siteDescription,
    nativeTarget: nativeTarget as NativeTarget,
  };
}

export function logScaffoldStart(projectName: string): void {
  log.step(`Scaffolding ${projectName === "." ? "into the current directory" : projectName}...`);
}
