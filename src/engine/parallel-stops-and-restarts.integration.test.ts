// What one phase's stop holds up in a parallel run (Kiln Parallel Phases AC-STOP-01, AC-AUDIT-01),
// with scripted sessions over real git: a phase waiting for usage, a stop of the whole run, a
// billing approval on top of it, and a restart with one Resume Kiln for every phase in progress.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor as poll, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { drivenRun, FEATURE, homeItem, LAND, parallelSession } from "../test-support/parallel-run.js";
import { cacheSnapshot, parallelFacts, PLANNED_CONTROLS, statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { runKilnCommand } from "../kiln-command.js";
import { terminalColors } from "../terminal-output.js";
import { formatDecisionLine, whereItStands } from "../underway-output.js";
import { stopWaitingFor } from "../test-support/held-instruction.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { startLocalServer } from "../server/local-server.js";
import type { Receipt } from "../control/commands.js";
import { Engine } from "./engine.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { headerLine } from "./run-words.js";
import { buildSnapshot } from "./snapshot.js";
import { readBaseline } from "./plan-reconciliation.js";
import { parallelStatusText } from "../control/client.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { reviewCodexFixtureWarning, writeSettings } from "../test-support/model-choices.js";
import { saidWorking } from "../test-support/working-marks.js";
import { tagText } from "../../view/src/lib/accounts.js";

let harness: Harness | undefined; let release: (() => void) | undefined; let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { release?.(); release = undefined; await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });
const parallelRun: typeof drivenRun = async (...given) => { const made = await drivenRun(...given); harness = made.h; return made; };

/** Several phases share the machine with the suite's other runs, so each wait is given a minute. */
const waitFor = (condition: () => boolean) => poll(condition, 60_000);
/** Kiln's stop ends a session that waits at a gate sooner than its default half minute. */
const STOPPED_AT_A_GATE = { stopWaitMs: 500 };
const landed: ScenarioSession = { actions: [LAND, { result: "Landed." }, { exit: 0 }] };
const wholePhase = (id: string): ScenarioSession => ({ actions: [{ write: { path: `src/${id}.txt`, content: "work\n" } }, { close: true }, { commit: `feat: ${id}` }, LAND, { result: "Landed." }, { exit: 0 }] });

let commands = 0;
/** One instruction as a caller sends it, for a phase or for the run, settled. */
async function submit(engine: Engine, action: string, phase?: string, inputs: Record<string, unknown> = {}): Promise<Pick<Receipt, "state" | "outcome" | "reason">> {
  const id = `stops-${++commands}`;
  engine.commands.submit({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView(phase).token, action, inputs, ...(phase ? { phase } : {}) }, "caller", true);
  const receipt = () => engine.commands.all().find(one => one.command_id === id)!;
  await waitFor(() => !["accepted", "in_progress"].includes(receipt().state));
  return receipt();
}

const states = (engine: Engine) => Object.fromEntries(buildSnapshot(engine).inProgress?.map(one => [one.key, one.state]) ?? []);

/** The run's billing approval given for the account it now finds, which launches nothing. */
async function approveBilling(engine: Engine) {
  await engine.refreshBilling();
  await waitFor(() => !engine.readers.claude_code.state.pending);
  const next = engine.billing.view.next!;
  await engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: next.readingId, kind: next.spending?.charges[0]?.required ?? "paid", approved: true });
}

/** Real time moved forward by `to`, with a reader of the account's usage the test answers. */
function usage() {
  let offset = 0;
  const now = () => new Date(Date.now() + offset);
  const claude = new ScriptedClaude(now);
  const reset = Math.floor(now().getTime() / 1000) + 3_600;
  // Every reading Kiln asks for is answered: the account is full from the first refusal until its reset.
  let full = false;
  const answering = setInterval(() => { if (claude.waiting) claude.deliver(signedIn([full && now().getTime() < reset * 1000 ? usageRow("session", 100, new Date(reset * 1000).toISOString()) : usageRow("session", 12)])); }, 10);
  release = () => clearInterval(answering);
  return { claude, now, reset, fill: () => { full = true; }, to: (ms: number) => { offset += ms - now().getTime(); }, options: { claude, now } };
}

describe("going on from a phase in its own folder (Kiln Follow Your Run UI AC-WAIVE-02)", () => {
  it("says uncommitted files stay in that folder though its commits are merged back", async () => {
    const { h, script } = await parallelRun(["None"]);
    const { engine } = h;
    const left = parallelSession("src/1.txt");
    left.actions.splice(left.actions.indexOf(LAND) + 1, 0, { write: { path: "src/late.txt", content: "late\n" } });
    script({ 1: [left] });
    await engine.start({ refinementConfirmed: true });
    await engine.settled();
    expect(await engine.checkAgain(recoveryRequest(engine, "verify"))).toMatchObject({ ok: true });
    await engine.settled();
    const offer = engine.markCompleteOffer();
    expect(offer.offered && offer.sentence).toEqual([
      "Kiln passes over one check: Everything committed.", "Part of phase 1’s work is merged back into the feature branch.",
      "The rest stays in phase 1’s own folder and will be missing from the final pull request (1 uncommitted file).",
      "To finish it instead, resume phase 1.", expect.any(String),
    ]);
  });
});

