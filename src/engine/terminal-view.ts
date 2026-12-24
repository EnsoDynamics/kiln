// The facts behind each piece of work's terminal command (Kiln Follow Your Run UI AC-STOP-02,
// AC-SESSION-03; technical design "Terminal Commands"): what the engine knows of the stop, the
// conversation, the folder and the agent. `terminal-answer.ts` decides what they come to.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { personItems } from "../audit/person-items.js";
import { CURSOR_SIGNED_OUT } from "../billing/cursor.js";
import { reviewedCodexHome } from "../billing/provider-terms.js";
import { holdOn } from "../live/holds.js";
import { parseCursorSpec } from "../models/cursor-choice.js";
import { newestOfFamily } from "../models/resolver.js";
import { questionBlock, messageBeside } from "../session/session-question.js";
import { auditRecoveryPrompt, codexSessionPrompt, freshSessionPrompt, pullRequestSessionPrompt } from "../session/prompts.js";
import { terminalGoOnPrompt, terminalPreflightPrompt, terminalReviewPrompt, terminalSettlePrompt, terminalStepPrompt } from "../session/terminal-prompts.js";
import { activityKeyKind, isPlanPushKey, MERGE_KEY, RUN_KEY } from "../state/activity-keys.js";
import { AGENT_NAMES, PR_PHASE_KEY, type AgentId, type CheckResult, type PhaseStop, type SessionRecord } from "../state/records.js";
import { installRemedy } from "./activity-models.js";
import { CHECK_NAMES } from "./checks.js";
import { bookkeepingStop } from "./development-delivery.js";
import type { Engine } from "./engine.js";
import { reopenSentence } from "./reopen-check.js";
import { mergesByItself, piecesInProgress, pullRequestsWait, reviewWaits, type WorkItem } from "./run-state.js";
import type { Snapshot } from "./snapshot.js";
import { heldByOf, type HeldBy } from "./work-cards.js";
import { failedBesidePlan, lastRecordedRun, launchFailure } from "./stopped-phase.js";
import { agentStanding, terminalAnswer, type AgentStanding, type TerminalAnswer, type TerminalButton, type TerminalFacts, type TerminalPurpose } from "./terminal-answer.js";
import { newSessionCommand, reopenCommand } from "./terminal-commands.js";
import { HOLD_CHECK, METHOD_CHECK, PLAN_CHECK, READINESS_CHECK, START_CHECK } from "./waivers.js";
import { expandHome } from "./worktree-setup.js";

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** What Kiln's own prompt for a fresh session of this activity says; `ran` once a session of it has. */
export function workInstructions(engine: Engine, key: string, folder: string, ran: boolean): string {
  const stage = engine.requirementsStageOf(key);
  if (stage) return engine.requirementsStagePrompt(stage);
  if (key === MERGE_KEY) return engine.mergePrompt(folder);
  if (isPlanPushKey(key)) return engine.planPushPrompt(key);
  const preflight = engine.preflightActivity(key);
  if (preflight) return engine.preflightPrompt(preflight, folder);
  const audit = engine.auditRecoveryTask(key, folder);
  if (audit) return auditRecoveryPrompt(audit, engine.deliveryAuthority());
  if (key === PR_PHASE_KEY) return pullRequestSessionPrompt({
    deliveryAuthority: engine.deliveryAuthority(),
    featureName: engine.paths.featureName,
    prdFile: engine.pathFrom(folder, engine.prdFile()),
    branch: engine.record.settings.featureBranch,
    repositories: engine.pullRequestRepositories().map(entry => ({ name: entry.name, github: entry.github, worktreePath: expandHome(entry.worktreePath), baseBranch: entry.baseBranch, isPrd: entry.kind === "prd" })),
    deliveryBlock: engine.deliveryBlockNow(),
  });
  return freshSessionPrompt(engine.phasePromptValues(engine.fileOf(engine.judgedId(key)) ?? "", folder, key), ran);
}

// ---- The agent ---------------------------------------------------------------------------

/** What opening the agent itself would meet, whatever it is opened for. */
function agentNow(engine: Engine, agentId: AgentId): AgentStanding {
  const reader = engine.readers[agentId];
  return agentStanding({ installed: engine.installed(agentId), remedy: installRemedy(agentId), problems: reader.state.blockers,
    signedOut: reader.accountAttempt?.outcome === "signed_out" || agentId === "cursor" && (reader.accountAttempt?.account.error ?? reader.state.account?.error) === CURSOR_SIGNED_OUT });
}

/** The agents a stop's command could run that nobody is signed in to, which its Check again reads again. */
export function signedOutAgents(engine: Engine, key: string): AgentId[] {
  const session = engine.latestSession(key);
  const agents = [engine.agentOf(key === RUN_KEY ? engine.heldBackKey() ?? key : key), ...(session ? [session.agentId ?? "claude_code" as const] : [])];
  return [...new Set(agents)].filter(agentId => agentNow(engine, agentId) === "signed_out");
}

/** The billing rules' refusal, unless it says only that nobody is signed in or that a reading failed. */
function refusedFor(reason: string, continues: boolean): AgentStanding {
  const standing = agentStanding({ installed: true, remedy: "", problems: [reason] });
  return standing === "ready" && !continues ? { refused: reason } : standing;
}

