// Changing a model choice (Kiln Phase Model Tiers AC-PICK-03, AC-OTHER-01, AC-DEFAULT-02,
// AC-DEFAULT-05, AC-FALLBACK-01; technical design "Model defaults file", "HTTP" and "Command
// line"): one module behind the page, `POST /api/model-defaults`, `kiln model-defaults`, the row
// Change and `kiln model`, so every surface applies the same omitted-effort rule and refusals.
// A save is a set of changes for every PRD or for one (Kiln Model Modes, "Saving"; AC-SAVE-01 to
// AC-SAVE-05): every write re-reads the file, applies the changes and replaces it atomically.

import { cursorKey, editorKey, type CursorChoice } from "./cursor-choice.js";
import { commitSettingsPair, olderSettingsWriter, SettingsRecoveryPending, withSettingsLock } from "./settings-transaction.js";
import { rmSync } from "node:fs";
import { autoModeError, type ModelEntry } from "../account/model-list.js";
import { AGENT_NAMES, type AgentId } from "../state/records.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { DEFAULTS_ROWS, MODEL_DEFAULTS_SCHEMA, readModelDefaults, modelModeOf, oneModelOf, ROW_NAMES, settingsRevision, settingsInForce, shippedDefaults, type DefaultsRow, type FallbackUse, type FamilyChoice, type ModelChoice, type ModelDefaults, type ModelDefaultsRead, type ModelMode, type SettingsPaths } from "./model-defaults.js";
import { cursorOnlyInstallation, codexFamilyOf, familyName, newestOfFamily as newestOnAnyPage, type ModelList } from "./resolver.js";
import { carried, sameChoice, sameFallbacks, type SaveTarget, type SettingsChange } from "./settings-change.js";
import { everyThreshold, sharedThreshold, THRESHOLD_AGENTS, validThreshold, type HeldThresholds, type Thresholds } from "./thresholds.js";

/**
 * A refusal: 400 malformed, 409 the settings in force can't be read (`source` says which file,
 * and `canRestore` whether its one write is allowed: Restore over Model defaults, Use my defaults
 * here over a PRD's own settings), 422 a choice or value Kiln won't save, 500 a save to two files
 * whose second write failed.
 */
export interface Refusal { ok: false; status: 400 | 409 | 422 | 500; reason: string; path?: string; canRestore?: boolean; source?: "defaults" | "prd"; transactionId?: string; committed?: true; revision?: string }

export { ROW_NAMES };

/**
 * The one omitted-effort rule (technical design, "Command line"): a model that takes no effort
 * saves none, and an effort given for it is refused; for one that takes effort, a given effort must
 * be one it offers, and an omitted one is the default its agent reports when the model's list of
 * efforts includes it. Claude Code reports no default, so its choices name their effort.
 *
 *   effortToSave(gptSol, undefined)   // { effort: "medium" } when Codex reports medium as Sol's default
 *   effortToSave(opus, undefined)     // { problem: "Choose an effort for Opus 5.5; no supported default was reported." }
 */
export function effortToSave(entry: ModelEntry, effort: string | undefined): { effort?: string } | { problem: string } {
  if (!entry.supportsEffort) return effort === undefined ? {} : { problem: `${entry.displayName} takes no effort; leave the effort out.` };
  if (effort !== undefined) return entry.supportedEffortLevels.includes(effort as never) ? { effort } : { problem: `${entry.displayName} doesn't offer ${effort} effort.` };
  if (entry.defaultEffort && entry.supportedEffortLevels.includes(entry.defaultEffort as never)) return { effort: entry.defaultEffort };
  return { problem: `Choose an effort for ${entry.displayName}; no supported default was reported.` };
}

/** Model defaults has its own Refresh models link, so its messages name that. */
const newestOfFamily = (choice: FamilyChoice, models: ModelEntry[]) => newestOnAnyPage(choice, models, "Refresh models");

function listRefusal(agentId: AgentId, list: ModelList | undefined): string | undefined {
  if (agentId === "cursor" && (!list || list.installed === false)) return "Install Cursor CLI on PATH, sign in with agent login, then refresh models.";
  if (agentId === "cursor" && list?.models?.length === 0) return "Cursor offers no verified named models on this account. Check team access and refresh models.";
  if (list?.models) return undefined;
  if (list?.pending) return `Reading ${AGENT_NAMES[agentId]} models… Try again in a moment.`;
  return list?.error ?? `${AGENT_NAMES[agentId]}'s model list can't be read.`;
}

