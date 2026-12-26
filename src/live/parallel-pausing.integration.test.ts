// Pausing in a parallel run (Kiln Parallel Phases AC-STOP-02, AC-STOP-03): the run's Pause now over
// every running phase, one with no live control finishing and merging back first, its Cancel, a
// hand-back ending it while the other phases stay paused, the refusals while it stands, and a
// phase's own Pause now holding up only the phases that wait for it. Real engine, journal, gates,
// checkpoint hook and HTTP routes, with the scripted Claude stand-in running Kiln's hooks.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { buildSnapshot } from "../engine/snapshot.js";
import { whereItStands } from "../underway-output.js";
import type { Engine } from "../engine/engine.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { writeSettings } from "../test-support/model-choices.js";
import { drivenRun, homeItem, LAND, parallelSession, planOf } from "../test-support/parallel-run.js";
import { runLine } from "../control/run-line.js";
import { statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import type { CheckResult } from "../state/records.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import type { Receipt } from "../control/commands.js";
import { holdOn } from "./holds.js";
import { readGate, recordStop, withGate } from "./gate.js";
import { OTHERS_CARRY_ON } from "./pause-now.js";
import { lines, panelOf } from "../test-support/folder-setup-fixture.js";
import { git } from "../test-support/git-repositories.js";
import { auditKey } from "../audit/workflow.js";

const darwin = it.skipIf(process.platform !== "darwin");
let h: Harness | undefined; let release: (() => void) | undefined; let hosted: Awaited<ReturnType<typeof startFixtureController>> | undefined; let origin = "";
afterEach(async () => { release?.(); release = undefined; hosted?.release(); await hosted?.server.close(); hosted = undefined; await h?.cleanup(); h = undefined; });

/** Several phases share the machine with the suite's other runs, so each wait is given a minute. */
const waitFor = (condition: () => boolean | Promise<boolean>) => poll(condition, 60_000);
/** A phase's session that runs `npm test` until its gate opens, then finishes, commits and lands. */
const working = (gate: string, id: string): ScenarioSession => ({ actions: [{ skill: "enso-method:implement-from-requirements" }, { runUntil: { command: `npm test -- src/${id}`, file: gate } }, { write: { path: `src/${id}.txt`, content: `${id}\n` } }, { close: true }, { commit: `feat: ${id}` }, LAND, { result: "The phase is finished." }, { exit: 0 }] });
/** A phase's session that waits at its gate between commands, taking `messages` live messages once it opens, then finishes, commits and lands. */
const listening = (gate: string, id: string, messages = 0): ScenarioSession => ({ actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Working on the phase." }, { touch: `${gate}.here` }, { waitForFile: gate }, ...(messages ? [{ liveMessages: messages }] : []), { write: { path: `src/${id}.txt`, content: `${id}\n` } }, { close: true }, { commit: `feat: ${id}` }, LAND, { result: "The phase is finished." }, { exit: 0 }] });
/** A resumed session that finishes the phase. */
const finishing = (id: string): ScenarioSession => ({ actions: [{ write: { path: `src/${id}.txt`, content: `${id}\n` } }, { close: true }, { commit: `feat: ${id}` }, LAND, { result: "Finished after the pause." }, { exit: 0 }] });

/**
 * A parallel run whose phases run `npm test` until their gates open, with live control on every
 * phase.
 */
async function pausable(dependencies: string[], options: { atMost?: 2 | 3; stopWaitMs?: number; engineOptions?: Record<string, unknown>; files?: Record<string, string>; auditCycles?: boolean } = {}) {
  const made = await drivenRun(dependencies, { ...(options.atMost ? { atMost: options.atMost } : {}), ...(options.files ? { files: options.files } : {}), ...(options.auditCycles ? { auditCycles: true } : {}), engineOptions: { ...(options.stopWaitMs ? { stopWaitMs: options.stopWaitMs } : {}), ...options.engineOptions } });
  h = made.h;
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  return made;
}
async function host(engine: Engine) {
  hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Returns", token: engine.record.token });
  origin = `http://127.0.0.1:${hosted.port}`;
}
async function post(path: string, body: unknown, phase?: string) {
  const response = await fetch(`${origin}/api/${path}`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": h!.engine.record.token, "Content-Type": "application/json", ...(phase ? { "X-Kiln-Phase": phase } : {}) }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}
// Live control opens before the first command. A listening session stays between
// commands, while a working session must have its Bash command in flight at Pause.
function pausableRun(engine: Engine, id: string) {
  const live = engine.latestSession(id)?.runs.at(-1)?.live;
  return live && !engine.commands.busy && engine.forPhase(id, () => engine.liveView()?.available === true) ? live : undefined;
}
function running(engine: Engine, id: string): boolean {
  const phase = engine.record.phases[id];
  if (phase?.stop || phase?.wait || phase?.doneAt) throw new Error(`Phase ${id} stopped before its command: ${JSON.stringify(phase)}`);
  const live = pausableRun(engine, id);
  return !!live && Object.values(readGate(live.gateDirectory).operations).some(op => op.name === "Bash" && !op.settled);
}
let commands = 0;
async function submit(engine: Engine, action: string, phase?: string, inputs: Record<string, unknown> = {}): Promise<Pick<Receipt, "state" | "outcome" | "reason">> {
  const id = `pausing-${++commands}`;
  engine.commands.submit({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView(phase).token, action, inputs, ...(phase ? { phase } : {}) }, "caller", true);
  const receipt = () => engine.commands.all().find(one => one.command_id === id)!;
  await waitFor(() => !["accepted", "in_progress"].includes(receipt().state));
  return receipt();
}
const control = (engine: Engine, name: string) => engine.controlView().controls.find(one => one.name === name);
const rowsOf = (engine: Engine) => buildSnapshot(engine).pause.run?.rows.map(row => [row.activityKey, row.kind]);
async function settle(engine: Engine) { await engine.reconcileTakeover(); }
/** Each phase in progress as `kiln status` reports it: its state as the header reads it, and its pause status. */
const pauseReport = (engine: Engine) => Object.fromEntries((statusProjection(readWork(stateRoot(h!.env), h!.stateDirectory), engine).phases_in_progress as { phase_id: string; header_state: string; pause_status: string | null }[]).map(one => [one.phase_id, [one.header_state, one.pause_status]]));
/** The pause status of a phase whose session is running a command: today's pausing row, naming the command. */
const finishingCommand = () => expect.stringMatching(/^Pausing — finishing the command it is running\. \S/) as string;

darwin("the run's Pause now pauses both running phases, refuses Start and continue while it stands, and a Resume of one ends it while the other stays paused (AC-STOP-02, AC-STOP-03)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "None"], { atMost: 2 });
  const { engine } = h;
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")], 3: [finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => running(engine, "1") && running(engine, "2"));

  // Before the press: the run's Pause card offers Now over both phases, and After reads Pause after these phases.
  const before = buildSnapshot(engine).pause;
  expect(before, JSON.stringify(before)).toMatchObject({ words: { scope: "run", after: { label: "Pause after these phases" } }, runOffer: { available: true } });
  expect(before.runOffer!.targets.map(one => one.activityKey).sort()).toEqual(["1", "2"]);

  // A press over fewer phases than are running is refused, and holds nothing.
  const stale = await post("live/pause-run", { instructionId: "run-stale", targets: before.runOffer!.targets.slice(0, 1) });
  expect(stale.body).toMatchObject({ ok: false, code: "stale_target" });
  expect(engine.record.liveControl).toBeUndefined();
  const pressed = await post("live/pause-run", { instructionId: "run-1", targets: before.runOffer!.targets });
  expect(pressed.status, JSON.stringify(pressed.body)).toBe(202);
  expect(pressed.body).toMatchObject({ ok: true, outcome: "run_pause_requested" });
  // One instruction wrote a hold on each running phase, carrying its id, and the run pause listing them.
  expect(engine.record.liveControl?.run).toMatchObject({ instructionId: "run-1", held: ["1", "2"], finishing: [] });
  expect([holdOn(engine.record, "1")?.instructionId, holdOn(engine.record, "2")?.instructionId]).toEqual(["run-1", "run-1"]);
  // A same-id retry keeps its first answer.
  const retried = await post("live/pause-run", { instructionId: "run-1", targets: before.runOffer!.targets });
  expect((retried.body.receipt as Receipt).id).toBe((pressed.body.receipt as Receipt).id);

  const pausing = buildSnapshot(engine).pause;
  expect(pausing.runOffer).toBeUndefined();
  expect(pausing.run).toMatchObject({ phase: "pausing", cancel: { available: true } });
  expect(rowsOf(engine)).toEqual([["1", "pausing"], ["2", "pausing"]]);
  // Status reports each phase the run's pause is waiting on with its own pausing status, as today's report for one (AC-CLI-01).
  expect(pauseReport(engine)).toEqual({ 1: ["pausing", finishingCommand()], 2: ["pausing", finishingCommand()] });
  // The header, each card and the terminal say the run is pausing (Kiln Parallel Phases AC-PAGE-03).
  expect(buildSnapshot(engine).parallelHeader?.state).toMatchObject({ kind: "pausing", phases: ["1", "2"] });
  expect(buildSnapshot(engine).inProgress!.map(one => one.headerState)).toEqual(["pausing", "pausing"]);
  expect(whereItStands(engine)).toMatch(/^pausing phases 1 and 2\b/);
  // The home screen's line says the same (AC-PAGE-03).
  expect(runLine(engine, buildSnapshot(engine)).doing).toMatchObject({ text: "Pausing phases 1 and 2 · up to 2 at once · nothing else can start yet" });
  // While the run pause stands: Pause after, Start and kiln continue are refused, with the run's words.
  await waitFor(() => !engine.commands.busy);
  expect(control(engine, "request-pause")).toMatchObject({ available: false, reason: "The run is pausing or paused." });
  expect(control(engine, "continue")).toMatchObject({ available: false, reason: "The run is paused. Resume a paused phase or Cancel the pause to carry on." });
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: "The run is paused. Resume a paused phase or Cancel the pause to carry on." });

  // Both agents have stopped at their gates, but neither process has exited.
  for (const key of ["1", "2"]) {
    const directory = engine.latestSession(key)!.runs.at(-1)!.live!.gateDirectory;
    await withGate(directory, state => recordStop(state, "yield", new Date().toISOString()));
  }
  const atGate = buildSnapshot(engine);
  expect(atGate.parallelHeader?.state).toMatchObject({ kind: "pausing", phases: ["1", "2"] });
  expect(atGate.pause.run).toMatchObject({ phase: "pausing", cancel: { available: false } });

  // Each command ends; each phase stops at its gate, and the run is paused.
  gate.open("1"); gate.open("2");
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.run?.phase === "paused"; });
  expect(rowsOf(engine)).toEqual([["1", "paused"], ["2", "paused"]]);
  expect(buildSnapshot(engine).parallelHeader?.state).toMatchObject({ kind: "paused", phases: ["1", "2"] });
  expect(buildSnapshot(engine).inProgress!.map(one => one.headerState)).toEqual(["paused", "paused"]);
  expect(pauseReport(engine)).toEqual({ 1: ["paused", "Paused."], 2: ["paused", "Paused."] });
  expect(whereItStands(engine)).toMatch(/^paused in phases 1 and 2\b/);
  expect(await homeItem(h, engine)).toMatchObject({ state: { kind: "paused", words: "Paused in phases 1 and 2 · up to 2 at once · nothing else can start yet" } });
  expect(buildSnapshot(engine).pause.run!.cancel.available).toBe(false);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: "The run is paused. Resume a paused phase to carry on." });

  // Resume on phase 1 is its hand-back: the run pause ends, phase 2 stays paused with its own hold.
  await waitFor(() => engine.controlView("1").controls.some(one => one.name === "resume" && one.available));
  const target = engine.forPhase("1", () => engine.phaseRecoveryView()?.target)!;
  const resumed = await post("resume", { target }, "1");
  expect(resumed.body, JSON.stringify(resumed.body)).toMatchObject({ ok: true });
  expect(engine.record.liveControl?.run).toBeUndefined();
  expect(holdOn(engine.record, "1")).toBeUndefined();
  expect(holdOn(engine.record, "2")).toMatchObject({ instructionId: "run-1" });
  expect(buildSnapshot(engine).pause.run).toBeUndefined();
  await done("1");
  // Phase 1's place goes to phase 3 once the run pause has ended; phase 2 is still paused.
  await waitFor(() => engine.record.phases["3"] !== undefined);
  expect(holdOn(engine.record, "2")).toBeDefined();
}, 240_000);