/** Whether today's billing rules let this conversation go on, by Kiln or in a person's own terminal (Kiln Usage Limit Recovery AC-SPEND-04). */
export function resumeBillingPermits(engine: Engine, session: SessionRecord): boolean {
  const target = engine.resumeBillingTarget(session);
  const billing = engine.billing.forTarget(target);
  const env = session.conversation?.codexHome ? { ...engine.environment, CODEX_HOME: session.conversation.codexHome } : engine.environment;
  return billing.canLaunch && (session.agentId !== "codex" || reviewedCodexHome(engine.record.billing, billing.next, env, target.subscriptionContinuation));
}

/**
 * Why Cursor CLI can't be opened on the model its command names: the account's whole model list was
 * read and lacks it. A list still being read, or one that couldn't be, withholds nothing.
 */
function cursorModelGone(engine: Engine, launchSpec: string): string | undefined {
  const choice = parseCursorSpec(launchSpec);
  const { models, pending } = engine.readers.cursor.state;
  return choice && models && !pending ? newestOfFamily(choice, models).problem : undefined;
}

/** A saved conversation's agent. A reading of its account that merely failed never withholds its own command. */
function reopeningStanding(engine: Engine, session: SessionRecord): AgentStanding {
  const now = agentNow(engine, session.agentId ?? "claude_code");
  const gone = now === "ready" && session.cursor ? cursorModelGone(engine, session.cursor.launchSpec) : undefined;
  const standing = gone ? { refused: gone } : now;
  if (standing !== "ready" || resumeBillingPermits(engine, session)) return standing;
  const target = engine.resumeBillingTarget(session);
  const { next } = engine.billing.forTarget(target);
  if (!next) return target.subscriptionContinuation ? "ready" : { refused: engine.billingRemedy(next, "before opening a terminal session") };
  return refusedFor(next.readinessError ?? engine.billingRemedy(next, "before opening a terminal session"), !!target.subscriptionContinuation);
}

/** Why a new session's billing doesn't allow a terminal; undefined when it does. */
export function freshBillingRefusal(engine: Engine, agentId: AgentId, model: string): string | undefined {
  const { canLaunch, next } = engine.billing.forTarget(engine.billingTarget(agentId, model));
  if (canLaunch && (agentId !== "codex" || reviewedCodexHome(engine.record.billing, next, engine.environment))) return undefined;
  return next?.readinessError ?? engine.billingRemedy(next, "before opening a terminal session");
}

function freshStanding(engine: Engine, agentId: AgentId, model: string, modelProblem: string | undefined): AgentStanding {
  const standing = agentNow(engine, agentId);
  if (standing !== "ready") return standing;
  // Cursor CLI's command names the model, so there one Kiln can't use is no command at all; the other agents open on the person's own.
  if (agentId === "cursor" && modelProblem) return { refused: modelProblem };
  const refusal = freshBillingRefusal(engine, agentId, model);
  return refusal === undefined ? "ready" : refusedFor(refusal, false);
}

// ---- The conversation --------------------------------------------------------------------

type Conversation = NonNullable<TerminalFacts["conversation"]>;
/** The activity's conversation, when a terminal can reopen it; else why not, or nothing at all when none began. */
function conversationOf(engine: Engine, key: string): { open: Conversation } | { gone: string; unsafe?: true } | { moved: AgentId } | undefined {
  const session = engine.latestSession(key) && (engine.recoverySession(key) ?? engine.latestSession(key));
  if (!session?.runs.some(run => run.pid !== undefined)) return undefined;
  // An activity that hasn't started goes on with its conversation only on the choice it ran on (Kiln Phase Model Tiers AC-PICK-07).
  if (!engine.reopenMatchesChoice(key, session)) return { moved: engine.agentOf(key) };
  const check = engine.reopenCheck(key);
  if (check.state === "safety") return { gone: check.problems?.join(" ") ?? "Kiln can’t tell whether its last process has ended.", unsafe: true };
  if (check.state !== "available") return { gone: reopenSentence(check) };
  const folder = engine.workingDirectoryOf(session);
  if (!existsSync(folder)) return { gone: "The folder it worked in is gone." };
  return { open: { agentId: session.agentId ?? "claude_code", standing: reopeningStanding(engine, session), command: reopenCommand(folder, session) } };
}

// ---- A new session -----------------------------------------------------------------------

/** What is wrong, when the check that failed says the work can't go on until that alone is settled. */
interface Settlement {
  title: string;
  /** The command's own first words: Kiln's, on one line, with no quotation marks. */
  opening: string;
  concerns: string[];
  waiting: string;
  purpose: TerminalPurpose;
  /** A new session whatever conversation there is: the problem isn't that session's to settle. */
  always?: true;
  line: string;
  /** The failed checks it is about, where the work lacks something else as well. */
  checks?: CheckResult[];
}

const FOUND = "Starts a new session that already knows the problem. Kiln found this itself, so there’s no session to resume.";
/** The same where the work has a session of its own, which its card may resume. */
const FOUND_AFTER_SESSION = "Starts a new session that already knows the problem. Kiln found this itself, so the work’s own session doesn’t know of it.";

