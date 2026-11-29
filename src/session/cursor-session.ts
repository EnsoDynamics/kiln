// Fresh sessions confirm the parent preset before input. A continuation uses the
// saved chat and requested preset. Its native transcript identifies the outcome.
import { homedir } from "node:os";
import { cursorHistory, cursorHistoryDigest, recordedCursorTurn, cursorQuotaRefusal, cursorTranscriptPath, cursorTurn } from "./cursor-transcript.js";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { findExecutable, runHelper } from "../platform/helper-process.js";
import { processStartTime } from "../platform/process-start-time.js";
import { readJson, writeJsonAtomically } from "../state/state-files.js";
import { writeSessionRecord, type CursorRunFacts, type SessionRecord, type SessionRun } from "../state/records.js";
import { sessionFiles, type SessionControl } from "./claude-session.js";
import { CodexOwnedProcesses, stopCodexOwnedProcesses } from "./codex-owned-processes.js";
import { checkCursorParent, checkReportedCursorModel, cursorParent, type CursorHook } from "./cursor-admission.js";
import type { BillingSummary } from "../billing/inspection.js";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hooks = ["sessionStart", "beforeSubmitPrompt", "preToolUse", "postToolUse", "postToolUseFailure", "afterAgentResponse", "stop"];
const quote = (word: string) => "'" + word.replaceAll("'", "'\\''") + "'";
const clean = (s: string) => stripVTControlCharacters(s).replace(/\p{Cc}/gu, c => c === "\n" || c === "\t" ? c : "").trim();

function question(input?: Record<string, unknown>): string {
  const content = input?.questions ?? input?.question ?? input?.prompt;
  const detail = typeof content === "string" ? content : content ? JSON.stringify(content) : "";
  return "Cursor needs an answer. " + (detail ? clean(detail).slice(0, 8000) + " " : "") + "Resume the saved conversation with your answer.";
}

function nativeTranscript(path: string) {
  const last = readFileSync(path, "utf8").trimEnd().split("\n").at(-1);
  return last ? JSON.parse(last) : undefined;
}

export function cursorSettlement(record: SessionRecord, facts: CursorRunFacts, stateDirectory: string, home = homedir()): string | undefined {
  const directory = sessionFiles(stateDirectory, record).directory;
  for (const [id, tool] of Object.entries(facts.outstanding)) {
    const name = createHash("sha256").update(id).digest("hex");
    const receipt = readJson<{ chat: string; generation: string; id: string; tool: string }>(join(directory, facts.attemptId, "completed-tools", name + ".json"));
    if (facts.generation && receipt?.generation === facts.generation && receipt.chat === record.cursor?.chatId && receipt.id === id && receipt.tool === tool) delete facts.outstanding[id];
  }
  if (Object.keys(facts.outstanding).length) return "Cursor still has unaccounted tool or delegate operations. Inspect the retained conversation.";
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
    if (added.length < facts.delegates || children.some(f => nativeTranscript(join(directory, f))?.type !== "turn_ended")) return "Cursor's delegate transcripts have not all reached a terminal state.";
  } catch { return "Cursor's delegate transcripts cannot be read. Inspect the retained conversation."; }

}

