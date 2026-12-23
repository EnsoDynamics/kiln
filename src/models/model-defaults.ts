// Model settings (Kiln Phase Model Tiers, technical design "Model defaults file"; Kiln Model
// Modes, "Settings in Force" and "Settings files"): how models are picked, the one model, the
// choice for each tier, for audits, for the preflight and for the pull request, and when the fallback
// is used. Model defaults are one owner-only file at the state root, for every PRD on the
// computer; a PRD's own settings are a second file of the same schema in its state directory.
// A file holds only what the person set; every missing field is Kiln's shipped choice
// (AC-DEFAULT-01, AC-ROW-01). Every resolution reads the files as they are.

import { readFileSync, statSync } from "node:fs";
import { SettingsRecoveryPending, withSettingsRead } from "./settings-transaction.js";
import { join } from "node:path";
import { cursorChoice, type CursorChoice } from "./cursor-choice.js";
import { stateRoot } from "../state/state-files.js";
import type { AgentId } from "../state/records.js";
import { isOrchestrator } from "../agents/antigravity-models.js";
import { DEFAULTS_ROWS, MODELS_KEYS, type DefaultsRow, type ModelsKey } from "./model-rows.js";
import { DEFAULT_THRESHOLD, everyThreshold, LEGACY_THRESHOLD_AGENTS, THRESHOLD_AGENTS, validThreshold, type HeldThresholds, type Thresholds } from "./thresholds.js";

export const MODEL_DEFAULTS_FILE = "model-defaults.json";
/** A PRD's own settings, in that PRD's state directory (Kiln Model Modes, "Storage"). */
export const MODEL_SETTINGS_FILE = "model-settings.json";
/** Schema 5 holds a threshold for each agent (Kiln Accounts and Usage, "Settings files"). */
export const MODEL_DEFAULTS_SCHEMA = 6;
/** A PRD's own settings also hold what the person changed there (Kiln Follow Your Run UI, "Data Models"). */
export const MODEL_SETTINGS_SCHEMA = 7;

export { DEFAULTS_ROWS, ROW_NAMES, type DefaultsRow } from "./model-rows.js";

/** Why `--preflight-pr`, and its journal input, are refused (Kiln Preflight and Pull Request Models AC-SPLIT-02): either of the two that replace it would change only half of what it meant. */
export const REMOVED_PREFLIGHT_PR = "--preflight-pr was replaced by --preflight, for the preflight, and --pull-request, for the pull request session and the merge and push sessions after delivery. Change each you mean.";
/** Why `--row preflight-pr` is refused (AC-SPLIT-02). */
export const REMOVED_PREFLIGHT_PR_ROW = "The preflight-pr row was replaced by preflight, for the preflight, and pull-request, for the pull request session and the merge and push sessions after delivery. Set each you mean.";

/** The two ways of picking models (AC-MODE-01). */
export type ModelMode = "recommended" | "one_model";
/** When the fallback is used (AC-WHEN-01). */
export type FallbackUse = "never" | "threshold" | "everything";

/** A Model defaults side: a model family, resolved to the newest version its agent offers at launch. */
export type FamilyChoice = { agentId: "claude_code" | "codex" | "antigravity"; family: string; effort?: string } | CursorChoice;
/** A choice for one activity: the agent's model-list value. */
export type ModelChoice = { agentId: "claude_code" | "codex" | "antigravity"; model: string; effort?: string } | CursorChoice;

/** AC-DEFAULT-01's table (DEF-001, DEF-002) with the Preflight and Pull request rows (Kiln Preflight and Pull Request Models AC-SPLIT-01). */
export const SHIPPED_DEFAULTS: Record<DefaultsRow, { first: FamilyChoice; fallback: FamilyChoice }> = {
  demanding: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "astra", effort: "high" } },
  standard: { first: { agentId: "claude_code", family: "opus", effort: "medium" }, fallback: { agentId: "codex", family: "sol", effort: "high" } },
  mechanical: { first: { agentId: "claude_code", family: "sonnet", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "high" } },
  requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "astra", effort: "high" } },
  refining_design: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "xhigh" } },
  audits: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "xhigh" } },
  preflight: { first: { agentId: "claude_code", family: "opus", effort: "medium" }, fallback: { agentId: "codex", family: "sol", effort: "medium" } },
  pull_request: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "high" } },
};
export const SHIPPED_FALLBACK: { use: FallbackUse } = { use: "never" };

