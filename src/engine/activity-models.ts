// Each activity's tier and model choice as the plan rows, the card, the launch and `kiln status`
// see them (Kiln Phase Model Tiers, technical design "Resolving a Choice" and "When an Activity
// Starts"). Every row and every launch asks here, so they can't disagree.

import { toDecisionChoice } from "../models/ordered-route.js";
import type { AuditPick, AuditRunOn } from "../audit/contracts.js";
import type { PlanRanOn } from "../requirements/plan.js";
import type { CursorParameters } from "../models/cursor-choice.js";
import type { Tier } from "../plan/phase-document.js";
import { defaultsRowFor, resolveModel, resolveNotStarted, fallbackFor, startChoice, type ActivityChoice, type ChoiceSource, type ModelList, type ResolvedChoice } from "../models/resolver.js";
import { ROW_NAMES, onThisComputer, readModelDefaults, settingsInForce, type DefaultsRow, type ModelDefaults, type SettingsInForce } from "../models/model-defaults.js";
import { AGENT_NAMES, PR_PHASE_KEY, type AgentId, type PrdRecord, type RecordedPlanPhase, type SessionRecord } from "../state/records.js";
import { activityKeyKind, isAfterDeliveryKey, isAuditKey, isPhaseKey, isPreflightKey } from "../state/activity-keys.js";
import { startingSession } from "../models/start-line.js";
import { effectiveRecordedClosed } from "./waivers.js";
import { requirement } from "../agents/tooling-minimums.js";
import { ANTIGRAVITY_MINIMUM, ANTIGRAVITY_SIGN_IN_REMEDY } from "../agents/antigravity-models.js";

/** The key a planned row resolves its choice under: an audit key with no facts, so the Audits choice (AC-OTHER-01). */
export const PLANNED_AUDITS_KEY = "audit-planned";
/** The key the planned Preflight row resolves its choice under: a preflight key with no facts, so the Preflight choice (Kiln Preflight and Pull Request Models AC-SPLIT-01). */
export const PLANNED_PREFLIGHT_KEY = "preflight-planned";

/** Why an agent is needed (Kiln Phase Model Tiers, "Agents"): the plan rows that run on it, and whether only a fallback names it. */
export interface AgentNeed { activities: string[]; fallbackOnly: boolean }

/** What a person does about an agent that isn't installed: today's Codex message, and Claude Code's. */
export function installRemedy(agentId: AgentId): string {
  if (agentId === "cursor") return "Install the Grok Build command (agent) on PATH and sign in with agent login, then press Refresh in the Accounts card.";
  if (agentId === "antigravity") return `Antigravity is not on PATH. Install Antigravity ${ANTIGRAVITY_MINIMUM} or newer, sign in with agy login, then press Refresh in the Accounts card.`;
  return agentId === "codex" ? `Codex is not on PATH. Install ${requirement("codex")} and sign in with codex login.` : `Claude Code is not on PATH. Install ${requirement("claudeCode")} and sign in.`;
}

/** What a person does about an installed agent that isn't signed in. */
export function signInRemedy(agentId: AgentId): string {
  if (agentId === "antigravity") return ANTIGRAVITY_SIGN_IN_REMEDY;
  const command = agentId === "cursor" ? "agent login" : agentId === "codex" ? "codex login" : "claude auth login";
  return `Run \`${command}\` in a terminal, then press Refresh in the Accounts card.`;
}

