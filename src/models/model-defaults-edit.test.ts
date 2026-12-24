// Changing Model defaults and a model choice (Kiln Phase Model Tiers AC-DEFAULT-02, AC-DEFAULT-05,
// AC-FALLBACK-01; technical design "Model defaults file" and the omitted-effort rule in "Command
// line"), and saving one change for every PRD or for one PRD against real settings files (Kiln
// Accounts and Usage AC-VIEW-02, AC-VIEW-03, AC-VIEW-04, AC-VIEW-07; technical design "Model
// Defaults", Saving).

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ModelEntry } from "../account/model-list.js";
import { checkModelChoice, editSkillChoice, effortToSave, familyOptions, followAgain, rememberedForm, rowStarts, saveAsDefaults, saveSettings, settingsView, useDefaults } from "./model-defaults-edit.js";
import { DEFAULTS_ROWS, readModelDefaults, settingsRevision, SHIPPED_DEFAULTS } from "./model-defaults.js";
import { cursorKey } from "./cursor-choice.js";
import { configuredFallbacks } from "./resolver.js";
import type { SettingsChange } from "./settings-change.js";
import { ANTIGRAVITY_NOT_SIGNED_IN, antigravityModels, parseModelList } from "../agents/antigravity-models.js";

/** Kiln Antigravity CLI AC-CHOOSE-03's refusal, with its reason, as the requirement words it. */
const ORCHESTRATOR_REFUSED_REASON = "Gemini Pro Orchestrator isn't offered: it chooses between models itself, and Kiln runs the one model a person picked.";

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
/** A settings file as this version writes it (schema 5), which holds a threshold for each agent. */
const write5 = (at: string, settings: object) => writeFileSync(at, JSON.stringify({ schemaVersion: 5, ...settings }));
/** Every agent's threshold at one percent, as schema 5 holds a threshold saved for every agent. */
const every = (percent: number) => ({ claude_code: percent, codex: percent, cursor: percent });
/** A single threshold sets every agent's, Antigravity CLI's included (Kiln Antigravity CLI technical design, "Limits"). */
const everyAgent = (percent: number) => ({ ...every(percent), antigravity: percent });
/** A save for every PRD with no PRD in hand, as a command without --prd makes it. */
const forEveryPrd = (change: SettingsChange, withLists: Parameters<typeof saveSettings>[3] = lists) => saveSettings({ defaultsPath: path }, "every_prd", change, withLists);
/** A save from the page of the PRD whose own settings would be at `own`. */
const fromPrd = (target: "every_prd" | "this_prd", change: SettingsChange) => saveSettings({ defaultsPath: path, settingsPath: own }, target, change, lists);
const opus = (effort: string) => ({ agentId: "claude_code" as const, family: "opus", effort });
const sol = (effort: string) => ({ agentId: "codex" as const, family: "sol", effort });