/**
 * The one model until the person picks one (AC-MODE-02), decided when read, never saved by itself.
 *
 *   shippedOneModel(true)   // { agentId: "claude_code", family: "opus", effort: "high" }
 *   shippedOneModel(false)  // { agentId: "codex", family: "sol", effort: "high" }
 */
export function shippedOneModel(claudeCodeInstalled: boolean): FamilyChoice {
  return claudeCodeInstalled ? { agentId: "claude_code", family: "opus", effort: "high" } : { agentId: "codex", family: "sol", effort: "high" };
}

/**
 * The way of picking models in force on this computer. `start` is the one model a computer with
 * neither Claude Code nor Codex starts with (`startChoice`), none on any other computer. While it
 * has one and no model choice is saved, One model for everything is in force, and nothing is
 * written until the person saves.
 *
 * A model choice is saved once the file holds a mode, a one model, or a first choice or fallback
 * in any row. On a computer with only Cursor CLI a saved fallback setting or threshold counts too.
 * On one that starts on Antigravity CLI neither does: they aren't in force under One model for
 * everything, so saving one keeps the computer on Antigravity (Kiln Antigravity CLI AC-CHOOSE-06).
 *
 *   modelModeOf(shippedDefaults(), { agentId: "antigravity", family: "gemini-neon", effort: "high" })  // "one_model"
 *   modelModeOf(shippedDefaults(), undefined)                                                         // "recommended"
 */
export function modelModeOf(settings: ModelDefaults, start: FamilyChoice | undefined): ModelMode {
  if (!start) return settings.mode;
  const choiceSaved = settings.modeSet || settings.oneModel !== undefined || DEFAULTS_ROWS.some(row => settings.rows[row].firstSet || settings.rows[row].fallbackSet);
  if (choiceSaved) return settings.mode;
  if (start.agentId === "cursor" && (settings.fallback.useSet || Object.keys(settings.fallback.thresholds).length > 0)) return settings.mode;
  return "one_model";
}

export interface DefaultsRowView { first: FamilyChoice; fallbacks: FamilyChoice[]; firstSet: boolean; fallbackSet: boolean }
/** One settings file as read, shipped choices filled in, with whether the file holds each field. */
export interface ModelDefaults {
  mode: ModelMode; modeSet: boolean;
  /** The one model the file holds; absent until the person picks one, when `oneModelOf` decides it. */
  oneModel?: FamilyChoice;
  skills: Record<string, FamilyChoice | ModelChoice>;
  rows: Record<DefaultsRow, DefaultsRowView>;
  /** `thresholds` holds only the agents the file sets; `agentThreshold` reads Kiln's 95 for the rest. */
  fallback: { use: FallbackUse; useSet: boolean; thresholds: HeldThresholds };
  /** In a PRD's own settings, what the person changed there; absent in a file from before the list was kept. */
  changedHere?: ModelsKey[];
}
export type ModelDefaultsRead = { ok: true; defaults: ModelDefaults } | { ok: false; reason: string; path: string; canRestore: boolean };

/** `<state root>/model-defaults.json`. */
export function modelDefaultsPath(env: NodeJS.ProcessEnv): string {
  return join(stateRoot(env), MODEL_DEFAULTS_FILE);
}

/** `<PRD state directory>/model-settings.json`: the PRD has its own settings while this file exists. */
export function prdSettingsPath(stateDirectory: string): string {
  return join(stateDirectory, MODEL_SETTINGS_FILE);
}