darwin("Resume them all goes on with every phase the run's Pause now paused, each in its own session (Kiln Follow Your Run UI AC-PAUSE-03)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None"], { atMost: 2 });
  const { engine } = h;
  // Phase 2 has ended its turn with only a process it started left running.
  const serving: ScenarioSession = { actions: [{ background: { command: "npm run dev", until: gate.path("2"), result: "Started the dev server." } }, { result: "Waiting for the server." }] };
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [serving, finishing("2")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  const left = () => { const live = pausableRun(engine, "2"); const state = live && readGate(live.gateDirectory); return !!state?.turnEndedAt && Object.values(state.operations).some(one => one.backgrounded); };
  await waitFor(() => running(engine, "1") && left());
  expect((await post("live/pause-run", { instructionId: "run-1", targets: buildSnapshot(engine).pause.runOffer!.targets })).status).toBe(202);
  // The page says what holds a phase up when it isn't the command it runs (AC-PAUSE-02).
  expect(buildSnapshot(engine).pause.run!.rows.map(row => [row.activityKey, row.text])).toEqual([["1", expect.not.stringContaining("waits for a process")], ["2", expect.stringContaining("waits for a process Claude started to end: npm run dev")]]);
  // Not before the run has paused.
  expect(buildSnapshot(engine).pause.resumeAll).toBeUndefined();
  expect((await post("live/resume-all", { instructionId: "early", pauseInstructionId: "run-1" })).body).toMatchObject({ ok: false, reason: "Kiln is still pausing the run. Resume them all once it has paused." });
  gate.open("1"); gate.open("2");
  // Offered once every session has ended, and pressed once Kiln has read what each left: a phase it is still reading keeps its own Resume.
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.resumeAll !== undefined && ["1", "2"].every(id => !engine.forPhase(id, () => engine["lane"].busy)); });
  const resumed = await post("live/resume-all", { instructionId: "all-1", pauseInstructionId: "run-1" });
  expect(resumed.body, JSON.stringify(resumed.body)).toMatchObject({ ok: true, outcome: "run_resumed", receipt: { resume_all: { released: ["1", "2"], refused: [] } } });
  expect(engine.record.liveControl).toBeUndefined();
  await done("1"); await done("2");
  for (const id of ["1", "2"]) expect(engine.latestSession(id)!.runs.map(run => run.cause)).toEqual(["launch", "person_resume"]);
}, 240_000);

