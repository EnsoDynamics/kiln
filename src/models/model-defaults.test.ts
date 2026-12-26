// Reading Model defaults (Kiln Phase Model Tiers AC-DEFAULT-01; technical design "Model defaults file")
// and the settings in force (Kiln Model Modes AC-ROW-01, AC-CARRY-01; "Settings in Force", "Settings files").

import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stateRoot } from "../state/state-files.js";
import { agentThreshold, fallbackInForce, thresholdsInForce, modelDefaultsPath, oneModelOf, prdSettingsPath, readModelDefaults, settingsInForce, settingsRevision, shippedDefaults, shippedOneModel, SHIPPED_DEFAULTS } from "./model-defaults.js";

let dir: string; let path: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "kiln-defaults-")); path = join(dir, "model-defaults.json"); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const write = (value: unknown) => writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
/** Every agent's threshold at one percent. */
const every = (percent: number) => ({ claude_code: percent, codex: percent, cursor: percent });

describe("Model defaults", () => {
  it("ships AC-DEFAULT-01's table with the Preflight and Pull request rows (AC-SPLIT-01), the recommended mode, and the fallback never used at 95", () => {
    expect(SHIPPED_DEFAULTS).toEqual({
      demanding: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "astra", effort: "high" } },
      standard: { first: { agentId: "claude_code", family: "opus", effort: "medium" }, fallback: { agentId: "codex", family: "sol", effort: "high" } },
      mechanical: { first: { agentId: "claude_code", family: "sonnet", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "high" } },
      requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "astra", effort: "high" } },
      refining_design: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "xhigh" } },
      audits: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "xhigh" } },
      preflight: { first: { agentId: "claude_code", family: "opus", effort: "medium" }, fallback: { agentId: "codex", family: "sol", effort: "medium" } },
      pull_request: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "high" } },
    });
    expect(shippedDefaults().fallback).toEqual({ use: "never", useSet: false, thresholds: {} });
    expect(agentThreshold(shippedDefaults().fallback, "cursor")).toBe(95);
    expect(shippedDefaults()).toMatchObject({ mode: "recommended", modeSet: false });
    expect(shippedDefaults().oneModel).toBeUndefined();
  });

  it("reads a missing file as all defaults, none of them set by the person", () => {
    const read = readModelDefaults(path);
    expect(read).toEqual({ ok: true, defaults: shippedDefaults() });
    expect(read.ok && Object.values(read.defaults.rows).every(row => !row.firstSet && !row.fallbackSet)).toBe(true);
  });

  it("holds only what the person set: a missing side is Kiln's default", () => {
    write({ schemaVersion: 1, rows: { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } }, fallback: { enabled: true, threshold: 90 } });
    const read = readModelDefaults(path);
    if (!read.ok) throw new Error(read.reason);
    expect(read.defaults.rows.standard).toEqual({ first: { agentId: "claude_code", family: "sonnet", effort: "low" }, fallbacks: [SHIPPED_DEFAULTS.standard.fallback], firstSet: true, fallbackSet: false });
    expect(read.defaults.rows.demanding.first).toEqual(SHIPPED_DEFAULTS.demanding.first);
    expect(read.defaults.fallback).toEqual({ use: "threshold", useSet: true, thresholds: every(90) });
  });

  it("reads the file as it is now, every time", () => {
    write({ schemaVersion: 1, rows: { mechanical: { first: { agentId: "claude_code", family: "haiku", effort: "low" } } } });
    expect(readModelDefaults(path).ok && (readModelDefaults(path) as { ok: true; defaults: ReturnType<typeof shippedDefaults> }).defaults.rows.mechanical.first.family).toBe("haiku");
    write({ schemaVersion: 1, rows: { mechanical: { first: { agentId: "claude_code", family: "sonnet", effort: "medium" } } }, fallback: {} });
    const read = readModelDefaults(path);
    expect(read.ok && read.defaults.rows.mechanical.first).toEqual({ agentId: "claude_code", family: "sonnet", effort: "medium" });
  });

  it("is an error naming the file, never Kiln's defaults, when the file doesn't parse or fit schema 1", () => {
    for (const bad of ["{not json", [], { rows: {} }, { schemaVersion: 1, rows: { premium: {} } }, { schemaVersion: 1, rows: { standard: { first: { agentId: "gemini", family: "x" } } } }, { schemaVersion: 1, rows: { standard: { first: { agentId: "claude_code", family: "" } } } }, { schemaVersion: 1, fallback: { threshold: 0 } }, { schemaVersion: 1, fallback: { threshold: 95.5 } }, { schemaVersion: 1, fallback: { enabled: "yes" } }, { schemaVersion: 1, extra: true }]) {
      write(bad);
      const read = readModelDefaults(path);
      expect(read.ok, JSON.stringify(bad)).toBe(false);
      if (!read.ok) { expect(read.reason).toContain(path); expect(read.path).toBe(path); expect(read.canRestore).toBe(true); }
    }
  });

  it("refuses a row whose first choice and fallback are on the same agent", () => {
    write({ schemaVersion: 1, rows: { audits: { fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } } });
    const read = readModelDefaults(path);
    expect(read.ok).toBe(false);
    expect(!read.ok && read.reason).toContain("same agent");
  });

  it("refuses a row whose first choice and fallback are both on Antigravity CLI (Kiln Antigravity CLI AC-CHOOSE-01)", () => {
    write({ schemaVersion: 6, rows: { standard: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" }, fallbacks: [{ agentId: "antigravity", family: "claude-opus", effort: "high" }] } } });
    const read = readModelDefaults(path);
    expect(!read.ok && read.reason).toContain("same agent");
  });

  it("reads named skill choices by family or exact model and refuses malformed entries", () => {
    const skills = { refine: { agentId: "claude_code", family: "opus", effort: "high" }, draft: { agentId: "codex", model: "specialized-model" } };
    write({ schemaVersion: 2, skills });
    expect(readModelDefaults(path)).toMatchObject({ ok: true, defaults: { skills } });
    write({ schemaVersion: 2, skills: { broken: { agentId: "codex", model: "" } } });
    expect(readModelDefaults(path)).toMatchObject({ ok: false, reason: expect.stringContaining("broken") });
  });

  it("says a file a newer Kiln wrote needs a newer Kiln, and can't be restored over", () => {
    write({ schemaVersion: 7, rows: {} });
    expect(readModelDefaults(path)).toEqual({ ok: false, reason: `Model defaults at ${path} was written by a newer Kiln; update Kiln.`, path, canRestore: false });
  });

  // AC-DEFAULT-02: "kept for every PRD in every repository on the computer, across restarts and upgrades".
  it("lives in Kiln's state directory, one file for the computer, outside the installed package", () => {
    const env = { ...process.env, XDG_STATE_HOME: join(dir, "state") };
    expect(modelDefaultsPath(env)).toBe(join(stateRoot(env), "model-defaults.json"));
    if (process.platform !== "win32") expect(modelDefaultsPath(env)).toBe(join(dir, "state", "kiln", "model-defaults.json"));
    // Not inside the package an upgrade replaces, nor tied to a repository or the working directory.
    const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
    expect(relative(packageRoot, modelDefaultsPath(env)).startsWith("..")).toBe(true);
    expect(modelDefaultsPath(env)).not.toContain(process.cwd());
  });
});

describe("a schema 2 settings file (Kiln Model Modes, \"Settings files\")", () => {
  it("holds the mode, the one model, the Preflight and pull request row, read into the two rows that replace it, and the three-way fallback setting, and says which fields it holds", () => {
    write({ schemaVersion: 2, mode: "one_model", oneModel: { agentId: "codex", family: "sol", effort: "low" }, rows: { preflight_pr: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } }, fallback: { use: "everything" } });
    const read = readModelDefaults(path);
    if (!read.ok) throw new Error(read.reason);
    expect(read.defaults).toMatchObject({ mode: "one_model", modeSet: true, oneModel: { agentId: "codex", family: "sol", effort: "low" }, fallback: { use: "everything", useSet: true, thresholds: {} } });
    // Its first choice was set and its fallback wasn't: each row takes the first choice and keeps its own shipped fallback (AC-SPLIT-03).
    expect(read.defaults.rows.preflight).toEqual({ first: { agentId: "claude_code", family: "sonnet", effort: "low" }, fallbacks: [SHIPPED_DEFAULTS.preflight.fallback], firstSet: true, fallbackSet: false });
    expect(read.defaults.rows.pull_request).toEqual({ first: { agentId: "claude_code", family: "sonnet", effort: "low" }, fallbacks: [SHIPPED_DEFAULTS.pull_request.fallback], firstSet: true, fallbackSet: false });
    // The fallback setting is in force only while models are picked for each phase (AC-MODE-03).
    expect(fallbackInForce(read.defaults)).toBe("never");
    expect(fallbackInForce({ ...read.defaults, mode: "recommended" })).toBe("everything");
  });

  it("reads a missing field as Kiln's choice, and decides the one model from whether Claude Code is installed until the person picks one (AC-MODE-02)", () => {
    write({ schemaVersion: 2, mode: "one_model" });
    const read = readModelDefaults(path);
    if (!read.ok) throw new Error(read.reason);
    expect(read.defaults.oneModel).toBeUndefined();
    expect(oneModelOf(read.defaults, true)).toEqual({ agentId: "claude_code", family: "opus", effort: "high" });
    expect(oneModelOf(read.defaults, false)).toEqual({ agentId: "codex", family: "sol", effort: "high" });
    expect(shippedOneModel(true)).toEqual({ agentId: "claude_code", family: "opus", effort: "high" });
    expect(read.defaults.fallback).toEqual({ use: "never", useSet: false, thresholds: {} });
  });

  it("reads the schema 2 fallback switch saved by a requirements-stages run", () => {
    write({ schemaVersion: 2, fallback: { enabled: true, threshold: 81 } });
    expect(readModelDefaults(path)).toMatchObject({ ok: true, defaults: { fallback: { use: "threshold", thresholds: every(81) } } });
  });

  it("is an error naming the file for a mode, a one model or a fallback setting Kiln can't read", () => {
    for (const bad of [{ schemaVersion: 2, mode: "fast" }, { schemaVersion: 2, oneModel: { agentId: "claude_code" } }, { schemaVersion: 2, fallback: { use: "sometimes" } }, { schemaVersion: 2, fallback: { enabled: true, use: "never" } }, { schemaVersion: 1, mode: "one_model" }, { schemaVersion: 1, rows: { preflight_pr: {} } }]) {
      write(bad);
      const read = readModelDefaults(path);
      expect(read.ok, JSON.stringify(bad)).toBe(false);
      if (!read.ok) expect(read.reason).toContain(path);
    }
  });
});

