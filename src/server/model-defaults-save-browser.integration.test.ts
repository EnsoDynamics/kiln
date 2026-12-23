// Saving on Model defaults in real Chrome against a real engine and real settings files (Kiln
// Accounts and Usage AC-VIEW-01 to AC-VIEW-08, AC-NAME-01; mockups 5 to 8, 10 H to J and 12), from
// the built view under Kiln's Content Security Policy. A panel switches between the settings for
// every PRD and this PRD's, and the page opens on the ones the PRD runs on. Every change is saved
// at once to the view's file, one save at a time in order, with the page's controls disabled while
// one is in flight, and the status line says where it went. Restore asks first, and a file that
// can't be read gives way to a notice with the one write its view allows. The page reads its
// settings after it mounts, so only a real browser shows any of it.
//
// To hold a save in flight, or to see a refusal no real file produces, a test wraps the page's
// fetch: a held save still goes to the real server once released.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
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

/** Model defaults, opened from Customer returns' page by the Models card's link, with the files as `before` wrote them. */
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
  const link = `[...document.querySelectorAll("a")].find(a => a.textContent.trim() === "Change models")`;
  await page.waitFor(`${link} !== undefined`);
  await page.evaluate(`${link}.click()`);
  await page.waitFor(`document.querySelector('input[name="mode"]') !== null || document.querySelector("[data-unreadable]") !== null`);
  const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;
  return { h, page, defaults: modelDefaultsPath(h.env), own: prdSettingsPath(h.stateDirectory), json };
}

const button = (label: string, scope = "main") => `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
/** Waits for the button to render, since a press can follow the change that shows it, then clicks it. */
const press = async (page: BrowserPage, label: string, scope?: string) => {
  await page.waitFor(`!!${button(label, scope)}`);
  return page.evaluate(`(() => { ${button(label, scope)}.click(); return true; })()`);
};
// Settings files change before the save that wrote them returns. Until it does, a click on a radio or the view switch is ignored.
const choose = async (page: BrowserPage, name: string, value: string) => {
  const radio = `document.querySelector('input[name="${name}"][value="${value}"]')`;
  await page.waitFor(`${radio}?.disabled === false`);
  await page.evaluate(`${radio}.click()`);
};
const chosen = (page: BrowserPage, name: string) => page.evaluate<string>(`document.querySelector('input[name="${name}"]:checked').value`);
const pick = (page: BrowserPage, scope: string, index: number, value: string) => page.evaluate(`(() => { const select = document.querySelectorAll(${JSON.stringify(`${scope} select`)})[${index}]; select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
const words = (page: BrowserPage, selector: string) => page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, " ").trim() ?? ""`);
const status = (page: BrowserPage) => words(page, "[data-status]");
const inView = (page: BrowserPage) => page.evaluate<string>(`document.querySelector('[data-view][aria-checked="true"]').dataset.view`);
const switchTo = async (page: BrowserPage, view: "every_prd" | "this_prd") => {
  const button = `document.querySelector('[data-view="${view}"]')`;
  await page.waitFor(`${button}?.disabled === false`);
  await page.evaluate(`${button}.click()`);
};
const statusIs = (text: string) => `document.querySelector("[data-status]")?.innerText.replace(/\\s+/g, " ").trim() === ${JSON.stringify(text)}`;
const cell = (row: string, position: string) => `document.querySelector('button[aria-label="Change ${row} ${position}"]')`;
const sides = (page: BrowserPage, row: string) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-row="${row}"] .side .cellbtn:not(.add)')].map(cell => cell.querySelector(".cagent").textContent.trim() + " · " + cell.querySelector(".cmodel").textContent.trim())`);
const refresh = (page: BrowserPage) => page.evaluate(`(() => { document.querySelector("[data-accounts] button[data-refresh]").click(); return true; })()`);
const refreshable = `document.querySelector("[data-accounts] button[data-refresh]")?.disabled === false`;
/** Wraps the page's fetch of a save: `hold` keeps each one until `release`, and `refuse` answers in the server's place. */
const GATE = `(() => { if (window.__gate) return true; const real = window.fetch.bind(window); const gate = window.__gate = { hold: false, refuse: undefined, held: [], sent: [] };
  window.fetch = (url, init) => {
    if (!init || init.method !== "POST" || !String(url).endsWith("/api/model-defaults")) return real(url, init);
    gate.sent.push(JSON.parse(init.body));
    if (gate.refuse) return Promise.resolve(new Response(JSON.stringify({ ok: false, reason: gate.refuse }), { status: 500, headers: { "Content-Type": "application/json" } }));
    return gate.hold ? new Promise(resolve => gate.held.push(() => resolve(real(url, init)))) : real(url, init);
  }; return true; })()`;
const release = (page: BrowserPage) => page.evaluate(`(() => { window.__gate.held.shift()(); return true; })()`);
/** Types into an agent's threshold field as a person does, leaving it only when `leave` is given. */
const typeThreshold = (page: BrowserPage, agentId: string, value: string, leave = false) => page.evaluate(`(() => { const input = document.querySelector('[data-threshold-agent="${agentId}"] input'); input.focus(); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true })); ${leave ? "input.blur();" : ""} return true; })()`);

