// The Accounts card's words (Kiln Accounts and Usage AC-ACCT-02 to 05, AC-NEXT-01 to 03,
// AC-READ-02, AC-PAY-01), held to the approved mockups. The server decides every fact in
// `snapshot.accounts` a run's pages show; on Model defaults the page marks the limits itself from
// the thresholds in view, and each picker option sums its agent up in one headline
// (AC-DEFAULTS-01, AC-DEFAULTS-04, AC-THRESH-01, AC-THRESH-05).
import type { AccountEntry, AccountLimit } from "../../../src/engine/accounts-view.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { countedFor, recordedLimit } from "../../../src/models/counted-limits.js";
import { AGENT_IDS, type AgentId } from "../../../src/state/agent-ids.js";
import { PR_ID } from "../../../src/engine/run-words.js";
import { thresholdInForce } from "./models.js";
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

/**
 * The lead entry's line on what happens next (AC-NEXT-02). `close_to_limit`, under Never, Always or
 * one model, says what a close limit's card said before: `closeToLimit`. With In parallel chosen, a
 * figure the next activity would meet that differs from the one marked is named (Kiln Parallel
 * Phases AC-THRESH-02).
 *
 *   nextLine(entry, close)  // "Close to its threshold. Past it, the next phase starts on Codex."
 *   nextLine(entry, close)  // "Past its threshold. The next phase starts on Codex."
 *   nextLine(entry, close)  // "Close to its threshold. The next phase starts on Codex: Weekly is past the 90% it would meet."
 *   nextLine(entry, close)  // "Close to its threshold. Past 90%, the next phase starts on Codex."
 */
export function nextLine(entry: Pick<AccountEntry, "agent" | "next">, closeToLimit: string): string | undefined {
  const next = entry.next;
  if (!next) return undefined;
  if (next.state === "close_to_limit") return closeToLimit;
  const activity = next.activity ?? "the next activity";
  const where = next.to ? `starts on ${next.to.agent}` : next.stays ? `stays on ${entry.agent}` : undefined;
  const state = next.state === "close" ? "Close to its threshold." : "Past its threshold.";
  if (where && next.meets !== undefined) {
    if (next.metPast) return `${state} ${capitalized(activity)} ${where}: ${next.limit} is past the ${next.meets}% it would meet.`;
    if (next.state === "close") return `${state} Past ${next.meets}%, ${activity} ${where}.`;
    return `${state} ${capitalized(activity)} still starts on ${entry.agent}: ${next.limit} is below the ${next.meets}% it would meet.`;
  }
  if (next.state === "close") return `${state}${where ? ` Past it, ${activity} ${where}.` : ""}`;
  return `${state}${where ? ` ${capitalized(activity)} ${where}.` : ""}`;
}

/**
 * The first choice's line when an activity started, or will start, on a fallback (AC-NEXT-03).
 *
 *   handedOverLine({ started: false, activity: "phase 4", to: { agent: "Codex" }, limit: "Weekly", resetsAt }, now)
 *   // "Past its threshold until Weekly resets in 3d. Phase 4 starts on Codex."
 *   handedOverLine({ started: true, activity: "phase 4", to: { agent: "Codex" }, limit: "Weekly" }, now)
 *   // "Past its threshold on Weekly. Phase 4 started on Codex."  (no reset known, or it has passed)
 */
