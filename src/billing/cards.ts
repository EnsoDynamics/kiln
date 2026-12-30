// One card for each account a run can be billed on (Kiln Home Status and Navigation, "Billing
// Cards"): what the page and `kiln status` say about how that account is billed. The cards are
// put together in the snapshot from the readings Kiln already takes for each activity's choices.
import type { AgentId } from "../state/records.js";
import { codexPlanName } from "./codex.js";
import type { BillingSummary } from "./inspection.js";
import type { ReviewedCharge } from "./spending.js";

/** Anthropic's usage and billing settings for an Anthropic API credential (AC-ACCT-05). */
export const ANTHROPIC_API_SETTINGS_URL = "https://platform.claude.com/settings/limits";

/** Whether a reading's reason is about the selected model, the account, or a reading of the account that failed (BILL-002, AC-ROUTE-05). Held in memory only. */
export type ReasonAbout = "model" | "account" | "reading";

export interface BillingCard {
  /** The agent and the account its base charge names; the same for every model on that account. */
  id: string;
  agentId: AgentId;
  agent: string;
  title: string;
  identity?: string;
  organization?: string;
  plan?: string;
  billed: "subscription" | "separate" | "unknown";
  line: string;
  /** Cursor CLI's usage readings, each with the time it was read. `percent` is null for a reading Kiln couldn't get. */
  usage?: { label: string; percent: number | null; readAt?: string; unread?: string }[];
  /** The billing used at the agent's last launch, once it has run. */
  lastLaunch?: BillingSummary;
  /** A route billed separately from a subscription: the warning, who would use it, and the acceptance. */
  separate?: { terms: string; instructions: string; usedBy: { activity: string; as: string }[]; executionId: string; readingId: string; canAccept: boolean; accepted?: { at: string } };
  /** Why Kiln can't use the account. A reason about one model is on the rows of the activities that chose it, never here. */
  unusable?: { reason: string };
  checking?: true;
  settingsUrl?: string;
  /** The reading the card is headed from, without its spending review, for the facts today's card shows: sources, credits, paid usage. */
  reading?: Omit<BillingSummary, "spending">;
  /** A read of this agent's billing is in flight. */
  pending: boolean;
  /** A billing hold names this agent, or a separately billed route an activity would use isn't accepted. */
  held?: true;
}

/** What a card keeps of the reading it is headed from: the summary without its spending review and the view's own controls. */
export function cardReading(next: BillingSummary & { readingId?: string; canApprove?: boolean; canClear?: boolean; readinessError?: string }): NonNullable<BillingCard["reading"]> {
  const reading: Record<string, unknown> = { ...next };
  for (const key of ["spending", "readingId", "canApprove", "canClear", "readinessError"]) delete reading[key];
  return reading as unknown as NonNullable<BillingCard["reading"]>;
}

/** How a billing reading is headed: the account, its plan and how it is billed. */
export function billingHeading(s: BillingSummary): Pick<BillingCard, "title" | "identity" | "organization" | "plan" | "line" | "settingsUrl"> {
  if (s.agentId === "codex") return { title: "ChatGPT account", identity: s.email ?? "Account identity unavailable", plan: s.plan ? codexPlanName(s.plan) : "Plan unavailable", line: "Billing follows your ChatGPT account settings.", settingsUrl: "https://chatgpt.com/codex/settings/usage" };
  // A Gemini API key or a Google Cloud project is headed by who bills, with Google's own page for that billing (Kiln Antigravity CLI AC-BILL-02).
  if (s.agentId === "antigravity" && s.route === "metered") return { title: s.provider ?? "Antigravity billing", identity: s.accountId ?? (s.provider === "Gemini API" ? "Gemini API key" : "Payer identity unavailable"),
    line: "Charged separately from a subscription. Google's billing settings apply.", settingsUrl: s.provider === "Gemini API" ? "https://aistudio.google.com/usage" : "https://console.cloud.google.com/billing" };
  if (s.agentId === "antigravity") return { title: "Antigravity account", identity: s.email ?? "Account identity unavailable", ...(s.plan ? { plan: s.plan } : {}), line: "Billing follows your Google AI plan settings.", settingsUrl: "https://one.google.com/ai" };
  if (s.agentId === "cursor") return { title: "Grok Build account", identity: s.email ?? "Account identity unavailable", ...(s.plan ? { plan: s.plan } : {}), line: "Billing follows your Grok Build account settings.", settingsUrl: "https://cursor.com/dashboard?tab=spending" };
  if (s.route === "subscription") return { title: "Claude subscription", identity: s.email ?? "Account identity unavailable", ...(s.orgId ? { organization: s.orgId } : {}), line: "Billing follows your Claude account settings." };
  if (s.route === "settings") return { title: "Claude Code settings", ...(s.email ? { identity: s.email } : {}), ...(s.orgId ? { organization: s.orgId } : {}), line: "Billing follows your Claude Code settings." };
  // An Anthropic API credential links Anthropic's settings whether or not Kiln can identify the organization that pays (AC-ACCT-05).
  return { title: s.provider ?? "Configured provider", identity: s.orgId ?? "API payer identity unavailable",
    line: s.provider === "Anthropic API" ? "Charged separately from Claude subscription usage. Anthropic billing settings apply." : "This provider may bill separately from your Claude subscription.",
    ...(s.provider === "Anthropic API" ? { settingsUrl: ANTHROPIC_API_SETTINGS_URL } : {}) };
}

/** A card's key: the agent and the payer and route of the reading's base charge, so it never changes with the model. */
export function cardKey(agentId: AgentId, base: Pick<ReviewedCharge, "payer" | "route">): string {
  return `${agentId}:${base.payer}:${base.route}`;
}

/** A card named in running text, as a Start reason and a row's choice name it: "the Anthropic API card". */
export function cardName(title: string): string {
  return `the ${title} card`;
}

/** Whether a reviewed charge is billed separately from a subscription, so it needs the person's acceptance. */
export function billedSeparately(charge: Pick<ReviewedCharge, "required">): boolean {
  return charge.required === "paid" || charge.required === "warning";
}

/** The warning's charge terms, as the review words them: what triggers the charges and the limit. */
export function chargeTerms(charge: Pick<ReviewedCharge, "trigger" | "exposure">): string {
  return `${charge.trigger}. ${charge.exposure}.`;
}

/** A choice's position as a row and a card name it: "First choice", "Fallback 2". */
export function slotName(slot: number): string {
  return slot === 0 ? "First choice" : `Fallback ${slot}`;
}
