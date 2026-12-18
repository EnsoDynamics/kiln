// An execution can authorize several payers and several contracts for the same payer.
// Inspectors supply private credential identity separately from the terms shown to the user.
import { createHmac, randomUUID } from "node:crypto";
import type { AgentId } from "../state/records.js";

export type SpendingKind = "warning" | "paid";
export type SpendingRequirement = SpendingKind | "included" | "subscription";
export interface ChargeTerms {
  payer: string;
  plan: string;
  route: string;
  trigger: string;
  exposure: string;
  instructions: string;
  settingsUrl: string;
}
export interface ChargeObservation extends ChargeTerms {
  /** Only an enforcement guarantee for the entire workload qualifies as included-only. */
  status: "included-only" | "overflow-off" | "overflow-unknown" | "payable";
}
export interface SpendingEvidence {
  agentId: AgentId;
  credential: unknown;
  charges: ChargeObservation[];
  subscription?: boolean;
  unavailable?: string;
  /** Set where `unavailable` is written, when it is about the selected model, or about a reading that failed, and not the account. Never saved. */
  unavailableAbout?: "model" | "reading";
}
export interface SpendingDecision {
  id: string;
  kind: SpendingKind;
  termsId: string;
  agentId: AgentId;
  terms: ChargeTerms;
  acceptedAt: string;
  withdrawnAt?: string;
}
export interface SpendingLedger {
  decisions: SpendingDecision[];
  /** Known paid status survives loss of an overflow field, including after restart. */
  paidRoutes: string[];
}
export interface ReviewedCharge extends ChargeTerms {
  routeId: string;
  required: SpendingRequirement;
  readingId: string;
  termsId: string;
  warningId?: string;
  paidId?: string;
}
export interface SpendingReview {
  charges: ReviewedCharge[];
  unavailable?: string;
  permitted: boolean;
}
export const emptySpending = (): SpendingLedger => ({ decisions: [], paidRoutes: [] });
function digest(key: string, data: unknown): string {
  return createHmac("sha256", Buffer.from(key, "hex")).update(JSON.stringify(data)).digest("hex");
}

/** Supplied state is a candidate transaction. Callers persist it before admitting work. */
export function reviewSpending(key: string, ledger: SpendingLedger, evidence: SpendingEvidence, source: "observation" | "cache" = "observation"): SpendingReview {
  if (evidence.unavailable || !evidence.charges.length) return { charges: [], unavailable: evidence.unavailable ?? "Identify the payer and base entitlement for every charge before using this route.", permitted: false };
  const charges = evidence.charges.map(({ status, ...terms }): ReviewedCharge => {
    const route = digest(key, ["route-v1", evidence.agentId, evidence.credential, terms.payer, terms.plan, terms.route]);
    const termsId = digest(key, ["terms-v1", route, terms.trigger, terms.exposure]);
    const withdrawn = ledger.decisions.filter(d => d.termsId === termsId && d.withdrawnAt).map(d => d.id);
    const readingId = digest(key, ["reading", termsId, withdrawn]);
    if (!evidence.subscription && source === "observation") {
      if (status === "payable" && !ledger.paidRoutes.includes(route)) ledger.paidRoutes.push(route);
      if (status === "overflow-off" || status === "included-only") ledger.paidRoutes = ledger.paidRoutes.filter(id => id !== route);
    }
    const required = evidence.subscription ? "subscription" : status === "payable" || ledger.paidRoutes.includes(route) ? "paid" : status === "included-only" ? "included" : "warning";
    const active = evidence.subscription ? [] : ledger.decisions.filter(d => d.termsId === termsId && !d.withdrawnAt);
    const warning = active.find(d => d.kind === "warning");
    const paid = active.find(d => d.kind === "paid");
    return { ...terms, routeId: route, readingId, termsId, required, ...(warning ? { warningId: warning.id } : {}), ...(paid ? { paidId: paid.id } : {}) };
  });
  return { charges, permitted: charges.every(c => c.required === "subscription" || c.required === "included" || !!(c.required === "paid" ? c.paidId : c.warningId)) };
}
export function grantSpending(ledger: SpendingLedger, agentId: AgentId, charge: ReviewedCharge, kind: SpendingKind, now: string): SpendingDecision {
  const existing = ledger.decisions.find(d => d.termsId === charge.termsId && d.kind === kind && !d.withdrawnAt);
  if (existing) return existing;
  const { payer, plan, route, trigger, exposure, instructions, settingsUrl } = charge;
  const decision = { id: randomUUID(), kind, agentId, termsId: charge.termsId, terms: { payer, plan, route, trigger, exposure, instructions, settingsUrl }, acceptedAt: now };
  ledger.decisions.push(decision);
  return decision;
}
