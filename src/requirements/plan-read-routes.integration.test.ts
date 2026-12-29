// The plan read inside a run under the same model, usage and spending rules as every other
// session (Kiln Cursor CLI and Ordered Fallbacks, Phase 13): the fallback policy picks its route
// and the screen says why, a route that isn't permitted holds it, and Cursor reads it on its own
// session driver. Real engine and disposable Git; stand-in Claude Code and Cursor CLI.

import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { writeSettings, type SavedSettings } from "../test-support/model-choices.js";
import { findExecutable } from "../platform/helper-process.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { processStartTime } from "../platform/process-start-time.js";
import { methodOf, planEntry, readPlanBlock, readPlanFile, takePlanLock, updatePlanFile } from "./plan.js";
import type { Engine } from "../engine/engine.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
const tmux = process.platform === "darwin" && !!findExecutable("tmux", process.env);

/**
 * A PRD whose requirements are open, reopened under `settings` once `prepare` has set the agents
 * up, so its plan read runs on them: the harness's first engine reads before either is in place.
 */
async function openRequirements(settings: SavedSettings, prepare: (harness: Harness) => void | Promise<void> = () => {}): Promise<Engine> {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", planSessions: [], sessions: [] });
  await waitFor(() => h!.engine.planView().status !== "reading" && !h!.engine.planReadingSince);
  writeSettings(h.env, settings);
  await prepare(h);
  updatePlanFile(dirname(modelDefaultsPath(h.env)), file => { file.failures = {}; });
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  return engine;
}

/** Cursor CLI installed beside Claude Code, with Composer 2.5's limit at `percent` and the plan as its reply. */
function installCursor(harness: Harness, percent: number): void {
  const root = harness.sandbox.root;
  const bin = join(root, "bin");
  Object.assign(harness.tools, { cursor: installCursorPicker(bin) });
  Object.assign(harness.env, { HOME: root, PATH: bin + delimiter + harness.env.PATH, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1", KILN_CURSOR_USAGE_REPORT: join(root, "cursor-usage.json") });
  writeFileSync(join(root, "cursor-usage.json"), JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: percent, resetsAt: "2026-12-24T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", finalText: plan }));
  symlinkSync(harness.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
}

const cursorTurns = (harness: Harness) => readFileSync(join(harness.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { model: string; prompt: string });
const composer = { agentId: "cursor" as const, model: "composer-2.5", parameters: { fast: false } };

it.skipIf(!tmux)("under Threshold, reads on Grok Build's Fallback 1 when Claude Code's limit is at or above it, and says why (AC-ROUTE-01, AC-MODEL-06, AC-MODEL-02)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: composer } }, fallback: { use: "threshold", threshold: 95 } }, harness => {
    const fixture = readFileSync(new URL("../../test/fixtures/proof-gate-1/usage-report-idle.jsonl", import.meta.url), "utf8");
    writeFileSync(join(harness.sandbox.root, "claude-usage.jsonl"), fixture.replaceAll('"kind": "weekly_all", "group": "weekly", "percent": 42', '"kind": "weekly_all", "group": "weekly", "percent": 97'));
    harness.env.KILN_STANDIN_USAGE = join(harness.sandbox.root, "claude-usage.jsonl");
    installCursor(harness, 10);
  });
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ agent: "Grok Build", fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", percent: 97 }, first: { agentId: "claude_code" } } });
  expect(Object.values(readPlanFile(dirname(modelDefaultsPath(h!.env))).plans.cursor ?? {})).toHaveLength(1);
  // The exact saved configuration, never Cursor's default or Auto (AC-MODEL-02).
  expect(cursorTurns(h!).map(turn => turn.model)).toEqual(["composer-2.5[fast=false]"]);
  expect(h!.planReadCalls()).toHaveLength(0);
  // The decision is saved with the plan, so the screen still says why after Kiln restarts.
  const reopened = h!.reopenFromDisk();
  await waitFor(() => reopened.planView().status === "read");
  expect(reopened.planView()).toMatchObject({ fallback: { used: true, slot: 1, limit: { agent: "Claude Code", percent: 97 } } });
  expect(cursorTurns(h!)).toHaveLength(1);
});

