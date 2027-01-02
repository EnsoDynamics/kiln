// The held-instruction card (Kiln Run It Again AC-HOLD-03, mockup 8) and the page beneath it, in the
// built view against a fixture server: what it says, what stays usable under it, what its button
// sends, and the page for a run that then couldn't be read.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { completeSnapshot, handBackSnapshot, needsYouMessageSnapshot, pausedHoldSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

type Held = NonNullable<Snapshot["heldInstruction"]>;
const HELD: Held = { receiptId: "receipt-1", command: "model", label: "Change the Audits model", whether: "the Audits model changed", origin: "command_line", at: "2026-10-17T16:04:00.000Z", stopWaiting: { available: true } };
/** A sample run as it reads while an instruction is held: Needs you, with what it is at underneath. */
const holding = (snapshot: Snapshot, held: Partial<Held> = {}) => ({ ...snapshot, heldInstruction: { ...HELD, ...held }, feature: { ...snapshot.feature, state: "needs_you", ...(snapshot.feature.state === "needs_you" ? {} : { underlyingState: snapshot.feature.state }) } }) as Snapshot;
const unread = (snapshot: Snapshot): Snapshot => ({ ...snapshot, feature: { ...snapshot.feature, state: "paused" }, restartReviewCheckFailed: { error: "The plan’s folder could not be listed.", releasedReceiptId: "receipt-1" } });

