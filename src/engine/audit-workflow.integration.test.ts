import { reviewContinuationSpending } from "../test-support/continuation-execution-fixture.js";
import { canonicalLiveTarget } from "../live/target.js";
import type { Receipt } from "../control/commands.js";
import { readGate } from "../live/gate.js";
import { configureCursorOnly } from "../test-support/cursor-picker-fixture.js";
import { findExecutable } from "../platform/helper-process.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
// Automatic routing with real Git, packaged CLI/HTTP, persisted state and scripted provider
// transcripts. Both actual providers are separately exercised by the installed-package proof.
import { formatDecisionLine } from "../underway-output.js";
import { terminalColors } from "../terminal-output.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as auditAdmission from "../audit/admission.js";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHarness, expectScriptedCheckpoints, landingSession, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { saidWorking } from "../test-support/working-marks.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { writePrdRecord } from "../state/records.js";
import { ownerDocuments, type DeliveryContext } from "./development-delivery.js";
import { buildSnapshot } from "./snapshot.js";
import { AuditStore } from "../audit/storage.js";
import { AuditRefusal, type AuditResult } from "../audit/contracts.js";
import { auditKey } from "../audit/workflow.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import type { EngineOptions } from "./engine.js";
import { reviewSwitchedClaudeAccount, runPrdOn } from "../test-support/model-choices.js";
import { soleHold } from "../test-support/holds.js";

