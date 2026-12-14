// Cursor CLI's usage read whole from `agent usage --json` (Kiln Accounts and Usage AC-READ-01,
// "Account Readings"): the plan's monthly allowance for Cursor's own models with its percent and reset time, and the on-demand
// setting from the pay-as-you-go mode. A report that isn't whole gives no percent, never a guess.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { takeCursorCliLock } from "./cursor-cli-lock.js";
import { CURSOR_USAGE_ACCOUNT_CHANGED, CURSOR_USAGE_UNREADABLE, onDemandSpending, parseCursorUsage, readCursorUsage } from "./cursor-usage.js";

const at = "2026-12-07T18:00:00.000Z";
// What Cursor CLI 2.0.13 (Grok Build) printed for a personal Pro account on 2026-12-07.
const measured = { status: "ok", plan: "Pro", period: "monthly", usedPercent: 7.488305, resetsAt: "2026-12-24T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null };
const report = (changes: Record<string, unknown> = {}) => JSON.stringify({ ...measured, ...changes });

describe("the usage report", () => {
  it("reads the monthly limit's percent and reset time, and on-demand off", () => {
    expect(parseCursorUsage(report(), at)).toEqual({ limit: { percent: 7.488305, resetsAt: "2026-12-24T16:44:36.000Z" }, onDemand: { state: "off" }, observedAt: at });
  });

  // AC-USAGE-02: 0% is a reading, distinct from no percent.
  it("reads an explicit 0% as a percent", () => {
    expect(parseCursorUsage(report({ usedPercent: 0 }), at)?.limit).toEqual({ percent: 0, resetsAt: "2026-12-24T16:44:36.000Z" });
  });

  it("is no report when the CLI says it failed, in whole or in part", () => {
    for (const changes of [{ status: "error" }, { partialFailure: { reason: "billing" } }]) expect(parseCursorUsage(report(changes), at), JSON.stringify(changes)).toBeUndefined();
  });

  it("gives no percent for a whole report without a monthly percent, and keeps its on-demand setting", () => {
    for (const changes of [{ period: "weekly" }, { usedPercent: null }, { usedPercent: "7" }, { usedPercent: 101 }, { usedPercent: -1 }]) {
      expect(parseCursorUsage(report(changes), at), JSON.stringify(changes)).toEqual({ onDemand: { state: "off" }, observedAt: at });
    }
  });

  // AC-USAGE-01: breakdowns are never added together and spend is never turned into a percent.
  it("takes the report's own percent, never a sum of the breakdowns beside it", () => {
    const breakdowns = { pools: [{ name: "composer", usedPercent: 40 }, { name: "auto", usedPercent: 60 }], breakdown: { included: 30, bonus: 20 } };
    expect(parseCursorUsage(report({ usedPercent: 7.5, ...breakdowns }), at)?.limit).toEqual({ percent: 7.5, resetsAt: "2026-12-24T16:44:36.000Z" });
    expect(parseCursorUsage(report({ usedPercent: null, ...breakdowns }), at)).toEqual({ onDemand: { state: "off" }, observedAt: at });
  });

  it("gives no percent when the report has spend figures but no percent", () => {
    const spend = { spend: { usedCents: 1200, limitCents: 2000 }, includedSpendCents: 1200, spendLimitCents: 2000 };
    expect(parseCursorUsage(report({ usedPercent: null, ...spend }), at)).toEqual({ onDemand: { state: "off" }, observedAt: at });
  });

  it("keeps the percent without a reset time when the time can't be read", () => {
    expect(parseCursorUsage(report({ resetsAt: "next month" }), at)?.limit).toEqual({ percent: 7.488305 });
    expect(parseCursorUsage(report({ resetsAt: undefined }), at)?.limit).toEqual({ percent: 7.488305 });
  });

  it("is no report at all when the CLI printed something else", () => {
    for (const stdout of ["", "Usage: agent usage [--json]", "[]", "null", JSON.stringify({ plan: "Pro" })]) expect(parseCursorUsage(stdout, at), stdout).toBeUndefined();
  });
});

describe("the on-demand setting", () => {
  it("reads disabled as off, another mode as on, and none as unknown", () => {
    expect(parseCursorUsage(report({ payAsYouGo: { mode: "disabled" } }), at)?.onDemand).toEqual({ state: "off" });
    expect(parseCursorUsage(report({ payAsYouGo: { mode: "enabled" } }), at)?.onDemand).toEqual({ state: "on" });
    expect(parseCursorUsage(report({ payAsYouGo: {} }), at)?.onDemand).toEqual({ state: "unknown" });
    expect(parseCursorUsage(report({ payAsYouGo: null }), at)?.onDemand).toEqual({ state: "unknown" });
  });

  it("gives the billing review its status: off is covered, on is payable with its exposure unread, unknown stays unknown", () => {
    expect(onDemandSpending({ state: "off" })).toEqual({ status: "overflow-off" });
    expect(onDemandSpending({ state: "on" })).toEqual({ status: "payable" });
    expect(onDemandSpending({ state: "unknown" })).toEqual({ status: "overflow-unknown" });
  });
});

describe("the read through the CLI", () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const setup = () => {
    dir = mkdtempSync(join(tmpdir(), "kiln-cursor-usage-"));
    // A Cursor home of the test's own, so its reads take only its own Cursor CLI lock.
    return { executable: installCursorPicker(dir), env: { ...process.env, GROK_HOME: join(dir, ".grok"), KILN_CURSOR_FIXTURE: "personal" } };
  };
  const signal = new AbortController().signal;

  it("runs `agent usage --json` once, between two account reads, and reads its report", async () => {
    const { executable, env } = setup();
    writeFileSync(join(dir, "report.json"), report({ usedPercent: 42 }));
    let accountReads = 0;
    const read = await readCursorUsage(executable, dir, { ...env, KILN_CURSOR_USAGE_REPORT: join(dir, "report.json") }, signal, async () => { accountReads++; return true; });
    expect(read).toMatchObject({ usage: { limit: { percent: 42, resetsAt: "2026-12-24T16:44:36.000Z" }, onDemand: { state: "off" } } });
    expect(accountReads).toBe(2);
  });

  it("is a failed read when the command fails or prints no report", async () => {
    const { executable, env } = setup();
    expect(await readCursorUsage(executable, dir, { ...env, KILN_CURSOR_USAGE_FAILS: "1" }, signal, async () => true)).toEqual({ problem: CURSOR_USAGE_UNREADABLE, failed: true });
    writeFileSync(join(dir, "report.json"), "Usage: agent usage [--json]");
    expect(await readCursorUsage(executable, dir, { ...env, KILN_CURSOR_USAGE_REPORT: join(dir, "report.json") }, signal, async () => true)).toEqual({ problem: CURSOR_USAGE_UNREADABLE, failed: true });
  });

  it("waits for the Cursor CLI lock before it runs the command, since a terminal starting meanwhile opens no conversation", async () => {
    const { executable, env } = setup();
    writeFileSync(join(dir, "report.json"), report());
    const count = join(dir, "usage-reads.txt");
    const release = await takeCursorCliLock(env);
    try {
      const read = readCursorUsage(executable, dir, { ...env, KILN_CURSOR_USAGE_REPORT: join(dir, "report.json"), KILN_CURSOR_USAGE_COUNT: count }, signal, async () => true);
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(existsSync(count)).toBe(false);
      release();
      expect(await read).toHaveProperty("usage");
      expect(readFileSync(count, "utf8")).toBe("read\n");
    } finally { release(); }
  });

  it("gives no usage when the signed-in account changed during the read", async () => {
    const { executable, env } = setup();
    let reads = 0;
    expect(await readCursorUsage(executable, dir, env, signal, async () => ++reads === 1)).toEqual({ problem: CURSOR_USAGE_ACCOUNT_CHANGED, failed: true });
  });
});
