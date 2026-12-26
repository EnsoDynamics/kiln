// A stopped audit's card on the run page (Kiln Run It Again AC-PAGE-01 to AC-PAGE-06, AC-AGAIN-02,
// as Kiln Follow Your Run UI AC-STOP-05 places it) in the built view against a fixture server: what
// leads it in each state, that it has one solid button, Change, and what the button sends.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import type { LaunchFailure } from "../engine/stopped-phase.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { claudeAgent, inUseAccount, markCompleteOfferSample, RUNNING_NOW, stoppedAuditSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

const ENDED = "It ended before the audit was done";
const COULD_NOT = "Kiln couldn’t start delivery audit loop 1";
const CARD = "[id^='work-']";
const NOTHING = { repositories: [{ name: "acme-shop", commits: [], uncommittedFiles: 0 }], completionPhases: [], reportExists: false, nothingYet: true };
const UNPLACED = { id: "7", title: "Carry the refund window", unplaced: { file: "phase-7-refund-window.md", problem: "phase-7-refund-window.md repeats the ID of another phase." } };
const FAILURE: LaunchFailure = { ran: "claude", folder: "/w", sentence: "Kiln ran `claude` in the worktree, and it stopped before beginning a conversation.", error: "Reading the start time of process 74410 timed out.", at: "2026-10-17T15:44:00Z", launches: 3 };
const neverBegan = (more: Parameters<typeof stoppedAuditSnapshot>[0] = {}) => {
  const snapshot = stoppedAuditSnapshot({ began: false, work: NOTHING, reopen: undefined as never, runAgain: { ...stoppedAuditSnapshot().needsYou!.audit!.runAgain!, startsFrom: "nothing" }, ...more }, { launchFailure: FAILURE, resumeOffered: false });
  delete snapshot.needsYou!.finalMessage;
  return snapshot;
};
const reply = () => stoppedAuditSnapshot({ mainCard: "reply", reopen: { state: "available" }, runAgain: undefined as never }, { resumeOffered: true, resumeCommand: "cd /w\nclaude --resume 1234" });
const open = async (snapshot: Snapshot, options: { width?: number; respond?: Parameters<typeof serveViewFixture>[0]["respond"] } = {}) => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, ...(options.respond ? { respond: options.respond } : {}) });
  const page = await chrome.open(server.address, { width: options.width ?? 1200, height: 1400, clock: RUNNING_NOW, timeZone: "America/New_York" });
  await page.waitFor("document.querySelector('[data-stop-ways]')");
  return { server, page, close: async () => { await page.close(); await server.close(); } };
};
const text = (page: BrowserPage, selector = CARD) => page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)}).innerText.replace(/\\s+/g, ' ')`);
/** The page's solid buttons, by their words. */
const solid = (page: BrowserPage) => page.evaluate<string[]>("[...document.querySelectorAll('main .button.solid')].filter(e => e.offsetParent !== null).map(e => e.innerText.trim())");
const click = (page: BrowserPage, words: string) => page.evaluate(`[...document.querySelectorAll('main button, main summary')].find(e => e.innerText.trim() === ${JSON.stringify(words)}).click()`);
const inOrder = (all: string, parts: string[]) => { let at = -1; for (const part of parts) { const next = all.indexOf(part, at + 1); expect(next, `${part} after ${at}: ${all}`).toBeGreaterThan(at); at = next; } };
/** Kept only when a person asks to look: KILN_SCREENSHOTS=<folder>. */
const shot = async (page: BrowserPage, name: string) => { const folder = process.env.KILN_SCREENSHOTS; if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, `${name}.png`), await page.screenshot()); } };

describe.each([1200, 390])("at %ipx wide", width => {
  it("leads with running the audit again after a session that can't be reopened, in the order the card gives", async () => {
    const { page, close } = await open(stoppedAuditSnapshot(), { width });
    try {
      const all = await text(page);
      inOrder(all, [ENDED, "Audit result recorded", "Not yet", "Claude said last", "I added phase 5",
        "Have Kiln run the audit again", "Kiln starts a new session for this audit in the same worktree and tells it what the earlier one left. The completion phase already added stays, and none is added twice.",
        "The audit's work so far", "1 completion phase added · 1 commit · no report", "It will run on", "Claude Code · Opus 5.5 · high", "Change", "A note for the new session (optional)", "Run the delivery audit again",
        "Kiln can't reopen the earlier conversation: Claude Code has no saved conversation for this session.", "Or finish it in a terminal, then check again", "Starts a new session that is told where the work stands", "Check again", "Read the session"]);
      expect(await solid(page)).toEqual(["Run the delivery audit again"]);
      // No reply beside it, nor a line that says it takes none: the note is what the new session is told.
      expect(await page.evaluate("document.querySelectorAll('[id^=work-] textarea, [id^=work-] input').length")).toBe(1);
      for (const gone of ["Resume", "can’t be messaged"]) expect(all).not.toContain(gone);
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      await shot(page, `run-again-${width}`);
      expect(page.problems).toEqual([]);
    } finally { await close(); }
  });

  it("says the session never began and what Kiln found, and starts the audit's session as it would have", async () => {
    const { page, close } = await open(neverBegan(), { width });
    try {
      const all = await text(page);
      inOrder(all, [COULD_NOT, "it stopped before beginning a conversation", "The session ended before it began the audit, and so did the two Kiln started after it. Nothing was lost.", FAILURE.error, "Audit result recorded", "Have Kiln run the audit again",
        "Kiln starts the audit's session again in the same worktree, exactly as it would have.", "Nothing yet", "Run the delivery audit again"]);
      for (const gone of ["can't reopen", "tried again by itself", "said last"]) expect(all.toLowerCase()).not.toContain(gone.toLowerCase());
      await shot(page, `never-began-${width}`);
    } finally { await close(); }
  });
});

it("changes its card with what Kiln finds, with no reload: Resume, then nothing under a safety problem", async () => {
  const { server, page, close } = await open(reply());
  try {
    let all = await text(page);
    inOrder(all, [ENDED, "Resume", "Or finish it in a terminal, then check again", "claude --resume 1234"]);
    expect(all).not.toContain("Have Kiln run the audit again");
    expect(await solid(page)).toEqual(["Resume"]);
    await shot(page, "reply");

    server.send("snapshot", stoppedAuditSnapshot({ mainCard: "none", runAgain: undefined as never }, { cleanupFailure: "Codex cleanup unresolved: a process may still be running.", checks: [{ name: "Agent process cleanup and dispatch", passed: false, facts: ["A process may still be running."] }] }));
    await page.waitFor(`document.querySelector("${CARD}").innerText.includes('Codex cleanup unresolved')`);
    all = await text(page);
    inOrder(all, [ENDED, "Codex cleanup unresolved", "Agent process cleanup and dispatch", "Or finish it in a terminal, then check again", "Check again"]);
    for (const gone of ["Have Kiln run the audit again", "Resume"]) expect(all).not.toContain(gone);
    expect(await solid(page)).toEqual(["Check again"]);

    // An audit that hasn't started and whose choice moved off its conversation's.
    server.send("snapshot", stoppedAuditSnapshot({ kind: "test_audit", reopen: { state: "available" }, work: { ...NOTHING, repositories: [{ name: "acme-shop", commits: [{ sha: "a", subject: "a" }, { sha: "b", subject: "b" }], uncommittedFiles: 3 }], completionPhases: [UNPLACED], reportExists: true, nothingYet: false } }));
    await page.waitFor("document.querySelector('[data-run-audit-again]')");
    // A completion phase the plan can't place is counted, and the card says why (AC-PAGE-03).
    inOrder(await text(page, "[data-audit-work]"), ["1 completion phase added, not in the phase plan", UNPLACED.unplaced.problem]);
    all = await text(page);
    // A test audit's card is the delivery audit's: how it ended, and the failed checks above its last message (AC-PAGE-01).
    inOrder(all, [ENDED, "Audit result recorded", "Claude said last", "I added phase 5", "Have Kiln run the audit again"]);
    inOrder(all, ["so work already committed is kept and not done twice.", "2 commits · 3 files not committed · report written", "Run the test audit again", "This audit hasn't started, and its model choice is no longer the one the earlier conversation ran on, so it isn't reopened."]);
    // A conversation Kiln won't hand to an agent, with the command that fixes it (AC-CARRY-02 in Kiln Run Restart).
    server.send("snapshot", stoppedAuditSnapshot({ reopen: { state: "unavailable", reason: "unsafe", path: "/home/a/1.jsonl", defects: ["writable_by_others"], fixCommand: "chmod go-w /home/a/1.jsonl" } }));
    await page.waitFor("document.querySelector('[data-not-reopened]')?.innerText.includes('chmod go-w /home/a/1.jsonl')");
    // A test audit no launch of which began.
    server.send("snapshot", neverBegan({ kind: "test_audit" }));
    await page.waitFor(`document.querySelector("${CARD}").innerText.includes('ended before it began the audit')`);
    inOrder(await text(page), ["Kiln couldn’t start", "The session ended before it began the audit, and so did the two Kiln started after it. Nothing was lost.", FAILURE.error, "Audit result recorded", "Have Kiln run the audit again", "Run the test audit again"]);
    // A failed launch after a conversation: its last message stands below what Kiln found.
    const later = neverBegan({ reopen: { state: "unavailable", reason: "missing" }, earlierMessage: "The staging job is blocked.", earlierAgent: "Codex" });
    later.needsYou!.conversationMessage = { finalMessage: "The staging job is blocked.", endedAt: "2026-10-17T15:40:00Z", sessionId: "earlier", line: 3 };
    server.send("snapshot", later);
    await page.waitFor(`document.querySelector("${CARD}").innerText.includes('The staging job is blocked.')`);
    inOrder(await text(page), [FAILURE.error, "Codex said last", "The staging job is blocked.", "Have Kiln run the audit again"]);

    // A Resume interrupted before it had its prompt: when that was, above the earlier message, with Resume still there (AC-PAGE-01).
    const cut = reply(); Object.assign(cut.needsYou!, { stoppedAt: "2026-10-17T15:44:00Z", interrupted: { at: "2026-10-17T15:44:00Z", atIsLastOutput: false } });
    delete cut.needsYou!.finalMessage; Object.assign(cut.needsYou!.audit!, { began: false, earlierMessage: "Which staging job?" });
    cut.needsYou!.conversationMessage = { finalMessage: "Which staging job?", endedAt: "2026-10-17T15:40:00Z", sessionId: "earlier", line: 3 };
    server.send("snapshot", cut);
    await page.waitFor(`document.querySelector("${CARD}").innerText.includes('Which staging job?')`);
    inOrder(await text(page), ["interrupted", "Claude said last", "Which staging job?", "Resume"]);
    expect(await text(page)).not.toContain("before it began the audit");

    // Once a check the person asked for still finds something missing, going on without it is offered, never solid (AC-PAGE-05).
    server.send("snapshot", stoppedAuditSnapshot({}, { markComplete: { ...markCompleteOfferSample(), label: "Mark delivery audit complete" }, checkedAt: "2026-10-17T15:50:00Z", rowsAreCompletionChecks: true, checkRun: { id: "run-2b-recheck", at: "2026-10-17T15:50:00Z", origin: "recheck", askedBy: "person", finished: true } as never }));
    await page.waitFor(`document.querySelector("${CARD}").innerText.includes('Mark delivery audit complete')`);
    expect(await solid(page)).toEqual(["Run the delivery audit again"]);

    // Stopped because its conversation couldn't be reopened, which Check again then found it can be: the terminal command reopens it too (AC-PAGE-06).
    const back = reply(); Object.assign(back.needsYou!, { kind: "not_resumable", stoppedAt: "2026-10-17T15:30:00Z" });
    server.send("snapshot", back);
    await page.waitFor("!document.querySelector('[data-run-audit-again]')");
    expect(await solid(page)).toEqual(["Resume"]);
    all = await text(page);
    expect(all).toContain("claude --resume 1234"); expect(all).not.toContain("Starts a new session");
    await click(page, "Check again");
    await expect.poll(() => server.commands.some(one => one.startsWith("POST /api/check-again"))).toBe(true);
  } finally { await close(); }
});

it("keeps a person's items on the page, with the audit's own way on still its one solid button", async () => {
  const snapshot = neverBegan();
  snapshot.items = [{ id: "item-1", kind: "business_question", problem: "Which refund window applies?", action: "Decide it.", waitsOn: "The audit.", listedBy: { activityId: "da1", label: "Delivery audit loop 1" } }] as never;
  const { page, close } = await open(snapshot);
  try {
    expect(await text(page, "main")).toContain("Which refund window applies?");
    inOrder(await text(page), ["Kiln needs you for one thing", "The session ended before it began the audit", "Audit result recorded", "Have Kiln run the audit again"]);
    expect(await solid(page)).toEqual(["Run the delivery audit again"]);
    await shot(page, "items");
  } finally { await close(); }
});

it("holds a choice made with Change on the page, asks whether it could launch, and sends it with the note once", async () => {
  const sent: { command: string; body: unknown; id: string | undefined }[] = [];
  let previews: unknown[] = [
    { ok: true, available: false, reason: "Claude Code can't be used here.", choice: { agentId: "claude_code", agent: "Claude Code", model: "sonnet", modelName: "Sonnet 5.5", effort: "low" } },
    { ok: true, available: true, choice: { agentId: "claude_code", agent: "Claude Code", model: "sonnet", modelName: "Sonnet 5.5", effort: "low" } },
  ];
  let answer!: () => void; const held = new Promise<void>(resolve => { answer = resolve; });
  const blocked = stoppedAuditSnapshot({ runAgain: { ...stoppedAuditSnapshot().needsYou!.audit!.runAgain!, available: false, reason: "Opus 5.5 isn't available." } });
  const { server, page, close } = await open(blocked, { respond: async (command, body, headers) => {
    sent.push({ command, body: body ? JSON.parse(body) : undefined, id: headers["x-kiln-command-id"] as string | undefined });
    if (command.endsWith("/preview")) return { status: 200, body: previews.shift() };
    await held; return { status: 409, body: { ok: false, code: "choice_unavailable", reason: "Sonnet 5.5 needs a sign-in." } };
  } });
  const runButton = "[...document.querySelectorAll('[data-run-audit-again] button')].find(b => /^(Run the|Starting)/.test(b.innerText.trim()))";
  const segment = (label: string, value: string) => `document.querySelector('[data-run-audit-again] [aria-label=${label}] [data-value=${value}]')`;
  const pickModel = async (value: string, effort: string) => {
    await page.evaluate(`${segment("Model", value)}.click()`);
    await page.waitFor(`${segment("Model", value)}.getAttribute('aria-pressed') === 'true'`);
    await page.evaluate(`${segment("Effort", effort)}.click()`);
  };
  try {
    expect(await page.evaluate(`${runButton}.disabled`)).toBe(true);
    expect(await text(page, "[data-unavailable]")).toBe("Opus 5.5 isn't available.");
    await click(page, "Change");
    await page.waitFor("document.querySelector('[data-run-audit-again] [data-model-editor]')");
    await shot(page, "change-open");
    expect(await solid(page)).toEqual(["Run the delivery audit again"]);
    await pickModel("sonnet", "low");
    await click(page, "Done");
    await page.waitFor("document.querySelector('[data-runs-on]').innerText.includes('Sonnet 5.5 · low')");
    expect(sent).toEqual([{ command: "POST /api/run-audit-again/preview", body: { choice: { agentId: "claude_code", model: "sonnet", effort: "low" } }, id: undefined }]);
    expect(await page.evaluate(`${runButton}.disabled`)).toBe(true);
    expect(await text(page, "[data-unavailable]")).toBe("Claude Code can't be used here.");
    // The agent's facts change under the held pick, so the page asks again and the button is back.
    const signedIn = structuredClone(blocked); signedIn.agents = [claudeAgent(inUseAccount(blocked), { version: "2.2.0" } as never)];
    server.send("snapshot", signedIn);
    await page.waitFor(`!${runButton}.disabled`);
    expect(sent).toHaveLength(2);

    await page.evaluate("(() => { const e = document.querySelector('[data-run-audit-again] textarea'); e.value = 'The staging job is fixed.'; e.dispatchEvent(new Event('input', { bubbles: true })); })()");
    await page.evaluate(`(() => { const b = ${runButton}; b.click(); b.click(); })()`);
    await page.waitFor(`${runButton}.innerText.includes('Starting')`);
    // Nothing else on the page can be pressed while it starts.
    expect(await page.evaluate("[...document.querySelectorAll('[id^=work-] button.button')].filter(b => !b.disabled && b.innerText.trim()).map(b => b.innerText.trim())")).toEqual([]);
    answer();
    await page.waitFor("document.querySelector('[data-run-audit-again]').innerText.includes('Sonnet 5.5 needs a sign-in.')");
    expect(sent.slice(2)).toEqual([{ command: "POST /api/run-audit-again", body: { note: "The staging job is fixed.", choice: { agentId: "claude_code", model: "sonnet", effort: "low" } }, id: expect.anything() }].map(one => ({ ...one, id: sent[2]!.id })));

    // Confirming what the audit already runs on holds no choice.
    await click(page, "Change");
    await page.waitFor("document.querySelector('[data-run-audit-again] [data-model-editor]')");
    await pickModel("opus", "high");
    await click(page, "Done");
    await page.waitFor("document.querySelector('[data-runs-on]').innerText.includes('Opus 5.5 · high')");
    expect(await text(page, "[data-unavailable]")).toBe("Opus 5.5 isn't available.");
    previews = [];
    expect(sent).toHaveLength(3);
    expect(page.problems.filter(one => !one.includes("409"))).toEqual([]);
  } finally { answer(); await close(); }
});

it.each([
  { agent: "Codex", modelName: "GPT-6.1 Sol", preset: "gpt-6.1-sol", choice: { agentId: "codex", model: "gpt-6.1-sol", effort: "high" }, line: "Codex · GPT-6.1 Sol · high" },
  // Cursor CLI's choice is a preset, sent as its model and parameters.
  { agent: "Cursor CLI", modelName: "Composer 2.5 · fast=false", preset: "composer-2.5[fast=false]", choice: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, line: "Composer 2.5 · fast=false" },
])("offers every agent the Audits choice offers, and holds and sends a pick on $agent (AC-PAGE-04)", async ({ agent, modelName, preset, choice, line }) => {
  const sent: unknown[] = [];
  const snapshot = stoppedAuditSnapshot();
  const installed = { installed: true, pending: false, neededBy: { activities: [], fallbackOnly: false } };
  snapshot.agents = [...snapshot.agents,
    { agentId: "codex", agent: "Codex", ...installed, models: [{ value: "gpt-6.1-sol", displayName: "GPT-6.1 Sol", efforts: ["high", "low"], defaultEffort: "low" }] },
    { agentId: "cursor", agent: "Cursor CLI", ...installed, models: [{ value: "composer-2.5[fast=false]", displayName: "Composer 2.5 · fast=false", efforts: [] }] },
    { agentId: "antigravity", agent: "Antigravity CLI", ...installed, models: [{ value: "gemini-neon", displayName: "Gemini 4 Neon", efforts: ["high", "medium"], defaultEffort: "high" }] }];
  const { page, close } = await open(snapshot, { respond: async (_command, body) => {
    sent.push(JSON.parse(body));
    return { status: 200, body: { ok: true, available: true, choice: { ...choice, agent, modelName } } };
  } });
  try {
    await click(page, "Change");
    await page.waitFor("document.querySelector('[data-run-audit-again] [data-model-editor]')");
    expect(await page.evaluate("[...document.querySelectorAll('[data-run-audit-again] [aria-label=Provider] button')].map(e => e.dataset.value)")).toEqual(["claude_code", "codex", "cursor", "antigravity"]);
    await page.evaluate(`document.querySelector('[data-run-audit-again] [data-value=${choice.agentId}]').click()`);
    const model = `[...document.querySelectorAll('[data-run-audit-again] button')].find(e => e.dataset.value === ${JSON.stringify(preset)})`;
    await page.waitFor(`!!${model}`);
    await page.evaluate(`${model}.click()`);
    if ("effort" in choice) await page.evaluate(`document.querySelector('[data-run-audit-again] [aria-label=Effort] [data-value=${choice.effort}]').click()`);
    await click(page, "Done");
    await page.waitFor(`document.querySelector('[data-runs-on]').innerText.includes(${JSON.stringify(line)})`);
    expect(sent).toEqual([{ choice }]);
    await page.waitFor("!document.querySelector('[data-run-audit-again] .button.solid').disabled");
    await click(page, "Run the delivery audit again");
    await page.waitFor("!document.querySelector('[data-run-audit-again] [aria-busy=true]')");
    expect(sent).toEqual([{ choice }, { choice }]);
    expect(page.problems).toEqual([]);
  } finally { await close(); }
});
