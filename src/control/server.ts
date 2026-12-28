import { controlModelChoice } from "../models/cursor-choice.js";
import { startPath } from "../requirements/run-path.js";
import { AGENT_NAMES } from "../state/records.js";
import { spoolResult, releaseResult } from "./spool.js";
import { strictJson } from "../audit/storage.js";
/** Versioned inspection and durable control API, behind the local server's unchanged authentication middleware. */
import type { Hono, Context } from "hono";
import { dirname, resolve } from "node:path";
import { readWork } from "./private-state.js";
import { handoffProjection, instanceEpoch, statusProjection } from "./projection.js";
import { continuationFacts } from "./delivered-facts.js";
import { startFromChoice } from "../engine/finished-start-from.js";
import { processConfirmed } from "../engine/lane.js";
import { readHistory, chooseOutputSession } from "./history.js";
import { outputPage } from "./logs.js";
import { ControlFailure, failed, exitFor, result, errorFact, type Result } from "./result.js";
import { instructionPhase, NO_CHECK_RUN, validateInstruction, type Receipt } from "./commands.js";
import type { LiveTarget } from "../live/target.js";
import { heldIn, heldText } from "./held-instruction.js";
import { markCompletePreview } from "./waiver-facts.js";
import { ResponseSpool } from "./spool.js";
import { requirementsStatus, progressHeading, progressText, statusLabels, statusPause, type ProgressRow } from "./waiver-facts.js";
import type { Engine } from "../engine/engine.js";
import { processStartTime } from "../platform/process-start-time.js";
import { REMOVED_LOOP_COMMAND, REMOVED_LOOP_SETTING } from "../state/audit-loops.js";

/** The page's save of Model defaults, as `POST /api/model-defaults` runs it: its HTTP status and body. */
export type ModelDefaultsSave = (body: Record<string, unknown>) => Promise<{ status: number; body: Record<string, unknown> }>;

/**
 * `accountRefreshWaitMs`: how long the account refresh waits for the one Refresh; 30 seconds unless a test shortens it.
 * `saveModelDefaults`: the page's save, which `POST /api/control/v1/model-defaults` runs for this PRD only; without it the route and its `model_defaults` feature are absent.
 */
