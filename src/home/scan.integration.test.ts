// AC-HOME-13's rows that depend on Kiln's own records and on Git alone (Kiln Requirements Stages
// AC-HOME-02 to 05, 12, 13): a real repository, real records, and each run's Kiln as the probe
// reports it. The live probe uses the same authenticated controller route as `kiln status`.

import { readFileSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { probeRun, runStateOf } from "../control/client.js";
import { readWork, type SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newRequirements } from "../requirements/stages.js";
import { newPrdRecord } from "../state/new-record.js";
import { stateRoot, writeJsonAtomically } from "../state/state-files.js";
import { processStartTime } from "../platform/process-start-time.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, waitFor } from "../test-support/engine-harness.js";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, sameInstant, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type RepositoryScan } from "./scan.js";
import type { Group } from "./place.js";
import { inspectSource } from "../requirements/source.js";
import type { PrdRecord } from "../state/records.js";
import { stageNames, statuses } from "../test-support/home-track.js";
import { holding } from "../test-support/holds.js";

const of = (scan: RepositoryScan, ...groups: Group[]) => scan.items.filter(item => groups.includes(item.group));
let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

function record(repo: string, path: string, change: (one: PrdRecord) => void): SavedWork {
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: path.split("/").at(-1)!, settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: path.split("/").at(-1)!, prdDirectoryFromRoot: path }, undefined) });
  change(one);
  return { root: "/state", directory: `/state/${path}`, record: one, canonical: path, observedAt: new Date().toISOString() };
}

it("lists a run from source material by its PRD's title once the PRD is written, even when its record still holds the brief's name", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# What we want for boxes\n" });
  commitFiles(sandbox, repo, "docs/prds/box-totals", { "box-totals-prd.md": "# PRD: Box Totals\n" });
  const run = record(repo, "docs/prds/box-totals", one => {
    one.origin = { kind: "brief", path: "source-material/boxes", title: "What we want for boxes", files: [], commit: "a".repeat(40), committedAt: "2026-11-27T00:00:00Z" };
    one.featureName = "What we want for boxes";
    one.startedAt = "2026-11-27T01:00:00Z";
    one.requirements = newRequirements();
  });
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [run], probe: async () => ({ state: "not_running" }) });
  expect(scan.items.map(item => [item.path, item.title])).toEqual([["source-material/boxes", "Box Totals"]]);
});

