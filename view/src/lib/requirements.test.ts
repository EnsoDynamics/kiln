// What the requirements screens say about a stage (Kiln Requirements Stages AC-PLAN-01,
// AC-STAGE-03): its place in the plan, its state pill, skill line, facts and stop tag, and the
// header and Needs you copy that names a stage as a stage, never as a phase.
process.env.TZ = "America/New_York";

import { expect, it } from "vitest";
import type { RequirementsRow, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { needsYouCrashedSnapshot, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { activityInSentence, headerState, needsYouCopy, pausedStages, phaseOfTotal } from "./progress.js";
import { reviewRow, rowFacts, rowLook, skillVerb, stageCount, stageMark, stageOfTotal, stagePosition, stagesDone, stopTag } from "./requirements.js";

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
const now = Date.parse("2026-11-27T16:20:00Z");

it("places a stage in the plan by its activity, counting stages and never the build", () => {
  const snapshot = snapshotWith();
  expect(stagePosition(snapshot, `req-${ID}`)).toMatchObject({ number: 2, total: 4, mark: "R2", row: { title: "Refine the PRD" } });
  expect(stageOfTotal(stagePosition(snapshot, `req-${ID}`))).toBe("Requirements stage 2 of 4");
  expect(stageOfTotal(stagePosition(snapshot, "req-unknown"))).toBe("Requirements stage");
  expect(stagePosition(snapshot, undefined)).toBeUndefined();
  expect(stagesDone(snapshot)).toBe("1 of 4 requirements stages done");
  // The Next stage row stands for whichever stage the first session finds: marked N, and never counted.
  const NEXT = "6680a260-0000-4000-8000-000000000009";
  const byHand = snapshotWith({ rows: [row("kiln:next", "Next stage", { state: "running", activityId: NEXT }), ...rows()] });
  expect(byHand.requirements!.rows.map(one => stageMark(byHand, one))).toEqual(["N", "R1", "R2", "R3", "R4", "B"]);
  expect(stagePosition(byHand, `req-${NEXT}`)).toEqual({ row: byHand.requirements!.rows[0], total: 4, mark: "N" });
  expect(stageOfTotal(stagePosition(byHand, `req-${NEXT}`))).toBe("Requirements stage");
  expect(stageCount(byHand)).toBe(4);
  expect(stagesDone(byHand)).toBe("1 of 4 requirements stages done");
  expect(phaseOfTotal(snapshot, `req-${ID}`)).toBe("requirements stage 2 of 4");
  expect(activityInSentence(`req-${ID}`, snapshot)).toBe("Refine the PRD");
});

it("gives each row its state, skill line and facts, with the build after the plan until the final review", () => {
  const snapshot = snapshotWith();
  const [done, running, early, , build] = rows();
  expect(rowLook(done!, snapshot)).toMatchObject({ circle: "done", pill: "green-tint", text: "Done" });
  expect(rowLook(running!, snapshot)).toMatchObject({ circle: "implementing", pill: "red", spin: true, text: "Running" });
  expect(rowLook(early!, snapshot)).toMatchObject({ pill: "dashed", text: "Planned" });
  expect(rowLook({ ...early!, state: "needs_you" }, snapshot)).toMatchObject({ circle: "amber", pill: "amber", text: "Needs you" });
  expect(rowLook(build!, snapshot).text).toBe("After the plan");
  expect(rowLook(build!, snapshotWith({}, "final_review")).text).toBe("Next");
  expect([done!, running!, early!].map(skillVerb)).toEqual(["Ran", "Running", "Will run"]);
  // Stages that stopped or wait never claim to still be running (Kiln Run It Again AC-LIVE-01).
  expect(skillVerb({ ...running!, state: "needs_you" })).toBe("Started");
  expect(skillVerb({ ...running!, state: "waiting" })).toBe("Started");
  // Disconnected rows never spin and mark running/waiting/unconfirmed as Last known.
  expect(rowLook(running!, snapshot, false)).toEqual({ circle: "amber", pill: "amber-outline", text: "Last known: Running" });
  expect(rowLook({ ...running!, state: "waiting" }, snapshot, false)).toEqual({ circle: "amber", pill: "amber-outline", text: "Last known: Waiting" });
  expect(rowLook({ ...running!, unconfirmed: { since: "2026-11-27T14:45:00Z", reason: "EPERM" } }, snapshot, false)).toEqual({ circle: "amber", pill: "amber-outline", text: "Last known: Checking session" });
  expect(rowFacts(done!, now)).toBe("38m · pushed 7c2e4f1");
  expect(rowFacts(running!, now)).toBe("Started 9:40 AM · 1h 40m");
  expect(rowFacts(early!, now)).toBeUndefined();
  // A review Kiln took from a person's own session has no session time to show.
  expect(rowFacts({ ...done!, noSession: true }, now)).toBe("pushed 7c2e4f1");
  // A stage marked complete never reads as passed (waivers AC-WAIVE-10).
  expect(rowFacts({ ...done!, waivedChecks: 1 }, now)).toBe("38m · pushed 7c2e4f1 · 1 check waived");
});

it("marks the review a run waits at on its own row, and each stop where Kiln's review row or the stage before it stands", () => {
  const review = { kind: "early" as const, file: "docs/prds/count-boxes/count-boxes-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" };
  const reviewed = rows().map(one => one.key === "build" || one.key === "phase-split#1" ? one : { ...one, state: "done" as const });
  const atReview = snapshotWith({ review, rows: reviewed }, "early_review");
  expect(reviewRow(atReview)?.key).toBe("kiln:early");
  expect(rowLook(reviewed[2]!, atReview)).toMatchObject({ pill: "red", text: "Waiting for you" });
  expect(rowLook(reviewed[0]!, atReview).text).toBe("Done");
  expect(reviewRow(snapshotWith())).toBeUndefined();
  const all = rows();
  expect(stopTag(all[2]!, all, true)).toBe("Kiln waits for you here");
  expect(stopTag(all[2]!, all, false)).toBe("Kiln carries on from here without waiting");
  // The tag sits on the review row, never on the stage before it.
  expect(stopTag(all[1]!, all, true)).toBeUndefined();
  expect(stopTag(all[0]!, all, true)).toBeUndefined();
  // The method's own review entry is the review row when Kiln adds none: the row after the one marked with the stop.
  const methodReview = [{ ...all[1]!, stop: "final" as const }, { ...all[3]!, key: "stakeholder-review-package#1" }];
  expect(stopTag(methodReview[1]!, methodReview, true)).toBe("Kiln always stops here");
  expect(stopTag(methodReview[0]!, methodReview, true)).toBeUndefined();
  // With no plan, Kiln's review row is known by its key alone.
  const bare: RequirementsRow = { key: "kiln:early", title: "Early stakeholder review", state: "planned" };
  expect(stopTag(bare, [bare], true)).toBe("Kiln waits for you here");
  // Past a review, its row keeps no tag; while the run waits there, it does.
  expect(stopTag({ ...all[2]!, state: "done" }, all, true)).toBeUndefined();
  expect(stopTag({ ...all[2]!, state: "done" }, all, true, true)).toBe("Kiln waits for you here");
});

it("heads a review as a wait for the person, and a stopped stage by its place and title", () => {
  const review = { kind: "early" as const, file: "f.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" };
  expect(headerState(snapshotWith({ review }, "early_review"), true, new Date(now))).toMatchObject({ kind: "review", label: "Waiting for your review", facts: ["The PRD is written and refined, and no design work has started. Nothing is spent while Kiln waits."] });
  expect(headerState(snapshotWith({ review: { ...review, kind: "final" } }, "final_review"), true, new Date(now))).toMatchObject({ kind: "review", label: "Waiting for your final review" });
  expect(headerState(snapshotWith({ review: { ...review, kind: "final" }, build: { noPhasePlan: true, refinementConfirmation: "not_needed" } }, "final_review"), true, new Date(now)).facts[0]).toContain("there is no phase plan");
  expect(headerState(snapshotWith({ review: { ...review, kind: "final" }, build: { startRefusal: "Missing phase.", refinementConfirmation: "not_needed" } }, "final_review"), true, new Date(now)).facts).toEqual(["Your feedback is worked in, but Kiln couldn't start the build."]);
  expect(headerState(snapshotWith({ afterFinalFeedback: "review" }, "implementing"), true, new Date(now))).toMatchObject({ kind: "implementing", label: "Working in your feedback", facts: ["Then Kiln shows you the final review again."] });
  expect(headerState(snapshotWith({ afterFinalFeedback: "build" }, "implementing"), true, new Date(now))).toMatchObject({ kind: "implementing", label: "Working in your feedback", facts: ["Then Kiln starts the build. You can leave this."] });
  const stopped = needsYouCrashedSnapshot();
  const stop = { ...stopped.needsYou!, phaseId: `req-${ID}` };
  const needsYou = snapshotWith({ rows: rows().map(one => one.activityId === ID ? { ...one, state: "needs_you" as const } : one) }, "needs_you", { ...stopped, needsYou: stop });
  const header = headerState(needsYou, true, new Date(now));
  expect(header).toMatchObject({ kind: "needs_you", label: "Needs you" });
  expect(header.facts[0]).toBe("Requirements stage 2 of 4 · Refine the PRD");
  const copy = needsYouCopy(stop, needsYou.settings, new Date(now), false, false, "Claude Code", "Refine the PRD");
  expect(JSON.stringify(copy)).not.toMatch(/phase|Phase req-/);
  expect(copy.finishTitle).toBe("Finish this stage with Claude, the way you normally would");
  expect(copy.footnote).toBe("Later stages wait until this passes.");
});

it("counts stages and names them on the paused and disconnected headers of a run still in its requirements", () => {
  // Paused between stages: the stage that finished and the one Start launches, by title.
  expect(pausedStages(snapshotWith({}, "paused"))).toEqual({ after: { title: "Write the PRD", doneAt: "2026-11-27T14:38:00Z" }, next: { title: "Refine the PRD", key: "autonomous-prd-refinement#1" } });
  // Paused right before auto-starting the build after final-review feedback.
  const allDone = rows().map(r => r.key === "build" ? r : { ...r, state: "done" as const });
  expect(pausedStages(snapshotWith({ rows: allDone, afterFinalFeedback: "build" }, "paused"))).toEqual({ after: { title: "Phase plan", doneAt: undefined }, next: { title: "the build", key: "build" } });
  expect(headerState(snapshotWith({}, "paused"), true, new Date(now)).facts).toEqual(["1 of 4 requirements stages done"]);
  // Once the phase plan is written the rows are phases again.
  const built = snapshotWith({}, "paused");
  expect(pausedStages({ ...built, feature: { ...built.feature, phasesTotal: 3 } })).toBeUndefined();
  // A review on screen when the connection dropped is named as the review, never as a phase.
  const review = { kind: "early" as const, file: "f.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" };
  const lost = snapshotWith({ review }, "early_review");
  expect(headerState({ ...lost, feature: { ...lost.feature, currentPhaseId: undefined }, current: undefined }, false, new Date(now))).toMatchObject({ kind: "interrupted", label: "Last known: waiting for your review", facts: ["1 of 4 requirements stages done"] });
});