export async function installInspectionRoutes(app: Hono, current: () => Engine, cacheError: () => string | undefined, followsHome: () => boolean = () => false, accountRefreshWaitMs = ACCOUNT_REFRESH_WAIT_MS, saveModelDefaults?: ModelDefaultsSave): Promise<void> {
  const epoch = instanceEpoch(); const processTime = await processStartTime(process.pid, { timeoutMs: 2000 });
  const work = () => ({ ...readWork(dirname(dirname(current().stateDirectory)), current().stateDirectory), record: structuredClone(current().record) });
  const send = (c: Context, answer: Result) => {
    const text = c.req.path.endsWith("/status") && c.req.query("format") === "text";
    const output = text ? withProgress(answer) : spoolResult(answer, !text);
    c.header("Content-Type", text ? "text/plain; charset=utf-8" : "application/json; charset=utf-8");
    c.header("Content-Length", String(output.bytes));
    c.header("X-Kiln-Exit", String(exitFor(answer)));
    c.header("X-Kiln-Execution", answer.execution_id ?? "");
    c.header("X-Kiln-Prd", encodeURIComponent(answer.prd_path ?? ""));
    return c.body(output.stream(), answer.ok ? 200 : answer.errors[0]?.code === "start_from_not_offered" ? 422 : exitFor(answer) === 4 ? 503 : exitFor(answer) === 3 ? 409 : 400);
  };
  const query = (c: Context, allowed: string[]) => {
    const params = new URL(c.req.url).searchParams;
    for (const key of params.keys()) if (!allowed.includes(key) || params.getAll(key).length !== 1) throw new ControlFailure("invalid_input", "Unknown or duplicate query parameter.", 2);
  };
  const route = (path: string, allowed: string[], handler: (c: Context) => Promise<Result> | Result) => {
    app.get(`/api/control/v1/${path}`, async c => { try { query(c, allowed); return send(c, await handler(c)); } catch (e) { return send(c, { ...failed(e), prd_path: resolve(current().record.repository.mainCheckoutPath, startPath(current().record)), execution_id: current().record.executionId! }); } });
  };
  app.get("/api/control/v1/capabilities", c => c.json({ protocol_major: 1, protocol_minor: 3, kiln_version: "1.0.0", execution_id: current().record.executionId,
    prd_path: resolve(current().record.repository.mainCheckoutPath, startPath(current().record)), instance: { pid: process.pid, process_start_time: processTime ?? null, epoch }, features: ["start-build", "feedback", "final_review_after_feedback", "final_review_repositories", "status", "logs", "handoff", "account", "account_refresh", "settings", "commands", "command_status", "stop_waiting", "message", "take_over", "message_review", "waive_and_advance", "carry_on", "start_again", "run_audit_again", "reset", "loop_limits_move_on", "locate_repository", "after_delivery", "model", "home", "optional_steps", "parallel_phases", "settings_defaults", "resume_all", ...(saveModelDefaults ? ["model_defaults", "model_follow_defaults"] : [])] }));
  route("status", ["detail", "format"], c => {
    const format = c.req.query("format"); if (format && !["text", "json"].includes(format)) throw new ControlFailure("invalid_input", "Format must be text or json.", 2);
    const detail = c.req.query("detail"); if (detail && detail !== "full") throw new ControlFailure("invalid_input", "Detail must be full.", 2);
    const answer = statusProjection(work(), current(), detail === "full");
    // Whether the run follows a live home screen (Kiln Home Status and Navigation, "One Tab"): a home that lists the run rebuilds when it changes.
    (answer as Record<string, unknown>).follows_home = followsHome();
    const error = cacheError();
    if (error) { answer.ok = false; answer.errors.push(errorFact("state_unavailable", error)); }
    return answer;
  });
  route("logs", ["session_id", "max_lines", "older_output_cursor", "format"], c => {
    const max = c.req.query("max_lines") ?? "50";
    if (!/^(?:[1-9]\d?|1\d\d|200)$/.test(max)) throw new ControlFailure("invalid_input", "max_lines must be 1–200.", 2);
    const saved = work();
    const engine = current();
    const confirmed = engine.confirmedSessionIds;
    const unconfirmedIds = new Set(engine.unconfirmedSessions.map(one => one.sessionId));
    const active = processConfirmed(engine.current) ? engine.current?.session?.sessionId : undefined;
    const occupied = engine.current?.processRunning ? engine.current?.session?.sessionId : undefined;
    const history = readHistory(saved, confirmed.size ? confirmed : active, undefined, unconfirmedIds.size ? unconfirmedIds : undefined);
    try {
    const selector = c.req.query("session_id");
    const cursor = c.req.query("older_output_cursor");
    const selected = chooseOutputSession(saved, history, selector, occupied, cursor);
    return outputPage(saved, selected ? { phase: selected.phase, id: selected.id } : null, { max: Number(max), json: c.req.query("format") !== "text", ...(selector ? { session: selector } : {}), ...(cursor ? { cursor } : {}) });
    } finally { history.dispose(); }
  });
  route("handoff", ["session_id"], c => handoffProjection(work(), c.req.query("session_id"), current().environment, current()));
  route("account", [], () => {
    const saved = work(); const status = statusProjection(saved, current(), true);
    try { return result({ prd_path: saved.canonical, execution_id: current().record.executionId!, data: status.account ?? null }, status.errors); } finally { releaseResult(status); }
  });
  app.post("/api/control/v1/account/refresh", async c => {
    try {
      if (c.req.header("content-length") && Number(c.req.header("content-length")) !== 0) throw new ControlFailure("invalid_input", "Account refresh accepts no inputs.", 2);
      // The Node HTTP adapter supplies a body stream even for a bodyless POST.
      // Check its bytes; existence of the stream does not mean inputs were sent.
      const reader = c.req.raw.body?.getReader();
      if (reader) {
        let expired = false;
        const timeout = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}); }, 5000);
        try {
          if (!(await reader.read()).done || expired) throw new ControlFailure("invalid_input", "Account refresh accepts no inputs and must finish within five seconds.", 2);
        } finally { clearTimeout(timeout); await reader.cancel(); reader.releaseLock(); }
      }
      // The one Refresh and nothing after it, waited for at most 30 seconds so the answer lands inside the command's 35-second limit;
      // reads still running carry on and reach the snapshot as usual (Kiln Accounts and Usage, "Command line").
      const engine = current();
      const refresh = engine.beginRefresh();
      await waitAtMost(refresh.done, accountRefreshWaitMs);
      const saved = work(); const status = statusProjection(saved, engine, true);
      releaseResult(status);
      const facts = (status.account ?? null) as Record<string, unknown> | null;
      // provider_unavailable names only agents the run needs; an agent it doesn't need is never a command error (AC-READ-03).
      const errors = (Object.keys(engine.neededBy()) as import("../state/records.js").AgentId[]).filter(id => engine.refreshLeftUnread(id, refresh.startedAt))
        .map(id => ({ code: "provider_unavailable", message: `${AGENT_NAMES[id]} account refresh is unavailable.`, retryable: false, next_command: null, next_argv: null }));
      return send(c, result({ prd_path: saved.canonical, execution_id: saved.record.executionId!, data: facts }, [...status.errors, ...errors]));
    } catch (e) { return send(c, { ...failed(e), prd_path: resolve(current().record.repository.mainCheckoutPath, startPath(current().record)), execution_id: current().record.executionId! }); }
  });
  route("commands/:command_id", [], c => current().refreshCommand(c.req.param("command_id")!));
  // `kiln check-for-new-phases`: the finished page's check, with no inputs and no receipt (AC-BOT-01).
  app.post("/api/control/v1/continuation/check", async c => {
    const engine = current(); const canonical = resolve(engine.record.repository.mainCheckoutPath, startPath(engine.record));
    try {
      if (c.req.header("content-length") && Number(c.req.header("content-length")) !== 0) throw new ControlFailure("invalid_input", "check-for-new-phases accepts no inputs.", 2);
      const control = engine.newPhaseControls().find(one => one.name === "check-for-new-phases")!;
      if (!control.available) throw new ControlFailure(engine.currentlyComplete ? "busy" : "wrong_activity", control.reason!, 3);
      // Does what the card's Check now does, and counts as a person's press (Kiln After Delivery AC-BOT-01).
      const check = await engine.checkCompletedPlan({ press: true });
      const errors = check.status === "failed" ? [errorFact("check_unavailable", check.errors.join(" ") || "The check for new phases could not read the plan.")] : [];
      return send(c, result({ prd_path: canonical, execution_id: engine.record.executionId!, data: continuationFacts(check, startPath(engine.record)) }, errors));
    } catch (e) { return send(c, { ...failed(e), prd_path: canonical, execution_id: engine.record.executionId! }); }
  });
  // The page's Start from choice, which takes one of the starts the latest check lists and checks again for it (Kiln Pick Up Work Built by Hand AC-PICKUP-06).
  app.post("/api/control/v1/continuation/start-from", async c => {
    const engine = current(); const facts = { prd_path: resolve(engine.record.repository.mainCheckoutPath, startPath(engine.record)), execution_id: engine.record.executionId! };
    try {
      let body: unknown; try { body = strictJson(await c.req.text()); } catch { throw new ControlFailure("invalid_input", "A valid JSON choice is required.", 2); }
      const choice = startFromChoice(body);
      if (!choice) throw new ControlFailure("invalid_input", "Send branch with a branch's name, or newFromBase true.", 2);
      const answer = await engine.chooseContinuationStart(choice);
      if (!answer.ok) return send(c, result({ ...facts, ...(answer.startFrom ? { data: { startFrom: answer.startFrom } } : {}), ...heldIn(answer) }, [errorFact(answer.code, answer.reason)]));
      return send(c, result({ ...facts, data: continuationFacts(answer.check, startPath(engine.record)) }, answer.check.status === "failed" ? [errorFact("check_unavailable", answer.check.errors.join(" ") || "The check for new phases could not read the plan.")] : []));
    } catch (e) { return send(c, { ...failed(e), ...facts }); }
  });
  // `kiln model-defaults … --prd` naming the first choice of Preflight, Audits or Final pull request while the PRD's record holds one made on the plan (Kiln Accounts and Usage AC-MODELS-03, "Command line"; Kiln Follow Your Run UI AC-PLAN-02): the page's save for this PRD only, with no command ID or status token, since only a running Kiln changes a PRD's record; and `use-defaults` and `save-as-defaults`, which first keep what the rows that can't change ran with (AC-DEFAULTS-02).
  if (saveModelDefaults) app.post("/api/control/v1/model-defaults", async c => {
    const engine = current(); const facts = { prd_path: resolve(engine.record.repository.mainCheckoutPath, startPath(engine.record)), execution_id: engine.record.executionId! };
    try {
      let body: unknown; try { body = strictJson(await c.req.text()); } catch { throw new ControlFailure("invalid_input", "A valid JSON save is required.", 2); }
      const sent = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
      const keys = Object.keys(sent).sort().join();
      const ofThisPrd = keys === "save" && !!sent.save && typeof sent.save === "object" && (sent.save as Record<string, unknown>).target === "this_prd";
      if (!ofThisPrd && keys !== "useDefaults" && keys !== "revision,saveAsDefaults") throw new ControlFailure("invalid_input", "Send save with target this_prd, useDefaults, or saveAsDefaults with its revision.", 2);
      const answer = await saveModelDefaults(sent);
      if (answer.status === 200) return send(c, result({ ...facts, data: answer.body }));
      const { reason, code, source, path, canRestore } = answer.body;
      if (code === "setting_fixed" || code === "nothing_to_save") return send(c, result(facts, [errorFact(code, String(reason))]));
      // A refused record write is the control's refusal (exit 3); a file that can't be read, or a record write that didn't succeed after the file was written, is state (exit 4); anything else is the save's own check.
      const error = answer.status === 409 ? code === "control_unavailable" || code === "busy" ? code : "state_unavailable" : answer.status === 500 ? "state_unavailable" : "invalid_input";
      return send(c, result({ ...facts, ...(source === undefined ? {} : { source, path, can_restore: canRestore }), ...heldIn(answer.body) }, [errorFact(error, String(reason ?? "The save was refused."))]));
    } catch (e) { return send(c, { ...failed(e), ...facts }); }
  });
  /** A `phase_required` refusal lists each phase the action can act on now, with its own status token (Kiln Parallel Phases, "Command line"). */
  const withPhases = <T extends Result>(answer: T, action: unknown, inputs?: Record<string, unknown>): T => {
    for (const error of answer.errors) if (error.code === "phase_required" && typeof action === "string") {
      const engine = current();
      Object.assign(error, { phases: engine.phasesTakingAction(action, inputs).map(key => ({ phase: engine.judgedId(key), status_token: engine.controlView(key).token })) });
    }
    return answer;
  };
  app.post("/api/control/v1/commands", async c => {
    let commandId: string | null = null;
    let action: unknown;
    // The inputs as given, before waive-and-advance becomes its recheck, so a refusal lists the phases the command as given acts on.
    let given: Record<string, unknown> | undefined;
    try {
      const reader = c.req.raw.body?.getReader(); if (!reader) throw new ControlFailure("invalid_input", "A command body is required.", 2);
      const chunks: Uint8Array[] = []; let size = 0; let expired = false;
      const deadline = Date.now() + 5000;
      const timeout = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}); }, 5000);
      try { for (;;) { const next = await reader.read(); if (expired || Date.now() > deadline) throw new ControlFailure("invalid_input", "Command input must finish within five seconds.", 2); if (next.done) break; size += next.value.length; if (size > 65536) return c.json(result({}, [errorFact("invalid_input", "Command body exceeds 64 KiB.")]), 413); chunks.push(next.value); } }
      catch (error) { if (error instanceof ControlFailure) throw error; throw new ControlFailure("invalid_input", "Command body could not be read completely.", 2); }
      finally { clearTimeout(timeout); void reader.cancel().catch(() => {}); reader.releaseLock(); }
      let body: unknown; try { body = strictJson(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); } catch { throw new ControlFailure("invalid_input", "A valid UTF-8 JSON command is required.", 2); }
      if (body && typeof body === "object" && "command_id" in body && typeof body.command_id === "string") commandId = body.command_id;
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const command = body as Record<string, unknown>;
        action = command.action === "take_over" ? "take-over" : command.action;
        if (command.inputs && typeof command.inputs === "object" && !Array.isArray(command.inputs)) given = { ...command.inputs as Record<string, unknown> };
        // Public spelling; the browser and journal retain their existing action identity.
        if (command.action === "take_over") command.action = "take-over";
        // `kiln message` aimed at a requirements session is feedback, tracked in the feedback list (Kiln Requirements Stages, "Feedback").
        if (command.action === "message" && current().requirementsOpen && command.inputs && typeof command.inputs === "object" && !Array.isArray(command.inputs)) {
          command.action = "feedback";
          command.inputs = { text: (command.inputs as Record<string, unknown>).text };
        }
        if (command.action === "message-review") throw new ControlFailure("invalid_input", "Use resume, verify-and-advance or carry-on with reviewed receipt IDs.", 2);
        // A command for one phase is read and admitted as that phase's (Kiln Parallel Phases, "Instructions name their phase").
        const scope = { inputs: (command.inputs && typeof command.inputs === "object" && !Array.isArray(command.inputs) ? command.inputs : {}) as Record<string, unknown>, ...(typeof command.phase === "string" ? { phase: command.phase } : {}) };
        const known = current().commands.has(String(command.command_id));
        const required = known ? undefined : current().phaseRequired({ action: command.action as import("./commands.js").JournalAction, ...scope });
        if (required && command.action === "waive-and-advance") refuseNow(current(), "phase_required", required, () => { const whole = structuredClone(command); waiveAndAdvance(current(), whole, undefined); return whole; });
        if (command.action === "waive-and-advance" && current().forPhase(instructionPhase(scope), () => waiveAndAdvance(current(), command, instructionPhase(scope))) === "offer_only") {
          // At a preflight stop Mark complete is offered at once, so without --confirm it returns the offer and runs nothing (The Preflight Stop).
          const engine = current(); const canonical = resolve(engine.record.repository.mainCheckoutPath, startPath(engine.record));
          // A named phase's offer, with its own token and the phase the repeated command names (Kiln Parallel Phases AC-CLI-01).
          const phase = instructionPhase(scope);
          const preview = engine.forPhase(phase, () => markCompletePreview(engine.markCompleteOffer(), canonical, engine.controlView(phase).token, false, phase));
          return c.json(result({ prd_path: canonical, execution_id: engine.record.executionId!, command_id: command.command_id, mark_complete: preview, run_state: engine.controlRunState() }), 200);
        }
        // The removed loop stop controls and third loop setting, from an older script (AC-STOP-04).
        if (command.action === "allow-more-loops" || command.action === "accept-and-deliver") throw new ControlFailure("removed_command", REMOVED_LOOP_COMMAND, 2);
        if (command.action === "settings" && command.inputs && typeof command.inputs === "object" && "after_last_test_audit_loop" in command.inputs) throw new ControlFailure("removed_command", REMOVED_LOOP_SETTING, 2);
        // A limit below its floor is refused at admission, with the floor in the message (AC-CHOICE-02).
        if (command.action === "settings" && command.inputs && typeof command.inputs === "object" && !Array.isArray(command.inputs)) {
          const inputs = command.inputs as Record<string, unknown>;
          // So is a setting whose row can't change now, with the row's reason (Kiln Follow Your Run UI AC-SETTINGS-01). A repeated command is answered with what it did.
          const fixed = known ? undefined : current().settingsInstructionRefusal(inputs);
          if (fixed) throw new ControlFailure("setting_fixed", fixed, 3);
          const errors = current().loopLimitErrors({ ...(typeof inputs.delivery_audit_loops === "number" ? { deliveryLimit: inputs.delivery_audit_loops } : {}), ...(typeof inputs.test_audit_loops === "number" ? { testLimit: inputs.test_audit_loops } : {}) });
          if (Object.keys(errors).length) throw new ControlFailure("invalid_input", Object.values(errors).join(" "), 2);
        }
        // `kiln model` is checked at admission as `POST /api/model` checks it (Kiln Phase Model Tiers, "Command line"): an id that
        // isn't a phase Kiln builds is target_not_found, a choice its agent doesn't offer invalid_input, a phase that can't change now control_unavailable.
        // The removed shared target is left to the instruction check, which refuses it as removed (AC-SPLIT-02).
        if (command.action === "model" && command.inputs && typeof command.inputs === "object" && !Array.isArray(command.inputs) && !("preflight_pr" in command.inputs)) {
          const inputs = command.inputs as Record<string, unknown>;
          const target: import("../engine/engine.js").ModelTarget = typeof inputs.phase === "string" ? { phase: inputs.phase } : inputs.preflight === true ? "preflight" : inputs.pull_request === true ? "pull_request" : "audits";
          const choice = inputs.use_default === true ? "default" as const : controlModelChoice(inputs);
          if (choice && typeof inputs.stage === "string") {
            // A requirements stage (Kiln Requirements Stages AC-MODEL-05): checked as `POST /api/model` checks `{ stage }`,
            // with a Cursor configuration looked up in the catalog first (AC-MODEL-01, AC-CHOICE-03).
            const lookup = await current().loadCursorChoices([choice]);
            if (lookup) throw new ControlFailure("invalid_input", lookup, 2);
            const checked = current().checkStageModelChange(inputs.stage, choice, inputs.remember === true);
            if (!checked.ok) {
              if (checked.status === 409) refuseNow(current(), "control_unavailable", checked.reason, () => command);
              throw new ControlFailure(/isn't a requirements stage/.test(checked.reason) ? "target_not_found" : "invalid_input", checked.reason, 2);
            }
          } else if (choice) {
            const engine = current();
            const lookup = await engine.loadCursorChoices([choice]);
            if (lookup) throw new ControlFailure("invalid_input", lookup, 2);
            const checked = engine.checkModelChange(target, choice);
            if (!checked.ok) {
              // The Preflight and Pull request choices are refused once the run is complete, as a phase that can't change now is.
              if (checked.status === 409) refuseNow(engine, "control_unavailable", checked.reason, () => command);
              throw new ControlFailure(typeof target !== "string" && !engine.shownPlan.some(phase => phase.id === target.phase && phase.splitInto === undefined) ? "target_not_found" : "invalid_input", checked.reason, 2);
            }
            const refused = typeof target === "string" ? undefined : engine.modelChangeRefusal(target.phase, `Phase ${target.phase}`);
            if (refused) refuseNow(engine, "control_unavailable", refused, () => command);
          }
        }
        // `kiln continue-with-phases` is the finished page's Continue with N phases: the journal's continuation acceptance (AC-BOT-01).
        if (command.action === "continue-with-phases") {
          const inputs = command.inputs as Record<string, unknown> | undefined;
          const named = inputs && typeof inputs === "object" && !Array.isArray(inputs) ? Object.keys(inputs) : undefined;
          // The page's selection needs the offer's ID; a start named here may go without one (Kiln Pick Up Work Built by Hand AC-PICKUP-07).
          const chosen = !!named && (named.includes("branch") || named.includes("new_from_base"));
          if (!named || named.some(name => !["proposal_id", "branch", "new_from_base"].includes(name)) || !named.includes("proposal_id") && !chosen || "proposal_id" in inputs! && typeof inputs.proposal_id !== "string" || "branch" in inputs! && typeof inputs.branch !== "string" || "new_from_base" in inputs! && inputs.new_from_base !== true || named.includes("branch") && named.includes("new_from_base")) throw new ControlFailure("invalid_input", "continue-with-phases takes --proposal with the offer's proposal ID, or --branch or --new-branch with or without it.", 2);
          return c.json(...await continueWithPhases(current(), command));
        }
        const old = current().commands.all().find(r => r.command_id === command.command_id);
        // `kiln resume --all` is the page's Resume them all, for the pause it is offered for now (Kiln Follow Your Run UI AC-CLI-01).
        if (command.action === "resume" && command.inputs && typeof command.inputs === "object" && "all" in command.inputs) {
          const answer = resumeEveryPhase(current(), command, old);
          return c.json(answer, answer.ok ? 202 : exitFor(answer) === 4 ? 503 : exitFor(answer) === 3 ? 409 : 400);
        }
        // A save as the defaults, or going back to them, is for the settings as they stand now; a repeated command keeps the ones it was sent for.
        if (command.action === "settings" && command.inputs && typeof command.inputs === "object" && "defaults" in command.inputs && !("revision" in command.inputs)) {
          const nothing = old ? undefined : current().settingsTab.nothingToSave();
          if (nothing) throw new ControlFailure("nothing_to_save", nothing.reason, 3);
          Object.assign(command.inputs, { revision: old?.instruction.inputs.revision ?? current().settingsTab.view().revision });
        }
        if (old && old.instruction.action !== command.action) throw new ControlFailure("command_id_conflict", "Command ID already belongs to a different action. Use a new ID for a new instruction.", 2);
        // Deduplication precedes current eligibility. Never reconstruct an old target from a successor.
        if (command.inputs && typeof command.inputs === "object" && !Array.isArray(command.inputs)) {
          const inputs = command.inputs as Record<string, unknown>;
          const target = old ? old.instruction.inputs.target ?? old.instruction.inputs.live_target : required ? undefined : current().forPhase(scope.phase, () => current().liveTarget());
          if (command.action === "message" || command.action === "take-over") {
            if (inputs.target === undefined) inputs.target = target;
            if (!inputs.target) refuseNow(current(), required ? "phase_required" : "control_unavailable", required ?? "No active supported Claude, Cursor or Antigravity CLI attempt is available. Refresh status.", () => ({ ...command, inputs: { ...inputs, target: NO_SESSION } }));
          } else if (["resume", "verify-and-advance", "reply", "waive-and-advance", "carry-on"].includes(String(command.action)) && target) {
            if (inputs.live_target === undefined) inputs.live_target = target;
          }
        }
      }
      // The bot guard runs inside journal admission, after deduplication and
      // before exact-target admission; valid refusals are durable receipts too.
      const engine = current();
      const review = action === "settings" && given?.repository !== undefined
        || engine.atReview()?.kind === "final" && (action === "locate-repository" || action === "check-again" || action === "start-build");
      let answer = withPhases(engine.commands.submit(body, "caller", true, "command_line"), action, given);
      if (review && commandId && answer.ok) {
        await engine.commands.settled(commandId);
        answer = engine.commands.lookup(commandId, false);
      }
      return c.json(answer, answer.ok ? 202 : exitFor(answer) === 4 ? 503 : exitFor(answer) === 3 ? 409 : 400);
    } catch (error) { return send(c, withPhases({ ...failed(error), ...(error instanceof ControlFailure ? heldIn(error) : {}), prd_path: resolve(current().record.repository.mainCheckoutPath, startPath(current().record)), execution_id: current().record.executionId!, command_id: commandId }, action, given)); }
  });
  app.all("/api/control/*", c => send(c, result({}, [{ code: "control_unavailable", message: "Unknown command API route or unsupported protocol.", retryable: false, next_command: null, next_argv: null }])));
}

