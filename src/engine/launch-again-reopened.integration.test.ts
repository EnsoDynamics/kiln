// Launching a session again when its launch ended before it began (Kiln Run It Again, Phase 1), for
// a conversation Kiln reopens and for a wait between launches that something interrupts: the same
// conversation is opened again with one prompt and one receipt; the third failure keeps what stood
// before; and an exit, the run's Pause now or a stop ends the wait at once. Real engine, real Git
// and real processes; no paid model calls.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Receipt } from "../control/commands.js";
import { readWork } from "../control/private-state.js";
import { statusProjection } from "../control/projection.js";
import { runLine } from "../control/run-line.js";
import { readPendingLaunch } from "../state/pending-launch.js";
import { stateRoot } from "../state/state-files.js";
import { processStartTime } from "../platform/process-start-time.js";
import type { SessionRun } from "../state/records.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { expectedEarlier, failingLaunches, IDENTITY_FAILURE, instruct, processRunning, recordsOf, slowTerminalChecks, stuckFirstLaunch, submitTo, swapProgram, type IdentityOutcome } from "../test-support/launch-failures.js";
import { soleHold } from "../test-support/holds.js";
import { introduceExternalBilling } from "../test-support/model-choices.js";
import { drivenRun, parallelSession } from "../test-support/parallel-run.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import { saidWorking } from "../test-support/working-marks.js";
import type { EngineOptions } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness;
let launches: ReturnType<typeof failingLaunches>;
afterEach(async () => { vi.restoreAllMocks(); await h.cleanup(); });

const TRIED = "Kiln tried again by itself: 3 launches ended before they began.";
/** Long enough that only an interruption ends the wait within a test. */
const LONG_WAIT: [number, number] = [60_000, 60_000];

