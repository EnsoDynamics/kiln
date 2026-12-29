// Which card a stop is on, what it says the work lacks and which session its command goes to, for
// the stops a run reaches only now and then (Kiln Follow Your Run UI AC-STOP-01 to AC-STOP-04),
// with scripted sessions over real Git: what Kiln itself found, a plan that stops reading, a
// repository it can't add, and what is on the page after a restart.

import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHarness, waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { drivenRun, gates, parallelSession, planOf } from "../test-support/parallel-run.js";
import { card, preflight, question, submit, unpushed } from "../test-support/stopped-run.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { MERGE_KEY } from "../state/activity-keys.js";
import { writePrdRecord, type CheckResult, type StopKind } from "../state/records.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";
import { stopTerminal } from "./terminal-view.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });
const waitFor = (condition: () => boolean) => poll(condition, 60_000);
/** Kiln's stop ends a session that waits at a gate sooner than its default half minute. */
const STOPPED_AT_A_GATE = { stopWaitMs: 500 };
const parallelRun: typeof drivenRun = async (...given) => { const made = await drivenRun(...given); harness = made.h; return made; };
const RESET = Math.floor(Date.now() / 1000) + 7_200;
const resetsAt = new Date(RESET * 1000).toISOString();
const refused: ScenarioSession = { actions: [{ refuse: { rateLimitType: "five_hour", resetsAt: RESET } }, { exit: 1 }] };
/** Leaves two documents for one phase, so the phase plan no longer reads. */
const breaksPlan = ["a", "b"].map(copy => ({ write: { path: `docs/prds/customer-returns/phase-9-copy-${copy}.md`, content: "# Phase 9: A copy\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone\n" } }));
const mendPlan = (folder: string) => { for (const copy of ["a", "b"]) rmSync(join(folder, `docs/prds/customer-returns/phase-9-copy-${copy}.md`), { force: true }); };
async function reopened(h: Harness): Promise<Engine> {
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  await engine.decide({ review: true });
  return engine;
}

describe("a stop over what Kiln itself found (AC-STOP-02)", () => {
  it("starts a new session told what Kiln found, never the conversation that ended before it", async () => {
    harness = await createHarness({ sessions: [unpushed] });
    const { engine } = harness;
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    const found = (key: string, name: string, kind: StopKind = "selection") => {
      const facts = `Kiln found this in ${name}.`;
      const { stop } = engine.record.phases["1"]!;
      const checks: CheckResult[] = [{ name, passed: false, facts: [facts] }];
      engine.record.phases[key] = { ...structuredClone(engine.record.phases["1"]!), stop: { ...structuredClone(stop!), kind, checks } };
      const offer = key === MERGE_KEY ? stopTerminal(engine, key) : terminalOffer(engine, key)!;
      expect(offer.kind, name).toBe("starts_new");
      const told = readFileSync(join(engine.stateDirectory, "terminal-sessions", `${key}.md`), "utf8");
      expect(told, name).toContain(facts);
      return { told };
    };
    const before = structuredClone(engine.record.phases["1"]!);
    // The session's own unfinished work goes on in its own conversation.
    expect(terminalOffer(engine, "1")).toMatchObject({ kind: "reopens" });
    for (const name of ["Agent selection and readiness", "Codex launch settings", "Whether the activity has started"]) expect(found("1", name).told).toContain("Get phase 1 started");
    for (const name of ["Preparation recovery", "Prepared checkpoint"]) found("1", name, "done_check");
    expect(found("1", "Main checkout", "done_check").told).toContain(engine.record.repository.mainCheckoutPath);
    // One about the conversation itself goes back to it.
    for (const name of ["Recovered conversation", "Grok Build recovery"]) {
      engine.record.phases["1"] = { ...structuredClone(before), stop: { ...structuredClone(before.stop!), checks: [{ name, passed: false, facts: ["Review the saved conversation."] }] } };
      expect(terminalOffer(engine, "1")).toMatchObject({ kind: "reopens" });
    }
    // A finished phase's session ended before there was anything to find, whether or not its folder is still there.
    engine.record.phases["1"] = { ...structuredClone(before), doneAt: new Date().toISOString() };
    const finished = found("1", "Required development delivery verified", "done_check");
    expect(finished.told).toContain("Settle what Kiln found in phase 1");
    engine.record.phases["1"] = before;
    const worktree = `${engine.record.repositories[0]!.name} worktree`;
    expect(found(MERGE_KEY, worktree, "done_check").told).toContain(engine.worktreePath);
    delete engine.record.phases[MERGE_KEY];
  });
});

