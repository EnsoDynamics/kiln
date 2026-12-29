// Changing a model choice (Kiln Phase Model Tiers AC-PICK-03, AC-OTHER-01, AC-DEFAULT-02,
// AC-DEFAULT-05, AC-FALLBACK-01; technical design "Model defaults file", "HTTP" and "Command
// line"): one module behind the page, `POST /api/model-defaults`, `kiln model-defaults`, the row
// Change and `kiln model`, so every surface applies the same omitted-effort rule and refusals.
// A save is one change for every PRD or for one (Kiln Accounts and Usage, "Model Defaults",
// Saving; AC-VIEW-02, AC-VIEW-07): every write re-reads the file, applies the change and replaces
// it atomically, and no save writes two settings files.

import { cursorKey, editorKey, type CursorChoice } from "./cursor-choice.js";
import { commitDefaultsAndFollow, olderSettingsWriter, SettingsRecoveryPending, withSettingsLock } from "./settings-transaction.js";
import { rmSync } from "node:fs";
import { autoModeError, type ModelEntry } from "../account/model-list.js";
import { AGENT_NAMES, type AgentId } from "../state/records.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { agentThreshold, namesAntigravity, DEFAULTS_ROWS, MODEL_DEFAULTS_SCHEMA, MODEL_SETTINGS_SCHEMA, readModelDefaults, SHIPPED_DEFAULTS, modelModeOf, oneModelOf, ROW_NAMES, settingsOf, settingsRevision, settingsInForce, shippedDefaults, type DefaultsRow, type FallbackUse, type FamilyChoice, type ModelChoice, type ModelDefaults, type ModelDefaultsRead, type ModelMode, type SettingsPaths } from "./model-defaults.js";
import { cursorOnlyInstallation, codexFamilyOf, familyName, installedIn, newestOfFamily, startChoice, type ModelList } from "./resolver.js";
import { differentModels, fixedReason, fixedRefusal, keyDiffers, namedKeys, namedProviders, type FixedRows } from "./model-differences.js";
import { MODELS_KEYS, type ModelsKey } from "./model-rows.js";
import { carried, sameChoice, sameFallbacks, type SaveTarget, type SettingsChange } from "./settings-change.js";
import { antigravityStart, isOrchestrator, ORCHESTRATOR_REFUSED } from "../agents/antigravity-models.js";
import { agentsInPlay, everyThreshold, sharedThreshold, THRESHOLD_AGENTS, validThreshold, type HeldThresholds, type Thresholds } from "./thresholds.js";

/**
 * A refusal: 400 malformed, 409 the settings in force can't be read (`source` says which file,
 * and `canRestore` whether its one write is allowed: Restore over Model defaults, Use my defaults
 * here over a PRD's own settings), 422 a choice or value Kiln won't save, 500 a settings save an
 * earlier Kiln left half written that couldn't be finished.
 */
export interface Refusal { ok: false; status: 400 | 409 | 422 | 500; /** On a 409: a row that can't change now, a page drawn before the last change, or nothing that differs (Kiln Follow Your Run UI, "HTTP"). */ code?: "setting_fixed" | "stale_revision" | "nothing_to_save"; reason: string; path?: string; canRestore?: boolean; source?: "defaults" | "prd"; transactionId?: string; committed?: true; revision?: string }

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

