// Holds, usage-limit waits and restarts judge the choice that will run (Kiln Cursor CLI and
// Ordered Fallbacks, Phase 17: AC-CHOICE-01, AC-ROUTE-01 to AC-ROUTE-03, AC-ROUTE-05, AC-SPEND-01).
// The engine runs against real Git with the stand-in claude, the Codex work stand-in and, on a Mac,
// the Cursor terminal stand-in; each account's usage reading is supplied at its reader's boundary.

import { existsSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { reviewCodexFixtureWarning, writeSettings, type SavedSettings } from "../test-support/model-choices.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { git } from "../test-support/git-repositories.js";
import { signedIn, usageRow, ScriptedClaude, type ScriptedReading } from "../test-support/scripted-claude.js";
import type { AccountView } from "../account/claude-account.js";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import { findExecutable } from "../platform/helper-process.js";
import { MERGE_KEY } from "../state/activity-keys.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";
import { cacheSnapshot, handoffProjection, inspectionSnapshot, statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

const tmux = process.platform === "darwin" && !!findExecutable("tmux", process.env);
const OPUS = { agentId: "claude_code", family: "opus", effort: "high" } as const;
const SOL = { agentId: "codex", family: "sol", effort: "high" } as const;
/** An effort Codex doesn't offer on this model, so the position is skipped. */
const NOT_OFFERED = { agentId: "codex", family: "gpt-5.5", effort: "high" } as const;
const COMPOSER = { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } as const;
const ROWS = ["demanding", "standard", "mechanical", "audits", "preflight", "pull_request"] as const;
/** Claude Code refuses the first request at its 5-hour limit before any model or tool work. */
const refusedBeforeWork: ScenarioSession = { actions: [{ replay: "usage-limit/controlled-before-work.jsonl" }, { exit: 1 }] };
const codexUsage = (percent: number) => ({ accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: percent, windowDurationMins: 300 } } } });