it("opens on the settings the PRD runs on, saves each change at once to the view's file, and says where it went (AC-VIEW-01, AC-VIEW-02, AC-VIEW-06, AC-VIEW-07, AC-VIEW-08, AC-NAME-01)", async () => {
  const { page, defaults, own, json } = await opened();
  // The title, then the panel: Every PRD on this computer in view, as the PRD follows the defaults (mockup 5).
  const titles = `[document.querySelector("main .eyebrow").textContent.trim(), document.querySelector("h1").textContent.trim()]`;
  expect(await page.evaluate<string[]>(titles)).toEqual(["Kiln settings", "Model defaults"]);
  expect(await page.evaluate<boolean>(`!!(document.querySelector("h1").compareDocumentPosition(document.querySelector("[data-scope]")) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
  expect(await words(page, "[data-scope] .scope-top")).toBe("Show and save settings for Every PRD on this computer This PRD only Changes are saved as you make them");
  expect(await inView(page)).toBe("every_prd");
  expect(await words(page, "[data-scope-line]")).toBe("These are your defaults. This PRD (Customer returns) follows them.");
  expect(await page.evaluate<boolean>(`document.querySelector("[data-scope]").classList.contains("marked")`)).toBe(false);
  // The mode is named for what it does (AC-NAME-01).
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll(".pick")].map(label => label.textContent.trim())`)).toEqual(["Model for each kind of work", "One model for everything"]);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll('.head [role="columnheader"]')].map(header => header.textContent.trim())`)).toEqual(["Work", "First choice", "Fallback 1", "Fallback 2"]);

  // The panel stays in view as the page scrolls.
  const scrolled = await page.evaluate<{ y: number; top: number; bottom: number; height: number }>(`(() => { window.scrollTo(0, document.documentElement.scrollHeight); const box = document.querySelector("[data-scope]").getBoundingClientRect(); return { y: window.scrollY, top: box.top, bottom: box.bottom, height: window.innerHeight }; })()`);
  expect(scrolled.y).toBeGreaterThan(200);
  expect(scrolled.top).toBeGreaterThanOrEqual(0);
  expect(scrolled.bottom).toBeLessThanOrEqual(scrolled.height);
  await page.evaluate(`window.scrollTo(0, 0)`);

  // A change in Every PRD on this computer is saved to Model defaults at once.
  await choose(page, "fallback", "everything");
  await waitFor(() => existsSync(defaults));
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "everything" } });
  expect(existsSync(own)).toBe(false);
  await page.waitFor(statusIs("Saved for every PRD on this computer"));
  expect(await page.evaluate<boolean>(`document.querySelector("[data-status] svg") !== null`)).toBe(true);

  // This PRD only: the panel is marked, says the PRD follows the defaults, and the status line starts again.
  await switchTo(page, "this_prd");
  await page.waitFor(`document.querySelector("[data-scope]").classList.contains("marked") && document.querySelector('input[name="fallback"]') !== null`);
  expect(await page.evaluate<string>(`getComputedStyle(document.querySelector("[data-scope]")).borderTopColor`)).toBe("rgb(226, 105, 79)");
  expect(await words(page, "[data-scope-line]")).toBe("This PRD (Customer returns) follows your defaults. A change made here gives it its own settings, and every other PRD keeps your defaults.");
  expect(await status(page)).toBe("Changes are saved as you make them");
  // The title and the line above it stay as they were: the switch says which settings are in view.
  expect(await page.evaluate<string[]>(titles)).toEqual(["Kiln settings", "Model defaults"]);

  // A change here gives the PRD its own settings, and Model defaults keep theirs.
  await choose(page, "fallback", "never");
  await waitFor(() => existsSync(own));
  expect(json(own)).toMatchObject({ schemaVersion: 6, fallback: { use: "never" } });
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "everything" } });
  await page.waitFor(statusIs("Saved for this PRD only (Customer returns)"));
  expect(await words(page, "[data-scope] .scope-line")).toBe("This PRD (Customer returns) has its own settings. Every other PRD keeps your defaults. Use my defaults here");

  // A change that leaves its own settings the same as the defaults removes them (mockup 8).
  await choose(page, "fallback", "everything");
  await waitFor(() => !existsSync(own));
  await page.waitFor(statusIs("Saved. This PRD (Customer returns) follows your defaults again"));
  expect(await words(page, "[data-scope-line]")).toMatch(/^This PRD \(Customer returns\) follows your defaults\./);

  // Done always sends its position: unchanged, the PRD still follows the defaults.
  await page.evaluate(`${cell("Standard", "First choice")}.click()`);
  await page.waitFor(`document.querySelector('[data-editor="standard:first"]') !== null`);
  await press(page, "Done", '[data-editor="standard:first"]');
  await page.waitFor(statusIs("Saved. This PRD (Customer returns) still follows your defaults"));
  expect(existsSync(own)).toBe(false);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-editor]") === null`)).toBe(true);

  // Every PRD in view says the PRD keeps its own settings, once it has them.
  await choose(page, "fallback", "never");
  await waitFor(() => existsSync(own));
  await page.waitFor(statusIs("Saved for this PRD only (Customer returns)"));
  await switchTo(page, "every_prd");
  await page.waitFor(`document.querySelector('input[name="fallback"]:checked')?.value === "everything"`);
  expect(await words(page, "[data-scope-line]")).toBe("These are your defaults. This PRD (Customer returns) has its own settings and keeps them.");
  expect(await status(page)).toBe("Changes are saved as you make them");
  expect(await page.evaluate<boolean>(`document.querySelector("[data-scope]").classList.contains("marked")`)).toBe(false);

  // The page opens on the settings the PRD runs on: its own (AC-VIEW-06).
  const reopened = await chrome!.open(`${server!.address}/model-defaults`, { width: 1200 });
  await reopened.waitFor(`document.querySelector('input[name="fallback"]') !== null`);
  expect(await inView(reopened)).toBe("this_prd");
  expect(await chosen(reopened, "fallback")).toBe("never");

  // Use my defaults here removes them at once, and says the PRD follows the defaults again.
  await switchTo(page, "this_prd");
  await page.waitFor(`${button("Use my defaults here")} !== undefined`);
  await press(page, "Use my defaults here");
  await waitFor(() => !existsSync(own));
  await page.waitFor(statusIs("Saved. This PRD (Customer returns) follows your defaults again"));
  expect(await chosen(page, "fallback")).toBe("everything");
  // The other tab redraws from the files too, still showing This PRD only.
  await reopened.waitFor(`document.querySelector('input[name="fallback"]:checked')?.value === "everything"`);
  expect(await inView(reopened)).toBe("this_prd");
  expect(page.problems).toEqual([]);
  expect(reopened.problems).toEqual([]);
});

it("disables the page's controls while a save is in flight, and sends changes made meanwhile in order, after it (AC-VIEW-02)", async () => {
  const { page, defaults, json } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold" } }));
  await page.evaluate(GATE);
  await page.evaluate(`window.__gate.hold = true`);
  const disabled = () => page.evaluate<boolean[]>(`[
    document.querySelector('input[name="mode"]').disabled, document.querySelector('input[name="fallback"][value="everything"]').disabled,
    document.querySelector('[data-view="this_prd"]').disabled, ${cell("Standard", "First choice")}.disabled,
    document.querySelector("[data-accounts] button[data-refresh]").disabled, ${button("Restore Kiln's defaults")}.disabled]`);
  expect(await disabled()).toEqual([false, false, false, false, false, false]);
  await choose(page, "fallback", "never");
  await page.waitFor(`window.__gate.held.length === 1`);
  expect(await disabled()).toEqual([true, true, true, true, true, true]);
  // Shown as picked while it is saved, and nothing written yet.
  expect(await chosen(page, "fallback")).toBe("never");
  expect((json(defaults) as { fallback: { use: string } }).fallback.use).toBe("threshold");
  await release(page);
  await page.waitFor(`document.querySelector('input[name="mode"]').disabled === false`);
  expect((json(defaults) as { fallback: { use: string } }).fallback.use).toBe("never");
  await page.waitFor(statusIs("Saved for every PRD on this computer"));

  // A threshold's save disables nothing, and a change made while it is in flight waits for its answer.
  await page.evaluate(`window.__gate.hold = false`);
  await choose(page, "fallback", "threshold");
  await page.waitFor(`document.querySelector('[data-threshold-agent="claude_code"] input') !== null && document.querySelector('input[name="mode"]').disabled === false`);
  await page.evaluate(`window.__gate.hold = true; window.__gate.sent = []`);
  await typeThreshold(page, "claude_code", "90", true);
  await page.waitFor(`window.__gate.held.length === 1`);
  expect(await page.evaluate<boolean>(`document.querySelector('input[name="fallback"][value="everything"]').disabled`)).toBe(false);
  await choose(page, "fallback", "everything");
  // The second change isn't sent until the first has answered.
  expect(await page.evaluate<number>(`window.__gate.sent.length`)).toBe(1);
  await release(page);
  await page.waitFor(`window.__gate.held.length === 1`);
  await release(page);
  await waitFor(() => (json(defaults) as { fallback: { use: string } }).fallback.use === "everything");
  expect(await page.evaluate<unknown[]>(`window.__gate.sent`)).toEqual([
    { save: { target: "every_prd", changes: { fallback: { thresholds: { claude_code: 90 } } } } },
    { save: { target: "every_prd", changes: { fallback: { use: "everything" } } } },
  ]);
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "everything", thresholds: { claude_code: 90, codex: 95, cursor: 95 } } });

  // A refused change leaves its control showing the settings as last read, with the reason in the status line.
  await page.evaluate(`window.__gate.hold = false; window.__gate.refuse = "Kiln could not write Model defaults."`);
  await choose(page, "fallback", "never");
  await page.waitFor(statusIs("Kiln could not write Model defaults."));
  await page.waitFor(`document.querySelector('input[name="fallback"]:checked')?.value === "everything"`);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-status] svg") === null`)).toBe(true);
  expect(page.problems).toEqual([]);
});

