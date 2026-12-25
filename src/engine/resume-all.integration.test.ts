// Resume them all (Kiln Follow Your Run UI AC-PAUSE-03): one press that goes on with every phase a
// pause of the run holds. Real engine, journal, git and HTTP route, with scripted sessions. A pause
// itself needs macOS, so the holds it leaves are set on the record here; the whole path, from the
// press that pauses, is proved on macOS in ../live/parallel-pausing.integration.test.ts.

import { renameSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { holdOn, setHold } from "../live/holds.js";
import * as ownership from "../live/ownership.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { drivenRun, LAND } from "../test-support/parallel-run.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import type { Receipt } from "../control/commands.js";
import { cliRunner } from "../test-support/built-cli.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined; let hosted: Awaited<ReturnType<typeof startFixtureController>> | undefined;
afterEach(async () => { vi.restoreAllMocks(); hosted?.release(); await hosted?.server.close(); hosted = undefined; await h?.cleanup(); h = undefined; });
const waitFor = (condition: () => boolean) => poll(condition, 60_000);

const stopped: ScenarioSession = { actions: [{ skill: "enso-method:implement-from-requirements" }, { result: "Stopped where it was." }, { exit: 0 }] };
const finishing = (id: string): ScenarioSession => ({ actions: [{ write: { path: `src/${id}.txt`, content: `${id}\n` } }, { close: true }, { commit: `feat: ${id}` }, LAND, { result: "Finished after the pause." }, { exit: 0 }] });

/** A run at rest whose pause holds these phases, each with what its session does once resumed. */
async function paused(sessions: Record<string, ScenarioSession[]>, preflightSessions?: ScenarioSession[]) {
  const made = await drivenRun(Object.keys(sessions).map(() => "None"), { atMost: 2, ...(preflightSessions ? { preflight: true } : {}) });
  h = made.h;
  const { engine } = h;
  made.script(sessions, preflightSessions && { preflightSessions });
  await engine.start({ refinementConfirmed: true });
  await waitFor(() => Object.keys(sessions).every(id => engine.record.phases[id]?.stop !== undefined));
  await engine.settled();
  const at = new Date().toISOString();
  for (const id of Object.keys(sessions)) {
    const session = engine.latestSession(id)!;
    const attemptId = session.runs[0]!.control?.attemptId ?? (engine as unknown as { legacyAttempt(s: unknown, i: number): string }).legacyAttempt(session, 0);
    setHold(engine.record, { target: { executionId: engine.record.executionId!, activityId: `phase-${id}`, activityKey: id, sessionId: session.sessionId, attemptId, providerSessionId: session.sessionId }, operationId: "op-run-1", instructionId: "run-1", requestedAt: at, state: "released", releasedAt: at, observedAt: at, reason: "Paused by you." } as never);
  }
  engine.record.liveControl!.run = { operationId: "op-run-1", instructionId: "run-1", requestedAt: at, held: Object.keys(sessions), finishing: [] };
  // No gate was written for these sessions, so what a hand-back asks the gate and its processes is macOS's to prove.
  vi.spyOn(engine as unknown as { requireTakeoverReturn(): Promise<void> }, "requireTakeoverReturn").mockResolvedValue(undefined);
  vi.spyOn(ownership, "requireNoTerminal").mockResolvedValue(undefined);
  hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Returns", token: engine.record.token });
  return { ...made, engine };
}
async function resumeAll(engine: Engine, instructionId: string, pauseInstructionId = "run-1") {
  const origin = `http://127.0.0.1:${hosted!.port}`;
  const response = await fetch(`${origin}/api/live/resume-all`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" }, body: JSON.stringify({ instructionId, pauseInstructionId }) });
  return { status: response.status, body: await response.json() as { ok: boolean; code?: string; reason?: string; outcome?: string; receipt?: Receipt } };
}
const causes = (engine: Engine, id: string) => engine.latestSession(id)!.runs.map(run => run.cause);

it("goes on with every phase the pause holds, in the sessions they had, ends the run's pause, and does it once however often the press is sent", async () => {
  const { engine, done } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] }, [{ actions: [{ result: "Preflight: ready\n\n2 phases." }, { exit: 0 }] }]);
  // Beside paused work nothing works, so finished work's own conversation can be reopened (AC-SESSION-03).
  expect(buildSnapshot(engine).sessionTerminals![`preflight-${engine.record.preflight!.activities[0]!.activityId}`]).toMatchObject({ kind: "reopens" });
  expect(buildSnapshot(engine).pause.resumeAll).toEqual({ pauseInstructionId: "run-1", phases: ["1", "2"] });
  // Each paused phase's own conversation can be carried on in a terminal (AC-STOP-02).
  expect(terminalOffer(engine, "2")).toEqual({ kind: "reopens", lead: "Or carry it on in a terminal, then resume", command: expect.stringContaining(`claude --resume ${engine.latestSession("2")!.sessionId}`) });
  const pressed = await resumeAll(engine, "all-1");
  expect(pressed, JSON.stringify(pressed.body)).toMatchObject({ status: 202, body: { ok: true, outcome: "run_resumed", receipt: { resume_all: { phases: ["1", "2"], released: ["1", "2"], refused: [] } } } });
  expect(engine.record.liveControl).toBeUndefined();
  expect(buildSnapshot(engine).pause.resumeAll).toBeUndefined();
  // The same press sent again answers as it did, and starts nothing.
  const again = await resumeAll(engine, "all-1");
  expect(again.body.receipt!.id).toBe(pressed.body.receipt!.id);
  await done("1"); await done("2");
  expect([causes(engine, "1"), causes(engine, "2")]).toEqual([["launch", "person_resume"], ["launch", "person_resume"]]);
  // Another press finds no phase of that pause left.
  expect(await resumeAll(engine, "all-2")).toMatchObject({ status: 409, body: { ok: false, reason: "No phase of that pause is left to resume." } });
});

