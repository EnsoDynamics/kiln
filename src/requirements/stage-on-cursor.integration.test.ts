// A requirements stage launched and resumed on Cursor CLI (Kiln Cursor CLI and Ordered Fallbacks
// AC-MODEL-02): the stage row's saved configuration is the one Cursor runs, on launch and on the
// resume of the same chat. Real engine and disposable Git; stand-in Cursor CLI.

import { existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { writeSettings } from "../test-support/model-choices.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { findExecutable } from "../platform/helper-process.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { updatePlanFile } from "./plan.js";
import { buildSnapshot } from "../engine/snapshot.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
const tmux = process.platform === "darwin" && !!findExecutable("tmux", process.env);
const turns = (root: string) => existsSync(join(root, "cursor-turns.jsonl")) ? readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { chat: string; resume?: boolean; model: string; prompt: string }) : [];

it.skipIf(!tmux)("launches a requirements stage on its saved Grok Build configuration and resumes it on the same chat with the same configuration (AC-MODEL-02)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", planSessions: [], sessions: [] });
  await waitFor(() => h!.engine.planView().status !== "reading" && !h!.engine.planReadingSince);
  const root = h.sandbox.root, bin = join(root, "bin"), scenario = join(root, "cursor-scenario.json");
  Object.assign(h.tools, { cursor: installCursorPicker(bin), claude: join(root, "missing-claude"), codex: join(root, "missing-codex") });
  Object.assign(h.env, { HOME: root, PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  writeFileSync(scenario, JSON.stringify({ status: "success", finalText: plan }));
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } } });
  updatePlanFile(dirname(modelDefaultsPath(h.env)), file => { file.failures = {}; });
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  await waitFor(() => engine.planView().status === "read", 60_000);
  const planTurns = turns(root).length;

  // The stage's first turn meets a confirmed quota refusal, which leaves its chat saved to resume.
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const started = await engine.start();
  expect(started, JSON.stringify(started)).toMatchObject({ ok: true });
  await engine.settled();
  const [launched, ...more] = turns(root).slice(planTurns);
  expect(more).toEqual([]);
  expect(launched).toMatchObject({ model: "composer-2.5[fast=false]", resume: false, prompt: expect.stringContaining("run exactly its next requirements stage") });

  // Work left in the worktree: Resume continues the stage's own chat rather than moving on.
  writeFileSync(join(engine.worktreePath, "notes.md"), "Notes.\n");
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  const resumed = await engine.resume(recoveryRequest(engine));
  expect(resumed, JSON.stringify(resumed)).toMatchObject({ ok: true });
  await engine.settled();
  const [, again, ...extra] = turns(root).slice(planTurns);
  expect(extra).toEqual([]);
  expect(again).toMatchObject({ chat: launched!.chat, resume: true, model: "composer-2.5[fast=false]" });
});

// AC-SPEND-01, AC-CHOICE-01: Claude Code is installed but needs its charges accepted here, which says nothing about a stage that runs on Cursor.
it.skipIf(!tmux)("rechecks a stage's launch hold on Grok Build's own account, and launches the stage once that account is permitted", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", planSessions: [], sessions: [] });
  await waitFor(() => h!.engine.planView().status !== "reading" && !h!.engine.planReadingSince);
  const root = h.sandbox.root, bin = join(root, "bin"), scenario = join(root, "cursor-scenario.json");
  Object.assign(h.tools, { cursor: installCursorPicker(bin) });
  Object.assign(h.env, { HOME: root, PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  writeFileSync(scenario, JSON.stringify({ status: "success", finalText: plan }));
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } } });
  updatePlanFile(dirname(modelDefaultsPath(h.env)), file => { file.failures = {}; });
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  await waitFor(() => engine.planView().status === "read", 60_000);
  const planTurns = turns(root).length;
  // The stage itself runs on Cursor as its fallback, used for everything.
  const cursor = { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } as const;
  writeSettings(h.env, { fallback: { use: "everything" }, rows: { requirements: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallbacks: [cursor] } } } as never);
  engine.modelChoicesChanged();
  writeFileSync(scenario, JSON.stringify({ status: "success", finalText: "I need a moment." }));

  // The account moves to a managed team as the stage launches.
  const launch = engine as unknown as { launchReadiness(key: string, options?: unknown): Promise<boolean> };
  const ready = launch.launchReadiness.bind(launch);
  launch.launchReadiness = async (...args) => { const answer = await ready(...args); h!.env.KILN_CURSOR_FIXTURE = "managed"; return answer; };
  expect(await engine.start()).toMatchObject({ ok: true });
  await engine.settled();
  launch.launchReadiness = ready;
  const key = engine.record.billing!.hold!.phaseKey;
  expect(engine.record.billing!.hold).toMatchObject({ phaseKey: expect.stringMatching(/^req-/), action: "launch", observed: { agentId: "cursor" } });
  // The held row says what the launch chose and why (AC-ROUTE-04).
  expect(buildSnapshot(engine).requirements!.rows.find(row => `req-${row.activityId}` === key)!.launchDecision).toMatchObject({ unlaunched: true, fallback: { used: true, slot: 1, forEverything: true, first: { agentId: "claude_code" } } });

  // Once Cursor's account is permitted again, Check again launches the same stage rather than passing it over as done.
  h.env.KILN_CURSOR_FIXTURE = "personal";
  h.env.ANTHROPIC_API_KEY = "other-agent-canary";
  expect(await engine.checkAgain(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(engine.record.billing?.hold).toBeUndefined();
  expect(turns(root).slice(planTurns)).toHaveLength(1);
  expect(engine.startedSessionOf(key)).toMatchObject({ agentId: "cursor" });
  expect(h.claudeCalls()).toEqual([]);
});
