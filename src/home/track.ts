// A home line's track (Kiln Home Next Step AC-PATH-01 to 09; technical design, "Drawing the track"):
// one row from source material to merge on every unfinished line. Source material and Merge are
// marks at its two ends; PRD, Technical design, Review & plan, Build and Audits are bars between,
// each cut into its steps. The requirements steps are the installed method's plan's, grouped by the
// milestones its rows reach; a bar whose steps Kiln can't place keeps one piece for them. A step is
// done only on its own evidence, a skipped one is drawn like one to come, and at most one step is
// highlighted: the next, or the one a working line is on.
//
//   buildTrack({ plan, source: { done: true }, requirements: { finished: false, done: 1 }, build: { kind: "placeholder" },
//     audits, merge: "Merge feature/returns into develop", next: { at: { requirement: 1 }, status: "next" } })
//   // [{ key: "source", … }, { key: "prd", name: "PRD", steps: [{ title: "Write the PRD", status: "done" }, { title: "Refine the PRD", status: "next" }] }, …]

import { METHOD_SKIPS, type AuditSteps } from "./audits.js";
import { BUILD_SKILL, DELIVERY_AUDIT, TEST_AUDIT, phaseStep } from "./next-step.js";
import { planKeys, type PlanStage } from "../requirements/plan.js";
import type { PlannedPhase } from "../plan/phase-plan.js";

/** A requirements stage's own status, by its record or evidence (AC-PATH-03, AC-PATH-05). */
export type RequirementStatus = "done" | "skipped" | "to_come";
export type TrackStatus = "done" | "next" | "to_come" | "skipped" | "running_now" | "waiting_for_usage" | "needs_you";
export interface TrackStep { key: string; title: string; skill?: string; status: TrackStatus; reason?: string }
export type StageKey = "source" | "prd" | "design" | "review_plan" | "build" | "audits" | "merge";
/** One stage of the track: its key, the name it shows (Build with its count while a phase is next), and its steps in order. */
export interface TrackStage { key: StageKey; name: string; steps: TrackStep[] }

/** The stage names, in the track's order (AC-PATH-01). */
export const STAGE_NAMES: Record<StageKey, string> = { source: "Source material", prd: "PRD", design: "Technical design", review_plan: "Review & plan", build: "Build", audits: "Audits", merge: "Merge" };
const REQUIREMENT_STAGES = ["prd", "design", "review_plan"] as const;
/** The milestone that closes each requirements bar, inclusive (technical design, "One plan read per installed method"). */
const BOUNDARIES = ["prd_refined", "design_ready", "requirements_finished"] as const;

/**
 * Where a highlighted step is: the source mark, a requirements stage by its index in the plan, the build, a phase, an audit, the
 * merge, or `frontier`, the first step neither done nor skipped, for a line whose record says how far it got but names no step.
 */
export type TrackAt = "source" | { requirement: number } | "build" | { phase: string } | { phases: string[] } | "delivery_audit" | "test_audit" | "merge" | "frontier";

export interface TrackInput {
  /** The installed method's plan; without it each requirements bar is one piece. */
  stages?: readonly Pick<PlanStage, "skill" | "title" | "reaches">[];
  /** The source mark: done once the material is ready or a PRD exists; its skill, `requirements-intake` once done from an intake record, or the skill the line leads with while next. */
  source: { done: boolean; skill?: string };
  /**
   * How far the requirements reached. `status`: each plan stage's own status, by its record or evidence; without it, every stage is
   * done once `finished` (a PRD in its build), else the first `done` of the plan's stages. `designSkipped`: the work goes past the
   * technical design without one (AC-PATH-05). `reached`: the milestones a run recorded, which fill a bar's one piece when the plan
   * isn't read.
   */
  requirements: { finished: boolean; done?: number; status?: readonly RequirementStatus[]; designSkipped?: boolean; reached?: readonly string[] };
  /** The Build bar: one piece while the phases aren't known, one for a PRD built whole, or one per eligible leaf. */
  build: { kind: "placeholder" } | { kind: "whole"; done: boolean } | { kind: "phases"; leaves: readonly PlannedPhase[] };
  audits: AuditSteps;
  /** The merge, as the line names it (AC-NEXT-02, last row). */
  merge: string;
  /** The step to highlight and how; none when the evidence doesn't establish one (AC-NEXT-07, AC-NEXT-08). */
  next?: { at: TrackAt | { key: string }; status: "next" | "running_now" | "waiting_for_usage" | "needs_you" };
}

