// One PRD's Models tab (Kiln Follow Your Run UI AC-MODELS-01 to 05, AC-DEFAULTS-01 to 03; technical
// design "Models" and "The Person's Defaults"): the models in force for it, which of its rows are
// over and what they ran with, and whether it follows the person's saved models. The engine holds
// one and gives it the facts; the settings files are written by the shared save.

import type { AgentId } from "../state/agent-ids.js";
import type { PrdRecord } from "../state/records.js";
import { modelModeOf, oneModelOf, readModelDefaults, settingsRevision, type FallbackUse, type ModelMode, type SettingsInForce, type SettingsPaths } from "../models/model-defaults.js";
import { agentFamilies, choiceSide, followAgain, rowStarts, settingsValuesView, type DefaultsSideView, type ModelDefaultsView, type RowStarts, type SettingsValuesView, type SettingsViewContext } from "../models/model-defaults-edit.js";
import { differentModels, namedProviders, type FixedRows } from "../models/model-differences.js";
import { DEFAULTS_ROWS, type DefaultsRow } from "../models/model-rows.js";
import { startChoice, type ModelList } from "../models/resolver.js";
import { carriedRowsOver, rowsOver, savedRowsOver, type ChoicesInForce, type ModelRowsOver } from "../models/rows-over.js";
import { everyThreshold, THRESHOLD_AGENTS } from "../models/thresholds.js";
import { keyOf as preflightKeyOf, latestPreflight, unfinishedPreflight } from "./preflight.js";
import { mergeOffer } from "./delivery-reading.js";
import { designBefore, newPhasesStanding, requirementsStanding } from "./setting-moments.js";
import { LAUNCHING, mergeFixed, NEW_PHASES_ACCEPTED, type SettingMoments, type TabStanding } from "./setting-rows.js";

type Lists = Partial<Record<AgentId, ModelList>>;

type EarlierRequirements = { designBefore: boolean } | undefined;

/** What the tab needs from the engine that holds the PRD's record. */
export interface ModelsTabHost {
  record: PrdRecord;
  paths: Required<SettingsPaths>;
  moments(): SettingMoments;
  /** The settings in force for the PRD, with the mode this computer is on. */
  inForce(): SettingsInForce;
  lists(): Lists;
  agents(): SettingsViewContext["agents"];
  claudeCodeInstalled(): boolean;
  /** Going on in this run would run another preflight, so the one that ran isn't the last; what the Folder missing page has chosen aside. */
  preflightAhead(): boolean;
  /** Start on the Folder missing page would start the run over from the base branch, preflight included. */
  startsOver(): boolean;
  /** What an earlier run of Kiln's says of the requirements it ran, for a run with none of its own (`earlierRequirements`). */
  earlierRequirements(): EarlierRequirements;
  /** No installed agent's method has a build preflight, so none can run. */
  noBuildPreflight(): boolean;
}

/** One kind of work as the table draws it: its choices, and why it can't be changed once it is over. */
export interface ModelsRowView { first: DefaultsSideView; fallbacks: DefaultsSideView[]; canChange: boolean; reason?: string }

/** The table every page that picks models draws (`Snapshot.modelsTab`, and Model defaults from its own answer). */
export interface ModelsTableView {
  mode: ModelMode;
  oneModel: DefaultsSideView;
  rows: Record<DefaultsRow, ModelsRowView>;
  use: FallbackUse;
  /** Each provider a shown choice names, with the percentage it counts as near its limit at. */
  marks: { agentId: AgentId; percent: number }[];
  /** How models are picked can change until every row is over. */
  canChange: boolean;
}

export interface ModelsTabView extends TabStanding {
  /** A save as the defaults names the one its page showed. */
  revision: string;
  /** How many choices are this PRD's own, as the tab's line counts them (Kiln Follow Your Run UI AC-START-04). */
  changes?: number;
  /** Absent while the models in force can't be read. */
  table?: ModelsTableView;
  /** What the editors offer, from `tabAgents`. */
  agents: ModelDefaultsView["agents"];
  starts: RowStarts;
  /** The file that can't be read, and whether its one write is allowed: going back to the defaults over this PRD's own, restoring Kiln's over the defaults. */
  unreadable?: { source: "defaults" | "prd"; path: string; reason: string; canReplace: boolean };
}

