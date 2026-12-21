// Live control of one Antigravity CLI attempt, against the stand-in `agy` (Kiln Antigravity CLI
// technical design, "Live Controls" and "Refused Actions", "Carrying on"; AC-CTRL-01, AC-CTRL-02,
// AC-CTRL-03, AC-BILL-01). The stand-in runs its commands as the program does, as real processes
// that lead their own session on a terminal, so Pause now is judged from a real process scan and
// the real gate; the terminal check reads a real lock held by a real process.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ANTIGRAVITY_TERMINAL_IN_USE, antigravityPresenceLock } from "../agents/antigravity-conversation.js";
import { lastCommandOf, runningOperations, stoppedCommandsOf } from "../engine/pause-now-state.js";
import { createGate, readGate, withGate, type GateState } from "../live/gate.js";
import { findExecutable } from "../platform/helper-process.js";
import { isProcessLive } from "../platform/process-start-time.js";
import { SCHEMA_VERSION, type SessionRecord, type SessionRun } from "../state/records.js";
import { installAgy, type AgySession, type AgyStandIn } from "../test-support/agy-stand-in.js";
import { waitFor } from "../test-support/engine-harness.js";
import { antigravityInputEvidence, runAntigravitySession, type AntigravitySessionOptions } from "./antigravity-session.js";
import type { SessionControl } from "./claude-session.js";

