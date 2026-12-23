// What the plan rows and the card say about each activity's tier and model (Kiln Phase Model
// Tiers AC-TIER-02, AC-PICK-02, AC-KEEP-01; mockups 1, 2 and 5).

import type { ChoiceStandingView, ChoiceView, FallbackView, LaunchDecisionView, LimitView, ModelView, TierView } from "../../../src/engine/activity-models.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { slotName, type BillingCard } from "../../../src/billing/cards.js";
import type { AccountEntry } from "../../../src/engine/accounts-view.js";
import type { Thresholds } from "../../../src/models/thresholds.js";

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
 * carries; a phase its own. A merge or push row offers none.
 *
 *   rowModelTarget({ id: "pr", kind: "final_delivery" })  // "pull_request"
 */
export function rowModelTarget(row: { id: string; kind?: string | undefined; plannedActivity?: boolean | undefined }): ModelTarget | undefined {
  if (row.kind === "delivery_audit" || row.kind === "test_audit") return "audits";
  if (row.kind === "preflight") return "preflight";
  if (row.kind === "final_delivery") return "pull_request";
  return (row.kind === undefined || row.kind === "implementation") && !row.plannedActivity ? { phase: row.id } : undefined;
}

type ModelSettings = Snapshot["settings"]["models"];

/**
 * The threshold an agent's limits are marked against, its own (Kiln Accounts and Usage
 * AC-THRESH-04), only while the threshold setting is in force: not under one model, Never or For
 * everything (Kiln Model Modes, "Launching").
 *
 *   thresholdInForce({ mode: "recommended", fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80 }, … } }, "cursor")  // 80
 */
export function thresholdInForce(models: Pick<ModelSettings, "mode" | "fallback">, agentId: AgentId): number | undefined {
  return models.mode === "recommended" && models.fallback.use === "threshold" ? models.fallback.thresholds[agentId] : undefined;
}

