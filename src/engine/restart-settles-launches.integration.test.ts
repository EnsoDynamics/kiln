// A Kiln started again on a launch the last one never saw to its end (Kiln Run It Again, Phase 2;
// AC-LIVE-02, AC-HOLD-04): killed outright between launches, during one, or while its session
// worked. Each saved session's process is looked at before anything is shown or started, every
// instruction a record or a process can answer is settled, and what goes on is what an ordinary
// restart would go on with. Real engine, real Git and real processes; no paid model calls.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditKey } from "../audit/workflow.js";
import { readReceipts, type Receipt } from "../control/commands.js";
import { readWork } from "../control/private-state.js";
import { handoffProjection, statusProjection } from "../control/projection.js";
import { processStartTime, type ProcessProbe } from "../platform/process-start-time.js";
import { priorTranscript } from "../session/claude-handoff.js";
import type { LaunchControls } from "../session/launch-end.js";
import { readPendingLaunch } from "../state/pending-launch.js";
import { readPrdRecord, writeSessionRecord, type PrdRecord, type SessionRun } from "../state/records.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { soleHold } from "../test-support/holds.js";
import { introduceExternalBilling } from "../test-support/model-choices.js";
import { failingLaunches, IDENTITY_FAILURE, instruct, killedOutright, leftByEarlierKiln, processRunning, recordsOf, stuckFirstLaunch, submitTo, type IdentityOutcome } from "../test-support/launch-failures.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import type { Engine, EngineOptions } from "./engine.js";
import { savedProcess } from "./saved-sessions.js";
import { buildSnapshot } from "./snapshot.js";

/** A PRD whose one phase is closed, so the run starts at what comes after the build. */
const BUILT = { folder: "proof", files: {
  "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  "value.mjs": "export const value = () => 42;\n",
  "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
} };

/** The same PRD with its phase still to build. */
const ONE_PHASE = { ...BUILT, files: { ...BUILT.files, "phase-1-value.md": BUILT.files["phase-1-value.md"].replace("**Closed:** 2026-10-24\n\n", "") } };

let h: Harness;
let launches: ReturnType<typeof failingLaunches>;
let hosted: Awaited<ReturnType<typeof startFixtureController>> | undefined;
const others: ChildProcess[] = [];
afterEach(async () => { await hosted?.server.close(); hosted?.release(); hosted = undefined; await h.cleanup(); for (const one of others.splice(0)) one.kill("SIGKILL"); });

