// Fresh sessions confirm the parent preset before input. A continuation uses the
// saved chat and requested preset. Its native transcript identifies the outcome.
import { homedir } from "node:os";
import { cursorHistory, cursorHistoryDigest, cursorInstruction, recordedCursorTurn, cursorQuotaRefusal, cursorTranscriptPath, cursorTurn } from "./cursor-transcript.js";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { findExecutable, runHelper } from "../platform/helper-process.js";
import { processStartTime } from "../platform/process-start-time.js";
import { readJson, writeJsonAtomically } from "../state/state-files.js";
import { writeSessionRecord, type CursorRunFacts, type LiveRunFacts, type SessionRecord, type SessionRun } from "../state/records.js";
import { observeGate, readGate, recordStop, unsettled, withGate } from "../live/gate.js";
import { operationLabel } from "../live/operation-label.js";
import { OwnershipError } from "../live/ownership.js";
import { sessionFiles, type SessionControl } from "./claude-session.js";
import { CodexOwnedProcesses, stopCodexOwnedProcesses } from "./codex-owned-processes.js";
import { checkCursorParent, checkReportedCursorModel, cursorParent, type CursorHook } from "./cursor-admission.js";
import type { BillingSummary } from "../billing/inspection.js";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hooks = ["sessionStart", "beforeSubmitPrompt", "preToolUse", "postToolUse", "postToolUseFailure", "afterAgentResponse", "stop"];
const quote = (word: string) => "'" + word.replaceAll("'", "'\\''") + "'";
const clean = (s: string) => stripVTControlCharacters(s).replace(/\p{Cc}/gu, c => c === "\n" || c === "\t" ? c : "").trim();
/** What a refused tool tells the model. Neither carries any instruction text. */
const notice = (name: string) => readFileSync(new URL("../../prompts/" + name, import.meta.url), "utf8").trim();
const HELD_NOTICE = notice("takeover-checkpoint.txt");
const STEER_NOTICE = notice("cursor-newer-instruction.txt");
/** A queued instruction is submitted by Cursor shortly after the turn before it ends. */
const QUEUED_INPUT_GRACE_MS = 20_000;
/** After a Pause now refusal, how long the model has to end its turn before the terminal is closed. */
const HELD_TURN_GRACE_MS = 45_000;

/** What the prompt editor holds: the rows between its two rules, the last such pair on the screen. */
export function cursorEditorText(screen: string): string {
  const lines = stripVTControlCharacters(screen).split("\n");
  const top = lines.findLastIndex(line => /^\s*▄{20,}\s*$/u.test(line));
  const bottom = lines.findIndex((line, index) => index > top && /^\s*▀{20,}\s*$/u.test(line));
  return top < 0 || bottom < 0 ? "" : lines.slice(top + 1, bottom).join("\n");
}

/**
 * Pastes the loaded buffer into Cursor's editor and submits it. Cursor can take an Enter that
 * arrives with the paste as part of it, and shows a long paste as one collapsed entry, so the key
 * waits for the paste and is pressed once more only while the editor still holds the text: the
 * text exists once and nothing has been submitted. The empty editor shows its placeholder again,
 * however long the text was. `submitted` once that placeholder shows; `unpasted` when nothing reached the editor.
 */
async function submitPaste(terminal: (args: string[]) => Promise<{ exitCode: number | null; stdout: string }>, expired: () => boolean): Promise<"submitted" | "unsubmitted" | "unpasted"> {
  if ((await terminal(["paste-buffer", "-d", "-p"])).exitCode !== 0) return "unpasted";
  for (let press = 0; press < 2 && !expired(); press++) {
    await delay(200);
    if (expired() || (await terminal(["send-keys", "Enter"])).exitCode !== 0) return "unsubmitted";
    for (const end = Date.now() + 1500; Date.now() < end && !expired();) {
      await delay(150);
      const after = await terminal(["capture-pane", "-p", "-J"]);
      if (after.exitCode !== 0) return "unsubmitted";
      if (/→ Add a follow-up/u.test(cursorEditorText(after.stdout))) return "submitted";
    }
  }
  return "unsubmitted";
}

/**
 * Cursor asking a person to approve an operation: its tool permission prompt, or a yes/no menu
 * such as "Delete this file? → Delete (y) / Keep (n)" for its file delete tool.
 */
const CONFIRMATION = /(?:Allow once|Run once)[^\n]*(?:Always allow|Reject|Deny)|→ [^\n]*\(y\)\s*\n\s*[^\n]*\(n\)/i;

/** The normal prompt editor with nothing typed, queued or asked: the only focus Kiln writes an instruction into. */
export function cursorEditorReady(screen: string): boolean {
  const text = stripVTControlCharacters(screen);
  return /→ Add a follow-up/u.test(cursorEditorText(screen)) && !/─ follow-ups ─/u.test(text) && !CONFIRMATION.test(text);
}

/**
 * Hand-back's terminal check (CONTROL-002): a process of this user that has this conversation
 * open with `--resume`. A terminal opened another way can escape it.
 */
