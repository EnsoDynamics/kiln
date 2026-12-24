// What a running Kiln shows of a session's process (Kiln Run It Again, Phase 2; AC-LIVE-01,
// AC-HOLD-01): working only while the process is confirmed, Checking session while Kiln can't
// tell, and what follows once it has ended, whether or not Kiln saw it end. Read the three ways a
// person does: a page opened once, the home screen, and `kiln status`. Real engine, real Git, real
// processes and a real browser; no paid model calls.

import { ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { runKilnCommand } from "../kiln-command.js";
import { cacheSnapshot, handoffProjection, statusProjection } from "../control/projection.js";
import { processStartTime, type ProcessProbe } from "../platform/process-start-time.js";
import { writeSessionRecord, type SessionRun } from "../state/records.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { instruct, killedOutright, processRunning, recordsOf } from "../test-support/launch-failures.js";
import { drivenRun, homeLine, parallelSession } from "../test-support/parallel-run.js";
import type { EngineOptions, ExitNotice } from "./engine.js";
import { savedProcess } from "./saved-sessions.js";
import { buildSnapshot } from "./snapshot.js";

const REASON = "The computer's process list couldn't be read: it took longer than 5 seconds.";
let h: Harness; let chrome: HeadlessChrome; let page: BrowserPage;
let hosted: Awaited<ReturnType<typeof startFixtureController>> | undefined;
/** The process Kiln can't read, when there is one. */
let unreadable: number | undefined;
let exited: ExitNotice | undefined;
const engineOptions: Partial<EngineOptions> = { processWatchMs: 50, onExit: exit => { exited = exit; }, probeProcess: (run): Promise<ProcessProbe> => run.pid === unreadable ? Promise.resolve({ state: "inconclusive", reason: REASON }) : savedProcess(run) };

beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome.close(); });
afterEach(async () => { unreadable = undefined; exited = undefined; await page?.close(); await hosted?.server.close(); hosted?.release(); hosted = undefined; await h.cleanup(); });

/** A process of the test's own, for a saved run to name. */
const others: ChildProcess[] = [];
function otherProcess(): ChildProcess {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  others.push(child);
  return child;
}
afterEach(() => { for (const one of others.splice(0)) one.kill("SIGKILL"); });
/** Changes the latest run a phase has on disk. */
function editRun(key: string, change: (run: SessionRun) => void): void {
  const session = recordsOf(h.engine, key).at(-1)!;
  change(session.runs.at(-1)!);
  writeSessionRecord(h.stateDirectory, session);
}
const lastRun = (key: string) => recordsOf(h.engine, key).at(-1)!.runs.at(-1)!;
const open = async () => {
  hosted = await startFixtureController({ engine: h.engine, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  page = await chrome.open(hosted.server.address);
  await page.waitFor(`document.querySelector("h1")`);
  await page.evaluate("window.openedOnce = true");
};
/** The open page as a person sees it, never loaded again. */
const onPage = () => page.evaluate<{ openedOnce: boolean; label: string; checking: string | null; spinning: boolean }>(`({
  openedOnce: window.openedOnce === true, label: document.querySelector(".pill.large")?.textContent.trim(), checking: document.querySelector("[data-session-unconfirmed]")?.textContent ?? null,
  spinning: document.querySelector(".pill .spin, .now .spin") !== null })`);
async function status(...flags: string[]): Promise<string> {
  let stdout = ""; let stderr = "";
  await runKilnCommand(["status", join(h.repository, h.engine.record.prdDirectory!), ...flags], { cwd: h.sandbox.root, env: h.env, stdout: { write: s => stdout += s }, stderr: { write: s => stderr += s } });
  expect(stderr).toBe("");
  return stdout;
}
const statusJson = async () => JSON.parse(await status("--json")) as { state: string; working_sessions: number; unconfirmed_sessions: unknown[]; line: Record<string, unknown>; activity: Record<string, unknown>; progress: Record<string, unknown>[]; phases_in_progress: Record<string, unknown>[]; controls: { name: string; available: boolean; reason: string | null }[] };
/** Whether the run's clock stands still, by two readings of it. */
async function clockStands(): Promise<boolean> {
  const first = buildSnapshot(h.engine).feature.timing!;
  await new Promise(resolve => setTimeout(resolve, 60));
  const second = buildSnapshot(h.engine).feature.timing!;
  return first.advancing === undefined && first.runningMs === second.runningMs && first.waitingMs === second.waitingMs;
}

/** Kiln never hears that this process ended: its exit and its output's close are lost. */
function missExitOf(pid: number): void {
  ChildProcess.prototype.emit = function (this: ChildProcess, event: string | symbol, ...rest: unknown[]) {
    return this.pid === pid && (event === "exit" || event === "close") ? false : EventEmitter.prototype.emit.call(this, event, ...rest);
  } as typeof ChildProcess.prototype.emit;
}
afterEach(() => { delete (ChildProcess.prototype as { emit?: unknown }).emit; });

const working = (): ScenarioSession => ({ actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Building the intake form." }, { waitForFile: join(h.sandbox.root, "go-on") }, ...landingSession("src/one.txt").actions] });
async function toWork(): Promise<void> {
  h = await createHarness({ sessions: [], engineOptions });
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [working(), landingSession("src/two-b.txt"), landingSession("src/three.txt"), pullRequestSession()] }));
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => h.engine.current?.latestLine?.text?.includes("Building the intake form.") === true && h.engine.workingSessions === 1);
  await open();
}

