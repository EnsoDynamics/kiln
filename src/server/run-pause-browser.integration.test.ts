// The run's Pause card and pausing panel in a parallel run (Kiln Parallel Phases AC-STOP-02,
// AC-STOP-03), in the built Svelte view in real Chrome: Now sends the run's instruction over the
// targets the page saw, After reads Pause after these phases, the pausing panel lists a row per
// phase and names the one finishing first in place of the lid line, and Cancel sends its own
// instruction until the stop. The engine side is in src/live/parallel-pausing.integration.test.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import { runningSnapshot, PHASE_DETAIL_LINES } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { LID_SENTENCE, OTHERS_CARRY_ON } from "../live/pause-now.js";
import type { LiveTarget } from "../live/target.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const target = (key: string): LiveTarget => ({ executionId: "execution", activityId: `activity-${key}`, activityKey: key, sessionId: `session-${key}`, providerSessionId: `session-${key}`, attemptId: `attempt-${key}` });
const button = (label: string) => `Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;

it.each([1200, 390])("offers the run's Now and Pause after these phases, then shows the pausing panel with Cancel at width %i", async width => {
  const snapshot = runningSnapshot();
  snapshot.pause = { pending: false, active: false, afterLabel: "Pause after these phases", runOffer: { available: true, targets: [target("3")] } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output: PHASE_DETAIL_LINES });
  const page = await chrome.open(server.address, { width, height: 1000 });
  try {
    await page.waitFor(`document.querySelector('#run-pause-h')?.textContent==='Pause'`);
    const offered = await page.evaluate<string>("document.body.innerText");
    expect(offered).toContain("Every running phase stops after the command it is running");
    await page.evaluate(`${button("Pause after these phases")}.click()`);
    await page.waitFor(`!${button("Pause after these phases")}.disabled`);
    expect(server.commands).toContain("POST /api/pause");
    await page.evaluate(`${button("Pause now")}.click()`);
    await page.waitFor(`!${button("Pause now")}.disabled`);
    const sent = server.commands.find(c => c.startsWith("POST /api/live/pause-run"));
    expect(sent).toContain(JSON.stringify([target("3")]));
    expect(sent).toMatch(/"instructionId":"[^"]+"/);

    // The pause stands: a row per phase, the one finishing first named in place of the lid line, and Cancel.
    snapshot.pause = { pending: false, active: false, afterLabel: "Pause after these phases", run: {
      instructionId: "run-1", requestedAt: new Date().toISOString(), phase: "pausing", targets: [target("3")], cancel: { available: true },
      finishingFirst: "Phase 4 finishes first: Codex can't be paused part way, so it finishes its phase and merges back first.",
      rows: [{ activityKey: "3", kind: "pausing", text: "Phase 3 stops after the command it is running." }, { activityKey: "4", kind: "finishing", text: "Phase 4 finishes its phase first." }],
    } };
    server.send("snapshot", snapshot);
    await page.waitFor(`document.body.innerText.includes('Pausing the run.')`);
    const pausing = await page.evaluate<string>("document.body.innerText");
    expect(pausing).toContain("Phase 3 stops after the command it is running.");
    expect(pausing).toContain("Phase 4 finishes first: Codex can't be paused part way");
    expect(pausing).not.toContain(LID_SENTENCE);
    expect(await page.evaluate(`!${button("Pause now")} && !${button("Pause after these phases")}`)).toBe(true);
    await page.evaluate(`${button("Cancel pause and keep going")}.click()`);
    await page.waitFor(`!${button("Cancel pause and keep going")}.disabled`);
    const cancel = server.commands.find(c => c.startsWith("POST /api/live/cancel-pause-run"));
    expect(cancel).toContain('"runInstructionId":"run-1"');
    expect(cancel).toContain(JSON.stringify([target("3")]));
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);

    // Paused: no Cancel, and the way on is a Resume.
    snapshot.pause.run = { ...snapshot.pause.run!, phase: "paused", cancel: { available: false, reason: "Kiln has paused the run. Press Resume on a paused phase to carry on." }, rows: [{ activityKey: "3", kind: "paused", text: "Phase 3 is paused." }, { activityKey: "4", kind: "finished", text: "Phase 4 finished and merged back." }] };
    delete snapshot.pause.run.finishingFirst;
    server.send("snapshot", snapshot);
    await page.waitFor(`document.body.innerText.includes('The run is paused.')`);
    const paused = await page.evaluate<string>("document.body.innerText");
    expect(paused).toContain("Press Resume on a paused phase to carry on.");
    expect(await page.evaluate(`!${button("Cancel pause and keep going")}`)).toBe(true);
  } finally { await page.close(); await server.close(); }
});

it("a phase pausing on its own says the others carry on in place of the lid line, and its page's After reads Pause after these phases (AC-STOP-02, AC-STOP-03)", async () => {
  const snapshot = runningSnapshot();
  const held = target("2b");
  const requestedAt = new Date().toISOString();
  snapshot.pause = { pending: false, active: false, afterLabel: "Pause after these phases" };
  snapshot.liveControl = { target: held, label: "Phase 2b", observedAt: requestedAt, available: false, reason: "Pause now is pausing or has paused this activity.",
    takeover: { target: held, instructionId: "i", operationId: "o", requestedAt, state: "pending", observedAt: requestedAt, reason: "Pause now is pausing — finishing the current operation." },
    pauseNow: { phase: "pausing", activityKey: "2b", label: "phase 2b", requestedAt, stopped: false, running: [], cancel: { available: true }, othersCarryOn: true } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output: PHASE_DETAIL_LINES });
  const page = await chrome.open(server.address, { width: 1200, height: 1000 });
  try {
    await page.waitFor(`document.body.innerText.includes(${JSON.stringify(OTHERS_CARRY_ON)})`);
    expect(await page.evaluate<string>("document.body.innerText")).not.toContain(LID_SENTENCE);
    // Once it carries on, its page's After choice is the run's, labelled for every phase in progress.
    snapshot.liveControl = { target: held, label: "Phase 2b", observedAt: requestedAt, available: true, reason: "Ready" };
    server.send("snapshot", snapshot);
    await page.waitFor(`!!${button("Pause after these phases")} && !${button("Pause after these phases")}.disabled`);
  } finally { await page.close(); await server.close(); }
});
