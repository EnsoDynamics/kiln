// One PRD's Settings tab against real engines, records and the person's saved settings on disk
// (Kiln Follow Your Run UI AC-SETTINGS-01, AC-DEFAULTS-01 to 04; technical design "The Person's
// Defaults"): defaults saved on one PRD and followed by another, a save cut off between its two
// writes, what each button refuses, and saved settings that can't be read holding Start.

import { chmodSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveSettingsDefaults, settingsDefaultsPath } from "../state/settings-defaults.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { saveSettings } from "../models/model-defaults-edit.js";
import { newRequirements } from "../requirements/stages.js";
import { writeSettings } from "../test-support/model-choices.js";
import { createHarness, landingSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { createRepository, git } from "../test-support/git-repositories.js";
import { runKilnCommand } from "../kiln-command.js";
import type { Engine } from "./engine.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import type { SettingsTabView } from "./settings-tab.js";
import type { SavableRowKey, SettingRowKey } from "./setting-rows.js";
import { buildSnapshot } from "./snapshot.js";

let harness: Harness | undefined;
let server: LocalServer | undefined;
const others: Engine[] = [];
afterEach(async () => { await server?.close(); server = undefined; for (const one of others.splice(0)) one.close(); await harness?.cleanup(); harness = undefined; });

async function opened(options: Partial<Parameters<typeof createHarness>[0]> = {}) {
  const h = harness = await createHarness({ sessions: [], extraFolders: ["gift-cards"], ...options });
  const second = await h.engineFor("gift-cards");
  others.push(second);
  return { h, first: h.engine, second, path: settingsDefaultsPath(h.env) };
}
const tab = (engine: Engine) => engine.settingsTab.view();
/** Draws the PRD's page, which brings a PRD that follows the saved settings up to them. */
const drawn = (engine: Engine) => buildSnapshot(engine);
const value = (engine: Engine, key: SettingRowKey) => tab(engine).rows.find(row => row.key === key)!.value;
const standing = (engine: Engine) => { const { standing: how, canSave, canGoBack } = tab(engine); return [how, canSave, canGoBack]; };
/** What a page or `kiln settings` sends for one of the two buttons. */
const press = (engine: Engine, action: "save" | "go_back", revision = tab(engine).revision) => engine.settingsTab.useDefaults(action, revision);
const TWO = { phasesRun: { choice: "in_parallel", atMost: 2 } } as const;
const SAVED = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;

describe("the person's saved settings", () => {
  it("are what a change on one PRD becomes once saved, and reach every PRD that hasn't started and has none of its own (AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-03)", async () => {
    const { first, second, path } = await opened();
    expect(standing(first)).toEqual(["defaults", false, false]);
    // The branch is each PRD's own, never a default, so a change to it leaves the tab the person's defaults.
    expect(await first.changeSettings({ featureBranch: "feature/returns-by-hand" })).toEqual({ ok: true });
    expect([first.record.settings.featureBranch, ...standing(first)]).toEqual(["feature/returns-by-hand", "defaults", false, false]);
    for (const key of ["ownSettings", "settingsChangedHere"]) expect(first.record).not.toHaveProperty(key);
    // A change is this PRD's alone.
    expect(await first.changeSettings(TWO, { deliveryLimit: 2 })).toEqual({ ok: true });
    expect(standing(first)).toEqual(["own", true, true]);
    expect(first.record).toMatchObject({ ownSettings: true, settingsChangedHere: ["phases_at_once", "delivery_audit_loops"] });
    expect(existsSync(path)).toBe(false);
    drawn(second);
    expect(value(second, "phases_at_once")).toBe(1);

    let noticed = 0;
    second.onChange(() => { noticed++; });
    expect(await press(first, "save")).toEqual({ ok: true });
    expect(SAVED(path)).toEqual({ schemaVersion: 1, phasesRun: { choice: "in_parallel", atMost: 2 }, auditLoops: { deliveryLimit: 2, testLimit: 4 } });
    expect(standing(first)).toEqual(["defaults", false, false]);
    expect(first.record).not.toHaveProperty("ownSettings");
    expect(first.record).not.toHaveProperty("settingsChangedHere");
    // The other PRD's page hears of the file and draws the new values.
    await waitFor(() => noticed > 0);
    drawn(second);
    expect([value(second, "phases_at_once"), value(second, "delivery_audit_loops"), ...standing(second)]).toEqual([2, 2, "defaults", false, false]);
  });

  it("don't reach a PRD with settings of its own, which keeps its whole tab until nothing on it differs (AC-DEFAULTS-03)", async () => {
    const { first, second, path } = await opened();
    await second.changeSettings({ resumeAfterUsageLimit: false });
    await first.changeSettings(TWO);
    expect(await press(first, "save")).toEqual({ ok: true });
    drawn(second);
    // It kept one at a time, which now differs too, whoever changed the defaults.
    expect(value(second, "phases_at_once")).toBe(1);
    expect(await second.changeSettings({ resumeAfterUsageLimit: true })).toEqual({ ok: true });
    expect(standing(second)).toEqual(["own", true, true]);
    expect(await press(second, "go_back")).toEqual({ ok: true });
    expect([value(second, "phases_at_once"), ...standing(second)]).toEqual([2, "defaults", false, false]);
    expect(second.record).not.toHaveProperty("ownSettings");
    expect(SAVED(path)).toEqual({ schemaVersion: 1, phasesRun: { choice: "in_parallel", atMost: 2 } });
  });

  it("are followed again, on both tabs, by a PRD not started yet once its documents put the rows that differ behind it (AC-DEFAULTS-03)", async () => {
    const { h, second, path } = await opened();
    const save = () => (second as unknown as { save(): void }).save();
    second.record.requirements = newRequirements();
    save();
    // It has settings and models of its own; the person's defaults then change elsewhere, in rows it never touched.
    const mine = (family: string) => saveSettings(second.settingsPaths, "this_prd", { rows: { mechanical: { first: { agentId: "claude_code", family, effort: "low" } } } }, second.modelContext.lists);
    await second.changeSettings({ resumeAfterUsageLimit: false });
    expect(mine("opus")).toMatchObject({ ok: true });
    saveSettingsDefaults(path, () => undefined, { waitAtEarlyReview: false });
    writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } }, mechanical: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } } });
    await second.changeSettings({ resumeAfterUsageLimit: true });
    expect(mine("sonnet")).toMatchObject({ ok: true });
    second.modelChoicesChanged();
    expect([standing(second)[0], second.modelsTab.view().standing]).toEqual(["own", "own"]);
    // A technical design is there: Kiln never stops at the early review, the one setting that differed.
    second.record.requirements.designFound = true;
    save();
    expect(standing(second)).toEqual(["defaults", false, false]);
    expect(second.record).not.toHaveProperty("ownSettings");
    // No Models row closed with it, so its own models stay, though the defaults come to match them meanwhile.
    const held = readFileSync(modelDefaultsPath(h.env), "utf8");
    delete second.record.requirements.designFound;
    save();
    writeSettings(h.env, { rows: { mechanical: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } } });
    second.record.requirements.designFound = true;
    save();
    await new Promise(resolve => setImmediate(resolve));
    expect(existsSync(second.settingsPaths.settingsPath)).toBe(true);
    writeFileSync(modelDefaultsPath(h.env), held);
    // The phases are planned: no requirements stage is left to use its row.
    delete second.record.requirements;
    save();
    await waitFor(() => second.modelsTab.view().standing === "defaults");
    expect(existsSync(second.settingsPaths.settingsPath)).toBe(false);
  });

  it("name a repository Kiln can't use in the questions that let Kiln merge, without a branch (AC-SETTINGS-04)", async () => {
    const { first } = await opened();
    first.setNamedRows([], ["Kiln can’t set up acme/admin."], [{ name: "acme/admin", problem: "Kiln can’t set up acme/admin." }]);
    expect(first.mergeBranches().map(one => [one.label, one.target?.baseBranch])).toEqual([["acme-shop", "develop"], ["acme/admin", undefined]]);
    // A Yes names those Kiln can read, and none when it can read none (Kiln Start the Build Repositories AC-MERGE-02).
    expect(await first.changeSettings({ autoMerge: true, autoMergeTargets: first.mergeBranches().flatMap(one => one.target ?? []) })).toEqual({ ok: true });
    // Each row gives its own reason, though one name is part of another (Kiln Start the Build Repositories AC-SAME-01).
    first.setNamedRows([], ["Several problems."], [{ name: "acme/api-gateway", problem: "acme/api-gateway is archived." }, { name: "acme/api", problem: "acme/api has no folder here." }]);
    expect(buildSnapshot(first).repositories.slice(1).map(row => row.needs!.map(need => "text" in need && need.text))).toEqual([["acme/api-gateway is archived."], ["acme/api has no folder here."]]);
    first.record.repository.github = "acme-shop";
    expect(first.mergeBranches().every(one => !one.target)).toBe(true);
    expect(await first.changeSettings({ autoMerge: true, autoMergeTargets: [] })).toEqual({ ok: true });
  });

  it("name both of two repositories with one short name, and a base branch that couldn't be read once its origin answers (AC-SETTINGS-04)", async () => {
    const { h, first } = await opened();
    const checkout = createRepository(h.sandbox, "globex-api");
    const origin = join(h.sandbox.root, "globex-api.git");
    git(h.sandbox, checkout, "remote", "add", "origin", origin);
    const inner = first as unknown as { readNamedNotSetUp(rows: unknown[], unusable: unknown[]): Promise<void> };
    const timers = vi.spyOn(globalThis, "setTimeout");
    const askAgain = () => timers.mock.calls.filter(([, after]) => after === 30_000).map(([then]) => then as () => void);
    first.record.startedAt = first.record.setupCompletedAt = new Date().toISOString();
    first.record.repositories = [{ name: "acme-shop", kind: "prd", mainCheckoutPath: h.repository, github: "acme/acme-shop", baseBranch: "develop", worktreePath: h.repository, baseCommit: "a".repeat(40), setupCompletedAt: new Date().toISOString() }];
    const row = (addressPath: string, found?: string) => ({ shortName: "api", addressPath, name: addressPath, ...(found ? { found: { shortName: "api", github: addressPath, mainCheckoutPath: found } } : {}) });
    await inner.readNamedNotSetUp([row("acme/api"), row("globex/api", checkout)], []);
    const named = () => first.mergeBranches().map(one => [one.label, one.target?.baseBranch]);
    expect(named()).toEqual([["acme-shop", "develop"], ["acme/api", undefined], ["globex/api", undefined]]);
    // Its origin answers the next time Kiln asks, and the page hears of it.
    git(h.sandbox, checkout, "init", "-q", "--bare", origin);
    git(h.sandbox, checkout, "push", "-q", "origin", "HEAD:refs/heads/develop");
    git(h.sandbox, origin, "symbolic-ref", "HEAD", "refs/heads/develop");
    let noticed = 0;
    first.onChange(() => { noticed++; });
    expect(askAgain()).toHaveLength(1);
    askAgain()[0]!();
    await waitFor(() => noticed > 0);
    expect(named()).toEqual([["acme-shop", "develop"], ["acme/api", undefined], ["globex/api", "develop"]]);
    // Every branch it can read is known, so it asks no more.
    expect(askAgain()).toHaveLength(1);
    timers.mockRestore();
  });

  it("are read again before a PRD's first own change, and followed again after a change to a setting they never hold; `kiln settings` prints them (AC-DEFAULTS-03)", async () => {
    const { h, first, second, path } = await opened();
    // Saved a moment ago, before the other PRD's page was drawn again.
    saveSettingsDefaults(path, () => undefined, TWO);
    let said = "";
    const write = (text: string) => { said += text; };
    expect(await runKilnCommand(["settings", first.record.prdDirectory!, "--json"], { cwd: h.repository, env: h.env, stdout: { write }, stderr: { write } }), said).toBe(0);
    expect(JSON.parse(said).data).toMatchObject({ phases_run: { choice: "in_parallel", at_most: 2 } });
    await second.changeSettings({ resumeAfterUsageLimit: false });
    expect([value(second, "phases_at_once"), ...standing(second)]).toEqual([2, "own", true, true]);
    // The defaults come to match it; the next change here, though to a setting they never hold, finds nothing left that differs.
    saveSettingsDefaults(path, () => undefined, { ...TWO, resumeAfterUsageLimit: false });
    expect(await second.changeSettings({}, undefined, { refactor_pass: false })).toEqual({ ok: true });
    expect(second.record).not.toHaveProperty("ownSettings");
    expect([value(second, "extra_steps"), standing(second)]).toEqual([["refactor_pass"], ["own", false, false]]);
  });

  it("never hold what is chosen on each PRD, which Go back to my defaults leaves alone but for an audit set to 0 (AC-DEFAULTS-04)", async () => {
    const { first, path } = await opened();
    const branches = () => first.mergeBranches().map(one => one.covered);
    expect(await first.changeSettings({ autoMerge: true, featureBranch: "feature/returns-by-hand" }, { deliveryLimit: 0, testLimit: 0 }, { refactor_pass: false })).toEqual({ ok: true });
    expect(await first.changeSettings({ earlyMerges: true, earlyMergeTargets: first.mergeBranches().map(one => one.target!) })).toEqual({ ok: true });
    expect([value(first, "early_merges"), branches()]).toEqual([true, [true]]);
    // What an audit at 0 says every new PRD starts with is never this PRD's 0.
    expect(tab(first).newPrdLoops).toEqual({ deliveryLimit: 4, testLimit: 4 });
    // This PRD's own, with nothing to save or go back on.
    expect(standing(first)).toEqual(["own", false, false]);
    expect(first.record).not.toHaveProperty("ownSettings");
    expect(await press(first, "save")).toMatchObject({ ok: false, status: 409, code: "nothing_to_save" });
    await first.changeSettings(TWO);
    expect(await press(first, "save")).toEqual({ ok: true });
    expect(SAVED(path)).toEqual({ schemaVersion: 1, phasesRun: { choice: "in_parallel", atMost: 2 } });
    // The skipped audit stays skipped while the PRD follows the saved settings.
    drawn(first);
    expect(value(first, "test_audit_loops")).toBe(0);
    saveSettingsDefaults(path, () => undefined, { auditLoops: { deliveryLimit: 4, testLimit: 3 } });
    expect([value(first, "test_audit_loops"), tab(first).newPrdLoops]).toEqual([0, { deliveryLimit: 4, testLimit: 3 }]);
    await first.changeSettings({ resumeAfterUsageLimit: false });
    expect(await press(first, "go_back")).toEqual({ ok: true });
    expect(first.record.settings.featureBranch).toBe("feature/returns-by-hand");
    expect([value(first, "delivery_audit_loops"), value(first, "test_audit_loops"), value(first, "resume_after_usage_limit")]).toEqual([4, 3, true]);
    expect([value(first, "pull_request"), value(first, "extra_steps"), value(first, "early_merges"), branches()]).toEqual([true, ["refactor_pass"], true, [true]]);
  });

  it("are saved or gone back to only for the tab as it was drawn, and a refusal changes nothing (AC-DEFAULTS-02)", async () => {
    const { first, path } = await opened();
    await first.changeSettings(TWO);
    const { revision } = tab(first);
    saveSettingsDefaults(path, () => undefined, { resumeAfterUsageLimit: false });
    for (const action of ["save", "go_back"] as const) expect(await press(first, action, revision)).toMatchObject({ ok: false, status: 409, code: "stale_revision" });
    expect(SAVED(path)).toEqual({ schemaVersion: 1, resumeAfterUsageLimit: false });
    expect(value(first, "phases_at_once")).toBe(2);
    // As it is drawn now, the save writes every row that differs, the one the defaults changed since included.
    expect(await press(first, "save")).toEqual({ ok: true });
    expect(SAVED(path)).toEqual({ schemaVersion: 1, resumeAfterUsageLimit: true, phasesRun: { choice: "in_parallel", atMost: 2 } });
  });

  it("are followed again by a PRD whose save was cut off between its two writes, once its record next loads (AC-DEFAULTS-02)", async () => {
    const { h, first, path } = await opened();
    await first.changeSettings(TWO);
    // Kiln closes after the file is written and before the record is.
    const engine = first as unknown as { save(): void };
    const real = engine.save.bind(first);
    let writes = 0;
    engine.save = () => { if (++writes > 1) throw new Error("closed"); real(); };
    try { await press(first, "save"); } catch { /* closed part-way */ }
    engine.save = real;
    expect(SAVED(path)).toMatchObject(TWO);
    const again = h.reopen();
    others.push(again);
    expect(again.record).not.toHaveProperty("ownSettings");
    expect(again.record).not.toHaveProperty("settingsChangedHere");
    expect(again.record).not.toHaveProperty("savingSettingsOver");
    expect(standing(again)).toEqual(["defaults", false, false]);
  });

  it("don't end a PRD's own settings by coming to match them while Kiln is closed (AC-DEFAULTS-03)", async () => {
    const { h, first, path } = await opened();
    await first.changeSettings(TWO);
    // A save whose file couldn't be written isn't one that was cut off.
    const folder = dirname(path), { mode } = statSync(folder);
    chmodSync(folder, 0o500);
    try { await expect(press(first, "save")).rejects.toThrow(/EACCES/); } finally { chmodSync(folder, mode); }
    expect(first.record).not.toHaveProperty("savingSettingsOver");
    saveSettingsDefaults(path, () => undefined, TWO);
    const again = h.reopen();
    others.push(again);
    expect(again.record).toMatchObject({ ownSettings: true, settingsChangedHere: ["phases_at_once"] });
    // The next change of the defaults leaves it alone, as a PRD with its own.
    saveSettingsDefaults(path, () => undefined, { phasesRun: { choice: "one_at_a_time" } });
    drawn(again);
    expect(value(again, "phases_at_once")).toBe(2);
  });

  it("that can't be read hold the start of a PRD that follows them, until they are replaced or it has settings of its own (AC-DEFAULTS-01)", async () => {
    const { first, second, path } = await opened();
    writeFileSync(path, "{");
    const { unreadable, ...rest } = tab(first);
    expect(unreadable).toEqual({ path, reason: expect.stringContaining(path), canReplace: true, holdsStart: true });
    expect(rest).toMatchObject({ canSave: false, canGoBack: false });
    expect(value(first, "phases_at_once")).toBe(1);
    expect(await first.start({ refinementConfirmed: true })).toMatchObject({ ok: false, status: 409, reason: expect.stringContaining("aren't valid JSON") });
    expect(first.record.startedAt).toBeUndefined();
    // A setting of its own lets it start on what its page shows.
    await second.changeSettings(TWO);
    expect(tab(second).unreadable).toMatchObject({ holdsStart: false });
    expect(second.settingsTab.startHold()).toBeUndefined();
    expect(first.settingsTab.replaceUnreadable()).toEqual({ ok: true });
    expect(tab(first).unreadable).toBeUndefined();
    expect(first.settingsTab.startHold()).toBeUndefined();
  });
});

