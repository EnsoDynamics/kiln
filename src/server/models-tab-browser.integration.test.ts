// The Models tab in real Chrome against a real engine and real settings files (Kiln Follow Your Run
// UI AC-MODELS-01 to AC-MODELS-05, AC-DEFAULTS-01 to AC-DEFAULTS-03, AC-KEEP-01; mockups 1.1 and
// 1.2), from the built view under Kiln's Content Security Policy: a choice changes where it stands
// and is saved at each pick for this PRD, the tab becomes the person's defaults or goes back to
// them, and the table keeps its shape as the tab narrows. Only a browser saves in order as a person
// picks, measures the table, and shows a file changed elsewhere reaching the page.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import type { BrowserPage } from "../test-support/headless-chrome.js";
import { writePrdSettings, writeSettings } from "../test-support/model-choices.js";
import { cell, choices, editor, FALLBACK, gate, inForce, listed, marks, MODE, ONE, openCell, openModels, pick, press, pressText, refresh, release, held, search, sent, typeMark, words, type ModelsPages } from "../test-support/models-table-page.js";

let h: Harness | undefined;
let pages: ModelsPages | undefined;
afterEach(async () => { await pages?.close(); await h?.cleanup(); pages = undefined; h = undefined; });

/** Customer returns' Models tab with Claude Code and Codex installed, and the files as `before` wrote them. */
async function opened(before: (h: Harness, codex: { value: Record<string, unknown>; set(value: Record<string, unknown>): void }) => void = () => {}) {
  h = await createHarness({ sessions: [] });
  const codex = installCodexMetadataFixture(h.sandbox);
  // Sol is listed first, so a start on Astra is Kiln's own choice and not the list's first.
  const value = { models: [["gpt-6.2-sol", ["medium", "high", "xhigh"]], ["gpt-6.2-astra", ["medium", "high"]]], usage: { accountId: "fixture-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 12, windowDurationMins: 300 } } } } };
  codex.set(value);
  Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
  Object.assign(h.tools, { codex: codex.executable });
  before(h, { value, set: codex.set });
  pages = await openModels(h, "?tab=models");
  return { h, ...pages };
}
const line = (page: BrowserPage) => words(page, "[data-models-tab] [data-tab-line]");
const lineIs = (text: string) => `document.querySelector("[data-models-tab] [data-tab-line]")?.innerText.trim() === ${JSON.stringify(text)}`;
const DEFAULTS_LINE = "These are your defaults. A change saves right away, for this PRD only.";
const OWN_LINE = "Saved for this PRD only.";
const SAVED_LINE = "Saved as your defaults. Every PRD that follows them uses them from the next thing it starts.";
const ways = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll("[data-models-tab] .ways button, [data-models-tab] .ways a")].map(one => one.textContent.trim())`);

it("changes a choice where it stands: each provider with its usage and the place it holds, starting on Kiln's own choice for the work, saved at each pick for this PRD only (AC-MODELS-01, AC-MODELS-02, AC-MODELS-03, AC-DEFAULTS-01)", async () => {
  const { page, defaults, own, json } = await opened();
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-models-tab] [data-group], [data-models-tab] [data-row]")].map(one => one.dataset.group ?? one.dataset.row)`)).toEqual([
    "Requirements", "requirements", "refining_design", "Building the phases", "demanding", "standard", "mechanical", "Checks and delivery", "preflight", "audits", "pull_request"]);
  expect(await line(page)).toBe(DEFAULTS_LINE);
  expect(await ways(page)).toEqual(["Open Model defaults"]);
  expect(await choices(page, "demanding")).toEqual(["Claude Code · Fable 5.1 · high", "Codex · GPT-6.2-ASTRA · high"]);

  // Opened beneath its row: the provider in use, and the other saying its place and not to be picked again.
  const demanding = await openCell(page, "demanding", 0);
  const first = await editor(page, demanding);
  expect(await page.evaluate(`(() => {
    const box = one => document.querySelector(one).getBoundingClientRect(), opened = box('[data-row="demanding"] [data-model-editor]');
    return [opened.top >= box('[data-row="demanding"] button[data-at="0"]').bottom, opened.bottom <= box('[data-row="standard"]').top];
  })()`)).toEqual([true, true]);
  expect(first.title).toBe("Demanding, first choice");
  expect(first.providers).toEqual([
    { name: "Claude Code", on: true, notes: [expect.stringMatching(/^.+ \d+% used$/)], disabled: false },
    { name: "Codex", on: false, notes: ["5-hour 12% used", "Already Fallback 1"], disabled: true },
  ]);

  // The fallback is removed, which saves at once, and Codex can then be the first choice: on Astra at high, Kiln's own choice from it for this work.
  await openCell(page, "demanding", 1);
  await pressText(page, "Remove this fallback", demanding);
  await waitFor(() => existsSync(own));
  await page.waitFor(lineIs(OWN_LINE));
  expect(json(own)).toMatchObject({ schemaVersion: 7, rows: { demanding: { fallbacks: [] } } });
  await openCell(page, "demanding", 0);
  await pick(page, demanding, "codex");
  await waitFor(() => json(own).rows.demanding.first?.agentId === "codex");
  expect(json(own).rows.demanding.first).toEqual({ agentId: "codex", family: "astra", effort: "high" });
  // Then a model, and an effort, each saved as it is picked. Done only closes the editor.
  await pick(page, demanding, "sol");
  await waitFor(() => json(own).rows.demanding.first.family === "sol");
  await pick(page, demanding, "xhigh");
  await waitFor(() => json(own).rows.demanding.first.effort === "xhigh");
  await pressText(page, "Done", demanding);
  await page.waitFor(`document.querySelector("[data-model-editor]") === null`);
  // The empty place is filled the same way, on the provider the row doesn't use yet.
  expect(await words(page, cell("demanding", 1))).toBe("Add a fallback");
  await openCell(page, "demanding", 1);
  await waitFor(() => json(own).rows.demanding.fallbacks?.length === 1);
  expect(json(own).rows.demanding.fallbacks).toEqual([{ agentId: "claude_code", family: "fable", effort: "high" }]);
  expect(await choices(page, "demanding")).toEqual(["Codex · GPT-6.2-SOL · extra high", "Claude Code · Fable 5.1 · high"]);
  // Every other PRD keeps the defaults: nothing was written to them.
  expect(existsSync(defaults)).toBe(false);

  // Kiln already did without the requirements work: its rows keep their place, the empty one for a fallback too, say so and open nothing (AC-SAME-01).
  for (const row of ["requirements", "refining_design"]) {
    expect(await page.evaluate<boolean[]>(`[...document.querySelectorAll('[data-row="${row}"] button')].map(one => one.disabled)`)).toEqual([true, true, true]);
    expect(await words(page, `[data-row="${row}"] [data-row-state]`)).toBe("Done before Kiln");
  }
  expect(page.problems).toEqual([]);
});

