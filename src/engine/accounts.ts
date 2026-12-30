// The Accounts card's entries for a run's pages and `kiln account` (Kiln Accounts and Usage
// technical design, "The Accounts Card"): the snapshot's `accounts`. The engine gathers what the
// entries are built from (`Engine.accountsContext`); `buildAccounts` turns it into entries with no
// file access, so every rule here is tested on its own as well as through the engine.
import type { AgentAccount } from "../agents/metadata.js";
import { creditWords } from "../agents/usage-figures.js";
import type { ModelEntry } from "../account/model-list.js";
import type { BillingCard } from "../billing/cards.js";
import { codexPlanName } from "../billing/codex.js";
import { CURSOR_OTHER_LABEL, countedFor, recordedLimit } from "../models/counted-limits.js";
import { installRemedy, signInRemedy } from "./activity-models.js";
import { shownPercent } from "../agents/antigravity-models.js";
import type { Thresholds } from "../models/thresholds.js";
import { AGENT_IDS, AGENT_NAMES, type AgentId } from "../state/records.js";
import type { AccountReading, AccountReadingLimit } from "./account-readings.js";
import type { AccountEntry, AccountLimit, AccountTag, AccountsView, Closeness } from "./accounts-view.js";
import type { Engine } from "./engine.js";
import type { ModelsTableView } from "./models-tab.js";

/** A limit as the decision recorded it: the reader's own label. */
export interface RecordedLimit { agentId: AgentId; label: string }
/** Where a route preview starts an activity: the agent and the model it runs there. */
export interface RoutePick { agentId: AgentId; model: string }

/**
 * One agent's usage as a second route preview takes it (technical design, "What happens next"):
 * every limit below the agent's threshold, and, with `past`, that one limit at it.
 */
export interface UsageAdjust { agentId: AgentId; threshold: number; past?: { label: string; kind: string } }

/** What the entries are built from, gathered by the engine (`Engine.accountsContext`). */
export interface AccountsContext {
  /** Each installed agent's account reading. */
  readings: AccountReading[];
  /** The installed agents. */
  installed: AgentId[];
  /** The agents the run needs (`neededBy`), installed or not. */
  needed: AgentId[];
  /** Why a needed agent can't be used: not installed, not signed in, a readiness problem. */
  problems: Partial<Record<AgentId, string>>;
  /** Each agent's model list, which names Codex's model-scoped buckets for the counted-limits rule. */
  models: Partial<Record<AgentId, ModelEntry[] | undefined>>;
  /** The fallback setting in force; one model reads as never. */
  policy: "never" | "threshold" | "everything";
  /**
   * Each agent's threshold, only while the threshold setting is in force. With `rule`, each
   * agent's figure in force now, for the phases on its account (Kiln Parallel Phases AC-THRESH-01).
   */
  thresholds?: Thresholds;
  /** With In parallel chosen and the threshold setting in force: the number chosen and each agent's own threshold. */
  rule?: { maximum: number; own: Thresholds };
  /** The phases holding a place, by the agent each is on: how many, and the plan position of the earliest. */
  phasesOn?: Partial<Record<AgentId, { count: number; first: number }>>;
  /**
   * More than one phase holds a place (Kiln Parallel Phases AC-CARD-01): every account a phase is
   * on is In use, those lead, and the subject is the next activity, which tags the rest.
   */
  several?: true;
  /** While a preflight works beside phases: every agent it and they are on, each In use. */
  besideOn?: AgentId[];
  /** With `rule`: the figure the next activity would meet on each agent, beside the phases on it that it needn't wait for (AC-THRESH-02). */
  nextMeets?: Thresholds;
  /** With `several`: each phase in progress that started on a fallback because a limit was at or above the figure it met. */
  handovers?: { name: string; to: AgentId; limit: RecordedLimit; firstModel: string; met?: number }[];
  /** The run is on the Paused page, which shows how to switch accounts. */
  paused: boolean;
  /** A read a Refresh started is in flight. */
  refreshing: boolean;
  /** The activity the tags are about (`inUseAgent`'s rules); absent when there is none. */
  subject?: {
    /** As a sentence names it: "phase 3", "the preflight". */
    name: string;
    /** The subject is in Needs you, waiting or being implemented, so its agent is In use now. */
    inUse: boolean;
    /** The agent it runs on, or with none in use, will run on (`forecastAgent`). */
    agentId: AgentId;
    /** The model it runs or will run on there. */
    model: string;
    /** Its ordered positions from the settings in force (`routesFor`): 0 is the first choice. */
    positions: { agentId: AgentId; slot: number }[];
    /** The agent it continues on (started, held or recovering) with the place its saved decision launched it from. */
    continuing?: { agentId: AgentId; place: number };
    /** Its started session began on a fallback because a limit was at or above a threshold; `met`, with `rule`, the figure it met. */
    started?: { to: AgentId; limit: RecordedLimit; firstModel: string; met?: number };
  };
  /** The first activity that hasn't started, from the subject on; absent when none follows. */
  next?: {
    /** Mid-sentence, as the line names it: "the next phase", "phase 4", "the preflight". */
    name: string;
    /** Kiln can't tell whether it started, so the heads-up names nothing. */
    unknown?: true;
    /** A held launch decision's or a recovering attempt's pick, which no preview replaces: the choices and the preview say where new work goes after it. */
    pick?: RoutePick;
    /** The route preview for it, with one agent's usage adjusted when given. */
    preview?: (adjust?: UsageAdjust) => RoutePick;
    /** Its choices in order, each marked when the launch would pass its account over for usage, or can't use it for another reason. */
    choices?: (RoutePick & { usedUp?: true; unusable?: true })[];
  };
  /** The agents the PRD's choices name: what the Models tab's table shows, each choice made on the plan, and the model saved for a skill a stage still to run uses. */
  named: AgentId[];
  /** The agent the last work ran on, when nothing is in progress or next. */
  last?: AgentId;
}

