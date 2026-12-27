import { isParallelMaximum, phasesRunChangeProblem } from "../state/phases-run.js";
import { controlModelChoice } from "../models/cursor-choice.js";
import { feedbackProblem } from "../requirements/stages.js";
import { validLiveTarget, sameLiveTarget, canonicalLiveTarget, messageProblem, messageReceiptLabel } from "../live/target.js";
/** Durable instruction journal. Only the exclusively locked controller writes this authority. */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { writeDurableMetadata } from "./durable-file.js";
import { checkedPath, privateJson } from "./private-state.js";
import { ControlFailure, errorFact, result, type Result } from "./result.js";
import type { ItemChange, MarkCompleteOffer } from "../engine/waivers.js";
import type { ExitMode } from "../engine/engine.js";
import { markCompletePreview } from "./waiver-facts.js";
import { REMOVED_LOOP_COMMAND, REMOVED_LOOP_SETTING } from "../state/audit-loops.js";
import { heldBy, heldRefusal, originOf, type HeldBy, type InstructionOrigin } from "./held-instruction.js";
import { REMOVED_PREFLIGHT_PR } from "../models/model-defaults.js";

export const ACTIONS = ["reply", "resume", "verify-and-advance", "request-pause", "cancel-pause", "continue", "start-build", "feedback", "check-again", "settings", "outside-confirmation", "take-over", "message", "message-review", "waive-and-advance", "carry-on", "start-again", "run-audit-again", "reset", "locate-repository", "merge", "exit", "cancel-exit", "model", "stop-waiting"] as const;
/** The actions that start a new session of a stopped phase (run restart AC-CARRY-04; Kiln Audit Loop Limits): their receipts settle `started`, never `resumed`. */
export const STARTING_ACTIONS: readonly string[] = ["carry-on", "start-again", "run-audit-again", "allow-more-loops", "accept-and-deliver"];
/** A receipt is starting when its action is in the starting-action set or it carries `starts_session` (build preflight, Check Preflight again). */
export const isStartingReceipt = (receipt: Pick<Receipt, "instruction" | "starts_session">): boolean => STARTING_ACTIONS.includes(receipt.instruction.action) || receipt.starts_session === true;
export type Action = typeof ACTIONS[number];
/**
 * Allow N more loops and Accept what is left and deliver, removed with the loop stop (Kiln Deliver
 * When Audit Loops Run Out AC-STOP-04): a saved receipt of either still loads, and a new one is refused.
 */
const RETIRED_ACTIONS = ["allow-more-loops", "accept-and-deliver"] as const;
/** Browser-only instructions: never in `kiln status`'s controls, and refused on the bot route (Cancel pause, Kiln Pause Now "Interfaces"). */
const INTERNAL_ACTIONS = ["continuation-accept", "continuation-retry", "continuation-grant", "folder-setup-start", "cancel-take-over", "pause-run", "cancel-pause-run", "resume-all"] as const;
export type JournalAction = Action | typeof INTERNAL_ACTIONS[number] | typeof RETIRED_ACTIONS[number];
export interface Instruction { command_id: string; execution_id: string; status_token: string; action: JournalAction; inputs: Record<string, unknown>; /** The phase it acts on, while more than one is in progress (Kiln Parallel Phases, "Instructions name their phase"). */ phase?: string }
export interface Effects { message?: "not_sent" | "submitted" | "received" | "unknown"; takeover?: "not_requested" | "requested" | "checkpoint_pending" | "released" | "withdrawn" | "unknown"; reply: "not_applicable" | "not_sent" | "submitted" | "delivered" | "unknown"; session: "not_started" | "starting" | "started" | "resumed" | "unknown"; plan: "not_advanced" | "advanced" | "unknown" }
export interface Receipt {
  message?: import("../live/target.js").LiveMessage;
  live_target?: import("../live/target.js").LiveTarget;
  ended?: string[];
  /** With `ended`: the repository whose base branch changed, the branch it merges into now, and whether Allow early merges stays on for others. */
  ended_by?: { label: string; base_branch: string; early_merges_stay_on: boolean };
  settings?: import("../state/records.js").ControlSettingsEcho;
  source: "caller" | "automatic";
  /** Where it was given, recorded as it is admitted; absent on one saved before Kiln recorded it (Kiln Run It Again, "Data Models"). */
  origin?: InstructionOrigin;
  /** A `busy` refusal's cause, when that is an instruction Kiln can't tell the result of. */
  held_by?: HeldBy;
  /** `stop-waiting` only: the instruction it was admitted to release, and once done, what it released. */
  releases?: string; released?: string[];
  /** Set on an instruction Kiln stopped waiting for: the one that released it. */
  released_by?: { receipt_id: string; origin: HeldBy["origin"]; at: string };
  version: 1; sequence: number; id: string; command_id: string; execution_id: string; digest: string; instruction: Instruction;
  target: string; accepted_at: string; updated_at: string;
  state: "accepted" | "in_progress" | "completed" | "refused" | "failed" | "indeterminate";
  outcome: string | null; reason: string | null; effects: Effects;
  reply_text: string | null; acknowledged_by: string | null;
  stage: "intent" | "applying" | "dispatching" | "settled";
  session_id?: string; phase_key?: string; attempt_id?: string;
  /** Which launch of its series the attempt is, saved before it is dispatched; never shown (Kiln Run It Again AC-RETRY-02). */
  series_id?: string; launch_try?: number;
  /** `waive-and-advance` only: the waiver a `marked_complete` or `continued` outcome saved (AC-WAIVE-08). */
  waiver_id?: string;
  /** `waive-and-advance` only: each item that changed when a `check_results_changed` rerun differed from the offered run (AC-WAIVE-04). */
  changes?: ItemChange[];
  /** The four session-starting actions: what a catch-up moved before the session, empty when nothing did (run restart AC-CURRENT-01). */
  branch_catch_up?: { repository: string; branch: string; from: string; to: string; commits: number }[];
  /** `check-again` at a preflight stop: it starts a session, recorded before any dispatch (build preflight "The Preflight Stop"). */
  starts_session?: true;
  /** `locate-repository` only: the repository and folder an accepted answer remembered, and for the plan stop what came of the phase (find repositories anywhere, "The command"). */
  located?: import("../engine/engine.js").LocatedFacts;
  /** `resume-all` only: the phases it was asked to go on with, and what came of each so far (Kiln Follow Your Run UI AC-PAUSE-03). */
  resume_all?: ResumedPhases;
  /** `reset` only: what the reset discards and the execution it starts, checkpointed before the record changes (run restart "Doing it", step 2). */
  reset?: { forgets: ResetForgets; new_execution_id: string };
}
/** What Resume them all came to: every phase its pause still held, those that went on, and those that stay stopped with why. */
export interface ResumedPhases { phases: string[]; released: string[]; refused: { phase: string; code: string; reason: string }[] }
/** The counts a reset's confirmation names under Kiln forgets (run restart AC-RESET-03). */
export interface ResetForgets { phaseResults: number; sessions: number; stops: number; waivers: number; audits: number; deliveries: number }
/** The outcomes of `waive-and-advance` that advance the plan (waivers "Command line"). */
export const WAIVE_ADVANCING_OUTCOMES = ["marked_complete", "checks_passed", "continued"];
/** Rechecks whose failed outcome carries the stop's Mark complete preview (AC-WAIVE-05). */
const RECHECKS = ["check-again", "verify-and-advance"];
/** An optional `--by` name: 1 to 64 printable characters, stored verbatim (AC-WAIVE-05, AC-WAIVE-08). */
/**
 * Why an exit mode that isn't among the modes that fit now is refused (Kiln Home Status and Navigation AC-EXIT-08, AC-CLI-01).
 *
 *   exitModeRefusal("nothing_working", ["after_current_step", "now"])  // "The run is working. Choose Exit after the current step or Exit now."
 */
export function exitModeRefusal(mode: ExitMode, modes: ExitMode[]): string {
  if (mode === "nothing_working") return "The run is working. Choose Exit after the current step or Exit now.";
  if (mode === "after_current_step" && modes.includes("now")) return "Kiln already exits this run after the current step.";
  return "Nothing is working, so nothing is interrupted. Use Exit Kiln.";
}

