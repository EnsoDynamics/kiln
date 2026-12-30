// The start, run and session pages of a PRD in a real browser, in the states of Kiln Follow Your Run
// UI's mockups (AC-JOURNEY-01 to 04, AC-START-01, AC-START-02, AC-PLAN-01, AC-PLAN-04, AC-BACK-01,
// AC-SAME-02, AC-SAME-03): the bar drawn to its fill, the tabs and the page each state opens, one
// step of the browser's history for each move, what pressing the bar brings into view, and every page
// whole on a phone. What the words are for each state is proved in run-view.test.ts.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { withRunView, type RunFacts } from "../engine/run-view.js";
import type { Snapshot } from "../engine/snapshot.js";
import { CUT_WORDS } from "../test-support/cut-words.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { atWork } from "../test-support/work-in-progress.js";
import { mergedSnapshot } from "../test-support/merge-samples.js";
import { atReview, building, DONE_STAGES, phases, requirements, stages } from "../test-support/run-states.js";
import { closingAuditsSnapshot, completeSnapshot, documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, folderMissingSnapshot, needsYouMessageSnapshot, pausedHoldSnapshot, pausedSnapshot, PHASE_DETAIL_LINES, runningSnapshot, RUNNING_NOW, waitingSnapshot } from "../test-support/sample-snapshots.js";
import { sampleModelsTab, sampleSettingsRows } from "../test-support/sample-tabs.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
const servers: ViewFixtureServer[] = [];
const pages: BrowserPage[] = [];
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await Promise.all(pages.splice(0).map(page => page.close())); await Promise.all(servers.splice(0).map(server => server.close())); });

const serve = async (snapshot: Snapshot, facts?: RunFacts, heartbeatMs?: number, receipts?: unknown[]) => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output: PHASE_DETAIL_LINES, ...(facts ? { facts } : {}), ...(heartbeatMs === undefined ? {} : { heartbeatMs }), ...(receipts ? { respond: (command: string) => Promise.resolve({ status: 200, body: command === "GET /api/live/messages" ? { ok: true, receipts } : { ok: true } }) } : {}) });
  servers.push(server);
  return server;
};
const open = async (address: string, width = 1280) => {
  const page = await chrome.open(address, { width, height: 900, clock: RUNNING_NOW, timeZone: "America/New_York", reducedMotion: true });
  pages.push(page);
  // Laid out in its own fonts: one that arrives later changes the height of what a test has measured or scrolled to.
  await page.waitFor(`document.querySelector("main h1, main h2") && document.body.offsetHeight > 0 && document.fonts.status === "loaded"`, 30_000);
  return page;
};
const openedTab = `document.querySelector("[role=tab][aria-selected=true]")?.id.replace("tab-", "")`;
const tabs = `[...document.querySelectorAll("[role=tab]")].map(tab => tab.id.replace("tab-", "")).join(" ")`;
/** The tabs as a person reads them, without the plan's count. */
const tabNames = `[...document.querySelectorAll("[role=tab]")].map(tab => tab.firstChild.textContent.trim())`;
const TAB_NAMES: Record<string, string> = { plan: "Plan", models: "Models", settings: "Settings", review: "Review" };
const address = `location.pathname + location.search`;
/** Whether an element's top is on the screen. */
const inView = (selector: string) => `(() => { const box = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return !!box && box.height > 0 && box.top >= -1 && box.top < innerHeight; })()`;

