// Where a chosen pause takes hold, what every surface says of the work a restart or a stopped
// preflight left, and when finished work's page gives its command (Kiln Follow Your Run UI
// AC-PAUSE-02, AC-JOURNEY-04, AC-SESSION-03, AC-CLI-01), over real Git with scripted sessions.

import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { join } from "node:path";
import * as auditSnapshots from "../audit/snapshots.js";
import * as descriptionCheck from "./description-check.js";
import { readWork } from "../control/private-state.js";
import { statusProjection } from "../control/projection.js";
import { terminalText } from "../control/terminal-facts.js";
import { stateRoot } from "../state/state-files.js";
import { terminalColors } from "../terminal-output.js";
import { createHarness, finalPhaseRun, landingSession, waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { drivenRun, gates, parallelSession, planOf } from "../test-support/parallel-run.js";
import { formatDecisionLine } from "../underway-output.js";
import { writePrdRecord } from "../state/records.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";
import { headerLine } from "./run-words.js";

let harness: Harness | undefined;
afterEach(async () => { vi.restoreAllMocks(); await harness?.cleanup(); harness = undefined; });
const waitFor = (condition: () => boolean) => poll(condition, 60_000);
/** Kiln's stop ends a session that waits at a gate sooner than its default half minute. */
const STOPPED_AT_A_GATE = { stopWaitMs: 500 };
const parallelRun: typeof drivenRun = async (...given) => { const made = await drivenRun(...given); harness = made.h; return made; };
const plain = terminalColors({ isTTY: false }, {});
const status = (h: Harness, engine: Engine) => statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine);
const preflight = (words: string): ScenarioSession => ({ actions: [{ skill: "enso-method:build-preflight" }, { result: words }, { exit: 0 }] });
const ITEMS = "Preflight: 1 item needs you\n\n1. Sign in to npm.";
/** Presses once as the engine enters its own `step`, before that step does anything. */
function pressedDuring(engine: Engine, step: "addNamedRepositories" | "launchReadiness", which: (first: never) => boolean, press: () => void) {
  const steps = engine as unknown as Record<string, (...given: unknown[]) => Promise<unknown>>;
  const real = steps[step]!.bind(engine);
  let pressed = false;
  vi.spyOn(steps, step).mockImplementation(async (...given) => { if (!pressed && which(given[0] as never)) { pressed = true; press(); } return real(...given); });
}
const atGate = (path: string): ScenarioSession["actions"] => [{ touch: `${path}.here` }, { waitForFile: path }];

/** Each phase of the plan as the run's page lists it: where it stands and what it waits for. */
const rowsOf = (engine: Engine) => buildSnapshot(engine).plan!.sections.flatMap(section => section.rows).filter(row => row.kind === "phase").map(row => [row.key, row.state, row.waits]);

