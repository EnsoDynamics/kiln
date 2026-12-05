// Changing Model defaults and a model choice (Kiln Phase Model Tiers AC-DEFAULT-02, AC-DEFAULT-05,
// AC-FALLBACK-01; technical design "Model defaults file" and the omitted-effort rule in "Command
// line"), and saving a set of changes for every PRD or for one PRD against real settings files
// (Kiln Model Modes AC-SAVE-03, AC-SAVE-04, AC-SAVE-05; technical design "Saving").

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ModelEntry } from "../account/model-list.js";
import { checkModelChoice, chooseForPrd, effortToSave, familyOptions, saveSettings, settingsView, useDefaults } from "./model-defaults-edit.js";
import { readModelDefaults } from "./model-defaults.js";
import { cursorKey } from "./cursor-choice.js";
import { configuredFallbacks } from "./resolver.js";
import type { SettingsChange } from "./settings-change.js";

let dir: string; let path: string; let own: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "kiln-defaults-edit-")); path = join(dir, "model-defaults.json"); mkdirSync(join(dir, "prd")); own = join(dir, "prd", "model-settings.json"); });
afterEach(() => { chmodSync(join(dir, "prd"), 0o700); rmSync(dir, { recursive: true, force: true }); });

const entry = (value: string, displayName: string, over: Partial<ModelEntry> = {}): ModelEntry => ({ value, resolvedModel: value, displayName, description: "", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high", "xhigh"] as never, supportsAutoMode: true, ...over });
const claude = [entry("opus", "Opus 5.5"), entry("haiku", "Haiku 5.5", { supportsEffort: false, supportedEffortLevels: [] })];
const codex = [entry("gpt-6.1-sol", "GPT-6.1-Sol", { defaultEffort: "medium" }), entry("gpt-6.2-sol", "GPT-6.2-Sol", { defaultEffort: "medium" }), entry("gpt-6-astra", "GPT-6-Astra", { defaultEffort: "ultra" })];
const lists = { claude_code: { models: claude }, codex: { models: codex } };
const json = (at: string) => JSON.parse(readFileSync(at, "utf8")) as unknown;
const file = () => json(path);
const ownFile = () => json(own);
/** A settings file as the version before each agent had its own threshold wrote it (schema 4). */
const write = (at: string, settings: object) => writeFileSync(at, JSON.stringify({ schemaVersion: 4, ...settings }));
/** Every agent's threshold at one percent, as schema 5 holds a threshold saved for every agent. */
const every = (percent: number) => ({ claude_code: percent, codex: percent, cursor: percent });
/** A save for every PRD with no PRD in hand, as a command without --prd makes it. */
const forEveryPrd = (change: SettingsChange, withLists: Parameters<typeof saveSettings>[3] = lists) => saveSettings({ defaultsPath: path }, "every_prd", change, withLists);
/** A save from the page of the PRD whose own settings would be at `own`. */
const fromPrd = (target: "every_prd" | "this_prd", change: SettingsChange) => saveSettings({ defaultsPath: path, settingsPath: own }, target, change, lists);
const opus = (effort: string) => ({ agentId: "claude_code" as const, family: "opus", effort });
const sol = (effort: string) => ({ agentId: "codex" as const, family: "sol", effort });

describe("the omitted-effort rule", () => {
  it("fills in the agent's default when the model offers it, saves none for a model that takes none, and refuses otherwise", () => {
    expect(effortToSave(codex[1]!, undefined)).toEqual({ effort: "medium" });
    expect(effortToSave(codex[2]!, undefined)).toEqual({ problem: "Choose an effort for GPT-6-Astra; no supported default was reported." });
    expect(effortToSave(claude[0]!, undefined)).toEqual({ problem: "Choose an effort for Opus 5.5; no supported default was reported." });
    expect(effortToSave(claude[1]!, undefined)).toEqual({});
    expect(effortToSave(claude[1]!, "high")).toEqual({ problem: "Haiku 5.5 takes no effort; leave the effort out." });
    expect(checkModelChoice({ agentId: "codex", model: "gpt-6.1-sol" }, lists)).toEqual({ ok: true, choice: { agentId: "codex", model: "gpt-6.1-sol", effort: "medium" } });
  });
});

describe("saving for every PRD (AC-SAVE-03)", () => {
  it("saves only what the person set, the family's newest model deciding the default effort", () => {
    expect(forEveryPrd({ rows: { standard: { fallback: { agentId: "codex", family: "sol" } } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { fallbacks: [sol("medium")] } } });
  });

  it("refuses a row on one agent unless both sides move in one save", () => {
    expect(forEveryPrd({ rows: { audits: { first: sol("high") } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("would both be on Codex") });
    expect(existsSync(path)).toBe(false);
    expect(forEveryPrd({ rows: { audits: { first: sol("high"), fallback: opus("high") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { audits: { first: sol("high"), fallbacks: [opus("high")] } } });
  });

  it("saves each of the three fallback settings and a threshold from 1 to 100 (AC-WHEN-01)", () => {
    for (const threshold of [101, 0, 1.5]) expect(forEveryPrd({ fallback: { threshold } })).toEqual({ ok: false, status: 422, reason: "The threshold is a whole-number percent from 1 to 100." });
    expect(existsSync(path)).toBe(false);
    for (const threshold of [1, 100]) { expect(forEveryPrd({ fallback: { threshold } })).toEqual({ ok: true }); expect(file()).toEqual({ schemaVersion: 5, fallback: { thresholds: every(threshold) } }); }
    for (const use of ["threshold", "everything", "never"] as const) { expect(forEveryPrd({ fallback: { use } })).toEqual({ ok: true }); expect(file()).toEqual({ schemaVersion: 5, fallback: { use, thresholds: every(100) } }); }
  });

  it("sets every agent's threshold with threshold and only the named agents' with thresholds, storing schema 5 by agent on the first write over a schema 4 file (Kiln Accounts and Usage AC-THRESH-01, AC-THRESH-03)", () => {
    write(path, { rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", threshold: 90 } });
    expect(forEveryPrd({ fallback: { thresholds: { cursor: 80 } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: { claude_code: 90, codex: 90, cursor: 80 } } });
    expect(forEveryPrd({ fallback: { thresholds: { codex: 70 } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: { claude_code: 90, codex: 70, cursor: 80 } } });
    expect(forEveryPrd({ fallback: { threshold: 85 } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: every(85) } });
    // A value that isn't a whole percent, or an agent Kiln doesn't know, is refused and nothing is written.
    for (const thresholds of [{ cursor: 0 }, { cursor: 101 }, { codex: 50.5 }]) expect(forEveryPrd({ fallback: { thresholds } }), JSON.stringify(thresholds)).toEqual({ ok: false, status: 422, reason: "The threshold is a whole-number percent from 1 to 100." });
    expect(forEveryPrd({ fallback: { thresholds: { gemini: 80 } as never } })).toMatchObject({ ok: false, status: 400 });
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: every(85) } });
    // An agent the file doesn't hold reads 95 and says so; one it holds says it is set.
    writeFileSync(path, JSON.stringify({ schemaVersion: 5, fallback: { use: "threshold", thresholds: { cursor: 80 } } }));
    expect(settingsView({ defaultsPath: path }, { lists, agents: [] })).toMatchObject({ ok: true, view: { fallback: { use: "threshold", enabled: true,
      thresholds: { claude_code: { percent: 95, set: false }, codex: { percent: 95, set: false }, cursor: { percent: 80, set: true } } } } });
    expect((settingsView({ defaultsPath: path }, { lists, agents: [] }) as { view: { fallback: object } }).view.fallback).not.toHaveProperty("threshold");
    // Restore clears every threshold.
    expect(forEveryPrd({ restore: true })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5 });
  });

  it("saves the mode with its one model, checked as a row's side is, and keeps each mode's settings while the other is selected (AC-MODE-01)", () => {
    write(path, { rows: { standard: { first: opus("high") } }, fallback: { use: "everything" } });
    expect(forEveryPrd({ mode: "one_model", oneModel: { agentId: "codex", family: "sol" } })).toEqual({ ok: true });
    // The rows and the fallback setting stay in the file under one model, and return when Recommended is selected again.
    expect(file()).toEqual({ schemaVersion: 5, mode: "one_model", oneModel: sol("medium"), rows: { standard: { first: opus("high") } }, fallback: { use: "everything" } });
    expect(forEveryPrd({ mode: "recommended" })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, mode: "recommended", oneModel: sol("medium"), rows: { standard: { first: opus("high") } }, fallback: { use: "everything" } });
    expect(forEveryPrd({ oneModel: { agentId: "claude_code", family: "opus" } })).toEqual({ ok: false, status: 422, reason: "Choose an effort for Opus 5.5; no supported default was reported." });
  });

  it("changes the Preflight and Pull request rows like the others, each on its own, and refuses both of a row's sides on one agent (AC-SPLIT-01)", () => {
    expect(forEveryPrd({ rows: { preflight: { first: opus("low") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { preflight: { first: opus("low") } } });
    expect(forEveryPrd({ rows: { pull_request: { first: opus("medium") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { preflight: { first: opus("low") }, pull_request: { first: opus("medium") } } });
    expect(forEveryPrd({ rows: { preflight: { fallback: opus("high") } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("The Preflight row's first choice and fallback would both be on Claude Code") });
    expect(forEveryPrd({ rows: { pull_request: { fallback: opus("high") } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("The Pull request row's first choice and fallback would both be on Claude Code") });
  });

  it("writes a schema 3 file's Preflight and pull request row as the two rows on the first save over it (AC-SPLIT-03)", () => {
    writeFileSync(path, JSON.stringify({ schemaVersion: 3, rows: { preflight_pr: { first: opus("low") } }, fallback: { use: "never" } }));
    expect(forEveryPrd({ rows: { standard: { fallback: sol("high") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { fallbacks: [sol("high")] }, preflight: { first: opus("low") }, pull_request: { first: opus("low") } }, fallback: { use: "never" } });
  });

  it("stores schema 4 on the first write over a schema 1 file, keeping the carried rows and the switch as they read (AC-CARRY-01; AC-SPLIT-03)", () => {
    const audits = { first: opus("low") };
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, rows: { audits }, fallback: { enabled: true, threshold: 90 } }));
    expect(forEveryPrd({ rows: { standard: { fallback: sol("high") } } })).toEqual({ ok: true });
    const carried = { first: audits.first, fallbacks: [sol("xhigh")] };
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { fallbacks: [sol("high")] }, audits, preflight: carried, pull_request: carried }, fallback: { use: "threshold", thresholds: every(90) } });
    // A later change to the Audits row no longer reaches the rows it was carried into.
    forEveryPrd({ rows: { audits: { first: opus("high") } } });
    expect((file() as { rows: Record<string, unknown> }).rows).toMatchObject({ preflight: carried, pull_request: carried });
  });

  it("restores all of the defaults, the mode, the one model and the fallback setting with its threshold included, then applies the rest (SAVE-008)", () => {
    write(path, { mode: "one_model", oneModel: sol("low"), rows: { demanding: { first: opus("high") } }, fallback: { use: "everything", threshold: 80 } });
    expect(forEveryPrd({ restore: true })).toEqual({ ok: true });
    // Clearing the fields, not writing Kiln's values, keeps the file holding only what the person set.
    expect(file()).toEqual({ schemaVersion: 5 });
    write(path, { mode: "one_model", rows: { demanding: { first: opus("high") } }, fallback: { use: "everything", threshold: 80 } });
    expect(forEveryPrd({ restore: true, fallback: { use: "threshold", threshold: 90 } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, fallback: { use: "threshold", thresholds: every(90) } });
    // After Restore a row is checked against Kiln's sides, not the ones the file held.
    write(path, { rows: { standard: { first: sol("high"), fallback: opus("high") } } });
    expect(forEveryPrd({ restore: true, rows: { standard: { fallback: opus("high") } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("would both be on Claude Code") });
  });

  it("refuses a save while the model list can't be read", () => {
    expect(forEveryPrd({ rows: { standard: { first: opus("high") } } }, { claude_code: { error: "Couldn’t load Claude Code’s models." } })).toEqual({ ok: false, status: 422, reason: "Couldn’t load Claude Code’s models." });
  });

  it("refuses every save over Model defaults that don't parse but Restore, which leaves every setting at Kiln's choice and says the fallback is now off", () => {
    writeFileSync(path, "{ broken");
    expect(forEveryPrd({ fallback: { use: "everything" } })).toMatchObject({ ok: false, status: 409, source: "defaults", path, canRestore: true, reason: expect.stringContaining("isn't valid JSON") });
    expect(readFileSync(path, "utf8")).toBe("{ broken");
    expect(forEveryPrd({ restore: true })).toEqual({ ok: true, notice: "Kiln's defaults are restored, and the fallback is now off." });
    expect(file()).toEqual({ schemaVersion: 5 });
    // A file a newer Kiln wrote isn't Kiln's to rewrite.
    writeFileSync(path, JSON.stringify({ schemaVersion: 99 }));
    expect(forEveryPrd({ restore: true })).toMatchObject({ ok: false, status: 409, source: "defaults", canRestore: false });
    expect(file()).toEqual({ schemaVersion: 99 });
  });

  it("lists each agent's families at their newest version", () => {
    expect(familyOptions("codex", codex).map(one => [one.family, one.modelName])).toEqual([["sol", "GPT-6.2-Sol"], ["astra", "GPT-6-Astra"]]);
    expect(familyOptions("claude_code", claude).map(one => [one.family, one.efforts])).toEqual([["opus", ["low", "medium", "high", "xhigh"]], ["haiku", []]]);
  });
});

describe("saving for this PRD only (AC-SAVE-04)", () => {
  it("gives a PRD that follows the defaults its own settings: what Model defaults holds, with the change, and nothing Kiln chose", () => {
    write(path, { rows: { standard: { first: opus("high") } }, fallback: { threshold: 90 } });
    expect(fromPrd("this_prd", { fallback: { use: "everything" } })).toEqual({ ok: true });
    // The copy holds only what the person set, so a row nobody set still follows Kiln's current choice (SAVE-006).
    expect(ownFile()).toEqual({ schemaVersion: 5, rows: { standard: { first: opus("high") } }, fallback: { use: "everything", thresholds: every(90) } });
    // The defaults and every other PRD are unchanged.
    expect(file()).toEqual({ schemaVersion: 4, rows: { standard: { first: opus("high") } }, fallback: { threshold: 90 } });
  });

  it("copies a schema 1 file as it reads: the switch as the threshold setting and the row carried from a changed Audits row", () => {
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, rows: { audits: { first: opus("low") } }, fallback: { enabled: true, threshold: 90 } }));
    expect(fromPrd("this_prd", { mode: "one_model", oneModel: sol("high") })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 5, mode: "one_model", oneModel: sol("high"), rows: { audits: { first: opus("low") }, preflight: { first: opus("low"), fallbacks: [sol("xhigh")] }, pull_request: { first: opus("low"), fallbacks: [sol("xhigh")] } }, fallback: { use: "threshold", thresholds: every(90) } });
    // The schema 1 file is read, never rewritten, by a save that doesn't go to it.
    expect(file()).toEqual({ schemaVersion: 1, rows: { audits: { first: opus("low") } }, fallback: { enabled: true, threshold: 90 } });
  });

  it("changes only its own settings once it has them, and a later save for every PRD from elsewhere doesn't reach them", () => {
    write(own, { fallback: { use: "everything" } });
    expect(fromPrd("this_prd", { rows: { mechanical: { first: opus("low") } } })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 5, rows: { mechanical: { first: opus("low") } }, fallback: { use: "everything" } });
    expect(existsSync(path)).toBe(false);
    expect(forEveryPrd({ fallback: { use: "threshold", threshold: 70 } })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 5, rows: { mechanical: { first: opus("low") } }, fallback: { use: "everything" } });
  });

  it("empties the PRD's own settings on Restore, which remain its own", () => {
    write(path, { fallback: { use: "threshold" } });
    write(own, { mode: "one_model", fallback: { use: "everything" } });
    expect(fromPrd("this_prd", { restore: true })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 5 });
    expect(file()).toEqual({ schemaVersion: 4, fallback: { use: "threshold" } });
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", mode: "recommended", fallback: { use: "never", threshold: 95 } } });
  });

  it("refuses to create own settings while Model defaults can't be read, and refuses every save over own settings that can't be read", () => {
    writeFileSync(path, "{ broken");
    expect(fromPrd("this_prd", { fallback: { use: "everything" } })).toMatchObject({ ok: false, status: 409, source: "defaults", path });
    expect(fromPrd("this_prd", { restore: true })).toMatchObject({ ok: false, status: 409, source: "defaults" });
    expect(existsSync(own)).toBe(false);
    // Rewriting the PRD's file from Kiln's choices would quietly end a setting such as For everything, so Restore is refused too.
    rmSync(path); writeFileSync(own, "{ broken");
    for (const target of ["this_prd", "every_prd"] as const) expect(fromPrd(target, { restore: true })).toMatchObject({ ok: false, status: 409, source: "prd", path: own, canRestore: true });
    expect(readFileSync(own, "utf8")).toBe("{ broken");
    expect(existsSync(path)).toBe(false);
  });

  it("writes own settings as usual while Model defaults can't be read: a PRD with its own settings needs nothing from them", () => {
    writeFileSync(path, "{ broken");
    write(own, { mode: "one_model" });
    expect(fromPrd("this_prd", { mode: "recommended" })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 5, mode: "recommended" });
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", holdsSettings: true } });
  });
});

describe("saving for every PRD from a PRD with its own settings (AC-SAVE-03, SAVE-004)", () => {
  it("puts only what changed into the defaults and into the PRD's own settings, leaving the rest of each as it was", () => {
    write(path, { rows: { mechanical: { first: opus("low") } }, fallback: { use: "threshold", threshold: 90 } });
    write(own, { rows: { audits: { first: opus("medium") } }, fallback: { use: "everything" } });
    expect(fromPrd("every_prd", { rows: { demanding: { first: opus("xhigh") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") }, mechanical: { first: opus("low") } }, fallback: { use: "threshold", thresholds: every(90) } });
    expect(ownFile()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") }, audits: { first: opus("medium") } }, fallback: { use: "everything" } });
    // Saving the same changes again changes nothing: a repeat after a failed second write is safe.
    expect(fromPrd("every_prd", { rows: { demanding: { first: opus("xhigh") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") }, mechanical: { first: opus("low") } }, fallback: { use: "threshold", thresholds: every(90) } });
    expect(ownFile()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") }, audits: { first: opus("medium") } }, fallback: { use: "everything" } });
  });

  it("checks both files before writing either, and says which refused", () => {
    // The PRD's Standard row is on the other agents, so the same change passes in its file and fails in Model defaults, and the reverse.
    write(own, { rows: { standard: { first: sol("high"), fallback: opus("high") } } });
    const before = readFileSync(own, "utf8");
    expect(fromPrd("every_prd", { rows: { standard: { first: sol("low") } }, fallback: { use: "everything" } })).toEqual({ ok: false, status: 422, reason: "Model defaults: The Standard row's first choice and fallback would both be on Codex. To move the row to Codex, change both sides in one save. Nothing was saved." });
    expect(fromPrd("every_prd", { rows: { standard: { first: opus("low") } }, fallback: { use: "everything" } })).toEqual({ ok: false, status: 422, reason: "This PRD's own settings: The Standard row's first choice and fallback would both be on Claude Code. To move the row to Claude Code, change both sides in one save. Nothing was saved." });
    expect(existsSync(path)).toBe(false);
    expect(readFileSync(own, "utf8")).toBe(before);
  });

  it("reports a committed save if its second write fails and finishes it before the next read", () => {
    write(own, { fallback: { use: "everything" } });
    // The PRD's state directory can't be written, so its file can't be replaced after Model defaults was.
    chmodSync(join(dir, "prd"), 0o500);
    const failed = fromPrd("every_prd", { rows: { demanding: { first: opus("xhigh") } } });
    expect(failed).toMatchObject({ ok: false, status: 500, committed: true, transactionId: expect.any(String), reason: expect.stringContaining("Recovery is pending") });
    expect(useDefaults({ defaultsPath: path, settingsPath: own })).toMatchObject({ ok: false, committed: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } } });
    expect(ownFile()).toEqual({ schemaVersion: 4, fallback: { use: "everything" } });
    chmodSync(join(dir, "prd"), 0o700);
    const recovered = settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] });
    expect(recovered.ok).toBe(true);
    expect(file()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } } });
    expect(ownFile()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } }, fallback: { use: "everything" } });
  });

  it("restores all of the defaults and ends the PRD's own settings, so it follows the restored defaults (SAVE-008)", () => {
    write(path, { mode: "one_model", rows: { mechanical: { first: opus("low") } }, fallback: { use: "threshold", threshold: 90 } });
    write(own, { fallback: { use: "everything" } });
    expect(fromPrd("every_prd", { restore: true, rows: { demanding: { first: opus("xhigh") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } } });
    expect(existsSync(own)).toBe(false);
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "defaults", mode: "recommended", fallback: { use: "never", threshold: 95 } } });
  });

  it("is refused before either file is written while Model defaults can't be read, unless it restores them", () => {
    writeFileSync(path, "{ broken");
    write(own, { fallback: { use: "everything" } });
    expect(fromPrd("every_prd", { rows: { demanding: { first: opus("xhigh") } } })).toMatchObject({ ok: false, status: 409, reason: expect.stringContaining(`Model defaults at ${path} isn't valid JSON`) });
    expect(readFileSync(path, "utf8")).toBe("{ broken");
    expect(ownFile()).toEqual({ schemaVersion: 4, fallback: { use: "everything" } });
    expect(fromPrd("every_prd", { restore: true })).toEqual({ ok: true, notice: "Kiln's defaults are restored, and the fallback is now off." });
    expect(file()).toEqual({ schemaVersion: 5 });
    expect(existsSync(own)).toBe(false);
  });
});

describe("Use my defaults here (AC-SAVE-05)", () => {
  const paths = () => ({ defaultsPath: path, settingsPath: own });

  it("removes the PRD's own settings, so it follows the defaults again, and leaves a PRD with none as it is", () => {
    write(path, { fallback: { use: "threshold" } });
    write(own, { fallback: { use: "everything" } });
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", fallback: { use: "everything" } } });
    expect(useDefaults(paths())).toEqual({ ok: true });
    expect(existsSync(own)).toBe(false);
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "defaults", fallback: { use: "threshold" } } });
    expect(useDefaults(paths())).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 4, fallback: { use: "threshold" } });
  });

  it("is the one write allowed over own settings that don't parse, whether or not Model defaults can be read, and is refused over a newer Kiln's file", () => {
    writeFileSync(path, "{ broken"); writeFileSync(own, "{ broken");
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: false, status: 409, source: "prd", path: own, canRestore: true, reason: expect.stringContaining("Use my defaults here") });
    expect(useDefaults(paths())).toEqual({ ok: true });
    expect(existsSync(own)).toBe(false);
    // The PRD then follows Model defaults, whose own error shows.
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: false, status: 409, source: "defaults", path, canRestore: true });
    writeFileSync(own, JSON.stringify({ schemaVersion: 99 }));
    expect(useDefaults(paths())).toMatchObject({ ok: false, status: 409, source: "prd", canRestore: false, reason: expect.stringContaining("was written by a newer Kiln") });
    expect(existsSync(own)).toBe(true);
  });
});

