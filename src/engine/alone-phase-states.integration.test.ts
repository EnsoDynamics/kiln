// The phase that works in the PRD's worktree, one that runs alone, shown as it stands (Kiln
// Parallel Phases AC-PAGE-01, AC-PAGE-04): Interrupted after a restart, and its own Needs you card,
// with its own actions, while the run's stop stands beside it. Scripted sessions over real git.

import { afterEach, describe, expect, it } from "vitest";
import { waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { drivenRun, LAND, planOf } from "../test-support/parallel-run.js";
import type { Receipt } from "../control/commands.js";
import { offlineView } from "../control/offline-view.js";
import { failingLaunches } from "../test-support/launch-failures.js";
import { headerLine } from "./run-words.js";
import type { CheckResult } from "../state/records.js";
import type { Engine, EngineOptions } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";
import { whereItStands } from "../underway-output.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });

/** Several phases share the machine with the suite's other runs, so each wait is given a minute. */
const waitFor = (condition: () => boolean) => poll(condition, 60_000);
const ATTENDED = { 1: "**Attended:** the person signs in" };
const wholePhase = (id: string): ScenarioSession => ({ actions: [{ write: { path: `src/${id}.txt`, content: "work\n" } }, { close: true }, { commit: `feat: ${id}` }, LAND, { result: "Landed." }, { exit: 0 }] });

/** A run whose first phase needs the person, so it runs alone in the PRD's worktree, and whose second waits for it. */
async function aloneFirst(engineOptions: Partial<EngineOptions> = {}) {
  const made = await drivenRun(["None", "1"], { files: planOf(["None", "1"], ATTENDED), engineOptions: { stopWaitMs: 500, ...engineOptions } });
  harness = made.h;
  return made;
}

let commands = 0;
async function submit(engine: Engine, action: string, phase?: string): Promise<Pick<Receipt, "state" | "outcome" | "reason">> {
  const id = `alone-${++commands}`;
  engine.commands.submit({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView(phase).token, action, inputs: {}, ...(phase ? { phase } : {}) }, "caller", true);
  const receipt = () => engine.commands.all().find(one => one.command_id === id)!;
  await waitFor(() => !["accepted", "in_progress"].includes(receipt().state));
  return receipt();
}

describe("the phase in the PRD's worktree", () => {
  it("reads Interrupted after a restart, and the row waiting for it says so (AC-PAGE-04)", async () => {
    const { h, gate, script, done } = await aloneFirst();
    script({ 1: [{ actions: [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }, ...wholePhase("1").actions] }, wholePhase("1")], 2: [wholePhase("2")] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    expect(h.engine.record.phases["1"]?.worksIn).toBe("prd_worktree");
    // With one phase holding a place, the state row is today's and the line adds the maximum and the phase that runs alone (AC-PAGE-03).
    expect(buildSnapshot(h.engine).parallelHeader).toEqual({ maximum: 2, addition: { kind: "runs_alone", phase: "1" } });
    // Read with that Kiln gone, as `kiln status` reads the snapshot it saved, nothing says the phase is being implemented (Kiln Run It Again AC-LIVE-01).
    const saved = buildSnapshot(h.engine);
    expect(headerLine(saved)).toMatchObject({ label: "Running phase 1" });
    expect(headerLine(offlineView(saved))).toMatchObject({ label: "Interrupted", subject: expect.stringContaining("Phase 1") });
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.decide({ review: true });

    expect(engine.phasesInProgress()).toEqual(["1"]);
    expect([engine.phaseState("1"), engine.headerPhaseState("1")]).toEqual(["interrupted", "interrupted"]);
    expect(buildSnapshot(engine).phases.find(row => row.id === "2")!.waits).toEqual({ reason: "after", phases: ["1"], stopped: { phase: "1", state: "interrupted" } });

    expect(await engine.start()).toMatchObject({ ok: true });
    await done("2");
    expect(engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "resume"]);
  });

  it("reads Interrupted while an exit holds back its next launch, and goes on when the exit is called off (Kiln Run It Again AC-LIVE-01)", async () => {
    const { h, script, done } = await aloneFirst({ launchControls: failingLaunches(["fails"]).controls, launchBackoffMs: [1_000, 1_000] });
    script({ 1: [wholePhase("1")], 2: [wholePhase("2")] });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.latestSession("1")?.runs[0]?.endedAt !== undefined);
    h.engine.holdForHomeExit();
    await waitFor(() => h.engine.launchHeldBack("1") === "exit");
    const held = headerLine(buildSnapshot(h.engine))!;
    expect(held.label).toBe("Interrupted"); expect(held.subject).toContain("Phase 1");
    h.engine.liftExitHold("home");
    await waitFor(() => headerLine(buildSnapshot(h.engine))?.label === "Implementing phase 1");
    await done("1");
  });

  it("has its own Needs you card, page and actions while the run's stop stands (AC-PAGE-01)", async () => {
    const { h, script } = await aloneFirst();
    const { engine } = h;
    // Phase 1 lands without closing its document: it stops at Needs you in the PRD's worktree.
    script({ 1: [{ actions: [{ write: { path: "src/1.txt", content: "work\n" } }, { commit: "feat: 1" }, LAND, { result: "Landed." }, { exit: 0 }] }] });
    await engine.start({ refinementConfirmed: true });
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined);
    await engine.settled();
    // The run's stop beside it, recorded as a pass records one when the plan doesn't read at the commit it chose.
    (engine as unknown as { recordRunStop(check: CheckResult): unknown }).recordRunStop({ name: "Phase plan reads", passed: false, facts: ["phase-2-part.md depends on phase 9, which has no phase document."] });

    // The run's stop is the run's card; phase 1's card is its own stop, with its steps and its own actions.
    const snapshot = buildSnapshot(engine);
    // The state row names the run's stop and when it stopped ahead of phase 1's, and the line adds that nothing new starts (AC-PAGE-03).
    expect(snapshot.parallelHeader).toEqual({ state: { kind: "needs_you", phases: [], inProgress: 1, runStop: { title: "The phase plan doesn't read", stoppedAt: snapshot.runStops![0]!.stoppedAt } }, maximum: 2, addition: { kind: "run_stopped" } });
    expect(whereItStands(engine)).toMatch(/^needs you · The phase plan doesn't read · stopped \d{1,2}:\d{2} [AP]M · up to 2 at once · nothing new starts until it is resolved$/);
    expect(snapshot.runStops).toMatchObject([{ phaseId: "run" }]);
    const card = snapshot.inProgress!.find(one => one.key === "1")!;
    expect(card).toMatchObject({ state: "needs_you", headerState: "needs_you", needsYou: { phaseId: "1", kind: "done_check" } });
    expect(card.needsYou!.checks.map(check => check.name)).toContain("Phase doc closed");
    expect(card.controlToken).toBe(engine.controlView("1").token);
    expect(card.controlToken).not.toBe(engine.controlView().token);
    // Given no phase, an action acts on the run's stop; given phase 1, on phase 1's own, by its key or the id `kiln status` shows.
    expect(engine.launchedKey("1")).toBe("1");
    expect(engine.stoppedPhaseKey()).toBe("run");
    expect(engine.forPhase("1", () => engine.stoppedPhaseKey())).toBe("1");
    const runChecked = engine.record.phases.run!.stop!.checkedAt;
    const checked = engine.record.phases["1"]!.stop!.checkedAt;
    // `kiln verify-and-advance --phase 1` checks phase 1 again, not the run's stop.
    // What the page is sent while it acts is the run's as a whole: the run's stop and the run's token.
    const seen: [string | undefined, string][] = [];
    const runToken = engine.controlView().token;
    const stopWatching = engine.onChange(() => seen.push([engine.stoppedPhaseKey(), engine.controlView().token]));
    let receipt: Awaited<ReturnType<typeof submit>>;
    try { receipt = await submit(engine, "verify-and-advance", "1"); } finally { stopWatching(); }
    expect(receipt, JSON.stringify(receipt)).toMatchObject({ outcome: "completion_checks_failed" });
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen.map(([key]) => key))).toEqual(new Set(["run"]));
    expect(seen.some(([, token]) => token === engine.controlView("1").token && token !== runToken)).toBe(false);
    await engine.settled();
    expect(engine.record.phases["1"]!.stop!.checkedAt).not.toBe(checked);
    expect(engine.record.phases.run!.stop!.checkedAt).toBe(runChecked);
  });
});