it.skipIf(!tmux)("under Always, passes over an unready Fallback 1 and reads on Fallback 2 (AC-ROUTE-01)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallbacks: [{ agentId: "codex", family: "gpt-5.5", effort: "high" }, composer] } }, fallback: { use: "everything" } }, harness => installCursor(harness, 10));
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ agent: "Grok Build", fallback: { used: true, slot: 2, skipped: [expect.stringContaining("Codex")] } });
  expect(cursorTurns(h!)).toHaveLength(1);
  expect(h!.planReadCalls()).toHaveLength(0);
});

it.skipIf(!tmux)("reads the plan on Grok Build on a Grok Build-only installation (AC-MODEL-08)", async () => {
  const engine = await openRequirements({ mode: "one_model", oneModel: composer }, harness => {
    installCursor(harness, 10);
    harness.tools.claude = join(harness.sandbox.root, "missing-claude");
  });
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ status: "read", agent: "Grok Build" });
  expect(engine.planView().fallback).toBeUndefined();
  expect(cursorTurns(h!)).toHaveLength(1);
  expect(cursorTurns(h!)[0]!.prompt).toContain("using-the-enso-method");
});

it("under Always, holds the read when every configured fallback is unready, never falling back to the first choice, and says why (AC-ROUTE-02, AC-MODEL-06)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "everything" } });
  await waitFor(() => engine.planView().status === "failed", 30_000);
  expect(engine.planView().failure?.reason).toContain("Fallback 1");
  expect(engine.planView().failure?.reason).toContain("Codex is not on PATH");
  expect(h!.planReadCalls()).toHaveLength(0);
  expect(readPlanFile(dirname(modelDefaultsPath(h!.env))).failures).toEqual({});
});

it("holds the read on a route Kiln can't qualify, such as a Claude Team seat, before any model request (AC-SPEND-02)", async () => {
  const engine = await openRequirements({}, harness => {
    const account = join(harness.sandbox.root, "team-seat.json");
    writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", orgId: "org-acme", email: "alex@acme-shop.dev", subscriptionType: "team" }));
    harness.env.KILN_STANDIN_ACCOUNT = account;
  });
  await waitFor(() => engine.planView().status === "failed", 30_000);
  expect(engine.planView().failure?.reason).toContain("Kiln could not establish a personal Claude subscription");
  expect(h!.planReadCalls()).toHaveLength(0);
  // Nothing was learned about the method, so nothing is saved against it.
  expect(readPlanFile(dirname(modelDefaultsPath(h!.env))).failures).toEqual({});
});

// ---- A refusal, a changed choice, and what the read says (Phase 16) ----

/** Claude Code refuses the first request at its usage limit, before any model or tool work. */
const REFUSED = { actions: [{ replay: "usage-limit/controlled-before-work.jsonl" }, { exit: 1 }] };
const reads = (...results: string[]) => results.map(result => ({ actions: [{ result }, { exit: 0 }] }));
const script = (harness: Harness, planSessions: object[]) => writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [], planSessions }));
const fable = { agentId: "claude_code" as const, family: "fable", effort: "high" };
const sol = { agentId: "codex" as const, family: "sol", effort: "high" };
const saved = () => readPlanFile(dirname(modelDefaultsPath(h!.env)));
const apiKey = (harness: Harness) => Object.assign(harness.env, { KILN_STANDIN_API_ORG: "fixture-api-org", ANTHROPIC_API_KEY: "plan-read-canary" });

