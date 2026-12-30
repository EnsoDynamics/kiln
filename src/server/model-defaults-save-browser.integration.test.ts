// Saving on Model defaults in real Chrome against a real engine and real settings files, from the
// built view under Kiln's Content Security Policy (Kiln Accounts and Usage AC-VIEW-02 to
// AC-VIEW-04, AC-THRESH-01; Kiln Follow Your Run UI AC-MODELS-06, AC-DEFAULTS-01): the one model
// saved at each pick, what leaving the page does with a percentage being typed, a file that can't be
// read, and Cursor CLI, whose choice is saved once its model is picked. The page reads its settings
// after it mounts, so only a real browser shows any of it.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import type { BrowserPage } from "../test-support/headless-chrome.js";
import { writePrdSettings, writeSettings } from "../test-support/model-choices.js";
import { cell, choices, editor, editorOf, FALLBACK, gate, held, inForce, listed, marks, MODE, ONE, openCell, openModels, pick, press, pressText, refresh, release, search, sent, typeMark, words, type ModelsPages } from "../test-support/models-table-page.js";

let h: Harness | undefined;
let pages: ModelsPages | undefined;
afterEach(async () => { await pages?.close(); await h?.cleanup(); pages = undefined; h = undefined; });

/** Model defaults, with the files and agents as `before` left them. */
async function opened(before: (h: Harness) => void = () => {}, path = "/model-defaults") {
  h = await createHarness({ sessions: [] });
  before(h);
  pages = await openModels(h, path);
  return { h, ...pages };
}
/** Installs Codex with these models, listed in this order. */
function installCodex(h: Harness, value: Record<string, unknown> = { models: [["gpt-6.2-sol", ["high"]]] }) {
  const codex = installCodexMetadataFixture(h.sandbox);
  codex.set(value);
  Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
  Object.assign(h.tools, { codex: codex.executable });
}
/** Installs Cursor CLI with a personal account whose plan and usage Kiln can read. */
function installReadCursor(h: Harness) {
  const bin = join(h.sandbox.root, "bin");
  Object.assign(h.tools, { cursor: installCursorPicker(bin) });
  const panel = join(h.sandbox.root, "usage-report.json");
  writeFileSync(panel, JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 60, resetsAt: "2026-12-15T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
  Object.assign(h.env, { PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_TEST_ROOT: h.sandbox.root, KILN_CURSOR_USAGE_REPORT: panel, KILN_CURSOR_USAGE_COUNT: join(h.sandbox.root, "usage-reads.txt") });
}
/** Waits until nothing reads Cursor CLI: a Refresh joins a read already running, and one the sign-in changes under fails. */
const cursorQuiet = ({ engine }: Harness) => waitFor(() => !engine.readers.cursor.state.pending && !engine.readers.cursor.readingCursorAccount && !engine.refreshReading("cursor")
  && !["", ...engine.spendingTargets().filter(route => route.agentId === "cursor").map(route => route.model)].some(model => engine.billing.inFlight(engine.billingTarget("cursor", model))), 20_000);
const field = `document.querySelector('[data-mark="claude_code"] input')`;
const note = (page: BrowserPage, scope: string, provider: string) => page.evaluate<string>(`document.querySelector(${JSON.stringify(`${scope} [data-value="${provider}"] small`)})?.textContent.trim() ?? ""`);
const noted = (scope: string, provider: string, text: string) => `document.querySelector(${JSON.stringify(`${scope} [data-value="${provider}"] small`)})?.textContent.trim() === ${JSON.stringify(text)}`;
/** Whether the page's line has the green check and says the last change was saved, and where. */
const savedLine = (standing: string) => `(() => { const line = document.querySelector("[data-scope-line]"); return !!line.querySelector("svg") && line.innerText.trim() === ${JSON.stringify(`Saved as your defaults. Every PRD without choices of its own uses them from the next thing it starts. ${standing}`)}; })()`;
const PRESET = "claude-opus-4-8[context=300k,fast=false]";
const PRESET_1M = "claude-opus-4-8[context=1m,fast=false]";

it("shows the person's defaults and nothing about one PRD, and saves the one model's effort, model and provider each as it is picked (AC-MODELS-06, AC-DEFAULTS-01, AC-VIEW-02)", async () => {
  const { page, defaults, own, json } = await opened(h => {
    installCodex(h);
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "medium" } });
    writePrdSettings(h.stateDirectory, { fallback: { use: "everything" } });
  });
  const ownFile = readFileSync(own, "utf8");
  expect(await page.evaluate<string[]>(`[document.querySelector("main .eyebrow").textContent.trim(), document.querySelector("h1").textContent.trim()]`)).toEqual(["Kiln settings", "Model defaults"]);
  expect(await words(page, "[data-scope-line]")).toBe("Every PRD without choices of its own uses these, from the next thing it starts. Customer returns has choices of its own and keeps them. A change saves right away.");
  expect(await page.evaluate<number>(`document.querySelectorAll('[role="tablist"], [role="radiogroup"], [data-view]').length`)).toBe(0);
  const one = () => json(defaults).oneModel;
  expect(await editor(page, `${ONE} [data-model-editor]`)).toMatchObject({ model: "opus", effort: "medium" });
  await pick(page, ONE, "high");
  await waitFor(() => one().effort === "high");
  expect(json(defaults)).toEqual({ schemaVersion: 6, mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "high" } });
  await page.waitFor(savedLine("Customer returns has choices of its own and keeps them."));
  await pick(page, ONE, "sonnet");
  await waitFor(() => one().family === "sonnet");
  await pick(page, ONE, "codex");
  await waitFor(() => one().agentId === "codex");
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: { agentId: "codex", family: "sol" } });
  expect(readFileSync(own, "utf8")).toBe(ownFile);
  expect(page.problems).toEqual([]);
});