it("shows Checking session everywhere while it can't tell, with the step still held, and goes on once it can", async () => {
  await toWork();
  expect(await onPage()).toEqual({ openedOnce: true, label: "Implementing phase 1", checking: null, spinning: true });
  expect(await homeLine(h)).toMatchObject({ group: "workingNow", moving: true, state: { kind: "working" } });
  expect(await statusJson()).toMatchObject({ working_sessions: 1, unconfirmed_sessions: [], line: { working: true } });

  const { pid } = lastRun("1");
  unreadable = pid;
  await page.waitFor(`document.querySelector("[data-session-unconfirmed]")`);
  expect(await onPage()).toEqual({ openedOnce: true, label: "Checking session", checking: expect.stringContaining(REASON), spinning: false });
  expect(await clockStands()).toBe(true);
  const line = await homeLine(h);
  expect(line).toMatchObject({ group: "idle", state: { kind: "unconfirmed", words: "Checking session" }, canSetAside: false });
  expect(line.moving).toBeUndefined();
  const unconfirmed = { since: expect.any(String), reason: REASON };
  const answer = await statusJson();
  expect(answer).toMatchObject({ working_sessions: 0, unconfirmed_sessions: [{ activity_key: "1", phase_id: "1", session_id: h.engine.record.phases["1"]!.sessionIds[0], ...unconfirmed }], line: { working: false, unconfirmed }, activity: { state: "unconfirmed" } });
  expect(answer.line).not.toHaveProperty("doing");
  expect(answer.line).not.toHaveProperty("current");
  expect(answer.progress.find(row => row.key === "1")).toMatchObject({ state: "unconfirmed" });
  expect(await status()).toContain("checking session");
  // The step is still the session's: nothing takes its place, and nothing is sent to it.
  for (const name of ["reset", "handoff", "message", "take-over", "resume", "start-again"]) expect(answer.controls.find(one => one.name === name), name).toMatchObject({ available: false });
  // Nor does any reason for holding a button back call it running (AC-LIVE-02).
  const checking = "Kiln is checking whether the session is still running.";
  const reasons = () => [h.engine.folderBusy(), (h.engine.markCompleteOffer() as { reason?: string }).reason, h.engine["launchBusy"](), h.engine["auditAgainBlocked"]("1", false)];
  expect(reasons()).toEqual([`${checking} Start becomes available once Kiln knows it has ended.`, ...Array(3).fill(`${checking} Try again once Kiln knows it has ended.`)]);
  expect(h.engine.exitModes()).toEqual(["after_current_step", "now"]);
  expect(await instruct(h.engine, "exit", { mode: "after_current_step", via: "command_line" })).toMatchObject({ state: "completed", outcome: "exit_waiting" });

  unreadable = undefined;
  await page.waitFor(`!document.querySelector("[data-session-unconfirmed]")`);
  expect(await onPage()).toMatchObject({ openedOnce: true, label: "Implementing phase 1", spinning: true });
  expect(h.engine.workingSessions).toBe(1);
  // The exit asked for above gives the audit's button a reason of its own.
  expect(reasons().slice(0, 3)).toEqual([expect.stringMatching(/^A session is still running\./), expect.stringContaining("is running, not at Needs you"), "A session for this PRD is running."]);

  // It ends while Kiln can't tell again: its own exit settles it, and only then does the waiting exit go ahead.
  unreadable = pid;
  await waitFor(() => h.engine.unconfirmed("1") !== undefined);
  expect(exited).toBeUndefined();
  writeFileSync(join(h.sandbox.root, "go-on"), "");
  await waitFor(() => exited !== undefined, 30_000);
  expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
  expect(h.engine.unconfirmedSessions).toEqual([]);
  expect(recordsOf(h.engine, "1").map(one => one.runs.map(run => [run.pid, run.exitCode]))).toEqual([[[pid, 0]]]);
  expect(h.claudeCalls()).toHaveLength(1);
}, 60_000);

