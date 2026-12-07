// Kiln Optional Implementation Steps, a loop limit of 0 (AC-ZERO-01 to 03), with real Git, scripted
// sessions writing version-2 audit reports and the packaged CLI submitting them. No paid model calls.
// 0 skips that audit: the run goes on as if it had passed, and its row stays, saying it is skipped.
import { afterEach, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHarness, pullRequestSession, type Harness } from "../test-support/engine-harness.js";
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
async function fixture(auditSessions: unknown[]) {
  const sessions = [pullRequestSession()];
  h = await createHarness({ folder: "proof", files, sessions, auditCycles: true });
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions, auditSessions }));
  const hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
  server = hosted.server; release = hosted.release;
  return h;
}
const audit = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
const kinds = (current: Harness) => (current.engine.record.completionAudits?.activities ?? []).map(a => a.kind === "delivery_audit" ? "delivery" : "test");
const plannedAudits = (current: Harness) => current.engine.plannedChoices().map(c => c.activity).filter(a => /audit/.test(a));
const skippedRows = (current: Harness) => (buildSnapshot(current.engine).activities ?? []).filter(row => row.skippedByLimit).map(row => row.title);

describe("a limit of 0 skips that audit (AC-ZERO-01, AC-ZERO-02, AC-ZERO-03)", () => {
  it("with both limits 0, runs no audit, goes to the pull request and keeps both rows saying skipped", { timeout: 180_000 }, async () => {
    const current = await fixture([]);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 0, testLimit: 0 } })).toEqual({ ok: true });
    // Before Start, neither audit counts toward the agents and models the run needs.
    expect(plannedAudits(current)).toEqual([]);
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

  it("accepts any limit of 0 or more once the pull request session has started, refusing only a negative one", { timeout: 180_000 }, async () => {
    const current = await fixture([audit(), audit()]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(kinds(current)).toEqual(["delivery", "test"]);
    // The pull request session has started: the floor is 0, and the change is saved but runs nothing.
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 0, testLimit: 4 } })).toEqual({ ok: true });
    expect(current.engine.loopLimitErrors({ deliveryLimit: -1 })).toEqual({ deliveryLimit: "Enter a whole number of 0 or more." });
  });
});
