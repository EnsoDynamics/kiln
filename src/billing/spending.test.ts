import { describe, expect, it } from "vitest";
import { emptySpending, grantSpending, reviewSpending, type ChargeObservation, type SpendingEvidence } from "./spending.js";
const key = "aa".repeat(32);
const at = "2026-11-29T00:00:00Z";
const component: ChargeObservation = { payer: "Workspace A", plan: "Test contract", route: "inference", trigger: "After included use", exposure: "USD 50 per month", instructions: "Check the account limit", settingsUrl: "https://example.test/usage", status: "overflow-unknown" };
const evidence = (charges = [component]): SpendingEvidence => ({ agentId: "cursor", credential: "connection A", charges });

describe("execution spending decisions", () => {
  it("uses an advance paid grant only for its disclosed transition, with independent warning and withdrawal", () => {
    const state = emptySpending();
    const check = (changes: Partial<ChargeObservation> = {}) => reviewSpending(key, state, evidence([{ ...component, ...changes }]));
    const pending = check();
    expect(pending.permitted).toBe(false);
    grantSpending(state, "cursor", pending.charges[0]!, "warning", at);
    expect(check().permitted).toBe(true);
    expect(check({ status: "payable" }).permitted).toBe(false);
    expect(check().charges[0]?.required).toBe("paid");
    const paid = grantSpending(state, "cursor", pending.charges[0]!, "paid", at);
    expect(check({ status: "payable" }).permitted).toBe(true);
    expect(check({ exposure: "Potentially uncapped" }).permitted).toBe(false);
    paid.withdrawnAt = at;
    expect(check().permitted).toBe(false);
    expect(check({ status: "overflow-off" }).permitted).toBe(true);
    expect(state.decisions).toHaveLength(2);
  });
  it("requires each delegated or external charge and rejects another credential, execution or unidentified payer", () => {
    const state = emptySpending();
    const source = evidence([component, { ...component, payer: "Workspace B", route: "Cursor fee", status: "payable" }]);
    const first = reviewSpending(key, state, source);
    grantSpending(state, "cursor", first.charges[0]!, "warning", at);
    expect(reviewSpending(key, state, source).permitted).toBe(false);
    grantSpending(state, "cursor", first.charges[1]!, "paid", at);
    expect(reviewSpending(key, structuredClone(state), source).permitted).toBe(true);
    expect(reviewSpending("bb".repeat(32), state, source).permitted).toBe(false);
    expect(reviewSpending(key, state, { ...source, credential: "different" }).permitted).toBe(false);
    expect(reviewSpending(key, state, { ...source, unavailable: "Missing delegate payer" })).toMatchObject({ permitted: false, charges: [] });
  });
});

import { legacyCursorUsage } from "./cursor-usage.js";
it("reads the native personal spend limit independently of pool percentages and prior charges", () => {
  const pools = "Monthly plan and on-demand usage\nIncluded 1% used\n Auto 3% used\n API 30% used\n";
  expect(legacyCursorUsage(pools + "On-Demand $12 / $50\n$38 remaining")).toEqual({ status: "payable", exposure: "USD 50 per month" });
  expect(legacyCursorUsage(pools + "On-Demand $12\nNo monthly limit")).toEqual({ status: "payable", exposure: "No monthly spending limit" });
  expect(legacyCursorUsage(pools + "On-Demand $12\nOn-demand usage is off")).toEqual({ status: "overflow-off" });
  expect(legacyCursorUsage(pools + "On-Demand Unavailable")).toEqual({ status: "overflow-unknown" });
  expect(legacyCursorUsage("Pooled team usage\nOn-Demand Disabled")).toBeUndefined();
});
