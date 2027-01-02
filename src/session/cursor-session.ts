// Cursor CLI 2.x (Grok Build) in a Kiln-owned terminal (technical design, "Phase 10 session
// driver on Cursor CLI 2.x"). Kiln names the conversation, a fresh session confirms the parent
// configuration from the session store before its prompt, and the attempt plugin's hooks admit
// each prompt and tool. A turn's end is its Stop hook; the saved conversation confirms each input.
import { cursorHistory, cursorHistoryDigest, cursorInstruction, recordedCursorTurn, cursorQuotaRefusal, cursorTranscriptPath, cursorTurn } from "./cursor-transcript.js";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { findExecutable, runHelper } from "../platform/helper-process.js";
import { readJson } from "../state/state-files.js";
import { writeSessionRecord, type CursorRunFacts, type LiveRunFacts, type SessionRecord, type SessionRun } from "../state/records.js";
import { observeGate, readGate, recordStop, unsettled, withGate } from "../live/gate.js";
import { operationLabel } from "../live/operation-label.js";
import { sleepInterruption } from "./run-verdict.js";
import { toolLineText } from "./session-output.js";
import { questionBlock, toolQuestion } from "./session-question.js";
import { namedAction, type LineAction } from "./agent-activity.js";
import { OwnershipError } from "../live/ownership.js";
import { sessionFiles, type SessionControl } from "./claude-session.js";
import { CodexOwnedProcesses, stopCodexOwnedProcesses } from "./codex-owned-processes.js";
import { endOwnedLaunch, LAUNCH_CONTROLS, LAUNCH_STOPPED_FIRST, launchedIdentity, launchErrorText, LaunchFailed, LaunchRefused, untilGone, type LaunchControls, type LaunchSeries } from "./launch-end.js";
import { askedCursorModel, checkAskedCursorModel, cursorHome, cursorParent, CURSOR_PARENT_UNQUALIFIED, type CursorHook } from "./cursor-admission.js";
import type { BillingSummary } from "../billing/inspection.js";
import { takeCursorCliLock } from "../billing/cursor-cli-lock.js";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** The events the attempt plugin subscribes to, as matcher groups. Only the first two can stop what they guard. */
const hooks = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionDenied", "Notification", "SubagentStart", "SubagentStop", "Stop", "StopFailure", "StopCancelled"];
const quote = (word: string) => "'" + word.replaceAll("'", "'\\''") + "'";
const clean = (s: string) => stripVTControlCharacters(s).replace(/\p{Cc}/gu, c => c === "\n" || c === "\t" ? c : "").trim();
/** What a refused tool tells the model. Neither carries any instruction text. */
const notice = (name: string) => readFileSync(new URL("../../prompts/" + name, import.meta.url), "utf8").trim();
const HELD_NOTICE = notice("takeover-checkpoint.txt");
const STEER_NOTICE = notice("cursor-newer-instruction.txt");
/** A queued instruction is submitted by Cursor once the turn before it ends; this long it may trail the end. */
const QUEUED_INPUT_GRACE_MS = 20_000;
/** How long Kiln waits for Cursor CLI to open the conversation. A cold start can load the person's MCP servers first. */
const SESSION_OPEN_MS = 90_000;
/** How long a screen still showing the requested model string, which the CLI could not resolve, is given to open the conversation. */
const UNRESOLVED_MODEL_MS = 30_000;
/** How long after its editor shows a fresh launch waits for the CLI to record the model it started. */
const MODEL_RECORD_MS = 10_000;
/** After a Pause now refusal, how long the model has to end its turn before the terminal is closed. */
const HELD_TURN_GRACE_MS = 45_000;
/** What a hook is refused with once the attempt is ending. */
const ADMISSION_CLOSED = "Grok Build admission closed.";
/** What Cursor CLI prints when it refuses a launch over the model or the account, rather than failing. */
const REFUSED_AT_START = /access denied|not (?:available|authorized)|permission denied|authentication (?:required|failed)|cannot use this model|model .*(?:unavailable|denied|unknown)/i;
/** Cursor's shell tool, its delegate tool and its question tools, as the hooks name them. */
const SHELL = new Set(["run_terminal_command", "Shell"]);
const DELEGATE = new Set(["spawn_subagent", "Task"]);
const QUESTION = /^(?:ask_user_question|AskQuestion|AskUserQuestion)$/;

/** A tool as the person reads it: Cursor's shell and delegate tools by the names Kiln shows for every agent. */
const shown = (tool: string) => SHELL.has(tool) ? "Shell" : DELEGATE.has(tool) ? "Task" : tool;
const deny = (reason: string) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });

/**
 * What the prompt editor holds: the rows inside its box, the last one on the screen, without the
 * box's sides and the `❯` prompt. An empty editor, or none, reads as "".
 *
 *   cursorEditorText("  ╭────╮\n  │ ❯ hello │\n  ╰─ Composer 2.5 · auto-review ─╯")  // "hello"
 */
export function cursorEditorText(screen: string): string {
  const lines = stripVTControlCharacters(screen).split("\n");
  // The rows between the box's edges. A long text can push its top edge off the screen, and then
  // every row above the bottom edge is the editor's.
  const bottom = lines.findLastIndex(line => /^\s*╰─.*╯\s*$/u.test(line));
  if (bottom < 0) return "";
  const top = lines.findLastIndex((line, index) => index < bottom && /^\s*╭─{10,}╮\s*$/u.test(line));
  return lines.slice(top + 1, bottom).map(line => line.replace(/^\s*│\s?/u, "").replace(/\s*│\s*$/u, "").replace(/^❯\s?/u, "").trimEnd()).join("\n").trim();
}

/** Whether the screen shows Cursor's prompt editor at all. */
const editorShown = (screen: string) => /^\s*╰─.*╯\s*$/mu.test(stripVTControlCharacters(screen)) && /^\s*│ ❯/mu.test(stripVTControlCharacters(screen));

/**
 * Pastes the loaded buffer into Cursor's editor and submits it. The key waits until the paste
 * shows in the editor, and is pressed once more only while the editor still holds text: the text
 * exists once and nothing has been submitted. `submitted` once the editor is empty again after
 * holding the text; `unpasted` when nothing reached the editor.
 */
async function submitPaste(terminal: (args: string[]) => Promise<{ exitCode: number | null; stdout: string }>, expired: () => boolean): Promise<"submitted" | "unsubmitted" | "unpasted"> {
  if ((await terminal(["paste-buffer", "-d", "-p"])).exitCode !== 0) return "unpasted";
  // The editor's text; undefined while no editor's bottom edge shows, as on a screen still being drawn; null when the terminal can't be read.
  const editor = async () => {
    const shown = await terminal(["capture-pane", "-p", "-J"]);
    if (shown.exitCode !== 0) return null;
    return /^\s*╰─.*╯\s*$/mu.test(stripVTControlCharacters(shown.stdout)) ? cursorEditorText(shown.stdout) : undefined;
  };
  let held = false;
  for (const end = Date.now() + 1500; !held && Date.now() < end && !expired();) {
    await delay(100);
    const text = await editor();
    if (text === null) return "unsubmitted";
    held = !!text;
  }
  if (!held) return expired() ? "unsubmitted" : "unpasted";
  for (let press = 0; press < 2 && !expired(); press++) {
    await delay(200);
    if (expired() || (await terminal(["send-keys", "Enter"])).exitCode !== 0) return "unsubmitted";
    for (const end = Date.now() + 1500; Date.now() < end && !expired();) {
      await delay(150);
      const text = await editor();
      if (text === null) return "unsubmitted";
      if (text === "") return "submitted";
    }
  }
  return "unsubmitted";
}

/**
 * Cursor asking a person to approve an operation: its permission prompt, such as
 * "›  Allow Delete /repo/scratch.txt?" over "(●) Yes" and "(○) No, reject".
 */
const CONFIRMATION = /›\s+Allow [^\n]*\?\s*$/m;
/**
 * How long a permission prompt may stay on the screen before the attempt stops for a person. In
 * always-approve mode Cursor can draw a prompt, and report it, then answer it itself a moment later;
 * the command it approved can run for minutes with no event, so a report alone never stops it.
 */
const PERMISSION_SHOW_MS = 5000;

/** The normal prompt editor with nothing typed, queued or asked: the only focus Kiln writes an instruction into. */
export function cursorEditorReady(screen: string): boolean {
  const text = stripVTControlCharacters(screen);
  return editorShown(screen) && cursorEditorText(screen) === "" && !/^\s*▾ Queued \d+/mu.test(text) && !CONFIRMATION.test(text);
}

