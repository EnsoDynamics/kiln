/** The line a stop's page and a preflight's reason add when Kiln launched more than once (Kiln Run It Again AC-RETRY-03). */
export const triedAgain = (launches: number): string => `Kiln tried again by itself: ${launches} launches ended before they began.`;

const SMALL_NUMBERS = ["no", "one", "two", "three", "four", "five"];

/**
 * What a stopped audit's card says when the latest launch never began, from how many launches ended this way.
 *
 *   neverBeganLine(3)  // "The session ended before it began the audit, and so did the two Kiln started after it. Nothing was lost."
 */
export function neverBeganLine(launches: number): string {
  const later = launches - 1;
  const rest = later < 1 ? "" : later === 1 ? ", and so did the one Kiln started after it" : `, and so did the ${SMALL_NUMBERS[later] ?? later} Kiln started after it`;
  return `The session ended before it began the audit${rest}. Nothing was lost.`;
}
