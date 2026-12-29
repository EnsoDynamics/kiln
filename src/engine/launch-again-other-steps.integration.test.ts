// Launching a session again when its launch ended before it began (Kiln Run It Again, Phase 1), for
// the steps a plain build doesn't run and for Kiln's other agents: the audits and a batch of test
// fixes, a push of the plan, a requirements stage, and a phase on Codex and on Antigravity. Real
// engine, real Git and real processes; no paid model calls. Claude Code's build steps are in
// launch-again.integration.test.ts, and Cursor in cursor-build.integration.test.ts.

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { ANTIGRAVITY_OWNERSHIP_UNKNOWN } from "../agents/antigravity-conversation.js";
import { auditKey } from "../audit/workflow.js";
import * as helperProcess from "../platform/helper-process.js";
import * as stateFiles from "../state/state-files.js";
import type { LocalServer } from "../server/local-server.js";
import { planPushKey } from "../state/activity-keys.js";
import { readPrdRecord, writePrdRecord } from "../state/records.js";
import { antigravityHarness } from "../test-support/antigravity-engine.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { PRD } from "../test-support/fixture-documents.js";
import { git } from "../test-support/git-repositories.js";
import { heldAcrossRestart } from "../test-support/held-instruction.js";
import { blindToLeftovers, expectCarriedOnFromEarlier, expectedEarlier, expectEndedByRestart, expectLaunchedAgain, expectWaitedToLook, failingLaunches, IDENTITY_FAILURE, instruct, killedOutright, leftByEarlierKiln, processRunning, recordsOf, slowTerminalChecks, type IdentityOutcome } from "../test-support/launch-failures.js";
import { runPrdOn } from "../test-support/model-choices.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { Engine } from "./engine.js";
import { recordedPlan } from "./plan-reading.js";
import { observePlan, retainBaseline } from "./plan-reconciliation.js";
import { buildSnapshot } from "./snapshot.js";
import { prdTreeAtHead } from "./worktree-setup.js";

let h: Harness;
let launches: ReturnType<typeof failingLaunches>;
let server: LocalServer | undefined; let release: (() => void) | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await server?.close(); server = undefined; release?.(); release = undefined;
  await h.cleanup(); await codex?.sandbox.cleanup(); codex = undefined;
});
const failing = (outcomes: IdentityOutcome[]) => (launches = failingLaunches(outcomes)).controls;
const again: IdentityOutcome[] = ["fails", "ok"];
const detailsOf = (key: string) => buildSnapshot(h.engine).activities!.find(one => one.id === key)!.details;

const auditFiles = {
  "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  "value.mjs": "export const value = () => 42;\n",
  "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
};
const audit = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
/** Runs the audits until the run stops or finishes, or until `reached`. */
async function auditRun(outcomes: IdentityOutcome[], auditSessions: unknown[], reached?: () => boolean): Promise<void> {
  h = await createHarness({ folder: "proof", files: auditFiles, sessions: [], auditCycles: true, engineOptions: { launchControls: failing(outcomes) } });
  h.useGithubOrigin();
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions }));
  const hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
  server = hosted.server; release = hosted.release;
  expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await (reached ? waitFor(reached) : h.engine.settled());
}
const auditKeys = () => h.engine.record.completionAudits!.activities.map(auditKey);

it("launches a delivery audit, a test audit and a batch of test fixes again", async () => {
  await auditRun([...again, ...again, ...again], [audit(), audit({ continueTest: true, fixBatches: [{ criteria: ["AC-PROOF-01"] }] }), audit()]);
  expect(h.engine.record.completedAt, JSON.stringify(buildSnapshot(h.engine).needsYou)).toBeDefined();
  expect(auditKeys()).toHaveLength(3);
  for (const key of auditKeys()) { expectLaunchedAgain(h.engine, key); expect(detailsOf(key)!.earlierLaunches, key).toEqual(expectedEarlier(h.engine, key)); }
  // Each is one activity with one session of its own work, so no audit loop was used by a launch that failed.
  for (const activity of h.engine.record.completionAudits!.activities) expect(activity.sessionIds).toEqual(recordsOf(h.engine, auditKey(activity)).map(one => one.sessionId));
  expect(launches.pids.filter(processRunning)).toEqual([]);
}, 120_000);

