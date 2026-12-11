import { execFileSync } from "node:child_process";

export const PUBLISHABLE_PACKAGES = ["fronton", "create-fronton"] as const;

export type PublishablePackage = (typeof PUBLISHABLE_PACKAGES)[number];

export function packagesWithVersionChanges(
  before: Partial<Record<PublishablePackage, string>>,
  after: Partial<Record<PublishablePackage, string>>
): PublishablePackage[] {
  return PUBLISHABLE_PACKAGES.filter((name) => {
    const currentVersion = after[name];
    return currentVersion !== undefined && currentVersion !== before[name];
  });
}

function packageVersionsAt(revision: string): Record<PublishablePackage, string> {
  return Object.fromEntries(
    PUBLISHABLE_PACKAGES.map((name) => {
      const contents = execFileSync(
        "git",
        ["show", `${revision}:packages/${name}/package.json`],
        { encoding: "utf-8" }
      );
      const manifest: unknown = JSON.parse(contents);
      if (typeof manifest !== "object" || manifest === null || !("version" in manifest) || typeof manifest.version !== "string") {
        throw new Error(`packages/${name}/package.json at ${revision} has no string version.`);
      }
      return [name, manifest.version];
    })
  ) as Record<PublishablePackage, string>;
}

if (import.meta.main) {
  const [, , beforeRevision, afterRevision] = process.argv;
  if (!beforeRevision || !afterRevision) {
    throw new Error("Usage: bun scripts/package-version-bumps.ts <before-revision> <after-revision>");
  }

  const before = /^0+$/.test(beforeRevision) ? {} : packageVersionsAt(beforeRevision);
  const after = packageVersionsAt(afterRevision);
  console.log(JSON.stringify(packagesWithVersionChanges(before, after)));
}
