import { consumedUuids } from "../live/target.js";
import type { OptionalStep } from "../state/optional-steps.js";
import { LiveOwnedProcesses } from "../live/owned-processes.js";
import { hookFailuresSince, observeGate, readGate, recordStop, withGate, unsettled } from "../live/gate.js";
import type { BillingSummary } from "../billing/inspection.js";
// Starts one headless Claude Code session and supervises it: the launch flags, the prompt on
// stdin, every event saved as received, output lines and progress steps derived from them,
// and the run's end recorded (technical design, "Starting a phase's session", "Output and
// progress").

import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { endProcessTree, spawnDetached } from "../platform/helper-process.js";
import { sessionDirectory, sessionStorageKey, readSessionRecord, writeSessionRecord, type AccountIdentity, type SessionRecord, type SessionRun } from "../state/records.js";
import { appendJsonLine, readJsonLines } from "../state/state-files.js";
import { AgentActivity } from "./agent-activity.js";
import { isPartialDelta, SessionOutputReader, type OutputLine, type PartialText, type StreamEvent } from "./session-output.js";
import { isModelResponse, sleepInterruption, type SavedEvent } from "./run-verdict.js";
import { usageLimitRefusal } from "./usage-limit.js";
import { childEnd } from "./child-end.js";
import { ClaudeBackgroundWork } from "./claude-background-work.js";
import { requiredBackgroundWorkPrompt } from "./prompts.js";
import { endOwnedLaunch, LAUNCH_CONTROLS, LAUNCH_STOPPED_FIRST, launchedIdentity, launchErrorText, LaunchFailed, onceLaunchGone, spawnOwned, type LaunchControls, type LaunchSeries } from "./launch-end.js";
import { priorTranscript, reconcileClaudeHandoff, reopenRefusal } from "./claude-handoff.js";
import { claudeConfigFolder } from "./transcripts.js";
import { toolQuestion } from "./session-question.js";

/**
 * The flags every session gets (technical design, "Starting a phase's session"), plus an
 * `--add-dir` for each folder of the workspace outside the one it starts in (multi-repo
 * technical design, "Sessions"), so writes there are allowed by mode, and `--disallowedTools
 * PowerShell`, so that every shell command is a Bash call Stayed in the workspace reads.
 */
export function launchArguments(sessionId: string, model: string, effort: string | undefined, addDirs: string[] = []): string[] {
  return [
    "-p",
    "--input-format",
    "stream-json",
    "--session-id",
    sessionId,
    "--model",
    model,
    ...(effort === undefined ? [] : ["--effort", effort]),
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--forward-subagent-text",
    "--permission-mode",
    "auto",
    "--permission-prompts",
    "none",
    "--disallowedTools",
    "PowerShell",
    ...addDirs.flatMap((directory) => ["--add-dir", directory]),
  ];
}

/**
 * The flags that continue an interrupted session headlessly (technical design, "Resuming"):
 * the same output and permission flags, the session's own concrete model, and the effort it
 * recorded, left out when it recorded none.
 *
 *   resumeArguments("7c1e9f2a-…", "claude-opus-5-5", "high")
 *   // ["-p", "--input-format", "stream-json", "--resume", "7c1e9f2a-…", "--model", "claude-opus-5-5", "--effort", "high", "--output-format", …]
 */
export function resumeArguments(sessionId: string, model: string, effort: string | undefined, addDirs: string[] = []): string[] {
  const launch = launchArguments(sessionId, model, effort, addDirs);
  launch.splice(launch.indexOf("--session-id"), 1, "--resume");
  return launch;
}

/**
 * Kiln's name for a model, made from its ID: `claude-<family>-<major>[-<minor>]`, with any date
 * suffix dropped, is "<Family> <major>[.<minor>]"; anything else is shown as is.
 *
 *   modelNameFromId("claude-opus-5-5")             // "Opus 5.5"
 *   modelNameFromId("claude-haiku-4-5-20251001")   // "Haiku 4.5"
 *   modelNameFromId("opus")                        // "opus"
 */
export function modelNameFromId(id: string): string {
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id);
  if (!match) return id;
  const family = match[1]!.charAt(0).toUpperCase() + match[1]!.slice(1);
  return match[3] === undefined ? `${family} ${match[2]}` : `${family} ${match[2]}.${match[3]}`;
}

