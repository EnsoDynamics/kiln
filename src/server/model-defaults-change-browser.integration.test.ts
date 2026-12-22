// Model defaults' cells in real Chrome against a real engine with Claude Code and the Codex work
// stand-in both installed (Kiln Phase Model Tiers AC-DEFAULT-02; Kiln Accounts and Usage
// AC-DEFAULTS-02 to AC-DEFAULTS-05, mockups 5, 9 and 10 G). Each of the eight rows' positions opens
// the picker: each agent an option with its headline usage, the position another agent already
// holds, then a model family and an effort. Done saves its one position at once, trading places
// with the position that holds the agent picked; a refused cell keeps its editor open with the
// reason inside. The page loads its settings after it mounts, so only real Chrome shows the rows.
//
// To see a refusal no real file produces, one case wraps the page's fetch of a save.
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { documentsFoundSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { Engine } from "../engine/engine.js";
import { prdTreeAtHead } from "../engine/worktree-setup.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { startLocalServer, type LocalServer } from "./local-server.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => {
  await chrome?.close(); await server?.close(); await h?.cleanup(); await codex?.sandbox.cleanup();
  chrome = undefined; server = undefined; h = undefined; codex = undefined;
});

/** Model defaults with Claude Code and Codex installed, each with an account reading. */
async function opened(): Promise<{ h: Harness; page: BrowserPage }> {
  h = await createHarness({ sessions: [] });
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } } });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] } });
  await h.engine.refreshAgents();
  await waitFor(() => !h!.engine.readers.claude_code.state.pending && !h!.engine.readers.codex.state.pending);
  server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(`${server.address}/model-defaults`, { width: 1200 });
  await page.waitFor(`document.querySelectorAll("[data-row]").length === 8`);
  return { h, page };
}

type Editor = { title: string; agents: { agent: string; pressed: boolean; head: string; taken: string }[]; families: string[]; efforts: number };
/** What the open editor offers, read off the page. */
const EDITOR = `(() => { const editor = document.querySelector("[data-editor] .editor"); return {
  title: editor.querySelector(".title").textContent.trim(),
  agents: [...editor.querySelectorAll(".opt")].map(opt => ({ agent: opt.querySelector(".oname").textContent.trim(), pressed: opt.getAttribute("aria-pressed") === "true", head: opt.querySelector(".ohead")?.textContent.trim() ?? "", taken: opt.querySelector(".otaken")?.textContent.trim() ?? "" })),
  families: [...(editor.querySelectorAll("select")[0]?.options ?? [])].map(option => option.textContent.trim()),
  efforts: editor.querySelectorAll("select")[1]?.options.length ?? 0,
}; })()`;
const cell = (row: string, position: string) => `document.querySelector('button[aria-label="Change ${row} ${position}"]')`;
const press = (page: BrowserPage, label: string, scope = "[data-editor]") => page.evaluate(`(() => { [...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled).click(); return true; })()`);
/** Whether the button with this text is there and takes a press: every control is disabled while a save is in flight. */
const enabled = (label: string, scope: string) => `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].some(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled)`;
const sides = (page: BrowserPage, row: string) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-row="${row}"] .side .cellbtn:not(.add)')].map(cell => cell.querySelector(".cagent").textContent.trim() + " · " + cell.querySelector(".cmodel").textContent.trim())`);
const saved = () => { try { return JSON.parse(readFileSync(modelDefaultsPath(h!.env), "utf8")) as { rows?: Record<string, { first?: unknown; fallbacks?: unknown[] }> }; } catch { return undefined; } };

