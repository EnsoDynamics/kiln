// What the delivery audit found missing from the home screen's placing and branch marks (Kiln Home
// Status and Navigation AC-GROUP-01, AC-BRANCH-02): a started run in a repository where Kiln can't
// tell the shared branch, judged against its record's base; Not merged on a run from source
// material whose branch holds documents; Not committed on an initiative list whose rows can't be
// read; and source material only in a linked worktree named by that worktree's branch. Real
// repositories and real records.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import type { PrdRecord } from "../state/records.js";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type HomeItem, type RepositoryScan } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

function record(repo: string, path: string, change: (one: PrdRecord) => void): SavedWork {
  const folder = path.split("/").at(-1)!;
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: folder, settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: folder, prdDirectoryFromRoot: path }, undefined) });
  change(one);
  const directory = join(sandbox!.root, "state", folder);
  mkdirSync(directory, { recursive: true });
  return { root: join(sandbox!.root, "state"), directory, record: one, canonical: path, observedAt: new Date().toISOString() };
}
const scanOf = (repo: string, works: SavedWork[]) =>
  scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }), setAside: { schemaVersion: 1, repositories: {} } });
const line = (scan: RepositoryScan, title: string): HomeItem => { const found = scan.items.find(item => item.title === title); expect(found, `${title} in ${JSON.stringify(scan.items.map(item => item.title))}`).toBeDefined(); return found!; };
const at = "2026-11-27T01:00:00Z";
const closed = { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n\n**Closed:** 2026-11-02\n" };
/** A repository whose origin has only `trunk`, with no `origin/HEAD`: Kiln can't tell its shared branch. */
function noSharedRepository(): string {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "branch", "-m", "trunk");
  git(sandbox, repo, "push", "-qu", "origin", "trunk");
  return repo;
}

// Catches a completed run with every phase built sitting under Idle as "Not running", and never reaching Finished once merged, where Kiln can't tell the shared branch.
it("places a started run where Kiln can't tell the shared branch against its record's base: Ready to merge, then Finished once merged (AC-GROUP-01, AC-BRANCH-02)", async () => {
  const repo = noSharedRepository();
  git(sandbox!, repo, "checkout", "-qb", "feature/done");
  commitFiles(sandbox!, repo, "docs/prds/done", { "done-prd.md": "# PRD: Done\n", ...closed });
  // A PRD with no started run, every phase built on its branch: no base to judge it against.
  git(sandbox!, repo, "checkout", "-q", "trunk");
  git(sandbox!, repo, "checkout", "-qb", "feature/lone");
  commitFiles(sandbox!, repo, "docs/prds/lone", { "lone-prd.md": "# PRD: Lone\n", ...closed });
  git(sandbox!, repo, "checkout", "-q", "trunk");
  const work = record(repo, "docs/prds/done", one => { one.startedAt = at; one.completedAt = at; one.settings.featureBranch = "feature/done"; one.settings.baseBranch = "trunk"; });
  const scan = await scanOf(repo, [work]);
  expect(scan.sharedBranch).toBeUndefined();
  const done = line(scan, "Done");
  expect([done.group, done.state?.kind, done.nextStep?.title, done.branch]).toEqual(["needsYou", "ready_to_merge", "Merge feature/done into trunk", { name: "feature/done", marks: ["not_merged"] }]);
  expect([line(scan, "Lone").group, line(scan, "Lone").branch]).toEqual(["idle", { name: "feature/lone", marks: [] }]);
  // Merged into the local base, while another branch carries phase work the base lacks: not merged yet.
  git(sandbox!, repo, "checkout", "-q", "trunk");
  git(sandbox!, repo, "merge", "-q", "--no-ff", "-m", "merge done", "feature/done");
  git(sandbox!, repo, "checkout", "-qb", "feature/more");
  commitFiles(sandbox!, repo, "docs/prds/done", { "phase-3-three.md": "# Phase 3: Three\n" });
  git(sandbox!, repo, "checkout", "-q", "trunk");
  const more = line(await scanOf(repo, [work]), "Done");
  expect(more.group).not.toBe("finished");
  git(sandbox!, repo, "branch", "-qD", "feature/more");
  const local = line(await scanOf(repo, [work]), "Done");
  expect([local.group, local.finished?.sharedBranch]).toEqual(["finished", "trunk"]);
  git(sandbox!, repo, "reset", "-q", "--hard", "HEAD~1");

  // Merged into the base on origin only: Finished, read from origin's copy.
  git(sandbox!, repo, "checkout", "-q", "trunk");
  git(sandbox!, repo, "merge", "-q", "--no-ff", "-m", "merge done", "feature/done");
  git(sandbox!, repo, "push", "-q", "origin", "trunk");
  git(sandbox!, repo, "reset", "-q", "--hard", "HEAD~1");
  git(sandbox!, repo, "branch", "-qD", "feature/done");
  const merged = line(await scanOf(repo, [work]), "Done");
  expect([merged.group, merged.finished?.sharedBranch, merged.finished?.phases, merged.branch]).toEqual(["finished", "trunk", 2, undefined]);
  // A new open phase on the recorded base makes the completed run Idle again. It still names the branch it reads.
  git(sandbox!, repo, "merge", "-q", "--ff-only", "origin/trunk");
  commitFiles(sandbox!, repo, "docs/prds/done", { "phase-3-three.md": "# Phase 3: Three\n" });
  git(sandbox!, repo, "push", "-q", "origin", "trunk");
  expect(line(await scanOf(repo, [work]), "Done")).toMatchObject({ group: "idle", branch: { name: "trunk", marks: [] }, lastChanged: expect.any(String) });
});