/** Kiln's own errors, as it resumed a preparation or handed its checkpoint to the implementation. */
const PREPARATION_CHECKS = ["Preparation recovery", "Prepared checkpoint"];
/** What keeps a session from being launched, which the work's own conversation, if a session of it ran, was never told. */
const LAUNCH_CHECKS = ["Agent selection and readiness", "Codex launch settings", METHOD_CHECK, START_CHECK];

function settlementOf(engine: Engine, key: string, checks: readonly CheckResult[], noFolder: boolean, wholeRun = false): Settlement | undefined {
  const failing = (name: string) => checks.some(check => check.name === name && !check.passed);
  const { settings } = engine.record;
  const waiting = key === RUN_KEY ? "any phase" : engine.nameInSentence(key);
  const documents = `The PRD's documents: ${join(engine.worktreePath, engine.paths.prdDirectoryFromRoot)}`;
  const branch = `The branch: ${settings.featureBranch}, in ${engine.worktreePath}`;
  const found = engine.latestSession(key)?.runs.length ? FOUND_AFTER_SESSION : FOUND;
  if (failing(HOLD_CHECK)) return { title: "Settle what holds the run", opening: "Items for you hold this run.", concerns: [documents, branch], waiting: "the final pull request", purpose: "settle", always: true,
    line: "Starts a new session that already knows the items. They hold the run, not one session’s work, so there’s none to resume." };
  // One saved on work that is already done holds up the step after it.
  const heldUp = key === RUN_KEY ? waiting : engine.heldUpBy(key);
  if (failing(READINESS_CHECK)) return { title: `Get ${heldUp} ready`, opening: `Kiln could not get ${heldUp} ready.`, concerns: [documents, branch], waiting: heldUp, purpose: "fix", always: true, line: found };
  const { folder, branch: own } = engine.placeOf(key);
  const { stop } = engine.record.phases[key] ?? {};
  const launch = checks.filter(check => !check.passed && LAUNCH_CHECKS.includes(check.name));
  // Work no session ever ran for is started by the person instead, with the same facts.
  if (launch.length && engine.latestSession(key)?.runs.some(run => run.pid !== undefined)) return { title: `Get ${waiting} started`, opening: `Kiln could not start a session for ${waiting}.`, concerns: [`The folder it works in: ${folder}`, branch], waiting, purpose: "fix", always: true, line: found, checks: launch };
  if (failing("Main checkout")) return { title: "Get the main checkout ready", opening: `Kiln could not use the main checkout for ${waiting}.`, concerns: [`The main checkout: ${expandHome(engine.record.repository.mainCheckoutPath)}`, documents], waiting, purpose: "fix", always: true, line: found };
  const unready = key === MERGE_KEY ? engine.record.repositories.filter(one => failing(`${one.name} worktree`)) : [];
  if (unready.length) return { title: `Get the folder of ${waiting} ready`, opening: `Kiln could not go on with ${waiting} in the folder it uses.`, concerns: [...unready.map(one => `${engine.labelOf(one.name)}'s worktree: ${expandHome(one.worktreePath)}`), `Its branch: ${settings.featureBranch}`], waiting, purpose: "fix", always: true, line: found,
    checks: checks.filter(check => !check.passed && unready.some(one => check.name === `${one.name} worktree`)) };
  // Kiln's own errors while it prepared the work or handed its verified preparation on.
  const preparing = checks.filter(check => !check.passed && PREPARATION_CHECKS.includes(check.name));
  if (preparing.length) return { title: `Get ${waiting} going again`, opening: `Kiln could not go on with what comes before ${waiting}.`, concerns: [documents, branch], waiting, purpose: "fix", always: true, line: found, checks: preparing };
  // A finished phase or audit that a later check stops again: its session ended before there was anything to find.
  if ((stop?.kind === "done_check" || key === PR_PHASE_KEY && stop?.kind === "pull_request_check") && engine.alreadyComplete(key)) return { title: `Settle what Kiln found in ${waiting}`, opening: `Kiln found something still to settle in ${waiting}, which is already done.`, concerns: [documents, branch], waiting: "the work Kiln starts next", purpose: "settle", always: true, line: found };
  // Beside something the session itself left undone, its own conversation still goes on.
  const always = wholeRun || !failedBesidePlan(checks).length ? { always: true as const } : {};
  if (stop?.repository && failing(PLAN_CHECK)) return { title: `Get the repository ${waiting} needs added`, opening: `Kiln could not add a repository ${waiting} needs.`, concerns: [documents, branch], waiting, purpose: "fix", ...always, line: found };
  if (failing(PLAN_CHECK)) return { title: "Fix the phase plan", opening: "The phase plan needs fixing.", concerns: [documents, branch], waiting: heldUp, purpose: "fix", ...always, line: found };
  if (failing(CHECK_NAMES.featureBranch)) return { title: "Bring the feature branch up to date", opening: `The feature branch ${settings.featureBranch} is not current.`, concerns: [branch, `Its copy on GitHub: origin/${settings.featureBranch}`], waiting, purpose: "fix", ...always, line: found };
  // Kiln's own push failed after the session's work was finished and committed.
  if (stop?.ownStep && failing(CHECK_NAMES.pushed)) return { title: "Get the feature branch pushed", opening: `Kiln could not push the feature branch ${settings.featureBranch}.`, concerns: [branch, `Where it goes on GitHub: origin/${settings.featureBranch}`], waiting: "the work Kiln starts next", purpose: "fix", always: true, line: found };
  if (failing(CHECK_NAMES.workspace)) return { title: `Get the folder of ${waiting} ready`, opening: `Kiln could not get the folder ${waiting} is built in ready.`, concerns: [`The folder it is built in: ${folder}`, `Its branch: ${own}`, `The PRD's own worktree: ${engine.worktreePath}`], waiting, purpose: "fix", always: true, line: found };
  if (noFolder) {
    return { title: `Settle the missing folder of ${waiting}`, opening: `The folder ${waiting} is built in is missing.`, concerns: [`The folder that should be there: ${folder}`, `Its branch: ${own}`, `The PRD's own worktree: ${engine.worktreePath}`], waiting, purpose: "fix",
      line: "Starts a new session that already knows the problem, in the PRD’s own folder, because this work’s is missing." };
  }
  return undefined;
}