/** Long enough that Kiln is killed while it waits. */
const LONG_WAIT: [number, number] = [60_000, 60_000];
const rest = [landingSession("src/two-b.txt"), landingSession("src/three.txt"), pullRequestSession()];
const asking: ScenarioSession = { actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Which table?" }, { result: "Which table?" }, { exit: 0 }] };

async function harness(outcomes: IdentityOutcome[], sessions: ScenarioSession[], options: { engineOptions?: Partial<EngineOptions>; controls?: (own: LaunchControls) => LaunchControls; preflight?: boolean; folder?: string; files?: Record<string, string> } = {}): Promise<void> {
  launches = failingLaunches(outcomes);
  h = await createHarness({ sessions, ...(options.preflight ? { preflight: true } : {}), ...(options.folder ? { folder: options.folder, files: options.files! } : {}), engineOptions: { launchControls: options.controls?.(launches.controls) ?? launches.controls, processWatchMs: 50, ...options.engineOptions } });
}
const start = async () => expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
/** The Kiln started next, as `kiln run` starts it: with the restart review, or with --resume. */
async function startedAgain(engine: Engine, resume = false): Promise<void> {
  expect(await engine.prepare()).toEqual({ ok: true });
  await engine.decide(resume ? { resume: true } : { review: true });
  if (resume) await engine.continue();
  await engine.settled();
}
const view = () => buildSnapshot(h.engine);
const lastRun = (key = "1"): SessionRun => recordsOf(h.engine, key).at(-1)!.runs.at(-1)!;
/** Waits until Kiln has ended launch number `count` and is waiting to make the next. */
const waitingAfter = (count: number, key: () => string = () => "1") => waitFor(() => {
  if (launches.pids.length !== count || !h.engine.record.phases[key()]?.sessionIds.length) return false;
  const run = lastRun(key());
  return run.launchError !== undefined && run.endedAt !== undefined && !h.engine.commands.all().some(one => one.source === "automatic" && one.state === "in_progress");
}, 30_000);
const phaseOneDone = () => waitFor(() => h.engine.record.phases["1"]?.doneAt !== undefined, 30_000);
/** What a restart may never leave: a page that says a session works, or an instruction nothing settles. */
function expectNothingUnderWay(): void {
  expect(h.engine.workingSessions).toBe(0);
  expect(h.engine.unconfirmedSessions).toEqual([]);
  expect(h.engine.commands.blocked).toBe(false);
  expect(h.engine.commands.all().filter(one => ["in_progress", "indeterminate"].includes(one.state))).toEqual([]);
  expect(view().feature.timing!.advancing).not.toBe("running");
}
/** A process of the test's own, for a saved run to name. */
function otherProcess(): ChildProcess {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  others.push(child);
  return child;
}
/** Changes the latest run an activity has on disk. */
function editRun(change: (run: SessionRun) => void, key = "1"): void {
  const session = recordsOf(h.engine, key).at(-1)!;
  change(session.runs.at(-1)!);
  writeSessionRecord(h.stateDirectory, session);
}

/** Holds the identity read of launch number `count`, as a slow computer does, until its process is gone. */
const slowAt = (count: number) => (own: LaunchControls): LaunchControls => ({ ...own, readIdentity: async (pid, options) => {
  const read = own.readIdentity(pid, options);
  if (launches.pids.length !== count) return read;
  await read;
  while (processRunning(pid)) await new Promise(resolve => setTimeout(resolve, 20));
  return undefined;
} });
const launching = (count: number, key = "1") => waitFor(() => launches.pids.length === count && lastRun(key).pid === launches.pids.at(-1) && lastRun(key).endedAt === undefined);

/** What Claude Code answers when Kiln asks how much usage is left. */
const usageLeft = (percent: number, times: number) => Array.from({ length: times }, () => signedIn([usageRow("session", percent)]));
/** Starts a run whose session a usage limit refuses, up to its wait. */
async function toWait(outcomes: IdentityOutcome[], options: Parameters<typeof harness>[2] = {}): Promise<ScriptedClaude> {
  const claude = new ScriptedClaude(() => new Date());
  claude.queue(...usageLeft(40, 3));
  const refused: ScenarioSession = { actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Building the intake form." }, { refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] };
  await harness(outcomes, [refused, landingSession("src/one.txt"), ...rest], { ...options, engineOptions: { ...options.engineOptions, claude } });
  await start(); await h.engine.settled();
  expect(h.engine.waitingPhaseKey()).toBe("1");
  return claude;
}

describe("killed between two launches of its own", () => {
  it("counts the launch that failed, waits for Resume Kiln, and makes the next with the same instructions", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest], { engineOptions: { launchBackoffMs: LONG_WAIT } });
    await start(); await waitingAfter(1);
    await startedAgain(await killedOutright(h));
    expectNothingUnderWay();
    expect(view().feature.state).toBe("paused");
    expect(view().restartReview).toMatchObject({ activityKey: "1" });
    expect(view().needsYou).toBeUndefined();
    expect(launches.pids).toHaveLength(1);
    expect(await h.engine.start()).toEqual({ ok: true });
    await phaseOneDone();
    const [first, second, ...more] = recordsOf(h.engine, "1");
    expect(more).toEqual([]);
    expect([first!, second!].map(one => one.runs.map(run => [run.launchTry, run.handoff]))).toEqual([[[1, "not_started"]], [[2, "confirmed"]]]);
    expect(second!.relaunchOf).toEqual({ sessionId: first!.sessionId, run: 0, reason: "ended_before_began" });
    expect(second!.runs[0]!.seriesId).toBe(first!.runs[0]!.seriesId);
    expect(second!.runs[0]!.control!.promptDigest).toBe(first!.runs[0]!.control!.promptDigest);
    expect(readPendingLaunch(h.stateDirectory, first!)).toBeUndefined();
  });

  it("makes the next launch of a preflight killed between its tries, once Resume Kiln is pressed", async () => {
    const ready: ScenarioSession = { actions: [{ result: "Preflight: ready\n\n3 phases." }, { exit: 0 }] };
    const sessions = [landingSession("src/one.txt"), ...rest];
    await harness(["fails"], sessions, { preflight: true, engineOptions: { launchBackoffMs: LONG_WAIT } });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions, preflightSessions: [ready] }));
    const key = () => h.engine.record.activities?.find(one => one.kind === "preflight")?.key ?? "none yet";
    await start(); await waitingAfter(1, key);
    await startedAgain(await killedOutright(h));
    expect(view()).toMatchObject({ feature: { state: "paused" }, restartReview: { activityKey: key() } });
    expectNothingUnderWay();
    expect(await h.engine.start()).toEqual({ ok: true });
    await phaseOneDone();
    const [first, second, ...more] = recordsOf(h.engine, key());
    expect(more).toEqual([]);
    expect([first!, second!].map(one => one.runs.map(run => [run.launchTry, run.handoff]))).toEqual([[[1, "not_started"]], [[2, "confirmed"]]]);
    expect(second!.runs[0]!.control!.promptDigest).toBe(first!.runs[0]!.control!.promptDigest);
    expect(view().activities!.find(one => one.kind === "preflight")).toMatchObject({ state: "done", preflight: { outcome: "ready" } });
  });

  it.skipIf(process.platform === "win32")("exits at once while something the failed launch left is running, and makes the next only once that has gone", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest]);
    const stuck = stuckFirstLaunch(h, launches);
    try {
      await start(); await waitFor(() => h.engine.unconfirmedSessions.length === 1);
      const before = Date.now();
      await h.engine.stop("sigterm");
      expect(Date.now() - before).toBeLessThan(5_000);
      await startedAgain(h.reopenFromDisk());
      expect(view().needsYou!.checks!.flatMap(check => check.facts).join(" ")).toContain(`Process ${launches.pids[0]}`);
      expect(processRunning(launches.pids[0]!)).toBe(true);
    } finally { stuck.end(); }
    await waitFor(() => view().restartReview !== undefined);
    expect(view().needsYou).toBeUndefined();
    expectNothingUnderWay();
    expect(launches.pids).toHaveLength(1);
    expect(await h.engine.start()).toEqual({ ok: true });
    await phaseOneDone();
    expect(recordsOf(h.engine, "1").map(one => one.runs.map(run => [run.launchTry, run.handoff]))).toEqual([[[1, "not_started"]], [[2, "confirmed"]]]);
  });

  it("goes on at once with --resume, and stops after the third launch in all", async () => {
    await harness(["fails", "fails", "fails"], [landingSession("src/one.txt"), ...rest], { engineOptions: { launchBackoffMs: LONG_WAIT } });
    await start(); await waitingAfter(1);
    const engine = await killedOutright(h);
    engine["options"].launchBackoffMs = [20, 20];
    await startedAgain(engine, true);
    expect(launches.pids).toHaveLength(3);
    expect(recordsOf(h.engine, "1").map(one => one.runs[0]!.launchTry)).toEqual([1, 2, 3]);
    expect(view().needsYou).toMatchObject({ phaseId: "1", launchFailure: { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) } });
    expect(view().restartReview).toBeUndefined();
    expectNothingUnderWay();
  });

  it("makes the next launch of a new pull request session though an earlier one has answered", async () => {
    await harness(["ok", "ok", "fails"], [landingSession("src/one.txt"), { actions: [{ openPullRequest: { number: 218 } }, { result: "Opened #218." }, { exit: 1 }] }, { actions: [{ result: "Edited #218's description." }, { exit: 0 }] }], { ...ONE_PHASE, engineOptions: { launchBackoffMs: LONG_WAIT } });
    h.useGithubOrigin();
    await start(); await h.engine.settled();
    expect(view().needsYou).toMatchObject({ phaseId: "pr" });
    expect(await instruct(h.engine, "check-again")).toMatchObject({ state: "completed" });
    await waitingAfter(3, () => "pr");
    await startedAgain(await killedOutright(h), true);
    expect(h.engine.record.completedAt, JSON.stringify(view().needsYou)).toBeDefined();
    const [answered, failed, second, ...more] = recordsOf(h.engine, "pr");
    expect(more).toEqual([]);
    expect([answered!, failed!, second!].map(one => one.runs.map(run => [run.launchTry, run.handoff]))).toEqual([[[1, "confirmed"]], [[1, "not_started"]], [[2, "confirmed"]]]);
    expect(second!.relaunchOf).toEqual({ sessionId: failed!.sessionId, run: 0, reason: "ended_before_began" });
    expect(second!.runs[0]!.control!.promptDigest).toBe(failed!.runs[0]!.control!.promptDigest);
    expectNothingUnderWay();
  });

  it("counts on the launches of the conversation it was reopening at the end of a usage wait, with the same prompt", async () => {
    const claude = await toWait(["ok", "fails", "fails", "fails"], { engineOptions: { launchBackoffMs: [20, 60_000] } });
    claude.queue(...usageLeft(12, 3));
    await waitingAfter(3);
    const engine = await killedOutright(h);
    engine["options"].launchBackoffMs = [20, 20];
    claude.queue(...usageLeft(12, 10));
    await startedAgain(engine, true);
    await waitFor(() => view().needsYou !== undefined);
    const [session, ...more] = recordsOf(h.engine, "1");
    expect(more).toEqual([]);
    const reopened = session!.runs.slice(1);
    expect(reopened.map(run => [run.launchTry, run.handoff])).toEqual([[1, "not_started"], [2, "not_started"], [3, "not_started"]]);
    expect(new Set(reopened.map(run => run.seriesId)).size).toBe(1);
    expect(new Set(reopened.map(run => run.control!.promptDigest)).size).toBe(1);
    expect(view().needsYou).toMatchObject({ phaseId: "1", launchFailure: { launches: 3 } });
    expect(h.engine.waitingPhaseKey()).toBeUndefined();
    expectNothingUnderWay();
  });
});

