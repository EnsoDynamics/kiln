// The run's own words and what comes next, shared by its header and the status `line` the home
// screen reads (Kiln Home Status and Navigation AC-GROUP-03, AC-TRACK-03; technical design "What a
// line says"): the working words name the activity under way, and what comes next the one after.

import { expect, it } from "vitest";
import { runningSnapshot } from "../test-support/sample-snapshots.js";
import type { RequirementsRow, RequirementsView, Snapshot } from "./snapshot.js";
import { nextWords, runSteps, runWords, wordsAreWorking } from "./run-words.js";

const requirementsAt = (rows: RequirementsRow[], waitAtEarlyReview = true): Snapshot => {
  const base = runningSnapshot();
  return { ...base, requirements: { rows, feedback: [], plan: { status: "read" } } as unknown as RequirementsView, settings: { ...base.settings, waitAtEarlyReview: { value: waitAtEarlyReview, canChange: true } } };
};

it("during the build, names the activity under way and the first row after it that isn't done", () => {
  const snapshot = runningSnapshot();
  expect(runWords(snapshot)).toEqual({ kind: "implementing", label: "Running phase 2b" });
  expect(nextWords(snapshot)).toBe("phase 3");
  // On the last row, nothing comes next.
  expect(nextWords({ ...snapshot, feature: { ...snapshot.feature, currentPhaseId: "4" } })).toBeUndefined();
});

it("during the requirements stages, names the review the running stage makes due, otherwise the plan's next row", () => {
  const write: RequirementsRow = { key: "s1", title: "Write the PRD", state: "running" };
  const refine: RequirementsRow = { key: "s2", title: "Refine the PRD", state: "planned" };
  const build: RequirementsRow = { key: "build", title: "Build", state: "planned" };
  expect(nextWords(requirementsAt([write, refine, build]))).toBe("refine the PRD");
  expect(nextWords(requirementsAt([{ ...write, state: "done" }, { ...refine, state: "running", stop: "early" }, build]))).toBe("early stakeholder review");
  // With the early review's wait off, Kiln makes it without stopping, so the next row comes next; the final review always stops.
  expect(nextWords(requirementsAt([{ ...refine, state: "running", stop: "early" }, { key: "s3", title: "Design", state: "planned" }, build], false))).toBe("design");
  expect(nextWords(requirementsAt([{ ...refine, state: "running", stop: "final" }, build], false))).toBe("final stakeholder review");
  // With no plan read, nothing is listed between the running stage and the build.
  expect(nextWords(requirementsAt([write, { key: "kiln:next", title: "Next stage", state: "planned" }, build]))).toBeUndefined();
  expect(nextWords(requirementsAt([write, build]))).toBeUndefined();
});

// Catches a run with no stage running that names the stage after the one it runs next, or nothing when no plan follows.
it("with no stage running (paused, held or not yet started), names the stage that runs next", () => {
  const written: RequirementsRow = { key: "s1", title: "Write the PRD", state: "done" };
  const refine: RequirementsRow = { key: "s2", title: "Refine the PRD", state: "next" };
  const design: RequirementsRow = { key: "s3", title: "Design", state: "planned" };
  const build: RequirementsRow = { key: "build", title: "Build", state: "planned" };
  expect(nextWords(requirementsAt([written, refine, design, build]))).toBe("refine the PRD");
  expect(nextWords(requirementsAt([written, refine, build]))).toBe("refine the PRD");
  expect(nextWords(requirementsAt([written, { ...refine, state: "planned" }, build]))).toBe("refine the PRD");
  // With no plan read, the stage that runs next isn't known.
  expect(nextWords(requirementsAt([written, { key: "kiln:next", title: "Next stage", state: "next" }, build]))).toBeUndefined();
});

it("counts carrying out a step, pausing, waiting for usage and setting up as working, and nothing else", () => {
  expect((["implementing", "pausing", "waiting", "setting_up"] as const).every(wordsAreWorking)).toBe(true);
  expect((["paused", "needs_you", "complete", "review", "interrupted", "not_started"] as const).some(wordsAreWorking)).toBe(false);
  // Open with Start not yet pressed is not working, and only Start's setting up is.
  const opened = runningSnapshot();
  expect(runWords({ ...opened, feature: { ...opened.feature, state: "not_started" } })).toEqual({ kind: "not_started", label: "Not started" });
  expect(runWords({ ...opened, feature: { ...opened.feature, state: "not_started" }, documents: { starting: true } as NonNullable<Snapshot["documents"]> }).kind).toBe("setting_up");
  expect(runWords({ ...opened, feature: { ...opened.feature, state: "not_started" }, requirements: { starting: true, rows: [] } as unknown as NonNullable<Snapshot["requirements"]> }).kind).toBe("setting_up");
});