it("places recorded runs, material Kiln or a PRD was started from, origin-only material, files in progress and quiet lines newest first (AC-HOME-13, AC-GROUP-01)", async () => {
  sandbox = createSandbox();
  const origin = createBareOrigin(sandbox, "shop");
  const repo = createRepository(sandbox, "shop", origin);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Committed only on origin's develop: the step left is bringing the local develop up to date (AC-HOME-03).
  commitFiles(sandbox, repo, "source-material/origin-only", { "origin-only-brief.md": "# Brief: Origin only\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~1");
  git(sandbox, repo, "fetch", "-q", "origin");
  // Material Kiln started a PRD from, material with an initiative of its name, and material whose PRD is only on another branch: none listed.
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitFiles(sandbox, repo, "source-material/crates", { "crates-brief.md": "# Brief: Crates\n" });
  commitFiles(sandbox, repo, "source-material/loyalty", { "loyalty-brief.md": "# Brief: Loyalty\n" });
  commitFiles(sandbox, repo, "docs/initiatives/loyalty", { "loyalty-initiative-prds.md": "# Loyalty Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Points](c.md#points) | None | in production 2026-11-01 |\n| 2 | [Redeem](c.md#redeem) | Points | planned |\n", "c.md": "## Points\n\n**PRD directory, when written:** `docs/prds/points`\n\n## Redeem\n\n**PRD directory, when written:** `docs/prds/redeem`\n" });
  commitFiles(sandbox, repo, "source-material/labels", { "labels-brief.md": "# Brief: Labels\n" });
  git(sandbox, repo, "switch", "-q", "-c", "elsewhere");
  commitFiles(sandbox, repo, "docs/changes/labels", { "labels-prd.md": "# PRD: Labels\n" });
  git(sandbox, repo, "push", "-q", "origin", "elsewhere");
  git(sandbox, repo, "switch", "-q", "develop");
  // A design refinement in progress, committed, puts an otherwise quiet PRD Under way.
  commitFiles(sandbox, repo, "docs/prds/drafted", { "drafted-prd.md": "# PRD: Drafted\n", "drafted-design-refinement-state.md": "round 2\n" });
  // Two quiet PRDs, Idle, newest change first.
  sandbox.env.GIT_COMMITTER_DATE = "2026-09-14T12:00:00Z";
  commitFiles(sandbox, repo, "docs/changes/older", { "older-prd.md": "# PRD: Older\n" });
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-18T12:00:00Z";
  commitFiles(sandbox, repo, "docs/changes/newer", { "newer-prd.md": "# PRD: Newer\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  commitFiles(sandbox, repo, "docs/prds/returns", { "returns-prd.md": "# PRD: Returns\n", "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-26\n", "phase-2-two.md": "# Phase 2: Two\n" });

  const fromSource = record(repo, "source-material/boxes", one => {
    delete one.prdDirectory;
    one.origin = { kind: "brief", path: "source-material/boxes", title: "Boxes", files: [], commit: "a".repeat(40), committedAt: "2026-11-27T00:00:00Z" };
    one.startedAt = "2026-11-27T01:00:00Z";
    one.requirements = { ...newRequirements(), phase: "early_review", stages: [{ activityId: "s1", key: "kiln:next", task: "stage", expected: { skill: "prd-writing-standards", title: "Write the PRD" }, ran: [], reaches: [], startedAt: "2026-11-27T01:00:00Z" }] };
  });
  const building = record(repo, "docs/prds/returns", one => {
    one.startedAt = "2026-11-26T01:00:00Z";
    one.plan = [{ id: "1", title: "One" }, { id: "2", title: "Two" }] as NonNullable<PrdRecord["plan"]>;
    one.phases = { "1": { sessionIds: [], doneAt: "2026-11-26T02:00:00Z" } } as unknown as PrdRecord["phases"];
  });
  // A run from source material writing its PRD: working, so outside Needs you, and its probe says what comes next (AC-TRACK-03).
  const writing = record(repo, "source-material/crates", one => {
    delete one.prdDirectory;
    one.origin = { kind: "brief", path: "source-material/crates", title: "Crates", files: [], commit: "b".repeat(40), committedAt: "2026-11-27T00:00:00Z" };
    one.startedAt = "2026-11-27T02:00:00Z";
  });
  const states = new Map<SavedWork, Awaited<ReturnType<typeof probeRun>>>([[fromSource, { state: "waiting_for_you" as const, address: "http://127.0.0.1:4701/boxes", feature: "early_review" }], [building, { state: "unreadable" as const, address: "http://127.0.0.1:4702/returns" }],
    [writing, { state: "working", feature: "implementing", line: { working: true, held: false, paused: false, doing: { text: "Writing the PRD", since: "2026-11-27T02:00:00Z" }, next: "write the PRD" } }]]);
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [fromSource, building, writing], probe: async work => states.get(work) ?? { state: "not_running" }, setAside: { schemaVersion: 1, repositories: {} } });

  expect(scan.sharedBranch).toBe("develop");
  expect(of(scan, "ready").map(item => item.title)).toEqual(["Loyalty: Redeem"]);
  // Its dependency is marked in production, so its build waits for nothing (AC-HOME-02).
  expect(of(scan, "ready")[0]!.buildWaitsFor).toBeUndefined();
  // Ready material and material not ready yet carry no track (Kiln Home Find Your Work AC-TRACK-01). Each names the shared branch it was read from (AC-BRANCH-02).
  expect(of(scan, "ready")[0]).toMatchObject({ branch: { name: "develop", marks: [] }, button: "review_and_start" });
  for (const source of [of(scan, "ready")[0]!, of(scan, "notReady")[0]!]) expect(source).not.toHaveProperty("track");
  // Lines under Ready to start and Not ready yet can be set aside (AC-ASIDE-01).
  expect([...of(scan, "ready"), ...of(scan, "notReady")].map(item => item.canSetAside)).toEqual([true, true]);
  expect(of(scan, "notReady").map(item => [item.title, item.nextStep?.title])).toEqual([["Origin only", "Committed on origin's develop only. Bring your local develop up to date and it moves up."]]);
  // A review waiting is Needs you; an unreadable Kiln is Idle and keeps its address; everything else here is quiet (AC-GROUP-01, AC-GROUP-02).
  expect(of(scan, "needsYou").map(item => [item.title, item.state?.kind, item.nextStep?.title])).toEqual([["Boxes", "review", "The early stakeholder review is ready."]]);
  // A run from source material has Open, like any line with a run (AC-TRACK-04).
  expect(of(scan, "needsYou")[0]).toMatchObject({ path: "source-material/boxes", branch: { name: "feature/boxes" }, button: "open" });
  expect(of(scan, "workingNow").map(item => [item.title, item.nextStep?.title, item.button])).toEqual([["Crates", "Writing the PRD", "open"]]);
  expect(of(scan, "idle").map(item => [item.title, item.state?.kind]).sort()).toEqual([["Drafted", "not_running"], ["Labels", "not_running"], ["Newer", "not_running"], ["Older", "not_running"], ["returns", "unreadable"]]);
  // Labels' PRD is only on a branch that hasn't merged: the line names that branch, marked, and starts from it (AC-BRANCH-02).
  expect(of(scan, "idle").find(item => item.title === "Labels")).toMatchObject({ branch: { name: "elsewhere", marks: ["not_merged"] }, startBranch: "elsewhere", path: "docs/changes/labels" });
  // During the build: phases built out of how many, then the first leaf not closed (AC-TRACK-03).
  expect(of(scan, "idle").find(item => item.title === "returns")).toMatchObject({ nextStep: { title: "Phase 2: Two (2 of 2)" }, state: { kind: "unreadable", words: "Kiln can't read its state", address: "http://127.0.0.1:4702/returns" }, canSetAside: false });
  // An Idle PRD whose run answers can be set aside; one whose run's state can't be read can't (AC-ASIDE-01).
  expect(of(scan, "idle").find(item => item.title === "Newer")!.canSetAside).toBe(true);
  expect(of(scan, "idle").find(item => item.title === "Drafted")!.nextStep?.title).toBe("PRD written, no technical design yet");
  // Quiet lines, newest documents first.
  expect(of(scan, "idle").slice(-2).map(item => item.title)).toEqual(["Newer", "Older"]);
  expect(of(scan, "idle").find(item => item.title === "Newer")!.lastChanged).toEqual(sameInstant("2026-11-18T12:00:00Z"));
  // A quiet PRD on the shared branch names it, unmarked (AC-BRANCH-02).
  expect(of(scan, "idle").find(item => item.title === "Newer")).toMatchObject({ branch: { name: "develop", marks: [] }, state: { kind: "not_running", words: "Not running" } });
});

it("places what only origin or another branch holds, uncommitted material, rows without a directory line, records never started or completed, and every repository a PRD changes (AC-HOME-02 to 05, 10, 12, 13)", async () => {
  sandbox = createSandbox();
  const origin = createBareOrigin(sandbox, "shop");
  const repo = createRepository(sandbox, "shop", origin);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Only on origin's develop: a planned PRD, and material brought in with no intake record (AC-HOME-03).
  commitFiles(sandbox, repo, "docs/initiatives/rewards", { "rewards-initiative-prds.md": "# Rewards Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Tiers](c.md#tiers) | None | planned |\n", "c.md": "## Tiers\n\n**PRD directory, when written:** `docs/prds/tiers`\n" });
  commitFiles(sandbox, repo, "source-material/calls/received", { "call.txt": "transcript\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~2");
  // Only on another branch: material brought in with no intake record, and an initiative of a planned PRD's directory name.
  git(sandbox, repo, "switch", "-q", "-c", "intake-work");
  commitFiles(sandbox, repo, "source-material/visits/received", { "visit.txt": "notes\n" });
  commitFiles(sandbox, repo, "docs/initiatives/perks", { "perks-initiative-prds.md": "# Perks Initiative PRDs\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  // A row with no directory line is matched to a written PRD only through Kiln's record, so a PRD of its derived name doesn't hide it.
  commitFiles(sandbox, repo, "docs/initiatives/loyalty", { "loyalty-initiative-prds.md": "# Loyalty Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Gifts](c.md#gifts) | None | planned |\n| 2 | [Perks](c.md#perks) | None | planned |\n| 3 | [Core](c.md#core) | None | planned |\n", "c.md": "## Gifts\n\nNo directory yet.\n\n## Perks\n\n**PRD directory, when written:** `docs/prds/perks`\n\n## Core\n\n**PRD directory, when written:** `docs/prds/loyalty`\n" });
  commitFiles(sandbox, repo, "docs/prds/gifts", { "gifts-prd.md": "# PRD: Gifts by hand\n" });
  // A planned PRD whose initiative folder has changes not yet committed (AC-HOME-03).
  commitFiles(sandbox, repo, "docs/initiatives/shifts", { "shifts-initiative-prds.md": "# Shifts Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Rotas](c.md#rotas) | None | planned |\n", "c.md": "## Rotas\n\n**PRD directory, when written:** `docs/prds/rotas`\n" });
  // A brief committed on develop with changes not yet committed.
  commitFiles(sandbox, repo, "source-material/dirty", { "dirty-brief.md": "# Brief: Dirty\n" });
  // A stakeholder's feedback is not listed (Kiln Home Unrecognized Source Folders AC-FOLDER-02).
  commitFiles(sandbox, repo, "source-material/acme-feedback-2026-11-03", { "notes.md": "Notes\n" });
  const closedPhase = "# Phase 1: One\n\n**Closed:** 2026-11-01\n\n## Acceptance criteria covered\nAC-1\n";
  const openPhase = (repositories: string) => `# Phase 1: One\n\n**Repositories:** ${repositories}\n\n## Acceptance criteria covered\nAC-1\n`;
  commitFiles(sandbox, repo, "docs/prds/built", { "built-prd.md": "# PRD: Built\n", "phase-1-one.md": closedPhase });
  commitFiles(sandbox, repo, "docs/prds/split", {
    "split-prd.md": "# PRD: Split\n",
    "phase-1-one.md": "# Phase 1: One\n\n**Repositories:** billing\n\n## Split into\n\n| Phase | Covers |\n|---|---|\n| [1a](phase-1a-first.md) | AC-1 |\n",
    "phase-1a-first.md": "# Phase 1a: First\n\n**Repositories:** shop, payments\n\n## Acceptance criteria covered\nAC-1\n",
  });
  commitFiles(sandbox, repo, "docs/prds/finished", { "finished-prd.md": "# PRD: Finished\n", "phase-1-one.md": openPhase("shop") });
  commitFiles(sandbox, repo, "docs/prds/multi", { "multi-prd.md": "# PRD: Multi\n", "phase-1-one.md": openPhase("warehouse") });
  commitFiles(sandbox, repo, "docs/prds/designing", { "designing-prd.md": "# PRD: Designing\n" });
  // The PRD is on develop; its technical design only on an unmerged branch.
  git(sandbox, repo, "switch", "-q", "-c", "prd/designing");
  commitFiles(sandbox, repo, "docs/prds/designing", { "designing-technical-design.md": "# Technical Design: Designing\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "fetch", "-q", "origin");
  writeFileSync(join(repo, "source-material/dirty/dirty-brief.md"), "# Brief: Dirty, edited\n");
  writeFileSync(join(repo, "docs/initiatives/shifts/c.md"), "## Rotas\n\n**PRD directory, when written:** `docs/prds/rota`\n");

  // Records never started place nothing; a completed run's PRD is placed by its files.
  const neverBuilt = record(repo, "docs/prds/built", () => {});
  const neverSplit = record(repo, "docs/prds/split", () => {});
  const finished = record(repo, "docs/prds/finished", one => { one.startedAt = "2026-11-20T00:00:00Z"; one.completedAt = "2026-11-21T00:00:00Z"; });
  const multi = record(repo, "docs/prds/multi", one => { one.startedAt = "2026-11-26T00:00:00Z"; one.plan = [{ id: "1", title: "One" }] as NonNullable<PrdRecord["plan"]>; });
  const drafting = record(repo, "source-material/boxes", one => {
    delete one.prdDirectory;
    one.origin = { kind: "brief", path: "source-material/boxes", title: "Boxes", files: [], commit: "a".repeat(40), committedAt: "2026-11-27T00:00:00Z" };
    one.startedAt = "2026-11-27T01:00:00Z";
    one.requirements = newRequirements();
  });
  const states = new Map([[drafting, { state: "unreadable" as const, address: "http://127.0.0.1:4703/boxes" }]]);
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [neverBuilt, neverSplit, finished, multi, drafting], probe: async work => states.get(work) ?? { state: "not_running" } });

  // Its own initiative's folder, of its directory's name, doesn't hide a row.
  expect(of(scan, "ready").map(item => item.title).sort()).toEqual(["Loyalty: Core", "Loyalty: Gifts"]);
  const behind = "Committed on origin's develop only. Bring your local develop up to date and it moves up.";
  expect(of(scan, "notReady").map(item => [item.title, item.nextStep?.title]).sort()).toEqual([
    // Material only origin's develop holds says to bring the local develop up to date (AC-FETCH-03).
    ["Calls", "Material brought in under received/ is committed on origin's develop only, and its intake record isn't written yet. Bring your local develop up to date, write the record, and this moves up."],
    ["Dirty", "Changes under source-material/dirty/ aren't committed on develop. Commit them there and it moves up."],
    ["Rewards: Tiers", behind],
    ["Shifts: Rotas", "Changes under docs/initiatives/shifts/ aren't committed on develop. Commit them there and it moves up."],
    ["Visits", "Write the intake record"],
  ]);
  // Writing the intake record is the session its line leads with; what is missing stays beside it (AC-NEXT-06).
  const visits = of(scan, "notReady").find(one => one.title === "Visits")!;
  expect(visits.kind).toBe("unfinished_intake");
  expect(visits.nextStep).toMatchObject({ skill: "requirements-intake", detail: "Material brought in under received/, only on intake-work, and its intake record isn't written yet. When it is, this moves up." });
  // Each line's branch marks (AC-BRANCH-02).
  expect(of(scan, "notReady").find(item => item.title === "Dirty")).toMatchObject({ branch: { name: "develop", marks: ["not_committed"] } });
  expect(of(scan, "notReady").find(item => item.title === "Rewards: Tiers")).toMatchObject({ branch: { name: "develop", marks: ["origin_only"] } });
  const line = (title: string) => scan.items.find(item => item.title === title)!;
  // Every leaf closed on develop, with no branch carrying phase work: Finished, whatever the record says (AC-DONE-02).
  expect(of(scan, "finished").map(item => [item.title, item.finished?.phases])).toEqual([["Built", 1]]);
  expect(of(scan, "needsYou", "workingNow")).toEqual([]);
  expect(of(scan, "idle").map(item => item.title).sort()).toEqual(["Boxes", "Designing", "Finished", "Gifts by hand", "Split", "multi"]);
  // A plan's size counts leaves, not the split parent: Build has one piece per leaf, the requirements done (AC-PATH-02, AC-PATH-03).
  expect(line("Split")).toMatchObject({ alsoChanges: ["billing", "payments"], nextStep: { skill: "implement-from-requirements", title: expect.stringMatching(/\(the only phase\)$/) } });
  expect(Object.entries(statuses(line("Split"))).filter(([key]) => key.startsWith("phase:")).map(([, status]) => status)).toEqual(["next"]);
  expect(statuses(line("Split"))).toMatchObject({ "requirement:prd": "done", "requirement:review_plan": "done" });
  expect(line("Finished").nextStep).toMatchObject({ title: expect.stringMatching(/\(the only phase\)$/) });
  // A started run names the repositories its phases name before they start (AC-HOME-10).
  expect(line("multi")!.alsoChanges).toEqual(["warehouse"]);
  expect(line("Designing")).toMatchObject({ branch: { name: "prd/designing", marks: ["not_merged"] }, startBranch: "prd/designing", nextStep: { title: "Technical design written, no phase plan" } });
  expect(line("Boxes")).toMatchObject({ nextStep: { title: "No PRD written yet" }, state: { kind: "unreadable", address: "http://127.0.0.1:4703/boxes" }, canSetAside: false });
});

it("reads nothing from origin's shared branch when the local one is ahead of it (AC-HOME-03)", async () => {
  sandbox = createSandbox();
  const origin = createBareOrigin(sandbox, "shop");
  const repo = createRepository(sandbox, "shop", origin);
  commitFiles(sandbox, repo, "source-material/calls/received", { "call.txt": "transcript\n" });
  commitFiles(sandbox, repo, "docs/initiatives/rewards", { "rewards-initiative-prds.md": "# Rewards Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Tiers](c.md#tiers) | None | planned |\n", "c.md": "## Tiers\n\n**PRD directory, when written:** `docs/prds/tiers`\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Removed locally and not pushed yet: pulling would bring nothing back, so neither is listed.
  git(sandbox, repo, "rm", "-rq", "source-material/calls", "docs/initiatives/rewards");
  git(sandbox, repo, "commit", "-qm", "re-cut");
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  expect(scan.items).toEqual([]);
});

it("puts material a checkout's copy differs from, and everything with no local shared branch, one step from ready (AC-HOME-02, AC-HOME-03)", async () => {
  sandbox = createSandbox();
  const origin = createBareOrigin(sandbox, "shop");
  const repo = createRepository(sandbox, "shop", origin);
  commitFiles(sandbox, repo, "source-material/tags", { "tags-brief.md": "# Brief: Tags\n" });
  commitFiles(sandbox, repo, "docs/initiatives/rewards", { "rewards-initiative-prds.md": "# Rewards Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Tiers](c.md#tiers) | None | planned |\n", "c.md": "## Tiers\n\n**PRD directory, when written:** `docs/prds/tiers`\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // The checkout is on a branch whose copy of the brief and of the initiative differs from develop's, with nothing uncommitted.
  git(sandbox, repo, "switch", "-q", "-c", "work");
  commitFiles(sandbox, repo, "source-material/tags", { "tags-brief.md": "# Brief: Tags, edited\n" });
  commitFiles(sandbox, repo, "docs/initiatives/rewards", { "c.md": "## Tiers\n\n**PRD directory, when written:** `docs/prds/tiers`\n\nEdited.\n" });
  const scanOf = () => scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const differs = await scanOf();
  expect(of(differs, "ready")).toEqual([]);
  expect(of(differs, "notReady").map(item => [item.title, item.nextStep?.title]).sort()).toEqual([
    ["Rewards: Tiers", "The checkout's copy of docs/initiatives/rewards/ differs from develop's. Commit the source material on develop and it moves up."],
    ["Tags", "The checkout's copy of source-material/tags/ differs from develop's. Commit the source material on develop and it moves up."],
  ]);
  // kiln run refuses the same (AC-HOME-02).
  expect(await inspectSource({ git: "git", env: sandbox.env }, repo, "source-material/tags")).toMatchObject({ problem: expect.stringContaining("Commit the source material on develop") });
  // With no local develop at all, only origin's copy holds them.
  git(sandbox, repo, "branch", "-qD", "develop");
  const behind = "Committed on origin's develop only. Bring your local develop up to date and it moves up.";
  const noLocal = await scanOf();
  expect(of(noLocal, "ready")).toEqual([]);
  expect(of(noLocal, "notReady").map(item => [item.title, item.nextStep?.title]).sort()).toEqual([["Rewards: Tiers", behind], ["Tags", behind]]);
});

it("with no shared branch known, says why each item with something to start from isn't placed (AC-HOME-04, AC-HOME-13)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "docs/prds/lonely", { "lonely-prd.md": "# PRD: Lonely\n" });
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitFiles(sandbox, repo, "source-material/acme-feedback-2026-11-03", { "notes.md": "Notes\n" });
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  expect(scan.sharedBranch).toBeUndefined();
  // Source material can't be placed as ready; a PRD with no run is Idle, says the command, and names the first branch holding it with no not_merged (technical design, "Placing", "Branches").
  expect(of(scan, "notReady").map(item => [item.title, item.nextStep?.title])).toEqual([["Boxes", "Kiln can't tell the shared branch. Run git remote set-head origin --auto, and this is placed."]]);
  expect(of(scan, "idle").map(item => [item.title, item.nextStep?.title, item.branch])).toEqual([["Lonely", "Run git remote set-head origin --auto, so Kiln can tell this repository's shared branch.", { name: "develop", marks: [] }]]);
  expect(of(scan, "needsYou", "workingNow", "ready", "finished")).toEqual([]);
});

it("reads a live Kiln's feature state as its home line's state (AC-HOME-05)", () => {
  expect(["implementing", "waiting"].map(runStateOf)).toEqual(["working", "working"]);
  expect(runStateOf("paused")).toBe("paused");
  expect(["needs_you", "early_review", "final_review", "not_started"].map(runStateOf)).toEqual(Array(4).fill("waiting_for_you"));
});

it("places origin-only PRDs, uncommitted initiative lists, written PRD-list rows, other runs' branches and received/ beside a brief where kiln run agrees, waiting lines first and by true time (AC-HOME-02 to 04, 12, 13; AC-BEGIN-02, 03)", async () => {
  sandbox = createSandbox();
  const origin = createBareOrigin(sandbox, "shop");
  const repo = createRepository(sandbox, "shop", origin);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const inspect = (path: string) => inspectSource({ git: "git", env: sandbox!.env }, repo, path);
  // A PRD merged on origin and not yet pulled: placed from origin's copy, with the step kiln run needs.
  commitFiles(sandbox, repo, "docs/prds/merged", { "merged-prd.md": "# PRD: Merged\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~1");
  // A written row links the PRD file, as the method rewrites it: the row is written from, and its in-production dependency holds nothing back.
  commitFiles(sandbox, repo, "docs/initiatives/loyalty", {
    "loyalty-initiative-prds.md": "# Loyalty Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Points](../../prds/points/points-prd.md) | None | in production 2026-11-01 |\n| 2 | [Redeem](c.md#redeem) | Points | planned |\n| 3 | [Tiers](../../changes/tiers/tiers-prd.md) | None | PRD written |\n| 4 | [Bonus](c.md#bonus) | Tiers | planned |\n",
    "c.md": "## Redeem\n\n**PRD directory, when written:** `docs/prds/redeem`\n",
  });
  commitFiles(sandbox, repo, "docs/changes/tiers", { "tiers-prd.md": "# PRD: Tiers\n" });
  // A brief beside received/ with no intake record: an intake not finished.
  commitFiles(sandbox, repo, "source-material/mixed", { "mixed-brief.md": "# Brief: Mixed\n" });
  commitFiles(sandbox, repo, "source-material/mixed/received", { "notes.txt": "notes\n" });
  // A PRD started by hand on its own branch, whose Kiln is open before Start: waiting for the person. Committed first, so only waiting puts it at the top.
  git(sandbox, repo, "switch", "-q", "-c", "prd/waiting", "develop");
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-01T00:00:00Z";
  commitFiles(sandbox, repo, "docs/prds/waiting", { "waiting-prd.md": "# PRD: Waiting\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  git(sandbox, repo, "switch", "-q", "develop");
  // A brief committed only on its PRD's branch: written from, so not listed, and kiln run names the PRD.
  git(sandbox, repo, "switch", "-q", "-c", "feature/gifts");
  commitFiles(sandbox, repo, "source-material/gifts", { "gifts-brief.md": "# Brief: Gifts\n" });
  commitFiles(sandbox, repo, "docs/prds/gifts", { "gifts-prd.md": "# PRD: Gifts\n" });
  // An initiative list committed only on another branch.
  git(sandbox, repo, "switch", "-q", "-c", "plan/rota", "develop");
  commitFiles(sandbox, repo, "docs/initiatives/rota", { "rota-initiative-prds.md": "# Rota Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Swaps](c.md#swaps) | None | planned |\n", "c.md": "## Swaps\n\nNothing yet.\n" });
  // A completed Kiln run's branch holds another PRD's documents: no candidate for it, as kiln run reads it.
  git(sandbox, repo, "switch", "-q", "-c", "feature/done-run", "develop");
  commitFiles(sandbox, repo, "docs/prds/stray", { "stray-prd.md": "# PRD: Stray\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  // Two quiet PRDs committed in different time zones: the later instant comes first, whatever the text says.
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-20T10:00:00+09:00";
  commitFiles(sandbox, repo, "docs/prds/east", { "east-prd.md": "# PRD: East\n" });
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-20T00:30:00-05:00";
  commitFiles(sandbox, repo, "docs/prds/west", { "west-prd.md": "# PRD: West\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  // A completed run's branch stem and an earlier execution's branch: no candidate either.
  for (const [branch, folder] of [["feature/done-stem", "stem-stray"], ["feature/done-earlier", "earlier-stray"]] as const) {
    git(sandbox, repo, "switch", "-q", "-c", branch, "develop");
    commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n` });
  }
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "fetch", "-q", "origin");
  // An initiative list only in the checkout.
  mkdirSync(join(repo, "docs/initiatives/draft"), { recursive: true });
  writeFileSync(join(repo, "docs/initiatives/draft/draft-initiative-prds.md"), "# Draft Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [First](c.md#first) | None | planned |\n");

  const opened = record(repo, "docs/prds/waiting", () => undefined);
  const done = record(repo, "docs/prds/other-done", one => {
    one.startedAt = "2026-11-01T00:00:00Z";
    one.completedAt = "2026-11-02T00:00:00Z";
    one.settings.featureBranch = "feature/done-run";
    one.branchStem = "feature/done-stem";
    one.continuation = { executions: [{ branch: "feature/done-earlier" }] } as unknown as NonNullable<PrdRecord["continuation"]>;
    one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo }] as unknown as PrdRecord["repositories"];
  });
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [opened], allWorks: [opened, done], probe: async work => work === opened ? { state: "waiting_for_you", feature: "not_started" } : { state: "not_running" } });
  const all = scan.items;
  const titles = all.map(one => one.title);
  // Each item once.
  expect(new Set(all.map(one => one.id)).size).toBe(all.length);
  const paths = all.map(one => one.path);
  // The material is hidden by the PRD written from it, whose line names its own branch.
  expect(paths).not.toContain("source-material/gifts");
  expect(of(scan, "idle").find(one => one.path === "docs/prds/gifts")).toMatchObject({ branch: { name: "feature/gifts", marks: ["not_merged"] }, startBranch: "feature/gifts" });
  expect(titles).not.toContain("Loyalty: Tiers");
  expect(paths).not.toContain("docs/prds/stray");
  expect(paths).not.toContain("docs/prds/stem-stray");
  expect(paths).not.toContain("docs/prds/earlier-stray");
  // Its dependency's row links the PRD file and reads in production, so its build waits for nothing (AC-HOME-02).
  const redeem = of(scan, "ready").find(one => one.title === "Loyalty: Redeem");
  expect(redeem).toMatchObject({ path: "docs/initiatives/loyalty/redeem" });
  expect(redeem).not.toHaveProperty("buildWaitsFor");
  // A dependency whose row links its PRD but isn't in production still holds the build back.
  expect(of(scan, "ready").find(one => one.title === "Loyalty: Bonus")).toMatchObject({ buildWaitsFor: ["Tiers"] });
  expect(of(scan, "notReady").find(one => one.path === "source-material/mixed")).toMatchObject({ kind: "brief", nextStep: { title: "Write the intake record", detail: expect.stringContaining("intake record isn't written yet") } });
  expect(of(scan, "notReady").find(one => one.title === "Rota: Swaps")?.nextStep?.title).toBe("Its initiative's PRD list isn't committed on develop, only on plan/rota. Commit docs/initiatives/rota/rota-initiative-prds.md there and it moves up.");
  // Its contracts file isn't committed either, so the list is one line.
  expect(of(scan, "notReady").find(one => one.path === "docs/initiatives/draft")).toMatchObject({ kind: "planned_prd", nextStep: { title: "Its initiative's PRD list isn't committed on develop. Commit docs/initiatives/draft/draft-initiative-prds.md there and it moves up." } });
  const merged = of(scan, "idle").find(one => one.path === "docs/prds/merged");
  // Only origin's copy holds it: the step kiln run needs, in place of what comes next (technical design, "What a line says").
  expect(merged).toMatchObject({ nextStep: { title: "Bring your local develop up to date to open it." }, branch: { name: "develop", marks: ["origin_only"] } });
  // Open with Start not yet pressed is Idle, and says so (AC-GROUP-04).
  expect(of(scan, "idle").find(one => one.title === "Waiting")).toMatchObject({ state: { kind: "not_started", words: "Open, not started" }, branch: { name: "prd/waiting", marks: ["not_merged"] } });
  const idle = of(scan, "idle").map(one => one.title);
  expect(idle.filter(title => title === "West" || title === "East")).toEqual(["West", "East"]);

  // kiln run agrees with each line.
  expect(await inspect("docs/initiatives/loyalty/tiers")).toEqual({ problem: "docs/changes/tiers was written from docs/initiatives/loyalty/tiers: its row in docs/initiatives/loyalty/loyalty-initiative-prds.md is no longer planned." });
  expect(await inspect("source-material/gifts")).toEqual({ problem: "docs/prds/gifts was written from source-material/gifts." });
  // An edited folder something was written from still names what was written, before any commit step (AC-BEGIN-02).
  mkdirSync(join(repo, "source-material/gifts"), { recursive: true });
  writeFileSync(join(repo, "source-material/gifts/notes.md"), "x\n");
  expect(await inspect("source-material/gifts")).toEqual({ problem: "docs/prds/gifts was written from source-material/gifts." });
  expect(await inspect("source-material/mixed")).toMatchObject({ problem: expect.stringContaining("mixed-requirements-intake.md") });
  expect(await inspect("docs/initiatives/rota/swaps")).toEqual({ problem: "docs/initiatives/rota/rota-initiative-prds.md isn't committed on develop, only on plan/rota. Commit it on develop." });
});


it("reads a live controller's state from Home and retains the stopped or unreadable address facts (AC-HOME-05)", async () => {
  const h = await createHarness({ sourceBrief: "# Boxes\n", folder: "boxes", sessions: [] });
  try {
    const signal = join(h.sandbox.root, "finish-stage");
    const report = "```kiln-report\n" + JSON.stringify({
      kilnReport: 1, ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], finished: true,
      prdDirectory: "docs/prds/boxes", milestones: [], next: { kind: "requirements", skill: "autonomous-prd-refinement", title: "Refine the PRD", reaches: ["prd_refined"] },
    }) + "\n```";
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
      { actions: [{ text: "Working on the PRD." }, { waitForFile: signal }, { write: { path: "docs/prds/boxes/boxes-prd.md", content: "# PRD: Boxes\n" } }, { commit: "draft" }, { result: report }, { exit: 0 }] },
      { actions: [{ result: "Need more input." }, { exit: 0 }] },
    ] }));
    const work = () => readWork(stateRoot(h.env), h.stateDirectory);
    expect(await probeRun(work())).toEqual({ state: "not_running" });
    const { server, release } = await startFixtureController({ engine: h.engine, folderName: "boxes", featureName: "Boxes", token: h.engine.record.token });
    try {
      const address = server.address;
      await h.engine.refreshAgents();
      await waitFor(() => h.engine.planView().status === "failed");
      expect(await h.engine.start()).toMatchObject({ ok: true });
      await waitFor(() => h.engine.current?.session?.firstResponseAt !== undefined);
      // The status answer carries the run's line over HTTP: its words and when its current session run began (AC-GROUP-03).
      const since = h.engine.current!.session!.runs.at(-1)!.startedAt;
      expect(await probeRun(work())).toEqual({ state: "working", address, feature: "implementing", line: { working: true, held: false, paused: false, doing: { text: "Running Next stage", since },
        // The plan wasn't read: the stage has no skill Kiln can name, and what follows it is left out (Kiln Home Next Step AC-NEXT-07).
        current: { title: "Next stage" }, words: { kind: "implementing", label: "Running Next stage" } },
        // Whether it follows a home, and where the home sends its message (Kiln Home Status and Navigation, "One Tab").
        followsHome: false, controller: new URL(address).origin, takesHome: true });
      h.engine.pause();
      writeFileSync(signal, "");
      await h.engine.settled();
      expect(await probeRun(work())).toMatchObject({ state: "paused", address, feature: "paused", line: { working: false, held: false, paused: true } });
      expect(await h.engine.start()).toMatchObject({ ok: true });
      await h.engine.settled();
      expect(await probeRun(work())).toMatchObject({ state: "waiting_for_you", address, feature: "needs_you", line: { working: false, held: false, paused: false } });
      const wrongToken = work();
      wrongToken.record.token = "wrong-token";
      expect(await probeRun(wrongToken)).toEqual({ state: "unreadable", address });
      // Its Kiln answers as itself, but can't put its status together: the error it gives has no state to read.
      const readable = work();
      const record = join(h.stateDirectory, "prd.json");
      const saved = readFileSync(record, "utf8");
      writeFileSync(record, "{");
      expect(await probeRun(readable)).toEqual({ state: "unreadable", address });
      writeFileSync(record, saved);
      expect(await probeRun(readable)).toMatchObject({ state: "waiting_for_you", address, feature: "needs_you" });
    } finally {
      await server.close();
      release();
    }
    expect(await probeRun(work())).toEqual({ state: "not_running" });
  } finally {
    await h.cleanup();
  }
});

// Catches a run taken as waiting for the person because its answer doesn't say what it is doing (Kiln Home Find Your Work AC-STOP-01).
it("reads a run's state only from an answer that gives it", async () => {
  const h = await createHarness({ sourceBrief: "# Boxes\n", folder: "boxes", sessions: [] });
  const work = readWork(stateRoot(h.env), h.stateDirectory);
  const start = await processStartTime(process.pid);
  const identity = { schema_version: "1", prd_path: work.canonical, execution_id: work.record.executionId };
  let status: Record<string, unknown> = {};
  const standIn = createServer((request, response) => response.end(JSON.stringify({ ...identity, ...(request.url!.endsWith("/capabilities")
    ? { protocol_major: 1, instance: { pid: process.pid, process_start_time: start }, features: ["home"] } : { errors: [], ...status }) })));
  try {
    await new Promise<void>(done => standIn.listen(0, "127.0.0.1", done));
    writeJsonAtomically(join(h.stateDirectory, "instance.lock"), { pid: process.pid, processStartTime: start, port: (standIn.address() as { port: number }).port });
    const reads = async (answer: Record<string, unknown>) => { status = answer; return (await probeRun(work)).state; };
    expect(await reads({ ok: false })).toBe("unreadable");
    // Its view couldn't be put together: the state is the last one saved, and there is no line.
    expect(await reads({ ok: false, state: "not_started" })).toBe("unreadable");
    expect(await reads({ ok: true, state: "needs_you", line: {} })).toBe("unreadable");
    // An error beside a line, a Kiln from before the line, and a missing folder each still give the state.
    expect(await reads({ ok: false, state: "implementing", line: { working: true, held: false, paused: false } })).toBe("working");
    expect(await reads({ ok: true, state: "implementing" })).toBe("working");
    expect(await reads({ ok: false, state: "folder_missing" })).toBe("waiting_for_you");
  } finally {
    await new Promise<void>(resolve => standIn.close(() => resolve()));
    await h.cleanup();
  }
});

it("keeps Home's address when a controller releases its instance lock during the probe (AC-HOME-05)", async () => {
  const h = await createHarness({ sourceBrief: "# Boxes\n", folder: "boxes", sessions: [] });
  const lock = join(h.stateDirectory, "instance.lock");
  // A controller may exit after discovery starts, before Home can read its status.
  const retiring = createServer((_request, response) => {
    unlinkSync(lock);
    response.writeHead(503).end("Controller stopped");
  });
  try {
    await new Promise<void>((resolve, reject) => {
      retiring.once("error", reject);
      retiring.listen(0, "127.0.0.1", resolve);
    });
    const address = retiring.address();
    if (typeof address !== "object" || !address) throw new Error("The test controller did not bind a TCP port.");
    writeJsonAtomically(lock, { pid: process.pid, processStartTime: await processStartTime(process.pid), port: address.port });
    const work = readWork(stateRoot(h.env), h.stateDirectory);
    expect(await probeRun(work)).toEqual({ state: "unreadable", address: `http://127.0.0.1:${address.port}/boxes` });
    expect(await probeRun(work)).toEqual({ state: "not_running" });
  } finally {
    await new Promise<void>(resolve => retiring.close(() => resolve()));
    await h.cleanup();
  }
});

it("places planned PRDs by the contract directory and started records regardless of commit subjects (AC-HOME-13)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const initiative = "docs/initiatives/stock";
  const pairs = [["Count boxes", "boxes"], ["Label pallets", "pallets"], ["Ship crates", "crates"], ["Book space", "space"]];
  const rows = pairs.map(([name, dir], index) => `| ${index + 1} | [${name}](contracts.md#${dir}) | None | planned |`);
  const contracts = pairs.map(([, dir]) => `## ${dir}\n\n**PRD directory, when written:** \`docs/prds/${dir}\``);
  commitFiles(sandbox, repo, initiative, { "stock-initiative-prds.md": ["# Stock Initiative PRDs", ...rows].join("\n"), "contracts.md": contracts.join("\n\n") });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "switch", "-qc", "planning");
  for (const [parent, dir] of [["docs/prds", "boxes"], ["docs/changes", "pallets"]]) {
    commitFiles(sandbox, repo, parent + "/" + dir, { [dir + "-prd.md"]: "# PRD: " + dir });
  }
  git(sandbox, repo, "commit", "--allow-empty", "-qm", "docs(space): complete all phases and ship docs/prds/space");
  git(sandbox, repo, "switch", "-q", "develop");
  const works = ["crates", "space"].map(dir => record(repo, initiative + "/" + dir, one => {
    delete one.prdDirectory;
    one.origin = { kind: "planned_prd", path: initiative + "/" + dir, title: dir, files: [], commit: "c".repeat(40), committedAt: "2026-11-27T00:00:00Z" };
    if (dir === "crates") one.startedAt = "2026-11-27T01:00:00Z";
  }));
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }) });
  expect(of(scan, "ready").map(item => [item.path, item.title])).toEqual([[initiative + "/space", "Stock: Book space"]]);
  expect(of(scan, "idle").map(item => item.path).sort()).toEqual(["docs/changes/pallets", initiative + "/crates", "docs/prds/boxes"]);
  expect(of(scan, "needsYou", "workingNow", "notReady", "finished")).toEqual([]);
});

it("counts work merged only when a shared copy has every leaf closed and no branch carries phase work, dates Finished by the last phase change, and places set-aside lines (AC-DONE-01, AC-DONE-02, AC-ASIDE-01)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const closedPhase = (title: string) => `# ${title}\n\n**Closed:** 2026-11-01\n\n## Acceptance criteria covered\nAC-1\n`;
  for (const folder of ["done", "fixing", "tidy"]) {
    sandbox.env.GIT_COMMITTER_DATE = "2026-11-20T15:00:00Z";
    commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n`, "phase-1-one.md": closedPhase("Phase 1: One"), "phase-2-two.md": closedPhase("Phase 2: Two") });
  }
  // A later change to the PRD alone doesn't move the Finished date.
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-25T15:00:00Z";
  commitFiles(sandbox, repo, "docs/prds/done", { "done-prd.md": "# PRD: done\n\nEdited.\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  commitFiles(sandbox, repo, "docs/prds/quiet", { "quiet-prd.md": "# PRD: Quiet\n" });
  commitFiles(sandbox, repo, "source-material/labels", { "labels-brief.md": "# Brief: Labels\n" });
  // A branch adding a completion phase carries phase work: not merged, and read from that branch.
  git(sandbox, repo, "switch", "-q", "-c", "fix/fixing");
  commitFiles(sandbox, repo, "docs/prds/fixing", { "phase-3-completion.md": "# Phase 3: Completion\n\n## Acceptance criteria covered\nAC-1\n" });
  // A branch that changes only the PRD carries no phase work.
  git(sandbox, repo, "switch", "-q", "-c", "docs/tidy", "develop");
  commitFiles(sandbox, repo, "docs/prds/tidy", { "tidy-prd.md": "# PRD: tidy\n\nReworded.\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  const setAside = { schemaVersion: 1, repositories: { [repo]: { "docs/prds/quiet": { at: "2026-12-01T00:00:00Z" }, "source-material/labels": { at: "2026-12-01T00:00:00Z" }, "docs/prds/done": { at: "2026-12-01T00:00:00Z" } } } };
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), setAside });

  // Each was committed straight on develop: on it, with no pull request recorded (AC-FIN-02).
  expect(of(scan, "finished").map(item => [item.title, item.finished]).sort()).toMatchObject([
    ["done", { build: "phased", phases: 2, sharedBranch: "develop", landedAt: sameInstant("2026-11-20T15:00:00Z"), landing: { subject: "build", kind: "commit" } }],
    ["tidy", { build: "phased", phases: 2, sharedBranch: "develop", landedAt: sameInstant("2026-11-20T15:00:00Z"), landing: { subject: "build", kind: "commit" } }],
  ]);
  // Finished lines carry no branch and no button, and a set-aside entry doesn't take them out of Finished.
  // Finished lines carry no track and no next step (AC-PATH-01, AC-FIN-01).
  expect(of(scan, "finished")[0]).toMatchObject({ canSetAside: false, canPutBack: false });
  expect(of(scan, "finished")[0]).not.toHaveProperty("track");
  expect(of(scan, "finished")[0]).not.toHaveProperty("nextStep");
  expect(of(scan, "finished")[0]).not.toHaveProperty("branch");
  expect(of(scan, "finished")[0]).not.toHaveProperty("button");
  expect(of(scan, "idle").map(item => item.title)).toEqual(["fixing"]);
  expect(of(scan, "idle")[0]).toMatchObject({ branch: { name: "fix/fixing", marks: ["not_merged"] }, nextStep: { lead: "Next session runs", skill: "implement-from-requirements", detail: "2 of 3 phases built" } });
  expect(stageNames(of(scan, "idle")[0]!)).toContain("Build · 2 of 3 phases");
  // Set aside: a quiet PRD and source material, each with Put back and nothing else (AC-ASIDE-01).
  expect(of(scan, "setAside").map(item => [item.title, item.canPutBack, item.canSetAside, item.button]).sort()).toEqual([["Labels", true, false, undefined], ["Quiet", true, false, undefined]]);
  // Set aside lines still name their branch and say their stage and what comes next (AC-BRANCH-02, AC-TRACK-03).
  expect(of(scan, "setAside").map(item => [item.title, item.branch, item.nextStep?.title]).sort()).toEqual([
    // With no method plan read, each says the last fact Kiln can establish (AC-NEXT-07).
    ["Labels", { name: "develop", marks: [] }, "Source material ready"],
    ["Quiet", { name: "develop", marks: [] }, "PRD written, no technical design yet"],
  ]);
  expect(of(scan, "ready")).toEqual([]);
});

it("places live runs by their status line, a usage-limit wait and Pause now under Working now, paused runs under Idle, and a run whose folder is gone under Needs you (AC-GROUP-01 to 04)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const phases = { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n", "phase-3-three.md": "# Phase 3: Three\n" };
  for (const folder of ["live", "limit", "alongside", "pausing", "pausing-ended", "paused", "released", "gone"]) commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n`, ...phases });
  // A run working on a feature branch that holds its PRD and hasn't merged (AC-BRANCH-02).
  git(sandbox, repo, "switch", "-q", "-c", "feature/x");
  commitFiles(sandbox, repo, "docs/prds/branched", { "branched-prd.md": "# PRD: branched\n", ...phases });
  git(sandbox, repo, "switch", "-q", "develop");
  const started = (folder: string, change: (one: PrdRecord) => void = () => undefined) => record(repo, `docs/prds/${folder}`, one => { one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop"; change(one); });
  const since = "2026-12-03T14:00:00Z";
  const live = started("live");
  const limit = started("limit");
  const alongside = started("alongside");
  const pausing = started("pausing");
  const pausingEnded = started("pausing-ended");
  const paused = started("paused");
  const branched = started("branched", one => { one.settings.featureBranch = "feature/x"; });
  // Not running, its Pause now hold released: Paused in the activity it held.
  const released = started("released", one => {
    one.liveControl = holding({ target: { executionId: one.executionId ?? "e", activityId: "a", activityKey: "2", sessionId: "s", providerSessionId: "p", attemptId: "t" }, operationId: "o", instructionId: "i", requestedAt: since, state: "released", observedAt: since, reason: "Pause now", releasedAt: since });
  });
  // Not running, set up, and its saved folder is gone.
  const gone = started("gone", one => { one.setupCompletedAt = "2026-12-01T00:01:00Z";
    one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, baseBranch: "develop", worktreePath: join(sandbox!.root, "no-such-worktree"), setupCompletedAt: "2026-12-01T00:01:00Z" }] as unknown as PrdRecord["repositories"];
  });
  const probes = new Map<SavedWork, Awaited<ReturnType<typeof probeRun>>>([
    [live, { state: "working", feature: "implementing", line: { working: true, held: false, paused: false, doing: { text: "Running phase 2", since }, next: "phase 3" } }],
    [limit, { state: "working", feature: "waiting", line: { working: true, held: false, paused: false, doing: { text: "Waiting for usage", since }, next: "phase 3", limit: { label: "5-hour window", resets_at: "2026-12-03T17:00:00Z" } } }],
    // With In parallel chosen and one phase in progress, the wait keeps its limit and adds the header's additions (Kiln Parallel Phases AC-PAGE-03).
    [alongside, { state: "working", feature: "waiting", line: { working: true, held: false, paused: false, doing: { text: "Waiting for usage · up to 2 at once · nothing else can start yet", since }, limit: { label: "5-hour window", resets_at: "2026-12-03T17:00:00Z" }, header: { label: "Waiting for usage", additions: ["up to 2 at once", "nothing else can start yet"] } } }],
    // Pause now reads Pausing and is working while its session runs, and moves to Idle keeping Pausing words once its process has ended (Kiln Run It Again AC-LIVE-01).
    [pausing, { state: "waiting_for_you", feature: "needs_you", line: { working: true, held: false, paused: false, doing: { text: "Pausing phase 2", since }, next: "phase 3" } }],
    [pausingEnded, { state: "waiting_for_you", feature: "needs_you", line: { working: false, held: false, paused: true, words: { kind: "pausing", label: "Pausing phase 2" }, next: "phase 3" } }],
    [paused, { state: "paused", feature: "paused", line: { working: false, held: false, paused: true, next: "phase 2" } }],
    [branched, { state: "working", feature: "implementing", line: { working: true, held: false, paused: false, doing: { text: "Running phase 2", since }, next: "phase 3" } }],
  ]);
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [live, limit, alongside, pausing, pausingEnded, paused, released, gone, branched], probe: async work => probes.get(work) ?? { state: "not_running" }, setAside: { schemaVersion: 1, repositories: {} } });
  const line = (title: string) => scan.items.find(item => item.title === title);

  expect(of(scan, "workingNow").map(item => item.title).sort()).toEqual(["alongside", "branched", "limit", "live", "pausing"]);
  // A working line names its branch: the shared branch unmarked, or a branch that hasn't merged, marked (AC-BRANCH-02).
  expect(line("live")!.branch).toEqual({ name: "develop", marks: [] });
  expect(line("branched")!.branch).toEqual({ name: "feature/x", marks: ["not_merged"] });
  // Set aside is offered on Idle lines and lines that need the person, never on a working line (AC-ASIDE-01).
  expect(of(scan, "workingNow").map(item => item.canSetAside)).toEqual([false, false, false, false, false]);
  expect(of(scan, "needsYou").map(item => item.canSetAside)).toEqual([true]);
  expect(of(scan, "idle").map(item => item.canSetAside)).toEqual([true, true, true]);
  expect(line("live")).toMatchObject({ state: { kind: "working", words: "Running phase 2", since }, moving: true });
  // The step it is on is outlined as Running now, whether or not the run's line names it as a step (AC-NEXT-04, AC-PATH-08).
  expect(Object.values(statuses(line("live")!)).filter(status => status !== "done" && status !== "to_come" && status !== "skipped")).toHaveLength(1);
  expect(line("limit")).toMatchObject({ state: { kind: "usage_limit", words: "Waiting for the 5-hour usage limit", since, resetsAt: "2026-12-03T17:00:00Z" } });
  expect(line("limit")).not.toHaveProperty("moving");
  expect(line("alongside")).toMatchObject({ state: { kind: "usage_limit", words: "Waiting for the 5-hour usage limit · up to 2 at once · nothing else can start yet", resetsAt: "2026-12-03T17:00:00Z" } });
  expect(line("pausing")).toMatchObject({ state: { kind: "working", words: "Pausing phase 2" } });
  // Paused runs (including Pause now after its session process ended) are Idle, and a paused live run still says what comes next.
  expect(of(scan, "idle").map(item => item.title).sort()).toEqual(["paused", "pausing-ended", "released"]);
  expect(line("pausing-ended")).toMatchObject({ state: { kind: "paused", words: "Pausing phase 2" } });
  expect(line("pausing-ended")).not.toHaveProperty("moving");
  expect(line("paused")).toMatchObject({ state: { kind: "paused", words: "Paused" }, nextStep: { title: "Phase 2" } });
  expect(line("released")).toMatchObject({ state: { kind: "paused", words: "Paused in phase 2" } });
  expect(of(scan, "needsYou").map(item => [item.title, item.state, item.nextStep?.lead, item.nextStep?.title])).toEqual([["gone", { kind: "folder_missing", words: "Folder missing" }, "Needs you", "The folder Kiln set this run up in is gone. 1 of 3 phases built. Open it to set the run up again."]]);
});

