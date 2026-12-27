// Stops, waits and what a terminal can do about them, in a real browser (Kiln Follow Your Run UI
// AC-STOP-01 to 04, AC-WAIVE-01, AC-SESSION-03, AC-SAME-02, AC-SAME-03): every part of a card is drawn
// as its work changes state, nothing scrolls sideways on a phone, and what a press does. What each
// card says is proved in stop-words.test.ts, terminal-answer.test.ts and the screen tests.
//
// Set KILN_SCREENSHOTS=<folder> to also write each page as a PNG, for looking at it by eye.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { runStopFound } from "../engine/stop-words.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { completeSnapshot, handBackSnapshot, needsYouCrashedSnapshot, needsYouMessageSnapshot, needsYouUsageLimitSnapshot, offerSample, pausedHoldSnapshot, pausingSnapshot, RUNNING_NOW, runningSnapshot, USAGE_LIMIT_NOW, waitingSnapshot } from "../test-support/sample-snapshots.js";
import { sampleTerminal } from "../test-support/sample-work-facts.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
const servers: ViewFixtureServer[] = [];
const pages: BrowserPage[] = [];
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await Promise.all(pages.splice(0).map(page => page.close())); await Promise.all(servers.splice(0).map(server => server.close())); });

const serve = async (snapshot: Snapshot, more: Partial<Parameters<typeof serveViewFixture>[0]> = {}) => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, ...more });
  servers.push(server);
  return server;
};
const open = async (address: string, width = 1280, clock = RUNNING_NOW) => {
  const page = await chrome.open(address, { width, height: 900, clock, timeZone: "America/New_York", reducedMotion: true });
  pages.push(page);
  await page.waitFor(`document.querySelector("[data-work-card], [data-run-stop]")`, 30_000);
  return page;
};
const shot = async (page: BrowserPage, name: string) => {
  const folder = process.env.KILN_SCREENSHOTS;
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.png`), await page.screenshot());
};

// Chrome 131 left whole parts of a card blank when its state changed under a container query, though its markup was right.
it.each([1280, 390])("draws every part of the card as its work changes state, with nothing to scroll sideways, at %i", async width => {
  const server = await serve(runningSnapshot());
  const page = await open(server.address, width);
  const states: [string, Snapshot][] = [["pausing", pausingSnapshot()], ["paused", pausedHoldSnapshot()], ["running", runningSnapshot()], ["needs_you", needsYouMessageSnapshot()], ["waiting", waitingSnapshot()]];
  for (const [state, snapshot] of states) {
    server.send("snapshot", snapshot);
    await page.waitFor(`document.querySelector('[data-work-card="${state}"]')`);
    await shot(page, `${state}-${width}`);
    expect(await page.evaluate(`[...document.querySelectorAll("[data-work-card] > *, [data-work-card] > .body > *, [data-work-card] .own > *, [data-strip]")].filter(one => one.childElementCount && getComputedStyle(one).display !== "contents" && !one.getBoundingClientRect().height).map(one => one.className)`), state).toEqual([]);
    expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`), state).toBe(true);
  }
});