// Catches a home line naming the row after an interrupted phase, the page's loop words lost, or Kiln's merge with no current step (Kiln Home Next Step AC-NEXT-02, AC-NEXT-04, AC-PATH-08).
it("names the step a run is on as its page does, and the interrupted phase as what a run stopped by Pause now takes up again", () => {
  const running = runningSnapshot();
  const build = "implement-from-requirements";
  expect(runSteps(running)).toEqual({ current: { title: "Phase 2b", skill: build }, following: { title: "Phase 3", skill: build } });
  // Stopped by Pause now in phase 2b: phase 2b is what the run takes up again.
  const paused = { ...running, liveControl: { pauseNow: { phase: "paused", activityKey: "2b", label: "phase 2b", requestedAt: "2026-10-17T15:50:00Z", releasedAt: "2026-10-17T15:51:00Z", stopped: true, running: [], cancel: { available: false } } } } as unknown as Snapshot;
  expect(runWords(paused).kind).toBe("paused");
  expect(runSteps(paused)).toEqual({ following: { title: "Phase 2b", skill: build } });
  // An audit loop under way: the step is named as its page counts the loop.
  const auditing = { ...running, auditLoops: { position: { audit: "delivery", loop: 2, limit: 4 } } } as unknown as Snapshot;
  expect(runSteps(auditing).current?.title).toBe("Delivery audit loop 2 · max 4");
  const fixing = { ...running, auditLoops: { position: { audit: "test", loop: 1, limit: 4, fixing: true, batch: { number: 1, of: 3 } } } } as unknown as Snapshot;
  expect(runSteps(fixing).current?.title).toBe("Fixing tests · batch 1 of 3 from test audit loop 1");
  // Kiln's own merge after delivery is the step the run is on.
  const merging = { ...running, feature: { ...running.feature, state: "complete" }, afterDelivery: { merge: { state: "running" }, pullRequests: [] } } as unknown as Snapshot;
  expect(runWords(merging)).toEqual({ kind: "implementing", label: "Merging" });
  expect(runSteps(merging)).toEqual({ current: { title: "Merging" } });
});

