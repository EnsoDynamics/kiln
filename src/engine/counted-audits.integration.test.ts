// Audits run by hand that Start counts as done (Kiln Pick Up Work Built by Hand AC-HAND-01 and 02;
// technical design, "Counting Audits Run by Hand"): whole runs through the real engine and Git, with
// the stand-in claude and gh. No paid model calls.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { AuditStore } from "../audit/storage.js";
import { auditLoopsText } from "../control/loop-text.js";
import { scanRepository } from "../home/scan.js";
import type { LocalServer } from "../server/local-server.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, pullRequestSession, type Harness } from "../test-support/engine-harness.js";
import { commitWholePrdAudits, git } from "../test-support/git-repositories.js";
import { readPlanAt } from "./plan-reading.js";
import { buildSnapshot, documentsFound } from "./snapshot.js";

let h: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); h = undefined; });

const DIRECTORY = "docs/prds/proof";
const BRANCH = "feature/by-hand";
const phase = (closed: boolean) => `# Phase 1: Return value\n\n${closed ? "**Closed:** 2026-10-24\n\n" : ""}## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n`;
const files = {
  "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": phase(false),
};
const DELIVERY = "docs(proof): delivery audit complete (whole PRD), every criterion implemented";
const TEST = "docs(proof): test audit complete, every criterion Adequate or better";
const audit = { actions: [{ auditReport: {} }, { result: "Audit ended." }, { exit: 0 }] };
const ready = { actions: [{ skill: "enso-method:build-preflight" }, { result: "Preflight: ready\n\nNothing to settle." }, { exit: 0 }] };

/** Phase 1 built and closed by hand on a branch the run hasn't seen, with the audits named committed there. */
async function builtByHand(audits: "both" | "delivery" | "none", options: { preflight?: boolean } = {}): Promise<Harness> {
  const sessions = [pullRequestSession()];
  const current = h = await createHarness({ folder: "proof", files, sessions, auditCycles: true, ...options });
  const run = (...args: string[]) => git(current.sandbox, current.repository, ...args);
  writeFileSync(join(current.repository, ".gitignore"), ".proof/\n");
  run("add", "--", ".gitignore"); run("commit", "-qm", "chore: ignore transient requests"); run("push", "-q", "origin", "develop");
  run("switch", "-qc", BRANCH);
  writeFileSync(join(current.repository, DIRECTORY, "phase-1-value.md"), phase(true));
  writeFileSync(join(current.repository, "value.mjs"), "export const value = () => 42;\n");
  run("add", "-A"); run("commit", "-qm", "feat(proof): return the value");
  if (audits === "both") commitWholePrdAudits(current.sandbox, current.repository, DIRECTORY);
  if (audits === "delivery") run("commit", "-q", "--allow-empty", "-m", DELIVERY);
  run("push", "-qu", "origin", BRANCH); run("switch", "-q", "develop");
  writeFileSync(current.scenarioPath, JSON.stringify({ sessions, auditSessions: [audit, audit, audit], preflightSessions: [ready] }));
  const plan = readPlanAt(current.repository, DIRECTORY);
  if (plan.ok) (current.engine as unknown as { options: { startPlan: unknown } }).options.startPlan = plan.plan;
  const hosted = await startFixtureController({ engine: current.engine, folderName: "proof", featureName: "Audit value", token: current.engine.record.token });
  server = hosted.server; release = hosted.release;
  await current.engine.openStartFrom();
  expect(current.engine.record.settings.featureBranch).toBe(BRANCH);
  return current;
}

/** What the home's line says of the PRD, with the run's saved record once there is one. */
const homeLine = async (current: Harness, started = false) => {
  const works = started ? [{ root: join(current.stateDirectory, ".."), directory: current.stateDirectory, record: current.engine.record, canonical: DIRECTORY, observedAt: new Date().toISOString() }] : [];
  const scan = await scanRepository({ git: { git: current.tools.git, env: current.env }, repository: { name: "acme-shop", path: current.repository }, works, probe: async () => ({ state: "not_running" }) });
  return scan.items.find(item => item.path === DIRECTORY);
};

