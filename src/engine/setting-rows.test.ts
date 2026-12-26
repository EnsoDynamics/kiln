// The Settings tab's rows before and after each moment (Kiln Follow Your Run UI AC-SETTINGS-01),
// and what counts as different from the person's saved settings, what a save writes and what going
// back sets (AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-04).

import { describe, expect, it } from "vitest";
import type { SavedSettings } from "../state/settings-defaults.js";
import { BRANCH_BY_START_FROM, BRANCH_CUT_FROM_BASE, BRANCH_MADE, differentSettings, goBackChange, MERGE_AFTER_EXIT, NEW_PHASES_ACCEPTED, savedChange, SETTING_ROWS, SETTING_RUN_UP, settingRows, settingsStanding, type SettingMoments, type SettingRowKey, type SettingValues } from "./setting-rows.js";

const SAVED: SavedSettings = { waitAtEarlyReview: true, phasesRun: { choice: "one_at_a_time" }, auditLoops: { deliveryLimit: 4, testLimit: 4 }, resumeAfterUsageLimit: true, keepAwake: true };
const VALUES: SettingValues = { ...SAVED, autoMerge: false, stepsOff: [], earlyMerges: false };
const BEFORE: SettingMoments = { requirements: { refined: false, early: "ahead", final: "ahead" }, runStarted: false, buildOver: false, pullRequestOpen: false, mergeStarted: false, merged: false, loopFloor: { delivery: 0, test: 0 } };
const BUILDING: SettingMoments = { ...BEFORE, runStarted: true, requirements: { refined: true, early: "passed", final: "done" } };
const OPEN: SettingMoments = { ...BUILDING, buildOver: true, pullRequestOpen: true };

const rows = (moments: Partial<SettingMoments> = {}, values: Partial<SettingValues> = {}, from = BEFORE) => settingRows({ ...VALUES, ...values }, { ...from, ...moments });
const row = (key: SettingRowKey, ...args: Parameters<typeof rows>) => rows(...args).find(one => one.key === key)!;
/** The rows that can change. */
const open = (...args: Parameters<typeof rows>) => rows(...args).filter(one => one.canChange).map(one => one.key);

