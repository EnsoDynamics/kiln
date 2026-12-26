// The audit loop displays rendered to HTML (docs/changes/kiln-deliver-when-audit-loops-run-out/
// mockups/kiln-deliver-when-audit-loops-run-out.html): the two limits on the Settings tab
// (AC-CHOICE-01, AC-CHOICE-02), no loop stop page and a stored 1.3.0 loop stop's
// one line (AC-STOP-04), and the status line's position and the audit rows' loop labels (AC-STOP-05).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { closingAuditsSnapshot, documentsFoundSnapshot, runningSnapshot, RUNNING_NOW, storedLoopStopSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import { cardsOf, headerOf, planRow, settingRow, tabOf } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const config = { token: "t", base: "/customer-returns" };
const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const documentsFound = (snapshot: Snapshot) => strip(renderPage({ snapshot, config, connected: true }).body);
const needsYou = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW }).body);
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body);
const detail = (snapshot: Snapshot, phaseId: string) => strip(renderSession({ snapshot, phaseId, connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body);
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(match => text(match[1]!));
const header = headerOf;

describe("the audits' two limits on the Settings tab (AC-CHOICE-01; Kiln Follow Your Run UI AC-SETTINGS-01, AC-KEEP-01)", () => {
  it("shows Max delivery audit loops and Max test audit loops at 4 before Start, each saying what a loop does, and nothing else", () => {
    const page = documentsFound(documentsFoundSnapshot());
    expect(text(settingRow(page, "delivery_audit_loops"))).toMatch(/^Max delivery audit loops Each loop finds anything not fully built, then builds it − 4 \+$/);
    expect(text(settingRow(page, "test_audit_loops"))).toMatch(/^Max test audit loops Each loop finds weak or missing tests, then fixes them − 4 \+$/);
    // The third setting Kiln 1.3.0 released, and its acceptance sentence, are gone.
    expect(text(tabOf(page, "settings"))).not.toMatch(/After the last test audit loop|\baccept\b|Weak rows/i);
  });

  it("offers an icon beside each limit for what a loop and the limit are, on Documents found and during a run (Kiln Planned Test Fix Batches AC-MAX-02)", () => {
    for (const page of [documentsFound(documentsFoundSnapshot()), running(runningSnapshot())]) {
      expect(settingRow(page, "delivery_audit_loops")).toContain('aria-label="What a delivery audit loop is"');
      expect(settingRow(page, "test_audit_loops")).toContain('aria-label="What a test audit loop is"');
    }
  });
});

describe("a limit changed during a run (AC-CHOICE-02)", () => {
  const buttonsOf = (row: string) => Object.fromEntries([...row.matchAll(/<button[^>]*aria-label="(Fewer|More) [^"]*"[^>]*>/g)].map(match => [match[1]!, /disabled/.test(match[0])]));

  it("goes no lower than the loops already run, and can go up", () => {
    const snapshot = runningSnapshot();
    snapshot.settingsRows = sampleSettingsRows({ runStarted: true, loopFloor: { delivery: 2, test: 1 } }, { auditLoops: { deliveryLimit: 2, testLimit: 3 } });
    const page = running(snapshot);
    expect(buttonsOf(settingRow(page, "delivery_audit_loops"))).toEqual({ Fewer: true, More: false });
    expect(buttonsOf(settingRow(page, "test_audit_loops"))).toEqual({ Fewer: false, More: false });
  });

  it("stays in its place saying Done, both buttons off, once the pull request session has started", () => {
    const snapshot = runningSnapshot();
    snapshot.settingsRows = sampleSettingsRows({ runStarted: true, buildOver: true });
    const row = settingRow(running(snapshot), "delivery_audit_loops");
    expect(text(row)).toMatch(/− 4 \+ Done$/);
    expect(buttonsOf(row)).toEqual({ Fewer: true, More: true });
  });
});

describe("there is no loop stop (AC-STOP-04)", () => {
  const page = needsYou(storedLoopStopSnapshot());
  const words = text(page);
  const stop = cardsOf(page);

  it("shows a loop_limit stop saved by Kiln 1.3.0 with its one line and Check again", () => {
    expect(words).toContain("Kiln no longer stops at a loop limit. Check again to go on.");
    // Beside the stop's own Check again, only how many phases to build at once, over the cards (Kiln Follow Your Run UI AC-PARALLEL-01), and the Accounts card's Refresh, its other account and Details, on every page of a run (Kiln Accounts and Usage
    // AC-ACCT-01, Kiln Follow Your Run UI AC-ACCOUNTS-02). The tabs under the cards hold the plan, the models and the settings.
    expect(buttons(stop)).toEqual(["One phase at a time", "Check again", "Refresh", "Use another Claude account", "Details"]);
  });

  it("offers no Allow, Accept, Reply, Mark complete or loop settings", () => {
    for (const gone of ["Allow", "Accept what is left", "more loops", "Mark ", "Audit loop left", "Max delivery audit loops"]) expect(text(stop)).not.toContain(gone);
    expect(stop).not.toContain("<textarea");
    expect(stop).not.toContain("<input");
  });
});

describe("the status line names the loop (AC-STOP-05)", () => {
  it("names a running audit's loop", () => {
    expect(header(running(closingAuditsSnapshot({ id: "audit-da2", position: { audit: "delivery", loop: 2, limit: 4 } })))).toContain("Delivery audit loop 2 · max 4");
  });

  it("names a phase an audit added as any phase, with no loop", () => {
    const words = header(running(closingAuditsSnapshot()));
    expect(words).toContain("Running phase 10");
    expect(words).not.toContain("loop");
  });

  it("names a session of test fixes by the latest test loop", () => {
    expect(header(running(closingAuditsSnapshot({ id: "audit-ta1-2", position: { audit: "test", loop: 2, limit: 4, fixing: true } })))).toContain("Fixing tests from test audit loop 2");
  });

  it("keeps the latest loop at a Needs you stop", () => {
    const words = header(needsYou(storedLoopStopSnapshot()));
    expect(words).toContain("Needs you Waiting for you Test audit loop 4, which stopped at a loop limit");
  });

  it("never marks a last loop", () => {
    for (const page of [running(closingAuditsSnapshot({ id: "audit-da4", position: { audit: "delivery", loop: 4, limit: 4 } })), needsYou(storedLoopStopSnapshot())]) expect(text(page)).not.toMatch(/last loop/i);
  });
});

describe("each audit row carries its loop label (AC-STOP-05)", () => {
  const page = running(closingAuditsSnapshot());
  const row = (id: string) => text(planRow(page, id));

  it("titles each audit for what it does with Loop N · max 4 beneath, a session of test fixes by the loop it works from, and phase rows with none (Kiln After Delivery AC-AUDIT-01)", () => {
    expect([1, 2, 3, 4].map(n => row(`audit-da${n}`))).toEqual([1, 2, 3, 4].map(n => expect.stringContaining(`Delivery audit, loop ${n} Loop ${n} · max 4`)));
    expect(row("audit-ta1")).toContain("Test audit, loop 1 Loop 1 · max 4");
    expect(row("audit-ta1-2")).toContain("Fixing tests From test audit loop 1 · session 1");
    for (const id of ["9", "10", "11"]) expect(row(id)).not.toMatch(/loop/i);
    expect(text(page)).not.toMatch(/Round|Continuation/);
    expect(text(page)).not.toMatch(/last loop|carried|your words/i);
  });

  it("names the loop on the audit's own page", () => {
    expect(text(detail(closingAuditsSnapshot(), "audit-da3"))).toContain("Loop 3 · max 4");
  });
  it("names a session of test fixes on its own page and an audit at Needs you by what it does, never by round or continuation (Kiln After Delivery AC-AUDIT-01)", () => {
    const fixing = text(detail(closingAuditsSnapshot(), "audit-ta1-2"));
    expect(fixing).toContain("Fixing tests");
    expect(fixing).toContain("From test audit loop 1 · session 1");
    expect(fixing).not.toMatch(/Round|Continuation/);
    const stop = text(needsYou(storedLoopStopSnapshot()));
    expect(stop).toContain("Test audit");
    expect(stop).not.toMatch(/Round|Continuation/);
  });
});
