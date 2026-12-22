// Kiln Optional Implementation Steps through the engine, with real Git and the stand-in claude: the
// request fixed when a phase starts (AC-STEPS-03, AC-STEPS-04), the prompt's words (AC-PASS-01,
// AC-PASS-02), a skipped step's mark (AC-SHOW-01), a step run anyway (AC-SHOW-02, AC-SHOW-05), the
// row and the pull request (AC-SHOW-03, AC-SHOW-04).
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { readPrdRecord } from "../state/records.js";
import { sessionFiles } from "../session/claude-session.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import type { LocalServer } from "../server/local-server.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot, documentsFound } from "./snapshot.js";

let harness: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await harness?.cleanup(); harness = undefined; });

const DIRECTORY = "docs/prds/customer-returns";
/** Documents found as `kiln run` builds it from the committed documents, for What Kiln found's plan before Start. */
function found(h: Harness) {
  const read = readPlanAt(h.repository, DIRECTORY);
  if (!read.ok) throw new Error(read.problem);
  return documentsFound(join(h.repository, DIRECTORY), "customer-returns", read.plan, { designFile: "technical-design.md", assumptionsFile: "assumptions.md", phaseDocCount: 5, repositories: [] }, "acme-shop");
}
/** The built `kiln` command against this run's controller (needs `dist/`). */
async function kiln(h: Harness, args: string[]) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: h.sandbox.root, env: h.env, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = ""; let stderr = ""; child.stdout.on("data", data => stdout += String(data)); child.stderr.on("data", data => stderr += String(data));
  const watchdog = setTimeout(() => child.kill("SIGKILL"), 20000);
  const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); }).finally(() => clearTimeout(watchdog));
  expect(stderr).toBe(""); expect(code, stdout).toBe(0);
  return stdout;
}
type StatusStep = { name: string; state: string; started_at: string | null; asked_to_skip: boolean };
type StatusRow = { id: string; skips: { when: string; steps: string[]; ran_anyway: string[]; line: string } | null };
/** `kiln status` for the PRD, as JSON (its current phase's steps and the plan's rows) and as text. */
async function status(h: Harness): Promise<{ steps: StatusStep[]; rows: StatusRow[]; text: string }> {
  const target = join(h.repository, DIRECTORY);
  const json = JSON.parse(await kiln(h, ["status", target, "--json"])) as { steps: StatusStep[]; plan_models: StatusRow[] };
  return { steps: json.steps, rows: json.plan_models, text: await kiln(h, ["status", target]) };
}

type Hold = { reached: string; go: string };
const held = (hold: Hold | undefined) => hold ? [{ touch: hold.reached }, { waitForFile: hold.go }] : [];

/**
 * A phase session that lands its work, opening the refactor pass when `refactor` is set; with `hold`,
 * it waits on a file first, with `building`, runs those actions after its implement skill opens, and
 * with `holdAfterCommit`, waits after its commit (and the refactor pass, when set), and with
 * `holdAfterPush`, after its push.
 */
