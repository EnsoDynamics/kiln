// Model defaults' fallback setting, each agent's threshold and the Accounts card in real Chrome
// against a real engine (Kiln Model Modes AC-WHEN-01; Kiln Accounts and Usage AC-THRESH-01,
// AC-THRESH-05, AC-VIEW-03, AC-VIEW-05, AC-DEFAULTS-01; mockups 5 to 7, 10 H and 11). Use the
// fallback offers Never, the threshold setting and Always; under the threshold, each installed
// agent has its own percentage, saved when its field is left or Enter is pressed and carrying that
// agent alone, beside its plan and reading. The Accounts card sits above the table, marked against
// the thresholds in view, and its Refresh reads the models again. The page loads its settings after
// it mounts, so only real Chrome shows them.
//
// To hold a save in flight, or to see a refusal no real file produces, a test wraps the page's
// fetch: a held save still goes to the real server once released.
import { existsSync, readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { writePrdSettings, writeSettings } from "../test-support/model-choices.js";
import { documentsFoundSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { Engine } from "../engine/engine.js";
import { prdTreeAtHead } from "../engine/worktree-setup.js";
import { startLocalServer, type LocalServer } from "./local-server.js";
import { modelDefaultsPath, prdSettingsPath } from "../models/model-defaults.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => {
  await chrome?.close(); await server?.close(); await h?.cleanup(); await codex?.sandbox.cleanup();
  chrome = undefined; server = undefined; h = undefined; codex = undefined;
});

/** Model defaults opened from Customer returns' page, with the files as `before` wrote them. */
async function opened(before: (h: Harness) => void = () => {}) {
  h = await createHarness({ sessions: [] });
  before(h);
  await h.engine.refreshAgents();
  return open(h);
}
async function open(harness: Harness) {
  server = await startLocalServer({ engine: harness.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: harness.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 1200 });
  const link = `[...document.querySelectorAll("a")].find(a => a.textContent.trim() === "Change models")`;
  await page.waitFor(`${link} !== undefined`);
  await page.evaluate(`${link}.click()`);
  await page.waitFor(`document.querySelector('input[name="fallback"]') !== null`);
  const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as { fallback?: { use?: string; thresholds?: Record<string, number> } };
  return { h: harness, page, defaults: modelDefaultsPath(harness.env), own: prdSettingsPath(harness.stateDirectory), json };
}

// The marks update optimistically. Until the preceding save returns, a click is ignored.
async function choose(page: BrowserPage, value: string) {
  const radio = `document.querySelector('input[name="fallback"][value="${value}"]')`;
  await page.waitFor(`${radio}?.disabled === false`);
  await page.evaluate(`${radio}.click()`);
}
const field = (agentId: string) => `document.querySelector('[data-threshold-agent="${agentId}"] input')`;
const line = (page: BrowserPage, agentId: string) => page.evaluate<string>(`document.querySelector('[data-threshold-agent="${agentId}"] .tline').textContent.trim()`);
/** Types into an agent's threshold field as a person does, then leaves it, presses Enter, or neither. */
const type = (page: BrowserPage, agentId: string, value: string, then: "leave" | "enter" | "stay" = "stay") => page.evaluate(`(() => { const input = ${field(agentId)}; input.focus(); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true }));
  ${then === "leave" ? "input.blur();" : then === "enter" ? `input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));` : ""} return true; })()`);
const statusIs = (text: string) => `document.querySelector("[data-status]")?.innerText.replace(/\\s+/g, " ").trim() === ${JSON.stringify(text)}`;
const inView = (page: BrowserPage) => page.evaluate<string>(`document.querySelector('[data-view][aria-checked="true"]').dataset.view`);
const GATE = `(() => { if (window.__gate) return true; const real = window.fetch.bind(window); const gate = window.__gate = { hold: false, refuse: undefined, held: [], sent: [] };
  window.fetch = (url, init) => {
    if (!init || init.method !== "POST" || !String(url).endsWith("/api/model-defaults")) return real(url, init);
    gate.sent.push(JSON.parse(init.body));
    if (gate.refuse) return Promise.resolve(new Response(JSON.stringify({ ok: false, reason: gate.refuse }), { status: 500, headers: { "Content-Type": "application/json" } }));
    return gate.hold ? new Promise(resolve => gate.held.push(() => resolve(real(url, init)))) : real(url, init);
  }; return true; })()`;