/**
 * Hand-back's terminal check (CONTROL-002): a process of this user that has this conversation
 * open. A terminal opened another way can escape it.
 */
export async function requireNoCursorTerminal(chatId: string, cwd: string): Promise<void> {
  // The full command line: macOS shortens `comm` to sixteen characters of the executable's path.
  const inventory = await runHelper("/bin/ps", ["-ww", "-axo", "uid=,command="], { cwd, timeoutMs: 5000 });
  if (inventory.exitCode !== 0 || inventory.failure) throw new OwnershipError("ownership_unknown", "Cannot check whether another terminal owns this Grok Build conversation.");
  if (inventory.stdout.split("\n").some(line => {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line);
    return match && Number(match[1]) === process.getuid?.() && cursorOwns(match[2]!, chatId);
  })) throw new OwnershipError("terminal_in_use", "Exit Grok Build, then press Resume. Another terminal has this conversation open.");
}

/**
 * Whether a command line is the Cursor CLI with this conversation open: resumed with `--resume`,
 * or started on it with `-s`. A terminal multiplexer that started it carries the same words and is
 * not the CLI, and the CLI's agent-host services name no conversation.
 *
 *   cursorOwns("/home/person/.local/bin/agent --resume 3f8a…", "3f8a…")   // true
 *   cursorOwns("agent --trust -s 3f8a… --model composer-2.5", "3f8a…")   // true
 *   cursorOwns("tmux new-session agent --resume 3f8a…", "3f8a…")          // false
 *   cursorOwns("/home/person/.local/bin/agent host-server", "3f8a…")      // false
 */
export function cursorOwns(command: string, chatId: string): boolean {
  const cli = /^(?:\S*\/)?(?:agent|cursor-agent|grok)(?:\s|$)/.test(command) || /^(?:\S*\/)?node\s.*(?:^|[\s/])(?:cursor-agent|agent|grok)(?:[\s/]|$)/.test(command);
  return cli && new RegExp("(?:^|\\s)(?:--resume|-r|-s|--session-id)(?:=|\\s+)" + chatId + "(?:\\s|$)").test(command);
}

/**
 * What Cursor's question tool asked, for the person, with the question alone in `asked`. 2.x sends
 * a list of questions.
 *
 *   new CursorQuestion({ questions: [{ question: "Which database?" }] }).message
 *   // "Cursor needs an answer. Which database? Resume the saved conversation with your answer."
 */
class CursorQuestion extends Error {
  readonly asked: string;
  constructor(input?: Record<string, unknown>) {
    const asked = questionAsked(input);
    super("Grok Build needs an answer. " + (asked ? asked + " " : "") + "Resume the saved conversation with your answer.");
    this.asked = asked;
  }
}
function questionAsked(input?: Record<string, unknown>): string {
  const content = input?.questions ?? input?.question ?? input?.prompt;
  const text = (item: unknown): string => typeof item === "string" ? item : item && typeof item === "object" && typeof (item as { question?: unknown }).question === "string" ? (item as { question: string }).question : JSON.stringify(item);
  const detail = Array.isArray(content) ? content.map(text).join(" ") : content ? text(content) : "";
  return clean(detail).slice(0, 8000);
}

/** The last row of a saved delegate conversation, which ends with `turn_ended` once the delegate's turn is over. */
function lastRow(path: string) {
  const last = readFileSync(path, "utf8").trimEnd().split("\n").at(-1);
  return last ? JSON.parse(last) : undefined;
}

/**
 * The folders a fresh Cursor CLI 2.x launch may add beside its working directory. The CLI refuses a
 * folder that contains, or sits inside, the working directory or another of the session's folders
 * (2.0.13, measured 2026-12-08), so each such folder is left out: the session still reads it, as it
 * reads any file, and writes only where its working directory and the folders kept allow.
 *
 *   cursorAddedFolders("/w/.worktrees/p/app", ["/w/.worktrees/p", "/elsewhere/lib"]) // ["/elsewhere/lib"]
 */
export function cursorAddedFolders(cwd: string, roots: string[]): string[] {
  const real = (path: string) => { try { return realpathSync(path); } catch { return resolve(path); } };
  const overlaps = (a: string, b: string) => a === b || a.startsWith(b + sep) || b.startsWith(a + sep);
  const kept: { path: string; real: string }[] = [];
  for (const path of roots) {
    const r = real(path);
    if (!overlaps(r, real(cwd)) && !kept.some(k => overlaps(r, k.real))) kept.push({ path, real: r });
  }
  return kept.map(k => k.path);
}

/**
 * Empties the hooks of a conversation's attempt plugin, which Cursor CLI 2.x keeps bound to the
 * conversation: a person who resumes it in their own terminal then runs no guard of Kiln's. The
 * adapter does this as an attempt ends; a later Kiln does it for an attempt whose controller died.
 */
export function disarmCursorPlugin(stateDirectory: string, record: SessionRecord): void {
  const hooks = join(sessionFiles(stateDirectory, record).directory, "cursor-plugin/hooks/hooks.json");
  if (existsSync(hooks)) writeFileSync(hooks, JSON.stringify({ hooks: {} }));
}

/** Delegates an earlier attempt of this session recorded as cut off when its processes were stopped. */
function interruptedDelegates(record: SessionRecord): Set<string> {
  return new Set(record.runs.flatMap(run => run.cursor?.interruptedDelegates ?? []));
}

/**
 * Whether every operation and delegate this attempt started is accounted for. Callers settle only
 * after stopping every process the attempt owns, so a delegate whose saved conversation has no end
 * row, when the attempt was cut short, was cut off rather than left running, and is recorded.
 */
export function cursorSettlement(record: SessionRecord, facts: CursorRunFacts, stateDirectory: string, home = cursorHome(process.env), cutOff = false): string | undefined {
  const directory = sessionFiles(stateDirectory, record).directory;
  const chats = new Set([record.cursor?.chatId, ...(facts.delegateChats ?? [])]);
  for (const [id, tool] of Object.entries(facts.outstanding)) {
    const name = createHash("sha256").update(id).digest("hex");
    const receipt = readJson<{ chat: string; id: string; tool: string }>(join(directory, facts.attemptId, "completed-tools", name + ".json"));
    if (receipt && chats.has(receipt.chat) && receipt.id === id && receipt.tool === tool) delete facts.outstanding[id];
  }
  if (Object.keys(facts.outstanding).length) return "Grok Build still has unaccounted tool or delegate operations. Inspect the retained conversation.";
  const cursor = record.cursor;
  let path: string | undefined;
  try { path = cursor?.transcript ?? (cursor?.chatId ? cursorTranscriptPath(home, cursor.chatId) : undefined); } catch { return "Grok Build's saved conversation cannot be found. Inspect the retained conversation."; }
  if (facts.delegateChats?.length && !path) return "Grok Build's delegated work has no transcript.";
  try {
    if (facts.inputAttemptedAt) {
      const control = record.runs.find(run => run.cursor?.attemptId === facts.attemptId)?.control;
      const turn = path && recordedCursorTurn(path, facts, control);
      if (!turn || turn.subsequentTurn) return "Cannot account for the last input in the saved Grok Build conversation. Inspect its transcript before continuing.";
      cursor!.transcript = path!;
    }
    if (!path) return;
    const children = join(dirname(path), "subagents");
    const saved = existsSync(children) ? readdirSync(children).filter(f => f.endsWith(".jsonl")) : [];
    if (facts.delegateChats?.some(chat => !saved.includes(chat + ".jsonl"))) return "A Grok Build delegate's conversation was not saved with this chat. Inspect the retained conversation.";
    const earlier = interruptedDelegates(record);
    // A delegate is finished by its saved end row or by the end Cursor reported for it.
    const unended = saved.filter(f => !facts.previousDelegates?.includes(f) && !earlier.has(f) && !facts.delegateEnds?.includes(f.slice(0, -".jsonl".length)) && lastRow(join(children, f))?.type !== "turn_ended");
    if (unended.length && !cutOff) return "Grok Build's delegate transcripts have not all reached a terminal state.";
    if (unended.length) facts.interruptedDelegates = unended;
  } catch { return "Grok Build's delegate transcripts cannot be read. Inspect the retained conversation."; }
}

