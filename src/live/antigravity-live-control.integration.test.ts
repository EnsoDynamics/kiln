// Kiln Antigravity CLI AC-CTRL-01, AC-CTRL-02 and AC-CTRL-03: a message, Pause now, its
// cancellation, the takeover command and hand-back on a running Antigravity CLI phase, through the
// real engine, journal, HTTP surface and `kiln` command. The stand-in `agy` runs its commands as
// real processes on a terminal of their own, and a held lock file stands for the person's own
// terminal; scripts and packaged proof against the installed CLI are Phase 4's.
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { ANTIGRAVITY_TERMINAL_IN_USE, antigravityPresenceLock } from "../agents/antigravity-conversation.js";
import { auditKey } from "../audit/workflow.js";
import type { Receipt } from "../control/commands.js";
import type { Engine } from "../engine/engine.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { findExecutable } from "../platform/helper-process.js";
import { isProcessLive } from "../platform/process-start-time.js";
import { updatePlanFile } from "../requirements/plan.js";
import type { LocalServer } from "../server/local-server.js";
import { ownSetup, plantOwnSetup, type AgyFacts, type AgySession, type AgyStandIn } from "../test-support/agy-stand-in.js";
import { antigravityHarness } from "../test-support/antigravity-engine.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { waitFor, type Harness } from "../test-support/engine-harness.js";
import { PRD } from "../test-support/fixture-documents.js";
import { git } from "../test-support/git-repositories.js";
import { soleHold } from "../test-support/holds.js";
import { killedOutright } from "../test-support/launch-failures.js";
import { writeSettings } from "../test-support/model-choices.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { readGate } from "./gate.js";
import { pausedSentence } from "./pause-now.js";
import { canonicalLiveTarget, type LiveTarget } from "./target.js";

const supported = process.platform === "darwin" && !!findExecutable("python3", process.env);
let h: Harness | undefined; let agy: AgyStandIn; let engine: Engine; let facts: (change?: AgyFacts) => AgyFacts; let server: LocalServer | undefined; let origin: string; let root: string;
let terminal: ChildProcess | undefined; let unlock: (() => void) | undefined;
afterEach(async () => { terminal?.kill("SIGKILL"); terminal = undefined; unlock?.(); unlock = undefined; await server?.close(); server = undefined; await h?.cleanup(); h = undefined; });

type Turn = AgySession["turns"][number];
const SKILL = { skill: "implement-from-requirements" };
/** The rest of the phase: the change, the closed phase, the commit and the push. */
const finishing: Turn = [{ write: { path: "src/change.txt", content: "work\n" } }, { close: true }, { commit: "feat: the phase" }, { push: true }, { text: "Phase landed." }];
const file = (name: string) => join(root, name);
const until = (path: string) => `while [ ! -f ${path} ]; do sleep 0.05; done`;
const touch = (path: string) => writeFileSync(path, "");

/** A phase running on Antigravity CLI with its live target open. `turns` gets the sandbox's folder, for files a turn waits on. */
async function setup(turns: (root: string) => Turn[]): Promise<LiveTarget> {
  const made = await antigravityHarness([]);
  ({ h, agy, engine, facts } = made);
  root = h.sandbox.root;
  agy.setSessions([{ turns: turns(root) }]);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  // Its session is known to be opening, not one that can't be paused (Kiln Follow Your Run UI AC-PAUSE-01).
  await waitFor(() => engine.sessionOpening);
  await waitFor(() => engine.liveView()?.input?.available === true);
  // The controller the browser, the bot route and the `kiln` commands all reach.
  const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Returns", token: engine.record.token });
  server = hosted.server; unlock = hosted.release;
  origin = `http://127.0.0.1:${hosted.port}`;
  return engine.liveTarget()!;
}
async function post(path: string, body: unknown) {
  const response = await fetch(`${origin}/api/${path}`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as { receipt?: Receipt; outcome?: string; code?: string; reason?: string; ok?: boolean } };
}
/** A `kiln` command from a terminal, as a person or a bot runs it. */
async function kiln(args: string[]): Promise<{ code: number | null; body: Record<string, unknown> }> {
  const [command, ...rest] = args;
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), command!, join(h!.repository, engine.record.prdDirectory!), ...rest, "--json"], { cwd: root, env: h!.env, stdio: ["ignore", "pipe", "pipe"] });
  let output = ""; child.stdout.on("data", chunk => { output += String(chunk); });
  const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
  return { code, body: JSON.parse(output) as Record<string, unknown> };
}
const receipt = (id: string) => engine.commands.lookup(id).operation as Receipt;
const session = () => engine.latestSession("1")!;
const run = () => session().runs.at(-1)!;
const gate = () => readGate(run().live!.gateDirectory);
const conversation = () => session().antigravity!.conversationId!;
/** The prompts written to the phase's conversation: a later phase has its own. */
const written = () => agy.prompts().filter(prompt => prompt.conversation === conversation());
const prompts = () => written().map(prompt => prompt.text);
/** The sessions Kiln started: a plan reading is an `acp` run in a private folder of its own. */
const acpRuns = () => agy.runs().filter(one => one.args[0] === "acp" && !one.args.includes("--gemini-dir")).length;
const released = () => waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
/** The person opens the conversation in their own terminal: Antigravity's lock on it is held open. */
async function openInTerminal(): Promise<void> {
  const lock = antigravityPresenceLock(h!.env, conversation());
  mkdirSync(dirname(lock), { recursive: true });
  touch(lock);
  terminal = spawn("/usr/bin/tail", ["-f", lock], { stdio: "ignore" });
  await new Promise(resolve => terminal!.once("spawn", resolve));
}
async function exitTerminal(): Promise<void> {
  const gone = new Promise(resolve => terminal!.once("close", resolve));
  terminal!.kill("SIGKILL");
  await gone; terminal = undefined;
}

