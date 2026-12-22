import { inUse } from "../test-support/sample-snapshots.js";
// The browser view in a real browser (technical design, Testing Approach, "The view"): each
// mockup screen rendered by headless Chrome from a fixture Snapshot carrying that mockup's
// sample data, v1's and the multi-repo delivery change's (multi-repo AC-SHOW-01), under Kiln's own Content Security Policy, with its copy checked against the
// mockup's; the Disconnected and reconnect behavior against a server that stops and returns;
// and a final message holding raw HTML shown as text (PRD AC-STOP-02). The usage-limit recovery
// change's two screens are compared with its mockups the same way, and v1's settings get the
// row it adds under keep-awake (usage-limit recovery AC-AUTO-04, AC-LIMIT-01 to 04).
//
// Set KILN_SCREENSHOTS=<folder> to also write each screen and its mockup as PNGs side by side,
// for comparing them by eye (AC-LOOK-01).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { SessionOutputReader, type OutputLine } from "../session/session-output.js";
import { boundPort } from "../test-support/os-ports.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { git } from "../test-support/git-repositories.js";
import { createHarness, landingSession, waitFor } from "../test-support/engine-harness.js";
import { startLocalServer } from "./local-server.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import {
  completeRepositoriesSnapshot,
  completeSnapshot,
  completeDeliveryHistorySnapshot,
  documentsFoundRepositoriesSnapshot,
  documentsFoundSnapshot,
  needsYouCrashedSnapshot,
  needsYouMessageSnapshot,
  pausedSnapshot,
  needsYouRepositoriesSnapshot,
  needsYouUsageLimitSnapshot,
  PHASE_DETAIL_LINES,
  RUNNING_NOW,
  runningRepositoriesSnapshot,
  runningSnapshot,
  USAGE_LIMIT_NOW,
  waitingSnapshot,
} from "../test-support/sample-snapshots.js";

const MOCKUPS = new URL("../../docs/design/mockups/", import.meta.url);
/** The multi-repo delivery change's mockups, from MOCKUPS. */
const REPOSITORIES_MOCKUPS = "../../changes/kiln-multi-repo-delivery/mockups/";
/** The usage-limit recovery change's mockups, from MOCKUPS. */
const RECOVERY_MOCKUPS = "../../changes/kiln-usage-limit-recovery/mockups/";
/**
 * Resume's card as kiln-screen-needs-you-resume.html draws it (usage-limit recovery AC-RESUME-01),
 * with no example note, since the view's note starts empty and shows only its placeholder.
 */
const RESUME_CARD = (() => {
  const html = readFileSync(new URL(`${RECOVERY_MOCKUPS}kiln-screen-needs-you-resume.html`, MOCKUPS), "utf8");
  const card = html.slice(html.lastIndexOf("<section", html.indexOf("Let Kiln carry on")));
  return card.slice(0, card.indexOf("</section>") + "</section>".length).replace(/(<textarea[^>]*>)[^<]*(<\/textarea>)/, "$1$2");
})();
/** Empties the Resume mockup's example note, as the view's note starts. */
const EMPTY_NOTE = `(() => { document.querySelector("textarea").textContent = ""; return true; })()`;
/**
 * Adds Resume's card, for `phase`, to a Needs you mockup drawn before it: above the steps, which
 * become the other way, where the Resume mockup puts it (AC-RESUME-01; multi-repo AC-SHOW-01).
 */
const withResumeCard = (phase: string) => `(() => {
  const eyebrow = [...document.querySelectorAll("span")].find((e) => e.textContent === "Pick it up yourself");
  const holder = document.createElement("div");
  holder.innerHTML = ${JSON.stringify(RESUME_CARD)};
  const card = holder.firstElementChild;
  const text = [...card.querySelectorAll("p")].find((e) => e.textContent.includes("continuing with Phase 2b"));
  text.textContent = text.textContent.replace("Phase 2b", ${JSON.stringify(phase)});
  eyebrow.closest("section").before(card);
  eyebrow.textContent = "Or pick it up yourself";
  return true;
})()`;
/**
 * A Needs you side panel drawn before checks at a stop, as AC-STOPCHECK-01 changes it before any
 * recheck: the rows saved at the stop read Why Kiln stopped, failing first, the passing ones under
 * Also checked when Kiln stopped, and the wording that calls them the completion checks waits.
 */
const AT_A_STOP = `(() => {
  const aside = document.querySelector("aside");
  const eyebrow = aside.querySelector("span");
  eyebrow.textContent = "Why Kiln stopped";
  const list = aside.querySelector("ul");
  const passing = [...list.children].filter((li) => [...li.querySelectorAll("span")].some((e) => e.textContent === "Yes"));
  if (passing.length) {
    const also = eyebrow.cloneNode(true);
    also.textContent = "Also checked when Kiln stopped";
    const rest = list.cloneNode(false);
    passing.forEach((li) => rest.append(li));
    list.after(also, rest);
  }
  const checked = [...aside.querySelectorAll("span")].find((e) => /^Checked /.test(e.textContent));
  checked.textContent = checked.textContent.replace(/^Checked /, "Checked when Kiln stopped, ");
  [...aside.querySelectorAll("p")].find((e) => e.textContent.startsWith("This is the same check"))?.remove();
  const finish = [...document.querySelectorAll("p")].find((e) => e.textContent.includes("Kiln only looks at the"));
  if (finish) finish.textContent = finish.textContent.replace(/ Kiln only looks at the (three|four) checks on the right, so it doesn’t matter how/, " It doesn’t matter how");
  return true;
})()`;
/**
 * Documents found's passed check as Kiln Start Uncommitted Files AC-DIRTY-03 words it, in the place
 * and style the mockup draws "Working tree is clean" or "Working tree of product is clean".
 */
const COMMITTED_ROW = `(() => {
  const words = "This PRD’s documents are committed";
  // The innermost span with those words: the one around them, not the row that also holds the check mark.
  const named = [...document.querySelectorAll("span")].filter((e) => e.textContent.trim() === "Working tree of product is clean").at(-1);
  // Beside its check mark, as the single-repository mockup draws it: the row names no repository now.
  if (named) { named.replaceWith(document.createTextNode(words)); return true; }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.data.trim() === "Working tree is clean") { node.data = node.data.replace("Working tree is clean", words); return true; }
  }
  return false;
})()`;
/** Two additions to a mockup, in order. */
const both = (first: string, second: string) => `(${first}) && (${second})`;
/**
 * A Complete mockup drawn before time totals, as AC-TOTAL-01 changes it: the running time leaves
 * the state row, and the PRD total line sits under it, in kiln-prd-time-totals.html's style.
 */
const WITH_PRD_TOTAL = (running: string, waiting: string, span: string) => `(() => {
  const time = [...document.querySelectorAll("span")].find((e) => e.textContent === "5h 38m");
  const row = time.parentElement;
  time.previousElementSibling.remove();
  time.remove();
  const line = document.createElement("p");
  line.style.cssText = "flex-basis: 100%; margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; padding-top: 12px; border-top: 1px solid rgba(237, 232, 221, 0.12); max-width: 640px; font-size: 14px; color: #bdb6a8; box-sizing: border-box";
  const dim = "color: #8c8577";
  const strong = (value) => '<b style="color: #ede8dd; font-weight: 500">' + value + "</b>";
  line.innerHTML = '<span style="font-size: 11px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; ' + dim + '">PRD total</span>'
    + "<span>" + strong(${JSON.stringify(running)}) + " running</span>"
    + '<span aria-hidden="true" style="' + dim + '">·</span>'
    + "<span>" + strong(${JSON.stringify(waiting)}) + " waiting</span>"
    + '<span aria-hidden="true" style="' + dim + '">·</span>'
    + '<span style="' + dim + '">' + ${JSON.stringify(span)} + "</span>";
  row.append(line);
  return true;
})()`;
/** Complete's totals in the sample (sample-snapshots.ts COMPLETE_TIMING). */
const COMPLETE_TOTAL = WITH_PRD_TOTAL("5h 37m", "1m", "9:17 AM to 2:55 PM");
/** "Resume after a usage limit" in the waiting mockup's words (usage-limit recovery AC-AUTO-04). */
const LIMIT_SETTING = { label: "Resume after a usage limit", help: "Switch off to finish the phase yourself; Needs you then shows how." };
/**
 * The settings panel v1 drew, as usage-limit recovery changes it (AC-AUTO-03, AC-AUTO-04):
 * keep-awake covers a wait too, and "Resume after a usage limit" sits under it as a row like it,
 * with the waiting mockup's wording and checkbox.
 */
const WITH_LIMIT_SETTING = `(() => {
  const value = [...document.querySelectorAll("dd")].find((e) => e.textContent === "While a session works");
  value.textContent = "While a session works or Kiln waits";
  const row = value.parentElement.parentElement;
  const added = row.cloneNode(true);
  const words = added.firstElementChild;
  words.querySelector("dt").textContent = ${JSON.stringify(LIMIT_SETTING.label)};
  words.querySelector("dd").remove();
  const help = words.querySelector("dd");
  help.textContent = ${JSON.stringify(LIMIT_SETTING.help)};
  help.style.fontSize = "13px";
  added.querySelector("input").setAttribute("aria-label", ${JSON.stringify(LIMIT_SETTING.label)});
  row.after(added);
  return true;
})()`;
/** Documents found's keep-awake checkbox, with "Resume after a usage limit" under it in the same form (AC-AUTO-04). */
const WITH_LIMIT_CHECKBOX = `(() => {
  const awake = document.querySelector('label[for="awake"]');
  const added = awake.cloneNode(true);
  added.setAttribute("for", "resume-after-limit");
  added.querySelector("input").id = "resume-after-limit";
  const [label, help] = added.querySelectorAll("span > span");
  label.textContent = ${JSON.stringify(LIMIT_SETTING.label)};
  help.textContent = ${JSON.stringify(LIMIT_SETTING.help)};
  awake.after(added);
  // Documents found's keep-awake label names the wait too (usage-limit recovery AC-AUTO-03).
  for (const span of awake.querySelectorAll("span")) {
    if (span.textContent === "Keep this computer awake while a session works") span.textContent += " or Kiln waits";
  }
  return true;
})()`;
/** Documents found's line on what sessions may do in a repository they add (multi-repo AC-SPACE-03, AC-PRS-04). */
const SESSIONS_ADD = "Sessions can add a repository they find they need. There Kiln may commit and push to the feature branch, started from develop or its default branch, and open one pull request into that base.";
const PHASES_RUN = "Phases run One at a time In parallel";
const AMBER = "rgb(230, 180, 80)";
const GREEN = "rgb(156, 196, 154)";
const TIME_ZONE = "America/New_York";
let chrome: HeadlessChrome;

beforeAll(async () => {
  chrome = await launchChrome();
});
afterAll(async () => {
  await chrome?.close();
});

async function waitUntil(condition: () => boolean, ms = 10_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting.");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Clicks the first button or link whose text is exactly `label`, once it is enabled. */
async function click(page: BrowserPage, label: string): Promise<void> {
  const target = `[...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`;
  await page.waitFor(`(() => { const element = ${target}; return element && !element.matches(":disabled"); })()`);
  // Recheck in the click's browser task; never retry an action or bypass its guard.
  await page.evaluate(`(() => { const element = ${target}; if (!element || element.matches(":disabled")) throw new Error("Control is not enabled."); element.click(); })()`);
}

describe("browser control actions", () => {
  it("waits for an enabled control before issuing exactly one click", async () => {
    const html = `<button disabled data-clicks="0" onclick="this.dataset.clicks = String(Number(this.dataset.clicks) + 1)">Continue</button>`;
    const page = await chrome.open(`data:text/html,${encodeURIComponent(html)}`);
    let action: Promise<void> | undefined;
    let completed = false;
    try {
      await page.waitFor(`document.querySelector("button")?.disabled === true`);
      action = click(page, "Continue").then(() => { completed = true; });
      // A DevTools round trip is a barrier after the driver's initial browser work.
      // A raw .click() on a disabled button completes silently without an event.
      await page.evaluate(`document.querySelector("button").disabled`);
      expect(completed).toBe(false);
      expect(await page.evaluate(`document.querySelector("button").dataset.clicks`)).toBe("0");
      await page.evaluate(`document.querySelector("button").disabled = false`);
      await action;
      expect(completed).toBe(true);
      expect(await page.evaluate(`document.querySelector("button").dataset.clicks`)).toBe("1");
      expect(page.problems).toEqual([]);
    } finally {
      await page.evaluate(`document.querySelector("button").disabled = false`).catch(() => undefined);
      await action?.catch(() => undefined);
      await page.close();
    }
  });
});

/** Replaces the clipboard with a recorder, so a test can read what each Copy button copied. */
const recordClipboard = (page: BrowserPage) => page.evaluate(`window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.__copied.push(text); } } }); true`);
/** The text of the element with the largest font on the screen (AC-LOOK-02). */
const largestText = (page: BrowserPage) =>
  page.evaluate<string>(`[...document.querySelectorAll("body *")].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).sort((a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0].textContent.trim()`);
const copied = (page: BrowserPage) => page.evaluate<string[]>("window.__copied");

/** The page's words, one space between them, the way a person reads them; eyebrows' capitals aside. */
const words = async (page: BrowserPage) => flat(await page.evaluate<string>("document.body.innerText"));
const flat = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

async function openScreen(snapshot: Snapshot, path = "", clock = RUNNING_NOW, output = PHASE_DETAIL_LINES, refuse?: Record<string, string>) {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output, ...(refuse ? { refuse } : {}) });
  const page = await chrome.open(`${server.address}${path}`, { clock, timeZone: TIME_ZONE });
  await page.waitFor(`document.querySelector("h1")`);
  return { server, page };
}

it("keeps huge audit output compact, puts the recorded failure first and preserves full output", async () => {
  const snapshot = needsYouCrashedSnapshot();
  const stop = snapshot.needsYou!;
  const failure = "Could not establish Codex process ownership. Ownership helper: exit 1; /bin/ps exit 17; ps: synthetic denial";
  stop.agentId = "codex"; stop.agent = "Codex"; stop.cleanupFailure = failure;
  stop.lastLines = [
    { line: 1, at: stop.stoppedAt, source: "subagent", threadId: "synthetic-child", text: "source-code-canary\n".repeat(5000) },
    { line: 2, at: stop.stoppedAt, source: "stderr", text: failure },
  ];
  const { server, page } = await openScreen(snapshot, "", RUNNING_NOW, stop.lastLines);
  try {
    const facts = await page.evaluate<{ length: number; height: number; failureAbove: boolean; shortened: boolean }>(`(() => {
      const excerpt = document.querySelector('.ended .lines');
      const failure = document.querySelector('.ended .failure');
      return { length: excerpt.innerText.length, height: excerpt.getBoundingClientRect().height,
        failureAbove: failure.getBoundingClientRect().bottom <= excerpt.getBoundingClientRect().top,
        shortened: document.querySelector('.excerpt-note').innerText.includes('Excerpt shortened') };
    })()`);
    expect(facts.length).toBeLessThan(3000);
    expect(facts.height).toBeLessThan(650);
    expect(facts.failureAbove).toBe(true);
    expect(facts.shortened).toBe(true);
    const folder = process.env.KILN_SCREENSHOTS;
    if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, "bounded-audit-failure.png"), await page.screenshot()); }
    await page.evaluate(`document.querySelector('.ended .arrow-link').click()`);
    await page.waitFor(`document.body.innerText.includes('source-code-canary')`);
    // The output endpoint retains the exact saved record, not the shortened stop excerpt.
    const saved = await page.evaluate<string>(`fetch('/api/sessions/${stop.sessionId}').then(r => r.json()).then(v => v.lines[0].text)`);
    expect(saved).toBe(stop.lastLines[0]!.text);
  } finally { await page.close(); await server.close(); }
});

