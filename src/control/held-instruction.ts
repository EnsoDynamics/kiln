/**
 * An instruction Kiln can't tell the result of, in a person's words: what it was, where it came
 * from and when (Kiln Run It Again, "What is held").
 */
import type { Instruction, Receipt } from "./commands.js";

/** Where an instruction was given: this run's page, the command line, or Kiln by itself. It says who asked and gives no authority. */
export type InstructionOrigin = "browser" | "command_line" | "kiln";
/** The instruction a refused one is held back by, as every `busy` refusal carries it. */
export interface HeldBy { receipt_id: string; command: string; origin: InstructionOrigin | "unknown"; by?: string; accepted_at: string }

/** An instruction saved before Kiln recorded where each came from says so only if its own inputs do. */
export function originOf(receipt: Receipt): HeldBy["origin"] {
  if (receipt.origin) return receipt.origin;
  const via = receipt.instruction.inputs.via;
  return via === "browser" || via === "command_line" ? via : "unknown";
}

/**
 * The facts of a held instruction. `by` is the name a Mark complete was given with.
 *
 *   heldBy(receipt)  // { receipt_id: "0f1c…", command: "model", origin: "command_line", accepted_at: "2026-12-22T17:04:00.000Z" }
 */
export function heldBy(receipt: Receipt): HeldBy {
  const { by } = receipt.instruction.inputs;
  return { receipt_id: receipt.id, command: receipt.instruction.action, origin: originOf(receipt), ...(typeof by === "string" ? { by } : {}), accepted_at: receipt.accepted_at };
}

/** An instruction as the page names it, and what a person looks for to see whether it was done. */
export interface InstructionWords { label: string; whether: string }

function modelWords(inputs: Record<string, unknown>): InstructionWords {
  const named = inputs.audits === true ? "Audits" : inputs.preflight === true || inputs.preflight_pr === true ? "Preflight" : inputs.pull_request === true ? "Pull request" : undefined;
  if (named) return { label: `Change the ${named} model`, whether: `the ${named} model changed` };
  if (typeof inputs.phase === "string") return { label: `Change Phase ${inputs.phase}’s model`, whether: `Phase ${inputs.phase}’s model changed` };
  return { label: "Change a requirements stage’s model", whether: "the stage’s model changed" };
}

/** The audit a receipt's saved target was about, as its page's button names it. */
function auditIn(target: string | undefined): string {
  const kind = target?.startsWith("{") ? (JSON.parse(target) as { audit?: { kind?: string } }).audit?.kind : undefined;
  return kind === "delivery_audit" ? "delivery audit" : kind === "test_audit" ? "test audit" : "audit";
}

/**
 * `target` is the receipt's, which names the audit a Run again was pressed for.
 *
 *   instructionWords({ action: "model", inputs: { audits: true, use_default: true } })
 *   // { label: "Change the Audits model", whether: "the Audits model changed" }
 */
export function instructionWords({ action, inputs, phase }: Pick<Instruction, "action" | "inputs" | "phase">, target?: string): InstructionWords {
  const step = phase !== undefined && /^\d/.test(phase) ? ` for Phase ${phase}` : "";
  const session = "a session started";
  switch (action) {
    case "model": return modelWords(inputs);
    case "settings": return { label: "Change this run’s settings", whether: "the settings changed" };
    case "waive-and-advance": return { label: `Mark complete${step}`, whether: "the step was marked complete" };
    case "reply": return { label: `Send a reply${step}`, whether: "the reply was sent" };
    case "resume": return { label: `Resume${step}`, whether: session };
    case "resume-all": return { label: "Resume every paused phase", whether: "the phases went on" };
    case "carry-on": return { label: `Carry on in a new session${step}`, whether: session };
    case "start-again": return { label: `Start again${step}`, whether: session };
    case "run-audit-again": return { label: `Run the ${auditIn(target)} again`, whether: session };
    case "check-again": return { label: `Check again${step}`, whether: "the step passed its check" };
    case "verify-and-advance": return { label: `Check and go on${step}`, whether: "the step passed its check" };
    case "continue": return { label: "Start the next step", whether: "the run went on" };
    case "start-build": return { label: "Start the build", whether: "the build started" };
    case "feedback": return { label: "Send feedback", whether: "the feedback was saved" };
    case "request-pause": return { label: "Pause after this step", whether: "a pause was requested" };
    case "cancel-pause": return { label: "Cancel the pause", whether: "the pause was cancelled" };
    case "take-over": return { label: `Pause now${step}`, whether: "the session was paused" };
    case "pause-run": return { label: "Pause now", whether: "the sessions were paused" };
    case "cancel-take-over": case "cancel-pause-run": return { label: "Cancel pause and keep going", whether: "the pause was cancelled" };
    case "locate-repository": return { label: "Tell Kiln where a repository is", whether: "the folder was saved" };
    case "merge": return { label: "Merge with the agent", whether: "the merge started" };
    case "message": return { label: "Send message", whether: "the message was sent" };
    case "message-review": return { label: "Acknowledge a message", whether: "it was acknowledged" };
    case "reset": return { label: "Reset Kiln for this PRD", whether: "the run was reset" };
    case "exit": return { label: "Exit Kiln", whether: "the run was to exit" };
    case "cancel-exit": return { label: "Keep Kiln open", whether: "the run was to stay open" };
    case "stop-waiting": return { label: "Stop waiting and check the run", whether: "the instruction before it was released" };
    case "outside-confirmation": return { label: "Confirm the workspace", whether: "it was confirmed" };
    case "continuation-accept": return { label: "Continue with new phases", whether: "the new phases started" };
    case "continuation-retry": return { label: "Retry preparation", whether: "the new phases started" };
    case "continuation-grant": return { label: "Authorize a merge target", whether: "it was authorized" };
    case "folder-setup-start": return { label: "Start with the folder set up again", whether: "the run started" };
    case "allow-more-loops": return { label: "Allow more loops", whether: "more loops were allowed" };
    case "accept-and-deliver": return { label: "Accept what is left and deliver", whether: "the delivery started" };
  }
}

