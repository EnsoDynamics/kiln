/**
 * The statement of what Kiln may do after delivery (Kiln After Delivery AC-MERGE-08, mockup state
 * 8): the merge on the finished page's press and, in the PRD's repository, the plan push on
 * Continue. Shared by Documents found and the folder setup panel. Free of Node
 * imports: the page renders it too.
 *
 *   mergeAllowedLine("Claude Code")        // "Merge the delivery’s pull requests only when you press Merge with Claude Code on the finished page"
 *   mergeAllowedLine("Claude Code", true)  // "Merge the delivery’s pull requests as soon as they open, with the merge model; a critical finding holds them"
 *   pushAllowedLine("develop")       // "Push this PRD’s documents to develop only when you press Continue on the finished page"
 */
/** With Auto merge when done on (`auto`), the merge comes without a press unless a critical finding holds it (Kiln After Delivery AC-MERGE-08, AC-MERGE-11). */
export const mergeAllowedLine = (agent: string, auto = false): string => auto ? "Merge the delivery’s pull requests as soon as they open, with the merge model; a critical finding holds them" : `Merge the delivery’s pull requests only when you press Merge with ${agent} on the finished page`;
export const pushAllowedLine = (base: string): string => `Push this PRD’s documents to ${base} only when you press Continue on the finished page`;
/** The forbidding line with early merges off: merging is no longer forbidden outright. */
export const NEVER_LINE = "Never deploy or touch other branches";