/** Where a new session for the activity opens: the folder its work is in, or the PRD's own when that is missing. */
function folderOf(engine: Engine, key: string): { folder: string; missing: boolean } {
  const session = engine.latestSession(key);
  const own = isPlanPushKey(key) ? expandHome(engine.record.repository.mainCheckoutPath) : session && existsSync(engine.workingDirectoryOf(session)) ? engine.workingDirectoryOf(session) : engine.placeOf(key).folder;
  return existsSync(own) ? { folder: own, missing: false } : { folder: engine.worktreePath, missing: true };
}

interface Fresh { opening: string; file: string; text: string; line: string }
function freshOf(engine: Engine, key: string, folder: string, { opening, file, text, line }: Fresh, choiceKey = key): NonNullable<TerminalFacts["fresh"]> {
  const agentId = engine.agentOf(choiceKey);
  const started = engine.startedSessionOf(choiceKey);
  const choice = engine.standingChoice(choiceKey);
  const model = started?.cursor?.launchSpec ?? started?.model ?? choice.launchSpec ?? choice.model ?? "";
  return { agentId, line, standing: freshStanding(engine, agentId, model, agentId === "cursor" && parseCursorSpec(model) ? cursorModelGone(engine, model) : started ? undefined : choice.problem),
    command: () => {
      const made = engine.sessionInstructions.place(file, text);
      return "problem" in made ? made : { command: newSessionCommand(agentId, folder, model, `${opening} Read ${made.path} first and follow it.`) };
    } };
}

// ---- A stop ------------------------------------------------------------------------------

/** What the stopped activity's latest session said, without the question when that is given beside it. */
function lastSaid(session: SessionRecord | undefined, asked?: string): string | undefined {
  const text = session && lastRecordedRun(session)?.result?.text;
  const question = asked === undefined ? undefined : text && questionBlock(text);
  return question ? messageBeside(text!, question) : text;
}

/** Stopped, paused or interrupted work whose folder something else is about to use, or still uses; undefined when nothing is (AC-SESSION-03). */
function heldBack(engine: Engine, key: string): TerminalAnswer | undefined {
  if (engine.startsSoon(key)) return terminalAnswer({ purpose: "finish", held: STARTING });
  // The conversation is gone, and what the paused session started still works in the folder (Kiln Run Restart AC-CARRY-06).
  const hold = holdOn(engine.record, key);
  return hold?.history && hold.carryOnObstacle ? { kind: "withheld", line: hold.carryOnObstacle } : undefined;
}

/**
 * What goes on from held work whose conversation is gone. Kiln refuses to check or resume it while the
 * hold stands, and the carry-on checks the work first (Kiln Run Restart AC-CARRY-06).
 */
function carryOnButton(engine: Engine, key: string): TerminalButton | undefined {
  return holdOn(engine.record, key)?.history && engine.carryOnControl().offered ? "Send reply & continue" : undefined;
}