it("says each change was saved and where, a percentage and when a fallback is used included, until the next one, and never for one that was refused (AC-VIEW-08)", async () => {
  const { page, defaults, json } = await opened(h => { installCodex(h); writeSettings(h.env, { fallback: { use: "threshold" } }); });
  const unsaved = `(() => { const line = document.querySelector("[data-scope-line]"); return !line.querySelector("svg") && line.innerText.trim() === "Every PRD without choices of its own uses these, from the next thing it starts. Customer returns is one of them. A change saves right away."; })()`;
  const saved = savedLine("Customer returns is one of them.");
  expect(await page.evaluate<boolean>(unsaved)).toBe(true);
  await typeMark(page, "codex", "90", "leave");
  await page.waitFor(saved);
  expect(json(defaults).fallback.thresholds.codex).toBe(90);
  // It stays while the page reads the defaults again, as it does after every save.
  const reads = `performance.getEntriesByType("resource").filter(one => one.name.includes("/api/model-defaults?view=")).length`;
  const before = await page.evaluate<number>(reads);
  await refresh(page);
  await page.waitFor(`${reads} > ${before}`);
  expect(await page.evaluate<boolean>(saved)).toBe(true);

  // The next change ends it until that one is saved, and a refused one doesn't bring it back.
  await gate(page, { hold: true });
  await pick(page, FALLBACK, "everything");
  await held(page, 1);
  await page.waitFor(unsaved);
  await release(page);
  await page.waitFor(saved);
  expect(json(defaults).fallback.use).toBe("everything");
  await gate(page, { hold: false, refuse: "Kiln could not write your defaults." });
  await press(page, `${FALLBACK} [data-value="never"]`);
  await page.waitFor(`document.querySelector("[data-model-defaults] [role=alert]")?.textContent === "Kiln could not write your defaults."`);
  expect(await page.evaluate<boolean>(unsaved)).toBe(true);
  expect(json(defaults).fallback.use).toBe("everything");
  expect(page.problems).toEqual([]);
});

it("sends a percentage typed and never left when the browser's Back leaves, drops one that isn't valid, and never asks before leaving (AC-VIEW-03)", async () => {
  const { page, defaults, json } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold" } }), "?tab=models");
  const saved = () => json(defaults).fallback.thresholds?.claude_code;
  await press(page, "[data-open-defaults]");
  await page.waitFor(`location.pathname.endsWith("/model-defaults") && ${field} !== null`);
  await typeMark(page, "claude_code", "70");
  // Closing or reloading the tab doesn't ask first: the page holds no draft.
  expect(await page.evaluate<boolean>(`(() => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; })()`)).toBe(false);
  await page.navigate("history.back()");
  await page.waitFor(`location.pathname + location.search === "/customer-returns?tab=models"`);
  await waitFor(() => saved() === 70);
  await page.evaluate(`history.forward()`);
  await page.waitFor(`location.pathname.endsWith("/model-defaults") && ${field}?.value === "70"`);
  // One that fails the page's check is dropped, and the way back goes at once.
  await typeMark(page, "claude_code", "0");
  await page.click("[data-back]");
  await page.waitFor(`location.pathname + location.search === "/customer-returns?tab=models"`);
  expect(saved()).toBe(70);
  expect(page.problems).toEqual([]);
});

