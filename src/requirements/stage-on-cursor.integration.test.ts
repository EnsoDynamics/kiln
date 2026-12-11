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

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
const tmux = process.platform === "darwin" && !!findExecutable("tmux", process.env);
const turns = (root: string) => existsSync(join(root, "cursor-turns.jsonl")) ? readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { chat: string; resume?: boolean; model: string; prompt: string }) : [];

it.skipIf(!tmux)("launches a requirements stage on its saved Cursor configuration and resumes it on the same chat with the same configuration (AC-MODEL-02)", async () => {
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
