// The bar, the header line and the plan worked out from a snapshot (Kiln Follow Your Run UI
// AC-JOURNEY-01 to 04, AC-START-02, AC-PLAN-01, AC-PLAN-03): one PRD of nine requirements stages and
// eight phases, taken through the states of the approved mockups, whose words these are. What the
// engine feeds in is proved in the engine and requirements integration tests, and how the page draws it in the
// screen and browser tests.

import { describe, expect, it } from "vitest";
import { auditLoopsView, completeSnapshot, folderMissingSnapshot, needsYouMessageSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import { audits, bare, building, DONE_STAGES, HOUR, NAMES, phase, phases, requirements, stages } from "../test-support/run-states.js";
import { mergeSnapshot, mergingSnapshot } from "../test-support/merge-samples.js";
import type { HeaderPhaseState, PlanWaitView } from "./parallel-view.js";
import type { PhaseView, RequirementsRow, RequirementsView, Snapshot } from "./snapshot.js";
import { mergesByItself } from "./run-state.js";
import { withRunView, type PlanRowView, type RunFacts } from "./run-view.js";

const drawn = (snapshot: Snapshot, facts: RunFacts = {}) => {
  const view = withRunView(structuredClone(snapshot), facts);
  const [requirementsPart, phasesPart, auditsPart, mergePart] = view.plan!.sections;
  const row = (key: string): PlanRowView => view.plan!.sections.flatMap(one => one.rows).find(one => one.key === key)!;
  return { ...view, header: view.header!, journey: view.journey!, marker: view.journey!.marker, plan: view.plan!, sections: { requirements: requirementsPart!, phases: phasesPart!, audits: auditsPart!, merge: mergePart! }, row,
    says: `${view.header!.words} / ${[view.header!.beside?.label, view.header!.beside?.value].filter(Boolean).join(": ")}`, percent: Math.round(view.journey!.fill * 1000) / 10, parts: view.journey!.parts.map(part => part.words) };
};

const FOUND = { prd: { file: "customer-returns-prd.md", criteriaCount: 31 }, assumptions: null };

describe("the requirements", () => {
  it("before Start, is ready on the start page with every part ahead", () => {
    const view = drawn(requirements(stages(0), "not_started"));
    expect(view.page).toBe("start");
    expect(view.says).toBe("Not started / Starting from: Source material, 1 file");
    expect(view.marker).toMatchObject({ words: "Ready to start · the requirements", target: { place: "start" } });
    expect(view.parts).toEqual(["9 stages", "Planned at the end of requirements", "Delivery audit, then test audit", "Final pull request"]);
    expect([view.percent, view.plan.count]).toEqual([0, "0 of 9 stages"]);
    expect(view.sections.requirements.rows.map(row => row.circle)).toEqual(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9"]);
    expect(view.sections.phases.line).toBe("The phases appear here once Split into phases has run.");
    // Both stops are marked on their own rows, and the one press at the end on its.
    expect(["s3", "s9", "merge", "s2"].map(key => view.row(key).tags?.[0]?.text)).toEqual(["Waits for you", "Waits for you", "Waits for you", undefined]);
    // With the early review's wait off, only the final one waits.
    const base = requirements(stages(0), "not_started");
    expect(drawn({ ...base, settings: { ...base.settings, waitAtEarlyReview: { value: false, canChange: true } } }).row("s3").tags).toBeUndefined();
  });

  it("while a stage runs, names it by number beside the feature and by title on the bar, with the next stop", () => {
    const view = drawn(requirements(stages(1, "running"), "implementing"));
    expect(view.page).toBe("run");
    expect(view.says).toBe("Running stage 2 / Next stop for you: The early stakeholder review, at stage 3");
    expect(view.marker).toMatchObject({ words: "Now · Refine the PRD", lastKnown: "Last known: running Refine the PRD", target: { place: "work", key: "req-a2" } });
    expect([view.percent, view.parts[0], view.plan.count]).toEqual([4.2, "1 of 9 done", "1 of 9 stages"]);
    expect(view.sections.requirements).toMatchObject({ count: "1 of 9 stages done", standing: "Stage 2 running", open: true });
    expect(view.sections.requirements.rows.map(row => row.pill)).toEqual(["Done", "Running", "Next", ...Array(6).fill("Planned")]);
    // With the technical design written Kiln won't stop at the early review, so nothing says it will (AC-PLAN-04).
    const designed = drawn(requirements(stages(1, "running"), "implementing", { designWritten: true }));
    expect([designed.row("s3").tags, designed.header.beside?.value]).toEqual([undefined, "The final stakeholder review, at stage 9"]);
    // Past the early review, the final one is the next stop.
    expect(drawn(requirements(stages(4, "running"), "implementing")).header.beside).toEqual({ label: "Next stop for you", value: "The final stakeholder review, at stage 9" });
  });

  it("at a review, needs the person on the start page, with what the review makes ready", () => {
    const early = drawn(requirements(stages(2, "needs_you"), "early_review", { atReview: "early" }));
    // Its row is the one that stands there: the note that it will wait is over.
    expect(early.row("req-a3").tags).toBeUndefined();
    expect([early.page, early.says, early.marker.words, early.percent, early.plan.count]).toEqual(["start", "Needs you / Waiting for you: Your early stakeholder review", "Needs you · your early review", 6.9, "2 of 9 stages"]);
    const final = drawn(requirements(stages(8, "needs_you"), "final_review", { atReview: "final" }), { plannedPhases: phases(0) });
    expect([final.page, final.says, final.marker.words, final.percent]).toEqual(["start", "Needs you / Waiting for you: Your final stakeholder review", "Needs you · your final review", 23.6]);
    expect(final.parts.slice(0, 2)).toEqual(["8 of 9 done", "8 planned"]);
    expect(final.row("req-a9").tags).toBeUndefined();
    // The phases are there to read, so the finished stages step back; nothing starts before the person answers.
    expect([final.plan.count, final.sections.requirements.open, final.sections.phases.open, final.sections.phases.standing]).toEqual(["0 of 8 phases", false, true, "Not started"]);
    expect(final.sections.phases.rows.map(row => row.pill)).toEqual(Array(8).fill("Planned"));
  });

  it("once the phases are planned ahead of the final review, carries each one's row for its model and Change, which the snapshot lists only at that review (AC-PLAN-02)", () => {
    const working = requirements(stages(8, "running"), "implementing");
    expect(drawn(working, { plannedPhases: phases(0) }).plan.plannedPhases).toEqual(phases(0));
    expect(drawn(working).plan.plannedPhases).toBeUndefined();
    // Listed by the snapshot itself, they aren't said twice.
    expect(drawn({ ...working, phases: phases(0) }, { plannedPhases: phases(0) }).plan.plannedPhases).toBeUndefined();
  });

  it("while feedback is worked in, stays on the start page and says the review comes next", () => {
    const rows = [...stages(9), { key: "fb", title: "Feedback", state: "running" as const, activityId: "f1", task: "feedback" as const }];
    const view = drawn(requirements(rows, "implementing", { atReview: "final", returnsToReview: true } as Partial<RequirementsView>), { plannedPhases: phases(0) });
    expect([view.page, view.says, view.marker.words, view.marker.lastKnown]).toEqual(["start", "Working your feedback in / Next: Your final stakeholder review", "Now · working your feedback in", "Last known: working your feedback in"]);
    // It is worked in under the review's own row, which isn't over, and adds no row to the plan.
    expect(view.sections.requirements).toMatchObject({ count: "8 of 9 stages done", standing: "Working your feedback in" });
    expect(view.sections.requirements.rows).toHaveLength(9);
    // It stays the review's page when that session stops, waits for usage or is held.
    for (const state of ["needs_you", "waiting", "paused"] as const) expect(drawn(requirements(rows, state, { atReview: "final", returnsToReview: true } as Partial<RequirementsView>)).page).toBe("start");
    expect(drawn(requirements(rows, "needs_you")).page).toBe("run");
    // A review made again without feedback is refreshed, in the header and on the marker alike.
    const again = drawn(requirements(stages(8, "running").map((row, i) => i === 8 ? { ...row, refreshing: "recheck" as const } : row), "implementing", { atReview: "final", returnsToReview: true } as Partial<RequirementsView>));
    expect([again.header.words, again.marker.words]).toEqual(["Refreshing the review", "Now · refreshing the review"]);
  });

  it("keeps the stages closed on the plan while feedback on the final review is worked in, as at that review (AC-PLAN-01)", () => {
    const working = (atReview?: "final") => drawn(requirements(stages(8, "running"), "implementing", atReview ? { atReview } : {}), { plannedPhases: phases(0) }).sections.requirements.open;
    expect([working(), working("final")]).toEqual([true, false]);
  });

  it("says a review waits for the person only while Kiln will stop there, not one it goes on from (AC-PLAN-04)", () => {
    // The final review made again before the build that follows it, and the early one only refreshed: between two sessions the row stands planned.
    const tags = (done: number, more: Partial<RequirementsView>) => drawn(requirements(stages(done), "implementing", more)).row(`s${done + 1}`).tags?.[0]?.text;
    expect([tags(8, { afterFinalFeedback: "build" }), tags(8, { afterFinalFeedback: "review" }), tags(8, {})]).toEqual([undefined, "Waits for you", "Waits for you"]);
    // With the refinement still to confirm, Kiln stops there whatever was chosen.
    expect(tags(8, { afterFinalFeedback: "build", afterFinalFeedbackNeedsConfirmation: true })).toBe("Waits for you");
    expect([tags(2, { atReview: "early", refreshing: "recheck" }), tags(2, { atReview: "early", refreshing: "recheck", returnsToReview: true })]).toEqual([undefined, "Waits for you"]);
  });

  it("counts a stage marked done before its session named it, and never one still to be named (AC-JOURNEY-02)", () => {
    const unread = { plan: { status: "none" } as unknown as RequirementsView["plan"] };
    const named = (state: RequirementsRow["state"], more: Partial<RequirementsRow> = {}) => drawn(requirements([{ key: "a", title: "Write the PRD", state: "done", activityId: "a1" }, { key: "kiln:next", title: "Next stage", state, activityId: "a2", ...more }], "implementing", unread));
    expect([named("done").parts[0], named("running").parts[0], named("done", { unnumbered: true }).parts[0]]).toEqual(["2 done", "1 done", "1 done"]);
    expect([named("done").row("req-a2").circle, named("running").row("req-a2").circle]).toEqual(["R2", "R"]);
  });

  it("between two stages, says the next one is starting, and on the bar that a plan is being read or isn't yet", () => {
    expect(drawn(requirements(stages(3), "implementing")).says).toMatch(/^Starting the next requirements stage \/ Next stop for you: /);
    const unread = (status: string) => drawn(requirements([], "not_started", { plan: { status } as unknown as RequirementsView["plan"] })).parts[0];
    expect([unread("reading"), unread("none")]).toEqual(["Reading the plan", "Plan not read yet"]);
    // The first session started before the plan was read. Begun by hand, it is still finding where the PRD stands: how many stages, none done. From source material the stages have begun.
    const first = (more: Partial<RequirementsView>) => drawn(requirements([{ key: "kiln:next", title: "Next stage", state: "running", activityId: "n1", unnumbered: true } as RequirementsRow, ...stages(0)], "implementing", more)).parts[0];
    expect([first({ standsAt: "Requirements drafted" }), first({ origin: { kind: "prd", path: "docs/prds/x" } as unknown as RequirementsView["origin"] }), first({})]).toEqual(["9 stages", "9 stages", "0 of 9 done"]);
  });

  it("where the method puts a step before the PRD, says that is what it waits for", () => {
    const base = requirements(stages(0, "needs_you"), "needs_you", { beforePrd: { skill: "initiative-breakdown", title: "Initiative breakdown" } } as Partial<RequirementsView>);
    expect(drawn({ ...base, needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "req-a1" } }).says).toBe("Needs you / Waiting for you: Initiative breakdown, which comes before the PRD");
  });

  it("with no plan of stages known, counts what is done and fills by the milestones reached", () => {
    const rows: RequirementsRow[] = [{ key: "a", title: "Write the PRD", state: "done", activityId: "a1" }, { key: "b", title: "Refine the PRD", state: "running", activityId: "a2" }, { key: "kiln:next", title: "Next stage", state: "planned" }];
    const view = drawn(requirements(rows, "implementing", { plan: { status: "failed" } as unknown as RequirementsView["plan"] }), { milestones: ["prd_refined"] });
    expect([view.header.words, view.parts[0], view.percent, view.plan.count, view.header.beside?.value]).toEqual(["Running Refine the PRD", "1 done", 8.3, undefined, "The early stakeholder review"]);
    // The early review is still ahead until it is behind the run, whatever the PRD's milestones say (Kiln Follow Your Run UI AC-JOURNEY-04).
    const past = drawn(requirements(rows, "implementing", { plan: { status: "failed" }, earlyReviewPassed: true } as unknown as Partial<RequirementsView>), { milestones: ["prd_refined"] });
    expect(past.header.beside?.value).toBe("The final stakeholder review");
  });
});

describe("the build", () => {
  it("from finished documents, is ready with the phases it found and the requirements done before Kiln", () => {
    const base = bare({ state: "not_started" });
    const view = drawn({ ...base, documents: { ...FOUND, checks: [], plan: { leafCount: 8, closedCount: 0, phases: NAMES.map((title, i) => ({ id: String(i + 1), title, closed: false, repositories: [] })) } } as unknown as NonNullable<Snapshot["documents"]> });
    expect([view.page, view.says, view.marker.words]).toEqual(["start", "Not started / Starting from: Finished documents, 8 phases planned", "Ready to build · 8 phases"]);
    expect(view.journey.parts[0]).toEqual({ key: "requirements", title: "Requirements", words: "Done before Kiln", done: true });
    expect(view.sections.requirements.rows).toMatchObject([{ title: "Requirements", pill: "Done before Kiln" }]);
    // A check that holds Start is why it isn't ready, in the bar's own few words.
    const held = { ...base, documents: { ...FOUND, checks: [{ name: "3 documents to commit", passed: false }], plan: { leafCount: 0, closedCount: 0, phases: [] } } as unknown as NonNullable<Snapshot["documents"]> };
    expect(drawn(held).marker.words).toBe("Not ready · 3 documents to commit");
  });

  it("names every phase running, the parts behind with their time, and why each later phase waits", () => {
    const waits: Record<string, PlanWaitView> = { "5": { reason: "after", phases: ["3"] }, "6": { reason: "no_place" }, "7": { reason: "after", phases: ["3", "4"] }, "8": { reason: "after", phases: ["6"] } };
    const rows = phases(2, ["3", "4"]).map(row => waits[row.id] ? { ...row, waits: waits[row.id]! } : row);
    const view = drawn(building(rows, { "3": "running", "4": "running" }), DONE_STAGES);
    expect(view.says).toBe("Running phases 3 and 4 / Next stop for you: The final pull request, after the audits");
    expect(view.marker).toMatchObject({ words: "Now · phases 3 and 4", target: { place: "work", key: "3" } });
    expect(view.journey.parts[0]).toEqual({ key: "requirements", title: "Requirements", words: "Done", runningMs: 7 * HOUR + 40 * 60_000, done: true });
    expect([view.percent, view.parts[1], view.plan.count]).toEqual([34.4, "2 of 8 done", "2 of 8 phases"]);
    expect(view.sections.requirements).toMatchObject({ count: "9 of 9 stages done", runningMs: 7 * HOUR + 40 * 60_000, open: false });
    expect(view.sections.phases).toMatchObject({ count: "2 of 8 done", standing: "Phases 3 and 4 running", open: true });
    expect(view.sections.phases.rows.slice(4).map(row => [row.waits, row.pill])).toEqual([["After phase 3", "Planned"], ["Starts when a phase in progress finishes", "Next"], ["After phases 3 and 4", "Planned"], ["After phase 6", "Planned"]]);
    expect([view.sections.audits.count, view.sections.audits.standing, view.sections.merge.standing]).toEqual(["2 planned", "After the last phase", "After the audits"]);
  });

  it("puts what needs the person first while other work goes on, and no phase after it is next", () => {
    const rows = phases(2, ["6"]).map(row => row.id === "3" ? { ...row, state: "needs_you" as const } : row.id === "5" ? { ...row, waits: { reason: "after" as const, phases: ["3"], stopped: { phase: "3", state: "needs_you" as const } } } : row);
    const view = drawn(building(rows, { "3": "needs_you", "6": "running" }), DONE_STAGES);
    expect([view.header.state, view.marker.words, view.sections.phases.standing]).toEqual(["needs_you", "Needs you · phase 3", "Phases 3 and 6 in progress"]);
    expect(view.header.beside?.label).toBe("Waiting for you");
    expect(view.row("5").waits).toBe("After phase 3, which needs you");
    // The header says how the work came to need them.
    const said = (stop: Partial<NonNullable<Snapshot["needsYou"]>>, drop: (keyof NonNullable<Snapshot["needsYou"]>)[] = []) => {
      const base = building(rows, { "3": "needs_you", "6": "running" }); const needsYou = { ...needsYouMessageSnapshot().needsYou!, phaseId: "3", ...stop };
      for (const key of drop) delete needsYou[key];
      base.inProgress![0]!.needsYou = needsYou;
      return drawn(base, DONE_STAGES).header.beside?.value;
    };
    expect([said({}), said({ bookkeeping: { finishedBy: "3" } as never }), said({ ownStep: { step: "push", detail: "rejected" } }), said({}, ["sessionId", "finalMessage", "exitCode", "signal"])])
      .toEqual(["Phase 3, which ended early", "Phase 3, which is done, with Kiln's record of it out of date", "Phase 3, which Kiln couldn't push", "Phase 3, which hasn't passed its checks"]);
    // Work whose session ran before its agent couldn't be started again never reads as not started (AC-SESSION-01).
    expect([said({ kind: "selection" }), said({ kind: "selection", ranBefore: { sessionId: "s-1", model: "Opus 5.5", steps: [] } })]).toEqual(["Phase 3, which couldn't start", "Phase 3, which couldn't go on"]);
    expect(view.marker.lastKnown).toBeUndefined();
  });

  it("says pausing, paused, waiting for usage and interrupted of the work it holds", () => {
    const rows = phases(2, ["3", "4"]);
    const each = (state: HeaderPhaseState) => drawn(building(rows, { "3": state, "4": state }), DONE_STAGES);
    expect(each("pausing").marker.words).toBe("Pausing · phases 3 and 4");
    expect([each("paused").marker.words, each("paused").header.beside]).toEqual(["Paused · phases 3 and 4", { label: "Waiting for you", value: "Resume the run" }]);
    // Waiting for usage is no stop: Kiln goes on by itself.
    expect([each("waiting").marker.words, each("waiting").header.beside?.label]).toEqual(["Waiting for usage · phases 3 and 4", "Next stop for you"]);
    const restart = drawn(building(rows, { "3": "interrupted", "4": "interrupted" }, { restartReview: { phases: [{ activityKey: "3" }, { activityKey: "4" }] } as unknown as NonNullable<Snapshot["restartReview"]> }), DONE_STAGES);
    expect([restart.says, restart.marker.words, restart.marker.target, restart.sections.phases.standing]).toEqual(["Interrupted / Waiting for you: Resume Kiln", "Ready to resume · phases 3 and 4", { place: "stop" }, "Phases 3 and 4 waiting for you"]);
    expect(restart.sections.phases.rows.filter(row => row.pill === "Next")).toEqual([]);
  });

  it("names the pause the person chose as their next stop, until it takes hold", () => {
    const rows = phases(2, ["3", "4"]);
    const beside = (states: Record<string, HeaderPhaseState>, pause: Partial<Snapshot["pause"]>) => drawn(building(rows, states, { pause: { pending: false, active: false, ...pause } as Snapshot["pause"] }), DONE_STAGES).header.beside;
    const run = (kinds: Record<string, "paused" | "pausing" | "finishing">) => ({ run: { instructionId: "run-1", requestedAt: "2026-12-05T21:41:00.000Z", phase: "pausing" as const, targets: [], cancel: { available: true }, rows: Object.entries(kinds).map(([activityKey, kind]) => ({ activityKey, kind, text: "" })) } });
    const stop = (value: string) => ({ label: "Next stop for you", value });
    expect(beside({ "3": "running", "4": "running" }, { pending: true })).toEqual(stop("Your pause, after phases 3 and 4"));
    // One phase has stopped and Codex still finishes the other: Resume isn't what comes next.
    expect(beside({ "3": "paused", "4": "pausing" }, run({ "3": "paused", "4": "finishing" }))).toEqual(stop("Your pause, once phase 4 is done"));
    expect(beside({ "3": "paused", "4": "pausing" }, run({ "3": "paused", "4": "pausing" }))).toEqual(stop("Your pause, once phase 4 is stopped"));
    expect(beside({ "3": "pausing" }, {})).toEqual(stop("Your pause, once phase 3 is stopped"));
    // A pause carried to a phase still to run names that phase, whatever is in progress before it, or nothing is (AC-PAUSE-02).
    expect(beside({ "3": "running" }, { pending: true, waitsFor: "5" })).toEqual(stop("Your pause, after phase 5"));
    expect(beside({}, { pending: true, waitsFor: "5" })).toEqual(stop("Your pause, after phase 5"));
    expect(beside({}, { pending: true })).toEqual(stop("Your pause, before anything new starts"));
    // A phase Kiln still prepares gives its place back, so the pause comes before it (AC-JOURNEY-04).
    const preparing = (...keys: string[]) => drawn(building(rows, { "3": "running", "4": "running" }, { pause: { pending: true, active: false } }), { ...DONE_STAGES, work: Object.fromEntries(keys.map(key => [key, { givesPlaceBack: true }])) as RunFacts["work"] & object }).header.beside;
    expect([preparing("4"), preparing("3"), preparing("3", "4")]).toEqual([stop("Your pause, after phase 3"), stop("Your pause, after phase 4"), stop("Your pause, before phases 3 and 4 start their sessions")]);
    // A phase that needs them comes before any pause.
    expect(beside({ "3": "needs_you", "4": "running" }, { pending: true })!.label).toBe("Waiting for you");
    expect(drawn({ ...requirements(stages(1, "running"), "implementing"), pause: { pending: true, active: false } }).header.beside).toEqual(stop("Your pause, after stage 2"));
  });

  it("paused between phases, names the phase it will go on with and marks nothing Next", () => {
    const view = drawn({ ...building(phases(3)), feature: { ...bare({}).feature, state: "paused" }, pause: { pending: false, active: true } }, DONE_STAGES);
    expect([view.says, view.marker.words, view.sections.phases.standing]).toEqual(["Paused / Waiting for you: Resume the run", "Paused · before phase 4", "Phase 4 waiting for you"]);
    expect(view.plan.sections.flatMap(one => one.rows).filter(row => row.pill === "Next")).toEqual([]);
  });

  it("at a stop of the whole run, names the stop and leads to its card", () => {
    const stopped = needsYouMessageSnapshot();
    const view = drawn(building(phases(2), {}, { feature: stopped.feature, needsYou: { ...stopped.needsYou!, phaseId: "3", kind: "plan", planRead: true } }), DONE_STAGES);
    expect([view.says, view.marker.words, view.marker.target]).toEqual(["Needs you / Waiting for you: Fix the phase plan", "Needs you · the phase plan needs fixing", { place: "stop" }]);
    // Nothing new starts until it is settled, so no row says Next: with nothing in progress, or beside a phase that carries on with a place free (AC-PLAN-03).
    const nextRows = (one: ReturnType<typeof drawn>) => one.plan.sections.flatMap(section => section.rows).filter(row => row.pill === "Next").map(row => row.key);
    const beside = building(phases(2, ["3"]), { "3": "running" });
    for (const one of beside.inProgress!) one.workspace = { branch: `wt/${one.phaseId}` } as typeof one.workspace;
    const runStops = [{ phaseId: "run", kind: "plan", title: "The phase plan doesn't read", stoppedAt: "2026-12-14T21:40:00Z", checks: [] }] as unknown as NonNullable<Snapshot["runStops"]>;
    expect([nextRows(view), nextRows(drawn(beside, DONE_STAGES)), nextRows(drawn({ ...beside, runStops }, DONE_STAGES))]).toEqual([[], ["4"], []]);
    const behind = drawn(building(phases(2), {}, { feature: stopped.feature, needsYou: { ...stopped.needsYou!, phaseId: "run", checks: [{ name: "Feature branch current", passed: false }] } as NonNullable<Snapshot["needsYou"]> }), DONE_STAGES);
    expect([behind.marker.words, behind.marker.target]).toEqual(["Needs you · the feature branch isn't current", { place: "stop" }]);
    const billing = drawn(building(phases(2, ["3"]), {}, { feature: stopped.feature, needsYou: { ...stopped.needsYou!, phaseId: "3", kind: "billing" } }), DONE_STAGES);
    // With one phase at a time, billing holds that phase alone, so its own card says it (Kiln Follow Your Run UI AC-STOP-03).
    expect([billing.says, billing.marker.words, billing.marker.target]).toEqual(["Needs you / Waiting for you: Phase 3, which needs a billing decision", "Needs you · phase 3", { place: "work", key: "3" }]);
  });

  it("lists what an audit added under the audit, counts it with the audits, and keeps the finished phases done", () => {
    const added = ["9", "10", "11"].map((id, i) => phase(id, i < 2 ? "implementing" : "planned"));
    const audit: PhaseView = { id: "audit-d1", activityId: "d1", kind: "delivery_audit", title: "Delivery audit", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-12-16T14:00:00Z", doneAt: "2026-12-16T15:00:00Z", loops: [{ kind: "delivery", number: 1, limit: 4 }] };
    const base = building([...phases(8), ...added], { "9": "running", "10": "running" });
    const view = drawn({ ...base, activities: [...phases(8), audit, ...added, ...audits()], auditLoops: auditLoopsView({ delivery: { used: 1, limit: 4, closed: false, floor: 1, skipped: false } }) },
      { ...DONE_STAGES, addedBy: { "9": "audit-d1", "10": "audit-d1", "11": "audit-d1" }, sectionMs: { ...DONE_STAGES.sectionMs, phases: 5 * HOUR } });
    expect([view.percent, view.parts[1], view.parts[2], view.plan.count]).toEqual([56.3, "Done", "Building 3 phases the audit added", "8 of 11 phases"]);
    expect(view.sections.audits).toMatchObject({ count: "0 of 2 done · 3 phases added", standing: "Phases 9 and 10 running" });
    expect(view.sections.audits.rows.map(row => [row.circle, row.title, row.line])).toEqual([
      ["DA", "Delivery audit, loop 1", "Found work not fully built and added 3 phases"], ["9", "Phase 9", "Added by the delivery audit"], ["10", "Phase 10", "Added by the delivery audit"], ["11", "Phase 11", "Added by the delivery audit"],
      ["DA", "Delivery audit, loop 2", "After phases 9, 10 and 11 · up to 4 loops"], ["TA", "Test audit", "Checks the tests would notice each criterion breaking · up to 4 loops"],
    ]);
  });

  it("names the audit or the test fixes running, then the pull request being opened, which is one row with the merge", () => {
    const running = (id: string, kind: PhaseView["kind"], title: string, more: Partial<PhaseView> = {}): Snapshot => {
      const row = { id, kind, title, file: "", state: "implementing", finishedByPerson: false, sessionStartedAt: "2026-12-16T14:00:00Z", ...more } as PhaseView;
      const base = building(phases(8));
      return { ...base, feature: { ...base.feature, currentPhaseId: id }, activities: [...phases(8), row, ...audits().filter(one => one.kind !== kind)], current: { ...runningSnapshot().current!, phaseId: id } };
    };
    const audit = drawn(running("audit-d2", "delivery_audit", "Delivery audit", { loops: [{ kind: "delivery", number: 2, limit: 4 }] }), DONE_STAGES);
    expect([audit.parts[2], audit.marker.words, audit.percent]).toEqual(["Delivery audit, loop 2", "Now · delivery audit loop 2", 56.3]);
    expect(drawn(running("audit-t1", "test_audit", "Fixing tests", { fixing: { session: 1 } }), DONE_STAGES)).toMatchObject({ marker: { words: "Now · fixing tests" } });
    const opening = drawn(running("pr", "final_delivery", "Final pull request"), DONE_STAGES);
    expect([opening.header.words, opening.marker.words, opening.sections.merge.rows.length]).toEqual(["Opening the pull request", "Now · opening the pull request", 1]);
  });

  it("never moves the bar back when the plan grows, and fills no part for an audit turned off", () => {
    expect(drawn(building(phases(2, ["3"]), { "3": "running" }), { ...DONE_STAGES, furthest: 0.5 }).percent).toBe(50);
    const off = drawn({ ...building(phases(2, ["3"]), { "3": "running" }), activities: [...phases(2, ["3"]), ...audits().map(row => ({ ...row, skippedByLimit: true as const }))] }, DONE_STAGES);
    expect([off.parts[2], off.sections.audits.standing, off.sections.audits.rows.map(row => row.pill), off.header.beside?.value]).toEqual(["Skipped", "Skipped", ["Skipped", "Skipped"], "The final pull request, after the last phase"]);
  });

  it("names the one audit that will run when the other is turned off (AC-JOURNEY-02)", () => {
    const without = (off: PhaseView["kind"]) => drawn({ ...building(phases(2, ["3"]), { "3": "running" }), activities: [...phases(2, ["3"]), ...audits().map(row => row.kind === off ? { ...row, skippedByLimit: true as const } : row)] }, DONE_STAGES).parts[2];
    expect([without("delivery_audit"), without("test_audit")]).toEqual(["Test audit", "Delivery audit"]);
  });

  it("keeps a skipped delivery audit above the test audit once that has started (AC-PLAN-04)", () => {
    const [delivery, test] = audits();
    const running = { ...test!, id: "audit-t1", state: "implementing" as const, sessionStartedAt: "2026-12-16T14:00:00Z" };
    delete running.plannedActivity;
    const base = building(phases(8));
    const view = drawn({ ...base, feature: { ...base.feature, currentPhaseId: "audit-t1" }, activities: [...phases(8), running, { ...delivery!, skippedByLimit: true as const }], current: { ...runningSnapshot().current!, phaseId: "audit-t1" } }, DONE_STAGES);
    expect(view.sections.audits.rows.map(row => [row.title.replace(/, loop.*/, ""), row.pill])).toEqual([["Delivery audit", "Skipped"], ["Test audit", "Running"]]);
  });

  it("lists one Preflight first, never counted, and leads to a phase's session when it ran or was done by hand", () => {
    const rows = phases(1, ["2"]).map(row => row.id === "1" ? { ...row, byHand: { commit: "abc1234", committedAt: "2026-12-15T15:00:00Z", subject: "Build it" } } : row);
    const view = drawn({ ...building(rows, { "2": "running" }), activities: [{ id: "preflight-1", kind: "preflight", title: "Preflight", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-12-15T13:00:00Z" } as PhaseView, ...rows, ...audits()] }, DONE_STAGES);
    expect(view.sections.phases.rows[0]).toMatchObject({ circle: "PF", title: "Preflight", pill: "Done", line: "Checks access before phase 1", session: "preflight-1" });
    expect(view.sections.phases.count).toBe("1 of 8 done");
    expect(["1", "2", "3"].map(key => view.row(key).session)).toEqual(["1", "2", undefined]);
    // A phase an earlier run finished opens that run's session from its row (Kiln Follow Your Run UI AC-SESSION-01).
    const earlier = drawn({ ...building(rows.map(row => row.id === "1" ? { ...row, byHand: undefined, executionId: "earlier-run" } : row) as PhaseView[], { "2": "running" }) }, DONE_STAGES);
    expect(earlier.row("1")).toMatchObject({ session: "1", execution: "earlier-run" });
    // So does the push of the plan it made (AC-SESSION-03).
    const push = { id: "plan-push-1", kind: "plan_push", title: "Push the plan", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-12-15T13:00:00Z", executionId: "earlier-run" } as PhaseView;
    expect(drawn({ ...building(rows, { "2": "running" }), activities: [push, ...rows, ...audits()] }, DONE_STAGES).row("plan-push-1")).toMatchObject({ kind: "plan_push", session: "plan-push-1", execution: "earlier-run" });
    // A preflight run again is the same row, and leads to its latest session.
    const check = (id: string) => ({ id, kind: "preflight", title: "Preflight", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-12-15T13:00:00Z" }) as PhaseView;
    const twice = drawn({ ...building(rows, { "2": "running" }), activities: [check("preflight-1"), rows[0]!, check("preflight-2"), ...rows.slice(1), ...audits()] }, DONE_STAGES);
    expect(twice.sections.phases.rows.filter(row => row.kind === "preflight").map(row => row.session)).toEqual(["preflight-2"]);
    // The latest is the one Kiln made last, wherever the page lists it (Kiln Follow Your Run UI AC-PLAN-01).
    const numbered = (id: string, sequence: number) => ({ ...check(id), preflight: { sequence } }) as PhaseView;
    const above = drawn({ ...building(rows, { "2": "running" }), activities: [numbered("preflight-2", 2), rows[0]!, numbered("preflight-1", 1), ...rows.slice(1), ...audits()] }, DONE_STAGES);
    expect(above.sections.phases.rows.filter(row => row.kind === "preflight").map(row => row.session)).toEqual(["preflight-2"]);
  });

  it("says Done before Kiln of phases all built by hand, though a preflight of Kiln's ran (AC-JOURNEY-02)", () => {
    const byHand = phases(8).map(row => ({ ...row, byHand: { commit: "abc1234", committedAt: "2026-12-15T15:00:00Z", subject: "Build it" } })) as PhaseView[];
    const facts = { ...DONE_STAGES, sectionMs: { ...DONE_STAGES.sectionMs, phases: 4 * 60_000 } };
    const part = (rows: PhaseView[]) => { const view = drawn(building(rows), facts); return [view.journey.parts[1]!.words, view.journey.parts[1]!.runningMs, view.sections.phases.standing, view.sections.phases.runningMs]; };
    expect(part(byHand)).toEqual(["Done before Kiln", undefined, "Done before Kiln", undefined]);
    // One phase Kiln built makes the part Kiln's, with its time.
    expect(part([...byHand.slice(0, 7), phases(8)[7]!])).toEqual(["Done", 4 * 60_000, undefined, 4 * 60_000]);
  });

  it("says a phase closed by hand since the run began is done, and only one built before it done before Kiln (AC-PLAN-01, AC-JOURNEY-02)", () => {
    // Neither has a session or a time of Kiln's: only what was closed as the run first read its plan tells them apart.
    const closed = phases(8).map(row => { const { sessionStartedAt: _started, doneAt: _done, ...rest } = row; void _started; void _done; return rest as PhaseView; });
    const seen = (closedBefore: string[]) => { const view = drawn(building(closed), { ...DONE_STAGES, closedBefore }); return [view.row("7").pill, view.row("8").pill, view.sections.phases.standing, view.parts[1]]; };
    const every = NAMES.map((_, i) => String(i + 1));
    expect(seen(every)).toEqual(["Done before Kiln", "Done before Kiln", "Done before Kiln", "Done before Kiln"]);
    expect(seen(every.slice(0, 7))).toEqual(["Done before Kiln", "Done", "Done", "Done"]);
  });

  it("takes a phase skipped under a waived plan problem as over, so Phases reaches Done (AC-PLAN-03)", () => {
    const view = drawn(building(phases(8).map(row => row.id === "3" ? { id: "3", title: row.title, file: "", state: "done", skippedByWaiver: true, finishedByPerson: false } as PhaseView : row)), DONE_STAGES);
    expect([view.journey.parts[1]!.done, view.parts[1], view.sections.phases.count]).toEqual([true, "Done", "8 of 8 done"]);
    expect(view.row("3").pill).not.toMatch(/Planned|Next|Done before Kiln/);
  });

  it("names a phase that needs the person there as the next stop, before the pull request", () => {
    const rows = phases(2, ["3"]).map(row => row.id === "6" ? { ...row, attended: "needs a browser sign-in" } : row) as PhaseView[];
    expect(drawn(building(rows, { "3": "running" }), DONE_STAGES).header.beside).toEqual({ label: "Next stop for you", value: "Phase 6, which needs you there" });
  });

  it("names a phase that may not merge early as the next stop too, whichever comes first, also while it runs (AC-JOURNEY-04)", () => {
    const next = (stops: string[], attended?: string) => drawn(building(phases(2, ["3"]).map(row => row.id === attended ? { ...row, attended: "needs a browser sign-in" } : row), { "3": "running" }), { ...DONE_STAGES, earlyMergeStops: stops.map(id => ({ id, branch: "develop" })) }).header.beside!.value;
    expect(next(["5"])).toBe("Phase 5, which needs your permission to merge early");
    expect(next(["3", "5"])).toBe("Phase 3, which needs your permission to merge early");
    expect(next(["5"], "4")).toBe("Phase 4, which needs you there");
    expect(next(["5"], "6")).toBe("Phase 5, which needs your permission to merge early");
    // One the person is there for asks them before it starts.
    expect(next(["5"], "5")).toBe("Phase 5, which needs you there");
  });

  it("with Kiln merging by itself, has nothing more for the person", () => {
    const base = building(phases(2, ["3"]), { "3": "running" });
    const view = drawn({ ...base, settings: { ...base.settings, autoMerge: { on: true } as NonNullable<Snapshot["settings"]["autoMerge"]> } }, DONE_STAGES);
    expect([view.parts[3], view.row("merge").tags, view.header.beside?.label]).toEqual(["Merges by itself", undefined, "Next"]);
    expect([view.header.beside?.value, view.row("4").pill]).toEqual(["Phase 4", "Next"]);
    // A critical finding still open with no audit left holds that merge, so it is the person's again (AC-JOURNEY-02, AC-PLAN-04).
    const held = drawn({ ...base, settings: { ...base.settings, autoMerge: { on: true, heldByCritical: true } } }, DONE_STAGES);
    expect([held.parts[3], held.row("merge").tags, held.row("merge").line, held.header.beside]).toEqual(["Final pull request", [{ text: "Waits for you" }], "Into develop · Kiln opens it, then waits for you to press Merge", { label: "Next stop for you", value: "The final pull request, after the audits" }]);
  });

  it("with nothing in progress, names the row marked Next on the bar", () => {
    const view = drawn(building(phases(3)), DONE_STAGES);
    expect(view.header.words).toBe("Starting phase 4");
    expect([view.marker.words, view.marker.lastKnown, view.row("4").pill, view.row("5").pill]).toEqual(["Next · phase 4", "Last known: next, phase 4", "Next", "Planned"]);
    // Pressing the marker leads to that work's own card (AC-JOURNEY-03).
    expect(view.marker.target).toEqual({ place: "work", key: "4" });
    expect(view.work!.map(card => card.key)).toEqual(["4"]);
  });

  it("keeps Phases open while a preflight is still to run or runs after the last phase, and the part over on the bar", () => {
    const rows = phases(8);
    const due = building(rows, {}, { preflight: { planned: { before: "planned-delivery-audit" } } as unknown as NonNullable<Snapshot["preflight"]> });
    const next = drawn(due, { ...DONE_STAGES, sectionMs: { ...DONE_STAGES.sectionMs, phases: HOUR } });
    expect([next.marker.words, next.row("planned-preflight").pill, next.sections.phases.open, next.parts[1], next.percent]).toEqual(["Next · preflight", "Next", true, "Done", 50]);
    const running: PhaseView = { id: "preflight-1", kind: "preflight", title: "Preflight", file: "", state: "implementing", finishedByPerson: false, sessionStartedAt: "2026-12-16T14:00:00Z" };
    const now = drawn({ ...building(rows), activities: [...rows, running, ...audits()], current: { ...runningSnapshot().current!, phaseId: "preflight-1" } }, DONE_STAGES);
    expect([now.row("preflight-1").pill, now.sections.phases.open, now.sections.phases.standing, now.journey.parts[1]!.done]).toEqual(["Running", true, "Preflight running", true]);
    // With every phase and its preflight done the section closes.
    expect(drawn(building(rows), DONE_STAGES).sections.phases.open).toBe(false);
  });
});

describe("the merge", () => {
  const finished = (after?: Partial<NonNullable<Snapshot["afterDelivery"]>>): Snapshot => ({ ...completeSnapshot(), ...(after ? { afterDelivery: { pullRequests: [], offer: { kind: "offered", available: true }, ...after } as NonNullable<Snapshot["afterDelivery"]> } : {}) });
  const read = (state: string) => [{ repository: "acme-shop", number: 218, state, ...(state === "merged" ? { mergedAt: "2026-10-17T22:34:00Z" } : {}) }] as unknown as NonNullable<Snapshot["afterDelivery"]>["pullRequests"];

  it("waits for the person's press, is merging, then is merged with where and when", () => {
    const waiting = drawn(finished());
    expect([waiting.says, waiting.marker.words, waiting.sections.merge.standing]).toEqual(["Needs you / Waiting for you: Merge #218", "Needs you · merge #218", "Waiting for you"]);
    expect([waiting.row("merge").tags, waiting.percent]).toEqual([undefined, expect.any(Number)]);
    const merging = drawn(finished({ merge: { state: "running" } } as never));
    expect([merging.says, merging.marker.words, merging.row("merge").pill]).toEqual(["Merging / Nothing needed from you", "Now · merging #218", "Merging"]);
    // One that waits for usage goes on by itself.
    expect(drawn(finished({ merge: { state: "waiting" } } as never)).header.beside).toEqual({ value: "Nothing needed from you" });
    const merged = drawn(finished({ pullRequests: read("merged") }));
    expect([merged.header, merged.marker.words, merged.percent]).toEqual([{ state: "merged", words: "Merged", moves: false, beside: { value: "Into develop", at: "2026-10-17T22:34:00Z" } }, "Merged · #218 is in develop", 100]);
    expect(drawn(finished({ pullRequests: read("closed") })).marker.words).toBe("Needs you · reopen #218");
  });

  it("waits for the pull request a second finish opened, whatever an earlier one's reading says (AC-MERGE-01)", () => {
    const earlier = { id: "merge", kind: "merge", title: "Merge", file: "Claude Code · Opus 5.5 · merged #117 into develop", state: "done", finishedByPerson: false, earlierFinish: true, sessionStartedAt: "2026-10-16T09:00:00Z", timing: { runningMs: 1, waitingMs: 0 } } as unknown as PhaseView;
    const again = (state: string) => { const base = finished({ pullRequests: [{ ...read("merged")[0]!, number: 117 }, ...read(state)] }); return drawn({ ...base, activities: [...(base.activities ?? []), earlier] }); };
    expect([again("open").says, again("open").row("merge").session]).toEqual(["Needs you / Waiting for you: Merge #218", expect.not.stringMatching("^merge$")]);
    expect(again("merged").header.words).toBe("Merged");
    // The earlier merge's session is opened from a row of its own (AC-SESSION-01).
    expect(again("open").row("earlier-merge")).toMatchObject({ title: "Earlier merge", state: "done", line: "Merged #117 into develop", session: "merge", runningMs: 1 });
  });

  it("says what the finish to come does while the run is working again, whatever the earlier one decided (AC-MERGE-02)", () => {
    const base = finished({ pullRequests: read("closed"), autoMerge: { at: "2026-10-17T20:00:00Z", outcome: "held" } } as never);
    const auto = { ...base, settings: { ...base.settings, autoMerge: { on: true } as NonNullable<Snapshot["settings"]["autoMerge"]> } };
    expect([mergesByItself(auto), mergesByItself({ ...auto, feature: { ...auto.feature, workingAgain: true } }), mergesByItself({ ...base, feature: { ...base.feature, workingAgain: true } })]).toEqual([false, true, false]);
  });

  it("once a merge Kiln started by itself has stopped, needs the person and no longer says it merges by itself (AC-JOURNEY-02)", () => {
    const auto = (state: string) => { const base = finished({ autoMerge: { at: "2026-10-17T20:00:00Z", outcome: "started" }, merge: { state } } as never); return { ...base, settings: { ...base.settings, autoMerge: { on: true } as NonNullable<Snapshot["settings"]["autoMerge"]> } }; };
    expect([mergesByItself(auto("running")), mergesByItself(auto("stopped"))]).toEqual([true, false]);
    const stopped = drawn(auto("stopped"));
    expect([stopped.header.words, stopped.parts[3]]).toEqual(["Needs you", "Final pull request"]);
  });

  it("keeps what was waived on the final pull request on its row while the merge runs (AC-PLAN-04)", () => {
    const waived = (after?: object) => { const base = finished(after as never); return drawn({ ...base, activities: [...(base.activities ?? []).filter(row => row.kind !== "final_delivery"), { id: "pr", kind: "final_delivery", title: "Final pull request", file: "", state: "done", finishedByPerson: false, waivedChecks: 2 } as PhaseView] }).row("merge").waived; };
    expect([waived(), waived({ merge: { state: "running" } })]).toEqual([{ waivedChecks: 2 }, { waivedChecks: 2 }]);
  });

  it("while Continue looks for new phases, pushes the plan or prepares the phases, says which and leads there", () => {
    const push = (state: string) => drawn(finished({ planPush: { key: "plan-push-1", state, proposalId: "p1" } } as never));
    const preparing = (state: string) => drawn({ ...finished(), continuation: { acceptance: { state } } as unknown as NonNullable<Snapshot["continuation"]> });
    const seen = [push("accepting"), push("running"), push("stopped"), preparing("preparing"), preparing("blocked")].map(view => [view.header.words, view.marker.words, view.marker.target]);
    expect(seen).toEqual([
      ["Checking for new phases", "Now · checking for new phases", { place: "offer" }],
      ["Pushing the plan", "Now · pushing the plan", { place: "work", key: "plan-push-1" }],
      ["Needs you", "Needs you · pushing the plan", { place: "work", key: "plan-push-1" }],
      ["Preparing additional work", "Now · preparing the new phases", { place: "offer" }],
      ["Needs you", "Needs you · preparing the new phases", { place: "offer" }],
    ]);
  });

  it("of two pull requests, names both while they wait and the one it is on while it merges", () => {
    const two = finished({ merge: { state: "running" }, pullRequests: [{ repository: "acme-payments", number: 42, state: "merged", order: { position: 1 } }, { repository: "acme-shop", number: 218, state: "open", order: { position: 2 } }] } as never);
    const pull = two.pullRequests![0]!;
    two.pullRequests = [{ ...pull, label: "acme-shop" }, { ...pull, repository: "acme-payments", label: "acme-payments", number: 42, base: "main" }] as NonNullable<Snapshot["pullRequests"]>;
    expect(drawn(two).marker.words).toBe("Now · merging #218, the second of 2");
    expect(drawn(two).row("merge")).toMatchObject({ title: "Final pull requests", line: "#42 into main in acme-payments, then #218 into develop in acme-shop" });
    delete two.afterDelivery;
    expect(drawn(two).marker.words).toBe("Needs you · merge #218 and #42");
  });

  it("with nothing to merge, says the work was already there", () => {
    const rest = finished();
    delete rest.pullRequests;
    const view = drawn({ ...rest, mergedBranches: [{ base: "main" }] as unknown as NonNullable<Snapshot["mergedBranches"]> });
    expect(view).toMatchObject({ marker: { words: "Merged · the work is in main" }, header: { beside: { value: "Into main" } } });
    // A branch that received a repository's work by early merges alone is one of them, once (AC-JOURNEY-04).
    const early = drawn({ ...rest, mergedBranches: [{ base: "main" }] as unknown as NonNullable<Snapshot["mergedBranches"]> }, { earlyBases: ["develop", "main"] });
    expect([early.header.beside, early.row("merge").line]).toEqual([{ value: "Into main and develop" }, "Into main and develop"]);
    const beside = drawn(finished({ pullRequests: read("merged") }), { earlyBases: ["main"] });
    expect(beside.header.beside).toEqual({ value: "Into develop and main", at: "2026-10-17T22:34:00Z" });
    // Kiln found it merged during its own run, so no session's time is known, and it wasn't done before Kiln (AC-JOURNEY-02).
    expect(view.parts[3]).toBe("Done");
  });
});

it("with its folder gone, needs the person and promises nothing else", () => {
  const view = drawn(folderMissingSnapshot("gone"));
  expect([view.header.words, view.header.beside, view.marker.words]).toEqual(["Folder missing", undefined, "Needs you · folder missing"]);
});

it("says the home screen's exit in place of the step it would start next", () => {
  const base = building(phases(2, ["3"]), { "3": "running" });
  expect(drawn({ ...base, exit: { available: false, command: "", modes: [], working: false, heldForHome: true } }, DONE_STAGES).header.words).toBe("Home screen exiting");
});

it("says a merge the home screen's exit holds back hasn't started, whoever asked for it (Kiln Follow Your Run UI AC-MERGE-01)", () => {
  const exit = { available: false, command: "", modes: [], working: false, holds: "The home screen is exiting.", heldForHome: true as const };
  const asked = mergeSnapshot({ merge: { state: "running", via: "browser", pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } });
  const auto = mergeSnapshot(); auto.settings.autoMerge = { on: true } as never;
  for (const base of [asked, auto]) {
    expect(drawn(base).marker.words).toBe("Now · merging #218");
    const held = drawn({ ...base, exit });
    expect([held.header.words, held.marker.words, held.row("merge").pill, held.sections.merge.standing]).toEqual(["Home screen exiting", "Next · merging #218", "Planned", "Not started"]);
    expect(held.work).toMatchObject([{ key: "merge", state: "next", next: "exiting" }]);
    expect(held.work![0]!.doing).toBeUndefined();
  }
  // One whose session has started is the current step, which the exit waits for; one that waits for the person is still theirs.
  expect(drawn({ ...mergingSnapshot(), exit: { ...exit, heldForHome: undefined } as never }).work).toMatchObject([{ key: "merge", state: "running" }]);
  expect(drawn({ ...mergeSnapshot(), exit }).work).toMatchObject([{ key: "merge", state: "needs_you" }]);
});

it("names the agent a merge would launch on now in its button, its sentence and its strip (Kiln Follow Your Run UI AC-MERGE-01)", () => {
  const near = mergeSnapshot({ mergesOn: { agentId: "codex", agent: "Codex", model: "gpt-astra-1", modelName: "GPT Astra 1", effort: "medium" } });
  const [card] = drawn(near, { work: { merge: { agentId: "claude_code", stage: "preparing" } } }).work!;
  expect(card).toMatchObject({ strip: { agent: "Codex", model: "GPT Astra 1", effort: "medium" }, merge: { press: { label: "Merge with Codex" }, sentence: expect.stringContaining("Codex brings develop in") } });
});

it("takes a finished run that is working again for one still being built: its next stop, its merge row and the bar (Kiln Follow Your Run UI AC-NOW-02)", () => {
  const during = building(phases(3, ["4"]), { "4": "running" });
  const again = { ...during, feature: { ...during.feature, completedAt: "2026-12-14T21:40:00Z", workingAgain: true as const } };
  const seen = (snapshot: Snapshot) => { const view = drawn(snapshot, DONE_STAGES); return [view.says, view.marker, view.percent, view.parts, view.row("merge").pill]; };
  expect(seen(again)).toEqual(seen(during));
});

it("counts the phase Pause now lets finish as going on beside a stop of the whole run, and the one it is pausing not (AC-STOP-03)", () => {
  const snapshot = building(phases(2, ["3", "4"]), { 3: "pausing", 4: "pausing" }, { runStops: [{ phaseId: "run", kind: "plan", title: "The phase plan doesn't read", stoppedAt: "2026-12-14T21:40:00Z", checks: [] }] as unknown as NonNullable<Snapshot["runStops"]> });
  for (const one of snapshot.inProgress!) one.workspace = { branch: `wt/${one.phaseId}` } as typeof one.workspace;
  snapshot.inProgress![1]!.liveControl = { pauseNow: { phase: "finishing" } } as never;
  expect(withRunView(snapshot, {}).runStopLine).toMatch(/^Nothing new starts until it’s fixed\. Phase 3 carries on and merges back when it finishes\.$/);
});

describe("what Kiln does next, said the same by the bar, the header and the plan", () => {
  const at = (view: ReturnType<typeof drawn>) => view.plan.sections.flatMap(one => one.rows).filter(row => row.pill === "Next").map(row => row.key);

  it("doesn't count the review the person is at as done while its feedback or its refresh waits for a session (AC-JOURNEY-02)", () => {
    const waiting = drawn(requirements(stages(3), "implementing", { atReview: "early", returnsToReview: true }));
    expect([waiting.parts[0], at(waiting)]).toEqual(["2 of 9 done", ["req-a3"]]);
    expect(drawn(requirements(stages(9), "implementing", { atReview: "final", returnsToReview: true, afterFinalFeedback: "review" })).parts[0]).toBe("8 of 9 done");
    // At the review itself it stands there.
    expect(drawn(requirements(stages(8, "needs_you"), "final_review", { atReview: "final" })).parts[0]).toBe("8 of 9 done");
  });

  it("never says feedback at the final review runs while the home screen's exit holds the run (AC-JOURNEY-03)", () => {
    const base = requirements(stages(9), "implementing", { atReview: "final", returnsToReview: true, afterFinalFeedback: "review" });
    const exit = { available: false, command: "", modes: [], working: false, holds: "The home screen is exiting.", heldForHome: true as const };
    expect(drawn(base).marker.words).toBe("Now · working your feedback in");
    const held = drawn({ ...base, exit });
    expect([held.header.words, held.marker.words]).toEqual(["Home screen exiting", "Next · final stakeholder review"]);
    expect(at(held)).toEqual([]);
  });

  it("puts an early review that comes again back on the plan as a stop, or as one Kiln goes on from (AC-PLAN-04)", () => {
    const again = (earlyReviewAgain: "stop" | "refresh") => drawn(requirements(stages(1, "running"), "implementing", { earlyReviewAgain }));
    expect([again("stop").row("s3").tags, again("stop").header.beside?.value]).toEqual([[{ text: "Waits for you" }], "The early stakeholder review, at stage 3"]);
    expect([again("refresh").row("s3").tags, again("refresh").header.beside?.value]).toEqual([undefined, "The final stakeholder review, at stage 9"]);
  });

  it("names a review and an early merge that stop the run before a pause the person chose (AC-JOURNEY-04)", () => {
    const pause = { pending: true, active: false } as Snapshot["pause"];
    const reviewing = (done: number) => drawn({ ...requirements(stages(done, "running"), "implementing"), pause }).header.beside?.value;
    expect([reviewing(8), reviewing(2), reviewing(1)]).toEqual(["The final stakeholder review, at stage 9", "The early stakeholder review, at stage 3", "Your pause, after stage 2"]);
    const phaseStop = (stops: string[]) => drawn(building(phases(2, ["3"]), { "3": "running" }, { pause }), { ...DONE_STAGES, earlyMergeStops: stops.map(id => ({ id, branch: "develop" })) }).header.beside?.value;
    expect([phaseStop(["3"]), phaseStop(["5"])]).toEqual(["Phase 3, which needs your permission to merge early", "Your pause, after phase 3"]);
  });

  it("names the confirmation after the final review's feedback, and the items the audits left, as the next stop (AC-JOURNEY-04)", () => {
    const rows = [...stages(9), { key: "fb", title: "Feedback", state: "running" as const, activityId: "f1", task: "feedback" as const }];
    const feedback = (more: Partial<RequirementsView>) => drawn(requirements(rows, "implementing", { atReview: "final", afterFinalFeedback: "build", ...more })).header.beside?.value;
    expect(feedback({ afterFinalFeedbackNeedsConfirmation: true })).toBe("The final stakeholder review, to confirm the refinement");
    expect(feedback({})).toBe("The final pull request, after the audits");
    const items = (holdingItems: number) => drawn(building(phases(2, ["3"]), { "3": "running" }), { ...DONE_STAGES, holdingItems }).header.beside?.value;
    expect([items(1), items(2), items(0)]).toEqual(["The item an audit left for you, before the final pull request", "The 2 items the audits left for you, before the final pull request", "The final pull request, after the audits"]);
  });

  it("marks nothing after a phase an audit added while that phase waits (AC-PLAN-03, AC-JOURNEY-04)", () => {
    const added = [phase("9", "implementing"), phase("10", "planned", { waits: { reason: "after", phases: ["9"] } })];
    const audit: PhaseView = { id: "audit-d1", activityId: "d1", kind: "delivery_audit", title: "Delivery audit", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-12-16T14:00:00Z", doneAt: "2026-12-16T15:00:00Z", loops: [{ kind: "delivery", number: 1, limit: 4 }] };
    const base = building([...phases(8), ...added], { "9": "running" });
    const view = (settings: Partial<Snapshot["settings"]>) => drawn({ ...base, settings: { ...base.settings, ...settings }, activities: [...phases(8), audit, ...added, ...audits()], auditLoops: auditLoopsView({ delivery: { used: 1, limit: 4, closed: false, floor: 1, skipped: false } }) }, { ...DONE_STAGES, addedBy: { "9": "audit-d1", "10": "audit-d1" } });
    expect(at(view({}))).toEqual([]);
    // With nothing else for the person, the header doesn't pass over it either.
    expect(view({ autoMerge: { on: true } as NonNullable<Snapshot["settings"]["autoMerge"]> }).header.beside?.value).not.toMatch(/audit/);
  });

  it("says Kiln goes on by itself where it only checks a phase's account, beside one that does need the person (AC-JOURNEY-04)", () => {
    const base = (cards: Record<string, HeaderPhaseState>) => { const one = building(phases(2, ["3", "4"]), cards); for (const card of one.inProgress!.filter(card => card.headerState === "needs_you")) card.needsYou = { ...needsYouMessageSnapshot().needsYou!, phaseId: card.phaseId, kind: "billing", accountCheckFailed: true } as NonNullable<Snapshot["needsYou"]>; return one; };
    expect(drawn(base({ "3": "needs_you", "4": "running" }), DONE_STAGES).header.beside).toEqual({ label: "Waiting for you", value: "Nothing yet: Kiln keeps checking your Claude Code account" });
    const both = base({ "3": "needs_you", "4": "needs_you" });
    both.inProgress![1]!.needsYou = { ...needsYouMessageSnapshot().needsYou!, phaseId: "4", kind: "billing" };
    expect(drawn(both, DONE_STAGES).header.beside?.value).toBe("Phase 4, which needs a billing decision");
  });

  it("says a preflight that stands still holds the phases, with none Next beside a phase that waits for usage (AC-PLAN-03)", () => {
    const rows = phases(2).map(row => row.id === "3" ? { ...row, state: "waiting" as const } : row.id === "4" ? { ...row, waits: { reason: "after_preflight" as const, state: "needs_you" as const } } : row);
    const preflight: PhaseView = { id: "preflight-1", kind: "preflight", title: "Preflight", file: "", state: "needs_you", finishedByPerson: false, sessionStartedAt: "2026-12-16T14:00:00Z" };
    const base = building(rows, { "preflight-1": "needs_you", "3": "waiting" });
    for (const choice of ["in_parallel", "one_at_a_time"] as const) {
      const view = drawn({ ...base, settings: { ...base.settings, phasesRun: { choice, atMost: 2 } as NonNullable<Snapshot["settings"]["phasesRun"]> }, activities: [preflight, ...rows, ...audits()] }, DONE_STAGES);
      expect([at(view), view.row("4").waits]).toEqual([[], "After the preflight, which needs you"]);
    }
  });

  it("says before the build that a pause, an exit or Resume Kiln holds the planned phases (AC-PLAN-03)", () => {
    const base = requirements(stages(8, "running"), "implementing");
    const waits = (hold: "pause" | "pause_after" | "exit" | "restart") => drawn(base, { plannedPhases: phases(0), waits: { "1": { waits: { reason: "run_held", hold } }, "2": { waits: { reason: "after", phases: ["1"] } } } }).sections.phases.rows.slice(0, 2).map(row => row.waits);
    expect(waits("pause")).toEqual(["Waits for you to resume", "After phase 1"]);
    expect([waits("restart")[0], waits("exit")[0], waits("pause_after")[0]]).toEqual(["Waits for you to resume", "Waits: Kiln is exiting after the current step", "Waits: the run pauses before then"]);
  });

  it("says a finished run that works again still waits for the person at its next pull request (AC-PLAN-04)", () => {
    const during = building(phases(8), {}, { pullRequests: [{ repository: "acme-shop", number: 218, url: "u", base: "develop" }] as unknown as NonNullable<Snapshot["pullRequests"]> });
    const again = { ...during, feature: { ...during.feature, completedAt: "2026-12-14T21:40:00Z", workingAgain: true as const } };
    expect(drawn(again, DONE_STAGES).row("merge").tags).toEqual([{ text: "Waits for you" }]);
  });
});
