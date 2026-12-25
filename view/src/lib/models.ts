// What the plan rows and the card say about each activity's tier and model (Kiln Phase Model
// Tiers AC-TIER-02, AC-PICK-02, AC-KEEP-01; mockups 1, 2 and 5).

import type { ChoiceStandingView, ChoiceView, FallbackView, LaunchDecisionView, LimitView, ModelView, TierView } from "../../../src/engine/activity-models.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { slotName, type BillingCard } from "../../../src/billing/cards.js";
import { cursorKey } from "../../../src/models/cursor-choice.js";
import type { ModelDefaultsView } from "../../../src/models/model-defaults-edit.js";
import { ROW_HELP } from "../../../src/models/model-rows.js";
import type { PickerUsage } from "./accounts.js";

/** A tag's words. */
export const TIER_LABELS: Record<TierView["value"], string> = { demanding: "Demanding", standard: "Standard", mechanical: "Mechanical", not_rated: "Not rated" };

/**
 * A model choice as a row names it: agent, the model as its agent reports it, and effort.
 *
 *   choiceLine({ agent: "Claude Code", modelName: "Opus 5.5", effort: "medium", … })  // "Claude Code · Opus 5.5 · medium"
 */
export function choiceLine(choice: Pick<ChoiceView, "agent" | "modelName" | "effort">): string {
  return [choice.agent, choice.modelName, choice.effort].filter(Boolean).join(" · ");
}

/**
 * Whether a row lists its choices (Kiln Home Status and Navigation AC-BILL-05): when it has a
 * fallback, or its one choice is not simply used. A row whose only choice is used already says so
 * in its model line.
 */
export function choicesShown(model: Pick<ModelView, "choices">): boolean {
  const choices = model.choices ?? [];
  return choices.length > 1 || choices.some(choice => choice.standing !== "used" || choice.why !== undefined);
}

/**
 * Where one of a row's choices stands, and why (AC-BILL-05).
 *
 *   choiceStanding({ standing: "used" })                                                          // "Used."
 *   choiceStanding({ standing: "alternative", why: "used if Codex reaches 95% of its limit" })    // "Alternative, used if Codex reaches 95% of its limit."
 *   choiceStanding({ standing: "skipped", why: "Cursor has not established every payer for …" })  // "Skipped. Cursor has not established every payer for …"
 */
export function choiceStanding(choice: Pick<ChoiceStandingView, "standing" | "why">): string {
  const word = choice.standing === "used" ? "Used" : choice.standing === "alternative" ? "Alternative" : "Skipped";
  if (!choice.why) return `${word}.`;
  return choice.standing === "skipped" ? `${word}. ${choice.why}` : `${word}, ${choice.why}.`;
}

/** A choice's position: "First choice", "Fallback 2". */
export const choicePosition = slotName;

/**
 * Who would use a separately billed route, on its account's card (AC-BILL-02): the activities, grouped by the choice they use it as.
 *
 *   usedByWords([{ activity: "Phase 1", as: "First choice" }, { activity: "Phase 2", as: "First choice" }, { activity: "the delivery audit", as: "Fallback 1" }])
 *   // "Phase 1 and Phase 2, as First choice; the delivery audit, as Fallback 1"
 */
export function usedByWords(usedBy: NonNullable<BillingCard["separate"]>["usedBy"]): string {
  const groups = new Map<string, string[]>();
  for (const use of usedBy) groups.set(use.as, [...(groups.get(use.as) ?? []), use.activity]);
  const list = (items: string[]) => items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  return [...groups].map(([as, activities]) => `${list(activities)}, as ${as}`).join("; ");
}

/**
 * A row's model line (AC-PICK-02's table): the choice alone before Start, Will run on in a run
 * underway, Running on once the activity started, Ran on once it finished, or No model recorded.
 *
 *   rowModelLine({ state: "will_run_on", choice }, true)   // "Will run on Claude Code · Sonnet 5.5 · high"
 *   rowModelLine({ state: "none_recorded" }, true)         // "No model recorded"
 */