describe("a pause carried through Start from the base branch (AC-PAUSE-02)", () => {
  it("lets the phase it names keep its place and finish beside another, says it waits for that one, and holds once it is done", async () => {
    const { h, gate, script, doing, done } = await parallelRun(["None", "None", "None", "None"]);
    script(Object.fromEntries(["1", "2", "3", "4"].map(id => [id, [parallelSession(`src/${id}.txt`, id === "4" ? {} : { waits: gate.path(id) })]])));
    Object.assign(h.engine.record.pause, { requestedAt: new Date().toISOString(), requestedFor: "3" });
    await h.engine.start({ refinementConfirmed: true });
    // Both start though a pause is asked for: it waits for phase 3, which hasn't.
    await gate.reached("1", "2");
    const early = buildSnapshot(h.engine);
    expect(early.pause).toMatchObject({ pending: true, waitsFor: "3", words: { pending: "Kiln pauses when phase 3 is done." } });
    expect(early.header!.beside).toEqual({ label: "Next stop for you", value: "Your pause, after phase 3" });
    expect(early.workHeading!.next).toBe("Phase 3 starts when one finishes");
    expect(status(h, h.engine).pause_status).toBe("Will pause after Phase 3 finishes. Current work continues.");
    gate.open("1"); await done("1");
    await gate.reached("3");
    expect(doing()).toEqual(["2", "3"]);
    gate.open("3"); await done("3");
    // Now it is due: phase 2 still finishes, and phase 4 doesn't start in the place left free.
    expect(buildSnapshot(h.engine).pause.waitsFor).toBeUndefined();
    gate.open("2"); await done("2");
    await h.engine.settled();
    expect(h.engine.record.pause.activeSince).toBeDefined();
    expect(h.engine.record.phases["4"]?.sessionIds ?? []).toEqual([]);
    // What finished is named by the phase the pause was for, not by all that finished since (AC-PAUSE-03).
    expect(buildSnapshot(h.engine).pause.requestedFor).toBe("3");
  });

  it.each(["while the phase before it runs", "while Kiln looks for its repository"])("holds before a next phase Kiln couldn't start, so that phase's stop never takes the pause's place, chosen %s", async when => {
    const first = landingSession();
    first.actions.splice(1, 0, { bash: "cd docs/prds/customer-returns && f=phase-2b-store-credit.md && { head -n 1 $f; printf '\\n**Repositories:** lending-api\\n'; tail -n +2 $f; } > named && mv named $f" });
    harness = await createHarness({ sessions: [] });
    const h = harness, { engine } = h, gate = gates(h);
    first.actions.unshift(...atGate(gate.path("1"))!);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first] }));
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    if (when.includes("runs")) expect(engine.pause()).toEqual({ ok: true });
    else pressedDuring(engine, "addNamedRepositories", (leaf: { id: string }) => leaf.id === "2b", () => expect(engine.pause()).toEqual({ ok: true }));
    gate.open("1");
    await engine.settled();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(engine.record.phases["2b"]?.stop).toBeUndefined();
    expect(buildSnapshot(engine)).toMatchObject({ feature: { state: "paused" }, workHeading: { next: "Phase 2b starts when you resume" } });
  });
});

describe("what holds the planned phases before the build (Kiln Follow Your Run UI AC-PLAN-03)", () => {
  it("is said on each phase that waits for no other: a pause asked for, then Resume Kiln", async () => {
    const folder = "count-boxes", dir = `docs/prds/${folder}`;
    const report = (skill: string, next: "requirements" | "build", milestones: string[]) => ({ result: `\`\`\`kiln-report\n${JSON.stringify({ kilnReport: 1, ran: [{ skill, title: skill }], finished: true, next: { kind: next, skill: "stakeholder-review-package", title: "Stakeholder review", reaches: [] }, milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir })}\n\`\`\`` });
    const written = planOf(["None", "None", "1"]);
    const h = harness = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [], engineOptions: STOPPED_AT_A_GATE });
    const gate = gates(h);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
      { actions: [...Object.entries(written).map(([name, content]) => ({ write: { path: `${dir}/${name.replace("customer-returns", folder)}`, content } })), { commit: "docs: the requirements" }, report("phase-split", "requirements", ["prd_refined", "design_ready", "requirements_finished"]), { exit: 0 }] },
      { actions: atGate(gate.path("review")) },
    ] }));
    expect(await h.engine.changeSettings({ phasesRun: { choice: "in_parallel" } })).toMatchObject({ ok: true });
    expect(await h.engine.start()).toMatchObject({ ok: true });
    await gate.reached("review");
    const said = (engine: Engine) => rowsOf(engine).map(([, state, waits]) => [state, waits]);
    const after = ["planned", "After phase 1"];
    // Nothing holds them: phases 1 and 2 wait for nothing but the review.
    expect(said(h.engine)).toEqual([["planned", undefined], ["planned", undefined], after]);
    expect(h.engine.pause()).toEqual({ ok: true });
    expect(said(h.engine)).toEqual([...Array<unknown>(2).fill(["planned", "Waits: the run pauses before then"]), after]);
    expect(h.engine.cancelPause()).toEqual({ ok: true });
    // Closed while the review is made, the run waits for Resume Kiln.
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    // The line kiln run opens with says so too (AC-JOURNEY-04).
    expect(formatDecisionLine(await engine.decide({ review: true }), engine, terminalColors({}, {}))).toMatch(/^● Interrupted\. Press Resume Kiln/);
    expect(said(engine)).toEqual([...Array<unknown>(2).fill(["planned", "Waits for you to resume"]), after]);
  });
});