it("offers Never, the threshold setting and Always, and under the threshold each installed agent's percentage, saved alone when its field is left or Enter is pressed (AC-WHEN-01, AC-THRESH-01, AC-THRESH-05)", async () => {
  const { h, page, defaults, json } = await opened();
  const group = `document.querySelector('[role="radiogroup"][aria-labelledby="fallback-l"]')`;
  expect(await page.evaluate<string>(`document.getElementById("fallback-l").textContent.trim()`)).toBe("Use the fallback");
  expect(await page.evaluate<string[]>(`[...${group}.querySelectorAll("label")].map(label => label.innerText.replace(/\\s+/g, " ").trim())`)).toEqual(["Never", "When an account reaches its threshold", "Always use configured fallbacks"]);
  expect(await page.evaluate<boolean>(`!!(document.querySelector(".table").compareDocumentPosition(${group}) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
  expect(await page.evaluate<string>(`document.querySelector('input[name="fallback"]:checked').value`)).toBe("never");
  // No percentage shows until the threshold setting is chosen.
  expect(await page.evaluate<boolean>(`document.querySelector("[data-thresholds]") === null`)).toBe(true);

  // Chosen, it is saved with each agent's percentage shown, and each installed agent gets its field.
  await choose(page, "threshold");
  await waitFor(() => existsSync(defaults));
  // Antigravity CLI's threshold, which nothing set, is never written for it (Kiln Antigravity CLI, technical design "Limits").
  expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } });
  // The field shows as soon as the setting is picked, disabled until that save returns.
  await page.waitFor(`${field("claude_code")}?.disabled === false`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-threshold-agent]")].map(row => row.dataset.thresholdAgent)`)).toEqual(["claude_code"]);
  expect(await page.evaluate<{ value: string; min: string; max: string; step: string }>(`(() => { const input = ${field("claude_code")}; return { value: input.value, min: input.min, max: input.max, step: input.step }; })()`)).toEqual({ value: "95", min: "1", max: "100", step: "1" });
  expect(await page.evaluate<string>(`document.querySelector('[data-threshold-agent="claude_code"] label').innerText.replace(/\\s+/g, " ").trim()`)).toBe("Claude Code % of a limit");
  // Beside it, the plan and the highest reading now.
  expect(await line(page, "claude_code")).toMatch(/^Max plan · Weekly at (\d+)% now$/);
  const reading = Number(/at (\d+)%/.exec(await line(page, "claude_code"))![1]);

  // Enter saves the agent's percentage alone; at or below the reading, the notice is advisory and the value is saved.
  await type(page, "claude_code", String(reading));
  expect(await line(page, "claude_code")).toBe(`Max plan · Weekly at ${reading}% now, so its next launch may go to a fallback`);
  await type(page, "claude_code", String(reading), "enter");
  await waitFor(() => json(defaults).fallback?.thresholds?.claude_code === reading);
  expect(json(defaults).fallback).toEqual({ use: "threshold", thresholds: { claude_code: reading, codex: 95, cursor: 95 } });
  await page.waitFor(statusIs("Saved for every PRD on this computer"));
  await waitFor(() => h.engine.fallbackThresholds?.claude_code === reading);

  // Leaving the field saves it too.
  await type(page, "claude_code", "90", "leave");
  await waitFor(() => json(defaults).fallback?.thresholds?.claude_code === 90);
  expect(await line(page, "claude_code")).toBe(`Max plan · Weekly at ${reading}% now`);

  // A percentage that isn't a whole number from 1 to 100 isn't saved, says why, and stays in the field.
  for (const typed of ["101", "0", "2.5"]) {
    await type(page, "claude_code", typed, "leave");
    await page.waitFor(`document.querySelector('[data-threshold-agent="claude_code"] [data-invalid]')?.textContent === "A whole-number percent from 1 to 100."`);
    expect(await page.evaluate<string>(`${field("claude_code")}.value`)).toBe(typed);
  }
  expect(json(defaults).fallback?.thresholds?.claude_code).toBe(90);
  // Typing again clears the message.
  await type(page, "claude_code", "88");
  await page.waitFor(`document.querySelector("[data-invalid]") === null`);
  expect(page.problems).toEqual([]);

  // On a phone each setting's radio stays on the first line of its own words, and nothing scrolls sideways.
  const phone = await chrome!.open(`${server!.address}/model-defaults`, { width: 390 });
  await phone.waitFor(`document.querySelectorAll('input[name="fallback"]').length === 3`);
  const rows = await phone.evaluate<{ radio: { top: number; bottom: number; right: number }; words: { top: number; left: number } }[]>(`[...document.querySelectorAll('[role="radiogroup"][aria-labelledby="fallback-l"] label.use')].map(label => { const radio = label.querySelector("input").getBoundingClientRect(); const words = label.querySelector(".words").getBoundingClientRect(); return { radio: { top: radio.top, bottom: radio.bottom, right: radio.right }, words: { top: words.top, left: words.left } }; })`);
  expect(rows).toHaveLength(3);
  for (const row of rows) {
    expect(row.words.left).toBeGreaterThan(row.radio.right);
    expect(row.words.top).toBeLessThan(row.radio.bottom);
    expect(row.words.top).toBeGreaterThan(row.radio.top - 12);
  }
  expect(await phone.evaluate<boolean>(`document.documentElement.scrollWidth <= window.innerWidth`)).toBe(true);
  expect(phone.problems).toEqual([]);
});

