// The cards of the work in progress, the heading over them and the words of a pause (Kiln Follow
// Your Run UI, technical design "Work in Progress" and "Pausing and Going On"), worked out from the
// published snapshot and the few facts only the engine has. Pure: no clock, no files.

import { auditName } from "../audit/audit-names.js";
import type { AgentActivityFacts } from "../session/agent-activity.js";
import type { Timing } from "../session/timing.js";
import { AGENT_NAMES, AGENT_SAID } from "../state/agent-ids.js";
import type { AgentId } from "../state/records.js";
import type { TierView } from "./activity-models.js";
import { messageBeside } from "../session/session-question.js";
import { mergeCard, type MergeCardView } from "./merge-card.js";
import { listed, phasesWord, type UnconfirmedView } from "./parallel-view.js";
import type { PlanRowView } from "./run-view.js";
import { auditWords, countedStages, delivered, finishedRunWaits, kindOf, mergeHeldByExit, mergesByItself, piecesInProgress, planNumber, planPushed, pullRequestsWait, pressedItems, pressedWork, refreshWords, stageKeyOf, stageRow, stopOf, workName, workNames, type RunState, type WorkItem, type WorkKind, type WorkState } from "./run-state.js";
import type { ResumeHeldBy } from "./engine.js";
import type { LimitView, PhaseInProgressView, PhaseView, Snapshot } from "./snapshot.js";
import type { StoppedAuditView } from "./stopped-audit.js";
import { nothingNewStarts, runStopFound, stopCard, type StopCardView } from "./stop-words.js";
import type { TerminalAnswer } from "./terminal-answer.js";

/** The longest last message a card holds; pressing a longer one opens the session page at it. */
export const CARD_MESSAGE_LIMIT = 8_000;

/** What stands between interrupted or waiting work and Kiln going on with it. */
export type HeldBy = "pause" | "restart" | "billing" | "account" | "preflight" | "exit";
/** The same from what the engine publishes: a billing hold that only an unread account made waits for no decision. */
export const heldByOf = (held: ResumeHeldBy | undefined): HeldBy | undefined => held?.reason === "billing" && held.unread ? "account" : held?.reason;

/** What the engine knows of one piece of work in progress, by its key. */
export interface WorkFacts {
  agentId?: AgentId;
  /** `preparing` before its session starts, `checking` after it ended, `running` between them. */
  stage: "preparing" | "running" | "checking";
  /** A phase in a folder of its own that nothing has been started for: whatever holds the run takes its place back. */
  givesPlaceBack?: true;
  /** Its session can be paused and messaged, but only once it has opened its conversation, seconds after it starts. */
  opening?: true;
  /** Its session only prepares what the phase needs from finished phases, and a pause holds the phase itself back after that. */
  preparesFirst?: true;
  /** Set when its session takes no message on this agent, computer or version, so none once a restart has been resumed either. */
  takesNoMessages?: true;
  activity?: AgentActivityFacts;
  /** The work inside a sentence: "phase 3", "the delivery audit". */
  name?: string;
  /** How far the session of work a restart interrupted had got, which nothing else in the snapshot says. */
  steps?: NonNullable<PhaseInProgressView["steps"]>;
  /** What it waits for before Kiln goes on with it, once it was interrupted or while it waits for usage. */
  heldBy?: HeldBy;
  /** What Resume Kiln alone doesn't get past, while the run waits for it: what still holds the work then, or a saved conversation that can't be reopened. */
  afterResume?: HeldBy | "gone" | "ended";
  /** Its wait for usage while the run as a whole waits for Resume Kiln, which the snapshot then names nowhere else. */
  waiting?: NonNullable<Snapshot["waiting"]>;
  /** What a terminal can do about it (AC-STOP-02, AC-SESSION-03). */
  terminal?: TerminalAnswer;
}

/** A wait for an agent's usage to reset (AC-STOP-04). */
export interface UsageWaitView {
  /** The agent it waits for. */
  agent: string;
  /** The work's choice moved to that agent since the limit, which is then another agent's. */
  moved?: true;
  limit: LimitView;
  since: string;
  /** Resume now is offered; without it, `heldBy` says what the wait itself waits for. */
  resumeNow: boolean;
  heldBy?: HeldBy;
}

/** The card after a restart: how each piece of work goes on once the person presses Resume Kiln (AC-STOP-03). */
export interface RestartView {
  heading: string;
  rows: { key: string; circle: string; action: "start" | "resume" | "wait"; /** What Kiln does by itself after a finished run, in place of how work goes on. */ says?: string; /** The limit a waiting one waits for again. */ limit?: { agent: string; limit: LimitView }; /** The run's Pause now still holds it, so Resume Kiln alone doesn't go on with it. */ paused?: true; /** What still holds it once Resume Kiln is pressed, or that its conversation can't be reopened: work is then checked, and a preflight has `ended` with what it reported. */ then?: "preflight" | "billing" | "account" | "gone" | "ended" }[];
}

export interface WorkCardView {
  /** The activity: its session page's address and the card's anchor. */
  key: string;
  /** What an action on it is sent with: a split phase keeps the key it was launched as. */
  entryKey: string;
  kind: WorkKind;
  /** `done` is the merge's alone: a finished run keeps its card. */
  state: WorkState | "next" | "done";
  circle: string;
  /** What it is and where it stands in the plan, "phase 4 of 8 · Standard"; the page puts the state before it. */
  eyebrow: string;
  title: string;
  strip: { agent?: string; model?: string; effort?: string; tier?: TierView; startedAt?: string; timing?: Timing; /** Since when it has waited for the person. */ waitingSince?: string };
  /** The agent's last message; `cut` when the rest is only on the session page. `session`: the earlier session it was said in, when the latest never began. */
  said?: { by: string; text: string; at: string; line: number; session?: string; cut?: true };
  /** What it is doing now, while it runs or a pause finishes its step. */
  doing?: { kind: "preparing" | "checking" | "thinking" } | { kind: "action"; verb: string; target: string; since: string };
  lastActions: AgentActivityFacts["lastActions"];
  steps?: NonNullable<PhaseInProgressView["steps"]>;
  /** A stage's skill, in place of steps. */
  skill?: string;
  /** Whether its session can be sent a message now, or the sentence for why it can't be. A stage's field sends feedback. */
  message: { available: boolean; reason?: string; feedback?: true; /** At a review, feedback goes with a choice of what comes once it is in (AC-REVIEW-02). */ choice?: "early" | "final" };
  /** Whether it has a session to open. */
  session?: true;
  /** Beside other phases: pausing this one alone, and which phases carry on and which wait for it (AC-SESSION-02). */
  pauseAlone?: PauseChoice;
  /** What the card of the next work says about when it starts. */
  next?: "resume_kiln" | "paused" | "pausing" | "exiting" | "starting";
  /** What stopped work lacks and its two ways on (AC-STOP-01). */
  stop?: StopCardView;
  /** What a stopped audit left, and whether its card takes a reply or has Kiln run it again (Kiln Run It Again AC-PAGE-02). */
  audit?: StoppedAuditView;
  /** Kiln can't tell whether its session still runs: since when, and why (Kiln Run It Again AC-LIVE-01). */
  unconfirmed?: UnconfirmedView;
  /** Its session has ended while a pause still checks that nothing is left running, so it no longer works (Kiln Run It Again AC-LIVE-01). */
  ended?: true;
  /** The usage limit stopped work ran into, when that is what stopped it. */
  limit?: LimitView & { refusedAgainAt?: string };
  wait?: UsageWaitView;
  /** What work that was interrupted waits for, when that isn't Resume Kiln. */
  heldBy?: Exclude<HeldBy, "restart">;
  /** Its session waits for the run's billing decision, which has its own card. */
  launchHeld?: true;
  /** That decision is none yet: Kiln only couldn't read the account, and reads it again by itself. */
  accountUnread?: true;
  /** What a terminal can do about it, or when it will be able to. */
  terminal?: TerminalAnswer;
  /** What the merge waits for, does or did, and what GitHub says of each pull request (AC-MERGE-01 to AC-MERGE-03). */
  merge?: MergeCardView;
}

