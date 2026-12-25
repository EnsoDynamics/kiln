// The cards of the work in progress and a session's page in a real browser (Kiln Follow Your Run UI
// AC-NOW-02, AC-NOW-03, AC-PAUSE-01 to 03, AC-SESSION-01, AC-SESSION-02, AC-MESSAGE-01, AC-SAME-03):
// what fits on the screen without scrolling, and what a press does. What each card says is proved in
// work-cards.test.ts, and what each state draws in the screen tests.
//
// Set KILN_SCREENSHOTS=<folder> to also write each page as a PNG, for looking at it by eye.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { CUT_WORDS } from "../test-support/cut-words.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { requirements, stages } from "../test-support/run-states.js";
import { completeSnapshot, needsYouCrashedSnapshot, needsYouMessageSnapshot, PHASE_DETAIL_LINES, RUNNING_NOW } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";
import { atWork, pausedWork, targetOf } from "../test-support/work-in-progress.js";

let chrome: HeadlessChrome;
const servers: ViewFixtureServer[] = [];
const pages: BrowserPage[] = [];
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await Promise.all(pages.splice(0).map(page => page.close())); await Promise.all(servers.splice(0).map(server => server.close())); });

const serve = async (work: ReturnType<typeof atWork>, more: Partial<Parameters<typeof serveViewFixture>[0]> = {}) => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", ...work, output: PHASE_DETAIL_LINES, ...more });
  servers.push(server);
  return server;
};
const open = async (address: string, [width, height]: readonly number[] = [1280, 900]) => {
  const page = await chrome.open(address, { width: width!, height: height!, clock: RUNNING_NOW, timeZone: "America/New_York", reducedMotion: true });
  pages.push(page);
  await page.waitFor(`document.querySelector("main h1, main h2")`, 30_000);
  return page;
};
const shot = async (page: BrowserPage, name: string) => {
  const folder = process.env.KILN_SCREENSHOTS;
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.png`), await page.screenshot());
};
/** What of `selectors` ends below the screen, by its selector, without scrolling. */
const below = (...selectors: string[]) => `(() => { const out = []; for (const one of ${JSON.stringify(selectors)}) { const found = [...document.querySelectorAll(one)]; if (!found.length) out.push(one + " is missing"); for (const at of found) if (at.getBoundingClientRect().bottom > innerHeight) out.push(one + " ends at " + Math.round(at.getBoundingClientRect().bottom)); } return out; })()`;

describe("what the run page shows without scrolling (AC-NOW-03)", () => {
  it.each([["one", ["3"]], ["two", ["3", "4"]]] as const)("%s in progress", async (name, ids) => {
    const server = await serve(atWork([...ids]));
    for (const size of [[1280, 900], [1050, 1120]] as const) {
      const page = await open(server.address, size);
      await shot(page, `${name}-${size[0]}`);
      expect(await page.evaluate(below("[data-journey]", "[data-tag=in_use] .limits", "[data-work-card] [data-said]"))).toEqual([]);
    }
  });
});

describe("two phases at once in the states that take the most room (AC-NOW-03)", () => {
  const FULL = "The reviewer found one gap in the refunds, and I am closing it before the tests run again. ".repeat(6);
  // What an update of Claude Code past the versions Kiln knows puts on every page.
  const COMPATIBILITY = ["Message Claude unavailable with Claude Code 2.1.301: its answer to a message named no session"];
  type Change = Parameters<typeof atWork>[1];
  const titled = (title: string): Change => (entry, snapshot) => { for (const row of [...snapshot.phases, ...snapshot.activities ?? []]) if (row.id === entry.phaseId) row.title = title; };
  it.each<[string, Change, ((work: ReturnType<typeof atWork>) => void)?]>([
    ["full messages", undefined],
    ["titles of two lines", titled("Refunds to the original card and to store credit")],
    ["titles of three lines", titled("Refunds to the original card and to store credit, with the carrier’s label fee and duties left out of each")],
    ["Codex, which only observes the steps", entry => { entry.current!.model = "GPT Astra 1"; entry.current!.steps.forEach(step => { step.state = "observed"; }); }, work => { for (const one of Object.values(work.facts.work!)) one.agentId = "codex"; }],
    ["a long model name", entry => { entry.current!.model = "Gemini 4 Neon"; entry.current!.effort = "medium"; }, work => { for (const one of Object.values(work.facts.work!)) one.agentId = "antigravity"; }],
    ["a phase added to the plan, with titles of three lines", titled("Refunds to the original card and to store credit, with the carrier’s label fee and duties left out of each"), work => { work.snapshot.continuation = { handback: { acceptedAt: "2026-10-17T15:00:00Z", addedPhaseIds: ["8"], remainingCount: 6 } } as never; }],
    ["Kiln's notice about an agent, with titles of three lines", titled("Refunds to the original card and to store credit, with the carrier’s label fee and duties left out of each"), work => { work.snapshot.compatibility = COMPATIBILITY; }],
  ])("%s", async (name, change, more) => {
    const work = atWork(["3", "4"], change);
    for (const one of Object.values(work.facts.work!)) one.activity!.lastMessage!.text = FULL;
    more?.(work);
    const server = await serve(work);
    for (const size of [[1280, 900], [1050, 1120]] as const) {
      const page = await open(server.address, size);
      await shot(page, `room-${name.replaceAll(/\W+/g, "-")}-${size[0]}`);
      expect(await page.evaluate(below("[data-journey]", "[data-tag=in_use] .limits", "[data-work-card] [data-said]"))).toEqual([]);
      // Titles of three lines are still whole: only what opens when pressed is cut (AC-SAME-03).
      await page.waitFor(`!${CUT_WORDS}.length`, 2_000).catch(() => {});
      expect(await page.evaluate(CUT_WORDS)).toEqual([]);
    }
  });
});

/** What the page's requests asked, without the id each instruction is made with. */
const asked = (server: ViewFixtureServer) => server.commands.map(command => { const at = command.indexOf(" {"); if (at < 0) return command; const { instructionId, ...body } = JSON.parse(command.slice(at + 1)) as Record<string, unknown>; void instructionId; return [command.slice(0, at), body]; });
const until = async (server: ViewFixtureServer, count: number) => { for (let left = 200; server.commands.length < count && left > 0; left--) await new Promise(done => setTimeout(done, 50)); return asked(server); };
const press = (page: BrowserPage, label: string, within = "document") => page.evaluate(`(() => { const found = [...${within}.querySelectorAll("button, a")].find(one => one.textContent.trim() === ${JSON.stringify(label)}); if (!found || found.matches(":disabled")) throw new Error("No ${label} to press"); found.click(); })()`);
const said = (page: BrowserPage, selector: string) => page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, " ").trim() ?? ""`);
const type = (page: BrowserPage, selector: string, text: string) => page.evaluate(`(() => { const box = document.querySelector(${JSON.stringify(selector)}); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const field = (id: string) => `[data-work-card][aria-label^="Phase ${id} "] textarea`;

describe("pausing (AC-PAUSE-01 to AC-PAUSE-03)", () => {
  it.each([
    ["two phases", ["3", "4"], "Every phase stops after the command it is running, usually within seconds. The phases stay open.", "Pause after these phases The whole run. Lets phases 3 and 4 finish and merge back, starts nothing new, then waits.", ["POST /api/live/pause-run", { targets: [targetOf("3"), targetOf("4")] }]],
    ["one phase", ["3"], "Stops after the command it is running, usually within seconds. The phase stays open.", "Pause after this phase Lets the phase finish. Kiln commits, pushes and checks it, then waits.", ["POST /api/live/take-over", { target: targetOf("3") }]],
  ] as const)("opens two choices for %s, says what each does, and acts on one press", async (_name, ids, now, after, request) => {
    const server = await serve(atWork([...ids]));
    const page = await open(server.address);
    await page.click("[data-pause]");
    expect(await said(page, "[data-pause-menu]")).toBe(`Pause now ${now} ${after}`);
    await page.click("[data-pause-choice=now]");
    expect(await until(server, 1)).toEqual([request]);
    await page.waitFor(`!document.querySelector("[data-pause-menu]")`);
    await page.click("[data-pause]");
    await page.click("[data-pause-choice=after]");
    expect((await until(server, 2))[1]).toBe("POST /api/pause");
  });

  it("takes back a later pause and a pause that is stopping each on its own, and offers Pause now beside the later one", async () => {
    const work = atWork(["3", "4"]);
    work.snapshot.pause.pending = true;
    const server = await serve(work);
    const page = await open(server.address);
    expect(await said(page, "[data-pause-band=pending]")).toBe("Kiln pauses when phases 3 and 4 are done. Pause now Keep going instead");
    expect(await page.evaluate(`document.querySelector("[data-pause]")`)).toBeNull();
    const pending = `document.querySelector("[data-pause-band=pending]")`;
    await press(page, "Pause now", pending);
    await until(server, 1);
    const run = { instructionId: "run-1", requestedAt: RUNNING_NOW, phase: "pausing", rows: [{ activityKey: "3", kind: "paused", text: "" }, { activityKey: "4", kind: "pausing", text: "Phase 4 stops after the command it is running." }], cancel: { available: true }, targets: [targetOf("3"), targetOf("4")] };
    server.send("snapshot", { ...work.snapshot, pause: { pending: true, active: false, run } });
    await page.waitFor(`document.querySelector("[data-pause-band=stopping]")`);
    expect(await said(page, "[data-pause-band=stopping]")).toBe("Kiln is pausing. Phase 3 has stopped. Phase 4 stops after the command it is running. Cancel");
    await press(page, "Cancel", `document.querySelector("[data-pause-band=stopping]")`);
    await until(server, 2);
    await page.waitFor(`![...${pending}.querySelectorAll("button")].at(-1).matches(":disabled")`);
    await press(page, "Keep going instead", pending);
    expect(await until(server, 3)).toEqual([["POST /api/live/pause-run", { targets: [targetOf("3"), targetOf("4")] }], ["POST /api/live/cancel-pause-run", { runInstructionId: "run-1", targets: [targetOf("3"), targetOf("4")] }], "DELETE /api/pause"]);
  });

  it("resumes one paused phase with its note, or all of them in one press, naming one that stayed paused", async () => {
    const refused = [{ phase: "4", code: "no_conversation", reason: "Its conversation is gone." }];
    const server = await serve(pausedWork(), { respond: async command => ({ status: 202, body: { ok: true, receipt: command.includes("resume-all") ? { resume_all: { phases: ["3", "4"], released: ["3"], refused } } : {} } }) });
    const page = await open(server.address);
    expect(await said(page, "[data-pause-band=held]")).toBe("Paused by you. Nothing is running, and both conversations are kept. Resume them all");
    // It stands over both cards.
    expect(await page.evaluate(`(() => { const under = document.querySelector("[data-resume-all]").getBoundingClientRect().bottom, cards = [...document.querySelectorAll("[data-work-card]")]; return cards.map(card => card.getBoundingClientRect().top >= under); })()`)).toEqual([true, true]);
    await shot(page, "paused");
    await page.click("[data-resume-all]");
    expect(await until(server, 1)).toEqual([["POST /api/live/resume-all", { pauseInstructionId: "run-1" }]]);
    await page.waitFor(`document.querySelector("[data-pause-band=held] [role=alert]")`);
    expect(await said(page, "[data-pause-band=held] [role=alert]")).toBe("Phase 4: Its conversation is gone.");
    await type(page, "[data-work-card] textarea", "Use the carrier’s sandbox.");
    await press(page, "Resume phase 3");
    const [path, body] = (await until(server, 2))[1] as [string, Record<string, unknown>];
    expect(path).toMatch(/^POST \/api\//);
    expect(JSON.stringify(body)).toContain("Use the carrier’s sandbox.");
    expect(JSON.stringify(body)).toContain("session-3");
  });

  it("resumes a phase that has stopped while the run's pause still waits for the one beside it", async () => {
    const work = pausedWork("3");
    work.snapshot.pause = { pending: false, active: false, run: { instructionId: "run-1", requestedAt: new Date(RUNNING_NOW - 180_000).toISOString(), phase: "pausing", rows: [{ activityKey: "3", kind: "paused", text: "Phase 3 is paused." }, { activityKey: "4", kind: "finishing", text: "Phase 4 finishes its phase first." }], cancel: { available: false }, targets: [targetOf("3")] } } as unknown as Snapshot["pause"];
    const server = await serve(work);
    const page = await open(server.address);
    expect(await said(page, "[data-pause-band=stopping]")).toContain("Phase 4 finishes its phase first.");
    expect(await page.evaluate(`document.querySelector("[data-resume-all]")`)).toBeNull();
    await press(page, "Resume phase 3");
    const [path, body] = (await until(server, 1))[0] as [string, Record<string, unknown>];
    expect(path).toBe("POST /api/resume");
    expect(JSON.stringify(body)).toContain("session-3");
  });
});

describe("the message field (AC-MESSAGE-01)", () => {
  it("keeps what was typed for each phase as the card moves, changes size and gives way to its session page, and sends it to that phase", async () => {
    const work = atWork(["3", "4"]);
    const server = await serve(work);
    const page = await open(server.address);
    await type(page, field("3"), "Leave out shipping.");
    await type(page, field("4"), "Ask the carrier.");
    await press(page, "Watch the session", `document.querySelector('[aria-label^="Phase 4 "]')`);
    await page.waitFor(`document.querySelector(".output .foot textarea")?.value === "Ask the carrier."`);
    await page.click("[data-session-tab='3']");
    await page.waitFor(`document.querySelector(".output .foot textarea")?.value === "Leave out shipping."`);
    await page.click(".back");
    await page.waitFor(`document.querySelectorAll("[data-card-form=compact]").length === 2`);
    // Phase 4 is over, so phase 3's card is the large one.
    server.send("snapshot", atWork(["3"]).snapshot);
    await page.waitFor(`document.querySelector("[data-card-form=large]")`);
    expect(await page.evaluate(`document.querySelector(${JSON.stringify(field("3"))}).value`)).toBe("Leave out shipping.");
    await press(page, "Send");
    expect(await until(server, 1)).toEqual([["POST /api/live/message", { target: targetOf("3"), text: "Leave out shipping." }]]);
  });
});

/** Phase 3 at work beside phase 4, which stopped with nothing to resume. */
function stoppedBeside(): ReturnType<typeof atWork> {
  const work = pausedWork("4"), stopped = work.snapshot.inProgress!.find(entry => entry.phaseId === "4")!;
  stopped.headerState = "needs_you";
  delete stopped.liveControl!.pauseNow;
  delete (stopped.needsYou as { resumeOffered?: boolean }).resumeOffered;
  return work;
}

describe("the session page (AC-SESSION-01, AC-SESSION-02)", () => {
  it("has a tab for each phase, keeps what it shows of a session from one to the next, and pauses its own phase alone", async () => {
    const server = await serve(atWork(["3", "4"]));
    const page = await open(`${server.address}/phase/3`);
    await page.waitFor(`document.body.innerText.includes("Running deliverable review now.")`);
    expect(await page.evaluate(`[...document.querySelectorAll("[data-session-tab]")].map(tab => [tab.dataset.sessionTab, tab.getAttribute("aria-current")])`)).toEqual([["3", "page"], ["4", null]]);
    expect(await page.evaluate(`document.querySelector("[data-action-output]")`)).toBeNull();
    await press(page, "With command output");
    await page.click(".options input");
    await page.waitFor(`document.querySelector("[data-action-output]") && !document.querySelector(".output time")`);
    await shot(page, "session-1280");
    await page.click("[data-session-tab='4']");
    await page.waitFor(`document.querySelector("[data-session-tab='4']")?.getAttribute("aria-current") === "page" && document.querySelector("[data-action-output]")`);
    expect(await page.evaluate(`document.querySelector(".output time")`)).toBeNull();
    expect(await said(page, "[data-session-pause]")).toContain("Pause now Only phase 4. Phase 3 carries on.");
    await page.click("[data-pause-choice=now]");
    expect(await until(server, 1)).toEqual([["POST /api/live/take-over", { target: targetOf("4") }]]);
    // A phase that ends keeps its tab until the person leaves the page.
    const left = atWork(["4"]).snapshot;
    const send = (state: "done" | "planned" | "split") => { const as = <T extends { id: string }>(rows: T[]) => rows.map(row => row.id === "3" ? { ...row, state } : row); server.send("snapshot", { ...left, phases: as(left.phases), ...(left.activities ? { activities: as(left.activities) } : {}) }); };
    send("done");
    await page.waitFor(`document.querySelector("[data-session-tab='3']")?.innerText.includes("Done")`);
    // One that gave its place back before it started hasn't ended, so it has no tab.
    send("planned");
    await page.waitFor(`!document.querySelector("[data-session-tab='3']")`);
    // Nor has one that was split: its parts have tabs of their own.
    send("done");
    await page.waitFor(`document.querySelector("[data-session-tab='3']")`);
    send("split");
    await page.waitFor(`!document.querySelector("[data-session-tab='3']")`);
  });

  it("shows a finished feedback session with only what was sent before it ended (AC-SESSION-01)", async () => {
    const work = atWork(["3"]);
    const sent = (id: string, text: string, at: string) => ({ id, text, at, state: "read" as const, readAt: at });
    const details = { sessionId: "fb-session", model: "Opus 5.5", from: "2026-10-17T15:40:00Z", to: "2026-10-17T15:45:30Z" };
    Object.assign(work.snapshot, {
      requirements: { ...requirements(stages(9), "implementing").requirements, feedback: [sent("m1", "Count crates too.", "2026-10-17T15:44:10Z"), sent("m2", "And pallets.", "2026-10-17T15:46:00Z")] },
      endedStages: [{ key: "kiln:feedback#1", activityId: "fb-1", title: "Applying your feedback", task: "feedback", state: "done", details }],
      sessions: { "req-fb-1": [{ id: "fb-session", startedAt: details.from, endedAt: details.to }] },
    });
    const page = await open(`${(await serve(work)).address}/phase/req-fb-1`);
    await page.waitFor(`document.body.innerText.includes("Count crates too.")`);
    expect(await page.evaluate(`document.body.innerText.includes("And pallets.")`)).toBe(false);
  });

  it.each([1280, 390])("opens at the message a card had cut, with what came after it below, at a width of %i (AC-SAME-03)", async width => {
    const lines = Array.from({ length: 900 }, (_, index) => ({ line: index + 1, at: "2026-10-17T15:40:00Z", source: "claude" as const, text: `entry ${index + 1}` }));
    const work = atWork(["3"]);
    work.facts.work!["3"]!.activity!.lastMessage = { text: "A long finding. ".repeat(600), at: lines[411]!.at, line: 412 };
    const server = await serve(work, { output: lines });
    const page = await open(server.address, [width, 900]);
    await page.waitFor(`document.querySelector("[data-said] [data-shortened]")`);
    await page.click("[data-said] [data-shortened]");
    await page.waitFor(`location.pathname.endsWith("/phase/3") && document.querySelector('[data-output-entry="900"]')`);
    await page.waitFor(`(() => { const pane = document.querySelector(".viewport").getBoundingClientRect(), entry = document.querySelector('[data-output-entry="412"]').getBoundingClientRect(); return entry.top >= pane.top - 1 && entry.bottom <= pane.bottom; })()`);
  });

  it("goes to the rest of a cut message on the session page that shows the card itself, each time it is pressed (AC-SAME-03)", async () => {
    const lines = Array.from({ length: 900 }, (_, index) => ({ line: index + 1, at: "2026-10-17T15:40:00Z", source: "claude" as const, text: `entry ${index + 1}` }));
    const work = stoppedBeside();
    work.facts.work!["4"]!.activity!.lastMessage = { text: "A long finding. ".repeat(600), at: lines[411]!.at, line: 412 };
    const page = await open(`${(await serve(work, { output: lines })).address}/phase/4`);
    const shown = `(() => { const pane = document.querySelector(".viewport")?.getBoundingClientRect(), entry = document.querySelector('[data-output-entry="412"]')?.getBoundingClientRect(); return !!pane && !!entry && entry.top >= pane.top - 1 && entry.bottom <= pane.bottom; })()`;
    await page.waitFor(`document.querySelector("[data-work-card] [data-said] [data-shortened]") && document.querySelector('[data-output-entry="900"]')`);
    expect(await page.evaluate(shown)).toBe(false);
    for (let press = 0; press < 2; press++) {
      await page.click("[data-work-card] [data-said] [data-shortened]");
      await page.waitFor(shown);
      await page.evaluate(`document.querySelector(".viewport").scrollTop = 1e6`);
      await page.waitFor(`!${shown}`);
    }
    // The other phase's page opens at the end of its own output, not where this one was asked for.
    await page.click('[data-session-tab="3"]');
    await page.waitFor(`location.pathname.endsWith("/phase/3") && document.querySelector('[data-output-entry="900"]')`);
    expect(await page.evaluate(shown)).toBe(false);
  });

  it.each(["on the run page", "on its session page"])("says beside other work why a phase that stopped without Resume can't be messaged, %s (AC-MESSAGE-01)", async where => {
    const work = stoppedBeside();
    const server = await serve(work);
    const page = await open(where === "on the run page" ? server.address : `${server.address}/phase/4`);
    const card = `document.querySelector("[data-work-card][aria-label^='Phase 4 ']")`;
    await page.waitFor(card);
    await shot(page, `unmessaged-${where.replaceAll(" ", "-")}`);
    expect(await page.evaluate<string>(`${card}.innerText`)).toMatch(/can’t be messaged|can’t take a message/);
  });

  it("opens the conversation those words are from, when the latest session never began", async () => {
    const lines = Array.from({ length: 900 }, (_, index) => ({ line: index + 1, at: "2026-10-17T15:40:00Z", source: "claude" as const, text: `entry ${index + 1}` }));
    const snapshot = needsYouCrashedSnapshot();
    delete snapshot.needsYou!.lastLines;
    Object.assign(snapshot.needsYou!, { conversationMessage: { finalMessage: "A long finding. ".repeat(600), sessionId: "earlier-session", line: 412, endedAt: "2026-10-17T16:40:00Z" } });
    snapshot.sessions = { "3": [{ id: "earlier-session", startedAt: "2026-10-17T16:17:00Z" }, { id: "latest-session", startedAt: "2026-10-17T17:10:00Z" }] };
    const page = await open((await serve({ snapshot } as ReturnType<typeof atWork>, { output: lines })).address);
    await page.waitFor(`document.querySelector("[data-said] [data-shortened]")`);
    await page.click("[data-said] [data-shortened]");
    await page.waitFor(`new URLSearchParams(location.search).get("session") === "earlier-session"`);
    await page.waitFor(`(() => { const pane = document.querySelector(".viewport")?.getBoundingClientRect(), entry = document.querySelector('[data-output-entry="412"]')?.getBoundingClientRect(); return !!pane && !!entry && entry.top >= pane.top - 1 && entry.bottom <= pane.bottom; })()`);
  });
});

it("shows on its session page the session and commits of work stopped over its plan (AC-SESSION-01)", async () => {
  const lines = Array.from({ length: 900 }, (_, index) => ({ line: index + 1, at: "2026-10-17T15:40:00Z", source: "claude" as const, text: `entry ${index + 1}` }));
  const snapshot = needsYouCrashedSnapshot(), key = snapshot.needsYou!.phaseId;
  const { agent, model, effort, steps } = snapshot.needsYou!;
  snapshot.needsYou = { phaseId: key, kind: "plan", stoppedAt: "2026-10-17T16:58:00Z", checks: [{ name: "Phase plan reads", passed: false, facts: ["The plan names a phase that isn't there."] }], freshSessionPrompt: "", freshSessionCommand: "",
    ranBefore: { agent, model, effort, steps, sessionId: "ran-before", startedAt: "2026-10-17T16:17:00Z", endedAt: "2026-10-17T16:40:00Z" } } as unknown as NonNullable<typeof snapshot.needsYou>;
  snapshot.sessions = { [key]: [{ id: "ran-before", startedAt: "2026-10-17T16:17:00Z" }] };
  const server = await serve({ snapshot } as ReturnType<typeof atWork>, { output: lines, respond: async command => ({ status: 200, body: command === `GET /api/work/${key}/record` ? { repositories: [{ name: "acme-shop", commits: [{ sha: "4be1c07aa", subject: "feat(returns): count the refund" }] }] } : { ok: true, receipts: [] } }) });
  const page = await open(`${server.address}/phase/${key}`);
  await page.waitFor(`document.querySelector("[data-session-commits]")?.innerText.includes("count the refund") && document.querySelector('[data-output-entry="900"]')`);
  await shot(page, "plan-stopped-session");
  expect(await said(page, "main")).toContain(model);
});

it.each(["once the run is delivered", "at a stop"])("wraps who waived an item and when on a phone, %s (AC-SAME-03)", async where => {
  const waiver = { waiverId: "w1", activityKey: "pr", at: "2026-10-17T10:00:00.000Z", via: "command_line" as const, account: "alexandra-returns", by: "the-release-automation" };
  const item = { id: "item-3", kind: "blocker" as const, words: "Blocker", problem: "The sandbox key is missing.", action: "Add it.", waiver };
  const stopped = where === "at a stop";
  const snapshot = stopped ? needsYouMessageSnapshot() : completeSnapshot();
  if (stopped) {
    snapshot.needsYou!.phaseId = "pr"; snapshot.feature.currentPhaseId = "pr";
    snapshot.items = [{ ...item, effect: "holds" }] as unknown as NonNullable<typeof snapshot.items>;
  } else snapshot.delivered = { loops: { delivery: { used: 1, limit: 4 }, test: { used: 1, limit: 4 } }, pullRequests: [], forYou: { items: [{ ...item, line: "Blocker: The sandbox key is missing. Add it.", listedBy: "Delivery audit", listedByActivityId: "a1" }], afterDelivery: [] } };
  const page = await open((await serve({ snapshot } as ReturnType<typeof atWork>)).address, [390, 900]);
  await page.waitFor(stopped ? `document.querySelector(".person-items .tag")` : `document.querySelector("#for-you, [aria-labelledby=for-you]")`);
  await shot(page, stopped ? "waived-stop-390" : "waived-390");
  expect(await page.evaluate<string>(`document.body.innerText`)).toContain("waived at");
  expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
});

it("opens a long line of a stopped session's output in place (AC-SAME-03)", async () => {
  const snapshot = needsYouCrashedSnapshot();
  snapshot.needsYou!.lastLines!.find(line => line.source === "tool")!.text = [...Array.from({ length: 12 }, (_, at) => `echo step ${at + 1}`), "echo the last step"].join("\n");
  const page = await open((await serve({ snapshot } as ReturnType<typeof atWork>)).address);
  await page.waitFor(`document.querySelector("[data-cut-line=cut]")`);
  expect(await page.evaluate<string>(`document.querySelector("[data-cut-line]").innerText`)).not.toContain("echo the last step");
  await page.click("[data-cut-line]");
  await page.waitFor(`document.querySelector("[data-cut-line=open]")?.innerText.includes("echo the last step")`);
});

it("has no sideways scrolling at phone width on the cards, the open menu and the session page (AC-SAME-03)", async () => {
  const two = await serve(atWork(["3", "4"])), one = await serve(atWork(["3"])), paused = await serve(pausedWork());
  await Promise.all(([[two.address, "two-390"], [one.address, "one-390"], [paused.address, "paused-390"], [`${two.address}/phase/3`, "session-390"], [`${paused.address}/phase/3`, "paused-session-390"]] as const).map(async ([address, name]) => {
    const page = await open(address, [390, 900]);
    if (await page.evaluate(`!!document.querySelector("[data-pause]")`)) await page.click("[data-pause]");
    await shot(page, name);
    expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`), name).toBe(true);
  }));
});

