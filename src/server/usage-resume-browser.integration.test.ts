import { inUse, withBillingCards } from "../test-support/sample-snapshots.js";
// Real built Svelte view, SSE snapshots and browser clock. Provider refusal timing itself is
// covered by usage-limit-wait.integration.test.ts; this proves the visible automatic wait.
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { launchChrome } from "../test-support/headless-chrome.js";
import { waitingSnapshot, USAGE_LIMIT_NOW } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";

describe("automatic usage resume in the browser", () => {
  it("counts down live, explains checks after the deadline, and places the Accounts card, with Claude Code's billing, after the run's card at desktop and phone widths", async () => {
    const snapshot = waitingSnapshot();
    inUse(snapshot).billing = { executionId: "fixture", pending: false, canLaunch: true, lastLaunch: { agentId: "claude_code", route: "subscription", email: "fixture@example.test", observedAt: snapshot.waiting!.since, approved: true, sources: [], diagnostics: [] } };
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: withBillingCards(snapshot) });
    const chrome = await launchChrome();
    try {
      for (const width of [1280, 360]) {
        const page = await chrome.open(server.address, { width, clock: USAGE_LIMIT_NOW, timeZone: "America/New_York" });
        try {
          const says = (words: string) => page.waitFor(`document.querySelector('[data-usage-wait]')?.textContent.includes(${JSON.stringify(words)})`);
          await says("Claude Code’s 5-hour usage limit is used up. It carries on by itself at 3:40 PM, in 1h 12m, when the limit resets.");
          expect(await page.evaluate(`[...document.querySelectorAll('[data-work-card] button')].map(e => e.textContent.trim()).filter(Boolean)`)).toEqual(["Summary", "Resume now"]);
          expect(await page.evaluate(`document.querySelector('[data-work-card] [data-command]').dataset.command`)).toBe("claude auth login");
          expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
          expect(await page.evaluate(`!!(document.querySelector('#run-cards').compareDocumentPosition(document.querySelector('[data-accounts] [data-account^="claude_code:"]')) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
          writeFileSync(`/tmp/kiln-usage-resume-${width}.png`, await page.screenshot());
          const live = structuredClone(snapshot);
          // Use the current browser clock so earlier assertions never consume this window.
          live.waiting!.limit.resetsAt = live.waiting!.limit.automaticResume!.at = new Date(await page.evaluate<number>("Date.now()") + 3000).toISOString();
          server.send("snapshot", live);
          await says("in 1m, when the limit resets.");
          await says("Checking usage availability… It carries on by itself once usage is available and its checks pass.");
          const checking = structuredClone(snapshot);
          checking.waiting!.checking = true;
          server.send("snapshot", checking);
          await says("Kiln is checking the saved work before it carries on.");
          expect(await page.evaluate(`document.querySelector('[data-resume-now]').disabled`)).toBe(true);
          const weekly = structuredClone(snapshot);
          weekly.waiting!.limit.automaticResume = { label: "Weekly", at: "2026-10-19T22:41:00Z" };
          server.send("snapshot", weekly);
          await says("in 2d 4h, when the weekly usage limit resets.");
          const unknown = structuredClone(snapshot);
          unknown.waiting!.limit.automaticResume = { label: "Weekly" };
          server.send("snapshot", unknown);
          await says("It carries on by itself once Claude Code has usage left. When it resets isn’t known, so Kiln keeps checking.");
          const off = structuredClone(snapshot);
          off.settings.resumeAfterUsageLimit = false;
          server.send("snapshot", off);
          await says("Carrying on by itself is turned off, so press Resume now when you are ready.");
          expect(page.problems).toEqual([]);
        } finally { await page.close(); server.send("snapshot", snapshot); }
      }
      expect(server.commands).toEqual([]); // Watching a countdown never manually dispatches work.
    } finally { await chrome.close(); await server.close(); }
  });
});