// Catches the only line for a run from source material naming its unmerged branch with no Not merged when a Draft PRD session committed documents there.
it("marks Not merged a run from source material whose branch holds documents its base lacks, with or without a shared branch known (AC-BRANCH-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitFiles(sandbox, repo, "source-material/tags", { "tags-brief.md": "# Brief: Tags\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "checkout", "-qb", "prd/boxes");
  commitFiles(sandbox, repo, "docs/prds/boxes", { "boxes-prd.md": "# PRD: Boxes\n" });
  git(sandbox, repo, "checkout", "-q", "develop");
  // A run whose branch exists and holds no documents yet.
  git(sandbox, repo, "branch", "-q", "prd/tags");
  const fromSource = (folder: string) => record(repo, `source-material/${folder}`, one => {
    delete one.prdDirectory; one.startedAt = at; one.settings.featureBranch = `prd/${folder}`; one.settings.baseBranch = "develop";
    one.origin = { kind: "brief", path: `source-material/${folder}`, title: folder, files: [], commit: "a".repeat(40), committedAt: at };
    // Set up in this repository, as a run that drafted a PRD is.
    one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, baseBranch: "develop", worktreePath: join(sandbox!.root, folder), setupCompletedAt: at }] as unknown as PrdRecord["repositories"];
  });
  const works = [fromSource("boxes"), fromSource("tags")];
  const scan = await scanOf(repo, works);
  expect(scan.sharedBranch).toBe("develop");
  expect(line(scan, "boxes").branch).toEqual({ name: "prd/boxes", marks: ["not_merged"] });
  expect(line(scan, "tags").branch).toEqual({ name: "prd/tags", marks: [] });
  // The run's line is the only one for the work: the drafted PRD isn't listed again.
  expect(scan.items.filter(item => item.where.startsWith("docs/prds/boxes"))).toEqual([]);

  // Where Kiln can't tell the shared branch, the run's record's base decides it.
  git(sandbox, repo, "branch", "-m", "develop", "trunk");
  git(sandbox, repo, "push", "-q", "origin", "trunk");
  git(sandbox, join(sandbox.root, "shop.git"), "symbolic-ref", "HEAD", "refs/heads/trunk");
  git(sandbox, repo, "push", "-q", "origin", ":develop");
  for (const work of works) work.record.settings.baseBranch = "trunk";
  const unplaced = await scanOf(repo, works);
  expect(unplaced.sharedBranch).toBeUndefined();
  expect(line(unplaced, "boxes").branch).toEqual({ name: "prd/boxes", marks: ["not_merged"] });
  expect(line(unplaced, "tags").branch).toEqual({ name: "prd/tags", marks: [] });
  expect(unplaced.items.filter(item => item.where.startsWith("docs/prds/boxes"))).toEqual([]);
});

