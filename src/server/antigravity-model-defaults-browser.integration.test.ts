// Antigravity CLI on the Model defaults page and in a row's Change, in real Chrome against a real
// engine with the stand-in `agy` beside Claude Code (Kiln Antigravity CLI AC-CHOOSE-01,
// AC-CHOOSE-04, AC-READY-01, AC-LIMIT-01). The page loads its settings after it mounts and saves
// each change as it is made, so only real Chrome shows a cell's Done, the one model's pick and the
// mode, fallback and trade saves that carry an Antigravity choice. The settings files are read
// back from disk after each save.
import { existsSync, readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import { antigravityHarness, GEMINI_NEON_HIGH, type AntigravityHarness } from "../test-support/antigravity-engine.js";
import { waitFor } from "../test-support/engine-harness.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { runPrdOn } from "../test-support/model-choices.js";
import { documentsFoundSnapshot } from "../test-support/sample-snapshots.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { modelDefaultsPath, prdSettingsPath } from "../models/model-defaults.js";
import { startLocalServer, type LocalServer } from "./local-server.js";

let a: AntigravityHarness | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); await a?.h.cleanup(); chrome = undefined; server = undefined; a = undefined; });

// GPT Astra is in neither usage group the stand-in reports, so it is listed last, under Limits unknown (AC-CHOOSE-02).
// Gemini Hydrogen is listed first, so a start on Gemini Neon is the rule's and not the list's first model (AC-CHOOSE-04).
const MODELS = "gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)\ngemini-4-neon-low\tGemini 4 Neon (Low)\ngemini-4-neon-high\tGemini 4 Neon (High)\ngpt-6-astra-high\tGPT 6 Astra (High)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\n";
const NEON = { agentId: "antigravity", family: "gemini-neon", effort: "high" };

/** A real engine with Claude Code and the stand-in `agy` installed, and its pages in Chrome. */
async function opened(path: "" | "/model-defaults", facts: Parameters<typeof antigravityHarness>[1] = {}): Promise<{ a: AntigravityHarness; page: BrowserPage }> {
  a = await antigravityHarness([], { models: MODELS, ...facts }, { choose: false });
  await a.engine.refreshAgents();
  await waitFor(() => !a!.engine.readers.antigravity.state.pending && !a!.engine.readers.claude_code.state.pending);
  server = await startLocalServer({ engine: a.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: a.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(`${server.address}${path}`, { width: 1200 });
  await page.waitFor(path ? `document.querySelectorAll("[data-row]").length === 8` : `document.querySelectorAll("li[data-plan-row]").length > 0`);
  return { a, page };
}

const text = (page: BrowserPage, selector: string) => page.evaluate<string>(`(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "").replace(/\\s+/g, " ").trim()`);
const click = (page: BrowserPage, expression: string) => page.evaluate(`(() => { ${expression}.click(); return true; })()`);
const button = (scope: string, label: string) => `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
const add = (row: string, position: string) => `[...document.querySelectorAll('[data-row="${row}"] .cellbtn.add')].find(b => b.textContent.trim() === "+ Add ${position}")`;
const cell = (row: string, position: string) => `document.querySelector('button[aria-label="Change ${row} ${position}"]')`;
/** The open editor's chosen agent, and the model and effort its selects hold. */
const held = (page: BrowserPage, scope: string) => page.evaluate<{ agent: string; model?: string; effort?: string }>(`(() => { const editor = document.querySelector(${JSON.stringify(`${scope} .editor`)}); const selects = editor.querySelectorAll("select");
  return { agent: editor.querySelector('.opt[aria-pressed="true"]')?.dataset.agent, model: selects[0]?.value, effort: selects[1]?.value }; })()`);
const sides = (page: BrowserPage, row: string) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-row="${row}"] .side .cellbtn:not(.add)')].map(cell => cell.querySelector(".cagent").textContent.trim() + " · " + cell.querySelector(".cmodel").textContent.trim())`);
const savedAt = (path: string) => existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) as { mode?: string; oneModel?: unknown; rows?: Record<string, { first?: unknown; fallbacks?: unknown[] }>; fallback?: { use?: string } } : undefined;
const status = (page: BrowserPage) => text(page, "[data-status]");
const settled = (page: BrowserPage, words: string) => page.waitFor(`document.querySelector("[data-status]").innerText.trim() === ${JSON.stringify(words)} && !document.querySelector('input[name="mode"]').disabled`);