export function rowModelLine(model: ModelView, underway: boolean): string | undefined {
  if (model.state === "none_recorded") return "No model recorded";
  if (!model.choice) return undefined;
  const line = choiceLine(model.choice);
  if (model.state === "ran_on") return `Ran on ${line}`;
  if (model.state === "running_on") return `Running on ${line}`;
  return underway ? `Will run on ${line}` : line;
}

/** The note beside a choice Kiln filled in from the Fallback column because Claude Code isn't installed (AC-DEFAULT-04). */
export function codexStandInNote(model: Pick<ModelView, "claudeCodeMissing" | "substituteSlot" | "savedPrimary"> | undefined, atLaunch = false): string | undefined {
  if (!model?.claudeCodeMissing) return;
  const reason = atLaunch ? "Claude Code wasn't installed at launch." : "Claude Code isn't installed.";
  if (!model.substituteSlot) return atLaunch ? `${reason} This activity used its Codex choice.` : "Claude Code isn't installed, so this runs on its Codex choice.";
  const primary = model.savedPrimary?.agentId === "claude_code" ? choiceLine({ agent: "Claude Code", modelName: model.savedPrimary.family, ...(model.savedPrimary.effort ? { effort: model.savedPrimary.effort } : {}) }) : "Claude Code";
  return `${reason} Codex in Fallback ${model.substituteSlot} ${atLaunch ? "stood" : "stands"} in for the saved first choice, ${primary}.`;
}

/**
 * Why a row has no fallback while the fallback is used for everything (Kiln Model Modes AC-WHEN-02,
 * "Snapshot"; mockup 7, state B): the person's own choice is on the fallback's agent, or Claude
 * Code isn't installed and the row already runs on its Codex choice. A row of the settings in force
 * can't put both sides on one agent, so there is no third case.
 *
 *   noFallbackNote({ noFallback: true, from: "changed" })  // "No fallback: the model you picked is on the same agent as its fallback."
 */
export function noFallbackNote(model: Pick<ModelView, "noFallback" | "claudeCodeMissing">): string | undefined {
  if (!model.noFallback) return undefined;
  return model.claudeCodeMissing ? "No fallback: Claude Code isn't installed, so this already runs on its Codex choice." : "No fallback: the model you picked is on the same agent as its fallback.";
}

/** What a row's Change sets: one phase's choice, or this PRD's Audits, Preflight or Pull request choice. */
export type ModelTarget = { phase: string } | "audits" | "preflight" | "pull_request";

/**
 * What a plan row's Change targets (Kiln Model Modes, "HTTP"; Kiln Preflight and Pull Request
 * Models AC-SPLIT-01): a Delivery audit or Test audit row the Audits choice; a Preflight row the
 * Preflight choice and a pull request row the Pull request choice, whatever phase id it also
 * carries; a push of new phases' plan the Pull request choice it runs on; a phase its own. A merge
 * row offers none.
 *
 *   rowModelTarget({ id: "pr", kind: "final_delivery" })  // "pull_request"
 */
export function rowModelTarget(row: { id: string; kind?: string | undefined; plannedActivity?: boolean | undefined }): ModelTarget | undefined {
  if (row.kind === "delivery_audit" || row.kind === "test_audit") return "audits";
  if (row.kind === "preflight") return "preflight";
  if (row.kind === "final_delivery" || row.kind === "plan_push") return "pull_request";
  return (row.kind === undefined || row.kind === "implementation") && !row.plannedActivity ? { phase: row.id } : undefined;
}

type ModelSettings = Snapshot["settings"]["models"];

/** Where the settings in force are set, as an explanation names it: this PRD's Models tab, or Model defaults (Kiln Follow Your Run UI AC-KEEP-01). */
function settingsPlace(models: Pick<ModelSettings, "source"> | undefined): string {
  return models?.source === "prd" ? "on this PRD’s Models tab" : "in Model defaults";
}

/** What an information control shows (AC-TIER-02's table). */
export interface TierExplanation { heading: string; body: string; source?: string }

const FROM_LINE = "From the phase document's Model tier line.";