/** A settings file's values as the table draws them, every row open: Model defaults, and a tab with nothing over. */
export function modelsTable(values: SettingsValuesView, named: readonly AgentId[] = shownProviders(values)): ModelsTableView {
  return {
    mode: values.mode, oneModel: values.oneModel, use: values.fallback.use,
    rows: Object.fromEntries(DEFAULTS_ROWS.map(row => [row, { first: values.rows[row].first, fallbacks: values.rows[row].fallbacks, canChange: true }])) as ModelsTableView["rows"],
    marks: named.map(agentId => ({ agentId, percent: values.fallback.thresholds[agentId].percent })), canChange: true,
  };
}

/**
 * What the tab's editors offer of each agent. Cursor CLI's catalog is long and the snapshot already
 * has it under `agents`, so here it is left out, and the page fills it in from there (`withCursorModels`).
 */
export function tabAgents(agents: SettingsViewContext["agents"], lists: Lists): ModelDefaultsView["agents"] {
  return agents.map(agent => ({ ...agentFamilies(agent, lists), ...(agent.agentId === "cursor" ? { families: [] } : {}) }));
}

/** The providers the shown choices name, whose marks the table shows. */
function shownProviders(values: SettingsValuesView): AgentId[] {
  const named = new Set(DEFAULTS_ROWS.flatMap(row => [values.rows[row].first, ...values.rows[row].fallbacks]).map(side => side.agentId));
  return THRESHOLD_AGENTS.filter(agentId => named.has(agentId));
}

type RowMoments = Pick<SettingMoments, "runStarted" | "requirements" | "buildOver" | "mergeStarted" | "merged" | "newPhases" | "launching">;

/** What the rows' words are read from. */
type ReasonFacts = Pick<RowMoments, "requirements" | "merged"> & { /** The design was refined before Kiln's run, which ran later stages alone. */ designBefore: boolean };

/** The rows that are over and what each says for it, in the table's words (AC-MODELS-04). */
function overReasons(over: readonly DefaultsRow[], facts: ReasonFacts): Partial<Record<DefaultsRow, string>> {
  const requirements = facts.requirements.before && !facts.requirements.byKiln ? "Done before Kiln" : "Done";
  return Object.fromEntries(over.map(row => [row, row === "refining_design" && facts.designBefore ? "Done before Kiln" : row === "requirements" || row === "refining_design" ? requirements : row === "pull_request" && !facts.merged ? "Running now" : "Done"]));
}

/** What each row says while finished work's new phases are offered, or once they were accepted. */
function offerReasons(newPhases: NonNullable<RowMoments["newPhases"]>, facts: ReasonFacts): Partial<Record<DefaultsRow, string>> {
  const requirements = overReasons(["requirements", "refining_design"], facts);
  return newPhases === "offered" ? requirements : Object.fromEntries(DEFAULTS_ROWS.map(row => [row, requirements[row] ?? NEW_PHASES_ACCEPTED]));
}

/** The rows a launch under way would close, held meanwhile: a change made now wouldn't reach the session being started. */
function launchReasons(launching: RowMoments["launching"]): Partial<Record<DefaultsRow, string>> {
  const closing = !launching ? [] : rowsOver({ requirementsOver: false, preflightOver: launching === "pull_request", buildOver: launching === "pull_request", mergeStarted: launching === "merge" });
  return Object.fromEntries(closing.map(row => [row, LAUNCHING[launching!]]));
}

/** The rows with a reason, each with the choices saved when it was over. New phases use the choices in force, so theirs are only what the requirements ran with. */
function fixedRows(reasons: Partial<Record<DefaultsRow, string>>, kept: ModelRowsOver | undefined, newPhases: RowMoments["newPhases"]): FixedRows {
  const saved = newPhases ? carriedRowsOver(kept) : kept;
  return Object.fromEntries(DEFAULTS_ROWS.flatMap(row => {
    const reason = reasons[row]; const over = saved?.rows[row];
    return reason === undefined ? [] : [[row, { reason, ...(over ? { first: over.first, fallbacks: over.fallbacks } : {}) }]];
  }));
}

/**
 * What a PRD's saved record alone says can't change, for a command that reads it with no Kiln
 * running: the rows the last save kept as over, and what an offer of new phases makes of them.
 * `earlier` is what `earlierRequirements` read of the runs before it.
 */
