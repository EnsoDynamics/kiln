// One PRD's Settings tab (Kiln Follow Your Run UI AC-SETTINGS-01, AC-DEFAULTS-01 to 04; technical
// design "Settings" and "The Person's Defaults"): its rows as they stand now, the person's saved
// settings a PRD follows until it has its own, and the two buttons that save those or go back to
// them. The engine holds one, gives it the facts and applies what it decides.

import { createHash } from "node:crypto";
import { loopSettings, type AuditLoopSettings } from "../state/audit-loops.js";
import { stepsOffOf } from "../state/optional-steps.js";
import { phasesRunOf } from "../state/phases-run.js";
import type { PrdRecord, Settings } from "../state/records.js";
import { readSettingsDefaults, replaceSettingsDefaults, saveSettingsDefaults, SHIPPED_SETTINGS, type SavedSettings, type SettingsDefaultsRead } from "../state/settings-defaults.js";
import type { CommandResult, SettingsChange } from "./engine.js";
import { differentSettings, goBackChange, SAVABLE_ROWS, savableValue, savedChange, SETTING_ROW_NAMES, settingRows, settingsStanding, type SavableRowKey, type SettingMoments, type SettingRowKey, type SettingRowView, type SettingValues, type TabStanding } from "./setting-rows.js";

/** What the tab needs from the engine that holds the PRD's record. */
export interface SettingsTabHost {
  record: PrdRecord;
  /** The saved settings file. */
  path: string;
  moments(): SettingMoments;
  apply(change: SettingsChange, loops?: Partial<AuditLoopSettings>): Promise<CommandResult>;
  save(): void;
  changed(): void;
}

export interface SettingsTabView extends TabStanding {
  rows: SettingRowView[];
  /** Changes with the saved settings and with this PRD's own; a save or going back names the one its page showed. */
  revision: string;
  /** A finished run offers new phases, or they were accepted: the rows are about the run they start. */
  newPhases?: true;
  /** The audit limits a new PRD starts with. */
  newPrdLoops: AuditLoopSettings;
  /** The saved settings can't be read: why, whether the page can replace them with Kiln's, and whether they hold this PRD's start. */
  unreadable?: { path: string; reason: string; canReplace: boolean; holdsStart: boolean };
}

/** The PRD's settings as the rows read them. Allow early merges after Start is what is in force, or the change waiting for the next session. */
export function settingValues(record: Pick<PrdRecord, "settings" | "startedAt" | "developmentAuthorization" | "autoMergeNextRun">): SettingValues {
  const { settings, developmentAuthorization: authority } = record;
  return {
    waitAtEarlyReview: settings.waitAtEarlyReview !== false, autoMerge: settings.autoMerge === true, ...(record.autoMergeNextRun ? { autoMergeNextRun: true as const } : {}), phasesRun: phasesRunOf(settings.phasesRun), stepsOff: stepsOffOf(settings),
    earlyMerges: record.startedAt === undefined ? settings.developmentDeployments?.enabled === true : authority?.requested ? authority.requested.enabled : !!authority?.grants.length,
    auditLoops: loopSettings(settings), resumeAfterUsageLimit: settings.resumeAfterUsageLimit, keepAwake: settings.keepAwake,
  };
}

const LOOP_ROWS: readonly SavableRowKey[] = ["delivery_audit_loops", "test_audit_loops"];
/** The rows of the settings' own fields. */
const FIELD_ROWS: Partial<Record<keyof SettingsChange, SettingRowKey>> = {
  waitAtEarlyReview: "early_review", autoMerge: "pull_request", phasesRun: "phases_at_once", steps: "extra_steps", earlyMerges: "early_merges", developmentDeployments: "early_merges",
  resumeAfterUsageLimit: "resume_after_usage_limit", keepAwake: "keep_awake", workspaceFolder: "branch", worktreePath: "branch", featureBranch: "branch", baseBranch: "branch", bases: "branch",
};

/** The rows a change names, in the page's order. */
export function rowsNamed(change: SettingsChange, loops?: Partial<AuditLoopSettings>, steps?: object): SettingRowKey[] {
  const named = new Set<SettingRowKey>();
  for (const [field, value] of Object.entries(change)) { const row = FIELD_ROWS[field as keyof SettingsChange]; if (value !== undefined && row) named.add(row); }
  if (steps && Object.keys(steps).length) named.add("extra_steps");
  const limits = { ...change.auditLoops, ...loops };
  if (limits.deliveryLimit !== undefined) named.add("delivery_audit_loops");
  if (limits.testLimit !== undefined) named.add("test_audit_loops");
  return [...named];
}

