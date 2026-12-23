// The private files a new terminal session is told to read (Kiln Follow Your Run UI AC-STOP-02,
// technical design "A New Session's Instructions"): one for each piece of work or stop, in the PRD's
// private state folder and never in the repository, so a reset removes them with the rest.

import { randomBytes } from "node:crypto";
import { existsSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensurePrivateDirectory } from "../state/state-files.js";

const FOLDER = "terminal-sessions";

export class SessionInstructions {
  /** What each file held when this Kiln last wrote it, so a page drawn again writes nothing. */
  private readonly written = new Map<string, string>();

  /** `ended`: once this Kiln is letting go of the PRD, as after a reset, nothing is written any more. */
  constructor(private readonly stateDirectory: () => string, private readonly ended: () => boolean) {}

  /**
   * Puts `text` in the file for `key` and gives its path, or why it couldn't be written.
   *
   *   instructions.place("3", "# Phase 3 stopped…")  // { path: "/home/me/.kiln/prds/…/terminal-sessions/3.md" }
   */
  place(key: string, text: string): { path: string } | { problem: string } {
    const folder = join(this.stateDirectory(), FOLDER);
    const path = join(folder, `${key.replace(/[^A-Za-z0-9._-]/g, "-")}.md`);
    const body = `${text.trimEnd()}\n`;
    if (this.written.get(path) === body && existsSync(path)) return { path };
    if (this.ended()) return { problem: "Kiln is closing, so it can’t prepare a new session." };
    const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      ensurePrivateDirectory(folder);
      writeFileSync(temporary, body, { mode: 0o600 });
      renameSync(temporary, path);
    } catch (error) {
      if (existsSync(temporary)) rmSync(temporary);
      return { problem: `Kiln couldn’t write the file that tells a new session where this stands: ${(error as Error).message}` };
    }
    this.written.set(path, body);
    return { path };
  }
}