export interface WorkHeading { heading: string; next?: string }

/** One choice of the Pause menu, with the line that says what it does before it is chosen. */
export interface PauseChoice { available: boolean; label: string; line: string; reason?: string }
export interface PauseWords {
  /** Whether Pause acts on every phase in progress or on the one thing running. */
  scope: "run" | "work";
  now: PauseChoice;
  after: PauseChoice;
  /** A later pause that is set: "Kiln pauses when phases 3 and 4 are done." */
  pending?: string;
  /** The run's Pause now, before it has taken hold: what has stopped and what still finishes. */
  stopping?: string;
  /** Once it has taken hold. */
  held?: string;
}

const AGENT_LABELS: Record<AgentId, string> = { claude_code: "Claude Code", codex: "Codex", cursor: "Cursor CLI", antigravity: "Antigravity CLI" };
const COUNT = ["No", "One", "Two", "Three"];
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const areDone = (ids: readonly string[]) => `${phasesWord(ids)} ${ids.length > 1 ? "are" : "is"} done`;
const rowOf = (snapshot: Snapshot, key: string): PhaseView | undefined => (snapshot.activities ?? snapshot.phases).find(row => row.id === key);
const isStage = (kind: WorkKind) => kind === "stage" || kind === "feedback" || kind === "refresh" || kind === "review";

/** "phase 4 of 8", "requirements stage 3 of 9", or the work's own name. */
function placeOf(snapshot: Snapshot, item: Pick<WorkItem, "key" | "kind">): string {
  if (item.kind === "phase") return `phase ${item.key}${snapshot.feature.phasesTotal ? ` of ${snapshot.feature.phasesTotal}` : ""}`;
  const row = stageRow(snapshot, item.key);
  const number = row && planNumber(snapshot, row);
  if (number) return `requirements stage ${number} of ${countedStages(snapshot.requirements!.rows).length}`;
  if (item.kind === "audit") {
    const audit = rowOf(snapshot, item.key);
    return audit?.fixing ? auditName({ kind: "test_audit", fixing: audit.fixing }).sentence : auditWords(audit);
  }
  return item.kind === "stage" ? "requirements" : workName(snapshot, { ...item, state: "running" });
}

const TIERS: Record<TierView["value"], string> = { demanding: "Demanding", standard: "Standard", mechanical: "Mechanical" } as Record<TierView["value"], string>;
const tierWord = (tier: TierView | undefined) => tier && TIERS[tier.value] ? ` · ${TIERS[tier.value]}` : "";

function titleOf(snapshot: Snapshot, item: CardItem, row: PlanRowView | undefined): string {
  if (item.kind === "feedback") return "Working your feedback in";
  if (item.kind === "refresh") return capital(refreshWords(snapshot, { ...item, state: "running" }));
  return row?.title ?? stageRow(snapshot, item.key)?.title ?? rowOf(snapshot, item.key)?.title ?? capital(workName(snapshot, { ...item, state: "running" }));
}

/** Why work that isn't running takes no message: what can be said to it goes with its Resume. */
const AT_REST: Partial<Record<CardItem["state"], string>> = {
  needs_you: "It has stopped, so it can’t be messaged.", paused: "It can’t be messaged while it is paused.",
  waiting: "It can’t be messaged while it waits for usage.", interrupted: "It can be messaged once Kiln has resumed it.",
  unconfirmed: "It can’t be messaged while Kiln checks whether its session is still running.",
};

const CODEX_TAKES_NONE = "Codex can’t be messaged while it runs.";

/** The review whose feedback takes a choice of what comes next, as the engine's `feedbackChoice` has it: while feedback is worked in, the choice is made. */
const feedbackChoice = ({ requirements }: Snapshot) => requirements?.refreshing === "feedback" ? undefined : requirements?.atReview;
/** What the person writes on a requirements stage's card, running or next: feedback, with its choice at a review. */
const takesFeedback = (snapshot: Snapshot): WorkCardView["message"] => { const choice = feedbackChoice(snapshot); return { available: true, feedback: true, ...(choice ? { choice } : {}) }; };

/** Whether this work can be sent a message now, or why not, by the kind of work, where it stands and the agent. */
function messageOf(snapshot: Snapshot, item: CardItem, facts: WorkFacts | undefined, live: Snapshot["liveControl"]): WorkCardView["message"] {
  // A step Kiln doesn't run, before the PRD, has nobody to give feedback to.
  if (isStage(item.kind)) return snapshot.requirements?.beforePrd ? { available: false, reason: "Kiln doesn’t run this step, so there is no session to message." } : takesFeedback(snapshot);
  if (item.kind === "merge") {
    // Its card also stands while the pull requests wait for the person and once they are merged, when no session has anything to be told.
    const begun = snapshot.afterDelivery?.merge && snapshot.afterDelivery.merge.state !== "done";
    return { available: false, ...(item.state === "running" ? { reason: "The merge can’t be messaged or paused while it runs." } : begun ? { reason: "The merge can’t be messaged or paused." } : {}) };
  }
  const never = item.kind === "preflight" ? "The preflight" : item.kind === "pull_request" ? "The pull request’s session" : item.kind === "plan_push" ? "The push of the plan" : undefined;
  if (never) return { available: false, reason: `${never} can’t be messaged or paused.` };
  // Interrupted work goes on in the same session, which then takes no message either, and nor will the one being got ready.
  if (facts?.takesNoMessages && (item.state === "interrupted" || item.state === "running" && facts.stage === "preparing")) return { available: false, reason: facts.agentId === "codex" ? CODEX_TAKES_NONE : `${facts.agentId ? AGENT_LABELS[facts.agentId] : "Its session"} can’t be messaged here.` };
  const atRest = AT_REST[item.state];
  if (atRest) return { available: false, reason: atRest };
  if (facts?.agentId === "codex") return { available: false, reason: CODEX_TAKES_NONE };
  if (facts?.stage === "preparing") return { available: false, reason: "It can be messaged once its session has started." };
  if (facts?.opening) return { available: false, reason: "It can be messaged once its session has opened, in a few seconds." };
  if (facts?.stage === "checking") return { available: false, reason: "Its session has ended, so it can’t be messaged." };
  // One the run's pause lets finish still reads what it is sent.
  if (item.state === "pausing" && !live?.input?.available) return { available: false, reason: "It can’t be messaged while it pauses." };
  if (!live) return { available: false, reason: "This session can’t be messaged." };
  return live.input?.available ? { available: true } : { available: false, reason: live.input?.reason ?? live.reason ?? "This session can’t be messaged." };
}

