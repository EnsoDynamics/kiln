// The editor of every kind of work in real Chrome, with Claude Code and the Codex work stand-in both
// installed and read (Kiln Follow Your Run UI AC-MODELS-02, AC-MODELS-03; Kiln Phase Model Tiers
// AC-DEFAULT-02; Kiln Accounts and Usage AC-DEFAULTS-02 to AC-DEFAULTS-05): each row's first choice
// and fallback open it on Model defaults, with each provider's headline usage and the place it holds,
// then a model and an effort; a fallback is removed and filled; a refused save says why where it was
// made. The page loads its settings after it mounts, so only real Chrome shows the rows.
import { existsSync, readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { Engine } from "../engine/engine.js";
import { prdTreeAtHead } from "../engine/worktree-setup.js";
import { DEFAULTS_ROWS, ROW_NAMES } from "../models/model-rows.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { cell, choices, editor, editorOf, FALLBACK, gate, held, openCell, openModels, pick, press, pressText, release, sent, words, type ModelsPages } from "../test-support/models-table-page.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
let pages: ModelsPages | undefined;
afterEach(async () => { await pages?.close(); await h?.cleanup(); await codex?.sandbox.cleanup(); pages = undefined; h = undefined; codex = undefined; });

/** Model defaults with Claude Code and Codex installed, each with an account reading. */
async function opened() {
  h = await createHarness({ sessions: [] });
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } } });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] } });
  pages = await openModels(h, "/model-defaults");
  await waitFor(() => !h!.engine.readers.claude_code.state.pending && !h!.engine.readers.codex.state.pending);
  return pages;
}

it("opens the editor on each of the eight rows' choices: each provider with its headline usage and the place it holds, a model and an effort (AC-MODELS-02, AC-DEFAULT-02, AC-DEFAULTS-04, AC-DEFAULTS-05)", async () => {
  const { page, defaults } = await opened();
  // No Save anywhere, and a cell shows no usage (AC-DEFAULTS-03).
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main button")].map(b => b.textContent.trim()).filter(label => /^(Save|Discard)/.test(label))`)).toEqual([]);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-row] button[data-at]")].map(cell => cell.innerText).filter(text => /% used|unknown|separately/i.test(text))`)).toEqual([]);
  for (const row of DEFAULTS_ROWS) for (const at of [0, 1] as const) {
    const place = `${row} ${at}`;
    expect(await page.evaluate<string>(`document.querySelector(${JSON.stringify(cell(row, at))}).getAttribute("aria-expanded")`), place).toBe("false");
    const shown = await editor(page, await openCell(page, row, at));
    expect(shown.title, place).toBe(`${ROW_NAMES[row]}, ${at === 0 ? "first choice" : "fallback 1"}`);
    // The provider in use is pressed; the other says which place it holds and can't be picked again.
    const [using, other] = at === 0 ? ["Claude Code", "Codex"] : ["Codex", "Claude Code"];
    expect(shown.providers.map(one => one.name), place).toEqual(["Claude Code", "Codex"]);
    expect(shown.providers.find(one => one.name === using), place).toEqual({ name: using, on: true, notes: [expect.stringMatching(/^.+ \d+% used$/)], disabled: false });
    expect(shown.providers.find(one => one.name === other), place).toEqual({ name: other, on: false, notes: [expect.stringMatching(/^.+ \d+% used$/), `Already ${at === 0 ? "Fallback 1" : "First choice"}`], disabled: true });
    expect(shown.models.length, place).toBeGreaterThan(0);
    expect(shown.models.every(model => using === "Codex" === /^gpt/i.test(model)), place).toBe(true);
    // The stand-in's account has no GPT Astra: a row whose fallback is on it says so, with none of the models it lists pressed.
    if (at === 1 && (row === "demanding" || row === "requirements")) {
      expect([shown.model, shown.efforts], place).toEqual(["", 0]);
      expect(await words(page, `${editorOf(row)} [role="alert"]`), place).toContain("Astra");
    } else {
      expect(shown.model, place).not.toBe("");
      expect(shown.efforts, place).toBeGreaterThan(0);
    }
  }
  // One editor is open at a time, Done closes it, and looking saved nothing.
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-model-editor]").length`)).toBe(1);
  await pressText(page, "Done");
  await page.waitFor(`document.querySelector("[data-model-editor]") === null`);
  expect(existsSync(defaults)).toBe(false);
  expect(page.problems).toEqual([]);
});

