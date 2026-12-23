// The saved settings as the pages show them in real Chrome against a real engine (Kiln Model
// Modes AC-WHEN-03, AC-MODE-02, AC-ROW-01; Kiln Accounts and Usage AC-MODELS-01 and AC-VIEW-04). The Model defaults
// page loads its settings after it mounts, so a server render never shows its table; real Chrome
// does. The settings come from a written file, as this phase reads them.
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { documentsFoundSnapshot } from "../test-support/sample-snapshots.js";
import { readFileSync } from "node:fs";
import { writePrdSettings, writeSettings } from "../test-support/model-choices.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { startLocalServer, type LocalServer } from "./local-server.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); await h?.cleanup(); chrome = undefined; server = undefined; h = undefined; });

async function opened(preflight = false) {
  h = await createHarness({ sessions: [], ...(preflight ? { preflight: true } : {}) });
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  await h.engine.refreshAgents();
  server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 1200 });
  await page.waitFor(`document.querySelectorAll("li[data-plan-row]").length > 0`);
  return { h, page };
}
const openModelDefaults = `([...document.querySelectorAll("a")].find(a => a.textContent.trim() === "Change models")).click()`;
const modelsCard = `document.querySelector("[data-models-card]").innerText.replace(/\\s+/g, " ")`;
const headers = `[...document.querySelectorAll('.head [role="columnheader"]')].map(header => header.innerText.replace(/\\s+/g, " ").trim())`;

it("marks the First choice column as skipped and the Fallback column as in use while the saved setting uses the fallback for everything, and shows each row's fallback in the plan (AC-WHEN-03)", async () => {
  const { h, page } = await opened();
  // Before the setting: plain column headings, and each phase on its first choice.
  await page.evaluate(openModelDefaults);
  await page.waitFor(`document.querySelectorAll("[data-row]").length === 8`);
  expect(await page.evaluate<string[]>(headers)).toEqual(["Work", "First choice", "Fallback 1", "Fallback 2"]);
  const fallbackSetting = () => page.evaluate<string>(`document.querySelector('input[name="fallback"]:checked').value`);
  expect(await fallbackSetting()).toBe("never");

  // Saved to the file from elsewhere; the running Kiln reads the file's revision and the open page reads it again.
  writeSettings(h.env, { fallback: { use: "everything" } });
  await page.waitFor(`document.querySelector("[data-skipped]") !== null`);
  expect(await page.evaluate<string[]>(headers)).toEqual(["Work", "First choice Skipped for now", "Fallback 1 Used for everything", "Fallback 2"]);
  expect(await fallbackSetting()).toBe("everything");
  // The Preflight and Pull request rows are on the page with the others (Kiln Preflight and Pull Request Models AC-SPLIT-01).
  expect(await page.evaluate<string>(`document.querySelector('[data-row="preflight"]').innerText.replace(/\\s+/g, " ")`)).toContain("Preflight The check before the first phase. Claude Code Opus · medium Codex GPT Sol · medium");
  expect(await page.evaluate<string>(`document.querySelector('[data-row="pull_request"]').innerText.replace(/\\s+/g, " ")`)).toContain("Pull request The pull request session at the end, and the merge and push sessions after it. Claude Code Opus · high Codex GPT Sol · high");

  // Back on the PRD's page, every row that hasn't started shows its fallback, tagged.
  await page.evaluate(`document.querySelector("a.back").click()`);
  await page.waitFor(`document.querySelector('li[data-plan-row][data-phase="1"] [data-fallback]') !== null`);
  const phase = await page.evaluate<string>(`document.querySelector('li[data-plan-row][data-phase="1"]').innerText.replace(/\\s+/g, " ")`);
  expect(phase).toContain("Codex · GPT Sol · high Fallback");
  // The row's model is the fallback; its first choice is listed below it as skipped, with why (Kiln Home Status and Navigation AC-BILL-05).
  expect(await page.evaluate<string>(`document.querySelector('li[data-plan-row][data-phase="1"] [data-model-state]').innerText`)).not.toContain("Claude Code");
  expect(phase).toContain("First choice Claude Code · Opus 5.5 · medium · Skipped. The fallback is used for everything.");
  // The Models card says how models are picked and that every phase runs on its fallback (Kiln Accounts and Usage AC-MODELS-01).
  expect(await page.evaluate<string>(modelsCard)).toContain("Using Model for each kind of work Fallbacks Always Every phase runs on its fallback for now.");
  expect(page.problems).toEqual([]);
});