describe("a pause that is due while the step after it can't start (AC-PAUSE-02)", () => {
  const PHASE_2 = "docs/prds/customer-returns/phase-2b-store-credit.md";
  /** The last work before each step, gated; `breaks` makes the next step stop the run, `where` names what it stops. */
  it.each<[string, (h: Harness) => void, string, Parameters<typeof createHarness>[0]?]>([
    ["GitHub can't be read before the final pull request", h => writeFileSync(h.ghStatePath, "not json"), "pr", finalPhaseRun()],
    ["the audit can't be made ready", () => { vi.spyOn(auditSnapshots, "captureSnapshot").mockRejectedValue(new Error("git ls-tree failed.")); }, "pr", { ...finalPhaseRun(), auditCycles: true }],
    ["the plan can't be read", h => renameSync(join(h.engine.worktreePath, PHASE_2), join(h.engine.worktreePath, `${PHASE_2}.away`)), "2b"],
  ])("%s: the pause holds first, can be taken back, and the stop comes after it", async (_name, breaks, where, options = { sessions: [] }) => {
    harness = await createHarness({ ...options, sessions: [] });
    const h = harness, { engine } = h, gate = gates(h);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [...atGate(gate.path("last"))!, ...landingSession().actions] }] }));
    await engine.start({ refinementConfirmed: true });
    await gate.reached("last");
    const working = engine.current!.phaseKey;
    expect(engine.pause()).toEqual({ ok: true });
    // It breaks once the phase is over, so the phase's own checks pass.
    const off = engine.onChange(() => { if (engine.record.phases[working]!.doneAt) { off(); breaks(h); } });
    gate.open("last");
    await engine.settled();
    expect(engine.record.phases[working]!.doneAt).toBeDefined();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(engine.stoppedPhaseKey()).toBeUndefined();
    expect(buildSnapshot(engine)).toMatchObject({ feature: { state: "paused" }, pause: { active: true } });
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    expect(engine.record.pause.activeSince).toBeUndefined();
    expect(engine.stoppedPhaseKey()).toBe(where);
    // A plan that can't be read stops the whole run, not the phase it would have gone on to: no account is at work on that one (Kiln Follow Your Run UI AC-ACCOUNTS-01).
    if (where === "2b") expect(engine.accountsContext("2b", false).subject).toMatchObject({ name: "phase 2b", inUse: false });
  });

  it("holds before a pull request that already passes completes the run, and lets it complete once the run goes on", async () => {
    harness = await createHarness({ ...finalPhaseRun(), sessions: [] });
    const h = harness, { engine } = h, gate = gates(h);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [...atGate(gate.path("last"))!, ...landingSession("src/dashboard.txt").actions] }] }));
    await engine.start({ refinementConfirmed: true });
    await gate.reached("last");
    h.setPulls([{ repo: "acme/acme-shop", number: 218, title: "Customer returns", url: "https://github.com/acme/acme-shop/pull/218", isDraft: false, isCrossRepository: false, headRefName: engine.record.settings.featureBranch, baseRefName: "develop", additions: 120, deletions: 4, commits: [{ oid: "a" }] }]);
    // An earlier pull request session of the run wrote its part of the description, as on a run that went back to work.
    vi.spyOn(descriptionCheck, "descriptionRow").mockReturnValue({ name: "Pull request description", passed: true, facts: [] });
    expect(engine.pause()).toEqual({ ok: true });
    gate.open("last");
    await engine.settled();
    expect(engine.record).toMatchObject({ pause: { activeSince: expect.any(String) } });
    expect(engine.record.completedAt).toBeUndefined();
    // So does one still set when Kiln opens again.
    engine.record.pause = { requestedAt: new Date().toISOString() };
    expect(await engine.decide()).toMatchObject({ kind: "paused", beforePhaseKey: "pr" });
    expect(engine.record.completedAt).toBeUndefined();
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
    expect(engine.record.phases["pr"]?.sessionIds ?? []).toEqual([]);
  });

  it("takes hold though a phase beside the running one fails what is checked before it starts, and leaves no stop behind (AC-PAUSE-01)", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "None"], { files: planOf(["None", "None"], { 2: "**Repositories:** no-such-shop" }), engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt")] });
    const { engine } = h;
    // Pressed while phase 2 is being got ready, once phase 1 runs.
    const steps = engine as unknown as { addNamedRepositories(leaf: { id: string }, ...rest: unknown[]): Promise<unknown> }, real = steps.addNamedRepositories.bind(engine);
    let pressed = false;
    vi.spyOn(steps, "addNamedRepositories").mockImplementation(async (leaf, ...rest) => {
      if (leaf.id === "2" && !pressed) { pressed = true; await gate.reached("1"); expect(engine.pause()).toEqual({ ok: true }); }
      return real(leaf, ...rest);
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => engine.phasesInProgress().join() === "1" && engine.record.pause.requestedAt !== undefined);
    expect(engine.record.phases["2"]?.stop).toBeUndefined();
    gate.open("1"); await done("1");
    await engine.settled();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(buildSnapshot(engine).feature.state).toBe("paused");
    // What is wrong comes to the person once the run goes on.
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    expect(engine.stoppedPhaseKey()).toBe("2");
  });

  it("still comes first when Kiln opens again before it took hold", async () => {
    harness = await createHarness({ sessions: [] });
    const h = harness, gate = gates(h);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [...atGate(gate.path("last"))!, ...landingSession().actions] }] }));
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("last");
    expect(h.engine.pause()).toEqual({ ok: true });
    gate.open("last");
    await h.engine.settled();
    // As the record stood between the end of phase 1 and the pause taking hold.
    delete h.engine.record.pause.activeSince;
    writePrdRecord(h.stateDirectory, h.engine.record);
    renameSync(join(h.engine.worktreePath, PHASE_2), join(h.engine.worktreePath, `${PHASE_2}.away`));
    const engine = h.reopenFromDisk();
    expect(await engine.decide()).toMatchObject({ kind: "paused" });
    expect(engine.stoppedPhaseKey()).toBeUndefined();
  });

  it.each(["as soon as it is next", "while its launch is checked"])("takes hold before a phase Kiln still gets ready, and says so instead of naming that phase, chosen %s (AC-PAUSE-01)", async when => {
    harness = await createHarness({ sessions: [landingSession()] });
    const { engine } = harness;
    let shown: ReturnType<typeof buildSnapshot> | undefined, before: ReturnType<typeof buildSnapshot> | undefined;
    const press = () => {
      before = buildSnapshot(engine);
      expect(engine.pause()).toEqual({ ok: true });
      shown = buildSnapshot(engine);
    };
    if (when.includes("launch")) pressedDuring(engine, "launchReadiness", (key: string) => key === "2b", press);
    else { const off = engine.onChange(() => { if (before || engine.current?.phaseKey !== "2b") return; press(); off(); }); }
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    expect(JSON.stringify(before!.pause.words)).toContain("Starts nothing new, then waits. Phase 2b hasn’t started its session, so it starts once you resume.");
    // Whether it will take messages is known from its agent alone (AC-MESSAGE-01).
    expect(before!.work!.find(card => card.key === "2b")!.message).toEqual({ available: false, reason: process.platform === "darwin" ? "It can be messaged once its session has started." : "Claude Code can’t be messaged here." });
    expect(shown!.pause).toMatchObject({ pending: true, words: { pending: "Kiln pauses before phase 2b starts its session." } });
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(engine.record.phases["2b"]?.sessionIds ?? []).toEqual([]);
  });

  it("can be chosen for the one phase still running beside a stop of the whole run (AC-PAUSE-01)", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "1"]);
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    engine.record.phases.run = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "selection", at: new Date().toISOString(), checkedAt: new Date().toISOString(), checks: [] } };
    await waitFor(() => !engine.commands.busy);
    expect(engine.controlView().controls.find(one => one.name === "request-pause")).toMatchObject({ available: true });
    expect(engine.pause()).toEqual({ ok: true });
    expect(engine.controlView().controls.find(one => one.name === "cancel-pause")).toMatchObject({ available: true });
    gate.open("1"); await done("1");
    await engine.settled();
    expect(engine.record.phases["2"]?.sessionIds ?? []).toEqual([]);
    // It is still set, and takes hold once what stopped the run is over.
    expect(engine.record.pause).toMatchObject({ requestedAt: expect.any(String) });
    expect(buildSnapshot(engine).pause.words!.pending).toBe("Kiln pauses once what stopped the run is settled.");
    delete engine.record.phases.run;
    expect(await engine.decide()).toMatchObject({ kind: "paused" });
    expect(engine.record.pause.activeSince).toBeDefined();
  });
});