darwin("Cancel before the stop lets every phase the run was pausing carry on, and leaves a phase paused on its own paused (AC-STOP-02)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "None"], { atMost: 3 });
  const { engine } = h;
  writeSettings(h.env, { fallback: { use: "threshold", threshold: 95 } });
  engine.modelChoicesChanged();
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")], 3: [working(gate.path("3"), "3"), finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => running(engine, "1") && running(engine, "2") && running(engine, "3"));

  // Phase 3 is paused by its own Pause now first: the run's Pause now leaves it alone.
  const own = engine.forPhase("3", () => engine.liveTarget())!;
  const own3 = await post("live/take-over", { instructionId: "own-3", target: own }, "3");
  expect(own3.status, JSON.stringify(own3.body)).toBe(202);
  const { targets } = buildSnapshot(engine).pause.runOffer!;
  expect(targets.map(one => one.activityKey).sort()).toEqual(["1", "2"]);
  expect((await post("live/pause-run", { instructionId: "run-2", targets })).status).toBe(202);
  expect(engine.record.liveControl?.run?.held).toEqual(["1", "2"]);
  expect(rowsOf(engine)).toContainEqual(["3", "on_its_own"]);

  // Phase 1 reaches its stop before the Cancel; phase 2 is still pausing.
  gate.open("1");
  await waitFor(async () => { await settle(engine); return rowsOf(engine)?.some(([key, kind]) => key === "1" && kind === "paused") === true; });
  const cancelled = await post("live/cancel-pause-run", { instructionId: "cancel-2", runInstructionId: "run-2", targets: buildSnapshot(engine).pause.run!.targets });
  expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(202);
  expect(cancelled.body).toMatchObject({ ok: true, outcome: "run_pause_withdrawn" });
  expect(engine.record.liveControl?.run).toBeUndefined();
  // Phase 1 had stopped, so it stays paused with its own Resume; phase 2 carries on in the same session and finishes.
  expect(holdOn(engine.record, "1")).toMatchObject({ instructionId: "run-2" });
  const accounts = engine.accountsContext(undefined, false);
  expect(accounts.phasesOn?.claude_code?.count).toBe(3);
  expect(accounts.thresholds?.claude_code).toBe(85);
  expect(holdOn(engine.record, "2")).toBeUndefined();
  expect(holdOn(engine.record, "3")).toMatchObject({ instructionId: "own-3" });
  gate.open("2");
  await done("2");
  expect(engine.latestSession("2")!.runs).toHaveLength(1);
  expect(holdOn(engine.record, "1")).toBeDefined();
  expect(engine.record.phases["1"]!.doneAt).toBeUndefined();
}, 240_000);

darwin("a phase with no live control finishes its phase and merges back first, and the panel says so in place of the lid line (AC-STOP-02)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "None"], { atMost: 2 });
  const { engine } = h;
  // Phase 1 waits at its gate between commands, so it can't reach its stop before the rows are read.
  script({ 1: [listening(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2")], 3: [finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await gate.reached("1");
  await waitFor(() => !!pausableRun(engine, "1") && running(engine, "2"));
  // Phase 2 stands in for a Codex session: Kiln reads its agent from the session it is running, and has no live control over Codex.
  engine.forPhase("2", () => { (engine as unknown as { current: { session: { agentId: string } } }).current.session.agentId = "codex"; });
  expect(engine.forPhase("2", () => engine.liveTarget())).toBeUndefined();

  const { targets } = buildSnapshot(engine).pause.runOffer!;
  expect(targets.map(one => one.activityKey)).toEqual(["1"]);
  expect((await post("live/pause-run", { instructionId: "run-3", targets })).status).toBe(202);
  expect(engine.record.liveControl?.run).toMatchObject({ held: ["1"], finishing: [{ phase: "2" }] });
  const pausing = buildSnapshot(engine).pause.run!;
  expect(pausing.rows.find(row => row.activityKey === "2")!.text).toBe("Phase 2 finishes its phase first. Codex can't be paused part way, so it finishes its phase and merges back first.");
  expect(rowsOf(engine)).toEqual([["1", "pausing"], ["2", "finishing"]]);
  // It isn't stopping, so its page doesn't promise its command once it has (Kiln Follow Your Run UI AC-SESSION-03).
  expect(buildSnapshot(engine).work!.find(one => one.key === "2")!.terminal).toEqual({ kind: "later", line: "Kiln lets this phase finish before the run pauses. The command shows here if it needs you, so two sessions never work on it at once." });
  // The phase the pause waits for reads Pausing in the header, as the one it holds does (AC-PAGE-03).
  expect(buildSnapshot(engine).inProgress!.find(one => one.key === "2")!.headerState).toBe("pausing");
  expect(buildSnapshot(engine).parallelHeader?.state).toMatchObject({ kind: "pausing", phases: expect.arrayContaining(["2"]) as string[] });

  gate.open("1");
  await waitFor(async () => { await settle(engine); return holdOn(engine.record, "1")?.releasedAt !== undefined; });
  // Phase 1 is paused, the run still pausing until phase 2 lands.
  expect(buildSnapshot(engine).pause.run!.phase).toBe("pausing");
  expect(buildSnapshot(engine).parallelHeader?.state).toMatchObject({ kind: "pausing", phases: ["2"] });
  gate.open("2");
  await done("2");
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.run?.phase === "paused"; });
  expect(rowsOf(engine)).toEqual([["1", "paused"], ["2", "finished"]]);
  // Its stop recorded but its pause not yet released, phase 1 is still pausing, and so is the run (AC-STOP-02).
  const hold = holdOn(engine.record, "1")!;
  const releasedAt = hold.releasedAt;
  delete hold.releasedAt;
  try {
    expect(engine.record.phases["1"]!.stop).toBeDefined();
    expect(buildSnapshot(engine).pause.run).toMatchObject({ phase: "pausing", rows: [{ activityKey: "1", kind: "paused" }, { activityKey: "2", kind: "finished" }] });
    expect(engine.headerPhaseState("1")).toBe("pausing");
  } finally { hold.releasedAt = releasedAt!; }
  // Phase 2's place is free, but the run pause holds the run: phase 3 doesn't start.
  await engine.settled();
  expect(engine.record.phases["3"]).toBeUndefined();
}, 240_000);

darwin("a phase whose session has ended while Kiln still checks it is named as finishing, and the run's pause takes hold only once it has merged back (Kiln Follow Your Run UI AC-PAUSE-02)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "None"], { atMost: 2 });
  const { engine } = h;
  script({ 1: [listening(gate.path("1"), "1"), finishing("1")], 2: [finishing("2")], 3: [finishing("3")] });
  // Phase 2's own check waits here, as a slow fetch would make it.
  const checks = engine as unknown as { doneCheck(key: string, ...rest: unknown[]): Promise<unknown> };
  const doneCheck = checks.doneCheck.bind(engine);
  const checked = new Promise<void>(resolve => { release = resolve; });
  let checking = false;
  checks.doneCheck = async (key, ...rest) => { if (key === "2") { checking = true; await checked; } return doneCheck(key, ...rest); };
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await gate.reached("1");
  await waitFor(() => checking && !!pausableRun(engine, "1"));

  const { targets, finishing: finishes } = buildSnapshot(engine).pause.runOffer!;
  expect(targets.map(one => one.activityKey)).toEqual(["1"]);
  expect(finishes).toEqual([{ phase: "2", reason: "Its session has ended, and Kiln is checking its work and merging it back." }]);
  expect((await post("live/pause-run", { instructionId: "run-ended", targets })).status).toBe(202);
  expect(buildSnapshot(engine).pause.run!.rows.find(row => row.activityKey === "2")).toMatchObject({ kind: "finishing", text: "Phase 2 finishes its phase first. Its session has ended, and Kiln is checking its work and merging it back." });
  gate.open("1");
  await waitFor(async () => { await settle(engine); return holdOn(engine.record, "1")?.releasedAt !== undefined; });
  // Phase 1 is paused; the run isn't yet, and nothing says it is.
  expect(buildSnapshot(engine).pause.run!.phase).toBe("pausing");
  expect(buildSnapshot(engine).parallelHeader?.state).toMatchObject({ kind: "pausing", phases: ["2"] });
  release!();
  await done("2");
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.run?.phase === "paused"; });
  expect(rowsOf(engine)).toEqual([["1", "paused"], ["2", "finished"]]);
  await engine.settled();
  expect(engine.record.phases["3"]).toBeUndefined();
}, 240_000);

