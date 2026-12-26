// Kiln Optional Implementation Steps, a loop limit of 0 (AC-ZERO-01 to 03), with real Git, scripted
// sessions writing version-2 audit reports and the packaged CLI submitting them. No paid model calls.
// 0 skips that audit: the run goes on as if it had passed, and its row stays, saying it is skipped.
import { afterEach, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { buildSnapshot } from "./snapshot.js";
import { auditLoopsText } from "../control/loop-text.js";
import type { LocalServer } from "../server/local-server.js";

let h: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); h = undefined; });
const files = {
  "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  "value.mjs": "export const value = () => 42;\n",
  "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
};
async function fixture(audits: unknown[] | ((current: Harness) => unknown[])) {
  const sessions = [pullRequestSession()];
  h = await createHarness({ folder: "proof", files, sessions, auditCycles: true });
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
  const auditSessions = typeof audits === "function" ? audits(h) : audits;
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions, auditSessions }));
  const hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
  server = hosted.server; release = hosted.release;
  return h;
}
const audit = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
const kinds = (current: Harness) => (current.engine.record.completionAudits?.activities ?? []).map(a => a.kind === "delivery_audit" ? "delivery" : "test");
const plannedAudits = (current: Harness) => current.engine.plannedChoices().map(c => c.activity).filter(a => /audit/.test(a));
const skippedRows = (current: Harness) => (buildSnapshot(current.engine).activities ?? []).filter(row => row.skippedByLimit).map(row => row.title);
/** The built `kiln` command against this run's controller (needs `dist/`). */
async function kiln(current: Harness, args: string[]) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: current.sandbox.root, env: current.env, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = ""; let stderr = ""; child.stdout.on("data", data => stdout += String(data)); child.stderr.on("data", data => stderr += String(data));
  const watchdog = setTimeout(() => child.kill("SIGKILL"), 20000);
  const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); }).finally(() => clearTimeout(watchdog));
  expect(stderr).toBe(""); expect(code, stdout).toBe(0);
  return stdout;
}