// Whether every phase is built, and whether it merged, comes from the phase documents and Git, whatever
// the run's record says and whether its folder still exists (AC-DONE-02); the merge alone left is
// Needs you once the run's audits are done (AC-GROUP-01, AC-GROUP-02).
it("places built work by its phase documents and Git, whatever the record says and with its folder gone, and the merge left as Needs you only once the run is done (AC-DONE-02, AC-GROUP-01, AC-GROUP-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const closedPhases = { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n\n**Closed:** 2026-11-02\n" };
  // Built and merged on develop.
  for (const folder of ["started", "moved", "refining"]) commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n`, ...closedPhases });
  // A feedback round part-way through on a merged PRD keeps it out of Finished.
  commitFiles(sandbox, repo, "docs/prds/refining", { "refining-prd-refinement-state.md": "round 2\n" });
  // Built only on feature branches that haven't merged: develop holds the PRD with its phases open.
  // Completed in Kiln's record, with both phases recorded done, but phase 2's document is not closed.
  commitFiles(sandbox, repo, "docs/prds/claimed", { "claimed-prd.md": "# PRD: claimed\n", "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n" });
  for (const folder of ["open", "completed"]) {
    commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n`, "phase-1-one.md": "# Phase 1: One\n", "phase-2-two.md": "# Phase 2: Two\n" });
    git(sandbox, repo, "switch", "-q", "-c", `feature/${folder}`);
    commitFiles(sandbox, repo, `docs/prds/${folder}`, closedPhases);
    git(sandbox, repo, "switch", "-q", "develop");
  }
  const goneFolder = (one: PrdRecord) => {
    one.setupCompletedAt = "2026-12-01T00:01:00Z";
    one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, baseBranch: "develop", worktreePath: join(sandbox!.root, "no-such-worktree"), setupCompletedAt: "2026-12-01T00:01:00Z" }] as unknown as PrdRecord["repositories"];
  };
  const started = (folder: string, change: (one: PrdRecord) => void = () => undefined) => record(repo, `docs/prds/${folder}`, one => { one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = `feature/${folder}`; change(one); });
  // Started and never completed, not running: the record still reads as under way.
  const startedRun = started("started");
  // Set up in a folder that is gone since.
  const moved = started("moved", goneFolder);
  // Started, not completed, every phase built on its unmerged branch: Kiln has more to run (its audits).
  const openRun = started("open");
  // Completed, its folder gone, its branch not merged: only the merge is left.
  const completed = started("completed", one => { goneFolder(one); one.completedAt = "2026-12-02T00:00:00Z"; });
  const claimed = record(repo, "docs/prds/claimed", one => {
    one.startedAt = "2026-12-01T00:00:00Z"; one.completedAt = "2026-12-02T00:00:00Z"; one.settings.featureBranch = "develop";
    one.phases = { "1": { sessionIds: [], doneAt: "2026-12-01T01:00:00Z" }, "2": { sessionIds: [], doneAt: "2026-12-01T02:00:00Z" } } as unknown as PrdRecord["phases"];
  });
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [startedRun, moved, openRun, completed, claimed], probe: async () => ({ state: "not_running" }), setAside: { schemaVersion: 1, repositories: {} } });
  const line = (title: string) => scan.items.find(item => item.title === title)!;

  expect(of(scan, "finished").map(item => item.title).sort()).toEqual(["moved", "started"]);
  expect(line("moved")).toMatchObject({ group: "finished", finished: { phases: 2, sharedBranch: "develop" } });
  expect(line("open")).toMatchObject({ group: "idle", branch: { name: "feature/open", marks: ["not_merged"] } });
  expect(statuses(line("open"))).toMatchObject({ "phase:1": "done", "phase:2": "done" });
  expect(line("completed")).toMatchObject({ group: "needsYou", state: { kind: "ready_to_merge", words: "Ready to merge" }, branch: { name: "feature/completed", marks: ["not_merged"] } });
  expect(line("refining").group).toBe("idle");
  // The documents, not the record, say how much is built: neither Finished nor Ready to merge.
  expect(line("claimed")).toMatchObject({ group: "idle" });
  expect(statuses(line("claimed"))).toMatchObject({ "phase:1": "done", "phase:2": "next" });
  expect(stageNames(line("claimed"))).toContain("Build · 1 of 2 phases");
});