export async function requireNoCursorTerminal(chatId: string, cwd: string): Promise<void> {
  // The full command line: macOS shortens `comm` to sixteen characters of the executable's path.
  const inventory = await runHelper("/bin/ps", ["-ww", "-axo", "uid=,command="], { cwd, timeoutMs: 5000 });
  if (inventory.exitCode !== 0 || inventory.failure) throw new OwnershipError("ownership_unknown", "Cannot check whether another terminal owns this Cursor conversation.");
  if (inventory.stdout.split("\n").some(line => {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line);
    return match && Number(match[1]) === process.getuid?.() && cursorOwns(match[2]!, chatId);
  })) throw new OwnershipError("terminal_in_use", "Exit Cursor, then press Resume. Another terminal has this conversation open.");
}

/**
 * Whether a command line is the Cursor CLI with this conversation open. A terminal multiplexer
 * that started it carries the same words and is not the CLI.
 *
 *   cursorOwns("/home/person/.local/bin/agent --use-system-ca /…/index.js --resume 3f8a…", "3f8a…")  // true
 *   cursorOwns("tmux new-session agent --resume 3f8a…", "3f8a…")                                   // false
 */
export function cursorOwns(command: string, chatId: string): boolean {
  const cli = /^(?:\S*\/)?(?:agent|cursor-agent)(?:\s|$)/.test(command) || /^(?:\S*\/)?node\s.*(?:^|[\s/])(?:cursor-agent|agent)(?:[\s/]|$)/.test(command);
  return cli && new RegExp("(?:^|\\s)--resume(?:=|\\s+)" + chatId + "(?:\\s|$)").test(command);
}

function question(input?: Record<string, unknown>): string {
  const content = input?.questions ?? input?.question ?? input?.prompt;
  const detail = typeof content === "string" ? content : content ? JSON.stringify(content) : "";
  return "Cursor needs an answer. " + (detail ? clean(detail).slice(0, 8000) + " " : "") + "Resume the saved conversation with your answer.";
}

function nativeTranscript(path: string) {
  const last = readFileSync(path, "utf8").trimEnd().split("\n").at(-1);
  return last ? JSON.parse(last) : undefined;
}

/** Delegates an earlier attempt of this session recorded as cut off when its processes were stopped. */
function interruptedDelegates(record: SessionRecord): Set<string> {
  return new Set(record.runs.flatMap(run => run.cursor?.interruptedDelegates ?? []));
}

export function cursorSettlement(record: SessionRecord, facts: CursorRunFacts, stateDirectory: string, home = homedir(), cutOff = false): string | undefined {
  const directory = sessionFiles(stateDirectory, record).directory;
  for (const [id, tool] of Object.entries(facts.outstanding)) {
    const name = createHash("sha256").update(id).digest("hex");
    const receipt = readJson<{ chat: string; generation: string; id: string; tool: string }>(join(directory, facts.attemptId, "completed-tools", name + ".json"));
    if (receipt && (facts.generations ?? [facts.generation]).includes(receipt.generation) && receipt.chat === record.cursor?.chatId && receipt.id === id && receipt.tool === tool) delete facts.outstanding[id];
  }
  if (Object.keys(facts.outstanding).length) return "Cursor still has unaccounted tool or delegate operations. Inspect the retained conversation.";
  if (facts.delegateChats?.length) {
    const cursor = record.cursor;
    let transcript: string | undefined;
    try { transcript = cursor?.transcript ?? (cursor?.chatId ? cursorTranscriptPath(home, cursor.chatId) : undefined); } catch { /* Reported below. */ }
    if (!transcript || facts.delegateChats.some(chat => !existsSync(join(dirname(transcript), "subagents", chat + ".jsonl")))) return "A Cursor delegate's conversation was not saved with this chat. Inspect the retained conversation.";
  }
  try {
    const cursor = record.cursor;
    const path = cursor?.transcript ?? (cursor?.chatId && cursorTranscriptPath(home, cursor.chatId));
    if (facts.inputAttemptedAt) {
      const control = record.runs.find(run => run.cursor?.attemptId === facts.attemptId)?.control;
      const turn = path && recordedCursorTurn(path, facts, control);
      if (!turn || turn.subsequentTurn) return "Cannot account for the last input in the saved Cursor conversation. Inspect its transcript before continuing.";
      cursor!.transcript = path!;
      facts.delegates = Math.max(facts.delegates, turn.blocks.filter(b => b.type === "tool_use" && b.name === "Task").length);
    }
    if (!path) return facts.delegates ? "Cursor's delegated work has no transcript." : undefined;
    const directory = join(dirname(path), "subagents");
    const children = existsSync(directory) ? readdirSync(directory).filter(f => f.endsWith(".jsonl")) : [];
    const added = children.filter(f => !facts.previousDelegates?.includes(f));
    if (added.length < facts.delegates) return "Cursor's delegate transcripts have not all reached a terminal state.";
    // Callers settle only after stopping every process the attempt owns. Cursor runs its delegates
    // in that process tree, so when the attempt was cut short (Pause now closed the turn, it was
    // interrupted or it failed), a delegate whose transcript has no end row was cut off, not left
    // running. It is recorded. A turn that ended normally with an unfinished delegate still fails.
    const earlier = interruptedDelegates(record);
    const unended = children.filter(f => !earlier.has(f) && nativeTranscript(join(directory, f))?.type !== "turn_ended");
    if (unended.length && !cutOff) return "Cursor's delegate transcripts have not all reached a terminal state.";
    if (unended.length) facts.interruptedDelegates = unended;
  } catch { return "Cursor's delegate transcripts cannot be read. Inspect the retained conversation."; }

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
export function cursorInputEvidence(session: SessionRecord, run: SessionRun, home = homedir()): { event: Record<string, unknown>; at: string }[] {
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
  /**
   * Live control for a phase or audit attempt. `create` makes the attempt's gate once the
   * provider conversation is known; `onEvent` receives each instruction's receipt evidence in the
   * form the engine reads for Claude Code (`user_message_uuid` on `assistant`, `user_message_uuids`
   * on `result`).
   */
  live?: { create(chatId: string): LiveRunFacts; onEvent(event: Record<string, unknown>, at: string): void; onExit(): void };
  checkSpending(): void;
  onSubmitted(): void;
  onSpawned(control: SessionControl): void;
  output(source: "out" | "tool" | "stderr", text: string): void;
  changed(): void;
  stopping(): boolean;
}

async function hookBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 4 * 1024 * 1024) throw new Error("Cursor hook exceeded the supported size.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as CursorHook;
}

