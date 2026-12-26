// Both agents in one run (Kiln Phase Model Tiers, Phase 2: AC-AGENTS-01 to AC-AGENTS-04 and
// AC-PICK-07), through the engine against real Git with the stand-in claude, the Codex work
// stand-in and a scripted Claude account reader: Kiln checks, bills and shows every agent the run
// can use, a stop or wait follows its activity's own agent, and an activity that hasn't started
// goes on in a new session on its current choice, never reopening a conversation that ran on
// another choice.

import { afterEach, describe, expect, it, vi } from "vitest";
import { createHarness, landingSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { reviewCodexFixtureWarning, writeModelDefaults, writeSettings } from "../test-support/model-choices.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { Engine, type EngineOptions } from "./engine.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot, type PhaseView } from "./snapshot.js";
import { claudeCommand, codexCommand } from "./terminal-commands.js";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cacheSnapshot, handoffProjection, inspectionSnapshot, statusProjection } from "../control/projection.js";
import { releaseResult } from "../control/spool.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";

let harness: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

const DIRECTORY = "docs/prds/customer-returns";
const CODEX_MECHANICAL = { mechanical: { first: { agentId: "codex" as const, family: "sol", effort: "high" }, fallback: { agentId: "claude_code" as const, family: "sonnet", effort: "high" } } };

/** The fixture documents with Phase 2b mechanical, the rest unrated. */
function tieredFiles(): Record<string, string> {
  const files = prdDirectoryFiles();
  files["phase-2b-store-credit.md"] = files["phase-2b-store-credit.md"]!.replace(/\n\n/, "\n\n**Model tier:** mechanical - repeats the card refund flow.\n\n");
  return files;
}

/**
 * A harness whose engine reads the plan and, with `withCodex`, has the Codex work stand-in
 * installed beside the stand-in claude: the engine is made again so it sees Codex installed.
 */
async function fixture(sessions: ScenarioSession[], options: { withCodex?: boolean; engineOptions?: Partial<EngineOptions> } = {}): Promise<Harness> {
  harness = await createHarness({ sessions, files: tieredFiles(), ...(options.engineOptions ? { engineOptions: options.engineOptions } : {}) });
  const h = harness;
  if (options.withCodex) {
    codex = codexWorkFixture();
    Object.assign(h.tools, { codex: codex.options.executable });
    codex.configureEnvironment(h.env);
    codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory });
    h.engine.close();
    const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
    h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, ...options.engineOptions });
  }
  const read = readPlanAt(h.repository, DIRECTORY);
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  if (options.withCodex) await reviewCodexFixtureWarning(h.engine, h.env);
  return h;
}

const row = (engine: Engine, id: string): PhaseView => (buildSnapshot(engine).activities ?? buildSnapshot(engine).phases).find(one => one.id === id)!;
const agentEntry = (engine: Engine, agentId: "claude_code" | "codex") => buildSnapshot(engine).agents.find(entry => entry.agentId === agentId);

describe("Kiln checks every agent the run can use before Start (AC-AGENTS-01)", () => {
  it("refuses Start while an agent an activity runs on isn't installed, naming the agent, the remedy and the activities", async () => {
    const h = await fixture([landingSession("src/one.txt")]);
    writeModelDefaults(h.env, CODEX_MECHANICAL);
    h.engine.modelChoicesChanged();
    expect(h.engine.installed("codex")).toBe(false);
    expect(h.engine.neededBy()).toEqual({ claude_code: { activities: ["Phase 1", "Phase 3", "the delivery audit", "the test audit", "the pull request session"], fallbackOnly: false }, codex: { activities: ["Phase 2b"], fallbackOnly: false } });
    const answer = await h.engine.start({ refinementConfirmed: true });
    expect(answer).toMatchObject({ ok: false, status: 409, reason: expect.stringMatching(/^Codex isn't ready: Codex is not on PATH\. Install Codex .* or later and sign in with codex login\. Needed by Phase 2b\.$/) });
    expect(h.claudeCalls()).toEqual([]);
    expect(agentEntry(h.engine, "codex")).toMatchObject({ installed: false, neededBy: { activities: ["Phase 2b"], fallbackOnly: false }, readinessErrors: [expect.stringContaining("Codex is not on PATH")] });
    expect(buildSnapshot(h.engine).settings.models.problem).toBe((answer as { reason: string }).reason);
    // Said once, not again for the row whose choice names it.
    expect(buildSnapshot(h.engine).settings.models.otherHolds).toBeUndefined();
    // A second agent that isn't ready is said beside the first (Kiln Follow Your Run UI AC-START-07).
    writeSettings(h.env, { rows: { ...CODEX_MECHANICAL, audits: { first: { agentId: "cursor", model: "composer-2.5", parameters: {} }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } } } });
    h.engine.modelChoicesChanged();
    const { problem, otherHolds } = buildSnapshot(h.engine).settings.models;
    expect([problem, ...otherHolds ?? []]).toEqual([expect.stringMatching(/^Codex isn't ready: .* Needed by Phase 2b\.$/), expect.stringMatching(/^Cursor CLI isn't ready: .*Needed by the delivery audit/)]);
  });

  it("keeps Start available, with the warning, when only a fallback names an agent that isn't installed", async () => {
    const h = await fixture([landingSession("src/one.txt")]);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 90 });
    h.engine.modelChoicesChanged();
    expect(h.engine.neededBy().codex).toEqual({ activities: [], fallbackOnly: true });
    expect(h.engine.modelsProblem).toBeUndefined();
    const settings = buildSnapshot(h.engine).settings.models;
    expect(settings.fallback).toMatchObject({ enabled: true, thresholds: { claude_code: 90, codex: 90, cursor: 90 }, warning: { agent: "Codex", agentId: "codex", problem: expect.stringContaining("Codex is not on PATH"), remedy: "Install Codex, then press Refresh in the Accounts card." } });
    expect(agentEntry(h.engine, "codex")).toMatchObject({ installed: false, neededBy: { activities: [], fallbackOnly: true } });
    // With the switch off, an agent nothing needs isn't listed and blocks nothing.
    writeModelDefaults(h.env, {});
    h.engine.modelChoicesChanged();
    expect(h.engine.neededBy().codex).toBeUndefined();
    expect(agentEntry(h.engine, "codex")).toBeUndefined();
    expect(buildSnapshot(h.engine).settings.models.fallback.warning).toBeUndefined();
  });
});