it("saves Antigravity CLI from the browser as a fallback, a traded first choice and the one model, for every PRD and for this PRD, and carries it through the mode and fallback saves (AC-CHOOSE-01, AC-CHOOSE-04)", async () => {
  const { a, page } = await opened("/model-defaults");
  const defaults = () => savedAt(modelDefaultsPath(a.h.env));

  // An empty cell opens on Antigravity CLI, the one installed agent the row doesn't use, at Gemini Neon and high effort.
  await click(page, add("standard", "Fallback 2"));
  await page.waitFor(`document.querySelector('[data-editor="standard:fallback2"] select') !== null`);
  expect(await held(page, "[data-editor]")).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
  // The models are listed under the pair of limits each draws on, Gemini's first, then Claude and GPT's, and a model in neither last (AC-CHOOSE-02).
  expect(await page.evaluate<[string, string[]][]>(`[...document.querySelectorAll("[data-editor] .editor optgroup")].map(group => [group.label, [...group.querySelectorAll("option")].map(option => option.value)])`))
    .toEqual([["Gemini limits", ["gemini-hydrogen", "gemini-neon"]], ["Claude and GPT limits", ["claude-opus"]], ["Limits unknown", ["gpt-astra"]]]);
  // The run page's model choices carry the same places, from the same reading.
  expect(buildSnapshot(a.engine).agents.find(agent => agent.agentId === "antigravity")!.models!.map(model => [model.value, model.group]))
    .toEqual([["gemini-hydrogen", "gemini"], ["gemini-neon", "gemini"], ["claude-opus", "claude_gpt"], ["gpt-astra", "unknown"]]);
  // A model under Gemini limits reads its pair's usage; one under Limits unknown reads as unknown.
  const headline = `document.querySelector('[data-editor] .opt[data-agent="antigravity"] .ohead')?.innerText.trim()`;
  const pick = (value: string) => page.evaluate(`(() => { const select = document.querySelector("[data-editor] .editor select"); select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  expect(await page.evaluate<string>(headline)).toMatch(/^.+ \d+% used$/);
  await pick("gpt-astra");
  await page.waitFor(`${headline} === "Usage is unknown"`);
  await pick("gemini-neon");
  await page.waitFor(`/% used$/.test(${headline})`);
  expect(await held(page, "[data-editor]")).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
  await click(page, button("[data-editor]", "Done"));
  await settled(page, "Saved for every PRD on this computer");
  expect(defaults()?.rows?.standard?.fallbacks?.[1]).toEqual(NEON);
  expect((await sides(page, "standard"))[2]).toBe("Antigravity CLI · Gemini Neon · high");

  // Fallback 1: changing a row's Codex fallback to Antigravity CLI.
  await click(page, cell("Demanding", "Fallback 1"));
  await page.waitFor(`document.querySelector('[data-editor="demanding:fallback"]') !== null`);
  await click(page, `document.querySelector('[data-editor] .opt[data-agent="antigravity"]')`);
  await page.waitFor(`document.querySelector('[data-editor] .opt[data-agent="antigravity"]').getAttribute("aria-pressed") === "true"`);
  await click(page, button("[data-editor]", "Done"));
  await page.waitFor(`document.querySelector("[data-editor]") === null`);
  await settled(page, "Saved for every PRD on this computer");
  expect(defaults()?.rows?.demanding?.fallbacks).toEqual([NEON]);
  expect((await sides(page, "demanding"))[1]).toBe("Antigravity CLI · Gemini Neon · high");

  // Picking it for First choice, while it is Fallback 2, trades the two places in one save.
  await click(page, cell("Standard", "First choice"));
  await page.waitFor(`document.querySelector('[data-editor="standard:first"]') !== null`);
  await click(page, `document.querySelector('[data-editor] .opt[data-agent="antigravity"]')`);
  await page.waitFor(`document.querySelector('[data-editor] .opt[data-agent="antigravity"]').getAttribute("aria-pressed") === "true"`);
  expect(await held(page, "[data-editor]")).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
  await click(page, button("[data-editor]", "Done"));
  await page.waitFor(`document.querySelector("[data-editor]") === null`);
  await settled(page, "Saved for every PRD on this computer");
  expect(defaults()?.rows?.standard).toMatchObject({ first: NEON, fallbacks: [{ agentId: "codex" }, { agentId: "claude_code" }] });
  expect((await sides(page, "standard"))[0]).toBe("Antigravity CLI · Gemini Neon · high");

  // One model for everything: picking Antigravity CLI saves it, on the same start.
  await click(page, `document.querySelector('input[name="mode"][value="one_model"]')`);
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  await settled(page, "Saved for every PRD on this computer");
  await click(page, `document.querySelector('[data-one-model] .opt[data-agent="antigravity"]')`);
  await page.waitFor(`document.querySelector('[data-one-model] .opt[data-agent="antigravity"]').getAttribute("aria-pressed") === "true" && !document.querySelector('input[name="mode"]').disabled`);
  expect(defaults()).toMatchObject({ mode: "one_model", oneModel: NEON });
  expect(await held(page, "[data-one-model]")).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });

  // With Antigravity saved as the one model, the mode and the fallback setting still save: each carries the one model shown.
  await click(page, `document.querySelector('input[name="mode"][value="recommended"]')`);
  await page.waitFor(`document.querySelectorAll("[data-row]").length === 8 && !document.querySelector('input[name="mode"]').disabled`);
  expect(defaults()).toMatchObject({ mode: "recommended", oneModel: NEON });
  await click(page, `document.querySelector('input[name="fallback"][value="everything"]')`);
  await page.waitFor(`document.querySelector("[data-skipped]") !== null && !document.querySelector('input[name="mode"]').disabled`);
  expect(defaults()).toMatchObject({ mode: "recommended", oneModel: NEON, fallback: { use: "everything" } });

  // This PRD only: the same cell saves to the PRD's own settings, and every other PRD keeps the defaults.
  await click(page, `document.querySelector('[data-view="this_prd"]')`);
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && document.querySelectorAll("[data-row]").length === 8`);
  await click(page, add("mechanical", "Fallback 2"));
  await page.waitFor(`document.querySelector('[data-editor="mechanical:fallback2"] select') !== null`);
  await click(page, button("[data-editor]", "Done"));
  await page.waitFor(`document.querySelector("[data-editor]") === null && !document.querySelector('input[name="mode"]').disabled`);
  expect(await status(page)).toBe("Saved for this PRD only (Customer returns)");
  expect(savedAt(prdSettingsPath(a.h.stateDirectory))?.rows?.mechanical?.fallbacks?.[1]).toEqual(NEON);
  expect(defaults()?.rows?.mechanical).toBeUndefined();
  expect(page.problems).toEqual([]);
});

