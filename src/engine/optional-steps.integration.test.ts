// Kiln Optional Implementation Steps through the engine, with real Git and the stand-in claude: the
// request fixed when a phase starts (AC-STEPS-03, AC-STEPS-04), the prompt's words (AC-PASS-01,
// AC-PASS-02), a step run anyway (AC-SHOW-05), the row and the pull request (AC-SHOW-03, AC-SHOW-04).
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readPrdRecord } from "../state/records.js";
import { createHarness, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { buildSnapshot } from "./snapshot.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });

/** A phase session that lands its work, opening the refactor pass when `refactor` is set; with `hold`, it waits on a file first, and with `holdAfterRefactor`, after the refactor pass opens. */
function phase(file: string, options: { refactor?: boolean; hold?: { reached: string; go: string }; holdAfterRefactor?: { reached: string; go: string } } = {}): ScenarioSession {
  return {
    actions: [
      ...(options.hold ? [{ touch: options.hold.reached }, { waitForFile: options.hold.go }] : []),
      { skill: "enso-method:implement-from-requirements" },
      { write: { path: file, content: "work\n" } },
      { close: true },
      { commit: "feat: the phase" },
      ...(options.refactor ? [{ skill: "enso-method:refactor-pass" }] : []),
      ...(options.holdAfterRefactor ? [{ touch: options.holdAfterRefactor.reached }, { waitForFile: options.holdAfterRefactor.go }] : []),
      { push: true },
      { result: "Phase landed." },
      { exit: 0 },
    ],
  };
}

const phasePrompts = (h: Harness) => h.claudeCalls().map(call => call.prompt).filter(prompt => /phase-\d/.test(prompt) && !/pull request/i.test(prompt.split("\n")[0]!));

describe("a phase's request is fixed when Kiln starts it", () => {
  it("asks each phase to skip what was off when it started, keeps a phase's request through a change, and shows each on its row and the pull request", { timeout: 180_000 }, async () => {
    // The sessions are written once the sandbox's paths are known; nothing launches before Start.
    harness = await createHarness({ sessions: [] });
    const h = harness;
    const reachedPath = join(h.sandbox.root, "phase-1-reached"); const goPath = join(h.sandbox.root, "phase-1-go");
    const refactorPath = join(h.sandbox.root, "phase-2b-refactor"); const refactorGo = join(h.sandbox.root, "phase-2b-go");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [phase("src/intake.txt", { hold: { reached: reachedPath, go: goPath } }), phase("src/credit.txt", { refactor: true, holdAfterRefactor: { reached: refactorPath, go: refactorGo } }), phase("src/dashboard.txt"), pullRequestSession()] }));

    expect(buildSnapshot(h.engine).settings.steps).toMatchObject({ deliverableReview: true, testHardening: true, refactorPass: true });
    expect(await h.engine.changeSettings({ steps: { test_hardening: false } })).toEqual({ ok: true });
    expect(h.engine.record.settings.stepsOff).toEqual(["test_hardening"]);
    // Before Start, the first phase's row (on What Kiln found) says what it will skip.
    expect(h.engine.rowSkips("1", undefined, false)).toEqual({ when: "will_skip", steps: ["test_hardening"], ranAnyway: [] });

    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(reachedPath));
    expect(h.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["test_hardening"], ranAnyway: [] });
    // A change during phase 1 saves at once; phase 1 keeps the steps it started with (AC-STEPS-04).
    expect(await h.engine.changeSettings({ steps: { test_hardening: true, refactor_pass: false } })).toEqual({ ok: true });
    expect(readPrdRecord(h.stateDirectory)!.settings.stepsOff).toEqual(["refactor_pass"]);
    expect(h.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["test_hardening"], ranAnyway: [] });
    const during = buildSnapshot(h.engine);
    expect(during.settings.steps.underWay).toEqual({ id: "1", title: "Return intake" });
    expect(during.phases.find(row => row.id === "1")!.skips).toEqual({ when: "skipping", steps: ["test_hardening"], ranAnyway: [] });
    expect(during.phases.find(row => row.id === "2b")!.skips).toEqual({ when: "will_skip", steps: ["refactor_pass"], ranAnyway: [] });

    // The current phase's step line marks the step it skips as skipped (AC-SHOW-01).
    expect(during.current!.steps.find(step => step.name === "Test hardening")).toEqual({ name: "Test hardening", state: "skipped" });
    expect(during.current!.steps.find(step => step.name === "Refactor pass")!.state).toBe("unreached");

    writeFileSync(goPath, "go");
    await waitFor(() => existsSync(refactorPath));
    // Phase 2b opened the refactor pass it was asked to skip: it shows started and marked asked to skip (AC-SHOW-02).
    const refactoring = buildSnapshot(h.engine).current!;
    expect(refactoring.phaseId).toBe("2b");
    expect(refactoring.steps.find(step => step.name === "Refactor pass")).toMatchObject({ askedToSkip: true, startedAt: expect.any(String) });
    expect(buildSnapshot(h.engine).phases.find(row => row.id === "2b")!.skips).toEqual({ when: "skipping", steps: [], ranAnyway: ["refactor_pass"] });
    writeFileSync(refactorGo, "go");
    await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();

    const [first, second, third] = phasePrompts(h);
    expect(first).toContain("The person running this PRD has asked to skip test hardening in this phase.\n\nNobody is watching this session");
    expect(second).toContain("The person running this PRD has asked to skip the refactor pass in this phase.");
    expect(third).toContain("The person running this PRD has asked to skip the refactor pass in this phase.");
    // Phase 2b opened the refactor pass it was asked to skip: that is running it (AC-SHOW-05).
    expect(h.engine.record.phases["2b"]!.steps).toEqual({ askedToSkip: ["refactor_pass"], ranAnyway: ["refactor_pass"] });
    expect(h.engine.record.phases["3"]!.steps).toEqual({ askedToSkip: ["refactor_pass"], ranAnyway: [] });

    const done = buildSnapshot(h.engine);
    expect(done.phases.find(row => row.id === "1")!.skips).toEqual({ when: "skipped", steps: ["test_hardening"], ranAnyway: [] });
    expect(done.phases.find(row => row.id === "2b")!.skips).toEqual({ when: "skipped", steps: [], ranAnyway: ["refactor_pass"] });
    // The pull request counts the phases Kiln started in this execution: 1, 2b and 3.
    const pullRequest = h.claudeCalls().map(call => call.prompt).at(-1)!;
    expect(pullRequest).toContain("Skipped steps: test hardening in 1 of 3 phases; the refactor pass in 1 of 3 phases.");
    // Only implementation phases are asked to skip a step; the pull request session is not (AC-PASS-01).
    expect(pullRequest).not.toContain("asked to skip");
  });

  it("asks nothing of a phase when every step is on, and names no skipped steps in the pull request", { timeout: 120_000 }, async () => {
    harness = await createHarness({ sessions: [phase("src/intake.txt"), phase("src/credit.txt"), phase("src/dashboard.txt"), pullRequestSession()] });
    await harness.engine.start({ refinementConfirmed: true });
    await harness.engine.settled();
    expect(harness.engine.record.completedAt).toBeTruthy();
    for (const prompt of harness.claudeCalls().map(call => call.prompt)) expect(prompt).not.toMatch(/asked to skip|Skipped steps/);
    expect(harness.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: [], ranAnyway: [] });
    expect(harness.engine.record.settings.stepsOff).toBeUndefined();
  });
});
