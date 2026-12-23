/** The line a stop's page and a preflight's reason add when Kiln launched more than once (Kiln Run It Again AC-RETRY-03). */
export const triedAgain = (launches: number): string => `Kiln tried again by itself: ${launches} launches ended before they began.`;
