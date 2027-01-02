import { holdOn } from "../live/holds.js";
import { phasesRunChangeProblem, type PhasesRunChange } from "../state/phases-run.js";
import { overviewFile, reviewFile } from "../requirements/git.js";
import { THRESHOLD_AGENTS, type HeldThresholds } from "../models/thresholds.js";
import type { AgentId } from "../state/records.js";
import { feedbackProblem, FEEDBACK_LIMIT_BYTES } from "../requirements/stages.js";
import { type AuditLoopSettings } from "../state/audit-loops.js";
import { validLiveTarget, sameLiveTarget, canonicalLiveTarget, messageInputProblem } from "../live/target.js";
import { readBaseline } from "../engine/plan-reconciliation.js";
import { judgedPhase } from "../engine/plan-reading.js";
import { executionDeliveries } from "../engine/continuation-state.js";
import { randomUUID } from "node:crypto";
import { instructionPhase, type Action, type JournalAction, type Receipt } from "../control/commands.js";
import { sameRecoveryTarget, validRecoveryTarget } from "../engine/phase-recovery.js";
import { ControlFailure, errorFact, exitFor, result as controlResult } from "../control/result.js";
import { installInspectionRoutes } from "../control/server.js";
import type { KilnUpdate } from "../kiln-update.js";
import { installKilnUpdateRoutes } from "./kiln-update-routes.js";
import { bindLegacySessions, cacheSnapshot, inspectionSnapshot } from "../control/projection.js";
import { BillingError } from "../billing/authority.js";
import { normalizeMergeTarget, type DevelopmentSettings } from "../state/development-delivery.js";
// The local server: the compiled browser view and a small HTTP API with server-sent events,
// on loopback only (PRD AC-VIEW-01, AC-VIEW-06, AC-MULTI-02; technical design, "The Local
// Server", "HTTP API"). It reaches the engine only through the engine's commands and its
// snapshots, so another client calling the same API can do exactly what the view can, and no
// more ("Control From Outside the Browser").

import { timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import type { Server } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";
import type { CommandResult, Engine, ExitNotice, SettingsChange as RunSettingsChange } from "../engine/engine.js";
import type { CompletedPlanCheck } from "../engine/completed-plan-discovery.js";
import { startFromChoice } from "../engine/finished-start-from.js";
import { modelsTable, NEW_PHASES_ON_THESE } from "../engine/models-tab.js";
import { buildSnapshot, labelledExecution, labelledPlanCheck, type DocumentsFound, type Snapshot } from "../engine/snapshot.js";
import { readOutputLines } from "../session/claude-session.js";
import { NewerSchemaError } from "../state/records.js";
import { cursorChoice, cursorKey } from "../models/cursor-choice.js";
import { DEFAULTS_ROWS, type DefaultsRow, type FamilyChoice, type ModelChoice } from "../models/model-defaults.js";
import type { ModelTarget } from "../engine/engine.js";
import { editSkillChoice, rowStarts, saveAsDefaults, type SkillChange, saveSettings, settingsView, useDefaults, type Refusal, type SettingsViewName } from "../models/model-defaults-edit.js";
import type { RowChange, SaveTarget, SettingsChange } from "../models/settings-change.js";
import type { PlanEntryRow } from "../models/plan-entries.js";
import { ROW_NAMES } from "../models/model-rows.js";
import { AuditRefusal } from "../audit/contracts.js";
import { RESULT_CHECK } from "../audit/admission.js";
import { homeMessageOf, type HomeLink } from "../home/home-link.js";
import { heldIn, type InstructionOrigin } from "../control/held-instruction.js";
import { runLine, UNNAMED_STEP, type RunLine } from "../control/run-line.js";
import { CHECKING_SESSION } from "../engine/parallel-view.js";
import { strictJson, REPORT_LIMIT } from "../audit/storage.js";

export interface LocalServerOptions {
  engine: Engine;
  /** What Documents found shows, read once per `kiln run` (not started only). */
  documents?: DocumentsFound;
  /** TCP port; 0 lets the OS atomically assign an unused loopback port. */
  port: number;
  /** The PRD folder's name: the view's path, `/<folder>`. */
  folderName: string;
  featureName: string;
  /** The PRD's token, from its record (technical design, "Local security"). */
  token: string;
  /** The built view; the package's `dist/view` unless a test gives another. */
  viewDirectory?: string;
  /** How often the event stream sends a heartbeat: every 5 seconds. */
  heartbeatMs?: number;
  /** This Kiln's update state: the newer release, What's new, Later and Update Kiln (Kiln Update Notice). */
  kilnUpdate?: KilnUpdate;
  /** The home screen this run follows, whose message `POST /api/control/v1/home` takes and whose address and counts the snapshot carries (Kiln Home Status and Navigation, "One Tab"). */
  homeLink?: HomeLink;
}

export interface LocalServer {
  /** `http://127.0.0.1:<port>/<folder>`, the address Kiln prints. */
  readonly address: string;
  /** Ends every event stream and closes the server. */
  close(): Promise<void>;
  /**
   * Moves everything the server serves to the engine a reset built (run restart "Architecture",
   * item 2): open event streams resubscribe, the inspection projection is written from it and each
   * page is sent its snapshot, so open pages stay connected.
   */
  replaceEngine(next: Engine): void;
}

const HEARTBEAT_MS = 5_000;
/** Snapshots are sent at most this often while the engine changes quickly. */
const SNAPSHOT_THROTTLE_MS = 100;
export const TOKEN_HEADER = "X-Kiln-Token";

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

export const SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  // Only Kiln's own origin; nothing the view loads leaves the machine (AC-INSTALL-02).
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
};

/**
 * Serves the PRD's browser view and API on `127.0.0.1:<port>`.
 *
 *   const server = await startLocalServer({ engine, documents, port: 4700, folderName: "customer-returns", featureName: "Customer returns", token });
 *   server.address  // "http://127.0.0.1:4700/customer-returns"
 *   await server.close();
 */
