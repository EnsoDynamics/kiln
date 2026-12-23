// What the choice of how many phases to build at once says (Kiln Follow Your Run UI AC-SETTINGS-02,
// AC-SETTINGS-03, AC-PARALLEL-01): each number's time and tokens, which phases would run together,
// and what the figures were worked out from. The Settings tab and the button over the run's cards
// draw it with these.

import type { PhasesAtOnceEstimate } from "../../../src/engine/parallel-estimate.js";
import { joinAnd } from "./documents-found.js";

export { atOnceCards, atOnceWords, type AtOnce, type AtOnceCard } from "../../../src/engine/phases-at-once.js";
import type { AtOnce } from "../../../src/engine/phases-at-once.js";

const phases = (ids: readonly string[]): string => `${ids.length === 1 ? "phase" : "phases"} ${joinAnd([...ids])}`;

/** The order the diagram draws, with 2 or 3 chosen and the PRD's own phases known. */
export function atOnceRounds(estimates: PhasesAtOnceEstimate, value: AtOnce): string[][] {
  return value === 1 || estimates.basis === "at_best" ? [] : estimates[value].groups;
}

/** The diagram in words: "phases 5 and 6 together, then phase 7". */
export const roundsLabel = (rounds: readonly string[][]): string => rounds.map(ids => `${phases(ids)}${ids.length > 1 ? " together" : ""}`).join(", then ");

const NOT_COUNTED = "The audits and the merge aren’t counted.";
const SOONER = "More at once also reaches a usage limit sooner.";

/** What the figures were worked out from; `started` once any phase has. */
export function atOnceNote(estimates: PhasesAtOnceEstimate, started: boolean): string {
  if (estimates.basis === "at_best") return `At best, in a plan of six phases that can all run together. Many plans can’t run any together. ${NOT_COUNTED} This PRD’s own figures show here once its phases are planned.`;
  const { carryingOn } = estimates;
  const from = estimates.basis === "whole_plan" || !started ? "Worked out from this plan."
    : `For the phases that haven’t started${carryingOn.length ? `; ${phases(carryingOn)} ${carryingOn.length === 1 ? "carries" : "carry"} on` : ""}.`;
  return `${from} ${NOT_COUNTED} ${SOONER}`;
}
