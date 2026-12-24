// What a stop's card says and what going on without a fix really does, in the states a run reaches
// only now and then (Kiln Follow Your Run UI AC-STOP-01 to AC-STOP-05, AC-WAIVE-01, AC-WAIVE-02),
// with scripted sessions over real Git: a check that can't be read, a restart behind a preflight or
// on a phase its session split, and the question's words beside a pause, a hold or other phases.

import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGate } from "../live/gate.js";
import * as auditSnapshots from "../audit/snapshots.js";
import { createHarness, finalPhaseRun, landingSession, waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { drivenRun, gates, LAND, parallelSession } from "../test-support/parallel-run.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { holding } from "../test-support/holds.js";
import type { Engine } from "./engine.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { writePrdRecord, writeSessionRecord } from "../state/records.js";
import { buildSnapshot } from "./snapshot.js";
import { readPhaseWork } from "./stopped-phase.js";

let harness: Harness | undefined;
afterEach(async () => { vi.restoreAllMocks(); await harness?.cleanup(); harness = undefined; });
const waitFor = (condition: () => boolean) => poll(condition, 60_000);
/** Kiln's stop ends a session that waits at a gate sooner than its default half minute. */
const STOPPED_AT_A_GATE = { stopWaitMs: 500 };
const parallelRun: typeof drivenRun = async (...given) => { const made = await drivenRun(...given); harness = made.h; return made; };

let commands = 0;
/** One instruction as a caller sends it, for a phase or for the run, settled. */
async function submit(engine: Engine, action: string, inputs: Record<string, unknown> = {}, phase?: string) {
  const id = `going-on-${++commands}`;
  engine.commands.submit({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView(phase).token, action, inputs, ...(phase ? { phase } : {}) }, "caller", true);
  const receipt = () => engine.commands.all().find(one => one.command_id === id)!;
  await waitFor(() => !["accepted", "in_progress"].includes(receipt().state));
  return receipt();
}
const card = (engine: Engine, key: string) => buildSnapshot(engine).work!.find(one => one.key === key)!;
const question = (engine: Engine) => { const offer = engine.markCompleteOffer(); if (!offer.offered) throw new Error(`Going on not offered: ${offer.reason}`); return offer; };
const noOrigin = (h: Harness, folder = h.engine.worktreePath) => git(h.sandbox, folder, "remote", "set-url", "origin", join(h.sandbox.root, "missing.git"));
/** Closes and commits its work and never pushes it. */
const unpushed: ScenarioSession = { actions: [{ write: { path: "src/intake.txt", content: "intake\n" } }, { close: true }, { commit: "feat: intake" }, { result: "Done; the push is blocked here." }, { exit: 0 }] };
const preflight = (words: string, before: ScenarioSession["actions"] = []): ScenarioSession => ({ actions: [{ skill: "enso-method:build-preflight" }, ...before, { result: words }, { exit: 0 }] });
const RESET = Math.floor(Date.now() / 1000) + 7_200;

describe("a check that can't be read", () => {
  it("leaves the stop its usage limit, its reset and the command for another account (AC-STOP-04)", async () => {
    harness = await createHarness({ sessions: [{ actions: [{ bash: "git remote set-url origin /missing.git" }, { refuse: { rateLimitType: "five_hour", resetsAt: RESET } }, { exit: 1 }] }] });
    const { engine } = harness;
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    // With the refusal as its result, the session's last lines stand in for a message.
    expect(buildSnapshot(engine).needsYou!.lastLines!.length).toBeGreaterThan(0);
    expect(card(engine, "1")).toMatchObject({ state: "needs_you", limit: { resetsAt: new Date(RESET * 1000).toISOString() }, terminal: { also: { command: "claude auth login" } } });
  });

  it("offers going on at a billing hold of a phase that already ran (AC-WAIVE-01)", async () => {
    harness = await createHarness({ sessions: [unpushed, landingSession("src/credit.txt")] });
    const h = harness; const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    h.env.KILN_STANDIN_API_ORG = "test-api-organization"; h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    await submit(engine, "resume");
    await engine.settled();
    expect(engine.record.billing?.hold?.phaseKey).toBe("1");
    noOrigin(h);
    expect(await submit(engine, "verify-and-advance")).toMatchObject({ state: "failed", outcome: "check_unavailable" });
    const offer = question(engine);
    expect(offer).toMatchObject({ label: "Mark phase 1 done anyway", goingOn: { unfinished: expect.stringContaining("missing.git") } });
    expect(card(engine, "1").stop!.goingOn).toMatchObject({ label: "Mark phase 1 done anyway" });
    expect(await submit(engine, "waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
    expect(engine.record.phases["1"]!.doneAt).toBeDefined();
  });

  // Whether the held conversation is free again can be read only on macOS.
  it.skipIf(process.platform !== "darwin")("gives its reason and offers going on for work that is held, and goes on without reading it (AC-WAIVE-01)", async () => {
    harness = await createHarness({ sessions: [unpushed, landingSession("src/credit.txt")] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const session = h.engine.latestSession("1")!;
    h.engine.record.liveControl = holding({ kind: "delivery_recovery", target: readGate(session.runs[0]!.live!.gateDirectory).target, operationId: "op", instructionId: "instruction", requestedAt: "2026-11-08T00:00:00Z", state: "released", observedAt: "2026-11-08T00:00:00Z", reason: "A message may not have arrived." });
    noOrigin(h);
    const checked = await submit(h.engine, "verify-and-advance");
    expect(checked).toMatchObject({ state: "failed", reason: expect.stringContaining("missing.git") });
    const offer = question(h.engine);
    expect(offer.goingOn.unfinished).toContain("missing.git");
    expect(await submit(h.engine, "waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
  });
});

describe("a refused Resume (AC-STOP-01)", () => {
  it("puts what the phase lacks in the question's place when a preflight comes first", async () => {
    const { h, gate, script } = await parallelRun(["None", "None"], { preflight: true, engineOptions: STOPPED_AT_A_GATE });
    const asking = parallelSession("src/2.txt", { land: false });
    asking.actions.splice(-2, 1, { result: "The form saves.\n\n```kiln-question\nCard or store credit?\n```" });
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [asking] }, { preflightSessions: [preflight("I ran out of time."), preflight("Preflight: ready\n\n2 phases.", [{ touch: `${gate.path("check")}.here` }, { waitForFile: gate.path("check") }])] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => h.engine.record.phases["2"]?.stop !== undefined && !h.engine.commands.busy);
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("check");
    await waitFor(() => !engine.commands.busy);
    expect(card(engine, "2").stop).toMatchObject({ question: "Card or store credit?" });
    expect(await submit(engine, "resume", {}, "2")).toMatchObject({ state: "refused", reason: "The preflight comes first. Wait for its result, or settle its stop." });
    const { stop } = card(engine, "2");
    expect(stop!.question).toBeUndefined();
    expect(stop!.missing!.map(one => one.name)).toEqual(["Phase document closed", "Merged back"]);
  });
});

describe("a new session that couldn't start (AC-STOP-01)", () => {
  it("leaves what the pull request's earlier session said last on its card", async () => {
    const said = "The branch has no commits of its own to open a pull request from.";
    const h = harness = await createHarness(finalPhaseRun({ actions: [{ result: said }, { exit: 0 }] }));
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    // The record Kiln keeps of a later launch that ended before its conversation began.
    const failed = structuredClone(h.engine.latestSession("pr")!);
    const at = new Date().toISOString(), [run] = failed.runs;
    Object.assign(failed, { sessionId: "never-began", runs: [run] });
    Object.assign(run!, { startedAt: at, endedAt: at, spawnError: "spawn claude ENOENT" });
    delete failed.initModel; delete failed.firstResponseAt; delete run!.pid; delete run!.result; delete run!.control;
    writeSessionRecord(h.stateDirectory, failed);
    h.engine.record.phases.pr!.sessionIds.push(failed.sessionId);
    writePrdRecord(h.stateDirectory, h.engine.record);
    const engine = h.reopenFromDisk();
    expect(engine.latestSession("pr")!.sessionId).toBe("never-began");
    expect(card(engine, "pr")).toMatchObject({ kind: "pull_request", state: "needs_you", said: { text: said } });
  });
});

describe("after Kiln restarts (AC-STOP-03)", () => {
  it("lists the work an interrupted preflight comes before, with a card of its own", async () => {
    harness = await createHarness({ sessions: [], preflight: true, engineOptions: STOPPED_AT_A_GATE });
    const h = harness, gate = gates(h);
    const held = (name: string) => [{ touch: `${gate.path(name)}.here` }, { waitForFile: gate.path(name) }];
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [...held("1"), ...landingSession().actions] }], preflightSessions: [preflight("I ran out of time."), preflight("Preflight: ready\n\n3 phases.", held("check"))] }));
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await h.engine.stop("sigint");
    let engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("check");
    await engine.stop("sigint");
    engine = h.reopenFromDisk();
    await engine.decide({ review: true });
    const key = `preflight-${engine.record.preflight!.activities.at(-1)!.activityId}`;
    const snapshot = buildSnapshot(engine);
    expect(snapshot.restart!.rows.map(row => [row.key, row.action])).toEqual([[key, "resume"], ["1", "resume"]]);
    expect(snapshot.work!.map(one => [one.key, one.state])).toEqual([[key, "interrupted"], ["1", "interrupted"]]);
  });

  it.each(["is interrupted", "waits for usage"])("names the part a split phase is on when it %s, with its limit (AC-STOP-04)", async how => {
    const { h, gate, script } = await parallelRun(["None"], { engineOptions: STOPPED_AT_A_GATE });
    const parts = [{ id: "1a", slug: "first", title: "First part" }, { id: "1b", slug: "second", title: "Second part" }];
    const start = [{ skill: "enso-method:implement-from-requirements" }, { split: parts }, { commit: "docs: split phase 1" }, LAND];
    script({ 1: [{ actions: how === "is interrupted" ? [...start, { touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }] : [...start, { refuse: { rateLimitType: "five_hour", resetsAt: RESET } }, { exit: 1 }] }] });
    await h.engine.start({ refinementConfirmed: true });
    if (how === "is interrupted") await gate.reached("1"); else await waitFor(() => h.engine.record.phases["1"]?.wait !== undefined);
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    const snapshot = buildSnapshot(engine);
    expect(engine.judgedId("1")).toBe("1a");
    expect(snapshot.restart!.rows[0]).toMatchObject({ key: "1a", circle: "1a", action: how === "is interrupted" ? "resume" : "wait" });
    expect(snapshot.journey!.marker.words).toBe(how === "waits for usage" ? "Ready to resume · phase 1a" : "Ready to resume · phases 1a and 1b");
    expect(snapshot.work![0]).toMatchObject({ key: "1a", state: how === "is interrupted" ? "interrupted" : "waiting" });
    if (how === "waits for usage") {
      const resetsAt = new Date(RESET * 1000).toISOString();
      expect(snapshot.restart!.rows[0]!.limit).toMatchObject({ limit: { resetsAt } });
      expect(snapshot.work![0]!.wait).toMatchObject({ limit: { resetsAt }, heldBy: "restart" });
    }
  });
});

describe("an audit Kiln can't get ready, stopped on the one before it (AC-WAIVE-01, AC-WAIVE-02)", () => {
  it("says the test audit is passed over, not that the finished audit is done, and its command settles that", { timeout: 180_000 }, async () => {
    harness = await createHarness({ folder: "proof", auditCycles: true, sessions: [], files: {
      "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
      "technical-design.md": "# Design\nExport value from value.mjs.\n",
      "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
      "value.mjs": "export const value = () => 42;\n",
    } });
    const h = harness;
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [], auditSessions: [{ actions: [{ result: "Audit ended without a report." }, { exit: 0 }] }] }));
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify"));
    await h.engine.settled();
    const first = question(h.engine);
    const unreadable = "Kiln could not read the work snapshot: git ls-tree failed.";
    const real = auditSnapshots.captureSnapshot;
    // The delivery audit still finishes; only the next audit's own reading fails.
    vi.spyOn(auditSnapshots, "captureSnapshot").mockImplementation(async (...given) => h.engine.record.waivers?.length ? Promise.reject(new Error(unreadable)) : real(...given));
    expect(await submit(h.engine, "waive-and-advance", { check_run_id: first.checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
    await h.engine.settled();
    const key = h.engine.stoppedPhaseKey()!;
    expect(h.engine.record.phases[key]!.doneAt).toBeDefined();
    await h.engine.checkAgain();
    await h.engine.settled();
    const offer = question(h.engine);
    expect(offer.label).toBe("Carry on without fixing it");
    expect(offer.sentence).toContain("Kiln counts the test audit as passed without running it, and can’t tell what it would have found.");
    expect(offer.sentence.at(-1)).toBe("Kiln then opens the final pull request.");
    // Its card names the audit held up, not the finished one, and what is wrong rather than an agent's settings.
    expect(card(h.engine, key).stop).toMatchObject({ heading: "The test audit hasn’t started", lines: [expect.stringContaining("Kiln couldn’t get it ready")], missing: [{ facts: [expect.stringContaining("git ls-tree failed")] }] });
    const terminal = terminalOffer(h.engine, key)!;
    expect(terminal).toMatchObject({ kind: "starts_new", command: expect.stringContaining("Kiln could not get the test audit ready.") });
    expect(terminal.told).toContain("Get the test audit ready");
  });
});

describe("what the question says Kiln does next (AC-WAIVE-02)", () => {
  /** A phase that stops on what it didn't push, checked again. */
  async function stopped(sessions = [unpushed], before?: (engine: Engine) => unknown) {
    harness = await createHarness({ sessions });
    await before?.(harness.engine);
    await harness.engine.start({ refinementConfirmed: true });
    await harness.engine.settled();
    await harness.engine.checkAgain(recoveryRequest(harness.engine, "verify"));
    await harness.engine.settled();
    return harness.engine;
  }

  it("names the documents a plan problem leaves out, found by the phase's own check, and never says a done phase is built", async () => {
    const h = harness = await createHarness({ sessions: [unpushed] });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const folder = join(h.engine.worktreePath, "docs/prds/customer-returns");
    for (const [id, name] of [["1", "phase-1-second-copy.md"], ["3", "phase-3-second-copy.md"]] as const) writeFileSync(join(folder, name), `# Phase ${id}: A second copy\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone.\n`);
    expect(readdirSync(folder)).toContain("phase-3-second-copy.md");
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify"));
    await h.engine.settled();
    const said = question(h.engine).sentence.join("\n");
    expect(said).toMatch(/Kiln leaves phase-1-\S+ out\. Kiln then counts phase 1 as done and doesn’t build it again\./);
    expect(said).toMatch(/Kiln builds phase 3 from phase-3-\S+ and leaves phase-3-\S+ out\./);
    // One done by now isn't built again from either document.
    h.engine.record.phases["3"] = { sessionIds: [], finishedByPerson: false, repositories: {}, doneAt: new Date().toISOString() };
    expect(question(h.engine).sentence.join("\n")).toMatch(/Kiln leaves phase-3-\S+ out\. Phase 3 is already done, so Kiln doesn’t build it again\./);
  });

  it("says a pause already set starts nothing new", async () => {
    const engine = await stopped();
    engine.record.pause = { ...engine.record.pause, activeSince: new Date().toISOString() };
    expect(question(engine).sentence).toEqual(expect.arrayContaining(["Phases 2b and 3 will start from phase 1’s work as it is now.", "The run is set to pause, so nothing new starts until you resume it."]));
    delete engine.record.pause.activeSince;
    // One asked for that takes hold at this phase, and an exit after the current step hold it too.
    Object.assign(engine.record.pause, { requestedAt: new Date().toISOString(), requestedFor: "1" });
    expect(question(engine).sentence).toContain("The run is set to pause, so nothing new starts until you resume it.");
    delete engine.record.pause.requestedAt; delete engine.record.pause.requestedFor;
    engine.holdForHomeExit();
    expect(question(engine).sentence).toContain("Kiln is set to exit after the current step, so nothing new starts until you open it again.");
  });

  it("says which phases carry on, wait for the person, or start in the place this one leaves, and counts only its own commits", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "None", "None", "None"], { atMost: 2 });
    const { engine } = h;
    const stops = (file: string): ScenarioSession => parallelSession(file, { close: false });
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [{ actions: [...stops("src/2.txt").actions.slice(0, 1), { touch: `${gate.path("2")}.here` }, { waitForFile: gate.path("2") }, ...stops("src/2.txt").actions.slice(1)] }], 3: [parallelSession("src/3.txt", { waits: gate.path("3") })], 4: [parallelSession("src/4.txt", { waits: gate.path("4") })] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    gate.open("1");
    await done("1");
    await gate.reached("3");
    // Phase 2 lands after phase 1, whose commit came into its branch with the feature branch.
    gate.open("2");
    await waitFor(() => engine.record.phases["2"]?.stop !== undefined && !engine.commands.busy);
    await submit(engine, "verify-and-advance", {}, "2");
    const beside = engine.markCompleteOffer();
    expect(beside.offered && beside.goingOn.phase).toMatchObject({ commits: 0, place: "merged_back" });
    expect(beside.offered && beside.sentence.at(-1)).toBe("The other phases in progress carry on. Kiln then starts phase 4.");
    // Read again whenever the phase is looked at, so a read may still be under way.
    const work = await engine.refreshStoppedWork("2");
    expect(work && !("unknown" in work) && work.repositories.flatMap(one => one.commits.map(commit => commit.subject))).toEqual(["feat: src/2.txt"]);
    // A phase that needs the person doesn't carry on, and beside a stop of the whole run nothing starts.
    engine.record.phases["3"]!.stop = structuredClone(engine.record.phases["2"]!.stop!);
    expect(card(engine, "2").stop!.goingOn!.sentence.at(-1)).toBe("Kiln then starts phase 4.");
    delete engine.record.phases["3"]!.stop;
    engine.record.billing = { ...engine.record.billing!, hold: { phaseKey: "3", action: "launch", reason: "Allow separate charges.", at: new Date().toISOString(), observed: structuredClone(engine.billing.view.next!) } as never };
    expect(card(engine, "2").stop!.goingOn!.sentence.at(-1)).toBe("The other phases in progress carry on. Nothing new starts until billing is decided. Kiln then starts phase 4.");
    delete engine.record.billing!.hold;
    const { stop } = engine.record.phases["2"]!;
    engine.record.phases.run = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { ...stop!, kind: "plan", checks: [{ name: "Phase plan reads", passed: false, facts: ["Two documents."] }] } };
    expect(card(engine, "2").stop!.goingOn!.sentence.at(-1)).toContain("Nothing new starts until the phase plan is fixed.");
    delete engine.record.phases.run;
    gate.open("3"); gate.open("4");
  });

  it("keeps a phase's own landed commits once a phase that landed on top of them is done", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "None", "2"], { atMost: 2 });
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { close: false })] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => engine.record.phases["2"]?.stop !== undefined && !engine.commands.busy);
    gate.open("1");
    await done("1");
    await submit(engine, "verify-and-advance", {}, "2");
    // Read again whenever the phase is looked at, so a read may still be under way.
    const work = await engine.refreshStoppedWork("2");
    expect(work && !("unknown" in work) && work.repositories.flatMap(one => one.commits.map(commit => commit.subject))).toEqual(["feat: src/2.txt"]);
    expect(engine.workspaceAtStop("2")).toMatchObject({ merged: "all" });
    const { goingOn } = card(engine, "2").stop!;
    expect(goingOn!.sentence).toEqual(expect.arrayContaining(["Phase 3 starts from phase 2’s work as it is now.", "That work is merged back into the feature branch."]));
  });

  it("keeps what a phase landed when its branch then takes in a phase rebased onto it", async () => {
    const sandbox = (harness = await createHarness({ sessions: [] })).sandbox, repo = harness.repository;
    const commit = (branch: string, subject: string) => { git(sandbox, repo, "checkout", "-q", branch); git(sandbox, repo, "commit", "-q", "--allow-empty", "-m", subject); };
    const context = { git: "git", env: sandbox.env };
    git(sandbox, repo, "checkout", "-q", "-b", "phase-2");
    const startCommit = git(sandbox, repo, "rev-parse", "HEAD").trim();
    git(sandbox, repo, "branch", "phase-1");
    const read = async () => { const work = await readPhaseWork(context, [{ name: "acme-shop", worktreePath: repo, baseBranch: "none", startCommit, others: [{ tip: "phase-1", startCommit, built: true }] }], "phase-2"); return "unknown" in work ? work.unknown : work.repositories[0]!.commits.map(one => one.subject); };
    commit("phase-2", "feat: two");
    git(sandbox, repo, "checkout", "-q", "phase-1"); git(sandbox, repo, "reset", "-q", "--hard", "phase-2");
    commit("phase-1", "feat: one");
    git(sandbox, repo, "checkout", "-q", "phase-2");
    expect(await read()).toEqual(["feat: two"]);
    git(sandbox, repo, "merge", "-q", "--ff-only", "phase-1");
    expect(await read()).toEqual(["feat: two"]);
    commit("phase-2", "feat: two again");
    expect(await read()).toEqual(["feat: two again", "feat: two"]);
  });

  it("names every interrupted phase that goes on after the preflight it reopened with, and never says one waits for the person", async () => {
    const { h, gate, script } = await parallelRun(["None", "None"], { preflight: true, atMost: 2, engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [{ actions: [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }] }], 2: [{ actions: [{ touch: `${gate.path("2")}.here` }, { waitForFile: gate.path("2") }] }] }, { preflightSessions: [preflight("I ran out of time."), preflight("Preflight: 1 item needs you\n\n1. Sign in to npm.")] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await h.engine.stop("sigint");
    // The first one gave no verdict, so another comes before the interrupted phases.
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    expect(await engine.start()).toMatchObject({ ok: true });
    await waitFor(() => engine.preflightBeside !== undefined && engine.record.phases[engine.preflightBeside]?.stop !== undefined && !engine.commands.busy);
    expect(question(engine).sentence).toEqual(["Phases 1 and 2 resume with the items as they are, and the Preflight row shows it was marked done without them settled."]);
    // Only the one Kiln picks up again is named, not the one the preflight came before.
    engine.record.phases["1"]!.stop = structuredClone(engine.record.phases[engine.preflightBeside!]!.stop!);
    expect(question(engine).sentence[0]).toMatch(/^Phase 2 resumes with the items as they are/);
    delete engine.record.phases["1"]!.stop;
    // Stopped before it began instead.
    const { stop } = engine.record.phases[engine.preflightBeside!]!;
    Object.assign(stop!, { kind: "selection", checks: [{ name: "Preflight started", passed: false, facts: ["It couldn’t start."] }], run: { ...stop!.run!, origin: "recheck", askedBy: "person", finished: true } });
    expect(question(engine).sentence.at(-1)).toContain("Kiln then resumes phases 1 and 2.");
    expect(question(engine).sentence.join(" ")).not.toContain("wait for you");
  });

  it("names every phase that starts together after a preflight, and that Kiln stops again on its items after a safety check", async () => {
    const { h, script } = await parallelRun(["None", "None", "1"], { preflight: true });
    script({}, { preflightSessions: [preflight("Preflight: 1 item needs you\n\n1. Sign in to npm.")] });
    // `kiln run` passes Start the plan Documents found showed, which Start saves; the harness's engine has none.
    const read = readPlanAt(h.repository, "docs/prds/customer-returns");
    if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(question(h.engine).sentence).toEqual(["Phases 1 and 2 start with the items as they are, and the Preflight row shows it was marked done without them settled."]);
    // The heading over its card names both too (Kiln Follow Your Run UI AC-PARALLEL-02).
    expect(buildSnapshot(h.engine).workHeading!.next).toBe("Phases 1 and 2 start when it is done");
    // Stopped by its process-safety check instead, checked again, with the same report still to read.
    const { stop } = h.engine.record.phases[h.engine.stoppedPhaseKey()!]!;
    Object.assign(stop!, { kind: "done_check", checks: [{ name: "Preflight ended safely", passed: false, facts: ["A process is still running."] }], run: { ...stop!.run!, origin: "recheck", askedBy: "person", finished: true } });
    expect(question(h.engine).sentence).toEqual(["Kiln passes over one check: Preflight ended safely.", "Kiln then reads the preflight’s report, which lists one item for you, and stops again for it."]);
  });
});

describe("a delivered run's question (AC-WAIVE-02)", () => {
  it("says Kiln merges the pull request by itself when it is set to", async () => {
    harness = await createHarness(finalPhaseRun({ actions: [{ result: "I couldn't open it." }, { exit: 0 }] }));
    const { engine } = harness;
    expect(await engine.changeSettings({ autoMerge: true })).toMatchObject({ ok: true });
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    await submit(engine, "check-again");
    // With no pull request open there is nothing to merge.
    expect(question(engine).sentence.at(-1)).toBe("The run then completes.");
    // With one open and another check failing there is.
    engine.record.phases.pr!.stop!.checks = [{ name: "Pull request open", passed: true, facts: ["#218"] }, { name: "Current completion audits", passed: false, facts: ["The test audit is out of date."] }];
    expect(question(engine).sentence.at(-1)).toBe("The run then completes, and Kiln merges the pull request by itself.");
    // Every branch is merged already, so none was opened.
    engine.record.pullRequests = [];
    expect(question(engine).sentence.at(-1)).toBe("The run then completes.");
  });
});
