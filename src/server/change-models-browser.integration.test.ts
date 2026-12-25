// Changing models in real Chrome against a real engine (Kiln Follow Your Run UI AC-PLAN-02,
// AC-MODELS-06; Kiln Phase Model Tiers AC-PICK-03, AC-TIER-02), from the built view under Kiln's
// Content Security Policy: a phase's Change opens the Models tab's editor beneath its row, saves
// each pick and gives the choice up again; Open Model defaults on the Models tab leads to the
// person's defaults, whose changes save at once and whose way back returns to that tab; and a
// requirements stage's choice can be saved for its skill on every PRD.
import { existsSync, readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { documentsFoundSnapshot, pausedSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { choices, editor, FALLBACK, openCell, openModels, pick, press, pressText, words, type ModelsPages } from "../test-support/models-table-page.js";
import { openTab } from "../test-support/prd-page.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { startLocalServer, type LocalServer } from "./local-server.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import type { TierView } from "../engine/activity-models.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
let pages: ModelsPages | undefined;
afterEach(async () => { await pages?.close(); await chrome?.close(); await server?.close(); await h?.cleanup(); pages = undefined; chrome = undefined; server = undefined; h = undefined; });

const hasButton = (scope: string, label: string) => `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].some(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.matches(":disabled"))`;

it("changes a phase on its row of the plan and gives the choice up there, then changes Model defaults on its own page and comes back to the Models tab (AC-PLAN-02, AC-MODELS-06)", async () => {
  h = await createHarness({ sessions: [] });
  pages = await openModels(h, "?tab=plan");
  const { page, defaults, json } = pages;
  const phase3 = `li[data-plan-row][data-phase="3"]`;
  const phases = () => h!.engine.record.settings.modelChoices.phases["3"];

  // Phase 3's Change opens the Models tab's editor beneath the row: Haiku, then low, each saved as it is picked.
  await pressText(page, "Change", phase3);
  const beneath = `${phase3} [data-model-editor]`;
  await page.waitFor(`document.querySelector('${beneath}') !== null`);
  expect((await editor(page, beneath)).providers).toEqual([{ name: "Claude Code", on: true, notes: [expect.stringMatching(/^Weekly \d+% used$/)], disabled: false }]);
  await pick(page, beneath, "haiku");
  await waitFor(() => (phases() as { model?: string } | undefined)?.model === "haiku");
  await pick(page, beneath, "low");
  await waitFor(() => JSON.stringify(phases()) === JSON.stringify({ agentId: "claude_code", model: "haiku", effort: "low" }));
  await pressText(page, "Done", beneath);
  await page.waitFor(`document.querySelector('${beneath}') === null && /^Haiku 5\\.5 · low\\s*Claude Code\\s*Changed by you/.test(document.querySelector('${phase3} [data-model-state]').innerText)`);
  // It is this row's alone: the Models tab still has nothing that differs from the defaults.
  expect(h.engine.record.settings.modelChoices).toEqual({ phases: { 3: { agentId: "claude_code", model: "haiku", effort: "low" } } });
  await openTab(page, "models");
  expect(await words(page, "[data-models-tab] [data-tab-line]")).toMatch(/^These are your defaults\./);
  // Nor does the start card count it.
  const kept = await words(page, "#start-card [data-kept=models]");
  expect(kept).toContain("Your defaults for each kind of work");
  expect(kept).not.toContain("for this PRD");

  // Use the model from the Models tab, in the same editor, returns it to its tier's choice.
  await openTab(page, "plan");
  await pressText(page, "Change", phase3);
  await pressText(page, "Use the model from the Models tab", beneath);
  await waitFor(() => phases() === "default");
  await page.waitFor(`document.querySelector('${beneath}') === null && !document.querySelector('${phase3}').textContent.includes("Changed by you")`);

  // The audits and the merge can be changed before a run starts too, each showing its row of the Models tab.
  expect(await words(page, 'li[data-plan-row="planned-delivery-audit"] [data-model-state]')).toMatch(/^Opus 5\.5 · high Claude Code/);
  expect(await words(page, 'li[data-plan-row="planned-test-audit"] [data-model-state]')).toMatch(/^Opus 5\.5 · high Claude Code/);
  expect(await page.evaluate<boolean>(hasButton('li[data-plan-row="planned-delivery-audit"]', "Change"))).toBe(true);

  // Open Model defaults on the Models tab leads to the person's defaults: the same groups, rows and names.
  await openTab(page, "models");
  await press(page, "[data-open-defaults]");
  await page.waitFor(`document.querySelector("h1")?.textContent === "Model defaults" && document.querySelector('[data-row="standard"]')`);
  expect(await page.evaluate<string>("location.pathname")).toBe("/customer-returns/model-defaults");
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-group], [data-row]")].map(one => one.dataset.group ?? one.dataset.row)`)).toEqual([
    "Requirements", "requirements", "refining_design", "Building the phases", "demanding", "standard", "mechanical", "Checks and delivery", "preflight", "audits", "pull_request"]);
  // Each with Kiln's own choices (Kiln Phase Model Tiers AC-DEFAULT-01; Kiln Preflight and Pull Request Models AC-SPLIT-01). Codex isn't installed, so its models have their families' names.
  expect(await choices(page, "demanding")).toEqual(["Claude Code · Fable 5.1 · high", "Codex · GPT Astra · high"]);
  expect(await choices(page, "standard")).toEqual(["Claude Code · Opus 5.5 · medium", "Codex · GPT Sol · high"]);
  expect(await choices(page, "mechanical")).toEqual(["Claude Code · Sonnet 5.5 · high", "Codex · GPT Sol · high"]);
  expect(await choices(page, "audits")).toEqual(["Claude Code · Opus 5.5 · high", "Codex · GPT Sol · extra high"]);
  expect(await choices(page, "requirements")).toEqual(["Claude Code · Fable 5.1 · high", "Codex · GPT Astra · high"]);
  expect(await choices(page, "refining_design")).toEqual(["Claude Code · Opus 5.5 · high", "Codex · GPT Sol · extra high"]);
  expect(await choices(page, "preflight")).toEqual(["Claude Code · Opus 5.5 · medium", "Codex · GPT Sol · medium"]);
  expect(await choices(page, "pull_request")).toEqual(["Claude Code · Opus 5.5 · high", "Codex · GPT Sol · high"]);
  const names = (row: string) => page.evaluate<string[]>(`(() => { const name = document.querySelector('[data-row="${row}"] .name'); return [name.firstChild.textContent.trim(), name.querySelector(".help").textContent.trim()]; })()`);
  expect(await names("audits")).toEqual(["Audits", "Delivery audit and test audit"]);
  expect(await names("preflight")).toEqual(["Preflight", "Access check before phase 1"]);
  expect(await names("pull_request")).toEqual(["Final pull request", "Opening and merging it"]);

  // A change is saved for every PRD as it is picked.
  const standard = await openCell(page, "standard", 0);
  await pick(page, standard, "sonnet");
  await waitFor(() => existsSync(defaults));
  await pick(page, standard, "low");
  await waitFor(() => json(defaults).rows.standard.first.effort === "low");
  expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } } });
  expect(await choices(page, "standard")).toEqual(["Claude Code · Sonnet 5.5 · low", "Codex · GPT Sol · high"]);

  // Restore Kiln's defaults, asked first, clears what was saved.
  await pressText(page, "Restore Kiln’s defaults");
  await pressText(page, "Restore Kiln’s defaults", "[data-restore-confirm]");
  await waitFor(() => json(defaults).rows === undefined);
  expect(json(defaults)).toEqual({ schemaVersion: 6 });
  await page.waitFor(`document.querySelector('[data-row="standard"]').innerText.includes("Opus 5.5")`);

  // The threshold setting is saved with the percentages the page shows.
  await pick(page, FALLBACK, "threshold");
  await waitFor(() => json(defaults).fallback?.use === "threshold");
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });

  // The way back, named for the PRD, returns to the tab it was opened from, which follows the defaults.
  expect(await words(page, "a.back")).toBe("Back to Customer returns");
  await press(page, "a.back");
  await page.waitFor(`location.pathname + location.search === "/customer-returns?tab=models" && document.querySelector("[data-models-tab] [data-marks]") !== null`);
  expect(page.problems).toEqual([]);
});

