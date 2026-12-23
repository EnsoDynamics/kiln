// The cards of the work in progress, the heading over them and the words of a pause (Kiln Follow
// Your Run UI, technical design "Work in Progress" and "Pausing and Going On"), worked out from the
// published snapshot and the few facts only the engine has. Pure: no clock, no files.

import { auditName } from "../audit/audit-names.js";
import type { AgentActivityFacts } from "../session/agent-activity.js";
import type { Timing } from "../session/timing.js";
import type { AgentId } from "../state/records.js";
import type { TierView } from "./activity-models.js";
import { listed, phasesWord } from "./parallel-view.js";
import type { PlanRowView } from "./run-view.js";
import { auditWords, countedStages, planNumber, refreshWords, stageRow, workName, type RunState, type WorkItem, type WorkKind, type WorkState } from "./run-state.js";
import type { PhaseInProgressView, PhaseView, Snapshot } from "./snapshot.js";

/** The longest last message a card holds; pressing a longer one opens the session page at it. */
export const CARD_MESSAGE_LIMIT = 8_000;

/** What the engine knows of one piece of work in progress, by its key. */
export interface WorkFacts {
  agentId?: AgentId;
  /** `preparing` before its session starts, `checking` after it ended, `running` between them. */
  stage: "preparing" | "running" | "checking";
  activity?: AgentActivityFacts;
}

