import { useAgent } from "../test-support/sample-snapshots.js";
// Built Svelte view in real Chrome; HTTP engine safety is covered by takeover.integration.
import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { runningSnapshot, needsYouMessageSnapshot, PHASE_DETAIL_LINES } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { boundPort } from "../test-support/os-ports.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import type { LiveTarget } from "../live/target.js";
import { ALREADY_PAUSED } from "../live/pause-now.js";
let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const waitForCommand = async (server: { commands: string[] }, prefix: string) => { for (let i = 0; i < 100 && !server.commands.some(c => c.startsWith(prefix)); i++) await new Promise(r => setTimeout(r, 50)); expect(server.commands.some(c => c.startsWith(prefix))).toBe(true); };
const target: LiveTarget = { executionId: "execution", activityId: "activity", activityKey: "2b", sessionId: "session", providerSessionId: "session", attemptId: "attempt" };
it.each([1200, 390])("shows what each choice of Pause does, its exact target, and the pausing band's safety while pending and disconnected at width %i", async width => {
  const snapshot = runningSnapshot();
  snapshot.liveControl = { target, label: "Phase 2b", observedAt: new Date().toISOString(), available: true, reason: "Ready" };
  let server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output: PHASE_DETAIL_LINES });
  const page = await chrome.open(server.address, { width, height: 1000 });
  const button = (label: string) => `Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
  try {
    await page.waitFor(`document.querySelector('[data-work-card] [data-pause]')`);
    await page.click("[data-work-card] [data-pause]");
    // Now comes first in reading order, so it is first on narrow screens too, each with the line that says what it does (AC-PAUSE-01).
    expect(await page.evaluate<string[]>(`Array.from(document.querySelectorAll('[data-pause-menu] .choice')).map(one=>[...one.children].map(part=>part.textContent).join(': '))`)).toEqual([
      "Pause now: Stops after the command it is running, usually within seconds. The phase stays open.",
      "Pause after this phase: Lets the phase finish. Kiln commits, pushes and checks it, then waits.",
    ]);
    expect(server.commands).toEqual([]);
    await page.click("[data-pause-choice=now]");
    await page.waitFor(`!document.querySelector('[data-pause-menu]')`);
    expect(server.commands.find(c => c.startsWith("POST /api/live/take-over"))).toContain(JSON.stringify(target));
    snapshot.pause.pending = true;
    snapshot.liveControl.takeover = { target, instructionId: "i", operationId: "o", requestedAt: new Date().toISOString(), state: "pending", observedAt: new Date().toISOString(), reason: "Pause now is pausing — finishing the current operation." };
    snapshot.liveControl.pauseNow = { phase: "pausing", activityKey: "2b", label: "phase 2b", requestedAt: snapshot.liveControl.takeover.requestedAt, stopped: false, running: [{ tool: "Bash", input: "npm test" }], cancel: { available: true } };
    server.send("snapshot", snapshot);
    await page.waitFor(`document.body.innerText.includes('Pausing — finishing the command it is running.')`);
    let pausing = await page.evaluate<string>("document.body.innerText");
    expect(pausing).toContain("Bash(npm test)");
    expect(pausing).toContain("Kiln pauses when phase 2b is done.");
    expect(pausing).not.toContain("Wait before opening Claude");
    // No Pause after or Pause now is offered while pausing (AC-PAUSE-03).
    expect(await page.evaluate(`!document.querySelector('[data-pause]') && !${button("Pause now")}`)).toBe(true);
    expect(await page.evaluate(`${button("Cancel")}.disabled`)).toBe(false);
    writeFileSync(`/tmp/kiln-live-pausing-${width}.png`, await page.screenshot());
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    await page.evaluate(`${button("Keep going instead")}.click()`);
    await page.waitFor(`!${button("Keep going instead")}.disabled`);
    expect(server.commands).toContain("DELETE /api/pause");
    snapshot.pause.pending = false; server.send("snapshot", snapshot);
    await page.waitFor(`!document.body.innerText.includes('Keep going instead')`);
    expect(await page.evaluate("document.body.innerText")).toContain("Pausing phase 2b");
    await server.close();
    await page.waitFor(`document.body.innerText.includes('Disconnected from Kiln')`, 20000);
    expect(await page.evaluate("document.body.innerText")).toContain("Last known: Pausing phase 2b");
    expect(await page.evaluate(`Array.from(document.querySelectorAll('button')).some(e=>['Pause','Pause now','Cancel'].includes(e.textContent.trim())&&!e.disabled)`)).toBe(false);
    server = await serveViewFixture({ port: boundPort(server.address), folder: "customer-returns", snapshot, output: PHASE_DETAIL_LINES });
    await page.waitFor(`document.body.innerText.includes('Connected to Kiln')`, 20000);
    pausing = await page.evaluate<string>("document.body.innerText");
    expect(pausing).toContain("Pausing — finishing the command it is running.");
    expect(pausing).not.toContain("Wait before opening Claude");
    await page.waitFor(`!${button("Cancel")}.disabled`);
    await page.evaluate(`${button("Cancel")}.click()`);
    await waitForCommand(server, "POST /api/live/cancel-take-over");
    expect(JSON.parse(server.commands.find(c => c.startsWith("POST /api/live/cancel-take-over"))!.slice("POST /api/live/cancel-take-over ".length))).toMatchObject({ target, takeoverInstructionId: "i" });
  } finally { await page.close(); await server.close(); }
});
it.each([{ label: "Delivery audit loop 3", width: 1200 }, { label: "Delivery audit loop 3", width: 390 }, { label: "Test audit loop 2", width: 1200 }, { label: "Test audit loop 2", width: 390 }])("names $label throughout the paused page at $width and keeps its command once paused, whatever later readings find", async ({ label, width }) => {
  const snapshot = needsYouMessageSnapshot(); const stop = snapshot.needsYou!;
  const auditTarget = { ...target, activityKey: "audit-activity", sessionId: stop.sessionId! };
  const [title, round] = label.split(" loop ") as [string, string];
  const name = title.toLowerCase();
  // Only the held audit is stopped; the fixture's stopped phase 2b is otherwise unfinished, as it would be.
  snapshot.phases = snapshot.phases.map(p => p.id === "2b" ? { ...p, state: "planned" } : p);
  snapshot.activities = [...snapshot.phases, { ...snapshot.phases.find(p => p.id === "2b")!, id: auditTarget.activityKey, kind: title.startsWith("Delivery") ? "delivery_audit" : "test_audit", title, round: Number(round), loops: [{ kind: title.startsWith("Delivery") ? "delivery" as const : "test" as const, number: Number(round), limit: 4 }], state: "needs_you" }];
  stop.phaseId = auditTarget.activityKey;
  stop.phaseRecovery = { target: { executionId: "execution", phaseKey: auditTarget.activityKey, sessionId: stop.sessionId!, stoppedAt: stop.stoppedAt, live: auditTarget }, completion: "incomplete" };
  snapshot.liveControl = { target: auditTarget, label, observedAt: stop.stoppedAt, available: false, reason: "Paused.",
    takeover: { target: auditTarget, instructionId: "i", operationId: "o", requestedAt: stop.stoppedAt, releasedAt: stop.stoppedAt, state: "released", observedAt: stop.stoppedAt, reason: "Paused." },
    pauseNow: { phase: "paused", activityKey: auditTarget.activityKey, label: label.toLowerCase(), requestedAt: stop.stoppedAt, releasedAt: stop.stoppedAt, stopped: true, running: [], cancel: { available: false, reason: ALREADY_PAUSED } } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  const page = await chrome.open(server.address, { width, height: 1000 });
  const copy = `Array.from(document.querySelectorAll('button')).some(e=>e.getAttribute('aria-label')==='Copy the command')`;
  try {
    await page.waitFor(`document.body.innerText.includes(${JSON.stringify(`Resume ${name}`)})`);
    // What to do in the terminal is a press away.
    await page.evaluate(`document.querySelectorAll('.paused-hold details').forEach(one => (one.open = true))`);
    const text = await page.evaluate<string>("document.querySelector('main').innerText");
    for (const expected of [
      `Paused in ${name}`, "Kiln stopped before Claude's next command. Nothing is running.",
      "Or carry it on in a terminal, then resume",
      `Exit Claude, then press Resume. If you finished ${name} there, Kiln sees that and offers to move on instead.`,
      "No special handoff phrase is needed.", "record those decisions in the requirements before you exit",
    ]) expect(text).toContain(expected);
    expect(await page.evaluate("document.querySelector('[data-work-card=paused] .eyebrow').textContent")).toBe(`Paused · ${name} loop ${round}`);
    expect(await page.evaluate(copy)).toBe(true);
    expect(await page.evaluate("document.querySelector('.paused-hold [data-command]').dataset.command")).toBe(stop.resumeCommand);
    // No checks on the paused page (PAUSE-004).
    expect(await page.evaluate(`document.querySelector('.missing')`)).toBeNull();
    expect(text).not.toMatch(/Needs you|Check .* again|Why Kiln stopped|Wait before opening Claude/);
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    // A later reading that finds the conversation unreadable records an obstacle: the page stays paused, shows it, and keeps the command.
    snapshot.liveControl.takeover!.state = "pending";
    snapshot.liveControl.takeover!.reason = "The saved Claude conversation is missing or unreadable.";
    snapshot.liveControl.takeover!.obstacle = { code: "history_unavailable", reason: "The saved Claude conversation is missing or unreadable." };
    snapshot.liveControl.pauseNow!.obstacle = snapshot.liveControl.takeover!.obstacle;
    server.send("snapshot", snapshot);
    await page.waitFor(`document.querySelector('.paused-hold .warning')?.textContent==='The saved Claude conversation is missing or unreadable.'`);
    const held = await page.evaluate<string>("document.querySelector('main').innerText");
    expect(held).toContain(`Paused in ${name}`); expect(await page.evaluate("document.querySelector('.paused-hold [data-command]').dataset.command")).toBe(stop.resumeCommand);
    expect(held).not.toContain("Wait before opening Claude");
    expect(await page.evaluate(copy)).toBe(true);
    writeFileSync(`/tmp/kiln-live-audit-pending-${label.startsWith("Delivery") ? "delivery" : "test"}-${width}.png`, await page.screenshot());
    expect(server.commands).toEqual([]);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); await server.close(); }
});

it("uses a new instruction after a conclusive busy refusal while preserving the exact target", async () => {
  const snapshot = runningSnapshot(); snapshot.liveControl = { target, label: "Phase 2b", observedAt: new Date().toISOString(), available: true, reason: "Ready" };
  let attempts = 0;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async () => ++attempts === 1 ? { status: 409, body: { ok: false, reason: "Another request is busy." } } : { status: 202, body: { ok: true } } });
  const page = await chrome.open(server.address);
  try {
    await page.waitFor(`document.querySelector('[data-pause]')`);
    // A refusal is said in the menu, which stays open to press again.
    await page.click("[data-pause]");
    const click = `document.querySelector('[data-pause-choice=now]').click()`;
    await page.evaluate(click); await page.waitFor(`document.body.innerText.includes('Another request is busy.')`);
    await page.evaluate(click); await page.waitFor(`!document.body.innerText.includes('Another request is busy.')`);
    const requests = server.commands.map(c => JSON.parse(c.slice(c.indexOf('{'))) as { instructionId: string; target: LiveTarget });
    expect(requests).toHaveLength(2); expect(requests[0]!.instructionId).not.toBe(requests[1]!.instructionId); expect(requests.map(r => r.target)).toEqual([target, target]);
  } finally { await page.close(); await server.close(); }
});

it("explains Claude-only live controls for running Codex while preserving deferred pause", async () => {
  const snapshot = runningSnapshot();
  snapshot.current!.agent = "Codex";
  useAgent(snapshot, "codex");
  delete snapshot.liveControl;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, facts: { work: { "2b": { agentId: "codex", stage: "running" } } }, output: PHASE_DETAIL_LINES });
  const page = await chrome.open(`${server.address}/phase/2b`, { width: 390, height: 1000 });
  try {
    await page.waitFor(`document.querySelector('[data-session-pause]')`);
    const text = await page.evaluate<string>("document.body.innerText");
    expect(text).toContain("Codex can’t be messaged while it runs.");
    // In the PRD's own folder it has nothing to merge back into (Kiln Follow Your Run UI AC-PAUSE-01).
    expect(text).toContain("Phase 2b is on Codex, which can’t be paused part way, so it finishes first.");
    expect(await page.evaluate(`document.querySelector('[data-message-field=live]')`)).toBeNull();
    // Codex can only be paused once the phase is done, so that is the one choice (Kiln Follow Your Run UI AC-PAUSE-01).
    expect(await page.evaluate(`document.querySelector('[data-pause-choice=now]')`)).toBeNull();
    const pause = `document.querySelector('[data-pause-choice=after]')`;
    expect(await page.evaluate(`${pause}.textContent.trim()`)).toBe("Pause after this phase");
    expect(await page.evaluate(`${pause}.disabled`)).toBe(false);
    await page.evaluate(`${pause}.click()`);
    await page.waitFor(`!${pause}.disabled`);
    expect(server.commands).toEqual(["POST /api/pause"]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); await server.close(); }
});

it.each(["Phase 2b", "Delivery audit loop 3", "Test audit loop 2"].flatMap(label => [1200, 390].map(width => ({ label, width }))))("offers no pause under a released delivery-recovery hold for $label at $width and keeps one already set with its own way back", async ({ label, width }) => {
  const snapshot = needsYouMessageSnapshot(); const stop = snapshot.needsYou!;
  const audit = label.includes("audit");
  const liveTarget = { ...target, activityKey: audit ? "audit-activity" : "2b", sessionId: stop.sessionId! };
  stop.phaseId = liveTarget.activityKey;
  if (audit) snapshot.activities = [...snapshot.phases, { ...snapshot.phases.find(p => p.id === "2b")!, id: liveTarget.activityKey, kind: label.startsWith("Delivery") ? "delivery_audit" : "test_audit", title: label.split(" loop ")[0]!, state: "needs_you" }];
  snapshot.pause.pending = false;
  stop.phaseRecovery = { target: { executionId: "execution", phaseKey: liveTarget.activityKey, sessionId: stop.sessionId!, stoppedAt: stop.stoppedAt, live: liveTarget }, completion: "incomplete" };
  snapshot.liveControl = { target: liveTarget, label, available: false, reason: "Released", observedAt: stop.stoppedAt, takeover: { kind: "delivery_recovery", target: liveTarget, instructionId: "i", operationId: "o", requestedAt: stop.stoppedAt, observedAt: stop.stoppedAt, state: "released", reason: "Conversation released. Review the messages that may not have arrived before you resume it or press Check again." } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  const page = await chrome.open(server.address, { width, height: 1100 });
  const band = `document.querySelector('[data-pause-band=pending]')`;
  try {
    // Nothing runs, so no pause is offered; one already set still shows, with its own way back (Kiln Follow Your Run UI AC-PAUSE-02).
    await page.waitFor(`document.querySelector('[data-work-card=needs_you]')`);
    expect(await page.evaluate(`document.querySelector('[data-pause], [data-pause-choice], [data-pause-band]')`)).toBeNull();
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    snapshot.pause.pending = true; server.send("snapshot", snapshot);
    await page.waitFor(`${band}?.innerText.includes(${JSON.stringify(`Kiln pauses when ${audit ? "this audit" : "phase 2b"} is done.`)})`);
    expect(await page.evaluate(`Array.from(${band}.querySelectorAll('button')).map(b=>b.textContent.trim())`)).toEqual(["Keep going instead"]);
    await page.evaluate(`${band}.querySelector('button').click()`);
    await page.waitFor(`!${band}.querySelector('button').disabled`);
    expect(server.commands).toEqual(["DELETE /api/pause"]);
    expect(snapshot.liveControl.takeover?.state).toBe("released");
    snapshot.pause.pending = false; server.send("snapshot", snapshot);
    await page.waitFor(`!${band}`);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); await server.close(); }
});

it.each(["Phase 2b", "Delivery audit loop 3", "Test audit loop 2"].flatMap(label => [1200, 390].map(width => ({ label, width }))))("shows only a pending end-of-activity pause and its cancel once Pause now has paused $label at $width", async ({ label, width }) => {
  const snapshot = needsYouMessageSnapshot(); const stop = snapshot.needsYou!;
  const audit = label.includes("audit");
  const [title, round] = label.split(" loop ") as [string, string | undefined];
  const key = audit ? "audit-activity" : "2b";
  const liveTarget = { ...target, activityKey: key, sessionId: stop.sessionId! };
  if (audit) snapshot.activities = [...snapshot.phases, { ...snapshot.phases.find(p => p.id === "2b")!, id: key, kind: title.startsWith("Delivery") ? "delivery_audit" : "test_audit", title, round: Number(round), loops: [{ kind: title.startsWith("Delivery") ? "delivery" as const : "test" as const, number: Number(round), limit: 4 }], state: "needs_you" }];
  stop.phaseId = key;
  snapshot.pause.pending = false;
  stop.phaseRecovery = { target: { executionId: "execution", phaseKey: key, sessionId: stop.sessionId!, stoppedAt: stop.stoppedAt, live: liveTarget }, completion: "incomplete" };
  snapshot.liveControl = { target: liveTarget, label, available: false, reason: "Paused.", observedAt: stop.stoppedAt,
    takeover: { target: liveTarget, instructionId: "i", operationId: "o", requestedAt: stop.stoppedAt, releasedAt: stop.stoppedAt, observedAt: stop.stoppedAt, state: "released", reason: "Paused." },
    pauseNow: { phase: "paused", activityKey: key, label: label.toLowerCase(), requestedAt: stop.stoppedAt, releasedAt: stop.stoppedAt, stopped: true, running: [], cancel: { available: false, reason: ALREADY_PAUSED } } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  const page = await chrome.open(server.address, { width, height: 1100 });
  const card = `document.querySelector('[data-pause-band=pending]')`;
  try {
    await page.waitFor(`document.querySelector('.paused-hold')`);
    // Once paused, no pause is offered at all: no Pause now, no Pause after, no stopped-session explanation (AC-PAUSE-03).
    expect(await page.evaluate(`document.querySelector('[data-pause], [data-pause-choice]')`)).toBeNull();
    expect(await page.evaluate(`${card}`)).toBeNull();
    expect(await page.evaluate("document.body.innerText")).not.toMatch(/Pause now|Pause after|Hand it back to Kiln/);
    snapshot.pause.pending = true; server.send("snapshot", snapshot);
    await page.waitFor(`${card}?.querySelector('button') && !${card}.querySelector('button').disabled`);
    expect(await page.evaluate(`${card}.innerText`)).toContain(`Kiln pauses when ${audit ? "this audit" : "phase 2b"} is done.`);
    expect(await page.evaluate(`${card}.querySelector('button').textContent.trim()`)).toBe("Keep going instead");
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    await page.evaluate(`${card}.querySelector('button').click()`);
    await page.waitFor(`!${card}.querySelector('button').disabled`);
    expect(server.commands).toEqual(["DELETE /api/pause"]);
    snapshot.pause.pending = false; server.send("snapshot", snapshot);
    await page.waitFor(`!${card}`);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); await server.close(); }
});