it("settles the page when it is left: the Kiln mark and the buttons back wait for a threshold's save, and browser Back sends it without waiting (AC-VIEW-03)", async () => {
  const { page, defaults, json } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold" } }));
  const threshold = () => (json(defaults) as { fallback: { thresholds?: Record<string, number> } }).fallback.thresholds?.claude_code;
  await page.waitFor(`document.querySelector('[data-threshold-agent="claude_code"] input') !== null`);

  // Browser Back: a cell's editor left open is dropped, and a threshold typed and never left is sent.
  await page.evaluate(`${cell("Standard", "First choice")}.click()`);
  await page.waitFor(`document.querySelector('[data-editor="standard:first"]') !== null`);
  await typeThreshold(page, "claude_code", "70");
  await page.navigate("history.back()");
  await page.waitFor(`location.pathname === "/customer-returns"`);
  await waitFor(() => threshold() === 70);
  await page.evaluate(`history.forward()`);
  await page.waitFor(`document.querySelector('[data-threshold-agent="claude_code"] input')?.value === "70"`);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-editor]") === null`)).toBe(true);

  // The Kiln mark saves a threshold being typed first, then goes.
  await typeThreshold(page, "claude_code", "85");
  // Closing or reloading the tab doesn't ask first: the page holds no draft.
  expect(await page.evaluate<boolean>(`(() => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; })()`)).toBe(false);
  await page.evaluate(`document.querySelector("header a.kiln").click()`);
  await page.waitFor(`location.pathname === "/customer-returns"`);
  expect(threshold()).toBe(85);

  // A threshold that fails the page's check is dropped, and the button back goes at once.
  await page.evaluate(`([...document.querySelectorAll("a")].find(a => a.textContent.trim() === "Change models")).click()`);
  await page.waitFor(`document.querySelector('[data-threshold-agent="claude_code"] input')?.value === "85"`);
  await typeThreshold(page, "claude_code", "0");
  await page.evaluate(`document.querySelector("[data-back]").click()`);
  // Back to the tab it was opened from (Kiln Follow Your Run UI AC-BACK-01).
  await page.waitFor(`location.pathname + location.search === "/customer-returns?tab=models"`);
  expect(threshold()).toBe(85);

  // The button at the foot is named for the PRD and goes back to it.
  await page.evaluate(`([...document.querySelectorAll("a")].find(a => a.textContent.trim() === "Change models")).click()`);
  await page.waitFor(`${button("Back to Customer returns")} !== undefined`);
  await press(page, "Back to Customer returns");
  await page.waitFor(`location.pathname === "/customer-returns"`);
  expect(page.problems).toEqual([]);
});

it("saves the one model's effort, model and agent each as it is picked, to the file of the view in front (AC-VIEW-02)", async () => {
  const { page, defaults, own, json } = await opened(h => {
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { codex: codex.executable });
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "medium" } });
  });
  const one = (path: string) => (json(path) as { oneModel: Record<string, unknown> }).oneModel;
  const idle = `document.querySelector('[data-one-model] select')?.disabled === false`;
  await page.waitFor(`document.querySelectorAll("[data-one-model] select").length === 2 && ${idle}`);
  // The effort, at once.
  await pick(page, "[data-one-model]", 1, "high");
  await waitFor(() => one(defaults).effort === "high");
  expect(json(defaults)).toEqual({ schemaVersion: 6, mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "high" } });
  await page.waitFor(statusIs("Saved for every PRD on this computer"));
  // The model, at once.
  await page.waitFor(idle);
  await pick(page, "[data-one-model]", 0, "sonnet");
  await waitFor(() => one(defaults).family === "sonnet");
  expect(one(defaults)).toMatchObject({ agentId: "claude_code", family: "sonnet" });
  // The agent, at once.
  await page.waitFor(idle);
  await page.evaluate(`document.querySelector('[data-one-model] .opt[data-agent="codex"]').click()`);
  await waitFor(() => one(defaults).agentId === "codex");
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: { agentId: "codex", family: "sol" } });
  expect(existsSync(own)).toBe(false);
  // In This PRD only, a pick goes to the PRD's own settings, and Model defaults keep theirs.
  await page.waitFor(`${idle} && document.querySelector('[data-view="this_prd"]').disabled === false`);
  await switchTo(page, "this_prd");
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && document.querySelector('[data-one-model] .opt[data-agent="claude_code"]') !== null && ${idle}`);
  await page.evaluate(`document.querySelector('[data-one-model] .opt[data-agent="claude_code"]').click()`);
  await waitFor(() => existsSync(own));
  expect(json(own)).toMatchObject({ mode: "one_model", oneModel: { agentId: "claude_code" } });
  expect(one(defaults)).toMatchObject({ agentId: "codex", family: "sol" });
  await page.waitFor(statusIs("Saved for this PRD only (Customer returns)"));
  expect(page.problems).toEqual([]);
});

it("keeps no threshold typed and never left through a reload, as the page closes or when Kiln exits, saves one being typed through the button at the foot, and drops a cell's changed pick at the switch, the Kiln mark and both buttons back (AC-VIEW-03)", async () => {
  const { page, defaults, own, json } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold" } }));
  const threshold = () => (json(defaults) as { fallback: { thresholds?: Record<string, number> } }).fallback.thresholds?.claude_code;
  const field = `document.querySelector('[data-threshold-agent="claude_code"] input')`;
  await page.waitFor(`${field} !== null`);
  const before = readFileSync(defaults, "utf8");

  // Reloading drops a threshold typed and never left.
  await typeThreshold(page, "claude_code", "70");
  await page.navigate("location.reload()");
  await page.waitFor(`${field}?.value === "95" && document.activeElement !== ${field}`);
  expect(readFileSync(defaults, "utf8")).toBe(before);

  // Some browsers take the field's focus once the page says it is closing: that sends nothing. A closed page brought back saves again.
  await page.evaluate(GATE);
  await typeThreshold(page, "claude_code", "70");
  await page.evaluate(`(() => { window.dispatchEvent(new PageTransitionEvent("pagehide")); ${field}.blur(); return true; })()`);
  expect(await page.evaluate<unknown[]>(`window.__gate.sent`)).toEqual([]);
  await page.evaluate(`(() => { window.dispatchEvent(new PageTransitionEvent("pageshow")); ${field}.focus(); ${field}.blur(); return true; })()`);
  await waitFor(() => threshold() === 70);

  // The button at the foot saves a threshold being typed first, then goes back.
  await typeThreshold(page, "claude_code", "75");
  await press(page, "Back to Customer returns");
  await page.waitFor(`location.pathname === "/customer-returns"`);
  expect(threshold()).toBe(75);

  // A cell's editor left open with a changed pick is dropped by the switch, as Cancel does: no row is saved.
  const link = `[...document.querySelectorAll("a")].find(a => a.textContent.trim() === "Change models")`;
  await page.evaluate(`${link}.click()`);
  await page.waitFor(`${cell("Standard", "First choice")}?.disabled === false`);
  await page.evaluate(`window.__gate.sent.length = 0`);
  const changePick = async () => {
    await page.evaluate(`${cell("Standard", "First choice")}.click()`);
    await page.waitFor(`document.querySelectorAll('[data-editor="standard:first"] select').length === 2`);
    await pick(page, '[data-editor="standard:first"]', 1, "high");
    await page.waitFor(`document.querySelectorAll('[data-editor="standard:first"] select')[1].value === "high"`);
  };
  await changePick();
  await switchTo(page, "this_prd");
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && ${cell("Standard", "First choice")}?.disabled === false`);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-editor]") === null`)).toBe(true);
  expect(await sides(page, "standard")).toEqual(["Claude Code · Opus · medium", "Codex · GPT Sol · high"]);

  // And by the Kiln mark, the button at the foot and the button at the top.
  for (const leave of [`document.querySelector("header a.kiln")`, button("Back to Customer returns"), `document.querySelector("[data-back]")`]) {
    await changePick();
    await page.evaluate(`${leave}.click()`);
    await page.waitFor(`location.pathname === "/customer-returns"`);
    expect(await page.evaluate<unknown[]>(`window.__gate.sent`)).toEqual([]);
    await page.evaluate(`${link}.click()`);
    await page.waitFor(`${cell("Standard", "First choice")}?.disabled === false`);
  }
  // The button at the foot comes after everything a person changes: the switch's panel, the Accounts card and the settings.
  expect(await page.evaluate<boolean>(`[...document.querySelectorAll("main [data-scope], main [data-accounts], main section.card")].every(part => !!(part.compareDocumentPosition(${button("Back to Customer returns")}) & Node.DOCUMENT_POSITION_FOLLOWING))`)).toBe(true);
  expect((json(defaults) as { rows?: unknown }).rows).toBeUndefined();
  expect(existsSync(own)).toBe(false);

  // An exit replaces the page while a threshold is being typed: nothing is sent.
  await typeThreshold(page, "claude_code", "60");
  h!.engine.stopForHome({ at: new Date().toISOString(), via: "browser", command: "kiln", what: "home" });
  await page.waitFor(`document.querySelector("main.exited") !== null`);
  expect(await page.evaluate<unknown[]>(`window.__gate.sent`)).toEqual([]);
  expect(page.problems).toEqual([]);
});

