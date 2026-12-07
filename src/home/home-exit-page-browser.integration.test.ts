// The home screen's exit page with a long list of runs it stops (Kiln Home Status and Navigation
// AC-EXIT-02): in headless Chrome at a laptop-sized window, which fifteen rows would overrun, the list scrolls by itself and the choices under
// it stay in view; a working line's moving mark and live step, still for a person who asked for
// reduced motion (AC-GROUP-03); and a line's Summary cut to two lines with More and Less (AC-TRACK-05).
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
const steps = { source: "done", prd: "done", design: "done", plan: "done", build: "current" } as const;

/** A home that started fifteen runs, each working. */
function longList(): HomeList {
  const titles = Array.from({ length: 15 }, (_, index) => `Run ${index + 1}`);
  const line = (title: string): HomeItem => ({ id: `acme-shop:${title}`, repository: "acme-shop", checkout: "/x/acme-shop", title, path: `docs/prds/${title}`, where: `docs/prds/${title}/`, group: "workingNow", steps, sentence: "", canSetAside: false, canPutBack: false, alsoChanges: [], startedHere: true, button: "open", state: { kind: "working", words: "Implementing phase 2", since: SINCE } });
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

// Catches a moving mark or live step that keeps moving for a person who asked for reduced motion (AC-GROUP-03).
it("moves the working line's mark and step, and nothing for a person who asked for reduced motion (AC-GROUP-03)", async () => {
  const list = longList();
  list.workingNow = [{ ...list.workingNow[0]!, moving: true }];
  list.counts = { needsYou: 0, working: 1 };
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list });
  const animations = `(() => { const row = document.querySelector("li[data-item]"); return [row.querySelector(".spin"), row.querySelector(".track.live .st.current .fill")].map(el => el && getComputedStyle(el).animationName); })()`;
  for (const reducedMotion of [false, true]) {
    const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900, reducedMotion });
    try {
      await page.waitFor(`!!document.querySelector("li[data-item] .spin")`, 15_000);
      const names = await page.evaluate<(string | null)[]>(animations);
      if (reducedMotion) expect(names).toEqual(["none", "none"]);
      else expect(names.every(name => !!name && name !== "none"), String(names)).toBe(true);
    } finally { await page.close(); }
  }
}, 60_000);

// Catches a Summary shown whole or not at all, a More offered where nothing is hidden, and a Less that doesn't cut it back (AC-TRACK-05).
it("cuts a line's Summary to two lines with More, shows it whole until Less, and offers neither when it fits (AC-TRACK-05)", async () => {
  const list = longList();
  const long = "Customers start a return from their order history, choose a reason for each item and get a prepaid label by email. ".repeat(4).trim();
  const base: HomeItem = { ...list.workingNow[0]! };
  delete base.startedHere;
  const idle = (title: string, summary: string): HomeItem => ({ ...base, id: `acme-shop:${title}`, title, group: "idle", state: { kind: "not_running", words: "Not running" }, summary });
  list.idle = [idle("Long", long), idle("Short", "Customers choose which notifications they get.")];
  list.workingNow = [];
  // A Finished line as the scan gives it: no button and no state.
  const whole: HomeItem = { ...idle("Whole", long), group: "finished", finished: { phases: 0, mergedInto: "develop", mergedAt: "2026-11-02T10:00:00Z" } };
  delete whole.button;
  delete whole.state;
  list.finished = [whole];
  list.counts = { needsYou: 0, working: 0 };
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  const state = (title: string) => page.evaluate<{ lines: number; hidden: boolean; button: string | null; expanded: string | null }>(`(() => {
    const row = document.querySelector('li[data-item="acme-shop:${title}"]'); const text = row.querySelector("[data-summary]"); const button = row.querySelector("button.more");
    return { lines: Math.round(text.clientHeight / parseFloat(getComputedStyle(text).lineHeight)), hidden: text.scrollHeight > text.clientHeight + 1, button: button && button.innerText, expanded: button && button.getAttribute("aria-expanded") };
  })()`);
  try {
    await page.waitFor(`!!document.querySelector('li[data-item="acme-shop:Long"] button.more')`, 15_000);
    expect(await state("Long")).toEqual({ lines: 2, hidden: true, button: "More", expanded: "false" });
    expect(await state("Short")).toEqual({ lines: 1, hidden: false, button: null, expanded: null });
    await page.click('li[data-item="acme-shop:Long"] button.more');
    await page.waitFor(`document.querySelector('li[data-item="acme-shop:Long"] button.more').innerText === "Less"`);
    const opened = await state("Long");
    expect(opened).toMatchObject({ hidden: false, button: "Less", expanded: "true" });
    expect(opened.lines).toBeGreaterThan(2);
    await page.click('li[data-item="acme-shop:Long"] button.more');
    await page.waitFor(`document.querySelector('li[data-item="acme-shop:Long"] button.more').innerText === "More"`);
    expect(await state("Long")).toEqual({ lines: 2, hidden: true, button: "More", expanded: "false" });
    // A PRD built whole says so on its Finished line (AC-DONE-01).
    await page.click('section[data-group="finished"] button.fold');
    await page.waitFor(`!!document.querySelector('li[data-item="acme-shop:Whole"]')`);
    expect(await page.evaluate<string>(`document.querySelector('li[data-item="acme-shop:Whole"] .where').textContent`)).toContain("Not split · merged into develop");
    // A Finished line's only button is its long summary's More (AC-DONE-01).
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll('li[data-item="acme-shop:Whole"] button')].map(button => button.innerText)`)).toEqual(["More"]);
  } finally { await page.close(); }
}, 60_000);