/** Kiln's shipped choices, as a missing file reads. */
export function shippedDefaults(): ModelDefaults {
  const rows = Object.fromEntries(DEFAULTS_ROWS.map(row => [row, { first: { ...SHIPPED_DEFAULTS[row].first }, fallbacks: [{ ...SHIPPED_DEFAULTS[row].fallback }], firstSet: false, fallbackSet: false }])) as Record<DefaultsRow, DefaultsRowView>;
  return { skills: Object.create(null), mode: "recommended", modeSet: false, rows, fallback: { ...SHIPPED_FALLBACK, useSet: false, thresholds: {} } };
}

/**
 * The one model in force: the one the file holds, else Kiln's for this computer, which is `start`
 * (`startChoice`) on a computer with neither Claude Code nor Codex.
 *
 *   oneModelOf(shippedDefaults(), false, { agentId: "antigravity", family: "gemini-neon", effort: "high" })  // that Antigravity choice
 *   oneModelOf(shippedDefaults(), true)                                                                     // { agentId: "claude_code", family: "opus", effort: "high" }
 */
export function oneModelOf(settings: Pick<ModelDefaults, "oneModel">, claudeCodeInstalled: boolean, start?: FamilyChoice): FamilyChoice {
  return settings.oneModel ?? start ?? shippedOneModel(claudeCodeInstalled);
}

/**
 * The settings in force with the way of picking models this computer is on (`modelModeOf`), so
 * every reader of the mode, the fallback setting and the thresholds in force sees One model for
 * everything while the computer's start applies. A file that can't be read is returned as it is.
 *
 *   onThisComputer(settingsInForce(paths), startChoice(lists)).read  // { ok: true, defaults: { mode: "one_model", modeSet: false, … } }
 */
export function onThisComputer(inForce: SettingsInForce, start: FamilyChoice | undefined): SettingsInForce {
  if (!inForce.read.ok) return inForce;
  const mode = modelModeOf(inForce.read.defaults, start);
  return mode === inForce.read.defaults.mode ? inForce : { ...inForce, read: { ok: true, defaults: { ...inForce.read.defaults, mode } } };
}

/**
 * The fallback setting in force (Kiln Model Modes, "Settings in Force"): the file's, only while
 * mode is Model for each kind of work; one model has no fallback (AC-MODE-03).
 *
 *   fallbackInForce({ mode: "one_model", fallback: { use: "everything", … } })  // "never"
 */
export function fallbackInForce(settings: Pick<ModelDefaults, "mode" | "fallback">): FallbackUse {
  return settings.mode === "one_model" ? "never" : settings.fallback.use;
}

/**
 * An agent's threshold in a settings file: the one the file holds, else Kiln's 95.
 *
 *   agentThreshold({ thresholds: { cursor: 80 } }, "codex")  // 95
 */
/**
 * Whether a settings file names Antigravity CLI: its threshold, the one model, a row or a
 * remembered skill choice (Kiln Antigravity CLI, technical design "Limits", which agents are in play).
 */
export function namesAntigravity(settings: Pick<ModelDefaults, "oneModel" | "rows" | "skills" | "fallback">): boolean {
  if (settings.fallback.thresholds.antigravity !== undefined || settings.oneModel?.agentId === "antigravity") return true;
  return Object.values(settings.rows).some(row => [row.first, ...row.fallbacks].some(choice => choice.agentId === "antigravity")) || Object.values(settings.skills).some(choice => choice.agentId === "antigravity");
}

export function agentThreshold(fallback: Pick<ModelDefaults["fallback"], "thresholds">, agentId: AgentId): number {
  return fallback.thresholds[agentId] ?? DEFAULT_THRESHOLD;
}

/**
 * The one lookup of each agent's threshold from the settings in force (Kiln Accounts and Usage,
 * "Thresholds", In force): every agent's, Kiln's 95 for one not set, and nothing while the
 * threshold setting isn't in force: under one model, Never or For everything.
 *
 *   thresholdsInForce({ mode: "recommended", fallback: { use: "threshold", thresholds: { cursor: 80 } } })  // { claude_code: 95, codex: 95, cursor: 80 }
 *   thresholdsInForce({ mode: "one_model", fallback: { use: "threshold", thresholds: {} } })                // undefined
 */
