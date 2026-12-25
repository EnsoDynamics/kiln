// The plan a PRD shows (Kiln Requirements Stages, technical design "Rows"): done rows from its
// recorded stages, the current row, then the plan's entries from the cursor, with Kiln's own
// review rows and the Build row. Built on every snapshot, never stored. The cursor moves only when
// a stage or feedback report sets the standing, or the plan changes.

import { planKeys, type PlanStage, type RequirementsPlan } from "./plan.js";
import { earlyReviewAgain, type MilestoneName, type NextStage, type RequirementsState, type StageReport } from "./stages.js";

/** A row Kiln inserted for a stage the method put next that the plan doesn't have there. */
export interface InsertedRow { skill: string; title: string; reaches: MilestoneName[]; key: string }

/** The entry a stage session is expected to run next (technical design, "What a session is told"), with its key. */
export function plannedNext(plan: RequirementsPlan | undefined, state: RequirementsState): { stage: PlanStage; key: string } | undefined {
  if (!plan || state.standing && "unknown" in state.standing || state.cursorLost) return undefined;
  if (state.inserted) return { stage: state.inserted, key: state.inserted.key };
  const stage = plan.stages[state.cursor];
  return stage && { stage, key: planKeys(plan.stages)[state.cursor]! };
}

/** The lowest `<skill>#<n>` that neither the plan nor this PRD's recorded stages use. */
export function freeKey(plan: RequirementsPlan | undefined, state: RequirementsState, skill: string): string {
  const used = new Set([...planKeys(plan?.stages ?? []), ...state.stages.map(stage => stage.key)]);
  let n = 1;
  while (used.has(`${skill}#${n}`)) n++;
  return `${skill}#${n}`;
}

const indexFrom = (stages: PlanStage[], from: number, skill: string) => {
  for (let i = Math.max(0, from); i < stages.length; i++) if (stages[i]!.skill === skill) return i;
  return -1;
};

const indexReaching = (stages: PlanStage[], from: number, milestone: MilestoneName) => {
  for (let i = Math.max(0, from); i < stages.length; i++) if (stages[i]!.reaches.includes(milestone)) return i;
  return -1;
};

/** The entries `skills` reach in the plan's order from `from`, one after another; -1 for a skill with none left. */
function placeForward(stages: PlanStage[], from: number, skills: readonly string[]): number[] {
  let at = from;
  return skills.map(skill => { const found = indexFrom(stages, at, skill); if (found >= 0) at = found + 1; return found; });
}

/** The same, as late as they fit before `end`. */
function placeBackward(stages: PlanStage[], from: number, end: number, skills: readonly string[]): number[] {
  let before = end;
  return [...skills].reverse().map(skill => {
    for (let i = before - 1; i >= from; i--) if (stages[i]!.skill === skill) { before = i; return i; }
    return -1;
  }).reverse();
}

/**
 * Which of the plan's entries the stages that ran were, and which one comes next, for work whose place
 * in the plan isn't known yet. A skill the plan lists twice is the occurrence that leaves the fewest
 * entries between what ran and what comes next, or the stop it ran up to (`before`).
 *
 *   placeReport(stages, 0, ["technical-design-overview"], { next: "phase-split" })  // the second overview, not the first
 */
export function placeReport(stages: PlanStage[], from: number, ran: readonly string[], to: { next: string } | { before: number }): { ran: number[]; next: number } {
  const matched = (places: number[]) => places.filter(at => at >= 0).length;
  const forward = placeForward(stages, from, ran);
  const last = (places: number[]) => Math.max(from - 1, ...places);
  if ("before" in to) {
    // A session that also made the stop's own review ran an entry past the stop.
    for (let end = to.before; end <= stages.length; end++) {
      const backward = placeBackward(stages, from, end, ran);
      if (matched(backward) >= matched(forward)) return { ran: backward, next: -1 };
    }
    return { ran: forward, next: -1 };
  }
  let best: { ran: number[]; next: number } | undefined;
  for (let next = indexFrom(stages, from, to.next); next >= 0; next = indexFrom(stages, next + 1, to.next)) {
    const places = placeBackward(stages, from, next, ran);
    const more = best ? matched(places) - matched(best.ran) : 1;
    if (more > 0 || more === 0 && matched(places) > 0 && next - last(places) < best!.next - last(best!.ran)) best = { ran: places, next };
  }
  if (best && matched(best.ran) >= matched(forward)) return best;
  const after = indexFrom(stages, last(forward) + 1, to.next);
  return { ran: forward, next: after >= 0 ? after : indexFrom(stages, from, to.next) };
}