darwin("a phase paused on its own holds up only the phases that wait for it, says the others carry on, and Pause after stays offered (AC-STOP-03)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "1", "None"], { atMost: 2 });
  const { engine } = h;
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2")], 3: [finishing("3")], 4: [working(gate.path("4"), "4")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => running(engine, "1") && running(engine, "2"));

  // `kiln take-over --phase 1`, through the controller as the command line sends it.
  const own = engine.forPhase("1", () => engine.liveTarget())!;
  expect(await submit(engine, "take-over", "1", { target: own })).toMatchObject({ state: "completed" });
  expect(engine.record.liveControl?.run).toBeUndefined();
  expect(engine.forPhase("1", () => engine.liveView()?.pauseNow)).toMatchObject({ phase: "pausing", othersCarryOn: true });
  // Still pausing, it has no stop yet: its card is the running card, steps and all, with the pausing panel (AC-PAGE-01).
  const pausingCard = buildSnapshot(engine).inProgress!.find(one => one.key === "1")!;
  expect(pausingCard).toMatchObject({ headerState: "pausing", current: { phaseId: "1" }, liveControl: { pauseNow: { phase: "pausing" } } });
  expect(pausingCard.current!.steps.map(step => step.name).at(-1)).toBe("Merge back");
  // Status reports the pausing phase with its own pause status, and the running one with none (AC-CLI-01).
  expect(pauseReport(engine)).toEqual({ 1: ["pausing", finishingCommand()], 2: ["running", null] });
  expect(OTHERS_CARRY_ON).toBe("The other phases carry on. Only the phases that wait for this one are held.");
  // Another phase's pause doesn't withhold Pause after these phases.
  expect(control(engine, "request-pause")).toMatchObject({ available: true });
  // Hold the stand-in process at its command after the gate records the agent's stop.
  const directory = engine.latestSession("1")!.runs.at(-1)!.live!.gateDirectory;
  await withGate(directory, state => recordStop(state, "yield", new Date().toISOString()));
  const stoppedAtGate = buildSnapshot(engine).inProgress!.find(one => one.key === "1")!;
  expect(engine.record.phases["1"]!.stop).toBeUndefined();
  expect(stoppedAtGate).toMatchObject({ headerState: "pausing", current: { phaseId: "1" }, liveControl: { pauseNow: { phase: "pausing", stopped: true } } });
  expect(stoppedAtGate.current!.steps).toEqual(pausingCard.current!.steps);
  gate.open("1");
  await waitFor(async () => { await settle(engine); return holdOn(engine.record, "1")?.releasedAt !== undefined; });
  // Kiln records the stop once the agent's process ends, which can be before the release checks pass. In that
  // window the phase still reads Pausing, as today's header does, and its card is a Pausing card holding today's pausing screen (AC-PAGE-01, AC-PAGE-03).
  const hold = holdOn(engine.record, "1")!;
  const releasedAt = hold.releasedAt;
  delete hold.releasedAt;
  try {
    expect(engine.record.phases["1"]!.stop).toBeDefined();
    const unreleased = buildSnapshot(engine).inProgress!.find(one => one.key === "1")!;
    expect(unreleased).toMatchObject({ headerState: "pausing", needsYou: { phaseId: "1", phaseRecovery: expect.any(Object) }, liveControl: { pauseNow: { phase: "pausing" } } });
  } finally { hold.releasedAt = releasedAt!; }
  expect(buildSnapshot(engine).inProgress!.find(one => one.key === "1")).toMatchObject({ headerState: "paused", needsYou: { phaseId: "1" } });
  expect(pauseReport(engine)).toEqual({ 1: ["paused", "Paused."], 2: ["running", null] });
  expect(buildSnapshot(engine).phases.find(row => row.id === "3")!.waits).toEqual({ reason: "after", phases: ["1"], stopped: { phase: "1", state: "paused" } });
  // Phase 2 carries on and lands. Phase 4, which doesn't wait for phase 1, takes the place it frees; phase 3, which does, waits.
  gate.open("2");
  await done("2");
  await waitFor(() => running(engine, "4"));
  // Beside it, the heading names the phase paused on its own as what the other waits for (Kiln Follow Your Run UI AC-PARALLEL-02).
  expect(buildSnapshot(engine).workHeading).toEqual({ heading: "Two phases in progress", next: "Phase 3 waits for phase 1" });
  gate.open("4");
  await done("4");
  await engine.settled();
  expect(engine.record.phases["3"]).toBeUndefined();
  // Alone in progress, its panel is today's, and Pause after is as today: not offered while the one phase is paused.
  expect(engine.forPhase("1", () => engine.liveView()?.pauseNow)?.othersCarryOn).toBeUndefined();
  expect(control(engine, "request-pause")).toMatchObject({ available: false, reason: "Phase 1 is pausing or paused, which offers no pause after." });
  // With no other phase running, one that can start still carries on beside it, so the panel says the others carry on (AC-STOP-03).
  // A phase that can start is started at once, so the schedule is made to offer one here.
  const schedule = engine as unknown as { scheduleNow: (...args: unknown[]) => { starts: string[] } };
  const real = schedule.scheduleNow.bind(engine);
  schedule.scheduleNow = (...args: unknown[]) => ({ ...real(...args), starts: ["5"] });
  try {
    expect(engine.forPhase("1", () => engine.liveView()?.pauseNow)?.othersCarryOn).toBe(true);
  } finally { delete (schedule as { scheduleNow?: unknown }).scheduleNow; }
  expect(engine.forPhase("1", () => engine.liveView()?.pauseNow)?.othersCarryOn).toBeUndefined();
}, 240_000);

