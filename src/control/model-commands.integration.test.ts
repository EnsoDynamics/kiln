// `kiln model` and `kiln model-defaults` through the built CLI (Kiln Phase Model Tiers AC-PICK-05,
// AC-DEFAULT-05): `kiln model` changes a phase that hasn't started, and the Audits choice, on a
// real controller under the status token and a command ID, listed among status's controls and
// refused for a phase Kiln doesn't build or one that has started; `kiln model-defaults` prints and
// changes Model defaults with no PRD path and no running Kiln, with the page's refusals, and with
// `--prd` reads and saves one PRD's own settings (Kiln Model Modes AC-CLI-01). Needs `dist/`
// (npm run build).
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import { NEW_PHASES_ON_THESE } from "../engine/models-tab.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { FOLDER } from "../test-support/fixture-documents.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { boundPort } from "../test-support/os-ports.js";
import { fixtureAgentPath } from "../test-support/git-repositories.js";
import { processStartTime } from "../platform/process-start-time.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { readPrdRecord } from "../state/records.js";
import { modelDefaultsPath, prdSettingsPath, REMOVED_PREFLIGHT_PR, REMOVED_PREFLIGHT_PR_ROW } from "../models/model-defaults.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { METHOD_SKILLS } from "../agents/codex-metadata.js";

let h: Harness;
let server: LocalServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; await h?.cleanup(); });
const target = () => join(h.repository, `docs/prds/${FOLDER}`);

// A standalone command discovers executables on PATH. Use the harness providers and the system Git.
function useFixtureAgents() {
  const codex = installCodexMetadataFixture(h.sandbox);
  codex.set({ models: [["gpt-6.2-astra", ["low", "high", "xhigh"]], ["gpt-6.2-sol", ["low", "high", "xhigh"]]] });
  Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA, PATH: fixtureAgentPath(h.env, join(h.sandbox.root, "bin"), join(h.sandbox.root, "codex-bin")) });
}

/** A signed-in `agy` 1.5.32 on PATH, offering Gemini 4 Neon with every method skill loaded, or one signed out (Kiln Antigravity CLI). */
function standInAgy(directory: string, signedOut = false): string {
  mkdirSync(directory, { recursive: true });
  const command = (name: string, data: unknown) => JSON.stringify({ num_turns: 0, command: { name, data } });
  const skills = command("skills", { skills: [...METHOD_SKILLS, "using-the-enso-method"].map(name => ({ name, path: `/skills/${name}/SKILL.md` })) });
  writeFileSync(join(directory, "agy"), `#!/bin/sh
case "$1" in
  --version) echo 1.5.32 ;;
  models) ${signedOut ? `echo "Please sign in to use Antigravity CLI." >&2; exit 1` : `printf 'gemini-4-neon-high\\tGemini 4 Neon (High)\\n'`} ;;
  usage) echo '{}' ;;
  -p) if [ "$2" = "/config" ]; then echo '${command("config", { config: { toolPermission: "request-review" } })}'; else echo '${skills}'; fi ;;
  *) exit 3 ;;
esac
`);
  chmodSync(join(directory, "agy"), 0o755);
  return directory;
}

async function cli(args: string[], nodeArgs: string[] = []) {
  const child = spawn(process.execPath, [...nodeArgs, fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: h.sandbox.root, env: h.env, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = ""; let stderr = ""; child.stdout.on("data", data => stdout += String(data)); child.stderr.on("data", data => stderr += String(data));
  const watchdog = setTimeout(() => child.kill("SIGKILL"), 30000);
  const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); }).finally(() => clearTimeout(watchdog));
  expect(stderr).toBe(""); return { code, stdout, json: () => JSON.parse(stdout) as Record<string, unknown> };
}

/** Phase 1 answers and stops at Needs you, so it has started; the rest of the plan hasn't. */
async function stopped() {
  h = await createHarness({ sessions: [{ actions: [{ result: "I think this is done." }] }] });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  expect(h.engine.stoppedPhaseKey()).toBe("1");
  await serve();
}
/** Kiln running for the PRD, as a command finds it. */
async function serve() {
  useFixtureAgents();
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: FOLDER, featureName: "Returns", token: h.engine.record.token });
  writeJsonAtomically(join(h.stateDirectory, "instance.lock"), { modelSettingsSchema: 3, pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server.address) });
}
async function token(): Promise<string> {
  const status = await cli(["status", target(), "--json"]); expect(status.code, status.stdout).toBe(0);
  return status.json().status_token as string;
}

