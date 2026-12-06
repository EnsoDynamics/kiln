// The Audits row and a PRD's own choice for its audits (Kiln Accounts and Usage AC-MODELS-03;
// "Model Defaults", the audits' choice in the PRD's record). A PRD's record can hold a choice for
// the audits that overrides the Audits row for that PRD alone. A save for this PRD only that
// names the row's first position returns the audits to the row; the page's save and
// `kiln model-defaults … --prd` both decide with these two rules.

import type { ModelChoices } from "../state/records.js";
import type { SettingsChange } from "./settings-change.js";

/**
 * Whether a change names the Audits row's first position: its editor's Done (which always sends
 * its position, changed or not), a swap that moves an agent into it, or Restore, which rewrites
 * every position.
 *
 *   namesAuditsFirstChoice({ rows: { audits: { first: { agentId: "codex", family: "sol" } } } })  // true
 *   namesAuditsFirstChoice({ rows: { audits: { fallback: { agentId: "codex", family: "sol" } } } })  // false
 */
export function namesAuditsFirstChoice(change: SettingsChange): boolean {
  return change.restore === true || change.rows?.audits?.first !== undefined;
}

/**
 * Whether a PRD's record holds a choice for the audits: its audits entry, or, on a record upgraded
 * from before the entry existed and holding none, the choice kept for the whole PRD. An entry of
 * "default" is the row's own choice, and stops a kept choice from applying.
 *
 *   holdsAuditsChoice({ phases: {}, audits: "default", kept: opus })  // false
 *   holdsAuditsChoice({ phases: {}, kept: opus })                     // true
 */
export function holdsAuditsChoice(choices: Pick<ModelChoices, "audits" | "kept"> | undefined): boolean {
  if (!choices) return false;
  return choices.audits === undefined ? choices.kept !== undefined : choices.audits !== "default";
}
