// What Exit Kiln and Ctrl+C say of each run they would stop (Kiln Home Status and Navigation
// AC-EXIT-02; Kiln Home Find Your Work AC-STOP-01): the exit page and the home's terminal share
// these words, so a run reads the same in both places.

/** A span in a phase row: "52m", "5h 38m". */
export function shortDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** An elapsed time beside "Started": "49 min", "1h 12m". */
export function elapsed(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  return minutes < 60 ? `${minutes} min` : shortDuration(minutes * 60_000);
}

/**
 * A run's line on an exit page and in the Ctrl+C question: what it is in the middle of and for how
 * long, or that Kiln can't read its state.
 *
 *   stopLine({ doing: { text: "Implementing phase 3", since } }, now)  // "Implementing phase 3 · 42 min on this step"
 */
export function stopLine(stop: { doing?: { text: string; since?: string }; unreadable?: true }, now?: Date): string {
  if (stop.unreadable) return "Kiln can't read its state";
  if (!stop.doing) return now ? "Working" : "Last known: Working";
  if (!now) return `Last known: ${stop.doing.text}`;
  return stop.doing.since ? `${stop.doing.text} · ${elapsed(now.getTime() - Date.parse(stop.doing.since))} on this step` : stop.doing.text;
}