/** The answer of work that needs the person, or with `wholeRun` of the stop of the whole run `key` carries. */
export function stopTerminal(engine: Engine, key: string, wholeRun = false): TerminalAnswer {
  const { record } = engine;
  const hold = record.billing?.hold?.phaseKey === key ? record.billing.hold : undefined;
  const stop: PhaseStop | undefined = record.phases[key]?.stop;
  const checks = hold ? hold.checks ?? stop?.checks ?? record.phases[key]?.wait?.checks ?? [] : stop?.checks ?? [];
  if (!hold && stop?.kind === "loop_limit") return terminalAnswer({ purpose: "finish", none: {} });
  if (!hold && stop?.kind === "done_check" && bookkeepingStop(record, engine.judgedId(key), checks)) return terminalAnswer({ purpose: "finish", none: {} });
  const holding = heldBack(engine, key);
  if (holding) return holding;
  const takeover = holdOn(record, key);
  if (takeover && takeover.state !== "released" && !takeover.history && !(takeover.kind !== "delivery_recovery" && takeover.releasedAt !== undefined)) return terminalAnswer({ purpose: "finish", held: STOPPING });
  const button: TerminalButton = carryOnButton(engine, key) ?? "Check again";
  const session = engine.latestSession(key);
  const { folder, missing } = folderOf(engine, key);
  const step = engine.stepBeforePrd(key);
  if (step) {
    const origin = record.origin!;
    return terminalAnswer({ purpose: "run_step", settles: true, fresh: freshOf(engine, key, folder, { file: key, opening: "A step comes before this PRD.",
      text: terminalStepPrompt({ title: `${step.title}, before the PRD`, step: step.title, skill: step.skill, startedFrom: `\`${origin.path}\`` }),
      line: "Starts a new session that runs that step and nothing after it. The session that found it out has finished its own work." }) });
  }
  const conversation = key === RUN_KEY ? undefined : conversationOf(engine, key);
  // Kiln can't tell that its own process has ended, so nothing else may work there yet.
  if (conversation && "unsafe" in conversation) return { kind: "withheld", line: conversation.gone };
  const open = conversation && "open" in conversation ? conversation.open : undefined;
  // Kiln goes on from a usage limit with what the stop offers: Resume, or what it has in its place.
  const afterLimit = (): TerminalButton => engine.resumeOffered(key) ? "Resume" : engine.carryOnControl().offered ? "Send reply & continue" : engine.startAgainControl().offered ? "Start again" : "Check again";
  // The account whose limit is used up, though the work may be set to run on another agent since.
  const limited = engine.stoppedAtLimit(key);
  const limit = limited ? { limit: limited.agentId, afterLimit: afterLimit() } : {};
  const settlement = settlementOf(engine, key, checks, missing, wholeRun);
  const why = conversation && "moved" in conversation ? `Starts a new session on ${AGENT_NAMES[conversation.moved]}, which this work is set to run on now.`
    : conversation && "gone" in conversation ? "Starts a new session that is told where the work stands, because its conversation can’t be reopened." : FOUND;
  if (settlement) {
    const held = checks.find(check => check.name === HOLD_CHECK && !check.passed)?.items?.map(item => item.subject) ?? [];
    const items = held.length ? personItems(engine.stateDirectory, record).outstanding.filter(item => held.includes(item.id)) : [];
    return terminalAnswer({ purpose: open && !settlement.always ? "finish" : settlement.purpose, button, ...(open ? { conversation: open } : {}), ...(settlement.always ? { settles: true as const } : {}), ...limit,
      fresh: freshOf(engine, key, folder, { file: key, opening: settlement.opening, line: conversation && !settlement.always ? why : settlement.line,
        text: terminalSettlePrompt({ title: settlement.title, checks: settlement.checks ?? (wholeRun && !hold && key !== RUN_KEY ? checks.filter(check => check.name === PLAN_CHECK || check.name === CHECK_NAMES.featureBranch) : checks), concerns: settlement.concerns, waiting: settlement.waiting, button, ...(items.length ? { items } : {}) }) }, key === RUN_KEY ? engine.heldBackKey() ?? key : key) });
  }
  const preflight = engine.preflightActivity(key);
  if (preflight && stop?.kind === "preflight" && !hold) {
    const items = preflight.result?.items ?? stop.checks.flatMap(check => check.passed ? [] : check.facts);
    return terminalAnswer({ purpose: "settle", button, ...(open ? { conversation: open } : {}), fresh: freshOf(engine, key, folder, { file: key, opening: "The preflight found items for you to settle.", line: why,
      text: terminalPreflightPrompt({ title: "Settle what the preflight found", items, report: lastSaid(session) }) }) });
  }
  // The command's own words are Kiln's: a stage's title comes from a session's report.
  const name = engine.requirementsStageOf(key) ? "the requirements stage" : engine.nameInSentence(key);
  // A preflight that never started is settled like any problem Kiln found: the preflight itself is Kiln's to run.
  if (preflight && !conversation) return terminalAnswer({ purpose: "fix", button, fresh: freshOf(engine, key, folder, { file: key, opening: "Kiln could not start the preflight.", line: FOUND,
    text: terminalSettlePrompt({ title: "Get the preflight started", checks, concerns: [`The PRD's documents: ${join(engine.worktreePath, engine.paths.prdDirectoryFromRoot)}`, `The worktree: ${engine.worktreePath}`], waiting: "the preflight or the build", button }) }) });
  // One asked through the agent's own tool is in no message, so it is given also once a Resume that couldn't start put the list in its place.
  const asked = stop?.question ?? session?.runs.findLast(run => run.result?.text?.trim())?.question;
  return terminalAnswer({ purpose: "finish", button, ...(open ? { conversation: open } : {}), ...limit,
    fresh: freshOf(engine, key, folder, goOn(engine, key, folder, { began: !!conversation, checks, question: asked, said: lastSaid(session, asked), button, line: why, opening: `${capital(name)} ${conversation ? "stopped before it was done" : "could not be started"}.` })) });
}