/** The run's `accounts`, as the snapshot carries it. `currentKey`: the activity in Needs you, else waiting, else implementing. */
export function accountsView(engine: Engine, currentKey: string | undefined, paused: boolean, cards: BillingCard[], models = engine.modelsTab.view()): AccountsView {
  const context = engine.accountsContext(currentKey, paused);
  return buildAccounts({ ...context, named: [...new Set([...tableAgents(models.table), ...context.named])] }, cards);
}

/** The agents the Models tab's table shows: under One for everything the one model's, and those of the rows that are over, which stay in view. */
export function tableAgents(table: ModelsTableView | undefined): AgentId[] {
  if (!table) return [];
  const rows = Object.values(table.rows).filter(row => table.mode === "recommended" || !row.canChange);
  return [...new Set([...(table.mode === "one_model" ? [table.oneModel] : []), ...rows.flatMap(row => [row.first, ...row.fallbacks])].map(side => side.agentId))];
}

const TAG_ORDER: Record<AccountTag, number> = { in_use: 0, first_choice: 1, fallback: 2, used_later: 3, not_used: 4 };
/** A limit at or above this percent is marked near, as today. */
const NEAR = 80;

interface Place { tag: AccountTag; slot?: 1 | 2 }
/** A limit as an entry shows it, with the reading's own label and kind kept for the line's lookups. */
interface ShownLimit { shown: AccountLimit; reading: AccountReadingLimit }

/**
 * Every entry of the Accounts card, the lead entry first (technical design, "The Accounts Card").
 *
 *   buildAccounts(context, cards)
 *   // { readAt, reading: false, entries: [{ id: "claude_code:…", tag: "in_use", limits: [{ label: "Weekly", percent: 84, near: true }], threshold: 95, next: { state: "close", … } }, …] }
 */