darwin("after a restart the run pause still stands, and a Folder missing Start from the existing branch ends it, handing back the phases it paused while one paused on its own stays paused (AC-STOP-03)", async () => {
  const { h, gate, script, own: folder } = await pausable(["None", "None", "None"], { atMost: 3, stopWaitMs: 500 });
  const { engine } = h;
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")], 3: [working(gate.path("3"), "3"), finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => running(engine, "1") && running(engine, "2") && running(engine, "3"));
  const own = engine.forPhase("3", () => engine.liveTarget())!;
  expect((await post("live/take-over", { instructionId: "own-3", target: own }, "3")).status).toBe(202);
  await waitFor(() => buildSnapshot(engine).pause.runOffer?.available === true);
  expect((await post("live/pause-run", { instructionId: "run-5", targets: buildSnapshot(engine).pause.runOffer!.targets })).status).toBe(202);
  gate.open("1"); gate.open("2"); gate.open("3");
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.run?.phase === "paused" && engine.forPhase("3", () => engine.liveView()?.pauseNow?.phase) === "paused"; });
  hosted?.release(); await hosted?.server.close(); hosted = undefined;
  await engine.stop("sigint");

  // Kiln restarts: the run pause and every hold still stand, and nothing starts.
  h.engine = h.reopenFromDisk();
  await h.engine.decide({ review: true });
  expect(h.engine.record.liveControl?.run).toMatchObject({ instructionId: "run-5", held: ["1", "2"] });
  expect(["1", "2", "3"].map(id => holdOn(h.engine.record, id)?.instructionId)).toEqual(["run-5", "run-5", "own-3"]);
  expect(buildSnapshot(h.engine).pause.run).toMatchObject({ phase: "paused" });
  // A Kiln still reading its agent's models refuses Start for that first.
  await waitFor(() => !h.engine.readers.claude_code.state.pending);
  expect(await h.engine.start()).toMatchObject({ ok: false, reason: "The run is paused. Resume a paused phase to carry on." });
  expect(h.engine.latestSession("1")!.runs).toHaveLength(1);

  // The PRD's folder goes missing. Start from the existing branch names phase 3 as staying paused, and hands the others back.
  rmSync(h.engine.worktreePath, { recursive: true, force: true });
  await h.engine.folderGuard({ gather: true });
  await h.engine.changeFolderPanel({ start: "branch", fields: {} });
  expect(panelOf(h).selected, JSON.stringify(panelOf(h))).toBe("branch");
  expect(lines(panelOf(h))).toContain("End the pause on Phase 3, which stays paused until you resume it");
  const panel = panelOf(h);
  expect(await h.engine.folderSetupStartCommand({ commandId: "folder-start", factsId: h.engine.folderMissing!.factsId, previewId: panel.previewId, start: panel.selected, fields: {} })).toEqual({ ok: true, status: 200 });
  expect(h.engine.record.liveControl?.run).toBeUndefined();
  expect([holdOn(h.engine.record, "1"), holdOn(h.engine.record, "2")]).toEqual([undefined, undefined]);
  expect(holdOn(h.engine.record, "3")).toMatchObject({ instructionId: "own-3" });
  // Phases 1 and 2 are handed back and judged by their own done checks: neither built anything, so each is at Needs you with its own Resume. Phase 3 stays paused in its own folder.
  await waitFor(() => ["1", "2"].every(id => h.engine.record.phases[id]?.stop !== undefined));
  expect(Object.fromEntries(buildSnapshot(h.engine).inProgress!.map(one => [one.key, one.state]))).toMatchObject({ 1: "needs_you", 2: "needs_you" });
  expect(h.engine.controlView("1").controls.find(one => one.name === "resume")?.available).toBe(true);
  expect(existsSync(folder("3"))).toBe(true);
  expect(holdOn(h.engine.record, "3")).toMatchObject({ instructionId: "own-3" });
  expect(h.engine.record.liveControl?.run).toBeUndefined();
}, 240_000);

darwin("recovers each phase the run's Pause now was still pausing when Kiln stopped as paused, not interrupted, and starts nothing (AC-STOP-01)", async () => {
  const { h, gate, script } = await pausable(["None", "None", "None"], { atMost: 2, stopWaitMs: 500 });
  const { engine } = h;
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")], 3: [finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => running(engine, "1") && running(engine, "2"));
  expect((await post("live/pause-run", { instructionId: "run-6", targets: buildSnapshot(engine).pause.runOffer!.targets })).status).toBe(202);
  // Kiln stops while both phases are still pausing: neither command has ended.
  expect(rowsOf(engine)).toEqual([["1", "pausing"], ["2", "pausing"]]);
  hosted?.release(); await hosted?.server.close(); hosted = undefined;
  await engine.stop("sigint");

  h.engine = h.reopenFromDisk();
  await h.engine.decide({ review: true });
  // Each phase is recovered as stopped by the run's pause, not interrupted: no Resume Kiln review, and both holds stand.
  // Kiln finishes the pause once each stopped command's record is complete, as today (AC-PAUSE-03).
  expect(rowsOf(h.engine)).toEqual([["1", "paused"], ["2", "paused"]]);
  const reopened = buildSnapshot(h.engine);
  expect(reopened.phases.filter(row => row.interrupted).map(row => row.id)).toEqual([]);
  expect(reopened.restartReview).toBeUndefined();
  expect(h.engine.restartReview).toBeUndefined();
  expect(reopened.parallelHeader?.state).toMatchObject({ kind: "pausing", phases: ["1", "2"] });
  expect(["1", "2"].map(id => holdOn(h.engine.record, id)?.instructionId)).toEqual(["run-6", "run-6"]);
  expect(h.engine.record.liveControl?.run).toMatchObject({ instructionId: "run-6", held: ["1", "2"] });
  // Reopening starts a fresh agent check. Until it finishes Start reports that check first.
  await waitFor(() => !h.engine.readers.claude_code.state.pending);
  // Nothing is taken up again or started: Phase 3 waits for no phase, but the run's pause holds it.
  expect(await h.engine.start()).toMatchObject({ ok: false, reason: expect.stringMatching(/^The run is paused\./) as string });
  await h.engine.settled();
  expect(["1", "2"].map(id => h.engine.latestSession(id)!.runs.length)).toEqual([1, 1]);
  expect(h.engine.record.phases["3"]).toBeUndefined();
}, 240_000);

