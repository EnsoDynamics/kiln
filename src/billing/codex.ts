import type { AgentAccount, MetadataState } from "../agents/metadata.js";
import type { BillingSummary } from "./inspection.js";

export type CodexPlanKind = "personal" | "business" | "business_credits";
/** The plans Kiln runs Codex on, by the `planType` Codex reports. Its `business` is an Enterprise contract, not ChatGPT Business. */
const CODEX_PLAN_KINDS = new Map<string, CodexPlanKind>([
  ["plus", "personal"], ["pro", "personal"],
  ["team", "business"], ["self_serve_business_prolite", "business"],
  ["self_serve_business_usage_based", "business_credits"], // By its name: read as the credit-only Codex seat, not confirmed on a real one.
]);
/**
 * Who pays for a Codex sign-in, and from when, or undefined for a plan Kiln doesn't run on.
 *
 *   codexPlanKind("pro")                              // "personal"
 *   codexPlanKind("team")                             // "business": a ChatGPT Business (formerly Team) seat with an included allowance
 *   codexPlanKind("self_serve_business_usage_based")  // "business_credits": a seat that uses workspace credits from its first request
 *   codexPlanKind("enterprise")                       // undefined
 */
export function codexPlanKind(plan: string | undefined): CodexPlanKind | undefined {
  return CODEX_PLAN_KINDS.get(plan?.toLowerCase() ?? "");
}
/** Workspace plans Codex reports by an internal name, as its own status screen names them. */
const CODEX_PLAN_NAMES = new Map([["team", "Business"], ["self_serve_business_usage_based", "Business"], ["self_serve_business_prolite", "Business Premium"], ["business", "Enterprise"]]);
/**
 * A Codex plan as a person reads it. A plan with no other name is shown as reported.
 *
 *   codexPlanName("team")      // "Business"
 *   codexPlanName("business")  // "Enterprise"
 *   codexPlanName("pro")       // "pro"
 */
export function codexPlanName(plan: string): string {
  return CODEX_PLAN_NAMES.get(plan) ?? plan;
}

/** Public presentation only. Codex never receives a Claude billing grant. */
export function codexBillingSummary(account: AgentAccount | undefined, now = Date.now()): BillingSummary {
  const current = account && !account.error ? account : undefined;
  const credits = current?.credits?.filter(credit => credit.accountId === current.accountId && now - Date.parse(credit.observedAt) >= 0 && now - Date.parse(credit.observedAt) <= 5 * 60_000);
  return { agentId: "codex", route: codexPlanKind(current?.plan) ? "subscription" : "settings", sources: [], diagnostics: [], approved: false,
    observedAt: account?.updatedAt ?? new Date(now).toISOString(),
    ...(current?.email ? { email: current.email } : {}), ...(current?.plan ? { plan: current.plan } : {}),
    ...(current?.accountId ? { accountId: current.accountId, routedAccount: current.accountId === current.routingAccountId } : {}), ...(credits?.length ? { credits } : {}),
  };
}
export function codexBillingView(metadata: MetadataState, executionId: string, lastLaunch?: BillingSummary): import("./authority.js").BillingView {
  const summary = codexBillingSummary(metadata.account);
  return { executionId, pending: metadata.pending,
    next: { ...summary, readingId: "", canApprove: false, canClear: false, ...(metadata.blockers.length ? { readinessError: metadata.blockers.join(" ") } : {}) },
    ...(lastLaunch ? { lastLaunch } : {}), canLaunch: !metadata.pending && metadata.blockers.length === 0,
  };
}