async function saveScreenshots(name: string, page: BrowserPage, mockup: string, clock: number) {
  const folder = process.env.KILN_SCREENSHOTS;
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}-view.png`), await page.screenshot());
  const drawn = await chrome.open(new URL(mockup, MOCKUPS).href, { clock, timeZone: TIME_ZONE });
  await drawn.waitFor(`document.fonts.status === "loaded"`, 15_000).catch(() => undefined);
  writeFileSync(join(folder, `${name}-mockup.png`), await drawn.screenshot());
  await drawn.close();
}

/** A piece of text as a page draws it, and the panel behind it. */
interface TextBox {
  text: string;
  box: number[];
  color: string;
  font: string;
  panel: string;
}

/**
 * Every element with text of its own: the text, its box on the page, its color and type, and the
 * background and border of the nearest element behind it that has a background (its panel).
 */
const TEXT_LAYOUT = `[...document.querySelectorAll("body *")]
  .filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
  .map((e) => {
    const style = getComputedStyle(e);
    let panel = e;
    while (panel.parentElement && getComputedStyle(panel).backgroundColor === "rgba(0, 0, 0, 0)") panel = panel.parentElement;
    const behind = getComputedStyle(panel);
    const { x, y, width, height } = e.getBoundingClientRect();
    return {
      // How long ago the last update came is live, not drawn: the view's reads 0s.
      text: [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\\s+/g, " ").trim().replace(/^· updated \\d+s ago$/, "· updated Ns ago"),
      box: [x, y + scrollY, width, height].map(Math.round),
      color: style.color,
      font: [style.fontFamily.split(",")[0].replace(/["']/g, "").trim(), style.fontSize, style.fontWeight, style.fontStyle, style.textTransform, style.letterSpacing].join(" "),
      // A border in the panel's own color doesn't show.
      panel: behind.borderTopWidth === "0px" || behind.borderTopColor === behind.backgroundColor ? behind.backgroundColor : [behind.backgroundColor, behind.borderTopColor, behind.borderTopWidth].join(" "),
    };
  })`;

/** Resolves once every font face the page declares has loaded. */
const FONTS_LOADED = `Promise.all([...document.fonts].map((face) => face.load())).then(() => document.fonts.ready).then(() => true)`;

/**
 * Swaps a mockup's Google Fonts stylesheet for the font files the view bundles (view/src/main.ts),
 * so the comparison measures layout and type, not two builds of the same fonts, and needs no network.
 */
const VIEW_FONTS = ["instrument-serif/latin-400", "instrument-serif/latin-ext-400", "inter/latin-400", "inter/latin-ext-400", "inter/latin-500", "inter/latin-ext-500", "inter/latin-600", "inter/latin-ext-600", "jetbrains-mono/latin-400", "jetbrains-mono/latin-ext-400"]
  .map((name) => new URL(`../../node_modules/@fontsource/${name}.css`, import.meta.url).href);
const USE_VIEW_FONTS = `(async () => {
  document.querySelector('link[href^="https://fonts.googleapis.com/"]').remove();
  await Promise.all(${JSON.stringify(VIEW_FONTS)}.map((href) => new Promise((resolve, reject) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: resolve, onerror: () => reject(new Error(href)) });
    document.head.append(link);
  })));
  await ${FONTS_LOADED};
  // With subset fonts a ch falls back to 0.5em; the mockup's reference PNG measures it by the font's "0".
  for (const element of document.querySelectorAll('[style*="ch"]')) {
    const match = /max-width: ([\\d.]+)ch/.exec(element.getAttribute("style"));
    if (!match) continue;
    const zero = element.appendChild(Object.assign(document.createElement("span"), { textContent: "0", style: "position: absolute" }));
    element.style.maxWidth = match[1] * zero.getBoundingClientRect().width + "px";
    zero.remove();
  }
  return true;
})()`;

// Codex support AC-AGENT-01/MODEL-02 change these exact controls. Adapt the
// earlier reference before measuring; all unaffected boxes still use the original layout.
const WITH_AGENT_METADATA = `(() => {
  // AC-LIVE-02 replaces transport-loss claims in the earlier disconnected reference.
  // Adapt only that copy/command region; continue comparing every unaffected text box.
  const disconnected = document.querySelector('[aria-labelledby="disc-h"]');
  if (disconnected) {
    disconnected.querySelector('h2').textContent = 'Connection to Kiln lost';
    disconnected.querySelector('p').textContent = 'Last-known state, observed at 11:47 AM, in phase 2b. Work may still be running. Reconnecting automatically; reconnect before acting or opening the conversation in your terminal.';
    disconnected.lastElementChild.remove();
    for (const node of document.querySelectorAll('span')) {
      if (node.textContent === 'Interrupted in phase 2b') node.textContent = 'Last known: phase 2b';
      if (node.textContent === 'Interrupted') node.textContent = 'Last known: Implementing';
      if (node.textContent === 'Settings can be changed again once Kiln is running.') node.textContent = 'Reconnect to Kiln before changing settings.';
    }
    document.querySelector('[aria-labelledby="kiln-h"] p').textContent = 'The browser cannot reach Kiln. Work may still be running. Controls come back after reconnecting.';
  }
  // AC-LIVE-01 replaces only this live-output link label; retain its existing layout.
  const liveLink = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Watch live');
  if (liveLink) liveLink.firstChild.textContent = 'Control live session';
  const model = document.querySelector('#model');
  if (model) {
    const pair = model.parentElement.parentElement;
    const field = pair.firstElementChild;
    const agent = field.lastElementChild;
    for (const node of [...agent.childNodes]) if (node.nodeType === 3) node.remove();
    const select = model.cloneNode(false); select.id = 'agent';
    select.innerHTML = '<option>Claude Code</option><option>Codex</option>';
    field.insertBefore(select, agent);
    const note = Object.assign(document.createElement('span'), {textContent: 'Listed models do not guarantee account access.', style: 'font-size: 12.5px; font-weight: 400; color: #8c8577; line-height: 1.55'});
    // Kiln Accounts and Usage AC-ACCT-06 replaces Refresh agent information with the Accounts card's one Refresh.
    pair.after(note);
  }
  for (const node of document.querySelectorAll('dd')) if (node.textContent.trim() === 'Claude Code' && node.parentElement.querySelector('dt')?.textContent === 'Model and effort') node.textContent = 'Claude Code · Agent fixed for this PRD.';
  return true;
})()`;

// Kiln Phase Model Tiers AC-KEEP-01 replaces the PRD-wide Agent, Model and Effort controls
// with the Models card in Documents found's delivery panel and in the run's settings (Kiln Accounts
// and Usage AC-MODELS-01). Adapt only those regions of the earlier reference; every other text box
// is compared as drawn.
const withModelTiers = `(() => {
  const el = (tag, text, style) => Object.assign(document.createElement(tag), { ...(text === undefined ? {} : { textContent: text }), style });
  const HELP = 'font-size: 12.5px; font-weight: 400; color: #8c8577; line-height: 1.55';
  // Kiln Accounts and Usage AC-MODELS-01 replaces these lines with the Models card, drawn by that
  // change's mockups 1 and 10 E and F and proved in models-card-browser.integration.test.ts: an
  // empty box holds its place here, and the view's card is emptied the same way before the layouts
  // are compared.
  const modelLines = () => el('div', undefined, 'display: flex; flex-direction: column');
  const model = document.querySelector('#model');
  if (model) {
    const pair = model.closest('div[style*="grid"]');
    // Kiln Accounts and Usage AC-ACCT-01 and AC-ACCT-06 move the account lines and Refresh agent
    // information into the Accounts card, which ACCOUNTS_CARD_APART sets aside.
    const field = el('div', undefined, 'display: flex; flex-direction: column; gap: 6px');
    field.append(modelLines(), el('span', 'Listed models do not guarantee account access.', HELP));
    pair.replaceWith(field);
    [...document.querySelectorAll('fieldset')].find(set => set.querySelector('legend')?.textContent === 'Effort')?.remove();
  }
  for (const node of document.querySelectorAll('span')) {
    if (node.childElementCount === 0 && node.textContent.includes('; model, effort and keep-awake can be changed later.')) node.textContent = node.textContent.replace('; model, effort and keep-awake can be changed later.', '; keep-awake can be changed later.');
    // The Kiln Run Settings and Early Merges brief moves this line into the Models card, emptied below.
    if (node.childElementCount === 0 && node.textContent.startsWith('Model and effort changes apply')) node.remove();
  }
  // That brief also replaces The same for every phase with the groups RUN_SETTINGS_APART sets aside.
  [...document.querySelectorAll('dt')].find(dt => dt.textContent === 'The same for every phase')?.parentElement.remove();
  const term = [...document.querySelectorAll('dt')].find(dt => dt.textContent === 'Model and effort');
  if (term) {
    const setting = term.parentElement.parentElement;
    setting.replaceChildren(modelLines());
  }
  return true;
})()`;

/**
 * Kiln Accounts and Usage AC-ACCT-01 replaces the run pages' Claude account panel, and Documents
 * found's account lines, with the Accounts card, and supersedes these mockups' layout there. To
 * compare the rest as drawn, the reference's account panel and the view's card are both set aside.
 * The card is drawn from that change's mockups and proved in view/src/components/AccountsCard.test.ts
 * and view/src/screens/accounts-card-screens.test.ts; its words on these screens are in SCREENS' copy.
 */
/**
 * The run's settings below the switches, as the Kiln Run Settings and Early Merges brief redrew them:
 * Allow early merges with its collapsed list, and Where Kiln works, Fixed for this PRD. That change's
 * prototype draws them, proved in early-merges-browser.integration.test.ts and the view's
 * EarlyMergesSetting and progress-screens tests; withModelTiers takes the old block out of the mockups.
 */
const RUN_SETTINGS_APART = `(() => {
  document.querySelectorAll('[data-early-merges]').forEach((element) => (element.closest('.group') ?? element).remove());
  document.querySelectorAll('.group.fixed').forEach((element) => element.remove());
  return true;
})()`;

const ACCOUNTS_CARD_APART = `(() => {
  document.querySelector('section[aria-labelledby="acct-h"]')?.remove();
  document.querySelectorAll('[data-accounts]').forEach((element) => element.remove());
  return true;
})()`;

/**
 * The header's Exit Kiln, which every page carries (Kiln Home Status and Navigation AC-EXIT-01), as
 * that change's prototype draws it: a button after The Enso Method, in the header's row.
 */
const WITH_EXIT_KILN = `(() => {
  const enso = [...document.querySelectorAll("a")].find((e) => e.textContent.trim() === "The Enso Method");
  if (!enso) return true;
  const exit = document.createElement("a");
  exit.textContent = "Exit Kiln";
  exit.style.cssText = "display: inline-flex; align-items: center; justify-content: center; min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid rgba(237, 232, 221, 0.24); color: #ede8dd; font-size: 13px; font-weight: 600; text-decoration: none; white-space: nowrap; box-sizing: border-box";
  enso.after(exit);
  return true;
})()`;

/**
 * The phase plan's rows as the view now lays them out, which these mockups predate: a long phase
 * name wraps beside its number instead of dropping below it. On Documents found the number keeps a
 * column of its own and the name, its notes and its repositories sit beside it, a little lower, with
 * the rows further apart; on the run's pages the number and the state line up with the phase name
 * instead of the middle of the row, and a planned phase's name is a little brighter. Every text is
 * still compared where this puts it.
 */
const PHASE_PLAN_ROWS = `(() => {
  const circle = (element) => element?.tagName === "SPAN" && element.style.width === "28px";
  for (const row of [...document.querySelectorAll("li, span")].filter((element) => element.style.display === "flex" && circle(element.firstElementChild))) {
    const [number, ...rest] = row.children;
    const repositories = rest.filter((element) => element.style.marginLeft === "auto");
    const named = rest.filter((element) => !repositories.includes(element));
    const name = Object.assign(document.createElement("span"), { style: "flex: 1 1 auto; min-width: 0" });
    named.forEach((element, index) => {
      if (index > 0) name.append(" ");
      if (index < named.length - 1) element.style.marginRight = "8px";
      name.append(element);
    });
    const head = Object.assign(document.createElement("span"), { style: "display: flex; align-items: baseline; gap: 4px 12px" });
    head.append(name, ...repositories);
    const body = Object.assign(document.createElement("span"), { style: "display: flex; flex-direction: column; min-width: 0; padding-top: 3px" });
    body.append(head);
    row.replaceChildren(number, body);
    row.style.cssText += "; display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 0 12px; align-items: start";
    row.closest("ol").style.gap = "14px";
  }
  for (const line of document.querySelectorAll('section[aria-labelledby="plan-h"] ol > li > div:first-child')) {
    const [, names, state] = line.children;
    line.style.alignItems = "flex-start";
    names.style.paddingTop = "5px";
    state.style.marginTop = "3px";
    const title = names.firstElementChild;
    if (title.style.color === "rgb(140, 133, 119)") title.style.color = "#bdb6a8";
  }
  return true;
})()`;

/** The text layout of a mockup, drawn with the view's fonts, after any `addition` to it runs. */
async function mockupLayout(mockup: string, clock: number, addition?: string): Promise<TextBox[]> {
  const drawn = await chrome.open(new URL(mockup, MOCKUPS).href, { clock, timeZone: TIME_ZONE });
  try {
    await drawn.waitFor(`document.readyState === "complete"`);
    if (addition) await drawn.evaluate(addition);
    await drawn.evaluate(PHASE_PLAN_ROWS);
    await drawn.evaluate(WITH_EXIT_KILN);
    await drawn.evaluate(withModelTiers);
    await drawn.evaluate(WITH_AGENT_METADATA);
    await drawn.evaluate(ACCOUNTS_CARD_APART);
    await drawn.evaluate(USE_VIEW_FONTS);
    return await drawn.evaluate<TextBox[]>(TEXT_LAYOUT);
  } finally {
    await drawn.close();
  }
}

/** How far, in pixels, a text's box may sit from the mockup's: font rendering, not layout. */
const LAYOUT_TOLERANCE = 3;

/**
 * Each mockup text the view draws somewhere else, or in another color, type or panel, or not at
 * all; the nth occurrence of a text is matched with the nth in the view.
 */
function layoutDifferences(mockup: TextBox[], view: TextBox[]): string[] {
  const unmatched = [...view];
  const differences: string[] = [];
  for (const drawn of mockup) {
    const index = unmatched.findIndex((box) => box.text === drawn.text);
    if (index === -1) {
      differences.push(`"${drawn.text}" isn't drawn`);
      continue;
    }
    const [shown] = unmatched.splice(index, 1);
    const off = drawn.box.some((value, i) => Math.abs(value - shown!.box[i]!) > LAYOUT_TOLERANCE);
    if (off) differences.push(`"${drawn.text}" at ${shown!.box.join(",")}, drawn at ${drawn.box.join(",")}`);
    for (const key of ["color", "font", "panel"] as const) {
      if (shown![key] !== drawn[key]) differences.push(`"${drawn.text}" ${key} ${shown![key]}, drawn ${drawn[key]}`);
    }
  }
  return differences;
}

/**
 * Kiln Home Status and Navigation AC-WHY-02 moves a standard Needs you page's failing rows from the
 * side panel into the main card, before the session's last message, and supersedes these mockups'
 * layout in part. To compare the rest as drawn, the rows go back to the top of the side panel. Where
 * they now show is proved in view/src/screens/home-navigation-screens.test.ts.
 */
const REASONS_IN_SIDE_PANEL = `(() => {
  const why = document.querySelector("[data-why-stopped]");
  const side = document.querySelector("aside.card.side");
  if (why && side) { side.prepend(...why.childNodes); why.remove(); }
  return true;
})()`;

const openDetails = (page: BrowserPage, phaseId: string) => page.evaluate(`document.querySelector('li[data-phase="${phaseId}"] summary').click()`);

// AC-LIVE-03/04 replace only these regions. Their full layout is checked by
// live-control-browser.integration; keep comparing every unaffected legacy element.
const LEGACY_PAUSE_LAYOUT = `(() => {
  document.querySelector('section[aria-labelledby="pause-h"]')?.remove();
  [...document.querySelectorAll('p')].find(p => p.textContent.trim().endsWith('Paused before the next activity.'))?.remove();
  return true;
})()`;

/**
 * The multi-repository Documents found mockup's repository rows as the find repositories anywhere
 * mockup draws them (its state 1): the label line, then the address path and the checkout's folder
 * under it, the row's base beside both; and the passed check "Repositories found on this computer".
 */
const ROWS_WITH_ADDRESS = `(() => {
  const mono = "font-family: 'JetBrains Mono', 'SF Mono', ui-monospace, Menlo, monospace; font-size: 12px; color: #bdb6a8; overflow-wrap: anywhere";
  for (const li of document.querySelectorAll('ul[aria-labelledby="repos-h"] > li')) {
    const [name, select] = li.children;
    const repository = name.querySelector("label").textContent;
    li.setAttribute("style", "display: flex; flex-direction: column; gap: 10px; padding: 10px 0; border-bottom: 1px solid rgba(237, 232, 221, 0.12)");
    const line = Object.assign(document.createElement("div"), { style: "display: grid; grid-template-columns: minmax(0, 1fr) 132px; gap: 12px; align-items: center" });
    const text = Object.assign(document.createElement("span"), { style: "display: flex; flex-direction: column; gap: 3px; min-width: 0" });
    const where = Object.assign(document.createElement("span"), { style: "font-size: 12px; line-height: 1.5" });
    where.append(Object.assign(document.createElement("span"), { style: mono, textContent: "acme/" + repository }), Object.assign(document.createElement("span"), { style: "color: #8c8577", textContent: " · " }), Object.assign(document.createElement("span"), { style: mono, textContent: "~/devel/acme/" + repository }));
    text.append(name, where);
    line.append(text, select);
    li.replaceChildren(line);
  }
  // The innermost span holding the words, so the check's icon stays.
  const check = [...document.querySelectorAll("span")].filter((span) => span.textContent === "Named repositories found beside product").at(-1);
  check.textContent = "Repositories found on this computer";
  return true;
})()`;