it("changes a phase that hasn't started and the Audits choice from a terminal, refusing the started phase and one Kiln doesn't build", async () => {
  await stopped();
  const status = (await cli(["status", target(), "--json"])).json();
  expect((status.controls as { name: string; available: boolean }[]).find(control => control.name === "model")).toMatchObject({ name: "model", available: true, required_inputs: ["PRD-path", "--phase | --stage | --audits | --preflight | --pull-request", "--agent --model [--effort] | --use-default", "--only-if-status-matches", "--command-id"] });
  // Each activity carries its tier and model as the snapshot does, so a bot can read whether its phase can change.
  const progress = (key: string) => (status.plan_models as { id: string; model: { state: string; change?: { available: boolean; reason?: string } } | null }[]).find(row => row.id === key);
  expect(progress("2b")?.model).toMatchObject({ state: "will_run_on", change: { available: true } });
  expect(progress("1")?.model).toMatchObject({ state: "running_on" });
  expect(progress("1")?.model?.change).toBeUndefined();

  const changed = await cli(["model", target(), "--phase", "2b", "--agent", "claude_code", "--model", "haiku", "--effort", "low", "--only-if-status-matches", await token(), "--command-id", "phase-2b-haiku", "--json"]);
  expect(changed.code, changed.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.phases["2b"]).toEqual({ agentId: "claude_code", model: "haiku", effort: "low" });

  const started = await cli(["model", target(), "--phase", "1", "--agent", "claude_code", "--model", "haiku", "--effort", "low", "--only-if-status-matches", await token(), "--command-id", "phase-1-haiku", "--json"]);
  expect(started.code).toBe(3);
  expect(started.json().errors).toEqual([expect.objectContaining({ code: "control_unavailable", message: "Phase 1 has started, so it keeps the agent, model and effort it started on." })]);

  const phaseBack = await cli(["model", target(), "--phase", "2b", "--use-default", "--only-if-status-matches", await token(), "--command-id", "phase-2b-default", "--json"]);
  expect(phaseBack.code, phaseBack.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.phases["2b"]).toBe("default");

  const unknown = await cli(["model", target(), "--phase", "9", "--use-default", "--only-if-status-matches", await token(), "--command-id", "phase-9", "--json"]);
  expect(unknown.code).toBe(2);
  expect(unknown.json().errors).toEqual([expect.objectContaining({ code: "target_not_found", message: expect.stringMatching(/^9 isn't a phase Kiln builds in this plan\. Phases: /) })]);

  const noEffort = await cli(["model", target(), "--audits", "--agent", "claude_code", "--model", "sonnet", "--only-if-status-matches", await token(), "--command-id", "audits-no-effort", "--json"]);
  expect(noEffort.code).toBe(2);
  expect(noEffort.json().errors).toEqual([expect.objectContaining({ code: "invalid_input", message: "Choose an effort for Sonnet 5.5; no supported default was reported." })]);

  // Neither safety flag: nothing is sent.
  expect((await cli(["model", target(), "--audits", "--use-default", "--json"])).code).toBe(2);
  // One target and one choice.
  expect((await cli(["model", target(), "--phase", "2b", "--audits", "--use-default", "--only-if-status-matches", "x", "--command-id", "two", "--json"])).code).toBe(2);

  const audits = await cli(["model", target(), "--audits", "--agent", "claude_code", "--model", "sonnet", "--effort", "medium", "--only-if-status-matches", await token(), "--command-id", "audits-sonnet", "--json"]);
  expect(audits.code, audits.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.audits).toEqual({ agentId: "claude_code", model: "sonnet", effort: "medium" });
  const back = await cli(["model", target(), "--audits", "--use-default", "--only-if-status-matches", await token(), "--command-id", "audits-default", "--json"]);
  expect(back.code, back.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.audits).toBe("default");

  // `--preflight` and `--pull-request` follow `--audits` in every respect, each for its own row's choice for this PRD (Kiln Preflight and Pull Request Models AC-SPLIT-01, AC-SPLIT-02).
  expect(h.engine.notStartedChoice("pr")).toMatchObject({ model: "opus", effort: "high", from: "model_defaults", row: "pull_request" });
  expect(h.engine.notStartedChoice("preflight-planned")).toMatchObject({ model: "opus", effort: "medium", from: "model_defaults", row: "preflight" });
  const pullRequest = await cli(["model", target(), "--pull-request", "--agent", "claude_code", "--model", "sonnet", "--effort", "low", "--only-if-status-matches", await token(), "--command-id", "pull-request-sonnet", "--json"]);
  expect(pullRequest.code, pullRequest.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.pullRequest).toEqual({ agentId: "claude_code", model: "sonnet", effort: "low" });
  expect(h.engine.record.settings.modelChoices.preflight).toBeUndefined();
  // It reaches the pull request session, which hasn't started, and never the preflight or the audits, which keep their own choices.
  expect(h.engine.notStartedChoice("pr")).toMatchObject({ model: "sonnet", effort: "low", from: "changed" });
  expect(h.engine.notStartedChoice("preflight-planned")).toMatchObject({ model: "opus", effort: "medium", from: "model_defaults", row: "preflight" });
  expect(h.engine.notStartedChoice("audit-planned")).toMatchObject({ model: "opus", effort: "high", from: "model_defaults" });
  const preflight = await cli(["model", target(), "--preflight", "--agent", "claude_code", "--model", "haiku", "--effort", "low", "--only-if-status-matches", await token(), "--command-id", "preflight-haiku", "--json"]);
  expect(preflight.code, preflight.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.preflight).toEqual({ agentId: "claude_code", model: "haiku", effort: "low" });
  // The Preflight choice reaches the preflight only; the pull request session keeps its own change.
  expect(h.engine.notStartedChoice("preflight-planned")).toMatchObject({ model: "haiku", effort: "low", from: "changed" });
  expect(h.engine.notStartedChoice("pr")).toMatchObject({ model: "sonnet", effort: "low", from: "changed" });
  expect((await cli(["model", target(), "--audits", "--pull-request", "--use-default", "--only-if-status-matches", "x", "--command-id", "two-targets", "--json"])).code).toBe(2);
  expect((await cli(["model", target(), "--preflight", "--pull-request", "--use-default", "--only-if-status-matches", "x", "--command-id", "both-rows", "--json"])).code).toBe(2);
  // The flag the two replaced is refused, naming them, and changes nothing (AC-SPLIT-02).
  const removed = await cli(["model", target(), "--preflight-pr", "--agent", "claude_code", "--model", "opus", "--effort", "high", "--only-if-status-matches", await token(), "--command-id", "preflight-pr-opus", "--json"]);
  expect(removed.code, removed.stdout).toBe(2);
  expect(removed.json().errors).toEqual([expect.objectContaining({ code: "removed_command", message: REMOVED_PREFLIGHT_PR })]);
  expect(REMOVED_PREFLIGHT_PR).toContain("--preflight"); expect(REMOVED_PREFLIGHT_PR).toContain("--pull-request");
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices).toMatchObject({ preflight: { model: "haiku" }, pullRequest: { model: "sonnet" } });
  const pullRequestBack = await cli(["model", target(), "--pull-request", "--use-default", "--only-if-status-matches", await token(), "--command-id", "pull-request-default", "--json"]);
  expect(pullRequestBack.code, pullRequestBack.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.pullRequest).toBe("default");
  expect(h.engine.notStartedChoice("pr")).toMatchObject({ model: "opus", effort: "high", from: "model_defaults" });
  expect(h.engine.notStartedChoice("preflight-planned")).toMatchObject({ model: "haiku", from: "changed" });
  const preflightBack = await cli(["model", target(), "--preflight", "--use-default", "--only-if-status-matches", await token(), "--command-id", "preflight-default", "--json"]);
  expect(preflightBack.code, preflightBack.stdout).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.modelChoices.preflight).toBe("default");
  expect(h.engine.notStartedChoice("preflight-planned")).toMatchObject({ model: "opus", effort: "medium", from: "model_defaults" });

  // kiln model-defaults reaches this run underway through its watch on the file, with nothing else told (AC-DEFAULT-03).
  const notRated = () => h.engine.notStartedChoice("3");
  expect(notRated().model).toBe("opus");
  expect((await cli(["model-defaults", "set", "--row", "standard", "--first-agent", "claude_code", "--first-model", "sonnet", "--first-effort", "low", "--json"])).code).toBe(0);
  await waitFor(() => notRated().model === "sonnet");
  expect(notRated()).toMatchObject({ model: "sonnet", effort: "low", from: "model_defaults" });

  // The durable command targets an upcoming phase. Its exact choice survives a refused router,
  // including a router the catalog lists with its own preset.
  h.env.KILN_CURSOR_FIXTURE_ROUTER = "1";
  Object.assign(h.tools, { cursor: installCursorPicker(join(h.sandbox.root, "bin")) });
  await h.engine.refreshAgents();
  const pick = (value: string, status: string, id: string) => cli(["model", target(), "--phase", "2b", "--agent", "cursor", "--model", value, "--only-if-status-matches", status, "--command-id", id, "--json"]);
  const named = await pick("claude-opus-4-8[context=1m,fast=false]", await token(), "phase-2b-cursor");
  expect(named.code, named.stdout).toBe(0);
  await h.engine.commands.settled();
  const selected = h.engine.record.settings.modelChoices.phases["2b"];
  expect(selected).toMatchObject({ agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false } });
  expect((await pick("default[]", await token(), "refuse-router")).code).toBe(2);
  const listedRouter = await pick("claude-opus-4-8-router[context=300k,fast=false]", await token(), "refuse-listed-router");
  expect(listedRouter.code, listedRouter.stdout).toBe(2);
  expect(h.engine.record.settings.modelChoices.phases["2b"]).toEqual(selected);
  expect(h.engine.activityModel("1", { finished: false })).toMatchObject({ state: "running_on", choice: { agentId: "claude_code" } });

});

it("prints and changes Model defaults with no PRD path and no running Kiln, refusing what the page refuses", async () => {
  h = await createHarness({ sessions: [] });
  useFixtureAgents();
  const path = modelDefaultsPath(h.env);
  const read = await cli(["model-defaults"]);
  expect(read.code, read.stdout).toBe(0);
  expect(read.stdout).toMatch(/^Model defaults, for every PRD on this computer\nHow models are picked: By kind of work\nDemanding: Claude Code · Fable · high \(Fable 5\.1\), Kiln's default; fallback Codex · GPT Astra · high \(GPT-6\.2-ASTRA\), Kiln's default\n/);
  // What the page shows: how models are picked, each row, the fallback setting, and the one model kept for the other choice.
  expect(read.stdout).toContain("\nHow models are picked: By kind of work\n");
  expect(read.stdout).toContain("\nUse a fallback: never (threshold 95%)\nFallback threshold for each agent: Claude Code 95% (Kiln's default) · Codex 95% (Kiln's default) · Cursor CLI 95% (Kiln's default) · Antigravity CLI 95% (Kiln's default)\nOne model for everything, not selected: Claude Code · Opus · high (Opus 5.5), Kiln's default\n");

  const set = await cli(["model-defaults", "set", "--row", "mechanical", "--first-agent", "claude_code", "--first-model", "haiku", "--first-effort", "medium", "--json"]);
  expect(set.code, set.stdout).toBe(0);
  expect(set.json()).toMatchObject({ path, source: "defaults" });
  expect(set.json().data).toMatchObject({ source: "defaults", rows: { mechanical: { first: { familyName: "Haiku", modelName: "Haiku 5.5", effort: "medium", set: true } } } });
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ schemaVersion: 6, rows: { mechanical: { first: { agentId: "claude_code", family: "haiku", effort: "medium" } } } });

  const sameAgent = await cli(["model-defaults", "set", "--row", "mechanical", "--fallback-agent", "claude_code", "--fallback-model", "sonnet", "--fallback-effort", "high", "--json"]);
  expect(sameAgent.code).toBe(2);
  expect(sameAgent.json().errors).toEqual([expect.objectContaining({ code: "invalid_input", message: expect.stringContaining("change both sides in one save") })]);
  const noAgent = await cli(["model-defaults", "set", "--row", "mechanical", "--first-model", "haiku", "--json"]);
  expect(noAgent.code).toBe(2);
  expect(noAgent.json().errors).toEqual([expect.objectContaining({ code: "invalid_input", message: "--first-agent and --first-model go together." })]);
  // Both sides in one command move a row to the other agent.
  const both = await cli(["model-defaults", "set", "--row", "standard", "--first-agent", "codex", "--first-model", "sol", "--first-effort", "high", "--fallback-agent", "claude_code", "--fallback-model", "opus", "--fallback-effort", "medium", "--json"]);
  expect(both.code, both.stdout).toBe(0);
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ schemaVersion: 6, rows: { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallbacks: [{ agentId: "claude_code", family: "opus", effort: "medium" }] }, mechanical: { first: { agentId: "claude_code", family: "haiku", effort: "medium" } } } });

  // The Preflight and Pull request rows are set like the others, spelled preflight and pull-request on the command line, and each set reaches only its own row (Kiln Preflight and Pull Request Models AC-SPLIT-01, AC-SPLIT-02).
  expect(read.stdout).toContain("\nPreflight: Claude Code · Opus · medium (Opus 5.5), Kiln's default; fallback Codex · GPT Sol · medium (GPT-6.2-SOL), Kiln's default\n");
  expect(read.stdout).toContain("\nPull request: Claude Code · Opus · high (Opus 5.5), Kiln's default; fallback Codex · GPT Sol · high (GPT-6.2-SOL), Kiln's default\n");
  expect(read.stdout).not.toContain("Preflight and pull request");
  const pullRequest = await cli(["model-defaults", "set", "--row", "pull-request", "--first-agent", "claude_code", "--first-model", "sonnet", "--first-effort", "low", "--json"]);
  expect(pullRequest.code, pullRequest.stdout).toBe(0);
  expect(pullRequest.json().data).toMatchObject({ rows: { pull_request: { first: { familyName: "Sonnet", effort: "low", set: true }, fallback: { familyName: "GPT Sol", effort: "high", set: false } }, preflight: { first: { familyName: "Opus", effort: "medium", set: false } } } });
  expect((JSON.parse(readFileSync(path, "utf8")) as { rows: Record<string, unknown> }).rows.pull_request).toEqual({ first: { agentId: "claude_code", family: "sonnet", effort: "low" } });
  const preflight = await cli(["model-defaults", "set", "--row", "preflight", "--first-agent", "claude_code", "--first-model", "haiku", "--first-effort", "low", "--json"]);
  expect(preflight.code, preflight.stdout).toBe(0);
  expect(preflight.json().data).toMatchObject({ rows: { preflight: { first: { familyName: "Haiku", effort: "low", set: true } }, pull_request: { first: { familyName: "Sonnet", effort: "low", set: true } } } });
  expect((JSON.parse(readFileSync(path, "utf8")) as { rows: Record<string, unknown> }).rows).toMatchObject({ preflight: { first: { agentId: "claude_code", family: "haiku", effort: "low" } }, pull_request: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } });
  const printed = await cli(["model-defaults"]);
  expect(printed.stdout).toContain("\nPreflight: Claude Code · Haiku · low (Haiku 5.5); fallback Codex · GPT Sol · medium (GPT-6.2-SOL), Kiln's default\n");
  expect(printed.stdout).toContain("\nPull request: Claude Code · Sonnet · low (Sonnet 5.5); fallback Codex · GPT Sol · high (GPT-6.2-SOL), Kiln's default\n");
  // The row name the two replaced is refused, naming them, and the file is untouched.
  const before = readFileSync(path, "utf8");
  const removedRow = await cli(["model-defaults", "set", "--row", "preflight-pr", "--first-agent", "claude_code", "--first-model", "opus", "--first-effort", "high", "--json"]);
  expect(removedRow.code).toBe(2);
  expect(removedRow.json().errors).toEqual([expect.objectContaining({ code: "removed_command", message: REMOVED_PREFLIGHT_PR_ROW })]);
  expect(REMOVED_PREFLIGHT_PR_ROW).toContain("by preflight, for the preflight"); expect(REMOVED_PREFLIGHT_PR_ROW).toContain("pull-request");
  expect(readFileSync(path, "utf8")).toBe(before);
  const noRow = await cli(["model-defaults", "set", "--row", "tiny", "--first-agent", "claude_code", "--first-model", "sonnet", "--first-effort", "low", "--json"]);
  expect(noRow.json().errors).toEqual([expect.objectContaining({ code: "invalid_input", message: "--row takes demanding, standard, mechanical, audits, preflight, pull-request, requirements or refining-design." })]);
  const rows = (JSON.parse(readFileSync(path, "utf8")) as { rows: unknown }).rows;
  const saved = () => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

  // The commands that exist today keep their meaning: on selects the threshold setting, off selects Never (AC-CLI-01).
  const on = await cli(["model-defaults", "fallback", "--on", "--threshold", "90", "--json"]);
  expect(on.code, on.stdout).toBe(0);
  expect(on.json().data).toMatchObject({ fallback: { use: "threshold", enabled: true, threshold: 90 } });
  const over = await cli(["model-defaults", "fallback", "--threshold", "101", "--json"]);
  expect(over.code).toBe(2);
  expect(over.json().errors).toEqual([expect.objectContaining({ code: "invalid_input", message: "The threshold is a whole-number percent from 1 to 100." })]);
  const off = await cli(["model-defaults", "fallback", "--off", "--json"]);
  expect(off.code, off.stdout).toBe(0);
  expect(off.json().data).toMatchObject({ fallback: { use: "never", enabled: false, threshold: 90 } });
  expect((await cli(["model-defaults", "fallback", "--on", "--json"])).json().data).toMatchObject({ fallback: { use: "threshold", enabled: true, threshold: 90 } });
  // Malformed commands are refused before anything is read or changed.
  const malformed = await Promise.all([["fallback", "--on", "--off"], ["fallback", "--never", "--for-everything"], ["fallback"], ["mode", "--one-model", "--agent", "codex"], ["mode", "--recommended", "--agent", "codex", "--model", "sol"], ["mode"], ["use-defaults"]].map(args => cli(["model-defaults", ...args, "--json"])));
  expect(malformed.map(one => one.code)).toEqual([2, 2, 2, 2, 2, 2, 2]);
  expect(malformed.slice(2, 5).map(one => (one.json().errors as { message: string }[])[0]!.message)).toEqual(["Give --never, --at-threshold, --for-everything or --threshold.", "--agent and --model go together.", "--agent, --model and --effort go with --one-model."]);

  // The three settings by name. The threshold setting is saved with the threshold in force, as the page saves it.
  const everything = await cli(["model-defaults", "fallback", "--for-everything"]);
  expect(everything.code, everything.stdout).toBe(0);
  expect(everything.stdout).toContain("\nUse a fallback: always, until you change this (threshold 90%)\n");
  expect(saved()).toEqual({ schemaVersion: 6, rows, fallback: { use: "everything", thresholds: { claude_code: 90, codex: 90, cursor: 90, antigravity: 90 } } });
  const atThreshold = await cli(["model-defaults", "fallback", "--at-threshold", "--threshold", "85"]);
  expect(atThreshold.stdout).toContain("\nUse a fallback: near a usage limit, when the first choice's usage reaches 85% of a limit\n");
  expect(saved()).toEqual({ schemaVersion: 6, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 85, antigravity: 85 } } });

  // Each agent's threshold (Kiln Accounts and Usage AC-CLI-01): --agent sets that agent's alone, installed or not, and the
  // commands print each agent's. The one threshold stays in the data only while every agent's is the same.
  const cursorAt80 = await cli(["model-defaults", "fallback", "--threshold", "80", "--agent", "cursor", "--json"]);
  expect(cursorAt80.code, cursorAt80.stdout).toBe(0);
  expect(saved()).toEqual({ schemaVersion: 6, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 80, antigravity: 85 } } });
  const cursorData = cursorAt80.json().data as { fallback: Record<string, unknown> };
  expect(cursorData.fallback).toEqual({ use: "threshold", enabled: true, thresholds: { claude_code: { percent: 85, set: true }, codex: { percent: 85, set: true }, cursor: { percent: 80, set: true }, antigravity: { percent: 85, set: true } } });
  const apart = await cli(["model-defaults"]);
  expect(apart.stdout).toContain("\nUse a fallback: near a usage limit, when a choice's usage reaches its agent's threshold\nFallback threshold for each agent: Claude Code 85% · Codex 85% · Cursor CLI 80% · Antigravity CLI 85%\n");
  // --agent without --threshold, or naming an agent Kiln doesn't have, is malformed and changes nothing.
  const agentAlone = await cli(["model-defaults", "fallback", "--agent", "codex", "--json"]);
  expect([agentAlone.code, agentAlone.json().errors]).toEqual([2, [expect.objectContaining({ code: "invalid_input", message: "--agent goes with --threshold: give the percent to set for that agent." })]]);
  const unknownAgent = await cli(["model-defaults", "fallback", "--threshold", "70", "--agent", "gemini", "--json"]);
  expect([unknownAgent.code, unknownAgent.json().errors]).toEqual([2, [expect.objectContaining({ code: "invalid_input", message: "--agent takes claude_code, codex, cursor or antigravity." })]]);
  expect(saved()).toEqual({ schemaVersion: 6, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 80, antigravity: 85 } } });
  // Antigravity CLI's threshold is set on its own the same way, installed or not (Kiln Antigravity CLI AC-LIMIT-03).
  const antigravityAt70 = await cli(["model-defaults", "fallback", "--threshold", "70", "--agent", "antigravity"]);
  expect(antigravityAt70.code, antigravityAt70.stdout).toBe(0);
  expect(saved()).toEqual({ schemaVersion: 6, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 80, antigravity: 70 } } });
  expect((await cli(["model-defaults"])).stdout).toContain("Fallback threshold for each agent: Claude Code 85% · Codex 85% · Cursor CLI 80% · Antigravity CLI 70%\n");
  // Without --agent, --threshold sets every agent's, as it always has.
  const every85 = await cli(["model-defaults", "fallback", "--threshold", "85", "--json"]);
  expect(every85.json().data).toMatchObject({ fallback: { threshold: 85, thresholds: { claude_code: { percent: 85 }, codex: { percent: 85 }, cursor: { percent: 85 } } } });
  expect(saved()).toEqual({ schemaVersion: 6, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 85, antigravity: 85 } } });
  expect((await cli(["model-defaults", "fallback", "--help"])).stdout).toContain("--agent <claude_code|codex|cursor|antigravity>");

  // One model for everything: without an agent and model it saves the one model the command would print, decided when read.
  const oneModel = await cli(["model-defaults", "mode", "--one-model"]);
  expect(oneModel.code, oneModel.stdout).toBe(0);
  expect(oneModel.stdout).toMatch(/^Model defaults, for every PRD on this computer\nHow models are picked: One for everything\nOne model: Claude Code · Opus · high \(Opus 5\.5\)\nKept for By kind of work, and not used while one model runs everything:\nDemanding: /);
  expect(saved()).toEqual({ schemaVersion: 6, mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "high" }, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 85, antigravity: 85 } } });
  const picked = await cli(["model-defaults", "mode", "--one-model", "--agent", "codex", "--model", "sol", "--effort", "low", "--json"]);
  expect(picked.json().data).toMatchObject({ mode: "one_model", oneModel: { agent: "Codex", familyName: "GPT Sol", modelName: "GPT-6.2-SOL", effort: "low", set: true } });
  // Each way of picking models keeps its settings while the other is selected (AC-MODE-01).
  expect((await cli(["model-defaults", "mode", "--recommended", "--json"])).json().data).toMatchObject({ mode: "recommended", oneModel: { agent: "Codex", effort: "low", set: true } });
  expect(saved()).toEqual({ schemaVersion: 6, mode: "recommended", oneModel: { agentId: "codex", family: "sol", effort: "low" }, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 85, antigravity: 85 } } });
  // The one model alone, leaving how Kiln picks a model as it is, as the page saves a one model edited under Recommended (AC-CLI-01).
  const kept = await cli(["model-defaults", "one-model", "--agent", "claude_code", "--model", "sonnet", "--effort", "medium", "--json"]);
  expect(kept.code, kept.stdout).toBe(0);
  expect(kept.json().data).toMatchObject({ mode: "recommended", oneModel: { agent: "Claude Code", familyName: "Sonnet", effort: "medium", set: true } });
  expect(saved()).toEqual({ schemaVersion: 6, mode: "recommended", oneModel: { agentId: "claude_code", family: "sonnet", effort: "medium" }, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 85, antigravity: 85 } } });
  // Under One model it changes what runs, and the mode stays One model.
  expect((await cli(["model-defaults", "mode", "--one-model", "--json"])).code).toBe(0);
  const swapped = await cli(["model-defaults", "one-model", "--agent", "codex", "--model", "sol", "--effort", "high", "--json"]);
  expect(swapped.json().data).toMatchObject({ mode: "one_model", oneModel: { agent: "Codex", familyName: "GPT Sol", effort: "high", set: true } });
  expect((await cli(["model-defaults", "mode", "--recommended", "--json"])).code).toBe(0);
  expect((await cli(["model-defaults", "one-model", "--agent", "claude_code", "--model", "sonnet", "--effort", "medium", "--json"])).code).toBe(0);
  // It needs both the agent and the model, and refuses what the page refuses, changing nothing.
  const oneModelRefused = await Promise.all([["one-model"], ["one-model", "--agent", "codex"], ["one-model", "--agent", "codex", "--model", "nonesuch"], ["one-model", "--agent", "codex", "--model", "sol", "--effort", "enormous"]].map(args => cli(["model-defaults", ...args, "--json"])));
  expect(oneModelRefused.map(one => [one.code, (one.json().errors as { code: string }[])[0]!.code])).toEqual([[2, "invalid_input"], [2, "invalid_input"], [2, "invalid_input"], [2, "invalid_input"]]);
  expect(saved()).toEqual({ schemaVersion: 6, mode: "recommended", oneModel: { agentId: "claude_code", family: "sonnet", effort: "medium" }, rows, fallback: { use: "threshold", thresholds: { claude_code: 85, codex: 85, cursor: 85, antigravity: 85 } } });

  // Restore does what the page's Restore does: the mode, the rows, the one model and the fallback setting go back to Kiln's choices (SAVE-008).
  const restored = await cli(["model-defaults", "restore", "--json"]);
  expect(restored.code, restored.stdout).toBe(0);
  expect(restored.json().data).toMatchObject({ mode: "recommended", oneModel: { agent: "Claude Code", familyName: "Opus", effort: "high", set: false }, rows: { standard: { first: { agent: "Claude Code", set: false } } }, fallback: { use: "never", enabled: false, threshold: 95 }, holdsSettings: false });
  expect(saved()).toEqual({ schemaVersion: 6 });
  expect((await cli(["model-defaults", "restore", "--help"])).stdout).toContain("Turns the fallback off");

  writeFileSync(path, "{ broken");
  const broken = await cli(["model-defaults", "--json"]);
  expect(broken.code).toBe(4);
  expect(broken.json()).toMatchObject({ path, source: "defaults", can_restore: true });
  expect(broken.json().errors).toEqual([expect.objectContaining({ code: "state_unavailable", next_argv: ["kiln", "model-defaults", "restore"] })]);
  const repaired = await cli(["model-defaults", "restore"]);
  expect(repaired.code).toBe(0);
  expect(repaired.stdout).toMatch(/^Kiln's defaults are restored, and the fallback is now off\.\nModel defaults/);
  expect(saved()).toEqual({ schemaVersion: 6 });

  // The help groups both commands under Choose models, after Message, pause or take over.
  installCursorPicker(join(h.sandbox.root, "bin"));
  const triple = await cli(["model-defaults", "set", "--row", "standard", "--fallback-agent", "codex", "--fallback-model", "sol", "--fallback-effort", "high", "--fallback-2-agent", "cursor", "--fallback-2-model", "claude-opus-4-8[context=1m,fast=false]", "--json"]);
  expect(triple.code, triple.stdout).toBe(0);
  const cursor = { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false } };
  expect(saved()).toMatchObject({ rows: { standard: { fallbacks: [{ agentId: "codex" }, cursor] } } });
  // Reading the defaults back gives both fallbacks in order, the Cursor one as the exact preset (AC-CHOICE-03).
  const readBack = await cli(["model-defaults", "--json"]);
  expect(readBack.code, readBack.stdout).toBe(0);
  const readFallbacks = (readBack.json() as { data: { rows: { standard: { fallbacks: unknown[] } } } }).data.rows.standard.fallbacks;
  expect(readFallbacks).toMatchObject([{ agentId: "codex", familyName: "GPT Sol", effort: "high", set: true }, { ...cursor, set: true }]);
  expect(readFallbacks).toHaveLength(2);
  const readText = await cli(["model-defaults"]);
  expect(readText.stdout).toContain("\nStandard: Claude Code · Opus · medium (Opus 5.5), Kiln's default; fallback Codex · GPT Sol · high (GPT-6.2-SOL); fallback 2 Cursor CLI · claude-opus-4-8[context=1m,fast=false] (Opus 4.8 · context=1m, fast=false)\n");
  // AC-MODEL-01: Auto, the default router and a router alias are refused as a first choice, a fallback and the one model, and nothing is saved.
  // The catalog lists the router and its preset, so only the router rule refuses it.
  h.env.KILN_CURSOR_FIXTURE_ROUTER = "1";
  const beforeRouters = readFileSync(path, "utf8");
  for (const router of ["auto[]", "default[]", "claude-opus-4-8-router[context=300k,fast=false]"]) {
    for (const flags of [["--row", "standard", "--first-agent", "cursor", "--first-model", router], ["--row", "standard", "--fallback-2-agent", "cursor", "--fallback-2-model", router]]) {
      const refused = await cli(["model-defaults", "set", ...flags, "--json"]);
      expect(refused.code, `${flags.join(" ")}: ${refused.stdout}`).toBe(2);
    }
    const oneModel = await cli(["model-defaults", "one-model", "--agent", "cursor", "--model", router, "--json"]);
    expect(oneModel.code, `one-model ${router}: ${oneModel.stdout}`).toBe(2);
  }
  expect(readFileSync(path, "utf8")).toBe(beforeRouters);
  const primaryOnly = await cli(["model-defaults", "set", "--row", "standard", "--first-agent", "codex", "--first-model", "sol", "--first-effort", "high", "--remove-fallback", "all", "--json"]);
  expect(primaryOnly.code, primaryOnly.stdout).toBe(0);
  expect(saved()).toMatchObject({ rows: { standard: { first: { agentId: "codex", family: "sol" }, fallbacks: [] } } });
  // AC-CHOICE-03: a Cursor model is remembered for a skill as Cursor, with its parameters, even when its ID starts claude-.
  const rememberedCursor = await cli(["model-defaults", "remember", "--skill", "phase-split", "--agent", "cursor", "--model", "claude-opus-4-8[context=1m,fast=false]", "--json"]);
  expect(rememberedCursor.code, rememberedCursor.stdout).toBe(0);
  expect(saved()).toMatchObject({ skills: { "phase-split": cursor } });
  const bare = await cli(["model-defaults", "remember", "--skill", "phase-split", "--agent", "cursor", "--model", "claude-opus-4-8", "--json"]);
  expect([bare.code, bare.json().errors]).toEqual([2, [expect.objectContaining({ message: "Give a quoted complete Cursor preset, including its parameters." })]]);
  expect(saved()).toMatchObject({ skills: { "phase-split": cursor } });
  // Kiln Antigravity CLI AC-CHOOSE-01: with Antigravity CLI installed, a row and a skill take its model, always kept by family.
  h.env.PATH = `${standInAgy(join(h.sandbox.root, "agy-bin"))}${delimiter}${h.env.PATH}`;
  const onAntigravity = await cli(["model-defaults", "set", "--row", "mechanical", "--first-agent", "antigravity", "--first-model", "gemini-neon", "--first-effort", "high", "--json"]);
  expect(onAntigravity.code, onAntigravity.stdout).toBe(0);
  const rememberedAntigravity = await cli(["model-defaults", "remember", "--skill", "prd-writing-standards", "--agent", "antigravity", "--model", "gemini-neon", "--effort", "high", "--json"]);
  expect(rememberedAntigravity.code, rememberedAntigravity.stdout).toBe(0);
  expect(saved()).toMatchObject({ rows: { mechanical: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" } } }, skills: { "prd-writing-standards": { agentId: "antigravity", family: "gemini-neon", effort: "high" } } });
  // Either fallback, and the one model for everything.
  const neon = { agentId: "antigravity", family: "gemini-neon", effort: "high" };
  const asFallback = await cli(["model-defaults", "set", "--row", "standard", "--fallback-agent", "antigravity", "--fallback-model", "gemini-neon", "--fallback-effort", "high", "--json"]);
  expect(asFallback.code, asFallback.stdout).toBe(0);
  expect(saved()).toMatchObject({ rows: { standard: { first: { agentId: "codex", family: "sol" }, fallbacks: [neon] } } });
  const asFallback2 = await cli(["model-defaults", "set", "--row", "audits", "--first-agent", "claude_code", "--first-model", "opus", "--first-effort", "high", "--fallback-agent", "codex", "--fallback-model", "sol", "--fallback-effort", "high", "--fallback-2-agent", "antigravity", "--fallback-2-model", "gemini-neon", "--fallback-2-effort", "high", "--json"]);
  expect(asFallback2.code, asFallback2.stdout).toBe(0);
  expect(saved()).toMatchObject({ rows: { audits: { first: { agentId: "claude_code", family: "opus" }, fallbacks: [{ agentId: "codex", family: "sol" }, neon] } } });
  const oneAntigravity = await cli(["model-defaults", "one-model", "--agent", "antigravity", "--model", "gemini-neon", "--effort", "high", "--json"]);
  expect(oneAntigravity.code, oneAntigravity.stdout).toBe(0);
  expect(saved()).toMatchObject({ oneModel: neon });
  // Kiln Antigravity CLI AC-CHOOSE-03: a command naming Gemini Pro Orchestrator, in any form, is refused with the reason and saves nothing.
  const beforeOrchestrator = readFileSync(path, "utf8");
  for (const args of [["set", "--row", "mechanical", "--first-agent", "antigravity", "--first-model", "gemini-pro-orchestrator-neon", "--first-effort", "high"], ["one-model", "--agent", "antigravity", "--model", "Gemini-Pro-Orchestrator", "--effort", "high"]]) {
    const refused = await cli(["model-defaults", ...args, "--json"]);
    expect([refused.code, refused.json().errors], `${args.join(" ")}: ${refused.stdout}`).toEqual([2, [expect.objectContaining({ code: "invalid_input", message: "Gemini Pro Orchestrator isn't offered: it chooses between models itself, and Kiln runs the one model a person picked." })]]);
  }
  expect(readFileSync(path, "utf8")).toBe(beforeOrchestrator);
  // Kiln Antigravity CLI AC-READY-01: with Antigravity CLI signed out, a command saving an Antigravity choice is refused with the sentence, and saves nothing.
  h.env.PATH = `${standInAgy(join(h.sandbox.root, "agy-signed-out"), true)}${delimiter}${h.env.PATH}`;
  for (const args of [["set", "--row", "demanding", "--first-agent", "antigravity", "--first-model", "gemini-neon", "--first-effort", "high"], ["remember", "--skill", "phase-split", "--agent", "antigravity", "--model", "gemini-neon", "--effort", "high"]]) {
    const refused = await cli(["model-defaults", ...args, "--json"]);
    expect([refused.code, refused.json().errors], `${args.join(" ")}: ${refused.stdout}`).toEqual([2, [expect.objectContaining({ message: "Not signed in. Run agy login in a terminal, then press Refresh in the Accounts card." })]]);
  }
  expect(readFileSync(path, "utf8")).toBe(beforeOrchestrator);
  const help = await cli(["--help"]);
  expect(help.stdout).toMatch(/Message, pause or take over\n(?: {2}.*\n)+Choose models\n {2}model, model-defaults, model-defaults set, model-defaults remember,\n {2}model-defaults forget, model-defaults restore, model-defaults fallback,\n {2}model-defaults mode, model-defaults one-model,\n {2}model-defaults save-as-defaults, model-defaults use-defaults\nLook closer/);
  expect((await cli(["model-defaults", "--help"])).stdout).toContain("Subcommand: kiln model-defaults set --help");
});

it("reads and saves one PRD's own settings with --prd on the same commands, and returns it to the defaults with use-defaults (AC-CLI-01)", async () => {
  await stopped();
  const defaults = modelDefaultsPath(h.env); const own = prdSettingsPath(h.stateDirectory);
  const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;
  const sonnet = { agentId: "claude_code", family: "sonnet", effort: "low" };
  expect((await cli(["model-defaults", "set", "--row", "standard", "--first-agent", "claude_code", "--first-model", "sonnet", "--first-effort", "low", "--json"])).code).toBe(0);
  await waitFor(() => h.engine.notStartedChoice("3").model === "sonnet");

  // A PRD that follows the defaults prints them and says so.
  const follows = await cli(["model-defaults", "--prd", target()]);
  expect(follows.code, follows.stdout).toBe(0);
  expect(follows.stdout).toMatch(/^Models for Customer returns: it follows Model defaults, for every PRD on this computer\.\nHow models are picked: By kind of work\n/);
  expect(existsSync(own)).toBe(false);

  // A save with --prd is This PRD only: the PRD gets its own settings, starting from what Model defaults holds, and the defaults are unchanged.
  const everything = await cli(["model-defaults", "fallback", "--for-everything", "--prd", target(), "--json"]);
  expect(everything.code, everything.stdout).toBe(0);
  expect(everything.json()).toMatchObject({ path: own, source: "prd", prd_path: target() });
  expect(everything.json().data).toMatchObject({ source: "prd", prd: "Customer returns", fallback: { use: "everything", enabled: true, threshold: 95 }, rows: { standard: { first: { familyName: "Sonnet", set: true } } } });
  expect(json(own)).toEqual({ schemaVersion: 7, rows: { standard: { first: sonnet } }, fallback: { use: "everything" }, changedHere: ["fallback"] });
  expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { standard: { first: sonnet } } });
  // The running Kiln reads the PRD's own settings within a second: its phases that haven't started move to their fallbacks.
  await waitFor(() => h.engine.notStartedChoice("3").agentId === "codex");
  expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "codex", ownSettings: true });
  const printed = await cli(["model-defaults", "--prd", target()]);
  expect(printed.stdout).toMatch(/^Models for Customer returns: this PRD has its own settings\. Every other PRD keeps your defaults\.\n/);
  expect(printed.stdout).toContain("\nUse a fallback: always, until you change this (threshold 95%)\n");
  // Without --prd the command still reads and changes Model defaults and no PRD's own settings.
  // The threshold setting named alone is saved with the threshold the command would print, as the page saves it with the one it shows.
  expect((await cli(["model-defaults", "fallback", "--at-threshold", "--json"])).json().data).toMatchObject({ source: "defaults", fallback: { use: "threshold", threshold: 95 } });
  expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { standard: { first: sonnet } }, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });
  expect(json(own)).toEqual({ schemaVersion: 7, rows: { standard: { first: sonnet } }, fallback: { use: "everything" }, changedHere: ["fallback"] });

  // Every saving command takes --prd, and each changes only this PRD's settings.
  expect((await cli(["model-defaults", "set", "--row", "mechanical", "--first-agent", "claude_code", "--first-model", "haiku", "--first-effort", "medium", "--prd", target(), "--json"])).code).toBe(0);
  const one = await cli(["model-defaults", "mode", "--one-model", "--prd", target(), "--json"]);
  expect(one.code, one.stdout).toBe(0);
  expect(json(own)).toEqual({ schemaVersion: 7, mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "high" }, rows: { standard: { first: sonnet }, mechanical: { first: { agentId: "claude_code", family: "haiku", effort: "medium" } } }, fallback: { use: "everything" }, changedHere: ["mechanical", "mode", "fallback"] });
  await waitFor(() => h.engine.notStartedChoice("3").from === "one_model");
  expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { standard: { first: sonnet } }, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });
  // A save the PRD's own settings refuse names that file, and changes nothing.
  const sameAgent = await cli(["model-defaults", "set", "--row", "standard", "--fallback-agent", "claude_code", "--fallback-model", "opus", "--fallback-effort", "high", "--prd", target(), "--json"]);
  expect(sameAgent.code).toBe(2);
  expect(sameAgent.json()).toMatchObject({ path: own, prd_path: target(), errors: [expect.objectContaining({ code: "invalid_input", message: expect.stringContaining("would both be on Claude Code") })] });
  // Restore with --prd empties the PRD's own settings, which remain its own.
  const restored = await cli(["model-defaults", "restore", "--prd", target(), "--json"]);
  expect(restored.code, restored.stdout).toBe(0);
  // The rows whose work was done before Kiln can't change, nor Preflight in a run whose method has no build preflight, so Restore leaves them out, and what now differs from the defaults is noted (Kiln Follow Your Run UI AC-MODELS-04, AC-DEFAULTS-03).
  expect(restored.json().data).toMatchObject({ source: "prd", mode: "recommended", fallback: { use: "never", threshold: 95 }, rows: { standard: { first: { familyName: "Opus", set: false } } } });
  expect(json(own)).toEqual({ schemaVersion: 7, rows: { requirements: {}, refining_design: {}, preflight: {} }, changedHere: ["standard", "fallback"] });
  // The one model for this PRD alone, leaving it on the model for each kind of work (AC-CLI-01).
  const ownOneModel = await cli(["model-defaults", "one-model", "--agent", "claude_code", "--model", "sonnet", "--effort", "low", "--prd", target(), "--json"]);
  expect(ownOneModel.code, ownOneModel.stdout).toBe(0);
  expect(ownOneModel.json().data).toMatchObject({ source: "prd", mode: "recommended", oneModel: { familyName: "Sonnet", effort: "low", set: true } });
  expect(json(own)).toEqual({ schemaVersion: 7, oneModel: sonnet, changedHere: ["standard", "one_model", "fallback"] });
  expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { standard: { first: sonnet } }, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });
  // Phase 3 keeps its Standard row's choice from the PRD's own copy, Kiln's Opus at medium, not the one model.
  expect(h.engine.notStartedChoice("3")).toMatchObject({ ownSettings: true, model: "opus", effort: "medium" });
  expect(h.engine.notStartedChoice("3").from).not.toBe("one_model");
  // An Antigravity CLI choice for this PRD alone (Kiln Antigravity CLI AC-CHOOSE-01).
  h.env.PATH = `${standInAgy(join(h.sandbox.root, "agy-bin"))}${delimiter}${h.env.PATH}`;
  const ownAntigravity = await cli(["model-defaults", "set", "--row", "mechanical", "--first-agent", "antigravity", "--first-model", "gemini-neon", "--first-effort", "high", "--prd", target(), "--json"]);
  expect(ownAntigravity.code, ownAntigravity.stdout).toBe(0);
  expect(json(own)).toEqual({ schemaVersion: 7, oneModel: sonnet, changedHere: ["standard", "mechanical", "one_model", "fallback"], rows: { mechanical: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" } } } });
  expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { standard: { first: sonnet } }, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });

  // Own settings that can't be read fail every --prd command but use-defaults, which the error names as the next step.
  writeFileSync(own, "{ broken");
  const commands = [["model-defaults"], ["model-defaults", "restore"]];
  for (const [index, refused] of (await Promise.all(commands.map(args => cli([...args, "--prd", target(), "--json"])))).entries()) {
    const args = commands[index]!;
    expect(refused.code, args.join(" ")).toBe(4);
    expect(refused.json(), args.join(" ")).toMatchObject({ path: own, source: "prd", can_restore: true });
    expect(refused.json().errors, args.join(" ")).toEqual([expect.objectContaining({ code: "state_unavailable", message: expect.stringContaining(own), next_argv: ["kiln", "model-defaults", "use-defaults", "--prd", target()] })]);
  }
  expect(readFileSync(own, "utf8")).toBe("{ broken");
  const back = await cli(["model-defaults", "use-defaults", "--prd", target()]);
  expect(back.code, back.stdout).toBe(0);
  expect(back.stdout).toMatch(/^Models for Customer returns: it follows Model defaults, for every PRD on this computer\.\n/);
  expect(existsSync(own)).toBe(false);
  await waitFor(() => h.engine.notStartedChoice("3").model === "sonnet");
  expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "claude_code", from: "model_defaults" });

  // While Model defaults can't be read, a --prd command on a PRD with no settings of its own fails with their path and names restore.
  writeFileSync(defaults, "{ broken");
  const unread = await cli(["model-defaults", "fallback", "--for-everything", "--prd", target(), "--json"]);
  expect(unread.code).toBe(4);
  expect(unread.json()).toMatchObject({ path: defaults, source: "defaults" });
  expect(unread.json().errors).toEqual([expect.objectContaining({ code: "state_unavailable", next_argv: ["kiln", "model-defaults", "restore"] })]);
  expect(existsSync(own)).toBe(false);

  // use-defaults still removes the PRD's own settings over Model defaults that can't be read, then reports their error the same way.
  writeFileSync(own, JSON.stringify({ schemaVersion: 2, fallback: { use: "everything" } }));
  const removed = await cli(["model-defaults", "use-defaults", "--prd", target(), "--json"]);
  expect(removed.code).toBe(4);
  expect(existsSync(own)).toBe(false);
  expect(removed.json()).toMatchObject({ path: defaults, source: "defaults", errors: [expect.objectContaining({ code: "state_unavailable", next_argv: ["kiln", "model-defaults", "restore"] })] });

  // Finish an atomic file write just after the CLI lists the state root.
  // The disappearing temporary file cannot contain a saved PRD.
  const published = join(dirname(defaults), "inventory-test.json");
  const temporary = `${published}.tmp`;
  const preload = join(h.sandbox.root, "finish-write.mjs");
  writeFileSync(temporary, "{}");
  writeFileSync(preload, `
    import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const list = fs.readdirSync;
    fs.readdirSync = (...args) => {
      const entries = list(...args);
      if (args[0] === ${JSON.stringify(dirname(defaults))} && fs.existsSync(${JSON.stringify(temporary)})) {
        fs.renameSync(${JSON.stringify(temporary)}, ${JSON.stringify(published)});
      }
      return entries;
    };
    syncBuiltinESMExports();
  `);
  const unknown = await cli(["model-defaults", "--prd", join(h.repository, "docs/prds/never-opened"), "--json"], ["--import", pathToFileURL(preload).href]);
  expect(existsSync(temporary)).toBe(false);
  expect(unknown.code, unknown.stdout).toBe(2);
  expect(unknown.json().errors).toEqual([expect.objectContaining({ code: "target_not_found", message: "Kiln has no record of this PRD, so it has no settings of its own to read or save. Open it once with kiln run <PRD-path>." })]);
});

