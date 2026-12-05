// Saving on Model defaults in real Chrome against a real engine and real settings files (Kiln
// Model Modes AC-MODE-01, AC-SAVE-01 to AC-SAVE-05; mockups 1 to 4 and 7 state A), from the built
// view under Kiln's Content Security Policy. The page holds every change, Restore included, until
// Save; saves it for every PRD or for this PRD only; says when the PRD has its own settings and
// offers Use my defaults here; and its button back, the Kiln mark and Use my defaults here never
// drop unsaved changes silently. The page loads its settings after it mounts and keeps its draft in
// page memory, so only a real browser shows any of it.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { documentsFoundSnapshot } from "../test-support/sample-snapshots.js";
import { writePrdSettings, writeSettings } from "../test-support/model-choices.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { modelDefaultsPath, prdSettingsPath } from "../models/model-defaults.js";
import { startLocalServer, type LocalServer } from "./local-server.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); await h?.cleanup(); chrome = undefined; server = undefined; h = undefined; });

/** Model defaults, opened from Customer returns' page by its link, with the files as `before` wrote them. */
async function opened(before: (h: Harness) => void = () => {}) {
  h = await createHarness({ sessions: [] });
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  before(h);
  await h.engine.refreshAgents();
  server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 1200 });
  // The Models block's link is named Models for this PRD while the PRD has its own settings (Kiln Model Modes mockup 7, state C).
  const link = `[...document.querySelectorAll("a")].find(a => ["Model defaults", "Models for this PRD"].includes(a.textContent.trim()))`;
  await page.waitFor(`${link} !== undefined`);
  await page.evaluate(`${link}.click()`);
  await page.waitFor(`document.querySelector('input[name="mode"]') !== null`);
  const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;
  return { h, page, defaults: modelDefaultsPath(h.env), own: prdSettingsPath(h.stateDirectory), json };
}

