// The home screen (Kiln Requirements Stages AC-HOME-01 to 13; Kiln Home Status and Navigation
// AC-GROUP-01 to 04, AC-DONE-01, AC-DONE-02, AC-BRANCH-01, AC-BRANCH-02, AC-FETCH-01 to 04,
// AC-NAV-01 to 06): `kiln` with nothing named lists what Kiln found by file names and Git, fetches
// origin, keeps the list current, opens each item in a Kiln of its own in the home's tab, and
// across a folder of repositories shows one list.

import { statuses } from "../test-support/home-track.js";
import { execFileSync, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { runKilnCommand } from "../kiln-command.js";
import { waitFor } from "../test-support/engine-harness.js";
import { PRD, PHASES, DESIGN } from "../test-support/fixture-documents.js";
import { commitFiles, commitWholePrdAudits, createBareOrigin, createGithubOrigin, createRepository, createSandbox, fixtureAgentPath, git, installStandIns, sameInstant, type Sandbox } from "../test-support/git-repositories.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { runHome, TITLE_PUT_BACK, titleSaveAndSet, type HomeList } from "./home.js";
import { sessionCommand } from "./session-command.js";
import { countsText } from "../../view/src/lib/home.js";
import { allLines } from "./place.js";
import { methodOf, planPath, readPlanFile, takePlanLock, updatePlanFile } from "../requirements/plan.js";
import { processStartTime } from "../platform/process-start-time.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { writeSettings } from "../test-support/model-choices.js";
import { newPrdRecord } from "../state/new-record.js";
import { writePrdRecord, type PrdRecord } from "../state/records.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { prdStateDirectory, stateRoot, readJsonLines } from "../state/state-files.js";
import { readSetAside, setAsidePath } from "./set-aside.js";
import type { Snapshot } from "../engine/snapshot.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";

let sandbox: Sandbox | undefined;
let chrome: HeadlessChrome | undefined;
let ports = "";
beforeEach(async () => { ports = await reservePortRange(); });
afterEach(async () => { await chrome?.close(); chrome = undefined; await sandbox?.cleanup(); sandbox = undefined; });

const CLI = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
const VERSION = (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;
const closed = (markdown: string) => markdown.replace(/^(# .+)$/m, "$1\n\n**Closed:** 2026-11-01");

/** A real Home server whose browser opener is still pending when the test takes its next action. */
async function homeWithPendingOpener(cwd: string, options: { home?: string; kilnCommand?: string[]; terminal?: boolean; platform?: NodeJS.Platform } = {}) {
  const signals = new EventEmitter();
  const environment = { ...env(), ...(options.home ? { HOME: options.home } : {}) };
  let address = "";
  let output = "";
  let releaseOpener!: () => void;
  const done = runHome({
    cwd, env: environment, signals,
    stdout: { isTTY: options.terminal ?? true, write: text => (output += text) },
    stderr: { write: text => (output += text) },
    openBrowser: url => new Promise(resolve => {
      address = url;
      releaseOpener = () => resolve({ kind: "opened" });
    }),
  }, { ...(options.kilnCommand ? { kilnCommand: options.kilnCommand } : {}), ...(options.platform ? { platform: options.platform } : {}) });
  const stop = async () => { releaseOpener?.(); signals.emit("SIGTERM"); await done; };
  try {
    await waitFor(() => !!address);
    const origin = new URL(address).origin;
    const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]!;
    const headers = { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" };
    return {
      address, done, signals, stop, output: () => output,
      list: async () => await (await fetch(`${origin}/api/home/list`, { headers })).json() as HomeList,
      post: (route: string, body: unknown) => fetch(`${origin}/api/home/${route}`, { method: "POST", headers, body: JSON.stringify(body) }),
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

function repository(name: string) {
  const origin = createGithubOrigin(sandbox!, "acme", name);
  const path = createRepository(sandbox!, name, origin.url);
  git(sandbox!, path, "push", "-qu", "origin", "develop");
  return { path, bare: origin.bare };
}

function saveRun(checkout: string, folder: string, title: string, configure: (record: PrdRecord) => void) {
  const directory = `docs/prds/${folder}`;
  const settings = defaultSettings({ mainCheckoutPath: checkout, repositoryName: "acme-shop", folderName: folder, prdDirectoryFromRoot: directory }, undefined);
  const record = newPrdRecord({ mainCheckoutPath: checkout, repositoryName: "acme-shop", github: "acme/acme-shop", prdDirectoryFromRoot: directory, featureName: title, settings });
  record.startedAt = "2026-11-01T10:00:00Z";
  configure(record);
  writePrdRecord(prdStateDirectory(stateRoot(sandbox!.env), checkout, "acme-shop", directory), record);
}

/** The stand-in's scenario for a test that scripts the home's plan read; cleared after each test. */
let scriptedPlanRead: object | undefined;
afterEach(() => { scriptedPlanRead = undefined; });

function env(): NodeJS.ProcessEnv {
  const bin = join(sandbox!.root, "bin");
  installStandIns(bin);
  const scenario = join(sandbox!.root, "home-sessions.json");
  writeFileSync(scenario, JSON.stringify(scriptedPlanRead ?? { sessions: [{ actions: [{ result: "Need a person to continue this PRD." }, { exit: 0 }] }] }));
  // Home scans during this test's commits. Keep its background Git reads from refreshing the fixture index.
  return { ...sandbox!.env, GIT_OPTIONAL_LOCKS: "0", KILN_STANDIN_SCENARIO: scenario, PATH: [bin, sandbox!.env.PATH ?? process.env.PATH ?? ""].join(delimiter), KILN_NO_BROWSER: "1", KILN_PORT_RANGE: ports };
}

/** `kiln` in `cwd` until `whileRunning` is done with its page, then Ctrl+C. */
async function home(cwd: string, whileRunning: (page: { address: string; list(): Promise<HomeList>; events(): () => string; open(id: string): Promise<{ status: number; body: { ok: boolean; address?: string; reason?: string } }>; post(route: "set-aside" | "put-back", id: string): Promise<{ status: number; body: { ok: boolean; reason?: string } }> }, out: () => string) => Promise<void>, args: string[] = [], childEnv: NodeJS.ProcessEnv = {}, options: { firstScan?: "wait" | "skip"; planRecheckMs?: number } = {}) {
  let out = "";
  let address = "";
  const signals = new EventEmitter();
  const context = { cwd, env: env(), signals, stdout: { write: (text: string) => (out += text) }, stderr: { write: (text: string) => (out += text) }, openBrowser: async (url: string) => { address = url; return { kind: "opened" as const }; } };
  const childPorts = await reservePortRange();
  // This Kiln's own version, so a second `kiln` run here is the same build and opens it (Kiln One Home Screen AC-ONE-05).
  const done = args.length ? runKilnCommand(args, context) : runHome(context, { kilnCommand: [process.execPath, CLI], childEnv: { KILN_PORT_RANGE: childPorts, ...childEnv }, build: { version: VERSION }, ...(options.planRecheckMs !== undefined ? { planRecheckMs: options.planRecheckMs } : {}) });
  let code: number | undefined;
  void done.then(c => (code = c));
  try {
    await waitFor(() => !!address || code !== undefined, 30_000);
    expect(address, out).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/home$/);
    // What it is reading is said before the read, so a slow one isn't taken for a hang.
    expect(out).toMatch(/^Kiln\b.* · reading .+…\n● Kiln's home screen for /);
    const origin = new URL(address).origin;
    const html = await (await fetch(address)).text();
    const token = /name="kiln-token" content="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(token).not.toBe("");
    const streams: AbortController[] = [];
    // The page is served before the repositories are read (Kiln Home Next Step AC-NEXT-08): a test about the list itself starts once each first scan has landed.
    if (options.firstScan !== "skip") await waitFor(async () => !((await (await fetch(`${origin}/api/home/list`, { headers: { "X-Kiln-Token": token } })).json()) as HomeList).scope.scanning, 30_000);
    try { await whileRunning({
      address,
      // The page's event stream, as the browser holds it: every list the server sends, as text.
      events: () => {
        let received = "";
        const stream = new AbortController();
        streams.push(stream);
        void fetch(`${origin}/api/home/events?token=${token}`, { signal: stream.signal }).then(async response => {
          const reader = response.body!.getReader();
          for (;;) { const { done, value } = await reader.read(); if (done) break; received += Buffer.from(value).toString("utf8"); }
        }).catch(() => undefined);
        return () => received;
      },
      list: async () => (await (await fetch(`${origin}/api/home/list`, { headers: { "X-Kiln-Token": token } })).json()) as HomeList,
      open: async (id) => {
        const response = await fetch(`${origin}/api/home/open`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ item: id }) });
        return { status: response.status, body: await response.json() as { ok: boolean; address?: string; reason?: string } };
      },
      post: async (route, id) => {
        const response = await fetch(`${origin}/api/home/${route}`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ item: id }) });
        return { status: response.status, body: await response.json() as { ok: boolean; reason?: string } };
      },
    }, () => out); } finally { for (const stream of streams) stream.abort(); }
  } finally {
    if (code === undefined) signals.emit("SIGINT");
    code = await done;
  }
  return { code, out };
}

/**
 * The list once the reads it deferred have settled it (Kiln Home Next Step AC-NEXT-08): no line still Checking, and each Finished
 * line with its landing, for a test whose every Finished line has one.
 */
async function settledList(page: { list(): Promise<HomeList> }): Promise<HomeList> {
  let list = await page.list();
  await waitFor(async () => { list = await page.list(); return allLines(list).every(one => one.nextStep?.state !== "checking") && list.finished.every(one => !!one.finished?.landing); }, 30_000);
  return list;
}

/** The per-PRD page gives the test the same token the browser uses. */
async function openedRun(address: string) {
  const html = await (await fetch(address)).text();
  const token = /name="kiln-token" content="([^"]+)"/.exec(html)?.[1];
  expect(token).toBeTruthy();
  const origin = new URL(address).origin;
  const headers = { Origin: origin, "X-Kiln-Token": token!, "Content-Type": "application/json" };
  return {
    snapshot: async () => await (await fetch(`${origin}/api/snapshot`, { headers })).json() as Snapshot,
    status: async () => await (await fetch(`${origin}/api/control/v1/status`, { headers })).json() as { controls: { name: string; available: boolean }[]; status_token: string },
    startBuild: (controlToken: string) => fetch(`${origin}/api/build/start`, { method: "POST", headers: { ...headers, "X-Kiln-Status": controlToken, "X-Kiln-Command-Id": "home-planned-build" }, body: JSON.stringify({ refinementConfirmed: true }) }),
    start: async (previewId: string | undefined) => await fetch(`${origin}/api/start`, { method: "POST", headers, body: JSON.stringify({ previewId }) }),
  };
}

/**
 * The Bring in something new panel's words beside a list, as the home screen said them before it moved behind a button
 * (Kiln Home Status and Navigation AC-NAV-06: "It says what it says today"), with the panel's new Close button, spaces collapsed.
 */
function bringInPanel(scope: "repository" | "folder", repo?: string): string {
  const where = scope === "folder" ? "the repository its PRD will live in, even when the build ends up changing several. Pick that repository first" : "this repository";
  return "NOT LISTED? Bring your source material in Close Kiln starts from source material committed in " + where + ". That is a brief in your own words, with mockups or a prototype for anything that has a screen, an intake record made from transcripts and documents, or a planned PRD in an initiative. Feedback folders in source-material/ are not listed. " +
    "Getting it there is a conversation about what you have and what you meant, so it happens in your own agent session and not in Kiln. Open Claude Code or Codex in " + (repo ? "this repository. From a terminal, this does it. " + sessionCommand(repo) + " Copy command For Codex, type codex in place of claude" : "the repository this work belongs to") + ". Paste this, and finish its last line with what you have and where it is. Use the Enso Method's requirements-intake skill. I have something new to build in this repository. Help me bring what I have into source-material/, commit it on " + (scope === "folder" ? "the shared branch" : "develop") + ", and stop there. Kiln will take it from the PRD on. What I have and where it is: Copy prompt When the session commits it, it appears under Ready to start. This page updates by itself, and Kiln takes it from the PRD on. HOW MUCH IS ENOUGH Several paragraphs on what you want and why, and screens wherever there is something to look at. Everything Kiln writes afterwards is only as good as this. Already know the folder? kiln run source-material/<name> opens it directly.";
}
const panelWords = (page: { evaluate<T>(expression: string): Promise<T> }) => page.evaluate<string>(`document.querySelector("section.panel").innerText`).then(text => text.replace(/\s+/g, " ").trim());

async function openFromHome(homeAddress: string, itemId: string, action: string, options: { details?: string[]; absent?: string[] } = {}) {
  chrome ??= await launchChrome();
  const page = await chrome.open(homeAddress);
  const selector = `li[data-item=${JSON.stringify(itemId)}] button[data-open]`;
  const button = `document.querySelector(${JSON.stringify(selector)})`;
  await page.waitFor(`${button}?.textContent.trim() === ${JSON.stringify(action)} && !${button}.disabled`);
  for (const detail of options.details ?? []) expect(await page.evaluate(`${button}.closest("li").innerText`)).toContain(detail);
  for (const detail of options.absent ?? []) expect(await page.evaluate(`${button}.closest("li").innerText`)).not.toContain(detail);
  await page.click(selector);
  // The run shows in the home screen's own tab, and no other tab or window opens (AC-NAV-01).
  await page.waitFor(`location.href !== ${JSON.stringify(homeAddress)} && location.protocol === "http:"`, 30_000).catch(async error => {
    throw new Error(`${action} did not open a run for ${itemId}. The Home page reads: ${await page.evaluate("document.body.innerText")}`, { cause: error });
  });
  const opened = await page.evaluate<string>("location.href");
  expect(new URL(opened).origin).not.toBe(new URL(homeAddress).origin);
  expect(await page.popupUrls()).toEqual([]);
  // Once the home has told the run about itself, the run's page leads back with All work and counts what the home lists (AC-NAV-02, AC-NAV-03).
  await page.waitFor(`document.querySelector("[data-all-work]")?.href === ${JSON.stringify(homeAddress)}`, 30_000);
  expect(await page.evaluate<string>(`document.querySelector('[data-testid="counts"]').getAttribute("href")`)).toBe(homeAddress);
  // The counts are the home's own, whatever repository filter it shows (AC-NAV-03).
  const homeToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(homeAddress)).text())![1]!;
  const homeCounts = async () => countsText(((await (await fetch(`${new URL(homeAddress).origin}/api/home/list`, { headers: { "X-Kiln-Token": homeToken } })).json()) as HomeList).counts);
  await waitFor(async () => await page.evaluate<string>(`document.querySelector('[data-testid="counts"]').textContent`) === await homeCounts(), 20_000);
  // Back returns to the list with the line ready to open again, never stuck on "Opening…".
  await page.navigate("history.back()");
  await page.waitFor(`location.href === ${JSON.stringify(homeAddress)} && ${button}?.textContent.trim() === ${JSON.stringify(action)} && !${button}.disabled`, 20_000);
  await page.close();
  return opened;
}

