// What a worktree holds uncommitted, in the words a failed Everything committed check says it (PRD AC-STOP-03).

import { gitError, runGit, type GitContext } from "./git-reads.js";
import { joinNames } from "./worktree-setup.js";

/** How many files, or folders of new files, are named before "and N more". */
const NAMED = 3;

/** One thing named: a file, or a folder of new files by its path with a trailing slash. */
interface Named { path: string; files: number }

const counted = (count: number, what: string) => `${count} ${what}${count === 1 ? "" : "s"}`;

/** A name with a line break or an escape sequence in it is quoted, so it can't act on the terminal it is printed in. */
const shown = (path: string) => /\p{Cc}/u.test(path) ? JSON.stringify(path).replace(/\p{Cc}/gu, one => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`) : path;

/** " (a.ts, b.ts, c.ts and 2 more)", or " in .remotion/" when one folder holds them all. */
function named(items: Named[]): string {
  if (items.length === 1 && items[0]!.files > 1) return ` in ${shown(items[0]!.path)}`;
  const words = items.slice(0, NAMED).map(item => item.files > 1 ? `${item.files} in ${shown(item.path)}` : shown(item.path));
  const rest = items.slice(NAMED).reduce((sum, item) => sum + item.files, 0);
  return ` (${rest > 0 ? `${words.join(", ")} and ${rest} more` : joinNames(words)})`;
}

/** New files with each folder the last commit lacks as one item, folders first; a folder's only file goes by its own name. */
function byNewFolder(files: string[], committedFolders: ReadonlySet<string>): Named[] {
  const groups = new Map<string, string[]>();
  for (const file of files) {
    let end = file.indexOf("/");
    while (end !== -1 && committedFolders.has(file.slice(0, end))) end = file.indexOf("/", end + 1);
    const key = end === -1 ? file : file.slice(0, end + 1);
    const held = groups.get(key);
    if (held) held.push(file); else groups.set(key, [file]);
  }
  const items = [...groups].map(([path, held]) => held.length > 1 ? { path, files: held.length } : { path: held[0]!, files: 1 });
  return [...items.filter(item => item.files > 1), ...items.filter(item => item.files === 1)];
}

/**
 * The files a worktree holds uncommitted, new ones apart from changed ones; no fact when there are none.
 *
 *   await uncommittedFact(git, main, worktree)  // { fact: "18 new files in .remotion/, not committed" }
 *   // { fact: "1 changed file (README.md) and 3 new files (2 in drafts/ and notes.txt), not committed" }
 *
 * Git runs from `cwd` and reaches the worktree with `-C`, so a missing worktree is git's own error.
 */
export async function uncommittedFact(git: GitContext, cwd: string, worktree: string): Promise<{ fact?: string } | { error: string }> {
  // A read never takes the index lock, so it can't make a catch-up's fast-forward fail (run restart AC-CURRENT-01).
  const read = (...args: string[]) => runGit(git, cwd, ["-C", worktree, "--no-optional-locks", ...args]);
  const status = await read("status", "--porcelain", "-z", "--untracked-files=all");
  if (status.exitCode !== 0) return { error: gitError(status) };
  const changed: string[] = [];
  const added: string[] = [];
  const fields = status.stdout.split("\0");
  for (let at = 0; at < fields.length; at++) {
    const entry = fields[at]!;
    if (entry === "") continue;
    const code = entry.slice(0, 2);
    // A rename or copy is followed by its old path as a field of its own.
    if (/[RC]/.test(code)) at++;
    (/^(\?\?|A[ MD]| A)$/.test(code) ? added : changed).push(entry.slice(3));
  }
  if (changed.length + added.length === 0) return {};
  // Git lists staged new files ahead of the rest. By path, staging one leaves the words as they were, which Mark done anyway compares.
  changed.sort();
  added.sort();
  const groups: string[] = [];
  if (changed.length > 0) groups.push(counted(changed.length, "changed file") + named(changed.map(path => ({ path, files: 1 }))));
  if (added.length > 0) {
    const folders = await read("ls-tree", "-r", "-d", "-z", "--name-only", "HEAD");
    if (folders.exitCode !== 0) return { error: gitError(folders) };
    // Git lists a repository inside the worktree as one entry, its folder.
    groups.push(counted(added.length, added.every(path => path.endsWith("/")) ? "new folder" : "new file") + named(byNewFolder(added, new Set(folders.stdout.split("\0")))));
  }
  return { fact: `${groups.join(" and ")}, not committed` };
}