/**
 * A tag's explanation: why a demanding or mechanical phase got its tier, in the line's own words;
 * what standard means; or that the document has no Model tier line.
 *
 *   tierExplanation({ value: "mechanical", reason: "Repeats phase 1's label builder." })
 *   // { heading: "Why this phase is mechanical", body: "Repeats phase 1's label builder.", source: "From the phase document's Model tier line." }
 *
 * Standard says where the model is set: Model defaults, this PRD's Models tab, or the one model
 * while it runs everything (Kiln Model Modes AC-MODE-02, AC-SAVE-04).
 */
export function tierExplanation(tier: TierView, models?: Pick<ModelSettings, "mode" | "source">): TierExplanation {
  switch (tier.value) {
    case "demanding":
    case "mechanical":
      return { heading: `Why this phase is ${tier.value}`, body: tier.reason ?? "The phase document's Model tier line gives no reason.", source: FROM_LINE };
    case "standard":
      return { heading: "What standard means", body: models?.mode === "one_model"
        ? `Each phase document rates how capable a model its build needs. Standard is the usual rating. One model runs everything for now, and it is set ${settingsPlace(models)}.`
        : `Each phase document rates how capable a model its build needs. Standard is the usual rating, and the model for it is set ${settingsPlace(models)}.` };
    case "not_rated":
      return { heading: "What not rated means", body: "This phase document has no Model tier line, so Kiln treats the phase as standard." };
  }
}

/** One choice an editor offers: a model (a row's Change) or a family (Model defaults). */
export interface EditorOption { value: string; name: string; efforts: string[]; defaultEffort?: string | undefined; /** Antigravity CLI: the pair of limits it is listed under; null under no heading (AC-CHOOSE-02). */ group?: AntigravityPlace | undefined }
type AntigravityPlace = import("../../../src/agents/antigravity-models.js").AntigravityPlace;
/** A choice as an editor's buttons give it: a model or a family by its value, empty while a provider's model is still to be picked. */
export interface PickedModel { agentId: string; value: string; effort?: string }
/** An agent's choices in an editor; none while its list can't be read, with the reason. */
export interface EditorAgent { agentId: AgentId; agent: string; options: EditorOption[]; problem?: string | undefined }
type AgentId = import("../../../src/state/records.js").AgentId;

/**
 * What picking a provider starts on (Kiln Follow Your Run UI AC-MODELS-03): Kiln's own choice for
 * the work, or the first model of an account that has none for it. Undefined while its models
 * aren't known, and for Cursor CLI, whose model is always the person's to pick.
 *
 *   startingPick(agents, "codex", { value: "astra", effort: "high" })  // { agentId: "codex", value: "astra", effort: "high" }
 */
export function startingPick(agents: readonly EditorAgent[], agentId: string, start: { value: string; effort?: string | undefined } | undefined, effort?: string): PickedModel | undefined {
  const agent = agents.find(one => one.agentId === agentId);
  const first = start ? agent?.options.find(one => one.value === start.value) : agentId === "cursor" ? undefined : agent?.options[0];
  if (!first || agent?.problem) return undefined;
  const chosen = startingEffort(first, start?.effort ?? effort);
  return { agentId, value: first.value, ...(chosen ? { effort: chosen } : {}) };
}

const EFFORT_WORDS: Record<string, string> = { low: "low", medium: "medium", high: "high", xhigh: "extra high", max: "max", ultra: "ultra" };

/**
 * An effort as a person reads it.
 *
 *   effortWord("xhigh")  // "extra high"
 */
export function effortWord(effort: string): string {
  return EFFORT_WORDS[effort] ?? effort;
}

/** The agents a row's Change offers, from the snapshot: each installed agent's models, none for one whose list can't be read. */
export function rowEditorAgents(agents: Snapshot["agents"]): EditorAgent[] {
  return agents.filter(agent => agent.installed).map(agent => ({ agentId: agent.agentId, agent: agent.agent, options: (agent.models ?? []).map(model => ({ value: model.value, name: model.displayName, efforts: model.efforts, defaultEffort: model.defaultEffort, ...(model.group !== undefined ? { group: model.group } : {}) })), ...(agent.models ? {} : { problem: agent.modelListError ?? `Reading ${agent.agent} models…` }) }));
}

