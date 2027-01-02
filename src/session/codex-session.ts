// Protected durable Codex attempts. The engine's Git/document checks still decide delivery.
import { readCodexAccount } from "../agents/codex-metadata.js";
import { codexBillingSummary } from "../billing/codex.js";
import type { BillingSummary } from "../billing/inspection.js";
import { appendFileSync } from "node:fs";
import { realpathSync } from "node:fs";
import { isCodexModelItem, type CodexNotification } from "../models/start-line.js";
import { createHash, randomUUID } from "node:crypto";
import { readSessionRecord, writeSessionRecord, sessionStorageKey, type SessionRecord, type SessionRun, type CodexRunFacts } from "../state/records.js";
import { appendJsonLine, ensurePrivateDirectory } from "../state/state-files.js";
import { sessionFiles, type SessionControl } from "./claude-session.js";
import { CodexRpcError, CodexWorkRpc, codexRequestDecision, spawnCodexWorkServer, type CodexMessage, type CodexWorkServer } from "./codex-work-rpc.js";
import { assertCodexEffective, codexAccountProvenance, codexServerArguments, codexThreadParameters, prepareCodexLaunch, type CodexEffectiveSettings, type CodexLaunchOptions } from "./codex-launch-profile.js";
import { CodexHistoryRpc, type HistoryRpc } from "./codex-history-rpc.js";
import { CodexOwnedProcesses, OwnershipUnread, stopCodexOwnedProcesses } from "./codex-owned-processes.js";
import { readCodexTurnExecutions } from "./codex-turn-provenance.js";
import { CODEX_NATIVE_CLEANUP_WARNING, stopCodexBackgroundTerminals } from "./codex-background-terminals.js";
import { newSessionPrompt, requiredBackgroundWorkPrompt } from "./prompts.js";
import { toolQuestion } from "./session-question.js";
import { endOwnedLaunch, LAUNCH_CONTROLS, launchedIdentity, launchErrorText, LaunchFailed, LaunchRefused, spawnOwned, type LaunchControls, type LaunchSeries } from "./launch-end.js";
import { activityUsageRelease, CodexLaunchCancelled, CodexUsageRecoveryUnavailable, codexUsageRefusal, codexUsageRelease, consumeCodexUsage, recordCodexUsageProgress } from "./codex-usage.js";

interface Turn { id: string; status: string; error?: unknown; items?: { type: string; phase?: string; text?: string }[] }
const TERMINAL = new Set(["completed", "failed", "interrupted"]);
const activeSessions = new Set<string>();
export interface CodexSessionOptions extends Omit<CodexLaunchOptions, "choice"> {
  record: SessionRecord; stateDirectory: string; prompt: string; cause: SessionRun["cause"];
  note?: string;
  control?: NonNullable<SessionRun["control"]>;
  series?: LaunchSeries;
  launchControls?: LaunchControls;
  onSpawned?(control: SessionControl): void;
  /** Provider-native messages; the output adapter must not fabricate Claude events. */
  onEvent?(event: CodexMessage, at: string): void;
  onStderr?(text: string, at: string): void;
  onHistory?(threadId: string, turns: { id: string; items?: unknown[]; startedAt?: number | null }[]): void;
  beforeEnd?(): Promise<void>;
  /** Engine checks current authorization immediately before durable attempt allocation. */
  beforeStart?(): void | Promise<void>;
  onRecordChange?(): void;
  admitBilling?(summary: BillingSummary, env: NodeJS.ProcessEnv, accountReadFailed?: boolean): BillingSummary;
  checkBilling?(summary: BillingSummary): void;
  onBilling?(summary: BillingSummary): void;
  onSubmitted?(summary: BillingSummary): void;
  /** Kiln guidance, separate from provider-native events. Wire to terminal/browser in 3b2. */
  onWarning?(text: string): void;
  stopWaitMs?: number;
  /** A launch ending a wait for an activity that hasn't started: the activity's one-attempt record, the refusal's time, and how to save the record. */
  automaticAttempt?: { recovery: import("../state/records.js").CodexUsageRecovery; refusalAt: string; save: () => void };
}