async function harness(outcomes: IdentityOutcome[], sessions: ScenarioSession[], engineOptions: Partial<EngineOptions> = {}): Promise<void> {
  launches = failingLaunches(outcomes);
  h = await createHarness({ sessions, engineOptions: { launchControls: launches.controls, ...engineOptions } });
}
async function start(): Promise<void> {
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
}
const asking: ScenarioSession = { actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Which table?" }, { result: "Which table?" }, { exit: 0 }] };
const rest = [landingSession("src/two-b.txt"), landingSession("src/three.txt"), pullRequestSession()];
const needsYou = () => buildSnapshot(h.engine).needsYou;
const receipt = (id: string) => h.engine.commands.lookup(id).operation as Receipt;
/** Waits until launch number `count` has ended and Kiln is waiting to make the next. */
const waitingAfter = (count: number, key = "1") => waitFor(() => {
  const runs = (h.engine.record.phases[key]?.sessionIds ?? []).flatMap(id => h.engine.sessionRecord(key, id)!.runs);
  return launches.pids.length === count && runs.at(-1)?.launchError !== undefined && runs.at(-1)?.endedAt !== undefined && !h.engine.commands.all().some(one => one.source === "automatic" && one.state === "in_progress");
});

describe("a conversation Kiln reopens", () => {
  it("is opened again with the same prompt and note, one receipt for the three launches, and its details list the two that failed", async () => {
    let slept = false;
    await harness(["ok", "fails", "fails", "ok"], [asking, landingSession("src/one.txt"), ...rest], {
      sleepReader: { next: async () => {
        if (slept || launches.pids.length !== 2) return [];
        slept = true;
        return [{ at: new Date(Date.now() - 600_000).toISOString(), seconds: 600 }];
      } },
    });
    await start(); await h.engine.settled();
    expect(needsYou()).toMatchObject({ phaseId: "1", resumeOffered: true });
    const answered = await instruct(h.engine, "reply", { message: "The orders table." });
    expect(answered).toMatchObject({ state: "completed", outcome: "session_resumed", reason: null, effects: { session: "resumed", reply: "submitted" } });
    await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(needsYou())).toBeDefined();
    const [session, ...others] = recordsOf(h.engine, "1");
    expect(others).toEqual([]);
    expect(session!.runs.map(run => [run.launchTry, run.handoff])).toEqual([[1, "confirmed"], [1, "not_started"], [2, "not_started"], [3, "confirmed"]]);
    for (const one of ["seriesId", "note"] as const) expect(new Set(session!.runs.slice(1).map(run => run[one])).size, one).toBe(1);
    expect(session!.runs[1]).toMatchObject({ interruptedBy: "sleep", note: "The orders table." });
    expect(new Set(session!.runs.slice(1).map(run => run.control!.promptDigest)).size).toBe(1);
    expect(buildSnapshot(h.engine).activities!.find(one => one.id === "1")!.details!.earlierLaunches).toEqual(expectedEarlier(h.engine, "1"));
    // The agent had the reply once.
    expect(h.claudeCalls().filter(call => call.prompt.includes("The orders table."))).toHaveLength(1);
    expect(launches.pids.filter(processRunning)).toEqual([]);
  });

  // No agent's own code is known to throw without ending its run, so the run it would leave is made by hand.
  it("has a launch that threw without an end ended by Kiln, with what it threw and its process stopped", async () => {
    await harness([], [asking]);
    await start(); await h.engine.settled();
    const child = spawn("/bin/sleep", ["600"], { detached: true, stdio: "ignore" });
    const session = recordsOf(h.engine, "1")[0]!; const series = { launchTry: 1, seriesId: "series" };
    const run: SessionRun = { startedAt: new Date().toISOString(), cause: "person_resume", handoff: "preparing", ...series, pid: child.pid!, processStartTime: (await processStartTime(child.pid!))! };
    session.runs.push(run);
    const last = h.engine.commands.all().at(-1)!;
    expect(await h.engine["saveLaunchEnd"](session, run, last, "prompt", "person_resume", { phaseKey: "1", ...series }, undefined, new Error("The disk is full."), h.env)).toBe(true);
    expect(recordsOf(h.engine, "1")[0]!.runs.at(-1)).toMatchObject({ ...series, handoff: "not_started", endedAt: expect.any(String), launchError: "The disk is full." });
    await waitFor(() => !processRunning(child.pid!));
  });

  it("keeps its earlier message, its Resume and the unsent reply when the third launch fails too, then takes the next instruction", async () => {
    await harness(["ok", "fails", "fails", "fails"], [asking, landingSession("src/one.txt"), ...rest]);
    await start(); await h.engine.settled();
    const failed = await instruct(h.engine, "reply", { message: "The orders table." });
    expect(failed).toMatchObject({ state: "failed", outcome: "dispatch_not_started", reply_text: "The orders table.", effects: { session: "not_started", reply: "not_sent" }, reason: expect.stringContaining(TRIED) });
    await h.engine.settled();
    const stop = needsYou()!;
    expect(stop).toMatchObject({ phaseId: "1", kind: "done_check", resumeOffered: true, launchFailure: { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) } });
    expect(stop.conversationMessage!.finalMessage).toBe("Which table?");
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
    await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(needsYou())).toBeDefined();
  });
});

