// What the page says of the place a phase built beside others works in (Kiln Parallel Phases
// AC-TREE-02, AC-MERGE-03): a worktree of its own, or a workspace of them in a PRD with several
// repositories.
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";

type StopWorkspace = NonNullable<NonNullable<Snapshot["needsYou"]>["workspace"]>;

/** Where the stopped phase's work is, and what marking the phase done does with that place, for when going on is offered. `phase` is its name at the start of a sentence ("Phase 2"). */
export function workspaceNote(workspace: StopWorkspace, phase: string, multiRepository: boolean): { line: string; marking: string } {
  const place = multiRepository ? "workspace" : "worktree";
  const its = phase.replace(/^Phase /, "phase ");
  const starts = `starts the phases that wait for ${its}`;
  if (workspace.allGone) {
    const closed = workspace.closedOnOrigin === undefined
      ? "Kiln couldn’t tell whether its Closed line is in the feature branch on origin."
      : `Its Closed line ${workspace.closedOnOrigin ? "is" : "isn’t"} in the feature branch on origin.`;
    return { line: `${phase}’s own ${place}, ${workspace.folder}, and its branch ${workspace.branch} are already gone. ${closed}`,
      marking: `Marking it done ${starts}, and Kiln records no pushed commit for it. Resuming makes both again from the feature branch.` };
  }
  const works = `${phase} works in its own ${place}, ${workspace.folder}, on the branch ${workspace.branch}.`;
  const kept = `Marking it done keeps that ${place} and ${starts} ${workspace.merged === "all" ? "from its work as it is now" : workspace.merged === "part" ? "with only the part of its work that is merged back" : "without its work"}.`;
  if (workspace.gone?.length) return { line: `${works} That branch is already gone in ${listed(workspace.gone)}, so Kiln can’t tell whether its work there is in the feature branch.`, marking: `${kept} Resuming makes what is gone again from the feature branch.` };
  return { line: works, marking: kept };
}

/** A finished phase's own place that Kiln couldn't remove, for its row. */
export function workspaceKeptLine(kept: NonNullable<PhaseView["workspaceKept"]>): string {
  return `${kept.folder}, on the branch ${kept.branch}. ${kept.reason}`;
}

function listed(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