/** Codex installed beside Claude Code, with or without its own copy of the method. */
function installCodex(harness: Harness, method: boolean, finalText?: string, extra: Record<string, unknown> = {}): void {
  codex = codexWorkFixture();
  Object.assign(harness.tools, { codex: codex.options.executable });
  codex.configureEnvironment(harness.env);
  if (method) {
    mkdirSync(join(codex.home, "skills", "using-the-enso-method"), { recursive: true });
    writeFileSync(join(codex.home, "skills", "using-the-enso-method", "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Codex's copy\n");
  }
  codex.set({ recordsUnder: join(dirname(modelDefaultsPath(harness.env)), "requirements-plan"), ...(method ? { additionalSkills: ["using-the-enso-method"], skill: join(codex.home, "skills", "using-the-enso-method", "SKILL.md") } : {}), ...(finalText ? { finalText } : {}), ...extra });
}

it.skipIf(!tmux)("moves to the next permitted position when the first choice is refused at its quota, passing over a fallback without the method (AC-ROUTE-01, AC-ROUTE-02, AC-ROUTE-03, AC-ROUTE-05)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: fable, fallbacks: [sol, composer] } }, fallback: { use: "threshold", threshold: 95 } }, harness => {
    script(harness, [REFUSED]);
    installCursor(harness, 10);
    installCodex(harness, false);
  });
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ ranOnAgent: "Grok Build", ranOn: { model: "composer-2.5" }, fallback: { used: true, slot: 2, limit: { label: expect.stringContaining("refused the first request") }, skipped: [expect.stringContaining("using-the-enso-method")] } });
  expect(h!.planReadCalls()).toHaveLength(1);
  expect(cursorTurns(h!)).toHaveLength(1);
  expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  expect(saved().failures.claude_code ?? {}).toEqual({});
});

it.skipIf(process.platform === "win32")("with no position left, says why the provider refused and saves nothing; a changed choice reads it, once however many ask (AC-ROUTE-03, AC-CHOICE-01, AC-MODEL-06)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: fable } }, fallback: { use: "never" } }, harness => script(harness, [REFUSED, ...reads(plan, plan)]));
  await waitFor(() => engine.planView().status === "failed", 30_000);
  expect(engine.planView()).toMatchObject({ failure: { reason: expect.stringMatching(/^Claude Code refused the first request at its .* limit/) }, ranOn: { modelName: expect.stringMatching(/^Fable/) }, canReadAgain: true });
  expect(saved().failures).toEqual({});
  // Nothing about the choice or account changed, so a fresh reading asks the provider nothing more.
  await engine.refreshAgents(); await engine.refreshBilling();
  expect(h!.planReadCalls()).toHaveLength(1);
  writeSettings(h!.env, { rows: { requirements: { first: { ...fable, family: "opus" } } }, fallback: { use: "never" } });
  engine.modelChoicesChanged();
  await Promise.all([engine.refreshRequirementsPlan(), engine.refreshRequirementsPlan()]);
  await waitFor(() => engine.planView().status === "read", 30_000);
  expect(engine.planView()).toMatchObject({ ranOn: { modelName: expect.stringMatching(/^Opus/) } });
  expect(h!.planReadCalls()).toHaveLength(2);
});

it("under Always with no fallback configured, holds a first choice that can't be used and launches nothing (AC-MODEL-02)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: { ...fable, family: "mythos" }, fallbacks: [] } }, fallback: { use: "everything" } }, harness => script(harness, reads(plan)));
  await waitFor(() => engine.planView().status === "failed", 30_000);
  expect(engine.planView().failure?.reason).toContain("doesn't offer");
  expect(h!.planReadCalls()).toHaveLength(0);
});