function listRefusal(agentId: AgentId, list: ModelList | undefined): string | undefined {
  if (agentId === "cursor" && (!list || list.installed === false)) return "Install Grok Build on PATH, sign in with agent login, then press Refresh in the Accounts card.";
  if (agentId === "cursor" && list?.models?.length === 0) return "Grok Build offers no verified named models on this account. Check team access and press Refresh in the Accounts card.";
  if (agentId === "antigravity" && (!list || list.installed === false)) return "Install Antigravity on PATH, sign in with agy login, then press Refresh in the Accounts card.";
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
  // A choice for one activity names an Antigravity family too: the base model is resolved at launch (Kiln Antigravity CLI, "Running the pick").
  // It is checked as a family before its list is, so Gemini Pro Orchestrator gets its own reason while the list can't be read (AC-CHOOSE-03).
  if (choice.agentId === "antigravity") {
    const checked = checkFamilyChoice({ agentId: "antigravity", family: choice.model, ...(choice.effort ? { effort: choice.effort } : {}) }, lists);
    return checked.ok ? { ok: true, choice: { agentId: "antigravity", model: (checked.choice as { family: string }).family, ...(checked.choice.effort ? { effort: checked.choice.effort } : {}) } } : checked;
  }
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
  // Gemini Pro Orchestrator is refused with its reason, whatever the list reads (AC-CHOOSE-03).
  if (choice.agentId === "antigravity" && isOrchestrator(choice.family)) return { ok: false, status: 422, reason: ORCHESTRATOR_REFUSED };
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
  if (!found.entry?.cursor || choice.launchSpec !== undefined && found.entry.cursor.launchSpec !== choice.launchSpec) return { ok: false, status: 422, reason: found.problem ?? "Refresh the Grok Build catalog and choose this preset again." };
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
  // A Cursor configuration is kept whole: its model ID can look like another agent's family (AC-CHOICE-03).
  if (choice.agentId === "cursor") return choice;
  const effort = choice.effort ? { effort: choice.effort } : {};
  // An Antigravity choice already names its family (Kiln Antigravity CLI, "Data Models").
  if (choice.agentId === "antigravity") return { agentId: "antigravity", family: choice.model, ...effort };
  if (choice.agentId === "codex") { const parsed = codexFamilyOf(choice.model); return parsed ? { agentId: "codex", family: parsed.family, ...effort } : choice; }
  const family = /^claude-([a-z]+)-\d/.exec(choice.model)?.[1] ?? (/^[a-z]+$/.test(choice.model) ? choice.model : undefined);
  return family ? { agentId: "claude_code", family, ...effort } : choice;
}

/** A settings file as written, holding only what the person set; a PRD's own also says what was changed there. */
type RawFile = { schemaVersion: number; changedHere?: ModelsKey[]; skills?: ModelDefaults["skills"]; mode?: ModelMode; oneModel?: FamilyChoice; rows?: Partial<Record<DefaultsRow, { first?: FamilyChoice; fallbacks?: FamilyChoice[] }>>; fallback?: { use?: FallbackUse; thresholds?: HeldThresholds } };

type Lists = Partial<Record<AgentId, ModelList>>;

/**
 * One settings file with a change in place (Kiln Model Modes, "Saving"): Restore first, which
 * clears every field the file holds, then the rest. Each side and the one model pass the checks a
 * choice passes anywhere, and a row's two sides can't end on one agent. Nothing is written here.
 *
 *   withChange(shippedDefaults(), { fallback: { use: "everything" } }, lists)  // { ok: true, raw: { schemaVersion: 6, fallback: { use: "everything" } } }
 */