it("stops a delivery audit, then a test audit, whose three launches ended before they began, with what Kiln found (AC-RETRY-03)", async () => {
  const never: IdentityOutcome[] = ["fails", "fails", "fails"];
  await auditRun([...never, "ok", ...never], [audit(), audit()]);
  /** The stopped audit's page, for the audit that was just launched three times. */
  const stopped = (kind: "delivery_audit" | "test_audit") => {
    const key = auditKeys().at(-1)!;
    expect(buildSnapshot(h.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: key, audit: { kind, began: false, mainCard: "run_again" }, launchFailure: { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) } } });
    expect(recordsOf(h.engine, key).map(one => one.runs[0]!.launchTry)).toEqual([1, 2, 3]);
  };
  stopped("delivery_audit");
  expect(await instruct(h.engine, "run-audit-again")).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  expect(auditKeys()).toHaveLength(2);
  stopped("test_audit");
  // Its page's own way on still works, and the run goes on to its pull request.
  expect(await instruct(h.engine, "check-again")).toMatchObject({ state: "completed" });
  await h.engine.settled();
  expect(h.engine.commands.all().filter(one => one.state === "in_progress")).toEqual([]);
  expect(h.engine.commands.blocked).toBe(false);
}, 60_000);

it("stops a batch of test fixes whose three launches ended before they began, with what Kiln found (AC-RETRY-03)", async () => {
  await auditRun(["ok", "ok", "fails", "fails", "fails"], [audit(), audit({ continueTest: true, fixBatches: [{ criteria: ["AC-PROOF-01"] }] })]);
  expect(auditKeys()).toHaveLength(3); const key = auditKeys()[2]!;
  const { needsYou, feature } = buildSnapshot(h.engine);
  expect(feature.state).toBe("needs_you");
  expect(needsYou).toMatchObject({ phaseId: key, launchFailure: { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) } });
  expect(needsYou!.audit).toBeUndefined();
  expect(recordsOf(h.engine, key).map(one => one.runs[0]!.launchTry)).toEqual([1, 2, 3]);
}, 60_000);

it("saves the end of a batch of test fixes Kiln was killed during, before anything says it works (AC-LIVE-02)", async () => {
  await auditRun([], [audit(), audit({ continueTest: true, fixBatches: [{ criteria: ["AC-PROOF-01"] }] }), { actions: [{ touch: "fixing" }, { work: "npm test" }] }], () => existsSync(join(h.engine.worktreePath, "fixing")));
  expect(h.engine.record.completionAudits!.activities.at(-1)).toMatchObject({ kind: "test_audit", continuationIndex: 2 });
  await expectEndedByRestart(h, auditKeys()[2]!);
}, 60_000);