/** Each screen with the mockup it is drawn from, and lines of its copy that must read as drawn. */
const SCREENS: {
  name: string;
  mockup: string;
  snapshot: () => Snapshot;
  path?: string;
  clock?: number;
  copy: string[];
  /** Phases whose Details the mockup draws open. */
  open?: string[];
  /** Live text the current session is writing, sent once the screen is drawn. */
  partial?: { source: OutputLine["source"]; text: string };
  /** Mockup text the view draws differently on purpose, with what it draws instead. */
  decided?: Record<string, string>;
  /** A script that adds to the mockup what a later change decided and nobody drew, before it is measured. */
  addition?: string;
}[] = [
  {
    // The view's own choice of screen: a feature not started, with what Kiln found, opens on Documents found (AC-START-03).
    name: "documents-found",
    mockup: "kiln-screen-documents-found.html",
    snapshot: documentsFoundSnapshot,
    // Multi-repo AC-SPACE-03: v1's screen plus one line, under the worktree fields, in the
    // multi-repository screen's words; the v1 mockup gets the line where the view draws it.
    addition: `(() => {
      const pair = document.querySelector("#branch").closest('div[style*="grid"]');
      const field = Object.assign(document.createElement("div"), { style: "display: flex; flex-direction: column; gap: 6px" });
      pair.replaceWith(field);
      field.append(pair, Object.assign(document.createElement("span"), { style: "font-size: 12.5px; color: #8c8577", textContent: ${JSON.stringify(SESSIONS_ADD)} }));
      return true;
    })() && ${WITH_LIMIT_CHECKBOX} && ${COMMITTED_ROW}`,
    copy: [
      "Repository acme-shop PRD folder docs/prds/customer-returns/ Customer returns Not started Review what Kiln found and how it will deliver, then start.",
      "PRD customer-returns-prd.md 14 acceptance criteria, AC-RET-01 to AC-RET-14 Technical design technical-design.md Cites all 14 criteria",
      "Every phase cites its criteria Dependencies point backward This PRD’s documents are committed",
      `${SESSIONS_ADD} ${PHASES_RUN} Models Using Model for each kind of work Fallbacks Off A phase waits at its account's limit. Change models`,
      // The Accounts card in place of the account lines (Kiln Accounts and Usage AC-ACCT-01).
      "Accounts Read 2h 32m ago Refresh Claude Code First choice alex@acme-shop.dev · Max plan 5-hour 13% Weekly 22% Weekly · Fable 0% Claude subscription. Details",
      "Keep this computer awake while a session works or Kiln waits Stops idle sleep only.",
      `Kiln picks up where it left off afterwards. ${LIMIT_SETTING.label} ${LIMIT_SETTING.help}`,
      "Starting lets Kiln Commit and push to feature/customer-returns Open one pull request into develop once every phase closes Merge the delivery’s pull requests only when you press Merge with Claude Code on the finished page Push this PRD’s documents to develop only when you press Continue on the finished page Never deploy or touch other branches Start",
    ],
  },
  {
    name: "documents-found-repositories",
    mockup: `${REPOSITORIES_MOCKUPS}kiln-screen-documents-found-repositories.html`,
    snapshot: documentsFoundRepositoriesSnapshot,
    // Find repositories anywhere AC-SEE-01, AC-SEE-04: each row gains its address path and checkout
    // folder, and the passed check its new words, as that change's mockup state 1 draws them.
    // Kiln Start Uncommitted Files AC-DIRTY-03: the passed check says what Kiln checked, and names no repository.
    addition: `${WITH_LIMIT_CHECKBOX} && ${ROWS_WITH_ADDRESS} && ${COMMITTED_ROW}`,
    copy: [
      "Repository product PRD folder docs/prds/customer-returns/ Customer returns Not started Review what Kiln found and how it will deliver, then start.",
      "Phase plan 6 phase docs 5 phases to implement, in this order 1 Return intake returns-api 2 Refund routing split into 2a and 2b returns-api 2a Card refunds returns-api 2b Store credit returns-api · storefront 3 Returns dashboard storefront 4 Restock check-in returns-api",
      "Every phase cites its criteria Dependencies point backward Repositories found on this computer This PRD’s documents are committed",
      "Holds a worktree of each repository below, all on the feature branch. Every phase works here in turn.",
      "Used in every repository. Repositories Branch from, and PR into product PRD’s repository",
      `${SESSIONS_ADD} Sessions follow each repository’s CLAUDE.md, but not its .claude/settings.json or hooks. ${PHASES_RUN} Models Using Model for each kind of work Fallbacks Off A phase waits at its account's limit. Change models`,
      "Pushes After every phase Ends at One PR in each repository that changed, ready for review. Kiln won’t merge.",
      // The Accounts card in place of the account lines (Kiln Accounts and Usage AC-ACCT-01).
      "Accounts Read 2h 32m ago Refresh Claude Code First choice alex@acme-shop.dev · Max plan 5-hour 13% Weekly 22% Weekly · Fable 0% Claude subscription. Details",
      "Starting lets Kiln In each repository, commit and push to feature/customer-returns In each repository, open one pull request into its base branch once every phase closes Merge the delivery’s pull requests only when you press Merge with Claude Code on the finished page In the PRD’s repository, push this PRD’s documents to main only when you press Continue on the finished page Never deploy or touch other branches Start",
    ],
  },
  {
    name: "running",
    mockup: "kiln-screen-running.html",
    // The mockup draws phase 2a's Details open.
    open: ["2a"],
    snapshot: runningSnapshot,
    addition: WITH_LIMIT_SETTING,
    copy: [
      "Repository acme-shop PRD folder docs/prds/customer-returns/ Customer returns Implementing phase 2b 2 of 5 phases done",
      "2b Now implementing · phase 2b of 5 Store credit Claude Code · Opus 5.5 · high effort Started 10:58 AM · 49 min",
      "Build Deliverable review Test hardening Test & commit Refactor pass Push",
      "Seen in the session: deliverable-review skill started · 2 min ago Control live session",
      "● The credit multiplier is applied before rounding; checking that against… · reviewer Details",
      "Phase plan 2 of 5 done 1 Return intake phase-1-return-intake.md 52m · pushed a1c4e09 Done Details 2 Refund routing phase-2-refund-routing.md Split into 2a, 2b 2a Card refunds phase-2a-card-refunds.md 48m · pushed 5d81b37 Done Details 2b Store credit phase-2b-store-credit.md 49m Implementing 3 Returns dashboard phase-3-returns-dashboard.md Planned 4 Restock check-in phase-4-restock-check-in.md Planned",
      // The Accounts card in place of the Claude account panel (Kiln Accounts and Usage AC-ACCT-01).
      "Accounts Read 2 min ago Refresh Claude Code In use now alex@acme-shop.dev · Max plan 5-hour resets in 1h 12m 82% Weekly resets in 4d 41% Weekly · Fable resets in 4d 6% Close to the limit. Pause after this phase to switch accounts. Claude subscription. Details",
      // The run's settings as the Kiln Run Settings and Early Merges brief redrew them.
      "Settings for this PRD Models Using Model for each kind of work Fallbacks Off A phase waits at its account's limit. Change models A phase that has started keeps the model it started with. Keep awake While a session works or Kiln waits Closing the lid can still put the computer to sleep. On Resume after a usage limit Switch off to finish the phase yourself; Needs you then shows how. On",
      "Allow early merges Kiln keeps all work on the feature branch for review. Off What Kiln does in this repository Where Kiln works Fixed for this PRD Worktree",
      "Pause Now Stops after the command it is running, usually within seconds. Phase 2b stays open. Then either press Resume when you’re ready, or take the conversation over in your terminal. The paused page gives you the command. Pause now",
      "After phase 2b Lets the phase finish. Kiln commits, pushes and runs the completion checks, then waits before starting phase 3. Pause after phase 2b",
      "Kiln Connected Kiln is running in your terminal. Keep it open: Ctrl+C there interrupts the current phase, and kiln run picks up where it left off.",
    ],
  },
  {
    name: "paused",
    mockup: "kiln-screen-paused.html",
    // The mockup draws phase 2a's Details open.
    open: ["2a"],
    snapshot: pausedSnapshot,
    addition: WITH_LIMIT_SETTING,
    copy: [
      "Customer returns Paused 2 of 5 phases done",
      "Paused after phase 2a Next: phase 2b, Store credit Phase 2a finished. Paused before the next activity. Phase 2a, Card refunds, finished with its commit and push at 10:57 AM. Nothing is running. Change the model or effort first if you want; they apply to phase 2b. Start phase 2b",
      "2b Store credit phase-2b-store-credit.md Next",
      // The Accounts card in place of the Claude account panel (Kiln Accounts and Usage AC-ACCT-01).
      "Accounts Read 2 min ago Refresh Claude Code First choice alex@acme-shop.dev · Max plan 5-hour resets in 1h 12m 82% Weekly resets in 4d 41% Weekly · Fable resets in 4d 6% Close to the limit. Switch accounts before you start the next phase.",
      "To switch accounts, run this in another terminal, then press Start. The next phase uses whichever account is signed in. claude auth login Copy command",
      "Settings for this PRD Models",
      "Change models A phase that has started keeps the model it started with.",
      "Kiln Connected Kiln is waiting in your terminal. Keep it open; Ctrl+C there closes Kiln, and kiln run picks up where it left off.",
    ],
  },
  {
    // v1's ended-with-message screen, with Resume, as usage-limit recovery redrew it (AC-RESUME-01 to 03).
    name: "needs-you-resume",
    mockup: `${RECOVERY_MOCKUPS}kiln-screen-needs-you-resume.html`,
    snapshot: needsYouMessageSnapshot,
    clock: Date.parse("2026-10-17T15:53:00Z"),
    addition: both(EMPTY_NOTE, AT_A_STOP),
    copy: [
      "Customer returns Needs you Phase 2b · Store credit · Stopped 11:52 AM",
      "Phase 2b ended before it was done. Kiln doesn’t try to interpret why. This is how the session ended.",
      // The failing rows sit between these since Kiln Home Status and Navigation AC-WHY-02.
      "exit 0 11:52 AM last skill seen: deliverable-review, 8 min earlier",
      "Last message from Claude Code Critical finding, stopping to surface: the reviewer found that develop has since added its own migration 0042 (gift cards), so this branch’s 0042_store_credits clashes with it.",
      "Full session output · 612 lines",
      "Let Kiln carry on Reply and continue in Kiln Kiln checks Git first. If the phase isn’t done, it picks up the same session, with its full history, and sends your reply before continuing with Phase 2b. Then the plan continues as usual. Your reply to Claude Optional Your reply goes to the same Claude session, with its full history. It continues unattended unless your reply calls for an answer before proceeding or it needs a material decision. For a longer conversation, open the session in your terminal below. Kiln checks completion first; if the work is already done, it continues without sending your reply. Resume Uses whichever Claude account is signed in now. Close the session first if you opened it in a terminal.",
      "Or pick it up yourself 1 Open the same Claude Code session in a terminal cd ~/devel/acme-shop-kiln/customer-returns claude --resume 7c1e9f2a-4b6d-4e1a-9c3f-2d8b5a6e1f04 Copy command Full history, right where it stopped. Kiln stays out of it.",
      "2 Finish the phase with Claude, the way you normally would Finish it however you like. It doesn’t matter how the phase gets closed, committed and pushed.",
      "3 Come back and check again Kiln re-checks Git. If the phase is done, it starts the next one, or pauses first if you pressed Pause after this phase. Session can’t be opened? Copy a prompt for a fresh session instead",
      "Why Kiln stopped Phase doc closed Not yet No Closed line in phase-2b-store-credit.md Everything committed Not yet 12 files changed, not committed",
      "Also checked when Kiln stopped Pushed Yes Matches origin at 5d81b37 Check again Checked when Kiln stopped, 11:52 AM.",
    ],
  },
  {
    // Needs you after a usage limit, with its two ways forward and the account Kiln last read (usage-limit recovery AC-LIMIT-01 to 03).
    name: "needs-you-usage-limit",
    mockup: `${RECOVERY_MOCKUPS}kiln-screen-needs-you-usage-limit.html`,
    snapshot: needsYouUsageLimitSnapshot,
    clock: USAGE_LIMIT_NOW,
    addition: AT_A_STOP,
    copy: [
      "Customer returns Needs you Phase 2b · Store credit · Stopped 2:28 PM",
      "Phase 2b stopped at the 5-hour usage limit. Claude Code reported that this account’s 5-hour usage limit is used up. Resets at 3:40 PM, in 1h 12m.",
      // The failing rows sit between these since Kiln Home Status and Navigation AC-WHY-02.
      "exit 1 2:28 PM last skill seen: implement-from-requirements, 3 min earlier",
      "Last message from Claude Code 5-hour limit reached · resets 3:40pm Full session output · 248 lines",
      "Two ways to carry on 1 Wait for the reset The 5-hour usage limit resets at 3:40 PM, in 1h 12m. Come back after that and press Resume.",
      "2 Or switch to another Claude account now In another terminal, sign in with an account that has usage left, then press Resume. The session picks up on that account. claude auth login Copy command To fill in the other account’s email, add it: claude auth login --email <address>",
      "Signed in now alex@acme-shop.dev · Max plan 5-hour window 100% Usage updated 1 min ago. Switch accounts and this changes within 5 minutes. Close the session first if you opened it in a terminal.",
      "Your reply to Claude Optional Your reply goes to the same Claude session, with its full history. It continues unattended unless your reply calls for an answer before proceeding or it needs a material decision. For a longer conversation, open the session in your terminal below. Kiln checks completion first; if the work is already done, it continues without sending your reply. Resume This account’s 5-hour usage limit is at 100% until 3:40 PM.",
      "Or pick it up yourself 1 Open the same Claude Code session in a terminal cd ~/devel/acme-shop-kiln/customer-returns claude --resume 7c1e9f2a-4b6d-4e1a-9c3f-2d8b5a6e1f04 Copy command",
      "Why Kiln stopped Phase doc closed Not yet No Closed line in phase-2b-store-credit.md Everything committed Not yet 3 files changed, not committed",
      "Also checked when Kiln stopped Pushed Yes Matches origin at 5d81b37 Check again Checked when Kiln stopped, 2:28 PM.",
    ],
  },
  {
    // Waiting for usage, alone as Needs you is, styled as Paused (usage-limit recovery AC-LIMIT-01 to 04, AC-AUTO-04).
    name: "waiting-for-usage",
    mockup: `${RECOVERY_MOCKUPS}kiln-screen-waiting-for-usage.html`,
    snapshot: waitingSnapshot,
    clock: USAGE_LIMIT_NOW,
    copy: [
      "Customer returns Waiting for usage Phase 2b · Store credit · Waiting since 2:28 PM",
      "Will resume automatically in 1h 13m No action needed. Kiln checks the 5-hour usage limit at 3:41 PM, including a 1-minute reset buffer.",
      "Phase 2b is waiting for the 5-hour usage limit to reset. Claude Code reported that the account’s 5-hour usage limit was used up. Resets at 3:40 PM, in 1h 12m. Kiln resumes this session by itself at the first reading that shows usage left: after the reset, or sooner if you sign in to another account.",
      "exit 1 2:28 PM last skill seen: implement-from-requirements, 3 min earlier Last message from Claude Code 5-hour limit reached · resets 3:40pm Full session output · 248 lines",
      "Go sooner on another account 1 Sign in to another Claude account in a terminal Use an account that has usage left. claude auth login Copy command To fill in the other account’s email, add it: claude auth login --email <address>",
      "2 Then press Resume now It resumes on whichever account is signed in, without waiting for Kiln’s next reading. Kiln checks Git first, then picks up the same session. If you don’t, Kiln resumes by itself at the first reading that shows usage left.",
      "Signed in now alex@acme-shop.dev · Max plan 5-hour window 100% As of Kiln’s latest reading, 2:28 PM. Kiln reads again every 5 minutes and after the reset buffer. Resume now This account’s 5-hour usage limit is at 100% until 3:40 PM.",
      `Settings for this PRD Keep awake While a session works or Kiln waits Closing the lid can still put the computer to sleep. On ${LIMIT_SETTING.label} ${LIMIT_SETTING.help} On`,
    ],
  },
  {
    name: "needs-you-crashed",
    mockup: "kiln-screen-needs-you-crashed.html",
    snapshot: needsYouCrashedSnapshot,
    clock: Date.parse("2026-10-17T17:22:00Z"),
    addition: both(withResumeCard("Phase 3"), AT_A_STOP),
    copy: [
      "Needs you Phase 3 · Returns dashboard · Stopped 1:21 PM",
      "Phase 3 ended before it was done. The session exited with an error and no final message. These are the last lines it wrote.",
      // The failing rows sit between these since Kiln Home Status and Navigation AC-WHY-02.
      "exit 1 1:21 PM last skill seen: test-hardening, 6 min earlier",
      "13:20:51 claude Running the dashboard Playwright suite. It needs the dev server on 5173; starting it. 13:20:52 tool Bash npm run dev & 13:20:55 stderr Error: listen EADDRINUSE: address already in use :::5173 13:21:03 exit Process exited with code 1",
      "Full session output · 2,031 lines",
      "Why Kiln stopped Phase doc closed Not yet No Closed line in phase-3-returns-dashboard.md Pushed Not yet a41c9e2 isn’t on origin yet",
      "Also checked when Kiln stopped Everything committed Yes Latest commit a41c9e2, tree clean Check again Checked when Kiln stopped, 1:21 PM.",
    ],
  },
  {
    name: "complete",
    mockup: "kiln-screen-complete.html",
    snapshot: completeSnapshot,
    addition: COMPLETE_TOTAL,
    clock: Date.parse("2026-10-17T19:00:00Z"),
    copy: [
      "Customer returns PR ready for review 5 of 5 phases done · Finished 2:55 PM PRD total 5h 37m running · 1m waiting · 9:17 AM to 2:55 PM",
      "Pull request #218 · feature/customer-returns → develop Customer returns: intake, refund routing, dashboard and restock 17 commits · +2,184 −312 Open on GitHub Human review is next. Kiln stops at “PR ready” and doesn’t merge.",
      "2b Store credit phase-2b-store-credit.md 1h 19m · finished by you · pushed 7f3a91c Done",
      "4 Restock check-in phase-4-restock-check-in.md 58m · pushed 0c4d8a2 Done Details PR Final pull request pull request session 9m Opened #218",
      "Settings for this PRD Set before the first phase. Agent Claude Code Each phase’s Details show the model and effort it ran with. Worktree ~/devel/acme-shop-kiln/customer-returns Kiln keeps it until you remove it.",
      "Kiln Connected Every phase is done. Ctrl+C in the terminal closes Kiln; the pull request and worktree stay.",
    ],
  },
  {
    name: "complete-repositories",
    mockup: `${REPOSITORIES_MOCKUPS}kiln-screen-complete-repositories.html`,
    snapshot: completeRepositoriesSnapshot,
    addition: COMPLETE_TOTAL,
    clock: Date.parse("2026-10-17T19:00:00Z"),
    // The mockup draws phase 2b's Details open.
    open: ["2b"],
    copy: [
      "Customer returns PR ready for review 5 of 5 phases done · Finished 2:55 PM PRD total 5h 37m running · 1m waiting · 9:17 AM to 2:55 PM",
      "4 pull requests · feature/customer-returns One in each repository that changed product #12 PRD’s repository Customer returns: phase documents feature/customer-returns → main · 5 commits · +5 −0 Open on GitHub returns-api #57",
      "notifications #9 added in phase 2b Customer returns: store credit emails feature/customer-returns → main · 2 commits · +88 −8 Open on GitHub Human review is next. The pull requests say which to merge first. Kiln stops at “PR ready” and doesn’t merge.",
      "1 Return intake phase-1-return-intake.md 52m · pushed to 2 repositories Done",
      "2b Store credit phase-2b-store-credit.md 1h 19m · finished by you · pushed to 4 repositories Done",
      "PR Final pull request pull request session 9m Opened 4 pull requests",
      "Settings for this PRD Set before the first phase. Agent Claude Code Each phase’s Details show the model and effort it ran with. Workspace folder ~/devel/acme/.worktrees/customer-returns/ 4 repositories, one added in phase 2b Kiln keeps the folder and its worktrees until you remove them.",
      "Kiln Connected Every phase is done. Ctrl+C in the terminal closes Kiln; the pull requests and workspace stay.",
    ],
  },
];

