// The person's saved settings on disk (Kiln Follow Your Run UI AC-DEFAULTS-01, AC-DEFAULTS-02):
// what a new PRD starts with, what a save keeps, and a file that can't be read, which is never
// read as Kiln's own values.

import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { readSettingsDefaults, replaceSettingsDefaults, saveSettingsDefaults, settingsDefaultsPath, SHIPPED_SETTINGS } from "./settings-defaults.js";

let root: string;
let path: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "kiln-settings-defaults-")); path = join(root, "settings-defaults.json"); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

const write = (value: unknown) => writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
const held = () => JSON.parse(readFileSync(path, "utf8")) as unknown;

it("gives what Kiln ships until something is saved, then the saved values over those, in a file only the person can read", () => {
  // At the state root, beside the saved models.
  expect(settingsDefaultsPath({ XDG_STATE_HOME: root })).toBe(join(root, "kiln", "settings-defaults.json"));
  expect(readSettingsDefaults(path)).toEqual({ ok: true, path, revision: "missing", values: SHIPPED_SETTINGS, held: {} });
  expect(SHIPPED_SETTINGS).toEqual({ waitAtEarlyReview: true, phasesRun: { choice: "one_at_a_time" }, auditLoops: { deliveryLimit: 4, testLimit: 4 }, resumeAfterUsageLimit: true, keepAwake: true });
  saveSettingsDefaults(path, () => undefined, { phasesRun: { choice: "in_parallel", atMost: 3 } });
  saveSettingsDefaults(path, () => undefined, { auditLoops: { deliveryLimit: 2, testLimit: 4 } });
  // Only what was saved is in the file, so a later Kiln's own values still reach the rest.
  expect(held()).toEqual({ schemaVersion: 1, phasesRun: { choice: "in_parallel", atMost: 3 }, auditLoops: { deliveryLimit: 2, testLimit: 4 } });
  expect(readSettingsDefaults(path)).toMatchObject({ ok: true, values: { ...SHIPPED_SETTINGS, phasesRun: { choice: "in_parallel", atMost: 3 }, auditLoops: { deliveryLimit: 2, testLimit: 4 } } });
  expect(statSync(path).mode & 0o777).toBe(0o600);
});

it("writes nothing when the check refuses, with the file as it is then", () => {
  saveSettingsDefaults(path, () => undefined, { keepAwake: false });
  const before = readFileSync(path, "utf8"); const { revision } = readSettingsDefaults(path);
  expect(saveSettingsDefaults(path, read => read.revision === "missing" ? undefined : read.revision, { keepAwake: true })).toEqual({ refused: revision });
  expect(readFileSync(path, "utf8")).toBe(before);
});

it.each<[string, unknown, string]>([
  ["not JSON", "{", "aren't valid JSON"], ["a list", [], "aren't a settings object"], ["no version", {}, "have no schema version Kiln reads"],
  ["an unknown field", { schemaVersion: 1, autoMerge: true }, "have a field Kiln doesn't read: autoMerge"],
  ["a switch that isn't one", { schemaVersion: 1, keepAwake: "yes" }, "have a value Kiln can't read: keepAwake"],
  ["a number of phases Kiln doesn't offer", { schemaVersion: 1, phasesRun: { choice: "in_parallel", atMost: 4 } }, "have a value Kiln can't read: phasesRun"],
  ["an audit limit of 0", { schemaVersion: 1, auditLoops: { deliveryLimit: 0, testLimit: 4 } }, "have a value Kiln can't read: auditLoops"],
])("can't be read with %s, says why with the path, and is replaced with Kiln's own values only when the person asks", (_name, value, why) => {
  write(value);
  expect(readSettingsDefaults(path)).toMatchObject({ ok: false, path, canReplace: true, reason: expect.stringContaining(`${path} ${why}`) });
  expect(replaceSettingsDefaults(path)).toEqual({ ok: true });
  expect(readSettingsDefaults(path)).toMatchObject({ ok: true, values: SHIPPED_SETTINGS });
  expect(replaceSettingsDefaults(path)).toEqual({ ok: false, reason: "Your saved settings can be read again. Nothing was replaced." });
});

it("never replaces a file a newer Kiln wrote", () => {
  write({ schemaVersion: 2, keepAwake: false });
  expect(readSettingsDefaults(path)).toMatchObject({ ok: false, canReplace: false, reason: expect.stringContaining("were written by a newer Kiln. Update Kiln.") });
  expect(replaceSettingsDefaults(path)).toEqual({ ok: false, reason: expect.stringContaining("Update Kiln.") });
  expect(held()).toEqual({ schemaVersion: 2, keepAwake: false });
});