it("says one model runs everything, on the plan's rows, the model lines and the Model defaults page (AC-MODE-02)", async () => {
  const { h, page } = await opened();
  writeSettings(h.env, { mode: "one_model", fallback: { use: "everything" } });
  await page.waitFor(`document.querySelector('[data-models-mode="one_model"]') !== null`);
  // The Models card names One model for everything with its agent, model and effort, and has no control but its link (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-02).
  expect(await page.evaluate<string>(modelsCard)).toContain("Using One model for everything Claude Code · Opus 5.5 · high Fallbacks Not used One model has no fallback.");
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-models-card] input, [data-models-card] select, [data-models-card] button").length`)).toBe(0);
  // Every phase shows the one model, with no Fallback tag: one model has no fallback (AC-MODE-03).
  for (const id of ["1", "2b", "3"]) {
    const row = await page.evaluate<string>(`document.querySelector('li[data-plan-row][data-phase="${id}"]').innerText.replace(/\\s+/g, " ")`);
    expect(row, id).toContain("Claude Code · Opus 5.5 · high");
    expect(row, id).not.toContain("Fallback");
  }
  // The card has no Audits line.
  expect(await page.evaluate<string>(modelsCard)).not.toContain("Audits");
  await page.evaluate(openModelDefaults);
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  // One model for everything is selected and shows its agent, model and effort; the tier table and the fallback setting show only under the other choice (AC-MODE-01).
  expect(await page.evaluate<string>(`document.querySelector('input[name="mode"]:checked').value`)).toBe("one_model");
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-one-model] select")].map(select => select.selectedOptions[0].textContent.trim())`)).toEqual(["Opus, latest (Opus 5.5)", "High"]);
  expect(await page.evaluate<string>(`document.querySelector('[data-one-model] [data-agent][aria-pressed="true"]').dataset.agent`)).toBe("claude_code");
  expect(await page.evaluate<number>(`document.querySelectorAll('[data-row], input[name="fallback"]').length`)).toBe(0);
  // One model has no fallback: at a usage limit a run waits (AC-MODE-03).
  expect(await page.evaluate<string>(`document.querySelector("[data-one-model]").innerText`)).toContain("At a usage limit a run waits and picks up again.");
  expect(page.problems).toEqual([]);
});

