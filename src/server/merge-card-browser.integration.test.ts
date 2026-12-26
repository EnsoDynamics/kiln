// The merge's card and GitHub's own facts, in a real browser (Kiln Follow Your Run UI AC-MERGE-01 to
// AC-MERGE-03, AC-KEEP-01, AC-SAME-03; mockups 7.1 to 7.9): the card stands in one place from the end
// of the build until it is merged, every part of it drawn as it changes, and nothing scrolls sideways
// on a phone. What each line says is proved in merge-card.test.ts and the screen tests.
//
// Set KILN_SCREENSHOTS=<folder> to also write each page as a PNG, for looking at it by eye.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { mergedSnapshot, mergeFacts, mergeSnapshot, mergingSnapshot, MERGE_NOW, openReading, severalSnapshot } from "../test-support/merge-samples.js";
import { openTab } from "../test-support/prd-page.js";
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
const open = async (address: string, width = 1280) => {
  const page = await chrome.open(address, { width, height: 900, clock: MERGE_NOW, timeZone: "America/New_York", reducedMotion: true });
  pages.push(page);
  await page.waitFor(`document.querySelector("[data-work-card]")`, 30_000);
  return page;
};
const shot = async (page: BrowserPage, name: string) => {
  const folder = process.env.KILN_SCREENSHOTS;
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.png`), await page.screenshot());
};

const held = (): Snapshot => {
  const snapshot = mergeSnapshot({ autoMerge: { at: "2026-10-17T19:02:00Z", outcome: "held" } });
  snapshot.settings.autoMerge = { ...snapshot.settings.autoMerge, on: true } as NonNullable<Snapshot["settings"]["autoMerge"]>;
  snapshot.delivered = { loops: { delivery: { used: 1, limit: 4 }, test: { used: 1, limit: 4 } }, pullRequests: [], forYou: { afterDelivery: [], items: [{ id: "item-1", kind: "critical", words: "Critical finding", problem: "A refund that fails halfway can be sent twice when staff press Refund again.", action: "Decide what a second press does.", line: "Critical finding: A refund that fails halfway can be sent twice when staff press Refund again. Decide what a second press does.", listedBy: "Test audit", listedByActivityId: "a1" }] } };
  return snapshot;
};

it.each([1280, 390])("keeps the merge's card in one place while it waits, merges and is merged, with GitHub's facts drawn in every state, at %i", async width => {
  const states: [string, string, Snapshot, "waiting" | "merging"][] = [
    ["waiting", "needs_you", mergeSnapshot(), "waiting"], ["closed", "needs_you", mergeSnapshot({ pullRequests: [openReading({ state: "closed" })] }), "waiting"], ["held", "needs_you", held(), "waiting"],
    ["merging", "running", mergingSnapshot(), "merging"], ["several", "running", severalSnapshot(), "merging"], ["merged", "done", mergedSnapshot(), "waiting"],
  ];
  for (const [name, state, snapshot, stage] of states) {
    const server = await serve(snapshot, { facts: mergeFacts(stage) });
    const page = await open(server.address, width);
    await page.waitFor(`document.querySelector('#work-merge [data-work-card="${state}"] [data-github-facts]')`);
    await shot(page, `${name}-${width}`);
    if (name === "merging") {
      // What the merge's agent last said, what it does now and its last actions (AC-MERGE-02).
      const drawn = (one: string) => page.evaluate<string[]>(`[...document.querySelectorAll('#work-merge ${one}')].map(row => row.innerText.replace(/\\s+/g, " "))`);
      expect(await drawn("[data-said]")).toEqual([expect.stringContaining("GitHub’s API limit is used up until 9:41 PM, so I can’t rerun the two failed jobs yet.")]);
      expect(await drawn("[data-doing]")).toEqual([expect.stringMatching(/^Now Run npm test/)]);
      expect(await drawn("[data-last-action]")).toEqual([expect.stringMatching(/^Run gh api rate_limit/), expect.stringMatching(/^Read src\/returns\/refund.ts/)]);
      await page.click(`[data-github-row="checks"] button`);
    }
    // Beside the card's own part where there is room, under it on a phone, and drawn either way.
    const box = await page.evaluate<{ facts: { left: number; top: number; height: number }; own: { right: number; bottom: number }; sideways: boolean }>(`(() => { const at = one => { const { left, right, top, bottom, height } = document.querySelector(one).getBoundingClientRect(); return { left, right, top, bottom, height }; }; return { facts: at("[data-github-facts]"), own: at("[data-merge-stage]"), sideways: document.documentElement.scrollWidth > innerWidth }; })()`);
    expect(box.facts.height, name).toBeGreaterThan(60);
    expect(width > 1000 ? box.facts.left >= box.own.right : box.facts.top >= box.own.bottom, name).toBe(true);
    expect(box.sideways, name).toBe(false);
  }
});

it("lists GitHub's checks when asked, starts the merge on one press, and changes in place while the page is open", async () => {
  const server = await serve(mergeSnapshot(), { facts: mergeFacts("waiting") });
  const page = await open(server.address);
  expect(await page.evaluate(`!!document.querySelector("[data-github-checks]")`)).toBe(false);
  await page.click(`[data-github-row="checks"] button`);
  expect(await page.evaluate(`[...document.querySelectorAll("[data-github-checks] li")].map(one => one.innerText.replace(/\\s+/g, " ")).slice(0, 2)`)).toEqual(["CI / build Passed", "CI / lint Passed"]);
  await page.click("[data-merge]");
  await expect.poll(() => server.commands).toContain("POST /api/merge");
  // Check now reads GitHub and the plan again, as a person's press.
  server.commands.length = 0;
  await page.waitFor(`document.querySelector("[data-check-now]") && !document.querySelector("[data-check-now]").disabled`);
  await page.click("[data-check-now]");
  await expect.poll(() => server.commands.length).toBeGreaterThan(0);
  const top = () => page.evaluate<number>(`Math.round(document.querySelector("#work-merge").getBoundingClientRect().top + scrollY)`);
  const before = await top();
  server.send("snapshot", mergingSnapshot());
  await page.waitFor(`document.querySelector('[data-merge-stage="merging"]')`);
  expect(await top()).toBe(before);
  // Once the merge has started, no model can change (mockup 7.9).
  await openTab(page, "models");
  expect(await page.evaluate(`[...document.querySelectorAll("#panel-models select, #panel-models input, #panel-models button")].filter(one => !one.matches(":disabled") && one.getBoundingClientRect().width > 0).map(one => one.innerText)`)).toEqual([]);
  await shot(page, "merging-models");
  server.send("snapshot", mergedSnapshot());
  await page.waitFor(`document.querySelector('[data-merge-stage="merged"]')`);
  expect(await top()).toBe(before);
});

it("orders a finished run as the card, a critical finding, then each pull request, and keeps the tabs under them", async () => {
  const server = await serve(held(), { facts: mergeFacts("waiting") });
  const page = await open(server.address);
  const order = await page.evaluate<number[]>(`["#work-merge", "#for-you", "[data-pull-request]", "#tab-plan"].map(one => document.querySelector(one).getBoundingClientRect().top)`);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  for (const tab of ["settings", "models"] as const) { await openTab(page, tab); await shot(page, `held-${tab}`); }
});
