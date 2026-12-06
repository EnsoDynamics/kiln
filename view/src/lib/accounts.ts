// The Accounts card's words (Kiln Accounts and Usage AC-ACCT-02 to 05, AC-NEXT-01 to 03,
// AC-READ-02, AC-PAY-01), held to the approved mockups. The server decides every fact in
// `snapshot.accounts`; these only put them into sentences.
import type { AccountEntry, AccountLimit } from "../../../src/engine/accounts-view.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { AgentId } from "../../../src/state/records.js";
import { PR_ID } from "../../../src/engine/run-words.js";
import { clockTime, resetsIn } from "./time.js";

// The agents' names as the page says them (`AGENT_NAMES`, which the page's bundle can't carry), in the order thresholds list them.
const THRESHOLD_NAMES: [AgentId, string][] = [["claude_code", "Claude Code"], ["codex", "Codex"], ["cursor", "Cursor CLI"]];

/**
 * Model defaults' note under its one threshold field while the agents' thresholds aren't all the
 * same: the field shows Claude Code's, and a value saved there sets every agent's.
 *
 *   differentThresholdsLine({ claude_code: 95, codex: 95, cursor: 80 })
 *   // "Agents have different thresholds (Claude Code 95% · Codex 95% · Cursor CLI 80%). A value saved here sets every agent's."
 */
export function differentThresholdsLine(thresholds: Record<AgentId, number>): string | undefined {
  if (new Set(THRESHOLD_NAMES.map(([agentId]) => thresholds[agentId])).size < 2) return undefined;
  return `Agents have different thresholds (${THRESHOLD_NAMES.map(([agentId, name]) => `${name} ${thresholds[agentId]}%`).join(" · ")}). A value saved here sets every agent's.`;
}

/** An entry's tag (AC-ACCT-02's table): "In use now", "Fallback 2", "Not used by this run". */
export function tagText(entry: Pick<AccountEntry, "tag" | "slot">): string {
  switch (entry.tag) {
    case "in_use": return "In use now";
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

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The lead entry's line on what happens next (AC-NEXT-02). `close_to_limit`, under Never, Always or
 * one model, says what a close limit's card said before: `closeToLimit`.
 *
 *   nextLine(entry, close)  // "Close to its threshold. Past it, the next phase starts on Codex."
 *   nextLine(entry, close)  // "Past its threshold. The next phase starts on Codex."
 */
export function nextLine(entry: Pick<AccountEntry, "agent" | "next">, closeToLimit: string): string | undefined {
  const next = entry.next;
  if (!next) return undefined;
  if (next.state === "close_to_limit") return closeToLimit;
  const activity = next.activity ?? "the next activity";
  const where = next.to ? `starts on ${next.to.agent}` : next.stays ? `stays on ${entry.agent}` : undefined;
  if (next.state === "close") return `Close to its threshold.${where ? ` Past it, ${activity} ${where}.` : ""}`;
  return `Past its threshold.${where ? ` ${capitalized(activity)} ${where}.` : ""}`;
}

/**
 * The first choice's line when an activity started, or will start, on a fallback (AC-NEXT-03).
 *
 *   handedOverLine({ started: false, activity: "phase 4", to: { agent: "Codex" }, limit: "Weekly", resetsAt }, now)
 *   // "Past its threshold until Weekly resets in 3d. Phase 4 starts on Codex."
 */
export function handedOverLine(handedOver: NonNullable<AccountEntry["handedOver"]>, now: Date): string {
  const reset = resetWords(handedOver, now);
  const past = handedOver.limit ? `Past its threshold${reset ? ` until ${handedOver.limit} ${reset}` : ""}. ` : "";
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
