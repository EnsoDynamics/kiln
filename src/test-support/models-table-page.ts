// The models table in real Chrome, used as a person uses it (Kiln Follow Your Run UI AC-MODELS-01
// to AC-MODELS-03): on a PRD's Models tab, on Model defaults, and its editor beneath a row of the
// plan. A choice is a button with a `data-value`, and a pick is saved as it is made.
import { readFileSync } from "node:fs";
import { afterAll } from "vitest";
import { modelDefaultsPath, prdSettingsPath, type DefaultsRow } from "../models/model-defaults.js";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { startLocalServer } from "../server/local-server.js";
import type { Harness } from "./engine-harness.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "./headless-chrome.js";
import { documentsFoundSnapshot } from "./sample-snapshots.js";

interface SavedChoice { agentId: string; family: string; effort?: string; model?: string; parameters?: Record<string, unknown> }
/** A models file as it is on disk. Each part is there only once something in it was changed. */
export interface ModelsFile { schemaVersion: number; mode: string; oneModel: SavedChoice; rows: Record<DefaultsRow, { first: SavedChoice; fallbacks: SavedChoice[] }>; fallback: { use: string; thresholds: Record<string, number> }; skills: Record<string, SavedChoice> }

export interface ModelsPages {
  page: BrowserPage;
  /** Another tab of the same Kiln: `"?tab=models"`, `"?tab=plan"` or `"/model-defaults"`. */
  open(path: string, options?: { width?: number }): Promise<BrowserPage>;
  /** The person's Model defaults, and this PRD's own choices. */
  defaults: string; own: string;
  json(path: string): ModelsFile;
  /** Ends the server alone, as a lost connection. */
  disconnect(): Promise<void>;
  close(): Promise<void>;
}

/** One Chrome for the test file, started with the first page. */
let chrome: HeadlessChrome | undefined;
afterAll(async () => { await chrome?.close(); });

/**
 * Customer returns' pages from its real engine, with its plan recorded, opened on one of them.
 *
 *   const pages = await openModels(h, "/model-defaults");
 *   await pick(pages.page, FALLBACK, "everything");
 *   expect(pages.json(pages.defaults)).toEqual({ schemaVersion: 6, fallback: { use: "everything" } });
 */
export async function openModels(h: Harness, path: string, options: { width?: number } = {}): Promise<ModelsPages> {
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  await h.engine.refreshAgents();
  const server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  const browser = chrome ??= await launchChrome();
  const opened: BrowserPage[] = [];
  let served = true;
  const disconnect = async () => { if (served) { served = false; await server.close(); } };
  const open = async (at: string, size: { width?: number } = {}) => {
    const page = await browser.open(`${server.address}${at}`, { width: 1200, ...size });
    opened.push(page);
    await page.waitFor(`document.querySelector('[data-row], [data-one-model], [data-unreadable], li[data-plan-row]') !== null`, 30_000);
    return page;
  };
  return {
    page: await open(path, options), open, defaults: modelDefaultsPath(h.env), own: prdSettingsPath(h.stateDirectory),
    json: at => JSON.parse(readFileSync(at, "utf8")) as ModelsFile, disconnect,
    close: async () => { await Promise.all(opened.map(page => page.close().catch(() => undefined))); await disconnect(); },
  };
}

const $ = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
/** Presses the first element matching the selector once it is there and takes a press. */
export async function press(page: BrowserPage, selector: string): Promise<void> {
  await page.waitFor(`${$(selector)} !== null && !${$(selector)}.matches(":disabled")`);
  await page.click(selector);
}
/** Presses the button or link that reads exactly this, once it takes a press. */
export async function pressText(page: BrowserPage, text: string, scope = "main"): Promise<void> {
  const found = `[...document.querySelectorAll(${JSON.stringify(`${scope} button, ${scope} a`)})].find(one => one.textContent.trim() === ${JSON.stringify(text)} && !one.matches(":disabled"))`;
  await page.waitFor(`${found} !== undefined`);
  await page.evaluate(`(() => { ${found}.click(); return true; })()`);
}
/** An element's words on one line, or "" when it isn't there. */
export const words = (page: BrowserPage, selector: string) => page.evaluate<string>(`${$(selector)}?.innerText.replace(/\\s+/g, " ").trim() ?? ""`);

/** The two choices around the table, as scopes for `pick`. */
export const MODE = '[aria-label="How models are picked"]';
export const FALLBACK = '[aria-label="Use a fallback"]';
export const ONE = "[data-one-model]";
/** Presses one choice of a few, by the value it stands for, and waits until it shows as the one in force. */
export async function pick(page: BrowserPage, scope: string, value: string): Promise<void> {
  const choice = `${scope} [data-value=${JSON.stringify(value)}]`;
  await press(page, choice);
  await page.waitFor(`${$(choice)}?.getAttribute("aria-pressed") === "true"`);
}
/** The value in force in a choice of a few. */
export const inForce = (page: BrowserPage, scope: string) => page.evaluate<string>(`${$(`${scope} [aria-pressed="true"]`)}?.dataset.value ?? ""`);