export async function startLocalServer(options: LocalServerOptions): Promise<LocalServer> {
  const { port, folderName } = options;
  // The holder: every route, stream and projection reads the engine through this one binding.
  let engine = options.engine;
  // A run from source material changes its name once its PRD is written.
  const name = () => engine.record.origin ? engine.paths.featureName : options.featureName;
  let documents = options.documents;
  // The package's dist/view, from the compiled server in dist/ or its source in src/.
  const viewDirectory = options.viewDirectory ?? fileURLToPath(new URL("../../dist/view/", import.meta.url));
  const viewRoot = existsSync(viewDirectory) ? realpathSync.native(viewDirectory) : viewDirectory;
  const allowedHosts = new Set(port === 0 ? [] : [`127.0.0.1:${port}`, `localhost:${port}`]);
  const streams = new Set<SSEStreamingApi>();
  let closing = false;
  const snapshot = (): Snapshot => {
    // Read once: the run's status line over this view says whether it works, for its exit control too.
    const view = engine.readingWork(() => buildSnapshot(engine, engine.resetDocuments() ?? documents), built => runLine(engine, built).working);
    const controls = engine.controlView();
    if (view.requirements?.review) view.requirements.review.resumeAvailable = controls.controls.some(action => action.name === "resume" && action.available);
    const link = options.homeLink?.view();
    // The home that started this run waits to exit, and whether this run has stopped at that hold (technical design, "Exit after the current step").
    const home = link && link.startedHere && options.homeLink!.exitWaiting ? { ...link, exiting: true as const, ...(engine.heldForExit ? { held: true as const } : {}) } : link;
    // The run's own exit page names what it is doing and since when, as its status `line` gives them (AC-EXIT-08), the step that
    // goes on behind a held instruction included (Kiln Run It Again AC-HOLD-02).
    const line = runLine(engine, view);
    const doing = line.doing ?? (line.unconfirmed ? { text: CHECKING_SESSION } : named(line.going_on));
    const exit = view.exit ? { ...view.exit, working: line.working || !!line.unconfirmed || engine.phaseWorking || engine.workingBehindWait, modes: view.exit.available ? engine.exitModes() : [], ...(doing ? { doing } : {}) } : undefined;
    return { ...view, ...(exit ? { exit } : {}), controlToken: controls.token, unsentReplies: engine.commands.unsent(controls.target).map(r => ({ id: r.id, text: r.reply_text! })), ...(home ? { home } : {}) };
  };
  /** The engine's readings of whether the run is working and what it is doing, from the run's status `line`, so the exit page, its modes and the home agree. */
  const probe = (target: Engine) => {
    target.workingProbe = () => runLine(target, buildSnapshot(target, target.resetDocuments() ?? documents)).working;
    target.doingProbe = () => {
      const line = runLine(target, target.readingWork(() => buildSnapshot(target, target.resetDocuments() ?? documents), built => runLine(target, built).working));
      return (line.doing ?? (line.unconfirmed ? undefined : named(line.going_on)))?.text;
    };
    target.startedByLiveHome = () => options.homeLink?.startedByLiveHome ?? false;
  };
  probe(engine);
  /** The home's exit state as this run holds by it: waiting holds, open or gone lifts (technical design, "Exit after the current step"). */
  const followHomeExit = () => {
    if (options.homeLink?.exitWaiting) engine.holdForHomeExit();
    else engine.liftExitHold("home");
  };
  followHomeExit();

  bindLegacySessions(engine);
  let inspectionCacheError: string | undefined;
  const preserveInspection = () => {
    try { cacheSnapshot(engine, inspectionSnapshot(engine)); inspectionCacheError = undefined; }
    catch { inspectionCacheError = "The latest inspection projection could not be saved; retained facts may be older."; }
  };
  preserveInspection();
  let pendingInspection: NodeJS.Timeout | undefined;
  const onInspectionChange = () => {
    // A stopped engine (a reset under way) writes no projection into the directory the reset cleans.
    if (closing || pendingInspection || engine.stopping) return;
    // Output bursts share one observation; live reads still project current engine facts.
    pendingInspection = setTimeout(() => { pendingInspection = undefined; preserveInspection(); }, SNAPSHOT_THROTTLE_MS);
    pendingInspection.unref();
  };
  let offInspection = engine.onChange(onInspectionChange);
  // After the run's own Exit after the current step, it ends once it is no longer working (AC-EXIT-08), read after the change settles.
  let exitCheck: NodeJS.Immediate | undefined;
  const watchExit = (target: Engine) => target.onChange(() => {
    if (exitCheck || target.exitHoldBy !== "self") return;
    exitCheck = setImmediate(() => { exitCheck = undefined; if (target === engine) target.exitIfDone(); });
  });
  let offExitWatch = watchExit(engine);
  /** Each open event stream's subscriptions, moved to a new engine by a reset. */
  const subscriptions = new Map<SSEStreamingApi, { bind: () => () => void; off: () => void; send: () => void }>();
  /** Counts up with each snapshot and each answer, so a page can tell that an answer arrived after a snapshot written later. */
  let statusOrder = 0;

  const app = new Hono();
  app.onError((error, c) => c.json({ ok: false, reason: error instanceof NewerSchemaError ? error.message : "Kiln could not read the requested state." }, error instanceof NewerSchemaError ? 409 : 500));

  app.use("*", async (c, next) => {
    // A Host other than Kiln's own address defeats DNS rebinding (AC-VIEW-06).
    const host = c.req.header("host") ?? "";
    if (!allowedHosts.has(host.toLowerCase())) return refuse(c, 403, "Kiln answers only at its own address.");
    if (c.req.path.startsWith("/api/")) {
      const token = c.req.header(TOKEN_HEADER) ?? (c.req.path === "/api/events" ? c.req.query("token") : undefined);
      if (!tokenMatches(token, options.token)) return refuse(c, 403, "This request doesn't carry Kiln's token.");
      // Anything that changes state also needs an Origin matching the Host it was sent to.
      if (c.req.method !== "GET" && c.req.header("origin") !== `http://${host.toLowerCase()}`) return refuse(c, 403, "This request comes from another site.");
    }
    await next();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(name, value);
    if (c.req.method !== "GET") c.res.headers.set("X-Kiln-Order", String(++statusOrder));
    if (c.req.path === `/${folderName}/stakeholder-review` || c.req.path === `/${folderName}/technical-design-overview`) c.res.headers.set("Content-Security-Policy", "sandbox allow-scripts allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  });

  // While a folder is missing, only Check again and reads act (missing worktree recovery, "Interfaces").
  // The control route's actions reach the engine's own guard, which reruns the folder check.
  app.use("/api/*", async (c, next) => {
    if (engine.folderMissing && c.req.method !== "GET" && !FOLDER_MISSING_ROUTES.has(c.req.path) && !c.req.path.startsWith("/api/control/")) {
      return c.json({ ok: false, code: "folder_missing", reason: "This run’s folder is missing. Nothing can run until it is put back or the run is set up again." }, 409);
    }
    await next();
  });

  // A route that isn't an instruction of its own is refused `busy` while one is held too, and says which (Kiln Run It Again AC-HOLD-03).
  app.use("/api/*", async (c, next) => {
    await next();
    const held = c.res.status === 409 && c.req.method !== "GET" && !c.req.path.startsWith("/api/control/") ? engine.commands.heldBack : undefined;
    if (!held) return;
    const body = await c.res.clone().json() as Record<string, unknown>;
    if (body.code === "busy" && body.held_by === undefined) c.res = c.json({ ...body, ...held }, 409);
  });

  // The home's message (Kiln Home Status and Navigation, "Interfaces"): accepted from the home this run follows; answers whether the run is working.
  app.post("/api/control/v1/home", async (c) => {
    const message = homeMessageOf(await c.req.json().catch(() => undefined));
    if (typeof message === "string") return c.json({ ok: false, code: "invalid_input", reason: message }, 400);
    if (!options.homeLink) return c.json({ ok: false, code: "control_unavailable", reason: "This run follows no home screen." }, 409);
    const accepted = options.homeLink.receive(message);
    followHomeExit();
    const view = engine.readingWork(() => buildSnapshot(engine, engine.resetDocuments() ?? documents), built => runLine(engine, built).working);
    const line = runLine(engine, view);
    return c.json({ ok: true, accepted, working: line.working || engine.phaseWorking || engine.workingBehindWait, held: line.held });
  });
  const offHome = options.homeLink?.onChange(() => { followHomeExit(); for (const subscription of subscriptions.values()) subscription.send(); });
  // The home that started this run stops it as Ctrl+C would (technical design, "Stopping a run"): accepted only from that home.
  app.post("/api/control/v1/stop", async (c) => {
    const body = await c.req.json().catch(() => undefined) as { home?: { pid?: unknown; process_start_time?: unknown }; notice?: unknown } | undefined;
    const home = body?.home;
    const notice = exitNoticeOf(body?.notice);
    if (!home || !Number.isSafeInteger(home.pid) || typeof home.process_start_time !== "string" || !notice) return c.json({ ok: false, code: "invalid_input", reason: "Send the home's identity and its exit notice." }, 400);
    if (!options.homeLink?.isStartingHome({ pid: home.pid as number, process_start_time: home.process_start_time })) return c.json({ ok: false, code: "control_unavailable", reason: "Only the home screen that started this run stops it." }, 409);
    engine.stopForHome(notice);
    return c.json({ ok: true }, 202);
  });

  await installInspectionRoutes(app, () => engine, () => inspectionCacheError, () => options.homeLink?.follows ?? false, undefined, body => saveModelDefaults(body, "command_line"));

  app.get("/api/delivery/evidence/:digest", c => {
    const digest = c.req.param("digest");
    if (!/^[0-9a-f]{64}$/.test(digest) || !engine.record.developmentDelivery?.checkpoints.some(one => [...one.evidence, ...(one.evidenceHistory ?? [])].some(fact => fact.rawDigest === digest) || one.operations.some(op => op.failureEvidencePath?.endsWith(`${digest}.json`)))) return refuse(c, 404, "No retained evidence with this digest belongs to the execution.");
    const path = join(engine.stateDirectory, "delivery-evidence", `${digest}.json`);
    return c.json(JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>);
  });
  const auditError = (c: Context, error: unknown) => {
    const refused = error instanceof AuditRefusal ? error : new AuditRefusal("evidence_unavailable", (error as Error).message, 503);
    return c.json({ code: refused.code, reason: refused.message, criteria: refused.criteria, checks: [{ name: RESULT_CHECK, passed: false, facts: [refused.message] }] }, refused.status);
  };
  app.get("/api/audit", async c => {
    try { return c.json(await engine.auditCommand("status")); } catch (error) { return auditError(c, error); }
  });
  for (const action of ["snapshot", "result"] as const) app.post(`/api/audit/${action}`, async c => {
    try {
      if (Number(c.req.header("content-length")) > REPORT_LIMIT) throw new AuditRefusal("report_too_large", `Maximum request size is ${REPORT_LIMIT} bytes.`, 413);
      const reader = c.req.raw.body?.getReader(); if (!reader) throw new AuditRefusal("malformed_request", "Request needs a JSON object.", 400);
      const chunks: Uint8Array[] = []; let size = 0;
      try { while (true) { const next = await reader.read(); if (next.done) break; size += next.value.length; if (size > REPORT_LIMIT) throw new AuditRefusal("report_too_large", `Maximum request size is ${REPORT_LIMIT} bytes.`, 413); chunks.push(next.value); } }
      finally { reader.releaseLock(); }
      let body: unknown;
      try { body = strictJson(Buffer.concat(chunks).toString("utf8")); }
      catch (error) { if (error instanceof AuditRefusal && error.code === "invalid_report") throw new AuditRefusal("malformed_request", error.message, 400); throw error; }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new AuditRefusal("malformed_request", "Request needs a JSON object.", 400);
      const result = await engine.auditCommand(action, body as Record<string, unknown>);
      const outcome = result as import("../audit/contracts.js").AuditResult;
      if (action === "result" && outcome.disposition === "unresolved") {
        const refusal = outcome.refusal ?? { code: "invalid_report", reason: "Required audit checks failed.", criteria: [], status: 422 as const };
        return c.json({ ...outcome, code: refusal.code, reason: refusal.reason, criteria: refusal.criteria }, refusal.status);
      }
      return c.json(result);
    } catch (error) { return auditError(c, error); }
  });
  app.get("/api/preparation", async c => {
    const status = await engine.preparationReadStatus(c.req.query("executionId"), c.req.query("phaseId"));
    return status ? c.json(status) : refuse(c, 404, "No assigned preparation has that execution/phase identity.");
  });
  app.post("/api/preparation/result", async c => {
    const body = await jsonBody(c); if (!body) return refuse(c, 400, "Submit a JSON preparation result.");
    try { const result = await engine.submitPreparation(body); return c.json(result, result.status); }
    catch (error) { return c.json({ ok: false, reason: (error as Error).message }, 503); }
  });
  app.get("/api/preparation/output/:id", c => {
    const executionId = c.req.query("executionId");
    const record = executionId ? engine.historicalExecution(executionId)?.record : engine.record;
    const attempt = record?.preparation?.attempts.find(row => row.id === c.req.param("id"));
    if (!attempt) return refuse(c, 404, "No current preparation check has that identity.");
    try { return c.text(readFileSync(attempt.output, "utf8")); }
    catch { return c.json({ ok: false, reason: "The retained check output is unavailable." }, 503); }
  });
  app.get("/api/delivery", async c => {
    const required = engine.helperPhaseRequired(c.req.query("phaseId"));
    return required ? c.json({ ok: false, code: "phase_required", reason: required }, 409) : c.json(await engine.deliveryReadStatus(c.req.query("phaseId")));
  });
  for (const action of ["assessment", "prepare", "evidence"] as const) app.post(`/api/delivery/${action}`, async c => {
    const body = await jsonBody(c); if (!body) return refuse(c, 400, "The body must be a JSON object.");
    const result = await engine.deliveryCommand(action, body, c.req.query("phaseId"));
    return result.ok ? c.json(result.delivery) : commandRefused(c, result);
  });

  app.post("/api/development-authorization", async c => {
    const body = await jsonBody(c); if (!body) return refuse(c, 400, "The body must be a JSON object.");
    if (body.proposalId !== undefined) {
      try { const result = await engine.authorizeContinuationTarget(body); return c.json(result, result.status); }
      catch (error) { return c.json({ ok: false, reason: (error as Error).message }, 503); }
    }
    const result = engine.changeRefusal ?? engine.authorizeDevelopmentTarget(body);
    return result.ok ? c.json({ authorization: engine.deliveryStatus().authorization }) : commandRefused(c, result);
  });

  for (const action of ["accept", "retry"] as const) app.post(`/api/continuation/${action}`, async c => {
    const body = await jsonBody(c); if (!body) return refuse(c, 400, "Use a JSON command object.");
    try { const result = await engine.continuationCommand(action, body); return c.json(result, result.status); }
    catch (error) { return c.json({ ok: false, code: error instanceof ControlFailure ? error.code : "state_unavailable", reason: (error as Error).message }, error instanceof ControlFailure && error.code === "invalid_input" || error instanceof ControlFailure && error.code === "command_id_conflict" ? 400 : 503); }
  });
  app.get("/api/continuation/acceptances/:id", c => {
    const acceptance = engine.continuationAcceptance(c.req.param("id"));
    return acceptance ? c.json({ acceptance }) : refuse(c, 404, "No retained acceptance has that identity.");
  });
  app.get("/api/executions", c => {
    const rows = [...(engine.record.continuation?.executions ?? [])].reverse();
    const cursor = c.req.query("cursor"); let start = 0;
    if (cursor) {
      const id = Buffer.from(cursor, "base64url").toString("utf8");
      const index = rows.findIndex(row => row.executionId === id);
      if (index < 0 || Buffer.from(id).toString("base64url") !== cursor) return refuse(c, 400, "Invalid execution cursor.");
      start = index + 1;
    }
    const page = rows.slice(start, start + 100);
    return c.json({ executions: page.map(({ archiveId: _archiveId, ...row }) => { void _archiveId; return labelledExecution(engine, row); }), nextCursor: start + 100 < rows.length ? Buffer.from(page.at(-1)!.executionId).toString("base64url") : null });
  });
  app.get("/api/executions/:id", c => {
    const execution = engine.historicalExecution(c.req.param("id"));
    if (!execution) return refuse(c, 404, "No execution has that identity.");
    const record = execution.record;
    const baseline = record.planReconciliation?.baselineId ? readBaseline(engine.stateDirectory, record.planReconciliation.baselineId) : undefined;
    return c.json({ execution: { executionId: record.executionId, startedAt: record.startedAt, completedAt: record.completedAt, branch: record.settings.featureBranch, deliveries: executionDeliveries(record), pullRequests: record.pullRequests ?? [], phases: (record.plan ?? []).map(phase => {
      const facts = Object.entries(record.phases).find(([key]) => judgedPhase(record.plan ?? [], key)?.id === phase.id)?.[1];
      return { id: phase.id, title: phase.title, closed: phase.closed, doneAt: facts?.doneAt ?? baseline?.completions[phase.id]?.doneAt, sessions: facts?.sessionIds ?? [] };
    }), sessions: Object.entries(record.phases).flatMap(([phaseKey, facts]) => facts.sessionIds.map(sessionId => ({ phaseKey, sessionId }))), activities: record.activities ?? [] } });
  });

  app.get("/api/snapshot", (c) => c.json(snapshot()));
  // The update strip's state and its buttons (Kiln Update Notice, "Routes").
  installKilnUpdateRoutes(app, options.kilnUpdate);

  // Check again on the Folder missing page: the folder check, the facts and, once every folder passes, leaving the mode (AC-SETUP-06).
  app.post("/api/folder-setup/check", async (c) => {
    if (!engine.isUnderway || engine.currentlyComplete) return c.json({ ok: false, code: "wrong_activity", reason: "Only an unfinished run checks its folders." }, 409);
    await engine.checkFoldersAgain();
    const view = snapshot();
    return c.json({ ok: true, state: view.feature.state, ...(view.folderMissing ? { folderMissing: view.folderMissing } : {}) });
  });

  // The setup panel's draft: one change, checked and previewed; nothing is saved (AC-SETUP-01, AC-SAFE-01).
  app.post("/api/folder-setup/panel", async (c) => {
    const body = await c.req.json().catch(() => undefined) as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object") return c.json({ ok: false, code: "invalid_input", reason: "Send the starting point and fields." }, 400);
    const answer = await engine.changeFolderPanel(body);
    return answer.ok ? c.json(answer) : c.json(answer, answer.status);
  });

  // Start on the Folder missing page (AC-SETUP-04, AC-SETUP-05, AC-SAFE-01 to 04).
  app.post("/api/folder-setup/start", async (c) => {
    const body = await c.req.json().catch(() => undefined) as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object") return c.json({ ok: false, code: "malformed_request", reason: "Send the displayed facts, preview and a command ID." }, 400);
    const answer = await engine.folderSetupStartCommand(body);
    return answer.ok ? c.json({ ok: true }) : c.json(answer, answer.status);
  });

  app.get("/api/events", (c) =>
    streamSSE(c, async (stream) => {
      streams.add(stream);
      let pending: NodeJS.Timeout | undefined;
      let lastSent = 0;
      const sendSnapshot = () => {
        pending = undefined;
        if (closing || !streams.has(stream)) return;
        lastSent = Date.now();
        void stream.writeSSE({ event: "snapshot", id: String(++statusOrder), data: JSON.stringify(snapshot()) });
      };
      const onChange = () => {
        if (closing || pending) return;
        pending = setTimeout(sendSnapshot, Math.max(0, SNAPSHOT_THROTTLE_MS - (Date.now() - lastSent)));
      };
      const bind = () => {
        const offs = [
          engine.onChange(onChange),
          engine.claude?.onChange(onChange),
          engine.onOutput((sessionId, lines) => void stream.writeSSE({ event: "output", data: JSON.stringify({ sessionId, lines }) })),
          engine.onPartial((sessionId, partial) => void stream.writeSSE({ event: "partial", data: JSON.stringify({ sessionId, ...partial }) })),
          // Exit Kiln (Kiln After Delivery AC-EXIT-02): the page shows Kiln has exited and stops reconnecting.
          engine.onExited((exit) => void stream.writeSSE({ event: "exited", data: JSON.stringify(exit) })),
          // A connected page is what puts unneeded accounts and Cursor CLI's usage on the schedule (Kiln Accounts and Usage, "The schedule").
          engine.pageConnected(),
        ];
        return () => { for (const off of offs) off?.(); };
      };
      const subscription = { bind, off: bind(), send: sendSnapshot };
      subscriptions.set(stream, subscription);
      const heartbeat = setInterval(() => void stream.writeSSE({ event: "heartbeat", data: new Date().toISOString() }), options.heartbeatMs ?? HEARTBEAT_MS);
      const closed = new Promise<void>((resolve) => stream.onAbort(resolve));
      // An engine a reset built reruns the start checks first, before the field checks (run restart AC-RESET-04).
      // Otherwise the plan's names are reached again, so a checkout cloned since, or an answer given in another Kiln, is found (find repositories anywhere "Finding a Checkout").
      const rechecked = await engine.rerunStartChecks().catch(() => false);
      if (!rechecked) await engine.resolveRepositoriesBeforeStart(true).catch(() => undefined);
      // Start from's default follows the home's line (Kiln Pick Up Work Built by Hand AC-PICKUP-06), ahead of the base check that reads it.
      await engine.openStartFrom().catch(() => undefined);
      // Each page load or reconnect asks origin again, before Start (Worktree and Branch Setup).
      engine.checkBase();
      // ...and an unfinished run's folders again; the result is published through this stream (AC-GONE-01).
      // The check is awaited before the first snapshot, so a page never opens on a stale phase state.
      if (engine.isUnderway && !engine.currentlyComplete) await engine.folderGuard().catch(() => undefined);
      // A stopped or held phase's work is read before the first snapshot too, so its case is that of the branch as the page opens (run restart "Work").
      if (engine.isUnderway && !engine.currentlyComplete && !engine.folderMissing) await engine.refreshStoppedWork().catch(() => undefined);
      sendSnapshot();
      await closed;
      clearInterval(heartbeat);
      clearTimeout(pending);
      subscription.off();
      subscriptions.delete(stream);
      streams.delete(stream);
    }),
  );

  app.get("/api/sessions/:sessionId/output", (c) => {
    const sessionId = c.req.param("sessionId");
    const executionId = c.req.query("executionId");
    const execution = executionId ? engine.historicalExecution(executionId) : { record: engine.record };
    if (!execution) return refuse(c, 404, "No execution has that identity.");
    const phaseKey = Object.entries(execution.record.phases).find(([, facts]) => facts.sessionIds.includes(sessionId))?.[0];
    const session = phaseKey === undefined ? undefined : engine.sessionRecord(phaseKey, sessionId);
    const legacy = "legacyBindings" in execution ? execution.legacyBindings as import("../engine/continuation-state.js").CompletedExecution["legacyBindings"] : undefined;
    if (!session || session.executionId && session.executionId !== execution.record.executionId || !session.executionId && executionId && executionId !== engine.record.executionId && (legacy?.version !== 1 || legacy.execution_id !== execution.record.executionId || legacy.sessions[`${phaseKey}/${sessionId}`] !== session.createdAt)) return refuse(c, 404, "No session with that ID belongs to this execution.");
    const lines = readOutputLines(engine.stateDirectory, session);
    const before = Number.parseInt(c.req.query("before") ?? "", 10);
    const limit = Math.min(Math.max(Number.parseInt(c.req.query("limit") ?? "", 10) || 200, 1), 1000);
    const earlier = Number.isFinite(before) ? lines.filter((line) => line.line < before) : lines;
    return c.json({ lines: earlier.slice(-limit), total: lines.length });
  });

  // The steps and commits of work at rest, for its session page (Kiln Follow Your Run UI AC-SESSION-01).
  app.get("/api/work/:key/record", async (c) => {
    const found = await engine.workRecord(c.req.param("key"), c.req.query("executionId"));
    return found ? c.json(found) : refuse(c, 404, "No work with that identity belongs to this execution.");
  });

  // A phase's document, read when a person opens its Summary (Kiln Follow Your Run UI AC-PLAN-05).
  app.get("/api/phases/:id/document", (c) => {
    const found = engine.phaseDocument(c.req.param("id"));
    return found ? c.json(found) : refuse(c, 404, "Kiln can’t find a document for this phase that it can read.");
  });

  app.post("/api/live/message", async c => {
    const body = await liveBody(c);
    // Aimed at a requirements session, a message is feedback, up to 32 KiB: one too long to deliver live is applied by a fresh session (AC-TALK-01).
    const problem = messageInputProblem(body?.text, engine.requirementsOpen);
    const tooLarge = typeof body?.text === "string" && (engine.requirementsOpen ? Buffer.byteLength(body.text, "utf8") > FEEDBACK_LIMIT_BYTES : body.text.length > 4000);
    if (!body || Object.keys(body).sort().join() !== "instructionId,target,text" || typeof body.instructionId !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(body.instructionId) || !validLiveTarget(body.target) || problem) return c.json({ ok: false, code: tooLarge ? "input_too_large" : "invalid_request", reason: problem ?? "Supply instructionId, exact target and plain text.", observedAt: new Date().toISOString(), remedy: "Revise the message or refresh the session." }, tooLarge ? 413 : 400);
    // Message Claude aimed at a requirements session joins the feedback list: it never takes a delivery hold (Kiln Requirements Stages, "Feedback").
    if (engine.requirementsOpen) return feedbackControl(c, body.instructionId, { text: body.text });
    try {
      const answer = engine.commands.submit({ command_id: body.instructionId, execution_id: body.target.executionId, status_token: JSON.stringify(canonicalLiveTarget(body.target)), action: "message", inputs: { target: body.target, text: body.text } }, "caller", false, "browser");
      const receipt = answer.operation as Receipt | undefined;
      if (!answer.ok && receipt?.state === "refused") return c.json({ ok: false, code: answer.errors[0]?.code === "stale_status_token" ? "stale_target" : answer.errors[0]?.code === "control_unavailable" ? "input_unavailable" : answer.errors[0]?.code, reason: answer.errors[0]?.message, ...heldIn(answer), receipt, observedAt: new Date().toISOString(), remedy: "Retain the text and refresh this conversation before a new instruction." }, 409);
      // A replay of accepted but uncertain delivery is still that original receipt,
      // never a pre-admission refusal and never a new write.
      return c.json({ ok: true, receipt }, 202);
    } catch (error) { const conflict = error instanceof ControlFailure && error.code === "command_id_conflict"; return c.json({ ok: false, code: conflict ? "instruction_conflict" : "state_unavailable", reason: (error as Error).message, instructionId: body.instructionId, observedAt: new Date().toISOString(), remedy: "Inspect this same instruction before retrying." }, conflict ? 409 : 503); }
  });
  app.get("/api/live/messages", c => {
    const sessionId = c.req.query("sessionId");
    if (!sessionId || !Object.values(engine.record.phases).some(f => f.sessionIds.includes(sessionId)) && !engine.messageReceipts().some(r => r.live_target?.sessionId === sessionId)) return c.json({ ok: false, code: "invalid_request", reason: "Select a conversation belonging to this PRD." }, 400);
    const before = c.req.query("before");
    const cursor = before && /^[A-Za-z0-9_-]{1,32}$/.test(before) ? Number(Buffer.from(before, "base64url").toString("utf8")) : undefined;
    if (before && (!Number.isSafeInteger(cursor) || cursor! < 1)) return c.json({ ok: false, code: "invalid_request", reason: "Invalid message cursor." }, 400);
    const all = engine.messageReceipts().filter(r => r.live_target?.sessionId === sessionId && (cursor === undefined || r.sequence < cursor));
    const page = all.slice(-50).reverse();
    return c.json({ ok: true, receipts: page.map(r => engine.commands.lookup(r.command_id).operation), ...(all.length > 50 ? { before: Buffer.from(String(page.at(-1)!.sequence)).toString("base64url") } : {}) });
  });
  app.post("/api/live/message-review", async c => {
    const body = await liveBody(c);
    if (!body || Object.keys(body).sort().join() !== "instructionId,receiptIds,target" || typeof body.instructionId !== "string" || !validLiveTarget(body.target)) return c.json({ ok: false, code: "invalid_request", reason: "Supply exact target and uncertain receipt IDs." }, 400);
    try {
      const answer = engine.commands.submit({ command_id: body.instructionId, execution_id: body.target.executionId, status_token: JSON.stringify(canonicalLiveTarget(body.target)), action: "message-review", inputs: { target: body.target, receipt_ids: body.receiptIds } }, "caller", false, "browser");
      if (!answer.ok) return c.json({ ok: false, code: answer.errors[0]?.code, reason: answer.errors[0]?.message, ...heldIn(answer) }, 409);
      await engine.commands.settled(body.instructionId);
      const receipt = engine.commands.lookup(body.instructionId).operation as Receipt;
      if (receipt.state !== "completed") return c.json({ ok: false, code: receipt.outcome ?? "state_unavailable", reason: receipt.reason }, 409);
      return c.json({ ok: true, receipt, receipts: engine.messageReceipts(body.target).map(r => engine.commands.lookup(r.command_id).operation) });
    } catch { return c.json({ ok: false, code: "state_unavailable", reason: "Review could not be durably recorded. Inspect this instruction." }, 503); }
  });

  app.post("/api/live/take-over", async c => {
    const body = await liveBody(c);
    if (!body || Object.keys(body).sort().join() !== "instructionId,target" || typeof body.instructionId !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(body.instructionId) || !validLiveTarget(body.target)) return c.json({ ok: false, code: "invalid_request", reason: "Supply instructionId and the exact live target.", observedAt: new Date().toISOString(), remedy: "Refresh the current session." }, 400);
    try {
      const answer = engine.commands.submit({ command_id: body.instructionId, execution_id: body.target.executionId, status_token: JSON.stringify(canonicalLiveTarget(body.target)), action: "take-over", inputs: { target: body.target } }, "caller", false, "browser");
      if (!answer.ok) return c.json({ ok: false, code: answer.errors[0]?.code, reason: answer.errors[0]?.message, ...heldIn(answer) }, 409);
      await engine.commands.settled(body.instructionId);
      const receipt = engine.commands.lookup(body.instructionId).operation as Receipt;
      if (receipt.state !== "completed") return c.json({ ok: false, code: receipt.outcome ?? "state_unavailable", reason: receipt.reason, receipt }, receipt.state === "failed" ? 409 : 503);
      return c.json({ ok: true, receipt, takeover: engine.forPhase(body.target.activityKey, () => engine.liveView()?.takeover) }, 202);
    } catch { return c.json({ ok: false, code: "state_unavailable", reason: "Pause now could not be durably established. Inspect this instruction before retrying." }, 503); }
  });
  // Cancel pause and keep going (Kiln Pause Now, "Interfaces"): browser only, admitted on the exact live target.
  app.post("/api/live/cancel-take-over", async c => {
    const body = await liveBody(c);
    if (!body || Object.keys(body).sort().join() !== "instructionId,takeoverInstructionId,target" || typeof body.instructionId !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(body.instructionId) || typeof body.takeoverInstructionId !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(body.takeoverInstructionId) || !validLiveTarget(body.target)) return c.json({ ok: false, code: "invalid_request", reason: "Supply instructionId, takeoverInstructionId and the exact live target.", observedAt: new Date().toISOString(), remedy: "Refresh the current session." }, 400);
    try {
      const answer = engine.commands.submitInternal({ command_id: body.instructionId, execution_id: body.target.executionId, status_token: JSON.stringify(canonicalLiveTarget(body.target)), action: "cancel-take-over", inputs: { target: body.target, takeover_instruction_id: body.takeoverInstructionId } }, false, "browser");
      if (!answer.ok) return c.json({ ok: false, code: answer.errors[0]?.code, reason: answer.errors[0]?.message, ...heldIn(answer) }, 409);
      await engine.commands.settled(body.instructionId);
      const receipt = engine.commands.lookup(body.instructionId).operation as Receipt;
      if (receipt.state !== "completed") return c.json({ ok: false, code: receipt.outcome ?? "state_unavailable", reason: receipt.reason, receipt }, receipt.state === "failed" ? 409 : 503);
      return c.json({ ok: true, receipt, outcome: "takeover_withdrawn" }, 202);
    } catch { return c.json({ ok: false, code: "state_unavailable", reason: "The cancel could not be durably recorded. Inspect this instruction before retrying." }, 503); }
  });
  // The run's Pause now and its Cancel (Kiln Parallel Phases, "HTTP"): browser only, each carrying the live targets the page saw.
  const runPauseRoute = (path: string, action: "pause-run" | "cancel-pause-run") => app.post(path, async c => {
    const body = await liveBody(c);
    const keys = action === "pause-run" ? "instructionId,targets" : "instructionId,runInstructionId,targets";
    if (!body || Object.keys(body).sort().join() !== keys || typeof body.instructionId !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(body.instructionId) || !Array.isArray(body.targets) || body.targets.length > 3 || !body.targets.every(validLiveTarget) || action === "cancel-pause-run" && (typeof body.runInstructionId !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(body.runInstructionId))) return c.json({ ok: false, code: "invalid_request", reason: action === "pause-run" ? "Supply instructionId and the live targets the page saw." : "Supply instructionId, runInstructionId and the live targets the page saw.", observedAt: new Date().toISOString(), remedy: "Refresh the page." }, 400);
    try {
      const inputs = action === "pause-run" ? { targets: body.targets } : { targets: body.targets, run_instruction_id: body.runInstructionId };
      const answer = engine.commands.submitInternal({ command_id: body.instructionId, execution_id: engine.record.executionId, status_token: "run-pause", action, inputs }, false, "browser");
      if (!answer.ok) return c.json({ ok: false, code: answer.errors[0]?.code, reason: answer.errors[0]?.message, ...heldIn(answer) }, 409);
      await engine.commands.settled(body.instructionId);
      const receipt = engine.commands.lookup(body.instructionId).operation as Receipt;
      if (receipt.state !== "completed") return c.json({ ok: false, code: receipt.outcome ?? "state_unavailable", reason: receipt.reason, receipt }, receipt.state === "failed" ? 409 : 503);
      return c.json({ ok: true, receipt, outcome: receipt.outcome }, 202);
    } catch { return c.json({ ok: false, code: "state_unavailable", reason: "The pause of the run could not be durably recorded. Inspect this instruction before retrying." }, 503); }
  });
  runPauseRoute("/api/live/pause-run", "pause-run");
  runPauseRoute("/api/live/cancel-pause-run", "cancel-pause-run");
  // Resume them all (Kiln Follow Your Run UI AC-PAUSE-03): goes on with every phase that pause of the run still holds.
  app.post("/api/live/resume-all", async c => {
    const body = await liveBody(c);
    const named = (id: unknown) => typeof id === "string" && /^[A-Za-z0-9_.-]{1,128}$/.test(id);
    if (!body || Object.keys(body).sort().join() !== "instructionId,pauseInstructionId" || !named(body.instructionId) || !named(body.pauseInstructionId)) return c.json({ ok: false, code: "invalid_request", reason: "Supply instructionId and pauseInstructionId.", observedAt: new Date().toISOString(), remedy: "Refresh the page." }, 400);
    try {
      const id = body.instructionId as string;
      const answer = engine.commands.submitInternal({ command_id: id, execution_id: engine.record.executionId, status_token: "run-pause", action: "resume-all", inputs: { pause_instruction_id: body.pauseInstructionId } }, false);
      if (!answer.ok) return c.json({ ok: false, code: answer.errors[0]?.code, reason: answer.errors[0]?.message }, 409);
      await engine.commands.settled();
      const receipt = engine.commands.lookup(id).operation as Receipt;
      if (receipt.state !== "completed") return c.json({ ok: false, code: receipt.outcome ?? "state_unavailable", reason: receipt.reason, receipt }, receipt.state === "failed" ? 409 : 503);
      return c.json({ ok: true, receipt, outcome: receipt.outcome }, 202);
    } catch { return c.json({ ok: false, code: "state_unavailable", reason: "Resuming the run could not be durably recorded. Inspect this instruction before retrying." }, 503); }
  });
  app.get("/api/live/instructions/:instructionId", c => {
    try { return c.json({ ok: true, receipt: engine.commands.lookup(c.req.param("instructionId")).operation }); }
    catch { return c.json({ ok: false, code: "receipt_not_found", reason: "No instruction with that ID belongs to this saved PRD." }, 404); }
  });
  app.post("/api/live/reconcile", async c => {
    const body = await liveBody(c);
    if (!body || Object.keys(body).sort().join() !== "instructionId,target" || !validLiveTarget(body.target) || typeof body.instructionId !== "string") return c.json({ ok: false, code: "invalid_request", reason: "Supply the held instruction and target." }, 400);
    const hold = holdOn(engine.record, body.target.activityKey);
    if (!hold || hold.instructionId !== body.instructionId || !sameLiveTarget(hold.target, body.target)) return c.json({ ok: false, code: "stale_target", reason: "This pause no longer owns the current activity." }, 409);
    await engine.reconcileTakeover();
    return c.json({ ok: true, takeover: engine.forPhase(hold.target.activityKey, () => engine.liveView()?.takeover) });
  });

  /**
   * Runs a one-phase action for the phase its request names in `X-Kiln-Phase`, or by its live target
   * (Kiln Parallel Phases, "HTTP"). While more than one phase is in progress, one that names none is
   * answered with the phases the action can act on now, and nothing changes; a retry of an
   * instruction Kiln already has keeps its first answer.
   */
  const onPhase = (c: Context, action: string, work: () => Promise<Response>, live?: unknown): Promise<Response> | Response => {
    const named = c.req.header("X-Kiln-Phase");
    if (named !== undefined && !/^[\w.-]{1,64}$/.test(named)) return c.json({ ok: false, code: "invalid_request", reason: "Name a phase by its id." }, 400);
    const scope = { action: action as JournalAction, inputs: validLiveTarget(live) ? { live_target: live } : {}, ...(named === undefined ? {} : { phase: named }) };
    const required = engine.commands.has(c.req.header("X-Kiln-Command-Id") ?? "") ? undefined : engine.phaseRequired(scope);
    if (required) return c.json({ ok: false, code: "phase_required", reason: required, phases: engine.phasesTakingAction(action) }, 409);
    return engine.forPhase(instructionPhase(scope), work);
  };
  /** The phase a request named, for the instruction it becomes. */
  const namedPhase = (c: Context) => { const phase = c.req.header("X-Kiln-Phase"); return phase === undefined ? {} : { phase }; };
  const targetIn = (body: Record<string, unknown>) => validLiveTarget(body.target) ? body.target : validRecoveryTarget(body.target) ? body.target.live : undefined;

  const legacyControl = async (c: Context, action: Action, inputs: Record<string, unknown> = {}, body?: Record<string, unknown>) => {
    const target = engine.phaseRecoveryTarget();
    const id = typeof body?.instructionId === "string" ? body.instructionId : c.req.header("X-Kiln-Command-Id") ?? randomUUID();
    const liveTarget = validLiveTarget(body?.target) ? body.target : undefined;
    if (liveTarget) {
      if (!engine.commands.has(id) && !sameLiveTarget(target?.live, liveTarget)) return c.json({ ok: false, code: "stale_target", reason: "This hand-back belongs to another attempt." }, 409);
      inputs = { ...inputs, live_target: liveTarget, ...(body?.reviewedReceiptIds !== undefined ? { reviewed_receipt_ids: body.reviewedReceiptIds } : {}) };
      const { instructionId: _id, ...fields } = body!;
      void _id;
      body = { ...fields, target: target ?? { executionId: liveTarget.executionId, phaseKey: liveTarget.activityKey, sessionId: liveTarget.sessionId, stoppedAt: "previous", live: liveTarget } };
    }
    if (body?.note !== undefined && typeof body.note !== "string") return c.json({ ok: false, reason: "The note must be text." }, 400);
    if (body && (target || "target" in body || "intent" in body)) {
      const allowed = action === "verify-and-advance" ? ["target", "intent", "withoutSendingReply", "reviewedReceiptIds"] : ["target", "note", "reviewedReceiptIds"];
      if (Object.keys(body).some(k => !allowed.includes(k)) || body.target !== undefined && !validRecoveryTarget(body.target) || body.note !== undefined && typeof body.note !== "string" || typeof body.note === "string" && body.note.trim().length > 4000 || action === "verify-and-advance" && body.intent !== undefined && !["verify", "advance"].includes(String(body.intent))) return c.json({ ok: false, code: "invalid_request", reason: "Invalid recovery request." }, 400);
      if (!engine.commands.has(id) && !sameRecoveryTarget(target, body.target as typeof target)) return c.json({ ok: false, code: "stale_target", reason: "Refresh the stopped conversation before acting." }, 409);
      if (action === "verify-and-advance" && !body.intent) return c.json({ ok: false, code: "invalid_request", reason: "Choose verify or advance." }, 400);
    }
    try {
      const view = engine.controlView();
      const answer = engine.commands.submit({ command_id: id, execution_id: liveTarget?.executionId ?? (c.req.header("X-Kiln-Status") ?? view.token).split(":")[0], status_token: liveTarget ? JSON.stringify(canonicalLiveTarget(liveTarget)) : c.req.header("X-Kiln-Status") ?? view.token, action, inputs, ...namedPhase(c) }, "caller", false, "browser");
      if (!answer.ok) return c.json({ ok: false, ...(c.req.header("X-Kiln-Command-Id") || answer.errors[0]!.code !== "control_unavailable" ? { code: answer.errors[0]!.code } : {}), reason: answer.errors[0]!.message, ...heldIn(answer) }, 409);
      await engine.commands.settled(id);
      const saved = engine.commands.lookup(id); const op = saved.operation as Receipt;
      const bound = JSON.parse(op.target) as unknown; const responseTarget = validRecoveryTarget(bound) ? bound : undefined;
      // A launch that failed, or that billing holds, has stopped its step again, which the page shows. One called off left the stop as it was, so the answer says why.
      if ((op.outcome === "dispatch_not_started" || op.outcome === "billing_hold") && responseTarget && !sameRecoveryTarget(engine.phaseRecoveryTarget(), responseTarget)) return c.json({ ok: true, outcome: "resume_requested", target: responseTarget, ...(c.req.header("X-Kiln-Command-Id") ? { command_id: id, operation: op, controlToken: engine.controlView().token } : {}) });
      // A settled pre-dispatch failure can be evaluated again after the user repairs the plan.
      if (op.state === "failed" && op.outcome === "check_unavailable" && op.effects.session === "not_started" && op.effects.plan === "not_advanced" && (op.effects.reply === "not_sent" || op.effects.reply === "not_applicable")) {
        return c.json({ ok: false, code: op.outcome, reason: op.reason, retryWithNewCommand: true, controlToken: engine.controlView().token }, 503);
      }
      if (op.state === "failed" || op.state === "indeterminate") return c.json({ ok: false, code: op.outcome === "state_write_failed" ? "state_write_failed" : op.outcome ?? "operation_indeterminate", reason: op.reason }, op.outcome === "state_write_failed" ? 500 : op.outcome === "check_unavailable" || op.state === "indeterminate" ? 503 : 409);
      const outcome = op.outcome === "phase_already_complete" ? "already_complete" : op.outcome === "completion_checks_failed" ? "still_stopped" : op.outcome === "session_resumed" ? "resume_requested" : op.outcome;
      return c.json({ ok: true, ...(action === "settings" ? settingsAnswer() : {}), ...(responseTarget && ["resume", "reply", "verify-and-advance"].includes(action) ? { outcome, target: responseTarget } : {}), ...(c.req.header("X-Kiln-Command-Id") ? { command_id: id, operation: op, controlToken: engine.controlView().token } : {}) });
    } catch { return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500); }
  };

  /**
   * Whether no other instruction owns control, once one being accepted just now has let go of it: a base
   * branch chosen right after an answer is saved, not refused (Kiln Start the Build Repositories AC-LIST-02, AC-HOLD-02).
   */
  const controlFree = async () => !engine.commands.heldBack && await engine.idleWithin(() => engine.commands.busy);

  /** What a settings change answers: the settings, and the Settings tab as it now stands. */
  const settingsAnswer = () => { const { settings, settingsRows } = snapshot(); return { settings, settingsRows }; };

  app.post("/api/settings", async (c) => {
    let body = await jsonBody(c);
    if (body === undefined) return refuse(c, 400, "The body must be a JSON object.");
    if (engine.reviewCheckFailedReason) return c.json({ ok: false, code: "control_unavailable", reason: engine.reviewCheckFailedReason }, 409);
    // Where Kiln starts from (run restart "Interfaces"): saved with the settings, before Start.
    if (body.start !== undefined) {
      const start = body.start as Record<string, unknown> | null;
      if (!start || typeof start !== "object" || !["new", "existing"].includes(start.from as string) || typeof start.bringUpToDate !== "boolean" || Object.keys(start).some(key => !["from", "bringUpToDate"].includes(key))) return refuse(c, 400, "start must be { from: \"new\" | \"existing\", bringUpToDate: boolean }.");
      if (!await controlFree()) return c.json({ ok: false, code: "busy", reason: "A durable instruction owns control." }, 409);
      const { start: _start, ...rest } = body;
      void _start;
      const result = await engine.changeStart({ from: start.from as "new" | "existing", bringUpToDate: start.bringUpToDate as boolean });
      if (!result.ok) return commandRefused(c, result);
      if (Object.keys(rest).length === 0) return c.json(settingsAnswer());
      body = rest;
    }
    const change = settingsChange(body);
    if (typeof change === "string") return refuse(c, 400, change);
    const loops = change.auditLoops;
    if (loops) {
      // The two limits (AC-CHOICE-01, AC-CHOICE-02): a field error for a value out of range or below its floor; nothing is clamped.
      const fieldErrors = engine.loopLimitErrors(loops);
      if (Object.keys(fieldErrors).length) return c.json({ ok: false, status: 422, reason: "The audit loop settings don't pass their checks.", fieldErrors }, 422);
    }
    // During a run they change through the settings control, as keep-awake does; before Start they are a draft field.
    if (Object.keys(change).every(k => ["keepAwake", "resumeAfterUsageLimit", "auditLoops", "waitAtEarlyReview", "steps", "phasesRun"].includes(k)) && Object.keys(change).length && (engine.record.startedAt !== undefined || !loops && !change.steps && !change.phasesRun && change.waitAtEarlyReview === undefined)) return legacyControl(c, "settings", { ...(change.steps ?? {}), ...(change.phasesRun?.choice === undefined ? {} : { phases_run: change.phasesRun.choice }), ...(change.phasesRun?.atMost === undefined ? {} : { at_most: change.phasesRun.atMost }), ...(change.keepAwake === undefined ? {} : { keep_awake: change.keepAwake }), ...(change.resumeAfterUsageLimit === undefined ? {} : { resume_after_usage_limit: change.resumeAfterUsageLimit }), ...(change.waitAtEarlyReview === undefined ? {} : { wait_at_early_review: change.waitAtEarlyReview }), ...(loops?.deliveryLimit === undefined ? {} : { delivery_audit_loops: loops.deliveryLimit }), ...(loops?.testLimit === undefined ? {} : { test_audit_loops: loops.testLimit }) });
    if (change.bases || change.baseBranch !== undefined ? !await controlFree() : engine.commands.busy) return c.json({ ok: false, code: "busy", reason: "A durable instruction owns control." }, 409);
    const result = await engine.changeSettings(change);
    if (result.ok) return c.json({ ...settingsAnswer(), ended: result.ended ?? [] });
    const refused = commandRefused(c, result);
    // With the tab as it is now, so a page that hasn't heard of the change asks with the current branches next time.
    return refused.status === 409 ? c.json({ ...await refused.json() as object, settingsRows: snapshot().settingsRows }, 409) : refused;
  });

  /**
   * `POST /api/settings-defaults` (Kiln Follow Your Run UI AC-DEFAULTS-01, AC-DEFAULTS-02): Save as my
   * defaults and Go back to my defaults for the tab the page showed, or Kiln's own settings in place
   * of a saved file that can't be read. A conflict answers with the tab as it is now.
   *
   *   { "action": "save" | "go_back", "revision": "<settingsRows.revision>" }
   *   { "action": "replace_unreadable" }
   */
  app.post("/api/settings-defaults", async (c) => {
    const body = await jsonBody(c);
    const { action, revision, ...others } = body ?? {};
    const valid = action === "replace_unreadable" ? revision === undefined : (action === "save" || action === "go_back") && typeof revision === "string";
    if (!valid || Object.keys(others).length) return refuse(c, 400, "The body takes action, save or go_back with the revision shown, or replace_unreadable.");
    if (action === "replace_unreadable") {
      const replaced = engine.settingsTab.replaceUnreadable();
      return replaced.ok ? c.json(settingsAnswer()) : commandRefused(c, replaced);
    }
    const answer = await legacyControl(c, "settings", { defaults: action, revision });
    if (answer.status !== 409) return answer;
    return c.json({ ...await answer.json() as object, settingsRows: snapshot().settingsRows }, 409);
  });

  // What one view of Model defaults shows, and a save of one change for every PRD or for this one (Kiln Accounts and Usage AC-VIEW-01 to AC-VIEW-08; "Interfaces", HTTP).
  const defaultsBody = (view?: SettingsViewName) => settingsView(engine.settingsPaths, { prd: name(), ...(view ? { view } : {}), lists: engine.modelContext.lists, agents: engine.modelDefaultsAgents(), claudeCodeInstalled: engine.claudeCodeInstalled });
  const unread = (refusal: Refusal) => ({ source: refusal.source, reason: refusal.reason, path: refusal.path, canRestore: refusal.canRestore, revision: refusal.revision });
  app.get("/api/cursor-presets", async c => {
    const group = c.req.query("model");
    if (!group || group.length > 128) return refuse(c, 400, "Give a named Grok Build model ID.");
    try {
      const entries = await engine.readers.cursor.cursorPresets(group);
      return c.json({ entries: entries.map(one => ({ value: one.value, name: one.displayName, efforts: [] })) });
    } catch (error) { return refuse(c, 422, `Could not refresh Grok Build presets. ${(error as Error).message}`); }
  });
  app.get("/api/model-defaults", (c) => {
    const asked = c.req.query("view");
    if (asked !== undefined && asked !== "every_prd" && asked !== "this_prd") return refuse(c, 400, "view is every_prd or this_prd.");
    const view = defaultsBody(asked);
    return view.ok ? c.json({ ...view.view, table: modelsTable(view.view), starts: rowStarts(engine.modelContext.lists) }) : c.json({ ...unread(view), ...(view.committed ? { committed: true, transactionId: view.transactionId } : {}) }, view.status);
  });
  /**
   * `POST /api/model-defaults` and `POST /api/control/v1/model-defaults`: one save, Use my defaults
   * here, or a remembered stage choice, answered with the saved view's body and `saved`.
   *
   * A save for this PRD only that names the first choice of Preflight, Audits or Final pull request
   * while the PRD's record holds a choice made on the plan for it also returns that work to the row
   * (AC-MODELS-03; Kiln Follow Your Run UI AC-PLAN-02): checked before anything is written, then the
   * settings file and the record with nothing awaited between them.
   */
  const saveModelDefaults = async (body: Record<string, unknown> | undefined, origin: InstructionOrigin): Promise<{ status: 200 | 400 | 409 | 422 | 500; body: Record<string, unknown> }> => {
    const refused = (status: 400 | 422 | 500, reason: string) => ({ status, body: { ok: false, reason } });
    const { revision, ...operation } = body ?? {};
    if (revision !== undefined && typeof revision !== "string") return refused(400, "revision must be a string.");
    const request = body === undefined ? undefined : settingsRequest(operation);
    if (request === undefined || typeof request === "string") return refused(400, request ?? "The body must be a JSON object.");
    const save = "save" in request ? request.save : undefined;
    if ("saveAsDefaults" in request && revision === undefined) return refused(400, "saveAsDefaults needs the revision its page was drawn from.");
    if ("remember" in request) {
      const problem = await engine.loadCursorChoices([request.remember.choice]);
      if (problem) return refused(422, problem);
    }
    if (save) {
      const problem = await engine.loadCursorChoices([save.changes.oneModel, ...Object.values(save.changes.rows ?? {}).flatMap(row => [row.first, row.fallback, row.fallback2, ...row.fallbacks ?? []])]);
      if (problem) return refused(422, problem);
    }
    const refusal = save?.target === "this_prd" || "useDefaults" in request || "saveAsDefaults" in request ? engine.changeRefusal : undefined;
    if (refusal) return { status: 409, body: { ok: false, code: refusal.code ?? "control_unavailable", reason: refusal.reason, ...(engine.commands.heldBack ? { held_by: engine.commands.heldBack.held_by } : {}) } };
    // Once the build is over the Models tab has neither button, so a press from a page drawn before then changes nothing (Kiln Follow Your Run UI AC-DEFAULTS-02).
    if ("saveAsDefaults" in request || "useDefaults" in request) {
      const modelsTab = engine.modelsTab.view();
      // The command sends no revision, and is refused too while accepted new phases are about to start on these models.
      const accepted = engine.newPhases === "accepted";
      if (accepted && !modelsTab.unreadable) return { status: 409, body: { ok: false, code: "nothing_to_save", reason: NEW_PHASES_ON_THESE, modelsTab } };
      if (("saveAsDefaults" in request || revision !== undefined) && modelsTab.standing === "closed" && !modelsTab.unreadable) return { status: 409, body: { ok: false, code: "nothing_to_save", reason: "The build is over, so these models can no longer be saved as your defaults or go back to them.", modelsTab } };
    }
    const fixed = engine.modelsTab.fixed();
    const returned = save?.target === "this_prd" ? engine.planEntriesGivenUp(save.changes) : [];
    if (returned.length) {
      const reason = engine.rowReturnRefusal(returned);
      if (reason) return { status: 409, body: { ok: false, code: "control_unavailable", reason } };
    }
    if (save) engine.holdLaunchingRows();
    if ("useDefaults" in request || "saveAsDefaults" in request) engine.holdLaunchingRows(true);
    const answer = "save" in request ? saveSettings(engine.settingsPaths, request.save.target, request.save.changes, engine.modelContext.lists, revision, true, request.save.target === "this_prd" ? fixed : {})
      : "saveAsDefaults" in request ? saveAsDefaults(engine.settingsPaths, engine.modelContext.lists, fixed, revision)
      : "useDefaults" in request ? useDefaults(engine.settingsPaths, revision)
      : editSkillChoice(engine.modelDefaultsFile, request, engine.modelContext.lists);
    // A page drawn before the last change gets the tab as it stands now, beside why its press did nothing (Kiln Follow Your Run UI, "HTTP").
    if (!answer.ok && answer.code) return { status: 409, body: { ok: false, code: answer.code, reason: answer.reason, modelsTab: engine.modelsTab.view() } };
    if (!answer.ok) return { status: answer.status, body: { ok: false, ...(answer.status === 409 ? unread(answer) : { reason: answer.reason }), ...(answer.committed ? { committed: true, transactionId: answer.transactionId } : {}) } };
    const row = returned.length ? await engine.returnToRows(returned, origin) : undefined;
    if (!row) engine.modelChoicesChanged();
    if (row && !row.ok) {
      engine.modelChoicesChanged();
      const [work, keep, its] = ENTRY_WORK[row.row];
      return refused(500, `The ${ROW_NAMES[row.row]} row was saved, but this PRD's ${work} ${row.unknown ? `may still keep ${its} earlier choice. Check the plan.` : `${keep} ${its} earlier choice.${row.reason ? ` ${row.reason}` : ""}`}`);
    }
    const target: SaveTarget | undefined = save?.target ?? ("useDefaults" in request || "saveAsDefaults" in request ? "this_prd" : undefined);
    const view = defaultsBody(target);
    if (!view.ok) return { status: 409, body: unread(view) };
    const followsAgain = "follows" in answer && answer.follows === "again";
    return { status: 200, body: { ...view.view, table: modelsTable(view.view), starts: rowStarts(engine.modelContext.lists), modelsTab: engine.modelsTab.view(), ...("notice" in answer && answer.notice ? { notice: answer.notice } : {}), ...(target ? { saved: { target, ...(followsAgain ? { followsAgain: true } : {}) } } : {}) } };
  };
  app.post("/api/model-defaults", async (c) => {
    const answer = await saveModelDefaults(await jsonBody(c), "browser");
    return c.json(answer.body, answer.status);
  });
  // Read again (Kiln Requirements Stages AC-PLAN-03): starts a plan read; 409 while one runs, or while billing approval is needed and not given.
  app.post("/api/requirements-plan/read", async (c) => {
    const result = engine.changeRefusal ?? await engine.readPlanAgain();
    return result.ok ? c.json({ ok: true }) : commandRefused(c, result);
  });
  // One phase's model, or this PRD's Audits, Preflight or Pull request choice (AC-PICK-03, AC-OTHER-01, Kiln Preflight and Pull Request Models AC-SPLIT-01): applied directly before Start, through the instruction journal in a run.
  app.post("/api/model", async (c) => {
    const body = await jsonBody(c);
    const change = body === undefined ? undefined : modelChange(body);
    if (change === undefined || typeof change === "string") return refuse(c, 400, change ?? "The body must be a JSON object.");
    const lookup = await engine.loadCursorChoices([change.choice]);
    if (lookup) return refuse(c, 422, lookup);
    if ("stage" in change) {
      // A requirements stage's row (Kiln Requirements Stages AC-MODEL-01, AC-MODEL-03): applied directly before Start, through the instruction journal in a run.
      const checked = engine.checkStageModelChange(change.stage, change.choice, change.remember);
      if (!checked.ok) return commandRefused(c, checked);
      if (engine.record.startedAt === undefined) {
        if (engine.commands.busy) return c.json({ ok: false, code: "busy", reason: "A durable instruction owns control." }, 409);
        const result = await engine.changeStageModel(change.stage, change.choice, change.remember);
        return result.ok ? c.json({ ok: true, settings: snapshot().settings }) : commandRefused(c, result);
      }
      const choice = change.choice;
      return legacyControl(c, "model", { stage: change.stage, ...(change.remember ? { remember: true } : {}), ...(choice === "default" ? { use_default: true } : { agent_id: choice.agentId, model: choice.agentId === "cursor" ? cursorKey(choice) : choice.model, ...(choice.effort ? { effort: choice.effort } : {}) }) });
    }
    const checked = engine.checkModelChange(change.target, change.choice);
    if (!checked.ok) return commandRefused(c, checked);
    if (engine.record.startedAt === undefined) {
      if (engine.commands.busy) return c.json({ ok: false, code: "busy", reason: "A durable instruction owns control." }, 409);
      const result = await engine.changeModel(change.target, change.choice);
      return result.ok ? c.json({ ok: true, settings: snapshot().settings }) : commandRefused(c, result);
    }
    if (typeof change.target !== "string") { const refused = engine.modelChangeRefusal(checked.key, `Phase ${change.target.phase}`); if (refused) return c.json({ ok: false, reason: refused }, 409); }
    const choice = change.choice;
    return legacyControl(c, "model", { ...(change.target === "audits" ? { audits: true } : change.target === "preflight" ? { preflight: true } : change.target === "pull_request" ? { pull_request: true } : { phase: change.target.phase }), ...(choice === "default" ? { use_default: true } : { agent_id: choice.agentId, model: choice.agentId === "cursor" ? cursorKey(choice) : choice.model, ...(choice.effort ? { effort: choice.effort } : {}) }) });
  });

  // The one Refresh (Kiln Accounts and Usage AC-ACCT-06): every installed agent read again in full, answered with the Accounts card's `accounts` as read now.
  app.post("/api/metadata/refresh", async (c) => { await engine.refreshAgents(); const view = snapshot(); return c.json({ settings: view.settings, agents: view.agents, accounts: view.accounts }); });
  app.post("/api/billing/approval", async c => {
    try {
      const reader = c.req.raw.body?.getReader();
      if (!reader) throw new BillingError("invalid_request", "A JSON billing request is required.", 400);
      const chunks: Uint8Array[] = []; let size = 0;
      try { for (;;) { const next = await reader.read(); if (next.done) break; size += next.value.length; if (size > 4096) throw new BillingError("invalid_request", "Billing request exceeds 4 KiB.", 400); chunks.push(next.value); } }
      finally { reader.releaseLock(); }
      let body: unknown;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new BillingError("invalid_request", "A JSON billing request is required.", 400); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new BillingError("invalid_request", "A JSON object is required.", 400);
      const refusal = engine.changeRefusal;
      if (refusal) return commandRefused(c, refusal);
      const billing = await engine.billingCommand("approval", body as Record<string, unknown>);
      return c.json({ ok: true, decisionId: billing.decisionId, billing, ...(c.req.header("X-Kiln-Command-Id") ? { controlToken: engine.controlView().token } : {}) });
    } catch (error) {
      const failure = error instanceof BillingError ? error : new BillingError("billing_state_write_failed", "Billing state could not be saved. No work was authorized.", 500);
      return c.json({ ok: false, code: failure.code, reason: failure.message, billing: engine.billing.view }, failure.status);
    }
  });

  // Feedback (Kiln Requirements Stages, "Feedback"): the feedback box, Send feedback at either review, and Message Claude to a requirements session.
  const feedbackControl = async (c: Context, id: string, inputs: Record<string, unknown>) => {
    try {
      const statusToken = inputs.start_build === true ? (c.req.header("X-Kiln-Status") ?? engine.controlView().token) : engine.controlView().token;
      const answer = engine.commands.submit({ command_id: id, execution_id: engine.record.executionId ?? "", status_token: statusToken, action: "feedback", inputs }, "caller", false, "browser");
      if (!answer.ok) return c.json({ ok: false, code: answer.errors[0]!.code, reason: answer.errors[0]!.message, ...heldIn(answer) }, answer.errors[0]!.code === "invalid_input" ? 400 : 409);
      await engine.commands.settled(id);
      const op = engine.commands.lookup(id).operation as Receipt;
      if (op.state !== "completed") return c.json({ ok: false, code: op.outcome ?? "not_applied", reason: op.reason }, 409);
      return c.json({ ok: true, outcome: op.outcome, receipt: op, controlToken: engine.controlView().token }, 202);
    } catch (error) {
      const conflict = error instanceof ControlFailure && error.code === "command_id_conflict";
      return c.json({ ok: false, code: conflict ? "instruction_conflict" : error instanceof ControlFailure ? error.code : "state_unavailable", reason: (error as Error).message }, conflict ? 409 : error instanceof ControlFailure && error.code === "invalid_input" ? 400 : 503);
    }
  };
  app.post("/api/feedback", async c => {
    const body = await jsonBody(c);
    if (!body || Object.keys(body).some(key => !["text", "stopAgain", "startBuild", "refinementConfirmed"].includes(key))
      || body.stopAgain !== undefined && typeof body.stopAgain !== "boolean"
      || body.startBuild !== undefined && typeof body.startBuild !== "boolean"
      || body.refinementConfirmed !== undefined && typeof body.refinementConfirmed !== "boolean") return refuse(c, 400, "Send { text, stopAgain?, startBuild?, refinementConfirmed? }.");
    if (body.stopAgain === true && body.startBuild === true) return refuse(c, 400, "Choose either stopAgain or startBuild, not both.");
    if (body.refinementConfirmed === true && body.startBuild !== true) return refuse(c, 400, "refinementConfirmed goes with startBuild.");
    if (typeof body.text === "string" && Buffer.byteLength(body.text, "utf8") > FEEDBACK_LIMIT_BYTES) return refuse(c, 413, feedbackProblem(body.text)!);
    const problem = feedbackProblem(body.text);
    if (problem) return refuse(c, 400, problem);
    const id = c.req.header("X-Kiln-Command-Id") ?? randomUUID();
    if (!engine.commands.has(id)) {
      if (!engine.record.requirements || engine.record.startedAt === undefined) return refuse(c, 409, "Feedback is taken once the run has started.");
      if (!engine.requirementsOpen) return refuse(c, 409, "The build has started. Feedback goes to the requirements before the build.");
      if (body.stopAgain === true && engine.feedbackChoice !== "early") return refuse(c, 409, "Stop here again is offered only at the early review.");
      if (body.startBuild === true && engine.feedbackChoice !== "final") return refuse(c, 409, "Start the build after feedback is offered only at the final review.");
    }
    return feedbackControl(c, id, { text: body.text, ...(body.stopAgain === true ? { stop_again: true } : {}), ...(body.startBuild === true ? { start_build: true } : {}), ...(body.refinementConfirmed === true ? { refinement_confirmed: true } : {}) });
  });
  app.post("/api/feedback/after", async c => {
    const body = await jsonBody(c);
    if (!body || Object.keys(body).some(key => !["after", "refinementConfirmed"].includes(key))
      || body.after !== "review" && body.after !== "build"
      || body.refinementConfirmed !== undefined && typeof body.refinementConfirmed !== "boolean") return refuse(c, 400, "Send { after: \"review\" | \"build\", refinementConfirmed? }.");
    if (body.refinementConfirmed === true && body.after !== "build") return refuse(c, 400, "refinementConfirmed goes with after: \"build\".");
    const result = engine.setAfterFinalFeedback(body.after, body.refinementConfirmed === true);
    return result.ok ? c.json({ ok: true, after: body.after }) : commandRefused(c, result);
  });
  app.post("/api/review/continue", c => engine.reviewStop === "early" ? legacyControl(c, "continue") : refuse(c, 409, "Continue is available only at the early review."));
  app.post("/api/build/start", async c => {
    const body = await jsonBody(c);
    if (!body || Object.keys(body).some(key => key !== "refinementConfirmed") || body.refinementConfirmed !== undefined && typeof body.refinementConfirmed !== "boolean") return refuse(c, 400, "Use the refinement confirmation shown on the final review.");
    if (!engine.commands.has(c.req.header("X-Kiln-Command-Id") ?? "")) {
      if (engine.reviewStop !== "final") return refuse(c, 409, "Start the build is available only at the final review.");
      const plan = engine.requirementsBuildPlan;
      if (!plan?.ok) return refuse(c, 409, plan && !plan.ok ? plan.problem : "No phase documents. Kiln builds from phase documents.");
      if (engine.needsRefinementConfirmation && !body.refinementConfirmed) return refuse(c, 400, "Confirm the documents have been through requirements refinement first.");
    }
    if (!c.req.header("X-Kiln-Status") || !c.req.header("X-Kiln-Command-Id")) return refuse(c, 400, "Use the final review's status token and command ID.");
    return legacyControl(c, "start-build", body.refinementConfirmed ? { refinement_confirmed: true } : {});
  });
  // Check again on the start card (Kiln Follow Your Run UI AC-START-07).
  app.post("/api/start/check", async c => {
    const result = await engine.checkStartAgain();
    return result.ok ? c.json({ ok: true }) : commandRefused(c, result);
  });
  app.post("/api/start", async (c) => {
    const body = (await jsonBody(c)) ?? {};
    if (engine.record.pause.activeSince || engine.restartReview || engine.reviewCheckFailed) return legacyControl(c, "continue");
    // A press waits for a command that is already being applied (run restart AC-FROM-06).
    if (engine.commands.heldBack || !await engine.idleWithin(() => engine.commands.busy)) return c.json({ ok: false, code: "busy", reason: "Another command to Kiln hasn’t finished, from the terminal or another tab. Try again in a moment." }, 409);
    if (engine.record.pause.activeSince || engine.restartReview || engine.reviewCheckFailed) return legacyControl(c, "continue");
    if (body.previewId !== undefined && typeof body.previewId !== "string") return refuse(c, 400, "previewId must be text.");
    const result = await engine.start({ ...(body.refinementConfirmed === true ? { refinementConfirmed: true } : {}), ...(typeof body.previewId === "string" ? { previewId: body.previewId } : {}) });
    return result.ok ? c.json({ ok: true }) : commandRefused(c, result);
  });

  // Where a repository is, before Start (find repositories anywhere AC-ASK-03, "HTTP"): a setup
  // request, as /api/settings is. `repository` is the question's address path, in any spelling.
  app.post("/api/repository-location", async (c) => {
    const body = await jsonBody(c);
    if (typeof body?.repository !== "string" || body.repository.trim() === "" || typeof body.folder !== "string") return refuse(c, 400, "The body must be { \"repository\": \"<address path>\", \"folder\": \"<folder>\" }.");
    // At a stop after Start, and at the final review, it is the `locate-repository` action, with the page's status token and command id (AC-ASK-07); the review's names no phase.
    if (engine.record.startedAt !== undefined) { const { repository, folder } = body as { repository: string; folder: string }; return onPhase(c, "locate-repository", () => locateAtStop(c, repository.trim(), folder)); }
    if (engine.commands.busy) return c.json({ ok: false, code: "busy", reason: "A durable instruction owns control." }, 409);
    const result = await engine.locateRepository(body.repository.trim(), body.folder);
    if (!result.ok) return c.json({ ok: false, reason: result.reason }, result.status);
    return c.json({ repository: result.repository, folder: result.folder });
  });

  async function locateAtStop(c: Context, repository: string, folder: string) {
    const status = c.req.header("X-Kiln-Status") ?? engine.controlView().token;
    const id = c.req.header("X-Kiln-Command-Id") ?? randomUUID();
    try {
      if (!engine.commands.has(id)) await controlFree();
      const answer = engine.commands.submit({ command_id: id, execution_id: status.split(":")[0], status_token: status, action: "locate-repository", inputs: { repository, folder }, ...namedPhase(c) }, "caller", true, "browser");
      if (!answer.ok) { const refusal = answer.errors[0]!; return c.json({ ok: false, code: refusal.code, reason: refusal.message, ...heldIn(answer) }, exitFor(answer) === 4 ? 503 : 409); }
      await engine.commands.settled(id);
      const op = engine.commands.lookup(id).operation as Receipt;
      const extra = { command_id: id, controlToken: engine.controlView().token };
      // An answer git couldn't check is settled, so giving the same one again is a new instruction and checks it again (Kiln Start the Build Repositories AC-HOLD-02).
      if (op.state !== "completed") return c.json({ ok: false, code: op.outcome ?? "control_unavailable", reason: op.reason, ...extra, ...(op.state === "failed" && op.outcome === "check_unavailable" ? { retryWithNewCommand: true } : {}) }, op.outcome === "check_unavailable" || op.state === "indeterminate" ? 503 : 409);
      if (op.outcome === "folder_not_accepted") return c.json({ ok: false, code: "folder_not_accepted", reason: op.reason, ...extra }, 422);
      return c.json({ repository, folder: op.located?.folder ?? folder, outcome: op.outcome, ...extra });
    } catch (error) {
      if (error instanceof ControlFailure && ["invalid_input", "command_id_conflict"].includes(error.code)) return c.json({ ok: false, code: error.code, reason: error.message }, 400);
      return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500);
    }
  }

  app.post("/api/repository-location/change", async (c) => {
    const body = await jsonBody(c);
    if (typeof body?.repository !== "string" || body.repository.trim() === "") return refuse(c, 400, "The body must be { \"repository\": \"<address path>\" }.");
    if (!await controlFree()) return c.json({ ok: false, code: "busy", reason: "A durable instruction owns control." }, 409);
    const result = await engine.changeRepositoryLocation(body.repository.trim());
    return result.ok ? c.json({ ok: true }) : commandRefused(c, result);
  });

  // A session's `kiln add-repository` (multi-repo AC-ADD-01). Kiln carries a setup through to
  // its end even when the requester disconnects, so the request is never tied to the response.
  app.post("/api/repositories", async (c) => {
    const body = await jsonBody(c);
    const name = body?.name;
    if (typeof name !== "string" || name.trim() === "") return refuse(c, 400, "The body must name a repository: { \"name\": \"<owner>/<repository>\" }.");
    if (body!.phase !== undefined && typeof body!.phase !== "string") return refuse(c, 400, "The phase must be a phase's id.");
    const result = await engine.addRepository(name.trim(), body!.phase as string | undefined);
    if (!result.ok) return c.json({ ok: false, reason: result.reason, ...(result.code ? { code: result.code } : {}), ...(result.asked ? { asked: true } : {}) }, result.status);
    return c.json({ name: result.name, label: engine.labelOf(result.name), worktreePath: result.worktreePath, branch: result.branch, baseBranch: result.baseBranch, added: result.added });
  });

  app.post("/api/pause", (c) => legacyControl(c, "request-pause"));
  app.delete("/api/pause", (c) => legacyControl(c, "cancel-pause"));
  // The check's end changes which controls are available, so the answer carries the status token as it is now:
  // the page shows this answer before the next snapshot, and a press in between must not be refused as stale.
  const checkAnswer = (c: Context, check: CompletedPlanCheck) => {
    const controlToken = engine.controlView().token;
    const shown = labelledPlanCheck(engine, check);
    if (check.failure) return c.json({ ok: false, ...check.failure, reason: check.errors.join(" "), checks: [], check: shown, controlToken }, 413);
    return c.json({ check: shown, controlToken }, check.status === "failed" ? 503 : 200);
  };
  app.post("/api/continuation/check", async c => {
    let body: unknown;
    try { body = await c.req.json(); } catch { return refuse(c, 400, "Expected {} or { \"press\": true }."); }
    // The page's load sends {}; Check now and Check for new phases send { "press": true }, a person's press (Kiln After Delivery AC-WAIT-01).
    const keys = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : undefined;
    if (!keys || keys.some(key => key !== "press") || "press" in (body as object) && (body as { press: unknown }).press !== true) return refuse(c, 400, "Expected {} or { \"press\": true }.");
    try {
      return checkAnswer(c, await engine.checkCompletedPlan({ press: keys.includes("press") }));
    }
    catch (error) { return auditError(c, error); }
  });

  // Start from on a finished run's page: saves the choice and answers the check made for it (Kiln Pick Up Work Built by Hand AC-PICKUP-06).
  app.post("/api/continuation/start-from", async c => {
    const choice = startFromChoice(await jsonBody(c));
    if (!choice) return refuse(c, 400, "Expected { \"branch\": \"<name>\" } or { \"newFromBase\": true }.");
    try {
      const answer = await engine.chooseContinuationStart(choice);
      if (!answer.ok) return c.json({ ok: false, code: answer.code, reason: answer.reason, ...(answer.startFrom ? { startFrom: answer.startFrom } : {}) }, answer.status);
      return checkAnswer(c, answer.check);
    } catch (error) { return auditError(c, error); }
  });

  app.post("/api/check-again", async (c) => {
    const body = await recoveryBody(c);
    if (body === undefined) return c.json({ ok: false, code: "invalid_request", reason: "The body must be a JSON object." }, 400);
    if (c.req.header("X-Kiln-Phase") === undefined && !Object.keys(body).length) {
      const id = c.req.header("X-Kiln-Command-Id");
      const prior = id === undefined ? undefined : engine.commands.all().find(receipt => receipt.command_id === id);
      if (prior ? prior.instruction.action === "check-again" : engine.reviewCheckFailed || engine.wholeRunStops.length) return legacyControl(c, "check-again");
    }
    const named = "target" in body || "intent" in body;
    return onPhase(c, named ? "verify-and-advance" : "check-again", () => legacyControl(c, engine.phaseRecoveryTarget() || named ? "verify-and-advance" : "check-again", body.withoutSendingReply === true ? { without_sending_reply: true } : {}, body), targetIn(body));
  });
  // Resume at Needs you, with an optional note, or Resume now while waiting, with none (usage-limit
  // recovery AC-RESUME-01 to 03, AC-LIMIT-02); answered once its check has run.
  app.post("/api/resume", async (c) => {
    const body = await recoveryBody(c);
    if (body === undefined) return c.json({ ok: false, code: "invalid_request", reason: "The body must be a JSON object." }, 400);
    const { bringUpToDate, ...rest } = body;
    if (bringUpToDate !== undefined && typeof bringUpToDate !== "boolean") return c.json({ ok: false, code: "invalid_request", reason: "bringUpToDate must be true or false." }, 400);
    const action = typeof rest.note === "string" && rest.note.trim() ? "reply" as const : "resume" as const;
    return onPhase(c, action, () => legacyControl(c, action, { ...(rest.note ? { message: rest.note } : {}), ...branchInputs(bringUpToDate) }, rest), targetIn(rest));
  });

  // Send reply & continue and Start Phase N again (run restart "Interfaces"): journal actions admitted
  // only against the page's own full status token, as Mark complete is, and answered once settled.
  const startingControl = async (c: Context, action: "carry-on" | "start-again" | "run-audit-again", inputs: Record<string, unknown>) => {
    const status = c.req.header("X-Kiln-Status"); const id = c.req.header("X-Kiln-Command-Id");
    if (!status || !id) return c.json({ ok: false, code: "invalid_request", reason: "This action needs the page's status token and command id." }, 400);
    try {
      const answer = engine.commands.submit({ command_id: id, execution_id: status.split(":")[0], status_token: status, action, inputs, ...namedPhase(c) }, "caller", true, "browser");
      if (!answer.ok) { const refusal = answer.errors[0]!; return c.json({ ok: false, code: refusal.code, reason: refusal.message, ...heldIn(answer) }, exitFor(answer) === 4 ? 503 : 409); }
      await engine.commands.settled(id);
      const op = engine.commands.lookup(id).operation as Receipt;
      const extra = { command_id: id, operation: op, controlToken: engine.controlView().token };
      if (op.state === "indeterminate") return c.json({ ok: false, code: "operation_indeterminate", reason: op.reason, ...extra }, 503);
      if (op.state === "failed" || op.state === "refused") return c.json({ ok: false, code: op.outcome ?? "control_unavailable", reason: op.reason, ...extra }, op.outcome === "state_write_failed" ? 500 : op.outcome === "check_unavailable" ? 503 : 409);
      return c.json({ ok: true, outcome: op.outcome === "phase_already_complete" ? "already_complete" : op.outcome, ...extra });
    } catch (error) {
      if (error instanceof ControlFailure && ["invalid_input", "command_id_conflict"].includes(error.code)) return c.json({ ok: false, code: error.code, reason: error.message }, 400);
      return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500);
    }
  };
  app.post("/api/carry-on", async (c) => {
    const body = await recoveryBody(c);
    if (body === undefined || Object.keys(body).some(k => !["note", "target", "reviewedReceiptIds", "bringUpToDate"].includes(k)) || body.note !== undefined && typeof body.note !== "string" || body.bringUpToDate !== undefined && typeof body.bringUpToDate !== "boolean") return c.json({ ok: false, code: "invalid_request", reason: "Invalid carry-on request." }, 400);
    return onPhase(c, "carry-on", () => carryOn(c, body), targetIn(body));
  });
  const carryOn = async (c: Context, body: Record<string, unknown>) => {
    let live: unknown;
    if (body.target !== undefined) {
      if (validLiveTarget(body.target)) live = body.target;
      else if (validRecoveryTarget(body.target)) {
        if (!engine.commands.has(c.req.header("X-Kiln-Command-Id") ?? "") && !sameRecoveryTarget(engine.phaseRecoveryTarget(), body.target)) return c.json({ ok: false, code: "stale_target", reason: "Refresh the stopped phase before carrying on." }, 409);
        live = body.target.live;
      } else return c.json({ ok: false, code: "invalid_request", reason: "Invalid carry-on target." }, 400);
    }
    const note = typeof body.note === "string" ? body.note.trim() : "";
    return startingControl(c, "carry-on", { ...(note ? { message: note } : {}), ...(live ? { live_target: live } : {}), ...(body.reviewedReceiptIds !== undefined ? { reviewed_receipt_ids: body.reviewedReceiptIds } : {}), ...branchInputs(body.bringUpToDate as boolean | undefined) });
  };
  app.post("/api/start-again", async (c) => {
    const body = await recoveryBody(c);
    if (body === undefined || Object.keys(body).some(k => k !== "bringUpToDate") || body.bringUpToDate !== undefined && typeof body.bringUpToDate !== "boolean") return c.json({ ok: false, code: "invalid_request", reason: "Start again takes only bringUpToDate." }, 400);
    return onPhase(c, "start-again", () => startingControl(c, "start-again", branchInputs(body.bringUpToDate as boolean | undefined)));
  });
  // Run the delivery audit again and Run the test audit again (Kiln Run It Again AC-AGAIN-01), and whether
  // the choice Change holds could launch, which reads only and never enters the journal (AC-PAGE-04).
  app.post("/api/run-audit-again", async (c) => {
    const body = await recoveryBody(c);
    const choice = body?.choice === undefined ? undefined : launchChoiceOf(body.choice);
    if (body === undefined || Object.keys(body).some(k => k !== "note" && k !== "choice") || body.note !== undefined && typeof body.note !== "string") return c.json({ ok: false, code: "invalid_request", reason: "Run the audit again takes note and choice." }, 400);
    if (typeof choice === "string") return c.json({ ok: false, code: "invalid_request", reason: choice }, 400);
    const note = typeof body.note === "string" ? body.note.trim() : "";
    return onPhase(c, "run-audit-again", () => startingControl(c, "run-audit-again", { ...(note ? { message: note } : {}), ...(choice ? choiceInputs(choice) : {}) }));
  });
  app.post("/api/run-audit-again/preview", async (c) => {
    const body = await recoveryBody(c);
    const choice = body === undefined || Object.keys(body).join() !== "choice" ? "The preview takes choice." : launchChoiceOf(body.choice);
    if (typeof choice === "string") return c.json({ ok: false, code: "invalid_request", reason: choice }, 400);
    return onPhase(c, "run-audit-again", async () => { const answer = await engine.previewAuditAgain(choice); return c.json(answer, answer.ok ? 200 : answer.status); });
  });
  // Check again on the carry-on card: Codex reads the thread once; a held page reruns takeover reconciliation (run restart "Interfaces").
  app.post("/api/reopen-check", (c) => onPhase(c, "carry-on", async () => {
    await engine.reopenCheckAgain();
    return c.json({ ok: true });
  }));

  // Reset Kiln for this PRD (run restart "Interfaces"): the confirmation's facts, read when it opens.
  app.get("/api/reset/preview", async (c) => c.json(await engine.resetPreview()));
  // The reset itself, a journal action admitted against the page's full status token, answered once
  // the new engine is published, or 500 `restart_required` when a step failed after the engine stopped.
  app.post("/api/reset", async (c) => {
    const status = c.req.header("X-Kiln-Status"); const id = c.req.header("X-Kiln-Command-Id");
    if (!status || !id) return c.json({ ok: false, code: "invalid_request", reason: "Reset needs the page's status token and command id." }, 400);
    const admitting = engine;
    try {
      const answer = admitting.commands.submit({ command_id: id, execution_id: status.split(":")[0], status_token: status, action: "reset", inputs: {} }, "caller", true, "browser");
      if (!answer.ok) { const refusal = answer.errors[0]!; return c.json({ ok: false, code: refusal.code, reason: refusal.message, ...heldIn(answer) }, exitFor(answer) === 4 ? 503 : 409); }
      await admitting.commands.settled(id);
      const outcome = await admitting.resetOutcome;
      if (outcome && !outcome.ok) return c.json({ ok: false, code: "restart_required", reason: outcome.reason }, 500);
      // A retry once the new engine is published returns the kept receipt from the new journal.
      const op = admitting.commands.lookup(id).operation as Receipt;
      if (op.state !== "completed") return c.json({ ok: false, code: op.outcome ?? "operation_indeterminate", reason: op.reason }, op.state === "indeterminate" ? 500 : 409);
      return c.json({ ok: true, outcome: "reset", controlToken: outcome?.ok && outcome.controlToken ? outcome.controlToken : engine.controlView().token });
    } catch (error) {
      if (error instanceof ControlFailure && ["invalid_input", "command_id_conflict"].includes(error.code)) return c.json({ ok: false, code: error.code, reason: error.message }, 400);
      return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500);
    }
  });

  // Merge with {agent} (Kiln After Delivery AC-MERGE-02): the `merge` journal action, admitted only
  // against the page's own status token, so a press made on a stale reading is refused.
  app.post("/api/merge", async (c) => {
    const status = c.req.header("X-Kiln-Status"); const id = c.req.header("X-Kiln-Command-Id");
    if (!status || !id) return c.json({ ok: false, code: "invalid_request", reason: "Merge needs the page's status token and command id." }, 400);
    try {
      const answer = engine.commands.submit({ command_id: id, execution_id: status.split(":")[0], status_token: status, action: "merge", inputs: { via: "browser" } }, "caller", true, "browser");
      if (!answer.ok) { const refusal = answer.errors[0]!; return c.json({ ok: false, code: refusal.code, reason: refusal.message, ...heldIn(answer) }, exitFor(answer) === 4 ? 503 : 409); }
      await engine.commands.settled(id);
      const op = engine.commands.lookup(id).operation as Receipt;
      if (op.state !== "completed") return c.json({ ok: false, code: op.outcome ?? "operation_indeterminate", reason: op.reason }, op.state === "indeterminate" ? 500 : 409);
      return c.json({ ok: true, outcome: op.outcome, controlToken: engine.controlView().token });
    } catch (error) {
      if (error instanceof ControlFailure && ["invalid_input", "command_id_conflict"].includes(error.code)) return c.json({ ok: false, code: error.code, reason: error.message }, 400);
      return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500);
    }
  });

  // Exit Kiln (Kiln After Delivery AC-EXIT-02): the `exit` journal action, admitted only against the
  // page's own status token. It answers once the receipt settles; the run ends shortly after.
  // Its body names the mode (Kiln Home Status and Navigation AC-EXIT-08); none is the one Exit Kiln. `/api/exit/cancel` is Keep Kiln open.
  for (const [route, action] of [["/api/exit", "exit"], ["/api/exit/cancel", "cancel-exit"]] as const) app.post(route, async (c) => {
    const status = c.req.header("X-Kiln-Status"); const id = c.req.header("X-Kiln-Command-Id");
    if (!status || !id) return c.json({ ok: false, code: "invalid_request", reason: "Exit needs the page's status token and command id." }, 400);
    const body = (await jsonBody(c)) ?? {};
    const mode = body.mode;
    if (action === "exit" && mode !== undefined && !["after_current_step", "now", "nothing_working"].includes(mode as string)) return c.json({ ok: false, code: "invalid_request", reason: "mode is after_current_step, now or nothing_working." }, 400);
    try {
      const answer = engine.commands.submit({ command_id: id, execution_id: status.split(":")[0], status_token: status, action, inputs: action === "exit" ? { via: "browser", ...(mode !== undefined ? { mode } : {}) } : {} }, "caller", true, "browser");
      if (!answer.ok) { const refusal = answer.errors[0]!; return c.json({ ok: false, code: refusal.code, reason: refusal.message, ...heldIn(answer) }, exitFor(answer) === 4 ? 503 : 409); }
      await engine.commands.settled(id);
      const op = engine.commands.lookup(id).operation as Receipt;
      if (op.state !== "completed") return c.json({ ok: false, code: op.outcome ?? "operation_indeterminate", reason: op.reason }, op.state === "indeterminate" ? 500 : 409);
      // The token of the state this exit or Keep Kiln open left, as every control answers, so the page's next choice isn't refused as stale before its next snapshot arrives.
      return c.json({ ok: true, outcome: op.outcome, controlToken: engine.controlView().token });
    } catch (error) {
      if (error instanceof ControlFailure && ["invalid_input", "command_id_conflict"].includes(error.code)) return c.json({ ok: false, code: error.code, reason: error.message }, 400);
      return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500);
    }
  });

  // Stop waiting and check the run (Kiln Run It Again AC-HOLD-03): the `stop-waiting` journal action, admitted only against the page's own
  // status token. The instruction it releases stays released when the run then can't be read, so that answer names it too.
  app.post("/api/stop-waiting", async (c) => {
    const status = c.req.header("X-Kiln-Status"); const id = c.req.header("X-Kiln-Command-Id");
    if (!status || !id) return c.json({ ok: false, code: "invalid_request", reason: "Stop waiting needs the page's status token and command id." }, 400);
    try {
      const answer = engine.commands.submit({ command_id: id, execution_id: status.split(":")[0], status_token: status, action: "stop-waiting", inputs: {} }, "caller", true, "browser");
      // A replay of one whose check could not finish is that saved receipt: it answers as the first submission did, below.
      if (!answer.ok && answer.errors[0]!.code !== "check_unavailable") { const refusal = answer.errors[0]!; return c.json({ ok: false, code: refusal.code, reason: refusal.message }, exitFor(answer) === 4 ? 503 : 409); }
      await engine.commands.settled(id);
      const op = engine.commands.lookup(id).operation as Receipt;
      const extra = { ...(op.released ? { released: op.released } : {}), command_id: id, operation: op, controlToken: engine.controlView().token };
      if (op.state === "completed") return c.json({ ok: true, outcome: op.outcome, ...extra });
      if (op.state === "indeterminate") return c.json({ ok: false, code: "operation_indeterminate", reason: op.reason, ...extra }, 503);
      return c.json({ ok: false, code: op.outcome ?? "control_unavailable", reason: op.reason, ...extra }, op.outcome === "state_write_failed" ? 500 : op.outcome === "check_unavailable" ? 503 : 409);
    } catch (error) {
      if (error instanceof ControlFailure && ["invalid_input", "command_id_conflict"].includes(error.code)) return c.json({ ok: false, code: error.code, reason: error.message }, 400);
      return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500);
    }
  });

  // Mark complete (waivers "Local HTTP", AC-WAIVE-03 to 06): the one `waive-and-advance` journal
  // action, admitted only against the page's own status token and check run, never a substituted one.
  app.post("/api/mark-complete", async (c) => {
    const body = await recoveryBody(c);
    if (body === undefined) return c.json({ ok: false, code: "invalid_request", reason: "The body must be a JSON object." }, 400);
    const status = c.req.header("X-Kiln-Status"); const id = c.req.header("X-Kiln-Command-Id");
    if (!status || !id) return c.json({ ok: false, code: "invalid_request", reason: "Mark complete needs the page's status token and command id." }, 400);
    if (Object.keys(body).some(k => !["checkRunId", "target", "reviewedReceiptIds", "withoutSendingReply"].includes(k)) || typeof body.checkRunId !== "string" || body.withoutSendingReply !== undefined && typeof body.withoutSendingReply !== "boolean") return c.json({ ok: false, code: "invalid_request", reason: "Invalid Mark complete request." }, 400);
    return onPhase(c, "waive-and-advance", () => markComplete(c, body, status, id), targetIn(body));
  });
  const markComplete = async (c: Context, body: Record<string, unknown>, status: string, id: string) => {
    // A live target, or a hand-back target carrying one, becomes `live_target`; any other hand-back target must be the current one.
    let live: unknown;
    if (body.target !== undefined) {
      if (validLiveTarget(body.target)) live = body.target;
      else if (validRecoveryTarget(body.target)) {
        if (!engine.commands.has(id) && !sameRecoveryTarget(engine.phaseRecoveryTarget(), body.target)) return c.json({ ok: false, code: "stale_check_run", reason: "Refresh the stopped activity before marking it complete." }, 409);
        live = body.target.live;
      } else return c.json({ ok: false, code: "invalid_request", reason: "Invalid Mark complete target." }, 400);
    }
    const inputs: Record<string, unknown> = { check_run_id: body.checkRunId, via: "browser", ...(live ? { live_target: live } : {}), ...(body.reviewedReceiptIds !== undefined ? { reviewed_receipt_ids: body.reviewedReceiptIds } : {}), ...(body.withoutSendingReply === true ? { without_sending_reply: true } : {}) };
    try {
      const answer = engine.commands.submit({ command_id: id, execution_id: status.split(":")[0], status_token: status, action: "waive-and-advance", inputs, ...namedPhase(c) }, "caller", true, "browser");
      // A replay of a rerun that could not finish is that saved receipt: it answers as the first submission did, below.
      if (!answer.ok && answer.errors[0]!.code !== "check_unavailable") {
        const refusal = answer.errors[0]!;
        // The token covers the check run, so a page that missed a newer run is refused as a stale check run.
        return c.json({ ok: false, code: refusal.code === "stale_status_token" ? "stale_check_run" : refusal.code, reason: refusal.message, ...heldIn(answer) }, exitFor(answer) === 4 ? 503 : 409);
      }
      await engine.commands.settled(id);
      const op = engine.commands.lookup(id).operation as Receipt;
      const extra = { command_id: id, operation: op, controlToken: engine.controlView().token };
      if (op.outcome === "check_unavailable") return c.json({ ok: false, outcome: "check_unavailable", code: "check_unavailable", reason: op.reason, ...extra }, 503);
      if (op.state === "indeterminate") return c.json({ ok: false, code: "operation_indeterminate", reason: op.reason, ...extra }, 503);
      if (op.state === "failed" || op.state === "refused") return c.json({ ok: false, code: op.outcome ?? "control_unavailable", reason: op.reason, ...extra }, op.outcome === "state_write_failed" ? 500 : 409);
      return c.json({ ok: true, outcome: op.outcome, ...(op.waiver_id ? { waiverId: op.waiver_id } : {}), ...(op.changes ? { changes: op.changes } : {}), ...(op.reason ? { reason: op.reason } : {}), ...extra });
    } catch (error) {
      if (error instanceof ControlFailure && ["invalid_input", "command_id_conflict"].includes(error.code)) return c.json({ ok: false, code: error.code, reason: error.message }, 400);
      return c.json({ ok: false, code: "state_write_failed", reason: "Durable control state is unavailable; inspect status before retrying." }, 500);
    }
  };

  app.all("/api/*", (c) => refuse(c, 404, "No such API."));

  // The view's assets: the built scripts, styles and bundled fonts.
  app.get("/assets/*", (c) => {
    const file = resolve(viewRoot, `.${c.req.path}`);
    if (!file.startsWith(viewRoot + sep) || !existsSync(file) || !statSync(file).isFile()) return c.text("Not found", 404);
    return c.body(readFileSync(file), 200, { "Content-Type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream" });
  });

  // The view has one address: `/<folder>`, with its client-side routes beneath it. The folder's
  // name is compared as text, never read as a route pattern.
  const root = `/${folderName}`;
  app.get("*", (c) => {
    // The review pages a stop links, each from the worktree: the stakeholder review, and at the final review the technical design overview (AC-FINAL-02).
    const page = c.req.path === `${root}/stakeholder-review` ? reviewFile : c.req.path === `${root}/technical-design-overview` ? overviewFile : undefined;
    if (page) {
      const dir = engine.record.prdDirectory;
      const review = engine.record.requirements?.review;
      if (!dir || !review || page === overviewFile && review.kind !== "final") return c.notFound();
      const file = join(engine.worktreePath, page(dir));
      if (!existsSync(file) || realpathSync(file) !== join(realpathSync(engine.worktreePath), page(dir)) || !statSync(file).isFile()) return c.notFound();
      return c.html(readFileSync(file, "utf8"));
    }
    if (c.req.path === `${root}/`) return c.redirect(root, 308);
    if (c.req.path !== root && !c.req.path.startsWith(`${root}/`)) return c.text("Not found", 404);
    const index = join(viewRoot, "index.html");
    if (!existsSync(index)) return c.text("Kiln's browser view isn't built.", 500);
    // Replaced with functions, so a `$` in a feature name is never read as a replacement pattern.
    const html = readFileSync(index, "utf8")
      .replace("__KILN_TITLE__", () => escapeHtml(`${name()} · Kiln`))
      .replace("__KILN_TOKEN__", () => options.token)
      .replace("__KILN_BASE__", () => escapeHtml(root));
    return c.html(html);
  });
  app.all("*", (c) => c.text("Not found", 404));

  const server = await new Promise<Server>((resolveServer, reject) => {
    const started = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => resolveServer(started as Server));
    (started as Server).once("error", reject);
  });

  const bound = server.address();
  if (!bound || typeof bound === "string") throw new Error("Kiln's loopback TCP address is unavailable.");
  allowedHosts.clear();
  allowedHosts.add(`127.0.0.1:${bound.port}`);
  allowedHosts.add(`localhost:${bound.port}`);
  return {
    address: `http://127.0.0.1:${bound.port}/${folderName}`,
    replaceEngine: (next: Engine) => {
      offInspection();
      offExitWatch();
      engine = next;
      documents = undefined;
      offInspection = engine.onChange(onInspectionChange);
      offExitWatch = watchExit(engine);
      probe(engine);
      followHomeExit();
      bindLegacySessions(engine);
      preserveInspection();
      for (const subscription of subscriptions.values()) {
        subscription.off();
        subscription.off = subscription.bind();
        subscription.send();
      }
    },
    close: async () => {
      closing = true;
      offInspection();
      offExitWatch();
      if (exitCheck) clearImmediate(exitCheck);
      if (pendingInspection) { clearTimeout(pendingInspection); pendingInspection = undefined; preserveInspection(); }
      offHome?.();
      for (const stream of streams) stream.abort();
      await new Promise<void>((resolveClose) => {
        server.close(() => resolveClose());
        server.closeAllConnections();
      });
    },
  };
}

