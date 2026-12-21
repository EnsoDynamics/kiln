// A home line's track and details in headless Chrome (Kiln Home Next Step AC-NEXT-01, AC-PATH-01, AC-PATH-04, AC-PATH-05, AC-PATH-06,
// AC-PATH-08, AC-LINE-02, AC-LINE-03): each piece's tip by pointer and by keyboard focus, closed by
// Escape; tracks aligned at a wide and a narrow window with nothing running off the page; a Needs you
// line drawn as a panel; and a refresh of the list that keeps the focused piece, its tip and an opened
// line's facts. The built view, served as the home process serves it, with a fixture home list.

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { HomeList } from "./home.js";
import type { HomeItem } from "./scan.js";
import { TURNED_OFF } from "./audits.js";
import { buildTrack, type TrackInput } from "./track.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { METHOD_STAGES, phases } from "../test-support/home-track.js";
import { runningSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
let server: ViewFixtureServer | undefined;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await server?.close(); server = undefined; });

const SINCE = new Date(Date.now() - 12 * 60_000).toISOString();
const audits = { delivery: { status: "to_come" }, test: { status: "to_come" } } as const;
const track = (change: Partial<TrackInput>) => buildTrack({ stages: METHOD_STAGES, source: { done: true }, requirements: { finished: true }, build: { kind: "placeholder" }, audits, merge: "Merge into develop", ...change });
const line = (title: string, change: Partial<HomeItem>): HomeItem => ({ id: `acme-shop:${title}`, repository: "acme-shop", checkout: "/x/acme-shop", title, path: `docs/prds/${title}`, where: `docs/prds/${title}/`, group: "idle",
  canSetAside: false, canPutBack: false, alsoChanges: [], button: "open", summary: `${title} for the shop's customers.`, branch: { name: `feature/${title.toLowerCase()}`, marks: ["not_merged"] }, lastChanged: SINCE, ...change });

/** A home with a line ready to merge, one building phase `on` of seven with its test audit turned off, and one in its requirements. */
function home(on = 3): HomeList {
  const merge = line("Labels", { group: "needsYou", state: { kind: "ready_to_merge", words: "Ready to merge" },
    nextStep: { state: "known", lead: "Needs you", title: "Merge feature/labels into develop", detail: "All 2 phases are built and both audits are done." },
    track: track({ build: { kind: "phases", leaves: phases(2, 2) }, audits: { delivery: { status: "done" }, test: { status: "done" } }, merge: "Merge feature/labels into develop", next: { at: "merge", status: "needs_you" } }) });
  const working = line("Returns", { group: "workingNow", moving: true, state: { kind: "working", words: `Implementing phase ${on}`, since: SINCE },
    nextStep: { state: "known", lead: "Running now", skill: "implement-from-requirements", title: `Phase ${on}` },
    track: track({ build: { kind: "phases", leaves: phases(7, on - 1) }, audits: { delivery: { status: "to_come" }, test: { status: "skipped", reason: TURNED_OFF } }, next: { at: { phase: String(on) }, status: "running_now" } }) });
  const idle = line("Invoices", { state: { kind: "not_running", words: "Not running" }, nextStep: { state: "known", lead: "Next session runs", skill: "technical-design-writing-standards", title: "Write the technical design" },
    track: track({ requirements: { finished: false, done: 2 }, next: { at: { requirement: 2 }, status: "next" } }) });
  return {
    scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", repositories: ["acme-shop"], nothingFound: [] },
    plan: { status: "read" }, counts: { needsYou: 1, working: 1 }, fetch: { state: "idle", unreachable: [] }, exit: { state: "open", token: "t1", stops: [], keepsRunning: [] },
    needsYou: [merge], workingNow: [working], idle: [idle], ready: [], notReady: [], finished: [], setAside: [],
  };
}

const piece = (title: string, step: string) => `li[data-item="acme-shop:${title}"] [data-step="${step}"]`;
// The tip's words as written; its status is shown in capitals by its style.
const tipOf = (title: string, step: string) => `(() => { const tip = document.querySelector('${piece(title, step)}').parentElement.querySelector('[role="tooltip"]'); return tip ? [...tip.children].map(part => part.textContent.trim()).join(" ") : null; })()`;