it("keeps no percentage typed and never left through a reload, as the page closes, when the connection is lost or when Kiln exits (AC-VIEW-03)", async () => {
  const { h, page, defaults, json, open, disconnect } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold" } }));
  await page.waitFor(`${field}?.value === "95"`);
  const before = readFileSync(defaults, "utf8");
  await typeMark(page, "claude_code", "70");
  await page.navigate("location.reload()");
  await page.waitFor(`${field}?.value === "95" && document.activeElement !== ${field}`);
  expect(readFileSync(defaults, "utf8")).toBe(before);

  // Some browsers take the field's focus once the page says it is closing: that sends nothing. A closed page brought back saves again.
  await gate(page);
  await typeMark(page, "claude_code", "70");
  await page.evaluate(`(() => { window.dispatchEvent(new PageTransitionEvent("pagehide")); ${field}.blur(); return true; })()`);
  expect(await sent(page)).toEqual([]);
  await page.evaluate(`(() => { window.dispatchEvent(new PageTransitionEvent("pageshow")); ${field}.focus(); ${field}.blur(); return true; })()`);
  await waitFor(() => json(defaults).fallback.thresholds?.claude_code === 70);

  // Closing a tab drops one typed there and never left.
  const other = await open("/model-defaults");
  const lost = await open("/model-defaults");
  for (const one of [other, lost]) await one.waitFor(`${field}?.value === "70"`);
  await typeMark(other, "claude_code", "60");
  await other.close();
  // An exit replaces the page while one is being typed: nothing is sent.
  await page.evaluate(`window.__gate.sent.length = 0`);
  await typeMark(page, "claude_code", "60");
  await gate(lost);
  await typeMark(lost, "claude_code", "60");
  // Losing the connection disables the field, which takes its focus too: nothing is sent, and it shows the saved percentage.
  h.engine.stopForHome({ at: new Date().toISOString(), via: "browser", command: "kiln", what: "home" });
  await page.waitFor(`document.querySelector("main.exited") !== null`);
  expect(await sent(page)).toEqual([]);
  await disconnect();
  await lost.waitFor(`document.querySelector("main.exited") !== null || ${field}?.matches(":disabled")`);
  expect(await sent(lost)).toEqual([]);
  expect(json(defaults).fallback.thresholds.claude_code).toBe(70);
});

it("sends a percentage left by pressing Go back to my defaults first, then goes back (AC-VIEW-03, AC-DEFAULTS-02)", async () => {
  const { page, defaults, own } = await opened(h => {
    writeSettings(h.env, { fallback: { use: "threshold" } });
    writePrdSettings(h.stateDirectory, { fallback: { use: "threshold", thresholds: { claude_code: 80 } } });
  }, "?tab=models");
  await page.waitFor(`${field}?.value === "80"`);
  const before = readFileSync(defaults, "utf8");
  await gate(page, { hold: true });
  await typeMark(page, "claude_code", "75");
  await page.evaluate(`(() => { ${field}.blur(); [...document.querySelectorAll("[data-models-tab] button")].find(one => one.textContent.trim() === "Go back to my defaults").click(); return true; })()`);
  await held(page, 1);
  expect(await sent(page)).toEqual([{ save: { target: "this_prd", changes: { fallback: { thresholds: { claude_code: 75 } } } } }]);
  await release(page);
  await held(page, 1);
  await release(page);
  await waitFor(() => !existsSync(own));
  await page.waitFor(`${field}?.value === "95"`);
  expect(await sent(page)).toHaveLength(2);
  expect((await sent(page))[1]).toMatchObject({ useDefaults: true });
  expect(readFileSync(defaults, "utf8")).toBe(before);
  expect(page.problems).toEqual([]);
});