/** Documents found, as the page has it. */
const found = (current: Harness) => { const read = readPlanAt(current.repository, DIRECTORY); if (!read.ok) throw new Error("no plan"); return buildSnapshot(current.engine, documentsFound(join(current.repository, DIRECTORY), "proof", read.plan, { designFile: "technical-design.md", phaseDocCount: 1, repositories: [] }, "acme-shop")); };
const rows = (current: Harness) => (buildSnapshot(current.engine).activities ?? []).filter(row => row.kind !== "implementation");
const run = async (current: Harness) => { await current.engine.refreshStartPreview(); expect(await current.engine.start({ refinementConfirmed: true, previewId: current.engine.startPreview?.previewId } as Parameters<typeof current.engine.start>[0])).toMatchObject({ ok: true }); await current.engine.settled(); };
const auditPrompts = (current: Harness) => current.claudeCalls().map(call => /^Run (Delivery|Test) audit/.exec(call.prompt)?.[1]).filter(Boolean);

// Catches a counted audit run again, counted as one of Kiln's loops, written into the repository, or hidden from the page and the pull request.
it("counts both audits run by hand: the preflight runs, then the pull request, and every surface says who ran them", { timeout: 120_000 }, async () => {
  const current = await builtByHand("both", { preflight: true });
  await current.engine.refreshStartPreview();
  const before = found(current);
  expect(before.documents?.start?.countedByHand).toMatchObject([{ kind: "delivery_audit", subject: DELIVERY }, { kind: "test_audit", subject: TEST }]);
  expect(before.preflight?.planned?.before).toBe("end");
  expect(rows(current).filter(row => row.byHand).map(row => [row.title, row.state, row.model])).toEqual([["Delivery audit", "done", undefined], ["Test audit", "done", undefined]]);

  // The page is drawn at every change while Start sets the run up: the bar never drops below what the start card showed (Kiln Follow Your Run UI AC-JOURNEY-03).
  const fills: number[] = [];
  const drew = current.engine.onChange(() => { if (current.engine.settingUp && current.engine.record.startedAt) fills.push(found(current).journey!.fill); });
  await run(current); drew();
  const { record } = current.engine;
  expect(fills.length).toBeGreaterThan(0);
  expect(Math.min(...fills)).toBeGreaterThanOrEqual(before.journey!.fill);
  expect(record.completedAt).toBeDefined();
  expect(auditPrompts(current)).toEqual([]);
  expect(current.claudeCalls()[0]!.prompt).toMatch(/^Run the Enso Method's build preflight/);
  expect(rows(current).filter(row => row.byHand)).toMatchObject([{ title: "Delivery audit", state: "done", byHand: { subject: DELIVERY } }, { title: "Test audit", state: "done", byHand: { subject: TEST } }]);
  const loops = buildSnapshot(current.engine).auditLoops!;
  expect(loops).toMatchObject({ delivery: { used: 0, byHand: true }, test: { used: 0, byHand: true } });
  expect(auditLoopsText(loops)).toContain("Audit loops: delivery run by hand · test run by hand");
  // What the pull request says, and the finished page and `kiln status` with it.
  expect(current.engine.deliveryBlockNow()).toContain("Delivery audit: run by hand. Test audit: run by hand.");
  // Nothing was written into the repository to record them.
  expect(git(current.sandbox, current.repository, "diff", "--name-only", `origin/${BRANCH}`, BRANCH).trim()).toBe("");
  expect(git(current.sandbox, current.repository, "log", "--format=%s", "-1", BRANCH).trim()).toBe(TEST);

  // A stop leaves a finished run's record as it is, and Kiln opened again draws its bar as far (Kiln Follow Your Run UI AC-JOURNEY-03).
  const { fill } = buildSnapshot(current.engine).journey!;
  const { furthest } = record.journey!;
  await current.engine.stop("sigint");
  const reopened = current.reopenFromDisk();
  expect(reopened.record.journey).toEqual({ furthest });
  expect(buildSnapshot(reopened).journey!.fill).toBe(fill);
});

// Catches the delivery audit run again when only the test audit is left, the home naming another step than the one Kiln starts with, an uncommitted
// file discounting the audit, and that file shipped unaudited once a session commits it.
it("counts a delivery audit run by hand and starts with the test audit, then audits a file left uncommitted once it is committed; at a limit of 0 it is skipped, not counted", { timeout: 120_000 }, async () => {
  const current = await builtByHand("delivery");
  const worktree = join(current.sandbox.root, "by-hand-worktree");
  git(current.sandbox, current.repository, "worktree", "add", "-q", worktree, BRANCH);
  writeFileSync(join(worktree, "helper.mjs"), "export const help = 1;\n");
  const committing = { actions: [{ auditReport: {} }, { commit: "feat(proof): add the helper" }, { push: true }, { result: "Audit ended." }, { exit: 0 }] };
  writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions: [committing, audit, audit, audit] }));
  expect(await homeLine(current)).toMatchObject({ audits: { delivery: { status: "done" }, test: { status: "to_come" } }, nextStep: { title: "Test audit" } });
  await current.engine.refreshStartPreview();
  expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 0, testLimit: 4 } })).toEqual({ ok: true });
  expect(rows(current).find(row => row.kind === "delivery_audit")).toMatchObject({ skippedByLimit: true });
  expect(found(current).documents?.start?.countedByHand).toBeUndefined();
  expect(await current.engine.changeSettings({ auditLoops: { deliveryLimit: 4, testLimit: 4 } })).toEqual({ ok: true });
  expect(found(current).documents?.start?.countedByHand).toMatchObject([{ kind: "delivery_audit" }]);

  await run(current);
  expect(auditPrompts(current).slice(0, 2)).toEqual(["Test", "Delivery"]);
  expect(current.engine.record.completedAt).toBeDefined();
  expect(await homeLine(current, true)).toMatchObject({ audits: { delivery: { status: "done" }, test: { status: "done" } } });
});