it.skipIf(!supported)("sends messages to the running session one at a time: Sent, then Received at its own turn's first response, with the next waiting in Kiln meanwhile (AC-CTRL-02)", async () => {
  const target = await setup(root => [
    [SKILL, { text: "Half way through the intake form." }, { waitForFile: join(root, "never") }],
    [{ waitForFile: join(root, "go") }, { thought: "They asked how far along I am." }, { text: "About halfway." }, { waitForFile: join(root, "never") }],
    [{ text: "I'll keep the labels short." }, ...finishing],
  ]);
  expect(engine.liveView()).toMatchObject({ agent: "Antigravity", available: true, input: { available: true, reason: "Antigravity reads this at its next opportunity. The current tool may finish first." } });
  // Live control needs macOS: the same attempt seen from another platform is still shown, with the reason naming Antigravity CLI.
  const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  Object.defineProperty(process, "platform", { ...platform, value: "linux" });
  try { expect(engine.liveView()).toMatchObject({ agent: "Antigravity", available: false, reason: "Pause now for Antigravity CLI needs macOS. Pause after the current activity remains available.", target: { sessionId: engine.latestSession("1")!.sessionId, providerSessionId: engine.latestSession("1")!.antigravity!.conversationId } }); }
  finally { Object.defineProperty(process, "platform", platform); }
  expect(target.providerSessionId).toBe(conversation());
  // The terminal and bot commands read the same controls as the page.
  for (const name of ["message", "take-over", "request-pause"] as const) expect(engine.controlView().controls.find(control => control.name === name)).toMatchObject({ available: true });
  const text = "  how far along are you?\n$(do-not-run) “quoted”  ";
  expect((await post("live/message", { instructionId: "m1", target, text })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("m1")).toMatchObject({ message: { delivery: "submitted", agent: "Antigravity" }, effects: { message: "submitted" } });
  expect(engine.commands.lookup("m1")).toMatchObject({ message_receipt: "Sent to session — not confirmed read" });
  // A repeat of the same ID answers from its receipt, and a different text under it is refused. Neither writes.
  expect((await post("live/message", { instructionId: "m1", target, text })).body.receipt?.id).toBe(receipt("m1").id);
  expect((await post("live/message", { instructionId: "m1", target, text: "different" })).status).toBe(409);
  // Message stays available: a second is accepted while the first hasn't been received, and waits in Kiln.
  expect(engine.liveView()?.input).toMatchObject({ available: true, pending: 1 });
  const second = await post("live/message", { instructionId: "m2", target, text: "keep the labels short" });
  expect(second.status, JSON.stringify(second.body)).toBe(202);
  await engine.commands.settled();
  expect(receipt("m2")).toMatchObject({ message: { delivery: "submitting", waiting: true } });
  // Nothing is being written for the waiting one, so the box and Pause now both stay open.
  expect(engine.liveView()).toMatchObject({ available: true, input: { available: true, pending: 2 }, messages: [{ delivery: "submitted" }, { delivery: "submitting", waiting: true }] });
  expect(prompts().slice(1)).toEqual([text]);
  touch(file("go"));
  await engine.settled();
  // Both were received, each written once and exactly as typed, in the order accepted.
  expect(prompts().slice(1)).toEqual([text, "keep the labels short"]);
  for (const id of ["m1", "m2"]) expect(receipt(id)).toMatchObject({ state: "completed", message: { delivery: "received", receivedAt: expect.any(String) }, effects: { message: "received", session: "not_started", plan: "not_advanced" } });
  expect(receipt("m2").message!.waiting).toBeUndefined();
  expect(engine.commands.lookup("m1")).toMatchObject({ message_receipt: "Received by Antigravity" });
  expect(gate()).toMatchObject({ sealed: true, inputs: { [receipt("m1").message!.uuid]: { terminal: true }, [receipt("m2").message!.uuid]: { terminal: true } } });
  // The activity ended with the turn that answered the last message, and Kiln's own check made the phase Done.
  expect(run()).toMatchObject({ exitCode: 0, result: { isError: false, text: "Phase landed." } });
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  expect(engine.record.liveControl).toBeUndefined();
  // The prompts were written on the model, effort and mode the phase was launched on (AC-CHOOSE-05).
  expect(written().map(prompt => [prompt.model, prompt.thought_level, prompt.mode])).toEqual(Array(3).fill(["gemini-4-neon", "high", "auto"]));
  // A reconnect after the write: a Kiln that saved only the submission reads the same receipt from
  // the attempt's record when it starts again, and writes nothing.
  const saved = engine.messageReceipts(target).find(one => one.command_id === "m1")!; const message = saved.message!;
  delete message.receivedAt; delete message.resultAt; delete message.evidence; message.delivery = "submitted"; saved.effects.message = "submitted";
  engine.commands.checkpoint(saved);
  engine = h!.reopenFromDisk();
  expect(receipt("m1")).toMatchObject({ state: "completed", message: { delivery: "received", receivedAt: expect.any(String) }, effects: { message: "received" } });
  expect(prompts()).toHaveLength(3);
}, 120_000);

it.skipIf(!supported)("sends a message to each running audit, which goes on to its accepted result (Kiln Follow Your Run UI AC-MESSAGE-01)", async () => {
  const files = {
    "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
    "technical-design.md": "# Design\nExport value from value.mjs.\n",
    "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  };
  ({ h, agy, engine } = await antigravityHarness([], {}, { folder: "proof", files, auditCycles: true }));
  root = h.sandbox.root;
  h.useGithubOrigin();
  // The audit submits its report through `kiln audit`, from a request file Git leaves out.
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore the request"); git(h.sandbox, h.repository, "push", "origin", "develop");
  const hosted = await startFixtureController({ engine, folderName: "proof", featureName: "Audit value", token: engine.record.token });
  server = hosted.server; unlock = hosted.release;
  // The stand-in writes its report from the audit's own prompt, so the message is sent once it has.
  const asked = (kind: string): AgySession => ({ turns: [[{ auditReport: {} }, { touch: file(kind) }, { waitForFile: file("never") }], [{ text: "I did. Audit ended." }]] });
  agy.setSessions([asked("delivery_audit"), asked("test_audit"), { turns: [[{ openPullRequest: { number: 218 } }, { text: "Opened #218." }]] }]);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  for (const kind of ["delivery_audit", "test_audit"] as const) {
    const audit = () => engine.record.completionAudits?.activities.find(one => one.kind === kind);
    await waitFor(() => existsSync(file(kind)) && engine.liveTarget()?.activityKey === auditKey(audit()!) && engine.liveView()?.input?.available === true);
    expect(engine.liveView()).toMatchObject({ agent: "Antigravity", available: true });
    const target = engine.liveTarget()!;
    expect(engine.commands.submit({ command_id: `to-${kind}`, execution_id: target.executionId, status_token: JSON.stringify(canonicalLiveTarget(target)), action: "message", inputs: { target, text: "Check the refund path too." } })).toMatchObject({ ok: true });
    await waitFor(() => receipt(`to-${kind}`).message?.delivery === "received");
    expect(receipt(`to-${kind}`)).toMatchObject({ message: { agent: "Antigravity" }, effects: { message: "received" } });
  }
  await engine.settled();
  expect(agy.prompts().filter(prompt => prompt.text === "Check the refund path too.")).toHaveLength(2);
  expect(engine.record.completionAudits!.activities.map(one => [one.kind, !!one.acceptedResult])).toEqual([["delivery_audit", true], ["test_audit", true]]);
}, 120_000);

it.skipIf(!supported)("reports a message the session ended on as Delivery uncertain and never resends it, and one still waiting as Not sent with its text kept (AC-CTRL-02)", async () => {
  const target = await setup(root => [
    [SKILL, { waitForFile: join(root, "never") }],
    // The message's own turn ends the program before any model response.
    [{ waitForFile: join(root, "go") }, { exit: 1 }],
    finishing,
  ]);
  expect((await post("live/message", { instructionId: "lost", target, text: "did this arrive?" })).status).toBe(202);
  await engine.commands.settled();
  expect((await post("live/message", { instructionId: "waiting", target, text: "and this one?" })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("waiting")).toMatchObject({ message: { delivery: "submitting", waiting: true } });
  touch(file("go"));
  await engine.settled();
  expect(receipt("lost")).toMatchObject({ state: "indeterminate", outcome: "delivery_uncertain", message: { delivery: "uncertain" }, effects: { message: "unknown" } });
  expect(receipt("lost").reason).toContain("it will never be resent automatically");
  // Only the message in Antigravity can be uncertain: the waiting one reached nothing.
  expect(receipt("waiting")).toMatchObject({ state: "failed", outcome: "input_unavailable", message: { delivery: "not_sent", text: "and this one?" }, effects: { message: "not_sent" } });
  expect(receipt("waiting").message!.waiting).toBeUndefined();
  expect(prompts().slice(1)).toEqual(["did this arrive?"]);
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  expect(soleHold(engine.record)).toMatchObject({ kind: "delivery_recovery" });
  // Resume waits for the review of that exact message, then reopens the same conversation without sending it again.
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: false, code: "message_review_required" });
  expect(acpRuns()).toBe(1);
  expect(engine.reviewMessages(target, [receipt("lost").id])).toMatchObject({ ok: true });
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(written()).toHaveLength(3);
  expect(written()[2]).toMatchObject({ conversation: target.providerSessionId, resumed: true });
  expect(prompts()[2]).not.toContain("did this arrive?");
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  expect(engine.record.liveControl).toBeUndefined();
}, 120_000);

it.skipIf(!supported)("writes no message once the account would bill separately: a new one is refused, and one waiting in Kiln reads Not sent when its turn comes (AC-BILL-01, AC-CTRL-02)", async () => {
  const target = await setup(root => [
    [SKILL, { waitForFile: join(root, "never") }],
    [{ waitForFile: join(root, "go") }, { text: "Noted." }, ...finishing],
  ]);
  expect((await post("live/message", { instructionId: "m1", target, text: "first" })).status).toBe(202);
  await engine.commands.settled();
  expect((await post("live/message", { instructionId: "m2", target, text: "second" })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("m2")).toMatchObject({ message: { delivery: "submitting", waiting: true } });
  // A Gemini API key is signed in now: Antigravity would bill each request to it.
  agy.setFacts(facts({ signIn: { email: "robin@example.com", authMethod: "api-key" }, tier: null }));
  await post("live/message", { instructionId: "m3", target, text: "third" });
  await engine.commands.settled();
  expect(receipt("m3")).toMatchObject({ state: "failed", outcome: "spending_required", reason: "The running conversation’s billing changed. Allow separate charges in the Gemini API card before resuming.", effects: { message: "not_sent" } });
  expect(receipt("m3")).toMatchObject({ message: { delivery: "not_sent", text: "third" } });
  // The first is received; the waiting one's write is checked against the same reading and never happens.
  touch(file("go"));
  await waitFor(() => receipt("m2").message!.delivery === "not_sent");
  expect(receipt("m1")).toMatchObject({ message: { delivery: "received" } });
  expect(receipt("m2")).toMatchObject({ state: "failed", message: { delivery: "not_sent", text: "second" }, effects: { message: "not_sent" } });
  await engine.settled();
  expect(prompts().slice(1)).toEqual(["first"]);
}, 120_000);

it.skipIf(!supported)("Pause now waits for what the session has under way and its cancellation lets the attempt carry on (AC-CTRL-01)", async () => {
  const target = await setup(root => [[SKILL, { command: until(join(root, "finish")) }, ...finishing]]);
  const command = until(file("finish"));
  await waitFor(() => Object.values(gate().operations).some(operation => operation.process));
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "pausing", agent: "Antigravity", stopped: false, running: [{ tool: "Bash", input: command }], cancel: { available: true } });
  // Admission of messages closed with the press.
  expect((await post("live/message", { instructionId: "held", target, text: "not now" })).status).toBe(409);
  // Two scans later the pause still waits for the command.
  await new Promise(resolve => setTimeout(resolve, 600));
  expect(gate().stop).toBeUndefined();
  expect((await post("live/cancel-take-over", { instructionId: "cancel", target, takeoverInstructionId: "pause" })).body).toMatchObject({ ok: true, outcome: "takeover_withdrawn" });
  expect(engine.record.liveControl).toBeUndefined();
  // Pause after the activity and its cancellation are the engine's own, whichever agent runs.
  expect(engine.pause()).toMatchObject({ ok: true });
  expect(engine.cancelPause()).toMatchObject({ ok: true });
  touch(file("finish"));
  await engine.settled();
  // The same attempt finished the phase: nothing was cancelled, and no second session ran.
  expect(run()).toMatchObject({ exitCode: 0, result: { isError: false, text: "Phase landed." } });
  expect(gate().stop).toBeUndefined();
  expect(session().runs).toHaveLength(1);
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
}, 120_000);

