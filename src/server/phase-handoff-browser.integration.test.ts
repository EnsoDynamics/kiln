import { inUse, useAgent, withBillingCards } from "../test-support/sample-snapshots.js";
import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { needsYouMessageSnapshot, PHASE_DETAIL_LINES } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";
import { boundPort } from "../test-support/os-ports.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const click = (page: BrowserPage, label: string) => page.evaluate(`[...document.querySelectorAll('button,a')].find(e => e.textContent.trim() === ${JSON.stringify(label)}).click()`);
const words = (page: BrowserPage, text: string) => page.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`);
const draft = (page: BrowserPage, text: string) => page.evaluate(`(() => { const input = document.querySelector('textarea'); input.value = ${JSON.stringify(text)}; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
function fixture(agent: "Claude Code" | "Codex") {
  const snapshot = needsYouMessageSnapshot();
  const stop = snapshot.needsYou!;
  stop.agent = agent; stop.agentId = agent === "Codex" ? "codex" : "claude_code";
  stop.phaseRecovery = { target: { executionId: "execution", phaseKey: stop.phaseId, sessionId: stop.sessionId!, stoppedAt: stop.stoppedAt }, completion: "incomplete", attemptStartedAt: "2026-10-17T14:58:00Z" };
  stop.freshSessionCommand = `cd '/saved worktree' && ${agent === "Codex" ? "codex" : "claude"}`;
  stop.finalMessage = "Should I keep <optional> exactly as written?\n\nNo changes yet.";
  stop.resumePrompt = "Retired saved-conversation recovery instructions.";
  stop.resumeCommand = agent === "Codex" ? "cd '/saved worktree' && codex resume 'saved-thread'" : "cd '/saved worktree' && claude --resume 'saved-session'";
  useAgent(snapshot, stop.agentId ?? "claude_code");
  inUse(snapshot).billing = { executionId: "fixture", pending: false, canLaunch: true, lastLaunch: { agentId: stop.agentId, route: "subscription", email: "fixture@example.test", observedAt: stop.stoppedAt, approved: true, sources: [], diagnostics: [] } };
  return withBillingCards(snapshot);
}

/** What the stopped work's card says, and one of its buttons. */
const CARD = `document.querySelector('[data-work-card="needs_you"]')`;
const button = (label: string) => `[...${CARD}.querySelectorAll('button')].find(e => e.textContent.trim() === ${JSON.stringify(label)})`;
const checkedAt = `document.querySelector('[data-checked]').textContent`;

it.each(["Claude Code", "Codex"] as const)("preserves %s drafts, separates payloads, focuses completion choice and retries Check again", async agent => {
  const snapshot = fixture(agent); const stop = snapshot.needsYou!; const target = stop.phaseRecovery!.target;
  let outcome = "already_complete"; let failed = false; let gate: Promise<void> | undefined;
  const options = { port: 0, folder: "customer-returns", snapshot, output: PHASE_DETAIL_LINES, respond: async () => { await gate; return { status: failed ? 503 : 200, body: failed ? { ok: false, reason: "Repository unavailable" } : { ok: true, outcome, target } }; } };
  let server: ViewFixtureServer = await serveViewFixture(options);
  const page = await chrome.open(server.address, { width: 1200, height: 1000 });
  try {
    await words(page, "Should I keep <optional> exactly as written?");
    // One card, with Resume and its reply, then the terminal command, then Check again (Kiln Follow Your Run UI AC-STOP-01).
    const inOrder = await page.evaluate<number[]>(`["textarea", "[data-resume]", "[data-command]", "[data-check-again]"].map(one => ${CARD}.querySelector(one).getBoundingClientRect().top)`);
    expect([...inOrder].sort((one, other) => one - other)).toEqual(inOrder);
    const reply = "  Preserve my exact draft.\nDo not send on Check again.  "; await draft(page, reply);
    await page.evaluate("Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copiedCommand = text; } } })");
    await page.evaluate(`${CARD}.querySelector('[aria-label="Copy the command"]').click()`); expect(server.commands).toHaveLength(0);
    expect(await page.evaluate("window.copiedCommand")).toBe(stop.resumeCommand);
    const card = await page.evaluate<string>(`${CARD}.innerText`);
    expect(card).not.toContain(stop.resumePrompt);
    expect(card).not.toMatch(/recovery prompt|copy a prompt/i);
    // The reply is kept while the person reads the session and comes back.
    await click(page, "Read the session"); await page.waitFor("document.querySelector('section.output')");
    await page.navigate("history.back()"); await page.waitFor(`${CARD} && !document.querySelector('section.output')`);
    expect(await page.evaluate("document.querySelector('textarea').value")).toBe(reply);
    await draft(page, ""); await click(page, "Resume"); await words(page, "already complete");
    expect(JSON.parse(server.commands.at(-1)!.split(" /api/resume ")[1]!)).toEqual({ target, bringUpToDate: false });
    expect(await page.evaluate("document.activeElement.textContent")).toContain("already complete");
    await click(page, "Go back"); await draft(page, reply);
    await click(page, "Send and resume"); await words(page, "Advance without sending reply");
    expect(JSON.parse(server.commands.at(-1)!.split(" /api/resume ")[1]!)).toEqual({ target, note: reply, bringUpToDate: false });
    await click(page, "Go back"); await words(page, "Your reply has not been sent");
    expect(await page.evaluate("document.querySelector('textarea').value")).toBe(reply);
    const previousTime = await page.evaluate<string>(checkedAt);
    failed = true;
    await click(page, "Send and resume");
    await page.waitFor(`document.querySelector('.reply').innerText.includes('Repository unavailable')`);
    expect(await page.evaluate("document.querySelector('textarea').value")).toBe(reply);
    await click(page, "Check again"); await page.waitFor(`document.querySelector('.check').innerText.includes('Repository unavailable')`);
    expect(JSON.parse(server.commands.at(-1)!.split(" /api/check-again ")[1]!)).toEqual({ target, intent: "verify" });
    expect(await page.evaluate("document.body.innerText.split('Repository unavailable').length - 1")).toBe(1);
    expect(await page.evaluate("document.querySelector('textarea').value")).toBe(reply);
    expect(await page.evaluate(checkedAt)).toBe(previousTime);
    failed = false; outcome = "still_stopped";
    let release!: () => void; gate = new Promise<void>(resolve => { release = resolve; });
    await click(page, "Check again"); await words(page, "Checking…");
    expect(await page.evaluate("[document.querySelector('[data-resume]'), document.querySelector('[data-check-again]')].every(e => e.disabled)")).toBe(true);
    // The person's check found the same as before (AC-STOP-01).
    stop.checkedAt = new Date("2026-10-26T20:01:02Z").toISOString(); stop.checkRun = { id: "check-2", at: stop.checkedAt, origin: "recheck", finished: true, askedBy: "person", unchanged: true };
    server.send("snapshot", snapshot); release(); gate = undefined;
    await words(page, "Nothing has changed.");
    expect(await page.evaluate(checkedAt)).not.toBe(previousTime);
    outcome = "already_complete";
    await click(page, "Send and resume"); await words(page, "already complete");
    outcome = "still_stopped";
    await click(page, "Advance without sending reply"); await page.waitFor("document.querySelector('[data-resume]') && !document.querySelector('[data-already-complete]')");
    expect(JSON.parse(server.commands.at(-1)!.split(" /api/check-again ")[1]!)).toEqual({ target, intent: "advance", withoutSendingReply: true });
    await server.close(); await words(page, "Disconnected");
    // The text not sent yet stays on the page, where nothing can be sent until Kiln is back (Kiln Follow Your Run UI, "When the Connection Is Lost").
    expect(await page.evaluate("document.querySelector('textarea').matches(':disabled') && document.querySelector('textarea').value")).toBe(reply);
    expect(await page.evaluate(`!!${CARD}.querySelector('[data-command]')`)).toBe(false);
    server = await serveViewFixture({ ...options, port: boundPort(server.address) }); await page.waitFor("!document.querySelector('textarea').matches(':disabled')");
    expect(await page.evaluate("document.querySelector('textarea').value")).toBe(reply);
    // Deferred launch refusal changes the target but never started a new provider turn.
    stop.phaseRecovery!.target = { ...target, stoppedAt: "2026-10-26T21:01:00Z" };
    server.send("snapshot", snapshot); await words(page, "Your reply has not been sent");
    expect(await page.evaluate("document.querySelector('textarea').value")).toBe(reply);
    // A late response for the old target cannot reopen its choice on a new stopped turn.
    outcome = "already_complete";
    gate = new Promise<void>(resolve => { release = resolve; });
    await click(page, "Send and resume");
    await page.waitFor("document.querySelector('[data-resume]').disabled");
    // A new actual turn in the same conversation must not inherit an old reply.
    stop.phaseRecovery!.target = { ...target, stoppedAt: "2026-10-26T21:02:00Z" };
    stop.phaseRecovery!.attemptStartedAt = "2026-10-26T21:01:30Z";
    server.send("snapshot", snapshot); await page.waitFor("document.querySelector('textarea').value === ''");
    release(); gate = undefined;
    await page.evaluate("new Promise(resolve => setTimeout(resolve, 200))");
    expect(await page.evaluate("document.querySelector('[data-already-complete]') === null")).toBe(true);
    expect(await page.evaluate("document.querySelector('textarea').value")).toBe("");
    expect(page.problems.filter(problem => !problem.includes('status of 503 (Service Unavailable)') && !problem.includes('net::ERR_INCOMPLETE_CHUNKED_ENCODING') && !problem.includes('net::ERR_CONNECTION_REFUSED'))).toEqual([]);
  } finally { await page.close(); await server.close(); }
});

it.each(["Claude Code", "Codex"] as const)("fits a %s stop and its completion choice on a phone, and offers a new session's command once its history is gone", async agent => {
  const snapshot = fixture(agent); const stop = snapshot.needsYou!;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async () => ({ status: 200, body: { ok: true, outcome: "already_complete", target: stop.phaseRecovery!.target } }) });
  const page = await chrome.open(server.address, { width: 390, height: 844 });
  try {
    await page.waitFor(button("Resume"));
    expect(await page.evaluate("!!(document.querySelector('#run-cards').compareDocumentPosition(document.querySelector('[data-accounts]')) & Node.DOCUMENT_POSITION_FOLLOWING)")).toBe(true);
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    await click(page, "Resume"); await words(page, "already complete");
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    await click(page, "Go back");
    stop.resumeOffered = false; delete stop.resumeCommand; delete stop.finalMessage;
    stop.resumeError = "Saved history is unavailable."; stop.lastLines = PHASE_DETAIL_LINES.slice(-3);
    server.send("snapshot", snapshot); await words(page, "Saved history is unavailable."); await words(page, "Starts a new session that is told where the work stands");
    expect(await page.evaluate(`!!(${button("Resume")})`)).toBe(false);
    expect(await page.evaluate<string>(`${CARD}.querySelector('[data-command]').dataset.command`)).toContain(agent === "Codex" ? "&& codex " : "&& claude ");
    // With no message from the session, its last lines of output show (Kiln v1 AC-STOP-02).
    expect(await page.evaluate("document.querySelectorAll('[data-last-output] .lines > *').length")).toBeGreaterThan(0);
    expect(await page.evaluate(`!!(${button("Check again")})`)).toBe(true);
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); await server.close(); }
});

