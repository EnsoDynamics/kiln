// The repository rows and questions of the Settings tab's Branch section in a real browser. The
// question a row asks is drawn as the find repositories anywhere mockup's states 2 and 3 (AC-SEE-04):
// each text where the mockup puts it, relative to the question, in its color and type. The rows
// around it follow the Settings tab's own drawing (Kiln Follow Your Run UI AC-SETTINGS-01), so what
// each says is checked for states 1 to 4 and its place isn't.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findRepositoriesSnapshot, runningRepositoriesSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";

const MOCKUP = new URL("../../docs/changes/kiln-find-repositories-anywhere/mockups/kiln-find-repositories-anywhere.html", import.meta.url).href;
const VIEW_FONTS = ["instrument-serif/latin-400", "inter/latin-400", "inter/latin-500", "inter/latin-600", "jetbrains-mono/latin-400"]
  .map((name) => new URL(`../../node_modules/@fontsource/${name}.css`, import.meta.url).href);

/** What a field or a select shows is a control's value in the view and drawn text in the mockup; it isn't compared. */
const CONTROL_TEXT = new Set(["main", "develop", "—", "▾", "/Volumes/work/storefront", "~/…"]);

interface TextBox { text: string; box: number[]; color: string; font: string }

/** The rows on the Settings tab. */
const ROWS = "[data-setting=branch] .repositories ul";
/** Every text inside a question, its box relative to the question's top left, its color and type. */
const LIST_LAYOUT = (list: string) => `(() => {
  const list = ${list};
  const origin = list.getBoundingClientRect();
  return [list.getBoundingClientRect().width, [...list.querySelectorAll("*")]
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

/** The question under a state's storefront row in the mockup. */
const DRAWN_QUESTION = (state: number) => `[...[...document.querySelectorAll("main > section")][${state - 1}].querySelectorAll(".screen ul > li > div")].find(e => getComputedStyle(e).borderTopColor === "rgba(230, 180, 80, 0.55)")`;

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

async function drawn(state: number): Promise<[number, TextBox[]]> {
  const page = await chrome.open(MOCKUP);
  try {
    await page.waitFor(`document.readyState === "complete"`);
    await page.evaluate(`(async () => {
      document.querySelector('link[href^="https://fonts.googleapis.com/"]')?.remove();
      await Promise.all(${JSON.stringify(VIEW_FONTS)}.map((href) => new Promise((resolve, reject) => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: resolve, onerror: () => reject(new Error(href)) })))));
      await Promise.all([...document.fonts].map((face) => face.load()));
      return true;
    })()`);
    return await page.evaluate<[number, TextBox[]]>(LIST_LAYOUT(DRAWN_QUESTION(state)));
  } finally { await page.close(); }
}

async function shown(state: 2 | 3, width: number): Promise<[number, TextBox[]]> {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: findRepositoriesSnapshot(state) });
  const page = await chrome.open(server.address, { width: 1400 });
  try {
    // The mockup draws the question in a narrower column than the Settings tab, so it is measured at the drawn width.
    await openTab(page, "settings");
    await page.evaluate(`(() => { const question = document.querySelector(".question"), panel = document.querySelector("#panel-settings"); panel.style.width = panel.getBoundingClientRect().width - question.getBoundingClientRect().width + ${width} + "px"; return true; })()`);
    // State 2 draws the folder typed into the field, so Use this folder is ready.
    if (state === 2) {
      await page.evaluate(`(() => { const field = document.getElementById("where-acme-labs/storefront"); field.value = "/Volumes/work/storefront"; field.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
      await page.waitFor(`document.querySelector("button.use.ready")`);
    }
    await page.evaluate(`Promise.all([...document.fonts].map((face) => face.load())).then(() => true)`);
    return await page.evaluate<[number, TextBox[]]>(LIST_LAYOUT(`document.querySelector(".question")`));
  } finally { await page.close(); await server.close(); }
}