/** The routes that act while a folder is missing: the page's own checks, choices and start, its models table, refreshing agent information, Reset, and releasing a held instruction. */
const FOLDER_MISSING_ROUTES = new Set(["/api/folder-setup/check", "/api/folder-setup/panel", "/api/folder-setup/start", "/api/metadata/refresh", "/api/model-defaults", "/api/reset", "/api/stop-waiting"]);

/** A step that goes on behind a held instruction, when the run has words for it: an exit page leaves out one it can't name. */
const named = (step: RunLine["going_on"]) => step?.text === UNNAMED_STEP ? undefined : step;

function tokenMatches(given: string | undefined, token: string): boolean {
  if (given === undefined) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function refuse(c: Context, status: 400 | 403 | 404 | 409 | 413 | 422, reason: string) {
  const response = c.json(c.req.path.startsWith("/api/control/") ? controlResult({}, [errorFact(status === 403 ? "ownership_mismatch" : "invalid_input", reason)]) : { ok: false, reason }, status);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
  return response;
}

function commandRefused(c: Context, result: Extract<CommandResult, { ok: false }>) {
  return c.json(
    { ok: false, reason: result.reason, ...(result.code ? { code: result.code } : {}), ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}), ...(result.baseErrors ? { baseErrors: result.baseErrors } : {}), ...(result.paused ? { paused: result.paused } : {}) },
    result.status,
  );
}

