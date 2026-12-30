import { homedir } from "node:os";
import { resolve } from "node:path";
import { comparable, realPathOfNearestAncestor } from "../engine/worktree-setup.js";
import type { BillingSummary, Inspection } from "./inspection.js";
import type { SpendingEvidence, ChargeObservation } from "./spending.js";
import { reviewSpending } from "./spending.js";
import type { BillingState } from "./authority.js";
import { ANTHROPIC_API_SETTINGS_URL } from "./cards.js";
import { ANTIGRAVITY_UNIDENTIFIED } from "./antigravity.js";
import { codexPlanKind } from "./codex.js";
import { readingFailed } from "./contract.js";

/** A Claude Code reading that failed: Kiln couldn't check the account, which says nothing about its plan (AC-ROUTE-05). */
export const CLAUDE_READING_FAILED = "Kiln couldn't check the Claude Code account: reading its settings failed.";

/** Said of a Codex sign-in on a plan Kiln doesn't run on, or with no plan reported. */
export const CODEX_PLAN_UNSUPPORTED = "Kiln runs Codex on a ChatGPT Plus, Pro or Business (formerly Team) plan. Sign in to Codex with one of those.";
/** The charge routes of a Codex subscription. */
export const CODEX_PERSONAL_ROUTE = "ChatGPT personal credits";
export const CODEX_WORKSPACE_ROUTE = "ChatGPT workspace credits";

export function providerTerms(read: Inspection, continuingSubscription = false): SpendingEvidence {
  const s = read.summary;
  const evidence: SpendingEvidence = { agentId: s.agentId, credential: read.identity, charges: [] };
  const continuation = continuingSubscription && read.canContinueSubscription;
  if (read.readinessError && !continuation) return { ...evidence, unavailable: read.readinessError };
  const subscription = s.route === "subscription" || continuation === true && s.route === "settings";
  const missingPlanAllowed = continuation && !s.plan;
  let charge: ChargeObservation;
  if (s.agentId === "claude_code" && s.route === "metered" && s.orgId && s.plan === "Anthropic API" && s.provider === "Anthropic API" && !s.diagnostics.length) {
    charge = { payer: s.orgId, plan: s.plan, route: "Anthropic API", trigger: "API inference, including delegated work, from the first request", exposure: "Organization limit unreadable, potentially uncapped",
      instructions: "The organization owner can check Anthropic Console billing and spend limits. Remove the API credential to use a qualified subscription.", settingsUrl: ANTHROPIC_API_SETTINGS_URL, status: "payable" };
  } else if (s.agentId === "claude_code") {
    // A failed reading with no metered evidence: a saved subscription conversation continues; a new launch waits for a reading (AC-SPEND-04, AC-ROUTE-05).
    const failedReading = s.route !== "metered" && readingFailed(s.diagnostics);
    if (failedReading && !continuation) return { ...evidence, unavailable: CLAUDE_READING_FAILED, unavailableAbout: "reading" };
    if (!subscription || (!missingPlanAllowed && !/^(pro|max) plan$/i.test(s.plan ?? "")) || s.diagnostics.length && !failedReading) {
      return { ...evidence, unavailable: s.route === "metered" ? "Kiln cannot identify the billing organization and contract for this API or cloud credential. Remove the override and refresh, or choose a qualified account." : "Kiln could not establish a personal Claude subscription and its payer. Check sign-in and seat type, or choose a qualified account." };
    }
    charge = { payer: s.email ?? "Signed-in subscription", plan: s.plan ?? "Subscription plan unavailable", route: "Claude subscription", trigger: s.fastMode ? "Usage credits from the first fast-mode request" : "Usage credits after the included allowance", exposure: s.overflow?.limit ?? "Monthly usage-credit limit unreadable, potentially uncapped",
      instructions: "The account owner can turn off usage credits in Claude Settings → Usage. Turning off auto-reload leaves existing credits available. Changes during a turn can still incur charges.",
      settingsUrl: "https://claude.ai/settings/usage", status: s.fastMode ? "payable" : s.overflow ? s.overflow.enabled ? "payable" : "overflow-off" : "overflow-unknown" };
  } else if (s.agentId === "codex") {
    const kind = codexPlanKind(s.plan);
    if (!subscription || (!missingPlanAllowed && !kind)) return { ...evidence, unavailable: CODEX_PLAN_UNSUPPORTED };
    const paid = s.credits?.some(c => c.hasCredits === true || c.unlimited || Number(c.balance) > 0);
    const status = paid ? "payable" : "overflow-unknown";
    if (kind === "business" || kind === "business_credits") {
      charge = { payer: s.email ? `ChatGPT Business workspace of ${s.email}` : "ChatGPT Business workspace", plan: s.plan!, route: CODEX_WORKSPACE_ROUTE,
        trigger: kind === "business_credits" ? "Workspace credits from the first request" : "Workspace credits after the seat's included allowance", exposure: "Workspace credit and member limits unreadable, potentially uncapped",
        instructions: "A workspace owner can review credits, auto-reload and member limits in ChatGPT Workspace settings → Billing. An in-flight turn can still draw credits.",
        settingsUrl: "https://chatgpt.com/codex/settings/usage", status };
    } else charge = { payer: s.email ?? "Signed-in subscription", plan: s.plan ?? "Subscription plan unavailable", route: CODEX_PERSONAL_ROUTE, trigger: "Credit draw after the included allowance", exposure: "Reload and spending limit unreadable, potentially uncapped",
      instructions: "The account owner can review credits and auto-reload in ChatGPT Settings → Usage. Turning off auto-reload leaves existing credits available. An in-flight turn can still draw credits.",
      settingsUrl: "https://chatgpt.com/codex/settings/usage", status };
  } else if (s.agentId === "antigravity") {
    // Antigravity CLI's inspection gives its own terms (`inspectAntigravityReading`); a reading with none names no payer Kiln can use.
    return { ...evidence, unavailable: ANTIGRAVITY_UNIDENTIFIED };
  } else {
    return { ...evidence, unavailable: "Check the model’s payer, including external keys and delegated requests, or choose a qualified account.", unavailableAbout: "model" };
  }
  const charges = [charge];
  for (const model of s.firstUseModels ?? []) {
    charges.push({ ...charge, route: "Claude model usage credits", trigger: `Usage credits from the first ${model} request, including delegated work`, status: "payable" });
  }
  return { ...evidence, charges, subscription };
}

export function codexCredential(summary: BillingSummary, env: NodeJS.ProcessEnv) {
  const home = resolve(env.CODEX_HOME ?? resolve(env.HOME ?? homedir(), ".codex"));
  return { route: "chatgpt", account: summary.accountId, email: summary.email, home: comparable(realPathOfNearestAncestor(home)) };
}

/**
 * A terminal resume can select an older CODEX_HOME than the one the account panel inspected.
 * `continuation`: the summary is a saved conversation's, judged on subscription-continuation terms (AC-SPEND-04).
 */
export function reviewedCodexHome(state: BillingState | undefined, summary: BillingSummary | undefined, env: NodeJS.ProcessEnv, continuation = false): boolean {
  if (!state?.spending || !summary?.spending?.permitted) return false;
  const evidence = providerTerms({ summary, identity: codexCredential(summary, env), launchEnv: env, canContinueSubscription: continuation }, continuation);
  const review = reviewSpending(state.key, state.spending, evidence, "cache");
  return review.permitted && review.charges.every(c => summary.spending!.charges.some(current => current.termsId === c.termsId));
}