describe("the settings in force as the page and the commands show them", () => {
  it("shows a PRD's own settings in place of Model defaults, each choice saying whether that file holds it, with Kiln's choices for Restore", () => {
    write(path, { rows: { standard: { first: opus("high") } } });
    const agents = [{ agentId: "claude_code" as const, installed: true }, { agentId: "codex" as const, installed: true }];
    const defaults = settingsView({ defaultsPath: path, settingsPath: own }, { prd: "Customer returns", lists, agents });
    expect(defaults).toMatchObject({ ok: true, view: { source: "defaults", prd: "Customer returns", holdsSettings: true, mode: "recommended", oneModel: { agent: "Claude Code", familyName: "Opus", effort: "high", modelName: "Opus 5.5", set: false }, rows: { standard: { first: { effort: "high", set: true }, fallback: { set: false } } }, fallback: { use: "never", threshold: 95, enabled: false } } });
    write(own, { mode: "one_model", oneModel: sol("low"), fallback: { use: "everything" } });
    const prd = settingsView({ defaultsPath: path, settingsPath: own }, { prd: "Customer returns", lists, agents });
    expect(prd).toMatchObject({ ok: true, view: { source: "prd", mode: "one_model", oneModel: { agent: "Codex", familyName: "GPT Sol", modelName: "GPT-6.2-Sol", effort: "low", set: true }, rows: { standard: { first: { effort: "medium", set: false } } }, fallback: { use: "everything", enabled: true },
      // What an empty file reads as now: Kiln's rows, the recommended mode, Never at 95, and the one model for this computer.
      kilnChoices: { mode: "recommended", oneModel: { agentId: "claude_code", family: "opus", effort: "high", set: false }, rows: { standard: { first: { family: "opus", effort: "medium", set: false } }, preflight: { fallback: { family: "sol", effort: "medium" } }, pull_request: { first: { family: "opus", effort: "high" }, fallback: { family: "sol", effort: "high" } } }, fallback: { use: "never", threshold: 95 } } } });
    // Read with no PRD, a command sees Model defaults alone.
    expect(settingsView({ defaultsPath: path }, { lists, agents })).toMatchObject({ ok: true, view: { source: "defaults", mode: "recommended" } });
    expect((settingsView({ defaultsPath: path }, { lists, agents }) as { view: object }).view).not.toHaveProperty("prd");
  });

  it("decides the one model when read, where Claude Code isn't installed, and says a restore would change nothing while no file holds a field", () => {
    const view = settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [{ agentId: "codex", installed: true }] });
    expect(view).toMatchObject({ ok: true, view: { holdsSettings: false, oneModel: { agentId: "codex", family: "sol", effort: "high", set: false }, kilnChoices: { oneModel: { agentId: "codex", family: "sol", effort: "high" } } } });
    // A PRD's own settings holding nothing leave Restore with nothing to change; one field in either file gives it something.
    write(own, {});
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", holdsSettings: false } });
    write(path, { fallback: { threshold: 90 } });
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", holdsSettings: true } });
  });
});