it("reuses the same browser instruction after an accepted response is lost and the token changes", async () => {
  const snapshot = fixture("Claude Code"); snapshot.controlToken = "execution:original-token";
  const requests: { id: string; token: string }[] = []; const effects = new Set<string>();
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async (_command, _body, headers) => {
    const request = { id: String(headers["x-kiln-command-id"]), token: String(headers["x-kiln-status"]) }; requests.push(request); effects.add(request.id);
    if (requests.length === 2) return { status: 409, body: { ok: false, code: "operation_indeterminate", reason: "The original instruction still has an unknown outcome." } };
    return { status: 200, body: { ok: true, outcome: "already_complete", target: snapshot.needsYou!.phaseRecovery!.target } };
  } });
  const page = await chrome.open(server.address);
  try {
    await page.waitFor(button("Resume")); await draft(page, "One literal reply");
    await page.evaluate(`(() => { const original = window.fetch; let dropped = false; window.fetch = async (...args) => { const response = await original(...args); if (args[0] === '/api/resume' && !dropped) { dropped = true; throw new Error('Simulated lost response after acceptance'); } return response; }; })()`);
    await click(page, "Send and resume"); await words(page, "may have been accepted");
    snapshot.controlToken = "execution:new-token"; snapshot.needsYou!.finalMessage = "Refreshed observation"; server.send("snapshot", snapshot); await words(page, "Refreshed observation");
    await click(page, "Send and resume"); await words(page, "still has an unknown outcome");
    await click(page, "Send and resume"); await words(page, "already complete");
    expect(requests).toEqual([requests[0], requests[0], requests[0]]); expect(requests[0]!.token).toBe("execution:original-token"); expect(requests[0]!.id).toMatch(/^[a-f0-9-]{36}$/); expect(effects.size).toBe(1);
  } finally { await page.close(); await server.close(); }
});

