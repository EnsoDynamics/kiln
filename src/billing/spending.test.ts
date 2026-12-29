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
    const source = evidence([component, { ...component, payer: "Workspace B", route: "Grok Build fee", status: "payable" }]);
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