// A completed run's branch merged into develop, then a phase added on develop (as implement-from-discovery does): develop's copy is
// read, so the line shows the new phase unbuilt, not the run's older copy with every phase built and a false Ready to merge.
it("reads develop, not a completed run's merged branch, once develop has added a phase (AC-DONE-02, AC-BRANCH-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  commitFiles(sandbox, repo, "docs/prds/grown", { "grown-prd.md": "# PRD: grown\n", "phase-1-one.md": "# Phase 1: One\n" });
  git(sandbox, repo, "switch", "-q", "-c", "feature/grown");
  commitFiles(sandbox, repo, "docs/prds/grown", { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "merge", "-q", "--no-ff", "-m", "merge feature/grown", "feature/grown");
  commitFiles(sandbox, repo, "docs/prds/grown", { "phase-2-added.md": "# Phase 2: Added\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop", "feature/grown");
  const completed = record(repo, "docs/prds/grown", one => { one.startedAt = "2026-11-01T00:00:00Z"; one.completedAt = "2026-11-02T00:00:00Z"; one.settings.featureBranch = "feature/grown"; });
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [completed], probe: async () => ({ state: "not_running" }), setAside: { schemaVersion: 1, repositories: {} } });
  const line = scan.items.find(item => item.title === "grown")!;

  expect(line).toMatchObject({ group: "idle", branch: { name: "develop", marks: [] } });
  expect(statuses(line)).toMatchObject({ "phase:1": "done", "phase:2": "next" });
  expect(line.state?.kind).not.toBe("ready_to_merge");
});