/** What a row's Change shows of each agent's usage, and the model each choice counts against. */
export function rowPickerUsage(snapshot: Pick<Snapshot, "accounts" | "agents">): PickerUsage {
  return {
    entries: snapshot.accounts.entries,
    models: Object.fromEntries(snapshot.agents.map(agent => [agent.agentId, agent.models ?? []])),
    modelOf: (agentId, value) => { const entry = snapshot.agents.find(agent => agent.agentId === agentId)?.models?.find(one => one.value === value); return entry ? entry.model ?? entry.value : undefined; },
  };
}

/**
 * The agents a model family editor offers, from `GET /api/model-defaults`: each agent's families
 * at their newest version, none for one whose list can't be read, with the reason.
 *
 *   familyEditorAgents([{ agentId: "claude_code", agent: "Claude Code", families: [{ family: "opus", familyName: "Opus", modelName: "Opus 5.5", efforts: ["high"] }] }])
 *   // [{ agentId: "claude_code", agent: "Claude Code", options: [{ value: "opus", name: "Opus 5.5", efforts: ["high"] }] }]
 */
export function familyEditorAgents(agents: { agentId: AgentId; agent: string; families: { family: string; familyName: string; modelName: string; efforts: string[]; defaultEffort?: string | undefined; group?: AntigravityPlace | undefined }[]; modelListError?: string | undefined }[]): EditorAgent[] {
  return agents.map(agent => ({ agentId: agent.agentId, agent: agent.agent, options: agent.families.map(one => ({ value: one.family, name: one.modelName, efforts: one.efforts, defaultEffort: one.defaultEffort, ...(one.group !== undefined ? { group: one.group } : {}) })), ...(agent.families.length ? {} : { problem: agent.modelListError ?? `${agent.agent} offers no model families Kiln can read.` }) }));
}

/**
 * A Models tab's agents with Cursor CLI's models, which the snapshot carries once, under `agents`
 * (`tabAgents` in the engine's `models-tab.ts`).
 *
 *   familyEditorAgents(withCursorModels(snapshot.modelsTab.agents, snapshot.agents))
 */
export function withCursorModels(tab: ModelDefaultsView["agents"], agents: Snapshot["agents"]): ModelDefaultsView["agents"] {
  return tab.map(agent => {
    if (agent.agentId !== "cursor") return agent;
    const models = agents.find(one => one.agentId === "cursor")?.models;
    if (!models) return { ...agent, modelListError: agent.modelListError ?? `Reading ${agent.agent} models…` };
    return { ...agent, families: models.flatMap(({ model, parameters, launchSpec, displayName }) => model && parameters ? [{ model, parameters, ...(launchSpec ? { launchSpec } : {}), family: cursorKey({ agentId: "cursor", model, parameters }), familyName: displayName, modelName: displayName, efforts: [] }] : []) };
  });
}

/**
 * The effort an editor starts on for a choice: the current one when the choice offers it, else
 * the agent's default for it, else high, else the first it offers; none for a choice that takes none.
 *
 *   startingEffort({ efforts: ["low", "medium", "high"] }, "max")  // "high"
 */
export function startingEffort(option: Pick<EditorOption, "efforts" | "defaultEffort"> | undefined, current: string | undefined): string | undefined {
  if (!option || option.efforts.length === 0) return undefined;
  if (current && option.efforts.includes(current)) return current;
  if (option.defaultEffort && option.efforts.includes(option.defaultEffort)) return option.defaultEffort;
  return option.efforts.includes("high") ? "high" : option.efforts[0];
}

/**
 * A decision's recorded limit in a sentence: a window with its percent, or a usage block or used-up attempt.
 *
 *   limitPhrase({ agent: "Claude Code", label: "Weekly", percent: 97 })   // "Claude Code's weekly limit was at 97%"
 *   limitPhrase({ agent: "Codex", label: "ordinary usage blocked" })      // "Codex reported ordinary usage blocked"
 */
