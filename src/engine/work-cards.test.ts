// The cards of the work in progress, the heading over them and the words of a pause (Kiln Follow
// Your Run UI AC-NOW-01, AC-NOW-02, AC-PARALLEL-02, AC-PAUSE-01 to 03, AC-MESSAGE-01), worked out
// from a snapshot in each state of the approved mockups. The facts the engine feeds in are proved in
// the engine's own tests, and how the page draws them in the screen and browser tests.

import { describe, expect, it } from "vitest";
import { bare, building, phases, requirements, stages } from "../test-support/run-states.js";
import type { HeaderAddition, HeaderPhaseState } from "./parallel-view.js";
import { withRunView } from "./run-view.js";
import type { Snapshot } from "./snapshot.js";
import { CARD_MESSAGE_LIMIT, type WorkFacts } from "./work-cards.js";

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
    const activity = { lastMessage: { text: "a".repeat(CARD_MESSAGE_LIMIT + 1), at: AT, line: 3 }, lastActions: [] };
    const { work } = drawn(side({ 3: "running" }), { 3: working("claude_code", { activity }) });
    expect([work![0]!.said!.text.length, work![0]!.said!.cut]).toEqual([CARD_MESSAGE_LIMIT, true]);
    activity.lastMessage.text = "a".repeat(CARD_MESSAGE_LIMIT);
    expect(drawn(side({ 3: "running" }), { 3: working("claude_code", { activity }) }).work![0]!.said!.cut).toBeUndefined();
  });

  it("name a stage's skill in place of steps, and send its messages as feedback (AC-MESSAGE-01)", () => {
    const { work } = drawn(requirements(stages(1, "running"), "implementing"), { "req-a2": working() });
    expect(work![0]).toMatchObject({ kind: "stage", eyebrow: "requirements stage 2 of 9", title: "Refine the PRD", message: { available: true, feedback: true } });
    expect(work![0]!.steps).toBeUndefined();
  });

  it("say why an agent or a piece of work can't be messaged (AC-MESSAGE-01)", () => {
    const { work } = drawn(side({ 3: "running" }), { 3: working("codex") });
    expect(work![0]!.message).toEqual({ available: false, reason: "Codex can’t be messaged while it runs." });
    const pr = drawn(bare({ state: "implementing", currentPhaseId: "pr" }, { phases: phases(8) }));
    expect(pr.work![0]!.message).toEqual({ available: false, reason: "The pull request’s session can’t be messaged or paused." });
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

describe("pausing one phase while others run (AC-SESSION-02)", () => {
  it("says which phases carry on and which wait for it", () => {
    const base = side({ 3: "running", 4: "running" });
    for (const row of base.phases) if (row.id === "5" || row.id === "7") row.waits = { reason: "after", phases: ["3"] } as never;
    const { work } = drawn(base, { 3: working(), 4: working("codex") });
    expect(work![0]!.pauseAlone!.line).toBe("Only phase 3. Phase 4 carries on. Phases 5 and 7 wait for it.");
    expect(work![1]!.pauseAlone).toMatchObject({ available: false, line: "Codex can’t be paused part way through a phase." });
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
    ["the requirements", requirements(stages(1, "running"), "implementing"), ["Requirements in progress", "The phases start after your final review"]],
  ])("reads as the mockup with %s", (_, snapshot, line) => { expect(drawn(snapshot).line).toEqual(line); });
});

describe("a pause's words", () => {
  const offer = { pending: false, active: false, runOffer: { available: true, targets: [] } };
  it("say what each choice does, naming the phase on an agent that finishes first (AC-PAUSE-01)", () => {
    const both = drawn(side({ 3: "running", 4: "running" }, undefined, { pause: offer }), { 3: working(), 4: working("codex") }).words;
    expect(both.now).toMatchObject({ available: true, line: "Every phase stops after the command it is running, usually within seconds. The phases stay open. Phase 4 is on Codex, which can’t be paused part way, so it finishes and merges back first." });
    expect(both.after).toMatchObject({ label: "Pause after these phases", line: "The whole run. Lets phases 3 and 4 finish and merge back, starts nothing new, then waits." });
    const alone = drawn(side({ 3: "running" }), { 3: working() }).words;
    expect([alone.now.line, alone.after.label, alone.after.line]).toEqual(["Stops after the command it is running, usually within seconds. The phase stays open.", "Pause after this phase", "Lets the phase finish. Kiln commits, pushes and checks it, then waits."]);
    expect(drawn(side({ 3: "running" }), { 3: working("codex") }).words.now.line).toBe("Phase 3 is on Codex, which can’t be paused part way, so it finishes and merges back first.");
    expect(drawn(requirements(stages(1, "running"), "implementing"), { "req-a2": working("codex") }).words.now.line).toBe("Codex can’t be paused part way through a stage.");
    const stage = drawn(requirements(stages(1, "running"), "implementing"), { "req-a2": working() }).words;
    expect([stage.now.line, stage.after.line]).toEqual(["Stops after the command it is running, usually within seconds. The stage stays open.", "Lets the stage finish. Kiln checks and pushes its work, then waits before the next session."]);
  });

  it("say what a chosen pause waits for, and what it kept (AC-PAUSE-02, AC-PAUSE-03)", () => {
    const later = drawn(side({ 3: "running", 4: "running" }, undefined, { pause: { ...offer, pending: true } })).words;
    expect(later.pending).toBe("Kiln pauses when phases 3 and 4 are done.");
    const stopping = drawn(side({ 3: "pausing", 4: "running" }, undefined, { pause: run("pausing", [{ activityKey: "3", kind: "paused", text: "" }, { activityKey: "4", kind: "finishing", text: "" }]) }), { 3: working(), 4: working("codex") }).words;
    expect(stopping.stopping).toBe("Kiln is pausing. Phase 3 has stopped. Phase 4 is on Codex, which can’t be paused part way, so it finishes and merges back first.");
    expect(drawn(side({ 3: "paused", 4: "paused" }, undefined, { pause: run("paused", []) })).words.held).toBe("Paused by you. Nothing is running, and both conversations are kept.");
    expect(drawn(side({ 3: "paused", 4: "paused", 5: "running" })).words.held).toBe("Paused by you. Phases 3 and 4 are still paused, and both conversations are kept.");
  });
});
