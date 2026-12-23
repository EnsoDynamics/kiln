// When the Models tab's rows are over and what each says and shows then (Kiln Follow Your Run UI
// AC-MODELS-01, AC-MODELS-04, AC-DEFAULTS-02), from a record and the facts the engine gives the tab,
// with real settings files. The engine's own facts over a real run are in models-tab.integration.test.ts.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { settingsInForce } from "../models/model-defaults.js";
import { useDefaults } from "../models/model-defaults-edit.js";
import type { PrdRecord } from "../state/records.js";
import { newRequirements, type RequirementsStage } from "../requirements/stages.js";
import { tableAgents } from "./accounts.js";
import { ModelsTab, recordedFixedRows, type ModelsTabHost } from "./models-tab.js";
import type { SettingMoments } from "./setting-rows.js";

const AT = "2026-12-20T10:00:00Z";
const BUILDING: SettingMoments = { requirements: { before: true }, runStarted: true, buildOver: false, pullRequestOpen: false, mergeStarted: false, merged: false, loopFloor: { delivery: 0, test: 0 } };
let folder: string;
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), "models-tab-")); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

function tabOf(more: Partial<PrdRecord> = {}, moments: Partial<SettingMoments> = {}, host: Partial<ModelsTabHost> = {}) {
  const record = { startedAt: AT, phases: {}, settings: { modelChoices: { phases: {} } }, ...more } as unknown as PrdRecord;
  const paths = { defaultsPath: join(folder, "model-defaults.json"), settingsPath: join(folder, "model-settings.json") };
  const now = { ...BUILDING, ...moments };
  const tab = new ModelsTab({ record, paths, moments: () => now, inForce: () => settingsInForce(paths), lists: () => ({}), agents: () => [], claudeCodeInstalled: () => true, preflightAhead: () => false, startsOver: () => false, noBuildPreflight: () => false, ...host });
  return { tab, record, paths, now, row: (name: "preflight" | "requirements" | "refining_design" | "standard") => tab.view().table!.rows[name] };
}
const own = (paths: { settingsPath: string }, file: object) => writeFileSync(paths.settingsPath, JSON.stringify({ schemaVersion: 7, changedHere: [], ...file }));
const choice = (agentId: string, family: string) => ({ agentId, family, effort: "high" });
const preflightDone = { preflight: { activities: [{ activityId: "p1", result: { outcome: "ready" } }] }, phases: { "preflight-p1": { doneAt: AT, sessionIds: [] } } } as unknown as Partial<PrdRecord>;

describe("the Preflight row", () => {
  it("is over once the build is under way when no installed method has a build preflight, and not before", () => {
    expect(tabOf({}, {}, { noBuildPreflight: () => true }).row("preflight")).toMatchObject({ canChange: false, reason: "Done" });
    expect(tabOf({}, {}, { noBuildPreflight: () => false }).row("preflight").canChange).toBe(true);
    expect(tabOf({ startedAt: undefined } as never, { runStarted: false }, { noBuildPreflight: () => true }).row("preflight").canChange).toBe(true);
    expect(tabOf({ requirements: newRequirements() }, { requirements: { refined: false, early: "ahead", final: "ahead" } }, { noBuildPreflight: () => true }).row("preflight").canChange).toBe(true);
  });

  it("can always be changed when Start on the Folder missing page starts over from the base branch", () => {
    expect(tabOf(preflightDone, {}).row("preflight").canChange).toBe(false);
    expect(tabOf(preflightDone, { buildOver: true }, { startsOver: () => true }).row("preflight").canChange).toBe(true);
  });
});

