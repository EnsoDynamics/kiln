// Resolving a choice (Kiln Phase Model Tiers, technical design "Resolving a Choice"): the one
// function every row, readiness check, launch and status reply asks for an activity's model. The
// order is fixed: what it started on; its own entry; the PRD's kept choice; then, from the settings
// in force, the one model or its row, with the Fallback column's choice when Claude Code isn't
// installed (DEF-003); and last, while the fallback is used for everything, its fallback in place
// of that choice (Kiln Model Modes, "Resolving a Choice").

import { cursorKey, namedCursorModel, type CursorChoice } from "./cursor-choice.js";
import { antigravityFamilyName, antigravityStart, isOrchestrator, ORCHESTRATOR_REFUSED } from "../agents/antigravity-models.js";
import { autoModeError, type ModelEntry } from "../account/model-list.js";
import type { Tier } from "../plan/phase-document.js";
import { AGENT_NAMES, type AgentId } from "../state/records.js";
import { fallbackInForce, modelModeOf, oneModelOf, type DefaultsRow, type FamilyChoice, type ModelChoice, type ModelDefaults } from "./model-defaults.js";

/** A choice with what the row shows: the model's name as the agent reports it, and why it can't be used. */
export interface ResolvedChoice {
  agentId: AgentId;
  /** The agent's model-list value; absent while a family can't be resolved. */
  model?: string;
  /** "Opus 5.5", or the family's name ("Opus", "GPT Sol") while it can't be resolved. */
  modelName: string;
  parameters?: CursorChoice["parameters"];
  launchSpec?: string;
  effort?: string;
  /** Why this choice can't be used, known before launch (AC-PICK-06). */
  problem?: string | undefined;
}

/** Where steps 2 to 4 took a choice from: a row of the settings in force, a change for this PRD, or the one model. */
export type ChoiceSource = "model_defaults" | "changed" | "one_model" | "saved";

/** What an activity runs on before it starts, and where that came from. */
export interface ActivityChoice extends ResolvedChoice {
  from: ChoiceSource;
  claudeCodeMissing?: true;
  substituteSlot?: number;
  savedPrimary?: FamilyChoice;
  /** The row its choice came from, when it came from a row: its first choice, or its fallback used for everything. */
  row?: DefaultsRow;
  /** The settings in force were the PRD's own, not Model defaults. */
  ownSettings?: true;
  /** The fallback is used for everything and this is the activity's fallback: the choice steps 2 to 4 gave is kept as its first choice. */
  everything?: { first: ResolvedChoice };
  /** The fallback is used for everything and the activity has none, so it keeps its own choice. */
  noFallback?: true;
  /** The settings in force can't be read, so Kiln can't tell whether this choice would give way to its fallback: it can't be used, and changing it isn't the remedy. */
  settingsUnreadable?: true;
  /** A person picked it for one audit when they had it run again, so nothing stands in for it (Kiln Run It Again AC-PAGE-04). */
  forThisAudit?: true;
}

/** What the agent's model list reads now. `pending` while the first read hasn't finished. */
export interface ModelList { installed?: boolean; models?: ModelEntry[] | undefined; error?: string | undefined; pending?: boolean }

/**
 * Whether an agent is installed, as the model lists say: it has a list, and the list doesn't say
 * it isn't.
 *
 *   installedIn({ codex: { models: [] } }, "cursor")  // false
 */
export function installedIn(lists: Partial<Record<AgentId, ModelList>>, agentId: AgentId): boolean {
  return lists[agentId] !== undefined && lists[agentId]!.installed !== false;
}

/**
 * The one model a computer with neither Claude Code nor Codex starts with, while no model choice
 * is saved (`modelModeOf`); none on any other computer. With Antigravity CLI installed, whether or
 * not Cursor CLI is, it is Antigravity's start choice (Kiln Antigravity CLI AC-CHOOSE-06), with no
 * model while its list can't be read. With only Cursor CLI it is the empty Cursor picker, which
 * waits for a named model.
 *
 *   startChoice({ antigravity: { models }, cursor: { models: [] } })  // { agentId: "antigravity", family: "gemini-neon", effort: "high" }
 *   startChoice({ cursor: { models: [] } })                           // { agentId: "cursor", model: "", parameters: {} }
 *   startChoice({ codex: { models: [] }, antigravity: { models } })   // undefined
 */
