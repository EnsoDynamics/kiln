// What a repository's row says of a branch that already has the build's name (Kiln Start the Build
// Repositories AC-TAKEN-01, AC-TAKEN-02). No Node imports: the page uses these.

import type { BranchNameInUse } from "./branch-name-in-use.js";

const WHERE: Record<BranchNameInUse["where"], string> = { checkout: "in its checkout but not on origin", origin: "on origin but not in its checkout", both: "in its checkout and on origin" };

/**
 * Where the branch is and what it holds, as the end of a sentence that names it. `now` decides
 * whether the date needs its year.
 *
 *   branchHolds({ where: "checkout", commits: { base: "develop", count: 3, last: "2026-12-02T10:15:00-05:00" } }, new Date())
 *   // "in its checkout but not on origin, with 3 commits that aren’t in develop. The last was on Dec 2."
 */
export function branchHolds({ where, commits }: Pick<BranchNameInUse, "where" | "commits">, now: Date): string {
  if (!commits) return `${WHERE[where]}.`;
  if (commits.count === 0) return `${WHERE[where]}. It holds nothing that ${commits.base} doesn’t.`;
  const last = new Date(commits.last!);
  const day = last.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(last.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  return commits.count === 1 ? `${WHERE[where]}, with 1 commit that isn’t in ${commits.base}. It was made on ${day}.` : `${WHERE[where]}, with ${commits.count} commits that aren’t in ${commits.base}. The last was on ${day}.`;
}

/** What renaming a branch that origin has too does there. */
export const RENAMES_ON_ORIGIN = "This renames it on GitHub too, which closes any pull request open from it.";

/** What to do first when the branch is one Kiln made for another PRD. */
export function otherPrdWarning({ feature, phase }: NonNullable<BranchNameInUse["otherPrd"]>): string {
  const whose = phase === undefined ? `That branch is the feature branch of ${feature}, which Kiln has started.` : `That is Kiln’s branch for phase ${phase} of ${feature}, which Kiln has started.`;
  return `${whose} If that PRD isn’t finished, finish it before you rename the branch. Its run can’t go on without it.`;
}