/** A Claude account reader that answers every reading at once with the reading the test set last. */
class SetClaude implements ClaudeInfoSource {
  account: AccountView | undefined;
  readonly models = new ScriptedClaude(() => new Date()).models;
  readonly modelListError = undefined;
  private readonly listeners = new Set<() => void>();
  constructor(public reading: ScriptedReading) {}
  async refreshAccount(): Promise<void> {
    const startedAt = new Date().toISOString();
    await new Promise(resolve => setImmediate(resolve));
    const updatedAt = new Date().toISOString();
    this.account = { limits: [], ...this.reading, startedAt, updatedAt, limitsObservedAt: updatedAt };
    for (const listener of this.listeners) listener();
  }
  onChange(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}
const session5h = (percent: number) => signedIn([usageRow("session", percent)]);

async function fixture(sessions: ScenarioSession[], claude: SetClaude, route: Parameters<typeof everywhere>, options: { cursor?: boolean } = {}): Promise<Engine> {
  h = await createHarness({ sessions, engineOptions: { claude } });
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10) });
  if (options.cursor) {
    const root = h.sandbox.root, bin = join(root, "bin");
    Object.assign(h.tools, { cursor: installCursorPicker(bin) });
    symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
    Object.assign(h.env, { HOME: root, PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
  }
  everywhere(...route);
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  await waitFor(() => !engine.readers.claude_code.state.pending && !engine.readers.codex.state.pending);
  await reviewCodexFixtureWarning(engine, h.env);
  await engine.refreshBilling();
  return engine;
}

/** Every row of Model defaults takes this first choice and these fallbacks. */
function everywhere(use: NonNullable<SavedSettings["fallback"]>["use"], first: object, fallbacks: object[]): void {
  const row = { first, fallbacks } as NonNullable<NonNullable<SavedSettings["rows"]>["standard"]>;
  writeSettings(h!.env, { fallback: { use: use!, threshold: 95 }, rows: Object.fromEntries(ROWS.map(name => [name, row])) });
}
async function change(engine: Engine, ...route: Parameters<typeof everywhere>) {
  everywhere(...route);
  engine.modelChoicesChanged();
  await engine.refreshBilling();
}
const ran = (engine: Engine, key = "1") => engine.record.phases[key]!.sessionIds.map(id => engine.sessionRecord(key, id)!);
/** Lets every queued reading, decision and command finish. */
const quiet = async (engine: Engine) => { for (let i = 0; i < 3; i++) { await new Promise(resolve => setTimeout(resolve, 150)); await engine.commands.settled(); await engine.settled(); } };

describe.skipIf(process.platform === "win32")("a usage-limit wait before the activity starts, with the fallback used for everything", () => {
  it("waits for the refused fallback's own account instead of launching it again at once, then launches it (AC-ROUTE-01, AC-ROUTE-02)", async () => {
    const claude = new SetClaude(session5h(100));
    const engine = await fixture([refusedBeforeWork, { actions: [{ text: "Working." }, { result: "Stopped early." }, { exit: 0 }] }], claude, ["everything", SOL, [OPUS]]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    // Readings that still show the limit full keep the wait.
    await claude.refreshAccount(); await quiet(engine);
    expect(engine.waitingPhaseKey()).toBe("1");
    expect(engine.record.phases["1"]!.stop).toBeUndefined();
    expect(h!.claudeCalls()).toHaveLength(1);
    // `kiln status` tells what the refused launch ran on and why, beside the forecast (AC-ROUTE-04).
    const status = statusProjection(readWork(stateRoot(h!.env), h!.stateDirectory), engine) as unknown as { plan_models: { id: string; launch_decision?: unknown }[] };
    expect(status.plan_models.find(row => row.id === "1")!.launch_decision).toMatchObject({ fallback: { used: true, slot: 1, forEverything: true, first: { agentId: "codex" } } });
    claude.reading = session5h(10);
    await claude.refreshAccount();
    await waitFor(() => ran(engine).length === 2);
    await engine.settled();
    expect(ran(engine)[1]).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: true, forEverything: true, slot: 1 } } });
    expect(engine.waitingPhaseKey()).toBeUndefined();
  });

  it("watches the fallback that was refused, not one that was skipped before it, and gives its fresh-session command (AC-ROUTE-01, AC-ROUTE-02)", async () => {
    const claude = new SetClaude(session5h(100));
    const engine = await fixture([refusedBeforeWork, { actions: [{ text: "Working." }, { result: "Stopped early." }, { exit: 0 }] }], claude, ["everything", COMPOSER, [NOT_OFFERED, OPUS]]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    expect(ran(engine)[0]).toMatchObject({ agentId: "claude_code", launch: { fallback: { slot: 2, skipped: [expect.stringContaining("Fallback 1")] } } });
    await claude.refreshAccount(); await quiet(engine);
    // Fallback 1 can't be used, and that neither stops the wait nor moves it to Codex's account.
    expect(engine.waitingPhaseKey()).toBe("1");
    expect(engine.waitAgent("1")).toBe("claude_code");
    expect(engine.standingChoice("1")).toMatchObject({ agentId: "claude_code", model: "opus", effort: "high" });
    // With the wait switched off, the stop's fresh session is the refused fallback's agent too.
    await engine.changeSettings({ resumeAfterUsageLimit: false });
    claude.reading = session5h(10);
    await claude.refreshAccount(); await quiet(engine);
    const stop = buildSnapshot(engine).needsYou!;
    expect(stop.phaseId).toBe("1");
    expect(stop.freshSessionCommand).toContain("claude");
    expect(stop.freshSessionCommand).not.toContain("codex");
    // kiln handoff gives the same agent, with Kiln running and stopped.
    const refused = engine.latestSession("1")!.sessionId;
    const fresh = async (running?: Engine) => (await handoffProjection(readWork(stateRoot(h!.env), h!.stateDirectory), refused, h!.env, running)).data as { fresh_session_instructions: { command: string } };
    const live = await fresh(engine);
    cacheSnapshot(engine, inspectionSnapshot(engine));
    for (const facts of [live, await fresh()]) {
      expect(facts.fresh_session_instructions.command).toContain("claude");
      expect(facts.fresh_session_instructions.command).not.toContain("codex");
    }
    expect(h!.claudeCalls()).toHaveLength(1);
  });

  it("ends once a fallback that was skipped can be used, though the one refused still can't (AC-ROUTE-01, AC-ROUTE-02)", async () => {
    const claude = new SetClaude(session5h(100));
    const engine = await fixture([refusedBeforeWork, refusedBeforeWork], claude, ["everything", COMPOSER, [OPUS, SOL]]);
    const signIn = (signedOut: boolean) => codex!.set({ dynamicRecord: true, stateDirectory: h!.stateDirectory, usage: codexUsage(10), signedOut });
    signIn(true);
    await engine.refreshAgents(); await engine.refreshBilling();
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    // Signed out of Codex, nothing else can take the launch, so a reading that still shows the limit full keeps the wait.
    await claude.refreshAccount(); await quiet(engine);
    expect(engine.waitingPhaseKey()).toBe("1");
    expect(h!.claudeCalls()).toHaveLength(1);
    signIn(false);
    await engine.refreshAgents(); await engine.refreshBilling();
    await claude.refreshAccount();
    await waitFor(() => engine.startedSessionOf("1") !== undefined, 30_000);
    expect(engine.startedSessionOf("1")).toMatchObject({ agentId: "codex", launch: { fallback: { slot: 2 } } });
  });

  it("ends on Codex once the fallback is changed to it and its reading shows usage left (AC-CHOICE-01, AC-ROUTE-05)", async () => {
    const claude = new SetClaude(session5h(100));
    const engine = await fixture([refusedBeforeWork], claude, ["everything", COMPOSER, [OPUS]]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    expect(engine.waitingPhaseKey()).toBe("1");
    await change(engine, "everything", COMPOSER, [SOL]);
    expect(engine.waitAgent("1")).toBe("codex");
    await engine.readers.codex.refresh();
    await waitFor(() => ran(engine).length === 2, 30_000);
    await engine.settled();
    expect(ran(engine)[1]).toMatchObject({ agentId: "codex", launch: { fallback: { forEverything: true, slot: 1 } } });
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  });
});

