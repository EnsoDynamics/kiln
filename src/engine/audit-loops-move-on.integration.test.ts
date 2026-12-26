// Kiln Deliver When Audit Loops Run Out, Phase 1 (move on at the loop limits) with real Git, scripted
// provider sessions writing version-2 reports and the packaged CLI submitting them. No paid model calls.
// A loop is one run of an audit; every finding is built; a kind whose runs reach its limit gets no
// further audit, and the run goes on instead of stopping to ask.
import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { READINESS_CHECK } from "./waivers.js";
import { buildSnapshot } from "./snapshot.js";
import { auditKey, effectiveAudit } from "../audit/workflow.js";
import { LOOP_STOP_LINE } from "../state/audit-loops.js";
import { auditLoopsText } from "../control/loop-text.js";
import type { Receipt } from "../control/commands.js";
import type { LocalServer } from "../server/local-server.js";

let h: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined; let markers: string[] = [];
afterEach(async () => {
  for (const marker of markers) if (existsSync(marker)) writeFileSync(marker, "continue");
  markers = [];
  await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); h = undefined;
});
const directory = "docs/prds/proof";
const files = {
  "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  "value.mjs": "export const value = () => 42;\n",
  "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
};
async function fixture(auditSessions: unknown[], sessions: NonNullable<Parameters<typeof createHarness>[0]>["sessions"] = [pullRequestSession()]) {
  h = await createHarness({ folder: "proof", files, sessions, auditCycles: true });
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions, auditSessions }));
  const hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
  server = hosted.server; release = hosted.release;
  return h;
}
const audit = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
const landing = () => landingSession(`${directory}/value.mjs`, files["value.mjs"]);
/** A marker an audit session waits on before submitting, so the test can look at the run while that audit runs. */
function marker(current: Harness, name: string): string { const path = join(current.sandbox.root, name); markers.push(path); return path; }
const reached = (path: string) => waitFor(() => existsSync(path) && readFileSync(path, "utf8") === "ready", 90_000);
const go = (path: string) => writeFileSync(path, "continue");
const kinds = (current: Harness) => current.engine.record.completionAudits!.activities.map(a => a.continuationIndex > 1 ? "fix" : a.kind === "delivery_audit" ? "delivery" : "test");
const loops = (current: Harness) => current.engine.record.auditLoops!.loops.map(loop => `${loop.kind} ${loop.number}`);
/** The plan's audits section as the run's page shows it, the phases the audits added among them. */
const planned = (current: Harness) => buildSnapshot(current.engine).plan!.sections[2]!.rows;
const audits = (current: Harness) => planned(current).map(row => [row.title, row.state]);
const stops = (current: Harness) => Object.entries(current.engine.record.phases).filter(([, facts]) => facts.stop).map(([key, facts]) => `${key}: ${facts.stop!.kind}`);
const auditPrompts = (current: Harness) => current.claudeCalls().filter(call => /^Run (Delivery|Test) audit/.test(call.prompt)).map(call => call.prompt);
let commands = 0;
async function control(current: Harness, action: string, inputs: Record<string, unknown> = {}): Promise<Receipt> {
  const command_id = `move-on-${++commands}`;
  const answer = current.engine.commands.submit({ command_id, execution_id: current.engine.record.executionId!, status_token: current.engine.controlView().token, action, inputs });
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await current.engine.commands.settled(); await current.engine.settled();
  return current.engine.commands.lookup(command_id).operation as Receipt;
}

