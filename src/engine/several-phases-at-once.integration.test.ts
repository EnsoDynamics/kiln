// Several phases in progress at once, driven through the engine and its routes with scripted
// sessions over real git (Kiln Parallel Phases AC-MODE-04, AC-START-01, AC-ALONE-01, AC-AUDIT-01,
// AC-SPLIT-01): when each starts, what one's stop leaves of the others, and what a request must name.

import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { landingSession, type Harness, waitFor } from "../test-support/engine-harness.js";
import { drivenRun, homeItem, LAND, markComplete, parallelSession, planOf } from "../test-support/parallel-run.js";
import type { LocalServer } from "../server/local-server.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { readReceipts } from "../control/commands.js";
import { readPrdRecord, writeSessionRecord } from "../state/records.js";
import { auditKey } from "../audit/workflow.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import { buildSnapshot } from "./snapshot.js";
import { runLine } from "../control/run-line.js";
import { whereItStands } from "../underway-output.js";
import { parallelFacts, statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { parallelStatusText } from "../control/client.js";
import { terminalFields } from "../control/terminal-facts.js";
import { runKilnCommand } from "../kiln-command.js";
import { commandContracts, parseCommand } from "../control/help.js";

let harness: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await harness?.cleanup(); harness = undefined; });

const parallelRun: typeof drivenRun = async (...given) => { const made = await drivenRun(...given); harness = made.h; return made; };

const rowStates = (h: Harness) => Object.fromEntries(buildSnapshot(h.engine).phases.map(row => [row.id, row.state]));
/** The last report under an audit prompt's "Prior accepted work". */
const latestReport = (prompt: string) => JSON.parse(prompt.slice(prompt.indexOf("Prior accepted work:") + "Prior accepted work:".length, prompt.indexOf("Current development authority")).trim().split(/\n{3,}/).at(-1)!) as { fixBatches?: { criteria: string[] }[] };