/** Instructions to take the work itself up where it stands. */
function goOn(engine: Engine, key: string, folder: string, { began, checks, question, said, button, line, opening }: { began: boolean; checks: readonly CheckResult[]; question?: string | undefined; said: string | undefined; button: TerminalButton; line: string; opening: string }): Fresh {
  const session = engine.latestSession(key);
  const instructions = workInstructions(engine, key, folder, !!session?.runs.some(run => run.pid !== undefined));
  const codex = session?.agentId === "codex" && session.kind === "phase" && session.codex && engine.agentOf(key) === "codex" ? codexSessionPrompt(instructions, session.codex.launchIntent.skills) : instructions;
  // What Kiln got when it couldn't start the latest session is on the card, never among the checks.
  const failure = session && launchFailure(engine.stateDirectory, session, engine.workingDirectoryOf(session), engine.worktreePath);
  return { file: key, opening, line, text: terminalGoOnPrompt({ title: opening.replace(/\.$/, ""), instructions: codex, checks, failure, question, lastMessage: said, button,
    why: began ? "An earlier session worked on this and stopped. Its conversation can't be reopened here, so check what it left in the folder before you change anything." : "No session has worked on this yet." }) };
}

// ---- Work in progress, a review, and finished work ----------------------------------------

/** What a person presses for work that waits for usage once it can go on, by what holds its automatic resume. */
export const WAIT_BUTTONS = { itself: "Resume now", pause: "Resume", restart: "Resume Kiln", billing: "Check again" } as const satisfies Record<string, TerminalButton>;
/** What waiting work goes on after when no press of its own does it, once another account is signed in. */
export const WAIT_GOES_ON = { preflight: "it goes on once the preflight is done", exit: "it goes on once you keep Kiln open or open it again", account: "it goes on once Kiln can check your account" } as const;
/** The answer of work that waits for an agent's usage, by what holds its automatic resume. */
export const waitTerminal = (agentId: AgentId, heldBy: HeldBy | undefined): TerminalAnswer =>
  terminalAnswer({ purpose: "finish", waitsFor: agentId, ...(heldBy === "preflight" || heldBy === "exit" || heldBy === "account" ? { goesOn: WAIT_GOES_ON[heldBy] } : { button: WAIT_BUTTONS[heldBy ?? "itself"] }) });
/** Work that no session runs on yet, while a press or Kiln itself is about to start one. */
export const STARTING = "Kiln is checking this work or about to go on with it. The command shows here if it needs you again.";
/** Under a session that is being paused. */
export const STOPPING = "The command shows here once the session has stopped, so two sessions never work on it at once.";
/** Under work whose launch waits until Kiln can read the account. */
const HELD_BY_READING = "This waits until Kiln can check your Claude Code account, and Kiln then goes on with it. The command shows here if it needs you.";
/** Under work whose launch waits for the decision that the card of the whole run asks for. */
const HELD_BY_BILLING = "This waits for your billing decision, and Kiln then goes on with it. The command shows here if it needs you.";
/** Under a phase the run's Pause now lets finish, as it does one Kiln can't pause. */
const FINISHING = "Kiln lets this phase finish before the run pauses. The command shows here if it needs you, so two sessions never work on it at once.";
/** A session that runs, by whether Kiln can pause it. */
const heldLine = (state: WorkItem["state"], pausable: boolean): string => state === "pausing" ? STOPPING : state === "interrupted" ? STARTING
  : pausable ? "Pause it first. The command shows here once the session has stopped, so two sessions never work on it at once."
  : "Kiln can’t pause this session. The command shows here once it needs you, so two sessions never work on it at once.";

/** The scope an activity is read in: a phase's own, or that of the preflight beside phases; any other work is the run's. */
export const ownScope = (engine: Engine, key: string): string | undefined => activityKeyKind(key) === "phase" || key === engine.preflightBeside || engine.stopsBeside(key) ? key : undefined;