describe("what each provider starts on (Kiln Follow Your Run UI AC-MODELS-03)", () => {
  const full = { claude_code: { models: ["fable", "opus", "sonnet"].map(one => entry(one, one)) }, codex: lists.codex };

  it("is the model and effort Kiln's own defaults give Claude Code and Codex for that kind of work, whichever of the two is the first choice there", () => {
    const starts = rowStarts(full);
    for (const row of DEFAULTS_ROWS) for (const side of [SHIPPED_DEFAULTS[row].first, SHIPPED_DEFAULTS[row].fallback]) expect(starts[row][side.agentId], `${row} ${side.agentId}`).toMatchObject({ family: side.family, effort: side.effort });
    expect(starts.demanding).toEqual({ claude_code: { family: "fable", model: "fable", effort: "high" }, codex: { family: "astra", model: "gpt-6-astra", effort: "high" } });
    // Not the first model in the provider's list.
    expect(starts.mechanical.claude_code).toEqual({ family: "sonnet", model: "sonnet", effort: "high" });
    expect(starts.standard.codex).toMatchObject({ model: "gpt-6.2-sol" });
  });

  it("is nothing for a model the account doesn't offer, or for Cursor CLI, whose model the person searches for, and one start for Antigravity CLI whatever the work", () => {
    const cursor = { model: "claude-sonnet-5-6", parameters: [] } as never;
    const antigravity = { installed: true, models: antigravityModels(parseModelList("gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-low\tGemini 4 Neon (Low)\n"), undefined) };
    const starts = rowStarts({ ...lists, antigravity, cursor: { models: [cursor] } });
    expect(starts.demanding).not.toHaveProperty("claude_code");
    for (const row of DEFAULTS_ROWS) {
      expect(starts[row]).not.toHaveProperty("cursor");
      expect(starts[row].antigravity).toMatchObject({ family: "gemini-neon", effort: "high" });
    }
  });
});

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
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { fallbacks: [sol("medium")] } } });
  });

  it("refuses a row on one agent unless both sides move in one save", () => {
    expect(forEveryPrd({ rows: { audits: { first: sol("high") } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("would both be on Codex") });
    expect(existsSync(path)).toBe(false);
    expect(forEveryPrd({ rows: { audits: { first: sol("high"), fallback: opus("high") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { audits: { first: sol("high"), fallbacks: [opus("high")] } } });
  });

  it("saves each of the three fallback settings and a threshold from 1 to 100 (AC-WHEN-01)", () => {
    for (const threshold of [101, 0, 1.5]) expect(forEveryPrd({ fallback: { threshold } })).toEqual({ ok: false, status: 422, reason: "The threshold is a whole-number percent from 1 to 100." });
    expect(existsSync(path)).toBe(false);
    for (const threshold of [1, 100]) { expect(forEveryPrd({ fallback: { threshold } })).toEqual({ ok: true }); expect(file()).toEqual({ schemaVersion: 6, fallback: { thresholds: everyAgent(threshold) } }); }
    for (const use of ["threshold", "everything", "never"] as const) { expect(forEveryPrd({ fallback: { use } })).toEqual({ ok: true }); expect(file()).toEqual({ schemaVersion: 6, fallback: { use, thresholds: everyAgent(100) } }); }
  });

  it("sets every agent's threshold with threshold and only the named agents' with thresholds, storing schema 5 by agent on the first write over a schema 4 file (Kiln Accounts and Usage AC-THRESH-01, AC-THRESH-03)", () => {
    write(path, { rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", threshold: 90 } });
    expect(forEveryPrd({ fallback: { thresholds: { cursor: 80 } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: { claude_code: 90, codex: 90, cursor: 80 } } });
    expect(forEveryPrd({ fallback: { thresholds: { codex: 70 } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: { claude_code: 90, codex: 70, cursor: 80 } } });
    expect(forEveryPrd({ fallback: { threshold: 85 } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: everyAgent(85) } });
    // A value that isn't a whole percent, or an agent Kiln doesn't know, is refused and nothing is written.
    for (const thresholds of [{ cursor: 0 }, { cursor: 101 }, { codex: 50.5 }]) expect(forEveryPrd({ fallback: { thresholds } }), JSON.stringify(thresholds)).toEqual({ ok: false, status: 422, reason: "The threshold is a whole-number percent from 1 to 100." });
    expect(forEveryPrd({ fallback: { thresholds: { gemini: 80 } as never } })).toMatchObject({ ok: false, status: 400 });
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: everyAgent(85) } });
    // An agent the file doesn't hold reads 95 and says so; one it holds says it is set.
    writeFileSync(path, JSON.stringify({ schemaVersion: 5, fallback: { use: "threshold", thresholds: { cursor: 80 } } }));
    expect(settingsView({ defaultsPath: path }, { lists, agents: [] })).toMatchObject({ ok: true, view: { fallback: { use: "threshold", enabled: true,
      thresholds: { claude_code: { percent: 95, set: false }, codex: { percent: 95, set: false }, cursor: { percent: 80, set: true } } } } });
    expect((settingsView({ defaultsPath: path }, { lists, agents: [] }) as { view: { fallback: object } }).view.fallback).not.toHaveProperty("threshold");
    // Restore clears every threshold.
    expect(forEveryPrd({ restore: true })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6 });
  });

  it("saves the mode with its one model, checked as a row's side is, and keeps each mode's settings while the other is selected (AC-MODE-01)", () => {
    write(path, { rows: { standard: { first: opus("high") } }, fallback: { use: "everything" } });
    expect(forEveryPrd({ mode: "one_model", oneModel: { agentId: "codex", family: "sol" } })).toEqual({ ok: true });
    // The rows and the fallback setting stay in the file under one model, and return when Recommended is selected again.
    expect(file()).toEqual({ schemaVersion: 6, mode: "one_model", oneModel: sol("medium"), rows: { standard: { first: opus("high") } }, fallback: { use: "everything" } });
    expect(forEveryPrd({ mode: "recommended" })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, mode: "recommended", oneModel: sol("medium"), rows: { standard: { first: opus("high") } }, fallback: { use: "everything" } });
    expect(forEveryPrd({ oneModel: { agentId: "claude_code", family: "opus" } })).toEqual({ ok: false, status: 422, reason: "Choose an effort for Opus 5.5; no supported default was reported." });
  });

  it("changes the Preflight and Pull request rows like the others, each on its own, and refuses both of a row's sides on one agent (AC-SPLIT-01)", () => {
    expect(forEveryPrd({ rows: { preflight: { first: opus("low") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { preflight: { first: opus("low") } } });
    expect(forEveryPrd({ rows: { pull_request: { first: opus("medium") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { preflight: { first: opus("low") }, pull_request: { first: opus("medium") } } });
    expect(forEveryPrd({ rows: { preflight: { fallback: opus("high") } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("The Preflight row's first choice and fallback would both be on Claude Code") });
    expect(forEveryPrd({ rows: { pull_request: { fallback: opus("high") } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("The Final pull request row's first choice and fallback would both be on Claude Code") });
  });

  it("writes a schema 3 file's Preflight and pull request row as the two rows on the first save over it (AC-SPLIT-03)", () => {
    writeFileSync(path, JSON.stringify({ schemaVersion: 3, rows: { preflight_pr: { first: opus("low") } }, fallback: { use: "never" } }));
    expect(forEveryPrd({ rows: { standard: { fallback: sol("high") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { fallbacks: [sol("high")] }, preflight: { first: opus("low") }, pull_request: { first: opus("low") } }, fallback: { use: "never" } });
  });

  it("stores schema 4 on the first write over a schema 1 file, keeping the carried rows and the switch as they read (AC-CARRY-01; AC-SPLIT-03)", () => {
    const audits = { first: opus("low") };
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, rows: { audits }, fallback: { enabled: true, threshold: 90 } }));
    expect(forEveryPrd({ rows: { standard: { fallback: sol("high") } } })).toEqual({ ok: true });
    const carried = { first: audits.first, fallbacks: [sol("xhigh")] };
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { fallbacks: [sol("high")] }, audits, preflight: carried, pull_request: carried }, fallback: { use: "threshold", thresholds: every(90) } });
    // A later change to the Audits row no longer reaches the rows it was carried into.
    forEveryPrd({ rows: { audits: { first: opus("high") } } });
    expect((file() as { rows: Record<string, unknown> }).rows).toMatchObject({ preflight: carried, pull_request: carried });
  });

  it("restores all of the defaults, the mode, the one model and the fallback setting with its threshold included, then applies the rest (SAVE-008)", () => {
    write(path, { mode: "one_model", oneModel: sol("low"), rows: { demanding: { first: opus("high") } }, fallback: { use: "everything", threshold: 80 } });
    expect(forEveryPrd({ restore: true })).toEqual({ ok: true });
    // Clearing the fields, not writing Kiln's values, keeps the file holding only what the person set.
    expect(file()).toEqual({ schemaVersion: 6 });
    write(path, { mode: "one_model", rows: { demanding: { first: opus("high") } }, fallback: { use: "everything", threshold: 80 } });
    expect(forEveryPrd({ restore: true, fallback: { use: "threshold", threshold: 90 } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, fallback: { use: "threshold", thresholds: everyAgent(90) } });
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
    expect(file()).toEqual({ schemaVersion: 6 });
    // A file a newer Kiln wrote isn't Kiln's to rewrite.
    writeFileSync(path, JSON.stringify({ schemaVersion: 99 }));
    expect(forEveryPrd({ restore: true })).toMatchObject({ ok: false, status: 409, source: "defaults", canRestore: false });
    expect(file()).toEqual({ schemaVersion: 99 });
  });

  it("lists each agent's families at their newest version", () => {
    expect(familyOptions("codex", codex).map(one => [one.family, one.modelName])).toEqual([["sol", "GPT-6.2-Sol"], ["astra", "GPT-6-Astra"]]);
    // Each carries its newest model's ID, which the counted-limits rule compares with a limit (Kiln Accounts and Usage, "The Accounts card and the picker").
    expect(familyOptions("codex", codex).map(one => one.model)).toEqual(["gpt-6.2-sol", "gpt-6-astra"]);
    expect(familyOptions("claude_code", claude).map(one => one.model)).toEqual(["opus", "haiku"]);
    expect(familyOptions("claude_code", claude).map(one => [one.family, one.efforts])).toEqual([["opus", ["low", "medium", "high", "xhigh"]], ["haiku", []]]);
  });
});

describe("saving for this PRD only (Kiln Accounts and Usage AC-VIEW-02)", () => {
  it("gives a PRD that follows the defaults its own settings: what Model defaults holds, with the change, and nothing Kiln chose", () => {
    write(path, { rows: { standard: { first: opus("high") } }, fallback: { threshold: 90 } });
    expect(fromPrd("this_prd", { fallback: { use: "everything" } })).toEqual({ ok: true });
    // The copy holds only what the person set, so a row nobody set still follows Kiln's current choice (SAVE-006).
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["fallback"], rows: { standard: { first: opus("high") } }, fallback: { use: "everything", thresholds: every(90) } });
    // The defaults and every other PRD are unchanged.
    expect(file()).toEqual({ schemaVersion: 4, rows: { standard: { first: opus("high") } }, fallback: { threshold: 90 } });
  });

  it("copies a schema 1 file as it reads: the switch as the threshold setting and the row carried from a changed Audits row", () => {
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, rows: { audits: { first: opus("low") } }, fallback: { enabled: true, threshold: 90 } }));
    expect(fromPrd("this_prd", { mode: "one_model", oneModel: sol("high") })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["mode", "one_model"], mode: "one_model", oneModel: sol("high"), rows: { audits: { first: opus("low") }, preflight: { first: opus("low"), fallbacks: [sol("xhigh")] }, pull_request: { first: opus("low"), fallbacks: [sol("xhigh")] } }, fallback: { use: "threshold", thresholds: every(90) } });
    // The schema 1 file is read, never rewritten, by a save that doesn't go to it.
    expect(file()).toEqual({ schemaVersion: 1, rows: { audits: { first: opus("low") } }, fallback: { enabled: true, threshold: 90 } });
  });

  it("changes only its own settings once it has them, and a later save for every PRD doesn't reach them", () => {
    write(own, { fallback: { use: "everything" } });
    expect(fromPrd("this_prd", { rows: { mechanical: { first: opus("low") } } })).toEqual({ ok: true });
    // Its file is from before the list of changes was kept, so what already differed counts as changed there too.
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["mechanical", "fallback"], rows: { mechanical: { first: opus("low") } }, fallback: { use: "everything" } });
    expect(existsSync(path)).toBe(false);
    expect(forEveryPrd({ fallback: { use: "threshold", threshold: 70 } })).toEqual({ ok: true });
    // Its file is from before the list of changes was kept, so what already differed counts as changed there too.
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["mechanical", "fallback"], rows: { mechanical: { first: opus("low") } }, fallback: { use: "everything" } });
  });

  it("empties the PRD's own settings on Restore, which stay its own while they show differently from Model defaults", () => {
    write(path, { fallback: { use: "threshold" } });
    write(own, { mode: "one_model", fallback: { use: "everything" } });
    expect(fromPrd("this_prd", { restore: true })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["fallback"] });
    expect(file()).toEqual({ schemaVersion: 4, fallback: { use: "threshold" } });
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", follows: false, mode: "recommended", fallback: { use: "never", threshold: 95 } } });
  });

  it("refuses to create own settings while Model defaults can't be read, and refuses every save for the PRD over own settings that can't be read", () => {
    writeFileSync(path, "{ broken");
    expect(fromPrd("this_prd", { fallback: { use: "everything" } })).toMatchObject({ ok: false, status: 409, source: "defaults", path });
    expect(fromPrd("this_prd", { restore: true })).toMatchObject({ ok: false, status: 409, source: "defaults" });
    expect(existsSync(own)).toBe(false);
    // Rewriting the PRD's file from Kiln's choices would quietly end a setting such as For everything, so Restore is refused too.
    rmSync(path); writeFileSync(own, "{ broken");
    expect(fromPrd("this_prd", { restore: true })).toMatchObject({ ok: false, status: 409, source: "prd", path: own, canRestore: true });
    expect(readFileSync(own, "utf8")).toBe("{ broken");
    expect(existsSync(path)).toBe(false);
  });

  it("writes own settings as usual while Model defaults can't be read, and keeps them: defaults that can't be read equal nothing (AC-VIEW-07)", () => {
    writeFileSync(path, "{ broken");
    write(own, { mode: "one_model" });
    expect(fromPrd("this_prd", { mode: "recommended" })).toEqual({ ok: true });
    expect(ownFile()).toMatchObject({ schemaVersion: 7, mode: "recommended" });
    // Restore leaves own settings holding nothing, which would match any readable defaults holding nothing.
    expect(fromPrd("this_prd", { restore: true })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: expect.any(Array) });
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", holdsSettings: true } });
  });
});