describe("a threshold for each agent (Kiln Accounts and Usage AC-THRESH-01, AC-THRESH-03; \"Settings files\")", () => {
  const read = (value: unknown) => { write(value); const got = readModelDefaults(path); if (!got.ok) throw new Error(got.reason); return got.defaults; };

  it("reads schema 5's thresholds by agent, holding only the agents set; an agent not held reads 95", () => {
    const fallback = read({ schemaVersion: 5, fallback: { use: "threshold", thresholds: { cursor: 80 } } }).fallback;
    expect(fallback).toEqual({ use: "threshold", useSet: true, thresholds: { cursor: 80 } });
    expect(agentThreshold(fallback, "cursor")).toBe(80);
    expect(agentThreshold(fallback, "claude_code")).toBe(95);
  });

  it("gives every agent the one threshold a schema 4 or older file saved, in the defaults and in a PRD's own settings, and changes nothing else", () => {
    const old = { schemaVersion: 4, mode: "one_model", rows: { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } }, fallback: { use: "threshold", threshold: 80 } };
    const upgraded = read(old);
    expect(upgraded.fallback).toEqual({ use: "threshold", useSet: true, thresholds: every(80) });
    expect(upgraded).toMatchObject({ mode: "one_model", modeSet: true, rows: { standard: { first: { family: "sonnet", effort: "low" }, firstSet: true } } });
    for (const schemaVersion of [1, 2, 3]) expect(read({ schemaVersion, fallback: { threshold: 77 } }).fallback.thresholds, String(schemaVersion)).toEqual(every(77));
    // A schema 4 file that never set a threshold leaves every agent at Kiln's 95, held by none.
    expect(read({ schemaVersion: 4, fallback: { use: "threshold" } }).fallback.thresholds).toEqual({});
    const settingsPath = prdSettingsPath(join(dir, "prd-state"));
    mkdirSync(dirname(settingsPath), { recursive: true });
    writeFileSync(settingsPath, JSON.stringify({ schemaVersion: 4, fallback: { use: "threshold", threshold: 70 } }));
    expect(settingsInForce({ defaultsPath: path, settingsPath })).toMatchObject({ source: "prd", read: { ok: true, defaults: { fallback: { use: "threshold", thresholds: every(70) } } } });
  });

  it("can't read an unknown agent, a value that isn't a whole percent, schema 5's one threshold, or schema 4's thresholds", () => {
    for (const bad of [{ schemaVersion: 5, fallback: { thresholds: { gemini: 80 } } }, { schemaVersion: 5, fallback: { thresholds: { cursor: 0 } } }, { schemaVersion: 5, fallback: { thresholds: { codex: 80.5 } } }, { schemaVersion: 5, fallback: { thresholds: [80] } }, { schemaVersion: 5, fallback: { threshold: 80 } }, { schemaVersion: 4, fallback: { thresholds: { cursor: 80 } } }]) {
      write(bad);
      const got = readModelDefaults(path);
      expect(got.ok, JSON.stringify(bad)).toBe(false);
      if (!got.ok) { expect(got.reason).toContain(path); expect(got.canRestore).toBe(true); }
    }
  });

  it("are looked up in one place, only while the threshold setting is in force", () => {
    const held = { use: "threshold" as const, useSet: true, thresholds: { cursor: 80 } };
    expect(thresholdsInForce({ mode: "recommended", fallback: held })).toEqual({ claude_code: 95, codex: 95, cursor: 80, antigravity: 95 });
    expect(thresholdsInForce({ mode: "one_model", fallback: held })).toBeUndefined();
    for (const use of ["never", "everything"] as const) expect(thresholdsInForce({ mode: "recommended", fallback: { ...held, use } }), use).toBeUndefined();
  });
});