describe("the page's routes", () => {
  it("save, go back and replace saved settings that can't be read, answering with the tab as it now stands, and refuse a fixed row with its reason (AC-DEFAULTS-01, AC-DEFAULTS-02, AC-SETTINGS-01)", async () => {
    const { h, first, path } = await opened({ sessions: [landingSession()] });
    server = await startLocalServer({ engine: first, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: first.record.token });
    const post = async (route: string, body: unknown) => {
      const response = await fetch(new URL(route, server!.address), { method: "POST", headers: { "X-Kiln-Token": first.record.token, "Content-Type": "application/json", Origin: new URL(server!.address).origin }, body: JSON.stringify(body) });
      return { status: response.status, body: await response.json() as { code?: string; reason?: string; settingsRows?: SettingsTabView } };
    };
    const changed = await post("/api/settings", { phasesRun: { choice: "in_parallel", atMost: 2 } });
    expect(changed).toMatchObject({ status: 200, body: { settingsRows: { standing: "own", canSave: true } } });
    // A press for a tab drawn before the change answers with the tab as it is now, which is the one to press again.
    const stale = await post("/api/settings-defaults", { action: "save", revision: "0123456789abcdef" });
    expect(stale).toMatchObject({ status: 409, body: { code: "stale_revision", settingsRows: { revision: changed.body.settingsRows!.revision, canSave: true } } });
    expect(existsSync(path)).toBe(false);
    expect(await post("/api/settings-defaults", { action: "save", revision: stale.body.settingsRows!.revision })).toMatchObject({ status: 200, body: { settingsRows: { standing: "defaults", canSave: false } } });
    expect(SAVED(path)).toMatchObject({ phasesRun: { choice: "in_parallel", atMost: 2 } });

    const again = await post("/api/settings", { phasesRun: { choice: "one_at_a_time" } });
    const back = await post("/api/settings-defaults", { action: "go_back", revision: again.body.settingsRows!.revision });
    expect(back).toMatchObject({ status: 200, body: { settingsRows: { standing: "defaults" } } });
    expect(back.body.settingsRows!.rows.find(row => row.key === "phases_at_once")).toMatchObject({ value: 2 });
    expect(await post("/api/settings-defaults", { action: "go_back", revision: back.body.settingsRows!.revision })).toMatchObject({ status: 409, body: { code: "nothing_to_save" } });

    expect(await post("/api/settings-defaults", { action: "replace_unreadable" })).toMatchObject({ status: 409, body: { reason: "Your saved settings can be read again. Nothing was replaced." } });
    writeFileSync(path, "{");
    expect(await post("/api/settings-defaults", { action: "replace_unreadable" })).toMatchObject({ status: 200 });
    expect(SAVED(path)).toMatchObject({ schemaVersion: 1, phasesRun: { choice: "one_at_a_time" } });
    for (const body of [{ action: "save" }, { action: "replace_unreadable", revision: "x" }, { action: "forget", revision: "x" }, { action: "save", revision: "x", rows: [] }]) expect((await post("/api/settings-defaults", body)).status, JSON.stringify(body)).toBe(400);

    expect(await first.start({ refinementConfirmed: true })).toEqual({ ok: true });
    expect(await post("/api/settings", { featureBranch: "feature/other" })).toMatchObject({ status: 409, body: { code: "setting_fixed", reason: "Branch can’t be changed now: Set when the run started." } });
    expect(await post("/api/settings", { waitAtEarlyReview: false })).toMatchObject({ status: 409, body: { code: "setting_fixed", reason: "Early stakeholder review can’t be changed now: Done before Kiln." } });
    await h.engine.settled();
  });
});