it.skipIf(!supported)("Pause now stops the session, names the background command it stopped, gives the takeover command, and hands back only once the person's terminal has exited (AC-CTRL-01, AC-CTRL-03)", async () => {
  const target = await setup(root => [
    [SKILL, { text: "Half way through the intake form." }, { command: until(join(root, "never")), background: true }, { waitForFile: join(root, "held") }, { command: "sleep 30" }, { text: "Never said." }],
    finishing,
  ]);
  const background = until(file("never"));
  // The person's own Antigravity setup: Pause now, the takeover and Resume add nothing to it and change nothing in it (AC-RUN-04, CTRL-003).
  plantOwnSetup(agy.env.HOME);
  const setupBefore = ownSetup(agy.env.HOME);
  await waitFor(() => Object.values(gate().operations).some(operation => operation.process));
  const left = Object.values(gate().operations).find(operation => operation.process)!.process!;
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  expect(soleHold(engine.record)).toMatchObject({ state: "pending" });
  expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "pausing", agent: "Antigravity", running: [{ tool: "Bash", input: background }] });
  // The agent moves on to another command: the turn is cancelled there, and the conversation is released.
  touch(file("held"));
  await engine.settled();
  await released();
  const paused = run();
  expect(readGate(paused.live!.gateDirectory)).toMatchObject({ sealed: true, stop: { by: "cancel", operationId: receipt("pause").id } });
  expect(paused.result).toBeUndefined();
  // The paused card: what was stopped, by name, and that nothing is running. The release waited on no process.
  const view = engine.liveView()!.pauseNow!;
  expect(view).toMatchObject({ phase: "paused", agent: "Antigravity", stopped: true, running: [], stoppedCommands: [{ tool: "Bash", input: background }], lastSaid: "Half way through the intake form." });
  expect(view.lastCommand).toBeUndefined();
  expect(view.background).toBeUndefined();
  expect(pausedSentence(view)).toBe(`Kiln stopped before Antigravity's next command. It also stopped ${background}, which was running in the background. Nothing is running.`);
  expect(await isProcessLive(left.pid, left.startTime)).toBe(false);
  // The control API and `kiln status` give the same state.
  const status = (await kiln(["status"])).body;
  expect(status.pause_status).toBe("Paused.");
  expect(status.live_control).toMatchObject({ agent: "Antigravity", pauseNow: { phase: "paused", stoppedCommands: [{ tool: "Bash", input: background }] } });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  // Taking over: the paused page's command opens this conversation on the model and effort the phase runs on (AC-CHOOSE-05).
  const stopped = buildSnapshot(engine).needsYou!;
  expect(stopped.resumeCommand).toContain(`agy --conversation ${conversation()} --model gemini-4-neon-high`);
  expect(stopped.resumeCommand).toContain(engine.worktreePath);
  // Verify runs the existing checks and advances nothing while they fail; the hold stays.
  expect(await engine.checkAgain(recoveryRequest(engine, "verify"))).toMatchObject({ ok: true, outcome: "still_stopped" });
  expect(soleHold(engine.record)?.state).toBe("released");
  // The person has the conversation open in their own terminal: Kiln won't drive it too.
  await openInTerminal();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.obstacle?.code === "terminal_in_use"; });
  expect(soleHold(engine.record)).toMatchObject({ state: "pending", obstacle: { reason: ANTIGRAVITY_TERMINAL_IN_USE } });
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Too early." })).toMatchObject({ ok: false, code: "recovery_unavailable" });
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: false, reason: expect.stringContaining(ANTIGRAVITY_TERMINAL_IN_USE) });
  await engine.settled();
  expect(acpRuns()).toBe(1);
  expect(engine.record.liveControl).toBeDefined();
  // Kiln only asked who holds the lock: the file is as the terminal left it.
  expect(existsSync(antigravityPresenceLock(h!.env, conversation()))).toBe(true);
  // Once it has exited, Resume with a note continues the same conversation on the same model.
  await exitTerminal();
  await released();
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Carry on from the hold." })).toMatchObject({ ok: true });
  await engine.settled();
  const [launched, resumed, ...more] = written();
  expect(more).toEqual([]);
  expect(resumed).toMatchObject({ conversation: launched!.conversation, resumed: true, model: "gemini-4-neon", thought_level: "high", mode: "auto" });
  expect(resumed!.text).toContain("Carry on from the hold.");
  expect(session().runs).toHaveLength(2);
  expect(engine.record.liveControl).toBeUndefined();
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  // The paused attempt's target is no longer a live one: a message to it writes nothing.
  expect((await post("live/message", { instructionId: "stale", target, text: "to the old attempt" })).status).toBe(409);
  expect(written()).toHaveLength(2);
  // The lock the person's own terminal left is its file, not Kiln's.
  expect(ownSetup(agy.env.HOME, [antigravityPresenceLock(h!.env, conversation())])).toEqual(setupBefore);
}, 180_000);