it("goes on from a session whose end it never saw, on the page already open, and takes the next instruction", async () => {
  await toWork();
  const { pid } = lastRun("1");
  missExitOf(pid!);
  process.kill(pid!, "SIGKILL");
  await page.waitFor(`document.querySelector(".pill.large")?.textContent.trim() === "Needs you"`);
  expect(processRunning(pid!)).toBe(false);
  expect(await onPage()).toMatchObject({ openedOnce: true, checking: null, spinning: false });
  expect(await homeLine(h)).toMatchObject({ group: "needsYou", state: { kind: "needs_you" } });
  expect(await statusJson()).toMatchObject({ working_sessions: 0, unconfirmed_sessions: [], line: { working: false }, activity: { state: "needs_you" } });
  expect(recordsOf(h.engine, "1").map(one => one.runs)).toMatchObject([[{ pid, endedAt: expect.any(String), handoff: "confirmed" }]]);
  expect(h.engine.commands.all().filter(one => ["in_progress", "indeterminate"].includes(one.state))).toEqual([]);
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", outcome: "session_resumed" });
  await waitFor(() => h.engine.record.phases["1"]!.doneAt !== undefined, 30_000);
  expect(await onPage()).toMatchObject({ openedOnce: true });
}, 60_000);

it("counts, names and times only the phases it can confirm beside one it can't, and holds one a restart can't check for the review", async () => {
  const run = await drivenRun(["None", "None"], { engineOptions });
  h = run.h;
  run.script({ 1: [parallelSession("src/1.txt", { waits: run.gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: run.gate.path("2") })] });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await run.gate.reached("1", "2");
  await open();
  unreadable = lastRun("1").pid!;
  await page.waitFor(`document.querySelector("[data-session-unconfirmed]")`);
  expect(await onPage()).toMatchObject({ openedOnce: true, label: "Implementing phase 2", spinning: true });
  expect(await page.evaluate(`document.querySelectorAll("[data-session-unconfirmed]").length`)).toBe(1);
  expect(await homeLine(h)).toMatchObject({ group: "workingNow", state: { words: expect.stringContaining("Implementing phase 2") } });
  const answer = await statusJson();
  expect(answer).toMatchObject({ working_sessions: 1, unconfirmed_sessions: [{ activity_key: "1", reason: REASON }], line: { working: true } });
  expect(answer.line).not.toHaveProperty("unconfirmed");
  expect(answer.phases_in_progress.map(phase => [phase.phase_id, phase.state])).toEqual([["1", "unconfirmed"], ["2", "working"]]);
  expect(buildSnapshot(h.engine).feature.timing!.advancing).toBe("running");

  // Killed outright, that Kiln leaves its last answer on disk, and nothing in it says anything still works.
  await hosted!.server.close(); hosted!.release(); hosted = undefined;
  await killedOutright(h);
  h.engine.close();
  const offline = await statusJson();
  expect(offline).toMatchObject({ controller: "stopped", working_sessions: 0, unconfirmed_sessions: [], activity: { state: "next", interrupted: true }, header: { state: "interrupted", phases: ["1", "2"], label: "Interrupted" } });
  expect(offline.phases_in_progress.map(phase => [phase.phase_id, phase.state, phase.header_state])).toEqual([["1", "interrupted", "interrupted"], ["2", "interrupted", "interrupted"]]);
  const text = (await status()).split("schema_version")[0]!;
  expect(text).toContain("Run: Interrupted · Phases 1 and 2");
  expect(text).not.toMatch(/running|checking session|Implementing/);

  // Started again, it watches phase 2's session, still running, and can't tell whose the process of phase 1's is.
  const [doubt, running] = [otherProcess(), otherProcess()];
  const runningSince = await processStartTime(running.pid!);
  editRun("1", saved => { saved.pid = doubt.pid!; delete saved.processStartTime; });
  editRun("2", saved => { saved.pid = running.pid!; saved.processStartTime = runningSince!; });
  const engine = h.reopenFromDisk();
  expect(await engine.prepare()).toEqual({ ok: true });
  await engine.decide({ review: true });
  void engine.continue();
  await waitFor(() => engine.workingSessions === 1);
  expect(buildSnapshot(engine).inProgress!.map(phase => [phase.phaseId, phase.headerState])).toEqual([["1", "needs_you"], ["2", "running"]]);
  doubt.kill("SIGKILL");
  await waitFor(() => engine.record.phases["1"]!.stop === undefined);
  // Whatever else sets the run going while that phase is judged starts nothing for it.
  engine["askForPass"]();
  await waitFor(() => buildSnapshot(engine).restartReview !== undefined);
  expect(buildSnapshot(engine).restartReview!.phases).toEqual([{ activityKey: "1", action: "resume" }]);
  // Saved preparation state is inactive after a restart while held at the restart review (AC-LIVE-02).
  engine.record.preparation = { formatVersion: 1, phaseId: "1", proposalId: "a".repeat(64), stage: "preparation", bindings: [], submissions: [], attempts: [] };
  expect(engine.preparationStatus(engine.record.executionId, "1")?.active).toBe(false);
  delete engine.record.preparation;
  expect(h.claudeCalls()).toHaveLength(2);
  expect(recordsOf(engine, "1").map(one => one.runs.map(each => [each.cause, each.interruptedBy]))).toEqual([[["launch", "kiln_stopped"]]]);
  expect(engine.workingSessions).toBe(1);
}, 90_000);