describe("a PRD whose settings come to match the defaults follows them again (Kiln Accounts and Usage AC-VIEW-07, VIEW-005)", () => {
  const paths = () => ({ defaultsPath: path, settingsPath: own });
  /** Claude Code and Codex installed, Cursor CLI not: the lists every other case here saves with. */
  const withCursor = { ...lists, cursor: { models: [] } };
  const large = { agentId: "cursor" as const, model: "composer-2", parameters: {} };

  it("removes own settings a change makes equal, a hidden threshold with them, and says the PRD follows the defaults again", () => {
    write5(path, { rows: { standard: { first: opus("high") } } });
    // The PRD's own settings differ in the fallback setting, and hold a threshold the page hides under Never.
    write5(own, { rows: { standard: { first: opus("high") } }, fallback: { use: "everything", thresholds: { codex: 60 } } });
    expect(fromPrd("this_prd", { fallback: { use: "never" } })).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    // Model defaults are untouched, and are what the PRD now reads: the hidden 60% went with the own settings.
    expect(file()).toEqual({ schemaVersion: 5, rows: { standard: { first: opus("high") } } });
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "defaults", follows: true, fallback: { use: "never", thresholds: { codex: { percent: 95, set: false } } } } });
  });

  it("says the PRD still follows the defaults when it had no own settings and the change leaves none to keep", () => {
    write5(path, { fallback: { use: "never" } });
    expect(fromPrd("this_prd", { fallback: { use: "never" } })).toEqual({ ok: true, follows: "still" });
    expect(existsSync(own)).toBe(false);
    // A threshold set under Never is a setting the page wouldn't show, so the PRD's settings equal the defaults and are removed with it.
    expect(fromPrd("this_prd", { fallback: { threshold: 80 } })).toEqual({ ok: true, follows: "still" });
    expect(existsSync(own)).toBe(false);
    // The setting and the threshold in one save do differ from the defaults.
    expect(fromPrd("this_prd", { fallback: { use: "threshold", threshold: 80 } })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["fallback", "thresholds"], fallback: { use: "threshold", thresholds: everyAgent(80) } });
  });

  it("compares values, not which file holds a field: a choice set to what Kiln chooses equals a file that holds nothing", () => {
    write5(own, { rows: { standard: { first: opus("high") } } });
    // Kiln's own Standard first choice is Opus at medium; setting it by hand leaves the file holding the row.
    expect(fromPrd("this_prd", { rows: { standard: { first: opus("medium") } } })).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    expect(existsSync(path)).toBe(false);
  });

  it("counts every row's first choice and fallbacks whatever the fallback setting, since the page shows and edits them under Never too", () => {
    write5(path, { fallback: { use: "never" } });
    expect(fromPrd("this_prd", { rows: { demanding: { fallbacks: [] } } })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["demanding"], rows: { demanding: { fallbacks: [] } }, fallback: { use: "never" } });
    // Putting the fallback back as Kiln has it makes the row equal again.
    const kiln = (settingsView({ defaultsPath: path }, { lists, agents: [] }) as { view: { rows: { demanding: { fallbacks: { agentId: "codex"; family: string; effort: string }[] } } } }).view.rows.demanding.fallbacks[0]!;
    expect(fromPrd("this_prd", { rows: { demanding: { fallbacks: [{ agentId: kiln.agentId, family: kiln.family, effort: kiln.effort }] } } })).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    // A row under Other work counts as the tier rows do: the Audits row alone differing keeps the PRD's own settings.
    expect(fromPrd("this_prd", { rows: { audits: { first: opus("low") } } })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["audits"], rows: { audits: { first: opus("low") } }, fallback: { use: "never" } });
  });

  it("counts a threshold only while the setting is the threshold one, and only a provider's the table names (Kiln Follow Your Run UI AC-MODELS-01)", () => {
    write5(path, { fallback: { use: "threshold", thresholds: every(90) } });
    // Under the threshold setting an installed agent's different percentage keeps the PRD's own settings.
    expect(fromPrd("this_prd", { fallback: { thresholds: { codex: 70 } } })).toEqual({ ok: true });
    expect(ownFile()).toMatchObject({ fallback: { use: "threshold", thresholds: { claude_code: 90, codex: 70, cursor: 90 } } });
    expect(fromPrd("this_prd", { fallback: { thresholds: { codex: 90 } } })).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    // No row names Cursor CLI, installed or not, so the tab has no mark for it and its percentage doesn't count.
    expect(saveSettings(paths(), "this_prd", { fallback: { thresholds: { cursor: 50 } } }, withCursor)).toEqual({ ok: true, follows: "still" });
    expect(existsSync(own)).toBe(false);
    // Once a row names it, the same percentage is a difference the tab shows.
    write5(path, { rows: { standard: { fallbacks: [large] } }, fallback: { use: "threshold", thresholds: every(90) } });
    expect(saveSettings(paths(), "this_prd", { fallback: { thresholds: { cursor: 50 } } }, withCursor)).toEqual({ ok: true });
    expect(ownFile()).toMatchObject({ changedHere: ["thresholds"], fallback: { thresholds: { cursor: 50 } } });
    // Under Always the percentages are hidden again, so only the setting itself differs from the defaults.
    expect(saveSettings(paths(), "this_prd", { fallback: { use: "everything" } }, withCursor)).toEqual({ ok: true });
    write5(path, { rows: { standard: { fallbacks: [large] } }, fallback: { use: "everything", thresholds: every(90) } });
    expect(saveSettings(paths(), "this_prd", { rows: { standard: { first: opus("medium") } } }, withCursor)).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    // A percentage held at Kiln's own 95 equals a file that holds none: the value is compared, not the field.
    write5(path, { fallback: { use: "threshold" } });
    expect(fromPrd("this_prd", { fallback: { thresholds: { codex: 95 } } })).toEqual({ ok: true, follows: "still" });
    expect(existsSync(own)).toBe(false);
  });

  it("treats a different way of picking models as unequal, and under one model compares the one model alone", () => {
    write5(path, { mode: "one_model", oneModel: sol("high"), fallback: { use: "threshold", thresholds: every(90) } });
    // Rows, the fallback setting and thresholds are hidden under One model for everything.
    write5(own, { mode: "one_model", oneModel: sol("low"), rows: { standard: { first: opus("xhigh") } }, fallback: { use: "everything", thresholds: every(40) } });
    expect(fromPrd("this_prd", { rows: { mechanical: { first: opus("low") } } })).toEqual({ ok: true });
    expect(existsSync(own)).toBe(true);
    expect(fromPrd("this_prd", { oneModel: sol("high") })).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    // The same one model under the other way of picking is a different page.
    expect(fromPrd("this_prd", { mode: "recommended" })).toEqual({ ok: true });
    expect(ownFile()).toMatchObject({ mode: "recommended", oneModel: sol("high") });
    // Neither file naming a one model, both resolve to Kiln's for this computer.
    write5(path, { mode: "one_model" });
    expect(fromPrd("this_prd", { mode: "one_model" })).toEqual({ ok: true });
    expect(existsSync(own)).toBe(true);
    write5(own, { mode: "one_model", oneModel: sol("low") });
    expect(fromPrd("this_prd", { restore: true, mode: "one_model" })).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
  });

  it("leaves the PRD's own settings, hidden ones included, as written while any shown setting differs", () => {
    write5(path, { fallback: { use: "never" } });
    write5(own, { rows: { standard: { first: opus("xhigh") } }, fallback: { use: "never", thresholds: { cursor: 55 } } });
    expect(fromPrd("this_prd", { rows: { mechanical: { first: opus("low") } } })).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["standard", "mechanical"], rows: { standard: { first: opus("xhigh") }, mechanical: { first: opus("low") } }, fallback: { use: "never", thresholds: { cursor: 55 } } });
  });
});

