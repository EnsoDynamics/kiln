// The rows of the Models and Settings tabs as Kiln publishes them, for checking that they are the
// same at every kind of start and at every point of a run (Kiln Follow Your Run UI AC-SAME-01).

import type { Snapshot } from "../engine/snapshot.js";

/** The kinds of work the Models tab has, and the Settings tab's rows in order with what each offers; not what is chosen, or whether it can still change. */
export function tabRows(snapshot: Snapshot): string[] {
  return [...Object.keys(snapshot.modelsTab.table?.rows ?? {}).sort().map(row => `models ${row}`), ...snapshot.settingsRows.rows.map(row => `settings ${row.key} ${JSON.stringify(row.choices ?? [])}`)];
}
