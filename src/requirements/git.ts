import { posix } from "node:path";
import { gitError, runGit, type GitContext } from "../engine/git-reads.js";

export function validPrdDirectory(path: unknown): path is string {
  return typeof path === "string" && /^docs\/(?:prds|changes)\/[^/\\]+$/.test(path) && [...path].every(c => c.charCodeAt(0) >= 32) && ![".", ".."].includes(posix.basename(path));
}

export const prdFile = (directory: string) => `${directory}/${posix.basename(directory)}-prd.md`;
export const reviewFile = (directory: string) => `${directory}/${posix.basename(directory)}-stakeholder-review.html`;
export const overviewFile = (directory: string) => `${directory}/${posix.basename(directory)}-technical-design-overview.html`;

export async function gitText(git: GitContext, cwd: string, args: string[]): Promise<string> {
  const result = await runGit(git, cwd, args);
  if (result.exitCode !== 0) throw new Error(gitError(result));
  return result.stdout.trimEnd();
}

export async function reviewState(git: GitContext, cwd: string, directory: string): Promise<{ current: boolean; file: string; commit: string; changed?: string }> {
  const file = reviewFile(directory);
  const commit = await gitText(git, cwd, ["log", "-1", "--format=%H", "HEAD", "--", file]);
  if (!commit || !(await gitText(git, cwd, ["ls-tree", "HEAD", "--", file])).startsWith("100")) return { current: false, file, commit };
  // A changed-and-later-restored input still makes the review stale. Only inputs present at its commit count.
  const files = (await gitText(git, cwd, ["ls-tree", "-r", "--name-only", "-z", commit, "--", directory])).split("\0").filter(Boolean);
  const changed = await gitText(git, cwd, ["--literal-pathspecs", "log", "-1", "--format=%H", `${commit}..HEAD`, "--", ...files]);
  return { current: !changed, file, commit, ...(changed ? { changed } : {}) };
}

/**
 * The committed technical design overview, undefined when none is committed or no technical design is left to make it from.
 * It is stale once the design's content differs from the design its newest commit held, under either of the design's names
 * (Kiln Requirements Stages, "When a technical design overview is stale"): a design changed and changed back, or renamed, leaves it current.
 */
export async function overviewState(git: GitContext, cwd: string, directory: string): Promise<{ current: boolean; file: string; commit: string; changed?: string } | undefined> {
  const file = overviewFile(directory);
  if (!(await gitText(git, cwd, ["ls-tree", "HEAD", "--", file])).startsWith("100")) return undefined;
  const designs = [`${posix.basename(directory)}-technical-design.md`, "technical-design.md"].map(name => `${directory}/${name}`);
  const designAt = async (revision: string) => {
    for (const path of designs) {
      const blob = await runGit(git, cwd, ["rev-parse", "--verify", "-q", `${revision}:${path}`]);
      if (blob.exitCode === 0) return blob.stdout.trim();
    }
    return undefined;
  };
  const design = await designAt("HEAD");
  if (!design) return undefined;
  const commit = await gitText(git, cwd, ["log", "-1", "--format=%H", "HEAD", "--", file]);
  if (design === await designAt(commit)) return { current: true, file, commit };
  const changed = await gitText(git, cwd, ["--literal-pathspecs", "log", "-1", "--format=%H", `${commit}..HEAD`, "--", ...designs]);
  return { current: false, file, commit, ...(changed ? { changed } : {}) };
}

/** The pages a review stop links: the stakeholder review, and the overview when one is committed. Current only when both are. */
export async function reviewPagesState(git: GitContext, cwd: string, directory: string) {
  const [review, overview] = await Promise.all([reviewState(git, cwd, directory), overviewState(git, cwd, directory)]);
  const stale = !review.current ? review : overview && !overview.current ? overview : undefined;
  return { review, overview, current: !stale, ...(stale ? { stale } : {}) };
}

export async function locateWrittenPrd(git: GitContext, cwd: string, base: string, prior?: string, reported?: string): Promise<{ directory?: string; missing?: string }> {
  const held = async (ref: string, file: string) => (await gitText(git, cwd, ["--literal-pathspecs", "ls-tree", ref, "--", file])).startsWith("100");
  if (prior) {
    const file = prdFile(prior);
    if (await held("HEAD", file)) return { directory: prior };
    const removed = await gitText(git, cwd, ["log", "-1", "--no-renames", "--diff-filter=D", "--format=%H", "HEAD", "--", file]);
    if (removed) {
      const names = (await gitText(git, cwd, ["diff", "--name-status", "-z", "--find-renames", `${removed}^`, "HEAD", "--", "docs/prds", "docs/changes"])).split("\0");
      for (let i = 0; i < names.length && names[i];) {
        const status = names[i++]!;
        const from = names[i++]!;
        if (!status.startsWith("R")) continue;
        const to = names[i++]!;
        if (from === file && validPrdDirectory(posix.dirname(to)) && prdFile(posix.dirname(to)) === to) return { directory: posix.dirname(to) };
      }
    }
  }
  if (validPrdDirectory(reported) && await held("HEAD", prdFile(reported)) && !await held(base, prdFile(reported))) return { directory: reported };
  if (prior) return { missing: `Kiln can't find ${prdFile(prior)} or the PRD that replaced it.` };
  const added = (await gitText(git, cwd, ["diff", "--no-renames", "--diff-filter=A", "--name-only", "-z", base, "HEAD", "--", "docs/prds", "docs/changes"])).split("\0");
  if (added.some(f => validPrdDirectory(posix.dirname(f)) && f === prdFile(posix.dirname(f)))) return { missing: "Kiln can't tell which PRD this session wrote." };
  return {};
}