let h: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); h = undefined; });
const directory = "docs/prds/proof";
const files = {
  "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  "value.mjs": "export const value = () => 42;\n",
  "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
};
async function fixture(auditSessions?: unknown[], sessions = [pullRequestSession()], documentFiles = files, engineOptions: Partial<EngineOptions> = {}, cursorOnly = false) {
  h = await createHarness({ folder: "proof", files: documentFiles, sessions, auditCycles: true, engineOptions });
  h.useGithubOrigin();
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
  if (auditSessions) writeFileSync(h.scenarioPath, JSON.stringify({ sessions, auditSessions }));
  if (cursorOnly) await configureCursorOnly(h);
  const hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
  server = hosted.server; release = hosted.release;
  return h;
}
const auditSession = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
// Multi-cycle scenarios below run several real provider/Git/audit boundaries. Their
// two-minute budgets cover that complete workflow, not an individual operation.
describe("automatic completion activities", () => {
  // Kiln Cursor CLI and Ordered Fallbacks AC-RUN-03, AC-RUN-05 and AC-RUN-06: a running Cursor audit takes
  // the same message, Pause now and cancellation a phase does, named as the audit it is.
  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("steers and pauses a running Grok Build audit, and its cancelled pause lets the audit finish", async () => {
    const current = await fixture(undefined, [], files, {}, true);
    const root = current.sandbox.root; const held = join(root, "release-first");
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", audit: true, live: { tools: [{ command: "first", waitFor: held }] } }));
    expect(await current.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    // Cursor's prompt hook opens input before any tool starts, and this pause names the command it finds running.
    const live = () => current.engine.latestSession(auditKey(current.engine.record.completionAudits!.activities[0]!))?.runs.at(-1)?.live;
    await waitFor(() => current.engine.liveView()?.input?.available === true && !!live() && Object.keys(readGate(live()!.gateDirectory).operations).length === 1);
    const engine = current.engine; const target = engine.liveTarget()!;
    const audit = engine.record.completionAudits!.activities[0]!;
    expect(target).toMatchObject({ activityKey: auditKey(audit), providerSessionId: engine.latestSession(auditKey(audit))!.cursor!.chatId });
    expect(engine.liveView()).toMatchObject({ agent: "Grok Build", label: "Delivery audit loop 1", available: true });
    const submit = (action: "message" | "take-over", id: string, text?: string) => engine.commands.submit({ command_id: id, execution_id: target.executionId, status_token: JSON.stringify(canonicalLiveTarget(target)), action, inputs: { target, ...(text === undefined ? {} : { text }) } });
    expect(submit("message", "audit-message", "Check the refund path too.")).toMatchObject({ ok: true });
    await engine.commands.settled();
    const receipt = () => engine.commands.lookup("audit-message").operation as Receipt;
    expect(receipt().message).toMatchObject({ delivery: "submitted", agent: "Grok Build" });
    // Pause now is accepted while the message waits in Cursor's queue behind the running command.
    expect(submit("take-over", "audit-pause")).toMatchObject({ ok: true });
    await engine.commands.settled();
    expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "pausing", agent: "Grok Build", activityKey: auditKey(audit), label: "delivery audit loop 1", running: [{ tool: "Shell", input: "first" }], cancel: { available: true } });
    expect(engine.commands.submitInternal({ command_id: "audit-cancel", execution_id: target.executionId, status_token: JSON.stringify(canonicalLiveTarget(target)), action: "cancel-take-over", inputs: { target, takeover_instruction_id: "audit-pause" } }, false)).toMatchObject({ ok: true });
    await engine.commands.settled();
    expect(engine.record.liveControl).toBeUndefined();
    writeFileSync(held, "go");
    await engine.settled();
    expect(receipt().message).toMatchObject({ delivery: "received", resultAt: expect.any(String) });
    const turns = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { prompt: string; instruction?: true });
    expect(turns.filter(turn => turn.instruction).map(turn => JSON.parse(turn.prompt).instruction)).toEqual(["Check the refund path too."]);
    // The audit the message reached went on to its accepted result.
    expect(engine.record.completionAudits!.activities[0]!.acceptedResult).toBeTruthy();
  }, 120_000);
  // AC-RUN-06: Pause now on a running Cursor audit, not cancelled: the running command finishes, the next is refused,
  // the audit accepts no result while held, and Resume continues the same conversation to its accepted result.
  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("pauses a running Grok Build audit, releases its conversation, and resumes the same chat to its result", async () => {
    const current = await fixture(undefined, [], files, {}, true);
    const root = current.sandbox.root; const held = join(root, "release-first");
    const scenario = (live: object) => writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", audit: true, live }));
    scenario({ tools: [{ command: "first", waitFor: held }, { command: "second" }] });
    expect(await current.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    // The audit is running its first command: Cursor's prompt hook opens input before any tool starts.
    const live = () => current.engine.latestSession(auditKey(current.engine.record.completionAudits!.activities[0]!))?.runs.at(-1)?.live;
    await waitFor(() => current.engine.liveView()?.input?.available === true && !!live() && Object.keys(readGate(live()!.gateDirectory).operations).length === 1);
    const engine = current.engine; const target = engine.liveTarget()!;
    const audit = () => engine.record.completionAudits!.activities[0]!;
    const chat = engine.latestSession(auditKey(audit()))!.cursor!.chatId;
    expect(engine.commands.submit({ command_id: "audit-pause", execution_id: target.executionId, status_token: JSON.stringify(canonicalLiveTarget(target)), action: "take-over", inputs: { target } })).toMatchObject({ ok: true });
    await engine.commands.settled();
    expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "pausing", agent: "Grok Build", activityKey: auditKey(audit()), running: [{ tool: "Shell", input: "first" }] });
    writeFileSync(held, "go");
    await engine.settled();
    await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
    const tools = () => readFileSync(join(root, "cursor-tools.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { command: string; outcome: string; notice?: string });
    expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"]]);
    expect(tools()[1]!.notice).toMatch(/^Kiln paused this activity\./);
    expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "paused", agent: "Grok Build", stopped: true, running: [] });
    expect(audit().acceptedResult).toBeFalsy();
    expect(engine.record.completedAt).toBeUndefined();
    scenario({ tools: [] });
    expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
    await waitFor(() => !!audit().acceptedResult, 60_000);
    const turns = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { chat: string; resume: boolean });
    expect(turns.slice(0, 2).map(turn => [turn.chat, turn.resume])).toEqual([[chat, false], [chat, true]]);
    expect(engine.latestSession(auditKey(audit()))!.cursor!.chatId).toBe(chat);
    expect(engine.record.liveControl).toBeUndefined();
  }, 120_000);
  // AC-RUN-06: the command admitted before Pause now submits the audit report itself, so a result exists
  // while the hold is pending; nothing advances from it until the person verifies after release.
  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("advances nothing from a Grok Build audit report submitted under Pause now until Verify", async () => {
    const current = await fixture(undefined, [], files, {}, true);
    const root = current.sandbox.root; const held = join(root, "release-first");
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", audit: true, live: { tools: [{ command: "first", waitFor: held, reports: true }, { command: "second" }] } }));
    expect(await current.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    const live = () => current.engine.latestSession(auditKey(current.engine.record.completionAudits!.activities[0]!))?.runs.at(-1)?.live;
    await waitFor(() => current.engine.liveView()?.input?.available === true && !!live() && Object.keys(readGate(live()!.gateDirectory).operations).length === 1);
    const engine = current.engine; const target = engine.liveTarget()!;
    const audit = () => engine.record.completionAudits!.activities[0]!;
    expect(engine.commands.submit({ command_id: "audit-pause", execution_id: target.executionId, status_token: JSON.stringify(canonicalLiveTarget(target)), action: "take-over", inputs: { target } })).toMatchObject({ ok: true });
    await engine.commands.settled();
    writeFileSync(held, "go");
    await engine.settled();
    await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
    const tools = readFileSync(join(root, "cursor-tools.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { command: string; outcome: string });
    expect(tools.map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"]]);
    // The report reached the branch, yet nothing accepted it and no later activity started.
    expect(existsSync(join(engine.worktreePath, audit().reportPath))).toBe(true);
    // Kiln admits the report it finds (evaluation), but schedules nothing from it under the hold:
    // no later audit starts, the PRD is not complete, and the person is asked to verify.
    expect(audit().acceptedResult).toBeTruthy();
    expect(engine.record.phases[auditKey(audit())]?.doneAt).toBeUndefined();
    expect(engine.record.completionAudits!.activities).toHaveLength(1);
    expect(engine.record.completedAt).toBeUndefined();
    expect(buildSnapshot(engine).needsYou).toMatchObject({ kind: "done_check" });
    expect(readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trim().split("\n")).toHaveLength(1);
    // Verify applies the accepted result: the test audit follows.
    expect(await engine.checkAgain(recoveryRequest(engine, "verify"))).toMatchObject({ ok: true });
    await waitFor(() => engine.record.completionAudits!.activities.length === 2, 60_000);
    expect(engine.record.completionAudits!.activities[1]!.kind).toBe("test_audit");
    expect(engine.record.liveControl).toBeUndefined();
  }, 120_000);

  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("runs both completion audits on Grok Build alone and applies the ordinary pull request check", async () => {
    const current = await fixture(undefined, [], files, {}, true);
    const root = current.sandbox.root;
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", audit: true }));
    expect(await current.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await current.engine.settled();
    const activities = current.engine.record.completionAudits!.activities;
    expect(activities.map(a => a.kind), JSON.stringify(buildSnapshot(current.engine).needsYou)).toEqual(["delivery_audit", "test_audit"]);
    for (const activity of activities) {
      expect(activity.acceptedResult).toBeTruthy();
      expect(current.engine.latestSession(auditKey(activity))?.agentId).toBe("cursor");
      // Each audit attempt was a live target with its own gate, as a phase's is (AC-RUN-06).
      const attempt = current.engine.latestSession(auditKey(activity))!.runs.at(-1)!;
      expect(attempt.live).toMatchObject({ agentId: "cursor", literalInput: true });
      expect(readGate(attempt.live!.gateDirectory)).toMatchObject({ sealed: true, target: { activityKey: auditKey(activity), providerSessionId: current.engine.latestSession(auditKey(activity))!.cursor!.chatId } });
    }
    const prompts = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line).prompt);
    expect(prompts).toHaveLength(3);
    expect(prompts[0]).toContain("/delivery-audit/SKILL.md");
    expect(prompts[1]).toContain("/test-audit/SKILL.md");
    expect(prompts[2]).toMatch(/pull request/i);
    expect(buildSnapshot(current.engine).needsYou?.checks.some(check => !check.passed)).toBe(true);
    expect(current.engine.record.completedAt).toBeUndefined();
    expect(current.claudeCalls()).toEqual([]);
  });
  // Kiln Cursor CLI and Ordered Fallbacks AC-RUN-01: on Cursor alone, a delivery audit that finds a gap
  // adds a completion phase, Cursor builds it, the re-audit and test audit pass, and the pull request completes the PRD.
  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("builds an audit's completion phase on Grok Build alone and completes the PRD after the re-audit", async () => {
    const current = await fixture(undefined, [], files, {}, true);
    const root = current.sandbox.root;
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", audit: true, land: true, auditBehaviors: [{ gap: true }] }));
    expect(await current.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await current.engine.settled();
    const activities = current.engine.record.completionAudits!.activities;
    expect(activities.map(a => a.kind), JSON.stringify(buildSnapshot(current.engine).needsYou)).toEqual(["delivery_audit", "delivery_audit", "test_audit"]);
    for (const activity of activities) {
      expect(activity.acceptedResult).toBeTruthy();
      expect(current.engine.latestSession(auditKey(activity))?.agentId).toBe("cursor");
    }
    expect(current.engine.record.phases["2"]?.doneAt, JSON.stringify(current.engine.record.phases["2"]?.stop)).toEqual(expect.any(String));
    expect(current.engine.latestSession("2")?.agentId).toBe("cursor");
    const turns = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { prompt: string });
    expect(turns.map(turn => turn.prompt.includes("/delivery-audit/SKILL.md") ? "delivery" : turn.prompt.includes("/test-audit/SKILL.md") ? "test" : /phase-2-repair\.md/.test(turn.prompt) ? "phase 2" : /Open one pull request/.test(turn.prompt) ? "pr" : turn.prompt.slice(0, 80))).toEqual(["delivery", "phase 2", "delivery", "test", "pr"]);
    expect(current.engine.record.completedAt, JSON.stringify(buildSnapshot(current.engine).needsYou)).toEqual(expect.any(String));
    expect(current.claudeCalls()).toEqual([]);
  }, 180_000);
  // Kiln Cursor CLI and Ordered Fallbacks AC-RUN-01: on Cursor alone, a test audit that leaves test work
  // runs its fixing session on Cursor too, and the PRD completes after it.
  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("runs a test audit's fixing session on Grok Build alone and completes the PRD", async () => {
    const current = await fixture(undefined, [], files, {}, true);
    const root = current.sandbox.root;
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", audit: true, land: true, auditBehaviors: [{}, { continueTest: true }] }));
    expect(await current.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await current.engine.settled();
    const activities = current.engine.record.completionAudits!.activities;
    expect(activities.map(a => [a.kind, a.continuationIndex]), JSON.stringify(buildSnapshot(current.engine).needsYou)).toEqual([["delivery_audit", 1], ["test_audit", 1], ["test_audit", 2]]);
    for (const activity of activities) {
      expect(activity.acceptedResult).toBeTruthy();
      expect(current.engine.latestSession(auditKey(activity))?.agentId).toBe("cursor");
    }
    const turns = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { prompt: string });
    expect(turns.map(turn => turn.prompt.includes("/delivery-audit/SKILL.md") ? "delivery" : turn.prompt.includes("/test-audit/SKILL.md") ? "test" : /Open one pull request/.test(turn.prompt) ? "pr" : turn.prompt.slice(0, 80))).toEqual(["delivery", "test", "test", "pr"]);
    expect(current.engine.record.completedAt, JSON.stringify(buildSnapshot(current.engine).needsYou)).toEqual(expect.any(String));
    expect(current.claudeCalls()).toEqual([]);
  }, 180_000);
  it("keeps the controller alive and the same audit stopped when completion evidence is unavailable", async () => {
    const current = await fixture([auditSession({ noReport: true })]);
    const submit = vi.spyOn(auditAdmission, "submitAudit").mockRejectedValue(new AuditRefusal("evidence_unavailable", "Broken Codex compaction window chain.", 503));
    try {
      await current.engine.start({ refinementConfirmed: true });
      await expect(current.engine.settled()).resolves.toBeUndefined();
      const activity = current.engine.record.completionAudits!.activities.at(-1)!;
      const key = auditKey(activity);
      const sessionIds = [...activity.sessionIds];
      expect(buildSnapshot(current.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: key, checks: [{ name: "Audit completion evidence", passed: false, facts: ["Broken Codex compaction window chain."] }] } });
      const response = await fetch(new URL("api/snapshot", server!.address), { headers: { "X-Kiln-Token": current.engine.record.token } });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ feature: { state: "needs_you" } });
      const saved = JSON.parse(readFileSync(join(current.stateDirectory, "prd.json"), "utf8"));
      expect(saved.phases[key].stop.checks[0].facts).toEqual(["Broken Codex compaction window chain."]);
      expect(current.claudeCalls()).toHaveLength(1);
      expect(current.engine.record.completedAt).toBeUndefined();
      expect(activity.acceptedResult).toBeUndefined();
      await expect(current.engine.resume({})).rejects.toThrow("Broken Codex compaction window chain.");
      expect(current.claudeCalls()).toHaveLength(1);
      const billing = current.engine.record.billing!;
      billing.hold = { phaseKey: key, action: "resume", sessionId: sessionIds[0]!, reason: "Fixture billing requires review.", observed: structuredClone(billing.lastLaunch!.claude_code!), at: new Date().toISOString() };
      await expect(current.engine.resume({})).rejects.toThrow("Broken Codex compaction window chain.");
      expect(current.claudeCalls()).toHaveLength(1);
      expect(current.engine.record.billing!.hold).toBeDefined();
      delete current.engine.record.billing!.hold;
      writePrdRecord(current.stateDirectory, current.engine.record);
      current.reopenFromDisk(); await current.engine.refreshAgents();
      await current.engine.decide(); await current.engine.settled();
      expect(current.engine.record.phases[key]!.stop).toBeDefined();
      expect(current.engine.record.completionAudits!.activities.at(-1)!.sessionIds).toEqual(sessionIds);
      expect(current.claudeCalls()).toHaveLength(1);
      submit.mockRestore();
      await current.engine.checkAgain();
      expect(current.engine.record.phases[key]!.stop!.checks[0]!.name).toBe("Audit result recorded");
      expect(current.engine.record.completedAt).toBeUndefined();
      expect(current.claudeCalls()).toHaveLength(1);
    } finally { submit.mockRestore(); }
  });
  it("reports a Check again whose audit evidence is unavailable with its reason, not as an interruption", async () => {
    const current = await fixture([auditSession({ noReport: true })]);
    const reason = "01a19661: unresolved delegated work.";
    const submit = vi.spyOn(auditAdmission, "submitAudit").mockRejectedValue(new AuditRefusal("evidence_unavailable", reason, 503));
    try {
      await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
      const key = auditKey(current.engine.record.completionAudits!.activities.at(-1)!);
      const body = { command_id: "unavailable-check", execution_id: current.engine.record.executionId!, status_token: current.engine.controlView().token, action: "check-again", inputs: {} };
      expect(current.engine.commands.submit(body).ok).toBe(true); await current.engine.commands.settled();
      expect(current.engine.commands.lookup(body.command_id).operation).toMatchObject({ state: "failed", stage: "settled", outcome: "check_unavailable", reason, effects: { session: "not_started" } });
      expect(current.engine.commands.busy).toBe(false);
      expect(current.engine.record.phases[key]!.stop!.checks[0]).toMatchObject({ name: "Audit completion evidence", passed: false, facts: [reason] });
      expect(current.claudeCalls()).toHaveLength(1);
    } finally { submit.mockRestore(); }
  });
  it("does not fail an audit's plan check on a link Kiln can't follow (Kiln Linked Documents AC-LINK-01, AC-LINK-05)", async () => {
    const current = await fixture([auditSession({ noReport: true })]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    const key = auditKey(current.engine.record.completionAudits!.activities.at(-1)!);
    const prd = join(current.engine.worktreePath, directory, "proof-prd.md");
    writeFileSync(prd, `${readFileSync(prd, "utf8")}\nSee the [brief](../../source/brief.md).\n`);
    expect(await current.engine.checkAgain()).toMatchObject({ ok: true }); await current.engine.settled();
    const stop = current.engine.record.phases[key]!.stop!;
    expect(stop.run).toMatchObject({ origin: "recheck", finished: true });
    expect(JSON.stringify(stop.checks)).not.toContain("Linked document");
    expect(stop.checks.filter(check => check.name === "Phase plan reads" && !check.passed)).toEqual([]);
    expect(current.engine.unfollowedLinks).toEqual([{ from: `${directory}/proof-prd.md`, href: "../../source/brief.md", target: "docs/source/brief.md", reason: "not in this repository" }]);
  });
  it("retains a failed handback observation when an audit completion read is unavailable", async () => {
    const current = await fixture([auditSession({ noReport: true })]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    const activity = current.engine.record.completionAudits!.activities.at(-1)!;
    const key = auditKey(activity);
    const stop = structuredClone(current.engine.record.phases[key]);
    const baseline = current.engine.record.planReconciliation!.baselineId;
    rmSync(join(current.engine.worktreePath, "docs/prds/proof/technical-design.md"));
    // A plan the baseline cannot reconcile is a failing Phase plan reads row, not a check that could not finish (waivers "Failing Items").
    expect(await current.engine.checkAgain()).toMatchObject({ ok: true });
    expect(current.engine.record.planReconciliation!.check).toMatchObject({ status: "failed", problem: expect.stringContaining("Missing technical design") });
    expect(buildSnapshot(current.engine).continuation!.planCheck!.problem).toContain("Missing technical design");
    expect(current.engine.record.planReconciliation!.baselineId).toBe(baseline);
    // The same stop stays in place, now with the failing plan row in a finished recheck, so Mark complete can waive it.
    const after = current.engine.record.phases[key]!;
    // The finished recheck ran the audit's completion checks, so its rows read as them (checks at a stop AC-STOPCHECK-03).
    expect(after.stop!.rowsAreCompletionChecks).toBe(true);
    // A plan that doesn't read is the whole run's stop, whichever work met it (Kiln Follow Your Run UI AC-STOP-03).
    expect(after.stop!.planRead).toBe(true);
    expect({ ...after, stop: { ...after.stop!, planRead: undefined, rowsAreCompletionChecks: stop!.stop!.rowsAreCompletionChecks, checkedAt: stop!.stop!.checkedAt, checks: stop!.stop!.checks, run: stop!.stop!.run } }).toEqual(stop);
    expect(after.stop!.checks).toContainEqual(expect.objectContaining({ name: "Phase plan reads", passed: false, facts: [expect.stringContaining("Missing technical design")] }));
    expect(after.stop!.run).toMatchObject({ origin: "recheck", finished: true });
    expect(current.engine.record.completedAt).toBeUndefined();
  });
  it.each(["automatic", "Resume now"])("stops usage recovery on unavailable audit evidence without dispatching another turn (%s)", async mode => {
    const started = Date.now();
    const now = () => new Date(Date.parse("2026-10-26T09:30:00Z") + Date.now() - started);
    const claude = new ScriptedClaude(now);
    const full = signedIn([usageRow("weekly_all", 100, "2026-10-28T12:00:00Z")]);
    claude.queue(full, full);
    const current = await fixture([{ actions: [{ skill: "delivery-audit" }, { replay: "usage-limit/weekly-refusal-with-subagents.jsonl" }, { exit: 1 }] }, auditSession()], [pullRequestSession()], files, { claude, now });
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    const activity = current.engine.record.completionAudits!.activities[0]!;
    const key = auditKey(activity);
    expect(current.engine.waitingPhaseKey()).toBe(key);
    const submit = vi.spyOn(auditAdmission, "submitAudit").mockRejectedValue(new AuditRefusal("evidence_unavailable", "Broken Codex compaction window chain.", 503));
    try {
      const fresh = signedIn([usageRow("weekly_all", 5)], { email: "fresh@example.test", orgId: "org-fresh" });
      if (mode === "automatic") { claude.queue(...Array.from({ length: 8 }, () => fresh)); await claude.refreshAccount(); }
      else expect(await current.engine.resume({})).toMatchObject({ ok: true });
      await waitFor(() => !!current.engine.record.phases[key]?.stop); await current.engine.settled();
      expect(buildSnapshot(current.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: key, checks: [{ name: "Audit completion evidence", passed: false }] } });
      expect(current.engine.waitingPhaseKey()).toBeUndefined();
      expect(current.engine.latestSession(key)!.runs).toHaveLength(1);
      expect(current.claudeCalls()).toHaveLength(1);
      expect(current.engine.record.completedAt).toBeUndefined();
    } finally { submit.mockRestore(); }
  });
  it("does not enter a usage wait when the first refused audit has unavailable evidence", async () => {
    const current = await fixture([{ actions: [{ skill: "delivery-audit" }, { refuse: { rateLimitType: "five_hour" } }] }]);
    const submit = vi.spyOn(auditAdmission, "submitAudit").mockRejectedValue(new AuditRefusal("evidence_unavailable", "Unavailable original audit history.", 503));
    try {
      await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
      const key = auditKey(current.engine.record.completionAudits!.activities[0]!);
      expect(current.engine.latestSession(key)!.runs[0]!.limitRefusal).toBeDefined();
      expect(current.engine.waitingPhaseKey()).toBeUndefined();
      expect(current.engine.record.phases[key]!.stop!.checks[0]!.facts).toEqual(["Unavailable original audit history."]);
      expect(current.claudeCalls()).toHaveLength(1);
    } finally { submit.mockRestore(); }
  });
  it("keeps a resumable interrupted audit stopped when its completion evidence is unavailable", async () => {
    const current = await fixture();
    const marker = join(current.sandbox.root, "interrupted-audit-working");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [], auditSessions: [{ actions: [{ touch: marker }, { work: "audit verification" }] }] }));
    await current.engine.start({ refinementConfirmed: true }); await waitFor(() => existsSync(marker));
    await current.engine.stop("sigint");
    current.reopenFromDisk(); await current.engine.refreshAgents();
    const key = auditKey(current.engine.record.completionAudits!.activities[0]!);
    const submit = vi.spyOn(auditAdmission, "submitAudit").mockRejectedValue(new AuditRefusal("evidence_unavailable", "Unavailable original audit history.", 503));
    try {
      expect(await current.engine.decide()).toMatchObject({ kind: "needs_you", phaseKey: key });
      await current.engine.settled();
      expect(current.engine.record.phases[key]!.stop!.checks[0]!.facts).toEqual(["Unavailable original audit history."]);
      expect(current.engine.latestSession(key)!.runs).toHaveLength(1);
      expect(current.claudeCalls()).toHaveLength(1);
      expect(current.engine.record.completedAt).toBeUndefined();
    } finally { submit.mockRestore(); }
  });
  it.each([
    { entry: "completed", stopping: true },
    { entry: "completed", stopping: false },
    { entry: "interrupted", stopping: true },
    { entry: "stopped", stopping: true },
    { entry: "waiting", stopping: true },
  ])("abandons a rejected audit read only during shutdown ($entry, stopping=$stopping)", async ({ entry, stopping }) => {
    const current = await fixture(entry === "waiting"
      ? [{ actions: [{ skill: "delivery-audit" }, { refuse: { rateLimitType: "five_hour" } }] }]
      : [auditSession({ noReport: entry === "stopped" })]);
    if (entry === "interrupted") {
      const marker = join(current.sandbox.root, "audit-working");
      writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [], auditSessions: [{ actions: [{ touch: marker }, { work: "audit verification" }] }] }));
      await current.engine.start({ refinementConfirmed: true });
      await waitFor(() => existsSync(marker));
      await current.engine.stop("sigint");
      current.reopenFromDisk();
      await current.engine.refreshAgents();
    } else if (entry !== "completed") {
      await current.engine.start({ refinementConfirmed: true });
      await current.engine.settled();
      const activity = current.engine.record.completionAudits!.activities.at(-1)!;
      if (entry === "waiting") expect(current.engine.record.phases[auditKey(activity)]?.wait).toBeDefined();
      else expect(current.engine.record.phases[auditKey(activity)]?.stop).toBeDefined();
    }
    const repositoryChecks = auditAdmission.repositoryChecks;
    let checking = false;
    let rejectCheck: ((error: Error) => void) | undefined;
    // Failure injection is limited to the cancelled/read-error boundary. Audit setup,
    // provider sessions and ordinary repository checks retain their real Git tree.
    const probe = vi.spyOn(auditAdmission, "repositoryChecks").mockImplementation(async context => {
      const activity = current.engine.record.completionAudits?.activities.at(-1);
      if (!checking && activity && current.engine.latestSession(auditKey(activity))?.runs.at(-1)?.endedAt) {
        checking = true;
        await new Promise<void>((_, reject) => {
          rejectCheck = reject;
          context.git.signal!.addEventListener("abort", () => reject(new Error("Cancelled audit Git read.")), { once: true });
        });
      }
      return repositoryChecks(context);
    });
    try {
      if (entry === "completed") await current.engine.start({ refinementConfirmed: true });
      const operation = entry === "interrupted" ? current.engine.decide()
        : entry === "stopped" ? current.engine.checkAgain(recoveryRequest(current.engine, "verify"))
        : entry === "waiting" ? current.engine.resume(recoveryRequest(current.engine)) : current.engine.settled();
      // Observe rejections before releasing the gate; an ordinary failure must remain
      // visible and must not turn into a passing or stopping verdict.
      const observed = operation.then(() => ({ ok: true as const }), error => ({ ok: false as const, error }));
      await waitFor(() => checking);
      const activity = current.engine.record.completionAudits!.activities.at(-1)!;
      const before = structuredClone(current.engine.record.phases[auditKey(activity)]);
      if (stopping) {
        await current.engine.stop("sigint");
        expect(await observed).toEqual({ ok: true });
        await expect(current.engine.settled()).resolves.toBeUndefined();
      } else {
        const error = new Error("Audit repository read failed.");
        rejectCheck!(error);
        const result = await observed;
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toBe(error);
      }
      expect(current.engine.record.phases[auditKey(activity)]).toEqual(before);
      expect(current.engine.record.completedAt).toBeUndefined();
    } finally { probe.mockRestore(); }
  });
  it.each([
    { beyondDelivery: true, recordedHumanResult: false },
    { beyondDelivery: false, recordedHumanResult: false },
    { beyondDelivery: true, recordedHumanResult: true },
  ])("keeps human work behind the completion boundary and discloses allowed actions in the browser (%j)", { timeout: 120_000 }, async ({ beyondDelivery, recordedHumanResult }) => {
    const action = "Approve and perform the separately authorized production release.";
    const documentFiles = { ...files, "proof-prd.md": files["proof-prd.md"] + "  - Production release is a separate human action after Kiln delivery.\n" };
    // Both audits list the action, so Complete shows it once; with its result recorded neither lists it.
    const h = await fixture([auditSession({ humanAction: action, beyondDelivery, recordedHumanResult }), auditSession({ humanAction: action, beyondDelivery, recordedHumanResult })], [pullRequestSession()], documentFiles);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const snapshot = buildSnapshot(h.engine);
    if (!beyondDelivery) {
      expect(snapshot.feature.state).toBe("needs_you");
      expect(h.engine.record.completedAt).toBeUndefined();
      expect(h.claudeCalls()).toHaveLength(1);
      expect(snapshot.delivered).toBeUndefined();
      return;
    }
    expect(snapshot.feature.state, JSON.stringify(h.engine.record.phases)).toBe("complete");
    const remaining = recordedHumanResult ? [] : [action];
    const latest = snapshot.activities!.findLast(row => row.kind === "test_audit")!.audit!;
    expect(latest.pendingActions).toEqual([]);
    // Listed once, last, under For you (Kiln Deliver When Audit Loops Run Out AC-ITEM-03); there is no human-actions card.
    expect(snapshot.delivered!.forYou).toEqual({ items: [], afterDelivery: remaining });
    const chrome = await launchChrome();
    try {
      const page = await chrome.open(server!.address);
      const section = `document.getElementById('for-you')`;
      await page.waitFor(`/^Merge #\\d+$/.test(document.querySelector('[data-beside] .next')?.textContent)`);
      if (recordedHumanResult) {
        expect(await page.evaluate(section)).toBeNull();
        expect(await page.evaluate(`document.body.innerText`)).not.toContain(action);
      } else {
        expect(await page.evaluate(`${section}.innerText`)).toContain("For you");
        expect(await page.evaluate(`document.body.innerText`)).not.toContain("Remaining human actions");
        expect(await page.evaluate(`${section}.querySelectorAll('li').length`)).toBe(1);
        expect(await page.evaluate(`${section}.querySelector('li').innerText`)).toBe(action);
        await page.navigate("location.reload()");
        await page.waitFor(`document.getElementById('for-you')`);
        expect(await page.evaluate(`${section}.querySelector('li').innerText`)).toBe(action);
      }
      expect(page.problems).toEqual([]);
      if (process.env.KILN_SCREENSHOTS && !recordedHumanResult) {
        mkdirSync(process.env.KILN_SCREENSHOTS, { recursive: true });
        writeFileSync(join(process.env.KILN_SCREENSHOTS, "completion-for-you-after-delivery.png"), await page.screenshot());
      }
    } finally { await chrome.close(); }
    const again = h.reopenFromDisk(); await again.refreshAgents();
    expect((await again.decide()).kind).toBe("complete");
    expect(buildSnapshot(again).delivered!.forYou.afterDelivery).toEqual(remaining);
  });
  it("audits a closed-at-start plan through both gates before final delivery without another Start", async () => {
    const h = await fixture();
    // AC-BILL-05 covers actual audit routing as well as implementation phases.
    // The synthetic model process is paired with the real passive SDK/auth proof.
    h.env.KILN_STANDIN_API_ORG = "fixture-api-org"; h.env.ANTHROPIC_API_KEY = "synthetic-audit-billing-canary";
    await h.engine.refreshBilling(); await waitFor(() => !h.engine.readers.claude_code.state.pending);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false });
    expect(h.claudeCalls()).toHaveLength(0);
    await h.engine.billingCommand("approval", { executionId: h.engine.record.executionId, readingId: h.engine.billing.view.next!.readingId, kind: "paid", approved: true });
    expect(h.claudeCalls()).toHaveLength(0);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities.map(a => a.kind)).toEqual(["delivery_audit", "test_audit"]);
    expect(h.engine.record.completionAudits!.activities.every(a => a.acceptedResult && h.engine.record.phases[auditKey(a)]?.doneAt)).toBe(true);
    expect(h.claudeCalls().map(c => /^Run (Delivery audit|Test audit)/.exec(c.prompt)?.[1] ?? "Final delivery")).toEqual(["Delivery audit", "Test audit", "Final delivery"]);
    for (const audit of h.engine.record.completionAudits!.activities) {
      // Load the skill, add, commit, push and submit the report.
      expectScriptedCheckpoints(h, auditKey(audit), ["Skill", "Bash", "Bash", "Bash", "Bash"]);
    }
    for (const key of [...h.engine.record.completionAudits!.activities.map(auditKey), "pr"]) {
      expect(h.engine.latestSession(key)!.runs[0]!.billing).toMatchObject({ route: "metered", approved: true });
    }
    expect(h.engine.record.billing!.approval).toBeUndefined(); // Completion cannot carry the grant to another execution.
    const snapshot = buildSnapshot(h.engine);
    expect(snapshot.feature.phasesTotal).toBe(1); expect(snapshot.feature.phasesDone).toBe(1);
    expect(snapshot.activities!.map(a => a.title)).toEqual(["Return value", "Delivery audit", "Test audit", "Final pull request"]);
    expect(snapshot.activities!.filter(a => a.audit).every(a => a.audit!.summary === "Fixture audit found nothing left.")).toBe(true);
    const audit = h.engine.record.completionAudits!.activities[0]!;
    const store = new AuditStore(h.stateDirectory); const original = store.read<AuditResult>(audit.acceptedResult!);
    expect(original.checks.some(check => check.name === "Stayed in the workspace")).toBe(false);
    const historical = { ...original, checks: [...original.checks, { name: "Stayed in the workspace", passed: true, facts: ["Legacy scan"] }] };
    audit.acceptedResult = store.put(historical);
    expect(buildSnapshot(h.engine).activities!.find(a => a.kind === "delivery_audit")!.audit!.checks).toEqual(original.checks);
    expect(store.read<AuditResult>(audit.acceptedResult).checks).toEqual(historical.checks);
    const again = h.reopenFromDisk(); await again.refreshAgents(); expect((await again.decide()).kind).toBe("complete");
    expect(h.claudeCalls()).toHaveLength(3);
  });
  it("reinspects changed billing between delivery audit, test audit and final delivery", async () => {
    const current = await fixture(); current.env.KILN_STANDIN_API_ORG = "fixture-api-org"; current.env.ANTHROPIC_API_KEY = "initial-audit-context";
    await current.engine.refreshBilling(); await waitFor(() => !current.engine.readers.claude_code.state.pending);
    const approve = () => current.engine.billingCommand("approval", { executionId: current.engine.record.executionId, readingId: current.engine.billing.view.next!.readingId, kind: "paid", approved: true });
    await approve(); let accepted = 0;
    const off = current.engine.onChange(() => {
      const count = current.engine.record.completionAudits?.activities.filter(activity => activity.acceptedResult && current.engine.record.phases[auditKey(activity)]?.doneAt).length ?? 0;
      if (count > accepted) { accepted = count; current.env.ANTHROPIC_API_KEY = `changed-after-audit-${count}`; }
    });
    try {
      await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
      for (const [index, kind] of ["test_audit", "pull_request"].entries()) {
        expect(current.claudeCalls()).toHaveLength(index + 1);
        const hold = current.engine.record.billing!.hold!;
        expect(hold).toMatchObject({ action: "launch" });
        expect(current.engine.latestSession(hold.phaseKey)!.kind).toBe(kind);
        expect(current.engine.latestSession(hold.phaseKey)!.runs).toHaveLength(0);
        // Nothing says the held step works while it waits for the approval (Kiln Run It Again AC-LIVE-01).
        expect(saidWorking(current)).toEqual([]);
        expect(buildSnapshot(current.engine).activities!.find(row => row.id === hold.phaseKey)).toMatchObject({ state: "needs_you" });
        expect(current.engine.record.billing!.approval).toBeUndefined();
        await approve(); expect(current.claudeCalls()).toHaveLength(index + 1);
        await current.engine.checkAgain(recoveryRequest(current.engine, "verify")); await current.engine.settled();
      }
      expect(current.engine.record.completedAt).toBeDefined(); expect(current.claudeCalls()).toHaveLength(3);
    } finally { off(); }
  });
  it("implements two appended repair rounds including split children before the clean test audit", { timeout: 120_000 }, async () => {
    const firstRepair=landingSession(`${directory}/value.mjs`,files["value.mjs"]);
    firstRepair.actions.splice(1,0,{split:[{id:"2a",slug:"first",title:"First repair",closed:true,criteria:"AC-PROOF-01"},{id:"2b",slug:"second",title:"Second repair",criteria:"AC-PROOF-01"}]});
    const h = await fixture([auditSession({ gap: true }), auditSession({ gap: true }), auditSession(), auditSession()], [firstRepair,landingSession(`${directory}/value.mjs`, files["value.mjs"]), landingSession(`${directory}/value.mjs`, files["value.mjs"]), pullRequestSession()]);
    const phasesListed = new Set<string>();
    h.engine.onChange(() => { for (const row of buildSnapshot(h.engine).plan!.sections[1]!.rows) phasesListed.add(row.title); });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities.map(a => [a.kind, a.round])).toEqual([["delivery_audit", 1], ["delivery_audit", 2], ["delivery_audit", 3], ["test_audit", 1]]);
    expect(buildSnapshot(h.engine).activities!.map(a => a.title)).toEqual(["Return value", "Delivery audit", "Repair value", "First repair", "Second repair", "Delivery audit", "Repair value", "Delivery audit", "Test audit", "Final pull request"]);
    // Each phase an audit added stands under that audit, a split one as its sub-phases, and Phases stays complete (Kiln Follow Your Run UI AC-PLAN-04).
    const { plan, journey } = buildSnapshot(h.engine);
    expect(plan!.sections.map(part => part.rows.map(row => row.title))).toEqual([["Requirements"], ["Return value"],
      ["Delivery audit, loop 1", "First repair", "Second repair", "Delivery audit, loop 2", "Repair value", "Delivery audit, loop 3", "Test audit, loop 1"], expect.any(Array)]);
    expect(plan!.sections.map(part => part.done)).toEqual([true, true, true, false]);
    // The bar's furthest position is saved with the run, and drawing never writes it (AC-JOURNEY-03).
    expect(h.engine.record.journey!.furthest).toBeGreaterThanOrEqual(0.75);
    expect(journey!.fill).toBeGreaterThanOrEqual(h.engine.record.journey!.furthest);
    const saved = h.engine.record.journey!.furthest;
    h.engine.noteJourney(0.97);
    expect(buildSnapshot(h.engine).journey!.fill).toBe(0.97);
    expect(h.engine.record.journey!.furthest).toBe(saved);
    // Each part over says how long it ran, one built before Kiln only that: the one phase was closed before Start (AC-JOURNEY-02).
    expect(journey!.parts.slice(0, 3)).toMatchObject([{ words: "Done before Kiln" }, { words: "Done before Kiln" }, { words: "Done", runningMs: expect.any(Number) }]);
    expect(journey!.parts[1]!.runningMs).toBeUndefined();
    expect(phasesListed).toEqual(new Set(["Return value"]));
    expect(readFileSync(join(h.engine.worktreePath, directory, "phase-1-value.md"), "utf8")).toBe(files["phase-1-value.md"]);
    expect(h.events.flatMap(e=>e.kind==="audit"&&e.event==="started"?[`${e.title} · ${e.line}`]:e.kind==="phase"&&e.event==="started"?[`Phase ${e.phaseId}`]:[])).toEqual(["Delivery audit · Loop 1 · max 4","Phase 2","Phase 2b","Delivery audit · Loop 2 · max 4","Phase 3","Delivery audit · Loop 3 · max 4","Test audit · Loop 1 · max 4"]);
  // Eight real process sessions plus Git/audit handoffs have a whole-workflow budget.
  });
  it("builds an added phase while a person settles what the audit listed, then hands the item to the next audit (AC-NEUTRAL-03)", { timeout: 120_000 }, async () => {
    const decision = "AC-PROOF-01 names a file the design kept.";
    const h = await fixture([auditSession({ gap: true, decision }), auditSession({ blocked: true, relist: true })], [landingSession(`${directory}/value.mjs`, files["value.mjs"]), pullRequestSession()]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.events.flatMap(e => e.kind === "audit" && e.event === "started" ? [`${e.title} · ${e.line}`] : e.kind === "phase" && e.event === "started" ? [`Phase ${e.phaseId}`] : [])).toEqual(["Delivery audit · Loop 1 · max 4", "Phase 2", "Delivery audit · Loop 2 · max 4"]);
    const rows = buildSnapshot(h.engine).activities!.filter(row => row.kind === "delivery_audit");
    expect(rows[0]).toMatchObject({ state: "done", audit: { outcome: "completion_phases", blockers: [`${decision} Decide it before the next audit.`], personItems: { count: 1, waiting: true } } });
    expect(rows[1]!.state).toBe("needs_you");
    expect(h.claudeCalls().findLast(c => c.prompt.startsWith("Run Delivery audit"))!.prompt).toContain(`- item-1 (other; listed by Delivery audit loop 1): ${decision} Decide it before the next audit.`);
  });
  it("launches each delivery audit round and the test audit on this PRD's changed Audits choice, the repair phase on its tier's, and the pull request on its own row's (Kiln Phase Model Tiers AC-OTHER-01; Kiln Model Modes AC-ROW-01)", { timeout: 120_000 }, async () => {
    const h = await fixture([auditSession({ gap: true }), auditSession(), auditSession()], [landingSession(`${directory}/value.mjs`, files["value.mjs"]), pullRequestSession()]);
    // Audits' Model defaults first choice is Claude Code · Opus · high; this PRD changes it before Start.
    expect(await h.engine.changeModel("audits", { agentId: "claude_code", model: "sonnet", effort: "low" })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities.map(a => [a.kind, a.round])).toEqual([["delivery_audit", 1], ["delivery_audit", 2], ["test_audit", 1]]);
    const flag = (args: string[], name: string) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
    // The final pull request session's prompt is the one that opens each pull request's description with Kiln's block.
    const label = (prompt: string) => /^Run (Delivery audit|Test audit)/.exec(prompt)?.[1] ?? (prompt.includes("Open each pull request's description with the block below") ? "Final pull request" : "Phase");
    // Every session launched new on the stand-in claude (Claude Code), with its own model and effort.
    expect(h.claudeCalls().map(c => [label(c.prompt), c.args.includes("--resume"), flag(c.args, "--model"), flag(c.args, "--effort")])).toEqual([
      ["Delivery audit", false, "sonnet", "low"],
      // The repair phase the first round added is Not rated: Standard's Claude Code · Opus · medium, not the Audits choice.
      ["Phase", false, "opus", "medium"],
      ["Delivery audit", false, "sonnet", "low"],
      ["Test audit", false, "sonnet", "low"],
      // The pull request session no longer runs on the Audits choice: the Pull request row's Claude Code · Opus · high (Kiln Preflight and Pull Request Models AC-SPLIT-01).
      ["Final pull request", false, "opus", "high"],
    ]);
  });
  it("carries a test audit's item through its repair to the next delivery audit, which must settle it, and names it in the final pull request (AC-NEUTRAL-03)", { timeout: 120_000 }, async () => {
    const decision = "AC-PROOF-01's export name differs from the design.";
    const h = await fixture([auditSession(), auditSession({ gap: true, decision, directFix: true }), auditSession({ settle: "A person kept the design's name." }), auditSession()], [landingSession(`${directory}/value.mjs`, files["value.mjs"]), pullRequestSession()]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities.map(a => [a.kind, a.round])).toEqual([["delivery_audit", 1], ["test_audit", 1], ["delivery_audit", 2], ["test_audit", 2]]);
    const calls = h.claudeCalls(); const audits = calls.filter(c => /^Run (Delivery|Test) audit/.test(c.prompt));
    expect(audits[2]!.prompt).toContain(`- item-1 (other; listed by Test audit loop 1): ${decision} Decide it before the next audit.`);
    expect(audits[3]!.prompt).toContain("Items earlier audits left for a person (outstanding):\nNone.");
    const rows = buildSnapshot(h.engine).activities!.filter(row => row.audit);
    expect(rows.find(row => row.kind === "test_audit")!.audit!.personItems).toEqual({ count: 1, waiting: false });
    expect(rows.filter(row => row.kind === "delivery_audit")[1]!.audit!.settledItems).toEqual([`${decision} Listed by Test audit loop 1, settled by Delivery audit loop 2: A person kept the design's name.`]);
    const pr = calls.at(-1)!.prompt;
    // The block each description opens with (Kiln Deliver When Audit Loops Run Out AC-ITEM-03): nothing is left For you, so only Settled during the build.
    expect(pr).toContain("Open each pull request's description with the block below, word for word");
    expect(pr).toContain("## Settled during the build\n\n");
    expect(pr).not.toContain("## For you");
    expect(pr).toContain(`- ${decision} Listed by Test audit loop 1, settled by Delivery audit loop 2: A person kept the design's name.`);
  });
  it("continues test-only work in a fresh conversation in the same round and retains both immutable records", { timeout: 120_000 }, async () => {
    const h = await fixture([auditSession(), auditSession({ continueTest: true }), auditSession()]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    const activities = h.engine.record.completionAudits!.activities;
    expect(activities.map(a => [a.kind, a.round, a.continuationIndex])).toEqual([["delivery_audit",1,1],["test_audit",1,1],["test_audit",1,2]]);
    expect(new Set(activities.flatMap(a => a.sessionIds)).size).toBe(3);
    expect(activities.every(a => a.acceptedResult && h.engine.record.phases[auditKey(a)]?.doneAt)).toBe(true);
    expect(h.claudeCalls()[2]!.prompt).toContain('Test work remains for another session.');
    expect(buildSnapshot(h.engine).activities!.filter(a => a.kind === "test_audit").map(a => [a.title, a.file])).toEqual([["Test audit", "Loop 1 · max 4"], ["Fixing tests", "From test audit loop 1 · session 1"]]);
    expect(h.events.filter(e => e.kind === "audit" && e.event === "started").at(-1)).toMatchObject({ title: "Fixing tests", line: "From test audit loop 1 · session 1" });
    const again = h.reopenFromDisk(); await again.refreshAgents(); expect((await again.decide()).kind).toBe("complete");
    expect(h.claudeCalls()).toHaveLength(4);
  // Four sessions include full test-audit red/restore evidence and real Git work.
  });

  it.each([undefined, "Reworded missing assertion, with no changed evidence."])("stops unfinished test work without substantive progress (%s)", async findingText => {
    const h = await fixture([auditSession(), auditSession({ continueTest: true }), auditSession({ continueTest: true, testChange: false, findingText })]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const activities = h.engine.record.completionAudits!.activities; const last = activities.at(-1)!;
    expect(activities.map(a => a.continuationIndex)).toEqual([1,1,2]);
    expect(last.acceptedResult).toBeUndefined(); expect(h.engine.record.completedAt).toBeUndefined();
    expect(h.engine.record.phases[auditKey(last)]!.stop!.checks.flatMap(c => c.facts).join(" ")).toContain("Test continuation made no progress");
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled(); expect(h.claudeCalls()).toHaveLength(3);
  });

  it.each(["completion phase", "direct fix"])("returns a test-discovered %s through delivery and whole-test reassessment", { timeout: 120_000 }, async mode => {
    const h = await fixture([auditSession(), auditSession(mode === "direct fix" ? { directFix: true } : { gap: true }), auditSession(), auditSession()], mode === "direct fix" ? [pullRequestSession()] : [landingSession(`${directory}/value.mjs`, files["value.mjs"]), pullRequestSession()]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities.map(a => [a.kind,a.round])).toEqual([["delivery_audit",1],["test_audit",1],["delivery_audit",2],["test_audit",2]]);
    const calls = h.claudeCalls(); const lastTest = calls.findLast(c => c.prompt.startsWith("Run Test audit"))!;
    expect(lastTest.prompt).toContain('"kind": "test_audit"');
    expect(lastTest.prompt).toContain('"kind": "delivery_audit"');
    expect(readFileSync(join(h.engine.worktreePath,directory,"phase-1-value.md"),"utf8")).toBe(files["phase-1-value.md"]);
    expect(buildSnapshot(h.engine).feature.phasesTotal).toBe(mode === "direct fix" ? 1 : 2);
  });

  it("persists the pending continuation across a boundary pause and restart without a duplicate activity, named as test fixes throughout (Kiln Follow Your Run UI AC-JOURNEY-02, AC-JOURNEY-03)", { timeout: 120_000 }, async () => {
    const h = await fixture([auditSession(),auditSession({ continueTest:true }),auditSession()]); let requested=false;
    const off=h.engine.onChange(()=>{if(!requested&&h.engine.current?.session?.kind==="test_audit"){requested=true;h.engine.pause();}});
    // From the moment the test audit is over, the bar and the plan name the session that goes on with it, and its loop, before Kiln has made it too.
    const said = new Set<string>();
    const reading = (engine: typeof h.engine) => { const { journey, plan } = buildSnapshot(engine); const row = plan!.sections[2]!.rows.at(-1)!; return `${journey!.parts[2]!.words}: ${row.title}, ${row.line}`; };
    const listen = (engine: typeof h.engine) => engine.onChange(() => { const [, test, fixes] = engine.record.completionAudits?.activities ?? []; if (test && engine.record.phases[auditKey(test)]?.doneAt && !(fixes && engine.record.phases[auditKey(fixes)]?.doneAt)) said.add(`${fixes ? "made" : "to come"} · ${reading(engine)}`); });
    const quiet = listen(h.engine);
    await h.engine.start({refinementConfirmed:true});await h.engine.settled();off();quiet();
    const pending=h.engine.record.completionAudits!.activities.at(-1)!;
    expect(pending).toMatchObject({kind:"test_audit",round:1,continuationIndex:2,sessionIds:[]});
    expect(h.engine.record.nextActivityKey).toBe(auditKey(pending));expect(h.claudeCalls()).toHaveLength(2);
    const port=Number(new URL(server!.address).port);await server!.close();const again=h.reopenFromDisk();await again.refreshAgents();
    server=await startLocalServer({engine:again,port,folderName:"proof",featureName:"Audit value",token:again.record.token});
    const unheard = listen(again);
    expect((await again.decide()).kind).toBe("paused");await again.start();await again.settled();unheard();
    expect([...said]).toEqual(["to come", "made"].map(when => `${when} · Fixing tests: Fixing tests, From test audit loop 1 · session 1`));
    expect(again.record.completedAt,JSON.stringify(again.record.phases)).toBeTruthy();expect(again.record.completionAudits!.activities).toHaveLength(3);
    expect(again.record.completionAudits!.activities.at(-1)!.activityId).toBe(pending.activityId);
  });

  it("shows and opens the fresh test continuation in the real browser", { timeout: 120_000 }, async () => {
    const h=await fixture();const marker=join(h.sandbox.root,"test-continuation-ready");
    writeFileSync(h.scenarioPath,JSON.stringify({sessions:[pullRequestSession()],auditSessions:[auditSession(),auditSession({continueTest:true}),auditSession({beforeSubmitFile:marker})]}));
    const chrome=await launchChrome();
    try {
      // The marker follows three real audit turns and their committed/pushed reports.
      await h.engine.start({refinementConfirmed:true});await waitFor(()=>existsSync(marker), 60_000);
      const activity=h.engine.record.completionAudits!.activities.at(-1)!;const key=auditKey(activity);
      expect(activity).toMatchObject({round:1,continuationIndex:2});
      const page=await chrome.open(server!.address);await page.waitFor(`document.body.innerText.includes('From test audit loop 1 · session 1')`);
      expect(await page.evaluate(`document.querySelector('li[data-plan-row="${key}"]').innerText`)).toMatch(/^FT\nFixing tests\nFrom test audit loop 1 · session 1/);
      await page.evaluate(`document.querySelector('li[data-plan-row="${key}"] a').click()`);
      await page.waitFor(`document.body.innerText.includes('From test audit loop 1 · session 1') && document.querySelector('[data-pause-choice=after]')?.textContent.trim() === 'Pause after this audit'`);
      expect(await page.evaluate(`document.body.innerText`)).not.toContain("Phase audit-");
      writeFileSync(marker,"continue");await h.engine.settled();expect(h.engine.record.completedAt).toBeTruthy();
      await page.evaluate(`location.href=${JSON.stringify(server!.address)}`);await page.waitFor(`/^Merge #\\d+$/.test(document.querySelector('[data-beside] .next')?.textContent)`);
      await page.evaluate(`document.querySelector('li[data-plan-row="${key}"] a').click()`);await page.waitFor(`document.body.innerText.includes('Outcome: nothing left')`);
      expect(page.problems).toEqual([]);
    } finally {writeFileSync(marker,"continue");await chrome.close();}
  });

  it.each(["open PR", "already merged"])("keeps existing %s evidence behind audits at startup, Check again and Resume", async existing => {
    // An open pull request gets this run's block from a pull request session before the run completes (Kiln Deliver When Audit Loops Run Out AC-LEFT-01).
    const h=await fixture([auditSession({noReport:true}),auditSession(),auditSession()],[{actions:[{result:"Edited #7's description."},{exit:0}]}]);
    const branch=h.engine.record.settings.featureBranch;
    if(existing==="open PR")h.setPulls([{repo:"acme/acme-shop",number:7,title:"Existing review",url:"https://github.com/acme/acme-shop/pull/7",headRefName:branch,baseRefName:"develop",isDraft:false,isCrossRepository:false,additions:1,deletions:0,commits:[]}]);
    let integrated="";
    const off=h.engine.onChange(()=>{
      if(existing!=="already merged"||!h.engine.record.setupCompletedAt)return;
      const sha=git(h.sandbox,h.engine.worktreePath,"rev-parse","HEAD").trim();
      if(sha!==integrated){git(h.sandbox,h.engine.worktreePath,"push","origin",`${branch}:develop`);integrated=sha;}
    });
    try {
      await h.engine.start({refinementConfirmed:true});await h.engine.settled();
      expect(h.engine.record.completedAt).toBeUndefined();expect(h.claudeCalls()).toHaveLength(1);
      expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ok:true});await h.engine.settled();
      expect(h.engine.record.completedAt).toBeUndefined();expect(h.claudeCalls()).toHaveLength(1);
      expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ok:true});await h.engine.settled();
      expect(h.engine.record.completedAt,JSON.stringify(h.engine.record.phases)).toBeTruthy();
      expect(h.engine.record.completionAudits!.activities.map(a=>a.kind)).toEqual(["delivery_audit","test_audit"]);
      const finals=existing==="open PR"?1:0;
      expect(h.claudeCalls()).toHaveLength(3+finals);expect(h.claudeCalls().filter(c=>c.prompt.includes("Open one pull request"))).toHaveLength(finals);
      if(existing==="open PR")expect(h.engine.record.pullRequests?.[0]?.number).toBe(7);
    } finally {off();}
  });

  it("stops a normal audit exit without a report and keeps its identity for Check again", async () => {
    const h = await fixture([auditSession({ noReport: true })]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const activity = h.engine.record.completionAudits!.activities[0]!; const key = auditKey(activity);
    expect(h.engine.stoppedPhaseKey()).toBe(key); expect(h.engine.record.phases[key]!.stop!.checks.some(c => c.name === "Audit result recorded" && !c.passed && c.facts[0]!.startsWith("No audit report at "))).toBe(true);
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(1); expect(h.engine.record.completionAudits!.activities).toHaveLength(1); expect(h.engine.record.completedAt).toBeUndefined();
    // Resume must tell the agent what Check again found, since that session never saw the refusal.
    expect(h.engine.auditRecoveryTask(key, h.engine.worktreePath)?.lastRefusal?.text).toMatch(/^missing_evidence: No audit report at /);
  });
  it("resumes a refused audit with Kiln's latest check and no reply (AC-RUN-02)", { timeout: 120_000 }, async () => {
    const h = await fixture([auditSession({ noReport: true }), auditSession()]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true }); await h.engine.settled();
    const prompt = h.claudeCalls()[1]!.prompt;
    expect(prompt).toContain("did not accept it: missing_evidence: No audit report at ");
    expect(prompt).toContain("Carry on with the assigned Delivery audit");
  });
  it("recovers a committed report without submission and pauses at the audit boundary", { timeout: 120_000 }, async () => {
    const h = await fixture([auditSession({ skipSubmit: true })]);
    let requested = false;
    const off = h.engine.onChange(() => { if (!requested && h.engine.current?.session?.kind === "delivery_audit") { requested = true; h.engine.pause(); } });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); off();
    expect(h.engine.record.pause.activeSince).toBeTruthy(); expect(h.claudeCalls()).toHaveLength(1);
    const activity = h.engine.record.completionAudits!.activities[0]!; expect(activity.acceptedResult).toBeTruthy();
    expect(h.engine.record.phases[auditKey(activity)]!.doneAt).toBeTruthy();
    await h.engine.start(); await h.engine.settled(); expect(h.engine.record.completedAt).toBeTruthy(); expect(h.claudeCalls()).toHaveLength(3);
  });

  // The complete browser workflow spans both audits, a pause/restart and the final PR.
  it("shows audit rows and findings in the real browser, with pause and immediate continuation", { timeout: 120_000 }, async () => {
    const h = await fixture(); const marker = join(h.sandbox.root, "audit-ready");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [auditSession({ beforeSubmitFile: marker })] }));
    const chrome = await launchChrome();
    try {
      await h.engine.start({ refinementConfirmed: true }); await waitFor(() => existsSync(marker));
      const page = await chrome.open(server!.address);
      await page.waitFor(`!!document.querySelector('[data-work-card=running] [data-pause]')`);
      const key = auditKey(h.engine.record.completionAudits!.activities[0]!);
      expect(await page.evaluate(`document.querySelector('li[data-plan-row="${key}"]').innerText`)).toContain("Delivery audit");
      await page.evaluate(`document.querySelector('li[data-plan-row="${key}"] a').click()`);
      await page.waitFor(`document.body.innerText.includes('Loop 1 · max 4')`);
      expect(await page.evaluate(`document.body.innerText`)).not.toContain("Phase audit-");
      await page.click('[data-pause-choice=after]');
      await waitFor(() => !!h.engine.record.pause.requestedAt);
      writeFileSync(marker, "continue"); await h.engine.settled();
      expect(h.engine.record.pause.activeSince).toBeTruthy();
      await h.engine.start(); await h.engine.settled();
      await page.evaluate(`location.href=${JSON.stringify(server!.address)}`);
      // The pull request is open, so the delivery waits to merge (Kiln After Delivery AC-WAIT-01).
      await page.waitFor(`document.body.innerText.includes('Test audit') && document.body.innerText.includes('New phases: Kiln can check for them once #218 has merged into develop.')`);
      expect(await page.evaluate(`document.querySelector('a[href="${h.engine.record.pullRequests![0]!.url}"]')?.href`)).toBe(h.engine.record.pullRequests![0]!.url);
      await page.evaluate(`document.querySelector('li[data-plan-row="${key}"] a').click()`);
      await page.waitFor(`document.body.innerText.includes('Outcome: nothing left')`);
      expect(await page.evaluate(`document.body.innerText`)).toContain("Fixture audit found nothing left.");
      expect(page.problems).toEqual([]);
    } finally { writeFileSync(marker, "continue"); await chrome.close(); }
  });

  it("executes persisted upgrades: preserves historical completion and audits unfinished old records", async () => {
    const h = await fixture([auditSession({ noReport: true })]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const timestamp = "2026-10-01T12:00:00Z";
    const old = structuredClone(h.engine.record); old.schemaVersion = 5; old.completedAt = timestamp; old.phases = {};
    delete old.completionAudits; delete old.activities; delete old.nextActivityKey;
    writeFileSync(join(h.stateDirectory,"prd.json"), JSON.stringify(old));
    const historical = h.reopenFromDisk(); await historical.refreshAgents();
    expect((await historical.decide()).kind).toBe("complete");
    expect(historical.record.completedAt).toBe(timestamp); expect(historical.record.completionAudits!.policy).toBe("legacy_complete");
    expect(buildSnapshot(historical).auditHistoryUnavailable).toBe(true);
    expect(buildSnapshot(historical).activities!.some(row => row.kind?.endsWith("audit"))).toBe(false);
    expect(h.claudeCalls()).toHaveLength(1);
    // An unfinished saved execution is migrated and driven, not a fresh unrelated record.
    delete old.completedAt; writeFileSync(join(h.stateDirectory,"prd.json"), JSON.stringify(old));
    const port=Number(new URL(server!.address).port); await server!.close();
    const unfinished=h.reopenFromDisk(); await unfinished.refreshAgents();
    server=await startLocalServer({engine:unfinished,port,folderName:"proof",featureName:"Audit value",token:unfinished.record.token});
    expect(unfinished.record.completionAudits!.policy).toBe("required");
    expect((await unfinished.decide()).kind).toBe("start_audit"); await unfinished.continue();
    await reviewContinuationSpending(unfinished);
    expect(unfinished.record.completedAt).toBeTruthy();
    expect(unfinished.record.completionAudits!.activities.map(a=>a.kind)).toEqual(["delivery_audit","test_audit"]);
  });

  it("accepts a committed report after interruption without resuming or duplicating its provider session", async () => {
    const h = await fixture(); const marker = join(h.sandbox.root, "crash-before-submit");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [auditSession({ beforeSubmitFile: marker, skipSubmit: true })] }));
    await h.engine.start({ refinementConfirmed: true }); await waitFor(() => existsSync(marker));
    const port = Number(new URL(server!.address).port);
    const original = h.engine.record.completionAudits!.activities[0]!;
    await h.engine.stop("sigint"); writeFileSync(marker, "continue");
    await server!.close(); server = undefined;
    const again = h.reopenFromDisk(); await again.refreshAgents();
    server = await startLocalServer({ engine: again, port, folderName: "proof", featureName: "Audit value", token: again.record.token });
    const decision = await again.decide();
    expect(decision.kind).toBe("start_audit");
    // The terminal's restart line names the audit by its loop, never its round (Kiln After Delivery AC-AUDIT-01).
    expect(formatDecisionLine(decision, again, terminalColors({}, {}))).toMatch(/Starting (delivery|test) audit loop 1\./);
    expect(again.record.completionAudits!.activities[0]!.sessionIds).toEqual(original.sessionIds);
    expect(again.record.completionAudits!.activities[0]!.acceptedResult).toBeTruthy();
    await again.continue(); expect(again.record.completedAt).toBeTruthy();
    expect(h.claudeCalls()).toHaveLength(3);
  });

  it("requires fresh audits when development reconciliation reopens a historical completion (AC-RUN-06)", async () => {
    const h = await fixture([auditSession({ noReport: true }), auditSession({ noReport: true })]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    git(h.sandbox, h.engine.worktreePath, "push", "-u", "origin", h.engine.record.settings.featureBranch);
    const historicalAt = "2026-10-01T12:00:00Z";
    const old = structuredClone(h.engine.record);
    old.schemaVersion = 5; old.completedAt = historicalAt;
    // The historical run delivered phase 1 in a Kiln session, so its development evidence is owed (AC-DEV-03).
    old.phases = { "1": { sessionIds: ["historical-phase-session"], finishedByPerson: false, repositories: {} } };
    delete old.completionAudits; delete old.activities; delete old.nextActivityKey;
    old.developmentAuthorization = { revision: 1, enabled: true, grants: [{ target: { repository: "github.com/acme/acme-shop", baseBranch: "develop", environment: "audit-fixture-dev" }, confirmedAt: historicalAt, source: "start" }] };
    writeFileSync(join(h.stateDirectory, "prd.json"), JSON.stringify(old));
    const port = Number(new URL(server!.address).port); await server!.close();
    const again = h.reopenFromDisk(); await again.refreshAgents();
    server = await startLocalServer({ engine: again, port, folderName: "proof", featureName: "Audit value", token: again.record.token });
    expect(again.record.completionAudits!.policy).toBe("legacy_complete");
    expect(await again.decide()).toMatchObject({ kind: "needs_you", phaseKey: "1" });
    expect(again.currentlyComplete).toBe(false);
    expect(again.record.completedAt).toBe(historicalAt);
    expect(again.record.completionAudits!.policy).toBe("required");
    expect(JSON.parse(readFileSync(join(h.stateDirectory, "prd.json"), "utf8")).completionAudits.policy).toBe("required");
    const context: DeliveryContext = { record: again.record, stateDirectory: h.stateDirectory, prdWorktree: again.worktreePath, prdDirectory: directory, git: { git: h.tools.git, env: h.env }, gh: h.tools.gh, env: h.env, phaseId: "1", now: () => new Date().toISOString(), commands: async () => [] };
    expect(await again.deliveryCommand("assessment", { executionId: again.record.executionId, revision: again.record.developmentDelivery!.revision, phaseId: "1", ...ownerDocuments(context, { kind: "phase", phaseId: "1" }), required: false, criteria: ["AC-PROOF-01"], reason: "The fixture's original phase needs no development deployment.", checkpoints: [] })).toMatchObject({ ok: true });
    await again.checkAgain(recoveryRequest(again, "verify")); await again.settled();
    await reviewContinuationSpending(again);
    expect(again.record.completionAudits!.activities.map(activity => activity.kind), JSON.stringify(buildSnapshot(again).needsYou?.checks)).toEqual(["delivery_audit"]);
    const audit = again.record.completionAudits!.activities[0]!;
    expect(again.stoppedPhaseKey()).toBe(auditKey(audit));
    expect(again.currentlyComplete).toBe(false);
    expect(h.claudeCalls()).toHaveLength(2);
    expect(h.claudeCalls().at(-1)!.prompt).toContain("Run Delivery audit");
    expect(again.record.completedAt).toBe(historicalAt);
  });

  it("resumes usage-limited audit work in its original activity and conversation with current task and user note", async () => {
    const h = await fixture([{ actions: [{ skill: "delivery-audit" }, { refuse: { rateLimitType: "five_hour" } }] }, auditSession()]);
    expect(await h.engine.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const original = h.engine.record.completionAudits!.activities[0]!; const key = auditKey(original);
    expect(h.engine.record.phases[key]!.stop?.limit).toBeTruthy();
    expect(await h.engine.resume({ ...recoveryRequest(h.engine), note: "Check the value before continuing." })).toMatchObject({ ok: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities[0]!.activityId).toBe(original.activityId);
    const calls = h.claudeCalls(); expect(calls[1]!.args).toContain("--resume"); expect(calls[1]!.args).toContain(original.sessionIds[0]);
    expect(calls[1]!.prompt.indexOf("Check the value")).toBeLessThan(calls[1]!.prompt.indexOf("Carry on with the assigned Delivery audit"));
    expect(calls[1]!.prompt).toContain(original.reportPath);
  });

  it.each(["automatic", "Resume now"])("recovers the recorded weekly refusal through %s after switching accounts, with no reply required", { timeout: 120_000 }, async mode => {
    const started = Date.now();
    const now = () => new Date(Date.parse("2026-10-26T09:30:00Z") + Date.now() - started);
    const claude = new ScriptedClaude(now);
    const full = signedIn([usageRow("weekly_all", 100, "2026-10-28T12:00:00Z")]);
    claude.queue(full, full, full);
    const h = await fixture([{ actions: [{ skill: "delivery-audit" }, { replay: "usage-limit/weekly-refusal-with-subagents.jsonl" }, { exit: 1 }] }, auditSession(), auditSession()], [pullRequestSession()], files, { claude, now });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const original = h.engine.record.completionAudits!.activities[0]!;
    const key = auditKey(original);
    expect(h.engine.waitingPhaseKey()).toBe(key);
    claude.deliver(full);
    await waitFor(() => buildSnapshot(h.engine).waiting?.limit.account?.percent === 100);
    expect(buildSnapshot(h.engine).waiting?.limit).toMatchObject({ label: "Weekly", resetsAt: "2026-10-28T12:00:00.000Z" });
    expect(h.claudeCalls()).toHaveLength(1);
    const fresh = signedIn([usageRow("weekly_all", 5)], { email: "fresh@example.test", orgId: "org-fresh" });
    const chrome = await launchChrome();
    try {
      const page = await chrome.open(server!.address, { clock: Date.parse("2026-10-26T09:30:00Z"), timeZone: "America/New_York" });
      await page.waitFor(`document.body.innerText.includes('Claude Code’s weekly usage limit is used up.')`);
      const words = await page.evaluate<string>("document.body.innerText");
      // Which limit, when it resets and that the audit then goes on by itself (Kiln Follow Your Run UI AC-STOP-04).
      expect(words).toContain("It carries on by itself Wed 8:00 AM, in 2d 2h, when the limit resets.");
      expect(words).not.toContain("Check again");
      expect(words).not.toContain("Phase audit-");
      if (process.env.KILN_SCREENSHOTS) {
        mkdirSync(process.env.KILN_SCREENSHOTS, { recursive: true });
        writeFileSync(join(process.env.KILN_SCREENSHOTS, `weekly-limit-${mode === "automatic" ? "automatic" : "manual"}.png`), await page.screenshot());
      }
      await reviewSwitchedClaudeAccount(h.engine, h.env, fresh);
      claude.queue(...Array.from({ length: 8 }, () => fresh));
      if (mode === "automatic") await claude.refreshAccount();
      else {
        const resumeButton = `[...document.querySelectorAll('button')].find(b => b.textContent.includes('Resume now') && !b.disabled)`;
        await page.waitFor(`Boolean(${resumeButton})`);
        await page.evaluate(`${resumeButton}.click()`);
      }
      // Recovery still completes the remaining audits and final pull request.
      await waitFor(() => !!h.engine.record.completedAt, 60_000); await h.engine.settled();
      const calls = h.claudeCalls();
      expect(calls[1]!.args).toContain("--resume");
      expect(calls[1]!.args).toContain(original.sessionIds[0]);
      expect(calls[1]!.prompt).toContain("the weekly usage limit");
      expect(calls[1]!.prompt).toContain("Carry on with the assigned Delivery audit");
      expect(calls[1]!.prompt).toContain("commit and push everything, then resubmit");
      expect(h.engine.latestSession(key)!.runs[1]).toMatchObject({ cause: mode === "automatic" ? "limit_resume" : "person_resume", account: { email: "fresh@example.test" } });
      expect(h.engine.record.completionAudits!.activities.filter(a => a.kind === "delivery_audit")).toHaveLength(1);
      expect(page.problems).toEqual([]);
    } finally { await chrome.close(); }
  });

  it("automatically reaudits material finalization changes and reuses the existing final pull request", { timeout: 120_000 }, async () => {
    const final = pullRequestSession(); final.actions.unshift({ write: { path: `${directory}/value.mjs`, content: files["value.mjs"] + "// Finalization changed tracked implementation.\n" } }, { commit: "fix(value): retain final source update" }, { push: true });
    // The reaudits change this run's Closing audits, so a second pull request session writes the new block into the same pull request (AC-LEFT-01).
    const h = await fixture(undefined, [final, { actions: [{ result: "Edited #218's description." }, { exit: 0 }] }]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities.map(a => [a.kind, a.round])).toEqual([["delivery_audit",1],["test_audit",1],["delivery_audit",2],["test_audit",2]]);
    const finals = h.claudeCalls().filter(c => c.prompt.includes("Open one pull request"));
    expect(finals).toHaveLength(2);
    expect(finals[1]!.prompt).toContain("Delivery audit: 2 loops (max 4). Test audit: 2 loops (max 4).");
    expect(h.engine.record.pullRequests).toHaveLength(1);
  });

  it("retains affected criteria and required action for a valid blocked audit report", async () => {
    const h = await fixture([auditSession({ blocked: true })]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const snapshot = buildSnapshot(h.engine); const activity = snapshot.activities!.find(row => row.kind === "delivery_audit")!;
    expect(activity.state).toBe("needs_you"); expect(activity.audit!.outcome).toBe("needs_you");
    expect(activity.audit!.criteria).toEqual([]);
    expect(activity.audit!.blockers).toEqual(["Required evidence is unavailable. Restore the named evidence."]);
    expect(snapshot.needsYou!.checks.flatMap(c => c.facts).join(" ")).toContain("Restore the named evidence.");
    // The items a person is needed for lead the stopped audit's own page (Kiln Run It Again AC-PAGE-01).
    expect(snapshot.items).toHaveLength(1); expect(snapshot.needsYou!.audit).toMatchObject({ kind: "delivery_audit", began: true });
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("shows a durable next final-delivery row when paused after the clean test audit", { timeout: 120_000 }, async () => {
    const h = await fixture(); let requested = false;
    const off = h.engine.onChange(() => { if (!requested && h.engine.current?.session?.kind === "test_audit") { requested = true; h.engine.pause(); } });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); off();
    const snapshot = buildSnapshot(h.engine);
    expect(snapshot.feature.state).toBe("paused"); expect(snapshot.activities!.at(-1)).toMatchObject({ id: "pr", state: "next", title: "Final pull request" });
    expect(h.engine.nextKeyFromRecordedPlan()).toBe("pr");
    await h.engine.start(); await h.engine.settled(); expect(h.engine.record.completedAt).toBeTruthy();
  });

  describe("one row per check on a stopped audit", () => {
    const rows = (current: Harness, name: string) => current.engine.record.phases[current.engine.stoppedPhaseKey()!]!.stop!.checks.filter(check => check.name === name);
    const names = (current: Harness) => current.engine.record.phases[current.engine.stoppedPhaseKey()!]!.stop!.checks.map(check => check.name);

    it("lists Everything committed and Pushed once when the audit ends needing a person", async () => {
      const h = await fixture([auditSession({ blocked: true })]);
      await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
      expect(names(h)).toEqual(["Audit result recorded", "Everything committed", "Pushed", "Audit work resolved"]);
    });

    it("still lists both repository checks when no report was submitted", async () => {
      const h = await fixture([auditSession({ noReport: true })]);
      await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
      expect(names(h)).toEqual(["Audit result recorded", "Everything committed", "Pushed"]);
    });

    it("still lists both repository checks when the report is refused before they are read", async () => {
      const h = await fixture([auditSession({ blocked: true })]);
      await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
      const activity = h.engine.record.completionAudits!.activities[0]!;
      writeFileSync(join(h.engine.worktreePath, activity.reportPath), "not json");
      await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
      expect(names(h)).toEqual(["Audit result recorded", "Everything committed", "Pushed"]);
      expect(rows(h, "Audit result recorded")[0]!.passed).toBe(false);
      expect(rows(h, "Everything committed")[0]!.passed).toBe(false);
      // A refused report is still there for a new session of the audit (Kiln Run It Again AC-PAGE-03).
      expect(buildSnapshot(h.engine).needsYou!.audit!.work).toMatchObject({ reportExists: true, nothingYet: false });
    });

    it("keeps a repository failure that only the later read saw", async () => {
      const h = await fixture([auditSession({ blocked: true })]);
      // Only the engine's read goes through the module export; submission's own read stays real and passes.
      const real = auditAdmission.repositoryChecks;
      const spy = vi.spyOn(auditAdmission, "repositoryChecks").mockImplementation(async context => (await real(context)).map(check => check.name === "Pushed" ? { name: check.name, passed: false, facts: ["acme-shop: current head is not pushed to its assigned branch."] } : check));
      try { await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); } finally { spy.mockRestore(); }
      expect(rows(h, "Pushed")).toMatchObject([{ passed: false, facts: ["acme-shop: current head is not pushed to its assigned branch."] }]);
    });

    it("lists the repository checks once on an already accepted audit", async () => {
      const h = await fixture([{ actions: [{ auditReport: {} }, { write: { path: "stray.txt", content: "left behind\n" } }, { result: "Audit ended." }, { exit: 0 }] }]);
      await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
      expect(h.engine.record.completionAudits!.activities[0]!.acceptedResult).toBeDefined();
      expect(names(h)).toEqual(["Audit result recorded", "Audit evidence is current", "Everything committed", "Pushed"]);
      expect(rows(h, "Everything committed")[0]!.passed).toBe(false);
    });

    it("lists the delivery check once when development delivery is on", async () => {
      const h = await fixture([auditSession({ blocked: true })]);
      await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
      const target = { repository: "github.com/acme/acme-shop", baseBranch: "develop", environment: "audit-fixture-dev" };
      expect(h.engine.authorizeDevelopmentTarget({ executionId: h.engine.record.executionId, authorizationRevision: h.engine.record.developmentAuthorization!.revision, target, confirmedNonProduction: true })).toEqual({ ok: true });
      await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
      expect(names(h).filter(name => name === "Required development delivery verified")).toHaveLength(1);
      expect(new Set(names(h)).size).toBe(names(h).length);
    });
  });

  it("rechecks an already accepted audit under its first development grant before consuming the gate", async () => {
    const h=await fixture(); let requested=false;
    const off=h.engine.onChange(()=>{if(!requested&&h.engine.current?.session?.kind==="delivery_audit"){requested=true;h.engine.pause();}});
    await h.engine.start({refinementConfirmed:true});await h.engine.settled();off();
    const audit=h.engine.record.completionAudits!.activities[0]!;const key=auditKey(audit);const accepted=audit.acceptedResult;
    const at=new Date().toISOString();h.engine.record.phases[key]!.stop={kind:"done_check",at,checkedAt:at,checks:[]};writePrdRecord(h.stateDirectory,h.engine.record);
    const target={repository:"github.com/acme/acme-shop",baseBranch:"develop",environment:"audit-fixture-dev"};
    expect(h.engine.authorizeDevelopmentTarget({executionId:h.engine.record.executionId,authorizationRevision:h.engine.record.developmentAuthorization!.revision,target,confirmedNonProduction:true})).toEqual({ok:true});
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify"));await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe(key);expect(h.engine.record.phases[key]!.stop!.checks.some(c=>c.name==="Required development delivery verified"&&!c.passed)).toBe(true);
    expect(buildSnapshot(h.engine).needsYou!.resumePrompt).toContain("audit-fixture-dev");
    const context:DeliveryContext={record:h.engine.record,stateDirectory:h.stateDirectory,prdWorktree:h.engine.worktreePath,prdDirectory:directory,git:{git:h.tools.git,env:h.env},gh:h.tools.gh,env:h.env,owner:{kind:"audit",activityId:audit.activityId},now:()=>new Date().toISOString(),commands:async()=>[]};
    for(const item of h.engine.deliveryStatus().activationRecovery!){
      expect(item.owner).toBeDefined();const owner=item.owner!;const binding=ownerDocuments(context,owner);
      const body={executionId:h.engine.record.executionId,revision:h.engine.record.developmentDelivery!.revision,...(owner.kind==="phase"?{phaseId:owner.phaseId}:{owner}),...binding,required:false,criteria:owner.kind==="audit"?[`acme-shop:${directory}/proof-prd.md#AC-PROOF-01`]:[],reason:"The fixture needs no development delivery.",checkpoints:[]};
      expect(await h.engine.deliveryCommand("assessment",body)).toMatchObject({ok:true});
    }
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify"));await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBeUndefined();expect(h.engine.record.pause.activeSince).toBeTruthy();
    expect(audit.acceptedResult).toBe(accepted);expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.record.completionAudits!.activities[0]!.sessionIds).toEqual(audit.sessionIds);
  });

  it("keeps an allocated audit with no session through readiness refusal and Check again", async () => {
    const h=await fixture();let changed=false;
    const off=h.engine.onChange(()=>{if(!changed&&h.engine.record.completionAudits!.activities.length){changed=true;h.engine.record.settings.modelChoices.audits={agentId:"claude_code",model:"unavailable-model",effort:"high"};h.engine.modelChoicesChanged();}});
    await h.engine.start({refinementConfirmed:true});await h.engine.settled();off();
    const audit=h.engine.record.completionAudits!.activities[0]!;const key=auditKey(audit);
    expect(h.engine.record.phases[key]!.stop!.kind).toBe("selection");expect(audit.sessionIds).toEqual([]);expect(h.claudeCalls()).toEqual([]);
    delete h.engine.record.settings.modelChoices.audits;h.engine.modelChoicesChanged();
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify"));await h.engine.settled();
    expect(h.engine.record.completedAt).toBeTruthy();
    expect(h.engine.record.completionAudits!.activities[0]!.activityId).toBe(audit.activityId);
    expect(h.engine.record.completionAudits!.activities).toHaveLength(2);
    expect(h.claudeCalls()).toHaveLength(3);
  });

  it("settles an upgraded active implementation with its original settings before adopting audit tasks", async () => {
    const open={...files,"phase-1-value.md":files["phase-1-value.md"].replace("**Closed:** 2026-10-24\n","")};
    const h=await fixture(undefined,[],open);const marker=join(h.sandbox.root,"active-phase");const finish=marker+"-finish";
    const first=landingSession(`${directory}/value.mjs`,files["value.mjs"]);first.actions.splice(1,0,{touch:marker},{waitForFile:finish});
    writeFileSync(h.scenarioPath,JSON.stringify({sessions:[first,landingSession(`${directory}/value.mjs`,files["value.mjs"]),pullRequestSession()]}));
    await h.engine.start({refinementConfirmed:true});await waitFor(()=>existsSync(marker));
    const original=h.engine.latestSession("1")!;
    await runPrdOn(h.engine,{agentId:"claude_code",model:"sonnet",effort:"high"},false);writePrdRecord(h.stateDirectory,h.engine.record);
    // Stopped before it is let go on, or a slow stop lets the session finish the phase.
    await h.engine.stop("sigint");writeFileSync(finish,"continue");
    const path=join(h.stateDirectory,"prd.json");const old=JSON.parse(readFileSync(path,"utf8"));old.schemaVersion=5;delete old.completionAudits;delete old.activities;delete old.nextActivityKey;writeFileSync(path,JSON.stringify(old));
    const port=Number(new URL(server!.address).port);await server!.close();const again=h.reopenFromDisk();await again.refreshAgents();
    server=await startLocalServer({engine:again,port,folderName:"proof",featureName:"Audit value",token:again.record.token});
    expect(await again.decide()).toMatchObject({kind:"resume",phaseKey:"1",sessionId:original.sessionId});
    expect(again.record.completionAudits!.activities).toEqual([]);
    await again.continue();
    expect(again.record.completedAt,JSON.stringify(again.record.phases)).toBeTruthy();
    expect(again.record.phases["1"]!.sessionIds).toEqual([original.sessionId]);
    expect(again.latestSession("1")!.model).toBe(original.model);
    expect(again.latestSession(auditKey(again.record.completionAudits!.activities[0]!))!.model).toBe("sonnet");
  });

});