it("waits for billing with the approval offered on the account's card, and reads once a subscription is signed in (AC-SPEND-01, AC-SPEND-02)", async () => {
  const engine = await openRequirements({}, harness => { script(harness, reads(plan, plan)); apiKey(harness); });
  await waitFor(() => engine.planWaitsForBilling, 30_000);
  await engine.refreshBilling();
  const card = () => buildSnapshot(engine).billingCards.find(one => one.agentId === "claude_code" && one.separate);
  expect(card()?.separate).toMatchObject({ canAccept: true, usedBy: expect.arrayContaining([expect.objectContaining({ activity: expect.stringMatching(/requirements plan read/i) })]) });
  expect(engine.planView()).toMatchObject({ waitsForBilling: true, canReadAgain: true });
  expect(await engine.readPlanAgain()).toMatchObject({ ok: false, reason: expect.stringContaining("Approve billing") });
  delete h!.env.KILN_STANDIN_API_ORG; delete h!.env.ANTHROPIC_API_KEY;
  const reopenedEnvironment = engine.environment;
  delete reopenedEnvironment.KILN_STANDIN_API_ORG; delete reopenedEnvironment.ANTHROPIC_API_KEY;
  await engine.refreshBilling();
  await waitFor(() => engine.planView().status === "read", 30_000);
  expect(engine.planWaitsForBilling).toBe(false);
  expect(h!.planReadCalls()).toHaveLength(1);
  // Read again while it waits reads the account first, so a sign-in made since needs no approval.
  apiKey(h!); apiKey({ env: engine.environment } as Harness);
  expect(await engine.readPlanAgain()).toEqual({ ok: true });
  await waitFor(() => engine.planWaitsForBilling, 30_000);
  for (const env of [h!.env, engine.environment]) { delete env.KILN_STANDIN_API_ORG; delete env.ANTHROPIC_API_KEY; }
  expect(await engine.readPlanAgain()).toEqual({ ok: true });
  await waitFor(() => h!.planReadCalls().length === 2 && engine.planView().status === "read", 30_000);
});

it.skipIf(!tmux)("follows a choice changed while the read waits for billing (AC-CHOICE-01)", async () => {
  const engine = await openRequirements({}, harness => { apiKey(harness); installCursor(harness, 10); });
  await waitFor(() => engine.planWaitsForBilling, 30_000);
  writeSettings(h!.env, { rows: { requirements: { first: composer } } });
  engine.modelChoicesChanged();
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ ranOnAgent: "Grok Build" });
  expect(h!.planReadCalls()).toHaveLength(0);
});

it("shows why an API credential with no readable organization can't be used, never a wait nothing could approve (AC-SPEND-02, AC-MODEL-06)", async () => {
  const engine = await openRequirements({}, harness => { harness.env.ANTHROPIC_API_KEY = "plan-read-canary"; });
  await waitFor(() => engine.planView().status === "failed", 30_000);
  expect(engine.planWaitsForBilling).toBe(false);
  expect(engine.planView().failure?.reason).toContain("cannot identify the billing organization");
  expect(engine.planView().waitsForBilling).toBeUndefined();
});

it("keeps what a failed read ran on and why after Kiln restarts, and never describes a later read with it (AC-ROUTE-04, AC-MODEL-06)", async () => {
  const usage = (percent: number) => {
    const fixture = readFileSync(new URL("../../test/fixtures/proof-gate-1/usage-report-idle.jsonl", import.meta.url), "utf8");
    writeFileSync(join(h!.sandbox.root, "claude-usage.jsonl"), fixture.replaceAll('"kind": "weekly_all", "group": "weekly", "percent": 42', `"kind": "weekly_all", "group": "weekly", "percent": ${percent}`));
  };
  const engine = await openRequirements({ rows: { requirements: { first: fable, fallback: sol } }, fallback: { use: "threshold", threshold: 95 } }, harness => {
    script(harness, [...reads("No plan."), { actions: [{ waitForFile: join(harness.sandbox.root, "finish-read") }, { result: plan }, { exit: 0 }] }]);
    usage(97);
    harness.env.KILN_STANDIN_USAGE = join(harness.sandbox.root, "claude-usage.jsonl");
  });
  const why = { status: "failed", ranOn: { modelName: expect.stringMatching(/^Fable/) }, fallback: { used: false, limit: { percent: 97 }, reason: expect.stringContaining("Codex is not on PATH") } };
  await waitFor(() => engine.planView().status === "failed", 30_000);
  expect(engine.planView()).toMatchObject(why);
  const reopened = h!.reopenFromDisk();
  await reopened.refreshAgents();
  await waitFor(() => reopened.planView().status === "failed" && !!reopened.planMethod);
  expect(reopened.planView()).toMatchObject(why);
  expect(h!.planReadCalls()).toHaveLength(1);
  usage(10);
  expect(await reopened.readPlanAgain()).toEqual({ ok: true });
  await waitFor(() => h!.planReadCalls().length === 2, 30_000);
  expect(reopened.planView()).toMatchObject({ status: "reading", ranOn: { modelName: expect.stringMatching(/^Fable/) } });
  expect(reopened.planView().fallback).toBeUndefined();
  writeFileSync(join(h!.sandbox.root, "finish-read"), "");
  await waitFor(() => reopened.planView().status === "read", 30_000);
  expect(reopened.planView()).toMatchObject({ ranOn: { agent: "Claude Code" } });
  expect(reopened.planView().fallback).toBeUndefined();
});

