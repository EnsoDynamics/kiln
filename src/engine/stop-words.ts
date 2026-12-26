// What the card of stopped work says is missing (Kiln Follow Your Run UI AC-STOP-01; technical
// design, "A Session's Question" and "What a Stop Lacks"), worked out from the published stop. Every
// kind of stop keeps the sentences its own page had. Times are left to the page, which knows the
// person's clock. Pure: no clock, no files.

import { LOOP_STOP_LINE } from "../state/audit-loops.js";
import type { CheckResult } from "../state/records.js";
import { checkTitle } from "./going-on.js";
import { neverBeganLine, triedAgain } from "./launch-wording.js";
import { phasesWord } from "./parallel-view.js";
import type { WorkKind } from "./run-state.js";
import type { Snapshot } from "./snapshot.js";
import { HOLD_CHECK, PLAN_CHECK, READINESS_CHECK, type MarkCompleteOffer } from "./waivers.js";

type NeedsYou = NonNullable<Snapshot["needsYou"]>;

export interface StopCardView {
  /** What the session itself asked, in place of the list until a person's recheck leaves something missing. */
  question?: string;
  /** Heads the list, or stands in its place at a stop that has none. */
  heading?: string;
  /** Sentences under the heading, above the list; a name in backticks is code. */
  lines?: string[];
  /** What the agent or Kiln's own bookkeeping reported about the session, shown beside a question too. */
  notes?: string[];
  /** What Kiln got when a session couldn't be started. */
  error?: string;
  /** Each thing the work still lacks, by the name the page gives its check, with today's facts. */
  missing?: CheckResult[];
  /** A preflight's items, in its session's order. */
  items?: string[];
  /** The latest check couldn't finish: why, and when the rows shown were read. */
  unfinished?: { reason: string; at: string; readAt?: string };
  /** The last check a person asked for, once it finished: when, and whether it found the same things missing. */
  checked?: { at: string; unchanged?: true };
  /** Resume is offered, with or without a reply. */
  resume: boolean;
  checkAgain: boolean;
  /** Going on without a fix, once it is offered (AC-WAIVE-01). */
  goingOn?: Extract<MarkCompleteOffer, { offered: true }>;
}

/** What the card knows of the work beside its stop. */
export interface StopContext {
  kind: WorkKind;
  /** The work inside a sentence: "phase 3", "the delivery audit". */
  name: string;
  /** The agent the work's next session runs on. */
  agent: string;
  /** Items for the person hold this stop, however many. */
  itemsForPerson?: number;
  refreshing?: "feedback" | "recheck";
  developmentDelivery?: boolean;
  multiRepository?: boolean;
  baseBranch: string;
  /** The step the method puts before the PRD, when that is what stopped a stage; its card has none of a stop's ways on. */
  beforePrd?: { skill: string; title: string };
}

/** "No commits · no uncommitted changes", "2 commits · 3 uncommitted files", or the read that failed. */
export function workLine(work: NeedsYou["work"]): string {
  if (!work) return "Reading…";
  if ("unknown" in work) return work.unknown;
  const commits = work.repositories.reduce((sum, entry) => sum + entry.commits.length, 0);
  const files = work.repositories.reduce((sum, entry) => sum + entry.uncommittedFiles, 0);
  return `${commits === 0 ? "No commits" : `${commits} ${commits === 1 ? "commit" : "commits"}`} · ${files === 0 ? "no uncommitted changes" : `${files} uncommitted ${files === 1 ? "file" : "files"}`}`;
}

