// The current phase's card during Test & commit (Kiln Phase Progress Steps PRD, mockup 1): the
// fourth step's name, its line on Phase detail, and the "Running for" line a tool call gets once
// the session has waited on it for a minute. Which call is open, and when Test & commit starts,
// is proved on the reader in session-output.test.ts.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import ProgressSteps from "../components/ProgressSteps.svelte";
import { renderPage } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const running = (snapshot: Snapshot, connected = true) => strip(renderPage({ snapshot, connected, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);

const GATE = "Bash npm run build && vitest run --config vitest.integration.config.mts --reporter=dot";
const minutesBefore = (minutes: number) => new Date(RUNNING_NOW - minutes * 60_000).toISOString();

/** Phase 2b 40 minutes into the full suite, after test hardening's commit. */
function atTestAndCommit(runningToolCall?: { text: string; since: string }): Snapshot {
  const snapshot = runningSnapshot();
  const current = snapshot.current!;
  current.steps = [
    { name: "Build", state: "finished", startedAt: "2026-10-17T13:00:00Z" },
    { name: "Deliverable review", state: "finished", startedAt: "2026-10-17T14:00:00Z" },
    { name: "Test hardening", state: "finished", startedAt: "2026-10-17T14:30:00Z" },
    { name: "Test & commit", state: "current", startedAt: minutesBefore(41) },
    { name: "Refactor pass", state: "unreached" },
    { name: "Push", state: "unreached" },
  ];
  current.seenInSession = { text: "git commit after test hardening seen", at: minutesBefore(41) };
  delete current.reviewerWorking;
  if (runningToolCall) current.runningToolCall = runningToolCall;
  return snapshot;
}

describe("the current phase's card at Test & commit", () => {
  it("names the fourth step Test & commit and says how long the session has waited on its tool call (AC-PROG-01, AC-PROG-02)", () => {
    const page = text(running(atTestAndCommit({ text: GATE, since: minutesBefore(40) })));
    expect(page).toContain("Build Deliverable review Test hardening Test & commit Refactor pass Push");
    expect(page).toContain("Seen in the session: git commit after test hardening seen · 41 min ago");
    expect(page).toContain(`Running for 40 min: ${GATE}`);
    expect(page.indexOf("Seen in the session")).toBeLessThan(page.indexOf("Running for"));
  });

  it("counts past an hour in the card's own form", () => {
    expect(text(running(atTestAndCommit({ text: GATE, since: minutesBefore(65) })))).toContain(`Running for 1h 5m: ${GATE}`);
  });

  it("shows no Running line for a call under a minute old, with no call open, or once the view has lost Kiln", () => {
    expect(running(atTestAndCommit({ text: GATE, since: new Date(RUNNING_NOW - 59_000).toISOString() }))).not.toContain("Running for");
    expect(running(atTestAndCommit())).not.toContain("Running for");
    expect(running(atTestAndCommit({ text: GATE, since: minutesBefore(40) }), false)).not.toContain("Running for");
  });
});

describe("Test & commit on Phase detail's Progress", () => {
  const progress = (steps: Snapshot["current"] extends infer C ? NonNullable<C> extends { steps: infer S } ? S : never : never) =>
    text(strip(render(ProgressSteps, { props: { steps, live: true, now: RUNNING_NOW } }).body));

  it("says what starts it, and that the full suite runs first, until it starts (AC-PROG-01)", () => {
    expect(progress(runningSnapshot().current!.steps)).toContain("Test & commit Starts at the session’s first git commit after test hardening. The full test suite runs first, so it can take a while.");
  });

  it("says what Kiln saw once it has started, with Bash call on the right", () => {
    expect(progress(atTestAndCommit().current!.steps)).toContain("Test & commit git commit after test hardening seen 11:06 Bash call");
  });
});
