// What the pages say of the launches Kiln made again by itself (Kiln Run It Again AC-RETRY-02,
// AC-RETRY-03; mockup 7): a row for each earlier launch among the session's facts, and the line on
// the card of the stop its last launch left, for a phase, any other step and final delivery.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { LaunchFailure } from "../../../src/engine/stopped-phase.js";
import { finalDeliveryNeedsYouSnapshot, needsYouMessageSnapshot, pausedHoldSnapshot, RUNNING_NOW, runningSnapshot, stoppedAuditSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { cardsOf, text } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const card = (snapshot: Snapshot) => cardsOf(renderPage({ snapshot, now: RUNNING_NOW }).body);
const stopped = (snapshot: Snapshot, launchFailure: LaunchFailure, more: Record<string, unknown> = {}) => {
  Object.assign(snapshot.needsYou!, { launchFailure, ...more });
  return text(card(snapshot));
};
const FOUND = "Kiln ended Claude Code before sending it anything: Process identity lookup failed: it took longer than 5 seconds";
const failure = (launches: number): LaunchFailure => ({ ran: "claude", folder: "/w", sentence: "Kiln ran `claude` in the worktree, and it stopped before beginning a conversation.", error: FOUND, at: "2026-10-17T15:44:00Z", launches });
const TRIED = "Kiln tried again by itself: 3 launches ended before they began.";
const testFixes = () => {
  const batch = stoppedAuditSnapshot({ kind: "test_audit" });
  delete batch.needsYou!.audit;
  batch.activities!.at(-1)!.continuationIndex = 2;
  return batch;
};

describe("the session's facts on its own page", () => {
  it("list each launch that ended before the session began, in order, and none for a session that began at once", () => {
    const snapshot = runningSnapshot();
    snapshot.current!.earlierLaunches = [{ at: "2026-10-17T15:04:00Z", found: FOUND }, { at: "2026-10-17T15:05:00Z", found: "Claude Code ended before Kiln sent it anything." }];
    const page = (shown: Snapshot) => text(renderSession({ snapshot: shown, phaseId: "2b", now: RUNNING_NOW }).body);
    expect(page(snapshot)).toContain(`Earlier launch Ended before it began, 11:04 AM. Kiln started the session again. ${FOUND} Earlier launch Ended before it began, 11:05 AM. Kiln started the session again. Claude Code ended before Kiln sent it anything.`);
    expect(page(runningSnapshot())).not.toContain("Earlier launch");
  });
});

describe("a stopped batch of test fixes", () => {
  it("keeps the card other stopped work has, with nothing of a stopped audit's (Kiln Run It Again AC-PAGE-01, SCOPE-001)", () => {
    const batch = card(testFixes());
    expect(text(batch)).toContain("Check again");
    for (const gone of ["data-run-audit-again", "Have Kiln run the audit again"]) expect(batch).not.toContain(gone);
    // The test audit itself is run again by Kiln, on the same card.
    expect(card(stoppedAuditSnapshot({ kind: "test_audit" }))).toContain("data-run-audit-again");
  });
});

describe("the stop after the last launch", () => {
  it("says that Kiln tried again and how many launches ended, once, on every kind of step's card (AC-RETRY-03)", () => {
    const cards = [
      stopped(testFixes(), failure(3)),
      stopped(needsYouMessageSnapshot(), failure(3), { case: "could_not_start", startAgain: { available: true }, resumeOffered: false }),
      stopped(finalDeliveryNeedsYouSnapshot(), failure(3)),
    ];
    for (const words of cards) { expect(words).toContain(FOUND); expect(words.split(TRIED)).toHaveLength(2); }
  });
  it("leaves a step held by Pause now its own card", () => {
    const words = stopped(pausedHoldSnapshot(), failure(3));
    expect(words).toContain("Resume phase 2b");
  });
  it("says nothing of trying again when there was one launch", () => {
    const words = stopped(finalDeliveryNeedsYouSnapshot(), failure(1));
    expect(words).toContain(FOUND);
    expect(words).not.toContain("tried again by itself");
  });
});