/** The method's own entry for a stop's review: the one right after the first entry that reaches the stop, when it makes a review. */
export function ownReview(plan: RequirementsPlan, kind: "early" | "final"): number | undefined {
  const at = plan.stages.findIndex(stage => stage.reaches.includes(kind === "early" ? "prd_refined" : "requirements_finished"));
  return at >= 0 && plan.stages[at + 1]?.reaches.includes("review_made") ? at + 1 : undefined;
}

/** The entry that ends the work up to a stop: the first from the cursor that reaches its milestone, or the last one at the final review when none does. */
function stopEntry(stages: PlanStage[], from: number, report: StageReport): number {
  const final = report.next?.kind === "build" || !!report.milestones?.some(m => m.name === "requirements_finished");
  const reached = indexReaching(stages, from, final ? "requirements_finished" : "prd_refined");
  return reached < 0 && final ? stages.length - 1 : reached;
}

/** The entry each stage a session ran was. From a known place in the plan they are the next ones; from an unknown one, what the report puts next says which. */
export function reportPlaces(plan: RequirementsPlan, state: RequirementsState, report: StageReport, atStop: boolean): number[] {
  const { stages } = plan;
  const ran = report.ran.map(one => one.skill);
  if (!state.standing || !("unknown" in state.standing)) return placeForward(stages, state.cursor, ran);
  const next = report.next;
  if (atStop) return placeReport(stages, state.cursor, ran, { before: Math.max(state.cursor, stopEntry(stages, state.cursor, report) + 1) }).ran;
  return next?.kind === "requirements" ? placeReport(stages, state.cursor, ran, { next: next.skill }).ran : placeForward(stages, state.cursor, ran);
}

/**
 * Moves the cursor for a stage or feedback report that set the standing (technical design,
 * "Rows"), and says what changed when the report passed an entry that didn't run, ran a stage the
 * plan didn't have next, or made Kiln insert a row. `atStop`: the standing is one the driver
 * stops at, so the report's `next` names that stop's review, not a stage.
 */
export function advanceCursor(plan: RequirementsPlan, state: RequirementsState, task: "stage" | "feedback", report: StageReport, atStop: boolean): string[] {
  const stages = plan.stages;
  const pos = state.cursor;
  // From an unknown standing the files can't say which entries are behind, so the notice names where Kiln goes on from (AC-BEGIN-04).
  const unknown = !!state.standing && "unknown" in state.standing;
  // After a stop that ran nothing in the plan the session ran as the Next stage row, but the plan still had the entry at the cursor next (AC-PLAN-06).
  const expected = unknown ? undefined : state.inserted ? { stage: state.inserted } : stages[pos] && { stage: stages[pos]! };
  const places = task === "stage" ? reportPlaces(plan, state, report, atStop) : [];
  delete state.inserted;
  delete state.cursorLost;
  const changes: string[] = [];
  const ran = task === "stage" ? report.ran[0] : undefined;
  // What ran ends at the last plan entry its skills reach in order, so a session that ran several stages passes none of them (AC-PLAN-06).
  let ranAt = -1;
  let firstRanAt = -1;
  // Entries between two that ran didn't run: they are named as passed.
  const skipped: string[] = [];
  if (task === "stage") for (const at of places) {
    if (at < 0) continue;
    if (ranAt >= 0) skipped.push(...stages.slice(ranAt + 1, at).map(stage => stage.title));
    else firstRanAt = at;
    ranAt = at;
  }
  // The entries between the cursor and the first one the session ran didn't run, up to the one the cursor moves to.
  const beforeFirst = (upTo = firstRanAt) => Math.min(firstRanAt, upTo) > pos ? stages.slice(pos, Math.min(firstRanAt, upTo)).map(stage => stage.title) : [];
  if (ran && expected && ran.skill !== expected.stage.skill) changes.push(`The session ran ${ran.title} where the plan had ${expected.stage.title} next.`);
  const next = report.next as NextStage;
  if (atStop) {
    // The entries the report's milestones put behind the work leave the plan, whatever the session ran: the cursor
    // moves past the first entry from it that reaches the stop's milestone (the last entry at the final review when
    // none does), or past the last entry the session ran when that is later (AC-PLAN-06).
    const end = Math.max(stopEntry(stages, pos, report), ranAt);
    if (end >= pos) {
      // The entry right after the one that reached the stop is the stop's review when it makes one; otherwise Kiln's row stays.
      state.cursor = stages[end + 1]?.reaches.includes("review_made") ? end + 2 : end + 1;
      const after = stages[state.cursor];
      // Every entry the cursor moves past that didn't run is named, as away from a stop.
      const passed = ranAt < 0 ? stages.slice(pos, end + 1).map(stage => stage.title) : [...beforeFirst(), ...skipped, ...stages.slice(ranAt + 1, end + 1).map(stage => stage.title)];
      if (unknown) changes.push(after ? `Kiln continues from ${after.title}, where the method found this PRD stands.` : "The method found every stage in the plan done for this PRD.");
      else if (passed.length) changes.push(`Passed ${passed.join(", ")}, which the method didn't run for this PRD.`);
    }
    // After a stage session that ran nothing in the plan, the next stage session runs as the Next stage row.
    if (ranAt < 0 && (ran || task === "stage")) state.cursorLost = true;
    return changes;
  }
  if (next.kind !== "requirements") return changes;
  const from = ranAt >= 0 ? ranAt + 1 : pos;
  // The cursor is the first entry after what ran whose skill is the standing's next, or, when the method goes back, the first from its last position.
  const after = indexFrom(stages, from, next.skill);
  const found = after >= 0 ? after : indexFrom(stages, pos, next.skill);
  if (found >= 0) {
    const passed = [...beforeFirst(found), ...(found > firstRanAt ? skipped : []), ...(found > from ? stages.slice(from, found).map(stage => stage.title) : [])];
    if (unknown) changes.push(`Kiln continues from ${stages[found]!.title}, where the method found this PRD stands.`);
    else if (passed.length) changes.push(`Passed ${passed.join(", ")}, which the method didn't run for this PRD.`);
    state.cursor = found;
    return changes;
  }
  state.cursor = Math.min(from, stages.length);
  state.inserted = { skill: next.skill, title: next.title, reaches: next.reaches, key: freeKey(plan, state, next.skill) };
  changes.push(`Kiln added ${next.title}, which the method put next and the plan didn't have here.`);
  return changes;
}