export function buildAccounts(context: AccountsContext, cards: BillingCard[]): AccountsView {
  const subject = context.subject;
  const places = placesOf(context);
  const phasesOn = context.phasesOn ?? {};
  // With several phases in progress the entry most phases are on leads, on a tie the one the earliest phase is on (AC-CARD-01).
  const busiest = AGENT_IDS.filter(agentId => phasesOn[agentId]).sort((a, b) => phasesOn[b]!.count - phasesOn[a]!.count || phasesOn[a]!.first - phasesOn[b]!.first);
  const leadAgent = context.several ? busiest[0] : subject?.agentId;
  const groups: { agentId: AgentId; entries: AccountEntry[]; limits: ShownLimit[] }[] = [];
  for (const agentId of AGENT_IDS) {
    const reading = context.readings.find(one => one.agentId === agentId);
    const needed = context.needed.includes(agentId);
    const signedIn = reading !== undefined && reading.status !== "signed_out";
    let place = places.get(agentId) ?? { tag: needed ? "used_later" : "not_used" };
    // The lead entry is never Used later or Not used by this run.
    if (agentId === leadAgent && (place.tag === "used_later" || place.tag === "not_used")) place = { tag: "first_choice" };
    // An agent the run doesn't need with no account to read shows no billing card: any it holds is from an earlier sign-in.
    const own = !needed && !signedIn ? [] : cards.filter(card => card.agentId === agentId);
    const card = own.find(one => !conflicts(one, reading));
    const { entry, limits } = accountEntry(context, agentId, reading, card, place, signedIn);
    const followers = own.filter(one => one !== card).map(one => cardEntry(one, place));
    // A card left from the last account signed in can hold the agent's plain id, as the entry does without a card: a page lists entries by id.
    for (const follower of followers) if (follower.id === entry.id) follower.id = `${follower.id}:card`;
    groups.push({ agentId, entries: [entry, ...followers], limits });
  }
  const lead = groups.find(group => group.agentId === leadAgent);
  if (lead && context.paused) lead.entries[0]!.switchAccount = true;
  const named = new Set([...context.named, ...(subject?.positions ?? []).map(position => position.agentId)]);
  const inUse = (agentId: AgentId) => context.besideOn?.includes(agentId) || (context.several ? !!phasesOn[agentId] : agentId === (subject?.agentId ?? context.last));
  for (const group of groups) for (const entry of group.entries) {
    entry.shown = inUse(group.agentId) ? "in_use" : named.has(group.agentId) ? "named" : "other";
    Object.assign(entry, fallsTo(context, group.agentId));
  }
  for (const { agentId, closeness } of closenessOf(context, groups)) {
    const group = groups.find(one => one.agentId === agentId);
    if (group) group.entries[0]!.closeness = closeness;
  }
  if (subject?.started) {
    const group = groups.find(one => one.agentId === subject.started!.limit.agentId);
    if (group) group.entries[0]!.handedOver = handedOver(group, subject.started, subject.name, context);
  }
  for (const handed of context.handovers ?? []) {
    const group = groups.find(one => one.agentId === handed.limit.agentId);
    if (!group) continue;
    (group.entries[0]!.phasesHandedOver ??= []).push(handedOver(group, handed, handed.name, context));
  }
  const rank = (group: (typeof groups)[number]): number[] => {
    const head = group.entries[0]!;
    const on = phasesOn[group.agentId];
    // Every account a phase is on comes first, the one most phases are on leading (AC-CARD-01); the rest as for the next activity.
    const placed = context.several ? on ? [0, -on.count, on.first] : [1, 0, 0] : [];
    return [...placed, group === lead ? -1 : TAG_ORDER[head.tag], head.slot ?? 0, AGENT_IDS.indexOf(group.agentId)];
  };
  groups.sort((a, b) => { const [x, y] = [rank(a), rank(b)]; return x.reduce((order, value, index) => order || value - y[index]!, 0); });
  const entries = groups.flatMap(group => group.entries);
  const times = entries.flatMap(entry => entry.readAt ? [entry.readAt] : []).sort((a, b) => Date.parse(a) - Date.parse(b));
  return { ...(times[0] ? { readAt: times[0] } : {}), reading: context.refreshing, entries };
}

/** A handed-over line's facts; with In parallel chosen a started session names the limit and the figure it met (Kiln Parallel Phases AC-THRESH-02). */
function handedOver(group: { agentId: AgentId; limits: ShownLimit[] }, handed: { to: AgentId; limit: RecordedLimit; firstModel: string; met?: number }, activity: string, context: AccountsContext): NonNullable<AccountEntry["handedOver"]> {
  const base = { activity, to: { agentId: handed.to, agent: AGENT_NAMES[handed.to] } };
  if (handed.met !== undefined) {
    const row = group.limits.find(limit => limit.reading.label === handed.limit.label);
    return { ...base, limit: row?.shown.label ?? handed.limit.label, met: handed.met };
  }
  return { ...base, ...handedLimit(group.limits, handed.limit, handed.firstModel, context.models[group.agentId]) };
}

/**
 * Each agent's place for the subject (AC-ACCT-02): In use now, else its first position. An agent
 * the subject continues on that holds no position takes the place its decision launched it from,
 * and any agent holding that place gives it up.
 */
function placesOf(context: AccountsContext): Map<AgentId, Place> {
  const places = placesForSubject(context);
  // A preflight beside phases and each of those phases is work in progress, so each one's account is In use.
  for (const agentId of context.besideOn ?? []) places.set(agentId, { tag: "in_use" });
  return places;
}

