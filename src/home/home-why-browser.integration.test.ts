// Why is this here? in headless Chrome (Kiln Home Why Is This Here AC-WHY-02, AC-WHY-03, AC-ASK-01 to 04, AC-ASK-07): the
// panel opening under the line's track and closing again, the prompt shown in its box and copied by either button, a copy
// the browser refuses, and the panel kept as the person left it while the list updates itself. The built view, served as
// the home process serves it, with a fixture home list. The clipboard is the browser's boundary: each test replaces
// writeText, to read what was copied or to refuse, since headless Chrome grants a page no clipboard of its own.

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { HomeList } from "./home.js";
import type { HomeItem } from "./scan.js";
import { buildTrack } from "./track.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { METHOD_STAGES } from "../test-support/home-track.js";
import { runningSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
let server: ViewFixtureServer | undefined;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await server?.close(); server = undefined; });

const track = buildTrack({ stages: METHOD_STAGES, source: { done: true }, requirements: { finished: false, done: 2 }, build: { kind: "placeholder" }, audits: { delivery: { status: "to_come" }, test: { status: "to_come" } }, merge: "Merge into develop" });
const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
// Its documents changed three days ago: the page says so in the reader's time (AC-WHY-04).
const changed = new Date(Date.now() - 3 * 24 * 60 * 60_000).toISOString();
const why = (fact: string) => ({ because: "Its PRD is refined, but nothing is marked built.", facts: ["Its documents are in docs/changes/recovery/ on feature/recovery.", fact], move: "Kiln shows it under Finished once feature/recovery is merged into develop.", changed, sharedBranch: "develop" });
const recovery = (fact: string, change: Partial<HomeItem> = {}): HomeItem => ({ id: "acme-shop:docs/changes/recovery", repository: "acme-shop", checkout: "/work/acme-shop", title: "Delivery check recovery", path: "docs/changes/recovery", where: "docs/changes/recovery/",
  group: "idle", button: "open", canSetAside: true, canPutBack: false, alsoChanges: [], track, branch: { name: "feature/recovery", marks: ["not_merged"] },
  nextStep: { state: "known", lead: "Next session runs", title: "Stakeholder review package", skill: "stakeholder-review-package" }, why: why(fact), ...change });

function home(line: HomeItem): HomeList {
  const empty = { needsYou: [], workingNow: [], idle: [], ready: [], notReady: [], finished: [], setAside: [] };
  return { ...empty, [line.group]: [line],
    scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", repositories: ["acme-shop"], nothingFound: [] },
    plan: { status: "read" }, counts: { needsYou: 0, working: line.group === "workingNow" ? 1 : 0 }, fetch: { state: "idle", unreachable: [] }, exit: { state: "open", token: "t1", stops: [], keepsRunning: [] } };
}

const LINE = `li[data-item="acme-shop:docs/changes/recovery"]`;
const pressed = `document.querySelector('${LINE} [data-why-button]').classList.contains("pressed")`;
const checked = `!!document.querySelector('${LINE} [data-copy-prompt] svg')`;
const panelText = `document.querySelector('${LINE} [data-why-panel]')?.innerText.replace(/\\n+/g, "\\n") ?? null`;
const expanded = `document.querySelector('${LINE} [data-why-button]').getAttribute("aria-expanded")`;
const labels = `[...document.querySelectorAll('${LINE} [data-copy-prompt], ${LINE} [data-copy-box]')].map(button => button.textContent.trim())`;

async function opened(line: HomeItem, width = 1280): Promise<BrowserPage> {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home(line) });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width, height: 900 });
  await page.waitFor(`!!document.querySelector('${LINE} [data-why-button]')`, 15_000);
  return page;
}