async function recoveryBody(c: Context): Promise<Record<string, unknown> | undefined> {
  const raw = await c.req.text();
  if (raw === "") return {};
  try {
    const body: unknown = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : undefined;
  } catch { return undefined; }
}

/** Validates the exit notice a home's stop request carries (technical design, "Interfaces"). */
function exitNoticeOf(value: unknown): ExitNotice | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const notice = value as Record<string, unknown>;
  if (typeof notice.at !== "string" || typeof notice.command !== "string" || !["browser", "command_line"].includes(notice.via as string) || notice.what !== "home" || typeof notice.name !== "string") return undefined;
  const list = (field: string) => Array.isArray(notice[field]) && (notice[field] as unknown[]).every(entry => !!entry && typeof entry === "object" && typeof (entry as { title?: unknown }).title === "string");
  if (notice.interrupted !== undefined && !list("interrupted") || notice.keepsRunning !== undefined && !list("keepsRunning")) return undefined;
  return notice as unknown as ExitNotice;
}

async function jsonBody(c: Context): Promise<Record<string, unknown> | undefined> {
  try {
    const body: unknown = await c.req.json();
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** `POST /api/settings`'s body, checked field by field; a string is why it was refused. */
/**
 * A stopped phase's page sends its catch-up box (run restart "Catching a Branch Up"): ticked is
 * `bring_up_to_date`, so a branch that no longer qualifies returns `branch_changed`; unticked, or
 * no offer shown, leaves the branch as it is.
 */
function branchInputs(bringUpToDate: boolean | undefined): Record<string, boolean> {
  return bringUpToDate === true ? { bring_up_to_date: true } : { leave_branch: true };
}

function settingsChange(body: Record<string, unknown>): RunSettingsChange | string {
  const change: RunSettingsChange = {};
  if (body.developmentDeployments !== undefined) {
    const raw = body.developmentDeployments as DevelopmentSettings;
    if (!raw || typeof raw !== "object" || typeof raw.enabled !== "boolean" || !Array.isArray(raw.targets)) return "Development deployments need enabled and target rows.";
    try {
      if (Object.keys(raw).some(key => !["enabled", "targets"].includes(key))) throw new Error("Unknown development-deployment setting.");
      change.developmentDeployments = { ...raw, enabled: raw.enabled, targets: raw.targets.map(candidate => {
        if (!candidate || typeof candidate !== "object") throw new Error("Select a repository branch for early merges.");
        return { target: normalizeMergeTarget(candidate.target), ...(candidate.confirmedNonProduction !== undefined ? { confirmedNonProduction: candidate.confirmedNonProduction } : {}), ...(candidate.confirmedTarget ? { confirmedTarget: normalizeMergeTarget(candidate.confirmedTarget) } : {}) };
      }) };
    } catch (error) { return (error as Error).message; }
  }
  for (const field of ["workspaceFolder", "worktreePath", "featureBranch", "baseBranch"] as const) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== "string") return `${field} must be text.`;
    change[field] = value;
  }
  if (body.auditLoops !== undefined) {
    const loops = body.auditLoops as Record<string, unknown> | null;
    if (!loops || typeof loops !== "object" || Array.isArray(loops) || Object.keys(loops).some(key => !["deliveryLimit", "testLimit"].includes(key))) return "auditLoops takes deliveryLimit and testLimit.";
    for (const key of ["deliveryLimit", "testLimit"]) if (loops[key] !== undefined && typeof loops[key] !== "number") return `auditLoops.${key} must be a number.`;
    change.auditLoops = loops as Partial<AuditLoopSettings> as AuditLoopSettings;
  }
  if (body.phasesRun !== undefined) {
    const choice = body.phasesRun;
    if (!isRecord(choice) || Object.keys(choice).some(key => key !== "choice" && key !== "atMost")) return "phasesRun takes choice and atMost.";
    const problem = phasesRunChangeProblem(choice as PhasesRunChange);
    if (problem) return problem;
    change.phasesRun = choice as PhasesRunChange;
  }
  if (body.steps !== undefined) {
    // The optional steps, naming only those being changed, each true for on (Kiln Optional Implementation Steps, "Interfaces").
    const steps = body.steps as Record<string, unknown> | null;
    const names = { deliverableReview: "deliverable_review", testHardening: "test_hardening", refactorPass: "refactor_pass" } as const;
    if (!steps || typeof steps !== "object" || Array.isArray(steps) || !Object.keys(steps).length || Object.keys(steps).some(key => !(key in names))) return "steps takes deliverableReview, testHardening and refactorPass.";
    if (Object.values(steps).some(value => typeof value !== "boolean")) return "Each step is true or false.";
    change.steps = Object.fromEntries(Object.entries(steps).map(([key, value]) => [names[key as keyof typeof names], value]));
  }
  // Allow early merges after Start, on or off (Kiln Development Deployments AC-PERMIT-04), and Auto merge when done (Kiln After Delivery AC-MERGE-10).
  for (const field of ["keepAwake", "resumeAfterUsageLimit", "waitAtEarlyReview", "earlyMerges", "autoMerge"] as const) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== "boolean") return `${field} must be true or false.`;
    change[field] = value;
  }
  if (body.earlyMergeTargets !== undefined) {
    // Exactly the repositories and base branches the question named (Kiln Follow Your Run UI AC-SETTINGS-04).
    if (change.earlyMerges !== true || !Array.isArray(body.earlyMergeTargets) || !body.earlyMergeTargets.length) return "earlyMergeTargets goes with earlyMerges on, and names each repository and base branch.";
    try { change.earlyMergeTargets = body.earlyMergeTargets.map(target => normalizeMergeTarget(target)); } catch (error) { return (error as Error).message; }
  }
  if (change.autoMerge === true || body.autoMergeTargets !== undefined) {
    // The same for Merge automatically, which needs them: with none named, Kiln couldn't tell which branches the person saw (Kiln Start the Build Repositories AC-MERGE-02).
    if (change.autoMerge !== true || !Array.isArray(body.autoMergeTargets)) return "autoMergeTargets goes with autoMerge on, and names each repository and base branch the question named.";
    try { change.autoMergeTargets = body.autoMergeTargets.map(target => normalizeMergeTarget(target)); } catch (error) { return (error as Error).message; }
  }
  if (body.bases !== undefined) {
    // The other repositories' bases, by name; the PRD's repository's is baseBranch (multi-repo technical design, "HTTP API").
    const bases = body.bases;
    if (typeof bases !== "object" || bases === null || Array.isArray(bases) || Object.values(bases).some((value) => typeof value !== "string")) {
      return "bases must map repository names to branch names.";
    }
    change.bases = bases as Record<string, string>;
  }
  // The agent, model and effort for the whole PRD are gone: each activity has its own choice (Kiln Phase Model Tiers AC-KEEP-01).
  const retired = Object.keys(body).filter((key) => ["agentId", "selectionGeneration", "model", "effort"].includes(key));
  if (retired.length > 0) return `${retired.join(", ")} ${retired.length === 1 ? "is" : "are"} no longer a setting: Kiln chooses each phase's model from its tier and Model defaults.`;
  const unknown = Object.keys(body).filter((key) => !["developmentDeployments", "earlyMerges", "earlyMergeTargets", "autoMerge", "autoMergeTargets", "keepAwake", "resumeAfterUsageLimit", "waitAtEarlyReview", "auditLoops", "steps", "phasesRun", "workspaceFolder", "worktreePath", "featureBranch", "baseBranch", "bases"].includes(key));
  if (unknown.length > 0) return `Unknown setting: ${unknown.join(", ")}.`;
  return change;
}

