// What the delivery audit found missing from the home screen's lines (Kiln Home Status and
// Navigation AC-TRACK-03, AC-GROUP-04, AC-GROUP-05, AC-BRANCH-02, AC-ASIDE-04): the count on every
// Needs you line during the build, a Folder missing line's stage, a source-material run's quiet,
// a line's branch where Kiln can't tell the shared branch, a set-aside line that worked while no
// home screen was open, and a line whose run this home is starting. Real repositories, real records
// and real session files; each run's Kiln as the probe reports it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newRequirements } from "../requirements/stages.js";
import { newPrdRecord } from "../state/new-record.js";
import { writePrdRecord, writeSessionRecord, type PrdRecord, type SessionRecord } from "../state/records.js";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { holding } from "../test-support/holds.js";
import type { TakeoverHold } from "../live/target.js";
import type { Group } from "./place.js";
import { scanRepository, type RepositoryScan } from "./scan.js";
import { homeExit } from "./home.js";
import type { RunProbe } from "../control/client.js";
import { createServer } from "node:net";
import { buildHomeList, startingRuns } from "./home.js";
import { projectList } from "./home-commands.js";
import { prdStateDirectory, stateRoot } from "../state/state-files.js";
import { processStartTime } from "../platform/process-start-time.js";

const of = (scan: RepositoryScan, ...groups: Group[]) => scan.items.filter(item => groups.includes(item.group));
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
const scanOf = (repo: string, works: SavedWork[], extra: Partial<Parameters<typeof scanRepository>[0]> = {}) =>
  scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }), ...extra });
const at = "2026-11-27T01:00:00Z";
const phases = { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n", "phase-3-three.md": "# Phase 3: Three\n" };

// Catches a Needs you line during the build that gives no "N of M phases built" when the stop isn't a phase, and a Folder missing line that names neither the stage nor the count.
it("gives the phase count on every Needs you line during the build, whatever stopped, and the stage on a Folder missing line (AC-TRACK-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const names = ["preflight", "audit", "billing", "live", "preparing", "merging", "gone", "drafting", "pushing"];
  for (const name of names) commitFiles(sandbox, repo, `docs/prds/${name}`, { [`${name}-prd.md`]: `# PRD: ${name}\n`, ...(name === "drafting" ? {} : phases) });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const stop = { kind: "done_check", at, checkedAt: at, checks: [{ name: "Report", passed: false }] };
  const started = (name: string, change: (one: PrdRecord) => void = () => undefined) => record(repo, `docs/prds/${name}`, one => { one.startedAt = at; one.settings.featureBranch = "develop"; change(one); });
  const works = [
    started("preflight", one => { one.phases["preflight-1"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop } as unknown as PrdRecord["phases"][string]; }),
    started("audit", one => { one.phases["audit-1"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop } as unknown as PrdRecord["phases"][string]; }),
    started("pushing", one => { one.phases["2"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { ...stop, ownStep: { step: "push", detail: "rejected" } } } as unknown as PrdRecord["phases"][string]; }),
    started("billing", one => { one.billing = { hold: { phaseKey: "2" } } as unknown as NonNullable<PrdRecord["billing"]>; }),
    started("live"),
    started("preparing"),
    started("merging"),
    started("gone", one => {
      one.setupCompletedAt = at;
      one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, baseBranch: "develop", worktreePath: join(sandbox!.root, "no-such-worktree"), setupCompletedAt: at }] as unknown as PrdRecord["repositories"];
    }),
    started("drafting", one => {
      one.requirements = { ...newRequirements(), stages: [{ activityId: "a1", key: "prd-writing-standards#1", task: "stage", expected: { skill: "prd-writing-standards", title: "Write the PRD" }, ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], reaches: [], pushedSha: "b".repeat(40), startedAt: at }] };
      one.setupCompletedAt = at;
      one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, baseBranch: "develop", worktreePath: join(sandbox!.root, "also-gone"), setupCompletedAt: at }] as unknown as PrdRecord["repositories"];
    }),
  ];
  // A live run stopped at Needs you with no stop recorded yet.
  const probes = new Map<SavedWork, RunProbe>([[works.find(work => work.canonical === "docs/prds/live")!, { state: "waiting_for_you", feature: "needs_you", line: { working: false, held: false, paused: false } }],
    // A finished run whose preparation of new phases stopped (Kiln Follow Your Run UI AC-JOURNEY-04).
    [works.find(work => work.canonical === "docs/prds/preparing")!, { state: "waiting_for_you", feature: "complete", line: { working: false, held: false, paused: false, preparation_stopped: true } }],
    // A finished run whose merge or push a restart left part way (Kiln Follow Your Run UI AC-JOURNEY-04).
    [works.find(work => work.canonical === "docs/prds/merging")!, { state: "waiting_for_you", feature: "complete", line: { working: false, held: false, paused: false, words: { kind: "interrupted", label: "Interrupted" } } }]]);
  const scan = await scanOf(repo, works, { probe: async work => probes.get(work) ?? { state: "not_running" } });
  const sentence = (title: string) => of(scan, "needsYou").find(item => item.title === title)?.nextStep?.title;
  // Every one of them leads with Needs you, the sentence its action (Kiln Home Next Step AC-NEXT-05).
  expect(of(scan, "needsYou").filter(item => item.nextStep?.lead !== "Needs you").map(item => item.title)).toEqual([]);
  expect(sentence("preflight")).toMatch(/^.+ stopped, with 1 of 3 phases built\. Kiln couldn't confirm: Report\.$/);
  expect(sentence("audit")).toMatch(/^.+ stopped, with 1 of 3 phases built\. Kiln couldn't confirm: Report\.$/);
  expect(sentence("billing")).toBe("Build stopped in phase 2, with 1 of 3 phases built.");
  expect(sentence("live")).toBe("The run stopped, with 1 of 3 phases built.");
  expect(sentence("preparing")).toBe("Preparing the new phases stopped. Open it and retry the preparation.");
  expect(sentence("gone")).toBe("The folder Kiln set this run up in is gone. 1 of 3 phases built. Open it to set the run up again.");
  expect(sentence("drafting")).toBe("The folder Kiln set this run up in is gone. Write the PRD. Open it to set the run up again.");
  expect(of(scan, "workingNow", "needsYou", "idle").find(item => item.title === "merging")?.state).toEqual({ kind: "paused", words: "Interrupted" });
  // A stop at Kiln's own push during the build gives the count too.
  expect(sentence("pushing")).toBe("Build stopped in phase 2, with 1 of 3 phases built. Kiln couldn't push the feature branch.");
});