describe("billing and the account panel for each agent (AC-AGENTS-02, AC-AGENTS-03)", () => {
  it("shows both agents' accounts and billing when activities run on each, marks the in-use one and limits over the threshold", async () => {
    const h = await fixture([landingSession("src/one.txt")], { withCodex: true });
    writeModelDefaults(h.env, CODEX_MECHANICAL, { enabled: true, threshold: 80 });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: { primary: { usedPercent: 0 } }, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 82, windowDurationMins: 10080, resetsAt: 1793000000 } }, other: { limitName: "Another allowance", primary: { usedPercent: 4 } } } } });
    h.engine.modelChoicesChanged();
    await h.engine.refreshAgents();
    await waitFor(() => !h.engine.billing.pending && !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    expect(h.engine.modelsProblem).toBeUndefined();
    const claude = agentEntry(h.engine, "claude_code")!;
    const codexEntry = agentEntry(h.engine, "codex")!;
    // Phase 1 is next on Claude. Phase 2b can also use Claude because Codex crossed its threshold.
    expect(claude).toMatchObject({ inUse: true, neededBy: { fallbackOnly: false }, billing: { executionId: h.engine.record.executionId } });
    expect(codexEntry).toMatchObject({ neededBy: { activities: [], fallbackOnly: true }, account: { agentId: "codex" }, billing: { next: { agentId: "codex", canApprove: false, canClear: false } } });
    expect(codexEntry.inUse).toBeUndefined();
    // The 82% window is at or above the 80% threshold and is marked; the 4% one isn't.
    const limits = codexEntry.account!.limits as { percent?: number; overThreshold?: true }[];
    expect(limits.find(limit => limit.percent === 82)).toMatchObject({ overThreshold: true });
    expect(limits.find(limit => limit.percent === 4)?.overThreshold).toBeUndefined();
  });

  it("marks Codex in use, account and all, while the current activity runs on it in a run that also uses Claude Code", async () => {
    const h = await fixture([landingSession("src/one.txt")], { withCodex: true });
    writeModelDefaults(h.env, CODEX_MECHANICAL);
    // Phase 2b's Codex session issues its first response (a reasoning item), so it has started, then holds its turn open.
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, itemFirst: true, hang: true, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: { primary: { usedPercent: 0 } }, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10 } } } } });
    h.engine.modelChoicesChanged();
    await h.engine.refreshAgents();
    await waitFor(() => !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await waitFor(() => h.engine.startedSessionOf("2b")?.agentId === "codex", 20_000);
    expect(h.engine.latestSession("1")!.agentId).toBe("claude_code");
    expect(h.engine.latestSession("2b")!.runs[0]?.endedAt).toBeUndefined();
    const snapshot = buildSnapshot(h.engine);
    // Claude Code is still needed by later activities, so it is listed, but only the current activity's agent is in use.
    expect(snapshot.agents.map(entry => entry.agentId)).toEqual(["claude_code", "codex"]);
    expect(snapshot.agents.filter(entry => entry.inUse).map(entry => entry.agentId)).toEqual(["codex"]);
    const codexEntry = snapshot.agents.find(entry => entry.agentId === "codex")!;
    expect(codexEntry.account).toMatchObject({ agentId: "codex", inUse: true });
    const claude = snapshot.agents.find(entry => entry.agentId === "claude_code")!;
    expect(claude.neededBy.activities).toContain("Phase 3");
    expect(claude.inUse).toBeUndefined();
    expect(claude.account).toMatchObject({ agentId: "claude_code" });
    expect(claude.account!.inUse).toBeUndefined();
  });

  it("reports the in-use agent's account in today's fields and every other needed agent in other_agents (kiln account)", async () => {
    const h = await fixture([landingSession("src/one.txt")], { withCodex: true });
    writeModelDefaults(h.env, CODEX_MECHANICAL, { enabled: true, threshold: 80 });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: { primary: { usedPercent: 0 } }, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 82, windowDurationMins: 10080, resetsAt: 1793000000 } }, other: { limitName: "Another allowance", primary: { usedPercent: 4 } } } } });
    h.engine.modelChoicesChanged();
    await h.engine.refreshAgents();
    await waitFor(() => !h.engine.billing.pending && !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    const status = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine, true);
    try {
      const account = status.account as { agent: string; other_agents: { agent: string; usage: { value: { over_threshold: boolean; percent?: number }[] | null }; billing: unknown }[]; fallback: unknown };
      expect(account.agent).toBe("claude_code");
      expect(account.fallback).toEqual({ enabled: true, use: "threshold", thresholds: { claude_code: 80, codex: 80, cursor: 80, antigravity: 95 }, threshold: 80 });
      expect(account.other_agents.map(other => other.agent)).toEqual(["codex"]);
      const usage = account.other_agents[0]!.usage.value!;
      expect(usage.find(row => row.percent === 82)?.over_threshold).toBe(true);
      expect(usage.find(row => row.percent === 4)?.over_threshold).toBe(false);
      expect(account.other_agents[0]!.billing).toMatchObject({ next: { agentId: "codex", canApprove: false, canClear: false } });
      expect(JSON.stringify(account)).not.toContain("selectionGeneration");
    } finally { releaseResult(status); }

    // The fallback setting is in force only while models are picked for each phase, and limits are marked against the
    // threshold only while the threshold setting is in force (Kiln Model Modes AC-MODE-03, AC-WHEN-02).
    const { writeSettings } = await import("../test-support/model-choices.js");
    type Account = { fallback?: unknown; usage: { value: Record<string, unknown>[] | null }; other_agents: { usage: { value: Record<string, unknown>[] | null } }[] };
    const accountNow = async (): Promise<Account> => {
      h.engine.modelChoicesChanged();
      await h.engine.refreshAgents();
      await waitFor(() => !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
      const projected = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine, true);
      try { return structuredClone(projected.account) as Account; } finally { releaseResult(projected); }
    };
    const marked = (account: Account) => [...(account.usage.value ?? []), ...account.other_agents.flatMap(other => other.usage.value ?? [])].filter(limit => "over_threshold" in limit);
    // One model: no fallback is reported, though the saved setting is the threshold, and no limit is marked.
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "codex", family: "sol", effort: "high" }, fallback: { use: "threshold", threshold: 80 } });
    const oneModel = await accountNow();
    expect(oneModel.fallback).toBeUndefined();
    expect(marked(oneModel)).toEqual([]);
    // For everything: the setting is reported as it is, and no limit is marked as above a threshold nothing reads.
    writeSettings(h.env, { fallback: { use: "everything", threshold: 80 }, rows: { audits: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } }, preflight: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "medium" } }, pull_request: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } } } });
    const everything = await accountNow();
    expect(everything.fallback).toEqual({ enabled: true, use: "everything", thresholds: { claude_code: 80, codex: 80, cursor: 80, antigravity: 95 }, threshold: 80 });
    expect(marked(everything)).toEqual([]);
    // Each agent's own threshold (Kiln Accounts and Usage AC-THRESH-04, AC-CLI-01): with agents set apart the one threshold
    // leaves the report, and Codex's 82% is read against Codex's 85, where Claude Code's 80 would have marked it.
    writeSettings(h.env, { rows: CODEX_MECHANICAL, fallback: { use: "threshold", thresholds: { claude_code: 80, codex: 85 } } });
    const apart = await accountNow();
    expect(apart.fallback).toEqual({ enabled: true, use: "threshold", thresholds: { claude_code: 80, codex: 85, cursor: 95, antigravity: 95 } });
    expect(apart.other_agents[0]!.usage.value!.find(row => row.percent === 82)?.over_threshold).toBe(false);
  });

  it("neither reads nor bills Claude Code while no activity or fallback needs it", async () => {
    const h = await fixture([], { withCodex: true });
    writeModelDefaults(h.env, Object.fromEntries((["demanding", "standard", "mechanical", "audits"] as const).map(row => [row, { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } }])));
    h.engine.modelChoicesChanged();
    expect(Object.keys(h.engine.neededBy())).toEqual(["codex"]);
    const claude = agentEntry(h.engine, "claude_code")!;
    // Installed, so its model list shows, but nothing else and nothing blocks.
    expect(claude.models?.length).toBeGreaterThan(0);
    expect(claude.spendingRoutes).toEqual([]); expect(claude.billing?.decisions ?? []).toEqual([]); expect(claude.account).toBeUndefined(); expect(claude.readinessErrors).toBeUndefined();
    await expect(h.engine.billingCommand("approval", {})).rejects.toMatchObject({ code: "invalid_request" });
  });
});