describe("a file saved before the upgrade keeps its meaning (AC-CARRY-01's table)", () => {
  const read = (value: unknown) => { write(value); const got = readModelDefaults(path); if (!got.ok) throw new Error(got.reason); return got.defaults; };

  it("reads the fallback on, with its threshold, as the threshold setting; off or never set as Never; and the mode as recommended", () => {
    expect(read({ schemaVersion: 1, fallback: { enabled: true, threshold: 88 } })).toMatchObject({ mode: "recommended", modeSet: false, fallback: { use: "threshold", thresholds: every(88) } });
    expect(read({ schemaVersion: 1, fallback: { enabled: false, threshold: 88 } }).fallback).toMatchObject({ use: "never", thresholds: every(88) });
    expect(read({ schemaVersion: 1, fallback: { threshold: 70 } }).fallback).toEqual({ use: "never", useSet: false, thresholds: every(70) });
    expect(read({ schemaVersion: 1 }).fallback).toEqual({ use: "never", useSet: false, thresholds: {} });
  });

  it("keeps a row's first choice and fallback", () => {
    const standard = { first: { agentId: "claude_code", family: "sonnet", effort: "low" }, fallback: { agentId: "codex", family: "astra", effort: "high" } };
    expect(read({ schemaVersion: 1, rows: { standard } }).rows.standard).toEqual({ first: standard.first, fallbacks: [standard.fallback], firstSet: true, fallbackSet: true });
  });

  it("starts the Preflight and Pull request rows from both of a changed Audits row's sides, whichever side was changed (CARRY-001; AC-SPLIT-03)", () => {
    const first = { agentId: "claude_code", family: "sonnet", effort: "high" };
    const one = read({ schemaVersion: 1, rows: { audits: { first } } });
    for (const row of ["preflight", "pull_request"] as const) expect(one.rows[row], row).toEqual({ first, fallbacks: [SHIPPED_DEFAULTS.audits.fallback], firstSet: true, fallbackSet: true });
    const fallback = { agentId: "codex", family: "astra", effort: "high" };
    const other = read({ schemaVersion: 1, rows: { audits: { fallback } } });
    for (const row of ["preflight", "pull_request"] as const) expect(other.rows[row], row).toEqual({ first: SHIPPED_DEFAULTS.audits.first, fallbacks: [fallback], firstSet: true, fallbackSet: true });
  });

  it("starts the Preflight and Pull request rows at Kiln's choices when the Audits row was never changed, and never carries in a file a later version wrote", () => {
    for (const row of ["preflight", "pull_request"] as const) {
      const shipped = { first: SHIPPED_DEFAULTS[row].first, fallbacks: [SHIPPED_DEFAULTS[row].fallback], firstSet: false, fallbackSet: false };
      expect(read({ schemaVersion: 1, rows: { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } } }).rows[row], row).toEqual(shipped);
      expect(read({ schemaVersion: 2, rows: { audits: { first: { agentId: "claude_code", family: "sonnet", effort: "high" } } } }).rows[row], row).toEqual(shipped);
    }
  });

  it("reads a schema 3 file's Preflight and pull request row into both rows, each side only where it was set (AC-SPLIT-03)", () => {
    const fallbacks = [{ agentId: "codex", family: "sol", effort: "low" }, { agentId: "cursor", model: "composer-2", parameters: {} }];
    const onlyFallbacks = read({ schemaVersion: 3, rows: { preflight_pr: { fallbacks } } });
    expect(onlyFallbacks.rows.preflight).toEqual({ first: SHIPPED_DEFAULTS.preflight.first, fallbacks, firstSet: false, fallbackSet: true });
    expect(onlyFallbacks.rows.pull_request).toEqual({ first: SHIPPED_DEFAULTS.pull_request.first, fallbacks, firstSet: false, fallbackSet: true });
    const first = { agentId: "codex", family: "sol", effort: "high" };
    const both = read({ schemaVersion: 3, rows: { preflight_pr: { first, fallbacks: [{ agentId: "claude_code", family: "opus", effort: "low" }] } } });
    for (const row of ["preflight", "pull_request"] as const) expect(both.rows[row], row).toEqual({ first, fallbacks: [{ agentId: "claude_code", family: "opus", effort: "low" }], firstSet: true, fallbackSet: true });
  });

  it("refuses a file that names the old row beside the new ones, or the new rows in a file from before them, or the old row in a schema 4 file", () => {
    const row = { first: { agentId: "claude_code", family: "sonnet", effort: "low" } };
    for (const bad of [{ schemaVersion: 3, rows: { pull_request: row } }, { schemaVersion: 2, rows: { preflight: row } }, { schemaVersion: 1, rows: { preflight_pr: row } }, { schemaVersion: 4, rows: { preflight_pr: row } }]) {
      write(bad);
      expect(readModelDefaults(path), JSON.stringify(bad)).toMatchObject({ ok: false, reason: expect.stringContaining("has a row Kiln doesn't know") });
    }
  });
});