it("lists each item in one place by file names and Git, keeps the list current, and opens an item in a Kiln of its own (AC-HOME-01 to 08, 12, 13)", async () => {
  sandbox = createSandbox();
  const skill = join(sandbox.env.CLAUDE_CONFIG_DIR!, "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  const shop = repository("acme-shop");
  const repo = shop.path;
  // Ready to start: a brief, an intake record and two planned PRDs, one of which waits for the other's build.
  commitFiles(sandbox, repo, "source-material/gift-card-balance", { "gift-card-balance-brief.md": "# Gift card balance lookup: Business Intent\n\nText.\n" });
  commitFiles(sandbox, repo, "source-material/wholesale-price-lists", { "wholesale-price-lists-requirements-intake.md": "# Requirements intake: Wholesale price lists\n" });
  commitFiles(sandbox, repo, "docs/initiatives/loyalty-program", {
    "loyalty-program-initiative-prds.md": "# Loyalty program Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Points earning](loyalty-program-prd-contracts.md#points-earning) | None | planned |\n| 2 | [Redemption](loyalty-program-prd-contracts.md#redemption) | Points earning | planned |\n",
    "loyalty-program-prd-contracts.md": "## Points earning\n\n**PRD directory, when written:** `docs/prds/points-earning`\n\n## Redemption\n\n**PRD directory, when written:** `docs/prds/redemption`\n",
  });
  // Not listed: material a PRD was written from, and a stakeholder's feedback (Kiln Home Unrecognized Source Folders AC-FOLDER-02).
  commitFiles(sandbox, repo, "source-material/saved-addresses", { "saved-addresses-brief.md": "# Brief: Saved addresses\n" });
  commitFiles(sandbox, repo, "source-material/acme-feedback-2026-11-03", { "notes.md": "Notes\n" });
  // Folded: a PRD with requirements but no phase plan. Not listed: a PRD with every phase built.
  commitFiles(sandbox, repo, "docs/changes/saved-addresses", { "saved-addresses-prd.md": "# PRD: Saved addresses\n" });
  commitFiles(sandbox, repo, "docs/prds/customer-returns", { "customer-returns-prd.md": PRD, "technical-design.md": DESIGN, ...Object.fromEntries(Object.entries(PHASES).map(([file, text]) => [file, closed(text)])) });
  // Under way: a PRD with a phase not yet built, and one started by hand on a branch that hasn't merged.
  commitFiles(sandbox, repo, "docs/prds/order-export", { "order-export-prd.md": "# PRD: Order export\n", "technical-design.md": DESIGN, ...PHASES });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "prd/return-labels");
  commitFiles(sandbox, repo, "docs/changes/return-labels", { "return-labels-prd.md": "# PRD: Return labels\n" });
  git(sandbox, repo, "push", "-q", "-u", "origin", "prd/return-labels");
  // Under way too: a PRD with every phase built, still on its unmerged branch; Under way's row comes before Not listed.
  git(sandbox, repo, "switch", "-q", "-c", "prd/data-viewer", "develop");
  commitFiles(sandbox, repo, "docs/prds/data-viewer", { "data-viewer-prd.md": "# PRD: Data viewer\n", "technical-design.md": DESIGN, ...Object.fromEntries(Object.entries(PHASES).map(([file, text]) => [file, closed(text)])) });
  // Both whole-PRD audits done by hand: only the merge is left (AC-READ-02).
  commitWholePrdAudits(sandbox, repo, "docs/prds/data-viewer");
  // Not ready yet: a brief committed only on a branch of its own, not on the shared branch.
  git(sandbox, repo, "switch", "-q", "-c", "feature/promo-codes", "develop");
  commitFiles(sandbox, repo, "source-material/promo-codes", { "promo-codes-brief.md": "# Brief: Promo codes\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  // Not ready yet: a brief not committed, and an intake not finished.
  mkdirSync(join(repo, "source-material/email-digest"), { recursive: true });
  writeFileSync(join(repo, "source-material/email-digest/email-digest-brief.md"), "# Brief: Email digest\n");
  mkdirSync(join(repo, "source-material/store-locator/received"), { recursive: true });
  writeFileSync(join(repo, "source-material/store-locator/received/call.txt"), "transcript\n");

  const calls = () => readJsonLines<{ prompt: string }>(join(sandbox!.root, "home-sessions.json.calls.jsonl"))
    .filter(call => !call.prompt.startsWith("Read the installed Enso Method's requirements plan"));
  let stoppedId = "";
  // Run from a folder deep inside the repository: the whole repository is covered (AC-HOME-08).
  const { code, out } = await home(join(repo, "docs/prds"), async (page, output) => {
    const list = await settledList(page);
    expect(list.scope).toMatchObject({ kind: "repository", name: "acme-shop", sharedBranch: "develop" });
    const titles = (items: HomeList["ready"]) => items.map(item => item.title);
    expect(titles(list.ready).sort()).toEqual(["Gift card balance lookup", "Loyalty program: Points earning", "Loyalty program: Redemption", "Wholesale price lists"]);
    expect(list.ready.find(item => item.title === "Gift card balance lookup")).toMatchObject({ kind: "brief", path: "source-material/gift-card-balance", where: "source-material/gift-card-balance/" });
    expect(list.ready.find(item => item.title === "Loyalty program: Redemption")).toMatchObject({ kind: "planned_prd", path: "docs/initiatives/loyalty-program/redemption", buildWaitsFor: ["Points earning"], nextStep: { title: "Source material ready" } });
    expect(list.notReady.map(item => [item.title, item.nextStep?.title])).toEqual(expect.arrayContaining([
      ["Email digest", "A brief not yet committed on develop. Commit it there and it moves up."],
      ["Store locator", "Write the intake record"],
    ]));
    expect(list.notReady.find(item => item.title === "Promo codes")?.nextStep?.title).toBe("A brief not yet committed on develop, only on feature/promo-codes. Commit it there and it moves up.");
    expect(list.notReady).toHaveLength(3);
    // Every phase built on a branch not merged, with no run: only the merge is left (AC-GROUP-01, AC-GROUP-02).
    expect(list.needsYou.map(item => [item.title, item.state?.kind, item.nextStep?.title])).toEqual([["Data viewer", "ready_to_merge", "Merge prd/data-viewer into develop"]]);
    expect(list.workingNow).toEqual([]);
    expect(titles(list.idle).sort()).toEqual(["Order export", "Return labels", "Saved addresses"]);
    expect(list.idle.find(item => item.title === "Return labels")).toMatchObject({ branch: { name: "prd/return-labels", marks: ["not_merged"] }, startBranch: "prd/return-labels", state: { kind: "not_running" }, button: "open", nextStep: { title: "PRD written, no technical design yet" } });
    // A leaf closed puts it in the build: the first leaf not closed is next, with phases built out of how many (Kiln Home Next Step AC-NEXT-02, AC-PATH-03).
    const orderExport = list.idle.find(item => item.title === "Order export")!;
    expect(orderExport.nextStep).toMatchObject({ detail: "1 of 4 phases built" });
    expect(Object.values(statuses(orderExport)).filter(status => status === "next")).toHaveLength(1);
    // Every leaf closed on develop: Finished, folded at the end with its phases and where it merged (AC-DONE-01, AC-DONE-02).
    expect(list.finished.map(item => [item.title, item.finished?.phases, item.finished?.sharedBranch, item.track])).toEqual([["Customer returns", 4, "develop", undefined]]);
    expect(list.counts).toEqual({ needsYou: 1, working: 0 });

    // Source material committed while the page is open appears under Ready to start, pushed to the open page (AC-HOME-07).
    const pushed = page.events();
    await waitFor(() => pushed().includes("event: home"));
    writeFileSync(join(repo, "source-material/store-locator/store-locator-requirements-intake.md"), "# Requirements intake: Store locator\n");
    // Its whole folder is committed: a folder with uncommitted changes stays Not ready yet (AC-HOME-03).
    git(sandbox!, repo, "add", "source-material/store-locator");
    git(sandbox!, repo, "commit", "-qm", "intake record");
    await waitFor(() => pushed().split("event: home").some(event => event.includes("\"title\":\"Store locator\"") && event.split("\"notReady\"")[0]!.includes("\"title\":\"Store locator\"")), 20_000);
    expect((await page.list()).ready.some(item => item.title === "Store locator")).toBe(true);
    expect((await page.list()).notReady.map(item => item.title).sort()).toEqual(["Email digest", "Promo codes"]);

    // A folder Kiln can't start from that is only on disk in another worktree: a file added there reaches the open list,
    // with nothing else changing (Kiln Home Unrecognized Source Folders AC-FIX-06).
    {
      const linked = join(sandbox!.root, "acme-shop-notes");
      git(sandbox!, repo, "worktree", "add", "-q", "--detach", linked, "develop");
      mkdirSync(join(linked, "source-material/supplier-notes"), { recursive: true });
      writeFileSync(join(linked, "source-material/supplier-notes/call.md"), "Call\n");
      const files = async () => (await page.list()).notReady.find(item => item.path === "source-material/supplier-notes")?.unstartable?.files;
      await waitFor(async () => (await files())?.length === 1, 20_000);
      writeFileSync(join(linked, "source-material/supplier-notes/email.md"), "Email\n");
      await waitFor(async () => (await files())?.length === 2, 20_000);
      expect(await files()).toEqual(["call.md", "email.md"]);
      // Saving a file that already had changes moves the line's Last changed on the open page (Kiln Home Find Your Work AC-RECENT-01).
      // A whole second: Node stores a time with milliseconds a hair early, and it would read back a millisecond short.
      const saved = new Date(Math.ceil((Date.now() + 60_000) / 1000) * 1000);
      writeFileSync(join(linked, "source-material/supplier-notes/email.md"), "Email, edited\n");
      utimesSync(join(linked, "source-material/supplier-notes/email.md"), saved, saved);
      await waitFor(() => pushed().includes(`"lastChanged":"${saved.toISOString()}"`), 20_000);
      git(sandbox!, repo, "worktree", "remove", "--force", linked);
      await waitFor(async () => (await files()) === undefined, 20_000);
    }

    // kiln run's refusal comes back for the line, in kiln run's words: for source material, its own folder line, once
    // (Kiln Start Uncommitted Files AC-DIRTY-01, AC-DIRTY-04). The other material uncommitted in the checkout isn't named (AC-DIRTY-02).
    {
      const gift = (await page.list()).ready.find(item => item.title === "Gift card balance lookup")!;
      const draft = join(repo, gift.path, "draft.md");
      writeFileSync(draft, "not committed\n");
      const refused = await page.open(gift.id);
      expect(refused.status).toBe(502);
      expect(refused.body.reason).toContain(`Commit the changes under ${gift.path} on develop:`);
      expect(refused.body.reason).toContain(`${gift.path}/draft.md`);
      expect(refused.body.reason).not.toContain("has uncommitted changes in");
      expect(refused.body.reason).not.toContain("email-digest");
      rmSync(draft);
      // The draft made the folder Not ready yet; it moves back up once the home has read it again.
      await waitFor(async () => (await page.list()).ready.some(item => item.id === gift.id), 20_000);
    }
    // Review and start opens the item in a Kiln of its own, at its own address, and the home starts nothing itself (AC-HOME-05).
    const gift = (await page.list()).ready.find(item => item.title === "Gift card balance lookup")!;
    const opened = await openFromHome(page.address, gift.id, "Review and start");
    expect(opened).toMatch(/\/gift-card-balance$/);
    expect((await fetch(opened)).status).toBe(200);
    expect(output()).toContain("Gift card balance lookup · ");
    // The home screen has said its own version, so a run it starts leaves its line out (AC-START-09).
    expect(output()).not.toMatch(/Gift card balance lookup · Kiln \d/);
    // Opened again, it goes to the same Kiln rather than starting a second.
    expect((await page.open(gift.id)).body.address).toBe(opened);
    expect((await openedRun(opened).then(run => run.snapshot())).feature.state).toBe("not_started");
    expect((await page.list()).ready.some(item => item.id === gift.id)).toBe(true);
    expect(calls()).toEqual([]);
    // Opened while other material in the checkout was uncommitted, and nothing said about it (Kiln Start Uncommitted Files AC-DIRTY-02).
    expect(output()).not.toContain("email-digest");
    rmSync(join(repo, "source-material/email-digest"), { recursive: true });
  });
  expect(code).toBe(130);
  expect(out).toContain("Kiln's home screen stopped.");
  // Ctrl+C stopped the Kiln it started too.
  expect(out).toContain("Gift card balance lookup · Kiln stopped.");

  // Open opens the hand-authored PRD in its own Kiln on its existing branch.
  await home(repo, async page => {
    const labels = (await page.list()).idle.find(item => item.title === "Return labels")!;
    const continued = await openFromHome(page.address, labels.id, "Open");
    expect(continued).toMatch(/\/return-labels$/);
    const labelsRun = await openedRun(continued);
    expect(await labelsRun.snapshot()).toMatchObject({ feature: { state: "not_started" }, settings: { featureBranch: "prd/return-labels" } });
    // Opening it moves nothing: still Idle, now open with Start not yet pressed (AC-GROUP-05, AC-GROUP-04).
    await waitFor(async () => (await page.list()).idle.some(item => item.id === labels.id && item.state?.kind === "not_started"));
    expect(calls()).toEqual([]);
    // Only an explicit Start on that PRD's page begins work.
    await waitFor(async () => {
      const { settings, requirements } = await labelsRun.snapshot();
      return settings.baseCheck === "ok" && !settings.models.problem && !!requirements?.start?.previewId;
    });
    const started = await labelsRun.start((await labelsRun.snapshot()).requirements!.start!.previewId);
    expect(started.status, await started.text()).toBe(200);
    await waitFor(async () => (await labelsRun.snapshot()).feature.state === "needs_you");
    // Stopped at Needs you, it moves there, saying which activity stopped (AC-GROUP-02).
    await waitFor(async () => (await page.list()).needsYou.some(item => item.title === "Return labels" && item.state?.kind === "needs_you"));
    stoppedId = (await page.list()).needsYou.find(item => item.title === "Return labels")!.id;
    expect((await page.open(stoppedId)).body.address).toBe(continued);
    expect(calls()).toHaveLength(1);
  });

  // Open also restores a saved run whose Kiln is no longer live, without resuming it.
  // The Kiln it starts reads Git slowly, so the home lists the line while that Kiln can't answer yet.
  // Slowly only until a sample shows the line as starting: a running Kiln's status reads Git too, and one that
  // takes longer than the home's two-second probe is a Kiln whose state can't be read, which isn't the case checked here.
  const slowGit = join(sandbox.root, "slow-git");
  const slow = join(sandbox.root, "git-is-slow");
  mkdirSync(slowGit);
  writeFileSync(slow, "");
  writeFileSync(join(slowGit, "git"), `#!/bin/sh\n[ -e '${slow}' ] && sleep 0.2\nexec '${execFileSync("which", ["git"], { encoding: "utf8" }).trim()}' "$@"\n`, { mode: 0o755 });
  await home(repo, async page => {
    // A stop saved in the record keeps it under Needs you with no Kiln running (technical design, "Placing").
    const labels = (await page.list()).needsYou.find(item => item.id === stoppedId)!;
    expect(labels).toMatchObject({ title: "Return labels", state: { kind: "needs_you" } });
    // Opening it moves nothing: while the Kiln this home is starting can't answer, the line stays under Needs you (AC-GROUP-05).
    // Setting another line aside and back rebuilds the list meanwhile, so each sample is a fresh build, not the list before the open.
    const other = allLines(await page.list()).find(item => item.canSetAside)!;
    const seen: string[] = [];
    let opening = true;
    const watch = (async () => {
      for (let aside = true; opening; aside = !aside) {
        expect((await page.post(aside ? "set-aside" : "put-back", other.id)).status).toBe(200);
        const line = allLines(await page.list()).find(item => item.id === labels.id);
        seen.push(`${line?.group}:${line?.starting ? "starting" : line?.state?.kind}`);
        if (line?.starting) rmSync(slow, { force: true });
      }
      await page.post("put-back", other.id);
    })();
    const again = await openFromHome(page.address, labels.id, "Open").finally(() => { opening = false; });
    await watch;
    expect(seen).toContain("needsYou:starting");
    expect(seen.filter(one => !one.startsWith("needsYou:"))).toEqual([]);
    expect(again).toMatch(/\/return-labels$/);
    expect((await openedRun(again).then(run => run.snapshot())).feature.state).toBe("needs_you");
    expect(calls()).toHaveLength(1);
  }, [], { PATH: [slowGit, env().PATH].join(delimiter) });

  // An item whose Kiln can't start says why: here a PRD refinement part-way through (AC-BEGIN-04).
  // The refinement runs in the branch's own worktree, where its state file sits beside the PRD.
  const refining = join(sandbox.root, "invoice-export-worktree");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "prd/invoice-export", refining, "develop");
  commitFiles(sandbox, refining, "docs/changes/invoice-export", { "invoice-export-prd.md": "# PRD: Invoice export\n" });
  writeFileSync(join(refining, "docs/changes/invoice-export/invoice-export-prd-refinement-state.md"), "round 1\n");
  await home(repo, async (page) => {
    const invoice = allLines(await page.list()).find(item => item.title === "Invoice export")!;
    const refused = await page.open(invoice.id);
    expect(refused.status).toBe(502);
    expect(refused.body.reason).toContain(`The PRD refinement is part-way through in ${refining}`);
  });
});

it("opens a quiet PRD from Idle in its own Kiln (AC-GROUP-01, AC-GROUP-04)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-18T12:00:00Z";
  commitFiles(sandbox, repo, "docs/changes/saved-addresses", { "saved-addresses-prd.md": "# PRD: Saved addresses" });
  // The Kiln the home starts may open a browser: stand-ins for the system's openers record any call (AC-NAV-01).
  const openers = join(sandbox.root, "openers");
  const opened = join(sandbox.root, "openers-called.txt");
  mkdirSync(openers);
  for (const name of ["open", "xdg-open"]) writeFileSync(join(openers, name), `#!/bin/sh\necho "$0 $*" >> '${opened}'\n`, { mode: 0o755 });
  const childEnv = { KILN_NO_BROWSER: "", PATH: [openers, env().PATH].join(delimiter) };
  await home(repo, async page => {
    const [saved] = (await page.list()).idle;
    expect(saved).toMatchObject({ title: "Saved addresses", lastChanged: sameInstant("2026-11-18T12:00:00Z") });
    const address = await openFromHome(page.address, saved!.id, "Open", { details: ["PRD written, no technical design yet"], absent: ["Not running"] });
    expect(new URL(address).pathname).toBe("/saved-addresses");
    expect((await (await openedRun(address)).snapshot()).feature.state).toBe("not_started");
    // The run showed in the home's tab, and its Kiln opened no tab or window of its own.
    expect(existsSync(opened)).toBe(false);
  }, [], childEnv);
});