export function thresholdsInForce(settings: Pick<ModelDefaults, "mode" | "fallback">): Thresholds | undefined {
  return fallbackInForce(settings) === "threshold" ? everyThreshold(settings.fallback.thresholds) : undefined;
}

/** Which file a read is of, for its messages: what it is called, and what a person does about one that can't be read. */
type FileKind = "defaults" | "prd";
const NOUN: Record<FileKind, string> = { defaults: "Model defaults", prd: "This PRD's own settings" };
const REMEDY: Record<FileKind, string> = { defaults: "Restore Kiln's defaults, or fix the file.", prd: "Fix the file, or put this PRD back on your defaults: press Go back to my defaults on its Models tab, or run kiln model-defaults use-defaults with --prd and this PRD's path." };

const cache = new Map<string, { key: string; read: ModelDefaultsRead }>();

function statKey(path: string): string {
  const stat = statSync(path);
  return `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
}

/** One settings file as it is now; `missing` when there is none. */
function readSettingsFile(path: string, kind: FileKind): ModelDefaultsRead | "missing" {
  let key: string;
  try { key = statKey(path); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
    return { ok: false, reason: `${NOUN[kind]} can't be read: ${(error as Error).message}`, path, canRestore: false };
  }
  const cached = cache.get(path);
  if (cached?.key === key) return cached.read;
  const read = parse(path, kind);
  if (read === "missing") return read;
  cache.set(path, { key, read });
  return read;
}

/**
 * Model defaults as the file now says. A missing file is all of Kiln's choices; a file that
 * doesn't parse, or uses an unsupported schema, is an error naming the file, never Kiln's
 * choices in its place.
 *
 *   readModelDefaults(modelDefaultsPath(process.env))  // { ok: true, defaults: { mode: "recommended", rows: { standard: { first: { agentId: "claude_code", family: "opus", effort: "medium" }, … } }, fallback: { use: "never", useSet: false, thresholds: {} } } }
 */
export function readModelDefaults(path: string): ModelDefaultsRead {
  try {
    const read = withSettingsRead(path, [path], () => readSettingsFile(path, "defaults"));
    return read === "missing" ? { ok: true, defaults: shippedDefaults() } : read;
  } catch (error) { return { ok: false, path, canRestore: false, reason: (error as Error).message }; }
}

/** Where the settings an activity resolves against live: Model defaults, and the PRD's own settings when its state directory is known. */
export interface SettingsPaths { defaultsPath: string; settingsPath?: string | undefined }

/** The settings in force for a PRD, with where they came from. */
export interface SettingsInForce { source: "defaults" | "prd"; path: string; read: ModelDefaultsRead }

/**
 * The settings in force for a PRD (Kiln Model Modes, "Settings in Force"): its own when
 * `model-settings.json` exists in its state directory, otherwise Model defaults. Own settings that
 * can't be read are an error with that file's path; Kiln never reads Model defaults over them.
 *
 *   settingsInForce({ defaultsPath, settingsPath })  // { source: "prd", path: "…/model-settings.json", read: { ok: true, defaults: { mode: "one_model", … } } }
 */
export function settingsInForce(paths: SettingsPaths): SettingsInForce {
  try { return withSettingsRead(paths.defaultsPath, [paths.defaultsPath, paths.settingsPath], () => readInForce(paths)); }
  catch (error) {
    return { source: "defaults", path: paths.defaultsPath, read: { ok: false, path: paths.defaultsPath, canRestore: false, reason: (error as Error).message } };
  }
}

function readInForce(paths: SettingsPaths): SettingsInForce {
  if (paths.settingsPath !== undefined) {
    const own = readSettingsFile(paths.settingsPath, "prd");
    if (own !== "missing") return { source: "prd", path: paths.settingsPath, read: own };
  }
  return { source: "defaults", path: paths.defaultsPath, read: readModelDefaults(paths.defaultsPath) };
}

/**
 * Both files' stat keys, `missing` for an absent one, so creating, changing or removing either
 * changes it (Kiln Model Modes, "Snapshot" `revision`).
 *
 *   settingsRevision({ defaultsPath, settingsPath })  // "1764214500000:212:8841|missing"
 */
