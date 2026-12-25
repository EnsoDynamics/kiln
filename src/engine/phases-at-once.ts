// The words for how many phases build at once, with the time and tokens each number costs (Kiln
// Follow Your Run UI AC-SETTINGS-02, AC-PARALLEL-01, AC-START-04): the Settings tab, the button over
// the run's cards and the start card all say it with these. No Node imports: the page uses them too.

import type { ParallelEstimate, PhasesAtOnceEstimate } from "./parallel-estimate.js";

export type AtOnce = 1 | 2 | 3;
export interface AtOnceCard { value: AtOnce; name: string; time: string; /** The time is less than one after another takes. */ less: boolean; tokens: string }

/** The button over the cards, and the start card's summary: "Up to 2 phases at once". */
export const atOnceWords = (value: number): string => value > 1 ? `Up to ${value} phases at once` : "One phase at a time";

const SHARE: Record<number, string> = { 2: "half the time", 3: "a third of the time" };

function figures(estimate: ParallelEstimate, atBest: boolean): Pick<AtOnceCard, "time" | "less" | "tokens"> {
  if (atBest) return { time: `As little as ${SHARE[estimate.groups.flat().length / estimate.groups.length]!}`, less: true, tokens: `Up to ${estimate.tokenIncrease}% more tokens` };
  const less = estimate.time !== "No change";
  return { time: less && !estimate.time.endsWith("time") ? `${estimate.time} time` : estimate.time, less, tokens: estimate.tokenIncrease ? `About ${estimate.tokenIncrease}% more tokens` : "No extra tokens" };
}

/**
 * The three choices with what each saves and costs.
 *
 *   atOnceCards(snapshot.estimates)[1]  // { value: 2, name: "Up to 2 at once", time: "A third less time", less: true, tokens: "About 4% more tokens" }
 */
export function atOnceCards(estimates: PhasesAtOnceEstimate): AtOnceCard[] {
  const atBest = estimates.basis === "at_best";
  return [
    { value: 1, name: "One at a time", time: "One after another", less: false, tokens: "No extra tokens" },
    ...([2, 3] as const).map(value => ({ value, name: `Up to ${value} at once`, ...figures(estimates[value], atBest) })),
  ];
}