it("builds a second pick on the first, however soon it follows it (AC-DEFAULTS-01, AC-PLAN-02)", async () => {
  // Kiln has answered the first pick and the page has no new snapshot yet: the row still reads its old model.
  const opus = { agentId: "claude_code" as const, agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "medium" };
  const paused = pausedSnapshot();
  const snapshot = { ...paused, phases: paused.phases.map(phase => phase.id === "3" ? { ...phase, model: { state: "will_run_on" as const, choice: opus, from: "model_defaults" as const, row: "mechanical" as const, change: { available: true } } } : phase) };
  const kiln = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  chrome = await launchChrome();
  try {
    const page = await chrome.open(kiln.address, { width: 1200 });
    const phase3 = `li[data-plan-row][data-phase="3"]`;
    const beneath = `${phase3} [data-model-editor]`;
    await openTab(page, "plan");
    await pressText(page, "Change", phase3);
    await pick(page, beneath, "sonnet");
    await waitFor(() => kiln.commands.length === 1);
    await page.waitFor(`document.querySelector('${beneath} input:disabled, ${beneath} button.link:disabled') === null`);
    await pick(page, beneath, "low");
    await waitFor(() => kiln.commands.length === 2);
    expect(kiln.commands.map(one => (JSON.parse(one.slice("POST /api/model ".length)) as { choice: unknown }).choice)).toEqual([
      { agentId: "claude_code", model: "sonnet", effort: expect.any(String) }, { agentId: "claude_code", model: "sonnet", effort: "low" }]);
    expect(page.problems).toEqual([]);
  } finally { await kiln.close(); }
});