export function limitPhrase(limit: LimitView): string {
  if (limit.percent === undefined) return `${limit.agent} reported ${limit.label}`;
  const name = limit.label.toLowerCase();
  return `${limit.agent}'s ${/window$/.test(name) ? name : `${name} limit`} was at ${limit.percent}%`;
}

/**
 * The row's note while the current activity's launch kept its first choice although a limit read
 * at or above the threshold (Kiln Phase Model Tiers, "The launch decision"; mockup 5, state D).
 *
 *   fallbackNotUsedNote({ used: false, limit, threshold: 95, reason: "Codex isn't signed in." })
 *   // "Claude Code's weekly limit was at 96% when this began, but the fallback wasn't used: Codex isn't signed in."
 */
export function fallbackNotUsedNote(fallback: FallbackView | undefined): string | undefined {
  if (!fallback || fallback.used || !fallback.limit) return undefined;
  return `${limitPhrase(fallback.limit)} when this began, but the fallback wasn't used: ${fallback.reason ?? "it couldn't be used."}`;
}

/**
 * What the next activity's row says while usage would send it to a fallback, which the row shows in
 * place of its first choice (AC-FALLBACK-04; Kiln Follow Your Run UI AC-PLAN-02).
 *
 *   forecastLine({ choice: first, forecast: { choice, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95 } })
 *   // "It starts on this fallback only if Claude Code is still at or above 95% when it launches. Its first choice is Claude Code · Fable 5.2 · high."
 */
export function forecastLine(model: Pick<ModelView, "choice" | "forecast">): string | undefined {
  const forecast = model.forecast;
  if (!forecast) return undefined;
  const still = forecast.limit.percent === undefined ? `${forecast.limit.agent} still reports ${forecast.limit.label}` : `${forecast.limit.agent} is still at or above ${forecast.threshold}%`;
  return [`It starts on this fallback only if ${still} when it launches.`, model.choice && `Its first choice is ${choiceLine(model.choice)}.`, forecast.observedAt && `Usage observed ${forecast.observedAt}.`, ...forecast.skipped ?? []].filter(Boolean).join(" ");
}

/**
 * What a plan row says it runs on, in one place whether it hasn't started, runs or is done (Kiln
 * Follow Your Run UI AC-PLAN-02): the model with its effort, the provider beneath, a fallback's
 * position and whose choice it is.
 *
 *   rowRunsOn({ state: "will_run_on", choice: { agent: "Claude Code", modelName: "Fable 5.2", effort: "high", … }, from: "changed" })
 *   // { model: "Fable 5.2 · high", agent: "Claude Code", marks: ["Changed by you"] }
 */
export function rowRunsOn(model: ModelView): { model: string; agent?: string; fallback?: string; marks: string[] } | undefined {
  if (model.state === "none_recorded") return { model: "No model recorded", marks: [] };
  const choice = model.forecast?.choice ?? model.choice;
  if (!choice) return undefined;
  const slot = model.forecast ? model.forecast.slot : model.fallback?.used ? model.fallback.slot : undefined;
  return {
    model: [choice.modelName, choice.effort && effortWord(choice.effort)].filter(Boolean).join(" · "), agent: choice.agent,
    ...(model.forecast || model.fallback?.used ? { fallback: slot ? `Fallback ${slot}` : "Fallback" } : {}),
    marks: model.from === "changed" ? ["Changed by you"] : model.from === "saved" ? ["Saved for every PRD"] : [],
  };
}

/** One line a plan row says about its model; `problem` for what keeps it from running. */
export interface RowNote { key: string; text: string; problem?: true }

/**
 * What a plan row says about its model beneath its title: why it can't run on it, why it runs on
 * another than its first choice, or why it has no fallback. A row whose choice simply runs says
 * nothing, and none lists its fallbacks (Kiln Follow Your Run UI AC-PLAN-02).
 */