it("holds a provider picked before its models are read, offers no Fallback 2 meanwhile, and starts it on Kiln's own choice once they are, in the table and on a plan row (AC-MODELS-02, AC-MODELS-03)", async () => {
  let read = () => {};
  const { h, page, own, json, open } = await opened((h, codex) => {
    writeSettings(h.env, { rows: { demanding: { first: { agentId: "claude_code", family: "opus", effort: "medium" }, fallbacks: [] } } });
    const listed = codex.value; codex.set({ ...listed, modelsError: true }); read = () => codex.set(listed);
  });
  // Model defaults, open since before that read, comes to offer them too.
  const everyPrd = await open("/model-defaults");
  const mechanical = await openCell(everyPrd, "mechanical", 1);
  expect((await editor(everyPrd, mechanical)).efforts).toBe(0);
  const plan = await open("?tab=plan");
  const row = `li[data-plan-row][data-phase="1"]`;
  await pressText(plan, "Change", row);
  await plan.waitFor(`document.querySelector(${JSON.stringify(`${row} [data-model-editor]`)}) !== null`);
  await pick(plan, `${row} [data-model-editor]`, "codex");

  const demanding = await openCell(page, "demanding", 1);
  expect((await editor(page, demanding)).providers.find(one => one.on)?.name).toBe("Codex");
  expect(await page.evaluate<boolean>(`document.querySelector('${cell("demanding", 2)}') === null`)).toBe(true);
  expect(existsSync(own)).toBe(false);
  expect(h.engine.record.settings.modelChoices.phases).toEqual({});

  read();
  await refresh(page);
  await waitFor(() => existsSync(own) && h.engine.record.settings.modelChoices.phases["1"] !== undefined);
  expect(json(own).rows.demanding.fallbacks).toEqual([{ agentId: "codex", family: "astra", effort: "high" }]);
  expect(h.engine.record.settings.modelChoices.phases["1"]).toMatchObject({ agentId: "codex", model: "gpt-6.2-sol", effort: "high" });
  await page.waitFor(`document.querySelector('${cell("demanding", 2)}') !== null`);
  await waitFor(async () => (await editor(everyPrd, mechanical)).efforts > 0);
  expect((await editor(everyPrd, mechanical)).models.length).toBe(2);
  expect(page.problems).toEqual([]);
  expect(everyPrd.problems).toEqual([]);
  expect(plan.problems).toEqual([]);
});