/**
 * Gives each stage that was marked done or settled by hand before its session named what it ran the
 * plan's entry it stood for, so the plan counts it once: the entry after what ran before it or, for a
 * PRD begun by hand (`begun`), the one before what ran after it, once a report says where that is.
 */
export function placeUnreported(plan: RequirementsPlan, stages: RequirementsState["stages"], begun: boolean): void {
  const keys = planKeys(plan.stages);
  const place = (stage: RequirementsState["stages"][number]) => keys.indexOf(stage.key);
  const unplaced = stages.filter(stage => stage.task === "stage" && stage.pushedSha && stage.key === "kiln:next");
  for (const stage of begun ? unplaced.reverse() : unplaced) {
    const at = stages.indexOf(stage);
    const last = Math.max(-1, ...stages.slice(0, at).map(place));
    const next = stages.slice(at + 1).map(place).find(one => one >= 0);
    if (begun && next === undefined) continue;
    const free = keys.map((_, i) => i).filter(i => i > last && i < (next ?? keys.length) && !plan.stages[i]!.reaches.includes("review_made") && !stages.some(one => one.key === keys[i]));
    const entry = begun ? free.at(-1) : free[0];
    if (entry !== undefined) stage.key = keys[entry]!;
  }
}

export interface PlannedRow {
  key: string; title: string; skill: string; reaches: MilestoneName[];
  addedByKiln?: "early" | "final"; stop?: "early" | "final"; state: "next" | "planned";
}

/**
 * The plan's rows from the cursor on, with Kiln's two review rows and each stop marked on the row
 * it follows (technical design, "Rows"). `currentKey`: the stage key the current row already
 * shows, which is left out. `next`: the first row is the one Kiln runs next, at a stop or between
 * sessions.
 */