function phase(file: string, options: { refactor?: boolean; hold?: Hold; building?: Record<string, unknown>[]; holdAfterCommit?: Hold; holdAfterPush?: Hold } = {}): ScenarioSession {
  return {
    actions: [
      ...held(options.hold),
      { skill: "enso-method:implement-from-requirements" },
      ...(options.building ?? []),
      { write: { path: file, content: "work\n" } },
      { close: true },
      { commit: "feat: the phase" },
      ...(options.refactor ? [{ skill: "enso-method:refactor-pass" }] : []),
      ...held(options.holdAfterCommit),
      { push: true },
      ...held(options.holdAfterPush),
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
    const pushedPath = join(h.sandbox.root, "phase-1-pushed"); const pushedGo = join(h.sandbox.root, "phase-1-pushed-go");
    const refactorPath = join(h.sandbox.root, "phase-2b-refactor"); const refactorGo = join(h.sandbox.root, "phase-2b-go");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [phase("src/intake.txt", { hold: { reached: reachedPath, go: goPath }, holdAfterPush: { reached: pushedPath, go: pushedGo } }), phase("src/credit.txt", { refactor: true, holdAfterCommit: { reached: refactorPath, go: refactorGo } }), phase("src/dashboard.txt"), pullRequestSession()] }));

    expect(buildSnapshot(h.engine).settings.steps).toMatchObject({ deliverableReview: true, testHardening: true, refactorPass: true });
    // No phase is under way before Start, so no line says so (AC-STEPS-05).
    expect(buildSnapshot(h.engine).settings.steps.underWay).toBeUndefined();
    expect(await h.engine.changeSettings({ steps: { test_hardening: false } })).toEqual({ ok: true });
    expect(h.engine.record.settings.stepsOff).toEqual(["test_hardening"]);
    // Before Start, the first phase's row on What Kiln found says what it will skip (AC-SHOW-03).
    const before = buildSnapshot(h.engine, found(h)).documents!.plan!.phases;
    expect(before.find(row => row.id === "1")!.skips).toEqual({ when: "will_skip", steps: ["test_hardening"], ranAnyway: [] });
    expect(before.find(row => row.id === "2a")!.skips).toBeUndefined();
    const hosted = await startFixtureController({ engine: h.engine, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
    server = hosted.server; release = hosted.release;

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
    // kiln status reports the current phase's steps as the page shows them, in JSON and text (AC-BOT-02).
    const skipping = await status(h);
    expect(skipping.steps.find(step => step.name === "Test hardening")).toEqual({ name: "Test hardening", state: "skipped", started_at: null, asked_to_skip: false });
    expect(skipping.steps.find(step => step.name === "Refactor pass")).toEqual({ name: "Refactor pass", state: "unreached", started_at: null, asked_to_skip: false });
    expect(skipping.text).toContain("\nSteps: Build unreached · Deliverable review unreached · Test hardening skipped · Test & commit unreached · Refactor pass unreached · Push unreached\n");

    writeFileSync(goPath, "go");
    // Past its commit and push, with Test & commit and Push started, the skipped step is still skipped, never finished (AC-SHOW-01).
    await waitFor(() => existsSync(pushedPath));
    await waitFor(() => buildSnapshot(h.engine).current?.steps.some(step => step.name === "Push" && step.state !== "unreached") === true);
    expect(buildSnapshot(h.engine).current!.steps.find(step => step.name === "Test & commit")!.state).not.toBe("unreached");
    expect(buildSnapshot(h.engine).current!.steps.find(step => step.name === "Test hardening")).toEqual({ name: "Test hardening", state: "skipped" });
    writeFileSync(pushedGo, "go");
    await waitFor(() => existsSync(refactorPath));
    // The session can touch the file before Kiln has read the skill's opening from its output.
    await waitFor(() => buildSnapshot(h.engine).current?.steps.some(step => step.name === "Refactor pass" && step.state !== "skipped") === true);
    // Phase 2b opened the refactor pass it was asked to skip: it shows started and marked asked to skip (AC-SHOW-02).
    const refactoring = buildSnapshot(h.engine).current!;
    expect(refactoring.phaseId).toBe("2b");
    expect(refactoring.steps.find(step => step.name === "Refactor pass")).toMatchObject({ askedToSkip: true, startedAt: expect.any(String) });
    expect(buildSnapshot(h.engine).phases.find(row => row.id === "2b")!.skips).toEqual({ when: "skipping", steps: [], ranAnyway: ["refactor_pass"] });
    // kiln status shows the refactor pass started and marked asked to skip (AC-BOT-02).
    const ranAnyway = await status(h);
    const refactorStep = ranAnyway.steps.find(step => step.name === "Refactor pass")!;
    const shown = refactoring.steps.find(step => step.name === "Refactor pass")!;
    expect(refactorStep).toEqual({ name: "Refactor pass", state: shown.state, started_at: shown.startedAt, asked_to_skip: true });
    expect(refactorStep.started_at).toEqual(expect.any(String));
    expect(refactorStep.state).not.toMatch(/^(unreached|skipped)$/);
    expect(ranAnyway.text).toMatch(new RegExp(`^Steps: .*Refactor pass ${refactorStep.state}, asked to skip`, "m"));
    // Each row names its skipped steps and any it ran though asked to skip, as the plan does.
    expect(ranAnyway.rows.find(row => row.id === "2b")!.skips).toEqual({ when: "skipping", steps: [], ran_anyway: ["refactor_pass"], line: "The refactor pass ran, though this phase was asked to skip it" });
    expect(ranAnyway.rows.find(row => row.id === "1")!.skips).toEqual({ when: "skipped", steps: ["test_hardening"], ran_anyway: [], line: "Skipped test hardening" });
    expect(ranAnyway.text).toContain("\nPhase 1: Skipped test hardening\nPhase 2b: The refactor pass ran, though this phase was asked to skip it\nPhase 3: Will skip the refactor pass\n");
    writeFileSync(refactorGo, "go");
    await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();

    // Kiln neither stopped the run nor messaged a session because a step ran anyway (AC-SHOW-02):
    // one prompt per phase, one run of phase 2b's session, and no live message.
    expect(phasePrompts(h)).toHaveLength(3);
    expect(h.engine.latestSession("2b")!.runs).toHaveLength(1);
    expect(existsSync(`${h.scenarioPath}.live-inputs.jsonl`)).toBe(false);
    const [first, second, third] = phasePrompts(h);
    expect(first).toContain("The person running this PRD has asked to skip test hardening in this phase.\n\nNobody is watching this session");
    expect(second).toContain("The person running this PRD has asked to skip the refactor pass in this phase.");
    expect(third).toContain("The person running this PRD has asked to skip the refactor pass in this phase.");
    // Phase 2b opened the refactor pass it was asked to skip: that is running it (AC-SHOW-05).
    expect(h.engine.record.phases["2b"]!.steps).toEqual({ askedToSkip: ["refactor_pass"], ranAnyway: ["refactor_pass"] });
    expect(h.engine.record.phases["3"]!.steps).toEqual({ askedToSkip: ["refactor_pass"], ranAnyway: [] });

    const done = buildSnapshot(h.engine);
    expect(done.settings.steps.underWay).toBeUndefined();
    expect(done.phases.find(row => row.id === "1")!.skips).toEqual({ when: "skipped", steps: ["test_hardening"], ranAnyway: [] });
    expect(done.phases.find(row => row.id === "2b")!.skips).toEqual({ when: "skipped", steps: [], ranAnyway: ["refactor_pass"] });
    // The pull request counts the phases Kiln started in this execution: 1, 2b and 3.
    const pullRequest = h.claudeCalls().map(call => call.prompt).at(-1)!;
    // Beside the loops the run used: directly after the loop counts under Closing audits (AC-SHOW-04).
    expect(pullRequest).toMatch(/## Closing audits\n\nDelivery audit: [^\n]*\(max \d+\)\. Test audit: [^\n]*\(max \d+\)\. Skipped steps: test hardening in 1 of 3 phases; the refactor pass in 1 of 3 phases\.(\n|$)/);
    // Only implementation phases are asked to skip a step; the pull request session is not (AC-PASS-01).
    expect(pullRequest).not.toContain("asked to skip");
  });

  it("on Claude Code, keeps a skipped review and test hardening skipped when only their skills open, and shows the review run anyway once a reviewer is sent to its skill file", { timeout: 180_000 }, async () => {
    harness = await createHarness({ sessions: [] });
    const h = harness;
    const opened = { reached: join(h.sandbox.root, "skills-opened"), go: join(h.sandbox.root, "skills-opened-go") };
    const reviewing = { reached: join(h.sandbox.root, "reviewer-sent"), go: join(h.sandbox.root, "reviewer-sent-go") };
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [phase("src/intake.txt", { building: [
      // Each skill opened for other work: the review skill's mockup guidance, test hardening's full suite run (AC-SHOW-05).
      { skill: "enso-method:deliverable-review" }, { skill: "enso-method:test-hardening" }, ...held(opened),
      // A fresh reviewer sent to the review skill's own file is the full review (STEPS-004).
      { agent: { description: "Deliverable review", prompt: `Read ${join(h.sandbox.root, "claude-config", "skills", "deliverable-review", "SKILL.md")} and follow its sub-agent instructions on the phase's work.` } }, ...held(reviewing),
    ] }), phase("src/credit.txt")] }));
    expect(await h.engine.changeSettings({ steps: { deliverable_review: false, test_hardening: false } })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true });

    await waitFor(() => existsSync(opened.reached));
    // Kiln has read both skill openings once the session's output shows the second.
    await waitFor(() => { const session = h.engine.latestSession("1"); const output = session && sessionFiles(h.stateDirectory, session).output; return !!output && existsSync(output) && readFileSync(output, "utf8").includes("Skill enso-method:test-hardening"); });
    expect(h.engine.latestSession("1")!.lastSkill?.name).toBe("implement-from-requirements");
    // Both steps that are off are named in the one request (AC-PASS-01).
    expect(h.claudeCalls()[0]!.prompt).toContain("The person running this PRD has asked to skip deliverable review and test hardening in this phase.");
    expect(h.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["deliverable_review", "test_hardening"], ranAnyway: [] });
    const openedOnly = buildSnapshot(h.engine).current!;
    expect(openedOnly.steps.find(step => step.name === "Deliverable review")).toEqual({ name: "Deliverable review", state: "skipped" });
    expect(openedOnly.steps.find(step => step.name === "Test hardening")).toEqual({ name: "Test hardening", state: "skipped" });

    writeFileSync(opened.go, "go");
    await waitFor(() => existsSync(reviewing.reached));
    await waitFor(() => h.engine.record.phases["1"]!.steps!.ranAnyway.length > 0);
    expect(h.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["deliverable_review", "test_hardening"], ranAnyway: ["deliverable_review"] });
    const reviewed = buildSnapshot(h.engine);
    // The review shows started, with its time, marked asked to skip; test hardening stays skipped (AC-SHOW-02).
    expect(reviewed.current!.steps.find(step => step.name === "Deliverable review")).toMatchObject({ askedToSkip: true, startedAt: expect.any(String) });
    expect(reviewed.current!.steps.find(step => step.name === "Test hardening")).toEqual({ name: "Test hardening", state: "skipped" });
    expect(reviewed.phases.find(row => row.id === "1")!.skips).toEqual({ when: "skipping", steps: ["test_hardening"], ranAnyway: ["deliverable_review"] });
    writeFileSync(reviewing.go, "go");
    // Phase 1 is all this needs; the rest of the run is stopped by the cleanup.
    await waitFor(() => h.engine.record.phases["1"]?.doneAt !== undefined || h.engine.record.phases["1"]?.stop !== undefined, 60_000);
    expect(h.engine.record.phases["1"]!.doneAt, JSON.stringify(h.engine.record.phases["1"]?.stop)).toEqual(expect.any(String));
    expect(h.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["deliverable_review", "test_hardening"], ranAnyway: ["deliverable_review"] });
  });

  it("asks nothing of a phase when every step is on, and names no skipped steps in the pull request", { timeout: 120_000 }, async () => {
    harness = await createHarness({ sessions: [phase("src/intake.txt"), phase("src/credit.txt"), phase("src/dashboard.txt"), pullRequestSession()] });
    await harness.engine.start({ refinementConfirmed: true });
    await harness.engine.settled();
    expect(harness.engine.record.completedAt).toBeTruthy();
    for (const prompt of harness.claudeCalls().map(call => call.prompt)) expect(prompt).not.toMatch(/asked to skip|Skipped steps/);
    // No mention of skipping or of running every step: the phase templates hold neither word (AC-PASS-02).
    const prompts = phasePrompts(harness);
    expect(prompts).toHaveLength(3);
    for (const prompt of prompts) { expect(prompt).not.toMatch(/skip/i); expect(prompt).not.toMatch(/every step|all (three|optional) steps/i); }
    expect(harness.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: [], ranAnyway: [] });
    expect(harness.engine.record.settings.stepsOff).toBeUndefined();
  });
});

