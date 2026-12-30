// Built browser proof of how a Cursor conversation's live controls read (Kiln Cursor CLI and
// Ordered Fallbacks AC-RUN-03, AC-RUN-05, AC-RUN-06). The engine's side of these states is proved
// in src/live/cursor-live-control.integration.test.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Receipt } from "../control/commands.js";
import type { LiveTarget } from "../live/target.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { pausedHoldSnapshot, pausingSnapshot, runningSnapshot, PHASE_DETAIL_LINES } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

it("names Grok Build on the message field and on each receipt of a running Grok Build phase", async () => {
  const snapshot = runningSnapshot();
  const target: LiveTarget = { executionId: "execution", activityId: "activity", activityKey: "2b", sessionId: snapshot.current!.sessionId!, providerSessionId: "3f8a9da2-fc86-49fa-babe-0bb0f2cda396", attemptId: "attempt" };
  // A receipt saved before the rename still names the same agent.
  const received = { id: "receipt", command_id: "m1", accepted_at: "2026-10-28T12:34:56.000Z", message: { text: "/usage", uuid: "uuid", agent: "Cursor", delivery: "received" } } as Receipt;
  snapshot.liveControl = { agent: "Grok Build", target, label: "Phase 2b", observedAt: new Date().toISOString(), available: true, reason: "Ready", input: { available: true, reason: "Grok Build reads this at its next opportunity. The current tool may finish first.", pending: 0 }, messages: [{ id: "receipt", instructionId: "m1", acceptedAt: received.accepted_at, delivery: "received" }] };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output: PHASE_DETAIL_LINES, respond: async () => ({ status: 200, body: { ok: true, receipts: [received] } }) });
  const page = await chrome.open(`${server.address}/phase/2b`, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.querySelector('[data-message-field=live] textarea') && document.querySelector('[data-you-state]')?.textContent==='Received by Grok Build'`);
    expect(await page.evaluate("document.querySelector('[data-message-field=live] textarea').getAttribute('aria-label')")).toBe("Message Grok Build");
    expect(await page.evaluate("document.querySelector('[data-message-field=live] textarea').placeholder")).toBe("Tell Grok Build something");
    expect(await page.evaluate("document.querySelector('[data-message-receipt]').textContent")).toBe("Your last message: Received by Grok Build");
    const body = await page.evaluate<string>("document.body.innerText");
    expect(body).not.toMatch(/Message Claude|Received by Claude|Claude reads this/);
    // One message is in Cursor at a time: the field says so while the last is being taken in.
    await page.evaluate(`(() => { const field = document.querySelector('[data-message-field=live] textarea'); field.value = 'And the totals'; field.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    snapshot.liveControl.input = { available: false, reason: "Grok Build is still taking in your last message. Send the next one once it shows as received.", pending: 1 }; server.send("snapshot", snapshot);
    await page.waitFor(`document.body.innerText.includes('Grok Build is still taking in your last message.')`);
    expect(await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Send').disabled`)).toBe(true);
  } finally { await page.close(); await server.close(); }
});

it("says what a pausing Grok Build conversation is waiting on in Grok Build's name", async () => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: pausingSnapshot({ agent: "Grok Build", running: [], stopped: true }) });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.body.innerText.includes('Pausing — Grok Build has stopped; Kiln is checking nothing is still running.')`);
    expect(await page.evaluate<string>("document.body.innerText")).not.toContain("Claude has stopped");
  } finally { await page.close(); await server.close(); }
});

it("tells the person on the paused page to exit Grok Build, then press Resume, and names a terminal it can see", async () => {
  const paused = (view = {}, hold = {}) => pausedHoldSnapshot({ agent: "Grok Build", lastCommand: { tool: "Shell", input: "npm test -- src/refunds" }, ...view }, hold);
  const snapshot = paused();
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.querySelector('.paused-hold')`);
    // What to do in the terminal is a press away.
    await page.evaluate(`document.querySelectorAll('.paused-hold details').forEach(one => (one.open = true))`);
    const body = await page.evaluate<string>("document.body.innerText");
    expect(body).toContain("Exit Grok Build, then press Resume.");
    expect(body).toContain("Kiln stopped after npm test -- src/refunds finished. Nothing is running.");
    expect(body).toContain("Last thing Grok Build said:");
    expect(body).toContain("one opened another way may not be seen, so exit it first");
    expect(body).toContain("Ask Grok Build to record those decisions in the requirements before you exit.");
    expect(body).not.toMatch(/exit Claude|Last thing Claude said|Ask Claude/);
    expect(body).not.toContain("Grok Build is open on this conversation");
    // A terminal Kiln can see holds Resume, and the page says which program to exit.
    const obstacle = { code: "terminal_in_use", reason: "Exit Grok Build, then press Resume. Another terminal has this conversation open." };
    server.send("snapshot", paused({ obstacle }, { state: "pending", obstacle, reason: obstacle.reason }));
    await page.waitFor(`document.body.innerText.includes('Grok Build is open on this conversation; exit it, then press Resume.')`);
  } finally { await page.close(); await server.close(); }
});