it("cuts a long message to fit and opens it in place, and shows it whole at phone width (AC-SAME-03)", async () => {
  const work = atWork(["3"]);
  work.facts.work!["3"]!.activity!.lastMessage!.text = "The refund leaves out the original shipping charge. ".repeat(12);
  const server = await serve(work);
  const [wide, phone] = await Promise.all([open(server.address), open(server.address, [390, 900])]);
  const whole = `(() => { const box = document.querySelector("[data-said] .short"); return box.scrollHeight <= box.clientHeight + 1; })()`;
  await wide.waitFor(`document.querySelector("[data-said] [data-shortened=cut]")`);
  expect(await wide.evaluate(whole)).toBe(false);
  await wide.click("[data-said] [data-shortened]");
  await wide.waitFor(`document.querySelector("[data-said] [data-shortened=open]")`);
  expect(await wide.evaluate(whole)).toBe(true);
  expect(await phone.evaluate(whole)).toBe(true);
  // A command too long for its line opens in place too, whole.
  const stopped = pausedWork("4");
  stopped.snapshot.inProgress!.find(entry => entry.phaseId === "4")!.needsYou!.resumeCommand = `cd ~/devel/${"customer-returns-".repeat(12)} && claude --resume session-4`;
  const narrow = await open((await serve(stopped)).address, [390, 900]);
  await narrow.waitFor(`document.querySelector("[data-command] [data-shortened=cut]")`);
  const command = `(() => { const box = document.querySelector("[data-command] [data-shortened]"); return [box.dataset.shortened, box.scrollWidth <= box.clientWidth + 1 && box.scrollHeight <= box.clientHeight + 1]; })()`;
  expect(await narrow.evaluate(command)).toEqual(["cut", false]);
  await narrow.click("[data-command] [data-shortened=cut]");
  await narrow.waitFor(`document.querySelector("[data-command] [data-shortened=open]")`);
  expect(await narrow.evaluate(command)).toEqual(["open", true]);
  // The page's own font landing makes a text longer in a box whose size stays, so it is measured again.
  expect(await wide.evaluate(`(async () => {
    const box = [...document.querySelectorAll("[data-last-action] .short")].find(one => !one.hasAttribute("data-shortened"));
    box.style.letterSpacing = "3em";
    document.fonts.dispatchEvent(new Event("loadingdone"));
    await new Promise(done => setTimeout(done, 50));
    return box.getAttribute("data-shortened");
  })()`)).toBe("cut");
});