async function turns(rpc: HistoryRpc, threadId: string): Promise<Turn[]> {
  const result: Turn[] = []; const cursors = new Set<string>(); let cursor: string | null = null;
  do {
    const page: { data: Turn[]; nextCursor: string | null } = await rpc.call<{ data: Turn[]; nextCursor: string | null }>("thread/turns/list", { threadId, cursor, limit: 100, itemsView: "full" });
    if (!Array.isArray(page.data) || page.data.length > 100 || !(page.nextCursor === null || typeof page.nextCursor === "string")) throw new Error("Incomplete Codex turn pagination.");
    result.push(...page.data); cursor = page.nextCursor;
    if (result.length > 100_000 || cursor !== null && (!cursor || cursors.has(cursor))) throw new Error("Codex turn history exceeds its bound or repeats a cursor.");
    if (cursor) cursors.add(cursor);
  } while (cursor !== null);
  return result;
}

/** Preflight failures allocate no run. Persistence always precedes a possibly effective call. */
export async function runCodexSession(options: CodexSessionOptions): Promise<SessionRun> {
  const { record } = options;
  if (record.agentId !== "codex") throw new Error("Codex cannot run or transfer another agent's session.");
  const key = `${options.stateDirectory}\0${record.sessionId}`;
  if (activeSessions.has(key)) throw new Error("This Codex session already has an active attempt.");
  activeSessions.add(key);
  try { return await execute(options); } finally { activeSessions.delete(key); }
}