describe("a pause after phases in folders of their own (AC-PAUSE-02)", () => {
  /** A file of the person's that phase 1's work would land on in the PRD's worktree, which stops the run once that worktree is brought current. */
  const inTheWay = (prd: string) => { mkdirSync(join(prd, "src"), { recursive: true }); writeFileSync(join(prd, "src/1.txt"), "mine\n"); };

  it.each([["one phase", ["None", "1"], ["1"]], ["two side by side", ["None", "None", "1, 2"], ["1", "2"]]])("%s: holds when their folders can't be removed yet, and what stops the run then comes once it goes on", async (_name, dependencies, running) => {
    const { h, prd, gate, script, done } = await parallelRun(dependencies);
    const { engine } = h;
    script(Object.fromEntries(running.map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]])));
    await engine.start({ refinementConfirmed: true });
    await gate.reached(...running);
    expect(engine.pause()).toEqual({ ok: true });
    inTheWay(prd);
    for (const id of running) { gate.open(id); await done(id); }
    await waitFor(() => engine.record.pause.activeSince !== undefined || engine.stoppedPhaseKey() !== undefined);
    await engine.settled();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(engine.stoppedPhaseKey()).toBeUndefined();
    expect(buildSnapshot(engine)).toMatchObject({ feature: { state: "paused" } });
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    expect(engine.record.phases.run!.stop!.checks).toMatchObject([{ name: "Feature branch current", passed: false }]);
  });

  it("goes on with an interrupted phase first when Kiln opens again with a preflight due, and holds once that phase is done", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "1", "2"], { preflight: true, engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [{ actions: atGate(gate.path("2")) }, landingSession("src/2.txt")] }, { preflightSessions: [preflight("Ready."), preflight("Ready.")] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    expect(await h.engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    gate.open("1"); await done("1");
    await gate.reached("2");
    expect(h.engine.pause()).toEqual({ ok: true });
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    // While the preflight runs ahead of it, the pause names the phase it waits for.
    let during: ReturnType<typeof buildSnapshot>["pause"] | undefined;
    const off = engine.onChange(() => { if (!during && engine.current?.phaseKey.startsWith("preflight-") && engine.current.processRunning) during = buildSnapshot(engine).pause; });
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    off();
    expect(during).toMatchObject({ pending: true, resumes: "2", words: { pending: "Kiln pauses when phase 2 is done." } });
    expect(engine.record.preflight!.activities).toHaveLength(2);
    expect(engine.record.phases["2"]!.doneAt).toBeDefined();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(engine.record.phases["3"]?.sessionIds ?? []).toEqual([]);
  });
});

