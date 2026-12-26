// What a stop's card says and what going on without a fix really does, in the states a run reaches
// only now and then (Kiln Follow Your Run UI AC-STOP-01 to AC-STOP-05, AC-WAIVE-01, AC-WAIVE-02),
// with scripted sessions over real Git: a check that can't be read, a restart behind a preflight or
// on a phase its session split, and the question's words beside a pause, a hold or other phases.

import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGate } from "../live/gate.js";
import * as ledger from "../audit/person-items.js";
import * as auditSnapshots from "../audit/snapshots.js";
import { AuditStore } from "../audit/storage.js";
import { createHarness, finalPhaseRun, landingSession, pullRequestSession, waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { prdWithClosedPhases } from "../test-support/fixture-documents.js";
import { git } from "../test-support/git-repositories.js";
import { drivenRun, gates, LAND, parallelSession, planOf } from "../test-support/parallel-run.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { card, preflight, question, submit, unpushed } from "../test-support/stopped-run.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { holding } from "../test-support/holds.js";
import { readWork } from "../control/private-state.js";
import { statusProjection } from "../control/projection.js";
import { terminalText } from "../control/terminal-facts.js";
import { stateRoot } from "../state/state-files.js";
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

/** What `kiln status --json` answers for this run while its Kiln is open. */
const statusOf = (h: Harness, engine: Engine) => statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine);
const noOrigin = (h: Harness, folder = h.engine.worktreePath) => git(h.sandbox, folder, "remote", "set-url", "origin", join(h.sandbox.root, "missing.git"));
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

  it.each(["ended at a limit", "was left by a Kiln that was killed", "ended with a question"])("says what is missing or asked, and which limit ended it, for a session that %s while its last message may not have arrived (AC-STOP-01, AC-STOP-04)", async how => {
    const asked = "Should a refund go to the card or to store credit?";
    const h = harness = await createHarness({ sessions: [{ actions: how === "ended with a question" ? [{ result: `The form saves.\n\n\`\`\`kiln-question\n${asked}\n\`\`\`` }, { exit: 0 }] : [{ refuse: { rateLimitType: "five_hour", resetsAt: RESET } }, { exit: 1 }] }] });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.record.phases["1"]?.wait !== undefined || h.engine.record.phases["1"]?.stop !== undefined);
    await h.engine.stop("sigint");
    // As the end of the session leaves it when Kiln can't tell whether the message arrived: held, with nothing judged.
    const engine = h.reopenFromDisk();
    const session = engine.latestSession("1")!;
    if (how.includes("killed")) { delete session.runs[0]!.endedAt; writeSessionRecord(h.stateDirectory, session); }
    delete engine.record.phases["1"]!.wait; delete engine.record.phases["1"]!.stop;
    engine.record.liveControl = holding({ kind: "delivery_recovery", target: { activityKey: "1", sessionId: session.sessionId, attemptId: "missing", providerSessionId: session.sessionId }, operationId: "op", instructionId: "instruction", requestedAt: "2026-11-08T00:00:00Z", state: "pending", observedAt: "2026-11-08T00:00:00Z", reason: "Message delivery is uncertain." } as never);
    await engine.reconcileTakeover();
    expect(engine.record.phases["1"]!.stop).toMatchObject({ checks: [] });
    await engine.decide({ review: true });
    await engine.settled();
    const { stop, limit } = card(engine, "1");
    expect(engine.record.phases["1"]!.stop!.checks.filter(check => !check.passed).map(check => check.name)).toContain("Phase doc closed");
    if (how === "ended with a question") {
      // What it asked stands in the list's place.
      expect(stop).toMatchObject({ question: asked });
      expect(stop!.missing).toBeUndefined();
      expect(limit).toBeUndefined();
    } else {
      expect(stop!.missing!.map(one => one.name)).toContain("Phase document closed");
      expect(limit).toMatchObject({ resetsAt: new Date(RESET * 1000).toISOString() });
    }
    // The person still decides about the message, so nothing waits or goes on by itself.
    expect(engine.record.phases["1"]!.wait).toBeUndefined();
    expect(engine.latestSession("1")!.runs).toHaveLength(1);
    delete engine.record.liveControl;
  });

  it("starts a new session told what Kiln found for a phase that already ran and whose own folder can't be made ready (AC-STOP-02)", async () => {
    const { h, own, script } = await parallelRun(["None"], { engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [parallelSession("src/1.txt", { land: false })] });
    const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.commands.busy);
    git(h.sandbox, h.repository, "worktree", "remove", "--force", own("1"));
    // Its branch is open somewhere else, so git won't give the folder back.
    git(h.sandbox, h.repository, "worktree", "add", "-q", join(h.sandbox.root, "elsewhere"), "wt/customer-returns-phase-1");
    await submit(engine, "resume", {}, "1");
    await engine.settled();
    const offer = terminalOffer(engine, "1")!;
    expect(offer).toMatchObject({ kind: "starts_new", line: expect.stringContaining("already knows the problem") });
    expect(offer.told).toContain(`The folder it is built in: ${own("1")}`);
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

describe("Check again tests what stopped Kiln (AC-WAIVE-01)", () => {
  it("tries a repository again for a phase that isn't the first open one, also once the plan's problem was passed over", async () => {
    const { h, gate, script } = await parallelRun(["None", "None"], { files: planOf(["None", "None"], { 2: "**Repositories:** no-such-shop" }), engineOptions: STOPPED_AT_A_GATE });
    const first = parallelSession("src/1.txt", { waits: gate.path("1") });
    // Its work leaves two documents for one phase, which is the plan's own problem.
    first.actions.splice(-4, 0, ...["a", "b"].map(copy => ({ write: { path: `docs/prds/customer-returns/phase-9-copy-${copy}.md`, content: "# Phase 9: A copy\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone\n" } })));
    script({ 1: [first], 2: [parallelSession("src/2.txt")] });
    const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => engine.record.phases["2"]?.stop !== undefined && !engine.commands.busy);
    const facts = () => engine.record.phases["2"]?.stop?.checks.flatMap(check => check.facts).join(" ") ?? "";
    const again = async () => {
      const before = engine.record.phases["2"]!.stop!.run!.id;
      await submit(engine, "check-again", {}, "2");
      const { stop } = engine.record.phases["2"]!;
      expect(stop!.run!.id).not.toBe(before);
      expect(facts()).toContain("no-such-shop");
      expect(card(engine, "2").stop!.goingOn).toMatchObject({ label: "Carry on without fixing it" });
    };
    await again();
    gate.open("1");
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined);
    await submit(engine, "check-again", {}, "2");
    expect(facts()).toContain("phase-9-copy-");
    // The plan is the whole run's, so it stands above the phases too, and passing over it on the phase settles both (AC-STOP-03).
    expect(buildSnapshot(engine).runStops).toMatchObject([{ phaseId: "run", title: "The phase plan needs fixing" }]);
    const offer = engine.forPhase("2", () => question(engine));
    expect(offer.label).toBe("Carry on without fixing it");
    // So the question doesn't say that stop still holds the run.
    expect(offer.sentence.join(" ")).not.toContain("Nothing new starts");
    await submit(engine, "waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" }, "2");
    await waitFor(() => facts().includes("no-such-shop") && !engine.commands.busy);
    expect(engine.record.waivers!.flatMap(waiver => waiver.items.map(item => item.check))).toContain("Phase plan reads");
    expect(buildSnapshot(engine).runStops).toBeUndefined();
    await again();
  });

  it("tries the phase's own folder again until it can be made", async () => {
    const { h, gate, script, own } = await parallelRun(["None", "None"], { engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt")] });
    mkdirSync(own("2"), { recursive: true });
    writeFileSync(join(own("2"), "someone-elses.txt"), "kept\n");
    const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => engine.record.phases["2"]?.stop !== undefined && !engine.commands.busy);
    await submit(engine, "check-again", {}, "2");
    expect(engine.record.phases["2"]!.stop!.checks.find(check => check.name === "Phase workspace ready")).toMatchObject({ passed: false });
    expect(card(engine, "2").stop!.goingOn).toMatchObject({ label: "Mark phase 2 done anyway" });
    rmSync(own("2"), { recursive: true });
    await submit(engine, "check-again", {}, "2");
    await waitFor(() => engine.record.phases["2"]?.doneAt !== undefined);
    gate.open("1");
    await engine.settled();
  });

  it("looks for the method's entry skill again at a requirements stage that couldn't start without it", async () => {
    const h = harness = await createHarness({ sourceBrief: "# Count boxes\n", sessions: [{ actions: [{ result: "Not finished." }, { exit: 0 }] }] });
    const entry = join(h.env.CLAUDE_CONFIG_DIR!, "skills", "using-the-enso-method");
    renameSync(entry, `${entry}-away`);
    const { engine } = h;
    await engine.start();
    await engine.settled();
    const key = engine.stoppedPhaseKey()!;
    const names = () => engine.record.phases[key]!.stop!.checks.filter(check => !check.passed).map(check => check.name);
    expect(names()).toEqual(["Installed Enso Method"]);
    await submit(engine, "check-again");
    expect(names()).toContain("Installed Enso Method");
    expect(question(engine).label).toBe("Mark Next requirements stage done anyway");
    renameSync(`${entry}-away`, entry);
    await submit(engine, "check-again");
    await engine.settled();
    expect(h.claudeCalls()).toHaveLength(1);
  });
});

