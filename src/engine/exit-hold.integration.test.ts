// Kiln Home Status and Navigation, Exit after the current step (AC-EXIT-04, AC-EXIT-05, AC-EXIT-08;
// technical design "Exit after the current step"): a held run finishes the activity it is in and
// starts no new one, reads as not working once it stops at the hold, withholds each control that
// would set it going, and carries on from there when the hold lifts. Real Git, a local bare origin
// and scripted provider sessions gated on a file, so a step is provably in flight. No paid calls.
// The home's side, with real processes, is in src/home/home-exit.integration.test.ts.
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { PRD } from "../test-support/fixture-documents.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { observePlan, retainBaseline } from "./plan-reconciliation.js";
import { writePrdRecord } from "../state/records.js";
import { join } from "node:path";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import { MERGE_AFTER_EXIT } from "./setting-rows.js";
import { heldAcrossRestart } from "../test-support/held-instruction.js";
import { expectEndedByRestart } from "../test-support/launch-failures.js";
import { saidWorking } from "../test-support/working-marks.js";
import { afterDeliveryView, buildSnapshot, type Snapshot } from "./snapshot.js";
import { HomeLink } from "../home/home-link.js";
import { processStartTime } from "../platform/process-start-time.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { runLine } from "../control/run-line.js";
import { auditKey } from "../audit/workflow.js";
import type { Receipt } from "../control/commands.js";
import { MERGE_KEY } from "../state/activity-keys.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import * as preparation from "../test-support/preparation-execution-fixture.js";
import { EXIT_HOLD_HOME_REASON, EXIT_HOLD_SELF_REASON, type ExitNotice, type StopReport } from "./engine.js";

let h: Harness | undefined;
let exits: ExitNotice[] = [];
let reports: StopReport[] = [];
afterEach(async () => { await h?.cleanup(); h = undefined; exits = []; reports = []; });

/** A phase session that waits for `release` before it lands, so the phase is in flight until the test says. */
const gated = (release: string, file: string): ScenarioSession => ({ actions: [{ waitForFile: release }, ...landingSession(file).actions] });
const stopping = (release: string, message: string): ScenarioSession => ({ actions: [{ waitForFile: release }, { result: message }, { exit: 0 }] });

async function running(sessions: (release: string) => ScenarioSession[]): Promise<{ release: () => void }> {
  const claude = new ScriptedClaude(() => new Date());
  claude.queue(...Array.from({ length: 40 }, () => signedIn([usageRow("session", 40)])));
  let release = "";
  h = await createHarness({
    sessions: [],
    engineOptions: { claude, onExit: exit => { exits.push(exit); void h!.engine.stop("sigterm").then(report => reports.push(report)); } },
  });
  release = join(h.sandbox.root, "release");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: sessions(release) }));
  // The local server calls exitIfDone on each change while the run waits on its own exit.
  h.engine.onChange(() => setImmediate(() => h?.engine.exitIfDone()));
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => h!.engine.current?.processRunning === true);
  await waitFor(() => !h!.engine.commands.busy);
  return { release: () => writeFileSync(release, "go") };
}

let commands = 0;
async function control(action: string, inputs: Record<string, unknown> = {}): Promise<Receipt> {
  const command_id = `hold-${++commands}`;
  const answer = h!.engine.commands.submit({ command_id, execution_id: h!.engine.record.executionId!, status_token: h!.engine.controlView().token, action, inputs });
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await h!.engine.commands.settled();
  return h!.engine.commands.lookup(command_id).operation as Receipt;
}
const controlOf = (name: string) => h!.engine.controlView().controls.find(one => one.name === name)!;
const line = () => runLine(h!.engine, buildSnapshot(h!.engine));
const phaseSessions = () => h!.claudeCalls().length;