it("opens an intake record from its source heading, file and kind on Home (AC-HOME-02)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  const folder = "source-material/wholesale-price-lists";
  const file = "wholesale-price-lists-requirements-intake.md";
  commitFiles(sandbox, repo, folder, { [file]: "# Requirements intake: Dealer pricing" });
  await home(repo, async page => {
    const [intake] = (await page.list()).ready;
    expect(intake).toMatchObject({ title: "Dealer pricing", kind: "intake", where: folder + "/" });
    const opened = await openFromHome(page.address, intake!.id, "Review and start", { details: ["Dealer pricing", "Intake record"] });
    const snapshot = await (await openedRun(opened)).snapshot();
    expect(snapshot.feature.state).toBe("not_started");
    expect(snapshot.requirements?.origin).toMatchObject({ kind: "intake", path: folder });
  });
});

it("starts a planned PRD and its first build phase while its built dependency is still outside production (AC-BEGIN-01, AC-HOME-02)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  const method = join(sandbox.env.CLAUDE_CONFIG_DIR!, "skills/using-the-enso-method");
  mkdirSync(method, { recursive: true });
  writeFileSync(join(method, "SKILL.md"), "# Test method");
  const initiative = "docs/initiatives/shifts";
  const listFile = "shifts-initiative-prds.md";
  commitFiles(sandbox, repo, initiative, {
    [listFile]: "# Shifts Initiative PRDs\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Scanner](../../prds/scanner/scanner-prd.md) | none | built |\n| 2 | [Warehouse counts](contracts.md#counts) | Scanner | planned |\n| 3 | [Rotas](contracts.md#rotas) | None | planned |",
    "contracts.md": "## Counts\n**PRD directory, when written:** `docs/prds/box-count`\n\n## Rotas\n**PRD directory, when written:** `docs/prds/rotas`",
  });
  commitFiles(sandbox, repo, "docs/prds/scanner", { "scanner-prd.md": "# PRD: Scanner", "phase-1-scanner.md": closed("# Phase 1: Scanner") });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  saveRun(repo, "scanner", "Scanner", record => { record.completedAt = "2026-11-02T10:00:00Z"; });
  await home(repo, async page => {
    const dir = "docs/prds/box-count";
    const { ready } = await page.list();
    const independent = ready.find(item => item.path === initiative + "/rotas");
    expect(independent).toMatchObject({ title: "Shifts: Rotas", nextStep: { title: "Source material ready" } });
    expect(independent).not.toHaveProperty("buildWaitsFor");
    const planned = ready.find(item => item.path === initiative + "/box-count")!;
    expect(planned).toMatchObject({ title: "Shifts: Warehouse counts", kind: "planned_prd", where: initiative + "/", buildWaitsFor: ["Scanner"] });
    const address = await openFromHome(page.address, planned.id, "Review and start", { details: ["Shifts: Warehouse counts", "Planned PRD", "Its build waits for Scanner."] });
    expect(new URL(address).pathname).toBe("/box-count");
    const run = await openedRun(address);
    const snapshot = await run.snapshot();
    expect(snapshot.feature.state).toBe("not_started");
    expect(snapshot.requirements?.origin).toMatchObject({ kind: "planned_prd", path: initiative + "/box-count" });
    expect(snapshot.settings.featureBranch).toBe("feature/box-count");
    const report = (skill: string) => ({ result: "```kiln-report\n" + JSON.stringify({
      kilnReport: 1, finished: true, ran: [{ skill, title: skill }], prdDirectory: dir,
      milestones: [{ name: "requirements_finished", by: "this_session" }], next: { kind: "build", title: "Build", skill: "implement-from-requirements", reaches: [] },
    }) + "\n```" });
    writeFileSync(join(sandbox!.root, "home-sessions.json"), JSON.stringify({ sessions: [
      { actions: [{ write: { path: dir + "/box-count-prd.md", content: PRD } }, { write: { path: dir + "/technical-design.md", content: DESIGN } },
        { write: { path: dir + "/phase-1-count.md", content: "# Phase 1: Count boxes\n\n## Acceptance criteria covered\nAC-RET-01\n" } }, { commit: "Plan counts" }, report("phase-split"), { exit: 0 }] },
      { actions: [{ write: { path: dir + "/box-count-stakeholder-review.html", content: "<h1>Count boxes</h1>" } }, { commit: "Review counts" }, report("stakeholder-review-package"), { exit: 0 }] },
      { actions: [{ result: "Need sample counts." }, { exit: 0 }] },
    ] }));
    const startPage = await chrome!.open(address);
    await startPage.waitFor('document.querySelector(\'[data-action="start"]\')?.disabled === false');
    await startPage.click('[data-action="start"]');
    await waitFor(async () => {
      const current = await run.snapshot();
      if (current.feature.state === "needs_you") throw new Error(JSON.stringify(current.needsYou));
      return current.requirements?.review?.kind === "final";
    }, 60_000); // The planning and review sessions run first; on a busy machine they take over 20 seconds.
    await startPage.close();
    await waitFor(async () => (await run.status()).controls.some(control => control.name === "start-build" && control.available));
    const build = await run.startBuild((await run.status()).status_token);
    expect(build.status, await build.text()).toBe(200);
    await waitFor(async () => (await run.snapshot()).needsYou?.phaseId === "1");
    expect(readJsonLines<{ prompt: string }>(join(sandbox!.root, "home-sessions.json.calls.jsonl")).at(-1)?.prompt).toContain("phase-1-count.md");
  });
});

it("covers each repository directly inside a folder in one list, naming its repository and those with nothing found, and says the folder it runs from (AC-HOME-09, AC-HOME-10, AC-HOME-11; Kiln Home Find Your Work AC-WHERE-01)", async () => {
  sandbox = createSandbox();
  const folder = join(sandbox.root, "acme");
  mkdirSync(folder);
  const make = (name: string) => {
    const origin = createGithubOrigin(sandbox!, "acme", name);
    const path = createRepository(sandbox!, join("acme", name), origin.url);
    git(sandbox!, path, "push", "-qu", "origin", "develop");
    return path;
  };
  const shop = make("acme-shop");
  const docs = make("acme-docs");
  const admin = make("acme-admin");
  const ops = make("acme-ops");
  commitFiles(sandbox, docs, "source-material/acme-feedback-2026-11-03", { "notes.md": "Loose feedback only." });
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-22T12:00:00Z";
  commitFiles(sandbox, ops, "docs/prds/restock", { "restock-prd.md": "# PRD: Restock", "phase-1-stock.md": "# Phase 1: Restock\n\n## Acceptance criteria covered\nAC-1" });
  commitFiles(sandbox, ops, "source-material/stock", { "stock-brief.md": "# Brief: Stock counts" });
  const nested = createRepository(sandbox, "acme/archive/older", createGithubOrigin(sandbox, "acme", "older").url);
  commitFiles(sandbox, nested, "source-material/hidden", { "hidden-brief.md": "# Brief: Nested item" });
  mkdirSync(join(folder, "plain-folder"));
  commitFiles(sandbox, shop, "source-material/gift-card-balance", { "gift-card-balance-brief.md": "# Brief: Gift card balance lookup\n" });
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-01T12:00:00Z";
  // A PRD that changes several repositories is listed once, under the one holding its documents.
  commitFiles(sandbox, shop, "docs/prds/customer-returns", { "customer-returns-prd.md": PRD, "technical-design.md": DESIGN, "phase-1-intake.md": "# Phase 1: Intake\n\n**Repositories:** acme-shop, acme-admin\n\n## Acceptance criteria covered\nAC-1\n" });
  saveRun(shop, "customer-returns", "Customer returns", record => {
    const at = "2026-11-01T10:30:00Z";
    record.phases["1"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at, checkedAt: at, checks: [] } };
    record.repositories.push({ name: "acme-admin", kind: "named", github: "acme/acme-admin", mainCheckoutPath: admin, baseBranch: "develop", worktreePath: join(sandbox!.root, "worktrees/acme-admin") });
  });
  // A linked worktree inside the folder counts as its main checkout's repository, never as a second one.
  git(sandbox, shop, "worktree", "add", "-q", "-b", "feature/side", join(folder, "acme-shop-side"));
  // The person's home folder holds the folder, so the header shows it under "~" (Kiln Home Find Your Work AC-WHERE-01).
  sandbox.env.HOME = sandbox.root;
  await home(folder, async (page) => {
    // A second kiln for the same scope, of the same build, opens the first one's address, says which Kiln it is and where, and exits (AC-HOME-01; Kiln One Home Screen AC-ONE-05).
    let second = "";
    let opened = "";
    const code = await runKilnCommand([], { cwd: folder, env: env(), stdout: { write: (text: string) => (second += text) }, stderr: { write: (text: string) => (second += text) }, openBrowser: async (url: string) => { opened = url; return { kind: "opened" as const }; } });
    expect(code).toBe(0);
    expect(second).toMatch(new RegExp(`^Kiln's home screen for acme is already running at http://127\\.0\\.0\\.1:\\d+/home\nIt runs Kiln ${VERSION.replaceAll(".", "\\.")} · dev, and started .*as process ${process.pid}\\.\n$`));
    expect(second).toContain(opened);
    let refused = "";
    expect(await runKilnCommand(["new", "docs/prds/x"], { cwd: folder, env: env(), stdout: { write: () => undefined }, stderr: { write: (text: string) => (refused += text) } })).toBe(2);
    expect(refused).toBe("kiln: kiln new takes no arguments.\nUsage: kiln new\nUse kiln new --help for details.\n");
    const list = await page.list();
    expect(list.scope).toMatchObject({ kind: "folder", name: "acme", repositories: ["acme-admin", "acme-docs", "acme-ops", "acme-shop"], nothingFound: ["acme-admin", "acme-docs"] });
    expect(list.runsFrom).toEqual({ path: folder, shown: join("~", "acme"), startedAt: expect.any(String) });
    expect(list.ready.map(item => [item.repository, item.title])).toEqual([["acme-ops", "Stock counts"], ["acme-shop", "Gift card balance lookup"]]);
    // The run stopped in phase 1 is Needs you; the PRD with a phase open and no run is Idle.
    expect([...list.needsYou, ...list.workingNow, ...list.idle].map(item => [item.repository, item.group, item.title, item.alsoChanges])).toEqual([["acme-shop", "needsYou", "Customer returns", ["acme-admin"]], ["acme-ops", "idle", "Restock", []]]);
    chrome = await launchChrome();
    const browser = await chrome.open(page.address);
    const titles = "Array.from(document.querySelectorAll('li[data-item] [data-title]'), el => el.textContent).sort()";
    await browser.waitFor("document.querySelectorAll('li[data-item]').length === 4");
    expect(await browser.evaluate(titles)).toEqual(["Customer returns", "Gift card balance lookup", "Restock", "Stock counts"]);
    const filter = "nav.filters button";
    const shopIndex = await browser.evaluate<number>(`Array.from(document.querySelectorAll('${filter}')).findIndex(el => el.textContent.includes('acme-shop'))`);
    expect(shopIndex).toBeGreaterThan(0);
    await browser.click(`${filter}:nth-child(${shopIndex + 1})`);
    expect(await browser.evaluate(titles)).toEqual(["Customer returns", "Gift card balance lookup"]);
    await browser.click(`${filter}:first-child`);
    expect(await browser.evaluate(titles)).toEqual(["Customer returns", "Gift card balance lookup", "Restock", "Stock counts"]);
    await browser.close();
  });
  // With nothing found, the screen leads with bringing source material in (AC-HOME-11): the list is empty.
  await home(join(folder, "acme-docs"), async (page) => {
    const list = await page.list();
    expect(allLines(list)).toEqual([]);
    expect(list.scope.nothingFound).toEqual(["acme-docs"]);
  }, ["new"]);
});