it("says which command to run wherever Antigravity CLI is signed out, saves nothing for it, and saves the held one model once the person signs in and refreshes (AC-READY-01, AC-CHOOSE-01)", async () => {
  const { a, page } = await opened("/model-defaults", { signedOut: true });
  const defaults = () => savedAt(modelDefaultsPath(a.h.env));
  const entry = `[data-accounts] [data-account="antigravity:"]`;

  // The Accounts entry reads the sentence once.
  expect(await text(page, `${entry} [data-no-account]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);

  // A cell's picker shows the sentence in place of models, and Done can't be pressed.
  await click(page, add("standard", "Fallback 2"));
  await page.waitFor(`document.querySelector('[data-editor="standard:fallback2"]') !== null`);
  expect(await text(page, "[data-editor] .problem")).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-editor] select").length`)).toBe(0);
  expect(await page.evaluate<boolean>(`${button("[data-editor]", "Done")}.disabled`)).toBe(true);
  await click(page, button("[data-editor]", "Cancel"));

  // The One model for everything picker holds the Antigravity pick, says the same, and saves nothing for it.
  await click(page, `document.querySelector('input[name="mode"][value="one_model"]')`);
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  await settled(page, "Saved for every PRD on this computer");
  await click(page, `document.querySelector('[data-one-model] .opt[data-agent="antigravity"]')`);
  await page.waitFor(`document.querySelector('[data-one-model] .opt[data-agent="antigravity"]').getAttribute("aria-pressed") === "true"`);
  expect(await text(page, "[data-one-model] .problem")).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-one-model] select").length`)).toBe(0);
  expect(defaults()).toEqual({ schemaVersion: 6, mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "high" } });

  // Signed in and refreshed: the models show, and the pick the page held is saved on Antigravity's start.
  a.agy.setFacts(a.facts({ models: MODELS }));
  await click(page, `document.querySelector("[data-accounts] [data-refresh]")`);
  await page.waitFor(`document.querySelector("[data-one-model] select") !== null`);
  await waitFor(() => (defaults()?.oneModel as { agentId?: string } | undefined)?.agentId === "antigravity");
  expect(defaults()).toMatchObject({ mode: "one_model", oneModel: NEON });
  expect(await held(page, "[data-one-model]")).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
  expect(page.problems).toEqual([]);
});

