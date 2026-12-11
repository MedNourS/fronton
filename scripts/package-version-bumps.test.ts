import { describe, expect, it } from "bun:test";
import { packagesWithVersionChanges } from "./package-version-bumps";

describe("packagesWithVersionChanges", () => {
  it("only selects packages whose manifest version changed", () => {
    expect(
      packagesWithVersionChanges(
        { fronton: "0.4.0", "create-fronton": "0.10.0" },
        { fronton: "0.4.0", "create-fronton": "0.11.0" }
      )
    ).toEqual(["create-fronton"]);
  });

  it("selects both packages when both versions changed", () => {
    expect(
      packagesWithVersionChanges(
        { fronton: "0.4.0", "create-fronton": "0.10.0" },
        { fronton: "0.5.0", "create-fronton": "0.11.0" }
      )
    ).toEqual(["fronton", "create-fronton"]);
  });

  it("does not publish when neither version changed", () => {
    expect(
      packagesWithVersionChanges(
        { fronton: "0.4.0", "create-fronton": "0.10.0" },
        { fronton: "0.4.0", "create-fronton": "0.10.0" }
      )
    ).toEqual([]);
  });
});
