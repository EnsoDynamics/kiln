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
  const tab = new ModelsTab({ record, paths, moments: () => now, inForce: () => settingsInForce(paths), lists: () => ({}), agents: () => [], claudeCodeInstalled: () => true, preflightAhead: () => false, startsOver: () => false, earlierRequirements: () => undefined, noBuildPreflight: () => false, ...host });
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

  it("stays open once the pull request's session has run while going on would run another, as after a pause (AC-MODELS-04)", () => {
    const at = (ahead: boolean, more: Partial<PrdRecord> = preflightDone) => tabOf(more, { buildOver: true }, { preflightAhead: () => ahead }).row("preflight").canChange;
    expect([at(true), at(false)]).toEqual([true, false]);
    // One that never ran is over with the build, when none is ahead.
    expect([at(true, {}), at(false, {})]).toEqual([true, false]);
  });

  it("can always be changed when Start on the Folder missing page starts over from the base branch", () => {
    expect(tabOf(preflightDone, {}).row("preflight").canChange).toBe(false);
    // After the pull request's session ran, that start runs every row of the build again.
    const { tab } = tabOf(preflightDone, { buildOver: true }, { startsOver: () => true });
    expect(Object.entries(tab.view().table!.rows).filter(([, row]) => !row.canChange).map(([name]) => name)).toEqual(["requirements", "refining_design"]);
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
    expect(recordedFixedRows(record, () => true, undefined).refining_design?.reason).toBe("Done before Kiln");
  });

  it("reads Done once a stage of Kiln's refined it, or the whole run was Kiln's", () => {
    expect(tabOf(closed([stage(["design_ready"])]), moments).row("refining_design").reason).toBe("Done");
    expect(tabOf(closed([stage(["requirements_finished"])], { requirementsBefore: [] }), moments).row("refining_design").reason).toBe("Done");
  });
});

it("says of a run that goes on after an earlier one what that run says of the requirements, on the page and in the terminal (AC-MODELS-04)", () => {
  const earlier = (designBefore: boolean) => {
    const { row, record } = tabOf({}, { requirements: { before: true, byKiln: true } }, { earlierRequirements: () => ({ designBefore }) });
    record.modelRowsOver = { rows: { requirements: { first: choice("claude_code", "opus"), fallbacks: [], at: AT }, refining_design: { first: choice("claude_code", "opus"), fallbacks: [], at: AT } } } as unknown as NonNullable<PrdRecord["modelRowsOver"]>;
    const said = recordedFixedRows(record, () => false, { designBefore });
    return [row("requirements").reason, row("refining_design").reason, said.requirements?.reason, said.refining_design?.reason];
  };
  expect(earlier(true)).toEqual(["Done", "Done before Kiln", "Done", "Done before Kiln"]);
  expect(earlier(false)).toEqual(["Done", "Done", "Done", "Done"]);
});

it("shows, once new phases are accepted, the choices the new run will use, and what the requirements ran with (AC-MODELS-01)", () => {
  const { row, record, paths } = tabOf({ completedAt: AT }, { buildOver: true, pullRequestOpen: true, mergeStarted: true, newPhases: "accepted" });
  own(paths, { rows: { standard: { first: choice("codex", "sol"), fallbacks: [] } } });
  const ran = { first: choice("claude_code", "haiku"), fallbacks: [], at: AT };
  record.modelRowsOver = { rows: { standard: ran, requirements: ran } } as unknown as NonNullable<PrdRecord["modelRowsOver"]>;
  expect(row("standard")).toMatchObject({ canChange: false, first: { family: "sol" } });
  expect(row("requirements")).toMatchObject({ canChange: false, first: { family: "haiku" } });
  // A command reads the same from the record alone: fixed, with the requirements' own choice and none for a row the new run will use.
  Object.assign(record, { executionId: "e1", continuation: { currentAcceptanceId: "a1", executions: [], acceptances: [{ id: "a1", completedExecutionId: "e1", state: "preparing" }] } });
  const { standard, requirements } = recordedFixedRows(record, () => false, undefined);
  expect(standard).toEqual({ reason: "Set until the new phases start" });
  expect(requirements).toMatchObject({ first: { family: "haiku" } });
});

it("says in the terminal, as on the page, that the Final pull request row is Running now while the merge runs and Done once it is over (AC-MODELS-04)", () => {
  const said = (state: "open" | "merged") => {
    const { record } = tabOf({ completedAt: AT, pullRequests: [{ repository: "shop", number: 1, url: "https://example.test/1", state: "open" }], afterDelivery: { pullRequests: [{ repository: "shop", number: 1, state }] } } as unknown as Partial<PrdRecord>);
    record.modelRowsOver = { rows: { pull_request: { first: choice("claude_code", "opus"), fallbacks: [], at: AT } } } as unknown as NonNullable<PrdRecord["modelRowsOver"]>;
    return recordedFixedRows(record, () => true, undefined).pull_request?.reason;
  };
  expect([said("open"), said("merged")]).toEqual(["Running now", "Done"]);
});

it("says nothing can change once new phases are accepted, and offers the buttons while they are offered (AC-DEFAULTS-01)", () => {
  const at = (newPhases: "offered" | "accepted") => { const { tab, paths } = tabOf({ completedAt: AT }, { buildOver: true, pullRequestOpen: true, newPhases }); own(paths, { rows: { standard: { first: choice("codex", "sol"), fallbacks: [] } } }); return tab.view(); };
  expect(at("offered")).toMatchObject({ standing: "own", canSave: true, canGoBack: true });
  expect(at("accepted")).toMatchObject({ standing: "closed", mergeStarted: true, canSave: false, canGoBack: false });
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
    // The session running makes the kept rows over, which is when the PRD may follow the defaults again (AC-DEFAULTS-03), once.
    Object.assign(now, { buildOver: true }); delete now.launching;
    expect(tab.keepRowsOver(AT)).toBe(true);
    expect(tab.keepRowsOver(AT)).toBe(false);
    expect(row("standard")).toMatchObject({ reason: "Done", first: { family: "haiku" } });
    // A launch that ended before its session ran opens them again, on the defaults.
    Object.assign(now, { buildOver: false });
    tab.keepRowsOver(AT);
    expect(record.modelRowsOver?.rows.standard).toBeUndefined();
    expect(row("standard").canChange).toBe(true);
    expect(row("standard").first.family).not.toBe("haiku");
  });

  it("keeps what every row that can't change shows before the PRD follows the defaults, as requirements done by hand before Start (AC-DEFAULTS-02)", () => {
    const { tab, paths, row, record } = tabOf({ startedAt: undefined } as never, { runStarted: false });
    own(paths, { rows: { requirements: { first: choice("claude_code", "haiku"), fallbacks: [] } } });
    expect(row("requirements")).toMatchObject({ canChange: false, first: { family: "haiku" } });
    expect(tab.holdLaunching(AT)).toBe(false);
    expect(tab.holdLaunching(AT, true)).toBe(true);
    useDefaults(paths);
    expect(row("requirements")).toMatchObject({ canChange: false, first: { family: "haiku" } });
    expect(record.modelRowsOver?.rows.requirements).not.toHaveProperty("launching");
    expect(record.modelRowsOver?.rows.standard).toBeUndefined();
    expect(tab.holdLaunching(AT, true)).toBe(false);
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
