// Account readings for every installed agent (Kiln Accounts and Usage AC-READ-01 to AC-READ-03;
// technical design, "Account Readings", "The schedule" and "The one Refresh"), through the engine
// with the Codex stand-in, Cursor CLI's account stand-in and its usage-panel terminal stand-in, and
// a Claude account reader whose reading the test sets. An account the run doesn't need is read on
// the schedule while a page is connected, when a page connects and on Refresh; nothing read for it
// holds Start or moves a launch.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCursorPicker, installCursorUsageTerminal } from "../test-support/cursor-picker-fixture.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { writeSettings } from "../test-support/model-choices.js";
import { ScriptedClaude, signedIn, usageRow, type ScriptedReading } from "../test-support/scripted-claude.js";
import type { AccountView } from "../account/claude-account.js";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import { installInspectionRoutes } from "../control/server.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { Engine } from "./engine.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";

let harness: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { vi.useRealTimers(); await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

/** A Claude account reader that answers every reading with the reading the test set last. */
class SetClaude implements ClaudeInfoSource {
  account: AccountView | undefined;
  readonly models = new ScriptedClaude(() => new Date()).models;
  readonly modelListError = undefined;
  private readonly listeners = new Set<() => void>();
  constructor(public reading: ScriptedReading) {}
  refreshAccount(): Promise<void> {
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
const POOLS = (cursor: number, other: number) => `Monthly plan and on-demand usage\nCursor Models ${cursor}% used\nOther Models ${other}% used\nResets Dec 15\nOn-Demand Disabled`;

/**
 * A run on Claude Code alone, fallbacks off, with Codex and Cursor CLI installed and not needed.
 * Codex reads 99% and Cursor's Other Models 98%: past any threshold, were either needed.
 */
async function claudeRunWithOthersInstalled() {
  const claude = new SetClaude(signedIn([usageRow("session", 20), usageRow("weekly_all", 30)]));
  harness = await createHarness({ sessions: [], files: prdDirectoryFiles(), engineOptions: { claude } });
  const h = harness;
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  const codexConfig = { dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(99) };
  codex.set(codexConfig);
  const bin = join(h.sandbox.root, "bin");
  Object.assign(h.tools, { cursor: installCursorPicker(bin) });
  installCursorUsageTerminal(bin);
  const panel = join(h.sandbox.root, "usage-panel.txt");
  const panelReads = join(h.sandbox.root, "usage-panel-reads.txt");
  writeFileSync(panel, POOLS(4, 98));
  Object.assign(h.env, { PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_TEST_ROOT: h.sandbox.root, KILN_CURSOR_USAGE_PANEL: panel, KILN_CURSOR_USAGE_COUNT: panelReads });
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
  return { h, codexConfig, panel, reads, codexMetadataReads };
}

const reading = (h: Harness, agentId: string) => h.engine.accountReadings().find(one => one.agentId === agentId)!;
/** The launch decision Kiln would take now for Phase 1. */
const decide = (h: Harness) => (h.engine as unknown as { decideLaunch(key: string, endsWait: boolean): Promise<{ choice: { agentId: string }; launch: { fallback?: unknown } }> }).decideLaunch("1", false);
const scheduled = (h: Harness) => (h.engine as unknown as { scheduledAccountReads(): void }).scheduledAccountReads();

describe("every installed agent's account is read wherever the Accounts card shows (AC-READ-03)", () => {
  it("reads Cursor CLI's whole panel and Codex's account when a page connects, with neither needed, and nothing they read holds Start or moves a launch", async () => {
    const { h, reads, codexMetadataReads } = await claudeRunWithOthersInstalled();
    const startHold = h.engine.startBlockedBy;
    const codexReadAt = reading(h, "codex").readAt!;
    // Cursor's panel is read only for a page: nothing before one connects.
    expect(reads()).toBe(0);
    expect(reading(h, "cursor")).toMatchObject({ status: "unread", needed: false, reading: false, limits: [{ label: "Cursor Models", state: "unknown" }, { label: "Other Models", state: "unknown" }] });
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
      // AC-READ-01: both pools with their percent, the reset day and the on-demand setting, read whatever the run chose.
      expect(reading(h, "cursor")).toMatchObject({ needed: false, status: "read", email: "cursor@example.test", plan: "Pro", onDemand: { state: "off" }, readAt: expect.any(String),
        limits: [{ label: "Cursor Models", state: "read", percent: 4, resetsOn: "Dec 15", scope: { by: "pool", name: "cursor_models" } },
          { label: "Other Models", state: "read", percent: 98, resetsOn: "Dec 15", scope: { by: "pool", name: "other_models" } }] });
      expect(reading(h, "codex")).toMatchObject({ needed: false, status: "read", limits: [{ state: "read", percent: 99, durationMinutes: 300 }] });

      // Nothing read for an agent the run doesn't need holds Start, adds a needed agent, or moves the launch.
      expect(h.engine.startBlockedBy).toBe(startHold);
      expect(Object.keys(h.engine.neededBy())).toEqual(["claude_code"]);
      const decided = await decide(h);
      expect(decided.choice.agentId).toBe("claude_code");
      expect(decided.launch.fallback).toBeUndefined();
      // The launch decision reads no unneeded account: no panel read for it.
      expect(reads()).toBe(1);

      // On the schedule while the page is connected, Cursor's panel is read again, needed or not.
      writeFileSync(join(h.sandbox.root, "usage-panel.txt"), POOLS(6, 40));
      scheduled(h);
      await waitFor(() => reading(h, "cursor").limits[1]!.percent === 40, 20_000);
      expect(reads()).toBe(2);
    } finally { leave(); }
    // With no page connected, the schedule reads no unneeded account.
    expect(h.engine.pageIsConnected).toBe(false);
    scheduled(h);
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(reads()).toBe(2);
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
  it("rereads every installed agent in full, takes Cursor's terminal read once, joins reads in flight, and marks only its own reads as reading", async () => {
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

    // A Refresh with nothing in flight reads every agent again, Cursor's panel once more.
    codex!.set(codexConfig);
    const again = h.engine.beginRefresh();
    await again.done;
    expect(reads()).toBe(2);
    expect(Date.parse(reading(h, "codex").readAt!)).toBeGreaterThanOrEqual(Date.parse(again.startedAt));
    expect(Date.parse(reading(h, "cursor").readAt!)).toBeGreaterThanOrEqual(Date.parse(again.startedAt));
  });

  it("answers `kiln account --refresh` once its wait is over, naming only a needed agent whose reread is still running", async () => {
    const { h, codexConfig } = await claudeRunWithOthersInstalled();
    // Codex becomes needed as the fallback; its usage read is slower than the route's wait. Cursor isn't needed and its panel can't be read.
    writeSettings(h.env, { fallback: { use: "threshold" }, rows: { standard: { fallback: { agentId: "codex", family: "sol", effort: "high" } } } });
    h.engine.modelChoicesChanged();
    await waitFor(() => h.engine.isNeeded("codex"));
    h.env.KILN_CURSOR_USAGE_CAPTURE_FAILS = "1";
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
    expect(reading(h, "cursor")).toMatchObject({ status: "failed", failed: { at: expect.any(String) }, limits: [{ state: "unknown" }, { state: "unknown" }] });
  });
});

describe("Cursor CLI's account reading behind its launch", () => {
  it("lets a launch's own fresh panel read replace the account reading, and reads the pool of the launch's model", async () => {
    const { h, panel, reads } = await claudeRunWithOthersInstalled();
    const leave = h.engine.pageConnected();
    try { await waitFor(() => reading(h, "cursor").status === "read", 20_000); } finally { leave(); }
    const first = reading(h, "cursor").readAt!;
    expect(h.engine.cursorUsage("claude-opus-4-8[context=300k,thinking=true,effort=high]")).toMatchObject({ label: "Other Models", percent: 98 });
    expect(h.engine.cursorUsage("composer-2.5")).toMatchObject({ label: "Cursor Models", percent: 4 });
    // A model the mapping doesn't name draws on no pool: its usage is unknown.
    expect(h.engine.cursorUsage("gpt-6.2-sol")).toBeUndefined();

    // A launch's billing read takes its own panel, and its reading replaces the account reading.
    writeFileSync(panel, POOLS(4, 12));
    await h.engine.billing.refresh(h.engine.billingCwd, h.env, [], true, h.engine.billingTarget("cursor", "claude-opus-4-8[context=300k,thinking=true,effort=high]"));
    expect(reads()).toBe(2);
    expect(Date.parse(reading(h, "cursor").readAt!)).toBeGreaterThan(Date.parse(first));
    expect(h.engine.cursorUsage("claude-opus-4-8")).toMatchObject({ percent: 12 });
    // A launch refused for its model reads no panel and leaves the reading alone.
    await h.engine.billing.refresh(h.engine.billingCwd, h.env, [], true, h.engine.billingTarget("cursor", "gpt-6.2-sol"));
    expect(reads()).toBe(2);
  });

  it("reads both pools Unknown with the reason when the panel is in the older layout, keeping its on-demand setting", async () => {
    const { h, panel } = await claudeRunWithOthersInstalled();
    writeFileSync(panel, "Monthly plan and on-demand usage\nIncluded 99% used\nAuto 20% used\nAPI 0% used\nOn-Demand $3 / $20");
    await h.engine.readers.cursor.readCursorAccount();
    expect(reading(h, "cursor")).toMatchObject({ status: "read", onDemand: { state: "on", limit: "USD 20 per month" },
      usageProblem: "Cursor's usage panel is in the older layout, whose rows name no pool for a model.", limits: [{ state: "unknown" }, { state: "unknown" }] });
    expect(reading(h, "cursor")).not.toHaveProperty("failed");
  });
});