/** This work's own part of the snapshot, while phases run side by side or a preflight stands beside them. */
const besideOthers = (snapshot: Snapshot, key: string): PhaseInProgressView | undefined => piecesInProgress(snapshot).find(one => one.phaseId === key);

/** Work with a card: in progress, or the merge of a finished run. */
type CardItem = Omit<WorkItem, "state"> & { state: WorkState | "done" };

function cardOf(snapshot: Snapshot, item: CardItem, facts: WorkFacts | undefined, planRow: PlanRowView | undefined): WorkCardView {
  const entry = besideOthers(snapshot, item.key);
  const current = entry ? entry.current : snapshot.current?.phaseId === item.key ? snapshot.current : undefined;
  const stop = entry ? entry.needsYou : snapshot.needsYou?.phaseId === item.key ? snapshot.needsYou : undefined;
  const waiting = entry ? entry.waiting : snapshot.waiting?.phaseId === item.key ? snapshot.waiting : facts?.waiting;
  const live = entry ? entry.liveControl : snapshot.inProgress ? undefined : snapshot.liveControl;
  const row = rowOf(snapshot, item.key);
  const stage = stageRow(snapshot, item.key);
  const choice = current?.choice ?? (row?.model ?? stage?.model)?.choice;
  const agent = facts?.agentId ? AGENT_LABELS[facts.agentId] : (stop ?? waiting ?? current)?.agent ?? choice?.agent;
  const model = current?.choice?.modelName ?? (current?.model || stop?.model || waiting?.model || choice?.modelName);
  const effort = current ? current.choice?.effort ?? current.effort : stop?.effort ?? waiting?.effort ?? choice?.effort;
  const tier = current?.tier ?? row?.tier;
  const session = current?.startedAt ?? stop?.sessionStartedAt ?? waiting?.sessionStartedAt ?? row?.sessionStartedAt;
  // A stage counts from when Kiln chose it, which can be before any session of it began.
  const startedAt = current?.startedAt ?? stop?.sessionStartedAt ?? waiting?.sessionStartedAt ?? stage?.startedAt ?? row?.sessionStartedAt;
  const timing = row?.timing ?? stage?.timing;
  const after = item.kind === "merge" ? snapshot.afterDelivery?.merge : item.kind === "plan_push" ? snapshot.afterDelivery?.planPush : undefined;
  const unconfirmed = item.state === "unconfirmed" ? current?.unconfirmed ?? row?.unconfirmed ?? stage?.unconfirmed ?? after?.unconfirmed : undefined;
  const steps = current?.steps ?? stop?.steps ?? waiting?.steps ?? entry?.steps ?? facts?.steps;
  // A run whose only words are its result has no message of its own among its output, and one that couldn't be
  // launched has none at all: then the earlier conversation's stands (Kiln Run Restart AC-CASE-04).
  const earlier = stop?.conversationMessage;
  const result = stop?.finalMessage !== undefined ? { text: stop.finalMessage, at: stop.sessionEndedAt ?? stop.stoppedAt, line: stop.outputLineCount ?? 1 } : earlier?.finalMessage !== undefined ? { text: earlier.finalMessage, at: earlier.endedAt, line: earlier.line, session: earlier.sessionId } : undefined;
  const message = facts?.activity?.lastMessage ?? (item.state === "needs_you" && !stop?.limit ? result : undefined);
  // A session a pause has already stopped is doing nothing; the pause's own line says what is left.
  const ended = item.state === "pausing" && (!!live?.pauseNow?.stopped || !current);
  const moving = item.state === "running" || item.state === "pausing" && !ended;
  const stageOf = facts?.stage ?? "preparing";
  const running = facts?.activity?.running;
  const said = message && saidOf(message, stop);
  // An audit's earlier conversation can have run on another agent than the launch that failed after it.
  const earlierAgent = message === result && result?.session ? (Object.keys(AGENT_NAMES) as AgentId[]).find(id => AGENT_NAMES[id] === stop?.audit?.earlierAgent) : undefined;
  const speaker = earlierAgent ?? facts?.agentId;
  const agentName = agent ?? "Claude Code";
  const held = item.state === "needs_you" && stop;
  // Paused work lists nothing until the person tried to go on from it and Kiln found it unfinished (Kiln Pause Now AC-PAUSE-06).
  const checked = item.state === "paused" && stop?.checkRun?.askedBy === "person" && (stop.checks.some(check => !check.passed) || !stop.checkRun.finished) ? stop : undefined;
  return {
    key: item.key, entryKey: entry?.key ?? item.key, kind: item.kind, state: item.state,
    circle: planRow?.circle ?? (item.kind === "preflight" ? "PF" : item.kind === "feedback" || item.kind === "refresh" ? "R" : item.key),
    eyebrow: `${placeOf(snapshot, item)}${item.kind === "phase" ? tierWord(tier) : ""}`,
    title: titleOf(snapshot, item, planRow),
    strip: { ...(agent ? { agent } : {}), ...(model ? { model } : {}), ...(effort ? { effort } : {}), ...(tier && item.kind === "phase" ? { tier } : {}), ...(startedAt ? { startedAt } : {}), ...(timing ? { timing } : {}) },
    ...(said ? { said: { by: speaker ? AGENT_SAID[speaker] : "The agent", at: message!.at, line: message!.line, ...(message === result && result?.session ? { session: result.session } : {}), ...said } } : {}),
    ...(moving ? { doing: stageOf !== "running" ? { kind: stageOf } : running ? { kind: "action" as const, ...running } : { kind: "thinking" as const } } : {}),
    lastActions: facts?.activity?.lastActions ?? [],
    ...(steps?.length && item.kind === "phase" ? { steps } : {}),
    ...(stage?.skill ? { skill: stage.skill } : {}),
    message: messageOf(snapshot, item, facts, live),
    ...(session || message || facts?.activity || stop?.ranBefore ? { session: true as const } : {}),
    ...(held ? { stop: stopCard(stop, stopContext(snapshot, item, facts, agentName)) } : {}),
    ...(checked ? { stop: { heading: `${capital(facts?.name ?? workName(snapshot, { ...item, state: "paused" }))} isn’t done yet`, ...runStopFound(checked), resume: false, checkAgain: true } } : {}),
    ...(held && stop.audit ? { audit: stop.audit } : {}),
    ...(unconfirmed ? { unconfirmed } : {}),
    ...(ended ? { ended: true as const } : {}),
    ...(held && stop.limit ? { limit: stop.limit } : {}),
    ...(waiting && item.state === "waiting" ? { wait: waitOf(snapshot, entry, waiting, agentName, facts) } : {}),
    ...(item.state === "interrupted" && facts?.heldBy && facts.heldBy !== "restart" ? { heldBy: facts.heldBy } : {}),
    ...(entry?.launchHeldByBilling && entry.resumeHeldBy?.reason !== "billing" ? { launchHeld: true as const, ...(accountUnread(snapshot) ? { accountUnread: true as const } : {}) } : {}),
    ...(facts?.terminal ? { terminal: facts.terminal } : {}),
  };
}