// Live control is macOS's; the stand-in's commands need python3 for their terminal.
const supported = process.platform === "darwin" && !!findExecutable("python3", process.env);
const roots: string[] = [];
const children: ChildProcess[] = [];
afterEach(() => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface Fixture {
  root: string; agy: AgyStandIn; session: SessionRecord; gateDirectory: string;
  /** The message writes the engine was asked to save, and the receipt evidence it was given. */
  writes: string[]; evidence: Record<string, unknown>[];
  /** Whether spending still permits a message. */
  permitted: boolean;
  control: SessionControl | undefined;
  /** Starts the attempt and resolves once its first prompt is written and its gate exists. `ended` is the attempt's run. */
  start(change?: Partial<AntigravitySessionOptions>): Promise<{ ended: Promise<SessionRun> }>;
  run(change?: Partial<AntigravitySessionOptions>): Promise<SessionRun>;
  gate(): GateState;
  /** A file in the fixture's folder, for a scripted turn to wait on. */
  file(name: string): string;
  /** A command that runs until `file` exists. */
  until(file: string): string;
  /** Pause now: the hold, as the engine records it at the press. */
  hold(): Promise<void>;
  cancelPause(): Promise<void>;
}

function fixture(sessions: AgySession[]): Fixture {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "kiln-antigravity-live-")));
  roots.push(root);
  const cwd = join(root, "worktree");
  mkdirSync(cwd);
  const agy = installAgy(root, { sessions });
  const session: SessionRecord = { schemaVersion: SCHEMA_VERSION, agentId: "antigravity", sessionId: "session-1", phaseId: "1", kind: "phase", createdAt: new Date().toISOString(), model: "gemini-neon", modelDisplayName: "Gemini 4 Neon (High)", runs: [], sleeps: [], steps: [],
    antigravity: { family: "gemini-neon", base: "gemini-4-neon", group: "gemini", skills: [] } };
  const stateDirectory = join(root, "state");
  const f: Fixture = {
    root, agy, session, gateDirectory: "", writes: [], evidence: [], permitted: true, control: undefined,
    run: change => {
      const attempt = session.runs.length + 1;
      f.gateDirectory = join(root, `gate-${attempt}`);
      return runAntigravitySession({
        executable: agy.executable, stateDirectory, cwd, additionalRoots: [], env: { ...process.env, ...agy.env }, session, cause: session.runs.length === 0 ? "launch" : "resume",
        prompt: "Use the implement-from-requirements skill to implement `docs/phase-1.md`.", model: "gemini-4-neon", effort: "high",
        live: {
          create: conversationId => {
            createGate(f.gateDirectory, { executionId: "execution-1", activityId: "activity-1", activityKey: "1", sessionId: session.sessionId, providerSessionId: conversationId, attemptId: `attempt-${attempt}` });
            return { attemptId: `attempt-${attempt}`, agentId: "antigravity", gateDirectory: f.gateDirectory, configRoot: join(agy.env.HOME, ".gemini", "antigravity-cli"), profile: "antigravity/darwin", literalInput: true };
          },
          beforeMessageWrite: uuid => { if (f.permitted) f.writes.push(uuid); return f.permitted; },
          onEvent: event => { f.evidence.push(event); },
          onExit: () => {},
        },
        onSpawned: control => { f.control = control; },
        ...change,
      });
    },
    start: async change => {
      const ended = f.run(change);
      await waitFor(() => f.control?.inputOpen?.() === true);
      return { ended };
    },
    gate: () => readGate(f.gateDirectory),
    file: name => join(root, name),
    // A failed test can tear down the fixture before a blocked command is
    // released. Exit with the fixture instead of spawning sleep indefinitely.
    until: file => `while [ ! -f "$KILN_AGY_STANDIN/${relative(agy.folder, file)}" ]; do [ -d "$KILN_AGY_STANDIN" ] || exit 1; sleep 0.2; done`,
    hold: () => withGate(f.gateDirectory, state => { state.held = { operationId: "pause-1", instructionId: "pause", requestedAt: new Date().toISOString(), inFlight: Object.entries(state.operations).filter(([, operation]) => !operation.settled).map(([id]) => id) }; }),
    cancelPause: () => withGate(f.gateDirectory, state => { if (!state.stop) delete state.held; }),
  };
  return f;
}
const touch = (path: string) => writeFileSync(path, "");
const send = (f: Fixture, text: string, uuid: string) => f.control!.sendMessage!(text, uuid);
/** The gate's operations by the command or tool each announced. */
const operations = (f: Fixture) => Object.values(f.gate().operations);
const operation = (f: Fixture, input: string) => operations(f).find(one => one.label?.input === input || one.name === input);
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe.skipIf(!supported)("a message to a running session (AC-CTRL-02)", () => {
  it("is one more prompt with the text as typed: the turn it replaces isn't the activity's end, and it is received at the first model response of its own turn", async () => {
    const text = "  how far along are you?\n$(do-not-run) “quoted”  ";
    const f = fixture([]);
    f.agy.setSessions([{ turns: [[{ text: "Starting on the phase." }, { waitForFile: f.file("never") }, { text: "Never said: the turn was replaced." }], [{ thought: "They asked how far along I am." }, { text: "About halfway." }, { run: "echo finishing" }, { text: "The phase is done." }]] }]);
    const { ended: running } = await f.start();
    // A message spending no longer permits is refused before any write.
    f.permitted = false;
    expect(await send(f, "not paid for", "m0")).toBe("not_sent");
    f.permitted = true;
    expect(await send(f, text, "m1")).toBe("written");
    const run = await running;
    // The same conversation got both prompts, the message exactly as typed, and nothing else.
    const prompts = f.agy.prompts();
    expect(prompts.map(prompt => prompt.conversation)).toEqual([f.session.antigravity!.conversationId, f.session.antigravity!.conversationId]);
    expect(prompts[1]!.text).toBe(text);
    // The activity ended with the turn that answered the message, and its result is that turn's.
    expect(run).toMatchObject({ exitCode: 0, result: { subtype: "success", isError: false, text: "The phase is done." }, antigravity: { followUps: 0 } });
    // The engine saved the write before it happened, and was given the receipt at the message's own first response.
    expect(f.writes).toEqual(["m1"]);
    const conversation = f.session.antigravity!.conversationId;
    expect(f.evidence).toEqual([{ type: "assistant", session_id: conversation, user_message_uuid: "m1" }, { type: "result", session_id: conversation, user_message_uuids: ["m1"] }]);
    const [message, ...more] = run.antigravity!.messages!;
    expect(more).toEqual([]);
    expect(message).toEqual({ id: "m1", writtenAt: expect.any(String), receivedAt: expect.any(String) });
    expect(Date.parse(message!.receivedAt!)).toBeGreaterThanOrEqual(Date.parse(message!.writtenAt));
    // A Kiln that restarts reads the same receipt from the run's record, and writes nothing again.
    expect(antigravityInputEvidence(f.session, run).map(one => one.event)).toEqual(f.evidence);
    // The gate is closed with the attempt, with no stop: nobody paused it.
    expect(f.gate()).toMatchObject({ sealed: true });
    expect(f.gate().stop).toBeUndefined();
    // An ended attempt takes no more input.
    expect(f.control!.inputOpen!()).toBe(false);
    expect(await send(f, "too late", "m2")).toBe("not_sent");
    expect(f.agy.prompts()).toHaveLength(2);
  });

  it("keeps one message in Antigravity at a time: the next is written once the one before is received, in the order accepted", async () => {
    const f = fixture([]);
    const go = f.file("go"), never = f.file("never");
    f.agy.setSessions([{ turns: [[{ waitForFile: never }], [{ waitForFile: go }, { text: "First answered." }, { waitForFile: never }], [{ text: "Second answered." }, { waitForFile: never }], [{ text: "Third answered." }]] }]);
    const { ended: running } = await f.start();
    expect(await send(f, "first", "m1")).toBe("written");
    const outcomes: string[] = [];
    const second = send(f, "second", "m2").then(outcome => { outcomes.push(`m2 ${outcome}`); });
    const third = send(f, "third", "m3").then(outcome => { outcomes.push(`m3 ${outcome}`); });
    // The first hasn't shown yet, so the others wait in Kiln: nothing more is written.
    await waitFor(() => f.agy.prompts().length === 2);
    await pause(300);
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first"]);
    expect(outcomes).toEqual([]);
    touch(go);
    await Promise.all([second, third]);
    const run = await running;
    expect(outcomes).toEqual(["m2 written", "m3 written"]);
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first", "second", "third"]);
    expect(f.writes).toEqual(["m1", "m2", "m3"]);
    expect(run.antigravity!.messages!.map(message => [message.id, message.receivedAt !== undefined])).toEqual([["m1", true], ["m2", true], ["m3", true]]);
    expect(run.result).toMatchObject({ isError: false, text: "Third answered." });
  });

  it("never holds a message behind a question: the question reads the one before it Received, the next is written and answers it, and the activity goes on", async () => {
    const f = fixture([]);
    const go = f.file("go");
    f.agy.setSessions([{ turns: [
      [{ waitForFile: f.file("never") }],
      [{ waitForFile: go }, { ask: { question: "Which mapping should I use?", options: ["a", "b"] } }],
      [{ text: "Using mapping a." }],
    ] }]);
    const { ended: running } = await f.start();
    expect(await send(f, "first", "m1")).toBe("written");
    const second = send(f, "second", "m2");
    touch(go);
    expect(await second).toBe("written");
    const run = await running;
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first", "second"]);
    // The question sat in a turn a later prompt replaced, so it isn't the session's result.
    expect(run.result).toMatchObject({ isError: false, text: "Using mapping a." });
    expect(run.antigravity!.question).toBeUndefined();
    expect(run.antigravity!.messages).toEqual([{ id: "m1", writtenAt: expect.any(String), receivedAt: expect.any(String) }, { id: "m2", writtenAt: expect.any(String), receivedAt: expect.any(String) }]);
  });

  it("never sends a waiting message once the session ends with the one before it unreceived", async () => {
    const f = fixture([]);
    // The message's own turn ends the program before any model response.
    f.agy.setSessions([{ turns: [[{ waitForFile: f.file("never") }], [{ sleepFor: 400 }, { exit: 1 }]] }]);
    const { ended: running } = await f.start();
    expect(await send(f, "first", "m1")).toBe("written");
    const second = send(f, "second", "m2");
    const run = await running;
    expect(await second).toBe("not_sent");
    // The first was written and never shown; only it can be uncertain. The second reached nothing.
    expect(run.antigravity!.messages).toEqual([{ id: "m1", writtenAt: expect.any(String) }]);
    expect(f.writes).toEqual(["m1"]);
    expect(f.evidence).toEqual([]);
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first"]);
    expect(antigravityInputEvidence(f.session, run)).toEqual([]);
  });

  it("carries a refusal over the turn a message replaced, and sends its follow-up when the message's turn ends", async () => {
    const f = fixture([]);
    const asked = f.file("asked");
    f.agy.setSessions([{ turns: [
      [{ permission: { name: "run_command", rawInput: { CommandLine: "git push --force origin" }, waitForFile: asked } }],
      [{ text: "Carrying on with the rest." }],
      [{ text: "I couldn't force-push; everything else is done." }],
    ] }]);
    const { ended: running } = await f.start();
    await waitFor(() => operations(f).length === 1);
    expect(await send(f, "keep going", "m1")).toBe("written");
    touch(asked);
    const run = await running;
    // The replaced turn ended on the refusal and got no follow-up; the message's turn did, once it ended.
    expect(f.agy.prompts().map(prompt => prompt.text.split("\n")[0]).slice(1)).toEqual(["keep going", "Nobody is here to approve actions, so that request was refused. Don't retry it or work around it. Carry on with the rest of the work, and say at the end what couldn't be done."]);
    expect(run).toMatchObject({ antigravity: { followUps: 1, refusals: [{ action: "git push --force origin" }] }, result: { text: "I couldn't force-push; everything else is done." } });
    expect(run.antigravity!.messages![0]).toMatchObject({ id: "m1", receivedAt: expect.any(String) });
  });
});