it("saves a threshold being typed and drops a cell's changed pick before Use my defaults here, and keeps no threshold typed when the tab is closed or the connection is lost (AC-VIEW-03)", async () => {
  const { page, defaults, own, json } = await opened(h => {
    writeSettings(h.env, { fallback: { use: "threshold" } });
    writePrdSettings(h.stateDirectory, { fallback: { use: "threshold", thresholds: { claude_code: 80 } } });
  });
  expect(await inView(page)).toBe("this_prd");
  await page.waitFor(`document.querySelector('[data-threshold-agent="claude_code"] input')?.value === "80" && ${button("Use my defaults here")} !== undefined`);
  await page.evaluate(GATE);
  // A cell's editor left open with a changed pick, and a threshold typed and never left.
  await page.evaluate(`${cell("Standard", "First choice")}.click()`);
  await page.waitFor(`document.querySelectorAll('[data-editor="standard:first"] select').length === 2`);
  await pick(page, '[data-editor="standard:first"]', 1, "high");
  await page.waitFor(`document.querySelectorAll('[data-editor="standard:first"] select')[1].value === "high"`);
  await typeThreshold(page, "claude_code", "75");
  await page.evaluate(`window.__gate.hold = true`);
  await press(page, "Use my defaults here");
  // The threshold's save goes first, and Use my defaults here waits for it.
  await page.waitFor(`window.__gate.held.length === 1`);
  expect(await page.evaluate<unknown[]>(`window.__gate.sent`)).toEqual([{ save: { target: "this_prd", changes: { fallback: { thresholds: { claude_code: 75 } } } } }]);
  expect(existsSync(own)).toBe(true);
  await page.evaluate(`window.__gate.hold = false; window.__gate.held.splice(0).forEach(release => release())`);
  await waitFor(() => !existsSync(own));
  await page.waitFor(statusIs("Saved. This PRD (Customer returns) follows your defaults again"));
  // No row was saved: the editor was dropped, as Cancel does.
  expect(await page.evaluate<unknown[]>(`window.__gate.sent`)).toEqual([{ save: { target: "this_prd", changes: { fallback: { thresholds: { claude_code: 75 } } } } }, { useDefaults: true }]);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-editor]") === null`)).toBe(true);
  expect((json(defaults) as { rows?: unknown }).rows).toBeUndefined();

  // Closing a tab drops a threshold typed there and never left.
  const before = readFileSync(defaults, "utf8");
  const other = await chrome!.open(`${server!.address}/model-defaults`, { width: 1200 });
  await other.waitFor(`document.querySelector('[data-threshold-agent="claude_code"] input')?.value === "95"`);
  await typeThreshold(other, "claude_code", "60");
  await other.close();
  await new Promise(resolve => setTimeout(resolve, 500));
  expect(readFileSync(defaults, "utf8")).toBe(before);
  expect(page.problems).toEqual([]);

  // Losing the connection disables the field, which takes its focus too: nothing is sent, and the field shows the saved threshold.
  const field = `document.querySelector('[data-threshold-agent="claude_code"] input')`;
  await typeThreshold(page, "claude_code", "60");
  await page.evaluate(`window.__gate.sent.length = 0`);
  await server!.close();
  await page.waitFor(`${field}.disabled && document.activeElement !== ${field} && ${field}.value === "95"`);
  expect(await page.evaluate<unknown[]>(`window.__gate.sent`)).toEqual([]);
});

it("shows the thresholds and the Accounts card's marks of the view in front, and keeps where a change was saved through a redraw until the view is switched (AC-VIEW-05, AC-VIEW-08)", async () => {
  const { h, page, own, json } = await opened(h => {
    writeSettings(h.env, { fallback: { use: "threshold", threshold: 95 } });
    writePrdSettings(h.stateDirectory, { fallback: { use: "threshold", thresholds: { claude_code: 80 } } });
  });
  expect(await inView(page)).toBe("this_prd");
  const card = `document.querySelector("main [data-accounts]")`;
  const ticks = `[...new Set([...[...${card}.querySelectorAll("[data-account]")].find(entry => entry.querySelector(".aname")?.textContent.trim() === "Claude Code").querySelectorAll(".tick")].map(tick => tick.dataset.threshold))].join(",")`;
  const field = `document.querySelector('[data-threshold-agent="claude_code"] input')?.value`;
  // This PRD's own threshold, in the field and on the card's meters.
  await page.waitFor(`${field} === "80" && ${ticks} === "80"`);

  // A threshold saved alone says where it went.
  await typeThreshold(page, "claude_code", "85", true);
  await page.waitFor(statusIs("Saved for this PRD only (Customer returns)"));
  expect((json(own) as { fallback: { thresholds: Record<string, number> } }).fallback.thresholds.claude_code).toBe(85);
  await page.waitFor(`${field} === "85" && ${ticks} === "85"`);

  // A redraw that is no change on this page keeps the line.
  writePrdSettings(h.stateDirectory, { fallback: { use: "threshold", thresholds: { claude_code: 86 } } });
  await page.waitFor(`${field} === "86" && ${ticks} === "86"`);
  expect(await status(page)).toBe("Saved for this PRD only (Customer returns)");

  // Every PRD on this computer: the defaults' threshold in the field and on the meters, and the line starts again.
  await switchTo(page, "every_prd");
  await page.waitFor(`document.querySelector('[data-view="every_prd"]').getAttribute("aria-checked") === "true" && ${field} === "95" && ${ticks} === "95"`);
  expect(await status(page)).toBe("Changes are saved as you make them");
  expect(page.problems).toEqual([]);
});