export async function runCursorSession(o: Options): Promise<void> {
  const { session } = o;
  const cursor = session.cursor;
  const parent = cursorParent(cursor?.launchSpec);
  const tmux = findExecutable("tmux", o.env);
  if (!parent || !cursor || !tmux) throw new Error("Select a qualified Cursor preset and install tmux.");
  const resume = o.cause !== "launch";
  if (resume && (!cursor.chatId || !uuid.test(cursor.chatId))) throw new Error("The saved Cursor chat ID is unavailable.");
  if (resume && session.runs.at(-1)?.cursor?.settled !== true) throw new Error("The previous Cursor attempt has not settled.");
  const dir = sessionFiles(o.stateDirectory, session).directory;
  const profile = join(dir, "cursor-profile");
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  const facts: CursorRunFacts = { attemptId: o.control.attemptId, processOwner: randomUUID(), priorMessages: 0, priorDigest: cursorHistoryDigest([]), outstanding: {}, delegates: 0 };
  const run: SessionRun = { cause: o.cause, startedAt: new Date().toISOString(), cursor: facts, control: o.control, ...(o.note ? { note: o.note } : {}) };
  const save = () => { writeSessionRecord(o.stateDirectory, session); o.changed(); };
  const now = () => new Date().toISOString();
  session.runs.push(run);
  save();
  const name = "kiln-cursor-" + facts.attemptId;
  const environment = { ...o.env, CURSOR_CONFIG_DIR: profile, KILN_CODEX_PROCESS_OWNER: facts.processOwner };
  let prior: string[] = [];
  const submitted = () => {
    if (run.control!.submitted) return;
    run.control!.submitted = true;
    run.billing = structuredClone(o.billing);
    save();
    o.onSubmitted();
  };
  // Keep a startup refusal readable even when the CLI immediately exits.
  const temporary = mkdtempSync("/tmp/kiln-cr-");
  const terminalConfig = join(temporary, "tmux.conf");
  writeFileSync(terminalConfig, "set-window-option -g remain-on-exit on\n");
  const terminal = (args: string[]) => runHelper(tmux, ["-L", name, "-f", terminalConfig, ...args], { cwd: o.cwd, env: environment, timeoutMs: 5000 });
  const cmd = async (args: string[]) => {
    const res = await terminal(args);
    if (res.exitCode !== 0) throw new Error("Cursor terminal: " + (res.failure ?? clean(res.stderr)).slice(0, 500));
    return res.stdout.trimEnd();
  };
  // Short, private directory for the Unix socket (macOS has a 104-byte limit).
  const sock = join(temporary, "hook.sock");
  const roots = [o.cwd, ...o.additionalRoots];
  /** Admitted file deletions, by call, with the file each names. */
  const deletions = new Map<string, string>();
  const answered = new Set<string>();
  const answeredAt = new Map<string, number>();
  /**
   * Cursor asks a person before its delete tool removes a file. Claude Code and Codex delete
   * inside their workspace without asking, so Kiln answers yes when every admitted deletion
   * waiting names a file inside an assigned worktree. Any other deletion is left for a person.
   */
  const confirmDelete = async (screen: string): Promise<boolean> => {
    // The menu's own block names the file; any other confirmation on screen leaves it to a person.
    const blocks = [...screen.matchAll(/Delete file: ([^\n]+)\n\s*Delete this file\?\s*\n\s*→?[^\n]*\(y\)\s*\n\s*[^\n]*\(n\)/g)];
    if (blocks.length !== 1 || (screen.match(/\(y\)\s*\n\s*[^\n]*\(n\)|Allow once|Run once/g) ?? []).length !== 1) return false;
    const named = blocks[0]![1]!.trim();
    // A menu still drawn just after Kiln answered it is the answered one, until Cursor reports the result.
    const pending = [...deletions].find(([id, file]) => answered.has(id) && resolve(o.cwd, named) === file);
    if (pending && Date.now() - (answeredAt.get(pending[0]) ?? 0) < 10_000) return true;
    const waiting = [...deletions].filter(([id]) => !answered.has(id));
    const inside = (file: string) => {
      // The deleted file's folder, resolved through links from its nearest existing ancestor.
      let folder = dirname(file); const rest: string[] = [];
      while (!existsSync(folder) && dirname(folder) !== folder) { rest.unshift(basename(folder)); folder = dirname(folder); }
      const parent = join(realpathSync(folder), ...rest);
      return roots.some(root => { const base = realpathSync(root); return parent === base || parent.startsWith(base + sep); });
    };
    const match = waiting.find(([, file]) => !named.includes("...") && resolve(o.cwd, named) === file);
    if (!match || !isAbsolute(match[1]) || !inside(match[1])) return false;
    answered.add(match[0]); answeredAt.set(match[0], Date.now());
    await terminal(["send-keys", "y"]);
    o.output("tool", "Delete confirmed inside the assigned worktree");
    return true;
  };
  let ready = resume, armed = false, interrupted = false, ending = false, sent = resume;
  // Live instructions (technical design, "Delivering a literal instruction"). One is in the
  // provider at a time: the next is accepted once the last shows as received.
  let writing = false, inputClosed = false;
  const wires = new Map<string, string>();
  const refused = new Set<string>();
  /** Every instruction that may have reached the terminal, in the order Kiln accepted them. */
  const attempted = () => (facts.inputs ?? []).filter(input => input.outcome !== "not_sent");
  const unconsumed = () => attempted().filter(input => !input.seenAt);
  /**
   * A generation is superseded once an instruction after its own has been accepted: its later
   * tools are refused, and the one it runs finishes. The launch prompt's generation answers no
   * instruction, so any accepted instruction supersedes it.
   */
  const superseded = (generation: string) => attempted().length > attempted().findIndex(input => input.generation === generation) + 1;
  /** Cursor is still taking in an instruction until its receipt reads received: its row is saved and its generation has answered or ended. */
  const taking = () => attempted().some(input => !input.answeredAt);
  const openGate = (chat: string) => { if (o.live && !run.live) run.live = o.live.create(chat); };
  const fail = (message: string) => { facts.failure ??= message; save(); };
  const admit = (event: CursorHook) => {
    checkReportedCursorModel(parent, event);
    facts.generation = event.generation_id;
    (facts.generations ??= []).push(event.generation_id);
  };
  /**
   * A tool event from a delegate this chat started. Only processes launched with this attempt's
   * plugin reach its socket, so another conversation's tool event while a Task of the parent is open
   * is that Task's child. Its saved file can trail its first tool by several seconds, longer than a
   * hook may wait, so the file under subagents/ is confirmed when the attempt settles.
   */
  const delegateOfThisChat = (event: CursorHook): boolean =>
    uuid.test(event.conversation_id) && event.generation_id === event.conversation_id && openTasks.size > 0;
  /** The parent generation a delegate answers to: that of its open Task, or a superseded one when open Tasks differ. */
  const delegateGeneration = (): string => {
    const generations = [...new Set(openTasks.values())];
    return generations.find(superseded) ?? generations[0]!;
  };
  /** The parent's open Tasks, each with the generation that started it. */
  const openTasks = new Map<string, string>();
  const processEvent = async (event: CursorHook): Promise<Record<string, unknown>> => {
    if (ending || interrupted || o.stopping()) throw new Error("Cursor admission closed.");
    // A delegate's own tools arrive under its own conversation, whose ID is also its generation's.
    // Cursor saves it beside the parent's as subagents/<ID>.jsonl, which ties it to this chat.
    const delegate = ready && event.conversation_id !== cursor.chatId && /^(?:preToolUse|postToolUse|postToolUseFailure)$/.test(event.hook_event_name) && delegateOfThisChat(event);
    if (resume && !delegate && checkReportedCursorModel(parent, event)) facts.confirmedModel = parent.spec;
    if (event.hook_event_name === "sessionStart") {
      if (!uuid.test(event.conversation_id) || cursor.chatId && cursor.chatId !== event.conversation_id || ready && !resume) throw new Error("Cursor opened a different or duplicate conversation.");
      if (!resume) {
        checkCursorParent(profile, cursor.launchSpec, event, roots);
        facts.confirmedModel = parent.spec;
      }
      cursor.chatId = event.conversation_id; ready = true; openGate(cursor.chatId); save(); return {};
    }
    if (!ready || event.conversation_id !== cursor.chatId && !delegate) throw new Error("Cursor event did not match its saved conversation.");
    // A delegate's tools belong to the parent generation that started it: they are admitted, held and refused with it.
    const generation = delegate ? delegateGeneration() : event.generation_id;
    const known = delegate || !!facts.generations?.includes(event.generation_id);
    if (event.hook_event_name === "beforeSubmitPrompt") {
      // A pre-submit hook carries the whole object, which names its own instruction.
      const instruction = facts.generation ? attempted().find(input => !input.generation && wires.get(input.id) === event.prompt) : undefined;
      if (known || (facts.generation ? !instruction : !armed || event.prompt !== o.prompt) || event.attachments?.length || !uuid.test(event.generation_id)) throw new Error("Cursor changed the submitted prompt or attempted a second submission.");
      if (!resume && !facts.generation) checkCursorParent(profile, cursor.launchSpec, event, roots);
      o.checkSpending();
      admit(event);
      if (instruction) instruction.generation = event.generation_id; else submitted();
      save(); return {};
    }
    if (!known) {
      if (!uuid.test(event.generation_id) || !facts.generation && !armed) throw new Error("Cursor event did not match the admitted generation.");
      if (facts.generation) {
        // Without a user or project hook file Cursor runs no pre-submit hook, so a generation's
        // first other event identifies it. Cursor submits instructions in the order written and
        // one generation at a time, so it answers the oldest written instruction whose own
        // generation is still unknown and whose turn the saved conversation does not show ended.
        await refresh();
        const instruction = attempted().find(input => !input.generation && !input.endedAt && (input.writtenAt || input.outcome === "uncertain"));
        if (!instruction) throw new Error("Cursor event did not match the admitted generation.");
        admit(event); instruction.generation = event.generation_id;
      } else { admit(event); submitted(); }
    }
    if (!delegate && event.transcript_path && basename(event.transcript_path) === cursor.chatId + ".jsonl" && basename(dirname(event.transcript_path)) === cursor.chatId) cursor.transcript = event.transcript_path;
    // Cursor saves a step's row only when the step completes. A tool or reply from the instruction's
    // own generation shows it at work sooner, which with its saved row confirms the delivery.
    const answering = attempted().find(input => input.generation === event.generation_id);
    if (answering) answering.workedAt ??= now();
    if (event.hook_event_name === "preToolUse" || event.hook_event_name === "afterAgentResponse") {
      session.firstResponseAt ??= new Date().toISOString();
      run.control!.delivered = true;
    }
    if (event.hook_event_name === "preToolUse") {
      const id = event.tool_use_id, tool = event.tool_name;
      if (!id || !tool || Object.hasOwn(facts.outstanding, id) && facts.outstanding[id] !== tool) throw new Error("Unidentified Cursor tool operation.");
      if (Object.hasOwn(facts.outstanding, id)) {
        // Cursor can ask again for the same call after its own review of it (a Composer Delete
        // was asked twice, four minutes apart). It is the admitted operation, not a new one:
        // allowed while admission holds, refused, and accounted for as never run, once it doesn't.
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
        o.output("tool", tool + " held");
        return { permission: "deny", user_message: refusal, agent_message: refusal };
      }
      if (/^(AskQuestion|AskUserQuestion)$/i.test(tool)) throw new Error(question(event.tool_input));
      // Admission shares the gate's lock with Pause now and with an instruction's intent, so a
      // tool is either admitted before them and finishes, or refused.
      const refusal = run.live
        ? await withGate(run.live.gateDirectory, state => {
            const at = now(); state.observedAt = at;
            if (state.held) { recordStop(state, "deny", at); return HELD_NOTICE; }
            if (superseded(generation)) return STEER_NOTICE;
            state.operations[id] = { name: tool, admittedAt: at, label: operationLabel(tool, event.tool_input) };
            return undefined;
          })
        : superseded(generation) ? STEER_NOTICE : undefined;
      if (refusal) {
        refused.add(id);
        o.output("tool", tool + " held");
        // Cursor shows the model a refused tool's user_message ("Rejected: …") and drops
        // agent_message, so the notice that tells it to end its turn goes in user_message.
        return { permission: "deny", user_message: refusal, agent_message: refusal };
      }
      facts.outstanding[id] = tool;
      if (tool === "Shell" && typeof event.tool_input?.command === "string") {
        const cwd = event.tool_input.working_directory ?? event.cwd;
        if (typeof cwd === "string" && isAbsolute(cwd)) {
          (facts.commands ??= []).push({ source: facts.attemptId, callId: id, cwd, calledAt: new Date().toISOString(), command: event.tool_input.command });
        }
      }
      if (tool === "Task" && !delegate) { facts.delegates++; openTasks.set(id, event.generation_id); }
      if (tool === "Delete" && typeof event.tool_input?.file_path === "string") deletions.set(id, event.tool_input.file_path);
      // Each delegate that ran a tool must be saved with this chat by settlement.
      if (delegate && !(facts.delegateChats ??= []).includes(event.conversation_id)) facts.delegateChats.push(event.conversation_id);
      o.output("tool", tool);
    } else if (event.hook_event_name.startsWith("postToolUse")) {
      // Cursor reports the tool Kiln refused as a failure. It never ran.
      if (event.tool_use_id && refused.has(event.tool_use_id)) return {};
      if (!event.tool_use_id || facts.outstanding[event.tool_use_id] !== event.tool_name) throw new Error("Cursor returned an unaccounted tool result.");
      const id = event.tool_use_id;
      delete facts.outstanding[id];
      openTasks.delete(id); deletions.delete(id);
      if (run.live) await withGate(run.live.gateDirectory, state => {
        state.observedAt = now();
        const operation = state.operations[id];
        if (operation) { operation.hookSettled = true; operation.settled = true; }
      });
      const command = facts.commands?.find(call => call.callId === id);
      if (command) {
        let result;
        try { result = JSON.parse(event.tool_output ?? "null"); } catch { /* No structured native exit evidence. */ }
        command.resultAt = new Date().toISOString();
        if (Number.isSafeInteger(result?.exitCode)) command.exitCode = result.exitCode;
        if (event.hook_event_name === "postToolUseFailure") command.outcome = "error";
        else if (command.exitCode !== undefined) command.outcome = command.exitCode === 0 ? "success" : "error";
        const output = [result?.stdout ?? result?.output, result?.stderr].filter(value => typeof value === "string").join("\n");
        if (output) command.output = clean(output).slice(0, 65536);
      }
      if (event.hook_event_name === "postToolUseFailure") {
        const reason = clean(event.error_message ?? "Cursor reported a failed " + event.tool_name + " operation.");
        o.output("stderr", reason);
        if (event.failure_type === "permission_denied") throw new Error(reason);
      }
      save();
      // The notice names no instruction: its text reaches the model once, as the person's message.
      return superseded(generation) ? { additional_context: STEER_NOTICE } : {};
    } else if (event.hook_event_name === "afterAgentResponse" && typeof event.text === "string") {
      run.control!.delivered = true;
    } else if (event.hook_event_name === "stop") {
      // The native end row supplies the outcome and any refusal belonging to this turn.
      if (event.status && event.status !== "completed") o.output("stderr", "Cursor stopped with status " + clean(event.status));
    }
    save();
    return {};
  };
  // One event at a time: admission awaits the gate, and parallel tools report concurrently.
  let events: Promise<unknown> = Promise.resolve();
  const server = createServer(async (req, res) => {
    try {
      const event = await hookBody(req);
      if (req.method !== "POST" || req.url !== "/" + event.hook_event_name || !hooks.includes(event.hook_event_name)) throw new Error("Unrecognized Cursor hook.");
      const answer = events.then(() => processEvent(event));
      events = answer.catch(() => undefined);
      res.end(JSON.stringify(await answer));
    } catch (error) {
      fail((error as Error).message);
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
      // Enter submits what the editor holds. Cursor can take an Enter that arrives with the paste
      // as part of it, so the key waits for the paste and is pressed once more only while the
      // editor still holds text, where the object exists once and nothing has been submitted.
      // The empty editor shows its placeholder again, however long the object was.
      const write = submitPaste(terminal, () => expired).then(outcome => outcome === "submitted");
      const done = await Promise.race([write.catch(() => false), delay(5000).then(() => false)]);
      // A write past its deadline presses no further key.
      expired = true;
      return settle(done ? "written" : "uncertain");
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
      const over = turn.inputs.slice(index + 1).some(later => later.seen) || turn.status !== undefined;
      const before = JSON.stringify(input);
      input.seenAt ??= at;
      if ((found.answered || over || input.workedAt) && !input.answeredAt) {
        input.answeredAt = at;
        await evidence({ type: "assistant", session_id: cursor.chatId, user_message_uuid: input.id, ...(input.generation ? { uuid: input.generation } : {}) }, at);
      }
      if (over && !input.endedAt) {
        input.endedAt = at;
        await evidence({ type: "result", session_id: cursor.chatId, user_message_uuids: [input.id] }, at);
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
  /** Reads the saved conversation now, so a decision on a hook event never trails the poll. */
  async function refresh(): Promise<void> {
    try {
      const read = cursor!.transcript && existsSync(cursor!.transcript) ? cursorTurn(cursor!.transcript, prior, o.prompt, attempted().map(input => input.digest)) : undefined;
      if (read) await observeInputs(read);
    } catch { /* The poll reports a conversation it cannot read. */ }
  }
  const tracker = new CodexOwnedProcesses(run, save, error => fail(error.message));
  let finish!: () => void;
  const closed = new Promise<void>(resolve => { finish = resolve; });
  let turn: Turn | undefined;
  try {
    if (resume) await requireNoCursorTerminal(cursor.chatId!, o.cwd);
    await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(sock, resolve); });
    const plugin = join(temporary, "plugin");
    mkdirSync(join(plugin, ".cursor-plugin"), { recursive: true });
    mkdirSync(join(plugin, "hooks"));
    writeFileSync(join(plugin, ".cursor-plugin/plugin.json"), JSON.stringify({ name: "kiln-admission", description: "Kiln native session checks", version: [1, 0, 0].join(".") }));
    const helper = fileURLToPath(new URL("../../dist/session/cursor-hook.js", import.meta.url));
    const completedTools = join(dir, facts.attemptId, "completed-tools");
    mkdirSync(completedTools, { recursive: true, mode: 0o700 });
    writeFileSync(join(plugin, "hooks/hooks.json"), JSON.stringify({ version: 1, hooks: Object.fromEntries(hooks.map(h => [h, [{ command: [process.execPath, helper, sock, h, completedTools].map(quote).join(" "), timeout: 5, failClosed: true }]])) }));
    if (resume) {
      if (!cursor.transcript || basename(cursor.transcript) !== cursor.chatId + ".jsonl") throw new Error("Cannot find the saved Cursor transcript for this conversation.");
      prior = cursorHistory(cursor.transcript);
      facts.priorMessages = prior.length;
      facts.priorDigest = cursorHistoryDigest(prior);
      if (!prior.length) throw new Error("The saved Cursor conversation has no readable history.");
      const children = join(dirname(cursor.transcript), "subagents");
      facts.previousDelegates = existsSync(children) ? readdirSync(children).filter(f => f.endsWith(".jsonl")) : [];
      const cutOff = interruptedDelegates(session);
      if (facts.previousDelegates.some(file => !cutOff.has(file) && nativeTranscript(join(children, file))?.type !== "turn_ended")) throw new Error("A previous Cursor delegate has not settled.");
      o.checkSpending();
      openGate(cursor.chatId!);
      armed = true;
      facts.inputAttemptedAt = new Date().toISOString();
      save();
    }
    const source = join(o.env.CURSOR_CONFIG_DIR ?? join(o.env.HOME ?? homedir(), ".cursor"), "cli-config.json");
    const sourceSettings = readJson<Record<string, unknown>>(source) ?? {};
    const settingsPath = join(profile, "cli-config.json");
    const settings = readJson<Record<string, unknown>>(settingsPath) ?? { version: 1, editor: { vimMode: false } };
    for (const key of ["permissions", "sandbox", "approvalMode"]) {
      if (Object.hasOwn(sourceSettings, key)) settings[key] = sourceSettings[key];
      else delete settings[key];
    }
    writeJsonAtomically(settingsPath, settings);
    // Preserve the configured approval mode. An unconfigured profile uses native auto-review.
    const approval = sourceSettings.approvalMode === undefined ? ["--auto-review"] : [];
    // Start the socket and persist intent before a native process can receive input.
    await cmd(["new-session", "-d", "-s", "build", "-x", "140", "-y", "45", o.executable, "--trust", "--sandbox", "enabled", ...approval, "--plugin-dir", plugin, "--model", parent.spec, ...o.additionalRoots.flatMap(r => ["--add-dir", r]), ...(resume ? ["--resume", cursor.chatId!, "--", o.prompt] : [])]);
    run.pid = Number(await cmd(["display-message", "-p", "#{pane_pid}"]));
    run.processStartTime = await processStartTime(run.pid) ?? "";
    const startupError = async () => {
      // From the start of the pane's history: a refusal can scroll above a dead pane's last screen.
      const screen = await cmd(["capture-pane", "-p", "-J", "-S", "-"]);
      return clean(screen).split("\n").map(line => line.trim()).filter(line => /(?:^error\b|access denied|not (?:available|authorized)|permission denied|authentication (?:required|failed)|cannot use this model|model .*(?:unavailable|denied|unknown))/i.test(line)).slice(-3).join(" ").slice(0, 700);
    };
    if (!run.processStartTime) throw new Error(await startupError() || "Cannot establish the Cursor terminal's process identity.");
    save();
    o.onSpawned({
      pid: run.pid, closed, interrupt: () => { interrupted = true; }, endTree: () => { interrupted = true; },
      ...(o.live ? { inputOpen: () => sent && !!run.live && !!run.control!.submitted && !inputClosed && !writing && !taking(), sendMessage } : {}),
    });
    await tracker.start();
    // Cursor shows its editor within seconds; a start that stalls longer has sent nothing.
    const until = Date.now() + 60_000;
    let submittedBy = resume ? until : 0;
    let stamp: string | undefined;
    let expected = "";
    let shownBlocks = 0;
    let quietSince: number | undefined;
    const waiting = () => unconsumed().length > 0 && (quietSince === undefined || Date.now() - quietSince < QUEUED_INPUT_GRACE_MS);
    const finishTurn = (ended: Turn) => {
      facts.terminal = true;
      if (ended.status !== "success") {
        const reason = clean(ended.error ?? ended.status!);
        const refusal = ended.status === "error" && cursorQuotaRefusal(reason, new Date());
        if (refusal) run.limitRefusal = refusal;
        throw new Error("Cursor ended the turn: " + reason);
      }
      if (ended.finalText) run.result = { subtype: "response", isError: false, text: clean(ended.finalText) };
      save();
    };
    while (!interrupted && !o.stopping() && !facts.failure && !facts.terminal) {
      const screen = await cmd(["capture-pane", "-p", "-J"]);
      if (!sent && ready && /→ (?:Plan, search, build anything|Add a follow-up)/u.test(screen)) {
        o.checkSpending();
        const input = join(temporary, "prompt");
        writeFileSync(input, o.prompt, { mode: 0o600 });
        await cmd(["load-buffer", input]);
        armed = true;
        facts.inputAttemptedAt = new Date().toISOString(); save();
        // The same submission as an instruction's: a long prompt shows as one collapsed paste, whose Enter can be lost with it.
        // A paste the terminal refused wrote nothing, so the attempt has not started.
        if (await submitPaste(terminal, () => false) === "unpasted") { delete facts.inputAttemptedAt; armed = false; save(); throw new Error("Cursor's terminal did not take the prompt, so nothing was sent. Start the session again."); }
        sent = true; submittedBy = Date.now() + 15_000;
      } else if (!sent && Date.now() >= until) {
        // Nothing was sent. The screen's last lines say what Cursor showed instead of its editor.
        const shown = clean(screen).split("\n").map(line => line.trim()).filter(Boolean).slice(-3).join(" · ").slice(0, 300);
        throw new Error(await startupError() || "Cursor did not open the expected conversation, model and prompt editor." + (shown ? " Its screen showed: " + shown : ""));
      }
      let ended = false;
      if (sent && cursor.chatId) {
        if (!cursor.transcript) {
          const path = cursorTranscriptPath(o.env.HOME ?? homedir(), cursor.chatId);
          if (path) { cursor.transcript = path; save(); }
        }
        const stat = cursor.transcript && statSync(cursor.transcript);
        const nextStamp = stat ? stat.mtimeMs + ":" + stat.size : undefined;
        const digests = attempted().map(input => input.digest);
        if (cursor.transcript && (nextStamp !== stamp || digests.join() !== expected)) turn = cursorTurn(cursor.transcript, prior, o.prompt, digests) ?? turn;
        stamp = nextStamp; expected = digests.join();
        if (turn) {
          submitted();
          for (const block of turn.blocks.slice(shownBlocks)) {
            if (block.type === "text" && block.text) o.output("out", clean(block.text));
            if (block.type === "tool_use" && block.name && !facts.generation) o.output("tool", clean(block.name));
            if (block.type === "tool_use" && /^(AskQuestion|AskUserQuestion)$/i.test(block.name ?? "")) throw new Error(question(block.input));
          }
          shownBlocks = turn.blocks.length;
          if (turn.blocks.length && !run.control!.delivered) { session.firstResponseAt ??= new Date().toISOString(); run.control!.delivered = true; save(); }
          facts.delegates = Math.max(facts.delegates, turn.blocks.filter(block => block.type === "tool_use" && block.name === "Task").length);
          await observeInputs(turn);
          // Cursor removes the end row as it appends an instruction's row, so an end row is always the newest turn's.
          ended = turn.status !== undefined;
          quietSince = ended ? quietSince ?? Date.now() : undefined;
        }
        if (!run.control!.submitted && Date.now() >= submittedBy) throw new Error(await startupError() || "Cursor did not confirm receipt of the prompt. Inspect the saved conversation before retrying.");
      }
      const gate = run.live ? readGate(run.live.gateDirectory) : undefined;
      if (gate?.held) {
        // Pause now: admitted operations finish and the model ends its turn. One that keeps
        // going after a refusal is closed once nothing it started is still running.
        const overdue = !!gate.stop && Date.now() - Date.parse(gate.stop.at) >= HELD_TURN_GRACE_MS;
        if ((ended || overdue) && await seal(true, overdue ? () => false : waiting)) {
          if (ended && turn) finishTurn(turn);
          break;
        }
      } else if (ended && await seal(false, waiting)) finishTurn(turn!);
      if (facts.terminal) break;
      if (!facts.terminal && await cmd(["display-message", "-p", "#{pane_dead}"]) === "1") {
        throw new Error(await startupError() || "Cursor exited before reporting a terminal result. Inspect the saved conversation before resuming.");
      }
      const shown = stripVTControlCharacters(screen);
      if (sent && /Delete this file\?/.test(shown) && await confirmDelete(shown)) { await delay(180); continue; }
      if (sent && CONFIRMATION.test(shown)) throw new Error("Cursor is waiting for tool permission. Inspect and resume the saved conversation.");
      await delay(180);
    }
    if (interrupted || o.stopping()) { run.interruptedBy ??= "sigint"; run.interruptedAt ??= new Date().toISOString(); }
  } catch (error) { fail((error as Error).message); }
  finally {
    ending = true; inputClosed = true;
    await events;
    await tracker.close();
    // A fresh launch Cursor never took: the prompt still in its editor and no saved conversation.
    // Positive evidence that nothing reached the model, so the attempt settles as not started.
    if (!resume && sent && !run.control!.submitted && facts.inputAttemptedAt) {
      const screen = await terminal(["capture-pane", "-p", "-J"]);
      const editor = screen.exitCode === 0 ? cursorEditorText(screen.stdout).trim() : "";
      let saved = true;
      try { saved = !!cursor.chatId && !!cursorTranscriptPath(o.env.HOME ?? homedir(), cursor.chatId); } catch { /* Ambiguous history stays unaccounted. */ }
      const firstLine = o.prompt.split("\n")[0]!.slice(0, 40);
      if ((/^→ \[Pasted text #\d+/u.test(editor) || editor.startsWith("→ " + firstLine)) && !saved) {
        facts.promptUnsentAt = now(); delete facts.inputAttemptedAt; armed = false;
        // This explains the missing receipt; any other earlier failure is kept after it.
        const earlier = facts.failure?.startsWith("Cursor did not confirm receipt") ? undefined : facts.failure;
        facts.failure = "Cursor kept the prompt in its editor and never sent it, so nothing reached the model. Start the session again." + (earlier ? " " + earlier : "");
        save();
      }
    }
    await terminal(["kill-server"]);
    // The saved conversation is read once more, so an instruction answered as the attempt ended keeps its receipt.
    try {
      const last = cursor.transcript && existsSync(cursor.transcript) ? cursorTurn(cursor.transcript, prior, o.prompt, attempted().map(input => input.digest)) : undefined;
      if (last) await observeInputs(last);
    } catch { /* The attempt's own failure, or settlement below, reports an unreadable conversation. */ }
    try {
      await stopCodexOwnedProcesses(run);
      const held = run.live ? (() => { try { return !!readGate(run.live!.gateDirectory).held; } catch { return false; } })() : false;
      const unsettledWork = cursorSettlement(session, facts, o.stateDirectory, o.env.HOME, held || interrupted || o.stopping() || !!facts.failure);
      if (unsettledWork) facts.failure = facts.failure ? facts.failure + " " + unsettledWork : unsettledWork;
      else facts.settled = true;
    } catch (error) { facts.failure = (error as Error).message; }
    try { await closeCursorGate(run); }
    catch (error) { facts.failure ??= (error as Error).message; }
    if (facts.terminal && !facts.failure) {
      try {
        if (!cursor.transcript || !existsSync(cursor.transcript) || nativeTranscript(cursor.transcript)?.status !== "success") facts.failure = "Cursor's terminal transcript is incomplete.";
      } catch { facts.failure = "Cursor's terminal transcript could not be read."; }
    }
    if (facts.failure) { run.result = { subtype: "cursor_stop", isError: true, text: facts.failure }; o.output("stderr", facts.failure); }
    run.endedAt = new Date().toISOString(); run.exitCode = facts.failure || !facts.terminal ? 1 : 0;
    save();
    o.live?.onExit();
    server.closeAllConnections(); server.close(); rmSync(temporary, { recursive: true, force: true }); finish();
  }
}
