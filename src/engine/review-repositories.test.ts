// What the card says when feedback was to go on to the build and a repository needs something
// (Kiln Start the Build Repositories AC-PLAN-02). The stop itself is proved in
// src/requirements/final-review-build.integration.test.ts. And what a check that failed, or that
// couldn't read one repository, leaves of the last one (AC-LIST-01, AC-SETUP-04).
import { expect, it } from "vitest";
import type { PrdRecord } from "../state/records.js";
import type { RepositoryNeed, ReviewRepository } from "./repository-check.js";
import { feedbackWaits, ReviewRepositories } from "./review-repositories.js";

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

/** The review of a run on an existing branch, whose checks read `rows` as they are then; undefined: the check can't be made. */
function reviewOf(repositories: Partial<PrdRecord["repositories"][number]>[] = []) {
  const state: { rows: ReviewRepository[] | undefined; failures: string[] } = { rows: undefined, failures: [] };
  const record = { repositories, settings: { featureBranch: "prd/customer-returns", bases: {} }, start: { from: "existing", bringUpToDate: false }, requirements: { phase: "final_review" } } as unknown as PrdRecord;
  const review: ReviewRepositories = new ReviewRepositories({ record, ended: () => false, save: () => {}, changed: () => {}, failed: (error) => { state.failures.push(error.message); },
    read: () => state.rows ? Promise.resolve(() => review.take(structuredClone(state.rows!), [], undefined)) : Promise.reject(new Error("The disk is full.")) });
  return { state, record, review };
}
const branchAt = (tip: string, name = "docs") => ({ name, kind: "named" as const, mainCheckoutPath: `/acme/${name}`, github: `acme/${name}`, baseBranch: "develop", hasBranch: true, tip, tipFrom: "local" as const, qualifies: false });

it("has read nothing after a check that failed, so the plan's names stay and a base branch isn't called unknown", async () => {
  const { state, review } = reviewOf();
  await review.check("waited");
  expect([state.failures, review.finished, review.count, review.choiceProblem("docs", "main")]).toEqual([["The disk is full."], false, 1, { kind: "unread", reason: "Kiln hasn’t read its branches yet." }]);
  state.rows = [row("acme-shop")];
  await review.check("waited");
  expect([review.finished, review.choiceProblem("docs", "main")]).toEqual([true, { kind: "unknown" }]);
});

it.each(["preview", "cut"] as const)("pauses a press on a branch that moved since the person last saw it, over a check that couldn't read it (%s)", async (as) => {
  const { state, review } = reviewOf();
  const at = (tip: string) => [row("acme-shop"), { ...row("docs"), [as]: branchAt(tip) }];
  state.rows = at("a".repeat(40));
  await review.check("waited");
  // The page shows a branch Kiln cut itself only once git has a worktree for it, with its uncommitted files.
  expect(review.preview!.repositories.map(one => one.name)).toEqual(as === "preview" ? ["docs"] : []);
  const worktree = { path: "/acme/.worktrees/docs", adopted: true, uncommittedFiles: 2 };
  if (as === "cut") {
    state.rows = [row("acme-shop"), { ...row("docs"), cut: { ...branchAt("a".repeat(40)), worktree } }];
    await review.check("background");
    expect(review.preview!.repositories).toMatchObject([{ name: "docs", worktree }]);
  }
  state.rows = [row("acme-shop"), row("docs", { kind: "origin" })];
  await review.check("waited");
  state.rows = at("b".repeat(40));
  await review.check("press");
  expect(review.paused).toBeDefined();
  // Seen now, the next press goes on.
  await review.check("press");
  expect(review.paused).toBeUndefined();
});

it("never pauses on what a setup that stopped changed itself", async () => {
  const repositories: Partial<PrdRecord["repositories"][number]>[] = [];
  const { state, review } = reviewOf(repositories);
  state.rows = [row("acme-shop"), { ...row("docs"), preview: branchAt("a".repeat(40)) }];
  await review.check("waited");
  repositories.push({ name: "docs", github: "acme/docs", createdBranch: { name: "prd/customer-returns", commit: "b".repeat(40), baseBranch: "develop" } });
  review.showSetUp();
  state.rows = [row("acme-shop"), { ...row("docs"), preview: branchAt("b".repeat(40)) }];
  await review.check("press");
  expect(review.paused).toBeUndefined();
});
