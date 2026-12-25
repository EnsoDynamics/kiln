// What the pages say of the launches Kiln made again by itself (Kiln Run It Again AC-RETRY-02,
// AC-RETRY-03; mockup 7): a row for each earlier launch on the Session card, and the line under
// What Kiln found on the stop its last launch left, on a phase's page and on final delivery's.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { LaunchFailure } from "../../../src/engine/stopped-phase.js";
import { finalDeliveryNeedsYouSnapshot, needsYouMessageSnapshot, pausedHoldSnapshot, RUNNING_NOW, runningSnapshot, stoppedAuditSnapshot } from "../../../src/test-support/sample-snapshots.js";
import NeedsYou from "./NeedsYou.svelte";
import PausedHold from "./PausedHold.svelte";
import PhaseDetail from "./PhaseDetail.svelte";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => strip(markup).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const props = { connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW };
const stopped = (snapshot: Snapshot, launchFailure: LaunchFailure, more: Record<string, unknown> = {}) => {
  Object.assign(snapshot.needsYou!, { launchFailure, ...more });
  return text(render(NeedsYou, { props: { snapshot, ...props } }).body);
};
const FOUND = "Kiln ended Claude Code before sending it anything: Process identity lookup failed: it took longer than 5 seconds";
const failure = (launches: number): LaunchFailure => ({ ran: "claude", folder: "/w", sentence: "Kiln ran `claude` in the worktree, and it stopped before beginning a conversation.", error: FOUND, at: "2026-10-17T15:44:00Z", launches });
const TRIED = "Kiln tried again by itself: 3 launches ended before they began.";

describe("the Session card in a step's details", () => {
  it("lists each launch that ended before the session began, in order, and none for a session that began at once", () => {
    const snapshot = runningSnapshot();
    snapshot.current!.earlierLaunches = [{ at: "2026-10-17T15:04:00Z", found: FOUND }, { at: "2026-10-17T15:05:00Z", found: "Claude Code ended before Kiln sent it anything." }];
    const page = text(render(PhaseDetail, { props: { snapshot, phaseId: "2b", ...props } }).body);
    expect(page).toContain(`Earlier launch Ended before it began, 11:04 AM. Kiln started the session again. ${FOUND} Earlier launch Ended before it began, 11:05 AM. Kiln started the session again. Claude Code ended before Kiln sent it anything.`);
    expect(text(render(PhaseDetail, { props: { snapshot: runningSnapshot(), phaseId: "2b", ...props } }).body)).not.toContain("Earlier launch");
  });
});

describe("a stopped batch of test fixes", () => {
  it("keeps the page it has today: Pick it up yourself, and Check again as its main button (Kiln Run It Again AC-PAGE-01, SCOPE-001)", () => {
    const solid = /<button[^>]*class="[^"]*\bbutton solid\b[^"]*"[^>]*>(?:(?!<\/button>)[\s\S])*Check again/;
    const page = (snapshot: Snapshot) => strip(render(NeedsYou, { props: { snapshot, ...props } }).body);
    const batch = stoppedAuditSnapshot({ kind: "test_audit" }); delete batch.needsYou!.audit;
    batch.activities!.at(-1)!.continuationIndex = 2;
    expect(text(page(batch))).toContain("Pick it up yourself"); expect(page(batch)).toMatch(solid);
    for (const gone of ["data-stopped-audit", "Have Kiln run the audit again", "Or run it yourself in a terminal"]) expect(page(batch)).not.toContain(gone);
    // The test audit's own page has neither.
    const audit = page(stoppedAuditSnapshot({ kind: "test_audit" }));
    expect(text(audit)).not.toContain("Pick it up yourself"); expect(audit).not.toMatch(solid);
  });
});

describe("the stop after the last launch", () => {
  it("says it on the page of a batch of test fixes (AC-RETRY-03)", () => {
    const batch = stoppedAuditSnapshot({ kind: "test_audit" }); delete batch.needsYou!.audit;
    batch.activities!.at(-1)!.continuationIndex = 2;
    const page = stopped(batch, failure(3));
    expect(page).toMatch(new RegExp(`What Kiln found .*${FOUND} ${TRIED}`)); expect(page.split(TRIED)).toHaveLength(2);
  });
  it("says under What Kiln found that Kiln tried again and how many launches ended, on a phase's page and on every other step's", () => {
    const pages = [
      stopped(needsYouMessageSnapshot(), failure(3), { phaseId: "req-draft", case: "could_not_start", startAgain: { available: true }, resumeOffered: false }),
      stopped(needsYouMessageSnapshot(), failure(3), { case: "could_not_start", startAgain: { available: true }, resumeOffered: false }),
      stopped(finalDeliveryNeedsYouSnapshot(), failure(3)),
    ];
    for (const page of pages) expect(page).toMatch(new RegExp(`What Kiln found .*${FOUND} ${TRIED}`));
    for (const page of pages) expect(page.split(TRIED)).toHaveLength(2);
  });
  it("says it above the choices of a step held by Pause now, which keeps its page", () => {
    const held = (snapshot: Snapshot) => {
      Object.assign(snapshot.needsYou!, { launchFailure: failure(3) });
      return text(render(PausedHold, { props: { snapshot, now: RUNNING_NOW, page: { key: "2b", draft: "", choice: false, unsent: false } } }).body);
    };
    expect(held(pausedHoldSnapshot())).toMatch(new RegExp(`What Kiln found .*${FOUND} ${TRIED}.*Let Kiln carry on`));
  });
  it("says nothing of trying again when there was one launch", () => {
    const page = stopped(finalDeliveryNeedsYouSnapshot(), failure(1));
    expect(page).toContain(FOUND);
    expect(page).not.toContain("tried again by itself");
  });
});
