// Long names at phone width in a real browser (Kiln Follow Your Run UI AC-SAME-03): a long PRD, model,
// tool, folder, branch or repository name wraps or is cut inside its place, never past the page, and
// what is cut opens to the whole of it. And where a page is scrolled to when it opens (AC-NOW-03).
//
// Set KILN_SCREENSHOTS=<folder> to also write each page as a PNG, for looking at it by eye.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { completeRepositoriesSnapshot, documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, folderMissingSnapshot, pausedHoldSnapshot, pausingSnapshot, PHASE_DETAIL_LINES, RUNNING_NOW } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";
import { atWork } from "../test-support/work-in-progress.js";
import { startLocalServer } from "./local-server.js";

/** Words with no place to break them. */
const UNBROKEN = "a-name-nobody-would-choose-but-somebody-has-".repeat(3).slice(0, -1);
const PHONE = [390, 900] as const;

let chrome: HeadlessChrome;
let harness: Harness | undefined;
const servers: { close(): Promise<void> }[] = [];
const pages: BrowserPage[] = [];
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await Promise.all(pages.splice(0).map(page => page.close())); await Promise.all(servers.splice(0).map(server => server.close())); await harness?.cleanup(); harness = undefined; });

const serve = async (work: Pick<Parameters<typeof serveViewFixture>[0], "snapshot" | "facts" | "respond">): Promise<ViewFixtureServer> => {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", output: PHASE_DETAIL_LINES, ...work });
  servers.push(server);
  return server;
};
const open = async (address: string, [width, height]: readonly [number, number] = PHONE) => {
  const page = await chrome.open(address, { width, height, clock: RUNNING_NOW, timeZone: "America/New_York", reducedMotion: true });
  pages.push(page);
  await page.waitFor(`document.querySelector("main h1, main h2")`, 30_000);
  return page;
};
/** What reaches past the page's right edge, unless a box of its own holds it. */
const PAST = `(() => {
  const held = element => { for (let up = element.parentElement; up && up !== document.body; up = up.parentElement) if (getComputedStyle(up).overflowX !== "visible") return true; return false; };
  return [...document.querySelectorAll("body *")].filter(element => element.getClientRects().length && element.getBoundingClientRect().right > innerWidth + 0.5 && !held(element)).map(element => element.tagName + "." + element.className + ": " + element.textContent.trim().slice(0, 60))
    .concat(document.documentElement.scrollWidth > innerWidth ? ["the page scrolls sideways"] : []);
})()`;
async function expectFits(page: BrowserPage, name: string): Promise<void> {
  const folder = process.env.KILN_SCREENSHOTS;
  if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, `long-names-${name}.png`), await page.screenshot()); }
  expect(await page.evaluate<string[]>(PAST), name).toEqual([]);
}

it("keeps a long model, tool and command inside the running card and its session page", async () => {
  const work = atWork(["3"]);
  work.snapshot.current!.model = `Model ${UNBROKEN}`;
  const activity = work.facts.work!["3"]!.activity!;
  activity.running = { verb: `mcp__${UNBROKEN}`, target: `${UNBROKEN} --all`, since: activity.running!.since };
  activity.lastActions = [{ verb: `mcp__${UNBROKEN}`, target: `docs/${UNBROKEN}.md`, at: activity.lastActions![0]!.at }, ...activity.lastActions!];
  const server = await serve(work);
  await Promise.all([["running", server.address], ["session", `${server.address}/phase/3`]].map(async ([name, address]) => {
    const page = await open(address!);
    // The whole name is there to read, and isn't drawn over its target.
    if (name === "running") expect(await page.evaluate(`document.querySelector("[data-work-card]").innerText.includes(${JSON.stringify(`mcp__${UNBROKEN}`)})`)).toBe(true);
    await expectFits(page, name!);
  }));
});