it.skipIf(process.platform !== "darwin")("keeps a step's hold and its page when it is resumed and no launch begins, and says there and in kiln status what Kiln found (AC-RETRY-03)", async () => {
  await harness(["ok", "fails", "fails", "fails"], []);
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  const [ready, release] = [join(h.sandbox.root, "ready"), join(h.sandbox.root, "release")];
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ touch: ready }, { waitForFile: release }, { result: "Yielded with unfinished work." }] }, { actions: [{ result: "Continued the same activity." }] }] }));
  await start(); await waitFor(() => existsSync(ready) && !!h.engine.liveView()?.available && !h.engine.commands.busy);
  const target = h.engine.liveTarget()!;
  expect(h.engine.commands.submit({ command_id: "take-over-1", execution_id: target.executionId, status_token: JSON.stringify(target), action: "take-over", inputs: { target } })).toMatchObject({ ok: true });
  writeFileSync(release, ""); await h.engine.settled();
  await waitFor(async () => { await h.engine.reconcileTakeover(); return soleHold(h.engine.record)?.state === "released"; }, 10_000);
  const held = needsYou()!;
  expect(held).not.toHaveProperty("launchFailure");

  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "failed", effects: { session: "not_started" }, reason: expect.stringContaining(TRIED) });
  await h.engine.settled();
  expect(soleHold(h.engine.record)).toMatchObject({ state: "released", target });
  const launchFailure = { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) };
  expect(needsYou()).toMatchObject({ phaseId: "1", kind: held.kind, resumeCommand: held.resumeCommand, launchFailure });
  expect(statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine)).toMatchObject({ stop: { launchFailure } });

  // Not being able to tell whether a terminal has the conversation open refuses nothing: that launch is made again (AC-RETRY-01).
  const latest = () => recordsOf(h.engine, "1").at(-1)!.runs.at(-1)!;
  const slow = slowTerminalChecks(() => latest().launchTry === 1 && latest().processStartTime !== undefined && !latest().endedAt);
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", effects: { session: "resumed" } });
  await h.engine.settled();
  expect(slow.count).toBeGreaterThan(0);
  expect(recordsOf(h.engine, "1").at(-1)!.runs.slice(-2)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining("process inventory is unavailable") }, { launchTry: 2, handoff: "confirmed" }]);
  expect(soleHold(h.engine.record)).toBeUndefined();
  expect(needsYou()).not.toHaveProperty("launchFailure");
});

