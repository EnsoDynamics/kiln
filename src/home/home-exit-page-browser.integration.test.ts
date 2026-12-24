// The home screen's exit page with a long list of runs it stops (Kiln Home Status and Navigation
// AC-EXIT-02): in headless Chrome at a laptop-sized window, which fifteen rows would overrun, the list scrolls by itself and the choices under
// it stay in view; a working line's moving mark, still for a person who asked for reduced motion
// (AC-GROUP-03); a line's Summary cut to one line with More where it is cut, and Less, with its facts always shown
// (Kiln Home Find Your Work AC-FACTS-01, AC-FACTS-02; Kiln Home Next Step AC-LINE-01, AC-LINE-02); and a Finished line as one row.
// The built view, served as the home process serves it, with a fixture home list.

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { HomeList } from "./home.js";
import type { HomeItem } from "./scan.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { runningSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
let server: ViewFixtureServer | undefined;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await server?.close(); server = undefined; });

const SINCE = new Date(Date.now() - 42 * 60_000).toISOString();

/** A home that started fifteen runs, each working. */
function longList(): HomeList {
  const titles = Array.from({ length: 15 }, (_, index) => `Run ${index + 1}`);
  const line = (title: string): HomeItem => ({ id: `acme-shop:${title}`, repository: "acme-shop", checkout: "/x/acme-shop", title, path: `docs/prds/${title}`, where: `docs/prds/${title}/`, group: "workingNow", branch: { name: `feature/${title.toLowerCase().replace(/ /g, "-")}`, marks: ["not_merged"] }, lastChanged: SINCE, canSetAside: false, canPutBack: false, alsoChanges: [], startedHere: true, button: "open", state: { kind: "working", words: "Implementing phase 2", since: SINCE } });
  return {
    scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", repositories: ["acme-shop"], nothingFound: [] },
    plan: { status: "read" }, counts: { needsYou: 0, working: 15 }, fetch: { state: "idle", unreachable: [] },
    exit: { state: "open", token: "token-1", stops: titles.map(title => ({ id: `acme-shop:${title}`, title, doing: { text: "Implementing phase 2", since: SINCE } })), keepsRunning: [] },
    needsYou: [], workingNow: titles.map(line), idle: [], ready: [], notReady: [], finished: [], setAside: [],
  };
}

it("scrolls a long list of runs by itself, keeping the choices under it in view (AC-EXIT-02)", async () => {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: longList() });
  const page = await chrome.open(`${new URL(server.address).origin}/home/exit`, { width: 1280, height: 900 });
  try {
    await page.waitFor(`document.querySelectorAll("[data-stops] [data-stop]").length === 15`, 15_000);
    expect(await page.evaluate<string>(`document.querySelector("h1").innerText`)).toBe("Exit Kiln and stop 15 runs?");
    // The list, not the page, scrolls: it is shorter than what it holds.
    const list = await page.evaluate<{ scroll: number; client: number; overflow: string }>(`(() => { const ul = document.querySelector("[data-stops]"); return { scroll: ul.scrollHeight, client: ul.clientHeight, overflow: getComputedStyle(ul).overflowY }; })()`);
    expect(list.overflow).toBe("auto");
    expect(list.scroll).toBeGreaterThan(list.client);
    const inView = `[...document.querySelectorAll('[data-mode], [data-keep-open]')].map(button => { const box = button.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; })`;
    expect(await page.evaluate<boolean[]>(inView)).toEqual([true, true, true]);
    // Scrolled to its last run, the choices are still in view and the page itself hasn't moved.
    await page.evaluate(`(() => { const ul = document.querySelector("[data-stops]"); ul.scrollTop = ul.scrollHeight; })()`);
    await page.waitFor(`document.querySelector("[data-stops]").scrollTop > 0`);
    expect(await page.evaluate<boolean[]>(inView)).toEqual([true, true, true]);
    expect(await page.evaluate<number>("scrollY")).toBe(0);
  } finally { await page.close(); }
}, 60_000);