/**
 * A choice for one activity, checked against its agent's model list now, with its effort filled
 * in by the omitted-effort rule (`POST /api/model`, `kiln model`).
 *
 *   checkModelChoice({ agentId: "claude_code", model: "sonnet", effort: "low" }, lists)  // { ok: true, choice: { agentId: "claude_code", model: "sonnet", effort: "low" } }
 */
export function checkModelChoice(choice: ModelChoice, lists: Partial<Record<AgentId, ModelList>>): { ok: true; choice: ModelChoice } | Refusal {
  const list = lists[choice.agentId];
  const unreadable = listRefusal(choice.agentId, list);
  if (unreadable) return { ok: false, status: 422, reason: unreadable };
  if (choice.agentId === "cursor") return checkedCursor(choice, list!.models!);
  const entry = list!.models!.find(one => one.value === choice.model);
  if (!entry) return { ok: false, status: 422, reason: `${AGENT_NAMES[choice.agentId]} doesn't offer ${choice.model} on this account.` };
  const effort = effortToSave(entry, choice.effort);
  if ("problem" in effort) return { ok: false, status: 422, reason: effort.problem };
  const auto = choice.agentId === "claude_code" ? autoModeError(entry) : undefined;
  if (auto) return { ok: false, status: 422, reason: auto };
  return { ok: true, choice: { agentId: choice.agentId, model: entry.value, ...effort } };
}

/** A Model defaults side, checked the same way against the newest model of its family. */
export function checkFamilyChoice(choice: FamilyChoice, lists: Partial<Record<AgentId, ModelList>>): { ok: true; choice: FamilyChoice } | Refusal {
  const list = lists[choice.agentId];
  const unreadable = listRefusal(choice.agentId, list);
  if (unreadable) return { ok: false, status: 422, reason: unreadable };
  if (choice.agentId === "cursor") return checkedCursor(choice, list!.models!);
  const found = newestOfFamily(choice, list!.models!);
  if (!found.entry) return { ok: false, status: 422, reason: found.problem! };
  const effort = effortToSave(found.entry, choice.effort);
  if ("problem" in effort) return { ok: false, status: 422, reason: effort.problem };
  const auto = choice.agentId === "claude_code" ? autoModeError(found.entry) : undefined;
  if (auto) return { ok: false, status: 422, reason: auto };
  return { ok: true, choice: { agentId: choice.agentId, family: choice.family.toLowerCase(), ...effort } };
}

function checkedCursor(choice: CursorChoice, models: ModelEntry[]): { ok: true; choice: CursorChoice } | Refusal {
  const found = newestOfFamily(choice, models);
  if (!found.entry?.cursor || choice.launchSpec !== undefined && found.entry.cursor.launchSpec !== choice.launchSpec) return { ok: false, status: 422, reason: found.problem ?? "Refresh the Cursor catalog and choose this preset again." };
  return { ok: true, choice: found.entry.cursor };
}

export type SkillChange =
  /** A requirements stage's choice remembered for every PRD against its skill, and forgetting it (Kiln Requirements Stages AC-MODEL-03, AC-MODEL-05). */
  | { remember: { skill: string; choice: FamilyChoice | ModelChoice } }
  | { forget: { skill: string } };

/**
 * The form a remembered choice is kept in (technical design, "Form of a remembered stage
 * choice"): the model's family when it has one, as a Model defaults row stores it, otherwise the
 * exact model, so a choice kept for every PRD doesn't pin last year's version.
 *
 *   rememberedForm({ agentId: "codex", model: "gpt-6.2-sol", effort: "high" })  // { agentId: "codex", family: "sol", effort: "high" }
 *   rememberedForm({ agentId: "claude_code", model: "opus", effort: "high" })     // { agentId: "claude_code", family: "opus", effort: "high" }
 */
export function rememberedForm(choice: ModelChoice): FamilyChoice | ModelChoice {
  const effort = choice.effort ? { effort: choice.effort } : {};
  if (choice.agentId === "codex") { const parsed = codexFamilyOf(choice.model); return parsed ? { agentId: "codex", family: parsed.family, ...effort } : choice; }
  const family = /^claude-([a-z]+)-\d/.exec(choice.model)?.[1] ?? (/^[a-z]+$/.test(choice.model) ? choice.model : undefined);
  return family ? { agentId: "claude_code", family, ...effort } : choice;
}

/** A settings file as written: schema 5, holding only what the person set. */
type RawFile = { schemaVersion: number; skills?: ModelDefaults["skills"]; mode?: ModelMode; oneModel?: FamilyChoice; rows?: Partial<Record<DefaultsRow, { first?: FamilyChoice; fallbacks?: FamilyChoice[] }>>; fallback?: { use?: FallbackUse; thresholds?: HeldThresholds } };