function placesForSubject(context: AccountsContext): Map<AgentId, Place> {
  const places = new Map<AgentId, Place>();
  const subject = context.subject;
  if (!subject) {
    if (context.several) for (const agentId of AGENT_IDS) if (context.phasesOn?.[agentId]) places.set(agentId, { tag: "in_use" });
    return places;
  }
  const held = new Map<AgentId, number>();
  for (const position of subject.positions) if (!held.has(position.agentId)) held.set(position.agentId, position.slot);
  const continuing = subject.continuing;
  if (continuing && !held.has(continuing.agentId)) {
    for (const [agentId, slot] of held) if (slot === continuing.place) held.delete(agentId);
    held.set(continuing.agentId, continuing.place);
  }
  for (const [agentId, slot] of held) places.set(agentId, slot === 0 ? { tag: "first_choice" } : { tag: "fallback", slot: slot === 2 ? 2 : 1 });
  if (subject.inUse) places.set(subject.agentId, { tag: "in_use" });
  // While more than one phase holds a place, every account a phase is on is In use (Kiln Parallel Phases AC-CARD-01).
  if (context.several) for (const agentId of AGENT_IDS) if (context.phasesOn?.[agentId]) places.set(agentId, { tag: "in_use" });
  return places;
}

/** Whether a billing card names a payer other than the one the account reading names. */
function conflicts(card: BillingCard, reading: AccountReading | undefined): boolean {
  const billed = card.reading;
  if (!billed || !reading) return false;
  const differs = (a: string | undefined, b: string | undefined) => a !== undefined && b !== undefined && a !== b;
  return differs(billed.email, reading.email) || differs(billed.orgId, reading.orgId) || differs(billed.accountId, reading.accountId);
}

function accountEntry(context: AccountsContext, agentId: AgentId, reading: AccountReading | undefined, card: BillingCard | undefined, place: Place, signedIn: boolean): { entry: AccountEntry; limits: ShownLimit[] } {
  // An Antigravity account signed in with a Gemini API key or a Cloud project is charged separately, with no plan limits (AC-LIMIT-01).
  const separate = card?.billed === "separate" || agentId === "antigravity" && signedIn && (reading?.accountKind === "api_key" || reading?.accountKind === "cloud_project");
  // Claude Code billed through an API key, a provider or its settings: the account that pays isn't the subscription
  // its sign-in names, so the entry is that payer's, with no subscription limits (AC-PAY-01).
  const payer = separate || agentId === "claude_code" && !!card?.reading?.route && card.reading.route !== "subscription";
  const threshold = context.thresholds?.[agentId];
  const limits = payer || !signedIn || !reading ? [] : shownLimits(agentId, reading, threshold);
  const read = limits.filter(limit => limit.shown.state === "read");
  const top = recordedLimit(read.map(limit => limit.shown));
  const needed = context.needed.includes(agentId);
  // An agent the run doesn't need with no account to read still has an entry, saying how to install it or sign in (AC-ACCT-01).
  const noAccount = needed || signedIn ? undefined : !context.installed.includes(agentId) ? { reason: "not_installed" as const, remedy: installRemedy(agentId) } : { reason: "signed_out" as const, remedy: signInRemedy(agentId) };
  const problem = needed ? context.problems[agentId] ?? (signedIn ? undefined : `${AGENT_NAMES[agentId]} isn't signed in. Sign in in a terminal, then press Refresh in the Accounts card.`) : undefined;
  // Who pays for an Antigravity account charged separately: the key, as `agy` shows it, or the Cloud project.
  const separatePayer = agentId === "antigravity" && separate ? reading?.accountKind === "api_key" ? "Gemini API key" : "Google Cloud project" : undefined;
  // Who is signed in to Antigravity reads as unknown when its log doesn't say, never guessed (AC-LIMIT-01); the billing line says when the plan is unknown.
  const unreadSignIn = agentId === "antigravity" && signedIn && !!reading && !reading.email ? ANTIGRAVITY_SIGN_IN_UNKNOWN : undefined;
  const identity = separatePayer ?? (payer ? card?.reading?.route === "metered" && card.reading.orgId ? `Organization ${card.reading.orgId}` : card?.identity : signedIn ? reading?.email ?? unreadSignIn : undefined);
  // Its plan reads as unknown too when the plan read gave none: Model defaults' entry has no billing line to say so.
  const unreadPlan = agentId === "antigravity" && !!reading && reading.status !== "unread" ? ANTIGRAVITY_PLAN_UNKNOWN : undefined;
  const reportedPlan = agentId === "codex" && reading?.plan ? codexPlanName(reading.plan) : reading?.plan;
  const plan = separatePayer ?? (payer ? card?.plan : signedIn ? reportedPlan ?? unreadPlan : undefined);
  const billingLine = billingLineOf(agentId, signedIn ? reading : undefined, card);
  const billingSummary = !payer && plan && billingLine && reading ? billingSummaryOf(agentId, reading) : undefined;
  // A failed attempt has its own line; any other reason the limits read Unknown is told here.
  const usageProblem = reading && !reading.failed && limits.some(limit => limit.shown.state === "unknown") ? reading.usageProblem : undefined;
  const entry: AccountEntry = {
    id: card?.id ?? `${agentId}:`, agentId, agent: AGENT_NAMES[agentId], tag: place.tag, shown: "other", ...(place.slot ? { slot: place.slot } : {}),
    ...(context.subject ? { subject: context.subject.name } : {}),
    ...(identity ? { identity } : {}), ...(plan ? { plan } : {}),
    ...(problem ? { problem } : {}),
    ...(noAccount ? { noAccount } : {}),
    usage: separate ? "separate" : !signedIn ? "none" : payer ? "unknown" : read.length || limits.some(limit => limit.shown.state === "not_reported") ? "read" : "unknown",
    limits: limits.map(limit => limit.shown),
    ...(top ? { headline: { label: top.label, percent: top.percent!, ...(top.resetsAt ? { resetsAt: top.resetsAt } : {}), ...(top.resetsOn ? { resetsOn: top.resetsOn } : {}) } } : {}),
    ...(usageProblem ? { usageProblem } : {}),
    ...(billingLine ? { billingLine } : {}),
    ...(billingSummary !== undefined ? { billingSummary } : {}),
    ...(reading?.sandboxProblem ? { sandboxProblem: reading.sandboxProblem } : {}),
    ...(reading?.readAt ? { readAt: reading.readAt } : {}),
    ...(reading?.failed ? { failed: reading.failed } : {}),
    ...(reading?.reading ? { reading: true as const } : {}),
    ...(threshold !== undefined && read.length ? { threshold } : {}),
    ...(context.rule && threshold !== undefined && read.length ? { rule: { own: context.rule.own[agentId], maximum: context.rule.maximum, phases: context.phasesOn?.[agentId]?.count ?? 0 } } : {}),
    ...(context.several && context.phasesOn?.[agentId] ? { phases: context.phasesOn[agentId]!.count } : {}),
    ...(card ? { billing: card } : {}),
  };
  return { entry, limits };
}

