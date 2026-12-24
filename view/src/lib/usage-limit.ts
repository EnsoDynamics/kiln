// What the card of work that waits for usage, or stopped at a usage limit, says about the limit
// (usage-limit recovery AC-LIMIT-01 to 03; Kiln Follow Your Run UI AC-STOP-04). Every sentence uses the
// limit's sentence form, "the 5-hour usage limit". Every time is rounded to the nearest minute, and the countdown is worked out
// from the reset time against the view's clock, so it keeps counting while the screen is open.

import type { LimitView } from "../../../src/engine/snapshot.js";
import type { UsageWaitView } from "../../../src/engine/work-cards.js";
import { limitSentence } from "../../../src/session/usage-limit.js";
import { capitalized } from "./progress.js";
import { countdown, limitTime } from "./time.js";

/** "at 3:40 PM" today, or "Wed 8:00 AM" and "yesterday 3:40 PM" on another day, after a verb. */
function atTime(iso: string, now: Date): string {
  const time = limitTime(iso, now);
  return /^\d/.test(time) ? `at ${time}` : time;
}

/** Whether the limit's reset has passed: Kiln says so, or the view's clock has reached it since. */
export function resetHasPassed(limit: LimitView, now: Date): boolean {
  return limit.resetPassed || (limit.resetsAt !== undefined && now.getTime() >= Date.parse(limit.resetsAt));
}

/**
 * The reset line: "Resets at 3:40 PM, in 1h 12m", "Resets Wed 8:00 AM, in 2d 4h", or once it has
 * passed "Reset at 3:40 PM", with no countdown; none with no reset time (AC-LIMIT-01).
 */
export function resetLine(limit: LimitView, now: Date): string | undefined {
  if (limit.resetsAt === undefined) return undefined;
  if (resetHasPassed(limit, now)) return `Reset ${atTime(limit.resetsAt, now)}`;
  return `Resets ${atTime(limit.resetsAt, now)}, in ${countdown(limit.resetsAt, now)}`;
}

/** "this account’s 5-hour usage limit", or "a usage limit on this account" for a limit with no label. */
function owned(label: string): string {
  const sentence = limitSentence(label);
  return sentence.startsWith("the ") ? `this account’s ${sentence.slice("the ".length)}` : `${sentence} on this account`;
}

/**
 * "This account’s 5-hour usage limit is at 100% until 3:40 PM.", while the reading shows it at 100%
 * and the view's clock hasn't reached that time, so the line goes when the reset passes (AC-LIMIT-03).
 */
export function atLimitLine(limit: LimitView, now: Date): string | undefined {
  const until = limit.account?.atLimitUntil;
  if (until === undefined || now.getTime() >= Date.parse(until)) return undefined;
  return `${capitalized(owned(limit.label))} is at 100% until ${limitTime(until, now)}.`;
}

/** "Codex’s 5-hour usage limit is used up.", or "A Codex usage limit is used up." for one with no name. */
export function usedUp(label: string, agent: string): string {
  const sentence = limitSentence(label);
  return sentence.startsWith("the ") ? `${agent}’s ${sentence.slice("the ".length)} is used up.` : `${/^[AEIOU]/.test(agent) ? "An" : "A"} ${agent} usage limit is used up.`;
}

/** The limit a wait goes on after, and when it resets: another one than stopped the work when that one still holds the account. */
function awaited(limit: LimitView, now: Date): { named: string; timed: boolean; at?: string } {
  const other = limit.automaticResume !== undefined && limit.automaticResume.label !== limit.label;
  if (other) return { named: limitSentence(limit.automaticResume!.label), timed: limit.automaticResume!.at !== undefined, ...(limit.automaticResume!.at === undefined ? {} : { at: limit.automaticResume!.at }) };
  return { named: "the limit", timed: limit.resetsAt !== undefined, ...(limit.resetsAt === undefined || resetHasPassed(limit, now) ? {} : { at: limit.resetsAt }) };
}