export function handedOverLine(handedOver: NonNullable<AccountEntry["handedOver"]>, now: Date): string {
  // With In parallel chosen: the figure it met, as in "Phase 4 started on Codex: Weekly was past the 90% it met." (Kiln Parallel Phases AC-THRESH-02).
  if (handedOver.started && handedOver.met !== undefined && handedOver.limit) return `${capitalized(handedOver.activity)} started on ${handedOver.to.agent}: ${handedOver.limit} was past the ${handedOver.met}% it met.`;
  const reset = resetWords(handedOver, now);
  const past = handedOver.limit ? `Past its threshold ${reset ? `until ${handedOver.limit} ${reset}` : `on ${handedOver.limit}`}. ` : "";
  return `${past}${capitalized(handedOver.activity)} ${handedOver.started ? "started" : "starts"} on ${handedOver.to.agent}.`;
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

/**
 * What a close limit's line says under Never, Always or one model, as the account panel said it on
 * each page: how to switch accounts from where the person is.
 */
export function closeToLimitLine(snapshot: Pick<Snapshot, "feature" | "current">): string {
  if (snapshot.feature.state === "not_started") return "Close to the limit. Sign in to another account before starting.";
  if (snapshot.feature.state === "paused") return "Close to the limit. Switch accounts before you start the next phase.";
  if (snapshot.current?.phaseId === PR_ID) return "Close to the limit.";
  if (snapshot.current) return "Close to the limit. Pause after this phase to switch accounts.";
  return "Close to the limit. Switch accounts before the next session starts.";
}

/** An entry's signed-in identity and plan: "sam@acme.example · Max plan". */
export function identityLine(entry: Pick<AccountEntry, "identity" | "plan">): string {
  return [entry.identity, entry.plan].filter((part) => part !== undefined && part !== "").join(" · ");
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
    delete rest.next; delete rest.handedOver; delete rest.switchAccount; delete rest.threshold; delete rest.rule; delete rest.phasesHandedOver;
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
 * Model defaults a family's newest model), the thresholds to mark (none under Never, Always or one
 * model), and the position an agent already holds in the row, as in "First choice".
 */
export interface PickerUsage {
  entries: readonly AccountEntry[];
  models: Partial<Record<string, { value: string; displayName: string }[]>>;
  modelOf: (agentId: string, value: string) => string | undefined;
  thresholds?: Partial<Record<string, number>> | undefined;
  taken?: Partial<Record<string, string>> | undefined;
}

/** What the picker shows for an activity's Change: each option reads the chosen model's limits from the agent's own list, the one the launch reads. */
export function pickerUsage(agents: Snapshot["agents"], accounts: Snapshot["accounts"] | undefined, settings: Pick<Snapshot["settings"]["models"], "mode" | "fallback"> | undefined): PickerUsage {
  return {
    entries: accounts?.entries ?? [],
    models: Object.fromEntries(agents.map(agent => [agent.agentId, agent.models ?? []])),
    modelOf: (agentId, value) => { const entry = agents.find(agent => agent.agentId === agentId)?.models?.find(one => one.value === value); return entry ? entry.model ?? entry.value : undefined; },
    thresholds: settings ? Object.fromEntries(AGENT_IDS.flatMap(agentId => { const threshold = thresholdInForce(settings, agentId); return threshold === undefined ? [] : [[agentId, threshold]]; })) : undefined,
  };
}

/** One agent's headline in the picker: the words, and the reading behind its meter when it has one. */
export interface PickerHeadline { text: string; percent?: number; near?: boolean }

/**
 * An agent's headline in the picker (AC-DEFAULTS-04): its highest reading, as in "Weekly 84% used".
 * For the chosen agent, give the model chosen (`model`, its ID) and the agent's model list
 * (`models`, the list the launch reads): the headline is then the highest of the limits that
 * count for that model, by the launch decision's own rule, so it changes with the model. An
 * account with no reading says its usage is unknown; one billed outside a subscription, that it
 * is charged separately.
 *
 *   pickerHeadline(codexEntry)                                   // { text: "Weekly 31% used", percent: 31, near: false }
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
  return { text: `${highest.label} ${highest.percent}% used`, percent: highest.percent, near: highest.percent >= 80 };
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

/** The always-approve tag's explanation on Cursor CLI's account entry (Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08). */
export const ALWAYS_APPROVE = {
  heading: "Cursor sessions approve their own actions",
  body: "Cursor CLI's auto-review stops for a person on some ordinary commands, such as a commit written with `$(…)`, so an unattended phase would wait at Needs you. Kiln starts Cursor in always-approve mode instead: no Cursor safety review, though Kiln's own checks still apply.",
  source: "A later Kiln release goes back to auto-review once Cursor CLI can approve these commands.",
} as const;