it("gives way to the reason when Model defaults can't be read, with Restore as its one write, and none over a newer Kiln's file (AC-VIEW-04, AC-MODELS-06)", async () => {
  const { page, defaults, json } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold" } }));
  writeFileSync(defaults, "{ broken");
  await page.waitFor(`document.querySelector("[data-unreadable]") !== null`);
  expect(await words(page, "[data-unreadable]")).toContain(defaults);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-row]") === null`)).toBe(true);
  await pressText(page, "Restore Kiln’s defaults");
  await page.waitFor(`document.querySelector("[data-restore-confirm]") !== null`);
  expect(readFileSync(defaults, "utf8")).toBe("{ broken");
  await pressText(page, "Restore Kiln’s defaults", "[data-restore-confirm]");
  await waitFor(() => { try { return json(defaults).schemaVersion === 6; } catch { return false; } });
  expect(json(defaults)).toEqual({ schemaVersion: 6 });
  await page.waitFor(`document.querySelector("[data-model-defaults] .notice") !== null && document.querySelectorAll("[data-row]").length === 8`);
  expect(await words(page, "[data-model-defaults] .notice")).toBe("Kiln's defaults are restored, and the fallback is now off.");
  await page.waitFor(savedLine("Customer returns is one of them."));
  expect(await inForce(page, FALLBACK)).toBe("never");

  // A file a newer Kiln wrote is never written over.
  writeFileSync(defaults, JSON.stringify({ schemaVersion: 99 }));
  await page.waitFor(`document.querySelector("[data-unreadable]") !== null`);
  expect(await words(page, "[data-unreadable]")).toMatch(/update Kiln/i);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-scope-line] svg") === null`)).toBe(true);
  expect(await page.evaluate<boolean>(`[...document.querySelectorAll("[data-model-defaults] button")].every(one => one.matches(":disabled"))`)).toBe(true);
  // The browser logs each read of an unreadable file, which the route answers 409; nothing else went wrong.
  expect(page.problems.filter(problem => !/status of 409 \(Conflict\)/.test(problem))).toEqual([]);
});