// Catches a Working now count that never counts (a fixed zero), and counts taken from the filtered list rather than the whole home (AC-NAV-03).
it("counts a line that needs the person and a run that works, across a folder, whatever repository it is filtered to (AC-NAV-03)", async () => {
  sandbox = createSandbox();
  const folder = join(sandbox.root, "acme");
  mkdirSync(folder);
  const make = (name: string) => {
    const path = createRepository(sandbox!, join("acme", name), createGithubOrigin(sandbox!, "acme", name).url);
    git(sandbox!, path, "push", "-qu", "origin", "develop");
    return path;
  };
  const shop = make("acme-shop");
  const ops = make("acme-ops");
  const docs = make("acme-docs");
  // acme-shop: a run stopped for the person. acme-ops: a run started with kiln run, working. acme-docs: neither.
  commitFiles(sandbox, shop, "docs/prds/customer-returns", { "customer-returns-prd.md": PRD, "technical-design.md": DESIGN, ...PHASES });
  saveRun(shop, "customer-returns", "Customer returns", record => {
    const at = "2026-11-01T10:30:00Z";
    record.phases["1"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at, checkedAt: at, checks: [] } };
  });
  commitFiles(sandbox, ops, "docs/prds/stock-alerts", { "stock-alerts-prd.md": PRD.replace("# PRD: Customer returns", "# PRD: Stock alerts"), "technical-design.md": DESIGN, ...PHASES });
  git(sandbox, ops, "push", "-q", "origin", "develop");
  commitFiles(sandbox, docs, "source-material/style-guide", { "style-guide-brief.md": "# Brief: Style guide\n" });
  const release = join(sandbox.root, "release");
  const scenario = join(sandbox.root, "ops-sessions.json");
  writeFileSync(scenario, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, { exit: 0 }] }] }));
  const own = kilnProcess(ops, ["run", "docs/prds/stock-alerts"], { ...env(), KILN_STANDIN_SCENARIO: scenario, KILN_PORT_RANGE: await reservePortRange() });
  try {
    await waitFor(() => /http:\/\/127\.0\.0\.1:\d+\/stock-alerts/.test(own.out()), 30_000);
    const runAddress = /(http:\/\/127\.0\.0\.1:\d+\/stock-alerts)/.exec(own.out())![1]!;
    const runOrigin = new URL(runAddress).origin;
    const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(runAddress)).text())![1]!;
    // Start is refused until Kiln has read the agents' models, as the page's button waits for.
    await waitFor(async () => (await fetch(`${runOrigin}/api/start`, { method: "POST", headers: { "X-Kiln-Token": runToken, Origin: runOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ refinementConfirmed: true }) })).status === 200, 30_000);
    await home(folder, async page => {
      await waitFor(async () => (await page.list()).workingNow.length === 1, 30_000);
      const list = await page.list();
      expect(list.needsYou.map(item => [item.repository, item.title])).toEqual([["acme-shop", "Customer returns"]]);
      expect(list.workingNow.map(item => [item.repository, item.title])).toEqual([["acme-ops", "Stock alerts"]]);
      expect(list.counts).toEqual({ needsYou: 1, working: 1 });
      chrome = await launchChrome();
      const browser = await chrome.open(page.address);
      const counts = `document.querySelector('[data-testid="counts"]')`;
      await browser.waitFor(`${counts}?.textContent === "1 needs you · 1 working"`, 20_000);
      expect(await browser.evaluate<string>(`${counts}.href`)).toBe(page.address);
      // Filtered to acme-docs, which has neither, the header still counts the whole home.
      const docsIndex = await browser.evaluate<number>(`Array.from(document.querySelectorAll("nav.filters button")).findIndex(el => el.textContent.includes("acme-docs"))`);
      expect(docsIndex).toBeGreaterThan(0);
      await browser.click(`nav.filters button:nth-child(${docsIndex + 1})`);
      await browser.waitFor(`Array.from(document.querySelectorAll("li[data-item] [data-title]"), el => el.textContent).join() === "Style guide"`, 10_000);
      expect(await browser.evaluate<string>(`${counts}.textContent`)).toBe("1 needs you · 1 working");
      // Pressing it shows the home screen.
      await browser.click('[data-testid="counts"]');
      await browser.waitFor(`location.href === ${JSON.stringify(page.address)} && document.querySelectorAll("li[data-item]").length > 0`, 20_000);
      await browser.close();
    });
  } finally {
    writeFileSync(release, "go");
    own.child.kill("SIGINT");
    await own.exited;
  }
});

it("copies the intake prompt and shows a newly committed brief on the open Home page (AC-HOME-06, AC-HOME-07)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  // The empty page shows the intake panel once the plan read has settled.
  knownTwoStageMethod();
  await home(repo, async homePage => {
    chrome = await launchChrome();
    const page = await chrome.open(homePage.address);
    await page.waitFor("document.querySelector('section.panel pre.prompt')");
    expect(await page.evaluate("document.querySelector('section.panel .eyebrow').textContent")).toBe("Start here");
    // Capture the browser clipboard write without replacing the person's clipboard.
    await page.evaluate("navigator.clipboard.writeText = async text => { window.copiedPrompt = text; }; window.sameDocument = true");
    // Step one's command changes to this repository and starts the agent; step two's prompt ends with the line the person finishes.
    await page.click("section.panel .steps li:nth-child(1) button");
    expect(await page.evaluate("window.copiedPrompt")).toBe(sessionCommand(repo));
    expect(sessionCommand(repo)).toContain(repo);
    await page.click("section.panel .steps li:nth-child(2) button");
    expect(await page.evaluate("window.copiedPrompt")).toBe("Use the Enso Method's requirements-intake skill. I have something new to build in this repository. Help me bring what I have into source-material/, commit it on develop, and stop there. Kiln will take it from the PRD on.\n\nWhat I have and where it is:");
    commitFiles(sandbox!, repo, "source-material/parcel", { "parcel-brief.md": "# Brief: Track a parcel" });
    const readyTitle = `document.querySelector('section[aria-label="Ready to start"] li [data-title]')?.textContent`;
    await page.waitFor(readyTitle, 20_000);
    expect(await page.evaluate(readyTitle)).toBe("Track a parcel");
    // Once something is listed, the panel opens from Bring in something new, and says what it said beside the list (AC-NAV-06).
    expect(await page.evaluate<boolean>(`!!document.querySelector("section.panel")`)).toBe(false);
    await page.click(".heading-row button");
    await page.waitFor(`!!document.querySelector("section.panel")`);
    expect(await panelWords(page)).toBe(bringInPanel("repository", repo));
    expect(await page.evaluate("window.sameDocument")).toBe(true);
    await page.close();
  });
});

