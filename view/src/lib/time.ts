// How the view shows times and spans, in the person's local time (technical design, "HTTP API").
// A time that isn't today carries its day (assumptions UI-010 item 8): "Yesterday 11:52 PM",
// "Mon 9:17 AM" within the last week, "Oct 12, 9:17 AM" before that.

// Shared with the home's terminal, which says the same of a run Ctrl+C would stop (Kiln Home Find Your Work AC-STOP-01).
import { elapsed, shortDuration } from "../../../src/home/stop-line.js";
export { elapsed, shortDuration };

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** The day part a time needs beside "now", or none for today. */
function dayOf(time: Date, now: Date): "today" | "yesterday" | { weekday: string } | { date: string } {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return { weekday: time.toLocaleDateString("en-US", { weekday: "short" }) };
  return { date: time.toLocaleDateString("en-US", { month: "short", day: "numeric" }) };
}

function dayPrefix(time: Date, now: Date, lowercase: boolean): string {
  const day = dayOf(time, now);
  if (day === "today") return "";
  if (day === "yesterday") return lowercase ? "yesterday " : "Yesterday ";
  return "weekday" in day ? `${day.weekday} ` : `${day.date}, `;
}

/** "11:52 AM" */
function clockOf(time: Date): string {
  return time.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/**
 * A time as the screens show it, with its day when it isn't today.
 *
 *   clockTime("2026-10-17T15:52:00Z", now)                    // "11:52 AM" (today, in New York)
 *   clockTime(yesterday, now, { afterWord: true })            // "yesterday 11:52 PM", as in "Stopped yesterday 11:52 PM"
 */
export function clockTime(iso: string, now: Date, options: { afterWord?: boolean } = {}): string {
  const time = new Date(iso);
  return `${dayPrefix(time, now, options.afterWord === true)}${clockOf(time)}`;
}

/**
 * The same with its "at", for the middle of a sentence.
 *
 *   atTime("2026-10-17T15:52:00Z", now)   // "at 11:52 AM", "yesterday at 11:52 PM", "Dec 15 at 5:13 AM"
 */
export function atTime(iso: string, now: Date): string {
  const time = new Date(iso);
  const day = dayPrefix(time, now, true).replace(/,? $/, "");
  return `${day ? `${day} ` : ""}at ${clockOf(time)}`;
}

/**
 * "9:17 to 10:09 AM": each end follows the day rule on its own, and the day and the AM or PM a
 * span's ends share are given once.
 *
 *   timeSpan("…T13:17Z", "…T14:09Z", now)   // "9:17 to 10:09 AM"
 *   timeSpan(yesterday 11:20 PM, today 12:40 AM, now)  // "Yesterday 11:20 PM to 12:40 AM"
 */
export function timeSpan(fromIso: string, toIso: string, now: Date): string {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  const fromDay = dayPrefix(from, now, false);
  const toDay = dayPrefix(to, now, true);
  const sameDay = startOfDay(from) === startOfDay(to);
  const fromClock = clockOf(from);
  const toClock = clockOf(to);
  const fromHalf = fromClock.slice(-2);
  const shortFrom = sameDay && fromHalf === toClock.slice(-2) ? fromClock.slice(0, -3) : fromClock;
  return `${fromDay}${shortFrom} to ${sameDay ? "" : toDay}${toClock}`;
}

/** "11:44:02", the session-output time column, with its day when it isn't today. */
export function outputTime(iso: string, now: Date): string {
  const time = new Date(iso);
  const clock = time.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  return `${dayPrefix(time, now, false)}${clock}`;
}

/** "10:09:36 PM", when an entry of the session page was seen, with its day when it isn't today. */
export function entryTime(iso: string, now: Date): string {
  const time = new Date(iso);
  return `${dayPrefix(time, now, false)}${time.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}`;
}

/** How long a command has run: "12s", "3m 4s", "1h 5m". */
export function seconds(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total >= 3600) return shortDuration(Math.floor(total / 60) * 60_000);
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${total % 60}s`;
}

/** Running and waiting as of `now`: the counter the timing says is advancing carries on from `asOf`. */
export function timingAt(timing: import("../../../src/session/timing.js").Timing, now: number): { running: number; waiting: number; usage: number } {
  const delta = Math.max(0, now - Date.parse(timing.asOf));
  return {
    running: timing.runningMs + (timing.advancing === "running" ? delta : 0),
    waiting: timing.waitingMs + (timing.advancing === "waiting" ? delta : 0),
    usage: (timing.usageMs ?? 0) + (timing.waitsForUsage ? delta : 0),
  };
}

function relativeUnits(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return shortDuration(minutes * 60_000);
  const days = Math.floor(minutes / (24 * 60));
  const unit = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  if (days < 14) return unit(days, "day");
  if (days < 30) return unit(Math.floor(days / 7), "week");
  if (days < 365) return unit(Math.min(11, Math.floor(days / 30)), "month");
  return unit(Math.floor(days / 365), "year");
}

/** "just now", "2 min ago", "1h 5m ago", "3 days ago", "2 weeks ago", "2 months ago", "1 year ago". */
export function ago(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  return `${relativeUnits(minutes)} ago`;
}

/** "8 min earlier", "2 days earlier": how long before a stop something was seen. */
export function earlier(iso: string, beforeIso: string): string {
  const minutes = Math.max(0, Math.floor((new Date(beforeIso).getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "moments earlier";
  return `${relativeUnits(minutes)} earlier`;
}

/** "Resets in 1h 12m", "Resets in 4d". */
export function resetsIn(iso: string, now: Date): string {
  const ms = new Date(iso).getTime() - now.getTime();
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  if (minutes >= 24 * 60) return `Resets in ${Math.floor(minutes / (24 * 60))}d`;
  if (minutes >= 60) return `Resets in ${shortDuration(minutes * 60_000)}`;
  return `Resets in ${minutes}m`;
}

/** A time rounded to the nearest minute, as the usage-limit screens show every time (usage-limit recovery technical design, "Snapshot"). */
function nearestMinute(iso: string): Date {
  return new Date(Math.round(new Date(iso).getTime() / 60_000) * 60_000);
}

/**
 * A time the usage-limit screens show after a word, rounded to the nearest minute, with its
 * weekday when it is on a later day, or v1's day rule when it was on an earlier one (AC-LIMIT-01).
 *
 *   limitTime("2026-10-17T19:39:59.7Z", now)   // "3:40 PM" (today, in New York)
 *   limitTime("2026-10-21T12:00:00Z", now)     // "Wed 8:00 AM"
 */
export function limitTime(iso: string, now: Date): string {
  const time = nearestMinute(iso);
  const days = Math.round((startOfDay(time) - startOfDay(now)) / DAY_MS);
  if (days <= 0) return clockTime(time.toISOString(), now, { afterWord: true });
  if (days < 7) return `${time.toLocaleDateString("en-US", { weekday: "short" })} ${clockOf(time)}`;
  return `${time.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${clockOf(time)}`;
}

/** How long until a limit's reset still to come, from its time rounded to the nearest minute: "1h 12m", "2d 4h", "45m", and "1m" to the end. */
export function countdown(iso: string, now: Date): string {
  const minutes = Math.max(1, Math.ceil((nearestMinute(iso).getTime() - now.getTime()) / 60_000));
  if (minutes < 24 * 60) return minutes < 60 ? `${minutes}m` : shortDuration(minutes * 60_000);
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  return hours === 0 ? `${days}d` : `${days}d ${hours}h`;
}