function withChange(held: ModelDefaults, change: SettingsChange, lists: Lists): { ok: true; raw: RawFile } | Refusal {
  const settings = change.restore ? shippedDefaults() : held;
  const raw = heldFields(settings);
  if (change.mode !== undefined) raw.mode = change.mode;
  if (change.mode === "one_model" && !change.oneModel && !settings.oneModel && cursorOnlyInstallation(lists)) return { ok: false, status: 422, reason: "Choose a named Grok Build model to finish setup." };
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
        return { ok: false, status: 409, code: "stale_revision", reason: "Model settings changed. Refresh and reapply your edits." } as Refusal;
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

/** What a save for one PRD left it following: the defaults again, when it had its own settings before the save, or still, when it had none. */
export type Followed = "again" | "still";

/**
 * Saves one change for every PRD on this computer or for one PRD only (Kiln Accounts and Usage
 * AC-VIEW-02, AC-VIEW-04, AC-VIEW-07; "Model Defaults", Saving). A save for one PRD is for the PRD
 * `paths.settingsPath` belongs to; a save with no such path is for Model defaults alone.
 *
 *   `every_prd`                              → Model defaults, and nothing else
 *   `this_prd`, the PRD follows the defaults → new own settings: what Model defaults holds as read then, with the change
 *   `this_prd`, the PRD has its own settings → its own settings
 *
 * A save for every PRD is checked against Model defaults alone, so a PRD's own settings that can't
 * be read don't refuse it, and Restore is the one write allowed over Model defaults that don't
 * parse. A save for one PRD keeps the list of what was changed there. Once nothing on its Models
 * tab counts as different (`differentModels`), its own settings are removed, so the PRD follows the
 * defaults again, and `follows` says so. `fixed` are the PRD's rows that can't change now, which a
 * save for it can't name (Kiln Follow Your Run UI AC-MODELS-04, AC-DEFAULTS-03).
 * `includeShown` is a command's save, which carries what the page shows under a choice it changes.
 *
 *   saveSettings({ defaultsPath }, "every_prd", { fallback: { use: "everything" } }, lists)  // { ok: true }
 *   saveSettings(paths, "this_prd", { fallback: { use: "never" } }, lists)                   // { ok: true, follows: "again" } when that matches the defaults
 */
export function saveSettings(paths: SettingsPaths, target: SaveTarget, change: SettingsChange, lists: Lists, revision?: string, includeShown = false, fixed: FixedRows = {}): { ok: true; notice?: string; follows?: Followed } | Refusal {
  return changeSettings(paths, revision, () => target === "every_prd" ? saveDefaultsLocked(paths.defaultsPath, change, lists, includeShown) : savePrdLocked(paths, change, lists, includeShown, fixed));
}

/**
 * A one model picked where it is what the tab shows, with the way of picking it when no file holds
 * that yet: a computer with neither Claude Code nor Codex starts on One for everything until a choice
 * is saved, so the pick alone would turn the tab back to By kind of work (Kiln Follow Your Run UI AC-DEFAULTS-01).
 */
function withModeShown(change: SettingsChange, before: ModelDefaults, lists: Lists): SettingsChange {
  return change.oneModel && change.mode === undefined && before.mode !== "one_model" && modelModeOf(before, startChoice(lists)) === "one_model" ? { ...change, mode: "one_model" } : change;
}

/** What the page shows under a choice a change makes, for a command's save (`carried`). */
function shownUnder(settings: ModelDefaults, lists: Lists): Parameters<typeof carried>[1] {
  const set = Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, settings.fallback.thresholds[agentId] !== undefined]));
  return { oneModel: oneModelOf(settings, installedIn(lists, "claude_code"), startChoice(lists)), fallback: { use: settings.fallback.use, thresholds: everyThreshold(settings.fallback.thresholds), set } };
}

function saveDefaultsLocked(defaultsPath: string, change: SettingsChange, lists: Lists, includeShown: boolean): { ok: true; notice?: string } | Refusal {
  const defaults = readModelDefaults(defaultsPath);
  // Model defaults that can't be read: only Restore, over a file that doesn't parse, is allowed.
  if (!defaults.ok && !(change.restore && defaults.canRestore)) return unreadable("defaults", defaults);
  if (includeShown && defaults.ok) change = withModeShown(carried(change, shownUnder(defaults.defaults, lists)), defaults.defaults, lists);
  const next = withChange(defaults.ok ? defaults.defaults : shippedDefaults(), change, lists);
  if (!next.ok) return next;
  if (defaults.ok && Object.keys(defaults.defaults.skills).length) next.raw.skills = defaults.defaults.skills;
  writeJsonAtomically(defaultsPath, next.raw);
  return { ok: true, ...(defaults.ok ? {} : { notice: RESTORED_NOTICE }) };
}