it("shows a phase's tier explanation only while the tag is pointed at, focused or pressed open (AC-TIER-02)", async () => {
  h = await createHarness({ sessions: [] });
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  await h.engine.refreshAgents();
  // Documents found's phase rows with a tier each, as the engine reads them from the phase documents.
  const documents = documentsFoundSnapshot().documents!;
  const tiers: Record<string, TierView> = { "1": { value: "standard" }, "2a": { value: "demanding", reason: "Money moves on retries." }, "2b": { value: "standard" }, "3": { value: "mechanical", reason: "Repeats phase 1's builder." }, "4": { value: "not_rated" } };
  documents.plan = { ...documents.plan!, phases: documents.plan!.phases.map(phase => { const tier = tiers[phase.id]; return tier ? { ...phase, tier } : phase; }) };
  server = await startLocalServer({ engine: h.engine, documents, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 1200 });

  await openTab(page, "plan");
  const tag = `li[data-plan-row][data-phase="3"] [data-tier]`;
  await page.waitFor(`document.querySelector(${JSON.stringify(tag)})`);
  const shown = () => page.evaluate<string>(`getComputedStyle(document.querySelector(${JSON.stringify(`${tag} [role="tooltip"]`)})).display`);
  const button = `document.querySelector(${JSON.stringify(`${tag} button.info`)})`;

  // Nothing of any explanation shows on load.
  await page.pointAt(undefined);
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-tier]").length`)).toBeGreaterThan(1);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll('[data-tier] [role="tooltip"]')].map(tip => getComputedStyle(tip).display)`)).not.toContain("flex");
  expect(await shown()).toBe("none");

  // Pointing at the tag shows it; moving away hides it.
  // Live model rows can move the tag between measuring its position and dispatching the mouse event.
  await expect.poll(async () => {
    await page.pointAt(tag);
    return page.evaluate<string | null>(`(() => {
      const hovered = document.querySelector(${JSON.stringify(`${tag}:hover [role="tooltip"]`)});
      return hovered && getComputedStyle(hovered).display;
    })()`);
  }, { timeout: 10_000 }).toBe("flex");
  await page.pointAt(undefined);
  expect(await shown()).toBe("none");

  // Reaching the information control by keyboard shows it; leaving hides it.
  expect(await page.evaluate<number>(`${button}.tabIndex`)).toBeGreaterThanOrEqual(0);
  await page.evaluate(`${button}.focus()`);
  expect(await page.evaluate<boolean>(`document.activeElement === ${button}`)).toBe(true);
  expect(await shown()).toBe("flex");
  await page.evaluate(`${button}.blur()`);
  expect(await shown()).toBe("none");

  // Pressing it shows it, with the pointer elsewhere and no focus; pressing again closes it.
  await page.evaluate(`${button}.click()`);
  expect(await page.evaluate<boolean>(`document.activeElement === ${button}`)).toBe(false);
  await page.waitFor(`${button}.getAttribute("aria-expanded") === "true"`);
  expect(await shown()).toBe("flex");
  await page.evaluate(`${button}.click()`);
  await page.waitFor(`${button}.getAttribute("aria-expanded") === "false"`);
  expect(await shown()).toBe("none");
  expect(page.problems).toEqual([]);
});