export const cell = (row: DefaultsRow, at: 0 | 1 | 2) => `[data-row="${row}"] button[data-at="${at}"]`;
/** The editor open beneath a row of the table. */
export const editorOf = (row: DefaultsRow) => `[data-row="${row}"] [data-model-editor]`;
/** Opens the editor of one of a row's choices, filling an empty one, unless it is open already, and answers its scope. */
export async function openCell(page: BrowserPage, row: DefaultsRow, at: 0 | 1 | 2): Promise<string> {
  if (!await page.evaluate<boolean>(`${$(cell(row, at))}?.getAttribute("aria-expanded") === "true"`)) await press(page, cell(row, at));
  await page.waitFor(`${$(cell(row, at))}?.getAttribute("aria-expanded") === "true" && ${$(editorOf(row))} !== null`);
  return editorOf(row);
}
/** A row's choices as the table shows them: "Claude Code · Opus · medium". */
export const choices = (page: BrowserPage, row: DefaultsRow) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-row="${row}"] button[data-at]:not(.add)')].map(cell => [cell.querySelector(".choice > small").textContent, cell.querySelector(".model > span").textContent, cell.querySelector(".effort")?.textContent].filter(Boolean).map(one => one.trim()).join(" · "))`);

export interface Editor { title: string; providers: { name: string; on: boolean; notes: string[]; disabled: boolean }[]; models: string[]; model: string; effort: string; efforts: number }
/** What an open editor offers, and what it holds. */
export const editor = (page: BrowserPage, scope: string) => page.evaluate<Editor>(`(() => { const editor = ${$(scope)}; const models = [...editor.querySelectorAll('[aria-label="Model"] [data-value], [aria-label^="Model, "] [data-value]')]; const efforts = [...editor.querySelectorAll('[aria-label="Effort"] [data-value]')]; const on = one => one.getAttribute("aria-pressed") === "true"; return {
  title: editor.getAttribute("aria-label") ?? "",
  providers: [...editor.querySelectorAll('[aria-label="Provider"] [data-value]')].map(one => ({ name: one.firstChild.textContent.trim(), on: on(one), notes: [...one.querySelectorAll("small")].map(note => note.textContent.trim()), disabled: one.matches(":disabled") })),
  models: models.map(one => one.textContent.trim()), model: models.find(on)?.dataset.value ?? "", effort: efforts.find(on)?.dataset.value ?? "", efforts: efforts.length,
}; })()`);

/** Types into a provider's percentage as a person does, then leaves it, presses Enter, or neither. */
export const typeMark = (page: BrowserPage, agentId: string, value: string, then: "leave" | "enter" | "stay" = "stay") => page.evaluate(`(() => { const input = ${$(`[data-mark="${agentId}"] input`)}; input.focus(); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true }));
  ${then === "leave" ? "input.blur();" : then === "enter" ? `input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));` : ""} return true; })()`);
/** Each percentage the page shows, with the line beside it. */
export const marks = (page: BrowserPage) => page.evaluate<{ agent: string; value: string; line: string }[]>(`[...document.querySelectorAll("[data-mark]")].map(row => ({ agent: row.dataset.mark, value: row.querySelector("input").value, line: row.querySelector(".help, .problem").textContent.trim() }))`);

/** Searches Cursor's models in an open editor. */
export const search = (page: BrowserPage, scope: string, text: string) => page.evaluate(`(() => { const input = ${$(`${scope} input[type="search"]`)}; input.value = ${JSON.stringify(text)}; input.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
/** The values of the models an open editor lists. */
export const listed = (scope: string) => `[...document.querySelectorAll(${JSON.stringify(`${scope} [aria-label="Model"] [data-value]`)})].map(one => one.dataset.value)`;

/** Wraps the page's fetch of a models save, as `window.__gate`: `hold` keeps each one until `release`, `refuse` answers in the server's place, a held one once it is released, and `sent` lists them. */
export const gate = (page: BrowserPage, state: { hold?: boolean; refuse?: string | null } = {}) => page.evaluate(`(() => {
  if (!window.__gate) { const real = window.fetch.bind(window); const gate = window.__gate = { hold: false, refuse: null, held: [], sent: [] };
    window.fetch = (url, init) => {
      if (!init || init.method !== "POST" || !String(url).endsWith("/api/model-defaults")) return real(url, init);
      gate.sent.push(JSON.parse(init.body));
      const answer = () => gate.refuse ? Promise.resolve(new Response(JSON.stringify({ ok: false, reason: gate.refuse }), { status: 500, headers: { "Content-Type": "application/json" } })) : real(url, init);
      return gate.hold ? new Promise(resolve => gate.held.push(() => resolve(answer()))) : answer();
    }; }
  Object.assign(window.__gate, ${JSON.stringify(state)}); return true; })()`);
export const held = (page: BrowserPage, count: number) => page.waitFor(`window.__gate.held.length === ${count}`);
export const release = (page: BrowserPage) => page.evaluate(`(() => { window.__gate.held.shift()(); return true; })()`);
export const sent = (page: BrowserPage) => page.evaluate<unknown[]>(`window.__gate.sent`);

/** Presses Refresh on the Accounts card once it takes a press. */
export const refresh = (page: BrowserPage) => press(page, "[data-accounts] button[data-refresh]");