it("never sends a person's reply it was killed in the middle of launching: its stop is back, the reply unsent, and the next instruction is taken", async () => {
  await harness(["ok", "fails"], [asking, landingSession("src/one.txt"), ...rest], { engineOptions: { launchBackoffMs: LONG_WAIT } });
  await start(); await h.engine.settled();
  const reply = submitTo(h.engine, "reply", { message: "The orders table." });
  await waitingAfter(2);
  await startedAgain(await killedOutright(h), true);
  expect(h.engine.commands.lookup(reply).operation).toMatchObject({ state: "failed", outcome: "dispatch_not_started", reply_text: "The orders table.", effects: { session: "not_started", reply: "not_sent" } });
  expect(view().needsYou).toMatchObject({ phaseId: "1", resumeOffered: true });
  expect(view().needsYou!.conversationMessage!.finalMessage).toBe("Which table?");
  expectNothingUnderWay();
  expect(readPendingLaunch(h.stateDirectory, recordsOf(h.engine, "1")[0]!)).toBeUndefined();
  expect(launches.pids).toHaveLength(2);
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
  await phaseOneDone();
  expect(h.claudeCalls().filter(call => call.prompt.includes("The orders table."))).toEqual([]);
});

it("goes back to the billing hold a person's Resume was made from until that session has begun", async () => {
  await harness(["ok"], [asking, asking], { controls: slowAt(2) });
  await start(); await h.engine.settled();
  const restore = await introduceExternalBilling(h.engine);
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "failed", outcome: "billing_hold" });
  const { hold } = structuredClone(h.engine.record.billing!);
  expect(hold).toMatchObject({ phaseKey: "1", action: "resume" });
  await restore();
  const resume = submitTo(h.engine, "resume");
  await launching(2);
  // An ordinary start to the page, and still held in the saved record.
  expect(h.engine.record.billing!.hold).toBeUndefined();
  await startedAgain(await killedOutright(h), true);
  // The same hold; Kiln has checked it again since it started.
  expect(h.engine.record.billing!.hold).toMatchObject({ ...hold, run: expect.anything() });
  expect(view().needsYou).toMatchObject({ phaseId: "1" });
  expect(h.engine.commands.lookup(resume).operation).toMatchObject({ state: "failed", outcome: "dispatch_not_started" });
  expectNothingUnderWay();
  expect(launches.pids).toHaveLength(2);
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
  expect(readPrdRecord(h.stateDirectory)!.billing!.hold).toBeUndefined();
  await h.engine.settled();
  expect(h.engine.record.billing!.hold).toBeUndefined();
  expect(h.claudeCalls()).toHaveLength(2);
});