it("does the same for kiln resume --all, which names no pause, once however often it is sent, and is refused once nothing is left (AC-CLI-01)", async () => {
  const { engine, done } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] });
  const cli = cliRunner(h!);
  const target = `${h!.repository}/${engine.record.prdDirectory}`;
  const status = (await cli(["status", target, "--json"])).json();
  // Each paused phase has its own command (AC-CLI-01), the one its card shows.
  expect((status.phases_in_progress as object[])).toMatchObject(["1", "2"].map(id => ({ phase_id: id, terminal_command: { kind: "reopens", state: "current", command: (terminalOffer(engine, id) as { command: string }).command } })));
  const token = status.status_token as string;
  const sent = (id: string, ...flags: string[]) => ["resume", target, "--all", "--command-id", id, "--only-if-status-matches", token, ...flags, "--json"];
  for (const flags of [["--phase", "1"], ["--note", "Go on."]]) expect((await cli(sent("with-more", ...flags))).code, flags.join(" ")).toBe(2);
  const first = await cli(sent("cli-all"));
  expect(first.code, first.stdout).toBe(0);
  const receipt = first.json().operation as Receipt;
  await engine.commands.settled();
  const again = await cli(sent("cli-all"));
  expect((again.json().operation as Receipt)).toMatchObject({ id: receipt.id, outcome: "run_resumed", resume_all: { phases: ["1", "2"], released: ["1", "2"], refused: [] } });
  await done("1"); await done("2");
  expect([causes(engine, "1"), causes(engine, "2")]).toEqual([["launch", "person_resume"], ["launch", "person_resume"]]);
  const late = await cli(sent("cli-late"));
  expect([late.code, late.json().errors], late.stdout).toEqual([3, [expect.objectContaining({ code: "control_unavailable" })]]);
});

it("goes on with the one phase a pause still holds when kiln resume --all is sent, though the page offers only its own Resume (AC-CLI-01)", async () => {
  const { engine, done } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] });
  delete engine.record.liveControl!.holds["1"];
  expect(buildSnapshot(engine).pause.resumeAll).toBeUndefined();
  const cli = cliRunner(h!), target = `${h!.repository}/${engine.record.prdDirectory}`;
  const token = (await cli(["status", target, "--json"])).json().status_token as string;
  const sent = await cli(["resume", target, "--all", "--command-id", "cli-one", "--only-if-status-matches", token, "--json"]);
  expect(sent.code, sent.stdout).toBe(0);
  await done("2");
  expect(causes(engine, "2")).toEqual(["launch", "person_resume"]);
});