// Catches a home page that goes on saying its runs work once its Kiln hangs, or is suspended, with the page's stream still open.
it.each(["/home", "/home/exit"])("stops saying anything works at %s once the home has been quiet for 15 seconds (Kiln Run It Again AC-LIVE-01)", async path => {
  const list = longList();
  list.workingNow = [{ ...list.workingNow[0]!, moving: true, waitedFor: true }];
  list.exit = { ...list.exit, state: "waiting", stops: [list.exit.stops[0]!], keepsRunning: [{ id: "acme-shop:Run 2", title: "Run 2" }] };
  list.idle = [{ ...list.workingNow[0]!, id: "acme-shop:Run 3", title: "Run 3", group: "idle", state: { kind: "held", words: "Step finished · ends when the home screen exits" } }];
  // The fixture sends a home page its list and no heartbeat, and keeps the stream open.
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list });
  const page = await chrome.open(`${new URL(server.address).origin}${path}`, { width: 1280, height: 900 });
  try {
    const text = () => page.evaluate<string>("document.body.innerText");
    await page.waitFor(`document.body.innerText.includes("The home screen exits when Run 1 finishes its current step.")`, 15_000);
    expect(await page.evaluate<boolean>(`!!document.querySelector(".spin")`)).toBe(path === "/home");
    expect(await text()).toContain(path === "/home" ? "Home screen exits after this" : "Run 2 was started in its own terminal and keeps running.");
    // Only the 15-second wait is shortened, from the next event on.
    await page.evaluate(`(() => { const real = window.realTimeout = window.setTimeout; window.setTimeout = (run, ms, ...rest) => real(run, ms === 15000 ? 300 : ms, ...rest); })()`);
    server.send("home", list);
    await page.waitFor(`document.body.innerText.includes("Last known: the home screen was waiting to exit.")`, 10_000);
    expect(await page.evaluate<boolean>(`!!document.querySelector(".spin")`)).toBe(false);
    expect(await text()).not.toMatch(/exits when|exits after this|on this step|keeps running/i);
    // A heartbeat alone brings it back, and with the real wait again it stays.
    await page.evaluate("window.setTimeout = window.realTimeout");
    server.send("heartbeat", new Date().toISOString());
    await page.waitFor(`document.body.innerText.includes("The home screen exits when Run 1")`);
  } finally { await page.close(); }
}, 60_000);

// Catches a moving mark that keeps moving for a person who asked for reduced motion (AC-GROUP-03).
it("moves the working line's mark, and nothing for a person who asked for reduced motion (AC-GROUP-03)", async () => {
  const list = longList();
  list.workingNow = [{ ...list.workingNow[0]!, moving: true }];
  list.counts = { needsYou: 0, working: 1 };
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list });
  const animations = `(() => { const row = document.querySelector("li[data-item]"); return [row.querySelector(".spin")].map(el => el && getComputedStyle(el).animationName); })()`;
  for (const reducedMotion of [false, true]) {
    const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900, reducedMotion });
    try {
      await page.waitFor(`!!document.querySelector("li[data-item] .spin")`, 15_000);
      const names = await page.evaluate<(string | null)[]>(animations);
      if (reducedMotion) expect(names).toEqual(["none"]);
      else expect(names.every(name => !!name && name !== "none"), String(names)).toBe(true);
    } finally { await page.close(); }
  }
}, 60_000);