type Lists = Partial<Record<AgentId, ModelList>>;

/** What each settings file is called in a refusal that has to say which of two refused. */
const FILE_NAMES = { defaults: "Model defaults", prd: "This PRD's own settings" } as const;

/**
 * One settings file with a change in place (Kiln Model Modes, "Saving"): Restore first, which
 * clears every field the file holds, then the rest. Each side and the one model pass the checks a
 * choice passes anywhere, and a row's two sides can't end on one agent. Nothing is written here,
 * so a save to two files checks both before it writes either.
 *
 *   withChange(shippedDefaults(), { fallback: { use: "everything" } }, lists)  // { ok: true, raw: { schemaVersion: 5, fallback: { use: "everything" } } }
 */
function withChange(held: ModelDefaults, change: SettingsChange, lists: Lists): { ok: true; raw: RawFile } | Refusal {
  const settings = change.restore ? shippedDefaults() : held;
  const raw = heldFields(settings);
  if (change.mode !== undefined) raw.mode = change.mode;
  if (change.mode === "one_model" && !change.oneModel && !settings.oneModel && cursorOnlyInstallation(lists)) return { ok: false, status: 422, reason: "Choose a named Cursor model to finish setup." };
  if (change.oneModel) {
    const checked = checkFamilyChoice(change.oneModel, lists);
    if (!checked.ok) return checked;
    raw.oneModel = checked.choice;
  }
  for (const row of DEFAULTS_ROWS) {
    const given = change.rows?.[row];
    if (!given) continue;
    const current = settings.rows[row];
    let first = current.first;
    if (given.first) {
      const checked = checkFamilyChoice(given.first, lists);
      if (!checked.ok) return checked;
      first = checked.choice;
    }
    if ((given.fallback || given.fallback2 || given.removeFallback) && given.fallbacks) return { ok: false, status: 400, reason: "Choose fallback or fallbacks in a row." };
    let effective = current.fallbacks;
    if (given.fallbacks !== undefined) {
      if (given.fallbacks.length > 2) return { ok: false, status: 422, reason: "A row takes at most two fallbacks." };
      effective = [];
      for (const item of given.fallbacks) {
        const checked = checkFamilyChoice(item, lists);
        if (!checked.ok) return checked;
        effective.push(checked.choice);
      }
    } else if (given.fallback || given.fallback2 || given.removeFallback) {
      effective = [...current.fallbacks];
      if (given.removeFallback && (given.removeFallback === 1 ? given.fallback : given.fallback2)) return { ok: false, status: 400, reason: "Cannot set and remove the same fallback position." };
      for (const [index, item] of [given.fallback, given.fallback2].entries()) {
        if (!item) continue;
        if (index > effective.length) return { ok: false, status: 422, reason: "Choose Fallback 1 before Fallback 2." };
        const checked = checkFamilyChoice(item, lists);
        if (!checked.ok) return checked;
        effective[index] = checked.choice;
      }
      if (given.removeFallback) {
        if (given.removeFallback > effective.length) return { ok: false, status: 422, reason: "There is no fallback in that position." };
        effective.splice(given.removeFallback - 1, 1);
      }
    }
    if (effective.some(choice => choice.agentId === first.agentId)) return { ok: false, status: 422, reason: `The ${ROW_NAMES[row]} row's first choice and fallback would both be on ${AGENT_NAMES[first.agentId]}. To move the row to ${AGENT_NAMES[first.agentId]}, change both sides in one save.` };
    if (effective.length === 2 && effective[0]!.agentId === effective[1]!.agentId) return { ok: false, status: 422, reason: "Each fallback must use a different CLI." };
    raw.rows = { ...raw.rows, [row]: { ...raw.rows?.[row], ...(given.first ? { first } : {}), ...(effective !== current.fallbacks ? { fallbacks: effective } : {}) } };
  }
  if (change.fallback) {
    // `threshold` sets every agent's; `thresholds` sets the agents it names (Kiln Accounts and Usage, "HTTP").
    const { use, threshold, thresholds } = change.fallback;
    if (threshold !== undefined && !validThreshold(threshold) || Object.values(thresholds ?? {}).some(value => !validThreshold(value))) return { ok: false, status: 422, reason: "The threshold is a whole-number percent from 1 to 100." };
    if (Object.keys(thresholds ?? {}).some(agentId => !THRESHOLD_AGENTS.includes(agentId as AgentId))) return { ok: false, status: 400, reason: `A threshold is set for ${THRESHOLD_AGENTS.join(", ")}.` };
    const held = { ...raw.fallback?.thresholds, ...(threshold === undefined ? {} : Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, threshold]))), ...thresholds };
    raw.fallback = { ...raw.fallback, ...(use === undefined ? {} : { use }), ...(Object.keys(held).length ? { thresholds: held } : {}) };
  }
  return { ok: true, raw };
}

