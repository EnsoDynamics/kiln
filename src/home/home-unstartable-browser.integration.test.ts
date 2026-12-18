// A folder Kiln can't start from on the home screen, in headless Chrome (Kiln Home Unrecognized Source Folders AC-FOLDER-03,
// AC-FOLDER-04, AC-FIX-01 to 06, AC-BRING-01): the line's amber Needs you and See what to fix, the panel it opens under the line
// with its copy buttons, the panel kept open across the list's updates and gone with the line, and the Bring in panel's sentence.
// The built view, served as the home process serves it, with a fixture home list.

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { HomeList } from "./home.js";
import type { HomeItem } from "./scan.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { runningSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
let server: ViewFixtureServer | undefined;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await server?.close(); server = undefined; });

const PROMPT = "Use the Enso Method's requirements-intake skill. source-material/store-hours-export/ is already in this repository, but it was brought in without that skill, so Kiln can't find its brief. Finish bringing it in, commit it on develop, and stop there.";
const COMMAND = "cd /work/acme-shop && claude";
// The home's own command differs from the line's, so a panel showing the wrong one fails (AC-FIX-03).
const SCOPE_COMMAND = "cd /work && claude";
const SENTENCE = "One file here is probably the brief, but it isn't named store-hours-export-brief.md, so Kiln won't start from it.";

function folder(files: string[], change: Partial<HomeItem> = {}): HomeItem {
  return { id: "acme-shop:source-material/store-hours-export", repository: "acme-shop", checkout: "/work/acme-shop", title: "Store hours export", path: "source-material/store-hours-export", where: "source-material/store-hours-export/",
    group: "notReady", summary: `In source-material/, ${files.length} files, none named as a brief.`, nextStep: { state: "known", lead: "Needs you", title: SENTENCE }, branch: { name: "develop", marks: [] },
    lastChanged: new Date(Date.now() - 60 * 60_000).toISOString(), canSetAside: true, canPutBack: false, alsoChanges: [],
    unstartable: { brief: "store-hours-export-brief.md", files, fix: { command: COMMAND, prompt: PROMPT } }, ...change };
}
function home(lines: Partial<Pick<HomeList, "ready" | "notReady">>): HomeList {
  return {
    scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", sessionCommand: SCOPE_COMMAND, repositories: ["acme-shop"], nothingFound: [] },
    plan: { status: "read" }, counts: { needsYou: 0, working: 0 }, fetch: { state: "idle", unreachable: [] }, exit: { state: "open", token: "t1", stops: [], keepsRunning: [] },
    needsYou: [], workingNow: [], idle: [], ready: [], notReady: [], finished: [], setAside: [], ...lines,
  };
}
const FILES = ["store-hours-export-email-thread-2026-12-10.md", "store-hours-export-requirements-brief-2026-12-11.md"];
const LINE = 'li[data-item="acme-shop:source-material/store-hours-export"]';
const AMBER = "rgb(230, 180, 80)";
// The panel under the line. The line changed within the hour, so it is also a Recently changed row, whose panel opens with it
// (Kiln Home Find Your Work AC-RECENT-03); that one is proved in home-find-browser.integration.test.ts.
const PANEL = `${LINE} [data-fix-panel]`;

