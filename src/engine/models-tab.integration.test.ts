// The rows of the Models and Settings tabs over one real run (Kiln Follow Your Run UI AC-MODELS-04,
// AC-SETTINGS-01; technical design "Rows and When They Can Change" and "Rows That Are Over"): real
// Git, a local bare origin, scripted provider sessions and the gh stand-in. Each row closes when
// nothing left can use it, keeps the choices it closed with, and opens again when a launch ended
// before its agent ran. No paid model calls.
import { afterEach, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import type { ModelEntry } from "../account/model-list.js";
import { saveSettings } from "../models/model-defaults-edit.js";
import type { DefaultsRow } from "../models/model-rows.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { writeModelDefaults } from "../test-support/model-choices.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import type { Engine } from "./engine.js";
import { SETTING_RUN_UP, type SettingRowKey } from "./setting-rows.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; await h?.cleanup(); h = undefined; });

const MARK_MERGED = fileURLToPath(new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url));
const KEY = "acme/acme-shop#218";
/** A one-phase PRD from finished documents. */
const files = {
  "value-prd.md": "# PRD: Value\n\n## Acceptance Criteria\n- [ ] **AC-VALUE-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n## Acceptance criteria covered\nAC-VALUE-01\n\n## Phase dependencies\nNone.\n",
};
const READY: ScenarioSession = { actions: [{ result: "ready" }, { exit: 0 }] };
const merging: ScenarioSession = { actions: [{ bash: `git push -q origin HEAD:develop && node "${MARK_MERGED}" ${KEY} "$(git rev-parse HEAD)"` }, { result: "Merged #218." }, { exit: 0 }] };

/** The pull request session, which has GitHub show #218 open at the head it opened it on. */
function opening(harness: Harness): ScenarioSession {
  const view = join(harness.repository, "..", "open-view.json");
  writeFileSync(view, JSON.stringify(recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head: "HEAD_SHA" })));
  const write = `const fs=require("fs"),p=process.env.KILN_STANDIN_GH_STATE,s=JSON.parse(fs.readFileSync(p,"utf8"));s.views={...s.views,${JSON.stringify(KEY)}:JSON.parse(fs.readFileSync(process.argv[1],"utf8").replace("HEAD_SHA",process.argv[2]))};fs.writeFileSync(p,JSON.stringify(s))`;
  const session = pullRequestSession(218);
  return { actions: [session.actions[0]!, { bash: `node -e '${write}' "${view}" "$(git rev-parse HEAD)"` }, ...session.actions.slice(1)] };
}

const settingsRow = (engine: Engine, key: SettingRowKey) => engine.settingsTab.rows().find(row => row.key === key)!;
const modelsRow = (engine: Engine, row: DefaultsRow) => engine.modelsTab.view().table!.rows[row];

