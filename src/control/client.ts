import { activityKeyKind } from "../state/activity-keys.js";
import { judgedPhase } from "../engine/plan-reading.js";
import { ResponseSpool, spoolResult, releaseResult } from "./spool.js";
import type { RunLine } from "./run-line.js";
import { readMessage } from "./input.js";
import { messageInputProblem } from "../live/target.js";
import { lookupReceipt, receiptResult, validateInstruction, validBy, type Action } from "./commands.js";
import { reviewText } from "./review-repositories.js";
import { requirementsStatus, locateText, personItemsText, progressHeading, progressText, receiptLines, statusLabels, statusPause, type ProgressRow } from "./waiver-facts.js";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { processStartTime } from "../platform/process-start-time.js";
import type { InstanceLockContent } from "../state/instance-lock.js";
import { privateJson, enumerateWork, readWork, targetWork, type SavedWork } from "./private-state.js";
import { accountFacts, handoffProjection, statusProjection } from "./projection.js";
import { readHistory, chooseOutputSession } from "./history.js";
import { outputPage, LOG_BYTES } from "./logs.js";
import { commandHelp, parseCommand } from "./help.js";
import { commandText, ControlFailure, errorFact, failed, exitFor, result, serialize, type Result } from "./result.js";
import { heldText } from "./held-instruction.js";
import type { CommandContext } from "../kiln-command.js";
import { loopSettings, REMOVED_LOOP_COMMAND, REMOVED_LOOP_SETTING } from "../state/audit-loops.js";
import { stepsOn } from "../state/optional-steps.js";
import { auditLoopsText, LIMITS_SET, loopSettingInputs, optionalStepsText, SETTING_FLAGS, STEP_FLAGS, stepSettingInputs, stepsSettingLine, type AuditLoopsView } from "./loop-text.js";
import { accountsText } from "./accounts-text.js";
import { githubText, terminalText } from "./terminal-facts.js";
import { afterDeliveryText, continuationText, deliveredText } from "./delivered-facts.js";
import { modelDefaultsCommand, type ControllerSaveBody } from "./model-defaults-command.js";
import { REMOVED_PREFLIGHT_PR } from "../models/model-defaults.js";
import { resetClock, terminalColors } from "../terminal-output.js";

