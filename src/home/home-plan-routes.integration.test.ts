// The home screen's plan read under the same model, usage and spending rules as every other
// session (Kiln Cursor CLI and Ordered Fallbacks, Phase 13): one-model mode, the fallback policy,
// a route that isn't permitted, and a Cursor-only installation reading on Cursor's session driver.
// Stand-in Claude Code and Cursor CLI, a real method skill file, real plan file.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { writeSettings } from "../test-support/model-choices.js";
import { findExecutable } from "../platform/helper-process.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { readPlanFile } from "../requirements/plan.js";
import { readPlanForHome } from "./home-plan.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";

async function harness(): Promise<Harness> {
  const one = await createHarness({ planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [] });
  const skill = join(one.sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  return one;
}

const read = (harness: Harness, tools: { claude: string; codex?: string; cursor?: string } = { claude: harness.tools.claude }) =>
  readPlanForHome({ repository: harness.repository, tools, env: harness.env, homeState: mkdtempSync(join(harness.sandbox.root, "home-")), signal: new AbortController().signal });

/** Cursor CLI installed, with Composer 2.5's limit at `percent` and the plan as its reply; its executable. */
function cursorBeside(harness: Harness, percent: number): string {
  const root = harness.sandbox.root;
  Object.assign(harness.env, { HOME: root, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1", KILN_CURSOR_USAGE_REPORT: join(root, "cursor-usage.json") });
  symlinkSync(harness.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  writeFileSync(join(root, "cursor-usage.json"), JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: percent, resetsAt: "2026-12-24T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", finalText: plan }));
  return installCursorPicker(join(root, "bin"));
}

/** Claude Code's usage, read for the read, with the weekly limit at `percent`. */
function claudeUsage(harness: Harness, percent: number): void {
  const fixture = readFileSync(new URL("../../test/fixtures/proof-gate-1/usage-report-idle.jsonl", import.meta.url), "utf8");
  const file = join(harness.sandbox.root, "usage-report.jsonl");
  writeFileSync(file, fixture.replaceAll('"kind": "weekly_all", "group": "weekly", "percent": 42', `"kind": "weekly_all", "group": "weekly", "percent": ${percent}`));
  harness.env.KILN_STANDIN_USAGE = file;
}

it("runs on the one model in force, not the Requirements stages row's choice (AC-CHOICE-01)", async () => {
  h = await harness();
  // The row names a family the account doesn't offer, and Always names an uninstalled Codex fallback:
  // one model for everything takes precedence over both, with every fallback inactive.
  writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "claude_code", family: "fable", effort: "high" }, rows: { requirements: { first: { agentId: "claude_code", family: "mythos", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "everything" } });
  expect(await read(h)).toEqual({ outcome: "read" });
  expect(h.planReadCalls()).toHaveLength(1);
  expect(h.planReadCalls()[0]!.args).toEqual(expect.arrayContaining(["--model", expect.stringContaining("fable")]));
});

it("under Always, stops without reading when every configured fallback is unready, never falling back to the first choice (AC-ROUTE-01, AC-ROUTE-02)", async () => {
  h = await harness();
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "everything" } });
  const stopped = await read(h);
  expect(stopped.outcome).toBe("failed");
  expect(stopped.failure).toContain("Fallback 1");
  expect(stopped.failure).toContain("Codex is not on PATH");
  expect(h.planReadCalls()).toHaveLength(0);
  expect(readPlanFile(dirname(modelDefaultsPath(h.env))).failures).toEqual({});
});

