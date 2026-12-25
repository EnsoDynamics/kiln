// An instruction whose result Kiln can't tell (Kiln Run It Again AC-HOLD-02, AC-HOLD-03): what the
// run shows and refuses while it is held, Exit Kiln past it, and Stop waiting and check the run,
// from the page and from `kiln stop-waiting`. Real engine, real Git, the run's own server and
// processes, and the real command line; no paid model calls.

import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { probeRun } from "../control/client.js";
import { readReceipts, type Receipt } from "../control/commands.js";
import { readWork } from "../control/private-state.js";
import { runLine } from "../control/run-line.js";
import { homeExit } from "../home/home.js";
import { scanRepository, type HomeItem } from "../home/scan.js";
import { runKilnCommand } from "../kiln-command.js";
import { readPrdRecord, readSessionRecord } from "../state/records.js";
import { stateRoot } from "../state/state-files.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type HarnessOptions, type ScenarioSession } from "../test-support/engine-harness.js";
import { holdInstruction } from "../test-support/held-instruction.js";
import { failingLaunches, instruct, killedOutright, processRunning, recordsOf, submitTo } from "../test-support/launch-failures.js";
import { drivenRun, gates, parallelSession, planOf } from "../test-support/parallel-run.js";
import { saidWorking } from "../test-support/working-marks.js";
import type { ExitNotice } from "./engine.js";
import { setPreflightDue } from "./preflight.js";
import { buildSnapshot, type Snapshot } from "./snapshot.js";

