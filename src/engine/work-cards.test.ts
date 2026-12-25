// The cards of the work in progress, the heading over them and the words of a pause (Kiln Follow
// Your Run UI AC-NOW-01, AC-NOW-02, AC-PARALLEL-02, AC-PAUSE-01 to 03, AC-MESSAGE-01), worked out
// from a snapshot in each state of the approved mockups. The facts the engine feeds in are proved in
// the engine's own tests, and how the page draws them in the screen and browser tests.

import { describe, expect, it } from "vitest";
import { bare, building, phase, phases, requirements, stages } from "../test-support/run-states.js";
import { needsYouMessageSnapshot } from "../test-support/sample-snapshots.js";
import type { HeaderAddition, HeaderPhaseState } from "./parallel-view.js";
import { withRunView } from "./run-view.js";
import type { LimitView, Snapshot } from "./snapshot.js";
import type { WorkFacts } from "./work-cards.js";

const AT = "2026-12-05T21:41:00.000Z";
const working = (agentId: WorkFacts["agentId"] = "claude_code", more: Partial<WorkFacts> = {}): WorkFacts => ({ agentId: agentId!, stage: "running", activity: { lastMessage: { text: "The form saves. Next, the refund rules.", at: AT, line: 12 }, running: { verb: "Run", target: "npm test", since: AT }, lastActions: [{ verb: "Edit", target: "src/form.ts", at: AT }] }, ...more });
const drawn = (snapshot: Snapshot, work: Record<string, WorkFacts> = {}) => {
  const view = withRunView(structuredClone(snapshot), { work });
  return { ...view, line: [view.workHeading?.heading, view.workHeading?.next], words: view.pause.words! };
};
const side = (cards: Record<string, HeaderPhaseState>, addition?: HeaderAddition, rest: Partial<Snapshot> = {}) => building(phases(2, Object.keys(cards)), cards, { ...(addition ? { parallelHeader: { maximum: 2 as never, addition } } : {}), ...rest });
const run = (phase: "pausing" | "paused", rows: NonNullable<Snapshot["pause"]["run"]>["rows"]) => ({ pending: false, active: false, run: { instructionId: "run-1", requestedAt: AT, phase, rows, cancel: { available: true }, targets: [] } });

describe("the cards", () => {
  it("give each phase in progress its place, its agent's last message, and what runs now, apart from its command's output", () => {
    const { work } = drawn(side({ 3: "running", 4: "running" }), { 3: working(), 4: working("codex", { stage: "checking" }) });
    expect(work!.map(card => [card.key, card.state, card.eyebrow.startsWith(`phase ${card.key} of 8`)])).toEqual([["3", "running", true], ["4", "running", true]]);
    expect(work![0]).toMatchObject({ said: { by: "Claude", text: "The form saves. Next, the refund rules.", at: AT, line: 12 }, doing: { kind: "action", verb: "Run", target: "npm test", since: AT }, lastActions: [{ verb: "Edit" }] });
    expect(work![1]).toMatchObject({ said: { by: "Codex" }, doing: { kind: "checking" } });
  });

  it("say Kiln is getting the work ready before its session, and that the agent is thinking between actions", () => {
    const { work } = drawn(side({ 3: "running", 4: "running" }), { 4: working("cursor", { activity: { lastActions: [] } }) });
    expect(work!.map(card => card.doing)).toEqual([{ kind: "preparing" }, { kind: "thinking" }]);
    expect(work![0]!.said).toBeUndefined();
  });

  it("cut a last message longer than the card holds, and say so", () => {
    const activity = { lastMessage: { text: "a".repeat(8_001), at: AT, line: 3 }, lastActions: [] };
    const { work } = drawn(side({ 3: "running" }), { 3: working("claude_code", { activity }) });
    expect([work![0]!.said!.text.length, work![0]!.said!.cut]).toEqual([8_000, true]);
    activity.lastMessage.text = "a".repeat(8_000);
    expect(drawn(side({ 3: "running" }), { 3: working("claude_code", { activity }) }).work![0]!.said!.cut).toBeUndefined();
  });

  it("name a stage's skill in place of steps, and send its messages as feedback (AC-MESSAGE-01)", () => {
    const { work } = drawn(requirements(stages(1, "running"), "implementing"), { "req-a2": working() });
    expect(work![0]).toMatchObject({ kind: "stage", eyebrow: "requirements stage 2 of 9", title: "Refine the PRD", message: { available: true, feedback: true } });
    // Whichever agent it runs on, also one that takes no messages.
    for (const agent of ["codex", "cursor", "antigravity"] as const) expect([agent, drawn(requirements(stages(1, "running"), "implementing"), { "req-a2": working(agent, { takesNoMessages: true }) }).work![0]!.message]).toEqual([agent, { available: true, feedback: true }]);
    // At a review, its feedback goes with a choice of what comes next, until feedback is being worked in: then the choice is made (AC-REVIEW-02).
    const choice = (more: object) => drawn(requirements(stages(2, "running"), "implementing", more), { "req-a3": working() }).work![0]!.message.choice;
    expect([choice({}), choice({ atReview: "early", refreshing: "recheck" }), choice({ atReview: "final" }), choice({ atReview: "early", refreshing: "feedback" })]).toEqual([undefined, "early", "final", undefined]);
    // A review that waits for the person has it on its session page too.
    expect(drawn(requirements(stages(8, "needs_you"), "final_review", { atReview: "final" }), { "req-a9": working() }).work?.map(card => card.message.choice)).toEqual(["final"]);
    // The next work's card at a review has the same choice, as after Recheck the documents while the plan is read again.
    const upNext = drawn(requirements(stages(3), "implementing", { atReview: "early", returnsToReview: true, refreshing: "recheck" }));
    expect(upNext.work?.map(card => [card.state, card.message])).toEqual([["next", { available: true, feedback: true, choice: "early" }]]);
    expect(work![0]!.steps).toBeUndefined();
  });

  it("say why an agent or a piece of work can't be messaged (AC-MESSAGE-01)", () => {
    const { work } = drawn(side({ 3: "running" }), { 3: working("codex") });
    expect(work![0]!.message).toEqual({ available: false, reason: "Codex can’t be messaged while it runs." });
    const pr = drawn(bare({ state: "implementing", currentPhaseId: "pr" }, { phases: phases(8) }));
    expect(pr.work![0]!.message).toEqual({ available: false, reason: "The pull request’s session can’t be messaged or paused." });
  });

  it("say why work that isn't running takes no message, and take one while the run's pause lets it finish (AC-MESSAGE-01)", () => {
    const said = (state: HeaderPhaseState, input?: { available: boolean }) => {
      const base = side({ 3: state, 4: "running" });
      if (input) base.inProgress![0]!.liveControl = { available: false, input } as never;
      return drawn(base, { 3: working("claude_code", { stage: "preparing" }), 4: working() }).work![0]!.message;
    };
    expect((["needs_you", "paused", "waiting", "interrupted"] as const).map(state => said(state).reason)).toEqual(["It has stopped, so it can’t be messaged.", "It can’t be messaged while it is paused.", "It can’t be messaged while it waits for usage.", "It can be messaged once Kiln has resumed it."]);
    const finishing = side({ 3: "pausing", 4: "running" });
    finishing.inProgress![0]!.liveControl = { available: false, input: { available: true } } as never;
    expect(drawn(finishing, { 3: working(), 4: working() }).work![0]!.message).toEqual({ available: true });
    finishing.inProgress![0]!.liveControl = { available: false, input: { available: false } } as never;
    expect(drawn(finishing, { 3: working(), 4: working() }).work![0]!.message).toEqual({ available: false, reason: "It can’t be messaged while it pauses." });
    // Interrupted on an agent that takes no messages, it takes none once resumed either.
    const resumed = (agent: WorkFacts["agentId"]) => drawn(side({ 3: "interrupted" }), { 3: working(agent, { takesNoMessages: true }) }).work![0]!.message.reason;
    expect((["codex", "claude_code"] as const).map(resumed)).toEqual(["Codex can’t be messaged while it runs.", "Claude Code can’t be messaged here."]);
    // One being got ready says so of an agent that takes none here, and one just started waits for its conversation to open.
    const starting = (more: Partial<WorkFacts>) => drawn(side({ 3: "running" }), { 3: working("cursor", more) }).work![0]!.message.reason;
    expect([starting({ stage: "preparing", takesNoMessages: true }), starting({ stage: "preparing" }), starting({ opening: true })]).toEqual(["Cursor CLI can’t be messaged here.", "It can be messaged once its session has started.", "It can be messaged once its session has opened, in a few seconds."]);
    // A merge has its reason in every state it can be in on its card, and none once nothing is left to merge.
    const merge = (state: string, more: Partial<Snapshot> = {}) => drawn(bare({ state: "complete" }, { afterDelivery: { merge: { state, targets: [] }, pullRequests: [] } as never, ...more })).work!.find(card => card.kind === "merge")?.message;
    expect([merge("running"), merge("waiting", { waiting: { limit: { label: "5-hour window", resetPassed: false } } as never }), merge("stopped"), merge("interrupted")]).toEqual([{ available: false, reason: "The merge can’t be messaged or paused while it runs." }, { available: false, reason: "The merge can’t be messaged or paused." }, { available: false, reason: "The merge can’t be messaged or paused." }, { available: false, reason: "The merge can’t be messaged or paused." }]);
    // A step the method puts before the PRD has nobody to give feedback to.
    expect(drawn(requirements(stages(1, "running"), "implementing", { beforePrd: { skill: "requirements-intake" } } as never), { "req-a2": working() }).work![0]!.message).toEqual({ available: false, reason: "Kiln doesn’t run this step, so there is no session to message." });
  });

  it("stand for a preflight beside the phases, in whatever state it is, with one phase too (AC-STOP-01, AC-STOP-03)", () => {
    const beside = (state: HeaderPhaseState, cards: Record<string, HeaderPhaseState>) => {
      const base = side(cards);
      base.activities = [phase("preflight-1", state === "needs_you" ? "needs_you" : "implementing", { kind: "preflight", title: "Preflight" }), ...base.activities!];
      base.preflightBeside = { phaseId: "preflight-1", key: "preflight-1", state: "working", headerState: state, ...(state === "needs_you" ? { needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "preflight-1" } } : {}) } as never;
      return drawn(base, { "preflight-1": working(), 3: working() });
    };
    const stopped = beside("needs_you", { 3: "running" });
    expect(stopped.work!.map(card => [card.kind, card.key, card.state])).toEqual([["preflight", "preflight-1", "needs_you"], ["phase", "3", "running"]]);
    expect(stopped.work![0]!.stop).toBeDefined();
    expect(stopped.journey!.marker.words).toBe("Needs you · preflight");
    expect(beside("waiting", { 3: "needs_you" }).work!.map(card => card.state)).toEqual(["waiting", "needs_you"]);
    expect(beside("interrupted", { 3: "paused", 4: "paused" }).work!.map(card => card.key)).toEqual(["preflight-1", "3", "4"]);
  });

  it("give the next work the card while nothing is in progress, and why it hasn't started", () => {
    const base = bare({ state: "implementing" }, { phases: phases(3) });
    expect(drawn(base).work).toMatchObject([{ key: "4", state: "next", next: "starting", eyebrow: expect.stringMatching(/^phase 4 of 8/) }]);
    const paused = drawn(bare({ state: "paused" }, { phases: phases(3), pause: { pending: false, active: true } }));
    expect(paused.work).toMatchObject([{ key: "4", state: "next", next: "paused", message: { available: false } }]);
    expect(paused.line).toEqual(["Nothing is running", "Phase 4 starts when you resume"]);
    // The steps it will go through, all still ahead.
    const steps = [{ name: "Build", state: "unreached" as const }, { name: "Test hardening", state: "skipped" as const }];
    const ahead = withRunView(structuredClone(base), { stepsAhead: phase => phase === "4" ? steps : undefined }).work!;
    expect(ahead[0]!.steps).toEqual(steps);
  });
});