it("keeps preparation notices, pause views, history, handoff and after-delivery rows honest when unconfirmed, stopped or disconnected (AC-LIVE-01, AC-LIVE-02)", async () => {
  await toWork();
  // Saved preparation state is active (spinning) only while phase 1 is confirmed running.
  h.engine.record.continuation = { formatVersion: 1, journalIndexed: true, acceptances: [], executions: [] };
  h.engine.record.preparation = {
    formatVersion: 1, phaseId: "1", proposalId: "a".repeat(64), stage: "preparation",
    bindings: [], submissions: [], attempts: [],
  };
  h.engine["changed"]();
  await page.waitFor(`document.body.textContent.includes("Preparing prerequisites")`);
  expect(buildSnapshot(h.engine).continuation?.preparation?.active).toBe(true);
  expect(await page.evaluate(`document.querySelector(".notices .spin") !== null`)).toBe(true);

  // Preparation notice is inactive at a stop, a wait, a pause, a Pause now hold or a billing hold (AC-LIVE-01, AC-LIVE-02).
  const execId = h.engine.record.executionId!;
  const phaseFacts = h.engine.record.phases["1"]!;
  phaseFacts.stop = { kind: "crashed", stoppedAt: new Date().toISOString(), checks: [] } as never;
  expect(h.engine.preparationStatus(execId, "1")?.active).toBe(false);
  delete phaseFacts.stop;
  phaseFacts.wait = { since: new Date().toISOString(), limit: { label: "5-hour" } } as never;
  expect(h.engine.preparationStatus(execId, "1")?.active).toBe(false);
  delete phaseFacts.wait;
  h.engine.record.pause.activeSince = new Date().toISOString();
  expect(h.engine.preparationStatus(execId, "1")?.active).toBe(false);
  delete h.engine.record.pause.activeSince;
  const priorBilling = h.engine.record.billing;
  h.engine.record.billing = { ...priorBilling, hold: { phaseKey: "1", kind: "warning" } } as never;
  expect(h.engine.preparationStatus(execId, "1")?.active).toBe(false);
  if (priorBilling) h.engine.record.billing = priorBilling; else delete h.engine.record.billing;
  expect(h.engine.preparationStatus(execId, "1")?.active).toBe(true);

  const { pid } = lastRun("1");
  const sessionId = h.engine.record.phases["1"]!.sessionIds[0]!;
  // Make the session unconfirmed: preparation notice stops spinning and softens its title.
  unreadable = pid;
  await page.waitFor(`document.body.textContent.includes("Prerequisite preparation")`);
  expect(buildSnapshot(h.engine).continuation?.preparation?.active).toBe(false);
  expect(await page.evaluate(`document.querySelector(".notices .spin") !== null`)).toBe(false);

  // History in status reports "unknown" (never "running"), pending pause omits "Current work continues." when nothing confirmed runs, and handoff still refuses because the session is occupied.
  const work = { directory: h.stateDirectory, root: h.stateDirectory, record: h.engine.record, canonical: join(h.repository, h.engine.record.prdDirectory!), observedAt: new Date().toISOString() };
  h.engine.record.pause.requestedAt = new Date().toISOString();
  const liveStatus = statusProjection(work, h.engine, true) as {
    pause_status?: string | null;
    session_history?: { phases: { conversations: { session_id: string; controller_session_state: string; attempts: { state: string }[] }[] }[] };
  };
  const statusConv = liveStatus.session_history?.phases.flatMap(p => p.conversations).find(c => c.session_id === sessionId);
  expect(statusConv?.controller_session_state).toBe("unknown");
  expect(statusConv?.attempts.at(-1)?.state).toBe("unknown");
  expect(liveStatus.pause_status).toBe("Will pause after Phase 1 finishes.");
  expect(liveStatus.pause_status).not.toContain("Current work continues.");
  const offlineStatus = statusProjection(work, undefined, false) as { pause_status?: string | null };
  expect(offlineStatus.pause_status).toBe("Will pause after Phase 1 finishes.");
  expect(offlineStatus.pause_status).not.toContain("Current work continues.");
  delete h.engine.record.pause.requestedAt;

  const handoff = (await handoffProjection(work, sessionId, h.env, h.engine)) as unknown as {
    data: { resumable: boolean; reason: string; active_under_kiln: boolean };
  };
  expect(handoff.data.resumable).toBe(false);
  expect(handoff.data.active_under_kiln).toBe(true);
  expect(handoff.data.reason).toContain("can't confirm whether this session is still running");

  // Pause now while unconfirmed: suppresses an active gate command (not running commands or stopped), cancel unavailable, and runPauseView suppresses finishingFirst and claims checking.
  const target = h.engine.liveTarget()!;
  const requestedAt = new Date().toISOString();
  const gateDirectory = join(h.sandbox.root, "unconfirmed-gate");
  mkdirSync(gateDirectory, { recursive: true });
  writeFileSync(join(gateDirectory, "gate.json"), JSON.stringify({
    version: 2, target, observedAt: requestedAt, tasks: {}, tracked: [],
    operations: { op1: { name: "Bash", admittedAt: requestedAt, label: { tool: "Bash", input: "npm test" } } },
  }));
  const priorLive = lastRun("1").live;
  editRun("1", run => { run.live = { ...priorLive, gateDirectory, hookCommand: "gate", literalInput: true, checkpointHook: true } as never; });
  h.engine.record.liveControl = {
    version: 2, revision: 1,
    holds: { "1": { operationId: "op-1", instructionId: "ins-1", state: "pending", target, requestedAt, observedAt: requestedAt, reason: "Pause requested." } },
    run: { operationId: "op-1", instructionId: "ins-1", requestedAt, held: ["1"], finishing: [] },
  };
  expect(h.engine.preparationStatus(execId, "1")?.active).toBe(false);
  const pView = h.engine.liveView()?.pauseNow;
  expect(pView).toMatchObject({ phase: "pausing", stopped: false, running: [], unconfirmed: { reason: REASON }, cancel: { available: false } });
  const rpView = h.engine.runPauseView();
  expect(rpView?.rows.some(one => one.text.includes("checking whether the session is still running."))).toBe(true);
  expect(rpView?.rows.some(one => one.text.includes("stops after the command it is running."))).toBe(false);
  expect(rpView?.cancel.available).toBe(false);
  expect(rpView?.finishingFirst).toBeUndefined();
  // An unconfirmed finishing phase also suppresses finishingFirst and reports checking.
  h.engine.record.liveControl.run = { operationId: "op-1", instructionId: "ins-1", requestedAt, held: [], finishing: [{ phase: "1", reason: "Codex finishes its phase first." }] };
  const finishingView = h.engine.runPauseView();
  expect(finishingView?.finishingFirst).toBeUndefined();
  expect(finishingView?.rows.some(one => one.text === "Phase 1: checking whether the session is still running.")).toBe(true);
  // Status projection with an unconfirmed/offline takeover hold never falls back to "The new session is starting."
  const heldLiveStatus = statusProjection(work, h.engine, false) as { pause_status?: string | null };
  expect(heldLiveStatus.pause_status).toContain("checking whether the session is still running");
  expect(heldLiveStatus.pause_status).not.toContain("The new session is starting.");
  const cachedView = buildSnapshot(h.engine);
  delete cachedView.liveControl?.pauseNow;
  cacheSnapshot(h.engine, cachedView);
  const heldOfflineStatus = statusProjection(work, undefined, false) as { pause_status?: string | null };
  expect(heldOfflineStatus.pause_status).toBe("Pausing, interrupted: Kiln stopped before the pause finished.");
  expect(heldOfflineStatus.pause_status).not.toContain("The new session is starting.");

  // Confirm again: the same gate command now appears as running in pauseNowView, then drop the hold and test disconnect on App.svelte's preparation notice.
  unreadable = undefined;
  await waitFor(() => h.engine.unconfirmed("1") === undefined);
  expect(h.engine.liveView()?.pauseNow?.running).toEqual([{ tool: "Bash", input: "npm test" }]);
  delete h.engine.record.liveControl;
  editRun("1", run => { if (priorLive) run.live = priorLive; else delete run.live; });
  h.engine["changed"]();
  await page.waitFor(`document.body.textContent.includes("Preparing prerequisites")`);
  expect(await page.evaluate(`document.querySelector(".notices .spin") !== null`)).toBe(true);
  await hosted!.server.close(); hosted!.release(); hosted = undefined;
  await page.waitFor(`document.body.textContent.includes("Prerequisite preparation")`);
  expect(await page.evaluate(`document.querySelector(".notices .spin") !== null`)).toBe(false);

  // Merge and plan_push rows use "merge"/"push" (not "merging"/"pushing") when stopped, waiting, interrupted or unconfirmed.
  h.engine.record.completedAt = new Date().toISOString();
  h.engine.record.pullRequests = [{ repository: "acme-shop", number: 218, base: "develop", url: "https://example.test/218" } as never];
  h.engine.record.afterDelivery = {
    pullRequests: [],
    merge: { operationId: "m-1", requestedAt: new Date().toISOString(), via: "browser", pullRequests: [{ repository: "acme-shop", number: 218 }], pressHeads: [] },
    planPushes: [{ operationId: "p-1", requestedAt: new Date().toISOString(), via: "browser", proposalId: "a".repeat(64), offered: [] }],
  };
  const snap = buildSnapshot(h.engine);
  const merge = snap.activities?.find(row => row.kind === "merge");
  const push = snap.activities?.find(row => row.kind === "plan_push");
  expect(merge?.file).toContain("merge #218 into develop");
  expect(merge?.file).not.toContain("merging ");
  expect(push?.file).toContain("push this PRD’s documents");
  expect(push?.file).not.toContain("pushing ");
}, 60_000);