// Catches a Summary shown whole or not at all, a More shown where the summary fits, a More that doesn't open the summary or a Less
// that doesn't cut it back, and facts hidden until More (Kiln Home Find Your Work AC-FACTS-01, AC-FACTS-02; Kiln Home Next Step
// AC-LINE-01, AC-LINE-02, superseded in part), and a Finished line that is more than one row (Kiln Home Find Your Work AC-FINISHED-01).
it("cuts a line's Summary to one line with More only where it is cut, opens it whole until Less, shows the line's facts throughout; draws a Finished line as one row with its landing (Kiln Home Find Your Work AC-FACTS-01, AC-FACTS-02, AC-FINISHED-01; AC-FIN-01, AC-FIN-02)", async () => {
  const list = longList();
  const long = "Customers start a return from their order history, choose a reason for each item and get a prepaid label by email. ".repeat(4).trim();
  const base: HomeItem = { ...list.workingNow[0]! };
  delete base.startedHere;
  const idle = (title: string, summary: string): HomeItem => ({ ...base, id: `acme-shop:${title}`, title, group: "idle", state: { kind: "not_running", words: "Not running" }, summary });
  list.idle = [idle("Long", long), idle("Short", "Customers choose which notifications they get.")];
  list.workingNow = [];
  // A Finished line as the scan gives it: no button, no state and no track.
  const merge = "361d5412".padEnd(40, "0");
  const whole: HomeItem = { ...idle("Whole", long), group: "finished",
    finished: { build: "whole", phases: 0, sharedBranch: "develop", landedAt: "2026-11-02T15:00:00Z", landing: { subject: "build", kind: "local_merge", commit: merge, url: `https://github.com/acme/shop/commit/${merge}` } } };
  delete whole.button;
  delete whole.state;
  // A plan cancelled in full, from a repository whose origin Kiln can make no address for.
  const dropped: HomeItem = { ...whole, id: "acme-shop:Dropped", title: "Dropped", summary: "Both phases were cancelled.",
    finished: { build: "phased", phases: 0, cancelled: 2, sharedBranch: "develop", landedAt: "2026-11-12T15:00:00Z", landing: { subject: "cancellation", kind: "commit", commit: "4a72b93".padEnd(40, "0") } } };
  list.finished = [whole, dropped];
  list.counts = { needsYou: 0, working: 0 };
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  const state = (title: string) => page.evaluate<{ lines: number; cut: boolean; button: string | null; expanded: string | null; facts: string[] }>(`(() => {
    const row = document.querySelector('li[data-item="acme-shop:${title}"]'); const text = row.querySelector("[data-summary]"); const words = text.querySelector(".text") ?? text; const button = row.querySelector("button.more");
    return { lines: Math.round(text.getBoundingClientRect().height / parseFloat(getComputedStyle(text).lineHeight)), cut: words.scrollWidth > words.clientWidth + 1, button: button && button.innerText, expanded: button && button.getAttribute("aria-expanded"),
      facts: [...row.querySelectorAll("[data-fact]")].map(fact => fact.innerText.replace(/\\s+/g, " ").trim()) };
  })()`);
  const facts = ["Branch feature/run-1Not merged", "Documents docs/prds/Run 1/", "Last changed 42 min ago"];
  try {
    await page.waitFor(`!!document.querySelector('li[data-item="acme-shop:Long"] button.more')`, 15_000);
    expect(await state("Long")).toEqual({ lines: 1, cut: true, button: "More", expanded: "false", facts });
    // A summary that fits has no More; its facts are shown all the same.
    expect(await state("Short")).toEqual({ lines: 1, cut: false, button: null, expanded: null, facts });
    // More follows the cut, on the summary's one line: inside it, after its words, at the same height.
    expect(await page.evaluate<{ inside: boolean; after: boolean; level: boolean }>(`(() => {
      const text = document.querySelector('li[data-item="acme-shop:Long"] [data-summary]'); const words = text.querySelector(".text").getBoundingClientRect(); const more = document.querySelector('li[data-item="acme-shop:Long"] button.more');
      const button = more.getBoundingClientRect(); const line = text.getBoundingClientRect();
      return { inside: text.contains(more), after: button.left >= words.left + Math.min(words.width, text.querySelector(".text").scrollWidth) - 1, level: button.top + button.height / 2 >= line.top && button.top + button.height / 2 <= line.bottom }; })()`)).toEqual({ inside: true, after: true, level: true });
    await page.click('li[data-item="acme-shop:Long"] button.more');
    await page.waitFor(`document.querySelector('li[data-item="acme-shop:Long"] button.more').innerText === "Less"`);
    const opened = await state("Long");
    expect(opened).toMatchObject({ button: "Less", expanded: "true", facts });
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll('li[data-item="acme-shop:Long"] [data-mark]')].map(mark => mark.dataset.mark)`)).toEqual(["not_merged"]);
    expect(opened.lines).toBeGreaterThan(1);
    expect(await page.evaluate<string>(`document.querySelector('li[data-item="acme-shop:Long"] [data-summary]').innerText`)).toContain(long);
    await page.click('li[data-item="acme-shop:Long"] button.more');
    await page.waitFor(`document.querySelector('li[data-item="acme-shop:Long"] button.more').innerText === "More"`);
    expect(await state("Long")).toEqual({ lines: 1, cut: true, button: "More", expanded: "false", facts });
    // A Finished line is one row: its title, where its build reached develop and when, and a link to the merge that brought it
    // there; no summary, no count of phases, no track and no button (AC-FINISHED-01, AC-FIN-01, AC-FIN-02).
    await page.click('section[data-group="finished"] button.fold');
    await page.waitFor(`!!document.querySelector('li[data-item="acme-shop:Whole"]')`);
    const whole = (selector: string) => page.evaluate<string>(`document.querySelector('li[data-item="acme-shop:Whole"] ${selector}').innerText.replace(/\\s+/g, " ").trim()`);
    expect(await whole("[data-landed]")).toBe("Merged into develop Nov 2, 2026");
    expect(await whole("a")).toBe("No pull request · merge 361d5412");
    expect(await page.evaluate<string | null>(`document.querySelector('li[data-item="acme-shop:Whole"] a').getAttribute("href")`)).toBe(`https://github.com/acme/shop/commit/${merge}`);
    expect(await page.evaluate<number>(`document.querySelectorAll('section[data-group="finished"] li :is([data-step], .track, [data-summary], button)').length`)).toBe(0);
    expect(await page.evaluate<boolean>(`/phase|Built whole/.test(document.querySelector('section[data-group="finished"]').innerText)`)).toBe(false);
    // One row: the title and the landing share a line at this width.
    expect(await page.evaluate<boolean>(`(() => { const row = document.querySelector('li[data-item="acme-shop:Whole"]'); const title = row.querySelector(".title").getBoundingClientRect(); const when = row.querySelector("[data-landed]").getBoundingClientRect();
      return when.top < title.bottom && when.bottom > title.top; })()`)).toBe(true);
    // A cancellation with no address for its origin: its reference is text, not a link (PHASE-002, AC-FIN-02).
    const dropped = (selector: string) => page.evaluate<string>(`document.querySelector('li[data-item="acme-shop:Dropped"] ${selector}').innerText.replace(/\\s+/g, " ").trim()`);
    expect(await dropped("[data-landed]")).toBe("Cancellation on develop Nov 12, 2026");
    expect(await dropped(".ref")).toBe("No pull request recorded · commit 4a72b930");
    expect(await page.evaluate<number>(`document.querySelectorAll('li[data-item="acme-shop:Dropped"] a').length`)).toBe(0);
  } finally { await page.close(); }
}, 60_000);

