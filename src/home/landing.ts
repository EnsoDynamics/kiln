// Where finished work reached the shared branch (Kiln Home Next Step AC-FIN-01, AC-FIN-02, PHASE-002;
// technical design, "Finding the build's landing commit"). From the commits that built the work, or
// the change that cancelled its last phase, walk the shared branch's line back to the commit that
// brought them there, then classify that commit from local evidence: a pull request's merge or squash
// subject, a merge Git made on a machine, or a commit on the branch with no pull request recorded.

import { runGit, type GitContext } from "../engine/git-reads.js";
import type { GithubRepository } from "../github-origin.js";

/**
 * How the work reached the shared branch: by a pull request; by a merge Git made on a machine,
 * known by Git's own subject; by another merge with no pull request recorded; or by a commit on the
 * branch itself, where a direct commit and a rebased pull request look alike.
 */
export type LandingKind = "pull_request" | "local_merge" | "merge" | "commit";

/** The commit that brought a Finished line's build, or its final cancellation, to the shared branch (AC-FIN-01, AC-FIN-02). */
export interface Landing {
  subject: "build" | "cancellation";
  kind: LandingKind;
  /** The landing commit's full SHA. */
  commit: string;
  /** The pull request's number, for `pull_request`. */
  number?: number;
  /** The pull request's or the commit's address, when the repository's origin is on GitHub. */
  url?: string;
}

/** A pull request or merge saved by a run, which can name a landing commit's pull request when it matches this origin and commit. */
export interface SavedReceipt { kind: "pull_request" | "merge"; commit: string; number?: number; url?: string }

/** One commit on the walked line. */
interface Entry { sha: string; parents: string[]; subject: string; at: string }

const SUBJECT_FORMAT = "%H%x00%P%x00%cI%x00%s";
const parse = (line: string): Entry => { const [sha, parents, at, subject] = line.split("\0"); return { sha: sha!, parents: parents ? parents.split(" ") : [], at: at!, subject: subject ?? "" }; };

/**
 * Whether a merge's subject says it brought the shared branch into another line, so its second parent
 * is the shared branch as it stood before: Git's own words for merging `develop` or `origin/develop`.
 *
 *   importsShared("Merge remote-tracking branch 'origin/develop' into fix/x", "develop")  // true
 *   importsShared("Merge branch 'feature/x' into develop", "develop")                     // false
 */
export function importsShared(subject: string, shared: string): boolean {
  const named = /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(subject)?.[1] ?? /^Merge (\S+) into /.exec(subject)?.[1];
  return named === shared || named === `origin/${shared}`;
}

/**
 * What a landing commit's own subject and parents say about how it got there (AC-FIN-01, AC-FIN-02).
 *
 *   classify("Merge pull request #36 from EnsoDynamics/feature/x", 2)  // { kind: "pull_request", number: 36 }
 *   classify("Add returns (#12)", 1)                                    // { kind: "pull_request", number: 12 }
 *   classify("Merge branch 'feature/x' into develop", 2)               // { kind: "local_merge" }
 *   classify("fix: tidy", 1)                                            // { kind: "commit" }
 */
export function classify(subject: string, parents: number): { kind: LandingKind; number?: number } {
  const pull = parents > 1 ? /^Merge pull request #(\d+) from /.exec(subject) : / \(#(\d+)\)$/.exec(subject);
  if (pull) return { kind: "pull_request", number: Number(pull[1]) };
  if (parents < 2) return { kind: "commit" };
  return /^Merge (?:remote-tracking )?branch '[^']+'/.test(subject) ? { kind: "local_merge" } : { kind: "merge" };
}

/** A saved pull request's address names this origin's repository. */
const sameRepository = (url: string | undefined, github: GithubRepository | undefined) => {
  const match = url ? /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/\d+$/i.exec(url) : null;
  return !!match && !!github && match[1]!.toLowerCase() === github.owner.toLowerCase() && match[2]!.toLowerCase() === github.name.toLowerCase();
};