describe("the card of stopped work (AC-STOP-01)", () => {
  const stop = (more: Partial<NonNullable<Snapshot["needsYou"]>> = {}) => ({ ...needsYouMessageSnapshot().needsYou!, phaseId: "4", ...more });
  const stopped = (more: Partial<NonNullable<Snapshot["needsYou"]>> = {}, work: Record<string, WorkFacts> = {}) => drawn(bare({ state: "needs_you", currentPhaseId: "4" }, { phases: phases(3, ["4"]), needsYou: stop(more) }), work).work![0]!;
  const terminal = { kind: "reopens" as const, lead: "Or finish it in a terminal, then check again", command: "cd ~/work && claude --resume 7f3a" };
  const recheck = (more = {}) => ({ checkRun: { id: "check-2", at: AT, origin: "recheck" as const, finished: true, current: true, askedBy: "person" as const, ...more } });

  it("gives what is missing, the agent's last words and the terminal's answer, for a stop with no output of its own too", () => {
    const card = stopped({ finalMessage: "I stopped before the tests.", sessionEndedAt: AT, outputLineCount: 40 }, { 4: { stage: "checking", agentId: "claude_code", terminal } });
    expect(card).toMatchObject({ key: "4", state: "needs_you", said: { by: "Claude", text: "I stopped before the tests.", at: AT, line: 40 }, stop: { missing: [{}, {}], resume: true, checkAgain: true }, terminal });
    expect(card.doing).toBeUndefined();
  });

  it("gives the earlier conversation's last message when the latest session never began one (Kiln Run Restart AC-CASE-04)", () => {
    const launchFailure = { sentence: "Kiln ran `claude` and it exited.", error: "spawn claude ENOENT", at: AT } as NonNullable<NonNullable<Snapshot["needsYou"]>["launchFailure"]>;
    const base = bare({ state: "needs_you", currentPhaseId: "4" }, { phases: phases(3, ["4"]), needsYou: stop({ launchFailure, case: "built_nothing", conversationMessage: { finalMessage: "Blocked before any code.", endedAt: AT, sessionId: "session-earlier", line: 57 } }) });
    delete base.needsYou!.finalMessage;
    expect(drawn(base).work![0]!.said).toMatchObject({ text: "Blocked before any code.", at: AT, line: 57, session: "session-earlier" });
  });

  it("leads to a session only when one began, also one that ran before a stop over the plan (AC-SESSION-01)", () => {
    const rows = stages(1, "running");
    const unstarted = (one: NonNullable<Snapshot["needsYou"]>) => { delete one.finalMessage; delete one.sessionStartedAt; return one; };
    const stage = (work: Record<string, WorkFacts>) => drawn(requirements(rows, "needs_you", {}, { needsYou: unstarted(stop({ phaseId: "req-a2" })) }), work).work![0]!;
    expect(rows[1]!.startedAt).toBeDefined();
    expect(stage({}).session).toBeUndefined();
    expect(stage({ "req-a2": { stage: "checking", activity: { lastActions: [] } } }).session).toBe(true);
    const plan = (more: object) => { const base = bare({ state: "needs_you", currentPhaseId: "4" }, { phases: phases(3, ["4"]), needsYou: unstarted(stop({ kind: "selection", ...more })) }); for (const row of base.phases) delete row.sessionStartedAt; return drawn(base).work![0]!; };
    expect(plan({}).session).toBeUndefined();
    expect(plan({ ranBefore: { sessionId: "s-1", model: "Opus 5.5", steps: [] } }).session).toBe(true);
  });

  it("gives its question once: apart from the message, which then holds only what stands beside it", () => {
    const question = "Card or store credit?";
    const message = (text: string) => ({ 4: working("claude_code", { stage: "checking", activity: { lastActions: [], lastMessage: { text, at: AT, line: 12 } } }) });
    expect(stopped({ question }, message(`The form saves.\n\n\`\`\`kiln-question\n${question}\n\`\`\``))).toMatchObject({ stop: { question }, said: { text: "The form saves." } });
    expect(stopped({ question }, message(`\`\`\`kiln-question\n${question}\n\`\`\``)).said).toBeUndefined();
  });

  it("carries the limit that stopped it, whose sentence stands in the message's place", () => {
    const limit: LimitView = { label: "5-hour window", resetPassed: false, resetsAt: AT };
    const card = stopped({ limit, finalMessage: "You’ve hit your limit." });
    expect([card.limit, card.said]).toEqual([limit, undefined]);
  });

  it("lists nothing on paused work until the person has checked it and Kiln found it unfinished", () => {
    const paused = (more: Partial<NonNullable<Snapshot["needsYou"]>> = {}) => {
      const base = side({ 3: "paused", 4: "running" });
      base.inProgress![0]!.needsYou = stop({ phaseId: "3", ...more });
      return drawn(base).work![0]!;
    };
    expect(paused().stop).toBeUndefined();
    expect(paused(recheck({ askedBy: "kiln" })).stop).toBeUndefined();
    expect(paused(recheck()).stop).toMatchObject({ heading: "Phase 3 isn’t done yet", missing: [{}, {}], checked: { at: AT }, resume: false, checkAgain: true });
    expect(paused({ ...recheck(), checks: [{ name: "Everything committed", passed: true, facts: [] }] }).stop).toBeUndefined();
  });

  it("gives a plan that couldn't be read to the run's own card, never to the work it is recorded on (AC-STOP-03)", () => {
    const { work, line } = drawn(bare({ state: "needs_you", currentPhaseId: "4" }, { phases: phases(3), needsYou: stop({ kind: "plan", planRead: true }) }));
    expect([work, line]).toEqual([[], ["Nothing is running", "Nothing new starts until the phase plan is fixed"]]);
    const beside = side({ 3: "running" }); Object.assign(beside.inProgress![0]!, { workspace: { branch: "wt/customer-returns-phase-3" } });
    const held = (...titles: string[]) => drawn({ ...beside, runStops: titles.map(title => ({ title })) as unknown as NonNullable<Snapshot["runStops"]> }).line[1];
    expect([held("The feature branch isn’t current"), held("The phase plan needs fixing", "Billing needs a decision")]).toEqual(["Nothing new starts until the feature branch is up to date", "Nothing new starts until both are settled"]);
  });
});

