// `kiln model-defaults` (Kiln Phase Model Tiers AC-DEFAULT-05; Kiln Model Modes AC-CLI-01; Kiln
// Accounts and Usage "Command line"): prints Model defaults and changes them for every PRD on this
// computer, or with `--prd` prints the settings in force for one PRD and saves for that PRD only,
// through the same module as the page and with the same refusals, so a PRD whose settings come to
// match the defaults follows them again. It changes a settings file, not a run, so it needs no
// controller and neither safety flag. What changes the PRD's record goes to its live controller,
// since only its running Kiln does that: a `--prd` save that returns the PRD's preflight, audits or
// final pull request to its row, and `use-defaults` or `save-as-defaults` while Kiln is running for
// the PRD, which first keep what the rows that can't change ran with. Each installed agent's model list and readiness are read
// on demand, as the page reads them.

import { parseCursorSpec, cursorChoice, type CursorChoice } from "../models/cursor-choice.js";
import { basename } from "node:path";
import { AgentInfo } from "../agents/metadata.js";
import { entriesGivenUp } from "../models/plan-entries.js";
import { rememberedForm, editSkillChoice, type SkillChange, ROW_NAMES, saveAsDefaults, saveSettings, settingsView, useDefaults, type DefaultsSideView, type Followed, type ModelDefaultsView, type Refusal } from "../models/model-defaults-edit.js";
import { DEFAULTS_ROWS, REMOVED_PREFLIGHT_PR_ROW, readModelDefaults, settingsInForce, modelDefaultsPath, prdSettingsPath, settingsRevision, type DefaultsRow, type FamilyChoice, type SettingsPaths } from "../models/model-defaults.js";
import type { ModelList } from "../models/resolver.js";
import { rowsChangedByFollowing } from "../models/model-differences.js";
import { type SettingsChange } from "../models/settings-change.js";
import { findExecutable } from "../platform/helper-process.js";
import { featureNameFor } from "../prd-location.js";
import { AGENT_IDS, AGENT_NAMES, type AgentId } from "../state/records.js";
import { ensurePrivateDirectory, stateRoot } from "../state/state-files.js";
import { THRESHOLD_AGENTS } from "../models/thresholds.js";
import type { ParsedCommand } from "./help.js";
import { NEW_PHASES_ON_THESE, recordedFixedRows } from "../engine/models-tab.js";
import { readExecution } from "../engine/continuation-state.js";
import { earlierRequirements, newPhasesStanding, worksAgain } from "../engine/setting-moments.js";
import { readSessionRecord } from "../state/records.js";
import { targetWork, type SavedWork } from "./private-state.js";
import { ControlFailure, errorFact, result, type Result } from "./result.js";

/** The values `--agent` takes. */
const AGENT_FLAG_VALUES = "claude_code, codex, cursor or antigravity";

/** What Antigravity CLI's entry says when the command didn't wait for its reading (Kiln Antigravity CLI AC-CHOOSE-07). */
export const ANTIGRAVITY_NOT_READ = "Antigravity's models weren't read: no model choice here names it, so Kiln didn't wait for them.";

/**
 * Each installed agent's model list and readiness, read now, all at once. A command whose choices
 * name Antigravity CLI nowhere doesn't wait on its reading (Kiln Antigravity CLI AC-CHOOSE-07):
 * that reading runs beside the others, its entry holds what it gave by the time the others
 * finished, and says so when it hadn't. `antigravityNamed`: a choice the command reads or sets
 * names it. A computer with neither Claude Code nor Codex starts on it (AC-CHOOSE-06), so it waits there too.
 */