/** Remembered skill choices always belong to this computer, including when a PRD has its own settings. */
export function editSkillChoice(path: string, change: SkillChange, lists: Lists): { ok: true } | Refusal {
  return changeSettings({ defaultsPath: path }, undefined, () => editSkillChoiceLocked(path, change, lists));
}

function editSkillChoiceLocked(path: string, change: SkillChange, lists: Lists): { ok: true } | Refusal {
  const read = readModelDefaults(path);
  if (!read.ok) return unreadable("defaults", read);
  const raw = heldFields(read.defaults);
  const skills = { ...read.defaults.skills };
  if ("forget" in change) {
    if (!Object.hasOwn(skills, change.forget.skill)) return { ok: false, status: 422, reason: `No choice is saved for ${change.forget.skill}.` };
    delete skills[change.forget.skill];
  } else {
    const { skill, choice } = change.remember;
    if (!skill.trim()) return { ok: false, status: 400, reason: "Name the skill the choice is saved for." };
    const checked = "family" in choice ? checkFamilyChoice(choice, lists) : checkModelChoice(choice, lists);
    if (!checked.ok) return checked;
    Object.defineProperty(skills, skill, { value: checked.choice, enumerable: true, configurable: true });
  }
  if (Object.keys(skills).length) raw.skills = skills;
  writeJsonAtomically(path, raw);
  return { ok: true };
}

const RESTORED_NOTICE = "Kiln's defaults are restored, and the fallback is now off.";

/** A settings file that can't be read, as the refusal every surface gives for it. */
function unreadable(source: "defaults" | "prd", read: Extract<ModelDefaultsRead, { ok: false }>): Refusal {
  return { ok: false, status: 409, reason: read.reason, path: read.path, canRestore: read.canRestore, source };
}

function changeSettings<T>(paths: SettingsPaths, revision: string | undefined, work: () => T, writing = true): T | Refusal {
  try {
    return withSettingsLock(paths.defaultsPath, () => {
      const older = writing && olderSettingsWriter(paths.defaultsPath);
      if (older) return { ok: false, status: 409, reason: older } as Refusal;
      if (revision !== undefined && revision !== settingsRevision(paths)) {
        return { ok: false, status: 409, reason: "Model settings changed. Refresh and reapply your edits." } as Refusal;
      }
      const answer = work();
      if (answer && typeof answer === "object" && "canRestore" in answer) return { ...answer, revision: settingsRevision(paths) };
      return answer;
    });
  } catch (error) {
    if (error instanceof SettingsRecoveryPending) return { ok: false, status: 500, reason: error.message, committed: true, transactionId: error.transactionId };
    return { ok: false, status: 500, reason: `Could not access model settings: ${(error as Error).message}` };
  }
}

/**
 * Saves a set of changes for every PRD on this computer or for one PRD only (AC-SAVE-01,
 * AC-SAVE-03, AC-SAVE-04; Kiln Model Modes, "Saving"). Where they go follows the PRD the save
 * comes from, which is the one `paths.settingsPath` belongs to; a save with no such path is a
 * command for Model defaults alone.
 *
 *   The PRD follows the defaults, every PRD    → Model defaults
 *   The PRD follows the defaults, this PRD     → new own settings: what Model defaults holds, with the changes
 *   The PRD has its own settings, this PRD     → its own settings
 *   The PRD has its own settings, every PRD    → Model defaults and its own settings (SAVE-004)
 *
 * The last row is checked against both files before either is written, and is safe to repeat. With
 * Restore in it, the PRD's own settings are removed, since they would hold exactly what Model
 * defaults then holds (SAVE-008). A file that can't be read refuses every save over it; Restore for
 * every PRD is the one write allowed over Model defaults that don't parse.
 *
 *   saveSettings({ defaultsPath }, "every_prd", { fallback: { use: "everything" } }, lists)  // { ok: true }
 */
export function saveSettings(paths: SettingsPaths, target: SaveTarget, change: SettingsChange, lists: Lists, revision?: string, includeShown = false): { ok: true; notice?: string } | Refusal {
  return changeSettings(paths, revision, () => saveSettingsLocked(paths, target, change, lists, includeShown));
}

