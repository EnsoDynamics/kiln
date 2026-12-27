// What the card says when feedback was to go on to the build and a repository needs something
// (Kiln Start the Build Repositories AC-PLAN-02). The stop itself is proved in
// src/requirements/final-review-build.integration.test.ts.
import { expect, it } from "vitest";
import type { RepositoryNeed, ReviewRepository } from "./repository-check.js";
import { feedbackWaits } from "./review-repositories.js";

const row = (label: string, ...needs: Partial<RepositoryNeed>[]): ReviewRepository => ({ name: label, label, kind: "named", written: [label], addressPath: `acme/${label}`, setUp: false, baseFixed: false, baseBranch: "develop", needs: needs as RepositoryNeed[] });
const listed = [{ address: "acme/acme-shop" }, { address: "Acme/notifications" }];
const taken = { kind: "taken", taken: { branch: "prd/customer-returns" } } as Partial<RepositoryNeed>;

it.each<[string, Partial<RepositoryNeed>, string, string]>([
  ["where", { kind: "where" }, "to know where it is", "to know where notifications is"],
  ["which", { kind: "which" }, "to know which checkout of it to use", "to know which checkout of notifications to use"],
  ["origin", { kind: "origin" }, "to reach its origin", "to reach notifications’s origin"],
  ["base", { kind: "base" }, "its base branch", "notifications’s base branch"],
  ["taken", taken, "the branch name prd/customer-returns free in it", "the branch name prd/customer-returns free in notifications"],
  ["other", { kind: "other" }, "its problem fixed", "notifications’s problem fixed"],
])("says a need of the kind '%s', of a repository the feedback added and of one listed before", (_kind, need, added, before) => {
  expect(feedbackWaits([row("acme-shop"), row("docs", need)], listed)).toBe(`Your feedback is in, and the plan now changes docs too. Kiln needs ${added} first.`);
  expect(feedbackWaits([row("acme-shop"), row("notifications", need)], listed)).toBe(`Your feedback is in. Kiln needs ${before} first.`);
});

it("calls a folder that isn't there new when the plan didn't write its name before", () => {
  const { addressPath: _none, ...missing } = row("missing", { kind: "other" }); void _none;
  expect(feedbackWaits([missing], listed, ["docs"])).toBe("Your feedback is in, and the plan now changes missing too. Kiln needs its problem fixed first.");
  expect(feedbackWaits([missing], listed, ["missing"])).toBe("Your feedback is in. Kiln needs missing’s problem fixed first.");
});

it("names a repository the feedback added before one that already needed something", () => {
  expect(feedbackWaits([row("notifications", { kind: "base" }, taken), row("docs", { kind: "which" })], listed)).toBe("Your feedback is in, and the plan now changes docs too. Kiln needs to know which checkout of it to use first.");
});