/**
 * Closes an ended attempt's gate once its terminal is gone: input is sealed, which is the stop of
 * a Pause now nothing acted on earlier, and work the settlement accounted for leaves no operation
 * open. The adapter does this as it ends; a later Kiln does it for an attempt whose controller died.
 */
export async function closeCursorGate(run: SessionRun): Promise<void> {
  if (!run.live) return;
  await withGate(run.live.gateDirectory, state => {
    state.sealed = true;
    for (const input of Object.values(state.inputs ?? {})) input.terminal = true;
    recordStop(state, "seal", new Date().toISOString());
    if (run.cursor?.settled) for (const operation of Object.values(state.operations)) operation.settled = true;
  });
}

/**
 * The receipt evidence an ended attempt's saved conversation holds for its instructions, as the
 * events the engine reads. A restart reconciles receipts from this and never resends: an
 * instruction counts only with its own intact row and an answer after it.
 */
export function cursorInputEvidence(session: SessionRecord, run: SessionRun, home = cursorHome(process.env)): { event: Record<string, unknown>; at: string }[] {
  const facts = run.cursor; const chat = session.cursor?.chatId;
  const inputs = (facts?.inputs ?? []).filter(input => input.outcome !== "not_sent");
  if (!facts || !chat || !inputs.length) return [];
  let found: { seen: boolean; answered: boolean }[] | undefined;
  try {
    const path = session.cursor?.transcript ?? cursorTranscriptPath(home, chat);
    found = path ? recordedCursorTurn(path, facts, run.control)?.inputs : undefined;
  } catch { found = undefined; }
  return inputs.flatMap((input, index) => {
    if (!found?.[index]?.answered) return [];
    const at = input.answeredAt ?? run.endedAt ?? new Date().toISOString();
    return [
      { event: { type: "assistant", session_id: chat, user_message_uuid: input.id, ...(input.generation ? { uuid: input.generation } : {}) }, at },
      { event: { type: "result", session_id: chat, user_message_uuids: [input.id] }, at: input.endedAt ?? run.endedAt ?? at },
    ];
  });
}

interface Options {
  executable: string; stateDirectory: string; cwd: string; additionalRoots: string[]; env: NodeJS.ProcessEnv;
  session: SessionRecord; cause: SessionRun["cause"]; prompt: string; note?: string; control: NonNullable<SessionRun["control"]>;
  billing: BillingSummary;
  series?: LaunchSeries;
  launchControls?: LaunchControls;
  /**
   * Live control for a phase or audit attempt. `create` makes the attempt's gate once the
   * provider conversation is open; `onEvent` receives each instruction's receipt evidence in the
   * form the engine reads for Claude Code (`user_message_uuid` on `assistant`, `user_message_uuids`
   * on `result`).
   */
  live?: { create(chatId: string): LiveRunFacts; onEvent(event: Record<string, unknown>, at: string): void; onExit(): void };
  checkSpending(): void;
  onSubmitted(): void;
  onSpawned(control: SessionControl): void;
  /** `action`: what the line starts, or the action whose end or subagent it reports. */
  output(source: "cursor" | "tool" | "out" | "subagent" | "stderr", text: string, action?: LineAction): void;
  changed(): void;
  stopping(): boolean;
  /** Runs once the attempt's processes have stopped, before its end is judged: the engine's last sleep reading. */
  beforeEnd?(): Promise<void>;
}

async function hookBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 4 * 1024 * 1024) throw new Error("Grok Build hook exceeded the supported size.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as CursorHook;
}

/** How a turn ended, from its Stop hook: `Stop` is a completion, `StopFailure` an API error, `StopCancelled` an interrupt. */
interface TurnEnd { status: "success" | "error" | "cancelled"; detail?: string; message?: string }