describe("a loop is one run of an audit (AC-CHOICE-01, AC-LAST-02)", () => {
  it("defaults both limits to 4 and counts a first delivery audit that passes as delivery 1 (max 4)", { timeout: 180_000 }, async () => {
    const current = await fixture([audit(), audit()]);
    expect(current.engine.record.settings.auditLoops).toEqual({ deliveryLimit: 4, testLimit: 4 });
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(current.engine.record.completedAt, JSON.stringify(stops(current))).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test"]);
    expect(current.engine.record.auditLoops!.loops).toEqual(current.engine.record.completionAudits!.activities.map((a, i) => ({ kind: i === 0 ? "delivery" : "test", number: 1, startedAt: a.createdAt, activityKey: auditKey(a) })));
    const snapshot = buildSnapshot(current.engine);
    expect(snapshot.auditLoops).toMatchObject({ settings: { deliveryLimit: 4, testLimit: 4 }, delivery: { used: 1, limit: 4, closed: false }, test: { used: 1, limit: 4, closed: false }, frozen: { at: expect.any(String) } });
    // Each audit row carries its loop label with the limit in force; nothing marks a last loop (AC-STOP-05).
    const [delivery, test] = current.engine.record.completionAudits!.activities;
    expect(snapshot.activities!.find(row => row.id === auditKey(delivery!))!.loops).toEqual([{ kind: "delivery", number: 1, limit: 4 }]);
    expect(snapshot.activities!.find(row => row.id === auditKey(test!))!.loops).toEqual([{ kind: "test", number: 1, limit: 4 }]);
    // The prompt names the step each outcome leads to, with no loop number and no acceptance sentence.
    const [deliveryPrompt, testPrompt] = auditPrompts(current);
    expect(deliveryPrompt).toContain("- passed: Kiln runs the test audit.");
    expect(deliveryPrompt).toContain("- completion_phases: Kiln builds the phases you added, then runs the delivery audit.");
    expect(testPrompt).toContain("- continue_test: Kiln starts a session of test fixes; with changedImplementation true, Kiln runs the delivery audit, then runs the test audit.");
    for (const prompt of [deliveryPrompt!, testPrompt!]) { expect(prompt).not.toMatch(/last (test )?audit loop|I accept|loop \d/i); }
    // No session is given a sentence accepting Weak rows, the pull request session included (AC-CHOICE-01).
    const pullRequest = current.claudeCalls().map(call => call.prompt).filter(prompt => !/^Run (Delivery|Test) audit/.test(prompt));
    expect(pullRequest.length).toBeGreaterThan(0);
    for (const prompt of pullRequest) expect(prompt).not.toMatch(/I accept|Weak rows/);
  });
});

