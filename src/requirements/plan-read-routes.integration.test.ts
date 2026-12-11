// The plan read inside a run under the same model, usage and spending rules as every other
// session (Kiln Cursor CLI and Ordered Fallbacks, Phase 13): the fallback policy picks its route
// and the screen says why, a route that isn't permitted holds it, and Cursor reads it on its own
// session driver. Real engine and disposable Git; stand-in Claude Code and Cursor CLI.

import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { writeSettings, type SavedSettings } from "../test-support/model-choices.js";
import { findExecutable } from "../platform/helper-process.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { readPlanFile, updatePlanFile } from "./plan.js";
import type { Engine } from "../engine/engine.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
const tmux = process.platform === "darwin" && !!findExecutable("tmux", process.env);

/**
 * A PRD whose requirements are open, reopened under `settings` once `prepare` has set the agents
 * up, so its plan read runs on them: the harness's first engine reads before either is in place.
 */
async function openRequirements(settings: SavedSettings, prepare: (harness: Harness) => void = () => {}): Promise<Engine> {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", planSessions: [], sessions: [] });
  await waitFor(() => h!.engine.planView().status !== "reading" && !h!.engine.planReadingSince);
  writeSettings(h.env, settings);
  prepare(h);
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

it.skipIf(!tmux)("under Threshold, reads on Cursor CLI's Fallback 1 when Claude Code's limit is at or above it, and says why (AC-ROUTE-01, AC-MODEL-06, AC-MODEL-02)", async () => {
  const engine = await openRequirements({ rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: composer } }, fallback: { use: "threshold", threshold: 95 } }, harness => {
    const fixture = readFileSync(new URL("../../test/fixtures/proof-gate-1/usage-report-idle.jsonl", import.meta.url), "utf8");
    writeFileSync(join(harness.sandbox.root, "claude-usage.jsonl"), fixture.replaceAll('"kind": "weekly_all", "group": "weekly", "percent": 42', '"kind": "weekly_all", "group": "weekly", "percent": 97'));
    harness.env.KILN_STANDIN_USAGE = join(harness.sandbox.root, "claude-usage.jsonl");
    installCursor(harness, 10);
  });
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ agent: "Cursor CLI", fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", percent: 97 }, first: { agentId: "claude_code" } } });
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
  expect(engine.planView()).toMatchObject({ agent: "Cursor CLI", fallback: { used: true, slot: 2, skipped: [expect.stringContaining("Codex")] } });
  expect(cursorTurns(h!)).toHaveLength(1);
  expect(h!.planReadCalls()).toHaveLength(0);
});

it.skipIf(!tmux)("reads the plan on Cursor CLI on a Cursor-only installation (AC-MODEL-08)", async () => {
  const engine = await openRequirements({ mode: "one_model", oneModel: composer }, harness => {
    installCursor(harness, 10);
    harness.tools.claude = join(harness.sandbox.root, "missing-claude");
  });
  await waitFor(() => engine.planView().status === "read", 60_000);
  expect(engine.planView()).toMatchObject({ status: "read", agent: "Cursor CLI" });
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