export function rowNotes(model: ModelView, decision: LaunchDecisionView | undefined): RowNote[] {
  const notes: RowNote[] = [];
  const say = (key: string, text: string | undefined, problem = false) => { if (text && !notes.some(note => note.text === text)) notes.push({ key, text, ...(problem ? { problem: true as const } : {}) }); };
  const launched = model.state === "running_on" || model.state === "ran_on";
  say("problem", model.problem, true);
  const choices = model.choices ?? [];
  const used = choices.find(choice => choice.standing === "used");
  if (used?.why) say("billing", `It runs ${used.why}.`);
  // Nothing it could launch on: each choice's own reason, in order. One the fallback setting passes over isn't one.
  if (choices.length && !used) for (const choice of choices) if (choice.standing === "skipped" && choice.why && !(choice.slot === 0 && model.fallback?.forEverything)) say(`choice-${choice.slot}`, choice.slot === 0 ? choice.why : `${choicePosition(choice.slot)}: ${choice.why}`, true);
  const none = noFallbackNote(model);
  say("no-fallback", none);
  if (model.claudeCodeMissing && !none) say("stand-in", codexStandInNote(model, launched));
  const decided = launchDecisionNote(decision, !launched);
  say("launch-decision", decided);
  if (!decided) say("fallback-not-used", fallbackNotUsedNote(model.fallback));
  if (model.forecastAt && model.fallback?.first) say("first-choice", [`First choice: ${choiceLine(model.fallback.first)}.`, `Forecast as of ${model.forecastAt}.`, ...model.fallback.skipped ?? []].join(" "));
  say("forecast", forecastLine(model));
  return notes;
}

/**
 * The card's and phase detail's account of an activity that started on the fallback
 * (AC-FALLBACK-03; mockup 3): which limit read what against which threshold when it began,
 * what the first choice was, and that it finishes on the agent it started on.
 *
 *   fallbackStory(fallback, "phase", "Codex")
 *   // { heading: "This phase started on the fallback", body: "Claude Code's weekly limit was at 97% when the phase began, at or above your 95% threshold. The first choice was Claude Code · Fable 5.2 · high, which you chose. The phase finishes on Codex." }
 *
 * While the fallback is used for everything, the reason is that setting, in place of a limit
 * reading (Kiln Model Modes AC-WHEN-03; mockup 7, state E):
 *
 *   // { heading: "This phase started on the fallback", body: "The fallback is set to be used for everything, so the phase began on it without reading usage. The first choice was Claude Code · Fable 5.2 · high. The phase finishes on Codex." }
 */
export function fallbackStory(fallback: FallbackView | undefined, noun: string, agent: string | undefined): { heading: string; body: string } | undefined {
  if (!fallback?.used) return undefined;
  const position = fallback.slot ? ` (Fallback ${fallback.slot})` : "";
  const earlier = fallback.skipped?.length ? " " + fallback.skipped.join(" ") : "";
  const first = fallback.first ? ` The first choice was ${choiceLine(fallback.first)}${fallback.from === "changed" ? ", which you chose" : ""}.` : "";
  const finishes = agent ? ` The ${noun} finishes on ${agent}.` : "";
  if (!fallback.limit) return { heading: `This ${noun} started on the fallback${position}`, body: `The fallback is set to be used for everything, so the ${noun} began on it without reading usage.${first}${finishes}${earlier}` };
  const limit = fallback.limit.percent === undefined ? `${limitPhrase(fallback.limit)} when the ${noun} began` : `${limitPhrase(fallback.limit)} when the ${noun} began, at or above your ${fallback.threshold}% threshold`;
  return { heading: `This ${noun} started on the fallback${position}`, body: `${limit}.${first}${finishes}${earlier}` };
}

/**
 * Why a launch ran, or would have run, on a fallback or a stand-in, as a row says it where no
 * phase detail can, or a phase detail says it of a launch no session came of: a finished requirements
 * stage, a phase finished in an earlier execution, or an activity held before its first session (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04).
 *
 *   launchDecisionNote({ fallback: { used: true, slot: 2, forEverything: true, first, skipped } }, false)
 *   // "Why Fallback 2: the fallback is set to be used for everything. The first choice was Claude Code · Fable 5.2 · high. Fallback 1 (Codex): Codex isn't signed in."
 *
 * `unlaunched`: nothing started on it, so the row may now forecast another choice.
 */