describe("a session waiting on a usage limit", () => {
  const resetsAt = Math.floor(Date.now() / 1000) + 3_600;
  const refused: ScenarioSession = { actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Building the intake form." }, { refuse: { rateLimitType: "five_hour", resetsAt } }, { exit: 1 }] };
  async function toWait(outcomes: IdentityOutcome[], session = refused, options: Partial<EngineOptions> = {}): Promise<ScriptedClaude> {
    const claude = new ScriptedClaude(() => new Date());
    claude.queue(...Array.from({ length: 3 }, () => signedIn([usageRow("session", 40)])));
    await harness(outcomes, [session, landingSession("src/one.txt"), ...rest], { claude, ...options });
    await start(); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    return claude;
  }

  it("ends the wait once a launch begins, and is a stop with no usage limit when none does", async () => {
    const claude = await toWait(["ok", "fails", "fails", "fails"]);
    claude.queue(...Array.from({ length: 3 }, () => signedIn([usageRow("session", 12)])));
    await waitFor(() => needsYou() !== undefined);
    await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBeUndefined();
    expect(needsYou()).toMatchObject({ phaseId: "1", kind: "done_check", resumeOffered: true, launchFailure: { launches: 3 } });
    expect(needsYou()).not.toHaveProperty("limit");
    expect(h.engine.record.phases["1"]!.wait).toBeUndefined();
    claude.queue(...Array.from({ length: 10 }, () => signedIn([usageRow("session", 12)])));
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
    await h.engine.settled();
    // It is told why its own last run stopped, not of the launches that never reached it.
    expect(h.claudeCalls()[1]!.prompt).toContain("because Claude Code's usage limit");
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
  });

  it("keeps the launch that failed in the next one's details when billing held it in between (AC-RETRY-02)", async () => {
    // Refused before it answered, so the wait ends in a new session.
    const claude = await toWait(["ok", "fails"], { actions: [{ zeroUsage: true, refuse: { rateLimitType: "five_hour", resetsAt } }, { exit: 1 }] }, { launchBackoffMs: [1_500, 20] });
    claude.queue(...Array.from({ length: 3 }, () => signedIn([usageRow("session", 12)])));
    await waitingAfter(2);
    const restore = await introduceExternalBilling(h.engine);
    await waitFor(() => h.engine.record.billing!.hold !== undefined); await h.engine.settled();
    await restore();
    claude.queue(...Array.from({ length: 10 }, () => signedIn([usageRow("session", 12)])));
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed" });
    await waitFor(() => h.engine.record.phases["1"]!.doneAt !== undefined);
    const [waited, failed, began, ...more] = recordsOf(h.engine, "1");
    expect(more).toEqual([]);
    expect(failed!.relaunchOf).toEqual({ sessionId: waited!.sessionId, run: 0 });
    expect(failed!.runs).toMatchObject([{ launchTry: 1, handoff: "not_started" }]);
    expect(began!.relaunchOf).toEqual({ sessionId: failed!.sessionId, run: 0, reason: "ended_before_began" });
    expect(buildSnapshot(h.engine).activities!.find(one => one.id === "1")!.details!.earlierLaunches).toEqual([{ at: failed!.runs[0]!.endedAt, found: expect.stringContaining(IDENTITY_FAILURE) }]);
  });
});

it("says on a person's instruction what a check found when that ended its launch, and takes the next one (AC-HOLD-01)", async () => {
  await harness([], [{ noInit: true, actions: [] }, asking, landingSession("src/one.txt"), ...rest]);
  await start(); await h.engine.settled();
  const workspace = h.engine.worktreePath; const documents = join(workspace, h.engine.record.prdDirectory!);
  /** Takes a folder away once Kiln has taken up what an instruction asks for. */
  const gone = async (folder: string, field: "requestedResume" | "requestedLaunch", action: string): Promise<Receipt> => {
    const off = h.engine.onChange(() => { if (h.engine[field] !== undefined) { off(); renameSync(folder, `${folder}-away`); } });
    const settled = await instruct(h.engine, action); await h.engine.settled();
    renameSync(`${folder}-away`, folder);
    return settled;
  };
  const notStarted = { state: "failed", effects: { session: "not_started" } };
  expect(await gone(workspace, "requestedLaunch", "start-again")).toMatchObject({ ...notStarted, reason: expect.stringContaining("folder is missing") });
  // Kiln looks for the folder again at the next instruction, which only finds it there.
  expect(await h.engine.start()).toMatchObject({ ok: false, code: "folder_missing_resolved" });
  expect(await instruct(h.engine, "start-again")).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  expect(await gone(documents, "requestedResume", "resume")).toMatchObject({ ...notStarted, reason: expect.stringContaining(h.engine.record.prdDirectory!) });
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
});

describe("the wait before the next launch", () => {
  it.skipIf(process.platform === "win32")("follows a launch whose process the computer couldn't start, too", async () => {
    await harness([], [asking]);
    const { claude } = h.tools; const working = readFileSync(claude);
    // The program can't start only as the first launch starts it: every reading before it and the next launch have it whole.
    h.engine.onChange(() => {
      const [first] = h.engine.record.phases["1"]?.sessionIds.length ? recordsOf(h.engine, "1") : [];
      if (first?.runs[0]) swapProgram(claude, first.runs[0].endedAt ? working : "#!/no/such/interpreter\n");
    });
    await start(); await h.engine.settled();
    const [first, second, ...more] = recordsOf(h.engine, "1");
    expect(more).toEqual([]);
    expect(first!.runs).toMatchObject([{ launchTry: 1, handoff: "not_started", spawnError: { code: "ENOENT" } }]);
    expect(second!.runs).toMatchObject([{ launchTry: 2, handoff: "confirmed" }]);
    expect(needsYou()).toMatchObject({ phaseId: "1", finalMessage: "Which table?" });
  });

  it.skipIf(process.platform !== "darwin")("follows a launch Kiln couldn't set up: the workspace folder, then the folder of its live control (AC-RETRY-04, AC-HOLD-01)", async () => {
    await harness([], [asking]);
    // A file where each folder would go, taken away once the launch it stopped has ended.
    const inTheWay = [join(h.sandbox.root, "blocked"), join(h.stateDirectory, "live-attempts")];
    for (const file of inTheWay) writeFileSync(file, "");
    h.engine.record.settings.workspaceFolder = join(inTheWay[0]!, "beside");
    let cleared = 0;
    h.engine.onChange(() => { if (cleared < 2 && h.engine.record.phases["1"]?.sessionIds[cleared] && recordsOf(h.engine, "1")[cleared]?.runs[0]?.endedAt) rmSync(inTheWay[cleared++]!); });
    await start(); await h.engine.settled();
    const runs = recordsOf(h.engine, "1").flatMap(one => one.runs);
    expect(runs, JSON.stringify(needsYou())).toMatchObject([
      { launchTry: 1, handoff: "not_started", endedAt: expect.any(String), launchError: expect.stringContaining("beside") },
      { launchTry: 2, handoff: "not_started", endedAt: expect.any(String), launchError: expect.stringContaining("live-attempts") },
      { launchTry: 3, handoff: "confirmed" },
    ]);
    // Each instruction was settled with what Kiln found, so none was left held.
    for (const run of runs.slice(0, 2)) expect(h.engine.commands.all().find(one => one.id === run.control!.operationId)).toMatchObject({ state: "failed", reason: expect.stringContaining(run.launchError!) });
    expect(buildSnapshot(h.engine).needsYou!.earlierLaunches).toHaveLength(2);
    expect(launches.pids).toHaveLength(1);
  });

  it.skipIf(process.platform === "win32")("comes once nothing the failed launch left is running, and shows that session as one Kiln can't say has ended until then", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest], { processWatchMs: 50 });
    const stuck = stuckFirstLaunch(h, launches);
    try {
      await start(); await waitFor(() => h.engine.unconfirmedSessions.length === 1);
      const [first] = recordsOf(h.engine, "1");
      expect(first!.runs).toMatchObject([{ launchTry: 1, handoff: "not_started", endedAt: expect.any(String), launchError: expect.stringContaining(IDENTITY_FAILURE), cleanupUnresolved: expect.stringContaining(`Process ${launches.pids[0]}`) }]);
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(launches.pids).toHaveLength(1);
      expect(processRunning(launches.pids[0]!)).toBe(true);
      expect(h.engine.workingSessions).toBe(0);
      expect(needsYou()).toBeUndefined();
      // What is left is the reason the page gives, since the launch ended (AC-RETRY-02).
      expect(buildSnapshot(h.engine).current!.unconfirmed).toEqual({ since: first!.runs[0]!.endedAt, reason: expect.stringContaining(`Process ${launches.pids[0]}`) });
    } finally { stuck.end(); }
    await waitFor(() => h.engine.record.phases["1"]?.doneAt !== undefined);
    const [first, second, ...more] = recordsOf(h.engine, "1");
    expect(more).toEqual([]);
    expect(first!.runs[0]!.cleanupUnresolved).toBeUndefined();
    expect(second!.runs).toMatchObject([{ launchTry: 2, seriesId: first!.runs[0]!.seriesId, handoff: "confirmed" }]);
    expect(h.engine.unconfirmedSessions).toEqual([]);
  });

  it("ends when billing no longer allows a launch, with the reply unsent and nothing more started", async () => {
    await harness(["ok", "fails", "ok", "fails", "fails", "fails"], [asking, asking], { launchBackoffMs: [1_500, 20] });
    await start(); await h.engine.settled();
    const id = submitTo(h.engine, "reply", { message: "The orders table." });
    await waitingAfter(2);
    const restore = await introduceExternalBilling(h.engine);
    await h.engine.commands.settled(id);
    await h.engine.settled();
    expect(h.engine.record.billing!.hold).toMatchObject({ phaseKey: "1", action: "resume" });
    expect(receipt(id)).toMatchObject({ state: "failed", outcome: "billing_hold", reason: h.engine.record.billing!.hold!.reason, reply_text: "The orders table.", effects: { session: "not_started", reply: "not_sent" } });
    expect(launches.pids).toHaveLength(2);
    expect(h.engine.commands.blocked).toBe(false);
    await restore();
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed" });
    await h.engine.settled();
    expect(needsYou()?.earlierLaunches).toEqual([{ at: expect.any(String), found: expect.stringContaining(IDENTITY_FAILURE) }]);
    // Once billing lets a launch through and all three then fail, it's the stop that is back, not the hold.
    const restoreAgain = await introduceExternalBilling(h.engine);
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "failed" }); await h.engine.settled();
    expect(h.engine.record.billing!.hold).toMatchObject({ phaseKey: "1" });
    await restoreAgain();
    expect(await instruct(h.engine, "resume")).toMatchObject({ state: "failed" }); await h.engine.settled();
    expect(launches.pids).toHaveLength(6);
    expect(h.engine.record.billing!.hold).toBeUndefined();
    expect(needsYou()).toMatchObject({ kind: "done_check", launchFailure: { launches: 3 } });
    expect(h.claudeCalls().filter(call => call.prompt.includes("The orders table."))).toHaveLength(0);
  });

  it("reads as an ordinary start, and doesn't hold up Kiln stopping", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest], { launchBackoffMs: LONG_WAIT });
    await start(); await waitingAfter(1);
    const view = buildSnapshot(h.engine);
    expect(view.needsYou).toBeUndefined();
    expect(view.feature.state).toBe("implementing");
    expect(view.activities!.find(one => one.id === "1")!.state).toBe("implementing");
    // The step is being started, and the page, the home's line and kiln status each say it is working (AC-LIVE-01).
    expect(h.engine.workingSessions).toBe(1);
    expect(runLine(h.engine, view)).toMatchObject({ working: true, doing: { text: "Running phase 1" } });
    const status = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine);
    expect(saidWorking(h)).toEqual(expect.arrayContaining(["row 1", "kiln status 1", "current 1", "line Running phase 1"]));
    // Nothing its card or any other place says tells of a launch that failed (AC-RETRY-02).
    for (const told of ["earlierLaunches", "unconfirmed"]) expect(view.current).not.toHaveProperty(told);
    for (const told of [IDENTITY_FAILURE, "launchFailure", "earlierLaunches", "launchTry", "launch_try", "ended before", "tried again"]) expect(JSON.stringify([view, status]), told).not.toContain(told);
    expect(h.engine.commands.busy).toBe(false);
    const before = Date.now();
    await h.engine.stop("sigterm");
    expect(Date.now() - before).toBeLessThan(5_000);
    expect(h.engine.record.phases["1"]!.stop).toBeUndefined();
    expect(launches.pids).toHaveLength(1);
    // What the next launch would send is kept for the Kiln started next.
    const [failed] = recordsOf(h.engine, "1");
    expect(readPendingLaunch(h.stateDirectory, failed!)).toMatchObject({ phaseKey: "1", cause: "launch", seriesId: failed!.runs[0]!.seriesId, agentId: "claude_code", model: failed!.model, prompt: expect.stringContaining("phase-1-return-intake.md") });
  });

  it("rests at a held exit, and goes on with the launches when the exit is taken back", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest], { launchBackoffMs: [1_500, 20] });
    await start(); await waitingAfter(1);
    h.engine.holdForHomeExit();
    await waitFor(() => h.engine.heldForExit, 1_400);
    expect(needsYou()).toBeUndefined(); expect(saidWorking(h)).toEqual([]);
    await new Promise(resolve => setTimeout(resolve, 1_600));
    expect(launches.pids).toHaveLength(1);
    h.engine.liftExitHold("home");
    await waitFor(() => h.engine.record.phases["1"]?.doneAt !== undefined);
    expect(recordsOf(h.engine, "1").map(one => one.runs[0]!.launchTry)).toEqual([1, 2]);
  });

  it("settles a person's instruction as not started at an exit, puts its stop back and never sends it later", async () => {
    await harness(["ok", "fails"], [asking, landingSession("src/one.txt"), ...rest], { launchBackoffMs: LONG_WAIT });
    await start(); await h.engine.settled();
    const id = submitTo(h.engine, "reply", { message: "The orders table." });
    await waitingAfter(2);
    // The stop it was given at no longer shows, and other instructions are taken while it waits.
    expect(needsYou()).toBeUndefined();
    expect(receipt(id)).toMatchObject({ state: "in_progress", reason: null });
    expect(await instruct(h.engine, "settings", { keep_awake: false })).toMatchObject({ state: "completed" });
    h.engine.holdForHomeExit();
    await h.engine.commands.settled(id);
    expect(receipt(id)).toMatchObject({ state: "failed", outcome: "dispatch_not_started", reply_text: "The orders table.", effects: { session: "not_started", reply: "not_sent" } });
    expect(readPendingLaunch(h.stateDirectory, recordsOf(h.engine, "1")[0]!)).toBeUndefined();
    // What the reply's own check of the phase had left there.
    expect(h.engine.record.phases["1"]!.stop).toMatchObject({ kind: "done_check", run: { origin: "recheck" } });
    h.engine.liftExitHold("home");
    await h.engine.settled();
    expect(needsYou()).toMatchObject({ phaseId: "1" });
    expect(launches.pids).toHaveLength(2);
    expect(h.claudeCalls().filter(call => call.prompt.includes("The orders table."))).toEqual([]);
  });

  it("outlasts Pause after this step, which pauses once the step is done", async () => {
    await harness(["fails"], [landingSession("src/one.txt"), ...rest], { launchBackoffMs: [500, 20] });
    await start(); await waitingAfter(1);
    expect(await instruct(h.engine, "request-pause")).toMatchObject({ state: "completed" });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(h.engine.record.phases["2b"]?.sessionIds ?? []).toEqual([]);
    expect(buildSnapshot(h.engine).feature.state).toBe("paused");
  });

  it.skipIf(process.platform !== "darwin")("rests under Pause now on the run, and goes on with its launches when the pause ends", async () => {
    launches = failingLaunches(["ok", "fails"]);
    const run = await drivenRun(["None", "None", "1, 2"], { engineOptions: { launchControls: launches.controls, launchBackoffMs: [1_500, 20] } });
    h = run.h;
    run.script({ 1: [parallelSession("src/1.txt", { waits: run.gate.path("1") }), parallelSession("src/1.txt")], 2: [parallelSession("src/2.txt", { waits: run.gate.path("2") })], 3: [parallelSession("src/3.txt")] });
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await waitFor(() => launches.pids.length === 2 && ["1", "2"].some(key => recordsOf(h.engine, key).at(-1)?.runs[0]?.launchError !== undefined));
    const failed = ["1", "2"].find(key => recordsOf(h.engine, key)[0]!.runs[0]!.launchError !== undefined)!;
    const live = failed === "1" ? "2" : "1";
    await waitFor(() => buildSnapshot(h.engine).pause.runOffer !== undefined);
    const pause = async (action: "pause-run" | "cancel-pause-run", inputs: Record<string, unknown>) => {
      const answer = h.engine.commands.submitInternal({ command_id: `run-${action}`, execution_id: h.engine.record.executionId, status_token: h.engine.controlView().token, action, inputs }, false);
      expect(answer.ok, JSON.stringify(answer)).toBe(true);
      await h.engine.commands.settled(`run-${action}`);
      return receipt(`run-${action}`);
    };
    expect(await pause("pause-run", { targets: buildSnapshot(h.engine).pause.runOffer!.targets })).toMatchObject({ outcome: "run_pause_requested" });
    await new Promise(resolve => setTimeout(resolve, 1_700));
    expect(launches.pids).toHaveLength(2);
    expect(h.engine.record.phases[failed]!.stop).toBeUndefined();
    // The phase beside it works on until its own pause; nothing says this one does (Kiln Run It Again AC-LIVE-01).
    expect(buildSnapshot(h.engine).inProgress!.find(one => one.key === failed)).toMatchObject({ state: "interrupted", headerState: "paused" });
    expect(saidWorking(h).filter(one => one.endsWith(` ${failed}`))).toEqual([]);
    const paused = buildSnapshot(h.engine).pause.run!;
    expect(await pause("cancel-pause-run", { run_instruction_id: h.engine.record.liveControl!.run!.instructionId, targets: paused.targets })).toMatchObject({ outcome: "run_pause_withdrawn" });
    await waitFor(() => launches.pids.length === 3);
    run.gate.open(live); run.gate.open(failed);
    // Three phases still build and land from here, which takes most of the usual wait on a quiet machine.
    await waitFor(() => h.engine.record.phases["3"]?.doneAt !== undefined, 90_000);
    expect(recordsOf(h.engine, failed).map(one => one.runs[0]!.launchTry)).toEqual([1, 2]);
  }, 150_000);
});