describe("saving for every PRD from a PRD with its own settings (Kiln Accounts and Usage AC-VIEW-02, AC-VIEW-04)", () => {
  it("writes Model defaults and nothing else: the PRD's own settings stay as they were, byte for byte", () => {
    write(path, { rows: { mechanical: { first: opus("low") } }, fallback: { use: "threshold", threshold: 90 } });
    write(own, { rows: { audits: { first: opus("medium") } }, fallback: { use: "everything" } });
    const before = readFileSync(own, "utf8");
    expect(fromPrd("every_prd", { rows: { demanding: { first: opus("xhigh") } } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { demanding: { first: opus("xhigh") }, mechanical: { first: opus("low") } }, fallback: { use: "threshold", thresholds: every(90) } });
    expect(readFileSync(own, "utf8")).toBe(before);
    // Own settings that match the new defaults are still not removed by a save for every PRD.
    write(own, { rows: { demanding: { first: opus("xhigh") }, mechanical: { first: opus("low") } }, fallback: { use: "threshold", thresholds: every(90) } });
    expect(fromPrd("every_prd", { rows: { demanding: { first: opus("xhigh") } } })).toEqual({ ok: true });
    expect(existsSync(own)).toBe(true);
  });

  it("is checked against Model defaults alone, so the PRD's own settings never refuse it, readable or not", () => {
    // The PRD's Standard row is on the other agents: the change passes in Model defaults and would fail in its file.
    write(own, { rows: { standard: { first: sol("high"), fallback: opus("high") } } });
    const before = readFileSync(own, "utf8");
    expect(fromPrd("every_prd", { rows: { standard: { first: opus("low") } }, fallback: { use: "everything" } })).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, rows: { standard: { first: opus("low") } }, fallback: { use: "everything" } });
    expect(readFileSync(own, "utf8")).toBe(before);
    // The refusal is Model defaults' own, with no file named.
    expect(fromPrd("every_prd", { rows: { standard: { first: sol("low") } } })).toEqual({ ok: false, status: 422, reason: "The Standard row's first choice and fallback would both be on Codex. To move the row to Codex, change both sides in one save." });
    writeFileSync(own, "{ broken");
    expect(fromPrd("every_prd", { fallback: { use: "never" } })).toEqual({ ok: true });
    expect(readFileSync(own, "utf8")).toBe("{ broken");
    expect(file()).toMatchObject({ fallback: { use: "never" } });
  });

  it("restores Kiln's defaults in Model defaults alone: a PRD with its own settings keeps them (AC-VIEW-04)", () => {
    write(path, { mode: "one_model", oneModel: sol("low"), rows: { mechanical: { first: opus("low") } }, fallback: { use: "threshold", threshold: 90 } });
    write(own, { fallback: { use: "everything" } });
    expect(fromPrd("every_prd", { restore: true })).toEqual({ ok: true });
    // The mode, the rows, the one model, the fallback setting and every threshold are cleared.
    expect(file()).toEqual({ schemaVersion: 6 });
    expect(ownFile()).toEqual({ schemaVersion: 4, fallback: { use: "everything" } });
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", fallback: { use: "everything" } } });
  });

  it("is refused while Model defaults can't be read, unless it restores them, and leaves the PRD's own settings alone either way", () => {
    writeFileSync(path, "{ broken");
    write(own, { fallback: { use: "everything" } });
    expect(fromPrd("every_prd", { rows: { demanding: { first: opus("xhigh") } } })).toMatchObject({ ok: false, status: 409, source: "defaults", reason: expect.stringContaining(`Model defaults at ${path} isn't valid JSON`) });
    expect(readFileSync(path, "utf8")).toBe("{ broken");
    expect(fromPrd("every_prd", { restore: true })).toEqual({ ok: true, notice: "Kiln's defaults are restored, and the fallback is now off." });
    expect(file()).toEqual({ schemaVersion: 6 });
    expect(ownFile()).toEqual({ schemaVersion: 4, fallback: { use: "everything" } });
  });

  it("finishes a save to two files that an earlier Kiln left half written, before the settings are next read", () => {
    write(path, { fallback: { use: "never" } });
    write(own, { fallback: { use: "everything" } });
    // The record an earlier version wrote before its two writes: what each file was to hold.
    const journal = join(dir, "model-settings-transaction.json");
    writeFileSync(journal, JSON.stringify({ revision: "earlier", id: "left-behind", defaultsPath: path, defaults: { schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } } }, settingsPath: own, settings: { schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } }, fallback: { use: "everything" } } }));
    // The PRD's state directory can't be written, so its file can't be replaced: every read and save says recovery is pending.
    chmodSync(join(dir, "prd"), 0o500);
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] })).toMatchObject({ ok: false, status: 500, committed: true, transactionId: "left-behind", reason: expect.stringContaining("Recovery is pending") });
    expect(useDefaults({ defaultsPath: path, settingsPath: own })).toMatchObject({ ok: false, committed: true });
    chmodSync(join(dir, "prd"), 0o700);
    expect(settingsView({ defaultsPath: path, settingsPath: own }, { lists, agents: [] }).ok).toBe(true);
    expect(file()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } } });
    expect(ownFile()).toEqual({ schemaVersion: 5, rows: { demanding: { first: opus("xhigh") } }, fallback: { use: "everything" } });
    expect(existsSync(journal)).toBe(false);
    // No save writes the record now.
    expect(fromPrd("every_prd", { fallback: { use: "threshold" } })).toEqual({ ok: true });
    expect(existsSync(journal)).toBe(false);
  });
});