/** "at 12:04 PM", with its date once that day is over: a refusal is read again from its receipt, so it names the day itself. */
function when(iso: string): string {
  const at = new Date(iso);
  const time = `at ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  return at.toDateString() === new Date().toDateString() ? time : `on ${at.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${time}`;
}

/**
 * Where and when an instruction was given, as part of a sentence.
 *
 *   givenWords(held)  // "given from the command line (Alex) at 12:04 PM"
 */
export function givenWords(held: Pick<HeldBy, "origin" | "by" | "accepted_at">): string {
  const at = when(held.accepted_at);
  switch (held.origin) {
    case "browser": return `given from this run’s page ${at}`;
    case "command_line": return `given from the command line${held.by ? ` (${held.by})` : ""} ${at}`;
    case "kiln": return `started by Kiln ${at}`;
    case "unknown": return `given ${at}, source unknown`;
  }
}

/** What ends the wait for an instruction whose process may still be running. */
export const settlesItself = (behind: string) => `${behind} Kiln settles this instruction by itself once that process has ended.`;

/** Why an instruction is refused while another is held. `behind` is why that one can't be released: a process that may still be carrying it out. */
export function heldRefusal(receipt: Receipt, behind?: string): string {
  return `Kiln can’t tell whether “${instructionWords(receipt.instruction, receipt.target).label}” finished (${givenWords(heldBy(receipt))}), and takes no other instruction that changes this run until that one is settled. ${behind ? settlesItself(behind) : "Stop waiting for it, on the run’s page or with kiln stop-waiting, and Kiln checks the run again."}`;
}

/**
 * What a refused submission adds to a route's answer: the instruction it was held back by, kept on
 * its receipt so that a retry says the same.
 *
 *   heldIn(answer)  // { held_by: { receipt_id: "0f1c…", command: "model", … } }, or {} when nothing held it back
 */
export function heldIn(answer: object): { held_by?: HeldBy } {
  return "held_by" in answer && answer.held_by ? { held_by: answer.held_by as HeldBy } : {};
}

/**
 * What text-mode `kiln status` says first while an instruction holds the run back, while Kiln
 * couldn't save its own state, or while the run couldn't be read again after one was released.
 *
 *   heldText(answer)  // "Held instruction: model, given from the command line at 12:04 PM. Kiln can't tell whether it finished, …"
 */
export function heldText(answer: Record<string, unknown>): string | undefined {
  const held = answer.held_instruction as HeldBy | null | undefined;
  const failed = answer.check_failed as { reason: string } | null | undefined;
  const fault = answer.storage_fault as { reason: string } | null | undefined;
  const live = answer.controller === "reachable";
  const control = (answer.controls as { name: string; available: boolean; reason: string | null }[] | undefined)?.find(one => one.name === "stop-waiting");
  const lines = [
    ...(held ? [`Held instruction: ${held.command}, ${givenWords(held)}. Kiln can't tell whether it finished, and takes no other instruction that changes this run until it is settled. ${!live ? "The next kiln run settles it if it can." : control?.available ? "kiln stop-waiting records it as not finished and checks the run again, starting nothing. kiln exit still works." : `${control?.reason ?? ""} kiln exit still works.`.trim()}`] : []),
    ...(fault ? [`Kiln could not save this run: ${fault.reason} Stop it with Ctrl+C where it runs, then open the run again with kiln run.`] : []),
    ...(failed ? [`Could not check the run: ${failed.reason}${live ? " kiln check-again reads it again; nothing starts until that succeeds." : ""}`] : []),
  ];
  return lines.length ? lines.join("\n") : undefined;
}