/** A snapshot with its bar, header and plan, as the engine sends one. */
const published = (snapshot: Snapshot) => withRunView(structuredClone(snapshot), { ...DONE_STAGES, ...planned });
const running = () => building(phases(2, ["3", "4"]), { "3": "running", "4": "running" });
const planned: RunFacts = { plannedPhases: phases(0) };
const finalReview = () => requirements(stages(8, "needs_you"), "final_review", atReview("final"));
/** The final review while feedback sent there is worked in: the session's card over what was sent (mockup 2.4). */
const feedbackWorkedIn = () => {
  const { snapshot: work } = atWork(["3"]);
  const review = atReview("final");
  delete review.review; delete review.build;
  const at = "2026-12-14T21:55:00Z";
  return requirements(stages(8, "running").map((row, index) => index === 8 ? { ...row, refreshing: "feedback" as const } : row), "implementing", { ...review, refreshing: "feedback", returnsToReview: true, feedback: [{ id: "m-1", text: "Leave gift cards out of the first version.", at, state: "read", readAt: at }] }, { current: { ...work.current!, phaseId: "req-a9" }, liveControl: work.liveControl! });
};
/** Source material before Start: every row of both tabs still open. */
const sourceStart = () => {
  const { settings, documents, repositories } = documentsFoundSnapshot();
  return requirements(stages(0), "not_started", { start: documents!.start! }, { settings, repositories, modelsTab: sampleModelsTab(), settingsRows: sampleSettingsRows({ requirements: { early: "ahead", final: "ahead", refined: false } }) });
};
/** A PRD begun by hand, before Start. */
const begunByHand = () => {
  const snapshot = sourceStart();
  Object.assign(snapshot.requirements!, { standsAt: "PRD written, no technical design yet", origin: { ...snapshot.requirements!.origin, kind: "prd" } });
  return snapshot;
};
/** Finished documents with a check that fails, a repository to find and an agent that isn't ready (mockup 3.3). */
const heldStart = () => {
  const snapshot = documentsFoundRepositoriesSnapshot();
  snapshot.documents!.checks = [{ name: "phase-3-returns-dashboard.md cites AC-DASH-09, which the PRD doesn't have.", passed: false, text: "phase-3-returns-dashboard.md cites AC-DASH-09, which the PRD doesn't have." }, ...snapshot.documents!.checks];
  snapshot.repositories.find(row => row.kind !== "prd")!.question = { kind: "where", repository: "acme-labs/storefront", label: "storefront", searchedFrom: "~/devel", checkouts: [], found: 0 };
  snapshot.settings.models.problem = "Claude Code isn't signed in. Run claude auth login, then check again.";
  return snapshot;
};
const STATES: { name: string; snapshot: () => Snapshot; facts?: RunFacts; page: "start" | "run"; tabs: string; opens: string; fill: number; marker: string }[] = [
  { name: "the requirements before Start", snapshot: sourceStart, page: "start", tabs: "plan models settings", opens: "models", fill: 0, marker: "Ready to start · the requirements" },
  { name: "requirements begun by hand", snapshot: begunByHand, page: "start", tabs: "plan models settings", opens: "models", fill: 0, marker: "Ready to start · the requirements" },
  { name: "finished documents before Start", snapshot: documentsFoundSnapshot, page: "start", tabs: "plan models settings", opens: "models", fill: 25, marker: "Ready to build · 5 phases" },
  { name: "a requirements stage", snapshot: () => requirements(stages(1, "running"), "implementing"), page: "run", tabs: "plan models settings", opens: "plan", fill: 4.2, marker: "Now · Refine the PRD" },
  { name: "the early review", snapshot: () => requirements(stages(2, "needs_you"), "early_review", atReview("early")), page: "start", tabs: "plan models settings review", opens: "review", fill: 6.9, marker: "Needs you · your early review" },
  { name: "the final review", snapshot: finalReview, facts: planned, page: "start", tabs: "plan models settings review", opens: "review", fill: 23.6, marker: "Needs you · your final review" },
  { name: "a final review whose feedback is being worked in", snapshot: feedbackWorkedIn, facts: planned, page: "start", tabs: "plan models settings review", opens: "review", fill: 23.6, marker: "Now · working your feedback in" },
  { name: "a start several things hold back", snapshot: heldStart, page: "start", tabs: "plan models settings", opens: "models", fill: 25, marker: "Not ready · a check to settle" },
  { name: "two phases at once", snapshot: running, facts: DONE_STAGES, page: "run", tabs: "plan models settings", opens: "plan", fill: 34.4, marker: "Now · phases 3 and 4" },
  { name: "a stopped phase", snapshot: needsYouMessageSnapshot, page: "run", tabs: "plan models settings", opens: "plan", fill: 37.5, marker: "Needs you · phase 2b" },
  { name: "a paused run", snapshot: pausedSnapshot, page: "run", tabs: "plan models settings", opens: "plan", fill: 35, marker: "Paused · before phase 2b" },
  { name: "a run waiting for usage", snapshot: waitingSnapshot, page: "run", tabs: "plan models settings", opens: "plan", fill: 37.5, marker: "Waiting for usage · phase 2b" },
  { name: "an audit's added phases", snapshot: () => closingAuditsSnapshot(), page: "run", tabs: "plan models settings", opens: "plan", fill: 56.3, marker: "Now · phase 10" },
  { name: "a pull request to merge", snapshot: completeSnapshot, page: "run", tabs: "plan models settings", opens: "plan", fill: 93.8, marker: "Needs you · merge #218" },
  { name: "a merged run", snapshot: mergedSnapshot, page: "run", tabs: "plan models settings", opens: "plan", fill: 100, marker: "Merged · #218 is in develop" },
];

/** The rows the open tab draws, by the names a person reads, and the kinds of control in each one that can be changed (AC-SAME-01). */
const ROWS = `(() => {
  const rows = [...document.querySelectorAll("[role=tabpanel]:not([hidden]) :is([data-row], [data-setting])")];
  const key = row => row.dataset.row ?? row.dataset.setting;
  return { names: rows.map(row => key(row) + " | " + row.querySelector(".name, h3, strong")?.firstChild.textContent.trim()),
    controls: Object.fromEntries(rows.filter(row => row.dataset.canChange === "true" || row.dataset.row && !row.querySelector("[data-row-state]")).map(row => [key(row), [...new Set([...row.querySelectorAll("button, input, select")].filter(control => !control.closest(".question")).map(control => control.type))].sort().join(" ")])) };
})()`;
const sameRows: Record<string, string[]> = {};
const sameControls: Record<string, string> = {};

