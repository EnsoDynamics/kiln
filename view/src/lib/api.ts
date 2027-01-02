import type { PhasesRunChange } from "../../../src/state/phases-run.js";
import type { PhaseRecoveryTarget } from "../../../src/engine/phase-recovery.js";
// How the view talks to Kiln: the token the server wrote into the page, sent with every API
// request (technical design, "Local security"), and the engine's commands as plain requests.

import type { StartPause } from "../../../src/engine/start-from.js";
import type { PhaseDocumentView } from "../../../src/engine/engine.js";
import type { OutputLine } from "../../../src/session/session-output.js";
import type { Settings } from "../../../src/state/records.js";

export interface PageConfig {
  token: string;
  controlToken?: string;
  /** The phase the page shows and its own token, while more than one is in progress (Kiln Parallel Phases, "HTTP"). */
  phase?: { key: string; token: string };
  /** Every phase in progress by its key, with its own token, so each card acts on its own phase (Kiln Parallel Phases AC-PAGE-01). */
  phases?: Record<string, string>;
  /** The phase whose card or page was last acted on; the shown phase when none. */
  focus?: string;
  /** The number of the last snapshot or answer the tokens came from: Kiln counts both up as it writes them. */
  statusOrder?: number;
  /** The run has started: at a review a newer check of the repositories replaces the one before it. Before Start each reads them in turn. */
  started?: boolean;
  /** The view's path, `/<PRD folder name>`. */
  base: string;
}

export function pageConfig(document: Document): PageConfig {
  const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? "";
  return { token: meta("kiln-token"), base: meta("kiln-base") };
}

export type SettingsRowsView = import("../../../src/engine/snapshot.js").Snapshot["settingsRows"];
export type CommandAnswer = { ok: true; [key: string]: unknown } | { ok: false; reason: string; uncertain?: boolean; fieldErrors?: Record<string, string>;
  /** The refusal's code, when it has one. */ code?: string;
  /** The Settings tab as it is now, on a press made from an older one. */ settingsRows?: SettingsRowsView;
  /** A paused Start: what changed and when it is safe to go on (run restart AC-FROM-06). */ paused?: StartPause;
  /** The request never reached Kiln. */ unreachable?: true };

/** The actions on one phase, which name it while more than one is in progress. */
const ONE_PHASE_PATHS = ["/api/check-again", "/api/resume", "/api/carry-on", "/api/start-again", "/api/reopen-check", "/api/mark-complete", "/api/repository-location"];
/**
 * Points one-phase actions at the phase a card or phase page is about (AC-PAGE-01); `undefined`
 * returns them to the phase Kiln shows.
 *
 *   focusPhase(config, "4");  // Resume on phase 4's card sends X-Kiln-Phase: 4 with phase 4's token
 */
export function focusPhase(config: PageConfig, key: string | undefined): void {
  if (key === undefined) { delete config.focus; return; }
  config.focus = key;
  const token = config.phases?.[key];
  if (token !== undefined) config.phase = { key, token };
}
/**
 * Takes the status token an answer carries, so a second press can follow it before the next snapshot.
 * An answer can arrive after a snapshot Kiln wrote later. Its token is then an old one, which Kiln would refuse as stale.
 */
function takeStatusToken(config: PageConfig, response: Response, token: unknown, phase?: string): void {
  const order = Number(response.headers.get("X-Kiln-Order"));
  if (typeof token !== "string" || order < (config.statusOrder ?? 0)) return;
  config.statusOrder = order;
  if (phase === undefined) { config.controlToken = token; return; }
  if (config.phase?.key === phase) config.phase.token = token;
  if (config.phases && phase in config.phases) config.phases[phase] = token;
}
const pendingInstructions = new WeakMap<PageConfig, Map<string, { id: string; token: string; phase?: string }>>();
const actionQueues = new WeakMap<PageConfig, Map<string, Promise<void>>>();
/**
 * What an action waits its turn behind: the others for its phase, else for the run. A launch is
 * answered only once its session has begun or Kiln has stopped trying (Kiln Run It Again,
 * "Settling"), so Exit Kiln and Stop waiting wait for nothing and a pause only for another pause.
 * What reads the repositories again waits for the run's others, and holds up none of its kind.
 */