/**
 * Finds where `anchors`, the commits that built the work or cancelled its last phase, first all
 * reached the shared branch at `tip`. Each anchor is followed down the branch's first-parent line;
 * a merge that brought the shared branch into a line later fast-forwarded onto it is followed
 * through its second parent, the shared branch as it stood. The newest landing of the anchors is
 * the line's. Undefined when no anchor is on `tip`'s history.
 */
export async function findLanding(input: {
  git: GitContext; cwd: string; tip: string; shared: string; anchors: string[]; subject: Landing["subject"];
  github?: GithubRepository; receipts?: SavedReceipt[];
}): Promise<{ landing: Landing; at: string } | undefined> {
  const { git, cwd, tip, shared } = input;
  const text = async (args: string[]) => { const result = await runGit(git, cwd, args); return result.exitCode === 0 ? result.stdout : undefined; };
  const isAncestor = async (older: string, newer: string) => older === newer || (await runGit(git, cwd, ["merge-base", "--is-ancestor", older, newer])).exitCode === 0;

  async function landingOf(anchor: string): Promise<Entry | undefined> {
    if (!(await isAncestor(anchor, tip))) return undefined;
    // Every commit that holds the anchor: its descendants that `tip` holds, and the anchor itself.
    const contains = new Set([anchor, ...((await text(["rev-list", "--ancestry-path", `${anchor}..${tip}`])) ?? "").split("\n").filter(Boolean)]);
    let from = tip;
    for (;;) {
      // The line from `from` back to the anchor's history: every commit on it until the anchor's own ancestors.
      const chain = ((await text(["log", "--first-parent", `--format=${SUBJECT_FORMAT}`, from, `^${anchor}`, "--"])) ?? "").split("\n").filter(Boolean).map(parse);
      let at = 0;
      while (at + 1 < chain.length && contains.has(chain[at + 1]!.sha)) at++;
      const last = chain[at];
      // The anchor is on the line itself: it is where the work landed.
      if (!last || last.parents[0] === anchor) {
        const own = await text(["log", "-1", `--format=${SUBJECT_FORMAT}`, anchor, "--"]);
        return own ? parse(own.trim()) : undefined;
      }
      if (last.parents.length > 1 && importsShared(last.subject, shared)) {
        const prior = last.parents.slice(1).find(parent => contains.has(parent));
        if (prior) { from = prior; continue; }
      }
      return last;
    }
  }

  // Only the anchors no other anchor holds can land last: one Git call drops the rest.
  // Full SHAs, so an anchor compares equal to the commits Git lists.
  const full = await Promise.all(input.anchors.map(async anchor => (await text(["rev-parse", "--verify", "--quiet", `${anchor}^{commit}`]))?.trim()));
  const unique = [...new Set(full.filter((one): one is string => !!one))];
  const heads = unique.length > 1 ? ((await text(["merge-base", "--independent", ...unique])) ?? unique.join("\n")).split("\n").filter(Boolean) : unique;
  const found: Entry[] = [];
  for (const anchor of heads) { const one = await landingOf(anchor); if (one && !found.some(other => other.sha === one.sha)) found.push(one); }
  if (!found.length) return undefined;
  // The newest landing holds every other one.
  let newest = found[0]!;
  for (const one of found.slice(1)) if (await isAncestor(newest.sha, one.sha)) newest = one;

  const own = classify(newest.subject, newest.parents.length);
  const receipt = input.receipts?.find(one => one.commit === newest.sha && (one.kind === "merge" || sameRepository(one.url, input.github)));
  const kind: LandingKind = receipt?.kind === "pull_request" && receipt.number ? "pull_request" : own.kind === "pull_request" ? own.kind : receipt?.kind === "merge" && newest.parents.length > 1 ? "local_merge" : own.kind;
  const number = kind === "pull_request" ? (receipt?.kind === "pull_request" ? receipt.number : own.number) : undefined;
  const base = input.github ? `https://github.com/${input.github.owner}/${input.github.name}` : undefined;
  const url = base ? kind === "pull_request" ? `${base}/pull/${number}` : `${base}/commit/${newest.sha}` : undefined;
  return { landing: { subject: input.subject, kind, commit: newest.sha, ...(number ? { number } : {}), ...(url ? { url } : {}) }, at: newest.at };
}
