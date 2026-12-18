// The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01 to AC-PAGE-04), in
// the built Svelte view in real Chrome: a card per phase in progress, the whole run's stop above
// them with a Check again that names no phase, the bringing-in line, the header's words and the
// plan's lines, and a phase's own page acting on that phase with its own token. The engine side of
// the snapshot is in src/engine/several-phases-at-once.integration.test.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { IncomingHttpHeaders } from "node:http";
import type { Snapshot } from "../engine/snapshot.js";
import { needsYouMessageSnapshot, runningSnapshot, waitingSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const button = (label: string) => `Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;

/** Phase 2b at Merge back bringing in phase 2a's work, phase 3 stopped beside it, phase 4 waiting for a place, and the plan and a billing hold stopping the whole run. */
function sideBySide(): Snapshot {
  const running = runningSnapshot();
  const stopped = needsYouMessageSnapshot().needsYou!;
  const steps = running.current!.steps.map((step, index) => index === 5 ? { ...step, name: "Merge back", state: "current" as const } : { ...step, state: "finished" as const });
  return {
    ...running,
    feature: { ...running.feature, phasesTotal: 5 },
    phases: running.phases.map(row => row.id === "3" ? { ...row, state: "needs_you" } : row.id === "4" ? { ...row, state: "next", waits: { reason: "no_place" }, runsAlone: { reason: "merge_in", phases: ["2a"] } } : row),
    current: { ...running.current!, steps },
    inProgress: [
      { phaseId: "2b", key: "2b", state: "working", headerState: "running", shown: true, current: { ...running.current!, steps }, bringingIn: ["2a"], workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-2b", branch: "wt/customer-returns-phase-2b" }, controlToken: "token-2b" },
      { phaseId: "3", key: "3", state: "needs_you", headerState: "needs_you", needsYou: { ...stopped, phaseId: "3" }, workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-3", branch: "wt/customer-returns-phase-3" }, controlToken: "token-3" },
    ],
    runStops: [
      { phaseId: "run", kind: "done_check", title: "The phase plan doesn't read", stoppedAt: "2026-10-17T15:50:00Z", checks: [{ name: "The phase plan reads", passed: false, facts: ["phase-4-labels.md: the dependency list names phase 9"] }], checkedAt: "2026-10-17T15:50:00Z" },
      { phaseId: "4", kind: "done_check", title: "Billing needs a decision", stoppedAt: "2026-10-17T15:52:00Z", checks: [] },
    ],
    header: { state: { kind: "needs_you", phases: [], inProgress: 2, runStop: { title: "The phase plan doesn't read", stoppedAt: "2026-10-17T15:50:00Z" } }, maximum: 2, addition: { kind: "run_stopped" } },
  } as Snapshot;
}

it.each([1200, 390])("shows a card per phase, the run's stop above them, the header's words and the plan's lines, and acts on each phase with its own token at width %i", async width => {
  const sent: { command: string; headers: IncomingHttpHeaders }[] = [];
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: sideBySide(), respond: async (command, _body, headers) => { sent.push({ command, headers }); return { status: 200, body: { ok: true } }; } });
  const page = await chrome.open(server.address, { width, height: 1100 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===2`);
    const text = await page.evaluate<string>("document.body.innerText");
    // AC-PAGE-01: one card for the whole run's stops, each under its own heading, above one card per phase in plan order.
    expect(text).toMatch(/NEEDS YOU · THE WHOLE RUN|Needs you · the whole run/i);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-run-stop]').length")).toBe(1);
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-run-stop-part] h2')).map(e=>e.textContent.trim())")).toEqual(["The phase plan doesn't read", "Billing needs a decision"]);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-run-stop] button').length")).toBe(1);
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-phase-card]')).map(e=>e.dataset.phaseCard)")).toEqual(["2b", "3"]);
    expect(await page.evaluate<boolean>("document.querySelector('[data-run-stop]').compareDocumentPosition(document.querySelector('[data-phase-card]')) & Node.DOCUMENT_POSITION_FOLLOWING")).toBeTruthy();
    expect(text).toContain("Its work is in ~/devel/acme-shop-kiln/customer-returns-phase-3");
    // The stopped card holds its steps, the session's last message and its reply and resume.
    expect(await page.evaluate<boolean>("!!document.querySelector('[data-phase-card=\"3\"] .story') && document.querySelectorAll('[data-phase-card=\"3\"] textarea').length === 1")).toBe(true);
    expect(await page.evaluate<string>("document.querySelector('[data-phase-card=\"3\"]').innerText")).toContain("Open the conversation in your terminal");
    // Side by side where the page is wide, one above another where it isn't.
    const tops = await page.evaluate<number[]>("Array.from(document.querySelectorAll('[data-phase-card]')).map(e=>Math.round(e.getBoundingClientRect().top))");
    if (width >= 1200) expect(tops[0]).toBe(tops[1]); else expect(tops[1]).toBeGreaterThan(tops[0]!);
    // AC-PAGE-02: the card at Merge back names whose work it brings in.
    expect(await page.evaluate<string>("document.querySelector('[data-bringing-in]').innerText")).toMatch(/Bringing in phase 2a[\s\S]*re-running the tests before it merges back/);
    // AC-PAGE-03: the header names the whole run's stop and when, in place of the count, with In parallel's additions.
    const header = await page.evaluate<string>("document.querySelector('.header .state').innerText");
    expect(header).toMatch(/Needs you[\s\S]*The phase plan doesn't read[\s\S]*Stopped[\s\S]*up to 2 at once[\s\S]*nothing new starts until it is resolved/i);
    expect(header).not.toContain("phases done");
    expect(text).toContain("nothing new starts until it is resolved");
    // A working card keeps its own Control live session link.
    expect(await page.evaluate<string>("document.querySelector('[data-phase-card=\"2b\"]').innerText")).toContain("Control live session");
    // AC-PAGE-04: the unstarted phase's line and its Runs alone tag.
    expect(await page.evaluate<string>("document.querySelector('li[data-phase=\"4\"]').innerText")).toMatch(/Runs alone[\s\S]*Starts when a phase in progress finishes[\s\S]*Runs alone: merges in phase 2a/);
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);

    // The run's Check again names no phase.
    await page.evaluate(`document.querySelector('[data-run-stop] button').click()`);
    await page.waitFor(`!document.querySelector('[data-run-stop] button').disabled`);
    const run = sent.find(one => one.command === "POST /api/check-again")!;
    expect(run.headers["x-kiln-phase"]).toBeUndefined();

    // The stopped card's reply and resume go to phase 3, with phase 3's token.
    sent.length = 0;
    await page.evaluate(`(() => { const box = document.querySelector('[data-phase-card="3"] textarea'); box.value = "Use the store's default"; box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.waitFor(`!!${button("Send reply & resume Phase 3")}`);
    await page.evaluate(`${button("Send reply & resume Phase 3")}.click()`);
    for (let tries = 0; tries < 100 && !sent.some(one => one.command === "POST /api/resume"); tries++) await new Promise(resolve => setTimeout(resolve, 25));
    expect(sent.find(one => one.command === "POST /api/resume")?.headers).toMatchObject({ "x-kiln-phase": "3", "x-kiln-status": "token-3" });

    // Phase 3's own page acts on phase 3, with phase 3's token.
    await page.evaluate(`Array.from(document.querySelectorAll('a')).find(e=>e.textContent.includes('Open phase 3')).click()`);
    await page.waitFor(`location.pathname.endsWith('/phase/3') && !!${button("Check again")}`);
    sent.length = 0;
    await page.evaluate(`${button("Check again")}.click()`);
    await page.waitFor(`!${button("Check again")}.disabled`);
    const own = sent.find(one => one.command === "POST /api/check-again")!;
    expect(own.headers).toMatchObject({ "x-kiln-phase": "3", "x-kiln-status": "token-3" });
  } finally { await page.close(); await server.close(); }
});

/** After a restart: phase 2b interrupted, phase 3 waiting for usage with the run's pause holding its resume, and the restart review over both. */
function afterRestart(): Snapshot {
  const running = runningSnapshot();
  const waiting = { ...waitingSnapshot().waiting!, phaseId: "3" };
  return {
    ...running,
    feature: { ...running.feature, state: "paused", phasesTotal: 5 },
    phases: running.phases.map(row => row.id === "2b" ? { ...row, state: "interrupted" } : row.id === "3" ? { ...row, state: "waiting" } : row),
    current: undefined,
    inProgress: [
      { phaseId: "2b", key: "2b", state: "interrupted", headerState: "interrupted", workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-2b", branch: "wt/customer-returns-phase-2b" }, controlToken: "token-2b" },
      { phaseId: "3", key: "3", state: "waiting", headerState: "waiting", waiting, resumeHeldBy: { reason: "pause" }, workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-3", branch: "wt/customer-returns-phase-3" }, controlToken: "token-3" },
    ],
    restartReview: { phases: [{ activityKey: "2b", action: "resume" }, { activityKey: "3", action: "wait" }] },
    header: { state: { kind: "interrupted", phases: ["2b"], inProgress: 2, title: "Store credit" }, maximum: 2 },
  } as unknown as Snapshot;
}

it("after a restart shows the review above the cards with Resume Kiln, an interrupted card, and a waiting card that says the run's pause holds it (AC-PAGE-01)", async () => {
  const sent: string[] = [];
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: afterRestart(), respond: async command => { sent.push(command); return { status: 200, body: { ok: true } }; } });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===2 && !!document.querySelector('[data-restart-review]')`);
    expect(await page.evaluate<string>("document.querySelector('[data-restart-review]').innerText")).toMatch(/Kiln was stopped while 2 phases were in progress[\s\S]*2b[\s\S]*Interrupted\. Resume Kiln carries it on\.[\s\S]*3[\s\S]*Waits for usage again, with a fresh reading\.[\s\S]*Resume Kiln/);
    expect(await page.evaluate<string>("document.querySelector('[data-phase-card=\"2b\"]').innerText")).toMatch(/INTERRUPTED|Interrupted/);
    const waitingCard = await page.evaluate<string>("document.querySelector('[data-phase-card=\"3\"]').innerText");
    expect(waitingCard).toMatch(/Waiting for usage/i);
    expect(waitingCard).toContain("Action required: the run’s pause holds its automatic resume.");
    expect(await page.evaluate<boolean>(`${button("Resume now")}.disabled`)).toBe(true);
    await page.evaluate(`${button("Resume Kiln")}.click()`);
    for (let tries = 0; tries < 100 && !sent.length; tries++) await new Promise(resolve => setTimeout(resolve, 25));
    expect(sent).toContain("POST /api/start");
  } finally { await page.close(); await server.close(); }
});