// A refinement state file committed on a branch that forked mid-round, unchanged in that branch's
// worktree, says nothing about the copy the line reads: other worktrees count by the start check's
// rule, untracked or modified (AC-TRACK-03; Kiln Requirements Stages technical design, "A method run part-way through").
it("counts a round part-way through in another worktree only when its file there is untracked or modified (AC-TRACK-03, AC-BEGIN-04)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const directory = "docs/changes/steps";
  commitFiles(sandbox, repo, directory, { "steps-prd.md": "# PRD: Steps\n", "technical-design.md": "# Design\n", "steps-design-refinement-state.md": "round 2\n" });
  // Merged with its one phase closed: a round part-way through keeps it out of Finished (AC-GROUP-01).
  commitFiles(sandbox, repo, "docs/changes/done", { "done-prd.md": "# PRD: Done\n", "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "done-design-refinement-state.md": "round 2\n" });
  // The PRD refinement's file is never committed, so it counts wherever it is, committed or not.
  commitFiles(sandbox, repo, "docs/changes/drafting", { "drafting-prd.md": "# PRD: Drafting\n", "drafting-prd-refinement-state.md": "round 1\n" });
  // A branch forks during the refinement, with work of its own elsewhere, in a worktree of its own.
  const side = join(sandbox.root, "side");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "feature/side", side);
  commitFiles(sandbox, side, "src", { "side.ts": "export {};\n" });
  // The refinement finishes on develop: its state file is deleted and the phase plan written.
  git(sandbox, repo, "rm", "-q", `${directory}/steps-design-refinement-state.md`, "docs/changes/done/done-design-refinement-state.md", "docs/changes/drafting/drafting-prd-refinement-state.md");
  commitFiles(sandbox, repo, directory, { "phase-1-one.md": "# Phase 1: One\n" });
  const scanned = async () => { const items = (await scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), setAside: { schemaVersion: 1, repositories: {} } })).items; return (title: string) => items.find(item => item.title === title)!; };

  const before = await scanned();
  expect(before("Done").group).toBe("finished");
  // Changed in that worktree, the round has work since its last checkpoint there.
  writeFileSync(join(side, directory, "steps-design-refinement-state.md"), "round 3\n");
  writeFileSync(join(side, "docs/changes/done/done-design-refinement-state.md"), "round 3\n");
  const after = await scanned();
  expect(after("Done").group).not.toBe("finished");
});

