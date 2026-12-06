// Each installed agent's account reading as the Accounts card and `kiln account` read it (Kiln
// Accounts and Usage, "Account Readings"): who is signed in, the plan, each limit with its state,
// the billing facts the account reading holds, and when its latest attempt finished. Built from a
// reader's latest attempt (`AgentInfo.accountAttempt`) and nothing else, so the card and the
// command never disagree with what Kiln last read.
import { ACCOUNT_REFRESH_MS } from "../account/claude-info.js";
import { NOT_REPORTED } from "../account/claude-account.js";
import type { AccountAttempt, AgentAccount } from "../agents/metadata.js";
import { CURSOR_POOL_LABELS, type CursorPool } from "../models/counted-limits.js";
import type { AgentId } from "../state/records.js";

/** A limit's state: read with its percent; Unknown, never with a percent; Not reported, where the provider gives no figure for this plan. */
export interface AccountReadingLimit {
  /** The reading's own label ("Weekly · Opus", "Other Models"); the card maps it to its own name. */
  label: string;
  kind: string;
  state: "read" | "unknown" | "not_reported";
  percent?: number;
  resetsAt?: string;
  /** Cursor's reset day, as the panel names it: shown only. */
  resetsOn?: string;
  /** The reading's own fields the counted-limits rule reads, copied unchanged. A Cursor pool is `{ by: "pool", name }`. */
  scope?: { by: "model" | "surface" | "pool"; name: string };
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
  /** Why the limits, or a Cursor pool with no figure, read Unknown: the failure, no `tmux`, the older panel layout, a reading too old to use. */
  usageProblem?: string;
  /** The provider reports no usage figure for this plan. */
  notReported?: string;
  /** Codex's workspace credits, Claude Code's extra usage and Cursor's on-demand setting: after a failed attempt, the last good reading's. */
  credits?: AgentAccount["credits"];
  extraUsage?: AgentAccount["extraUsage"];
  onDemand?: AgentAccount["onDemand"];
  /** When the latest attempt finished; absent before the first. */
  readAt?: string;
  /** The latest attempt failed: `at` equals `readAt`; `lastGoodAt` is the last attempt that read. */
  failed?: { at: string; lastGoodAt?: string };
  /** A read a Refresh started for this agent is in flight. */
  reading: boolean;
}

/** How long a Cursor reading stays current: the schedule's interval plus two minutes, the longest a panel read takes ("The schedule"). */
export const CURSOR_READING_CURRENT_MS = ACCOUNT_REFRESH_MS + 2 * 60_000;
export function cursorReadingCurrent(observedAt: string, now = Date.now()): boolean {
  const age = now - Date.parse(observedAt);
  return age >= 0 && age <= CURSOR_READING_CURRENT_MS;
}
export const CURSOR_READING_TOO_OLD = "Cursor's usage reading is too old to use; it is read again while the Accounts card shows.";
const NO_POOL_FIGURE = "Cursor's usage panel gave no percentage for this pool.";

/**
 *   accountReadingOf("codex", attempt, { needed: false, reading: false })
 *   // { agentId: "codex", needed: false, status: "failed", email: "alex@acme-shop.dev", limits: [{ label: "5-hour", state: "unknown", … }], failed: { at, lastGoodAt }, readAt: at, reading: false }
 */
export function accountReadingOf(agentId: AgentId, attempt: AccountAttempt | undefined, context: { needed: boolean; reading: boolean; now?: number }): AccountReading {
  const base = { agentId, needed: context.needed, reading: context.reading };
  if (!attempt) return { ...base, status: "unread", limits: agentId === "cursor" ? cursorPools(undefined) : [] };
  if (attempt.outcome === "signed_out") return { ...base, status: "signed_out", limits: [], readAt: attempt.at };
  const failed = attempt.outcome === "failed";
  // A failed attempt keeps the identity, plan and billing facts of the last good reading, never its percentages.
  const facts = failed ? attempt.lastGood?.account ?? attempt.account : attempt.account;
  const reading: AccountReading = { ...base, status: failed ? "failed" : "read", limits: [], readAt: attempt.at, ...identity(facts),
    ...(facts.credits ? { credits: facts.credits } : {}), ...(facts.extraUsage ? { extraUsage: facts.extraUsage } : {}), ...(facts.onDemand ? { onDemand: facts.onDemand } : {}) };
  if (failed) {
    reading.failed = { at: attempt.at, ...(attempt.lastGood ? { lastGoodAt: attempt.lastGood.at } : {}) };
    reading.usageProblem = attempt.account.limitsError ?? attempt.account.error ?? "Kiln couldn't read this account's usage.";
    reading.limits = agentId === "cursor" ? cursorPools(undefined) : facts.limits.map(limit => ({ ...limitFields(limit), state: "unknown" as const }));
    return reading;
  }
  const account = attempt.account;
  if (agentId === "cursor") {
    const current = account.limitsObservedAt !== undefined && cursorReadingCurrent(account.limitsObservedAt, context.now);
    const problem = account.limitsError ?? account.error ?? (account.limitsObservedAt && !current ? CURSOR_READING_TOO_OLD : undefined);
    reading.limits = cursorPools(current ? account : undefined);
    if (problem) reading.usageProblem = problem;
    else if (reading.limits.some(limit => limit.state === "unknown")) reading.usageProblem = NO_POOL_FIGURE;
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

/** Both of Cursor's pools, each read from the account when it has a figure for it and Unknown otherwise. */
function cursorPools(account: AgentAccount | undefined): AccountReadingLimit[] {
  return (Object.keys(CURSOR_POOL_LABELS) as CursorPool[]).map(pool => {
    const limit = account?.limits.find(one => one.scope?.by === "pool" && one.scope.name === pool);
    const scope = { by: "pool" as const, name: pool };
    return limit?.percent !== undefined ? { ...limitFields(limit), scope, state: "read" as const, percent: limit.percent } : { label: CURSOR_POOL_LABELS[pool], kind: "pool", scope, state: "unknown" as const };
  });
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