it("shows the reason the plan read it just made failed, never an older method's (AC-PLAN-05)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  const skill = join(sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  const stages = [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [], done: [{ file: "{name}-prd.md" }] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"], done: [{ file: "{name}-technical-design.md" }] }];
  const reviewSkill = { skill: "stakeholder-review-package", title: "Stakeholder review" };
  scriptedPlanRead = { sessions: [], planSessions: [{ actions: [{ result: "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, evidence: 2, stages, reviewSkill }) + "\n```" }, { exit: 0 }] }] };
  const runEnv = env();
  const { fingerprint } = methodOf(join(skill, "SKILL.md"), runEnv);
  updatePlanFile(dirname(modelDefaultsPath(runEnv)), file => { file.failures.claude_code = { "an-earlier-method": { reason: "The earlier method's read failed.", at: "2026-11-01T00:00:00Z" }, [fingerprint]: { reason: "This method's read failed.", at: "2026-11-27T00:00:00Z" } }; });
  await home(repo.path, async (page) => {
    await waitFor(async () => (await page.list()).plan.status === "failed", 20_000);
    expect((await page.list()).plan).toEqual({ status: "failed", failure: "This method's read failed." });
    const origin = new URL(page.address).origin;
    const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(page.address)).text())![1]!;
    const readAgain = () => fetch(`${origin}/api/requirements-plan/read`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: origin } });
    const events = page.events();
    await waitFor(() => events().includes("This method's read failed."));
    const file = planPath(dirname(modelDefaultsPath(runEnv)));
    renameSync(file, `${file}.fixture-backup`);
    mkdirSync(file);
    try {
      expect((await readAgain()).status).toBe(200);
      await waitFor(() => events().includes("couldn't clear the saved plan failures"));
      expect((await page.list()).plan).toMatchObject({ status: "failed", failure: expect.stringContaining("couldn't clear the saved plan failures") });
    } finally {
      rmdirSync(file);
      renameSync(`${file}.fixture-backup`, file);
    }
    // Read again, on a plan whose display bindings a read couldn't give, reads past that reason (Kiln Cursor CLI and Ordered Fallbacks AC-CHOICE-01, AC-MODEL-06).
    const at = new Date().toISOString();
    updatePlanFile(dirname(modelDefaultsPath(runEnv)), file => {
      delete file.failures.claude_code;
      file.plans.claude_code = { [fingerprint]: { methodUpdatedAt: at, readAt: at, usedAt: at, stages: stages.map(({ skill, title, reaches }) => ({ skill, title, reaches })) as never, reviewSkill, bindingsFailure: { reason: "No evidence.", at } } };
    });
    expect((await readAgain()).status).toBe(200);
    await waitFor(async () => (await page.list()).plan.status === "read", 30_000);
    expect((await page.list()).plan).toMatchObject({ agent: "Claude Code", ranOn: { modelName: expect.any(String) } });
  });
});

it("publishes a plan notice when a queued Read again can't clear the cache (AC-READING-03)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  const runEnv = knownTwoStageMethod();
  const root = dirname(modelDefaultsPath(runEnv));
  const { fingerprint } = methodOf(join(sandbox.root, "claude-config/skills/using-the-enso-method/SKILL.md"), runEnv);
  updatePlanFile(root, file => {
    delete file.plans.claude_code;
    file.failures.claude_code = { [fingerprint]: { reason: "Previous read failed.", at: new Date().toISOString() } };
  });
  const account = join(sandbox.root, "account.json");
  const release = join(sandbox.root, "release-auth");
  const helpers = join(sandbox.root, "home-sessions.json.helpers.jsonl");
  sandbox.env.KILN_STANDIN_ACCOUNT = account;
  sandbox.env.KILN_STANDIN_AUTH_WAIT = release;
  sandbox.env.PATH = fixtureAgentPath(sandbox.env);
  writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "api_key", apiProvider: "firstParty", orgId: "fixture-api-org" }));
  await home(repo.path, async page => {
    try {
      await waitFor(async () => (await page.list()).plan.failure === "Previous read failed.");
      const events = page.events();
      await waitFor(() => events().includes("Previous read failed."));
      // Changing settings triggers a quiet retry. Hold it in billing inspection before any provider session starts.
      updatePlanFile(root, file => { delete file.failures.claude_code; });
      writeSettings(runEnv, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" } } } });
      await waitFor(() => readJsonLines<{ kind: string }>(helpers).some(one => one.kind === "account"), 20_000);
      const origin = new URL(page.address).origin;
      const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(page.address)).text())![1]!;
      expect((await fetch(`${origin}/api/requirements-plan/read`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: origin } })).status).toBe(200);
      expect((await page.list()).plan.failure).toBe("Previous read failed.");
      rmSync(planPath(root));
      mkdirSync(planPath(root));
      writeFileSync(release, "");
      await waitFor(() => events().includes("couldn't clear the saved plan failures"), 20_000);
      expect((await page.list()).plan).toMatchObject({ status: "failed", failure: expect.stringContaining("couldn't clear the saved plan failures") });
    } finally {
      writeFileSync(release, "");
    }
  });
});

it("tells the page the plan read stayed on Claude Code at its limit because its fallback can't run, with the limit and threshold (AC-MODEL-06)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  const skill = join(sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, evidence: 2, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [], done: [{ file: "{name}-prd.md" }] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"], done: [{ file: "{name}-technical-design.md" }] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  scriptedPlanRead = { sessions: [], planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }] };
  // Claude Code's weekly limit at 97%, past the 95% threshold; its Codex fallback isn't installed.
  const usage = join(sandbox.root, "usage-report.jsonl");
  writeFileSync(usage, readFileSync(new URL("../../test/fixtures/proof-gate-1/usage-report-idle.jsonl", import.meta.url), "utf8").replaceAll('"kind": "weekly_all", "group": "weekly", "percent": 42', '"kind": "weekly_all", "group": "weekly", "percent": 97'));
  sandbox.env.KILN_STANDIN_USAGE = usage;
  writeSettings(env(), { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "threshold", threshold: 95 } });
  await home(repo.path, async (page) => {
    await waitFor(async () => (await page.list()).plan.status === "read", 30_000);
    expect((await page.list()).plan).toMatchObject({ status: "read", agent: "Claude Code", fallback: { used: false, threshold: 95, limit: { agent: "Claude Code", percent: 97 }, reason: expect.stringContaining("Codex") } });
  });
});

it("starts a read that couldn't launch once its choice changes and once its account does, and kiln home list says what read it with no home open (Kiln Cursor CLI and Ordered Fallbacks AC-CHOICE-01, AC-SPEND-01, AC-MODEL-06, AC-ROUTE-04)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  const skill = join(sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, evidence: 2, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [], done: [{ file: "{name}-prd.md" }] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"], done: [{ file: "{name}-technical-design.md" }] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  scriptedPlanRead = { sessions: [], planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }] };
  const account = join(sandbox.root, "account.json");
  const signIn = (subscriptionType: string) => writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", orgId: "org-alex", email: "alex@acme-shop.dev", subscriptionType }));
  signIn("team");
  sandbox.env.KILN_STANDIN_ACCOUNT = account;
  // This computer's own Codex stays out of it.
  sandbox.env.PATH = fixtureAgentPath(sandbox.env);
  const first = { agentId: "claude_code" as const, family: "fable", effort: "high" };
  writeSettings(env(), { rows: { requirements: { first, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "everything" } });
  await home(repo.path, async (page) => {
    const failure = async () => (await page.list()).plan.failure;
    await waitFor(async () => !!(await failure())?.includes("Codex is not on PATH"), 30_000);
    // The choice changes while the page is open: the read is judged on the new one.
    writeSettings(env(), { rows: { requirements: { first } }, fallback: { use: "never" } });
    await waitFor(async () => !!(await failure())?.includes("personal Claude subscription"), 30_000);
    // The person signs in to a subscription Kiln can use: nobody presses Read again.
    signIn("max");
    await waitFor(async () => (await page.list()).plan.status === "read", 30_000);
    expect((await page.list()).plan).toMatchObject({ agent: "Claude Code", ranOn: { modelName: expect.stringMatching(/^Fable/), effort: "high" } });
  }, [], {}, { planRecheckMs: 0 });
  let out = "";
  await runKilnCommand(["home", "list", "--json"], { cwd: repo.path, env: env(), signals: new EventEmitter(), stdout: { write: (text: string) => (out += text) }, stderr: { write: () => true }, openBrowser: async () => ({ kind: "opened" as const }) });
  expect((JSON.parse(out) as { data: { plan: object } }).data.plan).toMatchObject({ agent: "Claude Code", ran_on: { effort: "high" } });
});

it("sets a line aside and puts it back from the page, keeps the choice in the state root, sets aside a line that needs the person, and drops the choice once a line finishes or its run works again (AC-ASIDE-01 to 04; Kiln Home Next Step AC-LINE-01)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  commitFiles(sandbox, repo, "source-material/gift-card-balance", { "gift-card-balance-brief.md": "# Brief: Gift card balance lookup\n" });
  commitFiles(sandbox, repo, "docs/prds/saved-addresses", { "saved-addresses-prd.md": "# PRD: Saved addresses\n" });
  // Two PRDs merged on different days: Finished, newest merge first (AC-DONE-01). The earlier merge sorts first by
  // name and its PRD changed last, so only the merge date puts the newer one first.
  for (const [folder, at] of [["earlier-merge", "2026-11-10T12:00:00Z"], ["newer-merge", "2026-11-20T12:00:00Z"]] as const) {
    sandbox.env.GIT_COMMITTER_DATE = at;
    commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n`, "phase-1-one.md": closed("# Phase 1: One\n"), "phase-2-two.md": closed("# Phase 2: Two\n") });
  }
  sandbox.env.GIT_COMMITTER_DATE = "2026-11-25T12:00:00Z";
  commitFiles(sandbox, repo, "docs/prds/earlier-merge", { "earlier-merge-prd.md": "# PRD: earlier-merge\n\nEdited.\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  // Every phase built on a branch not merged: Needs you, which can be set aside.
  git(sandbox, repo, "switch", "-q", "-c", "prd/data-viewer");
  commitFiles(sandbox, repo, "docs/prds/data-viewer", { "data-viewer-prd.md": "# PRD: Data viewer\n", "phase-1-one.md": closed("# Phase 1: One\n") });
  commitWholePrdAudits(sandbox, repo, "docs/prds/data-viewer");
  git(sandbox, repo, "switch", "-q", "develop");
  const root = stateRoot(sandbox.env);
  mkdirSync(root, { recursive: true });
  // A PRD whose run worked after it was set aside, with no home screen open, and is quiet again (AC-ASIDE-04).
  commitFiles(sandbox, repo, "docs/prds/worked-since", { "worked-since-prd.md": "# PRD: Worked since\n", "phase-1-one.md": "# Phase 1: One\n" });
  saveRun(repo, "worked-since", "Worked since", record => { record.settings.featureBranch = "develop"; record.phases["1"] = { sessionIds: [], finishedByPerson: false, repositories: {}, doneAt: "2026-12-02T00:00:00Z" } as unknown as PrdRecord["phases"][string]; });
  writeFileSync(setAsidePath(root), JSON.stringify({ schemaVersion: 1, repositories: { [repo]: { "docs/prds/earlier-merge": { at: "2026-12-01T00:00:00Z" }, "docs/prds/worked-since": { at: "2026-12-01T00:00:00Z" } } } }));
  await home(repo, async page => {
    const first = await settledList(page);
    const brief = first.ready.find(item => item.title === "Gift card balance lookup")!;
    const viewer = first.needsYou.find(item => item.title === "Data viewer")!;
    expect(first.finished.map(item => [item.title, item.finished])).toMatchObject([
      ["newer-merge", { build: "phased", phases: 2, sharedBranch: "develop", landedAt: sameInstant("2026-11-20T12:00:00Z"), landing: { kind: "commit" } }],
      ["earlier-merge", { build: "phased", phases: 2, sharedBranch: "develop", landedAt: sameInstant("2026-11-10T12:00:00Z"), landing: { kind: "commit" } }],
    ]);
    expect(brief.canSetAside).toBe(true);
    expect(viewer.canSetAside).toBe(true);
    expect(first.idle.map(item => item.title)).toContain("Worked since");
    // Entries for a line that is finished or worked since it was set aside are dropped (AC-ASIDE-04).
    const read = readSetAside(root);
    expect(read.ok && read.file.repositories).toEqual({});
    // A line that needs the person can be set aside, stays set aside while it still waits, and is put back to Needs you (AC-ASIDE-01, AC-ASIDE-04).
    expect(await page.post("set-aside", viewer.id)).toEqual({ status: 200, body: { ok: true } });
    const viewerAside = await page.list();
    expect(viewerAside.setAside.map(item => [item.title, item.nextStep?.title])).toEqual([["Data viewer", viewer.nextStep?.title]]);
    expect(viewerAside.needsYou.map(item => item.title)).not.toContain("Data viewer");
    expect(viewerAside.counts.needsYou).toBe(viewerAside.needsYou.length);
    const kept = readSetAside(root);
    expect(kept.ok && Object.keys(kept.file.repositories[repo] ?? {})).toEqual(["docs/prds/data-viewer"]);
    expect(await page.post("put-back", viewer.id)).toEqual({ status: 200, body: { ok: true } });
    expect((await page.list()).needsYou.map(item => item.title)).toContain("Data viewer");

    // Set aside from the page: the line folds into Set aside, and Undo puts it back (AC-ASIDE-01, AC-ASIDE-02).
    chrome = await launchChrome();
    const browser = await chrome.open(page.address);
    const row = `li[data-item=${JSON.stringify(brief.id)}]`;
    const button = (words: string) => `Array.from(document.querySelectorAll('${row} button, .toast button')).find(el => el.textContent.trim() === ${JSON.stringify(words)})`;
    await browser.waitFor(`${button("Set aside")} && !${button("Set aside")}.disabled`);
    await browser.evaluate(`${button("Set aside")}.click()`);
    await browser.waitFor(`document.querySelector('.toast')?.textContent.includes("Gift card balance lookup is set aside.")`);
    await browser.waitFor(`!document.querySelector('section[data-group="ready"] ${row}')`);
    expect((await page.list()).setAside.map(item => item.title)).toEqual(["Gift card balance lookup"]);
    const saved = readSetAside(root);
    expect(saved.ok && Object.keys(saved.file.repositories[repo] ?? {})).toEqual(["source-material/gift-card-balance"]);
    // Nothing is written into the repository for it (AC-ASIDE-03).
    expect(git(sandbox!, repo, "status", "--porcelain")).toBe("");
    // A folded source line, once its group is opened, carries no track (Kiln Home Find Your Work AC-TRACK-01).
    const stepsIn = (group: string) => browser.evaluate<string[][]>(`Array.from(document.querySelectorAll('section[data-group="${group}"] li'), li => Array.from(li.querySelectorAll("[data-track] [data-step]"), step => step.dataset.step + ":" + step.dataset.status))`);
    await browser.click('section[data-group="setAside"] button.fold');
    await browser.waitFor(`document.querySelectorAll('section[data-group="setAside"] li').length === 1`);
    expect(await stepsIn("setAside")).toEqual([[]]);
    // A set-aside line shows its kind and facts without More, and has no summary to open (Kiln Home Find Your Work AC-FACTS-01, AC-FACTS-02).
    const aside = `section[data-group="setAside"] ${row}`;
    expect(await browser.evaluate<string>(`document.querySelector('${aside} [data-facts]').innerText.replace(/\\s+/g, " ")`)).toMatch(/^Brief Branch develop ?Documents source-material\/gift-card-balance\/ Last changed /);
    expect(await browser.evaluate<boolean>(`!!document.querySelector('${aside} button.more')`)).toBe(false);
    await browser.evaluate(`${button("Undo")}.click()`);
    await browser.waitFor(`!!document.querySelector('section[data-group="ready"] ${row}')`);
    // Later, in the opened Set aside group, the line's only control is Put back, which returns it to its group (AC-ASIDE-02).
    await browser.waitFor(`${button("Set aside")} && !${button("Set aside")}.disabled`);
    await browser.evaluate(`${button("Set aside")}.click()`);
    await browser.waitFor(`!!document.querySelector('section[data-group="setAside"] ${row}')`);
    expect(await browser.evaluate<string[]>(`Array.from(document.querySelectorAll('section[data-group="setAside"] ${row} .actions button'), el => el.textContent.trim())`)).toEqual(["Put back"]);
    await browser.evaluate(`document.querySelector('section[data-group="setAside"] ${row} .actions button').click()`);
    await browser.waitFor(`!!document.querySelector('section[data-group="ready"] ${row}')`);
    expect((await page.list()).setAside).toEqual([]);
    // Finished folds shut; opened, each line is one row saying where its build reached develop and when, and linking the commit
    // that brought it there, with no count of phases, no track and no buttons (AC-DONE-01, AC-FIN-01, AC-FIN-02; Kiln Home Find Your Work AC-FINISHED-01).
    expect(await browser.evaluate(`document.querySelectorAll('section[data-group="finished"] li').length`)).toBe(0);
    await browser.click('section[data-group="finished"] button.fold');
    await browser.waitFor(`document.querySelectorAll('section[data-group="finished"] li').length === 2`);
    const finished = await browser.evaluate<string[]>(`Array.from(document.querySelectorAll('section[data-group="finished"] li'), li => li.innerText.replace(/\\s+/g, " "))`);
    expect(finished[0]).toMatch(/^newer-merge On develop Nov 20, 2026 No pull request recorded · commit [0-9a-f]{8}$/);
    expect(finished[1]).toMatch(/^earlier-merge On develop Nov 10, 2026 No pull request recorded · commit [0-9a-f]{8}$/);
    expect(await browser.evaluate<string[]>(`Array.from(document.querySelectorAll('section[data-group="finished"] li a'), a => a.getAttribute("href"))`)).toEqual(
      first.finished.map(item => `https://github.com/acme/acme-shop/commit/${item.finished!.landing!.commit}`));
    expect(await stepsIn("finished")).toEqual([[], []]);
    expect(await browser.evaluate(`document.querySelectorAll('section[data-group="finished"] li button').length`)).toBe(0);
    expect((await page.list()).setAside).toEqual([]);
    await browser.close();

    // Through the routes: set aside, again (no change), put back (AC-ASIDE-02, AC-ASIDE-03).
    const quiet = (await page.list()).idle.find(item => item.title === "Saved addresses")!;
    expect(await page.post("set-aside", quiet.id)).toEqual({ status: 200, body: { ok: true } });
    expect(await page.post("set-aside", quiet.id)).toEqual({ status: 200, body: { ok: true } });
    expect((await page.list()).setAside).toMatchObject([{ title: "Saved addresses", canPutBack: true }]);
    expect(await page.post("put-back", quiet.id)).toEqual({ status: 200, body: { ok: true } });
    expect((await page.list()).idle.map(item => item.title)).toContain("Saved addresses");
    // Setting aside and putting back a line with a saved run leaves the run's record as it was (AC-ASIDE-03).
    const runFolder = prdStateDirectory(root, repo, "acme-shop", "docs/prds/worked-since");
    const runFiles = () => readdirSync(runFolder).sort().map(name => [name, readFileSync(join(runFolder, name), "utf8")]);
    const runBefore = runFiles();
    const worked = (await page.list()).idle.find(item => item.title === "Worked since")!;
    expect(await page.post("set-aside", worked.id)).toEqual({ status: 200, body: { ok: true } });
    expect((await page.list()).setAside.map(item => item.title)).toEqual(["Worked since"]);
    expect(runFiles()).toEqual(runBefore);
    expect(await page.post("put-back", worked.id)).toEqual({ status: 200, body: { ok: true } });
    expect(runFiles()).toEqual(runBefore);

    // A file a newer Kiln wrote: every line shows in its own group, the page says why, and both routes refuse (AC-ASIDE-03; technical design "Set Aside").
    writeFileSync(setAsidePath(root), JSON.stringify({ schemaVersion: 2, repositories: { [repo]: { "docs/prds/saved-addresses": { at: "x" } } } }));
    // The page reads the problem at once; its lines follow with the next scan.
    let refused = await page.list();
    await waitFor(async () => (refused = await page.list()).idle.some(item => item.title === "Saved addresses" && !item.canSetAside), 20_000);
    expect(refused.setAsideProblem).toBe(`${setAsidePath(root)} was written by a newer Kiln. Update Kiln to set work aside or put it back.`);
    expect(refused.idle.find(item => item.title === "Saved addresses")).toMatchObject({ canSetAside: false, canPutBack: false });
    expect((await page.post("set-aside", quiet.id)).status).toBe(409);
  });
});

it("fetches origin when the home is shown and when the person comes back, says so in the top line, and names an origin it can't reach while listing that repository's work (AC-BRANCH-01, AC-FETCH-01, AC-FETCH-02, AC-FETCH-04, AC-NAV-06)", async () => {
  sandbox = createSandbox();
  const folder = join(sandbox.root, "acme");
  mkdirSync(folder);
  const origin = createGithubOrigin(sandbox, "acme", "acme-shop");
  const shop = createRepository(sandbox, join("acme", "acme-shop"), origin.url);
  git(sandbox, shop, "push", "-qu", "origin", "develop");
  commitFiles(sandbox, shop, "source-material/gift-card-balance", { "gift-card-balance-brief.md": "# Brief: Gift card balance lookup\n" });
  const lost = createRepository(sandbox, join("acme", "acme-lost"), join(sandbox.root, "nowhere.git"));
  commitFiles(sandbox, lost, "docs/changes/stock-alerts", { "stock-alerts-prd.md": "# PRD: Stock alerts\n" });
  // A teammate pushes a PRD on a branch of its own: nothing on this machine knows of it yet.
  const teammate = join(sandbox.root, "teammate");
  git(sandbox, sandbox.root, "clone", "-q", "-b", "develop", origin.bare, teammate);
  const pushBranch = (branch: string, folderName: string, title: string) => {
    git(sandbox!, teammate, "switch", "-q", "-c", branch, "develop");
    commitFiles(sandbox!, teammate, `docs/changes/${folderName}`, { [`${folderName}-prd.md`]: `# PRD: ${title}\n` });
    git(sandbox!, teammate, "push", "-q", "origin", branch);
  };
  pushBranch("prd/return-labels", "return-labels", "Return labels");
  const developBefore = git(sandbox, shop, "rev-parse", "develop");
  await home(folder, async page => {
    // The fetch runs in the background on opening; the list then holds what only origin has (AC-FETCH-01, AC-FETCH-03).
    await waitFor(async () => (await page.list()).fetch.state === "idle" && !!(await page.list()).fetch.lastFetchedAt, 30_000);
    const fetched = await page.list();
    expect(fetched.fetch.unreachable).toEqual(["acme-lost"]);
    expect(allLines(fetched).find(item => item.title === "Return labels")).toMatchObject({ repository: "acme-shop", branch: { name: "prd/return-labels", marks: expect.arrayContaining(["origin_only"]) } });
    // An origin it can't reach holds nothing back: that repository's work is listed as usual (AC-FETCH-04).
    expect(allLines(fetched).find(item => item.title === "Stock alerts")).toMatchObject({ repository: "acme-lost" });

    chrome = await launchChrome();
    const browser = await chrome.open(page.address);
    const topLine = `(document.querySelector("[data-top-line]")?.innerText ?? "")`;
    // Opening the page fetches again; once that settles, the line says when and which origin it couldn't reach.
    await browser.waitFor(`${topLine}.includes("Origin fetched") && ${topLine}.includes("Couldn't reach origin for acme-lost")`, 30_000);
    const words = await browser.evaluate<string>(topLine);
    expect(words).toContain("Folder acme/");
    expect(words).toContain("Every branch, on this machine and on origin");
    expect(words).toContain("Couldn't reach origin for acme-lost");
    // The home screen's own header counts its lines (AC-NAV-03).
    expect(await browser.evaluate<string>(`document.querySelector('[data-testid="counts"]').textContent`)).toBe("Nothing needs you or is working");
    // Whatever repository the list is filtered to, the counts are the whole home's.
    await browser.click("nav.filters button:nth-child(2)");
    expect(await browser.evaluate<string>(`document.querySelector('[data-testid="counts"]').textContent`)).toBe("Nothing needs you or is working");
    await browser.click("nav.filters button:first-child");
    // Fetch is a link in the line, and fetches again: a branch pushed since appears (AC-FETCH-02).
    expect(await browser.evaluate<string>(`document.querySelector("[data-top-line] button.link").textContent`)).toBe("Fetch");
    pushBranch("prd/price-rules", "price-rules", "Price rules");
    await browser.click("[data-top-line] button.link");
    await browser.waitFor(`[...document.querySelectorAll("li[data-item] [data-title]")].some(el => el.textContent === "Price rules")`, 30_000);
    // Coming back to the page fetches too (AC-FETCH-01).
    pushBranch("prd/gift-wrap", "gift-wrap", "Gift wrap");
    await browser.evaluate(`document.dispatchEvent(new Event("visibilitychange"))`);
    await browser.waitFor(`[...document.querySelectorAll("li[data-item] [data-title]")].some(el => el.textContent === "Gift wrap")`, 30_000);
    // Bringing source material in is behind a button beside the heading, and closes again (AC-NAV-06).
    const panel = `!!document.querySelector("section.panel")`;
    expect(await browser.evaluate(panel)).toBe(false);
    expect(await browser.evaluate<string>(`document.querySelector(".heading-row button").textContent.trim()`)).toBe("Bring in something new");
    await browser.click(".heading-row button");
    await browser.waitFor(panel);
    // It says what it says today.
    expect(await panelWords(browser)).toBe(bringInPanel("folder"));
    await browser.click("section.panel .panel-head button");
    await browser.waitFor(`!${panel}`);
    await browser.close();
  });
  // Fetching changed nothing local (AC-FETCH-03).
  expect(git(sandbox, shop, "rev-parse", "develop")).toBe(developBefore);
  expect(git(sandbox, shop, "branch", "--list", "prd/*")).toBe("");
});

// Catches a list held back until the fetch ends, a top line that never says a fetch is running, and a page load that doesn't fetch (AC-FETCH-01, AC-FETCH-02).
it("lists what this machine has at once while origin is still being fetched, says Fetching origin until the fetch ends, and fetches again when a page loads (AC-FETCH-01, AC-FETCH-02)", async () => {
  sandbox = createSandbox();
  // A plain local origin, which honours `remote.origin.uploadpack` (the GitHub-like stand-in's SSH command does not).
  const bare = createBareOrigin(sandbox, "acme-shop");
  const repo = createRepository(sandbox, "acme-shop", bare);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  commitFiles(sandbox, repo, "source-material/gift-card-balance", { "gift-card-balance-brief.md": "# Brief: Gift card balance lookup\n" });
  // Origin answers this repository's fetch only once the gate file exists, so a fetch is provably running until then.
  const gate = join(sandbox.root, "origin-answers");
  const slowOrigin = join(sandbox.root, "slow-upload-pack");
  writeFileSync(slowOrigin, `#!/bin/sh\nwhile [ ! -f '${gate}' ]; do sleep 0.1; done\nexec git upload-pack "$@"\n`, { mode: 0o755 });
  git(sandbox, repo, "config", "remote.origin.uploadpack", slowOrigin);
  const teammate = join(sandbox.root, "teammate");
  git(sandbox, sandbox.root, "clone", "-q", "-b", "develop", bare, teammate);
  await home(repo, async page => {
    // The home's own fetch on opening is running, and the list already holds what this machine has.
    await waitFor(async () => (await page.list()).fetch.state === "fetching", 20_000);
    const early = await page.list();
    expect(early.fetch.state).toBe("fetching");
    expect(early.ready.map(item => item.title)).toEqual(["Gift card balance lookup"]);
    chrome = await launchChrome();
    const browser = await chrome.open(page.address);
    const fetchLine = `(document.querySelector("[data-top-line] [data-fetch]")?.innerText ?? "")`;
    await browser.waitFor(`${fetchLine} === "Fetching origin"`, 20_000);
    expect(await browser.evaluate<string>(`document.querySelector('section[aria-label="Ready to start"] li [data-title]')?.textContent`)).toBe("Gift card balance lookup");
    writeFileSync(gate, "");
    await browser.waitFor(`/^Origin fetched/.test(${fetchLine})`, 30_000);
    await waitFor(async () => (await page.list()).fetch.state === "idle", 10_000);
    expect((await page.list()).fetch.unreachable).toEqual([]);
    await browser.close();
    // Pushed after every fetch so far settled: only the next page load's fetch can bring it in, with no Fetch pressed.
    git(sandbox!, teammate, "switch", "-q", "-c", "prd/price-rules", "develop");
    commitFiles(sandbox!, teammate, "docs/changes/price-rules", { "price-rules-prd.md": "# PRD: Price rules\n" });
    git(sandbox!, teammate, "push", "-q", "origin", "prd/price-rules");
    expect(allLines(await page.list()).some(item => item.title === "Price rules")).toBe(false);
    const reloaded = await chrome.open(page.address);
    await reloaded.waitFor(`[...document.querySelectorAll("li[data-item] [data-title]")].some(el => el.textContent === "Price rules")`, 30_000);
    await reloaded.close();
  });
});

/** A built `kiln` command as its own process, its output collected, ended by `kill`. */
function kilnProcess(cwd: string, args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, [CLI, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout!.setEncoding("utf8").on("data", (text: string) => (out += text));
  child.stderr!.setEncoding("utf8").on("data", (text: string) => (out += text));
  const exited = new Promise<number | null>(resolve => child.once("exit", code => resolve(code)));
  return { child, out: () => out, exited };
}

it("lists a run started with kiln run, opens it in the home's tab, leads every run's pages back to the home, and leaves runs working when the home ends, however it ends (AC-NAV-02, AC-NAV-04, AC-NAV-05)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  commitFiles(sandbox, repo, "docs/changes/saved-addresses", { "saved-addresses-prd.md": "# PRD: Saved addresses" });
  commitFiles(sandbox, repo, "docs/changes/gift-wrap", { "gift-wrap-prd.md": "# PRD: Gift wrap" });
  const own = kilnProcess(repo, ["run", "docs/changes/saved-addresses"], { ...env(), KILN_PORT_RANGE: await reservePortRange() });
  // The home as its own process, so its end is a real process ending; it and the run it starts take the free ports of a block.
  const first = Number((await reservePortRange()).split("-")[0]);
  const homeProcess = kilnProcess(repo, [], { ...env(), KILN_PORT_RANGE: `${first}-${Math.min(first + 40, 65535)}` });
  let startedPid: number | undefined;
  try {
    await waitFor(() => /http:\/\/127\.0\.0\.1:\d+\/saved-addresses/.test(own.out()), 30_000);
    const ownAddress = /(http:\/\/127\.0\.0\.1:\d+\/saved-addresses)/.exec(own.out())![1]!;
    const ownRun = await openedRun(ownAddress);
    await waitFor(() => /is at (http:\S+\/home)/.test(homeProcess.out()), 30_000);
    const homeAddress = /is at (http:\S+\/home)/.exec(homeProcess.out())![1]!;
    const homeToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(homeAddress)).text())![1]!;
    const homeOrigin = new URL(homeAddress).origin;
    const lines = async () => allLines(await (await fetch(`${homeOrigin}/api/home/list`, { headers: { "X-Kiln-Token": homeToken } })).json() as HomeList);
    // The run started with kiln run is listed, and follows the home that tells it about itself (AC-NAV-05).
    await waitFor(async () => (await lines()).some(item => item.title === "Saved addresses" && item.state?.kind === "not_started"), 20_000);
    await waitFor(async () => (await ownRun.snapshot()).home?.address === homeAddress, 20_000);
    expect((await ownRun.snapshot()).home).toMatchObject({ startedHere: false, needsYou: 0, working: 0 });
    expect(await ownRun.status() as unknown).toMatchObject({ follows_home: true });
    // Opened from the home, it shows in the home's tab, at the run kiln run started (AC-NAV-01, AC-NAV-05).
    const saved = (await lines()).find(item => item.title === "Saved addresses")!;
    expect(await openFromHome(homeAddress, saved.id, "Open")).toBe(ownAddress);
    // A run the home starts follows that home.
    const gift = (await lines()).find(item => item.title === "Gift wrap")!;
    const startedAddress = await openFromHome(homeAddress, gift.id, "Open");
    const startedRun = await openedRun(startedAddress);
    await waitFor(async () => (await startedRun.snapshot()).home?.startedHere === true, 20_000);
    const startedToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(startedAddress)).text())![1]!;
    startedPid = (await (await fetch(`${new URL(startedAddress).origin}/api/control/v1/capabilities`, { headers: { "X-Kiln-Token": startedToken } })).json() as { instance: { pid: number } }).instance.pid;

    // The home is killed outright: the run it started notices at once through its standard input, with nothing polled,
    // and the run kiln run started notices within its five-second check. Both keep running (AC-NAV-04).
    homeProcess.child.kill("SIGKILL");
    await homeProcess.exited;
    const killedAt = Date.now();
    await waitFor(async () => (await startedRun.snapshot()).home === undefined, 4_000);
    expect(Date.now() - killedAt).toBeLessThan(4_000);
    expect(await startedRun.status() as unknown).toMatchObject({ follows_home: false });
    await waitFor(async () => (await ownRun.snapshot()).home === undefined, 12_000);
    expect(own.child.exitCode).toBeNull();
    expect((await ownRun.snapshot()).feature.state).toBe("not_started");
    expect((await startedRun.snapshot()).feature.state).toBe("not_started");
    // With no home screen running, a run's pages show no All work (AC-NAV-02) and no counts (AC-NAV-03).
    for (const address of [startedAddress, ownAddress]) {
      const page = await chrome!.open(address);
      await page.waitFor(`!!document.querySelector("[data-exit-kiln]")`, 20_000);
      expect(await page.evaluate<boolean>(`!!document.querySelector("[data-all-work]")`)).toBe(false);
      // Nor the home's counts (AC-NAV-03).
      expect(await page.evaluate<boolean>(`!!document.querySelector('[data-testid="counts"]')`)).toBe(false);
      await page.close();
    }
  } finally {
    if (homeProcess.child.exitCode === null) homeProcess.child.kill("SIGINT");
    own.child.kill("SIGINT");
    if (startedPid) try { process.kill(startedPid, "SIGINT"); } catch { /* Already ended. */ }
    await Promise.all([own.exited, homeProcess.exited]);
    if (startedPid) await waitFor(() => { try { process.kill(startedPid!, 0); return false; } catch { return true; } }, 15_000);
  }
});

