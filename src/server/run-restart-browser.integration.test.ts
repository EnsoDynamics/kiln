import { inUse, withBillingCards } from "../test-support/sample-snapshots.js";
// What Kiln Run Restart says and offers for a stopped phase (AC-CASE-01 to 04, AC-CARRY-01, 02, 05, 06),
// on the phase's card on the run page (Kiln Follow Your Run UI AC-STOP-01, AC-STOP-02), in the built
// view against a fixture server, at desktop and phone widths.

import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { documentsFoundSnapshot, needsYouMessageSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { waitFor } from "../test-support/engine-harness.js";
import { ALREADY_PAUSED } from "../live/pause-now.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

const words = (page: BrowserPage, text: string) => page.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`);
/** Clicks the button once it is enabled: a button pressed while an earlier request is still settling does nothing. */
const click = async (page: BrowserPage, label: string) => {
  const button = `[...document.querySelectorAll('button')].find(e => e.textContent.trim() === ${JSON.stringify(label)})`;
  await page.waitFor(`${button} && !${button}.disabled`);
  await page.evaluate(`${button}.click()`);
};
const text = (page: BrowserPage) => page.evaluate<string>("document.querySelector('main').innerText");
/** The words, in the order the page gives them. */
const inOrder = (body: string, ...parts: string[]) => { const at = parts.map(part => body.indexOf(part)); expect(at, parts.join(" | ")).not.toContain(-1); expect(at).toEqual([...at].sort((a, b) => a - b)); };
/** The card's terminal command and what it says of it. */
const terminal = (page: BrowserPage) => page.evaluate<string>(`document.querySelector("[data-terminal]").innerText.replace(/\\s+/g, " ")`);
const WORK = { repositories: [{ name: "acme-shop", commits: [], uncommittedFiles: 0 }], builtNothing: true };
const PATH = "/home/dev/.claude/projects/-home-dev-work--worktrees-customer-returns-acme-shop";

/** Phase 2b stopped, as Kiln's stopped-phase snapshot would show it, with a recovery target unless `noTarget`. */
function stopped(change: Partial<NonNullable<Snapshot["needsYou"]>>, noTarget = false, without: ("finalMessage" | "resumeCommand")[] = []): Snapshot {
  const snapshot = needsYouMessageSnapshot();
  const stop = snapshot.needsYou!;
  for (const field of without) delete stop[field];
  Object.assign(stop, { agent: "Claude Code", agentId: "claude_code", work: WORK, checks: [{ name: "Phase doc closed", passed: false, facts: ["No Closed line in phase-2b-store-credit.md"] }], checkRun: { id: "run-1", at: stop.stoppedAt, origin: "stop", finished: true }, markComplete: { offered: false, reason: "No check has run since Phase 2b stopped." } }, change);
  if (!noTarget) stop.phaseRecovery = { target: { executionId: "execution", phaseKey: stop.phaseId, sessionId: stop.sessionId!, stoppedAt: stop.stoppedAt }, completion: "incomplete" };
  inUse(snapshot).billing = { executionId: "fixture", pending: false, canLaunch: true, lastLaunch: { agentId: "claude_code", route: "subscription", email: "fixture@example.test", observedAt: stop.stoppedAt, approved: true, sources: [], diagnostics: [] } };
  return withBillingCards(snapshot);
}
/** The carry-on card's why section as drawn: the card's last section, a top rule and no box, dim small text, a muted heading, the command in its own box (AC-LOOK-01). */
const whyDrawn = (page: BrowserPage) => page.evaluate<Record<string, unknown>>(`(() => {
  const card = document.querySelector('section.carry'); const why = card.querySelector('.why'); const s = getComputedStyle(why); const command = why.querySelector('[data-command]');
  return { last: card.lastElementChild === why, rule: [s.borderTopWidth, s.borderTopStyle, s.paddingTop], box: [s.backgroundColor, s.borderBottomWidth, s.borderTopLeftRadius, s.paddingLeft], text: [s.fontSize, s.color], heading: getComputedStyle(why.querySelector('strong')).color,
    command: command && [command.dataset.command, command.querySelector('button').getAttribute('aria-label')] };
})()`);
const WHY = { last: true, rule: ["1px", "solid", "14px"], box: ["rgba(0, 0, 0, 0)", "0px", "0px", "0px"], text: ["12.5px", "rgb(140, 133, 119)"], heading: "rgb(189, 182, 168)" };

const launchFailure = { ran: "claude" as const, folder: "/w", sentence: "Kiln ran `claude` in the worktree, and the computer couldn't start it.", error: "Couldn't start claude in ~/work/.worktrees/customer-returns/acme-shop: spawn claude EAGAIN", at: "2026-10-17T15:52:00Z", launches: 1 };

async function open(snapshot: Snapshot, width = 1200, carryOutcome = "session_started"): Promise<{ server: ViewFixtureServer; page: BrowserPage }> {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async command => ({ status: 200, body: command.includes("carry-on") ? { ok: true, outcome: carryOutcome } : command.includes("start-again") ? { ok: true, outcome: "session_started" } : { ok: true } }) });
  return { server, page: await chrome.open(server.address, { width, height: 1100 }) };
}

describe.each([1200, 390])("at %ipx wide", width => {
  it("says Kiln couldn't start Phase N, what it found and that the phase can be started again, and lists no completion checks (AC-CASE-02, AC-CASE-03)", async () => {
    for (const noTarget of [false, true]) {
      const { server, page } = await open(stopped({ case: "could_not_start", launchFailure, startAgain: { available: true }, nothingToCheck: true, recheckRunsAll: true, resumeOffered: false, checks: [{ name: "Phase doc closed", passed: false, facts: ["No Closed line in phase-2b-store-credit.md"] }, { name: "Claude recovery", passed: false, facts: ["The saved conversation has no usable history."], reason: true }] }, noTarget, ["finalMessage", "resumeCommand"]), width);
      try {
        await words(page, "Kiln couldn’t start phase 2b");
        const body = await text(page);
        inOrder(body, "Kiln ran claude in the worktree, and the computer couldn't start it.", "Claude Code never began a conversation, so there is nothing to reply to.", "bring the work here first, since Kiln checks only this folder.", "spawn claude EAGAIN", "The saved conversation has no usable history.", "Or finish it in a terminal, then check again", "Fix that, then have Kiln try again");
        expect(body).toMatch(/Phase 2b's work so far\s+No commits · no uncommitted changes/);
        expect(body).toContain("There is no reply box here: there is no conversation to reply to.");
        // The completion checks wait until they are asked for, and so does what Check again runs (AC-STOPCHECK-04).
        expect(body).not.toContain("No Closed line in phase-2b-store-credit.md");
        expect(body).not.toContain("Check again runs all of");
        expect(await page.evaluate("document.querySelectorAll('main textarea').length")).toBe(0);
        expect(await terminal(page)).toContain("Starts a new session that is told where the work stands");
        expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
        await click(page, "Start Phase 2b again");
        // No catch-up offer on the page, so the branch is left as it is (AC-CURRENT-01).
        await waitFor(() => server.commands.includes('POST /api/start-again {"bringUpToDate":false}'));
        await click(page, "Check again");
        await waitFor(() => server.commands.some(command => command.startsWith("POST /api/check-again")));
        expect(page.problems).toEqual([]);
      } finally { await page.close(); await server.close(); }
    }
  });

  it("says a phase stopped before building anything, with the ways on of any stop and no completion checks (AC-CASE-01, AC-CASE-03)", async () => {
    const { server, page } = await open(stopped({ case: "built_nothing", conversationRanMs: 120_000, nothingToCheck: true, reopen: { state: "available" }, finalMessage: "Blocked before any code. Merge the import work, then have me continue." }), width);
    try {
      await words(page, "It ended before the phase was done");
      const body = await text(page);
      inOrder(body, "Claude Code’s latest conversation ran for 2 minutes. It has built nothing: no commits and no uncommitted changes.", "Claude said last", "Blocked before any code.", "Or finish it in a terminal, then check again");
      expect(await terminal(page)).toContain("claude --resume");
      expect(await page.evaluate("!!document.querySelector('[data-resume]')")).toBe(true);
      expect(body).not.toContain("No Closed line in phase-2b-store-credit.md");
      expect(body).not.toContain("Reply here and let Kiln carry on");
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("draws the carry-on card, its reason with the command that clears it, beside a command for a new session, and sends the reply", async () => {
    const { server, page } = await open(stopped({ case: "built_nothing", conversationRanMs: 120_000, nothingToCheck: true, resumeOffered: false, reopen: { state: "unavailable", reason: "unsafe", path: PATH, defects: ["writable_by_others"], fixCommand: `chmod o-w ${PATH}` }, carryOn: { available: true } }, false, ["resumeCommand"]), width);
    try {
      await words(page, "Reply here and let Kiln carry on");
      const body = await text(page);
      expect(body).toContain("Kiln can't reopen the earlier conversation, so it starts a new Claude Code session for Phase 2b. The new session gets your reply, Claude Code's last message and Phase 2b's work so far, and picks up from there.");
      expect(body).toContain("Your reply to Claude Code Optional");
      expect(body).toContain("Why the earlier conversation can't be reopened");
      expect(body).toContain(`Kiln won't hand the saved conversation back to an agent to act on unattended, because ${PATH} can be changed by other accounts on this computer. To remove their access, run this, then check again:`);
      expect(body).toContain(`chmod o-w ${PATH}`);
      expect(await whyDrawn(page)).toEqual({ ...WHY, command: [`chmod o-w ${PATH}`, "Copy the command"] });
      // A conversation that can't be reopened has no Resume, and its command starts a new session.
      expect(await terminal(page)).toMatch(/&& claude 'The work on 2b stopped.+Starts a new session that is told where the work stands, because its conversation can’t be reopened\./);
      expect(await page.evaluate("!!document.querySelector('[data-resume]')")).toBe(false);
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      await page.evaluate(`(() => { const input = document.querySelector('[id$=carry-reply]'); input.value = 'The import work is merged now.'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await click(page, "Send reply & continue Phase 2b");
      await waitFor(() => server.commands.some(command => command.startsWith("POST /api/carry-on ")));
      const sent = server.commands.find(command => command.startsWith("POST /api/carry-on "));
      expect(JSON.parse(sent!.slice("POST /api/carry-on ".length))).toMatchObject({ note: "The import work is merged now.", target: { phaseKey: "2b" } });
      // Held while the reply is being sent.
      const recheck = "[...document.querySelectorAll('section.carry .why button')].find(e => e.textContent.trim() === 'Check again')";
      await page.waitFor(`!${recheck}.disabled`);
      await page.evaluate(`${recheck}.click()`);
      await waitFor(() => server.commands.includes("POST /api/reopen-check"));
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("draws Start Phase N again and Send reply & continue Phase N unavailable, each with its reason (AC-CARRY-03)", async () => {
    const billing = "Billing restrictions would stop a launch. Allow separate charges in the Anthropic API card first.";
    const running = "A session for this PRD is running.";
    for (const [snapshot, label, reason] of [
      [stopped({ case: "could_not_start", launchFailure, startAgain: { available: false, reason: billing }, nothingToCheck: true, resumeOffered: false }, false, ["finalMessage", "resumeCommand"]), "Start Phase 2b again", billing],
      [stopped({ case: "could_not_start", launchFailure, startAgain: { available: false, reason: running }, nothingToCheck: true, resumeOffered: false }, false, ["finalMessage", "resumeCommand"]), "Start Phase 2b again", running],
      [stopped({ case: "built_nothing", conversationRanMs: 120_000, nothingToCheck: true, resumeOffered: false, reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: false, reason: billing } }, false, ["resumeCommand"]), "Send reply & continue Phase 2b", billing],
      [stopped({ case: "built_nothing", conversationRanMs: 120_000, nothingToCheck: true, resumeOffered: false, reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: false, reason: running } }, false, ["resumeCommand"]), "Send reply & continue Phase 2b", running],
    ] as const) {
      const { server, page } = await open(snapshot, width);
      try {
        await words(page, reason);
        const button = `[...document.querySelectorAll('button')].find(e => e.textContent.trim() === ${JSON.stringify(label)})`;
        expect(await page.evaluate(`${button}.disabled`), label).toBe(true);
        // The reason sits in the same card as the button.
        expect(await page.evaluate(`${button}.closest('section').innerText.includes(${JSON.stringify(reason)})`)).toBe(true);
        expect(page.problems).toEqual([]);
      } finally { await page.close(); await server.close(); }
    }
  });

  it("draws a paused phase whose conversation can't be reopened: its card says it is paused, with the carry-on card that ends the pause", async () => {
    const snapshot = stopped({ resumeOffered: false, reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: true, endsHold: "takeover" }, work: { repositories: [{ name: "acme-shop", commits: [{ sha: "a1b2c3d", subject: "x" }, { sha: "d4e5f6a", subject: "y" }], uncommittedFiles: 3 }], builtNothing: false } }, false, ["resumeCommand"]);
    const target = { executionId: "execution", activityId: "act", activityKey: "2b", sessionId: snapshot.needsYou!.sessionId!, providerSessionId: snapshot.needsYou!.sessionId!, attemptId: "attempt" };
    snapshot.needsYou!.phaseRecovery!.target.live = target;
    snapshot.liveControl = { target, label: "Phase 2b", observedAt: "2026-10-17T15:52:00Z", available: false, reason: "Kiln can't reopen the saved conversation history.", messages: [], reviewRequired: [], takeover: { target, operationId: "op", instructionId: "take", requestedAt: "2026-10-17T15:50:00Z", releasedAt: "2026-10-17T15:51:00Z", state: "pending", observedAt: "2026-10-17T15:52:00Z", reason: "Kiln can't reopen the saved conversation history.", history: { state: "unavailable", reason: "missing" } },
      // The engine sets releasedAt when it finds the conversation can't be reopened, so the hold reads as paused (Kiln Pause Now, "The Paused Page").
      pauseNow: { phase: "paused", activityKey: "2b", label: "phase 2b", requestedAt: "2026-10-17T15:50:00Z", releasedAt: "2026-10-17T15:51:00Z", stopped: true, running: [], cancel: { available: false, reason: ALREADY_PAUSED } } };
    const { server, page } = await open(snapshot, width);
    try {
      await words(page, "Reply here and let Kiln carry on");
      const body = await text(page);
      expect(body).toContain("Paused by you. Nothing is running, and the conversation is kept.");
      expect(body).not.toMatch(/Pausing|Pause now|takeover/);
      expect(body).toContain("Exit Claude Code first if it is open on this conversation.");
      expect(body).toContain("picks up from there. Starting it ends the pause.");
      expect(body).toContain("2 commits · 3 uncommitted files");
      expect(body).toContain("Claude Code has no saved conversation for this session.");
      expect(await whyDrawn(page)).toEqual({ ...WHY, command: null });
      expect(await terminal(page)).toMatch(/&& claude 'The work on 2b stopped.+Starts a new session/);
      expect(body).not.toContain("Wait before opening Claude");
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("advances from the carry-on's already-complete choice on a held page whose conversation can't be reopened (AC-CARRY-06)", async () => {
    const snapshot = stopped({ resumeOffered: false, reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: true, endsHold: "takeover" } }, false, ["resumeCommand"]);
    const target = { executionId: "execution", activityId: "act", activityKey: "2b", sessionId: snapshot.needsYou!.sessionId!, providerSessionId: snapshot.needsYou!.sessionId!, attemptId: "attempt" };
    snapshot.needsYou!.phaseRecovery!.target.live = target;
    snapshot.liveControl = { target, label: "Phase 2b", observedAt: "2026-10-17T15:52:00Z", available: false, reason: "Kiln can't reopen the saved conversation history.", messages: [], reviewRequired: [], takeover: { target, operationId: "op", instructionId: "take", requestedAt: "2026-10-17T15:50:00Z", releasedAt: "2026-10-17T15:51:00Z", state: "pending", observedAt: "2026-10-17T15:52:00Z", reason: "Kiln can't reopen the saved conversation history.", history: { state: "unavailable", reason: "missing" } },
      pauseNow: { phase: "paused", activityKey: "2b", label: "phase 2b", requestedAt: "2026-10-17T15:50:00Z", releasedAt: "2026-10-17T15:51:00Z", stopped: true, running: [], cancel: { available: false, reason: ALREADY_PAUSED } } };
    const { server, page } = await open(snapshot, width, "already_complete");
    try {
      await words(page, "Reply here and let Kiln carry on");
      await page.evaluate(`(() => { const input = document.querySelector('[id$=carry-reply]'); input.value = 'Carry on.'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      // The already-complete choice hands the paused page over to the recovery page's advance flow.
      await click(page, "Send reply & continue Phase 2b");
      // The hold stays pending with its history, yet the choice shows in place of the wait text, and its advance is sent.
      await words(page, "Phase 2b is already complete.");
      const body = await text(page);
      expect(body).toContain("Your reply has not been sent.");
      expect(body).not.toContain("Wait before opening Claude");
      await click(page, "Advance without sending reply");
      await waitFor(() => server.commands.some(command => command.startsWith("POST /api/check-again ")));
      const sent = server.commands.find(command => command.startsWith("POST /api/check-again "));
      expect(JSON.parse(sent!.slice("POST /api/check-again ".length))).toMatchObject({ intent: "advance", withoutSendingReply: true, target: { activityKey: "2b" } });
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("names a failed work read beside the stop's ways on (AC-CASE-01)", async () => {
    const { server, page } = await open(stopped({ case: "needs_input", reopen: { state: "available" }, work: { unknown: "Kiln couldn't read the phase's work: fatal: bad object 0000000" } }), width);
    try {
      await words(page, "It ended before the phase was done");
      expect(await text(page)).toContain("Kiln couldn't read the phase's work: fatal: bad object 0000000");
      expect(await page.evaluate("!!document.querySelector('[data-resume]')")).toBe(true);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("says what Kiln found before the earlier conversation's last message after a carry-on that never began (AC-CASE-04)", async () => {
    const { server, page } = await open(stopped({ case: "built_nothing", conversationRanMs: 60_000, nothingToCheck: true, resumeOffered: false, launchFailure: { ...launchFailure, sentence: "Kiln ran `claude` in the worktree, and it exited with code 1 before beginning a conversation." }, conversationMessage: { finalMessage: "Earlier: blocked before any code.", endedAt: "2026-10-17T15:40:00Z", sessionId: "session-earlier", line: 57 }, reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: true } }, false, ["finalMessage", "resumeCommand"]), width);
    try {
      await words(page, "Earlier: blocked before any code.");
      const body = await text(page);
      inOrder(body, "exited with code 1 before beginning a conversation", "latest conversation ran for 1 minute", "Earlier: blocked before any code.", "Reply here and let Kiln carry on");
      expect(body).not.toContain("nothing to reply to");
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });
});

describe.each([1200, 390])("the catch-up offer at %ipx wide (AC-CURRENT-01, AC-LOOK-01)", width => {
  const catchUp = { repositories: [{ name: "acme-shop", branch: "feature/customer-returns", base: "develop", behind: 4 }] };
  it("shows once, above the ways to resolve the stop, ticked, and the buttons send it", async () => {
    const { server, page } = await open(stopped({ case: "could_not_start", launchFailure, startAgain: { available: true }, nothingToCheck: true, resumeOffered: false, catchUp }, false, ["finalMessage", "resumeCommand"]), width);
    try {
      await words(page, "This branch is 4 commits behind develop.");
      const body = await text(page);
      expect(body).toContain("Bring the branch up to date with develop first");
      expect(body).toContain("Offered because the branch has no commits of its own and nothing uncommitted, so nothing can be lost or overwritten. Kiln does this when a button below starts or resumes Phase 2b.");
      expect(body.split("Bring the branch up to date with develop first").length).toBe(2);
      expect(body.indexOf("This branch is 4 commits behind")).toBeLessThan(body.indexOf("Fix that, then have Kiln try again"));
      expect(await page.evaluate("document.querySelector('main input[type=checkbox]').checked")).toBe(true);
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      await click(page, "Start Phase 2b again");
      await waitFor(() => server.commands.includes('POST /api/start-again {"bringUpToDate":true}'));
      // Unticked, the same button leaves the branch as it is.
      await page.waitFor("!document.querySelector('main input[type=checkbox]').disabled");
      await page.evaluate("document.querySelector('main input[type=checkbox]').click()");
      await page.waitFor("!document.querySelector('main input[type=checkbox]').checked");
      await click(page, "Start Phase 2b again");
      await waitFor(() => server.commands.includes('POST /api/start-again {"bringUpToDate":false}'));
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("covers Resume, with and without a reply", async () => {
    const { server, page } = await open(stopped({ case: "needs_input", resumeOffered: true, reopen: { state: "available" }, catchUp }), width);
    try {
      await words(page, "This branch is 4 commits behind develop.");
      const body = await text(page);
      inOrder(body, "It ended before the phase was done", "This branch is 4 commits behind", "Or finish it in a terminal, then check again");
      await page.click("[data-resume]");
      await waitFor(() => server.commands.some(command => command.startsWith("POST /api/resume ") && command.includes('"bringUpToDate":true')));
      // With a reply it carries the tick too.
      await page.waitFor("!document.querySelector('[data-resume]').disabled");
      await page.evaluate(`(() => { const input = document.querySelector('[data-work-card] textarea'); input.value = 'Merged now.'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await page.click("[data-resume]");
      await waitFor(() => server.commands.some(command => command.startsWith("POST /api/resume ") && command.includes('"note":"Merged now."')));
      const replied = server.commands.find(command => command.startsWith("POST /api/resume ") && command.includes('"note":"Merged now."'))!;
      expect(JSON.parse(replied.slice("POST /api/resume ".length))).toMatchObject({ note: "Merged now.", bringUpToDate: true });
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("covers Send reply & continue on the carry-on card", async () => {
    const { server, page } = await open(stopped({ case: "built_nothing", conversationRanMs: 120_000, nothingToCheck: true, resumeOffered: false, reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: true }, catchUp }, false, ["resumeCommand"]), width);
    try {
      await words(page, "This branch is 4 commits behind develop.");
      await click(page, "Send reply & continue Phase 2b");
      await waitFor(() => server.commands.some(command => command.startsWith("POST /api/carry-on ")));
      const sent = server.commands.find(command => command.startsWith("POST /api/carry-on "))!;
      expect(JSON.parse(sent.slice("POST /api/carry-on ".length))).toMatchObject({ bringUpToDate: true });
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });
});

/** Documents found starting from an existing branch, phases 1, 2a and 2b closed on it unless `closed` is false. */
function startingFromBranch(closed: boolean): Snapshot {
  const base = documentsFoundSnapshot();
  const ids = closed ? ["1", "2a", "2b"] : [];
  const phases = base.documents!.plan!.phases.map(phase => ids.includes(phase.id) ? { ...phase, closed: true } : phase);
  return documentsFoundSnapshot({
    settings: { featureBranch: "feature/receipts-by-hand" },
    documents: {
      plan: { ...base.documents!.plan!, closedCount: ids.length, phases },
      start: {
        from: "existing", bringUpToDate: true, previewId: "p".repeat(64),
        branches: [{ name: "feature/receipts-by-hand", available: true }],
        planSource: { kind: "branch", branch: "feature/receipts-by-hand", sha: "a".repeat(40) },
        repositories: [{ name: "acme-shop", hasBranch: true }],
        closedCount: ids.length, ...(closed ? { startAt: { id: "3", title: "Returns dashboard" } } : {}),
      },
    },
  });
}

describe("where the documents were read and the Start from choices (AC-LOOK-01; Kiln Follow Your Run UI AC-START-06)", () => {
  const documents = (page: BrowserPage) => page.evaluate<string>(`document.querySelector("[data-kept=documents]").innerText.replace(/\\s+/g, " ").trim()`);
  /** The two places a run can start from, on the Settings tab, the one in force after a star (Kiln Follow Your Run UI AC-SETTINGS-01). */
  const choices = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-setting=branch] [aria-label="Work on"] button')].map(e => (e.getAttribute("aria-pressed") === "true" ? "*" : "") + e.textContent.trim())`);

  it("says how many phases are built already and which one is first, lists the documents and where they were read on request, and which branch the run starts from", async () => {
    const { server, page } = await open(startingFromBranch(true));
    try {
      await words(page, "Show the documents");
      expect(await documents(page)).toBe("Documents Every check passed. 14 criteria, 5 phases, 2 open assumptions 3 of 5 phases are already built on feature/receipts-by-hand. The build starts with phase 3. Show the documents");
      await page.click("[data-kept=documents] .docs");
      await words(page, "Hide the documents");
      expect(await documents(page)).toContain("Hide the documents PRD customer-returns-prd.md Technical design technical-design.md Assumptions assumptions.md Phase plan 6 phase documents Read from feature/receipts-by-hand.");
      await openTab(page, "settings");
      expect(await choices(page)).toEqual(["A new branch", "*A branch that exists"]);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("saves a new branch, a branch that exists, and the one picked from the list (Kiln Follow Your Run UI AC-SETTINGS-01)", async () => {
    const existing = startingFromBranch(false);
    existing.documents!.start!.branches.push({ name: "feature/receipts-again", available: true });
    const { server, page } = await open(existing);
    const pick = (name: string) => page.evaluate(`[...document.querySelectorAll('[data-setting=branch] [aria-label="Work on"] button')].find(one => one.textContent.trim() === ${JSON.stringify(name)}).click()`);
    const saves = () => server.commands.filter(command => command.startsWith("POST /api/settings "));
    try {
      await openTab(page, "settings");
      await page.evaluate(`(() => { const list = document.querySelector("[data-setting=branch] select"); list.value = "feature/receipts-again"; list.dispatchEvent(new Event("change", { bubbles: true })); })()`);
      await waitFor(() => saves().length === 1);
      await pick("A new branch");
      await waitFor(() => saves().length === 2);
      const fresh = startingFromBranch(false);
      fresh.documents!.start!.from = "new";
      server.send("snapshot", fresh);
      await page.waitFor(`document.querySelector('[data-setting=branch] [aria-label="Work on"] [aria-pressed=true]').textContent.trim() === "A new branch"`);
      await pick("A branch that exists");
      await waitFor(() => saves().length === 3);
      expect(saves()).toEqual(['POST /api/settings {"featureBranch":"feature/receipts-again"}', 'POST /api/settings {"start":{"from":"new","bringUpToDate":true}}', 'POST /api/settings {"start":{"from":"existing","bringUpToDate":true}}']);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("says nothing of built phases when none is closed, and fits on a phone", async () => {
    const { server, page } = await open(startingFromBranch(false), 390);
    try {
      await words(page, "Show the documents");
      await page.click("[data-kept=documents] .docs");
      await words(page, "Read from feature/receipts-by-hand.");
      expect(await documents(page)).not.toContain("already built");
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      await openTab(page, "settings");
      expect(await choices(page)).toEqual(["A new branch", "*A branch that exists"]);
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });
});

describe("the catch-up offer's box, as the mockup draws it (AC-LOOK-01)", () => {
  const MOCKUP = fileURLToPath(new URL("../../docs/changes/kiln-run-restart/mockups/kiln-run-restart.html", import.meta.url));
  /** The offer's fill, border, corner, padding and behind-line size: OFFER is an expression for its element. */
  const BOX = `(() => { const s = getComputedStyle(OFFER); return [s.backgroundColor, s.borderTopWidth, s.borderTopStyle, s.borderTopColor, s.borderTopLeftRadius, s.paddingTop, s.paddingLeft, getComputedStyle(OFFER.firstElementChild).fontSize]; })()`;
  const drawn = async (state: string) => {
    const page = await chrome.open(`file://${MOCKUP}`, { width: 1200, height: 1100 });
    try {
      await page.waitFor(`document.readyState === "complete"`);
      return await page.evaluate<string[]>(BOX.replaceAll("OFFER", `[...document.querySelectorAll("#${state} div")].find(e => e.firstElementChild?.textContent.startsWith("This branch is"))`));
    } finally { await page.close(); }
  };
  const built = async (snapshot: Snapshot) => {
    const { server, page } = await open(snapshot);
    try {
      await openTab(page, "settings");
      await words(page, "Bring the branch up to date");
      const box = await page.evaluate<string[]>(BOX.replaceAll("OFFER", `document.querySelector(".offer")`));
      expect(page.problems).toEqual([]);
      return box;
    } finally { await page.close(); await server.close(); }
  };
  const catchUp = { repositories: [{ name: "acme-shop", branch: "feature/customer-returns", base: "develop", behind: 4 }] };
  const behindOnBranch = (multi: boolean) => {
    const snapshot = startingFromBranch(false);
    snapshot.feature.multiRepository = multi;
    snapshot.documents!.start!.catchUp = multi ? { repositories: [...catchUp.repositories, { name: "acme-api", branch: "feature/customer-returns", base: "develop", behind: 2 }] } : catchUp;
    return snapshot;
  };

  it("draws Documents found's offer in its own amber box, with one repository and with several", async () => {
    const mockup = await drawn("v-found-reset");
    expect(mockup).toEqual(["rgba(0, 0, 0, 0)", "1px", "solid", "rgba(230, 180, 80, 0.55)", "12px", "14px", "16px", "13px"]);
    expect(await built(behindOnBranch(false))).toEqual(mockup);
    expect(await built(behindOnBranch(true))).toEqual(mockup);
  });

  it("draws a stopped phase's offer in its own amber box, with a conversation and without one", async () => {
    const mockup = await drawn("v-nothing");
    expect(mockup).toEqual(["rgba(0, 0, 0, 0)", "1px", "solid", "rgba(230, 180, 80, 0.55)", "14px", "16px", "20px", "13.5px"]);
    expect(await drawn("v-conversation")).toEqual(mockup);
    expect(await built(stopped({ case: "needs_input", resumeOffered: true, reopen: { state: "available" }, catchUp }))).toEqual(mockup);
    expect(await built(stopped({ case: "could_not_start", launchFailure, startAgain: { available: true }, nothingToCheck: true, resumeOffered: false, catchUp }, true, ["finalMessage", "resumeCommand"]))).toEqual(mockup);
  });
});