/** The arguments live control adds to a Claude launch (technical design, Live launch arguments). */
const LIVE_ARGUMENTS = ["--replay-user-messages", "--settings"];

/** The live argument a launch's error output names, when the launch passed it. */
export function rejectedLiveArgument(args: string[], stderr: string): string | undefined {
  return LIVE_ARGUMENTS.find(argument => args.includes(argument) && stderr.includes(argument));
}

/** The launch arguments without live control's: `--replay-user-messages` and `--settings <json>`. */
export function withoutLiveArguments(args: string[]): string[] {
  return args.filter((argument, index) => argument !== "--replay-user-messages" && argument !== "--settings" && args[index - 1] !== "--settings");
}

export interface SessionProcessOptions {
  /** The optional steps the phase was asked to skip, for its progress steps (Kiln Optional Implementation Steps AC-SHOW-02). */
  askedToSkip?: readonly OptionalStep[];
  /** The phase works on a branch of its own, so its last step is its merge back. */
  mergesBack?: boolean;
  live?: SessionRun["live"];
  /** Claude Code exited before its first event naming this live argument; the attempt relaunches without live control. */
  onLiveArgumentRejected?: (argument: string) => void;
  onLiveEvent?: (event: StreamEvent, at: string) => void | Promise<void>;
  onLiveExit?: () => void;
  onSubmitted?: () => void;
  checkSpending?: () => void;
  beforePrompt?: (identity: { pid: number; startTime: string }) => Promise<void>;
  control?: NonNullable<SessionRun["control"]>;
  billing?: BillingSummary;
  claude: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  prompt: string;
  cause: SessionRun["cause"];
  /** The person's note sent with Resume, recorded on the run (usage-limit recovery AC-RESUME-03). */
  note?: string;
  /** The account the reading just before a resume found signed in, recorded on the run (usage-limit recovery AC-AUTO-05). */
  account?: AccountIdentity;
  stateDirectory: string;
  /** The session's record, already written before spawning; this run is added to it. */
  record: SessionRecord;
  now?: () => Date;
  /** Called with each batch of new output lines, as they are saved. */
  onOutput?: (lines: OutputLine[]) => void;
  /** Live text from partial-message deltas, never saved (technical design, "Output and progress"). */
  onPartial?: (partial: PartialText) => void;
  /** Called whenever the session record changes (a run added, steps, init, the end). */
  onRecordChange?: () => void;
  /** Given the run's output reader once, so a caller can ask whether the reviewer is working. */
  onReader?: (reader: SessionOutputReader) => void;
  /** Given the live process's controls once it has started. */
  onSpawned?: (control: SessionControl) => void;
  /**
   * Run at the start of handling the process's end, before anything about the end is
   * written: the sleep reading, so a sleep is recorded before the exit it may have caused.
   */
  beforeEnd?: () => Promise<void>;
  /** True once a stop has begun: the run's end is then recorded and nothing about it judged. */
  stopping?: () => boolean;
  /**
   * How long to wait after the process closes before handling its end. On Windows a Ctrl+C
   * reaches the session as well as Kiln, and the session's exit can arrive first; the wait lets
   * Kiln's own signal handler mark the run interrupted before its end is recorded.
   */
  exitGraceMs?: number;
  /** This launch's place in its series (Kiln Run It Again, "The series"). */
  series?: LaunchSeries;
  launchControls?: LaunchControls;
}

/** What Kiln can do to a session's live process (technical design, "Stopping a session"). */
export interface SessionControl {
  pid: number;
  /** `not_sent` is a proven rejection before any write (Cursor: the prompt editor was not ready). */
  sendMessage?: (text: string, uuid: string) => Promise<"written" | "uncertain" | "not_sent">;
  inputOpen?: () => boolean;
  /**
   * Writes the interrupt control request to the session's stdin, the message the Agent SDK's
   * `interrupt()` sends, then closes stdin: Claude Code ends the turn, stops the tool it was
   * running and exits, leaving the session resumable.
   */
  interrupt(): void;
  /** Ends the process with its whole tree: a signal to its group, or taskkill on Windows. */
  endTree(signal: NodeJS.Signals): void;
  /** Resolves once the process has closed. */
  closed: Promise<void>;
  /** The process is known to have ended: the runner stops waiting to hear it from the process, and finishes the run with what output is left. */
  gone(): void;
}