interface Capability { protocol_major: number; execution_id: string; prd_path: string; instance: { pid: number; process_start_time: string | null }; features: string[] }
type Controller = { features?: string[]; error?: string } & (
  | { state: "stopped"; address?: never }
  | { state: "reachable" | "unreachable" | "incompatible"; address: string }
);
async function controller(work: SavedWork, deadline = Date.now() + 2000): Promise<Controller> {
  const path = join(work.directory, "instance.lock");
  if (!existsSync(path)) return { state: "stopped" };
  const lock = privateJson<InstanceLockContent>(work.root, path);
  if (!Number.isSafeInteger(lock.pid) || lock.pid <= 0 || !Number.isInteger(lock.port) || lock.port < 1 || lock.port > 65535 || typeof lock.processStartTime !== "string") throw new ControlFailure("state_unavailable", "Saved controller identity is malformed.");
  const address = `http://127.0.0.1:${lock.port}`;
  try {
    const response = await fetch(`${address}/api/control/v1/capabilities`, { headers: { "X-Kiln-Token": work.record.token }, redirect: "error", signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
    if (!response.ok) return { state: "incompatible", address, error: "Controller does not support the authenticated inspection protocol. Restart it with the updated Kiln." };
    const cap = await response.json() as Capability;
    if (cap.protocol_major !== 1 || cap.execution_id !== work.record.executionId || cap.prd_path !== work.canonical || cap.instance?.pid !== lock.pid || (cap.instance.process_start_time && cap.instance.process_start_time !== lock.processStartTime)) return { state: "incompatible", address, error: "Controller protocol or saved execution identity does not match; no controls attempted." };
    return { state: "reachable", address, features: cap.features };
  } catch {
    // Process identity is a secondary check; successful authenticated identity needs no ps access.
    const start = await processStartTime(lock.pid, { timeoutMs: Math.max(1, deadline - Date.now()) }).catch(() => undefined);
    if (start && start !== lock.processStartTime) return { state: "stopped" };
    try { process.kill(lock.pid, 0); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ESRCH") return { state: "stopped" }; }
    return { state: "unreachable", address, error: "Known controller could not be authenticated within its probe deadline." };
  }
}
async function request(work: SavedWork, owner: Controller, route: string, timeout = 5000, refresh = false): Promise<Result> {
  try {
    const response = await fetch(`${owner.address}/api/control/v1/${route}`, { method: refresh ? "POST" : "GET", headers: { "X-Kiln-Token": work.record.token, ...(refresh ? { Origin: owner.address! } : {}) }, redirect: "error", signal: AbortSignal.timeout(timeout) });
    const answer = await response.json() as Result;
    if (answer.schema_version !== "1" || answer.prd_path !== work.canonical || !route.startsWith("commands/") && answer.execution_id !== work.record.executionId || !Array.isArray(answer.errors)) throw new Error("Invalid execution response");
    return answer;
  } catch { throw new ControlFailure("controller_unreachable", "Controller response was unavailable or did not match the selected execution."); }
}
/**
 * `kiln model-defaults … --prd` naming the first choice of Preflight, Audits or Final pull request
 * while the PRD's record holds a choice made on the plan for it (Kiln Accounts and Usage
 * AC-MODELS-03, "Command line"; Kiln Follow Your Run UI AC-PLAN-02): the save goes to
 * the PRD's live controller, which runs the page's save and sets the record's entry. Like
 * `kiln check-for-new-phases` it sends no command ID or status token. `use-defaults` and
 * `save-as-defaults` go the same way while Kiln is running for the PRD (Kiln Follow Your Run UI
 * AC-DEFAULTS-02); with none running they answer undefined, and the command saves by itself.
 */
async function saveThroughController(work: SavedWork, body: ControllerSaveBody): Promise<Result | undefined> {
  const facts = { prd_path: work.canonical, execution_id: work.record.executionId };
  const owner = await controller(work);
  const following = !("save" in body);
  if (following && owner.state === "stopped") return undefined;
  if (following && owner.state !== "reachable") throw new ControlFailure(owner.state === "incompatible" ? "instance_incompatible" : "controller_unreachable", owner.error!);
  // Only a running Kiln changes a PRD's record, so the next step is to start it.
  if (owner.state !== "reachable") return result(facts, [errorFact("controller_unreachable", "This PRD has a choice of its own for this work, made on its plan, and giving it up changes the PRD's record, which only its running Kiln does. Start Kiln for it, then run the command again. Nothing changed.", ["kiln", "run", work.canonical])]);
  if (!owner.features?.includes("model_defaults")) throw new ControlFailure("instance_incompatible", "This controller does not support saving this row for one PRD. Restart it with updated Kiln.");
  if (following && !owner.features.includes("model_follow_defaults")) throw new ControlFailure("instance_incompatible", "This controller does not support this change to one PRD's models. Restart it with updated Kiln.");
  let answer: Result;
  try {
    const response = await fetch(`${owner.address}/api/control/v1/model-defaults`, { method: "POST", headers: { "X-Kiln-Token": work.record.token, Origin: owner.address, "Content-Type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(35000) });
    answer = await response.json() as Result;
    if (answer.schema_version !== "1" || answer.prd_path !== work.canonical || answer.execution_id !== work.record.executionId || !Array.isArray(answer.errors)) throw new Error("Invalid execution response");
  } catch { throw new ControlFailure("controller_unreachable", "Controller response was unavailable or did not match the selected execution."); }
  return answer;
}
async function inventory(env: NodeJS.ProcessEnv): Promise<Result> {
  const started = new Date().toISOString(); const deadline = Date.now() + 15000;
  const saved = enumerateWork(env, Math.min(deadline, Date.now() + 5000)); const runs: Result[] = []; const errors = [...saved.errors]; let index = 0;
  const counts = { live_controllers: 0, working: 0, waiting: 0, needs_you: 0, paused: 0, stopped_unfinished: 0, unknown: saved.errors.length };
  // The running home screens are asked alongside the runs, within the same deadline (Kiln Home Find Your Work AC-WHERE-03).
  const { homeScreens } = await import("../home/home-screens.js");
  const homes = homeScreens(env, deadline);
  await Promise.all(Array.from({ length: Math.min(4, saved.work.length) }, async () => {
    while (index < saved.work.length) {
      const work = saved.work[index++]!;
      try {
        if (Date.now() >= deadline) throw new ControlFailure("inventory_incomplete", "Inventory probe deadline expired; this row was not probed.");
        const owner = await controller(work, Math.min(deadline, Date.now() + 2000));
        const live = owner.state === "reachable";
        if (live) {
          const answer = await request(work, owner, "status", Math.max(1, Math.min(2000, deadline - Date.now())));
          runs.push(answer); counts.live_controllers++;
          counts.working += typeof answer.working_sessions === "number" ? answer.working_sessions : 0;
          if (["waiting", "early_review", "final_review"].includes(String(answer.state))) counts.waiting++;
          if (answer.state === "paused") counts.paused++;
          if (answer.state === "needs_you") counts.needs_you++;
          if (!answer.ok) errors.push(...answer.errors);
        } else {
          if (owner.state !== "stopped") {
            counts.unknown++; errors.push(errorFact(owner.state === "incompatible" ? "instance_incompatible" : "controller_unreachable", owner.error!));
          } else if (work.record.startedAt && !work.record.completedAt) counts.stopped_unfinished++;
          if (owner.state !== "stopped" || work.record.startedAt && !work.record.completedAt) {
            // A stopped run is listed and counted from its readable record, so missing details stay on its row.
            let answer: Result;
            try { answer = statusProjection(work); }
            catch (e) {
              if (owner.state !== "stopped") throw e;
              answer = result({ prd_path: work.canonical, execution_id: work.record.executionId!, state: "unknown", controls: [] }, [errorFact(e instanceof ControlFailure ? e.code : "state_unavailable", "Saved details for this stopped run could not be read.")]);
            }
            runs.push({ ...answer, controller: owner.state, controller_reason: owner.error ?? null });
            if (!answer.ok && owner.state !== "stopped") errors.push(...answer.errors);
          }
        }
      } catch (e) {
        counts.unknown++; errors.push(errorFact(e instanceof ControlFailure ? e.code : "state_unavailable", e instanceof ControlFailure ? e.message : "A saved execution could not be inspected."));
        runs.push(result({ prd_path: work.canonical, execution_id: work.record.executionId!, controller: "unknown", state: "unknown", controls: [] }));
      }
    }
  }));
  // A home screen that doesn't answer, or whose token can't be read, makes the inventory incomplete as a run that doesn't answer does; `counts` counts saved runs only.
  const { rows, errors: homeErrors } = await homes;
  errors.push(...homeErrors);
  if (errors.length) errors.unshift(errorFact("inventory_incomplete", "Some saved work or controller facts are unavailable; counts are incomplete."));
  return result({ collection_started_at: started, inventory_complete: !errors.length, counts, runs: runs.sort((a, b) => a.prd_path!.localeCompare(b.prd_path!)), home_screens: rows }, errors);
}
const INCOMPATIBLE_LOOPS = "This controller does not support the new audit loop limits. Restart it with updated Kiln.";

/** `kiln settings`' line for the two limits; once the pull request's session has started they are set. */
function loopLimitsLead(record: SavedWork["record"]): string {
  const loops = loopSettings(record.settings);
  return `How many phases to build at once: ${phasesRunLine(record)}\n${stepsSettingLine(stepsOn(record.settings))}\nMax delivery audit loops: ${loops.deliveryLimit} · Max test audit loops: ${loops.testLimit}${record.auditLoops?.atPullRequest ? `\n${LIMITS_SET}` : ""}`;
}

/** How many phases to build at once, as the page's Settings tab names the choice: "One at a time", "Up to 2 at once". */
export function phasesRunLine(record: SavedWork["record"]): string {
  const max = record.settings.phasesRun?.max;
  return max === undefined ? "One at a time" : `Up to ${max} at once`;
}
/**
 * The repository questions text-mode `kiln status` prints under a stopped row: the stop's, or, with
 * phases side by side, each stopped phase's own under its own row (Kiln Parallel Phases AC-CLI-01).
 *
 *   progressText(heading, rows, undefined, statusStopLines(answer))
 */
export function statusStopLines(answer: Record<string, unknown>, colors?: Parameters<typeof locateText>[1]): readonly string[] | ((row: ProgressRow) => readonly string[]) {
  const inProgress = (answer.phases_in_progress ?? []) as { key: string; stop: Record<string, unknown> | null }[];
  if (!inProgress.length) return locateText(answer.stop as Record<string, unknown> | null | undefined, colors);
  return (row: ProgressRow) => locateText(inProgress.find(one => one.key === row.key)?.stop, colors);
}
/**
 * What text-mode `kiln status` says first while phases run side by side (Kiln Parallel Phases
 * AC-CLI-01): the run's state as the page's header says it, each phase in progress with the
 * `--phase` that names it, and what each phase that hasn't started waits for.
 *
 *   parallelStatusText({ header: { label: "Needs you", subject: "Phases 1 and 2", stopped_at: null, additions: ["up to 2 at once"] },
 *     phases_in_progress: [{ phase_id: "1", header_state: "needs_you", title: "Part 1" }], phases_waiting: [{ phase_id: "3", line: "After phase 1" }] })
 *   // "Run: Needs you · Phases 1 and 2 · up to 2 at once\n  Phase 1 · Part 1 · needs you · --phase 1\n  Phase 3 waits: After phase 1"
 */
export function parallelStatusText(answer: Record<string, unknown>, now = new Date()): string | undefined {
  const header = answer.header as { label: string; subject: string | null; stopped_at: string | null; additions: string[] } | null | undefined;
  if (!header) return undefined;
  const phases = (answer.phases_in_progress ?? []) as { phase_id: string; header_state: string; title: string | null; launch_held_by?: { reason: "billing"; pending_on: string | null; account_unread?: true } | null }[];
  const waiting = (answer.phases_waiting ?? []) as { phase_id: string; line: string }[];
  // A phase whose launch waits on the run's billing approval isn't running: it says so, and which phase the approval is pending on, as its card does.
  const state = (one: typeof phases[number]) => {
    const held = one.launch_held_by;
    if (one.header_state === "unconfirmed") return "checking session";
    if (!held) return one.header_state.replace("_", " ");
    const on = held.pending_on === one.phase_id ? " on this phase" : held.pending_on ? ` pending on phase ${held.pending_on}` : "";
    const wait = held.account_unread ? "launch waits until Kiln can check the Claude Code account" : `launch waits for the billing approval${on}`;
    return one.header_state === "running" || one.header_state === "interrupted" ? wait : `${one.header_state.replace("_", " ")} · ${wait}`;
  };
  return [
    `Run: ${[header.label, header.subject, header.stopped_at ? `stopped ${resetClock(new Date(header.stopped_at), now)}` : null, ...header.additions].filter(Boolean).join(" · ")}`,
    ...phases.map(one => activityKeyKind(one.phase_id) === "phase" ? `  Phase ${[one.phase_id, one.title, state(one), `--phase ${one.phase_id}`].filter(Boolean).join(" · ")}` : `  ${[(one.title ?? "work in progress").replace(/^./, first => first.toUpperCase()), state(one)].join(" · ")}`),
    ...waiting.map(one => `  Phase ${one.phase_id} waits: ${one.line}`),
  ].join("\n");
}
function phasesRunFacts(record: SavedWork["record"]): { choice: "one_at_a_time" | "in_parallel"; at_most: number | null } {
  const max = record.settings.phasesRun?.max;
  return max === undefined ? { choice: "one_at_a_time", at_most: null } : { choice: "in_parallel", at_most: max };
}

/**
 * `kiln settings --phases-run one-at-a-time|in-parallel --at-most 2|3` as the settings
 * instruction's inputs. One at a time with --at-most, and any other value, are refused before
 * anything is sent.
 *
 *   phasesRunSettingInputs({ "phases-run": "in-parallel", "at-most": "3" })  // { phases_run: "in_parallel", at_most: 3 }
 */
export function phasesRunSettingInputs(flags: Record<string, string | true | string[]>): { phases_run?: "one_at_a_time" | "in_parallel"; at_most?: 2 | 3 } {
  const choice = flags["phases-run"]; const most = flags["at-most"];
  if (choice !== undefined && choice !== "one-at-a-time" && choice !== "in-parallel") throw new ControlFailure("invalid_input", "--phases-run takes one-at-a-time or in-parallel.", 2);
  if (most !== undefined && most !== "2" && most !== "3") throw new ControlFailure("invalid_input", "--at-most takes 2 or 3.", 2);
  if (choice === "one-at-a-time" && most !== undefined) throw new ControlFailure("invalid_input", "--at-most goes with --phases-run in-parallel; one-at-a-time takes none.", 2);
  return { ...(choice !== undefined ? { phases_run: choice === "in-parallel" ? "in_parallel" as const : "one_at_a_time" as const } : {}), ...(most !== undefined ? { at_most: Number(most) as 2 | 3 } : {}) };
}

/** The latest saved conversation of a phase, for `kiln logs` and `kiln handoff --phase` (Kiln Parallel Phases, "Command line"). */
function phaseSession(work: SavedWork, phase: string): string {
  // A phase that split itself is named by the part it is on, as `kiln status` lists it; its conversation is the launched phase's.
  const keys = Object.keys(work.record.phases);
  const key = keys.find(candidate => candidate === phase) ?? keys.find(candidate => judgedPhase(work.record.plan ?? [], candidate)?.id === phase);
  const id = key === undefined ? undefined : work.record.phases[key]?.sessionIds.at(-1);
  if (id === undefined) throw new ControlFailure("target_not_found", `Phase ${phase} has no saved conversation.`, 2);
  return id;
}

/** Returns undefined only for the existing execution helpers, whose contracts remain unchanged. */
export async function runInspectionCommand(args: string[], context: CommandContext): Promise<number | undefined> {
  const json = args.includes("--json"); const logs = args[0] === "logs";
  const write = async (answer: Result, lead?: string): Promise<number> => {
    if (logs && Buffer.byteLength(serialize(answer, json)) > LOG_BYTES) { releaseResult(answer); answer = failed(new ControlFailure("metadata_too_large", "Output metadata exceeds the response budget.", 2)); }
    let output: ResponseSpool;
    try { output = spoolResult(answer, json); } catch (error) { answer = failed(error); output = spoolResult(answer, json); lead = undefined; }
    // Text mode leads with the human lines (waivers AC-WAIVE-05, AC-WAIVE-10); JSON is unchanged.
    if (lead && !json) context.stdout.write(`${lead}\n`);
    await output.writeTo(context.stdout); return exitFor(answer);
  };
  // `current`: the answer came from this Kiln, or from a controller that moves on at the limits; only then are the loop lines its own (Compatibility).
  const statusLead = (answer: Result, current = true) => {
    if (answer.state === "folder_missing") return [heldText(answer), folderMissingText(progressHeading(answer), answer.folder_missing as FolderMissingFacts)].filter(Boolean).join("\n");
    const rows = answer.progress as ProgressRow[] | undefined;
    const delivered = current ? deliveredText(answer.delivered as Parameters<typeof deliveredText>[0], (answer.repositories as unknown[] | undefined ?? []).length > 1) : undefined;
    // A finished run says its loops once, in Closing audits, so For you can come first when it lists a critical finding.
    const loops = current && !delivered ? auditLoopsText(answer.audit_loops as AuditLoopsView | null | undefined) : undefined;
    const items = personItemsText(answer.items as Record<string, unknown>[] | null | undefined);
    const offer = current ? continuationText(answer.continuation as Parameters<typeof continuationText>[0]) : undefined;
    const merge = current ? afterDeliveryText(answer.after_delivery as Parameters<typeof afterDeliveryText>[0], (answer.repositories as unknown[] | undefined ?? []).length > 1, (answer.header as { label?: string } | null | undefined)?.label ?? (answer.line as RunLine | undefined)?.words?.label) : undefined;
    const steps = current ? optionalStepsText(answer as Parameters<typeof optionalStepsText>[0]) : undefined;
    const lead = [heldText(answer), parallelStatusText(answer), requirementsStatus(answer), reviewText(answer.review_repositories as Parameters<typeof reviewText>[0]), rows?.length ? progressText(progressHeading(answer), rows, statusPause(answer.live_control), statusStopLines(answer, terminalColors(context.stdout, context.env)), statusLabels(answer)).trimEnd() : undefined, steps, loops, items, delivered, merge, ...(current ? [githubText(answer, (answer.repositories as unknown[] | undefined ?? []).length > 1), terminalText(answer)] : []), offer].filter(Boolean).join("\n");
    return lead ? `${lead}\n` : undefined;
  };
  const receiptLead = (answer: Result, record: SavedWork["record"] | undefined, waive = false) => receiptLines(answer, record, waive)?.join("\n");
  try {
    // `kiln` with nothing named opens the home screen (Kiln Requirements Stages AC-HOME-01).
    if (!args.length) return undefined;
    if (args[0] === "--help" || args[0] === "-h") {
      if (args.some((a, i) => i > 0 && a !== "--json") || args.filter(a => a === "--json").length > 1) throw new ControlFailure("invalid_input", "Unknown or duplicate help flag.", 2);
      context.stdout.write(commandHelp([], json)); return 0;
    }
    // The loop stop controls and the third loop setting were removed (AC-STOP-04): refused before any other flag is read or the controller is looked up.
    if (args[0] === "allow-more-loops" || args[0] === "accept-and-deliver") throw new ControlFailure("removed_command", REMOVED_LOOP_COMMAND, 2);
    if (args[0] === "settings" && args.includes("--after-last-test-audit-loop")) throw new ControlFailure("removed_command", REMOVED_LOOP_SETTING, 2);
    // The flag the Preflight and Pull request choices replaced (Kiln Preflight and Pull Request Models AC-SPLIT-02).
    if (args[0] === "model" && args.includes("--preflight-pr")) throw new ControlFailure("removed_command", REMOVED_PREFLIGHT_PR, 2);
    const legacy = ["run", "new", "audit", "delivery", "add-repository", "preparation"].includes(args[0]!);
    if (legacy && !args.includes("--help") && !args.includes("-h")) return undefined;
    const parsed = parseCommand(args); const name = parsed.contract.path[0]!; const flags = parsed.flags;
    if (flags.help) { context.stdout.write(commandHelp(parsed.contract.path, json)); return 0; }
    const mutation = parsed.contract.side_effect === "change" || name === "settings" && SETTING_FLAGS.some(key => flags[key] !== undefined);
    let message: string | undefined;
    if (mutation) {
      if (!flags["command-id"] || !flags["only-if-status-matches"]) throw new ControlFailure("invalid_input", "Changing commands require command ID and status token.", 2);
      if (name === "reply" || name === "message" || (name === "carry-on" || name === "run-audit-again") && (flags["message-file"] || flags["message-from-stdin"])) message = await readMessage(typeof flags["message-file"] === "string" ? flags["message-file"] : undefined, context.cwd, name === "message" ? "message" : "reply");
      // Feedback is the literal text given, or a file of up to 32 KiB, such as a pasted review reply (Kiln Requirements Stages, "Command line").
      if (name === "feedback") message = typeof flags.text === "string" ? flags.text : await readMessage(String(flags.file), context.cwd, "feedback");
      for (const key of ["keep-awake", "resume-after-usage-limit", "wait-at-early-review", ...Object.keys(STEP_FLAGS)]) if (flags[key] && !["on", "off"].includes(String(flags[key]))) throw new ControlFailure("invalid_input", "Settings accept on or off.", 2);
    }
    if (name === "continue-with-phases" && !flags.proposal && !flags.branch && !flags["new-branch"]) throw new ControlFailure("invalid_input", "Give --proposal with the offer's proposal ID, or name a start with --branch or --new-branch.", 2);
    const baseChoice = name === "settings" && (flags.repository !== undefined || flags["base-branch"] !== undefined);
    if (baseChoice && (!flags.repository || !flags["base-branch"] || SETTING_FLAGS.filter(key => flags[key] !== undefined).length !== 2)) throw new ControlFailure("invalid_input", "Use --repository and --base-branch together, with no other setting.", 2);
    const loopInputs = name === "settings" ? loopSettingInputs(flags) : {};
    const phasesRunInputs = name === "settings" ? phasesRunSettingInputs(flags) : {};
    // The phase a one-phase command is for (Kiln Parallel Phases, "Command line"); `kiln model` keeps its own --phase.
    const named = name !== "model" && typeof flags.phase === "string" ? flags.phase : undefined;
    if (named !== undefined && !/^[\w.-]{1,64}$/.test(named)) throw new ControlFailure("invalid_input", "Name a phase by its id, as kiln status lists it.", 2);
    if (named !== undefined && flags["session-id"] !== undefined) throw new ControlFailure("invalid_input", "Give --phase or --session-id, not both.", 2);
    const stepInputs = name === "settings" ? stepSettingInputs(flags) : {};
    // The tab's two buttons stand alone: a save writes what the PRD has, not a value given beside it (Kiln Follow Your Run UI, "Command Line").
    const defaults = name !== "settings" ? undefined : flags["save-as-defaults"] ? "save" : flags["back-to-defaults"] ? "go_back" : undefined;
    if (defaults && SETTING_FLAGS.filter(key => flags[key] !== undefined).length > 1) throw new ControlFailure("invalid_input", "--save-as-defaults and --back-to-defaults each go alone, without the other or a setting to change.", 2);
    const everyPhase = name === "resume" && flags.all === true;
    if (everyPhase && (named !== undefined || flags["message-reviewed"] || flags["leave-branch-as-is"])) throw new ControlFailure("invalid_input", "--all resumes every phase the pause stopped and takes no --phase, --message-reviewed or --leave-branch-as-is. Resume one phase for those.", 2);
    // Model defaults are a setting for this computer, not a run: no PRD path, controller or safety flags (Kiln Phase Model Tiers, "Command line").
    if (name === "model-defaults") { const { answer, lead } = await modelDefaultsCommand(parsed, context.env, context.cwd, saveThroughController); return write(answer, answer.ok ? lead : undefined); }
    // The home screen's commands act on the home screen of the folder they are run in, not a run (Kiln Home Status and Navigation, "Command line").
    if (name === "home") { const { homeCommand } = await import("../home/home-commands.js"); return write(await homeCommand(parsed, context)); }
    if ((name === "model" || name === "run-audit-again") && (flags.agent === undefined) !== (flags.model === undefined)) throw new ControlFailure("invalid_input", "--agent and --model go together.", 2);

    if (name === "status" && !parsed.positionals.length) {
      if (flags.detail) throw new ControlFailure("invalid_input", "--detail full requires a PRD path.", 2);
      const answer = await inventory(context.env);
      // Text mode leads with the home screens, as the targeted status leads with its own lines (AC-WHERE-03).
      const { homeScreensLead } = await import("../home/home-screens.js");
      return write(answer, homeScreensLead(answer.home_screens as Parameters<typeof homeScreensLead>[0], new Date()));
    }
    if (flags.detail && flags.detail !== "full") throw new ControlFailure("invalid_input", "--detail accepts full only.", 2);
    const max = String(flags["max-lines"] ?? "50");
    if (name === "logs" && !/^(?:[1-9]\d?|1\d\d|200)$/.test(max)) throw new ControlFailure("invalid_input", "--max-lines must be 1–200.", 2);
    const work = await targetWork(parsed.positionals[0]!, context.cwd, context.env);
    // --at-most alone changes nothing while One at a time is chosen.
    if (phasesRunInputs.at_most !== undefined && phasesRunInputs.phases_run === undefined && !work.record.settings.phasesRun) throw new ControlFailure("control_unavailable", "--at-most needs more than one phase at once; add --phases-run in-parallel.", 3);
    // logs and handoff read the named phase's latest conversation.
    if (named !== undefined && (name === "logs" || name === "handoff")) flags["session-id"] = phaseSession(work, named);
    // A message to a requirements session is feedback, up to 32 KiB; to a build session, a live message of up to 4,000 characters (AC-TALK-01).
    if (name === "message" && message !== undefined) { const problem = messageInputProblem(message, !!work.record.requirements && work.record.requirements.phase !== "closed"); if (problem) throw new ControlFailure("invalid_input", problem, 2); }
    const owner = await controller(work);
    if (name === "command-status") {
      if (owner.state === "reachable" && owner.features?.includes("command_status")) { const answer = await request(work, owner, `commands/${encodeURIComponent(String(flags["command-id"]))}`, 12000); return write(answer, receiptLead(answer, freshRecord(work))); }
      const receipt = lookupReceipt(work.directory, String(flags["command-id"]));
      if (["accepted", "in_progress"].includes(receipt.state)) { receipt.state = "indeterminate"; receipt.reason = "Controller unavailable; the saved instruction has not been reconciled. No dispatch was attempted by this read."; }
      const answer = receiptResult(work.canonical, receipt, "last_known", true);
      return write(answer, receiptLead(answer, work.record));
    }
    if (name === "check-for-new-phases") {
      // The finished page's Check for new phases (AC-BOT-01): no inputs and no receipt, so no command ID or status token.
      if (owner.state !== "reachable") throw new ControlFailure("controller_unreachable", "Checking for new phases requires its matching live controller.");
      if (!owner.features?.includes("loop_limits_move_on")) throw new ControlFailure("instance_incompatible", INCOMPATIBLE_LOOPS);
      return write(await request(work, owner, "continuation/check", 35000, true));
    }
    if (mutation) {
      if (owner.state !== "reachable") throw new ControlFailure("controller_unreachable", "Changing work requires its matching live controller.");
      if (!owner.features?.includes("commands")) throw new ControlFailure("instance_incompatible", "This controller does not support durable controls. Restart it with updated Kiln.");
      const feature = name === "message" ? "message" : name === "take-over" ? "take_over" : flags["message-reviewed"] ? "message_review" : undefined;
      if (feature && !owner.features?.includes(feature)) throw new ControlFailure("instance_incompatible", "This controller does not support the requested live control. Restart it with updated Kiln.");
      if (name === "stop-waiting" && !owner.features?.includes("stop_waiting")) throw new ControlFailure("instance_incompatible", "This controller does not support kiln stop-waiting. Restart it with updated Kiln.");
      const waive = name === "waive-and-advance";
      if (waive && !owner.features?.includes("waive_and_advance")) throw new ControlFailure("instance_incompatible", "This controller does not support waive-and-advance. Restart it with updated Kiln.");
      if ((name === "carry-on" || name === "start-again" || name === "run-audit-again" || name === "reset" || name === "locate-repository" || name === "feedback") && !owner.features?.includes(name.replaceAll("-", "_"))) throw new ControlFailure("instance_incompatible", `This controller does not support ${name}. Restart it with updated Kiln.`);
      if (baseChoice && !owner.features?.includes("final_review_repositories")) throw new ControlFailure("instance_incompatible", "Restart Kiln to choose a repository’s base branch from the terminal.");
      if (name === "feedback" && flags["start-build"] && !owner.features?.includes("final_review_after_feedback")) throw new ControlFailure("instance_incompatible", "This controller does not support kiln feedback --start-build. Restart it with updated Kiln.");
      // A newer client refuses kiln model against a Kiln that predates it (Kiln Phase Model Tiers, "Command line").
      if (name === "model" && !owner.features?.includes("model")) throw new ControlFailure("instance_incompatible", "This controller does not support kiln model. Restart it with updated Kiln.");
      // Merging after delivery needs a controller that has the merge activity (Kiln After Delivery, "Interfaces").
      if ((name === "merge" || name === "exit") && !owner.features?.includes("after_delivery")) throw new ControlFailure("instance_incompatible", `This controller does not support ${name}. Restart it with updated Kiln.`);
      // Exit after the current step, Exit now and Keep Kiln open on a run need a run with the home feature; kiln exit with neither flag works as before (Kiln Home Status and Navigation, "Compatibility").
      const exitMode = name === "exit" ? flags["after-current-step"] ? "after_current_step" : flags.now ? "now" : undefined : undefined;
      if ((exitMode || name === "cancel-exit") && !owner.features?.includes("home")) throw new ControlFailure("instance_incompatible", `This controller does not support ${exitMode ? `kiln exit --${exitMode === "now" ? "now" : "after-current-step"}` : "kiln cancel-exit"}. Restart the run with updated Kiln.`);
      // The loop limits and continuing with new phases need a controller that moves on at the limits (AC-BOT-01).
      if ((name === "continue-with-phases" || Object.keys(loopInputs).length) && !owner.features?.includes("loop_limits_move_on")) throw new ControlFailure("instance_incompatible", INCOMPATIBLE_LOOPS);
      // A step option or a limit of 0 needs a controller with the optional steps (Kiln Optional Implementation Steps, "Command line").
      if ((Object.keys(stepInputs).length || Object.values(loopInputs).includes(0)) && !owner.features?.includes("optional_steps")) throw new ControlFailure("instance_incompatible", "This controller does not support the optional implementation steps or a loop limit of 0. Restart it with updated Kiln.");
      // Naming a phase, and the Phases run choice, need a controller that runs phases side by side (Kiln Parallel Phases, "Compatibility").
      if ((named !== undefined || Object.keys(phasesRunInputs).length) && !owner.features?.includes("parallel_phases")) throw new ControlFailure("instance_incompatible", `This controller does not support ${named !== undefined ? "--phase" : "the Phases run setting"}. Restart it with updated Kiln.`);
      // Saving or going back to the person's defaults, and resuming every paused phase at once (Kiln Follow Your Run UI AC-CLI-01).
      if (defaults && !owner.features?.includes("settings_defaults") || everyPhase && !owner.features?.includes("resume_all")) throw new ControlFailure("instance_incompatible", `This controller does not support ${everyPhase ? "kiln resume --all" : `kiln settings --${defaults === "save" ? "save-as-defaults" : "back-to-defaults"}`}. Restart it with updated Kiln.`);
      const token = String(flags["only-if-status-matches"]);
      const instruction = { command_id: String(flags["command-id"]), execution_id: token.split(":")[0], status_token: token, action: name as Action, ...(named !== undefined ? { phase: named } : {}),
        inputs: name === "merge" ? { via: "command_line" } : name === "exit" ? { via: "command_line", ...(exitMode ? { mode: exitMode } : {}) } : name === "message" ? { text: message } : name === "feedback" ? { text: message, ...(flags["stop-again"] ? { stop_again: true } : {}), ...(flags["start-build"] ? { start_build: true } : {}), ...(flags["refinement-confirmed"] ? { refinement_confirmed: true } : {}) } : name === "reply" || name === "carry-on" && message !== undefined ? { message } : name === "start-build" ? (flags["refinement-confirmed"] ? { refinement_confirmed: true } : {}) : baseChoice ? { repository: flags.repository, base_branch: flags["base-branch"] } : defaults ? { defaults } : everyPhase ? { all: true } : name === "settings" ? { ...(flags["keep-awake"] ? { keep_awake: flags["keep-awake"] === "on" } : {}), ...(flags["resume-after-usage-limit"] ? { resume_after_usage_limit: flags["resume-after-usage-limit"] === "on" } : {}), ...(flags["wait-at-early-review"] ? { wait_at_early_review: flags["wait-at-early-review"] === "on" } : {}), ...phasesRunInputs, ...loopInputs, ...stepInputs } : name === "continue-with-phases" ? { ...(flags.proposal ? { proposal_id: flags.proposal } : {}), ...(flags.branch ? { branch: flags.branch } : {}), ...(flags["new-branch"] ? { new_from_base: true } : {}) } : name === "run-audit-again" ? { ...(message !== undefined ? { message } : {}), ...choiceInputs(flags) } : name === "model" ? modelInputs(flags) : name === "verify-and-advance" && flags["without-sending-reply"] ? { without_sending_reply: true } : name === "locate-repository" ? { repository: parsed.positionals[1], folder: parsed.positionals[2] } : {} };
      if (flags["message-reviewed"]) Object.assign(instruction.inputs, { reviewed_receipt_ids: flags["message-reviewed"] });
      // Run restart AC-CURRENT-01: the session-starting commands catch an untouched branch up unless told not to.
      if (flags["leave-branch-as-is"]) Object.assign(instruction.inputs, { leave_branch: true });
      // The control route picks the recheck or Mark complete and fills in the check run and source (AC-WAIVE-05).
      if (waive) Object.assign(instruction.inputs, waiveInputs(flags));
      // Live target is resolved by the controller from the guarded status or original receipt.
      // The control route turns continue-with-phases into the journal's continuation acceptance, which it validates.
      // It fills in the settings a save or going back is for, and the pause Resume them all ends, as it does a waiver's check run.
      if (name !== "message" && name !== "take-over" && !waive && name !== "continue-with-phases" && !defaults && !everyPhase) validateInstruction(instruction);
      try {
        const response = await fetch(`${owner.address}/api/control/v1/commands`, { method: "POST", headers: { Origin: owner.address!, "X-Kiln-Token": work.record.token, "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(baseChoice || ["locate-repository", "check-again", "start-build"].includes(name) ? 120000 : 5000), body: JSON.stringify(instruction) });
        const answer = await response.json() as Result;
        if (answer.schema_version !== "1" || answer.prd_path !== work.canonical || answer.command_id !== instruction.command_id || !Array.isArray(answer.errors)) throw new Error("Invalid command receipt");
        if (name === "exit") await homeExitNextStep(answer);
        return write(answer, baseChoice || waive || name === "locate-repository" ? receiptLead(answer, freshRecord(work), !baseChoice) : (Object.keys(loopInputs).length || Object.keys(stepInputs).length || Object.keys(phasesRunInputs).length) && answer.ok ? loopLimitsLead(freshRecord(work)) : undefined);
      } catch { return write(result({ prd_path: work.canonical, execution_id: instruction.execution_id, command_id: instruction.command_id }, [errorFact("operation_indeterminate", "The command response was lost. Inspect its receipt before retrying.", ["kiln", "command-status", work.canonical, "--command-id", instruction.command_id, "--json"])])); }
    }
    if (owner.state === "incompatible" || owner.state === "unreachable") {
      const answer = statusProjection(work, undefined, flags.detail === "full"); answer.ok = false; answer.controller = owner.state;
      answer.errors.push(errorFact(owner.state === "incompatible" ? "instance_incompatible" : "controller_unreachable", owner.error!)); return write(answer, statusLead(answer));
    }
    const query = new URLSearchParams();
    if (flags.detail) query.set("detail", String(flags.detail));
    if (flags["session-id"]) query.set("session_id", String(flags["session-id"]));
    if (name === "logs") { query.set("max_lines", max); query.set("format", json ? "json" : "text"); }
    if (flags["older-output-cursor"]) query.set("older_output_cursor", String(flags["older-output-cursor"]));
    if (owner.state === "reachable" && name === "status" && flags.detail === "full") {
      query.set("format", json ? "json" : "text");
      const response = await fetch(`${owner.address}/api/control/v1/status?${query}`, { headers: { "X-Kiln-Token": work.record.token }, redirect: "error", signal: AbortSignal.timeout(10000) });
      const code = Number(response.headers.get("X-Kiln-Exit"));
      if (response.headers.get("X-Kiln-Execution") !== work.record.executionId || response.headers.get("X-Kiln-Prd") !== encodeURIComponent(work.canonical) || ![0, 2, 3, 4].includes(code) || !response.body) throw new ControlFailure("controller_unreachable", "Full status response identity was unavailable.");
      const output = new ResponseSpool(); const reader = response.body.getReader();
      try {
        for (;;) { const next = await reader.read(); if (next.done) break; output.append(next.value); }
        if (String(output.bytes) !== response.headers.get("Content-Length")) throw new ControlFailure("state_unavailable", "Full status transport was incomplete; no partial result was emitted.");
        await output.writeTo(context.stdout); return code;
      } finally { try { await reader.cancel(); } finally { try { reader.releaseLock(); } finally { output.close(); } } }
    }
    if (owner.state === "reachable" && name !== "settings") { const answer = await request(work, owner, name === "account" && flags.refresh ? "account/refresh" : `${name}${query.size ? `?${query}` : ""}`, name === "account" && flags.refresh || name === "handoff" ? 35000 : 5000, name === "account" && !!flags.refresh); return write(answer, name === "status" ? statusLead(answer, !!owner.features?.includes("loop_limits_move_on")) : name === "account" ? accountsText((answer.data as { accounts?: Record<string, unknown>[] } | null | undefined)?.accounts) : undefined); }
    if (name === "status") { const answer = statusProjection(work, undefined, flags.detail === "full"); return write(answer, statusLead(answer)); }
    if (name === "account") {
      if (flags.refresh) throw new ControlFailure("controller_unreachable", "Fresh account reads require the matching live controller.");
      const history = readHistory(work);
      try { return write(result({ prd_path: work.canonical, execution_id: work.record.executionId!, data: accountFacts(work, undefined, false, history) }, history.errors)); } finally { history.dispose(); }
    }
    if (name === "settings") {
      // One that hasn't started and follows the person's saved settings has them as they are now (Kiln Follow Your Run UI AC-DEFAULTS-03).
      const { followSavedSettings } = await import("../engine/settings-tab.js");
      const { readSettingsDefaults, settingsDefaultsPath } = await import("../state/settings-defaults.js");
      work.record = structuredClone(work.record);
      followSavedSettings(work.record, readSettingsDefaults(settingsDefaultsPath(context.env)));
      const loops = loopSettings(work.record.settings); return write(result({ prd_path: work.canonical, execution_id: work.record.executionId!, data: { phases_run: phasesRunFacts(work.record), keep_awake: work.record.settings.keepAwake, resume_after_usage_limit: work.record.settings.resumeAfterUsageLimit, delivery_audit_loops: loops.deliveryLimit, test_audit_loops: loops.testLimit, ...stepsOn(work.record.settings), ...(work.record.requirements ? { wait_at_early_review: work.record.settings.waitAtEarlyReview !== false } : {}), observed_at: work.observedAt, state: owner.state === "reachable" ? "current" : "stale" } }), loopLimitsLead(work.record)); }
    if (name === "handoff") return write(await handoffProjection(work, typeof flags["session-id"] === "string" ? flags["session-id"] : undefined, context.env));
    const history = readHistory(work); const selector = typeof flags["session-id"] === "string" ? flags["session-id"] : undefined;
    try {
    const selected = chooseOutputSession(work, history, selector, undefined, typeof flags["older-output-cursor"] === "string" ? flags["older-output-cursor"] : undefined);
    return write(outputPage(work, selected ? { phase: selected.phase, id: selected.id } : null, { max: Number(max), json, ...(selector ? { session: selector } : {}), ...(typeof flags["older-output-cursor"] === "string" ? { cursor: flags["older-output-cursor"] } : {}) }));
    } finally { history.dispose(); }
  } catch (error) { return write(failed(error)); }
}

/**
 * `kiln exit` on a run a live home screen started is refused, since exiting it alone would leave
 * that home listing a run it believes it started (AC-EXIT-01, AC-CLI-01): the refusal's next step
 * is `kiln home exit`, run in that home screen's folder, in place of a fresh status read. The run
 * refuses with its exit control's reason, `EXIT_STARTED_BY_HOME_REASON`.
 */
async function homeExitNextStep(answer: Result): Promise<void> {
  const { EXIT_STARTED_BY_HOME_REASON } = await import("../engine/engine.js");
  const refusal = answer.errors.find(e => e.code === "control_unavailable" && e.message === EXIT_STARTED_BY_HOME_REASON);
  if (!refusal) return;
  const next = ["kiln", "home", "exit"];
  Object.assign(refusal, { message: `${refusal.message} Run kiln home exit in the home screen's folder; kiln home list gives its exit token.`, next_command: commandText(next), next_argv: next });
}

/**
 * `kiln waive-and-advance` inputs as the control route expects them: `confirm`, and with it the
 * optional `--by` name. `--by` without `--confirm` is invalid_input, since only Mark complete
 * records who asked (AC-WAIVE-05).
 *
 *   waiveInputs({ confirm: true, by: "grokbot" })  // { confirm: true, by: "grokbot" }
 */
export function waiveInputs(flags: Record<string, string | true | string[]>): Record<string, unknown> {
  const confirm = flags.confirm === true;
  if (flags.by !== undefined && !confirm) throw new ControlFailure("invalid_input", "--by records who marked an activity complete; it needs --confirm.", 2);
  if (flags.by !== undefined && !validBy(flags.by)) throw new ControlFailure("invalid_input", "--by takes a name of 1 to 64 printable characters.", 2);
  return { confirm, ...(typeof flags.by === "string" ? { by: flags.by } : {}), ...(flags["without-sending-reply"] ? { without_sending_reply: true } : {}) };
}

/** `kiln model`'s journal inputs: the phase, a requirements stage, the Audits, Preflight or Pull request choice, and a choice or a return to the default. */
function modelInputs(flags: Record<string, string | true | string[]>): Record<string, unknown> {
  return { ...(typeof flags.phase === "string" ? { phase: flags.phase } : typeof flags.stage === "string" ? { stage: flags.stage, ...(flags.remember ? { remember: true } : {}) } : flags.preflight ? { preflight: true } : flags["pull-request"] ? { pull_request: true } : { audits: true }), ...(flags["use-default"] ? { use_default: true } : choiceInputs(flags)) };
}

/** The model choice `--agent`, `--model` and `--effort` give; none of them gives none. */
function choiceInputs(flags: Record<string, string | true | string[]>): Record<string, unknown> {
  return { ...(flags.agent === undefined ? {} : { agent_id: flags.agent }), ...(flags.model === undefined ? {} : { model: flags.model }), ...(typeof flags.effort === "string" ? { effort: flags.effort } : {}) };
}

/** The saved record as it is now, for naming a waiver's activity and source; the target's snapshot when it cannot be reread. */
function freshRecord(work: SavedWork): SavedWork["record"] {
  try { return readWork(work.root, work.directory).record; } catch { return work.record; }
}

interface FolderMissingFacts { repositories: { saved_folder: string; state: string; holds: string | null }[]; set_up_again: { argv: string[] } }
/** `kiln status`'s lead while a folder is missing: no phase progress from the saved plan (AC-GONE-02). */
function folderMissingText(heading: string, facts: FolderMissingFacts): string {
  const failing = facts.repositories.filter(r => r.state !== "in_place");
  return [heading, "Folder missing · nothing has run", ...failing.map(r => `  ${r.saved_folder}  ${r.state === "missing" ? "missing" : r.state === "holds_something_else" ? `holds something else${r.holds ? ` (${r.holds})` : ""}` : "couldn’t check"}`), `Set the run up again: ${facts.set_up_again.argv.join(" ")}`].join("\n");
}

/** A run's Kiln as the home screen shows it (Kiln Requirements Stages AC-HOME-05), read as `kiln status` reads it. */
export type RunState = "working" | "waiting_for_you" | "paused" | "not_running" | "unreadable";

/**
 * A live Kiln's state on its home line, from its feature state: a session working or waiting for
 * usage is working; paused is paused; everything else (Needs you, either review, a run open before
 * Start, a missing folder, complete) waits for the person.
 *
 *   runStateOf("early_review")  // "waiting_for_you"
 */
export function runStateOf(feature: string): RunState {
  return feature === "paused" ? "paused" : feature === "implementing" || feature === "waiting" ? "working" : "waiting_for_you";
}

/**
 * Probes a saved run's Kiln: not running when no live holder has its lock; otherwise its state
 * from the authenticated status route, or unreadable with its address when it doesn't answer, or
 * answers without saying what state it is in.
 *
 *   await probeRun(work)  // { state: "waiting_for_you", address: "http://127.0.0.1:4712/return-labels", feature: "early_review" }
 */
export interface RunProbe {
  state: RunState; address?: string; feature?: string;
  /** A run with the status `line` says what the home shows for it (Kiln Home Status and Navigation). */
  line?: RunLine;
  /** Whether the run follows a live home screen (Kiln Home Status and Navigation, "One Tab"). */
  followsHome?: boolean;
  /** The run's control address and whether it takes the home's message (`home` in its features). */
  controller?: string;
  takesHome?: boolean;
}

export async function probeRun(work: SavedWork, deadline = Date.now() + 2000): Promise<RunProbe> {
  let owner: Controller;
  try { owner = await controller(work, deadline); } catch { return { state: "unreadable" }; }
  if (owner.state === "stopped") return { state: "not_running" };
  const folder = (work.record.origin?.path ?? work.record.prdDirectory ?? "").split("/").at(-1) ?? "";
  const address = `${owner.address}/${folder}`;
  if (owner.state !== "reachable") return { state: "unreadable", address };
  try {
    const answer = await request(work, owner, "status", Math.max(1, deadline - Date.now()));
    const { state: feature, line } = answer as { state?: unknown; line?: RunLine };
    // The status route's error answer has no state. One whose view couldn't be put together has no line, and gives the last state saved.
    if (typeof feature !== "string" || (line ? typeof line.working !== "boolean" : !answer.ok && feature !== "folder_missing")) return { state: "unreadable", address };
    const follows = (answer as { follows_home?: unknown }).follows_home;
    return { state: runStateOf(feature), address, feature, ...(line ? { line } : {}), ...(typeof follows === "boolean" ? { followsHome: follows } : {}), controller: owner.address, takesHome: owner.features?.includes("home") ?? false };
  } catch { return { state: "unreadable", address }; }
}

/**
 * Sends a home screen's message to a run (Kiln Home Status and Navigation, "Interfaces",
 * `POST /api/control/v1/home`), with the run's own token. Resolves with the run's answer, or
 * undefined when it didn't answer within five seconds.
 *
 *   await tellRun(work, "http://127.0.0.1:4712", message)  // { accepted: true, working: true, held: false }
 */
export async function tellRun(work: SavedWork, controller: string, message: unknown): Promise<{ accepted: boolean; working: boolean; held: boolean } | undefined> {
  try {
    const response = await fetch(`${controller}/api/control/v1/home`, { method: "POST", headers: { Origin: controller, "X-Kiln-Token": work.record.token, "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(5000), body: JSON.stringify(message) });
    if (!response.ok) return undefined;
    const answer = await response.json() as { accepted?: unknown; working?: unknown; held?: unknown };
    return { accepted: answer.accepted === true, working: answer.working === true, held: answer.held === true };
  } catch { return undefined; }
}
