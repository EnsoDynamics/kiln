import { useAgent } from "../test-support/sample-snapshots.js";
// AC-LIVE-02/SCOPE-001: prove availability copy in the built view. The snapshot
// fixture supplies presentation states; provider execution is not under test here.
import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { runningSnapshot, PHASE_DETAIL_LINES } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { boundPort } from "../test-support/os-ports.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

it.each([
  { agent: "Claude", width: 1200 }, { agent: "Claude", width: 390 },
  { agent: "Codex", width: 1200 }, { agent: "Codex", width: 390 },
] as const)("explains final-delivery availability in overview/detail and through disconnection for $agent at $width", async ({ agent, width }) => {
  const snapshot = runningSnapshot();
  useAgent(snapshot, agent === "Codex" ? "codex" : "claude_code");
  snapshot.current = { ...snapshot.current!, phaseId: "pr", agent, sessionId: "final-delivery-session", steps: [] };
  delete snapshot.current.seenInSession;
  snapshot.feature.currentPhaseId = "pr";
  snapshot.phases.push({ id: "pr", title: "Open pull request", file: "", state: "implementing", finishedByPerson: false });
  const facts = { work: { pr: { agentId: agent === "Codex" ? "codex" as const : "claude_code" as const, stage: "running" as const, activity: { lastMessage: { text: "Preparing the final review pull request.", at: "2026-10-27T20:00:00Z", line: 1283 }, lastActions: [] } } } };
  const options = { port: 0, folder: "customer-returns", snapshot, facts, output: PHASE_DETAIL_LINES };
  let server = await serveViewFixture(options);
  const page = await chrome.open(server.address, { width, height: 1000 });
  const explanation = "The pull request’s session can’t be messaged or paused.";
  const forbidden = `document.querySelector('[data-message-field=live], [data-session-pause], [data-pause]') || Array.from(document.querySelectorAll('button')).some(b => /^Send|Pause now|Pause after/.test(b.textContent.trim()))`;
  try {
    await page.waitFor(`document.body.innerText.includes('Watch the session')`);
    expect(await page.evaluate("document.body.innerText")).toContain(explanation);
    expect(await page.evaluate("document.body.innerText")).toContain("Preparing the final review pull request.");
    expect(await page.evaluate(forbidden)).toBe(false);
    // The tabs stand under the card, the plan open (Kiln Follow Your Run UI AC-START-02).
    expect(await page.evaluate("[...document.querySelectorAll('[role=tab]')].map(tab => tab.id + ' ' + tab.getAttribute('aria-selected'))")).toEqual(["tab-plan true", "tab-models false", "tab-settings false"]);
    writeFileSync(`/tmp/kiln-final-delivery-overview-${agent}-${width}.png`, await page.screenshot());
    await page.evaluate(`Array.from(document.querySelectorAll('a')).find(a => a.textContent.trim() === 'Watch the session').click()`);
    await page.waitFor(`document.querySelector('.output').textContent.includes('pytest tests/returns -k store_credit')`);
    let text = await page.evaluate<string>("document.body.innerText");
    expect(text).toContain(explanation);
    expect(text).toContain("final-delivery-session");
    expect(text).toContain(agent);
    expect(await page.evaluate(forbidden)).toBe(false);
    expect(text.indexOf("pytest tests/returns -k store_credit")).toBeLessThan(text.indexOf(explanation));
    expect(text.indexOf(explanation)).toBeLessThan(text.indexOf("Session ID"));
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    writeFileSync(`/tmp/kiln-final-delivery-detail-${agent}-${width}.png`, await page.screenshot());
    expect(server.commands).toEqual([]);
    expect(page.problems).toEqual([]);
    await server.close();
    await page.waitFor(`document.body.innerText.includes('Connection to Kiln lost')`, 20000);
    text = await page.evaluate<string>("document.body.innerText");
    expect(text).toContain(explanation);
    expect(text).toContain("Last-known state, observed at");
    expect(text).toContain("Work may still be running.");
    expect(text).toContain("pytest tests/returns -k store_credit");
    expect(text).not.toMatch(/Kiln isn’t running|Nothing is being worked on|Interrupted|kiln run docs/);
    expect(await page.evaluate(forbidden)).toBe(false);
    writeFileSync(`/tmp/kiln-final-delivery-disconnected-detail-${agent}-${width}.png`, await page.screenshot());
    await page.evaluate(`Array.from(document.querySelectorAll('a')).find(a => a.textContent === 'Back to the run').click()`);
    await page.waitFor(`document.querySelector('.nowcard.lost')`);
    text = await page.evaluate<string>("document.body.innerText");
    expect(text).toContain(explanation);
    expect(text).toContain("Last-known state, observed at");
    expect(text).toContain("Preparing the final review pull request.");
    expect(text).not.toMatch(/Kiln isn’t running|Nothing is being worked on|Interrupted|kiln run docs/);
    // Every control that needs Kiln is disabled. The tabs, the parts of the bar, the plan's sections, the phases-at-once button and the Accounts card's Details and Show usage only open what the page already shows (Kiln Follow Your Run UI, "When the Connection Is Lost").
    expect(await page.evaluate(`Array.from(document.querySelectorAll('button,input,select,textarea')).filter(e => !e.matches('[data-accounts] button[aria-expanded], [role=tab], [data-journey] button, .plan .head, [data-at-once-button]')).every(e => e.matches(':disabled'))`)).toBe(true);
    expect(await page.evaluate(forbidden)).toBe(false);
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    writeFileSync(`/tmp/kiln-final-delivery-disconnected-overview-${agent}-${width}.png`, await page.screenshot());
    server = await serveViewFixture({ ...options, port: boundPort(server.address) });
    await page.waitFor(`document.body.innerText.includes('Connected to Kiln')`, 20000);
    expect(await page.evaluate("document.body.innerText")).toContain(explanation);
    expect(await page.evaluate(`Array.from(document.querySelectorAll('a')).some(a => a.textContent.trim() === 'Watch the session')`)).toBe(true);
    expect(server.commands).toEqual([]);
    // Closing the fixture deliberately breaks SSE; only that network fault is expected.
    expect(page.problems.every(problem => /^Failed to load resource: net::ERR_(INCOMPLETE_CHUNKED_ENCODING|CONNECTION_REFUSED) http:\/\/127\.0\.0\.1:\d+\/api\/events\?/.test(problem))).toBe(true);
  } finally { await page.close(); await server.close(); }
});