export interface SessionFiles {
  directory: string;
  events: string;
  output: string;
  stderr: string;
}

export function sessionFiles(stateDirectory: string, record: Pick<SessionRecord, "kind" | "phaseId" | "sessionId" | "activityId">): SessionFiles {
  const directory = sessionDirectory(stateDirectory, sessionStorageKey(record), record.sessionId);
  return { directory, events: join(directory, "events.jsonl"), output: join(directory, "output.jsonl"), stderr: join(directory, "stderr.log") };
}

export function readOutputLines(stateDirectory: string, record: Pick<SessionRecord, "kind" | "phaseId" | "sessionId" | "activityId">): OutputLine[] {
  readSessionRecord(stateDirectory, sessionStorageKey(record), record.sessionId);
  return readJsonLines<OutputLine>(sessionFiles(stateDirectory, record).output);
}

/**
 * The saved events that arrived during one run: `events.jsonl` holds every run of the
 * session, so a run's events are those from its `startedAt` to the next run's.
 */
export function eventsOfRun(stateDirectory: string, record: SessionRecord, runIndex: number): SavedEvent[] {
  const run = record.runs[runIndex];
  if (!run) return [];
  const until = record.runs[runIndex + 1]?.startedAt;
  return readJsonLines<SavedEvent>(sessionFiles(stateDirectory, record).events).filter((saved) => saved.at >= run.startedAt && (until === undefined || saved.at < until));
}

/** A run's last output time: the arrival of its last saved event, or its start when it saved none. Cursor saves no events, so its last output line gives the time. */
export function runLastOutputAt(stateDirectory: string, record: SessionRecord, runIndex: number): string | undefined {
  if (record.agentId === "cursor") {
    const run = record.runs[runIndex], until = record.runs[runIndex + 1]?.startedAt;
    return run && (readJsonLines<OutputLine>(sessionFiles(stateDirectory, record).output).findLast(line => line.at >= run.startedAt && (until === undefined || line.at < until))?.at ?? run.startedAt);
  }
  return eventsOfRun(stateDirectory, record, runIndex).at(-1)?.at ?? record.runs[runIndex]?.startedAt;
}

/** Whether the run's stream reported the session's `init` event. */
export function runReportedInit(stateDirectory: string, record: SessionRecord, runIndex: number): boolean {
  return eventsOfRun(stateDirectory, record, runIndex).some((saved) => saved.event.type === "system" && saved.event.subtype === "init");
}

/**
 * Spawns `claude`, sends the prompt as the first user message, and resolves with the run once
 * the process has closed and its end is recorded. When `claude` can't be started, the run is
 * recorded with `spawnError` and an end equal to its start, and no exit line follows.
 */
