// Account readings for every installed agent (Kiln Accounts and Usage AC-READ-01 to AC-READ-03;
// technical design, "Account Readings", "The schedule" and "The one Refresh"), through the engine
// with the Codex stand-in, Cursor CLI's stand-in (its account commands and `usage --json`), and
// a Claude account reader whose reading the test sets. An account the run doesn't need is read on
// the schedule while a page is connected, when a page connects and on Refresh; nothing read for it
// holds Start or moves a launch.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { createHarness, landingSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { runPrdOn, writeSettings } from "../test-support/model-choices.js";
import { ScriptedClaude, signedIn, usageRow, type ScriptedReading } from "../test-support/scripted-claude.js";
import type { AccountView } from "../account/claude-account.js";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import { installInspectionRoutes } from "../control/server.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { Engine } from "./engine.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { startLocalServer } from "../server/local-server.js";
import { ACCOUNT_REFRESH_MS } from "../account/claude-info.js";
import { agentsHoldStart } from "../../view/src/lib/documents-found.js";
import { buildSnapshot } from "./snapshot.js";

let harness: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { vi.useRealTimers(); await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

/** A Claude account reader that answers every reading with the reading the test set last. */
class SetClaude implements ClaudeInfoSource {
  account: AccountView | undefined;
  readonly models = new ScriptedClaude(() => new Date()).models;
  readonly modelListError = undefined;
  private readonly listeners = new Set<() => void>();
  /** How many readings Kiln asked for. */
  asked = 0;
  constructor(public reading: ScriptedReading) {}
  refreshAccount(): Promise<void> {
    this.asked++;
    const startedAt = new Date().toISOString();
    return new Promise(resolve => setImmediate(() => {
      const updatedAt = new Date().toISOString();
      this.account = { limits: [], ...this.reading, startedAt, updatedAt, limitsObservedAt: updatedAt };
      for (const listener of this.listeners) listener();
      resolve();
    }));
  }
  onChange(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}

const codexUsage = (percent: number) => ({ accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: percent, windowDurationMins: 300 } } } });
/** What `agent usage --json` prints for the plan's monthly limit at `percent`. */
const REPORT = (percent: number, changes: Record<string, unknown> = {}) => JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: percent, resetsAt: "2026-12-15T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null, ...changes });

/**
 * A run on Claude Code alone, fallbacks off, with Codex and Cursor CLI installed and not needed.
 * Codex reads 99% and Cursor's monthly limit 98%: past any threshold, were either needed.
 */
async function claudeRunWithOthersInstalled(sessions: ScenarioSession[] = []) {
  const claude = new SetClaude(signedIn([usageRow("session", 20), usageRow("weekly_all", 30)]));
  harness = await createHarness({ sessions, files: prdDirectoryFiles(), engineOptions: { claude } });
  const h = harness;
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  const codexConfig = { dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(99) };
  codex.set(codexConfig);
  const bin = join(h.sandbox.root, "bin");
  Object.assign(h.tools, { cursor: installCursorPicker(bin) });
  const panel = join(h.sandbox.root, "usage-report.json");
  const panelReads = join(h.sandbox.root, "usage-reads.txt");
  writeFileSync(panel, REPORT(98));
  Object.assign(h.env, { PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_TEST_ROOT: h.sandbox.root, KILN_CURSOR_USAGE_REPORT: panel, KILN_CURSOR_USAGE_COUNT: panelReads });
  writeSettings(h.env, { fallback: { use: "never" } });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, onTerminal: (event) => h.events.push(event), claude });
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  h.engine.modelChoicesChanged();
  await waitFor(() => h.engine.installedAgents().every(id => !h.engine.readers[id].state.pending));
  await h.engine.refreshBilling();
  expect(h.engine.installedAgents()).toEqual(["claude_code", "codex", "cursor"]);
  expect(Object.keys(h.engine.neededBy())).toEqual(["claude_code"]);
  const reads = () => existsSync(panelReads) ? readFileSync(panelReads, "utf8").trim().split("\n").length : 0;
  const codexMetadataReads = () => codex!.calls().filter(call => call.method === "initialize").length;
  return { h, claude, codexConfig, panel, reads, codexMetadataReads };
}