it("gives up the choice made on the plan when the first choice its row already shows is pressed (AC-PLAN-02)", async () => {
  const { h, page } = await opened(h => { h.engine.record.settings.modelChoices.pullRequest = { agentId: "codex", model: "gpt-6.2-sol", effort: "high" }; });
  const row = await openCell(page, "pull_request", 0);
  const { effort } = await editor(page, row);
  await pick(page, row, effort);
  await waitFor(() => h.engine.record.settings.modelChoices.pullRequest === "default");
  expect(page.problems).toEqual([]);
});

it("offers Cursor CLI's own models, which the tab reads apart from the others, and saves the one picked for this PRD (AC-MODELS-01, AC-MODELS-02)", async () => {
  const { page, own, json } = await opened(h => { Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) }); });
  const standard = await openCell(page, "standard", 2);
  await search(page, standard, "claude-opus-4-8");
  await page.waitFor(`${listed(standard)}.length === 2`);
  await pick(page, standard, "claude-opus-4-8[context=300k,fast=false]");
  await waitFor(() => existsSync(own));
  expect(json(own).rows.standard.fallbacks.at(-1)).toMatchObject({ agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", fast: false } });
  expect(page.problems).toEqual([]);
});

it("makes the tab the person's defaults, which another tab and Model defaults then show, and goes back to them (AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-03)", async () => {
  const { page, defaults, own, json, open } = await opened();
  await pick(page, FALLBACK, "everything");
  await page.waitFor(lineIs(OWN_LINE));
  expect(await ways(page)).toEqual(["Save as my defaults", "Go back to my defaults", "Open Model defaults"]);
  // Under Always the first choices are skipped.
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-models-tab] .column")].map(one => one.innerText.replace(/\\s+/g, " ").trim())`)).toEqual(["First choice Skipped for now", "Fallback 1", "Fallback 2"]);

  await pressText(page, "Save as my defaults");
  await page.waitFor(lineIs(SAVED_LINE));
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "everything" } });
  // Following them again, the PRD has no choices of its own.
  expect(existsSync(own)).toBe(false);
  expect(await ways(page)).toEqual(["Open Model defaults"]);
  // Defaults saved from another PRD end that line: these are the person's defaults as they now stand.
  const kept = readFileSync(defaults, "utf8");
  writeSettings(h!.env, { fallback: { use: "threshold" } });
  await page.waitFor(lineIs(DEFAULTS_LINE));
  writeFileSync(defaults, kept);
  await page.waitFor(`document.querySelector('[data-models-tab] ${FALLBACK} [aria-pressed="true"]')?.dataset.value === "everything"`);
  const other = await open("/model-defaults");
  expect(await inForce(other, FALLBACK)).toBe("everything");
  expect(await words(other, "[data-scope-line]")).toBe("Every PRD without choices of its own uses these, from the next thing it starts. Customer returns is one of them. A change saves right away.");

  // A change here is this PRD's again, and Model defaults says so and keeps its own.
  await pick(page, FALLBACK, "never");
  await page.waitFor(lineIs(OWN_LINE));
  await other.waitFor(`document.querySelector("[data-scope-line]").innerText.includes("Customer returns has choices of its own and keeps them.")`);
  expect(await inForce(other, FALLBACK)).toBe("everything");
  await pressText(page, "Go back to my defaults");
  await page.waitFor(lineIs(DEFAULTS_LINE));
  expect(await inForce(page, FALLBACK)).toBe("everything");
  expect(existsSync(own)).toBe(false);

  // A press made for choices that have changed since is refused, and the tab shows what they are now.
  await pick(page, FALLBACK, "never");
  await page.waitFor(lineIs(OWN_LINE));
  await gate(page, { hold: true });
  await pressText(page, "Save as my defaults");
  await held(page, 1);
  writePrdSettings(h!.stateDirectory, { fallback: { use: "threshold" } });
  await page.waitFor(`document.querySelector("[data-models-tab] [data-marks]") !== null`);
  await release(page);
  await page.waitFor(`document.querySelector("[data-models-tab] [role=alert]") !== null`);
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "everything" } });
  expect(page.problems.filter(problem => !/409 \(Conflict\)/.test(problem))).toEqual([]);
  expect(other.problems).toEqual([]);
});