it("remembers the requirements skill named by Change and retries it from Needs you (AC-MODEL-03, AC-MODEL-06)", async () => {
  const plan = {
    kilnPlan: 1,
    stages: [
      { skill: "prd-writing-standards", title: "Write the PRD", reaches: [] },
      { skill: "phase-split", title: "Make a phase plan", reaches: ["requirements_finished"] },
    ],
    reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" },
  };
  h = await createHarness({
    sourceBrief: "# Count boxes\n",
    folder: "count-boxes",
    planSessions: [{ actions: [{ result: "```kiln-plan\n" + JSON.stringify(plan) + "\n```" }, { exit: 0 }] }],
    sessions: [{ noInit: true, actions: [] }, { actions: [{ result: "Still drafting." }, { exit: 0 }] }],
  });
  await h.engine.refreshAgents();
  await waitFor(() => h!.engine.planView().status === "read");
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "count-boxes", featureName: "Count boxes", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 1200 });

  async function remember(skill: string, family: string, effort: string, key = `${skill}#1`) {
    const row = `li[data-plan-row="${key}"]`;
    await page.waitFor(hasButton(row, "Change"));
    await pressText(page, "Change", row);
    const beneath = `${row} [data-model-editor]`;
    await page.waitFor(`document.querySelector(${JSON.stringify(beneath)}) !== null`);
    expect(await words(page, `${beneath} label`)).toBe(`Use this for ${skill} on every PRD`);
    await pick(page, beneath, family);
    await pick(page, beneath, effort);
    await press(page, `${beneath} input[type=checkbox]`);
    await page.waitFor(`document.querySelector(${JSON.stringify(row)}).textContent.includes("Saved for every PRD")`);
    await pressText(page, "Done", beneath);
    expect(JSON.parse(readFileSync(modelDefaultsPath(h!.env), "utf8")).skills[skill]).toEqual({ agentId: "claude_code", family, effort });
  }

  await remember("phase-split", "sonnet", "medium");
  // The tick follows what the stage runs on: a pick there is this PRD's alone and leaves the saved choice, and unticking forgets that one (Kiln Follow Your Run UI AC-KEEP-01).
  const split = `li[data-plan-row="phase-split#1"]`; const beneathSplit = `${split} [data-model-editor]`; const tick = `${beneathSplit} input[type=checkbox]`;
  const savedSkill = () => (JSON.parse(readFileSync(modelDefaultsPath(h!.env), "utf8")).skills ?? {})["phase-split"];
  const ownStage = () => Object.values(h!.engine.record.settings.modelChoices.stages ?? {});
  const ticked = (on: boolean) => page.waitFor(`document.querySelector(${JSON.stringify(tick)})?.checked === ${on} && !document.querySelector(${JSON.stringify(tick)}).disabled`);
  await pressText(page, "Change", split);
  await ticked(true);
  await pick(page, beneathSplit, "high");
  await ticked(false);
  await waitFor(() => JSON.stringify(ownStage()) === JSON.stringify([{ agentId: "claude_code", model: "sonnet", effort: "high" }]));
  expect(savedSkill()).toEqual({ agentId: "claude_code", family: "sonnet", effort: "medium" });
  await press(page, tick);
  await waitFor(() => savedSkill()?.effort === "high");
  await ticked(true);
  expect(ownStage()).toEqual([]);
  await press(page, tick);
  await waitFor(() => savedSkill() === undefined);
  await ticked(false);
  expect(ownStage()).toEqual([{ agentId: "claude_code", model: "sonnet", effort: "high" }]);
  await pressText(page, "Done", beneathSplit);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const stopped = h.engine.stoppedPhaseKey()!;
  const firstSession = h.engine.latestSession(stopped)!.sessionId;
  await page.waitFor(hasButton(`li[data-plan-row="${stopped}"]`, "Change"));
  await page.waitFor(`document.querySelector("[data-choice-source]") !== null`);
  expect(await page.evaluate<string>('document.querySelector("[data-choice-source]")?.textContent'))
    .toMatch(/^This launch was on Claude Code · Fable(?: [\d.]+)? · high, chosen from Model defaults\. Change the Requirements stages row in Model defaults, or this stage on its row in the plan\.$/);
  await remember("prd-writing-standards", "haiku", "low", stopped);
  const retry = "Start the requirements stage again";
  await page.waitFor(hasButton("main", retry));
  await pressText(page, retry);
  await waitFor(() => h!.engine.record.phases[stopped]?.sessionIds.length === 2);
  await h.engine.settled();
  expect(h.engine.stoppedPhaseKey()).toBe(stopped);
  expect(h.engine.latestSession(stopped)?.sessionId).not.toBe(firstSession);
  const args = h.claudeCalls()[1]!.args;
  expect(args).not.toContain("--resume");
  expect(args[args.indexOf("--model") + 1]).toMatch(/haiku/);
  expect(args[args.indexOf("--effort") + 1]).toBe("low");
  expect(page.problems).toEqual([]);
});