describe("a phase waiting for usage", () => {
  it("keeps its place while the phase beside it lands, holds back one that would start on the same account, and goes on at its reset under a Pause after", async () => {
    const account = usage();
    const { h, gate, script, doing, done } = await parallelRun(["None", "None", "None", "None", "None"], { atMost: 3, engineOptions: account.options });
    const { engine } = h;
    const refused = (id: string): ScenarioSession => ({ actions: [{ touch: `${gate.path(id)}.here` }, { waitForFile: gate.path(id) }, { write: { path: `src/${id}.txt`, content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] });
    script({ 1: [refused("1"), wholePhase("1")], 3: [refused("3"), wholePhase("3")], ...Object.fromEntries(["2", "4"].map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]])), 5: [parallelSession("src/5.txt")] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2", "3");
    account.fill(); gate.open("1");
    await waitFor(() => engine.record.phases["1"]?.wait !== undefined);
    await waitFor(() => states(engine)["1"] === "waiting");
    expect(states(engine)).toEqual({ 1: "waiting", 2: "working", 3: "working" });
    // Phase 1's card holds its own wait, the limit its refusal named; the phases beside it hold none (AC-PAGE-01). Running ranks over Waiting for usage (AC-PAGE-03).
    const beside = buildSnapshot(engine);
    expect(beside.inProgress!.map(one => one.waiting?.phaseId)).toEqual(["1", undefined, undefined]);
    expect(beside.inProgress![0]!.waiting).toMatchObject({ sessionId: engine.latestSession("1")!.sessionId, since: engine.record.phases["1"]!.wait!.since, limit: { resetsAt: new Date(account.reset * 1000).toISOString() } });
    expect(beside.parallelHeader!.state).toEqual({ kind: "running", phases: ["2", "3"], inProgress: 3 });
    // Another that reaches the same limit waits as well.
    gate.open("3");
    await waitFor(() => states(engine)["3"] === "waiting");
    expect(states(engine)).toEqual({ 1: "waiting", 2: "working", 3: "waiting" });
    expect(buildSnapshot(engine).inProgress![0]!.resumeHeldBy).toBeUndefined();

    // Phase 2 lands and frees a place. Phase 4 would start on the account at its limit, so it waits for it too.
    gate.open("2"); await done("2");
    await waitFor(() => engine.record.phases["2"]!.parallel!.removedAt !== undefined);
    expect(doing()).toEqual(["1", "3"]);
    expect(h.claudeCalls()).toHaveLength(3);
    expect(engine.record.phases["4"]).toBeUndefined();
    // The home screen's line and the terminal say what the header says: the phases waiting, and In parallel's additions (AC-PAGE-03).
    const words = "Waiting for usage · Phases 1 and 3 · up to 3 at once · nothing else can start yet";
    expect(await homeItem(h)).toMatchObject({ state: { kind: "usage_limit", words, resetsAt: new Date(account.reset * 1000).toISOString() } });
    expect(whereItStands(engine)).toBe(words.charAt(0).toLowerCase() + words.slice(1));
    // Status reports each waiting phase as today's report for one waiting phase (AC-CLI-01).
    const waitingReport = parallelFacts(engine.record, buildSnapshot(engine), engine, "customer-returns").phases_in_progress as { phase_id: string; usage_wait: { since: string; session_id: string; resume_held_by: string | null } | null; activity: { session_id: string } }[];
    expect(waitingReport.map(one => [one.phase_id, one.usage_wait?.since, one.usage_wait?.session_id, one.activity.session_id, one.usage_wait?.resume_held_by])).toEqual(["1", "3"].map(id => [id, engine.record.phases[id]!.wait!.since, engine.latestSession(id)!.sessionId, engine.latestSession(id)!.sessionId, null]));
    // With the controller disconnected, each waiting phase's limit is the cached one, marked so, as today's report marks it.
    cacheSnapshot(engine, buildSnapshot(engine));
    const cachedReport = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), undefined).phases_in_progress as { usage_wait: { limit: { allowancesObservation?: { state: string } } } | null }[];
    expect(cachedReport.filter(entry => entry.usage_wait)).toHaveLength(2);
    for (const one of cachedReport.filter(entry => entry.usage_wait)) expect(one.usage_wait!.limit.allowancesObservation?.state).not.toBe("current");

    expect(await submit(engine, "request-pause")).toMatchObject({ state: "completed" });
    // Until it takes effect, the phase that can start waits for the pause after the phases in progress (AC-PAGE-04).
    const row4 = () => buildSnapshot(engine).phases.find(row => row.id === "4")?.waits;
    expect(row4()).toEqual({ reason: "run_held", hold: "pause_after" });
    // Both phases' usage waits withhold neither the After choice nor its Cancel, on the run's card too (AC-STOP-02). Cancel withdraws the request, and Phase 4 no longer waits for it.
    expect(engine.controlView().controls.find(one => one.name === "cancel-pause")).toMatchObject({ available: true });
    expect(buildSnapshot(engine).pause).toMatchObject({ pending: true, after: { available: true } });
    expect(await submit(engine, "cancel-pause")).toMatchObject({ state: "completed" });
    expect(engine.record.pause.requestedAt).toBeUndefined();
    expect(row4()?.reason).not.toBe("run_held");
    expect(await submit(engine, "request-pause")).toMatchObject({ state: "completed" });
    expect(row4()).toEqual({ reason: "run_held", hold: "pause_after" });
    // The reset passes while an instruction is being applied: the pass after it settles takes the wait up.
    const applying = submit(engine, "settings", undefined, { keep_awake: false });
    expect(engine.commands.busy).toBe(true);
    account.to(account.reset * 1000 + 61_000);
    void account.claude.refreshAccount();
    expect(await applying).toMatchObject({ state: "completed" });
    await done("1"); await done("3");
    for (const id of ["1", "3"]) expect(engine.latestSession(id)!.runs.map(run => run.cause)).toEqual(["launch", "limit_resume"]);
    // The request held only the phase that hadn't started, and has become the pause.
    await engine.settled();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(h.claudeCalls()).toHaveLength(5);
    // Taken effect, it is the pause in force that holds it.
    expect(row4()).toEqual({ reason: "run_held", hold: "pause" });
    // Both phases that will start together are named, not only the first (Kiln Follow Your Run UI AC-PARALLEL-02).
    expect(buildSnapshot(engine).workHeading).toEqual({ heading: "Nothing is running", next: "Phases 4 and 5 start when you resume" });
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("4"); gate.open("4");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });

  it("becomes a stop with its limit when Resume after a usage limit is turned off, each of several alike (Kiln Follow Your Run UI AC-STOP-04)", async () => {
    const account = usage();
    const { h, gate, script } = await parallelRun(["None", "None"], { engineOptions: account.options });
    let { engine } = h;
    const refused = (id: string): ScenarioSession => ({ actions: [{ touch: `${gate.path(id)}.here` }, { waitForFile: gate.path(id) }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] });
    script({ 1: [refused("1")], 2: [refused("2")] });
    // Kiln's last line in the terminal names every phase in progress, as the header does (Kiln Follow Your Run UI AC-JOURNEY-04).
    const lastLine = () => { const { text, grey } = (engine as unknown as { describeStop(): { text: string; grey?: string } }).describeStop(); return `${text} ${grey ?? ""}`; };
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    expect(lastLine()).toBe("Interrupted phases 1 and 2. Their sessions and uncommitted work are kept.");
    account.fill(); gate.open("1"); gate.open("2");
    await waitFor(() => ["1", "2"].every(id => states(engine)[id] === "waiting"));
    expect(lastLine()).toBe("Kiln stopped while phases 1 and 2 waited for usage. kiln run checks them and waits again.");
    // Reopened, the run waits for Resume Kiln, not for usage, on every surface (Kiln Follow Your Run UI AC-JOURNEY-04).
    await engine.stop("sigint");
    engine = h.reopenFromDisk();
    const decision = await engine.decide({ review: true });
    const reopened = buildSnapshot(engine);
    expect([reopened.header!.words, headerLine(reopened)]).toEqual(["Interrupted", expect.objectContaining({ label: "Interrupted", subject: "Phases 1 and 2" })]);
    expect(formatDecisionLine(decision, engine, terminalColors({}, {}))).toBe("● Interrupted. Press Resume Kiln on its page to go on, or use kiln run <path> --resume on the next launch.");
    expect((await homeItem(h, engine)).state!.words).toMatch(/^Interrupted/);
    expect(await submit(engine, "settings", undefined, { resume_after_usage_limit: false })).toMatchObject({ state: "completed" });
    const snapshot = buildSnapshot(engine);
    expect(states(engine)).toEqual({ 1: "needs_you", 2: "needs_you" });
    expect(["1", "2"].map(id => engine.record.phases[id]!.wait)).toEqual([undefined, undefined]);
    expect(lastLine()).toBe("Kiln stopped. Phases 1 and 2 still need you; kiln run checks them again.");
    for (const card of snapshot.work!) {
      expect(card.stop).toMatchObject({ resume: true });
      expect(card.limit).toMatchObject({ resetsAt: new Date(account.reset * 1000).toISOString() });
      expect(card.terminal).toMatchObject({ kind: "reopens", also: { command: "claude auth login", lead: expect.stringContaining("then press Resume") } });
    }
  });

  it("holds a phase that waits for it until it is done, though a place is free (AC-STOP-01)", async () => {
    const account = usage();
    const { h, gate, script, done } = await parallelRun(["None", "1", "None"], { atMost: 3, engineOptions: account.options });
    const { engine } = h;
    script({
      1: [{ actions: [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }, { write: { path: "src/1.txt", content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] }, wholePhase("1")],
      2: [wholePhase("2")],
      3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "3");
    account.fill(); gate.open("1");
    await waitFor(() => states(engine)["1"] === "waiting");
    await new Promise(resolve => setTimeout(resolve, 500));
    // A place is free, but Phase 2 waits for Phase 1, which is waiting for usage: it doesn't start.
    expect(states(engine)).toEqual({ 1: "waiting", 3: "working" });
    expect(engine.record.phases["2"]).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(buildSnapshot(engine).phases.find(row => row.id === "2")!.waits).toEqual({ reason: "after", phases: ["1"], stopped: { phase: "1", state: "waiting" } });
    // At the reset Phase 1 goes on and lands; only then does Phase 2 start.
    account.to(account.reset * 1000 + 61_000);
    void account.claude.refreshAccount();
    await done("1"); await done("2");
    expect(Date.parse(engine.latestSession("2")!.runs[0]!.startedAt)).toBeGreaterThanOrEqual(Date.parse(engine.record.phases["1"]!.doneAt!));
    gate.open("3");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });

  it("doesn't resume by itself at its reset while another phase's billing approval is pending, and resumes once it is given (AC-PAGE-01)", async () => {
    const account = usage();
    const { h, gate, script, done } = await parallelRun(["None", "None"], { engineOptions: account.options });
    const { engine } = h;
    script({
      1: [{ actions: [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }, { write: { path: "src/1.txt", content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] }, wholePhase("1")],
      2: [parallelSession("src/2.txt", { land: false }), landed],
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => engine.record.phases["2"]?.stop !== undefined);
    account.fill(); gate.open("1");
    await waitFor(() => states(engine)["1"] === "waiting");
    // Phase 2's Resume meets a changed account: its billing approval is pending.
    h.env.KILN_STANDIN_API_ORG = "test-api-organization"; h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    await submit(engine, "resume", "2");
    await waitFor(() => engine.record.billing?.hold?.phaseKey === "2");
    const waitingCard = () => buildSnapshot(engine).inProgress!.find(one => one.key === "1")!;
    expect(waitingCard().resumeHeldBy).toEqual({ reason: "billing", activityKey: "2" });

    // Phase 1's reset passes, and a fresh reading shows usage left: the pending approval still holds its resume.
    account.to(account.reset * 1000 + 61_000);
    await account.claude.refreshAccount();
    await engine.settled();
    await new Promise(resolve => setTimeout(resolve, 1_000));
    expect(states(engine)["1"]).toBe("waiting");
    expect(engine.latestSession("1")!.runs).toHaveLength(1);
    expect(waitingCard().resumeHeldBy).toEqual({ reason: "billing", activityKey: "2" });
    expect(h.claudeCalls()).toHaveLength(2);

    // Approved and checked again, the hold lifts: Phase 1 resumes its conversation and lands, and so does Phase 2.
    await approveBilling(engine);
    expect(await submit(engine, "verify-and-advance", "2")).toMatchObject({ state: "completed" });
    await done("1"); await done("2");
    expect(engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "limit_resume"]);
  });

  it("lets a phase that would launch on another account start in the place a landed phase frees, while it still waits (AC-STOP-01)", async () => {
    const account = usage();
    const { h, gate, script, done } = await parallelRun(["None", "None", "None"], { engineOptions: account.options });
    // Codex's stand-in, whose session stays at work, for the phase the person puts on Codex.
    codex = codexWorkFixture();
    Object.assign(h.tools, { codex: codex.options.executable });
    codex.configureEnvironment(h.env);
    codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } }, hang: true });
    h.engine.close();
    const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
    const engine = h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, onTerminal: event => h.events.push(event), ...account.options });
    await engine.refreshAgents();
    await waitFor(() => !engine.readers.claude_code.state.pending && !engine.readers.codex.state.pending);
    await reviewCodexFixtureWarning(engine, h.env);
    await engine.refreshBilling();
    script({
      1: [{ actions: [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }, { write: { path: "src/1.txt", content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] }, wholePhase("1")],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    // Both places held, the person puts Phase 3 on Codex.
    expect(await engine.changeModel({ phase: "3" }, { agentId: "codex", model: "gpt-6.1-sol", effort: "low" })).toMatchObject({ ok: true });
    account.fill(); gate.open("1");
    await waitFor(() => states(engine)["1"] === "waiting");
    // Phase 1 waiting keeps its place beside Phase 2's, though Phase 3 would start on another account.
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(engine.record.phases["3"]).toBeUndefined();
    expect(buildSnapshot(engine).phases.find(row => row.id === "3")!.waits).toEqual({ reason: "no_place" });

    // Phase 2 lands. Phase 3 would start on Codex, not on the account at its limit, so it takes the free place while Phase 1 still waits.
    gate.open("2"); await done("2");
    await waitFor(() => engine.latestSession("3") !== undefined && states(engine)["3"] === "working");
    expect(engine.latestSession("3")).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol" });
    expect(Date.parse(engine.latestSession("3")!.createdAt)).toBeGreaterThanOrEqual(Date.parse(engine.record.phases["2"]!.doneAt!));
    expect(states(engine)).toEqual({ 1: "waiting", 3: "working" });
    expect(engine.latestSession("1")!.runs).toHaveLength(1);
    expect(h.claudeCalls()).toHaveLength(2);
  });

  it("that stopped instead, with Resume after a usage limit off, holds back the next phase on that account only until the reset; an exit then starts nothing in a place that comes free", async () => {
    const account = usage();
    const { h, gate, script, doing, done } = await parallelRun(["None", "None", "None", "None"], { engineOptions: account.options });
    const { engine } = h;
    expect(await engine.changeSettings({ resumeAfterUsageLimit: false })).toMatchObject({ ok: true });
    script({
      1: [{ actions: [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }, { write: { path: "src/1.txt", content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] }, wholePhase("1")],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })], 3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
      4: [parallelSession("src/4.txt")],
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    account.fill(); gate.open("1");
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined);
    gate.open("2"); await done("2");
    await engine.settled();
    expect(doing()).toEqual(["1"]);
    expect(h.claudeCalls()).toHaveLength(2);
    // Nobody acts on Phase 1, and nothing else happens in the run: Kiln's own timer brings the pass once the reset has passed.
    account.to(account.reset * 1000 - 1_000);
    expect(await submit(engine, "settings", undefined, { keep_awake: false })).toMatchObject({ state: "completed" });
    expect(doing()).toEqual(["1"]);
    await gate.reached("3");
    expect(states(engine)).toEqual({ 1: "needs_you", 3: "working" });

    // An exit after the current step waits for the phase at work, and starts nothing in the place it leaves.
    engine.holdForHomeExit();
    expect([engine.heldForExit, engine.exitView().working]).toEqual([false, true]);
    gate.open("3"); await done("3");
    await waitFor(() => engine.heldForExit);
    expect(engine.exitView().working).toBe(false);
    expect(doing()).toEqual(["1"]);
    engine.liftExitHold("home");
    await done("4");
  });

  // Kiln Run It Again AC-HOLD-03: a phase that only the limit holds back is one Kiln would start by itself.
  it("starts nothing at its reset after Stop waiting, which leaves it and the phase its limit held back for Resume Kiln", async () => {
    const account = usage();
    const { h, gate, script, done } = await parallelRun(["None", "None", "None"], { engineOptions: account.options });
    const { engine } = h;
    script({
      1: [{ actions: [{ touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") }, { write: { path: "src/1.txt", content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] }, wholePhase("1")],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })], 3: [parallelSession("src/3.txt")],
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    account.fill(); gate.open("1");
    await waitFor(() => states(engine)["1"] === "waiting");
    gate.open("2"); await done("2"); await engine.settled();
    expect(engine.record.phases["3"]).toBeUndefined();
    await stopWaitingFor(engine, h.stateDirectory);
    const waits = () => {
      expect(buildSnapshot(engine).restartReview).toMatchObject({ phases: [{ activityKey: "1", action: "wait" }, { activityKey: "3", action: "start" }] });
      expect(h.claudeCalls()).toHaveLength(2);
    };
    waits();
    account.to(account.reset * 1000 + 61_000);
    await account.claude.refreshAccount();
    // Longer than the reset takes to bring the next look at the schedule.
    await new Promise(resolve => setTimeout(resolve, 1_500)); await engine.settled(); waits();
    expect(await submit(engine, "continue")).toMatchObject({ state: "completed" });
    await done("1"); await done("3");
  });
});

/**
 * An instruction as `kiln <action> --phase <phase>` sends it, through the controller's commands
 * route: its admission answer, and once admitted its receipt as it settles.
 */
async function sent(engine: Engine, origin: string, action: string, phase: string | undefined, inputs: Record<string, unknown> = {}) {
  const id = `stops-${++commands}`;
  const response = await fetch(`${origin}/api/control/v1/commands`, { method: "POST", headers: { "X-Kiln-Token": engine.record.token, "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView(phase).token, action, inputs, ...(phase ? { phase } : {}) }) });
  const body = await response.json() as { errors?: { code: string; message: string }[] };
  if (response.status !== 202) return { status: response.status, errors: body.errors ?? [] };
  const receipt = () => engine.commands.all().find(one => one.command_id === id)!;
  await waitFor(() => !["accepted", "in_progress"].includes(receipt().state));
  return { status: response.status, errors: [], receipt: receipt() };
}

describe("a phase at Needs you", () => {
  it("keeps its place: a phase that waits for nothing starts only in the place another frees, and a handoff or a reply naming the stopped phase acts on it alone (AC-STOP-01, AC-CLI-01)", async () => {
    const { h, own, gate, script, doing, done } = await parallelRun(["None", "None", "None", "None"]);
    const { engine } = h;
    script({
      1: [parallelSession("src/1.txt", { land: false }), { actions: [{ touch: `${gate.path("again")}.here` }, { waitForFile: gate.path("again") }, LAND, { result: "Landed." }, { exit: 0 }] }],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
      3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
      4: [parallelSession("src/4.txt", { waits: gate.path("4") })],
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("2");
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined && !engine.forPhase("1", () => engine.checking) && states(engine)["1"] === "needs_you");
    // Phase 3 waits for no phase, but Phase 1's stop keeps its place beside Phase 2's: nothing starts.
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(doing()).toEqual(["1", "2"]);
    expect(h.claudeCalls()).toHaveLength(2);
    expect(engine.record.phases["3"]).toBeUndefined();
    expect(buildSnapshot(engine).phases.find(row => row.id === "3")!.waits).toEqual({ reason: "no_place" });

    // Phase 2 lands: Phase 3 takes the place it frees. Phase 1 still holds its own, so Phase 4 doesn't start beside them.
    gate.open("2"); await done("2"); await gate.reached("3");
    expect(Date.parse(engine.latestSession("3")!.runs[0]!.startedAt)).toBeGreaterThanOrEqual(Date.parse(engine.record.phases["2"]!.doneAt!));
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(doing()).toEqual(["1", "3"]);
    expect(engine.record.phases["4"]).toBeUndefined();
    expect(buildSnapshot(engine).phases.find(row => row.id === "4")!.waits).toEqual({ reason: "no_place" });
    // Phase 3 finishes while Phase 1 is still at Needs you, and Phase 4 takes its place.
    gate.open("3"); await done("3"); await gate.reached("4");
    expect(states(engine)).toEqual({ 1: "needs_you", 4: "working" });
    expect(engine.record.phases["1"]!.sessionIds).toHaveLength(1);

    const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    release = hosted.release;
    try {
      const origin = new URL(hosted.server.address).origin;
      // `kiln handoff --phase 1` hands over Phase 1's stopped conversation; `--phase 4` names Phase 4's, which Kiln still owns.
      let out = "";
      const kiln = (...argv: string[]) => { out = ""; return runKilnCommand([...argv, "--json"], { cwd: h.repository, env: h.env, stdout: { write: (text: string) => out += text }, stderr: { write: (text: string) => out += text } }); };
      const handedOver = () => (JSON.parse(out) as { data: { phase_key: string; session_id: string; resumable: boolean; resume_command: string | null } }).data;
      expect(await kiln("handoff", engine.record.prdDirectory!, "--phase", "1"), out).toBe(0);
      expect(handedOver()).toMatchObject({ phase_key: "1", session_id: engine.latestSession("1")!.sessionId, resumable: true, resume_command: expect.stringContaining(engine.latestSession("1")!.sessionId) as string });
      expect(out).not.toContain(engine.latestSession("4")!.sessionId);
      expect(await kiln("handoff", engine.record.prdDirectory!, "--phase", "4"), out).toBe(4);
      expect(handedOver()).toMatchObject({ phase_key: "4", session_id: engine.latestSession("4")!.sessionId, resumable: false, active_under_kiln: true });
      expect(out).not.toContain(engine.latestSession("1")!.sessionId);

      // `kiln reply --phase 1` takes Phase 1's conversation up with the reply; Phase 4's session is untouched.
      const calls = h.claudeCalls().length;
      const reply = await sent(engine, origin, "reply", "1", { message: "Land the returns form now." });
      expect(reply.receipt, JSON.stringify(reply.errors)).toMatchObject({ state: "completed" });
      await gate.reached("again");
      expect(h.claudeCalls()).toHaveLength(calls + 1);
      expect(h.claudeCalls().at(-1)).toMatchObject({ cwd: own("1"), prompt: expect.stringContaining("Land the returns form now.") as string });
      expect(engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "person_resume"]);
      expect([engine.record.phases["4"]!.sessionIds.length, engine.latestSession("4")!.runs.length]).toEqual([1, 1]);
      expect(states(engine)).toEqual({ 1: "working", 4: "working" });
    } finally { await hosted.server.close(); }
    gate.open("again"); gate.open("4");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });

  it("each phase's own controls are reported for it, and start again, carry on and locate repository naming a phase act on that phase alone (AC-CLI-01)", async () => {
    const { h, own, script, done } = await parallelRun(["None", "None", "None"], { atMost: 3 });
    const { engine } = h;
    script({
      // Phase 1 never begins a conversation; Phase 2's can't be reopened; Phase 3 ends without landing its work.
      1: [{ noInit: true, actions: [] }, parallelSession("src/1.txt")],
      2: [{ noTranscript: true, actions: [{ skill: "enso-method:implement-from-requirements" }, { write: { path: "src/2.txt", content: "half\n" } }, { commit: "wip: 2" }, { result: "Blocked before landing." }, { exit: 0 }] }, wholePhase("2")],
      3: [parallelSession("src/3.txt", { land: false })],
    });
    await engine.start({ refinementConfirmed: true });
    await waitFor(() => ["1", "2", "3"].every(id => engine.record.phases[id]?.stop !== undefined));
    await engine.settled();
    // A session of Phase 3's asks for a repository Kiln can't place: Phase 3's stop asks where it is.
    expect(await engine.addRepository("acme/ledger", "3")).toMatchObject({ ok: false, asked: true });
    await waitFor(() => engine.record.phases["3"]!.stop!.locate?.length === 1);

    // Status reports each phase's controls as they stand for that phase: each offers only its own way forward.
    const report = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine).phases_in_progress as { phase_id: string; controls: { name: string; available: boolean }[] }[];
    const offered = (id: string) => Object.fromEntries(report.find(one => one.phase_id === id)!.controls.filter(control => ["start-again", "carry-on", "resume", "reply", "locate-repository"].includes(control.name)).map(control => [control.name, control.available]));
    expect(offered("1")).toEqual({ "start-again": true, "carry-on": false, resume: false, reply: false, "locate-repository": false });
    expect(offered("2")).toEqual({ "start-again": false, "carry-on": true, resume: false, reply: false, "locate-repository": false });
    expect(offered("3")).toEqual({ "start-again": false, "carry-on": false, resume: true, reply: true, "locate-repository": true });

    const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    release = hosted.release;
    try {
      const origin = new URL(hosted.server.address).origin;
      // `kiln locate-repository --phase 1` is refused: Phase 1's stop asks nothing. Named for Phase 3, it takes up Phase 3's question.
      const elsewhere = await sent(engine, origin, "locate-repository", "1", { repository: "acme/ledger", folder: h.sandbox.root });
      expect(elsewhere.errors[0]).toMatchObject({ code: "control_unavailable", message: "No stop is asking where acme/ledger is." });
      const located = await sent(engine, origin, "locate-repository", "3", { repository: "acme/ledger", folder: h.repository });
      expect(located.receipt, JSON.stringify(located.errors)).toMatchObject({ state: "completed", reason: expect.stringMatching(/^That checkout’s origin is .*acme-shop\.git, not acme\/ledger\.$/) as string });
      expect(engine.record.phases["3"]!.stop!.locate).toHaveLength(1);

      // `kiln start-again --phase 1` launches Phase 1's first session again; no other phase gains a session.
      const calls = h.claudeCalls().length;
      expect((await sent(engine, origin, "start-again", "1")).receipt).toMatchObject({ state: "completed" });
      await done("1");
      expect(h.claudeCalls()).toHaveLength(calls + 1);
      expect(h.claudeCalls().at(-1)!.cwd).toBe(own("1"));
      expect(["2", "3"].map(id => engine.record.phases[id]!.sessionIds.length)).toEqual([1, 1]);

      // `kiln carry-on --phase 2` starts Phase 2's new session with the reply; Phase 3 keeps its stop and its one session.
      expect((await sent(engine, origin, "carry-on", "2", { message: "The ledger work is merged now." })).receipt).toMatchObject({ state: "completed", outcome: "session_started" });
      await done("2");
      expect(h.claudeCalls()).toHaveLength(calls + 2);
      expect(h.claudeCalls().at(-1)).toMatchObject({ cwd: own("2"), prompt: expect.stringContaining("The ledger work is merged now.") as string });
      expect(engine.record.phases["2"]!.sessionIds).toHaveLength(2);
      expect(engine.record.phases["3"]!.sessionIds).toHaveLength(1);
      expect(engine.record.phases["3"]!.stop).toBeDefined();
    } finally { await hosted.server.close(); }
  });
});

describe("a stop of the whole run", () => {
  it("lets the running phase land and a waiting one go on at its reset, and starts nothing new; then a billing approval joins it: both are shown in order, Check again rechecks both, and the approval alone still holds every start", async () => {
    const account = usage();
    const { h, prd, run, gate, script, doing, done } = await parallelRun(["None", "None", "None", "None"], { atMost: 3, engineOptions: account.options });
    const { engine } = h;
    h.env.KILN_STANDIN_API_ORG = "test-api-organization";
    const blocks = parallelSession("src/1.txt", { waits: gate.path("1") });
    // A file of the person's in the PRD's worktree, where Phase 1's work would land.
    blocks.actions.splice(-2, 0, { bash: `mkdir -p "${prd}/src" && echo mine > "${prd}/src/1.txt"` });
    script({
      1: [blocks],
      2: [
        { actions: [{ touch: `${gate.path("2")}.here` }, { waitForFile: gate.path("2") }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] },
        parallelSession("src/2.txt", { waits: gate.path("again") }),
      ],
      3: [parallelSession("src/3.txt", { land: false, waits: gate.path("3") }), landed],
      4: [parallelSession("src/4.txt")],
    });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2", "3");
    gate.open("3"); await waitFor(() => engine.record.phases["3"]?.stop !== undefined);
    gate.open("1"); await done("1");
    await waitFor(() => engine.record.phases["run"]?.stop !== undefined);

    // Phase 1's place is free, and Phase 4 waits for nothing: the run's stop alone holds it.
    const stopped = buildSnapshot(engine);
    expect(doing()).toEqual(["2", "3"]);
    expect(stopped.feature.state).toBe("needs_you");
    expect(stopped.needsYou!.phaseId).toBe("run");
    expect(stopped.runStops).toMatchObject([{ phaseId: "run", kind: "plan", checks: [{ name: "Feature branch current", passed: false }] }]);
    expect(stopped.runStops).toMatchObject([{ title: "The feature branch isn’t current", found: { missing: [{ name: "Feature branch current", facts: stopped.runStops![0]!.checks[0]!.facts }] } }]);
    expect(stopped.runStopLine).toMatch(/^Nothing new starts until it’s up to date\. Phase 2 carries on/);
    // Kiln found it itself, so its command starts a session that brings the branch up to date and nothing more (Kiln Follow Your Run UI AC-STOP-02).
    const bring = terminalOffer(engine, "run", stopped)!;
    expect(bring).toMatchObject({ kind: "starts_new", lead: "Fix it in a terminal, then check again" });
    for (const part of [FEATURE, `origin/${FEATURE}`, "Don't start, redo or finish any phase"]) expect(bring.told).toContain(part);
    // Phase 1 is merged back and Kiln removes its folder, so no command reopens it (AC-SESSION-03).
    expect(stopped.sessionTerminals!["1"]).toEqual({ kind: "none", line: "This phase’s work is merged back, and Kiln removes the folder it was built in, so its conversation can’t be reopened." });
    // Its row says what it waits on (AC-PAGE-04).
    expect(stopped.phases.find(row => row.id === "4")!.waits).toEqual({ reason: "run_held", hold: "run_stop" });
    for (const name of ["freshSessionPrompt", "freshSessionCommand", "resumeCommand", "sessionId"]) expect(stopped.runStops![0]).not.toHaveProperty(name);
    expect(states(engine)).toEqual({ 2: "working", 3: "needs_you" });

    // Phase 2 meets its limit, and its reset passes while an instruction is being applied: it goes on under the run's stop.
    account.fill(); gate.open("2");
    await waitFor(() => states(engine)["2"] === "waiting");
    const applying = submit(engine, "settings", undefined, { keep_awake: false });
    account.to(account.reset * 1000 + 61_000);
    void account.claude.refreshAccount();
    await applying;
    await gate.reached("again");
    expect(states(engine)).toEqual({ 2: "working", 3: "needs_you" });

    // A person's Resume on a phase in progress goes ahead under it, on a billing check of its own, which here finds a changed account.
    // The stand-in can reach its gate before the automatic resume has released control.
    await engine.commands.settled();
    await waitFor(() => engine.controlView("3").controls.some(one => one.name === "resume" && one.available));
    h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    const resume = await submit(engine, "resume", "3");
    expect(resume, resume.reason ?? undefined).toMatchObject({ state: "failed", outcome: "billing_hold" });
    await waitFor(() => engine.record.billing?.hold?.phaseKey === "3");
    expect(buildSnapshot(engine).runStops!.map(stop => [stop.phaseId, stop.kind])).toEqual([["run", "plan"], ["3", "billing"]]);
    expect(buildSnapshot(engine).needsYou!.phaseId).toBe("run");

    // Phase 2 carries on and merges back under both, and still nothing starts.
    gate.open("again"); await done("2");
    await engine.settled();
    expect(h.claudeCalls()).toHaveLength(4);
    expect(buildSnapshot(engine).inProgress!.map(one => one.key)).toEqual(["3"]);
    // Without a phase, Resume would act on the run's stop, which has nothing to resume.
    expect(await submit(engine, "resume")).toMatchObject({ state: "refused" });

    // A check of the first that can't finish still has the second looked at again, and clears neither (Kiln Follow Your Run UI AC-STOP-03).
    const looked = engine.record.billing!.hold!.run!.id;
    const origin = run(prd, "remote", "get-url", "origin").trim();
    run(prd, "remote", "set-url", "origin", join(h.sandbox.root, "missing.git"));
    await submit(engine, "check-again");
    run(prd, "remote", "set-url", "origin", origin);
    expect(buildSnapshot(engine).runStops!.map(stop => stop.phaseId)).toEqual(["run", "3"]);
    expect(engine.record.phases["run"]!.stop!.run).toMatchObject({ finished: false, unfinishedReason: expect.stringContaining("missing.git") });
    expect(engine.record.billing!.hold!.run!.id).not.toBe(looked);

    // One Check again rechecks both. Only the approval is left, and by itself it still starts nothing, even once it is given.
    rmSync(join(prd, "src/1.txt"));
    await submit(engine, "check-again");
    expect(buildSnapshot(engine).runStops!.map(stop => stop.phaseId)).toEqual(["3"]);
    await engine.settled();
    await approveBilling(engine);
    await engine.settled();
    expect(engine.record.billing?.hold).toBeDefined();
    expect(h.claudeCalls()).toHaveLength(4);
    expect(engine.record.phases["4"]).toBeUndefined();
    expect(buildSnapshot(engine).phases.find(row => row.id === "4")!.waits).toEqual({ reason: "run_held", hold: "billing" });
    // With the run's own stop gone, the card's Check again is the held phase's.
    expect(await submit(engine, "verify-and-advance")).toMatchObject({ state: "completed" });
    expect(engine.record.billing?.hold).toBeUndefined();
    await done("4");
    await engine.settled();
    expect(buildSnapshot(engine).runStops).toBeUndefined();
    // The resume the approval held goes ahead by itself.
    await done("3");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });
});

describe("a plan that stops reading while a phase runs", () => {
  it("stops the run, lets the running phase land, and starts nothing new; once the person mends the plan on the feature branch, Check again clears the stop with the landed phases' scope still checked (AC-STOP-01)", async () => {
    const { h, prd, run, gate, script, doing, done } = await parallelRun(["None", "None", "None", "None"]);
    const { engine } = h;
    const fourth = (dependencies: string) => `# Phase 4: Part 4\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${dependencies}\n`;
    const breaks = parallelSession("src/1.txt");
    // Phase 1's work lands a phase document that names a phase with no document.
    breaks.actions.splice(2, 0, { write: { path: "docs/prds/customer-returns/phase-4-part.md", content: fourth("9") } });
    script({ 1: [breaks], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })], 3: [wholePhase("3")], 4: [wholePhase("4")] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("2");
    await done("1");
    await waitFor(() => engine.record.phases["run"]?.stop !== undefined);
    // A place is free and Phase 3 waits for nothing, but the run's stop holds every start.
    const stopped = buildSnapshot(engine);
    expect(stopped.runStops).toMatchObject([{ phaseId: "run", kind: "plan", checks: [{ name: "Phase plan reads", passed: false }] }]);
    expect(JSON.stringify(stopped.runStops![0]!.checks)).toContain("phase-4-part.md depends on phase 9, which has no phase document.");
    expect(doing()).toEqual(["2"]);
    expect(stopped.phases.find(row => row.id === "3")!.waits).toEqual({ reason: "run_held", hold: "run_stop" });
    expect(states(engine)).toEqual({ 2: "working" });

    // The running phase carries on and merges back, and still nothing starts.
    gate.open("2"); await done("2");
    await engine.settled();
    expect(engine.record.phases["3"]).toBeUndefined();
    expect(engine.record.phases["4"]).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(engine.record.phases["run"]!.stop).toBeDefined();
    // No phase holds a place now: the stop is today's Needs you page, not a card (AC-PAGE-01).
    const alone = buildSnapshot(engine);
    expect(alone.inProgress ?? []).toEqual([]);
    expect(alone.feature.state).toBe("needs_you");
    expect(alone.needsYou!.phaseId).toBe("run");
    expect(JSON.stringify(alone.needsYou!.checks)).toContain("phase-4-part.md depends on phase 9, which has no phase document.");

    // A plan Kiln couldn't read any of leaves nothing to go on with, so the card says why and offers no way past it (Kiln Follow Your Run UI AC-WAIVE-01).
    const origin = run(prd, "remote", "get-url", "origin").trim();
    run(prd, "remote", "set-url", "origin", join(h.sandbox.root, "missing.git"));
    await submit(engine, "check-again");
    run(prd, "remote", "set-url", "origin", origin);
    expect(engine.markCompleteOffer()).toEqual({ offered: false, reason: "Kiln couldn’t read any of the phase plan, so there’s no order to go on in. Check again when it can be read." });
    expect(buildSnapshot(engine).runStops).toMatchObject([{ phaseId: "run", found: { unfinished: { reason: expect.stringContaining("missing.git") } } }]);
    expect(buildSnapshot(engine).runStops![0]).not.toHaveProperty("goingOn");

    // The person mends Phase 4's document on the feature branch, and by mistake rewrites Phase 1's too:
    // the plan reads again, but Phase 1's document no longer matches what it completed.
    const document = (id: string) => join(prd, `docs/prds/customer-returns/phase-${id}-part.md`);
    const push = (message: string) => { run(prd, "commit", "-qam", message); run(prd, "push", "-q", "origin", `HEAD:${FEATURE}`); };
    run(prd, "fetch", "-q", "origin"); run(prd, "merge", "-q", "--ff-only", `origin/${FEATURE}`);
    const landedFirst = readFileSync(document("1"), "utf8");
    writeFileSync(document("4"), fourth("None"));
    writeFileSync(document("1"), `${landedFirst}\n## Phase-specific notes\nAlso rebuild the returns ledger.\n`);
    push("docs: mend phase 4");
    await submit(engine, "check-again");
    const still = JSON.stringify(engine.record.phases["run"]!.stop!.checks);
    expect(still).toContain(`Phase 1 differs from, or cannot be read at, its recorded completion revision ${engine.record.phases["1"]!.repositories["acme-shop"]!.pushedSha}`);
    expect(still).not.toContain("phase 9");
    expect(engine.record.phases["3"]).toBeUndefined();

    // With Phase 1's document as it completed, Check again clears the stop and the phases held start and finish.
    writeFileSync(document("1"), landedFirst);
    push("docs: put phase 1 back");
    await submit(engine, "check-again");
    expect(engine.record.phases["run"]?.stop).toBeUndefined();
    await done("3"); await done("4");
    await engine.settled();
    expect(buildSnapshot(engine).runStops).toBeUndefined();
    // Each phase that landed while the plan didn't read has its scope on record, from its own completion commit.
    const { completions } = readBaseline(h.stateDirectory, engine.record.planReconciliation!.baselineId!);
    for (const id of ["1", "2"]) expect(completions[id]).toMatchObject({ kind: "kiln", scopeRepositories: [], revision: engine.record.phases[id]!.repositories["acme-shop"]!.pushedSha });
  });

  it("while two phases hold a place, `kiln waive-and-advance` and `kiln check-again` given no phase act on the run's stop and leave each phase as it was (AC-CLI-01)", async () => {
    const { h, gate, script, done } = await parallelRun(["None", "None", "None", "None"], { atMost: 3 });
    const { engine } = h;
    const fourth = (dependencies: string) => `# Phase 4: Part 4\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${dependencies}\n`;
    const breaks = parallelSession("src/1.txt", { waits: gate.path("1") });
    breaks.actions.splice(4, 0, { write: { path: "docs/prds/customer-returns/phase-4-part.md", content: fourth("9") } });
    script({ 1: [breaks], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })], 3: [parallelSession("src/3.txt", { land: false }), landed], 4: [wholePhase("4")] });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    // Establish the two occupied places before Phase 1 lands the broken plan and blocks new starts.
    await gate.reached("1", "2");
    await waitFor(() => states(engine)["3"] === "needs_you");
    gate.open("1");
    await done("1");
    await waitFor(() => engine.record.phases["run"]?.stop !== undefined && engine.record.phases["3"]?.stop !== undefined && states(engine)["3"] === "needs_you");
    expect(states(engine)).toEqual({ 2: "working", 3: "needs_you" });
    const before = { tokens: ["2", "3"].map(id => engine.controlView(id).token), stop: structuredClone(engine.record.phases["3"]!.stop) };
    const unchanged = () => {
      expect(states(engine)).toEqual({ 2: "working", 3: "needs_you" });
      expect(["2", "3"].map(id => engine.controlView(id).token)).toEqual(before.tokens);
      expect(engine.record.phases["3"]!.stop).toEqual(before.stop);
      expect(engine.record.phases["2"]!.stop).toBeUndefined();
    };

    const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    release = hosted.release;
    try {
      let out = "";
      const kiln = (...argv: string[]) => { out = ""; return runKilnCommand([...argv, "--json"], { cwd: h.repository, env: h.env, stdout: { write: (text: string) => out += text }, stderr: { write: (text: string) => out += text } }); };
      const settled = (id: string) => waitFor(() => engine.commands.all().some(one => one.command_id === id && !["accepted", "in_progress"].includes(one.state)));
      const broken = () => expect(JSON.stringify(engine.record.phases["run"]!.stop!.checks)).toContain("phase-4-part.md depends on phase 9, which has no phase document.");
      // `kiln check-again` rechecks the run's stop, which still stands: the plan still doesn't read.
      expect(await kiln("check-again", engine.record.prdDirectory!, "--only-if-status-matches", engine.controlView().token, "--command-id", "run-check-again"), out).toBe(0);
      expect(out).not.toContain("phase_required");
      await settled("run-check-again");
      broken();
      unchanged();
      // `kiln waive-and-advance` without --confirm rechecks it too, and offers Mark complete for the run's stop, naming no phase.
      const seen = engine.controlView().token;
      const preview = () => kiln("waive-and-advance", engine.record.prdDirectory!, "--only-if-status-matches", seen, "--command-id", "run-recheck");
      expect(await preview(), out).toBe(0);
      await settled("run-recheck");
      expect(engine.commands.all().find(one => one.command_id === "run-recheck")!.instruction).toMatchObject({ action: "check-again" });
      expect(await preview(), out).toBe(0);
      const offer = (JSON.parse(out) as { mark_complete: { offered: boolean; next_argv: string[] } }).mark_complete;
      expect(offer.offered, out).toBe(true);
      expect(offer.next_argv).not.toContain("--phase");
      broken();
      unchanged();
      // Confirmed with no phase, Mark complete waives the plan problem: the run's stop is gone, and each phase is as it was.
      expect(await kiln(...offer.next_argv.slice(1).map(arg => arg === "<new-command-id>" ? "run-mark-complete" : arg)), out).toBe(0);
      await settled("run-mark-complete");
      expect(engine.commands.all().find(one => one.command_id === "run-mark-complete")).toMatchObject({ state: "completed", instruction: { action: "waive-and-advance" } });
      expect(engine.record.phases["run"]?.stop).toBeUndefined();
      expect(buildSnapshot(engine).runStops).toBeUndefined();
      expect(states(engine)).toEqual({ 2: "working", 3: "needs_you" });
      expect(engine.record.phases["3"]!.stop).toEqual(before.stop);
      expect(engine.record.phases["3"]!.sessionIds).toHaveLength(1);
    } finally { await hosted.server.close(); }
    gate.open("2"); await done("2");
    await submit(engine, "resume", "3"); await done("3");
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });
});

describe("after an interruption", () => {
  it.each(["restart", "sleep"] as const)("keeps a %s resume pending when another phase's billing approval blocks it (AC-PAGE-01, AC-STOP-01)", async mode => {
    let wake: (() => void) | undefined;
    const { h, gate, script } = await parallelRun(["None", "None", "1"], {
      engineOptions: mode === "restart" ? STOPPED_AT_A_GATE : {
        ...STOPPED_AT_A_GATE, sleepCheckMs: 20, sleepReader: { next: async () => {
          if (!wake) return [];
          wake();
          wake = undefined;
          return [{ at: new Date(Date.now() - 600_000).toISOString(), seconds: 600 }];
        } },
      },
    });
    script({
      1: [{ actions: [
        { text: "Keeping the original conversation." }, { touch: `${gate.path("1")}.here` }, { waitForFile: gate.path("1") },
        { stderr: "API Error: Connection error." }, { exit: 1 },
      ] }, wholePhase("1")],
      2: [parallelSession("src/2.txt", { land: false }), landed],
      3: [wholePhase("3")],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => h.engine.record.phases["2"]?.stop !== undefined);
    h.env.KILN_STANDIN_API_ORG = "test-api-organization";
    h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    // Until the start command has let go, Kiln refuses Resume as busy.
    await waitFor(() => !h.engine.commands.busy);
    await submit(h.engine, "resume", "2");
    await waitFor(() => h.engine.record.billing?.hold?.phaseKey === "2");
    if (mode === "restart") {
      await h.engine.stop("sigint");
      h.reopenFromDisk();
      // The line over the reopened run says what needs the person, not only that it was interrupted (Kiln Follow Your Run UI AC-JOURNEY-04).
      expect(formatDecisionLine(await h.engine.decide({ review: true }), h.engine, terminalColors({ isTTY: false }, {}))).toMatch(/^● Needs you: billing needs a decision\./);
    }
    const { engine } = h;

    await engine.refreshBilling();
    const held = buildSnapshot(engine);
    expect(held.inProgress?.find(phase => phase.key === "2")).toMatchObject({ launchHeldByBilling: true, needsYou: { kind: "done_check" } });
    expect(held.runStops).toMatchObject([{ phaseId: "2", kind: "billing", billingAgentId: "claude_code" }]);
    expect(held.runStops?.[0]?.checks?.map(check => check.name)).toContain("Billing approval");
    expect(held.accounts.entries.find(entry => entry.agentId === "claude_code" && entry.billing?.separate)?.billing?.separate).toMatchObject({ canAccept: true });

    if (mode === "restart") {
      expect(held.phases.find(row => row.id === "3")?.waits).toEqual({
        reason: "after", phases: ["1"], stopped: { phase: "1", state: "interrupted" },
      });
      // The interrupted phase is reported as today's report reports one: its row's choice and its latest session (AC-CLI-01).
      const interrupted = (statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine).phases_in_progress as Record<string, unknown>[]).find(one => one.phase_id === "1")!;
      const latest = engine.latestSession("1")!;
      const choice = held.activities!.find(row => row.id === "1")!.model!.choice!;
      expect(interrupted).toMatchObject({ state: "interrupted",
        activity: { agent: "claude_code", model: choice.model, effort: choice.effort ?? null, session_id: latest.sessionId, started_at: latest.runs[0]!.startedAt, last_activity: { state: "current" } },
        requested_model: { model: latest.model, effort: latest.effort ?? null } });
      // Resume Kiln carries it on, on a billing check of its own, so its card names no billing decision (Kiln Follow Your Run UI AC-STOP-03).
      expect(held.work!.find(one => one.key === "1")).toMatchObject({ state: "interrupted" });
      expect(held.work!.find(one => one.key === "1")!.heldBy).toBeUndefined();
      expect(await engine.start()).toMatchObject({ ok: true });
    } else {
      const first = engine.latestSession("1")!;
      await waitFor(() => engine.outputLines(first).some(line => line.text === "Keeping the original conversation."));
      wake = () => gate.open("1");
    }
    const first = () => buildSnapshot(engine).inProgress?.find(phase => phase.key === "1");
    await waitFor(() => first()?.launchHeldByBilling === true);
    // Status says each held phase's launch waits on the billing approval and which phase it is pending on, as the cards do (AC-CLI-01).
    const report = parallelFacts(engine.record, buildSnapshot(engine), engine, "customer-returns");
    expect((report.phases_in_progress as { phase_id: string; launch_held_by: unknown }[]).map(one => [one.phase_id, one.launch_held_by])).toEqual([
      ["1", { reason: "billing", pending_on: "2" }], ["2", { reason: "billing", pending_on: "2" }],
    ]);
    expect(report.run_stops).toMatchObject([{ reason: "billing", phase_id: "2", agent: "claude_code" }]);
    const text = parallelStatusText(report)!;
    expect(text).toMatch(/\n {2}Phase 1 · [^\n]* · launch waits for the billing approval pending on phase 2 · --phase 1\n/);
    expect(text).toMatch(/\n {2}Phase 2 · [^\n]* · needs you · launch waits for the billing approval on this phase · --phase 2/);
    expect(text).not.toMatch(/running/);
    expect(engine.restartReview).toBeUndefined();
    // Nothing runs for it while the approval is outstanding, so nothing says it works (Kiln Run It Again AC-LIVE-02).
    expect(first()).toMatchObject({ state: "interrupted", steps: expect.any(Array) }); expect(saidWorking(h)).toEqual([]);
    expect(first()?.needsYou).toBeUndefined();
    // Phase 1 is stopped only by phase 2's decision, so its command waits for that, and the decision's own card says what to decide first (Kiln Follow Your Run UI AC-SESSION-03).
    const terminalOf = (key: string) => buildSnapshot(engine).work!.find(card => card.key === key)!.terminal;
    expect(terminalOf("1")).toEqual({ kind: "later", line: expect.stringContaining("waits for your billing decision") });
    expect(terminalOf("2")).toEqual({ kind: "withheld", line: "Allow separate charges in the Anthropic API card before opening a terminal session." });
    expect(h.claudeCalls()).toHaveLength(2);
    expect(engine.record.phases["3"]).toBeUndefined();

    await approveBilling(engine);
    const server = await startLocalServer({ engine, folderName: "customer-returns", featureName: "Returns", token: engine.record.token, port: 0 });
    try {
      const origin = new URL(server.address).origin;
      const headers = {
        Origin: origin, "X-Kiln-Token": engine.record.token, "X-Kiln-Status": engine.controlView().token,
        "X-Kiln-Command-Id": "check-the-run-billing-stop",
      };
      const recheck = () => fetch(`${origin}/api/check-again`, {
        method: "POST",
        headers,
      });
      const response = await recheck();
      const body = await response.json() as { ok?: boolean; operation?: Pick<Receipt, "id"> };
      expect(response.status, JSON.stringify(body)).toBe(200);
      expect(body).toMatchObject({ ok: true, operation: { id: expect.any(String) } });
      await waitFor(() => engine.record.billing?.hold === undefined);
      const replay = await recheck();
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ ok: true, operation: { id: body.operation!.id } });
    } finally { await server.close(); }
    await waitFor(() => ["1", "2", "3"].every(key => engine.record.phases[key]?.doneAt !== undefined));
    expect(engine.record.billing?.hold).toBeUndefined();
    expect(engine.latestSession("1")?.runs.map(run => run.cause)).toEqual(["launch", "resume"]);
  });

  it("resolves a pending billing approval, the run's only stop, from the terminal with no phase named, and reports each phase in progress as today's report for one, connected or not (AC-CLI-01)", async () => {
    const { h, gate, script } = await parallelRun(["None", "None", "None"], { engineOptions: STOPPED_AT_A_GATE });
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { land: false }), landed], 3: [wholePhase("3")] });
    const { engine } = h;
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => engine.record.phases["2"]?.stop !== undefined);
    h.env.KILN_STANDIN_API_ORG = "test-api-organization";
    h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    // Until the start command has let go, Kiln refuses Resume as busy.
    await waitFor(() => !engine.commands.busy);
    await submit(engine, "resume", "2");
    await waitFor(() => engine.record.billing?.hold?.phaseKey === "2");
    await engine.refreshBilling();
    expect(buildSnapshot(engine).runStops!.map(stop => stop.kind)).toEqual(["billing"]);

    // Each phase's report, as `kiln status` gives it, carries the models its own session asked for and runs, its latest activity's state and its own handoff.
    const work = () => readWork(stateRoot(h.env), h.stateDirectory);
    const connected = statusProjection(work(), engine).phases_in_progress as Record<string, unknown>[];
    for (const id of ["1", "2"]) {
      const latest = engine.latestSession(id)!;
      expect(latest.initModel).toEqual(expect.any(String));
      expect(connected.find(one => one.phase_id === id)).toMatchObject({ requested_model: { model: latest.model, effort: latest.effort ?? null }, effective_model: { model: latest.initModel }, activity: { session_id: latest.sessionId, last_activity: { state: "current" }, waived_checks: 0, waivers: [] } });
      expect((connected.find(one => one.phase_id === id)!.controls as { name: string; invocation: string[] }[]).find(control => control.name === "handoff")!.invocation).toEqual(["kiln", "handoff", expect.any(String), "--phase", id]);
    }
    // With the controller disconnected, every control is listed unavailable with why, and the running phase's live control and its input are unavailable.
    cacheSnapshot(engine, buildSnapshot(engine));
    const disconnected = statusProjection(work(), undefined).phases_in_progress as { phase_id: string; controls: { name: string; available: boolean; reason: string; invocation: string[] | null }[]; live_control: Record<string, unknown> | null; activity: { last_activity: { state: string } } }[];
    expect(disconnected.map(one => one.phase_id)).toEqual(["1", "2"]);
    for (const one of disconnected) {
      const listed = one.controls.filter(control => control.name !== "handoff");
      expect(listed.map(control => control.name)).toEqual(PLANNED_CONTROLS.filter(name => name !== "handoff"));
      expect(listed.every(control => !control.available && control.reason === "Controller is disconnected; no executable controls." && control.invocation === null)).toBe(true);
      expect(one.activity.last_activity.state).toBe("stale");
    }
    expect(disconnected.find(one => one.phase_id === "1")!.live_control).toMatchObject({ state: "stale", available: false, reason: "Controller disconnected; reconnect before acting.", input: { available: false, reason: "Controller disconnected; reconnect before sending." } });

    const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    release = hosted.release;
    try {
      let out = "";
      const kiln = (...argv: string[]) => { out = ""; return runKilnCommand([...argv, "--json"], { cwd: h.repository, env: h.env, stdout: { write: (text: string) => out += text }, stderr: { write: (text: string) => out += text } }); };
      const settled = (id: string) => waitFor(() => engine.commands.all().some(one => one.command_id === id && !["accepted", "in_progress"].includes(one.state)));
      // Before the approval, `kiln waive-and-advance` without --confirm rechecks the approval, which still holds.
      expect(await kiln("waive-and-advance", engine.record.prdDirectory!, "--only-if-status-matches", engine.controlView().token, "--command-id", "terminal-recheck"), out).toBe(0);
      await settled("terminal-recheck");
      expect(engine.commands.all().find(one => one.command_id === "terminal-recheck")!.instruction.action).toBe("check-again");
      expect(engine.record.billing?.hold?.phaseKey).toBe("2");
      // Approved, `kiln check-again` given no phase resolves it, and the phases go on.
      await approveBilling(engine);
      expect(await kiln("check-again", engine.record.prdDirectory!, "--only-if-status-matches", engine.controlView().token, "--command-id", "terminal-check-again"), out).toBe(0);
      await waitFor(() => engine.record.billing?.hold === undefined);
      gate.open("1");
      await waitFor(() => ["1", "2", "3"].every(key => engine.record.phases[key]?.doneAt !== undefined));
    } finally { await hosted.server.close(); }
  });

  it("one Resume Kiln carries on every phase it lists, leaves the stopped one to its own controls, and starts nothing new until each is under way", async () => {
    const account = usage();
    const { h, gate, script } = await parallelRun(["None", "None", "None", "None"], { atMost: 3, engineOptions: { ...STOPPED_AT_A_GATE, ...account.options } });
    writeSettings(h.env, { fallback: { use: "threshold", threshold: 95 } });
    h.engine.modelChoicesChanged();
    // Phase 1 is interrupted at its deliverable review, past its build.
    const reviewing = parallelSession("src/1.txt", { waits: gate.path("1") });
    reviewing.actions.splice(1, 0, { skill: "enso-method:deliverable-review" });
    script({
      1: [reviewing, { actions: [{ touch: `${gate.path("again")}.here` }, { waitForFile: gate.path("again") }, ...wholePhase("1").actions] }],
      2: [parallelSession("src/2.txt", { land: false }), landed],
      3: [{ actions: [{ touch: `${gate.path("3")}.here` }, { waitForFile: gate.path("3") }, { write: { path: "src/3.txt", content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] }, wholePhase("3")],
      4: [parallelSession("src/4.txt")],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "3");
    account.fill(); gate.open("3");
    await waitFor(() => h.engine.record.phases["2"]?.stop !== undefined && h.engine.record.phases["3"]?.wait !== undefined);
    const stepsBefore = buildSnapshot(h.engine).inProgress!.find(one => one.key === "1")!.current!.steps;
    // Kiln's last line leaves out no phase in progress, whatever each was at (Kiln Follow Your Run UI AC-JOURNEY-04).
    expect((h.engine as unknown as { describeStop(): { text: string } }).describeStop().text).toBe("Interrupted phase 1. Phase 2 needs you. Phase 3 waited for usage.");
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    const decision = await engine.decide({ review: true });
    // The terminal says what needs the person before what waits for Resume Kiln, as the header does (Kiln Follow Your Run UI AC-JOURNEY-04).
    expect(formatDecisionLine(decision, engine, terminalColors({}, {}))).toBe("● Phase 2 needs you. Press Resume Kiln on its page to go on with the rest, or use kiln run <path> --resume on the next launch.");

    const review = buildSnapshot(engine);
    // The interrupted card shows its steps as they stood in its latest session, and no running view or stop (AC-PAGE-01).
    const interruptedCard = review.inProgress!.find(one => one.key === "1")!;
    expect(stepsBefore.slice(0, 2).map(step => [step.name, step.state])).toEqual([["Build", "finished"], ["Deliverable review", "current"]]);
    expect(interruptedCard.steps!.map(step => [step.name, step.state])).toEqual(stepsBefore.map(step => [step.name, step.state]));
    expect(interruptedCard.current).toBeUndefined();
    expect(interruptedCard.needsYou).toBeUndefined();
    expect(review.restartReview).toEqual({ activityKey: "1", action: "resume", phases: [{ activityKey: "1", action: "resume" }, { activityKey: "3", action: "wait" }] });
    expect(states(engine)).toEqual({ 1: "interrupted", 2: "needs_you", 3: "waiting" });
    // Until Resume Kiln, the interrupted phase's own conversation can be carried on in a terminal (Kiln Follow Your Run UI AC-STOP-02, AC-SESSION-03).
    expect(terminalOffer(engine, "1", review)).toMatchObject({ kind: "reopens", lead: "Or carry it on in a terminal, then resume", command: expect.stringContaining(`claude --resume ${engine.latestSession("1")!.sessionId}`) });
    const accounts = engine.accountsContext(undefined, false);
    expect(accounts.phasesOn?.claude_code?.count).toBe(3);
    expect(accounts.thresholds?.claude_code).toBe(85);
    expect(tagText(review.accounts.entries[0]!)).toBe("In use by 3 phases");
    expect(review.inProgress!.find(one => one.key === "3")!.resumeHeldBy).toEqual({ reason: "restart" });
    expect(review.phases.find(row => row.id === "1")).toMatchObject({ interrupted: true });
    // One Resume Kiln stands beside the stop, over the phases it goes on with: the page says they wait for it, no row is Next, and the header reads the stop first (Kiln Follow Your Run UI AC-STOP-03, AC-JOURNEY-03, AC-PLAN-03, AC-PARALLEL-02).
    expect(review.journey!.marker).toMatchObject({ words: "Needs you · phase 2", target: { place: "work", key: "2" } });
    expect(review.restart).toMatchObject({ heading: "Kiln was stopped while two phases were in progress", rows: [{ key: "1", action: "resume" }, { key: "3", action: "wait", limit: { agent: "Claude Code", limit: { resetsAt: new Date(account.reset * 1000).toISOString() } } }] });
    expect(review.workHeading).toEqual({ heading: "Three phases in progress", next: "Phases 1 and 3 wait for Resume Kiln" });
    expect(review.plan!.sections.find(section => section.key === "phases")!.rows.map(row => [row.key, row.state, row.waits])).toEqual([["1", "interrupted", undefined], ["2", "needs_you", undefined], ["3", "waiting", undefined], ["4", "planned", "Waits for you to resume"]]);
    expect(review.work!.map(card => [card.key, card.state])).toEqual([["1", "interrupted"], ["2", "needs_you"], ["3", "waiting"]]);
    expect(review.work![1]!.stop).toMatchObject({ resume: true, checkAgain: true });
    // A listed phase has no Resume of its own; the stopped one keeps its controls, and using them doesn't end the review.
    const control = (phase: string) => engine.controlView(phase).controls.find(one => one.name === "resume")!.available;
    expect([control("1"), control("2"), control("3")]).toEqual([false, true, false]);
    await engine.settled();
    expect(h.claudeCalls()).toHaveLength(3);
    // Its Resume meets a changed account, whose approval holds phase 3's wait too.
    h.env.KILN_STANDIN_API_ORG = "test-api-organization"; h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    await submit(engine, "resume", "2");
    await waitFor(() => engine.record.billing?.hold?.phaseKey === "2");
    expect(buildSnapshot(engine).inProgress!.find(one => one.key === "3")!.resumeHeldBy).toEqual({ reason: "billing", activityKey: "2" });
    await approveBilling(engine);
    await submit(engine, "verify-and-advance", "2");
    await waitFor(() => engine.record.phases["2"]!.doneAt !== undefined);
    expect(engine.restartReview?.phases!.map(one => one.activityKey).slice(0, 2)).toEqual(["1", "3"]);
    expect(h.claudeCalls()).toHaveLength(4);

    account.to(account.reset * 1000 + 61_000);
    // Phase 1's resume is kept from launching until phase 3 has gone on and landed.
    let launch!: () => void;
    const held = new Promise<void>(go => { launch = go; });
    const inside = engine as unknown as { resumeSession(key: string, request?: unknown): Promise<void> };
    const resumeSession = inside.resumeSession.bind(engine);
    inside.resumeSession = async (key, request) => { if (key === "1") await held; return resumeSession(key, request); };
    expect(await engine.start()).toMatchObject({ ok: true });
    await waitFor(() => engine.record.phases["3"]!.doneAt !== undefined);
    // Two places are free and Phase 4 waits for no phase, yet it isn't decided on: its row says the recovery holds it, and it isn't Next (AC-PAGE-04).
    expect(engine.record.phases["4"]).toBeUndefined();
    const recovering = buildSnapshot(engine).phases.find(row => row.id === "4")!;
    expect(recovering.waits).toEqual({ reason: "run_held", hold: "recovery" });
    expect(recovering.state).not.toBe("next");
    launch();
    await gate.reached("again");
    expect(engine.restartReview).toBeUndefined();
    gate.open("again");
    await waitFor(() => ["1", "3", "4"].every(id => engine.record.phases[id]?.doneAt !== undefined));
    await engine.settled();
    // Each conversation was taken up again.
    expect(["1", "2", "3"].map(id => [engine.record.phases[id]!.sessionIds.length, engine.latestSession(id)!.runs.length])).toEqual([[1, 2], [1, 2], [1, 2]]);
    expect(engine.record.completedAt).toBeDefined();
  });

  it("once Resume Kiln has put a phase back to waiting for usage, the recovery holds nothing: a phase that can start waits for that account's usage instead (AC-STOP-01)", async () => {
    const account = usage();
    const { h, gate, script } = await parallelRun(["None", "None", "None", "None"], { atMost: 3, engineOptions: { ...STOPPED_AT_A_GATE, ...account.options } });
    script({
      1: [parallelSession("src/1.txt", { waits: gate.path("1") }), { actions: [{ touch: `${gate.path("again")}.here` }, { waitForFile: gate.path("again") }, ...wholePhase("1").actions] }],
      2: [{ actions: [{ touch: `${gate.path("2")}.here` }, { waitForFile: gate.path("2") }, { write: { path: "src/2.txt", content: "half\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }] }, wholePhase("2")],
      3: [parallelSession("src/3.txt", { land: false }), landed],
      4: [wholePhase("4")],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    account.fill(); gate.open("2");
    await waitFor(() => h.engine.record.phases["3"]?.stop !== undefined && h.engine.record.phases["2"]?.wait !== undefined);
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.decide({ review: true });
    expect(states(engine)).toEqual({ 1: "interrupted", 2: "waiting", 3: "needs_you" });
    // Phase 3's own Resume lands it and frees a place. Phase 4 waits for no phase, but the restart holds it until Resume Kiln.
    await submit(engine, "resume", "3");
    await waitFor(() => engine.record.phases["3"]!.doneAt !== undefined);
    await engine.settled();
    const row4 = () => buildSnapshot(engine).phases.find(row => row.id === "4")!.waits;
    expect(row4()).toEqual({ reason: "run_held", hold: "restart" });
    expect(engine.record.phases["4"]).toBeUndefined();

    // Resume Kiln before Phase 2's reset: Phase 1 is taken up again, and Phase 2 is waiting for usage again.
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("again");
    await waitFor(() => states(engine)["2"] === "waiting" && engine.restartReview === undefined);
    // Every recovered phase is running or waiting again, so the recovery no longer holds Phase 4: the account it would start on is at its limit, and it waits for that.
    await waitFor(() => row4()?.reason !== "run_held");
    expect(row4()).toEqual({ reason: "account_at_limit", agent: "Claude Code" });
    expect(engine.record.phases["4"]).toBeUndefined();
    expect(engine.latestSession("2")!.runs).toHaveLength(1);

    // At the reset Phase 2 goes on, and Phase 4 starts.
    account.to(account.reset * 1000 + 61_000);
    void account.claude.refreshAccount();
    gate.open("again");
    await waitFor(() => ["1", "2", "4"].every(id => engine.record.phases[id]?.doneAt !== undefined));
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });

  it("a recovered phase found done no longer holds the phases that don't wait for it once Resume Kiln is pressed (AC-STOP-01)", async () => {
    const { h, own, run, gate, script, done } = await parallelRun(["None", "None", "None"], { engineOptions: STOPPED_AT_A_GATE });
    script({
      // Phase 1 commits its work, and Kiln stops before it lands it.
      1: [parallelSession("src/1.txt", { land: false, hold: gate.path("1") })],
      2: [parallelSession("src/2.txt", { land: false }), landed],
      3: [wholePhase("3")],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => h.engine.record.phases["2"]?.stop !== undefined);
    await h.engine.stop("sigint");
    // While Kiln is stopped, the person lands Phase 1's work on the feature branch, the first work on origin.
    run(own("1"), "push", "-q", "origin", `HEAD:${FEATURE}`);
    const engine = h.reopenFromDisk();
    expect(engine.record.phases["1"]!.doneAt).toBeUndefined();
    // Recovering, Kiln finds Phase 1's work merged back: it is done without a session of its own, and Resume Kiln has only Phase 3 to start.
    await engine.decide({ review: true });
    expect(engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(engine.phasesInProgress()).toEqual(["2"]);
    expect(engine.restartReview?.phases).toEqual([{ activityKey: "3", action: "start" }]);
    // Resume Kiln would go on with Phase 3 beside Phase 2's stop, so a preflight could still run (Kiln Follow Your Run UI AC-MODELS-04).
    expect(engine.preflightAhead).toBe(true);
    // Phase 2's own Resume lands it and frees a place; Phase 3 waits for no phase, but the restart holds it.
    await submit(engine, "resume", "2");
    await done("2");
    await engine.settled();
    expect(engine.record.phases["3"]).toBeUndefined();
    const calls = h.claudeCalls().length;

    expect(buildSnapshot(engine).phases.find(row => row.id === "3")!.waits).toEqual({ reason: "run_held", hold: "restart" });
    // Resume Kiln: the recovered phase is done, so nothing holds Phase 3 any longer.
    expect(await engine.start()).toMatchObject({ ok: true });
    await done("3");
    expect(engine.latestSession("1")!.runs).toHaveLength(1);
    expect(engine.record.phases["1"]!.sessionIds).toHaveLength(1);
    expect(h.claudeCalls()).toHaveLength(calls + 1);
    await engine.settled();
    expect(engine.record.completedAt).toBeDefined();
  });

  it("a recovered phase that stops again no longer holds the phases that don't wait for it (AC-STOP-01)", async () => {
    const { h, gate, script } = await parallelRun(["None", "None", "None"], { engineOptions: STOPPED_AT_A_GATE });
    script({
      // Phase 1 is interrupted at its gate; taken up again, its conversation ends without its work landed.
      1: [parallelSession("src/1.txt", { waits: gate.path("1") }), { actions: [{ result: "Stopping here." }, { exit: 0 }] }],
      2: [parallelSession("src/2.txt", { land: false }), landed],
      3: [wholePhase("3")],
    });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => h.engine.record.phases["2"]?.stop !== undefined);
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.decide({ review: true });
    expect(states(engine)).toEqual({ 1: "interrupted", 2: "needs_you" });
    // Phase 2's own Resume lands it, which frees a place; Phase 3 waits for no phase, but the restart holds it.
    await submit(engine, "resume", "2");
    await waitFor(() => engine.record.phases["2"]!.doneAt !== undefined);
    await engine.settled();
    expect(engine.record.phases["3"]).toBeUndefined();
    expect(await engine.start()).toMatchObject({ ok: true });
    // Phase 1 is taken up again and stops at Needs you: Phase 3 starts beside it.
    await waitFor(() => engine.record.phases["3"]?.doneAt !== undefined);
    expect(engine.record.phases["1"]!.stop).toBeDefined();
    expect(engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "resume"]);
    expect(engine.record.phases["1"]!.doneAt).toBeUndefined();
  });

  it("the preflight Resume Kiln asks for runs with nothing beside it, under a billing hold too, and no instruction on a phase launches until it has finished", async () => {
    const { h, gate, script } = await parallelRun(["None", "None", "None"], { preflight: true, engineOptions: STOPPED_AT_A_GATE });
    const report = (words: string, before: ScenarioSession["actions"] = []): ScenarioSession => ({ actions: [{ skill: "enso-method:build-preflight" }, ...before, { result: words }, { exit: 0 }] });
    const asking = parallelSession("src/2.txt", { land: false });
    asking.actions.splice(-2, 1, { result: "The form saves.\n\n```kiln-question\nCard or store credit?\n```" });
    script({
      1: [parallelSession("src/1.txt", { waits: gate.path("1") }), wholePhase("1")],
      2: [asking, landed],
      3: [parallelSession("src/3.txt")],
    }, { preflightSessions: [report("I ran out of time."), report("Preflight: ready\n\n3 phases.", [{ touch: `${gate.path("check")}.here` }, { waitForFile: gate.path("check") }])] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => h.engine.record.phases["2"]?.stop !== undefined);
    // Phase 2 can stop while the instruction that launches phase 1 is still settling, and Kiln takes one instruction at a time.
    await waitFor(() => !h.engine.commands.busy);
    // Phase 2's Resume meets a changed account, which the person then approves. Its session didn't start, so its card lists what the phase lacks in place of the question (Kiln Follow Your Run UI AC-STOP-01).
    const asked = () => buildSnapshot(h.engine).work!.find(card => card.key === "2")!.stop!;
    expect(asked()).toMatchObject({ question: "Card or store credit?" });
    expect(asked().missing).toBeUndefined();
    h.env.KILN_STANDIN_API_ORG = "test-api-organization"; h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    await submit(h.engine, "resume", "2");
    await waitFor(() => h.engine.record.billing?.hold?.phaseKey === "2");
    await waitFor(() => !h.engine.commands.busy);
    expect(h.engine.record.phases["2"]!.stop!.question).toBeUndefined();
    expect(asked().question).toBeUndefined();
    expect(asked().missing!.map(one => one.name)).toEqual(["Phase document closed", "Merged back"]);
    await approveBilling(h.engine);
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await approveBilling(engine);
    await engine.decide({ review: true });
    // Beside a stop, nothing of Kiln's runs until Resume Kiln: the finished preflight's conversation can be opened (Kiln Follow Your Run UI AC-SESSION-03).
    const reopened = buildSnapshot(engine);
    expect(reopened.restart!.rows).toMatchObject([{ key: "1", action: "resume" }]);
    expect(Object.values(reopened.sessionTerminals!)).toMatchObject([{ kind: "reopens", lead: "Go back to this conversation in a terminal" }]);
    // The preflight that comes first has its row beside the stop, with its model and Change (Kiln Follow Your Run UI AC-PLAN-02).
    expect(reopened.feature.state).toBe("needs_you");
    expect(reopened.preflight?.planned?.model).toMatchObject({ state: "will_run_on", change: { available: true } });
    const launched = h.claudeCalls().length;
    expect(await engine.start()).toMatchObject({ ok: true });
    await gate.reached("check");
    // While it works beside phase 1, it is work in progress on its account (Kiln Follow Your Run UI AC-ACCOUNTS-01).
    expect(engine.accountsContext(undefined, false).besideOn).toEqual(["claude_code"]);
    // On another agent than phase 1, it adds its own account.
    const agentOf = engine.agentOf.bind(engine), checking = engine.preflightBeside;
    const onCodex = vi.spyOn(engine, "agentOf").mockImplementation(key => key === checking ? "codex" : agentOf(key));
    expect(engine.accountsContext(undefined, false).besideOn).toEqual(["codex", "claude_code"]);
    onCodex.mockRestore();
    // The preflight can reach its gate before the start that launched it has settled.
    await waitFor(() => !engine.commands.busy);
    // Phase 1 keeps its place and its conversation to pick up; nothing but the preflight runs.
    expect(h.claudeCalls()).toHaveLength(launched + 1);
    expect(states(engine)).toEqual({ 1: "interrupted", 2: "needs_you" });
    // The preflight has its own card and row beside the phases', and the page still opens on the billing decision (Kiln Follow Your Run UI AC-STOP-01, AC-STOP-03).
    const beside = buildSnapshot(engine);
    expect(beside.work!.map(card => [card.kind, card.state])).toEqual([["preflight", "running"], ["phase", "interrupted"], ["phase", "needs_you"]]);
    expect(beside.journey!.marker.words).toBe("Needs you · billing needs a decision");
    expect(beside.restart).toBeUndefined();
    expect(await submit(engine, "resume", "2")).toMatchObject({ state: "refused", reason: "The preflight comes first. Wait for its result, or settle its stop." });
    expect(await submit(engine, "verify-and-advance", "2")).toMatchObject({ outcome: "completion_checks_failed" });
    expect(engine.record.billing?.hold?.phaseKey).toBe("2");
    expect(h.claudeCalls()).toHaveLength(launched + 1);
    gate.open("check");
    await waitFor(() => engine.record.phases["1"]!.doneAt !== undefined);
    expect(await submit(engine, "verify-and-advance", "2")).toMatchObject({ state: "completed" });
    await waitFor(() => engine.record.phases["2"]!.doneAt !== undefined);
    await engine.settled();
    const preflight = engine.record.preflight!.activities.at(-1)!;
    expect(preflight).toMatchObject({ trigger: "resume", result: { outcome: "ready" } });
    const ended = Date.parse(engine.record.phases[`preflight-${preflight.activityId}`]!.doneAt!);
    expect(Date.parse(engine.latestSession("1")!.runs.at(-1)!.startedAt)).toBeGreaterThanOrEqual(ended);
    expect(engine.record.completedAt).toBeDefined();
  });

  it.each(["finds items", "reaches a usage limit"])("a preflight beside one phase that %s has its own card, and the phase keeps its own (Kiln Follow Your Run UI AC-STOP-01, AC-STOP-04, AC-WAIVE-01)", async what => {
    const account = usage();
    const { h, gate, script } = await parallelRun(["None", "1"], { preflight: true, engineOptions: { ...STOPPED_AT_A_GATE, ...account.options } });
    const second: ScenarioSession = { actions: [{ skill: "enso-method:build-preflight" }, ...(what === "finds items" ? [{ result: "Preflight: 1 item needs you\n\n1. The cloud sign-in expires in 8 hours." }, { exit: 0 }] : [{ refuse: { rateLimitType: "five_hour", resetsAt: account.reset } }, { exit: 1 }]) as ScenarioSession["actions"]] };
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") }), wholePhase("1")], 2: [parallelSession("src/2.txt")] }, { preflightSessions: [{ actions: [{ skill: "enso-method:build-preflight" }, { result: "I ran out of time." }, { exit: 0 }] }, second] });
    await h.engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await h.engine.stop("sigint");
    const engine = h.reopenFromDisk();
    await engine.decide({ review: true });
    if (what !== "finds items") account.fill();
    expect(await engine.start()).toMatchObject({ ok: true });
    const latest = () => `preflight-${engine.record.preflight!.activities.at(-1)!.activityId}`;
    await waitFor(() => engine.record.preflight!.activities.length === 2 && (engine.record.phases[latest()]?.stop ?? engine.record.phases[latest()]?.wait) !== undefined && !engine.commands.busy);
    const snapshot = buildSnapshot(engine);
    const [preflight, phase] = snapshot.work!;
    expect(snapshot.work!.map(card => [card.kind, card.state])).toEqual([["preflight", what === "finds items" ? "needs_you" : "waiting"], ["phase", "interrupted"]]);
    // Kiln goes on with phase 1 by itself once the preflight is over, so its page gives no command.
    expect(phase!.terminal).toMatchObject({ kind: "later" });
    // The preflight comes before all else, phase 1 included (AC-PARALLEL-02).
    expect(snapshot.workHeading).toEqual({ heading: "Preflight and one phase in progress", next: "Nothing new starts until the preflight is done" });
    if (what === "finds items") {
      // Nothing goes on by itself until the person settles the items, so the first preflight's conversation can be opened (AC-SESSION-03).
      expect(Object.values(snapshot.sessionTerminals!)).toMatchObject([{ kind: "reopens", lead: "Go back to this conversation in a terminal" }]);
      expect(snapshot.journey!.marker).toMatchObject({ words: "Needs you · preflight", target: { place: "work", key: latest() } });
      const { goingOn } = preflight!.stop!;
      expect(preflight!.stop).toMatchObject({ items: ["The cloud sign-in expires in 8 hours."], resume: false, checkAgain: true, goingOn: { label: "Mark the preflight done anyway" } });
      expect(preflight!.terminal).toMatchObject({ kind: "reopens", command: expect.stringContaining(`claude --resume ${engine.latestSession(latest())!.sessionId}`) });
      // Going on without settling them, from its own card, takes phase 1 up again.
      expect(await submit(engine, "waive-and-advance", undefined, { check_run_id: goingOn!.checkRunId, via: "browser" })).toMatchObject({ state: "completed" });
      await waitFor(() => engine.record.phases["2"]?.doneAt !== undefined);
      expect(engine.latestSession("1")!.runs.map(run => run.cause)).toEqual(["launch", "resume"]);
    } else {
      expect([snapshot.header!.words, snapshot.journey!.marker.words]).toEqual(["Waiting for usage", "Waiting for usage · preflight"]);
      expect(preflight!.wait).toMatchObject({ resumeNow: true, limit: { resetsAt: new Date(account.reset * 1000).toISOString() } });
      expect(preflight!.terminal).toMatchObject({ kind: "signs_in", command: "claude auth login" });
      // `kiln status` gives the same command for it (AC-CLI-01).
      expect(parallelFacts(engine.record, snapshot, engine, "customer-returns").preflight_in_progress).toMatchObject({ key: latest(), header_state: "waiting", terminal_command: { command: "claude auth login" } });
    }
  });
});