it("saves the mode, the one model and the percentages as they are changed, one at a time and in order, and keeps what was there when one is refused (AC-MODELS-01, AC-DEFAULTS-01)", async () => {
  const { page, defaults, own, json } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold" } }));
  // One percentage for each provider the table names, whichever are installed.
  expect((await marks(page)).map(one => [one.agent, one.value])).toEqual([["claude_code", "95"], ["codex", "95"]]);
  await typeMark(page, "codex", "80", "leave");
  await waitFor(() => existsSync(own) && json(own).fallback?.thresholds?.codex === 80);
  // A percentage counts as a choice of the PRD's own like any other (AC-DEFAULTS-02).
  await page.waitFor(lineIs(OWN_LINE));
  expect(await ways(page)).toEqual(["Save as my defaults", "Go back to my defaults", "Open Model defaults"]);

  // Two changes in a row: the second is sent once the first has answered.
  await gate(page, { hold: true });
  await typeMark(page, "claude_code", "90", "enter");
  await held(page, 1);
  await pick(page, MODE, "one_model");
  expect(await sent(page)).toHaveLength(1);
  await release(page);
  await held(page, 1);
  await release(page);
  await waitFor(() => json(own).mode === "one_model");
  expect(await sent(page)).toEqual([
    { save: { target: "this_prd", changes: { fallback: { thresholds: { claude_code: 90 } } } } },
    { save: { target: "this_prd", changes: { mode: "one_model" } } },
  ]);
  await gate(page, { hold: false });

  // One for everything: one editor, no fallback, and the rows that are over still in view.
  await page.waitFor(`document.querySelector("[data-one-model] [data-model-editor]") !== null`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-models-tab] [data-row]")].map(row => row.dataset.row)`)).toEqual(["requirements", "refining_design"]);
  expect(await page.evaluate<boolean>(`document.querySelector('${FALLBACK}') === null`)).toBe(true);
  expect(await words(page, `${ONE} .note`)).toBe("Everything still to run uses it. At a usage limit Kiln waits for the reset, then carries on.");
  await pick(page, ONE, "codex");
  await waitFor(() => json(own).oneModel?.agentId === "codex");
  // The plan's rows show it too.
  await page.waitFor(`document.querySelector('li[data-plan-row][data-phase="1"] [data-model-state]').textContent.includes("GPT-6.2-SOL")`);

  // Refused: the reason stands in the editor, and the choice shows as it was.
  const before = readFileSync(own, "utf8");
  const family = json(own).oneModel.family as string;
  await gate(page, { refuse: "Kiln could not write this PRD’s choices." });
  await press(page, `${ONE} [data-value="${family === "sol" ? "astra" : "sol"}"]`);
  await page.waitFor(`document.querySelector("${ONE} [role=alert]")?.textContent === "Kiln could not write this PRD’s choices."`);
  await page.waitFor(`document.querySelector('${ONE} [data-value="${family}"]').getAttribute("aria-pressed") === "true"`);
  expect(readFileSync(own, "utf8")).toBe(before);

  // By kind of work again, the percentages become the person's defaults with the rest of the tab.
  await gate(page, { refuse: null });
  await pick(page, MODE, "recommended");
  await waitFor(() => json(own).mode === "recommended");
  await page.waitFor(`document.querySelector("[data-models-tab] [data-marks]") !== null`);
  await pressText(page, "Save as my defaults");
  await page.waitFor(lineIs(SAVED_LINE));
  expect(json(defaults).fallback).toMatchObject({ use: "threshold", thresholds: { claude_code: 90, codex: 80 } });
  expect(page.problems).toEqual([]);
});

