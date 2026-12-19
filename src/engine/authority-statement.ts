/**
 * The statement of what Kiln may do after delivery (Kiln After Delivery AC-MERGE-08, mockup state
 * 8): the merge on the finished page's press and, in the PRD's repository, the plan push on
 * Continue. Shared by Documents found, the folder setup panel and the settings. Free of Node
 * imports: the page renders it too.
 *
 *   mergeAllowedLine("Claude Code")  // "Merge the delivery’s pull requests only when you press Merge with Claude Code on the finished page"
 *   pushAllowedLine("develop")       // "Push this PRD’s documents to develop only when you press Continue on the finished page"
 */
export const mergeAllowedLine = (agent: string): string => `Merge the delivery’s pull requests only when you press Merge with ${agent} on the finished page`;
export const pushAllowedLine = (base: string): string => `Push this PRD’s documents to ${base} only when you press Continue on the finished page`;
/** The forbidding line with early merges off: merging is no longer forbidden outright. */
export const NEVER_LINE = "Never deploy or touch other branches";

/** One line of the settings' collapsed "What Kiln does in each repository" list: ticked when allowed, crossed when not. */
export interface RepositoryLine { allowed: boolean; text: string }

/**
 * The settings' collapsed "What Kiln does in each repository" list (Kiln After Delivery AC-MERGE-08, multi-repo
 * AC-PRS-04), with early merges allowed or not (Kiln Development Deployments AC-PERMIT-04). With one
 * repository (`several` false) it names no PRD's repository and no added repositories.
 *
 *   repositoryLines("Claude Code", false)[1]  // { allowed: true, text: "Opens one pull request into the base branch once every phase closes, added repositories included" }
 */
export function repositoryLines(agent: string, early: boolean, several = true): RepositoryLine[] {
  const merge = { allowed: true, text: `Merges ${several ? "those pull requests" : "that pull request"} only when you press Merge with ${agent} on the finished page` };
  const push = { allowed: true, text: `${several ? "In the PRD’s repository, p" : "P"}ushes this PRD’s documents to its base only when you press Continue there` };
  const added = several ? ", added repositories included" : "";
  const commit = { allowed: true, text: "Commits and pushes to the feature branch after every phase" };
  if (early) return [
    commit,
    { allowed: true, text: "Merges into the base branch early when a phase needs a deployment; required checks and reviews still apply" },
    { allowed: true, text: `Opens one pull request for whatever is left once every phase closes${added}` },
    merge, push,
    { allowed: false, text: "Never touches other branches or does anything destructive" },
  ];
  return [
    commit,
    { allowed: true, text: `Opens one pull request into the base branch once every phase closes${added}` },
    merge, push,
    { allowed: false, text: "Never deploys or touches other branches" },
  ];
}
