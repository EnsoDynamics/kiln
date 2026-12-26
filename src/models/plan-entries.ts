// A PRD's own choice for its preflight, its audits and its final pull request, made on the plan
// (Kiln Follow Your Run UI AC-PLAN-02; Kiln Accounts and Usage AC-MODELS-03; Kiln Preflight and
// Pull Request Models AC-SPLIT-01). The PRD's record holds each ahead of that row of its models. A
// save for this PRD only that names a row's first choice returns the work to the row; the page's
// save and `kiln model-defaults … --prd` both decide with these rules.

import type { ModelChoices } from "../state/records.js";
import { DEFAULTS_ROWS, ROW_NAMES, type DefaultsRow } from "./model-rows.js";
import type { SettingsChange } from "./settings-change.js";

/** The rows a PRD's record can hold a choice ahead of, each with its entry in the record. */
export const PLAN_ENTRIES = { preflight: "preflight", audits: "audits", pull_request: "pullRequest" } as const satisfies Partial<Record<DefaultsRow, keyof ModelChoices>>;
export type PlanEntryRow = keyof typeof PLAN_ENTRIES;

/**
 * The rows whose first choice a change names: a pick in the row's editor (which always sends its
 * position, changed or not), or Restore, which rewrites every row.
 *
 *   firstChoicesNamed({ rows: { audits: { first: { agentId: "codex", family: "sol" } } } })     // ["audits"]
 *   firstChoicesNamed({ rows: { audits: { fallback: { agentId: "codex", family: "sol" } } } })  // []
 */
export function firstChoicesNamed(change: SettingsChange): PlanEntryRow[] {
  return DEFAULTS_ROWS.filter((row): row is PlanEntryRow => row in PLAN_ENTRIES && (change.restore === true || change.rows?.[row]?.first !== undefined));
}

/**
 * Whether a PRD's record holds a choice ahead of the row: its own entry, or, on a record upgraded
 * from before the entry existed and holding none, the choice kept for the whole PRD. An entry of
 * "default" is the row's own choice, and stops a kept choice from applying.
 *
 *   planEntryHeld({ phases: {}, audits: "default", kept: opus }, "audits")  // false
 *   planEntryHeld({ phases: {}, kept: opus }, "audits")                     // true
 */
export function planEntryHeld(choices: Pick<ModelChoices, "audits" | "preflight" | "pullRequest" | "kept"> | undefined, row: PlanEntryRow): boolean {
  if (!choices) return false;
  const entry = choices[PLAN_ENTRIES[row]];
  return entry === undefined ? choices.kept !== undefined : entry !== "default";
}

/** The held choices a change gives up, none for a row the change leaves as it is because its work is over. */
export function entriesGivenUp(change: SettingsChange, choices: Parameters<typeof planEntryHeld>[0], fixed: Partial<Record<DefaultsRow, unknown>> = {}): PlanEntryRow[] {
  return firstChoicesNamed(change).filter(row => fixed[row] === undefined && planEntryHeld(choices, row));
}

/** "the Audits row", "the Audits and Preflight rows". */
export function planEntryRows(rows: readonly PlanEntryRow[]): string {
  const names = rows.map(row => ROW_NAMES[row]);
  return names.length > 1 ? `the ${names.slice(0, -1).join(", ")} and ${names.at(-1)} rows` : `the ${names[0]} row`;
}
