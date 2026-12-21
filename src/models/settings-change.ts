// A save is a set of changes (Kiln Model Modes, "Saving"): the fields a person changed, never the
// whole page. This module is what the Model defaults page and the commands share to describe those
// fields, so it reads no file and runs in the browser as it does in Node. The page saves each change
// as it is made (Kiln Accounts and Usage AC-VIEW-02), carrying what it shows under a choice it
// changes (AC-SAVE-03).

import { cursorKey } from "./cursor-choice.js";
import type { DefaultsRow, FallbackUse, FamilyChoice, ModelMode } from "./model-defaults.js";
import { sharedThreshold, type HeldThresholds, type Thresholds } from "./thresholds.js";
import type { AgentId } from "../state/agent-ids.js";

/** The changes a save carries; `restore` clears the file before the rest is applied (SAVE-008). */
export interface RowChange { first?: FamilyChoice; fallback?: FamilyChoice; fallback2?: FamilyChoice; removeFallback?: 1 | 2; fallbacks?: FamilyChoice[] }
export interface SettingsChange {
  restore?: true;
  mode?: ModelMode;
  oneModel?: FamilyChoice;
  rows?: Partial<Record<DefaultsRow, RowChange>>;
  /**
   * `threshold` sets every agent's threshold; `thresholds` sets only the agents it names and leaves
   * the rest as the file holds them (Kiln Accounts and Usage, "HTTP" `SettingsChange.fallback`).
   */
  fallback?: { use?: FallbackUse; threshold?: number; thresholds?: HeldThresholds };
}
/** A person's change to the page: every change but Restore. */
export type SettingsEdits = Omit<SettingsChange, "restore">;

/** Every setting on the page, filled in: what a settings file reads as, Kiln's choices where it holds none. */
export interface SettingsValues {
  mode: ModelMode;
  oneModel: FamilyChoice;
  rows: Record<DefaultsRow, { first: FamilyChoice; fallbacks: FamilyChoice[] }>;
  /** `set`: which agents' thresholds the file holds, where the caller knows it. */
  fallback: { use: FallbackUse; thresholds: Thresholds; set?: Partial<Record<AgentId, boolean>> };
}

/** Where a save goes: Model defaults, for every PRD on this computer, or one PRD's own settings (AC-SAVE-01). */
export type SaveTarget = "every_prd" | "this_prd";

export function sameFallbacks(one: FamilyChoice[], other: FamilyChoice[]): boolean {
  return one.length === other.length && one.every((choice, index) => sameChoice(choice, other[index]!));
}

/**
 * Whether two choices are the same agent, family and effort.
 *
 *   sameChoice({ agentId: "codex", family: "sol", effort: "high" }, { agentId: "codex", family: "sol" })  // false
 */
export function sameChoice(one: FamilyChoice, other: FamilyChoice): boolean {
  if (one.agentId === "cursor" || other.agentId === "cursor") return one.agentId === "cursor" && other.agentId === "cursor" && cursorKey(one) === cursorKey(other);
  return one.agentId === other.agentId && one.family === other.family && one.effort === other.effort;
}

const copy = (choice: FamilyChoice): FamilyChoice => choice.agentId === "cursor" ? { ...choice, parameters: { ...choice.parameters } } : { ...choice };

/**
 * A change with what the page shows under a choice it changes (AC-SAVE-03): a mode changed to one
 * model goes with the one model shown, and a fallback setting changed to the threshold goes with
 * the thresholds shown, each agent's. So the one model Kiln decides is saved with the mode, never by itself.
 *
 *   carried({ mode: "one_model" }, shown)  // { mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "high" } }
 */
export function carried<Change extends SettingsEdits>(change: Change, shown: Pick<SettingsValues, "oneModel" | "fallback">): Change {
  return {
    ...change,
    ...(change.mode === "one_model" && !change.oneModel ? { oneModel: copy(shown.oneModel) } : {}),
    ...(change.fallback?.use === "threshold" && change.fallback.threshold === undefined ? { fallback: { ...change.fallback, ...shownThresholds(shown.fallback, change.fallback.thresholds) } } : {}),
  };
}

/**
 * The thresholds shown, as a change carries them: the one every agent shares as `threshold`, else
 * each agent's, the change's own kept. An Antigravity CLI threshold the file doesn't hold and the
 * change doesn't name is never written for it (Kiln Antigravity CLI, technical design "Limits").
 */
function shownThresholds(shown: SettingsValues["fallback"], named: HeldThresholds | undefined): Pick<NonNullable<SettingsChange["fallback"]>, "threshold" | "thresholds"> {
  const every = { ...shown.thresholds, ...named };
  if (shown.set && !shown.set.antigravity && named?.antigravity === undefined) {
    return { thresholds: Object.fromEntries(Object.entries(every).filter(([agentId]) => agentId !== "antigravity")) as HeldThresholds };
  }
  const shared = sharedThreshold(every);
  return shared === undefined ? { thresholds: every } : { threshold: shared };
}
