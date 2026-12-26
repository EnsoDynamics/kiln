// Renders a PRD's own pages to HTML for the component tests, the way App chooses them: the start page
// or the run page by the snapshot's state, and a session's page.

import { render } from "svelte/server";
import { withRunView, type RunFacts } from "../../../src/engine/run-view.js";
import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
import { withSampleWork } from "../../../src/test-support/sample-work-facts.js";
import type { PageConfig } from "../lib/api.js";
import type { Connection } from "../lib/connection.svelte.js";
import type { PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
import { RecoveryPages } from "../lib/recovery-pages.svelte.js";
import RunPage from "../screens/RunPage.svelte";
import SessionPage from "../screens/SessionPage.svelte";
import StartPage from "../screens/StartPage.svelte";
import PageHost from "./PageHost.svelte";

export interface PageProps {
  snapshot: Snapshot;
  connected?: boolean;
  now?: number;
  lastSeenAt?: number | undefined;
  config?: PageConfig;
  /** What the bar and the plan need beside the snapshot (`runFacts`). */
  facts?: RunFacts;
  /** What a person has typed and been told on the stop shown. */
  page?: PhaseRecoveryPage;
}

// Clocks stop at the last moment Kiln was seen, as App has them.
function draw(component: typeof RunPage | typeof StartPage | typeof SessionPage, { snapshot, connected = true, now = Date.now(), lastSeenAt, config = { token: "", base: "" }, facts, page }: PageProps, rest: Record<string, unknown> = {}): { body: string } {
  const recoveryPages = new RecoveryPages();
  if (page) recoveryPages.of = () => page;
  const context = { config, recoveryPages, connection: { connected } as unknown as Connection };
  return render(PageHost, { props: { component, context, page: { snapshot: withRunView(structuredClone(snapshot), withSampleWork(snapshot, facts)), connected, now: connected ? now : lastSeenAt ?? now, lastSeenAt, config, ...rest } } });
}

/**
 * The PRD's page. Every tab's contents are in it, and only the open one's isn't `hidden`.
 *
 *   renderPage({ snapshot: runningSnapshot(), now: RUNNING_NOW }).body
 */
export function renderPage(props: PageProps): { body: string } {
  return draw(withRunView(structuredClone(props.snapshot), props.facts).page === "start" ? StartPage : RunPage, props);
}

/** A session's own page. */
export const renderSession = ({ phaseId, execution, session, progress, ...props }: PageProps & { phaseId: string; execution?: string; session?: string; progress?: PhaseInProgressView | undefined }): { body: string } => draw(SessionPage, props, { phaseId, execution, session, progress });