// Catches a closed run's line that names a stage where its own header says only Paused, or the other way round (Kiln Follow Your Run UI AC-JOURNEY-04).
it("names a paused stage by its number, and feedback or a review made again not at all", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const stage = (activityId: string, key: string, task: "stage" | "review" | "feedback", pushed = true) => ({ activityId, key, task, ...(task === "stage" ? { expected: { skill: key.split("#")[0]!, title: key } } : {}), ran: pushed && task === "stage" ? [{ skill: key.split("#")[0]!, title: key }] : [], reaches: [], startedAt: `2026-11-01T0${activityId.slice(1)}:00:00Z`, ...(pushed ? { pushedSha: "b".repeat(40) } : {}) });
  const first = stage("a1", "prd-writing-standards#1", "stage"), review = stage("a2", "kiln:early", "review");
  const cases = { numbered: [first, stage("a3", "design#1", "stage", false)], feedback: [first, review, stage("a3", "feedback#1", "feedback", false)], again: [first, review, stage("a3", "kiln:early", "review", false)] };
  for (const title of Object.keys(cases)) commitFiles(sandbox, repo, `docs/prds/${title}`, { [`${title}-prd.md`]: `# ${title}\n` });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const works = Object.entries(cases).map(([title, stages]) => record(repo, `docs/prds/${title}`, one => {
    one.startedAt = at;
    one.requirements = { ...newRequirements(), planFingerprint: "f", stages } as unknown as NonNullable<PrdRecord["requirements"]>;
    one.liveControl = holding({ target: { activityKey: "req-a3" }, requestedAt: at, releasedAt: at } as unknown as TakeoverHold);
  }));
  const scan = await scanOf(repo, works);
  const words = Object.fromEntries((["workingNow", "needsYou", "idle"] as const).flatMap(group => of(scan, group)).map(item => [item.title, item.state?.words]));
  expect(words).toEqual({ numbered: "Paused in stage 2", feedback: "Paused", again: "Paused" });
});

