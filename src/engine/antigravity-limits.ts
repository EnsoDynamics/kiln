// A limit reached during work on Antigravity CLI (Kiln Antigravity CLI technical design, "Reaching
// a Limit During Work"). Antigravity's own quota message decides, and without one a usage reading
// taken when a turn ends, counting only the two limits of the session's group of models. Antigravity
// refuses work with up to about 1% of a limit left, so a limit its message named reads under 100%.

import type { AgentAccount } from "../agents/metadata.js";
import { UNKNOWN_LIMIT_LABEL } from "../session/usage-limit.js";
import type { LimitRefusal, SessionRecord } from "../state/records.js";

type Group = NonNullable<NonNullable<SessionRecord["antigravity"]>["group"]>;
type Reading = Pick<AgentAccount, "error" | "limitsError" | "limits" | "aiCredits"> & Partial<Pick<AgentAccount, "email" | "startedAt">>;
type Limit = AgentAccount["limits"][number];

/** The minute after a reset at which Kiln reads usage again, as for the other agents' reset reading. */
export const RESET_BUFFER_MS = 60_000;
/** How far apart a message's reset, a countdown, and a reading's may be and still be the same reset. */
const SAME_RESET_MS = 5 * 60_000;
/** How many points lower than at the stop a limit may read and still be as used up. */
const SAME_PERCENT = 1;

/**
 * The group a reading places a base model in, from the limits' own scopes; undefined when the
 * reading lists the model under no group.
 *
 *   groupOf(reading, "gemini-4-neon")  // "gemini"
 */
export function groupOf(reading: Pick<AgentAccount, "limits">, base: string): Group | undefined {
  for (const limit of reading.limits) if (limit.scope?.by === "group" && limit.scope.models.includes(base)) return limit.scope.name;
  return undefined;
}

/** The limits a session's group counts: its 5-hour and its weekly one, as the reading lists them. */
export function countedLimits(reading: Pick<AgentAccount, "limits">, group: Group | null | undefined): Limit[] {
  return group ? reading.limits.filter(limit => limit.scope?.by === "group" && limit.scope.name === group) : [];
}

/** Whether a reading couldn't say how much usage is left. */
export function unreadable(reading: Reading): boolean { return !!(reading.error || reading.limitsError); }

const usedUp = (limit: Limit) => limit.percent !== undefined && limit.percent >= 100;

/**
 * The reset a used-up group waits for: the later reset when both limits are used up, and none
 * when either has no reset time, which counts as the latest.
 */
function latestReset(full: Limit[]): { limit: Limit; resetsAt?: string } {
  const open = full.find(limit => !limit.resetsAt);
  if (open) return { limit: open };
  const last = [...full].sort((a, b) => Date.parse(a.resetsAt!) - Date.parse(b.resetsAt!)).at(-1)!;
  return { limit: last, resetsAt: last.resetsAt! };
}

/**
 * The usage-limit stop a reading gives a session whose turn ended: undefined while neither counted
 * limit is at 100%, or the session has no group. The stop names the limit it waits for by its card
 * name and carries that limit's reset.
 *
 *   limitRefusalOf(reading, "gemini", "2026-12-17T15:00:00Z")
 *   // { agentId: "antigravity", rateLimitType: "antigravity_gemini_5h", label: "5-hour · Gemini", resetsAt: "2026-12-17T18:00:00Z", at: "2026-12-17T15:00:00Z" }
 */
export function limitRefusalOf(reading: Reading, group: Group | null | undefined, at: string): LimitRefusal | undefined {
  if (unreadable(reading)) return undefined;
  const full = countedLimits(reading, group).filter(usedUp);
  if (!full.length) return undefined;
  const { limit, resetsAt } = latestReset(full);
  return { agentId: "antigravity", rateLimitType: limit.kind, label: limit.label, ...(resetsAt ? { resetsAt } : {}), at };
}

const sameReset = (limit: Limit, resetsAt: string | undefined) =>
  !!limit.resetsAt && !!resetsAt && Math.abs(Date.parse(limit.resetsAt) - Date.parse(resetsAt)) <= SAME_RESET_MS;

/**
 * The usage-limit stop Antigravity's own quota message gives, whatever the reading's percentages:
 * the counted limit at 100%, else the one with the message's reset. With neither, or no reading
 * taken after the turn, the stop has no named limit and carries the message's reset, if any.
 *
 *   reportedRefusalOf({ resetsAt: "2026-12-17T18:00:04Z" }, reading, "gemini", "2026-12-17T15:00:00Z")
 *   // { agentId: "antigravity", rateLimitType: "antigravity_gemini_5h", label: "5-hour · Gemini", resetsAt: "2026-12-17T18:00:00Z", at: "2026-12-17T15:00:00Z", reported: { percent: 99 } }
 */