/** The last message as its card gives it: cut when it is long, and without a question the card already shows (AC-STOP-01). A preflight's is the report its items come from. */
function saidOf(message: { text: string }, stop: Snapshot["needsYou"]): { text: string; cut?: true } | undefined {
  if (stop?.preflight) return undefined;
  const text = stop?.question === undefined ? message.text : messageBeside(message.text, stop.question);
  if (text === undefined) return undefined;
  return text.length > CARD_MESSAGE_LIMIT ? { text: text.slice(0, CARD_MESSAGE_LIMIT), cut: true } : { text };
}

function stopContext(snapshot: Snapshot, item: CardItem, facts: WorkFacts | undefined, agent: string): Parameters<typeof stopCard>[1] {
  const { requirements, feature, settings } = snapshot;
  const items = item.kind === "phase" ? 0 : snapshot.items?.length ?? 0;
  const refreshing = stageRow(snapshot, item.key)?.refreshing;
  return {
    kind: item.kind, name: facts?.name ?? workName(snapshot, { ...item, state: "needs_you" }), agent, baseBranch: settings.baseBranch,
    ...(items ? { itemsForPerson: items } : {}), ...(refreshing ? { refreshing } : {}),
    ...(snapshot.developmentDelivery?.authorization.enabled ? { developmentDelivery: true } : {}), ...(feature.multiRepository ? { multiRepository: true } : {}),
    ...(requirements?.beforePrd ? { beforePrd: requirements.beforePrd } : {}),
  };
}

function waitOf(snapshot: Snapshot, entry: PhaseInProgressView | undefined, waiting: NonNullable<Snapshot["waiting"]>, agent: string, facts: WorkFacts | undefined): UsageWaitView {
  // Each phase side by side has its own answer: one the person set going after a restart no longer waits for Resume Kiln.
  const heldBy = entry ? heldByOf(entry.resumeHeldBy) ?? (snapshot.pause.active ? "pause" as const : undefined) : facts?.heldBy ?? (snapshot.restartReview ? "restart" as const : snapshot.pause.active ? "pause" as const : undefined);
  // Work whose choice moved since waits for the agent it runs on now, whose limit it never met (Kiln Phase Model Tiers AC-AGENTS-04).
  const watched = waiting.limit.agentId;
  const moved = watched !== undefined && watched !== (waiting.agentId ?? "claude_code");
  return { agent: moved ? AGENT_NAMES[watched] : waiting.agent ?? agent, ...(moved ? { moved: true as const } : {}), limit: waiting.limit, since: waiting.since, resumeNow: heldBy === undefined, ...(heldBy ? { heldBy } : {}) };
}

const ROW_KINDS: Partial<Record<PlanRowView["kind"], WorkKind>> = { stage: "stage", review: "review", next_stage: "stage", preflight: "preflight", phase: "phase", delivery_audit: "audit", test_audit: "audit", plan_push: "plan_push", merge: "pull_request" };

/** Whether a piece of work's launch waits for the billing decision: it counts as in progress, and nothing of it runs. */
const heldByBilling = (snapshot: Snapshot, item: WorkItem): boolean => !!besideOthers(snapshot, item.key)?.launchHeldByBilling;
/** Whether that decision is none yet: Kiln only couldn't read the account, and reads it again by itself. */
const accountUnread = (snapshot: Snapshot): boolean => !!snapshot.runStops?.some(one => one.accountCheckFailed);
const ACCOUNT_READ = "Kiln can check your Claude Code account";

/** Why running work has no session that Pause now could stop: its launch waits for the billing decision, its session hasn't started, or it has ended and Kiln checks the work. */
function noSession(snapshot: Snapshot, item: WorkItem, facts: WorkFacts | undefined): keyof typeof NO_SESSION | undefined {
  if (item.state === "unconfirmed") return "unconfirmed";
  if (item.state !== "running") return undefined;
  if (heldByBilling(snapshot, item)) return accountUnread(snapshot) ? "account" : "billing";
  if (facts?.opening) return "opening";
  return facts && facts.stage !== "running" ? facts.stage : feedbackAhead(item) ? "preparing" : undefined;
}
/** Feedback sent at a review that Kiln is about to work in: no session of it has begun, so a pause comes before it. */
export const feedbackAhead = (item: WorkItem): boolean => item.kind === "feedback" && item.key === "kiln:final";
const NO_SESSION = {
  billing: () => "It waits for your billing decision, so there is nothing to stop.",
  account: () => `It waits until ${ACCOUNT_READ}, so there is nothing to stop.`,
  preparing: () => "Its session hasn’t started yet, so there is nothing to stop.",
  unconfirmed: () => "Kiln is checking whether its session is still running, so it can’t be stopped yet.",
  opening: () => "Its session is still opening. Pause now works in a few seconds, once it has.",
  checking: (kind: string) => `Its session has ended, and Kiln finishes checking the ${kind} first.`,
};

/** Whether a pause or an exit after what is in progress is set, so that nothing new starts before all of it is over. */
const nothingNew = (snapshot: Snapshot): boolean => snapshot.pause.pending && snapshot.pause.waitsFor === undefined || !!snapshot.exit?.holds;

/** Whether a pause that was chosen takes hold before the next work starts, when nothing is in progress for it to wait for. */
export const pausesBeforeNext = ({ pause }: Snapshot): boolean => pause.pending && pause.waitsFor === undefined && pause.resumes === undefined;

/** Whether a phase that hasn't started waits until this one, in progress, is over; one that runs alone waits for all that is in progress, and a pause or an exit after it does too. */
function waitsFor(snapshot: Snapshot, run: RunState, row: PhaseView, key: string): boolean {
  const { waits } = row;
  // It waits for another phase in progress first, and then for the rest of them.
  if (waits?.reason === "after" && (row.runsAlone || nothingNew(snapshot)) && run.work.some(item => item.kind === "phase" && waits.phases.includes(item.key))) return true;
  if (waits?.reason === "after" || waits?.reason === "waits_to_run_alone") return waits.phases.includes(key);
  // One at a time, whatever hasn't started waits for all that is in progress, whatever holds the run besides.
  return waits?.reason === "run_held" && (snapshot.settings.phasesRun?.choice === "one_at_a_time" || !!row.runsAlone || waits.hold === "pause_after" || waits.hold === "exit");
}

/** Pausing one phase while others are in progress: what it does to each of them. */
function pauseAlone(snapshot: Snapshot, run: RunState, item: WorkItem, facts: WorkFacts | undefined): PauseChoice {
  if (facts?.agentId === "codex") return { available: false, label: "Pause now", line: "Codex can’t be paused part way through a phase." };
  const live = besideOthers(snapshot, item.key)?.liveControl;
  const others = run.work.filter(one => one.key !== item.key && one.kind === "phase" && one.state === "running" && !heldByBilling(snapshot, one)).map(one => one.key);
  const waiting = snapshot.phases.filter(row => waitsFor(snapshot, run, row, item.key)).map(row => row.id);
  const none = noSession(snapshot, item, facts);
  const reason = none ? NO_SESSION[none]("phase") : live?.reason;
  return {
    available: !none && !!live?.available, label: "Pause now", ...(reason ? { reason } : {}),
    line: [`Only phase ${item.key}.`, ...(others.length ? [`${capital(phasesWord(others))} ${others.length > 1 ? "carry" : "carries"} on.`] : []), ...(waiting.length ? [`${capital(phasesWord(waiting))} ${waiting.length > 1 ? "wait" : "waits"} for it.`] : []), ...(live?.pauses === "at_end" ? [ENDS_FIRST(`phase ${item.key}`)] : [])].join(" "),
  };
}

