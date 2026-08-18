import { describe, expect, it } from "bun:test";
import { buildClassMap } from "../src/obfuscate/hash";
import { collectClassesFromCss, rewriteCssClasses } from "../src/obfuscate/rewrite-css";
import { rewriteTextOutput } from "../src/obfuscate/rewrite-text";

describe("buildClassMap", () => {
  it("gives every class a stable, valid-CSS-identifier hash", () => {
    const map = buildClassMap(["bg-red-500", "hover:text-lg", "mx-auto"]);
    expect(map.size).toBe(3);
    for (const hash of map.values()) {
      expect(hash).toMatch(/^f[0-9a-f]+$/); // "f" prefix guarantees a valid ident even if the digest starts with a digit
    }
  });

  it("is stable across separate calls given the same input and salt", () => {
    const a = buildClassMap(["bg-red-500", "mx-auto"], "salt");
    const b = buildClassMap(["bg-red-500", "mx-auto"], "salt");
    expect(a.get("bg-red-500")).toBe(b.get("bg-red-500")!);
    expect(a.get("mx-auto")).toBe(b.get("mx-auto")!);
  });

  it("doesn't change an existing class's hash when an unrelated class is added", () => {
    const before = buildClassMap(["bg-red-500", "mx-auto"]);
    const after = buildClassMap(["bg-red-500", "mx-auto", "hover:text-lg"]);
    expect(after.get("bg-red-500")).toBe(before.get("bg-red-500")!);
    expect(after.get("mx-auto")).toBe(before.get("mx-auto")!);
  });

  it("a different salt produces different hashes for the same classes", () => {
    const a = buildClassMap(["bg-red-500"], "project-a");
    const b = buildClassMap(["bg-red-500"], "project-b");
    expect(a.get("bg-red-500")).not.toBe(b.get("bg-red-500")!);
  });
});

describe("collectClassesFromCss / rewriteCssClasses", () => {
  it("collects class selectors, including ones with escaped pseudo-variant colons", () => {
    const css = `.bg-red-500{background-color:red}.hover\\:text-lg:hover{font-size:1.125rem}`;
    const classes = collectClassesFromCss(css);
    expect(classes.has("bg-red-500")).toBe(true);
    expect(classes.has("hover:text-lg")).toBe(true);
  });

  it("doesn't pick up custom-property names or var() references as classes", () => {
    // Tailwind v4 emits declarations like this for some utilities — the
    // substring "text-2xl" appears twice here but neither occurrence is a
    // class selector, so neither should show up in the collected set.
    const css = `:root{--text-2xl:1.5rem}.f514c35{font-size:var(--text-2xl)}`;
    const classes = collectClassesFromCss(css);
    expect(classes.has("text-2xl")).toBe(false);
    expect(classes.has("f514c35")).toBe(true);
  });

  it("rewrites only mapped selectors, leaving everything else (including @media wrappers) intact", () => {
    const css = `.bg-red-500{color:red}@media (min-width:768px){.mx-auto{margin:auto}}.untouched{color:blue}`;
    const map = new Map([
      ["bg-red-500", "fabc123"],
      ["mx-auto", "fdef456"],
    ]);
    const out = rewriteCssClasses(css, map);
    expect(out).toContain(".fabc123{color:red}");
    expect(out).toContain(".fdef456{margin:auto}");
    expect(out).toContain(".untouched{color:blue}");
    expect(out).not.toContain("bg-red-500");
    expect(out).not.toContain("mx-auto");
  });
});

describe("rewriteTextOutput", () => {
  const map = new Map([
    ["mx-auto", "fA1"],
    ["max-w-md", "fB2"],
    ["mt-2", "fC3"],
    ["text-slate-600", "fD4"],
    ["font-semibold", "fE5"],
    ["font-normal", "fF6"],
    ["hidden", "fG7"],
    ["bg-slate-50", "fH8"],
  ]);

  it("rewrites a plain double-quoted className object property (compiled JS)", () => {
    const { code, count } = rewriteTextOutput(`m("div",{className:"mx-auto max-w-md",children:x})`, map);
    expect(code).toBe(`m("div",{className:"fA1 fB2",children:x})`);
    expect(count).toBe(1);
  });

  it("rewrites a backtick-quoted className object property (what minifiers commonly emit)", () => {
    const { code } = rewriteTextOutput("m(`div`,{className:`mx-auto max-w-md`,children:x})", map);
    expect(code).toBe("m(`div`,{className:`fA1 fB2`,children:x})");
  });

  it("rewrites string-literal arguments inside a merge-function call even when the function's own name has been minified away", () => {
    // This is the case that broke a name-based approach: `clsx` compiled
    // down to the single-letter local `u`, with no trace of "clsx" left.
    const input = "m(`p`,{className:u(`mt-2`,`text-slate-600`,e?`font-semibold`:`font-normal`),children:y})";
    const { code, count } = rewriteTextOutput(input, map);
    expect(code).toBe("m(`p`,{className:u(`fC3`,`fD4`,e?`fE5`:`fF6`),children:y})");
    expect(count).toBe(4);
  });

  it("rewrites a plain HTML class= attribute", () => {
    const { code } = rewriteTextOutput('<body class="bg-slate-50"><div id="root"></div></body>', map);
    expect(code).toBe('<body class="fH8"><div id="root"></div></body>');
  });

  it("rewrites className={\"...\"} JSX-source form too, for non-minified output", () => {
    const { code } = rewriteTextOutput('<span className={"hidden"}>text</span>', map);
    expect(code).toBe('<span className={"fG7"}>text</span>');
  });

  it("leaves arbitrary non-Tailwind text completely untouched, even when it sits right next to a real class", () => {
    const input = 'm("span",{className:"hidden",children:"this-is-not-a-real-class ignore-me"})';
    const { code } = rewriteTextOutput(input, map);
    expect(code).toContain('children:"this-is-not-a-real-class ignore-me"');
    expect(code).toContain('className:"fG7"');
  });

  it("leaves a template literal with real interpolation untouched (documented limitation, not a crash)", () => {
    const input = "m(`div`,{className:`mx-auto ${dynamic}`,children:x})";
    const { code, count } = rewriteTextOutput(input, map);
    // "mx-auto" is still its own whitespace-delimited token even inside the
    // interpolated template, so it's still safely rewritten; the dynamic
    // part is left exactly as-is since it can never equal a map key.
    expect(code).toBe("m(`div`,{className:`fA1 ${dynamic}`,children:x})");
    expect(count).toBe(1);
  });

  it("is a no-op when nothing in the class list is a known real class", () => {
    const input = 'm("div",{className:"totally-unknown-class",children:x})';
    const { code, count } = rewriteTextOutput(input, map);
    expect(code).toBe(input);
    expect(count).toBe(0);
  });

  it("doesn't touch unrelated properties or identifiers that merely contain the word class", () => {
    const input = 'm("div",{myClassName:"mx-auto",classList:["mx-auto"]})';
    const { code } = rewriteTextOutput(input, map);
    expect(code).toBe(input);
  });
});