export function startChoice(lists: Partial<Record<AgentId, ModelList>>): FamilyChoice | undefined {
  if (installedIn(lists, "claude_code") || installedIn(lists, "codex")) return undefined;
  if (installedIn(lists, "antigravity")) {
    const start = antigravityStart(lists.antigravity!.models ?? []);
    return { agentId: "antigravity", family: start?.family ?? "", ...(start?.effort ? { effort: start.effort } : {}) };
  }
  return installedIn(lists, "cursor") ? { agentId: "cursor", model: "", parameters: {} } : undefined;
}

/** A computer whose start is the empty Cursor picker: Cursor CLI installed, and none of the other three agents. */
export function cursorOnlyInstallation(lists: Partial<Record<AgentId, ModelList>>): boolean {
  return startChoice(lists)?.agentId === "cursor";
}

/** A family's name as a person reads it: Claude Code's alias capitalised, Codex's after "GPT". */
export function familyName(choice: FamilyChoice): string {
  if (choice.agentId === "cursor") return choice.model ? cursorKey(choice) : "Choose a named Grok Build model";
  if (choice.agentId === "antigravity") return antigravityFamilyName(choice.family);
  const word = choice.family.charAt(0).toUpperCase() + choice.family.slice(1);
  return choice.agentId === "codex" ? `GPT ${word}` : word;
}

/** The row a phase's tier uses, Not rated using Standard; an audit uses Audits; the preflight Preflight; every other activity Pull request (Kiln Preflight and Pull Request Models AC-SPLIT-01). */
export function defaultsRowFor(tier: Tier | undefined | "audits" | "preflight" | "pull_request"): DefaultsRow {
  return tier ?? "standard";
}

/** A Codex model's version and family, from `gpt-<version>-<family>`; undefined outside that pattern. */
export function codexFamilyOf(model: string): { version: number[]; family: string } | undefined {
  const match = /^gpt-(\d+(?:\.\d+)*)-([a-z]+)$/i.exec(model);
  return match ? { version: match[1]!.split(".").map(Number), family: match[2]!.toLowerCase() } : undefined;
}

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const n = (a[i] ?? 0) - (b[i] ?? 0); if (n) return n; }
  return 0;
}

/**
 * The newest model of a family its agent offers (AC-DEFAULT-01): Claude Code's alias entry, which
 * Claude Code resolves to its newest version itself, or Codex's `gpt-<version>-<family>` with the
 * greatest numeric version. A family with two models at the newest version has no single newest.
 *
 *   newestOfFamily({ agentId: "codex", family: "sol" }, codexModels)  // the gpt-6.2-sol entry
 */
export function newestOfFamily(choice: FamilyChoice, models: ModelEntry[]): { entry?: ModelEntry; problem?: string } {
  const name = familyName(choice);
  if (choice.agentId === "cursor") {
    if (!choice.model) return { problem: "Choose a named Grok Build model to finish setup." };
    const entry = namedCursorModel(choice.model) ? models.find(one => one.cursor && cursorKey(one.cursor) === name) : undefined;
    return entry ? { entry } : { problem: `Grok Build no longer offers ${name} on this account. Press Refresh in the Accounts card or choose a replacement.` };
  }
  if (choice.agentId === "claude_code") {
    const entry = models.find(one => one.value === choice.family);
    return entry ? { entry } : { problem: `Claude Code doesn't offer ${name} on this account.` };
  }
  // Antigravity's list already holds each family once, at its newest version (Kiln Antigravity CLI AC-CHOOSE-02).
  if (choice.agentId === "antigravity") {
    if (isOrchestrator(choice.family)) return { problem: ORCHESTRATOR_REFUSED };
    // The start choice of a computer with only Antigravity CLI names no model while the account lists none (AC-CHOOSE-06).
    if (!choice.family) return { problem: "Antigravity lists no models on this account. Press Refresh in the Accounts card." };
    const entry = models.find(one => one.value === choice.family.toLowerCase());
    return entry ? { entry } : { problem: `Antigravity doesn't offer ${name} on this account.` };
  }
  const family = choice.family.toLowerCase();
  const candidates = models.flatMap(entry => { const parsed = codexFamilyOf(entry.value); return parsed?.family === family ? [{ entry, version: parsed.version }] : []; });
  candidates.sort((a, b) => compareVersions(b.version, a.version));
  const [first, second] = candidates;
  if (!first) return { problem: `Codex doesn't offer a ${name} model on this account.` };
  if (second && compareVersions(first.version, second.version) === 0) return { problem: `Codex offers more than one newest ${name} model, so Kiln can't tell which to use.` };
  return { entry: first.entry };
}

