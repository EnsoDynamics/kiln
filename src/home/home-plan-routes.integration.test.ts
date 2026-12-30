// The home screen's plan read under the same model, usage and spending rules as every other
// session (Kiln Cursor CLI and Ordered Fallbacks, Phase 13): one-model mode, the fallback policy,
// a route that isn't permitted, and a Cursor-only installation reading on Cursor's session driver.
// Stand-in Claude Code and Cursor CLI, a real method skill file, real plan file.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { writeSettings } from "../test-support/model-choices.js";
import { findExecutable } from "../platform/helper-process.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { methodOf, readPlanFile, updatePlanFile, type RequirementsPlan } from "../requirements/plan.js";
import { readPlanForHome } from "./home-plan.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";

/** The same plan with its display bindings, and one saved before Kiln read them. */
const withEvidence = plan.replace('"kilnPlan":1', '"kilnPlan":1,"evidence":2').replace('"title":"Write the PRD"', '"done":[{"file":"{name}-prd.md"}],"title":"Write the PRD"');
const savedWithoutBindings = (): RequirementsPlan => ({ methodUpdatedAt: "2026-11-01T00:00:00Z", readAt: "2026-11-01T00:00:00Z", usedAt: new Date().toISOString(), stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Split into phases", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } });

async function harness(planSessions: { actions: Record<string, unknown>[] }[] = [{ actions: [{ result: plan }, { exit: 0 }] }]): Promise<Harness> {
  const one = await createHarness({ planSessions, sessions: [] });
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

/** A plan this file's plan session gives, without evidence for its stages, which the read says. */
const withoutBindings = { plan: expect.anything(), failure: expect.any(String) };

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
  expect(await read(h)).toEqual({ outcome: "read", ...withoutBindings, agent: "Claude Code", ranOn: expect.objectContaining({ agent: "Claude Code", modelName: expect.stringMatching(/^Fable/), effort: "high" }) });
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

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("under Threshold, reads on Grok Build's Fallback 1 when Claude Code's limit is at or above it, and keeps saying why (AC-ROUTE-02, AC-MODEL-06)", async () => {
  h = await harness();
  claudeUsage(h, 97);
  const cursor = cursorBeside(h, 10);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } }, fallback: { use: "threshold", threshold: 95 } });
  const why = { agent: "Grok Build", fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", percent: 97 } } };
  expect(await read(h, { claude: h.tools.claude, cursor })).toMatchObject({ outcome: "read", ...why });
  expect(h.planReadCalls()).toHaveLength(0);
  // The next scan finds the plan known and still says why it was read on the fallback.
  expect(await read(h, { claude: h.tools.claude, cursor })).toMatchObject({ outcome: "known", ...why });
  // With no home running, the list can't read usage to pick the route, so it uses the plan the fallback's read saved.
  const list = (extra: { fallbackPlans?: boolean }) => readPlanForHome({ repository: h!.repository, tools: { claude: h!.tools.claude, cursor }, env: h!.env, homeState: mkdtempSync(join(h!.sandbox.root, "home-")), signal: new AbortController().signal, knownOnly: true, ...extra });
  expect(await list({ fallbackPlans: true })).toMatchObject({ outcome: "known", plan: { stages: [{ skill: "prd-writing-standards" }, { skill: "phase-split" }] }, ...why });
  // The home's own first look leaves that plan to the read that checks the route.
  expect(await list({})).toEqual({ outcome: "unavailable" });
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("under Always, reads on Grok Build's Fallback 1 on its saved configuration, with Claude Code ready and below its limit (AC-ROUTE-01, AC-RUN-07)", async () => {
  h = await harness();
  claudeUsage(h, 10);
  const cursor = cursorBeside(h, 10);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } }, fallback: { use: "everything" } });
  expect(await read(h, { claude: h.tools.claude, cursor })).toMatchObject({ outcome: "read", agent: "Grok Build", fallback: { used: true, slot: 1 } });
  const turns = readFileSync(join(h.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { model: string });
  expect(turns.map(turn => turn.model)).toEqual(["composer-2.5[fast=false]"]);
  expect(h.planReadCalls()).toHaveLength(0);
});

it("under Never, uses the first choice even with its limit reached and a fallback configured (AC-ROUTE-01)", async () => {
  h = await harness();
  claudeUsage(h, 97);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "never" } });
  expect(await read(h)).toEqual({ outcome: "read", ...withoutBindings, agent: "Claude Code", ranOn: expect.objectContaining({ modelName: expect.stringMatching(/^Fable/) }) });
  expect(h.planReadCalls()).toHaveLength(1);
});