it("goes on with the phases the run's pause stopped, never the one paused on its own (AC-CLI-01)", async () => {
  const { engine, done } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] });
  // Phase 1 has the hold and the receipt its own Pause now leaves, which needs macOS to press.
  Object.assign(holdOn(engine.record, "1")!, { instructionId: "own-1", operationId: "op-own-1" });
  const all = engine.commands.all.bind(engine.commands);
  vi.spyOn(engine.commands, "all").mockImplementation(() => [...all(), { command_id: "own-1", instruction: { action: "take-over" } } as never]);
  const cli = cliRunner(h!), target = `${h!.repository}/${engine.record.prdDirectory}`;
  const token = (await cli(["status", target, "--json"])).json().status_token as string;
  const sent = await cli(["resume", target, "--all", "--command-id", "cli-mixed", "--only-if-status-matches", token, "--json"]);
  expect(sent.code, sent.stdout).toBe(0);
  await done("2");
  expect([causes(engine, "1"), causes(engine, "2")]).toEqual([["launch"], ["launch", "person_resume"]]);
  expect(holdOn(engine.record, "1")).toMatchObject({ instructionId: "own-1" });
});

it("goes on with one phase as soon as it has stopped, while the run's pause still waits for the other (AC-PAUSE-03)", async () => {
  const { engine, done } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] });
  const second = holdOn(engine.record, "2")!;
  delete second.releasedAt;
  second.state = "pending";
  const now = buildSnapshot(engine);
  expect([now.pause.run?.phase, now.pause.resumeAll]).toEqual(["pausing", undefined]);
  expect(engine.controlView("1").controls.find(one => one.name === "resume")).toMatchObject({ available: true });
  const origin = `http://127.0.0.1:${hosted!.port}`;
  const response = await fetch(`${origin}/api/resume`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "X-Kiln-Phase": "1", "Content-Type": "application/json" }, body: JSON.stringify(engine.forPhase("1", () => recoveryRequest(engine))) });
  expect([response.status, await response.json()]).toMatchObject([200, { ok: true }]);
  await done("1");
  expect([causes(engine, "1"), causes(engine, "2")]).toEqual([["launch", "person_resume"], ["launch"]]);
  expect(holdOn(engine.record, "2")).toMatchObject({ instructionId: "run-1", state: "pending" });
});

it("goes on after a second pause with the phase the first one still held too (AC-PAUSE-03)", async () => {
  const { engine, done } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] });
  // Phase 2 was resumed on its own and then paused by the next pause of the run, as its receipt and hold leave it.
  Object.assign(holdOn(engine.record, "2")!, { instructionId: "run-2", operationId: "op-run-2" });
  Object.assign(engine.record.liveControl!.run!, { instructionId: "run-2", operationId: "op-run-2", held: ["2"] });
  expect(buildSnapshot(engine).pause.resumeAll).toEqual({ pauseInstructionId: "run-2", phases: ["1", "2"] });
  expect(await resumeAll(engine, "all-1", "run-2")).toMatchObject({ status: 202, body: { receipt: { resume_all: { phases: ["1", "2"], released: ["1", "2"], refused: [] } } } });
  await done("1"); await done("2");
  expect(engine.record.liveControl).toBeUndefined();
});