/** Whether a model takes this effort, and the choice to save: none for a model that takes no effort. */
function effortProblem(entry: ModelEntry, effort: string | undefined): { effort?: string; problem?: string } {
  if (!entry.supportsEffort) return {};
  if (!effort) return { problem: `Choose an effort for ${entry.displayName}.` };
  if (!entry.supportedEffortLevels.includes(effort)) return { problem: `${entry.displayName} doesn't offer ${effort} effort.` };
  return { effort };
}

function listProblem(agentId: AgentId, list: ModelList): string {
  if (list.pending) return `Reading ${AGENT_NAMES[agentId]} models…`;
  return list.error ?? `${AGENT_NAMES[agentId]}'s model list can't be read.`;
}

/** A Model defaults side against its agent's model list now. */
export function resolveFamily(choice: FamilyChoice, list: ModelList): ResolvedChoice {
  if (choice.agentId === "cursor") return resolveModel(choice, list);
  const name = familyName(choice);
  const base = { agentId: choice.agentId, ...(choice.effort ? { effort: choice.effort } : {}) };
  if (!list.models) return { ...base, modelName: name, problem: listProblem(choice.agentId, list) };
  const found = newestOfFamily(choice, list.models);
  if (!found.entry) return { ...base, modelName: name, problem: found.problem! };
  const entry = found.entry;
  const effort = effortProblem(entry, choice.effort);
  const problem = effort.problem ?? (choice.agentId === "claude_code" ? autoModeError(entry) : undefined);
  return { agentId: choice.agentId, model: entry.value, modelName: entry.displayName, ...(effort.effort ? { effort: effort.effort } : entry.supportsEffort && choice.effort ? { effort: choice.effort } : {}), ...(problem ? { problem } : {}) };
}

/** A saved choice for one activity (a change, or a kept choice) against its agent's model list now. */
export function resolveModel(choice: ModelChoice, list: ModelList): ResolvedChoice {
  if (choice.agentId === "cursor") {
    const found = list.models ? newestOfFamily(choice, list.models) : { problem: listProblem("cursor", list) };
    return { ...choice, ...(found.entry?.cursor?.launchSpec ? { launchSpec: found.entry.cursor.launchSpec } : {}), modelName: found.entry?.displayName ?? cursorKey(choice), ...(found.problem ? { problem: found.problem } : {}) };
  }
  const base = { agentId: choice.agentId, model: choice.model, ...(choice.effort ? { effort: choice.effort } : {}) };
  if (!list.models) return { ...base, modelName: choice.model, problem: listProblem(choice.agentId, list) };
  const entry = list.models.find(one => one.value === choice.model);
  if (!entry) return { ...base, modelName: choice.model, problem: `${AGENT_NAMES[choice.agentId]} doesn't offer ${choice.model} on this account.` };
  const effort = effortProblem(entry, choice.effort);
  const problem = effort.problem ?? (choice.agentId === "claude_code" ? autoModeError(entry) : undefined);
  return { agentId: choice.agentId, model: entry.value, modelName: entry.displayName, ...(effort.effort ? { effort: effort.effort } : entry.supportsEffort && choice.effort ? { effort: choice.effort } : {}), ...(problem ? { problem } : {}) };
}

export interface ResolveInputs {
  /** The settings in force: the PRD's own, or Model defaults. */
  defaults: ModelDefaults;
  /** Which of the two they are; Model defaults when left out. */
  source?: "defaults" | "prd" | undefined;
  /** The activity's own entry: a phase's, the PRD's Audits entry, its Preflight entry or its Pull request entry. */
  entry?: ModelChoice | "default" | undefined;
  kept?: ModelChoice | undefined;
  /** The choice remembered for the skill a requirements stage is expected to run (Kiln Requirements Stages, "Models", step 2). */
  saved?: FamilyChoice | ModelChoice | undefined;
  row: DefaultsRow;
  claudeCodeInstalled: boolean;
  lists: Partial<Record<AgentId, ModelList>>;
}

/**
 * Steps 2 to 5 of "Resolving a Choice", for an activity with no start. Steps 2 to 4: its own
 * entry, the PRD's kept choice, then from the settings in force the one model, or its row's first
 * choice, or that row's Fallback column choice when the first is on Claude Code and Claude Code
 * isn't installed (DEF-003). Step 5: while the fallback is used for everything, an activity with a
 * fallback takes it as its choice, keeping what steps 2 to 4 gave as its first choice, and one
 * with none is marked as having no fallback (AC-WHEN-02).
 *
 *   resolveNotStarted({ defaults: forEverything, row: "demanding", … })
 *   // { agentId: "codex", modelName: "GPT-6.2-Astra", from: "model_defaults", row: "demanding", everything: { first: { agentId: "claude_code", modelName: "Fable 5.2", … } } }
 */