/** A billing card of an agent beyond the account's own: no limits, billed separately or unknown. */
function cardEntry(card: BillingCard, place: Place): AccountEntry {
  return {
    id: card.id, agentId: card.agentId, agent: AGENT_NAMES[card.agentId], tag: place.tag, shown: "other", ...(place.slot ? { slot: place.slot } : {}),
    ...(card.identity ? { identity: card.identity } : {}), ...(card.plan ? { plan: card.plan } : {}),
    usage: card.billed === "separate" ? "separate" : "unknown", limits: [], billingLine: separateLine(card), billing: card,
  };
}

/** Each limit under the card's name, marked near and, against the agent's threshold, past. */
function shownLimits(agentId: AgentId, reading: AccountReading, threshold: number | undefined): ShownLimit[] {
  const used = new Set<string>();
  const shown: ShownLimit[] = reading.limits.map(limit => {
    let label = limitName(agentId, limit);
    // Two rows never share a name on the card: a second keeps the reading's own label.
    if (used.has(label)) label = limit.label;
    used.add(label);
    const percent = limit.state === "read" ? limit.percent : undefined;
    // Antigravity's percent is shown whole and never rounded up, so 94.6% used never reads as a 95% threshold reached.
    const whole = percent !== undefined && agentId === "antigravity" ? shownPercent(percent) : percent;
    return { reading: limit, shown: {
      label, state: limit.state, ...(whole !== undefined ? { percent: whole } : {}),
      ...(limit.resetsAt ? { resetsAt: limit.resetsAt } : {}), ...(limit.resetsOn ? { resetsOn: limit.resetsOn } : {}),
      near: percent !== undefined && percent >= NEAR, ...(percent !== undefined && threshold !== undefined && percent >= threshold ? { past: true as const } : {}),
      ...(limit.scope ? { scope: limit.scope } : {}), ...(limit.modelSlug ? { modelSlug: limit.modelSlug } : {}), ...(limit.limitName ? { limitName: limit.limitName } : {}),
    } };
  });
  // The provider reports no figure for this plan, or Claude Code reports no 5-hour window: Not reported, never 0%.
  const missing = (label: string, kind: string): ShownLimit => ({ reading: { label, kind, state: "not_reported" }, shown: { label, state: "not_reported", near: false } });
  if (reading.status === "read" && reading.notReported !== undefined && !shown.length) return agentId === "cursor" ? [] : [missing("5-hour", "session"), missing("Weekly", "weekly_all")];
  if (agentId === "claude_code" && reading.status === "read" && shown.length && !reading.limits.some(limit => limit.kind === "session")) shown.push(missing("5-hour", "session"));
  // Cursor CLI reports its pool for Cursor's own models and gives no figure for the pool other providers' models draw on.
  if (agentId === "cursor" && reading.status === "read" && shown.some(limit => limit.shown.state === "read")) shown.push(missing(CURSOR_OTHER_LABEL, "monthly"));
  return shown;
}

