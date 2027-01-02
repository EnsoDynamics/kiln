// Launching a session again when it ended before it had its work (Kiln Run It Again technical
// design, "Launching Again"): which ended launch may be made again, how long Kiln waits first, and
// what an earlier launch leaves for the session's details and the last launch's stop.

import type { Lane } from "./lane.js";
import { triedAgain } from "./launch-wording.js";
import { LAUNCH_TRIES, type SessionRecord, type SessionRun } from "../state/records.js";

/** How long Kiln waits before a series' second launch, and before its third. */
export const LAUNCH_BACKOFF_MS: readonly [number, number] = [5_000, 15_000];

/**
 * Whether a launch ended before it began (AC-RETRY-01): nothing of the prompt reached the agent,
 * nothing it started is left running, and neither a person nor the agent itself is why. A usage
 * limit, a sign-in, a refused model or setting and a requested interruption each have an answer of their own.
 */
export const endedBeforeItBegan = (run: SessionRun): boolean => failedUnsent(run) && leftRunning(run) === undefined;

/** The same of a launch whatever it left running, which Kiln waits to see gone before it makes another ("The series"). */
export function failedUnsent(run: SessionRun): boolean {
  return run.endedAt !== undefined && run.handoff === "not_started" && (!run.interruptedBy || run.interruptedBy === "sleep")
    && !run.limitRefusal && !run.preWorkRefusal && !run.launchRefusal && !run.codex?.verificationFailure && run.spawnError?.code !== "CODEX_PREFLIGHT";
}

/**
 * What an ended launch left running, or may have, by its run's own record: a process that outlasted
 * its cleanup, or one Kiln couldn't account for. Undefined once nothing is.
 *
 *   leftRunning(run)  // "Process 4242, which Kiln started for this launch, is still running or has left processes running. …"
 */
export function leftRunning({ cleanupUnresolved, cleanupUnread, codex, cursor, antigravity }: SessionRun): string | undefined {
  const left = cleanupUnresolved ?? cursor?.cleanupFailure ?? antigravity?.cleanupFailure
    ?? (codex && codex.cleanup !== "tracked_processes_stopped" ? `Codex cleanup unresolved: ${codex.cleanupFailure ?? "tracked process cleanup is unknown"}` : undefined);
  return left !== undefined && cleanupUnread ? `${left}${/[.!?]$/.test(left) ? "" : "."} Kiln keeps looking by itself, and checks this again once the computer's process list can be read.` : left;
}

/**
 * The launches being made for one activity, from the first one's start until the agent has its work
 * or Kiln stops trying (Kiln Run It Again, "The series"). Kept in memory; each launch's own facts are
 * on its run.
 */
export interface LaunchesUnderWay {
  phaseKey: string;
  launchTry: number;
  /** The first launch's attempt ID. */
  seriesId?: string;
  /** What the first launch sent, with what Kiln added to it. */
  prompt?: string;
  tell?: Lane["pendingTell"];
  /** A person or a program asked for this launch, so nothing but that instruction carries it on. */
  caller?: boolean;
  /** The launch just made ended before it began, and another may follow. */
  again?: boolean;
  /** An exit or the run's Pause now holds the next launch. */
  held?: boolean;
  /** What the launch just made left running, which Kiln waits to see gone before it makes the next. */
  leftover?: string;
  /** Removes the saved copy of what the launch sends. */
  removePending?: () => void;
}

/** Whether a series has a launch left after this one. */
export const launchesLeft = (launchTry: number): boolean => launchTry < LAUNCH_TRIES;

/** One launch of a session that ended before the launch that began it. */
export interface EarlierLaunch { at: string; found: string }

/** What Kiln found when a launch ended before it began, in one text. */
export const launchFound = (run: SessionRun): string => run.launchError ?? run.spawnError?.message ?? "The session ended before it began.";

/**
 * The launches Kiln made before each run of a session that began, in the order they were made
 * (AC-RETRY-02): earlier runs of the same conversation, and those of the sessions a new one followed.
 *
 *   earlierLaunches(session, id => engine.sessionRecord(key, id))
 *   // [{ at: "2026-12-22T14:03:16.000Z", found: "Claude Code ended before Kiln sent it anything." }]
 */
export function earlierLaunches(session: SessionRecord, recordOf: (sessionId: string) => SessionRecord | undefined): EarlierLaunch[] {
  return session.runs.flatMap((run, index) => {
    if (run.handoff !== "confirmed") return [];
    // A billing hold can separate two runs of the same reopen into different series.
    // End the search at the preceding conversation or refusal, and list each failed run once.
    const prior = session.runs.slice(0, index);
    const found = index === 0 ? launchesBefore(session, recordOf) : prior.slice(prior.findLastIndex(one => !failedUnsent(one)) + 1);
    return found.map(one => ({ at: one.endedAt ?? one.startedAt, found: launchFound(one) }));
  });
}

/**
 * The launches that ended before they began ahead of a new session's first, back to where its step
 * was started: made again on the same choice, or moved to the next one when a choice was refused.
 * The refused launch itself is left out, since it didn't end before it began.
 */
function launchesBefore(session: SessionRecord, recordOf: (sessionId: string) => SessionRecord | undefined): SessionRun[] {
  const found: SessionRun[] = []; const seen = new Set([session.sessionId]);
  for (let link = session.relaunchOf; (link?.reason === "ended_before_began" || link?.reason === "next_slot") && !seen.has(link.sessionId);) {
    seen.add(link.sessionId);
    const before = recordOf(link.sessionId);
    found.unshift(...(before?.runs.slice(0, link.run + 1).filter(failedUnsent) ?? []));
    link = before?.relaunchOf;
  }
  return found;
}

/** What Kiln found on the last launch of a series and, when there was more than one, that it tried again. */
export function lastLaunchFound(run: SessionRun): string {
  const found = launchFound(run);
  return (run.launchTry ?? 1) > 1 ? `${found}${/[.!?]$/.test(found) ? "" : "."} ${triedAgain(run.launchTry!)}` : found;
}