describe("after a kind's last loop, no audit of that kind runs again (AC-LAST-03, AC-STOP-04)", () => {
  it("builds the phases delivery audit loop 1 · max 1 adds, then goes on to the test audit and the pull request", { timeout: 180_000 }, async () => {
    const current = await fixture([audit({ gap: true }), audit()], [landing(), pullRequestSession()]);
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test"]);
    expect(current.engine.record.phases["2"]!.doneAt).toBeTruthy();
    // The added phase was closed by a session Kiln ran for it (AC-LAST-05).
    expect(current.engine.record.phases["2"]!.sessionIds).toHaveLength(1);
    expect(loops(current)).toEqual(["delivery 1", "test 1"]);
    expect(auditPrompts(current)[0]).toContain("- completion_phases: Kiln builds the phases you added, then runs the test audit.");
    expect(buildSnapshot(current.engine).auditLoops).toMatchObject({ delivery: { used: 1, limit: 1, closed: true } });
  });

  it("works through saved test work after test audit loop 1 · max 1 in as many sessions of test fixes as it takes, with no test audit after", { timeout: 240_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "fix-session-paused");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [audit(), audit({ continueTest: true, findingText: "Batch one left." }), audit({ continueTest: true, findingText: "Batch two left." }), audit({ findingText: "Every criterion is adequate.", beforeSubmitFile: path })] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 1 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    // While a session of test fixes runs, the status line names the latest test loop (AC-STOP-05).
    expect(buildSnapshot(current.engine).auditLoops!.position).toEqual({ audit: "test", loop: 1, limit: 1, fixing: true });
    go(path); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "fix", "fix"]);
    // A session of test fixes is never a loop.
    expect(loops(current)).toEqual(["delivery 1", "test 1"]);
    expect(auditPrompts(current).at(-1)).toContain("- continue_test: Kiln starts a session of test fixes; with changedImplementation true, Kiln runs the delivery audit, then starts a session of test fixes.");
    const fixRow = buildSnapshot(current.engine).activities!.find(row => row.id === auditKey(current.engine.record.completionAudits!.activities.at(-1)!))!;
    expect(fixRow.loops).toBeUndefined();
  });

  it("after the last test audit's phases, runs a delivery audit while a delivery loop is left, then goes to the pull request", { timeout: 240_000 }, async () => {
    const current = await fixture([audit(), audit({ gap: true }), audit()], [landing(), pullRequestSession()]);
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 1 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1", "delivery 2"]);
    // The delivery audit after the closed test kind forecasts the pull request.
    expect(auditPrompts(current).at(-1)).toContain("- passed: Kiln goes on to the pull request.");
    // The pull request session has run: the limits are done, so a later change is refused and changes nothing (Kiln Follow Your Run UI AC-SETTINGS-01).
    const frozen = structuredClone(current.engine.record.auditLoops!.atPullRequest);
    expect(frozen).toMatchObject({ deliveryLimit: 4, testLimit: 1 });
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 9 } })).toMatchObject({ ok: false, status: 409, code: "setting_fixed", reason: "Max delivery audit loops can’t be changed now: Done." });
    await current.engine.settled();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery"]);
    expect(current.engine.record.auditLoops!.atPullRequest).toEqual(frozen);
    expect(buildSnapshot(current.engine).auditLoops).toMatchObject({ settings: { deliveryLimit: 4, testLimit: 1 }, delivery: { used: 2, limit: 4, floor: 0 }, test: { used: 1, limit: 1, closed: true, floor: 0 } });
  });

  it("a test audit's phases get no delivery audit once delivery is closed: the test audit runs again while one is left, and has its row before (Kiln Follow Your Run UI AC-PLAN-01, AC-PLAN-02)", { timeout: 240_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "test-audit-phase-building");
    const held = landing(); held.actions.splice(1, 0, { waitForFile: path });
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [held, pullRequestSession()], auditSessions: [audit(), audit({ gap: true }), audit()] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await waitFor(() => current.engine.record.phases["2"]?.sessionIds.length === 1 && buildSnapshot(current.engine).current?.phaseId === "2", 90_000);
    // While the phase the test audit added is built, the next test audit is the one audit still planned.
    expect(audits(current)).toEqual([["Delivery audit, loop 1", "done"], ["Test audit, loop 1", "done"], ["Repair value", "running"], ["Test audit, loop 2", "next"]]);
    go(path); await current.engine.settled();
    expect(audits(current)).toEqual([["Delivery audit, loop 1", "done"], ["Test audit, loop 1", "done"], ["Repair value", "done"], ["Test audit, loop 2", "done"]]);
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "test"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1", "test 2"]);
  });

  it("a test audit that changed implementation runs a delivery audit while one is left, counted as a loop, then the test audit again", { timeout: 240_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "second-test-audit");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [audit(), audit({ directFix: true }), audit(), audit({ beforeSubmitFile: path })] }));
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    // The Settings tab's lines count the audit under way, which can be the last (Kiln Follow Your Run UI AC-SETTINGS-01).
    const shown = buildSnapshot(current.engine).auditLoops!;
    expect([shown.test.underWay, shown.delivery.underWay]).toEqual([true, undefined]);
    // While test audit loop 2 runs, a test limit below the test runs already made is refused (AC-CHOICE-02).
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 1 } })).toMatchObject({ ok: false, status: 422, fieldErrors: { testLimit: "Enter 2 or more: this run has already made 2 test audit loops." } });
    expect(current.engine.record.settings.auditLoops).toEqual({ deliveryLimit: 4, testLimit: 4 });
    go(path); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery", "test"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1", "delivery 2", "test 2"]);
  });

  it("saved test work that changed implementation, with test closed and delivery open: a delivery audit, then a session of test fixes, planned as that session (Kiln Follow Your Run UI AC-JOURNEY-02, AC-JOURNEY-03)", { timeout: 240_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "delivery-before-test-fixes");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [audit(), audit({ continueTest: true, directFix: true, findingText: "Batch one left." }), audit({ beforeSubmitFile: path }), audit({ findingText: "Every criterion is adequate." })] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 1 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    // While that delivery audit runs, what follows it is named as the session it will be, with the loop it carries on, never as test audit loop 2.
    const fixes = { circle: "FT", title: "Fixing tests", line: "From test audit loop 1 · session 1" };
    expect(audits(current).slice(2)).toEqual([["Delivery audit, loop 2", "running"], ["Fixing tests", "next"]]);
    expect(planned(current).at(-1)).toMatchObject(fixes);
    go(path); await current.engine.settled();
    expect(planned(current)).toHaveLength(4);
    expect(planned(current).at(-1)).toMatchObject({ ...fixes, state: "done" });
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery", "fix"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1", "delivery 2"]);
  });

  it("a test audit that changed implementation goes to the pull request with no delivery audit once delivery is closed", { timeout: 180_000 }, async () => {
    const current = await fixture([audit(), audit({ directFix: true })]);
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(effectiveAudit(current.stateDirectory, current.engine.record.completionAudits!.activities[1]!)!.changedImplementation).toBe(true);
    expect(kinds(current)).toEqual(["delivery", "test"]);
  });
});