export async function runCursorSession(o: Options): Promise<void> {
  const { session } = o;
  const cursor = session.cursor;
  const parent = cursorParent(cursor?.launchSpec);
  const tmux = findExecutable("tmux", o.env);
  if (!parent || !cursor || !tmux) throw new LaunchRefused(parent ? "session" : "selection", parent ? "Install tmux to run Grok Build sessions." : CURSOR_PARENT_UNQUALIFIED);
  const resume = o.cause !== "launch";
  if (resume && (!cursor.chatId || !uuid.test(cursor.chatId))) throw new LaunchRefused("reopen", "The saved Grok Build chat ID is unavailable.");
  // A launch refused before its attempt was set up left a run with no Cursor facts, and nothing to settle.
  if (resume && session.runs.findLast(run => run.cursor)?.cursor?.settled !== true) throw new LaunchRefused("reopen", "The previous Grok Build attempt has not settled.");
  const controls = o.launchControls ?? LAUNCH_CONTROLS;
  const home = cursorHome(o.env);
  const dir = sessionFiles(o.stateDirectory, session).directory;
  const facts: CursorRunFacts = { attemptId: o.control.attemptId, processOwner: randomUUID(), priorMessages: 0, priorDigest: cursorHistoryDigest([]), outstanding: {}, delegates: 0 };
  const run: SessionRun = { cause: o.cause, startedAt: new Date().toISOString(), cursor: facts, control: o.control, ...o.series, handoff: "preparing", ...(o.note ? { note: o.note } : {}) };
  /** What Cursor's question tool asked, which is what ended the run. */
  let asked: Record<string, unknown> | undefined;
  const save = () => { writeSessionRecord(o.stateDirectory, session); o.changed(); };
  const now = () => new Date().toISOString();
  // Kiln names a fresh conversation, so its ID is saved before any process can open it.
  if (!resume) cursor.chatId = randomUUID();
  const chat = cursor.chatId!;
  session.runs.push(run);
  save();
  const name = "kiln-cursor-" + facts.attemptId;
  // The person's Claude Code and Cursor hook files are not loaded: a blocking Stop gate of theirs would end Kiln's turn at its first fire.
  const environment = { ...o.env, KILN_CODEX_PROCESS_OWNER: facts.processOwner, GROK_CLAUDE_HOOKS_ENABLED: "false", GROK_CURSOR_HOOKS_ENABLED: "false" };
  let prior: string[] = [];
  const submitted = () => {
    if (run.control!.submitted) return;
    run.control!.submitted = true; run.handoff = "confirmed";
    run.billing = structuredClone(o.billing);
    save();
    o.onSubmitted();
  };
  let temporary = "";
  try {
    temporary = mkdtempSync("/tmp/kiln-cr-");
    // Keep a startup refusal readable even when the CLI immediately exits.
    writeFileSync(join(temporary, "tmux.conf"), "set-window-option -g remain-on-exit on\n");
  } catch (error) {
    // Nothing has started, so nothing is left to settle.
    if (temporary) rmSync(temporary, { recursive: true, force: true });
    facts.failure = (error as Error).message; facts.settled = true;
    run.handoff = "not_started"; run.launchError = launchErrorText(error, o.env);
    run.endedAt = now(); run.exitCode = 1;
    o.output("stderr", facts.failure); save();
    return;
  }
  const terminalConfig = join(temporary, "tmux.conf");
  const terminal = (args: string[]) => runHelper(tmux, ["-L", name, "-f", terminalConfig, ...args], { cwd: o.cwd, env: environment, timeoutMs: 5000 });
  const cmd = async (args: string[]) => {
    const res = await terminal(args);
    if (res.exitCode !== 0) throw new Error("Grok Build terminal: " + (res.failure ?? clean(res.stderr)).slice(0, 500));
    return res.stdout.trimEnd();
  };
  // Short, private directory for the Unix socket (macOS has a 104-byte limit).
  const sock = join(temporary, "hook.sock");
  const roots = [o.cwd, ...o.additionalRoots];
  const added = cursorAddedFolders(o.cwd, o.additionalRoots);
  /** Admitted file deletions, by call, with the file each names. */
  const deletions = new Map<string, string>();
  const answered = new Set<string>();
  const answeredAt = new Map<string, number>();
  /**
   * Cursor asks a person before its file delete tool removes a file. Claude Code and Codex delete
   * inside their workspace without asking, so Kiln answers yes when the prompt names an admitted
   * deletion of a file inside an assigned worktree, with Yes selected. Any other prompt is left for a person.
   */
  const confirmDelete = async (screen: string): Promise<boolean> => {
    // The prompt names the file; a second prompt on screen, or a name cut short, leaves it to a person.
    const blocks = [...screen.matchAll(/›\s+Allow Delete (\S[^\n]*?)\?\s*$/gm)];
    if (blocks.length !== 1 || (screen.match(/›\s+Allow /g) ?? []).length !== 1 || !/\(●\) Yes\s*$/m.test(screen)) return false;
    const named = blocks[0]![1]!.trim();
    // A menu still drawn just after Kiln answered it is the answered one, until Cursor reports the result.
    const pending = [...deletions].find(([id, file]) => answered.has(id) && resolve(o.cwd, named) === file);
    if (pending && Date.now() - (answeredAt.get(pending[0]) ?? 0) < 10_000) return true;
    const waiting = [...deletions].filter(([id]) => !answered.has(id));
    const inside = (file: string) => {
      // The deleted file's folder, resolved through links from its nearest existing ancestor.
      let folder = dirname(file); const rest: string[] = [];
      while (!existsSync(folder) && dirname(folder) !== folder) { rest.unshift(basename(folder)); folder = dirname(folder); }
      const parentFolder = join(realpathSync(folder), ...rest);
      return roots.some(root => { const base = realpathSync(root); return parentFolder === base || parentFolder.startsWith(base + sep); });
    };
    const match = waiting.find(([, file]) => !/\.\.\.|…/.test(named) && resolve(o.cwd, named) === file);
    if (!match || !isAbsolute(match[1]) || !inside(match[1])) return false;
    answered.add(match[0]); answeredAt.set(match[0], Date.now());
    await terminal(["send-keys", "Enter"]);
    o.output("tool", "Delete confirmed inside the assigned worktree");
    return true;
  };
  /** When the model last answered: a tool it asked for, text it saved, or a turn it completed. A tool's own row is saved only when the tool finishes, so it doesn't count. */
  let modelActivityAt: string | undefined;
  let ready = false, armed = false, interrupted = false, ending = false, sent = resume;
  /** Lets usage reads go on once the terminal has opened its conversation, or failed to. */
  let started: () => void = () => {};
  /** Whether Cursor reported opening any conversation; with none, nothing was submitted to a model. */
  let opened = false;
  /** When the screen began showing a permission prompt, while it still shows one. */
  let promptShownAt: number | undefined;
  /** Whether the session store has confirmed the saved configuration; a fresh launch needs it before its prompt. */
  let modelConfirmed = false;
  let confirmBy: number | undefined;
  // Live instructions (technical design, "Delivering a literal instruction"). One is in the
  // provider at a time: the next is accepted once the last shows as received.
  let writing = false, inputClosed = false;
  const wires = new Map<string, string>();
  const refused = new Set<string>();
  /** Each open action of a delegate, with the parent's action that started that delegate. */
  const delegateActions = new Map<string, string>();
  /** How each generation's turn ended, from its Stop hook. */
  const ends = new Map<string, TurnEnd>();
  /** Every instruction that may have reached the terminal, in the order Kiln accepted them. */
  const attempted = () => (facts.inputs ?? []).filter(input => input.outcome !== "not_sent");
  /** Written instructions Cursor has not yet submitted: each is waiting in its follow-up queue. */
  const unsubmitted = () => attempted().filter(input => !input.generation);
  /**
   * A generation is superseded once an instruction after its own has been accepted: its later
   * tools are refused, and the one it runs finishes. The launch prompt's generation answers no
   * instruction, so any accepted instruction supersedes it.
   */
  const superseded = (generation: string) => attempted().length > attempted().findIndex(input => input.generation === generation) + 1;
  /** Cursor is still taking in an instruction until its receipt reads received: its row is saved and its generation has answered or ended. */
  const taking = () => attempted().some(input => !input.answeredAt);
  const openGate = () => { if (o.live && !run.live) run.live = o.live.create(chat); };
  /** What Cursor last said in this run, for a run Kiln ends in its own words. */
  let agentText: string | undefined;
  const fail = (error: Error) => {
    // Only the first problem says why a launch failed; a refusal after it is of a launch already failing.
    if (facts.failure === undefined && error instanceof LaunchRefused && !run.control!.submitted) run.launchRefusal = { kind: error.kind, message: launchErrorText(error, o.env) };
    // The agent's own last message is the question it ended on.
    if (facts.failure === undefined && error instanceof CursorQuestion && error.asked) agentText = error.asked;
    facts.failure ??= error.message; save();
  };
  /**
   * Confirms the parent configuration from the session store, returning whether it is confirmed. A fresh launch requires
   * it before its prompt, and the CLI can record it a moment after its editor shows; a resume confirms none, since the CLI records none.
   */
  const confirmModel = (required: boolean): boolean => {
    const asked = askedCursorModel(home, chat);
    if (!asked) { if (required) throw new LaunchFailed("Grok Build did not confirm the saved model before its prompt. Press Refresh in the Accounts card and review the selection."); return false; }
    checkAskedCursorModel(parent.selected, asked);
    modelConfirmed = true; facts.confirmedModel = asked.text;
    return true;
  };
  const admit = (generation: string) => {
    facts.generation = generation;
    (facts.generations ??= []).push(generation);
  };
  /** Delegates this chat started, each with the parent generation that started it. */
  const delegates = new Map<string, string>();
  /**
   * The generation whose turn ended with background work still running. Cursor wakes the
   * conversation for a turn of its own when that work finishes, which submits no prompt; the
   * generation's turn ends with it.
   */
  let awaiting: string | undefined;
  const processEvent = async (event: CursorHook): Promise<Record<string, unknown>> => {
    const name = event.hook_event_name;
    // A delegate's events arrive under its own session, which SubagentStart named.
    const delegate = event.session_id !== chat && delegates.has(event.session_id);
    const known = event.session_id === chat || delegate;
    // A stop the session reports as it closes, and a delegate's end, need no open admission.
    if (name === "Stop" && event.reason !== "end_turn") return {};
    if (delegate && /^(?:SubagentStop|StopFailure|StopCancelled)$/.test(name)) {
      if (!(facts.delegateEnds ??= []).includes(event.session_id)) { facts.delegateEnds.push(event.session_id); save(); }
      return {};
    }
    if (ending || interrupted || o.stopping()) throw new Error(ADMISSION_CLOSED);
    if (!known) throw new Error("Grok Build event did not match its saved conversation.");
    if (name === "SessionStart") {
      opened = true; started();
      if (delegate || ready || event.source !== (resume ? "load" : "new")) throw new Error("Grok Build opened a different or duplicate conversation.");
      // The CLI reports the folder it works in; every other assigned root is given in its arguments.
      if (event.workspaceRoot && realpathSync(event.workspaceRoot) !== realpathSync(o.cwd)) throw new Error("Grok Build reported a different workspace. Inspect the assigned worktrees.");
      // The CLI records the model only when it starts a conversation: a resume finds the first launch's record.
      if (!resume) confirmModel(false);
      ready = true; openGate(); save(); return {};
    }
    if (!ready) throw new Error("Grok Build event arrived before its conversation opened.");
    if (name === "Notification") {
      // The screen shows the prompt; the terminal loop answers a deletion it may answer, or stops for a person.
      return {};
    }
    if (name === "PermissionDenied") throw new Error("Grok Build's permission settings refused " + clean(event.tool_name ?? "an operation") + ". Inspect and resume the saved conversation.");
    if (name === "UserPromptSubmit") {
      // A delegate's own prompt is Cursor's, sent by the parent's delegate tool.
      if (delegate) return {};
      // The launch prompt first; after it, each submission must be a written instruction, whole.
      const instruction = facts.generation ? attempted().find(input => !input.generation && wires.get(input.id) === event.prompt) : undefined;
      if (!event.promptId || facts.generations?.includes(event.promptId) || (facts.generation ? !instruction : !armed || event.prompt !== o.prompt)) {
        throw new Error("Grok Build changed the submitted prompt or attempted a second submission.");
      }
      // The launch prompt's billing is checked here; Kiln checks it before writing each instruction.
      if (!instruction) o.checkSpending();
      admit(event.promptId);
      if (instruction) instruction.generation = event.promptId; else submitted();
      save(); return {};
    }
    if (name === "SubagentStart") {
      if (delegate || !event.subagentId || !facts.generation || ends.has(facts.generation)) throw new Error("Grok Build started a delegate outside the admitted generation.");
      delegates.set(event.subagentId, event.promptId ?? facts.generation);
      if (!(facts.delegateChats ??= []).includes(event.subagentId)) facts.delegateChats.push(event.subagentId);
      save(); return {};
    }
    if (name === "Stop" || name === "StopFailure" || name === "StopCancelled") {
      let generation = event.promptId ?? facts.generation;
      // A turn Cursor woke for finished background work carries a prompt ID of its own.
      if (generation && !facts.generations?.includes(generation) && awaiting) generation = awaiting;
      if (!generation || !facts.generations?.includes(generation)) throw new Error("Grok Build ended a turn Kiln did not admit.");
      if (name === "Stop" && event.backgroundTasks?.length) { awaiting = generation; return {}; }
      if (awaiting === generation) awaiting = undefined;
      // A refusal's explanation rides only on the last assistant message.
      const detail = clean(event.error_details ?? event.last_assistant_message ?? event.error ?? event.reason ?? "");
      ends.set(generation, name === "Stop" ? { status: "success", ...(event.last_assistant_message ? { message: event.last_assistant_message } : {}) } : { status: name === "StopFailure" ? "error" : "cancelled", ...(detail ? { detail } : {}) });
      if (name === "Stop") modelActivityAt = now();
      const answering = attempted().find(input => input.generation === generation);
      if (answering) answering.workedAt ??= now();
      return {};
    }
    // A delegate's tools belong to the parent generation that started it: they are admitted, held and refused with it.
    const generation = delegate ? delegates.get(event.session_id)! : facts.generation;
    if (!generation || !delegate && ends.has(generation)) throw new Error("Grok Build event did not match the admitted generation.");
    if (!delegate && event.transcript_path && basename(event.transcript_path) === chat + ".jsonl" && basename(dirname(event.transcript_path)) === chat) cursor.transcript = event.transcript_path;
    // Cursor saves a step's row only when the step completes. A tool from the instruction's own
    // generation shows it at work sooner, which with its saved row confirms the delivery.
    const answering = attempted().find(input => input.generation === generation);
    if (answering) answering.workedAt ??= now();
    if (name === "PreToolUse") {
      modelActivityAt = now();
      session.firstResponseAt ??= now();
      run.control!.delivered = true;
      const id = event.tool_use_id, tool = event.tool_name;
      if (!id || !tool || Object.hasOwn(facts.outstanding, id) && facts.outstanding[id] !== tool) throw new Error("Unidentified Grok Build tool operation.");
      if (Object.hasOwn(facts.outstanding, id)) {
        // Cursor can ask again for the same call after its own review of it. It is the admitted
        // operation, not a new one: allowed while admission holds, refused, and accounted for as
        // never run, once it doesn't.
        const refusal = run.live
          ? await withGate(run.live.gateDirectory, state => {
              const at = now(); state.observedAt = at;
              const operation = state.operations[id];
              const reason = state.held ? (recordStop(state, "deny", at), HELD_NOTICE) : superseded(generation) ? STEER_NOTICE : undefined;
              if (reason && operation) { operation.settled = true; operation.hookSettled = true; }
              return reason;
            })
          : superseded(generation) ? STEER_NOTICE : undefined;
        if (!refusal) return {};
        delete facts.outstanding[id]; refused.add(id); deletions.delete(id); answered.add(id); save();
        o.output("tool", tool + " held", delegate ? undefined : { actionId: id });
        return deny(refusal);
      }
      if (QUESTION.test(tool)) { asked = event.tool_input; throw new CursorQuestion(event.tool_input); }
      // Admission shares the gate's lock with Pause now and with an instruction's intent, so a
      // tool is either admitted before them and finishes, or refused.
      const refusal = run.live
        ? await withGate(run.live.gateDirectory, state => {
            const at = now(); state.observedAt = at;
            if (state.held) { recordStop(state, "deny", at); return HELD_NOTICE; }
            if (superseded(generation)) return STEER_NOTICE;
            state.operations[id] = { name: shown(tool), admittedAt: at, label: operationLabel(shown(tool), event.tool_input) };
            return undefined;
          })
        : superseded(generation) ? STEER_NOTICE : undefined;
      if (refusal) {
        refused.add(id);
        o.output("tool", tool + " held");
        return deny(refusal);
      }
      facts.outstanding[id] = tool;
      if (SHELL.has(tool) && typeof event.tool_input?.command === "string") {
        const cwd = event.tool_input.cwd ?? event.tool_input.working_directory ?? event.cwd;
        if (typeof cwd === "string" && isAbsolute(cwd)) {
          (facts.commands ??= []).push({ source: facts.attemptId, callId: id, cwd, calledAt: now(), command: event.tool_input.command });
        }
      }
      if (DELEGATE.has(tool) && !delegate) facts.delegates++;
      if (/^(?:Delete|delete_file)$/.test(tool) && typeof event.tool_input?.file_path === "string") deletions.set(id, event.tool_input.file_path);
      if (delegate && !(facts.delegateChats ??= []).includes(event.session_id)) facts.delegateChats.push(event.session_id);
      save();
      const input = event.tool_input as Record<string, unknown> | undefined;
      const named = namedAction(shown(tool), input, o.cwd);
      // A delegate's work folds under the action that started it: the last one still open.
      const parentAction = delegate ? Object.keys(facts.outstanding).findLast(one => one !== id && DELEGATE.has(facts.outstanding[one]!)) : undefined;
      if (delegate && parentAction !== undefined) delegateActions.set(id, parentAction);
      o.output(delegate ? "subagent" : "tool", clean(toolLineText({ name: shown(tool), ...(input ? { input } : {}) })), { ...(delegate ? parentAction === undefined ? {} : { actionId: parentAction } : { actionId: id }), verb: named.verb, target: clean(named.target) });
      return {};
    }
    if (name === "PostToolUse" || name === "PostToolUseFailure") {
      if (event.tool_use_id && refused.has(event.tool_use_id)) return {};
      if (!event.tool_use_id || facts.outstanding[event.tool_use_id] !== event.tool_name) throw new Error("Grok Build returned an unaccounted tool result.");
      const id = event.tool_use_id;
      delete facts.outstanding[id];
      deletions.delete(id);
      if (run.live) await withGate(run.live.gateDirectory, state => {
        state.observedAt = now();
        const operation = state.operations[id];
        if (operation) { operation.hookSettled = true; operation.settled = true; }
      });
      const command = facts.commands?.find(call => call.callId === id);
      if (command) {
        const result = event.tool_response;
        command.resultAt = now();
        if (Number.isSafeInteger(result?.exit_code)) command.exitCode = result!.exit_code as number;
        if (name === "PostToolUseFailure") command.outcome = "error";
        else if (command.exitCode !== undefined) command.outcome = command.exitCode === 0 ? "success" : "error";
        let output: unknown;
        try { output = typeof result?.output_for_prompt === "string" ? JSON.parse(result.output_for_prompt).output : undefined; } catch { output = result?.output_for_prompt; }
        if (typeof output === "string" && output) command.output = clean(output).slice(0, 65536);
      }
      const under = delegateActions.get(id);
      delegateActions.delete(id);
      if (name === "PostToolUseFailure") o.output(delegate ? "subagent" : "stderr", clean(event.error ?? "Grok Build reported a failed " + event.tool_name + " operation.").slice(0, 2000), delegate ? under === undefined ? {} : { actionId: under } : { actionId: id });
      else if (!delegate) o.output("out", command?.output ?? "", { actionId: id });
      save();
      // The notice names no instruction: its text reaches the model once, as the person's message.
      return superseded(generation) ? { hookSpecificOutput: { hookEventName: name, additionalContext: STEER_NOTICE } } : {};
    }
    return {};
  };
  // One event at a time: admission awaits the gate, and parallel tools report concurrently.
  let events: Promise<unknown> = Promise.resolve();
  const server = createServer(async (req, res) => {
    try {
      const event = await hookBody(req);
      if (req.method !== "POST" || req.url !== "/" + event.hook_event_name || !hooks.includes(event.hook_event_name)) throw new Error("Unrecognized Grok Build hook.");
      const answer = events.then(() => processEvent(event));
      events = answer.catch(() => undefined);
      res.end(JSON.stringify(await answer));
    } catch (error) {
      // Refusing the CLI's own start while the launch is being stopped is that stop, and nothing found wrong with it.
      if ((error as Error).message !== ADMISSION_CLOSED || facts.inputAttemptedAt) fail(error as Error);
      res.writeHead(403).end();
    }
  });
  /**
   * Writes one instruction as a single bracketed paste and one Enter. Its intent, and with it
   * the refusal of the older generation's later tools, is saved before the terminal is touched:
   * the engine calls this inside the gate's lock, and everything up to the first await runs there.
   */
  const sendMessage = async (text: string, id: string): Promise<"written" | "uncertain" | "not_sent"> => {
    if (inputClosed || writing || !run.live || !sent || taking()) return "not_sent";
    writing = true;
    let expired = false;
    const wire = cursorInstruction(id, text);
    const input: NonNullable<CursorRunFacts["inputs"]>[number] = { id, digest: createHash("sha256").update(wire).digest("hex"), attemptedAt: now() };
    (facts.inputs ??= []).push(input); wires.set(id, wire);
    const settle = (outcome: "written" | "uncertain" | "not_sent") => {
      if (outcome === "written") input.writtenAt = now(); else input.outcome = outcome;
      save();
      return outcome;
    };
    try {
      save();
      // An unknown focus, an open menu or a dead pane rejects the send before any write.
      const screen = await terminal(["capture-pane", "-p", "-J"]);
      const file = join(temporary, "instruction");
      if (screen.exitCode !== 0 || !cursorEditorReady(screen.stdout) || ending) return settle("not_sent");
      writeFileSync(file, wire, { mode: 0o600 });
      if ((await terminal(["load-buffer", file])).exitCode !== 0 || ending) return settle("not_sent");
      // The existing five-second deadline covers the write alone. A slow or failed write may still have reached Cursor.
      const write = submitPaste(terminal, () => expired);
      const done = await Promise.race([write.catch(() => "unsubmitted" as const), delay(5000).then(() => "unsubmitted" as const)]);
      // A write past its deadline presses no further key.
      expired = true;
      return settle(done === "submitted" ? "written" : done === "unpasted" ? "not_sent" : "uncertain");
    } catch { return settle(input.writtenAt ? "written" : "uncertain"); }
    finally { writing = false; }
  };
  /** Receipt evidence, in the form the engine reads: the gate marks the input answered on the result. */
  const evidence = async (event: Record<string, unknown>, at: string) => {
    o.live?.onEvent(event, at);
    if (run.live) await observeGate(run.live.gateDirectory, event, at);
  };
  type Turn = NonNullable<ReturnType<typeof cursorTurn>>;
  /** Delivery is confirmed by the instruction's own intact row and the generation that answers it, never by a hook or a model echo alone. */
  const observeInputs = async (turn: Turn) => {
    for (const [index, input] of attempted().entries()) {
      const found = turn.inputs[index];
      if (!found?.seen) continue;
      const at = now();
      const over = turn.inputs.slice(index + 1).some(later => later.seen) || !!input.generation && ends.has(input.generation);
      const before = JSON.stringify(input);
      input.seenAt ??= at;
      if ((found.answered || over || input.workedAt) && !input.answeredAt) {
        input.answeredAt = at;
        await evidence({ type: "assistant", session_id: chat, user_message_uuid: input.id, ...(input.generation ? { uuid: input.generation } : {}) }, at);
      }
      if (over && !input.endedAt) {
        input.endedAt = at;
        await evidence({ type: "result", session_id: chat, user_message_uuids: [input.id] }, at);
      }
      if (JSON.stringify(input) !== before) save();
    }
  };
  /**
   * Closes input for good under the gate's lock, so an instruction is either admitted before the
   * seal and keeps the conversation open, or refused. Under Pause now the seal is the stop when
   * no refusal came first, and it waits for every admitted operation.
   */
  const seal = async (held: boolean, waiting: () => boolean): Promise<boolean> => {
    if (!run.live) { inputClosed = true; return true; }
    return withGate(run.live.gateDirectory, state => {
      if (writing || waiting() || !!state.held !== held || held && (unsettled(state).length > 0 || Object.keys(facts.outstanding).length > 0)) return false;
      state.sealed = true; inputClosed = true;
      for (const input of Object.values(state.inputs ?? {})) input.terminal = true;
      if (held) recordStop(state, "seal", now());
      return true;
    });
  };
  const readTurn = () => cursor!.transcript && existsSync(cursor!.transcript) ? cursorTurn(cursor!.transcript, prior, o.prompt, attempted().map(input => input.digest)) : undefined;
  const tracker = new CodexOwnedProcesses(run, save, fail, text => o.output("stderr", text));
  const plugin = join(dir, "cursor-plugin"); const pluginHooks = join(plugin, "hooks/hooks.json");
  /** The watch found the terminal's process gone. */
  let gone = false;
  let finish!: () => void;
  const closed = new Promise<void>(resolve => { finish = resolve; });
  let turn: Turn | undefined;
  try {
    // Kiln not being able to tell whether a terminal has it open refuses nothing: the same check may answer the next time.
    if (resume) try { await requireNoCursorTerminal(chat, o.cwd); } catch (error) { throw error instanceof OwnershipError && error.code === "terminal_in_use" ? new LaunchRefused("reopen", error.message) : new LaunchFailed((error as Error).message); }
    await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(sock, resolve); });
    // Cursor CLI 2.x binds a conversation to the plugin folder it was created with and ignores the one a resume names,
    // so each conversation keeps one folder and every attempt rewrites its hooks.
    mkdirSync(join(plugin, ".cursor-plugin"), { recursive: true });
    mkdirSync(join(plugin, "hooks"), { recursive: true });
    writeFileSync(join(plugin, ".cursor-plugin/plugin.json"), JSON.stringify({ name: "kiln-admission", description: "Kiln native session checks", version: [1, 0, 0].join(".") }));
    const helper = fileURLToPath(new URL("../../dist/session/cursor-hook.js", import.meta.url));
    const completedTools = join(dir, facts.attemptId, "completed-tools");
    mkdirSync(completedTools, { recursive: true, mode: 0o700 });
    // Matcher groups: Cursor CLI 2.x runs no plugin hook written in Cursor's own entry form.
    // Admission fails closed: a tool or prompt Kiln could not account for does not proceed.
    const group = (event: string) => [{ hooks: [{ type: "command", command: [process.execPath, helper, sock, event, completedTools].map(quote).join(" "), timeout: 5, ...(event === "PreToolUse" || event === "UserPromptSubmit" ? { failClosed: true } : {}) }] }];
    writeFileSync(pluginHooks, JSON.stringify({ hooks: Object.fromEntries(hooks.map(event => [event, group(event)])) }));
    if (resume) {
      if (!cursor.transcript || basename(cursor.transcript) !== chat + ".jsonl") throw new LaunchRefused("reopen", "Cannot find the saved Grok Build transcript for this conversation.");
      prior = cursorHistory(cursor.transcript);
      facts.priorMessages = prior.length;
      facts.priorDigest = cursorHistoryDigest(prior);
      if (!prior.length) throw new LaunchRefused("reopen", "The saved Grok Build conversation has no readable history.");
      const children = join(dirname(cursor.transcript), "subagents");
      facts.previousDelegates = existsSync(children) ? readdirSync(children).filter(f => f.endsWith(".jsonl")) : [];
      const cutOff = interruptedDelegates(session);
      if (facts.previousDelegates.some(file => !cutOff.has(file) && lastRow(join(children, file))?.type !== "turn_ended")) throw new LaunchRefused("reopen", "A previous Grok Build delegate has not settled.");
      o.checkSpending();
      armed = true;
      facts.inputAttemptedAt = now(); run.handoff = "send_intent";
      save();
    }
    // Cursor CLI 2.x opens a conversation with an added folder only once that folder is trusted,
    // and a resumed conversation keeps the folders it was created with.
    if (!resume) for (const root of added) {
      const trusted = await runHelper(o.executable, ["--trust", "--cwd", root, "status", "--format", "json"], { cwd: root, env: environment, timeoutMs: 20_000 });
      if (trusted.exitCode === 0) continue;
      const untrusted = "Grok Build could not trust " + root + ", a folder this session works in. Open Grok Build there once with agent --trust, then press Resume.";
      // Only what Cursor CLI says itself is a refusal; one that crashed or never answered may answer the next time.
      throw !trusted.failure && REFUSED_AT_START.test(trusted.stderr + trusted.stdout) ? new LaunchRefused("access", untrusted) : new LaunchFailed(untrusted);
    }
    // No usage read may run while the terminal starts, here or in another Kiln.
    started = await takeCursorCliLock(environment, o.stopping);
    // Start the socket and persist intent before a native process can receive input. The model is
    // given on every launch; the CLI keeps the person's own preference as it was. The sandbox is
    // off, as Claude Code runs under Kiln: on macOS it keeps git from the keychain's credentials.
    //
    // --always-approve: Cursor CLI 2.0.13's auto-review never approves a shell command that mixes a
    // command substitution with a write (`HEAD=$(git rev-parse HEAD) && git commit ...`); it stops with
    // "Auto-review can't approve this action on its own" and waits for a person, whatever the
    // conversation authorized. Agents write such commands in nearly every phase, so an unattended
    // session stalled at each one (three packaged runs on 2026-12-08). Rejecting the prompt cancels
    // the turn, allow rules make the same commands prompt as one unit, and no hook can answer a
    // prompt, so the CLI's own guidance for automation applies: always-approve. Kiln's hooks still
    // gate every tool call and prompt. Revisit when a Cursor CLI release lets auto-review approve
    // these commands: launch without the flag, run `HEAD=$(git rev-parse HEAD) && git commit
    // --allow-empty -m probe` in a session, and see whether it runs without a prompt.
    await cmd(["new-session", "-d", "-s", "build", "-x", "140", "-y", "45", o.executable, "--trust", "--sandbox", "disabled", "--always-approve", "--plugin-dir", plugin, ...parent.args, ...(resume ? [] : added.flatMap(r => ["--add-dir", r])), ...(resume ? ["--resume", chat, "--", o.prompt] : ["-s", chat])]);
    run.pid = Number(await cmd(["display-message", "-p", "#{pane_pid}"]));
    save();
    const startupError = async () => {
      // From the start of the pane's history: a refusal can scroll above a dead pane's last screen.
      const screen = await cmd(["capture-pane", "-p", "-J", "-S", "-"]);
      return clean(screen).split("\n").map(line => line.trim()).filter(line => /(?:^error\b|access denied|not (?:available|authorized)|permission denied|authentication (?:required|failed)|cannot use this model|model .*(?:unavailable|denied|unknown))/i.test(line)).slice(-3).join(" ").slice(0, 700);
    };
    /** Why the CLI didn't start the conversation: its own refusal of the model or the account, or what Kiln saw. */
    const startupFailure = async (seen: string) => {
      const said = await startupError();
      return REFUSED_AT_START.test(said) ? new LaunchRefused("access", said) : new Error(said || seen);
    };
    try { run.processStartTime = await launchedIdentity(run.pid, "Grok Build", controls); }
    catch (error) { const failure = await startupFailure((error as Error).message); throw failure instanceof LaunchRefused ? failure : error; }
    save();
    o.onSpawned({
      pid: run.pid, closed, interrupt: () => { interrupted = true; }, endTree: () => { interrupted = true; }, gone: () => { gone = true; },
      ...(o.live ? { inputOpen: () => sent && !!run.live && !!run.control!.submitted && !inputClosed && !writing && !taking(), sendMessage } : {}),
    });
    await tracker.start();
    // Cursor shows its editor within seconds; a start that stalls longer has sent nothing.
    const until = Date.now() + 60_000;
    const openBy = Date.now() + SESSION_OPEN_MS; const unresolvedBy = Date.now() + UNRESOLVED_MODEL_MS;
    let submittedBy = resume ? until : 0;
    let stamp: string | undefined;
    let expected = "";
    let shownBlocks = 0;
    let shownText: string | undefined;
    /** Puts what the saved conversation gained in the session's output, and ends the run at a question. */
    const showBlocks = () => {
      if (!turn) return;
      for (const block of turn.blocks.slice(shownBlocks)) {
        if (block.type === "text" && block.text) { shownText = clean(block.text); o.output("cursor", shownText); }
        // 2.x saves a call to one of its own tools as CallDynamicTool, naming the tool in its input.
        const called = block.name === "CallDynamicTool" ? block.input?.toolName : block.name;
        if (block.type === "tool_use" && typeof called === "string" && QUESTION.test(called)) {
          asked = (block.name === "CallDynamicTool" ? block.input?.arguments : block.input) as Record<string, unknown> | undefined;
          throw new CursorQuestion(asked);
        }
      }
      if (turn.blocks.length > shownBlocks && turn.blocks.at(-1)!.type === "text") modelActivityAt = now();
      shownBlocks = turn.blocks.length;
    };
    let quietSince: number | undefined;
    const waiting = () => unsubmitted().length > 0 && (quietSince === undefined || Date.now() - quietSince < QUEUED_INPUT_GRACE_MS);
    const finishTurn = (end: TurnEnd) => {
      facts.terminal = true;
      if (end.status !== "success") {
        const reason = end.detail ?? (end.status === "cancelled" ? "the turn was cancelled" : "an error");
        const refusal = end.status === "error" && cursorQuotaRefusal(reason, new Date());
        if (refusal) run.limitRefusal = refusal;
        // The error Cursor's provider answered with is the turn's own end.
        if (end.status === "error" && end.detail) run.result = { subtype: "error_during_execution", isError: true, text: end.detail };
        throw new Error("Grok Build ended the turn: " + reason);
      }
      // The saved conversation can trail the Stop hook: the hook's copy of the final message stands in when the saved one isn't it.
      turn = readTurn() ?? turn;
      const saved = turn?.finalText ? clean(turn.finalText) : undefined;
      const reported = end.message ? clean(end.message) : undefined;
      const late = !!reported && (!saved || !saved.includes(reported.slice(0, 200)));
      const text = late ? reported : saved;
      // What arrived with the end is the session's last message, so its output has it too (Kiln Follow Your Run UI AC-NOW-01).
      showBlocks();
      if (late && reported !== shownText) o.output("cursor", reported);
      if (text) run.result = { subtype: "response", isError: false, text };
      save();
    };
    while (!interrupted && !o.stopping() && !facts.failure && !facts.terminal) {
      const screen = await cmd(["capture-pane", "-p", "-J"]);
      // A model the CLI can't resolve opens no session, and its footer shows the requested string in place of the model's name.
      const footer = opened ? undefined : stripVTControlCharacters(screen).split("\n").findLast(line => /^\s*╰─.*╯\s*$/u.test(line))?.replace(/[╰─╯]/gu, "").trim();
      // The CLI says why it could not create the conversation above its editor, wrapped over lines of its own.
      const lines = opened ? [] : clean(screen).split("\n");
      const refused = lines.findIndex(line => line.includes("Session creation failed:"));
      if (refused >= 0) {
        const said = [lines[refused]!, ...lines.slice(refused + 1).filter((line, i, rest) => rest.slice(0, i + 1).every(l => /^\s+[^\s╭│╰]/u.test(l)))].map(line => line.trim()).join(" ");
        throw new LaunchRefused("session", "Grok Build could not open the conversation: " + said.slice(said.indexOf("Session creation failed:") + "Session creation failed:".length).trim().slice(0, 600));
      }
      const unresolved = !opened && (footer === parent.args[1] || !!footer?.startsWith(parent.args[1]! + " "));
      if (!opened && (Date.now() >= openBy || Date.now() >= unresolvedBy && unresolved)) {
        // The session's output keeps what the screen showed instead of an open conversation.
        o.output("stderr", "Grok Build's screen: " + clean(screen).split("\n").map(line => line.trim()).filter(Boolean).slice(-8).join(" | ").slice(0, 1500));
        const seen = "Grok Build did not open the conversation" + (footer ? ", and shows the model as " + footer.slice(0, 200) : "") + ". The account may no longer offer the saved model: press Refresh in the Accounts card and review the selection.";
        // The requested string left in the footer is the CLI failing to resolve the model.
        throw unresolved ? new LaunchRefused("selection", await startupError() || seen) : await startupFailure(seen);
      }
      if (!sent && ready && cursorEditorReady(screen)) {
        confirmBy ??= Date.now() + MODEL_RECORD_MS;
        if (!modelConfirmed && !confirmModel(Date.now() >= confirmBy)) { await delay(180); continue; }
        o.checkSpending();
        const input = join(temporary, "prompt");
        writeFileSync(input, o.prompt, { mode: 0o600 });
        await cmd(["load-buffer", input]);
        armed = true;
        facts.inputAttemptedAt = now(); run.handoff = "send_intent"; save();
        // The same submission as an instruction's. A paste the terminal refused wrote nothing, so the attempt has not started.
        if (await submitPaste(terminal, () => false) === "unpasted") { delete facts.inputAttemptedAt; armed = false; save(); throw new Error("Grok Build's terminal did not take the prompt, so nothing was sent. Start the session again."); }
        sent = true; submittedBy = Date.now() + controls.submitMs;
      } else if (!sent && Date.now() >= until) {
        // Nothing was sent. The screen's last lines say what Cursor showed instead of its editor.
        const shown = clean(screen).split("\n").map(line => line.trim()).filter(Boolean).slice(-3).join(" · ").slice(0, 300);
        throw await startupFailure("Grok Build did not open the expected conversation, model and prompt editor." + (shown ? " Its screen showed: " + shown : ""));
      }
      if (sent) {
        if (!cursor.transcript) {
          const path = cursorTranscriptPath(home, chat);
          if (path) { cursor.transcript = path; save(); }
        }
        const stat = cursor.transcript && existsSync(cursor.transcript) ? statSync(cursor.transcript) : undefined;
        const nextStamp = stat ? stat.mtimeMs + ":" + stat.size + ":" + ends.size : undefined;
        const digests = attempted().map(input => input.digest);
        if (cursor.transcript && nextStamp && (nextStamp !== stamp || digests.join() !== expected)) turn = readTurn() ?? turn;
        stamp = nextStamp; expected = digests.join();
        if (turn) {
          showBlocks();
          if (turn.blocks.length && !run.control!.delivered) { session.firstResponseAt ??= now(); run.control!.delivered = true; save(); }
          await observeInputs(turn);
        }
        if (!run.control!.submitted && Date.now() >= submittedBy) throw new Error(await startupError() || "Grok Build did not confirm receipt of the prompt. Inspect the saved conversation before retrying.");
      }
      // The newest generation's Stop hook ends the turn; a written instruction still queued starts the next.
      const current = facts.generation;
      const end = current ? ends.get(current) : undefined;
      const ended = !!end && !!turn;
      quietSince = ended ? quietSince ?? Date.now() : undefined;
      // Checked again under the gate's lock: an instruction Cursor submits meanwhile starts a newer generation.
      const settledOn = () => waiting() || facts.generation !== current;
      const gate = run.live ? readGate(run.live.gateDirectory) : undefined;
      if (gate?.held) {
        // Pause now: admitted operations finish and the model ends its turn. One that keeps
        // going after a refusal is closed once nothing it started is still running.
        const overdue = !!gate.stop && Date.now() - Date.parse(gate.stop.at) >= HELD_TURN_GRACE_MS;
        if ((ended || overdue) && await seal(true, overdue ? () => false : settledOn)) {
          if (ended) finishTurn(end);
          break;
        }
      } else if (ended && await seal(false, settledOn)) finishTurn(end);
      if (facts.terminal) break;
      if (gone || await cmd(["display-message", "-p", "#{pane_dead}"]) === "1") {
        throw await startupFailure("Grok Build exited before reporting a terminal result. Inspect the saved conversation before resuming.");
      }
      const shown = stripVTControlCharacters(screen);
      if (sent && /›\s+Allow Delete /.test(shown) && await confirmDelete(shown)) { await delay(180); continue; }
      promptShownAt = sent && CONFIRMATION.test(shown) ? promptShownAt ?? Date.now() : undefined;
      if (promptShownAt !== undefined && Date.now() - promptShownAt >= PERMISSION_SHOW_MS) throw new Error("Grok Build is waiting for tool permission. Inspect and resume the saved conversation.");
      await delay(180);
    }
    if (interrupted || o.stopping()) { run.interruptedBy ??= "sigint"; run.interruptedAt ??= now(); }
  } catch (error) { fail(error as Error); }
  finally {
    ending = true; inputClosed = true; started();
    await events;
    await tracker.close();
    // A fresh launch Cursor never took: no prompt was submitted, the text is still in its editor
    // and no conversation was saved. Positive evidence that nothing reached the model.
    if (!resume && sent && !run.control!.submitted && !facts.generation && facts.inputAttemptedAt) {
      const screen = await terminal(["capture-pane", "-p", "-J"]);
      const editor = screen.exitCode === 0 ? cursorEditorText(screen.stdout) : "";
      let saved = true;
      try { saved = !!cursorTranscriptPath(home, chat); } catch { /* Ambiguous history stays unaccounted. */ }
      if (editor && !saved) {
        facts.promptUnsentAt = now(); delete facts.inputAttemptedAt; armed = false;
        // This explains the missing receipt; any other earlier failure is kept after it.
        const earlier = /^(?:Cursor|Grok Build) did not confirm receipt/.test(facts.failure ?? "") ? undefined : facts.failure;
        facts.failure = "Grok Build kept the prompt in its editor and never sent it, so nothing reached the model. Start the session again." + (earlier ? " " + earlier : "");
        save();
      }
    }
    await terminal(["kill-server"]);
    // A process Kiln never identified can only be ended here, straight after its own terminal: nothing later may signal it.
    if (run.pid !== undefined && run.processStartTime === undefined) await endOwnedLaunch(run.pid, untilGone(run.pid, controls.terminateMs + controls.cleanupMs), controls);
    // No conversation opened, so the prompt reached no model: there is no input to account for.
    if (!opened && !facts.generation && facts.inputAttemptedAt) { delete facts.inputAttemptedAt; armed = false; save(); }
    // The saved conversation is read once more, so an instruction answered as the attempt ended keeps its receipt.
    try {
      if (!cursor.transcript) { const path = cursorTranscriptPath(home, chat); if (path) cursor.transcript = path; }
      const last = readTurn();
      const said = last?.finalText?.trim() ? last.finalText : last?.blocks.findLast(block => block.type === "text" && block.text?.trim())?.text;
      if (said) agentText ??= clean(said);
      if (last) await observeInputs(last);
    } catch { /* The attempt's own failure, or settlement below, reports an unreadable conversation. */ }
    try {
      await stopCodexOwnedProcesses(run, { rereadMs: controls.rereadMs, stopping: () => o.stopping() }).catch((error: Error) => { facts.cleanupFailure = error.message; throw error; });
      // A person who resumes this conversation in their own terminal runs no hook of Kiln's, whose guards would refuse them.
      disarmCursorPlugin(o.stateDirectory, session);
      const held = run.live ? (() => { try { return !!readGate(run.live!.gateDirectory).held; } catch { return false; } })() : false;
      const unsettledWork = cursorSettlement(session, facts, o.stateDirectory, home, held || interrupted || o.stopping() || !!facts.failure);
      if (unsettledWork) facts.failure = facts.failure ? facts.failure + " " + unsettledWork : unsettledWork;
      else facts.settled = true;
    } catch (error) { facts.failure = (facts.failure ? facts.failure + " " : "") + (error as Error).message; }
    try { await closeCursorGate(run); }
    catch (error) { facts.failure ??= (error as Error).message; }
    if (facts.terminal && !facts.failure && (!cursor.transcript || !existsSync(cursor.transcript))) facts.failure = "Grok Build's saved conversation is missing.";
    // A run the computer's sleep cut off is resumed, as Claude Code's and Codex's are (Kiln v1 AC-KEEP-04).
    await o.beforeEnd?.();
    const sleep = run.interruptedBy || o.stopping() ? undefined : sleepInterruption(session.sleeps, session.runs.indexOf(run), modelActivityAt ? [modelActivityAt] : []);
    if (sleep) { run.interruptedBy = "sleep"; run.interruptedAt = sleep.at; delete run.limitRefusal; }
    if (asked) {
      // Kiln ended the run at the question, so its last text stands for the final message a block would be in.
      const said = turn?.blocks.findLast(block => block.type === "text" && block.text)?.text;
      const question = questionBlock(said ?? "") ?? toolQuestion(asked);
      if (question) run.question = question;
    }
    if (run.control!.submitted) run.handoff = "confirmed";
    else if (!facts.inputAttemptedAt) { run.handoff = "not_started"; run.launchError = launchErrorText(facts.failure ?? LAUNCH_STOPPED_FIRST, o.env); }
    if (facts.failure) {
      if (run.control!.submitted) run.result ??= { subtype: "cursor_stop", isError: true, text: facts.failure, ...(agentText ? { agentText } : {}) };
      o.output("stderr", facts.failure);
    }
    run.endedAt = now(); run.exitCode = facts.failure || !facts.terminal ? 1 : 0;
    save();
    o.live?.onExit();
    server.closeAllConnections(); server.close(); rmSync(temporary, { recursive: true, force: true }); finish();
  }
}