async function readAgents(env: NodeJS.ProcessEnv, cwd: string, cursorChoices: CursorChoice[], antigravityNamed: boolean): Promise<{ lists: Partial<Record<AgentId, ModelList>>; agents: { agentId: AgentId; installed: boolean; readinessErrors?: string[] }[] }> {
  const claude = findExecutable("claude", env); const codex = findExecutable("codex", env);
  const cursor = findExecutable("agent", env); const antigravity = findExecutable("agy", env);
  const programs: Record<AgentId, string | undefined> = { claude_code: claude, codex, cursor, antigravity };
  const installed = AGENT_IDS.filter(id => programs[id] !== undefined);
  const executable = { claude: claude ?? "claude", ...(codex ? { codex } : {}), ...(cursor ? { cursor } : {}), ...(antigravity ? { antigravity } : {}) };
  // Claude Code's helpers run in Kiln's state folder, which a read of the settings no longer creates.
  const claudeCwd = stateRoot(env);
  if (claude) ensurePrivateDirectory(claudeCwd);
  const readers = installed.map(agentId => new AgentInfo({ agentId, cursorChoices, executable, cwd, claudeCwd, env }));
  const waitedFor = (agentId: AgentId) => agentId !== "antigravity" || antigravityNamed || (!claude && !codex);
  try {
    const reads = readers.map(reader => ({ reader, read: reader.refresh() }));
    await Promise.all(reads.filter(one => waitedFor(one.reader.state.agentId)).map(one => one.read));
    const lists: Partial<Record<AgentId, ModelList>> = {};
    const unread = new Set(readers.filter(reader => !waitedFor(reader.state.agentId) && reader.state.pending).map(reader => reader.state.agentId));
    for (const reader of readers) lists[reader.state.agentId] = unread.has(reader.state.agentId) ? { error: ANTIGRAVITY_NOT_READ } : { models: reader.state.models, error: reader.state.modelListError };
    return { lists, agents: readers.map(reader => ({ agentId: reader.state.agentId, installed: true, ...(!unread.has(reader.state.agentId) && reader.state.blockers.length ? { readinessErrors: reader.state.blockers } : {}) })) };
  } finally { for (const reader of readers) reader.close(); }
}

/** A side's words: "Claude Code · Opus · medium (Opus 5.5)". */
function sideLine(side: DefaultsSideView): string {
  return `${[side.agent, side.familyName, side.effort].filter(Boolean).join(" · ")}${side.modelName ? ` (${side.modelName})` : ""}${side.set ? "" : ", Kiln's default"}${side.problem ? `. ${side.problem}` : ""}`;
}

/**
 * The fallback setting in the page's words (AC-WHEN-01): the one threshold while every agent has
 * the same, otherwise each agent's, which the next line lists (Kiln Accounts and Usage AC-CLI-01).
 *
 *   fallbackWords({ use: "threshold", threshold: 95, … })  // "near a usage limit, when the first choice's usage reaches 95% of a limit"
 *   fallbackWords({ use: "threshold", thresholds: { … cursor: { percent: 80 } } … })  // "near a usage limit, when a choice's usage reaches its agent's threshold"
 */
function fallbackWords(fallback: ModelDefaultsView["fallback"]): string {
  if (fallback.use === "threshold") return fallback.threshold === undefined ? "near a usage limit, when a choice's usage reaches its agent's threshold" : `near a usage limit, when the first choice's usage reaches ${fallback.threshold}% of a limit`;
  return `${fallback.use === "everything" ? "always, until you change this" : "never"}${fallback.threshold === undefined ? "" : ` (threshold ${fallback.threshold}%)`}`;
}

/** "Claude Code 95% · Codex 95% · Cursor CLI 80%", with each one the file doesn't hold marked as Kiln's. */
function thresholdsLine(fallback: ModelDefaultsView["fallback"]): string {
  return THRESHOLD_AGENTS.map(agentId => `${AGENT_NAMES[agentId]} ${fallback.thresholds[agentId].percent}%${fallback.thresholds[agentId].set ? "" : " (Kiln's default)"}`).join(" · ");
}

/**
 * The text `kiln model-defaults` prints before its result: what the page shows, for the defaults
 * or for one PRD (AC-CLI-01). Both ways of picking models keep their settings, so both print, and
 * the first lines say which is in force.
 *
 *   Model defaults, for every PRD on this computer
 *   How models are picked: By kind of work
 *   Demanding: Claude Code · Fable · high (Fable 5.2), Kiln's default; fallback Codex · GPT Astra · high (GPT-6-Astra), Kiln's default
 *   …
 *   Use a fallback: never (threshold 95%)
 *   Fallback threshold for each agent: Claude Code 95% (Kiln's default) · Codex 95% (Kiln's default) · Cursor CLI 95% (Kiln's default)
 *   One model for everything, not selected: Claude Code · Opus · high (Opus 5.5), Kiln's default
 */