it("opens the picker on each of the eight rows' positions: each agent with its headline usage and the position it already holds, a model family and an effort (AC-DEFAULT-02, AC-DEFAULTS-04, AC-DEFAULTS-05)", async () => {
  const { page } = await opened();
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-row]")].map(row => row.dataset.row)`)).toEqual(["demanding", "standard", "mechanical", "audits", "preflight", "pull_request", "requirements", "refining_design"]);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-group]")].map(group => group.innerText.replace(/\\s+/g, " ").trim())`)).toEqual(["Phases Each phase document recommends one of these tiers.", "Other work"]);
  // Each row sits under its own heading: the headings and rows in the order the page draws them.
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-group],[data-row]")].map(one => one.dataset.group ?? one.dataset.row)`)).toEqual(["Phases", "demanding", "standard", "mechanical", "Other work", "audits", "preflight", "pull_request", "requirements", "refining_design"]);

  // No Save bar, and the table offers nothing outside an editor but each position's cell; a cell shows no usage (AC-VIEW-02, AC-DEFAULTS-03).
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll("main button")].filter(b => !b.closest("[data-editor]")).map(b => b.textContent.trim()).filter(label => /^(Save|Discard)$|^Remove/.test(label))`)).toEqual([]);
  expect(await page.evaluate<number>(`document.querySelectorAll("[data-save-bar]").length`)).toBe(0);
  const cells = await page.evaluate<string[]>(`[...document.querySelectorAll("[data-row] .cellbtn")].map(cell => cell.innerText.replace(/\\s+/g, " ").trim())`);
  expect(cells.length).toBeGreaterThanOrEqual(16);
  expect(cells.filter(text => /% used|unknown|separately/i.test(text))).toEqual([]);
  const names: Record<string, string> = { demanding: "Demanding", standard: "Standard", mechanical: "Mechanical", audits: "Audits", preflight: "Preflight", pull_request: "Pull request", requirements: "Requirements stages", refining_design: "Refining the design" };
  let switched = false;
  for (const name of Object.values(names)) {
    for (const position of ["First choice", "Fallback 1"]) {
      expect(await page.evaluate<string>(`${cell(name, position)}.getAttribute("aria-expanded")`)).toBe("false");
      await page.evaluate(`${cell(name, position)}.click()`);
      await page.waitFor(`document.querySelector("[data-editor] .editor") !== null`);
      expect(await page.evaluate<string>(`${cell(name, position)}.getAttribute("aria-expanded")`)).toBe("true");
      const editor = await page.evaluate<Editor>(EDITOR);
      expect(editor.title).toBe(`${name} · ${position}`);
      expect(editor.agents.map(agent => agent.agent)).toEqual(["Claude Code", "Codex"]);
      expect(editor.agents.filter(agent => agent.pressed)).toHaveLength(1);
      // Each option names the account's highest reading.
      for (const agent of editor.agents) expect(agent.head).toMatch(/^.+ \d+% used$/);
      // The agent at the row's other position says so.
      const other = editor.agents.find(agent => !agent.pressed)!;
      expect(other.taken).toBe(`Already ${position === "First choice" ? "Fallback 1" : "First choice"}`);
      expect(editor.agents.find(agent => agent.pressed)!.taken).toBe("");
      expect(editor.families.length).toBeGreaterThan(0);
      expect(editor.families.every(family => family.includes(", latest ("))).toBe(true);
      expect(editor.efforts).toBeGreaterThan(0);

      // Picking Codex in a first choice's editor on Claude Code switches its families to Codex's.
      if (!switched && position === "First choice" && editor.agents[0]!.pressed) {
        expect(editor.families.some(family => /^GPT/.test(family))).toBe(false);
        await page.evaluate(`document.querySelector('[data-editor] .opt[data-agent="codex"]').click()`);
        await page.waitFor(`[...document.querySelectorAll("[data-editor] select")[0].options].some(option => /^GPT/.test(option.textContent.trim()))`);
        const after = await page.evaluate<Editor>(EDITOR);
        expect(after.agents.map(agent => agent.pressed)).toEqual([false, true]);
        expect(after.families.every(family => /^GPT/.test(family))).toBe(true);
        switched = true;
      }
      // Cancel closes it without saving.
      await press(page, "Cancel");
      await page.waitFor(`document.querySelector("[data-editor]") === null`);
    }
  }
  expect(switched).toBe(true);
  expect(saved()).toBeUndefined();
  expect(page.problems).toEqual([]);
});

it("saves a cell's Done at once, swapping with the position that holds the agent picked, and keeps a refused cell's editor open with the reason inside, but for an Audits row saved without its record (AC-DEFAULTS-02, AC-DEFAULTS-03)", async () => {
  const { page } = await opened();
  expect(await sides(page, "standard")).toEqual(["Claude Code · Opus · medium", "Codex · GPT Sol · high"]);
  // One button per filled cell, reading the agent, then the model and effort (AC-DEFAULTS-03).
  expect(await page.evaluate<string>(`${cell("Standard", "First choice")}.innerText.replace(/\\s+/g, " ").trim()`)).toBe("Claude Code Opus · medium");
  expect(await page.evaluate<number>(`document.querySelectorAll('[data-row="standard"] .side')[0].querySelectorAll("button").length`)).toBe(1);

  // Codex picked for the first choice, which Fallback 1 holds: the two trade places in one save.
  await page.evaluate(`${cell("Standard", "First choice")}.click()`);
  await page.waitFor(`document.querySelector('[data-editor="standard:first"] .opt[data-agent="codex"]') !== null`);
  await page.evaluate(`document.querySelector('[data-editor] .opt[data-agent="codex"]').click()`);
  await page.waitFor(`document.querySelector('[data-editor] .opt[data-agent="codex"]').getAttribute("aria-pressed") === "true"`);
  await press(page, "Done");
  await waitFor(() => saved()?.rows?.standard !== undefined);
  expect(saved()!.rows!.standard).toMatchObject({ first: { agentId: "codex", family: "sol" }, fallbacks: [{ agentId: "claude_code", family: "opus", effort: "medium" }] });
  await page.waitFor(`document.querySelector("[data-editor]") === null`);
  expect((await sides(page, "standard"))[1]).toBe("Claude Code · Opus · medium");
  expect((await sides(page, "standard"))[0]).toMatch(/^Codex · GPT Sol/);

  // Remove saves the removal at once.
  await page.evaluate(`${cell("Mechanical", "Fallback 1")}.click()`);
  await page.waitFor(`document.querySelector('[data-editor="mechanical:fallback"]') !== null`);
  await press(page, "Remove Fallback 1");
  await waitFor(() => saved()?.rows?.mechanical?.fallbacks?.length === 0);
  // Until the removal's save returns, the row's one add button is disabled, and at first still reads "+ Add Fallback 2".
  await page.waitFor(enabled("+ Add Fallback 1", '[data-row="mechanical"]'));

  // An empty position being added can't take the agent the row holds: refused inside the editor, which stays open.
  await press(page, "+ Add Fallback 1", '[data-row="mechanical"]');
  await page.waitFor(`document.querySelector('[data-editor="mechanical:fallback"] .opt[data-agent="codex"]')?.getAttribute("aria-pressed") === "true"`);
  await page.evaluate(`document.querySelector('[data-editor] .opt[data-agent="claude_code"]').click()`);
  await page.waitFor(`document.querySelector('[data-editor] .opt[data-agent="claude_code"]').getAttribute("aria-pressed") === "true"`);
  await press(page, "Done");
  await page.waitFor(`document.querySelector("[data-editor] .message")?.textContent === "Claude Code is already First choice in this row. Choose another agent for Fallback 1."`);
  expect(saved()!.rows!.mechanical!.fallbacks).toEqual([]);
  await press(page, "Cancel");
  await page.waitFor(`document.querySelector("[data-editor]") === null`);

  // A save refused by Kiln keeps the editor open with the reason inside it, and in the status line.
  await page.evaluate(`(() => { const real = window.fetch.bind(window); window.__refuse = "Kiln could not write Model defaults."; window.fetch = (url, init) => init && init.method === "POST" && String(url).endsWith("/api/model-defaults") ? Promise.resolve(new Response(JSON.stringify({ ok: false, reason: window.__refuse }), { status: 500, headers: { "Content-Type": "application/json" } })) : real(url, init); return true; })()`);
  await page.evaluate(`${cell("Demanding", "First choice")}.click()`);
  await page.waitFor(`document.querySelector('[data-editor="demanding:first"]') !== null`);
  await press(page, "Done");
  await page.waitFor(`document.querySelector("[data-editor] .message")?.textContent === "Kiln could not write Model defaults."`);
  expect(await page.evaluate<string>(`document.querySelector("[data-status]").textContent.trim()`)).toBe("Kiln could not write Model defaults.");
  expect(await page.evaluate<boolean>(`document.querySelector('[data-editor="demanding:first"]') !== null`)).toBe(true);
  await press(page, "Cancel");

  // The one exception: an Audits save for this PRD whose record write failed after the row was saved closes the editor, and the status line says why.
  await page.evaluate(`document.querySelector('[data-view="this_prd"]').click()`);
  await page.waitFor(`document.querySelector('[data-view="this_prd"]').getAttribute("aria-checked") === "true" && ${cell("Audits", "First choice")}?.disabled === false`);
  await page.evaluate(`window.__refuse = "The Audits row was saved, but the audits keep their earlier choice."`);
  await page.evaluate(`${cell("Audits", "First choice")}.click()`);
  await page.waitFor(`document.querySelector('[data-editor="audits:first"]') !== null`);
  await press(page, "Done");
  await page.waitFor(`document.querySelector("[data-status]")?.textContent.trim() === "The Audits row was saved, but the audits keep their earlier choice."`);
  await page.waitFor(`document.querySelector("[data-editor]") === null`);
  expect(page.problems).toEqual([]);
});