darwin("after a restart, a phase the run's Pause now was letting finish has no command, since Kiln goes on with it once another phase is resumed (Kiln Follow Your Run UI AC-SESSION-03)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None"], { atMost: 2, stopWaitMs: 500 });
  const { engine } = h;
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => running(engine, "1") && running(engine, "2"));
  // Phase 2 stands in for a Codex session, which Kiln can't pause.
  engine.forPhase("2", () => { (engine as unknown as { current: { session: { agentId: string } } }).current.session.agentId = "codex"; });
  expect((await post("live/pause-run", { instructionId: "run-9", targets: buildSnapshot(engine).pause.runOffer!.targets })).status).toBe(202);
  gate.open("1");
  await waitFor(async () => { await settle(engine); return holdOn(engine.record, "1")?.releasedAt !== undefined; });
  engine.forPhase("2", () => { (engine as unknown as { current: { session: { agentId: string } } }).current.session.agentId = "claude_code"; });
  hosted?.release(); await hosted?.server.close(); hosted = undefined;
  await engine.stop("sigint");

  const reopened = h.engine = h.reopenFromDisk();
  await reopened.decide({ review: true });
  await waitFor(() => !reopened.readers.claude_code.state.pending);
  // The card that offers Resume Kiln says the pause outlasts it (Kiln Follow Your Run UI AC-STOP-03).
  expect(buildSnapshot(reopened).restart!.rows).toEqual([expect.objectContaining({ key: "2", action: "resume", paused: true })]);
  // Resume Kiln: the run's pause still holds, so phase 2 stays as it was interrupted.
  expect(await reopened.start()).toMatchObject({ ok: true });
  await reopened.settled();
  expect(rowsOf(reopened)!.map(([id]) => id)).toContain("1");
  const card = buildSnapshot(reopened).work!.find(one => one.key === "2")!;
  expect(card).toMatchObject({ state: "interrupted", heldBy: "pause", terminal: { kind: "later", line: expect.stringContaining("Kiln goes back to this work once the run goes on.") } });
  // Resuming phase 1 alone ends the run's pause, and Kiln takes phase 2 up again by itself.
  await waitFor(() => reopened.controlView("1").controls.some(one => one.name === "resume" && one.available));
  expect(await submit(reopened, "resume", "1")).toMatchObject({ state: "completed" });
  await waitFor(() => reopened.latestSession("2")!.runs.length === 2);
  await done("2");
}, 240_000);

/** Real time moved forward by `to`, with a reader of the account's usage the test answers. */
function usage() {
  let offset = 0;
  const now = () => new Date(Date.now() + offset);
  const claude = new ScriptedClaude(now);
  const reset = Math.floor(now().getTime() / 1000) + 3_600;
  let full = false;
  const answering = setInterval(() => { if (claude.waiting) claude.deliver(signedIn([full && now().getTime() < reset * 1000 ? usageRow("session", 100, new Date(reset * 1000).toISOString()) : usageRow("session", 12)])); }, 10);
  release = () => clearInterval(answering);
  return { claude, now, reset, fill: () => { full = true; }, to: (ms: number) => { offset += ms - now().getTime(); }, options: { claude, now } };
}

darwin("the run pause holds a phase's resume at its usage reset, naming the pause as what holds it, and Resume now on that phase ends the run pause while the held one stays paused (AC-STOP-03)", async () => {
  const account = usage();
  const { h, gate, script, done } = await pausable(["None", "None"], { atMost: 2, engineOptions: account.options });
  const { engine } = h;
  const refused: ScenarioSession = { actions: [{ touch: `${gate.path("w")}.here` }, { waitForFile: gate.path("w") }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] };
  script({ 1: [refused, finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await gate.reached("w");
  account.fill(); gate.open("w");
  await waitFor(() => engine.record.phases["1"]?.wait !== undefined && running(engine, "2"));

  const { targets } = buildSnapshot(engine).pause.runOffer!;
  expect(targets.map(one => one.activityKey)).toEqual(["2"]);
  expect((await post("live/pause-run", { instructionId: "run-6", targets })).status).toBe(202);
  expect(rowsOf(engine)).toEqual([["1", "starts_after"], ["2", "pausing"]]);

  // The reset passes while the run pause stands: phase 1's resume is held, and the pause is what holds it.
  account.to(account.reset * 1000 + 61_000);
  void account.claude.refreshAccount();
  await waitFor(() => buildSnapshot(engine).inProgress!.find(one => one.key === "1")!.resumeHeldBy?.reason === "pause");
  expect(engine.latestSession("1")!.runs).toHaveLength(1);

  gate.open("2");
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.run?.phase === "paused"; });

  // Resume now on the waiting phase, which the run didn't hold, is a hand-back: the run pause ends, phase 2 stays paused.
  await waitFor(() => engine.controlView("1").controls.some(one => one.name === "resume" && one.available));
  expect(await submit(engine, "resume", "1")).toMatchObject({ state: "completed" });
  expect(engine.record.liveControl?.run).toBeUndefined();
  expect(holdOn(engine.record, "2")).toMatchObject({ instructionId: "run-6" });
  await done("1");
  expect(engine.latestSession("1")!.runs).toHaveLength(2);
  expect(engine.record.phases["2"]!.doneAt).toBeUndefined();
}, 240_000);

darwin("the phase in the PRD's worktree, paused by its own Pause now, shows its own Paused view while the run's stop stands (AC-PAGE-01)", async () => {
  const { h, gate, script } = await pausable(["None", "1"], { files: planOf(["None", "1"], { 1: "**Attended:** the person signs in" }) });
  const { engine } = h;
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [finishing("2")] });
  await engine.start({ refinementConfirmed: true });
  await waitFor(() => running(engine, "1"));
  expect(engine.record.phases["1"]?.worksIn).toBe("prd_worktree");
  const own = engine.forPhase("1", () => engine.liveTarget())!;
  expect(await submit(engine, "take-over", "1", { target: own })).toMatchObject({ state: "completed" });
  gate.open("1");
  await waitFor(async () => { await settle(engine); return holdOn(engine.record, "1")?.releasedAt !== undefined; });
  // The run's stop beside it, recorded as a pass records one when the plan doesn't read at the commit it chose.
  (engine as unknown as { recordRunStop(check: CheckResult): unknown }).recordRunStop({ name: "Phase plan reads", passed: false, facts: ["phase-2-part.md depends on phase 9, which has no phase document."] });
  const snapshot = buildSnapshot(engine);
  expect(snapshot.runStops).toMatchObject([{ phaseId: "run" }]);
  expect(snapshot.inProgress!.find(one => one.key === "1")).toMatchObject({ headerState: "paused", needsYou: { phaseId: "1", phaseRecovery: expect.any(Object) }, liveControl: { pauseNow: { phase: "paused", activityKey: "1" } } });
}, 240_000);