describe("the settings in force (Kiln Model Modes, \"Settings in Force\")", () => {
  const paths = () => ({ defaultsPath: path, settingsPath: prdSettingsPath(join(dir, "prd-state")) });
  const own = (value: unknown) => { const file = paths().settingsPath; mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value)); return file; };

  it("are Model defaults while the PRD has no file of its own, and none of the after-upgrade state gives it one", () => {
    write({ schemaVersion: 1, fallback: { enabled: true } });
    const inForce = settingsInForce(paths());
    expect(inForce).toMatchObject({ source: "defaults", path, read: { ok: true, defaults: { fallback: { use: "threshold" } } } });
    expect(settingsInForce({ defaultsPath: path }).source).toBe("defaults");
  });

  it("are the PRD's own once model-settings.json exists in its state directory, whatever Model defaults say", () => {
    write({ schemaVersion: 2, fallback: { use: "threshold", threshold: 80 } });
    const file = own({ schemaVersion: 2, fallback: { use: "everything" } });
    expect(file).toBe(join(dir, "prd-state", "model-settings.json"));
    expect(settingsInForce(paths())).toMatchObject({ source: "prd", path: file, read: { ok: true, defaults: { fallback: { use: "everything", thresholds: {} } } } });
    unlinkSync(file);
    expect(settingsInForce(paths())).toMatchObject({ source: "defaults", read: { ok: true, defaults: { fallback: { use: "threshold", thresholds: every(80) } } } });
  });

  it("are an error with the PRD's file's path when its own settings can't be read, never Model defaults in their place", () => {
    write({ schemaVersion: 2, fallback: { use: "never" } });
    const file = own("{ broken");
    const inForce = settingsInForce(paths());
    expect(inForce.source).toBe("prd");
    expect(inForce.read).toMatchObject({ ok: false, path: file, reason: expect.stringContaining(file) });
    expect(!inForce.read.ok && inForce.read.reason).toContain("This PRD's own settings");
    // A PRD's own file also holds what was changed there, in a schema of its own (Kiln Follow Your Run UI, "Data Models").
    own({ schemaVersion: 7, changedHere: ["standard"] });
    expect(settingsInForce(paths()).read).toMatchObject({ ok: true, defaults: { changedHere: ["standard"] } });
    own({ schemaVersion: 7, changedHere: ["not-a-row"] });
    expect(settingsInForce(paths()).read).toMatchObject({ ok: false, canRestore: true });
    own({ schemaVersion: 8 });
    expect(settingsInForce(paths()).read).toMatchObject({ ok: false, canRestore: false, reason: expect.stringContaining("newer Kiln") });
  });

  it("has a revision that changes when either file is written, and when the PRD gains or loses its own settings", () => {
    const none = settingsRevision(paths());
    expect(none).toBe("missing|missing");
    write({ schemaVersion: 2 });
    const defaultsOnly = settingsRevision(paths());
    expect(defaultsOnly).not.toBe(none);
    expect(defaultsOnly.endsWith("|missing")).toBe(true);
    const file = own({ schemaVersion: 2, mode: "one_model" });
    const both = settingsRevision(paths());
    expect(both).not.toBe(defaultsOnly);
    unlinkSync(file);
    expect(settingsRevision(paths())).toBe(defaultsOnly);
  });
});