export function settingsRevision(paths: SettingsPaths): string {
  const one = (path: string | undefined) => { if (path === undefined) return "missing"; try { return statKey(path); } catch { return "missing"; } };
  try { return withSettingsRead(paths.defaultsPath, [paths.defaultsPath, paths.settingsPath], () => `${one(paths.defaultsPath)}|${one(paths.settingsPath)}`); }
  catch (error) { return error instanceof SettingsRecoveryPending ? `pending:${error.transactionId}` : `unreadable:${(error as Error).message}`; }
}

function parse(path: string, kind: FileKind): ModelDefaultsRead | "missing" {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(path, "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
    return { ok: false, reason: `${NOUN[kind]} at ${path} isn't valid JSON. ${REMEDY[kind]}`, path, canRestore: true };
  }
  return settingsOf(raw, path, kind);
}

/**
 * A settings file's content as it reads, so a save can judge what it is about to write.
 *
 *   settingsOf({ schemaVersion: 6, mode: "one_model" }, path, "defaults")  // { ok: true, defaults: { mode: "one_model", modeSet: true, … } }
 */
export function settingsOf(raw: unknown, path: string, kind: FileKind): ModelDefaultsRead {
  const noun = NOUN[kind];
  const refuse = (reason: string, canRestore = true): ModelDefaultsRead => ({ ok: false, reason, path, canRestore });
  const unreadable = (what: string) => refuse(`${noun} at ${path} ${what}. ${REMEDY[kind]}`);
  if (!isObject(raw)) return unreadable("isn't a settings object");
  const newest = kind === "prd" ? MODEL_SETTINGS_SCHEMA : MODEL_DEFAULTS_SCHEMA;
  if (typeof raw.schemaVersion === "number" && raw.schemaVersion > newest) return refuse(`${noun} at ${path} was written by a newer Kiln; update Kiln.`, false);
  if (![1, 2, 3, 4, 5, MODEL_DEFAULTS_SCHEMA, newest].includes(raw.schemaVersion as number)) return unreadable("has no schema version Kiln reads");
  const legacy = raw.schemaVersion === 1;
  const fields = ["schemaVersion", "rows", "fallback"];
  if (!legacy) fields.push("mode", "oneModel");
  if (kind === "defaults") fields.push("skills");
  if (raw.schemaVersion === MODEL_SETTINGS_SCHEMA) fields.push("changedHere");
  const unknownKey = Object.keys(raw).find(one => !fields.includes(one));
  if (unknownKey) return unreadable(`has a field Kiln doesn't read: ${unknownKey}`);
  const defaults = shippedDefaults();
  if (raw.mode !== undefined) {
    if (raw.mode !== "recommended" && raw.mode !== "one_model") return unreadable("has a mode Kiln can't read");
    defaults.mode = raw.mode; defaults.modeSet = true;
  }
  if (raw.oneModel !== undefined) {
    const choice = familyChoice(raw.oneModel);
    if (!choice) return unreadable("has a one model Kiln can't read");
    defaults.oneModel = choice;
  }
  if (raw.skills !== undefined) {
    if (!isObject(raw.skills)) return unreadable(`has skill choices Kiln can't read.`);
    for (const [name, value] of Object.entries(raw.skills)) {
      const choice = familyChoice(value) ?? exactChoice(value);
      if (!name.trim() || !choice) return unreadable(`has a skill choice Kiln can't read: ${name}.`);
      defaults.skills[name] = choice;
    }
  }
  if (raw.rows !== undefined) {
    if (!isObject(raw.rows)) return unreadable("has rows Kiln can't read");
    // Schemas 2 and 3 had one Preflight and pull request row, read into both of the rows that replace it below (AC-SPLIT-03).
    const shared = raw.schemaVersion === 2 || raw.schemaVersion === 3;
    for (const [name, value] of Object.entries(raw.rows)) {
      // Schema 1 had no row for the preflight or the pull request: they are carried from the Audits row below.
      const known = shared ? name === "preflight_pr" || DEFAULTS_ROWS.includes(name as DefaultsRow) && name !== "preflight" && name !== "pull_request" : DEFAULTS_ROWS.includes(name as DefaultsRow);
      if (!known || legacy && (name === "preflight" || name === "pull_request")) return unreadable(`has a row Kiln doesn't know: ${name}`);
      // Schemas 3 and 4 write the ordered `fallbacks` list. A development build of Kiln Requirements Stages wrote
      // schema 3 with one `fallback`, read here as a list of one; a row never holds both.
      const plural = (raw.schemaVersion as number) >= 3 && !(isObject(value) && "fallback" in value && !("fallbacks" in value));
      if (!isObject(value) || Object.keys(value).some(side => side !== "first" && side !== (plural ? "fallbacks" : "fallback"))) return unreadable(`has a ${name} row Kiln can't read`);
      const row = name === "preflight_pr" ? defaults.rows.preflight : defaults.rows[name as DefaultsRow];
      if (value.first !== undefined) {
        const first = familyChoice(value.first);
        if (!first) return unreadable(`has a ${name} first choice Kiln can't read`);
        row.first = first;
        row.firstSet = true;
      }
      const saved = plural ? value.fallbacks : value.fallback === undefined ? undefined : [value.fallback];
      if (saved !== undefined) {
        if (!Array.isArray(saved) || saved.length > 2) return unreadable(`has a ${name} fallback list Kiln can't read`);
        const choices = saved.map(familyChoice);
        if (!choices.every((choice): choice is FamilyChoice => choice !== undefined)) return unreadable(`has a ${name} fallback Kiln can't read`);
        row.fallbacks = choices;
        row.fallbackSet = true;
      }
      const agents = [row.first, ...row.fallbacks].map(choice => choice.agentId);
      if (new Set(agents).size !== agents.length) return unreadable(`has the ${name} row's first choice and fallback on the same agent, or repeated fallback agents`);
      if (name === "preflight_pr") defaults.rows.pull_request = setSides(row, defaults.rows.pull_request);
    }
  }
  if (raw.fallback !== undefined) {
    const fallback = raw.fallback;
    const thresholdOk = (value: unknown) => value === undefined || validThreshold(value);
    // Schemas 5 and 6 hold a threshold for each agent; 4 and older held one (Kiln Accounts and Usage, "Settings files").
    // Only schema 6 can name Antigravity CLI, which an older Kiln doesn't know (Kiln Antigravity CLI, "Data Models").
    const byAgent = (raw.schemaVersion as number) >= 5;
    const thresholdKey = byAgent ? "thresholds" : "threshold";
    if (legacy || raw.schemaVersion === 2 && kind === "defaults" && isObject(fallback) && "enabled" in fallback) {
      if (!isObject(fallback) || Object.keys(fallback).some(one => one !== "enabled" && one !== "threshold") || fallback.enabled !== undefined && typeof fallback.enabled !== "boolean" || !thresholdOk(fallback.threshold)) return unreadable("has a fallback switch or threshold Kiln can't read");
      // AC-CARRY-01: the switch on is the threshold setting with its threshold; off, or never set, is Never.
      if (typeof fallback.enabled === "boolean") { defaults.fallback.use = fallback.enabled ? "threshold" : "never"; defaults.fallback.useSet = true; }
    } else {
      if (!isObject(fallback) || Object.keys(fallback).some(one => one !== "use" && one !== thresholdKey) || fallback.use !== undefined && fallback.use !== "never" && fallback.use !== "threshold" && fallback.use !== "everything" || !byAgent && !thresholdOk(fallback.threshold)) return unreadable("has a fallback setting or threshold Kiln can't read");
      if (fallback.use !== undefined) { defaults.fallback.use = fallback.use as FallbackUse; defaults.fallback.useSet = true; }
    }
    if (byAgent && fallback.thresholds !== undefined) {
      const held = fallback.thresholds;
      if (!isObject(held) || Object.entries(held).some(([agentId, value]) => !(raw.schemaVersion === 5 ? LEGACY_THRESHOLD_AGENTS : THRESHOLD_AGENTS).includes(agentId as AgentId) || !validThreshold(value))) return unreadable("has fallback thresholds Kiln can't read");
      defaults.fallback.thresholds = { ...held } as HeldThresholds;
    }
    // AC-THRESH-03: the one threshold an older file saved becomes every agent's, set where the one was set.
    // Never to Antigravity CLI, which starts at 95% (Kiln Antigravity CLI AC-LIMIT-03).
    if (!byAgent && typeof fallback.threshold === "number") defaults.fallback.thresholds = Object.fromEntries(LEGACY_THRESHOLD_AGENTS.map(agentId => [agentId, fallback.threshold])) as HeldThresholds;
  }
  if (legacy) carryAuditsRow(defaults);
  if (raw.changedHere !== undefined) {
    const list = raw.changedHere;
    if (!Array.isArray(list) || !list.every(key => (MODELS_KEYS as readonly unknown[]).includes(key))) return unreadable("has a list of changed rows Kiln can't read");
    defaults.changedHere = list as ModelsKey[];
  }
  return { ok: true, defaults };
}