describe("the account panel for an agent only a fallback names, its threshold and its schedule (AC-AGENTS-03)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("shows an installed fallback-only Codex's account, marking a limit exactly at the threshold and not one just below", async () => {
    const h = await fixture([landingSession("src/one.txt")], { withCodex: true });
    // Every activity on Claude Code; only the fallback, switched on at 90%, names Codex.
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 90 });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: { primary: { usedPercent: 0 } }, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 90, windowDurationMins: 10080, resetsAt: 1793000000 } }, other: { limitName: "Another allowance", primary: { usedPercent: 89 } } } } });
    h.engine.modelChoicesChanged();
    await h.engine.refreshAgents();
    await waitFor(() => !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    expect(h.engine.neededBy().codex).toEqual({ activities: [], fallbackOnly: true });
    const claude = agentEntry(h.engine, "claude_code")!;
    const codexEntry = agentEntry(h.engine, "codex")!;
    expect(claude.inUse).toBe(true);
    expect(codexEntry).toMatchObject({ installed: true, neededBy: { activities: [], fallbackOnly: true }, account: { agentId: "codex", email: "proof@example.invalid", routingAccountId: "proof-account" } });
    expect(codexEntry.inUse).toBeUndefined();
    expect(codexEntry.account!.inUse).toBeUndefined();
    const limits = codexEntry.account!.limits as { percent?: number; overThreshold?: true }[];
    expect(limits.map(limit => limit.percent)).toEqual(expect.arrayContaining([90, 89]));
    // "A limit at or above the threshold is marked as above it": 90 at a 90% threshold is; 89 isn't.
    expect(limits.find(limit => limit.percent === 90)).toMatchObject({ overThreshold: true });
    expect(limits.find(limit => limit.percent === 89)?.overThreshold).toBeUndefined();
  });

  it("reads both agents' accounts again on the existing five-minute schedule, not before", async () => {
    // Only the readers' schedule is on the test's clock; every other timer runs for real.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const h = await fixture([landingSession("src/one.txt")], { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 90 });
    h.engine.modelChoicesChanged();
    await h.engine.refreshAgents();
    await waitFor(() => !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    expect(Object.keys(h.engine.neededBy()).sort()).toEqual(["claude_code", "codex"]);
    const reads = { claude_code: vi.spyOn(h.engine.readers.claude_code, "refresh"), codex: vi.spyOn(h.engine.readers.codex, "refresh") };
    // At least every five minutes while running (AC-USAGE-02 in Codex support for Kiln).
    vi.advanceTimersByTime(5 * 60_000 - 1);
    expect([reads.claude_code.mock.calls.length, reads.codex.mock.calls.length]).toEqual([0, 0]);
    vi.advanceTimersByTime(1);
    expect([reads.claude_code.mock.calls.length, reads.codex.mock.calls.length]).toEqual([1, 1]);
    vi.advanceTimersByTime(5 * 60_000);
    expect([reads.claude_code.mock.calls.length, reads.codex.mock.calls.length]).toEqual([2, 2]);
    await waitFor(() => !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
  });
});

/** A phase session refused by a usage limit at once, before any response. */
const refusedAtOnce = (reset: number): ScenarioSession => ({ actions: [{ zeroUsage: true, refuse: { rateLimitType: "five_hour", resetsAt: reset } }, { exit: 1 }] });

// This adapter can prove process-group settlement only on POSIX. The ordered-dispatch suite
// checks that Windows keeps the original conversation when it cannot establish settlement.
const afterSettledClaudeRefusal = it.runIf(process.platform !== "win32");