function saveSettingsLocked(paths: SettingsPaths, target: SaveTarget, change: SettingsChange, lists: Lists, includeShown: boolean): { ok: true; notice?: string } | Refusal {
  const inForce = settingsInForce(paths);
  const own = inForce.source === "prd";
  if (includeShown && inForce.read.ok) change = carried(change, { oneModel: oneModelOf(inForce.read.defaults, lists.claude_code !== undefined && lists.claude_code.installed !== false, cursorOnlyInstallation(lists)), fallback: { use: inForce.read.defaults.fallback.use, thresholds: everyThreshold(inForce.read.defaults.fallback.thresholds) } });
  if (target === "this_prd" && paths.settingsPath === undefined) throw new Error("A save for one PRD needs that PRD's state directory.");
  // The settings in force can't be read: only Restore for every PRD, over Model defaults that don't parse, is allowed.
  if (!inForce.read.ok && (own || !(target === "every_prd" && change.restore && inForce.read.canRestore))) return unreadable(inForce.source, inForce.read);
  if (own && target === "this_prd") return write(paths.settingsPath!, inForce.read, change, lists);

  const defaults = own ? readModelDefaults(paths.defaultsPath) : inForce.read;
  const restoringUnread = !defaults.ok;
  if (!defaults.ok && !(change.restore && defaults.canRestore)) return unreadable("defaults", defaults);
  if (!own && target === "this_prd") return write(paths.settingsPath!, defaults, change, lists);

  const forDefaults = withChange(defaults.ok ? defaults.defaults : shippedDefaults(), change, lists);
  if (!forDefaults.ok) return own ? named("defaults", forDefaults) : forDefaults;
  if (defaults.ok && Object.keys(defaults.defaults.skills).length) forDefaults.raw.skills = defaults.defaults.skills;
  const notice = restoringUnread ? { notice: RESTORED_NOTICE } : {};
  if (!own) { writeJsonAtomically(paths.defaultsPath, forDefaults.raw); return { ok: true, ...notice }; }

  // Both files: the same changes can pass in one and fail in the other, so both are checked before either is written.
  const forOwn = change.restore ? undefined : withChange((inForce.read as Extract<ModelDefaultsRead, { ok: true }>).defaults, change, lists);
  if (forOwn && !forOwn.ok) return named("prd", forOwn);
  commitSettingsPair(paths.defaultsPath, forDefaults.raw, paths.settingsPath!, forOwn?.raw ?? null, settingsRevision(paths));
  return { ok: true, ...notice };
}

/** One file written with the change in place, from how it reads now. */
function write(path: string, read: ModelDefaultsRead, change: SettingsChange, lists: Lists): { ok: true } | Refusal {
  if (!read.ok) throw new Error(read.reason);
  const next = withChange(read.defaults, change, lists);
  if (!next.ok) return next;
  writeJsonAtomically(path, next.raw);
  return { ok: true };
}

/** A refusal from one of two files, saying which. */
function named(file: keyof typeof FILE_NAMES, refusal: Refusal): Refusal {
  return { ...refusal, reason: `${FILE_NAMES[file]}: ${refusal.reason} Nothing was saved.` };
}

/**
 * Use my defaults here (AC-SAVE-05): removes the PRD's own settings, so it follows Model defaults
 * again, whether or not Model defaults can be read. It is the one write allowed over own settings
 * that don't parse, and is refused over a file a newer Kiln wrote. A PRD with none is left as it is.
 *
 *   useDefaults({ defaultsPath, settingsPath })  // { ok: true }
 */
export function useDefaults(paths: SettingsPaths, revision?: string): { ok: true } | Refusal {
  return changeSettings(paths, revision, () => useDefaultsLocked(paths));
}

function useDefaultsLocked(paths: SettingsPaths): { ok: true } | Refusal {
  if (paths.settingsPath === undefined) throw new Error("Use my defaults here needs the PRD's state directory.");
  const inForce = settingsInForce(paths);
  if (inForce.source !== "prd") return { ok: true };
  if (!inForce.read.ok && !inForce.read.canRestore) return unreadable("prd", inForce.read);
  rmSync(paths.settingsPath, { force: true });
  return { ok: true };
}

/** A choice in the Models block (`choose`): the mode, the one model, or both. */
export type ModelsBlockChoice = Pick<SettingsChange, "mode" | "oneModel">;

/**
 * A choice made in the Models block (AC-PRD-02; Kiln Model Modes, "A choice in the Models
 * block"): applied at once to this PRD's own settings, created from Model defaults when there are
 * none, with the checks a save has. A mode changed to one model carries the one model the block
 * shows. Afterwards, when the PRD's own settings read the same as Model defaults, they are removed
 * and the PRD follows the defaults again (SAVE-005). Only this does that comparison; a save from
 * the page or a `--prd` command always leaves the PRD with its own settings.
 *
 *   chooseForPrd(paths, { mode: "one_model" }, lists, true)   // { ok: true }: own settings with Claude Code · Opus · high
 *   chooseForPrd(paths, { mode: "recommended" }, lists, true) // { ok: true }: equal to the defaults again, so removed
 */
