// AC-CLI-01 (Kiln Follow Your Run UI) through the built CLI: `kiln settings` saves a run's settings as
// the person's defaults and goes back to them on a real controller, `kiln model-defaults
// save-as-defaults` does the same for its models with no Kiln running, and `kiln status` gives a stop's
// command with Kiln open and closed. `kiln resume --all` is in ../engine/resume-all.integration.test.ts,
// which has the paused phases. Needs `dist/` (npm run build).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { modelDefaultsPath, prdSettingsPath } from "../models/model-defaults.js";
import { settingsDefaultsPath } from "../state/settings-defaults.js";
import { cliRunner } from "../test-support/built-cli.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { FOLDER } from "../test-support/fixture-documents.js";
import { fixtureAgentPath } from "../test-support/git-repositories.js";
import { terminalOffer } from "../test-support/terminal-offers.js";

let h: Harness | undefined;
let hosted: Awaited<ReturnType<typeof startFixtureController>> | undefined;
const close = async () => { hosted?.release(); await hosted?.server.close(); hosted = undefined; };
afterEach(async () => { await close(); await h?.cleanup(); h = undefined; });
const saved = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;

it("saves a run's settings and models as the defaults and goes back to them, and gives the stop's command, open and closed", async () => {
  const harness = h = await createHarness({ sessions: [{ actions: [{ result: "Which store pays the refund?" }] }] });
  await harness.engine.start({ refinementConfirmed: true }); await harness.engine.settled();
  hosted = await startFixtureController({ engine: harness.engine, folderName: FOLDER, featureName: "Returns", token: harness.engine.record.token });
  const cli = cliRunner(harness);
  const target = join(harness.repository, `docs/prds/${FOLDER}`);
  const status = async () => (await cli(["status", target, "--json"])).json();
  const sending = async (id: string, flags: string[]) => ["settings", target, "--command-id", id, "--only-if-status-matches", (await status()).status_token as string, ...flags, "--json"];
  const settings = async (id: string, ...flags: string[]) => { const args = await sending(id, flags); const answer = await cli(args); await harness.engine.commands.settled(); return { args, answer }; };
  const defaults = settingsDefaultsPath(harness.env);

  // The stop has the command its card has, as JSON and as text.
  const command = terminalOffer(harness.engine, "1")!;
  expect(command).toMatchObject({ kind: "reopens" });
  const drawn = "command" in command ? command.command : "";
  expect((await status()).stop).toMatchObject({ terminal_command: { kind: "reopens", command: drawn, state: "current" } });
  expect((await cli(["status", target])).stdout).toContain(`In a terminal, phase 1 (reopens its conversation):\n  ${drawn}\n`);

  // Nothing differs yet, so there is nothing to save; the refusal says so and writes nothing.
  const early = await settings("save-early", "--save-as-defaults");
  expect(early.answer.code, early.answer.stdout).toBe(3);
  expect(early.answer.json().errors).toEqual([expect.objectContaining({ code: "nothing_to_save" })]);
  expect(existsSync(defaults)).toBe(false);

  expect((await settings("own-1", "--resume-after-usage-limit", "off")).answer.code).toBe(0);
  const save = await settings("save-1", "--save-as-defaults");
  expect(save.answer.code, save.answer.stdout).toBe(0);
  expect(saved(defaults)).toMatchObject({ schemaVersion: 1, resumeAfterUsageLimit: false });
  expect(harness.engine.settingsTab.view().standing).toBe("defaults");
  // Sent again, it answers as it did, though the settings have changed since, and saves nothing.
  expect((await settings("own-2", "--resume-after-usage-limit", "on")).answer.code).toBe(0);
  const again = await cli(save.args);
  expect(again.code, again.stdout).toBe(0);
  expect((again.json().operation as { id: string }).id).toBe((save.answer.json().operation as { id: string }).id);
  expect(saved(defaults)).toMatchObject({ resumeAfterUsageLimit: false });

  expect((await settings("back-1", "--back-to-defaults")).answer.code).toBe(0);
  expect(harness.engine.record.settings.resumeAfterUsageLimit).toBe(false);
  expect(harness.engine.settingsTab.view().standing).toBe("defaults");

  // The two go alone.
  for (const flags of [["--save-as-defaults", "--back-to-defaults"], ["--save-as-defaults", "--keep-awake", "off"]]) {
    const refused = (await settings("both", ...flags)).answer;
    expect(refused.code, flags.join(" ")).toBe(2);
    expect(refused.json().errors, flags.join(" ")).toEqual([expect.objectContaining({ code: "invalid_input" })]);
  }

  // Kiln closed: the command is the last one it saved, marked so.
  await status();
  await close();
  expect((await status()).stop).toMatchObject({ terminal_command: { kind: "reopens", command: drawn, state: "stale", observed_at: expect.any(String), reason: "Controller disconnected; last-known command." } });
  expect((await cli(["status", target])).stdout).toMatch(/In a terminal, phase 1 \(reopens its conversation, last known .+\):/);

  // A PRD's own models become Model defaults without Kiln running, and the PRD follows them again.
  harness.env.PATH = fixtureAgentPath(harness.env, join(harness.sandbox.root, "bin"));
  const models = (...args: string[]) => cli(["model-defaults", ...args, "--prd", target, "--json"]);
  const nothing = await models("save-as-defaults");
  expect([nothing.code, nothing.json().errors], nothing.stdout).toEqual([3, [expect.objectContaining({ code: "nothing_to_save" })]]);
  const set = await models("set", "--row", "standard", "--first-agent", "claude_code", "--first-model", "sonnet", "--first-effort", "low");
  expect(set.code, set.stdout).toBe(0);
  expect(existsSync(prdSettingsPath(harness.stateDirectory))).toBe(true);
  const kept = await models("save-as-defaults");
  expect(kept.code, kept.stdout).toBe(0);
  expect(saved(modelDefaultsPath(harness.env))).toMatchObject({ rows: { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } } });
  expect(existsSync(prdSettingsPath(harness.stateDirectory))).toBe(false);
}, 90_000);
