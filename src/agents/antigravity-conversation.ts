// Where Antigravity CLI keeps a saved conversation (Kiln Antigravity CLI technical design,
// "Whether the conversation still exists"). Kiln only checks that the file is there: it never
// opens or reads it, as for Cursor CLI's saved conversation (AC-RUN-04). The same holds for the
// lock `agy` keeps on a conversation open in a terminal ("Two controllers"): Kiln asks which
// processes have it open and never opens, locks or removes it.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { OwnershipError } from "../live/ownership.js";
import { runHelper } from "../platform/helper-process.js";

/** Where Antigravity CLI keeps its conversations and locks: `~/.gemini/antigravity-cli`. */
export const antigravityFolder = (env: NodeJS.ProcessEnv): string => join(env.HOME ?? env.USERPROFILE ?? homedir(), ".gemini", "antigravity-cli");

/**
 * The file `agy` keeps a conversation in, under the home folder the session's environment names.
 *
 *   antigravityConversationFile(env, "5f0c2a9e-…")  // "<home>/.gemini/antigravity-cli/conversations/5f0c2a9e-….db"
 */
export function antigravityConversationFile(env: NodeJS.ProcessEnv, conversationId: string): string {
  return join(antigravityFolder(env), "conversations", `${conversationId}.db`);
}

/** Whether Antigravity CLI still has the conversation, so it can be reopened. */
export function antigravityConversationExists(env: NodeJS.ProcessEnv, conversationId: string): boolean {
  return existsSync(antigravityConversationFile(env, conversationId));
}

/**
 * The lock a terminal session keeps open on a conversation. `agy` leaves the empty file behind
 * when it exits, so the file alone means nothing: only a process holding it open does.
 *
 *   antigravityPresenceLock(env, "5f0c2a9e-…")  // "<home>/.gemini/antigravity-cli/presence/5f0c2a9e-….lock"
 */
export function antigravityPresenceLock(env: NodeJS.ProcessEnv, conversationId: string): string {
  return join(antigravityFolder(env), "presence", `${conversationId}.lock`);
}

export const ANTIGRAVITY_TERMINAL_IN_USE = "Exit Antigravity CLI, then press Resume.";
export const ANTIGRAVITY_OWNERSHIP_UNKNOWN = "Cannot check whether another terminal owns this Antigravity CLI conversation.";

/**
 * Whether a command line is the installed program with this conversation open, named by any of
 * `--conversation`, `--resume` or `-r`. Homebrew's runs as `antigravity`.
 *
 *   antigravityOwns("agy --conversation 5f0c… --model gemini-4-neon-high", "5f0c…")   // true
 *   antigravityOwns("/opt/homebrew/bin/antigravity -r 5f0c…", "5f0c…")                // true
 *   antigravityOwns("agy acp --add-dir /work", "5f0c…")                               // false
 *   antigravityOwns("tmux new-session agy --resume 5f0c…", "5f0c…")                   // false
 */
export function antigravityOwns(command: string, conversationId: string): boolean {
  const id = conversationId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return /^(?:\S*\/)?(?:agy|antigravity)(?:\s|$)/.test(command) && new RegExp(`(?:^|\\s)(?:--conversation|--resume|-r)(?:=|\\s+)${id}(?:\\s|$)`).test(command);
}

/**
 * Two controllers never drive one conversation (AC-CTRL-03): before Kiln reopens a conversation it
 * looks for it in a terminal, by a process holding Antigravity's lock on it or a process of the
 * installed program whose arguments name it. Kiln's own `agy acp` sessions take no lock and name
 * no conversation. On macOS only; elsewhere Kiln can't see a terminal and doesn't check.
 *
 * Throws `terminal_in_use` when one has it open, and `ownership_unknown` when the check can't
 * decide: `ps` failed, or `lsof` gave anything other than process IDs with exit 0 (held) or exit 1
 * with no output (nobody).
 */
export async function requireNoAntigravityTerminal(env: NodeJS.ProcessEnv, conversationId: string, tools: { ps?: string; lsof?: string; platform?: NodeJS.Platform } = {}): Promise<void> {
  if ((tools.platform ?? process.platform) !== "darwin") return;
  const unknown = () => new OwnershipError("ownership_unknown", ANTIGRAVITY_OWNERSHIP_UNKNOWN);
  const inUse = () => new OwnershipError("terminal_in_use", ANTIGRAVITY_TERMINAL_IN_USE);
  // A missing file means nobody holds it; lsof is asked only about a file that exists.
  const lock = antigravityPresenceLock(env, conversationId);
  if (existsSync(lock)) {
    const holders = await runHelper(tools.lsof ?? "/usr/sbin/lsof", ["-t", lock], { cwd: process.cwd(), timeoutMs: 5000 });
    const output = holders.stdout.trim();
    if (holders.failure) throw unknown();
    if (holders.exitCode === 0 && /^\d+(?:\s+\d+)*$/.test(output)) throw inUse();
    if (!(holders.exitCode === 1 && output === "" && holders.stderr.trim() === "")) throw unknown();
  }
  // The full command line: macOS shortens `comm` to sixteen characters of the executable's path.
  const inventory = await runHelper(tools.ps ?? "/bin/ps", ["-ww", "-axo", "uid=,command="], { cwd: process.cwd(), timeoutMs: 5000 });
  if (inventory.exitCode !== 0 || inventory.failure) throw unknown();
  if (inventory.stdout.split("\n").some(line => {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line);
    return match && Number(match[1]) === process.getuid?.() && antigravityOwns(match[2]!, conversationId);
  })) throw inUse();
}