it.skipIf(!tmux)("ends a usage wait moved to Grok Build on Grok Build's own reading, and keeps it while Grok Build's limit is full (AC-CHOICE-01)", async () => {
  const claude = new SetClaude(session5h(100));
  const engine = await fixture([refusedBeforeWork], claude, ["never", OPUS, []], { cursor: true });
  const report = (percent: number) => writeFileSync(join(h!.sandbox.root, "cursor-usage.json"), JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: percent, resetsAt: new Date(Date.now() + 86_400_000).toISOString(), payAsYouGo: { mode: "disabled" }, partialFailure: null }));
  report(100);
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await engine.settled();
  expect(engine.waitingPhaseKey()).toBe("1");
  await change(engine, "never", COMPOSER, []);
  expect(await engine.loadCursorChoices([COMPOSER])).toBeUndefined();
  engine.modelChoicesChanged();
  expect(engine.waitAgent("1")).toBe("cursor");
  await engine.readers.cursor.readCursorAccount(); await quiet(engine);
  expect(engine.waitingPhaseKey()).toBe("1");
  expect(ran(engine)).toHaveLength(1);
  report(20);
  await engine.readers.cursor.readCursorAccount();
  await waitFor(() => ran(engine).length === 2, 30_000);
  await engine.settled();
  expect(ran(engine)[1]).toMatchObject({ agentId: "cursor" });
});

it("rechecks a launch hold on the activity's new choice once it changed (AC-CHOICE-01, AC-SPEND-01)", async () => {
  const claude = new SetClaude(session5h(10));
  const engine = await fixture([], claude, ["never", OPUS, []]);
  // The account turns into a separately billed one as the phase launches.
  const launch = engine as unknown as { launchReadiness(key: string, options?: unknown): Promise<boolean> };
  const ready = launch.launchReadiness.bind(launch);
  launch.launchReadiness = async (...args) => { const answer = await ready(...args); h!.env.ANTHROPIC_API_KEY = "held-launch-canary"; return answer; };
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await engine.settled();
  expect(engine.record.billing?.hold).toMatchObject({ phaseKey: "1", action: "launch", observed: { agentId: "claude_code", route: "metered" } });
  // Unchanged, Check again still judges Claude Code's billing.
  await engine.checkAgain(recoveryRequest(engine)); await engine.settled();
  expect(engine.record.billing?.hold).toMatchObject({ phaseKey: "1", observed: { agentId: "claude_code" } });
  await change(engine, "never", SOL, []);
  expect(await engine.checkAgain(recoveryRequest(engine))).toMatchObject({ ok: true });
  await waitFor(() => engine.startedSessionOf("1") !== undefined, 30_000);
  await engine.settled();
  expect(engine.startedSessionOf("1")).toMatchObject({ agentId: "codex" });
  expect(engine.record.billing?.hold).toBeUndefined();
  expect(h!.claudeCalls()).toEqual([]);
});