function queueOf(path: string, phase: string | undefined): string | undefined {
  if (path === "/api/exit" || path === "/api/exit/cancel" || path === "/api/stop-waiting") return undefined;
  if (path === "/api/pause" || path === "/api/live/pause-run" || path === "/api/live/cancel-pause-run") return "pause";
  return phase === undefined ? "run" : `phase ${phase}`;
}
/** Answered only once Kiln has read every repository again, so none of them holds up another, or a settings change (Kiln Start the Build Repositories AC-LIST-02, AC-HOLD-02). */
const READS_REPOSITORIES = ["/api/start/check", "/api/repository-location", "/api/repository-location/change"];
/** Every request of those still unanswered. Each other action on the run waits for them before it takes its turn, so a settings change passes it. */
const repositoryReads = new WeakMap<PageConfig, Set<Promise<unknown>>>();
/** `whole` sends a one-phase path for the whole run, naming no phase: Check again on a stop of the whole run. */
export async function send(config: PageConfig, method: "POST" | "DELETE", path: string, body?: unknown, whole = false): Promise<CommandAnswer> {
  // The phase it was pressed for, whichever one the page shows when its turn comes.
  const phase = ONE_PHASE_PATHS.includes(path) && !whole ? config.phase : undefined;
  const queue = queueOf(path, phase?.key);
  if (queue === undefined) return sendInstruction(config, method, path, body, phase);
  let queues = actionQueues.get(config);
  if (!queues) { queues = new Map(); actionQueues.set(config, queues); }
  const reads = repositoryReads.get(config) ?? new Set();
  if (queue === "run" && config.started && READS_REPOSITORIES.includes(path)) {
    repositoryReads.set(config, reads);
    const read = (queues.get(queue) ?? Promise.resolve()).then(() => sendInstruction(config, method, path, body, undefined));
    reads.add(read);
    try { return await read; } finally { reads.delete(read); }
  }
  if (queue === "run" && path !== "/api/settings" && reads.size) await Promise.all(reads);
  const previous = queues.get(queue);
  let release!: () => void;
  const current = new Promise<void>(resolve => { release = resolve; }); queues.set(queue, current);
  await previous;
  try { return await sendInstruction(config, method, path, body, phase && { key: phase.key, token: config.phases?.[phase.key] ?? phase.token }); }
  finally { release(); if (queues.get(queue) === current) queues.delete(queue); }
}
async function sendInstruction(config: PageConfig, method: "POST" | "DELETE", path: string, body: unknown, shown: PageConfig["phase"]): Promise<CommandAnswer> {
  const key = JSON.stringify([method, path, body, shown?.key]);
  let instructions = pendingInstructions.get(config);
  if (!instructions) { instructions = new Map(); pendingInstructions.set(config, instructions); }
  const instruction = instructions.get(key) ?? (shown ? { id: crypto.randomUUID(), token: shown.token, phase: shown.key } : config.controlToken ? { id: crypto.randomUUID(), token: config.controlToken } : undefined);
  if (instruction) instructions.set(key, instruction);
  try {
    const response = await fetch(path, {
      method,
      headers: { "X-Kiln-Token": config.token, ...(instruction ? { "X-Kiln-Status": instruction.token, "X-Kiln-Command-Id": instruction.id, ...(instruction.phase === undefined ? {} : { "X-Kiln-Phase": instruction.phase }) } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const answer = (await response.json()) as Record<string, unknown>;
    // An instruction whose saved receipt says it failed is settled, whatever the status: pressing again is a new one.
    const settled = answer.retryWithNewCommand === true || (answer.operation as { state?: string } | undefined)?.state === "failed";
    const uncertain = answer.code === "operation_indeterminate" || (response.status >= 500 && !settled);
    if (response.ok || settled) takeStatusToken(config, response, answer.controlToken, instruction?.phase);
    if (!uncertain) instructions.delete(key);
    return response.ok ? { ...answer, ok: true } : { ok: false, reason: String(answer.reason ?? response.statusText), ...(uncertain ? { uncertain: true } : {}), ...(answer.fieldErrors ? { fieldErrors: answer.fieldErrors as Record<string, string> } : {}), ...(typeof answer.code === "string" ? { code: answer.code } : {}), ...(answer.paused ? { paused: answer.paused as StartPause } : {}), ...(answer.settingsRows ? { settingsRows: answer.settingsRows as SettingsRowsView } : {}) };
  } catch (error) {
    return { ok: false, uncertain: true, unreachable: true, reason: `${(error as Error).message}${instruction ? ` Instruction ${instruction.id} may have been accepted; repeating this action will inspect or replay the same instruction.` : ""}` };
  }
}

/**
 * A change to a PRD's settings. `steps` names only the optional steps being changed, true for on (Kiln
 * Optional Implementation Steps, "HTTP"); `auditLoops` only the limit being changed; `earlyMergeTargets`
 * and `autoMergeTargets` exactly the repositories and base branches the question named (Kiln Follow Your
 * Run UI AC-SETTINGS-04; Kiln Start the Build Repositories AC-MERGE-02).
 */
export type SettingsPageChange = Partial<Omit<Settings, "phasesRun" | "auditLoops">> & { phasesRun?: PhasesRunChange; auditLoops?: { deliveryLimit?: number; testLimit?: number }; start?: { from: "new" | "existing"; bringUpToDate: boolean }; steps?: { deliverableReview?: boolean; testHardening?: boolean; refactorPass?: boolean }; earlyMerges?: boolean; earlyMergeTargets?: { repository: string; baseBranch: string }[]; autoMergeTargets?: { repository: string; baseBranch: string }[] };
export const changeSettings = (config: PageConfig, change: SettingsPageChange) => send(config, "POST", "/api/settings", change);
/** Start submits the preview the page showed; `start_changed` with `paused` when the chosen branch may be in use (run restart "Start", AC-FROM-06). */
/** The answer to where a repository is, before Start (find repositories anywhere "HTTP"). */
export const locateRepository = (config: PageConfig, repository: string, folder: string) => send(config, "POST", "/api/repository-location", { repository, folder });
export const changeRepositoryLocation = (config: PageConfig, repository: string) => send(config, "POST", "/api/repository-location/change", { repository });
/** Check again on the start card: everything that can hold the start is read afresh. */
export const checkStart = (config: PageConfig) => send(config, "POST", "/api/start/check");
export const start = (config: PageConfig, refinementConfirmed: boolean, previewId?: string) => send(config, "POST", "/api/start", { ...(refinementConfirmed ? { refinementConfirmed: true } : {}), ...(previewId ? { previewId } : {}) });
export const pause = (config: PageConfig) => send(config, "POST", "/api/pause");
export const keepGoing = (config: PageConfig) => send(config, "DELETE", "/api/pause");
export const checkAgain = (config: PageConfig) => send(config, "POST", "/api/check-again");
/** Check again on a stop of the whole run, which names no phase (Kiln Parallel Phases AC-PAGE-01). */
export const checkAgainRun = (config: PageConfig) => send(config, "POST", "/api/check-again", undefined, true);
/** Stop waiting and check the run (Kiln Run It Again AC-HOLD-03): releases the instruction Kiln can't tell the result of, starting nothing. */
export const stopWaiting = (config: PageConfig) => send(config, "POST", "/api/stop-waiting");
/** Check again on the Folder missing page (missing worktree recovery AC-SETUP-06). */
export const checkFolders = (config: PageConfig) => send(config, "POST", "/api/folder-setup/check");
/** A Folder missing setup request: its answer as sent, uncertain only when no answer arrived. */
async function folderSetup(config: PageConfig, path: string, body: unknown): Promise<CommandAnswer> {
  try {
    const response = await fetch(path, { method: "POST", headers: { "X-Kiln-Token": config.token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json()) as Record<string, unknown>;
    return response.ok ? { ...answer, ok: true } : { ...answer, ok: false, reason: String(answer.reason ?? response.statusText) };
  } catch (error) { return { ok: false, uncertain: true, reason: `${(error as Error).message} Start may have been accepted; pressing it again repeats the same instruction.` }; }
}
/** One change to the setup panel's draft; nothing is saved (missing worktree recovery AC-SETUP-01, AC-SAFE-01). */
export const changeFolderPanel = (config: PageConfig, change: { start: "base" | "branch"; fields: Record<string, unknown> }) => folderSetup(config, "/api/folder-setup/panel", change);
/** Start on the Folder missing page, with the facts and preview it was pressed on (AC-SETUP-04, AC-SETUP-05, AC-SAFE-01). */
export const startFolderSetup = (config: PageConfig, body: { commandId: string; factsId: string; previewId: string; start: "base" | "branch"; fields: Record<string, unknown> }) => folderSetup(config, "/api/folder-setup/start", body);
export const refreshMetadata = (config: PageConfig) => send(config, "POST", "/api/metadata/refresh");
/** One phase's model, or this PRD's Audits choice; "default" returns it to Model defaults (Kiln Phase Model Tiers AC-PICK-03, AC-OTHER-01). */
export const changeModel = (config: PageConfig, target: { phase: string } | { stage: string } | "audits" | "preflight" | "pull_request", choice: { agentId: string; model: string; effort?: string } | "default", remember = false) => send(config, "POST", "/api/model", { target, choice, ...(remember ? { remember: true } : {}) });
/** Read again (Kiln Requirements Stages AC-PLAN-03). */
export const readPlanAgain = (config: PageConfig) => send(config, "POST", "/api/requirements-plan/read");
type ModelDefaultsView = import("../../../src/models/model-defaults-edit.js").ModelDefaultsView;
type SaveTarget = import("../../../src/models/settings-change.js").SaveTarget;
type ModelsTableView = import("../../../src/engine/models-tab.js").ModelsTableView;
type ModelsTabView = import("../../../src/engine/models-tab.js").ModelsTabView;
type RowStarts = import("../../../src/models/model-defaults-edit.js").RowStarts;
/**
 * One view of Model defaults, or why it can't be shown (Kiln Accounts and Usage, "Interfaces",
 * HTTP). A save's answer says where it went (`saved`) and may carry a `notice`. A refusal keeps
 * its HTTP `status` (0 when no answer came); `unreadable` is the 409 that names the file that
 * can't be read (`source`), with whether its one write is allowed (`canRestore`).
 *
 *   await saveModelDefaults(config, "this_prd", { fallback: { use: "never" } })
 *   // { ok: true, view: { view: "this_prd", follows: true, … }, saved: { target: "this_prd", followsAgain: true } }
 */
export type ModelDefaultsAnswer =
  | { ok: true; view: ModelDefaultsView; table: ModelsTableView; starts: RowStarts; /** The PRD's Models tab after a save. */ modelsTab?: ModelsTabView; notice?: string; saved?: { target: SaveTarget; followsAgain?: true } }
  | { ok: false; status: number; reason: string; code?: string; source?: "defaults" | "prd"; canRestore: boolean; unreadable: boolean; revision?: string; /** The tab as it is now, on a press made from an older one. */ modelsTab?: ModelsTabView };

async function modelDefaultsRequest(config: PageConfig, path: string, body?: unknown): Promise<ModelDefaultsAnswer> {
  try {
    const response = await fetch(path, { ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }), headers: { "X-Kiln-Token": config.token, ...(body === undefined ? {} : { "Content-Type": "application/json" }) } });
    const answer = await response.json() as Record<string, unknown>;
    if (response.ok) {
      const saved = answer.saved as { target: SaveTarget; followsAgain?: true } | undefined;
      return { ok: true, view: answer as never, table: answer.table as ModelsTableView, starts: answer.starts as RowStarts, ...(answer.modelsTab ? { modelsTab: answer.modelsTab as ModelsTabView } : {}), ...(typeof answer.notice === "string" ? { notice: answer.notice } : {}), ...(saved ? { saved } : {}) };
    }
    const source = answer.source === "defaults" || answer.source === "prd" ? answer.source : undefined;
    return { ok: false, status: response.status, reason: String(answer.reason ?? response.statusText), ...(typeof answer.code === "string" ? { code: answer.code } : {}), ...(source ? { source } : {}), ...(typeof answer.revision === "string" ? { revision: answer.revision } : {}), ...(answer.modelsTab ? { modelsTab: answer.modelsTab as ModelsTabView } : {}), canRestore: answer.canRestore === true, unreadable: response.status === 409 && source !== undefined };
  } catch (error) { return { ok: false, status: 0, reason: (error as Error).message, canRestore: false, unreadable: false }; }
}
/** One view of Model defaults as the files say now: the settings in force, or with `view` Model defaults (`every_prd`) or this PRD's settings in force (`this_prd`) (AC-VIEW-01, AC-VIEW-05). */
export const modelDefaults = (config: PageConfig, view?: SaveTarget) => modelDefaultsRequest(config, view ? `/api/model-defaults?view=${view}` : "/api/model-defaults");
/** Saves one change for every PRD on this computer or for this PRD only, at once (AC-VIEW-02). The page sends no revision: it keeps no draft. */
export const saveModelDefaults = (config: PageConfig, target: SaveTarget, changes: import("../../../src/models/settings-change.js").SettingsChange) => modelDefaultsRequest(config, "/api/model-defaults", { save: { target, changes } });
/** Forgets the model saved for a stage's skill on every PRD, as unticking Use this for {skill} on every PRD does (AC-KEEP-01). */
export async function forgetSkillChoice(config: PageConfig, skill: string): Promise<CommandAnswer> {
  const answer = await modelDefaultsRequest(config, "/api/model-defaults", { forget: { skill } });
  return answer.ok ? { ok: true } : { ok: false, reason: answer.reason };
}
/** Go back to my defaults on the Models tab, for the tab the page showed: the PRD follows Model defaults again (Kiln Follow Your Run UI AC-DEFAULTS-02). */
export const useModelDefaults = (config: PageConfig, revision?: string) => modelDefaultsRequest(config, "/api/model-defaults", { useDefaults: true, ...(revision === undefined ? {} : { revision }) });
/** Save as my defaults on the Models tab, for the tab the page showed. */
export const saveModelsAsDefaults = (config: PageConfig, revision: string) => modelDefaultsRequest(config, "/api/model-defaults", { saveAsDefaults: true, revision });
/**
 * The Settings tab's two default buttons, for the tab the page showed, and Kiln's own settings in
 * place of a saved file that can't be read (Kiln Follow Your Run UI AC-DEFAULTS-01, AC-DEFAULTS-02).
 * An answer carries `settingsRows`, the tab as it then stands.
 *
 *   await settingsDefaults(config, { action: "save", revision: snapshot.settingsRows.revision })
 */
export const settingsDefaults = (config: PageConfig, press: { action: "save" | "go_back"; revision: string } | { action: "replace_unreadable" }) => send(config, "POST", "/api/settings-defaults", press);
/** Resume at Needs you, with the person's note when they wrote one (usage-limit recovery AC-RESUME-02, 03). */
export const resume = (config: PageConfig, note: string, bringUpToDate = false) => send(config, "POST", "/api/resume", { ...(note.trim() === "" ? {} : { note }), bringUpToDate });
/** Resume now, during a wait; it takes no note (usage-limit recovery AC-LIMIT-02). */
export const resumeNow = (config: PageConfig) => send(config, "POST", "/api/resume");
/** Ticks or unticks Needs you's confirmation that the changes outside the workspace were dealt with (multi-repo AC-OUTSIDE-03). */

/** A page of a session's output: the lines before `before` (all, when absent), at most `limit` (AC-WATCH-05, AC-WATCH-10). */
export async function outputPage(config: PageConfig, sessionId: string, before?: number, limit = 200, executionId?: string): Promise<{ lines: OutputLine[]; total: number }> {
  const query = new URLSearchParams({ ...(executionId ? { executionId } : {}), limit: String(limit), ...(before === undefined ? {} : { before: String(before) }) });
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/output?${query}`, { headers: { "X-Kiln-Token": config.token } });
  if (!response.ok) throw new Error(`Couldn't load the session's output: ${response.status} ${response.statusText}`);
  return (await response.json()) as { lines: OutputLine[]; total: number };
}

/** The steps and commits of work that isn't running, which no snapshot carries. */
export async function workRecord(config: PageConfig, key: string, executionId?: string): Promise<NonNullable<Awaited<ReturnType<import("../../../src/engine/engine.js").Engine["workRecord"]>>>> {
  const response = await fetch(`/api/work/${encodeURIComponent(key)}/record${executionId ? `?${new URLSearchParams({ executionId })}` : ""}`, { headers: { "X-Kiln-Token": config.token } });
  if (!response.ok) throw new Error(`Couldn't load this work's commits: ${response.status} ${response.statusText}`);
  return await response.json() as Awaited<ReturnType<typeof workRecord>>;
}

/** One phase's document as it stands now, or why it can't be shown (AC-PLAN-05). */
export async function phaseDocument(config: PageConfig, phaseId: string): Promise<{ ok: true; document: PhaseDocumentView } | { ok: false; reason: string }> {
  let response: Response;
  try { response = await fetch(`/api/phases/${encodeURIComponent(phaseId)}/document`, { headers: { "X-Kiln-Token": config.token } }); }
  catch { return { ok: false, reason: "Kiln isn’t answering, so the phase’s document can’t be read." }; }
  const body = await response.json() as PhaseDocumentView & { reason: string };
  return response.ok ? { ok: true, document: body } : { ok: false, reason: body.reason };
}

/** Every message a person sent to one session, newest first, with what became of it. */
export async function liveMessages(config: PageConfig, sessionId: string): Promise<import("../../../src/control/commands.js").Receipt[]> {
  const receipts: import("../../../src/control/commands.js").Receipt[] = [];
  let before: string | undefined;
  do {
    const response = await fetch(`/api/live/messages?${new URLSearchParams({ sessionId, ...(before ? { before } : {}) })}`, { headers: { "X-Kiln-Token": config.token }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Couldn't load the messages to this session: ${response.status} ${response.statusText}`);
    const page = await response.json() as { receipts: typeof receipts; before?: string };
    receipts.push(...page.receipts);
    before = page.before;
  } while (before);
  return receipts;
}

/** Human confirmation is separate from Resume and applies only to this execution. */
export const authorizeDevelopmentTarget = (config: PageConfig, body: { executionId: string; authorizationRevision: number; target: import("../../../src/state/development-delivery.js").MergeTarget }) => send(config, "POST", "/api/development-authorization", body);

export const billingApproval = (config: PageConfig, action: "approval", body: { executionId: string; readingId?: string; approved?: true; kind?: "warning" | "paid"; decisionId?: string }) => send(config, "POST", `/api/billing/${action}`, body);

/** Target-bound manual implementation recovery. Only reply supplies note. */
export const resumePhase = (config: PageConfig, target: PhaseRecoveryTarget, note?: string, bringUpToDate = false) => sendHandBack(config, target, "resume", note, bringUpToDate);
export const verifyPhase = (config: PageConfig, target: PhaseRecoveryTarget, intent: "verify" | "advance") => sendHandBack(config, target, intent);

/**
 * Mark complete (waivers AC-WAIVE-03, AC-WAIVE-04) on the check run it was offered on, with the
 * page's status token like Check again. A live hand-back sends its live target.
 *
 *   markComplete(config, { checkRunId: offer.checkRunId })
 *   // { ok: true, outcome: "check_results_changed", changes: [{ check: "Pushed", subject: "example-app", change: "newly_failing", after: "…" }] }
 */
export const markComplete = (config: PageConfig, body: { checkRunId: string; target?: import("../../../src/live/target.js").LiveTarget; withoutSendingReply?: true }) => send(config, "POST", "/api/mark-complete", body);
/** Continue in normal order on a stop of the whole run, sent with no phase so it acts on that stop (Kiln Parallel Phases AC-PAGE-01, AC-CLI-01). */
export const markCompleteRun = (config: PageConfig, checkRunId: string) => send(config, "POST", "/api/mark-complete", { checkRunId }, true);

/**
 * Pause now (`take-over`) and Cancel pause and keep going (`cancel-take-over`): one instruction
 * identity kept only while the answer is uncertain (no response, or a 5xx), so a retry replays it,
 * and forgotten after a definite answer, so a Pause now pressed after a Cancel is a new
 * instruction (Kiln Pause Now, "Design Decisions").
 *
 *   await cancelTakeOver(config, live.target, live.takeover!.instructionId)
 *   // { ok: true, receipt, outcome: "takeover_withdrawn" }, or { ok: false, reason: "Kiln had already paused. …" }
 */
const liveInstructionIds = new Map<string, string>();
async function sendLiveInstruction(config: PageConfig, path: string, key: string, body: Record<string, unknown>): Promise<CommandAnswer> {
  const instructionId = liveInstructionIds.get(key) ?? crypto.randomUUID();
  liveInstructionIds.set(key, instructionId);
  const answer = await send(config, "POST", path, { instructionId, ...body });
  if (answer.ok || !answer.uncertain) liveInstructionIds.delete(key);
  return answer;
}
export const takeOver = (config: PageConfig, target: import("../../../src/live/target.js").LiveTarget): Promise<CommandAnswer> =>
  sendLiveInstruction(config, "/api/live/take-over", JSON.stringify(["take-over", target]), { target });
export const cancelTakeOver = (config: PageConfig, target: import("../../../src/live/target.js").LiveTarget, takeoverInstructionId: string): Promise<CommandAnswer> =>
  sendLiveInstruction(config, "/api/live/cancel-take-over", JSON.stringify(["cancel-take-over", target, takeoverInstructionId]), { target, takeoverInstructionId });

/**
 * The run's Pause now (Kiln Parallel Phases AC-STOP-02) and its Cancel: one instruction over the
 * running phases the page showed, kept while its answer is uncertain like a single Pause now.
 *
 *   await pauseRun(config, snapshot.pause.runOffer!.targets)
 *   // { ok: true, receipt, outcome: "run_pause_requested" }
 *   await cancelPauseRun(config, run.instructionId, run.targets)
 *   // { ok: true, receipt, outcome: "run_pause_withdrawn" }, or { ok: false, reason: "Kiln had already paused. …" }
 */
export const pauseRun = (config: PageConfig, targets: import("../../../src/live/target.js").LiveTarget[]): Promise<CommandAnswer> =>
  sendLiveInstruction(config, "/api/live/pause-run", JSON.stringify(["pause-run"]), { targets });
export const cancelPauseRun = (config: PageConfig, runInstructionId: string, targets: import("../../../src/live/target.js").LiveTarget[]): Promise<CommandAnswer> =>
  sendLiveInstruction(config, "/api/live/cancel-pause-run", JSON.stringify(["cancel-pause-run", runInstructionId]), { runInstructionId, targets });

/**
 * Resume them all (Kiln Follow Your Run UI AC-PAUSE-03): every phase the run's one pause stopped goes
 * on, each as its own Resume would without a note.
 *
 *   await resumeAll(config, snapshot.pause.resumeAll!.pauseInstructionId)
 *   // { ok: true, receipt }, or { ok: false, reason } with none left to resume
 */
export const resumeAll = (config: PageConfig, pauseInstructionId: string): Promise<CommandAnswer> =>
  sendLiveInstruction(config, "/api/live/resume-all", JSON.stringify(["resume-all", pauseInstructionId]), { pauseInstructionId });

const handBackIds = new Map<string, string>();
async function sendHandBack(config: PageConfig, target: PhaseRecoveryTarget, action: "resume" | "verify" | "advance", note?: string, bringUpToDate = false): Promise<CommandAnswer> {
  const key = JSON.stringify([target, action, note]);
  const id = handBackIds.get(key) ?? crypto.randomUUID();
  handBackIds.set(key, id);
  const answer = await send(config, "POST", action === "resume" ? "/api/resume" : "/api/check-again", {
    target: target.live ?? target, ...(target.live ? { instructionId: id } : {}),
    ...(action === "resume" ? { ...(note === undefined ? {} : { note }), bringUpToDate } : { intent: action, ...(action === "advance" ? { withoutSendingReply: true } : {}) }),
  });
  if (!(!answer.ok && answer.uncertain)) handBackIds.delete(key);
  return answer;
}

const continuationCommands = new WeakMap<PageConfig, Map<string, { commandId: string; statusToken: string }>>();
/** A lost response retries the exact displayed proposal and original command identity. */
/**
 * The check for new phases on a finished run (Kiln After Delivery AC-WAIT-02): the page's one request
 * when it loads, or a person's Check now or Check for new phases (`press`). Answers the check, or why not.
 */
export async function checkForNewPhases(config: PageConfig, press: boolean): Promise<{ check?: import("../../../src/engine/completed-plan-discovery.js").CompletedPlanCheck; reason?: string }> {
  const response = await fetch("/api/continuation/check", { method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": config.token }, body: press ? JSON.stringify({ press: true }) : "{}" });
  const answer = await response.json() as { check?: import("../../../src/engine/completed-plan-discovery.js").CompletedPlanCheck; reason?: string; controlToken?: string };
  // The answer is shown before the next snapshot arrives, so it brings the status token that goes with it.
  takeStatusToken(config, response, answer.controlToken);
  return answer;
}

/** A choice under Start from: saved, and answered with the check made for it (Kiln Pick Up Work Built by Hand AC-PICKUP-06). */
export async function chooseStartFrom(config: PageConfig, choice: import("../../../src/engine/finished-start-from.js").StartFromChoice): Promise<{ check?: import("../../../src/engine/completed-plan-discovery.js").CompletedPlanCheck; reason?: string }> {
  const response = await fetch("/api/continuation/start-from", { method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": config.token }, body: JSON.stringify(choice) });
  const answer = await response.json() as { check?: import("../../../src/engine/completed-plan-discovery.js").CompletedPlanCheck; reason?: string; controlToken?: string };
  takeStatusToken(config, response, answer.controlToken);
  return answer;
}

export async function continueFeature(config: PageConfig, executionId: string, key: { proposalId: string } | { acceptanceId: string }): Promise<CommandAnswer> {
  if (!config.controlToken) return { ok: false, reason: "Wait for a current status before continuing." };
  let commands = continuationCommands.get(config);
  if (!commands) { commands = new Map(); continuationCommands.set(config, commands); }
  const identity = JSON.stringify([executionId, key]);
  const command = commands.get(identity) ?? { commandId: crypto.randomUUID(), statusToken: config.controlToken };
  commands.set(identity, command);
  const answer = await send(config, "POST", "proposalId" in key ? "/api/continuation/accept" : "/api/continuation/retry", { ...key, executionId, ...command });
  if (answer.ok || !answer.uncertain) commands.delete(identity);
  return answer;
}

const continuationGrants = new WeakMap<PageConfig, Map<string, { commandId: string; statusToken: string }>>();
export async function authorizeContinuation(config: PageConfig, executionId: string, proposalId: string, authorizationRevision: number, target: import("../../../src/state/development-delivery.js").MergeTarget): Promise<CommandAnswer> {
  if (!config.controlToken) return { ok: false, reason: "Wait for a current status before authorizing." };
  let commands = continuationGrants.get(config); if (!commands) { commands = new Map(); continuationGrants.set(config, commands); }
  const key = JSON.stringify([executionId, proposalId, target]);
  const identity = commands.get(key) ?? { commandId: crypto.randomUUID(), statusToken: config.controlToken }; commands.set(key, identity);
  const answer = await send(config, "POST", "/api/development-authorization", { executionId, proposalId, authorizationRevision, target, ...identity });
  if (answer.ok || !answer.uncertain) commands.delete(key); return answer;
}

/** Send reply & continue (run restart AC-CARRY-05): the reply is optional; a held page sends its live target and acknowledgements. */
export const carryOn = (config: PageConfig, body: { note?: string; target?: PhaseRecoveryTarget | import("../../../src/live/target.js").LiveTarget; reviewedReceiptIds?: string[]; bringUpToDate?: boolean }) => send(config, "POST", "/api/carry-on", body);
/** Start Phase N again (run restart AC-CASE-02). */
export const startAgain = (config: PageConfig, bringUpToDate = false) => send(config, "POST", "/api/start-again", { bringUpToDate });
/** The reset confirmation's facts, read when it opens (run restart "The confirmation"). */
export async function resetPreview(config: PageConfig): Promise<import("../../../src/engine/reset.js").ResetPreview | { error: string }> {
  try {
    const response = await fetch("/api/reset/preview", { headers: { "X-Kiln-Token": config.token } });
    return response.ok ? await response.json() as import("../../../src/engine/reset.js").ResetPreview : { error: String(((await response.json()) as { reason?: string }).reason ?? response.statusText) };
  } catch (error) { return { error: (error as Error).message }; }
}
type ModelChoice = import("../../../src/models/model-defaults.js").ModelChoice;
/** A choice as the picker holds it: Cursor with its parameters, any other agent by model and effort. */
export type AuditChoice = Extract<ModelChoice, { agentId: "cursor" }> | { agentId: string; model: string; effort?: string };
/**
 * Run the delivery audit again or Run the test audit again (Kiln Run It Again AC-AGAIN-01), with the
 * note and the choice Change holds, when there are any.
 *
 *   await runAuditAgain(config, { note: "The failing check is flaky.", choice: { agentId: "codex", model: "gpt-astra-1", effort: "high" } })
 */
export const runAuditAgain = (config: PageConfig, body: { note?: string; choice?: AuditChoice }) => send(config, "POST", "/api/run-audit-again", body);
/** Whether a choice held on that card could launch now, and how Kiln names it (AC-PAGE-04). It changes nothing, so it carries no command id. */
export async function previewAuditAgain(config: PageConfig, choice: AuditChoice): Promise<{ ok: true; choice?: import("../../../src/engine/activity-models.js").ChoiceView; available: boolean; reason?: string } | { ok: false; reason: string }> {
  try {
    const response = await fetch("/api/run-audit-again/preview", { method: "POST", headers: { "X-Kiln-Token": config.token, "Content-Type": "application/json" }, body: JSON.stringify({ choice }) });
    const answer = await response.json();
    return response.ok ? answer : { ok: false, reason: String(answer.reason ?? response.statusText) };
  } catch (error) { return { ok: false, reason: (error as Error).message }; }
}
/** Reset Kiln for this PRD, against the page's status token; answered once the new engine is published. */
export const reset = (config: PageConfig) => send(config, "POST", "/api/reset");
/** Check again on the carry-on card (run restart AC-CARRY-02). */
export const reopenCheckAgain = (config: PageConfig) => send(config, "POST", "/api/reopen-check");
export const merge = (config: PageConfig) => send(config, "POST", "/api/merge");

export const continueReview = (config: PageConfig) => send(config, "POST", "/api/review/continue");
export const startBuild = (config: PageConfig, confirmed: boolean) => send(config, "POST", "/api/build/start", { refinementConfirmed: confirmed });
export interface FeedbackOptions { stopAgain?: boolean; startBuild?: boolean; refinementConfirmed?: boolean }
/** Feedback to the requirements (Kiln Requirements Stages, "Feedback"): the feedback box and Send feedback at either review. */
export const sendFeedback = (config: PageConfig, text: string, options: boolean | FeedbackOptions = false) => {
  const { stopAgain = false, startBuild = false, refinementConfirmed = false } = typeof options === "boolean" ? { stopAgain: options } : options;
  return send(config, "POST", "/api/feedback", {
    text,
    ...(stopAgain ? { stopAgain: true } : {}),
    ...(startBuild ? { startBuild: true } : {}),
    ...(startBuild && refinementConfirmed ? { refinementConfirmed: true } : {}),
  });
};
/** Switch what happens once feedback sent at the final review is worked in (AC-FINAL-03). */
export const switchAfterFinalFeedback = (config: PageConfig, after: "review" | "build", refinementConfirmed = false) =>
  send(config, "POST", "/api/feedback/after", { after, ...(after === "build" && refinementConfirmed ? { refinementConfirmed: true } : {}) });