describe("the card of work waiting for usage (AC-STOP-04)", () => {
  const limit: LimitView = { label: "5-hour window", resetPassed: false, resetsAt: AT, agentId: "claude_code" };
  const waiting = (more: Partial<NonNullable<Snapshot["waiting"]>> = {}, rest: Partial<Snapshot> = {}, entry: object = {}) => {
    const base = side({ 3: "waiting", 4: "running" }, undefined, rest);
    Object.assign(base.inProgress![0]!, { waiting: { phaseId: "3", agent: "Claude Code", agentId: "claude_code", since: AT, limit, ...more }, ...entry });
    return drawn(base).work![0]!.wait;
  };
  it("offers Resume now, unless a pause, a restart or billing holds the wait itself", () => {
    expect(waiting()).toEqual({ agent: "Claude Code", limit, since: AT, resumeNow: true });
    expect(waiting({}, {}, { resumeHeldBy: { reason: "billing" } })).toMatchObject({ resumeNow: false, heldBy: "billing" });
    expect(waiting({}, { pause: { pending: false, active: true } })).toMatchObject({ resumeNow: false, heldBy: "pause" });
    // What holds this phase, not what the run as a whole waits for: a pause outlasts Resume Kiln, and one the person set going already is held by nothing.
    const restartReview = { activityKey: "4", action: "resume" } as never;
    expect(waiting({}, { restartReview }, { resumeHeldBy: { reason: "restart" } })).toMatchObject({ resumeNow: false, heldBy: "restart" });
    expect(waiting({}, { restartReview }, { resumeHeldBy: { reason: "pause" } })).toMatchObject({ resumeNow: false, heldBy: "pause" });
    expect(waiting({}, { restartReview })).toMatchObject({ resumeNow: true });
  });
  it("names the agent it waits for since its choice moved to another", () => {
    expect(waiting({ limit: { ...limit, agentId: "codex" } })).toMatchObject({ agent: "Codex", moved: true });
  });
});

describe("a stop that reopened a finished run (AC-STOP-01, AC-STOP-05)", () => {
  it.each([["pr", "pull_request"], ["8", "phase"]])("has its card above the merge's when it is on %s", (key, kind) => {
    const base = bare({ state: "needs_you", currentPhaseId: key }, { phases: phases(8), completedAt: AT, needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: key }, afterDelivery: { pullRequests: [] } as never } as never);
    const { work } = drawn(base);
    expect(work!.map(card => [card.key, card.kind, card.state])).toContainEqual([key, kind, "needs_you"]);
    expect(work![0]!.stop).toMatchObject({ checkAgain: true });
  });
});

describe("after Kiln restarts (AC-STOP-03)", () => {
  const limit: LimitView = { label: "5-hour window", resetPassed: false, resetsAt: AT };
  const review = (...phases: { activityKey: string; action: "start" | "resume" | "wait" }[]) => ({ restartReview: { ...phases[0]!, ...(phases.length > 1 ? { phases } : {}) } as never });
  it("lists how each piece of work goes on, with the limit a waiting one waits for again", () => {
    const base = side({ 3: "interrupted", 4: "waiting" }, undefined, review({ activityKey: "3", action: "resume" }, { activityKey: "4", action: "wait" }));
    base.inProgress![1]!.waiting = { phaseId: "4", agent: "Codex", since: AT, limit } as never;
    expect(drawn(base).restart).toEqual({ heading: "Kiln was stopped while two phases were in progress", rows: [{ key: "3", circle: "3", action: "resume" }, { key: "4", circle: "4", action: "wait", limit: { agent: "Codex", limit } }] });
  });

  it("gives work behind an unfinished preflight a row and a card of its own", () => {
    const base = bare({ state: "implementing" }, { phases: phases(2, ["3"]), ...review({ activityKey: "preflight-1", action: "resume" }, { activityKey: "3", action: "resume" }) });
    const view = drawn(base);
    expect(view.restart!.rows.map(row => [row.key, row.action])).toEqual([["preflight-1", "resume"], ["3", "resume"]]);
    expect(view.work!.map(card => [card.key, card.state])).toEqual([["preflight-1", "interrupted"], ["3", "interrupted"]]);
  });

  it("says what Kiln would start when nothing was in progress, whose card waits for Resume Kiln", () => {
    const view = drawn(bare({ state: "implementing" }, { phases: phases(3), ...review({ activityKey: "4", action: "start" }) }));
    expect(view.restart).toEqual({ heading: "Kiln was stopped before phase 4 started", rows: [{ key: "4", circle: "4", action: "start" }] });
    expect(view.work).toMatchObject([{ key: "4", state: "next", next: "resume_kiln" }]);
  });

  it("gives one stage by its name, and a merge its card though the run is finished", () => {
    const stage = drawn(requirements(stages(1, "running"), "implementing", {}, review({ activityKey: "req-a2", action: "resume" })));
    expect(stage.restart).toMatchObject({ heading: "Kiln was stopped while stage 2 was in progress", rows: [{ key: "req-a2", circle: "R2", action: "resume" }] });
    const merge = drawn(bare({ state: "complete" }, { phases: phases(8), ...review({ activityKey: "merge", action: "resume" }), afterDelivery: { pullRequests: [], merge: { state: "interrupted" } } as never }));
    expect(merge.restart!.heading).toBe("Kiln was stopped while the merge was in progress");
    expect(merge.work).toMatchObject([{ key: "merge", kind: "merge", state: "interrupted" }]);
  });
});

