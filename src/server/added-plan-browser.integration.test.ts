import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { needsYouMessageSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
it("shows accepted additions and an active-plan integrity failure without launching work", async () => {
  const snapshot = needsYouMessageSnapshot();
  snapshot.continuation = { handback: { source: "/fictional/comet-library/.worktrees/catalog/comet-library", addedPhaseIds: ["9", "10"], remainingCount: 2, acceptedAt: "2026-10-27T15:00:00Z" } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  try {
    for (const width of [1200, 390]) {
      delete snapshot.continuation.planCheck;
      const page = await chrome.open(server.address, { width, height: 900 });
      try {
        await page.waitFor("document.body.innerText.includes('added to the plan')");
        // One line: what was added and what is left, no plan path (the page already names the PRD folder).
        expect(await page.evaluate("document.querySelector('.command-notice').innerText.replace(/\\s+/g, ' ')")).toContain("Phases 9, 10 added to the plan · 2 phases left to build");
        // When it was added stays beside it on a phone too (Kiln Follow Your Run UI AC-SAME-03).
        expect(await page.evaluate("document.querySelector('.command-notice .meta').getClientRects().length")).toBeGreaterThan(0);
        expect(await page.evaluate("document.body.innerText")).not.toContain("/fictional/");
        expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
        writeFileSync(`/tmp/kiln-added-plan-${width}.png`, await page.screenshot());
        snapshot.continuation.planCheck = { status: "failed", attemptedAt: "2026-10-27T15:01:00Z", problem: "Phase 11: previously completed scope was removed, reopened, split or materially changed. Reconcile earlier completed work before returning control." };
        server.send("snapshot", snapshot);
        await page.waitFor("document.body.innerText.includes('Plan needs reconciliation')");
        expect(await page.evaluate("document.body.innerText")).not.toContain("added to the plan");
        expect(await page.evaluate("document.querySelector('[role=alert]').innerText")).toContain("Phase 11");
        expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
        writeFileSync(`/tmp/kiln-plan-discrepancy-${width}.png`, await page.screenshot());
        expect(page.problems).toEqual([]);
      } finally { await page.close(); }
    }
    expect(server.commands).toEqual([]);
  } finally { await server.close(); }
});

it("hides accepted additions once dismissed, across a reload, until the next acceptance, and once nothing is left to build", async () => {
  const snapshot = needsYouMessageSnapshot();
  snapshot.continuation = { handback: { source: "/fictional/comet-library", addedPhaseIds: ["4"], remainingCount: 1, acceptedAt: "2026-10-27T15:00:00Z" } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  const shown = "document.body.innerText.includes('Phase 4 added to the plan')";
  try {
    const page = await chrome.open(server.address, { width: 1200, height: 900 });
    try {
      await page.waitFor(shown);
      expect(await page.evaluate("document.body.innerText")).toContain("1 phase left to build");
      await page.click(".command-notice button.dismiss");
      await page.waitFor(`!${shown}`);
    } finally { await page.close(); }
    const again = await chrome.open(server.address, { width: 1200, height: 900 });
    try {
      await again.waitFor("document.body.innerText.includes('Needs you') || document.querySelector('main')");
      expect(await again.evaluate(shown)).toBe(false);
      snapshot.continuation.handback!.acceptedAt = "2026-10-27T16:00:00Z";
      server.send("snapshot", snapshot);
      await again.waitFor(shown);
      snapshot.phases = snapshot.phases.map(phase => ({ ...phase, state: phase.state === "split" ? "split" : "done", doneAt: phase.doneAt ?? "2026-10-27T17:00:00Z" }));
      server.send("snapshot", snapshot);
      await again.waitFor(`!${shown}`);
      expect(again.problems).toEqual([]);
    } finally { await again.close(); }
    expect(server.commands).toEqual([]);
  } finally { await server.close(); }
});
