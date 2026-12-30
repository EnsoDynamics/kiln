// Each installed agent's account reading as the Accounts card and `kiln account` read it (Kiln
// Accounts and Usage, "Account Readings"): who is signed in, the plan, each limit with its state,
// the billing facts the account reading holds, and when its latest attempt finished. Built from a
// reader's latest attempt (`AgentInfo.accountAttempt`) and nothing else, so the card and the
// command never disagree with what Kiln last read.
import { ACCOUNT_REFRESH_MS } from "../account/claude-info.js";
import { NOT_REPORTED } from "../account/claude-account.js";
import type { AccountAttempt, AgentAccount, LimitScope } from "../agents/metadata.js";
import { ANTIGRAVITY_LIMITS } from "../agents/antigravity-models.js";
import { CURSOR_LIMIT_LABEL, CURSOR_LIMIT_SCOPE } from "../models/counted-limits.js";
import type { AgentId } from "../state/records.js";

/** A limit's state: read with its percent; Unknown, never with a percent; Not reported, where the provider gives no figure for this plan. */
export interface AccountReadingLimit {
  /** The reading's own label ("Weekly · Opus", "Other Models"); the card maps it to its own name. */
  label: string;
  kind: string;
  state: "read" | "unknown" | "not_reported";
  percent?: number;
  resetsAt?: string;
  /** A reset day with no time, shown only; no reader gives one now. */
  resetsOn?: string;
  /** The reading's own fields the counted-limits rule reads, copied unchanged. */
  scope?: LimitScope;
  modelSlug?: string;
  limitName?: string;
  durationMinutes?: number;
}

export interface AccountReading {
  agentId: AgentId;
  /** Whether the run needs the agent; only then can anything in this reading hold or move the run. */
  needed: boolean;
  /** `unread`: no attempt has finished yet. `signed_out` is told apart from a `failed` read by each reader's own rules. */
  status: "unread" | "read" | "failed" | "signed_out";
  email?: string;
  orgId?: string;
  accountId?: string;
  plan?: string;
  limits: AccountReadingLimit[];
  /** Why the limits read Unknown: the failure, a Cursor report with no monthly percent, a reading too old to use. */
  usageProblem?: string;
  /** The provider reports no usage figure for this plan. */
  notReported?: string;
  /** Codex's workspace credits, Claude Code's extra usage and Cursor's on-demand setting: after a failed attempt, the last good reading's. */
  credits?: AgentAccount["credits"];
  extraUsage?: AgentAccount["extraUsage"];
  onDemand?: AgentAccount["onDemand"];
  /** Antigravity CLI's kind of account, which decides whether it is charged separately, and its AI credits setting. */
  accountKind?: AgentAccount["accountKind"];
  aiCredits?: AgentAccount["aiCredits"];
  /** Why Antigravity CLI runs in always-approve mode here. */
  sandboxProblem?: string;
  /** When the latest attempt finished; absent before the first. */
  readAt?: string;
  /** The latest attempt failed: `at` equals `readAt`; `lastGoodAt` is the last attempt that read. */
  failed?: { at: string; lastGoodAt?: string };
  /** A read a Refresh started for this agent is in flight. */
  reading: boolean;
}

/** How long a Cursor reading stays current: the schedule's interval plus two minutes ("The schedule"). */
export const CURSOR_READING_CURRENT_MS = ACCOUNT_REFRESH_MS + 2 * 60_000;
export function cursorReadingCurrent(observedAt: string, now = Date.now()): boolean {
  const age = now - Date.parse(observedAt);
  return age >= 0 && age <= CURSOR_READING_CURRENT_MS;
}
export const CURSOR_READING_TOO_OLD = "Grok Build's usage reading is too old to use; it is read again while the Accounts card shows.";

/**
 *   accountReadingOf("codex", attempt, { needed: false, reading: false })
 *   // { agentId: "codex", needed: false, status: "failed", email: "alex@acme-shop.dev", limits: [{ label: "5-hour", state: "unknown", … }], failed: { at, lastGoodAt }, readAt: at, reading: false }
 */