describe("the rows of the Settings tab", () => {
  it("are every setting in the PRD's order, without Keep this computer awake on a cloud server", () => {
    expect(rows().map(one => one.key)).toEqual(SETTING_ROWS);
    expect(rows({ cloud: true }).map(one => one.key)).toEqual(SETTING_ROWS.filter(key => key !== "keep_awake"));
  });

  it("can all change before the run but the final review, which always waits", () => {
    expect(open()).toEqual(SETTING_ROWS.filter(key => key !== "final_review"));
    expect(row("final_review")).toEqual({ key: "final_review", canChange: false, reason: "Always waits for you", mark: "person" });
  });

  it("close one after another as the run goes on, and keep their place", () => {
    const afterStart = ["pull_request", "phases_at_once", "extra_steps", "early_merges", "delivery_audit_loops", "test_audit_loops", "resume_after_usage_limit", "keep_awake"];
    expect(open({}, {}, BUILDING)).toEqual(afterStart);
    expect(row("branch", {}, {}, BUILDING).reason).toBe("Set when the run started");
    // The build is over: what the merge still uses, and nothing the build used.
    expect(open({ buildOver: true }, {}, BUILDING)).toEqual(["pull_request", "resume_after_usage_limit", "keep_awake"]);
    for (const key of ["phases_at_once", "extra_steps", "early_merges", "delivery_audit_loops", "test_audit_loops"] as const) expect(row(key, { buildOver: true }, {}, BUILDING), key).toMatchObject({ reason: "Done", mark: "done" });
    expect(open({}, {}, OPEN)).toEqual(["resume_after_usage_limit", "keep_awake"]);
    expect(row("pull_request", {}, {}, OPEN)).toMatchObject({ reason: "Waiting for you now", mark: "person" });
    expect(open({ mergeStarted: true }, {}, OPEN)).toEqual([]);
    expect(row("pull_request", { mergeStarted: true }, {}, OPEN).reason).toBe("Done");
    expect(row("keep_awake", { mergeStarted: true }, {}, OPEN).reason).toBe("Set when the merge started");
    expect(rows({ mergeStarted: true }, {}, OPEN).map(one => one.key)).toEqual(SETTING_ROWS);
  });

  it("keep the branch a Start that failed partway made, with why, while a base can still change (AC-SETTINGS-01, AC-SAME-01)", () => {
    expect(row("branch", { branchFixed: "names" })).toEqual({ key: "branch", canChange: true, reason: BRANCH_MADE });
    expect(row("branch", { branchFixed: "bases" })).toEqual({ key: "branch", canChange: false, reason: BRANCH_MADE });
    expect(row("branch", { branchFixed: "names", settingUp: true })).toEqual({ key: "branch", canChange: false, reason: SETTING_RUN_UP });
  });

  it("close while Kiln launches the session that ends their moment, and open again if the launch ends before it ran", () => {
    expect(open({ launching: "pull_request" }, {}, BUILDING)).toEqual(["pull_request", "resume_after_usage_limit", "keep_awake"]);
    expect(row("phases_at_once", { launching: "pull_request" }, {}, BUILDING).reason).toBe("The final pull request is starting");
    expect(open({ launching: "merge" }, {}, OPEN)).toEqual([]);
    expect(row("resume_after_usage_limit", { launching: "merge" }, {}, OPEN).reason).toBe("The merge is starting");
    expect(open({}, {}, BUILDING)).toContain("phases_at_once");
  });

  it.each<[SettingMoments["requirements"], boolean, object]>([
    [{ refined: false, early: "ahead", final: "ahead" }, true, { canChange: true }],
    [{ refined: true, early: "ahead", final: "ahead" }, true, { canChange: false, reason: "Waits for you after this stage", mark: "person" }],
    [{ refined: true, early: "ahead", final: "ahead" }, false, { canChange: false, reason: "Carries on without you" }],
    [{ refined: true, early: "here", final: "ahead" }, true, { canChange: false, reason: "Waiting for you now", mark: "person" }],
    [{ refined: true, early: "working", final: "ahead" }, true, { canChange: false, reason: "Working your feedback in", mark: "person" }],
    [{ refined: true, early: "refreshing", final: "ahead" }, true, { canChange: false, reason: "Refreshing the review", mark: "person" }],
    [{ refined: true, early: "passed", final: "ahead" }, true, { canChange: false, reason: "Done", mark: "done" }],
    [{ refined: true, early: "passed", final: "ahead" }, false, { canChange: false, reason: "Carried on without you", mark: "done" }],
    [{ refined: true, early: "stops_again", final: "ahead" }, false, { canChange: false, reason: "Waits for you again after your feedback", mark: "person" }],
    [{ refined: true, early: "refreshes_again", final: "ahead" }, true, { canChange: false, reason: "Carries on without you" }],
    [{ refined: false, early: "before", final: "ahead" }, true, { canChange: false, reason: "Done before Kiln", mark: "done" }],
    [{ before: true }, true, { canChange: false, reason: "Done before Kiln", mark: "done" }],
    [{ before: true, byKiln: true }, true, { canChange: false, reason: "Done", mark: "done" }],
  ])("let the early review change until the PRD's refinement is done: %j, waiting %s", (requirements, waits, expected) => {
    expect(row("early_review", { requirements }, { waitAtEarlyReview: waits })).toEqual({ key: "early_review", value: waits, choices: [true, false], ...expected });
  });

  it.each<[SettingMoments["requirements"], string]>([
    [{ refined: true, early: "passed", final: "here" }, "Waiting for you now"], [{ refined: true, early: "passed", final: "working" }, "Working your feedback in"],
    [{ refined: true, early: "passed", final: "refreshing" }, "Refreshing the review"], [{ refined: true, early: "passed", final: "done" }, "Done"], [{ before: true }, "Done before Kiln"], [{ before: true, byKiln: true }, "Done"],
  ])("say where the final review stands: %j", (requirements, reason) => {
    expect(row("final_review", { requirements })).toMatchObject({ canChange: false, reason });
  });

  it("say what an open pull request waits for: Kiln under Merge automatically, unless it left the merge to the person", () => {
    expect(row("pull_request", {}, { autoMerge: true }, OPEN)).toMatchObject({ canChange: false, reason: "The merge is starting" });
    expect(row("pull_request", { mergeHeld: true }, { autoMerge: true }, OPEN)).toMatchObject({ canChange: false, reason: "Waiting for you now", mark: "person" });
    // One Kiln was going to start waits while Kiln exits first (AC-SETTINGS-01).
    expect(row("pull_request", { mergeWaitsForExit: true }, { autoMerge: true }, OPEN)).toMatchObject({ canChange: false, reason: MERGE_AFTER_EXIT });
  });

  it("never let an audit limit go below the loops already run", () => {
    const at = { ...BUILDING, loopFloor: { delivery: 2, test: 0 } };
    expect(row("delivery_audit_loops", {}, {}, at)).toMatchObject({ value: 4, minimum: 2, canChange: true });
    expect(row("test_audit_loops", {}, {}, at)).toMatchObject({ value: 4, minimum: 0, canChange: true });
  });

  it("are judged for the next run while new phases are offered, with early merges off until it starts", () => {
    const offered = { newPhases: "offered" as const, mergeStarted: true, merged: true, loopFloor: { delivery: 3, test: 1 } };
    expect(open(offered, { earlyMerges: true }, OPEN)).toEqual(["pull_request", "phases_at_once", "extra_steps", "delivery_audit_loops", "test_audit_loops", "resume_after_usage_limit", "keep_awake"]);
    expect(row("delivery_audit_loops", offered, {}, OPEN).minimum).toBe(0);
    expect(row("early_merges", offered, { earlyMerges: true }, OPEN)).toMatchObject({ value: false, canChange: false, reason: "Off until the new phases have started" });
    expect(row("early_review", offered, {}, OPEN)).toMatchObject({ canChange: false, reason: "Done" });
    // Start from is named only when the offer has it.
    expect(row("branch", { ...offered, startFrom: true }, {}, OPEN)).toMatchObject({ canChange: false, reason: BRANCH_BY_START_FROM });
    expect(row("branch", offered, {}, OPEN)).toMatchObject({ canChange: false, reason: BRANCH_CUT_FROM_BASE });
  });

  it("give Merge automatically chosen beside new phases to the run they start, never to the finished run once the offer is gone", () => {
    const chosen = { autoMerge: true, autoMergeNextRun: true } as const;
    const offered = { newPhases: "offered" as const, mergeStarted: true, merged: true };
    expect(row("pull_request", offered, chosen, OPEN)).toMatchObject({ value: true, canChange: true });
    expect(settingsStanding({ ...VALUES, ...chosen }, { ...OPEN, ...offered }, []).standing).toBe("own");
    expect(row("pull_request", {}, chosen, OPEN)).toMatchObject({ value: false, reason: "Waiting for you now", mark: "person" });
    expect(row("pull_request", {}, { autoMerge: true }, OPEN).value).toBe(true);
  });

  it("are all fixed once the offer is accepted, and while Kiln sets the run up", () => {
    expect(open({ newPhases: "accepted" }, {}, OPEN)).toEqual([]);
    expect(row("phases_at_once", { newPhases: "accepted" }, {}, OPEN).reason).toBe(NEW_PHASES_ACCEPTED);
    expect(open({ settingUp: true })).toEqual([]);
    expect(row("phases_at_once", { settingUp: true }).reason).toBe(SETTING_RUN_UP);
    expect(row("final_review", { settingUp: true }).reason).toBe("Always waits for you");
  });
});