const QUESTION = "Should a refund go back to the **original card**, or to store credit?\n\n1. The original card\n2. Store credit, with `credit_kind` set";
const stopping = (snapshot: Snapshot, change: Partial<NonNullable<Snapshot["needsYou"]>>): Snapshot => ({ ...snapshot, needsYou: { ...snapshot.needsYou!, ...change } });
const PREFLIGHT = "preflight-7c41e2d0";
function preflightStop(): Snapshot {
  const snapshot = stopping(needsYouMessageSnapshot(), {
    phaseId: PREFLIGHT, kind: "preflight", resumeOffered: false, checks: [{ name: "Preflight", passed: false, facts: ["one", "two"], reason: true }],
    preflight: { headline: "Preflight: 2 items need you", items: ["The cloud sign-in expires in 8 hours. Run `aws sso login --profile app-dev-longlived-credentials-for-the-whole-build`", "Phase 4 will pass the spending limit."], nextActivity: { kind: "phase", key: "1", title: "Phase 1" }, line: "Nothing has been built." },
    markComplete: offerSample({ kind: "preflight", name: "the preflight", checks: [{ name: "Preflight", found: ["one", "two"] }], next: "Kiln starts phase 1 with the items as they are.", resume: false }, { activity: "Preflight", checkRunId: "run-1", items: [], nextActivity: { kind: "phase", key: "1", title: "Phase 1" } }),
  });
  snapshot.feature.currentPhaseId = PREFLIGHT;
  snapshot.activities = [{ id: PREFLIGHT, activityId: "7c41e2d0", kind: "preflight", title: "Preflight", file: "", state: "needs_you", finishedByPerson: false, preflight: { outcome: "items" } }, ...snapshot.phases];
  return snapshot;
}
/** The phase plan stopping the whole run with nothing in progress, before and after a check the person asked for. */
function planStop(checked = false): Snapshot {
  const running = needsYouMessageSnapshot(), at = "2026-10-17T15:40:00Z";
  delete running.needsYou;
  const stop: Omit<NonNullable<Snapshot["runStops"]>[number], "found" | "terminal"> = {
    phaseId: "run", kind: "done_check", title: "The phase plan needs fixing", stoppedAt: at, checkedAt: at,
    checks: [{ name: "Phase plan reads", passed: false, facts: ["phase-4-labels.md: the dependency list names phase 9, and there is no phase 9 in the plan"] }],
    ...(checked ? { checkRun: { id: "check-2", at: "2026-10-17T15:45:00Z", origin: "recheck", finished: true, askedBy: "person", unchanged: true },
      markComplete: offerSample({ kind: "plan", name: "the run", checks: [{ name: "Phase plan reads", found: ["phase-4-labels.md names phase 9"] }], plan: [{ id: "4", from: "phase-4-labels.md", leftOut: ["phase-4-shipping-labels.md"] }], resume: false }, { label: "Carry on without fixing it", activity: "The run", checkRunId: "check-2", continueInOrder: true, items: [], nextActivity: null }) } : {}),
  };
  return { ...running, feature: { ...running.feature, state: "needs_you", currentPhaseId: undefined }, phases: running.phases.map(row => row.id === "2b" ? { ...row, state: "next" } : row),
    runStops: [{ ...stop, found: runStopFound(stop), terminal: sampleTerminal("run", {}, "fix") }], runStopLine: "Nothing new starts until this is settled." } as unknown as Snapshot;
}
function restarted(): Snapshot {
  const running = runningSnapshot();
  delete running.current;
  return { ...running, feature: { ...running.feature, state: "paused" }, phases: running.phases.map(row => row.id === "2b" ? { ...row, state: "interrupted" } : row),
    restartReview: { activityKey: "2b", action: "resume", phases: [{ activityKey: "2b", action: "resume" }] } } as Snapshot;
}

/** A delivery audit that stopped before it had recorded its result. */
function auditStop(): Snapshot {
  const id = "audit-da1", snapshot = stopping(needsYouMessageSnapshot(), { phaseId: id, checks: [{ name: "Audit result recorded", passed: false, facts: ["The audit report hasn’t been recorded."] }] });
  snapshot.feature.currentPhaseId = id;
  snapshot.phases = snapshot.phases.map(row => ({ ...row, state: "done" }));
  snapshot.activities = [...snapshot.phases, { id, activityId: "da1", kind: "delivery_audit", title: "Delivery audit", file: "", round: 1, state: "needs_you", finishedByPerson: false, sessionStartedAt: "2026-10-17T14:58:00Z", loops: [{ kind: "delivery", number: 1, limit: 4 }] }];
  return snapshot;
}

