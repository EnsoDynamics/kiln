// Antigravity CLI picked for a single activity or requirements stage, and remembered for a skill
// (Kiln Antigravity CLI AC-CHOOSE-01): from the page's API (`POST /api/model`, what a row's
// Change sends) and from a terminal (`kiln model`, through the run's control API). Real engine,
// local server and Git; the stand-in `agy` and Claude Code.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { runKilnCommand } from "../kiln-command.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import type { LocalServer } from "../server/local-server.js";
import { antigravityHarness } from "../test-support/antigravity-engine.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { landingSession, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import type { AgySession } from "../test-support/agy-stand-in.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); h = undefined; });

const NEON_MEDIUM = { agentId: "antigravity", model: "gemini-neon", effort: "medium" };
const HYDROGEN_HIGH = { agentId: "antigravity", model: "gemini-hydrogen", effort: "high" };
/** A phase's work as the stand-in `agy` does it. */
const landing = (file: string): AgySession => ({ turns: [[{ skill: "implement-from-requirements" }, { write: { path: file, content: "work\n" } }, { close: true }, { commit: `feat: ${file}` }, { push: true }, { text: "Phase landed." }]] });
const shownAs = (name: string, effort: string) => ({ from: "changed", choice: { agentId: "antigravity", agent: "Antigravity CLI", modelName: name, effort } });

/** The engine served as a running Kiln is, with the page's API and `kiln` reaching it from a terminal. */
async function serve(engine: Engine, folder: string, prdPath: string) {
  const hosted = await startFixtureController({ engine, folderName: folder, featureName: folder, token: engine.record.token });
  server = hosted.server; release = hosted.release;
  const origin = `http://127.0.0.1:${hosted.port}`;
  const post = async (body: unknown) => { const response = await fetch(`${origin}/api/model`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: response.status, body: await response.json() as Record<string, unknown> }; };
  let log = "";
  const context = { cwd: h!.repository, env: h!.env, stdout: { write: (text: string) => log += text }, stderr: { write: (text: string) => log += text } };
  const kiln = async (args: string[]) => { log = ""; const code = await runKilnCommand(args, context); await engine.commands.settled(); return { code, log }; };
  const token = async () => JSON.parse((await kiln(["status", prdPath, "--json"])).log).status_token as string;
  let commands = 0;
  const model = async (...args: string[]) => kiln(["model", prdPath, ...args, "--only-if-status-matches", await token(), "--command-id", `antigravity-choice-${++commands}`, "--json"]);
  return { post, model };
}

it("picks Antigravity CLI for one phase from the page and from a terminal, and each phase launches on its pick (AC-CHOOSE-01)", async () => {
  // Phase 1 runs on Claude Code, held until the picks are made; 2b and 3 then run on Antigravity CLI.
  const release1 = join(tmpdir(), `antigravity-choice-${process.pid}-${Date.now()}`);
  const held = landingSession("src/one.txt"); held.actions.unshift({ waitForFile: release1 });
  const made = await antigravityHarness([landing("src/two-b.txt"), landing("src/three.txt")], {}, { sessions: [held, pullRequestSession()], choose: false });
  h = made.h; const engine = made.engine; const agy = made.agy;
  await engine.refreshAgents();
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => engine.latestSession("1") !== undefined);
  const { post, model } = await serve(engine, "customer-returns", join(h.repository, "docs", "prds", "customer-returns"));
  const row = (id: string) => (buildSnapshot(engine).activities ?? []).find(one => one.id === id)!;

  // A row's Change sends this.
  expect(await post({ target: { phase: "3" }, choice: NEON_MEDIUM })).toMatchObject({ status: 200, body: { ok: true } });
  expect(engine.record.settings.modelChoices.phases["3"]).toEqual(NEON_MEDIUM);
  expect(row("3").model).toMatchObject(shownAs("Gemini 4 Neon", "medium"));
  // `kiln model --phase` from a terminal, through the run's control API.
  const picked = await model("--phase", "2b", "--agent", "antigravity", "--model", "gemini-hydrogen", "--effort", "high");
  expect(picked.code, picked.log).toBe(0);
  expect(engine.record.settings.modelChoices.phases["2b"]).toEqual(HYDROGEN_HIGH);
  expect(row("2b").model).toMatchObject(shownAs("Gemini 4 Hydrogen", "high"));

  writeFileSync(release1, "");
  await engine.settled();
  rmSync(release1, { force: true });
  expect(engine.latestSession("2b")).toMatchObject({ agentId: "antigravity", model: "gemini-hydrogen", effort: "high" });
  expect(engine.latestSession("3")).toMatchObject({ agentId: "antigravity", model: "gemini-neon", effort: "medium" });
  expect(agy.prompts().map(one => [one.model, one.thought_level])).toEqual([["gemini-4-hydrogen", "high"], ["gemini-4-neon", "medium"]]);
  expect(engine.latestSession("1")).toMatchObject({ agentId: "claude_code" });
}, 180_000);