/**
 * `POST /api/model`'s body: `{ target: { phase } | { stage } | "audits", choice: ModelChoice | "default", remember? }`;
 * `remember` only with a stage (Kiln Requirements Stages AC-MODEL-03). A string is why it was refused.
 */
function modelChange(body: Record<string, unknown>): { target: ModelTarget; choice: ModelChoice | "default" } | { stage: string; choice: ModelChoice | "default"; remember: boolean } | string {
  if (Object.keys(body).some(key => key !== "target" && key !== "choice" && key !== "remember")) return "The body takes target, choice and remember.";
  const target = body.target as Record<string, unknown> | string | undefined;
  if (target && typeof target === "object" && !Array.isArray(target) && Object.keys(target).join() === "stage") {
    if (typeof target.stage !== "string" || target.stage === "") return "target is { stage: \"<row key or id>\" }.";
    if (body.remember !== undefined && body.remember !== true) return "remember is true.";
    const remember = body.remember === true;
    if (body.choice === "default") return remember ? "Choose a model to save for every PRD." : { stage: target.stage, choice: "default", remember };
    // A stage takes a Cursor configuration as a phase does (Kiln Cursor CLI and Ordered Fallbacks AC-CHOICE-03).
    if (isRecord(body.choice) && body.choice.agentId === "cursor") {
      const cursor = cursorChoice(body.choice);
      return cursor ? { stage: target.stage, remember, choice: cursor } : "A Grok Build choice takes model and parameters.";
    }
    const choice = modelChoiceOf(body.choice, "model");
    return typeof choice === "string" ? choice : { stage: target.stage, remember, choice: { agentId: choice.agentId, model: choice.value, ...(choice.effort === undefined ? {} : { effort: choice.effort }) } };
  }
  if (body.remember !== undefined) return "remember goes with a stage.";
  const parsedTarget: ModelTarget | undefined = target === "audits" || target === "preflight" || target === "pull_request" ? target : target && typeof target === "object" && !Array.isArray(target) && Object.keys(target).join() === "phase" && typeof target.phase === "string" && target.phase !== "" ? { phase: target.phase } : undefined;
  if (!parsedTarget) return "target is { phase: \"<id>\" }, \"audits\", \"preflight\" or \"pull_request\".";
  if (body.choice === "default") return { target: parsedTarget, choice: "default" };
  if (isRecord(body.choice) && body.choice.agentId === "cursor") {
    const choice = cursorChoice(body.choice);
    return choice ? { target: parsedTarget, choice } : "A Grok Build choice takes model and parameters.";
  }
  const choice = modelChoiceOf(body.choice, "model");
  return typeof choice === "string" ? choice : { target: parsedTarget, choice: { agentId: choice.agentId, model: choice.value, ...(choice.effort === undefined ? {} : { effort: choice.effort }) } };
}

