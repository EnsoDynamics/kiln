// What the page says of the place a phase built beside others works in (Kiln Parallel Phases
// AC-TREE-02, AC-MERGE-03): a worktree of its own, or a workspace of them in a PRD with several
// repositories.
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";

type StopWorkspace = NonNullable<NonNullable<Snapshot["needsYou"]>["workspace"]>;

/** The stopped phase's own place, and what marking it complete does with it. `phase` is its name at the start of a sentence ("Phase 2"). */
export function workspaceNote(workspace: StopWorkspace, phase: string, multiRepository: boolean): { heading: string; lines: string[] } {
  const place = multiRepository ? "workspace" : "worktree";
  const heading = `${phase} has its own ${place}`;
  const starts = "starts the phases that wait for it";
  if (workspace.allGone) {
    const closed = workspace.closedOnOrigin === undefined
      ? "Kiln couldn’t tell whether its Closed line is in the feature branch on origin."
      : `Its Closed line ${workspace.closedOnOrigin ? "is" : "isn’t"} in the feature branch on origin.`;
    return { heading: `${phase}’s own ${place} is gone`, lines: [
      `The ${place} ${workspace.folder} and its branch ${workspace.branch} are already gone. ${closed}`,
      `Marking it complete ${starts}, and Kiln records no pushed commit for it. Resuming makes both again from the feature branch.`,
    ] };
  }
  const kept = `Marking it complete keeps that ${place} and ${starts} without its work.`;
  if (workspace.gone?.length) return { heading, lines: [
    `It works in ${workspace.folder}, on the branch ${workspace.branch}. That branch is already gone in ${listed(workspace.gone)}, so Kiln can’t tell whether its work there is in the feature branch.`,
    `${kept} Resuming makes what is gone again from the feature branch.`,
  ] };
  return { heading, lines: [`It works in ${workspace.folder}, on the branch ${workspace.branch}.`, kept] };
}

/** A finished phase's own place that Kiln couldn't remove, for its row. */
export function workspaceKeptLine(kept: NonNullable<PhaseView["workspaceKept"]>): string {
  return `${kept.folder}, on the branch ${kept.branch}. ${kept.reason}`;
}

function listed(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
