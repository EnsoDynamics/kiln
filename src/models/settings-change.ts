// A save is a set of changes (Kiln Model Modes, "Saving"): the fields a person changed, never the
// whole page. This module is what the Model defaults page and the commands share to work out those
// fields, so it reads no file and runs in the browser as it does in Node. The page holds a draft:
// the person's edits over a base, which is what was last read, or Kiln's choices once Restore is
// pending. Only what differs from the base is sent (AC-SAVE-01, AC-SAVE-03).

import { cursorKey } from "./cursor-choice.js";
import type { DefaultsRow, FallbackUse, FamilyChoice, ModelMode } from "./model-defaults.js";
import { sharedThreshold, THRESHOLD_AGENTS, type HeldThresholds, type Thresholds } from "./thresholds.js";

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
/** A person's edits to the page: every change but Restore, which the draft holds beside them. */
export type SettingsEdits = Omit<SettingsChange, "restore">;

/** Every setting on the page, filled in: what a settings file reads as, Kiln's choices where it holds none. */
export interface SettingsValues {
  mode: ModelMode;
  oneModel: FamilyChoice;
  rows: Record<DefaultsRow, { first: FamilyChoice; fallbacks: FamilyChoice[] }>;
  fallback: { use: FallbackUse; thresholds: Thresholds };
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
 * What the page shows: the base with the person's edits over it.
 *
 *   withEdits(base, { fallback: { use: "everything" } }).fallback  // { use: "everything", thresholds: { claude_code: 95, codex: 95, cursor: 95 } }
 */
export function withEdits(base: SettingsValues, edits: SettingsEdits): SettingsValues {
  const rows = Object.fromEntries((Object.keys(base.rows) as DefaultsRow[]).map(row => {
    const held = base.rows[row];
    const edit = edits.rows?.[row];
    const fallbacks = edit?.fallbacks ?? (edit?.fallback ? [edit.fallback, ...held.fallbacks.slice(1)] : held.fallbacks);
    return [row, { first: copy(edit?.first ?? held.first), fallbacks: fallbacks.map(copy) }];
  })) as SettingsValues["rows"];
  return { mode: edits.mode ?? base.mode, oneModel: copy(edits.oneModel ?? base.oneModel), rows, fallback: { use: edits.fallback?.use ?? base.fallback.use, thresholds: thresholdsWith(base.fallback.thresholds, edits.fallback) } };
}

/**
 * Every agent's threshold once a change's `threshold` (every agent's) and then its `thresholds`
 * (the agents it names) are applied.
 *
 *   thresholdsWith({ claude_code: 95, codex: 95, cursor: 95 }, { thresholds: { cursor: 80 } })  // { claude_code: 95, codex: 95, cursor: 80 }
 */
export function thresholdsWith(base: Thresholds, change: Pick<NonNullable<SettingsChange["fallback"]>, "threshold" | "thresholds"> | undefined): Thresholds {
  const every = change?.threshold;
  return Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, change?.thresholds?.[agentId] ?? every ?? base[agentId]])) as Thresholds;
}

/**
 * The edits that still differ from the base. An edit that equals what was read is no longer a
 * change, as when the same value was saved from elsewhere while the page was open.
 *
 *   differing(base, { mode: base.mode, fallback: { use: "everything" } })  // { fallback: { use: "everything" } }
 */