describe("killed during a launch, before the agent had anything", () => {
  // A record without the handoff proves nothing was sent only through its live attempt, which Kiln makes on macOS alone.
  it.skipIf(process.platform !== "darwin")("resumes an adopted launch only after the unsent process ends", async () => {
    const other = otherProcess(); const started = await processStartTime(other.pid!);
    // Older records lack the handoff and start time. The probe can identify the test's own process.
    await harness([], [landingSession("src/one.txt"), asking], { controls: slowAt(1), engineOptions: {
      probeProcess: run => savedProcess(run.pid === other.pid ? { pid: other.pid!, processStartTime: started! } : run),
    } });
    await start(); await launching(1);
    const engine = await killedOutright(h, () => editRun(run => { run.pid = other.pid!; delete run.handoff; delete run.processStartTime; }));
    await startedAgain(engine, true);
    expect(engine.workingSessions, JSON.stringify(view().needsYou)).toBe(1);
    expect(lastRun().endedAt).toBeUndefined();
    other.kill("SIGKILL");
    await phaseOneDone();
    await engine.settled();
    expect(recordsOf(engine, "1").flatMap(record => record.runs)).toMatchObject([
      { handoff: "not_started", launchTry: 1 }, { handoff: "confirmed", launchTry: 2 },
    ]);
    expectNothingUnderWay();
  });

  it("shows the stop at once when that was the third launch, with nothing left to review", async () => {
    await harness(["fails", "fails"], [landingSession("src/one.txt"), ...rest], { controls: slowAt(3) });
    await start(); await launching(3);
    await startedAgain(await killedOutright(h));
    expect(lastRun()).toMatchObject({ launchTry: 3, handoff: "not_started", endedAt: expect.any(String), launchError: "Kiln stopped before it sent this session anything." });
    expect(view().needsYou).toMatchObject({ phaseId: "1", launchFailure: { launches: 3 } });
    expect(view().restartReview).toBeUndefined();
    expectNothingUnderWay();
  });

  it("ends a preflight as No report when that was its third launch, and Resume Kiln goes on to the phase it came before", async () => {
    await harness(["fails", "fails"], [landingSession("src/one.txt"), ...rest], { controls: slowAt(3), preflight: true });
    await start();
    const key = () => h.engine.record.activities!.find(one => one.kind === "preflight")!.key;
    await waitFor(() => h.engine.record.activities?.some(one => one.kind === "preflight") === true);
    await launching(3, key());
    await startedAgain(await killedOutright(h));
    expect(view().activities!.find(one => one.kind === "preflight")).toMatchObject({ state: "done", preflight: { outcome: "no_report" } });
    expect(view().needsYou).toBeUndefined();
    expect(view().feature.state).toBe("paused");
    expectNothingUnderWay();
    h.engine["options"].launchControls = launches.controls;
    await h.engine.refreshAgents();
    expect(await h.engine.start()).toEqual({ ok: true });
    await phaseOneDone();
    expect(recordsOf(h.engine, key())).toHaveLength(3);
  });

  it("leaves alone a process it can't tell from a later one, says which, and goes on once that has ended", async () => {
    await harness([], [landingSession("src/one.txt"), ...rest], { controls: slowAt(1) });
    await start(); await launching(1);
    const other = otherProcess();
    await startedAgain(await killedOutright(h, () => editRun(run => { run.pid = other.pid!; })));
    const { needsYou } = view();
    expect(needsYou).toMatchObject({ phaseId: "1" });
    expect(needsYou!.checks!.flatMap(check => check.facts).join(" ")).toContain(`Process ${other.pid} is running`);
    expect(processRunning(other.pid!)).toBe(true);
    expect(h.engine.workingSessions).toBe(0);
    expect(launches.pids).toHaveLength(1);
    other.kill("SIGKILL");
    await waitFor(() => view().restartReview !== undefined);
    expect(view().needsYou).toBeUndefined();
    expectNothingUnderWay();
    h.engine["options"].launchControls = launches.controls;
    expect(await h.engine.start()).toEqual({ ok: true });
    await phaseOneDone();
    expect(recordsOf(h.engine, "1").map(one => one.runs[0]!.launchTry)).toEqual([1, 2]);
  });

  it("waits for usage again, behind the review, once the process that held that wait at Needs you has ended, though Kiln was started again meanwhile", async () => {
    const claude = await toWait([], { controls: slowAt(2) });
    claude.queue(...usageLeft(100, 1), ...usageLeft(2, 3));
    const { since } = h.engine.record.phases["1"]!.wait!;
    const resume = submitTo(h.engine, "resume");
    await launching(2);
    const other = otherProcess();
    await startedAgain(await killedOutright(h, () => editRun(run => { run.pid = other.pid!; })));
    expect(view().needsYou!.checks!.flatMap(check => check.facts).join(" ")).toContain(`Process ${other.pid} is running`);
    expect(h.engine.waitingPhaseKey()).toBeUndefined();
    const engine = await killedOutright(h, () => { other.kill("SIGKILL"); });
    await waitFor(() => !processRunning(other.pid!));
    await startedAgain(engine);
    expect(view().restartReview).toMatchObject({ activityKey: "1", action: "wait" });
    expect(view().needsYou).toBeUndefined();
    expect(h.engine.record.phases["1"]!.wait).toMatchObject({ since });
    expect(h.engine.commands.lookup(resume).operation).toMatchObject({ state: "failed", outcome: "dispatch_not_started" });
    expect(launches.pids).toHaveLength(2);
    expectNothingUnderWay();
  });
});