it("asks before Restore Kiln's defaults, which is offered only while Every PRD on this computer is in view (AC-VIEW-04)", async () => {
  const sol = { agentId: "codex" as const, family: "sol", effort: "low" };
  const { page, defaults, json } = await opened(h => writeSettings(h.env, { rows: { mechanical: { fallback: sol } }, fallback: { use: "threshold", thresholds: { cursor: 80 } } }));
  const before = json(defaults);
  const restore = `section[aria-label="Restore defaults"]`;
  expect(await page.evaluate<string>(`${button("Restore Kiln's defaults", restore)}.getAttribute("aria-expanded")`)).toBe("false");
  await press(page, "Restore Kiln's defaults", restore);
  await page.waitFor(`document.querySelector("[data-restore-confirm]") !== null`);
  expect(await words(page, "[data-restore-confirm]")).toBe("Restore Kiln's defaults? Every row, how models are picked, the fallback setting and each agent's threshold go back to Kiln's choices, for every PRD that follows your defaults. A PRD with its own settings keeps them. Cancel Restore Kiln's defaults");
  // Cancel closes it and nothing changes.
  await press(page, "Cancel", "[data-restore-confirm]");
  await page.waitFor(`document.querySelector("[data-restore-confirm]") === null`);
  expect(json(defaults)).toEqual(before);
  await press(page, "Restore Kiln's defaults", restore);
  await press(page, "Restore Kiln's defaults", "[data-restore-confirm]");
  await waitFor(() => (json(defaults) as { rows?: unknown }).rows === undefined);
  expect(json(defaults)).toEqual({ schemaVersion: 6 });
  await page.waitFor(statusIs("Saved for every PRD on this computer"));
  expect(await sides(page, "mechanical")).toEqual(["Claude Code · Sonnet · high", "Codex · GPT Sol · high"]);
  expect(await chosen(page, "fallback")).toBe("never");
  // This PRD only offers no Restore.
  await switchTo(page, "this_prd");
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && document.querySelector('input[name="fallback"]') !== null`);
  expect(await page.evaluate<boolean>(`document.querySelector(${JSON.stringify(restore)}) === null && !document.body.innerText.includes("Restore Kiln's defaults")`)).toBe(true);
  expect(page.problems).toEqual([]);
});

it("gives way to a notice with the one write its view allows when a settings file can't be read, for each row of the table", async () => {
  const { page, defaults, own, json } = await opened(h => {
    writeSettings(h.env, { fallback: { use: "threshold" } });
    writePrdSettings(h.stateDirectory, { fallback: { use: "everything" } });
  });
  // The page opens on the PRD's own settings.
  expect(await inView(page)).toBe("this_prd");
  const notice = (label: string) => `document.querySelector(${JSON.stringify(`[data-unreadable][aria-label="${label}"]`)}) !== null`;
  const writes = () => page.evaluate<string[]>(`[...document.querySelectorAll("[data-unreadable] button")].map(b => b.textContent.trim())`);

  // This PRD only, its own settings unreadable: Use my defaults here, at once. The panel stays.
  writeFileSync(own, "{ broken");
  await page.waitFor(notice("This PRD's own settings can't be read"));
  expect(await words(page, "[data-unreadable]")).toContain(`This PRD's own settings at ${own} isn't valid JSON.`);
  expect(await writes()).toEqual(["Use my defaults here"]);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-scope]") !== null && document.querySelector('input[name="fallback"]') === null`)).toBe(true);
  await press(page, "Use my defaults here", "[data-unreadable]");
  await waitFor(() => !existsSync(own));
  // The save's answer redraws the page, so it comes before the next file is broken.
  await page.waitFor(statusIs("Saved. This PRD (Customer returns) follows your defaults again"));
  await page.waitFor(`document.querySelector('input[name="fallback"]:checked')?.value === "threshold"`);
  expect(await inView(page)).toBe("this_prd");

  // This PRD only, following the defaults, which are unreadable: no write, and where to restore them.
  writeFileSync(defaults, "{ broken");
  await page.waitFor(notice("Model defaults can't be read"));
  expect(await writes()).toEqual([]);
  expect(await words(page, "[data-switch-to-restore]")).toBe("To restore them, switch to Every PRD on this computer.");

  // Every PRD on this computer: the switch works at once over a notice, and Restore asks first.
  await switchTo(page, "every_prd");
  await page.waitFor(`document.querySelector('[data-view="every_prd"]').getAttribute("aria-checked") === "true" && ${notice("Model defaults can't be read")}`);
  expect(await writes()).toEqual(["Restore Kiln's defaults"]);
  await press(page, "Restore Kiln's defaults", "[data-unreadable]");
  await page.waitFor(`document.querySelector("[data-restore-confirm]") !== null`);
  expect(readFileSync(defaults, "utf8")).toBe("{ broken");
  await press(page, "Restore Kiln's defaults", "[data-restore-confirm]");
  await waitFor(() => { try { return (json(defaults) as { schemaVersion: number }).schemaVersion === 6; } catch { return false; } });
  expect(json(defaults)).toEqual({ schemaVersion: 6 });
  await page.waitFor(`document.querySelector('input[name="fallback"]:checked')?.value === "never"`);
  // The settings show from the file; the notice comes with the save's own answer.
  await page.waitFor(`document.querySelector("main .notice") !== null`);
  expect(await words(page, "main .notice")).toBe("Kiln's defaults are restored, and the fallback is now off.");

  // A file a newer Kiln wrote offers no write in either view.
  writeFileSync(defaults, JSON.stringify({ schemaVersion: 99 }));
  await page.waitFor(notice("Model defaults can't be read"));
  expect(await words(page, "[data-unreadable]")).toMatch(/update Kiln/i);
  expect(await writes()).toEqual([]);
  await switchTo(page, "this_prd");
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && ${notice("Model defaults can't be read")}`);
  expect(await writes()).toEqual([]);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-switch-to-restore]") === null`)).toBe(true);
  // The browser logs each read of an unreadable file, which the route answers 409; nothing else went wrong.
  expect(page.problems.filter(problem => !/status of 409 \(Conflict\) .*\/api\/model-defaults(\?view=\w+)?$/.test(problem))).toEqual([]);
});