it("keeps Done unpressable in a row's Change while the row's own Antigravity choice is signed out (AC-READY-01)", async () => {
  const { a, page } = await opened("", { signedOut: true });
  // The run doesn't need Antigravity CLI yet: its one line on the Accounts card is the sentence, once.
  expect(await text(page, `[data-accounts] [data-account="antigravity:"] [data-no-account]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);

  // Every activity is set to Gemini Neon, as a choice saved before the sign-out would be.
  await runPrdOn(a.engine, GEMINI_NEON_HIGH);
  const row = `li[data-plan-row][data-phase="1"]`;
  await page.waitFor(`(document.querySelector(${JSON.stringify(`${row} [data-model-state]`)})?.innerText ?? "").includes("Antigravity CLI")`);
  await click(page, button(row, "Change"));
  await page.waitFor(`document.querySelector(${JSON.stringify(`${row} .editor`)}) !== null`);
  expect((await held(page, row)).agent).toBe("antigravity");
  expect(await text(page, `${row} .editor .problem`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  expect(await page.evaluate<number>(`document.querySelectorAll(${JSON.stringify(`${row} .editor select`)}).length`)).toBe(0);
  expect(await page.evaluate<boolean>(`${button(row, "Done")}.disabled`)).toBe(true);
  expect(page.problems).toEqual([]);
});

it("shows Antigravity CLI's own threshold with the other agents' at 95%, and saves a change to it alone (AC-LIMIT-03)", async () => {
  const { a, page } = await opened("/model-defaults");
  await page.evaluate(`(() => { document.querySelector('input[name="fallback"][value="threshold"]').click(); return true; })()`);
  await settled(page, "Saved for every PRD on this computer");
  await page.waitFor(`document.querySelector('[data-threshold-agent="antigravity"] input') !== null`);
  // Beside Claude Code's, under its own name, at 95% until the person changes it.
  const fields = () => page.evaluate<[string, string, string][]>(`[...document.querySelectorAll("[data-threshold-agent]")].map(one => [one.dataset.thresholdAgent, one.querySelector(".tname").textContent.trim(), one.querySelector("input").value])`);
  expect(await fields()).toEqual([["claude_code", "Claude Code", "95"], ["antigravity", "Antigravity CLI", "95"]]);
  await page.evaluate(`(() => { const input = document.querySelector('[data-threshold-agent="antigravity"] input'); input.focus(); input.value = "70"; input.dispatchEvent(new Event("input", { bubbles: true })); input.blur(); return true; })()`);
  await page.waitFor(`document.querySelector("[data-status]").innerText.trim() === "Saved for every PRD on this computer"`);
  await waitFor(() => (savedAt(modelDefaultsPath(a.h.env)) as { fallback?: { thresholds?: Record<string, number> } } | undefined)?.fallback?.thresholds?.antigravity === 70);
  // Only Antigravity CLI's threshold changed: the others stay at 95%.
  expect((savedAt(modelDefaultsPath(a.h.env)) as { fallback: { use: string; thresholds: Record<string, number> } }).fallback).toEqual({ use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95, antigravity: 70 } });
  expect(a.engine.fallbackThresholds).toMatchObject({ claude_code: 95, antigravity: 70 });
  expect(await fields()).toEqual([["claude_code", "Claude Code", "95"], ["antigravity", "Antigravity CLI", "70"]]);
  expect(page.problems).toEqual([]);
});