/**
 * The rows for someone who changed Audits before the preflight and the pull request had one
 * (Kiln Model Modes AC-CARRY-01, CARRY-001; Kiln Preflight and Pull Request Models AC-SPLIT-03):
 * when a schema 1 file set either side of the Audits row, the Preflight and Pull request rows
 * take both of the Audits row's sides, so the activities on them keep what they ran on.
 */
function carryAuditsRow(defaults: ModelDefaults): void {
  const audits = defaults.rows.audits;
  if (!audits.firstSet && !audits.fallbackSet) return;
  const carried = { ...copyRow(audits), firstSet: true, fallbackSet: true };
  defaults.rows.preflight = carried;
  defaults.rows.pull_request = copyRow(carried);
}

function copyRow(row: DefaultsRowView): DefaultsRowView {
  return { first: { ...row.first }, fallbacks: row.fallbacks.map(choice => ({ ...choice })), firstSet: row.firstSet, fallbackSet: row.fallbackSet };
}

/** `into` with each side `from` set taken from it; a side `from` never set keeps `into`'s, so it follows that row's shipped choice (AC-SPLIT-03). */
function setSides(from: DefaultsRowView, into: DefaultsRowView): DefaultsRowView {
  const sides = copyRow(from);
  return {
    first: from.firstSet ? sides.first : into.first, firstSet: from.firstSet,
    fallbacks: from.fallbackSet ? sides.fallbacks : into.fallbacks, fallbackSet: from.fallbackSet,
  };
}