// Catches a line that looks like ordinary work (red or filled Needs you, a dark button, Open or Review and start), a panel that
// opens anywhere but under its line, a button that doesn't say Close or tell assistive technology, wrong copy, a panel closed by
// the list's update or showing stale files, a panel left behind once the folder is finished, and the old Bring in sentence.
it("opens See what to fix under its line, copies the command and prompt, keeps the panel across updates and drops it with the line (AC-FOLDER-03, AC-FOLDER-04, AC-FIX-01 to 06, AC-BRING-01)", async () => {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home({ notReady: [folder(FILES)] }) });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  try {
    await page.waitFor(`!!document.querySelector('${LINE} [data-fix]')`, 15_000);
    await page.evaluate(`window.__copied = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.__copied.push(text); } } }); true`);
    // The line: Set aside and an amber See what to fix, an amber Needs you label and its sentence, its summary first among its facts in
    // amber with source-material/ in mono and no More (Kiln Home Find Your Work AC-FACTS-01), and no track.
    expect(await page.evaluate<string[]>(`[...document.querySelector('${LINE} .actions').querySelectorAll("button")].map(b => b.innerText.trim())`)).toEqual(["Set aside", "See what to fix"]);
    const button = await page.evaluate<{ background: string; expanded: string | null }>(`(() => { const b = document.querySelector('${LINE} [data-fix]'); return { background: getComputedStyle(b).backgroundColor, expanded: b.getAttribute("aria-expanded") }; })()`);
    expect(button).toEqual({ background: AMBER, expanded: "false" });
    const lead = await page.evaluate<{ text: string; color: string; background: string }>(`(() => { const l = document.querySelector('${LINE} .next .lead'); const s = getComputedStyle(l); return { text: l.innerText, color: s.color, background: s.backgroundColor }; })()`);
    expect(lead).toEqual({ text: "NEEDS YOU", color: AMBER, background: "rgba(0, 0, 0, 0)" });
    expect(await page.evaluate<string>(`document.querySelector('${LINE} .next .words').innerText`)).toBe(SENTENCE);
    expect(await page.evaluate<string>(`document.querySelector('${LINE} .next .words .mono').innerText`)).toBe("store-hours-export-brief.md");
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-kind]').textContent`)).toBe("In source-material/, 2 files, none named as a brief.");
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-kind] .mono').textContent`)).toBe("source-material/");
    expect(await page.evaluate<string>(`getComputedStyle(document.querySelector('${LINE} [data-kind]')).color`)).toBe(AMBER);
    expect(await page.evaluate<boolean>(`!!document.querySelector('${LINE} [data-facts] [data-summary]') && !document.querySelector('${LINE} button.more')`)).toBe(true);
    expect(await page.evaluate<boolean>(`!document.querySelector('${LINE} [data-track]') && !document.querySelector('${LINE} [data-open]') && !document.querySelector('[data-fix-panel]')`)).toBe(true);

    // Pressed: the panel opens directly under the line, and the button reads Close and says it is open.
    const asked = [...server.commands];
    await page.click(`${LINE} [data-fix]`);
    await page.waitFor(`!!document.querySelector('${LINE} [data-fix-panel]')`);
    expect(await page.evaluate<boolean>(`document.querySelector('${LINE}').lastElementChild === document.querySelector('${PANEL}')`)).toBe(true);
    expect(await page.evaluate<{ text: string; expanded: string | null; controls: string | null; panel: string }>(`(() => { const b = document.querySelector('${LINE} [data-fix]'); return { text: b.innerText.trim(), expanded: b.getAttribute("aria-expanded"), controls: b.getAttribute("aria-controls"), panel: document.querySelector('${PANEL}').id }; })()`))
      .toEqual({ text: "Close", expanded: "true", controls: "fix-acme-shop:source-material/store-hours-export", panel: "fix-acme-shop:source-material/store-hours-export" });
    const panel = await page.evaluate<string>(`document.querySelector('${PANEL}').innerText.replace(/\\s+/g, " ").trim()`);
    expect(panel).toBe(["WHY IT ISN'T READY",
      "Kiln starts a folder from a brief named store-hours-export-brief.md, or from an intake record. None of the files in this folder has either name, so Kiln can't tell which one says what to build. Nothing new needs bringing in; the folder just needs finishing.",
      ...FILES,
      "Open Claude Code or Codex in this repository. From a terminal, this does it.", COMMAND, "Copy command", "For Codex, type codex in place of claude.",
      "Paste this. It's complete; there's nothing to add.", PROMPT, "Copy prompt",
      "The session names the brief, or asks you which file it is, and commits. This line then moves up to Ready to start by itself."].join(" "));
    // Three numbered steps, as the Bring in panel numbers its own.
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll('${PANEL} ol.steps > li')].map(li => getComputedStyle(li, "::before").content)`)).toEqual(["counter(step)", "counter(step)", "counter(step)"]);

    // Both copy buttons copy and say so.
    await page.evaluate(`[...document.querySelectorAll('${PANEL} button')].find(b => b.innerText.includes("Copy command")).click()`);
    await page.evaluate(`[...document.querySelectorAll('${PANEL} button')].find(b => b.innerText.includes("Copy prompt")).click()`);
    await page.waitFor(`window.__copied.length === 2`);
    expect(await page.evaluate<string[]>(`window.__copied`)).toEqual([COMMAND, PROMPT]);
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll('${PANEL} button')].map(b => b.innerText.trim())`)).toEqual(["Copied", "Copied"]);
    // Opening it and copying changed nothing: the home was asked for nothing after the page's own start.
    expect(server.commands).toEqual(asked);
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-fix]').innerText.trim()`)).toBe("Close");

    // The list updates with a third file: the panel stays open and shows it.
    server.send("home", home({ notReady: [folder([...FILES, "store-hours-export-sketch.png"])] }));
    await page.waitFor(`document.querySelectorAll('${PANEL} [data-files] li').length === 3`);
    expect(await page.evaluate<boolean>(`!!document.querySelector('${LINE} [data-fix-panel]')`)).toBe(true);

    // Pressed again it closes.
    await page.click(`${LINE} [data-fix]`);
    await page.waitFor(`!document.querySelector('[data-fix-panel]')`);
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-fix]').getAttribute("aria-expanded")`)).toBe("false");

    // Open, then the folder is finished: the line moves up to Ready to start and the panel goes with it; back again, it is closed.
    await page.click(`${LINE} [data-fix]`);
    await page.waitFor(`!!document.querySelector('[data-fix-panel]')`);
    server.send("home", home({ ready: [folder(FILES, { group: "ready", kind: "brief", button: "review_and_start", nextStep: { state: "known", lead: "Next session runs", skill: "prd-writing-standards", title: "Write the PRD" } })] }));
    await page.waitFor(`document.querySelector('${LINE}')?.dataset.group === "ready"`);
    expect(await page.evaluate<boolean>(`!document.querySelector('[data-fix-panel]') && !document.querySelector('${LINE} [data-fix]')`)).toBe(true);
    server.send("home", home({ notReady: [folder(FILES)] }));
    await page.waitFor(`document.querySelector('${LINE}')?.dataset.group === "notReady"`);
    expect(await page.evaluate<boolean>(`!document.querySelector('[data-fix-panel]')`)).toBe(true);

    // A line that loses See what to fix, such as one only origin has now, drops an open panel too.
    await page.click(`${LINE} [data-fix]`);
    await page.waitFor(`!!document.querySelector('[data-fix-panel]')`);
    server.send("home", home({ notReady: [folder(FILES, { nextStep: { state: "known", lead: "Next step", title: "Committed on origin's develop only. Bring your local develop up to date, and Kiln shows what to fix." }, unstartable: { brief: "store-hours-export-brief.md", files: FILES } })] }));
    await page.waitFor(`!document.querySelector('${LINE} [data-fix]')`);
    expect(await page.evaluate<boolean>(`!document.querySelector('[data-fix-panel]')`)).toBe(true);
    expect(await page.evaluate<string[]>(`[...document.querySelector('${LINE} .actions').querySelectorAll("button")].map(b => b.innerText.trim())`)).toEqual(["Set aside"]);

    // Bring in something new says only feedback folders are left out.
    await page.evaluate(`[...document.querySelectorAll("button")].find(b => b.innerText.trim() === "Bring in something new").click()`);
    await page.waitFor(`!!document.querySelector('[aria-label="Bring your source material in"]')`);
    const bring = await page.evaluate<string>(`document.querySelector('[aria-label="Bring your source material in"]').innerText.replace(/\\s+/g, " ")`);
    expect(bring).toContain("or a planned PRD in an initiative. Feedback folders in source-material/ are not listed.");
    expect(bring).not.toContain("Other folders");
  } finally { await page.close(); }
}, 60_000);