/** A finished run whose plan gained a phase, accepted as its next work, so its first session is a push of the plan: that step's key. */
async function pushingPlan(outcomes: IdentityOutcome[], launchBackoffMs: [number, number], push: ScenarioSession = { actions: [{ bash: "git push -q origin develop" }, { result: "Pushed." }, { exit: 0 }] }): Promise<{ planPush: string; execution: string }> {
  const directory = "docs/prds/comet-library";
  h = await createHarness({
    folder: "comet-library", auditCycles: true, engineOptions: { launchControls: failing(outcomes), launchBackoffMs },
    sessions: [push, { actions: [{ result: "Started phase 9." }, { exit: 0 }] }],
    files: { "comet-prd.md": "# PRD: Comet\n\n## Acceptance Criteria\n\n- [ ] **AC-COMET-01** Find books.\n", "comet-technical-design.md": "# Design\nCatalog.\n", "phase-1-catalog.md": "# Phase 1: Catalog\n\n**Closed:** 2026-10-01\n\n## Acceptance criteria covered\nAC-COMET-01\n" },
  });
  h.useGithubOrigin();
  const source = observePlan(h.repository, directory); const revision = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
  const record = h.engine.record;
  record.repositories = [{ name: "acme-shop", kind: "prd", mainCheckoutPath: h.repository, github: "acme/acme-shop", baseBranch: "develop", worktreePath: join(h.sandbox.root, "old-workspace"), baseCommit: revision, setupCompletedAt: "2026-10-01T10:00:00Z" }];
  record.setupCompletedAt = "2026-10-01T10:00:00Z"; record.startedAt = "2026-10-01T10:00:00Z"; record.completedAt = "2026-10-01T12:00:00Z";
  record.plan = recordedPlan(source.plan);
  for (const [key, doneAt] of [["1", "2026-10-01T11:00:00Z"], ["pr", "2026-10-01T12:00:00Z"]] as const) record.phases[key] = { doneAt, sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
  record.planReconciliation = { baselineId: retainBaseline(h.stateDirectory, { formatVersion: 1, normalizerVersion: 1, prdDirectory: directory, active: source, sources: [], completions: { "1": { kind: "external", revision } } }).id };
  record.pullRequests = [{ repository: "acme-shop", number: 12, title: "Comet catalog delivered", url: "https://github.com/acme/acme-shop/pull/12", head: "feature/comet-library", base: "develop", commits: 2, additions: 20, deletions: 0 }];
  h.setPullRequestViews({ "acme/acme-shop#12": recordedPullRequest("merged", { number: 12, base: "develop", url: "https://github.com/acme/acme-shop/pull/12", mergeCommit: revision }) });
  writePrdRecord(h.stateDirectory, record);
  writeFileSync(join(h.repository, directory, "phase-9-lending.md"), "# Phase 9: Lending\n\n## Acceptance criteria covered\nAC-COMET-01\n\n## Phase dependencies\n1.\n");
  git(h.sandbox, h.repository, "add", join(directory, "phase-9-lending.md")); git(h.sandbox, h.repository, "commit", "-qm", "docs(comet): add lending");

  const check = await h.engine.checkCompletedPlan();
  const execution = record.executionId!;
  const answer = await h.engine.continuationCommand("accept", { proposalId: check.result!.proposal!.id, executionId: execution, commandId: "continue-1", statusToken: h.engine.controlView().token });
  const { planPush } = answer as { planPush: string };
  expect(planPush.startsWith(planPushKey("")), JSON.stringify(answer)).toBe(true);
  return { planPush, execution };
}

it("stops a push of the plan whose three launches ended before they began, with what Kiln found and nothing pushed (AC-RETRY-03)", async () => {
  const { planPush } = await pushingPlan(["fails", "fails", "fails"], [20, 20]);
  const pushed = git(h.sandbox, h.origin, "rev-parse", "refs/heads/develop").trim();
  await waitFor(() => buildSnapshot(h.engine).needsYou !== undefined); await h.engine.settled();
  expect(buildSnapshot(h.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: planPush, kind: "plan_push_check", launchFailure: { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) } } });
  expect(recordsOf(h.engine, planPush).flatMap(one => one.runs)).toMatchObject([1, 2, 3].map(launchTry => ({ launchTry, handoff: "not_started" })));
  expect(git(h.sandbox, h.repository, "rev-parse", "HEAD").trim()).not.toBe(pushed);
  expect(git(h.sandbox, h.origin, "rev-parse", "refs/heads/develop").trim()).toBe(pushed);
  expect(h.engine.commands.all().filter(one => one.state === "in_progress")).toEqual([]);
  expect(h.engine.commands.blocked).toBe(false);
}, 60_000);

it("saves the end of a push of the plan Kiln was killed during, before anything says it works (AC-LIVE-02)", async () => {
  const { planPush } = await pushingPlan([], [20, 20], { actions: [{ work: "npm test" }] });
  await expectEndedByRestart(h, planPush);
}, 60_000);