// Catches a piece whose tip opens only by pointer, never closes, or says something other than its step and status.
it("opens each piece's tip by pointer and by keyboard focus, says the step, skill and status, and closes it with Escape (AC-NEXT-01, AC-NEXT-04, AC-PATH-04, AC-PATH-05, AC-PATH-08, AC-LINE-03)", async () => {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home() });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  try {
    await page.waitFor(`!!document.querySelector('${piece("Returns", "phase:3")}')`, 15_000);
    // Pointer: the phase a working line is on says the line's lead, in green.
    await page.pointAt(piece("Returns", "phase:3"));
    await page.waitFor(`${tipOf("Returns", "phase:3")} !== null`);
    expect(await page.evaluate<string>(tipOf("Returns", "phase:3"))).toBe("Running now Phase 3: P3 (3 of 7) implement-from-requirements");
    const green = await page.evaluate<string>(`getComputedStyle(document.querySelector('${piece("Returns", "phase:3")}').parentElement.querySelector(".tip-status")).color`);
    expect(await page.evaluate<string>(`getComputedStyle(document.querySelector('${piece("Returns", "phase:3")} .shape')).boxShadow`)).toContain(green);
    expect(await page.evaluate<string>(`getComputedStyle(document.querySelector('${piece("Invoices", "requirement:technical-design-writing-standards#1")} .shape')).boxShadow`)).not.toContain(green);
    await page.pointAt(undefined);
    await page.waitFor(`${tipOf("Returns", "phase:3")} === null`);
    // Keyboard: every piece is a button in the tab order; focus opens the tip, Escape closes it.
    expect(await page.evaluate<boolean>(`[...document.querySelectorAll("[data-track] [data-step]")].every(el => el.tagName === "BUTTON" && el.tabIndex === 0)`)).toBe(true);
    await page.evaluate(`document.querySelector('${piece("Labels", "merge")}').focus()`);
    await page.waitFor(`${tipOf("Labels", "merge")} !== null`);
    expect(await page.evaluate<string>(tipOf("Labels", "merge"))).toBe("Needs you Merge feature/labels into develop");
    await page.evaluate(`document.querySelector('${piece("Labels", "merge")}').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    await page.waitFor(`${tipOf("Labels", "merge")} === null`);
    // A step to come, a done one and the idle line's next one, each in its own words, the next in red.
    await page.evaluate(`document.querySelector('${piece("Invoices", "requirement:technical-design-writing-standards#1")}').focus()`);
    expect(await page.evaluate<string>(tipOf("Invoices", "requirement:technical-design-writing-standards#1"))).toBe("Next Write the technical design technical-design-writing-standards");
    await page.evaluate(`document.querySelector('${piece("Invoices", "requirement:prd-writing-standards#1")}').focus()`);
    expect(await page.evaluate<string>(tipOf("Invoices", "requirement:prd-writing-standards#1"))).toBe("Done Write the PRD prd-writing-standards");
    await page.evaluate(`document.querySelector('${piece("Invoices", "test_audit")}').focus()`);
    expect(await page.evaluate<string>(tipOf("Invoices", "test_audit"))).toBe("To come Test audit of the whole PRD test-audit");
    // Done, next and to come never look alike: filled, a hollow outline, faint (AC-PATH-04).
    const look = (title: string, step: string) => page.evaluate<{ background: string; outline: string }>(`(() => { const shape = getComputedStyle(document.querySelector('${piece(title, step)} .shape')); return { background: shape.backgroundColor, outline: shape.boxShadow }; })()`);
    const [done, next, toCome] = await Promise.all([look("Invoices", "requirement:prd-writing-standards#1"), look("Invoices", "requirement:technical-design-writing-standards#1"), look("Invoices", "test_audit")]);
    expect(new Set([JSON.stringify(done), JSON.stringify(next), JSON.stringify(toCome)]).size).toBe(3);
    expect(next).toMatchObject({ background: "rgba(0, 0, 0, 0)", outline: expect.stringContaining("inset") });
    // Done is filled, with no outline; the next step's outline is Kiln's red; a step to come is faint, with no outline.
    const alpha = (colour: string) => { const parts = colour.match(/[\d.]+/g)!.map(Number); return parts.length > 3 ? parts[3]! : 1; };
    const red = await page.evaluate<string>(`(() => { const probe = document.createElement("span"); probe.style.color = "var(--red)"; document.body.append(probe); const colour = getComputedStyle(probe).color; probe.remove(); return colour; })()`);
    expect(alpha(done.background)).toBe(1);
    expect(done.outline).toBe("none");
    expect(next.outline).toContain(red);
    expect(alpha(toCome.background)).toBeLessThan(0.3);
    expect(toCome.outline).toBe("none");
    // On a line Kiln is working, the step it is on is hollow and outlined in green instead.
    const greenVar = await page.evaluate<string>(`(() => { const probe = document.createElement("span"); probe.style.color = "var(--green)"; document.body.append(probe); const colour = getComputedStyle(probe).color; probe.remove(); return colour; })()`);
    expect(await look("Returns", "phase:3")).toEqual({ background: "rgba(0, 0, 0, 0)", outline: expect.stringContaining(greenVar) });
    // Its bar does not move: no animation on the step or its piece (AC-NEXT-04).
    expect(await page.evaluate<string[]>(`[...document.querySelector('${piece("Returns", "phase:3")}').parentElement.querySelectorAll("*")].concat(document.querySelector('${piece("Returns", "phase:3")}').parentElement).map(el => getComputedStyle(el).animationName)`)).toSatisfy((names: string[]) => names.every(name => name === "none"));
    // The Needs you line's Merge mark, its next step, is hollow and red too.
    expect(await look("Labels", "merge")).toEqual({ background: "rgba(0, 0, 0, 0)", outline: expect.stringContaining(red) });
    // A test audit turned off is drawn like a step to come, never done, and its tip says Skipped and why (AC-PATH-05).
    expect(await look("Returns", "test_audit")).toEqual(toCome);
    await page.evaluate(`document.querySelector('${piece("Returns", "test_audit")}').focus()`);
    expect(await page.evaluate<string>(tipOf("Returns", "test_audit"))).toBe("Skipped Test audit of the whole PRD test-audit Turned off in this PRD's settings.");
    await page.evaluate(`document.activeElement.blur()`);
    await page.waitFor(`!document.querySelector("[data-track] [role='tooltip']")`);
    // No key and no tick: each track reads only its seven stage names, with no icon and no pseudo-element content but an end name's hidden bold copy.
    const tracks = await page.evaluate<{ text: string[]; names: string[]; media: number; extra: number }[]>(`[...document.querySelectorAll("[data-track]")].map(track => ({
      text: track.innerText.split("\\n").map(part => part.trim()).filter(Boolean),
      names: [...track.querySelectorAll(".name")].map(name => name.textContent.trim()),
      media: track.querySelectorAll("svg, img, i, canvas").length,
      extra: [...track.querySelectorAll("*")].flatMap(el => ["::before", "::after"].map(at => ({ el, style: getComputedStyle(el, at) })))
        .filter(({ el, style }) => !["none", "normal"].includes(style.content) && !(el.hasAttribute("data-name") && style.visibility === "hidden")).length }))`);
    expect(tracks).toHaveLength(3);
    for (const one of tracks) {
      expect(one.names.map(name => name.split(" · ")[0])).toEqual(["Source material", "PRD", "Technical design", "Review & plan", "Build", "Audits", "Merge"]);
      expect(one.text).toEqual(one.names);
      expect(one).toMatchObject({ media: 0, extra: 0 });
    }
    // The stage the next step is in has its name in bold.
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll('li[data-item="acme-shop:Invoices"] .name')].filter(name => Number(getComputedStyle(name).fontWeight) >= 600).map(name => name.innerText)`)).toEqual(["Technical design"]);
    // A Needs you line is a tinted, outlined panel with its lead filled and its Open solid (AC-LINE-03).
    const panel = await page.evaluate<{ background: string; shadow: string; lead: string; open: string }>(`(() => { const row = document.querySelector('li[data-item="acme-shop:Labels"]');
      return { background: getComputedStyle(row).backgroundColor, shadow: getComputedStyle(row).boxShadow, lead: getComputedStyle(row.querySelector(".lead")).backgroundColor, open: getComputedStyle(row.querySelector("[data-open]")).backgroundColor }; })()`);
    expect(panel.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(panel.shadow).toContain("inset");
    expect(panel.lead).not.toBe("rgba(0, 0, 0, 0)");
    expect(panel.open).not.toBe("rgba(0, 0, 0, 0)");
    // Its state is filled, and its action is in larger bold words than another line's step.
    const text = (title: string, part: string) => page.evaluate<{ background: string; weight: number; size: number; colour: string }>(`(() => { const style = getComputedStyle(document.querySelector('li[data-item="acme-shop:${title}"] ${part}'));
      return { background: style.backgroundColor, weight: Number(style.fontWeight), size: parseFloat(style.fontSize), colour: style.color }; })()`);
    expect((await text("Labels", "[data-state] .pill")).background).not.toBe("rgba(0, 0, 0, 0)");
    const [action, otherStep] = await Promise.all([text("Labels", ".next .words"), text("Invoices", ".next .words")]);
    expect(action.weight).toBeGreaterThanOrEqual(600);
    expect(action.size).toBeGreaterThan(otherStep.size);
    // A Next session runs line leads with its skill, and its plain words beside it are quieter: dimmer and no larger (AC-NEXT-01).
    const skill = await text("Invoices", ".next [data-skill]");
    expect(otherStep.colour).not.toBe(skill.colour);
    expect(otherStep.size).toBeLessThanOrEqual(skill.size);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); }
}, 60_000);