darwin("reports each phase's own controls where the phases differ, and a message naming the running phase reaches its session alone (AC-CLI-01)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None"], { atMost: 2 });
  const { engine } = h;
  script({
    1: [parallelSession("src/1.txt", { land: false }), finishing("1")],
    2: [{ actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Working on the phase." }, { touch: `${gate.path("2")}.here` }, { waitForFile: gate.path("2") }, { liveMessages: 1 }, { write: { path: "src/2.txt", content: "2\n" } }, { close: true }, { commit: "feat: 2" }, LAND, { result: "The phase is finished." }, { exit: 0 }] }],
  });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await gate.reached("2");
  await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.forPhase("1", () => engine.checking) && engine.forPhase("2", () => engine.liveView()?.input?.available === true) && !engine.commands.busy);

  // Phase 1 is at Needs you and Phase 2 is running: each one's controls are its own.
  const report = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine).phases_in_progress as { phase_id: string; controls: { name: string; available: boolean }[] }[];
  const offered = (id: string) => Object.fromEntries(report.find(one => one.phase_id === id)!.controls.filter(one => ["resume", "reply", "take-over", "message"].includes(one.name)).map(one => [one.name, one.available]));
  expect(offered("1")).toEqual({ resume: true, reply: true, "take-over": false, message: false });
  expect(offered("2")).toEqual({ resume: false, reply: false, "take-over": true, message: true });

  // `kiln message --phase 2`, as the command line sends it: no live target, the phase named.
  const text = "Use the ledger's new endpoint.";
  const response = await fetch(`${origin}/api/control/v1/commands`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" },
    body: JSON.stringify({ command_id: "message-2", execution_id: engine.record.executionId, status_token: engine.controlView("2").token, action: "message", inputs: { text }, phase: "2" }) });
  expect(response.status, JSON.stringify(await response.clone().json())).toBe(202);
  gate.open("2");
  const receipt = () => engine.commands.all().find(one => one.command_id === "message-2")!;
  await waitFor(() => receipt().message?.delivery === "received");
  expect(receipt().live_target).toMatchObject({ activityKey: "2", providerSessionId: engine.latestSession("2")!.sessionId });
  const delivered = readFileSync(`${h.scenarioPath}.live-inputs.jsonl`, "utf8").trim().split("\n").map(line => JSON.parse(line) as { message: { content: string } });
  expect(delivered.map(one => one.message.content)).toEqual([text]);
  await done("2");
  // Phase 1 is still at its stop, with its one session.
  expect(engine.record.phases["1"]!.stop).toBeDefined();
  expect([engine.record.phases["1"]!.sessionIds.length, engine.latestSession("1")!.runs.length]).toEqual([1, 1]);
}, 240_000);