interface Options {
  executable: string; stateDirectory: string; cwd: string; additionalRoots: string[]; env: NodeJS.ProcessEnv;
  session: SessionRecord; cause: SessionRun["cause"]; prompt: string; note?: string; control: NonNullable<SessionRun["control"]>;
  billing: BillingSummary;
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
  let ready = resume, armed = false, interrupted = false, ending = false;
  const fail = (message: string) => { facts.failure ??= message; save(); };
  const processEvent = (event: CursorHook) => {
    if (ending || interrupted || o.stopping()) throw new Error("Cursor admission closed.");
    if (resume && checkReportedCursorModel(parent, event)) facts.confirmedModel = parent.spec;
    if (event.hook_event_name === "sessionStart") {
      if (!uuid.test(event.conversation_id) || cursor.chatId && cursor.chatId !== event.conversation_id || ready && !resume) throw new Error("Cursor opened a different or duplicate conversation.");
      if (!resume) {
        checkCursorParent(profile, cursor.launchSpec, event, roots);
        facts.confirmedModel = parent.spec;
      }
      cursor.chatId = event.conversation_id; ready = true; save(); return;
    }
    if (!ready || event.conversation_id !== cursor.chatId) throw new Error("Cursor event did not match its saved conversation.");
    if (event.hook_event_name === "beforeSubmitPrompt") {
      if (!armed || facts.generation || event.prompt !== o.prompt || event.attachments?.length || !uuid.test(event.generation_id)) throw new Error("Cursor changed the submitted prompt or attempted a second submission.");
      if (!resume) checkCursorParent(profile, cursor.launchSpec, event, roots);
      o.checkSpending();
      facts.generation = event.generation_id; submitted(); save(); return;
    }
    if (armed && !facts.generation && uuid.test(event.generation_id)) {
      checkReportedCursorModel(parent, event);
      facts.generation = event.generation_id;
      submitted();
    }
    if (!facts.generation || event.generation_id !== facts.generation) throw new Error("Cursor event did not match the admitted generation.");
    if (event.transcript_path && basename(event.transcript_path) === cursor.chatId + ".jsonl" && basename(dirname(event.transcript_path)) === cursor.chatId) cursor.transcript = event.transcript_path;
    if (event.hook_event_name === "preToolUse" || event.hook_event_name === "afterAgentResponse") {
      session.firstResponseAt ??= new Date().toISOString();
      run.control!.delivered = true;
    }
    if (event.hook_event_name === "preToolUse") {
      if (!event.tool_use_id || !event.tool_name || Object.hasOwn(facts.outstanding, event.tool_use_id)) throw new Error("Unidentified Cursor tool operation.");
      if (/^(AskQuestion|AskUserQuestion)$/i.test(event.tool_name)) throw new Error(question(event.tool_input));
      facts.outstanding[event.tool_use_id] = event.tool_name;
      if (event.tool_name === "Shell" && typeof event.tool_input?.command === "string") {
        const cwd = event.tool_input.working_directory ?? event.cwd;
        if (typeof cwd === "string" && isAbsolute(cwd)) {
          (facts.commands ??= []).push({ source: facts.attemptId, callId: event.tool_use_id, cwd, calledAt: new Date().toISOString(), command: event.tool_input.command });
        }
      }
      if (event.tool_name === "Task") facts.delegates++;
      o.output("tool", event.tool_name);
    } else if (event.hook_event_name.startsWith("postToolUse")) {
      if (!event.tool_use_id || facts.outstanding[event.tool_use_id] !== event.tool_name) throw new Error("Cursor returned an unaccounted tool result.");
      delete facts.outstanding[event.tool_use_id];
      const command = facts.commands?.find(call => call.callId === event.tool_use_id);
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
    } else if (event.hook_event_name === "afterAgentResponse" && typeof event.text === "string") {
      run.control!.delivered = true;
    } else if (event.hook_event_name === "stop") {
      // The native end row supplies the outcome and any refusal belonging to this turn.
      if (event.status && event.status !== "completed") o.output("stderr", "Cursor stopped with status " + clean(event.status));
    }
    save();
  };
  const server = createServer(async (req, res) => {
    try {
      const event = await hookBody(req);
      if (req.method !== "POST" || req.url !== "/" + event.hook_event_name || !hooks.includes(event.hook_event_name)) throw new Error("Unrecognized Cursor hook.");
      processEvent(event);
      res.end("{}");
    } catch (error) {
      fail((error as Error).message);
      res.writeHead(403).end();
    }
  });
  const tracker = new CodexOwnedProcesses(run, save, error => fail(error.message));
  let finish!: () => void;
  const closed = new Promise<void>(resolve => { finish = resolve; });
  try {
    if (resume) {
      const inventory = await runHelper("/bin/ps", ["-ww", "-axo", "uid=,comm=,args="], { cwd: o.cwd, timeoutMs: 5000 });
      if (inventory.exitCode !== 0 || inventory.failure) throw new Error("Cannot check whether another terminal owns this Cursor conversation.");
      const resumeArg = new RegExp("(?:^|\\s)--resume(?:=|\\s+)" + cursor.chatId + "(?:\\s|$)");
      if (inventory.stdout.split("\n").some(line => {
        const match = /^\s*(\d+)\s+(\S+)\s+(.+)$/.exec(line);
        return match && Number(match[1]) === process.getuid?.() && /(?:^|\/)(?:agent|cursor-agent|node)$/.test(match[2]!) && resumeArg.test(match[3]!);
      })) throw new Error("Exit Cursor, then press Resume. Another terminal has this conversation open.");
    }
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
      if (facts.previousDelegates.some(file => nativeTranscript(join(children, file))?.type !== "turn_ended")) throw new Error("A previous Cursor delegate has not settled.");
      o.checkSpending();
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
      const screen = await cmd(["capture-pane", "-p", "-J"]);
      return clean(screen).split("\n").map(line => line.trim()).filter(line => /(?:^error\b|access denied|not (?:available|authorized)|permission denied|authentication (?:required|failed)|model .*(?:unavailable|denied|unknown))/i.test(line)).slice(-3).join(" ").slice(0, 700);
    };
    if (!run.processStartTime) throw new Error(await startupError() || "Cannot establish the Cursor terminal's process identity.");
    save();
    o.onSpawned({ pid: run.pid, closed, interrupt: () => { interrupted = true; }, endTree: () => { interrupted = true; } });
    await tracker.start();
    const until = Date.now() + 30_000;
    let sent = resume, submittedBy = resume ? until : 0;
    let stamp: string | undefined;
    let shownBlocks = 0;
    while (!interrupted && !o.stopping() && !facts.failure && !facts.terminal) {
      const screen = await cmd(["capture-pane", "-p", "-J"]);
      if (!sent && ready && /→ (?:Plan, search, build anything|Add a follow-up)/u.test(screen)) {
        o.checkSpending();
        const input = join(temporary, "prompt");
        writeFileSync(input, o.prompt, { mode: 0o600 });
        await cmd(["load-buffer", input]);
        armed = true;
        facts.inputAttemptedAt = new Date().toISOString(); save();
        await cmd(["paste-buffer", "-d", "-p"]);
        await cmd(["send-keys", "Enter"]);
        sent = true; submittedBy = Date.now() + 15_000;
      } else if (!sent && Date.now() >= until) throw new Error(await startupError() || "Cursor did not open the expected conversation, model and prompt editor.");
      if (sent && cursor.chatId) {
        if (!cursor.transcript) {
          const path = cursorTranscriptPath(o.env.HOME ?? homedir(), cursor.chatId);
          if (path) { cursor.transcript = path; save(); }
        }
        const stat = cursor.transcript && statSync(cursor.transcript);
        const nextStamp = stat ? stat.mtimeMs + ":" + stat.size : undefined;
        const turn = nextStamp !== stamp && cursor.transcript && cursorTurn(cursor.transcript, prior, o.prompt);
        stamp = nextStamp;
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
          if (turn.status) {
            facts.terminal = true;
            if (turn.status !== "success") {
              const reason = clean(turn.error ?? turn.status);
              const refusal = turn.status === "error" && cursorQuotaRefusal(reason, new Date());
              if (refusal) run.limitRefusal = refusal;
              throw new Error("Cursor ended the turn: " + reason);
            }
            if (turn.finalText) run.result = { subtype: "response", isError: false, text: clean(turn.finalText) };
            save();
          }
        }
        if (!run.control!.submitted && Date.now() >= submittedBy) throw new Error(await startupError() || "Cursor did not confirm receipt of the prompt. Inspect the saved conversation before retrying.");
      }
      if (!facts.terminal && await cmd(["display-message", "-p", "#{pane_dead}"]) === "1") {
        throw new Error(await startupError() || "Cursor exited before reporting a terminal result. Inspect the saved conversation before resuming.");
      }
      if (sent && /(?:Allow once|Run once)[^\n]*(?:Always allow|Reject|Deny)/i.test(screen)) throw new Error("Cursor is waiting for tool permission. Inspect and resume the saved conversation.");
      await delay(180);
    }
    if (interrupted || o.stopping()) { run.interruptedBy ??= "sigint"; run.interruptedAt ??= new Date().toISOString(); }
  } catch (error) { fail((error as Error).message); }
  finally {
    ending = true;
    await tracker.close();
    await terminal(["kill-server"]);
    try {
      await stopCodexOwnedProcesses(run);
      const unsettled = cursorSettlement(session, facts, o.stateDirectory, o.env.HOME);
      if (unsettled) facts.failure = facts.failure ? facts.failure + " " + unsettled : unsettled;
      else facts.settled = true;
    } catch (error) { facts.failure = (error as Error).message; }
    if (facts.terminal && !facts.failure) {
      try {
        if (!cursor.transcript || !existsSync(cursor.transcript) || nativeTranscript(cursor.transcript)?.status !== "success") facts.failure = "Cursor's terminal transcript is incomplete.";
      } catch { facts.failure = "Cursor's terminal transcript could not be read."; }
    }
    if (facts.failure) { run.result = { subtype: "cursor_stop", isError: true, text: facts.failure }; o.output("stderr", facts.failure); }
    run.endedAt = new Date().toISOString(); run.exitCode = facts.failure || !facts.terminal ? 1 : 0;
    save();
    server.closeAllConnections(); server.close(); rmSync(temporary, { recursive: true, force: true }); finish();
  }
}