/**
 * What the card of work waiting for usage says (Kiln Follow Your Run UI AC-STOP-04): which limit is
 * used up, when it resets and that the work goes on by itself, or what holds its automatic resume.
 *
 *   waitWords(card.wait, { now, automatic: true, checking: false })
 *   // { limit: "Codex’s 5-hour usage limit is used up.", then: "It carries on by itself at 1:26 AM, in 2h 40m, when the limit resets." }
 */
export function waitWords({ agent, limit, moved, heldBy }: UsageWaitView, { now, automatic, checking }: { now: Date; automatic: boolean; checking: boolean }): { limit: string; then: string } {
  // Work moved since waits for an agent whose own reading says which limit holds it, once there is one.
  const named = limitSentence(limit.label).startsWith("the ");
  const used = !moved ? usedUp(limit.label, agent) : named ? `This now runs on ${agent}. ${usedUp(limit.label, agent)}` : `This now runs on ${agent}, which has no usage left.`;
  if (heldBy) {
    const reset = limit.resetsAt === undefined ? "" : `${resetHasPassed(limit, now) ? "It reset" : "It resets"} ${atTime(limit.resetsAt, now)}. `;
    return { limit: used, then: `${reset}${heldBy === "restart" ? "Resume Kiln starts its wait again." : heldBy === "pause" ? "Resuming the run starts its wait again." : heldBy === "billing" ? "It goes on once you have decided about billing." : heldBy === "account" ? "It goes on once Kiln can check your Claude Code account." : heldBy === "preflight" ? "It goes on once the preflight is done." : "Kiln exits after the current step, so it goes on once you keep Kiln open or open it again."}` };
  }
  if (checking) return { limit: used, then: "Kiln is checking the saved work before it carries on." };
  if (!automatic) return { limit: used, then: `${limit.resetsAt === undefined ? "" : `${resetLine(limit, now)}. `}Carrying on by itself is turned off, so press Resume now when you are ready.` };
  const next = awaited(limit, now);
  if (next.at !== undefined && now.getTime() < Date.parse(next.at)) return { limit: used, then: `It carries on by itself ${atTime(next.at, now)}, in ${countdown(next.at, now)}, when ${next.named} resets.` };
  if (next.timed) {
    const other = limit.blockingLimit;
    const holds = other === undefined ? "" : ` ${capitalized(limitSentence(other.label))} is at 100%${other.resetsAt === undefined ? "" : ` until ${limitTime(other.resetsAt, now)}`}.`;
    return { limit: used, then: `Checking usage availability… It carries on by itself once usage is available and its checks pass.${holds}` };
  }
  return { limit: used, then: `It carries on by itself once ${agent} has usage left. When it resets isn’t known${limit.agentId === "codex" ? "" : ", so Kiln keeps checking"}.` };
}

export interface LimitStopCopy {
  /** Which limit stopped the work. */
  reported: string;
  /** The reset line, drawn bold, with its full stop, when the agent said when. */
  reset?: string;
  /** "Kiln resumed by itself at 3:41 PM and the limit refused it again." (AC-AUTO-05). */
  refusedAgain?: string;
}

/**
 * What the card of work a usage limit stopped says above its list, when Kiln isn't waiting the limit
 * out (Kiln Follow Your Run UI AC-STOP-04).
 *
 *   limitStopCopy(card.limit, now, "Claude Code")
 *   // { reported: "Claude Code reported that this account’s 5-hour usage limit is used up.", reset: "Resets at 3:40 PM, in 1h 12m." }
 */
export function limitStopCopy(limit: LimitView & { refusedAgainAt?: string }, now: Date, agent: string): LimitStopCopy {
  const reset = resetLine(limit, now);
  // Codex says when it allows another attempt, which is why Kiln isn't waiting by itself.
  const why = limit.agentId === "codex" && limit.recovery ? ` ${limit.recovery.reason}` : "";
  return {
    reported: `${agent} reported that ${owned(limit.label)} is used up.${why}`,
    ...(reset === undefined ? {} : { reset: `${reset}.` }),
    ...(limit.refusedAgainAt === undefined ? {} : { refusedAgain: `Kiln resumed by itself ${atTime(limit.refusedAgainAt, now)} and the limit refused it again.` }),
  };
}
