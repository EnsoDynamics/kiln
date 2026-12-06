// Cursor CLI's usage panel read whole (Kiln Accounts and Usage AC-READ-01, "Account Readings"):
// both pools with their percent, the cycle's reset day, and the on-demand setting. A panel whose
// rows name no pool gives no pools; a pool shown only as spend is never turned into a percentage.
import { describe, expect, it } from "vitest";
import { onDemandSpending, parseCursorPanel } from "./cursor-usage.js";

const at = "2026-12-05T18:00:00.000Z";
const head = "Monthly plan and on-demand usage\n";

describe("the panel's pools and reset day", () => {
  it("reads both pools with their percent, including zero, and the reset day as the panel names it", () => {
    expect(parseCursorPanel(head + "Cursor Models 0% used\nOther Models 98% used\nResets Dec 15\nOn-Demand Disabled", at)).toEqual({
      pools: [{ pool: "cursor_models", percent: 0 }, { pool: "other_models", percent: 98 }], resetsOn: "Dec 15", onDemand: { state: "off" }, observedAt: at });
    expect(parseCursorPanel(head + "Cursor Models 12.5% used\nOther Models 3% used\nResets on January 3, 2027\nOn-Demand Disabled", at)?.resetsOn).toBe("January 3, 2027");
  });

  it("has no reset day when the panel names none", () => {
    expect(parseCursorPanel(head + "Cursor Models 1% used\nOther Models 2% used\nOn-Demand Disabled", at)).not.toHaveProperty("resetsOn");
  });

  it("gives no pools for the older layout, whose rows name no pool for a model", () => {
    expect(parseCursorPanel(head + "Included 99% used\nAuto 20% used\nAPI 0% used\nOn-Demand Disabled", at)).toMatchObject({ pools: [], onDemand: { state: "off" } });
  });

  it("leaves out a pool shown only as spend, or listed twice, and keeps the other", () => {
    expect(parseCursorPanel(head + "Cursor Models 0% used\nOther Models $4.20\nOn-Demand Disabled", at)?.pools).toEqual([{ pool: "cursor_models", percent: 0 }]);
    expect(parseCursorPanel(head + "Cursor Models $4.20 / $20\nOther Models 10% used\nOn-Demand Disabled", at)?.pools).toEqual([{ pool: "other_models", percent: 10 }]);
    expect(parseCursorPanel(head + "Cursor Models 0% used\nOther Models 98% used\nCursor Models 78% used\nOn-Demand Disabled", at)?.pools).toEqual([{ pool: "other_models", percent: 98 }]);
  });

  it("reads the rows from a whole terminal screen, inside the box Cursor's TUI draws around them", () => {
    const screen = [
      "  Cursor Agent",
      "  ~/kiln-cursor-usage-abc123",
      "",
      " → /usage",
      "   /usage    Monthly plan and on-demand usage",
      "",
      " ╭──────────────────────────────────────────────────────────────╮",
      " │ Monthly plan and on-demand usage                             │",
      " │                                                              │",
      " │ Cursor Models 4% used                                        │",
      " │ Other Models 97% used                                        │",
      " │ Resets Dec 15                                                │",
      " │                                                              │",
      " │ On-Demand Disabled                                           │",
      " ╰──────────────────────────────────────────────────────────────╯",
      "",
      " ┃ Plan, search, build anything",
      "   / for commands · @ for files",
    ].join("\n");
    expect(parseCursorPanel(screen, at)).toEqual({
      pools: [{ pool: "cursor_models", percent: 4 }, { pool: "other_models", percent: 97 }], resetsOn: "Dec 15", onDemand: { state: "off" }, observedAt: at });
    // On-demand spending with its limit, read through the border, and the older layout still has no pools there.
    expect(parseCursorPanel(screen.replace("On-Demand Disabled         ", "On-Demand $12 / $50        "), at)?.onDemand).toEqual({ state: "on", limit: "USD 50 per month" });
    const older = screen.replace("Cursor Models 4% used ", "Included 99% used     ").replace("Other Models 97% used ", "Auto 20% used         ").replace("Resets Dec 15", "API 0% used  ");
    expect(parseCursorPanel(older, at)).toMatchObject({ pools: [], onDemand: { state: "off" } });
  });

  it("isn't a reading until the report has drawn: not the menu, and not only one pool row", () => {
    expect(parseCursorPanel("/usage    Monthly plan and on-demand usage", at)).toBeUndefined();
    expect(parseCursorPanel(head + "Cursor Models 0% used", at)).toBeUndefined();
    expect(parseCursorPanel("Pooled team usage\nOn-Demand Disabled", at)).toBeUndefined();
  });
});

describe("the on-demand setting", () => {
  const pools = head + "Cursor Models 1% used\nOther Models 30% used\n";
  it("reads off, on with its monthly limit, on with no limit, and unknown", () => {
    expect(parseCursorPanel(pools + "On-Demand Disabled", at)?.onDemand).toEqual({ state: "off" });
    expect(parseCursorPanel(pools + "On-Demand $12\nOn-demand usage is off", at)?.onDemand).toEqual({ state: "off" });
    expect(parseCursorPanel(pools + "On-Demand $12 / $50\n$38 remaining", at)?.onDemand).toEqual({ state: "on", limit: "USD 50 per month" });
    expect(parseCursorPanel(pools + "On-Demand $12\nNo monthly limit", at)?.onDemand).toEqual({ state: "on", limit: "No monthly spending limit" });
    expect(parseCursorPanel(pools + "On-Demand Enabled", at)?.onDemand).toEqual({ state: "on" });
    expect(parseCursorPanel(pools + "On-Demand Unavailable", at)?.onDemand).toEqual({ state: "unknown" });
  });

  it("gives the billing review the status and exposure it had from the panel", () => {
    const legacy = head + "Included 1% used\n Auto 3% used\n API 30% used\n";
    const spending = (panel: string) => onDemandSpending(parseCursorPanel(panel, at)!.onDemand);
    expect(spending(legacy + "On-Demand $12 / $50\n$38 remaining")).toEqual({ status: "payable", exposure: "USD 50 per month" });
    expect(spending(legacy + "On-Demand $12\nNo monthly limit")).toEqual({ status: "payable", exposure: "No monthly spending limit" });
    expect(spending(legacy + "On-Demand $12\nOn-demand usage is off")).toEqual({ status: "overflow-off" });
    expect(spending(legacy + "On-Demand Unavailable")).toEqual({ status: "overflow-unknown" });
  });
});

describe("the panel read", () => {
  it("reads nothing without tmux, and says Cursor's usage needs it", async () => {
    const { readCursorUsage, CURSOR_USAGE_NEEDS_TMUX } = await import("./cursor-usage.js");
    const sameAccount = async () => { throw new Error("no account read without a panel"); };
    expect(await readCursorUsage("agent", { PATH: "" }, new AbortController().signal, sameAccount)).toEqual({ problem: CURSOR_USAGE_NEEDS_TMUX, failed: false });
  });
});
