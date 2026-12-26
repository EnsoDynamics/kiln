// The line at the top of the Models and Settings tabs (Kiln Follow Your Run UI AC-DEFAULTS-01):
// whether the tab is as every new PRD starts, this PRD's own, just saved as the person's defaults,
// or over.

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