/** One piece of work in progress, by its state on the page; undefined for a review or a pull request that waits, which have their own, and for what has no session. */
export function workTerminal(engine: Engine, snapshot: Snapshot, item: WorkItem): TerminalAnswer | undefined {
  if (reviewWaits(snapshot, item) || item.kind === "checking" || item.kind === "preparing") return undefined;
  const key = piecesInProgress(snapshot).find(one => one.phaseId === item.key)?.key ?? engine.factsKeyOf(item.key);
  return engine.forPhase(ownScope(engine, key), () => {
    const decides = engine.record.billing?.hold?.phaseKey === key;
    if (item.state === "needs_you") return engine.record.phases[key]?.stop || decides || holdOn(engine.record, key) ? stopTerminal(engine, key) : undefined;
    if (item.state === "running" && engine.launchHeldByBilling(key)) return decides ? stopTerminal(engine, key) : terminalAnswer({ purpose: "carry_on", held: engine.accountUnread ? HELD_BY_READING : HELD_BY_BILLING });
    // Once a billing decision is made, the Check again of its own card is what goes on.
    if (item.state === "waiting") return waitTerminal(engine.waitAgent(key), heldByOf(engine.automaticResumeHeldBy(key)));
    if (item.state === "paused" || item.state === "interrupted" && snapshot.restartReview) {
      const holding = heldBack(engine, key);
      if (holding) return holding;
      const button = carryOnButton(engine, key) ?? (item.state === "interrupted" ? "Resume Kiln" : "Resume");
      const conversation = conversationOf(engine, key);
      if (conversation && "unsafe" in conversation) return { kind: "withheld", line: conversation.gone };
      const open = conversation && "open" in conversation ? conversation.open : undefined;
      const { folder, missing } = folderOf(engine, key);
      const settlement = missing ? settlementOf(engine, key, [], true) : undefined;
      if (settlement && !open) return terminalAnswer({ purpose: settlement.purpose, button, fresh: freshOf(engine, key, folder, { file: key, opening: settlement.opening, line: settlement.line,
        text: terminalSettlePrompt({ title: settlement.title, checks: [], concerns: settlement.concerns, waiting: settlement.waiting, button }) }) });
      const line = conversation && "moved" in conversation ? `Starts a new session on ${AGENT_NAMES[conversation.moved]}, which this work is set to run on now.`
        : conversation ? "Starts a new session that is told where the work stands, because its conversation can’t be reopened." : "Starts a new session that is told where the work stands. None has begun a conversation yet.";
      return terminalAnswer({ purpose: "carry_on", button, ...(open ? { conversation: open } : {}),
        fresh: freshOf(engine, key, folder, goOn(engine, key, folder, { began: !!conversation, checks: [], said: lastSaid(engine.latestSession(key)), button, line, opening: `${capital(engine.requirementsStageOf(key) ? "the requirements stage" : engine.nameInSentence(key))} was ${item.state} part way.` })) });
    }
    // The run's pause ends when any phase is resumed, and Kiln then goes on with interrupted work by itself.
    if (item.state === "interrupted" && engine.pauseInForce) return terminalAnswer({ purpose: "carry_on", held: GOES_BACK });
    // Being prepared, or with its session ended while Kiln checks it, no session stands in the way: the next one or the check decides.
    if (item.state === "running" && !(engine.current?.phaseKey === key && engine.current.processRunning)) return terminalAnswer({ purpose: "carry_on", held: STARTING });
    if (item.state === "pausing" && engine.runPause?.finishing.some(one => one.phase === key)) return terminalAnswer({ purpose: "carry_on", held: FINISHING });
    const agentId = engine.latestSession(key)?.agentId ?? engine.agentOf(key);
    const never = item.kind === "preflight" || item.kind === "pull_request" || item.kind === "merge" || item.kind === "plan_push" || agentId === "codex" || process.platform !== "darwin" || engine.liveView()?.pauses === "never";
    return terminalAnswer({ purpose: "carry_on", held: heldLine(item.state, !never) });
  });
}

/** A stakeholder review that waits for the person: the conversation that wrote it, or a new session told what to read. */
export function reviewTerminal(engine: Engine): TerminalAnswer | undefined {
  const { record } = engine;
  const review = record.requirements?.review;
  if (!review || !engine.reviewStop) return undefined;
  const written = engine.reviewHandBack();
  if (engine.startsSoon(written?.key ?? "req-next")) return terminalAnswer({ purpose: "talk", held: STARTING });
  const conversation = written && conversationOf(engine, written.key);
  if (conversation && "unsafe" in conversation) return { kind: "withheld", line: conversation.gone };
  const folder = written && existsSync(engine.workingDirectoryOf(written.session)) ? engine.workingDirectoryOf(written.session) : engine.worktreePath;
  const kind = review.kind === "early" ? "early stakeholder review" : "final stakeholder review";
  const documents = record.prdDirectory ? join(engine.worktreePath, record.prdDirectory) : engine.worktreePath;
  // Before any session ran, the review goes on with the agent the next stage would use.
  const key = written?.key ?? engine.heldBackKey() ?? "req-next";
  return terminalAnswer({ purpose: "talk", ...(conversation && "open" in conversation ? { conversation: conversation.open } : {}),
    fresh: freshOf(engine, key, folder, { file: "review", opening: `The ${kind} is waiting.`,
      line: conversation ? "Starts a new session that is told what is waiting, because the conversation that wrote it can’t be reopened." : "Starts a new session that is told what is waiting. No session of Kiln’s wrote it.",
      text: terminalReviewPrompt({ title: `The ${kind}`, kind: "review", branch: record.settings.featureBranch, waiting: [`The review page: ${join(engine.worktreePath, review.file)}`, `The documents it is made from: ${documents}`] }) }) });
}

