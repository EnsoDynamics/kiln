// Runs one attempt of an Antigravity CLI session over ACP (Kiln Antigravity CLI technical design,
// "Running a Session" and "Refused Actions"): one `agy acp` process, JSON-RPC over its input and
// output. Kiln opens or resumes the conversation, sets and confirms the model, effort and `auto`
// mode, sends the prompt, answers every permission request with a refusal, and closes the
// program's input once the turn that answers the last prompt has ended. What the session sends is
// saved as the events Kiln already reads for Claude Code, so the page, the terminal, the saved
// output and the progress steps need only the agent's name.
//
// On macOS the attempt also keeps a live gate ("Live Controls"): a person's message is one more
// prompt, written one at a time; Pause now waits for what the session has under way and then
// cancels the turn; and a conversation open in a terminal is never resumed.

import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, realpathSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { requireNoAntigravityTerminal } from "../agents/antigravity-conversation.js";
import { ANTIGRAVITY_ENV, ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import type { BillingSummary } from "../billing/inspection.js";
import { readGate, recordStop, withGate, type GateState } from "../live/gate.js";
import { operationLabel } from "../live/operation-label.js";
import { OwnershipError } from "../live/ownership.js";
import { endProcessTree, runHelper, spawnDetached } from "../platform/helper-process.js";
import { probeProcess } from "../platform/process-start-time.js";
import type { OptionalStep } from "../state/optional-steps.js";
import { writeSessionRecord, type AccountIdentity, type AntigravityRunFacts, type LiveRunFacts, type RefusedAction, type SessionRecord, type SessionRun } from "../state/records.js";
import type { CommandEvidence } from "../state/development-delivery.js";
import { appendJsonLine, readJsonLines } from "../state/state-files.js";
import { mayBeQuotaNotice, quotaNotice, withoutQuotaNotice } from "./antigravity-quota.js";
import { childEnd } from "./child-end.js";
import { isCommandProcess, parseChildren, PauseLedger, type ChildProcess } from "./antigravity-pause.js";
import { sessionFiles, type SessionControl } from "./claude-session.js";
import { CodexOwnedProcesses, stopCodexOwnedProcesses } from "./codex-owned-processes.js";
import { antigravityPrompt, antigravityRefusedPrompt } from "./prompts.js";
import { endOwnedLaunch, LAUNCH_CONTROLS, LAUNCH_STOPPED_FIRST, launchedIdentity, launchErrorText, LaunchFailed, onceLaunchGone, spawnOwned, type LaunchControls, type LaunchSeries } from "./launch-end.js";
import { sleepInterruption } from "./run-verdict.js";
import { toolQuestion, UNREAD_QUESTION } from "./session-question.js";
import { AgentActivity } from "./agent-activity.js";
import { SessionOutputReader, type OutputLine, type StreamEvent } from "./session-output.js";

/** The failures that are Antigravity's own refusal of a launch, by what it refused. */
const REFUSED_LAUNCH: Partial<Record<NonNullable<AntigravityRunFacts["failure"]>["kind"], NonNullable<SessionRun["launchRefusal"]>["kind"]>> = { not_signed_in: "access", refused_setting: "selection", conversation: "reopen" };
/** ACP's "authentication required": `agy` isn't signed in ("Whether the conversation still exists"). */
const NOT_SIGNED_IN = -32000;
/** How long a call that runs no model may take before the session fails. */
const SETUP_TIMEOUT_MS = 90_000;
/** How long the program has to exit once its input is closed, before Kiln ends it. */
const EXIT_GRACE_MS = 15_000;
/** The follow-ups after refused requests one attempt may send ("Carrying on"). */
export const FOLLOW_UP_LIMIT = 10;
/** A `run_command` call's input fields Kiln knows ("Command evidence"). */
const COMMAND_FIELDS = new Set(["CommandLine", "WaitMsBeforeAsync", "toolSummary", "BypassSandbox", "IsDaemon", "NotificationTimeoutSeconds"]);
export const SAVED_CONVERSATION_UNOPENED = "Kiln couldn't open the saved Antigravity conversation.";
/** How often the program's direct children are read, and a pending Pause now is judged ("Pause now", step 2). */
const PAUSE_WATCH_MS = 250;

export interface AntigravitySessionOptions {
  executable: string;
  stateDirectory: string;
  cwd: string;
  /** The run's other worktrees, added to the session as folders. */
  additionalRoots: string[];
  env: NodeJS.ProcessEnv;
  session: SessionRecord;
  cause: SessionRun["cause"];
  /** The activity's prompt, as Claude Code gets it; the background-work instruction and the note are added here. */
  prompt: string;
  /** The base model and effort to set and confirm, such as `gemini-4-neon` and `high`. */
  model: string;
  effort?: string;
  /** This computer can't run Antigravity's terminal sandbox, so the session runs in always-approve mode ("Without the terminal sandbox"). */
  withoutSandbox?: boolean;
  /** The closing instruction a refusal's follow-up ends with, for work Kiln reads a report from. */
  followUpClosing?: string;
  /** A problem found before the program started, such as an unreadable skills list: the run ends as a failed session before any prompt. */
  launchProblem?: string;
  series?: LaunchSeries;
  launchControls?: LaunchControls;
  askedToSkip?: readonly OptionalStep[];
  /** The phase works on a branch of its own, so its last step is its merge back. */
  mergesBack?: boolean;
  note?: string;
  account?: AccountIdentity;
  control?: NonNullable<SessionRun["control"]>;
  billing?: BillingSummary;
  /** Throws when spending isn't permitted any more; called just before a prompt of Kiln's own is written. */
  checkSpending?(): void;
  /**
   * Live control ("Live Controls"), on macOS. `create` makes the attempt's gate as its first
   * prompt goes; `beforeMessageWrite` saves a message's write, synced, before its prompt is
   * written, and returns false when it may no longer be written; `onEvent` receives a message's
   * receipt evidence at the first model response of its own turn; `onExit` runs once the attempt
   * has ended and its gate is closed.
   */
  live?: { create(conversationId: string): LiveRunFacts; beforeMessageWrite(uuid: string): boolean; onEvent(event: Record<string, unknown>, at: string): void; onExit(): void };
  onSubmitted?(): void;
  onSpawned?(control: SessionControl): void;
  onOutput?(lines: OutputLine[]): void;
  onRecordChange?(): void;
  onReader?(reader: SessionOutputReader): void;
  /** A `run_command` Kiln doesn't recognise: the field or value that was unexpected ("Commands Kiln doesn't recognise"). */
  onUnrecognisedCommand?(detail: string, version: string): void;
  /** Runs once the attempt's processes have stopped, before its end is judged: the engine's last sleep reading. */
  beforeEnd?(): Promise<void>;
  stopping?(): boolean;
  now?(): Date;
}

/**
 * The folder and command a command line names: one that starts `cd <path> && ` ran in that folder,
 * and the rest is the command ("Command evidence").
 *
 *   commandFolder("/repo", "cd ../api && npm test")  // { cwd: "/api", command: "npm test" }
 *   commandFolder("/repo", "npm test")               // { cwd: "/repo", command: "npm test" }
 */
export function commandFolder(cwd: string, commandLine: string): { cwd: string; command: string } {
  const match = /^cd\s+(?:"([^"]+)"|'([^']+)'|(\S+))\s+&&\s+([\s\S]+)$/.exec(commandLine);
  if (!match) return { cwd, command: commandLine };
  const path = match[1] ?? match[2] ?? match[3]!;
  return { cwd: isAbsolute(path) ? resolve(path) : resolve(cwd, path), command: match[4]! };
}