it("follows the files as they change elsewhere, and says why one can't be read, with the one way back it allows (AC-DEFAULTS-03, AC-KEEP-01)", async () => {
  const { h, page, defaults, own, json } = await opened();
  // Saved from a terminal or another PRD: the tab follows, as this PRD follows the defaults.
  writeSettings(h.env, { fallback: { use: "threshold", thresholds: { claude_code: 70 } } });
  await page.waitFor(`document.querySelector('[data-mark="claude_code"] input')?.value === "70"`);
  expect(await line(page)).toBe(DEFAULTS_LINE);
  writePrdSettings(h.stateDirectory, { mode: "one_model", oneModel: { agentId: "claude_code", family: "sonnet", effort: "high" } });
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  expect(await line(page)).toBe(OWN_LINE);

  // This PRD's own choices can't be read: going back to the defaults is the way on.
  writeFileSync(own, "{ broken");
  await page.waitFor(`document.querySelector('[data-models-tab] [data-unreadable="prd"]') !== null`);
  expect(await words(page, "[data-unreadable]")).toContain(own);
  expect(await page.evaluate<boolean>(`document.querySelector('[data-models-tab] ${MODE}') === null`)).toBe(true);
  await pressText(page, "Go back to my defaults", "[data-unreadable]");
  await waitFor(() => !existsSync(own));
  await page.waitFor(`document.querySelector('[data-mark="claude_code"] input')?.value === "70"`);

  // The defaults can't be read: they are restored on their own page, which the tab leads to.
  writeFileSync(defaults, "{ broken");
  await page.waitFor(`document.querySelector('[data-models-tab] [data-unreadable="defaults"]') !== null`);
  expect(await words(page, "[data-unreadable]")).toContain("To put Kiln’s own in their place, open Model defaults and press Restore Kiln’s defaults.");
  await press(page, "[data-open-defaults]");
  await page.waitFor(`document.querySelector("[data-model-defaults] [data-unreadable]") !== null`);
  await pressText(page, "Restore Kiln’s defaults");
  await pressText(page, "Restore Kiln’s defaults", "[data-restore-confirm]");
  await waitFor(() => { try { return json(defaults).schemaVersion === 6; } catch { return false; } });
  await pressText(page, "Back to Customer returns");
  await page.waitFor(`location.pathname + location.search === "/customer-returns?tab=models" && document.querySelector('[data-row="standard"]') !== null`);
  expect(await inForce(page, FALLBACK)).toBe("never");
  expect(page.problems.filter(problem => !/409 \(Conflict\)/.test(problem))).toEqual([]);
});

