// Antigravity CLI on Model defaults, the Models tab and in a row's Change, in real Chrome against a
// real engine with the stand-in `agy` beside Claude Code (Kiln Antigravity CLI AC-CHOOSE-01,
// AC-CHOOSE-02, AC-CHOOSE-04, AC-READY-01, AC-LIMIT-03; Kiln Follow Your Run UI AC-MODELS-03). The
// page loads its settings after it mounts and saves each pick as it is made, so only real Chrome
// shows a cell filled, the one model's pick and the mode and fallback saves that carry an
// Antigravity choice. The settings files are read back from disk after each save.
import { existsSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { antigravityHarness, GEMINI_NEON_HIGH, type AntigravityHarness } from "../test-support/antigravity-engine.js";
import { waitFor } from "../test-support/engine-harness.js";
import { runPrdOn } from "../test-support/model-choices.js";
import { cell, choices, editor, FALLBACK, inForce, marks, MODE, ONE, openCell, openModels, pick, press, pressText, refresh, typeMark, words, type ModelsPages } from "../test-support/models-table-page.js";

let a: AntigravityHarness | undefined;
let pages: ModelsPages | undefined;
afterEach(async () => { await pages?.close(); await a?.h.cleanup(); pages = undefined; a = undefined; });

// GPT Astra is in neither usage group the stand-in reports, so it is listed last, under Limits unknown (AC-CHOOSE-02).
// Gemini Hydrogen is listed first, so a start on Gemini Neon is the rule's and not the list's first model (AC-CHOOSE-04).
const MODELS = "gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)\ngemini-4-neon-low\tGemini 4 Neon (Low)\ngemini-4-neon-high\tGemini 4 Neon (High)\ngpt-6-astra-high\tGPT 6 Astra (High)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\n";
const NEON = { agentId: "antigravity", family: "gemini-neon", effort: "high" };

/** A real engine with Claude Code and the stand-in `agy` installed, and its pages in Chrome. */
async function opened(path: string, facts: Parameters<typeof antigravityHarness>[1] = {}) {
  a = await antigravityHarness([], { models: MODELS, ...facts }, { choose: false });
  pages = await openModels({ ...a.h, engine: a.engine }, path);
  await waitFor(() => !a!.engine.readers.antigravity.state.pending && !a!.engine.readers.claude_code.state.pending);
  return { a, ...pages };
}

it("saves Antigravity CLI as a fallback, a first choice and the one model, for every PRD and for one, and carries it through the mode and fallback saves (AC-CHOOSE-01, AC-CHOOSE-02, AC-CHOOSE-04, AC-MODELS-03)", async () => {
  const { a, page, defaults, own, json, open } = await opened("/model-defaults");
  // An empty place fills with Antigravity CLI, the one installed provider the row doesn't use, on Gemini Neon at high.
  const standard = await openCell(page, "standard", 2);
  await waitFor(() => existsSync(defaults));
  expect(json(defaults).rows.standard.fallbacks[1]).toEqual(NEON);
  expect(await editor(page, standard)).toMatchObject({ providers: [{ name: "Claude Code", disabled: true }, { name: "Antigravity CLI", on: true }], model: "gemini-neon", effort: "high" });
  // The models are listed under the pair of limits each draws on, Gemini's first, then Claude and GPT's, and a model in neither last (AC-CHOOSE-02).
  expect(await page.evaluate<[string, string[]][]>(`[...document.querySelectorAll('${standard} [role="group"][aria-label^="Model, "]')].map(group => [group.getAttribute("aria-label").slice(7), [...group.querySelectorAll("[data-value]")].map(one => one.dataset.value)])`))
    .toEqual([["Gemini limits", ["gemini-hydrogen", "gemini-neon"]], ["Claude and GPT limits", ["claude-opus"]], ["Limits unknown", ["gpt-astra"]]]);
  // The run page's model choices carry the same places, from the same reading.
  expect(buildSnapshot(a.engine).agents.find(agent => agent.agentId === "antigravity")!.models!.map(model => [model.value, model.group]))
    .toEqual([["gemini-hydrogen", "gemini"], ["gemini-neon", "gemini"], ["claude-opus", "claude_gpt"], ["gpt-astra", "unknown"]]);
  // A model under Gemini limits reads its pair's usage; one under Limits unknown reads as unknown.
  const headline = `document.querySelector('${standard} [data-value="antigravity"] small')?.textContent.trim()`;
  expect(await page.evaluate<string>(headline)).toMatch(/^.+ \d+% used$/);
  await pick(page, standard, "gpt-astra");
  await page.waitFor(`${headline} === "Usage is unknown"`);
  await pick(page, standard, "gemini-neon");
  await page.waitFor(`/% used$/.test(${headline})`);
  await waitFor(() => json(defaults).rows.standard.fallbacks[1]?.family === "gemini-neon");
  expect((await choices(page, "standard"))[2]).toMatch(/^Antigravity CLI · Gemini 4 Neon · high$/);

  // In place of a row's Codex fallback, on the same start.
  const demanding = await openCell(page, "demanding", 1);
  await pick(page, demanding, "antigravity");
  await waitFor(() => json(defaults).rows.demanding !== undefined);
  expect(json(defaults).rows.demanding.fallbacks).toEqual([NEON]);

  // As a first choice, once it holds no other place in the row.
  await openCell(page, "demanding", 1);
  await pressText(page, "Remove this fallback", demanding);
  await openCell(page, "demanding", 0);
  await pick(page, demanding, "antigravity");
  await waitFor(() => json(defaults).rows.demanding.first?.agentId === "antigravity");
  expect(json(defaults).rows.demanding).toEqual({ first: NEON, fallbacks: [] });

  // One for everything: picking Antigravity CLI saves it, on the same start.
  await pick(page, MODE, "one_model");
  await waitFor(() => json(defaults).mode === "one_model");
  await pick(page, ONE, "antigravity");
  await waitFor(() => json(defaults).oneModel?.agentId === "antigravity");
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: NEON });
  // With Antigravity saved as the one model, the mode and the fallback setting still save, and keep it.
  await pick(page, MODE, "recommended");
  await waitFor(() => json(defaults).mode === "recommended");
  await pick(page, FALLBACK, "everything");
  await waitFor(() => json(defaults).fallback?.use === "everything");
  expect(json(defaults)).toMatchObject({ mode: "recommended", oneModel: NEON, fallback: { use: "everything" } });

  // On a PRD's Models tab the same place saves to that PRD's own choices, and every other PRD keeps the defaults.
  const tab = await open("?tab=models");
  await openCell(tab, "mechanical", 2);
  await waitFor(() => existsSync(own));
  expect(json(own).rows.mechanical.fallbacks[1]).toEqual(NEON);
  expect(json(defaults).rows.mechanical).toBeUndefined();
  expect(page.problems).toEqual([]);
  expect(tab.problems).toEqual([]);
});