/** The bar as it is drawn. */
const BAR = `document.querySelector("[data-journey]").outerHTML`;
/** What a page is drawn like: the bar against its own fill, the name's size, and anything wider than the screen. */
const LAYOUT = `(() => {
  const box = selector => { const at = document.querySelector(selector)?.getBoundingClientRect(); return at && { left: at.left, right: at.right, top: at.top, bottom: at.bottom, width: at.width }; };
  const main = document.querySelector("main"), style = getComputedStyle(main);
  const size = element => parseFloat(getComputedStyle(element).fontSize);
  const shown = [...document.querySelectorAll("body *")].filter(element => element.getClientRects().length && [...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()));
  const name = document.querySelector("h1");
  return {
    page: main.dataset.page,
    column: main.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    bar: box("[data-journey]"), track: box("[data-fill]"), fill: box("[data-fill] .fill"), dot: box("[data-fill] .dot"), marker: box("[data-marker]"), percent: Number(document.querySelector("[data-fill]").dataset.fill),
    markerWords: document.querySelector("[data-marker]").innerText.trim(), parts: [...document.querySelectorAll("[data-part]")].map(part => part.getBoundingClientRect().left),
    barHeading: document.querySelector("[data-journey] h2")?.textContent.trim(), partNames: [...document.querySelectorAll("[data-part] .nm")].map(name => name.textContent.trim()),
    totals: document.querySelector("[data-journey] [data-totals]")?.innerText.replace(/\\s+/g, " ").trim(),
    nameLargest: shown.filter(element => element !== name && size(element) >= size(name)).map(element => element.textContent.trim()),
    tabs: box(".tabbed"), side: box(".columns > .side"), cards: box(".columns > .cards"),
    card: box("#start-card"), accounts: box(".columns > .side [data-accounts]"),
    cut: ${CUT_WORDS},
    scrolls: document.documentElement.scrollWidth > innerWidth,
  };
})()`;
interface Box { left: number; right: number; top: number; bottom: number; width: number }
interface Layout { page: string; column: number; bar: Box; track: Box; fill: Box; dot: Box; marker: Box; percent: number; markerWords: string; barHeading: string | undefined; partNames: string[]; totals: string | undefined; parts: number[]; nameLargest: string[]; tabs: Box | undefined; side: Box | undefined; cards: Box | undefined; card: Box | undefined; accounts: Box | undefined; cut: string[]; scrolls: boolean }

function expectBar(at: Layout, width: number): void {
  expect([at.barHeading, ...at.partNames]).toEqual(["Overall progress for this PRD", "Requirements", "Phases", "Audits", "Merge"]);
  expect(at.bar.width).toBeCloseTo(at.column, 0);
  // The fill ends where the share says, with the dot on its end, and each part starts its own quarter.
  expect(Math.abs(at.fill.width - at.track.width * at.percent / 100)).toBeLessThan(1.5);
  expect(Math.abs((at.dot.left + at.dot.right) / 2 - at.fill.right)).toBeLessThan(1.5);
  at.parts.forEach((left, quarter) => expect(Math.abs(left - at.track.left - at.track.width * quarter / 4)).toBeLessThan(2));
  // The marker's words stay whole under the bar, beneath the end of the fill unless they would run past its right edge.
  expect(at.marker.top).toBeGreaterThanOrEqual(at.track.bottom);
  expect(at.marker.left).toBeGreaterThanOrEqual(at.track.left - 1);
  expect(at.marker.right).toBeLessThanOrEqual(at.track.right + 1);
  expect(at.marker.left <= at.dot.right + 1).toBe(true);
  expect([at.scrolls, at.nameLargest, at.cut, width]).toEqual([false, [], [], width]);
}