function savePrdLocked(paths: SettingsPaths, change: SettingsChange, lists: Lists, includeShown: boolean, fixed: FixedRows): { ok: true; follows?: Followed } | Refusal {
  if (paths.settingsPath === undefined) throw new Error("A save for one PRD needs that PRD's state directory.");
  const over = fixedRefusal(change, fixed);
  if (over) return { ok: false, status: 409, code: "setting_fixed", reason: over };
  const inForce = settingsInForce(paths);
  const own = inForce.source === "prd";
  if (!inForce.read.ok) return unreadable(inForce.source, inForce.read);
  if (includeShown) change = withModeShown(carried(change, shownUnder(inForce.read.defaults, lists)), inForce.read.defaults, lists);
  const before = inForce.read.defaults;
  const next = withChange(before, change, lists);
  if (!next.ok) return next;
  if (change.restore) {
    // Kiln's defaults reach only the rows that can still change.
    const held = heldFields(before).rows ?? {};
    for (const row of DEFAULTS_ROWS) if (fixed[row]) next.raw.rows = { ...next.raw.rows, [row]: held[row] ?? {} };
  }
  const raw = { ...next.raw, schemaVersion: MODEL_SETTINGS_SCHEMA };
  const written = settingsOf(raw, paths.settingsPath, "prd");
  if (!written.ok) return unreadable("prd", written);
  const defaults = own ? readModelDefaults(paths.defaultsPath) : inForce.read;
  // Model defaults that can't be read equal nothing.
  const differs = (key: ModelsKey, of: ModelDefaults) => !defaults.ok || keyDiffers(key, of, defaults.defaults, lists, fixed);
  const list = new Set(!own ? [] : before.changedHere ?? MODELS_KEYS.filter(key => differs(key, before)));
  for (const key of change.restore ? MODELS_KEYS.filter(one => fixedReason(one, fixed) === undefined) : namedKeys(change)) if (differs(key, written.defaults)) list.add(key); else list.delete(key);
  const changedHere = MODELS_KEYS.filter(key => list.has(key));
  if (defaults.ok && !differentModels({ ...written.defaults, changedHere }, defaults.defaults, lists, fixed).length) {
    rmSync(paths.settingsPath, { force: true });
    return { ok: true, follows: own ? "again" : "still" };
  }
  writeJsonAtomically(paths.settingsPath, { ...raw, changedHere });
  return { ok: true };
}

/**
 * Has a PRD follow the defaults again once nothing on its Models tab counts as different, as when
 * a row that was never changed there becomes over (Kiln Follow Your Run UI AC-DEFAULTS-03).
 *
 *   followAgain(paths, lists, { preflight: { reason: "Done" } })  // true when its own settings were removed
 */
export function followAgain(paths: Required<SettingsPaths>, lists: Lists, fixed: FixedRows): boolean {
  if (settingsInForce(paths).source !== "prd") return false;
  const answer = changeSettings(paths, undefined, () => {
    const own = settingsInForce(paths);
    const defaults = readModelDefaults(paths.defaultsPath);
    if (own.source !== "prd" || !own.read.ok || !defaults.ok || differentModels(own.read.defaults, defaults.defaults, lists, fixed).length) return false;
    rmSync(paths.settingsPath!, { force: true });
    return true;
  });
  return answer === true;
}

/**
 * Save as my defaults (Kiln Follow Your Run UI AC-DEFAULTS-02): everything on the PRD's Models tab
 * that counts as different becomes the person's saved choice, and the PRD follows them. Rows that
 * are over and weren't changed here leave the saved ones as they are. Both files change in one
 * transaction.
 *
 *   saveAsDefaults(paths, lists, fixed, revision)  // { ok: true, follows: "again" }
 */
export function saveAsDefaults(paths: SettingsPaths, lists: Lists, fixed: FixedRows, revision?: string): { ok: true; follows: Followed } | Refusal {
  return changeSettings(paths, revision, (): { ok: true; follows: Followed } | Refusal => {
    if (paths.settingsPath === undefined) throw new Error("Saving a PRD's models as the defaults needs its state directory.");
    const inForce = settingsInForce(paths);
    if (!inForce.read.ok) return unreadable(inForce.source, inForce.read);
    const defaults = readModelDefaults(paths.defaultsPath);
    if (!defaults.ok) return unreadable("defaults", defaults);
    const own = inForce.read.defaults; const saved = defaults.defaults;
    const different = inForce.source === "prd" ? differentModels(own, saved, lists, fixed) : [];
    if (!different.length) return { ok: false, status: 409, code: "nothing_to_save", reason: "Nothing here differs from your defaults." };
    const raw = heldFields(saved);
    const start = startChoice(lists);
    const oneModel = oneModelOf(own, installedIn(lists, "claude_code"), start);
    // The one model goes with the way of picking it, which a file that holds neither would otherwise lose.
    if (different.includes("mode") || different.includes("one_model")) raw.mode = modelModeOf(own, start);
    if (different.includes("one_model") || raw.mode === "one_model" && different.includes("mode")) raw.oneModel = oneModel;
    for (const row of DEFAULTS_ROWS) if (different.includes(row)) {
      const mine = own.rows[row]; const theirs = saved.rows[row];
      // Only the side that differs is written, so the other goes on following what Kiln ships.
      raw.rows = { ...raw.rows, [row]: { ...raw.rows?.[row], ...(sameChoice(mine.first, theirs.first) ? {} : { first: mine.first }), ...(sameFallbacks(mine.fallbacks, theirs.fallbacks) ? {} : { fallbacks: mine.fallbacks }) } };
    }
    if (different.includes("fallback")) raw.fallback = { ...raw.fallback, use: own.fallback.use };
    if (different.includes("thresholds")) {
      const marks = Object.fromEntries(namedProviders(own, fixed).filter(agentId => agentThreshold(own.fallback, agentId) !== agentThreshold(saved.fallback, agentId)).map(agentId => [agentId, agentThreshold(own.fallback, agentId)]));
      raw.fallback = { ...raw.fallback, thresholds: { ...raw.fallback?.thresholds, ...marks } };
    }
    if (Object.keys(saved.skills).length) raw.skills = saved.skills;
    commitDefaultsAndFollow(paths.defaultsPath, raw, paths.settingsPath);
    return { ok: true, follows: "again" };
  });
}