export function modelDefaultsText(view: ModelDefaultsView): string {
  const oneModel = view.mode === "one_model";
  const heading = view.prd === undefined ? "Model defaults, for every PRD on this computer"
    : view.source === "prd" ? `Models for ${view.prd}: this PRD has its own settings. Every other PRD keeps your defaults.`
      : `Models for ${view.prd}: it follows Model defaults, for every PRD on this computer.`;
  return [heading,
    ...view.skills.map(one => `Saved for every PRD, ${one.skill}: ${[one.agent, one.name, one.effort].filter(Boolean).join(" · ")}${one.modelName ? ` (${one.modelName})` : ""}`),
    `How models are picked: ${oneModel ? "One for everything" : "By kind of work"}`,
    ...(oneModel ? [`One model: ${sideLine(view.oneModel)}`, "Kept for By kind of work, and not used while one model runs everything:"] : []),
    ...DEFAULTS_ROWS.map(row => `${row === "pull_request" ? "Pull request" : ROW_NAMES[row]}: ${sideLine(view.rows[row].first)}${view.rows[row].fallbacks.map((side, i) => `; fallback${i ? " 2" : ""} ${sideLine(side)}`).join("")}`),
    `Use a fallback: ${fallbackWords(view.fallback)}`,
    `Fallback threshold for each agent: ${thresholdsLine(view.fallback)}`,
    ...(oneModel ? [] : [`One model for everything, not selected: ${sideLine(view.oneModel)}`])].join("\n");
}

/** A side from `--first-agent`, `--first-model`, `--first-effort` (or the fallback's, or the one model's unprefixed flags): agent and model go together. */
function sideFlags(flags: ParsedCommand["flags"], side: "first" | "fallback" | "fallback-2" | undefined): FamilyChoice | undefined {
  const name = (flag: string) => side ? `${side}-${flag}` : flag;
  const agent = flags[name("agent")]; const model = flags[name("model")]; const effort = flags[name("effort")];
  if (agent === undefined && model === undefined && effort === undefined) return undefined;
  if (typeof agent !== "string" || typeof model !== "string") throw new ControlFailure("invalid_input", `--${name("agent")} and --${name("model")} go together.`, 2);
  if (agent === "cursor") {
    const choice = parseCursorSpec(model);
    if (!choice || effort !== undefined) throw new ControlFailure("invalid_input", "Give a quoted complete Grok Build preset, including its parameters.", 2);
    return choice;
  }
  if (agent !== "claude_code" && agent !== "codex" && agent !== "antigravity") throw new ControlFailure("invalid_input", `--${name("agent")} takes ${AGENT_FLAG_VALUES}.`, 2);
  return { agentId: agent, family: model, ...(typeof effort === "string" ? { effort } : {}) };
}

/** `--row`'s value as a row: the flag spells rows with a hyphen, `pull-request` and `refining-design`. */
function rowOfFlag(value: string): DefaultsRow { return (value === "pull-request" ? "pull_request" : value === "refining-design" ? "refining_design" : value) as DefaultsRow; }

const USE_FLAGS = { never: "never", "at-threshold": "threshold", "for-everything": "everything", on: "threshold", off: "never" } as const;

/**
 * The changes a `set`, `mode`, `one-model`, `fallback` or `restore` subcommand asks for, before what the page
 * would send with them is added (`carried`). `--on` is `--at-threshold` and `--off` is `--never`,
 * so the commands that existed before the third setting keep their meaning (AC-CLI-01).
 *
 *   kiln model-defaults fallback --for-everything   // { fallback: { use: "everything" } }
 *   kiln model-defaults fallback --threshold 80 --agent cursor   // { fallback: { thresholds: { cursor: 80 } } }
 *   kiln model-defaults mode --one-model            // { mode: "one_model" }
 *   kiln model-defaults mode --each-kind-of-work    // { mode: "recommended" }, as its second spelling --recommended is
 *   kiln model-defaults one-model --agent codex --model sol   // { oneModel: { agentId: "codex", family: "sol" } }
 */