describe("a phase plan Kiln can't read (AC-STOP-03)", () => {
  it.each(["as its session ends", "as a usage limit ends its session", "as its session resumes"])("stops the whole run %s, above the work, which keeps what it lacks of its own", async when => {
    const h = harness = await createHarness({ sessions: [], engineOptions: STOPPED_AT_A_GATE }), gate = gates(h);
    const resumes = when === "as its session resumes", atLimit = when === "as a usage limit ends its session";
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [...(resumes ? [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }] : breaksPlan), ...(atLimit ? [...unpushed.actions.slice(0, -2), ...refused.actions] : unpushed.actions)] }] }));
    let { engine } = h;
    if (atLimit) await engine.changeSettings({ resumeAfterUsageLimit: false });
    await engine.start({ refinementConfirmed: true });
    if (resumes) {
      await gate.reached("1");
      await engine.stop("sigint");
      for (const one of breaksPlan) writeFileSync(join(engine.worktreePath, one.write.path), one.write.content);
      engine = await reopened(h);
      expect(await engine.start()).toMatchObject({ ok: true });
    }
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined);
    await engine.settled();
    const snapshot = buildSnapshot(engine);
    expect(snapshot.runStops).toEqual([expect.objectContaining({ title: "The phase plan needs fixing" })]);
    expect(snapshot.runStops![0]!.checks.map(check => check.name)).toEqual(["Phase plan reads"]);
    expect(snapshot.runStops![0]!.terminal).toMatchObject({ kind: "starts_new" });
    // Its commits aren't pushed either way, which is its own and stays on its card.
    expect(card(engine, "1").state).toBe("needs_you");
    // Checked again while it still doesn't read, it stays the whole run's.
    await submit(engine, "verify-and-advance");
    expect(buildSnapshot(engine).runStops).toEqual([expect.objectContaining({ title: "The phase plan needs fixing" })]);
    expect(card(engine, "1").stop!.missing!.map(check => check.name)).not.toContain("Phase plan reads");
    // Mended, Check again leaves only the work's own card.
    mendPlan(engine.worktreePath);
    await submit(engine, "verify-and-advance");
    expect(buildSnapshot(engine).runStops).toBeUndefined();
    expect(engine.record.phases["1"]!.stop!.planRead).toBeUndefined();
    expect(card(engine, "1").stop!.missing!.length).toBeGreaterThan(0);
  });

  it("stops the whole run beside a phase that landed it from a folder of its own", async () => {
    const { h, gate, script } = await parallelRun(["None", "None", "1"], { engineOptions: STOPPED_AT_A_GATE });
    const landed = parallelSession("src/1.txt", { close: false, waits: gate.path("1") });
    script({ 1: [{ actions: [...landed.actions.slice(0, 3), ...breaksPlan, ...landed.actions.slice(3)] }], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    gate.open("1");
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.commands.busy);
    const snapshot = buildSnapshot(engine);
    expect(snapshot.runStops).toMatchObject([{ phaseId: "run", title: "The phase plan needs fixing" }]);
    expect(snapshot.work!.map(one => [one.key, one.state])).toEqual([["1", "needs_you"], ["2", "running"]]);
    // Going on without the phase leaves that stop, and the question says so.
    await submit(engine, "verify-and-advance", {}, "1");
    expect(engine.forPhase("1", () => question(engine)).sentence.join(" ")).toContain("Nothing new starts until the phase plan is fixed.");
    gate.open("2");
  });

  it("leaves a repository Kiln can't add on that phase's own card", async () => {
    harness = await createHarness({ files: planOf(["None", "None"], { 1: "**Repositories:** no-such-shop" }), sessions: [] });
    const { engine } = harness;
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    const snapshot = buildSnapshot(engine);
    expect(engine.record.phases["1"]!.stop!.checks.flatMap(check => check.facts).join(" ")).toContain("no-such-shop");
    expect(snapshot.runStops).toBeUndefined();
    expect(snapshot.work!.map(one => [one.key, one.state])).toEqual([["1", "needs_you"]]);
    await submit(engine, "check-again");
    expect(buildSnapshot(engine).runStops).toBeUndefined();
    expect(terminalOffer(engine, "1")!.told).toContain("no-such-shop");
  });
});

