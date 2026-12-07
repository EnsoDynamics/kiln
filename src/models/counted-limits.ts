// Which usage limits count for a model, and which one limit a reading is summed up by (Kiln Phase
// Model Tiers, "The launch decision"; Kiln Accounts and Usage, Design Decisions "Which limits are
// marked, and the headline"). The launch decision calls these, and so do the server's marks and
// headlines and, later, the page on Model defaults. This module has no value import from any
// module with file access, so the page's bundle can carry it.

import type { AgentAccount } from "../agents/metadata.js";
import type { ModelEntry } from "../account/model-list.js";

type Limit = AgentAccount["limits"][number];

/** Cursor's two usage pools (Kiln Accounts and Usage AC-READ-01). */
export type CursorPool = "cursor_models" | "other_models";
/** Each pool as Cursor's usage panel names its row. */
export const CURSOR_POOL_LABELS: Record<CursorPool, string> = { cursor_models: "Cursor Models", other_models: "Other Models" };

/**
 * The pool a Cursor model draws on, where Kiln knows it; a parameter suffix (`[…]`) is ignored.
 * A Cursor model this doesn't name draws on no pool, so its usage reads as unknown.
 *
 *   cursorPoolOf("composer-2.5-fast")                    // "cursor_models"
 *   cursorPoolOf("claude-opus-4.8-thinking[effort=high]")  // "other_models"
 *   cursorPoolOf("gpt-6")                                // undefined
 */
export function cursorPoolOf(model: string): CursorPool | undefined {
  const name = model.replace(/\[.*$/, "");
  if (/^composer-2\.5(?:-fast)?$/.test(name)) return "cursor_models";
  if (/^claude-opus-4[-.]8(?:-thinking)?$/.test(name)) return "other_models";
  return undefined;
}

/**
 * Whether a usage window counts for the model about to run: every window except one the agent
 * scopes to another model. Claude Code scopes a window by model name, which belongs to the model
 * when it is one of the hyphen-separated parts of its ID. Codex scopes a bucket to its
 * `normalModelSlug`, or, without one, to the listed model whose display name or ID equals its
 * `limitName`, ignoring case; a bucket naming no listed model counts. `limitId` never names a model.
 * A Cursor pool counts only for a model that draws on that pool (`cursorPoolOf`).
 *
 *   countedFor({ scope: { by: "model", name: "Opus" } }, "claude-sonnet-5-5")  // false
 *   countedFor({ limitName: "GPT Astra" }, "gpt-6.2-sol", [{ value: "gpt-6.2-astra", displayName: "GPT Astra" }])  // false
 *   countedFor({ scope: { by: "pool", name: "cursor_models" } }, "composer-2.5")  // true
 */
export function countedFor(limit: Pick<Limit, "scope" | "modelSlug" | "limitName">, model: string, models?: Pick<ModelEntry, "value" | "displayName">[]): boolean {
  const running = model.toLowerCase();
  if (limit.scope?.by === "pool") return cursorPoolOf(model) === limit.scope.name;
  if (limit.scope?.by === "model") return running.split("-").includes(limit.scope.name.toLowerCase());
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