/** An installed method whose two-stage plan Kiln has already read and saved, so the home starts no plan-read session. */
function knownTwoStageMethod(): NodeJS.ProcessEnv {
  const skill = join(sandbox!.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  const runEnv = env();
  const { fingerprint, updatedAt } = methodOf(join(skill, "SKILL.md"), runEnv);
  const at = new Date().toISOString();
  updatePlanFile(dirname(modelDefaultsPath(runEnv)), file => { file.plans.claude_code = { [fingerprint]: { methodUpdatedAt: updatedAt, readAt: at, usedAt: at, reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" },
    stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "autonomous-prd-refinement", title: "Refine the PRD", reaches: ["prd_refined"] }],
    bindings: { version: 2, routes: [], stages: [{ done: [{ file: "{name}-prd.md" }, { commit: "draft PRD" }], fact: "PRD draft recorded" }, { done: [{ commit: "PRD refinement complete" }] }] } } }; });
  return runEnv;
}

it("keeps source checks visible for a live plan lock and publishes its failure even when the repository refresh rejects (AC-READING-01 to 03)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  commitFiles(sandbox, repo.path, "source-material/pickup", { "pickup-brief.md": "# Brief: Pickup\n" });
  const runEnv = knownTwoStageMethod();
  const root = dirname(modelDefaultsPath(runEnv));
  const { fingerprint } = methodOf(join(sandbox.root, "claude-config/skills/using-the-enso-method/SKILL.md"), runEnv);
  updatePlanFile(root, file => { delete file.plans.claude_code?.[fingerprint]; });
  const release = await takePlanLock(root, { agentId: "claude_code", fingerprint, pid: process.pid, processStartTime: (await processStartTime(process.pid))!, startedAt: new Date().toISOString(), ranOn: { agentId: "claude_code", from: "model_defaults" } });
  expect(release).toBeTypeOf("function");
  try {
    await home(repo.path, async page => {
      await waitFor(async () => (await page.list()).plan.agent === "Claude Code");
      chrome = await launchChrome();
      const view = await chrome.open(page.address);
      try {
        await view.waitFor(`document.querySelector('[data-reading-count]')?.textContent === '0 of 1 lines' && document.querySelector('[data-reading-note]')?.textContent === 'Reading the requirements plan'`);
        expect((await page.list()).scope.scanning).toBeUndefined();
        // Reject at readdirSync without changing the brief's Git or checkout state.
        mkdirSync(join(repo.path, "docs"));
        writeFileSync(join(repo.path, "docs", "initiatives"), "file in place of a directory\n");
        updatePlanFile(root, file => { file.failures.claude_code = { [fingerprint]: { reason: "The plan read in the other Kiln failed.", at: new Date().toISOString() } }; });
        release!();
        await view.waitFor(`document.querySelector('[data-plan="failed"]')?.textContent.includes('The plan read in the other Kiln failed')`, 20_000);
        await view.waitFor(`!document.querySelector('[data-reading]') && document.querySelector('[data-item] .next')?.textContent.includes('Next step unknown')`);
        expect((await page.list()).ready[0]?.nextStep).toMatchObject({ state: "unknown", detail: expect.stringContaining("couldn't refresh the repository") });
      } finally { await view.close(); }
    });
  } finally { release?.(); }
});

// Catches a home that looks at the plan file again only for its own held reads: a read another Kiln starts later, such as Read again
// on a run's page, shows no progress line, and its result never replaces "couldn't be read" (AC-READING-01, AC-READING-02).
it("shows a plan read another Kiln starts once its own read has settled, takes what that read saves, and drops a reading its holder left behind", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  const runEnv = knownTwoStageMethod();
  const root = dirname(modelDefaultsPath(runEnv));
  const { fingerprint } = methodOf(join(sandbox.root, "claude-config/skills/using-the-enso-method/SKILL.md"), runEnv);
  const known = readPlanFile(root).plans.claude_code![fingerprint]!;
  updatePlanFile(root, file => { delete file.plans.claude_code?.[fingerprint]; file.failures.claude_code = { [fingerprint]: { reason: "The first read failed.", at: new Date().toISOString() } }; });
  const holder = { agentId: "claude_code", fingerprint, pid: process.pid, processStartTime: (await processStartTime(process.pid))!, ranOn: { agentId: "claude_code" as const, from: "model_defaults" as const } };
  await home(repo.path, async page => {
    await waitFor(async () => (await page.list()).plan.failure === "The first read failed.", 20_000);
    expect((await page.list()).plan.reading).toBeUndefined();
    // Another Kiln reads it again: the progress line shows, over the failure the page still names.
    const release = await takePlanLock(root, { ...holder, startedAt: new Date().toISOString() });
    await waitFor(async () => (await page.list()).plan.reading?.agent === "Claude Code", 20_000);
    expect((await page.list()).plan).toMatchObject({ status: "failed", failure: "The first read failed." });
    // It succeeds: the page takes its plan, and the progress line leaves.
    updatePlanFile(root, file => { delete file.failures.claude_code?.[fingerprint]; (file.plans.claude_code ??= {})[fingerprint] = known; });
    release!();
    await waitFor(async () => { const { plan } = await page.list(); return plan.status === "read" && !plan.reading; }, 20_000);
    // Another read starts and shows; its last write fails, leaving `reading` naming a live process but no lock: the line leaves.
    const again = await takePlanLock(root, { ...holder, startedAt: new Date().toISOString() });
    await waitFor(async () => (await page.list()).plan.status === "reading", 20_000);
    const left = readFileSync(planPath(root), "utf8");
    again!();
    writeFileSync(planPath(root), left);
    expect(readPlanFile(root).reading).toBeDefined();
    await waitFor(async () => { const { plan } = await page.list(); return plan.status === "read" && !plan.reading; }, 20_000);
  });
});

it("resumes a plan-only read after a billing wait and removes progress on success even when refresh fails (AC-READING-02, AC-READING-03)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  const runEnv = knownTwoStageMethod();
  const root = dirname(modelDefaultsPath(runEnv));
  updatePlanFile(root, file => { delete file.plans.claude_code; });
  const account = join(sandbox.root, "account.json");
  sandbox.env.KILN_STANDIN_ACCOUNT = account;
  sandbox.env.PATH = fixtureAgentPath(sandbox.env);
  writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "api_key", apiProvider: "firstParty", orgId: "fixture-api-org" }));
  const release = join(sandbox.root, "finish-plan");
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, evidence: 2, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [], done: [{ file: "{name}-prd.md" }] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"], done: [{ file: "{name}-technical-design.md" }] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  scriptedPlanRead = { sessions: [], planSessions: [{ actions: [{ waitForFile: release }, { result: plan }, { exit: 0 }] }] };
  await home(repo.path, async page => {
    chrome = await launchChrome();
    const view = await chrome.open(page.address);
    try {
      await view.waitFor(`document.querySelector('[data-plan="waits"]')?.textContent.includes('once billing is approved') && !document.querySelector('[data-reading]')`);
      writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", orgId: "fixture-subscription-org", subscriptionType: "max" }));
      await view.waitFor(`document.querySelector('[data-reading-words]')?.textContent === 'Reading the requirements plan' && !!document.querySelector('[data-indeterminate]')`, 20_000);
      writeFileSync(join(repo.path, "source-material"), "file in place of the source folder\n");
      writeFileSync(release, "");
      await view.waitFor(`!document.querySelector('[data-plan]') && !document.querySelector('[data-reading]')`);
      expect((await page.list()).plan).toMatchObject({ status: "read", agent: "Claude Code" });
      // Read on its first choice, the plan has nothing to explain on the home screen.
      expect(await view.evaluate(`!document.querySelector('[data-plan-fallback]')`)).toBe(true);
    } finally {
      writeFileSync(release, "");
      await view.close();
    }
  }, [], {}, { planRecheckMs: 0 });
});