/**
 * Go back to my defaults (AC-SAVE-05; Kiln Follow Your Run UI AC-DEFAULTS-02): removes the PRD's own settings, so it follows Model defaults
 * again, whether or not Model defaults can be read. It is the one write allowed over own settings
 * that don't parse, and is refused over a file a newer Kiln wrote. A PRD with none is left as it is.
 *
 *   useDefaults({ defaultsPath, settingsPath })  // { ok: true, follows: "again" }
 */
export function useDefaults(paths: SettingsPaths, revision?: string): { ok: true; follows?: Followed } | Refusal {
  return changeSettings(paths, revision, () => useDefaultsLocked(paths));
}

function useDefaultsLocked(paths: SettingsPaths): { ok: true; follows?: Followed } | Refusal {
  if (paths.settingsPath === undefined) throw new Error("Going back to the defaults needs the PRD's state directory.");
  const inForce = settingsInForce(paths);
  if (inForce.source !== "prd") return { ok: true };
  if (!inForce.read.ok && !inForce.read.canRestore) return unreadable("prd", inForce.read);
  rmSync(paths.settingsPath, { force: true });
  return { ok: true, follows: "again" };
}

/**
 * The fields a settings file holds, as schema 5 writes them, from how it read: only what the
 * person set, with a schema 1 file's switch, its carried Preflight and Pull request rows, and an
 * older file's Preflight and pull request row as the two rows that replace it, included.
 *
 * An older file's one threshold is written as every agent's (Kiln Accounts and Usage AC-THRESH-03).
 *
 *   heldFields(shippedDefaults())  // { schemaVersion: 6 }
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

/** A family an agent offers, for the page's editor: its newest model, that model's ID (which the counted-limits rule compares with a limit), and the efforts it takes. */
export interface FamilyOption { /** Where an Antigravity picker lists it: under its pair of limits, Limits unknown, or no heading. */ group?: import("../agents/antigravity-models.js").AntigravityPlace; model?: string; parameters?: CursorChoice["parameters"]; launchSpec?: string; family: string; familyName: string; modelName: string; efforts: string[]; defaultEffort?: string }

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

/** Which settings Model defaults shows and saves (Kiln Accounts and Usage AC-VIEW-01): the same values a save's target takes. */
export type SettingsViewName = SaveTarget;

/**
 * `GET /api/model-defaults` and `kiln model-defaults` (Kiln Accounts and Usage, "HTTP"): the
 * settings one view shows. `this_prd` shows the settings in force for the PRD, its own when
 * `source` is `prd`; `every_prd` shows Model defaults whatever the PRD has, as a command given no PRD
 * reads them. Each choice's `set` says whether the file shown holds it.
 */