it.each(STATES)("draws $name on its page, with its tabs, its bar and nothing wider than a phone", async ({ name, snapshot, facts, page: which, tabs: shown, opens, fill, marker }) => {
  const server = await serve(snapshot(), facts);
  const [wide, phone] = await Promise.all([open(server.address), open(server.address, 390)]);
  for (const [page, width] of [[wide, 1280], [phone, 390]] as const) {
    expect(await page.evaluate(`[${tabs}, ${openedTab}]`)).toEqual([shown, opens]);
    expect(await page.evaluate(tabNames)).toEqual(shown.split(" ").map(tab => TAB_NAMES[tab]));
    const at = await page.evaluate<Layout>(LAYOUT);
    expect([at.page, at.markerWords]).toEqual([which, marker]);
    expect(at.percent).toBe(fill);
    // Before Start, from source material, begun by hand or from finished documents, the bar's times say so (AC-JOURNEY-01).
    if (/^Ready to|^Not ready/.test(marker)) expect(at.totals).toBe("Not started yet");
    expectBar(at, width);
    // Where there is room the start page's tabs stand beside its card, and the run page's across the page under the cards and the accounts.
    const { tabs: under, side, cards } = at as { tabs: Box; side: Box; cards?: Box };
    if (width === 390) expect(under.top).toBeGreaterThanOrEqual((which === "start" ? at.card! : side).bottom);
    else if (which === "start") expect(side.left).toBeGreaterThan(under.right);
    else { expect(side.left).toBeGreaterThan(cards!.right); expect(under.top).toBeGreaterThanOrEqual(Math.max(side.bottom, cards!.bottom)); expect(under.width).toBe(at.bar.width); }
    // The Accounts card itself stands in the right-hand column of both pages (AC-ACCOUNTS-01).
    expect(at.accounts).toBeDefined();
    if (width === 1280) expect(at.accounts!.left).toBeGreaterThan((which === "start" ? under : cards!).right);
    // On a start page the start card comes first, with the accounts under it, and on a phone under the tabs; the run page's cards come before both there.
    if (which === "start") expect(at.accounts!.top).toBeGreaterThanOrEqual((width === 390 ? under : at.card!).bottom);
    else if (width === 390) expect(side.top).toBeGreaterThanOrEqual(cards!.bottom);
    if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, `${name.replaceAll(" ", "-")}-${width}.png`), await page.screenshot());
    const card = new Set<string>();
    for (const tab of shown.split(" ")) {
      await openTab(page, tab as "plan");
      // A command in a tab just opened becomes one to press only once it has been measured.
      await page.waitFor(`!${CUT_WORDS}.length`, 2_000).catch(() => {});
      expect([tab, await page.evaluate(`document.documentElement.scrollWidth > innerWidth`), await page.evaluate(CUT_WORDS)]).toEqual([tab, false, []]);
      if (which === "start") card.add(await page.evaluate(`(() => { const card = document.querySelector("#start-card"), from = card.getBoundingClientRect(); return JSON.stringify([from.height, ...[...card.querySelectorAll("[data-kept], .go")].map(part => part.getBoundingClientRect().top - from.top)]); })()`));
      if (tab === "models" || tab === "settings") {
        const rows = await page.evaluate<{ names: string[]; controls: Record<string, string> }>(ROWS);
        expect(rows.names.length).toBeGreaterThan(7);
        expect(rows.names).toEqual(sameRows[tab] ??= rows.names);
        for (const [row, controls] of Object.entries(rows.controls)) { expect(controls).not.toBe(""); expect([row, controls]).toEqual([row, sameControls[row] ??= controls]); }
      }
    }
    // The open tab's own link goes, and nothing else on the start card moves (AC-START-04).
    if (which === "start") expect([...card]).toHaveLength(1);
    // Each of its links opens the tab it names.
    if (name === "finished documents before Start") for (const [kept, other] of [["settings", "models"], ["models", "settings"]] as const) {
      const shows = (part: string) => `getComputedStyle(document.querySelector("#start-card [data-kept=${part}] [data-opens]")).visibility === "visible"`;
      await openTab(page, other);
      await page.click(`#start-card [data-kept=${kept}] [data-opens]`);
      await page.waitFor(`${openedTab} === "${kept}"`);
      expect(await page.evaluate(`[document.querySelector("#panel-${kept}").hidden, ${shows(kept)}, ${shows(other)}]`)).toEqual([false, false, true]);
    }
    expect(page.problems).toEqual([]);
  }
}, 60_000);