const button = (label: string, scope = "main") => `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
/** Waits for the button to render, since a press can follow the change that shows it, then clicks it. */
const press = async (page: BrowserPage, label: string, scope?: string) => {
  await page.waitFor(`!!${button(label, scope)}`);
  return page.evaluate(`(() => { ${button(label, scope)}.click(); return true; })()`);
};
const choose = (page: BrowserPage, name: string, value: string) => page.evaluate(`(() => { document.querySelector('input[name="${name}"][value="${value}"]').click(); return true; })()`);
const chosen = (page: BrowserPage, name: string) => page.evaluate<string>(`document.querySelector('input[name="${name}"]:checked').value`);
const pick = (page: BrowserPage, scope: string, index: number, value: string) => page.evaluate(`(() => { const select = document.querySelectorAll(${JSON.stringify(`${scope} select`)})[${index}]; select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
const saveDisabled = `${button("Save", "[data-save-bar]")}.disabled`;
const bar = (page: BrowserPage) => page.evaluate<string>(`document.querySelector("[data-save-bar]").innerText.replace(/\\s+/g, " ").trim()`);
const headers = `[...document.querySelectorAll('.head [role="columnheader"]')].map(header => header.innerText.replace(/\\s+/g, " ").trim())`;
const title = (page: BrowserPage) => page.evaluate<string[]>(`[document.querySelector("main .eyebrow").textContent.trim(), document.querySelector("h1").textContent.trim()]`);
const sideOf = (page: BrowserPage, row: string, side: 0 | 1) => page.evaluate<string>(`document.querySelectorAll('[data-row="${row}"] .side .choice')[${side}].textContent.trim()`);

it("offers the two ways to pick models, holds every change until Save, and saves for this PRD only, which then says it has its own settings (AC-MODE-01, AC-SAVE-01, AC-SAVE-04, AC-SAVE-05)", async () => {
  const { h, page, defaults, own, json } = await opened();

  // Two choices, the recommended one selected until the person saves the other, each showing its settings only while selected.
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll('[role="radiogroup"][aria-labelledby="pick-h"] .pick strong')].map(one => one.textContent.trim())`)).toEqual(["Recommended model for each phase", "One model for everything"]);
  expect(await chosen(page, "mode")).toBe("recommended");
  expect(await page.evaluate<number[]>(`[document.querySelectorAll("[data-row]").length, document.querySelectorAll('input[name="fallback"]').length, document.querySelectorAll("[data-one-model]").length]`)).toEqual([8, 3, 0]);
  expect(await title(page)).toEqual(["Kiln settings · every PRD on this computer", "Model defaults"]);
  // The save bar always shows where a save would go, Every PRD on this computer first, and Save is unavailable until something changes.
  expect(await bar(page)).toBe("Save changes for Every PRD on this computer This PRD only Save");
  expect(await chosen(page, "scope")).toBe("every_prd");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);

  // One model for everything: its agent, model and effort show in place of the table and the fallback setting.
  await choose(page, "mode", "one_model");
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  expect(await page.evaluate<number>(`document.querySelectorAll('[data-row], input[name="fallback"]').length`)).toBe(0);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-one-model] select")].map(select => select.selectedOptions[0].textContent.trim())`)).toEqual(["Opus, latest (Opus 5.5)", "High"]);
  await pick(page, "[data-one-model]", 0, "sonnet");
  await pick(page, "[data-one-model]", 1, "low");
  expect(await bar(page)).toBe("Save changes for Every PRD on this computer This PRD only Discard Save");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(false);
  // Nothing has taken effect: no file is written and the run still resolves from Kiln's rows.
  expect(existsSync(defaults) || existsSync(own)).toBe(false);
  expect(h.engine.notStartedChoice("3")).toMatchObject({ model: "opus", effort: "medium", from: "model_defaults" });

  // The settings of the choice that isn't selected are kept on the page, and return when it is selected again.
  await choose(page, "mode", "recommended");
  await page.waitFor(`document.querySelectorAll("[data-row]").length === 8`);
  // Selecting the saved choice again leaves only the one model changed, which is still a change.
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(false);
  await choose(page, "mode", "one_model");
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-one-model] select")].map(select => select.value)`)).toEqual(["sonnet", "low"]);

  // Discard returns the page to what was last saved.
  await press(page, "Discard", "[data-save-bar]");
  await page.waitFor(saveDisabled);
  expect(await chosen(page, "mode")).toBe("recommended");
  expect(await bar(page)).toBe("Save changes for Every PRD on this computer This PRD only Save");

  // For everything marks the columns from the draft, before any save (AC-WHEN-03; mockup 3).
  expect(await page.evaluate<string[]>(headers)).toEqual(["Tier", "First choice", "Fallback 1", "Fallback 2"]);
  await choose(page, "fallback", "everything");
  await page.waitFor(`document.querySelector("[data-skipped]") !== null`);
  expect(await page.evaluate<string[]>(headers)).toEqual(["Tier", "First choice Skipped for now", "Fallback 1 Used for everything", "Fallback 2"]);
  expect(existsSync(defaults) || existsSync(own)).toBe(false);

  // Saved for this PRD only: the PRD gets its own settings, and the defaults are untouched.
  await choose(page, "scope", "this_prd");
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => existsSync(own));
  expect(json(own)).toEqual({ schemaVersion: 4, fallback: { use: "everything" } });
  expect(existsSync(defaults)).toBe(false);
  // The page is now titled for the PRD, says it has its own settings, keeps This PRD only selected and says where the change was saved (mockup 4).
  await page.waitFor(`document.querySelector("[data-own-settings]") !== null`);
  expect(await title(page)).toEqual(["Kiln settings · this PRD only", "Models for Customer returns"]);
  expect(await page.evaluate<string>(`document.querySelector("[data-own-settings]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("This PRD has its own settings. Every other PRD keeps your defaults. Use my defaults here");
  expect(await bar(page)).toBe("Save changes for Every PRD on this computer This PRD only Saved for this PRD only. Save");
  expect(await chosen(page, "scope")).toBe("this_prd");
  expect(await chosen(page, "fallback")).toBe("everything");
  // Its activities that haven't started take their choices from the copy: each moves to its fallback.
  expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "codex", ownSettings: true });

  // The line saying where the last save went stays until the next change.
  await choose(page, "fallback", "never");
  await page.waitFor(`!${saveDisabled}`);
  expect(await bar(page)).toBe("Save changes for Every PRD on this computer This PRD only Discard Save");
  await press(page, "Discard", "[data-save-bar]");

  // Use my defaults here removes the PRD's own settings at once, and the PRD follows the defaults again.
  await press(page, "Use my defaults here");
  await waitFor(() => !existsSync(own));
  await page.waitFor(`document.querySelector("[data-own-settings]") === null`);
  expect(await title(page)).toEqual(["Kiln settings · every PRD on this computer", "Model defaults"]);
  expect(await chosen(page, "scope")).toBe("every_prd");
  expect(await chosen(page, "fallback")).toBe("never");
  expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "claude_code", from: "model_defaults" });
  expect(page.problems).toEqual([]);
});

it("never loses unsaved changes silently: the button back, the Kiln mark and Use my defaults here stay on the page, and browser Back keeps the draft (AC-SAVE-02)", async () => {
  const { page, own, json } = await opened(h => writePrdSettings(h.stateDirectory, { fallback: { use: "everything" } }));
  await page.waitFor(`document.querySelector("[data-own-settings]") !== null`);
  // The button at the top is named for the PRD the page was opened from.
  expect(await page.evaluate<string>(`document.querySelector("main a.back").textContent.trim()`)).toBe("Customer returns");
  const alert = () => page.evaluate<string | null>(`document.querySelector('[data-save-bar] [role="alert"]')?.textContent ?? null`);
  const leavePrompt = () => page.evaluate<boolean>(`(() => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; })()`);
  expect(await leavePrompt()).toBe(false);

  await choose(page, "mode", "one_model");
  await page.waitFor(`!${saveDisabled}`);
  // The way back and the Kiln mark both stay on the page, and the save bar says what to do (mockup 7, state A).
  for (const link of ["main a.back", "header a.kiln"]) {
    expect(await alert(), link).toBeNull();
    await page.evaluate(`document.querySelector(${JSON.stringify(link)}).click()`);
    await page.waitFor(`document.querySelector('[data-save-bar] [role="alert"]') !== null`);
    expect(await alert(), link).toBe("Save or discard your changes before going back.");
    expect(await page.evaluate<string>("location.pathname"), link).toBe("/customer-returns/model-defaults");
    // The message goes with the next change, so the second way out is seen to refuse too.
    await choose(page, "mode", "recommended");
    await choose(page, "mode", "one_model");
    await page.waitFor(`document.querySelector('[data-save-bar] [role="alert"]') === null`);
  }
  // Use my defaults here is refused the same way, and the PRD keeps its own settings.
  await press(page, "Use my defaults here");
  await page.waitFor(`document.querySelector('[data-save-bar] [role="alert"]') !== null`);
  expect(await alert()).toBe("Save or discard your changes before using your defaults here.");
  expect(json(own)).toEqual({ schemaVersion: 4, fallback: { use: "everything" } });
  // Reloading, closing the tab or leaving Kiln's address brings up the browser's leave-page prompt.
  expect(await leavePrompt()).toBe(true);

  // Browser Back can't be refused, so the draft is kept in page memory and shows again when Model defaults reopens.
  await page.evaluate(`history.back()`);
  await page.waitFor(`location.pathname === "/customer-returns" && document.querySelector("[data-save-bar]") === null`);
  expect(await leavePrompt()).toBe(true);
  await page.evaluate(`history.forward()`);
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  expect(await chosen(page, "mode")).toBe("one_model");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(false);
  expect(await bar(page)).toBe("Save changes for Every PRD on this computer This PRD only Discard Save");
  expect(await chosen(page, "scope")).toBe("this_prd");

  // Discard drops the draft, the save target the person picked with it, and both ways out work again.
  await choose(page, "scope", "every_prd");
  await press(page, "Discard", "[data-save-bar]");
  await page.waitFor(saveDisabled);
  expect(await chosen(page, "scope")).toBe("this_prd");
  expect(await leavePrompt()).toBe(false);
  await page.evaluate(`document.querySelector("header a.kiln").click()`);
  await page.waitFor(`location.pathname === "/customer-returns"`);
  await page.evaluate(`([...document.querySelectorAll("a")].find(a => a.textContent.trim() === "Models for this PRD" || a.textContent.trim() === "Model defaults")).click()`);
  await page.waitFor(`document.querySelector("main a.back") !== null`);
  await page.evaluate(`document.querySelector("main a.back").click()`);
  await page.waitFor(`location.pathname === "/customer-returns"`);
  expect(page.problems).toEqual([]);
});

it("saves for every PRD from a PRD with its own settings by putting only what changed into both, and Restore saved for every PRD ends the PRD's own settings (AC-SAVE-03)", async () => {
  const sol = (effort: string) => ({ agentId: "codex" as const, family: "sol", effort });
  const standard = { first: sol("high"), fallback: { agentId: "claude_code" as const, family: "opus", effort: "high" } };
  const { h, page, defaults, own, json } = await opened(h => {
    // The defaults' Standard row is on the other agents, so a change this PRD's own settings take can be one Model defaults refuse.
    writeSettings(h.env, { rows: { standard, mechanical: { fallback: sol("low") } }, fallback: { use: "threshold", threshold: 90 } });
    writePrdSettings(h.stateDirectory, { rows: { audits: { fallback: sol("low") } }, fallback: { use: "everything" } });
  });
  await page.waitFor(`document.querySelector("[data-own-settings]") !== null`);
  const before = { defaults: json(defaults), own: json(own) };

  // A save Kiln refuses changes neither file, says why in the save bar, and keeps the person's change on the page.
  await press(page, "Change", '[data-row="standard"] .side:nth-child(2)');
  await page.waitFor(`document.querySelectorAll('[data-row="standard"] select').length === 2`);
  await pick(page, '[data-row="standard"]', 1, "low");
  await press(page, "Done", ".table");
  await page.waitFor(`!${saveDisabled}`);
  await choose(page, "scope", "every_prd");
  await press(page, "Save", "[data-save-bar]");
  await page.waitFor(`document.querySelector('[data-save-bar] [role="alert"]') !== null`);
  expect(await page.evaluate<string>(`document.querySelector('[data-save-bar] [role="alert"]').textContent`)).toBe("Model defaults: The Standard row's first choice and fallback would both be on Claude Code. To move the row to Claude Code, change both sides in one save. Nothing was saved.");
  expect({ defaults: json(defaults), own: json(own) }).toEqual(before);
  expect(await sideOf(page, "standard", 0)).toBe("Claude Code · Opus · low");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(false);
  await press(page, "Discard", "[data-save-bar]");
  await page.waitFor(saveDisabled);
  expect(await sideOf(page, "standard", 0)).toBe("Claude Code · Opus · medium");
  // The page shows the PRD's own settings, not the defaults: its Audits fallback, Kiln's Mechanical fallback, For everything.
  expect(await sideOf(page, "audits", 1)).toBe("Codex · GPT Sol · low");
  expect(await sideOf(page, "mechanical", 1)).toBe("Codex · GPT Sol · high");
  expect(await chosen(page, "fallback")).toBe("everything");
  expect(await chosen(page, "scope")).toBe("this_prd");

  // A row changed on the page, with Done, then saved for every PRD.
  await press(page, "Change", '[data-row="demanding"] .side:nth-child(2)');
  await page.waitFor(`document.querySelectorAll('[data-row="demanding"] select').length === 2`);
  await pick(page, '[data-row="demanding"]', 0, "opus");
  await pick(page, '[data-row="demanding"]', 1, "xhigh");
  await press(page, "Done", ".table");
  await page.waitFor(`!${saveDisabled}`);
  expect(await sideOf(page, "demanding", 0)).toBe("Claude Code · Opus · extra high");
  // The target stays as the person last saw it once there is a draft; they select every PRD themselves.
  expect(await chosen(page, "scope")).toBe("this_prd");
  await choose(page, "scope", "every_prd");
  await press(page, "Save", "[data-save-bar]");
  const opus = { agentId: "claude_code" as const, family: "opus", effort: "xhigh" };
  await waitFor(() => (json(defaults) as { rows: Record<string, unknown> }).rows.demanding !== undefined);
  // Only the changed row went into each file; the rest of each stayed as it was (SAVE-004).
  expect(json(defaults)).toEqual({ schemaVersion: 4, rows: { demanding: { first: opus }, standard: { first: standard.first, fallbacks: [standard.fallback] }, mechanical: { fallbacks: [sol("low")] } }, fallback: { use: "threshold", threshold: 90 } });
  expect(json(own)).toEqual({ schemaVersion: 4, rows: { demanding: { first: opus }, audits: { fallbacks: [sol("low")] } }, fallback: { use: "everything" } });
  await page.waitFor(`document.querySelector('[data-save-bar] [role="status"]')?.textContent === "Saved for every PRD on this computer."`);
  // The PRD still has its own settings, so the page still shows them and This PRD only is selected again.
  expect(await title(page)).toEqual(["Kiln settings · this PRD only", "Models for Customer returns"]);
  expect(await chosen(page, "scope")).toBe("this_prd");

  // A setting saved from elsewhere while the page is open is read again, and the person's pending change stays over it.
  await choose(page, "fallback", "never");
  await page.waitFor(`!${saveDisabled}`);
  writePrdSettings(h.stateDirectory, { rows: { demanding: { first: opus }, audits: { fallback: sol("medium") } }, fallback: { use: "everything" } });
  await page.waitFor(`document.querySelectorAll('[data-row="audits"] .side .choice')[1].textContent.trim() === "Codex · GPT Sol · medium"`);
  expect(await chosen(page, "fallback")).toBe("never");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(false);
  await press(page, "Discard", "[data-save-bar]");
  await page.waitFor(saveDisabled);
  expect(await chosen(page, "fallback")).toBe("everything");

  // Restore Kiln's defaults is held like any change: the page shows Kiln's choices, and both files stay as they are.
  await press(page, "Restore Kiln's defaults");
  await page.waitFor(`!${saveDisabled}`);
  expect(await sideOf(page, "demanding", 0)).toBe("Claude Code · Fable · high");
  expect(await sideOf(page, "audits", 1)).toBe("Codex · GPT Sol · extra high");
  expect(await chosen(page, "fallback")).toBe("never");
  expect(await page.evaluate<string>(`document.querySelector('input[aria-label="Percent of a usage limit"]').value`)).toBe("95");
  expect(json(own)).toEqual({ schemaVersion: 4, rows: { demanding: { first: opus }, audits: { fallback: sol("medium") } }, fallback: { use: "everything" } });
  expect((json(defaults) as { fallback: unknown }).fallback).toEqual({ use: "threshold", threshold: 90 });

  // Saved for every PRD, it restores all of the defaults, the mode and the fallback setting included, and the PRD follows them again.
  await choose(page, "scope", "every_prd");
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => !existsSync(own));
  expect(json(defaults)).toEqual({ schemaVersion: 4 });
  await page.waitFor(`document.querySelector("[data-own-settings]") === null`);
  expect(await title(page)).toEqual(["Kiln settings · every PRD on this computer", "Model defaults"]);
  expect(await chosen(page, "scope")).toBe("every_prd");
  expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "claude_code", model: "opus", effort: "medium", from: "model_defaults" });
  // With no file holding a field, Restore alone is no longer a change.
  await press(page, "Restore Kiln's defaults");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);
  // The browser logs the one refused save, which the route answers 422; nothing else went wrong.
  expect(page.problems).toEqual([expect.stringMatching(/status of 422 \(Unprocessable Entity\) .*\/api\/model-defaults$/)]);
});

it("shows why a settings file can't be read with the one write allowed over it: Use my defaults here over the PRD's own, Restore over Model defaults", async () => {
  const { page, defaults, own, json } = await opened(h => {
    writeSettings(h.env, { fallback: { use: "threshold" } });
    writePrdSettings(h.stateDirectory, {});
  });
  await page.waitFor(`document.querySelector("[data-own-settings]") !== null`);
  // The PRD's own settings stop parsing under a pending change: Save is refused with the file's reason, and the page offers only Use my defaults here.
  await choose(page, "fallback", "everything");
  await page.waitFor(`!${saveDisabled}`);
  writeFileSync(own, "{ broken");
  await press(page, "Save", "[data-save-bar]");
  await page.waitFor(`document.querySelector('section[aria-label="This PRD\\'s own settings can\\'t be read"]') !== null`);
  expect(readFileSync(own, "utf8")).toBe("{ broken");
  expect(await title(page)).toEqual(["Kiln settings · this PRD only", "Models for Customer returns"]);
  expect(await page.evaluate<string>(`document.querySelector("main .card .message").textContent`)).toContain(`This PRD's own settings at ${own} isn't valid JSON.`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main button")].map(b => b.textContent.trim())`)).toEqual(["Use my defaults here"]);
  await press(page, "Use my defaults here");
  await waitFor(() => !existsSync(own));
  await page.waitFor(`document.querySelector('input[name="fallback"]') !== null`);
  expect(await title(page)).toEqual(["Kiln settings · every PRD on this computer", "Model defaults"]);
  // The refused save lost nothing: the person's change is still pending, now over the defaults the PRD follows.
  expect(await chosen(page, "fallback")).toBe("everything");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(false);
  await press(page, "Discard", "[data-save-bar]");
  await page.waitFor(saveDisabled);
  expect(await chosen(page, "fallback")).toBe("threshold");

  // Model defaults stop parsing: Restore writes at once, leaves every setting at Kiln's choice, and says the fallback is now off.
  writeFileSync(defaults, "{ broken");
  await page.waitFor(`document.querySelector('section[aria-label="Model defaults can\\'t be read"]') !== null`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main button")].map(b => b.textContent.trim())`)).toEqual(["Restore Kiln's defaults"]);
  await press(page, "Restore Kiln's defaults");
  await waitFor(() => { try { return (json(defaults) as { schemaVersion: number }).schemaVersion === 4; } catch { return false; } });
  expect(json(defaults)).toEqual({ schemaVersion: 4 });
  await page.waitFor(`document.querySelector('input[name="fallback"]:checked')?.value === "never"`);
  expect(await page.evaluate<string>(`document.querySelector("main .notice").textContent`)).toBe("Kiln's defaults are restored, and the fallback is now off.");

  // A saved one model its agent no longer offers: the editor shows the first model it can, which is its own adjustment and not a
  // change the person made, so nothing is waiting to be saved and the way back isn't refused.
  writeSettings(h!.env, { mode: "one_model", oneModel: { agentId: "claude_code", family: "retired", effort: "high" } });
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  expect(await page.evaluate<string>(`document.querySelector("[data-one-model] .message").textContent`)).toMatch(/^Claude Code doesn.t offer Retired/);
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);
  expect(await bar(page)).toBe("Save changes for Every PRD on this computer This PRD only Save");
  // Picking a model is the person's change.
  await pick(page, "[data-one-model]", 0, "sonnet");
  await page.waitFor(`!${saveDisabled}`);
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => (json(defaults) as { oneModel?: { family: string } }).oneModel?.family === "sonnet");
  expect(json(defaults)).toEqual({ schemaVersion: 4, mode: "one_model", oneModel: { agentId: "claude_code", family: "sonnet", effort: "high" } });
  // The browser logs each read of an unreadable file, which the route answers 409; nothing else went wrong.
  expect(page.problems.filter(problem => !/status of 409 \(Conflict\) .*\/api\/model-defaults$/.test(problem))).toEqual([]);
  expect(page.problems.length).toBeGreaterThan(0);
});

