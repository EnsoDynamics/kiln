// Long names at phone width in a real browser (Kiln Follow Your Run UI AC-SAME-03): a long PRD, model,
// tool, folder, branch or repository name wraps or is cut inside its place, never past the page, and
// what is cut opens to the whole of it. And where a page is scrolled to when it opens (AC-NOW-03).
//
// Set KILN_SCREENSHOTS=<folder> to also write each page as a PNG, for looking at it by eye.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { CUT_WORDS } from "../test-support/cut-words.js";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { atReview, requirements, stages } from "../test-support/run-states.js";
import { accountsSample, completeDeliveryHistorySnapshot, completeRepositoriesSnapshot, documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, folderMissingSnapshot, needsYouMessageSnapshot, noReportAuditSnapshot, pausedHoldSnapshot, pausingSnapshot, PHASE_DETAIL_LINES, RUNNING_NOW } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";
import { atWork } from "../test-support/work-in-progress.js";
import { startLocalServer } from "./local-server.js";

/** One word with no hyphen, slash or dot to break it at: a name that has them wraps by itself. */
const UNBROKEN = "anamenobodywouldchoosebutsomebodyhas".repeat(3);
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
async function picture(page: BrowserPage, name: string): Promise<void> {
  const folder = process.env.KILN_SCREENSHOTS;
  if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, `long-names-${name}.png`), await page.screenshot()); }
}
async function expectFits(page: BrowserPage, name: string): Promise<void> {
  await picture(page, name);
  // What `Shortened` cuts is one to press once it has been measured.
  await page.waitFor(`!${CUT_WORDS}.length`, 2_000).catch(() => {});
  expect([await page.evaluate<string[]>(PAST), await page.evaluate<string[]>(CUT_WORDS)], name).toEqual([[], []]);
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
    // The whole of what is running now is a press away.
    if (name === "running") {
      await page.click("[data-doing] [data-shortened=cut]");
      await page.waitFor(`document.querySelector("[data-doing] [data-shortened=open]")`);
      expect(await page.evaluate(`(() => { const box = document.querySelector("[data-doing] [data-shortened]"); return [box.innerText.includes(${JSON.stringify(`${UNBROKEN} --all`)}), box.scrollWidth <= box.clientWidth + 1 && box.scrollHeight <= box.clientHeight + 1]; })()`)).toEqual([true, true]);
    }
  }));
});

/** Names, wherever a page's data carries one: `lengthened` ends each in that word, and every sentence too. */
const NAMES = new Set(["repository", "repositoryName", "repositoryLabel", "label", "name", "branch", "featureBranch", "baseBranch", "base", "email", "identity", "worktreePath", "path", "file", "title", "command", "resumeCommand"]);
/** Kiln's own words for a control or a state, which no name or agent's text is in. */
const KILNS = new Set(["steps", "over", "agent", "button", "startLabel", "at", "agentId", "kind", "state"]);
function lengthened<T>(value: T, key = ""): T {
  if (KILNS.has(key) || value === "Done before Kiln") return value;
  if (typeof value === "string") return (NAMES.has(key) || value.includes(" ") ? `${value} ${UNBROKEN}` : value) as T;
  if (Array.isArray(value)) return value.map(one => lengthened(one as unknown, key)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, lengthened(one as unknown, name)])) as T;
  return value;
}