/** Each drawn text the view puts elsewhere in the question, or in another color or type, or not at all. */
function differences(mockup: TextBox[], view: TextBox[]): string[] {
  const left = [...view];
  const found: string[] = [];
  for (const box of mockup.filter((one) => !CONTROL_TEXT.has(one.text))) {
    const index = left.findIndex((one) => one.text === box.text);
    if (index === -1) { found.push(`"${box.text}" isn't drawn`); continue; }
    const [mine] = left.splice(index, 1);
    if (box.box.some((value, i) => Math.abs(value - mine!.box[i]!) > 3)) found.push(`"${box.text}" at ${mine!.box.join(",")}, drawn at ${box.box.join(",")}`);
    if (mine!.color !== box.color) found.push(`"${box.text}" color ${mine!.color}, drawn ${box.color}`);
    if (mine!.font !== box.font) found.push(`"${box.text}" font ${mine!.font}, drawn ${box.font}`);
  }
  return found;
}

describe("the rows before Start (find repositories anywhere AC-SEE-04, AC-ASK-05)", () => {
  const STOREFRONT = {
    1: "storefront Phases 2b and 3 develop main acme-labs/storefront · ~/code/acme-labs/storefront",
    2: "storefront Phases 2b and 3 — acme-labs/storefront Kiln couldn’t find a checkout of acme-labs/storefront.",
    3: "storefront Phases 2b and 3 — acme-labs/storefront Kiln found",
    4: "storefront Phases 2b and 3 develop main acme-labs/storefront · /Volumes/work/storefront · You told Kiln where this is Change",
  } as const;
  it("say which checkout Kiln uses, ask where it doesn't know, and offer Change where the person told it", async () => {
    for (const state of [1, 2, 3, 4] as const) {
      const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: findRepositoriesSnapshot(state) });
      const page = await chrome.open(server.address, { width: 1400 });
      try {
        await openTab(page, "settings");
        const row = await page.evaluate<string>(`document.querySelector('${ROWS} [data-repository="storefront"]').innerText.replace(/\\s+/g, " ").trim()`);
        expect(row.startsWith(STOREFRONT[state]), row).toBe(true);
        expect(page.problems).toEqual([]);
      } finally { await page.close(); await server.close(); }
    }
  });
});

describe("the question a row asks, as the mockup draws it (find repositories anywhere AC-SEE-04)", () => {
  for (const state of [2, 3] as const) {
    it(`state ${state}`, async () => {
      const [mockupWidth, mockup] = await drawn(state);
      const [viewWidth, view] = await shown(state, mockupWidth);
      expect(Math.abs(mockupWidth - viewWidth)).toBeLessThanOrEqual(3);
      expect(differences(mockup, view)).toEqual([]);
    });
  }
});

describe("the start card while a row asks (AC-SEE-04, as Kiln Follow Your Run UI AC-START-07 has it)", () => {
  const ASKS = { 2: "Tell Kiln where acme-labs/storefront is.", 3: "Choose which checkout of acme-labs/storefront Kiln uses." } as const;
  it("says what Kiln needs to know, holds the button, and leads to the row that asks", async () => {
    for (const state of [2, 3] as const) {
      const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: findRepositoriesSnapshot(state) });
      const page = await chrome.open(server.address, { width: 1400 });
      try {
        await page.waitFor(`document.querySelector("#start-card [data-hold]")`);
        expect(await page.evaluate<string[]>(`[...document.querySelectorAll("#start-card [data-hold] p")].map(hold => hold.textContent.trim())`)).toEqual([ASKS[state]]);
        await page.click("#start-card .refined input");
        expect(await page.evaluate(`document.querySelector("#start-card .go").disabled`)).toBe(true);
        await page.click('#start-card [data-hold] [data-opens="settings"]');
        await page.waitFor(`document.querySelector('#panel-settings [data-repository="storefront"]')?.getClientRects().length && document.querySelector("#panel-settings .question")`);
      } finally { await page.close(); await server.close(); }
    }
  });
});