it("says Codex stood in for the saved first choice when Claude Code isn't installed, before and after a restart (AC-ROUTE-01, AC-ROUTE-04)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: fable, fallbacks: [composer, sol] } } }, harness => {
    installCodex(harness, true, plan);
    harness.tools.claude = join(harness.sandbox.root, "missing-claude");
  });
  const standIn = { status: "read", ranOnAgent: "Codex", claudeCodeMissing: true, substituteSlot: 2, savedPrimary: { agentId: "claude_code", family: "fable" } };
  await waitFor(() => engine.planView().status !== "reading" && engine.planView().status !== "none", 30_000);
  expect(engine.planView()).toMatchObject(standIn);
  const reopened = h!.reopenFromDisk();
  await reopened.refreshAgents();
  await waitFor(() => reopened.planView().status === "read");
  expect(reopened.planView()).toMatchObject(standIn);
});

it("reads the plan itself when the Kiln it stepped back for saved nothing (AC-ROUTE-03, AC-MODEL-06)", async () => {
  let release: (() => void) | undefined;
  const engine = await openRequirements({ rows: { requirements: { first: fable } } }, async harness => {
    script(harness, reads(plan));
    const { fingerprint } = methodOf(join(harness.env.CLAUDE_CONFIG_DIR!, "skills", "using-the-enso-method", "SKILL.md"), harness.env);
    release = await takePlanLock(dirname(modelDefaultsPath(harness.env)), { agentId: "claude_code", fingerprint, startedAt: new Date().toISOString(), pid: process.pid, processStartTime: await processStartTime(process.pid) ?? "" });
  });
  await waitFor(() => engine.planView().status === "reading", 30_000);
  expect(h!.planReadCalls()).toHaveLength(0);
  release!();
  await waitFor(() => engine.planView().status === "read", 30_000);
  expect(h!.planReadCalls()).toHaveLength(1);
});

it.skipIf(process.platform === "win32")("makes the Read again its provider refused once the choice changes, past the plan it already has (AC-CHOICE-01)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: fable } }, fallback: { use: "never" } }, harness => script(harness, [...reads(plan), REFUSED, ...reads(plan)]));
  await waitFor(() => engine.planView().status === "read", 30_000);
  expect(await engine.readPlanAgain()).toEqual({ ok: true });
  await waitFor(() => engine.planView().status === "failed", 30_000);
  writeSettings(h!.env, { rows: { requirements: { first: { ...fable, family: "opus" } } }, fallback: { use: "never" } });
  engine.modelChoicesChanged();
  await waitFor(() => engine.planView().status === "read" && engine.planView().ranOn?.modelName.startsWith("Opus") === true, 30_000);
  expect(h!.planReadCalls()).toHaveLength(3);
});

