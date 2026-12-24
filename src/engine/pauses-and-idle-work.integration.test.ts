// Where a chosen pause takes hold, what every surface says of the work a restart or a stopped
// preflight left, and when finished work's page gives its command (Kiln Follow Your Run UI
// AC-PAUSE-02, AC-JOURNEY-04, AC-SESSION-03, AC-CLI-01), over real Git with scripted sessions.

import { renameSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { readWork } from "../control/private-state.js";
import { statusProjection } from "../control/projection.js";
import { terminalText } from "../control/terminal-facts.js";
import { stateRoot } from "../state/state-files.js";
import { terminalColors } from "../terminal-output.js";
import { createHarness, landingSession, waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { drivenRun, gates, parallelSession } from "../test-support/parallel-run.js";
import { formatDecisionLine } from "../underway-output.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";
import { headerLine } from "./run-words.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });
const waitFor = (condition: () => boolean) => poll(condition, 60_000);
/** Kiln's stop ends a session that waits at a gate sooner than its default half minute. */
const STOPPED_AT_A_GATE = { stopWaitMs: 500 };
const parallelRun: typeof drivenRun = async (...given) => { const made = await drivenRun(...given); harness = made.h; return made; };
const plain = terminalColors({ isTTY: false }, {});
const status = (h: Harness, engine: Engine) => statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine);
const preflight = (words: string): ScenarioSession => ({ actions: [{ skill: "enso-method:build-preflight" }, { result: words }, { exit: 0 }] });
const ITEMS = "Preflight: 1 item needs you\n\n1. Sign in to npm.";
const atGate = (path: string): ScenarioSession["actions"] => [{ touch: `${path}.here` }, { waitForFile: path }];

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
  });

  it("holds before a next phase Kiln couldn't start, so that phase's stop never takes the pause's place", async () => {
    const first = landingSession();
    first.actions.splice(1, 0, { bash: "cd docs/prds/customer-returns && f=phase-2b-store-credit.md && { head -n 1 $f; printf '\\n**Repositories:** lending-api\\n'; tail -n +2 $f; } > named && mv named $f" });
    harness = await createHarness({ sessions: [] });
    const h = harness, { engine } = h, gate = gates(h);
    first.actions.unshift(...atGate(gate.path("1"))!);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first] }));
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    expect(engine.pause()).toEqual({ ok: true });
    gate.open("1");
    await engine.settled();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(engine.record.phases["2b"]?.stop).toBeUndefined();
    expect(buildSnapshot(engine)).toMatchObject({ feature: { state: "paused" }, workHeading: { next: "Phase 2b starts when you resume" } });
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
    // Kiln takes phase 1 up again itself, so a second session on its files is never offered; the first preflight is over.
    expect(answers["1"]).toBeUndefined();
    expect(snapshot.work!.find(card => card.key === "1")).toMatchObject({ state: "interrupted", heldBy: "preflight", terminal: { kind: "later" } });
    expect(answers[`preflight-${checked!.activityId}`]).toMatchObject({ kind: "reopens" });
  });

  it("side by side, every surface names the preflight that needs the person, and kiln status gives its command beside a stop of the whole run too", async () => {
    const { h, gate, script } = await parallelRun(["None", "None"], { preflight: true, atMost: 2, engineOptions: STOPPED_AT_A_GATE });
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
    expect(engine.scheduleView()!.starts).toEqual(["2"]);
    expect(snapshot.sessionTerminals![`preflight-${first!.activityId}`]).toMatchObject({ kind: "reopens" });
    // Stopped while it sets up an audit, which has no name yet, Kiln still says what didn't start (AC-JOURNEY-04).
    Object.assign(engine, { activeCheck: "audit-allocation" });
    expect(await engine.stop("sigint")).toEqual({ text: "Kiln stopped before the audit started.", grey: "kiln run picks it back up." });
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
