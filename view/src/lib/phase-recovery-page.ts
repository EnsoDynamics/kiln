import { sameRecoveryTarget, type PhaseRecoveryTarget, type PhaseRecoveryView } from "../../../src/engine/phase-recovery.js";
import { resumePhase, type PageConfig } from "./api.js";

/** Unsent text and action feedback live for this page visit, never on disk or in a snapshot. */
export interface PhaseRecoveryPage {
  key: string;
  attemptKey?: string | undefined;
  draft: string;
  choice: boolean;
  unsent: boolean;
  pending?: "reply" | "resume" | "verify" | "advance" | "mark" | "carry" | "start" | "reopen";
  feedback?: string;
  feedbackControl?: "reply" | "resume";
  /** The Mark complete offer pressed, kept while its rerun runs (waivers AC-WAIVE-06). */
  markOffer?: Extract<import("../../../src/engine/waivers.js").MarkCompleteOffer, { offered: true }>;
  /** What a refused Mark complete reported as changed (AC-WAIVE-04). */
  markChanges?: import("../../../src/engine/waivers.js").ItemChange[];
  markError?: string;
  /** A Check again on this page reported the activity still unfinished. */
  rechecked?: boolean;
}

/**
 * The page state for a stop's recovery target: the same object while the target stands, else a
 * fresh one. A deferred refusal makes a new stop or hold without delivering the reply or starting a
 * turn, so only that exact attempt's draft is kept; another turn or session starts empty.
 *
 *   page = recoveryPageFor(page, snapshot.needsYou?.phaseRecovery);
 */
export function recoveryPageFor(page: PhaseRecoveryPage, recovery: Pick<PhaseRecoveryView, "target" | "attemptStartedAt"> | undefined): PhaseRecoveryPage {
  const target = recovery?.target;
  const key = target ? JSON.stringify(target) : undefined;
  if (!key || key === page.key) return page;
  const attemptKey = target && recovery?.attemptStartedAt ? JSON.stringify([target.executionId, target.phaseKey, target.sessionId, recovery.attemptStartedAt]) : undefined;
  const draft = attemptKey && attemptKey === page.attemptKey ? page.draft : "";
  return { key, attemptKey, draft, choice: false, unsent: !!draft };
}

/**
 * Resume on paused work, from its card or its session's page: the takeover hand-back, with the note as
 * its reply when it has text (PAUSE-007). `standing` gives the stop's target once the answer is in, so
 * an answer about a stop that has moved on is dropped.
 */
export async function resumePaused(config: PageConfig, page: PhaseRecoveryPage, target: PhaseRecoveryTarget, standing: () => PhaseRecoveryTarget | undefined): Promise<void> {
  const note = page.draft.trim() ? page.draft : undefined;
  page.pending = note ? "reply" : "resume"; delete page.feedback;
  const answer = await resumePhase(config, target, note);
  delete page.pending;
  if (!sameRecoveryTarget(standing(), target)) return;
  if (!answer.ok) { page.feedback = answer.reason; page.unsent = !!page.draft; return; }
  if (answer.outcome === "already_complete") { page.choice = true; page.unsent = !!page.draft; }
  else if (answer.outcome === "resume_requested") page.feedback = "Resume requested. Kiln is checking launch readiness; reply delivery is not yet confirmed.";
}