describe.skipIf(!supported)("Pause now (AC-CTRL-01)", () => {
  it("cancels the turn at once when nothing is under way, and never sends a message still waiting", async () => {
    const f = fixture([]);
    const never = f.file("never");
    f.agy.setSessions([{ turns: [[{ text: "Reading the phase document." }, { waitForFile: never }], [{ waitForFile: never }]] }]);
    const { ended: running } = await f.start();
    expect(await send(f, "first", "m1")).toBe("written");
    const second = send(f, "second", "m2");
    await f.hold();
    const run = await running;
    // The stop is Kiln's cancel, bound to the hold, and the turn ended with no result.
    expect(f.gate()).toMatchObject({ sealed: true, stop: { by: "cancel", operationId: "pause-1" }, held: { operationId: "pause-1" } });
    expect(run.result).toBeUndefined();
    expect(run.exitCode).toBe(0);
    expect(run.antigravity!.failure).toBeUndefined();
    expect(await second).toBe("not_sent");
    expect(f.writes).toEqual(["m1"]);
    // The first was written and its turn cancelled before any model response: no receipt, so it reads Delivery uncertain.
    expect(run.antigravity!.messages).toEqual([{ id: "m1", writtenAt: expect.any(String) }]);
    expect(f.evidence).toEqual([]);
    expect(antigravityInputEvidence(f.session, run)).toEqual([]);
    expect(lastCommandOf(f.gate())).toBeUndefined();
    expect(stoppedCommandsOf(f.gate())).toEqual([]);
  });

  it("waits for the command the session is waiting on, through actions that only check on it, and cancels when it finishes", async () => {
    const f = fixture([]);
    const finish = f.file("finish"), held = f.file("held"), never = f.file("never");
    const command = f.until(finish);
    f.agy.setSessions([{ turns: [[
      { command, background: true }, { waitForFile: held },
      { action: { name: "manage_task", rawInput: { Action: "status", TaskId: "1" } } },
      { action: { name: "schedule", rawInput: { DurationSeconds: 45, Prompt: "check the run" }, open: true } },
      { action: { name: "read_file", rawInput: { Path: join(f.root, ".system_generated", "tasks", "1.log") }, kind: "read" } },
      { waitForFile: never },
    ]] }]);
    const { ended: running } = await f.start();
    // The command's process is claimed by its announcement.
    await waitFor(() => operation(f, command)?.process !== undefined);
    expect(await isProcessLive(operation(f, command)!.process!.pid, operation(f, command)!.process!.startTime)).toBe(true);
    await f.hold();
    expect(f.gate().held!.inFlight).toHaveLength(1);
    touch(held);
    await waitFor(() => operations(f).length === 4);
    await pause(700);
    // Three scans and three checks later, the pause still waits, and shows the command as what it waits for.
    expect(f.gate().stop).toBeUndefined();
    expect(runningOperations(f.gate())).toEqual([{ tool: "Bash", input: command }]);
    touch(finish);
    const run = await running;
    const gate = f.gate();
    expect(gate).toMatchObject({ sealed: true, stop: { by: "cancel", operationId: "pause-1" } });
    // The command finished, so it is the last command, and the pause stopped no command.
    expect(lastCommandOf(gate)).toEqual({ tool: "Bash", input: command });
    expect(stoppedCommandsOf(gate)).toEqual([]);
    expect(run.antigravity!.commands).toEqual([expect.objectContaining({ command, exitCode: 0, outcome: "success" })]);
    expect(Object.values(gate.operations).every(one => one.settled)).toBe(true);
    // The timer the cancel ended isn't a command that ran.
    expect(operation(f, "schedule")).toMatchObject({ unwaited: true, cut: true });
    expect(operation(f, "schedule")!.stopped).toBeUndefined();
  });

  it("cancels when the agent moves on to an action that does more than check, and names the background command it stopped", async () => {
    const f = fixture([]);
    const held = f.file("held"), never = f.file("never");
    const background = f.until(never), next = "sleep 30";
    f.agy.setSessions([{ turns: [[{ command: background, background: true }, { waitForFile: held }, { command: next }, { text: "Never said." }]] }]);
    const { ended: running } = await f.start();
    await waitFor(() => operation(f, background)?.process !== undefined);
    const first = operation(f, background)!.process!;
    await f.hold();
    touch(held);
    const run = await running;
    const gate = f.gate();
    expect(gate).toMatchObject({ sealed: true, stop: { by: "cancel" } });
    // The command it moved on from was stopped and is named; the action that triggered the cancel is not.
    expect(stoppedCommandsOf(gate)).toEqual([{ tool: "Bash", input: background }]);
    expect(operation(f, next)).toMatchObject({ settled: true });
    expect(operation(f, next)!.stopped).toBeUndefined();
    // A command the cancel ended is never the last command.
    expect(lastCommandOf(gate)).toBeUndefined();
    expect(await isProcessLive(first.pid, first.startTime)).toBe(false);
    expect(run.result).toBeUndefined();
    // Neither command has a result: one was stopped, the other never finished.
    expect(run.antigravity!.commands.map(one => [one.command, one.exitCode])).toEqual([[background, undefined], [next, undefined]]);
  });

  it("names a command still running when the turn ends by itself under a pause: no cancel acted, and the command is stopped as the conversation is released", async () => {
    const f = fixture([]);
    const held = f.file("held"), never = f.file("never");
    const background = f.until(never);
    f.agy.setSessions([{ turns: [[{ command: background, background: true }, { waitForFile: held }, { text: "That is everything." }]] }]);
    const { ended: running } = await f.start();
    await waitFor(() => operation(f, background)?.process !== undefined);
    const left = operation(f, background)!.process!;
    // Capture the cleanup list at the claim, before the next inventory can fill it.
    const ownedAtClaim = [...(f.session.runs.at(-1)!.antigravity!.ownedProcesses ?? [])];
    await f.hold();
    touch(held);
    const run = await running;
    const gate = f.gate();
    // The turn ended before any cancel, so sealing input is the stop.
    expect(gate).toMatchObject({ sealed: true, stop: { by: "seal", operationId: "pause-1" } });
    expect(stoppedCommandsOf(gate)).toEqual([{ tool: "Bash", input: background }]);
    expect(lastCommandOf(gate)).toBeUndefined();
    expect(runningOperations(gate)).toEqual([]);
    // Named first if stopping failed, so a process left alive says why.
    expect(run.antigravity!.cleanupFailure).toBeUndefined();
    expect(await isProcessLive(left.pid, left.startTime)).toBe(false);
    expect(ownedAtClaim).toContainEqual(left);
  });

  it("waits for a subagent's command, never for a daemon, and names the daemon it stopped", async () => {
    const f = fixture([]);
    const finish = f.file("finish"), never = f.file("never"), claimed = f.file("claimed"), started = f.file("started");
    const daemon = "sleep 300";
    f.agy.setSessions([{ turns: [[{ command: daemon, asDaemon: true }, { waitForFile: claimed }, { subagentCommand: `echo $$ > ${started}; ${f.until(finish)}` }, { waitForFile: never }]] }]);
    const { ended: running } = await f.start();
    await waitFor(() => operation(f, daemon)?.process !== undefined);
    // The subagent's command starts once the daemon's process is claimed, so neither is taken for the other.
    touch(claimed);
    const [pid] = f.agy.daemons();
    expect(operation(f, daemon)).toMatchObject({ unwaited: true, process: { pid } });
    // Wait for the actual command's identity in the cleanup inventory.
    await waitFor(() => existsSync(started) && Number(readFileSync(started, "utf8")) > 0);
    const subagentPid = Number(readFileSync(started, "utf8"));
    await waitFor(() => !!f.session.runs.at(-1)!.antigravity!.ownedProcesses?.some(entry => entry.pid === subagentPid));
    // The pause watcher must also have classified this unannounced command before the hold.
    await pause(900);
    await f.hold();
    await pause(700);
    // The daemon holds nothing; the subagent's command, which no announcement claimed, does.
    expect(f.gate().stop).toBeUndefined();
    expect(runningOperations(f.gate())).toEqual([]);
    touch(finish);
    await running;
    const gate = f.gate();
    expect(gate).toMatchObject({ sealed: true, stop: { by: "cancel" } });
    expect(stoppedCommandsOf(gate)).toEqual([{ tool: "Bash", input: daemon }]);
    expect(lastCommandOf(gate)).toBeUndefined();
    // Nothing the attempt started is left running.
    await waitFor(async () => !(await isProcessLive(pid!, operation(f, daemon)!.process!.startTime)));
  });

  it("writes a message a Cancel pause freed even when the turn ends before the next scan sees the pause withdrawn", async () => {
    const f = fixture([]);
    const first = f.file("first"), go = f.file("go"), never = f.file("never");
    const command = f.until(never);
    f.agy.setSessions([{ turns: [
      [{ command, background: true }, { waitForFile: never }],
      [{ waitForFile: first }, { text: "First answered." }, { waitForFile: go }, { text: "Done for now." }],
      [{ text: "Both answered." }],
    ] }]);
    const { ended: running } = await f.start();
    await waitFor(() => operation(f, command)?.process !== undefined);
    expect(await send(f, "first", "m1")).toBe("written");
    const second = send(f, "second", "m2");
    await f.hold();
    // The first message is received under the pending pause, which waits on the command; the second stays in Kiln.
    touch(first);
    await waitFor(() => f.evidence.length === 2);
    await pause(400);
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first"]);
    // The pause is withdrawn and the turn ends in the same moment: the message replaces the turn rather than ending the activity unsent.
    await f.cancelPause();
    touch(go);
    expect(await second).toBe("written");
    const run = await running;
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first", "second"]);
    expect(run.result).toMatchObject({ isError: false, text: "Both answered." });
    expect(f.gate().stop).toBeUndefined();
  });

  it("is withdrawn by Cancel pause until the cancel: the session carries on, and a message that waited through it is then written", async () => {
    const f = fixture([]);
    const finish = f.file("finish"), go = f.file("go"), never = f.file("never");
    const command = f.until(finish);
    f.agy.setSessions([{ turns: [
      [{ command, background: true }, { waitForFile: never }],
      [{ waitForFile: go }, { action: { name: "manage_task", rawInput: { Action: "status", TaskId: "1" } } }, { waitForFile: never }],
      [{ text: "Both answered." }],
    ] }]);
    const { ended: running } = await f.start();
    await waitFor(() => operation(f, command)?.process !== undefined);
    expect(await send(f, "first", "m1")).toBe("written");
    const second = send(f, "second", "m2");
    await f.hold();
    // The first message is received under the pending pause; the second stays in Kiln.
    touch(go);
    await waitFor(() => f.evidence.length === 2);
    await pause(600);
    expect(f.gate().stop).toBeUndefined();
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first"]);
    await f.cancelPause();
    expect(await second).toBe("written");
    const run = await running;
    expect(f.agy.prompts().map(prompt => prompt.text).slice(1)).toEqual(["first", "second"]);
    expect(run.result).toMatchObject({ isError: false, text: "Both answered." });
    // No pause took effect: no stop, and nothing is named as stopped though the command was still running at the end.
    const gate = f.gate();
    expect(gate.sealed).toBe(true);
    expect(gate.stop).toBeUndefined();
    expect(gate.held).toBeUndefined();
    expect(stoppedCommandsOf(gate)).toEqual([]);
    const left = operation(f, command)!.process!;
    await waitFor(async () => !(await isProcessLive(left.pid, left.startTime)));
  });

  it("sends no follow-up after a refusal while a pause is pending", async () => {
    const f = fixture([]);
    const asked = f.file("asked");
    f.agy.setSessions([{ turns: [[{ permission: { name: "run_command", rawInput: { CommandLine: "git push --force origin" }, waitForFile: asked } }], [{ text: "never reached" }]] }]);
    const { ended: running } = await f.start();
    await waitFor(() => operations(f).length === 1);
    await f.hold();
    touch(asked);
    const run = await running;
    expect(f.agy.prompts()).toHaveLength(1);
    expect(run.antigravity).toMatchObject({ followUps: 0, refusals: [{ action: "git push --force origin" }] });
    expect(f.gate()).toMatchObject({ sealed: true, stop: expect.any(Object) });
  });
});