describe("after Kiln restarts, beside a stop (AC-JOURNEY-03, AC-PARALLEL-02, AC-STOP-03)", () => {
  const review = (...pieces: { activityKey: string; action: "start" | "resume" | "wait" }[]) => ({ restartReview: { ...pieces[0]!, ...(pieces.length > 1 ? { phases: pieces } : {}) } as never });
  it("keeps the restart card for what Resume Kiln acts on, says that work waits for it, and names the stop first", () => {
    const view = drawn(side({ 3: "needs_you", 4: "interrupted" }, undefined, review({ activityKey: "4", action: "resume" })));
    expect(view.restart).toEqual({ heading: "Kiln was stopped while phase 4 was in progress", rows: [{ key: "4", circle: "4", action: "resume" }] });
    expect(view.line).toEqual(["Two phases in progress", "Phase 4 waits for Resume Kiln"]);
    expect([view.header!.state, view.journey!.marker.words]).toEqual(["needs_you", "Needs you · phase 3"]);
    // No row reads Next while its start waits for the person.
    expect(view.plan!.sections.flatMap(one => one.rows).filter(row => row.pill === "Next")).toEqual([]);
    const three = drawn(side({ 3: "needs_you", 4: "interrupted", 5: "waiting" }, undefined, review({ activityKey: "4", action: "resume" }, { activityKey: "5", action: "wait" })));
    expect(three.line[1]).toBe("Phases 4 and 5 wait for Resume Kiln");
    // A stop with nothing for Resume Kiln to act on has no such card.
    expect(drawn(side({ 3: "needs_you", 4: "running" })).restart).toBeUndefined();
  });

  it("says so beside a stop of the whole run too", () => {
    const stop = { title: "The phase plan needs fixing", terminal: { kind: "none" }, needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "5", kind: "plan" } };
    const beside = (cards: Record<string, HeaderPhaseState>, rest: Partial<Snapshot>) => { const base = side(cards, undefined, rest); for (const one of base.inProgress!) one.workspace = { branch: `kiln/${one.phaseId}` } as never; return base; };
    const view = drawn(beside({ 3: "running", 4: "interrupted" }, { runStops: [stop] as never, ...review({ activityKey: "4", action: "resume" }) }));
    expect(view.restart!.rows.map(row => row.key)).toEqual(["4"]);
    expect(view.line).toEqual(["Two phases in progress", "Phase 4 waits for Resume Kiln, and nothing new starts until the phase plan is fixed"]);
    // With everything interrupted, nothing is in progress.
    const none = drawn(beside({ 3: "interrupted", 4: "interrupted" }, { runStops: [stop] as never, ...review({ activityKey: "3", action: "resume" }, { activityKey: "4", action: "resume" }) }));
    expect(none.line[0]).toBe("Two phases to resume");
  });

  it("names the stage Kiln was about to start between two", () => {
    const view = drawn(requirements(stages(3), "implementing", {}, review({ activityKey: "req-next", action: "start" })));
    expect([view.journey!.marker.words, view.restart!.heading]).toEqual(["Ready to resume · stage 4", "Kiln was stopped before stage 4 started"]);
    // While Kiln has yet to choose the stage, no number and no skill's name is made up for it (AC-JOURNEY-03).
    const unknown = { ...stages(3)[0]!, key: "kiln:next", order: 0, state: "queued" };
    const unchosen = requirements([unknown as never], "implementing", {}, review({ activityKey: "req-next", action: "start" }));
    expect(drawn(unchosen).journey!.marker.words).toBe("Ready to resume · the next stage");
  });

  it("keeps what a merge waited for, which Resume Kiln starts waiting for again (AC-STOP-04)", () => {
    const limit: LimitView = { label: "5-hour window", resetPassed: false, resetsAt: AT, agentId: "claude_code" };
    const base = bare({ state: "complete" }, { phases: phases(8), ...review({ activityKey: "merge", action: "wait" }), afterDelivery: { pullRequests: [], merge: { state: "interrupted" } } as never });
    const [card] = drawn(base, { merge: { stage: "preparing", waiting: { phaseId: "merge", agent: "Claude Code", agentId: "claude_code", since: AT, limit } as never } }).work!;
    expect(card).toMatchObject({ key: "merge", state: "waiting", wait: { agent: "Claude Code", limit, resumeNow: false, heldBy: "restart" } });
    // So does the push of the plan that comes before the new phases.
    const push = bare({ state: "complete" }, { phases: phases(8), ...review({ activityKey: "plan-push-1", action: "wait" }), afterDelivery: { pullRequests: [], planPush: { key: "plan-push-1", state: "interrupted" } } as never });
    const cards = drawn(push, { "plan-push-1": { stage: "preparing", waiting: { phaseId: "plan-push-1", agent: "Claude Code", agentId: "claude_code", since: AT, limit } as never } }).work!;
    expect(cards.find(one => one.key === "plan-push-1")).toMatchObject({ kind: "plan_push", state: "waiting", wait: { limit, resumeNow: false, heldBy: "restart" } });
  });
});