export async function runSessionProcess(options: SessionProcessOptions): Promise<SessionRun> {
  const now = options.now ?? (() => new Date());
  const { record } = options;
  const prompt = requiredBackgroundWorkPrompt(options.prompt);
  const files = sessionFiles(options.stateDirectory, record);
  mkdirSync(files.directory, { recursive: true, mode: 0o700 });

  const savedLines = readJsonLines<OutputLine>(files.output);
  const reader = new SessionOutputReader(savedLines.length, { phaseSteps: record.kind === "phase", ...(options.askedToSkip ? { askedToSkip: options.askedToSkip } : {}), ...(options.mergesBack ? { mergesBack: true } : {}), folder: options.cwd });
  reader.restoreCommits(savedLines);
  reader.activity = new AgentActivity(savedLines);
  reader.steps = [...record.steps];
  reader.lastSkill = record.lastSkill;
  options.onReader?.(reader);
  const saveLines = (lines: OutputLine[]) => {
    if (lines.length === 0) return;
    for (const line of lines) appendJsonLine(files.output, line);
    options.onOutput?.(lines);
  };
  const saveRecord = () => {
    writeSessionRecord(options.stateDirectory, record);
    options.onRecordChange?.();
  };

  const startedAt = now().toISOString();
  const controls = options.launchControls ?? LAUNCH_CONTROLS;
  const run: SessionRun = { ...(options.live ? { live: options.live } : {}), startedAt, cause: options.cause, ...options.series, handoff: "preparing", ...(options.control ? { control: { ...options.control, promptDigest: createHash("sha256").update(prompt).digest("hex") } } : {}),
    ...(options.note === undefined ? {} : { note: options.note }), ...(options.account === undefined ? {} : { account: options.account }) };
  // Persist the correlated attempt before spawn or stdin can have an effect.
  record.runs.push(run); saveRecord();
  const runIndex = record.runs.length - 1;
  // A quiet parent can still own an actively working reviewer. Claude's default
  // ten-minute background ceiling kills it; explicit stop and tool timeouts remain.
  /** When each model response of this run arrived, for the sleep verdict. */
  const modelResponses: string[] = [];
  /** This run's usage-limit reports and model responses, in order, for the refusal verdict. */
  const limitEvents: SavedEvent[] = [];
  let parentQuota = false;
  let zeroUsageResult = false;
  let otherWorkPossible = false;
  /** What the session asked through its question tool, while no tool call and no message from the person has come after it: nobody answers it, so a session that then ends has ended on it. */
  let asked: unknown;
  let args = options.args;
  let code: number | null;
  let signal: NodeJS.Signals | null;
  let stderrBuffer = "";
  /** Everything Claude Code wrote on stderr before its first event, for the refusals it makes at launch. */
  let launchStderr = "";
  let lastResult: Record<string, unknown> | undefined;
  /** Why the prompt was never sent, when it wasn't. */
  let notSent: LaunchFailed | undefined;
  for (;;) {
  const spawned = await spawnOwned(() => spawnDetached(options.claude, args, { cwd: options.cwd, env: { ...options.env, CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: "0" }, stdin: "pipe" }));
  if ("error" in spawned) {
    const { error } = spawned;
    run.endedAt = startedAt; run.spawnError = { code: error.code ?? "ERROR", message: error.message }; run.handoff = "not_started"; run.launchError = launchErrorText(error, options.env); saveRecord();
    saveLines([reader.kilnLine("stderr", `Couldn't start claude in ${options.cwd}: ${error.message}`, startedAt)]);
    return run;
  }
  const { child } = spawned;
  const { closed, gone } = childEnd(child);
  const pid = child.pid!; run.pid = pid;
  try { saveRecord(); } catch (error) { await endOwnedLaunch(pid, closed, controls); throw error; }

  child.stdin!.on("error", () => {
    // The process exited before reading its input; its exit is recorded below.
  });
  let openingSubmitted = false;
  let writing = false;
  // The controls are handed over at once, so a stop from here on can always reach the process.
  options.onSpawned?.({
    pid,
    ...(options.live?.literalInput ? {
      inputOpen: () => openingSubmitted && !child.stdin!.writableEnded && !child.stdin!.destroyed && !writing,
      sendMessage: (text: string, uuid: string) => new Promise<"written" | "uncertain">(resolve => {
        writing = true;
        const timer = setTimeout(() => { resolve("uncertain"); }, 5000);
        const settle = (error?: Error | null) => { clearTimeout(timer); writing = false; resolve(error ? "uncertain" : "written"); };
        try { child.stdin!.write(`${JSON.stringify({ type: "user", uuid, session_id: record.sessionId, text_not_typed: true, message: { role: "user", content: text } })}\n`, settle); }
        catch { settle(new Error("Input pipe failed.")); }
      }),
    } : {}),
    interrupt: () => {
      if (child.stdin!.writableEnded || child.stdin!.destroyed) return;
      child.stdin!.write(`${JSON.stringify({ type: "control_request", request_id: randomUUID(), request: { subtype: "interrupt" } })}\n`);
      child.stdin!.end();
    },
    endTree: (signal) => endProcessTree(pid, signal),
    closed: closed.then(() => undefined),
    gone,
  });

  let observations = Promise.resolve();
  let observationFailure: unknown;
  const retainObservationFailure = (error: unknown) => {
    observationFailure ??= error;
    // A failed task/input observation must surface after provider drain instead
    // of leaving a completed provider waiting forever for more input.
    child.stdin!.end();
  };
  let resultSeen = false;
  const background = new ClaudeBackgroundWork();
  const maybeDrain = async () => {
    if (!resultSeen || background.pending || child.stdin!.writableEnded) return;
    if (!options.live) { child.stdin!.end(); return; }
    await withGate(options.live.gateDirectory, gate => {
      const accounted = Object.values(gate.inputs ?? {}).every(input => input.terminal);
      // A final result with every accepted input answered ends the conversation. Unsettled tool
      // calls matter only to a takeover hold, whose release needs their completion evidence:
      // a hook that never reported one must not keep a finished session open.
      if ((gate.held ? unsettled(gate).length === 0 : accounted) && !writing) {
        gate.sealed = true;
        // Sealing input under a hold is the stop when nothing earlier acted on it (Kiln Pause Now, "The Stop and Cancel").
        recordStop(gate, "seal", now().toISOString());
        child.stdin!.end();
      }
    });
  };
  const drainTimer = options.live ? setInterval(() => { observations = observations.then(maybeDrain).catch(retainObservationFailure); }, 250) : undefined;
  drainTimer?.unref();
  let stdoutBuffer = "";
  stderrBuffer = "";
  let stderrText = "";
  let sawOutput = false;
  const readStdoutLine = (text: string) => {
    if (text.trim() === "") return;
    sawOutput = true;
    const at = now().toISOString();
    let event: StreamEvent;
    try {
      event = JSON.parse(text) as StreamEvent;
    } catch {
      otherWorkPossible = true;
      appendJsonLine(files.events, { at, event: { unparsed: text } });
      return;
    }
    if (zeroUsageResult) otherWorkPossible = true; // No further events after the terminal refusal.
    const sameSession = event.session_id === record.sessionId;
    const content = event.message?.content;
    if (!parentQuota && sameSession && event.parent_tool_use_id === null && event.type === "assistant" && event.error === "rate_limit" &&
        event.message?.model === "<synthetic>" && Array.isArray(content) && content.length === 1 && content[0]?.type === "text" && typeof content[0].text === "string") parentQuota = true;
    else if (sameSession && event.type === "result") {
      const usage = event.usage as Record<string, unknown> | undefined;
      zeroUsageResult = parentQuota && event.is_error === true && event.total_cost_usd === 0 && !!usage &&
        ["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"].every(key => usage[key] === 0);
      if (!zeroUsageResult) otherWorkPossible = true;
    } else if (!(sameSession && (event.type === "system" && event.subtype === "init" || event.type === "rate_limit_event"))) otherWorkPossible = true;
    if (isPartialDelta(event)) {
      const partial = reader.partialText(event);
      if (partial) options.onPartial?.(partial);
      return;
    }
    let resultAccounting: { index: number; inputUuids: string[]; cumulativeCostUsd?: number; costDeltaUsd?: number } | undefined;
    if (event.type === "result" && options.live) {
      const previous = run.claudeResults;
      const cumulative = typeof event.total_cost_usd === "number" && Number.isFinite(event.total_cost_usd) ? event.total_cost_usd : undefined;
      resultAccounting = { index: (previous?.count ?? 0) + 1, inputUuids: consumedUuids(event), ...(cumulative === undefined ? {} : { cumulativeCostUsd: cumulative, costDeltaUsd: cumulative - (previous?.cumulativeCostUsd ?? 0) }) };
      run.claudeResults = { count: resultAccounting.index, ...(cumulative === undefined ? previous?.cumulativeCostUsd === undefined ? {} : { cumulativeCostUsd: previous.cumulativeCostUsd } : { cumulativeCostUsd: cumulative }) };
    }
    appendJsonLine(files.events, { at, event, ...(resultAccounting ? { resultAccounting } : {}) });
    if (options.live) observations = observations.then(async () => {
      background.observe(event);
      await options.onLiveEvent?.(event, at);
      await observeGate(options.live!.gateDirectory, event, at);
      if (event.type === "result") resultSeen = true;
    }).then(maybeDrain).catch(retainObservationFailure);
    else {
      background.observe(event);
      if (event.type === "result") resultSeen = true;
      void maybeDrain();
    }
    if (isModelResponse(event)) modelResponses.push(at);
    if (sameSession && event.parent_tool_use_id === null) {
      const calls = event.type === "assistant" && Array.isArray(content) ? content.filter(block => block?.type === "tool_use") : [];
      if (calls.length) asked = calls.at(-1)!.name === "AskUserQuestion" ? calls.at(-1)!.input : undefined;
      else if (event.type === "user" && (typeof content === "string" || Array.isArray(content) && content.some(block => block?.type === "text"))) asked = undefined;
    }
    if (event.type === "rate_limit_event" || event.type === "assistant") limitEvents.push({ at, event });

    const stepsBefore = reader.steps.length;
    const skillBefore = reader.lastSkill;
    saveLines(reader.readEvent(event, at));
    let changed = reader.steps.length !== stepsBefore || reader.lastSkill !== skillBefore;
    // The session's first response from the model starts its activity (Kiln Phase Model Tiers, "When an Activity Starts").
    if (record.firstResponseAt === undefined && isModelResponse(event)) { record.firstResponseAt = at; changed = true; }
    if (changed) {
      record.steps = [...reader.steps];
      if (reader.lastSkill) record.lastSkill = reader.lastSkill;
    }
    if (event.type === "result") lastResult = event;
    if (event.type === "system" && event.subtype === "init") {
      if (openingSubmitted) run.handoff = "confirmed";
      if (typeof event.model === "string") {
        record.initModel = event.model;
        record.modelDisplayName = modelNameFromId(event.model);
      }
      if (typeof event.permissionMode === "string") record.permissionMode = event.permissionMode;
      if (typeof event.claude_code_version === "string") record.claudeVersion = event.claude_code_version;
      changed = true;
    }
    if (event.type === "result") {
      run.result = { subtype: String(event.subtype ?? ""), isError: run.result?.isError === true || event.is_error === true };
      if (typeof event.result === "string") run.result.text = event.result;
      if (typeof event.terminal_reason === "string") run.result.terminalReason = event.terminal_reason;
      const question = asked === undefined ? undefined : toolQuestion(asked);
      if (question) run.question = question; else delete run.question;
      changed = true;
    }
    if (changed) saveRecord();
  };
  // Decoded as a stream, so a character split between two reads isn't garbled.
  child.stdout!.setEncoding("utf8");
  child.stderr!.setEncoding("utf8");
  let outputFailure: unknown;
  const guardOutput = (read: () => void) => {
    if (outputFailure) return;
    try { read(); } catch (error) { outputFailure = error; if (options.live) child.stdin!.end(); else endProcessTree(pid, "SIGKILL"); }
  };
  child.stdout!.on("data", (chunk: string) => guardOutput(() => {
    stdoutBuffer += chunk;
    let newline;
    while ((newline = stdoutBuffer.indexOf("\n")) !== -1) {
      readStdoutLine(stdoutBuffer.slice(0, newline));
      stdoutBuffer = stdoutBuffer.slice(newline + 1);
    }
  }));
  child.stderr!.on("data", (text: string) => guardOutput(() => {
    appendFileSync(files.stderr, text, { mode: 0o600 });
    if (text.trim()) otherWorkPossible = true;
    if (launchStderr.length < 65_536) launchStderr += text;
    stderrBuffer += text; if (!sawOutput) stderrText += text; // Only an exit before any output is read for a rejected live argument.
    const lastNewline = stderrBuffer.lastIndexOf("\n");
    if (lastNewline === -1) return;
    saveLines(reader.stderrLines(stderrBuffer.slice(0, lastNewline), now().toISOString()));
    stderrBuffer = stderrBuffer.slice(lastNewline + 1);
  }));

  // Read only once the output is being read: on Windows it is a PowerShell call taking a second
  // or more, and a session that exits meanwhile (an early stop, a resume with no transcript)
  // must still have every line it wrote saved before its end is handled.
  let owned: LiveOwnedProcesses | undefined;
  notSent = undefined;
  try {
    const startTime = await launchedIdentity(pid, "Claude Code", controls);
    run.processStartTime = startTime;
    guardOutput(saveRecord);
    owned = options.live ? new LiveOwnedProcesses(options.live.gateDirectory, pid, startTime) : undefined;
    owned?.start();
    await options.beforePrompt?.({ pid, startTime });
    options.checkSpending?.();
    if (child.exitCode !== null || child.signalCode !== null) throw new LaunchFailed("Claude Code ended before Kiln sent it anything.");
    if (child.stdin!.writableEnded) throw new LaunchFailed(LAUNCH_STOPPED_FIRST);
    // Saved before the write, so a run that ends without an answer is never taken for one that was sent nothing.
    const prior = priorTranscript(claudeConfigFolder(options.env), record.sessionId);
    if (prior) run.priorTranscript = prior;
    run.handoff = "send_intent";
    saveRecord();
    child.stdin!.write(`${JSON.stringify({ type: "user", message: { role: "user", content: prompt } })}\n`);
    openingSubmitted = true;
    if (options.billing) run.billing = options.billing;
    if (run.control || options.billing) {
      if (run.control) run.control.submitted = true;
      saveRecord();
    }
    options.onSubmitted?.();
  } catch (error) {
    child.stdin!.end();
    if (!openingSubmitted) run.handoff = "not_started";
    // Claude Code ends by itself once its input closes; Kiln ends it when it doesn't, so no launch that failed leaves a process behind.
    const unresolved = await endOwnedLaunch(pid, closed, controls, controls.terminateMs);
    if (unresolved) {
      run.cleanupUnresolved = unresolved;
      // What is left is still watched: its end settles the launch whenever it comes.
      void onceLaunchGone(pid, closed, () => { delete run.cleanupUnresolved; saveRecord(); }).catch(() => undefined);
    }
    if (error instanceof LaunchFailed) { notSent = error; run.launchError = launchErrorText(error, options.env); }
    if (!notSent || unresolved) {
      await owned?.close(); clearInterval(drainTimer);
      run.endedAt = now().toISOString(); run.launchError ??= launchErrorText(error, options.env);
      if (child.exitCode !== null) run.exitCode = child.exitCode; if (child.signalCode !== null) run.signal = child.signalCode;
      saveRecord();
      if (!notSent) throw error;
      saveLines([reader.kilnLine("stderr", run.launchError, run.endedAt)]);
      return run;
    }
  }
  [code, signal] = await closed;
  clearInterval(drainTimer);
  const rejected = !sawOutput && options.live && !options.live.rejectedLaunch && !options.stopping?.() ? rejectedLiveArgument(args, stderrText) : undefined;
  if (rejected) {
    // Live Launch arguments: a version that no longer takes a live argument relaunches this same
    // attempt once without them, recorded and reported; the run and attempt ID stay the same.
    await owned?.close();
    await observations;
    if (stderrBuffer.trim() !== "") saveLines(reader.stderrLines(stderrBuffer, now().toISOString()));
    const at = now().toISOString();
    Object.assign(options.live!, { literalInput: false, messageContract: "unrecognised", hookContract: "unrecognised", rejectedLaunch: { argument: rejected, exitCode: code, at } });
    args = withoutLiveArguments(args);
    run.handoff = "preparing"; delete run.pid; delete run.processStartTime; delete run.launchError; delete run.priorTranscript; launchStderr = "";
    if (run.control) delete run.control.submitted;
    saveRecord();
    options.onLiveArgumentRejected?.(rejected);
    saveLines([reader.kilnLine("stderr", `Claude Code exited at launch naming ${rejected}; relaunching this attempt once without live control.`, at)]);
    continue;
  }
  try {
    await owned?.close();
    await observations;
    if (outputFailure) throw outputFailure;
    if (observationFailure) throw observationFailure;
    readStdoutLine(stdoutBuffer);
    await observations;
    if (observationFailure) throw observationFailure;
  } catch (error) {
    // The process has ended whatever became of reading it, so a launch that never reported a start is saved as ended.
    try {
      if (!runReportedInit(options.stateDirectory, record, runIndex)) {
        run.endedAt = now().toISOString(); run.launchError ??= launchErrorText(error, options.env);
        if (code !== null) run.exitCode = code; if (signal !== null) run.signal = signal;
        saveRecord();
      }
    } catch { /* The first failure is the one to report. */ }
    throw error;
  } finally {
    // Every exited live attempt accounts for accepted input, even when its final
    // saved-event/gate observation fails (including a last line without LF).
    options.onLiveExit?.();
  }
  break;
  }
  if (stderrBuffer.trim() !== "") saveLines(reader.stderrLines(stderrBuffer, now().toISOString()));

  if (options.exitGraceMs) await new Promise((resolve) => setTimeout(resolve, options.exitGraceMs));
  await options.beforeEnd?.();
  // The end, its sleep reading, any sleep verdict and any usage-limit refusal are one write, so a
  // record never holds a run's end without the verdict that was due. A stop's own interruptedBy
  // stands, and a run cut off by an interruption is never a usage limit.
  if (run.interruptedBy === undefined && !options.stopping?.()) {
    const interruption = sleepInterruption(record.sleeps, runIndex, modelResponses);
    if (interruption) {
      run.interruptedBy = "sleep";
      run.interruptedAt = interruption.at;
    }
  }
  if (run.interruptedBy === undefined && !options.stopping?.()) {
    const refusal = usageLimitRefusal(limitEvents);
    if (refusal) {
      run.limitRefusal = refusal;
      if (options.cause === "launch" && record.runs.length === 1 && code !== null && !signal && parentQuota && zeroUsageResult && !otherWorkPossible && !record.firstResponseAt && claudeAttemptSettled(run)) {
        run.preWorkRefusal = { kind: "quota", reason: `Claude Code refused the first request at its ${refusal.label} limit before any model or tool work.` };
      }
    }
  }
  const endedAt = now().toISOString();
  run.endedAt = endedAt;
  if (code !== null) run.exitCode = code;
  if (signal !== null) run.signal = signal;
  if (!runReportedInit(options.stateDirectory, record, runIndex)) {
    // A conversation Claude Code won't reopen is its answer, not a launch to make again.
    const refused = options.cause === "launch" ? undefined : reopenRefusal(lastResult, launchStderr);
    if (refused) run.launchRefusal = { kind: "reopen", message: launchErrorText(refused, options.env) };
    await reconcileClaudeHandoff(options.stateDirectory, record, runIndex, claudeConfigFolder(options.env));
  }
  const stoppedBy = hookStopLine(run);
  if (stoppedBy) run.hookStop = stoppedBy;
  saveRecord();
  saveLines([...(notSent ? [reader.kilnLine("stderr", run.launchError!, endedAt)] : []), ...(stoppedBy ? [reader.kilnLine("stderr", stoppedBy, endedAt)] : []), reader.exitLine(code, signal, endedAt)]);
  return run;
}