it("closes each row when nothing left can use it, and keeps what it ran with", async () => {
  h = await createHarness({ folder: "value", files, sessions: [], preflight: true });
  h.useGithubOrigin();
  writeFileSync(h.scenarioPath, JSON.stringify({ preflightSessions: [READY], sessions: [landingSession("src/value.mjs"), opening(h), merging] }));
  const { engine } = h;
  // This PRD keeps models of its own whose one difference, on Preflight, nobody made here: the defaults moved under it (AC-DEFAULTS-03).
  const { settingsPath } = engine.settingsPaths;
  writeFileSync(settingsPath, JSON.stringify({ schemaVersion: 7, changedHere: [], rows: { preflight: { first: { agentId: "claude_code", family: "sonnet", effort: "high" } } } }));
  engine.modelChoicesChanged();
  expect(engine.modelsTab.view()).toMatchObject({ standing: "own", canSave: true, canGoBack: true });
  // Every state each row goes through, in order, as each page that is open is told of it.
  const models: Partial<Record<DefaultsRow, string[]>> = {}; const settings: Partial<Record<SettingRowKey, string[]>> = {};
  const add = (list: string[], reason = "open") => { if (list.at(-1) !== reason) list.push(reason); };
  const note = () => {
    for (const row of ["requirements", "preflight", "standard", "audits", "pull_request"] as const) add(models[row] ??= [], modelsRow(engine, row).reason);
    for (const key of ["early_review", "branch", "phases_at_once", "pull_request", "resume_after_usage_limit"] as const) add(settings[key] ??= [], settingsRow(engine, key).reason);
  };
  note();
  const off = engine.onChange(note);
  expect(await engine.changeSettings({ autoMerge: true })).toEqual({ ok: true });
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => !!engine.record.afterDelivery?.merge?.closedAt);
  await engine.settled();
  note(); off();
  expect(models).toEqual({
    requirements: ["Done before Kiln"],
    preflight: ["open", "Done"],
    standard: ["open", "The final pull request is starting", "Done"],
    audits: ["open", "The final pull request is starting", "Done"],
    pull_request: ["open", "The merge is starting", "Running now", "Done"],
  });
  expect(settings).toEqual({
    early_review: ["Done before Kiln"],
    branch: ["open", SETTING_RUN_UP, "Set when the run started"],
    phases_at_once: ["open", SETTING_RUN_UP, "open", "The final pull request is starting", "Done"],
    pull_request: ["open", SETTING_RUN_UP, "open", "The merge is starting", "Done"],
    resume_after_usage_limit: ["open", SETTING_RUN_UP, "open", "The merge is starting", "Set when the merge started"],
  });

  // With that preflight over, nothing that can still change differed, so the PRD went back to following the defaults; the row still shows what ran.
  expect(existsSync(settingsPath)).toBe(false);
  expect(modelsRow(engine, "preflight")).toMatchObject({ first: { family: "sonnet", effort: "high" }, canChange: false, reason: "Done" });

  // Models saved later as the person's defaults don't rewrite what this PRD ran with, on the page or once Kiln starts again.
  expect(modelsRow(engine, "standard").first).toMatchObject({ family: "opus", effort: "medium" });
  writeModelDefaults(h.env, { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } });
  for (const at of [engine, h.reopen()]) {
    expect(modelsRow(at, "standard")).toMatchObject({ first: { family: "opus", effort: "medium" }, canChange: false, reason: "Done" });
    expect(at.modelsTab.view()).toMatchObject({ standing: "closed", mergeStarted: true, canSave: false, canGoBack: false, table: { canChange: false } });
  }
  // A page drawn before the build was over still has the two buttons; its press writes neither file.
  writeFileSync(settingsPath, JSON.stringify({ schemaVersion: 7, changedHere: ["audits"], rows: { audits: { first: { agentId: "claude_code", family: "haiku", effort: "low" } } } }));
  engine.modelChoicesChanged();
  const written = () => [readFileSync(settingsPath, "utf8"), readFileSync(engine.modelDefaultsFile, "utf8")];
  const before = written();
  server = await startLocalServer({ engine, port: 0, folderName: "value", featureName: "Value", token: engine.record.token });
  const origin = new URL(server.address).origin;
  for (const action of ["saveAsDefaults", "useDefaults"]) {
    const response = await fetch(new URL("/api/model-defaults", server.address), { method: "POST", headers: { "X-Kiln-Token": engine.record.token, "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ [action]: true, revision: engine.modelsTab.view().revision }) });
    expect(response.status, action).toBe(409);
    expect(await response.json()).toMatchObject({ ok: false, code: "nothing_to_save", modelsTab: { standing: "closed" } });
  }
  expect(written()).toEqual(before);
}, 60_000);

/** Claude Code's models as the account offers them, which the test changes during the run. */
class Offered implements ClaudeInfoSource {
  account = { email: "fixture@example.test", startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), limits: [] };
  modelListError = undefined;
  models: ModelEntry[] = [];
  private readonly listeners = new Set<() => void>();
  constructor(...names: string[]) { this.offer(...names); }
  offer(...names: string[]) {
    this.models = names.map(name => ({ value: name, resolvedModel: `claude-${name}-5-5`, displayName: `${name[0]!.toUpperCase()}${name.slice(1)} 5.5`, description: "", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high"], supportsAutoMode: true }));
    for (const listener of this.listeners) listener();
  }
  refreshAccount() { return Promise.resolve(); }
  onChange(listener: () => void) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}

it("opens the rows again when the pull request's launch is refused before its agent ran, and Check again launches on the choices as they then stand", async () => {
  const offered = new Offered("fable", "opus", "sonnet", "haiku");
  h = await createHarness({ folder: "value", files, sessions: [], engineOptions: { claude: offered } });
  const { engine } = h;
  const release = join(h.sandbox.root, "phase-release");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession("src/value.mjs").actions] }, pullRequestSession()] }));
  const save = (model: string) => { expect(saveSettings(engine.settingsPaths, "this_prd", { rows: { pull_request: { first: { agentId: "claude_code", family: model, effort: "high" }, fallbacks: [] } } }, engine.modelContext.lists)).toMatchObject({ ok: true }); engine.modelChoicesChanged(); };
  save("haiku");
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => h!.claudeCalls().length === 1);
  offered.offer("fable", "opus", "sonnet");
  writeFileSync(release, "");
  await engine.settled();
  expect(buildSnapshot(engine).needsYou).toMatchObject({ phaseId: "pr", kind: "selection", checks: [{ facts: [expect.stringContaining("Change the Final pull request row on this PRD's Models tab")] }] });
  expect(h.claudeCalls()).toHaveLength(1);
  for (const row of ["standard", "audits", "pull_request"] as const) expect(modelsRow(engine, row).canChange, row).toBe(true);
  expect(settingsRow(engine, "phases_at_once")).toMatchObject({ canChange: true });

  expect(await engine.changeSettings({ phasesRun: { choice: "in_parallel", atMost: 2 } })).toEqual({ ok: true });
  save("sonnet");
  expect(await engine.checkAgain(recoveryRequest(engine, "verify"))).toMatchObject({ ok: true });
  await engine.settled();
  expect(engine.record.completedAt).toBeDefined();
  const { args } = h.claudeCalls()[1]!;
  expect(args[args.indexOf("--model") + 1]).toContain("sonnet");
  expect(modelsRow(engine, "standard")).toMatchObject({ canChange: false, reason: "Done" });
  // The merge can still change: the Final pull request row's work isn't over.
  expect(modelsRow(engine, "pull_request")).toMatchObject({ canChange: true, first: { family: "sonnet" } });
  expect(engine.modelsTab.view()).toMatchObject({ standing: "closed", mergeStarted: false });
}, 60_000);