// AC-ROUTE-04: an activity held before its first session still tells the decision it was held on, after a restart too.
it("keeps the fallback decision of an activity held for billing before its first session, across a restart", async () => {
  const engine = await fixture([], new SetClaude(session5h(10)), ["everything", SOL, [OPUS]]);
  const launch = engine as unknown as { launchReadiness(key: string, options?: unknown): Promise<boolean> };
  const ready = launch.launchReadiness.bind(launch);
  launch.launchReadiness = async (...args) => { const answer = await ready(...args); h!.env.ANTHROPIC_API_KEY = "held-decision-canary"; return answer; };
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await engine.settled();
  expect(engine.record.billing?.hold).toMatchObject({ phaseKey: "1", action: "launch" });
  const decision = { fallback: { used: true, slot: 1, forEverything: true, first: { agentId: "codex" } } };
  const told = (one: Engine) => { const row = buildSnapshot(one).activities!.find(row => row.id === "1")!; return row.details ?? row.launchDecision; };
  expect(told(engine)).toMatchObject(decision);
  expect(told(h!.reopenFromDisk())).toMatchObject(decision);
  expect(h!.claudeCalls()).toEqual([]);
});

it("keeps the decision of a launch its own checks stopped, across a restart, until a later launch passes them (AC-ROUTE-04)", async () => {
  const engine = await fixture([{ actions: [{ result: "Stopped." }, { exit: 0 }] }], new SetClaude(session5h(97)), ["threshold", OPUS, [SOL]]);
  // Both accounts are past their threshold, and the method goes missing as the phase launches.
  const method = join(h!.env.CLAUDE_CONFIG_DIR!, "skills", "implement-from-requirements"), aside = `${method}-aside`;
  codex!.set({ dynamicRecord: true, stateDirectory: h!.stateDirectory, usage: codexUsage(99) });
  await engine.refreshAgents();
  const launch = engine as unknown as { launchReadiness(key: string, options?: unknown): Promise<boolean> };
  const ready = launch.launchReadiness.bind(launch);
  launch.launchReadiness = async (...args) => { if (!existsSync(aside)) renameSync(method, aside); return ready(...args); };
  const started = await engine.start({ refinementConfirmed: true });
  await engine.settled();
  expect(engine.record.phases["1"], JSON.stringify(started)).toMatchObject({ sessionIds: [], stop: expect.any(Object), unlaunchedRoute: { fallback: { used: false } } });
  const told = (one: Engine) => buildSnapshot(one).activities!.find(row => row.id === "1")!.launchDecision;
  expect(told(engine)).toMatchObject({ fallback: { used: false, threshold: 95, limit: { agent: "Claude Code", percent: 97 } } });
  const reopened = h!.reopenFromDisk();
  expect(told(reopened)).toEqual(told(engine));
  // Stopped before any session began, the accounts show the one its launch settled on, not today's first choice (Kiln Follow Your Run UI AC-ACCOUNTS-01).
  const { unlaunchedRoute } = reopened.record.phases["1"]!;
  reopened.record.phases["1"]!.unlaunchedRoute = { ...unlaunchedRoute!, fallback: { ...unlaunchedRoute!.fallback!, used: true, slot: 1 } } as typeof unlaunchedRoute & object;
  expect(reopened.accountsContext("1", false).subject).toMatchObject({ name: "phase 1", inUse: true, agentId: "codex" });
  reopened.record.phases["1"]!.unlaunchedRoute = unlaunchedRoute!;
  expect(reopened.accountsContext("1", false).subject).toMatchObject({ inUse: true, agentId: "claude_code" });
  renameSync(aside, method);
  // A later launch that stops in the decision itself leaves nothing of the earlier one's to tell.
  await reopened.refreshAgents();
  await change(reopened, "everything", OPUS, [NOT_OFFERED]);
  expect(await (reopened as unknown as typeof launch).launchReadiness("1")).toBe(false);
  expect(reopened.record.phases["1"]).toMatchObject({ sessionIds: [], stop: { kind: "selection" } });
  expect(told(reopened)).toBeUndefined();
  await change(reopened, "threshold", OPUS, [SOL]);
  await reopened.refreshAgents(); await reopened.refreshBilling(); await reopened.prepare(); await reopened.decide();
  await reopened.continue();
  await waitFor(() => reopened.startedSessionOf("1") !== undefined, 30_000);
  await reopened.settled();
  expect(reopened.record.phases["1"]!.unlaunchedRoute).toBeUndefined();
});