// Catches a copy the browser refuses handled differently from the Bring in panel's.
it("handles a copy the browser refuses as the Bring in panel does (AC-FIX-04)", async () => {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home({ notReady: [folder(FILES)] }) });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  try {
    await page.waitFor(`!!document.querySelector('${LINE} [data-fix]')`, 15_000);
    await page.evaluate(`window.__tried = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.__tried.push(text); throw new Error("refused"); } } }); window.addEventListener("unhandledrejection", e => e.preventDefault()); true`);
    await page.click(`${LINE} [data-fix]`);
    await page.evaluate(`[...document.querySelectorAll("button")].find(b => b.innerText.trim() === "Bring in something new").click()`);
    await page.waitFor(`!!document.querySelector('[data-fix-panel]') && !!document.querySelector('[aria-label="Bring your source material in"]')`);
    const press = (scope: string, label: string) => page.evaluate(`[...document.querySelectorAll('${scope} button')].find(b => b.innerText.includes("${label}")).click()`);
    await press(PANEL, "Copy prompt");
    await press('[aria-label="Bring your source material in"]', "Copy prompt");
    await page.waitFor(`window.__tried.length === 2`);
    const labels = (scope: string) => page.evaluate<string[]>(`[...document.querySelectorAll('${scope} button')].map(b => b.innerText.trim()).filter(t => t.startsWith("Cop"))`);
    expect(await labels(PANEL)).toEqual(["Copy command", "Copy prompt"]);
    expect(await labels('[aria-label="Bring your source material in"]')).toEqual(["Copy command", "Copy prompt"]);
  } finally { await page.close(); }
}, 60_000);