export function recordedFixedRows(record: PrdRecord, processRan: (key: string) => boolean, earlier: EarlierRequirements): FixedRows {
  const requirements = requirementsStanding(record, undefined, { byKiln: !!earlier });
  const merged = record.completedAt !== undefined && ["all_merged", "nothing"].includes(mergeOffer(record).kind);
  const facts = { requirements, merged, designBefore: earlier?.designBefore ?? designBefore(record) };
  const newPhases = newPhasesStanding(record, processRan);
  if (newPhases) return fixedRows(offerReasons(newPhases, facts), record.modelRowsOver, newPhases);
  const over = record.startedAt === undefined ? record.requirements ? [] : ["requirements" as const, "refining_design" as const] : DEFAULTS_ROWS.filter(row => record.modelRowsOver?.rows[row]);
  return fixedRows(overReasons(over, facts), record.modelRowsOver, undefined);
}

/** Why the PRD can't go back to the defaults, or make its models the defaults, once new phases were accepted: they run on what the tab shows (AC-DEFAULTS-02). */
export const NEW_PHASES_ON_THESE = "The new phases start on these models, so they can't be saved as your defaults or go back to them until the new phases have started.";

export class ModelsTab {
  constructor(private readonly host: ModelsTabHost) {}

  /** The rows no work that can still run would use, new phases aside. */
  private over(moments: RowMoments): DefaultsRow[] {
    const { record } = this.host;
    const latest = latestPreflight(record);
    const requirementsOver = !record.requirements || record.requirements.phase === "closed";
    const done = !!latest && !!record.phases[preflightKeyOf(latest)]?.doneAt;
    const never = moments.runStarted && requirementsOver && this.host.noBuildPreflight();
    return rowsOver({ requirementsOver, buildOver: moments.buildOver, preflightOver: !unfinishedPreflight(record) && (never || (done || moments.buildOver) && !this.host.preflightAhead()), mergeStarted: moments.mergeStarted });
  }

  /** The rows that are over as the page shows them: Start from the base branch on the Folder missing page is a new run, which only the requirements are behind. */
  private overHere(moments: RowMoments): DefaultsRow[] {
    const over = this.over(moments);
    return this.host.startsOver() ? over.filter(row => row === "requirements" || row === "refining_design") : over;
  }

  /** The rows that can't change now, each with why and what it ran with. */
  fixed(moments: RowMoments = this.host.moments()): FixedRows {
    const facts = { ...moments, designBefore: this.host.earlierRequirements()?.designBefore ?? designBefore(this.host.record) };
    const reasons = moments.newPhases ? offerReasons(moments.newPhases, facts) : { ...launchReasons(moments.launching), ...overReasons(this.overHere(moments), facts) };
    return fixedRows(reasons, this.host.record.modelRowsOver, moments.newPhases);
  }

  private choicesInForce(): ChoicesInForce | undefined {
    const { read } = this.host.inForce();
    if (!read.ok) return undefined;
    const { defaults } = read; const start = startChoice(this.host.lists());
    return {
      mode: modelModeOf(defaults, start), oneModel: oneModelOf(defaults, this.host.claudeCodeInstalled(), start), use: defaults.fallback.use, thresholds: everyThreshold(defaults.fallback.thresholds),
      rows: Object.fromEntries(DEFAULTS_ROWS.map(row => [row, { first: defaults.rows[row].first, fallbacks: defaults.rows[row].fallbacks }])) as ChoicesInForce["rows"],
    };
  }

  /**
   * Keeps the choices of each row that came to be over with the PRD's record, which the caller is
   * saving, and drops those of one that opened again. Answers whether a row became over, when the
   * PRD may come to follow the defaults again. The ones of a finished run stay while it offers new
   * phases, and models that can't be read are kept once they can.
   */
  keepRowsOver(now: string): boolean {
    const { record } = this.host;
    if (record.startedAt === undefined) return false;
    const moments = this.host.moments();
    if (moments.newPhases) return false;
    const kept = record.modelRowsOver?.rows ?? {};
    const closed = this.over(moments);
    // What `holdLaunching` kept stays while that launch is under way.
    const over = DEFAULTS_ROWS.filter(row => closed.includes(row) || kept[row] && launchReasons(moments.launching)[row]);
    // One whose session has run since is over now, though its choices were kept before (AC-DEFAULTS-03).
    const ran = closed.filter(row => kept[row]?.launching);
    for (const row of ran) delete kept[row]!.launching;
    if (over.length === Object.keys(kept).length && over.every(row => kept[row])) return ran.length > 0;
    const inForce = this.choicesInForce();
    if (!inForce) return ran.length > 0;
    const next = savedRowsOver(record.modelRowsOver, over, inForce, now);
    if (next) record.modelRowsOver = next; else delete record.modelRowsOver;
    return ran.length > 0 || over.some(row => !kept[row]);
  }