it("uses the plan already saved for the agent chosen while the read waits for billing, with no session (AC-CHOICE-01, AC-SPEND-01)", async () => {
  const engine = await openRequirements({}, harness => {
    apiKey(harness);
    installCodex(harness, true, plan);
    const method = methodOf(join(codex!.home, "skills", "using-the-enso-method", "SKILL.md"), harness.env);
    const read = readPlanBlock(plan);
    if ("problem" in read) throw new Error(read.problem);
    updatePlanFile(dirname(modelDefaultsPath(harness.env)), file => { file.plans.codex = { [method.fingerprint]: planEntry(method, read, new Date().toISOString()) }; });
  });
  await waitFor(() => engine.planWaitsForBilling, 30_000);
  writeSettings(h!.env, { rows: { requirements: { first: sol, fallbacks: [] } } });
  engine.modelChoicesChanged();
  await waitFor(() => engine.planView().status === "read", 30_000);
  expect(engine.planWaitsForBilling).toBe(false);
  expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
});

it.skipIf(process.platform === "win32")("shows what stopped it when checking the next position fails after a refusal, and Kiln keeps running (AC-ROUTE-03)", async () => {
  // An unhandled rejection here would end Kiln; Vitest fails the run on one.
  const engine = await openRequirements({ rows: { requirements: { first: fable, fallbacks: [sol] } }, fallback: { use: "threshold", threshold: 95 } }, harness => { script(harness, [REFUSED]); installCodex(harness, true, plan); });
  const refresh = engine.billing.refresh.bind(engine.billing);
  vi.spyOn(engine.billing, "refresh").mockImplementation((...args) => h!.planReadCalls().length ? Promise.reject(new Error("The selected execution or account changed.")) : refresh(...args));
  await waitFor(() => engine.planView().status === "failed", 30_000);
  expect(engine.planView()).toMatchObject({ failure: { reason: "The selected execution or account changed." }, canReadAgain: true });
});

it.skipIf(!tmux)("under Always, moves past a fallback that refused the read before any work, and says so (AC-ROUTE-01, AC-ROUTE-02, AC-ROUTE-03)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: fable, fallbacks: [sol, composer] } }, fallback: { use: "everything" } }, harness => {
    installCursor(harness, 10);
    installCodex(harness, true, plan, { mismatch: true });
  });
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ ranOnAgent: "Grok Build", fallback: { used: true, slot: 2, skipped: [expect.stringContaining("different-model")] } });
  expect(cursorTurns(h!)).toHaveLength(1);
  expect(h!.planReadCalls()).toHaveLength(0);
});

it("waits for billing when the fallback the policy would use is the one that needs it, launching nothing (AC-ROUTE-02, AC-SPEND-02)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: sol, fallbacks: [fable] } }, fallback: { use: "everything" } }, harness => { apiKey(harness); installCodex(harness, true, plan); });
  await waitFor(() => engine.planWaitsForBilling, 30_000);
  expect(h!.planReadCalls()).toHaveLength(0);
  expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
});

it("starts no session for a plan another Kiln saved while this one chose its route (AC-ROUTE-03)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: fable } }, fallback: { use: "never" } }, harness => { script(harness, reads(plan)); apiKey(harness); });
  await waitFor(() => engine.planWaitsForBilling, 30_000);
  for (const env of [h!.env, engine.environment]) { delete env.KILN_STANDIN_API_ORG; delete env.ANTHROPIC_API_KEY; }
  const refresh = engine.billing.refresh.bind(engine.billing);
  const read = readPlanBlock(plan);
  if ("problem" in read) throw new Error(read.problem);
  // Its billing check is the last thing a read does before it takes the lock.
  vi.spyOn(engine.billing, "refresh").mockImplementation(async (...args) => {
    const inspection = await refresh(...args);
    const method = engine.planMethod!;
    updatePlanFile(engine.planRoot, file => { (file.plans.claude_code ??= {})[method.fingerprint] ??= planEntry(method, read, new Date().toISOString()); });
    return inspection;
  });
  await engine.readPlanAgain();
  await waitFor(() => engine.planView().status === "read", 30_000);
  expect(h!.planReadCalls()).toHaveLength(0);
});