describe("what differs from the saved settings", () => {
  const different = (values: Partial<SettingValues>, changedHere: Parameters<typeof differentSettings>[3] = [], moments = BEFORE, saved = SAVED) => differentSettings({ ...VALUES, ...values }, saved, settingRows({ ...VALUES, ...values }, moments), changedHere);

  it("is a row that can still change whose value isn't the saved one, whoever changed it", () => {
    expect(different({})).toEqual([]);
    expect(different({ phasesRun: { choice: "in_parallel", atMost: 2 }, keepAwake: false })).toEqual(["phases_at_once", "keep_awake"]);
    expect(different({}, [], BEFORE, { ...SAVED, auditLoops: { deliveryLimit: 2, testLimit: 4 } })).toEqual(["delivery_audit_loops"]);
  });

  it("counts a row that can't change only when the person changed it on this PRD", () => {
    const values = { phasesRun: { choice: "in_parallel", atMost: 2 }, waitAtEarlyReview: false } as const;
    expect(different(values, [], OPEN)).toEqual([]);
    expect(different(values, ["phases_at_once"], OPEN)).toEqual(["phases_at_once"]);
  });

  it("never counts what no default holds: the pull request, the steps, early merges, an audit limit of 0, or a row that isn't shown", () => {
    expect(different({ autoMerge: true, stepsOff: ["refactor_pass"], earlyMerges: true, auditLoops: { deliveryLimit: 0, testLimit: 4 } }, ["delivery_audit_loops"])).toEqual([]);
    expect(different({ keepAwake: false }, ["keep_awake"], { ...BEFORE, cloud: true })).toEqual([]);
  });

  it("saves the different rows alone, keeping the saved limit of the other audit", () => {
    const values = { ...VALUES, waitAtEarlyReview: false, auditLoops: { deliveryLimit: 2, testLimit: 0 } };
    expect(savedChange(values, { ...SAVED, auditLoops: { deliveryLimit: 4, testLimit: 3 } }, ["early_review", "delivery_audit_loops"])).toEqual({ waitAtEarlyReview: false, auditLoops: { deliveryLimit: 2, testLimit: 3 } });
  });

  it("goes back on every row that can still change, turns an audit set to 0 back on, and stops at the loops already run", () => {
    const values = { ...VALUES, waitAtEarlyReview: false, phasesRun: { choice: "in_parallel", atMost: 3 } as const, auditLoops: { deliveryLimit: 5, testLimit: 0 } };
    const saved = { ...SAVED, auditLoops: { deliveryLimit: 1, testLimit: 3 } };
    expect(goBackChange(values, saved, settingRows(values, BEFORE))).toEqual(saved);
    // The early review is past, so it stays as it was, and three delivery loops have run.
    const during = goBackChange(values, saved, settingRows(values, { ...BUILDING, loopFloor: { delivery: 3, test: 0 } }));
    expect(during).toEqual({ phasesRun: saved.phasesRun, resumeAfterUsageLimit: true, keepAwake: true, auditLoops: { deliveryLimit: 3, testLimit: 3 } });
    expect(goBackChange(values, saved, settingRows(values, OPEN)).auditLoops).toEqual({ deliveryLimit: 5, testLimit: 0 });
  });
});