describe("a limit changed during a run (AC-CHOICE-02, AC-STOP-05)", () => {
  it("refuses a limit below the runs already made, accepts the floor, and still builds the phases the last audit adds", { timeout: 240_000 }, async () => {
    const current = await fixture([], [landing(), landing(), pullRequestSession()]);
    const path = marker(current, "second-delivery-audit");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [landing(), landing(), pullRequestSession()], auditSessions: [audit({ gap: true }), audit({ gap: true, beforeSubmitFile: path }), audit()] }));
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    expect(buildSnapshot(current.engine).auditLoops).toMatchObject({ delivery: { used: 2, limit: 4, floor: 2 }, position: { audit: "delivery", loop: 2, limit: 4 } });
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).toMatchObject({ ok: false, status: 422, fieldErrors: { deliveryLimit: "Enter 2 or more: this run has already made 2 delivery audit loops." } });
    // The page's own route refuses it the same way, as a field error (AC-CHOICE-02).
    const origin = new URL(server!.address).origin;
    const page = await fetch(`${origin}/api/settings`, { method: "POST", headers: { "X-Kiln-Token": current.engine.record.token, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ auditLoops: { deliveryLimit: 1 } }) });
    expect(page.status).toBe(422);
    expect(await page.json()).toMatchObject({ fieldErrors: { deliveryLimit: "Enter 2 or more: this run has already made 2 delivery audit loops." } });
    // The floor is accepted through the page's route too, and saved for Kiln's next decision.
    const accepted = await fetch(`${origin}/api/settings`, { method: "POST", headers: { "X-Kiln-Token": current.engine.record.token, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ auditLoops: { deliveryLimit: 2 } }) });
    expect(accepted.status, await accepted.clone().text()).toBe(200);
    expect(current.engine.record.settings.auditLoops).toMatchObject({ deliveryLimit: 2, testLimit: 4 });
    expect(buildSnapshot(current.engine).auditLoops!.position).toEqual({ audit: "delivery", loop: 2, limit: 2 });
    go(path); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    // The second audit's phase is built, by a session Kiln ran for it (AC-LAST-05); no third delivery audit runs.
    expect(current.engine.record.phases["3"]!.doneAt).toBeTruthy();
    expect(current.engine.record.phases["3"]!.sessionIds).toHaveLength(1);
    expect(kinds(current)).toEqual(["delivery", "delivery", "test"]);
  });

  it("a raise after delivery's last loop runs a delivery audit when phases were built since, then the test audit while one is left, each planned before it runs (Kiln Follow Your Run UI AC-PLAN-01, AC-PLAN-02)", { timeout: 240_000 }, async () => {
    const current = await fixture([], [landing(), pullRequestSession()]);
    const path = marker(current, "first-test-audit"); const second = marker(current, "raised-delivery-audit");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [landing(), pullRequestSession()], auditSessions: [audit({ gap: true }), audit({ beforeSubmitFile: path }), audit({ beforeSubmitFile: second }), audit()] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    expect(buildSnapshot(current.engine).auditLoops).toMatchObject({ delivery: { closed: true }, position: { audit: "test", loop: 1, limit: 4 } });
    // No delivery audit passed, and none is left until the limit is raised; then the coming one has its row, with the model it will run on.
    const ran = [["Delivery audit, loop 1", "done"], ["Repair value", "done"]];
    expect(audits(current)).toEqual([...ran, ["Test audit, loop 1", "running"]]);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 2, testLimit: 4 } })).toEqual({ ok: true });
    expect(audits(current)).toEqual([...ran, ["Test audit, loop 1", "running"], ["Delivery audit, loop 2", "next"], ["Test audit, loop 2", "planned"]]);
    expect(planned(current)[3]!.model).toMatchObject({ state: "will_run_on", choice: { agent: "Claude Code", modelName: "Opus 5.5" } });
    go(path); await reached(second);
    const during = audits(current);
    go(second); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery", "test"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1", "delivery 2", "test 2"]);
    // The last delivery audit left was running, and the test audit that then ran after it had its row.
    expect(during).toEqual([...ran, ["Test audit, loop 1", "done"], ["Delivery audit, loop 2", "running"], ["Test audit, loop 2", "next"]]);
  });

  it("a delivery raise while test fixes run plans the delivery audit of a phase built since the last one passed (Kiln Follow Your Run UI AC-PLAN-01, AC-PLAN-02)", { timeout: 240_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "fixing-tests");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [landing(), pullRequestSession()], auditSessions: [audit(), audit({ gap: true }), audit({ continueTest: true, findingText: "Batch one left." }), audit({ beforeSubmitFile: path }), audit(), audit()] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 3, testLimit: 4 } })).toEqual({ ok: true });
    const ahead = audits(current).slice(-3);
    go(path); await current.engine.settled();
    expect(ahead).toEqual([["Fixing tests", "running"], ["Delivery audit, loop 2", "next"], ["Test audit, loop 3", "planned"]]);
    expect(kinds(current)).toEqual(["delivery", "test", "test", "fix", "delivery", "test"]);
  });

  it("a delivery raise after its last loop, with test closed, audits the test audit's phases once and goes on to the pull request", { timeout: 240_000 }, async () => {
    const current = await fixture([], [landing(), pullRequestSession()]);
    const path = marker(current, "test-audit-with-gap");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [landing(), pullRequestSession()], auditSessions: [audit(), audit({ gap: true, beforeSubmitFile: path }), audit()] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 1 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    expect(buildSnapshot(current.engine).auditLoops).toMatchObject({ delivery: { used: 1, limit: 1, closed: true }, position: { audit: "test", loop: 1, limit: 1 } });
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 2, testLimit: 1 } })).toEqual({ ok: true });
    go(path); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1", "delivery 2"]);
  });

  it("a raise of the test limit after test's last loop runs a test audit when work changed since it", { timeout: 240_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "delivery-after-test-fix");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [audit(), audit({ directFix: true }), audit({ beforeSubmitFile: path }), audit()] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 1 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    expect(buildSnapshot(current.engine).auditLoops).toMatchObject({ test: { used: 1, limit: 1, closed: true, floor: 1 } });
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 2 } })).toEqual({ ok: true });
    go(path); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery", "test"]);
  });

  it("a raise after delivery's last loop with nothing unchecked changes nothing", { timeout: 180_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "test-audit-nothing-unchecked");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [audit(), audit({ beforeSubmitFile: path })] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 3, testLimit: 4 } })).toEqual({ ok: true });
    go(path); await current.engine.settled();
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test"]);
  });

  it("a raise of the test limit after test's last loop with nothing unchecked changes nothing", { timeout: 180_000 }, async () => {
    const current = await fixture([]);
    const path = marker(current, "last-test-audit-nothing-unchecked");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [audit(), audit({ beforeSubmitFile: path }), audit()] }));
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 1 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true });
    await reached(path);
    expect(buildSnapshot(current.engine).auditLoops).toMatchObject({ test: { used: 1, limit: 1, closed: true } });
    expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 3 } })).toEqual({ ok: true });
    go(path); await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1"]);
  });
});

