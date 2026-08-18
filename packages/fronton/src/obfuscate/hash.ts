import { createHash } from "node:crypto";

function hashHex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

/**
 * Builds a stable className -> short-hash map for a whole build. Each
 * class is hashed independently off its own name (not an incrementing
 * counter), so adding or removing an unrelated class elsewhere in the
 * project never shifts an existing class's hash — output stays as stable
 * as the input class set itself, not the order classes happened to be
 * discovered in.
 *
 * Collisions on the default 6-hex-char prefix are vanishingly unlikely for
 * a normal project's utility count, but handled anyway: on a clash the
 * losing class gets a longer slice of the same digest instead of a
 * different algorithm, so the mapping stays deterministic.
 */
export function buildClassMap(classes: Iterable<string>, salt = ""): Map<string, string> {
  const map = new Map<string, string>();
  const used = new Set<string>();

  for (const className of Array.from(classes).sort()) {
    const digest = hashHex(`${salt}:${className}`);
    let length = 6;
    // "f" prefix keeps the result a valid CSS identifier even when the
    // digest itself starts with a character that isn't (a hex digest never
    // starts with a letter outside a-f, and CSS idents can't start with a
    // digit at all).
    let candidate = `f${digest.slice(0, length)}`;
    while (used.has(candidate) && length < digest.length) {
      length += 2;
      candidate = `f${digest.slice(0, length)}`;
    }
    used.add(candidate);
    map.set(className, candidate);
  }

  return map;
}
