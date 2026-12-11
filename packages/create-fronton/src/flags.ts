import type { Answers, DeployTarget, NativeTarget } from "./generate";

const DEPLOY_TARGETS: DeployTarget[] = ["vercel", "hostinger", "other"];
const NATIVE_TARGETS: NativeTarget[] = ["none", "capacitor", "tauri"];

export interface ParsedFlags {
  /** Answers given on the command line — each one skips its prompt. */
  overrides: Partial<Omit<Answers, "projectName">>;
  /** --yes / -y: take defaults for whatever the flags didn't set. */
  skipPrompts: boolean;
  /** First non-flag argument, i.e. the project name or a subcommand. */
  positional?: string;
  /** Second non-flag argument — the slug for add-page / add-component. */
  secondPositional?: string;
}

/**
 * Flags for every scaffold question, so a project can be generated without a
 * prompt.
 *
 * `--yes` alone was not enough, which is what forced this: it took
 * DEFAULT_ANSWERS for everything, and routing defaults to off, so there was
 * no way at all to scaffold a routed project non-interactively. Any CI job,
 * container build or script that wanted one had to call generateProject()
 * directly and skip the CLI.
 *
 * The two combine the obvious way: a flag answers its own question, `--yes`
 * answers everything else with the default. Flags work without `--yes` too,
 * in which case only the questions they answer are skipped — handy for
 * `create-fronton my-app --routing` when you want to be asked the rest.
 */
export function parseFlags(argv: string[]): ParsedFlags {
  const overrides: ParsedFlags["overrides"] = {};
  const positionals: string[] = [];
  let skipPrompts = false;

  for (const arg of argv) {
    if (!arg.startsWith("-")) {
      positionals.push(arg);
      continue;
    }

    const [rawName, rawValue] = arg.replace(/^--?/, "").split("=", 2);
    const name = (rawName ?? "").toLowerCase();

    // --no-<thing> is the explicit off switch, so a flag can override a
    // default that is on as well as one that is off.
    const negated = name.startsWith("no-");
    const key = negated ? name.slice(3) : name;
    const on = !negated;

    switch (key) {
      case "yes":
      case "y":
        skipPrompts = true;
        break;
      case "routing":
        overrides.routing = on;
        break;
      case "pwa":
        overrides.pwa = on;
        break;
      case "compiler":
        overrides.compiler = on;
        break;
      case "auth":
        overrides.auth = on;
        break;
      case "description":
        overrides.siteDescription = rawValue;
        break;
      case "deploy": {
        if (!rawValue || !DEPLOY_TARGETS.includes(rawValue as DeployTarget)) {
          throw new Error(`--deploy needs one of: ${DEPLOY_TARGETS.join(", ")}.`);
        }
        overrides.deployTarget = rawValue as DeployTarget;
        break;
      }
      case "native": {
        if (!rawValue || !NATIVE_TARGETS.includes(rawValue as NativeTarget)) {
          throw new Error(`--native needs one of: ${NATIVE_TARGETS.join(", ")}.`);
        }
        overrides.nativeTarget = rawValue as NativeTarget;
        break;
      }
      default:
        throw new Error(
          `Unknown flag "${arg}". Available: --yes, --routing, --pwa, --compiler, --auth (each with a --no- form), --deploy=<${DEPLOY_TARGETS.join("|")}>, --native=<${NATIVE_TARGETS.join("|")}>, --description=<text>.`
        );
    }
  }

  return {
    overrides,
    skipPrompts,
    positional: positionals[0],
    secondPositional: positionals[1],
  };
}
