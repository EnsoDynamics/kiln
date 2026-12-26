// What a Kiln started again makes of the sessions the last one left (Kiln Run It Again technical
// design, "A Kiln that is started again" and "Older runs"): whether a saved run's process still
// runs, and, once it is gone, how the run ended and whether the agent ever had its instructions.

import { createHash } from "node:crypto";
import { readGate, unsettled } from "../live/gate.js";
import { probeProcess, type ProcessProbe } from "../platform/process-start-time.js";
import { eventsOfRun, runLastOutputAt } from "../session/claude-session.js";
import { cleanupProblem, conversedSince, freshConversation, reconcileClaudeHandoff, startedWorking } from "../session/claude-handoff.js";
import { LAUNCH_TRIES, writeSessionRecord, type LaunchHandoff, type SessionRecord, type SessionRun } from "../state/records.js";
import type { Receipt } from "../control/commands.js";
import { readPendingLaunch, type PendingLaunch } from "../state/pending-launch.js";
import { failedUnsent } from "./launch-again.js";

const PROBE_MS = 5_000;

/** Why Kiln leaves a process alone that it can't tell from a later one with the same number. */
const unnamedProcess = (pid: number): string => `Process ${pid} is running, and Kiln can't tell whether it is the one it started for this session. Kiln leaves it alone and starts nothing else for this step until it has ended.`;

/** Why Kiln leaves alone a process a look said nothing certain of: what that holds, then why the look failed. */
export const processInDoubt = (run: Pick<SessionRun, "pid" | "processStartTime">, reason: string): string => run.processStartTime === undefined ? reason
  : `Kiln can't tell whether process ${run.pid}, which it started for this session, is still running. Kiln leaves it alone and starts nothing else for this step until it knows it has ended. ${reason}`;

/**
 * Whether the process a run recorded still runs. One whose start time was never read can't be told
 * from a later process given its number, so while that number is in use nothing is known of it.
 *
 *   await savedProcess({ pid: 4242, processStartTime: "Tue Dec 22 14:03:11 2026" })  // { state: "gone" }
 */
