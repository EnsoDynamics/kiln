// The base branch chosen for a repository before Start follows it by its address, whatever Kiln
// calls it as others with its short name come and go (Kiln Start the Build Repositories AC-MERGE-01).

import { describe, expect, it } from "vitest";
import { baseSavedFor, reachedBefore, takeReached } from "./plan-repositories.js";

const acme = { name: "admin", address: "acme/admin" }, labs = { name: "acme-labs+admin", address: "acme-labs/admin" };
const kept = (reachedNames: Record<string, { name: string; address: string }>, bases: Record<string, string>) => ({ reachedNames, settings: { bases } });

describe("what the plan's names reached", () => {
  it("moves a base branch with its repository's name, also when two trade names", () => {
    const record = kept({ admin: { ...acme }, "acme-labs/admin": { ...labs } }, { admin: "main", "acme-labs+admin": "release", web: "develop" });
    const rows = [{ written: ["admin"], name: "acme+admin", address: "ACME/admin" }, { written: ["acme-labs/admin"], name: "admin", address: "acme-labs/admin" }];
    expect(takeReached(record, "product", rows)).toBe(true);
    expect(record.settings.bases).toEqual({ "acme+admin": "main", admin: "release", web: "develop" });
    expect(takeReached(record, "product", rows)).toBe(false);
  });

  it("keeps the choice of one that reaches nothing under its whole path once another takes its name", () => {
    const record = kept({ admin: { ...acme } }, { admin: "main" });
    takeReached(record, "product", [{ written: ["product", "acme-labs/admin"], name: "admin", address: "acme-labs/admin" }]);
    expect(record).toEqual(kept({ admin: { name: "acme+admin", address: "acme/admin" }, "acme-labs/admin": { name: "admin", address: "acme-labs/admin" } }, { "acme+admin": "main" }));
  });

  it("finds a base branch by address, and never gives one saved for another of the same name", () => {
    const record = kept({ admin: acme }, { admin: "main", web: "develop" });
    expect(baseSavedFor(record, { name: "acme+admin", address: "acme/admin" })).toBe("main");
    expect(baseSavedFor(record, { name: "admin", address: "acme-labs/admin" })).toBeUndefined();
    expect(baseSavedFor(record, { name: "web", address: "acme/web" })).toBe("develop");
  });

  it("lists each repository the plan's names last reached once", () => {
    const phases = [{ fileName: "phase-1.md", repositories: ["admin", "acme/admin", "never-found"] }];
    expect(reachedBefore({ admin: acme, "acme/admin": acme, gone: labs }, phases, "product")).toEqual([acme]);
    expect(reachedBefore(undefined, phases, "product")).toEqual([]);
  });
});
