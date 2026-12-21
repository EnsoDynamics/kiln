// What the delivery audit found missing from the home screen's lines (Kiln Home Status and
// Navigation AC-ASIDE-01, AC-GROUP-01 to 03, AC-TRACK-03, AC-BRANCH-02, AC-FETCH-03): Set aside on
// a line whose run this home is still starting, a stop recorded after the run completed, each stop
// named as the run's page names its row, a waiting run from an older Kiln, and On origin only and
// Not committed wherever they hold. Real repositories and real records; each run's Kiln as the
// probe reports it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import type { RunProbe } from "../control/client.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import type { PrdRecord } from "../state/records.js";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type HomeItem, type RepositoryScan } from "./scan.js";
import { setAsideRefusal } from "./home.js";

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
const asideFile = () => ({ schemaVersion: 1, repositories: {} });
const scanOf = (repo: string, works: SavedWork[], extra: Partial<Parameters<typeof scanRepository>[0]> = {}) =>
  scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }), setAside: asideFile(), ...extra });
const line = (scan: RepositoryScan, title: string): HomeItem => { const found = scan.items.find(item => item.title === title); expect(found, `${title} in ${JSON.stringify(scan.items.map(item => item.title))}`).toBeDefined(); return found!; };
const at = "2026-11-27T01:00:00Z";
const stop = { kind: "done_check", at, checkedAt: at, checks: [{ name: "Report", passed: false }] };
const stopped = (extra: object = {}) => ({ sessionIds: [], finishedByPerson: false, repositories: {}, stop, ...extra }) as unknown as PrdRecord["phases"][string];
const closed = { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n\n**Closed:** 2026-11-02\n" };
const open = { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n" };
/** A repository whose origin has develop, the shared branch. */
function repository(): string {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  return repo;
}
/** Commits files on a new branch, pushes it, and leaves it only on origin. */
function onOriginBranch(repo: string, branch: string, directory: string, files: Record<string, string>) {
  git(sandbox!, repo, "checkout", "-qb", branch);
  commitFiles(sandbox!, repo, directory, files);
  git(sandbox!, repo, "push", "-q", "origin", branch);
  git(sandbox!, repo, "checkout", "-q", "develop");
  git(sandbox!, repo, "branch", "-qD", branch);
}

// Catches Set aside offered on a line whose run this home is still starting, whose state can't be read yet.
it("offers no Set aside on a line whose run this home is still starting, from the scan, the page's route and the command line (AC-ASIDE-01)", async () => {
  const repo = repository();
  commitFiles(sandbox!, repo, "docs/prds/quiet", { "quiet-prd.md": "# PRD: Quiet\n", ...open });
  commitFiles(sandbox!, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  const prd = record(repo, "docs/prds/quiet", one => { one.startedAt = at; one.settings.featureBranch = "develop"; });
  const source = record(repo, "source-material/boxes", one => {
    delete one.prdDirectory; one.startedAt = at;
    one.origin = { kind: "brief", path: "source-material/boxes", title: "Boxes", files: [], commit: "a".repeat(40), committedAt: at };
  });
  const unreadable = async (): Promise<RunProbe> => ({ state: "unreadable" });
  const scan = await scanOf(repo, [prd, source], { probe: unreadable, starting: () => true });
  for (const title of ["quiet", "Boxes"]) {
    const one = line(scan, title);
    expect([one.group, one.starting, one.canSetAside]).toEqual(["idle", true, false]);
    expect(setAsideRefusal(one)).toBe("Kiln is still starting this run and can't read its state yet; it can't be set aside.");
  }
  // The same runs once their Kiln isn't running can be set aside.
  const quiet = await scanOf(repo, [prd, source]);
  expect(["quiet", "Boxes"].map(title => line(quiet, title).canSetAside)).toEqual([true, true]);
});

// Catches a merge or plan-push stop ignored because the run completed, and a stop at the merge, a plan push or an audit named "This audit".
it("keeps a stop recorded after the run completed under Needs you and names every stop as the run's page names its row (AC-GROUP-01, AC-GROUP-02, AC-TRACK-03)", async () => {
  const repo = repository();
  commitFiles(sandbox!, repo, "docs/prds/pushed", { "pushed-prd.md": "# PRD: Pushed\n", ...closed });
  commitFiles(sandbox!, repo, "docs/prds/audited", { "audited-prd.md": "# PRD: Audited\n", ...open });
  commitFiles(sandbox!, repo, "docs/prds/delivered", { "delivered-prd.md": "# PRD: Delivered\n", ...open });
  git(sandbox!, repo, "checkout", "-qb", "feature/merging");
  commitFiles(sandbox!, repo, "docs/prds/merging", { "merging-prd.md": "# PRD: Merging\n", ...closed });
  git(sandbox!, repo, "checkout", "-q", "develop");
  const merging = record(repo, "docs/prds/merging", one => { one.startedAt = at; one.completedAt = at; one.settings.featureBranch = "feature/merging"; one.phases.merge = stopped(); });
  const pushed = record(repo, "docs/prds/pushed", one => { one.startedAt = at; one.completedAt = at; one.settings.featureBranch = "develop"; one.phases["plan-push-op1"] = stopped(); });
  const audited = record(repo, "docs/prds/audited", one => {
    one.startedAt = at; one.settings.featureBranch = "develop"; one.phases["audit-a1"] = stopped();
    one.completionAudits = { activities: [{ activityId: "a1", kind: "delivery_audit", round: 1, continuationIndex: 1 }] } as unknown as NonNullable<PrdRecord["completionAudits"]>;
  });
  const delivered = record(repo, "docs/prds/delivered", one => { one.startedAt = at; one.settings.featureBranch = "develop"; one.phases.pr = stopped(); });
  const scan = await scanOf(repo, [merging, pushed, audited, delivered]);
  expect(["Merging", "Pushed", "audited", "delivered"].map(title => { const one = line(scan, title); return [one.group, one.state?.kind, one.nextStep?.title]; })).toEqual([
    ["needsYou", "needs_you", "Merge stopped, with 2 of 2 phases built. Kiln couldn't confirm: Report."],
    // Merged into develop, but its plan push stopped: not Finished.
    ["needsYou", "needs_you", "Push the plan stopped, with 2 of 2 phases built. Kiln couldn't confirm: Report."],
    ["needsYou", "needs_you", "Delivery audit stopped, with 1 of 2 phases built. Kiln couldn't confirm: Report."],
    ["needsYou", "needs_you", "Final pull request stopped, with 1 of 2 phases built. Kiln couldn't confirm: Report."],
  ]);
  // A completed run's stale stop on a phase is not a stop after completion: the line is Ready to merge.
  const stale = record(repo, "docs/prds/merging", one => { one.startedAt = at; one.completedAt = at; one.settings.featureBranch = "feature/merging"; one.phases["2"] = stopped(); });
  expect(line(await scanOf(repo, [stale]), "Merging").state?.kind).toBe("ready_to_merge");
});

// Catches a waiting run from a Kiln without the status `line` shown with the moving mark.
it("shows nothing moving on a waiting run from an older Kiln, and the mark on its working one (AC-GROUP-03)", async () => {
  const repo = repository();
  commitFiles(sandbox!, repo, "docs/prds/older", { "older-prd.md": "# PRD: Older\n", ...open });
  const work = record(repo, "docs/prds/older", one => { one.startedAt = at; one.settings.featureBranch = "develop"; });
  const as = (feature: string) => scanOf(repo, [work], { probe: async () => ({ state: "working", feature }) as RunProbe });
  const waiting = line(await as("waiting"), "older");
  expect([waiting.group, waiting.state?.kind, waiting.moving]).toEqual(["workingNow", "working", undefined]);
  const implementing = line(await as("implementing"), "older");
  expect([implementing.group, implementing.moving]).toEqual(["workingNow", true]);
});

// Catches PRD lines read from origin's copy, or from an origin-only branch, with no On origin only.
it("marks On origin only a PRD read from origin's copy of the shared branch with no local copy of it (AC-BRANCH-02, AC-FETCH-03)", async () => {
  const repo = repository();
  commitFiles(sandbox!, repo, "docs/prds/remote", { "remote-prd.md": "# PRD: Remote\n", ...open });
  git(sandbox!, repo, "push", "-q", "origin", "develop");
  git(sandbox!, repo, "checkout", "-qb", "work");
  git(sandbox!, repo, "branch", "-qD", "develop");
  expect(line(await scanOf(repo, []), "Remote").branch).toEqual({ name: "develop", marks: ["origin_only"] });
});

it("marks On origin only a PRD found only on an origin branch where Kiln can't tell the shared branch (AC-BRANCH-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "branch", "-m", "trunk");
  git(sandbox, repo, "push", "-qu", "origin", "trunk");
  git(sandbox, repo, "checkout", "-qb", "feature/far");
  commitFiles(sandbox, repo, "docs/prds/far", { "far-prd.md": "# PRD: Far\n" });
  git(sandbox, repo, "push", "-q", "origin", "feature/far");
  git(sandbox, repo, "checkout", "-q", "trunk");
  git(sandbox, repo, "checkout", "-qb", "feature/near");
  commitFiles(sandbox, repo, "docs/prds/near", { "near-prd.md": "# PRD: Near\n" });
  git(sandbox, repo, "checkout", "-q", "trunk");
  git(sandbox, repo, "branch", "-qD", "feature/far");
  const scan = await scanOf(repo, []);
  expect(scan.sharedBranch).toBeUndefined();
  expect(line(scan, "Far").branch).toEqual({ name: "feature/far", marks: ["origin_only"] });
  expect(line(scan, "Near").branch).toEqual({ name: "feature/near", marks: [] });
});

// Catches a merged line that isn't Finished, merged only on origin's copy, with no mark.
it("marks On origin only a merged line that isn't Finished when only origin's copy shows it merged (AC-BRANCH-02)", async () => {
  const repo = repository();
  commitFiles(sandbox!, repo, "docs/prds/landed", { "landed-prd.md": "# PRD: Landed\n", ...closed });
  git(sandbox!, repo, "push", "-q", "origin", "develop");
  git(sandbox!, repo, "reset", "-q", "--hard", "HEAD~1");
  // Stopped at Needs you, with every phase merged on origin's develop.
  const work = record(repo, "docs/prds/landed", one => { one.startedAt = at; one.settings.featureBranch = "develop"; one.phases["2"] = stopped(); });
  const landed = line(await scanOf(repo, [work]), "landed");
  expect([landed.group, landed.branch]).toEqual(["needsYou", { name: "develop", marks: ["origin_only"] }]);
});

// Catches source material, an intake record and an initiative list on an origin-only branch marked Not committed alone.
it("marks source material, an intake record and an initiative list only on an origin branch both Not committed and On origin only (AC-BRANCH-02, AC-FETCH-03)", async () => {
  const repo = repository();
  commitFiles(sandbox!, repo, "source-material/crates/received", { "notes.txt": "notes\n" });
  git(sandbox!, repo, "push", "-q", "origin", "develop");
  onOriginBranch(repo, "material", "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  onOriginBranch(repo, "intake", "source-material/crates", { "crates-requirements-intake.md": "# Requirements intake: Crates\n" });
  onOriginBranch(repo, "plans", "docs/initiatives/growth", {
    "growth-initiative-prds.md": "# Growth Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Signups](c.md#signups) | None | planned |\n",
    "c.md": "## Signups\n\n**PRD directory, when written:** `docs/prds/signups`\n",
  });
  const scan = await scanOf(repo, []);
  expect(line(scan, "Boxes")).toMatchObject({ group: "notReady", branch: { name: "develop", marks: ["not_committed", "origin_only"] } });
  expect(line(scan, "Crates")).toMatchObject({ group: "notReady", branch: { name: "develop", marks: ["not_committed", "origin_only"] } });
  expect(line(scan, "Growth: Signups")).toMatchObject({ group: "notReady", branch: { name: "develop", marks: ["not_committed", "origin_only"] } });
  // The same on a local branch is on this machine: Not committed alone.
  git(sandbox!, repo, "branch", "-q", "material", "origin/material");
  expect(line(await scanOf(repo, []), "Boxes").branch).toEqual({ name: "develop", marks: ["not_committed"] });
});

// Catches received/ marked Not committed though committed on the local shared branch, and Not committed instead of On origin only when only origin's copy holds it.
it("marks received/ with no intake record by where it actually is (AC-BRANCH-02, AC-FETCH-03)", async () => {
  const repo = repository();
  commitFiles(sandbox!, repo, "source-material/pallets/received", { "notes.txt": "notes\n" });
  git(sandbox!, repo, "push", "-q", "origin", "develop");
  commitFiles(sandbox!, repo, "source-material/bins/received", { "notes.txt": "notes\n" });
  git(sandbox!, repo, "push", "-q", "origin", "develop");
  git(sandbox!, repo, "reset", "-q", "--hard", "HEAD~1");
  const scan = await scanOf(repo, []);
  expect(line(scan, "Pallets")).toMatchObject({ group: "notReady", branch: { name: "develop", marks: [] } });
  expect(line(scan, "Bins")).toMatchObject({ group: "notReady", branch: { name: "develop", marks: ["origin_only"] } });
  // Material only origin's shared copy holds says to bring the local shared branch up to date; the local one doesn't (AC-FETCH-03).
  expect(line(scan, "Bins").nextStep?.title).toBe("Material brought in under received/ is committed on origin's develop only, and its intake record isn't written yet. Bring your local develop up to date, write the record, and this moves up.");
  expect(line(scan, "Pallets").nextStep?.title).not.toMatch(/up to date/);
  // A change in the checkout under the committed folder is Not committed.
  writeFileSync(join(repo, "source-material/pallets/received/more.txt"), "more\n");
  mkdirSync(join(repo, "source-material/bins"), { recursive: true });
  writeFileSync(join(repo, "source-material/bins/draft.md"), "draft\n");
  const changed = await scanOf(repo, []);
  expect(line(changed, "Pallets").branch).toEqual({ name: "develop", marks: ["not_committed"] });
  expect(line(changed, "Bins").branch).toEqual({ name: "develop", marks: ["not_committed", "origin_only"] });
});