/** "Phase 1", "Phase 1 and the test audit", "Phase 1, Phase 2 and the test audit". */
export function listWords(words: string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** What a phase row's tag says (AC-TIER-02). */
export interface TierView { value: Tier | "not_rated"; reason?: string }

/** A model choice as a row shows it (technical design, "Snapshot"). */
export interface ChoiceView { parameters?: CursorParameters; launchSpec?: string; agentId: AgentId; agent: string; model: string; modelName: string; effort?: string }

/** One of an activity's choices in order, and where it stands before the activity starts (Kiln Home Status and Navigation AC-BILL-05). Slot 0 is the first choice. */
export interface ChoiceStandingView { slot: number; choice: ChoiceView; standing: "used" | "alternative" | "skipped"; why?: string }

/** A row's `model` (AC-PICK-02). */
export interface ModelView {
  state: "will_run_on" | "running_on" | "ran_on" | "none_recorded";
  choice?: ChoiceView;
  /** An activity that hasn't started: its first choice and its fallbacks in order, each used, an alternative or skipped, and why (AC-BILL-05). */
  choices?: ChoiceStandingView[];
  /** The row of the Models tab this work runs on, while it hasn't started: what a provider picked in its Change starts on (Kiln Follow Your Run UI AC-PLAN-02). */
  row?: DefaultsRow;
  from?: ChoiceSource;
  claudeCodeMissing?: true;
  substituteSlot?: number;
  savedPrimary?: import("../models/model-defaults.js").FamilyChoice;
  forecastAt?: string | undefined;
  /** A choice that can't be used, known before launch (AC-PICK-06). */
  problem?: string;
  /** Where Change is offered (AC-PICK-03, AC-OTHER-01): whether it is available now, and why not. */
  change?: { available: boolean; reason?: string };
  /** Where Use the default is offered: the row's choice is Changed by you. */
  useDefault?: true;
  /**
   * The launch decision a session of it ran on, when a limit read at or above the threshold
   * (AC-FALLBACK-03); or, while the fallback is used for everything, that this row's choice is its
   * fallback, from the resolver before any launch (AC-WHEN-03).
   */
  fallback?: FallbackView;
  /** The fallback is used for everything and the activity has none, so it runs on its own choice (AC-WHEN-02). */
  noFallback?: true;
  /** The heads-up (AC-FALLBACK-04): the next activity would launch on this fallback on the latest readings. */
  forecast?: { observedAt?: string; slot?: number | undefined; skipped?: string[] | undefined; choice: ChoiceView; limit: LimitView; threshold: number };
}

/** A decision's recorded limit as a row shows it: the agent's name, the window or block, its percent. */
export interface LimitView { agent: string; label: string; percent?: number }

/** `model.fallback` (technical design, "Snapshot"): `limit` and `threshold` are absent when `forEverything` is set. */
export interface FallbackView { slot?: number; skipped?: string[]; used: boolean; forEverything?: true; limit?: LimitView; threshold?: number; first?: ChoiceView; reason?: string; /** Where the first choice came from: the settings in force, the one model, or a change for this PRD. */ from?: ChoiceSource }

type SavedFallback = NonNullable<NonNullable<SessionRecord["launch"]>["fallback"]>;

/** A recorded agent, model and effort as a row names it. */
export function choiceView(choice: { parameters?: CursorParameters; launchSpec?: string; agentId: AgentId; model: string; modelName: string; effort?: string | undefined }): ChoiceView {
  return { ...(choice.parameters ? { parameters: choice.parameters } : {}), ...(choice.launchSpec ? { launchSpec: choice.launchSpec } : {}), agentId: choice.agentId, agent: AGENT_NAMES[choice.agentId], model: choice.model, modelName: choice.modelName, ...(choice.effort ? { effort: choice.effort } : {}) };
}

/** A saved decision as the row, card and phase detail show it. */
export function fallbackView(saved: SavedFallback, from?: ChoiceSource): FallbackView {
  return {
    ...(from ? { from } : {}),
    used: saved.used,
    ...(saved.slot ? { slot: saved.slot } : {}),
    ...(saved.skipped?.length ? { skipped: saved.skipped } : {}),
    ...(saved.forEverything ? { forEverything: true as const } : {}),
    ...(saved.limit ? { limit: limitView(saved.limit) } : {}),
    ...(saved.threshold === undefined ? {} : { threshold: saved.threshold }),
    ...(saved.first ? { first: choiceView(saved.first) } : {}),
    ...(saved.reason ? { reason: saved.reason } : {}),
  };
}

/** Why a launch ran, or would have run, where it did: its fallback facts and Codex standing in for a missing Claude Code (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04, AC-MODEL-06). */
export type LaunchDecisionView = Pick<ModelView, "fallback" | "claudeCodeMissing" | "substituteSlot" | "savedPrimary"> & {
  /** The launch was held or stopped before its session ran, so nothing started on it. */
  unlaunched?: true;
};

/** A launch's saved decision as a row and phase detail show it; nothing when it simply ran on its first choice. */
export function launchDecisionView(launch: SessionRecord["launch"]): LaunchDecisionView | undefined {
  if (!launch || (!launch.fallback && !launch.claudeCodeMissing)) return undefined;
  return {
    ...(launch.fallback ? { fallback: fallbackView(launch.fallback, launch.from) } : {}),
    ...(launch.claudeCodeMissing ? { claudeCodeMissing: true as const } : {}),
    ...(launch.substituteSlot ? { substituteSlot: launch.substituteSlot } : {}),
    ...(launch.savedPrimary ? { savedPrimary: launch.savedPrimary } : {}),
  };
}

/** What a plan read ran on, as the run's plan and the home screen show it (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-06, AC-ROUTE-04). */
export interface PlanReadRoute extends LaunchDecisionView { ranOnAgent?: string; ranOn?: ChoiceView }

/** A read's saved decision as both screens show it; nothing for a plan an earlier Kiln saved without one. */
export function planReadRoute(saved: PlanRanOn | undefined): PlanReadRoute {
  if (!saved) return {};
  return {
    ranOnAgent: AGENT_NAMES[saved.agentId],
    ...(saved.choice ? { ranOn: choiceView(saved.choice) } : {}),
    ...(saved.fallback ? { fallback: fallbackView(saved.fallback, saved.from) } : {}),
    ...(saved.claudeCodeMissing ? { claudeCodeMissing: true as const } : {}),
    ...(saved.substituteSlot ? { substituteSlot: saved.substituteSlot } : {}),
    ...(saved.savedPrimary ? { savedPrimary: saved.savedPrimary } : {}),
  };
}

/** A decision's recorded limit with its agent named. */
export function limitView(limit: NonNullable<SavedFallback["limit"]>): LimitView {
  const { agentId, ...rest } = limit;
  return { agent: AGENT_NAMES[agentId], ...rest };
}

/**
 * What a row says of a session's decision: the Fallback tag whenever it used the fallback, and the
 * "fallback wasn't used" note only while the activity is current and the row shows the choice
 * that decision kept (Will run on during the launch, then Running on); a Ran on row drops it.
 */
function rowFallback(session: SessionRecord, current: boolean | undefined, finished: boolean): { fallback?: FallbackView } {
  const saved = session.launch?.fallback;
  if (!saved || !saved.used && (finished || !current)) return {};
  return { fallback: fallbackView(saved, session.launch?.from) };
}

/** What the resolver reads for every activity: the settings in force now, whether Claude Code is installed, each agent's model list. */
export interface ModelContext {
  record: PrdRecord;
  /** The plan the rows show: the recorded plan, or before Start the one Documents found shows. */
  plan: RecordedPlanPhase[];
  defaultsPath: string;
  /** Where this PRD's own settings are kept, in its state directory; the PRD has them while the file exists. */
  settingsPath?: string | undefined;
  snapshotSettings?: SettingsInForce;
  claudeCodeInstalled: boolean;
  lists: Partial<Record<AgentId, ModelList>>;
  session(key: string, id: string): SessionRecord | undefined;
  /** A requirements stage key's skill and whether its plan entry makes the design ready, from the plan the PRD shows (Kiln Requirements Stages, "Models"). */
  stageInfo?(stageKey: string): { skill?: string; design?: boolean };
  /** A session's first response without reading the whole record each time; defaults to reading it. */
  firstResponse?(key: string, id: string): string | undefined;
  /** What a stopped audit is being run again on, until its new session has its work (Kiln Run It Again AC-PAGE-04). */
  pickedFor?(key: string): AuditPick | undefined;
}

/** Whether the activity is a phase, whose own row offers Change. */
export function isPhaseActivity(key: string): boolean { return isPhaseKey(key) && key !== PR_PHASE_KEY; }

/**
 * Which choice an activity that isn't a phase runs on (Kiln Preflight and Pull Request Models
 * AC-SPLIT-01, PULL-002): an audit on the Audits choice; the preflight on the Preflight choice; the
 * pull request session, and the merge and plan push after delivery, on the Pull request choice.
 * The merge and plan push are a group of their own because they run once the run is complete.
 *
 *   activityGroup("audit-7f3a")      // "audits"
 *   activityGroup("preflight-9c1e")  // "preflight"
 *   activityGroup("pr")              // "pull_request"
 *   activityGroup("merge")           // "after_delivery"
 */
export function activityGroup(key: string): "phase" | "audits" | "preflight" | "pull_request" | "after_delivery" | "requirements" {
  if (activityKeyKind(key) === "requirements") return "requirements";
  if (isPhaseActivity(key)) return "phase";
  if (isAuditKey(key)) return "audits";
  if (isPreflightKey(key)) return "preflight";
  return isAfterDeliveryKey(key) ? "after_delivery" : "pull_request";
}

/** The Model defaults row an activity that isn't a phase runs on, by its group: the merge and plan push run on the Pull request row, and a requirements stage with no row of its own on Requirements stages. */
export function rowOfGroup(group: Exclude<ReturnType<typeof activityGroup>, "phase">): DefaultsRow {
  return group === "after_delivery" ? "pull_request" : group;
}

/**
 * Where a person changes the Audits choice the delivery audit and the test audit run on
 * (AC-PICK-06 with Kiln Accounts and Usage AC-MODELS-03): the Audits row in Model defaults,
 * the one on the PRD's Models tab for this PRD alone, and Change on an audit's row in the plan.
 *
 *   auditsChangePlace("changed")         // "Change the Audits row on this PRD's Models tab, or use Change on an audit's row in the plan."
 *   auditsChangePlace("model_defaults")  // "Change the Audits row in Model defaults, or on this PRD's Models tab to change it for this PRD alone, or use Change on an audit's row in the plan."
 */
export function auditsChangePlace(from: ChoiceSource, ownSettings = false): string {
  const row = from === "changed" || ownSettings ? "Change the Audits row on this PRD's Models tab" : "Change the Audits row in Model defaults, or on this PRD's Models tab to change it for this PRD alone";
  return `${row}, or use Change on an audit's row in the plan.`;
}

/** Where the settings in force are changed: Model defaults, or this PRD's Models tab for its own (Kiln Follow Your Run UI AC-MODELS-06). */
function settingsPage(ownSettings: boolean): string { return ownSettings ? "on this PRD's Models tab" : "in Model defaults"; }
/** What the settings in force are called where a choice came from them. */
function settingsName(ownSettings: boolean): string { return ownSettings ? "this PRD's own settings" : "Model defaults"; }

/**
 * What a stop saved about its choice, once this PRD has models of its own: a change that was made in
 * Model defaults when the work stopped is made on its Models tab now (Kiln Follow Your Run UI AC-MODELS-06).
 *
 *   changePlaceOfOwn("… Chosen from: Model defaults. Change it in Model defaults, or on its row in the plan.")
 *   // "… Chosen from: Model defaults. Change it on this PRD's Models tab, or on its row in the plan."
 */
export function changePlaceOfOwn(fact: string): string {
  return fact.replaceAll(auditsChangePlace("model_defaults"), auditsChangePlace("model_defaults", true))
    .replace(/\bChange (it|that row's fallback, or the fallback setting,|the one model|the [^.]{1,60}? row) in Model defaults(?=[.,])/g, `Change $1 ${settingsPage(true)}`);
}

/** What a stop or a status line needs to say where a choice came from (AC-PICK-06). */
export interface ChoiceOrigin {
  key: string;
  from: ChoiceSource;
  row: DefaultsRow;
  ownSettings?: boolean | undefined;
  /** Whether this PRD has settings of its own now, which is where a change goes; a launch made before it got or lost them keeps where its choice came from (Kiln Follow Your Run UI AC-MODELS-06). As `ownSettings` when absent. */
  ownNow?: boolean | undefined;
  /** The Final pull request row can't change any more, so neither can the merge's or a plan push's choice. */
  rowFixed?: boolean | undefined;
  /** The choice is the activity's fallback: launched on a limit at the threshold, or used for everything. */
  fallback?: "threshold" | "everything" | undefined;
  /** A person picked it for this one audit when they had it run again (Kiln Run It Again AC-PAGE-04). */
  forThisAudit?: boolean | undefined;
}

/**
 * Where an activity's choice came from, and where to change it, as a stop says them (AC-PICK-06;
 * Kiln Model Modes, "Resolving a Choice", the source table): a change for this PRD, the one model,
 * a row of the settings in force, or that row's Fallback column. The settings in force are Model
 * defaults or this PRD's own settings, which its Models tab shows. The merge and a plan push run on the Final pull request row, which stays open until the work's agent has run (Kiln Follow Your Run UI AC-MODELS-04).
 *
 *   choiceOrigin({ key: "2", from: "model_defaults", row: "demanding" })
 *   // { from: "Model defaults (Demanding row)", where: "Change the Demanding row in Model defaults." }
 *   choiceOrigin({ key: "2", from: "changed", row: "demanding", fallback: "everything" })
 *   // { from: "the Demanding row's Fallback column in Model defaults, used for everything", where: "Change that row's fallback, or the fallback setting, in Model defaults." }
 */
export function choiceOrigin(origin: ChoiceOrigin): { from: string; where: string } {
  const own = origin.ownSettings === true;
  const page = settingsPage(origin.ownNow ?? own);
  const row = ROW_NAMES[origin.row];
  const group = activityGroup(origin.key);
  if (origin.forThisAudit) return { from: "a choice made for this audit when it was run again", where: "If this audit stops, change it on its card." };
  if (origin.fallback === "everything") return { from: `the ${row} row's Fallback column in ${settingsName(own)}, used for everything`, where: `Change that row's fallback, or the fallback setting, ${page}.` };
  if (origin.fallback === "threshold") return { from: `the fallback, from the ${row} row's Fallback column in ${settingsName(own)}`, where: `Change it ${page}.` };
  if (activityKeyKind(origin.key) === "requirements" && origin.from === "saved") return { from: "a choice saved for every PRD for this stage's skill", where: "Change it on its row in the plan." };
  if (origin.from === "changed") {
    const where = activityKeyKind(origin.key) === "requirements" ? "Change it on its row in the plan." : group === "phase" ? "Change it on its row in the plan." : group === "audits" ? auditsChangePlace("changed") : group === "preflight" || group === "pull_request" ? `Change it on ${PLAN_ROW[group]}.` : origin.rowFixed ? "It can't be changed any more." : `Change the ${ROW_NAMES.pull_request} row on this PRD's Models tab.`;
    return { from: "a change for this PRD", where };
  }
  if (origin.from === "one_model") {
    const onRow = activityKeyKind(origin.key) === "requirements" ? ", or on its row in the plan" : group === "phase" ? ", or on its row in the plan" : group === "preflight" || group === "pull_request" ? `, or on ${PLAN_ROW[group]}` : "";
    return { from: `the one model in ${settingsName(own)}`, where: `Change the one model ${page}${onRow}.` };
  }
  const from = own ? `this PRD's own settings (${row} row)` : `Model defaults (${row} row)`;
  if (activityKeyKind(origin.key) === "requirements") return { from, where: `Change the ${row} row ${page}${origin.key === PLAN_READ_KEY ? "" : ", or this stage on its row in the plan"}.` };
  if (group === "audits") return { from, where: auditsChangePlace("model_defaults", origin.ownNow ?? own) };
  return { from, where: `Change the ${row} row ${page}${group === "preflight" || group === "pull_request" ? `, or change it for this PRD on ${PLAN_ROW[group]}` : ""}.` };
}

/** The plan row whose Change sets this PRD's Preflight choice or its Pull request choice (AC-SPLIT-01). */
const PLAN_ROW = { preflight: "the Preflight row in the plan", pull_request: "the Final pull request row in the plan" } as const;

/**
 * Where a launch's choice came from and where to change it, as a stopped session and the
 * terminal say them (AC-PICK-06), from the decision saved for the launch and the row the
 * activity uses. `now`: whether this PRD has settings of its own now, and whether the row can still change.
 *
 *   launchSource("2", { from: "changed" }, "standard")  // "A change for this PRD. Change it on its row in the plan."
 *   launchSource("2", { from: "model_defaults", fallback: { used: true, … } }, "demanding")
 *   // "The fallback, from the Demanding row's Fallback column in Model defaults. Change it in Model defaults."
 */
export function launchSource(key: string, launch: Pick<NonNullable<SessionRecord["launch"]>, "from" | "fallback" | "ownSettings" | "claudeCodeMissing" | "substituteSlot" | "savedPrimary" | "forThisAudit">, row: DefaultsRow, now: Pick<ChoiceOrigin, "ownNow" | "rowFixed"> = {}): string {
  // A launch that moved on to a fallback is explained by it, though Codex stood in for the first choice.
  if (launch.claudeCodeMissing && launch.substituteSlot && !launch.fallback?.used) return `Claude Code${launch.savedPrimary?.agentId === "claude_code" ? " (" + launch.savedPrimary.family + ")" : ""} isn't installed. The Codex choice in Fallback ${launch.substituteSlot} became the first choice for this activity.`;
  const fallback = launch.fallback?.used ? launch.fallback.forEverything ? "everything" as const : "threshold" as const : undefined;
  const origin = choiceOrigin({ key, from: launch.from, row, ownSettings: launch.ownSettings, fallback, forThisAudit: launch.forThisAudit, ...now });
  // A Model defaults choice keeps the words it had before a PRD could hold its own settings.
  if (launch.from === "model_defaults" && !launch.ownSettings && !fallback) return `Model defaults. ${activityGroup(key) === "phase" ? `Change it ${settingsPage(now.ownNow === true)}, or on its row in the plan.` : origin.where}`;
  return `${origin.from.charAt(0).toUpperCase()}${origin.from.slice(1)}. ${origin.where}`;
}

/** A phase's tag: its tier line's tier and reason, or Not rated (AC-TIER-01). */
export function tierView(phase: Pick<RecordedPlanPhase, "modelTier"> | undefined): TierView {
  const tier = phase?.modelTier;
  return tier ? { value: tier.tier, ...(tier.reason ? { reason: tier.reason } : {}) } : { value: "not_rated" };
}

/** The Model defaults row an activity uses: a phase's tier's, Not rated as Standard; every other activity Audits. */
export function rowOfActivity(plan: RecordedPlanPhase[], key: string, record?: PrdRecord, stageInfo?: ModelContext["stageInfo"]): DefaultsRow {
  if (activityKeyKind(key) === "requirements") {
    // Plan reads and feedback sessions always run on Requirements stages, inside the design span too (Kiln Requirements Stages, "Models").
    if (key === PLAN_READ_KEY || record?.requirements?.stages.some(stage => key === `req-${stage.activityId}` && stage.task === "feedback")) return "requirements";
    // A planned row shows Refining the design when its entry makes the design ready.
    if (key.startsWith(PLANNED_STAGE_PREFIX)) return stageInfo?.(key.slice(PLANNED_STAGE_PREFIX.length)).design ? "refining_design" : "requirements";
    // The Next stage row and a launched stage both run on Refining the design while the design span is open (AC-MODEL-01).
    return key === "req-design" || record?.requirements?.designSpan ? "refining_design" : "requirements";
  }
  const group = activityGroup(key);
  if (group !== "phase") return rowOfGroup(group);
  return defaultsRowFor(plan.find(phase => phase.id === key)?.modelTier?.tier);
}

/** The activity's own entry (resolver step 2): a phase's, by its id; an audit's, the Audits entry; the preflight's, the Preflight entry; every other activity's, the Pull request entry. */
function entryOf(record: PrdRecord, key: string) {
  const choices = record.settings.modelChoices;
  if (activityKeyKind(key) === "requirements") {
    const stageKey = requirementsStageKey(record, key);
    return stageKey === undefined ? undefined : choices.stages?.[stageKey];
  }

  const group = activityGroup(key);
  return group === "phase" ? choices.phases[key] : group === "audits" ? choices.audits : group === "preflight" ? choices.preflight : choices.pullRequest;
}

/** The key a plan read resolves its choice under: Requirements stages, with no entry of its own and no remembered choice. */
export const PLAN_READ_KEY = "req-plan";
/** A planned requirements row's key, `req-row:<stage key>`, which resolves as that stage would (Kiln Requirements Stages, "Models"). */
export const PLANNED_STAGE_PREFIX = "req-row:";

/** The stage key a requirements activity or row has its own entry under; none for a plan read or a feedback session's no-row key. */
export function requirementsStageKey(record: Pick<PrdRecord, "requirements">, key: string): string | undefined {
  if (key === PLAN_READ_KEY || key === "req-design") return undefined;
  if (key.startsWith(PLANNED_STAGE_PREFIX)) return key.slice(PLANNED_STAGE_PREFIX.length);
  const stage = record.requirements?.stages.find(stage => key === `req-${stage.activityId}`);
  return stage?.key ?? "kiln:next";
}

/**
 * The skill a requirements activity or row is expected to run, which a remembered choice is
 * kept against (AC-MODEL-03): its expected stage's, or for a review row the plan's review skill.
 * The Next stage row has none, so no remembered choice applies to it.
 */
export function requirementsSkill(record: Pick<PrdRecord, "requirements">, key: string, stageInfo?: ModelContext["stageInfo"]): string | undefined {
  const stageKey = requirementsStageKey(record, key);
  if (stageKey === undefined || stageKey === "kiln:next") return undefined;
  const stage = record.requirements?.stages.find(one => key === `req-${one.activityId}`);
  if (stage?.task === "feedback") return undefined;
  return stage?.expected?.skill ?? stageInfo?.(stageKey).skill;
}

/** What a person had this audit run again on (Kiln Run It Again AC-PAGE-04); undefined for every other activity. */
function auditRunOn(record: PrdRecord, key: string): AuditRunOn | undefined {
  return isAuditKey(key) ? record.completionAudits?.activities.find(one => `audit-${one.activityId}` === key)?.runOn : undefined;
}

/** The activity's sessions that its choice answers for: all of them, or for an audit run again on another choice those since. */
export function sessionsOnChoice(record: PrdRecord, key: string): string[] {
  const ids = record.phases[key]?.sessionIds ?? [];
  const runOn = auditRunOn(record, key);
  return runOn ? ids.slice(ids.indexOf(runOn.fromSession)) : ids;
}

/** The session whose first response started the activity, when it has started (AC-PICK-04). */
export function startedSession(context: Pick<ModelContext, "record" | "session" | "firstResponse" | "pickedFor">, key: string): SessionRecord | undefined {
  const facts = context.record.phases[key];
  // An audit being launched on another choice has nothing started on it yet.
  if (!facts || context.pickedFor?.(key)) return undefined;
  const sessionIds = sessionsOnChoice(context.record, key);
  if (facts.startedSessionId && sessionIds.includes(facts.startedSessionId)) return context.session(key, facts.startedSessionId);
  if (context.firstResponse) {
    const id = sessionIds.find(one => context.firstResponse!(key, one));
    return id === undefined ? undefined : context.session(key, id);
  }
  return startingSession({ sessionIds }, id => context.session(key, id));
}

/**
 * The settings in force as the files say now, with their source; a file that can't be read gives
 * its reason in place of a choice. With the model lists, the mode is the one this computer is on:
 * One model for everything while its start applies (Kiln Antigravity CLI AC-CHOOSE-06).
 */
export function settingsNow(context: Pick<ModelContext, "defaultsPath" | "settingsPath" | "snapshotSettings"> & Partial<Pick<ModelContext, "lists">>): { defaults: ModelDefaults; source: "defaults" | "prd" } | { problem: string; source: "defaults" | "prd" } {
  const read = context.snapshotSettings ?? settingsInForce(context);
  const inForce = context.lists ? onThisComputer(read, startChoice(context.lists)) : read;
  return inForce.read.ok ? { defaults: inForce.read.defaults, source: inForce.source } : { problem: inForce.read.reason, source: inForce.source };
}

/**
 * The choice an activity with no start runs on (resolver steps 2 to 5), with its problem when it
 * can't be used. Settings in force that can't be read make every choice unusable, with the file's
 * reason: Kiln never falls back to its shipped choices over them, nor to Model defaults over a
 * PRD's own settings, and a choice of the PRD's own can't launch either, because the unread file
 * may say the fallback is used for everything, which wins over it (Kiln Model Modes, "Settings in
 * Force").
 */
export function notStartedChoice(context: ModelContext, key: string, now = settingsNow(context)): ActivityChoice {
  const picked = context.pickedFor?.(key) ?? auditRunOn(context.record, key);
  if (picked) return { ...resolveModel(picked.agentId === "cursor" ? { agentId: "cursor", model: picked.model, parameters: picked.parameters } : { agentId: picked.agentId, model: picked.model, ...(picked.effort ? { effort: picked.effort } : {}) }, context.lists[picked.agentId] ?? { pending: true }), modelName: picked.modelName, from: "changed", forThisAudit: true };
  const entry = entryOf(context.record, key);
  const row = rowOfActivity(context.plan, key, context.record, context.stageInfo);
  if ("problem" in now) {
    const ownSettings = now.source === "prd" ? { ownSettings: true as const } : {};
    // A choice of the PRD's own keeps its mark and names what the person picked, with the file's reason in place of its own.
    const kept = activityKeyKind(key) === "requirements" ? undefined : context.record.settings.modelChoices.kept;
    const own = entry && entry !== "default" ? entry : entry === undefined ? kept : undefined;
    if (own) return { ...resolveModel(own, context.lists[own.agentId] ?? { pending: true }), from: "changed", ...ownSettings, problem: `${now.problem} Until it reads, Kiln can't tell whether the fallback is used for everything, so nothing launches.`, settingsUnreadable: true };
    return { agentId: context.claudeCodeInstalled ? "claude_code" : "codex", modelName: "", problem: now.problem, from: "model_defaults", row, ...ownSettings };
  }
  const requirements = activityKeyKind(key) === "requirements";
  const skill = requirements && now.defaults.mode === "recommended" && entry === undefined ? requirementsSkill(context.record, key, context.stageInfo) : undefined;
  const global = skill && now.source === "prd" ? readModelDefaults(context.defaultsPath) : undefined;
  if (global && !global.ok) return { agentId: context.claudeCodeInstalled ? "claude_code" : "codex", modelName: "", from: "model_defaults", row, problem: global.reason, settingsUnreadable: true };
  const saved = skill === undefined ? undefined : (global?.defaults ?? now.defaults).skills[skill];
  return resolveNotStarted({ defaults: now.defaults, source: now.source, entry, kept: requirements ? undefined : context.record.settings.modelChoices.kept, ...(saved ? { saved } : {}), row, claudeCodeInstalled: context.claudeCodeInstalled, lists: context.lists });
}

/** The activity's fallback (AC-FALLBACK-02), none when it has none (see `fallbackFor`) or the settings in force can't be read. */
export function activityFallback(context: ModelContext, key: string, choice: Pick<ActivityChoice, "agentId" | "everything">): ResolvedChoice | undefined {
  const now = settingsNow(context);
  if ("problem" in now) return undefined;
  return fallbackFor({ defaults: now.defaults, row: rowOfActivity(context.plan, key, context.record, context.stageInfo), lists: context.lists }, choice);
}

/** A session's recorded agent, model and effort, with the model named as its agent reported it. */
export function sessionChoice(session: SessionRecord): ChoiceView {
  const agentId = session.agentId ?? "claude_code";
  return { agentId, agent: AGENT_NAMES[agentId], model: session.initModel ?? session.model, modelName: session.modelDisplayName, ...(session.effort ? { effort: session.effort } : {}) };
}

function resolvedView(choice: ResolvedChoice): ChoiceView | undefined {
  if (!choice.modelName) return undefined;
  return choiceView({ ...choice, model: choice.model ?? "" });
}

export interface RowState {
  /** The activity finished: its facts say done, or its phase is closed. */
  finished: boolean;
  /** One of its sessions is launching or its process runs: its recorded choice shows. */
  liveSession?: SessionRecord | undefined;
  /** It is the current activity, so a "fallback wasn't used" note shows. */
  current?: boolean;
}

/**
 * What a row shows (technical design, "When an Activity Starts", the row table): the resolver's
 * choice until the activity starts, then what it started on, and once finished what its latest
 * session that got a response ran on, or No model recorded.
 */
export function modelView(context: ModelContext, key: string, state: RowState): ModelView {
  const facts = context.record.phases[key];
  if (state.finished) {
    // The latest of its sessions that got a response, read alone.
    const ids = facts?.sessionIds ?? [];
    const responded = (id: string) => context.firstResponse ? context.firstResponse(key, id) !== undefined : context.session(key, id)?.firstResponseAt !== undefined;
    const id = [...ids].reverse().find(responded);
    const ran = id === undefined ? undefined : context.session(key, id);
    return ran ? ranOnView(ran, startedSession(context, key)) : { state: "none_recorded" };
  }
  const started = startedSession(context, key);
  if (started) return { state: "running_on", choice: sessionChoice(started), ...launchMarks(started.launch, false), ...rowFallback(started, state.current, false) };
  if (state.liveSession) return { state: "will_run_on", choice: sessionChoice(state.liveSession), ...launchMarks(state.liveSession.launch, true), ...rowFallback(state.liveSession, state.current, false) };
  const choice = notStartedChoice(context, key);
  const view = resolvedView(choice);
  return {
    state: "will_run_on", ...(view ? { choice: view } : {}), row: rowOfActivity(context.plan, key, context.record, context.stageInfo), from: choice.from,
    ...(choice.claudeCodeMissing ? { claudeCodeMissing: true as const, ...(choice.savedPrimary ? { savedPrimary: choice.savedPrimary } : {}), ...(choice.substituteSlot ? { substituteSlot: choice.substituteSlot } : {}) } : {}),
    ...(choice.problem ? { problem: choice.problem } : {}),
    ...notStartedFallback(choice),
  };
}

/**
 * What a row that hasn't started says while the fallback is used for everything (AC-WHEN-03): its
 * choice is its fallback, tagged, with the choice it would otherwise run on as its first choice;
 * or it has no fallback and runs on its own choice.
 */
export function notStartedFallback(choice: ActivityChoice): Pick<ModelView, "fallback" | "noFallback"> {
  if (choice.noFallback) return { noFallback: true };
  if (!choice.everything) return {};
  const first = resolvedView(choice.everything.first);
  return { fallback: { from: choice.from, used: true, forEverything: true, ...(first ? { first } : {}) } };
}

/**
 * The marks a launched session's saved decision gives its row: Changed by you for a choice of the
 * PRD's own (AC-PICK-03, AC-KEEP-02), from the launch until the row reads Ran on; and, while the
 * launch is under way, the note that Claude Code isn't installed (AC-DEFAULT-04).
 */
export function launchMarks(launch: SessionRecord["launch"], launching: boolean): Pick<ModelView, "from" | "claudeCodeMissing" | "savedPrimary" | "substituteSlot"> {
  if (!launch) return {};
  return { from: launch.from, ...(launch.savedPrimary ? { savedPrimary: launch.savedPrimary } : {}), ...(launch.substituteSlot ? { substituteSlot: launch.substituteSlot, claudeCodeMissing: true as const } : {}), ...(launching && launch.claudeCodeMissing ? { claudeCodeMissing: true as const } : {}) };
}

/**
 * A finished activity's Ran on row: the latest session that got a response, with the Fallback tag
 * and Changed by you from the session that started it, which a later session may follow
 * (AC-FALLBACK-03, AC-PICK-03).
 */
export function ranOnView(ran: SessionRecord, started: SessionRecord | undefined): ModelView {
  const starting = started ?? ran;
  return { state: "ran_on", choice: sessionChoice(ran), ...launchMarks(starting.launch, false), ...rowFallback(starting.launch?.fallback?.used ? starting : ran, false, true) };
}

/** Whether a phase row has finished, as its row shows it. */
export function phaseFinished(record: PrdRecord, phase: RecordedPlanPhase, key: string | undefined): boolean {
  return !!(key && record.phases[key]?.doneAt) || effectiveRecordedClosed(record, phase);
}

export { countedFor } from "../models/counted-limits.js";

/** Whether a session ran on this choice: its agent, model, effort and, for Cursor, its exact configuration. */
export function ranOnChoice(session: SessionRecord, choice: ResolvedChoice): boolean {
  return choice.agentId === (session.agentId ?? "claude_code") && choice.model === session.model && (choice.effort ?? undefined) === (session.effort ?? undefined)
    && (!session.cursor || choice.launchSpec === undefined || choice.launchSpec === session.cursor.launchSpec);
}

/**
 * The decision a launch on the resolver's choice saves (Kiln Model Modes, "Launching"): where the
 * choice came from, whether the settings in force were the PRD's own, and, when the choice is the
 * activity's fallback used for everything, that the setting sent it there, with its first choice
 * and no limit or threshold.
 *
 *   launchRecord(choice)  // { from: "model_defaults", fallback: { used: true, forEverything: true, first: { agentId: "claude_code", model: "fable", modelName: "Fable 5.2", effort: "high" } } }
 */
export function launchRecord(choice: ActivityChoice): NonNullable<SessionRecord["launch"]> {
  return {
    from: choice.from,
    ...(choice.substituteSlot ? { substituteSlot: choice.substituteSlot } : {}),
    ...(choice.savedPrimary ? { savedPrimary: choice.savedPrimary } : {}),
    ...(choice.claudeCodeMissing ? { claudeCodeMissing: true as const } : {}),
    ...(choice.ownSettings ? { ownSettings: true as const } : {}),
    ...(choice.forThisAudit ? { forThisAudit: true as const } : {}),
    ...(choice.everything ? { fallback: { used: true, forEverything: true as const, first: toDecisionChoice(choice.everything.first) } } : {}),
  };
}