/**
 * A finished command's exit code and its output after Antigravity's "Command output:" line, or no
 * output when the result has no such line. No exit code means the result isn't one Kiln recognises.
 *
 *   commandResult({ output: "Command exited with code 3.\n\nCommand output:\nfailed\r\n", exit_code: 3 })
 *   // { exitCode: 3, output: "failed\r\n" }
 */
export function commandResult(rawOutput: unknown): { exitCode?: number; output?: string } {
  const raw = rawOutput as { output?: unknown; exit_code?: unknown } | undefined;
  if (!raw || typeof raw !== "object" || typeof raw.exit_code !== "number" || !Number.isInteger(raw.exit_code)) return {};
  const text = typeof raw.output === "string" ? raw.output : "";
  const marker = /(?:^|\n)Command output:\r?\n/.exec(text);
  return { exitCode: raw.exit_code, ...(marker ? { output: text.slice(marker.index + marker[0].length) } : {}) };
}

interface ToolCall { toolCallId?: unknown; name?: unknown; title?: unknown; kind?: unknown; status?: unknown; rawInput?: unknown; rawOutput?: unknown; locations?: unknown; content?: unknown }

/**
 * What a refused request was for ("The refusal record"): the command line for `run_command`, and
 * for any other tool its name and the first location's path, because a file tool's title doesn't
 * say whether the file was read or written.
 *
 *   refusedAction({ name: "run_command", rawInput: { CommandLine: "git push --force" } }, at)  // { tool: "run_command", action: "git push --force", at }
 *   refusedAction({ name: "edit_file", locations: [{ path: "/repo/locked.txt" }] }, at)          // { tool: "edit_file", action: "edit_file /repo/locked.txt", at }
 */
export function refusedAction(call: ToolCall, at: string): RefusedAction {
  const tool = typeof call.name === "string" && call.name ? call.name : "tool";
  const input = (call.rawInput ?? {}) as Record<string, unknown>;
  if (tool === "run_command" && typeof input.CommandLine === "string") return { tool, action: input.CommandLine, at };
  const location = Array.isArray(call.locations) ? (call.locations[0] as { path?: unknown } | undefined)?.path : undefined;
  const path = typeof location === "string" ? location : typeof input.Path === "string" ? input.Path : undefined;
  return { tool, action: path ? `${tool} ${path}` : tool, at };
}

/**
 * The session's result from one turn ("The session's result"): the agent's text from the turn's
 * last action on. Only an action starts a new run of text, and when an action arrives after the
 * text, the last run that has text is the result.
 *
 *   const text = new TurnText(); text.message("Waiting…"); text.action(); text.message("Done."); text.result  // "Done."
 */
export class TurnText {
  private runs: string[] = [];
  private current = "";
  message(text: string): void { this.current += text; }
  action(): void { if (this.current.trim()) this.runs.push(this.current); this.current = ""; }
  get result(): string | undefined { return this.current.trim() ? this.current : this.runs.at(-1); }
}

/** Kiln's own error for a call or prompt the program can no longer answer, not one Antigravity gave. */
class ExitedBeforeAnswering extends Error { constructor() { super("Antigravity exited before answering."); } }

const realPath = (path: string) => { try { return realpathSync(path); } catch { return resolve(path); } };
const textOf = (value: unknown): string => typeof value === "string" ? value : Array.isArray(value) ? value.map(textOf).filter(Boolean).join("\n") : value && typeof value === "object" && "text" in value && typeof value.text === "string" ? value.text : value && typeof value === "object" && "content" in value ? textOf(value.content) : "";
const strings = (value: unknown): string[] => typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

/** A question's text with its numbered options, as the session's result when the turn ended on it. */
function questionText(input: unknown): string {
  const questions = (input as { questions?: unknown } | undefined)?.questions;
  if (!Array.isArray(questions)) return UNREAD_QUESTION;
  return questions.map((one: { question?: unknown; options?: unknown }) => [String(one.question ?? ""), ...(Array.isArray(one.options) ? one.options.map((option, i) => `${i + 1}. ${typeof option === "string" ? option : String((option as { label?: unknown; text?: unknown })?.label ?? (option as { text?: unknown })?.text ?? "")}`) : [])].join("\n")).join("\n\n");
}

/** A message's receipt, in the form the engine reads for every agent: it is settled at Received ("Send a message"). */
const receiptEvents = (conversationId: string, uuid: string): Record<string, unknown>[] => [
  { type: "assistant", session_id: conversationId, user_message_uuid: uuid },
  { type: "result", session_id: conversationId, user_message_uuids: [uuid] },
];

/**
 * The receipt evidence an ended attempt recorded for the person's messages, as the events a
 * running attempt gives the engine: a restarted Kiln reconciles its receipts from this and never
 * writes a message again.
 */
export function antigravityInputEvidence(session: SessionRecord, run: SessionRun): { event: Record<string, unknown>; at: string }[] {
  const conversationId = session.antigravity?.conversationId;
  if (!conversationId) return [];
  return (run.antigravity?.messages ?? []).flatMap(message => message.receivedAt ? receiptEvents(conversationId, message.id).map(event => ({ event, at: message.receivedAt! })) : []);
}

/**
 * Closes an ended attempt's gate: input is sealed, which is the stop of a Pause now no cancel
 * acted on, and nothing is left open. Under a pause, an action the stop ended before it finished
 * is marked `cut`; a command the cancelled turn left unfinished, and one in `alive` (still
 * running as the conversation is released), is marked `stopped` ("What cancelling interrupts").
 * The driver does this as it ends; a later Kiln does it for an attempt whose controller died.
 */
export async function closeAntigravityGate(run: SessionRun, alive: ReadonlySet<string> = new Set()): Promise<void> {
  if (!run.live) return;
  await withGate(run.live.gateDirectory, state => {
    state.sealed = true;
    for (const input of Object.values(state.inputs ?? {})) input.terminal = true;
    recordStop(state, "seal", new Date().toISOString());
    for (const [key, operation] of Object.entries(state.operations)) {
      if (!operation.settled) {
        operation.settled = true;
        if (state.stop) { operation.cut = true; if (stoppedByCancel(state, operation)) operation.stopped = true; }
      }
      if (state.held && alive.has(key) && (state.stop?.by !== "cancel" || operation.admittedAt < state.stop.at)) operation.stopped = true;
    }
  });
}