it("keeps the table's shape at every width of its own: names whole, a row's choices the same height, and the name of the work moving above them, then each choice on a line of its own (AC-MODELS-05)", async () => {
  const { page, open } = await opened(h => writeSettings(h.env, { rows: { standard: { first: { agentId: "claude_code", family: "opus", effort: "medium" }, fallbacks: [{ agentId: "codex", family: "astra", effort: "xhigh" }] } } }));
  // The window stays 1,200 wide throughout: only the tab narrows.
  const at = (width: number) => page.evaluate<{ width: number; name: string; heights: number; stacked: boolean; places: string[]; wraps: string[]; lines: boolean; effortsBelow: string[]; sideways: boolean }>(`(async () => {
    const table = document.querySelector("[data-models-tab] .models"); table.style.width = "${width}px";
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const box = one => one.getBoundingClientRect();
    const rows = [...table.querySelectorAll("[data-row]")];
    const cells = rows.map(row => [...row.querySelectorAll("button[data-at]")]);
    const first = cells[0][0], name = rows[0].querySelector(".name");
    const wrapped = one => { const range = document.createRange(); range.selectNodeContents(one); return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size > 1; };
    return {
      width: Math.round(box(table).width),
      name: box(name).right <= box(first).left ? "beside" : box(name).bottom <= box(first).top ? "above" : "over",
      heights: Math.max(...cells.map(row => Math.max(...row.map(one => box(one).height)) - Math.min(...row.map(one => box(one).height)))),
      stacked: cells.every(row => row.every((one, index) => index === 0 || box(row[index - 1]).bottom <= box(one).top)),
      places: [...cells.flat()].filter(one => getComputedStyle(one.querySelector(".place")).display !== "none").slice(0, 2).map(one => one.querySelector(".place").textContent.trim()),
      wraps: [...rows.map(row => row.querySelector(".name").firstChild), ...cells.flat().flatMap(one => [one.querySelector(".choice > small"), one.querySelector(".model > span")])].filter(one => one && wrapped(one)).map(one => one.textContent),
      lines: cells.flat().filter(one => !one.classList.contains("add")).every(one => box(one.querySelector(".choice > small")).bottom <= box(one.querySelector(".model")).top + 1),
      effortsBelow: cells.flat().filter(one => one.querySelector(".effort") && box(one.querySelector(".effort")).top >= box(one.querySelector(".model > span")).bottom - 2).map(one => one.querySelector(".model").textContent.trim()),
      sideways: table.scrollWidth > table.clientWidth + 1,
    };
  })()`);
  const shapes = [];
  for (const width of [960, 860, 794, 790, 680, 613, 610, 440, 300]) {
    const shape = await at(width);
    expect(shape, String(width)).toMatchObject({ width, wraps: [], lines: true, effortsBelow: [], sideways: false });
    expect(shape.heights, String(width)).toBeLessThanOrEqual(1);
    shapes.push([width, shape.name, shape.stacked, shape.places]);
  }
  const PLACES = ["First choice", "Fallback 1"];
  expect(shapes).toEqual([
    [960, "beside", false, []], [860, "beside", false, []], [794, "beside", false, []],
    [790, "above", false, []], [680, "above", false, []], [613, "above", false, []],
    [610, "above", true, PLACES], [440, "above", true, PLACES], [300, "above", true, PLACES],
  ]);
  // A name too long for its line, or that fills it, wraps and takes the effort along with its last word, clear of the arrow beside the provider.
  for (const width of [794, 300]) for (const long of ["Gemini 4 Hydrogen", "Claude Opus 4.8 Fast", "Claude Opus 4.8 Thinking", "Claude Opus 4.8 · 300K", "Claude Opus 4.8 · 300K · Thinking"]) {
    expect(await page.evaluate(`(async () => {
      document.querySelector("[data-models-tab] .models").style.width = "${width}px";
      const cell = document.querySelector('[data-models-tab] [data-row="standard"] button[data-at="1"]'), name = cell.querySelector(".model > span"), named = name.textContent;
      name.textContent = "${long}";
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const text = document.createRange(); text.selectNodeContents(name);
      const lines = [...text.getClientRects()], effort = cell.querySelector(".effort").getClientRects(), arrow = cell.querySelector(".caret svg").getBoundingClientRect(), provider = cell.querySelector(".choice > small").getBoundingClientRect();
      const last = lines.at(-1), gap = effort[0].left - last.right;
      name.textContent = named;
      return { efforts: effort.length, beside: effort[0].top < last.bottom && gap > 2 && gap < 10, arrow: arrow.top >= provider.top - 1 && arrow.bottom <= lines[0].top + 1 };
    })()`), `${long} at ${width}`).toEqual({ efforts: 1, beside: true, arrow: true });
  }
  expect(page.problems).toEqual([]);
  // On a computer's screen the start page leaves the tab room enough, beside its own column, for the names to stand beside the choices.
  const wide = await open("?tab=models", { width: 1280 });
  expect(await wide.evaluate<boolean>(`(() => { const row = document.querySelector('[data-models-tab] [data-row="standard"]'); return row.querySelector(".name").getBoundingClientRect().right <= row.querySelector("button[data-at]").getBoundingClientRect().left; })()`)).toBe(true);
});