/**
 * A limit's name on the card (AC-ACCT-03; technical design, "Limit names"): Claude Code's from its
 * kind, Codex's from its window with the model it covers, Cursor's from its pool. Any other row
 * keeps the reading's label.
 *
 *   limitName("codex", { label: "codex · primary", durationMinutes: 300, … })                     // "5-hour"
 *   limitName("codex", { label: "…", durationMinutes: 10080, limitName: "GPT Astra", … })       // "Weekly · GPT Astra"
 *   limitName("claude_code", { kind: "weekly_scoped", scope: { by: "model", name: "Fable" }, … })  // "Weekly · Fable"
 */
export function limitName(agentId: AgentId, limit: Pick<AccountReadingLimit, "label" | "kind" | "scope" | "durationMinutes" | "limitName" | "modelSlug">): string {
  if (agentId === "claude_code") {
    if (limit.kind === "session") return "5-hour";
    if (limit.kind === "weekly_all") return "Weekly";
    if (limit.kind === "weekly_scoped" && limit.scope) return `Weekly · ${limit.scope.name}`;
    return limit.label;
  }
  if (agentId === "codex") {
    const window = limit.durationMinutes === 300 ? "5-hour" : limit.durationMinutes === 10080 ? "Weekly" : undefined;
    if (!window) return limit.label;
    const model = limit.limitName ?? limit.modelSlug;
    return model ? `${window} · ${model}` : window;
  }
  return limit.label;
}

/**
 * How the account is billed, from its account reading (technical design, "Details and separate
 * charges"): the plan, then the credits or on-demand setting where it has them. An account billed
 * outside a subscription says so from its card.
 *
 *   billingLineOf("cursor", { onDemand: { state: "off" }, … })  // "Cursor plan. On-demand spending is off."
 */
export function billingLineOf(agentId: AgentId, reading: AccountReading | undefined, card: BillingCard | undefined): string | undefined {
  if (card?.billed === "separate") return separateLine(card);
  // Before the first attempt Kiln knows nothing of how the account is billed.
  if (!reading || reading.status === "unread") return card ? separateLine(card) : undefined;
  if (agentId === "claude_code") {
    if (card && card.reading?.route && card.reading.route !== "subscription") return separateLine(card);
    const extra = reading.extraUsage;
    return `Claude subscription.${extra ? extra.enabled ? ` Usage credits apply past the plan allowance${extra.limit ? `, up to ${extra.limit} a month` : ""}.` : " Usage credits are off." : ""}`;
  }
  if (agentId === "codex") {
    const words = codexCredits(reading);
    return words ? `ChatGPT plan. ${words}` : "ChatGPT plan.";
  }
  if (agentId === "antigravity") return antigravityBillingLine(reading);
  return `Grok Build plan. ${onDemandWords(reading.onDemand)}`;
}

function codexCredits(reading: AccountReading): string {
  const credit = reading.credits?.find(one => one.balance !== undefined || one.hasCredits !== undefined);
  if (!credit) return "";
  if (credit.balance !== undefined) return `${creditWords(credit.balance)} workspace credits available.`;
  return credit.hasCredits ? "Workspace credits available." : "No workspace credits.";
}

function billingSummaryOf(agentId: AgentId, reading: AccountReading): string | undefined {
  if (agentId === "claude_code") return reading.extraUsage?.enabled ? undefined : reading.extraUsage ? "Usage credits off" : "";
  if (agentId === "antigravity") return !reading.aiCredits ? "" : reading.aiCredits === "unknown" ? "AI credit status unknown" : `AI credits ${reading.aiCredits}`;
  if (agentId === "cursor") return onDemandWords(reading.onDemand);
  if (agentId === "codex") return codexCredits(reading);
  return undefined;
}

/** Who is signed in to Antigravity CLI, when its log doesn't say (AC-LIMIT-01). */
export const ANTIGRAVITY_SIGN_IN_UNKNOWN = "Signed-in account unknown";
/** Antigravity CLI's plan, when Kiln couldn't read one (AC-LIMIT-01). */
export const ANTIGRAVITY_PLAN_UNKNOWN = "Plan unknown";

/**
 * Antigravity CLI's billing line (AC-BILL-03): the plan, or who bills, then AI credits where the
 * account can use them. A setting Kiln couldn't read is unknown, never off.
 *
 *   antigravityBillingLine({ plan: "Google AI Pro", aiCredits: "off", … })  // "Google AI Pro plan. AI credits are off."
 *   antigravityBillingLine({ accountKind: "api_key", … })                  // "Gemini API. Billed for each request."
 */