describe("the line at the top of the tab", () => {
  const standing = (values: Partial<SettingValues>, moments: Partial<SettingMoments> = {}, from = BEFORE, changedHere: Parameters<typeof differentSettings>[3] = []) => {
    const now = { ...VALUES, ...values }; const at = { ...from, ...moments };
    return settingsStanding(now, at, differentSettings(now, SAVED, settingRows(now, at), changedHere));
  };
  const buttons = (yes: boolean) => ({ canSave: yes, canGoBack: yes });

  it("is the person's defaults until something differs, with the two buttons once something that can be saved does", () => {
    expect(standing({})).toEqual({ standing: "defaults", mergeStarted: false, ...buttons(false) });
    expect(standing({ keepAwake: false })).toEqual({ standing: "own", mergeStarted: false, ...buttons(true) });
  });

  it.each<Partial<SettingValues>>([{ autoMerge: true }, { stepsOff: ["test_hardening"] }, { earlyMerges: true }, { auditLoops: { deliveryLimit: 0, testLimit: 4 } }, { auditLoops: { deliveryLimit: 4, testLimit: 0 } }])("is this PRD's own with neither button for a setting no default holds: %j", values => {
    expect(standing(values)).toEqual({ standing: "own", mergeStarted: false, ...buttons(false) });
  });

  it("says what the PRD ran with once its pull request is open, and what the merge uses until the merge starts", () => {
    expect(standing({ keepAwake: false }, {}, OPEN, ["keep_awake"])).toEqual({ standing: "closed", mergeStarted: false, ...buttons(false) });
    expect(standing({}, { launching: "merge" }, OPEN)).toMatchObject({ standing: "closed", mergeStarted: true });
    expect(standing({}, { mergeStarted: true }, OPEN)).toMatchObject({ standing: "closed", mergeStarted: true });
  });

  it("offers the buttons again while new phases are offered, and says nothing can change once they are accepted (AC-DEFAULTS-01)", () => {
    expect(standing({ keepAwake: false }, { newPhases: "offered" }, OPEN)).toMatchObject({ standing: "own", ...buttons(true) });
    expect(standing({ earlyMerges: true }, { newPhases: "offered" }, OPEN)).toMatchObject({ standing: "defaults", ...buttons(false) });
    expect(standing({ keepAwake: false }, { newPhases: "accepted" }, OPEN, ["keep_awake"])).toMatchObject({ standing: "closed", mergeStarted: true, ...buttons(false) });
  });
});