export function launchDecisionNote(decision: LaunchDecisionView | undefined, unlaunched: boolean): string | undefined {
  const fallback = decision?.fallback;
  if (!fallback?.used) return [unlaunched ? codexStandInNote(decision, true) : undefined, fallbackNotUsedNote(fallback)].filter(Boolean).join(" ") || undefined;
  const name = fallback.slot ? `Fallback ${fallback.slot}` : "the fallback";
  const why = !fallback.limit ? "the fallback is set to be used for everything" : `${limitPhrase(fallback.limit)}${fallback.limit.percent === undefined ? "" : `, at or above your ${fallback.threshold}% threshold`}`;
  const first = fallback.first ? ` The first choice was ${choiceLine(fallback.first)}${fallback.from === "changed" ? ", which you chose" : ""}.` : "";
  return `${unlaunched ? `The latest launch chose ${name}` : `Why ${name}`}: ${why}.${first}${fallback.skipped?.length ? ` ${fallback.skipped.join(" ")}` : ""}`;
}

/** What a plan read ran on, as the run's plan and the home screen's plan line carry it. */
export type PlanReadFacts = Pick<ModelView, "fallback" | "claudeCodeMissing" | "substituteSlot" | "savedPrimary"> & { ranOn?: ChoiceView; agent?: string | undefined };

/**
 * What the requirements plan was read on, and why when that wasn't simply its first choice: a fallback,
 * a limit that opened the list, or Codex standing in because Claude Code isn't installed (Kiln Cursor
 * CLI and Ordered Fallbacks AC-MODEL-06, AC-ROUTE-04): the run's plan and the home screen's plan line both say it.
 * `explainedOnly`: nothing for a read that ran on its first choice and didn't fail, as the home screen
 * shows it, where a bare "Read on …" says nothing a person needs.
 *
 *   planReadRouteText({ agent: "Codex", ranOn, fallback: { used: true, slot: 1, forEverything: true, first } }, "read")
 *   // "Read on Codex · GPT Sol 6.2 · high. This plan read started on the fallback (Fallback 1). The fallback is set to be used for everything, so the plan read began on it without reading usage. The first choice was Claude Code · Fable 5.2 · high. The plan read finishes on Codex."
 */
export function planReadRouteText(facts: PlanReadFacts, status: "reading" | "read" | "failed" | "none", explainedOnly = false): string | undefined {
  const verb = { reading: "Reading on", read: "Read on", failed: "The read ran on", none: "The read ran on" }[status];
  const story = fallbackStory(facts.fallback, "plan read", facts.agent);
  const why = [codexStandInNote(facts, true), story ? `${story.heading}. ${story.body}` : fallbackNotUsedNote(facts.fallback)].filter(Boolean);
  if (explainedOnly && !why.length && status !== "failed") return undefined;
  return [facts.ranOn ? `${verb} ${choiceLine(facts.ranOn)}.` : undefined, ...why].join(" ") || undefined;
}

/**
 * What the Preflight row's name says beneath it: the work the next one stands before, a phase by its
 * number (Kiln Follow Your Run UI AC-MODELS-04).
 *
 *   preflightHelp({ preflight: { planned: { before: "3" } } })  // "Access check before phase 3"
 */
export function preflightHelp(snapshot: Pick<Snapshot, "preflight">): string {
  const before = snapshot.preflight?.planned?.before;
  if (before === undefined || before === "build" || before === "end") return ROW_HELP.preflight;
  if (/^\d/.test(before)) return `Access check before phase ${before}`;
  return `Access check before the ${before.includes("delivery") ? "delivery audit" : before.includes("test") ? "test audit" : "final pull request"}`;
}

/** Model defaults' families are read separately from the live snapshot, again when any provider's list changes: read after the page opened, refused, or offering other models or efforts (Kiln Follow Your Run UI AC-MODELS-02). */
export function modelCatalogKey(agents: Snapshot["agents"]): string {
  return JSON.stringify(agents.map(agent => [agent.agentId, agent.installed, agent.pending, agent.modelListError, agent.models?.map(model => [model.value, model.displayName, model.efforts])]));
}