describe("pausing one phase while others run (AC-SESSION-02)", () => {
  it("says which phases carry on and which wait for it", () => {
    const base = side({ 3: "running", 4: "running" });
    for (const row of base.phases) if (row.id === "5" || row.id === "7") row.waits = { reason: "after", phases: ["3"] } as never;
    const { work } = drawn(base, { 3: working(), 4: working("codex") });
    expect(work![0]!.pauseAlone!.line).toBe("Only phase 3. Phase 4 carries on. Phases 5 and 7 wait for it.");
    // One that waits to run alone waits for it too.
    base.phases.find(row => row.id === "8")!.waits = { reason: "waits_to_run_alone", phases: ["3", "4"] } as never;
    expect(drawn(base, { 3: working(), 4: working() }).work!.map(card => card.pauseAlone!.line)).toEqual(["Only phase 3. Phase 4 carries on. Phases 5, 7 and 8 wait for it.", "Only phase 4. Phase 3 carries on. Phase 8 waits for it."]);
    expect(work![1]!.pauseAlone).toMatchObject({ available: false, line: "Codex can’t be paused part way through a phase." });
    // A session Kiln can't stop part way says when its pause takes hold (AC-PAUSE-01).
    base.inProgress![0]!.liveControl = { available: true, pauses: "at_end" } as never;
    expect(drawn(base, { 3: working(), 4: working() }).work![0]!.pauseAlone!.line).toBe("Only phase 3. Phase 4 carries on. Phases 5, 7 and 8 wait for it. Kiln lost its connection to the session of phase 3 and can’t stop it, so the pause takes hold once it ends by itself.");
  });

  it("counts one that waits for another phase in progress too, when it runs alone or a later pause or an exit lets nothing start before both are over", () => {
    const base = side({ 3: "running", 4: "running" });
    base.phases.find(row => row.id === "5")!.waits = { reason: "after", phases: ["4"] } as never;
    const lines = (change: (snapshot: Snapshot) => void = () => {}) => { const snapshot = structuredClone(base); change(snapshot); return drawn(snapshot, { 3: working(), 4: working() }).work!.map(card => card.pauseAlone!.line); };
    const both = ["Only phase 3. Phase 4 carries on. Phase 5 waits for it.", "Only phase 4. Phase 3 carries on. Phase 5 waits for it."];
    expect(lines()).toEqual(["Only phase 3. Phase 4 carries on.", both[1]]);
    expect(lines(one => { one.phases.find(row => row.id === "5")!.runsAlone = { reason: "attended" } as never; })).toEqual(both);
    expect(lines(one => { one.pause = { pending: true, active: false }; })).toEqual(both);
    expect(lines(one => { one.exit = { holds: true } as never; })).toEqual(both);
    // After a change to one at a time, whatever hasn't started waits for all that is in progress, also under a hold of the run's own.
    const inTurn = (hold: string) => lines(one => { one.settings.phasesRun = { choice: "one_at_a_time", atMost: 2 } as never; one.phases.find(row => row.id === "5")!.waits = { reason: "run_held", hold } as never; });
    expect([inTurn("billing"), inTurn("plan")]).toEqual([both, both]);
    // A pause that waits for a phase still to run lets phases start until then.
    expect(lines(one => { one.pause = { pending: true, active: false, waitsFor: "8" }; })).toEqual(["Only phase 3. Phase 4 carries on.", both[1]]);
  });

  it("turns Pause now off with its reason while the phase has no session to stop, and lists what waits for all that is in progress (AC-PAUSE-01)", () => {
    const base = side({ 3: "running", 4: "running" });
    for (const entry of base.inProgress!) entry.liveControl = { available: true } as never;
    const alone = (facts: WorkFacts, change?: (snapshot: Snapshot) => void) => { const snapshot = structuredClone(base); change?.(snapshot); return drawn(snapshot, { 3: facts, 4: working() }).work!.map(card => card.pauseAlone!); };
    const byBilling = (snapshot: Snapshot) => { snapshot.inProgress![0]!.launchHeldByBilling = true; };
    expect(alone(working())[0]).toEqual({ available: true, label: "Pause now", line: "Only phase 3. Phase 4 carries on." });
    expect(alone(working("claude_code", { stage: "preparing" }))[0]).toMatchObject({ available: false, reason: "Its session hasn’t started yet, so there is nothing to stop." });
    expect(alone(working("claude_code", { stage: "checking" }))[0]).toMatchObject({ available: false, reason: "Its session has ended, and Kiln finishes checking the phase first." });
    expect(alone(working("cursor", { opening: true }))[0]).toMatchObject({ available: false, reason: "Its session is still opening. Pause now works in a few seconds, once it has." });
    // One held by billing has nothing to stop, and doesn't carry on beside another.
    expect(alone(working("claude_code", { stage: "preparing" }), byBilling)).toMatchObject([{ available: false, reason: "It waits for your billing decision, so there is nothing to stop." }, { available: true, line: "Only phase 4." }]);
    // Kiln only couldn't read the account, so there is no decision to name.
    const unread = (snapshot: Snapshot) => { byBilling(snapshot); for (const one of snapshot.inProgress!) one.workspace = { branch: `kiln/${one.phaseId}` } as never; snapshot.runStops = [{ accountCheckFailed: true, title: "" }] as never; };
    expect(alone(working("claude_code", { stage: "preparing" }), unread)[0]).toMatchObject({ reason: "It waits until Kiln can check your Claude Code account, so there is nothing to stop." });
    // A pause after what is in progress waits for all of it, and so does a phase that would run alone; the run's other holds don't.
    const lines = alone(working(), snapshot => {
      const waits = (id: string, more: object) => Object.assign(snapshot.phases.find(row => row.id === id)!, more);
      waits("5", { waits: { reason: "run_held", hold: "pause_after" } });
      waits("6", { waits: { reason: "run_held", hold: "billing" }, runsAlone: { reason: "attended" } });
      waits("7", { waits: { reason: "run_held", hold: "billing" } });
      waits("8", { waits: { reason: "run_held", hold: "exit" } });
    });
    expect(lines.map(one => one.line)).toEqual(["Only phase 3. Phase 4 carries on. Phases 5, 6 and 8 wait for it.", "Only phase 4. Phase 3 carries on. Phases 5, 6 and 8 wait for it."]);
  });
});

