// What on a PRD's Models tab counts as different from the person's saved models (Kiln Follow Your
// Run UI AC-DEFAULTS-02, AC-DEFAULTS-03; technical design "What Counts as Different"). The tab, the
// save as the defaults, the test for following them again and `kiln model-defaults … --prd` all
// decide with this module. No file is read here.

import type { AgentId } from "../state/agent-ids.js";
import type { FamilyChoice, ModelDefaults } from "./model-defaults.js";
import { agentThreshold, modelModeOf, oneModelOf } from "./model-defaults.js";
import { DEFAULTS_ROWS, MODELS_KEYS, ROW_NAMES, type DefaultsRow, type ModelsKey } from "./model-rows.js";
import { installedIn, startChoice, type ModelList } from "./resolver.js";
import { sameChoice, sameFallbacks, type SettingsChange } from "./settings-change.js";
import { THRESHOLD_AGENTS } from "./thresholds.js";

const KEY_NAMES: Record<ModelsKey, string> = { ...ROW_NAMES, mode: "How models are picked", one_model: "The one model", fallback: "When a fallback is used", thresholds: "The usage limit marks" };

/** The rows of one PRD's tab that can't change now, each with why, and the choices it still shows. None for a PRD whose every row is open. */
export type FixedRows = Partial<Record<DefaultsRow, { reason: string; first?: FamilyChoice; fallbacks?: readonly FamilyChoice[] }>>;

type Lists = Partial<Record<AgentId, ModelList>>;
const isRow = (key: ModelsKey): key is DefaultsRow => (DEFAULTS_ROWS as readonly string[]).includes(key);

/** Why a key can't be changed now; how models are picked can until every row is over (AC-MODELS-04). */
export function fixedReason(key: ModelsKey, fixed: FixedRows): string | undefined {
  if (isRow(key)) return fixed[key]?.reason;
  return DEFAULTS_ROWS.every(row => fixed[row]) ? fixed.pull_request!.reason : undefined;
}

/** What a change names, Restore aside. */
export function namedKeys(change: SettingsChange): ModelsKey[] {
  const named = new Set<ModelsKey>(DEFAULTS_ROWS.filter(row => change.rows?.[row] !== undefined));
  if (change.mode !== undefined) named.add("mode");
  if (change.oneModel !== undefined) named.add("one_model");
  if (change.fallback?.use !== undefined) named.add("fallback");
  if (change.fallback?.threshold !== undefined || change.fallback?.thresholds !== undefined) named.add("thresholds");
  return MODELS_KEYS.filter(key => named.has(key));
}

/** The first key a change names that can't change now, as the refusal every page and script gets. */
export function fixedRefusal(change: SettingsChange, fixed: FixedRows): string | undefined {
  const keys = change.restore ? MODELS_KEYS.filter(key => !isRow(key)).slice(0, 1) : namedKeys(change);
  const key = keys.find(one => fixedReason(one, fixed) !== undefined);
  return key && `${KEY_NAMES[key]} can’t be changed now: ${fixedReason(key, fixed)}.`;
}

/** The providers whose marks the table shows: every one a shown choice names, a row that is over by the choices kept for it. */
export function namedProviders(own: Pick<ModelDefaults, "rows">, fixed: FixedRows = {}): AgentId[] {
  const named = new Set(DEFAULTS_ROWS.flatMap(row => { const over = fixed[row]; return over?.first ? [over.first, ...(over.fallbacks ?? [])] : [own.rows[row].first, ...own.rows[row].fallbacks]; }).map(choice => choice.agentId));
  return THRESHOLD_AGENTS.filter(agentId => named.has(agentId));
}

/** Whether one key's value isn't the saved one, whatever the tab shows of it now. */
export function keyDiffers(key: ModelsKey, own: ModelDefaults, saved: ModelDefaults, lists: Lists, fixed: FixedRows = {}): boolean {
  const start = startChoice(lists);
  if (isRow(key)) return !sameChoice(own.rows[key].first, saved.rows[key].first) || !sameFallbacks(own.rows[key].fallbacks, saved.rows[key].fallbacks);
  if (key === "mode") return modelModeOf(own, start) !== modelModeOf(saved, start);
  if (key === "one_model") { const claude = installedIn(lists, "claude_code"); return !sameChoice(oneModelOf(own, claude, start), oneModelOf(saved, claude, start)); }
  if (key === "fallback") return own.fallback.use !== saved.fallback.use;
  return namedProviders(own, fixed).some(agentId => agentThreshold(own.fallback, agentId) !== agentThreshold(saved.fallback, agentId));
}

/**
 * The rows that can't change now, have no choice kept for their work, and would show another one
 * once the PRD follows the defaults (AC-DEFAULTS-02): only its running Kiln can keep theirs first.
 * `saving`: the PRD's own choices that count as different are saved as the defaults on the way.
 */
export function rowsChangedByFollowing(own: ModelDefaults, saved: ModelDefaults, lists: Lists, fixed: FixedRows, saving: boolean): DefaultsRow[] {
  const mode = modelModeOf(own, startChoice(lists));
  const sameMode = saving || mode === modelModeOf(saved, startChoice(lists));
  const kept: readonly ModelsKey[] = saving ? differentModels(own, saved, lists, fixed) : [];
  const changes = (row: DefaultsRow) => !sameMode || (mode === "one_model" ? !saving && keyDiffers("one_model", own, saved, lists) : keyDiffers(row, own, saved, lists) && !kept.includes(row));
  return DEFAULTS_ROWS.filter(row => fixed[row] && !fixed[row]!.first && changes(row));
}

/** What the tab shows under the way its models are picked; what it hides never counts. */
function shownKeys(own: ModelDefaults, lists: Lists): readonly ModelsKey[] {
  if (modelModeOf(own, startChoice(lists)) === "one_model") return ["mode", "one_model"];
  return [...DEFAULTS_ROWS, "mode", "fallback", ...(own.fallback.use === "threshold" ? ["thresholds" as const] : [])];
}

/**
 * What on a PRD's tab counts as different from the saved models: what can still change when its
 * value isn't the saved one, and what can't only when the person changed it on this PRD. A PRD's
 * file from before the list was kept counts every row that differs as changed there.
 *
 *   differentModels(own, saved, lists, {})  // ["standard", "fallback"]
 */
export function differentModels(own: ModelDefaults, saved: ModelDefaults, lists: Lists, fixed: FixedRows): ModelsKey[] {
  return shownKeys(own, lists).filter(key => keyDiffers(key, own, saved, lists, fixed)
    && (fixedReason(key, fixed) === undefined || own.changedHere === undefined || own.changedHere.includes(key)));
}
