/**
 * The three optional steps of an implementation phase (Kiln Optional Implementation Steps
 * technical design, "The Setting", "The Request" and "Data Models"): which are off in the PRD's
 * settings, what a phase was asked to skip when Kiln first started it, and what a session ran
 * though the phase was asked to skip it.
 *
 *   stepsOffOf(record.settings)                       // ["test_hardening", "refactor_pass"]
 *   skipList(["test_hardening", "refactor_pass"])     // "test hardening and the refactor pass"
 *   phaseSkips(facts)                                 // { skipped: ["test_hardening"], ranAnyway: ["refactor_pass"] }
 */
import type { StepName } from "./records.js";

export const OPTIONAL_STEPS = ["deliverable_review", "test_hardening", "refactor_pass"] as const;
export type OptionalStep = (typeof OPTIONAL_STEPS)[number];

/** The progress step each optional step is. */
export const STEP_OF: Record<OptionalStep, StepName> = { deliverable_review: "Deliverable review", test_hardening: "Test hardening", refactor_pass: "Refactor pass" };

/** The method's own names, as a sentence uses them. */
export const STEP_WORDS: Record<OptionalStep, string> = { deliverable_review: "deliverable review", test_hardening: "test hardening", refactor_pass: "the refactor pass" };

/** The optional step a progress step is, if it is one. */
export function optionalStepOf(name: StepName): OptionalStep | undefined {
  return OPTIONAL_STEPS.find(step => STEP_OF[step] === name);
}

/** What a phase was asked to skip when Kiln first started it, and what a session ran anyway (only ever added to). */
export interface PhaseSteps {
  askedToSkip: OptionalStep[];
  ranAnyway: OptionalStep[];
}

/** The steps a phase skips: asked to skip, less what ran anyway. */
export interface PhaseSkips {
  skipped: OptionalStep[];
  ranAnyway: OptionalStep[];
}

const isStep = (value: unknown): value is OptionalStep => OPTIONAL_STEPS.includes(value as OptionalStep);

/** In the order the steps run, each once. */
export function inStepOrder(steps: readonly OptionalStep[]): OptionalStep[] {
  return OPTIONAL_STEPS.filter(step => steps.includes(step));
}

/** The steps that are off; absent or empty means every step is on (AC-STEPS-02). */
export function stepsOffOf(settings: { stepsOff?: OptionalStep[] }): OptionalStep[] {
  return inStepOrder(settings.stepsOff ?? []);
}

/** The settings' steps as on or off, true for on. */
export function stepsOn(settings: { stepsOff?: OptionalStep[] }): Record<OptionalStep, boolean> {
  const off = stepsOffOf(settings);
  return { deliverable_review: !off.includes("deliverable_review"), test_hardening: !off.includes("test_hardening"), refactor_pass: !off.includes("refactor_pass") };
}

/** The steps off after a change naming only the steps being changed, true for on. */
export function changedStepsOff(current: readonly OptionalStep[], change: Partial<Record<OptionalStep, boolean>>): OptionalStep[] {
  return inStepOrder(OPTIONAL_STEPS.filter(step => change[step] === undefined ? current.includes(step) : change[step] === false));
}

/** What a started phase skips and ran anyway. */
export function phaseSkips(steps: PhaseSteps): PhaseSkips {
  return { skipped: inStepOrder(steps.askedToSkip.filter(step => !steps.ranAnyway.includes(step))), ranAnyway: inStepOrder(steps.ranAnyway) };
}

/**
 * The steps joined as a sentence says them, in run order.
 *
 *   skipList(["deliverable_review", "test_hardening", "refactor_pass"])  // "deliverable review, test hardening and the refactor pass"
 */
export function skipList(steps: readonly OptionalStep[]): string {
  const words = inStepOrder(steps).map(step => STEP_WORDS[step]);
  return words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** A plan row's skips (AC-SHOW-03): whether the phase has finished, is under way or has not started. */
export interface RowSkips {
  when: "skipped" | "skipping" | "will_skip";
  steps: OptionalStep[];
  ranAnyway: OptionalStep[];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The line a phase's row shows (AC-SHOW-03), one function for the page and `kiln status`.
 *
 *   rowSkipsLine({ when: "skipped", steps: ["test_hardening", "refactor_pass"], ranAnyway: [] })
 *   // "Skipped test hardening and the refactor pass"
 *   rowSkipsLine({ when: "skipping", steps: [], ranAnyway: ["deliverable_review"] })
 *   // "Deliverable review ran, though this phase was asked to skip it"
 */
export function rowSkipsLine(skips: RowSkips): string {
  const verb = skips.when === "skipped" ? "Skipped" : skips.when === "skipping" ? "Skipping" : "Will skip";
  const parts = [
    ...(skips.steps.length ? [`${verb} ${skipList(skips.steps)}`] : []),
    ...(skips.ranAnyway.length ? [`${capital(skipList(skips.ranAnyway))} ran, though this phase was asked to skip ${skips.ranAnyway.length === 1 ? "it" : "them"}`] : []),
  ];
  return parts.join(". ");
}

/**
 * The pull request's sentence on skipped steps (AC-SHOW-04): each step with the phases that
 * skipped it out of the phases counted, or undefined when no phase skipped one.
 *
 *   skippedStepsSentence([{ skipped: ["test_hardening"], ranAnyway: [] }, { skipped: [], ranAnyway: [] }])
 *   // "Skipped steps: test hardening in 1 of 2 phases."
 */
export function skippedStepsSentence(phases: PhaseSkips[]): string | undefined {
  const counts = OPTIONAL_STEPS.map(step => ({ step, count: phases.filter(phase => phase.skipped.includes(step)).length })).filter(one => one.count > 0);
  if (!counts.length) return undefined;
  return `Skipped steps: ${counts.map(one => `${STEP_WORDS[one.step]} in ${one.count} of ${phases.length} ${phases.length === 1 ? "phase" : "phases"}`).join("; ")}.`;
}

export function assertStepsOff(value: unknown): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || !value.every(isStep)) throw new Error("Malformed optional step settings.");
}

export function assertPhaseSteps(value: unknown): void {
  if (value === undefined) return;
  const v = value as Partial<PhaseSteps>;
  if (!v || typeof v !== "object" || !Array.isArray(v.askedToSkip) || !v.askedToSkip.every(isStep) || !Array.isArray(v.ranAnyway) || !v.ranAnyway.every(isStep)) throw new Error("Malformed phase steps.");
}