it("holds Grok Build with no model picked, saving nothing and marking nothing, until a named model is, which saves the mode with it (AC-DEFAULTS-01, AC-DEFAULTS-05)", async () => {
  const { page, defaults, json } = await opened(h => {
    Object.assign(h.tools, { claude: h.sandbox.root + "/missing-agent", codex: h.sandbox.root + "/missing-agent" });
    installReadCursor(h);
    writeSettings(h.env, { mode: "recommended", fallback: { use: "threshold", threshold: 80 } });
  });
  const card = `document.querySelector("main [data-accounts]")`;
  const saved = readFileSync(defaults, "utf8");
  // On a Cursor-only computer the one model starts on Cursor CLI, with its model still to pick.
  await pick(page, MODE, "one_model");
  await page.waitFor(`document.querySelector('${ONE} input[type="search"]') !== null`);
  expect(await editor(page, `${ONE} [data-model-editor]`)).toMatchObject({ providers: [{ name: "Grok Build", on: true }], model: "" });
  expect(await page.evaluate<number>(`${card}.querySelectorAll(".tick").length + ${card}.querySelectorAll(".key").length`)).toBe(0);
  expect(readFileSync(defaults, "utf8")).toBe(saved);
  // Leaving the pick for the table drops it.
  await pick(page, MODE, "recommended");
  expect(readFileSync(defaults, "utf8")).toBe(saved);
  await pick(page, MODE, "one_model");
  await search(page, ONE, "claude-opus-4-8");
  const offered = `${listed(ONE)}.find(one => one.startsWith("claude-opus-4-8[context=300k"))`;
  await page.waitFor(`${offered} !== undefined`);
  await pick(page, ONE, await page.evaluate<string>(offered));
  await waitFor(() => json(defaults).oneModel?.agentId === "cursor");
  expect(json(defaults)).toMatchObject({ mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k" } } });
  // Restored, a Cursor-only computer has the model to pick again.
  await pressText(page, "Restore Kiln’s defaults");
  await pressText(page, "Restore Kiln’s defaults", "[data-restore-confirm]");
  await waitFor(() => Object.keys(json(defaults)).length === 1);
  await page.waitFor(`document.querySelector('${ONE} input[type="search"]') !== null && document.querySelector('${ONE} [aria-label="Model"] [aria-pressed="true"]') === null`);
  expect(page.problems).toEqual([]);
});

it("with Grok Build installed and read, gives it its own percentage beside its plan and reading, and a chosen provider's usage follows the model picked, here and from a plan row's Change (AC-DEFAULTS-01, AC-DEFAULTS-04, AC-THRESH-01)", async () => {
  const { page, defaults, json } = await opened(h => {
    installReadCursor(h);
    // Codex with a limit for GPT Astra alone: it counts only while Astra is the model chosen.
    installCodex(h, { models: [["gpt-6.2-sol", ["high"]], ["gpt-6.2-astra", ["high"]]], usage: { accountId: "fixture-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: {
      codex: { limitId: "codex", primary: { usedPercent: 12, windowDurationMins: 300 } },
      astra: { limitId: "astra", limitName: "GPT Astra", normalModelSlug: "gpt-6.2-astra", primary: { usedPercent: 70, windowDurationMins: 10080 } },
    } } });
    writeSettings(h.env, { fallback: { use: "threshold" }, rows: { mechanical: { fallbacks: [{ agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", fast: false } }] as never } } });
  });
  const card = `document.querySelector("main [data-accounts]")`;
  await page.waitFor(`${card}?.querySelectorAll("[data-account]").length === 4 && ${card}.innerText.includes("Grok Build models") && document.querySelectorAll("[data-mark]").length === 3`);
  // The Accounts card's Refresh is the page's only one (AC-DEFAULTS-01).
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main a, main button")].filter(one => /refresh/i.test(one.textContent)).map(one => one.textContent.trim())`)).toEqual(["Refresh"]);
  // Named by a row, Cursor CLI has its own percentage, 95 until changed, beside its plan and its highest reading now (AC-THRESH-01).
  const fields = await marks(page);
  expect(fields.map(one => one.agent)).toEqual(["claude_code", "codex", "cursor"]);
  expect(fields[2]).toEqual({ agent: "cursor", value: "95", line: "Pro · Grok Build models at 60% now" });

  // The chosen provider's usage follows the model picked, by the page's own family-to-model translation (AC-DEFAULTS-04).
  const standard = await openCell(page, "standard", 1);
  expect(await note(page, standard, "codex")).toBe("5-hour 12% used");
  expect(await note(page, standard, "cursor")).toBe("Grok Build models 60% used");
  await pick(page, standard, "astra");
  await page.waitFor(noted(standard, "codex", "Weekly · GPT Astra 70% used"));
  await pick(page, standard, "sol");
  await page.waitFor(noted(standard, "codex", "5-hour 12% used"));
  await waitFor(() => json(defaults).rows?.standard?.fallbacks?.[0]?.family === "sol");

  // The same editor from Change on a row of the plan.
  await pressText(page, "Back to Customer returns");
  await press(page, "#tab-plan");
  const phase = 'li[data-plan-row][data-phase="3"]';
  const beneath = `${phase} [data-model-editor]`;
  await pressText(page, "Change", phase);
  await pick(page, beneath, "codex");
  // Another provider starts on the model its row of the Models tab starts with (Kiln Follow Your Run UI AC-PLAN-02).
  await waitFor(() => JSON.stringify(h!.engine.record.settings.modelChoices.phases["3"]) === JSON.stringify({ agentId: "codex", model: "gpt-6.2-sol", effort: "high" }));
  await pick(page, beneath, "gpt-6.2-sol");
  await page.waitFor(noted(beneath, "codex", "5-hour 12% used"));
  await pick(page, beneath, "gpt-6.2-astra");
  await page.waitFor(noted(beneath, "codex", "Weekly · GPT Astra 70% used"));
  expect(page.problems).toEqual([]);
});

it("keeps a provider's percentage when another account signs in to it, whatever that account's plan (AC-THRESH-01, THRESH-001)", async () => {
  let userFile = "";
  const { h, page, defaults } = await opened(h => {
    installReadCursor(h);
    userFile = join(h.sandbox.root, "cursor-user.txt");
    Object.assign(h.env, { KILN_CURSOR_FIXTURE_USER_FILE: userFile });
    writeSettings(h.env, { fallback: { use: "threshold", thresholds: { cursor: 80 } }, rows: { standard: { fallbacks: [{ agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", fast: false } }] as never } } });
  });
  const card = `document.querySelector("main [data-accounts]")`;
  const entry = `[...${card}.querySelectorAll("[data-account]")].find(entry => entry.querySelector(".aname")?.textContent.trim() === "Grok Build")`;
  await page.waitFor(`${entry}?.innerText.includes("cursor@example.test") && document.querySelector('[data-mark="cursor"]') !== null`);
  const shown = async () => ({ ...(await marks(page)).find(one => one.agent === "cursor"), ticks: await page.evaluate<string[]>(`[...new Set([...${entry}.querySelectorAll(".tick")].map(tick => tick.dataset.threshold))]`) });
  expect(await shown()).toEqual({ agent: "cursor", value: "80", line: "Pro · Grok Build models at 60% now", ticks: ["80"] });
  const saved = readFileSync(defaults, "utf8");

  // Another person signs in to Cursor CLI, and the card's Refresh reads the new account: the percentage belongs to the
  // provider, still 80 on the field, the card's marks and in the file.
  await cursorQuiet(h);
  writeFileSync(userFile, "other-user");
  await refresh(page);
  await page.waitFor(`${entry}?.innerText.includes("other-user@example.test") && ${entry}.querySelectorAll(".tick").length > 0`);
  expect(await shown()).toEqual({ agent: "cursor", value: "80", line: "Pro · Grok Build models at 60% now", ticks: ["80"] });
  // An account on another plan: still 80. Kiln doesn't run on Cursor's Business plan, so its usage reads unknown.
  await cursorQuiet(h);
  writeFileSync(userFile, "business-user");
  Object.assign(h.env, { KILN_CURSOR_FIXTURE_TIER: "Business" });
  await refresh(page);
  await page.waitFor(`${entry}?.innerText.includes("business-user@example.test · Business")`);
  expect(await shown()).toEqual({ agent: "cursor", value: "80", line: "Business · usage unknown", ticks: [] });
  expect(readFileSync(defaults, "utf8")).toBe(saved);
  expect(page.problems).toEqual([]);
});

it("keeps a complete second Grok Build preset through a fallback's removal and the Accounts card's Refresh, each change saved at once (AC-MODELS-02)", async () => {
  const { h, page, json, defaults } = await opened(h => { Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) }); installCodex(h); });
  const fallbacks = () => json(defaults).rows.standard.fallbacks as unknown[];
  const cursor = expect.objectContaining({ agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false } }) as unknown;
  const standard = editorOf("standard");
  const add = async () => {
    await openCell(page, "standard", 2);
    // The place opens on Cursor CLI, the provider the row doesn't use, with no model picked and nothing saved.
    expect(await words(page, cell("standard", 2))).toBe("Grok Build Pick a model");
    expect((await editor(page, standard)).model).toBe("");
    await search(page, standard, "claude-opus-4-8");
    await page.waitFor(`${listed(standard)}.some(one => one.includes("context=1m"))`);
    expect((await page.evaluate<string[]>(listed(standard))).sort()).toEqual([PRESET_1M, PRESET]);
  };
  // Closed with no model picked, the place is empty again and nothing was saved.
  await add();
  await pressText(page, "Done", standard);
  await page.waitFor(`document.querySelector('${cell("standard", 2)}').classList.contains("add")`);
  expect(existsSync(defaults)).toBe(false);
  await add();
  await pick(page, standard, PRESET_1M);
  await waitFor(() => existsSync(defaults));
  expect(fallbacks()).toEqual([expect.objectContaining({ agentId: "codex" }), cursor]);
  // The row's other two places say which one it holds, and don't offer it again.
  for (const at of [0, 1] as const) {
    await openCell(page, "standard", at);
    const held = (await editor(page, standard)).providers.find(one => one.name === "Grok Build")!;
    expect([at, held.disabled, held.notes.at(-1)]).toEqual([at, true, "Already Fallback 2"]);
  }
  // Fallback 2 is removed by itself, and filled again.
  await openCell(page, "standard", 2);
  await pressText(page, "Remove this fallback", standard);
  await waitFor(() => fallbacks().length === 1);
  expect(fallbacks()).toEqual([expect.objectContaining({ agentId: "codex" })]);
  await page.waitFor(`document.querySelector('${cell("standard", 2)}').classList.contains("add")`);
  await add();
  await pick(page, standard, PRESET_1M);
  await waitFor(() => fallbacks().length === 2);
  // Removing Fallback 1 moves the preset up whole.
  await openCell(page, "standard", 1);
  await pressText(page, "Remove this fallback", standard);
  await waitFor(() => fallbacks().length === 1);
  expect(fallbacks()).toEqual([cursor]);
  // The Accounts card's Refresh clears stale catalog entries while the saved preset stays, with why it can't run.
  const problem = '[data-row="standard"] [data-problem]';
  for (const [state, message] of [["signed-out", "sign in to grok build"], ["unreadable", "catalog"], ["empty", "no verified named models"]] as const) {
    h.env.KILN_CURSOR_FIXTURE = state;
    await refresh(page);
    await page.waitFor(`document.querySelector('${problem}')?.textContent.toLowerCase().includes(${JSON.stringify(message)})`);
    expect((await choices(page, "standard"))[1]).toContain("context=1m");
    expect(await words(page, problem)).not.toContain("Install Grok Build");
    expect(fallbacks()).toEqual([cursor]);
  }
  delete h.env.KILN_CURSOR_FIXTURE;
  await refresh(page);
  await page.waitFor(`document.querySelector('${problem}') === null`);
  Object.assign(h.tools, { cursor: defaults + ".missing-agent" });
  await refresh(page);
  await page.waitFor(`document.querySelector('${problem}')?.textContent.includes("Install Grok Build")`);
  expect((await choices(page, "standard"))[1]).toContain("context=1m");
  // Removed, the place fills with what is installed.
  await openCell(page, "standard", 1);
  await pressText(page, "Remove this fallback", standard);
  await waitFor(() => fallbacks().length === 0);
  await openCell(page, "standard", 1);
  await waitFor(() => fallbacks().length === 1);
  expect(fallbacks()).toMatchObject([{ agentId: "codex", family: "sol" }]);
  expect(page.problems).toEqual([]);
});

it("keeps the saved Grok Build one model in view with each access problem's remedy through the Accounts card's Refresh, and one the account no longer offers until it is changed (AC-KEEP-01)", async () => {
  const { h, page, defaults } = await opened(h => {
    Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) });
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "1m", fast: false } } });
  });
  let original = readFileSync(defaults, "utf8");
  await page.waitFor(`document.querySelector(${JSON.stringify(`${ONE} [data-value="${PRESET_1M}"]`)})?.getAttribute("aria-pressed") === "true"`);
  for (const [state, remedy] of [["signed-out", "Sign in to Grok Build"], ["unreadable", "catalog"], ["empty", "no verified named models"], ["missing", "Install Grok Build"]] as const) {
    if (state === "missing") Object.assign(h.tools, { cursor: defaults + ".missing-agent" });
    else h.env.KILN_CURSOR_FIXTURE = state;
    await refresh(page);
    await page.waitFor(`document.querySelector("${ONE}").innerText.includes(${JSON.stringify(remedy)})`);
    expect(await words(page, ONE), state).toContain(PRESET_1M);
    if (state !== "missing") expect(await words(page, ONE)).not.toContain("Install Grok Build");
  }
  expect(readFileSync(defaults, "utf8")).toBe(original);

  // Withdrawn from the account (AC-MODEL-05 of Kiln Cursor CLI and Ordered Fallbacks).
  delete h.env.KILN_CURSOR_FIXTURE;
  Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) });
  const withdrawn = "claude-opus-4-8[context=2m,fast=false]";
  writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "2m", fast: false } } });
  original = readFileSync(defaults, "utf8");
  for (let read = 0; read < 2; read += 1) {
    await refresh(page);
    await page.waitFor(`document.querySelector("[data-accounts] button[data-refresh]").disabled === false`);
    await page.waitFor(`/Grok Build no longer offers .+ on this account\\. .*choose a replacement\\./.test(document.querySelector("${ONE}")?.innerText.replace(/\\s+/g, " ") ?? "")`);
    expect(await words(page, ONE)).toContain(`Grok Build no longer offers ${withdrawn} on this account.`);
    expect((await editor(page, `${ONE} [data-model-editor]`)).model).toBe("");
  }
  expect(readFileSync(defaults, "utf8")).toBe(original);
  expect(page.problems).toEqual([]);
});