// Catches a branch mark left out of the facts, and the reason a line didn't open hidden rather than in view under the line
// (Kiln Home Find Your Work AC-FACTS-01; Kiln Home Next Step AC-LINE-02, superseded in part).
it("shows every branch mark among the line's facts without More, and the reason a line didn't open in view (Kiln Home Find Your Work AC-FACTS-01; AC-LINE-02)", async () => {
  const list = longList();
  const marked: HomeItem = { ...list.workingNow[0]!, id: "acme-shop:Marked", title: "Marked", group: "idle", state: { kind: "not_running", words: "Not running" }, summary: "Customers choose which notifications they get.",
    branch: { name: "feature/marked", marks: ["not_merged", "origin_only", "not_committed"] } };
  delete marked.startedHere;
  list.idle = [marked];
  list.workingNow = [];
  list.counts = { needsYou: 0, working: 0 };
  const refusal = "Commit the changes under docs/prds/Marked on develop: docs/prds/Marked/draft.md";
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list, refuse: { "POST /api/home/open": refusal } });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  const row = `li[data-item="acme-shop:Marked"]`;
  const shown = () => page.evaluate<{ more: boolean; marks: string[]; facts: string[]; alert: string | null; alertVisible: boolean }>(`(() => {
    const row = document.querySelector('${row}'); const alert = row.querySelector('[role="alert"]');
    return { more: !!row.querySelector("button.more"), marks: [...row.querySelectorAll("[data-mark]")].filter(mark => mark.offsetParent).map(mark => mark.innerText),
      facts: [...row.querySelectorAll("[data-fact]")].map(fact => fact.innerText.replace(/\\s+/g, " ").trim()), alert: alert && alert.innerText, alertVisible: !!alert && !!alert.offsetParent };
  })()`);
  const facts = ["Branch feature/markedNot mergedOn origin onlyNot committed", "Documents docs/prds/Run 1/", "Last changed 42 min ago"];
  const marks = ["Not merged", "On origin only", "Not committed"];
  try {
    await page.waitFor(`!!document.querySelector('${row} button[data-open]')`, 15_000);
    expect(await shown()).toEqual({ more: false, marks, facts, alert: null, alertVisible: false });
    await page.click(`${row} button[data-open]`);
    await page.waitFor(`!!document.querySelector('${row} [role="alert"]')`);
    expect(await shown()).toEqual({ more: false, marks, facts, alert: refusal, alertVisible: true });
  } finally {
    await page.close();
  }
});
