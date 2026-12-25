// The stop before a phase that asks where a repository is, in a real browser, against the find
// repositories anywhere mockup's state 8 (AC-SEE-05): each text in the question where the mockup puts
// it, relative to the question, in its color and type. The card around it is the work's own since
// Kiln Follow Your Run UI (AC-STOP-01, AC-SAME-01). The words and their order on every Needs you stop
// that asks are proved in ask-after-start-screens.test.ts.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { needsYouMessageSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";

const MOCKUP = new URL("../../docs/changes/kiln-find-repositories-anywhere/mockups/kiln-find-repositories-anywhere.html", import.meta.url).href;
const VIEW_FONTS = ["instrument-serif/latin-400", "inter/latin-400", "inter/latin-500", "inter/latin-600", "jetbrains-mono/latin-400"]
  .map((name) => new URL(`../../node_modules/@fontsource/${name}.css`, import.meta.url).href);

/** Not compared: the folder in the field is a control's value in the view and drawn text in the mockup. */
const NOT_COMPARED = [/^\/Volumes\/work\/inventory$/];

interface TextBox { text: string; box: number[]; color: string; font: string }

/** Every text inside the element, its box relative to the first, its color and type, with the width the element has inside its border and padding. */
const LAYOUT = (element: string) => `(() => {
  const card = ${element};
  const box = getComputedStyle(card);
  const inner = card.getBoundingClientRect().width - ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((sum, side) => sum + parseFloat(box[side]), 0);
  const origin = card.firstElementChild.getBoundingClientRect();
  return [inner, [...card.querySelectorAll("*")]
    .filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
    .map((e) => {
      const style = getComputedStyle(e);
      const { x, y, width, height } = e.getBoundingClientRect();
      return {
        text: [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\\s+/g, " ").trim(),
        box: [x - origin.x, y - origin.y, width, height].map(Math.round),
        color: style.color,
        font: [style.fontFamily.split(",")[0].replace(/["']/g, "").trim(), style.fontSize, style.fontWeight].join(" "),
      };
    })];
})()`;

const DRAWN = `[...document.querySelectorAll("main > section")][7].querySelector(".screen section > :nth-child(2)")`;
const SHOWN = `document.querySelector('#run-cards [data-work-card=needs_you] [id="where-acme-labs/inventory"]').closest(".question")`;

/** The stop before phase 4 as state 8 draws it: one repository Kiln couldn't find, nothing else holding the stop. */
function stateEight(): Snapshot {
  const base = needsYouMessageSnapshot();
  const fact = "phase-4-restock-check-in.md names acme-labs/inventory, and Kiln couldn’t find a checkout of it";
  return {
    ...base,
    feature: { ...base.feature, currentPhaseId: "4", stoppedAt: "2026-10-17T18:05:00Z" },
    needsYou: {
      phaseId: "4", kind: "plan", stoppedAt: "2026-10-17T18:05:00Z", checkedAt: "2026-10-17T18:05:00Z", resumeOffered: false,
      checks: [{ name: "Phase plan reads", passed: false, facts: [fact] }],
      freshSessionPrompt: "", freshSessionCommand: "",
      locate: [{ kind: "where", repository: "acme-labs/inventory", label: "inventory", searchedFrom: "~/code/acme", checkouts: [], found: 0, phaseFile: "phase-4-restock-check-in.md" }],
    },
  };
}

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

async function drawn(): Promise<[number, TextBox[]]> {
  const page = await chrome.open(MOCKUP);
  try {
    await page.waitFor(`document.readyState === "complete"`);
    await page.evaluate(`(async () => {
      document.querySelector('link[href^="https://fonts.googleapis.com/"]')?.remove();
      await Promise.all(${JSON.stringify(VIEW_FONTS)}.map((href) => new Promise((resolve, reject) => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: resolve, onerror: () => reject(new Error(href)) })))));
      await Promise.all([...document.fonts].map((face) => face.load()));
      return true;
    })()`);
    return await page.evaluate(LAYOUT(DRAWN));
  } finally { await page.close(); }
}

async function shown(width: number): Promise<[number, TextBox[]]> {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: stateEight() });
  const page = await chrome.open(server.address, { width: 1400 });
  try {
    await page.waitFor(`document.querySelector('[id="where-acme-labs/inventory"]')`);
    // The mockup draws the question wider than the run page's card, so it is measured at its drawn width.
    await page.evaluate(`Object.assign(${SHOWN}.style, { boxSizing: "content-box", width: "${width}px", maxWidth: "none", flex: "none" }) && true`);
    // State 8 draws the folder typed into the field, so Use this folder is ready.
    await page.evaluate(`(() => { const field = document.getElementById("where-acme-labs/inventory"); field.value = "/Volumes/work/inventory"; field.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
    await page.waitFor(`document.querySelector("button.use.ready")`);
    await page.evaluate(`Promise.all([...document.fonts].map((face) => face.load())).then(() => true)`);
    return await page.evaluate(LAYOUT(SHOWN));
  } finally { await page.close(); await server.close(); }
}

/** Each drawn text the view puts elsewhere in its card, or in another color or type, or not at all. */
function differences(mockup: TextBox[], view: TextBox[]): string[] {
  const left = [...view];
  const found: string[] = [];
  for (const box of mockup.filter((one) => !NOT_COMPARED.some((pattern) => pattern.test(one.text)))) {
    const index = left.findIndex((one) => one.text === box.text);
    if (index === -1) { found.push(`"${box.text}" isn't shown`); continue; }
    const [mine] = left.splice(index, 1);
    if (box.box.some((value, i) => Math.abs(value - mine!.box[i]!) > 3)) found.push(`"${box.text}" at ${mine!.box.join(",")}, drawn at ${box.box.join(",")}`);
    if (mine!.color !== box.color) found.push(`"${box.text}" color ${mine!.color}, drawn ${box.color}`);
    if (mine!.font !== box.font) found.push(`"${box.text}" font ${mine!.font}, drawn ${box.font}`);
  }
  return found;
}

describe("the stop before a phase that asks where a repository is, as mockup state 8 draws it (find repositories anywhere AC-SEE-05)", () => {
  it("lays out the question as drawn, in the drawn colors and type", async () => {
    const [drawnWidth, mockup] = await drawn();
    const [width, view] = await shown(drawnWidth);
    expect(Math.abs(drawnWidth - width)).toBeLessThanOrEqual(3);
    expect(mockup.length).toBeGreaterThan(5);
    expect(differences(mockup, view)).toEqual([]);
  }, 60_000);
});