describe("a run's settings", () => {
  it("are the saved ones as they stand at Start, which no later save reaches, and a row that can't change is refused whoever asks (AC-SETTINGS-01, AC-DEFAULTS-03)", async () => {
    const { first, path } = await opened({ sessions: [landingSession()] });
    // Saved a moment before Start, with no page drawn since.
    saveSettingsDefaults(path, () => undefined, { auditLoops: { deliveryLimit: 2, testLimit: 4 } });
    expect(await first.start({ refinementConfirmed: true })).toEqual({ ok: true });
    expect(value(first, "delivery_audit_loops")).toBe(2);
    saveSettingsDefaults(path, () => undefined, { auditLoops: { deliveryLimit: 1, testLimit: 4 } });
    drawn(first);
    expect(value(first, "delivery_audit_loops")).toBe(2);
    // The defaults differ from it now, so it can be saved or gone back on, though nobody changed it here.
    expect(standing(first)).toEqual(["own", true, true]);
    for (const change of [{ featureBranch: "feature/other" }, { waitAtEarlyReview: false }] as const) {
      expect(await first.changeSettings(change)).toMatchObject({ ok: false, status: 409, code: "setting_fixed" });
    }
    expect(await first.changeSettings({ featureBranch: "feature/other" })).toMatchObject({ reason: "Branch can’t be changed now: Set when the run started." });
    expect(await first.changeSettings({ waitAtEarlyReview: false })).toMatchObject({ reason: "Early stakeholder review can’t be changed now: Done before Kiln." });
    // A refusal is whole: nothing else the change names is saved.
    await first.changeSettings({ ...TWO, featureBranch: "feature/other" });
    expect(value(first, "phases_at_once")).toBe(1);
    await first.changeSettings(TWO);
    expect(first.record.settingsChangedHere).toEqual(["phases_at_once"] satisfies SavableRowKey[]);
    expect(first.record).not.toHaveProperty("ownSettings");
    await first.settled();
  });
});