// AC-MODEL-01 of Kiln Cursor CLI and Ordered Fallbacks: the one-model, row and activity editors each
// start a new Cursor choice empty, list no automatic router, and find the account's named
// configurations by display name or by exact ID; the control API refuses Auto, the default router
// and a router alias, saving nothing.
it("searches named Grok Build models by display name and exact ID in every editor, starting empty and refusing Auto and routers", async () => {
  const { h, page, defaults, json } = await opened(h => {
    installCodex(h);
    Object.assign(h.tools, { cursor: installCursorPicker(h.sandbox.root) });
    Object.assign(h.env, { KILN_CURSOR_FIXTURE_NAME: "Sage Writer", KILN_CURSOR_FIXTURE_SPEEDS: "1", KILN_CURSOR_FIXTURE_VARIANTS: "1", KILN_CURSOR_FIXTURE_ROUTER: "1" });
  });
  const presets = (model: string) => ["1m", "300k"].flatMap(context => ["high", "medium"].flatMap(effort => ["false", "true"].map(fast => `${model}[context=${context},effort=${effort},fast=${fast}]`)));
  const both = presets("claude-opus-4-8");
  const variant = presets("claude-opus-4-8-thinking");
  const values = (scope: string) => page.evaluate<string[]>(`${listed(scope)}.sort()`);
  const find = async (scope: string, text: string, expected: string[]) => {
    await search(page, scope, text);
    await page.waitFor(`JSON.stringify(${listed(scope)}.sort()) === ${JSON.stringify(JSON.stringify(expected))}`);
  };
  const startsEmpty = async (scope: string) => {
    await page.waitFor(`document.querySelector(${JSON.stringify(`${scope} input[type="search"]`)}) !== null`);
    expect(await page.evaluate<boolean>(`document.querySelector(${JSON.stringify(`${scope} [aria-label="Model"] [aria-pressed="true"]`)}) === null`)).toBe(true);
    const listed = await values(scope);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter(value => /^(auto|default)\b|router/i.test(value))).toEqual([]);
  };
  const labels = (scope: string) => page.evaluate<string[]>(`[...document.querySelectorAll(${JSON.stringify(`${scope} [aria-label="Model"] [data-value]`)})].map(one => one.textContent.trim())`);
  const distinct = async (scope: string, name: string, count: number) => {
    const shown = await labels(scope);
    expect(new Set(shown).size).toBe(count);
    for (const effort of ["effort=high", "effort=medium"]) expect(shown.filter(label => label.startsWith(name + " · ") && label.includes(effort))).toHaveLength(count / 2);
  };
  const editors = async (scope: string) => {
    await startsEmpty(scope);
    await find(scope, "Sage Writer", both);
    await distinct(scope, "Sage Writer", both.length);
    await find(scope, "Quill Thinker", variant);
    await distinct(scope, "Quill Thinker", variant.length);
    await find(scope, both[0]!, [both[0]!]);
    await find(scope, variant[3]!, [variant[3]!]);
    await find(scope, "auto", []);
    await find(scope, "Opus Router", []);
    await find(scope, "claude-opus-4-8-router", []);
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

  // A row's editor: an empty fallback opens on the one provider the row doesn't hold yet, Cursor, and saves nothing.
  const standard = await openCell(page, "standard", 2);
  await editors(standard);
  await pressText(page, "Done", standard);
  await page.waitFor(`document.querySelector("[data-model-editor]") === null`);
  expect(existsSync(defaults)).toBe(false);

  // The one model's editor: picking Cursor holds it, with nothing saved but the mode.
  await pick(page, MODE, "one_model");
  await waitFor(() => existsSync(defaults));
  await pick(page, ONE, "cursor");
  await editors(ONE);
  expect(json(defaults).oneModel?.agentId).not.toBe("cursor");

  // A row of the plan: a phase's Change.
  await pressText(page, "Back to Customer returns");
  await press(page, "#tab-plan");
  const phase = 'li[data-plan-row][data-phase="3"]';
  await pressText(page, "Change", phase);
  await pick(page, `${phase} [data-model-editor]`, "cursor");
  await editors(`${phase} [data-model-editor]`);
  expect(h.engine.record.settings.modelChoices.phases["3"] ?? "default").toBe("default");
  expect(page.problems.filter(problem => !/status of 4(00|22) .*\/api\/model(-defaults)?$/.test(problem))).toEqual([]);
});