describe("the run's page names a phase an audit added, with no loop (AC-STOP-05)", () => {
  it("while the phase delivery audit loop 1 added is built, the status line and kiln status name the phase and no loop", { timeout: 240_000 }, async () => {
    const current = await fixture([], [landing(), pullRequestSession()]);
    const path = marker(current, "added-phase-building");
    const held = landing(); held.actions.splice(1, 0, { waitForFile: path });
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [held, pullRequestSession()], auditSessions: [audit({ gap: true }), audit(), audit()] }));
    await current.engine.start({ refinementConfirmed: true });
    await waitFor(() => current.engine.record.phases["2"]?.sessionIds.length === 1 && current.engine.startedSessionOf("2") !== undefined && buildSnapshot(current.engine).current?.phaseId === "2", 90_000);
    const snapshot = buildSnapshot(current.engine);
    // The delivery audit that checks the added phase has its row before the test audit's (Kiln Follow Your Run UI AC-PLAN-02).
    const ahead = snapshot.plan!.sections.flatMap(section => section.rows).map(row => row.title);
    expect(ahead).toEqual(["Requirements", "Return value", "Delivery audit, loop 1", "Repair value", "Delivery audit, loop 2", "Test audit", "Final pull request"]);
    const workAhead = () => (current.engine as unknown as { rowsAhead(): { row: string }[] }).rowsAhead().map(one => one.row);
    const workBefore = workAhead();
    expect(workBefore).toEqual(expect.arrayContaining(["the delivery audit", "the test audit"]));
    // A stop met while the next audit was being chosen is recorded on the audit before it, whose account isn't the one in use (AC-ACCOUNTS-01).
    const audited = auditKey(current.engine.record.completionAudits!.activities[0]!);
    current.engine.record.phases[audited]!.stop = { kind: "selection", checkedAt: new Date().toISOString(), checks: [{ name: READINESS_CHECK, passed: false, facts: ["No agent can run it."] }] } as never;
    const stop = current.engine.record.phases[audited]!.stop;
    expect(current.engine.accountsContext(audited, false).subject?.name).toBe("phase 2");
    delete current.engine.record.phases[audited]!.stop;
    // While there is no audit before it, on the pull request.
    const { activities } = current.engine.record.completionAudits!;
    current.engine.record.completionAudits!.activities = []; current.engine.record.phases.pr = { sessionIds: [], stop } as never;
    expect(current.engine.accountsContext("pr", false).subject?.name).toBe("phase 2");
    current.engine.record.completionAudits!.activities = activities; delete current.engine.record.phases.pr;
    // The next audit's account is judged for the skill of the audit it is (AC-ACCOUNTS-02).
    const judged = vi.spyOn(current.engine as unknown as { fallbackReadyProblem(key: string, choice: unknown, account: unknown, endsWait: boolean, kind?: string): string | undefined }, "fallbackReadyProblem");
    expect(current.engine.accountsContext("2", false).next?.name).toBe("the delivery audit");
    const kinds = judged.mock.calls.filter(([key]) => key === "audit-planned").map(([, , , , kind]) => kind);
    expect(kinds).toContain("delivery_audit");
    expect(kinds).not.toContain(undefined);
    judged.mockRestore();
    // What the run says while its first finish is ahead: where it would start on a fallback, what is behind it, and the limits.
    const inner = current.engine as unknown as { forecastDecision(key: string): unknown; releaseLimits(): boolean };
    const says = () => {
      const forecast = vi.spyOn(inner, "forecastDecision").mockImplementation(() => ({ choice: { agentId: "codex", model: "gpt-6.1-sol", modelName: "GPT-6.1 Sol" }, fallback: { used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95 } }));
      const marks = vi.spyOn(current.engine, "fallbackThresholds", "get").mockReturnValue({ claude_code: 95, codex: 95, cursor: 95, antigravity: 95 });
      const said = { headsUps: current.engine.headsUps().map(one => one.key), prDone: current.engine.isPhaseDone("pr"), preflight: current.engine.preflightAhead, audits: buildSnapshot(current.engine).settings.models.audits, refused: current.engine.rowReturnRefusal(["audits"]) };
      forecast.mockRestore(); marks.mockRestore();
      return said;
    };
    const saidBefore = says();
    expect(saidBefore).toMatchObject({ headsUps: ["audit-planned"], prDone: false });
    // A finished run that works again, as one whose completion a permission to merge early left open, plans the same audits.
    const { record } = current.engine; const { completedAt, developmentAuthorization } = record;
    Object.assign(record, { completedAt: new Date().toISOString(), developmentAuthorization: { revision: 1, enabled: true, grants: [] } });
    const again = buildSnapshot(current.engine);
    expect(again.feature.workingAgain).toBe(true);
    // Its rows offer what they did before it was first finished, and each change they offer is taken (AC-PLAN-02).
    const rows = (of: typeof again) => [...of.phases, ...of.activities ?? []].map(row => [row.id, row.model]);
    expect(rows(again)).toEqual(rows(snapshot));
    expect(again.activities!.filter(row => row.kind === "test_audit" && row.model?.change?.available)).not.toEqual([]);
    for (const target of ["audits", "pull_request"] as const) expect(current.engine.checkModelChange(target, "default"), target).toMatchObject({ ok: true });
    expect(current.engine.controlView().controls.find(one => one.name === "model")).toMatchObject({ available: true });
    // What Kiln goes on to, which the accounts read, is what it was (AC-ACCOUNTS-02).
    expect(workAhead()).toEqual(workBefore);
    expect(says()).toEqual(saidBefore);
    // The limits its first finish fixed open again until its next pull request session, which reads them afresh.
    current.engine.record.auditLoops!.atPullRequest = { at: new Date().toISOString(), deliveryLimit: 4, testLimit: 4 };
    expect(current.engine.loopFloor("delivery")).toBe(1);
    expect(inner.releaseLimits()).toBe(true);
    expect(current.engine.record.auditLoops!.atPullRequest).toBeUndefined();
    expect([again.plan!.sections[2]!.rows.map(row => [row.title, row.state]), again.workHeading]).toEqual([snapshot.plan!.sections[2]!.rows.map(row => [row.title, row.state]), snapshot.workHeading]);
    if (completedAt === undefined) delete record.completedAt;
    if (developmentAuthorization) record.developmentAuthorization = developmentAuthorization; else delete record.developmentAuthorization;
    // Stopped or checked, the first audit is still followed by the phase it added.
    const [first] = current.engine.record.completionAudits!.activities;
    const order = (current.engine as unknown as { launchOrder(rows: { key: string }[], current: string): string[] }).launchOrder([{ key: "2" }, { key: auditKey(first!) }, { key: "pr" }], auditKey(first!));
    expect(order).toEqual([auditKey(first!), "2", "pr"]);
    expect(snapshot.auditLoops!.position).toBeUndefined();
    expect(snapshot.header!.words).toBe("Running phase 2");
    expect(JSON.stringify(snapshot.header)).not.toMatch(/loop \d+ of/i);
    expect(auditLoopsText(snapshot.auditLoops)).toBe("Audit loops: delivery 1 (max 4) · test 0 (max 4)");
    go(path); await current.engine.settled();
    expect(current.engine.record.completedAt).toBeTruthy();
  });
});