export interface ModelDefaultsView extends SettingsValuesView {
  revision?: string;
  /** The view shown: the one asked for, else the one whose file is in force. */
  view: SettingsViewName;
  /** The file the values come from. */
  source: "defaults" | "prd";
  /** Whether the PRD follows Model defaults, having no settings of its own; false with no PRD. */
  follows: boolean;
  /** The PRD the settings are in force for; absent for Model defaults read with no PRD. */
  prd?: string;
  /** Choices remembered for every PRD against a requirements stage's skill (Kiln Requirements Stages AC-MODEL-03). */
  skills: { skill: string; agent: string; agentId: AgentId; name: string; effort?: string; family?: string; model?: string; parameters?: CursorChoice["parameters"]; launchSpec?: string; modelName?: string }[];
  /** `readinessKnown` is false while Kiln hasn't read that agent's readiness; then no readiness is claimed. */
  agents: { agentId: AgentId; agent: string; installed: boolean; readinessKnown: boolean; families: FamilyOption[]; modelListError?: string; readinessErrors?: string[] }[];
  /** The settings as an empty file reads now, which Restore Kiln's defaults puts on the page. */
  kilnChoices: SettingsValuesView;
  /** Whether the file shown, or Model defaults behind a PRD's own settings, holds any field, so Restore would change something; true while Model defaults can't be read. */
  holdsSettings: boolean;
}

/** The families each agent's list offers: Claude Code's aliases, Codex's `gpt-<version>-<family>` names, each at its newest version. */
export function familyOptions(agentId: AgentId, models: ModelEntry[]): FamilyOption[] {
  // Antigravity's list holds each family once, with where the picker lists it (Kiln Antigravity CLI AC-CHOOSE-02).
  if (agentId === "antigravity") return models.map(entry => ({ model: entry.resolvedModel, family: entry.value, familyName: entry.antigravity?.familyName ?? entry.displayName, modelName: entry.displayName, efforts: [...entry.supportedEffortLevels], ...(entry.antigravity ? { group: entry.antigravity.group } : {}) }));
  if (agentId === "cursor") return models.flatMap(entry => entry.cursor ? [{ ...entry.cursor, family: cursorKey(entry.cursor), familyName: entry.displayName, modelName: entry.displayName, efforts: [] }] : []);
  const families = agentId === "claude_code" ? models.map(entry => entry.value) : [...new Set(models.flatMap(entry => { const parsed = codexFamilyOf(entry.value); return parsed ? [parsed.family] : []; }))];
  return families.flatMap(family => {
    const found = newestOfFamily({ agentId, family }, models);
    if (!found.entry) return [];
    const entry = found.entry;
    return [{ model: entry.value, family, familyName: familyName({ agentId, family }), modelName: entry.displayName, efforts: entry.supportsEffort ? [...entry.supportedEffortLevels] : [], ...(entry.defaultEffort ? { defaultEffort: entry.defaultEffort } : {}) }];
  });
}

/**
 * The fallback setting as the page and the commands show it: each agent's threshold with whether
 * the file holds it, and the one threshold while every agent's is the same.
 *
 *   fallbackView({ use: "threshold", useSet: true, thresholds: { cursor: 80 } })
 *   // { use: "threshold", thresholds: { claude_code: { percent: 95, set: false }, codex: { percent: 95, set: false }, cursor: { percent: 80, set: true } }, enabled: true }
 */
export function fallbackView(fallback: ModelDefaults["fallback"], antigravityInPlay = fallback.thresholds.antigravity !== undefined): SettingsValuesView["fallback"] {
  const every: Thresholds = everyThreshold(fallback.thresholds);
  const shared = sharedThreshold(every, agentsInPlay(antigravityInPlay));
  const thresholds = Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, { percent: every[agentId], set: fallback.thresholds[agentId] !== undefined }])) as SettingsValuesView["fallback"]["thresholds"];
  return { use: fallback.use, thresholds, ...(shared === undefined ? {} : { threshold: shared }), enabled: fallback.use !== "never" };
}

/** Whether a settings file holds any field. */
function holdsAny(settings: ModelDefaults): boolean {
  return Object.keys(heldFields(settings)).length > 1;
}

