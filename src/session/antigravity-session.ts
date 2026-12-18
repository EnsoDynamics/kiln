// Runs one attempt of an Antigravity CLI session over ACP (Kiln Antigravity CLI technical design,
// "Running a Session" and "Refused Actions"): one `agy acp` process, JSON-RPC over its input and
// output. Kiln opens or resumes the conversation, sets and confirms the model, effort and `auto`
// mode, sends the prompt, answers every permission request with a refusal, and closes the
// program's input once the turn that answers the last prompt has ended. What the session sends is
// saved as the events Kiln already reads for Claude Code, so the page, the terminal, the saved
// output and the progress steps need only the agent's name.

import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, realpathSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { ANTIGRAVITY_ENV, ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import type { BillingSummary } from "../billing/inspection.js";
import { endProcessTree, spawnDetached } from "../platform/helper-process.js";
import { processStartTime } from "../platform/process-start-time.js";
import type { OptionalStep } from "../state/optional-steps.js";
import { writeSessionRecord, type AccountIdentity, type AntigravityRunFacts, type RefusedAction, type SessionRecord, type SessionRun } from "../state/records.js";
import type { CommandEvidence } from "../state/development-delivery.js";
import { appendJsonLine, readJsonLines } from "../state/state-files.js";
import { sessionFiles, type SessionControl } from "./claude-session.js";
import { CodexOwnedProcesses, stopCodexOwnedProcesses } from "./codex-owned-processes.js";
import { antigravityPrompt, antigravityRefusedPrompt } from "./prompts.js";
import { sleepInterruption } from "./run-verdict.js";
import { SessionOutputReader, type OutputLine, type StreamEvent } from "./session-output.js";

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
export const SAVED_CONVERSATION_UNOPENED = "Kiln couldn't open the saved Antigravity CLI conversation.";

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
  /** The closing instruction a refusal's follow-up ends with, for work Kiln reads a report from. */
  followUpClosing?: string;
  /** A problem found before the program started, such as an unreadable skills list: the run ends as a failed session before any prompt. */
  launchProblem?: string;
  askedToSkip?: readonly OptionalStep[];
  note?: string;
  account?: AccountIdentity;
  control?: NonNullable<SessionRun["control"]>;
  billing?: BillingSummary;
  /** Throws when spending isn't permitted any more; called just before a prompt is written. */
  checkSpending?(): void;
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

const realPath = (path: string) => { try { return realpathSync(path); } catch { return resolve(path); } };
const textOf = (value: unknown): string => typeof value === "string" ? value : Array.isArray(value) ? value.map(textOf).filter(Boolean).join("\n") : value && typeof value === "object" && "text" in value && typeof value.text === "string" ? value.text : value && typeof value === "object" && "content" in value ? textOf(value.content) : "";
const strings = (value: unknown): string[] => typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

/** A question's text with its numbered options, as the session's result when the turn ended on it. */
function questionText(input: unknown): string {
  const questions = (input as { questions?: unknown } | undefined)?.questions;
  if (!Array.isArray(questions)) return "Antigravity CLI asked a question.";
  return questions.map((one: { question?: unknown; options?: unknown }) => [String(one.question ?? ""), ...(Array.isArray(one.options) ? one.options.map((option, i) => `${i + 1}. ${typeof option === "string" ? option : String((option as { label?: unknown; text?: unknown })?.label ?? (option as { text?: unknown })?.text ?? "")}`) : [])].join("\n")).join("\n\n");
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
  if (!saved) throw new Error("The Antigravity CLI session has no saved model.");
  const resume = o.cause !== "launch";
  const files = sessionFiles(o.stateDirectory, session);
  mkdirSync(files.directory, { recursive: true, mode: 0o700 });
  const savedLines = readJsonLines<OutputLine>(files.output);
  const reader = new SessionOutputReader(savedLines.length, { phaseSteps: session.kind === "phase", ...(o.askedToSkip ? { askedToSkip: o.askedToSkip } : {}) });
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
  const run: SessionRun = { startedAt, cause: o.cause, antigravity: facts,
    ...(o.control ? { control: { ...o.control, promptDigest: createHash("sha256").update(prompt).digest("hex") } } : {}),
    ...(o.note === undefined ? {} : { note: o.note }), ...(o.account === undefined ? {} : { account: o.account }) };
  // The attempt is on record before the program starts or anything is written to it.
  session.runs.push(run); save();

  const child = spawnDetached(o.executable, ["acp", ...o.additionalRoots.flatMap(root => ["--add-dir", root])], { cwd: o.cwd, env: { ...o.env, ...ANTIGRAVITY_ENV, KILN_CODEX_PROCESS_OWNER: facts.processOwner }, stdin: "pipe" });
  if (child.pid === undefined) {
    const error = await new Promise<NodeJS.ErrnoException>(done => child.once("error", done));
    run.endedAt = startedAt; run.spawnError = { code: error.code ?? "ERROR", message: error.message }; save();
    saveLines([reader.kilnLine("stderr", `Couldn't start agy in ${o.cwd}: ${error.message}`, startedAt)]);
    return run;
  }
  const pid = child.pid; run.pid = pid;
  const closed = new Promise<[number | null, NodeJS.Signals | null]>(done => child.once("close", (code, signal) => done([code, signal])));
  try { save(); } catch (error) { void endProcessTree(pid, "SIGKILL"); await closed; throw error; }
  child.stdin!.on("error", () => { /* The program exited before reading its input; its exit is recorded below. */ });

  // JSON-RPC: Kiln's calls by ID, the program's notifications, and its requests.
  let nextId = 0;
  let exited = false;
  const pending = new Map<number, { resolve(result: unknown): void; reject(error: Error & { code?: number }): void }>();
  const write = (message: object) => { if (!child.stdin!.writableEnded && !child.stdin!.destroyed) child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); };
  const call = (method: string, params: object, timeoutMs?: number) => new Promise<unknown>((done, fail) => {
    if (exited) { fail(new Error("Antigravity CLI exited before answering.")); return; }
    const id = ++nextId;
    const timer = timeoutMs ? setTimeout(() => { pending.delete(id); fail(new Error(`Antigravity CLI didn't answer ${method} within ${timeoutMs / 1000} seconds.`)); }, timeoutMs) : undefined;
    timer?.unref();
    pending.set(id, { resolve: result => { clearTimeout(timer); done(result); }, reject: error => { clearTimeout(timer); fail(error); } });
    write({ id, method, params });
  });

  /** When each model response of this run arrived, for the sleep verdict. */
  const modelResponses: string[] = [];
  let conversationId = resume ? saved.conversationId : undefined;
  let prompted = false;
  let turn = new TurnText();
  /** The agent's text since the last line was saved, with the message it belongs to. */
  let unsaved: { messageId?: string; text: string } | undefined;
  let thoughtMessage: string | undefined;
  let unansweredRefusal: boolean;
  let repeatedRefusal = false;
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
    assistant([{ type: "text", text }], at);
  };
  /** A model response starts the activity and survives a sleep ("A model response"). */
  const responded = (at: string) => {
    if (!prompted) return;
    modelResponses.push(at);
    if (session.firstResponseAt === undefined) { session.firstResponseAt = at; save(); }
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
    const kind = one.sessionUpdate;
    if (kind === "agent_message_chunk") {
      const text = textOf(one.content);
      if (!text) return;
      responded(at);
      const messageId = typeof one.messageId === "string" ? one.messageId : undefined;
      if (unsaved && unsaved.messageId !== messageId) flushText(at);
      unsaved ??= { ...(messageId ? { messageId } : {}), text: "" };
      unsaved.text += text;
      turn.message(text);
    } else if (kind === "agent_thought_chunk" || kind === "plan") {
      responded(at);
      // One saved event for each thought, so the run's last output time follows the model without a line for every piece.
      const messageId = kind === "plan" ? `plan-${at}` : typeof one.messageId === "string" ? one.messageId : "thought";
      if (thoughtMessage !== messageId) { thoughtMessage = messageId; appendJsonLine(files.events, { at, event: { type: "assistant", session_id: session.sessionId, parent_tool_use_id: null, message: { content: [] }, antigravity: kind } }); }
    } else if (kind === "tool_call") {
      responded(at);
      flushText(at); turn.action(); thoughtMessage = undefined;
      const toolCall = one as ToolCall;
      if (toolCall.name === "run_command") announceCommand(toolCall, at);
      if (toolCall.name === "ask_question") openQuestions.set(String(toolCall.toolCallId ?? ""), toolCall.rawInput);
      const use = toolUse(toolCall);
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
      protocolFailure ??= "Antigravity CLI wrote a message Kiln can't read.";
      child.stdin!.end();
      return;
    }
    if (message.method === undefined) {
      const waiting = typeof message.id === "number" ? pending.get(message.id) : undefined;
      if (!waiting) return;
      pending.delete(message.id as number);
      if (message.error) waiting.reject(Object.assign(new Error(String(message.error.message ?? "Antigravity CLI refused the request.")), typeof message.error.code === "number" ? { code: message.error.code } : {}));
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
      observations = observations.then(() => readLine(line)).catch(error => { readFailure ??= error; child.stdin!.end(); });
    }
  });
  child.stderr!.on("data", (text: string) => { appendFileSync(files.stderr, text, { mode: 0o600 }); });
  void closed.then(async () => {
    await observations;
    exited = true;
    for (const [id, waiting] of pending) { pending.delete(id); waiting.reject(new Error("Antigravity CLI exited before answering.")); }
  });

  let stopRequested = false;
  o.onSpawned?.({
    pid,
    interrupt: () => {
      stopRequested = true;
      if (conversationId) write({ method: "session/cancel", params: { sessionId: conversationId } });
      child.stdin!.end();
    },
    endTree: signal => { stopRequested = true; void endProcessTree(pid, signal); },
    closed: closed.then(() => undefined),
  });

  const startTime = await processStartTime(pid, { timeoutMs: 5000 }).catch(() => undefined);
  if (startTime !== undefined) { run.processStartTime = startTime; save(); }
  let trackerFailure: Error | undefined;
  const tracker = new CodexOwnedProcesses(run, save, error => { trackerFailure ??= error; });
  const fail = (kind: NonNullable<AntigravityRunFacts["failure"]>["kind"], message: string) => { facts.failure ??= { kind, message }; };
  let turnResult: { text?: string; isError: boolean; subtype: string } | undefined;
  try {
    if (o.launchProblem) throw new Error(o.launchProblem);
    if (startTime !== undefined) await tracker.start();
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
        if (typeof opened?.sessionId !== "string" || !opened.sessionId) throw new Error("Antigravity CLI opened no conversation.");
        conversationId = opened.sessionId;
        saved.conversationId = conversationId;
      }
      delete saved.resumeError;
      // The conversation's ID is saved before any prompt.
      save();
      // The model, the effort and `auto` mode are set and read back before every first prompt: a
      // resumed conversation comes back on Antigravity's own defaults ("Running the pick").
      const confirmed: Record<string, string> = {};
      for (const [configId, value] of [["model", o.model], ...(o.effort ? [["thought_level", o.effort]] : []), ["mode", "auto"]] as [string, string][]) {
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
        if (read !== value) { fail("refused_setting", refusedSetting(configId, value, read === undefined ? "Antigravity CLI didn't report it back." : `Antigravity CLI reported ${read}.`)); break; }
        confirmed[configId] = read;
      }
      if (!facts.failure) {
        facts.confirmed = { model: confirmed.model!, ...(confirmed.thought_level ? { effort: confirmed.thought_level } : {}), mode: confirmed.mode! };
        session.permissionMode = facts.confirmed.mode;
        save();
        emit({ type: "system", subtype: "init", session_id: session.sessionId, model: facts.confirmed.model, permissionMode: facts.confirmed.mode, ...(facts.version ? { agy_version: facts.version } : {}) }, now());
        let text = prompt;
        let followUp = false;
        for (;;) {
          o.checkSpending?.();
          turn = new TurnText(); unsaved = undefined; unansweredRefusal = false;
          const answer = call("session/prompt", { sessionId: conversationId, prompt: [{ type: "text", text }] });
          // A follow-up counts once it is written.
          if (followUp) { facts.followUps++; save(); }
          if (!prompted) {
            // A conversation began: the prompt is written, after its model, effort and mode were confirmed.
            prompted = true;
            facts.promptedAt = now();
            if (o.billing) run.billing = structuredClone(o.billing);
            if (run.control) run.control.submitted = true;
            save();
            o.onSubmitted?.();
          }
          let reply: { stopReason?: unknown } | undefined;
          try { reply = await answer as { stopReason?: unknown } | undefined; }
          catch (error) {
            await observations;
            const at = now();
            flushText(at);
            if (stopRequested || o.stopping?.()) break;
            facts.turnError = (error as Error).message;
            turnResult = { subtype: "error_during_execution", isError: true, text: (error as Error).message };
            break;
          }
          await observations;
          const at = now();
          flushText(at);
          const reason = typeof reply?.stopReason === "string" ? reply.stopReason : "end_turn";
          if (reason === "cancelled" || stopRequested || o.stopping?.()) break;
          const result = turn.result;
          if (reason !== "end_turn") { facts.turnError = `Antigravity CLI ended the turn: ${reason}.`; turnResult = { subtype: "error_during_execution", isError: true, text: result ?? facts.turnError }; break; }
          if (openQuestions.size > 0) {
            // The turn ended on a question nobody is here to answer: it is the session's result, and no follow-up is sent.
            facts.question = true;
            turnResult = { subtype: "success", isError: false, text: result ?? questionText([...openQuestions.values()].at(-1)) };
            break;
          }
          if (unansweredRefusal && !repeatedRefusal && facts.followUps < FOLLOW_UP_LIMIT) {
            emit({ type: "result", subtype: "success", is_error: false, session_id: session.sessionId, stop_reason: reason, ...(result === undefined ? {} : { result }) }, at);
            followUp = true;
            text = antigravityRefusedPrompt(o.followUpClosing);
            continue;
          }
          turnResult = { subtype: "success", isError: false, ...(result === undefined ? {} : { text: result }) };
          break;
        }
      }
    }
  } catch (error) {
    await observations.catch(() => undefined);
    if (!(stopRequested || o.stopping?.())) fail("protocol", protocolFailure ?? (error as Error).message);
  }
  if (protocolFailure && !(stopRequested || o.stopping?.())) { turnResult = undefined; fail("protocol", protocolFailure); }

  // The turn that answers the last prompt has ended: closing the program's input ends it.
  child.stdin!.end();
  let kill: NodeJS.Timeout | undefined;
  const grace = setTimeout(() => { void endProcessTree(pid, "SIGTERM"); kill = setTimeout(() => { void endProcessTree(pid, "SIGKILL"); }, 5000); }, EXIT_GRACE_MS);
  const [code, signal] = await closed;
  clearTimeout(grace); clearTimeout(kill);
  await observations.catch(() => undefined);
  if (stdout.trim()) readLine(stdout);
  await tracker.close();
  // Everything the program started is stopped when the attempt ends, so a daemon never outlives it ("What the session leaves running").
  let cleanupFailure: string | undefined;
  try { await stopCodexOwnedProcesses(run); } catch (error) { cleanupFailure = facts.cleanupFailure = (error as Error).message; }
  if (readFailure && !facts.failure && !(stopRequested || o.stopping?.())) { turnResult = undefined; fail("protocol", (readFailure as Error).message); }

  await o.beforeEnd?.();
  const endedAt = now();
  const runIndex = session.runs.indexOf(run);
  if (run.interruptedBy === undefined && !o.stopping?.()) {
    const interruption = sleepInterruption(session.sleeps, runIndex, modelResponses);
    if (interruption) { run.interruptedBy = "sleep"; run.interruptedAt = interruption.at; }
  }
  const failure = facts.failure?.message ?? (trackerFailure && !turnResult ? trackerFailure.message : undefined);
  if (failure !== undefined) run.result = { subtype: "antigravity_stop", isError: true, text: failure };
  // A model, effort or mode a new conversation didn't take is handled as a refused model is: the next fallback position is tried ("Running the pick").
  if (facts.failure?.kind === "refused_setting" && !resume) run.preWorkRefusal = { kind: "selection", reason: facts.failure.message };
  else if (turnResult) run.result = turnResult;
  if (run.result) emit({ type: "result", subtype: run.result.subtype, is_error: run.result.isError, session_id: session.sessionId, ...(run.result.text === undefined ? {} : { result: run.result.text }) }, endedAt);
  const extra = [...(failure !== undefined ? [reader.kilnLine("stderr", failure, endedAt)] : []), ...(cleanupFailure ? [reader.kilnLine("stderr", cleanupFailure, endedAt)] : [])];
  run.endedAt = endedAt;
  if (code !== null) run.exitCode = failure !== undefined && code === 0 ? 1 : code;
  if (signal !== null) run.signal = signal;
  save();
  saveLines([...extra, reader.exitLine(code, signal, endedAt)]);
  return run;
}

const SETTING_NAMES: Record<string, string> = { model: "model", thought_level: "effort", mode: "mode" };
/** Why a setting Kiln asked for isn't in force, as the stop shows it. */
function refusedSetting(configId: string, value: string, detail: string): string {
  return `Antigravity CLI didn't take the ${SETTING_NAMES[configId] ?? configId} ${value}. ${detail}`;
}