it("launches a push of the plan again, though Kiln is killed before the second launch", async () => {
  const { planPush, execution } = await pushingPlan(["fails", "ok"], [60_000, 60_000]);
  await waitFor(() => launches.pids.length === 1 && recordsOf(h.engine, planPush).at(-1)?.runs[0]?.endedAt !== undefined && !h.engine.commands.all().some(one => one.state === "in_progress"));
  // The next Kiln makes that launch once Resume Kiln is pressed (Kiln Run It Again AC-HOLD-04).
  const again = await killedOutright(h);
  expect(await again.prepare()).toEqual({ ok: true });
  await again.decide({ review: true });
  expect(buildSnapshot(again).restartReview).toMatchObject({ activityKey: planPush });
  await heldAcrossRestart(h);
  expect(await h.engine.start()).toEqual({ ok: true });
  await waitFor(() => launches.pids.length >= 2 && recordsOf(h.engine, planPush).at(-1)?.runs[0]?.handoff === "confirmed");
  expectLaunchedAgain(h.engine, planPush);
  await waitFor(() => git(h.sandbox, h.origin, "rev-parse", "refs/heads/develop").trim() === git(h.sandbox, h.repository, "rev-parse", "HEAD").trim());
  // Once the build it opened has started, its row still lists the launch, read from the run it was part of.
  await waitFor(() => h.engine.record.executionId !== execution);
  await h.engine.settled();
  expect(detailsOf(planPush)!.earlierLaunches).toEqual([{ at: expect.any(String), found: expect.stringContaining(IDENTITY_FAILURE) }]);
}, 60_000);

it("stops a requirements stage after its third launch, and launches it again when it is started again", async () => {
  const folder = "count-boxes"; const prd = `docs/prds/${folder}/${folder}-prd.md`;
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, engineOptions: { launchControls: failing(["fails", "fails", "fails", ...again]) }, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft PRD" }, { result: "I need an answer." }, { exit: 0 }] },
  ] });
  // The plan Kiln reads for a requirements run is a helper read, which takes no launch of the stage's.
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const stage = () => `req-${h.engine.record.requirements!.stages.at(-1)!.activityId}`;
  expect(buildSnapshot(h.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: stage(), case: "could_not_start", launchFailure: { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) } } });
  expect(h.engine.commands.all().at(-1)).toMatchObject({ state: "failed", effects: { session: "not_started" } });
  expect(await instruct(h.engine, "start-again")).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  // Its three launches, then the two of the series the person started.
  expectLaunchedAgain(h.engine, stage(), recordsOf(h.engine, stage()).slice(3));
  expect(buildSnapshot(h.engine).needsYou!.earlierLaunches).toEqual([{ at: expect.any(String), found: expect.stringContaining(IDENTITY_FAILURE) }]);
  expect(launches.pids.filter(processRunning)).toEqual([]);
}, 60_000);

