// What `kiln status` says a terminal can do about each stop, pause, waiting review and waiting pull
// request, and what GitHub last said of each pull request (Kiln Follow Your Run UI AC-CLI-01;
// technical design, "Command Line"): the page's own answers, read from the snapshot it draws.

import { githubRead, githubRows } from "../engine/merge-card.js";
import { samePull } from "../engine/run-state.js";
import type { Snapshot } from "../engine/snapshot.js";
import type { TerminalAnswer } from "../engine/terminal-answer.js";
import type { WorkCardView } from "../engine/work-cards.js";
import { activityKeyKind } from "../state/activity-keys.js";
import { terminalWhen } from "./waiver-facts.js";

export interface TerminalCommand {
  kind: "reopens" | "starts_new" | "signs_in";
  command: string;
  /** `stale` with Kiln closed: the command is the last saved one, from `observed_at`. */
  state: "current" | "stale";
  observed_at?: string;
  reason?: string;
}
export type TerminalFields = { terminal_command: TerminalCommand } | { terminal_command: null; terminal_command_reason: string };

const NOTHING = "There is nothing to run in a terminal for this.";
const NOT_SAVED = "Kiln isn’t running and saved no command for this. Open the PRD with kiln run to see it.";

/**
 * One answer as `kiln status` gives it. `savedAt`: Kiln is closed, and the answer is the one it saved then.
 *
 *   terminalFields({ kind: "reopens", lead: "…", command: "cd ~/work && claude --resume 7f3a" })
 *   // { terminal_command: { kind: "reopens", command: "cd ~/work && claude --resume 7f3a", state: "current" } }
 *   terminalFields({ kind: "later", line: "Pause it first. …" })
 *   // { terminal_command: null, terminal_command_reason: "Pause it first. …" }
 */
export function terminalFields(answer: TerminalAnswer | undefined, savedAt?: string): TerminalFields {
  const closed = savedAt !== undefined;
  if (!answer) return { terminal_command: null, terminal_command_reason: closed ? NOT_SAVED : NOTHING };
  // What a running Kiln was about to do says nothing once it is closed.
  if (answer.kind === "later" && closed) return { terminal_command: null, terminal_command_reason: "Kiln was working on this when it closed. Open the PRD with kiln run to go on with it." };
  if (!("command" in answer)) return { terminal_command: null, terminal_command_reason: answer.line ?? NOTHING };
  return { terminal_command: { kind: answer.kind, command: answer.command, state: closed ? "stale" : "current", ...(closed ? { observed_at: savedAt, reason: "Controller disconnected; last-known command." } : {}) } };
}

/** The answer of the piece of work an activity is, by either of its keys: a phase its session split goes by the part's id. */
export function cardAnswer(view: Snapshot | undefined, key: string | null | undefined): TerminalAnswer | undefined {
  return view?.work?.find(card => card.entryKey === key || card.key === key)?.terminal;
}

/** The stop's answer: its own card's, the whole run's stop it is, or that of the one session Pause now holds, which is saved as a stop of its own and whose card stands paused. */
export function stopAnswer(view: Snapshot | undefined, key: string | null | undefined): TerminalAnswer | undefined {
  const card = (state: WorkCardView["state"]) => view?.work?.find(one => (one.entryKey === key || one.key === key) && one.state === state);
  return card("needs_you")?.terminal ?? view?.runStops?.find(stop => (stop.phaseId ?? null) === (key ?? null))?.terminal ?? view?.runStops?.[0]?.terminal ?? card("paused")?.terminal;
}

const HELD: readonly WorkCardView["state"][] = ["paused", "interrupted"];
/** What the one piece of work a pause, or a restart, holds can do; a run paused with none, or with phases side by side that each carry their own, says so. */
export function pausedAnswer(view: Snapshot | undefined, paused = false): { answer: TerminalAnswer | undefined; key?: string } | undefined {
  // After a restart, work that waited for usage waits for Resume Kiln like the rest, and no usage wait of the run's own says so.
  const held = view?.inProgress ? undefined : view?.work?.find(card => HELD.includes(card.state) || card.state === "waiting" && !!view.restartReview);
  if (held) return { answer: held.terminal, key: held.key };
  return paused ? { answer: { kind: "none", line: view?.inProgress ? "Each phase in progress has its own command, under phases_in_progress." : "The pause holds no work that a terminal could carry on." } } : undefined;
}

/** The finished run's card while its pull request waits for the person to merge it. */
export function pullRequestAnswer(view: Snapshot | undefined): { answer: TerminalAnswer | undefined } | undefined {
  const waits = view?.work?.find(card => card.kind === "merge" && card.merge?.stage === "waiting");
  return waits && { answer: waits.terminal };
}

// ---- Text ----------------------------------------------------------------------------------