describe("a finished phase that stops again while others run (AC-STOP-01, AC-STOP-02)", () => {
  it("has a card and a command of its own", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "None"], { engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [parallelSession("src/1.txt")], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await gate.reached("2");
    await done("1");
    // Its folder and branch are gone by then, so what it was done at is what Kiln checks.
    await waitFor(() => engine.record.phases["1"]!.parallel!.removedAt !== undefined);
    await waitFor(() => !engine.commands.busy);
    engine.record.phases["1"]!.stop = { kind: "done_check", at: new Date().toISOString(), checkedAt: new Date().toISOString(), checks: [{ name: "Required development delivery verified", passed: false, facts: ["Its assessment is of an earlier document."] }] };
    const snapshot = buildSnapshot(engine);
    expect(snapshot.work!.map(one => [one.key, one.state])).toEqual([["1", "needs_you"], ["2", "running"]]);
    expect(terminalOffer(engine, "1", snapshot)).toMatchObject({ kind: "starts_new", told: expect.stringContaining("Its assessment is of an earlier document.") });
    // Check again named for it is its own, and leaves the running phase alone.
    await waitFor(() => engine.phasesTakingAction("verify-and-advance").length > 0);
    expect(engine.phasesTakingAction("verify-and-advance")).toEqual(["1"]);
    expect(await submit(engine, "verify-and-advance", {}, "1")).toMatchObject({ state: "completed", effects: { session: "not_started" } });
    expect(engine.record.phases["1"]!.stop).toBeUndefined();
    expect(buildSnapshot(engine).work!.map(one => [one.key, one.state])).toEqual([["2", "running"]]);
    gate.open("2");
    await engine.settled();
    expect(engine.record.phases["2"]!.doneAt).toBeDefined();
  });
});