it("changes this PRD's Preflight choice from the Preflight row's Change, reaching only the preflight, and undoes it with Use the default (Kiln Preflight and Pull Request Models AC-SPLIT-01)", async () => {
  const { h, page } = await opened(true);
  const row = `li[data-plan-row="planned-preflight"]`;
  const words = () => page.evaluate<string>(`document.querySelector(${JSON.stringify(row)}).innerText.replace(/\\s+/g, " ")`);
  await page.waitFor(`document.querySelector(${JSON.stringify(row)}) !== null && [...document.querySelectorAll(${JSON.stringify(`${row} button`)})].some(b => b.textContent.trim() === "Change")`);
  // The row shows its own row's choice, lighter than the audits'.
  expect(await words()).toContain("Claude Code · Opus 5.5 · medium");
  await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${row} button`)})].find(b => b.textContent.trim() === "Change").click()`);
  await page.waitFor(`document.querySelectorAll(${JSON.stringify(`${row} select`)}).length === 2`);
  const pick = (index: number, value: string) => page.evaluate(`(() => { const select = document.querySelectorAll(${JSON.stringify(`${row} select`)})[${index}]; select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  await pick(0, "sonnet");
  await pick(1, "low");
  await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${row} button`)})].find(b => b.textContent.trim() === "Done").click()`);
  // The press reached the PRD's Preflight entry, not a phase's, the Audits entry or the Pull request entry.
  await waitFor(() => JSON.stringify(h.engine.record.settings.modelChoices.preflight) === JSON.stringify({ agentId: "claude_code", model: "sonnet", effort: "low" }));
  expect(h.engine.record.settings.modelChoices).toEqual({ phases: {}, preflight: { agentId: "claude_code", model: "sonnet", effort: "low" } });
  await page.waitFor(`document.querySelector(${JSON.stringify(row)}).textContent.includes("Changed by you")`);
  expect(await words()).toMatch(/Claude Code · Sonnet 5\.5 · low\s*Changed by you · Use the default/);
  // It never reaches the pull request session, which keeps the Pull request row's choice, or the audits.
  expect(h.engine.notStartedChoice("pr")).toMatchObject({ model: "opus", effort: "high", from: "model_defaults", row: "pull_request" });
  expect(h.engine.notStartedChoice("audit-planned")).toMatchObject({ model: "opus", effort: "high", from: "model_defaults" });
  await page.waitFor(`[...document.querySelectorAll(${JSON.stringify(`${row} button`)})].some(b => b.textContent.trim() === "Use the default" && !b.disabled)`);
  await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${row} button`)})].find(b => b.textContent.trim() === "Use the default").click()`);
  await waitFor(() => h.engine.record.settings.modelChoices.preflight === "default");
  await page.waitFor(`!document.querySelector(${JSON.stringify(row)}).textContent.includes("Changed by you")`);
  expect(await words()).toContain("Claude Code · Opus 5.5 · medium");
  expect(page.problems).toEqual([]);
});

it("restores Kiln's defaults for every PRD once confirmed, from a PRD with its own settings, which it keeps (Kiln Accounts and Usage AC-VIEW-04)", async () => {
  const { h, page } = await opened();
  // The PRD has its own settings, and Model defaults hold a setting to restore.
  const own = writePrdSettings(h.stateDirectory, { fallback: { use: "everything" } });
  const defaults = writeSettings(h.env, { mode: "one_model" });
  await page.waitFor(`document.querySelector("[data-own-settings]") !== null`);
  await page.evaluate(openModelDefaults);
  // Opened from a PRD with its own settings, the page shows them, and Restore isn't offered for one PRD.
  await page.waitFor(`document.querySelector('[data-view="this_prd"][aria-checked="true"]') !== null && document.querySelectorAll("[data-row]").length === 8`);
  const button = (name: string) => `[...document.querySelectorAll("button")].filter(b => b.textContent.trim() === ${JSON.stringify(name)})`;
  expect(await page.evaluate<number>(`${button("Restore Kiln's defaults")}.length`)).toBe(0);
  await page.evaluate(`document.querySelector('[data-view="every_prd"]').click()`);
  await page.waitFor(`document.querySelector("[data-one-model]") !== null && ${button("Restore Kiln's defaults")}.length === 1`);
  // Pressing it asks first and writes nothing; Cancel leaves the file as it was.
  const before = readFileSync(defaults, "utf8");
  await page.evaluate(`${button("Restore Kiln's defaults")}[0].click()`);
  await page.waitFor(`document.querySelector("[data-restore-confirm]") !== null`);
  expect(await page.evaluate<string>(`document.querySelector("[data-restore-confirm]").innerText.replace(/\\s+/g, " ")`)).toContain("A PRD with its own settings keeps them.");
  expect(readFileSync(defaults, "utf8")).toBe(before);
  await page.evaluate(`[...document.querySelectorAll("[data-restore-confirm] button")].find(b => b.textContent.trim() === "Cancel").click()`);
  await page.waitFor(`document.querySelector("[data-restore-confirm]") === null`);
  expect(readFileSync(defaults, "utf8")).toBe(before);
  // Confirmed, it applies at once: Model defaults go back to Kiln's choices and the PRD's own settings stay.
  await page.evaluate(`${button("Restore Kiln's defaults")}[0].click()`);
  await page.waitFor(`document.querySelector("[data-restore-confirm]") !== null`);
  await page.evaluate(`[...document.querySelectorAll("[data-restore-confirm] button")].find(b => b.textContent.trim() === "Restore Kiln's defaults").click()`);
  await page.waitFor(`document.querySelector("[data-status]").textContent.includes("Saved for every PRD on this computer") && document.querySelectorAll("[data-row]").length === 8`);
  expect(JSON.parse(readFileSync(defaults, "utf8"))).toEqual({ schemaVersion: 6 });
  expect(JSON.parse(readFileSync(own, "utf8"))).toMatchObject({ fallback: { use: "everything" } });
  expect(h.engine.notStartedChoice("3")).toMatchObject({ ownSettings: true });
  expect(page.problems).toEqual([]);
});