describe("the Refining the design row", () => {
  const stage = (reaches: string[]): RequirementsStage => ({ activityId: "s1", key: "phase-split", task: "stage", ran: [], reaches, startedAt: AT }) as unknown as RequirementsStage;
  const closed = (stages: RequirementsStage[], more: Partial<PrdRecord> = {}): Partial<PrdRecord> => ({ requirements: { ...newRequirements(), phase: "closed", stages }, requirementsBefore: [{ key: "write", title: "Write the PRD", skill: "prd-writing-standards" }], ...more });
  const moments = { requirements: { refined: true, early: "before", final: "done" } } as const;

  it("reads Done before Kiln when the design was refined by hand and Kiln ran later stages alone, as a command says too", () => {
    const { row, record } = tabOf(closed([stage(["requirements_finished"])]), moments);
    expect([row("refining_design").reason, row("requirements").reason]).toEqual(["Done before Kiln", "Done"]);
    // The same with no plan to list the stages done before the run from.
    const unread = closed([stage(["requirements_finished"])], { requirementsBefore: undefined } as never);
    expect(tabOf({ ...unread, requirements: { ...unread.requirements!, begunBefore: true } }, moments).row("refining_design").reason).toBe("Done before Kiln");
    record.modelRowsOver = { rows: { refining_design: { first: choice("claude_code", "opus"), fallbacks: [], at: AT } } } as unknown as NonNullable<PrdRecord["modelRowsOver"]>;
    expect(recordedFixedRows(record, () => true).refining_design?.reason).toBe("Done before Kiln");
  });

  it("reads Done once a stage of Kiln's refined it, or the whole run was Kiln's", () => {
    expect(tabOf(closed([stage(["design_ready"])]), moments).row("refining_design").reason).toBe("Done");
    expect(tabOf(closed([stage(["requirements_finished"])], { requirementsBefore: [] }), moments).row("refining_design").reason).toBe("Done");
  });
});

it("shows a percentage only for a provider the table names, never for one now in force on a row that is over (AC-MODELS-01)", () => {
  const { tab, paths, record } = tabOf(preflightDone);
  own(paths, { rows: { preflight: { first: choice("antigravity", "gemini-neon") } } });
  expect(tab.view().table!.marks.map(mark => mark.agentId)).toContain("antigravity");
  record.modelRowsOver = { rows: { preflight: { first: choice("claude_code", "opus"), fallbacks: [], at: AT } } } as unknown as NonNullable<PrdRecord["modelRowsOver"]>;
  expect(tab.view().table!.marks.map(mark => mark.agentId)).not.toContain("antigravity");
});

describe("Go back to my defaults while the pull request session is being launched", () => {
  it("leaves the rows the launch holds as they were, until it ends without running (AC-DEFAULTS-02)", () => {
    const { tab, paths, row, now, record } = tabOf({}, { launching: "pull_request" });
    own(paths, { changedHere: ["standard", "requirements"], rows: { standard: { first: choice("claude_code", "haiku"), fallbacks: [] } } });
    const before = row("standard");
    expect(before).toMatchObject({ canChange: false, first: { family: "haiku" } });
    expect(tab.holdLaunching(AT)).toBe(true);
    expect(useDefaults(paths)).toEqual({ ok: true, follows: "again" });
    expect(row("standard")).toMatchObject({ canChange: false, reason: before.reason, first: { family: "haiku" }, fallbacks: [] });
    // Later saves of the record during the launch keep them, and the session running makes them what the row ran with.
    expect(tab.keepRowsOver(AT)).toBe(true);
    expect(row("standard").first.family).toBe("haiku");
    Object.assign(now, { buildOver: true }); delete now.launching;
    tab.keepRowsOver(AT);
    expect(row("standard")).toMatchObject({ reason: "Done", first: { family: "haiku" } });
    // A launch that ended before its session ran opens them again, on the defaults.
    Object.assign(now, { buildOver: false });
    tab.keepRowsOver(AT);
    expect(record.modelRowsOver?.rows.standard).toBeUndefined();
    expect(row("standard").canChange).toBe(true);
    expect(row("standard").first.family).not.toBe("haiku");
  });

  it("holds nothing when no launch is under way", () => { expect(tabOf().tab.holdLaunching(AT)).toBe(false); });
});

it("names, under One for everything, the one model's provider and those of the rows that are over (AC-ACCOUNTS-01)", () => {
  const { tab, paths, record } = tabOf();
  record.modelRowsOver = { rows: { requirements: { first: choice("codex", "sol"), fallbacks: [], at: AT }, refining_design: { first: choice("codex", "sol"), fallbacks: [], at: AT } } } as unknown as NonNullable<PrdRecord["modelRowsOver"]>;
  own(paths, { mode: "one_model", oneModel: choice("antigravity", "gemini-neon") });
  expect(tableAgents(tab.view().table).sort()).toEqual(["antigravity", "codex"]);
  own(paths, { rows: { audits: { first: choice("antigravity", "gemini-neon") } } });
  expect(tableAgents(tab.view().table)).toEqual(expect.arrayContaining(["claude_code", "codex", "antigravity"]));
  expect(tableAgents(undefined)).toEqual([]);
});