/** Stands in for the session of a message or a Pause now that has none to go to, so the rest of the command can still be checked. */
const NO_SESSION: LiveTarget = { executionId: "none", activityId: "none", activityKey: "none", sessionId: "none", providerSessionId: "none", attemptId: "none" };

/**
 * Refuses a command that the run can't take as it stands, before the journal sees it. A held
 * instruction holds this one back whatever else stands in its way, so the answer names that one, as
 * the journal's own refusals do (Kiln Run It Again AC-HOLD-03). A command that is invalid in itself
 * is told so instead: `whole` gives it as the journal would check it.
 *
 *   refuseNow(engine, "control_unavailable", "Phase 2 is running.", () => command)
 *   // throws `busy` with `held_by` while an instruction is held, else `control_unavailable`
 */
function refuseNow(engine: Engine, code: string, reason: string, whole: () => unknown): never {
  const { commands } = engine;
  commands.reconcileUnsettled();
  const held = commands.heldBack;
  if (!held) throw new ControlFailure(code, reason, 3);
  const { command_id: id } = validateInstruction(structuredClone(whole()));
  // One already given has its own receipt, which nothing holds back.
  if (commands.has(id)) throw new ControlFailure(code, reason, 3);
  throw Object.assign(new ControlFailure("busy", held.reason, 3), { held_by: held.held_by });
}

