import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cursorHome } from "../session/cursor-admission.js";

/** How long a holder may keep the lock before another Kiln takes it: past the longest a terminal is given to open its conversation. */
const STALE_MS = 120_000;

/**
 * Cursor CLI 2.0.13 creates no conversation for a terminal that starts while `agent usage` runs:
 * its background service exits during startup (measured 2026-12-08). Every Kiln on the machine
 * reading the same Cursor home therefore takes this lock for a usage read, and for a terminal's
 * start until its conversation opens. It returns the release, which may be called more than once.
 * `cancelled` ends the wait for another holder, as when the person presses Stop.
 *
 *   const release = await takeCursorCliLock(env);
 *   try { await runHelper(executable, ["usage", "--json"], …); } finally { release(); }
 */
export async function takeCursorCliLock(env: NodeJS.ProcessEnv, cancelled: () => boolean = () => false): Promise<() => void> {
  const lock = join(tmpdir(), "kiln-cursor-cli-" + createHash("sha256").update(resolve(cursorHome(env))).digest("hex").slice(0, 16) + ".lock");
  const token = process.pid + ":" + randomUUID();
  for (;;) {
    try {
      mkdirSync(lock);
      writeFileSync(join(lock, "owner"), token);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      // Renamed aside before it is removed, so of two waiters that judge it abandoned only one takes
      // it away; a lock taken in between is put back, since its owner is not the one judged abandoned.
      const stale = abandoned(lock);
      if (stale !== undefined) {
        const aside = lock + "." + token.replace(":", "-") + ".abandoned";
        try {
          renameSync(lock, aside);
          if (owner(aside) === stale) rmSync(aside, { recursive: true, force: true });
          else renameSync(aside, lock);
        } catch { /* Another waiter took it away first. */ }
      }
      if (cancelled()) throw new Error("Cancelled while waiting for another Cursor CLI start or usage read.", { cause: error });
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    try { if (readFileSync(join(lock, "owner"), "utf8") === token) rmSync(lock, { recursive: true, force: true }); } catch { /* Taken over as abandoned. */ }
  };
}

/** The token a lock's holder wrote, or "" while it has written none yet. */
function owner(lock: string): string {
  try { return readFileSync(join(lock, "owner"), "utf8"); } catch { return ""; }
}

/** The owner of a lock whose holder process is gone, or that has been held past any start or read; undefined for a live one. */
function abandoned(lock: string): string | undefined {
  try {
    const holder = owner(lock);
    if (Date.now() - statSync(lock).mtimeMs > STALE_MS) return holder;
    const pid = Number(holder.split(":")[0]);
    if (!Number.isSafeInteger(pid) || pid <= 0) return;
    try { process.kill(pid, 0); return; } catch (error) { return (error as NodeJS.ErrnoException).code === "ESRCH" ? holder : undefined; }
  } catch { return; }
}