it("opens the Recently changed source row in its own checkout when repository names and document paths match (AC-RECENT-03)", async () => {
  sandbox = createSandbox();
  const folder = join(sandbox.root, "siblings");
  mkdirSync(folder);
  const make = (parent: string, title: string, date: string) => {
    const origin = createGithubOrigin(sandbox!, parent, "shop");
    const repo = createRepository(sandbox!, `${parent}/shop`, origin.url);
    sandbox!.env.GIT_COMMITTER_DATE = date;
    commitFiles(sandbox!, repo, "source-material/pickup", { "pickup-brief.md": `# Brief: ${title}\n` });
    git(sandbox!, repo, "push", "-qu", "origin", "develop");
    git(sandbox!, repo, "worktree", "add", "-q", "--detach", join(folder, parent));
    return realpathSync.native(repo);
  };
  const first = make("a", "Pickup east", "2026-11-01T10:00:00Z");
  const second = make("b", "Pickup west", "2026-11-02T10:00:00Z");
  delete sandbox.env.GIT_COMMITTER_DATE;
  knownTwoStageMethod();
  saveRun(first, "pickup", "Pickup east", record => {
    record.origin = { kind: "brief", title: "Pickup east", path: "source-material/pickup", files: [], commit: "a".repeat(40), committedAt: "2026-11-01T10:00:00Z" };
    delete record.prdDirectory;
  });

  await home(folder, async page => {
    const list = await page.list();
    const east = list.idle.find(one => one.checkout === first)!;
    const west = list.ready.find(one => one.checkout === second)!;
    expect(east.path).toBe(west.path);
    expect(east.id).not.toBe(west.id);
    chrome = await launchChrome();
    const view = await chrome.open(page.address);
    try {
      const action = `[data-recent-row=${JSON.stringify(west.id)}] [data-open]`;
      await view.waitFor(`document.querySelector(${JSON.stringify(action)})?.textContent.trim() === 'Review and start'`);
      await view.click(action);
      await view.waitFor(`location.pathname !== '/home' || !!document.querySelector('.recent-row .problem')`, 30_000);
      expect(await view.evaluate(`document.querySelector('.recent-row .problem')?.textContent`)).toBeUndefined();
      const address = await view.evaluate<string>("location.href");
      expect((await (await openedRun(address)).snapshot()).requirements?.origin.title).toBe("Pickup west");
    } finally { await view.close(); }
  });
});

// Catches a next step that needs a page reload to settle, a slow check holding the other lines back, and a terminal answer that
// disagrees with the page's (Kiln Home Next Step AC-NEXT-08; technical design, "Progressive display").
it("settles a line's next step in place once its history is read, the other lines usable meanwhile, as the terminal gives it (AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  git(sandbox, repo.path, "commit", "-q", "--allow-empty", "-m", "chore: start");
  mkdirSync(join(repo.path, "docs/prds/returns"), { recursive: true });
  writeFileSync(join(repo.path, "docs/prds/returns/returns-prd.md"), "# PRD: Returns\n\n## Summary\n\nReturns.\n");
  git(sandbox, repo.path, "add", "-A");
  git(sandbox, repo.path, "commit", "-q", "-m", "docs(returns): draft PRD");
  commitFiles(sandbox, repo.path, "docs/prds/labels", { "labels-prd.md": "# PRD: Labels\n", "phase-1-print.md": "# Phase 1: Print\n\n## Acceptance criteria covered\nAC-1\n" });
  git(sandbox, repo.path, "push", "-q", "origin", "develop");
  const runEnv = knownTwoStageMethod();

  // With no home running, the list answers settled.
  let terminal = "";
  expect(await runKilnCommand(["home", "list", "--json"], { cwd: repo.path, env: runEnv, stdout: { write: (text: string) => (terminal += text) }, stderr: { write: () => undefined } })).toBe(0);
  const settled = (JSON.parse(terminal) as { data: Record<string, { title: string; next_step?: unknown }[]> }).data.idle!.find(one => one.title === "Returns")!.next_step;
  expect(settled).toEqual({ state: "known", lead: "Next session runs", skill: "autonomous-prd-refinement", title: "Refine the PRD", detail: "PRD draft recorded" });

  await home(repo.path, async page => {
    const events = page.events();
    // The build line is usable whatever the other line's check is doing.
    const first = await page.list();
    expect(first.idle.find(one => one.title === "Labels")).toMatchObject({ button: "open", nextStep: { state: "known", skill: "implement-from-requirements", title: "Phase 1: Print (the only phase)" } });
    // The requirements line settles without a reload: the event stream carries it, under the same id.
    const id = first.idle.find(one => one.title === "Returns")!.id;
    await waitFor(() => events().includes("\"skill\":\"autonomous-prd-refinement\""), 20_000);
    const later = await page.list();
    expect(later.idle.find(one => one.id === id)?.nextStep).toEqual(settled);
  });
});

// Catches a line left Checking, or needing a reload, once the plan read it waits on fails (Kiln Home Next Step AC-NEXT-08).
it("settles a line Checking on the plan read as Next step unknown in place when that read fails (AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  git(sandbox, repo.path, "commit", "-q", "--allow-empty", "-m", "chore: start");
  commitFiles(sandbox, repo.path, "docs/prds/returns", { "returns-prd.md": "# PRD: Returns\n\n## Summary\n\nReturns.\n" });
  git(sandbox, repo.path, "push", "-q", "origin", "develop");
  const skill = join(sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  // The method's plan has never been read: the home reads it, and the read takes a moment, then gives no plan.
  scriptedPlanRead = { sessions: [], planSessions: [{ actions: [{ sleepFor: 2_000 }, { result: "No plan here." }, { exit: 0 }] }] };

  await home(repo.path, async page => {
    const events = page.events();
    const first = await page.list();
    expect(first.plan.status).toBe("reading");
    const returns = first.idle.find(one => one.title === "Returns")!;
    expect(returns).toMatchObject({ button: "open", nextStep: { state: "checking", lead: "Checking next step…" } });
    // The failed read reaches the open page on its event stream: the same line, now Next step unknown.
    await waitFor(() => events().includes("\"lead\":\"Next step unknown\""), 30_000);
    const later = await page.list();
    expect(later.plan.status).toBe("failed");
    expect(later.idle.find(one => one.id === returns.id)?.nextStep).toMatchObject({ state: "unknown", lead: "Next step unknown" });
  });
});

// Catches a repository whose method's plan is already saved left Checking until another repository's plan read, which starts an
// agent session, finishes (Kiln Home Next Step AC-NEXT-08; technical design, "Progressive display").
it("settles the lines of a repository whose plan is saved while another repository's plan is still being read (AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const folder = join(sandbox.root, "acme");
  mkdirSync(folder);
  const make = (name: string) => {
    const path = createRepository(sandbox!, join("acme", name), createGithubOrigin(sandbox!, "acme", name).url);
    mkdirSync(join(path, `docs/prds/${name}-work`), { recursive: true });
    writeFileSync(join(path, `docs/prds/${name}-work/${name}-work-prd.md`), `# PRD: ${name} work\n\n## Summary\n\nWork.\n`);
    git(sandbox!, path, "add", "-A");
    git(sandbox!, path, "commit", "-q", "-m", `docs(${name}-work): draft PRD`);
    git(sandbox!, path, "push", "-qu", "origin", "develop");
    return path;
  };
  // The repository read first has a method of its own, never read, whose read takes a while; the other uses the method whose plan is saved.
  const reading = make("acme-a-reading");
  make("acme-b-saved");
  const own = join(reading, ".claude", "skills", "using-the-enso-method");
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# This repository's own method\n");
  knownTwoStageMethod();
  scriptedPlanRead = { sessions: [], planSessions: [{ actions: [{ sleepFor: 6_000 }, { result: "No plan here." }, { exit: 0 }] }] };
  const line = (list: HomeList, title: string) => allLines(list).find(one => one.title === title);

  await home(folder, async page => {
    // While the first repository's read runs, the second's line is settled from its saved plan.
    await waitFor(async () => line(await page.list(), "acme-b-saved work")?.nextStep?.state === "known", 20_000);
    const during = await page.list();
    expect(during.plan.status).toBe("reading");
    expect(line(during, "acme-b-saved work")?.nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "autonomous-prd-refinement", title: "Refine the PRD" });
    expect(line(during, "acme-a-reading work")?.nextStep).toMatchObject({ state: "checking" });
    // The read then ends, and its line settles too.
    await waitFor(async () => line(await page.list(), "acme-a-reading work")?.nextStep?.state === "unknown", 30_000);
  });
});

// Catches a home that serves nothing until its slowest repository is scanned, a folder whose ready repository waits for another's scan
// on the first visit or on a rescan, a first visit that waits for every repository's fingerprint read before scanning any, and a
// slow history read that holds up lines beside it (Kiln Home Next Step AC-NEXT-08;
// technical design, "Progressive display" and "Verification and delivery"). A git stand-in holds one repository's scan and another's
// history read until the test lets them go.
it.skipIf(process.platform === "win32")("shows each repository's lines as soon as its own scan lands, on the first visit and on a rescan, with a slow history read leaving only its line Checking (AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const folder = join(sandbox.root, "acme");
  mkdirSync(folder);
  const make = (name: string) => {
    const origin = createGithubOrigin(sandbox!, "acme", name);
    const path = createRepository(sandbox!, join("acme", name), origin.url);
    git(sandbox!, path, "push", "-qu", "origin", "develop");
    return path;
  };
  const fast = make("acme-fast");
  const slow = make("acme-slow");
  mkdirSync(join(fast, "docs/prds/returns"), { recursive: true });
  writeFileSync(join(fast, "docs/prds/returns/returns-prd.md"), "# PRD: Returns\n\n## Summary\n\nReturns.\n");
  git(sandbox, fast, "add", "-A");
  git(sandbox, fast, "commit", "-q", "-m", "docs(returns): draft PRD");
  commitFiles(sandbox, fast, "docs/prds/labels", { "labels-prd.md": "# PRD: Labels\n", "phase-1-print.md": "# Phase 1: Print\n\n## Acceptance criteria covered\nAC-1\n" });
  commitFiles(sandbox, slow, "docs/prds/invoices", { "invoices-prd.md": "# PRD: Invoices\n", "phase-1-send.md": "# Phase 1: Send\n\n## Acceptance criteria covered\nAC-1\n" });
  for (const path of [fast, slow]) git(sandbox, path, "push", "-q", "origin", "develop");
  knownTwoStageMethod();

  // The git the home runs: the real one, except that while a hold file exists it holds the slow repository's last-change read (part
  // of its scan), its refs read (part of its scan and of the home's fingerprint) on the first visit, and only the Returns
  // history read. Labels in the same repository must be free to finish its own history read.
  const holdScan = join(sandbox.root, "hold-scan");
  const holdRefs = join(sandbox.root, "hold-refs");
  const holdEvidence = join(sandbox.root, "hold-evidence");
  const readingReturns = join(sandbox.root, "reading-returns");
  const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  writeFileSync(join(sandbox.root, "bin", "git"), `#!/bin/sh
here=$(pwd -P)
case "$here" in "${slow}"*) case " $* " in *" log -1 --format=%cI "*) while [ -e "${holdScan}" ]; do sleep 0.2; done;; esac;; esac
case "$here" in "${slow}"*) case " $* " in *" for-each-ref "*) while [ -e "${holdRefs}" ]; do sleep 0.2; done;; esac;; esac
case "$here" in "${fast}"*) case " $* " in *" log --follow "*' -- docs/prds/returns/returns-prd.md ')
  touch "${readingReturns}"
  while [ -e "${holdEvidence}" ]; do sleep 0.2; done;;
esac;; esac
exec "${realGit}" "$@"
`, { mode: 0o755 });
  writeFileSync(holdScan, "");
  writeFileSync(holdRefs, "");
  writeFileSync(holdEvidence, "");
  const line = (list: HomeList, title: string) => allLines(list).find(one => one.title === title);

  await home(folder, async page => {
    const events = page.events();
    // The page is served, and the fast repository's lines are listed with their controls, while the slow one is still being read.
    // A line is listed as Checking until its own read lands, so this waits for the Labels line's read, with the other reads still held.
    await waitFor(async () => existsSync(readingReturns) && line(await page.list(), "Labels")?.nextStep?.state === "known", 30_000);
    const first = await page.list();
    expect(first.scope.scanning).toEqual(["acme-slow"]);
    expect(first.scope.nothingFound).toEqual([]);
    expect(line(first, "Labels")).toMatchObject({ button: "open", nextStep: { state: "known", skill: "implement-from-requirements" } });
    // The line whose history read is held says Checking; nothing else waits for it.
    expect(line(first, "Returns")).toMatchObject({ button: "open", nextStep: { state: "checking", lead: "Checking next step…" } });
    expect(line(first, "Invoices")).toBeUndefined();

    // While both the history read and the other repository's scan are held, the Checking line opens, and Set aside and Put back on a
    // line whose repository has been read answer and show at once.
    expect((await page.list()).scope.scanning).toEqual(["acme-slow"]);
    const opened = await page.open(line(first, "Returns")!.id);
    expect(opened.body, JSON.stringify(opened.body)).toMatchObject({ ok: true });
    const within = <T,>(work: Promise<T>) => Promise.race([work, new Promise<"timed out">(resolve => setTimeout(() => resolve("timed out"), 10_000))]);
    const labels = line(first, "Labels")!.id;
    expect(await within(page.post("set-aside", labels))).toMatchObject({ body: { ok: true } });
    expect(line(await page.list(), "Labels")?.group).toBe("setAside");
    expect(await within(page.post("put-back", labels))).toMatchObject({ body: { ok: true } });
    expect(line(await page.list(), "Labels")?.group).toBe("idle");
    expect((await page.list()).scope.scanning).toEqual(["acme-slow"]);
    expect(line(await page.list(), "Returns")?.nextStep).toMatchObject({ state: "checking" });

    // Released, the read settles its line in place, without a reload, under the same id.
    rmSync(holdEvidence);
    await waitFor(() => events().includes("\"lead\":\"Next session runs\",\"title\":\"Refine the PRD\""), 20_000);
    expect(line(await page.list(), "Returns")).toMatchObject({ id: line(first, "Returns")!.id, nextStep: { state: "known", skill: "autonomous-prd-refinement" } });
    // The slow repository's scan still hasn't landed.
    expect((await page.list()).scope.scanning).toEqual(["acme-slow"]);

    // Released, the slow repository's lines arrive on the stream.
    rmSync(holdRefs);
    rmSync(holdScan);
    await waitFor(() => events().includes("\"title\":\"Invoices\""), 20_000);
    expect((await page.list()).scope.scanning).toBeUndefined();

    // On a rescan, the slow repository keeps its last lines while its new scan is held, and the fast one's new line shows meanwhile.
    writeFileSync(holdScan, "");
    commitFiles(sandbox!, slow, "docs/prds/credits", { "credits-prd.md": "# PRD: Credits\n" });
    commitFiles(sandbox!, fast, "docs/prds/coupons", { "coupons-prd.md": "# PRD: Coupons\n" });
    await waitFor(async () => !!line(await page.list(), "Coupons"), 30_000);
    const during = await page.list();
    expect(line(during, "Invoices")).toBeDefined();
    expect(line(during, "Credits")).toBeUndefined();
    rmSync(holdScan);
    await waitFor(async () => !!line(await page.list(), "Credits"), 30_000);
  }, [], {}, { firstScan: "skip" });
});