it("with Claude Code missing, takes the row's Codex choice rather than an earlier Grok Build fallback, and says why it can't run (AC-ROUTE-01)", async () => {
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
  expect(refused).toEqual({ outcome: "failed", failure: expect.stringContaining("Kiln could not establish a personal Claude subscription"), held: true });
  expect(h.planReadCalls()).toHaveLength(0);
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("reads the plan on Grok Build on a Grok Build-only installation, on the saved configuration (AC-MODEL-08, AC-MODEL-02)", async () => {
  h = await harness();
  const root = h.sandbox.root;
  const cursor = cursorBeside(h, 10);
  writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } });
  const result = await read(h, { claude: join(root, "missing-claude"), cursor });
  expect(result, JSON.stringify(result)).toEqual({ outcome: "read", ...withoutBindings, agent: "Grok Build", ranOn: expect.objectContaining({ agent: "Grok Build", modelName: "Composer 2.5 · fast=false" }) });
  const file = readPlanFile(dirname(modelDefaultsPath(h.env)));
  expect(Object.values(file.plans.cursor ?? {})[0]?.stages.map(stage => stage.skill)).toEqual(["prd-writing-standards", "phase-split"]);
  const turns = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { model: string; prompt: string });
  expect(turns).toHaveLength(1);
  expect(turns[0]!.model).toBe("composer-2.5[fast=false]");
  expect(turns[0]!.prompt).toContain("using-the-enso-method");
  expect(h.planReadCalls()).toHaveLength(0);
});

// Catches the read for a saved plan's display bindings skipping the fallback rules, or dropping why it ran where it did (Kiln Home Next Step).
it("reads a plan saved without display bindings again for them on the route the policy picks, keeps its rows and says why (AC-ROUTE-02, AC-MODEL-06)", async () => {
  h = await harness([{ actions: [{ result: withEvidence }, { exit: 0 }] }]);
  claudeUsage(h, 97);
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "threshold", threshold: 95 } });
  const root = dirname(modelDefaultsPath(h.env));
  const { fingerprint } = methodOf(join(h.sandbox.root, "claude-config", "skills", "using-the-enso-method", "SKILL.md"), h.env);
  const saved = savedWithoutBindings();
  updatePlanFile(root, file => { file.plans.claude_code = { [fingerprint]: saved }; });
  const why = { agent: "Claude Code", fallback: { used: false, threshold: 95, limit: { agent: "Claude Code", percent: 97 }, reason: expect.stringContaining("Codex is not on PATH") } };
  const upgraded = { stages: [{}, { title: "Split into phases" }], bindings: { version: 2, stages: [{ done: [{ file: "{name}-prd.md" }] }, {}] } };
  expect(await read(h)).toMatchObject({ outcome: "read", plan: upgraded, ...why });
  expect(await read(h)).toMatchObject({ outcome: "known", plan: upgraded, ...why });
  expect(h.planReadCalls()).toHaveLength(1);

  // A route that can't run keeps the rows and says why, and is never saved, so the read starts once it can.
  updatePlanFile(root, file => { file.plans.claude_code = { [fingerprint]: saved }; });
  Object.assign(h.env, { KILN_STANDIN_API_ORG: "fixture-api-org", ANTHROPIC_API_KEY: "home-plan-canary" });
  expect(await read(h)).toMatchObject({ outcome: "known", waitsForBilling: true, held: true, plan: { stages: [{}, { title: "Split into phases" }] } });
  delete h.env.KILN_STANDIN_API_ORG; delete h.env.ANTHROPIC_API_KEY;
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "mythos", effort: "high" } } }, fallback: { use: "never" } });
  expect(await read(h)).toMatchObject({ outcome: "known", failure: expect.stringContaining("doesn't offer"), held: true, plan: { stages: [{}, { title: "Split into phases" }] } });
  expect(readPlanFile(root).plans.claude_code?.[fingerprint]?.bindingsFailure).toBeUndefined();
  expect(h.planReadCalls()).toHaveLength(1);
});