describe("Go back to my defaults (Kiln Accounts and Usage AC-VIEW-03; Kiln Follow Your Run UI AC-DEFAULTS-02)", () => {
  const paths = () => ({ defaultsPath: path, settingsPath: own });

  it("removes the PRD's own settings, so it follows the defaults again, and leaves a PRD with none as it is", () => {
    write(path, { fallback: { use: "threshold" } });
    write(own, { fallback: { use: "everything" } });
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "prd", fallback: { use: "everything" } } });
    expect(useDefaults(paths())).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "defaults", fallback: { use: "threshold" } } });
    expect(useDefaults(paths())).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 4, fallback: { use: "threshold" } });
  });

  it("is the one write allowed over own settings that don't parse, whether or not Model defaults can be read, and is refused over a newer Kiln's file", () => {
    writeFileSync(path, "{ broken"); writeFileSync(own, "{ broken");
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: false, status: 409, source: "prd", path: own, canRestore: true, reason: expect.stringContaining("press Go back to my defaults on its Models tab") });
    expect(useDefaults(paths())).toEqual({ ok: true, follows: "again" });
    expect(existsSync(own)).toBe(false);
    // The PRD then follows Model defaults, whose own error shows.
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: false, status: 409, source: "defaults", path, canRestore: true });
    writeFileSync(own, JSON.stringify({ schemaVersion: 99 }));
    expect(useDefaults(paths())).toMatchObject({ ok: false, status: 409, source: "prd", canRestore: false, reason: expect.stringContaining("was written by a newer Kiln") });
    expect(existsSync(own)).toBe(true);
  });
});