it("shows a symlinked home as ~ on both home pages, and finishes browser exit while the opener is pending (AC-WHERE-01, AC-WHERE-02, AC-STOP-02)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("shop");
  const alias = join(sandbox.root, "home-alias");
  symlinkSync(sandbox.root, alias, "junction");
  const beforeStart = Date.now();
  const running = await homeWithPendingOpener(repo, { home: alias });
  const served = Date.now();
  try {
    // When it started is when this home screen started, the same on every read, not when the list was asked for.
    await new Promise(resolve => setTimeout(resolve, 20));
    const { runsFrom } = await running.list();
    expect(runsFrom).toEqual({ path: repo, shown: join("~", "shop"), startedAt: expect.any(String) });
    expect(Date.parse(runsFrom!.startedAt)).toBeGreaterThanOrEqual(beforeStart);
    expect(Date.parse(runsFrom!.startedAt)).toBeLessThanOrEqual(served);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect((await running.list()).runsFrom!.startedAt).toBe(runsFrom!.startedAt);
    chrome = await launchChrome();
    for (const url of [running.address, running.address + "/exit"]) {
      const page = await chrome.open(url);
      try {
        await page.waitFor(`document.querySelector("header [data-runs-from]")?.textContent.includes(${JSON.stringify(runsFrom!.shown)}) === true`);
        expect(await page.evaluate(`document.querySelector("header [data-runs-from]").nextElementSibling.hasAttribute("data-exit-kiln")`)).toBe(true);
      } finally { await page.close(); }
    }
    expect(running.output()).toContain(titleSaveAndSet("Kiln · shop"));
    const answer = await running.post("exit", { mode: "nothing_working", stops: (await running.list()).exit.token });
    expect(answer.status, await answer.clone().text()).toBe(200);
    await waitFor(() => running.output().includes(TITLE_PUT_BACK), 5_000);
    expect(await running.done).toBe(0);
    await expect(fetch(running.address)).rejects.toThrow();
  } finally { await running.stop(); }
}, 45_000);

it.runIf(process.platform !== "win32")("finishes handover and restores the title while the opener is pending (AC-WHERE-02)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("shop");
  const running = await homeWithPendingOpener(repo);
  try {
    const answer = await running.post("hand-over", { by: "9.9.9", pid: process.pid, from: { pid: process.pid, processStartTime: await processStartTime(process.pid) } });
    expect(answer.status).toBe(202);
    await waitFor(() => running.output().includes(TITLE_PUT_BACK), 5_000);
    expect(await running.done).toBe(0);
    expect(running.output()).toContain("handed over to Kiln 9.9.9");
    expect(running.signals.listenerCount("SIGINT")).toBe(0);
    await expect(fetch(running.address)).rejects.toThrow();
  } finally { await running.stop(); }
});

it.runIf(process.platform !== "win32").each([["SIGINT", "saved", 130], ["SIGINT", "unsaved", 130], ["SIGHUP", "saved", 129], ["SIGTERM", "saved", 143]] as const)(
  "%s stops a child with %s state before its controller takes a lock and Home refuses any new open during shutdown (AC-STOP-01, AC-STOP-02)", async (signal, record, exitCode) => {
    sandbox = createSandbox();
    const { path: repo } = repository("acme-shop");
    for (const folder of ["existing", "new"]) {
      commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n` });
    }
    git(sandbox, repo, "push", "-qu", "origin", "develop");
    if (record === "saved") saveRun(repo, "existing", "existing", () => undefined);
    const childScript = join(sandbox.root, "starting-run.cjs");
    const childPid = join(sandbox.root, "child-pid");
    const caught = join(sandbox.root, "child-signal");
    const release = join(sandbox.root, "child-release");
    // A real child in the pre-lock window. Keep it alive after the signal so HTTP requests can exercise closing Home.
    writeFileSync(childScript, `
      const { writeFileSync, existsSync } = require("node:fs");
      for (const signal of ["SIGINT", "SIGHUP", "SIGTERM"]) {
        process.on(signal, () => writeFileSync(${JSON.stringify(caught)}, signal));
      }
      setInterval(() => { if (existsSync(${JSON.stringify(release)})) process.exit(0); }, 25);
      writeFileSync(${JSON.stringify(childPid)}, String(process.pid), { flag: "wx" });
    `);
    const running = await homeWithPendingOpener(repo, { kilnCommand: [process.execPath, childScript] });
    let pendingOpen: Promise<Response> | undefined;
    try {
      await waitFor(async () => allLines(await running.list()).length === 2);
      const items = allLines(await running.list());
      const id = (title: string) => items.find(one => one.title === title)!.id;
      pendingOpen = running.post("open", { item: id("existing") });
      // The file exists a moment before the child's pid is written into it; an empty read is pid 0, which names this process group.
      await waitFor(() => existsSync(childPid) && Number(readFileSync(childPid, "utf8")) > 0);
      const pid = Number(readFileSync(childPid, "utf8"));
      if (record === "saved") {
        await waitFor(async () => (await running.list()).exit.stops.some(run => run.id === id("existing") && run.unreadable));
        expect((await running.list()).exit.stops).toMatchObject([{ title: "existing", unreadable: true }]);
      } else expect((await running.list()).exit.stops).toEqual([]);
      expect(existsSync(join(prdStateDirectory(stateRoot(sandbox.env), repo, "acme-shop", "docs/prds/existing"), "instance.lock"))).toBe(false);
      if (signal === "SIGINT" && record === "saved") {
        running.signals.emit(signal);
        await waitFor(() => running.output().includes("existing   Kiln can't read its state"));
        expect(existsSync(caught)).toBe(false);
      }
      running.signals.emit(signal);
      await waitFor(() => existsSync(caught), 5_000);
      expect(readFileSync(caught, "utf8")).toBe(signal);
      expect((await running.post("open", { item: id("new") })).status).toBe(409);
      expect((await pendingOpen).status).toBe(502);
      writeFileSync(release, "go");
      await waitFor(() => running.output().includes(TITLE_PUT_BACK), 5_000);
      expect(await running.done).toBe(exitCode);
      expect(() => process.kill(pid, 0)).toThrow();
      if (signal !== "SIGINT" || record === "unsaved") expect(running.output()).not.toContain("Ctrl+C would interrupt");
    } finally {
      writeFileSync(release, "go");
      await running.stop();
      await pendingOpen?.catch(() => undefined);
    }
  }, 30_000);

/**
 * A stand-in for the Kiln a home starts for a line, that never takes its lock: each one adds its process id to `pids`, appends
 * every stop signal it gets to `signals-<pid>`, and ends once `release-<pid>` or `release` exists. With a saved record and no
 * lock its state can't be read, so the home lists it as a run a Ctrl+C would interrupt; with no record it is listed as none.
 */
function standInRuns(root: string) {
  const script = join(root, "stand-in-run.cjs");
  const at = (name: string) => join(root, name);
  writeFileSync(script, `
    const { appendFileSync, existsSync } = require("node:fs");
    const at = name => require("node:path").join(${JSON.stringify(root)}, name);
    for (const signal of ["SIGINT", "SIGHUP", "SIGTERM"]) process.on(signal, () => appendFileSync(at("signals-" + process.pid), signal + "\\n"));
    setInterval(() => { if (existsSync(at("release")) || existsSync(at("release-" + process.pid))) process.exit(0); }, 25);
    appendFileSync(at("pids"), process.pid + "\\n");
  `);
  // A run's line is read only once written whole: the file can exist, or end mid-line, a moment before its pid is in it.
  const pids = () => existsSync(at("pids")) ? readFileSync(at("pids"), "utf8").split("\n").slice(0, -1).map(Number) : [];
  return {
    kilnCommand: [process.execPath, script],
    pids,
    /** The stop signals run `pid` has had, in order. */
    signals: (pid: number) => existsSync(at(`signals-${pid}`)) ? readFileSync(at(`signals-${pid}`), "utf8").trim().split("\n") : [],
    release: (pid?: number) => writeFileSync(at(pid === undefined ? "release" : `release-${pid}`), "go"),
  };
}

const live = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// Catches a second press that confirms after the runs it would interrupt changed, and a window shorter than the ten seconds the
// question gives (AC-STOP-01).
it.runIf(process.platform !== "win32")("asks again when a press inside the window would interrupt fewer runs, and a press nine seconds after the question still stops (AC-STOP-01)", async () => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  for (const folder of ["alpha", "beta"]) commitFiles(sandbox, repo, `docs/prds/${folder}`, { [`${folder}-prd.md`]: `# PRD: ${folder}\n` });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  for (const folder of ["alpha", "beta"]) saveRun(repo, folder, folder, () => undefined);
  const runs = standInRuns(sandbox.root);
  const running = await homeWithPendingOpener(repo, { kilnCommand: runs.kilnCommand });
  const opens: Promise<Response>[] = [];
  try {
    await waitFor(async () => allLines(await running.list()).length === 2);
    for (const title of ["alpha", "beta"]) {
      opens.push(running.post("open", { item: allLines(await running.list()).find(one => one.title === title)!.id }));
      await waitFor(() => runs.pids().length === opens.length);
    }
    const [alpha, beta] = runs.pids() as [number, number];
    await waitFor(async () => (await running.list()).exit.stops.length === 2);
    const asked = () => running.output().split("Ctrl+C would interrupt").length - 1;
    const question = () => running.output().slice(running.output().lastIndexOf("Ctrl+C would interrupt"));
    running.signals.emit("SIGINT");
    await waitFor(() => asked() === 1);
    expect(question()).toMatch(/^Ctrl\+C would interrupt 2 runs this home screen started:\n {2}alpha {3}Kiln can't read its state\n {2}beta {4}Kiln can't read its state\n/);
    // One of the named runs ends: a press within the window would now interrupt only the other, so it asks again.
    runs.release(alpha);
    await waitFor(() => !live(alpha));
    await waitFor(async () => (await running.list()).exit.stops.length === 1);
    running.signals.emit("SIGINT");
    await waitFor(() => asked() === 2);
    expect(question()).toMatch(/^Ctrl\+C would interrupt 1 run this home screen started:\n {2}beta {3}Kiln can't read its state\nNothing has stopped\. Press Ctrl\+C again within 10 seconds/);
    expect(runs.signals(beta)).toEqual([]);
    // Just inside the ten seconds the question gives, the same run named: the press stops it and the home.
    await new Promise(resolve => setTimeout(resolve, 9_000));
    running.signals.emit("SIGINT");
    await waitFor(() => running.output().includes("Interrupting beta…"));
    expect(asked()).toBe(2);
    await waitFor(() => runs.signals(beta).length === 1);
    expect(runs.signals(beta)).toEqual(["SIGINT"]);
    runs.release();
    expect(await running.done).toBe(130);
  } finally {
    runs.release();
    await running.stop();
    await Promise.all(opens.map(one => one.catch(() => undefined)));
  }
}, 45_000);

// Catches a home that asks on Windows, asks when its output isn't a terminal, or ignores each stop after the first rather than
// passing it on, so a run's wait for a session that doesn't stop can't be cut short (AC-STOP-02).
it.runIf(process.platform !== "win32").each([
  { how: "a confirmed Ctrl+C", signal: "SIGINT", presses: 2, code: 130, terminal: true },
  { how: "an interrupt with no terminal", signal: "SIGINT", presses: 1, code: 130, terminal: false },
  { how: "Ctrl+C on Windows", signal: "SIGINT", presses: 1, code: 130, terminal: true, platform: "win32" },
  { how: "closing the terminal", signal: "SIGHUP", presses: 1, code: 129, terminal: true },
  { how: "a stop signal", signal: "SIGTERM", presses: 1, code: 143, terminal: true },
] as const)("$how stops the home and a run it would interrupt, and passes each further one to that run (AC-STOP-02)", async ({ signal, presses, code, terminal, ...rest }) => {
  sandbox = createSandbox();
  const { path: repo } = repository("acme-shop");
  commitFiles(sandbox, repo, "docs/prds/existing", { "existing-prd.md": "# PRD: existing\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  saveRun(repo, "existing", "existing", () => undefined);
  const runs = standInRuns(sandbox.root);
  const running = await homeWithPendingOpener(repo, { kilnCommand: runs.kilnCommand, terminal, ...("platform" in rest ? { platform: rest.platform } : {}) });
  let opening: Promise<Response> | undefined;
  try {
    await waitFor(async () => allLines(await running.list()).length === 1);
    opening = running.post("open", { item: allLines(await running.list())[0]!.id });
    await waitFor(() => runs.pids().length === 1);
    const [run] = runs.pids() as [number];
    await waitFor(async () => (await running.list()).exit.stops.length === 1);
    for (let press = 1; press <= presses; press++) {
      running.signals.emit(signal);
      if (press < presses) await waitFor(() => running.output().includes("Ctrl+C would interrupt"));
    }
    await waitFor(() => runs.signals(run).length === 1);
    expect(runs.signals(run)).toEqual([signal]);
    expect(running.output().includes("Ctrl+C would interrupt")).toBe(presses > 1);
    // The run doesn't stop for the first: the next one reaches it too.
    running.signals.emit(signal);
    await waitFor(() => runs.signals(run).length === 2);
    expect(runs.signals(run)).toEqual([signal, signal]);
    runs.release();
    expect(await running.done).toBe(code);
  } finally {
    runs.release();
    await running.stop();
    await opening?.catch(() => undefined);
  }
}, 30_000);

// Catches a plan line that loses its wait for billing when a recheck runs while the home waits to exit: the retry it makes then
// is held before it launches and learns nothing, so it must not replace the reason the page gives (AC-READING-03).
it.runIf(process.platform !== "win32")("keeps the plan's wait for billing through a recheck while the home waits to exit after the current step (AC-READING-03)", async () => {
  sandbox = createSandbox();
  const repo = repository("shop");
  commitFiles(sandbox, repo.path, "docs/prds/existing", { "existing-prd.md": "# PRD: existing\n" });
  git(sandbox, repo.path, "push", "-qu", "origin", "develop");
  saveRun(repo.path, "existing", "existing", () => undefined);
  const runEnv = knownTwoStageMethod();
  const root = dirname(modelDefaultsPath(runEnv));
  updatePlanFile(root, file => { delete file.plans.claude_code; });
  const account = join(sandbox.root, "account.json");
  sandbox.env.KILN_STANDIN_ACCOUNT = account;
  sandbox.env.PATH = fixtureAgentPath(sandbox.env);
  writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "api_key", apiProvider: "firstParty", orgId: "fixture-api-org" }));
  const runs = standInRuns(sandbox.root);
  const running = await homeWithPendingOpener(repo.path, { kilnCommand: runs.kilnCommand });
  let opening: Promise<Response> | undefined;
  try {
    await waitFor(async () => (await running.list()).plan.waitsForBilling === true, 20_000);
    const waiting = (await running.list()).plan;
    expect(waiting).toMatchObject({ status: "none", waitsForBilling: true });
    opening = running.post("open", { item: allLines(await running.list()).find(one => one.title === "existing")!.id });
    await waitFor(async () => (await running.list()).exit.stops.length === 1);
    const exit = await running.post("exit", { mode: "after_current_step", stops: (await running.list()).exit.token });
    expect(await exit.json()).toEqual({ ok: true, outcome: "exit_waiting" });
    // The plan file changes, so the home reads the plan again; the read is held, because nothing starts while the home waits to exit.
    const plan = join(root, "requirements-plan.json");
    const later = new Date(Date.now() + 60_000);
    utimesSync(plan, later, later);
    // The home rechecks on its five-second tick; the held read it makes then returns at once.
    await new Promise(resolve => setTimeout(resolve, 7_000));
    const after = await running.list();
    expect(after.exit.state).toBe("waiting");
    expect(after.plan).toEqual(waiting);
  } finally {
    runs.release();
    await running.stop();
    await opening?.catch(() => undefined);
  }
}, 60_000);