describe("the heading over the cards (AC-PARALLEL-02)", () => {
  const two = { 3: "running", 4: "running" } as const;
  it.each<[string, Snapshot, [string, string]]>([
    ["a free place", side(two, { kind: "starts_when_one_finishes", phase: "6" }), ["Two phases in progress", "Phase 6 starts when one finishes"]],
    ["nothing else", side(two, { kind: "nothing_else" }), ["Two phases in progress", "Nothing else can start yet"]],
    ["one that runs alone next", side(two, { kind: "runs_alone", phase: "6" }), ["Two phases in progress", "Phase 6 starts once phases 3 and 4 are done, and runs alone"]],
    ["one that runs alone now", side({ 5: "running" }, { kind: "runs_alone", phase: "5" }), ["One phase in progress", "Phase 5 runs alone"]],
    ["one at a time", side({ 3: "running" }), ["One phase in progress", "Phase 4 starts when it is done"]],
    ["phases waiting for a stopped one", side({ 3: "needs_you", 4: "running" }, { kind: "wait_for_stopped", phases: ["5", "7"], stopped: "3" }), ["Two phases in progress", "Phases 5 and 7 wait for phase 3"]],
    ["a pause under way", side({ 3: "pausing", 4: "pausing" }, undefined, { pause: run("pausing", []) }), ["Two phases in progress", "Nothing new starts while the run pauses"]],
    ["a pause in force", side({ 3: "paused", 4: "paused" }, undefined, { pause: run("paused", []) }), ["Two phases paused", "Nothing new starts while paused"]],
    ["phases a restart left to resume", side({ 3: "interrupted", 4: "interrupted" }, undefined, { restartReview: { phases: [{ activityKey: "3" }, { activityKey: "4" }] } as never }), ["Two phases to resume", "Nothing starts until you resume"]],
    ["a later pause set", side(two, { kind: "starts_when_one_finishes", phase: "6" }, { pause: { pending: true, active: false } }), ["Two phases in progress", "Nothing new starts"]],
    ["a pause carried to a phase still to run", side({ 3: "running" }, undefined, { pause: { pending: true, active: false, waitsFor: "4" } }), ["One phase in progress", "Phase 4 starts when it is done"]],
    ["the run's own exit after this step", side({ 3: "running" }, undefined, { exit: { waiting: true, holds: true } as never }), ["One phase in progress", "Nothing new starts"]],
    ["the home screen's exit after this step", side({ 3: "running" }, undefined, { exit: { holds: true } as never }), ["One phase in progress", "Nothing new starts"]],
    ["the requirements", requirements(stages(1, "running"), "implementing"), ["Requirements in progress", "The phases start after your final review"]],
  ])("reads as the mockup with %s", (_, snapshot, line) => { expect(drawn(snapshot).line).toEqual(line); });

  it("names the earlier phase that starts before one that runs alone, whether it needs a place or phases in progress", () => {
    const next = (waits: object, atMost = 2) => {
      const base = side(two, { kind: "runs_alone", phase: "6" }, {});
      base.settings.phasesRun = { choice: "in_parallel", atMost } as never;
      base.phases.find(row => row.id === "5")!.waits = waits as never;
      return drawn(base).line[1];
    };
    expect(next({ reason: "no_place" })).toBe("Phase 5 starts when one finishes");
    expect(next({ reason: "after", phases: ["3"] })).toBe("Phase 5 starts once phase 3 is done");
    // One that waits for a phase still to start doesn't come before it.
    expect(next({ reason: "after", phases: ["3", "6"] })).toBe("Phase 6 starts once phases 3 and 4 are done, and runs alone");
  });

  it("says how many have to finish before a place is free, with more in progress than the number chosen now", () => {
    const next = (phasesRun: object, running: Record<string, HeaderPhaseState> = { 3: "running", 4: "running", 5: "running" }) => { const base = side(running, { kind: "starts_when_one_finishes", phase: "6" }); base.settings.phasesRun = phasesRun as never; return drawn(base).line[1]; };
    const chosen = (atMost: number) => next({ choice: "in_parallel", atMost });
    expect([chosen(3), chosen(2), next({ choice: "one_at_a_time", atMost: 2 })]).toEqual(["Phase 6 starts when one finishes", "Phase 6 starts when two finish", "Phase 6 starts when all three are done"]);
    expect(next({ choice: "in_parallel", atMost: 2 }, { 3: "running" })).toBe("Phase 6 starts when it finishes");
  });

  it("names every phase that starts together once a paused run resumes", () => {
    const paused = bare({ state: "paused" }, { phases: phases(3), pause: { pending: false, active: true } });
    expect(withRunView(structuredClone(paused), { startsTogether: ["4", "5"] }).workHeading).toEqual({ heading: "Nothing is running", next: "Phases 4 and 5 start when you resume" });
  });

  it("with a preflight in progress, names every phase that starts after it, and a stopped one by what it is", () => {
    const preflight = (state: "implementing" | "needs_you") => bare({ state, currentPhaseId: "preflight-9c1" }, { phases: phases(3), activities: [phase("preflight-9c1", state, { kind: "preflight", title: "Preflight" }), ...phases(3)], ...(state === "needs_you" ? { needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "preflight-9c1" } } : {}) });
    const next = (snapshot: Snapshot, startsTogether?: string[]) => withRunView(structuredClone(snapshot), { ...(startsTogether ? { startsTogether } : {}) }).workHeading!.next;
    expect(next(preflight("implementing"), ["4", "5"])).toBe("Phases 4 and 5 start when it is done");
    expect(next(preflight("implementing"))).toBe("Phase 4 starts when it is done");
    const beside = side({ 3: "paused" });
    beside.preflightBeside = { phaseId: "preflight-9c1", key: "preflight-9c1", state: "stopped", headerState: "needs_you", needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "preflight-9c1" } } as never;
    expect(next(beside)).toBe("Phase 4 waits for the preflight");
    expect(next(beside, ["4", "5"])).toBe("Phases 4 and 5 wait for the preflight");
    // One that runs beside a stopped phase is counted, and is what everything waits for, not the phase.
    const running = side({ 1: "needs_you" }, { kind: "wait_for_stopped", phases: ["3"], stopped: "1" });
    for (const row of running.phases) if (row.state === "planned" || row.state === "next") row.waits = { reason: "after", phases: ["1"] } as never;
    running.preflightBeside = { phaseId: "preflight-9c1", key: "preflight-9c1", state: "working", headerState: "running" } as never;
    expect(drawn(running).line).toEqual(["Preflight and one phase in progress", "Nothing new starts until the preflight is done"]);
  });

  it("says the home screen's exit holds the next phase, as the run's own does", () => {
    const held = drawn(bare({ state: "implementing" }, { phases: phases(3), exit: { holds: true } as never }));
    expect(held.work).toMatchObject([{ key: "4", state: "next", next: "exiting" }]);
    expect(held.line).toEqual(["Nothing is running", "Nothing new starts"]);
    // Paused as well, the person's Resume is what it waits for.
    expect(drawn(bare({ state: "paused" }, { phases: phases(3), pause: { pending: false, active: true }, exit: { holds: true } as never })).line[1]).toBe("Phase 4 starts when you resume");
  });
});

