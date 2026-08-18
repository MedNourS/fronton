import MagicString from "magic-string";

// class="a b c" (HTML attribute) / className:"a b c" or className:`a b c`
// (compiled JS object property — what className attributes actually
// become after JSX compilation) / className={"a b c"} (uncompiled JSX
// source, kept for robustness on non-minified output).
//
// Deliberately identifies class-bearing values by POSITION (the value of
// className/class) rather than by naming known helper functions like
// clsx/cn/classnames: a minifier renames local bindings by default, so a
// bundled `clsx(...)` call routinely shows up as `u(...)` with no trace
// of the name "clsx" left anywhere in the output. Scanning for specific
// function names looked reasonable against unminified source and silently
// stopped matching almost everything real the moment minification was
// turned on — this only trusts the one thing minification doesn't rename:
// the className/class property itself.
const PROP_START = /\b(?:className|class)\s*(?::|=)\s*/g;

/**
 * Replaces only whitespace-delimited tokens that are exact keys in `map`.
 * This is what makes the whole rewrite safe against messy edge cases: even
 * if a scanned span accidentally includes text that isn't really a class
 * list (a stray brace, part of an unrelated adjacent string), nothing
 * there will exactly equal a real Tailwind class name in practice, so it's
 * left alone. The failure mode is "under-obfuscates", never "corrupts
 * unrelated text".
 */
function rewriteClassList(list: string, map: Map<string, string>): { text: string; changed: boolean } {
  let changed = false;
  const text = list
    .split(/(\s+)/) // keep whitespace runs intact so spacing is preserved exactly
    .map((token) => {
      const replacement = map.get(token);
      if (replacement) {
        changed = true;
        return replacement;
      }
      return token;
    })
    .join("");
  return { text, changed };
}

/**
 * Scans forward from `start` (just past `className:`/`className=`/etc, an
 * optional leading "{" already skipped by the caller) and returns the
 * index where this property's value expression ends: the first top-level
 * "," (the next object property) or the first closing bracket that closes
 * something opened *before* `start` (the end of the object/JSX-expression
 * wrapper), whichever comes first — tracking nested (), [], {} and string
 * literals so a comma or bracket inside a nested call/string doesn't end
 * the scan early.
 */
function scanExpressionEnd(code: string, start: number): number {
  let depth = 0;
  let inString: string | null = null;
  for (let i = start; i < code.length; i++) {
    const ch = code[i];
    if (inString) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") {
      depth++;
      continue;
    }
    if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return i;
      depth--;
      continue;
    }
    if (ch === "," && depth === 0) return i;
  }
  return code.length;
}

const QUOTE_CHARS = new Set(['"', "'", "`"]);
// Includes backticks: a minifier is free to re-quote a plain (no-${})
// template literal as whichever quote style is shortest, and routinely
// does — the clsx-call arguments in the fixture build came out backtick
// -quoted even though the source used double quotes.
const STRING_LITERAL_PATTERN = /(["'`])(?<lit>(?:\\.|(?!\1).)*)\1/gd;

/**
 * Rewrites known-safe class-bearing text in already-built JS/HTML output.
 * For each `className`/`class` property found:
 *
 * - if its value is a single plain string/template literal (no
 *   interpolation), rewrite class tokens in it directly;
 * - otherwise (a function call, ternary, logical expression — however a
 *   merge helper compiled down), scan the whole value expression for
 *   string literals and rewrite class tokens inside each one, without
 *   needing to know what produced the expression.
 *
 * Anything not shaped like one of those — a class list built from an
 * array/object at runtime and joined without any literal strings present
 * in this scope, a template literal with real `${}` interpolation — is
 * left exactly as it was. Only tokens present in `map` (i.e. provably
 * real classes Tailwind actually generated, per rewrite-css.ts's
 * collectClassesFromCss) are ever touched, so a miss here just means
 * "not obfuscated", never a broken build.
 */
export function rewriteTextOutput(code: string, map: Map<string, string>): { code: string; count: number } {
  const s = new MagicString(code);
  let count = 0;

  for (const match of code.matchAll(PROP_START)) {
    let i = match.index + match[0].length;
    while (i < code.length && /\s/.test(code[i]!)) i++;

    // A leading "{" only ever shows up in uncompiled JSX source
    // (className={...}) — compiled object-property form (className:...,
    // what real build output actually contains) never wraps its value in
    // one. scanExpressionEnd below doesn't care either way: it tracks
    // nesting depth from wherever it starts, so skipping past this "{" (if
    // present) before scanning behaves identically to not having one.
    if (code[i] === "{") {
      i++;
      while (i < code.length && /\s/.test(code[i]!)) i++;
    }

    const ch = code[i];
    if (ch !== undefined && QUOTE_CHARS.has(ch)) {
      // Simple case: the value is one plain quoted string.
      const quote = ch;
      let j = i + 1;
      while (j < code.length && code[j] !== quote) {
        if (code[j] === "\\") j++;
        j++;
      }
      const start = i + 1;
      const end = j;
      const list = code.slice(start, end);
      const { text, changed } = rewriteClassList(list, map);
      if (changed) {
        s.overwrite(start, end, text);
        count++;
      }
      continue;
    }

    if (ch === undefined) continue;

    // General case: some expression (a merge-function call, ternary,
    // logical expression, ...). Scan its full span and rewrite every
    // string literal found inside it.
    const exprEnd = scanExpressionEnd(code, i);
    const exprText = code.slice(i, exprEnd);
    for (const litMatch of exprText.matchAll(STRING_LITERAL_PATTERN)) {
      const range = (litMatch as RegExpMatchArray & { indices: { groups: Record<string, [number, number] | undefined> } })
        .indices.groups.lit;
      if (!range) continue;
      const [relStart, relEnd] = range;
      const start = i + relStart;
      const end = i + relEnd;
      const list = code.slice(start, end);
      const { text, changed } = rewriteClassList(list, map);
      if (changed) {
        s.overwrite(start, end, text);
        count++;
      }
    }
  }

  return { code: s.toString(), count };
}