let h: Harness; const folders: string[] = [];
let hosted: Awaited<ReturnType<typeof startFixtureController>> | undefined;
afterEach(async () => { vi.restoreAllMocks(); hosted?.release(); await hosted?.server.close(); hosted = undefined; await h?.cleanup(); for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

const asking: ScenarioSession = { actions: [{ result: "Which table?" }, { exit: 0 }] };
const rest = [landingSession("src/two.txt"), landingSession("src/three.txt"), pullRequestSession()];
const view = () => buildSnapshot(h.engine);
const receipt = (id: string) => h.engine.commands.all().find(one => one.id === id)!;

async function host(): Promise<void> {
  hosted = await startFixtureController({ engine: h.engine, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
}
/** A press on the run's page, with the status token it shows. */
async function press(path: string, options: { body?: unknown; token?: string; id?: string } = {}) {
  const { origin } = new URL(hosted!.server.address);
  const response = await fetch(`${origin}${path}`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": h.engine.record.token!, "X-Kiln-Status": options.token ?? h.engine.controlView().token, "X-Kiln-Command-Id": options.id ?? crypto.randomUUID(), ...(options.body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }) });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}
async function kiln(...args: string[]) {
  let stdout = ""; let stderr = "";
  const [name, ...more] = args;
  const code = await runKilnCommand([name!, join(h.repository, h.engine.record.prdDirectory!), ...more], { cwd: h.sandbox.root, env: h.env, stdout: { write: (text: string) => (stdout += text) }, stderr: { write: (text: string) => (stderr += text) } });
  return { code, stdout, stderr, json: () => JSON.parse(stdout) as Record<string, unknown> & { errors: { code: string; message: string }[] } };
}
/** What a program sends an agent, in the file its command names. */
const said = () => { const file = join(h.sandbox.root, "said.txt"); writeFileSync(file, "Use the new table."); return file; };
const safely = (id: string, token = h.engine.controlView().token) => ["--only-if-status-matches", token, "--command-id", id, "--json"];

/** Each change of this run that is saved without an instruction of its own, sent as its page sends it. */
async function changesOfTheirOwn(repository: { github: string; baseBranch: string }) {
  const { executionId, developmentAuthorization } = h.engine.record;
  return [
    await press("/api/development-authorization", { body: { executionId, authorizationRevision: developmentAuthorization!.revision, target: { repository: `github.com/${repository.github}`, baseBranch: repository.baseBranch } } }),
    await press("/api/billing/approval", { body: { executionId, readingId: "a-reading", kind: "paid", approved: true } }),
    await press("/api/requirements-plan/read"),
    await press("/api/model-defaults", { body: { save: { target: "this_prd", changes: { fallback: { use: "everything" } } } } }),
  ];
}
/** A run stopped on phase 1's question. */
async function stopped(options: Partial<HarnessOptions> = {}): Promise<void> {
  h = await createHarness({ sessions: [asking, ...rest], ...options });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  expect(view().feature.state).toBe("needs_you");
}
/** Kiln's git, which waits while its `held` file exists, or only a call that says `only` does. The harness's own git calls stay real. */
function heldGit(only = "") {
  const folder = mkdtempSync(join(tmpdir(), "kiln-git-")); folders.push(folder);
  const git = join(folder, "git"); const held = join(folder, "held");
  writeFileSync(git, `#!/bin/sh\ncase "$*" in *"${only}"*) while [ -e "${held}" ]; do sleep 0.05; done;; esac\nexec git "$@"\n`);
  chmodSync(git, 0o755);
  return { git, hold: () => writeFileSync(held, ""), release: () => rmSync(held, { force: true }) };
}
/** A run whose phase 1 has landed its work and waits at a gate, still working. */
async function working(options: Partial<HarnessOptions> = {}) {
  h = await createHarness({ sessions: [], ...options });
  const gate = gates(h); const first = landingSession("src/one.txt");
  first.actions.splice(-2, 0, { touch: `${gate.path("one")}.here` }, { waitForFile: gate.path("one") });
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first, ...rest] }));
  await h.engine.start({ refinementConfirmed: true });
  await gate.reached("one");
  return gate;
}
/** A run whose phase 1 landed while an instruction was held, so its next step waits. */
async function heldAtBoundary(): Promise<Receipt> {
  const gate = await working();
  const held = await holdInstruction(h.engine, h.stateDirectory);
  // Its session works on, and the run says both.
  expect(view()).toMatchObject({ feature: { state: "needs_you", underlyingState: "implementing" }, heldInstruction: { receiptId: held.id }, current: { phaseId: "1" } });
  expect(runLine(h.engine, view())).toMatchObject({ working: false, going_on: { text: "Implementing phase 1", since: recordsOf(h.engine, "1")[0]!.runs[0]!.startedAt } });
  gate.open("one");
  return held;
}

describe("a held instruction", () => {
  it("is named on the page, in kiln status and by every refusal, whichever way the refused one came", async () => {
    await stopped();
    const held = await holdInstruction(h.engine, h.stateDirectory);
    await host();
    const facts = { receipt_id: held.id, command: "model", origin: "command_line", accepted_at: held.accepted_at };
    expect(view()).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: "1" }, heldInstruction: { receiptId: held.id, command: "model", label: "Change the Audits model", origin: "command_line", at: held.accepted_at, stopWaiting: { available: true } } });
    const calls = h.claudeCalls().length;
    const target = h.engine.phaseRecoveryTarget();
    const repository = h.engine.record.repositories![0]!;
    const refusals = [
      await press("/api/settings", { body: { keepAwake: false } }),
      ...await changesOfTheirOwn(repository),
      await press("/api/start", { body: {} }),
      await press("/api/check-again", { body: { target, intent: "verify" } }),
      await press("/api/resume", { body: { target } }),
      await press("/api/model", { body: { target: "audits", choice: "default" } }),
      await press("/api/pause"),
      await press("/api/reset"),
      await press("/api/control/v1/continuation/start-from", { body: { newFromBase: true } }),
    ];
    for (const [index, refused] of refusals.entries()) {
      expect(refused, String(index)).toMatchObject({ status: 409, body: { ok: false, held_by: facts } });
      expect(refused.body.reason ?? (refused.body.errors as { message: string }[])[0]!.message, String(index)).toMatch(/^Kiln can’t tell whether “Change the Audits model” finished \(given from the command line at .+\)/);
    }
    // A program's is refused the same way, and says the same when it is sent again once the first is released.
    const token = h.engine.controlView().token;
    const settings = ["settings", "--keep-awake", "off", ...safely("a-bot", token)];
    const refused = await kiln(...settings);
    expect(refused.code, refused.stdout).toBe(3);
    expect(refused.json()).toMatchObject({ ok: false, held_by: facts, errors: [{ code: "busy" }] });
    // So is one the run couldn't take anyway, before the journal sees it. One that is invalid in itself is told that.
    for (const [name, ...inputs] of [["message", "--message-file", said()], ["take-over"], ["model", "--phase", "1", "--agent", "claude_code", "--model", "haiku", "--effort", "low"]] as [string, ...string[]][]) {
      const answer = await kiln(name, ...inputs, ...safely(`held-${name}`, token));
      expect(answer.code, `${name} ${answer.stdout}${answer.stderr}`).toBe(3);
      expect(answer.json(), name).toMatchObject({ ok: false, held_by: facts, errors: [{ code: "busy", message: expect.stringContaining("Change the Audits model") }] });
    }
    const invalid = (await press("/api/control/v1/commands", { body: { command_id: "no-text", execution_id: h.engine.record.executionId, status_token: token, action: "message", inputs: {} } })).body;
    expect(invalid).toMatchObject({ ok: false, errors: [{ code: "invalid_input" }] }); expect(invalid).not.toHaveProperty("held_by");
    const status = (await kiln("status", "--json")).json();
    expect(status).toMatchObject({ state: "needs_you", held_instruction: facts, check_failed: null });
    expect(status.controls).toEqual(expect.arrayContaining([expect.objectContaining({ name: "stop-waiting", available: true }), expect.objectContaining({ name: "settings", available: false, reason: expect.stringContaining("Change the Audits model") }), expect.objectContaining({ name: "exit", available: true })]));
    expect((await kiln("status")).stdout).toMatch(/^Held instruction: model, given from the command line at .+kiln stop-waiting records it as not finished/);

    // Stop waiting takes only the page's own token.
    expect(await press("/api/stop-waiting", { token: `${h.engine.record.executionId}:older` })).toMatchObject({ status: 409, body: { code: "stale_status_token" } });
    const id = crypto.randomUUID();
    // What the held one had asked the step to do next goes with it.
    h.engine["requestedResume"] = { phaseKey: "1", cause: "person_resume" };
    const [released, again] = await Promise.all([press("/api/stop-waiting", { id, token }), press("/api/stop-waiting", { id, token })]);
    for (const one of [released, again]) expect(one).toMatchObject({ status: 200, body: { ok: true, outcome: "stopped_waiting", released: [held.id] } });
    expect(readReceipts(h.stateDirectory).find(one => one.id === held.id)).toMatchObject({ state: "failed", outcome: "not_finished", released_by: { origin: "browser" } });
    expect(readReceipts(h.stateDirectory).filter(one => one.instruction.action === "stop-waiting" && one.state === "completed")).toHaveLength(1);
    // Where the run stands: its stop, with nothing started and nothing held back.
    expect(view()).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: "1" } });
    expect(view().heldInstruction).toBeUndefined(); expect(view().restartReview).toBeUndefined();
    expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toBeUndefined();
    await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(calls);
    expect(await press("/api/stop-waiting")).toMatchObject({ status: 409, body: { code: "control_unavailable" } });
    expect((await kiln(...settings)).json()).toMatchObject({ ok: false, held_by: facts, errors: [{ code: "busy" }] });
    expect(await press("/api/settings", { body: { keepAwake: false } })).toMatchObject({ status: 200 });
    expect(h.engine.commands.all().at(-1)).toMatchObject({ origin: "browser", instruction: { action: "settings" } });
  });

  it("holds the next step back, and releasing it leaves that step for Resume Kiln, across a restart with --resume too", async () => {
    const held = await heldAtBoundary();
    await waitFor(() => !view().exit?.working); await h.engine.settled();
    // The step ended, and nothing follows it while the instruction is held: nothing on the page says it works.
    expect(runLine(h.engine, view())).toMatchObject({ working: false }); expect(runLine(h.engine, view()).going_on).toBeUndefined();
    expect(view().phases.find(row => row.id === "1")!.state).not.toBe("implementing"); expect(view().current).toBeUndefined();
    expect(h.engine.record.phases["1"]!.doneAt).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(1);
    await host();
    const answer = await kiln("stop-waiting", ...safely("let-go"));
    expect(answer.code, answer.stdout).toBe(0);
    await h.engine.commands.settled("let-go");
    expect((await kiln("command-status", "--command-id", "let-go", "--json")).json()).toMatchObject({ released: [held.id], operation: { state: "completed", outcome: "stopped_waiting" } });
    expect(receipt(held.id)).toMatchObject({ state: "failed", outcome: "not_finished", released_by: { origin: "command_line" } });
    const ready = () => {
      expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
      expect(view()).toMatchObject({ feature: { state: "paused" }, restartReview: { activityKey: "2b", action: "start" } });
      expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toMatchObject({ state: "ready", releasedReceiptId: held.id });
      expect(h.claudeCalls()).toHaveLength(1);
    };
    await h.engine.settled(); ready();
    hosted!.release(); await hosted!.server.close(); hosted = undefined;
    await h.engine.stop("sigint");
    h.engine = h.reopenFromDisk();
    expect(await h.engine.prepare()).toEqual({ ok: true });
    await h.engine.decide({ resume: true }); await h.engine.settled(); ready();
    // The new process reads the agents first.
    await waitFor(() => h.engine.installedAgents().every(id => !h.engine.readers[id].state.pending));
    const went = await instruct(h.engine, "continue");
    expect(went, JSON.stringify(went)).toMatchObject({ state: "completed" });
    await waitFor(() => h.claudeCalls().length === 2);
    expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toBeUndefined();
    await waitFor(() => h.engine.currentlyComplete, 60_000);
  });

  it("never holds Exit Kiln back: one waiting for the step exits as it ends, and one from the command line exits an idle run", async () => {
    const held = await heldAtBoundaryExit();
    expect(readReceipts(h.stateDirectory).find(one => one.id === held.id)).toMatchObject({ state: "indeterminate" });
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("never holds Exit now back, which interrupts the step going on and leaves the instruction for the next start (AC-HOLD-02)", async () => {
    const ended: Promise<unknown>[] = [];
    h = await createHarness({ sessions: [{ actions: [{ touch: "started" }, { work: "npm test" }] }], engineOptions: { onExit: () => { ended.push(h.engine.stop("sigterm")); } } });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(join(h.engine.worktreePath, "started")) && !h.engine.commands.busy);
    const held = await holdInstruction(h.engine, h.stateDirectory, { origin: "browser" });
    await host();
    const told: ExitNotice[] = []; h.engine.onExited(exit => told.push(exit));
    const { pid } = recordsOf(h.engine, "1")[0]!.runs[0]!; expect(processRunning(pid!)).toBe(true);
    expect(await press("/api/exit", { body: { mode: "now" } })).toMatchObject({ status: 200, body: { ok: true, outcome: "exited" } });
    await waitFor(() => ended.length > 0); await Promise.all(ended);
    expect(told).toMatchObject([{ via: "browser", interrupted: [{ doing: "Implementing phase 1" }] }]);
    expect(processRunning(pid!)).toBe(false);
    expect(readSessionRecord(h.stateDirectory, "1", recordsOf(h.engine, "1")[0]!.sessionId)!.runs).toMatchObject([{ interruptedBy: "sigint", endedAt: expect.any(String) }]);
    expect(readReceipts(h.stateDirectory).find(one => one.id === held.id)).toMatchObject({ state: "indeterminate" });
  });

  it.each(["waiting at a usage limit", "whose next launch the exit holds back"])("never holds an exit after the current step back with phases in parallel and one %s", async kind => {
    const limited = kind.includes("limit");
    const launches = failingLaunches(limited ? [] : ["ok", "fails"]);
    const run = await drivenRun(["None", "None", "None"], { engineOptions: { launchControls: launches.controls, launchBackoffMs: [60_000, 60_000] } });
    h = run.h;
    const refused: ScenarioSession = { actions: [{ touch: `${run.gate.path("1")}.here` }, { waitForFile: run.gate.path("1") }, { refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] };
    run.script({ 1: [limited ? refused : parallelSession("src/1.txt", { waits: run.gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: run.gate.path("2") })], 3: [parallelSession("src/3.txt")] });
    await h.engine.start({ refinementConfirmed: true });
    let atStep = "2";
    if (limited) {
      await run.gate.reached("1", "2"); run.gate.open("1");
      await waitFor(() => h.engine.record.phases["1"]?.wait !== undefined && h.engine.phaseState("1") === "waiting");
    } else {
      const unsent = () => ["1", "2"].find(id => h.engine.record.phases[id]?.sessionIds.length && recordsOf(h.engine, id)[0]!.runs[0]?.launchError !== undefined && recordsOf(h.engine, id)[0]!.runs[0]!.endedAt !== undefined);
      await waitFor(() => unsent() !== undefined);
      atStep = unsent() === "1" ? "2" : "1"; await run.gate.reached(atStep);
    }
    await waitFor(() => !h.engine.commands.busy && !h.engine.commands.all().some(one => one.state === "in_progress"));
    const calls = h.claudeCalls().length;
    const held = await holdInstruction(h.engine, h.stateDirectory);
    await host();
    let exited = false; h.engine.onExited(() => { exited = true; });
    const doing = () => runLine(h.engine, view());
    if (limited) {
      // The home's exit waits for the phase at its step, and for nothing once it ends.
      h.engine.holdForHomeExit();
      expect(h.engine.heldForExit).toBe(false); expect(doing().going_on).toMatchObject({ text: expect.stringContaining(`phase ${atStep}`) });
      run.gate.open(atStep); await waitFor(() => h.engine.heldForExit);
      expect(doing()).toMatchObject({ working: false }); expect(doing().going_on).toBeUndefined();
      expect(h.engine.exitModes()).toEqual(["nothing_working"]);
      h.engine.liftExitHold("home");
    }
    // The look for a next phase that the instruction set off may end as this is pressed, and a press on what was shown before it is told to refresh.
    let pressed: Awaited<ReturnType<typeof press>>;
    await waitFor(async () => { pressed = await press("/api/exit", { body: { mode: "after_current_step" } }); return pressed.body.code !== "stale_status_token"; });
    expect(pressed!).toMatchObject({ status: 200, body: { ok: true } });
    if (!limited) { expect(view().exit).toMatchObject({ waiting: true, working: true }); expect(exited).toBe(false); run.gate.open(atStep); }
    await waitFor(() => exited);
    // It interrupted nothing, started nothing, and leaves the instruction for the next start.
    expect(h.engine.workingSessions).toBe(0);
    expect(h.claudeCalls()).toHaveLength(calls); expect(h.engine.record.phases["3"]).toBeUndefined();
    expect(readReceipts(h.stateDirectory).find(one => one.id === held.id)).toMatchObject({ state: "indeterminate" });
  });

  it("is left for the next start by kiln exit, which works while the run is idle", async () => {
    await stopped();
    const held = await holdInstruction(h.engine, h.stateDirectory);
    await host();
    // One given with a name, as a Mark complete is, shows it on the page and in kiln status.
    held.instruction.inputs.by = "Alex";
    expect(view().heldInstruction).toMatchObject({ origin: "command_line", by: "Alex" });
    expect((await kiln("status", "--json")).json()).toMatchObject({ held_instruction: { by: "Alex" } });
    delete held.instruction.inputs.by;
    let exited = false; h.engine.onExited(() => { exited = true; });
    const answer = await kiln("exit", ...safely("exit-now"));
    expect(answer.code, answer.stdout).toBe(0);
    await waitFor(() => exited);
    hosted!.release(); await hosted!.server.close(); hosted = undefined;
    await h.engine.stop("sigint");
    h.engine = h.reopenFromDisk();
    expect(await h.engine.prepare()).toEqual({ ok: true });
    await h.engine.decide({ review: true }); await h.engine.settled();
    expect(view()).toMatchObject({ feature: { state: "needs_you" }, heldInstruction: { receiptId: held.id, stopWaiting: { available: true } } });
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("is named and released from the command line while the run's folder is missing too", async () => {
    await stopped();
    const held = await holdInstruction(h.engine, h.stateDirectory);
    rmSync(h.engine.worktreePath, { recursive: true, force: true });
    await h.engine.checkFoldersAgain();
    await host();
    expect(view()).toMatchObject({ feature: { state: "folder_missing" }, heldInstruction: { receiptId: held.id, stopWaiting: { available: true } } });
    const status = (await kiln("status", "--json")).json();
    expect(status).toMatchObject({ state: "folder_missing", held_instruction: { receipt_id: held.id, command: "model", origin: "command_line" }, storage_fault: null, check_failed: null });
    const stopWaiting = () => (status.controls as { name: string; available: boolean; invocation: string[] | null }[]).find(one => one.name === "stop-waiting");
    expect(stopWaiting()).toMatchObject({ available: true, invocation: ["kiln", "stop-waiting", expect.any(String)] });
    expect((await kiln("status")).stdout).toMatch(/^Held instruction: model, given from the command line at .+kiln stop-waiting records it as not finished/);
    // With no Kiln running it is still named, from what was last saved.
    hosted!.release(); await hosted!.server.close(); hosted = undefined;
    expect((await kiln("status", "--json")).json()).toMatchObject({ controller: "stopped", state: "folder_missing", held_instruction: { receipt_id: held.id } });
    await host();
    const answer = await kiln("stop-waiting", ...safely("let-go"));
    expect(answer.code, answer.stdout).toBe(0);
    await h.engine.commands.settled("let-go"); await h.engine.settled();
    expect(receipt(held.id)).toMatchObject({ state: "failed", outcome: "not_finished", released_by: { origin: "command_line" } });
    const after = (await kiln("status", "--json")).json();
    expect(after).toMatchObject({ state: "folder_missing", held_instruction: null });
    expect((await kiln("status")).stdout).not.toContain("Held instruction");
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("stays released when the run can't be read, which only Check again then tries, starting nothing", async () => {
    const gate = await working();
    const held = await holdInstruction(h.engine, h.stateDirectory);
    gate.open("one");
    await waitFor(() => !view().exit?.working); await h.engine.settled();
    await host();
    // A read that throws can't be brought about from outside: an unreadable folder, plan or commit each has a stop of its own.
    const read = vi.spyOn(h.engine as unknown as { readPlan(): Promise<never> }, "readPlan").mockRejectedValue(new Error("The plan's folder could not be listed."));
    const answer = await press("/api/stop-waiting");
    expect(answer).toMatchObject({ status: 503, body: { ok: false, code: "check_unavailable", released: [held.id] } });
    expect(readReceipts(h.stateDirectory).find(one => one.id === held.id)).toMatchObject({ state: "failed", outcome: "not_finished" });
    const failed = () => {
      expect(view()).toMatchObject({ feature: { state: "paused" }, restartReviewCheckFailed: { releasedReceiptId: held.id, error: "The plan's folder could not be listed." } });
      expect(view().needsYou).toBeUndefined(); expect(view().restartReview).toBeUndefined();
      expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toMatchObject({ state: "check_failed" });
    };
    failed();
    const status = (await kiln("status", "--json")).json();
    expect(status).toMatchObject({ state: "paused", held_instruction: null, check_failed: { reason: expect.any(String), released_receipt_id: held.id } });
    const available = (status.controls as { name: string; available: boolean }[]).filter(one => one.available).map(one => one.name);
    expect(available.sort()).toEqual(["cancel-exit", "check-again", "exit", "handoff", "reset"]);
    for (const [index, refused] of (await changesOfTheirOwn(h.engine.record.repositories![0]!)).entries()) expect(refused, String(index)).toMatchObject({ status: 409, body: { ok: false, reason: expect.stringContaining("Check again first.") } });
    for (const [path, body] of [["/api/settings", { keepAwake: false }], ["/api/start", {}], ["/api/model", { target: "audits", choice: "default" }], ["/api/pause", undefined]] as const) expect(await press(path, { body }), path).toMatchObject({ status: 409, body: { ok: false } });
    // Still unreadable.
    expect(await press("/api/check-again")).toMatchObject({ status: 503, body: { code: "check_unavailable" } });
    failed();
    read.mockRestore();
    const checked = await kiln("check-again", ...safely("read-again"));
    expect(checked.code, checked.stdout).toBe(0);
    await h.engine.commands.settled("read-again"); await h.engine.settled();
    expect(view()).toMatchObject({ feature: { state: "paused" }, restartReview: { activityKey: "2b", action: "start" } });
    expect(view().restartReviewCheckFailed).toBeUndefined();
    expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toMatchObject({ state: "ready" });
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("is still released, and the run read, by the next start when Kiln was killed while it read the run", async () => {
    const git = heldGit();
    await stopped({ git: git.git });
    const held = await holdInstruction(h.engine, h.stateDirectory);
    const later = await holdInstruction(h.engine, h.stateDirectory, { action: "settings", inputs: { keep_awake: false } }).catch((error: unknown) => error);
    expect(later).toBeInstanceOf(Error);  // Nothing else is taken while one is held.
    git.hold();
    submitTo(h.engine, "stop-waiting");
    await waitFor(() => readReceipts(h.stateDirectory).find(one => one.id === held.id)?.outcome === "not_finished");
    expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toMatchObject({ state: "pending_check" });
    const killed = killedOutright(h);
    git.release();
    h.engine = await killed;
    expect(h.engine.record.restartReviewBarrier).toMatchObject({ state: "pending_check" });
    expect(await h.engine.prepare()).toEqual({ ok: true });
    await h.engine.decide({ resume: true }); await h.engine.settled();
    expect(readReceipts(h.stateDirectory).find(one => one.instruction.action === "stop-waiting")).toMatchObject({ state: "completed", outcome: "stopped_waiting" });
    expect(view()).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: "1" } });
    expect(view().heldInstruction).toBeUndefined();
    expect(h.engine.record.restartReviewBarrier).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("leaves a phase that is working alone, which goes on once its step ends", async () => {
    const run = await drivenRun(["None", "None", "2"]);
    h = run.h;
    run.script({ 1: [asking], 2: [parallelSession("src/2.txt", { waits: run.gate.path("2") })], 3: [parallelSession("src/3.txt")] });
    await h.engine.start({ refinementConfirmed: true });
    await run.gate.reached("2");
    await waitFor(() => h.engine.record.phases["1"]?.stop !== undefined);
    const pid = recordsOf(h.engine, "2")[0]!.runs[0]!.pid!;
    const before = view().feature.state;
    const held = await holdInstruction(h.engine, h.stateDirectory);
    // While the session it started is alive, its step is working and no card shows: only what is refused says why.
    held.session_id = recordsOf(h.engine, "2")[0]!.sessionId;
    expect(view().heldInstruction).toBeUndefined();
    expect(view().feature.state).toBe(before);
    expect(h.engine.controlView().controls.find(one => one.name === "stop-waiting")).toMatchObject({ available: false });
    expect(h.engine.commands.heldBack).toMatchObject({ reason: expect.stringContaining("Kiln settles this instruction by itself once that process has ended"), held_by: { receipt_id: held.id } });
    delete held.session_id;
    expect(view()).toMatchObject({ feature: { state: "needs_you" }, heldInstruction: { stopWaiting: { available: true } } });
    expect(view().exit?.working).toBe(true);
    // One that doesn't say which phase it is for is held back too, and not asked for the phase.
    await host();
    for (const [name, ...inputs] of [["message", "--message-file", said()], ["take-over"], ["waive-and-advance"], ["waive-and-advance", "--confirm"]] as [string, ...string[]][])
      expect((await kiln(name, ...inputs, ...safely(crypto.randomUUID()))).json(), name).toMatchObject({ ok: false, held_by: { receipt_id: held.id }, errors: [{ code: "busy" }] });
    // Phase 2 works on beside the stopped one, which is what an exit would interrupt.
    expect(runLine(h.engine, view())).toMatchObject({ working: false, going_on: { text: expect.stringContaining("phase 2") } });
    await instruct(h.engine, "stop-waiting");
    expect(view().heldInstruction).toBeUndefined();
    expect(view().feature.state).toBe(before);
    expect(processRunning(pid)).toBe(true);
    expect(recordsOf(h.engine, "2")[0]!.runs).toHaveLength(1);
    run.gate.open("2");
    await run.done("2"); await run.done("3");
    expect(h.engine.record.phases["1"]!.doneAt).toBeUndefined();
  });

  it("leaves a phase it held back for Resume Kiln, even when an exit waiting at the time is cancelled after", async () => {
    const run = await drivenRun(["None", "None", "1"]);
    h = run.h;
    run.script({ 1: [parallelSession("src/1.txt", { waits: run.gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: run.gate.path("2") })], 3: [parallelSession("src/3.txt")] });
    await h.engine.start({ refinementConfirmed: true });
    await run.gate.reached("1"); await run.gate.reached("2");
    await holdInstruction(h.engine, h.stateDirectory);
    // Its card stops saying it works as its session ends, and its lane is at rest by then: nothing changes the page's token between the presses.
    run.gate.open("1"); await waitFor(() => h.engine.workingSessions === 1 && h.engine.phaseState("1") === "interrupted");
    await host();
    expect(await press("/api/exit", { body: { mode: "after_current_step" } })).toMatchObject({ status: 200 });
    expect(await press("/api/stop-waiting")).toMatchObject({ status: 200, body: { outcome: "stopped_waiting" } });
    // Phase 2 is still at its step, so the exit still waits for it.
    expect(view().exit).toMatchObject({ waiting: true, working: true });
    expect(await press("/api/exit/cancel")).toMatchObject({ status: 200 });
    // The next look at the schedule, which phase 2 ending brings, starts nothing either.
    run.gate.open("2"); await run.done("2"); await h.engine.settled();
    expect(h.engine.record.phases["3"]).toBeUndefined();
    expect(view().restartReview).toMatchObject({ phases: [{ activityKey: "3", action: "start" }] });
    expect(await press("/api/start", { body: {} })).toMatchObject({ status: 200 });
    await run.done("3");
  });

  it("leaves a phase that had the PRD's worktree to itself but no session yet for Resume Kiln", async () => {
    const run = await drivenRun(["None", "1"], { files: planOf(["None", "1"], { 1: "**Attended:** the person signs in" }) });
    h = run.h;
    run.script({ 1: [parallelSession("src/1.txt")], 2: [parallelSession("src/2.txt")] });
    // The instruction is lost once the worktree is ready for phase 1, before its session starts.
    const places = h.engine as unknown as { setUpPlace(...given: unknown[]): Promise<unknown> }; const setUp = places.setUpPlace.bind(h.engine); let lost = false;
    vi.spyOn(places, "setUpPlace").mockImplementationOnce(async (...given) => { const answer = await setUp(...given); await holdInstruction(h.engine, h.stateDirectory); lost = true; return answer; });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => lost); await h.engine.settled();
    expect(h.engine.record.phases["1"]).toMatchObject({ worksIn: "prd_worktree" });
    await instruct(h.engine, "stop-waiting");
    await new Promise(resolve => setTimeout(resolve, 300)); await h.engine.settled();
    expect(view().restartReview).toEqual({ activityKey: "1", action: "start" });
    expect(h.claudeCalls()).toHaveLength(0);
    expect(await instruct(h.engine, "continue")).toMatchObject({ state: "completed" });
    await run.done("1");
  });

  it("leaves a preflight that is due for Resume Kiln when every phase in progress is stopped and none can start", async () => {
    const ready: ScenarioSession = { actions: [{ skill: "enso-method:build-preflight" }, { result: "Preflight: ready\n\n2 phases." }, { exit: 0 }] };
    const run = await drivenRun(["None", "1"], { preflight: true, engineOptions: { heldReadingMs: 100 } });
    h = run.h;
    run.script({ 1: [asking], 2: [parallelSession("src/2.txt")] }, { preflightSessions: [ready, ready] });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.record.phases["1"]?.stop !== undefined); await h.engine.settled();
    const calls = h.claudeCalls().length;
    // Continue after a pause leaves one due, and an instruction is lost before its session starts.
    await holdInstruction(h.engine, h.stateDirectory); await h.engine.settled();
    setPreflightDue(h.engine.record, "unpause", new Date().toISOString());
    await instruct(h.engine, "stop-waiting");
    await new Promise(resolve => setTimeout(resolve, 300)); await h.engine.settled();
    const waits = (key: unknown) => { expect(view().restartReview).toMatchObject({ phases: [{ activityKey: key, action: "start" }] }); expect(h.claudeCalls()).toHaveLength(calls); };
    waits("preflight-planned");
    // So is one held because the account couldn't be read, which Kiln reads again by itself.
    h.env.KILN_STANDIN_ACCOUNT = join(h.sandbox.root, "no-such-account.json");
    await instruct(h.engine, "continue");
    await waitFor(() => h.engine.record.billing?.hold !== undefined && !h.engine.commands.busy);
    await holdInstruction(h.engine, h.stateDirectory); await h.engine.settled();
    await instruct(h.engine, "stop-waiting");
    const allocated = `preflight-${h.engine.record.preflight!.activities.at(-1)!.activityId}`; waits(allocated);
    delete h.env.KILN_STANDIN_ACCOUNT;
    await waitFor(() => h.engine.record.billing?.hold === undefined);
    await h.engine.commands.settled(); await new Promise(resolve => setTimeout(resolve, 300)); waits(allocated);
    expect(await instruct(h.engine, "continue")).toMatchObject({ state: "completed" });
    await waitFor(() => h.engine.record.preflight?.activities.at(-1)?.trigger === "unpause" && h.engine.record.preflight.activities.at(-1)?.result?.outcome === "ready");
    expect(h.claudeCalls()).toHaveLength(calls + 1);
  });

  it("leaves a phase that had its place but no session yet for Resume Kiln", async () => {
    const git = heldGit("worktree add");
    const run = await drivenRun(["None", "None", "1"], { git: git.git });
    h = run.h;
    run.script({ 1: [parallelSession("src/1.txt", { waits: run.gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: run.gate.path("2") })], 3: [parallelSession("src/3.txt")] });
    await h.engine.start({ refinementConfirmed: true });
    await run.gate.reached("1"); await run.gate.reached("2");
    // Phase 3 takes phase 1's place, and the instruction is lost while its workspace is made.
    git.hold(); run.gate.open("1");
    await waitFor(() => h.engine.record.phases["3"] !== undefined);
    await holdInstruction(h.engine, h.stateDirectory);
    git.release();
    await waitFor(() => existsSync(run.own("3")) && h.engine.phaseState("3") === "interrupted");
    expect(recordsOf(h.engine, "3").flatMap(one => one.runs)).toEqual([]);
    await instruct(h.engine, "stop-waiting");
    const waits = () => expect(view().restartReview).toMatchObject({ phases: [{ activityKey: "3", action: "start" }] });
    waits();
    // Neither the read that follows nor the next look at the schedule, which phase 2 ending brings, starts it.
    run.gate.open("2"); await run.done("2"); await h.engine.settled(); waits();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(await instruct(h.engine, "continue")).toMatchObject({ state: "completed" });
    await run.done("3");
  });

  it.each(["one at a time", "in parallel"])("leaves a step whose account couldn't be read for Resume Kiln, with phases %s, though Kiln reads the account again by itself", async way => {
    const options = { engineOptions: { heldReadingMs: 100 } };
    const unread = () => { h.env.KILN_STANDIN_ACCOUNT = join(h.sandbox.root, "no-such-account.json"); };
    let next = "2b"; const done = () => waitFor(() => h.engine.record.phases[next]?.doneAt !== undefined, 60_000); let letGo: (() => void) | undefined;
    if (way === "in parallel") {
      const run = await drivenRun(["None", "None", "1"], options);
      h = run.h; next = "3"; letGo = () => run.gate.open("2");
      run.script({ 1: [parallelSession("src/1.txt", { waits: run.gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: run.gate.path("2") })], 3: [parallelSession("src/3.txt")] });
      await h.engine.start({ refinementConfirmed: true });
      await run.gate.reached("1"); await run.gate.reached("2");
      unread(); run.gate.open("1");
    } else {
      const gate = await working(options);
      unread(); gate.open("one");
    }
    await waitFor(() => h.engine.record.billing?.hold !== undefined);
    expect(h.engine.accountCheckFailed(next)).toBe(true);
    const calls = h.claudeCalls().length;
    await waitFor(() => !h.engine.commands.busy);
    await holdInstruction(h.engine, h.stateDirectory);
    await instruct(h.engine, "stop-waiting");
    const waits = () => {
      const start = { activityKey: next, action: "start" };
      expect(view().restartReview).toMatchObject(way === "in parallel" ? { phases: [start] } : start);
      expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toMatchObject({ state: "ready" });
      expect(h.claudeCalls()).toHaveLength(calls);
    };
    waits();
    if (way === "in parallel") {
      // One that waited for its limit first keeps that wait on record until it starts, and stays listed.
      const facts = h.engine.record.phases[next]!;
      const at = new Date().toISOString();
      facts.wait = { since: at, sessionId: "refused-session", run: 0, checks: [], checkedAt: at };
      expect(h.engine.restartReview).toMatchObject({ phases: [{ activityKey: next, action: "wait" }] });
      delete facts.wait;
    }
    // The account reads again, Kiln's own look clears the hold, and the step still waits.
    delete h.env.KILN_STANDIN_ACCOUNT;
    await waitFor(() => h.engine.record.billing?.hold === undefined);
    await h.engine.commands.settled(); await new Promise(resolve => setTimeout(resolve, 300)); waits();
    expect(await instruct(h.engine, "continue")).toMatchObject({ state: "completed" });
    // The preflight Resume Kiln runs first has nothing beside it, so phase 2 ends before the step starts.
    letGo?.(); await done();
  });
});

// Catches a run that goes on saying its last step works, or says nothing, once Kiln can save none of what it does (AC-LIVE-01, AC-HOLD-02).
it("says what stopped it saving, with nothing at work, once its journal can't be written, and takes instructions again when it is started again", async () => {
  const gate = await working();
  expect(await instruct(h.engine, "settings", { keep_awake: true })).toMatchObject({ state: "completed" });
  await host();
  const journal = join(h.stateDirectory, "controls"); const saved = [...readdirSync(journal).map(name => join(journal, name)), journal];
  const modes = (mode: number) => { for (const path of saved) if (!path.endsWith(".json")) chmodSync(path, mode); };
  modes(0o500);
  try {
    const reason = "A durable control write failed. Restart to reconcile before changing work.";
    expect(await press("/api/settings", { body: { keepAwake: false } })).toMatchObject({ body: { ok: false, code: "state_write_failed" } });
    // Its session works on, so the run says so until it ends.
    expect(view()).toMatchObject({ current: { phaseId: "1" } }); expect(view().storageFault).toBeUndefined();
    gate.open("one");
    await waitFor(() => view().storageFault !== undefined);
    expect(view()).toMatchObject({ feature: { state: "needs_you" }, storageFault: { reason } });
    expect(saidWorking(h)).toEqual([]);
    expect((await kiln("status", "--json")).json()).toMatchObject({ state: "needs_you", storage_fault: { reason }, held_instruction: null });
    expect((await kiln("status")).stdout).toContain(`Kiln could not save this run: ${reason}`);
    expect(await homeLine()).toMatchObject({ group: "needsYou" });
    expect(h.claudeCalls()).toHaveLength(1);
  } finally { modes(0o700); }
  hosted!.release(); await hosted!.server.close(); hosted = undefined;
  await killedOutright(h);
  expect(await h.engine.prepare()).toEqual({ ok: true });
  await h.engine.decide({ review: true }); await h.engine.settled();
  expect(view().storageFault).toBeUndefined(); expect(saidWorking(h)).toEqual([]);
  expect(await instruct(h.engine, "settings", { keep_awake: false })).toMatchObject({ state: "completed" });
}, 60_000);

/** The run's line on the home screen that started it, asked and scanned as the home does. */
async function homeLine(): Promise<HomeItem> {
  const scan = await scanRepository({ git: { git: "git", env: h.env }, repository: { name: "acme-shop", path: h.repository }, works: [readWork(stateRoot(h.env), h.stateDirectory)], probe: probeRun, setAside: { schemaVersion: 1, repositories: {} } });
  return { ...scan.items[0]!, startedHere: true };
}
/** Presses Exit after the current step while a session works behind a held instruction. */
async function heldAtBoundaryExit(): Promise<Receipt> {
  const gate = await working();
  const held = await holdInstruction(h.engine, h.stateDirectory, { origin: "browser" });
  await host();
  let exited = false; h.engine.onExited(() => { exited = true; });
  expect(view().exit).toMatchObject({ working: true });
  // A home screen that started this run lists its step as what an exit would interrupt, though the run itself waits for the person.
  const doing = { text: "Implementing phase 1", since: recordsOf(h.engine, "1")[0]!.runs[0]!.startedAt };
  const item = await homeLine();
  expect(item).toMatchObject({ group: "needsYou", goingOn: { words: doing.text, since: doing.since } });
  expect(homeExit([item], "open")).toMatchObject({ stops: [{ id: item.id, doing }], keepsRunning: [] });
  expect(await press("/api/exit", { body: { mode: "after_current_step" } })).toMatchObject({ status: 200 });
  expect(exited).toBe(false);
  // The run's own exit page and waiting banner name that step and its time, and so would the page after Exit now (AC-HOLD-02).
  const page = await (await fetch(`${new URL(hosted!.server.address).origin}/api/snapshot`, { headers: { "X-Kiln-Token": h.engine.record.token! } })).json() as Snapshot;
  expect(page.exit).toMatchObject({ waiting: true, working: true, doing });
  expect(h.engine.doingProbe?.()).toBe(doing.text);
  // Its cancel passes too, and then the exit again.
  expect(await press("/api/exit/cancel")).toMatchObject({ status: 200 });
  expect(await press("/api/exit", { body: { mode: "after_current_step" } })).toMatchObject({ status: 200 });
  gate.open("one");
  await waitFor(() => exited, 30_000);
  return held;
}