it.skipIf(!supported)("Check again under a Pause now hold moves on once the person finished the phase in their terminal and exited it (AC-CTRL-01, AC-CTRL-03)", async () => {
  const target = await setup(root => [[SKILL, { text: "Starting the intake form." }, { waitForFile: join(root, "never") }]]);
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  await engine.settled();
  await released();
  expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "paused", agent: "Antigravity", stopped: true });
  expect(pausedSentence(engine.liveView()!.pauseNow!)).toBe("Kiln stopped before Antigravity's next command. Nothing is running.");
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: true, outcome: "still_stopped" });
  // A saved conversation that has gone missing can't be handed back: the hold offers a carry-on, with Antigravity's own sentence, until it is back.
  const saved = agy.conversationPath(conversation());
  renameSync(saved, `${saved}.away`);
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.history?.state === "unavailable"; });
  expect(soleHold(engine.record)).toMatchObject({ state: "pending", history: { reason: "antigravity", detail: "Antigravity CLI has no saved conversation for this session." } });
  expect(soleHold(engine.record)?.carryOnObstacle).toBeUndefined();
  // A carry-on from there is held too while the conversation is open in a terminal.
  await openInTerminal();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.carryOnObstacle !== undefined; });
  expect(soleHold(engine.record)?.carryOnObstacle).toBe("Antigravity CLI is open on this conversation in a terminal. Exit it first.");
  await exitTerminal();
  renameSync(`${saved}.away`, saved);
  await released();
  expect(soleHold(engine.record)?.history).toBeUndefined();
  // The person finishes the phase in their own terminal.
  await openInTerminal();
  const path = join(engine.worktreePath, "docs/prds/customer-returns/phase-1-return-intake.md");
  writeFileSync(path, readFileSync(path, "utf8").replace("\n", "\n\n**Closed:** 2026-11-30\n"));
  git(h!.sandbox, engine.worktreePath, "add", "docs/prds/customer-returns/phase-1-return-intake.md");
  git(h!.sandbox, engine.worktreePath, "commit", "-qm", "test: finish the paused phase");
  git(h!.sandbox, engine.worktreePath, "push", "-qu", "origin", engine.record.settings.featureBranch);
  // While their terminal still has the conversation, Check again is refused as Resume is.
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.obstacle?.code === "terminal_in_use"; });
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: false, reason: expect.stringContaining(ANTIGRAVITY_TERMINAL_IN_USE) });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  await exitTerminal();
  await released();
  // Resume finds the work already done and offers to move on, starting no session; Check again then moves on.
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true, outcome: "already_complete" });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(acpRuns()).toBe(1);
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: true, outcome: "advanced" });
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  expect(engine.record.liveControl).toBeUndefined();
  // Kiln started no session of its own to get there.
  expect(acpRuns()).toBe(1);
}, 180_000);