const open = async (snapshot: Snapshot, options: { width?: number; path?: string; respond?: Parameters<typeof serveViewFixture>[0]["respond"] } = {}) => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, ...(options.respond ? { respond: options.respond } : {}) });
  const page = await chrome.open(`${server.address}${options.path ?? ""}`, { width: options.width ?? 1200, height: 1100, clock: RUNNING_NOW, timeZone: "America/New_York" });
  return { server, page, close: async () => { await page.close(); await server.close(); } };
};
const cardText = (page: BrowserPage) => page.evaluate<string>("document.querySelector('[data-held-instruction]').innerText");
/** Every control a person could use now to change something, by its words: buttons, choices and text boxes. */
const usable = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll('button, input, select, textarea')].filter(e => !e.disabled && !e.closest('[inert]') && e.offsetParent !== null).map(e => (e.getAttribute('aria-label') ?? e.innerText ?? '').trim() || e.name || e.type)`);
const pill = (page: BrowserPage) => page.evaluate<string>("[...document.querySelectorAll('.pill')].map(e => e.innerText.trim()).join('|')");

describe.each([1200, 390])("the card at %ipx wide", width => {
  it("stands above the run's cards, named, dated and placed, with what its one button does above it", async () => {
    const { server, page, close } = await open(holding(needsYouMessageSnapshot()), { width });
    try {
      await page.waitFor("document.querySelector('[data-stop-waiting]')");
      const text = await cardText(page);
      expect(text).toMatch(/kiln is waiting on an instruction/i);
      expect(text).toContain("Kiln can’t tell whether “Change the Audits model” finished.");
      expect(text).toContain("Given from the command line at 12:04 PM. Nothing is running for it now.");
      expect(text).toContain("it will take no other instruction that changes this run until this one is settled. Exit Kiln still works.");
      expect(text).toContain("If you stop waiting: Kiln records this instruction as not finished, reads the run again from its documents, git and processes, and shows you where the run stands, so you can see whether the Audits model changed. No session starts");
      expect(await page.evaluate("(() => { const card = document.querySelector('[data-held-instruction]'); return { buttons: card.querySelectorAll('button').length, last: card.querySelector('.actions').previousElementSibling.innerText.startsWith('If you stop waiting'), first: !!(card.compareDocumentPosition(document.querySelector('[id^=work-], #run-stops')) & Node.DOCUMENT_POSITION_FOLLOWING), wide: document.documentElement.scrollWidth <= innerWidth }; })()")).toEqual({ buttons: 1, last: true, first: true, wide: true });
      // What the button does is in the card's ordinary type, not small print (UI-002).
      const [first, does] = await page.evaluate<string[]>("(() => { const size = e => getComputedStyle(e).fontSize; const card = document.querySelector('[data-held-instruction]'); return [size(card.querySelector('p')), size(card.querySelector('.actions').previousElementSibling)]; })()");
      expect(does).toBe(first);
      expect(await pill(page)).toContain("Needs you");
      expect(page.problems).toEqual([]);
      server.send("snapshot", needsYouMessageSnapshot());
      await page.waitFor("!document.querySelector('[data-held-instruction]')");
    } finally { await close(); }
  });
});

it("says where each instruction came from, and why it can't stop waiting while a process may still be carrying it out", async () => {
  const { server, page, close } = await open(holding(needsYouMessageSnapshot()));
  try {
    const cases: [Partial<Held>, string][] = [
      [{ origin: "browser" }, "Given from this page at 12:04 PM."],
      [{ origin: "command_line", by: "Alex", label: "Mark complete for Phase 2b", whether: "the step was marked complete" }, "Given from the command line (Alex) at 12:04 PM."],
      [{ origin: "kiln" }, "Started by Kiln at 12:04 PM."],
      [{ origin: "unknown" }, "Given at 12:04 PM, source unknown."],
    ];
    for (const [held, line] of cases) {
      server.send("snapshot", holding(needsYouMessageSnapshot(), held));
      await page.waitFor(`document.querySelector('[data-held-instruction]')?.innerText.includes(${JSON.stringify(line)})`);
    }
    server.send("snapshot", holding(needsYouMessageSnapshot(), { stopWaiting: { available: false, reason: "Kiln can’t tell whether process 4242 is this session’s." } }));
    await page.waitFor("document.querySelector('[data-stop-waiting]')?.disabled");
    expect(await cardText(page)).toContain("process 4242");
    expect(await cardText(page)).not.toContain("Nothing is running for it now.");
  } finally { await close(); }
});

/** The run page's own words for where the run is, which name the held instruction instead while there is one. */
const marker = /^(Now|Next|Needs you|Paused|Waiting for usage) · /;
/** A section of the plan by its count, without the phase it says waits. */
const section = (words: string) => words.replace(/( done)\nPhase .*$/s, "$1");
/** What a person can press on each page that changes the run: none of it while an instruction is held. */
it.each<[string, () => Snapshot, string[], string?]>([
  ["a stopped phase", needsYouMessageSnapshot, ["Resume", "Check again"]],
  ["a stopped phase with a hand-back", handBackSnapshot, ["Resume", "Check again"]],
  ["a working phase", runningSnapshot, ["Pause"]],
  ["a pause", pausedSnapshot, ["Resume", "Summary of phase 2b"]], // the next phase's card gives way to the held one, its Summary with it
  ["a phase held by Pause now", pausedHoldSnapshot, ["Resume phase 2b"]],
  ["a usage limit", waitingSnapshot, ["Resume now"]],
])("leaves nothing that changes the run usable under the card: %s", async (_name, sample, changes) => {
  const { server, page, close } = await open(sample());
  try {
    await page.waitFor("document.querySelector('main h1')");
    const without = await usable(page);
    expect(without).toEqual(expect.arrayContaining(changes));
    server.send("snapshot", holding(sample()));
    await page.waitFor("document.querySelector('[data-stop-waiting]')");
    const left = without.filter(one => !marker.test(one)).map(section);
    for (const one of changes) left.splice(left.indexOf(one), 1);
    expect((await usable(page)).filter(one => !marker.test(one)).map(section).sort()).toEqual([...left, "Stop waiting and check the run"].sort());
  } finally { await close(); }
});

it("sends one stop-waiting, says why one was refused, and gives way to the run's own page when the run couldn't be read", async () => {
  const answers = [
    { status: 409, body: { ok: false, code: "not_applied", reason: "The instruction settled by itself first." } },
    { status: 503, body: { ok: false, code: "check_unavailable", reason: "The plan’s folder could not be listed.", released: ["receipt-1"], operation: { state: "failed", outcome: "check_unavailable" } } },
    { status: 200, body: { ok: true, outcome: "checked" } },
  ];
  const { server, page, close } = await open(holding(pausedSnapshot()), { respond: async () => answers.shift() ?? null });
  const stopWaits = () => server.commands.filter(one => one.startsWith("POST /api/stop-waiting")).length;
  try {
    await page.waitFor("document.querySelector('[data-stop-waiting]')");
    await page.evaluate("(() => { const b = document.querySelector('[data-stop-waiting]'); b.click(); b.click(); })()");
    await page.waitFor("document.querySelector('[data-held-instruction] [role=alert]')?.innerText.includes('settled by itself first')");
    expect(stopWaits()).toBe(1);
    await page.waitFor("!document.querySelector('[data-stop-waiting]').disabled");
    await page.evaluate("document.querySelector('[data-stop-waiting]').click()");
    await page.waitFor("!document.querySelector('[data-stop-waiting]').disabled && !document.querySelector('[data-held-instruction] [role=alert]')");
    expect(stopWaits()).toBe(2);
    server.send("snapshot", unread(pausedSnapshot()));
    await page.waitFor("document.querySelector('[data-check-failed]')");
    expect(await page.evaluate("document.querySelector('[data-held-instruction]')")).toBeNull();
    expect(await page.evaluate<string>("document.querySelector('main').innerText")).toContain("The plan’s folder could not be listed.");
    const left = await usable(page);
    for (const one of ["Pause", "Resume", "Resume Kiln"]) expect(left).not.toContain(one);
    expect(left).toContain("Check again");
    await page.evaluate("[...document.querySelectorAll('[data-check-failed] button')].find(e => e.innerText.trim() === 'Check again').click()");
    await expect.poll(() => server.commands.filter(one => one.startsWith("POST /api/check-again")).length).toBe(1);
  } finally { await close(); }
});

it("stays above the model choices, whose own run's rows can't be changed, and leaves Exit Kiln's page to itself", async () => {
  const { page, close } = await open(holding({ ...runningSnapshot(), exit: { available: true, modes: ["after_current_step", "now"], working: true, command: "kiln run docs/prds/customer-returns" } }), { path: "/model-defaults" });
  try {
    await page.waitFor("document.querySelector('[data-stop-waiting]') && document.querySelector('main h1')");
    expect(await usable(page)).toEqual(expect.arrayContaining(["Stop waiting and check the run", "Back to Customer returns"]));
    await page.evaluate("document.querySelector('[data-exit-kiln]').click()");
    await page.waitFor("document.querySelector('[data-mode=\"after_current_step\"]')");
    expect(await page.evaluate("({ card: !!document.querySelector('[data-held-instruction]'), off: [...document.querySelectorAll('[data-mode]')].filter(e => e.disabled).length })")).toEqual({ card: false, off: 0 });
  } finally { await close(); }
});

it("says why Kiln takes no instruction once it can't save the run, with nothing to press, over a page that stops saying the step works", async () => {
  const running = runningSnapshot(); const reason = "A durable control write failed. Restart to reconcile before changing work.";
  const ended: Snapshot = { ...running, phases: running.phases.map(row => row.state === "implementing" ? { ...row, state: "next", interrupted: true } : row) }; delete ended.current;
  const { server, page, close } = await open(running);
  try {
    await page.waitFor("document.querySelector('.pill .spin, .pill svg')");
    server.send("snapshot", { ...ended, storageFault: { reason }, feature: { ...running.feature, state: "needs_you", underlyingState: running.feature.state } });
    await page.waitFor("document.querySelector('[data-storage-fault]')");
    const text = await page.evaluate<string>("document.querySelector('[data-storage-fault]').innerText");
    expect(text).toContain(reason); expect(text).toContain("stop Kiln with Ctrl+C where it runs, then open the run again");
    expect(await page.evaluate("document.querySelectorAll('[data-storage-fault] button').length")).toBe(0);
    expect(await pill(page)).toContain("Needs you"); expect(await pill(page)).not.toMatch(/Implementing/);
    expect(page.problems).toEqual([]);
  } finally { await close(); }
});

/** A finished run once Kiln stopped waiting for an instruction, with one thing Kiln would do by itself left. */
const finishedWaiting = (activityKey: string, left: Partial<Snapshot>): Snapshot => ({ ...completeSnapshot(), restartReview: { activityKey, action: "start" }, ...left });
const offered: NonNullable<Snapshot["afterDelivery"]> = { waiting: true, pullRequests: [], offer: { kind: "offered", available: true, note: "The merge session brings develop in and merges." } };
it.each<[string, Snapshot, string]>([
  ["a merge Auto merge when done would open", finishedWaiting("merge", { afterDelivery: offered, settings: { ...completeSnapshot().settings, autoMerge: { on: true } } as Snapshot["settings"] }), "Kiln was stopped before the merge started PR Merge automatically is on, so Kiln starts the merge Resume Kiln"],
  ["accepted phases still to be prepared", finishedWaiting("5", { continuation: { acceptance: { id: "acceptance", state: "preparing" } } as NonNullable<Snapshot["continuation"]> }), "Kiln starts nothing by itself until you press Resume Kiln, which sets up the workspace for the accepted work and starts its first step."],
  ["a pushed plan still to be read again", finishedWaiting("plan-push-1", { afterDelivery: { ...offered, planPush: { key: "plan-push-1", state: "interrupted", proposalId: "proposal", pushed: true } as NonNullable<Snapshot["afterDelivery"]>["planPush"] & object } }), "The plan is pushed. Kiln checks for new phases again, and starts the build when the same phases are still ready Resume Kiln"],
])("reads Interrupted on a finished run and offers Resume Kiln for %s", async (_what, snapshot, words) => {
  const { server, page, close } = await open(snapshot);
  try {
    const resume = "[...document.querySelectorAll('main button')].filter(e => e.innerText.trim() === 'Resume Kiln')";
    await page.waitFor(`${resume}.length === 1 && !${resume}[0].disabled`);
    expect(await pill(page)).toMatch(/^Interrupted/);
    // A merge Kiln starts by itself asks nothing of the person but Resume Kiln.
    if (snapshot.settings.autoMerge?.on) expect(await pill(page)).not.toContain("Needs you");
    expect(await page.evaluate<string>("document.querySelector('main').innerText.replace(/\\s+/g, ' ')")).toContain(words);
    await page.evaluate(`${resume}[0].click()`);
    await expect.poll(() => server.commands.filter(one => one.startsWith("POST /api/start")).length).toBe(1);
    expect(page.problems).toEqual([]);
  } finally { await close(); }
});
