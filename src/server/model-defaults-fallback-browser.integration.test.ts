// When a fallback is used, and each provider's percentage, on Model defaults in real Chrome against
// a real engine and real settings files (Kiln Follow Your Run UI AC-MODELS-01; Kiln Accounts and
// Usage AC-THRESH-01, AC-THRESH-05, AC-VIEW-03, AC-DEFAULTS-01, AC-ACCT-06): a percentage is saved
// when its field is left or Enter is pressed, or before a link leaves the page; and the Accounts
// card above the table names every account, its place among the choices and its mark. The page loads
// its settings after it mounts and saves as a person types, so only real Chrome shows any of it.
import { existsSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { Engine } from "../engine/engine.js";
import { prdTreeAtHead } from "../engine/worktree-setup.js";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { CUT_WORDS } from "../test-support/cut-words.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { writeSettings } from "../test-support/model-choices.js";
import { editor, FALLBACK, gate, held, inForce, marks, MODE, ONE, openCell, openModels, pick, press, pressText, refresh, release, typeMark, words, type ModelsPages } from "../test-support/models-table-page.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
let pages: ModelsPages | undefined;
afterEach(async () => { await pages?.close(); await h?.cleanup(); await codex?.sandbox.cleanup(); pages = undefined; h = undefined; codex = undefined; });

async function opened(before: (h: Harness) => void = () => {}) {
  h = await createHarness({ sessions: [] });
  before(h);
  pages = await openModels(h, "/model-defaults");
  return { h, ...pages };
}

it("offers Never, Near a usage limit and Always, and near a limit each provider's percentage, saved alone when its field is left or Enter is pressed (AC-MODELS-01, AC-WHEN-01, AC-THRESH-01, AC-THRESH-05)", async () => {
  const { h, page, defaults, json, open } = await opened();
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll('${FALLBACK} button')].map(one => one.textContent.trim())`)).toEqual(["Never", "Near a usage limit", "Always"]);
  expect(await page.evaluate<boolean>(`!!([...document.querySelectorAll("[data-row]")].at(-1).compareDocumentPosition(document.querySelector('${FALLBACK}')) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
  expect(await inForce(page, FALLBACK)).toBe("never");
  // No percentage shows until it counts for something.
  expect(await marks(page)).toEqual([]);

  // Chosen, it is saved with each provider's percentage shown, one for each provider the table names, installed or not.
  await pick(page, FALLBACK, "threshold");
  await waitFor(() => existsSync(defaults));
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });
  await page.waitFor(`document.querySelectorAll("[data-mark]").length === 2`);
  const [claude, other] = await marks(page);
  // Beside it, the plan and the highest reading now.
  expect(claude).toEqual({ agent: "claude_code", value: "95", line: expect.stringMatching(/^Max plan · Weekly at \d+% now$/) });
  expect(other).toEqual({ agent: "codex", value: "95", line: "usage unknown" });
  expect(await words(page, '[data-mark="claude_code"] label')).toBe("Claude Code at %");
  const reading = Number(/at (\d+)%/.exec(claude!.line)![1]);
  const line = async () => (await marks(page))[0]!.line;

  // Enter saves that percentage alone; at or below the reading, the notice is advisory and the value is saved.
  await typeMark(page, "claude_code", String(reading));
  expect(await line()).toBe(`Max plan · Weekly at ${reading}% now, so its next launch may go to a fallback`);
  await typeMark(page, "claude_code", String(reading), "enter");
  await waitFor(() => json(defaults).fallback?.thresholds?.claude_code === reading);
  expect(json(defaults).fallback).toEqual({ use: "threshold", thresholds: { claude_code: reading, codex: 95, cursor: 95 } });
  await waitFor(() => h.engine.fallbackThresholds?.claude_code === reading);

  // Leaving the field saves it too.
  await typeMark(page, "claude_code", "90", "leave");
  await waitFor(() => json(defaults).fallback?.thresholds?.claude_code === 90);
  expect(await line()).toBe(`Max plan · Weekly at ${reading}% now`);

  // A percentage that isn't a whole number from 1 to 100 isn't saved, says why, and stays in the field.
  for (const typed of ["101", "0", "2.5"]) {
    await typeMark(page, "claude_code", typed, "leave");
    await page.waitFor(`document.querySelector('[data-mark="claude_code"] [data-invalid]')?.textContent === "A whole-number percent from 1 to 100."`);
    expect((await marks(page))[0]!.value).toBe(typed);
  }
  expect(json(defaults).fallback?.thresholds?.claude_code).toBe(90);
  // Typing again clears the message.
  await typeMark(page, "claude_code", "88");
  await page.waitFor(`document.querySelector("[data-invalid]") === null`);
  expect(page.problems).toEqual([]);

  // On a phone nothing scrolls sideways, no words are cut, and the accounts stand one above another (Kiln Follow Your Run UI AC-SAME-03).
  const phone = await open("/model-defaults", { width: 390 });
  await phone.waitFor(`document.querySelectorAll("[data-mark]").length === 2`);
  expect(await phone.evaluate<boolean>(`document.documentElement.scrollWidth <= window.innerWidth`)).toBe(true);
  expect(await phone.evaluate<string[]>(CUT_WORDS)).toEqual([]);
  const accounts = await phone.evaluate<{ left: number; top: number; bottom: number }[]>(`[...document.querySelectorAll("[data-accounts] [data-account]")].map(one => { const { left, top, bottom } = one.getBoundingClientRect(); return { left, top, bottom }; })`);
  expect(accounts.length).toBeGreaterThan(1);
  accounts.slice(1).forEach((account, index) => { expect(account.left).toBe(accounts[index]!.left); expect(account.top).toBeGreaterThanOrEqual(accounts[index]!.bottom); });
  expect(phone.problems).toEqual([]);
});