describe("a PRD's models saved as the defaults (Kiln Follow Your Run UI AC-DEFAULTS-02, AC-DEFAULTS-03, AC-MODELS-04)", () => {
  const paths = () => ({ defaultsPath: path, settingsPath: own });
  const save = (fixed: Parameters<typeof saveAsDefaults>[2] = {}, revision?: string) => saveAsDefaults(paths(), lists, fixed, revision);

  it("writes everything that differs, the skill choices kept, and the PRD follows them", () => {
    writeFileSync(path, JSON.stringify({ schemaVersion: 6, skills: { "prd-writing": opus("low") }, rows: { audits: { first: opus("low") } } }));
    expect(fromPrd("this_prd", { rows: { standard: { first: opus("high") } }, fallback: { use: "threshold", thresholds: { codex: 70 } } })).toEqual({ ok: true });
    // The defaults change elsewhere after the PRD has its own: that row differs too, so the save makes the defaults what the tab shows.
    expect(forEveryPrd({ rows: { audits: { first: opus("xhigh") } } })).toEqual({ ok: true });
    expect(save()).toEqual({ ok: true, follows: "again" });
    expect(file()).toEqual({ schemaVersion: 6, skills: { "prd-writing": opus("low") }, rows: { standard: { first: opus("high") }, audits: { first: opus("low") } }, fallback: { use: "threshold", thresholds: { codex: 70 } } });
    expect(existsSync(own)).toBe(false);
    // Only now is there nothing left to save.
    expect(save()).toMatchObject({ ok: false, status: 409, code: "nothing_to_save" });
  });

  it("keep One for everything where neither Claude Code nor Codex is installed, on the PRD and in the defaults (AC-DEFAULTS-01, AC-DEFAULTS-02)", () => {
    const only = { claude_code: { installed: false }, codex: { installed: false }, antigravity: { installed: true, models: antigravityModels(parseModelList("gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-low\tGemini 4 Neon (Low)\n"), undefined) } };
    const neon = { agentId: "antigravity" as const, family: "gemini-neon", effort: "low" };
    expect(saveSettings(paths(), "this_prd", { oneModel: neon }, only, undefined, true)).toMatchObject({ ok: true });
    expect(ownFile()).toMatchObject({ mode: "one_model", oneModel: neon });
    expect(saveAsDefaults(paths(), only, {}, undefined)).toEqual({ ok: true, follows: "again" });
    expect(file()).toMatchObject({ mode: "one_model", oneModel: neon });
    writeFileSync(path, JSON.stringify({ schemaVersion: 6 }));
    expect(saveSettings(paths(), "every_prd", { oneModel: neon }, only, undefined, true)).toMatchObject({ ok: true });
    expect(file()).toMatchObject({ mode: "one_model", oneModel: neon });
    // With Codex there, the tab is on By kind of work, and picking the one model for later leaves it so.
    expect(saveSettings(paths(), "this_prd", { mode: "recommended" }, lists)).toMatchObject({ ok: true });
    expect(saveSettings(paths(), "this_prd", { oneModel: sol("low") }, lists, undefined, true)).toMatchObject({ ok: true });
    expect(ownFile()).toMatchObject({ mode: "recommended" });
  });

  it("saves the one model with the way of picking, and leaves the hidden rows out", () => {
    expect(fromPrd("this_prd", { rows: { mechanical: { first: opus("low") } } })).toEqual({ ok: true });
    expect(fromPrd("this_prd", { mode: "one_model", oneModel: sol("low") })).toEqual({ ok: true });
    expect(save()).toEqual({ ok: true, follows: "again" });
    expect(file()).toEqual({ schemaVersion: 6, mode: "one_model", oneModel: sol("low") });
  });

  it("saves a row that is over only when it was changed on this PRD, and such a row never keeps the PRD from following", () => {
    expect(fromPrd("this_prd", { rows: { preflight: { first: opus("high") }, standard: { first: opus("high") } } })).toEqual({ ok: true });
    expect(forEveryPrd({ rows: { requirements: { first: opus("low") } } })).toEqual({ ok: true });
    const fixed = { preflight: { reason: "Done" }, requirements: { reason: "Done before Kiln" } };
    expect(save(fixed)).toEqual({ ok: true, follows: "again" });
    expect(file()).toEqual({ schemaVersion: 6, rows: { requirements: { first: opus("low") }, preflight: { first: opus("high") }, standard: { first: opus("high") } } });
    // The PRD's own choices differ from the defaults only in a row nobody changed there: once that row is over, it follows again.
    writeFileSync(own, JSON.stringify({ schemaVersion: 7, changedHere: [], rows: { requirements: { first: opus("xhigh") }, preflight: { first: opus("high") }, standard: { first: opus("high") } } }));
    expect(followAgain(paths(), lists, {})).toBe(false);
    expect(followAgain(paths(), lists, fixed)).toBe(true);
    expect(existsSync(own)).toBe(false);
  });

  it("refuses a change to a row that is over, and to how models are picked once every row is", () => {
    const fixed = { preflight: { reason: "Done" } };
    expect(saveSettings(paths(), "this_prd", { rows: { preflight: { first: opus("low") } } }, lists, undefined, false, fixed)).toEqual({ ok: false, status: 409, code: "setting_fixed", reason: "Preflight can’t be changed now: Done." });
    expect(saveSettings(paths(), "this_prd", { mode: "one_model" }, lists, undefined, true, fixed)).toEqual({ ok: true });
    const every = Object.fromEntries((["demanding", "standard", "mechanical", "audits", "preflight", "pull_request", "requirements", "refining_design"] as const).map(row => [row, { reason: "Done" }]));
    expect(saveSettings(paths(), "this_prd", { mode: "recommended" }, lists, undefined, false, every)).toMatchObject({ ok: false, code: "setting_fixed", reason: "How models are picked can’t be changed now: Done." });
    // Kiln's defaults restored for the PRD leave the rows that are over as they are.
    rmSync(own); write(own, { rows: { preflight: { first: opus("low") }, standard: { first: opus("high") } }, fallback: { use: "everything" } });
    expect(saveSettings(paths(), "this_prd", { restore: true }, lists, undefined, false, fixed)).toEqual({ ok: true });
    expect(ownFile()).toEqual({ schemaVersion: 7, changedHere: ["preflight"], rows: { preflight: { first: opus("low") } } });
  });

  it("needs the revision the page was drawn from, and is finished by the next read when Kiln closes between its two writes", () => {
    expect(fromPrd("this_prd", { rows: { standard: { first: opus("high") } } })).toEqual({ ok: true });
    const drawn = settingsRevision(paths());
    expect(forEveryPrd({ rows: { audits: { first: opus("low") } } })).toEqual({ ok: true });
    expect(save({}, drawn)).toMatchObject({ ok: false, status: 409, code: "stale_revision" });
    expect(existsSync(own)).toBe(true);
    // The PRD's folder can't be written, as when Kiln closes after the defaults are written: the save is committed and pending.
    chmodSync(join(dir, "prd"), 0o500);
    expect(save({}, settingsRevision(paths()))).toMatchObject({ ok: false, status: 500, committed: true });
    chmodSync(join(dir, "prd"), 0o700);
    expect(settingsView(paths(), { lists, agents: [] })).toMatchObject({ ok: true, view: { source: "defaults", follows: true, rows: { standard: { first: { effort: "high" } } } } });
    expect(existsSync(own)).toBe(false);
  });
});