describe("several phases in progress at once", () => {
  it("lists the phases in progress in plan order, though a later one started first (AC-PAGE-01)", async () => {
    const { h, gate, script, doing, done } = await parallelRun(["None", "1", "None"]);
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })], 3: [parallelSession("src/3.txt", { waits: gate.path("3") })] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "3");
    // Phase 1 lands; Phase 2, which waits for it, starts after Phase 3.
    gate.open("1"); await done("1"); await gate.reached("2");
    expect(Date.parse(h.engine.latestSession("2")!.runs[0]!.startedAt)).toBeGreaterThan(Date.parse(h.engine.latestSession("3")!.runs[0]!.startedAt));
    expect(doing()).toEqual(["2", "3"]);
    expect(buildSnapshot(h.engine).inProgress!.map(one => one.key)).toEqual(["2", "3"]);
    gate.open("2"); gate.open("3");
    await h.engine.settled();
  });

  it("starts each phase as soon as what it waits for is done and a place is free, in plan order, and shows each one's own view", async () => {
    // Phases 1 and 2 both change the same file, which Kiln doesn't look at: their documents say None (AC-START-02).
    const touches = "This phase changes `src/shared.txt`.";
    const files = planOf(["None", "None", "None", "1"], { 1: touches, 2: touches });
    const startPlan = readPhasePlan(Object.entries(files).map(([fileName, markdown]) => ({ fileName, markdown })));
    const { h, own, gate, script, doing, done } = await parallelRun(["None", "None", "None", "1"], { files, engineOptions: { startPlan } });
    script(Object.fromEntries(["1", "2", "3", "4"].map(id => [id, [parallelSession(Number(id) <= 2 ? "src/shared.txt" : `src/${id}.txt`, { waits: gate.path(id) })]])));
    const headerOf = () => { const { workHeading, plan, phases, feature } = buildSnapshot(h.engine); return { again: feature.workingAgain, heading: workHeading, tags: plan!.sections[3]!.rows[0]!.tags, waits: plan!.sections.flatMap(section => section.rows).filter(row => row.kind === "phase").map(row => [row.key, row.state, row.waits]), states: phases.map(row => row.state) }; };
    // A finished run that works again is one whose completion a permission to merge early left open again.
    const workingAgain = () => {
      const { record } = h.engine; const before = { completedAt: record.completedAt, authorization: record.developmentAuthorization };
      record.completedAt = new Date().toISOString();
      record.developmentAuthorization = { revision: 1, enabled: true, grants: [] };
      const said = headerOf();
      if (before.completedAt === undefined) delete record.completedAt;
      if (before.authorization) record.developmentAuthorization = before.authorization; else delete record.developmentAuthorization;
      return said;
    };
    // From the press until the worktree is ready, the plan already says what each phase will wait for (Kiln Follow Your Run UI AC-PLAN-03).
    const settingUp: unknown[] = [];
    const planned = () => buildSnapshot(h.engine).plan!.sections.flatMap(section => section.rows).filter(row => row.kind === "phase").map(row => row.waits);
    const off = h.engine.onChange(() => { if (h.engine.record.startedAt !== undefined && !h.engine.isUnderway) settingUp.push(planned()); });
    await h.engine.start({ refinementConfirmed: true });
    off();
    expect(settingUp.length).toBeGreaterThan(0);
    for (const waits of settingUp) expect(waits).toEqual([undefined, undefined, "Starts when a phase in progress finishes", "After phase 1"]);
    await gate.reached("1", "2");
    // Phase 3 waits for nothing, and Phase 4 for Phase 1: with two places taken, neither starts.
    expect(doing()).toEqual(["1", "2"]);
    const snapshot = buildSnapshot(h.engine);
    expect(snapshot.inProgress).toMatchObject(["1", "2"].map((id, index) => ({ phaseId: id, key: id, state: "working", current: { phaseId: id, branch: `wt/customer-returns-phase-${id}` }, workspace: { branch: `wt/customer-returns-phase-${id}` }, ...(index ? {} : { shown: true }) })));
    expect(snapshot.inProgress![1]!.shown).toBeUndefined();
    expect(snapshot.inProgress!.map(one => one.current!.sessionId)).toEqual(["1", "2"].map(id => h.engine.latestSession(id)!.sessionId));
    expect(snapshot).toMatchObject({ feature: { state: "implementing", currentPhaseId: "1" }, current: { phaseId: "1" } });
    expect(rowStates(h)).toEqual({ 1: "implementing", 2: "implementing", 3: "next", 4: "planned" });
    // The header counts the phases being implemented and says what starts next; the plan says what each waits for (AC-PAGE-03, AC-PAGE-04).
    expect(snapshot.parallelHeader).toEqual({ state: { kind: "running", phases: ["1", "2"], inProgress: 2 }, maximum: 2, addition: { kind: "starts_when_one_finishes", phase: "3" } });
    expect(snapshot.phases.map(row => row.waits)).toEqual([undefined, undefined, { reason: "no_place" }, { reason: "after", phases: ["1"] }]);
    expect(snapshot.inProgress!.map(one => one.headerState)).toEqual(["running", "running"]);
    // The home screen's line and the terminal say the same (AC-PAGE-03).
    expect(runLine(h.engine, snapshot).doing).toMatchObject({ text: "Running phases 1 and 2 · up to 2 at once · phase 3 starts when one finishes" });
    expect(whereItStands(h.engine)).toBe("running phases 1 and 2 · up to 2 at once · phase 3 starts when one finishes");
    expect(runLine(h.engine, snapshot).current).toMatchObject({ title: "Phases 1 and 2" });
    // On the home screen, Running now names both phases, each outlined on the track, then the phase the plan marks Next (AC-PAGE-03).
    const home = await homeItem(h);
    expect(home.track!.flatMap(stage => stage.steps).filter(step => step.status === "running_now").map(step => step.key)).toEqual(["phase:1", "phase:2"]);
    expect(home.nextStep).toEqual({ state: "known", lead: "Running now", title: "Phases 1 and 2", skill: "implement-from-requirements", then: { title: "Phase 3: Part 3 (3 of 4)", skill: "implement-from-requirements" } });
    // Status reports the header and what each unstarted phase waits for, and text mode leads with them (AC-CLI-01).
    const facts = parallelFacts(h.engine.record, snapshot, h.engine, "customer-returns");
    expect(facts).toMatchObject({ phases_run: { choice: "in_parallel", at_most: 2 }, header: { state: "running", label: "Running phases 1 and 2", additions: ["up to 2 at once", "phase 3 starts when one finishes"] } });
    expect(facts.phases_waiting).toEqual([
      { phase_id: "3", title: snapshot.phases[2]!.title, next: true, waits: { reason: "no_place" }, line: "Starts when a phase in progress finishes", runs_alone: null },
      { phase_id: "4", title: snapshot.phases[3]!.title, next: false, waits: { reason: "after", phases: ["1"] }, line: "After phase 1", runs_alone: null },
    ]);
    expect(parallelStatusText(facts)).toMatch(/^Run: Running phases 1 and 2 · up to 2 at once · phase 3 starts when one finishes\n {2}Phase 1 · .* · running · --phase 1\n {2}Phase 2 · .* · running · --phase 2\n {2}Phase 3 waits: Starts when a phase in progress finishes\n {2}Phase 4 waits: After phase 1$/);
    // Each phase's session is live in its own lane, so neither row's time is cut at its last output, and the PRD's total counts the overlap once (AC-PAGE-05).
    expect(["1", "2"].map(id => h.engine.sessionRuns([id]).running)).toEqual([true, true]);
    expect(["1", "2"].map(id => snapshot.phases.find(row => row.id === id)!.timing?.advancing)).toEqual(["running", "running"]);

    // Working again after it was finished, the run says the same of what each phase waits for and what starts next (Kiln Follow Your Run UI AC-PLAN-03, AC-PLAN-04, AC-PARALLEL-02).
    expect(workingAgain()).toEqual({ ...headerOf(), again: true });
    expect(workingAgain()).toMatchObject({ heading: { heading: "Two phases in progress", next: "Phase 3 starts when one finishes" }, tags: [{ text: "Waits for you" }], waits: [["1", "running", undefined], ["2", "running", undefined], ["3", "next", "Starts when a phase in progress finishes"], ["4", "planned", "After phase 1"]] });

    // Phase 2 ends first: its place goes to Phase 3, the earliest that can start, while Phase 1 runs on.
    gate.open("2"); await done("2"); await gate.reached("3");
    // Only a phase that waits for a running one is left, so nothing is next, also in a run working again.
    expect(workingAgain()).toEqual({ ...headerOf(), again: true });
    expect(workingAgain().waits.at(-1)).toEqual(["4", "planned", "After phase 1"]);
    expect(doing()).toEqual(["1", "3"]);
    gate.open("1"); await done("1"); await gate.reached("4");
    expect(doing()).toEqual(["3", "4"]);
    gate.open("3"); gate.open("4");
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
    expect(buildSnapshot(h.engine).inProgress).toBeUndefined();
    expect(h.claudeCalls().map(call => call.cwd).slice(0, 4).sort()).toEqual(["1", "2", "3", "4"].map(own));
    // The record on disk is the one in memory: no phase's write was lost to another's.
    expect(Object.entries(readPrdRecord(h.stateDirectory)!.phases).filter(([, facts]) => facts.doneAt).map(([key]) => key).sort()).toEqual(["1", "2", "3", "4", "pr"]);
    for (const id of ["1", "2", "3", "4"]) expect(h.engine.record.phases[id]!.repositories["acme-shop"]!.commitCount).toBe(1);
    // One launch at a time: each was admitted only once the one before it had started its session.
    const launches = readReceipts(h.stateDirectory).filter(receipt => receipt.instruction.phase !== undefined).sort((a, b) => a.sequence - b.sequence);
    const launched = launches.map(receipt => receipt.instruction.phase);
    // Phases 1 and 2 start in the same pass, and either can be ready to launch first.
    expect([launched.slice(0, 2).sort(), ...launched.slice(2)]).toEqual([["1", "2"], "3", "4"]);
    launches.slice(1).forEach((receipt, index) => expect(Date.parse(receipt.accepted_at)).toBeGreaterThanOrEqual(Date.parse(launches[index]!.updated_at)));
  });

  it.each([
    ["attended", "**Attended:** the person signs in", { reason: "attended" }],
    ["early-merge", "**Early merge:** develop, for AC-RET-01", { reason: "early_merge", branch: "develop" }],
    ["merge-in", "## Phase-specific notes\n\n- **First step: merge Phase 1.** Merge the prepared work.", { reason: "merge_in", phases: ["1"] }],
  ] as const)("runs the %s phase with nothing beside it, at its stop too", async (_kind, instruction, runsAlone) => {
    const { h, prd, gate, script, doing, done } = await parallelRun(["None", "None", "None"], { files: planOf(["None", "None", "None"], { 2: instruction }) });
    script({
      1: [parallelSession("src/1.txt", { waits: gate.path("1") })],
      2: [{ actions: [{ touch: `${gate.path("2")}.here` }, { waitForFile: gate.path("2") }, { result: "The person has to sign in." }, { exit: 0 }] }, landingSession("src/2.txt")],
      3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    // A place is free and Phase 3 waits for nothing, but Phase 2 comes before it.
    expect(doing()).toEqual(["1"]);
    // Phase 2's row has the Runs alone tag and waits for Phase 1; Phase 3's follows Phase 2 (AC-PAGE-04), and the line names Phase 2 (AC-PAGE-03).
    const before = buildSnapshot(h.engine);
    expect(before.phases.slice(1, 3).map(row => [row.id, row.runsAlone, row.waits])).toEqual([
      ["2", runsAlone, { reason: "waits_to_run_alone", phases: ["1"] }],
      ["3", undefined, { reason: "behind_runs_alone", phase: "2" }],
    ]);
    expect(before.parallelHeader?.addition).toEqual({ kind: "runs_alone", phase: "2" });
    gate.open("1"); await gate.reached("2");
    expect(doing()).toEqual(["2"]);
    // Running, Phase 2 keeps its tag and waits for nothing; the line still names it, as the phase that holds a place.
    const alone = buildSnapshot(h.engine);
    expect(alone.phases.slice(1, 3).map(row => [row.id, row.runsAlone, row.waits])).toEqual([
      ["2", runsAlone, undefined],
      ["3", undefined, { reason: "behind_runs_alone", phase: "2" }],
    ]);
    expect(alone.parallelHeader?.addition).toEqual({ kind: "runs_alone", phase: "2" });
    expect(whereItStands(h.engine)).toMatch(/ · up to 2 at once · phase 2 runs alone$/);
    gate.open("2");
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("2");
    expect(doing()).toEqual(["2"]);
    expect(buildSnapshot(h.engine).phases.find(row => row.id === "3")!.waits).toEqual({ reason: "behind_runs_alone", phase: "2" });
    expect(h.claudeCalls()).toHaveLength(2);
    expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
    await done("2"); await gate.reached("3");
    expect(h.claudeCalls().map(call => call.cwd).slice(1, 3)).toEqual([prd, prd]);
    expect(h.engine.record.phases["2"]!.worksIn).toBe("prd_worktree");
    expect(Date.parse(h.engine.latestSession("3")!.runs[0]!.startedAt)).toBeGreaterThanOrEqual(Date.parse(h.engine.record.phases["2"]!.doneAt!));
    gate.open("3");
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
  });

  it("applies a change of choice to the phases that haven't started, and lets the started ones finish as they were", async () => {
    const { h, prd, own, gate, script, doing, done } = await parallelRun(["None", "None", "None", "None", "None"], { atMost: 3 });
    script(Object.fromEntries(["1", "2", "3"].map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]]).concat([
      ["4", [{ actions: [{ touch: `${gate.path("4")}.here` }, { waitForFile: gate.path("4") }, ...landingSession("src/4.txt").actions] }]],
      ["5", [parallelSession("src/5.txt", { waits: gate.path("5") })]],
    ])));
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2", "3");
    // Both phases wait only for a place; the earliest alone is marked Next (AC-PAGE-04).
    expect(buildSnapshot(h.engine).phases.slice(3).map(row => [row.id, row.state, row.waits])).toEqual([["4", "next", { reason: "no_place" }], ["5", "planned", { reason: "no_place" }]]);
    expect(await h.engine.changeSettings({ phasesRun: { atMost: 2 } })).toMatchObject({ ok: true });
    gate.open("1"); await done("1");
    expect(doing()).toEqual(["2", "3"]);
    const reduced = buildSnapshot(h.engine);
    expect(reduced.parallelHeader?.maximum).toBe(2);
    expect(reduced.phases.find(row => row.id === "4")!.waits).toEqual({ reason: "no_place" });
    // In the seconds before a session is open the run's pause would let its phase finish, so it isn't offered (Kiln Follow Your Run UI AC-PAUSE-01).
    const opening = vi.spyOn(h.engine, "sessionOpening", "get").mockReturnValue(true);
    expect(h.engine.runPauseControl(false)).toEqual({ available: false, reason: "The sessions of phases 2 and 3 are still opening. Press Pause now again in a few seconds." });
    opening.mockRestore();
    expect(await h.engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    // The next one waits for both, and its row names them (Kiln Follow Your Run UI AC-SESSION-02).
    expect(buildSnapshot(h.engine).phases.find(row => row.id === "4")!.waits).toEqual({ reason: "after", phases: ["2", "3"] });
    gate.open("2"); await done("2");
    await waitFor(() => doing().length === 1);
    expect(doing()).toEqual(["3"]);
    gate.open("3"); await gate.reached("4");
    // One started under One at a time runs alone in the PRD's worktree, whatever is chosen next.
    expect(await h.engine.changeSettings({ phasesRun: { choice: "in_parallel", atMost: 2 } })).toMatchObject({ ok: true });
    expect(doing()).toEqual(["4"]);
    // Phase 4's row says it runs alone because it started one at a time, and Phase 5's that it follows Phase 4 (AC-PAGE-04).
    expect(buildSnapshot(h.engine).phases.slice(3).map(row => [row.id, row.runsAlone, row.waits])).toEqual([
      ["4", { reason: "one_at_a_time" }, undefined],
      ["5", undefined, { reason: "behind_runs_alone", phase: "4" }],
    ]);
    gate.open("4"); await gate.reached("5"); gate.open("5");
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
    const cwd = h.claudeCalls().map(call => call.cwd);
    expect(cwd.slice(0, 3).sort()).toEqual(["1", "2", "3"].map(own));
    expect(cwd.slice(3)).toEqual([prd, own("5"), prd]);
    // Nothing started beside Phase 4 at any time, though a place was free for Phase 5.
    expect(Date.parse(h.engine.latestSession("5")!.runs[0]!.startedAt)).toBeGreaterThanOrEqual(Date.parse(h.engine.record.phases["4"]!.doneAt!));
  });

  it("starts the parts a running phase leaves beside the others once the split is in the feature branch", async () => {
    const { h, own, gate, script, doing, done } = await parallelRun(["None", "None", "1"]);
    const parts = [{ id: "1a", slug: "first", title: "First", closed: true }, { id: "1b", slug: "second", title: "Second" }];
    script({
      1: [parallelSession("src/1a.txt", { waits: gate.path("1"), split: parts, hold: gate.path("landed") })],
      "1b": [parallelSession("src/1b.txt", { waits: gate.path("1b") })],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
      3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    gate.open("1"); await gate.reached("landed");
    expect(doing()).toEqual(["1", "2"]);
    // Phase 1 goes on as its first part: the second starts beside it, as soon as there is a place.
    gate.open("2"); await done("2"); await gate.reached("1b");
    expect(doing()).toEqual(["1", "1b"]);
    // Phase 3's row names the parts it waits for, and which phase they are part of (AC-PAGE-04).
    expect(buildSnapshot(h.engine).phases.find(row => row.id === "3")!.waits).toEqual({ reason: "after", phases: ["1a", "1b"], part: { phase: "1a", of: "1" } });
    // Status names phase 1 by the part it is on, and a command naming that part acts on phase 1, never on the run (AC-CLI-01).
    expect(buildSnapshot(h.engine).inProgress!.map(one => [one.key, one.phaseId])).toEqual([["1", "1a"], ["1b", "1b"]]);
    expect(h.engine.controlView("1a").token).toBe(h.engine.controlView("1").token);
    expect(h.engine.controlView("1a").token).not.toBe(h.engine.controlView().token);
    expect(h.engine.forPhase("1a", () => h.engine.current?.phaseKey)).toBe("1");
    let out = "";
    expect(await runKilnCommand(["logs", h.engine.record.prdDirectory!, "--phase", "1a", "--json"], { cwd: h.repository, env: h.env, stdout: { write: (text: string) => out += text }, stderr: { write: (text: string) => out += text } }), out).toBe(0);
    expect(out).toContain(h.engine.latestSession("1")!.sessionId);
    // Phase 3 names Phase 1, which now stands for both its parts.
    gate.open("landed"); await done("1");
    expect(rowStates(h)).toMatchObject({ "1a": "done", "1b": "implementing", 2: "done", 3: "planned" });
    expect(doing()).toEqual(["1b"]);
    gate.open("1b"); await done("1b"); await gate.reached("3"); gate.open("3");
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
    expect(h.claudeCalls().some(call => call.cwd === own("1b"))).toBe(true);
  });

  it("counts a phase skipped under a waived plan problem, and a cancelled one, as done, and starts a waiting phase at once when the maximum goes up", async () => {
    const document = (id: string, waits: string) => `# Phase ${id}: Part ${id}\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${waits}\n`;
    const files = {
      ...planOf(["None"]),
      "phase-2-part.md": "# Phase 2: Part 2 — split into 2a and 2b\n\n## Split into\n\n| Phase | Document | Covers |\n|---|---|---|\n| [2a](phase-2a-part.md) | Part 2a | AC-RET-02 |\n| [2b](phase-2b-part.md) | Part 2b | AC-RET-03 |\n\n## Phase dependencies\n1\n",
      "phase-2a-part.md": document("2a", "1"), "phase-2b-part.md": document("2b", "1"), "phase-3-part.md": document("3", "1"),
      "phase-4-part.md": document("4", "2b, 3"), "phase-5-part.md": document("5", "1"),
    };
    const { h, gate, script, doing } = await parallelRun([], { files });
    const { engine } = h;
    const first = parallelSession("src/1.txt");
    // Phase 1's work takes Phase 2b's document away and cancels Phase 3.
    first.actions.splice(1, 0, { bash: "cd docs/prds/customer-returns && rm phase-2b-part.md && printf '%s\\n' '# Phase 3: Part 3' '**Cancelled:** 2026-12-01 — dropped' '' '## Acceptance criteria covered' AC-RET-01 '' '## Phase dependencies' 1 > phase-3-part.md" });
    script({ 1: [first], ...Object.fromEntries(["2a", "4", "5"].map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]])) });
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    expect(h.claudeCalls()).toHaveLength(1);
    await markComplete(engine);
    await gate.reached("2a", "4");
    // Phase 4 waits for 2b and 3, which will never be built.
    expect(doing()).toEqual(["2a", "4"]);
    expect(engine.record.phases["2b"]).toMatchObject({ skippedByWaiver: expect.any(String) as string, sessionIds: [] });
    // A phase can reach its gate while the instruction that launched it is still settling, and Kiln takes one instruction at a time.
    await waitFor(() => !engine.commands.busy);
    engine.commands.submit({ command_id: "three", execution_id: engine.record.executionId!, status_token: engine.controlView().token, action: "settings", inputs: { phases_run: "in_parallel", at_most: 3 } }, "caller");
    await gate.reached("5");
    expect(doing()).toEqual(["2a", "4", "5"]);
    for (const id of ["2a", "4", "5"]) gate.open(id);
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });

  it("estimates the phases that haven't started from the plan as Kiln runs it, a phase the waived order adds included (AC-EST-02)", async () => {
    const document = (id: string, waits: string) => `# Phase ${id}: Part ${id}\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${waits}\n`;
    const files = {
      ...planOf(["None"]),
      "phase-2-part.md": "# Phase 2: Part 2 — split into 2a and 2b\n\n## Split into\n\n| Phase | Document | Covers |\n|---|---|---|\n| [2a](phase-2a-part.md) | Part 2a | AC-RET-02 |\n| [2b](phase-2b-part.md) | Part 2b | AC-RET-03 |\n\n## Phase dependencies\n1\n",
      "phase-2a-part.md": document("2a", "1"), "phase-2b-part.md": document("2b", "1"), "phase-3-part.md": document("3", "1"),
    };
    const { h, gate, script } = await parallelRun([], { files });
    const { engine } = h;
    const first = parallelSession("src/1.txt");
    // Phase 1's work takes Phase 2b's document away, a plan problem Mark complete waives, and adds Phase 4 after Phase 3.
    first.actions.splice(1, 0, { bash: "cd docs/prds/customer-returns && rm phase-2b-part.md && printf '%s\\n' '# Phase 4: Part 4' '' '## Acceptance criteria covered' AC-RET-01 '' '## Phase dependencies' 3 > phase-4-part.md" });
    script({ 1: [first], ...Object.fromEntries(["2a", "3"].map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]])) });
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    await markComplete(engine);
    await gate.reached("2a", "3");
    // The saved plan has no Phase 4; Kiln, running the waived order, starts it after Phase 3, and the estimate says so.
    expect(engine.record.plan!.some(phase => phase.id === "4")).toBe(false);
    expect(buildSnapshot(engine).estimates?.[2].groups).toEqual([["4"]]);
  });

  it("leaves one phase's stop to that phase: the other runs on, keeps its token, and a request must say which it is for", async () => {
    const { h, gate, script, doing } = await parallelRun(["None", "None"]);
    script({
      1: [parallelSession("src/1.txt", { land: false, waits: gate.path("1") }), { actions: [{ touch: `${gate.path("again")}.here` }, { waitForFile: gate.path("again") }, LAND, { result: "Landed." }, { exit: 0 }] }],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
    });
    const { engine } = h;
    const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    server = hosted.server; release = hosted.release;
    const address = server.address;
    const headers = { "X-Kiln-Token": engine.record.token, "Content-Type": "application/json", Origin: new URL(address).origin };
    const post = async (path: string, body: unknown, more: Record<string, string> = {}) => {
      const response = await fetch(new URL(path, address), { method: "POST", headers: { ...headers, ...more }, body: JSON.stringify(body) });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    const before = engine.controlView("2").token;
    gate.open("1");
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.forPhase("1", () => engine.checking));
    await waitFor(() => buildSnapshot(engine).inProgress?.[0]?.state === "needs_you");
    const snapshot = buildSnapshot(engine);
    expect(doing()).toEqual(["1", "2"]);
    expect(snapshot.inProgress).toMatchObject([
      { key: "1", state: "needs_you", shown: true, needsYou: { phaseId: "1", workspace: { branch: "wt/customer-returns-phase-1" } } },
      { key: "2", state: "working", current: { phaseId: "2" } },
    ]);
    expect(snapshot.inProgress![0]!.current).toBeUndefined();
    expect(snapshot.inProgress![1]!.needsYou).toBeUndefined();
    expect(rowStates(h)).toEqual({ 1: "needs_you", 2: "implementing" });
    const report = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine).phases_in_progress as Record<string, unknown>[];
    // Status reports each phase in progress as today's report for one phase (AC-CLI-01): the stopped one with its activity, checks, recovery and offers; the running one with its activity and live control.
    const sessionOf = (id: string) => engine.latestSession(id)!;
    expect(report[0]).toMatchObject({
      phase_id: "1", activity: { agent: "claude_code", model: snapshot.inProgress![0]!.needsYou!.model, effort: snapshot.inProgress![0]!.needsYou!.effort, session_id: sessionOf("1").sessionId, started_at: sessionOf("1").runs[0]!.startedAt, last_activity: { observed_at: engine.record.phases["1"]!.stop!.at, description: "Activity needs you." } },
      pause_status: null, unsent_replies: [], live_control: null,
      stop: { reason: "done_check", checked_at: expect.any(String) as string, check_run: { origin: "stop", finished: true }, human_requests: [], locate: [],
        resume_command: expect.stringContaining(`--resume ${sessionOf("1").sessionId}`) as string, fresh_session_instructions: expect.stringContaining("phase-1-part.md") as string, recovery: { completion: expect.any(String) as string },
        mark_complete: { offered: false, reason: expect.any(String) as string } },
    });
    expect((report[0]!.stop as { checks: { name: string; passed: boolean }[] }).checks.map(check => [check.name, check.passed])).toEqual(engine.record.phases["1"]!.stop!.checks.map(check => [check.name, check.passed]));
    expect((report[0]!.stop as { checked_at: string }).checked_at).toBe(engine.record.phases["1"]!.stop!.checkedAt);
    // Phase 2's latest activity is its own, never phase 1's stop.
    expect((report[1]!.activity as { last_activity: { observed_at: string } }).last_activity.observed_at).not.toBe(engine.record.phases["1"]!.stop!.at);
    // Checked again, phase 1's Mark complete is offered: the report and `kiln waive-and-advance --phase 1` each name the phase and carry its own token (AC-CLI-01).
    const checked = await engine.forPhase("1", () => engine.checkAgain(recoveryRequest(engine, "verify")));
    expect(checked.ok).toBe(true);
    await waitFor(() => !engine.forPhase("1", () => engine.checking) && engine.record.phases["1"]!.stop!.run?.origin !== "stop");
    const named = (argv: string[]) => argv.slice(argv.indexOf("--phase"), argv.indexOf("--phase") + 4);
    const reported = (statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine).phases_in_progress as { stop: { mark_complete: { offered: boolean; next_argv: string[] } } }[])[0]!.stop.mark_complete;
    expect(reported.offered).toBe(true);
    expect(named(reported.next_argv)).toEqual(["--phase", "1", "--only-if-status-matches", engine.controlView("1").token]);
    // `kiln waive-and-advance --phase 1` without --confirm checks again; repeated, its receipt carries the offer, naming the phase.
    let out = "";
    const seen = engine.controlView("1").token;
    const preview = () => { out = ""; return runKilnCommand(["waive-and-advance", engine.record.prdDirectory!, "--phase", "1", "--only-if-status-matches", seen, "--command-id", "preview-1", "--json"], { cwd: h.repository, env: h.env, stdout: { write: (text: string) => out += text }, stderr: { write: (text: string) => out += text } }); };
    expect(await preview(), out).toBe(0);
    await waitFor(() => engine.commands.all().some(one => one.command_id === "preview-1" && one.state === "completed"));
    await preview();
    expect(named((JSON.parse(out) as { mark_complete: { next_argv: string[] } }).mark_complete.next_argv)).toEqual(["--phase", "1", "--only-if-status-matches", engine.controlView("1").token]);
    expect(report[1]).toMatchObject({ phase_id: "2", stop: null, activity: { agent: "claude_code", session_id: sessionOf("2").sessionId, started_at: sessionOf("2").runs[0]!.startedAt, last_activity: { observed_at: expect.any(String) as string } }, live_control: { state: "current" } });
    // Phase 2's token stands through Phase 1's stop; Phase 1's has moved and is not Phase 2's.
    expect(engine.controlView("2").token).toBe(before);
    expect(engine.controlView("1").token).not.toBe(before);
    // Kiln is still working, so an exit now would interrupt Phase 2 and says so.
    expect(engine.exitView()).toMatchObject({ working: true, modes: ["after_current_step", "now"] });

    const unnamed = await post("/api/resume", {});
    expect(unnamed).toMatchObject({ status: 409, body: { code: "phase_required", phases: ["1"] } });
    expect(unnamed.body.reason).toBe("More than one phase is in progress. Name the phase this is for: 1.");
    // Phase 2's own token doesn't admit an action on Phase 1.
    const crossed = await post("/api/check-again", engine.forPhase("1", () => recoveryRequest(engine, "verify")), { "X-Kiln-Phase": "1", "X-Kiln-Status": before, "X-Kiln-Command-Id": "crossed" });
    expect(crossed).toMatchObject({ status: 409, body: { code: "stale_status_token" } });
    expect(engine.record.phases["1"]!.sessionIds).toHaveLength(1);
    // A helper command that names no phase is told each one's folder; one that names another phase's work is refused.
    const helper = await fetch(new URL("/api/delivery", address), { headers });
    expect(helper.status).toBe(409);
    expect(await helper.json()).toMatchObject({ code: "phase_required", reason: expect.stringMatching(/^More than one phase is in progress: Phase 1 in .*customer-returns-phase-1, Phase 2 in .*customer-returns-phase-2\. Run this in the folder of the phase it is for\.$/) as string });

    expect(await post("/api/repositories", { name: "acme/acme-mobile" })).toMatchObject({ status: 409, body: { code: "phase_required" } });

    expect(await post("/api/resume", engine.forPhase("1", () => recoveryRequest(engine)), { "X-Kiln-Phase": "1" })).toMatchObject({ status: 200, body: { ok: true } });
    await gate.reached("again");
    expect(engine.record.phases["2"]!.sessionIds).toHaveLength(1);
    expect(buildSnapshot(engine).inProgress).toMatchObject([{ key: "1", state: "working" }, { key: "2", state: "working" }]);
    // Phase 2 lands first, and Phase 1's one commit is counted without it.
    gate.open("2"); await waitFor(() => engine.record.phases["2"]?.doneAt !== undefined);
    gate.open("again");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
    expect(["1", "2"].map(id => engine.record.phases[id]!.repositories["acme-shop"]!.commitCount)).toEqual([1, 1]);
  });

  it("keeps one billing hold for the run: a command for another phase is refused with nothing spent, and each phase goes on once billing is settled", async () => {
    const { h, gate, script, doing } = await parallelRun(["None", "None"]);
    const { engine } = h;
    h.env.KILN_STANDIN_API_ORG = "test-api-organization";
    const again = (id: string) => ({ actions: [LAND, { result: `Phase ${id} landed.` }, { exit: 0 }] });
    script({ 1: [parallelSession("src/1.txt", { land: false, waits: gate.path("1") }), again("1")], 2: [parallelSession("src/2.txt", { land: false, waits: gate.path("2") }), again("2")] });
    const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    server = hosted.server; release = hosted.release;
    const origin = new URL(server.address).origin;
    /** `kiln resume` as a script sends it, for one phase or for none. */
    const command = async (id: string, phase?: string) => {
      const response = await fetch(`${origin}/api/control/v1/commands`, { method: "POST", headers: { "X-Kiln-Token": engine.record.token, "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView(phase).token, action: "resume", inputs: {}, ...(phase ? { phase } : {}) }) });
      return { status: response.status, body: await response.json() as unknown };
    };
    const settledReceipt = (id: string) => readReceipts(h.stateDirectory).some(receipt => receipt.command_id === id && receipt.stage === "settled");
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    gate.open("1"); gate.open("2");
    await engine.settled();
    const stops = ["1", "2"].map(id => structuredClone(engine.record.phases[id]!.stop!.checks));

    h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    const unnamed = await command("unnamed");
    expect(unnamed.status).toBe(409);
    expect(JSON.stringify(unnamed.body)).toContain("phase_required");
    // The refusal lists each phase it can act on now with that phase's own token (Kiln Parallel Phases AC-CLI-01).
    const refusal = (unnamed.body as { errors: { code: string; phases?: { phase: string; status_token: string }[] }[] }).errors.find(error => error.code === "phase_required")!;
    expect(refusal.phases!.map(one => one.phase)).toEqual(engine.phasesTakingAction("resume").map(key => engine.judgedId(key)));
    for (const one of refusal.phases!) expect(one.status_token).toBe(engine.controlView(one.phase).token);
    // Status reports the choice, the header's state, each phase in progress with its own controls and token, and the whole run's stops.
    const readStatus = async () => await (await fetch(`${origin}/api/control/v1/status?detail=full&format=json`, { headers: { "X-Kiln-Token": engine.record.token } })).json() as Record<string, unknown> & { phases_in_progress: { phase_id: string; status_token: string; controls: { name: string; invocation: string[] }[] }[] };
    const status = await readStatus();
    expect(status).toMatchObject({ phases_run: { choice: "in_parallel", at_most: 2 }, header: { state: "needs_you", phases: ["1", "2"], subject: "Phases 1 and 2" }, run_stops: [] });
    expect(status.phases_in_progress.map(one => one.phase_id)).toEqual(["1", "2"]);
    for (const one of status.phases_in_progress) {
      expect(one.status_token).toBe(engine.controlView(one.phase_id).token);
      expect(one.controls.find(control => control.name === "resume")!.invocation).toEqual(["kiln", "resume", expect.any(String) as string, "--phase", one.phase_id]);
      expect(one.controls.find(control => control.name === "request-pause")!.invocation).toEqual(["kiln", "request-pause", expect.any(String) as string]);
      // Every control's invocation, with its token and command ID, is one the command line accepts: --phase only where the command takes it.
      for (const control of one.controls.filter(control => control.invocation)) {
        const args = [...control.invocation.slice(1), ...(commandContracts.find(contract => contract.path.join(" ") === control.name)!.side_effect === "change" ? ["--only-if-status-matches", "token", "--command-id", "id"] : [])];
        let refused = "";
        try { parseCommand(args); } catch (error) { refused = (error as Error).message; }
        expect(refused, control.name).not.toMatch(/Unknown or duplicate flag/);
      }
    }
    // Each phase's controls are reported with their availability and reason, as today's report gives one phase's (AC-CLI-01).
    type Reported = { name: string; available: boolean; reason: string | null };
    for (const one of status.phases_in_progress as unknown as { phase_id: string; controls: Reported[] }[]) {
      // The status projection adds `handoff`, which isn't one of the run's controls.
      expect(one.controls.filter(control => control.name !== "handoff").map(({ name, available, reason }) => ({ name, available, reason })))
        .toEqual(engine.controlView(one.phase_id).controls.filter(control => control.name !== "message-review").map(({ name, available, reason }) => ({ name, available, reason: reason ?? null })));
      // Both phases are stopped at Needs you: Resume is there for each, and there is no live session to take over.
      expect(one.controls.find(control => control.name === "resume")).toMatchObject({ available: true, reason: null });
      expect(one.controls.find(control => control.name === "take-over")).toMatchObject({ available: false, reason: expect.any(String) as string });
    }
    // Every other command that acts on one phase, given none, is refused, lists the phases it can act on now, and changes nothing (AC-CLI-01).
    const calls = h.claudeCalls().length;
    const oneEach: [string, Record<string, unknown>][] = [
      // A message or a takeover with no live target, as `kiln message` and `kiln take-over` send one, names no phase either.
      ["message", { text: "Carry on." }], ["reply", { message: "Carry on." }], ["take-over", {}], ["carry-on", {}],
      ["start-again", {}], ["locate-repository", { repository: "acme/other", folder: h.sandbox.root }], ["check-again", {}], ["verify-and-advance", {}],
    ];
    for (const [action, inputs] of oneEach) {
      const response = await fetch(`${origin}/api/control/v1/commands`, { method: "POST", headers: { "X-Kiln-Token": engine.record.token, "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ command_id: `unnamed-${action}`, execution_id: engine.record.executionId, status_token: engine.controlView().token, action, inputs }) });
      expect(response.status, action).toBe(409);
      const body = await response.json() as { errors: { code: string; phases?: { phase: string }[] }[] };
      const listed = body.errors.find(error => error.code === "phase_required");
      expect(listed, action).toBeDefined();
      const able = status.phases_in_progress.filter(one => (one.controls as unknown as Reported[]).find(control => control.name === action)?.available).map(one => one.phase_id);
      expect(listed!.phases!.map(one => one.phase), action).toEqual(able);
      expect(settledReceipt(`unnamed-${action}`), action).toBe(false);
    }
    expect(h.claudeCalls()).toHaveLength(calls);
    expect(["1", "2"].map(id => engine.record.phases[id]!.stop!.checks)).toEqual(stops);
    expect(engine.phasesInProgress()).toEqual(["1", "2"]);
    const standing = engine.controlView("2").token;
    // The same through the kiln command: given no phase it changes nothing and lists the phases it can act on; --phase names one (AC-CLI-01).
    let out = "";
    const cli = (args: string[]) => { out = ""; return runKilnCommand(args, { cwd: h.repository, env: h.env, stdout: { write: (text: string) => out += text }, stderr: { write: (text: string) => out += text } }); };
    const prd = engine.record.prdDirectory!;
    expect(await cli(["resume", prd, "--only-if-status-matches", engine.controlView().token, "--command-id", "cli-unnamed", "--json"])).not.toBe(0);
    expect(JSON.parse(out).errors.find((error: { code: string }) => error.code === "phase_required").phases.map((one: { phase: string }) => one.phase)).toEqual(["1", "2"]);
    // Given no phase and no --confirm, waive-and-advance lists the phases its recheck can act on, though Mark complete isn't offered yet on either (AC-CLI-01).
    expect(engine.phasesTakingAction("waive-and-advance")).toEqual([]);
    expect(await cli(["waive-and-advance", prd, "--only-if-status-matches", engine.controlView().token, "--command-id", "cli-unnamed-waive", "--json"])).not.toBe(0);
    const waive = JSON.parse(out).errors.find((error: { code: string }) => error.code === "phase_required");
    expect(waive.phases.map((one: { phase: string }) => one.phase)).toEqual(["1", "2"]);
    expect(waive.message).toMatch(/: 1, 2\.$/);
    expect(await cli(["logs", prd, "--phase", "2", "--json"]), out).toBe(0);
    expect(out).toContain(engine.latestSession("2")!.sessionId);
    expect(out).not.toContain(engine.latestSession("1")!.sessionId);
    expect(await cli(["resume", prd, "--phase", "1", "--only-if-status-matches", engine.controlView("1").token, "--command-id", "first", "--json"]), out).toBe(0);
    // An instruction for Phase 1 under way leaves Phase 2's token standing.
    expect(settledReceipt("first")).toBe(false);
    expect(engine.controlView("2").token).toBe(standing);
    await waitFor(() => settledReceipt("first"));
    const hold = structuredClone(engine.record.billing!.hold!);
    expect(hold).toMatchObject({ phaseKey: "1" });
    // The billing hold is the whole run's stop: status leads with it and lists it under run_stops.
    const held = await readStatus();
    expect(held).toMatchObject({ header: { state: "needs_you", subject: "Billing needs a decision" }, run_stops: [{ reason: "billing", title: "Billing needs a decision", stopped_at: expect.any(String) as string }] });
    expect(held.run_stops).toHaveLength(1);
    // It says what a terminal can do about it, as its card does (Kiln Follow Your Run UI AC-CLI-01).
    expect(held.run_stops).toMatchObject([terminalFields(buildSnapshot(engine).runStops![0]!.terminal)]);
    // The header names the stop and when it stopped, and adds that nothing new starts; the terminal and the home screen's Needs you line say the same (AC-PAGE-03).
    const runStoppedAt = (held.run_stops as { stopped_at: string }[])[0]!.stopped_at;
    expect(held.header).toEqual({ state: "needs_you", label: "Needs you", phases: [], subject: "Billing needs a decision", stopped_at: runStoppedAt, additions: ["up to 2 at once", "nothing new starts until it is resolved"] });
    expect(whereItStands(engine)).toMatch(/^needs you · Billing needs a decision · stopped \d{1,2}:\d{2} [AP]M · up to 2 at once · nothing new starts until it is resolved$/);
    expect((await homeItem(h)).nextStep).toEqual({ state: "known", lead: "Needs you", title: "Billing needs a decision · up to 2 at once · nothing new starts until it is resolved." });
    expect(await command("second", "2")).toMatchObject({ status: 202 });
    await waitFor(() => settledReceipt("second"));
    await engine.settled();
    expect(engine.record.billing!.hold).toEqual(hold);
    expect(h.claudeCalls()).toHaveLength(2);
    expect(doing()).toEqual(["1", "2"]);
    expect(["1", "2"].map(id => engine.record.phases[id]!.stop!.checks)).toEqual(stops);

    await engine.refreshBilling();
    await waitFor(() => !engine.readers.claude_code.state.pending);
    const next = engine.billing.view.next!;
    await engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: next.readingId, kind: next.spending?.charges[0]?.required ?? "paid", approved: true });
    expect(h.claudeCalls()).toHaveLength(2);
    expect(await command("first-again", "1")).toMatchObject({ status: 202 });
    await waitFor(() => engine.record.phases["1"]!.doneAt !== undefined);
    expect(engine.record.billing!.hold).toBeUndefined();
    expect(await command("second-again", "2")).toMatchObject({ status: 202 });
    await waitFor(() => engine.record.phases["2"]!.doneAt !== undefined);
    await engine.settled();
    expect(["1", "2"].map(id => engine.latestSession(id)!.runs.length)).toEqual([2, 2]);
    expect(engine.record.completedAt).toBeDefined();
  });

  it("counts each phase's own commits when the phase that landed first is checked last, and removes a worktree a Git lock kept back while the other phase still runs", async () => {
    const { h, own, gate, script, done } = await parallelRun(["None", "None"], { engineOptions: { lockRetryMs: 250 } });
    script({
      1: [parallelSession("src/1.txt", { hold: gate.path("1") })],
      2: [parallelSession("src/2.txt", { waits: gate.path("2"), hold: gate.path("landed") })],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    gate.open("2"); await gate.reached("landed");
    // Another Git process holds phase 2's branch as Kiln comes to remove it.
    const lock = join(h.repository, ".git/refs/heads/wt/customer-returns-phase-2.lock");
    writeFileSync(lock, "");
    const second = () => h.engine.record.phases["2"]!;
    gate.open("landed"); await done("2");
    await waitFor(() => !existsSync(own("2")));
    await new Promise(resolve => setTimeout(resolve, 600));
    expect(second().parallel).not.toHaveProperty("removedAt");
    rmSync(lock);
    // Nothing else happens in the run, and the removal is tried again.
    await waitFor(() => second().parallel!.removedAt !== undefined);
    expect(h.engine.record.phases["1"]!.doneAt).toBeUndefined();
    // Phase 1, still at Merge back, names phase 2's work, merged back while it ran, as work it brings in (AC-PAGE-02).
    const alone = buildSnapshot(h.engine).current!;
    expect(alone.phaseId).toBe("1");
    expect(alone.steps.find(step => step.state === "current")?.name, JSON.stringify(alone.steps)).toBe("Merge back");
    expect(alone.bringingIn).toEqual(["2"]);
    gate.open("1");
    await h.engine.settled();
    expect(["1", "2"].map(id => h.engine.record.phases[id]!.repositories["acme-shop"]!.commitCount)).toEqual([1, 1]);
  });

  it("takes both phases up again after Kiln stops with two running", async () => {
    const { h, gate, script, doing } = await parallelRun(["None", "None"]);
    const again = (id: string) => ({ actions: [{ write: { path: `src/${id}.txt`, content: "work\n" } }, { close: true }, { commit: `feat: ${id}` }, LAND, { result: "Landed." }, { exit: 0 }] });
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") }), again("1")], 2: [parallelSession("src/2.txt", { waits: gate.path("2") }), again("2")] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    expect(await engine.prepare()).toEqual({ ok: true });
    // Before the restart's judgement, the terminal's first line already says what the header will: both phases interrupted (AC-PAGE-03).
    expect(whereItStands(engine)).toBe("interrupted · Phases 1 and 2 · up to 2 at once");
    await engine.decide({ resume: true });
    expect(doing(engine)).toEqual(["1", "2"]);
    // The home screen's line says the same, among the paused lines, as the restart review is saved (AC-PAGE-03).
    expect(runLine(engine, buildSnapshot(engine))).toMatchObject({ working: false, paused: true, header: { label: "Interrupted", subject: "Phases 1 and 2" } });
    expect(await homeItem(h, engine)).toMatchObject({ state: { kind: "paused", words: "Interrupted · Phases 1 and 2 · up to 2 at once" } });
    // Not yet taken up, each card shows its steps as they stood, the last of them Merge back (AC-PAGE-01, AC-MERGE-01).
    const cards = buildSnapshot(engine).inProgress!;
    expect(cards.map(one => one.state)).toEqual(["interrupted", "interrupted"]);
    for (const card of cards) expect(card.steps?.map(step => step.name).at(-1)).toBe("Merge back");
    // A phase the schedule has put in a workspace of its own reads Merge back before the workspace is made (AC-MERGE-01).
    engine.record.phases["9"] = { sessionIds: [], repositories: {}, finishedByPerson: false, worksIn: "own_workspace" };
    expect([engine.placeOf("9").own, engine.mergesBack("9"), engine.mergesBack("8")]).toEqual([false, true, false]);
    delete engine.record.phases["9"];
    await engine.continue();
    expect(engine.record.completedAt).toBeDefined();
    // Each phase's own conversation was taken up again, never a second one.
    expect(["1", "2"].map(id => engine.record.phases[id]!.sessionIds.length)).toEqual([1, 1]);
  });

  // Catches the PRD total adding up overlapping sessions, or a row's time taking in another phase's (AC-PAGE-05).
  it("counts the time two phases ran at once once in the PRD total, and each phase's own time on its row", async () => {
    const { h, script } = await parallelRun(["None", "None"]);
    script({ 1: [parallelSession("src/1.txt")], 2: [parallelSession("src/2.txt")] });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
    // Phase 1 ran 10:00 to 10:20 and 10:40 to 11:00, Phase 2 10:30 to 11:30, and the pull request 11:45 to 12:00, when the PRD completed.
    const at = (time: string) => `2026-12-18T${time}:00.000Z`;
    const ran: Record<string, [string, string][]> = { 1: [[at("10:00"), at("10:20")], [at("10:40"), at("11:00")]], 2: [[at("10:30"), at("11:30")]], pr: [[at("11:45"), at("12:00")]] };
    expect(Object.keys(h.engine.record.phases).sort()).toEqual(Object.keys(ran).sort());
    for (const [key, runs] of Object.entries(ran)) {
      const sessions = h.engine.phaseSessions(key);
      expect(sessions).toHaveLength(1);
      const session = sessions[0]!;
      session.runs = runs.map(([startedAt, endedAt]) => ({ ...session.runs[0]!, startedAt, endedAt }));
      writeSessionRecord(h.stateDirectory, session);
      h.engine.record.phases[key]!.doneAt = runs.at(-1)![1];
    }
    h.engine.record.startedAt = at("10:00"); h.engine.record.completedAt = at("12:00");
    const snapshot = buildSnapshot(h.engine);
    const minutes = 60_000;
    // 10:00 to 10:20 and 10:30 to 11:30 once, not the 100 minutes the two phases' sessions add up to, then 15 minutes of pull request.
    expect(snapshot.feature.timing).toMatchObject({ runningMs: 95 * minutes, waitingMs: 25 * minutes, asOf: at("12:00") });
    // Phase 1's row keeps its own 40 minutes, not the minutes Phase 2 ran while it waited.
    expect(["1", "2"].map(id => snapshot.phases.find(row => row.id === id)!.timing)).toEqual([
      { runningMs: 40 * minutes, waitingMs: 20 * minutes, asOf: at("11:00") },
      { runningMs: 60 * minutes, waitingMs: 0, asOf: at("11:30") },
    ]);
  });

  // Catches the header ranking a running phase over one that needs the person, or adding a later row of its table over the first that applies (AC-PAGE-03).
  it("leads with the phase that needs the person, and names the phase waiting for it ahead of the one that runs alone and the one that starts when a place is free", async () => {
    // Phase 5 runs alone, so it waits for the phases already started (AC-PAGE-03's third row), behind the second.
    const { h, gate, script, done } = await parallelRun(["None", "None", "1", "None", "None"], { files: planOf(["None", "None", "1", "None", "None"], { 5: "**Attended:** the person signs in" }) });
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { land: false, waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })], 4: [parallelSession("src/4.txt")] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    gate.open("1");
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.forPhase("1", () => engine.checking));
    await waitFor(() => buildSnapshot(engine).inProgress?.[0]?.state === "needs_you");
    const snapshot = buildSnapshot(engine);
    // Phase 4 could start when a place is free, but Phase 3 waiting for the stopped Phase 1 is the first row that applies.
    expect(snapshot.phases.find(row => row.id === "3")!.waits).toEqual({ reason: "after", phases: ["1"], stopped: { phase: "1", state: "needs_you" } });
    expect(snapshot.phases.find(row => row.id === "4")!.waits).toEqual({ reason: "no_place" });
    expect(snapshot.phases.find(row => row.id === "5")!.waits).toEqual({ reason: "waits_to_run_alone", phases: ["1", "2"] });
    expect(snapshot.parallelHeader).toEqual({ state: { kind: "needs_you", phases: ["1"], inProgress: 2, stoppedAt: snapshot.inProgress![0]!.needsYou!.stoppedAt, title: "Part 1" }, maximum: 2, addition: { kind: "wait_for_stopped", phases: ["3"], stopped: "1" } });
    // The terminal says the same, with when the phase stopped.
    expect(whereItStands(engine)).toMatch(/^needs you · Phase 1 · Part 1 · stopped \d{1,2}:\d{2} [AP]M · up to 2 at once · phase 3 waits for phase 1$/);
    // The home screen's Needs you line names the stopped phase and adds the same.
    expect((await homeItem(h)).nextStep).toEqual({ state: "known", lead: "Needs you", title: "Phase 1 · Part 1 stopped · up to 2 at once · phase 3 waits for phase 1." });
    gate.open("2"); await done("2"); await done("4");
  });

  // Catches the line naming the phase that starts when one finishes over the phase that runs alone and can start next (AC-PAGE-03).
  it("names the phase that runs alone and can start next ahead of the one that starts when a place is free", async () => {
    const { h, gate, script } = await parallelRun(["None", "None", "None", "None"], { files: planOf(["None", "None", "None", "None"], { 4: "**Attended:** the person signs in" }) });
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })], 3: [parallelSession("src/3.txt")], 4: [landingSession("src/4.txt")] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    const snapshot = buildSnapshot(engine);
    expect(snapshot.phases.slice(2).map(row => [row.id, row.state, row.waits])).toEqual([["3", "next", { reason: "no_place" }], ["4", "planned", { reason: "waits_to_run_alone", phases: ["1", "2"] }]]);
    expect(snapshot.parallelHeader).toEqual({ state: { kind: "running", phases: ["1", "2"], inProgress: 2 }, maximum: 2, addition: { kind: "runs_alone", phase: "4" } });
    expect(whereItStands(engine)).toBe("running phases 1 and 2 · up to 2 at once · phase 4 runs alone");
    gate.open("1"); gate.open("2");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });

  // Catches a phase naming work before it is at Merge back, or work merged back before it started (AC-PAGE-02).
  it("names on a phase's own card, once it is at Merge back, each phase merged back since it started", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "None", "None", "None"], { atMost: 3 });
    const { engine } = h;
    script({
      1: [parallelSession("src/1.txt", { waits: gate.path("1"), hold: gate.path("1-merging") })],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
      3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
      4: [parallelSession("src/4.txt", { hold: gate.path("4-merging") })],
    });
    const entry = (key: string) => buildSnapshot(engine).inProgress!.find(one => one.key === key)!;
    const step = (key: string) => entry(key).current!.steps.find(one => one.state === "current")?.name;
    // Git can finish before Kiln processes the landing command. Wait for the recorded
    // Push step, then check its label and the other phases on the card independently.
    const waitForLanding = async (key: string) => {
      await gate.reached(`${key}-merging`);
      await waitFor(() => {
        const phase = engine.record.phases[key]!;
        if (phase.stop || phase.wait || phase.doneAt) throw new Error(`Phase ${key} left the landing gate: ${JSON.stringify(phase)}`);
        return engine.latestSession(key)?.steps.some(step => step.name === "Push") === true;
      });
    };
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2", "3");
    // Phase 2 merges back; Phase 4 starts in its place, after it.
    gate.open("2"); await done("2"); await waitForLanding("4");
    // Phase 1 hasn't reached Merge back, so it names nothing yet.
    expect(step("1")).not.toBe("Merge back");
    expect(entry("1").bringingIn).toBeUndefined();
    // Phase 4 is at Merge back, but Phase 2 merged back before it started.
    expect(step("4")).toBe("Merge back");
    expect(entry("4").bringingIn).toBeUndefined();
    // At Merge back beside Phases 3 and 4, Phase 1 names Phase 2.
    gate.open("1"); await waitForLanding("1");
    expect(step("1")).toBe("Merge back");
    expect(engine.phasesInProgress()).toEqual(["1", "3", "4"]);
    expect(entry("1").bringingIn).toEqual(["2"]);
    // Phase 4 merges back while Phase 3 still runs: Phase 1's card names both.
    gate.open("4-merging"); await done("4");
    expect(entry("1").bringingIn).toEqual(["2", "4"]);
    // Then Phase 3: Phase 1, now alone, names all three.
    gate.open("3"); await done("3");
    expect(buildSnapshot(engine).current).toMatchObject({ phaseId: "1", bringingIn: ["2", "3", "4"] });
    gate.open("1-merging");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });
});