describe("Mark complete's next step respects a closed kind (AC-LAST-03)", () => {
  it("a delivery audit marked complete with the test kind closed moves on to final delivery, not a test audit", { timeout: 240_000 }, async () => {
    const current = await fixture([audit(), audit({ directFix: true }), audit({ blocked: true })]);
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 1 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    const stopped = current.engine.record.completionAudits!.activities.at(-1)!;
    expect(stopped.kind).toBe("delivery_audit");
    expect(current.engine.stoppedPhaseKey()).toBe(auditKey(stopped));
    await control(current, "check-again");
    const offer = current.engine.markCompleteOffer();
    expect(offer).toMatchObject({ offered: true, nextActivity: { kind: "final_delivery", title: "Final delivery" } });
    if (!offer.offered) throw new Error("not offered");
    // Pressing it follows that route: no further test audit, and the run completes.
    await control(current, "waive-and-advance", { check_run_id: offer.checkRunId, via: "command_line", by: "ops-bot" });
    await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    expect(kinds(current)).toEqual(["delivery", "test", "delivery"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1", "delivery 2"]);
  });

  it("phases from delivery audit loop 1 · max 1 marked complete are built, with no delivery audit after them", { timeout: 240_000 }, async () => {
    const critical = { kind: "critical_next_step", problem: "The pull request would publish the production key.", action: "Rotate the key.", waitsOn: "The pull request." };
    const current = await fixture([audit({ gap: true, items: [critical] }), audit()], [landing(), pullRequestSession()]);
    expect((await current.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 4 } })).ok).toBe(true);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    const stopped = current.engine.record.completionAudits!.activities.at(-1)!;
    expect(stopped.kind).toBe("delivery_audit");
    expect(current.engine.stoppedPhaseKey()).toBe(auditKey(stopped));
    await control(current, "check-again");
    const offer = current.engine.markCompleteOffer();
    if (!offer.offered) throw new Error(`not offered: ${JSON.stringify(offer)}`);
    await control(current, "waive-and-advance", { check_run_id: offer.checkRunId, via: "command_line", by: "ops-bot" });
    await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    // The phase the marked-complete audit appended is built, then the test audit runs; delivery is closed, so no delivery audit checks it.
    expect(current.engine.record.phases["2"]!.doneAt).toBeTruthy();
    expect(current.engine.record.phases["2"]!.sessionIds).toHaveLength(1);
    expect(kinds(current)).toEqual(["delivery", "test"]);
    expect(loops(current)).toEqual(["delivery 1", "test 1"]);
  });
});