export function chooseForPrd(paths: SettingsPaths, choice: ModelsBlockChoice, lists: Lists, claudeCodeInstalled: boolean, revision?: string): { ok: true } | Refusal {
  return changeSettings(paths, revision, () => chooseForPrdLocked(paths, choice, lists, claudeCodeInstalled));
}

function chooseForPrdLocked(paths: SettingsPaths, choice: ModelsBlockChoice, lists: Lists, claudeCodeInstalled: boolean): { ok: true } | Refusal {
  if (paths.settingsPath === undefined) throw new Error("A choice for one PRD needs that PRD's state directory.");
  const inForce = settingsInForce(paths);
  const shown = inForce.read.ok ? { oneModel: oneModelOf(inForce.read.defaults, claudeCodeInstalled, cursorOnlyInstallation(lists)), fallback: { use: inForce.read.defaults.fallback.use, thresholds: everyThreshold(inForce.read.defaults.fallback.thresholds) } } : undefined;
  const saved = saveSettings(paths, "this_prd", shown ? carried(choice, shown) : choice, lists);
  if (!saved.ok) return saved;
  const own = settingsInForce(paths).read;
  const defaults = readModelDefaults(paths.defaultsPath);
  if (own.ok && defaults.ok && sameSettings(own.defaults, defaults.defaults, claudeCodeInstalled, cursorOnlyInstallation(lists))) rmSync(paths.settingsPath, { force: true });
  return { ok: true };
}

/**
 * Whether two settings files read the same, filled in with Kiln's choices where they hold
 * nothing (SAVE-005): the mode, every row's two sides, the fallback setting and threshold, and the
 * one model unless the mode is the recommended model for each phase. Only values count, not
 * whether a file holds a field.
 */
function sameSettings(one: ModelDefaults, other: ModelDefaults, claudeCodeInstalled: boolean, cursorOnly: boolean): boolean {
  const mode = modelModeOf(one, cursorOnly);
  if (mode !== modelModeOf(other, cursorOnly)) return false;
  const mine = everyThreshold(one.fallback.thresholds); const theirs = everyThreshold(other.fallback.thresholds);
  if (one.fallback.use !== other.fallback.use || THRESHOLD_AGENTS.some(agentId => mine[agentId] !== theirs[agentId])) return false;
  if (DEFAULTS_ROWS.some(row => !sameChoice(one.rows[row].first, other.rows[row].first) || !sameFallbacks(one.rows[row].fallbacks, other.rows[row].fallbacks))) return false;
  return mode === "recommended" || sameChoice(oneModelOf(one, claudeCodeInstalled, cursorOnly), oneModelOf(other, claudeCodeInstalled, cursorOnly));
}

/**
 * The fields a settings file holds, as schema 5 writes them, from how it read: only what the
 * person set, with a schema 1 file's switch, its carried Preflight and Pull request rows, and an
 * older file's Preflight and pull request row as the two rows that replace it, included.
 *
 * An older file's one threshold is written as every agent's (Kiln Accounts and Usage AC-THRESH-03).
 *
 *   heldFields(shippedDefaults())  // { schemaVersion: 5 }
 */
export function heldFields(settings: ModelDefaults): RawFile {
  const rows: NonNullable<RawFile["rows"]> = {};
  for (const row of DEFAULTS_ROWS) {
    const one = settings.rows[row];
    if (one.firstSet || one.fallbackSet) rows[row] = { ...(one.firstSet ? { first: one.first } : {}), ...(one.fallbackSet ? { fallbacks: one.fallbacks } : {}) };
  }
  const { use, useSet, thresholds } = settings.fallback;
  const thresholdSet = Object.keys(thresholds).length > 0;
  return {
    schemaVersion: MODEL_DEFAULTS_SCHEMA,
    ...(settings.modeSet ? { mode: settings.mode } : {}),
    ...(settings.oneModel ? { oneModel: settings.oneModel } : {}),
    ...(Object.keys(rows).length ? { rows } : {}),
    ...(useSet || thresholdSet ? { fallback: { ...(useSet ? { use } : {}), ...(thresholdSet ? { thresholds: { ...thresholds } } : {}) } } : {}),
  };
}

/** A side as the page shows it: its agent, family, effort, the model it resolves to now, and whether the person set it. */
export interface DefaultsSideView { model?: string; parameters?: CursorChoice["parameters"]; launchSpec?: string; agentId: AgentId; agent: string; family: string; familyName: string; effort?: string; modelName?: string; problem?: string; set: boolean }