it("shows no workspace controls on a stop, with or without a conversation to hand back", async () => {
  for (const handoff of [true, false]) {
    const snapshot = fixture("Codex"); const stop = snapshot.needsYou!;
    if (!handoff) delete stop.phaseRecovery;
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
    const page = await chrome.open(server.address, { width: 390, height: 900 });
    try {
      await words(page, "Everything committed");
      expect(await page.evaluate("document.body.innerText")).not.toMatch(/Stayed in the workspace|Accept workspace uncertainty|Workspace evidence details|changes outside the workspace/);
      expect(await page.evaluate("document.querySelectorAll('.accept-uncertainty, .confirmation, #outside-dealt-with').length")).toBe(0);
      expect(server.commands).toEqual([]);
      writeFileSync(`/tmp/kiln-completion-checks-${handoff ? "handoff" : "recovery"}.png`, await page.screenshot());
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  }
});

it("advances without creating a persistent verification success notice", async () => {
  const snapshot = fixture("Claude Code");
  const target = snapshot.needsYou!.phaseRecovery!.target;
  inUse(snapshot).billing!.executionId = target.executionId;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async () => ({ status: 200, body: { ok: true, outcome: "advanced", target } }) });
  const page = await chrome.open(server.address, { width: 1200, height: 900 });
  try {
    await page.waitFor(button("Check again"));
    await click(page, "Check again");
    await page.waitFor("!document.querySelector('[data-check-again]').disabled");
    expect(server.commands).toHaveLength(1);
    expect(await page.evaluate("document.body.innerText")).not.toContain("verified and accepted");
    expect(await page.evaluate("document.querySelector('.command-notice button.dismiss')")).toBeNull();
    expect(page.problems).toEqual([]);
  } finally { await page.close(); await server.close(); }
});