// Catches a fallback's failed read marking the first choice's plan as settled, so its bindings are never read, or losing its rows.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("keeps the first choice's plan unmarked when the fallback reading for its display bindings fails, and lists the fallback's plan once it has them (AC-ROUTE-02, Kiln Home Next Step)", async () => {
  h = await harness();
  claudeUsage(h, 97);
  const cursor = cursorBeside(h, 10);
  const scenario = (finalText: string) => writeFileSync(join(h!.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", finalText }));
  const turns = () => readFileSync(join(h!.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n");
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } }, fallback: { use: "threshold", threshold: 95 } });
  const root = dirname(modelDefaultsPath(h.env));
  const { fingerprint } = methodOf(join(h.sandbox.root, "claude-config", "skills", "using-the-enso-method", "SKILL.md"), h.env);
  updatePlanFile(root, file => { file.plans.claude_code = { [fingerprint]: savedWithoutBindings() }; });
  const tools = { claude: h.tools.claude, cursor };
  const rows = { stages: [{}, { title: "Split into phases" }] };

  scenario("No plan.");
  const said = { outcome: "known", plan: rows, failure: "The session reading the plan ended without returning a plan.", agent: "Grok Build", ranOn: { modelName: "Composer 2.5 · fast=false" }, fallback: { used: true, slot: 1 } };
  expect(await read(h, tools)).toMatchObject(said);
  // The failure is the fallback's own: it isn't paid for again, and the first choice's plan can still be read for its bindings.
  expect(await read(h, tools)).toMatchObject(said);
  expect(turns()).toHaveLength(1);
  expect(Object.keys(readPlanFile(root).failures.cursor ?? {})).toHaveLength(1);
  expect(readPlanFile(root).plans.claude_code?.[fingerprint]?.bindingsFailure).toBeUndefined();

  updatePlanFile(root, file => { file.failures = {}; });
  scenario(withEvidence);
  const why = { agent: "Grok Build", fallback: { used: true, slot: 1 } };
  expect(await read(h, tools)).toMatchObject({ outcome: "read", plan: { bindings: { version: 2 } }, ...why });
  const listed = await readPlanForHome({ repository: h.repository, tools, env: h.env, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal, knownOnly: true, fallbackPlans: true });
  expect(listed).toMatchObject({ outcome: "known", plan: { bindings: { version: 2 } }, ...why });
});

// ---- A refusal, a method that isn't there, and two reads of one plan (Phase 16) ----

const REFUSED = { actions: [{ replay: "usage-limit/controlled-before-work.jsonl" }, { exit: 1 }] };
const fable = { agentId: "claude_code" as const, family: "fable", effort: "high" };
const sol = { agentId: "codex" as const, family: "sol", effort: "high" };
const composer = { agentId: "cursor" as const, model: "composer-2.5", parameters: { fast: false } };
const savedPlans = () => readPlanFile(dirname(modelDefaultsPath(h!.env)));
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await codex?.sandbox.cleanup(); codex = undefined; });