describe("an activity that hasn't started goes on in a new session (AC-PICK-07, AC-AGENTS-04)", () => {
  /** Phase 1 refused before any response and waiting, with the scripted account reader. */
  async function waitingBeforeStart(after: ScenarioSession[]) {
    let offset = 0;
    const now = () => new Date(Date.now() + offset);
    const claude = new ScriptedClaude(now);
    claude.queue(...Array.from({ length: 3 }, () => signedIn([usageRow("session", 40)])));
    const reset = Math.floor(Date.now() / 1000) + 3_600;
    const h = await fixture([refusedAtOnce(reset), ...after], { engineOptions: { claude, now } });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    const refused = h.engine.latestSession("1")!;
    expect(refused.firstResponseAt).toBeUndefined();
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    return { h, claude, reset, refused, advance: (ms: number) => void (offset += ms) };
  }

  afterSettledClaudeRefusal("launches a new session on the changed choice when its account has usage, never resuming the refused conversation", async () => {
    const s = await waitingBeforeStart([landingSession("src/one.txt")]);
    // The person moves Phase 1 to Sonnet while it waits: the refusal says nothing about that choice.
    writeModelDefaults(s.h.env, { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } });
    s.h.engine.modelChoicesChanged();
    expect(row(s.h.engine, "1").model).toMatchObject({ state: "will_run_on", choice: { model: "sonnet", effort: "low" } });
    // A weekly Opus window at 100% doesn't count for Sonnet; no counted limit at 100% ends the wait.
    const opusWeek = { ...usageRow("weekly_all", 100), scope: { by: "model" as const, name: "opus" } };
    const resetsAt = new Date(Date.now() + 5_400_000).toISOString();
    s.claude.deliver(signedIn([opusWeek, usageRow("session", 100, resetsAt)]));
    expect(s.h.engine.waitingPhaseKey()).toBe("1");
    // That one began before the refusal, so Kiln asks for another.
    await waitFor(() => s.claude.waiting);
    s.claude.deliver(signedIn([opusWeek, usageRow("session", 100, resetsAt)]));
    // The limit that holds the new choice, not the one that refused the old (Kiln Follow Your Run UI AC-STOP-04).
    expect(buildSnapshot(s.h.engine).work![0]!.wait).toMatchObject({ limit: { label: "5-hour window", resetsAt, automaticResume: { at: new Date(Date.parse(resetsAt) + 60_000).toISOString() } }, resumeNow: true });
    expect(s.h.claudeCalls()).toHaveLength(1);
    s.claude.queue(signedIn([opusWeek, usageRow("session", 10)]), signedIn([usageRow("session", 10)]), signedIn([usageRow("session", 10)]));
    void s.claude.refreshAccount();
    await waitFor(() => s.h.engine.isPhaseDone("1"));
    await s.h.engine.settled();
    // The refused launch, then the new session (later calls are the next phases).
    const calls = s.h.claudeCalls();
    const fresh = s.h.engine.latestSession("1")!;
    expect(fresh.sessionId).not.toBe(s.refused.sessionId);
    expect(fresh).toMatchObject({ model: "sonnet", effort: "low", relaunchOf: { sessionId: s.refused.sessionId, run: 0 } });
    expect(fresh.runs[0]!.cause).toBe("launch");
    expect(calls[1]!.args).not.toContain("--resume");
    expect(calls[1]!.args).toEqual(expect.arrayContaining(["--model", "sonnet", "--effort", "low"]));
  });

  afterSettledClaudeRefusal("ends the wait with a stop naming the choice, where it came from and where to change it, when its agent isn't installed (AC-PICK-06)", async () => {
    const s = await waitingBeforeStart([]);
    // While Phase 1 waits, Model defaults moves it to Codex, which isn't installed here.
    writeModelDefaults(s.h.env, { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } });
    s.h.engine.modelChoicesChanged();
    // The wait's next reading, as its timer asks for one.
    (s.h.engine as unknown as { askReading(): void }).askReading();
    await waitFor(() => s.h.engine.stoppedPhaseKey() === "1"); await s.h.engine.settled();
    expect(s.h.engine.waitingPhaseKey()).toBeUndefined();
    const facts = buildSnapshot(s.h.engine).needsYou!.checks.flatMap(check => check.facts.map(fact => typeof fact === "string" ? fact : (fact as { text: string }).text));
    expect(facts).toEqual([expect.stringMatching(/^Phase 1 runs on Codex · GPT Sol · high from Model defaults \(Standard row\): Codex is not on PATH\. Install Codex .* and sign in with codex login\. Change the Standard row in Model defaults\.$/)]);
    // Nothing ran in its place.
    expect(s.h.claudeCalls()).toHaveLength(1);
  });

  afterSettledClaudeRefusal("gives the person's reply to a new session on the current choice, and withdraws the reopen command once the choice changes", async () => {
    const h = await fixture([refusedAtOnce(Math.floor(Date.now() / 1000) + 3_600), landingSession("src/one.txt")], { withCodex: true });
    expect(await h.engine.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    const refused = h.engine.latestSession("1")!;
    // Unchanged choice: the saved conversation may be reopened in a terminal, as today.
    expect(h.engine.reopenMatchesChoice("1", refused)).toBe(true);
    // With Kiln not running, `kiln handoff` reads the snapshot Kiln saved last: the choice is unchanged, so it reopens.
    const offline = async () => { cacheSnapshot(h.engine, inspectionSnapshot(h.engine)); return (await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), refused.sessionId, h.env)).data as Record<string, unknown>; };
    expect((await offline()).resume_command).toEqual(expect.stringContaining(refused.sessionId));
    // Moved to Codex: the reopen command is withdrawn and the terminal gets Codex's fresh-session command (AC-PICK-07).
    writeModelDefaults(h.env, { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } });
    h.engine.modelChoicesChanged();
    await h.engine.refreshBilling();
    expect(h.engine.reopenMatchesChoice("1", refused)).toBe(false);
    const stop = buildSnapshot(h.engine).needsYou!;
    expect(stop.resumeCommand).toBeUndefined();
    expect(stop.freshSessionCommand).toBe(codexCommand(h.engine.sessionFolder));
    // The account to change is still that of the agent whose limit is used up (Kiln Follow Your Run UI AC-STOP-04).
    expect(buildSnapshot(h.engine).work![0]!.terminal).toMatchObject({ command: expect.stringContaining("codex"), also: { command: "claude auth login" } });
    // `kiln handoff` says why it returns no reopen command, and gives the fresh-session instructions.
    const handoff = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), refused.sessionId, h.env, h.engine);
    expect(handoff.data).toMatchObject({ resume_command: null, resume_argv: null, reason: expect.stringContaining("isn't reopened"), fresh_session_instructions: { command: expect.stringContaining("codex") } });
    // And with Kiln not running, from the saved snapshot's row: no reopen command, the reason, and Codex's fresh-session command.
    expect(await offline()).toMatchObject({ resume_command: null, resume_argv: null, resumable: false, reason: expect.stringContaining("isn't reopened. Start a fresh Codex session"), fresh_session_instructions: { command: codexCommand(h.engine.sessionFolder) } });
    // A choice that can't be used (Model defaults that don't parse) isn't the one the session ran on either: offline, nothing is reopened.
    writeFileSync(h.engine.modelDefaultsFile, "{ broken");
    h.engine.modelChoicesChanged();
    await h.engine.refreshBilling();
    expect(await offline()).toMatchObject({ resume_command: null, resumable: false, fresh_session_instructions: { command: claudeCommand(h.engine.sessionFolder) } });
    // Back on its own choice, the person's reply goes to a new session, with the reply in its first message.
    writeModelDefaults(h.env, {});
    h.engine.modelChoicesChanged();
    await h.engine.refreshBilling();
    expect(h.engine.resumeOffered("1")).toBe(true);
    expect(await h.engine.resume({ ...recoveryRequest(h.engine), note: "The import is merged now." })).toMatchObject({ ok: true });
    await waitFor(() => h.engine.isPhaseDone("1")); await h.engine.settled();
    const fresh = h.engine.latestSession("1")!;
    expect(fresh.sessionId).not.toBe(refused.sessionId);
    const call = h.claudeCalls()[1]!;
    expect(call.args).not.toContain("--resume");
    expect(call.prompt).toContain("The import is merged now.");
  });

  afterSettledClaudeRefusal("withdraws `kiln handoff`'s reopen command with Kiln not running after a Model defaults or tier change made once Kiln stopped", async () => {
    const h = await fixture([refusedAtOnce(Math.floor(Date.now() / 1000) + 3_600)], { withCodex: true });
    await waitFor(() => !h.engine.readers.codex.state.pending);
    expect(await h.engine.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    const refused = h.engine.latestSession("1")!;
    // Kiln saves its last snapshot and stops; nothing changes the saved snapshot afterwards.
    cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
    h.engine.close();
    const offline = async () => (await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), refused.sessionId, h.env)).data as Record<string, unknown>;
    expect((await offline()).resume_command).toEqual(expect.stringContaining(refused.sessionId));
    // `kiln model-defaults` moves the Standard row to Codex with no controller: the reopen command is withdrawn.
    writeModelDefaults(h.env, { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } });
    expect(await offline()).toMatchObject({ resume_command: null, resume_argv: null, resumable: false, reason: expect.stringContaining("isn't reopened. Start a fresh Codex session"), fresh_session_instructions: { command: codexCommand(h.engine.sessionFolder) } });
    // The same row's effort only: the agent stays, but the model choice no longer matches.
    writeModelDefaults(h.env, { standard: { first: { agentId: "claude_code", family: refused.model, effort: "low" } } });
    expect(await offline()).toMatchObject({ resume_command: null, resume_argv: null, fresh_session_instructions: { command: claudeCommand(h.engine.sessionFolder) } });
    writeModelDefaults(h.env, {});
    expect((await offline()).resume_command).toEqual(expect.stringContaining(refused.sessionId));
    // A tier change in the phase document: Phase 1 is now mechanical, whose row runs on Codex.
    writeModelDefaults(h.env, CODEX_MECHANICAL);
    expect((await offline()).resume_command).toEqual(expect.stringContaining(refused.sessionId));
    const file = join(h.engine.worktreePath, DIRECTORY, "phase-1-return-intake.md");
    writeFileSync(file, readFileSync(file, "utf8").replace(/\n\n/, "\n\n**Model tier:** mechanical - one form.\n\n"));
    expect(await offline()).toMatchObject({ resume_command: null, resume_argv: null, fresh_session_instructions: { command: codexCommand(h.engine.sessionFolder) } });
  });

  it("launches nothing while a session's history exists but can't be read, and stops with the reason", async () => {
    const h = await fixture([refusedAtOnce(Math.floor(Date.now() / 1000) + 3_600)]);
    expect(await h.engine.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const refused = h.engine.latestSession("1")!;
    // The session is recorded as a Codex one whose thread Kiln can't reach: Codex isn't installed.
    refused.agentId = "codex"; refused.conversation = { threadId: "thread-unreachable" } as NonNullable<typeof refused.conversation>;
    const { writeSessionRecord } = await import("../state/records.js");
    writeSessionRecord(h.stateDirectory, refused);
    expect(await h.engine.readStart("1")).toBe("unknown");
    expect(h.engine.resumeOffered("1")).toBe(false);
    expect(h.engine.unknownStarts.get("1")).toContain("Codex isn't installed");
    // A launch stops with the reason; Check again reads the history again and keeps the stop while it still can't be read.
    expect(await h.engine.startAgain()).toMatchObject({ ok: true }); await h.engine.settled();
    expect(h.engine.record.phases["1"]!.stop).toMatchObject({ kind: "selection" });
    await h.engine.checkAgain(); await h.engine.settled();
    expect(buildSnapshot(h.engine).needsYou?.checks).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Whether the activity has started", passed: false })]));
    expect(h.claudeCalls()).toHaveLength(1);
  });

  afterSettledClaudeRefusal("goes to Needs you when the launch ending a wait is refused again by the same limit on the same account (AC-AUTO-05 across sessions)", async () => {
    const s = await waitingBeforeStart([refusedAtOnce(Math.floor(Date.now() / 1000) + 3_600)]);
    s.claude.queue(signedIn([usageRow("session", 10)]), signedIn([usageRow("session", 10)]), signedIn([usageRow("session", 10)]));
    s.claude.deliver(signedIn([usageRow("session", 10)]));
    await waitFor(() => s.h.engine.stoppedPhaseKey() === "1"); await s.h.engine.settled();
    const relaunched = s.h.engine.latestSession("1")!;
    expect(relaunched.sessionId).not.toBe(s.refused.sessionId);
    expect(relaunched.relaunchOf).toEqual({ sessionId: s.refused.sessionId, run: 0 });
    expect(s.h.engine.waitingPhaseKey()).toBeUndefined();
    expect(s.h.engine.record.phases["1"]!.stop!.limit).toMatchObject({ refusedAgainAt: relaunched.runs[0]!.startedAt });
    expect(s.h.claudeCalls()).toHaveLength(2);
  });

  afterSettledClaudeRefusal("ends the wait with the selection stop when a reading finds the current choice can't be used", async () => {
    const s = await waitingBeforeStart([]);
    writeModelDefaults(s.h.env, { standard: { first: { agentId: "claude_code", family: "mythos", effort: "high" } } });
    s.h.engine.modelChoicesChanged();
    // The wait's next reading, as its timer asks for one.
    (s.h.engine as unknown as { askReading(): void }).askReading();
    await waitFor(() => s.h.engine.stoppedPhaseKey() === "1");
    expect(s.h.engine.waitingPhaseKey()).toBeUndefined();
    expect(s.h.engine.record.phases["1"]!.stop).toMatchObject({ kind: "selection", checks: [{ facts: [expect.stringContaining("Mythos")] }] });
    expect(s.h.claudeCalls()).toHaveLength(1);
  });
});