it("requires a named Cursor selection and preserves the complete second preset through Cancel, promotion, Discard and Save", async () => {
  const { h, page, json, defaults } = await opened(h => {
    const cmd = installCursorPicker(h.sandbox.root);
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { cursor: cmd, codex: codex.executable });
  });
  const row = '[data-row="standard"]';
  const selector = `${row} select`;
  const add = async () => {
    await press(page, "Add Fallback 2", row);
    await page.waitFor(`document.querySelector('${row} input[type="search"]') !== null`);
    expect(await page.evaluate<string>(`document.querySelector('${selector}').value`)).toBe("");
    await page.evaluate(`(() => { const input = document.querySelector('${row} input[type="search"]'); input.value = "claude-opus-4-8"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page.waitFor(`[...document.querySelector('${selector}').options].some(o => o.value.includes("context=1m"))`);
    const options = await page.evaluate<string[]>(`[...document.querySelector('${selector}').options].map(o => o.value).filter(Boolean)`);
    expect(options.sort()).toEqual(["claude-opus-4-8[context=1m,fast=false]", "claude-opus-4-8[context=300k,fast=false]"]);
    const labels = await page.evaluate<string[]>(`[...document.querySelector('${selector}').options].filter(o => o.value).map(o => o.textContent)`);
    expect(labels).toEqual(expect.arrayContaining([expect.stringMatching(/context=300k.*fast=false/), expect.stringMatching(/context=1m.*fast=false/)]));
    await pick(page, row, 0, options[0]!);
  };
  await add();
  await press(page, "Cancel", ".row-actions");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);
  await add();
  await press(page, "Done", ".row-actions");
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => existsSync(defaults));
  const cursor = { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false } };
  expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [{ agentId: "codex" }, cursor] } } });
  const remove = async () => {
    await press(page, "Remove", row);
    await press(page, "Done", ".row-actions");
  };
  await remove();
  await press(page, "Discard", "[data-save-bar]");
  expect(await sideOf(page, "standard", 1)).toContain("Codex");
  await remove();
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => (json(defaults) as { rows: { standard: { fallbacks: unknown[] } } }).rows.standard.fallbacks.length === 1);
  expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [cursor] } } });
  // A real browser refresh clears stale catalog entries while retaining the saved preset.
  for (const [state, message] of [["signed-out", "sign in to cursor"], ["unreadable", "catalog"], ["empty", "no verified named models"]] as const) {
    await page.waitFor(`!${button("Refresh models")}.disabled`);
    h.env.KILN_CURSOR_FIXTURE = state;
    await press(page, "Refresh models");
    await page.waitFor(`document.querySelector('${row} .message')?.textContent.toLowerCase().includes(${JSON.stringify(message)})`);
    expect(await sideOf(page, "standard", 1)).toContain("context=1m");
    // A sign-in failure, an unreadable catalog and an empty one are each told apart from a missing CLI.
    expect(await page.evaluate<string>(`document.querySelector('${row} .message').textContent`)).not.toContain("Install Cursor CLI");
    expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [cursor] } } });
    await page.waitFor(`!${button("Refresh models")}.disabled`);
  }
  delete h.env.KILN_CURSOR_FIXTURE;
  await press(page, "Refresh models");
  await page.waitFor(`document.querySelector('${row} .message') === null`);
  await page.waitFor(`!${button("Refresh models")}.disabled`);
  Object.assign(h.tools, { cursor: defaults + ".missing-agent" });
  await press(page, "Refresh models");
  await page.waitFor(`document.querySelector('${row} .message')?.textContent.includes("Install Cursor CLI")`);
  expect(await sideOf(page, "standard", 1)).toContain("context=1m");
  await page.waitFor(`!${button("Remove", row)}.disabled`);
  await remove();
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => (json(defaults) as { rows: { standard: { fallbacks: unknown[] } } }).rows.standard.fallbacks.length === 0);
  await page.waitFor(`!${button("Add Fallback 1", row)}?.disabled && ${button("Add Fallback 1", row)} !== undefined`);
  await press(page, "Add Fallback 1", row);
  await page.waitFor(`document.querySelector('${selector}')?.value === "sol"`);
  await press(page, "Done", ".row-actions");
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => (json(defaults) as { rows: { standard: { fallbacks: unknown[] } } }).rows.standard.fallbacks.length === 1);
  expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [{ agentId: "codex", family: "sol" }] } } });
  expect(page.problems).toEqual([]);
});

// AC-CHOICE-02: Cancel restores only the row edit; another row's unsaved change stays in the page draft until Save or Discard.
it("restores only the edited row on Cancel, keeping another row's unsaved change for Save", async () => {
  const { page, json, defaults } = await opened(h => {
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root), codex: codex.executable });
  });
  const choices = (name: string) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-row="${name}"] .side .choice')].map(choice => choice.textContent.trim())`);
  const standard = '[data-row="standard"]';
  const standardSaved = await choices("standard");
  const mechanicalSaved = await choices("mechanical");
  expect(standardSaved).toHaveLength(2);
  expect(mechanicalSaved[1]).toContain("Codex");
  // An unsaved change to the Mechanical row: its only fallback removed.
  await press(page, "Remove", '[data-row="mechanical"]');
  await press(page, "Done", ".row-actions");
  await page.waitFor(`!${saveDisabled}`);
  const mechanicalDraft = await choices("mechanical");
  expect(mechanicalDraft).toEqual([mechanicalSaved[0]]);
  // Add Fallback 2 to Standard, pick a Cursor preset, then Cancel.
  await press(page, "Add Fallback 2", standard);
  await page.waitFor(`document.querySelector('${standard} input[type="search"]') !== null`);
  await page.evaluate(`(() => { const input = document.querySelector('${standard} input[type="search"]'); input.value = "claude-opus-4-8"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await page.waitFor(`[...document.querySelector('${standard} select').options].some(o => o.value.includes("context=1m"))`);
  await pick(page, standard, 0, "claude-opus-4-8[context=1m,fast=false]");
  await press(page, "Cancel", ".row-actions");
  await page.waitFor(`document.querySelector('${standard} input[type="search"]') === null`);
  expect(await choices("standard")).toEqual(standardSaved);
  expect(await choices("mechanical")).toEqual(mechanicalDraft);
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(false);
  expect(existsSync(defaults)).toBe(false);
  // Save writes the Mechanical change and nothing for Standard.
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => existsSync(defaults));
  const saved = json(defaults) as { rows: Record<string, { fallbacks?: unknown[] }> };
  expect(saved.rows.mechanical?.fallbacks).toEqual([]);
  expect(saved.rows.standard).toBeUndefined();
  expect(page.problems).toEqual([]);
});

it("saves a first named choice on a Cursor-only computer and restores the empty picker", async () => {
  const { page, json, defaults } = await opened(h => {
    const missing = h.sandbox.root + "/missing-agent";
    Object.assign(h.tools, { claude: missing, codex: missing, cursor: installCursorPicker(h.sandbox.root) });
  });
  const select = 'document.querySelector("[data-one-model] select")';
  await page.waitFor(`${select}?.value === ""`);
  expect(await chosen(page, "mode")).toBe("one_model");
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);
  await pick(page, "[data-one-model]", 0, "claude-opus-4-8[context=300k,fast=false]");
  await page.waitFor(`!${saveDisabled}`);
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => existsSync(defaults));
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", fast: false } } });
  await page.waitFor(saveDisabled);
  await press(page, "Restore Kiln's defaults");
  await page.waitFor(`!${saveDisabled}`);
  await press(page, "Save", "[data-save-bar]");
  await waitFor(() => Object.keys(json(defaults) as object).length === 1);
  expect(json(defaults)).toEqual({ schemaVersion: 4 });
  await page.waitFor(`${select}?.value === "" && ${saveDisabled}`);
  expect(page.problems).toEqual([]);
});

it("keeps the saved Cursor preset visible in both one-model editors when access changes", async () => {
  const preset = "claude-opus-4-8[context=1m,fast=false]";
  const { h, page, defaults } = await opened(h => {
    Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) });
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false } } });
  });
  const original = readFileSync(defaults, "utf8");
  const editor = `document.querySelector('[aria-label="One model for everything"]')`;
  await page.waitFor(`${editor}?.querySelector("select")?.value === ${JSON.stringify(preset)}`);
  for (const [state, remedy] of [["signed-out", "Sign in to Cursor"], ["unreadable", "catalog"], ["empty", "no verified named models"], ["missing", "Install Cursor CLI"]] as const) {
    if (state === "missing") Object.assign(h.tools, { cursor: defaults + ".missing-agent" });
    else h.env.KILN_CURSOR_FIXTURE = state;
    await page.waitFor(`!${button("Refresh models")}.disabled`);
    await press(page, "Refresh models");
    await page.waitFor(`document.querySelector("[data-one-model]").innerText.includes(${JSON.stringify(remedy)})`);
    expect(await page.evaluate<string>(`${editor}.innerText`)).toContain(preset);
    if (state !== "missing") expect(await page.evaluate<string>(`document.querySelector("[data-one-model]").innerText`)).not.toContain("Install Cursor CLI");
    expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);
  }
  await page.evaluate('document.querySelector("a.back").click()');
  const prdEditor = `document.querySelector('[aria-label="One model for this PRD"]')`;
  await page.waitFor(`${prdEditor}?.querySelector(".problem")`);
  expect(await page.evaluate<string>(`${prdEditor}.innerText`)).toContain(preset);
  expect(readFileSync(defaults, "utf8")).toBe(original);
  expect(page.problems).toEqual([]);
});

// AC-MODEL-01: the one-model, tier and activity editors each start a new Cursor choice empty,
// list no automatic router, and find the account's named configurations by display name or by
// exact ID; the control API refuses Auto, the default router and a router alias, saving nothing.
it("searches named Cursor models by display name and exact ID in every editor, starting empty and refusing Auto and routers", async () => {
  const { h, page, defaults } = await opened(h => {
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root), codex: codex.executable });
    // A display name sharing no word with the ID, speed variants, a named variant with its own name,
    // two effort values, and a family-shaped router in the catalog.
    Object.assign(h.env, { KILN_CURSOR_FIXTURE_NAME: "Sage Writer", KILN_CURSOR_FIXTURE_SPEEDS: "1", KILN_CURSOR_FIXTURE_VARIANTS: "1", KILN_CURSOR_FIXTURE_ROUTER: "1" });
  });
  // Every verified configuration is its own result: each named variant at each context, effort and speed.
  const presets = (model: string) => ["1m", "300k"].flatMap(context => ["high", "medium"].flatMap(effort => ["false", "true"].map(fast => `${model}[context=${context},effort=${effort},fast=${fast}]`)));
  const both = presets("claude-opus-4-8");
  const variant = presets("claude-opus-4-8-thinking");
  const values = (scope: string) => page.evaluate<string[]>(`[...document.querySelector(${JSON.stringify(`${scope} select`)}).options].map(o => o.value).filter(Boolean).sort()`);
  const search = async (scope: string, text: string, expected: string[]) => {
    await page.evaluate(`(() => { const input = document.querySelector(${JSON.stringify(`${scope} input[type="search"]`)}); input.value = ${JSON.stringify(text)}; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page.waitFor(`JSON.stringify([...document.querySelector(${JSON.stringify(`${scope} select`)}).options].map(o => o.value).filter(Boolean).sort()) === ${JSON.stringify(JSON.stringify(expected))}`);
  };
  // A new Cursor choice is empty and lists named configurations only, never Auto or a router.
  const startsEmpty = async (scope: string) => {
    await page.waitFor(`document.querySelector(${JSON.stringify(`${scope} input[type="search"]`)}) !== null`);
    expect(await page.evaluate<string>(`document.querySelector(${JSON.stringify(`${scope} select`)}).value`)).toBe("");
    const listed = await values(scope);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter(value => /^(auto|default)\b|router/i.test(value))).toEqual([]);
  };
  // Each result's label names its model and the settings that tell it apart, effort included.
  const labels = (scope: string) => page.evaluate<string[]>(`[...document.querySelector(${JSON.stringify(`${scope} select`)}).options].filter(o => o.value).map(o => o.textContent.trim())`);
  const distinct = async (scope: string, name: string, count: number) => {
    const shown = await labels(scope);
    expect(new Set(shown).size).toBe(count);
    for (const effort of ["effort=high", "effort=medium"]) expect(shown.filter(label => label.startsWith(name + " · ") && label.includes(effort))).toHaveLength(count / 2);
  };
  const editors = async (scope: string) => {
    await startsEmpty(scope);
    await search(scope, "Sage Writer", both);
    await distinct(scope, "Sage Writer", both.length);
    await search(scope, "Quill Thinker", variant);
    await distinct(scope, "Quill Thinker", variant.length);
    await search(scope, both[0]!, [both[0]!]);
    await search(scope, variant[3]!, [variant[3]!]);
    await search(scope, "auto", []);
    await search(scope, "Opus Router", []);
    await search(scope, "claude-opus-4-8-router", []);
  };

  // The control API refuses Auto, the default router and a router alias for every target, and nothing is saved.
  const post = (path: string, body: unknown) => page.evaluate<number>(`fetch(${JSON.stringify(path)}, { method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": ${JSON.stringify(h.engine.record.token)} }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.status)`);
  // The router the catalog lists is refused too, and so is a Cursor choice with no model.
  const routers = [{ model: "auto", parameters: {} }, { model: "default", parameters: {} }, { model: "claude-opus-4-8-router", parameters: { context: "300k" } }];
  for (const router of routers) {
    const cursor = { agentId: "cursor", ...router };
    for (const changes of [{ mode: "one_model", oneModel: cursor }, { rows: { standard: { first: cursor } } }, { rows: { standard: { fallbacks: [{ agentId: "codex", family: "sol" }, cursor] } } }]) {
      const status = await post("/api/model-defaults", { save: { target: "every_prd", changes } });
      expect(status, `${router.model} ${JSON.stringify(changes)}`).toBe(422);
    }
    const status = await post("/api/model", { target: { phase: "3" }, choice: cursor });
    expect(status, `/api/model ${router.model}`).toBe(422);
  }
  const empty = { agentId: "cursor", model: "", parameters: {} };
  for (const changes of [{ mode: "one_model", oneModel: empty }, { rows: { standard: { first: empty } } }]) expect(await post("/api/model-defaults", { save: { target: "every_prd", changes } }), JSON.stringify(changes)).toBe(400);
  expect(await post("/api/model", { target: { phase: "3" }, choice: empty })).toBe(400);
  expect(existsSync(defaults)).toBe(false);
  expect(h.engine.record.settings.modelChoices.phases["3"] ?? "default").toBe("default");

  // The single-model editor.
  await choose(page, "mode", "one_model");
  await page.waitFor(`document.querySelector("[data-one-model]") !== null`);
  await page.evaluate(`document.querySelector('[data-one-model] input[type="radio"][value="cursor"]').click()`);
  await editors("[data-one-model]");
  // On this mixed installation too, the empty Cursor choice can't be saved.
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);
  await press(page, "Discard", "[data-save-bar]");
  await page.waitFor(saveDisabled);

  // A tier's editor.
  const row = '[data-row="standard"]';
  const sides = () => page.evaluate<string[]>(`[...document.querySelectorAll('${row} .side .choice')].map(choice => choice.textContent.trim())`);
  const savedSides = await sides();
  await press(page, "Add Fallback 2", row);
  await editors(row);
  // Done with the Cursor position left empty is refused with the reason, and nothing is saved.
  await press(page, "Done", ".row-actions");
  await page.waitFor(`document.querySelector(".row-actions .message")?.textContent.includes("Choose a named model for each position.")`);
  await press(page, "Cancel", ".row-actions");
  await page.waitFor(`document.querySelector('${row} input[type="search"]') === null`);
  expect(await sides()).toEqual(savedSides);
  expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);

  // The activity editor: a phase's Change.
  await page.evaluate('document.querySelector("a.back").click()');
  const phase = 'li.phase[data-phase="3"]';
  await page.waitFor(`[...document.querySelectorAll(${JSON.stringify(`${phase} button`)})].some(b => b.textContent.trim() === "Change" && !b.disabled)`);
  await press(page, "Change", phase);
  await page.waitFor(`document.querySelector(${JSON.stringify(`${phase} input[type="radio"][value="cursor"]`)}) !== null`);
  await page.evaluate(`document.querySelector(${JSON.stringify(`${phase} input[type="radio"][value="cursor"]`)}).click()`);
  await editors(phase);
  expect(await page.evaluate<boolean>(`[...document.querySelectorAll(${JSON.stringify(`${phase} button`)})].find(b => b.textContent.trim() === "Done").disabled`)).toBe(true);
  // The only console problems are the refusals the test asked for.
  expect(page.problems.filter(problem => !/status of 4(00|22) .*\/api\/model(-defaults)?$/.test(problem))).toEqual([]);
});