export function antigravityBillingLine(reading: Pick<AccountReading, "plan" | "accountKind" | "aiCredits">): string {
  if (reading.accountKind === "api_key") return "Gemini API. Billed for each request.";
  if (reading.accountKind === "cloud_project") return "Google Cloud project. Billed for each request.";
  const plan = reading.plan ? `${reading.plan} plan.` : `${ANTIGRAVITY_PLAN_UNKNOWN}.`;
  if (!reading.aiCredits) return plan;
  const credits = reading.aiCredits === "on" ? "AI credits are on." : reading.aiCredits === "off" ? "AI credits are off." : "Kiln couldn't read whether AI credits are on.";
  return `${plan} ${credits}`;
}

/** Cursor's on-demand setting in a sentence; with no good reading yet, that Kiln couldn't read it. */
function onDemandWords(onDemand: AccountReading["onDemand"]): string {
  if (!onDemand) return "Kiln couldn't read whether on-demand spending is on.";
  if (onDemand.state === "off") return "On-demand spending is off.";
  if (onDemand.state === "unknown") return "Kiln couldn't read whether on-demand spending is on.";
  if (!onDemand.limit) return "On-demand spending is on.";
  return /^No monthly/i.test(onDemand.limit) ? "On-demand spending is on, with no monthly limit." : `On-demand spending is on, up to ${onDemand.limit}.`;
}

/** A card's own line: "Anthropic API. Billed for each request." for one billed for each request. */
function separateLine(card: BillingCard): string {
  return card.reading?.route === "metered" && card.reading.provider === "Anthropic API" ? `${card.title}. Billed for each request.` : `${card.title}. ${card.line}`;
}

/** The highest read limit that counts for one model on the agent, by the launch decision's own rule. */
function countedTop(limits: ShownLimit[], model: string, models: ModelEntry[] | undefined): ShownLimit | undefined {
  const counted = limits.filter(limit => limit.shown.state === "read" && countedFor(limit.reading, model, models));
  const top = recordedLimit(counted.map(limit => limit.shown));
  return counted.find(limit => limit.shown === top);
}

/** The agent new work goes to from this one, by the order of the choices it stands in. */
function fallsTo(context: AccountsContext, agentId: AgentId): Pick<AccountEntry, "falls" | "lastFallback"> {
  const order = [context.next?.choices ?? [], context.subject?.positions ?? []].map(one => one.map(choice => choice.agentId)).find(one => one.includes(agentId));
  if (!order) return {};
  if (context.policy === "never") return { falls: "nowhere" };
  if (context.policy === "everything" && order[0] === agentId && order.length > 1) return { falls: "skipped" };
  const to = order.slice(order.lastIndexOf(agentId) + 1).find(one => one !== agentId);
  if (to) return { falls: { agentId: to, agent: AGENT_NAMES[to] } };
  return order[0] !== agentId ? { falls: "nowhere", lastFallback: true } : { falls: "nowhere" };
}

/** How far below its mark an account reads when its line first shows, where that comes before 80%. */
const WITHIN = 5;

/**
 * The lines about the next work (Kiln Follow Your Run UI AC-ACCOUNTS-02; technical design,
 * "Accounts"): one on the first account it passes over for usage, and one on the account it would
 * start on once that nears its mark. None with no work next, or while Kiln can't tell what is.
 *
 *   closenessOf(context, groups)  // [{ agentId: "claude_code", closeness: { state: "past", mark: 90, percent: 92, limit: "Weekly", beside: 2, activity: "phase 6", to: { agent: "Codex", … }, usedUp: [], … } }]
 */