it.skipIf(process.platform === "win32")("goes on to the merge's next fallback when Kiln restarts after the provider refused one before any work (AC-ROUTE-03)", async () => {
  const SUMMARY = "Merged #218.";
  const markMerged = new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url).pathname;
  const claude = new SetClaude(session5h(10));
  const engine = await fixture([landingSession("src/intake.txt"), landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218),
    { actions: [{ bash: `git push -q origin HEAD:develop && node "${markMerged}" acme/acme-shop#218 "$(git rev-parse HEAD)"` }, { result: SUMMARY }, { exit: 0 }] }], claude, ["never", OPUS, []]);
  h!.useGithubOrigin();
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await engine.settled();
  expect(engine.record.completedAt, JSON.stringify(buildSnapshot(engine).needsYou)).toBeDefined();
  const head = git(h!.sandbox, engine.worktreePath, "rev-parse", "HEAD").trim();
  h!.setPullRequestViews({ "acme/acme-shop#218": recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head }) });
  expect((await engine.checkCompletedPlan()).status).toBe("awaiting_merge");
  // Codex runs another model than the one asked, so it refuses the merge before any work; Kiln dies deciding what follows.
  await change(engine, "everything", COMPOSER, [SOL, OPUS]);
  codex!.set({ dynamicRecord: true, stateDirectory: h!.stateDirectory, mismatch: true, usage: codexUsage(10) });
  // Before the press the offer tells the forecast from the first choice, and where each choice stands (AC-ROUTE-04).
  const offered = buildSnapshot(engine).afterDelivery!.mergeModel!;
  expect(offered).toMatchObject({ state: "will_run_on", choice: { agentId: "codex" }, fallback: { used: true, slot: 1, forEverything: true, first: { agentId: "cursor" } } });
  expect(offered.choices!.map(one => [one.slot, one.standing])).toEqual([[0, "skipped"], [1, "used"], [2, "alternative"]]);
  // The merge card names the agent the session starts on, not the first choice (Kiln Follow Your Run UI AC-MERGE-01).
  const card = buildSnapshot(engine).work!.find(one => one.key === MERGE_KEY)!;
  expect(card.strip.agent).toBe("Codex");
  expect(JSON.stringify(card.merge)).toContain("Merge with Codex");
  const deciding = engine as unknown as { decideLaunch: (...args: unknown[]) => Promise<unknown> };
  const decide = deciding.decideLaunch.bind(deciding);
  let stalled = false;
  deciding.decideLaunch = async (...args) => { if (args[2]) { stalled = true; return new Promise(() => {}); } return decide(...args); };
  expect(engine.commands.submit({ command_id: "merge-it", execution_id: engine.record.executionId!, status_token: engine.controlView().token, action: "merge", inputs: {} }).ok).toBe(true);
  await waitFor(() => stalled, 30_000);
  const refused = engine.latestSession(MERGE_KEY)!;
  expect(refused).toMatchObject({ agentId: "codex", runs: [{ preWorkRefusal: { kind: "selection" } }] });

  const reopened = h!.reopenFromDisk();
  await reopened.refreshAgents(); await reopened.refreshBilling();
  await reopened.prepare();
  // After Kiln stopped waiting for an instruction, the merge waits for Resume Kiln (Kiln Run It Again AC-HOLD-03).
  reopened.record.restartReviewBarrier = { releasedReceiptId: "a", releaseOperationId: "b", state: "ready" };
  await reopened.decide();
  expect(reopened.restartReview).toMatchObject({ activityKey: MERGE_KEY, action: "start" });
  expect(ran(reopened, MERGE_KEY)).toHaveLength(1);
  delete reopened.record.restartReviewBarrier;
  expect(await reopened.decide({ review: true })).toEqual({ kind: "start_merge" });
  expect(reopened.restartReview).toBeUndefined();
  await reopened.continue();
  await waitFor(() => !!reopened.record.afterDelivery?.merge?.closedAt, 30_000);
  expect(ran(reopened, MERGE_KEY)).toMatchObject([{ agentId: "codex" }, { agentId: "claude_code", launch: { decisionId: refused.launch!.decisionId, attemptedSlots: [1, 2], fallback: { slot: 2 } } }]);
  expect(reopened.record.afterDelivery!.merge!.summary).toBe(SUMMARY);
  // Afterwards its row and its details name the position that ran, the first choice and why Fallback 1 gave way (AC-ROUTE-04).
  const merged = buildSnapshot(reopened).activities!.find(row => row.id === MERGE_KEY)!;
  const decision = { used: true, slot: 2, first: { agentId: "cursor" }, skipped: [expect.stringContaining("Codex")] };
  expect(merged).toMatchObject({ model: { state: "ran_on", choice: { agentId: "claude_code" }, fallback: decision }, details: { agent: "Claude Code", fallback: decision } });
});
