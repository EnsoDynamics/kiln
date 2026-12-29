// Which usage limits count for a model, and which one limit a reading is summed up by (Kiln Phase
// Model Tiers, "The launch decision"; Kiln Accounts and Usage, Design Decisions "Which limits are
// marked, and the headline"). The launch decision calls these, and so do the server's marks and
// headlines and, later, the page on Model defaults. This module has no value import from any
// module with file access, so the page's bundle can carry it.

import type { AgentAccount } from "../agents/metadata.js";
import type { ModelEntry } from "../account/model-list.js";

type Limit = AgentAccount["limits"][number];

/**
 * Cursor CLI's pool for Cursor's own models, the one limit it reports, as the card
 * and the reading name it (Kiln Accounts and Usage AC-READ-01). Measured 2026-12-07: Composer turns
 * move it, and Opus stopped at a limit of its own while it read 7%. It is scoped to Composer, so
 * another provider's model run through Cursor has no counted limit and its usage is unknown.
 */
export const CURSOR_LIMIT_LABEL = "Grok Build models";
export const CURSOR_LIMIT_SCOPE = { by: "model" as const, name: "composer" };
/** The pool other providers' models run through Cursor draw on, which Cursor CLI 2.x gives no figure for: its card row reads Not reported. */
export const CURSOR_OTHER_LABEL = "Other models";

/**
 * Whether a usage window counts for the model about to run: every window except one the agent
 * scopes to another model. Claude Code scopes a window by model name, which belongs to the model
 * when it is one of the hyphen-separated parts of its ID. Codex scopes a bucket to its
 * `normalModelSlug`, or, without one, to the listed model whose display name or ID equals its
 * `limitName`, ignoring case; a bucket naming no listed model counts. `limitId` never names a model.
 * Cursor's limit is scoped to Composer the same way, so it counts for Composer models only.
 * Antigravity CLI scopes each limit to its group's models (Kiln Antigravity CLI AC-CHOOSE-02,
 * AC-LIMIT-02), so a model in no group, under Limits unknown, has no counted limit.
 *
 *   countedFor({ scope: { by: "group", name: "gemini", models: ["gemini-4-neon"] } }, "claude-opus-5-5")  // false
 *
 *   countedFor({ scope: { by: "model", name: "Opus" } }, "claude-sonnet-5-5")  // false
 *   countedFor({ limitName: "GPT Astra" }, "gpt-6.2-sol", [{ value: "gpt-6.2-astra", displayName: "GPT Astra" }])  // false
 */
export function countedFor(limit: Pick<Limit, "scope" | "modelSlug" | "limitName">, model: string, models?: Pick<ModelEntry, "value" | "displayName">[]): boolean {
  const running = model.toLowerCase();
  if (limit.scope?.by === "model") return running.split("-").includes(limit.scope.name.toLowerCase());
  if (limit.scope?.by === "group") return limit.scope.models.some(name => name.toLowerCase() === running);
  const scoped = limit.modelSlug ?? (limit.limitName ? models?.find(entry => [entry.value, entry.displayName].some(name => name.toLowerCase() === limit.limitName!.toLowerCase()))?.value : undefined);
  return scoped === undefined || scoped.toLowerCase() === running;
}

/**
 * The limit a reading is summed up by: the one with the highest percent; on a tie, the one that
 * resets latest (unknown latest), then the first in reading order. Limits with no percent are passed over.
 *
 *   recordedLimit([{ label: "5-hour", percent: 97, resetsAt: "2026-12-05T15:00:00Z" }, { label: "Weekly", percent: 97, resetsAt: "2026-12-09T00:00:00Z" }])  // the Weekly limit
 */
export function recordedLimit<L extends { percent?: number | undefined; resetsAt?: string | undefined }>(limits: readonly L[]): L | undefined {
  let best: L | undefined;
  for (const limit of limits) {
    if (limit.percent === undefined) continue;
    if (!best || limit.percent > best.percent! || limit.percent === best.percent && resetsLater(limit, best)) best = limit;
  }
  return best;
}

function resetsLater(a: { resetsAt?: string | undefined }, b: { resetsAt?: string | undefined }): boolean {
  if (b.resetsAt === undefined) return false;
  return a.resetsAt === undefined || Date.parse(a.resetsAt) > Date.parse(b.resetsAt);
}