export function accountReadingOf(agentId: AgentId, attempt: AccountAttempt | undefined, context: { needed: boolean; reading: boolean; now?: number; sandboxProblem?: string | undefined }): AccountReading {
  const base = { agentId, needed: context.needed, reading: context.reading };
  if (!attempt) return { ...base, status: "unread", limits: agentId === "cursor" ? cursorLimits(undefined) : [] };
  if (attempt.outcome === "signed_out") return { ...base, status: "signed_out", limits: [], readAt: attempt.at };
  const failed = attempt.outcome === "failed";
  // A failed attempt keeps the identity, plan and billing facts of the last good reading, never its percentages.
  const facts = failed ? attempt.lastGood?.account ?? attempt.account : attempt.account;
  const reading: AccountReading = { ...base, status: failed ? "failed" : "read", limits: [], readAt: attempt.at, ...identity(facts),
    ...(facts.credits ? { credits: facts.credits } : {}), ...(facts.extraUsage ? { extraUsage: facts.extraUsage } : {}), ...(facts.onDemand ? { onDemand: facts.onDemand } : {}),
    ...(facts.accountKind ? { accountKind: facts.accountKind } : {}), ...(facts.aiCredits ? { aiCredits: facts.aiCredits } : {}), ...(context.sandboxProblem ? { sandboxProblem: context.sandboxProblem } : {}) };
  // An Antigravity account charged separately has no plan limits (AC-LIMIT-01).
  const separate = facts.accountKind === "api_key" || facts.accountKind === "cloud_project";
  if (failed) {
    reading.failed = { at: attempt.at, ...(attempt.lastGood ? { lastGoodAt: attempt.lastGood.at } : {}) };
    reading.usageProblem = attempt.account.limitsError ?? attempt.account.error ?? "Kiln couldn't read this account's usage.";
    reading.limits = agentId === "cursor" ? cursorLimits(undefined) : agentId === "antigravity" ? separate ? [] : antigravityRows(facts.limits, "unknown", true) : facts.limits.map(limit => ({ ...limitFields(limit), state: "unknown" as const }));
    return reading;
  }
  const account = attempt.account;
  if (agentId === "cursor") {
    const current = account.limitsObservedAt !== undefined && cursorReadingCurrent(account.limitsObservedAt, context.now);
    const problem = account.limitsError ?? account.error ?? (account.limitsObservedAt && !current ? CURSOR_READING_TOO_OLD : undefined);
    reading.limits = cursorLimits(current ? account : undefined);
    if (problem) reading.usageProblem = problem;
    return reading;
  }
  if (agentId === "antigravity") {
    if (separate) return reading;
    // A usage report that couldn't be read leaves every limit Unknown; one that left a limit out shows it as Not reported.
    reading.limits = antigravityRows(account.limits, account.limitsError ? "unknown" : "not_reported");
    const problem = account.limitsError ?? account.error;
    if (problem) reading.usageProblem = problem;
    return reading;
  }
  if (account.limitsUnavailable !== undefined || account.limitsError === NOT_REPORTED) {
    reading.notReported = account.limitsUnavailable ?? NOT_REPORTED;
    return reading;
  }
  reading.limits = account.limits.map(limit => limit.percent === undefined ? { ...limitFields(limit), state: "unknown" as const } : { ...limitFields(limit), state: "read" as const, percent: limit.percent });
  if (account.error) reading.usageProblem = account.error;
  return reading;
}

/**
 * Antigravity CLI's four limits in the card's order (technical design, "Limits"): each one the
 * reading lists, read or Unknown, and each one it doesn't as `missing`. After a failed attempt
 * (`failed`) the limits are the last good reading's and every one reads Unknown, with no percent
 * (Accounts and Usage AC-READ-02).
 */
function antigravityRows(limits: AgentAccount["limits"], missing: "unknown" | "not_reported", failed = false): AccountReadingLimit[] {
  return ANTIGRAVITY_LIMITS.map(known => {
    const limit = limits.find(one => one.kind === known.kind);
    if (!limit) return { label: known.label, kind: known.kind, scope: { by: "group" as const, name: known.group, models: [] }, state: missing };
    return failed || limit.percent === undefined ? { ...limitFields(limit), state: "unknown" as const } : { ...limitFields(limit), state: "read" as const, percent: limit.percent };
  });
}

/** Cursor's limit for its own models, read from the account when it has a figure and Unknown otherwise. */
function cursorLimits(account: AgentAccount | undefined): AccountReadingLimit[] {
  const limit = account?.limits.find(one => one.label === CURSOR_LIMIT_LABEL);
  return [limit?.percent !== undefined ? { ...limitFields(limit), state: "read" as const, percent: limit.percent } : { label: CURSOR_LIMIT_LABEL, kind: "monthly", scope: CURSOR_LIMIT_SCOPE, state: "unknown" as const }];
}

function limitFields(limit: AgentAccount["limits"][number]): Omit<AccountReadingLimit, "state" | "percent"> {
  return { label: limit.label, kind: limit.kind, ...(limit.resetsAt ? { resetsAt: limit.resetsAt } : {}), ...(limit.resetsOn ? { resetsOn: limit.resetsOn } : {}),
    ...(limit.scope ? { scope: limit.scope } : {}), ...(limit.modelSlug ? { modelSlug: limit.modelSlug } : {}), ...(limit.limitName ? { limitName: limit.limitName } : {}),
    ...(limit.durationMinutes !== undefined ? { durationMinutes: limit.durationMinutes } : {}) };
}

function identity(account: AgentAccount): Pick<AccountReading, "email" | "orgId" | "accountId" | "plan"> {
  return { ...(account.email ? { email: account.email } : {}), ...(account.orgId ? { orgId: account.orgId } : {}),
    ...(account.routingAccountId ?? account.accountId ? { accountId: (account.routingAccountId ?? account.accountId)! } : {}), ...(account.plan ? { plan: account.plan } : {}) };
}