describe("phases an audit adds", () => {
  it("run side by side, and the next audit waits for all of them", async () => {
    const directory = "docs/prds/customer-returns";
    const { h, prd, run, gate, script, doing, done } = await parallelRun(["None"], { auditCycles: true, files: { ...planOf(["None"]), "value.test.mjs": "// The fixes' test file.\n" } });
    h.useGithubOrigin();
    // The scripted audit's own working files.
    writeFileSync(join(h.repository, ".gitignore"), ".proof/\n");
    run(h.repository, "add", "--", ".gitignore"); run(h.repository, "commit", "-q", "-m", "chore: ignore audit requests"); run(h.repository, "push", "-q", "origin", "develop");
    const audit = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
    const batches = (...criteria: string[]) => criteria.map(one => ({ criteria: [one] }));
    script({
      1: [parallelSession(`${directory}/value.mjs`)],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
      3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
    }, { auditSessions: [audit({ gap: true, gapPhases: 2 }), audit(), audit({ continueTest: true, fixBatches: batches("AC-RET-01", "AC-RET-02") }), audit({ continueTest: true, raised: ["AC-RET-01"], fixBatches: batches("AC-RET-02") }), audit()] });
    const hosted = await startFixtureController({ engine: h.engine, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
    server = hosted.server; release = hosted.release;
    await h.engine.start({ refinementConfirmed: true });
    // A phase and a whole audit, with its real command line, come first.
    await waitFor(() => h.engine.phasesInProgress().length === 2, 60_000);
    await gate.reached("2", "3");
    expect(doing()).toEqual(["2", "3"]);
    const audits = () => h.engine.record.completionAudits!.activities.map(one => one.kind);
    expect(audits()).toEqual(["delivery_audit"]);
    gate.open("2"); await done("2");
    expect(doing()).toEqual(["3"]);
    expect(audits()).toEqual(["delivery_audit"]);
    gate.open("3");
    await h.engine.settled();
    expect(buildSnapshot(h.engine).needsYou?.checks).toBeUndefined();
    // The second delivery audit, the test audit, its two batches and the pull request, one after another in the PRD's worktree.
    expect(audits()).toEqual(["delivery_audit", "delivery_audit", "test_audit", "test_audit", "test_audit"]);
    expect(h.engine.record.completedAt).toBeDefined();
    const runs = [...h.engine.record.completionAudits!.activities.map(one => auditKey(one)).slice(1), "pr"].map(key => h.engine.latestSession(key)!.runs[0]!);
    expect(h.claudeCalls().slice(-runs.length).map(call => call.cwd)).toEqual(runs.map(() => prd));
    runs.slice(1).forEach((run, index) => expect(Date.parse(run.startedAt)).toBeGreaterThanOrEqual(Date.parse(runs[index]!.endedAt!)));
    // The batches run one at a time in the audit's order: each session of test fixes is given the latest report, whose first batch is the one it takes.
    expect(h.claudeCalls().slice(-3, -1).map(call => latestReport(call.prompt).fixBatches?.[0]?.criteria)).toEqual([["AC-RET-01"], ["AC-RET-02"]]);
  }, 240_000);

  it("added by a test audit run side by side too, and no audit starts until both are done", async () => {
    const directory = "docs/prds/customer-returns";
    const { h, run, gate, script, doing, done } = await parallelRun(["None"], { auditCycles: true, files: { ...planOf(["None"]), "value.test.mjs": "// The fixes' test file.\n" } });
    h.useGithubOrigin();
    writeFileSync(join(h.repository, ".gitignore"), ".proof/\n");
    run(h.repository, "add", "--", ".gitignore"); run(h.repository, "commit", "-q", "-m", "chore: ignore audit requests"); run(h.repository, "push", "-q", "origin", "develop");
    const audit = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
    script({
      1: [parallelSession(`${directory}/value.mjs`)],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
      3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
    }, { auditSessions: [audit(), audit({ gap: true, gapPhases: 2 }), audit(), audit(), audit()] });
    const hosted = await startFixtureController({ engine: h.engine, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
    server = hosted.server; release = hosted.release;
    await h.engine.start({ refinementConfirmed: true });
    // The delivery audit passes; the test audit adds phases 2 and 3, which wait for no phase and start together.
    await waitFor(() => h.engine.phasesInProgress().length === 2, 60_000);
    await gate.reached("2", "3");
    expect(doing()).toEqual(["2", "3"]);
    const audits = () => h.engine.record.completionAudits!.activities.map(one => one.kind);
    expect(audits()).toEqual(["delivery_audit", "test_audit"]);
    gate.open("3"); await done("3");
    // One added phase done is not enough: the next audit waits for the other, which is still at its gate.
    await waitFor(() => doing().length === 1);
    await new Promise(resolve => setTimeout(resolve, 1_000));
    expect(doing()).toEqual(["2"]);
    expect(audits()).toEqual(["delivery_audit", "test_audit"]);
    gate.open("2");
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
    const next = h.engine.record.completionAudits!.activities[2]!;
    const startedAt = Date.parse(h.engine.latestSession(auditKey(next))!.runs[0]!.startedAt);
    expect(startedAt).toBeGreaterThanOrEqual(Math.max(...["2", "3"].map(id => Date.parse(h.engine.record.phases[id]!.doneAt!))));
  }, 240_000);
});
