import { cancel, confirm, intro, isCancel, log, select, text } from "@clack/prompts";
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
 * The answers `--yes` uses. Deliberately the most conservative choice at
 * every question rather than the most featureful one: Vercel is the
 * documented default deploy target, and a native wrapper is never something
 * to hand someone who didn't ask for it.
 */
export const DEFAULT_ANSWERS: Omit<Answers, "projectName"> = {
  deployTarget: "vercel",
  siteDescription: undefined,
  nativeTarget: "none",
  pwa: false,
  routing: false,
  compiler: false,
  auth: false,
};

/**
 * Interactive prompt for whatever wasn't already given on the command line.
 * `providedName` comes from a positional CLI arg (`create-fronton my-app`)
 * — when set, the name question is skipped, but the deploy-target and
 * native-target questions still run either way: unlike the project name,
 * both are things not safe to guess (vercel.json vs. a Hostinger-style
 * .htaccess vs. neither is one; Capacitor vs. Tauri vs. neither is very
 * much another).
 *
 * `skipPrompts` (the CLI's `--yes`) takes DEFAULT_ANSWERS for all of them
 * instead. That exists because @clack/prompts needs a real TTY and throws
 * `ERR_TTY_INIT_FAILED` without one, so every non-interactive caller — CI,
 * a scripted scaffold, a container build — otherwise has no way to run this
 * at all. A project name is required in that mode, since there's no sane
 * default for it and nobody to ask.
 *
 * `overrides` carries answers given as flags (see flags.ts). Each one skips
 * its own question, whether or not `--yes` was passed — so
 * `--routing --yes` is a fully non-interactive routed scaffold, which
 * `--yes` alone could not produce, since routing defaults to off.
 */
export async function promptForAnswers(
  providedName?: string,
  skipPrompts = false,
  overrides: Partial<Omit<Answers, "projectName">> = {}
): Promise<Answers> {
  if (skipPrompts) {
    const invalid = validateProjectName(providedName);
    if (invalid) {
      throw new Error(`${invalid} With --yes there's no prompt to fall back on: pass one, e.g. \`create-fronton my-app --yes\`.`);
    }
    return { projectName: providedName as string, ...DEFAULT_ANSWERS, ...overrides };
  }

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

  let deployTarget: DeployTarget | symbol | undefined = overrides.deployTarget;
  if (deployTarget === undefined) deployTarget = await select({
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

  let siteDescription: string | symbol | undefined = overrides.siteDescription;
  if (siteDescription === undefined) siteDescription = await text({
    message: "One-line site description (for SEO / social previews)",
    placeholder: "leave blank to fill in later",
  });

  if (isCancel(siteDescription)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  let nativeTarget: NativeTarget | symbol | undefined = overrides.nativeTarget;
  if (nativeTarget === undefined) nativeTarget = await select({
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

  const routingAnswer = overrides.routing ?? await confirm({
    message: "Add routing? (react-router, pages in src/pages/)",
    initialValue: true,
  });

  if (isCancel(routingAnswer)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  const routing = routingAnswer;

  const authAnswer = overrides.auth ?? await confirm({
    message: "Add cookie authentication? (AuthProvider + ProtectedRoute; enables routing)",
    initialValue: false,
  });

  if (isCancel(authAnswer)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  const auth = authAnswer;

  const compilerAnswer = overrides.compiler ?? await confirm({
    message: "Enable React Compiler? (auto-memoization, no hand-written memo/useCallback)",
    initialValue: false,
  });

  if (isCancel(compilerAnswer)) {
    cancel("Cancelled.");
    process.exit(1);
  }

  const compiler = compilerAnswer;

  // Only worth asking when there's no native wrapper: Capacitor and Tauri
  // already produce an installed app serving its assets locally, so a
  // service worker precaching the same shell is a second caching layer that
  // buys nothing. generateProject() enforces this too, so an embedder
  // setting both doesn't get a half-wired project.
  let pwa = false;
  if (nativeTarget === "none") {
    const answer = overrides.pwa ?? await confirm({
      message: "Make it installable as a PWA? (web manifest + service worker)",
      initialValue: false,
    });

    if (isCancel(answer)) {
      cancel("Cancelled.");
      process.exit(1);
    }

    pwa = answer;
  }

  return {
    projectName,
    deployTarget: deployTarget as DeployTarget,
    siteDescription,
    nativeTarget: nativeTarget as NativeTarget,
    pwa,
    routing,
    compiler,
    auth,
  };
}

export function logScaffoldStart(projectName: string): void {
  log.step(`Scaffolding ${projectName === "." ? "into the current directory" : projectName}...`);
}