describe("work interrupted behind a preflight that stopped (AC-SESSION-03)", () => {
  it("one at a time, never offers its conversation as finished work", async () => {
    harness = await createHarness({ sessions: [], preflight: true, engineOptions: STOPPED_AT_A_GATE });
    const h = harness, gate = gates(h);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [...atGate(gate.path("1")), ...landingSession().actions] }], preflightSessions: [preflight("I ran out of time."), preflight(ITEMS)] }));
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    const [checked] = engine.record.preflight!.activities;
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    const snapshot = buildSnapshot(engine);
    expect(snapshot.needsYou?.phaseId).toMatch(/^preflight-/);
    const answers = snapshot.sessionTerminals!;
    // Both are work in progress, each on its account (Kiln Follow Your Run UI AC-ACCOUNTS-01).
    const agentOf = engine.agentOf.bind(engine);
    const onCodex = vi.spyOn(engine, "agentOf").mockImplementation(key => key === "1" ? "codex" : agentOf(key));
    expect(engine.accountsContext(snapshot.needsYou!.phaseId, false).besideOn).toEqual(["claude_code", "codex"]);
    onCodex.mockRestore();
    // Kiln takes phase 1 up again itself, so a second session on its files is never offered; the first preflight is over.
    expect(answers["1"]).toBeUndefined();
    expect(snapshot.work!.find(card => card.key === "1")).toMatchObject({ state: "interrupted", heldBy: "preflight", terminal: { kind: "later" } });
    expect(answers[`preflight-${checked!.activityId}`]).toMatchObject({ kind: "reopens" });
  });

  it("side by side, every surface names the preflight that needs the person, and kiln status gives its command beside a stop of the whole run too", async () => {
    const { h, gate, script } = await parallelRun(["None", "None", "None"], { preflight: true, atMost: 2, engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [{ actions: atGate(gate.path("1")) }], 2: [{ actions: atGate(gate.path("2")) }] }, { preflightSessions: [preflight("I ran out of time."), preflight(ITEMS)] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    const decision = await engine.decide({ review: true });
    // Reopened with nothing stopped, the terminal says the run was interrupted.
    expect(formatDecisionLine(decision, engine, plain)).toBe("● Interrupted. Press Resume Kiln on its page to go on, or use kiln run <path> --resume on the next launch.");
    expect(headerLine(buildSnapshot(engine))).toMatchObject({ label: "Interrupted", subject: "Phases 1 and 2" });
    expect(await engine.start()).toMatchObject({ ok: true });
    await waitFor(() => engine.preflightBeside !== undefined && engine.record.phases[engine.preflightBeside]?.stop !== undefined && !engine.commands.busy);
    const snapshot = buildSnapshot(engine);
    expect(headerLine(snapshot)).toMatchObject({ label: "Needs you", subject: "Preflight" });
    expect(snapshot.header!.words).toBe("Needs you");
    // The heading names the phase the preflight holds back beside those in progress (AC-PARALLEL-02).
    expect(await engine.changeSettings({ phasesRun: { choice: "in_parallel", atMost: 3 } })).toMatchObject({ ok: true });
    expect([engine.startsTogether(), buildSnapshot(engine).workHeading!.next]).toEqual([["3"], "Phase 3 waits for the preflight"]);
    const heldBack = rowsOf(engine);
    const command = snapshot.work!.find(card => card.kind === "preflight")!.terminal as { command: string };
    expect(command.command).toContain("claude --resume");
    const report = status(h, engine);
    expect(report.preflight_in_progress).toMatchObject({ key: engine.preflightBeside, header_state: "needs_you", terminal_command: { kind: "reopens", state: "current", command: command.command } });
    const told = `In a terminal, the preflight (reopens its conversation):\n  ${command.command}`;
    expect(terminalText(report)).toContain(told);
    // With the whole run stopped too.
    engine.record.phases.run = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: structuredClone(engine.record.phases[engine.preflightBeside!]!.stop!) };
    expect(terminalText(status(h, engine))).toContain(told);
    delete engine.record.phases.run;
    // Reopened again, the terminal says what needs the person before what waits for Resume Kiln.
    await engine.stop("sigint");
    const again = h.reopenFromDisk();
    const next = await again.decide({ review: true });
    expect(formatDecisionLine(next, again, plain)).toBe("● Preflight needs you. Press Resume Kiln on its page to go on with the rest, or use kiln run <path> --resume on the next launch.");
    // While the preflight stood still, the phase it held back said so, and nothing was next (AC-PLAN-03).
    expect(heldBack).toEqual([["1", "interrupted", undefined], ["2", "interrupted", undefined], ["3", "planned", "After the preflight, which needs you"]]);
  });
});