it("keeps long folders, branches and repositories inside the plan's Details and the Settings tab", async () => {
  const long = (snapshot: Snapshot): Snapshot => {
    snapshot.settings.worktreePath = `~/devel/${UNBROKEN}/${UNBROKEN}`;
    snapshot.settings.featureBranch = `feature/${UNBROKEN}`;
    for (const repository of snapshot.repositories) { repository.label = UNBROKEN; repository.baseBranch = `release/${UNBROKEN}`; }
    for (const phase of snapshot.documents?.plan?.phases ?? []) Object.assign(phase, { attended: `The owner signs in at ${UNBROKEN}.` }, phase.repositories.length ? { repositories: [UNBROKEN] } : {});
    for (const phase of snapshot.phases) { if (phase.attended === undefined) phase.attended = `The owner signs in at ${UNBROKEN}.`; for (const repository of phase.details?.repositories ?? []) Object.assign(repository, { label: UNBROKEN, worktreePath: `/work/${UNBROKEN}`, branch: `feature/${UNBROKEN}` }); }
    return snapshot;
  };
  const [complete, one, several] = await Promise.all([completeRepositoriesSnapshot(), documentsFoundSnapshot(), documentsFoundRepositoriesSnapshot()].map(snapshot => serve({ snapshot: long(snapshot) })));
  await Promise.all([["complete", complete!], ["start", one!], ["start-repositories", several!]].map(async ([name, server]) => {
    const page = await open((server as ViewFixtureServer).address);
    await openTab(page, "plan");
    // Everything the plan can open: its sections, each row's Details, and the notes beside a phase that needs a person.
    for (let left = 3; left > 0; left--) await page.evaluate(`(() => { for (const closed of document.querySelectorAll('.tabbed [aria-expanded="false"]')) closed.click(); for (const closed of document.querySelectorAll(".tabbed details:not([open]) > summary")) closed.click(); })()`);
    expect(await page.evaluate<string>(`document.querySelector(".tabbed").innerText`)).toContain(UNBROKEN);
    await expectFits(page, `${name as string}-plan`);
    await openTab(page, "settings");
    await expectFits(page, `${name as string}-settings`);
  }));
});

it("shows a paused command cut to fit, and the whole of it once pressed", async () => {
  const command = `npm test -- ${"returns/refund-original-payment ".repeat(20)}--last-word`;
  const snapshot = pausedHoldSnapshot({ lastCommand: { tool: "Bash", input: command } });
  const page = await open((await serve({ snapshot })).address);
  await expectFits(page, "paused");
  const cut = `[...document.querySelectorAll("[data-work-card] [data-shortened=cut]")].find(one => (one.closest(".short") ?? one.parentElement).textContent.includes("--last-word"))`;
  await page.waitFor(`${cut} !== undefined`);
  await page.evaluate(`${cut}.click()`);
  await page.waitFor(`[...document.querySelectorAll("[data-work-card] [data-shortened=open]")].some(one => one.textContent.includes("--last-word") && one.scrollHeight <= one.clientHeight + 1)`);
  await expectFits(page, "paused-open");
});

it("shows the command a pausing phase is finishing cut to fit, and the whole of it once pressed", async () => {
  const command = `npm test -- ${"returns/refund-original-payment ".repeat(20)}--last-word`;
  const page = await open((await serve({ snapshot: pausingSnapshot({ running: [{ tool: "Bash", input: command }] }) })).address);
  const band = `document.querySelector("[data-pause-band=stopping]")`;
  await page.waitFor(`${band}?.querySelector("[data-shortened=cut]")`);
  await expectFits(page, "pausing");
  await page.evaluate(`${band}.querySelector("[data-shortened=cut]").click()`);
  await page.waitFor(`[...${band}.querySelectorAll("[data-shortened=open]")].some(one => one.textContent.includes("--last-word") && one.scrollHeight <= one.clientHeight + 1)`);
});

it("says on a paused card, once, which message its session never got (AC-KEEP-01)", async () => {
  const receipt = { id: "m1", accepted_at: "2026-10-17T15:40:00Z", message: { uuid: "u1", text: "Keep the old column names.", delivery: "not_sent" } };
  const page = await open((await serve({ snapshot: pausedHoldSnapshot(), respond: command => Promise.resolve({ status: 200, body: command === "GET /api/live/messages" ? { ok: true, receipts: [receipt] } : { ok: true } }) })).address);
  await page.waitFor(`document.querySelector("[data-work-card]").innerText.includes("Keep the old column names.")`);
  expect(await page.evaluate<number>(`document.body.innerText.split("Keep the old column names.").length - 1`)).toBe(1);
  expect(await page.evaluate<string>(`document.querySelector("[data-work-card]").innerText`)).toContain("Messages to check");
});