it.skipIf(!supported)("with no hold, a Resume that finds the conversation open in a terminal starts nothing and stops with the sentence (AC-CTRL-03)", async () => {
  // Held open until setup has seen it running: a session that ends at once can be gone before then.
  await setup(root => [[SKILL, { waitForFile: join(root, "go") }, { text: "I stopped before finishing." }], finishing]);
  touch(file("go"));
  await engine.settled();
  // The phase didn't land, so it stopped for the person, with no hold in place.
  expect(engine.record.phases["1"]?.stop).toBeDefined();
  expect(engine.record.liveControl).toBeUndefined();
  await openInTerminal();
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  // The attempt failed before `agy` started, and the stop says why.
  expect(acpRuns()).toBe(1);
  expect(run()).toMatchObject({ cause: "person_resume", launchTry: 1, launchRefusal: { kind: "reopen" }, antigravity: { failure: { kind: "terminal", message: ANTIGRAVITY_TERMINAL_IN_USE } } });
  expect(JSON.stringify(buildSnapshot(engine).needsYou)).toContain(ANTIGRAVITY_TERMINAL_IN_USE);
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  await exitTerminal();
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(written()[1]).toMatchObject({ resumed: true });
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
}, 180_000);

// The terminal and the control API: the same controls, from the `kiln` commands a person or a bot
// runs, on an Antigravity phase. Cancel pause is the browser's own (Kiln Pause Now, "Interfaces").
it.skipIf(!supported)("takes a message, Pause after and its cancellation, Pause now, Verify and Resume from the kiln commands, and refuses Cancel pause once the stop has taken effect (AC-CTRL-01)", async () => {
  const target = await setup(root => [
    [SKILL, { text: "Half way through the intake form." }, { waitForFile: join(root, "never") }],
    [{ text: "Short labels, then." }, { waitForFile: join(root, "never") }],
    [{ text: "Carrying on." }, ...finishing],
  ]);
  const token = async () => String((await kiln(["status"])).body.status_token);
  const statusControls = (await kiln(["status"])).body.controls as { name: string; available: boolean }[];
  for (const name of ["message", "request-pause", "take-over"]) expect(statusControls.find(control => control.name === name)).toMatchObject({ available: true });
  // A message from the terminal reaches the running session exactly as typed, at its next opportunity.
  const text = "Keep the labels short.\n";
  writeFileSync(file("message.txt"), text);
  const sent = await kiln(["message", "--command-id", "terminal-message", "--only-if-status-matches", await token(), "--message-file", file("message.txt")]);
  expect(sent.code, JSON.stringify(sent.body)).toBe(0);
  await waitFor(() => receipt("terminal-message").message?.delivery === "received");
  expect(prompts().slice(1)).toEqual([text]);
  expect(receipt("terminal-message")).toMatchObject({ state: "completed", message: { agent: "Antigravity" }, effects: { message: "received" } });
  // Pause after this phase, and its cancellation, from the terminal.
  expect((await kiln(["request-pause", "--command-id", "pause-after", "--only-if-status-matches", await token()])).code).toBe(0);
  await engine.commands.settled();
  expect(engine.record.pause.requestedAt).toBeDefined();
  expect((await kiln(["cancel-pause", "--command-id", "cancel-pause", "--only-if-status-matches", await token()])).code).toBe(0);
  await engine.commands.settled();
  expect(engine.record.pause.requestedAt).toBeUndefined();
  // Pause now from the terminal: the turn is cancelled and the conversation released.
  const taken = await kiln(["take-over", "--command-id", "pause-now", "--only-if-status-matches", await token()]);
  expect(taken.code, JSON.stringify(taken.body)).toBe(0);
  await engine.settled();
  await released();
  expect(readGate(run().live!.gateDirectory)).toMatchObject({ sealed: true, stop: { by: "cancel", operationId: receipt("pause-now").id } });
  const paused = await kiln(["status"]);
  expect(paused.body.live_control).toMatchObject({ agent: "Antigravity", pauseNow: { phase: "paused", agent: "Antigravity" } });
  // Once the stop has taken effect, the pause can no longer be cancelled.
  const late = await post("live/cancel-take-over", { instructionId: "late-cancel", target, takeoverInstructionId: "pause-now" });
  expect(late).toMatchObject({ status: 409, body: { ok: false, code: "already_paused" } });
  expect(soleHold(engine.record)?.state).toBe("released");
  // Verify runs Kiln's checks: the phase is unfinished, so nothing advances and the hold stays.
  const verified = await kiln(["verify-and-advance", "--command-id", "verify", "--only-if-status-matches", String(paused.body.status_token)]);
  expect(verified.code, JSON.stringify(verified.body)).toBe(0);
  await waitFor(() => receipt("verify").state !== "in_progress" && receipt("verify").state !== "accepted", 60_000);
  expect((await kiln(["command-status", "--command-id", "verify"])).body).toMatchObject({ operation: { state: "completed", outcome: "completion_checks_failed", effects: { session: "not_started", plan: "not_advanced" } } });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(acpRuns()).toBe(1);
  // Resume from the terminal continues the same conversation, on the same model, and the phase lands.
  const resumed = await kiln(["resume", "--command-id", "resume", "--only-if-status-matches", await token()]);
  expect(resumed.code, JSON.stringify(resumed.body)).toBe(0);
  await engine.commands.settled();
  await engine.settled();
  const [launched, , again, ...more] = written();
  expect(more).toEqual([]);
  expect(again).toMatchObject({ conversation: launched!.conversation, resumed: true, model: "gemini-4-neon", thought_level: "high" });
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  expect(engine.record.liveControl).toBeUndefined();
}, 180_000);