it("saves a percentage being typed before a way back or the Kiln mark leaves, and stays when that save is refused (AC-VIEW-03)", async () => {
  const { page, defaults, json } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold", thresholds: { claude_code: 80 } } }));
  const shown = `document.querySelector('[data-mark="claude_code"] input')?.value`;
  await page.waitFor(`${shown} === "80"`);
  const leaves = [["the way back", "[data-back]"], ["the button at the foot", "main .foot-back"], ["the Kiln mark", "header a.kiln"]] as const;

  await gate(page, { refuse: "Kiln could not write Model defaults." });
  for (const [name, selector] of leaves) {
    // Left by the press itself, so the save is on its way as the page is asked to go.
    await typeMark(page, "claude_code", "70");
    await page.evaluate(`(() => { document.querySelector('[data-mark="claude_code"] input').blur(); document.querySelector(${JSON.stringify(selector)}).click(); return true; })()`);
    await page.waitFor(`document.querySelector('[data-marks] [role="alert"]')?.textContent === "Kiln could not write Model defaults."`);
    await page.waitFor(`${shown} === "80"`);
    expect(await page.evaluate<string>("location.pathname"), name).toBe("/customer-returns/model-defaults");
  }
  expect(json(defaults).fallback?.thresholds?.claude_code).toBe(80);

  // Held in flight: leaving waits for the answer, then goes.
  for (const [index, [name, selector]] of leaves.entries()) {
    await gate(page, { refuse: null, hold: true });
    await typeMark(page, "claude_code", String(75 - index));
    await page.click(selector);
    await held(page, 1);
    expect(await page.evaluate<string>("location.pathname"), name).toBe("/customer-returns/model-defaults");
    await release(page);
    await page.waitFor(`location.pathname === "/customer-returns"`);
    expect(json(defaults).fallback?.thresholds?.claude_code, name).toBe(75 - index);
    await gate(page, { hold: false });
    await press(page, "#tab-models");
    await press(page, "[data-open-defaults]");
    await page.waitFor(`${shown} === "${75 - index}"`);
  }
  expect(page.problems).toEqual([]);
});

