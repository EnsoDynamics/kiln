// The current phase's card during Test & commit (Kiln Phase Progress Steps PRD, mockup 1): the
// fourth step's name, its line on Phase detail, and the command running now with how long it has
// run (Kiln Follow Your Run UI AC-NOW-01). Which call is open, and when Test & commit starts,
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
/** What the card says is happening, with `running` open since then, or no command open. */
const doing = (running?: { target: string; since: string }, connected = true) => text(/<div class="act[^"]*" data-doing[\s\S]*?<\/div>/.exec(strip(renderPage({ snapshot: atTestAndCommit(), facts: { work: { "2b": { agentId: "claude_code", stage: "running", activity: { lastActions: [], ...(running ? { running: { verb: "Run", ...running } } : {}) } } } }, connected, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body))![0]);

const GATE = "npm run build && vitest run --config vitest.integration.config.mts --reporter=dot";
const minutesBefore = (minutes: number) => new Date(RUNNING_NOW - minutes * 60_000).toISOString();

/** Phase 2b 40 minutes into the full suite, after test hardening's commit. */
function atTestAndCommit(): Snapshot {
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
  return snapshot;
}

describe("the current phase's card at Test & commit", () => {
  it("names the fourth step Test & commit and says how long its command has run (AC-PROG-01; Kiln Follow Your Run UI AC-NOW-01)", () => {
    expect(text(strip(renderPage({ snapshot: atTestAndCommit(), now: RUNNING_NOW }).body))).toContain("Build Deliverable review Test hardening Test & commit Refactor pass Push");
    expect(doing({ target: GATE, since: minutesBefore(40) })).toBe(`Now Run ${GATE} 40m 0s`);
    expect(doing({ target: GATE, since: minutesBefore(65) })).toBe(`Now Run ${GATE} 1h 5m`);
    expect(doing({ target: GATE, since: new Date(RUNNING_NOW - 9_000).toISOString() })).toBe(`Now Run ${GATE} 9s`);
  });

  it("says Thinking with no command open, and Last once the view has lost Kiln", () => {
    expect(doing()).toBe("Now Thinking");
    expect(doing({ target: GATE, since: minutesBefore(40) }, false)).toBe(`Last Run ${GATE} 40m 0s`);
  });
});

describe("Test & commit on Phase detail's Progress", () => {
  const progress = (steps: Snapshot["current"] extends infer C ? NonNullable<C> extends { steps: infer S } ? S : never : never) =>
    text(strip(render(ProgressSteps, { props: { steps, live: true, now: RUNNING_NOW } }).body));

  it("says what starts it, and that the full suite runs first, until it starts (AC-PROG-01)", () => {
    expect(progress(runningSnapshot().current!.steps)).toContain("Test & commit Starts at the session’s first git commit after test hardening. The full test suite runs first, so it can take a while.");
  });

  it("says what Kiln saw once it has started, naming the call it saw", () => {
    expect(progress(atTestAndCommit().current!.steps)).toContain("Test & commit 11:06 AM git commit after test hardening seen (Bash call)");
  });
});