// Catches an initiative list on the local shared branch whose rows can't be read carrying no Not committed while it has changes not committed.
it("marks Not committed an initiative list whose rows can't be read when it has changes not committed on the shared branch (AC-BRANCH-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const list = "# Growth Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Signups](c.md#signups) | None | planned |\n";
  commitFiles(sandbox, repo, "docs/initiatives/growth", { "growth-initiative-prds.md": list });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const clean = line(await scanOf(repo, []), "Growth");
  expect([clean.group, clean.branch, clean.kind]).toEqual(["notReady", { name: "develop", marks: [] }, "planned_prd"]);
  // Its reason gives the line's own sentence and what would move it (Kiln Home Why Is This Here AC-WHY-04, AC-WHY-05, Not ready yet row).
  const unreadable = { because: "Commit the planned PRD contracts file docs/initiatives/growth/c.md on the shared branch.", facts: ["It's in docs/initiatives/growth/.", "Kiln can't read the planned PRDs docs/initiatives/growth/growth-initiative-prds.md lists, on develop."],
    move: "Kiln shows its planned PRDs once docs/initiatives/growth/growth-initiative-prds.md and what it links can be read on develop.", sharedBranch: "develop" };
  expect(clean.why).toEqual(unreadable);
  writeFileSync(join(repo, "docs/initiatives/growth/growth-initiative-prds.md"), `${list}| 2 | [Referrals](c.md#referrals) | None | planned |\n`);
  const changed = line(await scanOf(repo, []), "Growth");
  expect([changed.group, changed.branch]).toEqual(["notReady", { name: "develop", marks: ["not_committed"] }]);
  // The line is the list whose rows can't be read, not its readable sibling's.
  expect(changed.nextStep?.title).toBe("Commit the planned PRD contracts file docs/initiatives/growth/c.md on the shared branch. Its planned PRDs appear once it is.");
  expect(changed.why).toEqual(unreadable);
});

// Catches source material only in a linked worktree named by the main checkout's branch where Kiln can't tell the shared branch.
it("names source material on disk only in a linked worktree by that worktree's branch where Kiln can't tell the shared branch (AC-BRANCH-02)", async () => {
  const repo = noSharedRepository();
  const side = join(sandbox!.root, "side");
  git(sandbox!, repo, "worktree", "add", "-q", "-b", "brief/side", side);
  mkdirSync(join(side, "source-material", "crates"), { recursive: true });
  writeFileSync(join(side, "source-material", "crates", "crates-brief.md"), "# Brief: Crates\n");
  mkdirSync(join(repo, "source-material", "loose"), { recursive: true });
  writeFileSync(join(repo, "source-material", "loose", "loose-brief.md"), "# Brief: Loose\n");
  const scan = await scanOf(repo, []);
  expect(scan.sharedBranch).toBeUndefined();
  expect(line(scan, "Crates")).toMatchObject({ kind: "brief", branch: { name: "brief/side", marks: ["not_committed"] } });
  // In the main checkout, the checkout's own branch.
  expect(line(scan, "Loose").branch).toEqual({ name: "trunk", marks: ["not_committed"] });
});

it("uses detached HEAD and its document commit for source material that exists only in a detached checkout (AC-FACTS-01, AC-RECENT-02)", async () => {
  const repo = noSharedRepository();
  commitFiles(sandbox!, repo, "source-material/crates", { "notes.md": "Notes on trunk, without the intake record.\n" });
  const side = join(sandbox!.root, "side");
  git(sandbox!, repo, "worktree", "add", "-q", "--detach", side, "HEAD");
  sandbox!.env.GIT_COMMITTER_DATE = at;
  commitFiles(sandbox!, side, "source-material/crates", { "crates-requirements-intake.md": "# Requirements intake: Crates\n" });
  commitFiles(sandbox!, side, "source-material/photos", { "photos.md": "# Notes\n" });
  const scanned = await scanOf(repo, []);
  const branch = { name: "Detached HEAD", marks: ["not_committed"] };
  expect(line(scanned, "Crates")).toMatchObject({ branch, kind: "intake", lastChanged: new Date(at).toISOString() });
  expect(line(scanned, "Photos")).toMatchObject({ branch, unstartable: { files: ["photos.md"] }, lastChanged: new Date(at).toISOString() });
});