/** What a new PRD starts with: the saved settings, or Kiln's own while they can't be read. */
const newPrdValues = (read: SettingsDefaultsRead): SavedSettings => read.ok ? read.values : structuredClone(SHIPPED_SETTINGS) as SavedSettings;

const followsSaved = (record: PrdRecord): boolean => record.startedAt === undefined && !record.ownSettings;

/**
 * Brings the record of a PRD that follows the saved settings up to them; an audit it skips stays
 * skipped, and any other record is left as it is. The tab does it to its own record, and `kiln
 * settings` to a copy of the saved one, so both say what the PRD would start with (AC-DEFAULTS-03).
 *
 *   followSavedSettings(record, readSettingsDefaults(settingsDefaultsPath(process.env)))
 */
export function followSavedSettings(record: PrdRecord, read: SettingsDefaultsRead): void {
  if (!followsSaved(record)) return;
  const values = newPrdValues(read);
  const settings: Settings = record.settings;
  const limits = loopSettings(settings);
  if (record.requirements) settings.waitAtEarlyReview = values.waitAtEarlyReview;
  if (values.phasesRun.choice === "in_parallel") settings.phasesRun = { max: values.phasesRun.atMost }; else delete settings.phasesRun;
  const next = { deliveryLimit: limits.deliveryLimit === 0 ? 0 : values.auditLoops.deliveryLimit, testLimit: limits.testLimit === 0 ? 0 : values.auditLoops.testLimit };
  settings.auditLoops = { ...limits, ...next };
  settings.resumeAfterUsageLimit = values.resumeAfterUsageLimit;
  settings.keepAwake = values.keepAwake;
}

export class SettingsTab {
  constructor(private readonly host: SettingsTabHost) {}

  private get record(): PrdRecord { return this.host.record; }
  read(): SettingsDefaultsRead { return readSettingsDefaults(this.host.path); }
  /** Whether the saved settings reach this PRD: it hasn't started and has none of its own (AC-DEFAULTS-01). */
  get follows(): boolean { return followsSaved(this.record); }

  /**
   * Brings a PRD that follows the saved settings up to them; an audit it skips stays skipped. The
   * tab reads them so at each draw, and Start once more, which fixes them in the record.
   */
  follow(): void { followSavedSettings(this.record, this.read()); }

  /** Why a PRD that follows the saved settings can't start: they can't be read, and a run must not start on settings the person didn't choose. */
  startHold(): string | undefined {
    if (!this.follows) return undefined;
    const read = this.read();
    return read.ok ? undefined : read.canReplace ? `${read.reason} Fix the file, or replace it with Kiln’s settings on this page, then start.` : read.reason;
  }

  rows(): SettingRowView[] { return settingRows(settingValues(this.record), this.host.moments()); }

  /** The first row a change names that can't change now, as the refusal every page and script gets (AC-SETTINGS-01). */
  refusal(named: readonly SettingRowKey[]): Extract<CommandResult, { ok: false }> | undefined {
    if (!named.length) return undefined;
    const row = this.rows().find(one => named.includes(one.key) && !one.canChange);
    return row && { ok: false, status: 409, code: "setting_fixed", reason: `${SETTING_ROW_NAMES[row.key]} can’t be changed now: ${row.reason}.` };
  }

  private different(read: SettingsDefaultsRead, values = settingValues(this.record), rows = this.rows()): SavableRowKey[] {
    return differentSettings(values, newPrdValues(read), rows, this.record.settingsChangedHere ?? []);
  }

  /** Notes the rows a change just set, before the caller saves: this PRD has settings of its own from the first one that can be saved. */
  note(named: readonly SettingRowKey[]): void {
    const keys = SAVABLE_ROWS.filter(key => named.includes(key));
    const read = this.read();
    // A change to a setting no default holds marks nothing, and is still a change made on this PRD (AC-DEFAULTS-03).
    if (!keys.length) return this.followAgain(read);
    const saved = newPrdValues(read);
    const values = settingValues(this.record);
    const kept = (key: SavableRowKey) => LOOP_ROWS.includes(key) && savableValue(values, key) === 0;
    const list = new Set(this.record.settingsChangedHere ?? []);
    for (const key of keys) if (kept(key) || savableValue(values, key) === savableValue(saved, key)) list.delete(key); else list.add(key);
    this.record.settingsChangedHere = SAVABLE_ROWS.filter(key => list.has(key));
    if (this.record.startedAt === undefined && keys.some(key => !kept(key))) this.record.ownSettings = true;
    this.followAgain(read);
  }