const reading = (h: Harness, agentId: string) => h.engine.accountReadings().find(one => one.agentId === agentId)!;
/** The launch decision Kiln would take now for Phase 1. */
const decide = (h: Harness) => (h.engine as unknown as { decideLaunch(key: string, endsWait: boolean): Promise<{ choice: { agentId: string }; launch: { fallback?: unknown } }> }).decideLaunch("1", false);
const scheduled = (h: Harness) => (h.engine as unknown as { scheduledAccountReads(): void }).scheduledAccountReads();

describe("every installed agent's account is read wherever the Accounts card shows (AC-READ-03)", () => {
  it("shows an agent the run doesn't need as signed out, then, once it signs in, its account on the next Refresh (AC-ACCT-01)", async () => {
    const { h } = await claudeRunWithOthersInstalled();
    const cursorEntry = () => buildSnapshot(h.engine).accounts.entries.find(one => one.agentId === "cursor");
    h.env.KILN_CURSOR_FIXTURE = "signed-out";
    await h.engine.refreshAgents();
    expect(reading(h, "cursor").status).toBe("signed_out");
    expect(cursorEntry()).toMatchObject({ tag: "not_used", usage: "none", noAccount: { reason: "signed_out", remedy: expect.stringContaining("agent login") } });
    // While a Refresh reads it, its line says so.
    const refresh = h.engine.beginRefresh();
    expect(cursorEntry()).toMatchObject({ reading: true, noAccount: { reason: "signed_out" } });
    await refresh.done;
    expect(cursorEntry()).not.toHaveProperty("reading");
    // Signed in from a terminal: the next Refresh reads the account, with no restart.
    h.env.KILN_CURSOR_FIXTURE = "personal";
    await h.engine.refreshAgents();
    expect(reading(h, "cursor").status).toBe("read");
    expect(cursorEntry()).toMatchObject({ tag: "not_used", usage: "read", headline: { percent: 98 } });
    expect(cursorEntry()).not.toHaveProperty("noAccount");
  });

  it("reads Grok Build's usage and Codex's account when a page connects, with neither needed, and nothing they read holds Start or moves a launch", async () => {
    const { h, reads, codexMetadataReads } = await claudeRunWithOthersInstalled();
    const startHold = h.engine.startBlockedBy;
    const codexReadAt = reading(h, "codex").readAt!;
    // Cursor's usage is read only for a page: nothing before one connects.
    expect(reads()).toBe(0);
    expect(reading(h, "cursor")).toMatchObject({ status: "unread", needed: false, reading: false, limits: [{ label: "Grok Build models", state: "unknown" }] });
    expect(reading(h, "cursor")).not.toHaveProperty("readAt");

    // Codex's reading from when Kiln started is now older than the schedule's interval, so a page connecting reads it again, with its billing for no particular model.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 6 * 60_000);
    const codexBefore = codexMetadataReads();
    const leave = h.engine.pageConnected();
    try {
      expect(h.engine.pageIsConnected).toBe(true);
      await waitFor(() => reading(h, "cursor").status === "read" && reading(h, "codex").readAt !== codexReadAt && !h.engine.billing.inFlight(h.engine.billingTarget("codex", "")), 20_000);
      expect(reads()).toBe(1);
      expect(codexMetadataReads() - codexBefore).toBe(2);
      expect(h.engine.billing.routeView(h.engine.billingTarget("codex", "")).next).toMatchObject({ agentId: "codex" });
      // AC-READ-01: the monthly limit with its percent, its reset and the on-demand setting, read whatever the run chose.
      expect(reading(h, "cursor")).toMatchObject({ needed: false, status: "read", email: "cursor@example.test", plan: "Pro", onDemand: { state: "off" }, readAt: expect.any(String),
        limits: [{ label: "Grok Build models", state: "read", percent: 98, resetsAt: "2026-12-15T16:44:36.000Z" }] });
      expect(reading(h, "codex")).toMatchObject({ needed: false, status: "read", limits: [{ state: "read", percent: 99, durationMinutes: 300 }] });

      // Nothing read for an agent the run doesn't need holds Start, adds a needed agent, or moves the launch.
      expect(h.engine.startBlockedBy).toBe(startHold);
      expect(Object.keys(h.engine.neededBy())).toEqual(["claude_code"]);
      const decided = await decide(h);
      expect(decided.choice.agentId).toBe("claude_code");
      expect(decided.launch.fallback).toBeUndefined();
      // The launch decision reads no unneeded account: no usage read for it.
      expect(reads()).toBe(1);

      // On the schedule while the page is connected, Cursor's usage is read again, needed or not.
      writeFileSync(join(h.sandbox.root, "usage-report.json"), REPORT(40));
      scheduled(h);
      await waitFor(() => reading(h, "cursor").limits[0]!.percent === 40, 20_000);
      expect(reads()).toBe(2);
    } finally { leave(); }
    // With no page connected, the schedule reads no unneeded account.
    expect(h.engine.pageIsConnected).toBe(false);
    scheduled(h);
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(reads()).toBe(2);
  });

  it("never stops, pauses or moves a run under way when it reads an account the run doesn't need, past any threshold or failed", async () => {
    const release = join(mkdtempSync(join(tmpdir(), "kiln-account-reads-")), "release");
    const session = landingSession("src/three.txt");
    session.actions.unshift({ waitForFile: release });
    const { h, codexMetadataReads } = await claudeRunWithOthersInstalled([session]);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.claudeCalls().length === 1);
    const rowOf = () => buildSnapshot(h.engine).phases.find(row => row.id === "1")!;
    const featureState = buildSnapshot(h.engine).feature.state;
    expect(rowOf().state).toBe("implementing");
    // Mid-run, with a page connected: Codex reads 99% and Cursor CLI's usage can't be read.
    h.env.KILN_CURSOR_USAGE_FAILS = "1";
    const leave = h.engine.pageConnected();
    try {
      const codexBefore = codexMetadataReads();
      scheduled(h);
      await h.engine.beginRefresh().done;
      await waitFor(() => reading(h, "cursor").status === "failed" && !h.engine.refreshReading(), 20_000);
      expect(codexMetadataReads()).toBeGreaterThan(codexBefore);
      expect(reading(h, "codex")).toMatchObject({ needed: false, status: "read", limits: [{ state: "read", percent: 99 }] });
      // The run carries on as it was: no stop, pause, wait or Needs you, no other agent needed, and no launch on it.
      expect(rowOf().state).toBe("implementing");
      expect(buildSnapshot(h.engine).feature.state).toBe(featureState);
      expect(h.engine.record.pause).toEqual({});
      expect(Object.keys(h.engine.neededBy())).toEqual(["claude_code"]);
      expect(h.claudeCalls()).toHaveLength(1);
      expect(codex!.calls().filter(call => call.method === "thread/start" || call.method === "turn/start")).toEqual([]);
    } finally { leave(); }
    // Phase 1 lands on the agent it started on.
    writeFileSync(release, "");
    await waitFor(() => rowOf().state === "done", 30_000);
    expect(h.engine.latestSession("1")!.agentId).toBe("claude_code");
    expect(h.engine.record.pause).toEqual({});
  });

  it("reads an unneeded account on a page's own event stream, and stops reading it once the page leaves", async () => {
    const { h, reads } = await claudeRunWithOthersInstalled();
    expect(reads()).toBe(0);
    const server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
    const abort = new AbortController();
    try {
      const response = await fetch(`${new URL(server.address).origin}/api/events?token=${h.engine.record.token}`, { signal: abort.signal });
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      // Cursor CLI has no reading yet, so the page connecting reads its usage at once.
      await waitFor(() => h.engine.pageIsConnected && reading(h, "cursor").status === "read", 20_000);
      expect(reads()).toBe(1);
      abort.abort();
      await waitFor(() => !h.engine.pageIsConnected, 10_000);
    } finally { abort.abort(); await server.close(); }
  });

  it("keeps an unneeded account as current as a needed one, on the five-minute schedule while a page is connected", async () => {
    const { h, reads, codexMetadataReads } = await claudeRunWithOthersInstalled();
    const leave = h.engine.pageConnected();
    try { await waitFor(() => reading(h, "cursor").status === "read", 20_000); } finally { leave(); }
    expect(reads()).toBe(1);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const again = h.engine.pageConnected();
    try {
      // Nothing is due when the page connects: every reading is newer than the interval.
      const codexBefore = codexMetadataReads();
      vi.advanceTimersByTime(ACCOUNT_REFRESH_MS - 1_000);
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(reads()).toBe(1);
      expect(codexMetadataReads()).toBe(codexBefore);
      vi.advanceTimersByTime(1_000);
      // The schedule's reads run on real time from here, so a wait for them can end.
      vi.useRealTimers();
      await waitFor(() => reads() === 2 && codexMetadataReads() > codexBefore, 20_000);
    } finally { again(); }
  });

  it("reads Claude Code's account when the run doesn't need it, on connect, on the schedule and on Refresh, and the run stays on Codex", async () => {
    const { h, claude } = await claudeRunWithOthersInstalled();
    await runPrdOn(h.engine);
    await waitFor(() => !h.engine.isNeeded("claude_code"));
    expect(Object.keys(h.engine.neededBy())).toEqual(["codex"]);
    const claudeTarget = h.engine.billingTarget("claude_code", "");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 6 * 60_000);
    const before = claude.asked;
    const leave = h.engine.pageConnected();
    // The page's connect has found Claude Code's reading older than the interval; real time again, so a wait can end.
    vi.useRealTimers();
    try {
      await waitFor(() => claude.asked === before + 1 && !h.engine.billing.inFlight(claudeTarget), 20_000);
      expect(h.engine.billing.routeView(claudeTarget).next).toMatchObject({ agentId: "claude_code" });
      expect(reading(h, "claude_code")).toMatchObject({ needed: false, status: "read", limits: [{ state: "read", percent: 20 }, { state: "read", percent: 30 }] });
      scheduled(h);
      await waitFor(() => claude.asked === before + 2, 20_000);
      await h.engine.beginRefresh().done;
      expect(claude.asked).toBe(before + 3);
    } finally { leave(); }
    expect(Object.keys(h.engine.neededBy())).toEqual(["codex"]);
    expect((await decide(h)).choice.agentId).toBe("codex");
  });

  it("holds no Start while an unneeded account's usage read is in flight, nor once it has failed", async () => {
    const { h, codexConfig } = await claudeRunWithOthersInstalled([landingSession("src/three.txt")]);
    const holds = () => ({ agents: agentsHoldStart(buildSnapshot(h.engine)), models: h.engine.modelsProblem, spending: h.engine.spendingHold(), start: h.engine.startBlockedBy });
    const clear = holds();
    expect(clear).toEqual({ agents: undefined, models: undefined, spending: undefined, start: undefined });
    codex!.set({ ...codexConfig, usageDelayMs: 2000 });
    h.env.KILN_CURSOR_USAGE_FAILS = "1";
    // The schedule's reads, with a page connected: only the accounts the run doesn't need.
    const leave = h.engine.pageConnected();
    try {
      scheduled(h);
      await waitFor(() => h.engine.readers.cursor.readingCursorAccount && h.engine.billing.inFlight(h.engine.billingTarget("codex", "")));
      expect(holds()).toEqual(clear);
      await waitFor(() => reading(h, "cursor").status === "failed" && !h.engine.billing.inFlight(h.engine.billingTarget("codex", "")), 20_000);
    } finally { leave(); }
    expect(holds()).toEqual(clear);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await waitFor(() => h.claudeCalls().length === 1);
  });

  it("weighs only the activity's own choices under the threshold setting, whatever an unneeded account reads", async () => {
    const { h, claude, codexConfig } = await claudeRunWithOthersInstalled();
    // Codex is the activity's fallback, under its threshold; Cursor CLI isn't needed and reads its monthly limit at 98%.
    codex!.set({ ...codexConfig, usage: codexUsage(10) });
    writeSettings(h.env, { fallback: { use: "threshold" }, rows: { standard: { fallback: { agentId: "codex", family: "sol", effort: "high" } } } });
    h.engine.modelChoicesChanged();
    await h.engine.refreshAgents();
    expect(Object.keys(h.engine.neededBy()).sort()).toEqual(["claude_code", "codex"]);
    type Decided = { choice: { agentId: string }; launch: { candidates: { agentId: string }[]; fallback?: { reason?: string; limit?: { agentId: string; percent: number } } } };
    const weighed = async () => { const decided = await decide(h) as unknown as Decided; return { on: decided.choice.agentId, candidates: decided.launch.candidates.map(one => one.agentId), limit: decided.launch.fallback?.limit, reason: decided.launch.fallback?.reason }; };
    const leave = h.engine.pageConnected();
    try {
      await waitFor(() => reading(h, "cursor").status === "read", 20_000);
      expect(reading(h, "cursor")).toMatchObject({ needed: false, limits: [{ percent: 98 }] });
      // Claude Code under its threshold: the first choice, with no fallback reason.
      expect(await weighed()).toEqual({ on: "claude_code", candidates: ["claude_code", "codex"], limit: undefined, reason: undefined });
      // Past its threshold: the activity's own fallback, Codex, is the one weighed, never Cursor CLI. (With no run folder before Start,
      // Codex's check before a launch fails for that reason alone, and the first choice is kept.)
      claude.reading = signedIn([usageRow("session", 20), usageRow("weekly_all", 97)]);
      await claude.refreshAccount();
      expect(await weighed()).toMatchObject({ candidates: ["claude_code", "codex"], limit: { agentId: "claude_code", percent: 97 }, reason: expect.stringMatching(/^Fallback 1 \(GPT-6\.1-Sol\): .*ENOENT/) });
      // Cursor's next reading fails: nothing the decision weighs changes.
      h.env.KILN_CURSOR_USAGE_FAILS = "1";
      scheduled(h);
      await waitFor(() => reading(h, "cursor").status === "failed", 20_000);
      expect(await weighed()).toMatchObject({ candidates: ["claude_code", "codex"], limit: { agentId: "claude_code", percent: 97 }, reason: expect.stringMatching(/^Fallback 1 \(GPT-6\.1-Sol\): .*ENOENT/) });
      claude.reading = signedIn([usageRow("session", 20), usageRow("weekly_all", 30)]);
      await claude.refreshAccount();
      expect(await weighed()).toEqual({ on: "claude_code", candidates: ["claude_code", "codex"], limit: undefined, reason: undefined });
    } finally { leave(); }
    expect(Object.keys(h.engine.neededBy()).sort()).toEqual(["claude_code", "codex"]);
  });

  it("holds nothing while a billing read for an agent the run doesn't need is in flight, and reports that read on its own target", async () => {
    const { h, codexConfig } = await claudeRunWithOthersInstalled();
    const startHold = h.engine.startBlockedBy;
    const codexTarget = h.engine.billingTarget("codex", "");
    codex!.set({ ...codexConfig, usageDelayMs: 1500 });
    const read = h.engine.billing.refresh(h.engine.billingCwd, h.env, [], true, codexTarget);
    await waitFor(() => h.engine.billing.inFlight(codexTarget));
    expect(h.engine.billing.pending).toBe(false);
    expect(h.engine.billing.forTarget(codexTarget).pending).toBe(true);
    expect(h.engine.billing.forTarget(h.engine.billingTarget("claude_code", "")).pending).toBe(false);
    expect(h.engine.startBlockedBy).toBe(startHold);
    await read;
    expect(h.engine.billing.forTarget(codexTarget).pending).toBe(false);
  });
});