// Catches a Folder missing line for a run from source material, whose PRD isn't written yet, that names no stage.
it("names the stage reached on a Folder missing line for a run from source material (AC-TRACK-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const run = record(repo, "source-material/boxes", one => {
    delete one.prdDirectory;
    one.origin = { kind: "brief", path: "source-material/boxes", title: "Boxes", files: [], commit: "a".repeat(40), committedAt: at };
    one.startedAt = at; one.setupCompletedAt = at; one.settings.featureBranch = "feature/boxes";
    one.requirements = { ...newRequirements(), stages: [{ activityId: "a1", key: "prd-writing-standards#1", task: "stage", expected: { skill: "prd-writing-standards", title: "Write the PRD" }, ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], reaches: [], pushedSha: "b".repeat(40), startedAt: at }] };
    one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, baseBranch: "develop", worktreePath: join(sandbox!.root, "no-such-worktree"), setupCompletedAt: at }] as unknown as PrdRecord["repositories"];
  });
  const scan = await scanOf(repo, [run]);
  expect(of(scan, "needsYou").map(item => [item.title, item.state?.kind, item.nextStep?.lead, item.nextStep?.title])).toEqual([["Boxes", "folder_missing", "Needs you", "The folder Kiln set this run up in is gone. Write the PRD. Open it to set the run up again."]]);
});

// Catches an Idle line for a run from source material that never says how long ago its documents changed.
it("says how long ago a source-material run's documents last changed, on its branch once it has one (AC-GROUP-04)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-20T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitFiles(sandbox, repo, "source-material/tags", { "tags-brief.md": "# Brief: Tags\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // The tags run's branch changed its source material later.
  git(sandbox, repo, "switch", "-q", "-c", "feature/tags");
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-25T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/tags", { "notes.md": "More\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  git(sandbox, repo, "switch", "-q", "develop");
  const fromSource = (folder: string) => record(repo, `source-material/${folder}`, one => {
    delete one.prdDirectory;
    one.origin = { kind: "brief", path: `source-material/${folder}`, title: folder, files: [], commit: "a".repeat(40), committedAt: at };
    one.startedAt = at;
    one.settings.featureBranch = `feature/${folder}`;
    one.requirements = { ...newRequirements(), stages: [] };
  });
  const scan = await scanOf(repo, [fromSource("boxes"), fromSource("tags")]);
  const line = (title: string) => of(scan, "idle").find(item => item.title === title);
  expect(Date.parse(line("boxes")!.lastChanged!)).toBe(Date.parse("2026-11-20T12:00:00Z"));
  expect(Date.parse(line("tags")!.lastChanged!)).toBe(Date.parse("2026-11-25T12:00:00Z"));
  // Its reason starts from the run and its source material, and gives the date its documents last changed (Kiln Home Why Is This Here AC-WHY-04, AC-WHY-05, Idle row).
  expect(line("boxes")!.why).toMatchObject({ because: "Its PRD isn't written yet, and Kiln can't tell its next step.", changed: line("boxes")!.lastChanged,
    facts: expect.arrayContaining(["A Kiln run started from source-material/boxes/ on feature/boxes.", "Its PRD isn't written yet.", "No Kiln run is working on it."]),
    move: "Kiln shows it under Finished once its PRD is written and built (a Closed line on the PRD or on each of its phases) and feature/boxes is merged into develop.", sharedBranch: "develop" });
});

// Catches lines that name no branch where Kiln can't tell the shared branch: source material, and a started run whose branch isn't made yet.
it("names a line's branch where Kiln can't tell the shared branch: the branch holding the material, the checkout's for material not committed, and a started run's own (AC-BRANCH-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  // Material only on a branch of origin's, not on this machine.
  git(sandbox, repo, "switch", "-q", "-c", "brief/far");
  commitFiles(sandbox, repo, "source-material/far", { "far-brief.md": "# Brief: Far\n" });
  git(sandbox, repo, "push", "-q", "origin", "brief/far");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "branch", "-qD", "brief/far");
  mkdirSync(join(repo, "source-material", "loose"), { recursive: true });
  writeFileSync(join(repo, "source-material", "loose", "loose-brief.md"), "# Brief: Loose\n");
  const run = record(repo, "docs/prds/waiting", one => { one.startedAt = at; one.settings.featureBranch = "feature/waiting"; });
  const scan = await scanOf(repo, [run]);
  expect(scan.sharedBranch).toBeUndefined();
  const line = (title: string) => scan.items.find(item => item.title.toLowerCase() === title);
  expect(line("boxes")?.branch).toEqual({ name: "develop", marks: [] });
  expect(line("loose")?.branch).toEqual({ name: "develop", marks: ["not_committed"] });
  expect(line("waiting")?.branch).toEqual({ name: "feature/waiting", marks: [] });
  expect(line("far")?.branch).toEqual({ name: "brief/far", marks: ["origin_only"] });
});

