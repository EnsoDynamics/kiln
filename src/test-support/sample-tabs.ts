// The Settings and Models tabs of a sample snapshot (Kiln Follow Your Run UI AC-SETTINGS-01,
// AC-MODELS-01), made by the functions the engine draws the real ones with, so a fixture shows the
// rows, reasons and starts a person would see.

import type { ModelEntry } from "../account/model-list.js";
import { modelsTable, type ModelsTableView, type ModelsTabView } from "../engine/models-tab.js";
import { settingRows, settingsStanding, differentSettings, type SettingMoments, type SettingValues } from "../engine/setting-rows.js";
import type { Snapshot } from "../engine/snapshot.js";
import { shippedDefaults, type ModelDefaults } from "../models/model-defaults.js";
import { agentFamilies, rowStarts, settingsValuesView } from "../models/model-defaults-edit.js";
import { namedProviders } from "../models/model-differences.js";
import type { DefaultsRow } from "../models/model-rows.js";
import type { ModelList } from "../models/resolver.js";
import type { AgentId } from "../state/agent-ids.js";
import { SHIPPED_SETTINGS } from "../state/settings-defaults.js";

const model = (value: string, displayName: string, efforts = ["low", "medium", "high", "xhigh", "max"]): ModelEntry => ({ value, resolvedModel: value, displayName, description: "", supportsEffort: true, supportedEffortLevels: efforts as ModelEntry["supportedEffortLevels"], supportsAutoMode: true });
/** Claude Code and Codex, as the samples' accounts offer them. */
export const SAMPLE_LISTS: Partial<Record<AgentId, ModelList>> = {
  claude_code: { installed: true, models: [model("fable", "Fable 5.1"), model("opus", "Opus 5.5"), model("sonnet", "Sonnet 5.5")] },
  codex: { installed: true, models: [model("gpt-6.1-astra", "GPT-6.1 Astra", ["low", "medium", "high", "xhigh"]), model("gpt-6.1-sol", "GPT-6.1 Sol", ["low", "medium", "high", "xhigh"])] },
};

/** Before a run from finished documents, with Kiln's own settings; `moments` and `values` say what is different. */
export function sampleSettingsRows(moments: Partial<SettingMoments> = {}, values: Partial<SettingValues> = {}, change: Partial<Snapshot["settingsRows"]> = {}): Snapshot["settingsRows"] {
  const now: SettingMoments = { requirements: { before: true }, runStarted: false, buildOver: false, pullRequestOpen: false, mergeStarted: false, merged: false, loopFloor: { delivery: 0, test: 0 }, ...moments };
  const saved = SHIPPED_SETTINGS;
  const held: SettingValues = { waitAtEarlyReview: true, autoMerge: false, phasesRun: { choice: "one_at_a_time" }, stepsOff: [], earlyMerges: false, auditLoops: { deliveryLimit: 4, testLimit: 4 }, resumeAfterUsageLimit: true, keepAwake: true, ...values };
  const rows = settingRows(held, now);
  return { ...settingsStanding(held, now, differentSettings(held, saved, rows, [])), rows, revision: "sample-settings", newPrdLoops: { deliveryLimit: 4, testLimit: 4 }, mergeBranches: [{ label: "acme-shop", target: { repository: "github.com/acme/acme-shop", baseBranch: "develop" }, covered: false, setUp: now.runStarted }], ...change };
}

/** Kiln's own models with nothing over; `over` closes rows with what they say, and `settings` changes the choices. */
export function sampleModelsTab(options: { over?: Partial<Record<DefaultsRow, string>>; settings?: (defaults: ModelDefaults) => void; change?: Partial<ModelsTabView> } = {}): ModelsTabView {
  const defaults = shippedDefaults();
  options.settings?.(defaults);
  const table: ModelsTableView = modelsTable(settingsValuesView(defaults, SAMPLE_LISTS, true, undefined), namedProviders(defaults));
  for (const [row, reason] of Object.entries(options.over ?? {}) as [DefaultsRow, string][]) Object.assign(table.rows[row], { canChange: false, reason });
  return {
    standing: "defaults", mergeStarted: false, canSave: false, canGoBack: false, revision: "sample-models", table, starts: rowStarts(SAMPLE_LISTS),
    agents: (["claude_code", "codex"] as const).map(agentId => agentFamilies({ agentId, installed: true }, SAMPLE_LISTS)), ...options.change,
  };
}
