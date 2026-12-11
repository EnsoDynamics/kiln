// How a landing commit's own subject and parents say it reached the shared branch (Kiln Home Next Step
// AC-FIN-01, AC-FIN-02), and which merges brought the shared branch into another line.

import { expect, it } from "vitest";
import { classify, importsShared } from "./landing.js";

// Catches a pull request read from a non-merge "Merge pull request" subject, a squash number taken from a merge,
// and a hand-written merge claimed as a known local merge.
it("reads a pull request from GitHub's merge or squash subject, and tells Git's own merges from others", () => {
  expect(classify("Merge pull request #36 from EnsoDynamics/feature/kiln-optional-implementation-steps", 2)).toEqual({ kind: "pull_request", number: 36 });
  expect(classify("feat(returns): customers start a return (#12)", 1)).toEqual({ kind: "pull_request", number: 12 });
  expect(classify("Merge branch 'feature/kiln-start-uncommitted-files' into develop", 2)).toEqual({ kind: "local_merge" });
  expect(classify("Merge remote-tracking branch 'origin/feature/x' into develop", 2)).toEqual({ kind: "local_merge" });
  expect(classify("Merge feature/coupons", 2)).toEqual({ kind: "merge" });
  expect(classify("fix(preparation): resolve split prerequisites", 1)).toEqual({ kind: "commit" });
  expect(classify("Merge pull request #4 from a/b", 1)).toEqual({ kind: "commit" });
});

it("knows a merge that brought the shared branch into another line by Git's own words", () => {
  expect(importsShared("Merge remote-tracking branch 'origin/develop' into fix/kiln-home-startup-line", "develop")).toBe(true);
  expect(importsShared("Merge branch 'develop' into feature/x", "develop")).toBe(true);
  expect(importsShared("Merge origin/develop into feature/kiln-accounts-and-usage", "develop")).toBe(true);
  expect(importsShared("Merge branch 'feature/x' into develop", "develop")).toBe(false);
  expect(importsShared("Merge pull request #31 from o/develop-tools", "develop")).toBe(false);
});
