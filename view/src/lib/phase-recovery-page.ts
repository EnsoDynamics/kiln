import type { PhaseRecoveryView } from "../../../src/engine/phase-recovery.js";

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