describe("killed while a session worked", () => {
  const working = (): ScenarioSession => ({ actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Building the intake form." }, { waitForFile: join(h.sandbox.root, "go-on") }, ...landingSession("src/one.txt").actions] });
  let answer: ProcessProbe | undefined;
  async function toWork(): Promise<void> {
    answer = undefined;
    await harness([], [], { engineOptions: { probeProcess: run => answer ? Promise.resolve(answer) : savedProcess(run) } });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [working(), landingSession("src/one.txt"), ...rest] }));
    await start();
    await waitFor(() => h.engine.current?.latestLine?.text?.includes("Building the intake form.") === true);
  }

  it("records it as ended though its process number is another program's now, and offers to pick it up", async () => {
    await toWork();
    const other = otherProcess();
    await startedAgain(await killedOutright(h, () => {
      editRun(run => { run.pid = other.pid!; run.processStartTime = "Tue Dec 22 09:00:00 2026"; });
      // The stop this session answered, which its Kiln was killed before it cleared.
      const at = "2026-01-01T00:00:00.000Z"; const path = join(h.stateDirectory, "prd.json");
      const record = JSON.parse(readFileSync(path, "utf8")) as PrdRecord;
      record.phases["1"]!.stop = { kind: "done_check", at, checkedAt: at, checks: [{ name: "Phase doc closed", passed: false, facts: ["Not closed."] }] };
      writeFileSync(path, JSON.stringify(record));
    }));
    expect(processRunning(other.pid!)).toBe(true);
    expect(lastRun()).toMatchObject({ endedAt: expect.any(String), handoff: "confirmed", interruptedBy: "kiln_stopped" });
    expect(view().restartReview).toMatchObject({ activityKey: "1", action: "resume" });
    expect(view().activities!.find(one => one.id === "1")!.state).not.toBe("implementing");
    expect(view().current).toBeUndefined();
    expectNothingUnderWay();
    expect(await h.engine.start()).toEqual({ ok: true });
    await phaseOneDone();
    expect(recordsOf(h.engine, "1")).toHaveLength(1);
  });

  it("never says one still running works until it has seen it run, starts nothing beside it, and settles it once it ends", async () => {
    await toWork();
    const other = otherProcess(); const started = await processStartTime(other.pid!);
    answer = { state: "inconclusive", reason: "The computer's process list couldn't be read: it took longer than 5 seconds." };
    await startedAgain(await killedOutright(h, () => editRun(run => { run.pid = other.pid!; run.processStartTime = started!; })));
    const calls = h.claudeCalls().length;
    await waitFor(() => h.engine.unconfirmed("1") !== undefined);
    expect(h.engine.workingSessions).toBe(0);
    expect(view().current!.unconfirmed).toMatchObject({ reason: answer.reason });
    expect(view().feature.timing!.advancing).toBeUndefined();
    answer = undefined;
    await waitFor(() => h.engine.workingSessions === 1);
    expect(view().current!.unconfirmed).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(calls);
    other.kill("SIGKILL");
    await waitFor(() => h.engine.workingSessions === 0 && !h.engine.current?.processRunning);
    await h.engine.settled();
    expect(lastRun().endedAt).toBeDefined();
    expect(view().needsYou).toMatchObject({ phaseId: "1", checks: expect.arrayContaining([expect.objectContaining({ name: "Recovered conversation", passed: false })]) });
    expectNothingUnderWay();
  });
});

// A pause owns the attempt it holds. What was launched from it since is settled like any other launch (AC-HOLD-04).
describe.skipIf(process.platform !== "darwin")("killed while a pause held the step", () => {
  /** Phase 1's attempts as `kiln status --detail full` lists them. */
  const attempts = () => {
    const status = statusProjection(readWork(dirname(dirname(h.stateDirectory)), h.stateDirectory), h.engine, true) as unknown as { session_history: { phases: { conversations: { attempts: object[] }[] }[] } };
    return status.session_history.phases[0]!.conversations.flatMap(one => one.attempts);
  };
  /** Phase 1 held by Pause now while its session works, which `then` may let end. */
  async function toPause(controls?: (own: LaunchControls) => LaunchControls): Promise<{ letEnd: () => void }> {
    await harness([], [], controls ? { controls } : {});
    h.env.KILN_STANDIN_VERSION = "2.1.311";
    mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
    const release = join(h.sandbox.root, "release");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ text: "Building the intake form." }, { waitForFile: release }, { result: "Yielded with unfinished work." }] }, landingSession("src/one.txt"), ...rest] }));
    await start();
    await waitFor(() => !!h.engine.liveView()?.available && !h.engine.commands.busy && h.engine.current?.latestLine?.text?.includes("Building the intake form.") === true);
    const target = h.engine.liveTarget()!;
    expect(h.engine.commands.submit({ command_id: "pause-now", execution_id: target.executionId, status_token: JSON.stringify(target), action: "take-over", inputs: { target } })).toMatchObject({ ok: true });
    await h.engine.commands.settled("pause-now");
    return { letEnd: () => writeFileSync(release, "") };
  }
  const released = () => waitFor(async () => { await h.engine.reconcileTakeover(); return soleHold(h.engine.record)?.state === "released"; }, 15_000);

  it("saves that the held session ended, for the page and kiln status, and Resume carries it on", async () => {
    await toPause();
    await startedAgain(await killedOutright(h));
    await released();
    expect(lastRun()).toMatchObject({ endedAt: expect.any(String), handoff: "confirmed" });
    expect(lastRun().interruptedBy).toBeUndefined();
    expect(attempts()).toEqual([expect.objectContaining({ state: "stopped", ended_at: lastRun().endedAt })]);
    expectNothingUnderWay();
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
    await phaseOneDone();
  });

  it("settles a Resume and then a reply it was killed in the middle of launching, each once, with the pause and its page as they were", async () => {
    const { letEnd } = await toPause(slowAt(2));
    letEnd(); await h.engine.settled(); await released();
    const resume = submitTo(h.engine, "resume");
    await launching(2);
    await startedAgain(await killedOutright(h), true);
    expect(h.engine.commands.lookup(resume).operation).toMatchObject({ state: "failed", outcome: "dispatch_not_started", effects: { session: "not_started" } });
    expect(recordsOf(h.engine, "1").map(one => one.runs.map(run => [run.cause, run.launchTry, run.handoff, run.endedAt !== undefined]))).toEqual([[["launch", 1, "confirmed", true], ["person_resume", 1, "not_started", true]]]);
    await released();
    expect(view().needsYou).toMatchObject({ phaseId: "1", resumeOffered: true });
    expect(view().restartReview).toBeUndefined();
    expectNothingUnderWay();
    expect(launches.pids).toHaveLength(2);
    h.engine["options"].launchControls = slowAt(3)(launches.controls);
    const reply = submitTo(h.engine, "reply", { message: "The orders table." });
    await launching(3);
    await startedAgain(await killedOutright(h), true);
    expect(h.engine.commands.lookup(reply).operation).toMatchObject({ state: "failed", outcome: "dispatch_not_started", effects: { session: "not_started", reply: "not_sent" } });
    await released();
    expect(view().needsYou).toMatchObject({ phaseId: "1", resumeOffered: true });
    expectNothingUnderWay();
    expect(launches.pids).toHaveLength(3);
    h.engine["options"].launchControls = launches.controls;
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
    await phaseOneDone();
    expect(launches.pids).toHaveLength(4);
  });

  it("watches a session resumed from the pause that is still running, starts nothing beside it, and settles its instruction once it ends", async () => {
    const { letEnd } = await toPause(slowAt(2));
    letEnd(); await h.engine.settled(); await released();
    const resume = submitTo(h.engine, "resume");
    await launching(2);
    const other = otherProcess(); const started = await processStartTime(other.pid!);
    await startedAgain(await killedOutright(h, () => editRun(run => { run.pid = other.pid!; run.processStartTime = started!; run.handoff = "send_intent"; })), true);
    await waitFor(() => h.engine.workingSessions === 1);
    await h.engine.reconcileTakeover();
    expect(soleHold(h.engine.record)).toMatchObject({ state: "pending", reason: expect.stringContaining("The session Kiln launched from this pause is still running.") });
    // While Kiln can't check its process, the pause doesn't say it runs (AC-LIVE-02).
    const at = new Date().toISOString();
    h.engine["lanes"].find(lane => lane.recoveredLive)!.current!.livenessUnconfirmed = { since: at, reason: "The process list couldn't be read.", lastConfirmedAt: at };
    await h.engine.reconcileTakeover();
    expect(soleHold(h.engine.record)).toMatchObject({ state: "pending", reason: expect.stringContaining("Kiln is checking whether the session is still running. Kiln waits for it to end.") });
    expect(launches.pids).toHaveLength(2);
    other.kill("SIGKILL");
    await waitFor(() => h.engine.workingSessions === 0);
    await released();
    expect(lastRun().endedAt).toBeDefined();
    expect(["in_progress", "indeterminate"]).not.toContain((h.engine.commands.lookup(resume).operation as Receipt).state);
    expectNothingUnderWay();
    expect(launches.pids).toHaveLength(2);
  });
});

