// The figures Kiln shows from a provider's usage report, which can carry many decimal places.

/**
 * A usage percent as a whole number, rounded down. Every limit it is compared with (a fallback
 * threshold, the 80% mark, 100%) is a whole number, so rounding down never changes which side of
 * one a reading falls on, and a limit never reads as reached before it is.
 *
 *   wholePercent(8.654742547425474)  // 8
 *   wholePercent(94.9)               // 94
 */
export const wholePercent = (percent: number): number => Math.floor(percent);

/**
 * A credit balance to the nearest whole credit, for display only.
 *
 *   creditWords("58905.6489265000")  // "58,906"
 *   creditWords("0.4")               // "under 1"
 */
export function creditWords(balance: string): string {
  const credits = Number(balance);
  return credits > 0 && credits < 1 ? "under 1" : Math.round(credits).toLocaleString("en-US");
}
