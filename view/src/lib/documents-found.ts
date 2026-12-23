// What the screens before Start say, worked out from the snapshot: the phase plan as drawn, the
// linked documents, and what of the agents holds a start (UI-010 item 4, UI-011).

import type { Snapshot } from "../../../src/engine/snapshot.js";
import { neededAgents } from "./agents.js";
import type { Effort } from "../../../src/state/records.js";

type Documents = NonNullable<Snapshot["documents"]>;

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** The Linked documents line (Kiln Linked Documents AC-LINK-04): "1 not followed. Kiln starts anyway and tells the agent." */
export function linkedDocumentsLine(count: number): string {
  return `${count} not followed. Kiln starts anyway and tells the agent.`;
}

/** What is fixed at Start, and, beside a page's own keep-awake setting, that it isn't (AC-KEEP-06): "These are set once, before the first phase; keep-awake can be changed later." */
export function setOnce(what: string, settings?: Snapshot["settings"]): string {
  return `${what} set once, before the first phase${!settings || settings.keepAwakeNotNeeded ? "" : "; keep-awake can be changed later"}.`;
}

/** The help under an adopted worktree (AC-FROM-03 row 6): Kiln works there, with its count of uncommitted files. */
export function adoptedWorktreeHelp(uncommittedFiles: number | undefined): string {
  const files = uncommittedFiles === undefined ? "" : uncommittedFiles === 0 ? " It has no uncommitted files." : ` It has ${uncommittedFiles} uncommitted ${uncommittedFiles === 1 ? "file" : "files"}; the first session is told about them.`;
  return `The branch is checked out in this folder, so Kiln works here.${files} ${setOnce("The branch and what it merges into are")}`;
}

export interface PlanRow {
  id: string;
  title: string;
  closed: boolean;
  /** The repositories its document names (multi-repo AC-REPO-03). */
  repositories: string[];
  /** Its `**Attended:**` line's text, when it has one: the Needs you there marker (build preflight AC-ATTEND-01). */
  attended?: string;
  /** A phase with no child phases: its tag and the model it will run on (Kiln Phase Model Tiers AC-TIER-02, AC-PICK-02). */
  tier?: import("../../../src/engine/activity-models.js").TierView;
  model?: import("../../../src/engine/activity-models.js").ModelView;
  /** What the phase will skip, or skipped in an earlier execution (Kiln Optional Implementation Steps AC-SHOW-03). */
  skips?: import("../../../src/state/optional-steps.js").RowSkips;
  /** "split into 2a and 2b" for a split phase; its children follow nested under it. */
  splitNote?: string;
  children: PlanRow[];
}

/** The plan as drawn: every phase in order, a split phase's children nested under it. */
export function planRows(phases: NonNullable<Documents["plan"]>["phases"]): PlanRow[] {
  const byId = new Map(phases.map((phase) => [phase.id, phase]));
  const childIds = new Set(phases.flatMap((phase) => phase.splitInto ?? []));
  const row = (id: string): PlanRow => {
    const phase = byId.get(id)!;
    const children = (phase.splitInto ?? []).filter((child) => byId.has(child)).map(row);
    return {
      id: phase.id,
      title: phase.title,
      closed: phase.closed,
      repositories: phase.repositories,
      ...(phase.attended === undefined ? {} : { attended: phase.attended }),
      ...(phase.tier ? { tier: phase.tier } : {}),
      ...(phase.model ? { model: phase.model } : {}),
      ...(phase.skips ? { skips: phase.skips } : {}),
      ...(phase.splitInto ? { splitNote: `split into ${joinAnd(phase.splitInto)}` } : {}),
      children,
    };
  };
  return phases.filter((phase) => !childIds.has(phase.id)).map((phase) => row(phase.id));
}

/** "a", "a and b", "a, b and c". */
export function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export const EFFORT_LABELS: Record<Effort, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };
export const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

/**
 * Why the agents hold Start, if they do (Kiln Phase Model Tiers AC-AGENTS-01, AC-AGENTS-02): any
 * needed agent, or its billing, still being read; then an agent an activity needs that isn't
 * ready, or a choice that can't be used; then the choices' billing, which names the account's card
 * (Kiln Home Status and Navigation AC-BILL-01). Both reasons are the engine's own, in the order
 * Start refuses in: the page runs no billing rule.
 */
export function agentsHoldStart(snapshot: Snapshot): string | undefined {
  const agents = neededAgents(snapshot);
  const pending = agents.find((agent) => agent.pending || agent.billing?.pending);
  if (pending) return pending.agentId === "codex" ? "Checking Codex information…" : pending.billing?.pending && pending.agentId !== "antigravity" ? "Checking Claude settings…" : `Reading ${pending.agent} information…`;
  // Names the agent, what to do and the activities that need it, or a choice its agent doesn't offer (AC-PICK-06); then the account's card and what to do there.
  return snapshot.settings.models.problem ?? snapshot.settings.models.spendingHold;
}

/**
 * The leaves this run will build that carry an `**Early merge:**` line (build preflight
 * AC-ATTEND-05): not closed, and at or after the start point. Each names the branch the line
 * gives, its text up to the first comma, as written.
 *
 *   earlyMergeStops([{ id: "3", earlyMerge: "develop, for AC-RET-04", closed: false, ... }], undefined)
 *   // [{ id: "3", branch: "develop" }]
 */
export function earlyMergeStops(phases: NonNullable<Documents["plan"]>["phases"], startAt: { id: string } | undefined): { id: string; branch: string }[] {
  const leaves = phases.filter((phase) => phase.splitInto === undefined);
  const from = startAt === undefined ? 0 : Math.max(0, leaves.findIndex((leaf) => leaf.id === startAt.id));
  return leaves
    .slice(from)
    .filter((leaf) => !leaf.closed && leaf.earlyMerge !== undefined)
    .map((leaf) => ({ id: leaf.id, branch: leaf.earlyMerge!.split(",")[0]!.trim() }));
}