it("saves a threshold being typed before the switch, a button back, the Kiln mark or Use my defaults here, and doesn't go ahead when that save is refused (AC-VIEW-03)", async () => {
  const { page, defaults, own, json } = await opened(h => {
    writeSettings(h.env, { fallback: { use: "threshold" } });
    writePrdSettings(h.stateDirectory, { fallback: { use: "threshold", thresholds: { claude_code: 80 } } });
  });
  expect(await inView(page)).toBe("this_prd");
  await page.waitFor(`${field("claude_code")}?.value === "80"`);
  await page.evaluate(GATE);

  // Refused: the action stays, the field shows the settings as last read, and the reason shows.
  await page.evaluate(`window.__gate.refuse = "Kiln could not write this PRD's settings."`);
  const refused = [
    ["the switch", `document.querySelector('[data-view="every_prd"]').click()`],
    ["the button back", `document.querySelector("main a.back").click()`],
    ["the Kiln mark", `document.querySelector("header a.kiln").click()`],
    ["Use my defaults here", `[...document.querySelectorAll("main button")].find(b => b.textContent.trim() === "Use my defaults here").click()`],
  ] as const;
  for (const [action, click] of refused) {
    await type(page, "claude_code", "70");
    await page.evaluate(`(() => { ${field("claude_code")}.blur(); ${click}; return true; })()`);
    await page.waitFor(statusIs("Kiln could not write this PRD's settings."));
    await page.waitFor(`${field("claude_code")}?.value === "80"`);
    expect(await page.evaluate<string>("location.pathname"), action).toBe("/customer-returns/model-defaults");
    expect(await inView(page), action).toBe("this_prd");
    expect(existsSync(own), action).toBe(true);
    // The next change starts the status line again.
    await page.evaluate(`(() => { const input = ${field("claude_code")}; input.value = "80"; input.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  }
  expect(json(own).fallback?.thresholds?.claude_code).toBe(80);

  // Held in flight: the switch waits for the answer, then goes.
  await page.evaluate(`window.__gate.refuse = undefined; window.__gate.hold = true`);
  // A cell's editor left open is dropped by the switch, as Cancel does.
  await page.evaluate(`document.querySelector('button[aria-label="Change Standard First choice"]').click()`);
  await page.waitFor(`document.querySelector('[data-editor="standard:first"]') !== null`);
  await type(page, "claude_code", "75");
  await page.evaluate(`(() => { ${field("claude_code")}.blur(); document.querySelector('[data-view="every_prd"]').click(); return true; })()`);
  await page.waitFor(`window.__gate.held.length === 1`);
  expect(await inView(page)).toBe("this_prd");
  await page.evaluate(`window.__gate.hold = false; window.__gate.held.shift()()`);
  await page.waitFor(`document.querySelector('[data-view="every_prd"]').getAttribute("aria-checked") === "true"`);
  await waitFor(() => json(own).fallback?.thresholds?.claude_code === 75);
  expect(json(defaults).fallback?.thresholds).toBeUndefined();
  expect(await page.evaluate<boolean>(`document.querySelector("[data-editor]") === null`)).toBe(true);
  // The switch starts the status line again.
  expect(await page.evaluate<string>(`document.querySelector("[data-status]").textContent.trim()`)).toBe("Changes are saved as you make them");

  // Use my defaults here drops a cell's editor left open too, then removes the PRD's own settings.
  await page.evaluate(`document.querySelector('[data-view="this_prd"]').click()`);
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && document.querySelector('button[aria-label="Change Standard First choice"]')?.disabled === false`);
  await page.evaluate(`document.querySelector('button[aria-label="Change Standard First choice"]').click()`);
  await page.waitFor(`document.querySelector('[data-editor="standard:first"]') !== null`);
  await page.evaluate(`[...document.querySelectorAll("main button")].find(b => b.textContent.trim() === "Use my defaults here").click()`);
  await waitFor(() => !existsSync(own));
  await page.waitFor(statusIs("Saved. This PRD (Customer returns) follows your defaults again"));
  expect(await page.evaluate<boolean>(`document.querySelector("[data-editor]") === null`)).toBe(true);
  expect(page.problems).toEqual([]);
});

it("puts the Accounts card above the table, in a fixed order with no tags or billing line, marked only while the threshold setting is in view (AC-VIEW-05, AC-DEFAULTS-01)", async () => {
  h = await createHarness({ sessions: [] });
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } } });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] } });
  writeSettings(h.env, { fallback: { use: "threshold", thresholds: { codex: 80 } } });
  await h.engine.refreshAgents();
  await waitFor(() => !h!.engine.readers.claude_code.state.pending && !h!.engine.readers.codex.state.pending);
  const { page } = await open(h);
  const card = `document.querySelector("main [data-accounts]")`;
  await page.waitFor(`${card}?.querySelectorAll("[data-account]").length === 4`);
  // Under the panel and above the table.
  expect(await page.evaluate<boolean>(`!!(document.querySelector("[data-scope]").compareDocumentPosition(${card}) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(${card}.compareDocumentPosition(document.querySelector(".table")) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
  expect(await page.evaluate<string[]>(`[...${card}.querySelectorAll(".aname")].map(name => name.textContent.trim())`)).toEqual(["Claude Code", "Codex", "Cursor CLI", "Antigravity CLI"]);
  const shown = await page.evaluate<string>(`${card}.innerText`);
  expect(await page.evaluate<number>(`${card}.querySelectorAll("[data-tag]").length`)).toBe(0);
  expect(shown).not.toMatch(/In use now|First choice|Fallback 1|Not used by this run|Show usage|Details|Claude subscription|Usage credits/);
  // Each agent's mark from its own threshold in view.
  const ticks = () => page.evaluate<string[]>(`[...${card}.querySelectorAll("[data-account]")].map(entry => [...new Set([...entry.querySelectorAll(".tick")].map(tick => tick.dataset.threshold))].join(","))`);
  expect(await ticks()).toEqual(["95", "80", "", ""]);
  // Cursor CLI isn't installed: its entry says how to install it (AC-ACCT-01).
  expect(await page.evaluate<string>(`${card}.querySelector('[data-account^="cursor:"] [data-no-account="not_installed"]').innerText`)).toMatch(/^Not installed\. Install the Cursor CLI/);
  expect(await page.evaluate<string[]>(`[...${card}.querySelectorAll(".key")].map(key => key.textContent.trim())`)).toEqual(["Falls back at 95%", "Falls back at 80%"]);
  // One percentage for each installed agent, each with its own field and its own line (AC-THRESH-01).
  const fields = await page.evaluate<{ agent: string; value: string; line: string }[]>(`[...document.querySelectorAll("[data-threshold-agent]")].map(row => ({ agent: row.dataset.thresholdAgent, value: row.querySelector("input").value, line: row.querySelector(".tline").textContent.trim() }))`);
  expect(fields.map(one => [one.agent, one.value])).toEqual([["claude_code", "95"], ["codex", "80"]]);
  expect(fields[0]!.line).toMatch(/^Max plan · Weekly at \d+% now$/);
  expect(fields[1]!.line).toMatch(/^(.+ · )?(.+ at \d+% now(, so its next launch may go to a fallback)?|usage unknown)$/);
  expect(fields[1]!.line).not.toBe(fields[0]!.line);
  // The picker's meters carry the same marks.
  await page.evaluate(`document.querySelector('button[aria-label="Change Standard First choice"]').click()`);
  await page.waitFor(`document.querySelector("[data-editor]") !== null`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-editor] .opt")].map(opt => opt.querySelector(".tick")?.dataset.threshold ?? "")`)).toEqual(["95", "80"]);
  await page.evaluate(`[...document.querySelectorAll("[data-editor] button")].find(b => b.textContent.trim() === "Cancel").click()`);

  // Never and Always mark nothing, in the card or the picker.
  for (const use of ["never", "everything"]) {
    await choose(page, use);
    await page.waitFor(`${card}.querySelectorAll(".tick").length === 0`);
    expect(await page.evaluate<number>(`${card}.querySelectorAll(".key").length`)).toBe(0);
    // The marks disappear immediately, but saving the fallback locks the picker.
    await page.waitFor(`document.querySelector('input[name="fallback"][value="${use}"]').checked && document.querySelector('button[aria-label="Change Standard First choice"]')?.disabled === false`);
    await page.evaluate(`document.querySelector('button[aria-label="Change Standard First choice"]').click()`);
    await page.waitFor(`document.querySelector("[data-editor]") !== null`);
    expect(await page.evaluate<number>(`document.querySelectorAll("[data-editor] .tick").length`)).toBe(0);
    await page.evaluate(`[...document.querySelectorAll("[data-editor] button")].find(b => b.textContent.trim() === "Cancel").click()`);
  }
  // One model for everything marks nothing either.
  await page.waitFor(`document.querySelector('input[name="mode"][value="one_model"]').disabled === false`);
  await choose(page, "threshold");
  await page.waitFor(`${card}.querySelectorAll(".tick").length > 0`);
  // The marks follow what the page shows: none while a save of the fallback setting, or of the mode, is still in flight.
  await page.evaluate(GATE);
  await page.evaluate(`window.__gate.hold = true`);
  await choose(page, "everything");
  await page.waitFor(`window.__gate.held.length === 1`);
  expect(await page.evaluate<number>(`${card}.querySelectorAll(".tick").length + ${card}.querySelectorAll(".key").length`)).toBe(0);
  await page.evaluate(`window.__gate.held.splice(0).forEach(release => release())`);
  await choose(page, "threshold");
  await page.waitFor(`window.__gate.held.length === 1`);
  expect(await page.evaluate<number>(`${card}.querySelectorAll(".tick").length`)).toBeGreaterThan(0);
  await page.evaluate(`window.__gate.held.splice(0).forEach(release => release())`);
  await page.waitFor(`document.querySelector('input[name="mode"][value="one_model"]').disabled === false`);
  await page.evaluate(`document.querySelector('input[name="mode"][value="one_model"]').click()`);
  await page.waitFor(`window.__gate.held.length === 1`);
  expect(await page.evaluate<number>(`${card}.querySelectorAll(".tick").length + ${card}.querySelectorAll(".key").length`)).toBe(0);
  await page.evaluate(`window.__gate.hold = false; window.__gate.held.splice(0).forEach(release => release())`);
  await page.waitFor(`document.querySelector("[data-one-model]") !== null && ${card}.querySelectorAll(".tick").length === 0`);
  // The card stays above the one model's choice (AC-DEFAULTS-05).
  expect(await page.evaluate<boolean>(`!!(${card}.compareDocumentPosition(document.querySelector("[data-one-model]")) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-one-model] .tick").length`)).toBe(0);
  // Its options still show each account's reading (AC-DEFAULTS-05, mockup 11).
  const heads = await page.evaluate<string[]>(`[...document.querySelectorAll("[data-one-model] .opt")].map(opt => opt.querySelector(".ohead")?.textContent.trim() ?? "")`);
  expect(heads).toHaveLength(2);
  expect(heads[0]).toMatch(/^Weekly \d+% used$/);
  expect(heads[1]).toBe("5-hour 10% used");
  expect(page.problems).toEqual([]);
});