it("leaves a phase that can't go on stopped with its reason, and goes on with the other", async () => {
  const { engine, done } = await paused({ 1: [{ ...stopped, noTranscript: true }], 2: [stopped, finishing("2")] });
  // Its command starts a new session told where the work stands, in the phase's folder; with that folder gone, one that settles it.
  const folder = engine.placeOf("1").folder;
  expect(terminalOffer(engine, "1")).toMatchObject({ kind: "starts_new", lead: "Or carry it on in a terminal, then resume", command: expect.stringContaining(`cd ${folder} && claude 'Phase 1 was paused part way. Read `), told: expect.stringContaining("> Stopped where it was.") });
  renameSync(folder, `${folder}-moved`);
  expect(terminalOffer(engine, "1")).toMatchObject({ kind: "starts_new", lead: "Fix it in a terminal, then resume", command: expect.stringContaining(`cd ${engine.worktreePath} && claude 'The folder phase 1 is built in is missing. Read `), told: expect.stringContaining(folder) });
  renameSync(`${folder}-moved`, folder);
  const pressed = await resumeAll(engine, "all-1");
  expect(pressed, JSON.stringify(pressed.body)).toMatchObject({ status: 202, body: { ok: true, receipt: { resume_all: { released: ["2"], refused: [{ phase: "1" }] } } } });
  expect(pressed.body.receipt!.resume_all!.refused[0]!.reason).toMatch(/\S/);
  expect(holdOn(engine.record, "1")).toMatchObject({ instructionId: "run-1" });
  expect(holdOn(engine.record, "2")).toBeUndefined();
  expect(engine.record.liveControl!.run).toBeUndefined();
  await done("2");
  expect(causes(engine, "1")).toEqual(["launch"]);
});

it("settles a press Kiln stopped part way through from the holds: what went on isn't resumed again, and the rest stays paused", async () => {
  const { engine } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] });
  delete engine.record.liveControl!.holds["1"];
  // Phase 2 is held by an earlier pause than the run's latest.
  Object.assign(engine.record.liveControl!.run!, { instructionId: "run-2" });
  const recover = (engine as unknown as { reconcileControl(receipt: Receipt): Receipt | undefined }).reconcileControl.bind(engine);
  const interrupted = { id: "op-all", command_id: "all-1", execution_id: engine.record.executionId, state: "in_progress", stage: "applying", outcome: null, reason: null, effects: { session: "resumed", plan: "not_advanced" }, resume_all: { phases: ["1", "2"], released: ["1"], refused: [] }, instruction: { action: "resume-all", inputs: { pause_instruction_id: "run-1" } } } as unknown as Receipt;
  expect(recover(interrupted)).toMatchObject({ state: "completed", outcome: "run_resumed", resume_all: { released: ["1"], refused: [{ phase: "2", reason: "Kiln stopped before it resumed this phase. Press Resume on it to carry on." }] } });
  expect(engine.record.liveControl!.run).toBeUndefined();
  expect(holdOn(engine.record, "2")).toMatchObject({ instructionId: "run-1" });
  // Nothing of the pause had gone on: it still stands, and the press applied nothing.
  expect(recover({ ...interrupted, resume_all: { phases: ["2"], released: [], refused: [] } } as Receipt)).toMatchObject({ state: "failed", outcome: "not_applied" });
});

it("goes on with the others when it can't tell whether one went on, and settles that press from the holds", async () => {
  const { engine, done } = await paused({ 1: [stopped, finishing("1")], 2: [stopped, finishing("2")] });
  const inside = engine as unknown as { applyControl(action: string, inputs: unknown, receipt: Receipt): Promise<unknown> };
  const real = inside.applyControl.bind(engine);
  let first = true;
  vi.spyOn(inside, "applyControl").mockImplementation((action, inputs, receipt) => {
    if (action === "resume" && first) { first = false; return Promise.reject(new Error("Dispatch outcome is uncertain.")); }
    return real(action, inputs, receipt);
  });
  const pressed = await resumeAll(engine, "all-1");
  expect(pressed.body.receipt!.resume_all).toMatchObject({ released: ["2"], refused: [{ phase: "1", reason: "Dispatch outcome is uncertain." }] });
  expect(pressed.body.receipt).toMatchObject({ state: "completed", outcome: "run_resumed" });
  expect(holdOn(engine.record, "1")).toMatchObject({ instructionId: "run-1" });
  expect(holdOn(engine.record, "2")).toBeUndefined();
  await done("2");
});

it("isn't offered while a phase of the pause is still stopping", async () => {
  const { engine } = await paused({ 1: [stopped], 2: [stopped] });
  delete (engine.record.liveControl!.holds["2"] as { releasedAt?: string }).releasedAt;
  delete engine.record.liveControl!.run;
  expect(buildSnapshot(engine).pause.resumeAll).toBeUndefined();
  expect(await resumeAll(engine, "all-1")).toMatchObject({ status: 409, body: { ok: false, reason: "Kiln is still pausing the run. Resume them all once it has paused." } });
});
