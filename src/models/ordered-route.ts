import { fallbackReason, readUsage, type DecisionChoice, type LaunchFallback, type UsageSide } from "./launch-decision.js";

import type { ResolvedChoice } from "./resolver.js";
import type { Thresholds } from "./thresholds.js";

/** A resolved choice as the launch decision takes it. */
export function toDecisionChoice(choice: ResolvedChoice): DecisionChoice {
  return { ...(choice.parameters ? { parameters: choice.parameters } : {}), ...(choice.launchSpec ? { launchSpec: choice.launchSpec } : {}), agentId: choice.agentId, model: choice.model ?? "", modelName: choice.modelName, ...(choice.effort ? { effort: choice.effort } : {}) };
}

export interface RouteCandidate extends DecisionChoice {
  slot: number;
  problem?: string | undefined;
  usage: UsageSide;
}

export interface RouteResult {
  choice: RouteCandidate;
  problem?: string | undefined;
  fallback?: LaunchFallback;
}

/**
 * Forecast and dispatch use the same ordering. Slot zero is the saved primary. Each choice is read
 * against its own agent's threshold (Kiln Accounts and Usage AC-THRESH-02): the first choice, or
 * the agent standing in for it, to decide whether the list opens, and each fallback to decide
 * whether it is skipped. A decision records the first choice's limit with that agent's threshold.
 *
 *   chooseRoute("threshold", { claude_code: 95, codex: 95, cursor: 80 }, claudeAt90, [cursorAt82])  // { choice: claudeAt90 }
 */
export function chooseRoute(policy: "threshold" | "never" | "everything", thresholds: Thresholds, primary: RouteCandidate, alternatives: RouteCandidate[], refused: ReadonlyMap<number, string> = new Map()): RouteResult {
  const first = { choice: primary, problem: primary.problem };
  if (policy === "never" || !alternatives.length || primary.slot !== 0 && primary.problem) return first;
  const threshold = thresholds[primary.agentId];
  const limit = policy === "threshold" ? readUsage(primary.usage, threshold, "first").over : undefined;
  const refusal = refused.get(primary.slot);
  if (policy === "threshold" && !limit && !refusal) return first;
  const trigger = refusal ? { agentId: primary.agentId, label: refusal } : limit;
  const cause = policy === "everything" ? { forEverything: true as const } : { ...(trigger ? { limit: trigger } : {}), threshold };
  const skipped: string[] = [];
  for (const candidate of alternatives) {
    const reason = refused.get(candidate.slot) ?? candidate.problem ?? (policy === "threshold" ? fallbackReason({ threshold: thresholds[candidate.agentId], fallbackUsage: candidate.usage }) : undefined);
    if (reason) {
      skipped.push(`Fallback ${candidate.slot} (${candidate.modelName}): ${reason}`);
      continue;
    }
    return { choice: candidate, fallback: { used: true, slot: candidate.slot, first: toDecisionChoice(primary), ...cause, ...(skipped.length ? { skipped } : {}) } };
  }
  const reason = skipped.join(" ");
  if (policy === "everything" || refused.size) return { choice: primary, problem: [refusal, reason].filter(Boolean).join(" ") };
  return { ...first, fallback: { used: false, reason, ...cause } };
}
