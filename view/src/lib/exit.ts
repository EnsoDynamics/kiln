// Exit Kiln's words and requests (Kiln Home Status and Navigation AC-EXIT-01 to 08, technical design
// "Exit Kiln"): where the header's Exit Kiln leads, what the exit page says of each run it stops,
// what a page waiting to exit says, and what the page says after an exit.

import type { ExitMode, ExitNotice } from "../../../src/engine/engine.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { HomeExit, HomeList } from "../../../src/home/home.js";
import { send, type PageConfig } from "./api.js";
// A run's line on an exit page (AC-EXIT-02), the same words the home's terminal gives for Ctrl+C (Kiln Home Find Your Work AC-STOP-01).
export { stopLine } from "../../../src/home/stop-line.js";

/**
 * Where a run page's Exit Kiln leads (AC-EXIT-01): the exit page of the home that started the run,
 * otherwise the run's own exit page beneath its base.
 *
 *   runExitHref({ home: { address: "http://127.0.0.1:4790/home", startedHere: true, … } }, "/customer-returns")  // "http://127.0.0.1:4790/home/exit"
 *   runExitHref({}, "/customer-returns")                                                                          // "/customer-returns/exit"
 */
export function runExitHref(snapshot: Pick<Snapshot, "home">, base: string): string {
  return snapshot.home?.startedHere ? `${snapshot.home.address.replace(/\/$/, "")}/exit` : `${base}/exit`;
}

/** The home screen's own exit page. */
export const HOME_EXIT_PATH = "/home/exit";

/** The exit page's heading: how many runs stop (AC-EXIT-02). */
export function exitHeading(stops: number): string {
  return stops ? `Exit Kiln and stop ${stops} ${stops === 1 ? "run" : "runs"}?` : "Exit Kiln?";
}

/** Under Exit after the current step: who finishes what first. */
export function afterNote(stops: number): string {
  return stops === 1 ? "It finishes its current step first." : "Each finishes its current step first.";
}

export const NOW_NOTE = "Interrupted part-way. Each picks up there next time.";

/** The quiet line under the home's exit page (AC-EXIT-03): the working runs it doesn't stop. */
export function keepsRunningText(keeps: { title: string }[]): string | undefined {
  if (!keeps.length) return undefined;
  return keeps.length === 1 ? `${keeps[0]!.title} was started in its own terminal and keeps running.` : `${keeps.map(one => one.title).join(", ")} were started in their own terminals and keep running.`;
}

/**
 * What the home screen says while it waits to exit (AC-EXIT-05).
 *
 *   homeWaitingText(exit, true)   // "The home screen exits when Customer returns finishes its current step."
 *   homeWaitingText(exit, false)  // "Last known: the home screen was waiting to exit."
 */
export function homeWaitingText(exit: Pick<HomeExit, "stops">, connected: boolean): string {
  if (!connected) return HOME_WAITED_TEXT;
  const stops = exit.stops;
  const lead = stops.length === 0 ? "The home screen is exiting." : stops.length === 1 ? `The home screen exits when ${stops[0]!.title} finishes its current step.` : `The home screen exits when ${stops.length} runs finish their current step.`;
  return lead + stops.filter(stop => stop.unreadable).map(stop => ` Kiln can't read ${stop.title}'s state.`).join("");
}

/** What a page that has lost its Kiln says of the home screen's wait: no step is said to be under way (Kiln Run It Again AC-LIVE-01). */
export const HOME_WAITED_TEXT = "Last known: the home screen was waiting to exit.";

/** What a waiting run's pages say (AC-EXIT-08), naming the step it finishes first while the page is connected. */
export function runWaitingText(name: string, doing: string | undefined, connected: boolean): string {
  if (!connected) return `Last known: ${name} was waiting to exit.`;
  return doing ? `${name} exits after its current step: ${doing}.` : `${name} exits after its current step.`;
}

/** What a run its waiting home started says (AC-EXIT-05, technical design "Its header"). */
export const HOME_EXITING_TEXT = "The home screen exits after this step.";
/** The same, on a run with no step under way: not started, paused or at a stop. */
export const HOME_EXITING_IDLE_TEXT = "The home screen is exiting. This run starts nothing more; Keep Kiln open there carries on.";
export const HELD_TEXT = "Step finished. This run starts nothing more and ends when the home screen exits; Keep Kiln open there carries on.";

/**
 * The header's words once a page's Kiln has exited (AC-EXIT-07): the home screen, or the run by its
 * name; never "Kiln has exited". A notice from an older Kiln names nothing, so the run's name comes from the page.
 *
 *   exitedLabel({ what: "run", name: "Customer returns" })  // "Customer returns exited"
 */
export function exitedLabel(notice: Pick<ExitNotice, "what" | "name">, runName?: string): string {
  if (notice.what === "home") return "Home screen exited";
  const name = notice.name ?? runName;
  return name ? `${name} exited` : "Run exited";
}

/**
 * The page's heading after an exit (AC-EXIT-07): the home screen, or the run by its name. A notice
 * from an older Kiln names nothing, so the run's name comes from the page.
 */
export function exitedHeading(notice: Pick<ExitNotice, "what" | "name">, runName: string | undefined): string {
  if (notice.what === "home") return "The home screen has exited.";
  const name = notice.name ?? runName;
  return name ? `${name} has exited.` : "This run has exited.";
}

/** An interrupted run's line after an exit: where it was interrupted, or that Kiln couldn't read it. */
export function interruptedNote(run: { doing?: string; unreadable?: true }): string {
  if (run.unreadable) return "Stopped; Kiln couldn't read what it was doing.";
  if (!run.doing) return "Interrupted part-way. It picks up there next time.";
  return `Interrupted while ${run.doing.charAt(0).toLowerCase()}${run.doing.slice(1)}. It picks up there next time.`;
}

/** A run's own Exit Kiln (AC-EXIT-08): `nothing_working` when no mode is given, as an older command line sends. */
export const exitRun = (config: PageConfig, mode: ExitMode) => send(config, "POST", "/api/exit", { mode });
/** Keep Kiln open on a run waiting on its own exit (AC-EXIT-08). */
export const cancelRunExit = (config: PageConfig) => send(config, "POST", "/api/exit/cancel");

export type HomeExitAnswer = { ok: true } | { ok: false; reason: string; code?: string; list?: HomeList };

/**
 * The home screen's exit (AC-EXIT-04, AC-EXIT-06), sent with the token of the list the page showed.
 * A stale token answers with the current list, which the page then shows so the person chooses again.
 */
export async function exitHome(config: PageConfig, mode: ExitMode, stops: string): Promise<HomeExitAnswer> {
  return homeRequest(config, "/api/home/exit", { mode, stops });
}

/** Keep Kiln open while the home screen waits to exit (AC-EXIT-05). */
export async function keepHomeOpen(config: PageConfig): Promise<HomeExitAnswer> {
  return homeRequest(config, "/api/home/keep-open");
}

async function homeRequest(config: PageConfig, path: string, body?: unknown): Promise<HomeExitAnswer> {
  try {
    const response = await fetch(path, { method: "POST", headers: { "X-Kiln-Token": config.token, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const answer = await response.json() as { ok?: boolean; reason?: string; code?: string; list?: HomeList };
    if (response.ok && answer.ok !== false) return { ok: true };
    return { ok: false, reason: answer.reason ?? response.statusText, ...(answer.code ? { code: answer.code } : {}), ...(answer.list ? { list: answer.list } : {}) };
  } catch { return { ok: false, reason: "Kiln's home screen isn't answering. Is its terminal still open?" }; }
}
