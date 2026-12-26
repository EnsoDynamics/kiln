// The settings a person keeps for every new PRD (Kiln Follow Your Run UI AC-DEFAULTS-01 to 04;
// technical design "The Person's Defaults" and "Data Models"): one owner-only file at the state
// root, `settings-defaults.json`, beside the saved models. It holds only what was saved; a value it
// doesn't hold is the one Kiln ships. Read and written under the lock the saved models use.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeDurableMetadata } from "../control/durable-file.js";
import { withSettingsLock } from "../models/settings-transaction.js";
import { DEFAULT_LOOP_LIMIT, type AuditLoopSettings } from "./audit-loops.js";
import { isParallelMaximum, type PhasesRunView } from "./phases-run.js";
import { stateRoot } from "./state-files.js";

export const SETTINGS_DEFAULTS_FILE = "settings-defaults.json";
export const SETTINGS_DEFAULTS_SCHEMA = 1;

/** The settings a default can hold (AC-DEFAULTS-04 lists the ones it never does). Audit limits here are 1 or more. */
export interface SavedSettings {
  waitAtEarlyReview: boolean;
  phasesRun: PhasesRunView;
  auditLoops: AuditLoopSettings;
  resumeAfterUsageLimit: boolean;
  keepAwake: boolean;
}

/** The values a new PRD starts with until the person saves their own. */
export const SHIPPED_SETTINGS: Readonly<SavedSettings> = Object.freeze({
  waitAtEarlyReview: true,
  phasesRun: Object.freeze({ choice: "one_at_a_time" as const }),
  auditLoops: Object.freeze({ deliveryLimit: DEFAULT_LOOP_LIMIT, testLimit: DEFAULT_LOOP_LIMIT }),
  resumeAfterUsageLimit: true,
  keepAwake: true,
});

/** `held`: what the file itself holds, so a save keeps the values it doesn't change. `revision` changes whenever the file's content does. */
export type SettingsDefaultsRead =
  | { ok: true; path: string; revision: string; values: SavedSettings; held: Partial<SavedSettings> }
  /** `canReplace` is false for a file a newer Kiln wrote, which is never replaced. */
  | { ok: false; path: string; revision: string; reason: string; canReplace: boolean };

/** `<state root>/settings-defaults.json`. */
export function settingsDefaultsPath(env: NodeJS.ProcessEnv): string {
  return join(stateRoot(env), SETTINGS_DEFAULTS_FILE);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The saved settings as the file now says, with Kiln's own where it holds none. A file that can't
 * be read is an error with its path, never Kiln's values in its place: a run must not start on
 * settings the person didn't choose.
 *
 *   readSettingsDefaults(settingsDefaultsPath(process.env))  // { ok: true, revision: "missing", values: { waitAtEarlyReview: true, … }, held: {} }
 */
export function readSettingsDefaults(path: string): SettingsDefaultsRead {
  let text: string;
  try { text = readFileSync(path, "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { ok: true, path, revision: "missing", values: structuredClone(SHIPPED_SETTINGS) as SavedSettings, held: {} };
    return { ok: false, path, revision: "unreadable", reason: `Your saved settings can't be read: ${(error as Error).message}`, canReplace: false };
  }
  const revision = createHash("sha256").update(text).digest("hex");
  const refuse = (what: string, canReplace = true): SettingsDefaultsRead => ({ ok: false, path, revision, reason: `Your saved settings at ${path} ${what}`, canReplace });
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return refuse("aren't valid JSON."); }
  if (!isObject(raw)) return refuse("aren't a settings object.");
  if (typeof raw.schemaVersion === "number" && raw.schemaVersion > SETTINGS_DEFAULTS_SCHEMA) return refuse("were written by a newer Kiln. Update Kiln.", false);
  if (raw.schemaVersion !== SETTINGS_DEFAULTS_SCHEMA) return refuse("have no schema version Kiln reads.");
  const unknown = Object.keys(raw).find(key => !["schemaVersion", "waitAtEarlyReview", "phasesRun", "auditLoops", "resumeAfterUsageLimit", "keepAwake"].includes(key));
  if (unknown) return refuse(`have a field Kiln doesn't read: ${unknown}.`);
  const held: Partial<SavedSettings> = {};
  for (const key of ["waitAtEarlyReview", "resumeAfterUsageLimit", "keepAwake"] as const) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== "boolean") return refuse(`have a value Kiln can't read: ${key}.`);
    held[key] = raw[key];
  }
  if (raw.phasesRun !== undefined) {
    const value = raw.phasesRun;
    if (!isObject(value) || value.choice !== "one_at_a_time" && value.choice !== "in_parallel" || value.choice === "in_parallel" && !isParallelMaximum(value.atMost)) return refuse("have a value Kiln can't read: phasesRun.");
    held.phasesRun = value.choice === "in_parallel" ? { choice: "in_parallel", atMost: value.atMost as 2 | 3 } : { choice: "one_at_a_time" };
  }
  if (raw.auditLoops !== undefined) {
    const value = raw.auditLoops;
    const limit = (one: unknown) => one === undefined || typeof one === "number" && Number.isSafeInteger(one) && one >= 1;
    if (!isObject(value) || !limit(value.deliveryLimit) || !limit(value.testLimit)) return refuse("have a value Kiln can't read: auditLoops.");
    held.auditLoops = { deliveryLimit: value.deliveryLimit as number ?? DEFAULT_LOOP_LIMIT, testLimit: value.testLimit as number ?? DEFAULT_LOOP_LIMIT };
  }
  return { ok: true, path, revision, values: { ...structuredClone(SHIPPED_SETTINGS) as SavedSettings, ...held }, held };
}

/**
 * Saves values over the ones the file holds, whole and in one step. `check` runs first under the
 * lock, with the file as it is then; its refusal is returned and nothing is written.
 *
 *   saveSettingsDefaults(path, read => read.revision === revision ? undefined : "stale", { keepAwake: false })
 */
export function saveSettingsDefaults<Refused>(path: string, check: (read: SettingsDefaultsRead) => Refused | undefined, change: Partial<SavedSettings>): { refused: Refused } | { refused?: undefined; read: SettingsDefaultsRead } {
  return withSettingsLock(path, () => {
    const read = readSettingsDefaults(path);
    const refused = check(read);
    if (refused !== undefined) return { refused };
    writeDurableMetadata(path, { schemaVersion: SETTINGS_DEFAULTS_SCHEMA, ...(read.ok ? read.held : {}), ...change });
    return { read: readSettingsDefaults(path) };
  });
}

/** The start card's control over a file that can't be read: Kiln's own values take its place (AC-DEFAULTS-01). A newer Kiln's file is left alone. */
export function replaceSettingsDefaults(path: string): { ok: true } | { ok: false; reason: string } {
  const saved = saveSettingsDefaults(path, read => read.ok ? "Your saved settings can be read again. Nothing was replaced." : read.canReplace ? undefined : read.reason, structuredClone(SHIPPED_SETTINGS) as SavedSettings);
  return saved.refused === undefined ? { ok: true } : { ok: false, reason: saved.refused };
}