it("shows finished work's steps and commits on its session page (AC-SESSION-01)", async () => {
  const asked: string[] = [];
  const recorded = { steps: [{ name: "Build", state: "done" }, { name: "Push", state: "done" }], repositories: [{ name: "acme-shop", label: "acme-shop", commits: [{ sha: "4be19d0aa", subject: "feat: take a return in" }] }] };
  const work = atWork(["3"]);
  Object.assign(work.snapshot.phases.find(phase => phase.id === "1")!, { sessionStartedAt: "2026-10-17T13:17:00Z", doneAt: "2026-10-17T14:09:00Z", details: { from: "2026-10-17T13:17:00Z", to: "2026-10-17T14:09:00Z", model: "Opus 5.5", effort: "high", worktree: "~/devel/.worktrees/customer-returns", branch: "feature/customer-returns", sessionId: "session-1" } });
  const server = await serve({ ...work, respond: command => { asked.push(command); return Promise.resolve({ status: 200, body: command === "GET /api/work/1/record" ? recorded : command === "GET /api/live/messages" ? { ok: true, receipts: [] } : { ok: true } }); } });
  const page = await open(`${server.address}/phase/1`);
  await page.waitFor(`document.querySelector("[data-session-commits]").innerText.includes("feat: take a return in")`);
  expect(await page.evaluate<string>(`document.querySelector("[data-session-commits]").innerText`)).toContain("4be19d0");
  const beside = await page.evaluate<string>(`document.querySelector(".detail .beside").innerText`);
  for (const step of ["Build", "Push"]) expect(beside).toContain(step);
  expect(asked).toContain("GET /api/work/1/record");
});

it("fits the tabs of two phases' sessions, and keeps the place when one is switched for the other", async () => {
  const work = atWork(["3", "4"]);
  for (const phase of work.snapshot.phases) phase.title = `The session page, the home and terminal lines, phones and ${UNBROKEN}`;
  const page = await open(`${(await serve(work)).address}/phase/3`, [600, 700]);
  await page.waitFor(`document.querySelectorAll("[data-session-tab]").length === 2`);
  await expectFits(page, "session-tabs");
  // The phase's circle stands beside its long title, not over it.
  expect(await page.evaluate(`(() => { const [circle, words] = [".heading .circle", ".heading .words"].map(one => document.querySelector(".detail " + one).getBoundingClientRect()); return circle.right <= words.left && circle.top < words.bottom && circle.bottom > words.top; })()`)).toBe(true);
  await page.evaluate("scrollTo(0, 300)");
  await page.evaluate(`document.querySelector('[data-session-tab="4"]').click()`);
  await page.waitFor(`document.querySelector('[data-session-tab="4"]').getAttribute("aria-current") === "page"`);
  expect(await page.evaluate<number>("scrollY")).toBe(300);
});

it("keeps both ways back from Model defaults on the page under a long PRD name", async () => {
  harness = await createHarness({ sessions: [] });
  Object.assign(harness.engine.paths, { featureName: UNBROKEN });
  await harness.engine.refreshAgents();
  const server = await startLocalServer({ engine: harness.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: UNBROKEN, token: harness.engine.record.token });
  servers.push(server);
  const page = await open(`${server.address}/model-defaults`);
  await page.waitFor(`document.querySelector("[data-row]")`);
  expect(await page.evaluate(`[...document.querySelectorAll("[data-back], .foot-back")].filter(one => one.textContent.includes(${JSON.stringify(UNBROKEN.slice(0, 20))})).length`)).toBe(2);
  await expectFits(page, "model-defaults");
});

it("opens the run page at its top, from the start page and from a session page left part-way down (AC-NOW-03)", async () => {
  const start = await serve({ snapshot: documentsFoundSnapshot() });
  const started = await open(start.address);
  await started.evaluate("scrollTo(0, 600)");
  expect(await started.evaluate<number>("scrollY")).toBeGreaterThan(100);
  start.send("snapshot", atWork(["3"]).snapshot);
  await started.waitFor(`document.querySelector("main").dataset.page === "run" && scrollY === 0`);

  // The run page that takes the Folder missing page's place, once the folder is back, opens there too.
  const missing = await serve({ snapshot: folderMissingSnapshot("multi") });
  const back = await open(missing.address);
  await back.evaluate("document.body.style.minHeight = '3000px'; scrollTo(0, 600)");
  expect(await back.evaluate<number>("scrollY")).toBeGreaterThan(100);
  missing.send("snapshot", atWork(["3"]).snapshot);
  await back.waitFor(`document.querySelector("[data-work-card]") && scrollY === 0`);

  const running = await open(`${(await serve(atWork(["3"]))).address}/phase/3`);
  await running.evaluate("scrollTo(0, 400)");
  expect(await running.evaluate<number>("scrollY")).toBeGreaterThan(100);
  await running.evaluate(`document.querySelector("[data-back]").click()`);
  await running.waitFor(`document.querySelector("[data-work-card]") && scrollY === 0`);
});