// Catches a home line naming an audit turned off as what follows, or the build after a working stage when no plan says what runs before it (Kiln Home Next Step AC-PATH-05, AC-NEXT-07).
it("never names an audit turned off, or an uncertain build after a working stage, as the step that follows", () => {
  const running = runningSnapshot();
  const build = "implement-from-requirements";
  const onLast = { ...running, feature: { ...running.feature, currentPhaseId: "4" } };
  const offAudit = { id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, skippedByLimit: true } as unknown as Snapshot["phases"][number];
  const testAudit = { id: "planned-test-audit", kind: "test_audit", title: "Test audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false } as unknown as Snapshot["phases"][number];
  expect(runSteps({ ...onLast, phases: [...onLast.phases, offAudit, testAudit] }).following?.skill).toBe("test-audit");
  expect(runSteps({ ...onLast, phases: [...onLast.phases, offAudit] }).following).toBeUndefined();
  expect(runSteps({ ...onLast, phases: [...onLast.phases, offAudit] }).current).toEqual({ title: "Phase 4", skill: build });

  const write: RequirementsRow = { key: "s1", title: "Write the PRD", skill: "prd-writing-standards", state: "running" };
  const buildRow: RequirementsRow = { key: "build", title: "Build", state: "planned" };
  const withPlan = (rows: RequirementsRow[], readAt?: string): Snapshot => { const at = requirementsAt(rows); return { ...at, requirements: { ...at.requirements!, plan: { status: readAt ? "read" : "none", ...(readAt ? { readAt } : {}) } } as RequirementsView }; };
  // No plan shown: the page lists nothing after the working stage, so the build is not named as what follows.
  expect(runSteps(withPlan([write, buildRow]))).toEqual({ current: { title: "Write the PRD", skill: "prd-writing-standards" } });
  // With the plan shown and the working stage its last, the build does follow.
  expect(runSteps(withPlan([write, buildRow], "2026-12-01T00:00:00Z")).following).toEqual({ title: "Build", skill: build });
});

// Catches Running now naming, and the track outlining, a phase that is stopped, paused, pausing or waiting beside the running ones (Kiln Parallel Phases AC-PAGE-03).
it("names only the phases being implemented as Running now while several hold a place", () => {
  const running = runningSnapshot();
  const build = "implement-from-requirements";
  const card = (phaseId: string, headerState: string) => ({ phaseId, key: phaseId, headerState });
  const beside = (...cards: ReturnType<typeof card>[]) => ({ ...running, inProgress: cards } as unknown as Snapshot);
  expect(runSteps(beside(card("2b", "running"), card("3", "running")))).toEqual({ current: { title: "Phases 2b and 3", skill: build }, following: { title: "Phase 4", skill: build } });
  expect(runSteps(beside(card("2b", "running"), card("3", "needs_you"), card("4", "waiting")))).toEqual({ current: { title: "Phase 2b", skill: build } });
  // A phase whose launch waits on a billing approval isn't being implemented yet.
  expect(runSteps(beside(card("2b", "running"), { ...card("3", "running"), launchHeldByBilling: true } as ReturnType<typeof card>)).current).toEqual({ title: "Phase 2b", skill: build });
  for (const state of ["needs_you", "pausing", "paused", "waiting", "interrupted"]) expect(runSteps(beside(card("2b", state), card("3", state))).current).toBeUndefined();
});

// Catches Running now's next step being the first unstarted row rather than the one the phase plan marks Next, or naming nothing once no phase is left (Kiln Parallel Phases AC-PAGE-03).
it("names the row the phase plan marks Next as what follows the phases being implemented, else the delivery audit", () => {
  const running = runningSnapshot();
  const build = "implement-from-requirements";
  const card = (phaseId: string) => ({ phaseId, key: phaseId, headerState: "running" });
  const rows = running.phases.map(row => row.id === "3" ? { ...row, state: "planned", waits: { reason: "after", phases: ["2b"] } } : row.id === "4" ? { ...row, state: "next", waits: { reason: "no_place" } } : row);
  expect(runSteps({ ...running, phases: rows, inProgress: [card("2a"), card("2b")] } as unknown as Snapshot)).toEqual({ current: { title: "Phases 2a and 2b", skill: build }, following: { title: "Phase 4", skill: build } });
  // Every phase started or done: the delivery audit follows.
  const audit = { id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false } as unknown as Snapshot["phases"][number];
  const last = { ...running, phases: [...running.phases.map(row => row.id === "3" ? { ...row, state: "implementing" } : row.id === "4" || row.id === "2b" ? { ...row, state: "done" } : row), audit], inProgress: [card("3"), card("2b")] } as unknown as Snapshot;
  expect(runSteps(last).following).toEqual({ title: "Delivery audit", skill: "delivery-audit" });
});

// Catches a run whose session Kiln can't check still named by what it was doing (Kiln Run It Again AC-LIVE-01).
it("says Checking session, which isn't working, while the run's one session can't be checked", () => {
  const unconfirmed = { since: "2026-10-17T15:47:00Z", reason: "ps timed out" };
  const running = runningSnapshot();
  const checking = { ...running, current: { ...running.current!, unconfirmed } };
  expect(runWords(checking)).toEqual({ kind: "unconfirmed", label: "Checking session" });
  const pauseNow = { activityKey: "2b", phase: "pausing" };
  expect(runWords({ ...checking, liveControl: { pauseNow } } as unknown as Snapshot).label).toBe("Checking session");
  // The hold is released: the conversation is the person's, whatever is known of its process.
  expect(runWords({ ...checking, liveControl: { pauseNow: { ...pauseNow, phase: "paused", releasedAt: "2026-10-17T15:48:00Z" } } } as unknown as Snapshot).label).toBe("Paused in phase 2b");
  for (const after of [{ merge: { state: "unconfirmed" } }, { planPush: { state: "unconfirmed" } }]) expect(runWords({ ...running, feature: { ...running.feature, state: "complete" }, afterDelivery: { pullRequests: [], ...after } } as unknown as Snapshot).label).toBe("Checking session");
  expect(wordsAreWorking("unconfirmed")).toBe(false);
});

// Catches a header or home line naming a phase, or counting as working, a run an instruction holds back; and one saying what comes next from a plan it couldn't read (Kiln Run It Again AC-HOLD-03).
it("says Needs you while an instruction is held whatever the run is at, except a missing folder, and nothing of what comes next while the run is unread", () => {
  const running = runningSnapshot();
  const heldInstruction = { receiptId: "r", command: "model", label: "Change the Audits model", whether: "the Audits model changed", origin: "browser", at: "2026-12-22T17:04:00.000Z", stopWaiting: { available: true } } as const;
  const held: Snapshot = { ...running, heldInstruction, feature: { ...running.feature, state: "needs_you", underlyingState: "implementing" } };
  expect(runWords(held)).toEqual({ kind: "needs_you", label: "Needs you" });
  const missing: Snapshot = { ...running, feature: { ...running.feature, state: "folder_missing" } };
  expect(runWords({ ...missing, heldInstruction })).toEqual(runWords(missing));
  const unread: Snapshot = { ...running, restartReviewCheckFailed: { error: "unreadable", releasedReceiptId: "r" }, feature: { ...running.feature, state: "paused" } };
  expect(runWords(unread).kind).toBe("paused");
  expect(nextWords(unread)).toBeUndefined();
  expect(runSteps(unread)).toEqual({});
  // Beside a phase that is confirmed working, what comes next is still said.
  expect(nextWords({ ...unread, feature: running.feature })).toBe("phase 3");
});
