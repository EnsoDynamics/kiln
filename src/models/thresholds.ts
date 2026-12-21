// Each agent's fallback threshold (Kiln Accounts and Usage AC-THRESH-01 to 04; technical design
// "Thresholds"): the percent of a limit at which work that hasn't started goes to a fallback. A
// settings file holds only the agents the person set; an agent it doesn't hold reads Kiln's 95.
// This module reads no file, so the page's bundle can carry it as the server does.

import type { AgentId } from "../state/agent-ids.js";

/** Kiln's threshold for an agent the settings don't set (AC-THRESH-01). */
export const DEFAULT_THRESHOLD = 95;
/** Every agent a threshold can be set for, installed or not, in the order Kiln lists them. */
export const THRESHOLD_AGENTS: readonly AgentId[] = ["claude_code", "codex", "cursor", "antigravity"];
/**
 * The agents an older file's single threshold, or an old snapshot's, carries over to: never
 * Antigravity CLI, which starts at 95% (Kiln Antigravity CLI AC-LIMIT-03).
 */
export const LEGACY_THRESHOLD_AGENTS: readonly AgentId[] = ["claude_code", "codex", "cursor"];

/** The thresholds a settings file holds: only the agents the person set. */
export type HeldThresholds = Partial<Record<AgentId, number>>;
/** Every agent's threshold, Kiln's 95 for an agent not held. */
export type Thresholds = Record<AgentId, number>;

/**
 * Whether a value is a threshold Kiln saves: a whole-number percent from 1 to 100 (AC-THRESH-05).
 *
 *   validThreshold(80)   // true
 *   validThreshold(1.5)  // false
 */
export function validThreshold(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100;
}

/**
 * Every agent's threshold from what a file holds.
 *
 *   everyThreshold({ cursor: 80 })  // { claude_code: 95, codex: 95, cursor: 80 }
 */
export function everyThreshold(held: HeldThresholds): Thresholds {
  return Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, held[agentId] ?? DEFAULT_THRESHOLD])) as Thresholds;
}

/**
 * The agents whose thresholds `threshold` in command output and the snapshot speaks for (Kiln
 * Antigravity CLI, technical design "Limits"): Antigravity CLI only once its threshold is set or a
 * choice being reported names it, so after an upgrade 80 on the other three still reads 80.
 *
 *   agentsInPlay(false)  // ["claude_code", "codex", "cursor"]
 */
export function agentsInPlay(antigravity: boolean): readonly AgentId[] {
  return antigravity ? THRESHOLD_AGENTS : LEGACY_THRESHOLD_AGENTS;
}

/**
 * The one threshold every agent has, while they all have the same; otherwise undefined
 * (Kiln Accounts and Usage, Design Decisions "`threshold` in command output").
 *
 *   sharedThreshold({ claude_code: 95, codex: 95, cursor: 95 })  // 95
 *   sharedThreshold({ claude_code: 95, codex: 95, cursor: 80 })  // undefined
 */
export function sharedThreshold(thresholds: Thresholds, agents: readonly AgentId[] = THRESHOLD_AGENTS): number | undefined {
  const values = new Set(agents.map(agentId => thresholds[agentId]));
  return values.size === 1 ? [...values][0] : undefined;
}

/** The threshold for an account with this many phases on it (Kiln Parallel Phases AC-THRESH-01). */
export function thresholdWithPhases(base: number, phases: number): number {
  return Math.max(1, base - 5 * Math.max(0, phases - 1));
}

/**
 * Each agent's figure with the given number of phases on its account, the one being judged
 * included; an agent with none counted keeps its own (Kiln Parallel Phases AC-THRESH-01).
 *
 *   thresholdsWithPhases({ claude_code: 95, codex: 95, cursor: 80 }, { claude_code: 2 })  // { claude_code: 90, codex: 95, cursor: 80 }
 */
export function thresholdsWithPhases(own: Thresholds, phases: Partial<Record<AgentId, number>>): Thresholds {
  return Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, thresholdWithPhases(own[agentId], phases[agentId] ?? 1)])) as Thresholds;
}

const COUNT_WORDS = ["", "one", "two", "three", "four", "five", "six"];

/**
 * The line beneath an account's limits (Kiln Parallel Phases AC-THRESH-02): with In parallel
 * chosen, the rule at the number chosen, starting from more phases when more are on it than that
 * number allows (AC-MODE-04); otherwise the one figure.
 *
 *   fallsBackWords(95)                       // "Falls back at 95%"
 *   fallsBackWords(95, { maximum: 2 })       // "Falls back at 90% while two phases are in progress on it · 95% for one"
 *   fallsBackWords(95, { maximum: 2, phases: 3 })  // "Falls back at 85% while three phases are in progress on it · 90% for two · 95% for one"
 */
export function fallsBackWords(own: number, rule?: { maximum: number; phases?: number }): string {
  if (!rule) return `Falls back at ${own}%`;
  const top = Math.max(rule.maximum, rule.phases ?? 0);
  const words = (count: number) => COUNT_WORDS[count] ?? String(count);
  const rest = Array.from({ length: top - 1 }, (_, index) => `${thresholdWithPhases(own, top - 1 - index)}% for ${words(top - 1 - index)}`);
  return [`Falls back at ${thresholdWithPhases(own, top)}% while ${words(top)} phases are in progress on it`, ...rest].join(" · ");
}