export function resolveNotStarted(inputs: ResolveInputs): ActivityChoice {
  if (inputs.defaults.mode !== modelModeOf(inputs.defaults, startChoice(inputs.lists))) inputs = { ...inputs, defaults: { ...inputs.defaults, mode: "one_model" } };
  const own = inputs.source === "prd" ? { ownSettings: true as const } : {};
  const choice: ActivityChoice = { ...ownChoice(inputs), ...own };
  if (fallbackInForce(inputs.defaults) !== "everything") return choice;
  const fallback = fallbackFor(inputs, choice);
  if (!fallback) return { ...choice, noFallback: true };
  return { ...fallback, from: choice.from, row: inputs.row, ...own, everything: { first: resolvedOnly(choice) } };
}

/** A choice without where it came from. */
function resolvedOnly(choice: ResolvedChoice): ResolvedChoice {
  return { ...(choice.parameters ? { parameters: choice.parameters } : {}), ...(choice.launchSpec ? { launchSpec: choice.launchSpec } : {}), agentId: choice.agentId, ...(choice.model === undefined ? {} : { model: choice.model }), modelName: choice.modelName, ...(choice.effort === undefined ? {} : { effort: choice.effort }), ...(choice.problem === undefined ? {} : { problem: choice.problem }) };
}

/** Steps 2 to 4. */
function ownChoice(inputs: ResolveInputs): ActivityChoice {
  const list = (agentId: AgentId) => inputs.lists[agentId] ?? { pending: true };
  if (inputs.entry && inputs.entry !== "default") return { ...resolveModel(inputs.entry, list(inputs.entry.agentId)), from: "changed" };
  if (inputs.entry === undefined && inputs.kept) return { ...resolveModel(inputs.kept, list(inputs.kept.agentId)), from: "changed" };
  if (inputs.defaults.mode === "one_model") {
    const one = oneModelOf(inputs.defaults, inputs.claudeCodeInstalled, startChoice(inputs.lists));
    return { ...resolveFamily(one, list(one.agentId)), from: "one_model" };
  }
  if (inputs.entry === undefined && inputs.saved) {
    const saved = inputs.saved;
    return { ...("family" in saved ? resolveFamily(saved, list(saved.agentId)) : resolveModel(saved, list(saved.agentId))), from: "saved", row: inputs.row };
  }
  const row = inputs.defaults.rows[inputs.row];
  const substitute = row.fallbacks.find(choice => choice.agentId === "codex");
  if (fallbackInForce(inputs.defaults) !== "everything" && row.first.agentId === "claude_code" && !inputs.claudeCodeInstalled && substitute) {
    return { ...resolveFamily(substitute, list(substitute.agentId)), from: "model_defaults", row: inputs.row, savedPrimary: row.first, substituteSlot: row.fallbacks.indexOf(substitute) + 1, claudeCodeMissing: true };
  }
  return { ...resolveFamily(row.first, list(row.first.agentId)), from: "model_defaults", row: inputs.row };
}

/**
 * The activity's fallback (AC-FALLBACK-02): its row's Fallback column choice in the settings in
 * force. None when that is on the choice's own agent, while one model runs everything, whatever
 * step gave its choice (AC-MODE-03), or once the fallback used for everything has become its
 * choice (step 5).
 */
export function fallbackFor(inputs: Pick<ResolveInputs, "defaults" | "row" | "lists">, choice: Pick<ActivityChoice, "agentId" | "everything">): ResolvedChoice | undefined {
  if (inputs.defaults.mode === "one_model" || choice.everything) return undefined;
  return configuredFallbacks(inputs, choice)[0];
}


/** Original configured positions stay attached when an upcoming activity changes its first CLI. */
export function configuredFallbacks(inputs: Pick<ResolveInputs, "defaults" | "row" | "lists">, choice: Pick<ActivityChoice, "agentId">): (ResolvedChoice & { slot: number })[] {
  if (modelModeOf(inputs.defaults, startChoice(inputs.lists)) === "one_model") return [];
  return inputs.defaults.rows[inputs.row].fallbacks.flatMap((item, index) => item.agentId === choice.agentId ? [] : [{
    ...resolveFamily(item, inputs.lists[item.agentId] ?? { pending: true }), slot: index + 1,
  }]);
}