export interface WorkCardView {
  /** The activity: its session page's address and the card's anchor. */
  key: string;
  /** What an action on it is sent with: a split phase keeps the key it was launched as. */
  entryKey: string;
  kind: WorkKind;
  state: WorkState | "next";
  circle: string;
  /** What it is and where it stands in the plan, "phase 4 of 8 · Standard"; the page puts the state before it. */
  eyebrow: string;
  title: string;
  strip: { agent?: string; model?: string; effort?: string; tier?: TierView; startedAt?: string; timing?: Timing };
  /** The agent's last message; `cut` when the rest is only on the session page. */
  said?: { by: string; text: string; at: string; line: number; cut?: true };
  /** What it is doing now, while it runs or a pause finishes its step. */
  doing?: { kind: "preparing" | "checking" | "thinking" } | { kind: "action"; verb: string; target: string; since: string };
  lastActions: AgentActivityFacts["lastActions"];
  steps?: NonNullable<PhaseInProgressView["steps"]>;
  /** A stage's skill, in place of steps. */
  skill?: string;
  /** Whether its session can be sent a message now, or the sentence for why it can't be. A stage's field sends feedback. */
  message: { available: boolean; reason?: string; feedback?: true };
  /** Whether it has a session to open. */
  session?: true;
  /** Beside other phases: pausing this one alone, and which phases carry on and which wait for it (AC-SESSION-02). */
  pauseAlone?: PauseChoice;
  /** What the card of the next work says about when it starts. */
  next?: "paused" | "exiting" | "starting";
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

const AGENT_SAYS: Record<AgentId, string> = { claude_code: "Claude", codex: "Codex", cursor: "Cursor", antigravity: "Antigravity" };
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

function titleOf(snapshot: Snapshot, item: WorkItem, row: PlanRowView | undefined): string {
  if (item.kind === "feedback") return "Working your feedback in";
  if (item.kind === "refresh") return capital(refreshWords(snapshot, item));
  return row?.title ?? stageRow(snapshot, item.key)?.title ?? rowOf(snapshot, item.key)?.title ?? capital(workName(snapshot, item));
}

/** Why this work can't be sent a message, by the kind of work and the agent. */
function messageOf(item: WorkItem, facts: WorkFacts | undefined, live: Snapshot["liveControl"]): WorkCardView["message"] {
  if (isStage(item.kind)) return { available: true, feedback: true };
  const never = item.kind === "preflight" ? "The preflight" : item.kind === "pull_request" ? "The pull request’s session" : item.kind === "merge" ? "The merge" : item.kind === "plan_push" ? "The push of the plan" : undefined;
  if (never) return { available: false, reason: `${never} can’t be messaged or paused.` };
  if (facts?.agentId === "codex") return { available: false, reason: "Codex can’t be messaged while it runs." };
  if (facts?.stage === "preparing") return { available: false, reason: "It can be messaged once its session has started." };
  if (facts?.stage === "checking") return { available: false, reason: "Its session has ended, so it can’t be messaged." };
  if (item.state === "pausing") return { available: false, reason: "It can’t be messaged while it pauses." };
  if (!live) return { available: false, reason: "This session can’t be messaged." };
  return live.input?.available ? { available: true } : { available: false, reason: live.input?.reason ?? live.reason ?? "This session can’t be messaged." };
}

function cardOf(snapshot: Snapshot, item: WorkItem, facts: WorkFacts | undefined, planRow: PlanRowView | undefined): WorkCardView {
  const entry: PhaseInProgressView | undefined = snapshot.inProgress?.find(one => one.phaseId === item.key);
  const current = entry ? entry.current : snapshot.current?.phaseId === item.key ? snapshot.current : undefined;
  const stop = entry ? entry.needsYou : snapshot.needsYou?.phaseId === item.key ? snapshot.needsYou : undefined;
  const waiting = entry ? entry.waiting : snapshot.waiting?.phaseId === item.key ? snapshot.waiting : undefined;
  const live = entry ? entry.liveControl : snapshot.inProgress ? undefined : snapshot.liveControl;
  const row = rowOf(snapshot, item.key);
  const stage = stageRow(snapshot, item.key);
  const choice = current?.choice ?? (row?.model ?? stage?.model)?.choice;
  const agent = facts?.agentId ? AGENT_LABELS[facts.agentId] : (stop ?? waiting ?? current)?.agent ?? choice?.agent;
  const model = current?.choice?.modelName ?? (current?.model || stop?.model || waiting?.model || choice?.modelName);
  const effort = current ? current.choice?.effort ?? current.effort : stop?.effort ?? waiting?.effort ?? choice?.effort;
  const tier = current?.tier ?? row?.tier;
  const startedAt = current?.startedAt ?? stop?.sessionStartedAt ?? waiting?.sessionStartedAt ?? stage?.startedAt ?? row?.sessionStartedAt;
  const timing = row?.timing ?? stage?.timing;
  const steps = current?.steps ?? stop?.steps ?? waiting?.steps ?? entry?.steps;
  const message = facts?.activity?.lastMessage;
  const cut = message !== undefined && message.text.length > CARD_MESSAGE_LIMIT;
  // A session a pause has already stopped is doing nothing; the pause's own line says what is left.
  const moving = item.state === "running" || item.state === "pausing" && !live?.pauseNow?.stopped;
  const stageOf = facts?.stage ?? "preparing";
  const running = facts?.activity?.running;
  return {
    key: item.key, entryKey: entry?.key ?? item.key, kind: item.kind, state: item.state,
    circle: planRow?.circle ?? (item.kind === "preflight" ? "PF" : item.kind === "feedback" || item.kind === "refresh" ? "R" : item.key),
    eyebrow: `${placeOf(snapshot, item)}${item.kind === "phase" ? tierWord(tier) : ""}`,
    title: titleOf(snapshot, item, planRow),
    strip: { ...(agent ? { agent } : {}), ...(model ? { model } : {}), ...(effort ? { effort } : {}), ...(tier && item.kind === "phase" ? { tier } : {}), ...(startedAt ? { startedAt } : {}), ...(timing ? { timing } : {}) },
    ...(message ? { said: { by: facts!.agentId ? AGENT_SAYS[facts!.agentId] : "The agent", text: cut ? message.text.slice(0, CARD_MESSAGE_LIMIT) : message.text, at: message.at, line: message.line, ...(cut ? { cut: true as const } : {}) } } : {}),
    ...(moving ? { doing: stageOf !== "running" ? { kind: stageOf } : running ? { kind: "action" as const, ...running } : { kind: "thinking" as const } } : {}),
    lastActions: facts?.activity?.lastActions ?? [],
    ...(steps?.length && item.kind === "phase" ? { steps } : {}),
    ...(stage?.skill ? { skill: stage.skill } : {}),
    message: messageOf(item, facts, live),
    ...(startedAt || message ? { session: true as const } : {}),
  };
}

const ROW_KINDS: Partial<Record<PlanRowView["kind"], WorkKind>> = { stage: "stage", review: "review", next_stage: "stage", preflight: "preflight", phase: "phase", delivery_audit: "audit", test_audit: "audit", plan_push: "plan_push", merge: "pull_request" };

/** Pausing one phase while others are in progress: what it does to each of them. */
function pauseAlone(snapshot: Snapshot, run: RunState, item: WorkItem, facts: WorkFacts | undefined): PauseChoice {
  if (facts?.agentId === "codex") return { available: false, label: "Pause now", line: "Codex can’t be paused part way through a phase." };
  const live = snapshot.inProgress?.find(one => one.phaseId === item.key)?.liveControl;
  const others = run.work.filter(one => one.key !== item.key && one.kind === "phase" && one.state === "running").map(one => one.key);
  const waiting = snapshot.phases.filter(row => row.waits?.reason === "after" && row.waits.phases.includes(item.key)).map(row => row.id);
  return {
    available: !!live?.available, label: "Pause now", ...(live?.reason ? { reason: live.reason } : {}),
    line: [`Only phase ${item.key}.`, ...(others.length ? [`${capital(phasesWord(others))} ${others.length > 1 ? "carry" : "carries"} on.`] : []), ...(waiting.length ? [`${capital(phasesWord(waiting))} ${waiting.length > 1 ? "wait" : "waits"} for it.`] : [])].join(" "),
  };
}

/** The card of the work that comes next, while nothing is in progress and nothing waits for the person. */
function nextCard(snapshot: Snapshot, row: PlanRowView, stepsAhead?: (phase: string) => WorkCardView["steps"]): WorkCardView | undefined {
  const kind = ROW_KINDS[row.kind];
  if (!kind) return undefined;
  const phase = rowOf(snapshot, row.key);
  const choice = row.model?.choice ?? phase?.model?.choice;
  const steps = kind === "phase" ? stepsAhead?.(row.key) : undefined;
  const why = snapshot.feature.state === "paused" || snapshot.pause.active ? "paused" : snapshot.exit?.waiting ? "exiting" : "starting";
  return {
    key: row.key, entryKey: row.key, kind, state: "next", circle: row.circle, title: row.title,
    eyebrow: `${kind === "stage" || kind === "phase" || kind === "audit" ? placeOf(snapshot, { key: row.key, kind }) : row.title.charAt(0).toLowerCase() + row.title.slice(1)}${kind === "phase" ? tierWord(phase?.tier) : ""}`,
    strip: { ...(choice ? { agent: choice.agent, model: choice.modelName } : {}), ...(choice?.effort ? { effort: choice.effort } : {}), ...(phase?.tier ? { tier: phase.tier } : {}) },
    ...(steps ? { steps } : {}),
    lastActions: [], message: isStage(kind) ? { available: true, feedback: true } : { available: false }, next: why,
  };
}

/**
 * One card for each piece of work in progress, in the order it is listed, or the next work's when
 * there is none.
 *
 *   workCards(snapshot, runState(snapshot), facts, planRows, nextRow)
 *   // [{ key: "4", state: "running", eyebrow: "phase 4 of 8 · Standard", doing: { kind: "action", verb: "Run", target: "npm test", … }, … }]
 */
export function workCards(snapshot: Snapshot, run: RunState, facts: Readonly<Record<string, WorkFacts>>, rows: readonly PlanRowView[], next: PlanRowView | undefined, stepsAhead?: (phase: string) => WorkCardView["steps"]): WorkCardView[] {
  // A finished run's merge, its push of the plan and its checks have their own places.
  if (["complete", "not_started", "folder_missing"].includes(snapshot.feature.state)) return [];
  const several = run.work.filter(item => item.kind === "phase").length > 1;
  if (run.work.length) return run.work.map(item => ({
    ...cardOf(snapshot, item, facts[item.key], rows.find(row => row.key === item.key || row.session === item.key)),
    ...(several && item.kind === "phase" ? { pauseAlone: pauseAlone(snapshot, run, item, facts[item.key]) } : {}),
  }));
  if (run.runStop || run.resumeKiln || !next || snapshot.requirements?.beforePrd) return [];
  const card = nextCard(snapshot, next, stepsAhead);
  return card ? [card] : [];
}

/** What the next row is called where it starts a sentence: "Phase 5", "The delivery audit". */
const nextName = (row: PlanRowView): string => row.kind === "phase" ? `Phase ${row.key}` : row.kind === "merge" ? "The pull request" : row.kind === "preflight" ? "The preflight" : row.title !== "Fixing tests" && (row.kind === "delivery_audit" || row.kind === "test_audit") ? `The ${row.title.toLowerCase()}` : row.title;

/** The line over the cards: how much is in progress, and what starts next and when (AC-PARALLEL-02). */
export function workHeading(snapshot: Snapshot, run: RunState, next: PlanRowView | undefined): WorkHeading | undefined {
  if (["complete", "not_started", "folder_missing"].includes(snapshot.feature.state) || snapshot.requirements?.beforePrd) return undefined;
  const { work } = run;
  const phases = work.filter(item => item.kind === "phase").map(item => item.key);
  const all = (state: WorkState) => work.length > 0 && work.every(item => item.state === state);
  const paused = !!snapshot.pause.run || snapshot.feature.state === "paused" || snapshot.pause.active;
  const stages = work.some(item => isStage(item.kind));
  const after = all("paused") ? " paused" : run.resumeKiln ? " to resume" : " in progress";
  const what = !work.length ? "Nothing is running" : phases.length ? `${COUNT[phases.length] ?? phases.length} ${phases.length === 1 ? "phase" : "phases"}${after}` : stages ? `Requirements${after}` : `${capital(workName(snapshot, work[0]!))}${after}`;
  const line = (words: string | undefined): WorkHeading => ({ heading: what, ...(words ? { next: words } : {}) });
  if (stages || !work.length && next && ["stage", "review", "next_stage", "requirements"].includes(next.kind) && snapshot.requirements) return line(!work.length && paused ? `${nextName(next!)} starts when you resume` : "The phases start after your final review");
  if (run.runStop) return line(run.runStop === "plan" ? "Nothing new starts until the phase plan is fixed" : run.runStop === "billing" ? "Nothing new starts until billing is decided" : "Nothing new starts until it is fixed");
  if (run.resumeKiln) return line("Nothing starts until you resume");
  if (!work.length) return line(next ? `${nextName(next)} ${paused ? "starts when you resume" : "starts next"}` : undefined);
  const stopping = snapshot.pause.run?.phase === "pausing" || work.some(item => item.state === "pausing") && phases.length < 2;
  if (stopping) return line("Nothing new starts while the run pauses");
  if (snapshot.pause.run || paused || phases.length < 2 && all("paused")) return line("Nothing new starts while paused");
  if (snapshot.pause.pending || snapshot.exit?.waiting) return line("Nothing new starts");
  const addition = snapshot.parallelHeader?.addition;
  const running = phases.length ? phases : work.map(item => item.key);
  const once = (ids: readonly string[]) => ids.length === 1 ? "when it is done" : ids.length === 2 ? "when both are done" : "when all three are done";
  if (addition?.kind === "wait_for_stopped") return line(`${capital(phasesWord(addition.phases))} ${addition.phases.length > 1 ? "wait" : "waits"} for phase ${addition.stopped}`);
  if (addition?.kind === "runs_alone") return line(phases.includes(addition.phase) ? `Phase ${addition.phase} runs alone` : `Phase ${addition.phase} starts once ${areDone(running)}, and runs alone`);
  if (addition?.kind === "starts_when_one_finishes") return line(`Phase ${addition.phase} starts when ${phases.length === 1 ? "it" : "one"} finishes`);
  if (addition?.kind === "nothing_else") return line("Nothing else can start yet");
  const stopped = work.filter(item => item.state === "needs_you").map(item => item.key);
  if (next?.kind === "phase") return line(stopped.length && phases.length === 1 ? `Phase ${next.key} waits for phase ${stopped[0]}` : `Phase ${next.key} starts ${once(running)}`);
  if (next) return line(`${nextName(next)} starts ${once(running)}`);
  return line("Nothing else can start yet");
}

const nameIn = (snapshot: Snapshot, item: WorkItem) => isStage(item.kind) ? "stage" : item.kind === "audit" ? "audit" : "phase";
const CODEX = (id: string) => `Phase ${id} is on Codex, which can’t be paused part way, so it finishes and merges back first.`;

/** What each choice of Pause does, and where a pause that was chosen stands (AC-PAUSE-01 to AC-PAUSE-03). */
export function pauseWords(snapshot: Snapshot, run: RunState, facts: Readonly<Record<string, WorkFacts>>): PauseWords | undefined {
  const { pause } = snapshot;
  const phases = run.work.filter(item => item.kind === "phase").map(item => item.key);
  const several = phases.length > 1 || !!pause.runOffer || !!pause.run;
  const one = run.work.find(item => item.state !== "needs_you" && item.kind !== "preflight" && item.kind !== "pull_request") ?? run.work[0];
  if (!one || snapshot.feature.state === "complete") return undefined;
  const live = snapshot.liveControl;
  const codex = phases.filter(id => facts[id]?.agentId === "codex");
  const kind = nameIn(snapshot, one);
  const name = one.kind === "phase" ? `phase ${one.key}` : `this ${kind}`;
  const nowReason = several ? pause.runOffer?.reason : live?.reason;
  const now: PauseChoice = {
    available: several ? !!pause.runOffer?.available : !!live?.available, label: "Pause now",
    line: several && phases.length > 1 ? [`Every phase stops after the command it is running, usually within seconds. The phases stay open.`, ...codex.map(CODEX)].join(" ")
      : facts[one.key]?.agentId === "codex" ? one.kind === "phase" ? CODEX(one.key) : `Codex can’t be paused part way through ${kind === "audit" ? "an audit" : `a ${kind}`}.`
      : `Stops after the command it is running, usually within seconds. The ${kind} stays open.`,
    ...(nowReason ? { reason: nowReason } : {}),
  };
  const after: PauseChoice = {
    available: pause.after?.available ?? true, label: phases.length > 1 ? "Pause after these phases" : `Pause after this ${kind}`,
    line: phases.length > 1 ? `The whole run. Lets ${phasesWord(phases)} finish and merge back, starts nothing new, then waits.` : kind === "stage" ? "Lets the stage finish. Kiln checks and pushes its work, then waits before the next session." : `Lets the ${kind} finish. Kiln commits, pushes and checks it, then waits.`,
    ...(pause.after?.reason ? { reason: pause.after.reason } : {}),
  };
  const paused = run.work.filter(item => item.state === "paused").map(item => item.key);
  const kept = paused.length === 1 ? "the conversation is kept" : paused.length === 2 ? "both conversations are kept" : "all three conversations are kept";
  const stopping = pause.run?.phase === "pausing" ? ["Kiln is pausing.", ...pause.run.rows.map(row => {
    if (row.kind === "paused") return `Phase ${row.activityKey} has stopped.`;
    return row.kind === "finishing" && facts[row.activityKey]?.agentId === "codex" ? CODEX(row.activityKey) : row.text;
  })].join(" ") : undefined;
  const others = run.work.length > paused.length;
  return {
    scope: several ? "run" : "work", now, after,
    ...(pause.pending ? { pending: `Kiln pauses when ${phases.length > 1 ? `${phasesWord(phases)} are` : `${name} is`} done.` } : {}),
    ...(stopping ? { stopping } : {}),
    ...(paused.length ? { held: others ? `Paused by you. ${capital(listed([phasesWord(paused)]))} ${paused.length > 1 ? "are" : "is"} still paused, and ${kept}.` : `Paused by you. Nothing is running, and ${kept}.` } : {}),
  };
}