// Catches tracks that don't line up between lines, a Build bar that grows with its phases, a bold end name that moves a line's bars,
// and a track running off a narrow window.
it("aligns every line's track and keeps the bars' proportions at a wide and a narrow window, with nothing running off the page and Source material and Merge as small end marks (AC-PATH-01, AC-PATH-06)", async () => {
  const list = home();
  // A line whose Source material mark is next, and one whose Merge mark is: each end's name is bold.
  list.idle.push(line("Notes", { state: { kind: "not_running", words: "Not running" }, nextStep: { state: "known", lead: "Next session runs", skill: "requirements-intake", title: "Bring in the source material" },
    track: track({ source: { done: false, skill: "requirements-intake" }, requirements: { finished: false, done: 0 }, next: { at: "source", status: "next" } }) }));
  list.idle.push(line("Refunds", { state: { kind: "not_running", words: "Not running" }, nextStep: { state: "known", lead: "Next step", title: "Merge feature/refunds into develop" },
    track: track({ build: { kind: "phases", leaves: phases(2, 2) }, audits: { delivery: { status: "done" }, test: { status: "done" } }, next: { at: "merge", status: "next" } }) }));
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list });
  for (const width of [1440, 720]) {
    const page = await chrome.open(`${new URL(server.address).origin}/home`, { width, height: 900 });
    try {
      await page.waitFor(`document.querySelectorAll("[data-track]").length === 5`, 15_000);
      const bars = await page.evaluate<Record<string, { left: number; width: number }>[]>(`[...document.querySelectorAll("[data-track]")].map(track => Object.fromEntries([...track.querySelectorAll("[data-stage]")].map(stage => { const box = stage.getBoundingClientRect(); return [stage.dataset.stage, { left: Math.round(box.left), width: box.width }]; })))`);
      // Build is as wide on a line of seven phases as on one still in its requirements, and every stage starts at the same place;
      // the Needs you panel, inset by its padding, keeps the same proportions.
      const [panel, returns, invoices, notes, refunds] = bars as [typeof bars[0], typeof bars[0], typeof bars[0], typeof bars[0], typeof bars[0]];
      expect(await page.evaluate<string[]>(`[...document.querySelectorAll('li[data-item="acme-shop:Notes"] .name.now, li[data-item="acme-shop:Refunds"] .name.now')].map(name => name.textContent.trim())`)).toEqual(["Source material", "Merge"]);
      // Within a pixel: a stage placed at 665.5 on one line and 665.49 on another rounds to different whole pixels.
      for (const other of [invoices, notes, refunds]) for (const [stage, box] of Object.entries(returns)) {
        expect(Math.abs(box.left - other[stage]!.left), `${width}px ${stage} left`).toBeLessThanOrEqual(1);
        expect(Math.abs(box.width - other[stage]!.width), `${width}px ${stage} width`).toBeLessThanOrEqual(1);
      }
      for (const [stage, box] of Object.entries(panel)) expect(box.width / panel.prd!.width, `${width}px panel ${stage}`).toBeCloseTo(returns[stage]!.width / returns.prd!.width, 2);
      const prd = bars[0]!.prd!.width;
      const shares = { prd: 4, design: 5, review_plan: 2.4, build: 8, audits: 3 };
      expect(Object.keys(bars[0]!)).toEqual(Object.keys(shares));
      for (const [stage, share] of Object.entries(shares)) expect(bars[0]![stage]!.width / prd, `${width}px ${stage}`).toBeCloseTo(share / 4, 2);
      expect(await page.evaluate<boolean>(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
      // Source material and Merge are small marks at the track's two ends, left of the PRD bar and right of the Audits bar (AC-PATH-01).
      type Box = { left: number; right: number; width: number; height: number };
      const ends = await page.evaluate<{ source: Box; merge: Box; prd: Box; audits: Box }[]>(`[...document.querySelectorAll("[data-track]")].map(track => ({
        source: track.querySelector('[data-step="source"] .shape').getBoundingClientRect().toJSON(), merge: track.querySelector('[data-step="merge"] .shape').getBoundingClientRect().toJSON(),
        prd: track.querySelector('[data-stage="prd"]').getBoundingClientRect().toJSON(), audits: track.querySelector('[data-stage="audits"]').getBoundingClientRect().toJSON() }))`);
      for (const one of ends) {
        for (const mark of [one.source, one.merge]) expect(Math.max(mark.width, mark.height), `${width}px end mark`).toBeLessThanOrEqual(12);
        expect(one.source.right).toBeLessThan(one.prd.left);
        expect(one.merge.left).toBeGreaterThan(one.audits.right);
      }
      // A line's facts, shown without More, are within the window too (Kiln Home Find Your Work AC-FACTS-01).
      expect(await page.evaluate<number>(`document.querySelectorAll('li[data-item="acme-shop:Invoices"] [data-fact]').length`)).toBe(3);
    } finally { await page.close(); }
  }
}, 60_000);