it("removes a fallback and fills it again at once, and says why where a save is refused, showing the choice as it was (AC-MODELS-02, AC-DEFAULTS-02)", async () => {
  const { page, defaults, json } = await opened();
  const before = await choices(page, "mechanical");
  const mechanical = await openCell(page, "mechanical", 1);
  await pressText(page, "Remove this fallback", mechanical);
  await waitFor(() => existsSync(defaults));
  expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { mechanical: { fallbacks: [] } } });
  await page.waitFor(`document.querySelector('${cell("mechanical", 1)}').classList.contains("add")`);
  expect(await choices(page, "mechanical")).toEqual(before.slice(0, 1));
  // Filled and removed again before its save has answered, it stays removed.
  await gate(page, { hold: true });
  await openCell(page, "mechanical", 1);
  await held(page, 1);
  await pressText(page, "Remove this fallback", mechanical);
  await release(page); await held(page, 1); await release(page);
  await page.waitFor(`window.__gate.sent.length === 2 && document.querySelector('${cell("mechanical", 1)}').classList.contains("add")`);
  await gate(page, { hold: false });
  await waitFor(() => json(defaults).rows?.mechanical?.fallbacks?.length === 0);
  expect(await choices(page, "mechanical")).toEqual(before.slice(0, 1));
  // Its save refused, there is nothing to remove and nothing more is sent.
  const { length } = await sent(page);
  await gate(page, { hold: true, refuse: "Kiln could not write Model defaults." });
  await openCell(page, "mechanical", 1);
  await held(page, 1);
  await pressText(page, "Remove this fallback", mechanical);
  await release(page);
  await gate(page, { refuse: null });
  // Saved, then changed, with only the change refused, the one that was saved is still removed.
  await openCell(page, "mechanical", 1);
  await held(page, 1);
  expect(await sent(page)).toHaveLength(length + 2);
  await press(page, `${mechanical} [aria-label="Effort"] [aria-pressed="false"]`);
  await pressText(page, "Remove this fallback", mechanical);
  await release(page); await held(page, 1);
  await gate(page, { refuse: "Kiln could not write Model defaults." });
  await release(page); await held(page, 1);
  await gate(page, { refuse: null });
  await release(page);
  await gate(page, { hold: false });
  await waitFor(() => json(defaults).rows?.mechanical?.fallbacks?.length === 0);
  expect(JSON.stringify((await sent(page)).at(-1))).toContain('{"rows":{"mechanical":{"removeFallback":1}}}');
  await page.waitFor(`document.querySelector('${cell("mechanical", 1)}').classList.contains("add")`);
  // Filled again, it starts on the provider the row doesn't use.
  await openCell(page, "mechanical", 1);
  await waitFor(() => json(defaults).rows?.mechanical?.fallbacks?.length !== 0);
  expect(await choices(page, "mechanical")).toEqual(before);

  // A third choice needs a third provider: the row says so, and opens nothing.
  await press(page, cell("mechanical", 2));
  await page.waitFor(`document.querySelector('[data-row="mechanical"] [role="alert"]') !== null`);
  expect(await words(page, '[data-row="mechanical"] [role="alert"]')).toBe("Install another CLI to add a fallback.");

  // Refused by Kiln: the editor stays open with the reason inside it, on the choice as it was.
  const file = readFileSync(defaults, "utf8");
  await gate(page, { refuse: "Kiln could not write Model defaults." });
  const demanding = await openCell(page, "demanding", 0);
  const { model } = await editor(page, demanding);
  await press(page, `${demanding} [data-value="sonnet"]`);
  await page.waitFor(`document.querySelector('${demanding} [role="alert"]')?.textContent === "Kiln could not write Model defaults."`);
  await page.waitFor(`document.querySelector('${demanding} [data-value="${model}"]').getAttribute("aria-pressed") === "true"`);
  expect(readFileSync(defaults, "utf8")).toBe(file);
  // A refused choice outside a row says so beneath it, and the next change that saves clears it.
  await press(page, `${FALLBACK} [data-value="everything"]`);
  await page.waitFor(`[...document.querySelectorAll('.models > [role="alert"]')].some(one => one.textContent === "Kiln could not write Model defaults.")`);
  await gate(page, { refuse: null });
  await pick(page, FALLBACK, "everything");
  await waitFor(() => json(defaults).fallback?.use === "everything");
  expect(await page.evaluate<number>(`document.querySelectorAll('[data-model-defaults] [role="alert"]').length`)).toBe(0);
  expect(page.problems).toEqual([]);
});