it.skipIf(!supported)("saves that a held session no Kiln saw end has ended, when Kiln is started again (Kiln Run It Again AC-LIVE-02)", async () => {
  const target = await setup(root => [[SKILL, { waitForFile: join(root, "never") }]]);
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  await server!.close(); server = undefined; unlock?.(); unlock = undefined;
  engine = await killedOutright(h!, () => { const record = h!.engine.sessionRecord("1", target.providerSessionId); expect(record?.runs.at(-1)?.endedAt).toBeUndefined(); });
  expect(await engine.prepare()).toEqual({ ok: true });
  await engine.decide({ review: true });
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; }, 20_000);
  expect(run()).toMatchObject({ handoff: "confirmed", endedAt: expect.any(String) });
  expect(engine.workingSessions).toBe(0);
}, 60_000);

/** A requirements stage running on Antigravity CLI, taking feedback live. `turns` is the stage session's. */
async function stage(turns: (root: string) => Turn[], after: AgySession[] = []): Promise<void> {
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  const made = await antigravityHarness([], {}, { sourceBrief: "# Count boxes\n", folder: "count-boxes", planSessions: [], choose: false, skills: ["prd-writing-standards", "phase-split", "stakeholder-review-package"] });
  ({ h, agy } = made);
  root = h.sandbox.root;
  agy.setSessions([{ turns: [[{ text: plan }]] }, { turns: turns(root) }, ...after]);
  await waitFor(() => h!.engine.planView().status !== "reading" && !h!.engine.planReadingSince);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" } } } });
  updatePlanFile(dirname(modelDefaultsPath(h.env)), file => { file.failures = {}; });
  engine = h.reopenFromDisk();
  await engine.refreshAgents();
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(await engine.start()).toMatchObject({ ok: true });
  await waitFor(() => engine.feedbackGoesLive() && !engine.commands.busy);
}
const feedback = () => engine.record.requirements!.feedback;
const stageSession = () => engine.latestSession(Object.keys(engine.record.phases).find(key => key.startsWith("req-"))!)!;
const stagePrompts = () => agy.prompts().filter(prompt => prompt.conversation === stageSession().antigravity!.conversationId).map(prompt => prompt.text);
const PRD_PATH = "docs/prds/count-boxes/count-boxes-prd.md";
const report = (messages: string[], outcome = "worked_in", ran = ["prd-writing-standards"]) => "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: ran.map(skill => ({ skill, title: skill })), finished: true, next: { kind: "requirements", skill: "phase-split", title: "phase-split", reaches: ["requirements_finished"] }, milestones: [], prdDirectory: "docs/prds/count-boxes", messages: messages.map(id => ({ id, outcome })) }) + "\n```";

it.skipIf(!supported)("delivers feedback to a requirements stage one at a time: sent when written, read at its own turn's first response, with the next waiting in Kiln meanwhile (AC-CTRL-02)", async () => {
  await stage(root => [
    [{ skill: "prd-writing-standards" }, { text: "Drafting the PRD." }, { waitForFile: join(root, "never") }],
    [{ waitForFile: join(root, "go") }, { text: "Crates too, then." }, { waitForFile: join(root, "never") }],
    [{ text: "And pallets." }, { write: { path: PRD_PATH, content: PRD } }, { commit: "draft" }, { text: report(["m-1", "m-2"]) }],
  ]);
  expect(buildSnapshot(engine).requirements?.feedbackTo).toBe("running_session");
  expect(engine.liveView()!.input).toMatchObject({ available: true, reason: "Kiln sends this as feedback: this stage's session reads it at its next opportunity.", feedback: true });
  expect(await engine.addFeedback("Count crates.")).toMatchObject({ ok: true, outcome: "feedback_delivered" });
  expect(buildSnapshot(engine).requirements?.feedback[0]).toMatchObject({ id: "m-1", state: "sent" });
  expect(feedback()[0]!.readAt).toBeUndefined();
  // The first hasn't been read, so the second stays in Kiln as waiting, bound to the session it waits for.
  expect(await engine.addFeedback("Count pallets as well.")).toMatchObject({ ok: true, outcome: "feedback_sent" });
  expect(feedback()[1]).toMatchObject({ id: "m-2", state: "waiting", sessionId: stageSession().sessionId });
  expect(stagePrompts().slice(1)).toEqual(["Kiln feedback m-1:\nCount crates."]);
  touch(file("go"));
  await engine.settled();
  // Each was written once, with its id line, in the order sent, and read at its own turn's first response.
  expect(stagePrompts().slice(1)).toEqual(["Kiln feedback m-1:\nCount crates.", "Kiln feedback m-2:\nCount pallets as well."]);
  const pushed = engine.record.requirements!.stages[0]!.pushedSha;
  expect(pushed).toEqual(expect.any(String));
  for (const message of feedback()) expect(message).toMatchObject({ state: "applied", sentAt: expect.any(String), readAt: expect.any(String), appliedCommit: pushed });
  // Feedback never takes a delivery hold.
  expect(engine.record.liveControl).toBeUndefined();
}, 180_000);

it.skipIf(!supported)("leaves feedback the stage's session ended on, and feedback still waiting behind it, waiting for a feedback session, with no hold (AC-CTRL-02)", async () => {
  await stage(root => [
    [{ skill: "prd-writing-standards" }, { waitForFile: join(root, "never") }],
    // The feedback's own turn ends the program before any model response.
    [{ waitForFile: join(root, "go") }, { exit: 1 }],
  ]);
  expect(await engine.addFeedback("Count crates.")).toMatchObject({ ok: true, outcome: "feedback_delivered" });
  expect(await engine.addFeedback("Count pallets as well.")).toMatchObject({ ok: true, outcome: "feedback_sent" });
  touch(file("go"));
  await engine.settled();
  // Neither is Not sent or lost: both wait, bound to no session, for a fresh one to apply.
  expect(feedback().map(message => [message.id, message.state, message.sessionId, message.uuid, message.readAt])).toEqual([["m-1", "waiting", undefined, undefined, undefined], ["m-2", "waiting", undefined, undefined, undefined]]);
  expect(stagePrompts().slice(1)).toEqual(["Kiln feedback m-1:\nCount crates."]);
  expect(engine.record.liveControl).toBeUndefined();
}, 180_000);

it.skipIf(!supported)("applies feedback the stage's session read and left unworked in a fresh feedback session on Antigravity CLI, which commits it (AC-RUN-01)", async () => {
  await stage(root => [
    [{ skill: "prd-writing-standards" }, { text: "Drafting the PRD." }, { waitForFile: join(root, "never") }],
    [{ text: "I'll leave crates for later." }, { write: { path: PRD_PATH, content: PRD } }, { commit: "draft" }, { text: report(["m-1"], "not_worked_in") }],
  ], [
    // The feedback session: a conversation of its own, which works the message in and commits it.
    { turns: [[{ write: { path: PRD_PATH, content: `${PRD}\nCount crates too.\n` } }, { commit: "docs(count-boxes): count crates" }, { text: report(["m-1"], "worked_in", []) }]] },
    // The next stage stops without a report, so the run waits for the person there.
    { turns: [[{ text: "Not finished." }]] },
  ]);
  expect(await engine.addFeedback("Count crates.")).toMatchObject({ ok: true, outcome: "feedback_delivered" });
  await engine.settled();
  const [drafted, applied] = engine.record.requirements!.stages;
  expect(applied).toMatchObject({ task: "feedback", messageIds: ["m-1"], pushedSha: expect.any(String) });
  expect(drafted!.task).toBe("stage");
  // It ran on Antigravity CLI, on the stage's model, in a conversation other than the stage's, given the message.
  const session = engine.latestSession(`req-${applied!.activityId}`)!;
  expect(session.agentId).toBe("antigravity");
  const given = agy.prompts().filter(prompt => prompt.conversation === session.antigravity!.conversationId);
  expect(given).toHaveLength(1);
  expect(given[0]).toMatchObject({ resumed: false, model: "gemini-4-neon", thought_level: "high" });
  expect(given[0]!.conversation).not.toBe(stageSession().antigravity!.conversationId);
  expect(given[0]!.text).toContain("Count crates.");
  // The message ends applied, with the feedback session's commit, which origin holds.
  expect(feedback()).toEqual([expect.objectContaining({ id: "m-1", state: "applied", appliedCommit: applied!.pushedSha })]);
  expect(git(h!.sandbox, h!.origin, "show", `${applied!.pushedSha}:${PRD_PATH}`)).toContain("Count crates too.");
}, 180_000);