// Catches a panel drawn somewhere other than under the track, a button that doesn't say it is pressed, a close button that
// doesn't close, a box whose two copy buttons disagree, and Kiln asking its home screen for anything when the person asks.
it("opens the panel under the track, shows and copies the prompt from either button, says where to paste it, and asks the home screen for nothing (AC-WHY-02, AC-ASK-01, AC-ASK-02, AC-ASK-04, AC-ASK-07)", async () => {
  const page = await opened(recovery("It hasn't changed in 4 weeks."));
  try {
    await page.evaluate(`(() => { window.__copied = []; navigator.clipboard.writeText = async text => { window.__copied.push(text); }; })()`);
    expect([await page.evaluate<string>(expanded), await page.evaluate<boolean>(pressed)]).toEqual(["false", false]);
    await page.click(`${LINE} [data-why-button]`);
    await page.waitFor(`${panelText} !== null`);
    // It looks pressed, and says so to assistive technology (AC-WHY-02).
    expect([await page.evaluate<string>(expanded), await page.evaluate<boolean>(pressed)]).toEqual(["true", true]);
    // Directly under the line's track.
    expect(await page.evaluate<boolean>(`document.querySelector('${LINE} .where-next').nextElementSibling.hasAttribute("data-why-panel")`)).toBe(true);
    const text = await page.evaluate<string>(panelText);
    expect(text).toMatch(/^WHY IT['’]S UNDER IDLE\nIts PRD is refined, but nothing is marked built\.\n/);
    expect(text).toContain("Its documents are in docs/changes/recovery/ on feature/recovery.\nIt hasn't changed in 4 weeks.\nIts documents last changed 3 days ago.\nKiln shows it under Finished once feature/recovery is merged into develop.");
    expect(text).toContain("Already done, or further along than this?\nAn agent can check the documents, the git history and every branch, tell you where this work really stands, and, once you agree, fix what makes Kiln show it wrong.");
    expect(text).toContain("Copy a prompt for an agent");

    // Show the prompt: its own box, headed Prompt, with its line breaks.
    await page.click(`${LINE} [data-show-prompt]`);
    await page.waitFor(`!!document.querySelector('${LINE} [data-prompt]')`);
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-show-prompt]').textContent`)).toBe("Hide the prompt");
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-prompt-box] .label').textContent`)).toBe("Prompt");
    const prompt = await page.evaluate<string>(`document.querySelector('${LINE} [data-prompt]').innerText`);
    expect(prompt).toContain(`Line: Delivery check recovery\nPlaced by: Kiln ${version}\n`);
    expect(prompt).toContain("- Its documents last changed 3 days ago.\n");
    expect(prompt.trimEnd()).toMatch(/\n3\. If Kiln has it wrong, .* Change, commit, merge or delete nothing until I say so\.$/);
    expect(await page.evaluate<string>(labels)).toEqual(["Copy a prompt for an agent", "Copy"]);
    expect(await page.evaluate<boolean>(checked)).toBe(false);

    // Either button copies the same text, and both then read Copied, with where to paste it beside the first.
    await page.click(`${LINE} [data-copy-box]`);
    await page.waitFor(`document.querySelector('${LINE} [data-paste-where]')`);
    expect(await page.evaluate<string[]>(labels)).toEqual(["Copied", "Copied"]);
    // With a check mark (AC-ASK-02).
    expect(await page.evaluate<boolean>(checked)).toBe(true);
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-paste-where]').innerText`)).toBe("Paste it into a new Claude Code, Codex or Grok Build session in /work/acme-shop.");
    await page.click(`${LINE} [data-copy-prompt]`);
    expect(await page.evaluate<string[]>("window.__copied")).toEqual([prompt, prompt]);

    // Pressed again, the button closes it; opened again, it starts afresh; the close button closes it too (AC-WHY-03).
    await page.click(`${LINE} [data-why-button]`);
    await page.waitFor(`${panelText} === null`);
    expect([await page.evaluate<string>(expanded), await page.evaluate<boolean>(pressed)]).toEqual(["false", false]);
    await page.click(`${LINE} [data-why-button]`);
    await page.waitFor(`${panelText} !== null`);
    expect([await page.evaluate<boolean>(`!!document.querySelector('${LINE} [data-prompt-box]')`), await page.evaluate<string[]>(labels)]).toEqual([false, ["Copy a prompt for an agent"]]);
    await page.click(`${LINE} [data-why-panel] button[aria-label="Close"]`);
    await page.waitFor(`${panelText} === null`);
    // The close button took itself away: focus is back on the line's button, not lost to the page.
    expect(await page.evaluate<boolean>(`document.activeElement === document.querySelector('${LINE} [data-why-button]')`)).toBe(true);

    // Opening, showing and copying sent nothing to the home screen: the only request is the fetch of origin every page load asks for (AC-ASK-07).
    expect(server!.commands.filter(command => !command.startsWith("POST /api/home/fetch"))).toEqual([]);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); }
});