export function reportedRefusalOf(notice: { resetsAt?: string }, reading: Reading | undefined, group: Group | null | undefined, at: string): LimitRefusal {
  const full = reading && limitRefusalOf(reading, group, at);
  if (full) return { ...full, ...(full.resetsAt || !notice.resetsAt ? {} : { resetsAt: notice.resetsAt }) };
  const named = reading && !unreadable(reading)
    ? countedLimits(reading, group).filter(limit => sameReset(limit, notice.resetsAt)).sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0))[0] : undefined;
  if (!named) return { agentId: "antigravity", label: UNKNOWN_LIMIT_LABEL, ...(notice.resetsAt ? { resetsAt: notice.resetsAt } : {}), at, reported: {} };
  return { agentId: "antigravity", rateLimitType: named.kind, label: named.label, resetsAt: named.resetsAt!, at, reported: named.percent === undefined ? {} : { percent: named.percent } };
}

/** Whether a stop Antigravity's message made still stands for a reading: the same account, until a minute after the reset. */
function reportStands(reading: Reading, refusal: LimitRefusal | undefined): refusal is LimitRefusal {
  if (!refusal?.reported) return false;
  if (reading.email && refusal.account?.email && reading.email !== refusal.account.email) return false;
  return refusal.resetsAt === undefined || !reading.startedAt || Date.parse(reading.startedAt) < Date.parse(refusal.resetsAt) + RESET_BUFFER_MS;
}

/**
 * The counted limits with no usage left: those at 100%, and the one Antigravity's message named
 * until a minute after its reset, unless it now reads more than a point lower than at the stop or has another reset.
 */
export function limitsHolding(reading: Reading, group: Group | null | undefined, refusal?: LimitRefusal): Limit[] {
  const named = reportStands(reading, refusal) ? refusal : undefined;
  return countedLimits(reading, group).filter(limit => usedUp(limit)
    || !!named && limit.kind === named.rateLimitType && sameReset(limit, named.resetsAt) && (limit.percent ?? 100) >= (named.reported!.percent ?? 0) - SAME_PERCENT);
}

/**
 * What a reading taken during a wait says: usage is left once no counted limit holds the session
 * (`limitsHolding`). One that failed can't decide, and neither can any before the reset of a stop
 * whose limit Kiln couldn't name.
 */
export function waitVerdict(reading: Reading, group: Group | null | undefined, refusal?: LimitRefusal): "usage_left" | "no_usage_left" | "undecided" {
  if (unreadable(reading)) return "undecided";
  if (limitsHolding(reading, group, refusal).length) return "no_usage_left";
  return reportStands(reading, refusal) && refusal.rateLimitType === undefined ? "undecided" : "usage_left";
}

/**
 * What the wait waits for, as the engine schedules it and the waiting screen shows it: the latest
 * reading taken after the stop decides when it is readable, else the stop's own limit and reset.
 * `at` is the reset reading's time, absent while a used-up limit has no reset time.
 *
 *   antigravityWaitSchedule(refusal, reading, "gemini")  // { label: "Weekly · Gemini", at: "2026-12-21T00:01:00.000Z" }
 */
export function antigravityWaitSchedule(refusal: LimitRefusal, reading: (Reading & { startedAt: string }) | undefined, group: Group | null | undefined): { label: string; at?: string } {
  const after = (reset: string | undefined) => (reset === undefined ? {} : { at: new Date(Date.parse(reset) + RESET_BUFFER_MS).toISOString() });
  if (!reading || Date.parse(reading.startedAt) < Date.parse(refusal.at) || unreadable(reading)) return { label: refusal.label, ...after(refusal.resetsAt) };
  const full = limitsHolding(reading, group, refusal);
  if (!full.length) return { label: refusal.label, ...(waitVerdict(reading, group, refusal) === "undecided" ? after(refusal.resetsAt) : {}) };
  const { limit, resetsAt } = latestReset(full);
  return { label: limit.label, ...after(resetsAt) };
}

/**
 * The stopping limit's row in a reading, and another counted limit at 100% that keeps the session
 * waiting once the stopping one has reset (the later reset, or one with none).
 */
export function stoppingAndBlocking(reading: Reading, refusal: LimitRefusal, group: Group | null | undefined): { row?: Limit; blocking?: Limit } {
  if (unreadable(reading)) return {};
  const counted = countedLimits(reading, group);
  const row = counted.find(limit => limit.kind === refusal.rateLimitType);
  const others = counted.filter(limit => limit !== row && usedUp(limit));
  return { ...(row ? { row } : {}), ...(others.length ? { blocking: latestReset(others).limit } : {}) };
}

/**
 * Whether a normal end can be a limit stop: only with AI credits off. With them on or unknown a
 * session carries on past a used-up limit, so only an error is read as one.
 */
export function normalEndCanBeLimit(reading: Reading): boolean { return reading.aiCredits === "off" || reading.aiCredits === undefined; }
