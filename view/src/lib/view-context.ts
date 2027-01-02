// What every screen of one page shares: the page's config, the router, and the live connection's
// output and live-text feeds. Set once by App; components rendered on their own (tests) get none.

import { getContext, setContext } from "svelte";
import type { PageConfig } from "./api.js";
import type { Connection } from "./connection.svelte.js";
import { journalHoldsRun } from "../../../src/engine/run-state.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { DocumentPanel } from "./phase-summary.svelte.js";
import type { PlanSections } from "./plan-sections.svelte.js";
import type { RecoveryPages } from "./recovery-pages.svelte.js";
import type { Router } from "./router.svelte.js";

export interface ViewContext {
  config: PageConfig;
  router?: Router;
  connection?: Connection;
  /** The shown run's snapshot, for what holds its controls back. */
  shown?: () => Pick<Snapshot, "heldInstruction" | "storageFault" | "restartReviewCheckFailed"> | undefined;
  /** Which of the plan's sections are open, kept as the start, run and session pages take turns. */
  planSections?: PlanSections;
  /** Unsent replies and feedback on each stop, kept the same way. */
  recoveryPages?: RecoveryPages;
  /** Where a phase's whole document opens, over the page. */
  documentPanel?: DocumentPanel;
}

const KEY = Symbol("kiln-view");

export function setViewContext(context: ViewContext): void {
  setContext(KEY, context);
}

export function viewContext(): ViewContext {
  return getContext<ViewContext | undefined>(KEY) ?? { config: { token: "", base: "" } };
}

/**
 * What keeps a control that changes this run from being pressed: `held` while Kiln can't tell the
 * result of an instruction (Kiln Run It Again AC-HOLD-03) or couldn't save its own state, `on` then and also while the run couldn't
 * be read again after one was released. A session still working keeps its live controls through the
 * second, so those read `held`. Reading, copying and refreshing accounts are never kept back.
 *
 *   const lock = instructionLock();
 *   <button disabled={lock.on || !connected}>Save</button>
 */
export function instructionLock(): { readonly held: boolean; readonly on: boolean } {
  const { shown } = viewContext();
  return {
    get held() { const run = shown?.(); return !!run && journalHoldsRun(run); },
    get on() { const run = shown?.(); return !!run && (journalHoldsRun(run) || !!run.restartReviewCheckFailed); },
  };
}