const TERMINAL = "Or finish it in a terminal, then check again";
/** Each stop and wait the mockups draw (states 4.11 and 5.1 to 5.7): what its card says, in the order it says it, and what it leaves out. */
const STOPS: { name: string; snapshot: () => Snapshot; clock?: number; says: string[]; not?: RegExp }[] = [
  { name: "question", snapshot: () => stopping(needsYouMessageSnapshot(), { question: QUESTION }), not: /Not yet|\*\*|Still missing/,
    says: ["Needs you · phase 2b", "The session ended with a question", "original card", "Store credit, with", "Claude said last", "Resume", TERMINAL, "claude --resume", "Check again", "Read the session"] },
  { name: "ended-early", snapshot: needsYouMessageSnapshot, not: /Pushed|done anyway/,
    says: ["It ended before the phase was done", "Phase document closed", "Not yet", "No Closed line", "Everything committed", "12 new files in src/store-credit/", "Claude said last", "Critical finding", "Resume", TERMINAL, "claude --resume", "Check again"] },
  { name: "crashed", snapshot: needsYouCrashedSnapshot, says: ["Needs you · phase 3", "Not yet", "last lines of the session", "Check again"] },
  { name: "delivery-audit", snapshot: auditStop, not: /before the phase was done/,
    says: ["Needs you · delivery audit", "It ended before the audit was done", "Audit result recorded", "Not yet", "Claude said last", "Resume", TERMINAL, "claude --resume", "Check again"] },
  { name: "checked-again", snapshot: () => handBackSnapshot({ rechecked: true }), says: ["Not yet", TERMINAL, "Check again", "Checked", "Mark phase 2b done anyway"] },
  { name: "usage-limit", clock: USAGE_LIMIT_NOW, snapshot: needsYouUsageLimitSnapshot, says: ["Claude Code reported that this account’s 5-hour usage limit is used up", "Resets at 3:40 PM", "Not yet", "Resume", TERMINAL, "claude --resume", "another Claude Code account", "claude auth login"] },
  { name: "usage-wait", clock: USAGE_LIMIT_NOW, snapshot: waitingSnapshot, says: ["Waiting for usage · phase 2b", "5-hour", "3:40 PM", "Resume now", "another Claude Code account", "claude auth login"], not: /Not yet|Check again|claude --resume/ },
  { name: "preflight", snapshot: preflightStop, says: ["Preflight: 2 items need you", "The cloud sign-in expires", "spending limit", "Settle them in a terminal, then check again", "Check again", "Mark the preflight done anyway"], not: /said last|(?<!--)Resume\b/ },
  { name: "whole-run", snapshot: planStop, says: ["Needs you · the whole run", "The phase plan needs fixing", "there is no phase 9", "Fix it in a terminal, then check again", "claude", "Check again"], not: /Carry on without|Phase plan reads|Not yet/ },
  { name: "whole-run-checked", snapshot: () => planStop(true), says: ["The phase plan needs fixing", "Check again", "Checked", "Carry on without fixing it"] },
  { name: "after-a-restart", snapshot: restarted, says: ["Kiln was stopped while", "Carries its conversation on", "Resume Kiln", "Interrupted", "Or carry it on in a terminal, then resume", "claude --resume"], not: /Not yet/ },
];
it.each([1280, 390])("draws each kind of stop and wait in the mockups' order, in full and with nothing to scroll sideways, at %i", async width => {
  const server = await serve(STOPS[0]!.snapshot());
  for (const clock of [RUNNING_NOW, USAGE_LIMIT_NOW]) {
    let page: BrowserPage | undefined;
    for (const { name, snapshot, says, not } of STOPS.filter(one => (one.clock ?? RUNNING_NOW) === clock)) {
      server.send("snapshot", snapshot());
      page ??= await open(server.address, width, clock);
      server.send("snapshot", snapshot());
      const cards = `document.querySelector("#run-cards")?.innerText.replace(/\\s+/g, " ") ?? ""`;
      // All of it, since two states can open with the same words. What never comes is named below, in the order it was due.
      await page.waitFor(`(shown => ${JSON.stringify(says.map(one => one.toLowerCase()))}.every(one => shown.includes(one)))((${cards}).toLowerCase())`).catch(() => undefined);
      await shot(page, `stop-${name}-${width}`);
      const shown = (await page.evaluate<string>(cards)).toLowerCase();
      let at = -1;
      for (const one of says) { const next = shown.indexOf(one.toLowerCase(), at + 1); expect(next, `${name}: “${one}” after what comes before it in: ${shown}`).toBeGreaterThan(at); at = next; }
      if (not) expect(shown, name).not.toMatch(new RegExp(not.source, "i"));
      expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`), name).toBe(true);
      // The question and what is missing are never cut or folded away (AC-SAME-03).
      expect(await page.evaluate(`[...document.querySelectorAll("[data-stop-found], [data-stop-found] *")].filter(one => one.scrollHeight > one.clientHeight + 1 && getComputedStyle(one).overflowY !== "visible").length`), name).toBe(0);
      // Check again and Read the session keep to one row, on a phone too.
      expect(await page.evaluate(`new Set([...document.querySelectorAll("[data-check-again], [data-check-again] ~ a.read")].map(one => Math.round(one.getBoundingClientRect().top))).size`), name).toBeLessThanOrEqual(1);
    }
  }
});

it("asks before going on without a fix, sends it once, and keeps commands and controls out of reach while Kiln is lost (AC-WAIVE-02, AC-SAME-02)", async () => {
  const server = await serve(handBackSnapshot({ rechecked: true }));
  const page = await open(server.address, 390);
  await page.click("[data-go-on]");
  await page.waitFor(`document.querySelector("[data-going-on]")`);
  await shot(page, "stop-going-on-390");
  const asked = await page.evaluate<string>(`document.querySelector("[data-going-on]").innerText.replace(/\\s+/g, " ")`);
  expect(asked).toMatch(/Yes, mark it done.*Cancel/);
  expect(asked).toContain("Phase 3");
  expect(server.commands).toEqual([]);
  await page.click("[data-going-on-yes]");
  await expect.poll(() => server.commands.filter(command => command.startsWith("POST /api/mark-complete"))).toHaveLength(1);
  await page.waitFor(`document.querySelector("[data-terminal] [data-copy], [data-terminal] button")`);
  await server.close();
  await page.waitFor(`document.querySelector("[data-terminal]").innerText.includes("Reconnect to see this command.")`, 30_000);
  await shot(page, "stop-lost-390");
  const card = await page.evaluate<string>(`document.querySelector("[data-work-card]").innerText.replace(/\\s+/g, " ")`);
  expect(card).toMatch(/Reconnect to see this command\. If Kiln is closed, kiln status \S+ gives it\./);
  expect(card).not.toContain("claude --resume");
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-work-card] button")].filter(one => !one.disabled && !one.closest("[data-said]")).map(one => one.innerText)`)).toEqual(["Cancel"]); // which only puts the question away
});