/** The exact choice a launch takes, as `POST /api/model` takes one; a string is why it was refused. */
function launchChoiceOf(raw: unknown): ModelChoice | string {
  if (isRecord(raw) && raw.agentId === "cursor") return cursorChoice(raw) ?? "A Grok Build choice takes model and parameters.";
  const choice = modelChoiceOf(raw, "model");
  return typeof choice === "string" ? choice : { agentId: choice.agentId, model: choice.value, ...(choice.effort === undefined ? {} : { effort: choice.effort }) };
}

/** A choice as an instruction's inputs carry it. */
function choiceInputs(choice: ModelChoice): Record<string, unknown> {
  return { agent_id: choice.agentId, model: choice.agentId === "cursor" ? cursorKey(choice) : choice.model, ...(choice.effort ? { effort: choice.effort } : {}) };
}

/** The work a choice made on the plan is for, as a save that couldn't give it up says it. */
const ENTRY_WORK: Record<PlanEntryRow, [string, string, string]> = { audits: ["audits", "keep", "their"], preflight: ["preflight", "keeps", "its"], pull_request: ["final pull request", "keeps", "its"] };

/** A choice in a body: `{ agentId, model | family, effort? }`, the effort never empty; a string is why it was refused. */
function modelChoiceOf(raw: unknown, name: "model" | "family"): { agentId: "claude_code" | "codex" | "antigravity"; value: string; effort?: string } | string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return `A choice is { agentId, ${name}, effort? }.`;
  const choice = raw as Record<string, unknown>;
  if (Object.keys(choice).some(key => !["agentId", name, "effort"].includes(key))) return `A choice takes agentId, ${name} and effort.`;
  if (choice.agentId !== "claude_code" && choice.agentId !== "codex" && choice.agentId !== "antigravity") return "agentId is claude_code, codex, cursor or antigravity.";
  if (typeof choice[name] !== "string" || choice[name] === "") return `${name} must be text.`;
  if (choice.effort !== undefined && (typeof choice.effort !== "string" || choice.effort === "")) return "effort can't be empty; leave it out to use the agent's default.";
  return { agentId: choice.agentId, value: choice[name] as string, ...(choice.effort === undefined ? {} : { effort: choice.effort as string }) };
}