// The pull request's session is one a restarted Kiln never watches to its end, so a process it can't look at is left alone.
describe("killed while a session it won't watch worked, when it can't look at the process", () => {
  const REASON = "The computer's process list couldn't be read: it took longer than 5 seconds.";
  /** How many more looks tell Kiln nothing. */
  let blind = 0;
  async function toPullRequest(engineOptions: Partial<EngineOptions> = {}, controls?: (own: LaunchControls) => LaunchControls): Promise<Engine> {
    await harness([], [], { ...ONE_PHASE, ...(controls ? { controls } : {}), engineOptions: { ...engineOptions, probeProcess: run => blind-- > 0 ? Promise.resolve({ state: "inconclusive", reason: REASON }) : savedProcess(run) } });
    h.useGithubOrigin();
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [landingSession("src/one.txt"), { actions: [{ text: "Preparing the pull request." }, { waitForFile: join(h.sandbox.root, "never") }] }, pullRequestSession()] }));
    await start();
    await waitFor(() => h.engine.current?.latestLine?.text?.includes("Preparing the pull request.") === true);
    return killedOutright(h);
  }
  /** One conversation, cut off by Kiln's stop and picked up once. */
  function expectPickedUpOnce(): void {
    expect(h.engine.record.completedAt, JSON.stringify(view().needsYou)).toBeDefined();
    expect(recordsOf(h.engine, "pr").map(one => one.runs.map(run => [run.cause, run.handoff, run.interruptedBy, run.endedAt !== undefined, run.cleanupUnresolved]))).toEqual([[["launch", "confirmed", "kiln_stopped", true, undefined], ["resume", "confirmed", undefined, true, undefined]]]);
    expect(launches.pids).toHaveLength(3);
    expectNothingUnderWay();
  }

  it("says what it holds, offers no Reset or handoff meanwhile, and after --resume picks the session up by itself once it can look", async () => {
    blind = 0;
    const engine = await toPullRequest();
    blind = Infinity;
    await startedAgain(engine, true);
    const { pid } = lastRun("pr");
    const { needsYou } = view();
    expect(needsYou!.checks!.flatMap(check => check.facts).join(" ")).toContain(`Kiln can't tell whether process ${pid}, which it started for this session, is still running. Kiln leaves it alone and starts nothing else for this step until it knows it has ended. ${REASON}`);
    expect(engine.resetControl()).toEqual({ available: false, reason: expect.stringContaining("can't tell whether a session's process is still running") });
    const handoff = (await handoffProjection(readWork(dirname(dirname(h.stateDirectory)), h.stateDirectory), undefined, h.env, engine)).data as Record<string, unknown>;
    expect(handoff).toMatchObject({ resumable: false, resume_command: null, fresh_session_instructions: null, reason: expect.stringContaining(`process ${pid}`) });
    expect(launches.pids).toHaveLength(2);
    // An instruction in doubt behind that process, which may still be carrying it out, is named and can't be let go. It settles by itself once Kiln can look (Kiln Run It Again AC-HOLD-03).
    const doubted = h.engine.commands.all().at(-1)!;
    Object.assign(doubted, { state: "indeterminate", stage: "dispatching", outcome: null, reason: "The session may have started." });
    h.engine.commands.checkpoint(doubted);
    const reason = expect.stringContaining(`process ${pid}`);
    expect(view().heldInstruction).toMatchObject({ receiptId: doubted.id, origin: "kiln", stopWaiting: { available: false, reason } });
    expect(h.engine.controlView().controls.find(control => control.name === "stop-waiting")).toMatchObject({ available: false, reason });
    blind = 0;
    await waitFor(() => h.engine.record.completedAt !== undefined, 30_000);
    await h.engine.settled();
    expectPickedUpOnce();
  });

  it("never holds Exit Kiln back while a launch of its own is in doubt behind that process, and leaves both for the next start (AC-HOLD-02)", async () => {
    blind = 0;
    const ended: Promise<unknown>[] = [];
    const engine = await toPullRequest({ onExit: () => { ended.push(h.engine.stop("sigterm")); } });
    blind = Infinity;
    await startedAgain(engine, true);
    const doubted = h.engine.commands.all().filter(one => one.source === "automatic").at(-1)!;
    Object.assign(doubted, { state: "indeterminate", stage: "dispatching", outcome: null, reason: "The session may have started." });
    h.engine.commands.checkpoint(doubted);
    // Nor does its saved run say whether the agent had the prompt, so nothing settles it.
    const session = recordsOf(h.engine, "pr").at(-1)!; const run = session.runs.at(-1)!;
    run.handoff = "send_intent"; delete run.control!.submitted; delete run.control!.delivered;
    writeSessionRecord(h.stateDirectory, session);
    expect(view().heldInstruction).toMatchObject({ receiptId: doubted.id, origin: "kiln" });
    expect(h.engine.exitView()).toMatchObject({ available: true, modes: ["nothing_working"] });
    expect(await instruct(h.engine, "exit", { mode: "nothing_working" })).toMatchObject({ state: "completed" });
    await waitFor(() => ended.length > 0); await Promise.all(ended);
    expect(readReceipts(h.stateDirectory).find(one => one.id === doubted.id)).toMatchObject({ state: "indeterminate" });
    expect(launches.pids).toHaveLength(2);
  });

  it("never settles that launch for lost, or writes over it, while the restart that picked it up is making it", async () => {
    blind = 0;
    let during: unknown;
    const engine = await toPullRequest({ processWatchMs: 60_000 }, own => ({ ...own, readIdentity: async (pid, options) => {
      // The restart's own launch, the third, is about to be read.
      if (launches.pids.length === 2) {
        await h.engine["lookAtLeftProcesses"]();
        during = [recordsOf(h.engine, "pr").at(-1)!.runs.map(run => run.handoff), h.engine.commands.all().at(-1)!.state];
      }
      return own.readIdentity(pid, options);
    } }));
    // The look at startup tells it nothing, and the one its --resume takes does.
    blind = 2;
    await startedAgain(engine, true);
    expect(during).toEqual([["confirmed", "preparing"], "in_progress"]);
    expectPickedUpOnce();
  });
});