describe("a Codex wait before the start (AC-PICK-07, AC-AGENTS-04)", () => {
  it("says when the limit of the agent the work moved to resets (Kiln Follow Your Run UI AC-STOP-04)", async () => {
    const h = await fixture([refusedAtOnce(Math.floor(Date.now() / 1000) + 3_600)], { withCodex: true });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    writeModelDefaults(h.env, { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } });
    h.engine.modelChoicesChanged();
    const wait = () => buildSnapshot(h.engine).work![0]!.wait!;
    const resets = Math.floor(Date.now() / 1000) + 9_000;
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: false, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: resets } } } } });
    await h.engine.refreshAgents(); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    expect(wait()).toMatchObject({ agent: "Codex", moved: true, limit: { agentId: "codex", resetsAt: new Date(resets * 1000).toISOString(), resetPassed: false } });
  });

  it("resumes the submitted Codex turn on its conversation once when usage is allowed", async () => {
    const h = await fixture([], { withCodex: true });
    const set = (value: Record<string, unknown>) => codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usageRefusal: true, ...value });
    const refresh = async (value: Record<string, unknown>) => { set(value); await h.engine.refreshAgents(); await h.engine.refreshAgents(); await h.engine.settled(); };
    const threads = () => codex!.calls().filter(call => call.method === "thread/start");
    set({ ordinaryUsageAllowed: false });
    const { runPrdOn } = await import("../test-support/model-choices.js");
    await runPrdOn(h.engine);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    await h.engine.refreshAgents(); await h.engine.settled();
    const refused = h.engine.latestSession("1")!;
    // Refused before the model issued anything: the phase hasn't started, and its wait reads Codex.
    expect(h.engine.waitingPhaseKey()).toBe("1");
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    expect(h.engine.waitAgent("1")).toBe("codex");
    expect(threads()).toHaveLength(1);
    await refresh({ ordinaryUsageAllowed: true });
    await waitFor(() => h.engine.latestSession("1")?.runs[1]?.endedAt !== undefined);
    await h.engine.refreshAgents(); await h.engine.settled();
    const fresh = h.engine.latestSession("1")!;
    expect(fresh.sessionId).toBe(refused.sessionId);
    expect(fresh.runs[1]).toMatchObject({ cause: "limit_resume", codex: { automaticUsageEvidence: { accountId: "proof-account" } } });
    expect(fresh.conversation?.threadId).toBe(refused.conversation?.threadId);
    expect(threads()).toHaveLength(1);
    // The original conversation owns the retry. An unchanged allowance cannot start another turn.
    const consumed = fresh.codex?.usageRecovery?.consumed;
    expect(consumed).toMatchObject({ accountId: "proof-account" });
    expect(h.engine.waitingPhaseKey()).toBe("1");
    await refresh({ ordinaryUsageAllowed: true });
    expect(threads()).toHaveLength(1);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(2);
    expect(h.engine.latestSession("1")!.codex?.usageRecovery?.consumed).toEqual(consumed);
    expect(buildSnapshot(h.engine).waiting?.limit.recovery?.reason).toContain("Unchanged permission cannot retry");
    expect(h.claudeCalls()).toEqual([]);
  });

  afterSettledClaudeRefusal("moves a Claude Code wait to Codex when the choice moves there, and launches on Codex once its usage is allowed", async () => {
    const now = () => new Date();
    const claude = new ScriptedClaude(now);
    claude.queue(...Array.from({ length: 4 }, () => signedIn([usageRow("session", 40)])));
    const h = await fixture([refusedAtOnce(Math.floor(Date.now() / 1000) + 3_600)], { withCodex: true, engineOptions: { claude, now } });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, ordinaryUsageAllowed: false });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    expect(h.engine.waitAgent("1")).toBe("claude_code");
    const refused = h.engine.latestSession("1")!;
    writeModelDefaults(h.env, { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } });
    h.engine.modelChoicesChanged();
    expect(h.engine.waitAgent("1")).toBe("codex");
    // Claude Code's account freeing up no longer ends the wait; Codex's reading does.
    claude.deliver(signedIn([usageRow("session", 0)]));
    expect(h.engine.waitingPhaseKey()).toBe("1");
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, ordinaryUsageAllowed: true });
    // Claude Code is still needed by the other phases, so its reader answers too.
    for (let i = 0; i < 8; i++) claude.queue(signedIn([usageRow("session", 0)]));
    await h.engine.readers.codex.refresh(); await h.engine.readers.codex.refresh();
    await waitFor(() => h.engine.latestSession("1")?.agentId === "codex" && h.engine.latestSession("1")!.runs[0]?.endedAt !== undefined);
    await h.engine.settled();
    const fresh = h.engine.latestSession("1")!;
    expect(fresh).toMatchObject({ agentId: "codex", relaunchOf: { sessionId: refused.sessionId, run: 0 }, runs: [{ cause: "launch" }] });
    expect(h.claudeCalls()).toHaveLength(1);
  });
});