describe("work that ran and then can't start again (AC-WAIVE-01)", () => {
  it("is judged by Check again too, so the choice comes and is taken", async () => {
    harness = await createHarness({ sessions: [unpushed, landingSession("src/credit.txt")] });
    const { engine } = harness;
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    vi.spyOn(engine as unknown as { selectionIssue(key?: string): string | undefined }, "selectionIssue").mockImplementation(key => key === "1" ? "The agent isn’t ready." : undefined);
    // As the launch of another session for it leaves it.
    Object.assign(engine.record.phases["1"]!.stop!, { kind: "selection", checks: [{ name: "Agent selection and readiness", passed: false, facts: ["The agent isn’t ready."] }] });
    // The new session is told what kept this one from starting, which the conversation before it never was (AC-STOP-02).
    expect(terminalOffer(engine, "1")).toMatchObject({ kind: "starts_new", told: expect.stringContaining("The agent isn’t ready.") });
    await submit(engine, "check-again");
    expect(engine.record.phases["1"]!.stop!.checks.filter(check => !check.passed).map(check => check.name)).toEqual(["Agent selection and readiness", "Pushed"]);
    const offer = question(engine);
    expect(offer.label).toBe("Mark phase 1 done anyway");
    expect(await submit(engine, "waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
    expect(engine.record.phases["1"]).toMatchObject({ doneAt: expect.any(String) });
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
    Object.assign(run!, { startedAt: at, endedAt: at, handoff: "not_started", launchTry: 3, spawnError: { code: "ENOENT", message: "spawn claude ENOENT" } });
    delete failed.initModel; delete failed.firstResponseAt; delete run!.pid; delete run!.result; delete run!.control;
    writeSessionRecord(h.stateDirectory, failed);
    h.engine.record.phases.pr!.sessionIds.push(failed.sessionId);
    writePrdRecord(h.stateDirectory, h.engine.record);
    const engine = h.reopenFromDisk();
    expect(engine.latestSession("pr")!.sessionId).toBe("never-began");
    expect(card(engine, "pr")).toMatchObject({ kind: "pull_request", state: "needs_you", said: { text: said } });
  });

  it.each([["ended with a message", [{ result: "I stopped." }, { exit: 0 }]], ["said nothing", [{ bash: "echo looking" }, { exit: 1 }]]])("keeps the session that ran before a stop over the agent on the work's own page, one that %s, whose last lines show when it said nothing (AC-SESSION-01, AC-NOW-01)", async (how, actions) => {
    const h = harness = await createHarness(finalPhaseRun({ actions }));
    const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    const ran = engine.latestSession("pr")!;
    // The stop a session that couldn't be launched over its agent leaves.
    (engine as unknown as { recordStop(key: string, kind: string, checks: unknown[]): void }).recordStop("pr", "selection", [{ name: "Agent selection and readiness", passed: false, facts: ["The agent isn’t ready."] }]);
    expect(buildSnapshot(engine).needsYou).toMatchObject({ ranBefore: { sessionId: ran.sessionId, model: ran.modelDisplayName, startedAt: ran.runs[0]!.startedAt } });
    expect(card(engine, "pr").session).toBe(true);
    const lines = buildSnapshot(engine).needsYou!.lastLines?.map(line => line.text).join(" ");
    if (how === "said nothing") expect(lines).toContain("echo looking");
    else expect(lines).toBeUndefined();
  });
});

describe("after Kiln restarts (AC-STOP-03)", () => {
  it("lists the work an interrupted preflight comes before, with a card of its own", async () => {
    harness = await createHarness({ sessions: [], preflight: true, engineOptions: STOPPED_AT_A_GATE });
    const h = harness, gate = gates(h);
    const held = (name: string) => [{ touch: `${gate.path(name)}.here` }, { waitForFile: gate.path(name) }];
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [...held("1"), ...landingSession().actions] }], preflightSessions: [preflight("I ran out of time."), preflight("Preflight: 1 item needs you\n\n1. AWS access: sign in.", held("check")), preflight("Preflight: 1 item needs you\n\n1. AWS access: sign in.")] }));
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await h.engine.stop("sigint");
    let engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("check");
    await waitFor(() => !!engine.current?.processRunning);
    // Resume Kiln is pressed: the preflight runs, and the phase it comes before keeps its card (AC-NOW-02).
    const running = buildSnapshot(engine);
    expect(running.work!.map(one => [one.kind, one.state, one.heldBy])).toEqual([["preflight", "running", undefined], ["phase", "interrupted", "preflight"]]);
    expect(running.header).toMatchObject({ words: "Running preflight" });
    // Asked to leave meanwhile, the run ends at the preflight, and that comes first.
    engine.holdForHomeExit();
    expect(card(engine, "1")).toMatchObject({ state: "interrupted", heldBy: "exit" });
    engine.liftExitHold("home");
    await engine.stop("sigint");
    engine = h.reopenFromDisk();
    await engine.decide({ review: true });
    const key = `preflight-${engine.record.preflight!.activities.at(-1)!.activityId}`;
    const snapshot = buildSnapshot(engine);
    expect(snapshot.restart!.rows.map(row => [row.key, row.action])).toEqual([[key, "resume"], ["1", "resume"]]);
    expect(snapshot.work!.map(one => [one.key, one.state])).toEqual([[key, "interrupted"], ["1", "interrupted"]]);
    // Each has its own command, also from a terminal (AC-CLI-01).
    const status = statusOf(h, engine);
    expect(status).toMatchObject({ preflight_in_progress: { key, terminal_command: { command: expect.stringContaining(engine.latestSession(key)!.sessionId) } }, phases_in_progress: [{ phase_id: "1", header_state: "interrupted", terminal_command: { command: expect.stringContaining(engine.latestSession("1")!.sessionId) } }] });
    expect(terminalText(status)).toMatch(/In a terminal, the preflight [^]*In a terminal, phase 1 /);
    expect(await engine.start()).toMatchObject({ ok: true });
    gate.open("check");
    await waitFor(() => engine.record.phases[key]?.stop !== undefined);
    await engine.settled();
    // Stopped on what it found, the preflight still holds the phase back.
    const stopped = buildSnapshot(engine);
    expect(stopped.work!.map(one => [one.key, one.state, one.heldBy])).toEqual([[key, "needs_you", undefined], ["1", "interrupted", "preflight"]]);
    expect(stopped.sessionTerminals?.["1"]).toBeUndefined();
  });

  it("keeps the card of a phase that waits for usage beside the preflight that runs or stops ahead of it, and says what it waits for (AC-STOP-04)", async () => {
    harness = await createHarness({ sessions: [], preflight: true, engineOptions: STOPPED_AT_A_GATE });
    const h = harness, gate = gates(h);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ refuse: { rateLimitType: "five_hour", resetsAt: RESET } }, { exit: 1 }] }], preflightSessions: [preflight("I ran out of time."), preflight("Preflight: 1 item needs you\n\n1. AWS access: sign in.", [{ touch: `${gate.path("check")}.here` }, { waitForFile: gate.path("check") }])] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.record.phases["1"]?.wait !== undefined);
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    expect(card(engine, "1").wait).toMatchObject({ heldBy: "restart" });
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    expect(card(engine, "1").wait).toMatchObject({ resumeNow: true });
    // The home screen exits after this step, and the preflight comes first once the wait is over.
    engine.holdForHomeExit();
    expect(card(engine, "1")).toMatchObject({ wait: { resumeNow: false, heldBy: "exit" }, terminal: { kind: "signs_in", lead: expect.stringMatching(/, and it goes on once you keep Kiln open/) } });
    await submit(engine, "resume");
    await waitFor(() => engine.heldForExit);
    engine.liftExitHold("home");
    await gate.reached("check");
    await waitFor(() => !!engine.current?.processRunning);
    const both = () => { const { work, feature } = buildSnapshot(engine); return { feature: feature.state, work: work!.map(one => [one.kind, one.state, one.wait?.heldBy]) }; };
    expect(both()).toEqual({ feature: "implementing", work: [["preflight", "running", undefined], ["phase", "waiting", "preflight"]] });
    gate.open("check");
    await waitFor(() => engine.stoppedPhaseKey() !== undefined);
    await engine.settled();
    expect(both()).toEqual({ feature: "needs_you", work: [["preflight", "needs_you", undefined], ["phase", "waiting", "preflight"]] });
    expect(card(engine, "1")).toMatchObject({ wait: { limit: { resetsAt: new Date(RESET * 1000).toISOString() } }, terminal: { command: "claude auth login", lead: expect.stringMatching(/, and it goes on once the preflight is done/) } });
    // Nothing runs, so the first preflight, which is over, gives its conversation (AC-SESSION-03).
    expect(buildSnapshot(engine).sessionTerminals![`preflight-${engine.record.preflight!.activities[0]!.activityId}`]).toMatchObject({ kind: "reopens" });
  });

  it.each(["is interrupted", "waits for usage"])("names the part a split phase is on when it %s, with its limit (AC-STOP-04)", async how => {
    const { h, gate, script } = await parallelRun(["None"], { engineOptions: STOPPED_AT_A_GATE });
    const parts = [{ id: "1a", slug: "first", title: "First part" }, { id: "1b", slug: "second", title: "Second part" }];
    const start = [{ skill: "enso-method:implement-from-requirements" }, { split: parts }, { commit: "docs: split phase 1" }, LAND];
    script({ 1: [{ actions: how === "is interrupted" ? [...start, { touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }] : [...start, { refuse: { rateLimitType: "five_hour", resetsAt: RESET } }, { exit: 1 }] }] });
    await h.engine.start({ refinementConfirmed: true });
    if (how === "is interrupted") await gate.reached("1"); else {
      await waitFor(() => h.engine.record.phases["1"]?.wait !== undefined);
      // The home screen exits once nothing runs, so a phase in a folder of its own doesn't go on by itself.
      h.engine.holdForHomeExit();
      expect(card(h.engine, "1a").wait).toMatchObject({ resumeNow: false, heldBy: "exit" });
      h.engine.liftExitHold("home");
      expect(card(h.engine, "1a").wait).toMatchObject({ resumeNow: true });
    }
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
    // As another session for it that couldn't start leaves it: its own completion is still judged, so it can be gone on past (AC-WAIVE-01).
    const audited = h.engine.stoppedPhaseKey()!;
    const unready = vi.spyOn(h.engine as unknown as { selectionIssue(key?: string): string | undefined }, "selectionIssue").mockImplementation(key => key === audited ? "The agent isn’t ready." : undefined);
    Object.assign(h.engine.record.phases[audited]!.stop!, { kind: "selection", checks: [{ name: "Agent selection and readiness", passed: false, facts: ["The agent isn’t ready."] }] });
    await submit(h.engine, "check-again");
    expect(h.engine.record.phases[audited]!.stop!.checks.filter(check => !check.passed).length).toBeGreaterThan(1);
    const first = question(h.engine);
    const unreadable = "Kiln could not read the work snapshot: git ls-tree failed.";
    const real = auditSnapshots.captureSnapshot;
    // The delivery audit still finishes; only the next audit's own reading fails.
    vi.spyOn(auditSnapshots, "captureSnapshot").mockImplementation(async (...given) => h.engine.record.waivers?.length ? Promise.reject(new Error(unreadable)) : real(...given));
    expect(await submit(h.engine, "waive-and-advance", { check_run_id: first.checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
    unready.mockRestore();
    await h.engine.settled();
    const key = h.engine.stoppedPhaseKey()!;
    expect(h.engine.record.phases[key]!.doneAt).toBeDefined();
    await h.engine.checkAgain();
    await h.engine.settled();
    const offer = question(h.engine);
    expect(offer.label).toBe("Carry on without fixing it");
    expect(offer.sentence).toContain("Kiln counts the test audit as passed without running it, and can’t tell what it would have found.");
    expect(offer.sentence.at(-1)).toBe("Kiln then opens the final pull request.");
    // A blocker an audit before it listed holds the run there.
    const listed = vi.spyOn(ledger, "personItems").mockReturnValue({ outstanding: [{ id: "item-1", kind: "blocker", problem: "No key.", action: "Add it.", listedBy: "Delivery audit", listedByActivityId: "a" }], settled: [] } as never);
    expect(question(h.engine).sentence.at(-1)).toBe("Kiln then stops for the blocker or question still open for you, before the final pull request.");
    listed.mockRestore();
    // Its card names the audit held up, not the finished one, and what is wrong rather than an agent's settings.
    expect(card(h.engine, key).stop).toMatchObject({ heading: "The test audit hasn’t started", lines: [expect.stringContaining("Kiln couldn’t get it ready")], missing: [{ facts: [expect.stringContaining("git ls-tree failed")] }] });
    const terminal = terminalOffer(h.engine, key)!;
    expect(terminal).toMatchObject({ kind: "starts_new", command: expect.stringContaining("Kiln could not get the test audit ready.") });
    expect(terminal.told).toContain("Get the test audit ready");
    // Gone on past, the same problem never stops the run again, though the work still can't be read.
    expect(await submit(h.engine, "waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" })).toMatchObject({ outcome: "continued" });
    await h.engine.settled();
    const { activities } = h.engine.record.completionAudits!;
    expect(activities.map(one => [one.kind, one.sessionIds.length, h.engine.record.phases[`audit-${one.activityId}`]!.doneAt !== undefined])).toEqual([["delivery_audit", 1, true], ["test_audit", 0, true]]);
    expect(Object.values(h.engine.record.phases).some(facts => facts.stop?.checks.some(check => !check.passed && check.name === "Audit scheduling and readiness"))).toBe(false);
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
    // One done by now isn't built again from either document, unless its own is open again.
    h.engine.record.phases["3"] = { sessionIds: [], finishedByPerson: false, repositories: {}, doneAt: new Date().toISOString() };
    expect(question(h.engine).sentence.join("\n")).toMatch(/Kiln builds phase 3 from phase-3-\S+ and leaves phase-3-\S+ out\./);
    const third = join(folder, "phase-3-returns-dashboard.md");
    writeFileSync(third, readFileSync(third, "utf8").replace(/^(# .*\n)/, "$1\n**Closed:** 2026-10-24\n"));
    expect(question(h.engine).sentence.join("\n")).toMatch(/Kiln leaves phase-3-\S+ out\. Phase 3 is already done, so Kiln doesn’t build it again\./);
  });

  it("goes by the documents Kiln could read when the plan is what is passed over, not by the plan as it last read", async () => {
    const engine = await stopped();
    expect(question(engine).nextActivity).toMatchObject({ key: "2b" });
    const folder = join(engine.worktreePath, "docs/prds/customer-returns");
    // Phase 2b's document is gone since, and two documents for one phase keep the plan from reading.
    rmSync(join(folder, readdirSync(folder).find(name => name.startsWith("phase-2b-"))!));
    writeFileSync(join(folder, "phase-3-second-copy.md"), "# Phase 3: A second copy\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone.\n");
    await submit(engine, "verify-and-advance");
    const offer = question(engine);
    expect(offer.nextActivity).toMatchObject({ key: "3" });
    expect(offer.sentence.join("\n")).not.toMatch(/[Pp]hase 2b (will )?starts?/);
    expect(offer.sentence.join("\n")).toMatch(/[Pp]hase 3/);
  });

  it("says a done phase whose document is open again is built again", async () => {
    const engine = await stopped();
    engine.record.phases["1"]!.doneAt = new Date().toISOString();
    expect(question(engine).sentence).not.toContain("Phase 1’s document is open again, so Kiln builds it again.");
    const folder = join(engine.worktreePath, "docs/prds/customer-returns"), own = join(folder, readdirSync(folder).find(name => name.startsWith("phase-1-"))!);
    writeFileSync(own, readFileSync(own, "utf8").replace(/^\*\*Closed:.*\n/m, ""));
    expect(question(engine).sentence).toContain("Phase 1’s document is open again, so Kiln builds it again.");
  });

  it("says a pause already set starts nothing new", async () => {
    const engine = await stopped();
    engine.record.pause = { ...engine.record.pause, activeSince: new Date().toISOString() };
    expect(question(engine).sentence).toEqual(expect.arrayContaining(["Phase 2b will start from phase 1’s work as it is now.", "The run is set to pause, so nothing new starts until you resume it."]));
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
    // One the run's Pause now lets finish carries on too; one that waits for usage under that pause doesn't.
    engine.record.liveControl = { version: 2, revision: 1, holds: {}, run: { operationId: "op", instructionId: "pause", requestedAt: new Date().toISOString(), held: [], finishing: [{ phase: "3", reason: "On Codex." }] } };
    expect(buildSnapshot(engine).work!.find(one => one.key === "3")!.state).toBe("pausing");
    expect(card(engine, "2").stop!.goingOn!.sentence.at(-1)).toMatch(/^The other phases in progress carry on\./);
    delete engine.record.liveControl;
    // A phase that needs the person doesn't carry on, and beside a stop of the whole run nothing starts.
    engine.record.phases["3"]!.stop = structuredClone(engine.record.phases["2"]!.stop!);
    expect(card(engine, "2").stop!.goingOn!.sentence.at(-1)).toBe("Phase 3 still waits for you. Kiln then starts phase 4.");
    delete engine.record.phases["3"]!.stop;
    engine.record.billing = { ...engine.record.billing!, hold: { phaseKey: "3", action: "launch", reason: "Allow separate charges.", at: new Date().toISOString(), observed: structuredClone(engine.billing.view.next!) } as never };
    expect(card(engine, "2").stop!.goingOn!.sentence.at(-1)).toBe("The other phases in progress carry on. Nothing new starts until billing is decided. Kiln then starts phase 4.");
    // A billing hold only because the account couldn't be read waits for no decision: Kiln reads it again by itself (AC-STOP-03).
    Object.assign(engine.record.billing!.hold!.observed, { agentId: "claude_code", route: "unknown", spending: undefined, diagnostics: ["inspection_timeout"] });
    const unread = buildSnapshot(engine);
    expect(unread.runStops).toMatchObject([{ title: "Kiln couldn’t check your Claude Code account", accountCheckFailed: true }]);
    expect(unread.runStopLine).toMatch(/^Nothing new starts until Kiln can check it\. Kiln keeps trying and carries on by itself\./);
    expect(unread.journey!.marker.words).toBe("Waiting · your Claude Code account couldn’t be checked");
    expect(unread.phases.find(one => one.id === "4")!.waits).toEqual({ reason: "run_held", hold: "account" });
    expect(card(engine, "2").stop!.goingOn!.sentence.at(-1)).toContain("Nothing new starts until Kiln can check your Claude Code account.");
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
    let engine = h.reopenFromDisk();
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
    // Closed and opened once more, the card says that stop still holds them both (AC-STOP-03).
    await engine.stop("sigint");
    engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await engine.decide({ review: true });
    expect(buildSnapshot(engine).restart!.rows.map(row => [row.key, row.then])).toEqual([["1", "preflight"], ["2", "preflight"]]);
  });

  it("names every phase that starts together after a preflight, and that Kiln stops again on its items after a safety check", async () => {
    const { h, gate, script } = await parallelRun(["None", "None", "1"], { preflight: true });
    script(Object.fromEntries(["1", "2", "3"].map(id => [id, [parallelSession(`src/${id}.txt`, id === "3" ? {} : { waits: gate.path(id) })]])), { preflightSessions: [preflight("Preflight: 1 item needs you\n\n1. Sign in to npm.")] });
    // `kiln run` passes Start the plan Documents found showed, which Start saves; the harness's engine has none.
    const read = readPlanAt(h.repository, "docs/prds/customer-returns");
    if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(question(h.engine).sentence).toEqual(["Phases 1 and 2 start with the items as they are, and the Preflight row shows it was marked done without them settled."]);
    // The heading over its card names both too (Kiln Follow Your Run UI AC-PARALLEL-02).
    expect(buildSnapshot(h.engine).workHeading!.next).toBe("Phases 1 and 2 start when it is done");
    // Each phase it holds says so, and none is next (Kiln Follow Your Run UI AC-PLAN-03).
    const rows = () => buildSnapshot(h.engine).plan!.sections[1]!.rows.filter(row => row.kind === "phase").map(row => [row.key, row.state, row.waits]);
    expect(rows()).toEqual([["1", "planned", "After the preflight, which needs you"], ["2", "planned", "After the preflight, which needs you"], ["3", "planned", "After phase 1"]]);
    const asStopped = structuredClone(h.engine.record.phases[h.engine.stoppedPhaseKey()!]!.stop!);
    // Stopped by its process-safety check instead, checked again, with the same report still to read.
    const { stop } = h.engine.record.phases[h.engine.stoppedPhaseKey()!]!;
    Object.assign(stop!, { kind: "done_check", checks: [{ name: "Preflight ended safely", passed: false, facts: ["A process is still running."] }], run: { ...stop!.run!, origin: "recheck", askedBy: "person", finished: true } });
    expect(question(h.engine).sentence).toEqual(["Kiln passes over one check: Preflight ended safely.", "Kiln then reads the preflight’s report, which lists one item for you, and stops again for it."]);
    // Checked again and ready, it holds nothing: phases 1 and 2 start together, and phase 3 after them.
    Object.assign(stop!, asStopped);
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true });
    await gate.reached("1", "2");
    expect(rows()).toEqual([["1", "running", undefined], ["2", "running", undefined], ["3", "planned", "After phase 1"]]);
    gate.open("1"); gate.open("2");
    await h.engine.settled();
    expect(rows()).toEqual(["1", "2", "3"].map(id => [id, "done", undefined]));
  });
});

describe("a final pull request that was never opened (AC-WAIVE-01, AC-WAIVE-02)", () => {
  it("says Kiln couldn't finish checking when GitHub can't be read, and goes on past that", async () => {
    harness = await createHarness(finalPhaseRun());
    const { engine } = harness;
    // Its launch stops on the agent, and GitHub's own answer is an error.
    vi.spyOn(engine as unknown as { selectionIssue(key?: string): string | undefined }, "selectionIssue").mockImplementation(key => key === "pr" ? "The agent isn’t ready." : undefined);
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    expect(engine.stoppedPhaseKey()).toBe("pr");
    expect(engine.record.phases.pr!.sessionIds).toEqual([]);
    // Read, GitHub has none, because no session ever ran to open one.
    await submit(engine, "check-again");
    expect(question(engine).sentence).toContain("There is no pull request, because its session never ran.");
    writeFileSync(harness.ghStatePath, "not json");
    expect(await submit(engine, "check-again")).toMatchObject({ outcome: "check_unavailable" });
    const offer = question(engine);
    expect(offer.sentence[0]).toMatch(/^Kiln couldn’t finish checking: ./);
    expect(offer.sentence).toContain("Kiln couldn’t confirm the pull request, and the run completes without one confirmed.");
    expect(await submit(engine, "waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });
});

describe("a preflight that couldn't start once every phase is built (AC-WAIVE-02)", () => {
  it("names the step the run is really at", async () => {
    harness = await createHarness({ files: prdWithClosedPhases("phase-1-return-intake.md", "phase-2b-store-credit.md", "phase-3-returns-dashboard.md"), sessions: [pullRequestSession()], preflight: true });
    const { engine } = harness;
    vi.spyOn(engine as unknown as { selectionIssue(key?: string): string | undefined }, "selectionIssue").mockImplementation(key => key?.startsWith("preflight") ? "The agent isn’t ready." : undefined);
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    await submit(engine, "check-again");
    expect(engine.stoppedPhaseKey()).toMatch(/^preflight/);
    expect(question(engine).sentence.at(-1)).toBe("Kiln then runs the delivery audit.");
    // With that audit done, the test audit is what is left.
    const at = new Date().toISOString();
    const passed = new AuditStore(engine.stateDirectory).put({ kind: "audit_waiver", activityId: "done", report: "none", countedOutcome: "passed" });
    engine.record.completionAudits!.activities.push({ activityId: "done", sequence: 1, kind: "delivery_audit", round: 1, continuationIndex: 1, createdAt: at, sessionIds: [], reportPath: "report.json", attempts: [], snapshots: [], waivedResult: passed });
    engine.record.phases["audit-done"] = { sessionIds: [], finishedByPerson: false, repositories: {}, doneAt: at };
    expect(question(engine).sentence.at(-1)).toBe("Kiln then runs the test audit.");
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
    engine.holdForHomeExit();
    expect(question(engine).sentence.at(-1)).toBe("The run then completes, and Kiln merges the pull request by itself once it stays open or you open it again.");
    engine.liftExitHold("home");
    // Every branch is merged already, so none was opened.
    engine.record.pullRequests = [];
    expect(question(engine).sentence.at(-1)).toBe("The run then completes.");
  });
});
