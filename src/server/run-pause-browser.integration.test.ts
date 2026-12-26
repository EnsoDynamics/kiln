// The run's Pause card and pausing panel in a parallel run (Kiln Parallel Phases AC-STOP-02,
// AC-STOP-03; Kiln Follow Your Run UI AC-PAUSE-01 to AC-PAUSE-03), in the built Svelte view in real
// Chrome: Pause the run opens Pause now, which sends the run's instruction over the targets the page
// saw, and Pause after these phases; the pausing band says what has stopped and what finishes first,
// and Cancel sends its own instruction until the stop. The engine side is in src/live/parallel-pausing.integration.test.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import { atWork, pausedWork, targetOf } from "../test-support/work-in-progress.js";
import { PHASE_DETAIL_LINES } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { LID_SENTENCE, OTHERS_CARRY_ON } from "../live/pause-now.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const button = (label: string) => `Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;

it.each([1200, 390])("offers the run's Pause now and Pause after these phases, then the pausing band with Cancel, then Resume them all, at width %i", async width => {
  const { snapshot, facts } = atWork(["3", "4"]);
  facts.work!["4"]!.agentId = "codex";
  const targets = [targetOf("3")];
  snapshot.pause = { pending: false, active: false, runOffer: { available: true, targets } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, facts, output: PHASE_DETAIL_LINES });
  const page = await chrome.open(server.address, { width, height: 1000 });
  try {
    await page.waitFor(`!!${button("Pause the run")}`);
    await page.evaluate(`${button("Pause the run")}.click()`);
    await page.waitFor(`document.querySelector('[data-pause-menu]')`);
    expect(await page.evaluate<string[]>(`Array.from(document.querySelectorAll('[data-pause-menu] .choice')).map(one=>[...one.children].map(part=>part.textContent).join(': '))`)).toEqual([
      "Pause now: Every phase stops after the command it is running, usually within seconds. The phases stay open. Phase 4 is on Codex, which can’t be paused part way, so it finishes and merges back first.",
      "Pause after these phases: The whole run. Lets phases 3 and 4 finish and merge back, starts nothing new, then waits.",
    ]);
    await page.click("[data-pause-choice=after]");
    await page.waitFor(`!document.querySelector('[data-pause-menu]')`);
    expect(server.commands).toEqual(["POST /api/pause"]);
    await page.evaluate(`${button("Pause the run")}.click()`);
    await page.click("[data-pause-choice=now]");
    await page.waitFor(`!document.querySelector('[data-pause-menu]')`);
    const sent = server.commands.find(c => c.startsWith("POST /api/live/pause-run"));
    expect(sent).toContain(JSON.stringify(targets));
    expect(sent).toMatch(/"instructionId":"[^"]+"/);

    // The pause stands: what stops and what finishes first, in place of the lid line, and Cancel.
    snapshot.pause = { pending: false, active: false, run: {
      instructionId: "run-1", requestedAt: new Date().toISOString(), phase: "pausing", targets, cancel: { available: true },
      rows: [{ activityKey: "3", kind: "pausing", text: "Phase 3 stops after the command it is running." }, { activityKey: "4", kind: "finishing", text: "Phase 4 finishes its phase first." }],
    } };
    server.send("snapshot", snapshot);
    await page.waitFor(`document.querySelector('[data-pause-band=stopping]')`);
    const pausing = await page.evaluate<string>("document.body.innerText");
    expect(pausing).toContain("Kiln is pausing. Phase 3 stops after the command it is running. Phase 4 is on Codex, which can’t be paused part way, so it finishes and merges back first.");
    expect(pausing).not.toContain(LID_SENTENCE);
    expect(await page.evaluate(`!document.querySelector('[data-pause]') && !${button("Pause now")}`)).toBe(true);
    await page.evaluate(`${button("Cancel")}.click()`);
    await page.waitFor(`!${button("Cancel")}.disabled`);
    const cancel = server.commands.find(c => c.startsWith("POST /api/live/cancel-pause-run"));
    expect(cancel).toContain('"runInstructionId":"run-1"');
    expect(cancel).toContain(JSON.stringify(targets));
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);

    // Paused: no Cancel, and the way on is Resume them all, which names the pause it ends.
    const paused = pausedWork();
    server.send("snapshot", paused.snapshot);
    await page.waitFor(`document.querySelector('[data-pause-band=held]')`);
    expect(await page.evaluate("document.querySelector('[data-pause-band=held]').innerText")).toContain("Paused by you. Nothing is running, and both conversations are kept.");
    expect(await page.evaluate(`!${button("Cancel")}`)).toBe(true);
    await page.click("[data-resume-all]");
    await page.waitFor(`!document.querySelector('[data-resume-all]').disabled`);
    expect(server.commands.at(-1)).toMatch(/^POST \/api\/live\/resume-all .*"pauseInstructionId":"run-1"/);
  } finally { await page.close(); await server.close(); }
});

it("a phase pausing on its own says the others carry on in place of the lid line, takes its own pause back, and its page's later pause reads Pause after these phases (AC-STOP-02, AC-STOP-03)", async () => {
  const requestedAt = new Date().toISOString(), held = targetOf("3");
  const { snapshot, facts } = atWork(["3", "4"], entry => {
    if (entry.phaseId !== "3") return;
    entry.headerState = "pausing";
    entry.liveControl = { target: held, label: "Phase 3", observedAt: requestedAt, available: false, reason: "Pause now is pausing or has paused this activity.",
      takeover: { target: held, instructionId: "i", operationId: "o", requestedAt, state: "pending", observedAt: requestedAt, reason: "Pause now is pausing — finishing the current operation." },
      pauseNow: { phase: "pausing", activityKey: "3", label: "phase 3", requestedAt, stopped: false, running: [], cancel: { available: true }, othersCarryOn: true } };
  });
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, facts, output: PHASE_DETAIL_LINES });
  const page = await chrome.open(`${server.address}/phase/3`, { width: 1200, height: 1000 });
  try {
    await page.waitFor(`document.body.innerText.includes(${JSON.stringify(OTHERS_CARRY_ON)})`);
    expect(await page.evaluate<string>("document.body.innerText")).not.toContain(LID_SENTENCE);
    // Cancel takes back this phase's pause alone.
    await page.evaluate(`${button("Cancel")}.click()`);
    await page.waitFor(`!${button("Cancel")}.disabled`);
    expect(server.commands.at(-1)).toMatch(/^POST \/api\/live\/cancel-take-over /);
    expect(JSON.parse(server.commands.at(-1)!.slice("POST /api/live/cancel-take-over ".length))).toMatchObject({ target: held, takeoverInstructionId: "i" });
    // Once it carries on, its page offers its own pause, and the run's after every phase in progress.
    const running = atWork(["3", "4"]);
    server.send("snapshot", running.snapshot);
    await page.waitFor(`!!${button("Pause after these phases")} && !${button("Pause after these phases")}.disabled`);
    expect(await page.evaluate("document.querySelector('[data-session-pause] .choice p').textContent")).toMatch(/^Only phase 3\. Phase 4 carries on\./);
  } finally { await page.close(); await server.close(); }
});
