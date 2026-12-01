import { describe, expect, it } from "vitest";
import { chooseRoute, type RouteCandidate } from "./ordered-route.js";
import { cursorModelMeter } from "../billing/cursor-usage.js";

const observedAt = "2026-11-29T10:00:00Z";
function position(agentId: RouteCandidate["agentId"], slot: number, percent?: number, problem?: string): RouteCandidate {
  const model = agentId + "-model";
  return { agentId, model, modelName: model, slot, problem, usage: { agentId, model,
    account: { agentId, plan: "personal", startedAt: observedAt, updatedAt: observedAt,
      limits: [{ kind: "weekly", label: "Weekly", shortLabel: "Weekly", nearLimit: false, ...(percent === undefined ? {} : { percent }) }] } } };
}

describe("routes in saved order", () => {
  const first = position("claude_code", 0, 97);
  const one = position("codex", 1, 95);
  const two = position("cursor", 2, 40);

  it("skips both at-threshold choices and retains the earlier readings", () => {
    expect(chooseRoute("threshold", 95, first, [one, two])).toMatchObject({ choice: { slot: 2 }, fallback: {
      limit: { percent: 97 }, threshold: 95, skipped: [expect.stringContaining("read 95%")] } });
    expect(chooseRoute("threshold", 95, first, [one]).choice).toBe(first);
    expect(chooseRoute("threshold", 95, first, [one], new Map([[0, "Quota refused"]])).problem).toContain("Quota refused");
  });

  it("checks the inherited Codex position as the effective primary, with the other slot still eligible", () => {
    for (const slot of [1, 2]) {
      const other = position("cursor", 3 - slot, 0);
      const unknown = position("codex", slot);
      expect(chooseRoute("threshold", 95, unknown, [other]).choice).toBe(unknown);
      expect(chooseRoute("threshold", 95, position("codex", slot, 95), [other]).choice).toBe(other);
      expect(chooseRoute("threshold", 95, position("codex", slot, 100, "Spending declined"), [other]).problem).toBe("Spending declined");
      // A definitive quota refusal on the substituted Codex opens the remaining position, carrying the refusal as the trigger.
      expect(chooseRoute("threshold", 95, unknown, [other], new Map([[slot, "Codex refused: usage limit"]]))).toMatchObject({
        choice: { slot: 3 - slot, agentId: "cursor" }, fallback: { used: true, slot: 3 - slot, first: { agentId: "codex" }, limit: { agentId: "codex", label: "Codex refused: usage limit" }, threshold: 95 } });
    }
  });

  it("ignores percentages in Always, and stops when all configured fallbacks are denied", () => {
    const declined = position("codex", 1, undefined, "Paid permission missing");
    expect(chooseRoute("everything", 95, first, [declined, position("cursor", 2)])).toMatchObject({ choice: { slot: 2 }, fallback: { skipped: [expect.stringContaining("Paid permission missing")] } });
    expect(chooseRoute("everything", 95, first, [declined]).problem).toContain("Paid permission missing");
    for (const policy of ["never", "threshold", "everything"] as const) expect(chooseRoute(policy, 95, first, []).choice).toBe(first);
    expect(chooseRoute("never", 95, first, [one, two]).choice).toBe(first);
  });
});

it("reads only the selected model's explicitly identified pool, including zero", () => {
  const pools = "Cursor Models 0% used\nOther Models 98% used\nOn-Demand $100";
  expect(cursorModelMeter(pools, "composer-2.5-fast")).toEqual({ label: "Cursor Models", percent: 0 });
  expect(cursorModelMeter(pools, "claude-opus-4-8")).toEqual({ label: "Other Models", percent: 98 });
  expect(cursorModelMeter(pools, "unqualified")).toBeUndefined();
  expect(cursorModelMeter("Included 99% used\nAuto 20% used\nAPI 0% used", "composer-2.5")).toBeUndefined();
  expect(cursorModelMeter(pools + "\nCursor Models 78% used", "composer-2.5")).toBeUndefined();
  // A pool shown only as spend is never turned into a percentage (AC-USAGE-01).
  expect(cursorModelMeter("Cursor Models 0% used\nOther Models $4.20", "claude-opus-4-8")).toBeUndefined();
  expect(cursorModelMeter("Cursor Models $4.20 / $20\nOther Models 10% used", "composer-2.5")).toBeUndefined();
});