/** The card of the work that comes next, while nothing is in progress and nothing waits for the person. */
function nextCard(snapshot: Snapshot, row: PlanRowView, stepsAhead?: (phase: string) => WorkCardView["steps"]): WorkCardView | undefined {
  const kind = ROW_KINDS[row.kind];
  if (!kind) return undefined;
  const phase = rowOf(snapshot, row.key);
  const choice = row.model?.choice ?? phase?.model?.choice;
  const steps = kind === "phase" ? stepsAhead?.(row.key) : undefined;
  const why = snapshot.restartReview ? "resume_kiln" : snapshot.feature.state === "paused" || snapshot.pause.active ? "paused" : snapshot.exit?.holds ? "exiting" : pausesBeforeNext(snapshot) ? "pausing" : "starting";
  return {
    key: row.key, entryKey: row.key, kind, state: "next", circle: row.circle, title: row.title,
    eyebrow: `${kind === "stage" || kind === "phase" || kind === "audit" ? placeOf(snapshot, { key: row.key, kind }) : row.title.charAt(0).toLowerCase() + row.title.slice(1)}${kind === "phase" ? tierWord(phase?.tier) : ""}`,
    strip: { ...(choice ? { agent: choice.agent, model: choice.modelName } : {}), ...(choice?.effort ? { effort: choice.effort } : {}), ...(phase?.tier ? { tier: phase.tier } : {}) },
    ...(steps ? { steps } : {}),
    lastActions: [], message: isStage(kind) ? takesFeedback(snapshot) : { available: false }, next: why,
  };
}

/** Whether the merge Kiln starts by itself waits for Resume Kiln (Kiln Run It Again AC-HOLD-03). */
const autoMergeWaits = (snapshot: Snapshot): boolean => finishedRunWaits(snapshot) && pullRequestsWait(snapshot) && mergesByItself(snapshot);

/**
 * The merge's card, which stands in the same place from the moment the build is over: while the pull
 * request waits, while it merges, once it is merged, and while its session is stopped.
 */
function mergeCardOf(snapshot: Snapshot, item: WorkItem | undefined, facts: WorkFacts | undefined, planRow: PlanRowView | undefined): WorkCardView {
  const card = cardOf(snapshot, item ?? { key: "merge", kind: "merge", state: "done" }, facts, planRow);
  // Until its session starts, what a launch would run it on now, which near a usage limit is the fallback.
  const choice = snapshot.afterDelivery?.mergesOn;
  // `mergeAgent` is the one Kiln launches it on, never the agent in use now (Kiln Model Modes AC-ROW-01).
  const launches = (Object.keys(AGENT_NAMES) as AgentId[]).find(id => AGENT_NAMES[id] === snapshot.mergeAgent);
  const agentId = choice?.agentId ?? facts?.agentId ?? launches ?? rowOf(snapshot, "merge")?.model?.choice?.agentId ?? "claude_code";
  const { title, waitingSince, eyebrow, merge } = mergeCard(snapshot, AGENT_SAID[agentId]);
  // One that Kiln's exit holds back, or that Kiln starts once it is resumed, hasn't started: it is the next work.
  const held = mergeHeldByExit(snapshot) ? { state: "next" as const, next: "exiting" as const } : autoMergeWaits(snapshot) ? { state: "next" as const, next: "resume_kiln" as const } : {};
  return { ...card, ...held, title, eyebrow, merge,
    strip: { ...(merge.stage === "merged" ? {} : { agent: AGENT_NAMES[agentId] }), ...card.strip, ...(choice ? { agent: choice.agent, model: choice.modelName, ...(choice.effort ? { effort: choice.effort } : {}) } : {}), ...(waitingSince ? { waitingSince } : {}) } };
}

/**
 * One card for each piece of work in progress, in the order it is listed, or the next work's when
 * there is none.
 *
 *   workCards(snapshot, runState(snapshot), facts, planRows, nextRow)
 *   // [{ key: "4", state: "running", eyebrow: "phase 4 of 8 · Standard", doing: { kind: "action", verb: "Run", target: "npm test", … }, … }]
 */
export function workCards(snapshot: Snapshot, run: RunState, facts: Readonly<Record<string, WorkFacts>>, rows: readonly PlanRowView[], next: PlanRowView | undefined, stepsAhead?: (phase: string) => WorkCardView["steps"]): WorkCardView[] {
  if (["not_started", "folder_missing"].includes(snapshot.feature.state)) return [];
  const planRow = (key: string) => rows.find(row => row.key === key || row.session === key);
  // Once the run is over its merge keeps a card, with the push of a new plan above it. Checking for new phases and making them ready show in the offer's place.
  if (delivered(snapshot) || run.work.some(item => item.kind === "merge" || item.kind === "plan_push")) return [
    // A stop that reopened the finished run, as on its pull request, an audit or a phase, needs the person first (AC-STOP-01).
    ...run.work.filter(item => !["plan_push", "merge", "checking", "preparing"].includes(item.kind)).map(item => cardOf(snapshot, item, facts[item.key], planRow(item.key))),
    ...run.work.filter(item => item.kind === "plan_push").map(item => cardOf(snapshot, item, facts[item.key], planRow(item.key))),
    mergeCardOf(snapshot, run.work.find(item => item.kind === "merge"), facts.merge, planRow("merge")),
  ];
  const several = run.work.filter(item => item.kind === "phase").length > 1;
  if (run.work.length) return run.work.map(item => ({
    ...cardOf(snapshot, item, facts[item.key], planRow(item.key)),
    ...(several && item.kind === "phase" ? { pauseAlone: pauseAlone(snapshot, run, item, facts[item.key]) } : {}),
  }));
  // What comes next was read before the run couldn't be read again, so it isn't said (Kiln Run It Again AC-HOLD-03).
  if (run.runStop || snapshot.restartReviewCheckFailed || !next || snapshot.requirements?.beforePrd) return [];
  const card = nextCard(snapshot, next, stepsAhead);
  return card ? [card] : [];
}

/**
 * How each piece of work goes on once the person presses Resume Kiln, or what Kiln would start when
 * nothing was in progress (AC-STOP-03).
 *
 *   restartView(reopened, run, rows, cards)
 *   // { heading: "Kiln was stopped while two phases were in progress", rows: [{ key: "3", circle: "3", action: "resume" }, { key: "4", circle: "4", action: "wait", limit: … }] }
 */
