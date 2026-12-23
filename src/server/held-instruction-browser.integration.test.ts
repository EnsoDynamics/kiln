// The held-instruction card (Kiln Run It Again AC-HOLD-03, mockup 8) and the page beneath it, in the
// built view against a fixture server: what it says, what stays usable under it, what its button
// sends, and the page for a run that then couldn't be read.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { handBackSnapshot, needsYouMessageSnapshot, pausedHoldSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../test-support/sample-snapshots.js";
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
  it("stands above everything else, named, dated and placed, with what its one button does above it", async () => {
    const { server, page, close } = await open(holding(needsYouMessageSnapshot()), { width });
    try {
      await page.waitFor("document.querySelector('[data-stop-waiting]')");
      const text = await cardText(page);
      expect(text).toMatch(/kiln is waiting on an instruction/i);
      expect(text).toContain("Kiln can’t tell whether “Change the Audits model” finished.");
      expect(text).toContain("Given from the command line at 12:04 PM. Nothing is running for it now.");
      expect(text).toContain("it will take no other instruction that changes this run until this one is settled. Exit Kiln still works.");
      expect(text).toContain("If you stop waiting: Kiln records this instruction as not finished, reads the run again from its documents, git and processes, and shows you where the run stands, so you can see whether the Audits model changed. No session starts");
      expect(await page.evaluate("(() => { const card = document.querySelector('[data-held-instruction]'); return { buttons: card.querySelectorAll('button').length, last: card.querySelector('.actions').previousElementSibling.innerText.startsWith('If you stop waiting'), first: card.compareDocumentPosition(document.querySelector('main')) === Node.DOCUMENT_POSITION_FOLLOWING, wide: document.documentElement.scrollWidth <= innerWidth }; })()")).toEqual({ buttons: 1, last: true, first: true, wide: true });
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

/** What a person can press on each page that changes the run: none of it while an instruction is held. */
const settings = ["Keep this computer awake", "Resume after a usage limit", "Allow early merges", "checkbox", "checkbox", "checkbox", "number", "number"];
it.each<[string, () => Snapshot, string[], string?]>([
  ["a stopped phase", needsYouMessageSnapshot, ["Resume", "Check again"]],
  ["a stopped phase with a hand-back", handBackSnapshot, ["Have Kiln resume Phase 2b", "Check Phase 2b again"]],
  ["a working phase", runningSnapshot, [...settings, "Pause after phase 2b"]],
  ["a pause", pausedSnapshot, [...settings, "Start phase 2b"]],
  ["a phase held by Pause now", pausedHoldSnapshot, ["Resume phase 2b"]],
  ["a usage limit", waitingSnapshot, ["Resume now", "Keep this computer awake", "Resume after a usage limit"]],
])("leaves nothing that changes the run usable under the card: %s", async (_name, sample, changes) => {
  const { server, page, close } = await open(sample());
  try {
    await page.waitFor("document.querySelector('main h1')");
    const without = await usable(page);
    expect(without).toEqual(expect.arrayContaining(changes));
    server.send("snapshot", holding(sample()));
    await page.waitFor("document.querySelector('[data-stop-waiting]')");
    const left = [...without];
    for (const one of changes) left.splice(left.indexOf(one), 1);
    expect((await usable(page)).sort()).toEqual([...left, "Stop waiting and check the run"].sort());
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
    for (const one of [...settings, "Start phase 2b"]) expect(left).not.toContain(one);
    expect(left).toContain("Check again");
    await page.evaluate("[...document.querySelectorAll('[data-check-failed] button')].find(e => e.innerText.trim() === 'Check again').click()");
    await expect.poll(() => server.commands.filter(one => one.startsWith("POST /api/check-again")).length).toBe(1);
  } finally { await close(); }
});

it("stays above the model choices, whose own run's rows can't be changed, and leaves Exit Kiln's page to itself", async () => {
  const { page, close } = await open(holding({ ...runningSnapshot(), exit: { available: true, modes: ["after_current_step", "now"], working: true, command: "kiln run docs/prds/customer-returns" } }), { path: "/model-defaults" });
  try {
    await page.waitFor("document.querySelector('[data-stop-waiting]') && document.querySelector('main h1')");
    expect(await usable(page)).toEqual(expect.arrayContaining(["Stop waiting and check the run", "Every PRD on this computer"]));
    await page.evaluate("document.querySelector('[data-exit-kiln]').click()");
    await page.waitFor("document.querySelector('[data-mode=\"after_current_step\"]')");
    expect(await page.evaluate("({ card: !!document.querySelector('[data-held-instruction]'), off: [...document.querySelectorAll('[data-mode]')].filter(e => e.disabled).length })")).toEqual({ card: false, off: 0 });
  } finally { await close(); }
});
