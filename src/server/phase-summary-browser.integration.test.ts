// A phase's Summary in a real browser (Kiln Follow Your Run UI AC-PLAN-05): on its card and its plan
// row, closed until pressed, with its document in a panel over the page. Where the document is read is
// proved in phase-document-reading.integration.test.ts.
//
// Set KILN_SCREENSHOTS=<folder> to also write each state as a PNG, for looking at it by eye.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { RUNNING_NOW } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { atWork } from "../test-support/work-in-progress.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const shot = async (page: BrowserPage, name: string) => {
  const folder = process.env.KILN_SCREENSHOTS;
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.png`), await page.screenshot());
};
const SUMMARY = "Refunds go back to the **original card**, without the shipping charge.";
const DOCUMENT = `# Phase 3: Refunds\n\n## Summary\n${SUMMARY}\n\n## Acceptance criteria covered\n\n| Criterion | Part |\n|---|---|\n| AC-REFUND-01 | All of it |\n\nSee [the PRD](returns-prd.md).\n`;
const CARD = "[data-work-card] [data-phase-summary='3']";
const ROW = (id: string) => `li [data-phase-summary='${id}']`;
/** What is wider than the page, which a phone would have to scroll sideways for. */
const WIDE = "document.documentElement.scrollWidth - document.documentElement.clientWidth";
const text = (page: BrowserPage, selector: string) => page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, " ").trim() ?? ""`);

it("opens a phase's summary in place and its document over the page, and says when there is none", async () => {
  let asked = 0;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", ...atWork(["3"]), respond: command => {
    if (command === "GET /api/phases/3/document") { asked++; return Promise.resolve({ status: 200, body: { file: "phase-3-refunds.md", title: "Refunds", summary: SUMMARY, markdown: DOCUMENT } }); }
    if (command === "GET /api/phases/4/document") return Promise.resolve({ status: 200, body: { file: "phase-4-labels.md", title: "Labels", markdown: "# Phase 4: Labels\n" } });
    if (command === "GET /api/phases/5/document") return Promise.resolve({ status: 404, body: { ok: false, reason: "Kiln can’t find a document for this phase that it can read." } });
    return Promise.resolve({ status: 200, body: { ok: true, receipts: [] } });
  } });
  const page = await chrome.open(server.address, { width: 1280, height: 1000, clock: RUNNING_NOW, timeZone: "America/New_York", reducedMotion: true });
  try {
    await page.waitFor(`document.querySelector(${JSON.stringify(CARD)}) && document.querySelector(${JSON.stringify(ROW("4"))})`, 30_000);
    // Closed everywhere, and nothing asked for.
    expect(await page.evaluate(`[...document.querySelectorAll("[data-phase-summary]")].every(one => one.getAttribute("aria-expanded") === "false") && !document.querySelector("[data-phase-summary-text]")`)).toBe(true);
    expect(asked).toBe(0);
    await shot(page, "closed");

    await page.click(CARD);
    await page.waitFor(`document.querySelector("[data-work-card] [data-phase-summary-text] strong")`);
    expect(await text(page, "[data-work-card] [data-phase-summary-text]")).toBe("Refunds go back to the original card, without the shipping charge. Read the phase document");
    await shot(page, "card-open");

    await page.evaluate(`document.querySelector("[data-work-card] [data-phase-summary-text] .read").focus()`);
    await page.click("[data-work-card] [data-phase-summary-text] .read");
    await page.waitFor(`document.querySelector("dialog[data-phase-document][open] td")`);
    expect(await text(page, "dialog[open]")).toContain("phase-3-refunds.md Close Phase 3: Refunds Summary");
    expect(await page.evaluate(`document.querySelectorAll("dialog[open] a").length`)).toBe(0);
    await shot(page, "panel");
    await page.click("dialog[open] .top button");
    await page.waitFor(`!document.querySelector("dialog")`);
    expect(await page.evaluate(`!document.querySelector("dialog[open]") && document.activeElement.matches(".read")`)).toBe(true);

    await page.click(CARD);
    expect(await page.evaluate(`!!document.querySelector("[data-phase-summary-text]")`)).toBe(false);
    // Opened again, it is read again.
    await page.click(CARD);
    await page.waitFor(`document.querySelector("[data-phase-summary-text] strong")`);
    expect(asked).toBe(2);

    await page.click(ROW("4"));
    await page.waitFor(`document.querySelector("li [data-phase-summary-text] .read")`);
    expect(await text(page, "li [data-phase-summary-text]")).toBe("This phase’s document has no summary. Read the phase document");
    await page.evaluate(`document.querySelector(${JSON.stringify(ROW("4"))}).scrollIntoView({ block: "center" })`);
    await shot(page, "row-without-summary");
    await page.click("li [data-phase-summary-text] .read");
    expect(await text(page, "dialog[open]")).toBe("phase-4-labels.md Close Phase 4: Labels");
    await page.click("dialog[open] .top button");
    await page.click(ROW("4"));
    await page.click(ROW("5"));
    await page.waitFor(`document.querySelector("li [data-phase-summary-text]")?.innerText.includes("can’t find")`);
    expect(await text(page, "li [data-phase-summary-text]")).toBe("Kiln can’t find a document for this phase that it can read.");

    // The document stays open to read when its phase finishes and its card goes, and closing it gives the page back.
    await page.click(CARD);
    await page.click(CARD);
    await page.waitFor(`document.querySelector("[data-work-card] [data-phase-summary-text] .read")`);
    await page.click("[data-work-card] [data-phase-summary-text] .read");
    await page.waitFor(`document.querySelector("dialog[open]")`);
    server.send("snapshot", atWork(["4"]).snapshot);
    await page.waitFor(`document.querySelector("[data-work-card] [data-phase-summary='4']") && !document.querySelector(${JSON.stringify(CARD)})`);
    expect(await page.evaluate(`document.querySelector("dialog[open]").getBoundingClientRect().width > 0`)).toBe(true);
    await page.click("dialog[open] .top button");
    await page.waitFor(`!document.querySelector("dialog")`);
    // Nothing in the document broke the page's security policy; the one line is phase 5's answer above.
    expect(page.problems).toEqual([expect.stringContaining("404")]);

    // With Kiln gone nothing can be read, so only the one that is open can be pressed, to close it.
    await page.evaluate(`document.querySelector("li [data-phase-summary][aria-expanded=true]") || document.querySelector(${JSON.stringify(ROW("4"))}).click()`);
    await server.close();
    await page.waitFor(`document.querySelector(".nowcard.lost")`, 30_000);
    expect(await page.evaluate(`[...document.querySelectorAll("[data-phase-summary]")].every(one => one.disabled === (one.getAttribute("aria-expanded") === "false"))`)).toBe(true);
    expect(await page.evaluate(`document.querySelectorAll("[data-phase-summary]:not(:disabled)").length`)).toBeGreaterThan(0);
  } finally { await page.close(); await server.close(); }
});

it("fits a phone and the narrow cards of phases side by side, also open", async () => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", ...atWork(["3", "4"]), respond: () => Promise.resolve({ status: 200, body: { ok: true, receipts: [], file: "phase-3-refunds.md", title: "Refunds", summary: SUMMARY, markdown: DOCUMENT } }) });
  try {
    for (const width of [1280, 390]) {
      const page = await chrome.open(server.address, { width, height: 900, clock: RUNNING_NOW, timeZone: "America/New_York", reducedMotion: true });
      await page.waitFor(`document.querySelector(${JSON.stringify(CARD)})`, 30_000);
      await page.click(CARD);
      await page.waitFor(`document.querySelector("[data-phase-summary-text] .read")`);
      expect(await page.evaluate(WIDE)).toBe(0);
      await shot(page, `side-by-side-${width}`);
      await page.click("[data-phase-summary-text] .read");
      expect(await page.evaluate(`(() => { const at = document.querySelector("dialog[open]"); return [at.scrollWidth - at.clientWidth, Math.round(at.getBoundingClientRect().right) - document.documentElement.clientWidth]; })()`)).toEqual([0, 0]);
      await shot(page, `side-by-side-panel-${width}`);
      await page.close();
    }
  } finally { await server.close(); }
});
