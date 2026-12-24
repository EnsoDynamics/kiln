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
import { findExecutable } from "../platform/helper-process.js";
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

// Kiln runs Cursor only on macOS with tmux; elsewhere Cursor is never ready, so the route checks this test makes can't pass.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("saves a Cursor model for a stage and remembers one for a skill from the page, keeps both in the catalog after Refresh, and routes design stages from Refining the design (AC-MODEL-01, AC-CHOICE-03, AC-MODEL-05, AC-CHOICE-04)", async () => {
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

  // AC-MODEL-01, AC-CHOICE-03: a stage takes a Cursor configuration for this PRD, one the catalog hasn't loaded yet, and another is remembered for its skill as Cursor.
  expect(engine.readers.cursor.state.models!.map(entry => entry.value)).not.toContain("composer-2.5[fast=true]");
  expect(await post({ target: { stage: "technical-design-writing-standards#1" }, choice: { agentId: "cursor", model: "composer-2.5", parameters: { fast: true } } })).toBe(200);
  expect(model("technical-design-writing-standards#1")).toMatchObject({ from: "changed", choice: { agent: "Cursor CLI" } });
  const opusLaunch = "claude-opus-4-8[context=1m,effort=high,fast=false,thinking=true]";
  const opus = { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false, thinking: true, effort: "high" } };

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
  // The 1m context is a configuration the catalog hasn't loaded yet: the command looks it up, as the page does, rather than calling it withdrawn.
  expect(engine.readers.cursor.state.models!.map(entry => entry.value)).not.toContain(opusLaunch);
  const remembered = await kiln(["model", prdPath, "--stage", "phase-split#1", "--agent", "cursor", "--model", opusLaunch, "--remember", "--only-if-status-matches", await token(), "--command-id", "plan-on-opus", "--json"]);
  expect(remembered.code, remembered.log).toBe(0);
  await engine.commands.settled();
  expect(JSON.parse(readFileSync(modelDefaultsPath(h.env), "utf8")).skills).toMatchObject({ "phase-split": opus });

  // The page's model search lists every configuration of Claude Opus 4.8 before one is picked, and remembers one for a skill.
  const presets = await fetch(`${origin}/api/cursor-presets?model=claude-opus-4-8`, { headers: { Origin: origin, "X-Kiln-Token": engine.record.token } });
  const presetValues = ((await presets.json()) as { entries: { value: string }[] }).entries.map(entry => entry.value);
  expect(presetValues).toContain(opusLaunch);
  expect(await post({ target: { stage: "review-technical-design#1" }, choice: opus, remember: true })).toBe(200);
  expect(JSON.parse(readFileSync(modelDefaultsPath(h.env), "utf8")).skills).toMatchObject({ "review-technical-design": opus });
  expect(model("review-technical-design#1")).toMatchObject({ from: "saved", choice: { agent: "Cursor CLI" } });
  expect(await post({ target: { stage: "review-technical-design#1" }, choice: { agentId: "cursor", model: "composer-2.5" } })).toBe(400);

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