export function restartView(snapshot: Snapshot, run: RunState, rows: readonly PlanRowView[], cards: readonly WorkCardView[], facts: Readonly<Record<string, WorkFacts>> = {}): RestartView | undefined {
  if (!snapshot.restartReview) return undefined;
  const press = pressedWork(snapshot.restartReview);
  const part = (key: string) => {
    // Between two stages the review names only that the next one starts.
    const stage = stageRow(snapshot, key);
    const at = stage ? stageKeyOf(stage) : key;
    return rows.find(row => row.key === at || row.session === at);
  };
  const interrupted = run.work.filter(item => press.some(one => one.activityKey === item.key && one.action !== "start"));
  const phases = interrupted.filter(item => item.kind === "phase");
  const first = part(press[0]!.activityKey);
  const [ahead] = pressedItems(snapshot, run.work);
  const starts = ahead?.kind === "merge" ? "the merge" : ahead && isStage(ahead.kind) ? workName(snapshot, ahead) : first ? nextName(first).replace(/^(Phase|The) /, word => word.toLowerCase()) : "the next step";
  const heading = interrupted.length > 1 && phases.length === interrupted.length ? `Kiln was stopped while ${COUNT[phases.length]?.toLowerCase() ?? phases.length} phases were in progress`
    : interrupted.length ? `Kiln was stopped while ${listed(interrupted.map(item => workName(snapshot, item)))} ${interrupted.length > 1 ? "were" : "was"} in progress`
    : ahead?.kind === "checking" ? "Kiln was stopped before it checked for new phases again" : `Kiln was stopped before ${ahead?.kind === "plan_push" ? "it pushed the plan" : `${starts} started`}`;
  return { heading, rows: press.map(one => {
    // A phase its session split has its card under the part it is on.
    const card = cards.find(card => card.key === one.activityKey || card.entryKey === one.activityKey);
    const wait = one.action === "wait" ? card?.wait : undefined;
    const paused = (card?.wait ?? card)?.heldBy === "pause";
    const then = facts[card?.key ?? one.activityKey]?.afterResume;
    const says = planPushed(snapshot, one.activityKey) ? "The plan is pushed. Kiln checks for new phases again, and starts the build when the same phases are still ready" : one.activityKey === "merge" && autoMergeWaits(snapshot) ? "Merge automatically is on, so Kiln starts the merge" : undefined;
    return { key: one.activityKey, ...(says ? { says } : {}), circle: part(one.activityKey)?.circle ?? one.activityKey, action: one.action, ...(wait ? { limit: { agent: wait.agent, limit: wait.limit } } : {}), ...(paused ? { paused: true as const } : {}), ...(!paused && then && then !== "pause" && then !== "restart" && then !== "exit" ? { then } : {}) };
  }) };
}

/** What the next row is called where it starts a sentence: "Phase 5", "The delivery audit". */
const nextName = (row: PlanRowView): string => row.kind === "phase" ? `Phase ${row.key}` : row.kind === "merge" ? "The pull request" : row.kind === "preflight" ? "The preflight" : row.title !== "Fixing tests" && (row.kind === "delivery_audit" || row.kind === "test_audit") ? `The ${row.title.toLowerCase()}` : row.title;

const once = (ids: readonly string[]) => ids.length === 1 ? "when it is done" : ids.length === 2 ? "when both are done" : "when all three are done";

/** When a phase that only waits for a place starts: more than one has to finish first where more are in progress than the number chosen now. */
function placeFrees({ settings }: Snapshot, phases: readonly string[]): string {
  if (phases.length === 1) return "when it finishes";
  const { phasesRun } = settings;
  const first = phases.length + 1 - (phasesRun?.choice === "in_parallel" ? phasesRun.atMost : phasesRun ? 1 : phases.length);
  return first <= 1 ? "when one finishes" : first >= phases.length ? once(phases) : `when ${COUNT[first]!.toLowerCase()} finish`;
}

/** The phase that starts before one that runs alone, though it stands after that one's wait: an earlier one that needs only a place, or only phases in progress to be done (`after`). */
function startsBefore(snapshot: Snapshot, alone: string, phases: readonly string[]): { id: string; after?: string[] } | undefined {
  for (const { id, waits } of snapshot.phases.slice(0, Math.max(0, snapshot.phases.findIndex(row => row.id === alone)))) {
    if (waits?.reason === "no_place") return { id };
    if (waits?.reason === "after" && waits.phases.every(one => phases.includes(one))) return { id, after: waits.phases };
  }
  return undefined;
}

/** The line over the cards: how much is in progress, and what starts next and when (AC-PARALLEL-02). `together`: the phases that would start at once, while none is in progress or a preflight comes before them. */
export function workHeading(snapshot: Snapshot, run: RunState, next: PlanRowView | undefined, together: readonly string[] = []): WorkHeading | undefined {
  if (delivered(snapshot) || ["not_started", "folder_missing"].includes(snapshot.feature.state) || snapshot.requirements?.beforePrd) return undefined;
  const { work } = run;
  const phases = work.filter(item => item.kind === "phase").map(item => item.key);
  const all = (state: WorkState) => work.length > 0 && work.every(item => item.state === state);
  const paused = !!snapshot.pause.run || snapshot.feature.state === "paused" || snapshot.pause.active;
  /** Whether the next work starts only once the person resumes: a pause holds, or takes hold before it. */
  const resumes = paused || !work.length && pausesBeforeNext(snapshot);
  const stages = work.some(item => isStage(item.kind));
  // Beside work that needs the person, what Resume Kiln goes on with is named, because the rest isn't its to resume.
  const pressed = run.resumeKiln && work.some(item => ["needs_you", "running", "pausing"].includes(item.state)) ? pressedItems(snapshot, work) : [];
  const waits = pressed.length ? `${capital(workNames(snapshot, pressed))} ${pressed.length > 1 ? "wait" : "waits"} for Resume Kiln` : undefined;
  const after = all("paused") ? " paused" : run.resumeKiln && !waits ? " to resume" : " in progress";
  // A preflight beside phases runs, or waits for the person, before anything else goes on.
  const preflight = phases.length > 0 && work.some(item => item.kind === "preflight");
  const count = `${COUNT[phases.length] ?? phases.length} ${phases.length === 1 ? "phase" : "phases"}`;
  const what = !work.length ? "Nothing is running" : phases.length ? `${preflight ? `Preflight and ${count.toLowerCase()}` : count}${after}` : stages ? `Requirements${after}` : `${capital(workName(snapshot, work[0]!))}${after}`;
  const line = (words: string | undefined): WorkHeading => ({ heading: what, ...(words ? { next: words } : {}) });
  if (!work.length && !paused && !run.runStop && !run.resumeKiln && snapshot.exit?.holds) return line("Nothing new starts");
  if (stages || !work.length && next && ["stage", "review", "next_stage", "requirements"].includes(next.kind) && snapshot.requirements) return line(!work.length && resumes ? `${nextName(next!)} starts when you resume` : "The phases start after your final review");
  if (run.runStop) {
    const held = nothingNewStarts(snapshot.runStops?.length ? snapshot.runStops.map(stop => stopOf(stop.title)) : [run.runStop]);
    return line(waits ? `${waits}, and ${held.charAt(0).toLowerCase()}${held.slice(1)}` : held);
  }
  if (run.resumeKiln) return line(waits ?? "Nothing starts until you resume");
  // With no phase in progress, those that start together are named together, also once the preflight before them is done.
  const start = next?.kind === "phase" && (!phases.length && together.length > 1 ? `${capital(phasesWord(together))} start` : `Phase ${next.key} starts`);
  if (!work.length && start) return line(`${start} ${resumes ? "when you resume" : "next"}`);
  if (!work.length) return line(next ? `${nextName(next)} ${resumes ? "starts when you resume" : "starts next"}` : undefined);
  const stopping = snapshot.pause.run?.phase === "pausing" || work.some(item => item.state === "pausing") && phases.length < 2;
  if (stopping) return line("Nothing new starts while the run pauses");
  if (snapshot.pause.run || paused || phases.length < 2 && all("paused")) return line("Nothing new starts while paused");
  // A pause that waits for a phase still to run holds nothing until that phase is done.
  if (nothingNew(snapshot)) return line("Nothing new starts");
  if (preflight && next?.kind === "phase") { const ids = together.length ? together : [next.key]; return line(`${capital(phasesWord(ids))} ${ids.length > 1 ? "wait" : "waits"} for the preflight`); }
  if (preflight) return line("Nothing new starts until the preflight is done");
  const addition = snapshot.parallelHeader?.addition;
  const running = phases.length ? phases : work.map(item => item.key);
  if (addition?.kind === "wait_for_stopped") return line(`${capital(phasesWord(addition.phases))} ${addition.phases.length > 1 ? "wait" : "waits"} for phase ${addition.stopped}`);
  const ahead = addition?.kind === "runs_alone" && !phases.includes(addition.phase) ? startsBefore(snapshot, addition.phase, phases) : undefined;
  if (ahead) return line(`Phase ${ahead.id} starts ${ahead.after ? `once ${areDone(ahead.after)}` : placeFrees(snapshot, phases)}`);
  if (addition?.kind === "runs_alone") return line(phases.includes(addition.phase) ? `Phase ${addition.phase} runs alone` : `Phase ${addition.phase} starts once ${areDone(running)}, and runs alone`);
  if (addition?.kind === "starts_when_one_finishes") return line(`Phase ${addition.phase} starts ${placeFrees(snapshot, phases)}`);
  if (addition?.kind === "nothing_else") return line("Nothing else can start yet");
  const stopped = work.find(item => item.state === "needs_you");
  if (start) return line(stopped && phases.length === 1 ? `Phase ${next.key} waits for ${workName(snapshot, stopped)}` : `${start} ${once(running)}`);
  if (next) return line(`${nextName(next)} starts ${once(running)}`);
  return line("Nothing else can start yet");
}