// Catches a set-aside line that worked while no home screen was open staying set aside once it went quiet.
it("takes a line out of Set aside once its run has worked since it was set aside, and reports its entry for removal (AC-ASIDE-04)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  for (const name of ["worked", "quiet"]) commitFiles(sandbox, repo, `docs/prds/${name}`, { [`${name}-prd.md`]: `# PRD: ${name}\n`, ...phases });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const asideAt = "2026-12-01T00:00:00Z";
  const started = (name: string) => record(repo, `docs/prds/${name}`, one => { one.startedAt = at; one.settings.featureBranch = "develop"; one.phases["2"] = { sessionIds: ["s1"], finishedByPerson: false, repositories: {} } as unknown as PrdRecord["phases"][string]; });
  const worked = started("worked");
  const quiet = started("quiet");
  // A run whose only work since is a requirements stage it started.
  commitFiles(sandbox, repo, "docs/prds/staged", { "staged-prd.md": "# PRD: staged\n" });
  const staged = record(repo, "docs/prds/staged", one => { one.startedAt = at; one.settings.featureBranch = "develop"; one.requirements = { ...newRequirements(), stages: [{ activityId: "s1", key: "kiln:next", task: "stage", ran: [], reaches: [], startedAt: "2026-12-02T08:00:00Z" }] }; });
  // Phase 2's session ran after the line was set aside (a kiln run with no home screen open), and was interrupted with nothing recorded but its run.
  const session = (startedAt: string, endedAt = startedAt) => ({ schemaVersion: 4, agentId: "claude_code", sessionId: "s1", kind: "phase", phaseId: "2", runs: [{ cause: "launch", startedAt, endedAt }] }) as unknown as SessionRecord;
  writeSessionRecord(worked.directory, session("2026-12-02T09:00:00Z"));
  // An unfinished run Kiln closed when the run was only opened, without Start: its end is no work.
  writeSessionRecord(quiet.directory, session("2026-11-28T09:00:00Z", "2026-12-02T10:00:00Z"));
  const setAside = { schemaVersion: 1, repositories: { [repo]: { "docs/prds/worked": { at: asideAt }, "docs/prds/quiet": { at: asideAt }, "docs/prds/staged": { at: asideAt } } } };
  const scan = await scanOf(repo, [worked, quiet, staged], { setAside });
  expect(of(scan, "setAside").map(item => item.title)).toEqual(["quiet"]);
  expect(of(scan, "idle").map(item => item.title).sort()).toEqual(["staged", "worked"]);
  expect(scan.workedSinceAside.map(one => one.path).sort()).toEqual(["docs/prds/staged", "docs/prds/worked"]);
});

// Catches a Needs you line moving to Idle as "Kiln can't read its state" while the run this home opened starts up.
it("keeps a line's placing from its record while the run this home is starting can't answer yet (AC-GROUP-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "docs/prds/stopped", { "stopped-prd.md": "# PRD: stopped\n", ...phases });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const stopped = record(repo, "docs/prds/stopped", one => {
    one.startedAt = at; one.settings.featureBranch = "develop";
    one.phases["2"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at, checkedAt: at, checks: [] } } as unknown as PrdRecord["phases"][string];
  });
  const unreadable = async (): Promise<RunProbe> => ({ state: "unreadable", address: "http://127.0.0.1:4710/stopped" });
  const starting = await scanOf(repo, [stopped], { probe: unreadable, starting: work => work === stopped });
  expect(of(starting, "needsYou").map(item => [item.title, item.state?.kind, item.nextStep?.lead, item.nextStep?.title, item.starting])).toEqual([["stopped", "needs_you", "Needs you", "Build stopped in phase 2, with 1 of 3 phases built.", true]]);
  // Exit Kiln still stops it, as a run whose state can't be read (AC-EXIT-02).
  const lines = starting.items.map(item => ({ ...item, startedHere: true as const }));
  expect(homeExit(lines, "open").stops).toEqual([{ id: lines[0]!.id, title: "stopped", unreadable: true }]);
  // Not one this home is starting: its Kiln can't be read, and the line says so under Idle.
  const other = await scanOf(repo, [stopped], { probe: unreadable });
  expect(of(other, "idle").map(item => [item.title, item.state?.kind])).toEqual([["stopped", "unreadable"]]);
});