it("still opens a command cut short when fonts land while its tab is hidden (AC-SAME-03)", async () => {
  const { snapshot, facts } = STATES.find(state => state.name === "the early review")!;
  const page = await open((await serve(snapshot(), facts)).address, 390);
  await openTab(page, "review");
  const command = "#panel-review [data-command] [data-shortened=cut]";
  await page.waitFor(`document.querySelector("${command}")`);
  // Hidden and shown between two frames, its box never changes size as the browser reports it.
  await page.evaluate(`(() => { const panel = document.querySelector("#panel-review"); panel.hidden = true; document.fonts.dispatchEvent(new Event("loadingdone")); panel.hidden = false; })()`);
  await page.evaluate(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))`);
  await page.click(command);
  await page.waitFor(`document.querySelector("#panel-review [data-command] [data-shortened=open]")`);
  expect(page.problems).toEqual([]);
});

it("keeps the start card in view as its page scrolls, and shows a part's name in full once it is pressed on a phone", async () => {
  const start = await open((await serve(finalReview(), planned)).address);
  await openTab(start, "plan");
  await start.evaluate("scrollTo(0, 600)");
  await start.waitFor("scrollY > 300");
  expect(await start.evaluate(inView("#start-card"))).toBe(true);
  // A card with much to settle takes most of the window: the accounts it points to can still be brought into view, uncovered.
  const held = await open((await serve(heldStart())).address);
  await held.evaluate("scrollTo(0, 600)");
  await held.waitFor("scrollY > 300");
  await held.evaluate(`document.querySelector(".side > :last-child").scrollIntoView({ block: "end" })`);
  expect(await held.evaluate(`(() => { const accounts = document.querySelector(".side > :last-child"), box = accounts.getBoundingClientRect(); return [0.1, 0.5, 0.95].map(at => accounts.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height * at))); })()`)).toEqual([true, true, true]);
  const phone = await open((await serve(running(), DONE_STAGES)).address, 390);
  const name = `document.querySelector('[data-part="requirements"] .nm')`;
  // On a phone as narrow as this one a longer name would be cut; make it so, then press it.
  await phone.evaluate(`${name}.append(" of this whole customer returns PRD")`);
  expect(await phone.evaluate(`${name}.scrollWidth > ${name}.clientWidth`)).toBe(true);
  await phone.click('[data-part="requirements"]');
  await phone.waitFor(`${name}.scrollWidth <= ${name}.clientWidth && getComputedStyle(${name}).whiteSpace === "normal"`);
}, 60_000);

it("draws All work, Back to the run and the way back from Model defaults as one button, at the top left of the page (AC-BACK-01)", async () => {
  const snapshot = runningSnapshot();
  snapshot.home = { address: "http://127.0.0.1:41250/home", name: "Home", needsYou: 0, working: 1, startedHere: true };
  const server = await serve(snapshot);
  const looks: unknown[] = [];
  for (const [path, words] of [["", "All work"], ["/phase/2b", "Back to the run"], ["/model-defaults", "Back to Customer returns"]] as const) {
    const page = await open(server.address + path);
    await page.waitFor(`document.querySelector("[data-back]") && document.fonts.status === "loaded"`);
    const back = await page.evaluate<{ words: string; look: unknown; first: boolean; atLeft: boolean }>(`(() => {
      const back = document.querySelector("[data-back]"), box = back.getBoundingClientRect(), style = getComputedStyle(back);
      const main = document.querySelector("main"), column = main.getBoundingClientRect().left + parseFloat(getComputedStyle(main).paddingLeft);
      const heading = document.querySelector("h1").getBoundingClientRect();
      return { words: back.innerText.trim(), first: box.bottom <= heading.top, atLeft: Math.abs(box.left - column) < 1,
        look: [box.left, box.top, box.height, !!back.querySelector("svg"), ...["fontSize", "fontWeight", "color", "backgroundColor", "borderTopWidth", "borderTopStyle", "borderTopColor", "borderRadius", "paddingLeft"].map(one => style[one])] };
    })()`);
    expect(back).toMatchObject({ words, first: true, atLeft: true });
    looks.push(back.look);
  }
  expect(looks[1]).toEqual(looks[0]);
  expect(looks[2]).toEqual(looks[0]);
}, 60_000);

it("keeps the header, the bar and the way back on a session's page, and every page whole on a phone", async () => {
  const timed = runningSnapshot();
  timed.feature.timing = { runningMs: 100 * 60_000, waitingMs: 30 * 60_000, asOf: new Date(RUNNING_NOW).toISOString() };
  const server = await serve(timed);
  // The run page's bar itself, with its totals, parts and marker, is what a session page shows (AC-SAME-02).
  const run = await open(server.address);
  const bar = await run.evaluate<string>(BAR);
  // Each open page holds a connection for its events, and Chrome allows one server six.
  await pages.splice(pages.indexOf(run), 1)[0]!.close();
  for (const path of ["/phase/1", "/phase/2b"]) for (const width of [1280, 390]) {
    const page = await open(server.address + path, width);
    const at = await page.evaluate<Layout>(LAYOUT);
    expect(at.page).toBe("session");
    expectBar(at, width);
    expect(at.totals).toBe("1h 40m running · 30m waiting · since 9:17 AM");
    expect(await page.evaluate(BAR)).toBe(bar);
    // One column on a phone: what stands beside the session where there is room comes after it (AC-SAME-03).
    await page.waitFor(`document.querySelector(".detail .main") && document.querySelector(".detail .beside")`);
    const [main, beside] = await page.evaluate<[Box, Box]>(`[".detail .main", ".detail .beside"].map(selector => { const { left, right, top, bottom, width } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom, width }; })`);
    if (width === 390) expect(beside.top).toBeGreaterThanOrEqual(main.bottom);
    else expect(beside.left).toBeGreaterThanOrEqual(main.right);
    expect(await page.evaluate(`[...document.querySelectorAll("[data-back]")].map(link => link.innerText.trim())`)).toEqual(["Back to the run"]);
  }
  const defaults = await open(`${server.address}/model-defaults`, 390);
  expect(await defaults.evaluate(`[document.documentElement.scrollWidth > innerWidth, document.querySelector("[data-back]").innerText.trim()]`)).toEqual([false, "Back to Customer returns"]);
  // A missing folder has its own page; with nowhere to go back to, a run no home screen started shows no way back.
  const gone = await serve(folderMissingSnapshot("gone"));
  const page = await open(gone.address, 390);
  expect(await page.evaluate(`[document.documentElement.scrollWidth > innerWidth, document.querySelectorAll("[data-back]").length]`)).toEqual([false, 0]);
}, 60_000);

// A running card and a stop are in work-in-progress-cards-browser and stops-browser.
it("holds back commands and controls on a review and a finished session once Kiln is lost, and gives them back with the text still there", async () => {
  const command = { kind: "reopens" as const, lead: "Or talk it through in a terminal", command: "cd ~/work/acme-shop && claude --resume 7f3a" };
  const review = finalReview();
  review.requirements!.review!.terminal = command;
  const finished = runningSnapshot();
  finished.sessionTerminals = { 1: command };
  const [reviewServer, finishedServer] = [await serve(review, planned, 500), await serve(finished, undefined, 500)];
  const [page, session] = [await open(reviewServer.address), await open(`${finishedServer.address}/phase/1`)];
  const shows = (text: string) => `document.querySelector("main").innerText.replace(/\\s+/g, " ").includes(${JSON.stringify(text)})`;
  const pressable = `[...document.querySelectorAll("#start-card button, [data-feedback] button, [data-feedback] textarea")].filter(one => !one.matches(":disabled")).map(one => one.innerText)`;
  await Promise.all([page, session].map(one => one.waitFor(shows("claude --resume 7f3a"))));
  await page.evaluate(`(() => { const field = document.querySelector("[data-feedback] textarea"); field.value = "Leave out shipping."; field.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  const ports = [reviewServer, finishedServer].map(one => Number(new URL(one.address).port));
  await Promise.all([reviewServer.close(), finishedServer.close()]);
  await Promise.all([page, session].map(one => one.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000)));
  // `kiln status` gives a review's command, and not a finished session's.
  expect(await page.evaluate(shows(`Reconnect to see this command. If Kiln is closed, kiln status ${review.feature.prdFolder} gives it.`))).toBe(true);
  expect(await session.evaluate(shows("Reconnect to see this command."))).toBe(true);
  expect(await session.evaluate(shows("If Kiln is closed, kiln status"))).toBe(false);
  for (const one of [page, session]) expect(await one.evaluate(shows("claude --resume 7f3a"))).toBe(false);
  expect(await page.evaluate(pressable)).toEqual([]);
  // The review, what it says and what was typed stay where they were.
  expect(await page.evaluate(`[${openedTab}, document.querySelector("[data-feedback] textarea").value]`)).toEqual(["review", "Leave out shipping."]);
  servers.push(await serveViewFixture({ port: ports[0]!, folder: "customer-returns", snapshot: review, facts: planned }));
  await page.waitFor(shows("claude --resume 7f3a"), 30_000);
  expect(await page.evaluate(`document.querySelector("[data-feedback] textarea").value`)).toBe("Leave out shipping.");
}, 90_000);