// AC-MODEL-05: a saved preset the account no longer offers stays on the page, with the
// replacement remedy, through Refresh models, and the file is left as it was.
it("keeps a withdrawn saved Cursor preset visible with its remedy, through Refresh models, until changed", async () => {
  const withdrawn = "claude-opus-4-8[context=2m,fast=false]";
  const { page, defaults } = await opened(h => {
    Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) });
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "2m", fast: false } } });
  });
  const original = readFileSync(defaults, "utf8");
  const shown = async () => {
    await page.waitFor(`document.querySelector("[data-one-model]")?.innerText.includes("no longer offers")`);
    const text = await page.evaluate<string>(`document.querySelector("[data-one-model]").innerText.replace(/\\s+/g, " ")`);
    expect(text).toContain(withdrawn);
    expect(text).toContain(`Cursor no longer offers ${withdrawn} on this account. Refresh models or choose a replacement.`);
    // The editor holds the saved preset, not a substitute the account still offers.
    expect(await page.evaluate<string>(`document.querySelector("[data-one-model] select").value`)).toBe("");
    expect(await page.evaluate<boolean>(saveDisabled)).toBe(true);
  };
  await shown();
  await page.waitFor(`!${button("Refresh models")}.disabled`);
  await press(page, "Refresh models");
  await page.waitFor(`!${button("Refresh models")}.disabled`);
  await shown();
  expect(readFileSync(defaults, "utf8")).toBe(original);
  expect(page.problems).toEqual([]);
});