describe("each screen in a real browser, from its mockup's sample data", () => {
  it("renders already-merged completion at desktop and narrow widths without a fictitious PR", async () => {
    const snapshot = completeDeliveryHistorySnapshot();
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
    try {
      for (const width of [1280, 390]) {
        const page = await chrome.open(server.address, { width, clock: RUNNING_NOW, timeZone: TIME_ZONE });
        try {
          await page.waitFor(`document.body.innerText.includes("The work is already merged")`);
          const content = await words(page);
          expect(content).toContain("already merged into develop");
          expect(content).not.toContain("pr ready for review");
          expect(content).not.toContain("human review is next");
          expect(content).toContain("pr #6: release returns acceptance");
          expect(content).toContain("also contains other commits");
          expect(content).toContain("in develop history");
          expect(content).not.toContain("view delivery history");
          expect(content).not.toContain("completion verification");
          expect(content).toContain("oct 17, 2026, 11:00 am edt");
          expect(content).toContain("commit time:");
          expect(await page.evaluate(`document.querySelectorAll('.primary-deliveries > li').length`)).toBe(3);
          expect(await page.evaluate(`document.querySelector('a[href="https://github.com/acme/acme-shop/pull/3"]') !== null`)).toBe(false);
          expect(await page.evaluate(`document.querySelector('.other-merges').open`)).toBe(false);
          await page.evaluate(`document.querySelector('.history-toggle').click()`);
          expect(await page.evaluate(`document.querySelector('.history-toggle').getAttribute('aria-expanded')`)).toBe("true");
          expect(await page.evaluate(`Array.from(document.querySelectorAll('.primary-deliveries .pr-title'), a => a.textContent)`)).toEqual(["PR #6: Release returns acceptance", "Close customer returns", "PR #5: Release store credit", "PR #4: Release intake fixes", "PR #3: Release Customer returns"]);
          await page.evaluate(`document.querySelector('.history-toggle').click()`);
          expect(await page.evaluate(`document.querySelectorAll('.primary-deliveries > li').length`)).toBe(3);
          await page.evaluate(`document.querySelector('.other-merges summary').click()`);
          expect(await words(page)).toContain("merge returns into another branch");
          await page.evaluate(`document.querySelector('.other-merges summary').click()`);
          expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
          expect(page.problems).toEqual([]);
          if (process.env.KILN_SCREENSHOTS) { mkdirSync(process.env.KILN_SCREENSHOTS, { recursive: true }); writeFileSync(join(process.env.KILN_SCREENSHOTS, `already-merged-${width}.png`), await page.screenshot()); }
        } finally { await page.close(); }
      }
    } finally { await server.close(); }
  });

  for (const screen of SCREENS) {
    it(`renders ${screen.name} as drawn, under Kiln's Content Security Policy (AC-LOOK-01)`, async () => {
      const clock = screen.clock ?? RUNNING_NOW;
      const { server, page } = await openScreen(screen.snapshot(), screen.path ?? "", clock);
      try {
        await page.waitFor(`document.body.innerText.includes(${JSON.stringify(screen.copy[0]!.split(" ").slice(-3).join(" "))})`);
        const text = await words(page);
        for (const line of screen.copy) expect(text).toContain(flat(line));
        // The feature name is the largest text on the screen (AC-LOOK-02).
        expect(await largestText(page)).toBe("Customer returns");
        expect(page.problems).toEqual([]);
        await saveScreenshots(screen.name, page, screen.mockup, clock);
      } finally {
        await page.close();
        await server.close();
      }
    });
  }

  for (const screen of SCREENS) {
    it(`lays out ${screen.name} as drawn: each text where the mockup puts it, in its color, type and panel (AC-LOOK-01)`, async () => {
      const clock = screen.clock ?? RUNNING_NOW;
      const changedPause = ["running", "paused"].includes(screen.name);
      const mockup = await mockupLayout(screen.mockup, clock, changedPause ? `${screen.addition};${LEGACY_PAUSE_LAYOUT}` : screen.addition);
      const { server, page } = await openScreen(screen.snapshot(), screen.path ?? "", clock);
      try {
        await page.waitFor(`document.body.innerText.includes(${JSON.stringify(screen.copy[0]!.split(" ").slice(-3).join(" "))})`);
        for (const phaseId of screen.open ?? []) await openDetails(page, phaseId);
        if (screen.partial) {
          await page.waitFor(`document.body.innerText.includes(${JSON.stringify(PHASE_DETAIL_LINES.at(-1)!.text)})`);
          server.send("partial", { sessionId: screen.snapshot().current!.sessionId, ...screen.partial });
          await page.waitFor(`document.body.innerText.includes(${JSON.stringify(screen.partial.text.trim())})`);
        }
        await page.evaluate(FONTS_LOADED);
        if (changedPause) await page.evaluate(LEGACY_PAUSE_LAYOUT);
        await page.evaluate(REASONS_IN_SIDE_PANEL);
        // Continue Added Phases AC-FIND-01/02 supersede the old Complete layout by
        // adding the live check above delivery. Compare the retained history against
        // these legacy drawings; the actual panel is exercised with real Git/Chrome
        // in completed-plan-discovery.integration.test.ts at desktop and narrow widths.
        if (["complete", "complete-repositories"].includes(screen.name)) {
          await page.evaluate("document.querySelector('[aria-label=\"Current plan check\"]')?.remove()");
        }
        // Kiln Audit Loop Limits AC-LOOP-01 and AC-EFFORT-01 supersede these layouts in part by adding
        // the Audit loops section and the effort note; the rest of each layout is compared as drawn.
        // The added sections are covered in view/src/screens/audit-loops-screens.test.ts. Kiln Optional
        // Implementation Steps AC-STEPS-01 adds Each implementation phase runs above Audit loops, drawn by
        // that change's mockups and covered in view/src/screens/optional-steps-screens.test.ts.
        // Kiln Parallel Phases AC-MODE-01 adds Phases run to Documents found. Its design is
        // checked in parallel-choice-browser.integration.test.ts; compare the legacy panels here.
        await page.evaluate("document.querySelectorAll('fieldset.loops, fieldset.steps-settings, .effort-default, .phases-setting').forEach(element => element.remove())");
        await page.evaluate("document.querySelectorAll('[data-models-card]').forEach(element => element.replaceChildren())");
        await page.evaluate(ACCOUNTS_CARD_APART);
        await page.evaluate(RUN_SETTINGS_APART);
        const decided = mockup.map((box) => ({ ...box, text: screen.decided?.[box.text] ?? box.text }));
        expect(layoutDifferences(decided, await page.evaluate<TextBox[]>(TEXT_LAYOUT))).toEqual([]);
      } finally {
        await page.close();
        await server.close();
      }
    });
  }

  it("lays out disconnected as drawn, once Kiln stops while a phase works (AC-LOOK-01)", async () => {
    const mockup = await mockupLayout("kiln-screen-disconnected.html", RUNNING_NOW, WITH_LIMIT_SETTING);
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: runningSnapshot(), heartbeatMs: 500 });
    const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln")`);
      await page.evaluate(FONTS_LOADED);
      await server.close();
      await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000);
      // The mockup draws phase 2a's Details open.
      await openDetails(page, "2a");
      await page.evaluate(FONTS_LOADED);
      // The settings panel's Audit loops section is Kiln Audit Loop Limits' addition (AC-LOOP-01); the rest is compared as drawn.
      // So is Each implementation phase runs, Kiln Optional Implementation Steps' (AC-STEPS-01).
      await page.evaluate("document.querySelectorAll('fieldset.loops, fieldset.steps-settings').forEach(element => element.remove())");
      // The Models card is Kiln Accounts and Usage's (AC-MODELS-01), emptied here as the mockup's region is.
      await page.evaluate("document.querySelectorAll('[data-models-card]').forEach(element => element.replaceChildren())");
      // The Accounts card stays while disconnected, its Refresh disabled (Kiln Accounts and Usage
      // technical design, Refresh); the mockup drew no account panel. Its region is set aside as drawn.
      await page.evaluate(ACCOUNTS_CARD_APART);
      await page.evaluate(RUN_SETTINGS_APART);
      expect(layoutDifferences(mockup, await page.evaluate<TextBox[]>(TEXT_LAYOUT))).toEqual([]);
    } finally {
      await page.close();
    }
  });

  it("draws the Kiln panel's tick at the size the mockup renders it (AC-LOOK-01)", async () => {
    const tickSize = `(({ width, height }) => [width, height])(TICK.getBoundingClientRect())`;
    const drawn = await chrome.open(new URL("kiln-screen-running.html", MOCKUPS).href, { clock: RUNNING_NOW, timeZone: TIME_ZONE });
    await drawn.waitFor(`document.readyState === "complete"`);
    const mockupSize = await drawn.evaluate<number[]>(tickSize.replace("TICK", `[...document.querySelectorAll("span")].find((e) => e.getAttribute("style")?.includes("background: rgba(156, 196, 154, 0.12)"))`));
    await drawn.close();
    const { server, page } = await openScreen(runningSnapshot());
    try {
      await page.waitFor(`document.querySelector(".tick")`);
      expect(mockupSize).toEqual([24, 24]);
      expect(await page.evaluate<number[]>(tickSize.replace("TICK", `document.querySelector(".tick")`))).toEqual(mockupSize);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("draws a usage meter's width without an inline style, which the policy would block (AC-WATCH-08)", async () => {
    const { server, page } = await openScreen(runningSnapshot());
    try {
      await page.waitFor(`document.querySelector('[role="meter"]')`);
      const widths = await page.evaluate<string[]>(`[...document.querySelectorAll('[role="meter"] > .fill')].map((fill) => (fill.getBoundingClientRect().width / fill.parentElement.getBoundingClientRect().width).toFixed(2))`);
      expect(widths).toEqual(["0.82", "0.41", "0.06"]);
      // The near limit is amber; the others are drawn in the muted tone (UI-001).
      const colors = await page.evaluate<string[]>(`[...document.querySelectorAll('[role="meter"] > .fill')].map((fill) => getComputedStyle(fill).backgroundColor)`);
      expect(colors).toEqual(["rgb(230, 180, 80)", "rgb(189, 182, 168)", "rgb(189, 182, 168)"]);
      expect(page.problems).toEqual([]);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("shows a final message's raw HTML as text, never as markup (AC-STOP-02)", async () => {
    const snapshot = needsYouMessageSnapshot();
    snapshot.needsYou!.finalMessage = 'Stopping here. <img src=x onerror="document.title=\'pwned\'"><script>document.title="pwned"</script> **Done**';
    const { server, page } = await openScreen(snapshot);
    try {
      await page.waitFor(`document.body.innerText.includes("Stopping here.")`);
      const text = await words(page);
      expect(text).toContain(flat(`Stopping here. <img src=x onerror="document.title='pwned'"><script>document.title="pwned"</script> Done`));
      expect(await page.evaluate<number>(`document.querySelectorAll("main img, main script").length`)).toBe(0);
      expect(await page.evaluate<string>("document.title")).toBe("Customer returns · Kiln");
    } finally {
      await page.close();
      await server.close();
    }
  });
});

describe("a Kiln that stops and comes back (AC-VIEW-04, AC-VIEW-07)", () => {
  it("says plainly it is disconnected, keeps the last snapshot with the phase labeled last known, and restores the live view when Kiln returns", async () => {
    let server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: runningSnapshot(), heartbeatMs: 500 });
    const thePort = boundPort(server.address);
    const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln")`);
      expect(await words(page)).toMatch(/Connected to Kiln · updated \ds ago/i);

      await server.close();
      await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000);
      const lost = await words(page);
      expect(lost).toMatch(/Disconnected from Kiln · last seen 11:4\d AM/i);
      expect(lost).toContain(flat("Last known: phase 2b 2 of 5 phases done"));
      expect(lost).toMatch(/Connection to Kiln lost Last-known state, observed at 11:4\d AM, in phase 2b\. Work may still be running\. Reconnecting automatically; reconnect before acting or opening the conversation in your terminal\./i);
      expect(lost).toContain(flat("Last seen · phase 2b of 5 Store credit"));
      expect(lost).toContain(flat("2b Store credit phase-2b-store-credit.md 49m Last known: Implementing"));
      expect(lost).toContain(flat("Settings for this PRD Reconnect to Kiln before changing settings."));
      expect(lost).toContain(flat("Kiln Disconnected The browser cannot reach Kiln. Work may still be running. Controls come back after reconnecting."));
      expect(await largestText(page)).toBe("Customer returns");
      // Panels that are only a control or live data are hidden; controls that inform are disabled in place.
      expect(lost).not.toContain(flat("Pause Now Stops after the command it is running"));
      // The Accounts card informs, so it stays with its Refresh disabled in place (Kiln Accounts and Usage technical design, Refresh).
      expect(await page.evaluate<boolean>(`document.querySelector("[data-accounts] button[data-refresh]").disabled`)).toBe(true);
      expect(lost).not.toContain(flat("Control live session"));
      // The settings have no Change button since models are chosen for each phase (Kiln Phase Model Tiers AC-KEEP-01), and the
      // Models card has no Audits line or other control of its own (Kiln Accounts and Usage AC-MODELS-01).
      expect(await page.evaluate<boolean[]>(`[...document.querySelectorAll("button")].filter((b) => ["Change"].includes(b.textContent.trim())).map((b) => b.disabled)`)).toEqual([]);
      expect(await page.evaluate<boolean>(`document.querySelector('input[type="checkbox"]').disabled`)).toBe(true);

      server = await serveViewFixture({ port: thePort, folder: "customer-returns", snapshot: runningSnapshot(), heartbeatMs: 500 });
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln")`, 20_000);
      const back = await words(page);
      expect(back).toContain(flat("Implementing phase 2b"));
      expect(back).toContain(flat("Pause Now Stops after the command it is running"));
      expect(back).not.toContain(flat("Connection to Kiln lost"));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("shows a waiting phase as last known in the Disconnected layout, with no Resume now (usage-limit recovery AC-LIMIT-04)", async () => {
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: waitingSnapshot(), heartbeatMs: 500 });
    const page = await chrome.open(server.address, { clock: USAGE_LIMIT_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("Resume now")`);
      await server.close();
      await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000);
      const lost = await words(page);
      expect(lost).toContain(flat("Last known: phase 2b"));
      expect(lost).toContain(flat("Connection to Kiln lost"));
      expect(lost).toMatch(/2b store credit phase-2b-store-credit\.md [\dhm ]+ last known: waiting for usage/);
      expect(lost).toContain(flat("Last known: Waiting for usage"));
      expect(lost).not.toContain(flat("Resume now"));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("turns Needs you into the Disconnected layout, with no Check again, and back when Kiln returns (UI-006)", async () => {
    const clock = Date.parse("2026-10-17T15:53:00Z");
    let server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: needsYouMessageSnapshot(), heartbeatMs: 500 });
    const thePort = boundPort(server.address);
    const page = await chrome.open(server.address, { clock, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("Check again")`);
      await server.close();
      await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000);
      const lost = await words(page);
      expect(lost).toContain(flat("Connection to Kiln lost"));
      expect(lost).toContain(flat("2b Store credit phase-2b-store-credit.md Needs you"));
      expect(lost).not.toContain(flat("Check again"));
      expect(lost).not.toContain(flat("Pick it up yourself"));

      server = await serveViewFixture({ port: thePort, folder: "customer-returns", snapshot: needsYouMessageSnapshot(), heartbeatMs: 500 });
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln")`, 20_000);
      const back = await words(page);
      expect(back).toContain(flat("Check again"));
      expect(back).not.toContain(flat("Connection to Kiln lost"));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("keeps live detail output and disables the paired pause controls on disconnect (AC-LIVE-03/04)", async () => {
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: runningSnapshot(), output: PHASE_DETAIL_LINES, heartbeatMs: 500 });
    const page = await chrome.open(`${server.address}/phase/2b`, { clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("LIVE")`);
      // The snapshot renders before the separately fetched output. Disconnect only
      // once there is saved output on screen for the disconnected view to retain.
      await page.waitFor(`document.body.innerText.includes("23 passed in 4.81s")`);
      await server.close();
      await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000);
      const text = await words(page);
      expect(text).toContain(flat("All phases 2b Store credit Last known: Implementing"));
      expect(text).toContain(flat("23 passed in 4.81s"));
      expect(await page.evaluate<boolean>(`document.body.innerText.includes("LIVE")`)).toBe(false);
      expect(text).not.toContain(flat("Load earlier"));
      expect(await page.evaluate<boolean[]>(`[...document.querySelectorAll("button")].filter(b=>b.textContent.includes("Pause after phase 2b") || b.textContent.includes("Pause now")).map(b=>b.disabled)`)).toEqual([true, true]);
      expect(await page.evaluate<string>("location.pathname")).toBe("/customer-returns/phase/2b");
    } finally {
      await page.close();
      await server.close();
    }
  });
});

describe("the bounded terminal viewer", () => {
  it("clamps wrapped commands on narrow screens and preserves child and error identities", async () => {
    const output: OutputLine[] = [
      { line: 1, at: "2026-10-17T15:40:00Z", source: "tool", text: "Bash "+"long-argument ".repeat(15) },
      { line: 2, at: "2026-10-17T15:40:01Z", source: "stderr", text: "The process reported an error." },
      { line: 3, at: "2026-10-17T15:40:02Z", source: "subagent", threadId: "child-7", timestampSource: "recovery", text: "A detailed child report. ".repeat(40) },
      { line: 4, at: "2026-10-17T15:40:03Z", source: "out", text: "Result details. ".repeat(40) },
    ];
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: runningSnapshot(), output });
    const page = await chrome.open(`${server.address}/phase/2b`, { width: 390, height: 844, clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.querySelector('[data-output-entry="1"] .expand')`);
      const preview = await page.evaluate<number[]>(`(() => { const e = document.querySelector('[data-output-entry="1"] .entry-text'); return [e.clientHeight, parseFloat(getComputedStyle(e).lineHeight)]; })()`);
      expect(preview[0]).toBeLessThanOrEqual(preview[1]! * 2 + 1);
      expect(await words(page)).toContain("subagent [child-7]");
      expect(await words(page)).toContain("recovered now; item time unavailable");
      expect(await page.evaluate<string>(`getComputedStyle(document.querySelector('.warning .text')).color`)).toBe(AMBER);
      await page.evaluate(`document.querySelector('[data-output-entry="1"] .expand').click()`);
      await page.waitFor(`document.querySelector('[data-output-entry="1"] .expand').getAttribute('aria-expanded') === 'true'`);
      expect(await page.evaluate<number>(`document.querySelector('[data-output-entry="1"] .entry-text').clientHeight`)).toBeGreaterThan(preview[0]!);
      for (const line of [3, 4]) {
        const selector = `[data-output-entry="${line}"]`;
        const original = output[line - 1]!.text;
        const collapsed = await page.evaluate<number[]>(`(() => { const e = document.querySelector('${selector} .entry-text'); return [e.clientHeight, parseFloat(getComputedStyle(e).lineHeight), e.querySelector('.text').textContent.length]; })()`);
        expect(collapsed[0]).toBeLessThanOrEqual(collapsed[1]! * (line === 3 ? 4 : 3) + 1);
        expect(collapsed[2]).toBeLessThanOrEqual(601); // 600 characters plus the ellipsis.
        await page.evaluate(`document.querySelector('${selector} .expand').click()`);
        await page.waitFor(`document.querySelector('${selector} .expand').getAttribute('aria-expanded') === 'true'`);
        expect(await page.evaluate<string>(`document.querySelector('${selector} .text').textContent`)).toBe(original);
        await page.evaluate(`document.querySelector('${selector} .expand').click()`);
        await page.waitFor(`document.querySelector('${selector} .expand').getAttribute('aria-expanded') === 'false'`);
        expect(await page.evaluate<string>(`document.querySelector('${selector} .text').textContent`)).not.toBe(original);
      }
      expect(await page.evaluate<boolean>(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
      expect(page.problems).toEqual([]);
      if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "terminal-viewer-mobile.png"), await page.screenshot());
    } finally { await page.close(); await server.close(); }
  });

  it("shows a bounded tail, holds the reader's place during updates, expands scripts, and resumes following", async () => {
    const many: OutputLine[] = Array.from({ length: 250 }, (_, i) => ({ line: i + 1, at: "2026-10-17T15:40:00Z", source: "out", text: `entry ${i + 1}` }));
    many[248] = { ...many[248]!, source: "tool", text: `Bash python3 - <<'PY'\n${Array.from({ length: 12 }, (_, i) => `print(${i})`).join("\n")}\nEND_OF_SCRIPT\nPY` };
    const snapshot = runningSnapshot();
    snapshot.current!.latestLine = many.at(-1)!;
    const { server, page } = await openScreen(snapshot, "/phase/2b", RUNNING_NOW, many);
    try {
      await page.waitFor(`document.querySelectorAll('[data-output-entry]').length === 100`);
      await page.waitFor(`document.querySelector('.viewport').scrollTop > 0`);
      expect(await words(page)).toContain(flat("Showing latest 100 of 250 entries"));
      expect(await words(page)).not.toContain("load earlier");
      expect(await page.evaluate<string>(`document.querySelector('[data-output-entry]').dataset.outputEntry`)).toBe("151");
      expect(await page.evaluate<number>(`document.querySelectorAll('.output time').length`)).toBe(0);
      const dimensions = await page.evaluate<number[]>(`[document.querySelector('.viewport').clientHeight, innerHeight, document.querySelector('.viewport').scrollHeight]`);
      expect(dimensions[0]).toBeCloseTo(dimensions[1]! * 0.6, 0);
      expect(dimensions[2]).toBeGreaterThan(dimensions[0]!);
      expect(await page.evaluate<string>(`document.querySelector('[data-output-entry="249"]').innerText`)).not.toContain("END_OF_SCRIPT");
      await page.evaluate(`document.querySelector('[data-output-entry="249"] .expand').click()`);
      await page.waitFor(`document.querySelector('[data-output-entry="249"]').innerText.includes('END_OF_SCRIPT')`);
      expect(await words(page)).toContain(flat("Scroll paused · Live updates continue"));
      const heldTop = await page.evaluate<number>(`document.querySelector('[data-output-entry="249"]').getBoundingClientRect().top`);
      server.send("output", { sessionId: snapshot.current!.sessionId, lines: [{ ...many[0], line: 251, text: "update while expanded" }] });
      await page.waitFor(`document.querySelector('[data-output-entry="251"]')`);
      expect(Math.abs(await page.evaluate<number>(`document.querySelector('[data-output-entry="249"]').getBoundingClientRect().top`) - heldTop)).toBeLessThan(1);
      expect(await words(page)).toContain(flat("Scroll paused · Live updates continue"));
      await page.evaluate(`document.querySelector('[data-output-entry="249"] .expand').click()`);
      await page.waitFor(`!document.querySelector('[data-output-entry="249"]').innerText.includes('END_OF_SCRIPT')`);
      await click(page, "Jump to latest ↓");
      await page.evaluate(`document.querySelector('.options input').click()`);
      await page.waitFor(`document.querySelectorAll('.output time').length === 100`);
      await page.evaluate(`const pane = document.querySelector('.viewport'); const entry = document.querySelector('[data-output-entry="200"]'); pane.scrollTop += entry.getBoundingClientRect().top - pane.getBoundingClientRect().top; pane.dispatchEvent(new Event('scroll')); true`);
      await page.waitFor(`document.querySelector('.jump')`);
      const anchor = await page.evaluate<number>(`document.querySelector('[data-output-entry="200"]').getBoundingClientRect().top`);
      server.send("output", { sessionId: snapshot.current!.sessionId, lines: Array.from({ length: 20 }, (_, i) => ({ ...many[0], line: 251 + i, text: `new entry ${251 + i}` })) });
      await page.waitFor(`document.querySelector('[data-output-entry="270"]')`);
      // Chrome rounds scrollTop to device pixels; preserve position within one CSS pixel.
      expect(Math.abs(await page.evaluate<number>(`document.querySelector('[data-output-entry="200"]').getBoundingClientRect().top`) - anchor)).toBeLessThan(1);
      expect(await page.evaluate<number>(`document.querySelectorAll('[data-output-entry]').length`)).toBe(100);
      expect(await words(page)).toContain(flat("Showing latest 100 of 270 entries"));
      await click(page, "Jump to latest ↓");
      await page.waitFor(`document.querySelector('.viewport').scrollHeight - document.querySelector('.viewport').scrollTop - document.querySelector('.viewport').clientHeight < 2`);
      server.send("output", { sessionId: snapshot.current!.sessionId, lines: [{ ...many[0], line: 271, text: "entry after resumed following" }] });
      await page.waitFor(`document.querySelector('[data-output-entry="271"]') && document.querySelector('.viewport').scrollHeight - document.querySelector('.viewport').scrollTop - document.querySelector('.viewport').clientHeight < 2`);
      expect(page.problems).toEqual([]);
      if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "terminal-viewer.png"), await page.screenshot());
    } finally { await page.close(); await server.close(); }
  });

  it("opens the active phase from the plan and keeps the main preview height stable", async () => {
    const snapshot = runningSnapshot();
    const { server, page } = await openScreen(snapshot);
    try {
      await page.waitFor(`document.querySelector('.latest')`);
      const height = await page.evaluate<number>(`document.querySelector('.latest').getBoundingClientRect().height`);
      const previewLines = await page.evaluate<number>(`(() => { const e = document.querySelector('.latest'); const s = getComputedStyle(e); return (e.getBoundingClientRect().height - parseFloat(s.paddingTop) - parseFloat(s.borderTopWidth)) / parseFloat(s.lineHeight); })()`);
      expect(previewLines).toBeCloseTo(3, 2);
      snapshot.current!.latestLine = { ...snapshot.current!.latestLine!, text: "A much longer update. ".repeat(100) };
      server.send("snapshot", snapshot);
      await page.waitFor(`document.querySelector('.latest').textContent.includes('A much longer update.')`);
      expect(await page.evaluate<number>(`document.querySelector('.latest').getBoundingClientRect().height`)).toBe(height);
      await page.evaluate(`document.querySelector('[data-phase="2b"] a').click()`);
      await page.waitFor(`location.pathname.endsWith('/phase/2b') && document.querySelector('.viewport')`);
      expect(await page.evaluate<string>(`document.querySelector('h2').textContent`)).toBe("Store credit");
      expect(await page.evaluate<number>(`parseFloat(getComputedStyle(document.querySelector('h2')).fontSize)`)).toBeGreaterThan(await page.evaluate<number>(`parseFloat(getComputedStyle(document.querySelector('h1')).fontSize)`));
      await page.evaluate(`document.querySelector('.back').click()`);
      await page.waitFor(`location.pathname === '/customer-returns'`);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it.each([1280, 390])("previews multiline Claude results from the beginning and expands the full result at %ipx", async (width) => {
    const snapshot = runningSnapshot();
    const result = "Saved audit files:\ns001.json\ns002.json\ns003.json\ns120.json";
    const lines = new SessionOutputReader().readEvent({
      type: "user", message: { content: [{ type: "tool_result", content: `Exit code 0\n${result}\n` }] },
    }, "2026-10-17T15:46:58Z");
    snapshot.current!.latestLine = lines[0]!;
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output: lines });
    const page = await chrome.open(server.address, { width, height: 900, clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.querySelector('.latest .result')`);
      const preview = await page.evaluate<string>(`document.querySelector('.latest .text').textContent`);
      expect(preview).toBe("Saved audit files:\ns001.json\ns002.json…");
      expect(await page.evaluate<boolean>(`(() => { const text = document.querySelector('.latest .entry-text').getBoundingClientRect(); const pane = document.querySelector('.latest').getBoundingClientRect(); return text.top >= pane.top && text.bottom <= pane.bottom + 1; })()`)).toBe(true);
      expect(await page.evaluate<boolean>(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
      if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, `main-multiline-result-${width}.png`), await page.screenshot());
      await page.evaluate(`document.querySelector('.watch').click()`);
      await page.waitFor(`document.querySelector('[data-output-entry="1"] .expand')`);
      await page.evaluate(`document.querySelector('[data-output-entry="1"] .expand').click()`);
      await page.waitFor(`document.querySelector('[data-output-entry="1"] .text').textContent.includes('s120.json')`);
      expect(await page.evaluate<string>(`document.querySelector('[data-output-entry="1"] .text').textContent`)).toBe(result);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it.each([1280, 390])("formats the main preview like the detail viewer at %ipx", async (width) => {
    const snapshot = runningSnapshot();
    snapshot.current!.latestLine = { line: 1284, at: "2026-10-17T15:46:58Z", source: "tool", text: "Bash npm run build" };
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
    const page = await chrome.open(server.address, { width, height: 900, clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.querySelector('.latest .tool-name')`);
      const previewText = () => page.evaluate<string>(`document.querySelector('.latest').innerText`);
      expect(await previewText()).toContain("Bash(npm run build)");
      expect(await page.evaluate<string>(`getComputedStyle(document.querySelector('.latest .tool-name')).fontWeight`)).toBe("600");
      expect(await page.evaluate<boolean>(`!!document.querySelector('.latest time, .latest .time, .latest .source, .latest .expand')`)).toBe(false);
      const height = await page.evaluate<number>(`document.querySelector('.latest').getBoundingClientRect().height`);
      const update = async (line: Partial<OutputLine>, selector: string) => {
        const latest = { ...snapshot.current!.latestLine! };
        delete latest.threadId;
        delete latest.timestampSource;
        snapshot.current!.latestLine = { ...latest, ...line };
        server.send("snapshot", snapshot);
        await page.waitFor(selector);
        expect(await page.evaluate<number>(`document.querySelector('.latest').getBoundingClientRect().height`)).toBe(height);
      };
      await update({ source: "out", text: "Build completed." }, `document.querySelector('.latest .result')`);
      expect(await previewText()).toContain("⎿");
      expect(await page.evaluate<number>(`parseFloat(getComputedStyle(document.querySelector('.latest .result')).paddingLeft)`)).toBeGreaterThan(0);
      for (const source of ["claude", "codex"] as const) {
        await update({ source, text: "Bash is the shell used here." }, `document.querySelector('.latest [data-source="${source}"]')`);
        expect(await previewText()).toContain("●");
        expect(await page.evaluate<boolean>(`!!document.querySelector('.latest .tool-name')`)).toBe(false);
      }
      await update({ source: "stderr", text: "Build failed." }, `document.querySelector('.latest .warning')`);
      expect(await page.evaluate<string>(`getComputedStyle(document.querySelector('.latest .warning .text')).color`)).toBe(AMBER);
      await update({ source: "subagent", threadId: "550e8400-e29b-41d4-a716-446655440000", timestampSource: "recovery", text: "Child report. ".repeat(100) }, `document.querySelector('.latest [data-source="subagent"]')`);
      expect(await previewText()).toContain("subagent [550e8400-e29b-41d4-a716-446655440000]");
      expect(await previewText()).toContain("recovered now; item time unavailable");
      expect(await page.evaluate<boolean>(`(() => { const origin = [...document.querySelectorAll('.latest .origin')].at(-1).getBoundingClientRect(); const pane = document.querySelector('.latest').getBoundingClientRect(); return origin.bottom <= pane.bottom + 1; })()`)).toBe(true);
      expect(await page.evaluate<boolean>(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
      snapshot.current!.latestLine = { line: 1284, at: "2026-10-17T15:46:58Z", source: "tool", text: "Read docs/prds/customer-returns/technical-design.md" };
      server.send("snapshot", snapshot);
      await page.waitFor(`document.querySelector('.latest .tool-name')?.textContent === 'Read'`);
      if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, `main-output-${width}.png`), await page.screenshot());
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  });

  it("opens interrupted and stopped session details from a disconnected phase plan", async () => {
    for (const snapshot of [runningSnapshot(), needsYouMessageSnapshot()]) {
      const { server, page } = await openScreen(snapshot);
      try {
        await page.waitFor(`document.body.innerText.includes('Connected to Kiln')`);
        await server.close();
        await page.waitFor(`document.querySelector('[data-phase="2b"] a') && document.body.innerText.includes('Disconnected from Kiln')`);
        expect(await page.evaluate<string>(`getComputedStyle(document.querySelector('[data-phase="2b"] a span'), '::after').content`)).toContain("›");
        await page.evaluate(`document.querySelector('[data-phase="2b"] a').click()`);
        await page.waitFor(`location.pathname.endsWith('/phase/2b') && document.querySelector('.output')`);
        expect(await page.evaluate<string>(`document.querySelector('.phase h2').textContent`)).toBe("Store credit");
        expect(await page.evaluate<string>(`document.querySelector('.back').textContent.trim()`)).toBe(snapshot.needsYou ? "Needs you" : "All phases");
      } finally { await page.close(); await server.close(); }
    }
  });

  it("refreshes only the latest tail after a long disconnection", async () => {
    const snapshot = runningSnapshot();
    const many: OutputLine[] = Array.from({ length: 500 }, (_, i) => ({ line: i + 1, at: "2026-10-17T15:40:00Z", source: "out", text: `reconnect entry ${i + 1}` }));
    snapshot.current!.latestLine = many[99]!;
    let server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, output: many.slice(0, 100) });
    const port = boundPort(server.address);
    const page = await chrome.open(`${server.address}/phase/2b`, { clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.querySelector('[data-output-entry="100"]')`);
      await server.close();
      await page.waitFor(`document.body.innerText.includes('Disconnected from Kiln')`);
      snapshot.current!.latestLine = many[499]!;
      server = await serveViewFixture({ port, folder: "customer-returns", snapshot, output: many });
      await page.waitFor(`document.querySelector('[data-output-entry="500"]')`);
      expect(await page.evaluate<string[]>(`Array.from(document.querySelectorAll('[data-output-entry]'), e => e.dataset.outputEntry)`)).toEqual(Array.from({ length: 100 }, (_, i) => String(401 + i)));
      expect(await words(page)).toContain("showing latest 100 of 500 entries");
      expect(await words(page)).not.toContain("load earlier");
      const requests = await page.evaluate<string[]>(`performance.getEntriesByType('resource').map(e => e.name).filter(name => name.includes('/output?'))`);
      expect(requests).toHaveLength(2);
      for (const request of requests) { expect(new URL(request).searchParams.get("limit")).toBe("100"); expect(new URL(request).searchParams.has("before")).toBe(false); }
    } finally { await page.close(); await server.close(); }
  });
});

describe("live output and the phase route", () => {
  it("shows Claude's text as it is written, then its finished line in its place (AC-WATCH-05)", async () => {
    const { server, page } = await openScreen(runningSnapshot(), "/phase/2b");
    try {
      await page.waitFor(`document.body.innerText.includes("Read(src/returns/models.py)")`);
      const sessionId = runningSnapshot().current!.sessionId;
      server.send("partial", { sessionId, source: "reviewer", text: "The credit multiplier " });
      server.send("partial", { sessionId, source: "reviewer", text: "is applied before rounding" });
      await page.waitFor(`document.body.innerText.includes("The credit multiplier is applied before rounding")`);
      server.send("output", { sessionId, lines: [{ line: 1284, at: "2026-10-17T15:46:58Z", source: "reviewer", text: "The credit multiplier is applied before rounding; checking that against the spec." }] });
      await page.waitFor(`document.body.innerText.includes("checking that against the spec.")`);
      const text = await words(page);
      expect(text.match(/the credit multiplier is applied before rounding/g)).toHaveLength(1);
      expect(text).toContain(flat("The credit multiplier is applied before rounding; checking that against the spec. · reviewer"));
      if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "terminal-viewer-default.png"), await page.screenshot());
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("shows a stopped phase's Full session output: no LIVE badge, live text or pause, its time stopped at the session's end, and a way back to Needs you (AC-WATCH-10, UI-010 item 2)", async () => {
    const stopped = PHASE_DETAIL_LINES.map((line) => ({ ...line, line: line.line - 680 }));
    const { server, page } = await openScreen(needsYouMessageSnapshot(), "/phase/2b", Date.parse("2026-10-17T16:30:00Z"), stopped);
    try {
      await page.waitFor(`document.body.innerText.includes("23 passed in 4.81s")`);
      const text = await words(page);
      expect(text).toContain(flat("Needs you 2b Store credit Needs you Phase 2b of 5 · Claude Code · Started 10:58 AM · 54 min"));
      expect(text).toContain(flat("Session output Timestamps Showing 7 of 612 entries Load earlier"));
      expect(text).toContain(flat("Progress Read from the session’s tool calls and Git Build implement-from-requirements skill started 10:58 skill call Deliverable review deliverable-review skill started 11:44 skill call"));
      expect(text).toContain(flat("Session Session ID 7c1e9f2a-4b6d-4e1a-9c3f-2d8b5a6e1f04 Model and effort Opus 5.5 · high effort Started 10:58 AM · 54 min Commits None for this phase."));
      expect(await page.evaluate<boolean>(`document.body.innerText.includes("LIVE")`)).toBe(false);
      expect(text).not.toContain(flat("Pause after phase 2b"));
      expect(text).not.toContain(flat("its reviewer subagent is working"));
      // The stopped step keeps the current-step drawing, without the spinner.
      expect(await page.evaluate<number>(`document.querySelectorAll(".progress .spin").length`)).toBe(0);
      await page.evaluate(`[...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Needs you").click()`);
      await page.waitFor(`location.pathname === "/customer-returns" && document.body.innerText.includes("Phase 2b ended before it was done.")`);
      expect(page.problems).toEqual([]);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("keeps the lines already loaded when the live Phase detail turns into Full session output", async () => {
    const { server, page } = await openScreen(runningSnapshot(), "/phase/2b");
    try {
      await page.waitFor(`document.body.innerText.includes("23 passed in 4.81s")`);
      server.send("snapshot", needsYouMessageSnapshot());
      await page.waitFor(`document.querySelector("main a")?.textContent.trim() === "Needs you"`);
      expect(await page.evaluate<string>("location.pathname")).toBe("/customer-returns/phase/2b");
      expect(await words(page)).toContain(flat("23 passed in 4.81s"));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("fetches the lines it missed while the event stream was down, once Kiln is back (AC-WATCH-05)", async () => {
    let server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: runningSnapshot(), output: PHASE_DETAIL_LINES, heartbeatMs: 500 });
    const thePort = boundPort(server.address);
    const page = await chrome.open(`${server.address}/phase/2b`, { clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("Read(src/returns/models.py)")`);
      await server.close();
      await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000);
      const missed = [
        { line: 1284, at: "2026-10-17T15:46:58Z", source: "reviewer" as const, text: "The credit multiplier is applied before rounding." },
        { line: 1285, at: "2026-10-17T15:47:30Z", source: "claude" as const, text: "Fixing the rounding order." },
      ];
      server = await serveViewFixture({ port: thePort, folder: "customer-returns", snapshot: runningSnapshot(), output: [...PHASE_DETAIL_LINES, ...missed], heartbeatMs: 500 });
      await page.waitFor(`document.body.innerText.includes("Fixing the rounding order.")`, 20_000);
      const text = await words(page);
      expect(text).toContain(flat("Read(src/returns/models.py) · reviewer ● The credit multiplier is applied before rounding. · reviewer ● Fixing the rounding order."));
      expect(text.match(/read\(src\/returns\/models\.py\)/g)).toHaveLength(1);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("turns a phase route that no longer applies into the progress view", async () => {
    const { server, page } = await openScreen(pausedSnapshot(), "/phase/2b");
    try {
      await page.waitFor(`location.pathname === "/customer-returns"`);
      expect(await words(page)).toContain(flat("Next: phase 2b, Store credit"));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("sends the deferred pause and its separately named cancellation (AC-LIVE-04)", async () => {
    const { server, page } = await openScreen(runningSnapshot());
    try {
      await page.waitFor(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Pause after phase 2b"))`);
      await page.evaluate(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Pause after phase 2b")).click()`);
      await waitUntil(() => server.commands.length === 1);
      const pending = runningSnapshot();
      pending.pause = { pending: true, active: false };
      server.send("snapshot", pending);
      await page.waitFor(`document.body.innerText.includes("Cancel end-of-phase pause")`);
      expect(await words(page)).toContain(flat("Will pause after Phase 2b finishes. Current work continues. Cancel end-of-phase pause"));
      // The header doesn't change until the pause takes effect (UI-002).
      expect(await words(page)).toContain(flat("Implementing phase 2b"));
      // The button is disabled until the pause's own request returns.
      await page.waitFor(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Cancel end-of-phase pause") && !b.disabled)`);
      await page.evaluate(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Cancel end-of-phase pause")).click()`);
      await waitUntil(() => server.commands.length === 2);
      expect(server.commands).toEqual(["POST /api/pause", "DELETE /api/pause"]);
    } finally {
      await page.close();
      await server.close();
    }
  });
});

describe("the controls, in a real browser", () => {
  it("copies the resume command, and reveals and copies the fresh-session prompt (AC-STOP-05, AC-STOP-06)", async () => {
    const snapshot = needsYouMessageSnapshot();
    const { server, page } = await openScreen(snapshot, "", Date.parse("2026-10-17T15:53:00Z"));
    try {
      await page.waitFor(`document.body.innerText.includes("Copy command")`);
      await recordClipboard(page);
      await click(page, "Copy command");
      await page.waitFor(`window.__copied.length === 1`);
      expect(await copied(page)).toEqual([snapshot.needsYou!.resumeCommand]);
      await page.evaluate(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Copy a prompt for a fresh session instead")).click()`);
      await page.waitFor(`window.__copied.length === 2`);
      expect((await copied(page))[1]).toBe(snapshot.needsYou!.freshSessionPrompt);
      // The prompt is shown too, with its own Copy prompt.
      expect(await words(page)).toContain(flat(`Prompt copied ${snapshot.needsYou!.freshSessionPrompt} Copy prompt`));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("sends Check again, and shows Kiln's reason when it refuses (AC-STOP-07, AC-VIEW-02)", async () => {
    const { server, page } = await openScreen(needsYouMessageSnapshot(), "", Date.parse("2026-10-17T15:53:00Z"), PHASE_DETAIL_LINES, { "POST /api/check-again": "Kiln is already checking." });
    try {
      await page.waitFor(`document.body.innerText.includes("Check again")`);
      await click(page, "Check again");
      await page.waitFor(`document.body.innerText.includes("Kiln is already checking.")`);
      expect(server.commands).toEqual(["POST /api/check-again"]);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("sends Resume with the note typed beside it, and shows Kiln's reason when it refuses (usage-limit recovery AC-RESUME-02, 03)", async () => {
    const { server, page } = await openScreen(needsYouMessageSnapshot(), "", Date.parse("2026-10-17T15:53:00Z"), PHASE_DETAIL_LINES, { "POST /api/resume": "Kiln is already checking." });
    try {
      await page.waitFor(`document.querySelector("textarea")`);
      await page.evaluate(`(() => { const box = document.querySelector("textarea"); box.value = "Renumber the migration to 0043, then carry on."; box.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
      await click(page, "Send and resume");
      await page.waitFor(`document.body.innerText.includes("Kiln is already checking.")`);
      expect(server.commands).toEqual([`POST /api/resume ${JSON.stringify({ note: "Renumber the migration to 0043, then carry on.", bringUpToDate: false })}`]);
      // While Kiln holds the stop for a check or a resume, neither button can be pressed.
      const held = needsYouMessageSnapshot();
      held.needsYou!.checking = true;
      server.send("snapshot", held);
      await page.waitFor(`[...document.querySelectorAll("button")].filter((e) => ["Resume", "Check again"].includes(e.textContent.trim())).every((e) => e.disabled)`);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("sends Resume now with no note, and Resume after a usage limit, from the waiting screen (usage-limit recovery AC-LIMIT-02, AC-AUTO-04)", async () => {
    const { server, page } = await openScreen(waitingSnapshot(), "", USAGE_LIMIT_NOW, PHASE_DETAIL_LINES, { "POST /api/resume": "Kiln is already resuming this session." });
    try {
      await page.waitFor(`document.body.innerText.includes("Resume now")`);
      await click(page, "Resume now");
      await page.waitFor(`document.body.innerText.includes("Kiln is already resuming this session.")`);
      await page.evaluate(`document.querySelector('input[aria-label="Resume after a usage limit"]').click()`);
      await waitUntil(() => server.commands.length === 2);
      expect(server.commands).toEqual(["POST /api/resume", 'POST /api/settings {"resumeAfterUsageLimit":false}']);
      // While Kiln holds the wait for a resume or its check, Resume now can't be pressed.
      const held = waitingSnapshot();
      held.waiting!.checking = true;
      server.send("snapshot", held);
      await page.waitFor(`[...document.querySelectorAll("button")].find((e) => e.textContent.trim() === "Resume now").disabled`);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("copies the command to switch accounts, and gives the form with an email as text to type, on both usage-limit screens (usage-limit recovery AC-LIMIT-02)", async () => {
    for (const [snapshot, clock] of [
      [waitingSnapshot(), USAGE_LIMIT_NOW],
      [needsYouUsageLimitSnapshot(), USAGE_LIMIT_NOW],
    ] as const) {
      const { server, page } = await openScreen(snapshot, "", clock);
      try {
        await page.waitFor(`document.body.innerText.includes("claude auth login --email")`);
        await recordClipboard(page);
        const block = `[...document.querySelectorAll("pre")].find((e) => e.textContent.trim() === "claude auth login").parentElement`;
        // One copy control in the block, for `claude auth login`; the form with an email has none.
        expect(await page.evaluate<number>(`${block}.querySelectorAll("button").length`)).toBe(1);
        expect(await page.evaluate<string>(`${block}.innerText`)).toContain("claude auth login --email <address>");
        await page.evaluate(`${block}.querySelector("button").click()`);
        await page.waitFor(`window.__copied.length === 1`);
        expect(await copied(page)).toEqual(["claude auth login"]);
      } finally {
        await page.close();
        await server.close();
      }
    }
  });

  it("saves Resume after a usage limit from the settings while Kiln works (usage-limit recovery AC-AUTO-04)", async () => {
    const { server, page } = await openScreen(runningSnapshot());
    try {
      await page.waitFor(`document.querySelector('input[aria-label="Resume after a usage limit"]')`);
      await page.evaluate(`document.querySelector('input[aria-label="Resume after a usage limit"]').click()`);
      await waitUntil(() => server.commands.length === 1);
      expect(server.commands).toEqual(['POST /api/settings {"resumeAfterUsageLimit":false}']);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("sends Start from Paused (AC-VIEW-02, AC-VIEW-03)", async () => {
    const { server, page } = await openScreen(pausedSnapshot());
    try {
      await page.waitFor(`document.body.innerText.includes("Start phase 2b")`);
      await click(page, "Start phase 2b");
      await waitUntil(() => server.commands.length === 1);
      expect(server.commands).toEqual(["POST /api/start {}"]);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("saves each Documents found setting as it changes, and sends Start only once refinement is confirmed (AC-START-05, AC-START-06, AC-VIEW-02)", async () => {
    const { server, page } = await openScreen(documentsFoundSnapshot());
    try {
      await page.waitFor(`document.querySelector("#refined")`);
      const type = (id: string, value: string) =>
        page.evaluate(`(() => { const input = document.querySelector("#${id}"); input.focus(); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true })); input.blur(); return true; })()`);
      const choose = (id: string, value: string) =>
        page.evaluate(`(() => { const select = document.querySelector("#${id}"); select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
      await type("worktree", "~/elsewhere/returns");
      await type("branch", "feature/returns-v2");
      await choose("base", "main");
      // The PRD-wide Model and Effort controls are gone: models are chosen for each phase (Kiln Phase Model Tiers AC-KEEP-01).
      expect(await page.evaluate(`document.querySelector("#model") === null && document.querySelector("#agent") === null`)).toBe(true);
      await page.evaluate(`document.querySelector("#awake").click()`);
      await waitUntil(() => server.commands.length >= 4);
      expect(server.commands).toEqual([
        'POST /api/settings {"worktreePath":"~/elsewhere/returns"}',
        'POST /api/settings {"featureBranch":"feature/returns-v2"}',
        'POST /api/settings {"baseBranch":"main"}',
        'POST /api/settings {"keepAwake":false}',
      ]);

      // Start stays unavailable until the person confirms the documents were refined.
      expect(await page.evaluate<boolean>(`document.querySelector("button.start").disabled`)).toBe(true);
      await page.evaluate(`document.querySelector("#refined").click()`);
      await page.waitFor(`!document.querySelector("button.start").disabled`);
      await click(page, "Start");
      await waitUntil(() => server.commands.length === 5);
      expect(server.commands.at(-1)).toBe('POST /api/start {"refinementConfirmed":true}');
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("saves the workspace folder, and each repository's base under its own name, from the multi-repository Documents found (multi-repo AC-REPO-03, AC-SPACE-01)", async () => {
    const { server, page } = await openScreen(documentsFoundRepositoriesSnapshot());
    try {
      await page.waitFor(`document.querySelector("#workspace")`);
      await page.evaluate(`(() => { const input = document.querySelector("#workspace"); input.focus(); input.value = "~/devel/acme/returns-work"; input.dispatchEvent(new Event("input", { bubbles: true })); input.blur(); return true; })()`);
      const choose = (id: string, value: string) =>
        page.evaluate(`(() => { const select = document.getElementById(${JSON.stringify(id)}); select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
      await choose("base-returns-api", "main");
      await choose("base-product", "main");
      await waitUntil(() => server.commands.length >= 3);
      expect(server.commands).toEqual([
        'POST /api/settings {"workspaceFolder":"~/devel/acme/returns-work"}',
        'POST /api/settings {"bases":{"returns-api":"main"}}',
        'POST /api/settings {"baseBranch":"main"}',
      ]);
      // There is no worktree field: each worktree is <workspace folder>/<name>.
      expect(await page.evaluate<boolean>(`document.querySelector("#worktree") === null`)).toBe(true);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("shows the fields a partly failed Start set up as fixed, leaving the rest editable (multi-repo AC-SPACE-01)", async () => {
    const snapshot = documentsFoundRepositoriesSnapshot();
    snapshot.settings.fixed = { workspaceFolder: true, featureBranch: true, worktreePath: true };
    snapshot.repositories = snapshot.repositories.map((row) => (row.name === "storefront" ? row : { ...row, fixed: true }));
    snapshot.documents!.startError = "Couldn’t set up storefront’s worktree: fatal: could not create work tree dir";
    const { server, page } = await openScreen(snapshot);
    try {
      await page.waitFor(`document.querySelector("#workspace")`);
      const disabled = await page.evaluate<boolean[]>(`["workspace", "branch", "base-product", "base-returns-api", "base-storefront"].map((id) => document.getElementById(id).disabled)`);
      expect(disabled).toEqual([true, true, true, true, false]);
      expect(await words(page)).toContain(flat("Couldn’t set up storefront’s worktree: fatal: could not create work tree dir"));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("sends Pause after phase 2b from the live Phase detail too (AC-VIEW-02)", async () => {
    const { server, page } = await openScreen(runningSnapshot(), "/phase/2b");
    try {
      await page.waitFor(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Pause after phase 2b"))`);
      await page.evaluate(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Pause after phase 2b")).click()`);
      await waitUntil(() => server.commands.length === 1);
      expect(server.commands).toEqual(["POST /api/pause"]);
    } finally {
      await page.close();
      await server.close();
    }
  });

  // The Change editor for the run's model and effort is gone (Kiln Phase Model Tiers AC-KEEP-01 replaces AC-VIEW-08's model and effort), and
  // the Models card has no Audits line or other control (Kiln Accounts and Usage AC-MODELS-01): no Change is left in the settings; keep-awake
  // still saves at once.
  it("shows how models are picked with no Change in the settings, and saves keep-awake with its checkbox at once (AC-VIEW-08, UI-009)", async () => {
    const { server, page } = await openScreen(runningSnapshot());
    try {
      await page.waitFor(`document.body.innerText.includes("Model for each kind of work")`);
      expect(await words(page)).toContain(flat("Models Using Model for each kind of work Fallbacks Off A phase waits at its account's limit. Change models"));
      expect(await page.evaluate(`[...document.querySelectorAll("button")].filter(button => button.textContent.trim() === "Change").length`)).toBe(0);
      await page.evaluate(`document.querySelector('input[type="checkbox"]').click()`);
      await waitUntil(() => server.commands.length === 1);
      expect(server.commands).toEqual(['POST /api/settings {"keepAwake":false}']);
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("loads earlier stopped-session output on request, before the entries already shown (AC-WATCH-10)", async () => {
    const many = Array.from({ length: 250 }, (_, index) => ({ line: index + 1, at: "2026-10-17T15:40:00Z", source: "out" as const, text: `output line ${index + 1}.` }));
    const snapshot = runningSnapshot();
    snapshot.current!.latestLine = many.at(-1)!;
    const stopped = needsYouMessageSnapshot();
    stopped.needsYou!.outputLineCount = 250;
    const { server, page } = await openScreen(stopped, "/phase/2b", RUNNING_NOW, many);
    try {
      await page.waitFor(`document.body.innerText.includes("output line 250.")`);
      expect(await words(page)).toContain(flat("Showing 200 of 250 entries Load earlier"));
      expect(await words(page)).not.toContain(flat("output line 50."));
      await click(page, "Load earlier");
      await page.waitFor(`document.body.innerText.includes("output line 1.")`);
      const text = await words(page);
      expect(text.indexOf(flat("output line 1."))).toBeLessThan(text.indexOf(flat("output line 51.")));
      // Every line is there now, so nothing earlier is offered.
      expect(text).not.toContain(flat("Load earlier"));
    } finally {
      await page.close();
      await server.close();
    }
  });

  it("links to the live output, the full output and the pull request (AC-WATCH-03, AC-WATCH-10, AC-PR-04)", async () => {
    const hrefOf = (page: BrowserPage, label: string) => page.evaluate<string>(`[...document.querySelectorAll("a")].find((a) => a.textContent.trim().startsWith(${JSON.stringify(label)})).getAttribute("href")`);
    for (const [snapshot, label, href] of [
      [runningSnapshot(), "Control live session", "/customer-returns/phase/2b"],
      [needsYouMessageSnapshot(), "Full session output", "/customer-returns/phase/2b"],
      [completeSnapshot(), "Open on GitHub", "https://github.com/acme/acme-shop/pull/218"],
    ] as const) {
      const { server, page } = await openScreen(snapshot);
      try {
        await page.waitFor(`document.body.innerText.includes(${JSON.stringify(label)})`);
        expect(await hrefOf(page, label)).toBe(href);
      } finally {
        await page.close();
        await server.close();
      }
    }
  });

  it("lists the commits made for a stopped phase on its Full session output (AC-WATCH-06)", async () => {
    const { server, page } = await openScreen(needsYouCrashedSnapshot(), "/phase/3", Date.parse("2026-10-17T17:22:00Z"), []);
    try {
      await page.waitFor(`document.body.innerText.includes("Returns dashboard")`);
      const text = await words(page);
      expect(text).toContain(flat("Commits a41c9e2 feat(returns): returns dashboard (phase 3)"));
      expect(text).toContain(flat("Test hardening test-hardening skill started 13:15 skill call"));
    } finally {
      await page.close();
      await server.close();
    }
  });
});

describe("what the screens never claim (AC-WATCH-11)", () => {
  it("shows an acceptance criterion's label only inside the session's own words", async () => {
    const complete = completeSnapshot();
    complete.pullRequests![0]!.title = "Customer returns (AC-RET-01 to AC-RET-14)";
    const completeAcross = completeRepositoriesSnapshot();
    completeAcross.pullRequests![1]!.title = "Customer returns: intake (AC-RET-01 to AC-RET-04)";
    // Every screen that shows a session or its outcome, connected and not.
    for (const [snapshot, path, connected] of [
      [runningSnapshot(), "", true],
      [runningSnapshot(), "", false],
      [runningSnapshot(), "/phase/2b", true],
      [pausedSnapshot(), "", true],
      [needsYouMessageSnapshot(), "", true],
      [needsYouCrashedSnapshot(), "", true],
      [needsYouCrashedSnapshot(), "/phase/3", true],
      [complete, "", true],
      [completeAcross, "", true],
      [runningRepositoriesSnapshot(), "", true],
      [needsYouRepositoriesSnapshot(), "/phase/3", true],
    ] as const) {
      const { server, page } = await openScreen(snapshot, path);
      try {
        await page.waitFor(`document.querySelector("h1")`);
        await page.waitFor(`document.body.innerText.includes("Customer returns")`);
        if (!connected) {
          await server.close();
          await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`);
        }
        // A criterion's label, or a claim that criteria are met or tested, only inside the session's own words.
        const outside = await page.evaluate<string[]>(`(() => {
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const found = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const claim = /AC-[A-Z]+-\\d+/.test(node.textContent) || /\\bcriteri(on|a)\\b.*\\b(met|tested|pass(ed|es|ing)?|covered|proven)\\b/i.test(node.textContent);
            if (claim && !node.parentElement.closest(".lines, .latest, .final, .pr h2, .pr-title")) found.push(node.textContent.trim());
          }
          return found;
        })()`);
        expect(outside, `${snapshot.feature.state} ${path}`).toEqual([]);
      } finally {
        await page.close();
        await server.close();
      }
    }
  });
});

describe("the look (AC-LOOK-04)", () => {
  it("gives each color one role and draws the Enso Method's type", async () => {
    const { server, page } = await openScreen(runningSnapshot(), "/phase/2b");
    try {
      await page.waitFor(`document.body.innerText.includes("23 passed in 4.81s")`);
      const style = (selector: string, property: string) => page.evaluate<string>(`getComputedStyle(document.querySelector(${JSON.stringify(selector)}))[${JSON.stringify(property)}]`);
      expect(await style("h2", "fontFamily")).toMatch(/^"Instrument Serif"/);
      expect(await style("h1", "fontFamily")).toMatch(/^Inter/);
      expect(await style("body", "fontFamily")).toMatch(/^Inter/);
      expect(await style(".lines", "fontFamily")).toMatch(/^"JetBrains Mono"/);
      // Red: the phase in progress and links.
      expect(await style(".circle", "backgroundColor")).toBe("rgb(226, 105, 79)");
      expect(await style(".pill", "backgroundColor")).toBe("rgb(226, 105, 79)");
      // The compact terminal uses a neutral tool name and explicit reviewer identity.
      expect(await style(".tool-name", "color")).toBe("rgb(237, 232, 221)");
      expect(await style(".origin.reviewer", "color")).toBe("rgb(230, 180, 80)");
    } finally {
      await page.close();
      await server.close();
    }
    const running = await openScreen(runningSnapshot());
    try {
      await running.page.waitFor(`document.querySelector(".watch")`);
      const style = (selector: string, property: string) => running.page.evaluate<string>(`getComputedStyle(document.querySelector(${JSON.stringify(selector)}))[${JSON.stringify(property)}]`);
      expect(await style(".watch", "color")).toBe("rgb(226, 105, 79)");
      expect(await style('input[type="checkbox"]', "accentColor")).toBe("rgb(226, 105, 79)");
      // Green: done and connected.
      expect(await style("[data-phase='1'] .pill", "color")).toBe("rgb(156, 196, 154)");
      expect(await style(".dot.connected", "backgroundColor")).toBe("rgb(156, 196, 154)");
      // Amber, once Kiln is gone: the disconnected Kiln and the last-known phase it was working on.
      await running.server.close();
      await running.page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`);
      expect(await style(".lost", "color")).toBe(AMBER);
      expect(await style("[data-phase='2b'] .pill", "color")).toBe(AMBER);
    } finally {
      await running.page.close();
      await running.server.close();
    }

    // Amber what needs the person, green what passed: Needs you and its checks.
    const stopped = await openScreen(needsYouMessageSnapshot(), "", Date.parse("2026-10-17T15:53:00Z"));
    try {
      await stopped.page.waitFor(`document.querySelector(".verdict")`);
      const verdicts = await stopped.page.evaluate<[string, string][]>(`[...document.querySelectorAll(".verdict")].map((v) => [v.textContent, getComputedStyle(v).color])`);
      expect(verdicts).toEqual([["Not yet", AMBER], ["Not yet", AMBER], ["Yes", GREEN]]);
      expect(await stopped.page.evaluate<string>(`getComputedStyle(document.querySelector("main .pill")).backgroundColor`)).toBe(AMBER);
    } finally {
      await stopped.page.close();
      await stopped.server.close();
    }

    // The crashed session's stderr and exit labels, as the crashed mockup colors them.
    const crashed = await openScreen(needsYouCrashedSnapshot(), "", Date.parse("2026-10-17T17:22:00Z"));
    try {
      await crashed.page.waitFor(`document.querySelector(".lines .source")`);
      const labels = await crashed.page.evaluate<Record<string, string>>(`Object.fromEntries([...document.querySelectorAll(".lines .source")].map((label) => [label.textContent, getComputedStyle(label).color]))`);
      expect(labels).toMatchObject({ stderr: AMBER, exit: "rgb(237, 232, 221)" });
    } finally {
      await crashed.page.close();
      await crashed.server.close();
    }

    // Amber the confirmation still to give, green the checks that passed: Documents found.
    const found = await openScreen(documentsFoundSnapshot());
    try {
      await found.page.waitFor(`document.querySelector("#refined")`);
      expect(await found.page.evaluate<string>(`getComputedStyle(document.querySelector("#refined")).accentColor`)).toBe(AMBER);
      const marks = await found.page.evaluate<string[]>(`[...document.querySelectorAll(".checks svg")].map((mark) => getComputedStyle(mark).stroke)`);
      expect(marks.length).toBe(3);
      for (const mark of marks) expect(mark).toBe(GREEN);
    } finally {
      await found.page.close();
      await found.server.close();
    }
  });
});

describe("a Kiln that hangs with the stream open (AC-VIEW-07)", () => {
  it("shows Disconnected once no heartbeat has come for 15 seconds", async () => {
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: runningSnapshot(), heartbeatMs: 0 });
    const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln")`);
      const connectedAt = Date.now();
      await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 25_000);
      expect(Date.now() - connectedAt).toBeGreaterThan(12_000);
      expect(await words(page)).toContain(flat("Last known: phase 2b"));
    } finally {
      await page.close();
      await server.close();
    }
  }, 60_000);
});

describe("the view against Kiln's own server and engine (AC-VIEW-04, AC-VIEW-06)", () => {
  it("requires explicit advancement after a complete reply precheck and carries acceptance across the screen change", async () => {
    const harness = await createHarness({ sessions: [] });
    const release = join(harness.sandbox.root, "release-next-phase");
    writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [
      { actions: [{ result: "Waiting for your decision." }] },
      { actions: [{ waitForFile: release }, { result: "Next phase stopped." }] },
    ] }));
    await harness.engine.start({ refinementConfirmed: true });
    await harness.engine.settled();
    const server = await startLocalServer({ engine: harness.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: harness.engine.record.token });
    const page = await chrome.open(server.address, { timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.querySelector("textarea")`);
      const path = "docs/prds/customer-returns/phase-1-return-intake.md";
      const file = join(harness.engine.worktreePath, path);
      writeFileSync(file, readFileSync(file, "utf8").replace("\n", "\n\n**Closed:** 2026-10-24\n"));
      git(harness.sandbox, harness.engine.worktreePath, "add", path);
      git(harness.sandbox, harness.engine.worktreePath, "commit", "-qm", "test: finish phase by hand");
      git(harness.sandbox, harness.engine.worktreePath, "push", "-qu", "origin", "feature/customer-returns");
      await page.evaluate(`(() => { const box = document.querySelector("textarea"); box.value = "Explain before continuing."; box.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
      await click(page, "Send reply & resume Phase 1");
      await page.waitFor(`document.body.innerText.includes("Phase 1 is already complete")`);
      expect(harness.engine.record.phases["1"]!.doneAt).toBeUndefined();
      expect(harness.claudeCalls()).toHaveLength(1);
      expect(await words(page)).toContain(flat("Your reply has not been sent"));
      await click(page, "Back to recovery page");
      expect(await page.evaluate(`document.querySelector("textarea").value`)).toBe("Explain before continuing.");
      await click(page, "Have Kiln resume Phase 1");
      await page.waitFor(`document.body.innerText.includes("Phase 1 is already complete")`);
      await click(page, "Advance without sending reply");
      await page.waitFor(`document.body.innerText.includes("Implementing phase 2b") && !document.querySelector("textarea")`);
      expect(harness.engine.latestSession("1")!.runs).toHaveLength(1);
      expect(await words(page)).not.toContain(flat("Phase 1 verified and accepted"));
      expect(page.problems).toEqual([]);
      // No command notice. The stand-in's unparseable version shows the Agent compatibility panel, which isn't one.
      expect(await page.evaluate(`document.querySelector('.command-notice:not([aria-label="Agent compatibility"])')`)).toBeNull();
    } finally {
      await page.close();
      await server.close();
      writeFileSync(release, "");
      await harness.engine.settled();
      await harness.cleanup();
    }
  });

  it("connects with the page's token and Origin, its controls reach the engine, and the engine's changes reach it without a reload", async () => {
    const harness = await createHarness({ sessions: [] });
    const release = join(harness.sandbox.root, "release");
    writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession().actions] }] }));
    await harness.engine.start({ refinementConfirmed: true });
    await waitFor(() => harness.claudeCalls().length === 1);
    const server = await startLocalServer({ engine: harness.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: harness.engine.record.token });
    const page = await chrome.open(server.address, { timeZone: TIME_ZONE });
    try {
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln")`);
      await page.waitFor(`document.body.innerText.includes("Implementing phase 1")`);
      // The person's click reaches the engine through the real API, with the page's own token and Origin.
      await page.evaluate(`document.querySelector('input[type="checkbox"]').click()`);
      await waitFor(() => harness.engine.record.settings.keepAwake === false);
      await page.waitFor(`document.body.innerText.includes("to sleep.\\nOff")`);
      // A change the engine makes reaches the open page.
      await harness.engine.changeSettings({ keepAwake: true });
      await page.waitFor(`document.querySelector('input[type="checkbox"]').checked === true`);
      expect(page.problems).toEqual([]);
      // Closing the browser mid-phase has no effect on Kiln: the phase still lands (AC-KEEP-01).
      await page.close();
      writeFileSync(release, "");
      await harness.engine.settled();
      expect(harness.engine.record.phases["1"]?.doneAt).toBeDefined();
    } finally {
      await page.close().catch(() => undefined);
      await server.close();
      writeFileSync(release, "");
      await harness.engine.settled();
      await harness.cleanup();
    }
  });
});

describe("the question before deliverable review is skipped, in a real browser against Kiln's engine (Kiln Optional Implementation Steps AC-STEPS-04)", () => {
  it("asks on unticking Deliverable review and saves only on Skip it; Keep it on or another step closes it; ticking it again saves at once", async () => {
    const harness = await createHarness({ sessions: [] });
    const server = await startLocalServer({ engine: harness.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: harness.engine.record.token });
    const page = await chrome.open(server.address, { timeZone: TIME_ZONE });
    const box = (key: string) => `document.querySelector("#step-${key}")`;
    const asking = `document.querySelector('fieldset.steps-settings [role="alertdialog"]') !== null`;
    const off = () => harness.engine.record.settings.stepsOff ?? [];
    try {
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln") && ${box("deliverableReview")} && !${box("deliverableReview")}.disabled`);
      expect(await page.evaluate<boolean>(asking)).toBe(false);

      // Unticking asks in place, the box stays ticked, and nothing is saved.
      await page.evaluate(`${box("deliverableReview")}.click()`);
      await page.waitFor(asking);
      expect(flat(await page.evaluate<string>(`document.querySelector('fieldset.steps-settings [role="alertdialog"]').innerText`))).toBe(flat("Skip deliverable review?\nIt is the only check inside a phase that the build does what the requirements ask. Without it, a missed criterion is first caught by the delivery audit after the last phase, and repairing it then takes another phase.\nSkip it\nKeep it on"));
      expect(await page.evaluate<boolean>(`${box("deliverableReview")}.checked`)).toBe(true);
      expect(off()).toEqual([]);

      // Keep it on closes the question and leaves deliverable review on.
      await click(page, "Keep it on");
      await page.waitFor(`!(${asking})`);
      expect(await page.evaluate<boolean>(`${box("deliverableReview")}.checked`)).toBe(true);
      expect(off()).toEqual([]);

      // Changing another step while it asks closes it, saving only that step.
      await page.evaluate(`${box("deliverableReview")}.click()`);
      await page.waitFor(asking);
      await page.evaluate(`${box("testHardening")}.click()`);
      await waitFor(() => off().includes("test_hardening"));
      await page.waitFor(`!(${asking}) && ${box("testHardening")}.checked === false`);
      expect(off()).toEqual(["test_hardening"]);
      expect(await page.evaluate<boolean>(`${box("deliverableReview")}.checked`)).toBe(true);

      // Skip it turns deliverable review off.
      await page.evaluate(`${box("deliverableReview")}.click()`);
      await page.waitFor(asking);
      await click(page, "Skip it");
      await waitFor(() => off().includes("deliverable_review"));
      await page.waitFor(`!(${asking}) && ${box("deliverableReview")}.checked === false`);
      expect([...off()].sort()).toEqual(["deliverable_review", "test_hardening"]);

      // Ticking it again takes effect at once, with no question.
      await page.evaluate(`${box("deliverableReview")}.click()`);
      await waitFor(() => !off().includes("deliverable_review"));
      expect(await page.evaluate<boolean>(asking)).toBe(false);
      expect(off()).toEqual(["test_hardening"]);
      expect(page.problems).toEqual([]);
    } finally {
      await page.close();
      await server.close();
      await harness.cleanup();
    }
  });
});

describe("a loop limit of 0 set on the page, in a real browser against Kiln's engine (Kiln Optional Implementation Steps AC-ZERO-01, AC-ZERO-03)", () => {
  it("saves 0 typed on Documents found and in a run's settings at once, asking nothing, and says the audit is skipped", async () => {
    const harness = await createHarness({ sessions: [] });
    const release = join(harness.sandbox.root, "release");
    writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession().actions] }] }));
    const server = await startLocalServer({ engine: harness.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: harness.engine.record.token });
    const page = await chrome.open(server.address, { timeZone: TIME_ZONE });
    const type = (field: string, value: string) => page.evaluate(`(() => { const box = document.querySelector("#loops-${field}"); box.value = ${JSON.stringify(value)}; box.dispatchEvent(new Event("input", { bubbles: true })); box.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
    const questions = `document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]').length`;
    const loops = () => harness.engine.record.settings.auditLoops;
    try {
      // Documents found, before Start.
      await page.waitFor(`document.body.innerText.includes("Connected to Kiln") && document.querySelector("#loops-deliveryLimit") && !document.querySelector("#loops-deliveryLimit").disabled`);
      await type("deliveryLimit", "0");
      await waitFor(() => loops()?.deliveryLimit === 0);
      expect(await page.evaluate<number>(questions)).toBe(0);
      await page.waitFor(`document.querySelector("fieldset.loops").innerText.includes("At 0 the delivery audit is skipped")`);
      expect(loops()).toEqual({ deliveryLimit: 0, testLimit: 4 });

      // The run's settings, while phase 1 works and no test audit has run.
      await harness.engine.start({ refinementConfirmed: true });
      await waitFor(() => harness.claudeCalls().length === 1);
      // The page sends the status token of the last snapshot it saw, and Kiln refuses a change made
      // against an older one. The token moves while the phase's session comes up (which controls
      // are offered depends on the computer), so wait until the settings control is offered and
      // the token has held still for a second, as a person sees the page settle before typing.
      let token = "";
      let since = Date.now();
      await waitFor(() => {
        const view = harness.engine.controlView();
        if (view.token !== token) { token = view.token; since = Date.now(); }
        return view.controls.find(control => control.name === "settings")?.available === true && Date.now() - since >= 1000;
      });
      await page.waitFor(`document.body.innerText.includes("Implementing phase 1") && document.querySelector("#loops-testLimit") && !document.querySelector("#loops-testLimit").disabled`);
      await type("testLimit", "0");
      await waitFor(() => loops()?.testLimit === 0);
      expect(await page.evaluate<number>(questions)).toBe(0);
      expect(loops()).toEqual({ deliveryLimit: 0, testLimit: 0 });
      await page.waitFor(`document.querySelector("fieldset.loops").innerText.includes("the test audit is skipped")`);
      expect(page.problems).toEqual([]);
    } finally {
      await page.close();
      await server.close();
      writeFileSync(release, "");
      await harness.engine.settled();
      await harness.cleanup();
    }
  });
});

describe("follow-up progress in a real browser", () => {
  it("keeps Push history separate from Follow-up and shows running and waiting in both views", async () => {
    const snapshot = runningSnapshot();
    snapshot.current!.followUp = true;
    snapshot.current!.steps = snapshot.current!.steps.map(step => ({ ...step, state: step.name === "Push" ? "observed" : "finished" }));
    snapshot.current!.seenInSession = { text: "git push seen", at: "2026-10-17T06:28:00Z" };
    snapshot.phases.find(row => row.id === "2b")!.timing = { runningMs: 111 * 60_000, waitingMs: 532 * 60_000, asOf: new Date(RUNNING_NOW).toISOString(), advancing: "running" };
    for (const path of ["", "/phase/2b"]) {
      const { server, page } = await openScreen(snapshot, path);
      try {
        await page.waitFor(`document.body.innerText.includes("Follow-up")`);
        expect(await words(page)).toContain(flat("1h 51m running · 8h 52m waiting"));
        expect(await words(page)).not.toContain(flat("Codex activity"));
        expect(await page.evaluate<number>(`document.querySelectorAll('li.current').length`)).toBe(path ? 0 : 1);
        expect(page.problems).toEqual([]);
        const folder = process.env.KILN_SCREENSHOTS;
        if (folder) {
          mkdirSync(folder, { recursive: true });
          writeFileSync(join(folder, `follow-up-${path ? "detail" : "running"}.png`), await page.screenshot());
        }
      } finally {
        await page.close();
        await server.close();
      }
    }
  });
});

describe("the progress screen's layout (AC-WATCH-01, AC-WATCH-03)", () => {
  it("lists every phase at one level, a split phase's children included, under a current-phase panel as wide as the page's content", async () => {
    const { server, page } = await openScreen(runningSnapshot());
    try {
      await page.waitFor(`document.querySelector("[data-phase='2b']")`);
      const rows = await page.evaluate<[string, number][]>(`[...document.querySelectorAll("[data-phase]")].map((row) => [row.dataset.phase, Math.round(row.getBoundingClientRect().left)])`);
      expect(rows.map(([id]) => id)).toEqual(["1", "2", "2a", "2b", "3", "4"]);
      expect(new Set(rows.map(([, left]) => left)).size).toBe(1);
      const widths = await page.evaluate<{ now: number; content: number; nowBottom: number; planTop: number }>(`(() => {
        const main = document.querySelector("main");
        const style = getComputedStyle(main);
        const now = document.querySelector("section.now").getBoundingClientRect();
        return { now: Math.round(now.width), content: Math.round(main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)), nowBottom: now.bottom, planTop: document.querySelector("section.plan").getBoundingClientRect().top };
      })()`);
      expect(widths.now).toBe(widths.content);
      expect(widths.nowBottom).toBeLessThanOrEqual(widths.planTop);
    } finally {
      await page.close();
      await server.close();
    }
  });
});

describe("the look, beyond the progress screen (AC-LOOK-04)", () => {
  it("draws the dark theme, an error in amber, and a subagent's label in the tool's grey", async () => {
    const found = await openScreen(documentsFoundSnapshot({ settings: { fieldErrors: { featureBranch: "That branch already exists." } } }));
    try {
      await found.page.waitFor(`document.body.innerText.includes("That branch already exists.")`);
      const style = (selector: string, property: string) => found.page.evaluate<string>(`getComputedStyle(document.querySelector(${JSON.stringify(selector)}))[${JSON.stringify(property)}]`);
      expect(await style("body", "backgroundColor")).toBe("rgb(18, 17, 14)");
      expect(await found.page.evaluate<string>(`getComputedStyle([...document.querySelectorAll(".message")].find((m) => m.textContent.includes("That branch already exists."))).color`)).toBe(AMBER);
    } finally {
      await found.page.close();
      await found.server.close();
    }
    const lines = [...PHASE_DETAIL_LINES, { line: PHASE_DETAIL_LINES.length + 1, at: "2026-10-17T15:46:59Z", source: "subagent" as const, text: "Reading the store-credit tests." }];
    const detail = await openScreen(runningSnapshot(), "/phase/2b", RUNNING_NOW, lines);
    try {
      await detail.page.waitFor(`document.body.innerText.includes("Reading the store-credit tests.")`);
      const colors = await detail.page.evaluate<string[]>(`[getComputedStyle([...document.querySelectorAll('.output .origin')].find(e => e.textContent.includes('subagent'))).color, getComputedStyle(document.querySelector('.output .call .glyph')).color]`);
      expect(colors).toEqual(["rgb(140, 133, 119)", "rgb(140, 133, 119)"]);
    } finally {
      await detail.page.close();
      await detail.server.close();
    }
  });
});


describe("optional Claude five-hour meter in a real browser", () => {
  it("keeps weekly usage visible and shows N/A without a five-hour meter", async () => {
    const snapshot = runningSnapshot();
    inUse(snapshot).account!.limits = inUse(snapshot).account!.limits.filter(row => row.kind !== "session");
    inUse(snapshot).account!.limitsObservedAt = inUse(snapshot).account!.updatedAt;
    // The Accounts card's entry for that reading: a Claude reading with no 5-hour row gets one Not reported (technical design, Limit names).
    const entry = snapshot.accounts.entries[0]!;
    entry.limits = [{ label: "5-hour", state: "not_reported", near: false }, ...entry.limits.filter(limit => limit.label !== "5-hour")];
    delete entry.next;
    const { server, page } = await openScreen(snapshot);
    try {
      await page.waitFor(`document.querySelector('[data-accounts] [data-limit="5-hour"][data-state="not_reported"]')?.innerText.includes("Not reported")`);
      expect(await page.evaluate<string>(`document.querySelector("[data-accounts]").innerText`)).toContain("Weekly");
      expect(await page.evaluate<string[]>(`[...document.querySelectorAll('[data-accounts] [role="meter"]')].map(meter => meter.getAttribute("aria-label"))`)).toEqual(["Weekly used", "Weekly · Fable used"]);
      expect(page.problems).toEqual([]);
      const folder = process.env.KILN_SCREENSHOTS;
      if (folder) {
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "claude-five-hour-not-reported.png"), await page.screenshot());
      }
    } finally {
      await page.close();
      await server.close();
    }
  });
});