describe("a loop stop saved by Kiln 1.3.0 (Upgrade, AC-STOP-04, AC-STOP-05)", () => {
  it("shows its one line with Check again only, and Check again clears it and the run goes on", { timeout: 240_000 }, async () => {
    const current = await fixture([audit({ blocked: true }), audit(), audit()]);
    await current.engine.start({ refinementConfirmed: true }); await current.engine.settled();
    const key = auditKey(current.engine.record.completionAudits!.activities[0]!);
    expect(current.engine.stoppedPhaseKey()).toBe(key);
    // At a Needs you stop the status line keeps the latest loop.
    expect(buildSnapshot(current.engine).auditLoops!.position).toEqual({ audit: "delivery", loop: 1, limit: 4 });
    // As Kiln 1.3.0 saved it: a loop stop on that audit.
    const at = new Date().toISOString();
    current.engine.record.phases[key]!.stop = { kind: "loop_limit", at, checks: [], checkedAt: at, run: { id: "00000000-0000-4000-8000-000000000001", at, origin: "stop", finished: true }, loop: { kind: "test", reason: "items_listed", heldAuditKey: key } };
    const snapshot = buildSnapshot(current.engine);
    expect(snapshot.needsYou!.checks).toEqual([expect.objectContaining({ passed: false, facts: [LOOP_STOP_LINE] })]);
    expect(snapshot.needsYou!.markComplete).toEqual({ offered: false, reason: LOOP_STOP_LINE });
    expect(snapshot.needsYou!.resumeOffered).toBe(false);
    const available = current.engine.controlView().controls.filter(c => c.available).map(c => c.name);
    expect(available).toContain("check-again");
    for (const name of ["reply", "resume", "waive-and-advance"]) expect(available).not.toContain(name);
    expect(await control(current, "check-again")).toMatchObject({ state: "completed" });
    await current.engine.settled();
    expect(stops(current)).toEqual([]);
    expect(current.engine.record.completedAt).toBeTruthy();
    // The relaunch on the same audit is not counted again.
    expect(loops(current)).toEqual(["delivery 1", "test 1"]);
  });
});