// Catches an audit counted over work committed after it.
it("runs a fresh delivery audit when covered work changed after the one run by hand", { timeout: 120_000 }, async () => {
  const current = await builtByHand("both");
  git(current.sandbox, current.repository, "switch", "-q", BRANCH);
  writeFileSync(join(current.repository, "value.mjs"), "export const value = () => 40 + 2;\n");
  git(current.sandbox, current.repository, "commit", "-qam", "fix(proof): add it up");
  git(current.sandbox, current.repository, "push", "-q"); git(current.sandbox, current.repository, "switch", "-q", "develop");
  await run(current);
  expect(auditPrompts(current)).toEqual(["Delivery", "Test"]);
});

// Catches a run left half started when the work a counted audit covers can't be stored.
it("leaves the PRD not started, Git untouched, when a counted audit can't be recorded", async () => {
  const current = await builtByHand("both");
  await current.engine.refreshStartPreview();
  const put = AuditStore.prototype.put;
  AuditStore.prototype.put = () => { throw new Error("no space left on device"); };
  try { await current.engine.start({ refinementConfirmed: true, previewId: current.engine.startPreview?.previewId } as Parameters<typeof current.engine.start>[0]); await current.engine.settled(); }
  finally { AuditStore.prototype.put = put; }
  expect(current.engine.startError).toContain("Couldn’t count the audits run by hand: no space left on device");
  expect(current.engine.record.startedAt).toBeUndefined();
  expect(current.engine.record.completionAudits?.activities ?? []).toEqual([]);
  expect(current.claudeCalls()).toEqual([]);
  // What was built before Kiln is read again at the next Start: phases closed since the one that failed were closed before this run too (Kiln Follow Your Run UI AC-PLAN-01).
  const { record } = current.engine;
  expect(record.closedBefore).toBeUndefined();
  // The failed Start leaves no plan of its own: a phase built and closed on the branch since is on the card, in the figures and in the plan (AC-START-04, AC-SETTINGS-02).
  expect([record.plan, record.planReadAt, record.requirementsBefore]).toEqual([undefined, undefined, undefined]);
  const card = () => found(current).documents!.plan!.phases.map(phase => phase.title);
  const figures = () => current.engine.phasesAtOnce()[2].groups;
  expect(card()).toEqual(["Return value"]);
  expect(figures()).toEqual([["1"]]);
  const worktree = current.engine.worktreePath;
  writeFileSync(join(worktree, DIRECTORY, "phase-2-doubled.md"), "# Phase 2: Doubled value\n\n**Closed:** 2026-10-25\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\n1.\n");
  git(current.sandbox, worktree, "add", "-A"); git(current.sandbox, worktree, "commit", "-qm", "docs(proof): close phase 2");
  await current.engine.refreshStartPreview();
  expect(card()).toEqual(["Return value", "Doubled value"]);
  expect(figures()).toEqual([["1"], ["2"]]);
  expect(current.engine.shownPlan.map(phase => phase.title)).toEqual(["Return value", "Doubled value"]);
  await run(current);
  expect(record.completedAt).toBeDefined();
  expect(record.closedBefore).toEqual(record.plan!.filter(phase => !phase.splitInto).map(phase => phase.id));
});