it("reads the models again with the Accounts card's Refresh, the page's only one (AC-ACCT-06, AC-DEFAULTS-01)", async () => {
  let metadata: ReturnType<typeof installCodexMetadataFixture> | undefined;
  const { page } = await opened(h => {
    metadata = installCodexMetadataFixture(h.sandbox);
    metadata.set({ models: [["gpt-6.2-sol", ["high"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: metadata.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { codex: metadata.executable });
  });
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main button")].filter(b => /Refresh/.test(b.textContent)).map(b => b.textContent.trim())`)).toEqual(["Refresh"]);
  await page.evaluate(`document.querySelector('button[aria-label="Change Standard Fallback 1"]').click()`);
  await page.waitFor(`document.querySelector('[data-editor] .opt[data-agent="codex"]')?.getAttribute("aria-pressed") === "true"`);
  const families = () => page.evaluate<string[]>(`[...document.querySelectorAll("[data-editor] select")[0].options].map(option => option.value)`);
  expect(await families()).toEqual(["sol"]);
  metadata!.set({ models: [["gpt-6.2-sol", ["high"]], ["gpt-6.2-astra", ["high"]]] });
  await page.evaluate(`document.querySelector("[data-accounts] button[data-refresh]").click()`);
  await page.waitFor(`[...document.querySelectorAll("[data-editor] select")[0].options].some(option => option.value === "astra")`);
  expect((await families()).sort()).toEqual(["astra", "sol"]);
  expect(page.problems).toEqual([]);
});