describe("the rows while Kiln works are the rows before Start (AC-SEE-04)", () => {
  /** Each row's label, address path and checkout folder: text, colour and type. */
  const ROW_TYPE = (list: string) => `(() => { const list = ${list}; if (!list) return null; return [...list.querySelectorAll(":scope > li")].map((li) => [...li.querySelectorAll(".repository label, .where .mono")].map((e) => { const s = getComputedStyle(e); return [e.textContent.trim(), s.color, s.fontFamily.split(",")[0].replace(/["']/g, "").trim(), s.fontSize, s.fontWeight, s.fontStyle]; })); })()`;
  const FOUND = `document.querySelector("${ROWS}")`;

  it("each row's texts in the same colour and type, every field fixed and no Change", async () => {
    const found = findRepositoriesSnapshot(1);
    const foundServer = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: found });
    const foundPage = await chrome.open(foundServer.address, { width: 1400 });
    let drawnRows: string[][][] | null;
    try {
      await openTab(foundPage, "settings");
      await foundPage.evaluate(`Promise.all([...document.fonts].map((face) => face.load())).then(() => true)`);
      drawnRows = await foundPage.evaluate<string[][][] | null>(ROW_TYPE(FOUND));
    } finally { await foundPage.close(); await foundServer.close(); }
    const running = runningRepositoriesSnapshot();
    running.repositories = found.repositories.map((row) => ({ ...row, fixed: true }));
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: running });
    const page = await chrome.open(server.address, { width: 1400 });
    try {
      await openTab(page, "settings");
      await page.evaluate(`Promise.all([...document.fonts].map((face) => face.load())).then(() => true)`);
      expect(drawnRows!.map((row) => row.map(([text]) => text))).toEqual([
        ["product", "acme/product", "~/code/acme/product"],
        ["returns-api", "acme/returns-api", "~/code/acme/returns-api"],
        ["storefront", "acme-labs/storefront", "~/code/acme-labs/storefront"],
      ]);
      expect(await page.evaluate<string[][][] | null>(ROW_TYPE(FOUND))).toEqual(drawnRows);
      expect(await page.evaluate<number>(`${FOUND}.querySelectorAll("button, input, select").length`)).toBe(0);
    } finally { await page.close(); await server.close(); }
  });

  it("a row the person told Kiln about keeps its texts and offers no Change", async () => {
    const found = findRepositoriesSnapshot(4);
    expect(found.repositories.find((row) => row.name === "storefront")).toMatchObject({ located: "answer", checkoutFolder: "/Volumes/work/storefront" });
    const foundServer = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: found });
    const foundPage = await chrome.open(foundServer.address, { width: 1400 });
    let drawnRows: string[][][] | null;
    try {
      await openTab(foundPage, "settings");
      await foundPage.evaluate(`Promise.all([...document.fonts].map((face) => face.load())).then(() => true)`);
      drawnRows = await foundPage.evaluate<string[][][] | null>(ROW_TYPE(FOUND));
      // Documents found offers Change on that row; the settings while Kiln works must not.
      expect(await foundPage.evaluate<boolean>(`${FOUND}.textContent.includes("Change")`)).toBe(true);
    } finally { await foundPage.close(); await foundServer.close(); }
    const running = runningRepositoriesSnapshot();
    running.repositories = found.repositories.map((row) => ({ ...row, fixed: true }));
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: running });
    const page = await chrome.open(server.address, { width: 1400 });
    try {
      await openTab(page, "settings");
      await page.evaluate(`Promise.all([...document.fonts].map((face) => face.load())).then(() => true)`);
      expect(drawnRows!.map((row) => row.map(([text]) => text))[2]).toEqual(["storefront", "acme-labs/storefront", "/Volumes/work/storefront"]);
      expect(await page.evaluate<string[][][] | null>(ROW_TYPE(FOUND))).toEqual(drawnRows);
      expect(await page.evaluate<number>(`${FOUND}.querySelectorAll("button, input, select").length`)).toBe(0);
      expect(await page.evaluate<boolean>(`${FOUND}.textContent.includes("Change")`)).toBe(false);
    } finally { await page.close(); await server.close(); }
  });
});