// Catches a refresh of the list that closes a line's opened summary, drops keyboard focus from a piece, or shows a stale step.
it("keeps the focused piece, its tip and an opened line's summary and facts when the list refreshes (AC-PATH-08, AC-LINE-02; Kiln Home Find Your Work AC-FACTS-01, AC-FACTS-02)", async () => {
  // A summary long enough to be cut, so the line has More (Kiln Home Find Your Work AC-FACTS-02).
  const withLongSummary = (list: HomeList) => { list.idle[0]!.summary = "Invoices for the shop's customers, sent by email with each order and kept in their account. ".repeat(4).trim(); return list; };
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: withLongSummary(home(3)) });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  const opened = `document.querySelector('li[data-item="acme-shop:Invoices"] button.more')?.innerText === "Less"`;
  try {
    await page.waitFor(`!!document.querySelector('li[data-item="acme-shop:Invoices"] button.more')`, 15_000);
    await page.click('li[data-item="acme-shop:Invoices"] button.more');
    await page.waitFor(opened);
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll('li[data-item="acme-shop:Invoices"] [data-fact]')].map(fact => fact.dataset.fact)`)).toEqual(["branch", "documents", "last-changed"]);
    await page.evaluate(`document.querySelector('${piece("Returns", "phase:5")}').focus()`);
    await page.waitFor(`${tipOf("Returns", "phase:5")} !== null`);
    expect(await page.evaluate<string>(tipOf("Returns", "phase:5"))).toBe("To come Phase 5: P5 (5 of 7) implement-from-requirements");
    // The run moves on to phase 5: the list is pushed again.
    server.send("home", withLongSummary(home(5)));
    await page.waitFor(`document.querySelector('${piece("Returns", "phase:5")}').dataset.status === "running_now"`);
    expect(await page.evaluate<string | undefined>(`document.activeElement?.dataset.step`)).toBe("phase:5");
    expect(await page.evaluate<string>(tipOf("Returns", "phase:5"))).toBe("Running now Phase 5: P5 (5 of 7) implement-from-requirements");
    expect(await page.evaluate<boolean>(opened)).toBe(true);
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll('li[data-item="acme-shop:Invoices"] [data-fact]')].map(fact => fact.dataset.fact)`)).toEqual(["branch", "documents", "last-changed"]);
    expect(await page.evaluate<string>(`document.querySelector('li[data-item="acme-shop:Returns"] [data-stage="build"] .name').innerText`)).toBe("Build · 4 of 7 phases");
  } finally { await page.close(); }
}, 60_000);