// Catches a source line with no Last changed under More, or one naming a file where its folder belongs (Kiln Home Next Step AC-LINE-02).
it("gives each source-material line its folder and when it last changed (Kiln Home Next Step AC-LINE-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-01T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-05T12:00:00Z";
  commitFiles(sandbox, repo, "docs/initiatives/rewards", { "rewards-initiative-prds.md": "# Rewards Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Tiers](c.md#tiers) | None | planned |\n", "c.md": "## Tiers\n\n**PRD directory, when written:** `docs/prds/tiers`\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // A brief written and not yet committed: one step from ready, dated by its file.
  mkdirSync(join(repo, "source-material", "crates"), { recursive: true });
  writeFileSync(join(repo, "source-material", "crates", "crates-brief.md"), "# Brief: Crates\n");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const line = (path: string) => { const found = scan.items.find(item => item.path === path); expect(found, path).toBeDefined(); return found!; };
  expect(line("source-material/boxes")).toMatchObject({ group: "ready", where: "source-material/boxes/", lastChanged: "2026-10-01T12:00:00.000Z" });
  expect(line("docs/initiatives/rewards/tiers")).toMatchObject({ group: "ready", where: "docs/initiatives/rewards/", lastChanged: "2026-10-05T12:00:00.000Z" });
  expect(line("source-material/crates")).toMatchObject({ group: "notReady", where: "source-material/crates/" });
  expect(Date.now() - Date.parse(line("source-material/crates").lastChanged!)).toBeLessThan(60_000);

  const startPath = "docs/initiatives/rewards/tiers";
  const started = record(repo, startPath, one => {
    delete one.prdDirectory;
    one.startedAt = "2026-10-06T12:00:00Z";
    one.origin = { kind: "planned_prd", path: startPath, title: "Rewards: Tiers", initiative: { path: "docs/initiatives/rewards", row: "Tiers" }, files: ["docs/initiatives/rewards/rewards-initiative-prds.md"], commit: git(sandbox!, repo, "rev-parse", "HEAD").trim(), committedAt: "2026-10-05T12:00:00Z" };
  });
  const withRun = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [started], probe: async () => ({ state: "not_running" }) });
  expect(withRun.items.filter(item => item.path === startPath)).toMatchObject([
    { id: line(startPath).id, group: "idle", where: "docs/initiatives/rewards/", lastChanged: sameInstant("2026-10-05T12:00:00Z") },
  ]);
});