/**
 * `kiln resume --all` (Kiln Follow Your Run UI AC-CLI-01): one instruction that resumes every phase
 * the run's pause still holds, the caller naming no pause. A repeated command replays the one it was sent for.
 */
function resumeEveryPhase(engine: Engine, command: Record<string, unknown>, old: Receipt | undefined): Result {
  const inputs = command.inputs as Record<string, unknown>;
  if (inputs.all !== true || Object.keys(inputs).length > 1 || command.phase !== undefined) throw new ControlFailure("invalid_input", "--all resumes every phase the pause stopped and takes no phase and nothing else.", 2);
  if (old && old.instruction.action !== "resume-all") throw new ControlFailure("command_id_conflict", "Command ID already belongs to a different action. Use a new ID for a new instruction.", 2);
  const pause = old?.instruction.inputs.pause_instruction_id ?? engine.resumeAllOffer(1)?.pauseInstructionId;
  if (pause === undefined) throw new ControlFailure("control_unavailable", "No pause of the run holds a stopped phase now, or it is still taking hold. Read kiln status, and resume a paused phase with kiln resume.", 3);
  return engine.commands.submitInternal({ command_id: command.command_id, execution_id: command.execution_id, status_token: command.status_token, action: "resume-all", inputs: { pause_instruction_id: pause } });
}