// A launch an earlier Kiln left with nothing saved of what it was to send (AC-HOLD-04). Codex and
// Antigravity are in launch-again-other-steps.integration.test.ts, and Cursor in cursor-build.integration.test.ts.
describe("a launch an earlier Kiln left", () => {
  it("is made again though its run was never saved", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest], { engineOptions: { launchBackoffMs: LONG_WAIT } });
    await start(); await waitingAfter(1);
    await startedAgain(await leftByEarlierKiln(h, "1", session => { session.runs = []; }));
    expectNothingUnderWay();
    expect(view()).toMatchObject({ restartReview: { activityKey: "1" } });
    expect(h.claudeCalls()).toEqual([]);
    expect(await h.engine.start()).toEqual({ ok: true });
    await phaseOneDone();
    expect(recordsOf(h.engine, "1").map(one => one.runs.map(run => [run.launchTry, run.handoff]))).toEqual([[[1, "not_started"]], [[2, "confirmed"]]]);
  });

  it("goes on with a conversation it was reopening at the end of a usage wait though that run was never saved", async () => {
    const claude = await toWait(["ok", "fails"], { engineOptions: { launchBackoffMs: LONG_WAIT } });
    claude.queue(...usageLeft(12, 3));
    await waitingAfter(2);
    claude.queue(...usageLeft(12, 10));
    let sent: string | undefined;
    await startedAgain(await leftByEarlierKiln(h, "1", session => { sent = session.runs.pop()!.control!.promptDigest; }), true);
    await phaseOneDone();
    const [session, ...more] = recordsOf(h.engine, "1");
    expect(more).toEqual([]);
    expect(session!.runs.map(run => [run.launchTry, run.handoff])).toEqual([[1, "confirmed"], [1, "not_started"], [2, "confirmed"]]);
    expect(h.claudeCalls()[1]!.args).toEqual(expect.arrayContaining(["--resume", session!.sessionId]));
    // It is told what the lost launch was to say: a usage limit stopped it, not an interruption.
    expect(session!.runs[1]).toMatchObject({ cause: "limit_resume" });
    expect(session!.runs[2]!.control!.promptDigest).toBe(sent);
    expect(h.claudeCalls()[1]!.prompt).toContain("refused its request.");
  });

  // Its live attempt, which Kiln makes on macOS alone, is what proves nothing was sent.
  it.skipIf(process.platform !== "darwin")("stops the step, saying why, when what it was to send has changed since", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest], { engineOptions: { launchBackoffMs: LONG_WAIT } });
    await start(); await waitingAfter(1);
    await startedAgain(await leftByEarlierKiln(h, "1", session => { session.runs[0]!.control!.promptDigest = "0".repeat(64); }));
    expect(await h.engine.start()).toEqual({ ok: true });
    await h.engine.settled();
    expect(view().needsYou, JSON.stringify(view().needsYou)).toMatchObject({ phaseId: "1" });
    expect(JSON.stringify(view().needsYou)).toContain("what it was to send has changed since");
    expect(launches.pids).toHaveLength(1);
    expect(recordsOf(h.engine, "1")).toHaveLength(1);
  });
});