const KIND_NAMES: Partial<Record<WorkKind, string>> = { audit: "audit", pull_request: "pull request", preflight: "preflight", merge: "merge" };
const nameIn = (item: WorkItem) => isStage(item.kind) ? "stage" : KIND_NAMES[item.kind] ?? "phase";
/** A phase on Codex under a pause; in the PRD's own folder it has nothing to merge back into. */
const CODEX = (id: string, mergesBack = true) => `Phase ${id} is on Codex, which can’t be paused part way, so it finishes ${mergesBack ? "and merges back " : ""}first.`;
/** A session Kiln took over without the means to stop it (Kiln Pause Now, "Wording"). */
const ENDS_FIRST = (name: string) => `Kiln lost its connection to the session of ${name} and can’t stop it, so the pause takes hold once it ends by itself.`;

/** What Pause now does to the one thing running, or what happens instead when Kiln can't stop it part way. */
function pauseOne(snapshot: Snapshot, one: WorkItem, name: string, facts: WorkFacts | undefined, live: Snapshot["liveControl"], mergesBack: boolean): string {
  const kind = nameIn(one);
  const none = noSession(snapshot, one, facts);
  if (none) return NO_SESSION[none](kind);
  if (facts?.agentId === "codex") return one.kind === "phase" ? CODEX(one.key, mergesBack) : `Codex can’t be paused part way, so it finishes the ${kind} first.`;
  if (live?.pauses === "at_end") return ENDS_FIRST(name);
  if (!live || live.pauses === "never") return `Kiln can’t stop ${facts?.agentId ? AGENT_LABELS[facts.agentId] : "this session"} part way here, so it finishes the ${kind} first.`;
  return `Stops after the command it is running, usually within seconds. The ${kind} stays open.`;
}

/** What Pause now does to each of several phases: what stops, if any can, and each running one that doesn't stop at once, with why. */
function pauseEach(snapshot: Snapshot, work: readonly WorkItem[], facts: Readonly<Record<string, WorkFacts>>): string {
  const running = work.filter(item => item.kind === "phase" && (item.state === "running" || item.state === "unconfirmed"));
  if (!running.length) return "No phase is running, so there is nothing to stop.";
  const instead = running.map(item => {
    const id = item.key;
    const none = noSession(snapshot, item, facts[id]);
    if (none === "billing") return `Phase ${id} waits for your billing decision, so there is nothing to stop.`;
    if (none === "account") return `Phase ${id} waits until ${ACCOUNT_READ}, so there is nothing to stop.`;
    if (none === "unconfirmed") return `Kiln is checking whether the session of phase ${id} is still running, so it can’t be stopped yet.`;
    if (none === "preparing") return `Phase ${id} hasn’t started its session, so there is nothing to stop, and it starts once you resume.`;
    if (none === "opening") return `The session of phase ${id} is still opening. Pause now works in a few seconds, once it has.`;
    const why = snapshot.pause.runOffer?.finishing?.find(one => one.phase === id)?.reason;
    if (why !== undefined && (none === "checking" || facts[id]?.agentId !== "codex")) return `Phase ${id} can’t be paused part way. ${why}`;
    if (none === "checking") return `Phase ${id} can’t be paused part way. Its session has ended, and Kiln finishes checking it and merging it back first.`;
    if (facts[id]?.agentId === "codex") return CODEX(id);
    return besideOthers(snapshot, id)?.liveControl?.pauses === "at_end" ? ENDS_FIRST(`phase ${id}`) : undefined;
  });
  const stops = instead.some(line => line === undefined);
  return [...(stops ? ["Every phase stops after the command it is running, usually within seconds. The phases stay open."] : []), ...instead.filter(line => line !== undefined)].join(" ");
}

/**
 * The phases in progress by what a pause after them does with each: `finish` first, or give their
 * place back because nothing has been started for them, `decided` once the billing decision that
 * holds their launch is made and `later` at once.
 */
export function underPauseAfter(snapshot: Snapshot, phases: readonly WorkItem[], facts: Readonly<Record<string, WorkFacts>>): Record<"finish" | "decided" | "later", string[]> {
  const sorted = { finish: [] as string[], decided: [] as string[], later: [] as string[] };
  for (const item of phases) sorted[item.state !== "running" || !facts[item.key]?.givesPlaceBack ? "finish" : heldByBilling(snapshot, item) ? "decided" : "later"].push(item.key);
  return sorted;
}

/** What the pause after what is in progress waits for, among several phases or one in a folder of its own, and what only starts once the run goes on. */
function pauseAfterPhases(snapshot: Snapshot, phases: readonly WorkItem[], facts: Readonly<Record<string, WorkFacts>>): string {
  const { finish, decided, later } = underPauseAfter(snapshot, phases, facts);
  const held = phases.filter(item => finish.includes(item.key) && item.state === "running" && heldByBilling(snapshot, item)).map(item => item.key);
  const first = accountUnread(snapshot) ? `until ${ACCOUNT_READ}` : "for your billing decision first";
  if (phases.length === 1 && finish.length) return "Lets the phase finish and merge back, then waits.";
  return [
    `${phases.length > 1 ? "The whole run. " : ""}${finish.length ? `Lets ${phasesWord(finish)} finish and merge back, starts nothing new, then waits.` : "Starts nothing new, then waits."}`,
    ...(held.length ? [`${capital(phasesWord(held))} ${held.length > 1 ? "wait" : "waits"} ${first}.`] : []),
    ...(decided.length ? [`${capital(phasesWord(decided))} ${decided.length > 1 ? `wait ${first}, and start` : `waits ${first}, and starts`} once you resume.`] : []),
    ...(later.length ? [`${capital(phasesWord(later))} ${later.length > 1 ? "haven’t started their sessions, so they start" : "hasn’t started its session, so it starts"} once you resume.`] : []),
  ].join(" ");
}