it("wraps a word with no place to break it, in every kind of text the pages show (AC-SAME-03)", async () => {
  const AT = "2026-10-17T15:40:00Z";
  const review = (kind: "early" | "final") => {
    const at = atReview(kind);
    return requirements(stages(kind === "early" ? 2 : 8, "needs_you"), "needs_you", { ...at, feedback: [{ id: "f1", text: "Count the boxes twice.", at: AT, state: "delivered" }], review: { ...at.review!, refreshedAt: AT, whatChanged: { items: ["The count is taken twice."], commit: "4be19d0" } } } as never);
  };
  const audit = noReportAuditSnapshot();
  const audited = audit.activities!.find(row => row.id === "audit-da1")!;
  Object.assign(audited, { sessionStartedAt: AT, details: { from: AT, to: AT, model: "Opus 5.5", effort: "high", worktree: "~/work", branch: "feature/customer-returns", sessionId: "session-da1" } });
  Object.assign(audited.audit!, { outcome: "completion_phases", summary: "Two criteria are not built.", repositories: [{ name: "acme-shop", revision: "0c4d8a2e9f10" }], criteria: [{ key: "AC-RETURN-01", status: "gap", findings: ["Nothing calls the form."] }], blockers: ["No sandbox key."], pendingActions: ["Send the vendor the draft."], settledItems: ["The count."] });
  const stopped = (more: object, rest: object = {}) => { const snapshot = needsYouMessageSnapshot(); Object.assign(snapshot.needsYou!, { work: { repositories: ["acme-shop", "acme-api"].map(name => ({ name, label: name, commits: [], uncommittedFiles: 2 })), builtNothing: false }, ...more }); return Object.assign(snapshot, rest); };
  const catchUp = { repositories: [{ name: "acme-shop", label: "acme-shop", branch: "feature/customer-returns", base: "develop", behind: 4 }, { name: "acme-api", label: "acme-api", branch: "feature/customer-returns", base: "develop", behind: 2 }] };
  const catchUpStop = stopped({ catchUp });
  const existing = documentsFoundSnapshot();
  Object.assign(existing.documents!, { start: { from: "existing", bringUpToDate: true, previewId: "p".repeat(64), repositories: [], closedCount: 0, branches: [{ name: "feature/customer-returns", available: true }], catchUp } });
  const history = completeDeliveryHistorySnapshot();
  const accounts = documentsFoundSnapshot();
  accounts.accounts = accountsSample("fallback_in_use");
  const running = atWork(["3"]).snapshot;
  const pages: [name: string, snapshot: Snapshot, shows: string, path?: string][] = [
    ["review-early", review("early"), ".in li"], ["review-final", review("final"), ".in li"],
    ["draft-note", requirements(stages(1, "running"), "implementing", { draftNote: { statements: ["A person records each count."], leftOut: ["Accounts and sign-in"] }, feedbackTo: "running_session", whatChanged: { kind: "early", items: ["The count is taken twice."], commit: "4be19d0" }, notice: { at: AT, changes: ["A stage was added."] } } as never), ".statements li"],
    ["audit", audit, ".detail .main .revision", "/phase/audit-da1"], ["waived", audit, ".detail .main .check", "/phase/2b"],
    ["carry-on", stopped({ case: "needs_input", reopen: { state: "unavailable", reason: "not_a_file", path: "/home/sam/session.jsonl" }, carryOn: { available: true }, catchUp, resumeOffered: false }), "section.carry .why"], ["stop-catch-up", catchUpStop, ".offer.stop code"],
    ["start-again", stopped({ case: "could_not_start", startAgain: { available: false, reason: "Another session is working there." }, nothingToCheck: true, resumeOffered: false, launchFailure: { ran: "claude", folder: "/w", sentence: "Kiln ran `claude` and it exited.", error: "spawn claude EAGAIN", at: AT } }), "section.again .reason"],
    ["start-catch-up", existing, ".offer.start code"],
    ["history", history, ".history-heading"], ["accounts", accounts, "[data-accounts] .llabel"],
    ["restart", Object.assign(running, { restart: { heading: "Resume phase 3", rows: [{ key: "3", circle: "3", action: "wait", limit: { agent: "Claude Code", limit: { label: "5-hour window", resetPassed: false, resetsAt: AT } } }] } }), "[data-restart-review] h2"],
    ["reset", Object.assign(atWork(["3"]).snapshot, { reset: { available: true } }), ".open-reset"],
    ["run-stop", Object.assign(atWork(["3"]).snapshot, { runStopLine: "The phases in progress go on.", runStops: [{ phaseId: "run", kind: "stopped", stoppedAt: AT, checks: [], counts: { passed: 0, waived: 0, failed: 1 }, title: "The phase plan needs fixing", found: { lines: ["Phase 4 names no repository."], missing: [{ name: "Phase plan", passed: false, facts: ["The plan can’t be read."] }] }, terminal: { kind: "signs_in", lead: "Or fix it in a terminal, then check again", command: "claude" } }] }), "[data-run-stop] h2"],
  ];
  const preview = lengthened({ forgets: { phaseResults: 2, sessions: 3, stops: 1, waivers: 0, audits: 0, deliveries: 0 }, stays: [{ repository: "acme-shop", label: "acme-shop", branch: "feature/customer-returns", ownCommits: 4, worktree: "/work/acme-shop", uncommittedFiles: 2, pullRequests: [], unknown: [] }], workspaces: [{ phaseId: "3", folder: "/work/phase-3", branch: "feature/customer-returns-3" }] });
  const past = Object.fromEntries(await Promise.all(pages.map(async ([name, snapshot, shows, path = ""]) => {
    const server = await serve({ snapshot: lengthened(snapshot), respond: command => Promise.resolve({ status: 200, body: { ok: true, receipts: [], ...(command === "GET /api/reset/preview" ? preview : {}) } }) });
    const page = await open(`${server.address}${path}`);
    // A state that doesn't draw the part it is here for, or draws it without the long word, proves nothing.
    const drawn = await page.waitFor(`[...document.querySelectorAll(${JSON.stringify(shows)})].some(one => one.innerText.includes(${JSON.stringify(name === "reset" ? "Reset" : UNBROKEN)}))`, 5000).then(() => true, () => false);
    if (!drawn) return [name, ["its part isn’t drawn"]] as const;
    if (snapshot.reset?.available) { await page.evaluate(`document.querySelector(".open-reset").click()`); await page.waitFor(`document.querySelector(".confirm .stays")`); }
    await picture(page, name);
    await page.waitFor(`!${CUT_WORDS}.length`, 2_000).catch(() => {});
    return [name, [...await page.evaluate<string[]>(PAST), ...await page.evaluate<string[]>(CUT_WORDS)]] as const;
  })));
  expect(past).toEqual(Object.fromEntries(pages.map(([name]) => [name, []])));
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
  // Several repositories each head their commits with their name, however long (AC-SAME-03).
  work.snapshot.feature.multiRepository = true;
  recorded.repositories[0]!.label = UNBROKEN;
  const several = await open(`${server.address}/phase/1`);
  await several.waitFor(`document.querySelector("[data-session-commits]")?.innerText.includes(${JSON.stringify(UNBROKEN)})`);
  await expectFits(several, "session-commits");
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

it("keeps the address of a phase its session split, and opens the run page at its top when a session's page gives way to it (AC-BACK-01, AC-NOW-03)", async () => {
  const server = await serve(atWork(["3", "4"]));
  const page = await open(`${server.address}/phase/3`);
  const split = atWork(["3", "4"]).snapshot, whole = split.phases.find(row => row.id === "3")!;
  const at = split.phases.indexOf(whole);
  split.phases.splice(at, 1, { ...whole, state: "split", splitInto: ["3a", "3b"] }, { ...whole, id: "3a", title: "Refund the card" }, { ...whole, id: "3b", title: "Refund store credit", state: "planned" });
  split.inProgress![0]!.phaseId = "3a";
  server.send("snapshot", split);
  await page.waitFor(`location.pathname.endsWith("/phase/3") && document.querySelector("main").innerText.includes("Refund the card")`);

  // A phase that no longer is any gives way to the run page.
  await page.evaluate("document.body.style.minHeight = '3000px'; scrollTo(0, 400)");
  expect(await page.evaluate<number>("scrollY")).toBeGreaterThan(100);
  const gone = atWork(["4"]).snapshot;
  gone.phases = gone.phases.filter(row => row.id !== "3");
  server.send("snapshot", gone);
  await page.waitFor(`!location.pathname.includes("/phase/") && document.querySelector("[data-work-card]") && scrollY === 0`);
});
