// Where a Finished line's work reached the shared branch (Kiln Home Next Step AC-FIN-01, AC-FIN-02, AC-READ-03,
// PHASE-002): the pull request, local merge or commit that brought the build, or a plan's final cancellation,
// and its date. Real repositories with a GitHub origin, read by the real scan and the real landing search.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { findLanding } from "./landing.js";
import { scanRepository } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const prd = (title: string, header = "") => `# PRD: ${title}\n\n${header}## Summary\n\n${title} work.\n`;
const phase = (id: string, line = "") => `# Phase ${id}: Part ${id}\n\n${line}## Acceptance criteria covered\nAC-X-01\n`;
const closed = (id: string) => phase(id, "**Closed:** 2026-11-01\n\n");
const cancelled = (id: string) => phase(id, "**Cancelled:** 2026-11-02\n\n");

/** Writes files under `directory` and commits them with `message` at `date`; returns the commit. */
function commitAt(repo: string, directory: string, files: Record<string, string>, date: string, message = `change ${directory}`): string {
  mkdirSync(join(repo, directory), { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(repo, directory, name), content);
  const env = { ...sandbox!.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  execFileSync("git", ["add", "-A"], { cwd: repo, env });
  execFileSync("git", ["commit", "-q", "-m", message], { cwd: repo, env });
  return head(repo);
}
/** Merges `branch` into the branch checked out with `--no-ff` and `message` at `date`; returns the merge. */
function mergeAt(repo: string, branch: string, message: string, date: string): string {
  execFileSync("git", ["merge", "-q", "--no-ff", "-m", message, branch], { cwd: repo, env: { ...sandbox!.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  return head(repo);
}
const head = (repo: string) => git(sandbox!, repo, "rev-parse", "HEAD").trim();

// Catches a Finished line dated or linked by the last commit to touch its documents rather than the one that delivered
// its build, a pull request missed, a direct commit called a merge, a repaired closure dated by the repair, and a plan
// cancelled in full with no reference.
it("links each Finished line to the pull request, merge or commit that brought its build or cancellation to the shared branch", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "shop");
  const repo = createRepository(sandbox, "shop", origin.url);

  // Returns: two phases closed on a branch merged by pull request #36, a later edit on develop to its PRD.
  commitAt(repo, "docs/changes/returns", { "returns-prd.md": prd("Returns"), "phase-1-part.md": phase("1"), "phase-2-part.md": phase("2") }, "2026-11-01T10:00:00Z");
  git(sandbox, repo, "switch", "-qc", "feature/returns");
  commitAt(repo, "docs/changes/returns", { "phase-1-part.md": closed("1") }, "2026-11-02T10:00:00Z");
  commitAt(repo, "docs/changes/returns", { "phase-2-part.md": closed("2") }, "2026-11-03T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  const pull36 = mergeAt(repo, "feature/returns", "Merge pull request #36 from acme/feature/returns", "2026-11-04T10:00:00Z");
  commitAt(repo, "docs/changes/returns", { "returns-prd.md": prd("Returns", "**Superseded in part by:** later\n\n") }, "2026-11-20T10:00:00Z");

  // Coupons: built whole on a branch merged on the machine; its Closed line was left out and restored later on develop,
  // linking the historical merge, so the restoring commit is not the delivery.
  commitAt(repo, "docs/changes/coupons", { "coupons-prd.md": prd("Coupons") }, "2026-11-05T10:00:00Z");
  git(sandbox, repo, "switch", "-qc", "feature/coupons");
  commitAt(repo, "src", { "coupons.ts": "export {};\n" }, "2026-11-06T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  const couponsMerge = mergeAt(repo, "feature/coupons", "Merge branch 'feature/coupons' into develop", "2026-11-07T10:00:00Z");
  commitAt(repo, "docs/changes/coupons", { "coupons-prd.md": prd("Coupons", `**Closed:** 2026-11-06 · [landed in ${couponsMerge.slice(0, 8)}](https://github.com/acme/shop/commit/${couponsMerge.slice(0, 8)})\n\n`) }, "2026-12-01T10:00:00Z");

  // Labels: closed straight on develop, then a pull request for other work carries it forward.
  commitAt(repo, "docs/changes/labels", { "labels-prd.md": prd("Labels"), "phase-1-part.md": phase("1") }, "2026-11-08T10:00:00Z");
  const labelsClosed = commitAt(repo, "docs/changes/labels", { "phase-1-part.md": closed("1") }, "2026-11-09T10:00:00Z");
  git(sandbox, repo, "switch", "-qc", "feature/other");
  commitAt(repo, "src", { "other.ts": "export {};\n" }, "2026-11-10T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  mergeAt(repo, "feature/other", "Merge pull request #40 from acme/feature/other", "2026-11-11T10:00:00Z");

  // Slips: every phase cancelled on a branch, before any was built, and merged by pull request #41 (PHASE-002).
  commitAt(repo, "docs/changes/slips", { "slips-prd.md": prd("Slips"), "phase-1-part.md": phase("1"), "phase-2-part.md": phase("2") }, "2026-11-12T10:00:00Z");
  git(sandbox, repo, "switch", "-qc", "feature/slips");
  commitAt(repo, "docs/changes/slips", { "phase-1-part.md": cancelled("1") }, "2026-11-13T10:00:00Z");
  commitAt(repo, "docs/changes/slips", { "phase-2-part.md": cancelled("2") }, "2026-11-14T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  const pull41 = mergeAt(repo, "feature/slips", "Merge pull request #41 from acme/feature/slips", "2026-11-15T10:00:00Z");

  // Dropped: a plan first recorded with every phase already cancelled, committed straight on develop.
  const dropped = commitAt(repo, "docs/changes/dropped", { "dropped-prd.md": prd("Dropped"), "phase-1-part.md": cancelled("1") }, "2026-11-16T10:00:00Z");

  // Lending: one phase built straight on develop, its other phase cancelled later by pull request: the build is the anchor.
  commitAt(repo, "docs/changes/lending", { "lending-prd.md": prd("Lending"), "phase-1-part.md": phase("1"), "phase-2-part.md": phase("2") }, "2026-11-17T10:00:00Z");
  const lendingBuilt = commitAt(repo, "docs/changes/lending", { "phase-1-part.md": closed("1") }, "2026-11-18T10:00:00Z", "feat(lending): build phase 1");
  git(sandbox, repo, "switch", "-qc", "feature/lending-cancel");
  commitAt(repo, "docs/changes/lending", { "phase-2-part.md": cancelled("2") }, "2026-11-19T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  mergeAt(repo, "feature/lending-cancel", "Merge pull request #42 from acme/feature/lending-cancel", "2026-11-21T10:00:00Z");
  git(sandbox, repo, "push", "-qu", "origin", "develop");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const finished = (title: string) => scan.items.find(item => item.title === title)?.finished;
  const at = (iso: string | undefined) => iso && new Date(iso).toISOString();
  const base = "https://github.com/acme/shop";

  expect(finished("Returns")).toMatchObject({ build: "phased", phases: 2, sharedBranch: "develop", landing: { subject: "build", kind: "pull_request", number: 36, commit: pull36, url: `${base}/pull/36` } });
  expect(at(finished("Returns")?.landedAt)).toBe("2026-11-04T10:00:00.000Z");
  expect(finished("Coupons")).toMatchObject({ build: "whole", phases: 0, landing: { subject: "build", kind: "local_merge", commit: couponsMerge, url: `${base}/commit/${couponsMerge}` } });
  expect(at(finished("Coupons")?.landedAt)).toBe("2026-11-07T10:00:00.000Z");
  expect(finished("Labels")).toMatchObject({ landing: { kind: "commit", commit: labelsClosed, url: `${base}/commit/${labelsClosed}` } });
  expect(at(finished("Labels")?.landedAt)).toBe("2026-11-09T10:00:00.000Z");
  expect(finished("Slips")).toMatchObject({ phases: 0, cancelled: 2, landing: { subject: "cancellation", kind: "pull_request", number: 41, commit: pull41 } });
  expect(at(finished("Slips")?.landedAt)).toBe("2026-11-15T10:00:00.000Z");
  expect(finished("Dropped")).toMatchObject({ phases: 0, cancelled: 1, landing: { subject: "cancellation", kind: "commit", commit: dropped } });
  expect(finished("Lending")).toMatchObject({ phases: 1, cancelled: 1, landing: { subject: "build", kind: "commit", commit: lendingBuilt } });
  expect(at(finished("Lending")?.landedAt)).toBe("2026-11-18T10:00:00.000Z");
});

// Catches finished or cancelled work credited to a later change that only carried it: a merge of a branch cut before the cancellation,
// or a move of its folder or of a closed phase document.
it("keeps the pull request that delivered or cancelled the work after an older branch merges and after its documents move (Kiln Home Find Your Work AC-FINISHED-01)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createGithubOrigin(sandbox, "acme", "shop").url);
  const switchTo = (...args: string[]) => git(sandbox!, repo, "switch", "-q", ...args);
  const pull = (branch: string, number: number, date: string) => { switchTo("develop"); return mergeAt(repo, branch, `Merge pull request #${number} from acme/${branch}`, date); };
  const move = (from: string, to: string, date: string, edit = () => undefined as void) => { mkdirSync(join(repo, to, ".."), { recursive: true }); git(sandbox!, repo, "mv", from, to); edit(); return commitAt(repo, "src", {}, date, `move ${from}`); };
  // Enough text that a move with an edit still reads as a move, as a real document has.
  const body = "\nWhat the phase builds, in some detail.\n".repeat(10);

  // Slips: cancelled whole by #41; a branch cut before that edits the PRD and is merged by #45.
  commitAt(repo, "docs/changes/slips", { "slips-prd.md": prd("Slips"), "phase-1-part.md": phase("1"), "phase-2-part.md": phase("2") }, "2026-11-01T10:00:00Z");
  switchTo("-c", "older");
  commitAt(repo, "docs/changes/slips", { "slips-prd.md": prd("Slips", "An older edit.\n\n") }, "2026-11-02T10:00:00Z");
  switchTo("-c", "cancel-slips", "develop");
  commitAt(repo, "docs/changes/slips", { "phase-1-part.md": cancelled("1"), "phase-2-part.md": cancelled("2") }, "2026-11-03T10:00:00Z");
  const pull41 = pull("cancel-slips", 41, "2026-11-04T10:00:00Z");
  pull("older", 45, "2026-11-09T10:00:00Z");

  // Returns: built by #12, its phase document renamed on develop, then its whole folder moved by #50.
  commitAt(repo, "docs/changes/returns", { "returns-prd.md": prd("Returns") + body, "phase-1-part.md": phase("1") + body }, "2026-11-10T10:00:00Z");
  switchTo("-c", "build-returns");
  commitAt(repo, "docs/changes/returns", { "phase-1-part.md": closed("1") + body }, "2026-11-11T10:00:00Z");
  const pull12 = pull("build-returns", 12, "2026-11-12T10:00:00Z");
  move("docs/changes/returns/phase-1-part.md", "docs/changes/returns/phase-1-labels.md", "2026-11-13T10:00:00Z");
  switchTo("-c", "move-returns");
  move("docs/changes/returns", "docs/prds/refunds", "2026-11-14T10:00:00Z", () => { git(sandbox!, repo, "mv", "docs/prds/refunds/returns-prd.md", "docs/prds/refunds/refunds-prd.md"); });
  pull("move-returns", 50, "2026-11-15T10:00:00Z");

  // Labels: moved on a branch cut while its phase was open, and closed under the old name by #13 before that branch merged.
  commitAt(repo, "docs/changes/labels", { "labels-prd.md": prd("Labels") + body, "phase-1-part.md": phase("1") + body }, "2026-11-16T10:00:00Z");
  switchTo("-c", "move-labels");
  move("docs/changes/labels", "docs/prds/labels", "2026-11-17T10:00:00Z");
  switchTo("-c", "build-labels", "develop");
  commitAt(repo, "docs/changes/labels", { "phase-1-part.md": closed("1") + body }, "2026-11-18T10:00:00Z");
  const pull13 = pull("build-labels", 13, "2026-11-19T10:00:00Z");
  pull("move-labels", 51, "2026-11-20T10:00:00Z");

  // Coupons: built whole by #14, then moved. Dropped: cancelled whole by #15, moved away and back.
  commitAt(repo, "docs/changes/coupons", { "coupons-prd.md": prd("Coupons") + body }, "2026-11-21T10:00:00Z");
  commitAt(repo, "docs/changes/dropped", { "dropped-prd.md": prd("Dropped") + body, "phase-1-part.md": phase("1") + body }, "2026-11-21T11:00:00Z");
  switchTo("-c", "build-coupons");
  commitAt(repo, "docs/changes/coupons", { "coupons-prd.md": prd("Coupons", "**Closed:** 2026-11-22\n\n") + body }, "2026-11-22T10:00:00Z");
  const pull14 = pull("build-coupons", 14, "2026-11-23T10:00:00Z");
  switchTo("-c", "cancel-dropped");
  commitAt(repo, "docs/changes/dropped", { "phase-1-part.md": cancelled("1") + body }, "2026-11-24T10:00:00Z");
  const pull15 = pull("cancel-dropped", 15, "2026-11-25T10:00:00Z");
  move("docs/changes/coupons", "docs/prds/coupons", "2026-11-26T10:00:00Z");
  move("docs/changes/dropped", "docs/prds/dropped", "2026-11-27T10:00:00Z");
  move("docs/prds/dropped", "docs/changes/dropped", "2026-11-28T10:00:00Z");

  // Tags: closed by the commit that moved it, which is where its build landed.
  commitAt(repo, "docs/changes/tags", { "tags-prd.md": prd("Tags") + body, "phase-1-part.md": phase("1") + body }, "2026-11-29T10:00:00Z");
  const tags = move("docs/changes/tags", "docs/prds/tags", "2026-11-30T10:00:00Z", () => writeFileSync(join(repo, "docs/prds/tags/phase-1-part.md"), closed("1") + body));

  // Vans: moved on a branch cut while its phase was open, and cancelled under the old name by #17 before that branch merged.
  commitAt(repo, "docs/changes/vans", { "vans-prd.md": prd("Vans") + body, "phase-1-part.md": phase("1") + body }, "2026-12-05T10:00:00Z");
  switchTo("-c", "move-vans");
  move("docs/changes/vans", "docs/prds/vans", "2026-12-06T10:00:00Z");
  switchTo("-c", "cancel-vans", "develop");
  commitAt(repo, "docs/changes/vans", { "phase-1-part.md": cancelled("1") + body }, "2026-12-07T10:00:00Z");
  const pull17 = pull("cancel-vans", 17, "2026-12-08T10:00:00Z");
  pull("move-vans", 52, "2026-12-09T10:00:00Z");

  // Stamps: closed in the merge commit itself, and its Closed line edited later.
  commitAt(repo, "docs/changes/stamps", { "stamps-prd.md": prd("Stamps"), "phase-1-part.md": phase("1") }, "2026-12-01T10:00:00Z");
  switchTo("-c", "build-stamps");
  commitAt(repo, "src", { "stamps.ts": "export {};\n" }, "2026-12-02T10:00:00Z");
  switchTo("develop");
  git(sandbox, repo, "merge", "-q", "--no-ff", "--no-commit", "build-stamps");
  const stamps = commitAt(repo, "docs/changes/stamps", { "phase-1-part.md": closed("1") }, "2026-12-03T10:00:00Z", "Merge pull request #16 from acme/build-stamps");
  commitAt(repo, "docs/changes/stamps", { "phase-1-part.md": closed("1").replace("2026-11-01", "2026-12-03") }, "2026-12-04T10:00:00Z");
  git(sandbox, repo, "push", "-qu", "origin", "develop");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const at = (day: string) => `2026-${day}T10:00:00.000Z`;
  const landed = Object.fromEntries(scan.items.map(item => [item.title, [item.finished?.landing?.subject, item.finished?.landing?.number, item.finished?.landing?.commit, item.finished?.landedAt && new Date(item.finished.landedAt).toISOString()]]));
  expect(landed).toEqual({
    Slips: ["cancellation", 41, pull41, at("11-04")], Returns: ["build", 12, pull12, at("11-12")], Labels: ["build", 13, pull13, at("11-19")], Coupons: ["build", 14, pull14, at("11-23")], Dropped: ["cancellation", 15, pull15, at("11-25")], Tags: ["build", undefined, tags, at("11-30")], Stamps: ["build", 16, stamps, at("12-03")], Vans: ["cancellation", 17, pull17, at("12-08")],
  });
});

// Catches a build credited to the merge that brought develop into a branch later fast-forwarded onto develop, a squash
// pull request missed, a hand-written merge claimed as Git's own, a saved pull request from another repository trusted,
// and work not on the shared branch given a landing.
it("follows the shared branch through a merge that brought it into a fast-forwarded line, and reads squash subjects and saved pull requests", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop");
  const env = { git: "git", env: sandbox.env };
  // Work merged by pull request #5 while a fix branch was open.
  git(sandbox, repo, "switch", "-qc", "fix/startup");
  const fix = commitAt(repo, "src", { "fix.ts": "export {};\n" }, "2026-11-01T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "switch", "-qc", "feature/a");
  const built = commitAt(repo, "src", { "a.ts": "export {};\n" }, "2026-11-02T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  const pull5 = mergeAt(repo, "feature/a", "Merge pull request #5 from acme/feature/a", "2026-11-03T10:00:00Z");
  // The fix branch takes develop in, and develop is fast-forwarded onto it.
  git(sandbox, repo, "switch", "-q", "fix/startup");
  const reverse = mergeAt(repo, "develop", "Merge remote-tracking branch 'origin/develop' into fix/startup", "2026-11-04T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "merge", "-q", "--ff-only", "fix/startup");
  // A squash merge, and a merge with a subject of its own.
  const squash = commitAt(repo, "src", { "b.ts": "export {};\n" }, "2026-11-05T10:00:00Z", "feat(b): add b (#7)");
  git(sandbox, repo, "switch", "-qc", "feature/c");
  const built3 = commitAt(repo, "src", { "c.ts": "export {};\n" }, "2026-11-06T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  const custom = mergeAt(repo, "feature/c", "Bring in feature c", "2026-11-07T10:00:00Z");
  git(sandbox, repo, "switch", "-qc", "feature/unmerged");
  const unmerged = commitAt(repo, "src", { "d.ts": "export {};\n" }, "2026-11-08T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  const tip = head(repo);
  const github = { owner: "acme", name: "shop" };
  const land = (anchors: string[], receipts = []) => findLanding({ git: env, cwd: repo, tip, shared: "develop", anchors, subject: "build", github, receipts });

  expect((await land([built]))?.landing).toMatchObject({ kind: "pull_request", number: 5, commit: pull5 });
  // A short SHA, as a Closed line's link gives one, is the same anchor.
  expect((await land([fix.slice(0, 8)]))?.landing).toMatchObject({ kind: "commit", commit: fix });
  // The fix itself reached develop by the fast-forward: its own commit, with no pull request recorded.
  expect((await land([fix]))?.landing).toMatchObject({ kind: "commit", commit: fix });
  expect((await land([reverse]))?.landing).toMatchObject({ commit: reverse });
  expect((await land([squash]))?.landing).toMatchObject({ kind: "pull_request", number: 7, url: "https://github.com/acme/shop/pull/7" });
  expect((await land([built3]))?.landing).toMatchObject({ kind: "merge", commit: custom });
  // The newest landing of several anchors is the line's.
  expect((await land([built, squash]))?.landing).toMatchObject({ commit: squash });
  expect(await land([unmerged])).toBeUndefined();
  // A saved pull request for this origin names the pull request a commit came by; one from another repository doesn't.
  const saved = (url: string) => findLanding({ git: env, cwd: repo, tip, shared: "develop", anchors: [fix], subject: "build", github, receipts: [{ kind: "pull_request", commit: fix, number: 9, url }] });
  expect((await saved("https://github.com/acme/shop/pull/9"))?.landing).toMatchObject({ kind: "pull_request", number: 9, url: "https://github.com/acme/shop/pull/9" });
  expect((await saved("https://github.com/other/shop/pull/9"))?.landing).toMatchObject({ kind: "commit" });
  // With no GitHub origin the reference has no address.
  expect((await findLanding({ git: env, cwd: repo, tip, shared: "develop", anchors: [built], subject: "build" }))?.landing).not.toHaveProperty("url");
});
