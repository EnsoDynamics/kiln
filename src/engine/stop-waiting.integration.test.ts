// An instruction whose result Kiln can't tell (Kiln Run It Again AC-HOLD-02, AC-HOLD-03): what the
// run shows and refuses while it is held, Exit Kiln past it, and Stop waiting and check the run,
// from the page and from `kiln stop-waiting`. Real engine, real Git, the run's own server and
// processes, and the real command line; no paid model calls.

import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readReceipts, type Receipt } from "../control/commands.js";
import { runKilnCommand } from "../kiln-command.js";
import { readPrdRecord } from "../state/records.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type HarnessOptions, type ScenarioSession } from "../test-support/engine-harness.js";
import { holdInstruction } from "../test-support/held-instruction.js";
import { instruct, killedOutright, processRunning, recordsOf, submitTo } from "../test-support/launch-failures.js";
import { drivenRun, gates, parallelSession } from "../test-support/parallel-run.js";
import { buildSnapshot } from "./snapshot.js";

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
/** Kiln's git, which waits while its `held` file exists. The harness's own git calls stay real. */
function heldGit() {
  const folder = mkdtempSync(join(tmpdir(), "kiln-git-")); folders.push(folder);
  const git = join(folder, "git"); const held = join(folder, "held");
  writeFileSync(git, `#!/bin/sh\nwhile [ -e "${held}" ]; do sleep 0.05; done\nexec git "$@"\n`);
  chmodSync(git, 0o755);
  return { git, hold: () => writeFileSync(held, ""), release: () => rmSync(held, { force: true }) };
}
/** A run whose phase 1 has landed its work and waits at a gate, still working. */
async function working() {
  h = await createHarness({ sessions: [] });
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
    ];
    for (const [index, refused] of refusals.entries()) {
      expect(refused, String(index)).toMatchObject({ status: 409, body: { ok: false, held_by: facts } });
      expect(refused.body.reason, String(index)).toMatch(/^Kiln can’t tell whether “Change the Audits model” finished \(given from the command line at .+\)/);
    }
    // A program's is refused the same way, and says the same when it is sent again once the first is released.
    const token = h.engine.controlView().token;
    const settings = ["settings", "--keep-awake", "off", ...safely("a-bot", token)];
    const refused = await kiln(...settings);
    expect(refused.code, refused.stdout).toBe(3);
    expect(refused.json()).toMatchObject({ ok: false, held_by: facts, errors: [{ code: "busy" }] });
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
    // The step ended, and nothing follows it while the instruction is held.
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
    run.gate.open("1"); await waitFor(() => h.engine.workingSessions === 1);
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
});

/** Presses Exit after the current step while a session works behind a held instruction. */
async function heldAtBoundaryExit(): Promise<Receipt> {
  const gate = await working();
  const held = await holdInstruction(h.engine, h.stateDirectory, { origin: "browser" });
  await host();
  let exited = false; h.engine.onExited(() => { exited = true; });
  expect(view().exit).toMatchObject({ working: true });
  expect(await press("/api/exit", { body: { mode: "after_current_step" } })).toMatchObject({ status: 200 });
  expect(exited).toBe(false);
  // Its cancel passes too, and then the exit again.
  expect(await press("/api/exit/cancel")).toMatchObject({ status: 200 });
  expect(await press("/api/exit", { body: { mode: "after_current_step" } })).toMatchObject({ status: 200 });
  gate.open("one");
  await waitFor(() => exited, 30_000);
  return held;
}