describe("the one Refresh (AC-ACCT-06's engine side)", () => {
  it("rereads every installed agent in full, takes Grok Build's terminal read once, joins reads in flight, and marks only its own reads as reading", async () => {
    const { h, codexConfig, reads, codexMetadataReads } = await claudeRunWithOthersInstalled();
    // A read started on connect is in flight when Refresh is pressed: the Refresh joins it.
    codex!.set({ ...codexConfig, usageDelayMs: 800 });
    const leave = h.engine.pageConnected();
    try {
      // The page's connect reads Cursor CLI, which has no reading yet; the schedule then reads Codex and its billing.
      const before = codexMetadataReads();
      scheduled(h);
      await waitFor(() => h.engine.readers.cursor.readingCursorAccount && h.engine.billing.inFlight(h.engine.billingTarget("codex", "")));
      // The on-connect and scheduled reads alone never mark the heading as reading.
      expect(h.engine.refreshReading()).toBe(false);
      const refresh = h.engine.beginRefresh();
      expect(h.engine.refreshReading()).toBe(true);
      expect(h.engine.refreshReading("cursor")).toBe(true);
      expect(reading(h, "codex").reading).toBe(true);
      await refresh.done;
      expect(h.engine.refreshReading()).toBe(false);
      expect(reading(h, "cursor").reading).toBe(false);
      // One terminal read: the connect's, which the Refresh and Cursor's billing for no particular model joined.
      expect(reads()).toBe(1);
      // Codex's account read and its billing read for no particular model were joined, not repeated: the schedule's two reads, and no more.
      expect(codexMetadataReads() - before).toBe(2);
      for (const agentId of ["claude_code", "codex", "cursor"] as const) expect(reading(h, agentId).status, agentId).toBe("read");
      // An agent the run doesn't need that read is never one `kiln account --refresh` names; the needed one read by this Refresh isn't either.
      expect(h.engine.refreshLeftUnread("claude_code", refresh.startedAt)).toBe(false);
    } finally { leave(); }

    // A Refresh with nothing in flight reads every agent again, Cursor's usage once more.
    codex!.set(codexConfig);
    const again = h.engine.beginRefresh();
    await again.done;
    expect(reads()).toBe(2);
    expect(Date.parse(reading(h, "codex").readAt!)).toBeGreaterThanOrEqual(Date.parse(again.startedAt));
    expect(Date.parse(reading(h, "cursor").readAt!)).toBeGreaterThanOrEqual(Date.parse(again.startedAt));
    // It rereads every account's billing too: the needed agent's routes, and each agent the run doesn't need for no particular model.
    const billedAt = (target: { agentId: string; model: string }) => Date.parse(h.engine.billing.routeView(target as never).next!.observedAt);
    const claudeRoutes = h.engine.spendingTargets().filter(target => target.agentId === "claude_code");
    expect(claudeRoutes.length).toBeGreaterThan(0);
    for (const target of [...claudeRoutes.map(one => h.engine.billingTarget(one.agentId, one.model)), h.engine.billingTarget("codex", ""), h.engine.billingTarget("cursor", "")])
      expect(billedAt(target), JSON.stringify(target)).toBeGreaterThanOrEqual(Date.parse(again.startedAt));
  });

  it("answers `kiln account --refresh` once its wait is over, naming only a needed agent whose reread is still running", async () => {
    const { h, codexConfig } = await claudeRunWithOthersInstalled();
    // Codex becomes needed as the fallback; its usage read is slower than the route's wait. Cursor isn't needed and its usage can't be read.
    writeSettings(h.env, { fallback: { use: "threshold" }, rows: { standard: { fallback: { agentId: "codex", family: "sol", effort: "high" } } } });
    h.engine.modelChoicesChanged();
    await waitFor(() => h.engine.isNeeded("codex"));
    h.env.KILN_CURSOR_USAGE_FAILS = "1";
    codex!.set({ ...codexConfig, usageDelayMs: 8000 });
    const app = new Hono();
    await installInspectionRoutes(app, () => h.engine, () => undefined, () => false, 2000);
    const started = Date.now();
    const response = await app.request("http://localhost/api/control/v1/account/refresh", { method: "POST" });
    const answer = await response.json() as { errors: { code: string; message: string }[] };
    expect(Date.now() - started).toBeLessThan(6000);
    const unavailable = answer.errors.filter(error => error.code === "provider_unavailable").map(error => error.message);
    expect(unavailable).toEqual(["Codex account refresh is unavailable."]);
    // The reads carry on after the answer and land in the readings as usual; a failed unneeded read shows as failed, never as a command error.
    await waitFor(() => !h.engine.refreshReading(), 20_000);
    expect(reading(h, "cursor")).toMatchObject({ status: "failed", failed: { at: expect.any(String) }, limits: [{ state: "unknown" }] });
  });
});