it("dates source material from the origin topic and linked worktree that hold it, and labels unfinished intake when set aside (AC-FACTS-01, AC-RECENT-01)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "branch", "topic");
  git(sandbox, repo, "switch", "-qc", "author");
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-12T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/pickup", { "pickup-brief.md": "# Brief: Pickup\n" });
  git(sandbox, repo, "push", "-q", "origin", "HEAD:refs/heads/topic");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "branch", "-qD", "author");
  const staleTopic = join(sandbox.root, "stale-topic");
  git(sandbox, repo, "worktree", "add", "-q", staleTopic, "topic");
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-15T12:00:00Z";
  commitFiles(sandbox, staleTopic, "source-material/pickup", { "notes.md": "Topic not yet updated with the brief.\n" });
  // An earlier branch supplies the folder first, while a named worktree holds the latest commit.
  git(sandbox, repo, "switch", "-qc", "a-earlier");
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-11T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/crates", { "crates-brief.md": "# Brief: Crates\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  const worktree = join(sandbox.root, "side");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "z-linked", worktree);
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-13T12:00:00Z";
  commitFiles(sandbox, worktree, "source-material/crates", { "crates-brief.md": "# Brief: Crates\n\nLatest requirements.\n" });
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-10T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/returns/received", { "notes.md": "Original notes.\n" });
  // An older branch inherits received/ but the intake record itself exists on a later origin-only branch.
  git(sandbox, repo, "switch", "-qc", "a-inherited");
  commitFiles(sandbox, repo, "src", { "unrelated.ts": "export {};\n" });
  git(sandbox, repo, "switch", "-qc", "intake-author", "develop");
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-14T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/returns", { "returns-requirements-intake.md": "# Requirements intake: Returns\n" });
  git(sandbox, repo, "push", "-q", "origin", "HEAD:refs/heads/z-intake");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "branch", "-qD", "intake-author");
  sandbox.env.GIT_COMMITTER_DATE = "2026-10-10T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/labels/received", { "notes.md": "Original notes.\n" });
  const setAside = { schemaVersion: 1, repositories: { [repo]: { "source-material/labels": { at: "2026-10-14T12:00:00Z" } } } };
  const scan = () => scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), setAside });
  const withShared = await scan();
  expect(of(withShared, "notReady").map(({ path, lastChanged }) => ({ path, lastChanged }))).toEqual([
    { path: "source-material/returns", lastChanged: "2026-10-14T12:00:00.000Z" },
    { path: "source-material/crates", lastChanged: "2026-10-13T12:00:00.000Z" },
    { path: "source-material/pickup", lastChanged: "2026-10-12T12:00:00.000Z" },
  ]);
  const intake = { kind: "unfinished_intake", where: "source-material/labels/", branch: { name: "develop" }, lastChanged: "2026-10-10T12:00:00.000Z" };
  expect(of(withShared, "setAside")).toMatchObject([intake]);
  git(sandbox, repo, "remote", "set-head", "origin", "-d");
  git(sandbox, repo, "branch", "-m", "develop", "trunk");
  git(sandbox, repo, "update-ref", "-d", "refs/remotes/origin/develop");
  const withoutShared = await scan();
  expect(withoutShared.sharedBranch).toBeUndefined();
  expect(of(withoutShared, "setAside")).toMatchObject([{ ...intake, branch: { name: "trunk" } }]);
  expect(of(withoutShared, "notReady").find(item => item.path === "source-material/pickup")).toMatchObject({
    kind: "brief", branch: { name: "topic", marks: ["origin_only"] }, lastChanged: "2026-10-12T12:00:00.000Z",
  });
});