/** A family an agent offers, for the page's editor: its newest model and the efforts it takes. */
export interface FamilyOption { model?: string; parameters?: CursorChoice["parameters"]; launchSpec?: string; family: string; familyName: string; modelName: string; efforts: string[]; defaultEffort?: string }

/** The settings a page or command shows, each choice with the model it resolves to now. */
export interface SettingsValuesView {
  mode: ModelMode;
  /** The one model: the one the person picked, else Kiln's for this computer. */
  oneModel: DefaultsSideView;
  rows: Record<DefaultsRow, { first: DefaultsSideView; fallback?: DefaultsSideView; fallbacks: DefaultsSideView[] }>;
  /**
   * `enabled` is true unless the setting is Never, so a reader of the switch keeps its meaning.
   * `thresholds` holds every agent's, with whether the file holds it; `threshold` is there only
   * while every agent's is the same (Kiln Accounts and Usage, "`threshold` in command output").
   */
  fallback: { use: FallbackUse; thresholds: Record<AgentId, { percent: number; set: boolean }>; threshold?: number; enabled: boolean };
}

/**
 * `GET /api/model-defaults` and `kiln model-defaults` (Kiln Model Modes, "HTTP"): the settings in
 * force for a PRD, its own when `source` is `prd`, or Model defaults alone for a command given no
 * PRD. Each choice's `set` says whether the file in force holds it.
 */
export interface ModelDefaultsView extends SettingsValuesView {
  revision?: string;
  source: "defaults" | "prd";
  /** The PRD the settings are in force for; absent for Model defaults read with no PRD. */
  prd?: string;
  /** Choices remembered for every PRD against a requirements stage's skill (Kiln Requirements Stages AC-MODEL-03). */
  skills: { skill: string; agent: string; agentId: AgentId; name: string; effort?: string; family?: string; model?: string }[];
  /** `readinessKnown` is false while Kiln hasn't read that agent's readiness; then no readiness is claimed. */
  agents: { agentId: AgentId; agent: string; installed: boolean; readinessKnown: boolean; families: FamilyOption[]; modelListError?: string; readinessErrors?: string[] }[];
  /** The settings as an empty file reads now, which Restore Kiln's defaults puts on the page. */
  kilnChoices: SettingsValuesView;
  /** Whether Model defaults or this PRD's own settings hold any field, so Restore would change something; true while Model defaults can't be read. */
  holdsSettings: boolean;
}

/** The families each agent's list offers: Claude Code's aliases, Codex's `gpt-<version>-<family>` names, each at its newest version. */
export function familyOptions(agentId: AgentId, models: ModelEntry[]): FamilyOption[] {
  if (agentId === "cursor") return models.flatMap(entry => entry.cursor ? [{ ...entry.cursor, family: cursorKey(entry.cursor), familyName: entry.displayName, modelName: entry.displayName, efforts: [] }] : []);
  const families = agentId === "claude_code" ? models.map(entry => entry.value) : [...new Set(models.flatMap(entry => { const parsed = codexFamilyOf(entry.value); return parsed ? [parsed.family] : []; }))];
  return families.flatMap(family => {
    const found = newestOfFamily({ agentId, family }, models);
    if (!found.entry) return [];
    const entry = found.entry;
    return [{ family, familyName: familyName({ agentId, family }), modelName: entry.displayName, efforts: entry.supportsEffort ? [...entry.supportedEffortLevels] : [], ...(entry.defaultEffort ? { defaultEffort: entry.defaultEffort } : {}) }];
  });
}

/**
 * The fallback setting as the page and the commands show it: each agent's threshold with whether
 * the file holds it, and the one threshold while every agent's is the same.
 *
 *   fallbackView({ use: "threshold", useSet: true, thresholds: { cursor: 80 } })
 *   // { use: "threshold", thresholds: { claude_code: { percent: 95, set: false }, codex: { percent: 95, set: false }, cursor: { percent: 80, set: true } }, enabled: true }
 */
export function fallbackView(fallback: ModelDefaults["fallback"]): SettingsValuesView["fallback"] {
  const every: Thresholds = everyThreshold(fallback.thresholds);
  const shared = sharedThreshold(every);
  const thresholds = Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, { percent: every[agentId], set: fallback.thresholds[agentId] !== undefined }])) as SettingsValuesView["fallback"]["thresholds"];
  return { use: fallback.use, thresholds, ...(shared === undefined ? {} : { threshold: shared }), enabled: fallback.use !== "never" };
}

