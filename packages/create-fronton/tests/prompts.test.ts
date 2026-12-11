import { describe, expect, it } from "bun:test";
import { DEFAULT_ANSWERS, promptForAnswers } from "../src/prompts";

// --yes exists so the CLI can run where @clack/prompts can't: it needs a
// real TTY and throws ERR_TTY_INIT_FAILED without one, which is every CI
// runner, container build, and scripted scaffold.
describe("promptForAnswers with --yes", () => {
  it("returns the defaults without prompting", async () => {
    expect(await promptForAnswers("my-app", true)).toEqual({ projectName: "my-app", ...DEFAULT_ANSWERS });
  });

  it("scaffolds nothing opinionated by default — no native wrapper", () => {
    expect(DEFAULT_ANSWERS.nativeTarget).toBe("none");
    expect(DEFAULT_ANSWERS.deployTarget).toBe("vercel");
    expect(DEFAULT_ANSWERS.auth).toBe(false);
  });

  it("requires a project name, since there's nobody to ask for one", async () => {
    await expect(promptForAnswers(undefined, true)).rejects.toThrow(/project name is required/i);
  });

  it("still rejects an invalid project name", async () => {
    await expect(promptForAnswers("Not Valid", true)).rejects.toThrow(/lowercase/i);
  });
});