describe("finished work's command (AC-SESSION-03)", () => {
  it("shows while every place is held by a phase that needs the person, waits once Kiln would start one at a usage limit's reset, and shows again when an exit holds that", async () => {
    const reset = Math.floor(Date.now() / 1000) + 7_200;
    const { h, gate, script, done } = await parallelRun(["None", "None", "None"], { preflight: true });
    const { engine } = h;
    expect(await engine.changeSettings({ resumeAfterUsageLimit: false })).toMatchObject({ ok: true });
    script({ 1: [{ actions: [...atGate(gate.path("1"))!, { refuse: { rateLimitType: "five_hour", resetsAt: reset } }, { exit: 1 }] }], 2: [{ actions: [...atGate(gate.path("2")), { result: "I stopped." }, { exit: 0 }] }, parallelSession("src/2.txt")], 3: [parallelSession("src/3.txt")] }, { preflightSessions: [preflight("Preflight: ready\n\n3 phases.")] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    const checked = `preflight-${engine.record.preflight!.activities[0]!.activityId}`;
    gate.open("1");
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined);
    gate.open("2");
    await waitFor(() => engine.record.phases["2"]?.stop !== undefined);
    await engine.settled();
    const answer = () => buildSnapshot(engine).sessionTerminals![checked];
    // Phase 3 waits for the account and for a place, which the reset doesn't free.
    expect(buildSnapshot(engine).phases.find(row => row.id === "3")!.waits).toMatchObject({ reason: "account_at_limit" });
    expect(answer()).toMatchObject({ kind: "reopens" });
    expect(await engine.forPhase("2", () => engine.resume(recoveryRequest(engine)))).toMatchObject({ ok: true });
    await done("2");
    await engine.settled();
    expect(answer()).toMatchObject({ kind: "later", line: expect.stringContaining("still working") });
    // The home screen's exit holds phase 3 whatever the account's reset.
    engine.holdForHomeExit();
    expect(answer()).toMatchObject({ kind: "reopens" });
  });

  it("shows while a preflight that needs the person holds up the phases the plan would start", async () => {
    const { h, gate, script } = await parallelRun(["None", "1"], { preflight: true });
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })] }, { preflightSessions: [preflight("Preflight: ready\n\n2 phases."), preflight(ITEMS)] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    expect(engine.pause()).toEqual({ ok: true });
    gate.open("1");
    await waitFor(() => engine.record.pause.activeSince !== undefined);
    await engine.settled();
    // Resumed, the run is checked again first, and that check needs the person.
    expect(await engine.start()).toMatchObject({ ok: true });
    await waitFor(() => { const again = engine.record.preflight!.activities[1]; return !!again && !!engine.record.phases[`preflight-${again.activityId}`]?.stop; });
    await engine.settled();
    const [first, second] = engine.record.preflight!.activities;
    const snapshot = buildSnapshot(engine);
    expect(snapshot.work!.map(card => [card.key, card.state])).toEqual([[`preflight-${second!.activityId}`, "needs_you"]]);
    expect(engine.scheduleView()!.starts).toEqual([]);
    // Phase 2 waits for no phase any more, only for that preflight, so it isn't next (AC-PLAN-03).
    expect(rowsOf(engine)).toEqual([["1", "done", undefined], ["2", "planned", "After the preflight, which needs you"]]);
    expect(snapshot.sessionTerminals![`preflight-${first!.activityId}`]).toMatchObject({ kind: "reopens" });
    // Stopped while it sets up an audit, which has no name yet, Kiln still says what didn't start (AC-JOURNEY-04).
    Object.assign(engine, { activeCheck: "audit-allocation" });
    // The page has drawn the bar since the last save: the stop keeps that position, and Kiln opened again has it (AC-JOURNEY-03).
    const { fill } = buildSnapshot(engine).journey!;
    expect(engine.record.journey).toBeUndefined();
    expect(await engine.stop("sigint")).toEqual({ text: "Kiln stopped before the audit started.", grey: "kiln run picks it back up." });
    expect(h.reopenFromDisk().record.journey).toEqual({ furthest: fill });
  });

  it("shows under a pause in force though other work was interrupted", async () => {
    const { h, gate, script } = await parallelRun(["None", "None"], { preflight: true, engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [{ actions: atGate(gate.path("1")) }], 2: [{ actions: atGate(gate.path("2")) }] }, { preflightSessions: [preflight("Preflight: ready\n\n2 phases.")] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    engine.record.pause = { requestedAt: new Date().toISOString(), activeSince: new Date().toISOString() };
    const snapshot = buildSnapshot(engine);
    expect(snapshot.work!.map(card => card.state)).toEqual(["interrupted", "interrupted"]);
    expect(snapshot.sessionTerminals![`preflight-${engine.record.preflight!.activities[0]!.activityId}`]).toMatchObject({ kind: "reopens" });
    // Kiln goes on with the interrupted work itself, so its own page has no command.
    expect(snapshot.work![0]!.terminal).toEqual({ kind: "later", line: expect.stringContaining("Kiln goes back to this work once the run goes on.") });
  });

  it("isn't said to wait for Kiln's work on the Folder missing page", async () => {
    harness = await createHarness({ sessions: [landingSession(), { actions: [{ result: "I stopped." }, { exit: 0 }] }] });
    const { engine } = harness;
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    const folder = engine.worktreePath;
    renameSync(folder, `${folder}.away`);
    engine.close();
    const reopened = harness.reopenFromDisk();
    await reopened.decide({ review: true });
    const snapshot = buildSnapshot(reopened);
    expect(snapshot.feature.state).toBe("folder_missing");
    expect(snapshot.sessionTerminals!["1"]).toEqual({ kind: "none", line: "The folder it worked in is gone." });
    expect(snapshot.sessionTerminals!["2b"]).toEqual({ kind: "later", line: "This work needs you once the run goes on. The command shows here then." });
    renameSync(`${folder}.away`, folder);
  });
});
