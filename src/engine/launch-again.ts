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
 * limit, a sign-in, a refused model or setting and an interruption each have an answer of their own.
 */
export function endedBeforeItBegan(run: SessionRun): boolean {
  return run.endedAt !== undefined && run.handoff === "not_started" && !run.interruptedBy && !run.cleanupUnresolved
    && !run.limitRefusal && !run.preWorkRefusal && !run.launchRefusal && !run.codex?.verificationFailure && run.spawnError?.code !== "CODEX_PREFLIGHT";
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
 * (AC-RETRY-02): earlier runs of the same conversation, and the records a new session followed.
 *
 *   earlierLaunches(session, id => engine.sessionRecord(key, id))
 *   // [{ at: "2026-12-22T14:03:16.000Z", found: "Claude Code ended before Kiln sent it anything." }]
 */
export function earlierLaunches(session: SessionRecord, recordOf: (sessionId: string) => SessionRecord | undefined): EarlierLaunch[] {
  return session.runs.flatMap((run, index) => {
    if (run.seriesId === undefined || (run.launchTry ?? 1) < 2 || run.handoff !== "confirmed") return [];
    const inSeries = (one: SessionRun) => one.seriesId === run.seriesId && one.launchTry! < run.launchTry!;
    const found = session.runs.slice(0, index).filter(inSeries);
    let from: SessionRecord | undefined = session;
    for (let left = LAUNCH_TRIES - 1; left > 0 && from?.relaunchOf?.reason === "ended_before_began"; left--) {
      from = recordOf(from.relaunchOf.sessionId);
      found.unshift(...(from?.runs.filter(inSeries) ?? []));
    }
    return found.map(one => ({ at: one.endedAt ?? one.startedAt, found: launchFound(one) }));
  });
}

/** What Kiln found on the last launch of a series and, when there was more than one, that it tried again. */
export function lastLaunchFound(run: SessionRun): string {
  const found = launchFound(run);
  return (run.launchTry ?? 1) > 1 ? `${found}${/[.!?]$/.test(found) ? "" : "."} ${triedAgain(run.launchTry!)}` : found;
}