/** A choice as the page shows it. */
export function choiceSide(choice: FamilyChoice, set: boolean, lists: Lists): DefaultsSideView {
  const list = lists[choice.agentId];
  const found = list?.models ? newestOfFamily(choice, list.models) : undefined;
  return { ...(choice.agentId === "cursor" ? choice : {}), agentId: choice.agentId, agent: AGENT_NAMES[choice.agentId], family: editorKey(choice), familyName: familyName(choice), ...(choice.effort ? { effort: choice.effort } : {}), ...(found?.entry ? { modelName: found.entry.displayName } : {}), ...(found?.problem ? { problem: found.problem } : !list?.models ? { problem: listRefusal(choice.agentId, list)! } : {}), set };
}

/** A settings file's values as a page shows them; `start` is what a computer with neither Claude Code nor Codex starts with. */
export function settingsValuesView(settings: ModelDefaults, lists: Lists, claudeCodeInstalled: boolean, start: FamilyChoice | undefined): SettingsValuesView {
  const rows = Object.fromEntries(DEFAULTS_ROWS.map(row => { const one = settings.rows[row]; const fallbacks = one.fallbacks.map(item => choiceSide(item, one.fallbackSet, lists)); return [row, { first: choiceSide(one.first, one.firstSet, lists), fallback: fallbacks[0], fallbacks }]; })) as SettingsValuesView["rows"];
  return { mode: modelModeOf(settings, start), oneModel: choiceSide(oneModelOf(settings, claudeCodeInstalled, start), settings.oneModel !== undefined, lists), rows, fallback: fallbackView(settings.fallback, namesAntigravity(settings)) };
}

/** One agent and the families an editor offers of it. */
export function agentFamilies(agent: SettingsViewContext["agents"][number], lists: Lists): ModelDefaultsView["agents"][number] {
  const list = lists[agent.agentId];
  return { agentId: agent.agentId, agent: AGENT_NAMES[agent.agentId], installed: agent.installed, readinessKnown: agent.readinessKnown ?? true, families: list?.models ? familyOptions(agent.agentId, list.models) : [], ...(list?.error ? { modelListError: list.error } : {}), ...(agent.readinessErrors?.length ? { readinessErrors: agent.readinessErrors } : {}) };
}

/** What a provider picked for a kind of work starts on: the family, its newest model's ID as a plan row saves it, and the effort. */
export interface RowStart { family: string; model: string; effort?: string }
export type RowStarts = Record<DefaultsRow, Partial<Record<AgentId, RowStart>>>;

/**
 * The model and effort each provider starts on for each kind of work (Kiln Follow Your Run UI
 * AC-MODELS-03): for Claude Code and Codex what Kiln ships for that row, for Antigravity CLI its
 * one start, and none for Cursor CLI, whose model is searched for. One an account doesn't offer
 * has none, and the editor starts on what the provider offers.
 *
 *   rowStarts(lists).mechanical  // { claude_code: { family: "sonnet", model: "claude-sonnet-5-6", effort: "high" }, codex: { … } }
 */
export function rowStarts(lists: Lists): RowStarts {
  const startOf = (choice: FamilyChoice): Partial<Record<AgentId, RowStart>> => {
    const models = lists[choice.agentId]?.models;
    const entry = choice.agentId === "cursor" || !models ? undefined : newestOfFamily(choice, models).entry;
    return entry && choice.agentId !== "cursor" ? { [choice.agentId]: { family: choice.family, model: entry.value, ...(choice.effort && entry.supportedEffortLevels.includes(choice.effort) ? { effort: choice.effort } : {}) } } : {};
  };
  const antigravity = antigravityStart(lists.antigravity?.models ?? []);
  const shared = antigravity ? startOf({ agentId: "antigravity", ...antigravity }) : {};
  return Object.fromEntries(DEFAULTS_ROWS.map(row => [row, { ...startOf(SHIPPED_DEFAULTS[row].first), ...startOf(SHIPPED_DEFAULTS[row].fallback), ...shared }])) as RowStarts;
}

/** What a settings view is read with: the PRD it is for, the view asked for, and the agents and model lists its choices resolve against. */
export interface SettingsViewContext { prd?: string; view?: SettingsViewName; lists: Lists; agents: { agentId: AgentId; installed: boolean; readinessKnown?: boolean; readinessErrors?: string[] }[]; claudeCodeInstalled?: boolean }