function changeOf(parsed: ParsedCommand): SettingsChange | SkillChange {
  const [, sub] = parsed.contract.path; const flags = parsed.flags;
  if (sub === "restore") return { restore: true };
  if (sub === "forget") {
    if (typeof flags.skill !== "string" || !flags.skill.trim()) throw new ControlFailure("invalid_input", "--skill names the skill whose saved choice to forget.", 2);
    return { forget: { skill: flags.skill } };
  }
  if (sub === "remember") {
    // A family is kept as the newest version each launch; anything else is an exact model value (AC-MODEL-03).
    const { skill, agent, model, effort } = flags;
    if (typeof skill !== "string" || !skill.trim() || typeof agent !== "string" || typeof model !== "string") throw new ControlFailure("invalid_input", "Give --skill, --agent and --model.", 2);
    // Cursor takes the quoted complete preset, as `set` does (Kiln Cursor CLI and Ordered Fallbacks AC-CHOICE-03).
    if (agent === "cursor") {
      const choice = parseCursorSpec(model);
      if (!choice || effort !== undefined) throw new ControlFailure("invalid_input", "Give a quoted complete Grok Build preset, including its parameters.", 2);
      return { remember: { skill, choice } };
    }
    if (agent !== "claude_code" && agent !== "codex" && agent !== "antigravity") throw new ControlFailure("invalid_input", `--agent takes ${AGENT_FLAG_VALUES}.`, 2);
    // An Antigravity model is always named by its family, such as gemini-neon (Kiln Antigravity CLI, "Data Models").
    const family = agent === "antigravity" || /^[a-z]+$/.test(model);
    const extra = typeof effort === "string" ? { effort } : {};
    return { remember: { skill, choice: family ? { agentId: agent, family: model, ...extra } : rememberedForm({ agentId: agent, model, ...extra }) } };
  }
  if (sub === "mode") {
    const oneModel = sideFlags(flags, undefined);
    // Model for each kind of work is stored as `recommended`, and --recommended stays as the option's second spelling (Kiln Accounts and Usage AC-NAME-01).
    const eachKind = flags["each-kind-of-work"] || flags.recommended;
    if (eachKind && oneModel) throw new ControlFailure("invalid_input", "--agent, --model and --effort go with --one-model.", 2);
    return eachKind ? { mode: "recommended" } : { mode: "one_model", ...(oneModel ? { oneModel } : {}) };
  }
  // The one model alone: how Kiln picks a model stays as it is (AC-CLI-01), as the page saves an edited one model.
  if (sub === "one-model") return { oneModel: sideFlags(flags, undefined)! };
  if (sub === "fallback") {
    const given = (Object.keys(USE_FLAGS) as (keyof typeof USE_FLAGS)[]).filter(flag => flags[flag]);
    if (given.length > 1) throw new ControlFailure("invalid_input", "Give one of --never, --at-threshold, --for-everything, --on and --off.", 2);
    const threshold = flags.threshold; const agent = flags.agent;
    if (threshold !== undefined && !/^\d+$/.test(String(threshold))) throw new ControlFailure("invalid_input", "--threshold takes a whole-number percent from 1 to 100.", 2);
    // `--agent` names whose threshold `--threshold` sets, installed or not (Kiln Accounts and Usage, "Command line").
    if (agent !== undefined && threshold === undefined) throw new ControlFailure("invalid_input", "--agent goes with --threshold: give the percent to set for that agent.", 2);
    if (agent !== undefined && !THRESHOLD_AGENTS.includes(agent as AgentId)) throw new ControlFailure("invalid_input", `--agent takes ${AGENT_FLAG_VALUES}.`, 2);
    if (!given.length && threshold === undefined) throw new ControlFailure("invalid_input", "Give --never, --at-threshold, --for-everything or --threshold.", 2);
    const percent = threshold === undefined ? {} : agent === undefined ? { threshold: Number(threshold) } : { thresholds: { [agent as AgentId]: Number(threshold) } };
    return { fallback: { ...(given.length ? { use: USE_FLAGS[given[0]!] } : {}), ...percent } };
  }
  const row = flags.row;
  // The row the Preflight and Pull request rows replaced (Kiln Preflight and Pull Request Models AC-SPLIT-02).
  if (row === "preflight-pr") throw new ControlFailure("removed_command", REMOVED_PREFLIGHT_PR_ROW, 2);
  if (typeof row !== "string" || !DEFAULTS_ROWS.includes(rowOfFlag(row))) throw new ControlFailure("invalid_input", "--row takes demanding, standard, mechanical, audits, preflight, pull-request, requirements or refining-design.", 2);
  const first = sideFlags(flags, "first"); const fallback = sideFlags(flags, "fallback");
  const fallback2 = sideFlags(flags, "fallback-2");
  const remove = flags["remove-fallback"];
  if (remove !== undefined && remove !== "1" && remove !== "2" && remove !== "all") throw new ControlFailure("invalid_input", "--remove-fallback takes 1, 2 or all.", 2);
  if (remove === "all" && (fallback || fallback2)) throw new ControlFailure("invalid_input", "Remove all fallbacks or set a fallback position.", 2);
  if (!first && !fallback && !fallback2 && !remove) throw new ControlFailure("invalid_input", "Give the first choice, the fallback or both: --first-agent with --first-model, or --fallback-agent with --fallback-model.", 2);
  return { rows: { [rowOfFlag(row)]: { ...(first ? { first } : {}), ...(fallback ? { fallback } : {}), ...(fallback2 ? { fallback2 } : {}), ...(remove === "all" ? { fallbacks: [] } : remove ? { removeFallback: remove === "1" ? 1 : 2 } : {}) } } };
}

