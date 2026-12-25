// The line kiln run prints when it opens a run that is under way, where nothing in the engine has to
// run for the case (Kiln Follow Your Run UI AC-JOURNEY-04). The rest are in the integration tests of what they are about.
import { expect, it } from "vitest";
import { formatDecisionLine } from "./underway-output.js";
import type { Engine, UnderwayDecision } from "./engine/engine.js";
import { terminalColors } from "./terminal-output.js";

const line = (decision: UnderwayDecision, engine: Record<string, unknown> = {}) => formatDecisionLine(decision, {
  record: { phases: {}, plan: [] }, requirementsOpen: false, wholeRunStops: [], chosenMaximum: undefined, phasesInProgress: () => [], scheduleView: () => undefined, pauseNowPhase: () => undefined,
  auditActivity: () => undefined, stageName: (key: string) => key === "req-next" ? "stage 3" : key, titleOf: (key: string) => key, ...engine,
} as unknown as Engine, terminalColors({}, {}));
const stopped = (check: string) => ({ record: { plan: [], phases: { run: { stop: { checks: [{ name: "Phase plan reads", passed: check !== "Phase plan reads" }, { name: check, passed: false }] } } } } });

it("names the requirements stage a pause is before, never the pull request", () => {
  expect(line({ kind: "paused", beforePhaseKey: "pr" }, { requirementsOpen: true })).toBe("● Paused before stage 3. Press Resume in Kiln to go on.");
  expect(line({ kind: "paused", beforePhaseKey: "4" })).toBe("● Paused before phase 4. Press Resume in Kiln to go on.");
});

it("says a run reopened with a stage next is interrupted and waits for Resume Kiln", () => {
  expect(line({ kind: "start_stage" }, { requirementsOpen: true, restartReview: { activityKey: "req-next", action: "start" } })).toMatch(/^● Interrupted\. Press Resume Kiln on its page to go on/);
  expect(line({ kind: "start_stage" }, { requirementsOpen: true })).toBe("Ready to run the next requirements stage.");
});

it("says which of the two stopped the run: a feature branch that isn't current, or a phase plan that doesn't read", () => {
  expect(line({ kind: "plan_stop", phaseKey: "run" }, stopped("Feature branch current"))).toBe("● Nothing new starts: the feature branch isn’t current.");
  expect(line({ kind: "plan_stop", phaseKey: "run" }, stopped("Phase plan reads"))).toBe("● Nothing new starts: the phase plan doesn’t read.");
  expect(line({ kind: "plan_stop", phaseKey: "2b" })).toBe("● Phase 2b hasn’t started: the phase plan doesn’t read.");
});