/** Codex installed beside Claude Code, with or without its own copy of the method; its executable. */
function codexBeside(harness: Harness, method: boolean, extra: Record<string, unknown> = {}): string {
  codex = codexWorkFixture();
  codex.configureEnvironment(harness.env);
  if (method) {
    mkdirSync(join(codex.home, "skills", "using-the-enso-method"), { recursive: true });
    writeFileSync(join(codex.home, "skills", "using-the-enso-method", "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Codex's copy\n");
  }
  codex.set({ recordsUnder: join(dirname(modelDefaultsPath(harness.env)), "requirements-plan"), ...(method ? { additionalSkills: ["using-the-enso-method"], skill: join(codex.home, "skills", "using-the-enso-method", "SKILL.md") } : {}), finalText: plan, ...extra });
  return codex.options.executable;
}

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("moves to the next permitted position when the first choice is refused at its quota, passing over a fallback without the method (AC-ROUTE-01, AC-ROUTE-03, AC-ROUTE-05)", async () => {
  h = await harness([REFUSED]);
  claudeUsage(h, 10);
  const tools = { claude: h.tools.claude, cursor: cursorBeside(h, 10), codex: codexBeside(h, false) };
  writeSettings(h.env, { rows: { requirements: { first: fable, fallbacks: [sol, composer] } }, fallback: { use: "threshold", threshold: 95 } });
  expect(await read(h, tools)).toMatchObject({ outcome: "read", agent: "Grok Build", ranOn: { model: "composer-2.5" }, fallback: { used: true, slot: 2, limit: { label: expect.stringContaining("refused the first request") }, skipped: [expect.stringContaining("using-the-enso-method")] } });
  expect(h.planReadCalls()).toHaveLength(1);
  expect(savedPlans().failures).toEqual({});
});

it.skipIf(process.platform === "win32")("says why the provider refused when no position is left, saves nothing, and asks it again only once the route changes (AC-ROUTE-03, AC-CHOICE-01)", async () => {
  h = await harness([REFUSED, { actions: [{ result: plan }, { exit: 0 }] }]);
  writeSettings(h.env, { rows: { requirements: { first: fable } }, fallback: { use: "never" } });
  const refused = await read(h);
  expect(refused).toMatchObject({ outcome: "failed", held: true, failure: expect.stringMatching(/^Claude Code refused the first request/), agent: "Claude Code", refusedOn: expect.any(String) });
  expect(savedPlans().failures).toEqual({});
  const again = () => readPlanForHome({ repository: h!.repository, tools: { claude: h!.tools.claude }, env: h!.env, homeState: mkdtempSync(join(h!.sandbox.root, "home-")), signal: new AbortController().signal, refused });
  expect(await again()).toEqual(refused);
  expect(h.planReadCalls()).toHaveLength(1);
  writeSettings(h.env, { rows: { requirements: { first: { ...fable, family: "opus" } } }, fallback: { use: "never" } });
  expect(await again()).toMatchObject({ outcome: "read", ranOn: { modelName: expect.stringMatching(/^Opus/) } });
});

it("runs one session when two home screens read one plan at once (AC-ROUTE-03)", async () => {
  h = await harness();
  const outcomes = (await Promise.all([read(h), read(h)])).map(one => one.outcome).sort();
  expect(outcomes).toContain("read");
  expect(h.planReadCalls()).toHaveLength(1);
});

it("says why a read can't launch when Model defaults can't be read or the agent has no copy of the method (AC-MODEL-06)", async () => {
  h = await harness();
  const skill = join(h.sandbox.root, "claude-config", "skills", "using-the-enso-method");
  rmSync(skill, { recursive: true });
  expect(await read(h)).toEqual({ outcome: "failed", held: true, failure: expect.stringContaining("using-the-enso-method") });
  writeFileSync(writeSettings(h.env, {}), "{ not settings");
  expect(await read(h)).toEqual({ outcome: "failed", held: true, failure: expect.stringContaining("isn't valid JSON") });
  expect(h.planReadCalls()).toHaveLength(0);
});

it("says Codex stood in for the saved first choice when Claude Code isn't installed (AC-ROUTE-01, AC-ROUTE-04)", async () => {
  h = await harness();
  const tools = { claude: join(h.sandbox.root, "missing-claude"), codex: codexBeside(h, true) };
  writeSettings(h.env, { rows: { requirements: { first: fable, fallbacks: [composer, sol] } } });
  const standIn = { agent: "Codex", claudeCodeMissing: true, substituteSlot: 2, savedPrimary: { agentId: "claude_code", family: "fable" } };
  expect(await read(h, tools)).toMatchObject({ outcome: "read", ...standIn });
  expect(await read(h, tools)).toMatchObject({ outcome: "known", ...standIn });
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("under Always, moves past a fallback that refused the read before any work (AC-ROUTE-01, AC-ROUTE-02, AC-ROUTE-03)", async () => {
  h = await harness();
  const tools = { claude: h.tools.claude, cursor: cursorBeside(h, 10), codex: codexBeside(h, true, { mismatch: true }) };
  writeSettings(h.env, { rows: { requirements: { first: fable, fallbacks: [sol, composer] } }, fallback: { use: "everything" } });
  expect(await read(h, tools)).toMatchObject({ outcome: "read", agent: "Grok Build", fallback: { used: true, slot: 2, skipped: [expect.stringContaining("different-model")] } });
  expect(h.planReadCalls()).toHaveLength(0);
});

it("under Always, holds the read on a fallback its own agent blocks, and waits on one that needs billing approval, launching neither (AC-ROUTE-01, AC-ROUTE-02, AC-SPEND-02)", async () => {
  h = await harness();
  const tools = { claude: h.tools.claude, codex: codexBeside(h, true, { requirements: { unknownRequirement: true } }) };
  writeSettings(h.env, { rows: { requirements: { first: fable, fallbacks: [sol] } }, fallback: { use: "everything" } });
  expect(await read(h, tools)).toMatchObject({ outcome: "failed", held: true, failure: expect.stringContaining("managed requirement") });
  Object.assign(h.env, { KILN_STANDIN_API_ORG: "fixture-api-org", ANTHROPIC_API_KEY: "plan-read-canary" });
  writeSettings(h.env, { rows: { requirements: { first: sol, fallbacks: [fable] } }, fallback: { use: "everything" } });
  expect(await read(h, tools)).toMatchObject({ outcome: "metered", waitsForBilling: true, held: true });
  expect(h.planReadCalls()).toHaveLength(0);
  expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
});