export async function savedProcess(run: Pick<SessionRun, "pid" | "processStartTime">): Promise<ProcessProbe> {
  if (run.pid === undefined) return { state: "gone" };
  if (run.processStartTime !== undefined) return probeProcess(run.pid, run.processStartTime, { timeoutMs: PROBE_MS });
  try { process.kill(run.pid, 0); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") return { state: "gone" }; }
  return { state: "inconclusive", reason: unnamedProcess(run.pid) };
}

/** What Kiln found of a launch it had not yet sent anything when it stopped itself. */
export const KILN_STOPPED_FIRST = "Kiln stopped before it sent this session anything.";

/**
 * Saves how a run ended whose process is gone and which no Kiln saw end: when, whether the agent had
 * its instructions, and, when it had begun its work, that Kiln's own stop is what cut it off. The
 * agent's own cleanup has been done by then. `cutOff` says the run was still under way as saved, or
 * `outlived` when its process went on past the Kiln that launched it and this one saw it end.
 * `index` names a run other than the session's latest: the one a hold owns, with one made since.
 * `stoppedAudit`: the activity is an audit whose stop is still saved.
 */
export async function settleGoneRun(options: { stateDirectory: string; session: SessionRecord; index?: number; configFolder: string; cutOff: boolean | "outlived"; stoppedAudit?: boolean }): Promise<void> {
  const { stateDirectory, session, configFolder, cutOff } = options;
  const index = options.index ?? session.runs.length - 1; const run = session.runs[index]!;
  run.endedAt ??= run.interruptedAt ?? runLastOutputAt(stateDirectory, session, index) ?? run.startedAt;
  delete run.cleanupUnresolved;
  if (run.handoff === undefined) {
    run.handoff = await olderHandoff(stateDirectory, session, index, configFolder);
    if (run.handoff === "not_started") { run.launchTry ??= 1; run.seriesId ??= run.control?.attemptId ?? session.sessionId; }
  }
  if (run.handoff === "preparing") run.handoff = "not_started";
  if (run.handoff === "not_started") {
    if (run.launchRefusal === undefined && run.spawnError === undefined) run.launchError ??= KILN_STOPPED_FIRST;
    const running = await cleanupProblem(run);
    if (running) run.cleanupUnresolved = running;
  } else if (run.handoff === "send_intent") await settleSentRun(stateDirectory, session, index, configFolder);
  // A run that had its work was cut off; one that may not have had it is for a person to look at. An
  // audit a person resumed goes back to its page, which says the Resume was interrupted (AC-PAGE-01).
  const interrupted = run.handoff === "confirmed" ? cutOff === true : cutOff !== false && options.stoppedAudit && run.cause === "person_resume" && !run.launchRefusal && !run.spawnError;
  if (interrupted && !run.limitRefusal) run.interruptedBy ??= "kiln_stopped";
  writeSessionRecord(stateDirectory, session);
}

/** Whether Kiln's end cut off a person's Resume of an audit before it was known to have its message: the stop it was made from still stands. */
export const resumeCutOff = (run: SessionRun): boolean => run.interruptedBy === "kiln_stopped" && run.cause === "person_resume" && run.handoff !== "confirmed";

/** Whether a launch of Kiln's that was cut off ended with nothing sent, a person's Resume of an audit included. */
export const cutOffUnsent = (run: SessionRun): boolean => failedUnsent(run) || run.interruptedBy === "kiln_stopped" && run.handoff === "not_started";

/** Whether the agent had a prompt Kiln had begun to send, by what the agent itself saved. */
async function settleSentRun(stateDirectory: string, session: SessionRecord, index: number, configFolder: string): Promise<void> {
  const run = session.runs[index]!;
  if (session.agentId === "codex") { if (run.codex?.reconciliation === "settled") run.handoff = "confirmed"; }
  else if (session.agentId === "cursor") { if (run.cursor?.settled) run.handoff = "confirmed"; }
  else if (session.agentId === "antigravity") run.handoff = run.antigravity?.promptedAt ? "confirmed" : "unconfirmed_cleared";
  else await reconcileClaudeHandoff(stateDirectory, session, index, configFolder);
}

/** What an earlier Kiln's record of a run, which says nothing of its handoff, proves of it. Nothing is inferred from that silence. */
async function olderHandoff(stateDirectory: string, session: SessionRecord, index: number, configFolder: string): Promise<LaunchHandoff> {
  const run = session.runs[index]!;
  if (run.spawnError && run.pid === undefined) return "not_started";
  switch (session.agentId) {
    case "codex": return run.codex && !run.codex.dispatch ? "not_started" : "send_intent";
    case "cursor": return run.cursor?.inputAttemptedAt ? "send_intent" : "not_started";
    case "antigravity": return run.antigravity?.promptedAt ? "confirmed" : "not_started";
    default: return olderClaudeHandoff(stateDirectory, session, index, configFolder);
  }
}

/**
 * Whether an earlier Kiln sent Claude Code its prompt. That Kiln read the process's identity before
 * it wrote the prompt, so a new session whose identity was never read, with nothing of a
 * conversation anywhere, never had one. Anything less certain stays a prompt that may have arrived.
 */
async function olderClaudeHandoff(stateDirectory: string, session: SessionRecord, index: number, configFolder: string): Promise<LaunchHandoff> {
  const run = session.runs[index]!; const { live, control } = run;
  const configRoot = live?.configRoot ?? configFolder;
  if (control?.delivered || startedWorking(stateDirectory, session, index) || conversedSince(configRoot, session.sessionId, run.startedAt)) return "confirmed";
  if (run.cause !== "launch" || index > 0) return "send_intent";
  const saved = freshConversation(configRoot, session.sessionId, control?.promptDigest);
  if (saved === "taken") return "confirmed";
  if (saved !== "absent" || !live || control?.submitted || run.processStartTime !== undefined || eventsOfRun(stateDirectory, session, index).length) return "send_intent";
  let gate;
  try { gate = readGate(live.gateDirectory); } catch { return "send_intent"; }
  const clean = gate.target.sessionId === session.sessionId && gate.target.attemptId === live.attemptId && !gate.obstacle && !gate.held
    && !gate.tracked.length && !gate.processObservations?.length && !unsettled(gate).length && !Object.keys(gate.operations).length;
  return clean && await cleanupProblem(run) === undefined ? "not_started" : "send_intent";
}

/** A launch series Kiln made by itself and stopped in the middle of, with a launch left to make (Kiln Run It Again, "Continuation"). */
export interface CarriedSeries {
  /** The session whose launch ended before it began, and how many runs it had then. */
  session: SessionRecord;
  runs: number;
  /** Which launch the next one is. */
  launchTry: number;
  seriesId: string;
  cause: SessionRun["cause"];
  /** What its launches send. An earlier Kiln saved none, so only the digest of what the last one was sent is known, and not even that when its run was never saved. */
  pending?: PendingLaunch;
  promptDigest?: string;
  target?: string;
  /** Removes the saved copy of what its launches send. */
  remove(): void;
}

/** The first session of the series the latest run belongs to, beside which what it sends is saved. */
export function firstOfSeries(session: SessionRecord, seriesId: string, recordOf: (sessionId: string) => SessionRecord | undefined): SessionRecord {
  let first = session;
  for (let left = LAUNCH_TRIES - 1; left > 0 && first.relaunchOf?.reason === "ended_before_began"; left--) {
    const before = recordOf(first.relaunchOf.sessionId);
    if (!before?.runs.some(run => run.seriesId === seriesId)) break;
    first = before;
  }
  return first;
}

/** What a series' launches send, when the saved copy is whole and still this series' own. */
export function pendingOf(stateDirectory: string, first: SessionRecord, expected: { executionId: string; phaseKey: string; seriesId: string }): PendingLaunch | undefined {
  const pending = readPendingLaunch(stateDirectory, first);
  return pending && pending.executionId === expected.executionId && pending.phaseKey === expected.phaseKey && pending.seriesId === expected.seriesId
    && pending.agentId === (first.agentId ?? "claude_code") && pending.model === first.model && pending.effort === first.effort ? pending : undefined;
}

/** Whether an instruction's launch was sent to an agent's program, whatever came of it. */
export const launchDispatched = (receipt: Receipt): boolean => receipt.stage === "dispatching" && !receipt.message && receipt.instruction.action !== "message"
  && receipt.session_id !== undefined && receipt.phase_key !== undefined && receipt.attempt_id !== undefined;

/** The digest a run is given when nothing says what it was sent: an earlier Kiln's launch whose run was never saved. */
export const UNSAVED_PROMPT = createHash("sha256").update("").digest("hex");

/**
 * The run of a launch that was sent but whose run was never saved: every agent's run is saved before
 * its program starts, so none did (Kiln Run It Again, "At startup"). It counts as one launch.
 */
export function lostLaunch(receipt: Receipt, session: SessionRecord, pending: PendingLaunch | undefined): SessionRun {
  // Kiln reopens by itself a conversation a usage limit refused only at the end of that wait.
  const afterWait = receipt.source === "automatic" && session.runs.findLast(run => !failedUnsent(run))?.limitRefusal !== undefined;
  return {
    startedAt: receipt.updated_at, endedAt: receipt.updated_at, cause: pending?.cause ?? (!session.runs.length ? "launch" : afterWait ? "limit_resume" : "resume"), ...(pending?.note === undefined ? {} : { note: pending.note }),
    seriesId: receipt.series_id ?? receipt.attempt_id!, launchTry: receipt.launch_try ?? 1, handoff: "not_started", launchError: KILN_STOPPED_FIRST,
    control: { operationId: receipt.id, attemptId: receipt.attempt_id!, promptDigest: pending ? createHash("sha256").update(pending.prompt).digest("hex") : UNSAVED_PROMPT },
  };
}
