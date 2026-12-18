// `kiln model-defaults` beside an installed Antigravity CLI (Kiln Antigravity CLI AC-CHOOSE-06,
// AC-CHOOSE-07): a command whose choices name Antigravity nowhere doesn't wait on its reading, one
// that names it does, and a computer with neither Claude Code nor Codex prints the choice it
// starts with and writes nothing. The command runs in this process against stand-in `claude` and `agy`.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { METHOD_SKILLS } from "../agents/codex-metadata.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { createSandbox, fixtureAgentPath, installStandIns, type Sandbox } from "../test-support/git-repositories.js";
import { parseCommand } from "./help.js";
import { ANTIGRAVITY_NOT_READ, modelDefaultsCommand } from "./model-defaults-command.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

/**
 * A signed-in `agy` 1.5.32 offering Gemini 4 Hydrogen and Neon, whose `models` answers only once
 * the release file exists, so a test decides whether a reading of it can finish.
 */
function gatedAgy(directory: string, release: string): string {
  mkdirSync(directory, { recursive: true });
  const reply = (name: string, data: unknown) => JSON.stringify({ num_turns: 0, command: { name, data } });
  const skills = reply("skills", { skills: [...METHOD_SKILLS, "using-the-enso-method"].map(name => ({ name, path: `/skills/${name}/SKILL.md` })) });
  writeFileSync(join(directory, "agy"), `#!/bin/sh
case "$1" in
  --version) echo 1.5.32 ;;
  models) while [ ! -f '${release}' ]; do sleep 0.1; done; printf 'gemini-4-hydrogen-high\\tGemini 4 Hydrogen (High)\\ngemini-4-neon-low\\tGemini 4 Neon (Low)\\ngemini-4-neon-high\\tGemini 4 Neon (High)\\n' ;;
  usage) echo '{"command":{"name":"usage"},"groups":[]}' ;;
  -p) if [ "$2" = "/config" ]; then echo '${reply("config", { config: { toolPermission: "request-review" } })}'; else echo '${skills}'; fi ;;
  *) exit 3 ;;
esac
`);
  chmodSync(join(directory, "agy"), 0o755);
  return directory;
}

function setUp(withClaudeCode: boolean) {
  sandbox = createSandbox();
  const root = sandbox.root;
  const release = join(root, "agy-release");
  const scenario = join(root, "scenario.json");
  writeFileSync(scenario, JSON.stringify({ sessions: [] }));
  if (withClaudeCode) installStandIns(join(root, "bin"));
  const env: NodeJS.ProcessEnv = { ...sandbox.env, KILN_STANDIN_VERSION: "2.1.332", KILN_STANDIN_SCENARIO: scenario };
  env.PATH = fixtureAgentPath(env, ...(withClaudeCode ? [join(root, "bin")] : []), gatedAgy(join(root, "agy-bin"), release));
  const run = (args: string[]) => modelDefaultsCommand(parseCommand(["model-defaults", ...args]), env, root, () => Promise.reject(new Error("No PRD is named, so nothing goes to a controller.")));
  return { env, release, run };
}

type View = { mode: string; oneModel: Record<string, unknown>; rows: Record<string, { first: Record<string, unknown> }>; agents: { agentId: string; installed: boolean; families: unknown[]; modelListError?: string }[] };

it("doesn't wait on Antigravity CLI's reading when no choice names it, and waits when one does (AC-CHOOSE-07)", async () => {
  const { env, release, run } = setUp(true);
  // Antigravity's reading can't finish: the command still answers, with Kiln's choices on Claude Code and Codex as before.
  const shown = await run([]);
  expect(shown.answer.ok, JSON.stringify(shown.answer)).toBe(true);
  const view = shown.answer.data as View;
  expect(view.mode).toBe("recommended");
  expect(view.rows.demanding!.first).toMatchObject({ agentId: "claude_code", family: "fable", set: false });
  expect(view.agents.find(agent => agent.agentId === "antigravity")).toEqual({ agentId: "antigravity", agent: "Antigravity CLI", installed: true, readinessKnown: true, families: [], modelListError: ANTIGRAVITY_NOT_READ });
  expect(view.agents.find(agent => agent.agentId === "claude_code")).toMatchObject({ installed: true, families: expect.arrayContaining([expect.objectContaining({ family: "opus" })]) });
  // A change that names no Antigravity model doesn't wait either, its threshold included.
  expect((await run(["fallback", "--threshold", "80", "--agent", "antigravity"])).answer.ok).toBe(true);
  expect(JSON.parse(readFileSync(modelDefaultsPath(env), "utf8"))).toEqual({ schemaVersion: 6, fallback: { thresholds: { antigravity: 80 } } });

  // A change naming an Antigravity model waits for the list it is checked against, which arrives a moment later.
  setTimeout(() => writeFileSync(release, ""), 1500).unref();
  const saved = await run(["set", "--row", "mechanical", "--first-agent", "antigravity", "--first-model", "gemini-neon", "--first-effort", "high"]);
  expect(saved.answer.ok, JSON.stringify(saved.answer)).toBe(true);
  expect(JSON.parse(readFileSync(modelDefaultsPath(env), "utf8"))).toMatchObject({ rows: { mechanical: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" } } } });
  // And from then on the settings name it, so a plain read waits for its list too.
  const named = (await run([])).answer.data as View;
  expect(named.agents.find(agent => agent.agentId === "antigravity")).toMatchObject({ families: [expect.objectContaining({ family: "gemini-hydrogen" }), expect.objectContaining({ family: "gemini-neon" })] });
  expect(named.agents.find(agent => agent.agentId === "antigravity")).not.toHaveProperty("modelListError");
});

it("prints the Antigravity CLI choice a computer without Claude Code or Codex starts with, and writes nothing (AC-CHOOSE-06)", async () => {
  const { env, release, run } = setUp(false);
  writeFileSync(release, "");
  const shown = await run([]);
  expect(shown.answer.ok, JSON.stringify(shown.answer)).toBe(true);
  expect(shown.lead).toContain("How Kiln picks a model: One model for everything\nOne model: Antigravity CLI · Gemini Neon · high (Gemini 4 Neon), Kiln's default\n");
  expect(shown.answer.data as View).toMatchObject({ mode: "one_model", oneModel: { agentId: "antigravity", family: "gemini-neon", effort: "high", modelName: "Gemini 4 Neon", set: false } });
  expect(existsSync(modelDefaultsPath(env))).toBe(false);
});