// Catches a refused copy that leaves the person with nothing to paste, or that still says Copied from an earlier copy; and,
// on a narrow window, a line whose buttons push its main action off the screen.
it("says when the browser refuses the copy, and shows the prompt to select by hand, on a narrow window (AC-ASK-03, AC-WHY-01)", async () => {
  const page = await opened(recovery("It hasn't changed in 4 weeks."), 390);
  try {
    await page.evaluate(`navigator.clipboard.writeText = async () => {}`);
    await page.click(`${LINE} [data-why-button]`);
    await page.waitFor(`${panelText} !== null`);
    await page.click(`${LINE} [data-copy-prompt]`);
    await page.waitFor(`document.querySelector('${LINE} [data-paste-where]')`);
    await page.evaluate(`navigator.clipboard.writeText = async () => { throw new DOMException("Write permission denied.", "NotAllowedError"); }`);
    await page.click(`${LINE} [data-copy-prompt]`);
    await page.waitFor(`document.querySelector('${LINE} [data-copy-failed]')`);
    expect(await page.evaluate<string>(`document.querySelector('${LINE} [data-copy-failed]').innerText`)).toBe("Kiln couldn't copy it. Select the prompt below and copy it yourself.");
    expect(await page.evaluate<string[]>(labels)).toEqual(["Copy a prompt for an agent", "Copy"]);
    // The prompt is there to select.
    const selected = await page.evaluate<string>(`(() => { const box = document.querySelector('${LINE} [data-prompt]'); const range = document.createRange(); range.selectNodeContents(box); getSelection().removeAllRanges(); getSelection().addRange(range); return getSelection().toString(); })()`);
    expect(selected).toMatch(/^Kiln's home screen shows this line under Idle/);
    expect(await page.evaluate<boolean>(`!!document.querySelector('${LINE} [data-paste-where]')`)).toBe(false);
    // Nothing runs off the side: the line's buttons wrap rather than push Open past the edge.
    expect(await page.evaluate<number>("document.documentElement.scrollWidth")).toBeLessThanOrEqual(390);
  } finally { await page.close(); }
});

// Catches a panel that closes, or forgets the shown prompt and Copied, each time the list updates, or that stays open on a
// line that moved to a group with no button.
it("keeps an open panel as the person left it while the list updates, follows the line's new facts, and closes when the line leaves for Working now (AC-WHY-03)", async () => {
  const page = await opened(recovery("It hasn't changed in 4 weeks."));
  try {
    await page.evaluate(`navigator.clipboard.writeText = async () => {}`);
    await page.click(`${LINE} [data-why-button]`);
    await page.waitFor(`${panelText} !== null`);
    await page.click(`${LINE} [data-show-prompt]`);
    await page.click(`${LINE} [data-copy-prompt]`);
    await page.waitFor(`document.querySelector('${LINE} [data-paste-where]')`);
    server!.send("home", home(recovery("Its branch changed a minute ago.")));
    await page.waitFor(`${panelText}?.includes("Its branch changed a minute ago.")`);
    // The prompt follows the new facts too, though it may be drawn a moment after the panel.
    await page.waitFor(`document.querySelector('${LINE} [data-prompt]')?.innerText.includes("- Its branch changed a minute ago.")`);
    expect(await page.evaluate<string[]>(labels)).toEqual(["Copied", "Copied"]);
    expect(await page.evaluate<boolean>(`!!document.querySelector('${LINE} [data-paste-where]')`)).toBe(true);
    // To Working now, which has no button: the panel closes, and comes back closed.
    server!.send("home", home(recovery("x", { group: "workingNow", state: { kind: "working", words: "Writing the stakeholder review" } })));
    await page.waitFor(`!document.querySelector('${LINE} [data-why-button]')`);
    expect(await page.evaluate<string | null>(panelText)).toBeNull();
    server!.send("home", home(recovery("It hasn't changed in 4 weeks.")));
    await page.waitFor(`!!document.querySelector('${LINE} [data-why-button]')`);
    expect([await page.evaluate<string>(expanded), await page.evaluate<string | null>(panelText)]).toEqual(["false", null]);
  } finally { await page.close(); }
});

// Catches the panel left looking for a track that source material no longer has (Kiln Home Find Your Work AC-TRACK-01).
it("opens the panel under the next step on a line with no track (Kiln Home Find Your Work AC-TRACK-01)", async () => {
  const brief = recovery("No Kiln run started from it.", { group: "ready", kind: "brief", button: "review_and_start", where: "source-material/recovery/", nextStep: { state: "known", lead: "Next session runs", title: "Write the PRD", skill: "prd-writing-standards" } });
  delete brief.track;
  const page = await opened(brief);
  try {
    await page.click(`${LINE} [data-why-button]`);
    await page.waitFor(`${panelText} !== null`);
    expect(await page.evaluate<boolean>(`!!document.querySelector('${LINE} [data-track]')`)).toBe(false);
    expect(await page.evaluate<string>(`document.querySelector('${LINE} .where-next').lastElementChild.getAttribute("data-next")`)).toBe("known");
    expect(await page.evaluate<boolean>(`document.querySelector('${LINE} .where-next').nextElementSibling.hasAttribute("data-why-panel")`)).toBe(true);
  } finally { await page.close(); }
}, 30_000);
