// AC-SPEND-02 and AC-SPEND-03: the Spending review as rendered before Start. Every reachable
// metered alternative is listed with who bills, what triggers the charges and the limit; an
// accepted route says it holds for this execution.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BillingPanels from "./BillingPanels.svelte";
import type { Snapshot } from "../../../src/engine/snapshot.js";

const at = "2026-11-30T18:00:00Z";
const charge = (paidId?: string) => ({ payer: "fixture-api-payer", plan: "Anthropic API", route: "Anthropic API", trigger: "API inference, including delegated work, from the first request",
  exposure: "Organization limit unreadable, potentially uncapped", instructions: "The organization owner can check Anthropic Console billing.", settingsUrl: "https://platform.claude.com/settings/limits",
  routeId: "r".repeat(64), readingId: "reading-1", termsId: "t".repeat(64), required: "paid" as const, ...(paidId ? { paidId } : {}) });
function snapshot(paidId?: string): Snapshot {
  const billing = { executionId: "execution-1", pending: false, decisions: [], canLaunch: !!paidId,
    next: { agentId: "claude_code" as const, route: "metered" as const, approved: !!paidId, observedAt: at, sources: ["ANTHROPIC_API_KEY"], diagnostics: [], readingId: "reading-1", canApprove: !paidId, canClear: false,
      spending: { permitted: !!paidId, charges: [charge(paidId)] } } };
  const routes = [
    { model: "Sonnet 4.6", activity: "Phase 1", slot: 1, required: false, billing },
    { model: "Sonnet 4.6", activity: "the delivery audit", slot: 2, required: false, skipped: "Fallback 1 was declined", billing },
    { model: "Opus 4.8", activity: "Phase 2", slot: 0, required: true, billing },
  ];
  return { feature: { state: "not_started" }, agents: [{ agentId: "claude_code", agent: "Claude Code", installed: true, billing, spendingRoutes: routes }] } as unknown as Snapshot;
}
const words = (body: string) => body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the Spending review before Start", () => {
  it("lists every reachable metered route, required, alternative or skipped, with its payer, trigger and limit", () => {
    const text = words(render(BillingPanels, { props: { snapshot: snapshot() } }).body);
    for (const line of ["Phase 1 · Fallback 1 · Claude Code · Sonnet 4.6 · Alternative", "the delivery audit · Fallback 2 · Claude Code · Sonnet 4.6 · Skipped: Fallback 1 was declined", "Phase 2 · First choice · Claude Code · Opus 4.8 · Required"]) expect(text).toContain(line);
    expect(text).toContain("fixture-api-payer");
    expect(text).toContain("API inference, including delegated work, from the first request. Organization limit unreadable, potentially uncapped.");
    expect(text).toContain("Allow separate charges for this run.");
    expect(text).not.toContain("Accepted for this execution.");
  });
  it("says an accepted route holds for this execution, with no way to withdraw it", () => {
    const { body } = render(BillingPanels, { props: { snapshot: snapshot("decision-1") } });
    expect(words(body)).toContain("Accepted for this execution.");
    expect(body).toMatch(/<input type="checkbox"[^>]*checked[^>]*disabled|<input type="checkbox"[^>]*disabled[^>]*checked/);
    expect(words(body)).not.toMatch(/withdraw|revoke|clear/i);
  });
});
