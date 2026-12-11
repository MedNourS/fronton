import { describe, expect, it } from "bun:test";
import { parseFlags } from "../src/flags";
import { DEFAULT_ANSWERS, promptForAnswers } from "../src/prompts";

describe("parseFlags", () => {
  it("reads the project name and subcommand arguments positionally", () => {
    expect(parseFlags(["my-app"]).positional).toBe("my-app");
    const sub = parseFlags(["add-page", "users/:id"]);
    expect(sub.positional).toBe("add-page");
    expect(sub.secondPositional).toBe("users/:id");
  });

  it("accepts --yes and -y", () => {
    expect(parseFlags(["--yes"]).skipPrompts).toBe(true);
    expect(parseFlags(["-y"]).skipPrompts).toBe(true);
    expect(parseFlags([]).skipPrompts).toBe(false);
  });

  it.each(["routing", "pwa", "compiler", "auth"] as const)("toggles --%s and --no-%s", (flag) => {
    expect(parseFlags([`--${flag}`]).overrides[flag]).toBe(true);
    expect(parseFlags([`--no-${flag}`]).overrides[flag]).toBe(false);
    // Absent is undefined, not false — that's what makes a prompt still run.
    expect(parseFlags([]).overrides[flag]).toBeUndefined();
  });

  it("reads valued flags", () => {
    expect(parseFlags(["--deploy=hostinger"]).overrides.deployTarget).toBe("hostinger");
    expect(parseFlags(["--native=tauri"]).overrides.nativeTarget).toBe("tauri");
    expect(parseFlags(["--description=A thing"]).overrides.siteDescription).toBe("A thing");
  });

  it.each([
    ["--deploy=netlify", /--deploy needs one of/],
    ["--native=flutter", /--native needs one of/],
    ["--rooting", /Unknown flag/],
  ])("rejects %s with a message naming the valid values", (arg, message) => {
    expect(() => parseFlags([arg])).toThrow(message);
  });
});

// The gap this closes: --yes alone took DEFAULT_ANSWERS for everything, and
// routing defaults to off — so there was no way at all to scaffold a routed
// project without a TTY. Any CI job or script that wanted one had to bypass
// the CLI and call generateProject() directly.
describe("flags with --yes", () => {
  it("scaffolds a routed project non-interactively", async () => {
    const { overrides, skipPrompts, positional } = parseFlags(["my-app", "--yes", "--routing"]);
    const answers = await promptForAnswers(positional, skipPrompts, overrides);
    expect(answers).toEqual({ projectName: "my-app", ...DEFAULT_ANSWERS, routing: true });
  });

  it("lets a flag turn off something --yes would have left on", async () => {
    const { overrides, skipPrompts, positional } = parseFlags(["my-app", "--yes", "--no-routing"]);
    expect((await promptForAnswers(positional, skipPrompts, overrides)).routing).toBe(false);
  });

  it("carries every scaffold answer at once", async () => {
    const { overrides, skipPrompts, positional } = parseFlags([
      "my-app", "--yes", "--routing", "--pwa", "--compiler", "--auth", "--deploy=hostinger", "--description=Hi",
    ]);
    expect(await promptForAnswers(positional, skipPrompts, overrides)).toEqual({
      projectName: "my-app",
      deployTarget: "hostinger",
      siteDescription: "Hi",
      nativeTarget: "none",
      pwa: true,
      routing: true,
      compiler: true,
      auth: true,
    });
  });

  it("still requires a project name, since there's nobody to ask", async () => {
    const { overrides, skipPrompts, positional } = parseFlags(["--yes", "--routing"]);
    await expect(promptForAnswers(positional, skipPrompts, overrides)).rejects.toThrow(/project name is required/i);
  });
});