function familyChoice(value: unknown): FamilyChoice | undefined {
  if (isObject(value) && value.agentId === "cursor") return cursorChoice(value);
  if (!isObject(value) || Object.keys(value).some(key => !["agentId", "family", "effort"].includes(key))) return undefined;
  if (value.agentId !== "claude_code" && value.agentId !== "codex" && value.agentId !== "antigravity") return undefined;
  if (typeof value.family !== "string" || value.family.trim() === "") return undefined;
  // No saved choice holds Gemini Pro Orchestrator (Kiln Antigravity CLI AC-CHOOSE-03).
  if (value.agentId === "antigravity" && isOrchestrator(value.family)) return undefined;
  if (value.effort !== undefined && (typeof value.effort !== "string" || value.effort === "")) return undefined;
  return { agentId: value.agentId, family: value.family, ...(value.effort === undefined ? {} : { effort: value.effort as string }) };
}

function exactChoice(value: unknown): ModelChoice | undefined {
  if (!isObject(value) || "family" in value || !("model" in value)) return undefined;
  const { model, ...rest } = value;
  const parsed = familyChoice({ ...rest, family: model });
  return parsed && "family" in parsed && parsed.agentId !== "cursor" ? { agentId: parsed.agentId, model: parsed.family, ...(parsed.effort ? { effort: parsed.effort } : {}) } : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