async function execute(options: CodexSessionOptions): Promise<SessionRun> {
  const { record } = options;
  const saved = readSessionRecord(options.stateDirectory, sessionStorageKey(record), record.sessionId);
  if (saved?.runs.at(-1)?.endedAt === undefined && saved?.runs.length || record.runs.length && !record.runs.at(-1)!.endedAt) throw new Error("Reconcile the previous Codex attempt before dispatching work.");
  if (record.codex && realpathSync(options.cwd) !== record.codex.launchIntent.cwd) throw new Error("A Codex resume must keep its recorded working directory.");
  if (options.cause !== "launch" && !record.conversation?.threadId) throw new Error("Codex conversation identity is missing; use the fresh-session path.");
  if (options.cause === "launch" && record.runs.length) throw new Error("A Codex conversation cannot be silently replaced by a launch.");
  const previous = record.runs.at(-1);
  if (previous?.codex?.reconciliation === "ambiguous") throw new Error("Codex's prior dispatch is ambiguous. Check its authoritative history before resuming.");
  // A launch that failed before Codex was started left a run with none of its facts, so the last run with any says what may still be running.
  // Not being able to look refuses nothing, and the next launch looks again; a process that is still there holds the conversation.
  const started = record.runs.findLast(run => run.codex);
  if (started) await stopCodexOwnedProcesses(started).catch((error: Error) => { throw error instanceof OwnershipUnread ? new LaunchFailed(error.message) : error; });
  const env = { ...options.env, ...(record.conversation?.codexHome ? { CODEX_HOME: record.conversation.codexHome } : {}) };
  const subscriptionContinuation = options.cause !== "launch";
  const prepared = await prepareCodexLaunch({ ...options, env, choice: { model: record.model, ...(record.effort ? { effort: record.effort } : {}) } }, subscriptionContinuation);
  if (options.signal?.aborted) throw new Error("Kiln is stopping.");
  // A launch at the end of a wait for an activity that hasn't started is bounded by the activity's own record (Kiln Phase Model Tiers, "A Wait Before the Start").
  const attempt = options.cause === "launch" ? options.automaticAttempt : undefined;
  const releaseFor = (reading: typeof prepared.usage) => options.cause === "limit_resume" ? codexUsageRelease(record, record.runs.findLast(run => run.limitRefusal)!.limitRefusal!, reading) : attempt ? activityUsageRelease(attempt.recovery, { model: record.model, effort: record.effort }, attempt.refusalAt, reading) : undefined;
  let automaticRelease = releaseFor(prepared.usage);
  if (automaticRelease && automaticRelease.state !== "allowed") {
    writeSessionRecord(options.stateDirectory, record);
    attempt?.save();
    throw new CodexUsageRecoveryUnavailable(automaticRelease);
  }
  const observed = codexBillingSummary(prepared.usage);
  let billing = options.admitBilling?.(observed, env, prepared.usage.accountReadFailed) ?? observed;
  options.onBilling?.(billing);
  await options.beforeStart?.();
  const files = sessionFiles(options.stateDirectory, record);
  ensurePrivateDirectory(files.directory);
  const save = () => { writeSessionRecord(options.stateDirectory, record); options.onRecordChange?.(); };
  record.workingDirectory ??= prepared.profile.cwd;
  record.codex ??= { launchIntent: prepared.profile, originalAccount: prepared.account };
  const prompt = options.cause === "launch" ? newSessionPrompt(options.prompt, record.kind, prepared.profile.skills) : requiredBackgroundWorkPrompt(options.prompt);
  const now = () => new Date().toISOString();
  const facts: CodexRunFacts = { intentAt: now(), requested: prepared.choice, account: prepared.account, profile: prepared.profile, humanRequests: [], modelActivityAt: [], processOwner: randomUUID(), cleanupWarning: CODEX_NATIVE_CLEANUP_WARNING };
  options.checkBilling?.(billing);
  const run: SessionRun = { ...(options.control ? { control: { ...options.control, promptDigest: createHash("sha256").update(prompt).digest("hex") } } : {}), startedAt: facts.intentAt, cause: options.cause, ...options.series, handoff: "preparing", codex: facts, ...(options.note ? { note: options.note } : {}) };
  record.runs.push(run); save(); // No child exists until this durable intent succeeds.
  const terminals = new Map<string, Turn>();
  const terminalTimes = new Map<string, string>();
  const active = new Map<string, string>();
  let parentId = record.conversation?.threadId;
  let initializedWork = false;
  let admissionRefusal: SessionRun["preWorkRefusal"];
  /** Codex told Kiln of a turn since the prompt was sent. */
  let turnSeen = false;
  /** Gives back the permission to go on after a usage limit that this launch took. */
  let returnUsage: (() => void) | undefined;
  let changed!: () => void;
  let revision = 0;
  const wake = () => { revision++; changed?.(); };
  let stopping = false;
  let stopTimer: NodeJS.Timeout | undefined;
  const interrupt = () => {
    if (stopping) { rpc.fail(new Error("Codex stop grace shortened.")); return; }
    stopping = true;
    run.interruptedAt ??= now(); run.interruptedBy ??= "sigint"; save();
    for (const [threadId, turnId] of active) void rpc.call("turn/interrupt", { threadId, turnId }).catch(error => rpc.fail(error as Error));
    stopTimer = setTimeout(() => rpc.fail(new Error("Codex did not settle during the stop grace.")), options.stopWaitMs ?? 30_000);
    wake();
  };
  // Only a request with question text is one: a request Kiln doesn't know stops the run too, and is no question.
  const noteQuestion = (request: unknown) => {
    const asked = Array.isArray((request as { questions?: unknown }).questions) ? toolQuestion(request) : undefined;
    if (asked) run.question = asked;
  };
  const rememberChild = (id: unknown) => {
    if (typeof id !== "string" || !id || id === parentId) return;
    const known = record.conversation!.knownThreadIds ??= [];
    if (!known.includes(id)) { if (known.length >= 4096) throw new Error("Codex conversation tree exceeds its bound."); known.push(id); save(); }
  };
  const receive = (message: CodexMessage) => {
    const at = now();
    // Account replies are never sent through the work connection or logged here.
    if (message.method) {
      if (!message.method.endsWith("/delta")) appendJsonLine(files.events, { at, agentId: "codex", event: message });
      options.onEvent?.(message, at);
    }
    const params = message.params ?? {};
    if (message.method === "error" && typeof params.threadId === "string" && typeof params.turnId === "string" && typeof params.willRetry === "boolean") {
      (facts.errors ??= []).push({ at, threadId: params.threadId, turnId: params.turnId, error: params.error, willRetry: params.willRetry }); save();
    }
    if (message.method && message.id !== undefined) {
      const decision = codexRequestDecision(message.method);
      facts.humanRequests.push({ at, method: message.method, request: params, decision, stopped: decision.stop });
      if (decision.stop) noteQuestion(params);
      save();
      rpc.send({ id: message.id, ...(decision.result !== undefined ? { result: decision.result } : { error: decision.error }) });
      if (decision.stop) interrupt();
      return;
    }
    if (facts.dispatch && message.method && params.threadId === parentId && (params.turn !== undefined || params.turnId !== undefined)) turnSeen = true;
    if (message.method === "turn/started") {
      const turn = params.turn as Turn;
      if (typeof params.threadId === "string" && turn?.id) {
        active.set(params.threadId, turn.id);
        if (stopping) void rpc.call("turn/interrupt", { threadId: params.threadId, turnId: turn.id }).catch(error => rpc.fail(error as Error));
      }
    }
    if (message.method === "turn/completed") {
      const turn = params.turn as Turn;
      if (typeof params.threadId !== "string" || !turn?.id || !TERMINAL.has(turn.status)) throw new Error("Invalid Codex terminal turn.");
      terminals.set(`${params.threadId}:${turn.id}`, turn); active.delete(params.threadId); wake();
      terminalTimes.set(`${params.threadId}:${turn.id}`, at);
      if (params.threadId === parentId && facts.dispatch && !facts.dispatch.previousTurnIds.includes(turn.id) && (!facts.turnId || facts.turnId === turn.id)) {
        facts.terminal = { status: turn.status as "completed" | "failed" | "interrupted", ...(turn.error !== undefined ? { error: turn.error } : {}), at, modelActivityCount: facts.modelActivityAt.length }; save();
      }
    }
    if (message.method === "thread/started" && record.conversation) {
      const thread = params.thread as { id?: string; parentThreadId?: string };
      if (thread?.parentThreadId === parentId || record.conversation.knownThreadIds?.includes(thread?.parentThreadId ?? "")) rememberChild(thread.id);
    }
    // The first item the model issued starts the activity (Kiln Phase Model Tiers, "When an Activity Starts").
    if (facts.firstResponseAt === undefined && isCodexModelItem(message as CodexNotification)) {
      facts.firstResponseAt = at; record.firstResponseAt ??= at; save();
    }
    if (["item/started", "item/completed"].includes(message.method ?? "")) {
      const item = params.item as { type?: string; phase?: string; text?: string; questions?: unknown[]; receiverThreadIds?: string[]; agentThreadId?: string };
      if (!item) throw new Error("Codex item is missing.");
      for (const id of item.receiverThreadIds ?? []) rememberChild(id);
      if (item.agentThreadId) rememberChild(item.agentThreadId);
      const questions = [...(Array.isArray(item.questions) ? item.questions : [])];
      if (item.type === "agentMessage" && typeof item.text === "string") {
        if (message.method === "item/completed" && item.text.trim()) { facts.modelActivityAt.push(at); save(); }
        if (message.method === "item/completed" && params.threadId === parentId && item.phase === "final_answer") run.result = { subtype: "codex_final", isError: false, text: item.text };
        if (item.text.trimStart().startsWith("{")) { try { const parsed = JSON.parse(item.text) as { questions?: unknown[] }; if (Array.isArray(parsed.questions)) questions.push(...parsed.questions); } catch { /* Prose is not a structured question. */ } }
      }
      if (questions.length) { noteQuestion({ questions }); facts.humanRequests.push({ at, method: message.method!, request: params, decision: { interrupted: true }, stopped: true }); save(); interrupt(); }
    }
  };
  const server: CodexWorkServer = { executable: options.executable, args: codexServerArguments(facts.processOwner), cwd: prepared.profile.cwd, env: { ...env, KILN_CODEX_PROCESS_OWNER: facts.processOwner, ...(prepared.profile.powerShell ? { KILN_CODEX_JOB_POWERSHELL: prepared.profile.powerShell.executable } : {}) } };
  const spawned = await spawnOwned(() => spawnCodexWorkServer(server));
  if ("error" in spawned) {
    const { error } = spawned;
    run.spawnError = { code: error.code ?? "ERROR", message: error.message };
    facts.failure = `Could not start Codex work server. ${error.message}`;
    facts.cleanup = "tracked_processes_stopped";
    run.handoff = "not_started"; run.launchError = launchErrorText(facts.failure, env);
    await options.beforeEnd?.();
    run.endedAt = now(); save();
    return run;
  }
  const rpc = new CodexWorkRpc({ ...server, child: spawned.child, optionalAccountReads: subscriptionContinuation, onMessage: receive, onStderr: text => { appendFileSync(files.stderr, text, { mode: 0o600 }); options.onStderr?.(text, now()); } });
  const controls = options.launchControls ?? LAUNCH_CONTROLS;
  const owned = new CodexOwnedProcesses(run, save, error => rpc.fail(error), text => options.onWarning?.(text));
  const abort = () => interrupt();
  try {
    run.pid = rpc.child.pid!; save();
    run.processStartTime = await launchedIdentity(run.pid, "Codex", controls); save(); await owned.start();
    options.onWarning?.(CODEX_NATIVE_CLEANUP_WARNING);
    options.onSpawned?.({ pid: run.pid, interrupt, endTree: () => rpc.fail(new Error("Codex process tree termination requested.")), closed: rpc.closed, gone: rpc.gone });
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) interrupt();
    const initialized = await rpc.initialize();
    initializedWork = true;
    if (stopping) throw new Error("Codex stopped before conversation creation.");
    const home = realpathSync(initialized.codexHome);
    if (record.conversation?.codexHome && realpathSync(record.conversation.codexHome) !== home) throw new LaunchRefused("reopen", "Codex resumed under a different history home.");
    const result = await rpc.call<CodexEffectiveSettings>(parentId ? "thread/resume" : "thread/start", { ...codexThreadParameters(prepared), ...(parentId ? { threadId: parentId, excludeTurns: true } : { ephemeral: false, allowProviderModelFallback: false }) });
    // Save even a refused effective profile's returned identity. Never lose a created thread.
    if (parentId && result.thread.id !== parentId) throw new LaunchRefused("reopen", "Codex resumed a different conversation.");
    parentId = result.thread.id;
    record.conversation = { ...record.conversation, threadId: parentId, sessionTreeId: result.thread.sessionId, codexHome: home };
    facts.effective = { model: result.model, ...(result.reasoningEffort ? { effort: result.reasoningEffort } : {}) };
    facts.instructionSources = result.instructionSources ?? [];
    save();
    try { assertCodexEffective(result, prepared); }
    catch (error) {
      if (!(error instanceof LaunchRefused)) throw error;
      facts.verificationFailure = error.message;
      if (options.cause === "launch" && result.thread.id && result.modelProvider === "openai" &&
          typeof result.model === "string" && result.model !== prepared.choice.model) {
        admissionRefusal = { kind: "selection", reason: `Codex returned ${result.model} for the requested ${prepared.choice.model}. No turn was submitted.` };
      }
      throw error;
    }
    // A freshly created persistent thread is not materialized until its first user input.
    const prior = options.cause === "launch" ? [] : await turns(rpc, parentId);
    if (prior.length) options.onHistory?.(parentId, prior);
    if (prior.some(turn => !TERMINAL.has(turn.status))) throw new LaunchRefused("reopen", "Codex conversation still has unsettled work. Check it before resuming.");
    if (options.admitBilling || automaticRelease) {
      const workAccount = await readCodexAccount(rpc, now(), subscriptionContinuation);
      // A reopened conversation goes on without an account it can't read, but never on a server that has gone.
      if (rpc.failure) throw rpc.failure;
      if (workAccount.error) throw new LaunchRefused("session", workAccount.error);
      facts.account = codexAccountProvenance(workAccount);
      const observed = codexBillingSummary(workAccount);
      billing = options.admitBilling?.(observed, env, workAccount.accountReadFailed) ?? observed;
      if (automaticRelease) {
        automaticRelease = releaseFor(workAccount);
        attempt?.save();
        if (automaticRelease?.state !== "allowed") throw new CodexUsageRecoveryUnavailable(automaticRelease!);
      }
    }
    if (stopping) throw new Error("Codex stopped before dispatch.");
    if (rpc.failure) throw rpc.failure;
    options.checkBilling?.(billing);
    if (rpc.child.exitCode !== null || rpc.child.signalCode !== null) throw new LaunchFailed("Codex ended before Kiln sent it anything.");
    if (automaticRelease) {
      const recovery = attempt ? attempt.recovery : record.codex!.usageRecovery!; const { consumed } = recovery;
      returnUsage = () => { if (consumed) recovery.consumed = consumed; else delete recovery.consumed; delete facts.automaticUsageEvidence; attempt?.save(); };
      facts.automaticUsageEvidence = consumeCodexUsage(recovery, automaticRelease); attempt?.save();
    }
    facts.dispatch = { at: now(), previousTurnIds: prior.map(turn => turn.id) }; run.handoff = "send_intent"; save();
    const started = await rpc.call<{ turn: Turn }>("turn/start", { threadId: parentId, model: record.model, ...(record.effort ? { effort: record.effort } : {}), input: [{ type: "text", text: prompt }], clientUserMessageId: createHash("sha256").update(`${record.sessionId}:${record.runs.length}:${facts.dispatch.at}`).digest("hex") });
    run.billing = billing;
    if (!started.turn.id) throw new Error("Codex did not return a dispatched turn identity.");
    facts.turnId = started.turn.id; run.handoff = "confirmed"; if (run.control) run.control.submitted = true; save();
    options.onSubmitted?.(billing);
    if (TERMINAL.has(started.turn.status)) { terminals.set(`${parentId}:${started.turn.id}`, started.turn); if (!terminalTimes.has(`${parentId}:${started.turn.id}`)) terminalTimes.set(`${parentId}:${started.turn.id}`, now()); }
    else if (!terminals.has(`${parentId}:${started.turn.id}`)) active.set(parentId, started.turn.id);
    if (stopping && active.has(parentId)) void rpc.call("turn/interrupt", { threadId: parentId, turnId: started.turn.id }).catch(error => rpc.fail(error as Error));
    const terminalKey = `${parentId}:${started.turn.id}`;
    while (!terminals.has(terminalKey)) {
      const before = revision;
      const notification = new Promise<void>(resolve => { changed = resolve; if (revision !== before) resolve(); });
      await Promise.race([notification, rpc.failed.then(error => { throw error; })]);
    }
    // A parent report is not proof that every child has stopped. Inventory saved descendants
    // as well as live references, and wait for their authoritative terminal turns.
    for (;;) {
      if (rpc.failure) throw rpc.failure;
      const discovered = new Set(record.conversation.knownThreadIds ?? []);
      for (const archived of [false, true]) {
        let cursor: string | null = null; const seen = new Set<string>();
        do {
          const page: { data: { id: string }[]; nextCursor: string | null } = await rpc.call("thread/list", { ancestorThreadId: parentId, archived, sourceKinds: ["subAgent", "subAgentThreadSpawn", "subAgentReview", "subAgentOther", "subAgentCompact"], cursor, limit: 100 });
          if (!Array.isArray(page.data) || page.data.length > 100 || !(page.nextCursor === null || typeof page.nextCursor === "string")) throw new Error("Incomplete Codex child discovery.");
          for (const child of page.data) { if (!child.id) throw new Error("Missing Codex child identity."); discovered.add(child.id); }
          cursor = page.nextCursor;
          if (cursor && seen.has(cursor)) throw new Error("Repeated Codex child-discovery cursor.");
          if (cursor) seen.add(cursor);
          if (seen.size > 100_000 || discovered.size > 4096) throw new Error("Codex child discovery exceeded its bound.");
        } while (cursor !== null);
      }
      const pending: { threadId: string; turnId: string }[] = [];
      for (const id of discovered) {
        rememberChild(id);
        const childTurns = await turns(rpc, id);
        options.onHistory?.(id, childTurns);
        for (const turn of childTurns) {
          if (!TERMINAL.has(turn.status)) pending.push({ threadId: id, turnId: turn.id });
          for (const item of turn.items ?? []) {
            const child = item as { receiverThreadIds?: string[]; agentThreadId?: string };
            for (const reference of [...(child.receiverThreadIds ?? []), ...(child.agentThreadId ? [child.agentThreadId] : [])]) { discovered.add(reference); if (discovered.size > 4096) throw new Error("Codex child tree exceeded its bound."); }
          }
        }
      }
      if (!pending.length) break;
      if (stopping) for (const turn of pending) await rpc.call("turn/interrupt", turn);
      await Promise.race([new Promise(resolve => setTimeout(resolve, 250)), rpc.failed.then(error => { throw error; })]);
    }
    const terminal = terminals.get(terminalKey)!;
    facts.terminal = { status: terminal.status as "completed" | "failed" | "interrupted", ...(terminal.error !== undefined ? { error: terminal.error } : {}), ...(terminalTimes.get(terminalKey) ? { at: terminalTimes.get(terminalKey)! } : {}), ...(facts.terminal?.modelActivityCount === undefined ? {} : { modelActivityCount: facts.terminal.modelActivityCount }) }; save();
    const history = await rpc.call<{ thread: { path?: string | null } }>("thread/read", { threadId: parentId, includeTurns: false });
    if (!history.thread.path) throw new Error("Codex execution history is unavailable.");
    const provenance = await readCodexTurnExecutions({ path: history.thread.path, codexHome: home, threadId: parentId, signal: AbortSignal.timeout(30_000) });
    facts.observed = provenance; save();
    const current = provenance.find(context => context.turnId === facts.turnId);
    if (!current || current.model !== record.model || current.effort !== record.effort || current.cwd !== prepared.profile.cwd) {
      facts.verificationFailure = "Codex's observed turn model, effort or directory differs from the recorded request or is missing.";
      throw new Error(facts.verificationFailure);
    }
  } catch (error) {
    facts.failure = error instanceof Error ? error.message : String(error);
    // Codex answered the prompt with an error and began no turn, so the launch ended before it had its work.
    if (facts.dispatch && !facts.turnId && !turnSeen && error instanceof CodexRpcError) { delete facts.dispatch; returnUsage?.(); }
    if (!facts.dispatch) {
      run.handoff = "not_started"; run.launchError = launchErrorText(error, env);
      if (error instanceof LaunchRefused || error instanceof CodexRpcError && error.refused ||
          error instanceof CodexLaunchCancelled || error instanceof CodexUsageRecoveryUnavailable) run.launchRefusal = { kind: options.cause === "launch" ? "session" : "reopen", message: run.launchError };
    }
  } finally {
    clearTimeout(stopTimer); options.signal?.removeEventListener("abort", abort);
    // A process Kiln never identified can only be ended here, while it is still this launch's own child.
    if (run.pid !== undefined && run.processStartTime === undefined) await endOwnedLaunch(run.pid, rpc.closed, controls);
    await owned.close();
    // A server lost before it was given any work left none to account for: its own end below settles the cleanup.
    let unread: OwnershipUnread | undefined;
    const cleanupFailed = (error: unknown) => { if (error instanceof OwnershipUnread) unread = error; cleanupError ??= error; };
    let cleanupError: unknown = owned.failure ?? (facts.dispatch && initializedWork && parentId ? rpc.failure : undefined);
    if (initializedWork && parentId && !rpc.failure && (facts.dispatch || rpc.child.exitCode === null && rpc.child.signalCode === null)) {
      const cleanupController = new AbortController();
      const cleanupTimer = setTimeout(() => { const error = new Error("Codex background cleanup exceeded its deadline."); cleanupController.abort(error); rpc.fail(error); }, 10_000);
      try { await stopCodexBackgroundTerminals(rpc, [parentId, ...(record.conversation?.knownThreadIds ?? [])], run, save, cleanupController.signal); }
      catch (error) { cleanupFailed(error); }
      finally { clearTimeout(cleanupTimer); }
    }
    try { await rpc.close(() => stopCodexOwnedProcesses(run, { rereadMs: controls.rereadMs, stopping: () => !!options.signal?.aborted })); } catch (error) { cleanupFailed(error); }
    if (unread) run.cleanupUnread = true;
    facts.cleanup = cleanupError ? "unknown" : "tracked_processes_stopped";
    if (cleanupError) { facts.cleanupFailure = [...new Set([cleanupError as Error, ...(unread ? [unread] : [])])].map(error => error.message).join(" "); facts.failure ??= facts.cleanupFailure; }
    clearTimeout(stopTimer);
    await options.beforeEnd?.();
    run.endedAt = now();
    if (admissionRefusal && !facts.dispatch && !run.interruptedBy && !stopping && !cleanupError) {
      run.preWorkRefusal = admissionRefusal;
    }
    recordCodexUsageProgress(record, run);
    const refusal = codexUsageRefusal(run, record.model);
    if (refusal) run.limitRefusal = refusal;
    if (rpc.child.exitCode !== null) run.exitCode = rpc.child.exitCode;
    if (rpc.child.signalCode !== null) run.signal = rpc.child.signalCode;
    save();
  }
  return run;
}