// Kiln Accounts and Usage AC-NAME-01 ("Naming"): the command's option for the first way of picking models.
it("chooses Model for each kind of work with --each-kind-of-work, keeps --recommended as its second spelling, and prints the new name", async () => {
  h = await createHarness({ sessions: [] });
  useFixtureAgents();
  const defaults = modelDefaultsPath(h.env);
  const mode = () => (JSON.parse(readFileSync(defaults, "utf8")) as { mode?: string }).mode;
  expect((await cli(["model-defaults", "mode", "--one-model", "--json"])).code).toBe(0);
  expect(mode()).toBe("one_model");
  const each = await cli(["model-defaults", "mode", "--each-kind-of-work"]);
  expect(each.code, each.stdout).toBe(0);
  // The stored value stays `recommended`; what a person reads is the new name.
  expect(mode()).toBe("recommended");
  expect(each.stdout).toContain("\nHow models are picked: By kind of work\n");
  expect(each.stdout).not.toMatch(/Recommended model for each phase/i);
  expect((await cli(["model-defaults", "mode", "--one-model", "--json"])).code).toBe(0);
  const printed = await cli(["model-defaults"]);
  expect(printed.stdout).toContain("\nKept for By kind of work, and not used while one model runs everything:\n");
  const second = await cli(["model-defaults", "mode", "--recommended", "--json"]);
  expect(second.code, second.stdout).toBe(0);
  expect(second.json().data).toMatchObject({ mode: "recommended" });
  expect(mode()).toBe("recommended");
  // One of the three, never two.
  expect((await cli(["model-defaults", "mode", "--each-kind-of-work", "--recommended", "--json"])).code).toBe(2);
  expect((await cli(["model-defaults", "mode", "--each-kind-of-work", "--agent", "codex", "--model", "sol", "--json"])).code).toBe(2);
  const help = await cli(["model-defaults", "mode", "--help"]);
  expect(help.stdout).toContain("--each-kind-of-work");
  expect(help.stdout).not.toMatch(/recommended model for each phase/i);
});

