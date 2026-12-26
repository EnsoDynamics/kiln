import { sameRecoveryTarget, type PhaseRecoveryTarget, type PhaseRecoveryView } from "../../../src/engine/phase-recovery.js";
import { resumePhase, type PageConfig } from "./api.js";

/** Unsent text and action feedback live for this page visit, never on disk or in a snapshot. */
export interface PhaseRecoveryPage {
  key: string;
  stoppedAt?: string | undefined;
  attemptKey?: string | undefined;
  draft: string;
  choice: boolean;
  unsent: boolean;
  pending?: "reply" | "resume" | "verify" | "advance" | "mark" | "carry" | "start" | "reopen";
  /** What a press was answered with, and the press it belongs beside. */
  feedback?: string;
  feedbackFrom?: PhaseRecoveryPage["pending"];
  /** The offer to go on without a fix that was pressed, kept while its rerun runs (waivers AC-WAIVE-06). */
  markOffer?: Extract<import("../../../src/engine/waivers.js").MarkCompleteOffer, { offered: true }>;
  /** What a refused press reported as changed (AC-WAIVE-04). */
  markChanges?: import("../../../src/engine/waivers.js").ItemChange[];
  markError?: string;
}

/**
 * The page state for a stop, by its recovery target or, where it has none, by when it stopped: the
 * same object while the stop stands, else a fresh one. A deferred refusal makes a new stop or hold without delivering the reply or starting a
 * turn, so only that exact attempt's draft is kept; another turn or session starts empty.
 *
 *   page = recoveryPageFor(page, stop.phaseRecovery, stop.stoppedAt);
 */
export function recoveryPageFor(page: PhaseRecoveryPage, recovery: Pick<PhaseRecoveryView, "target" | "attemptStartedAt"> | undefined, stoppedAt?: string): PhaseRecoveryPage {
  const target = recovery?.target;
  const key = target ? JSON.stringify(target) : stoppedAt;
  if (!key || key === page.key) return page;
  // The same stop, once Kiln has read whether it can be resumed: what was typed stays.
  if (stoppedAt !== undefined && stoppedAt === page.stoppedAt && (!target || page.key === stoppedAt)) { if (target) page.key = key; return page; }
  const attemptKey = target && recovery?.attemptStartedAt ? JSON.stringify([target.executionId, target.phaseKey, target.sessionId, recovery.attemptStartedAt]) : undefined;
  const draft = attemptKey && attemptKey === page.attemptKey ? page.draft : "";
  return { key, stoppedAt: stoppedAt ?? target?.stoppedAt, attemptKey, draft, choice: false, unsent: !!draft };
}

/** What Kiln answered the presses `from`, unless the card already says why its check couldn't finish. */
export function feedbackOf(page: PhaseRecoveryPage, found: { unfinished?: { reason: string } }, ...from: PhaseRecoveryPage["pending"][]): string | undefined {
  return page.feedback !== found.unfinished?.reason && from.includes(page.feedbackFrom) ? page.feedback : undefined;
}

/**
 * Resume on paused work, from its card or its session's page: the takeover hand-back, with the note as
 * its reply when it has text (PAUSE-007). `standing` gives the stop's target once the answer is in, so
 * an answer about a stop that has moved on is dropped.
 */
export async function resumePaused(config: PageConfig, page: PhaseRecoveryPage, target: PhaseRecoveryTarget, standing: () => PhaseRecoveryTarget | undefined): Promise<void> {
  const note = page.draft.trim() ? page.draft : undefined;
  page.pending = note ? "reply" : "resume"; delete page.feedback; page.feedbackFrom = page.pending;
  const answer = await resumePhase(config, target, note);
  delete page.pending;
  if (!sameRecoveryTarget(standing(), target)) return;
  if (!answer.ok) { page.feedback = answer.reason; page.unsent = !!page.draft; return; }
  if (answer.outcome === "already_complete") { page.choice = true; page.unsent = !!page.draft; }
  else if (answer.outcome === "resume_requested") page.feedback = "Resume requested. Kiln is checking launch readiness; reply delivery is not yet confirmed.";
}