it("launches a requirements stage again, though Kiln is killed before the second launch (AC-HOLD-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", engineOptions: { launchControls: failing(again), launchBackoffMs: [60_000, 60_000] }, sessions: [
    { actions: [{ result: "I need an answer." }, { exit: 0 }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  const stage = () => `req-${h.engine.record.requirements!.stages.at(-1)!.activityId}`;
  await waitFor(() => launches.pids.length === 1 && recordsOf(h.engine, stage()).at(-1)?.runs[0]?.endedAt !== undefined && !h.engine.commands.all().some(one => one.state === "in_progress"));
  const engine = await killedOutright(h);
  expect(await engine.prepare()).toEqual({ ok: true });
  await engine.decide({ review: true }); await engine.settled();
  expect(buildSnapshot(engine)).toMatchObject({ restartReview: { activityKey: stage() } });
  expect(launches.pids).toHaveLength(1); expect(engine.commands.blocked).toBe(false);
  expect(await engine.start()).toEqual({ ok: true }); await engine.settled();
  expectLaunchedAgain(engine, stage());
}, 60_000);

it("lists the launches before a requirements stage that has begun while a restarted Kiln waits to go on with it (AC-RETRY-02)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", engineOptions: { launchControls: failing(again), launchBackoffMs: [20, 20] }, sessions: [
    { actions: [{ text: "Drafting." }, { waitForFile: join("no", "such", "file") }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => h.engine.current?.latestLine?.text?.includes("Drafting.") === true, 30_000);
  // Its Session card lists it from the moment it works.
  const drafting = `req-${h.engine.record.requirements!.stages.at(-1)!.activityId}`;
  expect(buildSnapshot(h.engine).current).toMatchObject({ phaseId: drafting, earlierLaunches: expectedEarlier(h.engine, drafting) });
  const engine = await killedOutright(h);
  expect(await engine.prepare()).toEqual({ ok: true });
  await engine.decide({ review: true }); await engine.settled();
  const stage = engine.record.requirements!.stages.at(-1)!;
  const view = buildSnapshot(engine);
  expect(view.restartReview).toMatchObject({ activityKey: `req-${stage.activityId}` });
  expect(view.requirements!.rows.find(row => row.activityId === stage.activityId)).toMatchObject({ state: "next", details: { earlierLaunches: expectedEarlier(engine, `req-${stage.activityId}`) } });
}, 60_000);

/** Replies to phase 1's stopped conversation, whose reopening fails once: the same conversation is opened again, with the reply sent once. */
async function replyLaunchedAgain(): Promise<void> {
  expect(await instruct(h.engine, "reply", { message: "The orders table." })).toMatchObject({ state: "completed", outcome: "session_resumed", effects: { session: "resumed", reply: "submitted" } });
  await h.engine.settled();
  const runs = recordsOf(h.engine, "1")[1]!.runs;
  expect(runs.map(run => [run.launchTry, run.handoff])).toEqual([[2, "confirmed"], [1, "not_started"], [2, "confirmed"]]);
  expect(runs[2]!.control!.promptDigest).toBe(runs[1]!.control!.promptDigest);
}

/** Phase 1 on Codex, not yet started. */
async function onCodex(outcomes: IdentityOutcome[], launchBackoffMs: [number, number] = [20, 20]): Promise<void> {
  h = await createHarness({ sessions: [], claude: join("missing", "claude") });
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: () => Promise.resolve([]) }, launchControls: failing(outcomes), launchBackoffMs, processWatchMs: 50 });
  await runPrdOn(h.engine);
}

it("launches a phase on Codex again, and a reply that reopens its conversation, each once Kiln can tell that nothing is left running", async () => {
  await onCodex([...again, ...again]);
  const { couldLook } = blindToLeftovers(h.engine, launches);
  expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await h.engine.settled();
  expectLaunchedAgain(h.engine, "1");
  expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  await replyLaunchedAgain();
  const turns = codex!.calls().filter(call => call.method === "turn/start");
  expect(turns).toHaveLength(2);
  expect(JSON.stringify(turns[1]!.params)).toContain("The orders table.");
  expectWaitedToLook(h.engine, couldLook);
  expect(launches.pids.filter(processRunning)).toEqual([]);
}, 60_000);

it("launches a phase on Codex again after its workspace folder, then its session's own, couldn't be made", async () => {
  await onCodex([]);
  const blocked = join(h.sandbox.root, "blocked"); writeFileSync(blocked, "");
  h.engine.record.settings.workspaceFolder = join(blocked, "beside");
  const runs = () => (h.engine.record.phases["1"]?.sessionIds.length ? recordsOf(h.engine, "1") : []).flatMap(one => one.runs);
  let freed = false;
  h.engine.onChange(() => { if (!freed && runs()[0]?.endedAt) { freed = true; rmSync(blocked); } });
  // The disk is full as the second launch, past Codex's own check, makes its session's folder.
  const { ensurePrivateDirectory } = stateFiles; let full = true;
  vi.spyOn(stateFiles, "ensurePrivateDirectory").mockImplementation(path => {
    if (full && runs().length === 1 && path.endsWith(h.engine.record.phases["1"]!.sessionIds[1] ?? "none yet")) { full = false; throw Object.assign(new Error(`ENOSPC: no space left on device, mkdir '${path}'`), { code: "ENOSPC", syscall: "mkdir" }); }
    ensurePrivateDirectory(path);
  });
  const start = await h.engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(runs(), JSON.stringify(buildSnapshot(h.engine).needsYou)).toMatchObject([{ launchTry: 1, handoff: "not_started", endedAt: expect.any(String), launchError: expect.stringContaining("ENOTDIR") }, { launchTry: 2, handoff: "not_started", launchError: expect.stringContaining("ENOSPC") }, { launchTry: 3, handoff: "confirmed" }]);
}, 60_000);