describe("named Cursor choices and ordered fallbacks", () => {
  const preset = (context: string) => {
    const model = "claude-opus-4-8";
    const launchSpec = `${model}[thinking=true,context=${context},effort=high,fast=false]`;
    const cursor = { agentId: "cursor" as const, model, launchSpec, parameters: { thinking: true, context, effort: "high", fast: false } };
    return entry(cursorKey(cursor), `Opus 4.8 · ${context}, high, fast=false`, { cursor, supportsEffort: false });
  };
  const normal = preset("300k"); const large = preset("1m");
  const native = { ...lists, cursor: { models: [normal, large] } };
  it("preserves the exact preset when a slot moves, including false, and an explicit empty list in both scopes", () => {
    const paths = { defaultsPath: path, settingsPath: own };
    const save = (change: SettingsChange) => saveSettings(paths, "every_prd", change, native);
    write(own, {});
    expect(save({ oneModel: normal.cursor!, rows: { standard: { fallbacks: [sol("high"), large.cursor!] } } })).toEqual({ ok: true });
    const stored = readFileSync(path, "utf8");
    expect(save({ rows: { standard: { fallbacks: [normal.cursor!, large.cursor!] } } })).toMatchObject({ status: 422, reason: expect.stringContaining("different CLI") });
    expect(readFileSync(path, "utf8")).toBe(stored);
    const read = readModelDefaults(path);
    if (!read.ok) throw new Error(read.reason);
    expect(configuredFallbacks({ defaults: read.defaults, row: "standard", lists: native }, { agentId: "codex" })).toMatchObject([{ slot: 2, ...large.cursor }]);
    expect(save({ rows: { standard: { removeFallback: 1 } } })).toEqual({ ok: true });
    for (const file of [path, own]) expect(json(file)).toMatchObject({ rows: { standard: { fallbacks: [large.cursor] } }, oneModel: normal.cursor });
    expect(save({ rows: { standard: { removeFallback: 1 } } })).toEqual({ ok: true });
    for (const file of [path, own]) expect(json(file)).toMatchObject({ rows: { standard: { fallbacks: [] } } });
  });
  it("removes Fallback 2 while Fallback 1 stays, in both scopes, and refuses a third fallback with nothing written (AC-CHOICE-02)", () => {
    const paths = { defaultsPath: path, settingsPath: own };
    const save = (change: SettingsChange) => saveSettings(paths, "every_prd", change, native);
    write(own, {});
    expect(save({ rows: { standard: { fallbacks: [sol("high"), large.cursor!] } } })).toEqual({ ok: true });
    expect(save({ rows: { standard: { removeFallback: 2 } } })).toEqual({ ok: true });
    for (const file of [path, own]) expect(json(file)).toMatchObject({ rows: { standard: { fallbacks: [sol("high")] } } });
    const stored = [readFileSync(path, "utf8"), readFileSync(own, "utf8")];
    expect(save({ rows: { standard: { fallbacks: [sol("high"), large.cursor!, opus("high")] } } })).toEqual({ ok: false, status: 422, reason: "Model defaults: A row takes at most two fallbacks. Nothing was saved." });
    expect([readFileSync(path, "utf8"), readFileSync(own, "utf8")]).toEqual(stored);
  });
  it("changes one fallback while the other stays, and refuses the first choice's CLI in Fallback 2 or Fallback 2 before Fallback 1, nothing written (AC-CHOICE-02)", () => {
    const paths = { defaultsPath: path, settingsPath: own };
    const save = (change: SettingsChange) => saveSettings(paths, "every_prd", change, native);
    const both = () => [readFileSync(path, "utf8"), readFileSync(own, "utf8")];
    write(own, {});
    expect(save({ rows: { standard: { first: opus("high"), fallbacks: [sol("high"), large.cursor!] } } })).toEqual({ ok: true });
    expect(save({ rows: { standard: { fallback: sol("low") } } })).toEqual({ ok: true });
    for (const file of [path, own]) expect(json(file)).toMatchObject({ rows: { standard: { fallbacks: [sol("low"), large.cursor] } } });
    expect(save({ rows: { standard: { fallback2: normal.cursor! } } })).toEqual({ ok: true });
    for (const file of [path, own]) expect(json(file)).toMatchObject({ rows: { standard: { fallbacks: [sol("low"), normal.cursor] } } });
    let stored = both();
    expect(save({ rows: { standard: { fallbacks: [sol("high"), opus("medium")] } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("would both be on Claude Code") });
    expect(both()).toEqual(stored);
    expect(save({ rows: { standard: { fallbacks: [] } } })).toEqual({ ok: true });
    stored = both();
    expect(save({ rows: { standard: { fallback2: large.cursor! } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("Choose Fallback 1 before Fallback 2.") });
    expect(both()).toEqual(stored);
  });
  it("saves one Cursor model for just this PRD, exact preset in the PRD's file and Model defaults untouched (AC-CHOICE-01)", () => {
    write(path, { rows: { standard: { first: opus("high") } } });
    const defaults = readFileSync(path, "utf8");
    expect(saveSettings({ defaultsPath: path, settingsPath: own }, "this_prd", { mode: "one_model", oneModel: large.cursor! }, native)).toEqual({ ok: true });
    expect(ownFile()).toMatchObject({ mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", launchSpec: "claude-opus-4-8[thinking=true,context=1m,effort=high,fast=false]", parameters: { thinking: true, context: "1m", effort: "high", fast: false } } });
    expect(readFileSync(path, "utf8")).toBe(defaults);
  });
  it("retains an explicit PRD tier mode and preserves upgraded tier settings on a Cursor-only machine", () => {
    const paths = { defaultsPath: path, settingsPath: own };
    const only = { cursor: native.cursor };
    const context = { lists: only, agents: [{ agentId: "cursor" as const, installed: true }] };
    expect(chooseForPrd(paths, { mode: "recommended" }, only, false)).toEqual({ ok: true });
    expect(settingsView(paths, context)).toMatchObject({ view: { source: "prd", mode: "recommended" } });
    expect(useDefaults(paths)).toEqual({ ok: true });
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, rows: { audits: { first: opus("high") } } }));
    expect(settingsView(paths, context)).toMatchObject({ view: { source: "defaults", mode: "recommended", rows: { audits: { first: { family: "opus", effort: "high" } } } } });
  });
  it("shows an empty first-use choice, refuses automatic and unverified configurations, and retains a withdrawn choice", () => {
    const paths = { defaultsPath: path };
    const agents = [{ agentId: "cursor" as const, installed: true }];
    const only = { cursor: native.cursor };
    const read = () => settingsView(paths, { lists: only, agents });
    expect(read()).toMatchObject({ ok: true, view: { mode: "one_model", oneModel: { agentId: "cursor", model: "", set: false } } });
    // AC-MODEL-07: setup on a Cursor-only computer can't finish on the empty choice; nothing is written.
    expect(saveSettings(paths, "every_prd", { mode: "one_model" }, only)).toEqual({ ok: false, status: 422, reason: "Choose a named Cursor model to finish setup." });
    expect(existsSync(path)).toBe(false);
    for (const invalid of [{ ...large.cursor!, parameters: {} }, { ...large.cursor!, launchSpec: normal.cursor!.launchSpec! }, { ...large.cursor!, model: "auto" }]) {
      expect(saveSettings(paths, "every_prd", { oneModel: invalid }, only)).toMatchObject({ ok: false, status: 422 });
    }
    expect(saveSettings(paths, "every_prd", { mode: "one_model", oneModel: large.cursor! }, only)).toEqual({ ok: true });
    expect(settingsView(paths, { lists: { cursor: { models: [normal] } }, agents })).toMatchObject({ view: { oneModel: { ...large.cursor, problem: expect.stringMatching(/refresh.*replacement/i) } } });
    expect(file()).toMatchObject({ oneModel: large.cursor });
  });
});