it("puts every account above the table in a fixed order, each saying its place among the choices, marked only while a percentage counts (AC-MODELS-06, AC-VIEW-05, AC-DEFAULTS-01, AC-DEFAULTS-05)", async () => {
  h = await createHarness({ sessions: [] });
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } } });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] } });
  writeSettings(h.env, { fallback: { use: "threshold", thresholds: { codex: 80 } } });
  pages = await openModels(h, "/model-defaults");
  const { page } = pages;
  const card = `document.querySelector("main [data-accounts]")`;
  await page.waitFor(`${card}?.querySelectorAll("[data-account]").length === 4 && ${card}.querySelectorAll(".key").length === 2`);
  expect(await page.evaluate<boolean>(`!!(${card}.compareDocumentPosition(document.querySelector("[data-model-defaults]")) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
  const entries = await page.evaluate<[string, string][]>(`[...${card}.querySelectorAll("[data-account]")].map(entry => [entry.querySelector(".aname").textContent.trim(), entry.querySelector("[data-role]")?.textContent.trim() ?? ""])`);
  expect(entries).toEqual([["Claude Code", "First choice"], ["Codex", "Fallback 1"], ["Cursor CLI", "Not used"], ["Antigravity CLI", "Not used"]]);
  // Nothing about one run.
  expect(await page.evaluate<string>(`${card}.innerText`)).not.toMatch(/In use now|Not used by this run|the next phase/i);
  // Each marked against its own percentage in view.
  const ticks = () => page.evaluate<string[]>(`[...${card}.querySelectorAll("[data-account]")].map(entry => [...new Set([...entry.querySelectorAll(".tick")].map(tick => tick.dataset.threshold))].join(","))`);
  expect(await ticks()).toEqual(["95", "80", "", ""]);
  expect(await page.evaluate<string[]>(`[...${card}.querySelectorAll(".key")].map(key => key.textContent.trim())`)).toEqual(["Falls back at 95%", "Falls back at 80%"]);
  // Cursor CLI isn't installed: its entry says how to install it (AC-ACCT-01).
  expect(await page.evaluate<string>(`${card}.querySelector('[data-account^="cursor:"] [data-no-account="not_installed"]').innerText`)).toMatch(/^Not installed\. Install the Cursor CLI/);

  // Never and Always mark nothing, and neither does One for everything, from the moment each is pressed.
  await gate(page, { hold: true });
  const unmarked = `${card}.querySelectorAll(".tick").length + ${card}.querySelectorAll(".key").length === 0`;
  for (const [scope, value] of [[FALLBACK, "never"], [FALLBACK, "threshold"], [FALLBACK, "everything"], [FALLBACK, "threshold"], [MODE, "one_model"]] as const) {
    await pick(page, scope, value);
    await held(page, 1);
    await release(page);
    await page.waitFor(value === "threshold" ? `!(${unmarked})` : unmarked);
  }
  // One for everything has the provider's reading in its editor, and the card stays above it.
  await page.waitFor(`document.querySelector("${ONE} [data-model-editor]") !== null`);
  const one = await editor(page, `${ONE} [data-model-editor]`);
  expect(one.providers).toEqual([{ name: "Claude Code", on: true, notes: [expect.stringMatching(/^Weekly \d+% used$/)], disabled: false }, { name: "Codex", on: false, notes: ["5-hour 10% used"], disabled: false }]);
  expect(await page.evaluate<string[]>(`[...${card}.querySelectorAll("[data-role]")].map(tag => tag.textContent.trim())`)).toEqual(["First choice", "Not used", "Not used", "Not used"]);
  expect(page.problems).toEqual([]);
});

it("reads the models again with the Accounts card's Refresh, the page's only one (AC-ACCT-06, AC-DEFAULTS-01)", async () => {
  let metadata: ReturnType<typeof installCodexMetadataFixture> | undefined;
  const { page } = await opened(h => {
    metadata = installCodexMetadataFixture(h.sandbox);
    metadata.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: metadata.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { codex: metadata.executable });
  });
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main button")].filter(b => /Refresh/.test(b.textContent)).map(b => b.textContent.trim())`)).toEqual(["Refresh"]);
  const standard = await openCell(page, "standard", 1);
  expect((await editor(page, standard)).models).toEqual(["GPT-6.2-SOL"]);
  metadata!.set({ models: [["gpt-6.2-sol", ["high"]], ["gpt-6.2-astra", ["high"]]] });
  await refresh(page);
  await page.waitFor(`document.querySelectorAll('${standard} [aria-label="Model"] button').length === 2`);
  expect((await editor(page, standard)).models.sort()).toEqual(["GPT-6.2-ASTRA", "GPT-6.2-SOL"]);
  await pressText(page, "Done", standard);
  expect(page.problems).toEqual([]);
});