  /**
   * Keeps the choices of the rows a launch under way holds, before the models in force change under
   * them, so each goes on showing what its work ran with (AC-DEFAULTS-02). Answers whether it kept
   * any, for the caller to save. A launch that ends before its session runs opens them again.
   * `followsNext`: the PRD is about to follow the defaults, so every other row that can't change and
   * has no kept choice is kept too, as requirements done by hand have none before Start.
   */
  holdLaunching(now: string, followsNext = false): boolean {
    const { record } = this.host;
    const moments = this.host.moments();
    const launched = Object.keys(launchReasons(moments.launching)) as DefaultsRow[];
    const held = followsNext ? DEFAULTS_ROWS.filter(row => launched.includes(row) || this.fixed(moments)[row]) : launched;
    const kept = record.modelRowsOver?.rows ?? {};
    const inForce = held.some(row => !kept[row]) ? this.choicesInForce() : undefined;
    if (!inForce) return false;
    record.modelRowsOver = savedRowsOver(record.modelRowsOver, DEFAULTS_ROWS.filter(row => kept[row] || held.includes(row)), inForce, now)!;
    for (const row of launched) if (!kept[row]) record.modelRowsOver.rows[row]!.launching = true;
    return true;
  }

  /** Has the PRD follow the defaults again once nothing on the tab counts as different. */
  followAgain(): boolean { return followAgain(this.host.paths, this.host.lists(), this.fixed()); }

  view(): ModelsTabView {
    const { record, paths } = this.host;
    const lists = this.host.lists();
    const moments = this.host.moments();
    const closed = moments.pullRequestOpen && moments.newPhases !== "offered";
    const common = { revision: settingsRevision(paths), agents: tabAgents(this.host.agents(), lists), starts: rowStarts(lists) };
    const standing = (own: boolean, different: boolean): TabStanding => {
      const buttons = different && !closed;
      return { standing: closed ? "closed" : own ? "own" : "defaults", mergeStarted: mergeFixed(moments), canSave: buttons, canGoBack: buttons };
    };
    const inForce = this.host.inForce();
    if (!inForce.read.ok) return { ...standing(inForce.source === "prd", false), ...common, unreadable: { source: inForce.source, path: inForce.read.path, reason: inForce.read.reason, canReplace: inForce.read.canRestore } };
    const own = inForce.read.defaults;
    const saved = inForce.source === "prd" ? readModelDefaults(paths.defaultsPath) : inForce.read;
    const fixed = this.fixed(moments);
    const changes = inForce.source === "prd" && saved.ok ? differentModels(own, saved.defaults, lists, fixed).length : 0;
    const different = changes > 0 || inForce.source === "prd" && !saved.ok;
    const values = settingsValuesView(own, lists, this.host.claudeCodeInstalled(), startChoice(lists));
    const named = namedProviders(own, fixed);
    const table = modelsTable(values, named);
    for (const row of DEFAULTS_ROWS) {
      const one = fixed[row];
      if (one) table.rows[row] = { ...(one.first ? { first: choiceSide(one.first, true, lists), fallbacks: (one.fallbacks ?? []).map(choice => choiceSide(choice, true, lists)) } : this.shown(row, table)), canChange: false, reason: one.reason };
    }
    if (DEFAULTS_ROWS.every(row => fixed[row])) {
      table.canChange = false;
      const all = record.modelRowsOver?.all;
      if (all && !moments.newPhases) Object.assign(table, { mode: all.mode, oneModel: choiceSide(all.oneModel, true, lists), use: all.use, marks: named.map(agentId => ({ agentId, percent: everyThreshold(all.thresholds)[agentId] })) });
    }
    return { ...standing(different, different && saved.ok), ...common, ...(changes ? { changes } : {}), table, ...(inForce.source === "prd" && !saved.ok ? { unreadable: { source: "defaults" as const, path: saved.path, reason: saved.reason, canReplace: saved.canRestore } } : {}) };
  }

  /** What a row that is over shows until Start saves it: the choice in force for its work. */
  private shown(row: DefaultsRow, table: ModelsTableView): Pick<ModelsRowView, "first" | "fallbacks"> {
    return table.mode === "one_model" ? { first: table.oneModel, fallbacks: [] } : { first: table.rows[row].first, fallbacks: table.rows[row].fallbacks };
  }
}
