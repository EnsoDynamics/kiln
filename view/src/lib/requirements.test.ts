// What the requirements screens say about a stage (Kiln Requirements Stages AC-PLAN-01,
// AC-STAGE-03): its place in the plan, its skill line, and the paused copy that names
// a stage as a stage, never as a phase.
process.env.TZ = "America/New_York";

import { expect, it } from "vitest";
import type { RequirementsRow, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { activityInSentence, pausedAfter, pausedStage, phaseOfTotal } from "./progress.js";
import { skillVerb, stageMark, stageOfTotal, stagePosition } from "./requirements.js";

const ID = "6680a260-0000-4000-8000-000000000002";
const row = (key: string, title: string, change: Partial<RequirementsRow> = {}): RequirementsRow => ({ key, title, skill: key.split("#")[0]!, state: "planned", ...change });
const rows = (): RequirementsRow[] => [
  row("prd-writing-standards#1", "Write the PRD", { state: "done", activityId: "6680a260-0000-4000-8000-000000000001", startedAt: "2026-11-27T14:00:00Z", finishedAt: "2026-11-27T14:38:00Z", pushedSha: "7c2e4f1aaaaaaaa" }),
  row("autonomous-prd-refinement#1", "Refine the PRD", { state: "running", activityId: ID, startedAt: "2026-11-27T14:40:00Z", stop: "early" }),
  row("kiln:early", "Early stakeholder review", { addedByKiln: "early" }),
  row("phase-split#1", "Phase plan", { stop: "final" }),
  { key: "build", title: "Build", state: "planned" },
];
const snapshotWith = (change: Partial<RequirementsView> = {}, state: Snapshot["feature"]["state"] = "implementing", base: Snapshot = runningSnapshot()): Snapshot => ({
  ...base, feature: { ...base.feature, state, phasesTotal: 0, phasesDone: 0 },
  requirements: { origin: { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: [], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" }, plan: { status: "read", agent: "Claude Code", canReadAgain: true }, rows: rows(), feedback: [], ...change },
});

it("places a stage in the plan by its activity, counting stages and never the build", () => {
  const snapshot = snapshotWith();
  expect(stagePosition(snapshot, `req-${ID}`)).toMatchObject({ number: 2, total: 4, mark: "R2", row: { title: "Refine the PRD" } });
  expect(stageOfTotal(stagePosition(snapshot, `req-${ID}`))).toBe("Requirements stage 2 of 4");
  expect(stageOfTotal(stagePosition(snapshot, "req-unknown"))).toBe("Requirements stage");
  expect(stagePosition(snapshot, undefined)).toBeUndefined();
  // The Next stage row stands for whichever stage the first session finds: marked N, and never counted.
  const NEXT = "6680a260-0000-4000-8000-000000000009";
  const byHand = snapshotWith({ rows: [row("kiln:next", "Next stage", { state: "running", activityId: NEXT }), ...rows()] });
  expect(byHand.requirements!.rows.map(one => stageMark(byHand, one))).toEqual(["N", "R1", "R2", "R3", "R4", "B"]);
  expect(stagePosition(byHand, `req-${NEXT}`)).toEqual({ row: byHand.requirements!.rows[0], total: 4, mark: "N" });
  expect(stageOfTotal(stagePosition(byHand, `req-${NEXT}`))).toBe("Requirements stage");
  expect(phaseOfTotal(snapshot, `req-${ID}`)).toBe("requirements stage 2 of 4");
  expect(activityInSentence(`req-${ID}`, snapshot)).toBe("Refine the PRD");
});

it("says what a stage's skill did, does or will do", () => {
  const [done, running, early] = rows();
  expect([done!, running!, early!].map(skillVerb)).toEqual(["Ran", "Running", "Will run"]);
  // One that stopped or waits never claims to be running still (Kiln Run It Again AC-LIVE-01).
  for (const state of ["needs_you", "waiting"] as const) expect(skillVerb({ ...running!, state })).toBe("Started");
});

it("names the stages a run paused in its requirements stands between", () => {
  // Paused between stages: the stage that finished and the one Start launches, by title.
  const between = snapshotWith({}, "paused");
  between.pause = { pending: false, active: true, requestedAt: "2026-11-27T14:10:00Z" };
  expect(pausedAfter(between)).toEqual({ name: "Write the PRD", doneAt: "2026-11-27T14:38:00Z" });
  expect(pausedStage(between)).toEqual({ title: "Refine the PRD", key: "autonomous-prd-refinement#1" });
  // Paused right before auto-starting the build after final-review feedback.
  const allDone = rows().map(r => r.key === "build" ? r : { ...r, state: "done" as const });
  expect(pausedStage(snapshotWith({ rows: allDone, afterFinalFeedback: "build" }, "paused"))).toEqual({ title: "the build", key: "build" });
  // Once the phase plan is written the rows are phases again.
  const built = snapshotWith({}, "paused");
  expect(pausedStage({ ...built, feature: { ...built.feature, phasesTotal: 3 } })).toBeUndefined();
});