/** Where the settings in force are set, as an explanation names it. */
function settingsPlace(models: Pick<ModelSettings, "source"> | undefined): string {
  return models?.source === "prd" ? "this PRD's own settings" : "Model defaults";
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
 * Standard says where the model is set: Model defaults, this PRD's own settings, or the one model
 * while it runs everything (Kiln Model Modes AC-MODE-02, AC-SAVE-04).
 */
export function tierExplanation(tier: TierView, models?: Pick<ModelSettings, "mode" | "source">): TierExplanation {
  switch (tier.value) {
    case "demanding":
    case "mechanical":
      return { heading: `Why this phase is ${tier.value}`, body: tier.reason ?? "The phase document's Model tier line gives no reason.", source: FROM_LINE };
    case "standard":
      return { heading: "What standard means", body: models?.mode === "one_model"
        ? `Each phase document rates how capable a model its build needs. Standard is the usual rating. One model runs everything for now, and it is set in ${settingsPlace(models)}.`
        : `Each phase document rates how capable a model its build needs. Standard is the usual rating, and the model for it is set in ${settingsPlace(models)}.` };
    case "not_rated":
      return { heading: "What not rated means", body: "This phase document has no Model tier line, so Kiln treats the phase as standard." };
  }
}

/** One choice an editor offers: a model (a row's Change) or a family (Model defaults). */
export interface EditorOption { value: string; name: string; efforts: string[]; defaultEffort?: string | undefined; /** Antigravity CLI: the pair of limits it is listed under; null under no heading (AC-CHOOSE-02). */ group?: AntigravityPlace | undefined }
type AntigravityPlace = import("../../../src/agents/antigravity-models.js").AntigravityPlace;
/** An agent's choices in an editor; none while its list can't be read, with the reason. */
export interface EditorAgent { agentId: AgentId; agent: string; options: EditorOption[]; problem?: string | undefined }
type AgentId = import("../../../src/state/records.js").AgentId;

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

/**
 * The agents a model family editor offers, from `GET /api/model-defaults`: each agent's families
 * at their newest version, none for one whose list can't be read, with the reason.
 *
 *   familyEditorAgents([{ agentId: "claude_code", agent: "Claude Code", families: [{ family: "opus", familyName: "Opus", modelName: "Opus 5.5", efforts: ["high"] }] }])
 *   // [{ agentId: "claude_code", agent: "Claude Code", options: [{ value: "opus", name: "Opus, latest (Opus 5.5)", efforts: ["high"] }] }]
 */
export function familyEditorAgents(agents: { agentId: AgentId; agent: string; families: { family: string; familyName: string; modelName: string; efforts: string[]; defaultEffort?: string | undefined; group?: AntigravityPlace | undefined }[]; modelListError?: string | undefined }[]): EditorAgent[] {
  return agents.map(agent => ({ agentId: agent.agentId, agent: agent.agent, options: agent.families.map(one => ({ value: one.family, name: agent.agentId === "cursor" ? one.modelName : `${one.familyName}, latest (${one.modelName})`, efforts: one.efforts, defaultEffort: one.defaultEffort, ...(one.group !== undefined ? { group: one.group } : {}) })), ...(agent.families.length ? {} : { problem: agent.modelListError ?? `${agent.agent} offers no model families Kiln can read.` }) }));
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

/** One of the Models card's two labelled settings: what it is set to, and the line beneath when it has one. */
export interface CardSetting { value: string; sub?: string }

/**
 * The Models card's Using setting (Kiln Accounts and Usage AC-MODELS-01, AC-NAME-01; mockups 1
 * and 10 F): Model for each kind of work, or One model for everything with its agent, model and
 * effort beneath.
 *
 *   usingSetting({ mode: "recommended", oneModel })  // { value: "Model for each kind of work" }
 *   usingSetting({ mode: "one_model", oneModel: { agent: "Claude Code", familyName: "Opus", modelName: "Opus 5.5", effort: "high", … } })
 *   // { value: "One model for everything", sub: "Claude Code · Opus 5.5 · high" }
 */
export function usingSetting(models: Pick<ModelSettings, "mode" | "oneModel">): CardSetting {
  return models.mode === "one_model" ? { value: "One model for everything", sub: oneModelLine(models.oneModel) } : { value: "Model for each kind of work" };
}

/**
 * The thresholds the Models card lists under At each account's threshold (Kiln Accounts and
 * Usage AC-MODELS-01; technical design, "The Models card"): one for each agent whose account the
 * run uses (not tagged Not used) and that has usage limits (its usage `read` or `unknown`, so not
 * billed separately and not without an account), in the card's order, each agent once. The number
 * is the agent's threshold from the settings in force, never the entry's own `threshold`, so an
 * account whose reading failed keeps its place.
 *
 *   cardThresholds({ claude_code: 95, codex: 95, cursor: 80 }, [
 *     { agentId: "claude_code", agent: "Claude Code", tag: "in_use", usage: "read" },
 *     { agentId: "codex", agent: "Codex", tag: "fallback", usage: "unknown" },
 *     { agentId: "cursor", agent: "Cursor CLI", tag: "not_used", usage: "read" },
 *   ])  // "Claude Code 95% · Codex 95%"
 */
export function cardThresholds(thresholds: Thresholds, entries: readonly Pick<AccountEntry, "agentId" | "agent" | "tag" | "usage">[]): string {
  const named = new Set<AgentId>();
  const listed: string[] = [];
  for (const entry of entries) {
    if (entry.tag === "not_used" || (entry.usage !== "read" && entry.usage !== "unknown") || named.has(entry.agentId)) continue;
    named.add(entry.agentId);
    listed.push(`${entry.agent} ${thresholds[entry.agentId]}%`);
  }
  return listed.join(" · ");
}

/**
 * The Models card's Fallbacks setting (AC-MODELS-01's table; mockups 1 and 10 E and F): at a
 * threshold with each listed account's threshold beneath (`cardThresholds`), Off, Always, or Not
 * used while one model is in force, whatever the fallback setting says.
 *
 *   fallbacksSetting({ mode: "recommended", fallback: { use: "threshold", thresholds, … } }, entries)  // { value: "At each account's threshold", sub: "Claude Code 95% · Codex 95%" }
 *   fallbacksSetting({ mode: "recommended", fallback: { use: "never", … } }, entries)       // { value: "Off", sub: "A phase waits at its account's limit." }
 *   fallbacksSetting({ mode: "recommended", fallback: { use: "everything", … } }, entries)  // { value: "Always", sub: "Every phase runs on its fallback for now." }
 *   fallbacksSetting({ mode: "one_model", fallback }, entries)
 *   // { value: "Not used", sub: "One model has no fallback. At a usage limit this PRD waits and picks up again." }
 */
export function fallbacksSetting(models: Pick<ModelSettings, "mode" | "fallback">, entries: readonly Pick<AccountEntry, "agentId" | "agent" | "tag" | "usage">[]): CardSetting {
  if (models.mode === "one_model") return { value: "Not used", sub: "One model has no fallback. At a usage limit this PRD waits and picks up again." };
  switch (models.fallback.use) {
    case "never": return { value: "Off", sub: "A phase waits at its account's limit." };
    case "everything": return { value: "Always", sub: "Every phase runs on its fallback for now." };
    case "threshold": {
      const listed = cardThresholds(models.fallback.thresholds, entries);
      return listed ? { value: "At each account's threshold", sub: listed } : { value: "At each account's threshold" };
    }
  }
}

/**
 * The one model as the Models card names it under One model for everything.
 *
 *   oneModelLine({ agent: "Claude Code", familyName: "Opus", modelName: "Opus 5.5", effort: "xhigh", … })  // "Claude Code · Opus 5.5 · extra high"
 */
export function oneModelLine(one: Pick<ModelSettings["oneModel"], "agent" | "familyName" | "modelName" | "effort">): string {
  return [one.agent, one.modelName ?? one.familyName, one.effort ? effortWord(one.effort) : undefined].filter(Boolean).join(" · ");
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
 * The heads-up line on the next activity's row (AC-FALLBACK-04; mockup 3).
 *
 *   forecastLine({ choice, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95 })
 *   // "Or on Codex · GPT Sol 6.2 · extra high, if Claude Code is still at or above 95% when it launches."
 */
export function forecastLine(forecast: ModelView["forecast"]): string | undefined {
  if (!forecast) return undefined;
  const still = forecast.limit.percent === undefined ? `${forecast.limit.agent} still reports ${forecast.limit.label}` : `${forecast.limit.agent} is still at or above ${forecast.threshold}%`;
  return `Or on ${choiceLine(forecast.choice)}${forecast.slot ? ` (forecast: Fallback ${forecast.slot})` : ""}, if ${still} when it launches.${forecast.observedAt ? " Usage observed " + forecast.observedAt + "." : ""}${forecast.skipped?.length ? " " + forecast.skipped.join(" ") : ""}`;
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

/** Settings families are read separately from the live snapshot. Refresh when its native catalog changes. */
export function cursorCatalogKey(agents: Snapshot["agents"]): string {
  const cursor = agents.find(agent => agent.agentId === "cursor");
  return cursor ? JSON.stringify([cursor.installed, cursor.pending, cursor.modelListError, cursor.models?.map(model => model.value)]) : "";
}

/** What starting an activity fixes, under the Models tab's settings (Kiln Accounts and Usage AC-MODELS-01). Until the build starts, a requirements run's activities are stages (Kiln Requirements Stages AC-MODEL-05). */
export function keepsModelNote(snapshot: Snapshot): string {
  return `A ${snapshot.requirements && snapshot.feature.phasesTotal === 0 ? "stage" : "phase"} that has started keeps the model it started with.`;
}
