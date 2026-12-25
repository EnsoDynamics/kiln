// A stopped audit's page (Kiln Run It Again AC-PAGE-01 to AC-PAGE-06, AC-AGAIN-02, mockup states 1
// to 5) in the built view against a fixture server: what leads it in each state, that it has one
// solid button, Change, and what the button sends.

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

const HEADLINE = "The audit ended before its work was resolved.";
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
  await page.waitFor("document.querySelector('[data-stopped-audit]')");
  return { server, page, close: async () => { await page.close(); await server.close(); } };
};
const text = (page: BrowserPage, selector = "[data-stopped-audit]") => page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)}).innerText.replace(/\\s+/g, ' ')`);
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
      inOrder(all, [HEADLINE, "This is how the session ended.", "WHY KILN STOPPED", "Audit result recorded", "LAST MESSAGE FROM CLAUDE CODE", "I added phase 5", "Full session output",
        "Have Kiln run the audit again", "Kiln starts a new session for this audit in the same worktree and tells it what the earlier one left. The completion phase already added stays, and none is added twice.",
        "The audit's work so far", "1 completion phase added · 1 commit · no report", "It will run on", "Claude Code · Opus 5.5 · high", "Change", "A note for the new session (optional)", "Run the delivery audit again",
        "Kiln can't reopen the earlier conversation: Claude Code has no saved conversation for this session.", "Or run it yourself in a terminal", "ALSO CHECKED WHEN KILN STOPPED", "Everything committed", "Pushed", "Check again", "Mark delivery audit complete"]);
      expect(await solid(page)).toEqual(["Run the delivery audit again"]);
      // No reply card, and no terminal step outside the closed section (AC-PAGE-06).
      for (const gone of ["Reply and continue in Kiln", "Pick it up yourself", "Copy prompt"]) expect(all).not.toContain(gone);
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      await shot(page, `run-again-${width}`);
      await click(page, "Or run it yourself in a terminal");
      inOrder(await text(page, "[data-terminal-steps]"), ["Start a fresh Claude Code session in the worktree", "Carry on with the assigned Delivery audit", "Copy prompt", "Finish the assigned audit", "Come back and check again"]);
      expect(await text(page, "[data-terminal-steps]")).not.toMatch(/resume/i);
      expect(await solid(page)).toEqual(["Run the delivery audit again"]);
      await shot(page, `terminal-open-${width}`);
      expect(page.problems).toEqual([]);
    } finally { await close(); }
  });

  it("says the session never began and what Kiln found, and starts the audit's session as it would have", async () => {
    const { page, close } = await open(neverBegan(), { width });
    try {
      const all = await text(page);
      inOrder(all, [HEADLINE, "The session ended before it began the audit, and so did the two Kiln started after it. Nothing was lost.", "WHY KILN STOPPED", "Audit result recorded", "WHAT KILN FOUND", FAILURE.error, "Have Kiln run the audit again",
        "Kiln starts the audit's session again in the same worktree, exactly as it would have.", "Nothing yet", "Run the delivery audit again"]);
      for (const gone of ["Full session output", "can't reopen", "tried again by itself", "Last message"]) expect(all.toLowerCase()).not.toContain(gone.toLowerCase());
      await shot(page, `never-began-${width}`);
    } finally { await close(); }
  });
});

it("changes its main card with what Kiln finds, with no reload: Resume, then nothing under a safety problem", async () => {
  const { server, page, close } = await open(reply());
  try {
    let all = await text(page);
    inOrder(all, [HEADLINE, "Reply and continue in Kiln", "Resume", "Or run it yourself in a terminal"]);
    expect(all).not.toContain("Have Kiln run the audit again");
    expect(await solid(page)).toEqual(["Resume"]);
    await click(page, "Or run it yourself in a terminal");
    expect(await text(page, "[data-terminal-steps]")).toContain("claude --resume 1234");
    await shot(page, "reply");

    server.send("snapshot", stoppedAuditSnapshot({ mainCard: "none", runAgain: undefined as never }, { cleanupFailure: "Codex cleanup unresolved: a process may still be running.", checks: [{ name: "Agent process cleanup and dispatch", passed: false, facts: ["A process may still be running."] }] }));
    await page.waitFor("document.querySelector('[data-stopped-audit=none]')");
    all = await text(page);
    inOrder(all, [HEADLINE, "Agent process cleanup and dispatch", "Codex cleanup unresolved", "Or run it yourself in a terminal", "Check again"]);
    for (const gone of ["Have Kiln run the audit again", "Resume"]) expect(all).not.toContain(gone);
    expect(await solid(page)).toEqual([]);

    // An audit that hasn't started and whose choice moved off its conversation's.
    server.send("snapshot", stoppedAuditSnapshot({ kind: "test_audit", reopen: { state: "available" }, work: { ...NOTHING, repositories: [{ name: "acme-shop", commits: [{ sha: "a", subject: "a" }, { sha: "b", subject: "b" }], uncommittedFiles: 3 }], completionPhases: [UNPLACED], reportExists: true, nothingYet: false } }));
    await page.waitFor("document.querySelector('[data-stopped-audit=run_again]')");
    // A completion phase the plan can't place is counted, and the card says why (AC-PAGE-03).
    inOrder(await text(page, "[data-audit-work]"), ["1 completion phase added, not in the phase plan", UNPLACED.unplaced.problem]);
    all = await text(page);
    // A test audit's page is the delivery audit's: the headline, how it ended, and the failed checks above its last message (AC-PAGE-01).
    inOrder(all, [HEADLINE, "This is how the session ended.", "WHY KILN STOPPED", "Audit result recorded", "LAST MESSAGE FROM CLAUDE CODE", "I added phase 5", "Full session output", "Have Kiln run the audit again"]);
    inOrder(all, ["so work already committed is kept and not done twice.", "2 commits · 3 files not committed · report written", "Run the test audit again", "This audit hasn't started, and its model choice is no longer the one the earlier conversation ran on, so it isn't reopened.", "Mark test audit complete"]);
    // A conversation Kiln won't hand to an agent, with the command that fixes it (AC-CARRY-02 in Kiln Run Restart).
    server.send("snapshot", stoppedAuditSnapshot({ reopen: { state: "unavailable", reason: "unsafe", path: "/home/a/1.jsonl", defects: ["writable_by_others"], fixCommand: "chmod go-w /home/a/1.jsonl" } }));
    await page.waitFor("document.querySelector('[data-not-reopened]')?.innerText.includes('chmod go-w /home/a/1.jsonl')");
    // A test audit no launch of which began.
    server.send("snapshot", neverBegan({ kind: "test_audit" }));
    await page.waitFor("document.querySelector('[data-never-began]')");
    inOrder(await text(page), [HEADLINE, "The session ended before it began the audit, and so did the two Kiln started after it. Nothing was lost.", "WHY KILN STOPPED", "Audit result recorded", "WHAT KILN FOUND", FAILURE.error, "Have Kiln run the audit again", "Run the test audit again"]);
    // A failed launch after a conversation: its last message stands below what Kiln found.
    server.send("snapshot", neverBegan({ reopen: { state: "unavailable", reason: "missing" }, earlierMessage: "The staging job is blocked.", earlierAgent: "Codex" }));
    await page.waitFor("document.querySelector('[data-stopped-audit]').innerText.includes('The staging job is blocked.')");
    inOrder(await text(page), ["WHAT KILN FOUND", "LAST MESSAGE FROM CODEX", "The staging job is blocked.", "Have Kiln run the audit again"]);

    // A Resume interrupted before it had its prompt: when that was, above the earlier message, with Resume still there (AC-PAGE-01).
    const cut = reply(); Object.assign(cut.needsYou!, { stoppedAt: "2026-10-17T15:44:00Z", interrupted: { at: "2026-10-17T15:44:00Z", atIsLastOutput: false } });
    delete cut.needsYou!.finalMessage; Object.assign(cut.needsYou!.audit!, { began: false, earlierMessage: "Which staging job?" });
    server.send("snapshot", cut);
    await page.waitFor("document.querySelector('[data-stopped-audit=reply]')?.innerText.includes('Which staging job?')");
    inOrder(await text(page), ["Kiln was interrupted at 11:44 AM while this session was working", "LAST MESSAGE FROM CLAUDE CODE", "Which staging job?", "Reply and continue in Kiln", "Resume"]);
    expect(await page.evaluate("document.querySelector('[data-never-began]') === null")).toBe(true);

    // A session with no last message shows its last lines, and once a check has run Mark complete is offered, never solid (AC-PAGE-05).
    const silent = stoppedAuditSnapshot({}, { markComplete: { ...markCompleteOfferSample(), label: "Mark delivery audit complete" }, lastLines: [{ sequence: 1, time: "2026-10-17T15:43:00Z", kind: "text", text: "Reading the staging job." }] as never });
    delete silent.needsYou!.finalMessage; server.send("snapshot", silent);
    await page.waitFor("document.querySelector('[data-stopped-audit]').innerText.includes('Reading the staging job.')");
    expect(await text(page)).toContain("Full session output");
    expect(await solid(page)).toEqual(["Run the delivery audit again"]);
    const mark = "[...document.querySelectorAll('.column-side button')].find(e => e.innerText.trim() === 'Mark delivery audit complete')";
    expect(await page.evaluate(`${mark}.disabled`)).toBe(false);
    await page.evaluate(`${mark}.click()`);
    await page.waitFor(`${mark}?.disabled === false`);
    expect(server.commands.filter(one => one.startsWith("POST /api/mark-complete"))).toEqual([`POST /api/mark-complete ${JSON.stringify({ checkRunId: "run-2b-recheck" })}`]);
    // Once a check of its completion checks has run, the passing ones carry that name, as on every other stop (AC-STOPCHECK-03 in Kiln Checks at a Stop).
    server.send("snapshot", stoppedAuditSnapshot({}, { rowsAreCompletionChecks: true, checkedAt: "2026-10-17T15:50:00Z", checkRun: { id: "run-2", at: "2026-10-17T15:50:00Z", origin: "recheck", finished: true } as never }));
    await page.waitFor("document.querySelector('[data-stopped-audit]').innerText.includes('Checked again')");
    all = await text(page);
    inOrder(all, ["WHY KILN STOPPED", "Audit result recorded", "Have Kiln run the audit again", "COMPLETION CHECKS", "Everything committed", "Pushed", "Checked again 11:50 AM."]);
    expect(all).not.toContain("ALSO CHECKED WHEN KILN STOPPED");

    // Stopped because its conversation couldn't be reopened, which Check again then found it can be: the terminal steps lead with it too (AC-PAGE-06).
    const back = reply(); Object.assign(back.needsYou!, { kind: "not_resumable", stoppedAt: "2026-10-17T15:30:00Z" });
    server.send("snapshot", back);
    await page.waitFor("document.querySelector('[data-stopped-audit=reply]')");
    expect(await solid(page)).toEqual(["Resume"]);
    inOrder(await text(page, "[data-terminal-steps]"), ["claude --resume 1234", "Session can’t be opened?"]);
    expect(await text(page, "[data-terminal-steps]")).not.toContain("Start a fresh Claude Code session");
    await click(page, "Check again");
    await page.waitFor("true"); expect(server.commands.some(one => one.startsWith("POST /api/check-again"))).toBe(true);
  } finally { await close(); }
});

it("keeps the heading for a person's items, listed above the evidence", async () => {
  const snapshot = neverBegan();
  snapshot.items = [{ id: "item-1", kind: "business_question", problem: "Which refund window applies?", action: "Decide it.", waitsOn: "The audit.", listedBy: { activityId: "da1", label: "Delivery audit loop 1" } }] as never;
  const { page, close } = await open(snapshot);
  try {
    inOrder(await text(page), ["Kiln needs you for one thing", "The session ended before it began the audit", "WHY KILN STOPPED", "Which refund window applies?", "WHAT KILN FOUND", "Have Kiln run the audit again"]);
    expect(await solid(page)).toEqual(["Run the delivery audit again"]);
    await shot(page, "items");
  } finally { await close(); }
  // A session that began is still said to have ended, under the same heading (AC-PAGE-01).
  const ended = stoppedAuditSnapshot(); ended.items = snapshot.items!;
  const second = await open(ended);
  try { inOrder(await text(second.page), ["Kiln needs you for one thing", "This is how the session ended.", "WHY KILN STOPPED", "Which refund window applies?", "LAST MESSAGE FROM CLAUDE CODE"]); } finally { await second.close(); }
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
  const pickModel = (value: string, effort: string) => page.evaluate(`(() => { const [model, level] = [...document.querySelectorAll('[data-run-audit-again] select')]; for (const [e, v] of [[model, ${JSON.stringify(value)}]]) { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } setTimeout(() => { const e = [...document.querySelectorAll('[data-run-audit-again] select')][1]; e.value = ${JSON.stringify(effort)}; e.dispatchEvent(new Event('change', { bubbles: true })); window.picked = true; }, 50); })()`);
  try {
    expect(await page.evaluate(`${runButton}.disabled`)).toBe(true);
    expect(await text(page, "[data-unavailable]")).toBe("Opus 5.5 isn't available.");
    await click(page, "Change");
    await page.waitFor("document.querySelector('[data-run-audit-again] select')");
    await shot(page, "change-open");
    expect(await solid(page)).toEqual(["Run the delivery audit again"]);
    await pickModel("sonnet", "low"); await page.waitFor("window.picked === true");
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
    expect(await page.evaluate("[...document.querySelectorAll('[data-stopped-audit] .button')].filter(b => !b.disabled && b.innerText.trim()).map(b => b.innerText.trim())")).toEqual([]);
    answer();
    await page.waitFor("document.querySelector('[data-run-audit-again]').innerText.includes('Sonnet 5.5 needs a sign-in.')");
    expect(sent.slice(2)).toEqual([{ command: "POST /api/run-audit-again", body: { note: "The staging job is fixed.", choice: { agentId: "claude_code", model: "sonnet", effort: "low" } }, id: expect.anything() }].map(one => ({ ...one, id: sent[2]!.id })));

    // Confirming what the audit already runs on holds no choice.
    await click(page, "Change");
    await page.waitFor("document.querySelector('[data-run-audit-again] select')");
    await page.evaluate("window.picked = false"); await pickModel("opus", "high"); await page.waitFor("window.picked === true");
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
    await page.waitFor("document.querySelector('[data-run-audit-again] [data-agent]')");
    expect(await page.evaluate("[...document.querySelectorAll('[data-run-audit-again] [data-agent]')].map(e => e.dataset.agent)")).toEqual(["claude_code", "codex", "cursor", "antigravity"]);
    await page.evaluate(`document.querySelector('[data-run-audit-again] [data-agent=${choice.agentId}]').click()`);
    const select = "document.querySelector('[data-run-audit-again] select')", value = JSON.stringify(preset);
    await page.waitFor(`[...(${select}?.options ?? [])].some(e => e.value === ${value})`);
    await page.evaluate(`(select => { select.value = ${value}; select.dispatchEvent(new Event("change", { bubbles: true })); })(${select})`);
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