describe("a field message and a checkout Kiln can't deliver to, as the mockup's notes give them (AC-SEE-04)", () => {
  const MIRROR = { folder: "~/code/mirrors/storefront", remote: "git@git.example.com:acme-labs/storefront.git", pickable: false };
  /** The computed colour, size and weight of the leaf element whose text is given, and the opacity of its option. */
  const LOOK = (text: string) => `(() => { const e = [...document.querySelectorAll(".question *")].find((one) => one.textContent.trim() === ${JSON.stringify(text)} && ![...one.children].length); if (!e) return null; const s = getComputedStyle(e); return [s.color, s.fontSize, s.fontWeight, getComputedStyle(e.closest(".option") ?? e).opacity]; })()`;
  const UNPICKABLE = `(() => [...document.querySelectorAll(".question .option")].filter((one) => one.textContent.includes("mirrors")).map((one) => [getComputedStyle(one).opacity, one.querySelectorAll("input[type=radio]").length]))()`;

  for (const state of [2, 3] as const) {
    it(`state ${state}`, async () => {
      const snapshot = findRepositoriesSnapshot(state);
      const question = snapshot.repositories[2]!.question!;
      snapshot.repositories[2] = { ...snapshot.repositories[2]!, question: { ...question, checkouts: [...question.checkouts, MIRROR], found: question.found + 1, ...(state === 2 ? { fieldError: "That folder isn’t a Git checkout." } : {}) } };
      const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
      const page = await chrome.open(server.address, { width: 1400 });
      try {
        await page.waitFor(`document.querySelector(".question")`);
        // One amber line, 12.5px, under the field.
        if (state === 2) expect(await page.evaluate<string[] | null>(LOOK("That folder isn’t a Git checkout."))).toEqual(["rgb(230, 180, 80)", "12.5px", "400", "1"]);
        // At half opacity, with no radio, "Not on GitHub. …" in #8c8577.
        expect(await page.evaluate<string[][]>(UNPICKABLE)).toEqual([["0.5", 0]]);
        expect((await page.evaluate<string[] | null>(LOOK("Not on GitHub. Kiln delivers only to GitHub.")))?.slice(0, 1)).toEqual(["rgb(140, 133, 119)"]);
      } finally { await page.close(); await server.close(); }
    });
  }
});

it("the start card keeps one need per repository when two need the same thing, as another is settled and comes back (Kiln Start the Build Repositories AC-HOLD-01, AC-HOLD-02)", async () => {
  const TEXT = "That folder isn’t a Git checkout.";
  const needing = (...names: string[]) => {
    const snapshot = findRepositoriesSnapshot(1);
    snapshot.repositories = snapshot.repositories.map(row => ({ ...row, needs: names.includes(row.name) ? [{ kind: "other" as const, text: TEXT, detail: TEXT }] : [] }));
    return snapshot;
  };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: needing("returns-api", "storefront") });
  const page = await chrome.open(server.address, { width: 1400 });
  const HOLDS = `[...document.querySelectorAll("[data-holds] [data-hold=repository]")]`;
  try {
    await page.waitFor(`${HOLDS}.length === 2`);
    for (const names of [["product", "returns-api", "storefront"], ["storefront"], ["returns-api", "storefront"]]) {
      server.send("snapshot", needing(...names));
      await page.waitFor(`${HOLDS}.length === ${names.length}`);
      expect(await page.evaluate<string[]>(`${HOLDS}.map(one => one.querySelector("p").textContent)`)).toEqual(names.map(() => TEXT));
    }
  } finally { await page.close(); await server.close(); }
});