describe("a limit of 0 skips that audit (AC-ZERO-01, AC-ZERO-02, AC-ZERO-03)", () => {
  it("with both limits 0, runs no audit, goes to the pull request and keeps both rows saying skipped", { timeout: 180_000 }, async () => {
    const current = await fixture([]);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 0, testLimit: 0 } })).toEqual({ ok: true });
    // Before Start, neither audit counts toward the agents and models the run needs, and both rows say skipped (AC-ZERO-03).
    expect(plannedAudits(current)).toEqual([]);
    expect(skippedRows(current)).toEqual(["Delivery audit", "Test audit"]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual([]);
    expect(current.claudeCalls().filter(call => /^Run (Delivery|Test) audit/.test(call.prompt))).toEqual([]);
    expect(skippedRows(current)).toEqual(["Delivery audit", "Test audit"]);
    const loops = buildSnapshot(current.engine).auditLoops!;
    expect(loops).toMatchObject({ delivery: { used: 0, limit: 0, closed: true, skipped: true }, test: { used: 0, limit: 0, closed: true, skipped: true } });
    expect(auditLoopsText(loops)).toContain("skipped (max 0)");
    // The pull request's Closing audits would report both as skipped.
    expect(current.engine.deliveryBlockNow()).toContain("Delivery audit: skipped (max 0). Test audit: skipped (max 0).");
    // The finished run's loops in kiln status, text and JSON, say both were skipped in place of a count (AC-ZERO-03).
    const target = join(current.repository, "docs/prds/proof");
    const json = JSON.parse(await kiln(current, ["status", target, "--json"])) as { delivered: { loops: unknown }; audit_loops: unknown; plan_models: { title: string; skipped_by_limit?: boolean }[] };
    expect(json.delivered.loops).toEqual({ delivery: { used: 0, limit: 0, skipped: true }, test: { used: 0, limit: 0, skipped: true } });
    expect(json.audit_loops).toMatchObject({ delivery: { used: 0, limit: 0, skipped: true }, test: { used: 0, limit: 0, skipped: true } });
    expect(json.plan_models.filter(row => row.skipped_by_limit).map(row => row.title)).toEqual(["Delivery audit", "Test audit"]);
    const text = await kiln(current, ["status", target]);
    expect(text).toContain("Closing audits: Delivery audit: skipped (max 0). Test audit: skipped (max 0).");
    expect(text).toContain("Delivery audit: skipped for this PRD (max 0)\nTest audit: skipped for this PRD (max 0)");
  });

  it("raising the delivery limit from 0 while the test audit runs, before the pull request session, brings the delivery audit back (AC-ZERO-01, AC-ZERO-03)", { timeout: 180_000 }, async () => {
    const hold = (current: Harness) => ({ reached: join(current.sandbox.root, "test-audit-reached"), go: join(current.sandbox.root, "test-audit-go") });
    const current = await fixture(one => [{ actions: [{ touch: hold(one).reached }, { waitForFile: hold(one).go }, { auditReport: {} }, { result: "Audit ended." }, { exit: 0 }] }, audit(), audit()]);
    const { reached, go } = hold(current);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 0, testLimit: 4 } })).toEqual({ ok: true });
    await current.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(reached), 60_000);
    // An audit whose process Kiln can't check says so on its row and its card (Kiln Run It Again AC-LIVE-01).
    const running = current.engine.current!; const unconfirmed = { since: "2026-12-23T10:00:00.000Z", reason: "ps took longer than 5 seconds." };
    await waitFor(() => !current.engine.isStarting(running.phaseKey));
    running.livenessUnconfirmed = { ...unconfirmed, lastConfirmedAt: "2026-12-23T09:59:55.000Z" };
    const checking = buildSnapshot(current.engine);
    expect(checking.current).toMatchObject({ unconfirmed });
    expect(checking.activities!.find(one => one.id === running.phaseKey)).toMatchObject({ unconfirmed });
    delete running.livenessUnconfirmed;
    // While the run goes on, the delivery audit's row still says skipped.
    expect(kinds(current)).toEqual(["test"]);
    expect(skippedRows(current)).toEqual(["Delivery audit"]);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).toEqual({ ok: true });
    expect(skippedRows(current)).toEqual([]);
    writeFileSync(go, "");
    await current.engine.settled();
    expect(current.engine.record.completedAt).toBeTruthy();
    // The delivery audit ran after the test audit, and a test audit then checked its result.
    expect(kinds(current)).toEqual(["test", "delivery", "test"]);
    expect(current.engine.deliveryBlockNow()).toContain("Delivery audit: 1 loop (max 1). Test audit: 2 loops (max 4).");
  });

  it("with the delivery limit 0, runs the test audit as if a delivery audit had passed", { timeout: 180_000 }, async () => {
    // The test audit changes the implementation; with the delivery limit at 0 no delivery audit checks it.
    const current = await fixture([audit({ directFix: true })]);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 0, testLimit: 4 } })).toEqual({ ok: true });
    expect(await current.engine.changeSettings({ steps: { refactor_pass: false } })).toEqual({ ok: true });
    expect(plannedAudits(current)).toEqual(["the test audit"]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["test"]);
    expect(skippedRows(current)).toEqual(["Delivery audit"]);
    // Only implementation phases are asked to skip a step; an audit is not (AC-PASS-01).
    for (const call of current.claudeCalls()) expect(call.prompt).not.toContain("asked to skip");
  });

  it("asks a session of test fixes nothing about skipping, with every step off (AC-PASS-01)", { timeout: 180_000 }, async () => {
    const current = await fixture([audit({ continueTest: true }), audit(), audit()]);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 0, testLimit: 4 } })).toEqual({ ok: true });
    expect(await current.engine.changeSettings({ steps: { deliverable_review: false, test_hardening: false, refactor_pass: false } })).toEqual({ ok: true });
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(current.engine.record.completedAt).toBeTruthy();
    const activities = current.engine.record.completionAudits!.activities;
    expect(activities.map(a => a.continuationIndex > 1 ? "fix" : "test").slice(0, 2)).toEqual(["test", "fix"]);
    // The session of test fixes launched, and no session Kiln started was asked to skip a step.
    const fixPrompts = current.claudeCalls().map(call => call.prompt).filter(prompt => prompt.includes(activities[1]!.activityId));
    expect(fixPrompts).toHaveLength(1);
    for (const call of current.claudeCalls()) expect(call.prompt).not.toContain("asked to skip");
  });

  it("with the test limit 0, runs the delivery audit and goes to the pull request with no test audit", { timeout: 180_000 }, async () => {
    const current = await fixture([audit()]);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 0 } })).toEqual({ ok: true });
    expect(plannedAudits(current)).toEqual(["the delivery audit"]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery"]);
    expect(skippedRows(current)).toEqual(["Test audit"]);
    expect(current.engine.deliveryBlockNow()).toContain("Delivery audit: 1 loop (max 4). Test audit: skipped (max 0).");
  });

  it("accepts no other limit once the pull request session has started (Kiln Follow Your Run UI AC-SETTINGS-01)", { timeout: 180_000 }, async () => {
    const current = await fixture([audit(), audit()]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(kinds(current)).toEqual(["delivery", "test"]);
    // Neither audit can run again, so both limits stay what the run had.
    for (const auditLoops of [{ deliveryLimit: 0 }, { testLimit: 9 }]) expect(await current.engine.changeSettings({}, auditLoops)).toMatchObject({ ok: false, code: "setting_fixed" });
    expect(current.engine.settingsTab.view().rows.filter(row => row.key.endsWith("audit_loops"))).toMatchObject([{ value: 4, canChange: false, reason: "Done" }, { value: 4, canChange: false, reason: "Done" }]);
  });
});
