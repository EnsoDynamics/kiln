// The update strip in a real browser (Kiln Update Notice AC-UPD-03, AC-UPD-05, AC-UPD-06, AC-UPD-07, AC-UPD-09,
// AC-UPD-10, AC-UPD-11): the built view in headless Chrome against a stand-in Kiln answering each state the strip draws.
// The states' sources are proved against real processes in home-update.integration.test.ts and kiln-update.test.ts.
// KILN_SCREENSHOTS=<folder> saves each state as a PNG, for comparing with the PRD's mockup.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { HomeList } from "../home/home.js";
import type { KilnUpdateView } from "../kiln-update.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { pausedSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import type { Snapshot } from "../engine/snapshot.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
let server: ViewFixtureServer | undefined;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await server?.close(); server = undefined; });

const OUT: KilnUpdateView = { running: "1.6.1", latest: "1.7.0", canUpdate: true, folded: false, closed: false, windows: false, stage: "idle", highlights: [{ version: "1.7.0", lines: ["Kiln can update itself from the home screen.", "Parallel phases."] }, { version: "1.6.2", lines: ["A fix to the run page."] }] };

async function runPage(kilnUpdate: KilnUpdateView, width = 1280, respond?: Parameters<typeof serveViewFixture>[0]["respond"], snapshot: Snapshot = runningSnapshot()): Promise<BrowserPage> {
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, kilnUpdate, ...(respond ? { respond } : {}) });
  const page = await chrome.open(server.address, { width, height: 900 });
  // Check the notice as soon as the page offers the action or the install command.
  const ready = kilnUpdate.stage === "idle" ? "[data-update-kiln], [data-install-yourself]" : "[data-kiln-update]";
  await page.waitFor(`document.querySelector("${ready}")`, 15_000);
  return page;
}
const stripText = (page: BrowserPage) => page.evaluate<string>(`document.querySelector("[data-kiln-update]").innerText.replace(/\\s+/g, " ").trim()`);
async function shoot(page: BrowserPage, name: string): Promise<void> {
  if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, `${name}.png`), await page.screenshot());
}