it("prepares the new phases again from Retry preparation, for the ones already accepted (AC-STOP-02)", async () => {
  const snapshot = completeSnapshot(), id = "5f0c7a52-0d5e-4c1b-9a35-2f7d1c0b8e11", completedExecutionId = "0b1e6f3a-7c42-4d0e-8f7e-6a1d9c5b2e30";
  snapshot.controlToken = "execution:finished";
  snapshot.continuation = { ...snapshot.continuation, acceptance: { id, completedExecutionId, state: "blocked", reason: "acme-shop’s worktree couldn’t be made: No space left on device.", repositories: [{ label: "acme-shop", ready: false, worktreePath: "~/w/acme-shop" }] } as never };
  const server = await serve(snapshot);
  const page = await chrome.open(server.address, { width: 1280, height: 900, clock: RUNNING_NOW, timeZone: "America/New_York", reducedMotion: true });
  pages.push(page);
  const retry = `[...document.querySelectorAll("#new-phases button")].find(one => one.innerText === "Retry preparation")`;
  await page.waitFor(`${retry} && !${retry}.disabled`, 30_000);
  expect(await page.evaluate<string>(`document.querySelector("#new-phases").innerText`)).toContain("No space left on device.");
  await page.evaluate(`${retry}.click()`);
  const sent = () => server.commands.filter(command => command.startsWith("POST /api/continuation/")).filter(command => !command.startsWith("POST /api/continuation/check"));
  await expect.poll(sent).toHaveLength(1);
  expect(sent()[0]).toMatch(/^POST \/api\/continuation\/retry /);
  expect(JSON.parse(sent()[0]!.slice(sent()[0]!.indexOf("{")))).toMatchObject({ acceptanceId: id, executionId: completedExecutionId, statusToken: "execution:finished" });
});
