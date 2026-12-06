// Native parent model contracts observed on macOS. The two Opus window sizes share
// the same hook model ID, so neither the badge nor that flat ID suffices.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { cursorChoice, cursorKey, parseCursorSpec } from "../models/cursor-choice.js";

export function cursorParent(spec: string | undefined) {
  const selected = spec && parseCursorSpec(spec);
  if (!selected) return;
  // Composer 2.5, standard speed, qualified 2026-11-30 UTC (MODEL-001). Its hook names the
  // preset: composer-2.5 here, composer-2.5-fast for the fast preset, which is not qualified.
  if (selected.model === "composer-2.5") {
    if (cursorKey(selected) !== cursorKey({ ...selected, parameters: { fast: false } })) return;
    return { selected, hookModel: "composer-2.5", spec: "composer-2.5[fast=false]" };
  }
  if (selected.model !== "claude-opus-4-8") return;
  const { context } = selected.parameters;
  if (context !== "300k" && context !== "1m") return;
  // The catalog offered an explicit fast=false until 2026-11-30 UTC and has since dropped
  // that parameter for this model. A saved choice launches with the parameters it names.
  const fast = Object.hasOwn(selected.parameters, "fast");
  const parameters = { thinking: true, context, effort: "high", ...(fast ? { fast: false } : {}) };
  if (cursorKey(selected) !== cursorKey({ ...selected, parameters })) return;
  return { selected, hookModel: "claude-opus-4-8-thinking-high", spec: `claude-opus-4-8[thinking=true,context=${context},effort=high${fast ? ",fast=false" : ""}]` };
}

export function checkCursorParent(profile: string, spec: string, event: CursorHook, roots: string[]): void {
  const parent = cursorParent(spec);
  if (!parent || event.model !== parent.hookModel) throw new Error("Cursor did not select the qualified parent model. Press Refresh in the Accounts card and review the selection.");
  const reported = event.workspace_roots;
  // The native hook reports the primary workspace. The controller supplies every
  // additional root directly in argv. Reject any unexpected reported root.
  const allowed = roots.map(root => realpathSync(root));
  if (!Array.isArray(reported) || !reported.length || !reported.every(r => typeof r === "string" && allowed.includes(realpathSync(r))) || !reported.some(r => realpathSync(r) === allowed[0])) throw new Error("Cursor reported different workspace roots. Inspect the assigned worktrees.");
  const { selectedModel } = JSON.parse(readFileSync(join(profile, "cli-config.json"), "utf8"));
  if (!Array.isArray(selectedModel?.parameters)) throw new Error("Cursor did not report the selected parameters.");
  const pairs: [string, string | boolean][] = selectedModel.parameters.map(({ id, value }: { id: string; value: string }) => [id, value === "true" ? true : value === "false" ? false : value]);
  const actual = cursorChoice({ agentId: "cursor", model: selectedModel.modelId, parameters: Object.fromEntries(pairs) });
  if (!actual || pairs.length !== Object.keys(actual.parameters).length || cursorKey(actual) !== cursorKey(parent.selected)) throw new Error("Cursor's effective parameters differ from the saved choice. Press Refresh in the Accounts card and review the selection.");
}

/** Resume only rejects a positively reported substitution. Older CLIs omit some or all fields. */
export function checkReportedCursorModel(parent: NonNullable<ReturnType<typeof cursorParent>>, event: CursorHook): boolean {
  if (event.model && event.model !== parent.hookModel && event.model !== parent.selected.model || event.model_id && event.model_id !== parent.selected.model) throw new Error("Cursor reported a different parent model.");
  const reported = new Set<string>();
  for (const pair of Array.isArray(event.model_params) ? event.model_params : []) {
    if (!pair || typeof pair.id !== "string" || pair.value === undefined || pair.value === null) continue;
    if (String(parent.selected.parameters[pair.id]) !== String(pair.value)) throw new Error("Cursor reported a different " + pair.id + " setting for the parent model.");
    reported.add(pair.id);
  }
  return !!(event.model || event.model_id) && Object.keys(parent.selected.parameters).every(id => reported.has(id));
}

export interface CursorHook {
  hook_event_name: string;
  conversation_id: string;
  generation_id: string;
  cursor_version?: string;
  model?: string;
  model_id?: string;
  model_params?: { id: string; value: string | boolean }[];
  workspace_roots?: string[];
  prompt?: string;
  attachments?: unknown[];
  text?: string;
  tool_name?: string;
  tool_use_id?: string;
  tool_input?: Record<string, unknown>;
  cwd?: string;
  tool_output?: string;
  failure_type?: string;
  is_interrupt?: boolean;
  error_message?: string;
  status?: string;
  transcript_path?: string;
}
