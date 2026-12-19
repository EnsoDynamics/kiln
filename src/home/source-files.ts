// The files under source-material/ and docs/ on disk whose saves Git has no commit for (Kiln Home Find Your Work
// AC-RECENT-01, AC-FACTS-01): the scan dates a line by them, and the home's fingerprint notices each save.

import { statSync } from "node:fs";
import { join } from "node:path";
import { text } from "../requirements/commit-reads.js";
import type { GitContext } from "../engine/git-reads.js";

/**
 * Each file under `paths` in a worktree with changes Git has no commit for, deleted ones included, and its two status letters.
 *
 *   await uncommittedFiles(git, repo, ["source-material"])  // [{ status: "??", file: "source-material/returns/returns-brief.md" }]
 */
export async function uncommittedFiles(git: GitContext, worktree: string, paths: string[]): Promise<{ status: string; file: string }[]> {
  const entries = ((await text(git, worktree, ["--literal-pathspecs", "status", "--porcelain", "-z", "--untracked-files=all", "--", ...paths])) ?? "").split("\0");
  const files: { status: string; file: string }[] = [];
  // Each entry is "XY path"; a rename or copy is followed by its old path, with no status of its own.
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index]!;
    if (!entry) continue;
    if (/^[RC]/.test(entry)) index++;
    files.push({ status: entry.slice(0, 2), file: entry.slice(3) });
  }
  return files;
}

/** Every file Git ignores under these pathspecs in a worktree. */
export const ignoredFiles = async (git: GitContext, worktree: string, paths: string[]): Promise<string[]> =>
  ((await text(git, worktree, ["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--", ...paths])) ?? "").split("\0").filter(Boolean);

/**
 * The files Git ignores in each folder listed from a file Git ignores. `listedFrom` are pathspecs of the files or folders
 * Kiln lists a folder by. An ignored file beside a committed brief, such as `.DS_Store`, is in none of them.
 *
 *   await ignoredMaterial(git, repo, ["source-material/returns/returns-brief.md"])
 *   // ["source-material/returns/returns-brief.md", "source-material/returns/mockup.html"]
 */
export async function ignoredMaterial(git: GitContext, worktree: string, listedFrom: string[]): Promise<string[]> {
  if (!listedFrom.length) return [];
  const folders = new Set((await ignoredFiles(git, worktree, listedFrom)).map(file => file.split("/").slice(0, file.startsWith("docs/") ? 3 : 2).join("/")));
  return folders.size ? ignoredFiles(git, worktree, [...folders].map(folder => `:(literal)${folder}/`)) : [];
}

/** Every file a source line can be listed from, as pathspecs. */
export const LISTING_FILES = ["source-material/*/*-brief.md", "source-material/*/*-requirements-intake.md", "source-material/*/received/**", "docs/initiatives/*/*-initiative-prds.md"].map(glob => `:(glob)${glob}`);

/** When each file was last saved, in milliseconds; a deleted one has no time of its own. */
export function savedTimes(worktree: string, files: string[]): number[] {
  return files.flatMap(file => { try { return [statSync(join(worktree, file)).mtimeMs]; } catch { return []; } });
}