/**
 * Kiln's record of the PRD `--prd` names, which holds its own settings: the limit the page has,
 * since a PRD has a record only once Kiln has opened it (Kiln Model Modes, "Command line").
 */
async function recordedPrd(path: string, cwd: string, env: NodeJS.ProcessEnv): Promise<SavedWork> {
  try { return await targetWork(path, cwd, env); }
  catch (error) {
    if (error instanceof ControlFailure && error.code === "target_not_found") throw new ControlFailure("target_not_found", "Kiln has no record of this PRD, so it has no settings of its own to read or save. Open it once with kiln run <PRD-path>.", 2);
    throw error;
  }
}

/** What a `--prd` save says when it left the PRD following the defaults (Kiln Accounts and Usage AC-VIEW-07). */
const FOLLOWS_TEXT: Record<Followed, string> = {
  again: "Saved. This PRD's settings now match Model defaults, so it follows the defaults again.",
  still: "Saved. This PRD's settings match Model defaults, so it still follows the defaults.",
};

/** What one PRD's live controller saves for a command, as the page sends it. */
export type ControllerSaveBody = { save: { target: "this_prd"; changes: SettingsChange } } | { useDefaults: true } | { saveAsDefaults: true; revision: string };
/** Sends a save for one PRD to that PRD's live controller, which runs the page's save, and returns its result; undefined when no Kiln is running for the PRD and the save may be made without one. */
export type ControllerSave = (work: SavedWork, body: ControllerSaveBody) => Promise<Result | undefined>;

/**
 * Runs a `kiln model-defaults` command and returns its result with the text that leads it.
 * Without `--prd` it reads or changes Model defaults and no PRD's own settings; with it, the
 * settings in force for that PRD, saving for that PRD only, which gives it settings of its own
 * when it has none and removes them when they come to match Model defaults.
 *
 * A `--prd` save that names the first choice of Preflight, Audits or Final pull request (`set
 * --row audits` with a first choice, or `restore`) while the PRD's saved record holds a choice made
 * on the plan for it goes to `controllerSave`, since only a running Kiln changes a PRD's record
 * (AC-MODELS-03; Kiln Follow Your Run UI AC-PLAN-02). `use-defaults` and `save-as-defaults` go there
 * too while Kiln is running for the PRD, so the rows that can't change keep what they ran with
 * (AC-DEFAULTS-02). A row whose work is over is refused, as the
 * PRD's Models tab refuses it.
 *
 *   await modelDefaultsCommand(parseCommand(["model-defaults", "fallback", "--for-everything", "--prd", "docs/prds/returns"]), env, cwd, controllerSave)
 *   // { answer: { ok: true, source: "prd", data: { rows: …, fallback: { use: "everything", thresholds: { claude_code: { percent: 95, set: false }, … }, threshold: 95, enabled: true }, … } }, lead: "Models for Returns: this PRD has its own settings. …" }
 */
