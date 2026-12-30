// What the card says when feedback was to go on to the build and a repository needs something
// (Kiln Start the Build Repositories AC-PLAN-02). The stop itself is proved in
// src/requirements/final-review-build.integration.test.ts. And what a check that failed, or that
// couldn't read one repository, leaves of the last one (AC-LIST-01, AC-SETUP-04).
import { expect, it } from "vitest";
import type { PrdRecord } from "../state/records.js";
import { baseSetAt, type RepositoryNeed, type ReviewRepository } from "./repository-check.js";
import { repositoriesStand } from "./start-card.js";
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
  const state: { rows: ReviewRepository[] | undefined; kept: { name: string; address: string }[]; failures: string[]; reads: number } = { rows: undefined, kept: [], failures: [], reads: 0 };
  const record = { repositories, settings: { featureBranch: "prd/customer-returns", bases: {} }, start: { from: "existing", bringUpToDate: false }, requirements: { phase: "final_review" } } as unknown as PrdRecord;
  const review: ReviewRepositories = new ReviewRepositories({ record, ended: () => false, save: () => {}, changed: () => {}, failed: (error) => { state.failures.push(error.message); },
    read: () => ++state.reads && state.rows ? Promise.resolve(() => review.take(structuredClone(state.rows!), state.kept, undefined)) : Promise.reject(new Error("The disk is full.")) });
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

it("doesn't count a repository an answer has just placed as ready when the check after it fails (AC-CARD-01)", async () => {
  const { state, record, review } = reviewOf();
  state.rows = [row("acme-shop"), row("docs", { kind: "where" })];
  await review.check("waited");
  state.rows = undefined;
  review.showAnswer(review.at("acme/docs")!, "/acme/docs");
  await review.check("waited");
  expect(review.rows.map(one => [one.label, one.unread])).toEqual([["acme-shop", undefined], ["docs", true]]);
  expect(repositoriesStand(review.rows.map(({ baseBranch, needs, unread }) => ({ baseBranch, needs, ...(unread ? { unread } : {}) })))).toBe("2, and Kiln hasn’t checked them yet");
  expect(record.repositories).toEqual([]);
});

it("moves what a stopped setup recorded to the checkout found again, and forgets it for a new clone that holds none of it (AC-HOLD-03)", async () => {
  const stopped = (name: string) => ({ name, github: `acme/${name}`, kind: "named" as const, mainCheckoutPath: `/gone/${name}`, createdBranch: { name: "prd/customer-returns", commit: "a".repeat(40), baseBranch: "develop" } });
  const { state, record, review } = reviewOf([stopped("docs"), stopped("web"), { ...stopped("api"), mainCheckoutPath: "/same/api" }]);
  state.rows = [row("acme-shop"), { ...row("docs"), baseFixed: true, mainCheckoutPath: "/found/docs" }, { ...row("web"), mainCheckoutPath: "/cloned/web" }, { ...row("api"), mainCheckoutPath: "/same/api" }];
  await review.check("waited");
  expect(record.repositories.map(one => [one.name, one.mainCheckoutPath])).toEqual([["docs", "/found/docs"]]);
});

const { addressPath: _reached, ...unreached } = row("docs", { kind: "other" }); void _reached;
it.each([["preview", false], ["cut", false], ["preview", true]] as const)("pauses a press on a branch that moved since the person last saw it, over a check that couldn't read it (%s, its name reaching nothing: %s)", async (as, lost) => {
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
  state.rows = [row("acme-shop"), lost ? unreached : row("docs", { kind: "origin" })];
  state.kept = lost ? [{ name: "docs", address: "acme/docs" }] : [];
  await review.check("waited");
  state.kept = [];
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

it("shows what a session's addition fixed before a check has read it, and leaves the base open where nothing was kept (AC-LIST-03)", async () => {
  const { state, record, review } = reviewOf();
  state.rows = [row("acme-shop"), row("docs", { kind: "base" }), row("api")];
  await review.check("waited");
  const at = (name: string) => { const { baseBranch, baseFixed, baseSet, kind, needs, setUp, unread } = review.at(`acme/${name}`)!; return { base: baseBranch, fixed: baseFixed && baseSetAt({ kind, baseSet }), needs: needs.length, setUp, unread }; };
  const added = (name: string, over = {}) => ({ name, github: `acme/${name}`, kind: "added" as const, mainCheckoutPath: `/acme/${name}`, baseBranch: "main", worktreePath: `/w/${name}`, baseCommit: "a".repeat(40), ...over });
  const createdBranch = { name: "prd/customer-returns", commit: "a".repeat(40), baseBranch: "main" };
  record.repositories.push(added("docs", { setupCompletedAt: "2026-12-27T12:00:00Z" }), added("api", { createdBranch, baseSet: "build_start" }));
  // One the check that has just ended had read before.
  await review.check("background");
  expect([at("docs"), at("api")]).toEqual([{ base: "main", fixed: "session", needs: 0, setUp: true, unread: true }, { base: "main", fixed: "build_start", needs: 0, setUp: false, unread: undefined }]);
  record.repositories.pop();
  review.showAddition("acme/api");
  expect(at("api").fixed).toBe(false);
  // Listed though the plan doesn't name it, once it is set up.
  record.repositories.push(added("extra"));
  review.showAddition("acme/extra");
  expect(review.rows.map(one => one.label)).toEqual(["acme-shop", "docs", "api"]);
  record.repositories.at(-1)!.setupCompletedAt = "2026-12-27T12:00:00Z";
  review.showAddition("acme/extra");
  expect([review.rows.map(one => one.label), at("extra")]).toEqual([["acme-shop", "docs", "api", "extra"], { base: "main", fixed: "session", needs: 0, setUp: true, unread: true }]);
});

it("reads the repositories again in place of a check already running, never of a press's", async () => {
  const { state, review } = reviewOf();
  state.rows = [row("acme-shop"), row("docs")];
  const first = review.check("waited");
  const again = review.recheck();
  expect(review.waiting).toBeTruthy();
  await Promise.all([first, again, review.settled()]);
  const read = state.reads;
  const press = review.check("press");
  await review.recheck();
  await press;
  expect([read, state.reads - read, state.failures]).toEqual([2, 1, []]);
});