/**
 * Why a hook ended the session, when one did and it wasn't Kiln pausing it. Claude Code's stream
 * gives only `terminal_reason: hook_stopped`; the hook's own words are in Claude Code's
 * transcript, and Kiln's checkpoint hook also records its failures beside its gate.
 *
 *   hookStopLine(run) // "Kiln's checkpoint hook failed on PostToolBatch, so Claude Code stopped the session: Kiln checkpoint unavailable: …"
 */
export function hookStopLine(run: SessionRun): string | undefined {
  if (run.result?.terminalReason !== "hook_stopped" || run.result.text?.trim()) return undefined;
  if (run.live) {
    let gate;
    try { gate = readGate(run.live.gateDirectory); } catch { gate = undefined; }
    // Kiln's own pause ends the session through the same hook; its page says so.
    if (gate?.checkpoint) return undefined;
    // Only a PostToolBatch failure stops continuation; one Kiln couldn't parse may have been one.
    const failure = hookFailuresSince(run.live.gateDirectory, run.startedAt).filter(f => f.event === undefined || f.event === "PostToolBatch").at(-1);
    if (failure) return `Kiln's checkpoint hook failed${failure.event ? ` on ${failure.event}` : ""}, so Claude Code stopped the session: ${failure.reason}`;
  }
  return "A hook stopped Claude Code before the session finished. Claude Code keeps the hook's reason in the session's transcript, which resuming the session shows.";
}

/** A closed stdout alone cannot prove a detached child has stopped. */
export function claudeAttemptSettled(run: SessionRun): boolean {
  if (!run.pid || !run.processStartTime) return false;
  if (run.live) {
    let gate;
    try { gate = readGate(run.live.gateDirectory); } catch { return false; }
    if (gate.obstacle || gate.contract || gate.messageContract || gate.tracked.length || gate.processObservations?.length || unsettled(gate).length) return false;
  }
  if (process.platform === "win32") return false; // No POSIX process-group disappearance check.
  try { process.kill(-run.pid, 0); }
  catch (error) { return (error as NodeJS.ErrnoException).code === "ESRCH"; }
  return false;
}