it("remembers a Cursor configuration through POST /api/model-defaults, reads each remembered configuration whole on the page's API and `kiln model-defaults`, and keeps Model defaults' Cursor choices in the catalog after Refresh while the PRD has its own settings (AC-CHOICE-03, AC-MODEL-01, AC-MODEL-05)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: "The method's stages:\n" + plan }, { exit: 0 }] }], sessions: [] });
  const root = h.sandbox.root;
  const bin = join(root, "bin");
  Object.assign(h.tools, { cursor: installCursorPicker(bin) });
  Object.assign(h.env, { HOME: root, PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  writeSettings(h.env, { skills: { "phase-split": { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } });
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  await waitFor(() => engine.planView().status === "read", 30_000);
  // AC-ROUTE-05, AC-SPEND-02: only the plan names the stage this choice is saved for, and its billing is read with no Refresh once it arrives.
  await waitFor(() => !!engine.billing.routeView({ agentId: "cursor", model: "composer-2.5[fast=false]" }).next, 10_000);
  server = await startLocalServer({ engine, port: 0, folderName: folder, featureName: folder, token: engine.record.token });
  const origin = `http://127.0.0.1:${boundPort(server.address)}`;
  const headers = { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" };
  const defaults = async (body: unknown) => { const response = await fetch(`${origin}/api/model-defaults`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: response.status, body: await response.json() as Record<string, unknown> }; };
  const values = () => engine.readers.cursor.state.models!.map(entry => entry.value);

  // Two configurations of one model, the 1m context not yet in the catalog: each is looked up and saved whole.
  const oneM = { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false, thinking: true, effort: "high" } };
  const threeHundredK = { ...oneM, parameters: { ...oneM.parameters, context: "300k" } };
  const oneMLaunch = "claude-opus-4-8[context=1m,effort=high,fast=false,thinking=true]";
  expect(values()).not.toContain(oneMLaunch);
  // Kiln Run It Again AC-PAGE-04: a configuration picked for an audit alone, staged with its launch and then kept on the audit, is offered for as long as the audit has it.
  const reread = async () => { await engine.refreshAgents(); await waitFor(() => !engine.readers.cursor.state.pending && !!engine.readers.cursor.state.models); return values(); };
  const { auditLaunches } = engine as unknown as { auditLaunches: Map<string, unknown> };
  auditLaunches.set("audit-d1", { pick: { ...oneM, modelName: "Opus 4.8" } });
  expect(await reread()).toContain(oneMLaunch);
  auditLaunches.clear();
  engine.record.completionAudits = { activities: [{ activityId: "d1", kind: "delivery_audit", runOn: { ...oneM, modelName: "Opus 4.8", fromSession: "s-1" } }] } as never;
  expect(await reread()).toContain(oneMLaunch);
  delete engine.record.completionAudits;
  expect(await reread()).not.toContain(oneMLaunch);
  const saved = await defaults({ remember: { skill: "phase-split", choice: oneM } });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  expect((await defaults({ remember: { skill: "review-technical-design", choice: threeHundredK } })).status).toBe(200);
  expect(JSON.parse(readFileSync(modelDefaultsPath(h.env), "utf8")).skills).toMatchObject({ "phase-split": oneM, "review-technical-design": threeHundredK });
  const incomplete = await defaults({ remember: { skill: "phase-split", choice: { agentId: "cursor", model: "claude-opus-4-8" } } });
  expect(incomplete).toEqual({ status: 400, body: { ok: false, reason: "A Cursor choice takes model and parameters." } });
  // A configuration the account doesn't offer is still refused after the lookup, and nothing is saved.
  const before = readFileSync(modelDefaultsPath(h.env), "utf8");
  const unoffered = await defaults({ remember: { skill: "phase-split", choice: { ...oneM, parameters: { ...oneM.parameters, context: "9m" } } } });
  expect(unoffered.status).toBe(422);
  expect(unoffered.body.reason).toContain("Cursor no longer offers claude-opus-4-8[context=9m,");
  expect(readFileSync(modelDefaultsPath(h.env), "utf8")).toBe(before);

  // GET /api/model-defaults returns each configuration whole, and names them apart.
  const read = await (await fetch(`${origin}/api/model-defaults`, { headers })).json() as { skills: { skill: string; name: string; parameters?: Record<string, unknown> }[] };
  const bySkill = Object.fromEntries(read.skills.map(one => [one.skill, one]));
  expect(bySkill["phase-split"]).toMatchObject({ agentId: "cursor", model: "claude-opus-4-8", parameters: oneM.parameters, name: oneMLaunch, modelName: "Opus 4.8 · context=1m, fast=false, thinking=true, effort=high" });
  expect(bySkill["review-technical-design"]).toMatchObject({ parameters: threeHundredK.parameters, name: "claude-opus-4-8[context=300k,effort=high,fast=false,thinking=true]" });

  // `kiln model-defaults`, as text and as JSON, shows the same.
  let log = "";
  const context = { cwd: h.repository, env: h.env, stdout: { write: (text: string) => log += text }, stderr: { write: (text: string) => log += text } };
  expect(await runKilnCommand(["model-defaults"], context), log).toBe(0);
  expect(log).toMatch(new RegExp(`Saved for every PRD, phase-split: Cursor CLI · ${oneMLaunch.replace(/[[\]]/g, "\\$&")} \\(Opus 4\\.8 · context=1m[^)]*\\)`));
  expect(log).toContain("Saved for every PRD, review-technical-design: Cursor CLI · claude-opus-4-8[context=300k,");
  log = "";
  expect(await runKilnCommand(["model-defaults", "--json"], context), log).toBe(0);
  expect((JSON.parse(log) as { data: { skills: unknown[] } }).data.skills).toEqual(expect.arrayContaining([expect.objectContaining({ skill: "phase-split", parameters: oneM.parameters, name: oneMLaunch })]));

  // AC-MODEL-05: with this PRD on settings of its own, Refresh still reads Model defaults' remembered configurations, so the stage that uses one isn't called withdrawn.
  const own = await defaults({ save: { target: "this_prd", changes: { fallback: { use: "threshold", threshold: 90 } } } });
  expect(own.body, JSON.stringify(own.body)).toMatchObject({ source: "prd", saved: { target: "this_prd" } });
  // A row changed in Model defaults afterwards, which the Every PRD view shows, is read on Refresh too.
  const fastComposer = { agentId: "cursor", model: "composer-2.5", parameters: { fast: true } };
  expect((await defaults({ save: { target: "every_prd", changes: { rows: { audits: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: fastComposer } } } } })).status).toBe(200);
  await engine.refreshAgents();
  await waitFor(() => !engine.readers.cursor.state.pending && !!engine.readers.cursor.state.models);
  expect(values()).toEqual(expect.arrayContaining([oneMLaunch, "composer-2.5[fast=true]"]));
  const stage = buildSnapshot(engine).requirements!.rows.find(row => row.key === "phase-split#1")!.model!;
  expect(stage).toMatchObject({ from: "saved", choice: { agent: "Cursor CLI" } });
  expect(stage.problem).toBeUndefined();
});