describe("the two views of the two files (Kiln Accounts and Usage AC-VIEW-01, AC-VIEW-02)", () => {
  const paths = () => ({ defaultsPath: path, settingsPath: own });
  const read = (view?: "every_prd" | "this_prd") => settingsView(paths(), { prd: "Customer returns", ...(view ? { view } : {}), lists, agents: [] });

  it("shows Model defaults in Every PRD whatever the PRD has, and the settings in force in This PRD only", () => {
    write(path, { fallback: { use: "threshold" } });
    // A PRD that follows the defaults reads them in both views.
    expect(read()).toMatchObject({ ok: true, view: { view: "every_prd", source: "defaults", follows: true, fallback: { use: "threshold" } } });
    expect(read("this_prd")).toMatchObject({ ok: true, view: { view: "this_prd", source: "defaults", follows: true, fallback: { use: "threshold" } } });
    expect(read("every_prd")).toMatchObject({ ok: true, view: { view: "every_prd", source: "defaults", follows: true } });
    write(own, { mode: "one_model", fallback: { use: "everything" } });
    expect(read()).toMatchObject({ ok: true, view: { view: "this_prd", source: "prd", follows: false, mode: "one_model", fallback: { use: "everything" } } });
    expect(read("this_prd")).toMatchObject({ ok: true, view: { view: "this_prd", source: "prd", follows: false, mode: "one_model" } });
    // Every PRD's choices say whether Model defaults hold them, not the PRD's file.
    expect(read("every_prd")).toMatchObject({ ok: true, view: { view: "every_prd", source: "defaults", follows: false, prd: "Customer returns", mode: "recommended", fallback: { use: "threshold" } } });
    // Read with no PRD, Model defaults follow nothing.
    expect(settingsView({ defaultsPath: path }, { lists, agents: [] })).toMatchObject({ ok: true, view: { view: "every_prd", source: "defaults", follows: false } });
  });

  it("names the file its view reads when that file can't be read, so own settings that can't be read leave Every PRD as usual", () => {
    writeFileSync(own, "{ broken");
    expect(read("this_prd")).toMatchObject({ ok: false, status: 409, source: "prd", path: own, canRestore: true });
    expect(read("every_prd")).toMatchObject({ ok: true, view: { view: "every_prd", source: "defaults", follows: false } });
    writeFileSync(path, "{ broken");
    expect(read("every_prd")).toMatchObject({ ok: false, status: 409, source: "defaults", path, canRestore: true });
    rmSync(own);
    // A PRD that follows defaults that can't be read: the file named is Model defaults in both views.
    expect(read("this_prd")).toMatchObject({ ok: false, status: 409, source: "defaults", path });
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
  /** Each scope saves to its one file: Model defaults for every PRD, the PRD's own settings for this PRD only. */
  const scopes = [["every_prd", () => path], ["this_prd", () => own]] as const;
  it.each(scopes)("preserves the exact preset when a slot moves, including false, and an explicit empty list (%s)", (target, at) => {
    const paths = { defaultsPath: path, settingsPath: own };
    const save = (change: SettingsChange) => saveSettings(paths, target, change, native);
    expect(save({ oneModel: normal.cursor!, rows: { standard: { fallbacks: [sol("high"), large.cursor!] } } })).toEqual({ ok: true });
    const stored = readFileSync(at(), "utf8");
    expect(save({ rows: { standard: { fallbacks: [normal.cursor!, large.cursor!] } } })).toMatchObject({ status: 422, reason: expect.stringContaining("different CLI") });
    expect(readFileSync(at(), "utf8")).toBe(stored);
    const read = readModelDefaults(at());
    if (!read.ok) throw new Error(read.reason);
    expect(configuredFallbacks({ defaults: read.defaults, row: "standard", lists: native }, { agentId: "codex" })).toMatchObject([{ slot: 2, ...large.cursor }]);
    expect(save({ rows: { standard: { removeFallback: 1 } } })).toEqual({ ok: true });
    expect(json(at())).toMatchObject({ rows: { standard: { fallbacks: [large.cursor] } }, oneModel: normal.cursor });
    expect(save({ rows: { standard: { removeFallback: 1 } } })).toEqual({ ok: true });
    expect(json(at())).toMatchObject({ rows: { standard: { fallbacks: [] } } });
    // The other scope's file was never written.
    expect(existsSync(target === "every_prd" ? own : path)).toBe(false);
  });
  it.each(scopes)("removes Fallback 2 while Fallback 1 stays, and refuses a third fallback with nothing written (AC-CHOICE-02, %s)", (target, at) => {
    const paths = { defaultsPath: path, settingsPath: own };
    const save = (change: SettingsChange) => saveSettings(paths, target, change, native);
    // Codex Sol at low isn't Kiln's own Standard fallback, so a PRD's own settings holding it alone still differ from the defaults.
    expect(save({ rows: { standard: { fallbacks: [sol("low"), large.cursor!] } } })).toEqual({ ok: true });
    expect(save({ rows: { standard: { removeFallback: 2 } } })).toEqual({ ok: true });
    expect(json(at())).toMatchObject({ rows: { standard: { fallbacks: [sol("low")] } } });
    const stored = readFileSync(at(), "utf8");
    expect(save({ rows: { standard: { fallbacks: [sol("low"), large.cursor!, opus("high")] } } })).toEqual({ ok: false, status: 422, reason: "A row takes at most two fallbacks." });
    expect(readFileSync(at(), "utf8")).toBe(stored);
  });
  it.each(scopes)("changes one fallback while the other stays, and refuses the first choice's CLI in Fallback 2 or Fallback 2 before Fallback 1, nothing written (AC-CHOICE-02, %s)", (target, at) => {
    const paths = { defaultsPath: path, settingsPath: own };
    const save = (change: SettingsChange) => saveSettings(paths, target, change, native);
    expect(save({ rows: { standard: { first: opus("high"), fallbacks: [sol("high"), large.cursor!] } } })).toEqual({ ok: true });
    expect(save({ rows: { standard: { fallback: sol("low") } } })).toEqual({ ok: true });
    expect(json(at())).toMatchObject({ rows: { standard: { fallbacks: [sol("low"), large.cursor] } } });
    expect(save({ rows: { standard: { fallback2: normal.cursor! } } })).toEqual({ ok: true });
    expect(json(at())).toMatchObject({ rows: { standard: { fallbacks: [sol("low"), normal.cursor] } } });
    let stored = readFileSync(at(), "utf8");
    expect(save({ rows: { standard: { fallbacks: [sol("high"), opus("medium")] } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("would both be on Claude Code") });
    expect(readFileSync(at(), "utf8")).toBe(stored);
    expect(save({ rows: { standard: { fallbacks: [] } } })).toEqual({ ok: true });
    stored = readFileSync(at(), "utf8");
    expect(save({ rows: { standard: { fallback2: large.cursor! } } })).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("Choose Fallback 1 before Fallback 2.") });
    expect(readFileSync(at(), "utf8")).toBe(stored);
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
    expect(saveSettings(paths, "this_prd", { mode: "recommended" }, only)).toEqual({ ok: true });
    expect(settingsView(paths, context)).toMatchObject({ view: { source: "prd", mode: "recommended" } });
    expect(useDefaults(paths)).toEqual({ ok: true, follows: "again" });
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

describe("Antigravity CLI choices (Kiln Antigravity CLI AC-CHOOSE-01, AC-CHOOSE-03, AC-READY-01, AC-LIMIT-03)", () => {
  const antigravity = antigravityModels(parseModelList("gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-low\tGemini 4 Neon (Low)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\ngemini-pro-orchestrator\tOrchestrator (Carbon)\n"), undefined);
  const withAntigravity = { ...lists, antigravity: { installed: true, models: antigravity } };
  const neon = (effort: string) => ({ agentId: "antigravity" as const, family: "gemini-neon", effort });

  it("saves it as a row's first choice or fallback, the one model and a threshold of its own, in a schema 6 file", () => {
    expect(forEveryPrd({ rows: { standard: { first: neon("high"), fallbacks: [opus("high")] } } }, withAntigravity)).toEqual({ ok: true });
    expect(forEveryPrd({ rows: { demanding: { fallbacks: [neon("low")] } } }, withAntigravity)).toEqual({ ok: true });
    expect(forEveryPrd({ mode: "one_model", oneModel: neon("high") }, withAntigravity)).toEqual({ ok: true });
    expect(forEveryPrd({ fallback: { thresholds: { antigravity: 80 } } }, withAntigravity)).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, mode: "one_model", oneModel: neon("high"), rows: { standard: { first: neon("high"), fallbacks: [opus("high")] }, demanding: { fallbacks: [neon("low")] } }, fallback: { thresholds: { antigravity: 80 } } });
    expect(checkModelChoice({ agentId: "antigravity", model: "gemini-neon", effort: "low" }, withAntigravity)).toEqual({ ok: true, choice: { agentId: "antigravity", model: "gemini-neon", effort: "low" } });
    // And for one PRD only, in that PRD's own file.
    expect(saveSettings({ defaultsPath: path, settingsPath: own }, "this_prd", { mode: "recommended", rows: { mechanical: { first: neon("low") } } }, withAntigravity)).toEqual({ ok: true });
    expect(ownFile()).toMatchObject({ schemaVersion: 7, rows: { mechanical: { first: neon("low") } } });
  });

  it("refuses Gemini Pro Orchestrator with its reason, in any form", () => {
    for (const family of ["gemini-pro-orchestrator", "gemini-pro-orchestrator-neon"]) {
      expect(forEveryPrd({ rows: { standard: { first: { agentId: "antigravity", family, effort: "high" } } } }, withAntigravity)).toEqual({ ok: false, status: 422, reason: ORCHESTRATOR_REFUSED_REASON });
    }
    expect(checkModelChoice({ agentId: "antigravity", model: "gemini-pro-orchestrator", effort: "high" }, withAntigravity)).toEqual({ ok: false, status: 422, reason: ORCHESTRATOR_REFUSED_REASON });
    // While the model list can't be read, a choice for one activity or a remembered one still gets the orchestrator's reason, not the list's.
    for (const unreadable of [{ installed: true, error: ANTIGRAVITY_NOT_SIGNED_IN }, { installed: true, pending: true }, { installed: false }, undefined]) {
      const unread = { ...lists, ...(unreadable ? { antigravity: unreadable } : {}) };
      expect(checkModelChoice({ agentId: "antigravity", model: "gemini-pro-orchestrator-neon", effort: "high" }, unread)).toEqual({ ok: false, status: 422, reason: ORCHESTRATOR_REFUSED_REASON });
      expect(editSkillChoice(path, { remember: { skill: "prd-writing-standards", choice: rememberedForm({ agentId: "antigravity", model: "gemini-pro-orchestrator", effort: "high" }) } }, unread)).toEqual({ ok: false, status: 422, reason: ORCHESTRATOR_REFUSED_REASON });
      expect(editSkillChoice(path, { remember: { skill: "prd-writing-standards", choice: { agentId: "antigravity", model: "gemini-pro-orchestrator", effort: "high" } } }, unread)).toEqual({ ok: false, status: 422, reason: ORCHESTRATOR_REFUSED_REASON });
    }
    expect(familyOptions("antigravity", antigravity).map(option => [option.family, option.group])).toEqual([["gemini-neon", "unknown"], ["claude-opus", "unknown"]]);
  });

  it("refuses a choice while Antigravity CLI isn't signed in, saying which command to run, and while it isn't installed", () => {
    expect(forEveryPrd({ rows: { standard: { first: neon("high") } } }, { ...lists, antigravity: { installed: true, error: ANTIGRAVITY_NOT_SIGNED_IN } })).toEqual({ ok: false, status: 422, reason: ANTIGRAVITY_NOT_SIGNED_IN });
    expect(checkModelChoice({ agentId: "antigravity", model: "gemini-neon", effort: "high" }, { ...lists, antigravity: { installed: true, error: ANTIGRAVITY_NOT_SIGNED_IN } })).toEqual({ ok: false, status: 422, reason: ANTIGRAVITY_NOT_SIGNED_IN });
    expect(forEveryPrd({ rows: { standard: { first: neon("high") } } }, { ...lists, antigravity: { installed: false } })).toEqual({ ok: false, status: 422, reason: "Install Antigravity CLI on PATH, sign in with agy login, then press Refresh in the Accounts card." });
    expect(existsSync(path)).toBe(false);
  });

  it("refuses a family the account doesn't offer", () => {
    expect(forEveryPrd({ rows: { standard: { first: { agentId: "antigravity", family: "gemini-carbon", effort: "high" } } } }, withAntigravity)).toEqual({ ok: false, status: 422, reason: "Antigravity CLI doesn't offer Gemini Carbon on this account." });
  });

  it("shows a computer with neither Claude Code nor Codex starting on One model for everything with Antigravity CLI, and writes nothing until the person saves (AC-CHOOSE-06)", () => {
    const paths = { defaultsPath: path };
    const only = { antigravity: { installed: true, models: antigravity } };
    const start = { agentId: "antigravity", agent: "Antigravity CLI", family: "gemini-neon", familyName: "Gemini Neon", effort: "high", modelName: "Gemini 4 Neon", set: false };
    for (const agents of [[{ agentId: "antigravity" as const, installed: true }], [{ agentId: "antigravity" as const, installed: true }, { agentId: "cursor" as const, installed: true }, { agentId: "claude_code" as const, installed: false }]]) {
      const view = settingsView(paths, { lists: { ...only, ...(agents.length > 1 ? { cursor: { models: [] } } : {}) }, agents });
      expect(view).toMatchObject({ ok: true, view: { source: "defaults", mode: "one_model", oneModel: start, holdsSettings: false } });
    }
    expect(existsSync(path)).toBe(false);
    // Antigravity CLI's threshold saved on its own keeps the computer on Antigravity: it waits for Model for each kind of work.
    expect(forEveryPrd({ fallback: { thresholds: { antigravity: 80 } } }, only)).toEqual({ ok: true });
    expect(file()).toEqual({ schemaVersion: 6, fallback: { thresholds: { antigravity: 80 } } });
    expect(settingsView(paths, { lists: only, agents: [{ agentId: "antigravity", installed: true }] })).toMatchObject({ view: { mode: "one_model", oneModel: start } });
    // Saving the mode the page shows writes the one model it shows with it, as a command's save does.
    expect(saveSettings(paths, "every_prd", { mode: "one_model" }, only, undefined, true)).toEqual({ ok: true });
    expect(file()).toMatchObject({ mode: "one_model", oneModel: { agentId: "antigravity", family: "gemini-neon", effort: "high" } });
    // Once a mode is saved the start no longer decides: Model for each kind of work shows its rows.
    expect(forEveryPrd({ mode: "recommended" }, only)).toEqual({ ok: true });
    expect(settingsView(paths, { lists: only, agents: [{ agentId: "antigravity", installed: true }] })).toMatchObject({ view: { mode: "recommended" } });
  });

  it("shows that start without a model while Antigravity CLI can't list models, with the failed check's instruction (AC-CHOOSE-06)", () => {
    const view = settingsView({ defaultsPath: path }, { lists: { antigravity: { installed: true, error: ANTIGRAVITY_NOT_SIGNED_IN } }, agents: [{ agentId: "antigravity", installed: true }] });
    expect(view).toMatchObject({ ok: true, view: { mode: "one_model", oneModel: { agentId: "antigravity", family: "", problem: ANTIGRAVITY_NOT_SIGNED_IN, set: false } } });
    expect((view as { view: { oneModel: object } }).view.oneModel).not.toHaveProperty("modelName");
    // With Claude Code installed nothing changes: Kiln's choices keep naming Claude Code and Codex (AC-CHOOSE-07).
    expect(settingsView({ defaultsPath: path }, { lists: withAntigravity, agents: [{ agentId: "claude_code", installed: true }, { agentId: "codex", installed: true }, { agentId: "antigravity", installed: true }] })).toMatchObject({ view: { mode: "recommended", oneModel: { agentId: "claude_code", family: "opus" } } });
  });
});