  /** Once nothing on the tab is different the PRD follows again: the mark and the list are cleared (AC-DEFAULTS-03). Not judged while the saved settings can't be read. */
  followAgain(read = this.read()): void {
    if (!read.ok || this.different(read).length) { if (!this.record.settingsChangedHere?.length) delete this.record.settingsChangedHere; return; }
    delete this.record.ownSettings;
    delete this.record.settingsChangedHere;
  }

  /**
   * Finishes a Save as my defaults that Kiln closed on between its two writes, as the record loads.
   * Saved settings changed any other way never end this PRD's own, even when they come to match them (AC-DEFAULTS-03).
   */
  finishCutOffSave(): void {
    const before = this.record.savingSettingsOver;
    if (before === undefined) return;
    delete this.record.savingSettingsOver;
    const read = this.read();
    if (read.revision !== before) this.followAgain(read);
  }

  view(): SettingsTabView {
    const read = this.read();
    const saved = newPrdValues(read);
    const values = settingValues(this.record);
    const moments = this.host.moments();
    const rows = settingRows(values, moments);
    const different = this.different(read, values, rows);
    const standing = settingsStanding(values, moments, different);
    // What the two buttons write turns on the file, this PRD's values and which of its rows count.
    const revision = createHash("sha256").update(JSON.stringify([read.revision, SAVABLE_ROWS.map(key => [savableValue(values, key), rows.find(row => row.key === key)?.canChange, different.includes(key)])])).digest("hex").slice(0, 16);
    return { ...standing, ...(read.ok ? {} : { canSave: false, canGoBack: false }), rows, revision, ...(moments.newPhases ? { newPhases: true as const } : {}), newPrdLoops: saved.auditLoops, ...(read.ok ? {} : { unreadable: { path: read.path, reason: read.reason, canReplace: read.canReplace, holdsStart: this.follows } }) };
  }

  /**
   * Save as my defaults and Go back to my defaults (AC-DEFAULTS-02): both for the tab the page
   * showed. A save writes the person's file first and this PRD's record second, and notes in the
   * record that it is about to: closed between the two, the mark and the list go when the record
   * next loads (`finishCutOffSave`).
   */
  async useDefaults(action: "save" | "go_back", revision: string): Promise<CommandResult> {
    const shown = this.view();
    const nothing = this.nothingToSave(shown);
    if (shown.unreadable) return nothing!;
    if (revision !== shown.revision) return STALE;
    if (nothing) return nothing;
    const read = this.read();
    const values = settingValues(this.record);
    if (action === "save") {
      this.record.savingSettingsOver = read.revision;
      this.host.save();
      let saved: ReturnType<typeof saveSettingsDefaults>;
      try { saved = saveSettingsDefaults(this.host.path, now => now.ok && now.revision === read.revision ? undefined : "stale", savedChange(values, newPrdValues(read), this.different(read, values, shown.rows))); }
      // A write that failed left nothing half done, so the record must not say one was cut off.
      catch (error) { delete this.record.savingSettingsOver; this.host.save(); throw error; }
      delete this.record.savingSettingsOver;
      if (saved.refused !== undefined) { this.host.save(); return STALE; }
    } else {
      const { auditLoops, phasesRun, ...rest } = goBackChange(values, newPrdValues(read), shown.rows);
      const back = await this.host.apply({ ...rest, ...(phasesRun ? { phasesRun: phasesRun.choice === "in_parallel" ? { choice: "in_parallel", atMost: phasesRun.atMost } : { choice: "one_at_a_time" } } : {}) }, shown.rows.some(row => LOOP_ROWS.includes(row.key as SavableRowKey) && row.canChange) ? auditLoops : undefined);
      if (!back.ok) return back;
    }
    delete this.record.settingsChangedHere;
    this.followAgain();
    this.host.save();
    this.host.changed();
    return { ok: true };
  }

  /** Why neither button has anything to do now, if it hasn't; `kiln settings` asks before it accepts one of them. */
  nothingToSave(shown: SettingsTabView = this.view()): Extract<CommandResult, { ok: false }> | undefined {
    const reason = shown.unreadable?.reason ?? (shown.canSave ? undefined : "Nothing here differs from your defaults.");
    return reason === undefined ? undefined : { ok: false, status: 409, code: "nothing_to_save", reason };
  }

  /** The start card's control over saved settings that can't be read: Kiln's own values take their place (AC-DEFAULTS-01). */
  replaceUnreadable(): CommandResult {
    const replaced = replaceSettingsDefaults(this.host.path);
    if (!replaced.ok) return { ok: false, status: 409, reason: replaced.reason };
    this.host.changed();
    return { ok: true };
  }
}

const STALE: CommandResult = { ok: false, status: 409, code: "stale_revision", reason: "Your defaults or this PRD’s settings changed since this page was drawn. They are shown as they are now; press it again if you still want to." };
