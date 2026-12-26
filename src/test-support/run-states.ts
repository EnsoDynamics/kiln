// One PRD of nine requirements stages and eight phases, in any state of the approved mockups of Kiln
// Follow Your Run UI (docs/changes/kiln-follow-your-run-ui/mockups/): snapshots and the facts the
// engine feeds in beside them, for the run view's own tests and the browser tests of the pages.

import type { HeaderPhaseState } from "../engine/parallel-view.js";
import type { RunFacts } from "../engine/run-view.js";
import type { PhaseView, RequirementsRow, RequirementsView, Snapshot } from "../engine/snapshot.js";
import { auditLoopsView, runningSnapshot } from "./sample-snapshots.js";
import { sampleTerminal } from "./sample-work-facts.js";

export const HOUR = 3_600_000;
const STAGES = ["Write the PRD", "Refine the PRD", "Early stakeholder review", "Write the technical design", "Review the technical design", "Technical design overview", "Refine the design", "Split into phases", "Final stakeholder review"];
/** The nine stages with the first `done` behind the run; `at` is the state of the next one. */
export const stages = (done: number, at?: RequirementsRow["state"]): RequirementsRow[] => STAGES.map((title, i): RequirementsRow => ({
  key: `s${i + 1}`, title, skill: `skill-${i + 1}`, state: i < done ? "done" : i === done ? at ?? "planned" : "planned",
  ...(i < done || i === done && at ? { activityId: `a${i + 1}`, startedAt: "2026-12-14T14:05:00Z" } : {}),
  ...(i === 2 ? { review: "early" as const } : i === 8 ? { review: "final" as const } : {}), ...(i === 7 ? { reaches: ["requirements_finished"] } : {}),
}));
export const NAMES = ["Return request form", "Return eligibility rules", "Refund to the original payment", "Return shipping labels", "Store credit instead of a refund", "Returns list for store staff", "Customer emails for each return step", "Monthly returns report"];
export const phase = (id: string, state: PhaseView["state"], more: Partial<PhaseView> = {}): PhaseView => ({ id, title: NAMES[Number(id) - 1] ?? `Phase ${id}`, file: "", state, finishedByPerson: false, ...(state === "done" || state === "implementing" ? { sessionStartedAt: "2026-12-15T14:00:00Z" } : {}), ...(state === "done" ? { doneAt: "2026-12-15T15:00:00Z" } : {}), ...more });
export const phases = (done: number, running: string[] = []): PhaseView[] => NAMES.map((_, i) => phase(String(i + 1), i < done ? "done" : running.includes(String(i + 1)) ? "implementing" : "planned"));
export const audits = (): PhaseView[] => [
  { id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false },
  { id: "planned-test-audit", kind: "test_audit", title: "Test audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false },
];

export const bare = (feature: Partial<Snapshot["feature"]>, rest: Partial<Snapshot> = {}): Snapshot => {
  const base = runningSnapshot();
  delete base.current;
  delete base.feature.currentPhaseId;
  return { ...base, feature: { ...base.feature, phasesTotal: 8, ...feature }, phases: [], activities: [], auditLoops: auditLoopsView(), ...rest };
};
export const requirements = (rows: RequirementsRow[], state: Snapshot["feature"]["state"], more: Partial<RequirementsView> = {}, rest: Partial<Snapshot> = {}): Snapshot =>
  bare({ state }, { requirements: { rows, feedback: [], origin: { kind: "brief", path: "", title: "", files: ["a.md"], commit: "", committedAt: "" }, plan: { status: "read", readAt: "2026-12-14T14:00:00Z" }, ...more } as unknown as RequirementsView, ...rest });
/** What the engine publishes at a review it waits at, whose pages came at `readySince`. */
export const atReview = (kind: "early" | "final", more: Partial<RequirementsView> = {}): Partial<RequirementsView> => {
  const [readySince, openAssumptions] = ["2026-12-14T21:40:00Z", 2];
  const resumeCommand = "cd '/home/sam/devel/.worktrees/customer-returns/acme-shop' && claude --resume 11111111-2222-3333-4444-555555555555";
  return {
    atReview: kind, reviewPages: { kind, readySince, openAssumptions, ...(kind === "final" ? { overview: true as const } : {}) },
    review: { kind, file: "customer-returns-stakeholder-review.html", readySince, openAssumptions, resumeAvailable: true, resumeCommand, freshSessionCommand: "", terminal: sampleTerminal(`review-${kind}`, { resumeCommand }, "talk") },
    ...(kind === "final" ? { build: { refinementConfirmation: "not_needed" as const } } : {}), ...more,
  };
};
const ORDER: readonly HeaderPhaseState[] = ["needs_you", "interrupted", "running", "pausing", "paused", "waiting"];
/** The build under way; `cards` are the phases in progress, each in its state. */
export const building = (rows: PhaseView[], cards: Record<string, HeaderPhaseState> = {}, rest: Partial<Snapshot> = {}): Snapshot => {
  const base = bare({ state: "implementing" });
  const kind = ORDER.find(one => Object.values(cards).includes(one));
  const several = kind ? { parallelHeader: { state: { kind, phases: Object.keys(cards).filter(id => cards[id] === kind), inProgress: Object.keys(cards).length }, additions: [] } as unknown as NonNullable<Snapshot["parallelHeader"]> } : {};
  return { ...base, ...several, settings: { ...base.settings, phasesRun: { choice: "in_parallel", atMost: 2 } as NonNullable<Snapshot["settings"]["phasesRun"]> }, phases: rows, activities: [...rows, ...audits()],
    ...(Object.keys(cards).length ? { inProgress: Object.entries(cards).map(([phaseId, headerState]) => ({ phaseId, key: phaseId, state: "working", headerState })) as unknown as NonNullable<Snapshot["inProgress"]> } : {}), ...rest };
};
export const DONE_STAGES: RunFacts = { requirementRows: stages(9), sectionMs: { requirements: 7 * HOUR + 40 * 60_000 } };
