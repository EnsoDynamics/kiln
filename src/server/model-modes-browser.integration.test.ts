// How models are picked and when a fallback is used, as the pages show them in real Chrome against
// a real engine and real settings files (Kiln Model Modes AC-WHEN-03, AC-MODE-02, AC-ROW-01; Kiln
// Accounts and Usage AC-VIEW-04; Kiln Follow Your Run UI AC-MODELS-01, AC-PLAN-02). Model defaults
// loads its settings after it mounts, so a server render never shows its table; real Chrome does.
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import type { BrowserPage } from "../test-support/headless-chrome.js";
import { writePrdSettings, writeSettings } from "../test-support/model-choices.js";
import { choices, editor, FALLBACK, inForce, MODE, ONE, openModels, pick, pressText, words, type ModelsPages } from "../test-support/models-table-page.js";

let h: Harness | undefined;
let pages: ModelsPages | undefined;
afterEach(async () => { await pages?.close(); await h?.cleanup(); pages = undefined; h = undefined; });

async function opened(path: string, preflight = false) {
  h = await createHarness({ sessions: [], ...(preflight ? { preflight: true } : {}) });
  pages = await openModels(h, path);
  return { h, ...pages };
}
const headings = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll(".head .column")].map(heading => heading.innerText.replace(/\\s+/g, " ").trim())`);
const onRow = (page: BrowserPage, row: string) => words(page, `li[data-plan-row]${row} [data-model-state]`);

it("marks the first choices as skipped while Always is saved, and shows each row's fallback in the plan (AC-WHEN-03, AC-PLAN-02)", async () => {
  const { h, page, open } = await opened("/model-defaults");
  expect(await headings(page)).toEqual(["First choice", "Fallback 1", "Fallback 2"]);
  expect(await inForce(page, FALLBACK)).toBe("never");
  const plan = await open("?tab=plan");
  expect(await onRow(plan, '[data-phase="1"]')).toBe("Opus 5.5 · medium Claude Code");

  // Saved to the file from elsewhere; the running Kiln reads it and both open pages follow.
  writeSettings(h.env, { fallback: { use: "everything" } });
  await page.waitFor(`document.querySelector(".head").innerText.includes("Skipped for now")`);
  expect(await headings(page)).toEqual(["First choice Skipped for now", "Fallback 1", "Fallback 2"]);
  expect(await inForce(page, FALLBACK)).toBe("everything");
  // The two rows of their own are on the page with the others (Kiln Preflight and Pull Request Models AC-SPLIT-01).
  expect(await choices(page, "preflight")).toEqual(["Claude Code · Opus 5.5 · medium", "Codex · GPT Sol · medium"]);
  expect(await choices(page, "pull_request")).toEqual(["Claude Code · Opus 5.5 · high", "Codex · GPT Sol · high"]);

  // Every row that hasn't started shows the fallback it would start on, tagged, and none of its other choices.
  await plan.waitFor(`document.querySelector('li[data-plan-row][data-phase="1"] [data-fallback]') !== null`);
  expect(await onRow(plan, '[data-phase="1"]')).toMatch(/^GPT Sol · high Codex .*Fallback/);
  expect(await words(plan, 'li[data-plan-row][data-phase="1"]')).not.toMatch(/Claude Code|Skipped|Will run on/);
  expect(page.problems).toEqual([]);
  expect(plan.problems).toEqual([]);
});

it("says one model runs everything, on the plan's rows, the Models tab and Model defaults (AC-MODE-01, AC-MODE-02, AC-MODE-03)", async () => {
  const { h, page, open } = await opened("?tab=plan");
  writeSettings(h.env, { mode: "one_model", fallback: { use: "everything" } });
  await page.waitFor(`document.querySelector('li[data-plan-row][data-phase="3"] [data-model-state]').innerText.includes("Opus 5.5 · high")`);
  // Every phase shows the one model, with no Fallback tag: one model has no fallback.
  for (const id of ["1", "2b", "3"]) expect(await onRow(page, `[data-phase="${id}"]`), id).toBe("Opus 5.5 · high Claude Code");
  for (const path of ["?tab=models", "/model-defaults"]) {
    const shown = await open(path);
    await shown.waitFor(`document.querySelector("${ONE} [data-model-editor]") !== null`);
    expect(await inForce(shown, MODE), path).toBe("one_model");
    expect(await editor(shown, `${ONE} [data-model-editor]`), path).toMatchObject({ title: "One model for everything", providers: [{ name: "Claude Code", on: true }], model: "opus", effort: "high" });
    // The rows a person could still change give way to it, and so does when to use a fallback.
    expect(await shown.evaluate<number>(`document.querySelectorAll('[data-row] button:not(:disabled), ${FALLBACK}').length`), path).toBe(0);
    expect(await words(shown, `${ONE} .note`), path).toContain(path === "/model-defaults" ? "At a usage limit each PRD does what its Settings tab says." : "At a usage limit Kiln waits for the reset, then carries on.");
    expect(shown.problems).toEqual([]);
  }
  expect(page.problems).toEqual([]);
});

it("changes this PRD's Preflight choice from its row's Change, reaching only the preflight, and gives it up in the same editor (Kiln Preflight and Pull Request Models AC-SPLIT-01; AC-PLAN-02)", async () => {
  const { h, page } = await opened("?tab=plan", true);
  const row = `li[data-plan-row="planned-preflight"]`;
  const beneath = `${row} [data-model-editor]`;
  const preflight = () => h.engine.record.settings.modelChoices.preflight as { model?: string } | "default" | undefined;
  // The row shows its own row's choice, lighter than the audits'.
  expect(await words(page, `${row} [data-model-state]`)).toBe("Opus 5.5 · medium Claude Code");
  await pressText(page, "Change", row);
  await pick(page, beneath, "sonnet");
  await waitFor(() => (preflight() as { model?: string } | undefined)?.model === "sonnet");
  await pick(page, beneath, "low");
  // The press reached the PRD's Preflight entry, not a phase's, the Audits entry or the Pull request entry.
  await waitFor(() => JSON.stringify(h.engine.record.settings.modelChoices) === JSON.stringify({ phases: {}, preflight: { agentId: "claude_code", model: "sonnet", effort: "low" } }));
  await page.waitFor(`/^Sonnet 5\\.5 · low\\s*Claude Code\\s*Changed by you/.test(document.querySelector(${JSON.stringify(`${row} [data-model-state]`)}).innerText)`);
  // It never reaches the pull request session, which keeps the Final pull request row's choice, or the audits.
  expect(h.engine.notStartedChoice("pr")).toMatchObject({ model: "opus", effort: "high", from: "model_defaults", row: "pull_request" });
  expect(h.engine.notStartedChoice("audit-planned")).toMatchObject({ model: "opus", effort: "high", from: "model_defaults" });
  await pressText(page, "Use the model from the Models tab", beneath);
  await waitFor(() => preflight() === "default");
  await page.waitFor(`!document.querySelector(${JSON.stringify(row)}).textContent.includes("Changed by you")`);
  expect(await words(page, `${row} [data-model-state]`)).toBe("Opus 5.5 · medium Claude Code");
  expect(page.problems).toEqual([]);
});

it("restores Kiln's defaults once confirmed, and leaves a PRD with choices of its own as it was (AC-VIEW-04, AC-MODELS-06)", async () => {
  h = await createHarness({ sessions: [] });
  writePrdSettings(h.stateDirectory, { fallback: { use: "everything" } });
  const file = writeSettings(h.env, { mode: "one_model", fallback: { use: "threshold", thresholds: { cursor: 80 } } });
  pages = await openModels(h, "/model-defaults");
  const { page, defaults, own, json } = pages;
  expect(file).toBe(defaults);
  // Opened from a PRD with choices of its own, the page still shows the person's defaults.
  expect(await inForce(page, MODE)).toBe("one_model");
  expect(await words(page, "[data-scope-line]")).toContain("Customer returns has choices of its own and keeps them.");
  // Pressing it asks first and writes nothing; Cancel leaves the file as it was.
  const before = readFileSync(defaults, "utf8");
  await pressText(page, "Restore Kiln’s defaults");
  await page.waitFor(`document.querySelector("[data-restore-confirm]") !== null`);
  expect(await words(page, "[data-restore-confirm]")).toBe("Restore Kiln’s defaults? Every row, how models are picked, when a fallback is used and each provider’s percentage go back to Kiln’s choices, for every PRD that follows your defaults. A PRD with choices of its own keeps them. Restore Kiln’s defaults Cancel");
  await pressText(page, "Cancel", "[data-restore-confirm]");
  await page.waitFor(`document.querySelector("[data-restore-confirm]") === null`);
  expect(readFileSync(defaults, "utf8")).toBe(before);
  // Confirmed, Model defaults go back to Kiln's choices and the PRD's own choices stay.
  await pressText(page, "Restore Kiln’s defaults");
  await pressText(page, "Restore Kiln’s defaults", "[data-restore-confirm]");
  await page.waitFor(`document.querySelectorAll("[data-row]").length === 8`);
  expect(json(defaults)).toEqual({ schemaVersion: 6 });
  expect(await inForce(page, FALLBACK)).toBe("never");
  expect(json(own)).toMatchObject({ fallback: { use: "everything" } });
  expect(h.engine.notStartedChoice("3")).toMatchObject({ ownSettings: true });
  expect(page.problems).toEqual([]);
});