describe("the card after a restart (AC-STOP-03)", () => {
  it("says work whose saved conversation is gone is checked and stops, not that it carries on", async () => {
    const { h, gate, script } = await parallelRun(["None", "None"], { engineOptions: STOPPED_AT_A_GATE });
    const waits = (phase: string): ScenarioSession => ({ actions: [{ text: "Reading the phase." }, { touch: `${gate.path(phase)}.here` }, { waitForFile: gate.path(phase) }] });
    script({ 1: [waits("1")], 2: [waits("2")] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await h.engine.stop("sigint");
    const projects = join(h.env.CLAUDE_CONFIG_DIR!, "projects"), gone = h.engine.latestSession("1")!.sessionId;
    for (const file of readdirSync(projects, { recursive: true, encoding: "utf8" })) if (file.endsWith(`${gone}.jsonl`)) rmSync(join(projects, file));
    const engine = await reopened(h);
    expect(buildSnapshot(engine).restart!.rows.map(row => [row.key, row.action, row.then])).toEqual([["1", "resume", "gone"], ["2", "resume", undefined]]);
    expect(await engine.start()).toMatchObject({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined);
    expect(card(engine, "1").state).toBe("needs_you");
  });

  it("carries an interrupted preflight on ahead of a phase waiting for usage, and turning the wait off beside it stops both", async () => {
    const h = harness = await createHarness({ sessions: [], preflight: true, engineOptions: STOPPED_AT_A_GATE }), gate = gates(h);
    const held = (name: string) => [{ touch: `${gate.path(name)}.here` }, { waitForFile: gate.path(name) }];
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [refused], preflightSessions: [preflight("I ran out of time."), preflight("Preflight: ready", held("first")), preflight("Preflight: 1 item needs you\n\n1. AWS access: sign in.", held("second"))] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.record.phases["1"]?.wait !== undefined);
    await h.engine.stop("sigint");
    let engine = await reopened(h);
    await engine.start();
    await engine.settled();
    // Resuming the waiting phase puts another preflight before it, and Kiln is closed while that runs.
    await submit(engine, "resume");
    await gate.reached("first");
    await engine.stop("sigint");
    engine = await reopened(h);
    const key = `preflight-${engine.record.preflight!.activities.at(-1)!.activityId}`;
    expect(buildSnapshot(engine).restart!.rows.map(row => [row.key, row.action, row.then])).toEqual([[key, "resume", undefined], ["1", "wait", "preflight"]]);
    // A billing decision on other work holds it before that, and Resume Kiln doesn't get past it.
    engine.record.billing = { ...engine.record.billing!, hold: { phaseKey: "2a", action: "launch", reason: "Allow separate charges.", at: new Date().toISOString(), observed: structuredClone(engine.billing.view.next!) } as never };
    expect(buildSnapshot(engine).restart!.rows.find(row => row.key === "1")!.then).toBe("billing");
    delete engine.record.billing!.hold;
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("second");
    expect(card(engine, "1").wait).toMatchObject({ heldBy: "preflight", limit: { resetsAt } });
    gate.open("second");
    await waitFor(() => engine.record.phases[key]?.stop !== undefined);
    await engine.settled();
    // The wait becomes a stop with its limit, and neither loses its card (AC-STOP-01, AC-STOP-04).
    expect(await engine.changeSettings({ resumeAfterUsageLimit: false })).toMatchObject({ ok: true });
    await engine.settled();
    const { work } = buildSnapshot(engine);
    expect(work!.map(one => [one.key, one.state])).toEqual([[key, "needs_you"], ["1", "needs_you"]]);
    expect(card(engine, "1")).toMatchObject({ limit: { resetsAt }, stop: { heading: "It ended before the phase was done" } });
    expect(engine.record.phases["1"]!.wait).toBeUndefined();
    // Going on without the phase still leaves the preflight first (AC-WAIVE-02).
    await submit(engine, "verify-and-advance", {}, "1");
    expect(engine.forPhase("1", () => question(engine)).sentence.join(" ")).toContain("Nothing new starts until the preflight is done.");
  });
});

describe("a preflight that never began, ahead of a phase waiting for usage (AC-STOP-03)", () => {
  it("runs, then leaves the phase to its own wait and conversation; one whose conversation is gone ends by what it reported", async () => {
    const h = harness = await createHarness({ sessions: [], preflight: true, engineOptions: STOPPED_AT_A_GATE }), gate = gates(h);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ text: "Reading the phase." }, { write: { path: "src/begun.txt", content: "begun\n" } }, ...refused.actions] }],
      preflightSessions: [preflight("Preflight: ready"), preflight("Preflight: ready", [{ text: "Looking." }, { touch: `${gate.path("held")}.here` }, { waitForFile: gate.path("held") }]), preflight("Preflight: ready")] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.record.phases["1"]?.wait !== undefined);
    await h.engine.stop("sigint");
    const conversation = h.engine.record.phases["1"]!.sessionIds;
    // As Kiln saves one just before its session's launch.
    const allocated = ({ record, stateDirectory }: Engine, id: string): string => {
      const { activities } = record.preflight!, { result: _result, ...last } = activities.at(-1)!;
      void _result;
      activities.push({ ...last, activityId: id, sequence: last.sequence + 1, before: "1", createdAt: new Date().toISOString() });
      record.phases[`preflight-${id}`] = { sessionIds: [], finishedByPerson: false, repositories: {} };
      writePrdRecord(stateDirectory, record);
      return `preflight-${id}`;
    };
    const waitsStill = async (engine: Engine, key: string) => {
      await waitFor(() => engine.record.phases[key]?.doneAt !== undefined);
      await engine.settled();
      expect(engine.record.phases["1"]!.sessionIds).toEqual(conversation);
      expect(engine.record.phases["1"]!.wait).toBeDefined();
    };
    const first = allocated(h.engine, "00000000-0000-4000-8000-000000000001");
    let engine = await reopened(h);
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("held");
    // Closed while it runs, with its conversation gone since.
    await engine.stop("sigint");
    const projects = join(h.env.CLAUDE_CONFIG_DIR!, "projects"), gone = engine.latestSession(first)!.sessionId;
    for (const file of readdirSync(projects, { recursive: true, encoding: "utf8" })) if (file.endsWith(`${gone}.jsonl`)) rmSync(join(projects, file));
    engine = await reopened(h);
    expect(buildSnapshot(engine).restart!.rows.map(row => [row.key, row.action, row.then])).toEqual([[first, "resume", "ended"], ["1", "wait", "preflight"]]);
    expect(await engine.start()).toMatchObject({ ok: true });
    await waitsStill(engine, first);
    // Another that runs to its end straight from the loop.
    await engine.stop("sigint");
    const second = allocated(engine, "00000000-0000-4000-8000-000000000002");
    engine = await reopened(h);
    expect(await engine.start()).toMatchObject({ ok: true });
    await waitsStill(engine, second);
    expect(engine.latestSession(second)!.runs).toHaveLength(1);
  });
});

describe("a requirements stage's usage wait that becomes a stop after a restart (AC-STOP-01)", () => {
  it("says what the stage lacks and which limit ended it", async () => {
    const h = harness = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", sessions: [refused], engineOptions: STOPPED_AT_A_GATE });
    await h.engine.refreshAgents();
    await waitFor(() => buildSnapshot(h.engine).requirements!.plan.status === "failed");
    expect(await h.engine.start()).toMatchObject({ ok: true });
    await waitFor(() => h.engine.waitingPhaseKey() !== undefined);
    const key = h.engine.waitingPhaseKey()!;
    await h.engine.stop("sigint");
    const engine = await reopened(h);
    expect(engine.record.phases[key]!.wait).toBeDefined();
    expect(await engine.changeSettings({ resumeAfterUsageLimit: false })).toMatchObject({ ok: true });
    await engine.start();
    await waitFor(() => engine.record.phases[key]?.stop !== undefined);
    expect(card(engine, key)).toMatchObject({ state: "needs_you", limit: { resetsAt }, stop: { missing: [expect.objectContaining({ facts: ["The agent reached its usage limit."] })] } });
  });
});