it("shows a newer release under the top bar, with what's new, Later and Update Kiln (AC-UPD-03, AC-UPD-05)", async () => {
  const page = await runPage(OUT);
  try {
    // Under the top bar, above everything else on the page.
    expect(await page.evaluate<boolean>(`document.querySelector("header.top").nextElementSibling === document.querySelector("[data-kiln-update]")`)).toBe(true);
    expect(await stripText(page)).toBe("Kiln 1.7.0 is out You're on 1.6.1 What's new Later Update Kiln Updating stops nothing. This build keeps going on 1.6.1 until it finishes.");
    await shoot(page, "run-idle");
    await page.click("[data-whats-new]");
    await page.waitFor(`document.querySelector("[data-details]")`);
    expect(await page.evaluate<string>(`document.querySelector("[data-details]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("1.7.0 Kiln can update itself from the home screen. Parallel phases. 1.6.2 A fix to the run page. All release notes Or update in a terminal npm install -g @ensodynamics/kiln Copy");
    expect(await page.evaluate<string>(`document.querySelector("[data-whats-new]").innerText`)).toBe("Hide what's new");
    expect(await page.evaluate<string>(`document.querySelector("[data-details] a").href`)).toBe("https://ensomethod.org/kiln/release-notes/");
    await shoot(page, "run-whats-new");
    expect(page.problems).toEqual([]);
  } finally { await page.close(); }
});

it("shows the release while Home scans, and offers Update Kiln with the working builds once known (AC-UPD-04)", async () => {
  const home: HomeList = {
    scope: { kind: "folder", name: "acme", repositories: ["shop", "warehouse"], nothingFound: ["shop"], scanning: ["warehouse"] },
    plan: { status: "read" }, counts: { needsYou: 0, working: 0 }, fetch: { state: "idle", unreachable: [] },
    needsYou: [], workingNow: [], idle: [], ready: [], notReady: [], finished: [], setAside: [],
    exit: { state: "open", token: "t1", stops: [], keepsRunning: [] },
  };
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home, kilnUpdate: OUT });
  const page = await chrome.open(server.address, { width: 1280, height: 900 });
  try {
    await page.waitFor(`document.querySelector("[data-reading]") && document.querySelector("[data-whats-new]")`);
    expect(await page.evaluate<boolean>(`!!document.querySelector("[data-update-kiln]")`)).toBe(false);
    delete home.scope.scanning;
    server.send("home", { ...home, exit: { ...home.exit, stops: [{ id: "returns", title: "Customer returns" }] } });
    await page.waitFor(`document.querySelector("[data-update-kiln]")`);
    expect(await stripText(page)).toContain("Customer returns keeps building on 1.6.1 until it finishes.");
  } finally { await page.close(); }
});

it("says so when it couldn't read what's new (AC-UPD-05)", async () => {
  const page = await runPage({ ...OUT, highlights: "unreadable" });
  try {
    await page.click("[data-whats-new]");
    await page.waitFor(`document.querySelector("[data-details]")`);
    expect(await page.evaluate<string>(`document.querySelector("[data-details]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("Kiln couldn't read what's new in these releases. All release notes Or update in a terminal npm install -g @ensodynamics/kiln Copy");
  } finally { await page.close(); }
});

it("says updating stops nothing only while the build is working (AC-UPD-04)", async () => {
  const page = await runPage(OUT, 1280, undefined, pausedSnapshot());
  try {
    await page.waitFor(`document.querySelector("h1")`);
    expect(await page.evaluate<boolean>(`!document.querySelector("[data-keeps]")`)).toBe(true);
  } finally { await page.close(); }
});

it("folds into the pill with Later, and the pill opens it again (AC-UPD-06)", async () => {
  let folded = false;
  const page = await runPage(OUT, 1280, async command => {
    if (command !== "POST /api/kiln-update") return null;
    return { status: 200, body: { ok: true, update: { ...OUT, folded: (folded = !folded) } } };
  });
  try {
    await page.click("[data-later]");
    await page.waitFor(`!document.querySelector("[data-kiln-update]") && document.querySelector("[data-testid='newer-kiln']")`);
    expect(await page.evaluate<string>(`document.querySelector("[data-testid='newer-kiln']").innerText`)).toBe("v1.7.0 available");
    await shoot(page, "run-folded");
    await page.click("[data-testid='newer-kiln']");
    await page.waitFor(`document.querySelector("[data-kiln-update]") && !document.querySelector("[data-testid='newer-kiln']")`);
    expect(server!.commands).toEqual([`POST /api/kiln-update {"action":"later"}`, `POST /api/kiln-update {"action":"show"}`]);
  } finally { await page.close(); }
});

it("gives the command with Copy in place of Update Kiln where Kiln can't install over itself (UPD-001)", async () => {
  const page = await runPage({ ...OUT, canUpdate: false });
  try {
    expect(await page.evaluate<boolean>(`!document.querySelector("[data-update-kiln]")`)).toBe(true);
    expect(await page.evaluate<string>(`document.querySelector("[data-install-yourself]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("Update Kiln the way you installed it. With npm: npm install -g @ensodynamics/kiln Copy");
    // Updating still stops nothing, and says so (AC-UPD-04).
    expect(await page.evaluate<string>(`document.querySelector("[data-keeps]").innerText`)).toBe("Updating stops nothing. This build keeps going on 1.6.1 until it finishes.");
    await shoot(page, "run-other-install");
  } finally { await page.close(); }
});

it("says what each step of an update means for the page it is on (AC-UPD-07, AC-UPD-09, AC-UPD-10, AC-UPD-11)", async () => {
  const states: [string, KilnUpdateView, string][] = [
    ["run-installing", { ...OUT, stage: "installing", target: "1.7.0" }, "Updating Kiln to 1.7.0… This build keeps going while it installs."],
    ["run-installed", { ...OUT, stage: "installed", target: "1.7.0" }, "Kiln 1.7.0 is installed This build finishes on 1.6.1. Everything you start from now on, and the home screen, use 1.7.0. What's new"],
    ["run-installed-home-stays", { ...OUT, stage: "installed", target: "1.7.0", homeStays: { why: "no_hand_over", running: "1.6.1" } }, "Kiln 1.7.0 is installed This build finishes on 1.6.1. Everything you start from now on uses 1.7.0. The home screen can't start again by itself here, so it stays on 1.6.1. Use Exit Kiln once nothing is working, then run kiln again. What's new"],
    ["run-failed-windows", { ...OUT, windows: true, stage: "failed", target: "1.7.0", failure: { line: "npm error EPERM: operation not permitted", permission: true } }, "Kiln couldn't install 1.7.0 npm needs permission to change the folder Kiln is installed in. Run the command yourself in a terminal run as administrator. npm error EPERM: operation not permitted npm install -g @ensodynamics/kiln Copy Try Update Kiln again"],
    ["run-failed-other", { ...OUT, stage: "failed", target: "1.7.0", failure: { line: "npm error 404 Not Found", permission: false } }, "Kiln couldn't install 1.7.0 Run the command yourself in a terminal to see what npm needs. npm error 404 Not Found npm install -g @ensodynamics/kiln Copy Try Update Kiln again"],
    ["run-failed", { ...OUT, stage: "failed", target: "1.7.0", failure: { line: "npm error EACCES: permission denied, mkdir '/usr/local/lib/node_modules/@ensodynamics'", permission: true } }, "Kiln couldn't install 1.7.0 npm needs permission to change the folder Kiln is installed in. Run the command yourself in a terminal, with sudo in front if it asks for permission again. npm error EACCES: permission denied, mkdir '/usr/local/lib/node_modules/@ensodynamics' npm install -g @ensodynamics/kiln Copy Try Update Kiln again"],
  ];
  for (const [name, state, text] of states) {
    const page = await runPage(state);
    try {
      expect(await stripText(page), name).toBe(text);
      await shoot(page, name);
    } finally { await page.close(); await server?.close(); server = undefined; }
  }
});

it("fits a phone's width without scrolling sideways (AC-UPD-03)", async () => {
  const page = await runPage(OUT, 390);
  try {
    await page.click("[data-whats-new]");
    await page.waitFor(`document.querySelector("[data-details]")`);
    expect(await page.evaluate<boolean>(`document.documentElement.scrollWidth <= window.innerWidth`)).toBe(true);
    await shoot(page, "run-phone");
  } finally { await page.close(); }
});