it("says which command to run wherever Antigravity CLI is signed out, saves nothing for it, and saves the held pick once the person signs in and refreshes (AC-READY-01, AC-CHOOSE-01)", async () => {
  const { a, page, defaults, json } = await opened("/model-defaults", { signedOut: true });
  // The Accounts entry reads the sentence once.
  expect(await words(page, `[data-accounts] [data-account="antigravity:"] [data-no-account]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);

  // A cell's editor shows the sentence in place of models, and nothing is saved.
  const standard = await openCell(page, "standard", 2);
  expect(await words(page, `${standard} [role="status"]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  expect((await editor(page, standard)).models).toEqual([]);
  await pressText(page, "Done", standard);
  await page.waitFor(`document.querySelector('${cell("standard", 2)}').classList.contains("add")`);
  expect(existsSync(defaults)).toBe(false);

  // One for everything holds the Antigravity pick, says the same, and saves nothing for it.
  await pick(page, MODE, "one_model");
  await waitFor(() => existsSync(defaults));
  const saved = json(defaults);
  await pick(page, ONE, "antigravity");
  expect(await words(page, `${ONE} [role="status"]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  expect((await editor(page, `${ONE} [data-model-editor]`)).models).toEqual([]);
  expect(json(defaults)).toEqual(saved);
  expect(saved).toMatchObject({ schemaVersion: 6, mode: "one_model" });

  // Signed in and refreshed: the models show, and the pick the page held is saved on Antigravity's start.
  a.agy.setFacts(a.facts({ models: MODELS }));
  await refresh(page);
  await waitFor(() => json(defaults).oneModel?.agentId === "antigravity");
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: NEON });
  expect(await editor(page, `${ONE} [data-model-editor]`)).toMatchObject({ model: "gemini-neon", effort: "high" });
  expect(page.problems).toEqual([]);
});

it("offers nothing to pick in a row's Change while the row's own Antigravity choice is signed out (AC-READY-01)", async () => {
  const { a, page } = await opened("?tab=plan", { signedOut: true });
  // The run doesn't need Antigravity CLI yet, so its account waits behind Show every limit (Kiln Follow Your Run UI
  // AC-ACCOUNTS-01); its one line there is the sentence, once.
  await pressText(page, "Show every limit", "[data-accounts]");
  expect(await words(page, `[data-accounts] [data-account="antigravity:"] [data-no-account]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);

  // Every activity is set to Gemini Neon, as a choice saved before the sign-out would be.
  await runPrdOn(a.engine, GEMINI_NEON_HIGH);
  const row = `li[data-plan-row][data-phase="1"]`;
  const beneath = `${row} [data-model-editor]`;
  await page.waitFor(`(document.querySelector(${JSON.stringify(`${row} [data-model-state]`)})?.innerText ?? "").includes("Antigravity CLI")`);
  await pressText(page, "Change", row);
  await page.waitFor(`document.querySelector(${JSON.stringify(beneath)}) !== null`);
  expect(await words(page, `${beneath} [role="status"]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  const shown = await editor(page, beneath);
  expect(shown.providers.find(one => one.on)?.name).toBe("Antigravity CLI");
  expect([shown.models, shown.efforts]).toEqual([[], 0]);

  // Picked again after another provider it is held, and saved on its start once the person signs in and refreshes (Kiln Follow Your Run UI AC-MODELS-03).
  const model = () => buildSnapshot(a.engine).phases.find(phase => phase.id === "1")!.model!.choice!;
  await pick(page, beneath, "claude_code");
  await waitFor(() => model().agent === "Claude Code");
  await pick(page, beneath, "antigravity");
  expect(await words(page, `${beneath} [role="status"]`)).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  expect(model().agent).toBe("Claude Code");
  a.agy.setFacts(a.facts({ models: MODELS }));
  await refresh(page);
  await waitFor(() => model().agent === "Antigravity CLI");
  expect(await editor(page, beneath)).toMatchObject({ model: "gemini-neon", effort: "high" });
  expect(page.problems).toEqual([]);
});

it("shows Antigravity CLI's own percentage once the table names it, at 95% until changed, and saves a change to it alone (AC-LIMIT-03, AC-MODELS-01)", async () => {
  const { a, page, defaults, json } = await opened("/model-defaults");
  await pick(page, FALLBACK, "threshold");
  await page.waitFor(`document.querySelectorAll("[data-mark]").length === 2`);
  expect((await marks(page)).map(one => [one.agent, one.value])).toEqual([["claude_code", "95"], ["codex", "95"]]);
  await press(page, cell("standard", 2));
  await page.waitFor(`document.querySelector('[data-mark="antigravity"] input') !== null`);
  expect(await words(page, '[data-mark="antigravity"] label')).toBe("Antigravity CLI at %");
  expect((await marks(page)).map(one => [one.agent, one.value])).toEqual([["claude_code", "95"], ["codex", "95"], ["antigravity", "95"]]);
  await typeMark(page, "antigravity", "70", "leave");
  await waitFor(() => json(defaults).fallback?.thresholds?.antigravity === 70);
  // Only Antigravity CLI's changed: the others stay at 95%.
  expect(json(defaults).fallback).toEqual({ use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95, antigravity: 70 } });
  expect(a.engine.fallbackThresholds).toMatchObject({ claude_code: 95, antigravity: 70 });
  expect(await inForce(page, FALLBACK)).toBe("threshold");
  expect(page.problems).toEqual([]);
});