it("launches a phase once when Codex has been uninstalled by then, and stops with what Kiln found (AC-RETRY-01)", async () => {
  await onCodex([]);
  const executable = codex!.options.executable!;
  h.engine.onChange(() => { if (h.engine.record.phases["1"]?.sessionIds.length && existsSync(executable)) renameSync(executable, `${executable}.away`); });
  expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(recordsOf(h.engine, "1").flatMap(one => one.runs)).toMatchObject([{ launchTry: 1, handoff: "not_started", endedAt: expect.any(String) }]);
  expect(buildSnapshot(h.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: "1" } });
  expect(codex!.calls().filter(call => call.method === "turn/start")).toEqual([]);
  expect(h.engine.commands.blocked).toBe(false);
});

it("ends an automatic launch stopped during the Codex check and can start again without reusing its receipt", async () => {
  await onCodex([]);
  const engine = h.engine;
  let stopping: Promise<unknown> | undefined;
  engine.onChange(() => {
    if (!stopping && engine.commands.all().some(one => one.stage === "dispatching" && one.phase_key === "1")) {
      stopping = Promise.resolve().then(() => engine.stop("sigint"));
    }
  });
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  expect(stopping).toBeDefined();
  await stopping;
  const receipt = engine.commands.all().at(-1)!;
  const ended = recordsOf(engine, "1")[0]!.runs[0];
  expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  const next = h.reopenFromDisk();
  expect(await next.prepare()).toEqual({ ok: true });
  await next.decide({ resume: true });
  await next.continue();
  await next.settled();
  expect(ended).toMatchObject({ endedAt: expect.any(String), handoff: "not_started", interruptedBy: "sigint", control: { attemptId: receipt.attempt_id } });
  expect(receipt).toMatchObject({ state: "failed", outcome: "dispatch_not_started", reason: ended!.launchError });
  expect(receipt.reason).toMatch(/stopped/i);
  expect(next.commands.blocked).toBe(false);
  // An explicit interruption stays stopped until a person starts it again.
  expect(buildSnapshot(next).feature.state).toBe("needs_you");
  expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
});