describe("the home's hold (AC-EXIT-04, AC-EXIT-05)", () => {
  it("lets the current phase finish, starts no next phase, reads not working, and carries on when the hold lifts", async () => {
    const run = await running(release => [gated(release, "src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)]);
    // The home that started this run says it waits to exit; the run's server holds the engine for it.
    const home = { directory: "/work", address: "http://127.0.0.1:4790/home", name: "work", pid: process.pid, process_start_time: (await processStartTime(process.pid))! };
    const homeLink = new HomeLink({ started: { pid: home.pid, processStartTime: home.process_start_time } });
    homeLink.receive({ home, needs_you: 0, working: 1, exit: "waiting" });
    const hosted = await startFixtureController({ engine: h!.engine, folderName: "customer-returns", featureName: "Customer returns", token: h!.engine.record.token, homeLink });
    onTestFinished(async () => { homeLink.dispose(); hosted.release(); await hosted.server.close(); });
    const header = async () => ((await (await fetch(new URL("/api/snapshot", hosted.server.address), { headers: { "X-Kiln-Token": h!.engine.record.token } })).json()) as Snapshot).header!.words;
    expect(await header()).toBe("Running phase 1");
    // The current step still works while held: the line says held, not yet stopped.
    expect(line()).toMatchObject({ working: true, held: true });
    expect(h!.engine.heldForExit).toBe(false);
    run.release();
    await waitFor(() => h!.engine.heldForExit);
    await new Promise(resolve => setTimeout(resolve, 500));
    // Phase 1 landed and phase 2 never started.
    expect(phaseSessions()).toBe(1);
    expect(h!.engine.current?.processRunning ?? false).toBe(false);
    expect(line()).toMatchObject({ working: false, held: true });
    expect(line().doing).toBeUndefined();
    expect(buildSnapshot(h!.engine).exit).toMatchObject({ working: false });
    // The page's header says what holds it (Kiln Follow Your Run UI AC-JOURNEY-04).
    expect(await header()).toBe("Home screen exiting");
    expect(line().words!.label).toBe("Home screen exiting");
    // Nothing works on what phase 1 finished, so its page gives its conversation (Kiln Follow Your Run UI AC-SESSION-03).
    expect(buildSnapshot(h!.engine).sessionTerminals!["1"]).toMatchObject({ kind: "reopens" });
    // Nothing ended: the run is open, and it never exits on its own for the home's hold.
    expect(exits).toEqual([]);
    // Keep Kiln open there: the run carries on from where it held.
    homeLink.receive({ home, needs_you: 0, working: 1, exit: "open" });
    await waitFor(() => h!.engine.record.completedAt !== undefined, 60_000);
    expect(phaseSessions()).toBe(4);
    expect(line().held).toBe(false);
  }, 120_000);

  it("withholds every control that would set the run going at a Needs you stop, and Start, with the home's reason", async () => {
    const run = await running(release => [stopping(release, "Waiting for a decision."), landingSession("src/credit.txt")]);
    h!.engine.holdForHomeExit();
    run.release();
    await waitFor(() => buildSnapshot(h!.engine).feature.state === "needs_you");
    expect(line()).toMatchObject({ working: false, held: true });
    for (const name of ["reply", "carry-on", "start-again", "resume"]) expect(controlOf(name), name).toMatchObject({ available: false, reason: EXIT_HOLD_HOME_REASON });
    // The page reads the same: the snapshot carries the hold's reason, which holds each launch button there.
    expect(buildSnapshot(h!.engine).exit?.holds).toBe(EXIT_HOLD_HOME_REASON);
    // The run's own Exit Kiln stays offered: nothing works, so the one Exit Kiln.
    expect(controlOf("exit")).toMatchObject({ available: true, modes: ["nothing_working"] });
    expect(await h!.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: EXIT_HOLD_HOME_REASON });
    h!.engine.liftExitHold("home");
    expect(controlOf("reply")).not.toMatchObject({ reason: EXIT_HOLD_HOME_REASON });
    expect(phaseSessions()).toBe(1);
  }, 120_000);

  // A phase stopped on Pushed: closed and committed, never pushed. Its check fails until the branch is pushed.
  const unpushed: ScenarioSession = { actions: [{ skill: "enso-method:implement-from-requirements" }, { write: { path: "src/intake.txt", content: "intake\n" } }, { close: true }, { commit: "feat: intake" }, { result: "Done; the push is blocked here." }, { exit: 0 }] };
  const pushByHand = () => git(h!.sandbox, h!.engine.worktreePath, "push", "-q", "-u", "origin", "feature/customer-returns");

  // Check again on the stop page (intent verify) and Verify (intent advance), as the page sends them.
  for (const intent of ["verify", "advance"] as const) {
    it(`a passing check (intent ${intent}) completes the stopped phase and starts nothing while the home waits to exit; lifting starts the next phase`, async () => {
      await running(() => [unpushed, landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)]);
      await waitFor(() => h!.engine.record.phases["1"]?.stop?.kind === "done_check", 30_000);
      h!.engine.holdForHomeExit();
      pushByHand();
      expect(await h!.engine.checkAgain(recoveryRequest(h!.engine, intent))).toMatchObject({ ok: true, outcome: "advanced" });
      await waitFor(() => h!.engine.heldForExit || phaseSessions() > 1, 10_000);
      await new Promise(resolve => setTimeout(resolve, 500));
      // The phase is done, and its passing check started no next phase.
      expect(h!.engine.record.phases["1"]).toMatchObject({ doneAt: expect.any(String) });
      expect(phaseSessions()).toBe(1);
      expect(h!.engine.current?.processRunning ?? false).toBe(false);
      h!.engine.liftExitHold("home");
      await waitFor(() => phaseSessions() >= 2, 30_000);
    }, 120_000);
  }

  it("a saved waiver completes the stopped phase and starts nothing while the home waits to exit; lifting starts the next phase", async () => {
    await running(() => [unpushed, landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)]);
    await waitFor(() => h!.engine.record.phases["1"]?.stop?.kind === "done_check", 30_000);
    h!.engine.holdForHomeExit();
    // Mark complete is offered once a recheck fails.
    expect(await h!.engine.checkAgain(recoveryRequest(h!.engine, "verify"))).toMatchObject({ ok: true, outcome: "still_stopped" });
    const offer = h!.engine.markCompleteOffer();
    if (!offer.offered) throw new Error(`Mark complete not offered: ${JSON.stringify(offer)}`);
    expect(await control("waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" })).toMatchObject({ state: "completed", outcome: "marked_complete" });
    await waitFor(() => h!.engine.heldForExit || phaseSessions() > 1, 10_000);
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(h!.engine.record.phases["1"]).toMatchObject({ doneAt: expect.any(String), waiverId: expect.any(String) });
    expect(phaseSessions()).toBe(1);
    h!.engine.liftExitHold("home");
    await waitFor(() => phaseSessions() >= 2, 30_000);
  }, 120_000);

  it("a broken plan fixed while the home waits to exit starts nothing at Check again; lifting starts the next phase", async () => {
    const run = await running(release => [gated(release, "src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)]);
    h!.engine.holdForHomeExit();
    // The phase session commits the plan with 2b's file gone: phase 1 stops on Phase plan reads.
    const phase2b = join(h!.engine.worktreePath, "docs/prds/customer-returns/phase-2b-store-credit.md");
    const kept = readFileSync(phase2b, "utf8");
    rmSync(phase2b);
    run.release();
    const planBroken = () => h!.engine.record.phases["1"]?.stop?.checks.some(check => check.name === "Phase plan reads" && !check.passed) ?? false;
    await waitFor(planBroken, 30_000);
    expect(phaseSessions()).toBe(1);
    // Fixed by hand, committed and pushed: Check again passes and advances, and starts nothing.
    writeFileSync(phase2b, kept);
    git(h!.sandbox, h!.engine.worktreePath, "add", "-A");
    git(h!.sandbox, h!.engine.worktreePath, "commit", "-qm", "docs: restore phase 2b");
    pushByHand();
    expect(await h!.engine.checkAgain(recoveryRequest(h!.engine, "verify"))).toMatchObject({ ok: true, outcome: "advanced" });
    await waitFor(() => h!.engine.heldForExit || phaseSessions() > 1, 10_000);
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(planBroken()).toBe(false);
    expect(phaseSessions()).toBe(1);
    h!.engine.liftExitHold("home");
    await waitFor(() => phaseSessions() >= 2, 30_000);
  }, 120_000);

  it("withholds Merge with the agent on a finished run", async () => {
    const claude = new ScriptedClaude(() => new Date());
    claude.queue(...Array.from({ length: 40 }, () => signedIn([usageRow("session", 40)])));
    h = await createHarness({ sessions: [landingSession("src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)], engineOptions: { claude } });
    h.useGithubOrigin();
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
    // Pull request #218 is open on GitHub, so Merge with the agent is offered.
    const head = git(h.sandbox, h.engine.worktreePath, "rev-parse", "HEAD").trim();
    h.setPullRequestViews({ "acme/acme-shop#218": recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head }) });
    expect((await h.engine.checkCompletedPlan()).status).toBe("awaiting_merge");
    expect(afterDeliveryView(h.engine).offer).toMatchObject({ available: true });
    h.engine.holdForHomeExit();
    expect(controlOf("merge")).toMatchObject({ available: false, reason: EXIT_HOLD_HOME_REASON });
    expect(afterDeliveryView(h.engine).offer).toMatchObject({ available: false, reason: EXIT_HOLD_HOME_REASON });
    h.engine.liftExitHold("home");
    expect(controlOf("merge").reason).not.toBe(EXIT_HOLD_HOME_REASON);
    expect(buildSnapshot(h.engine).exit?.holds).toBeUndefined();
  }, 120_000);
});

describe("a run's own Exit after the current step (AC-EXIT-08)", () => {
  it("waits for the current phase, then ends the run interrupting nothing, with no next phase started", async () => {
    const run = await running(release => [gated(release, "src/intake.txt"), landingSession("src/credit.txt")]);
    expect(controlOf("exit")).toMatchObject({ available: true, modes: ["after_current_step", "now"] });
    expect(await control("exit", { via: "browser", mode: "after_current_step" })).toMatchObject({ state: "completed", outcome: "exit_waiting" });
    // Waiting: the page says so, only Exit now is left, and the run's own launches are held with its reason.
    expect(buildSnapshot(h!.engine).exit).toMatchObject({ available: true, waiting: true, working: true, modes: ["now"] });
    expect(controlOf("carry-on")).toMatchObject({ available: false, reason: EXIT_HOLD_SELF_REASON });
    expect(exits).toEqual([]);
    run.release();
    await waitFor(() => reports.length > 0, 60_000);
    expect(exits).toEqual([{ at: expect.any(String), via: "browser", command: "kiln run docs/prds/customer-returns", what: "run", name: "Customer returns" }]);
    expect(reports[0]).toEqual({ text: "Kiln exited from the page.", grey: "Run kiln run docs/prds/customer-returns to open it again." });
    expect(phaseSessions()).toBe(1);
  }, 120_000);

  it("ends the run once its step ends at a stop", async () => {
    const run = await running(release => [stopping(release, "Waiting for a decision."), landingSession("src/credit.txt")]);
    expect(await control("exit", { via: "command_line", mode: "after_current_step" })).toMatchObject({ outcome: "exit_waiting" });
    run.release();
    await waitFor(() => reports.length > 0, 60_000);
    expect(exits[0]).toMatchObject({ via: "command_line", what: "run" });
    expect(exits[0]!.interrupted).toBeUndefined();
    expect(phaseSessions()).toBe(1);
  }, 120_000);

  it("Keep Kiln open lifts the wait and the run carries on to its next phase", async () => {
    const run = await running(release => [gated(release, "src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)]);
    expect(await control("exit", { via: "browser", mode: "after_current_step" })).toMatchObject({ outcome: "exit_waiting" });
    // Keep Kiln open answers once, and again with nothing waiting.
    expect(await control("cancel-exit")).toMatchObject({ state: "completed", outcome: "exit_cancelled" });
    expect(buildSnapshot(h!.engine).exit?.waiting).toBeUndefined();
    expect(await control("cancel-exit")).toMatchObject({ state: "completed", outcome: "not_waiting" });
    run.release();
    await waitFor(() => h!.engine.record.completedAt !== undefined, 60_000);
    expect(phaseSessions()).toBe(4);
    expect(exits).toEqual([]);
  }, 120_000);
});

// Each boundary where the run decides to start a new activity holds before its launch checks
// (technical design, "Exit after the current step"): the step the run is in finishes, nothing new
// starts, nothing is recorded as a stop, and lifting the hold carries the run on from there.
const preflightReady: ScenarioSession = { actions: [{ skill: "enso-method:build-preflight" }, { result: "Preflight: ready\n\n3 phases. The build runs to the end without stopping." }, { exit: 0 }] };
const preflightNoReport: ScenarioSession = { actions: [{ result: "I ran out of time before writing the report." }, { exit: 0 }] };
const isPreflightPrompt = (prompt: string) => prompt.startsWith("Run the Enso Method's build preflight");
const prompts = () => h!.claudeCalls().map(call => call.prompt);
/** A phase session that works a little, then is refused by the 5-hour usage limit. */
const refusedSession = (): ScenarioSession => ({ actions: [{ skill: "enso-method:implement-from-requirements" }, { write: { path: "src/partial.txt", content: "half done\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] });
const usageLeft = () => Array.from({ length: 40 }, () => signedIn([usageRow("session", 2)]));
/** Asserts the run stopped at the hold: not working, held, and no stop or wait recorded on any activity. */
function heldAndQuiet(): void {
  expect(h!.engine.heldForExit).toBe(true);
  expect(h!.engine.current?.processRunning ?? false).toBe(false);
  expect(line()).toMatchObject({ working: false, held: true });
  expect(h!.engine.stoppedPhaseKey()).toBeUndefined();
  expect(Object.entries(h!.engine.record.phases).filter(([, facts]) => facts.stop).map(([key]) => key)).toEqual([]);
}

describe("the hold at a usage-limit wait (AC-EXIT-04, AC-EXIT-05)", () => {
  // Catches a hold that treats the wait as a boundary (stopping the resume) or one that lets the next phase start after it.
  it("waits out the limit and resumes its session as the current step, then holds before the next phase", async () => {
    const claude = new ScriptedClaude(() => new Date());
    const initial = signedIn([usageRow("session", 40)]);
    claude.queue(initial, initial, initial);
    h = await createHarness({ sessions: [refusedSession(), landingSession("src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)], engineOptions: { claude } });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    expect(claude.waiting).toBe(true);
    h.engine.holdForHomeExit();
    // The wait is part of the step the run is in: it has not reached a boundary.
    expect(h.engine.heldForExit).toBe(false);
    // The reading shows usage left: Kiln resumes the same session, which lands phase 1.
    claude.queue(...usageLeft());
    await waitFor(() => h!.engine.isPhaseDone("1") && h!.engine.heldForExit, 60_000);
    await h.engine.settled();
    expect(h.engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "limit_resume"]);
    expect(phaseSessions()).toBe(2);
    heldAndQuiet();
    expect(h.engine.isPhaseDone("2b")).toBe(false);
    h.engine.liftExitHold("home");
    await waitFor(() => h!.engine.record.completedAt !== undefined, 60_000);
    expect(phaseSessions()).toBe(5);
    expect(h.engine.heldForExit).toBe(false);
  }, 120_000);
});

describe("the hold at a due build preflight (AC-EXIT-04, AC-EXIT-05)", () => {
  /** A run whose preflight ended with no report, stopped while phase 1 works, and reopened as `kiln run --resume` reopens it. */
  async function reopenedWithPreflightDue(phaseOne: ScenarioSession) {
    // The stop finds phase 1's stand-in inside its file wait, so a short stop wait ends it sooner.
    h = await createHarness({ sessions: [], preflight: true, engineOptions: { stopWaitMs: 500 } });
    const release = join(h.sandbox.root, "phase-one-release");
    const sessions = [{ actions: [{ text: "Starting Phase 1." }, { waitForFile: release }, ...landingSession("src/intake.txt").actions] }, phaseOne, landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)];
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions, preflightSessions: [preflightNoReport, preflightReady] }));
    const read = readPlanAt(h.repository, "docs/prds/customer-returns");
    if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => h!.claudeCalls().length === 2 && h!.engine.current?.processRunning === true && h!.engine.current.phaseKey === "1");
    await h.engine.stop("sigterm");
    writeFileSync(release, "");
    h.reopenFromDisk(); await h.engine.refreshAgents();
  }

  // Catches a hold checked after the preflight's launch, or one that consumes the due mark so the preflight never runs.
  it("holds before a due preflight at Resume, leaving it due, and lifting runs the preflight and then resumes the phase", async () => {
    await reopenedWithPreflightDue(landingSession("src/intake.txt"));
    expect((await h!.engine.decide({ resume: true })).kind).toBe("resume");
    expect(h!.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
    h!.engine.holdForHomeExit();
    await h!.engine.continue();
    await waitFor(() => h!.engine.heldForExit);
    heldAndQuiet();
    // No preflight was allocated or launched, and the mark is still due.
    expect(h!.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
    expect(h!.engine.record.preflight!.activities).toHaveLength(1);
    expect(prompts()).toHaveLength(2);
    h!.engine.liftExitHold("home");
    await waitFor(() => h!.engine.record.completedAt !== undefined, 60_000);
    expect(isPreflightPrompt(prompts()[2]!)).toBe(true);
    expect(h!.engine.record.preflight!.activities[1]).toMatchObject({ trigger: "resume", before: "1", result: { outcome: "ready" } });
    expect(h!.engine.record.preflight!.due).toBeUndefined();
  }, 120_000);

  // Catches a hold at the end of a wait that drops the pending resume, runs the preflight anyway, or consumes its mark.
  it("holds before the preflight due at the end of a usage-limit wait, keeping the pending resume, and lifting runs the preflight then resumes", async () => {
    const claude = new ScriptedClaude(() => new Date());
    claude.queue(...Array.from({ length: 3 }, () => signedIn([usageRow("session", 40)])));
    h = await createHarness({ sessions: [], preflight: true, engineOptions: { claude } });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [refusedSession(), landingSession("src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)], preflightSessions: [preflightNoReport, preflightReady] }));
    const read = readPlanAt(h.repository, "docs/prds/customer-returns");
    if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => h!.engine.waitingPhaseKey() === "1" && claude.waiting, 60_000);
    await h.engine.settled();
    expect(prompts().map(isPreflightPrompt)).toEqual([true, false]);
    // A reading with no usage left keeps the wait; then Ctrl+C, and `kiln run --resume` during the wait:
    // no preflight has settled, so one is due before the waiting session resumes.
    claude.deliver(signedIn([usageRow("session", 100)]));
    await waitFor(() => claude.waiting || !!h!.engine.latestSession("1")!.runs[0]!.limitRefusal!.account);
    if (claude.waiting) claude.deliver(signedIn([usageRow("session", 100)]));
    await h.engine.stop("sigint");
    h.reopenFromDisk();
    expect((await h.engine.decide({ resume: true })).kind).toBe("waiting");
    expect(h.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
    await h.engine.continue();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    h.engine.holdForHomeExit();
    expect(h.engine.heldForExit).toBe(false);
    // The reading shows usage left: the wait ends, and the due preflight is the next activity.
    claude.queue(...usageLeft());
    await waitFor(() => h!.engine.heldForExit, 60_000);
    await h.engine.settled();
    heldAndQuiet();
    expect(h.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
    expect(h.engine.record.preflight!.activities).toHaveLength(1);
    expect(prompts()).toHaveLength(2);
    expect(h.engine.latestSession("1")!.runs).toHaveLength(1);
    // The wait's check passed on to the resume, which the hold keeps pending rather than dropping.
    expect((h.engine as unknown as { requestedResume?: { phaseKey: string; cause: string } }).requestedResume).toEqual({ phaseKey: "1", cause: "limit_resume", atPreflight: true });
    h.engine.liftExitHold("home");
    await waitFor(() => h!.engine.record.completedAt !== undefined, 60_000);
    // The preflight ran first, then the waiting session was resumed, not launched again.
    expect(isPreflightPrompt(prompts()[2]!)).toBe(true);
    expect(h.engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "limit_resume"]);
    expect(h.engine.record.preflight!.activities[1]).toMatchObject({ trigger: "resume", result: { outcome: "ready" } });
  }, 120_000);
});

/**
 * A run reopened with `kiln run --resume` during a usage-limit wait, with a preflight due before the
 * waiting session resumes. With `ownResume` off, only the person's Resume now ends the wait.
 */
async function waitingWithPreflightDue(ownResume = false): Promise<ScriptedClaude> {
  const claude = new ScriptedClaude(() => new Date());
  claude.queue(...Array.from({ length: 3 }, () => signedIn([usageRow("session", 40)])));
  h = await createHarness({ sessions: [], preflight: true, engineOptions: { claude, onExit: exit => { exits.push(exit); void h!.engine.stop("sigterm").then(report => reports.push(report)); } } });
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [refusedSession(), landingSession("src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)], preflightSessions: [preflightNoReport, preflightReady] }));
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => h!.engine.waitingPhaseKey() === "1" && claude.waiting, 60_000);
  await h.engine.settled();
  claude.deliver(signedIn([usageRow("session", 100)]));
  await waitFor(() => claude.waiting || !!h!.engine.latestSession("1")!.runs[0]!.limitRefusal!.account);
  if (claude.waiting) claude.deliver(signedIn([usageRow("session", 100)]));
  await h.engine.stop("sigint");
  h.reopenFromDisk();
  expect((await h.engine.decide({ resume: true })).kind).toBe("waiting");
  expect(h.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
  if (!ownResume) h.engine.record.settings.resumeAfterUsageLimit = false;
  await h.engine.continue();
  expect(h.engine.waitingPhaseKey()).toBe("1");
  return claude;
}
/**
 * Resume now during the wait, pressed as the page and `kiln resume` press it, through the command
 * journal: the wait's reading still shows the limit used up, and Resume now goes ahead anyway.
 */
async function resumeNow(claude: ScriptedClaude): Promise<Receipt> {
  expect(controlOf("resume").available).toBe(true);
  await waitFor(() => claude.waiting, 60_000);
  claude.deliver(signedIn([usageRow("session", 100)]));
  const pressed = control("resume");
  claude.queue(...usageLeft());
  return pressed;
}
/** The home's stop request (`POST /api/control/v1/stop` calls this), then the run's end as `kiln run` ends it. */
async function stoppedByHome(): Promise<void> {
  h!.engine.stopForHome({ at: new Date().toISOString(), via: "browser", command: "kiln", what: "home", name: "returns" });
  await waitFor(() => exits.length === 1 && reports.length === 1, 30_000);
  expect(exits[0]).toMatchObject({ what: "home" });
}

describe("the hold at a preflight due when the person's Resume now ends a wait (AC-EXIT-04, AC-EXIT-08)", () => {
  // Catches a Resume now that, under the home's exit hold, resumes the waiting session past the due preflight.
  it("while the home screen waits to exit, keeps the pending resume and holds before the preflight, and lifting runs the preflight then resumes", async () => {
    const claude = await waitingWithPreflightDue();
    h!.engine.holdForHomeExit();
    // The command settles at the hold: nothing resumed, and the run is free to take the home's stop.
    expect(await resumeNow(claude)).toMatchObject({ state: "completed", outcome: "held_for_exit", effects: { session: "not_started" } });
    await waitFor(() => h!.engine.heldForExit, 60_000);
    await h!.engine.settled();
    heldAndQuiet();
    expect(h!.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
    expect(h!.engine.record.preflight!.activities).toHaveLength(1);
    expect(prompts()).toHaveLength(2);
    expect(h!.engine.latestSession("1")!.runs).toHaveLength(1);
    expect((h!.engine as unknown as { requestedResume?: { phaseKey: string; cause: string } }).requestedResume).toEqual({ phaseKey: "1", cause: "person_resume", atPreflight: true });
    h!.engine.liftExitHold("home");
    await waitFor(() => h!.engine.record.completedAt !== undefined, 60_000);
    expect(isPreflightPrompt(prompts()[2]!)).toBe(true);
    expect(h!.engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "person_resume"]);
    expect(h!.engine.record.preflight!.activities[1]).toMatchObject({ trigger: "resume", result: { outcome: "ready" } });
  }, 120_000);

  // Catches a Resume now that, under a kiln run run's own Exit after the current step, resumes the waiting session past the due preflight.
  it("while a run started with kiln run waits on its own exit, ends at the preflight without resuming the session, leaving the preflight due", async () => {
    const claude = await waitingWithPreflightDue();
    h!.engine.onChange(() => setImmediate(() => h?.engine.exitIfDone()));
    expect(await control("exit", { via: "browser", mode: "after_current_step" })).toMatchObject({ outcome: "exit_waiting" });
    await resumeNow(claude);
    await waitFor(() => exits.length === 1, 60_000);
    await waitFor(() => reports.length === 1, 60_000);
    expect(h!.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
    expect(h!.engine.record.preflight!.activities).toHaveLength(1);
    expect(prompts()).toHaveLength(2);
    expect(h!.engine.latestSession("1")!.runs).toHaveLength(1);
  }, 120_000);
});

/**
 * The next `kiln run --resume`: no command is left unsettled, so it opens on its saved wait with the
 * preflight still due; once a reading shows usage left, the preflight runs, then the waiting session
 * resumes and finishes its phase.
 */
async function nextRunRunsPreflightThenResumes(): Promise<void> {
  h!.reopenFromDisk();
  expect(h!.engine.commands.blocked).toBe(false);
  expect((await h!.engine.decide({ resume: true })).kind).toBe("waiting");
  expect(h!.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
  expect(h!.engine.record.preflight!.activities).toHaveLength(1);
  expect(h!.engine.latestSession("1")!.runs).toHaveLength(1);
  await h!.engine.continue();
  await waitFor(() => h!.engine.isPhaseDone("1"), 60_000);
  expect(isPreflightPrompt(prompts()[2]!)).toBe(true);
  expect(h!.engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "limit_resume"]);
  expect(h!.engine.record.preflight!.activities[1]).toMatchObject({ trigger: "resume", result: { outcome: "ready" } });
  expect(h!.engine.record.preflight!.due).toBeUndefined();
}

describe("stopping a run held before a preflight due at the end of a wait (AC-EXIT-04)", () => {
  // Catches Kiln's own resume command left in progress at the hold: the home's stop request waits on it for ever, and a run stopped there reopens at Needs you.
  it("held by Kiln's own resume, stops when the home screen asks, and the next run runs the preflight and then resumes the waiting session", async () => {
    const claude = await waitingWithPreflightDue(true);
    h!.engine.holdForHomeExit();
    claude.queue(...usageLeft());
    await waitFor(() => h!.engine.heldForExit, 60_000);
    await h!.engine.settled();
    heldAndQuiet();
    // Kiln's own resume command is over: it resumed nothing.
    await h!.engine.commands.settled();
    expect(h!.engine.commands.busy).toBe(false);
    expect(h!.engine.record.controlApplied).toMatchObject({ outcome: "held_for_exit" });
    await stoppedByHome();
    await nextRunRunsPreflightThenResumes();
  }, 120_000);

  // Catches the same parking for the person's Resume now, which the page and `kiln resume` send as a command.
  it("held by the person's Resume now, stops when the home screen asks, and the next run runs the preflight and then resumes the waiting session", async () => {
    // Resume after a usage limit stays on, so the next run opens on the wait, not a stop. The reading
    // before the press shows the limit used up, so it is Resume now that ends the wait.
    const claude = await waitingWithPreflightDue(true);
    h!.engine.holdForHomeExit();
    expect(await resumeNow(claude)).toMatchObject({ state: "completed", outcome: "held_for_exit", effects: { session: "not_started" } });
    heldAndQuiet();
    expect((h!.engine as unknown as { requestedResume?: { cause: string } }).requestedResume).toMatchObject({ cause: "person_resume", atPreflight: true });
    await stoppedByHome();
    await nextRunRunsPreflightThenResumes();
  }, 120_000);
});

describe("a run's own Exit after the current step through a usage-limit wait (AC-EXIT-08)", () => {
  // Catches a run's own exit that treats the wait as the end of its step (exiting before the limit is
  // waited out), or one that lets the next phase start once the resumed session lands.
  it("waits the limit out without exiting, resumes and finishes the phase, then ends the run interrupting nothing, with no next phase", async () => {
    const claude = new ScriptedClaude(() => new Date());
    const initial = signedIn([usageRow("session", 40)]);
    claude.queue(initial, initial, initial);
    h = await createHarness({ sessions: [refusedSession(), landingSession("src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)], engineOptions: { claude, onExit: exit => { exits.push(exit); void h!.engine.stop("sigterm").then(report => reports.push(report)); } } });
    h.engine.onChange(() => setImmediate(() => h?.engine.exitIfDone()));
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    await waitFor(() => claude.waiting, 60_000);
    expect(await control("exit", { via: "browser", mode: "after_current_step" })).toMatchObject({ state: "completed", outcome: "exit_waiting" });
    // A reading still at the limit keeps the wait, and the wait is part of the step: the run does not exit.
    claude.deliver(signedIn([usageRow("session", 100)]));
    await waitFor(() => !claude.waiting, 10_000);
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(exits).toEqual([]);
    expect(h.engine.waitingPhaseKey()).toBe("1");
    expect(h.engine.latestSession("1")!.runs).toHaveLength(1);
    // The reading the reset timer asks for shows usage left: Kiln resumes the same session, which lands phase 1, and the run exits there.
    claude.queue(...usageLeft());
    (h.engine as unknown as { askReading(): void }).askReading();
    await waitFor(() => reports.length > 0, 60_000);
    expect(exits).toEqual([{ at: expect.any(String), via: "browser", command: "kiln run docs/prds/customer-returns", what: "run", name: "Customer returns" }]);
    expect(h.engine.isPhaseDone("1")).toBe(true);
    expect(h.engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "limit_resume"]);
    expect(phaseSessions()).toBe(2);
    expect(h.engine.isPhaseDone("2b")).toBe(false);
  }, 120_000);

  // Catches Kiln's own resume running the due preflight, or resuming the waiting session past it, under a run's own exit.
  it("ends at the preflight Kiln's own resume brings due, leaving it due, and the next run runs the preflight and then resumes the waiting session", async () => {
    const claude = await waitingWithPreflightDue(true);
    h!.engine.onChange(() => setImmediate(() => h?.engine.exitIfDone()));
    expect(await control("exit", { via: "browser", mode: "after_current_step" })).toMatchObject({ outcome: "exit_waiting" });
    expect(exits).toEqual([]);
    claude.queue(...usageLeft());
    await waitFor(() => exits.length === 1 && reports.length === 1, 60_000);
    expect(exits[0]).toMatchObject({ via: "browser", what: "run" });
    expect(exits[0]!.interrupted).toBeUndefined();
    expect(h!.engine.record.preflight!.due).toMatchObject({ trigger: "resume" });
    expect(h!.engine.record.preflight!.activities).toHaveLength(1);
    expect(prompts()).toHaveLength(2);
    expect(h!.engine.latestSession("1")!.runs).toHaveLength(1);
    await nextRunRunsPreflightThenResumes();
  }, 120_000);
});

describe("the hold before the next requirements stage (AC-EXIT-04, AC-EXIT-05)", () => {
  const directory = "docs/prds/count-boxes";
  const report = (skill: string, next: string) => ({
    result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill, title: skill }], finished: true, next: { kind: "requirements", skill: next, title: next, reaches: ["design_ready"] }, milestones: [], prdDirectory: directory }) + "\n```",
  });

  // Catches a hold that lets the next stage (or its plan read) start once the stage in flight ends.
  it("lets the stage in flight finish, starts no next stage, and lifting starts it", async () => {
    // The next stage's stand-in waits on a file that never comes, so a short stop wait ends it at cleanup.
    h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", sessions: [], engineOptions: { stopWaitMs: 500 } });
    const release = join(h.sandbox.root, "release");
    const nextStarted = join(h.sandbox.root, "next-started");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
      { actions: [{ waitForFile: release }, { write: { path: `${directory}/count-boxes-prd.md`, content: PRD } }, { commit: "docs: draft the PRD" }, report("draft", "refine"), { exit: 0 }] },
      { actions: [{ touch: nextStarted }, { waitForFile: join(h.sandbox.root, "never") }] },
    ] }));
    expect(await h.engine.start()).toMatchObject({ ok: true });
    await waitFor(() => h!.engine.current?.processRunning === true);
    const first = h.engine.current!.phaseKey;
    expect(first).toMatch(/^req-/);
    h.engine.holdForHomeExit();
    expect(line()).toMatchObject({ working: true, held: true });
    writeFileSync(release, "go");
    await waitFor(() => h!.engine.heldForExit, 60_000);
    await h.engine.settled();
    // The stage finished and counts Done; no next stage was launched, nor a plan read for one.
    expect(h.engine.record.phases[first]?.doneAt).toBeDefined();
    expect(phaseSessions()).toBe(1);
    expect(h.engine.record.requirements!.stages).toHaveLength(1);
    heldAndQuiet(); expect(saidWorking(h)).toEqual([]);
    expect(h.engine.reviewStop).toBeUndefined();
    h.engine.liftExitHold("home");
    await waitFor(() => phaseSessions() === 2 && h!.engine.current?.processRunning === true, 60_000);
    expect(h.engine.record.requirements!.stages).toHaveLength(2);
    // Kill during the stage itself, after the agent has received its prompt.
    await waitFor(() => existsSync(nextStarted));
    const second = h.engine.current!.phaseKey;
    expect(second).not.toBe(first);
    expect(h.engine.heldForExit).toBe(false);
    // Killed there, the next Kiln saves the stage's end and shows it as cut off, whatever its record says (Kiln Run It Again AC-LIVE-02).
    await expectEndedByRestart(h, second);
    await heldAcrossRestart(h);
  }, 120_000);
});

describe("the hold before an audit (AC-EXIT-04, AC-EXIT-05)", () => {
  const proofFiles = {
    "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
    "technical-design.md": "# Design\nExport value from value.mjs.\n",
    "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  };
  // Catches an audit shown as auditing, its time running, while the hold keeps its session from starting (Kiln Run It Again AC-LIVE-01).
  it("holds an audit whose session hasn't started, showing nothing at work, and lifting starts it", async () => {
    h = await createHarness({ folder: "proof", files: proofFiles, sessions: [], auditCycles: true });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [{ actions: [{ result: "Which criteria?" }, { exit: 0 }] }] }));
    const off = h.engine.onChange(() => { if (h!.engine.record.completionAudits?.activities.length && !h!.engine.exitHoldBy) h!.engine.holdForHomeExit(); });
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await waitFor(() => h!.engine.heldForExit);
    off(); await h.engine.settled();
    const key = auditKey(h.engine.record.completionAudits!.activities[0]!);
    expect(h.engine.latestSession(key)).toBeUndefined();
    heldAndQuiet(); expect(saidWorking(h)).toEqual([]);
    expect((buildSnapshot(h.engine).activities ?? []).find(row => row.id === key)).toMatchObject({ state: "next" });
    h.engine.liftExitHold("home");
    await waitFor(() => h!.engine.record.phases[key]?.stop !== undefined, 60_000);
    expect(h.engine.latestSession(key)!.runs).toHaveLength(1);
  }, 60_000);
});

describe("the hold before an after-delivery launch (AC-EXIT-04, AC-EXIT-05)", () => {
  // Merge with the agent is withheld under the hold, so this boundary matters when the hold arrives
  // after Kiln accepted the press and before the session launches: the home said waiting in between.
  // Catches a merge session launched, or a folder check or stop recorded, under a hold that came first.
  it("holds a merge accepted just before the hold, launching no merge session, and lifting launches it", async () => {
    const claude = new ScriptedClaude(() => new Date());
    claude.queue(...Array.from({ length: 40 }, () => signedIn([usageRow("session", 40)])));
    h = await createHarness({ sessions: [landingSession("src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218), { actions: [{ result: "Waiting for a required review on #218." }, { exit: 0 }] }], engineOptions: { claude } });
    h.useGithubOrigin();
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    const head = git(h.sandbox, h.engine.worktreePath, "rev-parse", "HEAD").trim();
    h.setPullRequestViews({ "acme/acme-shop#218": recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head }) });
    expect((await h.engine.checkCompletedPlan()).status).toBe("awaiting_merge");
    // The home's waiting reaches the run the moment the accepted merge is recorded, before the loop launches it.
    const off = h.engine.onChange(() => { if (h!.engine.record.afterDelivery?.merge && !h!.engine.exitHoldBy) h!.engine.holdForHomeExit(); });
    expect(await control("merge", { via: "browser" })).toMatchObject({ state: "completed", outcome: "merge_started" });
    off();
    await waitFor(() => h!.engine.heldForExit);
    await h.engine.settled();
    const mergeCalls = () => h!.claudeCalls().filter(call => call.prompt.includes("You are merging the finished work"));
    expect(mergeCalls()).toHaveLength(0);
    expect(h.engine.latestSession(MERGE_KEY)).toBeUndefined();
    expect(h.engine.record.phases[MERGE_KEY]?.stop).toBeUndefined();
    heldAndQuiet();
    expect(buildSnapshot(h.engine).afterDelivery!.merge).toMatchObject({ state: "interrupted" }); expect(saidWorking(h)).toEqual([]);
    // The page reads the merge as held, not running (Kiln Follow Your Run UI AC-MERGE-01).
    expect(buildSnapshot(h.engine).work!.find(card => card.key === MERGE_KEY)).toMatchObject({ state: "next", next: "exiting" });
    // So does its row on the Settings tab (AC-SETTINGS-01).
    expect(h.engine.settingsTab.rows().find(row => row.key === "pull_request")).toMatchObject({ canChange: false, reason: MERGE_AFTER_EXIT });
    h.engine.liftExitHold("home");
    await waitFor(() => mergeCalls().length === 1, 60_000);
    await h.engine.settled();
    expect(h.engine.latestSession(MERGE_KEY)!.runs).toHaveLength(1);
    expect(h.engine.heldForExit).toBe(false);
  }, 120_000);

  // Kiln's own push of the plan after Continue is a new activity too: Continue is withheld under the
  // hold, so again the hold arrives between the accepted press and the push session's launch.
  // Catches a push session launched, or origin changed, under the hold.
  it("holds the plan push Continue opened just before the hold, pushing nothing, and lifting pushes and starts the build", async () => {
    const directory = "docs/prds/comet-library";
    const claude = new ScriptedClaude(() => new Date());
    claude.queue(...Array.from({ length: 40 }, () => signedIn([usageRow("session", 40)])));
    h = await createHarness({ folder: "comet-library", auditCycles: true, engineOptions: { claude }, sessions: [
      { actions: [{ bash: "git push -q origin develop" }, { result: "Pushed to develop." }, { exit: 0 }] },
      { actions: [{ result: "Started phase 9." }, { exit: 0 }] },
    ], files: { "comet-prd.md": "# PRD: Comet\n\n## Acceptance Criteria\n\n- [ ] **AC-COMET-01** Find books.\n", "comet-technical-design.md": "# Design\nCatalog.\n", "phase-1-catalog.md": "# Phase 1: Catalog\n\n**Closed:** 2026-10-01\n\n## Acceptance criteria covered\nAC-COMET-01\n" } });
    h.useGithubOrigin();
    // A finished, merged run of phase 1, as plan-push.integration.test.ts builds it.
    const source = observePlan(h.repository, directory); const revision = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
    const record = h.engine.record;
    record.repositories = [{ name: "acme-shop", kind: "prd", mainCheckoutPath: h.repository, github: "acme/acme-shop", baseBranch: "develop", worktreePath: join(h.sandbox.root, "old-workspace"), baseCommit: revision, setupCompletedAt: "2026-10-01T10:00:00Z" }];
    record.setupCompletedAt = "2026-10-01T10:00:00Z"; record.startedAt = "2026-10-01T10:00:00Z"; record.completedAt = "2026-10-01T12:00:00Z";
    record.plan = recordedPlan(source.plan);
    record.phases["1"] = { doneAt: "2026-10-01T11:00:00Z", sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
    record.phases.pr = { doneAt: "2026-10-01T12:00:00Z", sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
    record.planReconciliation = { baselineId: retainBaseline(h.stateDirectory, { formatVersion: 1, normalizerVersion: 1, prdDirectory: directory, active: source, sources: [], completions: { "1": { kind: "external", revision } } }).id };
    record.pullRequests = [{ repository: "acme-shop", number: 12, title: "Comet catalog delivered", url: "https://github.com/acme/acme-shop/pull/12", head: "feature/comet-library", base: "develop", commits: 2, additions: 20, deletions: 0 }];
    h.setPullRequestViews({ "acme/acme-shop#12": recordedPullRequest("merged", { number: 12, base: "develop", url: "https://github.com/acme/acme-shop/pull/12", mergeCommit: revision }) });
    writePrdRecord(h.stateDirectory, record);
    // The main checkout commits phase 9 to develop without pushing it, so Continue pushes the plan first.
    writeFileSync(join(h.repository, directory, "phase-9-lending.md"), "# Phase 9: Lending\n\n## Acceptance criteria covered\nAC-COMET-01\n\n## Phase dependencies\n1.\n");
    git(h.sandbox, h.repository, "add", join(directory, "phase-9-lending.md")); git(h.sandbox, h.repository, "commit", "-qm", "docs(comet): add lending");
    const remoteHead = () => git(h!.sandbox, h!.origin, "rev-parse", "refs/heads/develop").trim();
    const before = remoteHead();
    const check = await h.engine.checkCompletedPlan();
    expect(check).toMatchObject({ status: "available", result: { source: { kind: "main_checkout" } } });
    const finishedExecution = h.engine.record.executionId!;
    const off = h.engine.onChange(() => { if (h!.engine.record.afterDelivery?.planPushes?.length && !h!.engine.exitHoldBy) h!.engine.holdForHomeExit(); });
    const answer = await h.engine.continuationCommand("accept", { proposalId: check.result!.proposal!.id, executionId: finishedExecution, commandId: "continue-1", statusToken: h.engine.controlView().token });
    off();
    expect(answer).toMatchObject({ ok: true, status: 202 });
    const key = (answer as { planPush: string }).planPush;
    await waitFor(() => h!.engine.heldForExit);
    await h.engine.settled();
    const pushCalls = () => h!.claudeCalls().filter(call => call.prompt.includes("You are pushing the plan of"));
    expect(pushCalls()).toHaveLength(0);
    expect(h.engine.latestSession(key)).toBeUndefined();
    expect(h.engine.record.phases[key]?.stop).toBeUndefined();
    expect(remoteHead()).toBe(before);
    expect(h.engine.record.executionId).toBe(finishedExecution);
    heldAndQuiet();
    expect(buildSnapshot(h.engine).afterDelivery!.planPush).toMatchObject({ state: "interrupted" }); expect(saidWorking(h)).toEqual([]);
    h.engine.liftExitHold("home");
    await waitFor(() => h!.engine.record.executionId !== finishedExecution && h!.claudeCalls().some(call => call.prompt.includes("phase-9-lending.md") && !call.prompt.includes("You are pushing the plan of")), 60_000);
    await h.engine.settled();
    expect(pushCalls()).toHaveLength(1);
    expect(remoteHead()).not.toBe(before);
  }, 120_000);
});

describe("the hold at a prepared phase's admission (AC-EXIT-04, AC-EXIT-05)", () => {
  afterEach(async () => { await preparation.cleanUpPreparation(); h = undefined; });

  // Catches a hold that lets verification admit the prepared phase's implementation once its preparation turn ends.
  preparation.nativeIt("lets the preparation turn finish, admits no implementation, and lifting verifies and implements in the same conversation", async () => {
    const f = await preparation.fixture();
    h = preparation.h;
    await f.accept();
    const sessionId = h.engine.latestSession("9")!.sessionId;
    git(h.sandbox, h.engine.worktreePath, "merge", "--no-edit", f.sha);
    const state = h.engine.record.preparation!;
    expect(await h.engine.submitPreparation({ executionId: h.engine.record.executionId, phaseId: "9", bindingId: state.bindings[0]!.id, references: [{ kind: "git_revision", repository: "comet-library", commit: f.sha }] })).toMatchObject({ ok: true, disposition: "submitted" });
    h.engine.holdForHomeExit();
    expect(line()).toMatchObject({ working: true, held: true });
    writeFileSync(f.release, "release");
    await waitFor(() => h!.engine.heldForExit, 60_000);
    await h.engine.settled();
    // The preparation turn ended and was verified; implementation was not admitted.
    expect(h.engine.latestSession("9")!.runs).toHaveLength(1);
    expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.record.preparation).toMatchObject({ stage: "verification" });
    expect(h.engine.record.preparation!.reason).toBeUndefined();
    expect(h.engine.record.phases["9"]?.doneAt).toBeUndefined();
    heldAndQuiet();
    h.engine.liftExitHold("home");
    await waitFor(() => h!.engine.record.phases["9"]?.doneAt !== undefined, 60_000);
    await h.engine.settled();
    expect(h.engine.record.preparation).toMatchObject({ stage: "implementation" });
    expect(h.engine.latestSession("9")!.sessionId).toBe(sessionId);
    expect(h.engine.latestSession("9")!.runs).toHaveLength(2);
    expect(h.claudeCalls()[1]!.prompt).toContain("Kiln verified Git integration");
  }, 120_000);
});