/** A pull request that waits for the person to merge it: the conversation that opened it, or a new session told which it is. Until Kiln has let go of the run, as while it prepares new phases, when that will show. */
export function pullRequestTerminal(engine: Engine, snapshot: Snapshot, atRest = true): TerminalAnswer | undefined {
  const { record } = engine;
  // A push of the plan that needs the person takes the run out of Complete, and the pull request waits on.
  if (!record.completedAt || record.afterDelivery?.merge || !pullRequestsWait(snapshot) || mergesByItself(snapshot)) return undefined;
  if (!atRest) return terminalAnswer({ purpose: "talk_first", held: AT_WORK });
  const opened = engine.latestSession(PR_PHASE_KEY);
  const conversation = opened && conversationOf(engine, PR_PHASE_KEY);
  if (conversation && "unsafe" in conversation) return { kind: "withheld", line: conversation.gone };
  const folder = opened && existsSync(engine.workingDirectoryOf(opened)) ? engine.workingDirectoryOf(opened) : engine.worktreePath;
  const pulls = record.pullRequests ?? [];
  const several = pulls.length > 1;
  return terminalAnswer({ purpose: "talk_first", ...(conversation && "open" in conversation ? { conversation: conversation.open } : {}),
    fresh: freshOf(engine, PR_PHASE_KEY, folder, { file: "pull-request", opening: several ? "The pull requests are waiting." : `Pull request ${pulls[0]!.number} is waiting.`,
      line: conversation ? "Starts a new session that is told what is waiting, because the conversation that opened it can’t be reopened." : "Starts a new session that is told what is waiting. No session of Kiln’s opened it.",
      text: terminalReviewPrompt({ title: several ? "The pull requests" : "The pull request", kind: "pull_request", branch: record.settings.featureBranch, waiting: pulls.map(pull => `${engine.labelOf(pull.repository)} #${pull.number}, ${pull.head} into ${pull.base}: ${pull.url}`) }) }) });
}

const AT_WORK = "Kiln is still working on this PRD. The command shows here once the run stops, pauses, finishes or waits for you.";
/** Work left part way that Kiln picks up again, though what holds the run now is something else. */
const GOES_BACK = "Kiln goes back to this work once the run goes on. The command shows here when the work is done or needs you.";
/** Work that a stop left for the person, while the page shows something else first, as a folder that is missing. */
const NEEDS_YOU_THEN = "This work needs you once the run goes on. The command shows here then.";
const REMOVED = "This phase’s work is merged back, and Kiln removes the folder it was built in, so its conversation can’t be reopened.";

/** Whether nothing in the run works or will start by itself (AC-SESSION-03). */
export function runAtRest(engine: Engine, snapshot: Snapshot, run: { work: readonly WorkItem[]; runStop?: unknown; resumeKiln?: true }): boolean {
  const { state } = snapshot.feature;
  if (state === "not_started" || snapshot.documents?.starting || snapshot.current || engine.phaseRunning) return false;
  if (engine.anythingStartsSoon) return false;
  // With a folder missing nothing starts, whatever the plan would allow.
  if (state === "folder_missing") return !engine.anythingRunning;
  // What the person has to press or decide for first starts nothing by itself: a restart, a pause, or a billing decision.
  const rests = (item: WorkItem) => item.state === "needs_you" || item.state === "paused" || engine.pauseInForce && item.state === "interrupted" || run.resumeKiln && (item.state === "interrupted" || item.state === "waiting")
    || item.state === "waiting" && !!engine.automaticResumeHeldBy(engine.factsKeyOf(item.key)) || item.state === "interrupted" && engine.goesOnHeldBy(engine.factsKeyOf(item.key))?.reason === "exit" || item.state === "running" && engine.launchHeldByBilling(engine.factsKeyOf(item.key));
  // Phases go on, or start, only once a preflight or an audit that the person holds up is over.
  const heldUp = run.work.some(item => (item.kind === "preflight" || item.kind === "audit") && rests(item));
  if (!heldUp && (engine.scheduleView()?.starts.length || engine.startsAtReset)) return false;
  if (run.work.length) return run.work.every(item => rests(item) || item.state === "interrupted" && heldUp);
  return state === "complete" || state === "paused" || state === "needs_you" || run.runStop !== undefined || !!run.resumeKiln || engine.heldForExit;
}

/**
 * Each answer on the session page of work not in progress, by the row's key: finished work's own
 * conversation, never a new session, and only when that word is still to come for work Kiln goes back
 * to, as what it left behind a stopped preflight (AC-SESSION-03).
 */
export function finishedTerminals(engine: Engine, atRest: boolean, unfinished: ReadonlySet<string>): Record<string, TerminalAnswer> {
  const answers: Record<string, TerminalAnswer> = {};
  const left = new Set(engine.unfinishedActivityKeys().map(row => row.key));
  for (const [key, facts] of Object.entries(engine.record.phases)) {
    if (!facts.sessionIds.length || unfinished.has(key) || unfinished.has(engine.judgedId(key))) continue;
    if (left.has(key)) { answers[engine.judgedId(key)] = terminalAnswer({ purpose: "finished", held: !atRest ? AT_WORK : facts.stop ? NEEDS_YOU_THEN : GOES_BACK }); continue; }
    answers[engine.judgedId(key)] = engine.folderGoes(key) ? terminalAnswer({ purpose: "finished", none: { line: REMOVED } }) : engine.finishedTerminal(key, atRest || engine.folderStays(key), () => {
      if (!atRest && !engine.folderStays(key)) return terminalAnswer({ purpose: "finished", held: AT_WORK });
      const conversation = conversationOf(engine, key);
      return terminalAnswer({ purpose: "finished", ...(conversation && "open" in conversation ? { conversation: conversation.open } : { gone: conversation && "gone" in conversation ? conversation.gone : "This work has no conversation to reopen." }) });
    });
  }
  return answers;
}
