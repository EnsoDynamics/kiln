// Cursor choices for requirements stages, and design stages' own row (Kiln Cursor CLI and Ordered
// Fallbacks, Phase 14): the page saves a Cursor model for one stage and remembers one for a skill,
// both stay in the Cursor catalog after Refresh, and a design stage takes its fallbacks from
// Refining the design. Real engine, local server and disposable Git; stand-in Claude Code and Cursor CLI.

import { readFileSync, symlinkSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { writeSettings } from "../test-support/model-choices.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { boundPort } from "../test-support/os-ports.js";
import { createGithubOrigin, git } from "../test-support/git-repositories.js";
import { runKilnCommand } from "../kiln-command.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { processStartTime } from "../platform/process-start-time.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; await h?.cleanup(); h = undefined; });

const folder = "count-boxes";
const stages = [
  ["prd-writing-standards", "Write the PRD", []], ["technical-design-writing-standards", "Technical design", []],
  ["review-technical-design", "Design review", []], ["autonomous-design-refinement", "Refine the design", ["design_ready"]],
  ["phase-split", "Phase plan", ["requirements_finished"]],
] as const;
const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: stages.map(([skill, title, reaches]) => ({ skill, title, reaches })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";

it("saves a Cursor model for a stage and remembers one for a skill from the page, keeps both in the catalog after Refresh, and routes design stages from Refining the design (AC-MODEL-01, AC-CHOICE-03, AC-MODEL-05, AC-CHOICE-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: "The method's stages:\n" + plan }, { exit: 0 }] }], sessions: [{ actions: [{ result: "I need a moment." }, { exit: 0 }] }] });
  const remote = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", remote.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", remote.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  const root = h.sandbox.root;
  const bin = join(root, "bin");
  Object.assign(h.tools, { cursor: installCursorPicker(bin) });
  Object.assign(h.env, { HOME: root, PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  writeSettings(h.env, { rows: {
    requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } },
    refining_design: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } },
  }, fallback: { use: "threshold", threshold: 95 } });
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  await waitFor(() => engine.planView().status === "read", 30_000);
  const model = (key: string) => buildSnapshot(engine).requirements!.rows.find(row => row.key === key)!.model!;

  // AC-CHOICE-04: a design stage's fallbacks come from Refining the design; a PRD stage's from Requirements stages.
  expect(model("autonomous-design-refinement#1").fallbacks).toMatchObject([{ slot: 1, choice: { agent: "Cursor CLI" } }]);
  // Its standings, which Start and the billing cards read, list the same fallback.
  expect(model("autonomous-design-refinement#1").choices).toMatchObject([{ slot: 0, choice: { agent: "Claude Code" } }, { slot: 1, choice: { agent: "Cursor CLI" } }]);
  expect(model("prd-writing-standards#1").fallbacks).toMatchObject([{ slot: 1, choice: { agent: "Codex" } }]);
  // AC-ROUTE-05: Start's route check reads the same rows. Under Always, only Refining the design's unready Codex fallback holds it.
  writeSettings(h.env, { rows: {
    requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } },
    refining_design: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } },
  }, fallback: { use: "everything" } });
  engine.modelChoicesChanged();
  expect(engine.modelsProblem).toContain("Codex");
  writeSettings(h.env, { rows: {
    requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } },
    refining_design: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } },
  }, fallback: { use: "threshold", threshold: 95 } });
  engine.modelChoicesChanged();

  // The run starts on qualified choices, and its first stage stops for the person.
  const started = await engine.start();
  expect(started, JSON.stringify(started)).toMatchObject({ ok: true });
  await engine.settled();
  expect(engine.stoppedPhaseKey()).toMatch(/^req-/);
  server = await startLocalServer({ engine, port: 0, folderName: folder, featureName: folder, token: engine.record.token });
  const origin = `http://127.0.0.1:${boundPort(server.address)}`;
  const post = async (body: unknown) => (await fetch(`${origin}/api/model`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" }, body: JSON.stringify(body) })).status;

  // AC-MODEL-01, AC-CHOICE-03: a stage takes a Cursor configuration for this PRD, and another is remembered for its skill as Cursor.
  expect(await post({ target: { stage: "technical-design-writing-standards#1" }, choice: { agentId: "cursor", model: "composer-2.5", parameters: { fast: true } } })).toBe(200);
  expect(model("technical-design-writing-standards#1")).toMatchObject({ from: "changed", choice: { agent: "Cursor CLI" } });
  const opusLaunch = "claude-opus-4-8[context=1m,effort=high,fast=false,thinking=true]";
  // The page's model search lists every configuration of Claude Opus 4.8 before one is picked.
  const presets = await fetch(`${origin}/api/cursor-presets?model=claude-opus-4-8`, { headers: { Origin: origin, "X-Kiln-Token": engine.record.token } });
  const presetValues = ((await presets.json()) as { entries: { value: string }[] }).entries.map(entry => entry.value);
  expect(presetValues).toContain(opusLaunch);
  const opus = { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false, thinking: true, effort: "high" } };
  expect(await post({ target: { stage: "review-technical-design#1" }, choice: opus, remember: true })).toBe(200);
  expect(JSON.parse(readFileSync(modelDefaultsPath(h.env), "utf8")).skills).toMatchObject({ "review-technical-design": opus });
  expect(model("review-technical-design#1")).toMatchObject({ from: "saved", choice: { agent: "Cursor CLI" } });
  expect(await post({ target: { stage: "review-technical-design#1" }, choice: { agentId: "cursor", model: "composer-2.5" } })).toBe(400);

  // AC-CHOICE-03 from a terminal: `kiln model --stage` saves a Cursor configuration for a stage, and with --remember for its skill.
  writeJsonAtomically(join(h.stateDirectory, "instance.lock"), { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server.address) });
  let log = "";
  const context = { cwd: h.repository, env: h.env, stdout: { write: (text: string) => log += text }, stderr: { write: (text: string) => log += text } };
  const prdPath = join(h.repository, "source-material", folder);
  const kiln = async (args: string[]) => { log = ""; const code = await runKilnCommand(args, context); return { code, log }; };
  const token = async () => JSON.parse((await kiln(["status", prdPath, "--json"])).log).status_token as string;
  const fast = await kiln(["model", prdPath, "--stage", "autonomous-design-refinement#1", "--agent", "cursor", "--model", "composer-2.5[fast=true]", "--only-if-status-matches", await token(), "--command-id", "draft-on-composer", "--json"]);
  expect(fast.code, fast.log).toBe(0);
  await engine.commands.settled();
  expect(model("autonomous-design-refinement#1")).toMatchObject({ from: "changed", choice: { agent: "Cursor CLI" } });
  const remembered = await kiln(["model", prdPath, "--stage", "phase-split#1", "--agent", "cursor", "--model", opusLaunch, "--remember", "--only-if-status-matches", await token(), "--command-id", "plan-on-opus", "--json"]);
  expect(remembered.code, remembered.log).toBe(0);
  await engine.commands.settled();
  expect(JSON.parse(readFileSync(modelDefaultsPath(h.env), "utf8")).skills).toMatchObject({ "phase-split": opus });

  // AC-MODEL-05: after Refresh, the catalog still offers both saved configurations, so neither reads as withdrawn.
  await engine.refreshAgents();
  await waitFor(() => !engine.readers.cursor.state.pending && !!engine.readers.cursor.state.models);
  const values = engine.readers.cursor.state.models!.map(entry => entry.value);
  expect(values).toEqual(expect.arrayContaining(["composer-2.5[fast=true]", opusLaunch]));
  expect(model("technical-design-writing-standards#1").problem).toBeUndefined();
  expect(model("review-technical-design#1").problem).toBeUndefined();
  expect(model("phase-split#1")).toMatchObject({ from: "saved", choice: { agent: "Cursor CLI" } });
  expect(model("phase-split#1").problem).toBeUndefined();
});
