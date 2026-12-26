// How a session's runner learns that its process has ended (Kiln Run It Again technical design,
// "The process watch"). The child's close event is the usual way, and it doesn't come while a
// program the session started still holds the session's output open.

import type { ChildProcess } from "node:child_process";

/** How the output left by a process that has exited is read: a look every `everyMs`, until `quiet` looks in a row find nothing more, and `most` looks at the longest. */
export const OUTPUT_DRAIN = { everyMs: 250, quiet: 4, most: 40 };

/** Resolves once an exited child's output has gone quiet. Counted in looks, not in time: after a busy spell the first look comes before the output that waited. */
export function outputDrained(child: ChildProcess, drain = OUTPUT_DRAIN): Promise<void> {
  return new Promise(resolve => {
    // The close event says the rest of the output has come.
    child.once("close", () => { clearInterval(timer); resolve(); });
    let looks = 0, quiet = 0;
    const heard = () => { quiet = 0; };
    child.stdout?.on("data", heard); child.stderr?.on("data", heard);
    const timer = setInterval(() => {
      if (++quiet < drain.quiet && ++looks < drain.most) return;
      clearInterval(timer);
      resolve();
    }, drain.everyMs);
  });
}

export interface ChildEnd {
  /** Resolves once the process has ended and its output is read, with its exit code and signal. */
  closed: Promise<[number | null, NodeJS.Signals | null]>;
  /** The process is gone: what is left of its output is read for a bounded time, then `closed` resolves whether or not a close event comes. */
  gone: () => void;
}

/**
 * Follows a child to its end. Its own exit event starts the bounded read of what output is left;
 * `gone` starts it for a caller that found the process gone some other way.
 *
 *   const end = childEnd(child);
 *   const [code, signal] = await end.closed;
 */
export function childEnd(child: ChildProcess, drain = OUTPUT_DRAIN): ChildEnd {
  let ending = false;
  let gone!: () => void;
  const closed = new Promise<[number | null, NodeJS.Signals | null]>(resolve => {
    child.once("close", (code, signal) => { ending = true; resolve([code, signal]); });
    gone = () => {
      if (ending) return;
      ending = true;
      void outputDrained(child, drain).then(() => { child.stdout?.destroy(); child.stderr?.destroy(); resolve([child.exitCode, child.signalCode]); });
    };
    child.once("exit", gone);
  });
  return { closed, gone };
}