describe("Claude Code's billing approval follows why it is needed (AC-AGENTS-02)", () => {
  it("holds Start on a missing approval when an activity runs on Claude Code, but not when only a fallback names it", async () => {
    const h = await fixture([], { withCodex: true });
    h.env.KILN_STANDIN_API_ORG = "fixture-api-org";
    h.env.ANTHROPIC_API_KEY = "fallback-billing-canary";
    await h.engine.refreshAgents(); await h.engine.refreshBilling();
    await waitFor(() => !h.engine.billing.pending && !h.engine.readers.claude_code.state.pending);
    expect(h.engine.billing.view).toMatchObject({ canLaunch: false, next: { route: "metered" } });
    // The refusal names the first activity held, the account's card and what to do there (Kiln Home Status and Navigation AC-BILL-01).
    const refused = await h.engine.start({ refinementConfirmed: true });
    expect(refused).toMatchObject({ ok: false, reason: "Billing holds Phase 1. Allow separate charges in the Anthropic API card." });
    expect(h.engine.record.startedAt).toBeUndefined();
    // Every activity on Codex, Claude Code only a fallback: the unapproved metered route leaves Start available, with the warning.
    writeModelDefaults(h.env, Object.fromEntries((["demanding", "standard", "mechanical", "audits"] as const).map(row => [row, { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } }])), { enabled: true, threshold: 95 });
    h.engine.modelChoicesChanged();
    await waitFor(() => !h.engine.billing.pending && !h.engine.readers.codex.state.pending);
    expect(h.engine.neededBy().claude_code).toEqual({ activities: [], fallbackOnly: true });
    // Documents found shows Claude Code's billing summary, metered and not approved, though only a fallback names it.
    expect(agentEntry(h.engine, "claude_code")!.billing).toMatchObject({ canLaunch: false, next: { agentId: "claude_code", route: "metered", approved: false } });
    expect(h.engine.modelsProblem).toBeUndefined();
    expect(buildSnapshot(h.engine).settings.models.fallback.warning).toMatchObject({ agentId: "claude_code", remedy: "Allow separate charges in the Anthropic API card." });
    expect(h.claudeCalls()).toEqual([]);
    // The launch check uses the agent of the activity about to launch: Phase 1 launches on Codex.
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true }); await h.engine.settled();
    expect(codex!.calls().some(call => call.method === "thread/start")).toBe(true);
    expect(h.engine.latestSession("1")!.agentId).toBe("codex");
    expect(h.claudeCalls()).toEqual([]);
  });

  it("keeps each agent's billing at its own latest launch in a run on both agents", async () => {
    const h = await fixture([landingSession("src/one.txt")], { withCodex: true });
    writeModelDefaults(h.env, CODEX_MECHANICAL);
    h.engine.modelChoicesChanged();
    await h.engine.refreshAgents();
    await waitFor(() => !h.engine.billing.pending && !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    // Phase 1 lands on Claude Code; Phase 2b then launches on Codex.
    await waitFor(() => h.engine.latestSession("2b")?.runs[0]?.endedAt !== undefined); await h.engine.settled();
    expect(h.engine.latestSession("1")!.agentId).toBe("claude_code");
    expect(h.engine.latestSession("2b")!.agentId).toBe("codex");
    const lastLaunch = h.engine.record.billing!.lastLaunch!;
    expect(lastLaunch.claude_code).toMatchObject({ agentId: "claude_code" });
    expect(lastLaunch.codex).toMatchObject({ agentId: "codex" });
    expect(agentEntry(h.engine, "claude_code")!.billing?.lastLaunch).toMatchObject({ agentId: "claude_code" });
    expect(agentEntry(h.engine, "codex")!.billing?.lastLaunch).toMatchObject({ agentId: "codex" });
  });
});