export async function modelDefaultsCommand(parsed: ParsedCommand, env: NodeJS.ProcessEnv, cwd: string, controllerSave: ControllerSave): Promise<{ answer: Result; lead?: string }> {
  const [, sub] = parsed.contract.path;
  const prdFlag = typeof parsed.flags.prd === "string" ? parsed.flags.prd : undefined;
  // The flags are read before anything is looked up, so a malformed command changes nothing and reads nothing.
  const asked = sub && sub !== "use-defaults" && sub !== "save-as-defaults" ? changeOf(parsed) : undefined;
  const work = prdFlag === undefined ? undefined : await recordedPrd(prdFlag, cwd, env);
  const paths: SettingsPaths = { defaultsPath: modelDefaultsPath(env), ...(work ? { settingsPath: prdSettingsPath(work.directory) } : {}) };
  const current = settingsInForce(paths).read;
  const settingsAsked = asked && !("remember" in asked) && !("forget" in asked) ? asked : undefined;
  const choices = [settingsAsked?.oneModel, ...Object.values(settingsAsked?.rows ?? {}).flatMap(row => [row.first, row.fallback, row.fallback2, ...row.fallbacks ?? []]), ...(asked && "remember" in asked ? [asked.remember.choice] : [])];
  if (current.ok) choices.push(current.defaults.oneModel, ...Object.values(current.defaults.rows).flatMap(row => [row.first, ...row.fallbacks]));
  // Remembered skill choices live in Model defaults even when a PRD has its own settings, and the view lists them.
  const remembered = readModelDefaults(paths.defaultsPath);
  if (remembered.ok) choices.push(...Object.values(remembered.defaults.skills));
  // A save as the defaults compares the PRD's choices with the saved ones, so it needs what both name.
  if (remembered.ok && sub === "save-as-defaults") choices.push(remembered.defaults.oneModel, ...Object.values(remembered.defaults.rows).flatMap(row => [row.first, ...row.fallbacks]));
  const { lists, agents } = await readAgents(env, cwd, choices.flatMap(value => { const choice = cursorChoice(value); return choice ? [choice] : []; }), choices.some(value => value?.agentId === "antigravity"));
  const context = { ...(work ? { prd: work.record.prdDirectory ? featureNameFor(basename(work.record.prdDirectory)) : work.record.featureName } : {}), lists, agents };
  const facts = (path: string) => ({ path, ...(work ? { prd_path: work.canonical } : {}) });
  /** A refusal as the command reports it: a file that can't be read names its one allowed write as the next step. */
  const refused = (refusal: Refusal): { answer: Result } => {
    // A save with --prd goes to the PRD's own settings, so that is the file a refused save was for.
    if (refusal.code === "setting_fixed" || refusal.code === "nothing_to_save") return { answer: result(facts(paths.settingsPath ?? paths.defaultsPath), [errorFact(refusal.code, refusal.reason)]) };
    if (refusal.status !== 409) return { answer: result({ ...facts(paths.settingsPath ?? paths.defaultsPath), ...(refusal.committed ? { committed: true, transactionId: refusal.transactionId } : {}) }, [errorFact(refusal.status === 500 ? "state_unavailable" : "invalid_input", refusal.reason)]) };
    const next = !refusal.canRestore ? null : refusal.source === "prd" ? ["kiln", "model-defaults", "use-defaults", "--prd", work!.canonical] : ["kiln", "model-defaults", "restore"];
    return { answer: result({ ...facts(refusal.path ?? paths.defaultsPath), source: refusal.source, can_restore: refusal.canRestore }, [errorFact("state_unavailable", refusal.reason, next)]) };
  };

  let notice: string | undefined;
  let follows: Followed | undefined;
  const processRan = (key: string) => (work?.record.phases[key]?.sessionIds ?? []).some(id => readSessionRecord(work!.directory, key, id)?.runs.some(run => run.pid !== undefined));
  const fixed = work ? recordedFixedRows(work.record, processRan, earlierRequirements(work.record, summary => readExecution(work.directory, summary).record)) : {};
  /** Why the PRD can't follow the defaults with no Kiln running: a row that can't change would show another choice than its work's, which only the PRD's record can keep. */
  const rowsNeedKiln = (saving: boolean): { answer: Result } | undefined => {
    const own = settingsInForce(paths);
    if (own.source !== "prd" || !own.read.ok || !remembered.ok) return undefined;
    const rows = rowsChangedByFollowing(own.read.defaults, remembered.defaults, lists, fixed, saving);
    if (!rows.length) return undefined;
    return { answer: result(facts(paths.settingsPath!), [errorFact("controller_unreachable", `${rows.map(row => ROW_NAMES[row]).join(" and ")} can't be changed now, and only this PRD's running Kiln can keep what ${rows.length === 1 ? "it shows" : "they show"} when the PRD follows the defaults. Start Kiln for it, then run the command again. Nothing changed.`, ["kiln", "run", work!.canonical])]) };
  };
  const newPhases = work && newPhasesStanding(work.record, processRan);
  if (work && newPhases === "accepted" && settingsInForce(paths).read.ok && (sub === "save-as-defaults" || sub === "use-defaults")) return refused({ ok: false, status: 409, code: "nothing_to_save", reason: NEW_PHASES_ON_THESE });
  if (work && settingsAsked && entriesGivenUp(settingsAsked, work.record.settings?.modelChoices, fixed).length) {
    const sent = (await controllerSave(work, { save: { target: "this_prd", changes: settingsAsked } }))!;
    if (!sent.ok) return { answer: sent };
    const saved = (sent.data as { saved?: { followsAgain?: true }; follows?: boolean } | undefined);
    follows = saved?.saved?.followsAgain ? "again" : saved?.follows ? "still" : undefined;
  } else if (work && sub === "save-as-defaults") {
    // The page's Save as my defaults, which it no longer has once the build is over (Kiln Follow Your Run UI AC-DEFAULTS-02). A finished run that is working again has it again.
    if (work.record.completedAt && !newPhases && !worksAgain(work.record)) return refused({ ok: false, status: 409, code: "nothing_to_save", reason: "The build is over, so these models can no longer be saved as your defaults." });
    const sent = await controllerSave(work, { saveAsDefaults: true, revision: settingsRevision(paths) });
    if (sent && !sent.ok) return sent.source === undefined ? { answer: sent } : refused({ ok: false, status: 409, source: sent.source as "prd" | "defaults", path: sent.path as string, canRestore: sent.can_restore === true, reason: sent.errors[0]!.message });
    if (sent) follows = "again";
    else {
      const needsKiln = rowsNeedKiln(true);
      if (needsKiln) return needsKiln;
      const saved = saveAsDefaults(paths, lists, fixed);
      if (!saved.ok) return refused(saved);
      follows = saved.follows;
    }
  } else if (work && sub === "use-defaults") {
    // A file that can't be read is reported below as this command found it, whichever Kiln tried.
    const sent = await controllerSave(work, { useDefaults: true });
    if (sent && !sent.ok && sent.source === undefined) return { answer: sent };
    if (!sent) {
      const needsKiln = rowsNeedKiln(false);
      if (needsKiln) return needsKiln;
      const used = useDefaults(paths);
      if (!used.ok) return refused(used);
    }
  } else if (asked && ("remember" in asked || "forget" in asked)) {
    const saved = editSkillChoice(paths.defaultsPath, asked, lists);
    if (!saved.ok) return refused(saved);
  } else if (asked) {
    // A change goes with what the page shows under the choice it changes: the one model with the mode, the threshold with the threshold setting.
    const saved = saveSettings(paths, work ? "this_prd" : "every_prd", asked, lists, undefined, true, fixed);
    if (!saved.ok) return refused(saved);
    notice = saved.notice;
    follows = saved.follows;
  }
  const view = settingsView(paths, context);
  if (!view.ok) return refused(view);
  const path = view.view.source === "prd" ? paths.settingsPath! : paths.defaultsPath;
  return { answer: result({ ...facts(path), source: view.view.source, data: view.view, ...(notice ? { notice } : {}) }), lead: [notice, follows && FOLLOWS_TEXT[follows], modelDefaultsText(view.view)].filter(Boolean).join("\n") };
}