describe("Grok Build's account reading behind its launch", () => {
  it("lets a launch's own fresh usage read replace the account reading, and counts Grok Build's limit for Composer and for no other provider's model", async () => {
    const { h, panel, reads } = await claudeRunWithOthersInstalled();
    const leave = h.engine.pageConnected();
    try { await waitFor(() => reading(h, "cursor").status === "read", 20_000); } finally { leave(); }
    const first = reading(h, "cursor").readAt!;
    expect(h.engine.cursorUsage("composer-2.5[fast=false]")).toMatchObject({ label: "Grok Build models", percent: 98 });
    // Opus draws on an allowance Cursor CLI doesn't report: its usage is unknown.
    expect(h.engine.cursorUsage("claude-opus-4-8[context=300k,thinking=true,effort=high]")).toBeUndefined();

    // A launch's billing read takes its own usage read, and its reading replaces the account reading.
    writeFileSync(panel, REPORT(12));
    await h.engine.billing.refresh(h.engine.billingCwd, h.env, [], true, h.engine.billingTarget("cursor", "claude-opus-4-8[context=300k,thinking=true,effort=high]"));
    expect(reads()).toBe(2);
    expect(Date.parse(reading(h, "cursor").readAt!)).toBeGreaterThan(Date.parse(first));
    expect(h.engine.cursorUsage("composer-2.5")).toMatchObject({ percent: 12 });
    // A launch refused for its model reads no usage and leaves the reading alone.
    await h.engine.billing.refresh(h.engine.billingCwd, h.env, [], true, h.engine.billingTarget("cursor", "gpt-6.2-sol"));
    expect(reads()).toBe(2);
  });

  it("reads the limit Unknown with the reason when the report gives no monthly percent, keeping its on-demand setting", async () => {
    const { h, panel } = await claudeRunWithOthersInstalled();
    writeFileSync(panel, REPORT(12, { usedPercent: null, payAsYouGo: { mode: "enabled" } }));
    await h.engine.readers.cursor.readCursorAccount();
    expect(reading(h, "cursor")).toMatchObject({ status: "read", onDemand: { state: "on" },
      usageProblem: "Grok Build reported no monthly usage percent for this plan.", limits: [{ label: "Grok Build models", state: "unknown" }] });
    expect(reading(h, "cursor")).not.toHaveProperty("failed");
  });

  it("reads a report naming a partial failure as a failed read, keeping the last good reading's on-demand setting and when it was", async () => {
    const { h, panel } = await claudeRunWithOthersInstalled();
    await h.engine.readers.cursor.readCursorAccount();
    const good = reading(h, "cursor").readAt!;
    writeFileSync(panel, REPORT(12, { partialFailure: { reason: "billing unavailable" }, payAsYouGo: { mode: "enabled" } }));
    await h.engine.readers.cursor.readCursorAccount();
    expect(reading(h, "cursor")).toMatchObject({ status: "failed", failed: { lastGoodAt: good }, onDemand: { state: "off" }, limits: [{ label: "Grok Build models", state: "unknown" }] });
  });
});