/**
 * `kiln continue-with-phases`: submits the journal's `continuation-accept` instruction for the
 * offered proposal, or for the start the caller names, under the caller's command ID and status token,
 * as the page's Continue does, and answers with its receipt, refusals included (AC-BOT-01).
 */
async function continueWithPhases(engine: Engine, command: Record<string, unknown>): Promise<[Result, 202 | 400 | 409 | 503]> {
  const answer = engine.commands.submitInternal({ command_id: command.command_id, execution_id: command.execution_id, status_token: command.status_token, action: "continuation-accept", inputs: { ...(command.inputs as Record<string, unknown>), via: "command_line" } }, true, "command_line");
  return [answer, answer.ok ? 202 : exitFor(answer) === 4 ? 503 : exitFor(answer) === 3 ? 409 : 400];
}


/**
 * `kiln waive-and-advance` (waivers "Command line", AC-WAIVE-05): the control route picks the
 * journal action before admission. Without `confirm` it is the stop's recheck, `verify-and-advance`
 * while a hand-back recovery target exists and `check-again` otherwise, and a command id that already
 * has a receipt keeps that receipt's action. With it, it is the one `waive-and-advance` action, with
 * the offered check run filled in from the guarded status (or the original receipt, so an identical
 * retry replays it) and `via: command_line`; the caller never supplies either.
 */