/** What a pause set now or before does with a phase whose session only prepares what it needs. */
const PREPARES = (id: string) => `Phase ${id} finishes preparing what it needs from finished phases, and starts its own work once you resume.`;
/** Feedback already sent, which only a session after this stage works in. */
const feedbackLeft = ({ requirements }: Snapshot): boolean => !!requirements?.feedback?.some(one => one.state === "waiting");

/** What a pause that was chosen still waits for: the phase it names, or what is in progress, and never one that gives its place back. */
function pausesWhen(snapshot: Snapshot, run: RunState, name: string, facts: Readonly<Record<string, WorkFacts>>): string {
  if (snapshot.pause.waitsFor !== undefined) return `Kiln pauses when phase ${snapshot.pause.waitsFor} is done.`;
  const [only] = run.work;
  if (run.work.length === 1 && feedbackAhead(only!)) return "Kiln pauses before it works your feedback in.";
  if (run.work.length === 1 && facts[only!.key]?.preparesFirst) return `Kiln pauses when phase ${only!.key} has prepared what it needs. It starts its own work once you resume.`;
  const { finish, decided, later } = underPauseAfter(snapshot, run.work.filter(item => item.kind === "phase"), facts);
  if (later.length && !finish.length && !decided.length) return `Kiln pauses before ${phasesWord(later)} ${later.length > 1 ? "start their sessions" : "starts its session"}.`;
  const until = [...(finish.length ? [`${phasesWord(finish)} ${finish.length > 1 ? "are" : "is"} done`] : []), ...(decided.length ? [accountUnread(snapshot) ? `${ACCOUNT_READ} for ${phasesWord(decided)}` : `you have made the billing decision for ${phasesWord(decided)}`] : [])];
  return `Kiln pauses when ${until.length ? until.join(" and ") : `${goesOn(snapshot) ?? name} is done${only && isStage(only.kind) && feedbackLeft(snapshot) ? ", before it works your feedback in" : ""}`}.`;
}

/** The interrupted work Kiln goes on with once what runs before it is over, which a pause that is set waits for. */
function goesOn(snapshot: Snapshot): string | undefined {
  const key = snapshot.pause.resumes;
  return key === undefined ? undefined : workName(snapshot, { key, kind: kindOf(snapshot, key), state: "interrupted" });
}

/** A pause that is set while nothing is in progress: Kiln is between two pieces of work, or a stop of the whole run holds it, and the pause can still be taken back (AC-PAUSE-02). */
function pendingAlone(snapshot: Snapshot, run: RunState): PauseWords | undefined {
  if (!snapshot.pause.pending) return undefined;
  const nothing = "Nothing is running, so there is nothing to stop.";
  const next = goesOn(snapshot);
  return {
    scope: "run", now: { available: false, label: "Pause now", line: nothing }, after: { available: false, label: "Pause", line: "A pause is already set." },
    pending: snapshot.pause.waitsFor !== undefined ? `Kiln pauses when phase ${snapshot.pause.waitsFor} is done.` : next ? `Kiln pauses when ${next} is done.` : run.runStop ? "Kiln pauses once what stopped the run is settled." : "Kiln pauses before anything new starts.",
  };
}

/** What each choice of Pause does, and where a pause that was chosen stands (AC-PAUSE-01 to AC-PAUSE-03). */
export function pauseWords(snapshot: Snapshot, run: RunState, facts: Readonly<Record<string, WorkFacts>>): PauseWords | undefined {
  const { pause } = snapshot;
  const phases = run.work.filter(item => item.kind === "phase").map(item => item.key);
  // A phase in a folder of its own is the run's to pause, and merges back when it is done, also when it is the only one.
  const several = phases.length > 1 || !!pause.runOffer || !!pause.run;
  const one = run.work.find(item => item.state !== "needs_you" && item.kind !== "preflight" && item.kind !== "pull_request") ?? run.work[0];
  if (delivered(snapshot)) return undefined;
  if (!one) return pendingAlone(snapshot, run);
  const live = besideOthers(snapshot, one.key)?.liveControl ?? snapshot.liveControl;
  const kind = nameIn(one);
  const name = one.kind === "phase" ? `phase ${one.key}` : `${one.kind === "preflight" || one.kind === "pull_request" ? "the" : "this"} ${kind}`;
  const nowReason = several ? pause.runOffer?.reason : live?.reason;
  const now: PauseChoice = {
    available: several ? !!pause.runOffer?.available : !!live?.available, label: "Pause now",
    line: phases.length > 1 ? pauseEach(snapshot, run.work, facts) : pauseOne(snapshot, one, name, facts[one.key], live, several),
    ...(nowReason ? { reason: nowReason } : {}),
  };
  const after: PauseChoice = {
    available: pause.after?.available ?? true, label: phases.length > 1 ? "Pause after these phases" : `Pause after this ${kind}`,
    line: feedbackAhead(one) ? "Pauses before your feedback is worked in. That starts once you resume." : phases.length === 1 && facts[one.key]?.preparesFirst ? PREPARES(one.key) : phases.length > 1 || one.kind === "phase" && (several || facts[one.key]?.givesPlaceBack) ? pauseAfterPhases(snapshot, run.work.filter(item => item.kind === "phase"), facts) : kind === "stage" ? "Lets the stage finish. Kiln checks and pushes its work, then waits before the next session." + (feedbackLeft(snapshot) ? " The feedback you sent is worked in once you resume." : "")
      : `Lets the ${kind} finish. Kiln commits, pushes and checks it, then waits.`,
    ...(pause.after?.reason ? { reason: pause.after.reason } : {}),
  };
  const paused = run.work.filter(item => item.state === "paused").map(item => item.key);
  const kept = paused.length === 1 ? "the conversation is kept" : paused.length === 2 ? "both conversations are kept" : "all three conversations are kept";
  const stopping = pause.run?.phase === "pausing" ? ["Kiln is pausing.", ...pause.run.rows.map(row => {
    if (row.kind === "paused") return `Phase ${row.activityKey} has stopped.`;
    return row.kind === "finishing" && facts[row.activityKey]?.agentId === "codex" ? CODEX(row.activityKey) : row.text;
  })].join(" ") : undefined;
  const moving = run.work.some(item => item.state === "running" && !heldByBilling(snapshot, item) || item.state === "pausing");
  const others = run.work.length > paused.length;
  const which = capital(phasesWord(paused)); const are = paused.length > 1 ? "are" : "is";
  return {
    scope: several ? "run" : "work", now, after,
    ...(pause.pending ? { pending: pausesWhen(snapshot, run, name, facts) } : {}),
    ...(stopping ? { stopping } : {}),
    ...(paused.length ? { held: moving ? `Paused by you. ${which} ${are} still paused, and ${kept}.` : others ? `${which} ${are} paused by you. Nothing is running, and ${kept}.` : `Paused by you. Nothing is running, and ${kept}.` } : {}),
  };
}
