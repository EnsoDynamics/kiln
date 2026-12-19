// A limit reached during work on Antigravity CLI (Kiln Antigravity CLI technical design, "Reaching
// a Limit During Work"). Antigravity never reports a limit in its session: a usage reading taken
// when a turn ends decides, counting only the two limits of the session's group of models.

import type { AgentAccount } from "../agents/metadata.js";
import type { LimitRefusal, SessionRecord } from "../state/records.js";

type Group = NonNullable<NonNullable<SessionRecord["antigravity"]>["group"]>;
type Reading = Pick<AgentAccount, "error" | "limitsError" | "limits" | "aiCredits">;
type Limit = AgentAccount["limits"][number];

/** The minute after a reset at which Kiln reads usage again, as for the other agents' reset reading. */
export const RESET_BUFFER_MS = 60_000;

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

/**
 * What a reading taken during a wait says: usage is left once neither counted limit is at 100%.
 * One that failed can't decide.
 */
export function waitVerdict(reading: Reading, group: Group | null | undefined): "usage_left" | "no_usage_left" | "undecided" {
  if (unreadable(reading)) return "undecided";
  return countedLimits(reading, group).some(usedUp) ? "no_usage_left" : "usage_left";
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
  const full = countedLimits(reading, group).filter(usedUp);
  if (!full.length) return { label: refusal.label };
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