darwin("Cancel of a phase's own Pause now withdraws its hold alone, and Resume of a phase paused on its own ends the run's pause while the phases it held stay paused (AC-STOP-02, AC-STOP-03)", async () => {
  const { h, gate, script } = await pausable(["None", "None", "None"], { atMost: 3 });
  const { engine } = h;
  script({ 1: [working(gate.path("1"), "1"), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")], 3: [working(gate.path("3"), "3"), finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => running(engine, "1") && running(engine, "2") && running(engine, "3"));

  // Phase 1's own Pause now, then its Cancel: the hold is phase 1's alone, the Cancel withdraws it, and the run is never paused.
  const own1 = engine.forPhase("1", () => engine.liveTarget())!;
  expect((await post("live/take-over", { instructionId: "own-1", target: own1 }, "1")).status).toBe(202);
  expect(["1", "2", "3"].map(id => holdOn(engine.record, id)?.instructionId)).toEqual(["own-1", undefined, undefined]);
  const cancelled = await post("live/cancel-take-over", { instructionId: "cancel-own-1", target: own1, takeoverInstructionId: "own-1" }, "1");
  expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(202);
  expect(["1", "2", "3"].map(id => holdOn(engine.record, id))).toEqual([undefined, undefined, undefined]);
  expect(engine.record.liveControl?.run).toBeUndefined();
  expect(engine.record.pause.activeSince).toBeUndefined();
  expect(running(engine, "1")).toBe(true);
  expect(engine.latestSession("1")!.runs).toHaveLength(1);

  // Phase 3 is paused on its own, then the run's Pause now over phases 1 and 2.
  const own3 = engine.forPhase("3", () => engine.liveTarget())!;
  expect((await post("live/take-over", { instructionId: "own-3", target: own3 }, "3")).status).toBe(202);
  expect((await post("live/pause-run", { instructionId: "run-7", targets: buildSnapshot(engine).pause.runOffer!.targets })).status).toBe(202);
  gate.open("1"); gate.open("2"); gate.open("3");
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.run?.phase === "paused" && holdOn(engine.record, "3")?.releasedAt !== undefined; });

  // Resume of phase 3, paused on its own, is a hand-back: the run's pause ends, and the phases it held stay paused.
  await waitFor(() => engine.controlView("3").controls.some(one => one.name === "resume" && one.available));
  expect(await submit(engine, "resume", "3")).toMatchObject({ state: "completed" });
  expect(engine.record.liveControl?.run).toBeUndefined();
  expect(holdOn(engine.record, "3")).toBeUndefined();
  expect(["1", "2"].map(id => holdOn(engine.record, id)?.instructionId)).toEqual(["run-7", "run-7"]);
  expect(["1", "2"].map(id => engine.latestSession(id)!.runs.length)).toEqual([1, 1]);
}, 240_000);

darwin("a reply to a phase at Needs you is a hand-back that ends the run's pause, and takes up that phase alone (AC-STOP-02, AC-STOP-03)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "None"], { atMost: 2 });
  const { engine } = h;
  script({ 1: [parallelSession("src/1.txt", { land: false }), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")], 3: [finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.forPhase("1", () => engine.checking) && running(engine, "2"));

  // The run's Pause now holds phase 2, the one running; phase 1 is already at rest at Needs you.
  const { targets } = buildSnapshot(engine).pause.runOffer!;
  expect(targets.map(one => one.activityKey)).toEqual(["2"]);
  expect((await post("live/pause-run", { instructionId: "run-8", targets })).status).toBe(202);
  gate.open("2");
  await waitFor(async () => { await settle(engine); return buildSnapshot(engine).pause.run?.phase === "paused"; });
  expect(engine.record.phases["3"]).toBeUndefined();

  // `kiln reply --phase 1`: phase 1's conversation is taken up with the reply, the run's pause ends, and phase 2 stays paused in its one session.
  const calls = h.claudeCalls().length;
  expect(await submit(engine, "reply", "1", { message: "Land the returns form now." })).toMatchObject({ state: "completed" });
  expect(engine.record.liveControl?.run).toBeUndefined();
  expect(holdOn(engine.record, "2")).toMatchObject({ instructionId: "run-8" });
  await done("1");
  expect(h.claudeCalls().slice(calls).map(call => call.prompt)).toEqual([expect.stringContaining("Land the returns form now.")]);
  expect(engine.latestSession("2")!.runs).toHaveLength(1);
  // With the run's pause ended, phase 1's place goes to phase 3.
  await waitFor(() => engine.record.phases["3"] !== undefined);
  expect(holdOn(engine.record, "2")).toBeDefined();
}, 240_000);

darwin("Cancel of the run's Pause now lets the schedule start a phase waiting for a place (AC-STOP-03)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "None"], { atMost: 2 });
  const { engine } = h;
  // Each session waits at its gate between commands, so neither can reach its stop before the Cancel.
  script({ 1: [listening(gate.path("1"), "1")], 2: [listening(gate.path("2"), "2")], 3: [finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await gate.reached("1", "2");
  await waitFor(() => !!pausableRun(engine, "1") && !!pausableRun(engine, "2"));
  expect((await post("live/pause-run", { instructionId: "run-9", targets: buildSnapshot(engine).pause.runOffer!.targets })).status).toBe(202);
  const cancelled = await post("live/cancel-pause-run", { instructionId: "cancel-9", runInstructionId: "run-9", targets: buildSnapshot(engine).pause.run!.targets });
  expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(202);
  expect(engine.record.liveControl).toBeUndefined();
  // Phase 1 lands, and Phase 3 takes the place it frees.
  gate.open("1");
  await done("1");
  await waitFor(() => engine.record.phases["3"] !== undefined);
  await done("3");
  gate.open("2");
  await done("2");
}, 240_000);

darwin("After stays a request while a phase is at Needs you, and becomes the pause once that phase is done; the run's Pause now is withheld while no running phase can pause (AC-STOP-02)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None", "None"], { atMost: 2 });
  const { engine } = h;
  script({ 1: [parallelSession("src/1.txt", { land: false }), finishing("1")], 2: [working(gate.path("2"), "2"), finishing("2")], 3: [finishing("3")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.forPhase("1", () => engine.checking) && running(engine, "2"));

  // Phase 2, the one running, stands in for a Codex session: no running phase can pause, so the run's Pause now is withheld and refused.
  engine.forPhase("2", () => { (engine as unknown as { current: { session: { agentId: string } } }).current.session.agentId = "codex"; });
  const offer = buildSnapshot(engine).pause.runOffer!;
  expect(offer.available).toBe(false);
  expect(offer.targets).toEqual([]);
  expect((await post("live/pause-run", { instructionId: "run-none", targets: [] })).body).toMatchObject({ ok: false });
  expect(engine.record.liveControl).toBeUndefined();
  engine.forPhase("2", () => { (engine as unknown as { current: { session: { agentId: string } } }).current.session.agentId = "claude_code"; });

  // Pause after these phases, with phase 1 at Needs you: phase 2 lands, and the request still waits for phase 1.
  expect(await submit(engine, "request-pause")).toMatchObject({ state: "completed" });
  gate.open("2");
  await done("2");
  await waitFor(() => engine.record.phases["2"]!.parallel?.removedAt !== undefined);
  expect(engine.record.pause).toMatchObject({ requestedAt: expect.any(String) as string });
  expect(engine.record.pause.activeSince).toBeUndefined();
  expect(engine.record.phases["3"]).toBeUndefined();
  // Phase 1 is resumed and lands: the request becomes the pause, and phase 3 still doesn't start.
  await waitFor(() => engine.controlView("1").controls.some(one => one.name === "resume" && one.available));
  expect(await submit(engine, "resume", "1")).toMatchObject({ state: "completed" });
  await done("1");
  await waitFor(() => engine.record.pause.activeSince !== undefined);
  await engine.settled();
  expect(engine.record.phases["3"]).toBeUndefined();
}, 240_000);

darwin("an audit in an In-parallel run keeps today's pause controls (AC-STOP-02)", async () => {
  const { h, gate, script } = await pausable(["None"], { auditCycles: true });
  const { engine } = h;
  h.useGithubOrigin();
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n");
  git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-q", "-m", "chore: ignore audit requests"); git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  script({ 1: [parallelSession("src/1.txt")] }, { auditSessions: [{ actions: [{ skill: "enso-method:delivery-audit" }, { runUntil: { command: "npm test", file: gate.path("audit") } }, { auditReport: {} }, { result: "Audit ended." }, { exit: 0 }] }, { actions: [{ auditReport: {} }, { result: "Audit ended." }, { exit: 0 }] }] });
  await host(engine);
  await engine.start({ refinementConfirmed: true });
  const audit = () => engine.record.completionAudits?.activities[0];
  await waitFor(() => !!audit() && !!engine.latestSession(auditKey(audit()!))?.runs.at(-1)?.live && engine.liveView()?.available === true && !engine.commands.busy);
  expect(engine.phasesInProgress()).toEqual([]);
  const pause = buildSnapshot(engine).pause;
  expect(pause.runOffer).toBeUndefined();
  expect(pause.words?.scope).toBe("work");
  expect(pause.run).toBeUndefined();
  expect(control(engine, "request-pause")).toMatchObject({ available: true });
  expect(control(engine, "take-over")).toMatchObject({ available: true });
  expect(engine.liveView()).toMatchObject({ available: true });
  gate.open("audit");
  await engine.settled();
  expect(engine.record.completedAt).toBeDefined();
}, 240_000);

darwin("a message naming one of two live phases reaches that phase's session alone (AC-STOP-02)", async () => {
  const { h, gate, script, done } = await pausable(["None", "None"], { atMost: 2 });
  const { engine } = h;
  script({ 1: [listening(gate.path("1"), "1", 1)], 2: [listening(gate.path("2"), "2")] });
  await engine.start({ refinementConfirmed: true });
  await host(engine);
  await gate.reached("1", "2");
  await waitFor(() => ["1", "2"].every(id => engine.forPhase(id, () => engine.liveView()?.input?.available === true)) && !engine.commands.busy);

  // `kiln message --phase 1` while both phases take live input: it goes to phase 1's session, and phase 2's reads nothing.
  const text = "Use the refunds ledger.";
  const response = await fetch(`${origin}/api/control/v1/commands`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" },
    body: JSON.stringify({ command_id: "message-1", execution_id: engine.record.executionId, status_token: engine.controlView("1").token, action: "message", inputs: { text }, phase: "1" }) });
  expect(response.status, JSON.stringify(await response.clone().json())).toBe(202);
  gate.open("1");
  const receipt = () => engine.commands.all().find(one => one.command_id === "message-1")!;
  await waitFor(() => receipt().message?.delivery === "received");
  expect(receipt().live_target).toMatchObject({ activityKey: "1", providerSessionId: engine.latestSession("1")!.sessionId });
  await done("1");
  gate.open("2");
  await done("2");
  const delivered = readFileSync(`${h.scenarioPath}.live-inputs.jsonl`, "utf8").trim().split("\n").map(line => JSON.parse(line) as { message: { content: string } });
  expect(delivered.map(one => one.message.content)).toEqual([text]);
  expect(["1", "2"].map(id => engine.latestSession(id)!.runs.length)).toEqual([1, 1]);
}, 240_000);