/** Read-only crash reconciliation. A possibly delivered prompt is never sent again here. */
export async function reconcileCodexAttempt(options: { executable: string; env: NodeJS.ProcessEnv; record: SessionRecord; stateDirectory: string }): Promise<"not_dispatched" | "settled" | "ambiguous"> {
  const { record } = options;
  const run = record.runs.at(-1);
  if (record.agentId !== "codex" || !run?.codex) throw new Error("No Codex attempt to reconcile.");
  const facts = run.codex;
  try { await stopCodexOwnedProcesses(run); }
  catch (error) { facts.cleanup = "unknown"; facts.cleanupFailure = `Codex cleanup could not be reconciled: ${(error as Error).message}`; facts.failure ??= facts.cleanupFailure; writeSessionRecord(options.stateDirectory, record); throw error; }
  let result: "not_dispatched" | "settled" | "ambiguous" = "not_dispatched";
  if (facts.dispatch) {
    result = "ambiguous";
    const threadId = record.conversation?.threadId;
    const home = record.conversation?.codexHome;
    if (threadId && home) {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 30_000);
      let rpc: CodexHistoryRpc | undefined;
      try {
        rpc = new CodexHistoryRpc(options.executable, facts.profile.cwd, { ...options.env, CODEX_HOME: home }, controller.signal);
        await rpc.initialize();
        const history = await turns(rpc, threadId);
        const turn = history.find(turn => turn.id === facts.turnId);
        if (turn && TERMINAL.has(turn.status) && history.every(turn => TERMINAL.has(turn.status))) {
          facts.terminal = { status: turn.status as "completed" | "failed" | "interrupted", ...(turn.error !== undefined ? { error: turn.error } : {}), ...(facts.terminal?.at ? { at: facts.terminal.at } : {}), ...(facts.terminal?.modelActivityCount === undefined ? {} : { modelActivityCount: facts.terminal.modelActivityCount }) };
          result = "settled";
        }
      } catch (error) { facts.failure = `Codex dispatch could not be reconciled: ${(error as Error).message}`; }
      finally { clearTimeout(timer); await rpc?.close(); }
    }
  }
  facts.reconciliation = result; facts.cleanup = "tracked_processes_stopped"; facts.cleanupWarning = CODEX_NATIVE_CLEANUP_WARNING; run.endedAt ??= new Date().toISOString();
  if (result === "settled") {
    recordCodexUsageProgress(record, run);
    const refusal = codexUsageRefusal(run, record.model);
    if (refusal) run.limitRefusal = refusal;
  }
  delete facts.cleanupFailure;
  writeSessionRecord(options.stateDirectory, record);
  return result;
}