it("picks Antigravity CLI for one requirements stage and remembers it for a skill, from the page and from a terminal (AC-CHOOSE-01)", async () => {
  const folder = "count-boxes";
  const stages = [["prd-writing-standards", "Write the PRD", []], ["technical-design-writing-standards", "Technical design", []], ["review-technical-design", "Design review", []], ["autonomous-design-refinement", "Refine the design", ["design_ready"]], ["phase-split", "Phase plan", ["requirements_finished"]]] as const;
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: stages.map(([skill, title, reaches]) => ({ skill, title, reaches })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  const made = await antigravityHarness([], {}, { sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: "The method's stages:\n" + plan }, { exit: 0 }] }], sessions: [{ actions: [{ result: "I need a moment." }, { exit: 0 }] }], choose: false, skills: stages.map(([skill]) => skill) });
  h = made.h; const engine = made.engine;
  await engine.refreshAgents();
  await waitFor(() => engine.planView().status === "read", 30_000);
  expect(await engine.start()).toMatchObject({ ok: true });
  await engine.settled();
  const { post, model } = await serve(engine, folder, join(h.repository, "source-material", folder));
  const row = (key: string) => buildSnapshot(engine).requirements!.rows.find(one => one.key === key)!.model!;
  const remembered = () => JSON.parse(readFileSync(modelDefaultsPath(h!.env), "utf8")).skills as Record<string, unknown>;

  // One stage, from the page and from a terminal.
  expect(await post({ target: { stage: "technical-design-writing-standards#1" }, choice: NEON_MEDIUM })).toMatchObject({ status: 200 });
  expect(row("technical-design-writing-standards#1")).toMatchObject(shownAs("Gemini 4 Neon", "medium"));
  const picked = await model("--stage", "autonomous-design-refinement#1", "--agent", "antigravity", "--model", "gemini-hydrogen", "--effort", "high");
  expect(picked.code, picked.log).toBe(0);
  expect(row("autonomous-design-refinement#1")).toMatchObject(shownAs("Gemini 4 Hydrogen", "high"));
  // Remembered for its skill, from the page and from a terminal: saved to Model defaults for every PRD.
  expect(await post({ target: { stage: "review-technical-design#1" }, choice: HYDROGEN_HIGH, remember: true })).toMatchObject({ status: 200 });
  const kept = await model("--stage", "phase-split#1", "--agent", "antigravity", "--model", "gemini-neon", "--effort", "medium", "--remember");
  expect(kept.code, kept.log).toBe(0);
  expect(remembered()).toEqual({ "review-technical-design": { agentId: "antigravity", family: "gemini-hydrogen", effort: "high" }, "phase-split": { agentId: "antigravity", family: "gemini-neon", effort: "medium" } });
  expect(row("review-technical-design#1")).toMatchObject({ from: "saved", choice: { agent: "Antigravity CLI", modelName: "Gemini 4 Hydrogen", effort: "high" } });
  expect(row("phase-split#1")).toMatchObject({ from: "saved", choice: { agent: "Antigravity CLI", modelName: "Gemini 4 Neon", effort: "medium" } });
}, 180_000);