/** A command announced before the cancel that had started its process: the cancel stopped it. */
function stoppedByCancel(state: GateState, operation: GateState["operations"][string]): boolean {
  return state.stop?.by === "cancel" && operation.name === "Bash" && !!operation.process && operation.admittedAt < state.stop.at;
}

/** The program's direct children, or nothing when `ps` couldn't be read; the next scan tries again. */
async function directChildren(parent: number, startedAt: string | undefined): Promise<ChildProcess[] | undefined> {
  // The start time is read as `processStartTime` reads it, so a claimed process keeps one identity.
  const result = await runHelper("/bin/ps", ["-axo", "pid=,ppid=,stat=,lstart="], { cwd: process.cwd(), env: { ...process.env, TZ: "UTC", LC_ALL: "C" }, timeoutMs: 5000 });
  return result.exitCode === 0 && !result.failure ? parseChildren(result.stdout, parent, startedAt) : undefined;
}

/**
 * Runs the attempt and resolves with its run once the program has exited, everything it started
 * has been stopped and the end is recorded. The session's record must already be written and hold
 * `antigravity`; a resume needs its `conversationId`.
 */
export async function runAntigravitySession(o: AntigravitySessionOptions): Promise<SessionRun> {
  const now = () => (o.now?.() ?? new Date()).toISOString();
  const { session } = o;
  const saved = session.antigravity;
  if (!saved) throw new Error("The Antigravity session has no saved model.");
  const resume = o.cause !== "launch";
  const files = sessionFiles(o.stateDirectory, session);
  mkdirSync(files.directory, { recursive: true, mode: 0o700 });
  const savedLines = readJsonLines<OutputLine>(files.output);
  const reader = new SessionOutputReader(savedLines.length, { phaseSteps: session.kind === "phase", ...(o.askedToSkip ? { askedToSkip: o.askedToSkip } : {}), ...(o.mergesBack ? { mergesBack: true } : {}), folder: o.cwd });
  reader.activity = new AgentActivity(savedLines);
  reader.restoreCommits(savedLines);
  reader.steps = [...session.steps];
  reader.lastSkill = session.lastSkill;
  o.onReader?.(reader);
  const save = () => { writeSessionRecord(o.stateDirectory, session); o.onRecordChange?.(); };
  const saveLines = (lines: OutputLine[]) => {
    if (lines.length === 0) return;
    // The reader labels an agent's own text as Claude Code's; this session's is Antigravity CLI's.
    for (const line of lines) { if (line.source === "claude") line.source = "antigravity"; appendJsonLine(files.output, line); }
    o.onOutput?.(lines);
  };
  const prompt = antigravityPrompt(o.prompt);
  const facts: AntigravityRunFacts = { refusals: [], followUps: 0, commands: [], processOwner: randomUUID() };
  const startedAt = now();
  const controls = o.launchControls ?? LAUNCH_CONTROLS;
  const run: SessionRun = { startedAt, cause: o.cause, ...o.series, handoff: "preparing", antigravity: facts,
    ...(o.control ? { control: { ...o.control, promptDigest: createHash("sha256").update(prompt).digest("hex") } } : {}),
    ...(o.note === undefined ? {} : { note: o.note }), ...(o.account === undefined ? {} : { account: o.account }) };
  // The attempt is on record before the program starts or anything is written to it.
  session.runs.push(run); save();

  // Two controllers never drive one conversation: a conversation open in a terminal isn't reopened ("Two controllers").
  if (resume && saved.conversationId) {
    try { await requireNoAntigravityTerminal(o.env, saved.conversationId); }
    catch (error) {
      if (!(error instanceof OwnershipError)) throw error;
      facts.failure = { kind: "terminal", message: error.message };
      run.handoff = "not_started"; run.launchError = error.message;
      // Kiln not being able to tell refuses nothing: the same check may answer the next time.
      if (error.code === "terminal_in_use") run.launchRefusal = { kind: "reopen", message: error.message };
      run.endedAt = now(); run.exitCode = 1; save();
      saveLines([reader.kilnLine("stderr", error.message, run.endedAt)]);
      return run;
    }
  }

  const spawned = await spawnOwned(() => spawnDetached(o.executable, ["acp", ...(o.withoutSandbox ? ["--dangerously-skip-permissions"] : []), ...o.additionalRoots.flatMap(root => ["--add-dir", root])], { cwd: o.cwd, env: { ...o.env, ...ANTIGRAVITY_ENV, KILN_CODEX_PROCESS_OWNER: facts.processOwner }, stdin: "pipe" }));
  if ("error" in spawned) {
    const { error } = spawned;
    run.endedAt = startedAt; run.spawnError = { code: error.code ?? "ERROR", message: error.message }; run.handoff = "not_started"; run.launchError = launchErrorText(error, o.env); save();
    saveLines([reader.kilnLine("stderr", `Couldn't start agy in ${o.cwd}: ${error.message}`, startedAt)]);
    return run;
  }
  const { child } = spawned;
  const pid = child.pid!; run.pid = pid;
  const { closed, gone } = childEnd(child);
  try { save(); } catch (error) { await endOwnedLaunch(pid, closed, controls); throw error; }
  child.stdin!.on("error", () => { /* The program exited before reading its input; its exit is recorded below. */ });

  // JSON-RPC: Kiln's calls by ID, the program's notifications, and its requests.
  let nextId = 0;
  let exited = false;
  const pending = new Map<number, { resolve(result: unknown): void; reject(error: Error & { code?: number }): void }>();
  const write = (message: object) => { if (!child.stdin!.writableEnded && !child.stdin!.destroyed) child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); };
  const call = (method: string, params: object, timeoutMs?: number) => new Promise<unknown>((done, fail) => {
    if (exited) { fail(new ExitedBeforeAnswering()); return; }
    const id = ++nextId;
    const timer = timeoutMs ? setTimeout(() => { pending.delete(id); fail(new Error(`Antigravity didn't answer ${method} within ${timeoutMs / 1000} seconds.`)); }, timeoutMs) : undefined;
    timer?.unref();
    pending.set(id, { resolve: result => { clearTimeout(timer); done(result); }, reject: error => { clearTimeout(timer); fail(error); } });
    write({ id, method, params });
  });

  /** When each model response of this run arrived, for the sleep verdict. */
  const modelResponses: string[] = [];
  let conversationId = resume ? saved.conversationId : undefined;
  let prompted = false;
  /** The text of the turn whose events are arriving: the oldest prompt still unanswered. */
  let turn = new TurnText();
  /** The agent's text since the last line was saved, with the message it belongs to. */
  let unsaved: { messageId?: string; text: string } | undefined;
  let thoughtMessage: string | undefined;
  /** A refused request no follow-up has answered yet; it carries over a turn a message replaced ("Carrying on"). */
  let unansweredRefusal = false;
  let repeatedRefusal = false;
  let stopRequested = false;
  const stopped = () => stopRequested || !!o.stopping?.();
  /**
   * The prompts written and not yet answered, oldest first. A later prompt ends the turn under way
   * ("Send a message"), so the first is the turn whose events arrive, and only the last one's end
   * is the activity's end.
   */
  interface Prompt { kind: "launch" | "follow_up" | "message"; uuid?: string; turn: TurnText; received?: true }
  const inFlight: Prompt[] = [];
  /** The person's messages accepted and not yet written: one is in Antigravity at a time. */
  const waitingMessages: { text: string; uuid: string; settle(outcome: "written" | "not_sent"): void }[] = [];
  /** Set in the same step that decides the attempt's end, so a message is either written before it or refused. */
  let inputClosed = false;
  let turnsOver!: () => void;
  const turnsEnded = new Promise<void>(done => { turnsOver = done; });
  const closeInput = () => {
    if (inputClosed) return;
    inputClosed = true;
    // A message still waiting was never written: Not sent, its text kept.
    for (const message of waitingMessages.splice(0)) message.settle("not_sent");
    turnsOver();
  };
  let turnResult: { text?: string; isError: boolean; subtype: string } | undefined;
  /** What Antigravity last said in a turn that has ended. */
  let lastSaid: string | undefined;
  const fail = (kind: NonNullable<AntigravityRunFacts["failure"]>["kind"], message: string) => { facts.failure ??= { kind, message }; };

  // The live gate ("Pause now"): each announced action is an operation, and the gate's lock
  // decides between a cancelled turn and Cancel pause.
  const ledger = new PauseLedger();
  let gateWork: Promise<unknown> = Promise.resolve();
  let gateFailure: Error | undefined;
  let lastEventAt = startedAt;
  /** When this attempt recorded the gate's stop and cancelled the turn. */
  let cancelledAt: string | undefined;
  let cancelling = false;
  let cancelGrace: NodeJS.Timeout | undefined;
  /** One write at a time, in the order the session's events arrived. */
  const gateWrite = <T>(update: (state: GateState) => T): Promise<T | undefined> => {
    const directory = run.live!.gateDirectory;
    const work = gateWork.then(() => withGate(directory, state => {
      if (Date.parse(lastEventAt) > Date.parse(state.observedAt)) state.observedAt = lastEventAt;
      return update(state);
    })).catch(error => {
      // A gate that can't be written can't coordinate a pause: the attempt ends as a failed session.
      gateFailure ??= error as Error;
      if (!inputClosed) { write({ method: "session/cancel", params: { sessionId: conversationId } }); closeInput(); }
      return undefined;
    });
    gateWork = work;
    return work;
  };
  /** Reads the hold as the gate has it now: one recorded since the last look notes what the pause waits for. */
  const held = (): boolean => {
    if (!run.live) return false;
    const pending = !!readGate(run.live.gateDirectory).held;
    if (pending && !ledger.held) ledger.hold();
    // Cancel pause withdrew the hold: the session carries on, and a waiting message can go.
    else if (!pending && ledger.held && cancelledAt === undefined) { ledger.release(); writeNextMessage(); }
    return pending;
  };
  /** Cancels the turn once a pending Pause now waits for nothing more ("Pause now", step 3), recording the stop in the same step. */
  const judgePause = (at: string) => {
    if (!run.live || cancelling || cancelledAt !== undefined || inputClosed || !prompted) return;
    if (!held() || ledger.verdict() !== "cancel") return;
    cancelling = true;
    void gateWrite(state => {
      // Cancel pause is decided by this same lock: a hold it withdrew first is never acted on.
      if (!state.held || state.stop) return false;
      recordStop(state, "cancel", at);
      return true;
    }).then(recorded => {
      cancelling = false;
      if (!recorded) return;
      cancelledAt = at;
      ledger.stop();
      for (const message of waitingMessages.splice(0)) message.settle("not_sent");
      write({ method: "session/cancel", params: { sessionId: conversationId } });
      // A program that doesn't end its turn is ended as any other that stops answering.
      cancelGrace = setTimeout(closeInput, EXIT_GRACE_MS);
      cancelGrace.unref();
    });
  };
  const openQuestions = new Map<string, unknown>();
  const skillByPath = new Map(saved.skills.map(skill => [realPath(skill.path), skill.name]));
  /** Command announcements still waiting for their result, by Antigravity's call ID, oldest first. */
  const openCommands = new Map<string, CommandEvidence[]>();
  /** Call IDs announced without a command record, so their results write no second notice. */
  const unrecorded = new Set<string>();
  let protocolFailure: string | undefined;

  const emit = (event: StreamEvent, at: string) => {
    appendJsonLine(files.events, { at, event });
    const stepsBefore = reader.steps.length, skillBefore = reader.lastSkill;
    saveLines(reader.readEvent(event, at));
    if (reader.steps.length !== stepsBefore || reader.lastSkill !== skillBefore) {
      session.steps = [...reader.steps];
      if (reader.lastSkill) session.lastSkill = reader.lastSkill;
      save();
    }
  };
  const assistant = (content: unknown[], at: string) => emit({ type: "assistant", session_id: session.sessionId, parent_tool_use_id: null, message: { model: facts.confirmed?.model ?? o.model, content } }, at);
  const flushText = (at: string) => {
    if (!unsaved?.text.trim()) { unsaved = undefined; return; }
    const text = unsaved.text; unsaved = undefined;
    // Its quota message is saved as Claude Code's usage-limit notice is: nothing the agent said, and no model response.
    const notice = quotaNotice(text, at);
    const said = notice ? withoutQuotaNotice(text) : text;
    if (said.trim()) { responded(at); assistant([{ type: "text", text: said }], at); }
    if (notice) emit({ type: "assistant", session_id: session.sessionId, parent_tool_use_id: null, error: "rate_limit", message: { model: "<synthetic>", content: [{ type: "text", text: notice.text }] } }, at);
    // Only the last thing a run said can be why it ended.
    if (notice) facts.quotaNotice = { at, ...(notice.resetsAt ? { resetsAt: notice.resetsAt } : {}) };
    else delete facts.quotaNotice;
  };
  /** A model response starts the activity and survives a sleep ("A model response"). */
  const responded = (at: string) => {
    if (!prompted) return;
    modelResponses.push(at);
    if (session.firstResponseAt === undefined) { session.firstResponseAt = at; save(); }
    // The first model response of a message's own turn is its Received ("Send a message").
    const answering = inFlight[0];
    if (answering?.kind !== "message" || answering.received) return;
    answering.received = true;
    const uuid = answering.uuid!;
    const written = facts.messages?.find(message => message.id === uuid);
    if (written) { written.receivedAt = at; save(); }
    for (const event of receiptEvents(conversationId!, uuid)) o.live?.onEvent(event, at);
    void gateWrite(state => { const input = state.inputs?.[uuid]; if (input) input.terminal = true; });
    writeNextMessage();
  };

  /** Writes one prompt. Its answer is read as it arrives, in order with the session's events. */
  const writePrompt = (kind: Prompt["kind"], text: string, uuid?: string) => {
    const entry: Prompt = { kind, turn: new TurnText(), ...(uuid ? { uuid } : {}) };
    inFlight.push(entry);
    if (inFlight.length === 1) { turn = entry.turn; unsaved = undefined; }
    const id = ++nextId;
    pending.set(id, { resolve: result => turnEnded(entry, result as { stopReason?: unknown } | undefined), reject: error => turnEnded(entry, undefined, error) });
    write({ id, method: "session/prompt", params: { sessionId: conversationId, prompt: [{ type: "text", text }] } });
    // A follow-up counts once it is written, even if a message then replaces its turn.
    if (kind === "follow_up") { facts.followUps++; unansweredRefusal = false; save(); }
  };
  /** A prompt's turn ended. Only the end of the turn that answers the last prompt written is the activity's end. */
  const turnEnded = (entry: Prompt, reply: { stopReason?: unknown } | undefined, error?: Error) => {
    const at = now();
    flushText(at);
    const index = inFlight.indexOf(entry);
    if (index !== -1) inFlight.splice(index, 1);
    const reason = error ? undefined : typeof reply?.stopReason === "string" ? reply.stopReason : "end_turn";
    const result = entry.turn.result;
    lastSaid = result ?? lastSaid;
    const ended = () => emit({ type: "result", subtype: "success", is_error: false, session_id: session.sessionId, stop_reason: reason, ...(result === undefined ? {} : { result }) }, at);
    // The hold is read before the end is judged: a Cancel pause not yet seen frees a waiting message, which then replaces this turn.
    const pausePending = !error && reason === "end_turn" && !stopped() && cancelledAt === undefined && held();
    if (inFlight.length > 0) {
      // A later prompt replaced this turn: it answers a question the turn left, and a refusal carries over to it.
      openQuestions.clear();
      reader.activity.endTurn();
      if (reason === "end_turn") ended();
      turn = inFlight[0]!.turn; unsaved = undefined;
      return;
    }
    const end = (outcome?: typeof turnResult) => { if (outcome) turnResult = outcome; closeInput(); };
    if (error) {
      if (stopped() || cancelledAt !== undefined) { end(); return; }
      facts.turnError = error.message;
      end({ subtype: error instanceof ExitedBeforeAnswering ? "antigravity_stop" : "error_during_execution", isError: true, text: error.message });
    } else if (reason === "cancelled" || stopped() || cancelledAt !== undefined) end();
    else if (reason !== "end_turn") { facts.turnError = `Antigravity ended the turn: ${reason}.`; end({ subtype: result === undefined ? "antigravity_stop" : "error_during_execution", isError: true, text: result ?? facts.turnError }); }
    else if (openQuestions.size > 0) {
      // The turn ended on a question nobody is here to answer: it is the session's result, and no follow-up is sent.
      facts.question = true;
      const asked = toolQuestion([...openQuestions.values()].at(-1));
      if (asked) run.question = asked;
      end({ subtype: "success", isError: false, text: result ?? asked ?? questionText([...openQuestions.values()].at(-1)) });
    } else if (unansweredRefusal && !repeatedRefusal && facts.followUps < FOLLOW_UP_LIMIT && !(entry.kind === "message" && !entry.received) && !pausePending) {
      // Nothing of Kiln's own is written behind a message that never read Received, or under a pending Pause now.
      try { o.checkSpending?.(); } catch (problem) { fail("protocol", (problem as Error).message); end(); return; }
      ended();
      writePrompt("follow_up", antigravityRefusedPrompt(o.followUpClosing));
    } else end({ subtype: "success", isError: false, ...(result === undefined ? {} : { text: result }) });
  };

  /** A message in Antigravity that hasn't read Received: nothing else is written behind it. */
  const messageUnreceived = () => inFlight.some(entry => entry.kind === "message" && !entry.received);
  const writeMessage = (text: string, uuid: string): "written" | "not_sent" => {
    // The engine saves the write, synced, before any of it reaches the program, and refuses one spending no longer permits.
    if (!o.live!.beforeMessageWrite(uuid)) return "not_sent";
    (facts.messages ??= []).push({ id: uuid, writtenAt: now() }); save();
    writePrompt("message", text, uuid);
    return "written";
  };
  /** Writes the waiting messages a message's Received, or a withdrawn hold, has freed: one in Antigravity at a time, none under a pending Pause now. */
  function writeNextMessage(): void {
    // The hold is read from the gate here, so one recorded just before a message's Received keeps the next in Kiln.
    while (!inputClosed && waitingMessages.length > 0 && !messageUnreceived() && !held()) {
      const next = waitingMessages.shift()!;
      next.settle(writeMessage(next.text, next.uuid));
    }
  }
  /**
   * One more prompt on the running session, with the text exactly as typed. The engine calls this
   * inside the gate's lock. A message accepted while an earlier one hasn't read Received waits
   * here, and the promise settles once it is written or can no longer be.
   */
  const sendMessage = (text: string, uuid: string): Promise<"written" | "uncertain" | "not_sent"> => {
    if (inputClosed || exited || !prompted || !run.live) return Promise.resolve("not_sent");
    if (!messageUnreceived() && waitingMessages.length === 0) return Promise.resolve(writeMessage(text, uuid));
    return new Promise(settle => { waitingMessages.push({ text, uuid, settle }); });
  };

  /** The Claude Code tool call Kiln's readers know, for an Antigravity action. */
  const toolUse = (toolCall: ToolCall): { id: string; name: string; input: Record<string, unknown> } => {
    const id = String(toolCall.toolCallId ?? ""), name = String(toolCall.name ?? "tool");
    const input = (toolCall.rawInput && typeof toolCall.rawInput === "object" ? toolCall.rawInput : {}) as Record<string, unknown>;
    if (name === "run_command") return { id, name: "Bash", input: { command: String(input.CommandLine ?? ""), ...(typeof input.toolSummary === "string" ? { description: input.toolSummary } : {}) } };
    // Antigravity has no skill tool: a session opens a skill by reading its file ("Progress steps").
    if (name === "read_file" && typeof input.Path === "string" && skillByPath.has(realPath(input.Path))) return { id, name: "Skill", input: { skill: skillByPath.get(realPath(input.Path))! } };
    // The action that gives a subagent work carries its prompt, where a reviewer sent to a review's own skill file shows.
    if (name === "invoke_subagent" || name === "send_message") return { id, name: "Agent", input: { description: typeof toolCall.title === "string" && toolCall.title ? toolCall.title : name, prompt: strings(input).join("\n") } };
    if (name === "ask_question") return { id, name, input: { description: questionText(input) } };
    return { id, name, input: typeof input.Path === "string" ? { file_path: input.Path, ...input } : input };
  };

  const announceCommand = (toolCall: ToolCall, at: string) => {
    const id = String(toolCall.toolCallId ?? "");
    const input = (toolCall.rawInput && typeof toolCall.rawInput === "object" ? toolCall.rawInput : {}) as Record<string, unknown>;
    const extra = Object.keys(input).find(key => !COMMAND_FIELDS.has(key));
    if (extra !== undefined || typeof input.CommandLine !== "string") {
      unrecorded.add(id);
      o.onUnrecognisedCommand?.(extra !== undefined ? `run_command carried the input field ${extra}, which Kiln doesn't know; that command has no record.` : "run_command carried no CommandLine; that command has no record.", facts.version ?? "unrecognised");
      return;
    }
    // A call ID the session already holds a command record for gets #2, #3 and so on ("Command record IDs").
    const earlier = session.runs.flatMap(one => one.antigravity?.commands ?? []).filter(command => command.callId === id || command.callId.startsWith(`${id}#`)).length;
    const command: CommandEvidence = { source: session.sessionId, callId: earlier === 0 ? id : `${id}#${earlier + 1}`, ...commandFolder(o.cwd, input.CommandLine), calledAt: at };
    facts.commands.push(command);
    openCommands.set(id, [...(openCommands.get(id) ?? []), command]);
    save();
  };
  const settleCommand = (toolCall: ToolCall, at: string) => {
    const id = String(toolCall.toolCallId ?? "");
    // An update settles the latest still-unsettled announcement with its call ID.
    const command = openCommands.get(id)?.pop();
    if (!command) { unrecorded.delete(id); return; }
    if (toolCall.status !== "completed") return; // A failed action has no result.
    const result = commandResult(toolCall.rawOutput);
    if (result.exitCode === undefined) { o.onUnrecognisedCommand?.("a completed run_command carried no numeric exit_code; that command has no result.", facts.version ?? "unrecognised"); return; }
    Object.assign(command, { resultAt: at, exitCode: result.exitCode, outcome: result.exitCode === 0 ? "success" : "error", ...(result.output === undefined ? {} : { output: result.output }) });
    save();
  };

  const update = (params: { update?: Record<string, unknown> }, at: string) => {
    const one = params.update;
    if (!one) return;
    lastEventAt = at;
    const kind = one.sessionUpdate;
    if (kind === "agent_message_chunk") {
      const text = textOf(one.content);
      if (!text) return;
      const messageId = typeof one.messageId === "string" ? one.messageId : undefined;
      if (unsaved && unsaved.messageId !== messageId) flushText(at);
      unsaved ??= { ...(messageId ? { messageId } : {}), text: "" };
      unsaved.text += text;
      if (!mayBeQuotaNotice(unsaved.text)) responded(at);
      turn.message(text);
    } else if (kind === "agent_thought_chunk" || kind === "plan") {
      responded(at);
      // One saved event for each thought, so the run's last output time follows the model without a line for every piece.
      const messageId = kind === "plan" ? `plan-${at}` : typeof one.messageId === "string" ? one.messageId : "thought";
      if (thoughtMessage !== messageId) { thoughtMessage = messageId; appendJsonLine(files.events, { at, event: { type: "assistant", session_id: session.sessionId, parent_tool_use_id: null, message: { content: [] }, antigravity: kind } }); }
    } else if (kind === "tool_call") {
      responded(at);
      flushText(at); turn.action(); thoughtMessage = undefined; delete facts.quotaNotice;
      const toolCall = one as ToolCall;
      if (toolCall.name === "run_command") announceCommand(toolCall, at);
      if (toolCall.name === "ask_question") openQuestions.set(String(toolCall.toolCallId ?? ""), toolCall.rawInput);
      const use = toolUse(toolCall);
      if (run.live) {
        // A hold recorded just before this announcement is noted first, so the action is never among those it waits for.
        held();
        const action = ledger.announce(use.id, String(toolCall.name ?? "tool"), toolCall.rawInput, at);
        const unwaited = action.kind === "daemon" || action.kind === "timer" || action.kind === "check";
        void gateWrite(state => { state.operations[action.key] = { name: use.name, admittedAt: at, label: operationLabel(use.name, use.input), ...(unwaited ? { unwaited: true as const } : {}), ...(action.afterStop ? { settled: true, cut: true as const } : {}) }; });
        judgePause(at);
      }
      assistant([{ type: "tool_use", id: use.id, name: use.name, input: use.input }], at);
    } else if (kind === "tool_call_update") {
      flushText(at); turn.action();
      const toolCall = one as ToolCall;
      if (toolCall.status !== "completed" && toolCall.status !== "failed") return;
      const id = String(toolCall.toolCallId ?? "");
      openQuestions.delete(id);
      const failed = toolCall.status === "failed";
      let text = textOf(toolCall.rawOutput) || textOf(toolCall.content);
      let isError = failed;
      if (toolCall.name === "run_command") {
        const result = commandResult(toolCall.rawOutput);
        if (result.exitCode !== undefined) { text = result.output ?? ""; isError = result.exitCode !== 0; }
        settleCommand(toolCall, at);
      }
      const action = run.live ? ledger.settle(id) : undefined;
      if (action) {
        void gateWrite(state => {
          const operation = state.operations[action.key];
          if (!operation || operation.settled) return;
          operation.settled = true;
          // An action that fails once the turn is cancelled is one the cancel ended ("What cancelling interrupts").
          if (failed && state.stop?.by === "cancel" && operation.admittedAt < state.stop.at) { operation.cut = true; if (stoppedByCancel(state, operation)) operation.stopped = true; }
        });
        judgePause(at);
      }
      emit({ type: "user", session_id: session.sessionId, message: { content: [{ type: "tool_result", tool_use_id: id, content: text, is_error: isError }] } }, at);
    }
    // Usage, session, mode, config and command-list updates, and anything Kiln doesn't know, are ignored.
  };

  /** A permission request is answered with the refusal, and recorded ("A permission request"). */
  const refuse = (id: unknown, params: { toolCall?: ToolCall; options?: unknown }, at: string) => {
    flushText(at); turn.action();
    const options = Array.isArray(params.options) ? params.options as { optionId?: unknown; kind?: unknown }[] : [];
    const reject = options.find(option => option.kind === "reject_once") ?? options.find(option => typeof option.kind === "string" && option.kind.startsWith("reject"));
    write(reject && typeof reject.optionId === "string" ? { id, result: { outcome: { outcome: "selected", optionId: reject.optionId } } } : { id, result: { outcome: { outcome: "cancelled" } } });
    const refusal = refusedAction(params.toolCall ?? {}, at);
    // Two refusals are the same action when the tool and the action are identical; after a second, Kiln sends no more follow-ups.
    if (facts.refusals.some(earlier => earlier.tool === refusal.tool && earlier.action === refusal.action)) repeatedRefusal = true;
    facts.refusals.push(refusal);
    unansweredRefusal = true;
    save();
    emit({ type: "system", subtype: "permission_denied", session_id: session.sessionId, tool_name: refusal.action }, at);
  };

  let observations = Promise.resolve();
  let readFailure: unknown;
  const readLine = (line: string) => {
    if (line.trim() === "") return;
    const at = now();
    let message: { id?: unknown; method?: unknown; params?: unknown; result?: unknown; error?: { code?: unknown; message?: unknown } };
    try { message = JSON.parse(line); } catch { message = {}; }
    if (!message || typeof message !== "object" || (message.method === undefined && message.id === undefined)) {
      // A message that isn't valid JSON-RPC fails the session: the whole agent can't run.
      appendJsonLine(files.events, { at, event: { unparsed: line } });
      protocolFailure ??= "Antigravity wrote a message Kiln can't read.";
      closeInput(); child.stdin!.end();
      return;
    }
    if (message.method === undefined) {
      const waiting = typeof message.id === "number" ? pending.get(message.id) : undefined;
      if (!waiting) return;
      pending.delete(message.id as number);
      if (message.error) waiting.reject(Object.assign(new Error(String(message.error.message ?? "Antigravity refused the request.")), typeof message.error.code === "number" ? { code: message.error.code } : {}));
      else waiting.resolve(message.result);
    } else if (message.id === undefined) {
      if (message.method === "session/update") update((message.params ?? {}) as { update?: Record<string, unknown> }, at);
    } else if (message.method === "session/request_permission") refuse(message.id, (message.params ?? {}) as { toolCall?: ToolCall; options?: unknown }, at);
    // Any other request is answered as unsupported, so none holds the session open.
    else write({ id: message.id, error: { code: -32601, message: "unsupported" } });
  };
  let stdout = "";
  child.stdout!.setEncoding("utf8");
  child.stderr!.setEncoding("utf8");
  child.stdout!.on("data", (chunk: string) => {
    stdout += chunk;
    let newline;
    while ((newline = stdout.indexOf("\n")) !== -1) {
      const line = stdout.slice(0, newline); stdout = stdout.slice(newline + 1);
      observations = observations.then(() => readLine(line)).catch(error => { readFailure ??= error; closeInput(); child.stdin!.end(); });
    }
  });
  child.stderr!.on("data", (text: string) => { appendFileSync(files.stderr, text, { mode: 0o600 }); });
  /** The program has exited and everything it wrote is read: a call or prompt still unanswered never will be. */
  const drained = closed.then(async () => {
    await observations;
    exited = true;
    for (const [id, waiting] of pending) { pending.delete(id); waiting.reject(new ExitedBeforeAnswering()); }
    closeInput();
  });

  o.onSpawned?.({
    pid,
    ...(o.live ? { sendMessage, inputOpen: () => prompted && !!run.live && !inputClosed && !exited } : {}),
    interrupt: () => {
      stopRequested = true;
      closeInput();
      if (conversationId) write({ method: "session/cancel", params: { sessionId: conversationId } });
      child.stdin!.end();
    },
    endTree: signal => { stopRequested = true; closeInput(); void endProcessTree(pid, signal); },
    closed: closed.then(() => undefined),
    gone,
  });

  /** The program's direct children: a command a subagent runs never reaches the stream ("Pause now", step 2). */
  let watching: Promise<void> = Promise.resolve();
  let watchBusy = false;
  let watch: NodeJS.Timeout | undefined;
  const watchPause = () => {
    watch = setInterval(() => {
      if (watchBusy || inputClosed) return;
      watchBusy = true;
      watching = directChildren(pid, run.processStartTime).then(children => {
        // The turn can end before the next inventory. Remember every verified
        // command for cleanup, including subagent commands with no announcement.
        for (const child of children ?? []) {
          if (isCommandProcess(child.stat)) tracker.remember({ pid: child.pid, startTime: child.startTime });
        }
        for (const action of children ? ledger.processes(children) : []) {
          const claimed = action.process!;
          void gateWrite(state => { const operation = state.operations[action.key]; if (operation) operation.process = claimed; });
        }
        judgePause(now());
      }).catch(error => { gateFailure ??= error as Error; closeInput(); }).finally(() => { watchBusy = false; });
    }, PAUSE_WATCH_MS);
    watch.unref();
  };

  let trackerFailure: Error | undefined;
  const tracker = new CodexOwnedProcesses(run, save, error => { trackerFailure ??= error; }, text => saveLines([reader.kilnLine("stderr", text, now())]));
  try {
    if (o.launchProblem) throw new LaunchFailed(o.launchProblem);
    run.processStartTime = await launchedIdentity(pid, "Antigravity", controls); save();
    await tracker.start();
    const initialized = await call("initialize", { protocolVersion: 1, clientCapabilities: {} }, SETUP_TIMEOUT_MS) as { agentInfo?: { version?: unknown } } | undefined;
    if (typeof initialized?.agentInfo?.version === "string") facts.version = initialized.agentInfo.version;
    let opened: { sessionId?: unknown } | undefined;
    try {
      opened = await call(resume ? "session/resume" : "session/new", { ...(resume ? { sessionId: conversationId } : {}), cwd: o.cwd, mcpServers: [] }, SETUP_TIMEOUT_MS) as { sessionId?: unknown } | undefined;
    } catch (error) {
      const code = (error as { code?: number }).code;
      if (code === NOT_SIGNED_IN) fail("not_signed_in", ANTIGRAVITY_NOT_SIGNED_IN);
      else if (resume && code !== undefined) { saved.resumeError = (error as Error).message; fail("conversation", SAVED_CONVERSATION_UNOPENED); }
      else throw error;
    }
    if (!facts.failure) {
      if (!resume) {
        if (typeof opened?.sessionId !== "string" || !opened.sessionId) throw new Error("Antigravity opened no conversation.");
        conversationId = opened.sessionId;
        saved.conversationId = conversationId;
      }
      delete saved.resumeError;
      // The conversation's ID is saved before any prompt.
      save();
      // The model, the effort and the mode, `auto` wherever the sandbox runs, are set and read back before every first prompt: a
      // resumed conversation comes back on Antigravity's own defaults ("Running the pick").
      const confirmed: Record<string, string> = {};
      for (const [configId, value] of [["model", o.model], ...(o.effort ? [["thought_level", o.effort]] : []), ["mode", o.withoutSandbox ? "default" : "auto"]] as [string, string][]) {
        let read: string | undefined;
        try {
          const reply = await call("session/set_config_option", { sessionId: conversationId, configId, value }, SETUP_TIMEOUT_MS) as { configOptions?: { id?: unknown; currentValue?: unknown }[] } | undefined;
          const option = reply?.configOptions?.find(one => one.id === configId);
          read = typeof option?.currentValue === "string" ? option.currentValue : undefined;
        } catch (error) {
          if ((error as { code?: number }).code === undefined) throw error;
          fail("refused_setting", refusedSetting(configId, value, (error as Error).message));
          break;
        }
        if (read !== value) { fail("refused_setting", refusedSetting(configId, value, read === undefined ? "Antigravity didn't report it back." : `Antigravity reported ${read}.`)); break; }
        confirmed[configId] = read;
      }
      if (!facts.failure) {
        facts.confirmed = { model: confirmed.model!, ...(confirmed.thought_level ? { effort: confirmed.thought_level } : {}), mode: confirmed.mode! };
        session.permissionMode = facts.confirmed.mode;
        save();
        emit({ type: "system", subtype: "init", session_id: session.sessionId, model: facts.confirmed.model, permissionMode: facts.confirmed.mode, ...(facts.version ? { agy_version: facts.version } : {}) }, now());
        o.checkSpending?.();
        // The gate is made as the first prompt goes, so no hold comes before the session has work to stop.
        if (o.live) { run.live = o.live.create(conversationId!); save(); watchPause(); }
        if (exited || child.exitCode !== null || child.signalCode !== null || child.stdin!.writableEnded) throw new LaunchFailed("Antigravity ended before Kiln sent it anything.");
        run.handoff = "send_intent"; save();
        writePrompt("launch", prompt);
        // A conversation began: the prompt is written, after its model, effort and mode were confirmed.
        prompted = true;
        facts.promptedAt = now(); run.handoff = "confirmed";
        if (o.billing) run.billing = structuredClone(o.billing);
        if (run.control) run.control.submitted = true;
        save();
        o.onSubmitted?.();
        await turnsEnded;
      }
    }
  } catch (error) {
    await observations.catch(() => undefined);
    if (!stopped()) fail("protocol", protocolFailure ?? (error as Error).message);
  }
  if (!prompted) {
    run.handoff = "not_started";
    run.launchError = launchErrorText(facts.failure?.message ?? LAUNCH_STOPPED_FIRST, o.env);
    const refused = facts.failure && REFUSED_LAUNCH[facts.failure.kind];
    if (refused) run.launchRefusal = { kind: refused, message: run.launchError };
  }

  // The turn that answers the last prompt has ended: closing the program's input ends it.
  closeInput();
  child.stdin!.end();
  // A launch that never had its prompt has nothing to finish, so it has only a moment to end by itself.
  const unresolved = prompted ? undefined : await endOwnedLaunch(pid, closed, controls, controls.terminateMs);
  if (unresolved) {
    run.cleanupUnresolved = unresolved;
    // What is left is still watched: its end settles the launch whenever it comes.
    void onceLaunchGone(pid, closed, () => { delete run.cleanupUnresolved; save(); }).catch(() => undefined);
  }
  let kill: NodeJS.Timeout | undefined;
  const grace = setTimeout(() => { void endProcessTree(pid, "SIGTERM"); kill = setTimeout(() => { void endProcessTree(pid, "SIGKILL"); }, 5000); }, EXIT_GRACE_MS);
  const [code, signal] = unresolved ? [child.exitCode, child.signalCode] : await closed;
  clearTimeout(grace); clearTimeout(kill); clearTimeout(cancelGrace); clearInterval(watch);
  if (stdout.trim()) readLine(stdout);
  if (!unresolved) await drained;
  await watching;
  await tracker.close();
  // A command still running as a pause releases the conversation is named before it is stopped ("What cancelling interrupts").
  const alive = new Set<string>();
  if (run.live) for (const action of ledger.actions) {
    if (!action.process) continue;
    const { state } = await probeProcess(action.process.pid, action.process.startTime, { timeoutMs: 5000 });
    if (state === "gone") continue;
    if (state === "alive") alive.add(action.key);
    // The program can end before the ownership scan has seen its last command, which nothing ties to it afterwards.
    const { pid: left, startTime } = action.process; const owned = facts.ownedProcesses ??= [];
    if (!owned.some(one => one.pid === left && one.startTime === startTime)) owned.push({ pid: left, startTime });
  }
  // Everything the program started is stopped when the attempt ends, so a daemon never outlives it ("What the session leaves running").
  let cleanupFailure: string | undefined;
  try { await stopCodexOwnedProcesses(run, { rereadMs: controls.rereadMs, stopping: () => !!o.stopping?.() }); } catch (error) { cleanupFailure = facts.cleanupFailure = (error as Error).message; }
  if (run.live) {
    await gateWork;
    try { await closeAntigravityGate(run, alive); } catch (error) { gateFailure ??= error as Error; }
  }
  const broken = protocolFailure ?? (readFailure as Error | undefined)?.message ?? gateFailure?.message;
  // Kept from a turn whose end no longer counts, as from one that never ended.
  const agentText = (turnResult?.subtype === "antigravity_stop" ? undefined : turnResult?.text) ?? turn.result ?? lastSaid;
  if (broken !== undefined && !stopped()) { turnResult = undefined; fail("protocol", broken); }

  await o.beforeEnd?.();
  const endedAt = now();
  const runIndex = session.runs.indexOf(run);
  if (run.interruptedBy === undefined && !o.stopping?.()) {
    const interruption = sleepInterruption(session.sleeps, runIndex, modelResponses);
    if (interruption) { run.interruptedBy = "sleep"; run.interruptedAt = interruption.at; }
  }
  const failure = facts.failure?.message ?? (trackerFailure && !turnResult ? trackerFailure.message : undefined);
  if (prompted && failure !== undefined) run.result = { subtype: "antigravity_stop", isError: true, text: failure };
  // A model, effort or mode a new conversation didn't take is handled as a refused model is: the next fallback position is tried ("Running the pick").
  if (facts.failure?.kind === "refused_setting" && !resume) run.preWorkRefusal = { kind: "selection", reason: facts.failure.message };
  else if (turnResult) run.result = turnResult;
  if (run.result?.subtype === "antigravity_stop" && agentText !== undefined) run.result.agentText = agentText;
  if (run.result) emit({ type: "result", subtype: run.result.subtype, is_error: run.result.isError, session_id: session.sessionId, ...(run.result.text === undefined ? {} : { result: run.result.text }) }, endedAt);
  const extra = [...(failure !== undefined ? [reader.kilnLine("stderr", failure, endedAt)] : []), ...(cleanupFailure ? [reader.kilnLine("stderr", cleanupFailure, endedAt)] : [])];
  run.endedAt = endedAt;
  if (code !== null) run.exitCode = failure !== undefined && code === 0 ? 1 : code;
  if (signal !== null) run.signal = signal;
  save();
  saveLines([...extra, reader.exitLine(code, signal, endedAt)]);
  o.live?.onExit();
  return run;
}

const SETTING_NAMES: Record<string, string> = { model: "model", thought_level: "effort", mode: "mode" };
/** Why a setting Kiln asked for isn't in force, as the stop shows it. */
function refusedSetting(configId: string, value: string, detail: string): string {
  return `Antigravity didn't take the ${SETTING_NAMES[configId] ?? configId} ${value}. ${detail}`;
}