function closenessOf(context: AccountsContext, groups: { agentId: AgentId; limits: ShownLimit[] }[]): { agentId: AgentId; closeness: Closeness }[] {
  const next = context.next;
  const start = next && !next.unknown ? next.pick ?? next.preview?.() : undefined;
  if (!next || !start) return [];
  const limitsOf = (agentId: AgentId) => groups.find(group => group.agentId === agentId)?.limits ?? [];
  const facts = (pick: RoutePick) => {
    const mark = context.thresholds ? context.nextMeets?.[pick.agentId] ?? context.thresholds[pick.agentId] : 100;
    const own = context.rule?.own[pick.agentId];
    const beside = own !== undefined && mark < own ? Math.round((own - mark) / 5) + 1 : undefined;
    const top = countedTop(limitsOf(pick.agentId), pick.model, context.models[pick.agentId]);
    return { top, base: { mark, activity: next.name, fallback: context.thresholds !== undefined, ...(top ? { limit: top.shown.label, percent: top.shown.percent! } : {}), ...(beside ? { beside } : {}) } };
  };
  const agent = (pick: RoutePick) => ({ agentId: pick.agentId, agent: AGENT_NAMES[pick.agentId] });
  const choices = next.choices ?? [];
  const at = choices.findIndex(choice => choice.agentId === start.agentId && choice.model === start.model);
  // The choice after this one that could still take work. With fallbacks always used, a refusal at the limit sends the work there.
  const after = choices.slice(at + 1).find(choice => choice.agentId !== start.agentId && !choice.unusable && !choice.usedUp);
  const others = choices.some(choice => choice.agentId !== start.agentId && !choice.unusable && !choice.usedUp);
  const settled = next.pick && others ? { settled: true as const } : {};
  // Back on a used-up choice, every other was looked at first. A choice settled earlier passed over only those before it.
  const passed = (next.pick ? choices.slice(0, Math.max(at, 0)) : at === -1 || choices[at]!.usedUp ? choices : choices.slice(0, at)).filter(choice => choice.usedUp);
  const first = passed[0];
  const lines: { agentId: AgentId; closeness: Closeness }[] = [];
  if (first) {
    const usedUp = [...new Set(passed.map(choice => choice.agentId))].filter(agentId => agentId !== first.agentId && agentId !== start.agentId).map(agentId => AGENT_NAMES[agentId]);
    lines.push({ agentId: first.agentId, closeness: { state: "past", ...facts(first).base, ...(start.agentId === first.agentId ? {} : { to: agent(start) }), ...(usedUp.length ? { usedUp } : {}) } });
    if (first.agentId === start.agentId) return lines;
  }
  const { top, base } = facts(start);
  if (!top) return lines;
  const percent = top.shown.percent!;
  const always = context.policy === "everything" && after ? { to: agent(after) } : {};
  if (percent >= base.mark) return [...lines, { agentId: start.agentId, closeness: { state: "past", ...base, ...settled, ...always } }];
  if (percent < Math.min(NEAR, base.mark - WITHIN)) return lines;
  const then = context.thresholds && next.preview ? next.preview({ agentId: start.agentId, threshold: base.mark, past: { label: top.reading.label, kind: top.reading.kind } }) : start;
  return [...lines, { agentId: start.agentId, closeness: { state: "close", points: base.mark - percent, ...base, ...settled, ...always, ...(then.agentId === start.agentId ? {} : { to: agent(then) }) } }];
}

/**
 * The limit a fallback in use names (AC-NEXT-03; technical design, "A fallback in use"): the row
 * with the recorded label while it reads past its threshold; for a label that names no row, the
 * highest past limit counted for the first choice's model; otherwise none.
 */
function handedLimit(limits: ShownLimit[], recorded: RecordedLimit, firstModel: string, models: ModelEntry[] | undefined): Pick<NonNullable<AccountEntry["handedOver"]>, "limit" | "resetsAt" | "resetsOn"> {
  const row = limits.find(limit => limit.reading.label === recorded.label);
  const named = row ? (row.shown.past ? row : undefined) : countedTop(limits.filter(limit => limit.shown.past), firstModel, models);
  if (!named) return {};
  return { limit: named.shown.label, ...(named.shown.resetsAt ? { resetsAt: named.shown.resetsAt } : {}), ...(named.shown.resetsOn ? { resetsOn: named.shown.resetsOn } : {}) };
}

/**
 * An agent's account as a second route preview reads it: each limit below the threshold, so its
 * usage no longer opens the list or skips it, and with `past` that one limit at the threshold.
 * Any other agent's account is unchanged.
 */
export function adjustedAccount(account: AgentAccount | undefined, agentId: AgentId, adjust: UsageAdjust | undefined): AgentAccount | undefined {
  if (!account || !adjust || adjust.agentId !== agentId) return account;
  const below = Math.max(0, adjust.threshold - 1);
  const limits = account.limits.map(limit => {
    const percent = limit.percent === undefined ? undefined : adjust.past && limit.label === adjust.past.label && limit.kind === adjust.past.kind ? Math.max(limit.percent, adjust.threshold) : Math.min(limit.percent, below);
    return percent === undefined ? limit : { ...limit, percent };
  });
  const adjusted: AgentAccount = { ...account, limits };
  // Codex's usage block reads as a limit at or above the threshold, so it is lifted with the rest.
  if (adjusted.codexUsage?.state === "blocked" && !adjusted.codexUsage.administrative) delete adjusted.codexUsage;
  return adjusted;
}