describe("a phase its session split (AC-AGENTS-03)", () => {
  it("keeps the launched phase's agent for its first child in the needed agents and the in-use mark", async () => {
    // Phase 1's session, on Claude Code, splits it and rates 1a mechanical, which Model defaults puts on Codex.
    const child = "# Phase 1a: Intake form\n\n**Model tier:** mechanical - one form.\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone.\n";
    // 1b, which no session has launched, has its own tier line, read from the split's documents (AC-TIER-01).
    const sibling = "# Phase 1b: Intake email\n\n**Model tier:** mechanical - one email template.\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nPhase 1a.\n";
    const split: ScenarioSession = { actions: [{ text: "Splitting Phase 1." }, { split: [{ id: "1a", slug: "intake-form", title: "Intake form" }, { id: "1b", slug: "intake-email", title: "Intake email" }] }, { write: { path: `${DIRECTORY}/phase-1a-intake-form.md`, content: child } }, { write: { path: `${DIRECTORY}/phase-1b-intake-email.md`, content: sibling } }, { commit: "docs: split phase 1" }, { push: true }, { result: "Split Phase 1; 1a is next." }] };
    const h = await fixture([split], { withCodex: true });
    writeModelDefaults(h.env, CODEX_MECHANICAL);
    h.engine.modelChoicesChanged();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.plan?.find(phase => phase.id === "1")?.splitInto).toEqual(["1a", "1b"]);
    expect(h.engine.startedSessionOf("1")?.agentId ?? "claude_code").toBe("claude_code");
    const snapshot = buildSnapshot(h.engine);
    expect(snapshot.needsYou?.phaseId).toBe("1a");
    // 1a's facts are Phase 1's: it needs Claude Code, which its session runs on, not its own tier's Codex.
    const needs = h.engine.neededBy();
    expect(needs.claude_code?.activities).toContain("Phase 1a");
    expect(needs.codex?.activities ?? []).not.toContain("Phase 1a");
    expect(needs.codex?.activities).toContain("Phase 2b");
    expect(needs.codex?.activities).toContain("Phase 1b");
    const oneB = [...(snapshot.activities ?? []), ...snapshot.phases].find(one => one.id === "1b")!;
    expect(oneB.tier).toEqual({ value: "mechanical", reason: "one email template." });
    expect(oneB.model).toMatchObject({ state: "will_run_on", choice: { agent: "Codex" }, from: "model_defaults" });
    expect(snapshot.agents.filter(entry => entry.inUse).map(entry => entry.agentId)).toEqual(["claude_code"]);
    // Its session has started it, so its model can't be changed (AC-PICK-05).
    expect(h.engine.modelChangeRefusal("1a", "Phase 1a")).toBe("Phase 1a has started, so it keeps the agent, model and effort it started on.");
  });
});

