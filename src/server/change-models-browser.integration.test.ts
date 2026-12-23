// Changing models in real Chrome against a real engine (Kiln Phase Model Tiers AC-PICK-03,
// AC-OTHER-01, AC-DEFAULT-02, AC-FALLBACK-01; mockups 1 and 4), from the built view under Kiln's
// Content Security Policy: a phase's Change on Documents found opens the agent, model and effort
// choices and Done saves them; the Models card offers no Change, as before Start the audits' model is
// changed on Model defaults (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-03); its Change in
// Model defaults link opens the page of its own, where a row's Done, Restore and the fallback
// setting each save at once for every PRD (Kiln Accounts and Usage AC-VIEW-02), the button back
// returns to the PRD, and a phase's Change opens the same picker (AC-DEFAULTS-04).
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { documentsFoundSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { startLocalServer, type LocalServer } from "./local-server.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import type { TierView } from "../engine/activity-models.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); await h?.cleanup(); chrome = undefined; server = undefined; h = undefined; });

/** Sets a select to a value as a person picking it would. */
const pick = (page: BrowserPage, scope: string, index: number, value: string) => page.evaluate(`(() => { const select = document.querySelectorAll(${JSON.stringify(`${scope} select`)})[${index}]; select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
/** Presses the first button with this text inside the scope. */
const press = (page: BrowserPage, scope: string, label: string) => page.evaluate(`(() => { const button = [...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled); button.click(); return true; })()`);
const hasButton = (scope: string, label: string) => `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].some(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled)`;

it("changes a phase on Documents found, then Model defaults on its own page", async () => {
  h = await createHarness({ sessions: [] });
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  await h.engine.refreshAgents();
  server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 1200 });

  // Phase 3's Change opens the editor; Haiku at low, then Done.
  await page.waitFor(`document.querySelectorAll("li[data-plan-row]").length > 0`);
  const phase3 = `li[data-plan-row][data-phase="3"]`;
  await page.waitFor(hasButton(phase3, "Change"));
  await press(page, phase3, "Change");
  await page.waitFor(`document.querySelectorAll(${JSON.stringify(`${phase3} select`)}).length === 2`);
  await pick(page, phase3, 0, "haiku");
  await pick(page, phase3, 1, "low");
  await press(page, phase3, "Done");
  await waitFor(() => JSON.stringify(h!.engine.record.settings.modelChoices.phases["3"]) === JSON.stringify({ agentId: "claude_code", model: "haiku", effort: "low" }));
  await page.waitFor(`document.querySelector(${JSON.stringify(phase3)}).textContent.includes("Changed by you")`);
  expect(await page.evaluate<string>(`document.querySelector(${JSON.stringify(phase3)}).innerText`)).toMatch(/Claude Code · Haiku 5\.5 · low\s*Changed by you · Use the default/);

  // Use the default returns it to its tier's choice.
  await page.waitFor(hasButton(phase3, "Use the default"));
  await press(page, phase3, "Use the default");
  await waitFor(() => h!.engine.record.settings.modelChoices.phases["3"] === "default");
  await page.waitFor(`!document.querySelector(${JSON.stringify(phase3)}).textContent.includes("Changed by you")`);

  // Before Start there is no Audits line and nothing on the Models card or an audit's row to change: the audits' model is changed on Model defaults (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-03).
  expect(await page.evaluate<number>(`document.querySelectorAll('[data-models-card] button, [data-plan-row="planned-delivery-audit"] button, [data-plan-row="planned-test-audit"] button').length`)).toBe(0);
  // The planned audit rows are there before Start, each showing the Audits row's choice (AC-MODELS-03).
  for (const audit of ["planned-delivery-audit", "planned-test-audit"]) {
    expect(await page.evaluate<string>(`document.querySelector('[data-plan-row="${audit}"]')?.innerText ?? ""`), audit).toMatch(/Claude Code · Opus[^·\n]* · high/);
  }
  expect(await page.evaluate<string>(`document.body.innerText`)).not.toContain("Not a tier: they check the whole PRD.");

  // The card's Change models link opens the page of its own.
  await page.evaluate(`([...document.querySelectorAll("[data-models-card] a")].find(a => a.textContent.trim() === "Change models")).click()`);
  await page.waitFor(`document.querySelector("h1")?.textContent === "Model defaults" && document.querySelector('[data-row="standard"]')`);
  expect(await page.evaluate<string>("location.pathname")).toBe("/customer-returns/model-defaults");
  // The eight rows, each with its first choice and fallback as AC-DEFAULT-01's table and Kiln Preflight and Pull Request Models AC-SPLIT-01's give them (AC-DEFAULT-02).
  const sides = (row: string) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-row="${row}"] .side .cellbtn:not(.add)')].map(cell => cell.querySelector(".cagent").textContent.trim() + " · " + cell.querySelector(".cmodel").textContent.trim())`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-row]")].map(row => row.dataset.row)`)).toEqual(["demanding", "standard", "mechanical", "audits", "preflight", "pull_request", "requirements", "refining_design"]);
  expect(await sides("demanding")).toEqual(["Claude Code · Fable · high", "Codex · GPT Astra · high"]);
  expect(await sides("standard")).toEqual(["Claude Code · Opus · medium", "Codex · GPT Sol · high"]);
  expect(await sides("mechanical")).toEqual(["Claude Code · Sonnet · high", "Codex · GPT Sol · high"]);
  expect(await sides("audits")).toEqual(["Claude Code · Opus · high", "Codex · GPT Sol · extra high"]);
  expect(await sides("requirements")).toEqual(["Claude Code · Fable · high", "Codex · GPT Astra · high"]);
  expect(await sides("refining_design")).toEqual(["Claude Code · Opus · high", "Codex · GPT Sol · extra high"]);
  expect(await sides("preflight")).toEqual(["Claude Code · Opus · medium", "Codex · GPT Sol · medium"]);
  expect(await sides("pull_request")).toEqual(["Claude Code · Opus · high", "Codex · GPT Sol · high"]);
  // The Audits row covers the two audits, under Other work; the Preflight and Pull request rows each name what they run (Kiln Accounts and Usage mockup 5).
  expect(await page.evaluate<string>(`document.querySelector('[data-row="audits"] .tier').innerText`)).toMatch(/^Audits\s+The delivery audit and the test audit\.$/);
  expect(await page.evaluate<string>(`document.querySelector('[data-row="preflight"] .tier').innerText`)).toMatch(/^Preflight\s+The check before the first phase\.$/);
  expect(await page.evaluate<string>(`document.querySelector('[data-row="pull_request"] .tier').innerText`)).toMatch(/^Pull request\s+The pull request session at the end, and the merge and push sessions after it\.$/);
  await page.evaluate(`document.querySelector('button[aria-label="Change Standard First choice"]').click()`);
  await page.waitFor(`document.querySelectorAll('[data-editor="standard:first"] select').length === 2`);
  await pick(page, '[data-editor="standard:first"]', 0, "sonnet");
  await pick(page, '[data-editor="standard:first"]', 1, "low");
  await press(page, '[data-editor="standard:first"]', "Done");
  // Done saves the row at once, for every PRD while that view is shown (Kiln Accounts and Usage AC-VIEW-02).
  const saved = () => { try { return JSON.parse(readFileSync(modelDefaultsPath(h!.env), "utf8")) as { rows?: unknown; fallback?: { use?: string } }; } catch { return undefined; } };
  await waitFor(() => saved()?.rows !== undefined);
  expect(saved()).toEqual({ schemaVersion: 6, rows: { standard: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } } });
  await page.waitFor(`document.querySelector("[data-status]")?.textContent.trim() === "Saved for every PRD on this computer"`);
  expect(await sides("standard")).toEqual(["Claude Code · Sonnet · low", "Codex · GPT Sol · high"]);

  // Restore Kiln's defaults, asked first, clears what was saved.
  await press(page, '[aria-label="Restore defaults"]', "Restore Kiln's defaults");
  await page.waitFor(`document.querySelector("[data-restore-confirm]") !== null`);
  await press(page, "[data-restore-confirm]", "Restore Kiln's defaults");
  await waitFor(() => saved()?.rows === undefined);
  expect(saved()).toEqual({ schemaVersion: 6 });
  await page.waitFor(`document.querySelector('[data-row="standard"]').innerText.includes("Opus · medium")`);

  // The threshold setting, for every PRD, saved with the threshold the page shows.
  await page.waitFor(`document.querySelector('input[name="fallback"][value="threshold"]:enabled') !== null`);
  await page.evaluate(`document.querySelector('input[name="fallback"][value="threshold"]').click()`);
  await waitFor(() => saved()?.fallback?.use === "threshold");
  expect(saved()).toEqual({ schemaVersion: 6, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });

  // The button back, named for the PRD, returns to it, which shows the fallback's threshold.
  await page.waitFor(`document.querySelector("[data-status]")?.textContent.trim() === "Saved for every PRD on this computer"`);
  expect(await page.evaluate<string>(`document.querySelector("a.back").textContent.trim()`)).toBe("Back to Customer returns");
  await page.evaluate(`document.querySelector("a.back").click()`);
  await page.waitFor(`location.pathname === "/customer-returns" && document.querySelector("[data-models-card]")?.innerText.includes("At each account's threshold")`);

  await openTab(page, "plan");
  // A plan row's Change opens the same picker: each agent with its headline usage, its meter marked at the threshold now in force (AC-DEFAULTS-04, mockup 10 G).
  await page.waitFor(hasButton(phase3, "Change"));
  await press(page, phase3, "Change");
  await page.waitFor(`document.querySelector(${JSON.stringify(`${phase3} .opt[data-agent="claude_code"]`)}) !== null`);
  const option = `document.querySelector(${JSON.stringify(`${phase3} .opt[data-agent="claude_code"]`)})`;
  expect(await page.evaluate<string>(`${option}.getAttribute("aria-pressed")`)).toBe("true");
  expect(await page.evaluate<string>(`${option}.querySelector(".ohead").textContent.trim()`)).toMatch(/^Weekly \d+% used$/);
  expect(await page.evaluate<string | null>(`${option}.querySelector(".tick")?.dataset.threshold ?? null`)).toBe("95");
  await press(page, phase3, "Cancel");
  expect(page.problems).toEqual([]);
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
    await press(page, row, "Change");
    const checkbox = `${row} input[type=checkbox]`;
    const control = `document.querySelector(${JSON.stringify(checkbox)})`;
    expect(await page.evaluate<string>(`${control}.closest("label").textContent.trim()`)).toBe(`Use this for ${skill} on every PRD`);
    await pick(page, row, 0, family);
    await pick(page, row, 1, effort);
    await page.evaluate(`${control}.click()`);
    await press(page, row, "Done");
    await page.waitFor(`document.querySelector(${JSON.stringify(row)}).textContent.includes("Saved for every PRD")`);
    expect(JSON.parse(readFileSync(modelDefaultsPath(h!.env), "utf8")).skills[skill]).toEqual({ agentId: "claude_code", family, effort });
  }

  await remember("phase-split", "sonnet", "medium");
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const stopped = h.engine.stoppedPhaseKey()!;
  const firstSession = h.engine.latestSession(stopped)!.sessionId;
  await page.waitFor(hasButton(`li[data-plan-row="${stopped}"]`, "Change"));
  await page.waitFor(`document.querySelector("[data-choice-source]") !== null`);
  expect(await page.evaluate<string>('document.querySelector("[data-choice-source]")?.textContent'))
    .toMatch(/^This launch was on Claude Code · Fable(?: [\d.]+)? · high, chosen from Model defaults\. Change the Requirements stages row in Model defaults, or this stage on its row in the requirements plan\.$/);
  await remember("prd-writing-standards", "haiku", "low", stopped);
  const retry = "Start the requirements stage again";
  await page.waitFor(hasButton("main", retry));
  await press(page, "main", retry);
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