/**
 * Which requirements bar each plan stage is in, by the inclusive milestones its rows reach: up to `prd_refined` the PRD, then up to
 * `design_ready` the technical design, then up to `requirements_finished` Review & plan. A stage between a missing boundary and the
 * next one present could be in more than one bar: it is unplaced, and each bar it could be in keeps one piece for it.
 *
 *   barsOf(defaultStages)  // [0, 0, 1, 1, 1, 1, 2, 2]
 */
export function barsOf(stages: readonly Pick<PlanStage, "reaches">[]): ({ bar: number } | { between: [number, number] })[] {
  const at = BOUNDARIES.map(name => stages.findIndex(stage => stage.reaches.includes(name)));
  return stages.map((_, index) => {
    // The first bar whose boundary is at or after this stage, and the last bar whose boundary is before it.
    const after = at.findIndex(boundary => boundary >= index);
    let before = -1;
    for (let bar = 0; bar < BOUNDARIES.length; bar++) if (at[bar]! >= 0 && at[bar]! < index) before = bar;
    const from = Math.min(before + 1, BOUNDARIES.length - 1);
    const to = after >= 0 ? after : BOUNDARIES.length - 1;
    return from >= to ? { bar: to } : { between: [from, to] };
  });
}

export function buildTrack(input: TrackInput): TrackStage[] {
  if (input.next?.at === "frontier") {
    const rest = { ...input };
    delete rest.next;
    const track = buildTrack(rest);
    const first = track.flatMap(stage => stage.steps).find(one => one.status === "to_come");
    // A requirements bar's piece for steps Kiln can't place names no one step, so the frontier there highlights nothing.
    if (!first || /^requirement:(prd|design|review_plan)$/.test(first.key) && !!input.stages?.length) return track;
    return buildTrack({ ...input, next: { at: { key: first.key }, status: input.next.status } });
  }
  // Phases in progress side by side are each outlined (Kiln Parallel Phases AC-PAGE-03).
  const nextKeys = input.next && typeof input.next.at === "object" && "phases" in input.next.at ? input.next.at.phases.map(id => `phase:${id}`) : undefined;
  const nextKey = nextKeys?.[0] ?? (input.next ? keyOf(input.next.at, input.stages) : undefined);
  const step = (key: string, title: string, done: boolean, extra: { skill?: string | undefined; skipped?: string | undefined } = {}): TrackStep => {
    const status: TrackStatus = (nextKeys ? nextKeys.includes(key) : key === nextKey) && !extra.skipped ? input.next!.status : extra.skipped ? "skipped" : done ? "done" : "to_come";
    return { key, title, ...(extra.skill ? { skill: extra.skill } : {}), status, ...(status === "skipped" && extra.skipped ? { reason: extra.skipped } : {}) };
  };
  const requirements = input.requirements;
  const statusOf = (index: number): RequirementStatus => requirements.status?.[index] ?? (requirements.finished || index < (requirements.done ?? 0) ? "done" : "to_come");
  const designSkip = requirements.designSkipped ? METHOD_SKIPS : undefined;

  // The requirements bars: each placed stage a piece of its own; one piece per bar for what can't be placed.
  const bars: TrackStep[][] = [[], [], []];
  const unplaced: number[][] = [[], [], []];
  if (input.stages?.length) {
    const keys = planKeys([...input.stages]);
    barsOf(input.stages).forEach((place, index) => {
      if ("bar" in place) {
        const stage = input.stages![index]!;
        const status = statusOf(index);
        const skipped = status === "skipped" ? METHOD_SKIPS : place.bar === 1 && (status !== "done" || !requirements.status) ? designSkip : undefined;
        bars[place.bar]!.push(step(`requirement:${keys[index]}`, stage.title, status === "done", { skill: stage.skill, skipped }));
      } else for (let bar = place.between[0]; bar <= place.between[1]; bar++) unplaced[bar]!.push(index);
    });
  }
  REQUIREMENT_STAGES.forEach((stage, bar) => {
    const known = !!input.stages?.length;
    const covers = unplaced[bar]!;
    if (known && !covers.length && bars[bar]!.length) return;
    // A bar the plan places no stage in, every stage placed: the method doesn't run it (AC-PATH-05).
    if (known && !covers.length) { bars[bar]!.push(step(`requirement:${stage}`, STAGE_NAMES[stage], false, { skipped: METHOD_SKIPS })); return; }
    // A bar with steps Kiln can't place, or no plan: one piece for its unknown steps, done when every stage it may stand for is.
    const reached = !requirements.finished && !known && !!requirements.reached?.includes(BOUNDARIES[bar]!);
    const done = requirements.finished && !requirements.status || reached || known && covers.every(index => statusOf(index) === "done");
    bars[bar]!.push(step(`requirement:${stage}`, bars[bar]!.length ? `Other steps in ${STAGE_NAMES[stage]}` : STAGE_NAMES[stage], done, { skipped: bar === 1 ? designSkip : undefined }));
  });

  const build = input.build;
  const leaves = build.kind === "phases" ? build.leaves : [];
  const buildSteps = build.kind === "phases" && leaves.length ? leaves.map(leaf => step(`phase:${leaf.id}`, phaseStep(leaves, leaf), leaf.closed, { skill: BUILD_SKILL }))
    : build.kind === "whole" ? [step("build", "Build the whole PRD in one session", build.done, { skill: BUILD_SKILL })]
    : [step("build", "Build each phase the plan names", false, { skill: BUILD_SKILL })];
  const audit = (key: string, which: typeof DELIVERY_AUDIT, state: AuditSteps["delivery"]) =>
    step(key, `${which.title} of the whole PRD`, state.status === "done", { skill: which.skill, skipped: state.status === "skipped" ? state.reason ?? METHOD_SKIPS : undefined });
  const phaseNext = !!nextKey?.startsWith("phase:");
  const closed = leaves.filter(leaf => leaf.closed).length;

  return [
    { key: "source", name: STAGE_NAMES.source, steps: [step("source", "Bring in the source material", input.source.done, { skill: input.source.skill })] },
    { key: "prd", name: STAGE_NAMES.prd, steps: bars[0]! },
    { key: "design", name: STAGE_NAMES.design, steps: bars[1]! },
    { key: "review_plan", name: STAGE_NAMES.review_plan, steps: bars[2]! },
    // While the next step is a phase, Build says how many are built (AC-PATH-07).
    { key: "build", name: phaseNext ? `Build · ${closed} of ${leaves.length} ${leaves.length === 1 ? "phase" : "phases"}` : STAGE_NAMES.build, steps: buildSteps },
    { key: "audits", name: STAGE_NAMES.audits, steps: [audit("delivery_audit", DELIVERY_AUDIT, input.audits.delivery), audit("test_audit", TEST_AUDIT, input.audits.test)] },
    { key: "merge", name: STAGE_NAMES.merge, steps: [step("merge", input.merge, false)] },
  ];
}

/** A highlighted step's key. A requirements stage the plan can't place in one bar has no piece of its own, so nothing is highlighted for it. */
function keyOf(at: TrackAt | { key: string }, stages: TrackInput["stages"]): string | undefined {
  if (typeof at === "string") return at;
  if ("key" in at) return at.key;
  if ("phase" in at) return `phase:${at.phase}`;
  if ("phases" in at) return at.phases[0] === undefined ? undefined : `phase:${at.phases[0]}`;
  if (!stages?.length || !stages[at.requirement]) return undefined;
  return "bar" in barsOf(stages)[at.requirement]! ? `requirement:${planKeys([...stages])[at.requirement]}` : undefined;
}