describe("moving around", () => {
  it("makes each tab and page one step of the browser's history, and leads back to a fixed place from a link", async () => {
    const server = await serve(running(), DONE_STAGES);
    const page = await open(server.address);
    const steps = await page.evaluate<number>("history.length");
    await openTab(page, "settings");
    await openTab(page, "models");
    // Pressing the tab already open is no step.
    await page.click("#tab-models");
    expect(await page.evaluate(`[${address}, history.length]`)).toEqual(["/customer-returns?tab=models", steps + 2]);
    await page.navigate("history.back()");
    await page.waitFor(`${openedTab} === "settings"`);
    await openTab(page, "plan");
    await page.click('[data-plan-row="3"] a');
    await page.waitFor(`document.querySelector("main").dataset.page === "session"`);
    expect(await page.evaluate(address)).toBe("/customer-returns/phase/3");
    await page.navigate("history.back()");
    await page.waitFor(`${openedTab} === "plan"`);
    // Opened from a link, with no page behind it, the way back still leads to the run.
    const linked = await open(`${server.address}/phase/3`);
    await linked.click("[data-back]");
    await linked.waitFor(`document.querySelector("main").dataset.page === "run"`);
    expect(await linked.evaluate(address)).toBe("/customer-returns");
    // A tab the page doesn't have opens the page's own.
    const unknown = await open(`${server.address}?tab=review`);
    expect(await unknown.evaluate(openedTab)).toBe("plan");
  }, 60_000);

  it("opens the plan at the part pressed, from a session's page too, and the work the marker names", async () => {
    const server = await serve(running(), DONE_STAGES);
    const page = await open(`${server.address}?tab=models`);
    expect(await page.evaluate(`document.querySelector("#plan-requirements-rows").hidden`)).toBe(true);
    await page.click('[data-part="requirements"]');
    await page.waitFor(`${openedTab} === "plan" && !document.querySelector("#plan-requirements-rows").hidden && ${inView("#plan-requirements")}`);
    await page.click("[data-marker]");
    await page.waitFor(inView("#work-3"));
    await page.click('[data-plan-row="3"] a');
    await page.waitFor(`document.querySelector("main").dataset.page === "session"`);
    await page.click('[data-part="merge"]');
    await page.waitFor(`document.querySelector("main").dataset.page === "run" && ${openedTab} === "plan" && ${inView("#plan-merge")}`);
    // What the person opened stays open, on whichever page of the PRD.
    expect(await page.evaluate(`document.querySelector("#plan-requirements-rows").hidden`)).toBe(false);
    // An open section closes too, stays closed as the run moves on, and opens again.
    const phasesShown = `[!document.querySelector("#plan-phases-rows").hidden, document.querySelector("#plan-phases .head").getAttribute("aria-expanded")].join(" ")`;
    expect(await page.evaluate(phasesShown)).toBe("true true");
    await page.click("#plan-phases .head");
    await page.waitFor(`${phasesShown} === "false false"`);
    server.send("snapshot", published(building(phases(3, ["4"]), { "4": "running" })));
    await page.waitFor(`document.querySelector("[data-marker]").innerText.trim() === "Now · phase 4"`);
    expect(await page.evaluate(phasesShown)).toBe("false false");
    await page.click("#plan-phases .head");
    await page.waitFor(`${phasesShown} === "true true"`);
  }, 60_000);

  it("opens the new page's own tab when Start or a review moves the PRD, and no other change moves a tab", async () => {
    const server = await serve(requirements(stages(7, "running"), "implementing"));
    const page = await open(`${server.address}?tab=settings`);
    server.send("snapshot", published(requirements(stages(8, "running"), "implementing")));
    await page.waitFor(`document.querySelector("[data-marker]").innerText.includes("Final stakeholder review")`);
    expect(await page.evaluate(`[${openedTab}, ${address}]`)).toEqual(["settings", "/customer-returns?tab=settings"]);
    server.send("snapshot", published(finalReview()));
    await page.waitFor(`${openedTab} === "review"`);
    expect(await page.evaluate(address)).toBe("/customer-returns");
    // What is typed there survives a look at another tab.
    await page.evaluate(`(() => { const box = document.querySelector("#panel-review textarea"); box.value = "Gift cards too"; box.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await openTab(page, "plan");
    await openTab(page, "review");
    expect(await page.evaluate(`document.querySelector("#panel-review textarea").value`)).toBe("Gift cards too");
    server.send("snapshot", published(building(phases(0, ["1"]), { "1": "running" })));
    await page.waitFor(`document.querySelector("main").dataset.page === "run" && ${openedTab} === "plan"`);
  }, 60_000);
});

it("puts the card of the session working feedback in at the top of the Review tab, over the review and what was sent (AC-REVIEW-02)", async () => {
  const page = await open((await serve(feedbackWorkedIn(), planned)).address);
  const tops = await page.evaluate<number[]>(`["#panel-review .work", "#panel-review [data-review]", "#panel-review [data-after-feedback-working]", "#panel-review [data-command-away]"].map(selector => document.querySelector(selector).getBoundingClientRect().top)`);
  expect(tops).toEqual([...tops].sort((one, other) => one - other));
  expect(await page.evaluate(`document.querySelector("#panel-review").firstElementChild.className`)).toContain("work");
  expect(await page.evaluate(`document.querySelector("#start-card .go").innerText.trim()`)).toBe("Start when my feedback is in");
}, 60_000);

const LONG_REPLY = Array.from({ length: 300 }, (_, line) => `Line ${line + 1} of the reply the review gave.`).join("\n");
/** The places a person's own words stand on a page, each with a long message and, where a list holds them, a short one. */
const SENT: { name: string; snapshot: () => Snapshot; facts?: RunFacts; place: string; shortToo: boolean; receipts?: unknown[]; before?: string }[] = [
  { name: "in the Review tab while feedback is worked in", facts: planned, place: "#panel-review", shortToo: true, snapshot: () => { const snapshot = feedbackWorkedIn(), [one] = snapshot.requirements!.feedback; snapshot.requirements!.feedback = [{ ...one!, id: "m-0", text: LONG_REPLY }, one!]; return snapshot; } },
  { name: "under a requirements stage", place: "#run-cards", shortToo: true, snapshot: () => { const snapshot = requirements(stages(1, "running"), "implementing"), [one] = feedbackWorkedIn().requirements!.feedback; snapshot.requirements!.feedback = [{ ...one!, id: "m-0", text: LONG_REPLY }, one!]; return snapshot; } },
  { name: "in a reply Kiln kept unsent", place: "#run-cards", shortToo: false, snapshot: () => ({ ...needsYouMessageSnapshot(), unsentReplies: [{ id: "r-1", text: LONG_REPLY }] }) },
  { name: "in a message whose delivery Kiln can't confirm", place: "#run-cards", shortToo: false, snapshot: pausedHoldSnapshot, receipts: [{ id: "m-1", accepted_at: "2026-10-17T15:40:00Z", message: { text: LONG_REPLY, delivery: "uncertain" } }] },
  { name: "in a stop for feedback that wasn't worked in", place: "[data-stop-found]", shortToo: false, before: "m-1 was not worked in: ", snapshot: () => { const snapshot = needsYouMessageSnapshot(); snapshot.needsYou!.checks = [{ name: "Feedback worked in", passed: false, facts: [`m-1 was not worked in: ${LONG_REPLY}`] }]; return snapshot; } },
];
it.each(SENT)("scrolls a long message inside its own box $name, with all its text there (AC-SAME-03)", async ({ snapshot, facts, place, shortToo, receipts, before = "" }) => {
  const server = await serve(snapshot(), facts, undefined, receipts);
  // One page after the other: Chrome measures nothing again in a page that stands behind another.
  for (const width of [1280, 390]) {
    const page = await open(server.address, width);
    const boxes = `[...document.querySelectorAll("${place} [data-sent-text]")]`;
    await page.waitFor(`${boxes}[0]?.tabIndex === 0`);
    const [long, short] = await page.evaluate<{ text: string; height: number; lines: number; focusable: boolean; overflow: string }[]>(`${boxes}.map(box => ({ text: box.textContent, height: box.clientHeight, lines: box.clientHeight / parseFloat(getComputedStyle(box).lineHeight), focusable: box.tabIndex === 0, overflow: getComputedStyle(box).overflowY }))`);
    expect(long!.text).toBe(before + LONG_REPLY);
    // One a wheel or a finger can scroll, not only a script.
    expect(long!.overflow).toBe("auto");
    expect(long!.lines).toBeGreaterThan(10);
    expect(long!.lines).toBeLessThan(11);
    // Its last line is reached by scrolling the box, not the page.
    expect(await page.evaluate(`(() => { const box = ${boxes}[0], before = scrollY; box.scrollTop = box.scrollHeight; const words = document.createRange(); words.selectNodeContents(box); return [scrollY === before, words.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom + 1]; })()`)).toEqual([true, true]);
    // A short one stands whole, with nothing to stop at for the Tab key.
    expect(short && { whole: short.lines < 5, focusable: short.focusable }).toEqual(shortToo ? { whole: true, focusable: false } : undefined);
    expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
    // One that no longer fits, as when the window narrows, gets its stop then.
    if (shortToo) { await page.evaluate(`${boxes}[1].style.width = "24px"`); await page.waitFor(`${boxes}[1].tabIndex === 0`); await page.evaluate(`${boxes}[1].style.width = ""`); await page.waitFor(`${boxes}[1].tabIndex !== 0`); }
    if (process.env.KILN_SCREENSHOTS) { await page.evaluate(`${boxes}[0].scrollTop = 0, ${boxes}[0].scrollIntoView({ block: "center" })`); writeFileSync(join(process.env.KILN_SCREENSHOTS, `sent-${SENT.findIndex(one => one.snapshot === snapshot)}-${width}.png`), await page.screenshot()); }
  }
}, 60_000);

it("shows everything a person's feedback changed, however long the list (AC-SAME-03)", async () => {
  const changed = { commit: "69e6e53", items: Array.from({ length: 40 }, (_, item) => `Change ${item + 1} the feedback made.`) };
  const review = finalReview(), stage = requirements(stages(3, "running"), "implementing");
  review.requirements!.review!.whatChanged = changed;
  stage.requirements!.whatChanged = { kind: "early", ...changed };
  for (const snapshot of [review, stage]) {
    const page = await open((await serve(snapshot, planned)).address);
    // The list's last line is drawn, and neither it nor anything around it is cut or scrolls by itself.
    expect(await page.evaluate(`(() => { const items = [...document.querySelectorAll("main li")].filter(item => item.textContent.startsWith("Change ")), around = []; for (let one = items[0]; one && one.tagName !== "MAIN"; one = one.parentElement) around.push(one); return [items.map(item => item.textContent), items.at(-1).getClientRects().length, around.filter(one => getComputedStyle(one).overflowY !== "visible").length]; })()`)).toEqual([changed.items, 1, 0]);
  }
}, 60_000);

it("once Kiln is lost at a review, keeps its pages and what was typed, holds what needs Kiln, and says how to see the command again (AC-REVIEW-01)", async () => {
  const server = await serve(finalReview(), planned);
  const page = await open(server.address);
  expect(await page.evaluate(`document.querySelector("[data-own-session] [data-command]").dataset.command`)).toContain("claude --resume");
  await page.evaluate(`(() => { const box = document.querySelector("#panel-review textarea"); box.value = "Gift cards too"; box.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await server.close();
  servers.splice(0);
  await page.waitFor(`document.querySelector("[data-own-session] [data-terminal=withheld]")`, 30_000);
  expect(await page.evaluate(`document.querySelector("#panel-review textarea").value`)).toBe("Gift cards too");
  expect(await page.evaluate(`["#panel-review textarea", "[data-action=send-feedback]", "[data-resume]", "#start-card .go"].map(selector => document.querySelector(selector).matches(":disabled"))`)).toEqual([true, true, true, true]);
  expect(await page.evaluate(`document.querySelector("[data-own-session] [data-terminal]").innerText`)).toBe("Reconnect to see this command. If Kiln is closed, kiln status docs/prds/customer-returns/ gives it.");
}, 60_000);

it("once Kiln is lost, says what was last known, stops every spinner and holds what needs Kiln, while tabs and the plan still open", async () => {
  const server = await serve(running(), DONE_STAGES);
  const page = await open(server.address);
  await server.close();
  servers.splice(0);
  await page.waitFor(`document.querySelector("[data-run-state]").innerText.startsWith("Last known")`, 30_000);
  expect(await page.evaluate(`[document.querySelector("[data-run-state] .pill").innerText.trim(), document.querySelector("[data-marker]").innerText.trim(), document.querySelector("#run-cards").disabled, document.querySelector('[data-plan-row="3"] .pill').innerText.trim()]`))
    .toEqual(["Last known: Running phases 3 and 4", "Last known: running phases 3 and 4", true, "Last known: Running"]);
  expect(await page.evaluate(`[...document.querySelectorAll("main *")].filter(element => element.getClientRects().length && getComputedStyle(element).animationName !== "none").length`)).toBe(0);
  await page.click('[data-part="requirements"]');
  await page.waitFor(`!document.querySelector("#plan-requirements-rows").hidden`);
  await openTab(page, "settings");
  expect(await page.evaluate(openedTab)).toBe("settings");
}, 60_000);