describe.skipIf(!supported)("two controllers (AC-CTRL-03)", () => {
  it("never resumes a conversation a terminal has open: the attempt fails with the sentence before agy starts, and resumes once the terminal has exited", async () => {
    const f = fixture([{ turns: [[{ text: "Paused here." }], [{ text: "Carried on." }]] }]);
    await f.run();
    const conversation = f.session.antigravity!.conversationId!;
    expect(f.agy.runs()).toHaveLength(1);
    // The person opened the conversation in their own terminal: its lock is held open.
    const lock = antigravityPresenceLock({ ...process.env, ...f.agy.env }, conversation);
    mkdirSync(dirname(lock), { recursive: true });
    touch(lock);
    const terminal = spawn("/usr/bin/tail", ["-f", lock], { stdio: "ignore" });
    children.push(terminal);
    await new Promise(resolve => terminal.once("spawn", resolve));
    await pause(200);
    const refused = await f.run();
    expect(refused).toMatchObject({ cause: "resume", exitCode: 1, result: { subtype: "antigravity_stop", isError: true, text: ANTIGRAVITY_TERMINAL_IN_USE }, antigravity: { failure: { kind: "terminal", message: ANTIGRAVITY_TERMINAL_IN_USE } } });
    // Nothing was started, written or opened, and no gate was made for an attempt that never ran.
    expect(refused.pid).toBeUndefined();
    expect(refused.live).toBeUndefined();
    expect(f.agy.runs()).toHaveLength(1);
    expect(f.agy.prompts()).toHaveLength(1);
    expect(existsSync(lock)).toBe(true);
    const gone = new Promise(resolve => terminal.once("close", resolve));
    terminal.kill("SIGKILL");
    await gone;
    const resumed = await f.run();
    expect(resumed).toMatchObject({ exitCode: 0, result: { isError: false, text: "Carried on." } });
    expect(f.agy.prompts()[1]).toMatchObject({ conversation, resumed: true });
  });
});
