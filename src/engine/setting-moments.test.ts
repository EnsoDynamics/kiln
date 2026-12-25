// Where a run stands for its settings and models, read from its record (Kiln Follow Your Run UI
// AC-SETTINGS-01, AC-MODELS-04): the reviews of a PRD a person began, what an earlier run says of the
// requirements, and a merge Kiln opened that waits for the person.

import { describe, expect, it } from "vitest";
import type { ExecutionSummary } from "./continuation-state.js";
import { newRequirements, type RequirementsStage } from "../requirements/stages.js";
import type { PrdRecord } from "../state/records.js";
import { earlierRequirements, requirementsStanding, settingMoments, type MomentFacts } from "./setting-moments.js";

const AT = "2026-12-20T10:00:00Z";
const recordOf = (more: object) => ({ phases: {}, settings: {}, repositories: [], ...more }) as unknown as PrdRecord;
const FACTS: MomentFacts = { pullRequestRan: true, mergeRan: false, settingUp: false, cloud: false } as MomentFacts;

describe("the early review of a PRD begun by hand whose technical design is written", () => {
  const begun = { ...newRequirements(), begunBefore: true };
  const early = (record: object, designWritten = true) => { const standing = requirementsStanding(recordOf(record), undefined, { designWritten }); return "early" in standing ? standing.early : undefined; };
  it("is over, as Kiln never stops there, and still ahead without the design", () => {
    expect(early({ requirements: begun })).toBe("before");
    expect(early({ requirements: begun, startedAt: AT })).toBe("before");
    expect(early({ requirements: begun, startedAt: AT }, false)).toBe("ahead");
    // A design Kiln wrote itself in this run: the review was passed here, not before Kiln.
    expect(early({ requirements: newRequirements(), startedAt: AT })).toBe("passed");
  });
  it("comes again when its feedback sent the PRD back, as the plan says, until the design is written (Kiln Follow Your Run UI AC-PLAN-04)", () => {
    const held = { ...newRequirements(), earlyReviewHeld: true as const };
    expect(early({ requirements: { ...held, stopAgain: true }, startedAt: AT }, false)).toBe("stops_again");
    expect(early({ requirements: { ...held, refreshAsked: true }, startedAt: AT }, false)).toBe("refreshes_again");
    expect(early({ requirements: held, startedAt: AT }, false)).toBe("passed");
    expect(early({ requirements: { ...held, stopAgain: true }, startedAt: AT })).toBe("passed");
  });
});

describe("a review that is being made again", () => {
  const at = (kind: "early" | "final", refreshing: "feedback" | "recheck") => requirementsStanding(recordOf({ startedAt: AT, requirements: newRequirements() }), { kind, refreshing }, { designWritten: true });
  it.each(["early", "final"] as const)("says at the %s review whether feedback is worked in or the review is refreshed after Recheck the documents (AC-SETTINGS-01)", kind => {
    expect(at(kind, "recheck")).toMatchObject({ [kind]: "refreshing" });
    expect(at(kind, "feedback")).toMatchObject({ [kind]: "working" });
  });
});

describe("what an earlier run of Kiln's says of the requirements", () => {
  const stage = (reaches: string[]) => ({ activityId: "s1", key: "k", task: "stage", ran: [], reaches, startedAt: AT }) as unknown as RequirementsStage;
  const summaries = (...ids: string[]) => ({ continuation: { executions: ids.map(archiveId => ({ archiveId })) } });
  const archive = (runs: Record<string, object>) => (summary: ExecutionSummary) => { const run = runs[summary.archiveId]; if (!run) throw new Error("unreadable"); return recordOf(run); };

  it("is the latest one that ran stages, a run that can't be read passed over, and nothing for a run with its own", () => {
    const byHand = { requirements: { ...newRequirements(), begunBefore: true, stages: [stage(["requirements_finished"])] } };
    const all = { requirements: { ...newRequirements(), stages: [stage(["design_ready"])] } };
    expect(earlierRequirements(recordOf(summaries("a", "b")), archive({ a: byHand, b: {} }))).toEqual({ designBefore: true });
    expect(earlierRequirements(recordOf(summaries("a", "b")), archive({ a: byHand, b: all }))).toEqual({ designBefore: false });
    expect(earlierRequirements(recordOf(summaries("a", "gone")), archive({ a: all }))).toEqual({ designBefore: false });
    expect(earlierRequirements(recordOf(summaries("a")), archive({ a: {} }))).toBeUndefined();
    expect(earlierRequirements(recordOf({ ...summaries("a"), requirements: newRequirements() }), archive({ a: all }))).toBeUndefined();
  });
});