/** "2 minutes", "less than a minute", "1 hour 5 minutes". */
export function ranFor(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "less than a minute";
  const hours = Math.floor(minutes / 60); const rest = minutes % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return hours === 0 ? part(minutes, "minute") : rest === 0 ? part(hours, "hour") : `${part(hours, "hour")} ${part(rest, "minute")}`;
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const failed = (checks: readonly CheckResult[]) => checks.filter(check => !check.passed);

/** "It ended before the phase was done". */
function endedBefore({ kind, refreshing, developmentDelivery, multiRepository }: StopContext): string {
  switch (kind) {
    case "feedback": return "your feedback was worked in";
    case "refresh": return refreshing === "recheck" ? "the review was refreshed" : "your feedback was worked in";
    case "review": return "the review was ready";
    case "audit": return "the audit was done";
    case "preflight": return "the preflight was done";
    case "pull_request": return developmentDelivery ? "the delivery was finalized" : multiRepository ? "every pull request was ready" : "the pull request was ready";
    case "merge": return multiRepository ? "every pull request was merged" : "the pull request was merged";
    case "plan_push": return "the plan was pushed";
    default: return kind === "stage" ? "the stage was done" : "the phase was done";
  }
}

/** What a phase that left nothing behind says (Kiln Run Restart AC-CASE-01, AC-CASE-03). */
const BUILT_ELSEWHERE = "If it was built somewhere else, bring the work here first, since Kiln checks only this folder.";
const NOTHING_BUILT = `It has built nothing: no commits and no uncommitted changes. ${BUILT_ELSEWHERE}`;

/** No Kiln session ran this phase: only Kiln's own checks stopped it. */
export const ranNoSession = (kind: WorkKind, stop: NeedsYou): boolean => kind === "phase" && stop.sessionId === undefined && stop.finalMessage === undefined && stop.exitCode === undefined && stop.signal === undefined;

interface Words { heading: string; lines: string[]; error?: string; noList?: true }

/** The stop's heading and the sentences above its list: the first case that applies. */
function wordsOf(stop: NeedsYou, context: StopContext): Words {
  const { name, kind } = context;
  const ran = stop.agent ?? context.agent;
  const ended = `It ended before ${endedBefore(context)}`;
  const say = (heading: string, ...lines: (string | undefined)[]): Words => ({ heading, lines: lines.filter(line => line !== undefined) });
  if (context.beforePrd) return { ...say(`${context.beforePrd.title} comes before the PRD`, `The Enso Method puts \`${context.beforePrd.skill}\` next for this work, and Kiln starts at the PRD. Run it, commit what it writes, then reset Kiln for this PRD below and start again.`), noList: true };
  if (stop.preflight) return { ...say(stop.preflight.headline, stop.preflight.line), noList: true };
  if (stop.kind === "loop_limit") return { ...say(LOOP_STOP_LINE), noList: true };
  if (stop.bookkeeping) {
    const builder = stop.bookkeeping.finishedBy === stop.phaseId ? "Its own session" : `Phase ${stop.bookkeeping.finishedBy}’s session`;
    return { ...say(`${capital(name)} is done. Only Kiln’s record of it is out of date.`, `${builder} built and closed it, and Kiln accepted it then. The documents its delivery assessment was made against have changed since, and no session is left to assess it again. Kiln found nothing else missing: mark it done to carry on.`), noList: true };
  }
  if (stop.accountCheckFailed) return say("Kiln couldn’t check your Claude Code account.", "This usually means the computer was busy, not that anything is wrong with your subscription. Your work is saved. Kiln keeps checking and carries on by itself once it gets an answer.");
  if (stop.kind === "billing") return say("Billing needs a decision", "Your recorded session and completed work are saved. Approve the billing Kiln found on the Accounts card, or change where it comes from. Then press Resume for a saved conversation, or Check again if no session has started.");
  if (context.itemsForPerson) {
    const heading = `Kiln needs you for ${context.itemsForPerson === 1 ? "one thing" : `${context.itemsForPerson} things`}`;
    // An audit no launch of which began says so under the items' heading too (Kiln Run It Again AC-PAGE-01).
    return stop.audit && !stop.audit.began && stop.launchFailure ? { ...say(heading, stop.launchFailure.sentence, neverBeganLine(stop.launchFailure.launches ?? 1)), error: stop.launchFailure.error } : say(heading);
  }
  if (stop.ownStep) return say("Kiln couldn’t push the feature branch.", `Git said: ${stop.ownStep.detail}`);
  if (stop.kind === "selection" && failed(stop.checks).some(check => check.name === READINESS_CHECK)) return say(`${capital(name)} hasn’t started`, "Kiln couldn’t get it ready, and no new session has started. Fix what’s below, then press Check again.");
  if (stop.kind === "selection") return say(`${capital(name)} hasn’t started`, "Check the selected agent’s model, effort and sign-in, then press Check again. No new session has started.");
  if (stop.kind === "plan") {
    const asked = (stop.locate ?? []).filter(question => question.phaseFile !== undefined);
    // The plan itself reads, or this would be the whole run's stop, so what is left is a repository or the phase's folder.
    const unaddable = !asked.length && !stop.planRead && failed(stop.checks).some(check => check.name === PLAN_CHECK) ? "It names a repository Kiln couldn’t add to the workspace." : undefined;
    const why = asked.length === 1 ? `Phase ${stop.phaseId} names \`${asked[0]!.repository}\`, and Kiln couldn’t add it to the workspace.` : asked.length ? `Phase ${stop.phaseId} names repositories Kiln couldn’t add to the workspace.` : unaddable;
    return say(`${capital(name)} hasn’t started`, why);
  }
  if (kind === "stage" && stop.startAgain && !stop.launchFailure) return say("It stopped before its first response");
  const nothing = stop.case === "built_nothing" ? `${ran}’s latest conversation ran for ${ranFor(stop.conversationRanMs ?? 0)}. ${NOTHING_BUILT}` : undefined;
  if (stop.launchFailure || stop.case === "could_not_start") {
    // An earlier session may have begun one, whose last message the card then gives (Kiln Run Restart AC-CASE-04).
    const never = stop.case === undefined || stop.case === "could_not_start" ? `${ran} never began a conversation, so there is nothing to reply to.` : undefined;
    // How many launches Kiln made before it stopped (Kiln Run It Again AC-RETRY-03).
    const { launches } = stop.launchFailure ?? {};
    const tried = stop.audit && !stop.audit.began ? neverBeganLine(launches ?? 1) : launches !== undefined && launches > 1 ? triedAgain(launches) : undefined;
    return { ...say(`Kiln couldn’t start ${name}`, stop.launchFailure?.sentence, tried, stop.audit ? undefined : never, nothing ?? (stop.nothingToCheck ? BUILT_ELSEWHERE : undefined)), ...(stop.launchFailure ? { error: stop.launchFailure.error } : {}) };
  }
  if (stop.kind === "not_resumable") return say("Kiln couldn’t pick the session up again", stop.pressedResume ? "Kiln couldn’t resume this session when you pressed Resume." : stop.endedOnItsOwn ? "Kiln couldn’t resume this session. It had already ended by itself." : "Kiln was interrupted while this session was working, and couldn’t resume it.");
  if (stop.spawnError) return { ...say(stop.resumeCommand === undefined ? "Kiln couldn’t start this session" : "Kiln couldn’t restart this session", "This is the error it got."), error: stop.spawnError.message };
  // Only a session whose last message may not have arrived is stopped with everything in place.
  if (stop.checks.length && !failed(stop.checks).length && stop.kind === "done_check" && !stop.interrupted) return say(`${capital(name)} has everything it needs`, "The session ended, and Kiln can’t tell whether your last message reached it. Check again goes on from here.");
  if (stop.interrupted) return say(ended.replace("It ended", "It was interrupted"), "Kiln was interrupted while this session was working, and it needs recovery before it can continue.");
  if (ranNoSession(kind, stop)) return say(`${capital(name)} hasn’t passed its checks`, "No Kiln session ran this phase. Kiln checked it and found what’s below.");
  const closed = kind === "merge" ? failed(stop.checks).flatMap(check => check.facts).filter(fact => fact.includes("was closed on GitHub without merging")) : [];
  const standing = kind === "merge" ? closed.length ? undefined : context.multiRepository ? "The pull requests not yet merged are unchanged on GitHub." : "The pull request is unchanged on GitHub." : kind === "plan_push" ? `Nothing Kiln can see was pushed to origin/${context.baseBranch}.` : undefined;
  // Why a Cursor CLI or Antigravity CLI session failed is said under this, in Kiln's words.
  const why = stop.failure !== undefined && (stop.agentId === "cursor" || stop.agentId === "antigravity");
  if (stop.finalMessage !== undefined || stop.limit || why) return say(ended, standing, nothing);
  const how = stop.stoppedByHook ? "A hook stopped the session before it gave a final message." : stop.signal !== undefined ? `The session was ended by ${stop.signal} with no final message.`
    : stop.exitCode !== undefined && stop.exitCode !== 0 ? `The session exited with an error (exit code ${stop.exitCode}) and no final message.` : "The session exited with no final message.";
  return say(ended, how, standing, nothing);
}

/** What was reported of the session itself: these stand beside a question as they do above the list. */
function notesOf(stop: NeedsYou): string[] {
  // A question Codex asked by itself is on the card already.
  const requests = (stop.humanRequests ?? []).filter(request => stop.question === undefined || request.method !== "item/tool/requestUserInput").map(request => `${stop.agent ?? "Codex"} request: ${request.method} — needs a person`);
  // Kiln's own sentence for Cursor CLI's question says nothing the question doesn't.
  const failure = stop.question !== undefined && stop.agentId === "cursor" || stop.failure === stop.cleanupFailure ? undefined : stop.failure;
  return [stop.cleanupFailure === undefined ? undefined : `Cleanup failed: ${stop.cleanupFailure}`, failure, stop.cleanupWarning, stop.historyError, ...requests].filter(line => line !== undefined);
}

/** The latest check a person asked for: why it couldn't finish, or when it did and whether it found the same things missing. */
function recheckOf(stop: Pick<NeedsYou, "checkRun" | "checkedAt">): Pick<StopCardView, "unfinished" | "checked"> {
  const run = stop.checkRun;
  if (run && !run.finished && run.unfinishedReason !== undefined) return { unfinished: { reason: run.unfinishedReason, at: run.at, ...(stop.checkedAt ? { readAt: stop.checkedAt } : {}) } };
  return run?.finished && run.askedBy === "person" ? { checked: { at: run.at, ...(run.unchanged ? { unchanged: true as const } : {}) } } : {};
}

/** A stop of the whole run, on the card above the others (AC-STOP-03): what Kiln found, where its last check stands, and for a plan read from the feature branch, where its fix goes. */
export function runStopFound(stop: Pick<NeedsYou, "checks" | "checkRun" | "checkedAt">, planOnBranch = false): Pick<StopCardView, "lines" | "missing" | "unfinished" | "checked"> {
  return { ...(planOnBranch ? { lines: ["Kiln reads the plan from the feature branch, so commit the fix there."] } : {}), missing: failed(stop.checks).map(check => ({ ...check, name: checkTitle(check.name) })), ...recheckOf(stop) };
}

/** What each stop of the whole run waits for: on its own card, and in the line over the work's cards, which names it. */
const RUN_STOP_WAITS = {
  plan: { here: "it’s fixed", named: "the phase plan is fixed" }, branch: { here: "it’s up to date", named: "the feature branch is up to date" },
  billing: { here: "you decide", named: "billing is decided" }, other: { here: "it’s fixed", named: "it is fixed" },
  instruction: { here: "it’s settled", named: "the instruction Kiln lost track of is settled" }, storage: { here: "Kiln is started again", named: "Kiln is started again" },
  account: { here: "Kiln can check it. Kiln keeps trying and carries on by itself", named: "Kiln can check your Claude Code account" },
} as const;
type RunStopKind = keyof typeof RUN_STOP_WAITS;

/** "Nothing new starts until the phase plan is fixed": the run's stops as the line over the work's cards says them. */
export const nothingNewStarts = (stops: readonly RunStopKind[], where: "here" | "named" = "named"): string => `Nothing new starts until ${stops.length > 1 ? "both are settled" : RUN_STOP_WAITS[stops[0] ?? "other"][where]}`;

/**
 * What the card of the whole run's stops says once: that nothing new starts, and which phases carry
 * on and merge back (AC-STOP-03). A phase that is held, paused or stopped doesn't carry on.
 *
 *   runStopLine(["plan"], [{ id: "3", state: "running", mergesBack: true }])  // "Nothing new starts until it’s fixed. Phase 3 carries on and merges back when it finishes."
 */
export function runStopLine(stops: readonly RunStopKind[], phases: readonly { id: string; state: string; mergesBack: boolean }[]): string {
  const nothing = `${nothingNewStarts(stops, "here")}.`;
  const on = phases.filter(phase => phase.state === "running" || phase.state === "waiting");
  if (!on.length) return nothing;
  const many = on.length > 1;
  const back = on.every(phase => phase.mergesBack) ? ` and ${many ? "merge" : "merges"} back when ${many ? "they finish" : "it finishes"}` : "";
  return `${nothing} ${capital(phasesWord(on.map(phase => phase.id)))} ${many ? "carry" : "carries"} on${back}.`;
}

/**
 * What a stopped card says is missing and which of its two ways on it has.
 *
 *   stopCard(stop, { kind: "phase", name: "phase 3", agent: "Claude Code", baseBranch: "develop" })
 *   // { heading: "It ended before the phase was done", missing: [{ name: "Phase document closed", … }], resume: true, checkAgain: true }
 */
export function stopCard(stop: NeedsYou, context: StopContext): StopCardView {
  const words = wordsOf(stop, context);
  // A preflight's Check again is a new preflight, so nothing on its card compares two checks.
  const recheck = context.beforePrd || stop.preflight ? {} : recheckOf(stop);
  // Once a person's own recheck has looked, the question no longer says everything (AC-STOP-01).
  const listed = !words.noList && (stop.question === undefined || recheck.checked !== undefined || recheck.unfinished !== undefined && stop.checkRun?.askedBy === "person");
  // Items for the person are listed with their actions, so the row that only counts them says nothing more. A phase
  // that built nothing lists no completion checks until a person has them run (Kiln Run Restart AC-CASE-03).
  const missing = listed ? failed(stop.checks).filter(check => !(stop.planRead && check.name === PLAN_CHECK) && (!context.itemsForPerson || check.name !== HOLD_CHECK) && (!stop.nothingToCheck || check.reason)).map(check => ({ ...check, name: stop.accountCheckFailed && check.name === "Billing approval" ? "Account check" : checkTitle(check.name) })) : [];
  // What a failed start got is given once, as its error.
  const notes = notesOf(stop).filter(note => note !== words.error);
  const offer = stop.markComplete?.offered ? stop.markComplete : undefined;
  // A question stands where the heading would; what Kiln's own step met is still said.
  const headed = stop.question === undefined || !!stop.ownStep;
  return {
    ...(stop.question === undefined ? {} : { question: stop.question }),
    ...(headed ? { heading: words.heading } : {}),
    ...(headed && words.lines.length ? { lines: words.lines } : {}),
    ...(notes.length ? { notes } : {}),
    ...(words.error === undefined ? {} : { error: words.error }),
    ...(missing.length ? { missing } : {}),
    ...(stop.preflight ? { items: stop.preflight.items } : {}),
    ...recheck,
    resume: stop.resumeOffered && !context.beforePrd && !stop.preflight,
    checkAgain: !context.beforePrd,
    ...(offer && !context.beforePrd ? { goingOn: offer } : {}),
  };
}