it("under Threshold, keeps a first choice that can launch when its limit is reached and every fallback is skipped, and says why (AC-ROUTE-02, AC-MODEL-06)", async () => {
  h = await harness();
  claudeUsage(h, 97);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "threshold", threshold: 95 } });
  const result = await read(h);
  expect(result).toMatchObject({ outcome: "read", agent: "Claude Code", fallback: { used: false, threshold: 95, limit: { agent: "Claude Code", percent: 97 }, reason: expect.stringContaining("Codex is not on PATH") } });
  expect(h.planReadCalls()).toHaveLength(1);
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("under Threshold, reads on Cursor CLI's Fallback 1 when Claude Code's limit is at or above it, and keeps saying why (AC-ROUTE-02, AC-MODEL-06)", async () => {
  h = await harness();
  claudeUsage(h, 97);
  const cursor = cursorBeside(h, 10);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } }, fallback: { use: "threshold", threshold: 95 } });
  const why = { agent: "Cursor CLI", fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", percent: 97 } } };
  expect(await read(h, { claude: h.tools.claude, cursor })).toMatchObject({ outcome: "read", ...why });
  expect(h.planReadCalls()).toHaveLength(0);
  // The next scan finds the plan known and still says why it was read on the fallback.
  expect(await read(h, { claude: h.tools.claude, cursor })).toMatchObject({ outcome: "known", ...why });
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("under Always, reads on Cursor CLI's Fallback 1 on its saved configuration, with Claude Code ready and below its limit (AC-ROUTE-01, AC-RUN-07)", async () => {
  h = await harness();
  claudeUsage(h, 10);
  const cursor = cursorBeside(h, 10);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } }, fallback: { use: "everything" } });
  expect(await read(h, { claude: h.tools.claude, cursor })).toMatchObject({ outcome: "read", agent: "Cursor CLI", fallback: { used: true, slot: 1 } });
  const turns = readFileSync(join(h.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { model: string });
  expect(turns.map(turn => turn.model)).toEqual(["composer-2.5[fast=false]"]);
  expect(h.planReadCalls()).toHaveLength(0);
});

it("under Never, uses the first choice even with its limit reached and a fallback configured (AC-ROUTE-01)", async () => {
  h = await harness();
  claudeUsage(h, 97);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "never" } });
  expect(await read(h)).toEqual({ outcome: "read" });
  expect(h.planReadCalls()).toHaveLength(1);
});

it("with Claude Code missing, takes the row's Codex choice rather than an earlier Cursor fallback, and says why it can't run (AC-ROUTE-01)", async () => {
  h = await harness();
  const cursor = cursorBeside(h, 10);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallbacks: [{ agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, { agentId: "codex", family: "gpt-5.5", effort: "high" }] } } });
  const result = await read(h, { claude: join(h.sandbox.root, "missing-claude"), cursor });
  expect(result).toMatchObject({ outcome: "failed", failure: expect.stringContaining("Codex is not on PATH") });
  expect(existsSync(join(h.sandbox.root, "cursor-turns.jsonl"))).toBe(false);
});

it("refuses a route Kiln can't qualify, such as a Claude Team seat, before any model request (AC-SPEND-02)", async () => {
  h = await harness();
  const account = join(h.sandbox.root, "team-seat.json");
  writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", orgId: "org-acme", email: "alex@acme-shop.dev", subscriptionType: "team" }));
  h.env.KILN_STANDIN_ACCOUNT = account;
  const refused = await read(h);
  expect(refused).toEqual({ outcome: "failed", failure: expect.stringContaining("Kiln could not establish a personal Claude subscription") });
  expect(h.planReadCalls()).toHaveLength(0);
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("reads the plan on Cursor CLI on a Cursor-only installation, on the saved configuration (AC-MODEL-08, AC-MODEL-02)", async () => {
  h = await harness();
  const root = h.sandbox.root;
  const cursor = cursorBeside(h, 10);
  writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } });
  const result = await read(h, { claude: join(root, "missing-claude"), cursor });
  expect(result, JSON.stringify(result)).toEqual({ outcome: "read" });
  const file = readPlanFile(dirname(modelDefaultsPath(h.env)));
  expect(Object.values(file.plans.cursor ?? {})[0]?.stages.map(stage => stage.skill)).toEqual(["prd-writing-standards", "phase-split"]);
  const turns = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { model: string; prompt: string });
  expect(turns).toHaveLength(1);
  expect(turns[0]!.model).toBe("composer-2.5[fast=false]");
  expect(turns[0]!.prompt).toContain("using-the-enso-method");
  expect(h.planReadCalls()).toHaveLength(0);
});