// Catches the list build that reads a run this home is starting, its lock held and its control API not yet served, as "Kiln can't read its state" under Idle.
it("keeps a starting run's Needs you placing through the list build, with the real probe of a held lock and nothing serving, and stops it on exit (AC-GROUP-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "docs/prds/stopped", { "stopped-prd.md": "# PRD: stopped\n", ...phases });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const directory = "docs/prds/stopped";
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: directory, featureName: "stopped", settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: "stopped", prdDirectoryFromRoot: directory }, undefined) });
  one.startedAt = at; one.settings.featureBranch = "develop";
  one.phases["2"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at, checkedAt: at, checks: [] } } as unknown as PrdRecord["phases"][string];
  const stateDirectory = prdStateDirectory(stateRoot(sandbox.env), repo, "shop", directory);
  writePrdRecord(stateDirectory, one);
  // The lock a starting `kiln run` holds: this live process, on a port nothing serves yet.
  const port = await new Promise<number>(done => { const server = createServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
  writeFileSync(join(stateDirectory, "instance.lock"), JSON.stringify({ pid: process.pid, processStartTime: await processStartTime(process.pid), port }), { mode: 0o600 });
  const scope = { kind: "repository" as const, path: repo, name: "shop", repositories: [{ name: "shop", path: repo }] };
  const starting = await buildHomeList(scope, sandbox.env, "git", { status: "none" }, { starting: work => work.directory === stateDirectory, startedHere: () => true });
  expect(starting.needsYou.map(item => [item.title, item.state?.kind, item.starting])).toEqual([["stopped", "needs_you", true]]);
  expect(starting.exit.stops).toEqual([{ id: starting.needsYou[0]!.id, title: "stopped", unreadable: true }]);
  // The home's own answer, made as it makes it when a build begins, reads the runs it spawned as each probe is read: a run it spawns while a build is already under way is still starting in that build's list.
  type Spawned = Parameters<typeof startingRuns>[0] extends Iterable<infer Child> ? Child : never;
  const children = new Set<Spawned>();
  const spawned: Spawned = { process: { exitCode: null, signalCode: null }, stateDirectory };
  const underWay = buildHomeList(scope, sandbox.env, "git", { status: "none" }, { starting: startingRuns(children) });
  children.add(spawned);
  expect((await underWay).needsYou.map(item => [item.title, item.starting])).toEqual([["stopped", true]]);
  // One whose view answers just after its probe gave up was starting while it was probed, so that list still places it from its record.
  const answeredAfter = await buildHomeList(scope, sandbox.env, "git", { status: "none" }, { starting: startingRuns(children), onProbe: () => { spawned.readyAt = performance.now(); } });
  expect(answeredAfter.needsYou.map(item => [item.title, item.starting])).toEqual([["stopped", true]]);
  // Once it no longer counts as starting, the same lock reads as a Kiln whose state can't be read: here its view answered before the probe began.
  const answeredBefore = await buildHomeList(scope, sandbox.env, "git", { status: "none" }, { starting: startingRuns(children) });
  expect(answeredBefore.idle.map(item => [item.title, item.state?.kind])).toEqual([["stopped", "unreadable"]]);
  // One this home started, no longer starting, whose state can't be read: Exit Kiln lists it as such and counts it as working, so the one Exit Kiln isn't offered and both exit choices are (AC-EXIT-02).
  const startedUnread = await buildHomeList(scope, sandbox.env, "git", { status: "none" }, { startedHere: () => true });
  expect(startedUnread.exit.stops).toEqual([{ id: startedUnread.idle[0]!.id, title: "stopped", unreadable: true }]);
  // Its reason says Kiln can't read its run, and can't place it until it can (Kiln Home Why Is This Here AC-WHY-04, AC-WHY-05, the Idle rows).
  expect([startedUnread.idle[0]!.why?.because, startedUnread.idle[0]!.why?.move]).toEqual(["Its Kiln run is running, but Kiln can't read its state.", "Kiln places it once it can read its run's state."]);
  const projected = projectList(startedUnread, { running: true, address: "http://127.0.0.1:4790" });
  // The command lists no reason: that is the page's alone (Kiln Home Why Is This Here, Out of Scope).
  expect((projected.idle as Record<string, unknown>[])[0]).not.toHaveProperty("why");
  // Its Set aside isn't available from the command line, and says why (AC-CLI-02).
  expect((projected.idle as { controls: unknown[] }[])[0]!.controls[0]).toMatchObject({ name: "set-aside", available: false, reason: "Kiln can't read this run's state, so it may be working; it can't be set aside." });
  const controls = projected.controls as { name: string; mode?: string; available: boolean }[];
  expect(controls.filter(one => one.name === "exit").map(one => [one.mode, one.available])).toEqual([["after_current_step", true], ["now", true], ["nothing_working", false]]);
}, 30_000);