// Kiln Home Status and Navigation, Phase 4: the spending card's content moves to each account's card and each activity's row.
describe("billing shows in each account's card, and each activity's choices on its row (AC-BILL-01 to AC-BILL-03, AC-BILL-05, AC-BILL-06)", () => {
  const settled = (h: Harness) => waitFor(() => !h.engine.billing.pending && !h.engine.readers.claude_code.state.pending && !h.engine.readers.codex.state.pending);
  const choices = (engine: Engine, id: string) => row(engine, id).model!.choices!.map(choice => ({ slot: choice.slot, agent: choice.choice.agent, standing: choice.standing, ...(choice.why ? { why: choice.why } : {}) }));
  const meteredClaude = async (h: Harness) => {
    h.env.KILN_STANDIN_API_ORG = "fixture-api-org";
    h.env.ANTHROPIC_API_KEY = "fallback-billing-canary";
    await h.engine.refreshAgents(); await h.engine.refreshBilling();
    await settled(h);
  };
  const codexFirst = (h: Harness) => {
    writeModelDefaults(h.env, Object.fromEntries((["demanding", "standard", "mechanical", "audits"] as const).map(tier => [tier, { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } }])), { enabled: true, threshold: 95 });
    h.engine.modelChoicesChanged();
  };

  it("gives a run on subscriptions one card for each account, with no warning, tick or hold (AC-BILL-03)", async () => {
    const h = await fixture([], { withCodex: true });
    writeModelDefaults(h.env, CODEX_MECHANICAL, { enabled: true, threshold: 95 });
    h.engine.modelChoicesChanged();
    await h.engine.refreshBilling(true); await settled(h);
    const view = buildSnapshot(h.engine);
    expect(view.billingCards.map(card => { const shown: Partial<typeof card> = { ...card }; delete shown.reading; return shown; })).toEqual([
      { id: "claude_code:alex@acme-shop.dev:Claude subscription", agentId: "claude_code", agent: "Claude Code", title: "Claude subscription", identity: "alex@acme-shop.dev", organization: "org-alex", line: "Billing follows your Claude account settings.", billed: "subscription", pending: false },
      { id: "codex:proof@example.invalid:ChatGPT personal credits", agentId: "codex", agent: "Codex", title: "ChatGPT account", identity: "proof@example.invalid", plan: "pro", line: "Billing follows your ChatGPT account settings.", settingsUrl: "https://chatgpt.com/codex/settings/usage", billed: "subscription", pending: false },
    ]);
    expect(view.settings.models.spendingHold).toBeUndefined();
    // Each activity's row says where its choices stand, once, in order: used, an alternative, or skipped with why (AC-BILL-05).
    expect(choices(h.engine, "1")).toEqual([{ slot: 0, agent: "Claude Code", standing: "used" }, { slot: 1, agent: "Codex", standing: "skipped", why: "Codex's usage couldn't be read." }]);
    expect(choices(h.engine, "2b")).toEqual([{ slot: 0, agent: "Codex", standing: "used" }, { slot: 1, agent: "Claude Code", standing: "alternative", why: "used if Codex reaches 95% of its limit" }]);
    // `kiln status` carries the same cards and choices as the page.
    const status = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine, true);
    try {
      const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
      expect(plain(status.billing_cards)).toEqual(plain(buildSnapshot(h.engine).billingCards));
      const models = status.plan_models as { id: string; model: { choices?: unknown } }[];
      expect(plain(models.find(one => one.id === "2b")!.model.choices)).toEqual(plain(row(h.engine, "2b").model!.choices));
      expect(models.find(one => one.id === "2b")!.model.choices).toHaveLength(2);
    } finally { releaseResult(status); }
  });

  it("warns of separate charges in the paying account's card, names who would use the route, and holds Start until they are allowed there (AC-BILL-01, AC-BILL-02)", async () => {
    const h = await fixture([landingSession("src/one.txt")], { withCodex: true });
    await meteredClaude(h);
    const paying = () => buildSnapshot(h.engine).billingCards.find(card => card.agentId === "claude_code")!;
    expect(buildSnapshot(h.engine).billingCards.map(card => [card.title, card.billed])).toEqual([["Anthropic API", "separate"], ["ChatGPT account", "subscription"]]);
    expect(paying()).toMatchObject({ id: "claude_code:fixture-api-org:Anthropic API", identity: "fixture-api-org", held: true,
      separate: { terms: "API inference, including delegated work, from the first request. Organization limit unreadable, potentially uncapped.", canAccept: true,
        usedBy: ["Phase 1", "Phase 2b", "Phase 3", "the delivery audit", "the test audit", "the pull request session"].map(activity => ({ activity, as: "First choice" })) } });
    expect(paying().separate!.accepted).toBeUndefined();
    // The warning is on the paying account's card only.
    expect(buildSnapshot(h.engine).billingCards.find(card => card.agentId === "codex")).not.toHaveProperty("separate");
    // The page's reason and Start's refusal are one reading, and it names the card, never a spending review.
    const hold = "Billing holds Phase 1. Allow separate charges in the Anthropic API card.";
    expect(buildSnapshot(h.engine).settings.models.spendingHold).toBe(hold);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: hold });
    expect(h.engine.record.startedAt).toBeUndefined();
    expect(choices(h.engine, "1")).toEqual([{ slot: 0, agent: "Claude Code", standing: "used", why: "once separate charges are allowed in the Anthropic API card" }]);
    // The card's tick accepts the reading the card names; the rules for what may start are unchanged.
    await h.engine.billingCommand("approval", { executionId: paying().separate!.executionId, readingId: paying().separate!.readingId, approved: true, kind: "paid" });
    expect(paying().separate).toMatchObject({ accepted: { at: expect.any(String) }, canAccept: false });
    expect(paying()).not.toHaveProperty("held");
    expect(buildSnapshot(h.engine).settings.models.spendingHold).toBeUndefined();
    expect(choices(h.engine, "1")).toEqual([{ slot: 0, agent: "Claude Code", standing: "used" }]);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true }); await h.engine.settled();
    expect(h.claudeCalls().length).toBeGreaterThan(0);
  });

  it("names the activities that would use a separately billed fallback, as the fallback, without holding Start (AC-BILL-02, AC-BILL-05)", async () => {
    const h = await fixture([], { withCodex: true });
    await meteredClaude(h);
    codexFirst(h);
    await settled(h);
    const view = buildSnapshot(h.engine);
    expect(view.billingCards.find(card => card.agentId === "claude_code")!.separate!.usedBy).toEqual(["Phase 1", "Phase 2b", "Phase 3", "the delivery audit", "the test audit", "the pull request session"].map(activity => ({ activity, as: "Fallback 1" })));
    expect(view.settings.models.spendingHold).toBeUndefined();
    expect(choices(h.engine, "3")).toEqual([{ slot: 0, agent: "Codex", standing: "used" },
      { slot: 1, agent: "Claude Code", standing: "alternative", why: "used if Codex reaches 95% of its limit, once separate charges are allowed in the Anthropic API card" }]);
    // Before Start, the Audits row lists the audits' choices in order, as an activity's row does (AC-BILL-05).
    expect(view.settings.models.audits.choices!.map(choice => ({ slot: choice.slot, agent: choice.choice.agent, standing: choice.standing, ...(choice.why ? { why: choice.why } : {}) }))).toEqual([{ slot: 0, agent: "Codex", standing: "used" },
      { slot: 1, agent: "Claude Code", standing: "alternative", why: "used if Codex reaches 95% of its limit, once separate charges are allowed in the Anthropic API card" }]);
    // A fallback switched off is no longer one of the row's choices, and its account's card names no activity for a route that won't be used (AC-BILL-06).
    writeModelDefaults(h.env, Object.fromEntries((["demanding", "standard", "mechanical", "audits"] as const).map(tier => [tier, { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } }])), { enabled: false, threshold: 95 });
    h.engine.modelChoicesChanged(); await settled(h);
    expect(choices(h.engine, "3")).toEqual([{ slot: 0, agent: "Codex", standing: "used" }]);
    const off = buildSnapshot(h.engine).billingCards.find(card => card.agentId === "claude_code")!;
    expect(off).toMatchObject({ title: "Anthropic API", billed: "separate" });
    // Every activity now runs on a subscription: no card warns of separate charges or offers the tick (AC-BILL-03),
    // and a route nothing would use holds nothing, neither its card nor Start.
    expect(off).not.toHaveProperty("separate");
    expect(off).not.toHaveProperty("held");
    expect(buildSnapshot(h.engine).settings.models.spendingHold).toBeUndefined();
  });
});