it("stops its clocks, turns nothing and holds back commands once Kiln is lost, and keeps unsent text", async () => {
  const server = await serve(pausedWork("4"), { heartbeatMs: 500 });
  const page = await open(server.address);
  await type(page, field("3"), "Leave out shipping.");
  await page.waitFor(`document.querySelector("[data-command]")`);
  const doing = await said(page, "[data-doing] .w");
  await server.close();
  await page.waitFor(`document.body.innerText.includes("Disconnected from Kiln")`, 20_000);
  await page.waitFor(`document.querySelector("[data-doing]").innerText.includes("Last")`);
  expect(await page.evaluate(`document.querySelectorAll("main .spin").length`)).toBe(0);
  const clock = await said(page, "[data-doing] .w");
  expect(Number.parseInt(clock)).toBeGreaterThanOrEqual(Number.parseInt(doing));
  await new Promise(done => setTimeout(done, 2100));
  expect(await said(page, "[data-doing] .w")).toBe(clock);
  expect(await page.evaluate(`document.querySelector("[data-command]")`)).toBeNull();
  expect(await said(page, "#run-cards")).toContain("Reconnect to see this command.");
  expect(await page.evaluate(`document.querySelector(${JSON.stringify(field("3"))}).value`)).toBe("Leave out shipping.");
  expect(await page.evaluate(`[...document.querySelectorAll("#run-cards button")].filter(one => !one.matches(":disabled")).map(one => one.textContent)`)).toEqual([]);
});