// The state a person's Kiln was left in on 2026-12-18, before launches counted their tries: an audit
// whose process identity took too long to read, with no end saved and an instruction in doubt.
/** Starts a run whose first work is a delivery audit, and gives that audit's key. */
async function toAudit(outcomes: IdentityOutcome[], auditSessions: ScenarioSession[], engineOptions: Partial<EngineOptions> = {}, controls?: (own: LaunchControls) => LaunchControls): Promise<string> {
  launches = failingLaunches(outcomes);
  h = await createHarness({ ...BUILT, sessions: [], auditCycles: true, engineOptions: { launchControls: controls?.(launches.controls) ?? launches.controls, ...engineOptions } });
  h.useGithubOrigin();
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n");
  git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-qm", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions }));
  await start();
  await waitFor(() => (h.engine.record.completionAudits?.activities.length ?? 0) > 0, 30_000);
  return auditKey(h.engine.record.completionAudits!.activities[0]!);
}

// Its live attempt, which Kiln makes on macOS alone, is what proves nothing was sent.
it.skipIf(process.platform !== "darwin")("opens an earlier Kiln's stuck audit, twice, with nothing working and every instruction settled, and Resume Kiln runs the audit", async () => {
  const audit = { actions: [{ auditReport: {} }, { result: "Audit ended." }, { exit: 0 }] };
  const key = await toAudit(["fails"], [audit, audit], { launchBackoffMs: LONG_WAIT });
  await waitingAfter(1, () => key);
  await leftByEarlierKiln(h, key);
  for (const time of ["first", "second"]) {
    if (time === "second") await killedOutright(h);
    await startedAgain(h.engine);
    expectNothingUnderWay();
    expect(view().needsYou, time).toBeUndefined();
    expect(view().restartReview, time).toMatchObject({ activityKey: key });
    expect(recordsOf(h.engine, key).map(one => one.runs), time).toMatchObject([[{ launchTry: 1, handoff: "not_started", endedAt: expect.any(String) }]]);
    expect(h.engine.commands.all().find(one => one.phase_key === key), time).toMatchObject({ state: "failed", outcome: "dispatch_not_started" });
  }
  expect(launches.pids).toHaveLength(1);
  // The audit's own command reports to the Kiln that is open now.
  hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
  expect(await h.engine.start()).toEqual({ ok: true });
  await h.engine.settled();
  expect(recordsOf(h.engine, key).map(one => one.runs.map(run => [run.launchTry, run.handoff]))).toEqual([[[1, "not_started"]], [[2, "confirmed"]]]);
  expect(h.engine.record.completedAt, JSON.stringify(view().needsYou)).toBeDefined();
}, 60_000);

// Kiln Run It Again AC-PAGE-01: the page says the Resume was interrupted, above what the audit last said, and nothing starts by itself.
it.each<[string, (run: SessionRun, sessionId: string, other: Partial<SessionRun>) => void, string]>([
  ["before it was sent anything", () => {}, "not_started"],
  ["with its message on the way", (run, sessionId) => { run.handoff = "send_intent"; run.priorTranscript = priorTranscript(h.env.CLAUDE_CONFIG_DIR!, sessionId)!; }, "unconfirmed_cleared"],
  ["with its message on the way to a process that outlived it", (run, sessionId, other) => { Object.assign(run, other); run.handoff = "send_intent"; run.priorTranscript = priorTranscript(h.env.CLAUDE_CONFIG_DIR!, sessionId)!; }, "unconfirmed_cleared"],
])("goes back to a stopped audit's page when it was killed during its Resume, %s", async (when, edit, handoff) => {
  const key = await toAudit(["ok"], [{ actions: [{ text: "Which table?" }, { result: "Which table?" }, { exit: 0 }] }], {}, slowAt(2));
  await h.engine.settled();
  expect(view().needsYou!.audit).toMatchObject({ began: true, mainCard: "reply" });
  const before = view().needsYou!.checks!.map(check => check.name);
  const resume = submitTo(h.engine, "resume");
  await launching(2, key);
  expect(lastRun(key)).toMatchObject({ cause: "person_resume", handoff: "preparing" });
  const other = otherProcess(); const identity = { pid: other.pid!, processStartTime: (await processStartTime(other.pid!))! };
  await startedAgain(await killedOutright(h, () => editRun(run => edit(run, recordsOf(h.engine, key).at(-1)!.sessionId, identity), key)));
  if (when.endsWith("outlived it")) {
    expect(h.engine.workingSessions).toBe(1);
    other.kill("SIGKILL");
    await waitFor(() => lastRun(key).endedAt !== undefined && h.engine.workingSessions === 0);
    await h.engine.settled();
  }
  expect(lastRun(key)).toMatchObject({ handoff, interruptedBy: "kiln_stopped" });
  const { needsYou } = view();
  expect(needsYou).toMatchObject({ kind: "done_check", interrupted: { at: lastRun(key).endedAt }, resumeOffered: true, audit: { began: false, mainCard: "reply", earlierMessage: "Which table?" } });
  expect(needsYou!.launchFailure).toBeUndefined(); expect(needsYou!.finalMessage).toBeUndefined();
  // The stop the Resume was made from, with its own checks.
  expect(needsYou!.checks!.map(check => check.name)).toEqual(before);
  expect(view().restartReview).toBeUndefined();
  expect(h.engine.commands.lookup(resume).operation).toMatchObject({ state: "failed" });
  expectNothingUnderWay();
  expect(launches.pids).toHaveLength(2);
}, 60_000);