const KEEPS_TEST_HARDENING = "The person running this PRD has asked to skip test hardening in this phase.";
/** A phase session that stops partway to ask something, so the phase waits at Needs you. */
const asking = (): ScenarioSession => ({ actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Building the intake form." }, { write: { path: "src/partial.txt", content: "half done\n" } }, { result: "Which fields does the intake form need?" }] });

describe("a phase keeps the steps it started with (AC-PASS-03)", () => {
  it("restates phase 1's request after a reply and in the fresh-session prompt, though the steps changed while it waited", { timeout: 120_000 }, async () => {
    harness = await createHarness({ sessions: [asking(), asking()] });
    const h = harness;
    expect(await h.engine.changeSettings({ steps: { test_hardening: false } })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.stop).toBeDefined();
    expect(await h.engine.changeSettings({ steps: { test_hardening: true, refactor_pass: false } })).toEqual({ ok: true });

    // The prompt offered for a person who takes the phase over in a terminal.
    const fresh = buildSnapshot(h.engine).needsYou!.freshSessionPrompt;
    expect(fresh).toContain(KEEPS_TEST_HARDENING);
    expect(fresh).not.toContain("refactor pass");

    // A reply resumes the same session with the request it started with.
    expect(await h.engine.resume({ target: h.engine.phaseRecoveryTarget(), note: "Use the fields in the returns form mockup." })).toMatchObject({ ok: true });
    await h.engine.settled();
    const [, replied] = h.claudeCalls();
    expect(replied!.args).toContain("--resume");
    expect(replied!.prompt).toContain(KEEPS_TEST_HARDENING);
    expect(replied!.prompt).not.toContain("refactor pass");

    expect(h.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["test_hardening"], ranAnyway: [] });
  });

  it("restates phase 1's request on Carry on, in a new session, though the steps changed while it waited", { timeout: 120_000 }, async () => {
    // Phase 1's session reported init, then exited before any response, and kept no transcript to reopen.
    harness = await createHarness({ sessions: [{ noTranscript: true, actions: [{ exit: 1 }] }, asking()] });
    const h = harness;
    expect(await h.engine.changeSettings({ steps: { test_hardening: false } })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.carryOnControl()).toMatchObject({ offered: true });
    expect(await h.engine.changeSettings({ steps: { test_hardening: true, refactor_pass: false } })).toEqual({ ok: true });
    expect(await h.engine.carryOn({ target: h.engine.phaseRecoveryTarget(), note: "Carry on with the intake form." })).toMatchObject({ ok: true });
    await h.engine.settled();
    const carried = h.claudeCalls()[1]!;
    expect(carried.args).not.toContain("--resume");
    expect(carried.prompt).toContain("Carry on with the intake form.");
    expect(carried.prompt).toContain(KEEPS_TEST_HARDENING);
    expect(carried.prompt).not.toContain("refactor pass");
    expect(h.engine.record.phases["1"]!.steps).toEqual({ askedToSkip: ["test_hardening"], ranAnyway: [] });
  });
});

describe("only implementation phases are asked to skip a step (AC-PASS-01)", () => {
  it("asks the preflight nothing about skipping, and the phase after it is asked", { timeout: 120_000 }, async () => {
    harness = await createHarness({ sessions: [], preflight: true });
    const h = harness;
    const ready: ScenarioSession = { actions: [{ skill: "enso-method:build-preflight" }, { result: "Preflight: ready\n\n4 phases. The build runs to the end without stopping." }, { exit: 0 }] };
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [phase("src/intake.txt"), phase("src/credit.txt"), phase("src/dashboard.txt"), pullRequestSession()], preflightSessions: [ready] }));
    const read = readPlanAt(h.repository, DIRECTORY);
    if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
    expect(await h.engine.changeSettings({ steps: { test_hardening: false } })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.claudeCalls().length >= 2, 60_000);
    const [preflight, first] = h.claudeCalls().map(call => call.prompt);
    expect(preflight).toMatch(/^Run the Enso Method's build preflight/);
    expect(preflight).not.toContain("asked to skip");
    expect(first).toContain(KEEPS_TEST_HARDENING);
  });

  it("asks a phase a session split off, which Kiln starts later, to skip what is off when Kiln starts it", { timeout: 120_000 }, async () => {
    harness = await createHarness({ sessions: [] });
    const h = harness;
    const hold = { reached: join(h.sandbox.root, "split-reached"), go: join(h.sandbox.root, "split-go") };
    // Phase 1's session splits it into 1a, which it finishes, and 1b, which Kiln starts next.
    const splitting: ScenarioSession = { actions: [...held(hold), { skill: "enso-method:implement-from-requirements" }, { split: [{ id: "1a", slug: "intake-form", title: "Intake form", closed: true }, { id: "1b", slug: "intake-email", title: "Intake email" }] }, { commit: "split" }, { push: true }, { result: "Split; 1a landed." }, { exit: 0 }] };
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [splitting, phase("src/email.txt")] }));
    expect(await h.engine.changeSettings({ steps: { test_hardening: false } })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(hold.reached));
    expect(await h.engine.changeSettings({ steps: { test_hardening: true, refactor_pass: false } })).toEqual({ ok: true });
    writeFileSync(hold.go, "go");
    await waitFor(() => h.claudeCalls().length >= 2, 60_000);
    const [first, split] = h.claudeCalls().map(call => call.prompt);
    expect(first).toContain(KEEPS_TEST_HARDENING);
    expect(split).toContain("phase-1b-intake-email.md");
    expect(split).toContain("The person running this PRD has asked to skip the refactor pass in this phase.");
    expect(split).not.toContain("test hardening");
  });

  it("asks a requirements stage nothing about skipping", { timeout: 120_000 }, async () => {
    harness = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", sessions: [{ actions: [{ result: "Stage done." }, { exit: 0 }] }] });
    const h = harness;
    expect(await h.engine.changeSettings({ steps: { test_hardening: false, deliverable_review: false, refactor_pass: false } })).toEqual({ ok: true });
    expect(await h.engine.start()).toMatchObject({ ok: true });
    await waitFor(() => h.claudeCalls().length >= 1, 60_000);
    const [stage] = h.claudeCalls();
    expect(stage!.prompt).toMatch(/run exactly its next requirements stage/);
    expect(stage!.prompt).not.toContain("asked to skip");
  });
});