describe("a pause's words", () => {
  const offer = { pending: false, active: false, runOffer: { available: true, targets: [] } };
  // A session Kiln can stop part way, as the engine's live view gives it.
  const live = (pauses?: "at_end" | "never") => ({ liveControl: { available: pauses === undefined, ...(pauses ? { pauses } : {}) } as Snapshot["liveControl"] }) as Partial<Snapshot>;
  it("say what each choice does, naming the phase on an agent that finishes first (AC-PAUSE-01)", () => {
    const both = drawn(side({ 3: "running", 4: "running" }, undefined, { pause: offer }), { 3: working(), 4: working("codex") }).words;
    expect(both.now).toMatchObject({ available: true, line: "Every phase stops after the command it is running, usually within seconds. The phases stay open. Phase 4 is on Codex, which can’t be paused part way, so it finishes and merges back first." });
    expect(both.after).toMatchObject({ label: "Pause after these phases", line: "The whole run. Lets phases 3 and 4 finish and merge back, starts nothing new, then waits." });
    const alone = drawn(side({ 3: "running" }, undefined, live()), { 3: working() }).words;
    expect([alone.now.line, alone.after.label, alone.after.line]).toEqual(["Stops after the command it is running, usually within seconds. The phase stays open.", "Pause after this phase", "Lets the phase finish. Kiln commits, pushes and checks it, then waits."]);
    // In the PRD's own folder a phase has nothing to merge back into; in a folder of its own it has.
    expect(drawn(side({ 3: "running" }), { 3: working("codex") }).words.now.line).toBe("Phase 3 is on Codex, which can’t be paused part way, so it finishes first.");
    const folder = drawn(side({ 3: "running" }, undefined, { pause: offer }), { 3: working("codex") }).words;
    expect([folder.now.line, folder.after.line]).toEqual(["Phase 3 is on Codex, which can’t be paused part way, so it finishes and merges back first.", "Lets the phase finish and merge back, then waits."]);
    expect(drawn(requirements(stages(1, "running"), "implementing"), { "req-a2": working("codex") }).words.now.line).toBe("Codex can’t be paused part way, so it finishes the stage first.");
    const stage = drawn(requirements(stages(1, "running"), "implementing", {}, live()), { "req-a2": working() }).words;
    expect([stage.now.line, stage.after.line]).toEqual(["Stops after the command it is running, usually within seconds. The stage stays open.", "Lets the stage finish. Kiln checks and pushes its work, then waits before the next session."]);
  });

  it.each<[string, WorkFacts, "at_end" | "never" | undefined, string]>([
    ["a session Kiln can't stop part way", working("antigravity"), "never", "Kiln can’t stop Antigravity CLI part way here, so it finishes the phase first."],
    ["a session Kiln lost its connection to", working(), "at_end", "Kiln lost its connection to the session of phase 3 and can’t stop it, so the pause takes hold once it ends by itself."],
    ["work whose session hasn't started", working("claude_code", { stage: "preparing" }), undefined, "Its session hasn’t started yet, so there is nothing to stop."],
    ["work whose session has ended", working("claude_code", { stage: "checking" }), undefined, "Its session has ended, and Kiln finishes checking the phase first."],
  ])("say what happens instead of a stop within seconds for %s (AC-PAUSE-01)", (_, facts, pauses, now) => {
    expect(drawn(side({ 3: "running" }, undefined, live(pauses)), { 3: facts }).words.now.line).toBe(now);
  });

  it("name each phase among several that finishes first, with the reason the engine has (AC-PAUSE-01, AC-PAUSE-02)", () => {
    const FINISHING = "Its session has ended, and Kiln is checking its work and merging it back.";
    const { now } = drawn(side({ 3: "running", 4: "running" }, undefined, { pause: { ...offer, runOffer: { ...offer.runOffer, finishing: [{ phase: "4", reason: FINISHING }] } } }), { 3: working(), 4: working() }).words;
    expect(now.line).toBe(`Every phase stops after the command it is running, usually within seconds. The phases stay open. Phase 4 can’t be paused part way. ${FINISHING}`);
  });

  it("promise a stop within seconds only for a running phase that has one, and say nothing of a phase that isn't running (AC-PAUSE-01)", () => {
    const line = (states: Record<string, HeaderPhaseState>, agents: Record<string, WorkFacts>, adopted: string[] = []) => {
      const snapshot = side(states, undefined, { pause: offer });
      for (const entry of snapshot.inProgress!) if (adopted.includes(entry.phaseId)) entry.liveControl = { available: true, pauses: "at_end" } as never;
      return drawn(snapshot, agents).words.now.line;
    };
    const ends = (id: string) => `Kiln lost its connection to the session of phase ${id} and can’t stop it, so the pause takes hold once it ends by itself.`;
    expect(line({ 3: "running", 4: "running" }, { 3: working(), 4: working() }, ["3", "4"])).toBe(`${ends("3")} ${ends("4")}`);
    expect(line({ 3: "running", 4: "needs_you" }, { 3: working(), 4: working("codex") })).toBe("Every phase stops after the command it is running, usually within seconds. The phases stay open.");
    expect(line({ 3: "running", 4: "needs_you" }, { 3: working("codex"), 4: working() })).toBe("Phase 3 is on Codex, which can’t be paused part way, so it finishes and merges back first.");
    expect(line({ 3: "waiting", 4: "needs_you" }, {})).toBe("No phase is running, so there is nothing to stop.");
  });

  it("say of a phase with no session what holds it, that it isn't stopped, and that it starts once the run goes on when it gives its place back (AC-PAUSE-01)", () => {
    const base = side({ 3: "running", 4: "running" }, undefined, { pause: offer });
    base.inProgress![1]!.launchHeldByBilling = true;
    const words = (fourth: WorkFacts, third = working(), snapshot = base) => { const { now, after } = drawn(snapshot, { 3: third, 4: fourth }).words; return [now.line, after.line]; };
    const STOPS = "Every phase stops after the command it is running, usually within seconds. The phases stay open.";
    const preparing = working("claude_code", { stage: "preparing" });
    expect(words(preparing)).toEqual([`${STOPS} Phase 4 waits for your billing decision, so there is nothing to stop.`, "The whole run. Lets phases 3 and 4 finish and merge back, starts nothing new, then waits. Phase 4 waits for your billing decision first."]);
    expect(words({ ...preparing, givesPlaceBack: true })).toEqual([`${STOPS} Phase 4 waits for your billing decision, so there is nothing to stop.`, "The whole run. Lets phase 3 finish and merge back, starts nothing new, then waits. Phase 4 waits for your billing decision first, and starts once you resume."]);
    const unread = { ...structuredClone(base), runStops: [{ accountCheckFailed: true, title: "" }] as never };
    for (const one of unread.inProgress!) one.workspace = { branch: `kiln/${one.phaseId}` } as never;
    expect(words({ ...preparing, givesPlaceBack: true }, working(), unread)).toEqual([`${STOPS} Phase 4 waits until Kiln can check your Claude Code account, so there is nothing to stop.`, "The whole run. Lets phase 3 finish and merge back, starts nothing new, then waits. Phase 4 waits until Kiln can check your Claude Code account, and starts once you resume."]);
    const both = side({ 3: "running", 4: "running" }, undefined, { pause: offer });
    const back = { ...preparing, givesPlaceBack: true as const };
    // With none that can stop, nothing promises seconds.
    expect(words(back, back, both)).toEqual(["Phase 3 hasn’t started its session, so there is nothing to stop, and it starts once you resume. Phase 4 hasn’t started its session, so there is nothing to stop, and it starts once you resume.", "The whole run. Starts nothing new, then waits. Phases 3 and 4 haven’t started their sessions, so they start once you resume."]);
    expect(words(working("codex", { stage: "checking" }), working(), both)[0]).toBe(`${STOPS} Phase 4 can’t be paused part way. Its session has ended, and Kiln finishes checking it and merging it back first.`);
    expect(drawn(side({ 3: "running" }, undefined, { pause: offer }), { 3: back }).words.after.line).toBe("Starts nothing new, then waits. Phase 3 hasn’t started its session, so it starts once you resume.");
  });

  it("say what comes before feedback that waits, before a phase's own work while it is prepared, and while a session opens (AC-PAUSE-01, AC-PAUSE-02)", () => {
    const pending = { pause: { pending: true, active: false } };
    const stage = (feedback: string) => drawn({ ...requirements(stages(1, "running"), "implementing", { feedback: [{ id: "f1", text: "Leave out shipping.", at: AT, state: feedback }] } as never), ...pending }, { "req-a2": working() }).words.pending!;
    expect([stage("waiting"), stage("sent")]).toEqual([expect.stringMatching(/ is done, before it works your feedback in\.$/), expect.stringMatching(/ is done\.$/)]);
    const after = drawn(requirements(stages(1, "running"), "implementing", { feedback: [{ id: "f1", text: "Leave out shipping.", at: AT, state: "waiting" }] } as never), { "req-a2": working() });
    expect(after.words.after.line).toMatch(/The feedback you sent is worked in once you resume\.$/);
    // Between the final review and the session that works its feedback in, the pause holds that session back.
    const ahead = { ...requirements(stages(8), "implementing", { afterFinalFeedback: "review" } as never), ...pending };
    const held = drawn(ahead);
    expect([held.words.pending, held.words.now.available]).toEqual(["Kiln pauses before it works your feedback in.", false]);
    expect(held.header!.beside).toEqual({ label: "Next stop for you", value: "Your pause, before your feedback is worked in" });
    expect(drawn({ ...ahead, ...live() }).words.after.line).toBe("Pauses before your feedback is worked in. That starts once you resume.");
    // Prepared from finished phases first: the pause holds the phase's own work back.
    const preparing = working("claude_code", { preparesFirst: true });
    expect(drawn(side({ 3: "running" }, undefined, pending), { 3: preparing }).words.pending).toBe("Kiln pauses when phase 3 has prepared what it needs. It starts its own work once you resume.");
    expect(drawn(side({ 3: "running" }, undefined, live()), { 3: preparing }).words.after.line).toBe("Phase 3 finishes preparing what it needs from finished phases, and starts its own work once you resume.");
    expect(drawn(side({ 3: "running" }, undefined, pending), { 3: preparing }).header!.beside).toEqual({ label: "Next stop for you", value: "Your pause, before phase 3 starts its own work" });
    // A session that opens in a few seconds is neither stopped nor left to finish.
    const opening = drawn(side({ 3: "running", 4: "running" }, undefined, { pause: offer }), { 3: working(), 4: working("cursor", { opening: true }) }).words.now.line;
    expect(opening).toBe("Every phase stops after the command it is running, usually within seconds. The phases stay open. The session of phase 4 is still opening. Pause now works in a few seconds, once it has.");
  });

  it("say of one phase Kiln still gets ready in the PRD's own folder that it starts once the run goes on, before and after the press (AC-PAUSE-01)", () => {
    const ready = working("claude_code", { stage: "preparing", givesPlaceBack: true });
    expect(drawn(side({ 3: "running" }), { 3: ready }).words.after).toMatchObject({ label: "Pause after this phase", line: "Starts nothing new, then waits. Phase 3 hasn’t started its session, so it starts once you resume." });
    expect(drawn(side({ 3: "running" }, undefined, { pause: { pending: true, active: false } }), { 3: ready }).words.pending).toBe("Kiln pauses before phase 3 starts its session.");
  });

  it("keep a chosen pause on the page while nothing is in progress, and name what it waits for by its own name (AC-PAUSE-02)", () => {
    const pause = { pending: true, active: false };
    const between = (more: Partial<Snapshot> = {}, change = {}) => drawn(bare({ state: "implementing" }, { phases: phases(3), pause: { ...pause, ...change }, ...more })).words;
    expect(between().pending).toBe("Kiln pauses before anything new starts.");
    // The heading and the next phase's card say the same: it starts once they resume.
    const drawnBetween = (change = {}) => drawn(bare({ state: "implementing" }, { phases: phases(3), pause: { ...pause, ...change } }));
    expect([drawnBetween().line, drawnBetween().work![0]!.next]).toEqual([["Nothing is running", "Phase 4 starts when you resume"], "pausing"]);
    expect([drawnBetween({ waitsFor: "5" }).line[1], drawnBetween({ waitsFor: "5" }).work![0]!.next]).toEqual(["Phase 4 starts next", "starting"]);
    expect([between().now.available, between().after.available]).toEqual([false, false]);
    expect(between({}, { resumes: "4" }).pending).toBe("Kiln pauses when phase 4 is done.");
    expect(between({}, { waitsFor: "5" }).pending).toBe("Kiln pauses when phase 5 is done.");
    const stop = { phaseId: "run", kind: "plan", title: "The phase plan needs fixing", stoppedAt: AT, checks: [], terminal: { kind: "none" } };
    expect(between({ runStops: [stop] as never }).pending).toBe("Kiln pauses once what stopped the run is settled.");
    // Between two stages too, as while Kiln reads a changed method's plan.
    const stagesBetween = drawn({ ...requirements(stages(1), "implementing"), pause });
    expect([stagesBetween.words!.pending, stagesBetween.line[1], stagesBetween.work![0]!.next]).toEqual(["Kiln pauses before anything new starts.", expect.stringContaining("starts when you resume"), "pausing"]);
    // With no pause set and nothing in progress there is nothing to say.
    expect(drawn(bare({ state: "implementing" }, { phases: phases(3) })).words).toBeUndefined();
    const at = (key: string, kind: "preflight" | "final_delivery", change = {}) => drawn(bare({ state: "implementing", currentPhaseId: key }, { phases: phases(3), activities: [phase(key, "implementing", { kind, title: "" }), ...phases(3)], pause: { ...pause, ...change } })).words.pending;
    expect(at("pr", "final_delivery")).toBe("Kiln pauses when the pull request is done.");
    expect(at("preflight-1", "preflight")).toBe("Kiln pauses when the preflight is done.");
    // Interrupted work behind the preflight goes on first, and the pause waits for that.
    expect(at("preflight-1", "preflight", { resumes: "4" })).toBe("Kiln pauses when phase 4 is done.");
  });

  it("offer Pause on a finished run that is working again, with its card and its next work (AC-NOW-02)", () => {
    const again = (state: "implementing" | "complete", more: Partial<Snapshot> = {}) => { const base = bare({ state, completedAt: AT, workingAgain: true }, { phases: phases(3), ...more }); return drawn(base, { 4: working() }); };
    const running = again("implementing", { feature: { ...bare({ state: "implementing" }).feature, completedAt: AT, workingAgain: true, currentPhaseId: "4" }, phases: phases(3, ["4"]), ...live() });
    expect(running.words).toMatchObject({ now: { available: true }, after: { label: "Pause after this phase" } });
    expect(running.line).toEqual(["One phase in progress", "Phase 5 starts when it is done"]);
    expect(running.work!.map(card => [card.key, card.kind])).toEqual([["4", "phase"]]);
    expect(again("implementing").work).toMatchObject([{ key: "4", state: "next" }]);
  });

  it("say what a chosen pause waits for, and what it kept (AC-PAUSE-02, AC-PAUSE-03)", () => {
    // One carried through Start from the base branch names the phase it was asked for, whatever runs before it.
    expect(drawn(side({ 3: "running" }, undefined, { pause: { ...offer, pending: true, waitsFor: "4" } })).words.pending).toBe("Kiln pauses when phase 4 is done.");
    const both = side({ 3: "running", 4: "running" }, undefined, { pause: { ...offer, pending: true } });
    const later = drawn(both).words;
    // One nothing has been started for gives its place back, at once or when its billing decision is made.
    const back = working("claude_code", { stage: "preparing", givesPlaceBack: true });
    expect(drawn(both, { 3: working(), 4: back }).words.pending).toBe("Kiln pauses when phase 3 is done.");
    expect(drawn(both, { 3: back, 4: back }).words.pending).toBe("Kiln pauses before phases 3 and 4 start their sessions.");
    const deciding = side({ 3: "running", 4: "running" }, undefined, { pause: { ...offer, pending: true } });
    deciding.inProgress![1]!.launchHeldByBilling = true;
    expect(drawn(deciding, { 3: working(), 4: back }).words.pending).toBe("Kiln pauses when phase 3 is done and you have made the billing decision for phase 4.");
    expect(later.pending).toBe("Kiln pauses when phases 3 and 4 are done.");
    const stopping = drawn(side({ 3: "pausing", 4: "running" }, undefined, { pause: run("pausing", [{ activityKey: "3", kind: "paused", text: "" }, { activityKey: "4", kind: "finishing", text: "" }]) }), { 3: working(), 4: working("codex") }).words;
    expect(stopping.stopping).toBe("Kiln is pausing. Phase 3 has stopped. Phase 4 is on Codex, which can’t be paused part way, so it finishes and merges back first.");
    expect(drawn(side({ 3: "paused", 4: "paused" }, undefined, { pause: run("paused", []) })).words.held).toBe("Paused by you. Nothing is running, and both conversations are kept.");
    expect(drawn(side({ 3: "paused", 4: "paused", 5: "running" })).words.held).toBe("Paused by you. Phases 3 and 4 are still paused, and both conversations are kept.");
    // Nothing runs either while the other phase waits for usage or needs the person.
    for (const other of ["waiting", "needs_you"] as const) expect(drawn(side({ 3: "paused", 4: other })).words.held).toBe("Phase 3 is paused by you. Nothing is running, and the conversation is kept.");
    // Nor does one whose launch waits for the billing decision.
    const billed = side({ 3: "paused", 4: "running" });
    billed.inProgress![1]!.launchHeldByBilling = true;
    expect(drawn(billed).words.held).toBe("Phase 3 is paused by you. Nothing is running, and the conversation is kept.");
  });
});