/**
 * The settings one view shows, as the page and `kiln model-defaults` show them, read from the
 * files now. With no `view` it is the settings in force: a PRD's own, else Model defaults. Every
 * PRD reads Model defaults alone, so a PRD's own settings that can't be read don't refuse it; the
 * 409 names the file the view reads (`source`). `prd` names the PRD the view is for; without
 * `paths.settingsPath` the settings are Model defaults.
 *
 *   settingsView({ defaultsPath, settingsPath }, { prd: "Customer returns", lists, agents })
 *   // { ok: true, view: { view: "this_prd", source: "prd", follows: false, prd: "Customer returns", mode: "recommended", rows: { standard: { first: { agent: "Claude Code", familyName: "Opus", modelName: "Opus 5.5", effort: "medium", set: false }, … } }, … } }
 *   settingsView({ defaultsPath, settingsPath }, { view: "every_prd", lists, agents })
 *   // { ok: true, view: { view: "every_prd", source: "defaults", follows: false, … } }, Model defaults' own values
 */
export function settingsView(paths: SettingsPaths, context: SettingsViewContext): { ok: true; view: ModelDefaultsView } | Refusal {
  return changeSettings(paths, undefined, () => settingsViewLocked(paths, context), false);
}

/** The catalog's display name for a remembered Cursor configuration, while the catalog offers it. */
function cursorModelName(choice: CursorChoice, lists: Lists): { modelName?: string } {
  const models = lists.cursor?.models;
  const entry = models ? newestOfFamily(choice, models).entry : undefined;
  return entry ? { modelName: entry.displayName } : {};
}

function settingsViewLocked(paths: SettingsPaths, context: SettingsViewContext): { ok: true; view: ModelDefaultsView } | Refusal {
  const forPrd = settingsInForce(paths);
  const follows = paths.settingsPath !== undefined && forPrd.source === "defaults";
  const inForce = context.view === "every_prd" && forPrd.source === "prd" ? { source: "defaults" as const, read: readModelDefaults(paths.defaultsPath) } : forPrd;
  if (!inForce.read.ok) return unreadable(inForce.source, inForce.read);
  const { lists, agents } = context;
  const claudeCodeInstalled = context.claudeCodeInstalled ?? agents.some(agent => agent.agentId === "claude_code" && agent.installed);
  // What this computer starts with while no model choice is saved, by the agents the caller found installed (Kiln Antigravity CLI AC-CHOOSE-06).
  const start = startChoice(Object.fromEntries(agents.map(agent => [agent.agentId, agent.installed ? lists[agent.agentId] ?? {} : { installed: false }])));
  const values = (settings: ModelDefaults) => settingsValuesView(settings, lists, claudeCodeInstalled, start);
  const defaults = inForce.source === "prd" ? readModelDefaults(paths.defaultsPath) : inForce.read;
  // A remembered Cursor choice is returned whole and named by its configuration, so two configurations of one model read apart (AC-MODEL-01, AC-CHOICE-03).
  const skills = Object.entries(defaults.ok ? defaults.defaults.skills : {}).map(([skill, choice]) => choice.agentId === "cursor"
    ? { skill, agentId: choice.agentId, agent: AGENT_NAMES.cursor, name: cursorKey(choice), model: choice.model, parameters: choice.parameters, ...(choice.launchSpec ? { launchSpec: choice.launchSpec } : {}), ...cursorModelName(choice, lists) }
    : { skill, agentId: choice.agentId, agent: AGENT_NAMES[choice.agentId], name: "family" in choice ? familyName(choice) : choice.model, ...(choice.effort ? { effort: choice.effort } : {}), ...("family" in choice ? { family: choice.family } : { model: choice.model }) });
  return { ok: true, view: { skills,
    revision: settingsRevision(paths), view: context.view ?? (inForce.source === "prd" ? "this_prd" : "every_prd"), source: inForce.source, follows, ...(context.prd === undefined ? {} : { prd: context.prd }), ...values(inForce.read.defaults),
    agents: agents.map(agent => agentFamilies(agent, lists)),
    kilnChoices: values(shippedDefaults()),
    holdsSettings: holdsAny(inForce.read.defaults) || !defaults.ok || holdsAny(defaults.defaults),
  } };
}
