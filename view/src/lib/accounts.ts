// The Accounts card's words (Kiln Accounts and Usage AC-ACCT-02 to 05, AC-NEXT-01 to 03,
// AC-READ-02, AC-PAY-01), held to the approved mockups. The server decides every fact in
// `snapshot.accounts` a run's pages show; on Model defaults the page marks the limits itself from
// the thresholds in view, and each picker option sums its agent up in one headline
// (AC-DEFAULTS-01, AC-DEFAULTS-04, AC-THRESH-01, AC-THRESH-05).
import type { AccountEntry, AccountLimit } from "../../../src/engine/accounts-view.js";
import { countedFor, recordedLimit } from "../../../src/models/counted-limits.js";
import { AGENT_IDS, type AgentId } from "../../../src/state/agent-ids.js";
import type { ModelsTableView } from "../../../src/engine/models-tab.js";
import { POSITION_NAMES } from "../../../src/models/model-rows.js";
import { fallsBackWords, thresholdWithPhases } from "../../../src/models/thresholds.js";
import { clockTime, resetsIn } from "./time.js";

/** An entry's tag (AC-ACCT-02's table; Kiln Parallel Phases AC-CARD-01): "In use now", "In use by 2 phases", "Fallback 2", "Not used by this run". */
export function tagText(entry: Pick<AccountEntry, "tag" | "slot" | "phases">): string {
  switch (entry.tag) {
    case "in_use": return entry.phases !== undefined && entry.phases > 1 ? `In use by ${entry.phases} phases` : "In use now";
    case "first_choice": return "First choice";
    case "fallback": return `Fallback ${entry.slot ?? 1}`;
    case "used_later": return "Used later";
    case "not_used": return "Not used by this run";
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Cursor's reset day as a person reads it, with no time or zone: "Dec 14". A day in another form
 * is shown as the panel gave it.
 *
 *   resetDay("2026-12-14")  // "Dec 14"
 */
export function resetDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${month} ${Number(match[3])}` : day;
}

/**
 * When a limit resets, written after its name: "resets in 3d", "resets Dec 14", or nothing when
 * unknown or already passed.
 *
 *   resetWords({ resetsAt: "…" }, now)       // "resets in 2h 10m"
 *   resetWords({ resetsOn: "2026-12-14" }, now)  // "resets Dec 14"
 */
export function resetWords(limit: Pick<AccountLimit, "resetsAt" | "resetsOn">, now: Date): string {
  // A reset that has passed is waiting on the next reading: "resets in 0m" would read as a countdown.
  if (limit.resetsAt) return new Date(limit.resetsAt).getTime() > now.getTime() ? `r${resetsIn(limit.resetsAt, now).slice(1)}` : "";
  if (limit.resetsOn) return `resets ${resetDay(limit.resetsOn)}`;
  return "";
}

/**
 * The one line of an entry not used by this run (AC-ACCT-04): its highest reading with that limit's
 * reset, that it is charged separately, or that its usage is unknown.
 *
 *   headlineLine({ usage: "read", headline: { label: "Other models", percent: 64, resetsOn: "2026-12-14" } }, now)
 *   // "Other models 64% used, resets Dec 14"
 */
export function headlineLine(entry: Pick<AccountEntry, "usage" | "headline">, now: Date): string {
  if (entry.usage === "separate") return "Charged separately from a subscription";
  if (!entry.headline) return "Usage unknown";
  const reset = resetWords(entry.headline, now);
  return `${entry.headline.label} ${entry.headline.percent}% used${reset ? `, ${reset}` : ""}`;
}

/**
 * The one line of an agent the run doesn't need with no account to read (AC-ACCT-01).
 *
 *   noAccountLine({ reason: "signed_out", remedy: "Run `agent login` in a terminal, then press Refresh in the Accounts card." })
 *   // "Not signed in. Run `agent login` in a terminal, then press Refresh in the Accounts card."
 */
export function noAccountLine(noAccount: NonNullable<AccountEntry["noAccount"]>): string {
  return `${noAccount.reason === "not_installed" ? "Not installed" : "Not signed in"}. ${noAccount.remedy}`;
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Name the action at the tick. A last fallback must itself be below its mark to take new work. */
export function thresholdCaption(entry: Pick<AccountEntry, "falls" | "threshold" | "tag" | "lastFallback">): string | undefined {
  if (entry.threshold === undefined || entry.falls === "skipped") return undefined;
  if (typeof entry.falls === "object") return `Fall back to ${entry.falls.agent} at`;
  if (entry.falls === "nowhere") return entry.lastFallback || entry.tag === "fallback" ? "Eligible below" : undefined;
  return "Fallback at";
}

const COUNTS = ["", "one phase", "two phases", "three phases", "four phases", "five phases", "six phases"];
const count = (phases: number) => COUNTS[phases] ?? `${phases} phases`;
const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth"];

/**
 * The line beneath an account's limits: where new work goes from it, and at what figure (Kiln
 * Follow Your Run UI AC-ACCOUNTS-01). `resumes` is the PRD's setting for waiting out a usage limit.
 *
 *   fallsLine({ falls: { agent: "Codex" }, threshold: 90, rule: { own: 95, maximum: 2, phases: 2 } }, true)
 *   // "Falls back to Codex at 90% with two phases on it, 95% with one"
 */
export function fallsLine(entry: Pick<AccountEntry, "falls" | "threshold" | "rule">, resumes: boolean): string | undefined {
  const { falls, threshold, rule } = entry;
  if (falls === undefined) return threshold === undefined ? undefined : fallsBackWords(rule ? rule.own : threshold, rule);
  if (falls === "skipped") return "Nothing new starts here. Fallbacks are used for everything";
  if (falls === "nowhere") return resumes ? "Waits for the reset at a usage limit" : "Stops at a usage limit and shows you how to finish by hand";
  if (threshold === undefined) return `Falls back to ${falls.agent} at a usage limit`;
  const most = rule ? Math.max(rule.maximum, rule.phases) : 1;
  if (!rule || most === 1) return `Falls back to ${falls.agent} at ${rule?.own ?? threshold}%`;
  const rest = Array.from({ length: most - 1 }, (_, index) => most - 1 - index).map(phases => `${thresholdWithPhases(rule.own, phases)}% with ${count(phases).replace(/ phases?$/, "")}`);
  return `Falls back to ${falls.agent} at ${thresholdWithPhases(rule.own, most)}% with ${count(most)} on it, ${rest.join(", ")}`;
}

/** "weekly limit", "weekly Fable limit": a limit's name inside a sentence. */
const inSentence = (label: string) => `${label.charAt(0).toLowerCase()}${label.slice(1).replace(" · ", " ")} limit`;

/**
 * What the account the next work would use says once it nears or passes the figure that work would
 * meet there (Kiln Follow Your Run UI AC-ACCOUNTS-02).
 *
 *   closenessWords({ agent: "Claude Code", closeness: { state: "close", points: 4, to: { agent: "Codex" }, … } })
 *   // { headline: "4 points from falling back to Codex" }
 *   closenessWords({ agent: "Claude Code", closeness: { state: "past", percent: 92, mark: 90, beside: 2, activity: "phase 6", to: { agent: "Codex" }, … } })
 *   // { headline: "Phase 6 starts on Codex", detail: "Claude Code’s weekly limit is at 92%. A second phase only starts there below 90%." }
 */
export function closenessWords(entry: Pick<AccountEntry, "agent" | "closeness">): { headline: string; detail?: string } | undefined {
  const { closeness, agent } = entry;
  if (!closeness) return undefined;
  const { activity, to, mark, limit, percent, beside, fallback, settled } = closeness;
  if (closeness.state === "close") {
    const points = `${closeness.points} ${closeness.points === 1 ? "point" : "points"} from`;
    if (to) return { headline: `${points} falling back to ${to.agent}` };
    return fallback ? { headline: `${points} its ${mark}% mark`, ...(settled ? {} : { detail: `${capitalized(activity)} still starts there: no other choice can take it.` }) } : { headline: `${points} its usage limit` };
  }
  const reading = limit !== undefined ? `${agent}’s ${inSentence(limit)} is at ${percent}%.` : `${agent} is used up.`;
  const rule = !fallback || limit === undefined ? [] : [`${beside ? `A ${ORDINALS[beside] ?? `${beside}th`} phase` : "New work"} only starts there below ${mark}%.`];
  const usedUp = (closeness.usedUp ?? []).map(name => `${name} is used up.`);
  if (to) return { headline: `${capitalized(activity)} starts on ${to.agent}`, detail: [reading, ...rule, ...usedUp].join(" ") };
  return { headline: `${capitalized(activity)} still starts on ${agent}`, detail: [reading, ...usedUp, ...(fallback && !settled ? ["No other choice can take it."] : [])].join(" ") };
}

/** Whose account signs in, on the button that offers another (AC-ACCOUNTS-02): "Claude", "Codex". */
export const ACCOUNT_OF: Record<AgentId, string> = { claude_code: "Claude", codex: "Codex", cursor: "Grok Build", antigravity: "Antigravity" };

/**
 * The first choice's line when an activity started on a fallback (AC-NEXT-03).
 *
 *   handedOverLine({ activity: "phase 4", to: { agent: "Codex" }, limit: "Weekly" }, now)
 *   // "Past its threshold on Weekly. Phase 4 started on Codex."  (no reset known, or it has passed)
 */
export function handedOverLine(handedOver: NonNullable<AccountEntry["handedOver"]>, now: Date): string {
  // With In parallel chosen: the figure it met, as in "Phase 4 started on Codex: Weekly was past the 90% it met." (Kiln Parallel Phases AC-THRESH-02).
  if (handedOver.met !== undefined && handedOver.limit) return `${capitalized(handedOver.activity)} started on ${handedOver.to.agent}: ${handedOver.limit} was past the ${handedOver.met}% it met.`;
  const reset = resetWords(handedOver, now);
  const past = handedOver.limit ? `Past its threshold ${reset ? `until ${handedOver.limit} ${reset}` : `on ${handedOver.limit}`}. ` : "";
  return `${past}${capitalized(handedOver.activity)} started on ${handedOver.to.agent}.`;
}

/** "at 9:12 AM", "yesterday at 3:20 PM", "Mon at 9:17 AM": a time written after a verb. */
function atTime(iso: string, now: Date): string {
  const shown = clockTime(iso, now, { afterWord: true });
  const match = /^(.*?)(\d{1,2}:\d{2}\s?[AP]M)$/.exec(shown);
  if (!match) return `at ${shown}`;
  const day = match[1]!.replace(/,\s*$/, "").trim();
  return day ? `${day} at ${match[2]}` : `at ${match[2]}`;
}

/**
 * A failed reading (AC-READ-02): when it failed and when the last good reading was.
 *
 *   failedLine({ at: "…T13:12Z", lastGoodAt: "…(yesterday)T19:20Z" }, now)
 *   // "Usage could not be read at 9:12 AM. The last reading was yesterday at 3:20 PM."
 */
export function failedLine(failed: NonNullable<AccountEntry["failed"]>, now: Date): string {
  const last = failed.lastGoodAt ? `The last reading was ${atTime(failed.lastGoodAt, now)}.` : "Kiln has no earlier reading.";
  return `Usage could not be read ${atTime(failed.at, now)}. ${last}`;
}

/** An entry's signed-in identity and plan: "sam@acme.example · Max plan". */
export function identityLine(entry: Pick<AccountEntry, "identity" | "plan">): string {
  return [entry.identity, entry.plan].filter((part) => part !== undefined && part !== "").join(" · ");
}

/**
 * Where each provider stands among the choices the table shows, as Model defaults tags its account
 * (Kiln Follow Your Run UI AC-MODELS-06): the first place any row gives it, or under one model its
 * provider alone.
 *
 *   choiceRoles(table)  // { claude_code: "First choice", codex: "Fallback 1" }; an agent it doesn't name isn't used
 */
export function choiceRoles(table: Pick<ModelsTableView, "mode" | "oneModel" | "rows">): Partial<Record<AgentId, string>> {
  if (table.mode === "one_model") return { [table.oneModel.agentId]: POSITION_NAMES[0] };
  const lowest: Partial<Record<AgentId, number>> = {};
  for (const row of Object.values(table.rows)) for (const [at, side] of [row.first, ...row.fallbacks].entries()) lowest[side.agentId] = Math.min(at, lowest[side.agentId] ?? at);
  return Object.fromEntries(Object.entries(lowest).map(([agentId, at]) => [agentId, POSITION_NAMES[at]]));
}

/**
 * The Accounts card's entries on Model defaults (AC-DEFAULTS-01; technical design, "The Accounts
 * card and the picker"): in the fixed agent order Claude Code, Codex, Cursor CLI, an agent's
 * entries together in the order the server gave them, each marked against `thresholds`, the
 * thresholds in view, and carrying none of a run's own facts (what happens next, a fallback in
 * use, the line on switching accounts). With no thresholds, as under Never, Always or one model,
 * no entry is marked.
 *
 *   defaultsEntries(snapshot.accounts.entries, { claude_code: 95, codex: 95, cursor: 80 })
 *   // [Claude Code's entry with threshold 95, …, Cursor CLI's with threshold 80 and its pools marked past at 80% or above]
 */
export function defaultsEntries(entries: readonly AccountEntry[], thresholds: Partial<Record<AgentId, number>> | undefined): AccountEntry[] {
  const order = (entry: AccountEntry) => AGENT_IDS.indexOf(entry.agentId);
  return entries.map((entry, index) => ({ entry, index })).sort((a, b) => order(a.entry) - order(b.entry) || a.index - b.index).map(({ entry }) => {
    // The run's lines go: what happens next, a handover, switching accounts, and the run's threshold, its parallel rule among them (Kiln Parallel Phases AC-THRESH-01).
    const rest: AccountEntry = { ...entry };
    delete rest.closeness; delete rest.falls; delete rest.handedOver; delete rest.switchAccount; delete rest.threshold; delete rest.rule; delete rest.phasesHandedOver;
    const threshold = thresholds?.[entry.agentId];
    const marked = threshold !== undefined && entry.limits.some(limit => limit.state === "read");
    const limits = entry.limits.map(one => {
      const limit = { ...one };
      delete limit.past;
      return marked && limit.state === "read" && limit.percent !== undefined && limit.percent >= threshold! ? { ...limit, past: true as const } : limit;
    });
    return { ...rest, limits, ...(marked ? { threshold } : {}) };
  });
}

/**
 * What each picker option shows of its agent's account (AC-DEFAULTS-04): the Accounts card's
 * entries, each agent's model list as the launch reads it, the model ID a picked value names (on
 * Model defaults a family's newest model), and the position an agent already holds in the row, as
 * in "First choice".
 */
export interface PickerUsage {
  entries: readonly AccountEntry[];
  models: Partial<Record<string, { value: string; displayName: string }[]>>;
  modelOf: (agentId: string, value: string) => string | undefined;
  taken?: Partial<Record<string, string>> | undefined;
}

/** One agent's headline in the picker: the words, and whether its reading is near the limit. */
export interface PickerHeadline { text: string; near?: boolean }

/**
 * An agent's headline in the picker (AC-DEFAULTS-04): its highest reading, as in "Weekly 84% used".
 * For the chosen agent, give the model chosen (`model`, its ID) and the agent's model list
 * (`models`, the list the launch reads): the headline is then the highest of the limits that
 * count for that model, by the launch decision's own rule, so it changes with the model. An
 * account with no reading says its usage is unknown; one billed outside a subscription, that it
 * is charged separately.
 *
 *   pickerHeadline(codexEntry)                                   // { text: "Weekly 31% used", near: false }
 *   pickerHeadline(codexEntry, "gpt-6.2-astra", codexModels)     // the highest limit counted for GPT Astra
 *   pickerHeadline(cursorEntry, "gpt-6", cursorModels)           // { text: "Usage is unknown" }: that model draws on no pool
 *   pickerHeadline({ usage: "separate", limits: [] })            // { text: "Charged separately" }
 */
export function pickerHeadline(entry: Pick<AccountEntry, "usage" | "limits" | "headline"> | undefined, model?: string, models?: { value: string; displayName: string }[]): PickerHeadline {
  if (entry?.usage === "separate") return { text: "Charged separately" };
  const read = (entry?.limits ?? []).filter(limit => limit.state === "read" && limit.percent !== undefined);
  // The page's limit is the account's limit as read; its scope's `by` is typed wider than the rule's.
  const highest = model === undefined ? entry?.headline : recordedLimit(read.filter(limit => countedFor(limit as Parameters<typeof countedFor>[0], model, models)));
  if (!highest || highest.percent === undefined) return { text: "Usage is unknown" };
  return { text: `${highest.label} ${highest.percent}% used`, near: highest.percent >= 80 };
}

/**
 * The line beside an agent's threshold on Model defaults (AC-THRESH-01, AC-THRESH-05; mockups 5
 * to 8): its plan and its highest reading now, and, when the threshold is at or below that
 * reading, that its next launch may go to a fallback.
 *
 *   thresholdLine({ usage: "read", plan: "Max plan", headline: { label: "Weekly", percent: 96 } }, 95)
 *   // "Max plan · Weekly at 96% now, so its next launch may go to a fallback"
 *   thresholdLine({ usage: "unknown", plan: "Pro plan" }, 80)  // "Pro plan · usage unknown"
 */
export function thresholdLine(entry: Pick<AccountEntry, "usage" | "plan" | "headline"> | undefined, threshold: number | undefined): string {
  const reading = entry?.usage === "separate" ? "no usage limit to read"
    : entry?.headline ? `${entry.headline.label} at ${entry.headline.percent}% now${threshold !== undefined && threshold <= entry.headline.percent ? ", so its next launch may go to a fallback" : ""}`
    : "usage unknown";
  return [entry?.plan, reading].filter(part => part !== undefined && part !== "").join(" · ");
}

/** What an agent's Always-approve tag explains. */
export interface AlwaysApproveExplanation { heading: string; body: string; source: string }

/** The always-approve tag's explanation on Cursor CLI's account entry (Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08). */
export const ALWAYS_APPROVE = {
  heading: "Grok Build sessions approve their own actions",
  body: "Grok Build's auto-review stops for a person on some ordinary commands, such as a commit written with `$(…)`, so an unattended phase would wait at Needs you. Kiln starts Grok Build in always-approve mode instead: no Grok Build safety review, though Kiln's own checks still apply.",
  source: "A later Kiln release goes back to auto-review once Grok Build can approve these commands.",
} as const;

/**
 * Why an agent's entry carries the Always-approve tag, or undefined when it carries none: always on
 * Cursor CLI, and on Antigravity CLI where its terminal sandbox can't run (Kiln Antigravity CLI AC-RUN-02).
 *
 *   alwaysApproveOf({ agentId: "antigravity", sandboxProblem: "AppArmor restricts unprivileged user namespaces" })
 */
export function alwaysApproveOf(entry: Pick<AccountEntry, "agentId" | "sandboxProblem">): AlwaysApproveExplanation | undefined {
  if (entry.agentId === "cursor") return ALWAYS_APPROVE;
  if (entry.agentId !== "antigravity" || !entry.sandboxProblem) return undefined;
  return {
    heading: "Antigravity sessions approve their own actions here",
    body: `Antigravity's reviewed mode needs its terminal sandbox, which this computer can't run: ${entry.sandboxProblem}. Kiln starts Antigravity in always-approve mode instead: no sandbox and no Antigravity safety review, though Kiln's own checks still apply.`,
    source: "Kiln's README says how to turn the sandbox on. Kiln then goes back to the reviewed mode.",
  };
}
