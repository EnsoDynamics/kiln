// The line at the top of the Models and Settings tabs (Kiln Follow Your Run UI AC-DEFAULTS-01):
// whether the tab is as every new PRD starts, this PRD's own, just saved as the person's defaults,
// or over. Model defaults has a line of its own (AC-MODELS-06; Kiln Accounts and Usage AC-VIEW-08).

import type { TabStanding } from "../../../src/engine/setting-rows.js";

const SAVED = {
  models: "Saved as your defaults. Every PRD that follows them uses them from the next thing it starts.",
  settings: "Saved as your defaults. Every new PRD starts with them, except where a row says otherwise.",
};

/** Whether "Saved as your defaults." still holds: nothing on the tab was changed since the press, nothing differs again, and the pull request isn't open (AC-DEFAULTS-01). */
export const stillSaved = (tab: Pick<TabStanding, "standing" | "canSave">, unchanged: boolean): boolean => unchanged && !tab.canSave && tab.standing !== "closed";

/**
 * What the line reads, and whether it has the green check of a choice that was saved.
 *
 *   tabLine("settings", { standing: "own", mergeStarted: false }, { justSaved: false, underway: true })
 *   // { text: "Saved for this PRD only.", done: true }
 */
export function tabLine(tab: "models" | "settings", standing: Pick<TabStanding, "standing" | "mergeStarted">, facts: { /** The person's own press just now. */ justSaved: boolean; underway: boolean }): { text: string; done: boolean } {
  if (facts.justSaved) return { text: SAVED[tab], done: true };
  switch (standing.standing) {
    case "defaults": return { text: "These are your defaults. A change saves right away, for this PRD only.", done: false };
    case "own": return { text: `Saved for this PRD only.${tab === "models" && facts.underway ? " Kiln uses it from the next thing it starts." : ""}`, done: true };
    case "closed": return { text: `What this PRD ran with.${standing.mergeStarted ? "" : " What the merge uses can still change."}`, done: false };
  }
}

/**
 * What Model defaults says at its top: whom the defaults reach, the PRD the page was opened from
 * among them or not, and after a change that it was saved, and where, until the next change.
 *
 *   defaultsLine("Customer returns", { own: false, justSaved: true }).text
 *   // "Saved as your defaults. Every PRD without choices of its own uses them from the next thing it starts. Customer returns is one of them."
 */
export function defaultsLine(prd: string, facts: { /** That PRD has choices of its own. */ own: boolean; justSaved: boolean }): { text: string; done: boolean } {
  const standing = facts.own ? `${prd} has choices of its own and keeps them.` : `${prd} is one of them.`;
  return facts.justSaved
    ? { text: `Saved as your defaults. Every PRD without choices of its own uses them from the next thing it starts. ${standing}`, done: true }
    : { text: `Every PRD without choices of its own uses these, from the next thing it starts. ${standing} A change saves right away.`, done: false };
}