// Kiln Accounts and Usage AC-VIEW-07 ("Command line"): a --prd save runs the page's save.
it("returns a PRD to the defaults when a --prd save makes its settings match them, and says it follows them again or still does", async () => {
  await stopped();
  const defaults = modelDefaultsPath(h.env); const own = prdSettingsPath(h.stateDirectory);
  // Set to Never, a threshold is a setting the page wouldn't show: the PRD's settings equal the defaults and are removed with it.
  const hidden = await cli(["model-defaults", "fallback", "--threshold", "80", "--prd", target()]);
  expect(hidden.code, hidden.stdout).toBe(0);
  expect(hidden.stdout).toMatch(/^Saved\. This PRD's settings match Model defaults, so it still follows the defaults\.\nModels for Customer returns: it follows Model defaults, for every PRD on this computer\.\n/);
  expect(existsSync(own)).toBe(false);
  // The setting and the threshold in one call differ from the defaults, so the PRD has its own settings.
  const differs = await cli(["model-defaults", "fallback", "--at-threshold", "--threshold", "80", "--prd", target(), "--json"]);
  expect(differs.json()).toMatchObject({ path: own, source: "prd", data: { view: "this_prd", follows: false, fallback: { use: "threshold", threshold: 80 } } });
  expect(existsSync(own)).toBe(true);
  // The save that ends the last difference removes them, and the result reads the defaults.
  const again = await cli(["model-defaults", "fallback", "--never", "--prd", target(), "--json"]);
  expect(again.code, again.stdout).toBe(0);
  expect(again.json()).toMatchObject({ path: defaults, source: "defaults", data: { source: "defaults", follows: true, fallback: { use: "never", threshold: 95 } } });
  expect(existsSync(own)).toBe(false);
  expect((await cli(["model-defaults", "fallback", "--for-everything", "--prd", target(), "--json"])).json()).toMatchObject({ source: "prd" });
  const text = await cli(["model-defaults", "restore", "--prd", target()]);
  expect(text.stdout).toMatch(/^Saved\. This PRD's settings now match Model defaults, so it follows the defaults again\.\nModels for Customer returns: it follows Model defaults/);
  expect(existsSync(own)).toBe(false);
  // A save without --prd writes Model defaults and never a PRD's own settings.
  expect((await cli(["model-defaults", "fallback", "--for-everything", "--prd", target(), "--json"])).code).toBe(0);
  const before = readFileSync(own, "utf8");
  expect((await cli(["model-defaults", "set", "--row", "mechanical", "--first-agent", "claude_code", "--first-model", "haiku", "--first-effort", "medium", "--json"])).json()).toMatchObject({ path: defaults, source: "defaults" });
  expect(readFileSync(own, "utf8")).toBe(before);
});

// Kiln Accounts and Usage AC-MODELS-03 ("Command line"): only a running Kiln changes a PRD's record.
it("sends a --prd save of the Audits row's first choice to the PRD's running Kiln while its record holds a choice for the audits, and refuses it with none running", async () => {
  await stopped();
  const own = prdSettingsPath(h.stateDirectory);
  const ownAudits = { agentId: "claude_code" as const, model: "sonnet", effort: "low" };
  const audits = () => readPrdRecord(h.stateDirectory)!.settings.modelChoices.audits;
  const holdChoice = async () => { expect(await h.engine.changeModel("audits", ownAudits)).toEqual({ ok: true }); expect(audits()).toEqual(ownAudits); };
  const setAudits = (effort: string, json = true) => cli(["model-defaults", "set", "--row", "audits", "--first-agent", "claude_code", "--first-model", "sonnet", "--first-effort", effort, "--prd", target(), ...(json ? ["--json"] : [])]);
  await holdChoice();
  const instructions = h.engine.commands.all().length;
  const saved = await setAudits("high");
  expect(saved.code, saved.stdout).toBe(0);
  expect(saved.json()).toMatchObject({ path: own, source: "prd", data: { rows: { audits: { first: { familyName: "Sonnet", effort: "high", set: true } } } } });
  // The running Kiln applied it through its instruction journal: the audits follow the row again.
  expect(h.engine.commands.all()).toHaveLength(instructions + 1);
  expect(h.engine.commands.all().at(-1)).toMatchObject({ state: "completed", instruction: { action: "model", inputs: { audits: true, use_default: true } } });
  expect(audits()).toBe("default");
  // Restore with --prd rewrites every position, the Audits row's first choice among them.
  await holdChoice();
  const restored = await cli(["model-defaults", "restore", "--prd", target()]);
  expect(restored.code, restored.stdout).toBe(0);
  expect(restored.stdout).toMatch(/^Saved\. This PRD's settings now match Model defaults, so it follows the defaults again\.\n/);
  expect(audits()).toBe("default");
  expect(existsSync(own)).toBe(false);
  // While the running Kiln can't change its audits, the save is refused whole.
  await holdChoice();
  h.engine.settingUp = true;
  const held = await setAudits("high");
  h.engine.settingUp = false;
  expect(held.code).toBe(3);
  expect(held.json().errors).toEqual([expect.objectContaining({ code: "control_unavailable", message: "Kiln is setting up the run. Change the Audits row once it has started." })]);
  expect(existsSync(own)).toBe(false);
  expect(audits()).toEqual(ownAudits);
  // A --prd save that doesn't name the Audits row's first choice needs no controller, and leaves the record alone.
  await server!.close(); server = undefined;
  rmSync(join(h.stateDirectory, "instance.lock"));
  const fallback = await cli(["model-defaults", "set", "--row", "audits", "--remove-fallback", "all", "--prd", target(), "--json"]);
  expect(fallback.code, fallback.stdout).toBe(0);
  expect(audits()).toEqual(ownAudits);
  const stored = readFileSync(own, "utf8");
  // With no Kiln running for the PRD the save that would change its record is refused, and names starting Kiln as the next step.
  for (const refused of [await setAudits("high"), await cli(["model-defaults", "restore", "--prd", target(), "--json"])]) {
    expect(refused.code).toBe(4);
    expect(refused.json()).toMatchObject({ ok: false, prd_path: target(), errors: [{ code: "controller_unreachable", next_argv: ["kiln", "run", target()], message: expect.stringContaining("only its running Kiln does") }] });
  }
  expect(readFileSync(own, "utf8")).toBe(stored);
  expect(audits()).toEqual(ownAudits);
  // Once the record holds no choice for the audits, the same command needs no controller.
  h.engine.record.settings.modelChoices.audits = "default";
  writeJsonAtomically(join(h.stateDirectory, "prd.json"), { ...readPrdRecord(h.stateDirectory)!, settings: { ...readPrdRecord(h.stateDirectory)!.settings, modelChoices: { ...readPrdRecord(h.stateDirectory)!.settings.modelChoices, audits: "default" } } });
  const direct = await setAudits("high");
  expect(direct.code, direct.stdout).toBe(0);
  expect(direct.json()).toMatchObject({ source: "prd", data: { rows: { audits: { first: { effort: "high" } } } } });
});

// Kiln Follow Your Run UI AC-DEFAULTS-02: the rows that can't change keep what they ran with, which only a running Kiln can write.
it("sends use-defaults and save-as-defaults to the PRD's running Kiln, which keeps the rows that can't change, and with none running refuses only when such a row would change", async () => {
  // Not started yet, so no choice is kept for the requirements, which were done before Kiln.
  h = await createHarness({ sessions: [] });
  (h.engine as unknown as { save(): void }).save();
  await serve();
  const own = prdSettingsPath(h.stateDirectory); const lock = join(h.stateDirectory, "instance.lock");
  const requirements = () => { const { first } = h.engine.modelsTab.view().table!.rows.requirements; return [first.agentId, first.family, first.effort]; };
  const setDefault = async (...choice: string[]) => expect((await cli(["model-defaults", "set", "--row", choice[0]!, "--first-agent", "claude_code", "--first-model", choice[1]!, "--first-effort", choice[2]!, "--json"])).code).toBe(0);
  const ownSettings = async () => { expect((await cli(["model-defaults", "fallback", "--for-everything", "--prd", target(), "--json"])).code).toBe(0); expect(existsSync(own)).toBe(true); };
  await ownSettings();
  const before = requirements();
  // The person's defaults for them change afterwards.
  await setDefault("requirements", "haiku", "low");
  const running = readFileSync(lock, "utf8"); rmSync(lock);
  const stored = readFileSync(own, "utf8");
  for (const command of ["use-defaults", "save-as-defaults"]) {
    const refused = await cli(["model-defaults", command, "--prd", target(), "--json"]);
    expect(refused.code, refused.stdout).toBe(4);
    expect(refused.json()).toMatchObject({ ok: false, errors: [{ code: "controller_unreachable", next_argv: ["kiln", "run", target()], message: "Requirements stages can't be changed now, and only this PRD's running Kiln can keep what it shows when the PRD follows the defaults. Start Kiln for it, then run the command again. Nothing changed." }] });
  }
  expect(readFileSync(own, "utf8")).toBe(stored);
  // Running, it keeps the row, and the PRD follows the defaults.
  writeFileSync(lock, running);
  const followed = await cli(["model-defaults", "use-defaults", "--prd", target(), "--json"]);
  expect(followed.code, followed.stdout).toBe(0);
  expect(existsSync(own)).toBe(false);
  expect(requirements()).toEqual(before);
  await ownSettings();
  const saved = await cli(["model-defaults", "save-as-defaults", "--prd", target()]);
  expect(saved.code, saved.stdout).toBe(0);
  expect(existsSync(own)).toBe(false);
  expect(JSON.parse(readFileSync(modelDefaultsPath(h.env), "utf8"))).toMatchObject({ rows: { requirements: { first: { family: "haiku" } } }, fallback: { use: "everything" } });
  expect(requirements()).toEqual(before);
  // Saved defaults that can't be read refuse the save as they do with none running, and never say it was made.
  expect((await cli(["model-defaults", "fallback", "--never", "--prd", target(), "--json"])).code).toBe(0);
  const defaultsFile = readFileSync(modelDefaultsPath(h.env), "utf8");
  writeFileSync(modelDefaultsPath(h.env), "{");
  const unread = await cli(["model-defaults", "save-as-defaults", "--prd", target(), "--json"]);
  expect([unread.code, unread.json().errors]).toEqual([4, [expect.objectContaining({ code: "state_unavailable", next_argv: ["kiln", "model-defaults", "restore"] })]]);
  writeFileSync(modelDefaultsPath(h.env), defaultsFile);
  // Accepted new phases start on what the tab shows, so neither changes it until their run has started.
  const accepted = vi.spyOn(h.engine, "newPhases", "get").mockReturnValue("accepted");
  for (const command of ["use-defaults", "save-as-defaults"]) expect((await cli(["model-defaults", command, "--prd", target(), "--json"])).json().errors, command).toEqual([expect.objectContaining({ code: "nothing_to_save", message: NEW_PHASES_ON_THESE })]);
  accepted.mockRestore();
  expect(existsSync(own)).toBe(true);
  // Its record keeps the row now, so with none running nothing would change and the file is simply removed.
  expect((await cli(["model-defaults", "fallback", "--never", "--prd", target(), "--json"])).code).toBe(0);
  rmSync(lock);
  const direct = await cli(["model-defaults", "use-defaults", "--prd", target(), "--json"]);
  expect(direct.code, direct.stdout).toBe(0);
  expect(existsSync(own)).toBe(false);
});

it("saves a finished run's models as the defaults once it is working again, and neither way once its new phases were accepted, with no Kiln running", async () => {
  h = await createHarness({ sessions: [] });
  const { record } = h.engine; const save = () => (h.engine as unknown as { save(): void }).save();
  const own = prdSettingsPath(h.stateDirectory);
  Object.assign(record, { startedAt: new Date().toISOString() });
  save();
  expect((await cli(["model-defaults", "fallback", "--for-everything", "--prd", target(), "--json"])).code).toBe(0);
  record.completedAt = new Date().toISOString();
  save();
  const saveIt = () => cli(["model-defaults", "save-as-defaults", "--prd", target(), "--json"]);
  expect((await saveIt()).json().errors).toEqual([expect.objectContaining({ code: "nothing_to_save", message: "The build is over, so these models can no longer be saved as your defaults." })]);
  record.continuation = { formatVersion: 1, journalIndexed: true, executions: [], currentAcceptanceId: "one", acceptances: [{ id: "one", commandId: "press", completedExecutionId: record.executionId!, newExecutionId: "next", proposalId: "a".repeat(64), state: "preparing", acceptedAt: new Date().toISOString() }] } as unknown as NonNullable<typeof record.continuation>;
  save();
  for (const command of ["use-defaults", "save-as-defaults"]) expect((await cli(["model-defaults", command, "--prd", target(), "--json"])).json().errors, command).toEqual([expect.objectContaining({ code: "nothing_to_save", message: NEW_PHASES_ON_THESE })]);
  delete record.continuation;
  Object.assign(record, { developmentAuthorization: { revision: 1, enabled: true, grants: [] } });
  save();
  expect(h.engine.workingAgain).toBe(true);
  const saved = await saveIt();
  expect(saved.code, saved.stdout).toBe(0);
  expect(existsSync(own)).toBe(false);
});