describe("a merge that waits for the person under Merge automatically", () => {
  const merge = { afterDelivery: { sequence: 1, merge: { operationId: "m1", openedAt: AT, via: "auto" }, autoMerge: { outcome: "started", at: AT } }, completedAt: AT, settings: { autoMerge: true } };
  const held = (phases: object, more: object = {}) => settingMoments(recordOf({ ...merge, phases, ...more }), FACTS).mergeHeld;
  it("is one that stopped before its agent ran, or that a billing question holds, and not one on its way", () => {
    expect(held({})).toBeUndefined();
    expect(held({ merge: { sessionIds: [], stop: { kind: "blocked", at: AT } } })).toBe(true);
    expect(held({}, { billing: { hold: { phaseKey: "merge" } } })).toBe(true);
  });
  it("is held back while Kiln exits only when Kiln was going to start it itself (AC-SETTINGS-01)", () => {
    const waits = (more: object, facts: Partial<MomentFacts> = {}) => settingMoments(recordOf({ completedAt: AT, settings: { autoMerge: true }, pullRequests: [{ repository: "acme/shop", number: 1, state: "open" }], afterDelivery: { pullRequests: [] }, ...more }), { ...FACTS, exiting: true, ...facts }).mergeWaitsForExit;
    expect(waits({})).toBe(true);
    expect(waits({}, { exiting: undefined } as never)).toBeUndefined();
    expect(waits({ settings: {} })).toBeUndefined();
    expect(waits({}, { mergeRan: true })).toBeUndefined();
    expect(waits({ afterDelivery: { pullRequests: [], autoMerge: { outcome: "held", at: AT } } })).toBeUndefined();
  });
  it("lets the audit limits be judged by the loops run once a finished run works again, until its next pull request session (AC-PLAN-02)", () => {
    const loop = (kind: string, number: number) => ({ kind, number, activityKey: `audit-${kind}-${number}`, at: AT });
    const record = recordOf({ completedAt: AT, auditLoops: { epochs: [], loops: [loop("delivery", 1), loop("delivery", 2)], atPullRequest: { at: AT, deliveryLimit: 4, testLimit: 4 } } });
    const floor = (facts: Partial<MomentFacts>) => settingMoments(record, { ...FACTS, ...facts }).loopFloor.delivery;
    expect(floor({})).toBe(0);
    expect(floor({ workingAgain: true, pullRequestRan: true })).toBe(0);
    expect(floor({ workingAgain: true, pullRequestRan: false })).toBe(2);
  });
  it("counts the pull request as open only once its session has finished, so Final pull request can change until then (Kiln Follow Your Run UI AC-SETTINGS-01)", () => {
    const record = recordOf({ startedAt: AT, auditLoops: { epochs: [], loops: [] } });
    expect(settingMoments(record, FACTS)).toMatchObject({ buildOver: true, pullRequestOpen: false });
    expect(settingMoments({ ...record, completedAt: AT }, FACTS)).toMatchObject({ buildOver: true, pullRequestOpen: true });
  });
  it("fixes nothing for the finish to come once the run is working again (Kiln Follow Your Run UI AC-MERGE-02)", () => {
    const record = recordOf({ ...merge, afterDelivery: { ...merge.afterDelivery, autoMerge: { outcome: "refused", at: AT } } });
    expect(settingMoments(record, { ...FACTS, mergeRan: true })).toMatchObject({ buildOver: true, pullRequestOpen: true, mergeStarted: true, mergeHeld: true });
    const again = settingMoments(record, { ...FACTS, pullRequestRan: false, mergeRan: true, workingAgain: true });
    expect(again).toMatchObject({ buildOver: false, pullRequestOpen: false, mergeStarted: false, merged: false });
    expect(again.mergeHeld).toBeUndefined();
  });
});
