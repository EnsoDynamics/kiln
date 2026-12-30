// Kiln Optional Implementation Steps on Codex and Cursor, through the real engine and each agent's
// stand-in: a skipped step shows skipped, not unobserved or waiting (AC-SHOW-01); on Codex a step run
// anyway shows started with its time and marked asked to skip, live and from saved history (AC-SHOW-02),
// only on a reviewer's sign, never the parent opening the skill (AC-SHOW-05); on Cursor, where Kiln
// records no steps, a skipped step stays skipped though the session runs it (AC-SHOW-02, STEPS-005).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { configureCursorOnly } from "../test-support/cursor-picker-fixture.js";
import { findExecutable } from "../platform/helper-process.js";
import { runPrdOn } from "../test-support/model-choices.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

const stepOf = (engine: Engine, name: string) => buildSnapshot(engine).current!.steps.find(step => step.name === name);

describe("on Codex", () => {
  it("shows skipped steps as skipped, ignores the parent opening a skipped review's skill, and shows a review run anyway from a reviewer's read, live and from saved history", { timeout: 180_000 }, async () => {
    h = await createHarness({ sessions: [], claude: join("missing", "claude") });
    codex = codexWorkFixture();
    const skillDir = join(h.sandbox.root, "codex-skills");
    // Every skill the stand-in lists, each at its own path, as an installed method has them.
    for (const name of ["implement-from-requirements", "deliverable-review", "test-hardening", "refactor-pass", "implementation-lifecycle", "engineering-principles", "pre-commit-validation", "continuation-prompt", "phase-split", "delivery-audit", "test-audit"]) {
      mkdirSync(join(skillDir, name), { recursive: true }); writeFileSync(join(skillDir, name, "SKILL.md"), `# ${name}\n`);
    }
    const skill = (name: string) => join(skillDir, name, "SKILL.md");
    const hold = (name: string) => ({ reached: join(h!.sandbox.root, `${name}-reached`), go: join(h!.sandbox.root, `${name}-go`) });
    const opened = hold("opened"); const reviewed = hold("reviewed");
    // The saved history gives the second reviewer's read this start time; the live connection never sees it.
    const historyRead = Date.parse("2026-12-01T10:00:00.000Z");
    Object.assign(h.tools, { codex: codex.options.executable });
    codex.configureEnvironment(h.env);
    codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, skillDir, script: [
      // The parent opens the skipped review's skill for other work, such as its mockup guidance (AC-SHOW-05).
      { command: `cat ${skill("deliverable-review")}` },
      { text: "Read the review skill's mockup guidance." },
      { touch: opened.reached }, { waitForFile: opened.go },
      // A reviewer child reads test hardening's own file: the full step, run anyway (AC-SHOW-02).
      { childThread: "hardening-reviewer" },
      { command: `cat ${skill("test-hardening")}`, thread: "hardening-reviewer" },
      { text: "The test reviewer reported." },
      { touch: reviewed.reached }, { waitForFile: reviewed.go },
      // What only Codex's saved history holds, read when Kiln checks the phase: the parent opening the
      // review skill again, and a review reviewer, spawned and reading the skill's own file.
      { command: `cat ${skill("deliverable-review")}`, historyOnly: true },
      { spawnInHistory: "review-reviewer" },
      { command: `sed -n 1,200p ${skill("deliverable-review")}`, thread: "review-reviewer", startedAtMs: historyRead, historyOnly: true },
    ] });
    h.engine.close();
    const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
    h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] } });
    await runPrdOn(h.engine);
    const engine = h.engine;
    expect(await engine.changeSettings({ steps: { deliverable_review: false, test_hardening: false } })).toEqual({ ok: true });
    const started = await engine.start({ refinementConfirmed: true });
    expect(started, JSON.stringify(started)).toEqual({ ok: true });

    await waitFor(() => existsSync(opened.reached));
    await waitFor(() => engine.outputLines(engine.latestSession("1")!).some(line => line.text.includes("mockup guidance")));
    expect(engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["deliverable_review", "test_hardening"], ranAnyway: [] });
    // Skipped, not unobserved, from the moment the phase starts (AC-SHOW-01).
    expect(stepOf(engine, "Deliverable review")).toEqual({ name: "Deliverable review", state: "skipped" });
    expect(stepOf(engine, "Test hardening")).toEqual({ name: "Test hardening", state: "skipped" });
    expect(stepOf(engine, "Refactor pass")!.state).toBe("unobserved");

    writeFileSync(opened.go, "go");
    await waitFor(() => existsSync(reviewed.reached));
    await waitFor(() => engine.outputLines(engine.latestSession("1")!).some(line => line.text.includes("test reviewer reported")));
    expect(engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["deliverable_review", "test_hardening"], ranAnyway: ["test_hardening"] });
    expect(stepOf(engine, "Test hardening")).toMatchObject({ state: "observed", askedToSkip: true, startedAt: expect.any(String) });
    expect(stepOf(engine, "Deliverable review")).toEqual({ name: "Deliverable review", state: "skipped" });
    expect(buildSnapshot(engine).phases.find(row => row.id === "1")!.skips).toEqual({ when: "skipping", steps: ["deliverable_review"], ranAnyway: ["test_hardening"] });

    writeFileSync(reviewed.go, "go");
    await engine.settled();
    // The phase's check reads Codex's saved history: the parent's read starts nothing, and the review
    // reviewer's read starts the review at the time Codex recorded (AC-SHOW-02, AC-SHOW-05).
    const session = engine.record.phases["1"]!.sessionIds.map(id => engine.sessionRecord("1", id)!).find(record => record.conversation?.knownThreadIds?.includes("review-reviewer"))!;
    expect(session.steps.find(step => step.name === "Deliverable review")).toEqual({ name: "Deliverable review", startedAt: new Date(historyRead).toISOString() });
    expect(engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["deliverable_review", "test_hardening"], ranAnyway: ["deliverable_review", "test_hardening"] });
  });
});

describe("on Grok Build", () => {
  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("shows a skipped step as skipped while its phase runs, and keeps it skipped though the session runs it", { timeout: 240_000 }, async () => {
    h = await createHarness({ sessions: [] });
    const root = h.sandbox.root;
    const reached = join(root, "cursor-reached"); const go = join(root, "cursor-go");
    // The phase lands its work, then runs test hardening's skill as a session ignoring the request would, and waits.
    const hardening = join(root, "claude-config/skills/test-hardening/SKILL.md");
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", land: true, shell: `cat '${hardening}' >/dev/null 2>&1; touch '${reached}'; while [ ! -f '${go}' ]; do sleep 0.05; done` }));
    const engine = await configureCursorOnly(h);
    expect(await engine.changeSettings({ steps: { test_hardening: false } })).toEqual({ ok: true });
    expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });

    await waitFor(() => existsSync(reached), 60_000);
    expect(buildSnapshot(engine).current!.phaseId).toBe("1");
    expect(stepOf(engine, "Test hardening")).toEqual({ name: "Test hardening", state: "skipped" });
    writeFileSync(go, "go");
    // Phase 1 is all this needs; the rest of the run is stopped by the cleanup.
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined || engine.record.phases["1"]?.stop !== undefined, 60_000);
    expect(engine.record.phases["1"]!.doneAt, JSON.stringify(engine.record.phases["1"]?.stop)).toEqual(expect.any(String));
    expect(engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["test_hardening"], ranAnyway: [] });
    expect(buildSnapshot(engine).phases.find(row => row.id === "1")!.skips).toEqual({ when: "skipped", steps: ["test_hardening"], ranAnyway: [] });
  });
});