function waiveAndAdvance(engine: Engine, command: Record<string, unknown>, phase: string | undefined): "offer_only" | undefined {
  const inputs = command.inputs;
  if (!inputs || typeof inputs !== "object" || Array.isArray(inputs)) throw new ControlFailure("invalid_input", "Invalid command identity, action or inputs.", 2);
  const fields = inputs as Record<string, unknown>;
  if (typeof fields.confirm !== "boolean") throw new ControlFailure("invalid_input", "waive-and-advance needs confirm: true or false.", 2);
  if (fields.via !== undefined || fields.check_run_id !== undefined) throw new ControlFailure("invalid_input", "Kiln fills in the check run and source of a waiver; the caller never supplies them.", 2);
  const confirm = fields.confirm; delete fields.confirm;
  const old = engine.commands.all().find(r => r.command_id === command.command_id);
  // Neither form becomes the run's own Check again, which reads the whole run (Kiln Run It Again, "Stop waiting and check the run").
  if (!old && engine.reviewCheckFailedReason) refuseNow(engine, "control_unavailable", engine.reviewCheckFailedReason, () => ({ ...command, ...(confirm ? { inputs: { ...fields, check_run_id: NO_CHECK_RUN, via: "command_line" } } : { action: "verify-and-advance" }) }));
  if (!confirm) {
    if (fields.by !== undefined) throw new ControlFailure("invalid_input", "--by records who marked an activity complete; it needs --confirm.", 2);
    if (old && old.instruction.action !== "check-again" && old.instruction.action !== "verify-and-advance") throw new ControlFailure("command_id_conflict", "Command ID already belongs to a different action. Use a new ID for a new instruction.", 2);
    if (!old && engine.preflightStopKey() !== undefined) return "offer_only";
    // Given no phase while phases hold places, the recheck is of the whole run's stops, a pending billing approval included, as Check again on the run card is (Kiln Parallel Phases AC-CLI-01).
    const wholeRun = phase === undefined && engine.wholeRunStops.length > 0 && engine.phaseRequired({ action: "verify-and-advance", inputs: {} }) !== undefined;
    command.action = old?.instruction.action ?? (!wholeRun && engine.phaseRecoveryTarget() ? "verify-and-advance" : "check-again");
    if (command.action === "check-again" && Object.keys(fields).length) throw new ControlFailure("invalid_input", "This stop's recheck is check-again, which takes no --without-sending-reply or --message-reviewed; those apply at a hand-back stop.", 2);
    return undefined;
  }
  if (old && old.instruction.action !== "waive-and-advance") throw new ControlFailure("command_id_conflict", "Command ID already belongs to a different action. Use a new ID for a new instruction.", 2);
  const offer = engine.markCompleteOffer();
  fields.check_run_id = old ? old.instruction.inputs.check_run_id : offer.offered ? offer.checkRunId : NO_CHECK_RUN;
  fields.via = "command_line";
  return undefined;
}