export function validBy(value: unknown): value is string {
  return typeof value === "string" && [...value].length >= 1 && [...value].length <= 64 && /^[^\p{C}]+$/u.test(value) && /\S/u.test(value);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Filled in by the control route when no Mark complete is offered, so the refusal is still a durable receipt. */
export const NO_CHECK_RUN = "00000000-0000-0000-0000-000000000000";
export interface ControlView {
  token: string; target: string;
  /** `modes` on the `exit` control: how it can exit now (Kiln Home Status and Navigation AC-EXIT-08), empty while it is unavailable. */
  controls: { name: Action; available: boolean; reason: string | null; modes?: import("../engine/engine.js").ExitMode[] }[];
}
export interface ControlHost {
  execution(): string;
  /** The controls and token of the run, or of one phase while more than one is in progress. */
  view(phase?: string): ControlView;
  runState(): string;
  /** Whether a launch has taken the journal's next turn, before its receipt exists. */
  reserved?(): boolean;
  /** The one instruction `stop-waiting` releases now, or undefined when none may be. */
  releasable?(): Receipt | undefined;
  /** The held instruction the page names, and why it can't be released when a process may still be carrying it out. */
  holding?(): { receipt: Receipt; behind?: string } | undefined;
  /** Why an instruction that names no phase can't tell which one it is for. */
  phaseRequired?(instruction: Instruction): string | undefined;
  journalScope?(): { execution: string; commandIds: string[] } | undefined;
  internalControl?(instruction: Instruction): { available: boolean; reason: string | null; alreadyApplied?: boolean };
  staleReason?(instruction: Instruction): string | undefined;
  /** An action whose eligibility turns on its inputs: the refusal, or undefined when admitted (find repositories anywhere AC-ASK-06). */
  admission?(instruction: Instruction): string | undefined;
  /** An action offered as unavailable that this instruction's own inputs make possible: an audit run again on another choice (Kiln Run It Again AC-PAGE-04). */
  admits?(instruction: Instruction): boolean;
  apply(action: JournalAction, inputs: Record<string, unknown>, receipt: Receipt): Promise<{ ok: boolean; outcome?: string; reason?: string; code?: string; waiver_id?: string; changes?: ItemChange[]; located?: import("../engine/engine.js").LocatedFacts; released?: string[] }>;
  /** The one Mark complete predicate the snapshot, CLI and server share (AC-WAIVE-02). */
  markCompleteOffer?(phase?: string): MarkCompleteOffer;
  /** A Resume or a reply that was refused before it was accepted, because its control isn't offered now. */
  resumeRefused?(phase?: string): void;
  reconcile(receipt: Receipt): Receipt | undefined;
  /** Whether what an unsettled instruction came to waits on a session not yet looked at, as every launch's does while Kiln starts (Kiln Run It Again, "A Kiln that is started again"). */
  awaitsSession?(receipt: Receipt): boolean;
  changed(): void;
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const pending = (r: Receipt) => ["accepted", "in_progress", "indeterminate"].includes(r.state);
function uncertainEffects(r: Receipt): void {
  if (r.stage === "dispatching" && r.effects.session !== "resumed" && r.effects.session !== "started") {
    r.effects.session = "unknown";
    if (r.reply_text !== null && r.effects.reply !== "delivered") r.effects.reply = "unknown";
  }
  if (["verify-and-advance", "check-again", "waive-and-advance"].includes(r.instruction.action) && r.effects.plan !== "advanced") r.effects.plan = "unknown";
}
/** A carry-on, or an audit run again, that found its work already complete, so its text went to no session. */
const foundComplete = (r: Receipt): boolean => r.instruction.action === "carry-on" && r.outcome === "phase_already_complete" || r.instruction.action === "run-audit-again" && r.outcome === "audit_already_complete";
/**
 * A carry-on that finds the phase already complete keeps its reply unsent, as a reply does
 * (run restart AC-CARRY-05): the text is kept only then, since a started carry-on's reply rides
 * in the new session's prompt rather than being delivered to a conversation.
 */
function keepUnsentCarryOnReply(r: Receipt): void {
  const message = r.instruction.inputs.message;
  if (!foundComplete(r) || typeof message !== "string" || !message.trim()) return;
  r.reply_text = message; r.effects.reply = "not_sent";
}
/** What says which phase an instruction is for. */
export type InstructionScope = Pick<Instruction, "action" | "inputs"> & { phase?: string };
/** The actions that act on one phase in progress; the others act on the run. */
export const ONE_PHASE_ACTIONS: readonly string[] = ["message", "take-over", "reply", "resume", "verify-and-advance", "check-again", "waive-and-advance", "carry-on", "start-again", "locate-repository"];
/** The phase an instruction names, itself or by its live target. */
export function instructionPhase(instruction: Pick<Instruction, "phase" | "inputs">): string | undefined {
  const target = instruction.inputs.live_target ?? instruction.inputs.target;
  return instruction.phase ?? (validLiveTarget(target) ? target.activityKey : undefined);
}
/** The instructions one Kiln can't tell the result of never holds back (Kiln Run It Again AC-HOLD-02). */
const PAST_A_HELD_ONE: ReadonlySet<JournalAction> = new Set(["exit", "cancel-exit"]);
const PHASE_NAME = /^[\w.-]{1,64}$/;

export function validateInstruction(raw: unknown, saved = false): Instruction {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ControlFailure("invalid_input", "A command object is required.", 2);
  const r = raw as Record<string, unknown>;
  if (RETIRED_ACTIONS.includes(r.action as typeof RETIRED_ACTIONS[number])) {
    if (!saved) throw new ControlFailure("removed_command", REMOVED_LOOP_COMMAND, 2);
    return r as unknown as Instruction;
  }
  if (r.action === "settings" && !saved && r.inputs && typeof r.inputs === "object" && "after_last_test_audit_loop" in r.inputs) throw new ControlFailure("removed_command", REMOVED_LOOP_SETTING, 2);
  // The input the Preflight and Pull request choices replaced (Kiln Preflight and Pull Request Models AC-SPLIT-02): refused when given. One a
  // Kiln from before the split recorded still reads, checked as any target is, so its journal stays readable; no instruction is dispatched again.
  if (r.action === "model" && !saved && r.inputs && typeof r.inputs === "object" && "preflight_pr" in r.inputs) throw new ControlFailure("removed_command", REMOVED_PREFLIGHT_PR, 2);
  if (r.phase !== undefined && (typeof r.phase !== "string" || !PHASE_NAME.test(r.phase))) throw new ControlFailure("invalid_input", "Name a phase by its id.", 2);
  if (Object.keys(r).filter(key => key !== "phase").sort().join() !== ["action", "command_id", "execution_id", "inputs", "status_token"].join() || typeof r.command_id !== "string" || !/^[\w.-]{1,128}$/.test(r.command_id) || typeof r.execution_id !== "string" || !r.execution_id || typeof r.status_token !== "string" || !r.status_token || r.status_token.length > 512 || !ACTIONS.includes(r.action as Action) || !r.inputs || typeof r.inputs !== "object" || Array.isArray(r.inputs)) throw new ControlFailure("invalid_input", "Invalid command identity, action or inputs.", 2);
  const inputs = r.inputs as Record<string, unknown>; const keys = Object.keys(inputs).sort();
  const allowed: Record<Action, string[]> = { exit: ["via", "mode"], "cancel-exit": [], "stop-waiting": [], "waive-and-advance": ["check_run_id", "by", "via", "live_target", "reviewed_receipt_ids", "without_sending_reply"], reply: ["message", "live_target", "reviewed_receipt_ids", "leave_branch", "bring_up_to_date"], resume: ["live_target", "reviewed_receipt_ids", "leave_branch", "bring_up_to_date"], "verify-and-advance": ["without_sending_reply", "live_target", "reviewed_receipt_ids"], "request-pause": [], "cancel-pause": [], continue: [], "start-build": ["refinement_confirmed"], feedback: ["text", "stop_again", "start_build", "refinement_confirmed"], "check-again": [], settings: ["repository", "base_branch", "phases_run", "at_most", "keep_awake", "resume_after_usage_limit", "wait_at_early_review", "delivery_audit_loops", "test_audit_loops", "deliverable_review", "test_hardening", "refactor_pass", "defaults", "revision", ...(saved ? ["after_last_test_audit_loop", "via"] : [])], "outside-confirmation": ["confirmed", "accept_uncertainty"], "take-over": ["target"], message: ["target", "text"], "message-review": ["target", "receipt_ids"], "carry-on": ["message", "live_target", "reviewed_receipt_ids", "leave_branch", "bring_up_to_date"], "start-again": ["leave_branch", "bring_up_to_date"], "run-audit-again": ["message", "agent_id", "model", "effort", "parameters", "launchSpec"], reset: [], "locate-repository": ["repository", "folder"], merge: ["via"], model: ["phase", "stage", "remember", "audits", "preflight", "pull_request", "agent_id", "model", "parameters", "launchSpec", "effort", "use_default", ...(saved ? ["preflight_pr"] : [])] };
  if (keys.some(k => !allowed[r.action as Action].includes(k))) throw new ControlFailure("invalid_input", "Unexpected action input.", 2);
  if (inputs.refinement_confirmed !== undefined && typeof inputs.refinement_confirmed !== "boolean") throw new ControlFailure("invalid_input", "Refinement confirmation must be a boolean.", 2);
  if (inputs.reviewed_receipt_ids !== undefined && (!Array.isArray(inputs.reviewed_receipt_ids) || inputs.reviewed_receipt_ids.length > 50 || !inputs.reviewed_receipt_ids.every(id => typeof id === "string" && /^[\w.-]{1,128}$/.test(id)))) throw new ControlFailure("invalid_input", "Specify exact reviewed receipt IDs.", 2);
  if (inputs.live_target !== undefined && !validLiveTarget(inputs.live_target)) throw new ControlFailure("invalid_input", "Invalid live hand-back target.", 2);
  if ([inputs.leave_branch, inputs.bring_up_to_date].some(value => value !== undefined && typeof value !== "boolean") || inputs.leave_branch === true && inputs.bring_up_to_date === true) throw new ControlFailure("invalid_input", "Choose whether to leave the branch as it is or bring it up to date, not both.", 2);
  if (validLiveTarget(inputs.live_target)) inputs.live_target = canonicalLiveTarget(inputs.live_target);
  if (["take-over", "message", "message-review"].includes(String(r.action))) {
    if (!validLiveTarget(inputs.target)) throw new ControlFailure("invalid_input", "An exact live target is required.", 2);
    inputs.target = canonicalLiveTarget(inputs.target);
    if (r.action === "message" && messageProblem(inputs.text)) throw new ControlFailure("invalid_input", messageProblem(inputs.text)!, 2);
    if (r.action === "message-review" && (!Array.isArray(inputs.receipt_ids) || !inputs.receipt_ids.length || inputs.receipt_ids.length > 50 || !inputs.receipt_ids.every(id => typeof id === "string" && /^[\w.-]{1,128}$/.test(id)))) throw new ControlFailure("invalid_input", "Specify exact uncertain receipt IDs.", 2);
  } else if (r.action === "feedback") {
    // Feedback to the requirements (Kiln Requirements Stages, "Feedback"): up to 32 KiB, sent at any time.
    const problem = feedbackProblem(inputs.text);
    if (problem) throw new ControlFailure("invalid_input", problem, 2);
    if (inputs.stop_again !== undefined && inputs.stop_again !== true) throw new ControlFailure("invalid_input", "--stop-again takes no value.", 2);
    if (inputs.start_build !== undefined && inputs.start_build !== true) throw new ControlFailure("invalid_input", "--start-build takes no value.", 2);
    if (inputs.refinement_confirmed !== undefined && inputs.refinement_confirmed !== true) throw new ControlFailure("invalid_input", "--refinement-confirmed takes no value.", 2);
    if (inputs.stop_again === true && inputs.start_build === true) throw new ControlFailure("invalid_input", "--stop-again and --start-build cannot be used together.", 2);
    if (inputs.refinement_confirmed === true && inputs.start_build !== true) throw new ControlFailure("invalid_input", "--refinement-confirmed goes with --start-build.", 2);
  } else if (r.action === "locate-repository") {
    // The address path, lower-cased, and the folder as given (find repositories anywhere, "The command").
    if (typeof inputs.repository !== "string" || !inputs.repository.trim() || typeof inputs.folder !== "string" || !inputs.folder.trim() || keys.length !== 2) throw new ControlFailure("invalid_input", "locate-repository needs the repository's address path and a folder.", 2);
    inputs.repository = inputs.repository.trim().toLowerCase();
  } else if (r.action === "waive-and-advance") {
    if (typeof inputs.check_run_id !== "string" || !UUID.test(inputs.check_run_id)) throw new ControlFailure("invalid_input", "Mark complete needs the check run it was offered on.", 2);
    if (inputs.by !== undefined && !validBy(inputs.by)) throw new ControlFailure("invalid_input", "--by takes a name of 1 to 64 printable characters.", 2);
    if (!["browser", "command_line"].includes(inputs.via as string)) throw new ControlFailure("invalid_input", "Mark complete needs the entry point that admitted it.", 2);
    if (inputs.without_sending_reply !== undefined && typeof inputs.without_sending_reply !== "boolean") throw new ControlFailure("invalid_input", "Specify boolean control values.", 2);
  } else if (r.action === "settings") {
    if ("repository" in inputs || "base_branch" in inputs) {
      if (keys.length !== 2 || typeof inputs.repository !== "string" || !inputs.repository.trim() || typeof inputs.base_branch !== "string" || !inputs.base_branch.trim()) throw new ControlFailure("invalid_input", "Use --repository and --base-branch together, with no other setting.", 2);
    }
    if ("phases_run" in inputs || "at_most" in inputs) {
      const problem = phasesRunChangeProblem({ choice: inputs.phases_run, atMost: inputs.at_most });
      if (problem) throw new ControlFailure("invalid_input", problem, 2);
    }
    // The loop limits (Kiln Deliver When Audit Loops Run Out AC-CHOICE-01): whole numbers of 0 or more, 0 skipping that audit (Kiln Optional Implementation Steps AC-ZERO-01); nothing is clamped.
    // A receipt saved by Kiln 1.3.0 may also hold the removed third setting and its entry point.
    if (!keys.length || keys.every(k => k === "via")) throw new ControlFailure("invalid_input", "Specify at least one setting.", 2);
    // Save as my defaults and Go back to my defaults, for the tab a page showed (Kiln Follow Your Run UI AC-DEFAULTS-02).
    if (("defaults" in inputs || "revision" in inputs) && (keys.join() !== "defaults,revision" || inputs.defaults !== "save" && inputs.defaults !== "go_back" || typeof inputs.revision !== "string" || !inputs.revision)) throw new ControlFailure("invalid_input", "Saving settings as the defaults, or going back to them, takes save or go_back and the revision shown.", 2);
    for (const k of ["keep_awake", "resume_after_usage_limit", "wait_at_early_review", "deliverable_review", "test_hardening", "refactor_pass"]) if (inputs[k] !== undefined && typeof inputs[k] !== "boolean") throw new ControlFailure("invalid_input", "Specify boolean control values.", 2);
    for (const k of ["delivery_audit_loops", "test_audit_loops"]) if (inputs[k] !== undefined && !(Number.isSafeInteger(inputs[k]) && (inputs[k] as number) >= 0)) throw new ControlFailure("invalid_input", "An audit loop limit is a whole number of 0 or more.", 2);
  } else if (r.action === "model") {
    // `kiln model` (Kiln Phase Model Tiers AC-PICK-05; Kiln Preflight and Pull Request Models AC-SPLIT-02; Kiln Requirements Stages AC-MODEL-05): one target, the phase, a requirements stage, the Audits, Preflight or Pull request choice, and a choice or a return to the default.
    const phase = inputs.phase; const stage = inputs.stage; const choice = inputs.agent_id !== undefined || inputs.model !== undefined || inputs.effort !== undefined || inputs.parameters !== undefined || inputs.launchSpec !== undefined;
    if ([phase !== undefined, stage !== undefined, inputs.audits === true, inputs.preflight === true, inputs.pull_request === true, inputs.preflight_pr === true].filter(Boolean).length !== 1 || inputs.audits !== undefined && inputs.audits !== true || inputs.preflight !== undefined && inputs.preflight !== true || inputs.preflight_pr !== undefined && inputs.preflight_pr !== true || inputs.pull_request !== undefined && inputs.pull_request !== true || phase !== undefined && (typeof phase !== "string" || !/^[\w.-]{1,64}$/.test(phase))
      || stage !== undefined && (typeof stage !== "string" || !/^[\w.:#-]{1,200}$/.test(stage))) throw new ControlFailure("invalid_input", "Choose one target: --phase <id>, --stage <row key or id>, --audits, --preflight or --pull-request.", 2);
    if (inputs.remember !== undefined && (inputs.remember !== true || stage === undefined || inputs.use_default === true)) throw new ControlFailure("invalid_input", "--remember goes with --stage and a choice.", 2);
    if (choice === (inputs.use_default === true) || inputs.use_default !== undefined && inputs.use_default !== true) throw new ControlFailure("invalid_input", "Give --agent and --model, with --effort when needed, or --use-default.", 2);
    if (choice && !controlModelChoice(inputs)) throw new ControlFailure("invalid_input", "Give a supported agent and model. Cursor takes a quoted complete preset.", 2);
  } else if (r.action === "merge") {
    if (inputs.via !== undefined && !["browser", "command_line"].includes(inputs.via as string)) throw new ControlFailure("invalid_input", "Merge takes the entry point that pressed it: browser or command_line.", 2);
  } else if (r.action === "exit") {
    if (keys.some(k => k !== "via" && k !== "mode") || inputs.via !== undefined && !["browser", "command_line"].includes(inputs.via as string)) throw new ControlFailure("invalid_input", "Exit takes the entry point that pressed it: browser or command_line.", 2);
    // How the run exits (Kiln Home Status and Navigation AC-EXIT-08); none is the one Exit Kiln, which is what an older command line sends.
    if (inputs.mode !== undefined && !["after_current_step", "now", "nothing_working"].includes(inputs.mode as string)) throw new ControlFailure("invalid_input", "Exit's mode is after_current_step, now or nothing_working.", 2);
  } else if (r.action === "carry-on" || r.action === "run-audit-again") {
    // An audit run again takes one model choice, as `kiln model` does (Kiln Run It Again AC-AGAIN-03).
    if (r.action === "run-audit-again" && keys.some(k => k !== "message") && !controlModelChoice(inputs)) throw new ControlFailure("invalid_input", "Give a supported agent and model together. Cursor takes a quoted complete preset.", 2);
    // The reply is optional (AC-CARRY-05); when given it is a literal reply, as `kiln reply` takes.
    if (inputs.message !== undefined && (typeof inputs.message !== "string" || inputs.message.includes("\0") || inputs.message.trim().length > 4000)) throw new ControlFailure("invalid_input", "A literal reply of at most 4,000 characters is required.", 2);
    if (typeof inputs.message === "string") { if (inputs.message.trim()) inputs.message = inputs.message.trim(); else delete inputs.message; }
  } else if (r.action === "reply") {
    if (typeof inputs.message !== "string" || !inputs.message.trim() || inputs.message.includes("\0") || inputs.message.trim().length > 4000) throw new ControlFailure("invalid_input", "A nonempty literal reply of at most 4,000 characters is required.", 2);
    inputs.message = inputs.message.trim();
  } else if (keys.some(k => k !== "live_target" && k !== "reviewed_receipt_ids" && typeof inputs[k] !== "boolean") || r.action === "settings" && !keys.length || r.action === "outside-confirmation" && (typeof inputs.confirmed !== "boolean" || keys.length > 2)) throw new ControlFailure("invalid_input", "Specify boolean control values.", 2);
  return { command_id: r.command_id, execution_id: r.execution_id, status_token: r.status_token, action: r.action as Action, inputs: Object.fromEntries(keys.map(k => [k, inputs[k]])), ...(r.phase === undefined ? {} : { phase: r.phase as string }) };
}
function receiptPath(directory: string, execution: string, id: string): string { return join(directory, "controls", hash(execution), `${hash(id)}.json`); }
const ORIGINS: readonly string[] = ["browser", "command_line", "kiln", "unknown"];
const validHeldBy = (held: HeldBy) => !!held && typeof held.receipt_id === "string" && typeof held.command === "string" && ORIGINS.includes(held.origin) && (held.by === undefined || typeof held.by === "string") && Number.isFinite(Date.parse(held.accepted_at));
function validReceipt(r: Receipt | undefined): r is Receipt {
  const choice = r?.settings?.phases_run;
  const maximum = r?.settings?.at_most;
  const validPhasesRun = choice === "in_parallel"
    ? isParallelMaximum(maximum)
    : (choice === undefined || choice === "one_at_a_time") && maximum === undefined;
  return !!r && ["caller", "automatic"].includes(r.source) && typeof r.id === "string" && typeof r.target === "string"
    && ["accepted", "in_progress", "completed", "refused", "failed", "indeterminate"].includes(r.state)
    && ["intent", "applying", "dispatching", "settled"].includes(r.stage)
    && !!r.effects && ["not_applicable", "not_sent", "submitted", "delivered", "unknown"].includes(r.effects.reply)
    && ["not_started", "starting", "started", "resumed", "unknown"].includes(r.effects.session) && ["not_advanced", "advanced", "unknown"].includes(r.effects.plan)
    && Number.isFinite(Date.parse(r.accepted_at)) && Number.isFinite(Date.parse(r.updated_at))
    && (r.outcome === null || typeof r.outcome === "string") && (r.reason === null || typeof r.reason === "string")
    && (r.acknowledged_by === null || typeof r.acknowledged_by === "string")
    && (r.settings === undefined || validPhasesRun && typeof r.settings.keep_awake === "boolean" && typeof r.settings.resume_after_usage_limit === "boolean" && [r.settings.delivery_audit_loops, r.settings.test_audit_loops].every(v => v === undefined || Number.isSafeInteger(v)) && [r.settings.deliverable_review, r.settings.test_hardening, r.settings.refactor_pass].every(v => v === undefined || typeof v === "boolean") && ((r.settings as { after_last_test_audit_loop?: unknown }).after_last_test_audit_loop === undefined || typeof (r.settings as { after_last_test_audit_loop?: unknown }).after_last_test_audit_loop === "string"))
    && !!r.instruction && (r.instruction.action === "reply" ? r.reply_text === r.instruction.inputs?.message : r.instruction.action === "carry-on" || r.instruction.action === "run-audit-again" ? r.reply_text === null || foundComplete(r) && r.reply_text === r.instruction.inputs?.message : r.reply_text === null)
    && (r.message === undefined || r.instruction.action === "message" && validLiveTarget(r.live_target) && r.message.text === r.instruction.inputs.text && typeof r.message.uuid === "string" && !!r.message.uuid && ["submitting", "submitted", "received", "not_sent", "uncertain"].includes(r.message.delivery) && [r.message.writeStartedAt, r.message.writeCompletedAt, r.message.writeSettledAt, r.message.receivedAt, r.message.resultAt, r.message.reviewedAt].every(v => v === undefined || Number.isFinite(Date.parse(v))))
    && [r.session_id, r.phase_key, r.attempt_id, r.waiver_id, r.series_id].every(v => v === undefined || typeof v === "string")
    && (r.launch_try === undefined || Number.isSafeInteger(r.launch_try) && r.launch_try >= 1)
    && (r.resume_all === undefined || r.instruction.action === "resume-all" && [r.resume_all.phases, r.resume_all.released].every(list => Array.isArray(list) && list.every(one => typeof one === "string")) && Array.isArray(r.resume_all.refused) && r.resume_all.refused.every(one => !!one && [one.phase, one.code, one.reason].every(text => typeof text === "string")))
    && (r.starts_session === undefined || r.starts_session === true)
    && (r.origin === undefined || ["browser", "command_line", "kiln"].includes(r.origin))
    && (r.held_by === undefined || validHeldBy(r.held_by))
    && (r.releases === undefined || typeof r.releases === "string")
    && (r.released === undefined || Array.isArray(r.released) && r.released.every(id => typeof id === "string"))
    && (r.released_by === undefined || !!r.released_by && typeof r.released_by.receipt_id === "string" && ORIGINS.includes(r.released_by.origin) && Number.isFinite(Date.parse(r.released_by.at)))
    && (r.changes === undefined || Array.isArray(r.changes) && r.changes.every(c => !!c && typeof c.check === "string" && typeof c.subject === "string" && ["newly_failing", "newly_passing", "text_changed"].includes(c.change)));
}
function validateInternalInstruction(raw: unknown): Instruction {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ControlFailure("invalid_input", "A command object is required.", 2);
  const value = raw as Instruction;
  if (value.action === "continuation-grant") {
    const input = value.inputs;
    if (!input || Object.keys(input).sort().join() !== "authorization_revision,proposal_id,target" || typeof input.proposal_id !== "string" || !/^[a-f0-9]{64}$/.test(input.proposal_id) || !Number.isSafeInteger(input.authorization_revision) || !input.target || typeof input.target !== "object" || Array.isArray(input.target)) throw new ControlFailure("invalid_input", "Invalid continuation grant instruction.", 2);
    validateInstruction({ ...value, action: "continue", inputs: {} });
    return value;
  }
  if (value.action === "cancel-take-over") {
    // Cancel pause and keep going (Kiln Pause Now, "Cancel"): the exact live target and the take-over it withdraws.
    const input = value.inputs;
    if (!input || Object.keys(input).sort().join() !== "takeover_instruction_id,target" || typeof input.takeover_instruction_id !== "string" || !/^[\w.-]{1,128}$/.test(input.takeover_instruction_id) || !validLiveTarget(input.target)) throw new ControlFailure("invalid_input", "Supply the exact live target and the Pause now instruction to cancel.", 2);
    input.target = canonicalLiveTarget(input.target);
    validateInstruction({ ...value, action: "continue", inputs: {} });
    return value;
  }
  if (value.action === "pause-run" || value.action === "cancel-pause-run") {
    // The run's Pause now and its Cancel (Kiln Parallel Phases, "The run"): browser only, carrying the live targets the page saw.
    const input = value.inputs;
    const targets = input?.targets;
    if (!input || Object.keys(input).sort().join() !== (value.action === "pause-run" ? "targets" : "run_instruction_id,targets") || !Array.isArray(targets) || targets.length > 3 || !targets.every(validLiveTarget) || value.action === "cancel-pause-run" && (typeof input.run_instruction_id !== "string" || !/^[\w.-]{1,128}$/.test(input.run_instruction_id))) throw new ControlFailure("invalid_input", "Supply the live targets the page saw, and for a cancel the run's Pause now instruction.", 2);
    input.targets = targets.map(target => canonicalLiveTarget(target as import("../live/target.js").LiveTarget));
    validateInstruction({ ...value, action: "continue", inputs: {} });
    return value;
  }
  if (value.action === "resume-all") {
    // Resume them all (Kiln Follow Your Run UI, "Resume Them All"): browser only, naming the run's Pause now whose phases go on.
    const input = value.inputs;
    if (!input || Object.keys(input).join() !== "pause_instruction_id" || typeof input.pause_instruction_id !== "string" || !/^[\w.-]{1,128}$/.test(input.pause_instruction_id)) throw new ControlFailure("invalid_input", "Supply the run's Pause now instruction whose phases go on.", 2);
    validateInstruction({ ...value, action: "continue", inputs: {} });
    return value;
  }
  if (value.action === "folder-setup-start") {
    // Start on the Folder missing page (missing worktree recovery, "Interfaces"): the page's facts and preview identities, the start and the draft fields.
    const input = value.inputs;
    if (!input || Object.keys(input).sort().join() !== "facts_id,fields,preview_id,start" || typeof input.facts_id !== "string" || !/^[a-f0-9]{64}$/.test(input.facts_id) || typeof input.preview_id !== "string" || !/^[a-f0-9]{64}$/.test(input.preview_id) || !["base", "branch"].includes(input.start as string) || !input.fields || typeof input.fields !== "object" || Array.isArray(input.fields)) throw new ControlFailure("invalid_input", "Invalid Folder missing start instruction.", 2);
    validateInstruction({ ...value, action: "continue", inputs: {} });
    return value;
  }
  if (value.action === "continuation-accept") {
    // An acceptance may say it came from the command line, or that Kiln accepts after its push of the plan (Kiln After Delivery AC-BACK-05).
    // The command line may name where to start, and then the offer it was shown is optional (Kiln Pick Up Work Built by Hand AC-PICKUP-07).
    const input = value.inputs;
    const valid: Record<string, (one: unknown) => boolean> = {
      proposal_id: one => typeof one === "string" && /^[a-f0-9]{64}$/.test(one), via: one => one === "command_line", plan_push: one => typeof one === "string" && /^plan-push-[\w.-]{1,128}$/.test(one),
      branch: one => typeof one === "string" && one.length > 0 && one.length <= 1024 && !/[ \p{Cc}]/u.test(one), new_from_base: one => one === true,
    };
    const chosen = !!input && (input.branch !== undefined || input.new_from_base !== undefined);
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.entries(input).some(([name, one]) => !Object.hasOwn(valid, name) || !valid[name]!(one)) || input.proposal_id === undefined && !chosen || input.branch !== undefined && input.new_from_base !== undefined || chosen && input.plan_push !== undefined) throw new ControlFailure("invalid_input", "Invalid internal continuation instruction.", 2);
    validateInstruction({ ...value, action: "continue", inputs: {} });
    return value;
  }
  if (!INTERNAL_ACTIONS.includes(value.action as typeof INTERNAL_ACTIONS[number]) || !value.inputs || Object.keys(value.inputs).join() !== "acceptance_id" || typeof value.inputs.acceptance_id !== "string" || !/^[\w.-]{1,128}$/.test(value.inputs.acceptance_id)) throw new ControlFailure("invalid_input", "Invalid internal continuation instruction.", 2);
  validateInstruction({ ...value, action: "continue", inputs: {} });
  return value;
}
function validateSavedInstruction(raw: Instruction): Instruction { return INTERNAL_ACTIONS.includes(raw.action as typeof INTERNAL_ACTIONS[number]) ? validateInternalInstruction(raw) : validateInstruction(raw, true); }
function indexedReceipt(directory: string, id: string): Receipt | undefined {
  if (!/^[\w.-]{1,128}$/.test(id)) throw new ControlFailure("invalid_input", "Invalid command ID.", 2);
  const path = join(directory, "control-index", `${hash(id)}.json`);
  if (!existsSync(path)) return undefined;
  const link = privateJson<{ version: number; execution_id: string; command_id: string }>(dirname(dirname(directory)), path);
  if (link.version !== 1 || link.command_id !== id || typeof link.execution_id !== "string" || !link.execution_id) throw new ControlFailure("state_unavailable", "Invalid command identity index.");
  const saved = privateJson<{ checksum: string; receipt: Receipt }>(dirname(dirname(directory)), receiptPath(directory, link.execution_id, id));
  const r = saved.receipt;
  if (!validReceipt(r) || r.version !== 1 || r.command_id !== id || r.execution_id !== link.execution_id || r.instruction.command_id !== id || r.instruction.execution_id !== link.execution_id || !Number.isSafeInteger(r.sequence) || r.sequence < 1 || saved.checksum !== hash(r) || r.digest !== hash(validateSavedInstruction(structuredClone(r.instruction)))) throw new ControlFailure("state_unavailable", "Indexed command receipt is damaged.");
  return r;
}
export function readReceipts(directory: string, executions?: string[]): Receipt[] {
  const base = join(directory, "controls"); if (!existsSync(base)) return [];
  checkedPath(dirname(dirname(directory)), base);
  const all: Receipt[] = []; const deadline = Date.now() + 5000;
  for (const execution of executions ? [...new Set(executions.map(hash))].filter(id => existsSync(join(base, id))) : readdirSync(base)) {
    if (!/^[a-f0-9]{64}$/.test(execution)) throw new ControlFailure("state_unavailable", "Malformed control journal directory.");
    checkedPath(dirname(dirname(directory)), join(base, execution));
    for (const file of readdirSync(join(base, execution))) {
      if (file.endsWith(".tmp")) continue;
      if (Date.now() > deadline) throw new ControlFailure("state_unavailable", "Control journal scan deadline exceeded.");
      const saved = privateJson<{ checksum: string; receipt: Receipt }>(dirname(dirname(directory)), join(base, execution, file));
      const r = saved.receipt;
      if (!validReceipt(r) || r.version !== 1 || saved.checksum !== hash(r) || !Number.isSafeInteger(r.sequence) || r.sequence < 1 || file !== `${hash(r.command_id)}.json` || execution !== hash(r.execution_id) || r.instruction.command_id !== r.command_id || r.instruction.execution_id !== r.execution_id || r.digest !== hash(validateSavedInstruction(structuredClone(r.instruction)))) throw new ControlFailure("state_unavailable", "Control journal integrity or version is invalid; no effects authorized.");
      all.push(r);
    }
  }
  if (new Set(all.map(r => r.command_id)).size !== all.length) throw new ControlFailure("state_unavailable", "Conflicting durable command identities.");
  return all.sort((a, b) => a.sequence - b.sequence);
}
export function receiptResult(canonical: string, r: Receipt, state: string, query = false, markComplete?: Record<string, unknown>): Result {
  // A retried Mark complete whose rerun could not finish reports it as an error (exit 4); a receipt query stays a successful read.
  const unavailable = !query && ["waive-and-advance", "locate-repository", "stop-waiting", "settings"].includes(r.instruction.action) && r.state === "failed" && r.outcome === "check_unavailable";
  const errors = !query && (r.state === "refused" || r.state === "failed" && r.instruction.action === "settings" && r.instruction.inputs.repository && r.outcome !== "check_unavailable") ? [errorFact(r.outcome!, r.reason!, ["kiln", "status", canonical, "--json"])] : !query && r.state === "indeterminate" ? [errorFact("operation_indeterminate", r.reason ?? "Inspect the saved operation before issuing another instruction.", ["kiln", "command-status", canonical, "--command-id", r.command_id, "--json"])] : unavailable ? [errorFact("check_unavailable", r.reason ?? "The completion check could not finish.", ["kiln", "status", canonical, "--json"])] : [];
  // Canonical inputs and their digest stay private. Ordinary reply text is intentionally retrievable.
  const operation: Partial<Receipt> & { action?: JournalAction } = { ...r, action: r.instruction.action }; delete operation.instruction; delete operation.digest; delete operation.series_id; delete operation.launch_try;
  return result({ prd_path: canonical, execution_id: r.execution_id, command_id: r.command_id, operation, ...(r.held_by ? { held_by: r.held_by } : {}), ...(r.released ? { released: r.released } : {}), ...(r.message ? { message_receipt: messageReceiptLabel(r.message.delivery, r.message.agent) } : {}), ...(markComplete ? { mark_complete: markComplete } : {}), run_state: state }, errors);
}
export function lookupReceipt(directory: string, id: string): Receipt {
  if (!/^[\w.-]{1,128}$/.test(id)) throw new ControlFailure("invalid_input", "Invalid command ID.", 2);
  const r = indexedReceipt(directory, id) ?? readReceipts(directory).find(r => r.command_id === id);
  if (!r) throw new ControlFailure("command_not_found", "No saved instruction has this command ID.", 2);
  return r;
}
export class CommandJournal {
  private receipts: Receipt[];
  private applying: Receipt | undefined;
  /** Instructions whose launch failed and waits to be made again: under way, and holding nothing up meanwhile (Kiln Run It Again, "The series"). */
  private deferred = new Set<Receipt>();
  private workers = new Map<string, Promise<void>>();
  private automaticDispatch: Receipt | undefined;
  private indexed = false;
  private sequence = 0;
  fault: string | undefined;
  constructor(readonly directory: string, readonly canonical: string, private host: ControlHost) {
    const scope = host.journalScope?.();
    this.indexed = !!scope;
    if (scope && !existsSync(join(directory, "control-index"))) throw new ControlFailure("state_unavailable", "The execution command index is unavailable.");
    this.receipts = readReceipts(directory, scope ? [scope.execution] : undefined);
    if (scope) {
      const cursor = privateJson<{ version: number; sequence: number }>(dirname(dirname(directory)), join(directory, "control-index", "sequence.json"));
      if (cursor.version !== 1 || !Number.isSafeInteger(cursor.sequence) || cursor.sequence < 0) throw new ControlFailure("state_unavailable", "The command sequence cursor is damaged.");
      this.sequence = cursor.sequence;
    }
    for (const id of scope?.commandIds ?? []) {
      const r = indexedReceipt(directory, id);
      if (!r) throw new ControlFailure("state_unavailable", "The originating continuation receipt is unavailable.");
      if (!this.receipts.some(one => one.command_id === id)) this.receipts.push(r);
    }
    for (const r of this.receipts.filter(pending)) this.reconcileOne(r);
  }
  all(): readonly Receipt[] { return this.receipts; }
  private find(id: string): Receipt | undefined {
    const found = this.receipts.find(r => r.command_id === id);
    if (found || !this.indexed) return found;
    const r = indexedReceipt(this.directory, id);
    if (r) this.receipts.push(r);
    return r;
  }
  has(id: string): boolean { return !!this.find(id); }
  /** Build direct identity lookups before the first execution rotates; not another journal. */
  enableExecutionIndex(): void {
    try { for (const r of this.receipts) this.index(r); this.sequence = Math.max(this.sequence, ...this.receipts.map(r => r.sequence)); this.saveSequence(); this.indexed = true; }
    catch { this.fault = "The command identity index could not be saved. Restart before changing work."; throw new ControlFailure("state_unavailable", this.fault); }
  }
  rotateExecution(execution: string, operationId: string): void { this.receipts = this.receipts.filter(r => r.execution_id === execution || r.id === operationId); }
  private index(r: Receipt): void { writeDurableMetadata(join(this.directory, "control-index", `${hash(r.command_id)}.json`), { version: 1, execution_id: r.execution_id, command_id: r.command_id }); }
  private saveSequence(): void {
    const directory = join(this.directory, "control-index");
    if (existsSync(directory)) checkedPath(dirname(dirname(this.directory)), directory);
    const path = join(directory, "sequence.json");
    if (existsSync(path)) checkedPath(dirname(dirname(this.directory)), path);
    writeDurableMetadata(path, { version: 1, sequence: this.sequence });
  }
  /** An instruction left unsettled that nothing here is carrying out. */
  unowned(r: Receipt): boolean { return pending(r) && r !== this.applying && !this.deferred.has(r) && !r.message; }
  get blocked(): boolean { return !!this.fault || this.receipts.some(r => this.unowned(r)); }
  get busy(): boolean { return !!this.applying || this.blocked; }
  get active(): Receipt | undefined { return this.applying; }
  /** Whether the journal is being written, or can't be: what Exit Kiln waits for, since an instruction that is only held never keeps a run open (Kiln Run It Again AC-HOLD-02). */
  get writing(): boolean { return !!this.applying || !!this.fault; }
  /** The instructions Kiln can't tell the result of, oldest first. A journal that can't be read or written names none. */
  get held(): Receipt[] { return this.fault ? [] : this.receipts.filter(r => this.unowned(r)).sort((a, b) => a.sequence - b.sequence); }
  /** Why every other instruction is refused while one is held, and which one that is; undefined while none is, or while the journal is busy with something else. */
  get heldBack(): { reason: string; held_by: HeldBy } | undefined {
    if (this.writing || !this.held.length) return undefined;
    const { receipt, behind } = this.host.holding?.() ?? { receipt: this.held[0]! };
    return { reason: heldRefusal(receipt, behind), held_by: heldBy(receipt) };
  }
  /**
   * Settles a held instruction as not finished, on another's word. What it did before Kiln lost
   * track of it stays unknown, and nothing it did is undone.
   */
  release(id: string, by: Receipt): boolean {
    const r = this.receipts.find(one => one.id === id);
    if (!r || !this.unowned(r)) return false;
    r.state = "failed"; r.outcome = "not_finished"; r.stage = "settled";
    r.reason = "Kiln stopped waiting for this instruction without learning whether it finished. Nothing it did was undone, and Kiln doesn't do it again.";
    r.released_by = { receipt_id: by.id, origin: originOf(by), at: new Date().toISOString() };
    this.save(r);
    return true;
  }
  /** Settles a `stop-waiting` a stopped Kiln left part-way, once what it was to release is released. */
  settleRelease(operationId: string, answer: { ok: true } | { ok: false; reason: string }): void {
    const r = this.receipts.find(one => one.id === operationId);
    if (!r) return;
    r.stage = "settled"; r.released = r.releases === undefined ? [] : [r.releases];
    r.state = answer.ok ? "completed" : "failed"; r.outcome = answer.ok ? "stopped_waiting" : "check_unavailable"; r.reason = answer.ok ? null : answer.reason;
    this.save(r);
  }
  unsent(target: string): Receipt[] { return this.receipts.filter(r => r.execution_id === this.host.execution() && r.target === target && r.outcome === "phase_already_complete" && r.reply_text !== null && !r.acknowledged_by); }
  private save(r: Receipt): void {
    r.updated_at = new Date().toISOString();
    try {
      const path = receiptPath(this.directory, r.execution_id, r.command_id);
      let parent = dirname(path); while (!existsSync(parent)) parent = dirname(parent);
      checkedPath(dirname(dirname(this.directory)), parent);
      if (existsSync(path)) checkedPath(dirname(dirname(this.directory)), path);
      writeDurableMetadata(path, { checksum: hash(r), receipt: r });
      if (this.indexed) this.index(r);
    }
    catch { this.fault = "A durable control write failed. Restart to reconcile before changing work."; throw new ControlFailure("state_unavailable", this.fault); }
  }
  private reconcileOne(r: Receipt): void {
    const known = this.host.reconcile(r);
    if (known) {
      Object.assign(r, known);
      keepUnsentCarryOnReply(r);
      // A Mark complete proven applied after a restart advanced the plan when its outcome does (waivers "Command line").
      if (r.instruction.action === "waive-and-advance" && r.state === "completed" && WAIVE_ADVANCING_OUTCOMES.includes(r.outcome ?? "")) r.effects.plan = "advanced";
      if (r.effects.plan === "advanced" && r.instruction.inputs.without_sending_reply === true) {
        for (const prior of this.unsent(r.target)) { prior.acknowledged_by = r.id; this.save(prior); }
      }
      this.save(r); return;
    }
    if (r.stage === "intent") { r.state = "failed"; r.outcome = "not_applied"; r.reason = "Controller stopped before applying this instruction."; }
    else if (this.host.awaitsSession?.(r)) return;
    else { r.state = "indeterminate"; uncertainEffects(r); r.reason = "Controller stopped during an effect. Reconcile the recorded attempt; this instruction will not be dispatched again."; }
    this.save(r);
  }
  /** Settles what the saved sessions, once looked at, say of each instruction left unsettled. */
  reconcileUnsettled(): void { for (const r of this.receipts.filter(r => this.unowned(r))) this.reconcileOne(r); }
  /** Automatic launches share durable ownership with browser and CLI instructions. */
  beginAutomatic(eventId: string, phase?: string): Receipt {
    if (this.busy) throw new ControlFailure("operation_indeterminate", "An unresolved instruction prevents automatic dispatch.");
    const view = this.host.view(phase); const at = new Date().toISOString();
    let commandId = `auto-${hash(eventId)}`;
    for (const prior of this.receipts) {
      if (prior.command_id !== commandId) continue;
      if (prior.state !== "failed" || prior.outcome !== "spending_not_started" && prior.session_id !== undefined || prior.effects.session !== "not_started") throw new ControlFailure("operation_indeterminate", "This automatic attempt already has a receipt; it cannot be dispatched twice.");
      // A spending check before the provider attempt, or a Kiln that stopped before it, left the same conversation and run number.
      commandId = `auto-${hash(prior.id)}`;
    }
    const instruction: Instruction = { command_id: commandId, execution_id: this.host.execution(), status_token: view.token, action: "resume", inputs: {}, ...(phase === undefined ? {} : { phase }) };
    const receipt: Receipt = { source: "automatic", origin: "kiln", version: 1, sequence: this.nextSequence(), id: randomUUID(), command_id: instruction.command_id, execution_id: instruction.execution_id, digest: hash(instruction), instruction, target: view.target, accepted_at: at, updated_at: at, state: "in_progress", stage: "applying", outcome: null, reason: null, effects: { reply: "not_applicable", session: "not_started", plan: "not_advanced" }, reply_text: null, acknowledged_by: null };
    this.save(receipt); this.receipts.push(receipt); this.applying = receipt; this.automaticDispatch = receipt;
    return receipt;
  }
  finishAutomatic(receipt: Receipt): void {
    if (this.automaticDispatch !== receipt) return;
    receipt.state = receipt.effects.session === "resumed" ? "completed" : receipt.effects.session === "not_started" || receipt.outcome === "dispatch_unconfirmed" ? "failed" : "indeterminate";
    const failedOutcome = receipt.outcome === "spending_not_started" || receipt.outcome === "dispatch_unconfirmed" ? receipt.outcome : "dispatch_not_started";
    receipt.outcome = receipt.state === "completed" ? "session_resumed" : receipt.state === "failed" ? failedOutcome : null;
    receipt.stage = receipt.state === "indeterminate" ? "dispatching" : "settled";
    try { this.save(receipt); } finally { this.automaticDispatch = undefined; this.applying = undefined; }
  }
  private nextSequence(): number {
    this.sequence = this.receipts.reduce((max, r) => Math.max(max, r.sequence), this.sequence) + 1;
    if (!Number.isSafeInteger(this.sequence)) throw new ControlFailure("state_unavailable", "The command sequence limit was reached.");
    if (this.indexed) {
      try { this.saveSequence(); }
      catch { this.fault = "The command sequence could not be saved. Restart before changing work."; throw new ControlFailure("state_unavailable", this.fault); }
    }
    return this.sequence;
  }
  lookup(id: string, query = true): Result {
    const r = this.find(id);
    if (!r) throw new ControlFailure("command_not_found", "No saved instruction has this command ID.", 2);
    if (this.unowned(r)) this.reconcileOne(r);
    return receiptResult(this.canonical, r, this.host.runState(), query, this.markCompleteFor(r));
  }
  /**
   * A recheck that settled as `completion_checks_failed`, or that couldn't finish and can be gone on
   * past (Kiln Follow Your Run UI AC-WAIVE-01), carries its stop's Mark complete preview, with a `next_argv` repeating it as `kiln waive-and-advance --confirm` (AC-WAIVE-05). Read from
   * the current offer, so a stop that has moved on says why it is no longer offered.
   */
  private markCompleteFor(r: Receipt): Record<string, unknown> | undefined {
    const unfinished = r.state === "failed" && r.outcome === "check_unavailable";
    if (!RECHECKS.includes(r.instruction.action) || !unfinished && (r.state !== "completed" || r.outcome !== "completion_checks_failed") || !this.host.markCompleteOffer) return undefined;
    const phase = instructionPhase(r.instruction);
    const view = this.host.view(phase);
    const earlier = r.execution_id !== this.host.execution();
    if (unfinished && (earlier || !sameActivity(r.target, view.target) || !this.host.markCompleteOffer(phase).offered)) return undefined;
    if (earlier) return { offered: false, reason: "This check belongs to an earlier execution." };
    if (!sameActivity(r.target, view.target)) return { offered: false, reason: "The stop this check ran on has changed. Refresh status." };
    return markCompletePreview(this.host.markCompleteOffer(phase), this.canonical, view.token, r.instruction.inputs.without_sending_reply === true, phase);
  }
  submit(raw: unknown, source: Receipt["source"] = "caller", matchStatusToken = false, origin?: InstructionOrigin): Result {
    return this.submitValidated(validateInstruction(raw), source, matchStatusToken, origin);
  }
  /** Live internal instructions are admitted on their exact live target rather than the status token, as take-over is. */
  submitInternal(raw: unknown, matchStatusToken = true, origin?: InstructionOrigin): Result { return this.submitValidated(validateInternalInstruction(raw), "caller", matchStatusToken, origin); }
  private submitValidated(instruction: Instruction, source: Receipt["source"], matchStatusToken: boolean, origin: InstructionOrigin | undefined): Result {
    const digest = hash(instruction);
    const old = this.find(instruction.command_id);
    if (old) {
      if (old.digest !== digest) throw new ControlFailure("command_id_conflict", "Command ID already belongs to different inputs. Do not reuse it for a new instruction.", 2);
      if (this.unowned(old)) this.reconcileOne(old);
      return receiptResult(this.canonical, old, this.host.runState(), false, this.markCompleteFor(old));
    }
    const internal = INTERNAL_ACTIONS.includes(instruction.action as typeof INTERNAL_ACTIONS[number]) ? this.host.internalControl?.(instruction) : undefined;
    if (internal?.alreadyApplied) {
      const at = new Date().toISOString(); const view = this.host.view(instructionPhase(instruction));
      const r: Receipt = { source, ...(origin ? { origin } : {}), version: 1, sequence: this.nextSequence(), id: randomUUID(), command_id: instruction.command_id, execution_id: instruction.execution_id, digest, instruction, target: view.target, accepted_at: at, updated_at: at, state: "completed", stage: "settled", outcome: "continuation_replayed", reason: null, effects: { reply: "not_applicable", session: "not_started", plan: "not_advanced" }, reply_text: null, acknowledged_by: null };
      this.save(r); this.receipts.push(r); return receiptResult(this.canonical, r, this.host.runState());
    }
    this.reconcileUnsettled();
    const phase = instructionPhase(instruction);
    const view = this.host.view(phase);
    const control = INTERNAL_ACTIONS.includes(instruction.action as typeof INTERNAL_ACTIONS[number]) ? this.host.internalControl?.(instruction) ?? { available: false, reason: "Internal control unavailable." } : view.controls.find(c => c.name === instruction.action)!;
    const exitModes = instruction.action === "exit" && "modes" in control ? control.modes : undefined;
    const unsent = this.unsent(view.target);
    const waive = instruction.action === "waive-and-advance";
    const offer = waive ? this.host.markCompleteOffer?.(phase) : undefined;
    const unnamed = this.host.phaseRequired?.(instruction);
    const releasing = instruction.action === "stop-waiting";
    // One Kiln can't tell the result of holds back every other, apart from the run's exit and the instruction that releases it.
    const held = releasing || PAST_A_HELD_ONE.has(instruction.action) ? undefined : this.heldBack;
    const releases = releasing ? this.host.releasable?.() : undefined;
    const refusal = this.writing || this.host.reserved?.() ? ["busy", "Another accepted instruction owns control; inspect its receipt."] : held ? ["busy", held.reason]
      : releasing && !releases && instruction.execution_id === this.host.execution() ? ["control_unavailable", control.reason ?? "No instruction is waiting to be released."] : unnamed !== undefined ? ["phase_required", unnamed] : instruction.execution_id !== this.host.execution() || (instruction.action === "feedback" && !instruction.inputs.start_build ? instruction.status_token.split(":")[0] !== this.host.execution() : matchStatusToken && instruction.status_token !== view.token || (["pause-run", "cancel-pause-run", "resume-all"].includes(instruction.action) ? false : ["take-over", "cancel-take-over", "message", "message-review"].includes(instruction.action) || instruction.inputs.live_target ? !sameLiveTarget((instruction.inputs.live_target ?? instruction.inputs.target) as import("../live/target.js").LiveTarget, (JSON.parse(view.target) as { live?: import("../live/target.js").LiveTarget }).live) : instruction.status_token !== view.token)) ? ["stale_status_token", "The observed execution or control state changed. Refresh status."]
      : waive && offer && !offer.offered ? ["mark_complete_not_offered", offer.reason]
      : waive && offer?.offered && offer.checkRunId !== instruction.inputs.check_run_id ? ["stale_check_run", "The checks have run again since this was offered. Refresh status, then choose again."]
      : !control.available && !this.host.admits?.(instruction) ? [waive && !offer ? "mark_complete_not_offered" : "control_unavailable", instruction.action === "locate-repository" ? this.host.admission?.(instruction) ?? control.reason! : control.reason!]
      // A mode that doesn't fit now is refused at once, never accepted and failed later (Kiln Home Status and Navigation AC-CLI-01).
      : exitModes && !exitModes.includes((instruction.inputs.mode ?? "nothing_working") as ExitMode) ? ["exit_unavailable", exitModeRefusal((instruction.inputs.mode ?? "nothing_working") as ExitMode, exitModes)]
      : this.host.admission?.(instruction) !== undefined ? ["control_unavailable", this.host.admission(instruction)!]
      : (instruction.action === "verify-and-advance" || waive) && unsent.length && instruction.inputs.without_sending_reply !== true ? ["unsent_reply_acknowledgement_required", "A preserved reply was not sent. Explicitly acknowledge it before advancing."] : null;
    if (refusal?.[0] === "stale_status_token") refusal[1] = this.host.staleReason?.(instruction) ?? refusal[1]!;
    const at = new Date().toISOString();
    const r: Receipt = { ...(instruction.action === "message" ? { live_target: instruction.inputs.target as import("../live/target.js").LiveTarget, message: { text: instruction.inputs.text as string, uuid: randomUUID(), delivery: refusal ? "not_sent" as const : "submitting" as const } } : {}), source, ...(origin ? { origin } : {}), ...(held ? { held_by: held.held_by } : {}), ...(releases ? { releases: releases.id } : {}), version: 1, sequence: this.nextSequence(), id: randomUUID(), command_id: instruction.command_id, execution_id: instruction.execution_id, digest, instruction, target: view.target, accepted_at: at, updated_at: at,
      state: refusal ? "refused" : "accepted", outcome: refusal?.[0] ?? null, reason: refusal?.[1] ?? null, effects: { ...(instruction.action === "message" ? { message: "not_sent" as const } : {}), reply: instruction.action === "reply" ? "not_sent" : "not_applicable", session: "not_started", plan: "not_advanced" }, reply_text: instruction.action === "reply" ? String(instruction.inputs.message) : null, acknowledged_by: null, stage: "intent" };
    this.save(r); this.receipts.push(r);
    if (refusal?.[0] === "control_unavailable" && (instruction.action === "resume" || instruction.action === "reply")) this.host.resumeRefused?.(phase);
    if (!refusal) {
      this.applying = r;
      this.workers.set(r.command_id, this.execute(r, unsent).finally(() => { this.workers.delete(r.command_id); this.host.changed(); }));
    }
    this.host.changed();
    return receiptResult(this.canonical, r, this.host.runState());
  }
  private async execute(r: Receipt, unsent: Receipt[]): Promise<void> {
    try {
      r.state = "in_progress"; r.stage = "applying"; this.save(r);
      const answer = await this.host.apply(r.instruction.action, r.instruction.inputs, r);
      if (answer.waiver_id !== undefined) r.waiver_id = answer.waiver_id;
      if (answer.changes !== undefined) r.changes = answer.changes;
      if (answer.released !== undefined) r.released = answer.released;
      if (!answer.ok) { r.state = "failed"; r.outcome = answer.code ?? "control_unavailable"; r.reason = answer.reason ?? "The existing control refused the action."; }
      else {
        r.state = r.message?.delivery === "uncertain" ? "indeterminate" : "completed"; r.outcome = answer.outcome ?? "completed";
        if ((r.instruction.action === "waive-and-advance" || r.instruction.action === "locate-repository") && answer.reason !== undefined) r.reason = answer.reason;
        if (answer.located !== undefined) r.located = answer.located;
        keepUnsentCarryOnReply(r);
        if (r.outcome === "advanced" || r.outcome === "located_phase_starting" || r.instruction.action === "waive-and-advance" && WAIVE_ADVANCING_OUTCOMES.includes(r.outcome)) {
          r.effects.plan = "advanced";
          for (const prior of unsent) { prior.acknowledged_by = r.id; this.save(prior); }
        }
      }
      r.stage = "settled"; this.save(r);
    } catch (e) {
      r.state = "indeterminate"; r.reason = e instanceof ControlFailure ? e.message : "An effect could not be durably settled. Reconcile before another instruction.";
      uncertainEffects(r);
      try { this.save(r); } catch { /* fault retains the pending durable intent and blocks all dispatch */ }
    } finally {
      this.deferred.delete(r);
      if (this.applying === r) this.applying = undefined;
    }
  }
  /** Gives up control while an instruction's launch waits to be made again; the instruction stays under way. */
  defer(r: Receipt): void { if (this.applying === r) { this.deferred.add(r); this.applying = undefined; } }
  /** Takes control back for an instruction's next launch; false while another instruction has it. */
  resumeDeferred(r: Receipt): boolean {
    if (!this.deferred.has(r)) return this.applying === r;
    if (this.busy) return false;
    this.deferred.delete(r); this.applying = r;
    return true;
  }
  recordDelivery(id: string): void {
    const r = this.receipts.find(r => r.command_id === id)!;
    r.effects.reply = "delivered"; r.effects.session = "resumed"; r.state = "completed"; r.outcome = "session_resumed"; r.stage = "settled"; r.reason = null; this.save(r); this.host.changed();
  }
  checkpoint(receipt: Receipt): void { this.save(receipt); }
  /**
   * Resolves once every accepted instruction has settled, or the one named: another phase's launch
   * may take its time to be made again (Kiln Run It Again, "Settling").
   */
  async settled(commandId?: string): Promise<void> { await (commandId === undefined ? Promise.all(this.workers.values()) : this.workers.get(commandId)); }
}

/** Whether two control targets name the same activity of the same execution (a recheck keeps its stop). */
function sameActivity(a: string, b: string): boolean {
  try {
    const key = (value: unknown) => { const t = value as { execution?: string; executionId?: string; key?: string; phaseKey?: string } | null; return t && JSON.stringify([t.execution ?? t.executionId, t.key ?? t.phaseKey]); };
    const left = key(JSON.parse(a)); return !!left && left === key(JSON.parse(b));
  } catch { return false; }
}