type Told = Partial<TerminalFields> & { terminal_command_reason?: string };
const KIND_WORDS: Record<TerminalCommand["kind"], string> = { reopens: "reopens its conversation", starts_new: "starts a new session", signs_in: "signs in first" };

function told(name: string, facts: Told | null | undefined): string[] {
  if (!facts || facts.terminal_command === undefined) return [];
  const one = facts.terminal_command;
  if (!one) return [`In a terminal, ${name}: ${facts.terminal_command_reason}`];
  const known = one.state === "stale" ? `, last known${one.observed_at ? ` ${terminalWhen(one.observed_at)}` : ""}` : "";
  return [`In a terminal, ${name} (${KIND_WORDS[one.kind]}${known}):`, `  ${one.command}`];
}

/**
 * What text-mode `kiln status` prints of them, one entry for each stop, pause, waiting review and
 * waiting pull request.
 *
 *   In a terminal, phase 4 (reopens its conversation):
 *     cd /work/shop && claude --resume 7f3a
 */
export function terminalText(answer: Record<string, unknown>): string | undefined {
  const phases = (answer.phases_in_progress ?? []) as (Told & { phase_id: string; title?: string | null; header_state: string })[];
  const preflight = answer.preflight_in_progress as (Told & { header_state: string }) | null | undefined;
  const runStops = (answer.run_stops ?? []) as (Told & { title: string })[];
  const review = (answer.requirements as { review?: Told & { kind: string } } | undefined)?.review;
  const activity = answer.activity as { id?: string; phase_id?: string | null; title?: string | null } | null | undefined;
  // The running view's row names a phase by its id, the saved record by phase_id.
  const id = activity?.phase_id ?? activity?.id;
  const phase = id && activityKeyKind(id) === "phase" ? id : undefined;
  // The held work names itself: the row status reports is then the next one, such as the phase after an interrupted preflight.
  const alone = phase ? `phase ${phase}` : activity?.title ? activity.title.charAt(0).toLowerCase() + activity.title.slice(1) : answer.stop ? "the stopped work" : "the paused run";
  // With phases side by side each has its own entry, as a preflight beside them has, and the stop above them repeats one of those or the run's.
  const lines = phases.length || runStops.length
    ? [...(preflight && preflight.header_state !== "running" ? told("the preflight", preflight) : []), ...runStops.flatMap(stop => told(stop.title.charAt(0).toLowerCase() + stop.title.slice(1), stop)), ...phases.filter(phase => phase.header_state !== "running").flatMap(phase => told(activityKeyKind(phase.phase_id) === "phase" ? `phase ${phase.phase_id}` : phase.title ?? "the work in progress", phase))]
    : [...told(alone, answer.stop as Told | null), ...(answer.stop ? [] : told((answer.pause as Told & { terminal_work?: string } | null)?.terminal_work ?? alone, answer.pause as Told | null))];
  lines.push(...(review ? told(`the ${review.kind} review`, review) : []), ...told("the pull request", answer.after_delivery as Told | null));
  return lines.length ? lines.join("\n") : undefined;
}

type PullJson = NonNullable<Snapshot["afterDelivery"]>["pullRequests"][number];

/**
 * What GitHub last said of each pull request Kiln has read, in the card's words.
 *
 *   What GitHub says of #218, read 2026-12-23 09:40 EST:
 *     Up to date with develop: 3 commits behind, no conflicts
 *     Checks on GitHub: 4 passed, 2 running
 *     Merged: Not yet
 */
export function githubText(answer: Record<string, unknown>, multiRepository: boolean): string | undefined {
  const after = answer.after_delivery as { pullRequests?: PullJson[]; readError?: Parameters<typeof githubRead>[1] | null } | null | undefined;
  const opened = ((answer.completion as { pull_requests?: { repository: string; number: number; base: string }[] } | undefined)?.pull_requests) ?? [];
  const lines = (after?.pullRequests ?? []).flatMap(pull => {
    const read = githubRead(pull, after?.readError ?? undefined);
    const base = opened.find(samePull(pull))?.base ?? "its base branch";
    const rows = githubRows({ base }, pull).filter(row => row.key === "merged" || row.key === "closed" || pull.github !== undefined);
    return [`What GitHub says of ${multiRepository ? `${pull.repository} ` : ""}#${pull.number}, read ${terminalWhen(pull.readAt)}:`,
      ...rows.map(row => `  ${row.title}${row.line ? `: ${row.line}` : ""}${row.at ? ` at ${terminalWhen(row.at)}` : ""}${row.after ? ` (${row.after})` : ""}${row.read?.failedAt ? ` (GitHub didn’t answer ${terminalWhen(row.read.failedAt)}: ${row.read.problem})` : ""}`),
      ...(read.failedAt ? [`  GitHub didn’t answer ${terminalWhen(read.failedAt)}: ${read.problem}`] : [])];
  });
  return lines.length ? lines.join("\n") : undefined;
}
