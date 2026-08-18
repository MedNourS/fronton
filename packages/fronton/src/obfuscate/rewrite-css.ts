import postcss from "postcss";
import selectorParser from "postcss-selector-parser";

/**
 * Parses emitted CSS and returns the definitive set of class selectors it
 * actually defines. This is the whitelist everything else in the plugin
 * works from — a token in the built JS/HTML only ever gets renamed if
 * it's provably a real class Tailwind generated, never a guess based on
 * pattern-matching arbitrary text.
 */
export function collectClassesFromCss(css: string): Set<string> {
  const root = postcss.parse(css);
  const classes = new Set<string>();

  root.walkRules((rule) => {
    selectorParser((selectors) => {
      selectors.walkClasses((classNode) => {
        classes.add(classNode.value);
      });
    }).processSync(rule.selector);
  });

  return classes;
}

/** Rewrites every class selector in `css` using `map`; anything not in the map is left exactly as it was. */
export function rewriteCssClasses(css: string, map: Map<string, string>): string {
  const root = postcss.parse(css);

  root.walkRules((rule) => {
    rule.selector = selectorParser((selectors) => {
      selectors.walkClasses((classNode) => {
        const replacement = map.get(classNode.value);
        if (replacement) classNode.value = replacement;
      });
    }).processSync(rule.selector);
  });

  return root.toString();
}
