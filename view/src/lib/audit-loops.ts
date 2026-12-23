// The audit loop limits a page reads outside the Settings tab (Kiln Deliver When Audit Loops Run Out
// technical design, "Settings"). The status line's wording lives in the names module
// (src/audit/audit-names.ts), and the Settings tab's rows in ./settings-tab.ts.

import type { Snapshot } from "../../../src/engine/snapshot.js";
import { defaultLoopSettings, type AuditLoopSettings } from "../../../src/state/audit-loops.js";

export { LOOP_STOP_LINE } from "../../../src/state/audit-loops.js";

/** The settings a snapshot shows: the snapshot's, or the defaults before it carries any. */
export const shownLoopSettings = (snapshot: Snapshot): AuditLoopSettings => snapshot.auditLoops?.settings ?? defaultLoopSettings();