it("launches again after Codex's check got no answer, its server couldn't start or it was lost before the prompt, but not after a refusal", async () => {
  await onCodex([]);
  const fixture = codex!; const ready = { dynamicRecord: true, stateDirectory: h.stateDirectory };
  const runs = () => (h.engine.record.phases["1"]?.sessionIds.length ? recordsOf(h.engine, "1") : []).flatMap(one => one.runs);
  const spawnPiped = helperProcess.spawnPiped; let starts = 0;
  // Only the work server's first start fails, which no setting of the computer's could do alone.
  vi.spyOn(helperProcess, "spawnPiped").mockImplementation((executable, args, options) => {
    if (args.some(arg => arg.startsWith("shell_environment_policy.set.KILN_CODEX_PROCESS_OWNER=")) && ++starts === 1) throw Object.assign(new Error("spawn EMFILE"), { code: "EMFILE" });
    return spawnPiped(executable, args, options);
  });
  // From the run's setup until its first launch has ended, Codex ends whenever Kiln checks it.
  let lostLaunch = 0;
  h.engine.onChange(() => {
    if (lostLaunch === 0 && h.engine.record.startedAt) { lostLaunch = 1; fixture.set({ ...ready, endsAt: { check: "model/list" } }); }
    if (lostLaunch > 0 && runs()[lostLaunch - 1]?.endedAt) { lostLaunch = -1; fixture.set(ready); }
  });
  const start = await h.engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(runs(), JSON.stringify(buildSnapshot(h.engine).needsYou)).toMatchObject([
    { launchTry: 1, handoff: "not_started", launchError: expect.stringContaining("Kiln's check of Codex before the launch got no answer.") },
    { launchTry: 2, handoff: "not_started", launchError: expect.stringContaining("spawn EMFILE") },
    { launchTry: 3, handoff: "confirmed" },
  ]);
  expect(new Set(runs().map(run => run.seriesId)).size).toBe(1);
  expect(detailsOf("1")!.earlierLaunches).toEqual(runs().slice(0, 2).map(run => ({ at: run.endedAt, found: expect.stringContaining(run.launchError!) })));
  // A reply reopens the conversation, whose server is lost before the prompt.
  lostLaunch = 4; fixture.set({ ...ready, endsAt: { work: "thread/resume" } });
  expect(await instruct(h.engine, "reply", { message: "The orders table." })).toMatchObject({ state: "completed", outcome: "session_resumed", effects: { session: "resumed", reply: "submitted" } });
  await h.engine.settled();
  expect(runs().slice(3)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining("disconnected"), codex: { cleanup: "tracked_processes_stopped" } }, { launchTry: 2, handoff: "confirmed" }]);
  // A disconnected history server has not told Kiln that the conversation is gone.
  lostLaunch = 6; fixture.set({ ...ready, endsAt: { check: "thread/read" } });
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
  await h.engine.settled();
  expect(runs().slice(5)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining("conversation cannot be opened") }, { launchTry: 2, handoff: "confirmed" }]);
  // Codex's own answer refuses the launch, which is made once and gives the instruction its reason.
  fixture.set({ ...ready, signedOut: true });
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "failed", reason: expect.stringMatching(/sign in/i), effects: { session: "not_started" } });
  await h.engine.settled();
  expect(h.engine.commands.blocked).toBe(false);
  expect(runs().filter(run => run.launchTry! > 1)).toHaveLength(4);
  expect(fixture.calls().filter(call => call.method === "turn/start")).toHaveLength(3);
  // Nor does that refusal keep the next instruction waiting (AC-HOLD-01).
  fixture.set(ready);
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
  await h.engine.settled();
  // Nor does a billing hold, which ends with the launch it let through.
  fixture.set({ ...ready, planType: "enterprise" });
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "failed", reason: expect.stringContaining("ChatGPT Plus, Pro or Business (formerly Team)"), effects: { session: "not_started" } });
  await h.engine.settled();
  expect(h.engine.record.billing!.hold).toMatchObject({ phaseKey: "1", action: "resume" });
  fixture.set(ready);
  for (let resumed = 0; resumed < 2; resumed += 1) {
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
    await h.engine.settled();
    expect(readPrdRecord(h.stateDirectory)!.billing!.hold).toBeUndefined();
  }
}, 60_000);

it("launches a phase on Antigravity again, and a reply that reopens its conversation, each once Kiln can tell that nothing is left running", async () => {
  const made = await antigravityHarness([{ turns: [[{ text: "Which table?" }], [{ text: "Looked at the plan." }], [{ text: "Looked again." }]] }], {}, { engine: { launchControls: failing([...again, ...again]), launchBackoffMs: [20, 20], processWatchMs: 50 } });
  h = made.h;
  const { couldLook } = blindToLeftovers(h.engine, launches);
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  expectLaunchedAgain(h.engine, "1");
  await replyLaunchedAgain();
  expect(made.agy.prompts()).toHaveLength(2);
  expect(made.agy.prompts()[1]).toMatchObject({ resumed: true, text: expect.stringContaining("The orders table.") });
  expectWaitedToLook(h.engine, couldLook);
  if (process.platform === "darwin") {
    // Not being able to tell whether a terminal has the conversation open refuses nothing.
    const runs = () => recordsOf(h.engine, "1")[1]!.runs;
    const slow = slowTerminalChecks(() => runs().length === 4 && !runs()[3]!.endedAt);
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
    await h.engine.settled();
    expect(slow.count).toBe(1);
    expect(runs().slice(3)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: ANTIGRAVITY_OWNERSHIP_UNKNOWN }, { launchTry: 2, handoff: "confirmed" }]);
  }
  expect(launches.pids.filter(processRunning)).toEqual([]);
}, 60_000);