/** Text status begins with the activity progress block, then the result's fields (AC-WAIVE-10). */
function withProgress(answer: Result): ResponseSpool {
  const rows = answer.progress as ProgressRow[] | undefined;
  const heading = progressHeading(answer);
  const body = spoolResult(answer, false);
  const requirements = requirementsStatus(answer);
  const held = heldText(answer);
  if (!requirements && !rows?.length && !held) return body;
  const output = new ResponseSpool();
  try {
    if (held) output.append(Buffer.from(`${held}\n`));
    if (requirements) output.append(Buffer.from(requirements + "\n"));
    if (rows?.length) output.append(Buffer.from(`${progressText(heading, rows, statusPause(answer.live_control), [], statusLabels(answer))}\n`));
    for (const chunk of body.chunks()) output.append(chunk);
    return output;
  } catch (error) { output.close(); throw error; }
  finally { body.close(); }
}

/** How long `POST /api/control/v1/account/refresh` waits for the one Refresh before answering from the snapshot. */
export const ACCOUNT_REFRESH_WAIT_MS = 30_000;

/** Waits for `work` or `ms`, whichever comes first; the work carries on either way. */
async function waitAtMost(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([work, new Promise<void>(done => { timer = setTimeout(done, ms); timer.unref(); })]);
  clearTimeout(timer);
}