export function differing(base: SettingsValues, edits: SettingsEdits): SettingsEdits {
  const rows: NonNullable<SettingsEdits["rows"]> = {};
  for (const row of Object.keys(edits.rows ?? {}) as DefaultsRow[]) {
    const given = edits.rows![row]!;
    const sides: RowChange = {};
    if (given.first && !sameChoice(given.first, base.rows[row].first)) sides.first = copy(given.first);
    if (given.fallbacks && !sameFallbacks(given.fallbacks, base.rows[row].fallbacks)) sides.fallbacks = given.fallbacks.map(copy);
    if (given.fallback && (!base.rows[row].fallbacks[0] || !sameChoice(given.fallback, base.rows[row].fallbacks[0]))) sides.fallback = copy(given.fallback);
    if (Object.keys(sides).length) rows[row] = sides;
  }
  const use = edits.fallback?.use; const threshold = edits.fallback?.threshold;
  // A threshold for every agent is a change while any agent's differs; one for an agent, while that agent's does.
  const every = threshold !== undefined && THRESHOLD_AGENTS.some(agentId => base.fallback.thresholds[agentId] !== threshold);
  const named = Object.fromEntries(Object.entries(edits.fallback?.thresholds ?? {}).filter(([agentId, value]) => value !== (every ? threshold : base.fallback.thresholds[agentId as keyof Thresholds])));
  const fallback = { ...(use !== undefined && use !== base.fallback.use ? { use } : {}), ...(every ? { threshold } : {}), ...(Object.keys(named).length ? { thresholds: named } : {}) };
  return {
    ...(edits.mode !== undefined && edits.mode !== base.mode ? { mode: edits.mode } : {}),
    ...(edits.oneModel && !sameChoice(edits.oneModel, base.oneModel) ? { oneModel: copy(edits.oneModel) } : {}),
    ...(Object.keys(rows).length ? { rows } : {}),
    ...(Object.keys(fallback).length ? { fallback } : {}),
  };
}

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
    ...(change.fallback?.use === "threshold" && change.fallback.threshold === undefined ? { fallback: { ...change.fallback, ...shownThresholds(shown.fallback.thresholds, change.fallback.thresholds) } } : {}),
  };
}

/** The thresholds shown, as a change carries them: the one every agent shares as `threshold`, else each agent's, the change's own kept. */
function shownThresholds(shown: Thresholds, named: HeldThresholds | undefined): Pick<NonNullable<SettingsChange["fallback"]>, "threshold" | "thresholds"> {
  const every = { ...shown, ...named };
  const shared = sharedThreshold(every);
  return shared === undefined ? { thresholds: every } : { threshold: shared };
}

/** The page's draft: the person's edits, and whether Restore Kiln's defaults is pending. */
export interface SettingsDraft { restore: boolean; edits: SettingsEdits }

/**
 * Whether Restore Kiln's defaults is a change for a save to `target`: while Model defaults or this
 * PRD's own settings hold any field, and, saved for every PRD, while this PRD has its own settings
 * at all, even a copy holding no field, since that save removes them so the PRD follows the
 * defaults again (AC-SAVE-03, SAVE-008).
 *
 *   restoreChanges({ source: "prd", holdsSettings: false }, "every_prd")  // true
 *   restoreChanges({ source: "prd", holdsSettings: false }, "this_prd")   // false
 */
export function restoreChanges(view: { source: "defaults" | "prd"; holdsSettings: boolean }, target: SaveTarget): boolean {
  return view.holdsSettings || (view.source === "prd" && target === "every_prd");
}

/** What a draft is read against: the settings as loaded, Kiln's choices, and whether Restore is a change for the selected target (`restoreChanges`). */
export interface DraftBase { loaded: SettingsValues; kilnChoices: SettingsValues; holdsSettings: boolean }

/**
 * What the page shows for a draft and what Save would send (Kiln Model Modes, "The page holds a
 * draft"). With Restore pending the base is Kiln's choices, so the page shows them and a later
 * edit is one that differs from them. Restore is itself a change only while a file holds a field.
 *
 *   draftState({ restore: false, edits: { fallback: { use: "threshold" } } }, base)
 *   // { shown: { …, fallback: { use: "threshold", thresholds: { claude_code: 95, … } } }, changes: { fallback: { use: "threshold", thresholds: { claude_code: 95, … } } }, dirty: true }
 */
export function draftState(draft: SettingsDraft, base: DraftBase): { shown: SettingsValues; changes: SettingsChange; dirty: boolean } {
  const from = draft.restore ? base.kilnChoices : base.loaded;
  const shown = withEdits(from, draft.edits);
  const edits = carried(differing(from, draft.edits), shown);
  const restore = draft.restore && base.holdsSettings;
  const dirty = restore || Object.keys(edits).length > 0;
  return { shown, changes: { ...(draft.restore && dirty ? { restore: true as const } : {}), ...edits }, dirty };
}