/** Whether a settings file holds any field. */
function holdsAny(settings: ModelDefaults): boolean {
  return Object.keys(heldFields(settings)).length > 1;
}

/**
 * The settings in force as the page and `kiln model-defaults` show them, read from the files now.
 * `prd` names the PRD they are in force for; without `paths.settingsPath` they are Model defaults.
 *
 *   settingsView({ defaultsPath, settingsPath }, { prd: "Customer returns", lists, agents })
 *   // { ok: true, view: { source: "prd", prd: "Customer returns", mode: "recommended", rows: { standard: { first: { agent: "Claude Code", familyName: "Opus", modelName: "Opus 5.5", effort: "medium", set: false }, … } }, … } }
 */
export function settingsView(paths: SettingsPaths, context: { prd?: string; lists: Lists; agents: { agentId: AgentId; installed: boolean; readinessKnown?: boolean; readinessErrors?: string[] }[]; claudeCodeInstalled?: boolean }): { ok: true; view: ModelDefaultsView } | Refusal {
  return changeSettings(paths, undefined, () => settingsViewLocked(paths, context), false);
}

function settingsViewLocked(paths: SettingsPaths, context: { prd?: string; lists: Lists; agents: { agentId: AgentId; installed: boolean; readinessKnown?: boolean; readinessErrors?: string[] }[]; claudeCodeInstalled?: boolean }): { ok: true; view: ModelDefaultsView } | Refusal {
  const inForce = settingsInForce(paths);
  if (!inForce.read.ok) return unreadable(inForce.source, inForce.read);
  const { lists, agents } = context;
  const claudeCodeInstalled = context.claudeCodeInstalled ?? agents.some(agent => agent.agentId === "claude_code" && agent.installed);
  const cursorOnly = agents.some(agent => agent.agentId === "cursor" && agent.installed) && !agents.some(agent => agent.agentId !== "cursor" && agent.installed);
  const side = (choice: FamilyChoice, set: boolean): DefaultsSideView => {
    const list = lists[choice.agentId];
    const found = list?.models ? newestOfFamily(choice, list.models) : undefined;
    return { ...(choice.agentId === "cursor" ? choice : {}), agentId: choice.agentId, agent: AGENT_NAMES[choice.agentId], family: editorKey(choice), familyName: familyName(choice), ...(choice.effort ? { effort: choice.effort } : {}), ...(found?.entry ? { modelName: found.entry.displayName } : {}), ...(found?.problem ? { problem: found.problem } : !list?.models ? { problem: listRefusal(choice.agentId, list)! } : {}), set };
  };
  const values = (settings: ModelDefaults): SettingsValuesView => {
    const rows = Object.fromEntries(DEFAULTS_ROWS.map(row => { const one = settings.rows[row]; const fallbacks = one.fallbacks.map(item => side(item, one.fallbackSet)); return [row, { first: side(one.first, one.firstSet), fallback: fallbacks[0], fallbacks }]; })) as SettingsValuesView["rows"];
    return { mode: modelModeOf(settings, cursorOnly), oneModel: side(oneModelOf(settings, claudeCodeInstalled, cursorOnly), settings.oneModel !== undefined), rows, fallback: fallbackView(settings.fallback) };
  };
  const defaults = inForce.source === "prd" ? readModelDefaults(paths.defaultsPath) : inForce.read;
  const skills = Object.entries(defaults.ok ? defaults.defaults.skills : {}).map(([skill, choice]) => ({ skill, agentId: choice.agentId, agent: AGENT_NAMES[choice.agentId], name: "family" in choice ? familyName(choice) : choice.model, ...(choice.effort ? { effort: choice.effort } : {}), ...("family" in choice ? { family: choice.family } : { model: choice.model }) }));
  return { ok: true, view: { skills,
    revision: settingsRevision(paths), source: inForce.source, ...(context.prd === undefined ? {} : { prd: context.prd }), ...values(inForce.read.defaults),
    agents: agents.map(agent => ({ agentId: agent.agentId, agent: AGENT_NAMES[agent.agentId], installed: agent.installed, readinessKnown: agent.readinessKnown ?? true, families: lists[agent.agentId]?.models ? familyOptions(agent.agentId, lists[agent.agentId]!.models!) : [], ...(lists[agent.agentId]?.error ? { modelListError: lists[agent.agentId]!.error! } : {}), ...(agent.readinessErrors?.length ? { readinessErrors: agent.readinessErrors } : {}) })),
    kilnChoices: values(shippedDefaults()),
    holdsSettings: holdsAny(inForce.read.defaults) || !defaults.ok || holdsAny(defaults.defaults),
  } };
}
