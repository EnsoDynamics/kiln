// A computer with Antigravity CLI and neither Claude Code nor Codex (Kiln Antigravity CLI
// AC-CHOOSE-06): while no model choice is saved, the settings in force are One model for everything
// on Antigravity CLI's start choice, for the run's own choice, the page's settings and the fallback
// setting in force, and nothing is written. Real engine, stand-in `agy`; no session is launched.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import { METHOD_SKILLS } from "../agents/codex-metadata.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { buildSnapshot } from "./snapshot.js";
import { Engine } from "./engine.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

/** A signed-in `agy` 1.5.32 offering Gemini 4 Hydrogen and Neon, with every method skill loaded; or one that only says to sign in. */
function standInAgy(root: string, signedOut = false): string {
  const executable = join(root, "agy");
  const skills = JSON.stringify({ num_turns: 0, command: { name: "skills", data: { skills: [...METHOD_SKILLS, "using-the-enso-method"].map(name => ({ name, path: `/skills/${name}/SKILL.md` })) } } });
  const config = JSON.stringify({ num_turns: 0, command: { name: "config", data: { config: { useG1Credits: false, toolPermission: "request-review" } } } });
  writeFileSync(executable, `#!/bin/sh
case "$1" in
  --version) echo 1.5.32 ;;
  models) ${signedOut ? `echo "Please sign in to use Antigravity CLI." >&2; exit 1` : `printf 'gemini-4-hydrogen-high\\tGemini 4 Hydrogen (High)\\ngemini-4-neon-low\\tGemini 4 Neon (Low)\\ngemini-4-neon-high\\tGemini 4 Neon (High)\\n'`} ;;
  usage) echo '{"command":{"name":"usage"},"groups":[]}' ;;
  -p) if [ "$2" = "/config" ]; then echo '${config}'; else echo '${skills}'; fi ;;
  *) exit 3 ;;
esac
`);
  chmodSync(executable, 0o755);
  return executable;
}

/** The harness's engine again, on a computer where only Antigravity CLI is installed. */
async function onlyAntigravity(signedOut = false): Promise<Engine> {
  h = await createHarness({ sessions: [] });
  const agy = standInAgy(h.sandbox.root, signedOut);
  const record = h.engine.record; const paths = h.engine.paths; h.engine.close();
  h.engine = new Engine({ paths, record, tools: { ...h.tools, claude: join(h.sandbox.root, "missing-claude"), antigravity: agy }, env: h.env, stateDirectory: h.stateDirectory });
  await h.engine.refreshAgents();
  return h.engine;
}

it("starts on One model for everything with Antigravity CLI's start choice while no model choice is saved, and writes nothing (AC-CHOOSE-06)", async () => {
  const engine = await onlyAntigravity();
  const start = { agentId: "antigravity", model: "gemini-neon", modelName: "Gemini 4 Neon", effort: "high", from: "one_model" };
  for (const key of ["1", "2", "delivery_audit", "pull_request"]) expect(engine.notStartedChoice(key), key).toMatchObject(start);
  expect(engine.notStartedChoice("1").problem).toBeUndefined();
  expect(engine.fallbackOf("1")).toBeUndefined();
  expect(buildSnapshot(engine).settings.models).toMatchObject({ source: "defaults", mode: "one_model" });
  expect(buildSnapshot(engine).modelsTab.table).toMatchObject({ mode: "one_model", oneModel: { agentId: "antigravity", agent: "Antigravity CLI", family: "gemini-neon", modelName: "Gemini 4 Neon", effort: "high" } });
  expect(engine.isNeeded("antigravity")).toBe(true);
  expect(existsSync(modelDefaultsPath(h!.env))).toBe(false);

  // A threshold and the fallback setting saved on their own aren't a model choice and aren't in force under one model: the computer stays on Antigravity.
  mkdirSync(dirname(modelDefaultsPath(h!.env)), { recursive: true });
  writeFileSync(modelDefaultsPath(h!.env), JSON.stringify({ schemaVersion: 6, fallback: { use: "threshold", thresholds: { antigravity: 80 } } }), { mode: 0o600 });
  expect(engine.notStartedChoice("1")).toMatchObject(start);
  expect(engine.fallbackThresholds).toBeUndefined();
  expect(buildSnapshot(engine).modelsTab.table).toMatchObject({ mode: "one_model", oneModel: { agentId: "antigravity", family: "gemini-neon" } });

  // A saved mode is a model choice: Model for each kind of work then runs its rows, and the threshold setting comes into force.
  writeFileSync(modelDefaultsPath(h!.env), JSON.stringify({ schemaVersion: 6, mode: "recommended", fallback: { use: "threshold", thresholds: { antigravity: 80 } } }), { mode: 0o600 });
  expect(engine.notStartedChoice("1")).toMatchObject({ from: "model_defaults" });
  expect(engine.fallbackThresholds).toMatchObject({ antigravity: 80 });
  expect(buildSnapshot(engine).settings.models.mode).toBe("recommended");
});

it("shows the start choice without a model while Antigravity CLI isn't signed in, and Start gives the sign-in instruction (AC-CHOOSE-06)", async () => {
  const engine = await onlyAntigravity(true);
  expect(engine.notStartedChoice("1")).toMatchObject({ agentId: "antigravity", modelName: "", from: "one_model", problem: ANTIGRAVITY_NOT_SIGNED_IN });
  expect(engine.notStartedChoice("1").model).toBeUndefined();
  const one = buildSnapshot(engine).modelsTab.table!.oneModel;
  expect(one).toMatchObject({ agentId: "antigravity", family: "", problem: ANTIGRAVITY_NOT_SIGNED_IN });
  expect(one).not.toHaveProperty("modelName");
  const started = await engine.start({ refinementConfirmed: true });
  expect(started).toMatchObject({ ok: false });
  expect(JSON.stringify([started, buildSnapshot(engine)])).toContain(ANTIGRAVITY_NOT_SIGNED_IN);
  expect(existsSync(modelDefaultsPath(h!.env))).toBe(false);
});