/**
 * `POST /api/model-defaults`'s body (Kiln Accounts and Usage, "HTTP"): a save of one change for
 * every PRD or for this one, or either of the Models tab's two default buttons. The Models block's `choose` is no longer
 * accepted.
 *
 *   settingsRequest({ save: { target: "this_prd", changes: { fallback: { use: "everything" } } } })
 *   settingsRequest({ useDefaults: true })
 *   settingsRequest({ saveAsDefaults: true })  // this PRD's different rows become the saved ones
 */
function settingsRequest(body: Record<string, unknown>): { save: { target: SaveTarget; changes: SettingsChange } } | { useDefaults: true } | { saveAsDefaults: true } | SkillChange | string {
  if (Object.keys(body).length !== 1) return "Send one of save or useDefaults.";
  if (body.saveAsDefaults !== undefined) return body.saveAsDefaults === true ? { saveAsDefaults: true } : "saveAsDefaults is true.";
  if (body.forget !== undefined) {
    const forget = body.forget as Record<string, unknown> | null;
    return forget && typeof forget === "object" && !Array.isArray(forget) && Object.keys(forget).join() === "skill" && typeof forget.skill === "string" && forget.skill !== "" ? { forget: { skill: forget.skill } } : "forget is { skill }.";
  }
  if (body.remember !== undefined) {
    const remember = body.remember as Record<string, unknown> | null;
    if (!remember || typeof remember !== "object" || Array.isArray(remember) || Object.keys(remember).some(key => key !== "skill" && key !== "choice") || typeof remember.skill !== "string" || remember.skill === "") return "remember is { skill, choice }.";
    const raw = remember.choice as Record<string, unknown> | undefined;
    // A Cursor configuration is taken whole, as a save's choices are (AC-CHOICE-03).
    if (isRecord(raw) && raw.agentId === "cursor") {
      const cursor = cursorChoice(raw);
      return cursor ? { remember: { skill: remember.skill, choice: cursor } } : "A Grok Build choice takes model and parameters.";
    }
    const family = !!raw && typeof raw === "object" && "family" in raw;
    const choice = modelChoiceOf(raw, family ? "family" : "model");
    if (typeof choice === "string") return choice;
    const effort = choice.effort === undefined ? {} : { effort: choice.effort };
    return { remember: { skill: remember.skill, choice: family ? { agentId: choice.agentId, family: choice.value, ...effort } : { agentId: choice.agentId, model: choice.value, ...effort } } };
  }
  if (body.useDefaults !== undefined) return body.useDefaults === true ? { useDefaults: true } : "useDefaults is true.";
  if (body.choose !== undefined) return "choose is no longer accepted. Send save with a target.";
  const save = body.save;
  if (!isRecord(save) || Object.keys(save).some(key => key !== "target" && key !== "changes")) return "Send one of save or useDefaults; save takes target and changes.";
  if (save.target !== "every_prd" && save.target !== "this_prd") return "target is every_prd or this_prd.";
  const changes = settingsChangeOf(save.changes);
  return typeof changes === "string" ? changes : { save: { target: save.target, changes } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A save's changes: at least one of restore, mode, oneModel, rows and fallback. */
function settingsChangeOf(value: unknown): SettingsChange | string {
  if (!isRecord(value) || !Object.keys(value).length || Object.keys(value).some(key => !["restore", "mode", "oneModel", "rows", "fallback"].includes(key))) return "changes takes at least one of restore, mode, oneModel, rows and fallback.";
  const change: SettingsChange = {};
  if (value.restore !== undefined) { if (value.restore !== true) return "restore is true."; change.restore = true; }
  if (value.mode !== undefined) { if (value.mode !== "recommended" && value.mode !== "one_model") return "mode is recommended or one_model."; change.mode = value.mode; }
  const family = (given: unknown): FamilyChoice | string => { if (isRecord(given) && given.agentId === "cursor") return cursorChoice(given) ?? "A Grok Build choice takes model and parameters."; const choice = modelChoiceOf(given, "family"); return typeof choice === "string" ? choice : { agentId: choice.agentId, family: choice.value, ...(choice.effort === undefined ? {} : { effort: choice.effort }) }; };
  if (value.oneModel !== undefined) { const choice = family(value.oneModel); if (typeof choice === "string") return choice; change.oneModel = choice; }
  if (value.rows !== undefined) {
    if (!isRecord(value.rows) || !Object.keys(value.rows).length) return "rows names at least one row.";
    change.rows = {};
    for (const [row, given] of Object.entries(value.rows)) {
      if (!DEFAULTS_ROWS.includes(row as DefaultsRow)) return "A row is demanding, standard, mechanical, audits, preflight, pull_request, requirements or refining_design.";
      if (!isRecord(given) || !Object.keys(given).length || Object.keys(given).some(key => !["first", "fallback", "fallback2", "removeFallback", "fallbacks"].includes(key))) return "A row changes first, fallback, fallback2, removeFallback or fallbacks.";
      const sides: RowChange = {};
      if (given.removeFallback !== undefined) { if (given.removeFallback !== 1 && given.removeFallback !== 2) return "removeFallback is 1 or 2."; sides.removeFallback = given.removeFallback; }
      if (given.fallbacks !== undefined) {
        if (given.fallback !== undefined || given.fallback2 !== undefined || given.removeFallback !== undefined || !Array.isArray(given.fallbacks)) return "Send either fallback positions or the fallbacks array.";
        sides.fallbacks = [];
        for (const raw of given.fallbacks) {
          const choice = family(raw);
          if (typeof choice === "string") return choice;
          sides.fallbacks.push(choice);
        }
      }
      for (const side of ["first", "fallback", "fallback2"] as const) {
        if (given[side] === undefined) continue;
        const choice = family(given[side]);
        if (typeof choice === "string") return choice;
        sides[side] = choice;
      }
      change.rows[row as DefaultsRow] = sides;
    }
  }
  if (value.fallback !== undefined) {
    const fallback = value.fallback;
    if (!isRecord(fallback) || !Object.keys(fallback).length || Object.keys(fallback).some(key => key !== "use" && key !== "threshold" && key !== "thresholds")) return "fallback takes use, threshold and thresholds.";
    if (fallback.use !== undefined && fallback.use !== "never" && fallback.use !== "threshold" && fallback.use !== "everything") return "use is never, threshold or everything.";
    if (fallback.threshold !== undefined && typeof fallback.threshold !== "number") return "threshold is a number.";
    // `thresholds` sets the agents it names (Kiln Accounts and Usage, "HTTP"); whether each is a whole-number percent is the save's check.
    if (fallback.thresholds !== undefined && (!isRecord(fallback.thresholds) || Object.entries(fallback.thresholds).some(([agentId, percent]) => !THRESHOLD_AGENTS.includes(agentId as AgentId) || typeof percent !== "number"))) return `thresholds maps ${THRESHOLD_AGENTS.join(", ")} to a number.`;
    change.fallback = { ...(fallback.use === undefined ? {} : { use: fallback.use }), ...(fallback.threshold === undefined ? {} : { threshold: fallback.threshold as number }), ...(fallback.thresholds === undefined ? {} : { thresholds: { ...fallback.thresholds } as HeldThresholds }) };
  }
  return change;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Live mutations are small, deadline-bound and never hold HTTP open for a tool. */
async function liveBody(c: Context): Promise<Record<string, unknown> | undefined> {
  const reader = c.req.raw.body?.getReader(); if (!reader) return undefined;
  const chunks: Uint8Array[] = []; let length = 0;
  const timeout = setTimeout(() => { void reader.cancel(); }, 5000);
  try {
    for (;;) { const next = await reader.read(); if (next.done) break; length += next.value.length; if (length > 65536) { await reader.cancel(); return undefined; } chunks.push(next.value); }
    const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch { return undefined; }
  finally { clearTimeout(timeout); reader.releaseLock(); }
}