describe("Antigravity CLI after an upgrade (Kiln Antigravity CLI AC-CHOOSE-07, AC-LIMIT-03)", () => {
  it("adds it to no shipped choice and sets no threshold of its own from an older file's one threshold", () => {
    const shipped = shippedDefaults();
    expect(JSON.stringify([shipped.oneModel, shipped.rows, shipped.skills, SHIPPED_DEFAULTS])).not.toContain("antigravity");
    write({ schemaVersion: 4, fallback: { use: "threshold", threshold: 80 } });
    const read = readModelDefaults(path);
    expect(read.ok && read.defaults.fallback.thresholds).toEqual({ claude_code: 80, codex: 80, cursor: 80 });
    expect(read.ok && agentThreshold(read.defaults.fallback, "antigravity")).toBe(95);
    expect(read.ok && thresholdsInForce(read.defaults)).toEqual({ claude_code: 80, codex: 80, cursor: 80, antigravity: 95 });
  });

  it("reads its threshold and choices from a schema 6 file, and refuses them in an older one", () => {
    const choice = { agentId: "antigravity", family: "gemini-neon", effort: "high" };
    write({ schemaVersion: 6, rows: { standard: { first: choice } }, fallback: { use: "threshold", thresholds: { antigravity: 70 } } });
    const read = readModelDefaults(path);
    expect(read.ok && [read.defaults.rows.standard.first, read.defaults.fallback.thresholds]).toEqual([choice, { antigravity: 70 }]);
    write({ schemaVersion: 5, fallback: { use: "threshold", thresholds: { antigravity: 70 } } });
    expect(readModelDefaults(path)).toMatchObject({ ok: false });
    write({ schemaVersion: 6, rows: { standard: { first: { ...choice, family: "gemini-pro-orchestrator" } } } });
    expect(readModelDefaults(path)).toMatchObject({ ok: false });
  });
});