export function plannedRows(plan: RequirementsPlan, state: RequirementsState, options: { currentKey?: string; next: boolean; fromStart?: boolean; /** The PRD has its technical design, so Kiln makes no early review any more. */ designWritten?: boolean }): PlannedRow[] {
  const stages = plan.stages;
  const keys = planKeys(stages);
  const review = plan.reviewSkill;
  const recorded = (key: string) => state.stages.some(stage => stage.key === key);
  const milestones = state.standing && "milestones" in state.standing ? state.standing.milestones.map(m => m.name) : [];
  // The cursor stands past the method's own review of a stop the work has reached: until Kiln has made it, that review is still ahead.
  const due = milestones.includes("requirements_finished") ? "final" : milestones.includes("prd_refined") && !state.earlyReviewHeld && !options.designWritten ? "early" : undefined;
  const own = due && ownReview(plan, due);
  const cursor = Math.min(state.cursor, stages.length);
  const start = options.fromStart ? 0 : own !== undefined && own === cursor - 1 && !recorded(keys[own]!) ? own : cursor;
  const rows: PlannedRow[] = [];
  if (!options.fromStart && state.inserted && state.inserted.key !== options.currentKey) rows.push({ ...state.inserted, state: "planned" });
  for (let i = start; i < stages.length; i++) {
    if (keys[i] === options.currentKey) continue;
    rows.push({ key: keys[i]!, title: stages[i]!.title, skill: stages[i]!.skill, reaches: stages[i]!.reaches, state: "planned" });
  }
  // Early stakeholder review follows the first entry reaching prd_refined, unless the entry after it makes a review or it was already held.
  const refined = stages.findIndex(stage => stage.reaches.includes("prd_refined"));
  // One whose feedback sent the PRD back to an earlier stage comes again once that has run (Kiln Follow Your Run UI AC-PLAN-04).
  const again = !options.fromStart && earlyReviewAgain(state, !!options.designWritten) !== undefined;
  const ownEarly = ownReview(plan, "early");
  const lead = again && rows[0] && rows[0].key === state.inserted?.key ? 1 : 0;
  if (again && ownEarly !== undefined && !rows.some(row => row.key === keys[ownEarly]) && keys[ownEarly] !== options.currentKey) {
    rows.splice(lead, 0, { key: keys[ownEarly]!, title: stages[ownEarly]!.title, skill: stages[ownEarly]!.skill, reaches: stages[ownEarly]!.reaches, state: "planned" });
  }
  if ((again || !state.earlyReviewHeld && !recorded("kiln:early")) && (refined < 0 || !stages[refined + 1]?.reaches.includes("review_made"))) {
    const after = refined >= start && !options.fromStart ? rows.findIndex(row => row.key === keys[refined]) : options.fromStart ? refined : -1;
    // The refining entry may be the current row, which the caller shows before these rows.
    const current = refined >= 0 && keys[refined] === options.currentKey;
    const at = after >= 0 ? after + 1 : current || refined >= 0 && refined < start || milestones.includes("prd_refined") || again ? lead : -1;
    if (at >= 0) {
      if (at > 0) rows[at - 1]!.stop = "early";
      rows.splice(at, 0, { key: "kiln:early", title: "Early stakeholder review", skill: review.skill, reaches: ["review_made"], addedByKiln: "early", state: "planned" });
    }
  } else if (refined >= 0 && stages[refined + 1]?.reaches.includes("review_made")) {
    const row = rows.find(one => one.key === keys[refined]);
    if (row) row.stop = "early";
  }
  const finished = stages.findIndex(stage => stage.reaches.includes("requirements_finished"));
  const finishedRow = finished >= 0 ? rows.find(one => one.key === keys[finished]) : rows.at(-1);
  if (finishedRow) finishedRow.stop = "final";
  if (!recorded("kiln:final") && (finished < 0 || !stages[finished + 1]?.reaches.includes("review_made"))) {
    rows.push({ key: "kiln:final", title: "Final stakeholder review", skill: review.skill, reaches: ["review_made"], addedByKiln: "final", state: "planned" });
  }
  if (options.next && rows[0]) rows[0].state = "next";
  return rows;
}

/** A Requirements row finished before Kiln, as the record keeps it (Kiln Follow Your Run UI, "Data Models"). */
export interface RequirementBefore { key: string; title: string; skill: string }

const wholePlan = (plan: RequirementsPlan) => plannedRows(plan, { phase: "stages", earlyReviewHeld: false, designSpan: false, cursor: 0, stages: [], feedback: [], reachedByKiln: [] }, { next: false, fromStart: true });
const before = ({ key, title, skill }: PlannedRow): RequirementBefore => ({ key, title, skill });

/** Every row of the plan, Kiln's reviews included, for a PRD whose documents a person finished. */
export const finishedRequirementRows = (plan: RequirementsPlan): RequirementBefore[] => wholePlan(plan).map(before);

/**
 * The entries behind a PRD begun by hand once Kiln's first report says where it stands: those before
 * the one that comes next (`cursor`), which can be earlier than what ran when the report puts the PRD
 * back. `ran`: the entries its stages were, as `reportPlaces` gives them. `earlyReview`: Kiln won't stop at the early
 * review, because the PRD already has its design. `due`: the review Kiln makes next, which nobody made
 * before it.
 */
export function passedRequirementRows(plan: RequirementsPlan, { ran, cursor, earlyReview, due }: { ran: readonly number[]; cursor: number; earlyReview: boolean; due?: "early" | "final" | undefined }): RequirementBefore[] {
  const entries = planKeys(plan.stages);
  const own = new Set(ran.filter(at => at >= 0).map(at => entries[at]!));
  const ahead = due && ownReview(plan, due);
  const passed = new Set(entries.filter((key, at) => at < cursor && at !== ahead && !own.has(key)));
  return wholePlan(plan).filter(row => row.addedByKiln ? row.addedByKiln === "early" && earlyReview : passed.has(row.key)).map(before);
}

/** The keys of every row the plan can have, in its order, Kiln's reviews in their places. */
export const planOrder = (plan: RequirementsPlan): string[] => wholePlan(plan).map(row => row.key);