// The record says what each agent was sent only by its digest, in the form that agent's launch gives it (AC-HOLD-04).
it.each(["Codex", "Antigravity"])("goes on with the launches of a phase on %s that an earlier Kiln left", async agent => {
  const long: [number, number] = [60_000, 60_000];
  if (agent === "Codex") await onCodex(["fails"], long);
  else h = (await antigravityHarness([{ turns: [[{ text: "Which table?" }]] }], {}, { engine: { launchControls: failing(["fails"]), launchBackoffMs: long, processWatchMs: 50 } })).h;
  expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => { const run = h.engine.record.phases["1"]?.sessionIds.length ? recordsOf(h.engine, "1")[0]!.runs[0] : undefined; return run?.launchError !== undefined && run.endedAt !== undefined; }, 30_000);
  await leftByEarlierKiln(h, "1");
  await expectCarriedOnFromEarlier(h, "1");
});

it.each([["Codex", "the same"], ["Antigravity", "the same"], ["Antigravity", "changed"]])("goes on with the conversation on %s that an earlier Kiln was reopening by itself only when what it was to say is %s", async (agent, said) => {
  const outcomes: IdentityOutcome[] = ["ok", "fails"];
  const never = join("no", "such", "file");
  if (agent === "Codex") { await onCodex(outcomes); codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, preparationRelease: never }); }
  else h = (await antigravityHarness([{ turns: [[{ text: "Building." }, { waitForFile: never }], [{ text: "Which table?" }]] }], {}, { engine: { launchControls: failing(outcomes) } })).h;
  const runs = () => (h.engine.record.phases["1"]?.sessionIds.length ? recordsOf(h.engine, "1") : []).flatMap(one => one.runs);
  expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => runs()[0]?.handoff === "confirmed", 30_000);
  // Kiln picks up by itself what its own end cut off.
  const engine = await killedOutright(h);
  if (codex) {
    codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory });
    // Codex shows the turn its own end cut off as interrupted.
    const history = `${codex.file}.${recordsOf(engine, "1")[0]!.conversation!.threadId}.history`;
    writeFileSync(history, readFileSync(history, "utf8").replace("inProgress", "interrupted"));
  }
  Object.assign(engine["options"], { launchControls: launches.controls, launchBackoffMs: [60_000, 60_000] });
  expect(await engine.prepare()).toEqual({ ok: true });
  await engine.decide({ resume: true }); void engine.continue();
  await waitFor(() => runs()[1]?.launchError !== undefined && runs()[1]!.endedAt !== undefined, 30_000);
  expect(runs()[1]).toMatchObject({ cause: "resume", launchTry: 1, handoff: "not_started" });
  await leftByEarlierKiln(h, "1", session => { if (said === "changed") session.runs.at(-1)!.control!.promptDigest = "0".repeat(64); });
  expect(await h.engine.prepare()).toEqual({ ok: true });
  await h.engine.decide({ resume: true }); await h.engine.continue(); await h.engine.settled();
  expect(h.engine.commands.blocked).toBe(false);
  const [first, tried, next, ...more] = runs();
  expect(more).toEqual([]);
  expect([first, tried].map(run => [run!.launchTry, run!.handoff])).toEqual([[1, "confirmed"], [1, "not_started"]]);
  if (said === "changed") {
    expect(next).toBeUndefined();
    expect(JSON.stringify(buildSnapshot(h.engine).needsYou)).toContain("what it was to send has changed since");
    return;
  }
  expect(next, JSON.stringify(buildSnapshot(h.engine).needsYou?.checks)).toMatchObject({ cause: "resume", launchTry: 2, seriesId: tried!.seriesId, handoff: "confirmed" });
  expect(next!.control!.promptDigest).toBe(tried!.control!.promptDigest);
});