it("holds Cursor with no named model on the page, saving nothing, until a named model is picked, which saves the mode with it", async () => {
  const preset = "claude-opus-4-8[context=300k,fast=false]";
  const { h, page, defaults, json } = await opened(h => Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) }));
  await choose(page, "mode", "one_model");
  await waitFor(() => existsSync(defaults) && (json(defaults) as { mode?: string }).mode === "one_model");
  const saved = readFileSync(defaults, "utf8");
  await page.waitFor(`document.querySelector('[data-one-model] .opt[data-agent="cursor"]:enabled') !== null`);
  // Picking Cursor CLI holds it on the page and says how to finish.
  await page.evaluate(`document.querySelector('[data-one-model] .opt[data-agent="cursor"]').click()`);
  await page.waitFor(`document.querySelector("[data-cursor-hold]") !== null`);
  expect(await words(page, "[data-cursor-hold]")).toBe("Choose a named Cursor model to finish setup.");
  expect(readFileSync(defaults, "utf8")).toBe(saved);
  // The one model's options carry no threshold mark, and the run waits at a limit.
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-one-model] .tick").length`)).toBe(0);
  expect(await words(page, "[data-one-model] .help")).toBe("At a usage limit a run waits and picks up again.");
  // The switch drops the held pick, as Cancel does.
  await switchTo(page, "this_prd");
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && document.querySelector("[data-one-model]") !== null`);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-cursor-hold]") === null`)).toBe(true);
  expect(await page.evaluate<string>(`document.querySelector('[data-one-model] .opt[aria-pressed="true"]').dataset.agent`)).toBe("claude_code");
  await switchTo(page, "every_prd");
  await page.waitFor(`document.querySelector('[data-view="every_prd"]').getAttribute("aria-checked") === "true" && document.querySelector('[data-one-model] .opt[data-agent="cursor"]') !== null`);
  await page.evaluate(`document.querySelector('[data-one-model] .opt[data-agent="cursor"]').click()`);
  await page.waitFor(`document.querySelector('[data-one-model] input[type="search"]') !== null`);
  await page.evaluate(`(() => { const input = document.querySelector('[data-one-model] input[type="search"]'); input.value = "claude-opus-4-8"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await page.waitFor(`[...document.querySelector("[data-one-model] select").options].some(o => o.value === ${JSON.stringify(preset)})`);
  await pick(page, "[data-one-model]", 0, preset);
  await waitFor(() => (json(defaults) as { oneModel?: { agentId: string } }).oneModel?.agentId === "cursor");
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", fast: false } } });
  await page.waitFor(`document.querySelector("[data-cursor-hold]") === null`);
  expect(h.engine).toBeDefined();
  expect(page.problems).toEqual([]);
});

it("drops the threshold marks while One model for everything holds Cursor with no named model (AC-DEFAULTS-05)", async () => {
  const { page, json, defaults } = await opened(h => {
    const missing = h.sandbox.root + "/missing-agent";
    const bin = join(h.sandbox.root, "bin");
    Object.assign(h.tools, { claude: missing, codex: missing, cursor: installCursorPicker(bin) });
    const panel = join(h.sandbox.root, "usage-report.json");
    writeFileSync(panel, JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 60, resetsAt: "2026-12-15T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
    Object.assign(h.env, { PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_TEST_ROOT: h.sandbox.root, KILN_CURSOR_USAGE_REPORT: panel, KILN_CURSOR_USAGE_COUNT: join(h.sandbox.root, "usage-reads.txt") });
    writeSettings(h.env, { mode: "recommended", fallback: { use: "threshold", threshold: 80 } });
  });
  const card = `document.querySelector("main [data-accounts]")`;
  await page.waitFor(`document.querySelector('input[name="mode"]:checked')?.value === "recommended" && ${card}?.querySelectorAll(".tick").length > 0`);
  const saved = readFileSync(defaults, "utf8");
  await choose(page, "mode", "one_model");
  await page.waitFor(`document.querySelector("[data-cursor-hold]") !== null`);
  expect(await chosen(page, "mode")).toBe("one_model");
  expect(await page.evaluate<number>(`${card}.querySelectorAll(".tick").length + ${card}.querySelectorAll(".key").length`)).toBe(0);
  expect(readFileSync(defaults, "utf8")).toBe(saved);
  expect(json(defaults)).toMatchObject({ fallback: { use: "threshold" } });
});

it("with Cursor CLI installed and read, has the Accounts card's one Refresh, Cursor's own threshold beside its plan and reading, and a chosen agent's headline that follows the model picked, on Model defaults and from a plan's Change (AC-DEFAULTS-01, AC-DEFAULTS-04, AC-THRESH-01)", async () => {
  const { page } = await opened(h => {
    const bin = join(h.sandbox.root, "bin");
    Object.assign(h.tools, { cursor: installCursorPicker(bin) });
    const panel = join(h.sandbox.root, "usage-report.json");
    writeFileSync(panel, JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 60, resetsAt: "2026-12-15T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
    Object.assign(h.env, { PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_TEST_ROOT: h.sandbox.root, KILN_CURSOR_USAGE_REPORT: panel, KILN_CURSOR_USAGE_COUNT: join(h.sandbox.root, "usage-reads.txt") });
    // Codex with a limit for GPT Astra alone: it counts only while Astra is the model chosen.
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["high"]], ["gpt-6.2-astra", ["high"]]], usage: { accountId: "fixture-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: {
      codex: { limitId: "codex", primary: { usedPercent: 12, windowDurationMins: 300 } },
      astra: { limitId: "astra", limitName: "GPT Astra", normalModelSlug: "gpt-6.2-astra", primary: { usedPercent: 70, windowDurationMins: 10080 } },
    } } });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { codex: codex.executable });
    writeSettings(h.env, { fallback: { use: "threshold" } });
  });
  const card = `document.querySelector("main [data-accounts]")`;
  await page.waitFor(`${card}?.querySelectorAll("[data-account]").length === 4 && ${card}.innerText.includes("Cursor models") && document.querySelectorAll("[data-threshold-agent]").length >= 2`);
  // The Accounts card's Refresh is the page's only one: no Refresh models link (AC-DEFAULTS-01).
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main a, main button")].filter(one => /refresh/i.test(one.textContent)).map(one => one.textContent.trim())`)).toEqual(["Refresh"]);
  // Cursor CLI's own percentage, 95 until changed, beside its plan and its highest reading now (AC-THRESH-01).
  const fields = await page.evaluate<{ agent: string; value: string; line: string }[]>(`[...document.querySelectorAll("[data-threshold-agent]")].map(row => ({ agent: row.dataset.thresholdAgent, value: row.querySelector("input").value, line: row.querySelector(".tline").textContent.trim() }))`);
  expect(fields.map(one => one.agent)).toEqual(["claude_code", "codex", "cursor"]);
  expect(fields[2]).toEqual({ agent: "cursor", value: "95", line: "Pro · Cursor models at 60% now" });

  // The chosen agent's headline follows the model picked, by the page's own family-to-model translation (AC-DEFAULTS-04).
  const head = (scope: string, agentId: string) => page.evaluate<string>(`document.querySelector(${JSON.stringify(`${scope} .opt[data-agent="${agentId}"] .ohead`)})?.textContent.trim() ?? ""`);
  const editor = '[data-editor="standard:fallback"]';
  await page.evaluate(`${cell("Standard", "Fallback 1")}.click()`);
  await page.waitFor(`document.querySelector('${editor} .opt[data-agent="codex"]')?.getAttribute("aria-pressed") === "true"`);
  expect(await head(editor, "codex")).toBe("5-hour 12% used");
  expect(await head(editor, "cursor")).toBe("Cursor models 60% used");
  await pick(page, editor, 0, "astra");
  await page.waitFor(`document.querySelector('${editor} .opt[data-agent="codex"] .ohead')?.textContent.trim() !== "5-hour 12% used"`);
  expect(await head(editor, "codex")).toBe("Weekly · GPT Astra 70% used");
  await pick(page, editor, 0, "sol");
  await page.waitFor(`document.querySelector('${editor} .opt[data-agent="codex"] .ohead')?.textContent.trim() === "5-hour 12% used"`);
  await press(page, "Cancel", editor);
  await page.waitFor(`document.querySelector("[data-editor]") === null`);

  // The same picker from Change on an activity in the plan.
  await page.evaluate('document.querySelector("a.back").click()');
  const phase = 'li[data-plan-row][data-phase="3"]';
  await page.waitFor(`[...document.querySelectorAll(${JSON.stringify(`${phase} button`)})].some(b => b.textContent.trim() === "Change" && !b.disabled)`);
  await press(page, "Change", phase);
  await page.waitFor(`document.querySelector(${JSON.stringify(`${phase} .opt[data-agent="codex"]`)}) !== null`);
  await page.evaluate(`document.querySelector(${JSON.stringify(`${phase} .opt[data-agent="codex"]`)}).click()`);
  await page.waitFor(`document.querySelector(${JSON.stringify(`${phase} .opt[data-agent="codex"]`)}).getAttribute("aria-pressed") === "true"`);
  await pick(page, phase, 0, "gpt-6.2-sol");
  await expect.poll(() => head(phase, "codex")).toBe("5-hour 12% used");
  await pick(page, phase, 0, "gpt-6.2-astra");
  await expect.poll(() => head(phase, "codex")).toBe("Weekly · GPT Astra 70% used");
  await pick(page, phase, 0, "gpt-6.2-sol");
  await expect.poll(() => head(phase, "codex")).toBe("5-hour 12% used");
  expect(page.problems).toEqual([]);
});