// Catches runs probed one after another, so one slow run's Kiln holds up every line after it (Kiln Home Next Step AC-NEXT-08).
it("asks every run's Kiln at once, so a slow answer holds up no other line (Kiln Home Next Step AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "docs/prds/slow", { "slow-prd.md": "# PRD: Slow\n" });
  commitFiles(sandbox, repo, "docs/prds/quick", { "quick-prd.md": "# PRD: Quick\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const slow = record(repo, "docs/prds/slow", () => undefined);
  const quick = record(repo, "docs/prds/quick", () => undefined);
  // Each run's Kiln answers only once the other has been asked too; asked one at a time, the first would give up and say it can't be read.
  const asked = new Set<SavedWork>();
  let bothAsked!: () => void;
  const both = new Promise<void>(resolve => { bothAsked = resolve; });
  const probe = async (work: SavedWork) => {
    asked.add(work);
    if (asked.size === 2) bothAsked();
    const answered = await Promise.race([both.then(() => true), new Promise<false>(resolve => setTimeout(() => resolve(false), 3_000))]);
    return answered ? { state: "waiting_for_you" as const, feature: "not_started" } : { state: "unreadable" as const, address: "http://127.0.0.1:4701/slow" };
  };
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [slow, quick], probe });
  for (const path of ["docs/prds/slow", "docs/prds/quick"]) expect(scan.items.find(one => one.path === path), path).toMatchObject({ state: { kind: "not_started", words: "Open, not started" } });
});