it("keeps an agent's threshold when another account signs in to it, whatever that account's plan (AC-THRESH-01, THRESH-001)", async () => {
  let userFile = "";
  const { h, page, defaults } = await opened(h => {
    const bin = join(h.sandbox.root, "bin");
    Object.assign(h.tools, { cursor: installCursorPicker(bin) });
    const panel = join(h.sandbox.root, "usage-report.json");
    writeFileSync(panel, JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 60, resetsAt: "2026-12-15T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
    userFile = join(h.sandbox.root, "cursor-user.txt");
    Object.assign(h.env, { PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_TEST_ROOT: h.sandbox.root, KILN_CURSOR_USAGE_REPORT: panel, KILN_CURSOR_FIXTURE_USER_FILE: userFile });
    writeSettings(h.env, { fallback: { use: "threshold", thresholds: { cursor: 80 } } });
  });
  const card = `document.querySelector("main [data-accounts]")`;
  const cursorEntry = `[...${card}.querySelectorAll("[data-account]")].find(entry => entry.querySelector(".aname")?.textContent.trim() === "Cursor CLI")`;
  await page.waitFor(`${cursorEntry}?.innerText.includes("cursor@example.test") && document.querySelector('[data-threshold-agent="cursor"]') !== null`);
  const shown = () => page.evaluate<{ value: string; line: string; ticks: string[] }>(`(() => { const row = document.querySelector('[data-threshold-agent="cursor"]'); return { value: row.querySelector("input").value, line: row.querySelector(".tline").textContent.trim(), ticks: [...new Set([...${cursorEntry}.querySelectorAll(".tick")].map(tick => tick.dataset.threshold))] }; })()`);
  expect(await shown()).toEqual({ value: "80", line: "Pro · Cursor models at 60% now", ticks: ["80"] });
  const saved = readFileSync(defaults, "utf8");

  // Another person signs in to Cursor CLI, and the card's Refresh reads the new account: the percentage belongs to the agent,
  // still 80 on the field, the card's marks and in the file.
  writeFileSync(userFile, "other-user");
  await page.waitFor(refreshable);
  await refresh(page);
  await page.waitFor(`${cursorEntry}?.innerText.includes("other-user@example.test") && ${cursorEntry}.querySelectorAll(".tick").length > 0`);
  expect(await shown()).toEqual({ value: "80", line: "Pro · Cursor models at 60% now", ticks: ["80"] });
  expect(readFileSync(defaults, "utf8")).toBe(saved);
  // An account on another plan: still 80. Kiln hasn't qualified Cursor's Ultra plan, so its usage reads unknown.
  writeFileSync(userFile, "ultra-user");
  Object.assign(h.env, { KILN_CURSOR_FIXTURE_TIER: "Ultra" });
  await page.waitFor(refreshable);
  await refresh(page);
  await page.waitFor(`${cursorEntry}?.innerText.includes("ultra-user@example.test · Ultra")`);
  expect(await shown()).toEqual({ value: "80", line: "Ultra · usage unknown", ticks: [] });
  expect(readFileSync(defaults, "utf8")).toBe(saved);
  expect(page.problems).toEqual([]);
});

it("saves the mode and a first named choice together on a Cursor-only computer, and Restore returns the empty picker", async () => {
  const { page, json, defaults } = await opened(h => {
    const missing = h.sandbox.root + "/missing-agent";
    Object.assign(h.tools, { claude: missing, codex: missing, cursor: installCursorPicker(h.sandbox.root) });
  });
  const select = 'document.querySelector("[data-one-model] select")';
  await page.waitFor(`${select}?.value === ""`);
  expect(await chosen(page, "mode")).toBe("one_model");
  expect(await words(page, "[data-cursor-hold]")).toBe("Choose a named Cursor model to finish setup.");
  expect(existsSync(defaults)).toBe(false);
  await pick(page, "[data-one-model]", 0, "claude-opus-4-8[context=300k,fast=false]");
  await waitFor(() => existsSync(defaults));
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", fast: false } } });
  await page.waitFor(statusIs("Saved for every PRD on this computer"));
  await press(page, "Restore Kiln's defaults", 'section[aria-label="Restore defaults"]');
  await press(page, "Restore Kiln's defaults", "[data-restore-confirm]");
  await waitFor(() => Object.keys(json(defaults) as object).length === 1);
  expect(json(defaults)).toEqual({ schemaVersion: 6 });
  await page.waitFor(`${select}?.value === "" && document.querySelector("[data-cursor-hold]") !== null`);
  expect(page.problems).toEqual([]);
});

it("keeps a complete second Cursor preset through Cancel, a fallback's removal and the Accounts card's Refresh, each change saved at once", async () => {
  const { h, page, json, defaults } = await opened(h => {
    const cmd = installCursorPicker(h.sandbox.root);
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { cursor: cmd, codex: codex.executable });
  });
  const row = '[data-row="standard"]';
  const editor = '[data-editor="standard:fallback2"]';
  const fallbacks = () => (json(defaults) as { rows: { standard: { fallbacks: unknown[] } } }).rows.standard.fallbacks;
  const add = async () => {
    await press(page, "+ Add Fallback 2", row);
    await page.waitFor(`document.querySelector('${editor} input[type="search"]') !== null`);
    expect(await page.evaluate<string>(`document.querySelector('${editor} select').value`)).toBe("");
    await page.evaluate(`(() => { const input = document.querySelector('${editor} input[type="search"]'); input.value = "claude-opus-4-8"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page.waitFor(`[...document.querySelector('${editor} select').options].some(o => o.value.includes("context=1m"))`);
    const options = await page.evaluate<string[]>(`[...document.querySelector('${editor} select').options].map(o => o.value).filter(Boolean)`);
    expect(options.sort()).toEqual(["claude-opus-4-8[context=1m,fast=false]", "claude-opus-4-8[context=300k,fast=false]"]);
    await pick(page, editor, 0, options[0]!);
  };
  // Cancel saves nothing.
  await add();
  await press(page, "Cancel", editor);
  await page.waitFor(`document.querySelector("[data-editor]") === null`);
  expect(existsSync(defaults)).toBe(false);
  await add();
  await press(page, "Done", editor);
  await waitFor(() => existsSync(defaults));
  const cursor = { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false } };
  expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [{ agentId: "codex" }, cursor] } } });
  // Removing Fallback 1 moves the preset up whole.
  const remove = async (position: string) => {
    await page.waitFor(`${cell("Standard", position)}?.disabled === false`);
    await page.evaluate(`${cell("Standard", position)}.click()`);
    await press(page, `Remove ${position}`, "[data-editor]");
  };
  // A filled Fallback 2 opens its own editor, whose Remove Fallback 2 removes that position alone (AC-DEFAULTS-03).
  await page.waitFor(`${cell("Standard", "Fallback 2")}?.disabled === false`);
  await page.evaluate(`${cell("Standard", "Fallback 2")}.click()`);
  await page.waitFor(`document.querySelector('${editor}') !== null`);
  await press(page, "Remove Fallback 2", editor);
  await waitFor(() => fallbacks().length === 1);
  expect(fallbacks()).toEqual([expect.objectContaining({ agentId: "codex" })]);
  await page.waitFor(`document.querySelector("[data-editor]") === null && ${button("+ Add Fallback 2", row)} !== undefined`);
  await add();
  await press(page, "Done", editor);
  await waitFor(() => fallbacks().length === 2);
  expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [{ agentId: "codex" }, cursor] } } });
  await remove("Fallback 1");
  await waitFor(() => fallbacks().length === 1);
  expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [cursor] } } });
  // The Accounts card's Refresh clears stale catalog entries while the saved preset stays.
  for (const [state, message] of [["signed-out", "sign in to cursor"], ["unreadable", "catalog"], ["empty", "no verified named models"]] as const) {
    await page.waitFor(refreshable);
    h.env.KILN_CURSOR_FIXTURE = state;
    await refresh(page);
    await page.waitFor(`document.querySelector('${row} .message')?.textContent.toLowerCase().includes(${JSON.stringify(message)})`);
    expect((await sides(page, "standard"))[1]).toContain("context=1m");
    expect(await page.evaluate<string>(`document.querySelector('${row} .message').textContent`)).not.toContain("Install Cursor CLI");
    expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [cursor] } } });
  }
  delete h.env.KILN_CURSOR_FIXTURE;
  await page.waitFor(refreshable);
  await refresh(page);
  await page.waitFor(`document.querySelector('${row} .message') === null`);
  await page.waitFor(refreshable);
  Object.assign(h.tools, { cursor: defaults + ".missing-agent" });
  await refresh(page);
  await page.waitFor(`document.querySelector('${row} .message')?.textContent.includes("Install Cursor CLI")`);
  expect((await sides(page, "standard"))[1]).toContain("context=1m");
  await remove("Fallback 1");
  await waitFor(() => fallbacks().length === 0);
  await page.waitFor(`${button("+ Add Fallback 1", row)}?.disabled === false`);
  await press(page, "+ Add Fallback 1", row);
  await page.waitFor(`document.querySelector('[data-editor="standard:fallback"] select')?.value === "sol"`);
  await press(page, "Done", '[data-editor="standard:fallback"]');
  await waitFor(() => fallbacks().length === 1);
  expect(json(defaults)).toMatchObject({ rows: { standard: { fallbacks: [{ agentId: "codex", family: "sol" }] } } });
  expect(page.problems).toEqual([]);
});

it("keeps the saved Cursor one model visible with each access problem's remedy through the Accounts card's Refresh", async () => {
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
    await page.waitFor(refreshable);
    await refresh(page);
    await page.waitFor(`document.querySelector("[data-one-model]").innerText.includes(${JSON.stringify(remedy)})`);
    expect(await page.evaluate<string>(`${editor}.innerText`)).toContain(preset);
    if (state !== "missing") expect(await page.evaluate<string>(`document.querySelector("[data-one-model]").innerText`)).not.toContain("Install Cursor CLI");
  }
  expect(readFileSync(defaults, "utf8")).toBe(original);
  expect(page.problems).toEqual([]);
});

// AC-MODEL-01 of Kiln Cursor CLI and Ordered Fallbacks: the one-model, row and activity editors each
// start a new Cursor choice empty, list no automatic router, and find the account's named
// configurations by display name or by exact ID; the control API refuses Auto, the default router
// and a router alias, saving nothing.
it("searches named Cursor models by display name and exact ID in every editor, starting empty and refusing Auto and routers", async () => {
  const { h, page, defaults } = await opened(h => {
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root), codex: codex.executable });
    Object.assign(h.env, { KILN_CURSOR_FIXTURE_NAME: "Sage Writer", KILN_CURSOR_FIXTURE_SPEEDS: "1", KILN_CURSOR_FIXTURE_VARIANTS: "1", KILN_CURSOR_FIXTURE_ROUTER: "1" });
  });
  const presets = (model: string) => ["1m", "300k"].flatMap(context => ["high", "medium"].flatMap(effort => ["false", "true"].map(fast => `${model}[context=${context},effort=${effort},fast=${fast}]`)));
  const both = presets("claude-opus-4-8");
  const variant = presets("claude-opus-4-8-thinking");
  const values = (scope: string) => page.evaluate<string[]>(`[...document.querySelector(${JSON.stringify(`${scope} select`)}).options].map(o => o.value).filter(Boolean).sort()`);
  const search = async (scope: string, text: string, expected: string[]) => {
    await page.evaluate(`(() => { const input = document.querySelector(${JSON.stringify(`${scope} input[type="search"]`)}); input.value = ${JSON.stringify(text)}; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page.waitFor(`JSON.stringify([...document.querySelector(${JSON.stringify(`${scope} select`)}).options].map(o => o.value).filter(Boolean).sort()) === ${JSON.stringify(JSON.stringify(expected))}`);
  };
  const startsEmpty = async (scope: string) => {
    await page.waitFor(`document.querySelector(${JSON.stringify(`${scope} input[type="search"]`)}) !== null`);
    expect(await page.evaluate<string>(`document.querySelector(${JSON.stringify(`${scope} select`)}).value`)).toBe("");
    const listed = await values(scope);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter(value => /^(auto|default)\b|router/i.test(value))).toEqual([]);
  };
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

  const post = (path: string, body: unknown) => page.evaluate<number>(`fetch(${JSON.stringify(path)}, { method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": ${JSON.stringify(h.engine.record.token)} }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.status)`);
  const routers = [{ model: "auto", parameters: {} }, { model: "default", parameters: {} }, { model: "claude-opus-4-8-router", parameters: { context: "300k", effort: "high", fast: false } }];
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

  // A row's editor: Fallback 2 opens on the one agent the row doesn't hold yet, Cursor.
  const row = '[data-row="standard"]';
  const editor = '[data-editor="standard:fallback2"]';
  const savedSides = await sides(page, "standard");
  await press(page, "+ Add Fallback 2", row);
  await editors(editor);
  // Done with the Cursor position left empty is refused inside the editor, and nothing is saved.
  await press(page, "Done", editor);
  await page.waitFor(`document.querySelector('${editor} .message')?.textContent === "Choose a named model for Fallback 2."`);
  await press(page, "Cancel", editor);
  await page.waitFor(`document.querySelector("[data-editor]") === null`);
  expect(await sides(page, "standard")).toEqual(savedSides);
  expect(existsSync(defaults)).toBe(false);

  // The one-model editor: picking Cursor holds it with nothing saved but the mode.
  await choose(page, "mode", "one_model");
  await page.waitFor(`document.querySelector('[data-one-model] .opt[data-agent="cursor"]:enabled') !== null`);
  await page.evaluate(`document.querySelector('[data-one-model] .opt[data-agent="cursor"]').click()`);
  await editors("[data-one-model]");
  expect(await page.evaluate<boolean>(`document.querySelector("[data-cursor-hold]") !== null`)).toBe(true);

  // The activity editor: a phase's Change.
  await page.evaluate('document.querySelector("a.back").click()');
  const phase = 'li[data-plan-row][data-phase="3"]';
  await page.waitFor(`[...document.querySelectorAll(${JSON.stringify(`${phase} button`)})].some(b => b.textContent.trim() === "Change" && !b.disabled)`);
  await press(page, "Change", phase);
  await page.waitFor(`document.querySelector(${JSON.stringify(`${phase} .opt[data-agent="cursor"]`)}) !== null`);
  await page.evaluate(`document.querySelector(${JSON.stringify(`${phase} .opt[data-agent="cursor"]`)}).click()`);
  await editors(phase);
  expect(await page.evaluate<boolean>(`[...document.querySelectorAll(${JSON.stringify(`${phase} button`)})].find(b => b.textContent.trim() === "Done").disabled`)).toBe(true);
  expect(page.problems.filter(problem => !/status of 4(00|22) .*\/api\/model(-defaults)?$/.test(problem))).toEqual([]);
});

// AC-MODEL-05 of Kiln Cursor CLI and Ordered Fallbacks: a saved preset the account no longer offers
// stays on the page, with the replacement remedy, through Refresh, and the file is left as it was.
it("keeps a withdrawn saved Cursor preset visible with its remedy, through the Accounts card's Refresh, until changed", async () => {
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
    expect(text).toMatch(new RegExp(`Cursor no longer offers ${withdrawn.replace(/[[\]]/g, "\\$&")} on this account\\. .*choose a replacement\\.`));
    expect(await page.evaluate<string>(`document.querySelector("[data-one-model] select").value`)).toBe("");
  };
  await shown();
  await page.waitFor(refreshable);
  await refresh(page);
  await page.waitFor(refreshable);
  await shown();
  expect(readFileSync(defaults, "utf8")).toBe(original);
  expect(page.problems).toEqual([]);
});
