// Update Kiln on the home screen (Kiln Update Notice AC-UPD-03, AC-UPD-04, AC-UPD-07, AC-UPD-08; technical design, "The Home
// Screen Starts Again"): a real older home screen, installed where a stand-in `npm` says its global folder is, with a real
// run it started working mid-step; a loopback server answers as npm's registry and as Kiln's changelog. Update Kiln is
// pressed on the page in headless Chrome; `npm install -g` points the global package at this build, and the newer home
// screen takes over in the older one's terminal while the run works on untouched. No paid calls.

import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { landingSession, waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, git, installStandIns, type Sandbox } from "../test-support/git-repositories.js";
import { reservePort, reservePortRange } from "../test-support/os-ports.js";
import { prdStateDirectory, readJsonLines, stateRoot, writeJsonAtomically } from "../state/state-files.js";
import { homeStateDirectory } from "./home-link.js";
import { allLines } from "./place.js";
import type { HomeList } from "./home.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { runHome } from "./home.js";
import { KilnUpdate } from "../kiln-update.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FOLDER = "docs/prds/customer-returns";
const NEWER = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string }).version;

let sandbox: Sandbox | undefined;
let registry: Server | undefined;
const pids: number[] = [];
let processes: { child: ChildProcess; exited: Promise<number | null> }[] = [];
afterEach(async () => {
  // The newer home screen Update Kiln started is no child of this test: find it by the home's lock.
  if (sandbox) for (const lock of homeLocks(sandbox.env)) if (!pids.includes(lock)) pids.push(lock);
  const live = [...processes.filter(one => one.child.exitCode === null && one.child.signalCode === null).map(one => one.child.pid!), ...pids];
  const signal = (pid: number, name: NodeJS.Signals) => { try { process.kill(pid, name); } catch { /* Already ended. */ } };
  for (const pid of live) signal(pid, "SIGTERM");
  const deadline = Date.now() + 20_000;
  while (live.some(alive) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  for (const pid of live) signal(pid, "SIGKILL");
  await Promise.all(processes.map(one => one.exited));
  processes = []; pids.length = 0;
  if (registry) { registry.closeAllConnections(); await new Promise(resolve => registry!.close(resolve)); registry = undefined; }
  await sandbox?.cleanup(); sandbox = undefined;
});

function homeLocks(env: NodeJS.ProcessEnv): number[] {
  const homes = join(stateRoot(env), "home");
  if (!existsSync(homes)) return [];
  return readdirSync(homes).flatMap(name => { try { return [(JSON.parse(readFileSync(join(homes, name, "instance.lock"), "utf8")) as { pid: number }).pid]; } catch { return []; } });
}

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** This build copied as a Kiln package: `version` in its package.json, a release build when `release`. */
function kilnPackage(at: string, version: string, release: boolean): string {
  cpSync(join(ROOT, "dist"), join(at, "dist"), { recursive: true });
  cpSync(join(ROOT, "prompts"), join(at, "prompts"), { recursive: true });
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Record<string, unknown>;
  writeFileSync(join(at, "package.json"), JSON.stringify({ ...manifest, version }));
  if (release) writeFileSync(join(at, "dist", "build-info.json"), JSON.stringify({ kind: "release" }));
  // Its packages, as an npm install has them, without the development folder's own caches.
  mkdirSync(join(at, "node_modules"));
  for (const name of readdirSync(join(ROOT, "node_modules")).filter(name => !name.startsWith("."))) symlinkSync(join(ROOT, "node_modules", name), join(at, "node_modules", name));
  return at;
}

function recordUnder(directory: string): string {
  let text = "";
  for (const name of readdirSync(directory).sort()) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) text += recordUnder(path);
    else if (name === "prd.json" || name === "session.json") text += `${name}\n${readFileSync(path, "utf8")}\n`;
  }
  return text;
}

/**
 * An older home screen, Kiln 0.0.1 from npm's global folder, with the run it started working mid-step, and the terminal
 * notice printed. Installing points npm's global package at this build.
 */
async function olderHomeWithRun() {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "acme-shop");
  const repo = createRepository(sandbox, "acme-shop", origin.url);
  commitFiles(sandbox, repo, FOLDER, prdDirectoryFiles());
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);

  // npm's global folder holds Kiln 0.0.1, a release, so Kiln runs from its own copy of it, as an installed Kiln does.
  const globalRoot = join(sandbox.root, "global", "lib", "node_modules");
  mkdirSync(join(globalRoot, "@ensodynamics"), { recursive: true });
  const globalPackage = kilnPackage(join(globalRoot, "@ensodynamics", "kiln"), "0.0.1", true);
  const newer = kilnPackage(join(sandbox.root, "newer-kiln"), NEWER, false);
  // Installing replaces the package as npm does: the old one moved aside, the new one put in its place, the old one deleted.
  const npmLog = join(sandbox.root, "npm.log");
  const aside = join(globalRoot, "@ensodynamics", ".kiln-Xq3vT9aB");
  writeFileSync(join(bin, "npm"), `#!/bin/sh\necho "$@" >> "${npmLog}"\nif [ "$1" = "root" ]; then echo "${globalRoot}"; exit 0; fi\nif [ "$1" = "install" ]; then mv "${globalPackage}" "${aside}" && cp -RP "${newer}" "${globalPackage}" && rm -rf "${aside}"; exit $?; fi\nexit 1\n`);
  chmodSync(join(bin, "npm"), 0o755);
  registry = createServer((request, response) => {
    if (request.url === "/changelog") return void response.writeHead(200, { "Content-Type": "text/plain" }).end(`## [${NEWER}] - 2026-12-19\n\n### Highlights\n\n- Kiln can update itself.\n`);
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ name: "@ensodynamics/kiln", version: NEWER }));
  });
  await new Promise<void>(resolve => registry!.listen(0, "127.0.0.1", resolve));
  const registryAddress = `http://127.0.0.1:${(registry.address() as AddressInfo).port}`;

  const release = join(sandbox.root, "release");
  const scenario = join(sandbox.root, "sessions.json");
  writeFileSync(scenario, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }, { actions: [{ waitForFile: join(sandbox.root, "never") }] }] }));
  // Give each process its own OS-assigned port. On macOS the next port can go to a client of Home.
  const [homePort, runPort] = await Promise.all([reservePort(), reservePort()]);
  const root = stateRoot(sandbox.env);
  const lastServedAt = new Date().toISOString();
  writeJsonAtomically(join(root, "ports.json"), {
    [homeStateDirectory(sandbox.env, repo)]: { port: homePort, lastServedAt },
    [prdStateDirectory(root, repo, "acme-shop", FOLDER)]: { port: runPort, lastServedAt },
  });
  const env = { ...sandbox.env, GIT_OPTIONAL_LOCKS: "0", KILN_STANDIN_SCENARIO: scenario, KILN_NO_BROWSER: "1", KILN_NPM_REGISTRY: registryAddress, KILN_CHANGELOG_URL: `${registryAddress}/changelog`, PATH: [bin, sandbox.env.PATH ?? process.env.PATH ?? ""].join(delimiter), KILN_PORT_RANGE: `${Math.min(homePort, runPort)}-${Math.max(homePort, runPort)}` };
  const calls = () => readJsonLines<{ prompt: string }>(`${scenario}.calls.jsonl`).length;

  // The older home screen runs `kiln` from npm's global folder, as an installed Kiln does; standard output is its terminal.
  const home = spawn(process.execPath, [join(globalPackage, "dist", "cli.js")], { cwd: repo, env, stdio: ["ignore", "pipe", "pipe"] });
  let terminal = "";
  home.stdout!.setEncoding("utf8").on("data", (text: string) => (terminal += text));
  home.stderr!.setEncoding("utf8").on("data", (text: string) => (terminal += text));
  const exited = new Promise<number | null>(resolve => home.once("exit", code => resolve(code)));
  processes.push({ child: home, exited });
  await waitFor(() => /is at (http:\S+\/home)/.test(terminal), 30_000).catch(error => { throw new Error(terminal, { cause: error }); });
  const address = /is at (http:\S+\/home)/.exec(terminal)![1]!;
  const homeOrigin = new URL(address).origin;
  const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]!;
  const headers = { "X-Kiln-Token": token, Origin: homeOrigin, "Content-Type": "application/json" };
  const list = async () => await (await fetch(`${homeOrigin}/api/home/list`, { headers })).json() as HomeList;

  // The run it starts, working mid-step.
  await waitFor(async () => allLines(await list()).some(item => item.title === "Customer returns"), 20_000);
  const opened = await (await fetch(`${homeOrigin}/api/home/open`, { method: "POST", headers, body: JSON.stringify({ item: allLines(await list()).find(one => one.title === "Customer returns")!.id }) })).json() as { address: string };
  if (!opened.address) throw new Error(`${JSON.stringify(opened)}\n${terminal}`);
  const runOrigin = new URL(opened.address).origin;
  const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(opened.address)).text())![1]!;
  const runHeaders = { "X-Kiln-Token": runToken, Origin: runOrigin, "Content-Type": "application/json" };
  const runPid = (await (await fetch(`${runOrigin}/api/control/v1/capabilities`, { headers: runHeaders })).json() as { instance: { pid: number } }).instance.pid;
  pids.push(runPid);
  await waitFor(async () => (await fetch(`${runOrigin}/api/start`, { method: "POST", headers: runHeaders, body: JSON.stringify({ refinementConfirmed: true }) })).status === 200, 30_000);
  await waitFor(async () => (await list()).exit.stops.some(stop => stop.title === "Customer returns") && calls() === 1, 30_000);

  // The terminal notice, with Update Kiln offered, since this Kiln is npm's global one (AC-UPD-01, UPD-001).
  await waitFor(() => terminal.includes("is out."), 20_000);
  expect(terminal).toContain(`▲ Kiln ${NEWER} is out. You're on 0.0.1.\n  To update, run:  npm install -g @ensodynamics/kiln\n  Or press Update Kiln on the home screen. What's new: https://ensomethod.org/kiln/release-notes/\n`);

  // The home and its run each run from Kiln's copy of 0.0.1, not from npm's folder, and the run's agent session gets that copy's kiln.
  const copies = join(sandbox.root, "state", "kiln-installs");
  const olderCopy = readdirSync(copies).find(name => name.startsWith("0.0.1-"));
  expect(olderCopy).toBeDefined();
  const sessionPaths = () => readJsonLines<{ path: string }>(`${scenario}.calls.jsonl`).map(call => call.path);
  expect(sessionPaths()[0]!.split(delimiter)).toContain(join(realpathSync(copies), ".bin", olderCopy!));
  return { env, repo, home, exited, terminal: () => terminal, address, homeOrigin, headers, list, runOrigin, runHeaders, runPid, opened, calls, npmLog, release, copies, olderCopy: olderCopy!, sessionPaths, globalPackage };
}

it("installs the newer Kiln from the home screen's page and starts the home screen again on it in the same terminal, its run working on untouched (AC-UPD-03, AC-UPD-04, AC-UPD-07, AC-UPD-08)", async () => {
  const { env, repo, home, exited, terminal, address, runOrigin, runHeaders, runPid, calls, npmLog, release, copies, olderCopy, sessionPaths, globalPackage } = await olderHomeWithRun();
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(address, { width: 1280, height: 900 });
    // The strip under the top bar: the release, what's new, and that updating stops nothing (AC-UPD-03, AC-UPD-04, AC-UPD-05).
    await page.waitFor(`document.querySelector("[data-kiln-update='idle'] [data-update-kiln]")`, 20_000);
    expect(await page.evaluate<string>(`document.querySelector("[data-kiln-update]").innerText`)).toMatch(new RegExp(`Kiln ${NEWER.replaceAll(".", "\\.")} is out[\\s\\S]*You're on 0\\.0\\.1[\\s\\S]*Updating stops nothing\\. Customer returns keeps building on 0\\.0\\.1 until it finishes\\.`));
    await page.click("[data-whats-new]");
    await page.waitFor(`document.querySelector("[data-details]")?.innerText.includes("Kiln can update itself.")`);
    await page.evaluate("window.__olderPage = true");
    // What the strip says while the home screen starts again, kept where the reload can't wipe it.
    await page.evaluate(`new MutationObserver(() => { const strip = document.querySelector("[data-kiln-update='restarting']"); if (strip) sessionStorage.setItem("restarting", strip.innerText); const installing = document.querySelector("[data-kiln-update='installing']"); if (installing) sessionStorage.setItem("installing", installing.innerText); if (document.querySelector("[data-moving]")) sessionStorage.setItem("moved", "1"); }).observe(document.body, { childList: true, subtree: true, characterData: true })`);
    const record = prdStateDirectory(stateRoot(env), repo, "acme-shop", FOLDER);
    const before = recordUnder(record);

    // Update Kiln: npm installs, and the newer home screen takes over in this terminal (AC-UPD-07, AC-UPD-08).
    await page.click("[data-update-kiln]");
    await page.waitFor(`!window.__olderPage && document.querySelector("[data-kiln-update='updated']")`, 60_000).catch(error => { throw new Error(terminal().slice(-3000), { cause: error }); });
    expect(await page.evaluate<string>(`document.querySelector("[data-kiln-update]").innerText`)).toMatch(new RegExp(`You're on Kiln ${NEWER.replaceAll(".", "\\.")}[\\s\\S]*Customer returns finishes on 0\\.0\\.1\\. Everything you start from now on uses ${NEWER.replaceAll(".", "\\.")}\\.`));
    expect(await page.evaluate<string | null>(`sessionStorage.getItem("installing")`)).toMatch(new RegExp(`Updating Kiln to ${NEWER.replaceAll(".", "\\.")}…\\s*Builds that are going keep going\\.`));
    expect(await page.evaluate<string | null>(`sessionStorage.getItem("restarting")`)).toMatch(new RegExp(`Starting Kiln ${NEWER.replaceAll(".", "\\.")}…\\s*This page reconnects by itself in a few seconds\\.`));
    // The list stayed in place under the strip rather than a "Moving to" page.
    expect(await page.evaluate<string | null>(`sessionStorage.getItem("moved")`)).toBeNull();
    // Close ends it.
    await page.click("[data-close]");
    await page.waitFor(`!document.querySelector("[data-kiln-update]")`, 70_000);
    // The home and its run each asked where npm's global folder is; only the press installed, once.
    expect(readFileSync(npmLog, "utf8").trim().split("\n").filter(line => line !== "root -g")).toEqual([`install -g @ensodynamics/kiln@${NEWER}`]);

    const lines = terminal().split("\n").slice(terminal().split("\n").findIndex(line => line.includes("Updating Kiln")));
    expect(lines[0]).toMatch(new RegExp(`^\\d\\d:\\d\\d  Updating Kiln to ${NEWER.replaceAll(".", "\\.")}, from the home screen…$`));
    expect(lines[1]).toMatch(new RegExp(`^\\d\\d:\\d\\d  ✓ Kiln ${NEWER.replaceAll(".", "\\.")} installed\\. Starting the home screen again on ${NEWER.replaceAll(".", "\\.")}\\.$`));
    expect(terminal()).toContain(`Taking over acme-shop's home screen from Kiln 0.0.1…\n`);
    expect(terminal()).toMatch(new RegExp(`● Kiln's home screen for acme-shop is at ${address.replaceAll(".", "\\.")}\\nCustomer returns keeps building on 0\\.0\\.1 until it finishes\\.\\n`));
    expect(terminal()).not.toContain("handed over to");
    // The run the home started checked too, and printed nothing of its own about it (AC-UPD-01).
    expect(readFileSync(npmLog, "utf8").split("\n").filter(line => line === "root -g")).toHaveLength(2);
    expect(terminal()).not.toMatch(/Customer returns · .*▲/);
    // The older process stays as the terminal's hold on the newer one; the run never noticed but for its home.
    expect(home.exitCode).toBeNull();
    expect(alive(runPid)).toBe(true);
    expect(calls()).toBe(1);
    expect(recordUnder(record)).toBe(before);
    // Between the old server closing and the new one listening, a poll is refused or answered 503; nothing else goes wrong.
    expect(page.problems.filter(problem => !/(ERR_CONNECTION_REFUSED|status of 503).*\/api\//.test(problem))).toEqual([]);

    // Ctrl+C reaches the newer home from the terminal; the older process, holding the terminal, ignores it (AC-UPD-08).
    // A press stops this test's home outright, its output being no terminal, so nothing may pass it on.
    const beforeInterrupt = terminal().length;
    home.kill("SIGINT");
    await new Promise(resolve => setTimeout(resolve, 4000));
    expect(terminal().slice(beforeInterrupt)).toBe("");
    expect(home.exitCode).toBeNull();
    expect(alive(runPid)).toBe(true);
    expect((await fetch(`${new URL(address).origin}/api/home/list`, { headers: { "X-Kiln-Token": /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]! } })).status).toBe(200);
    // npm deleted every file of 0.0.1 from its folder; Kiln's copy that the run works from is still there.
    expect((JSON.parse(readFileSync(join(globalPackage, "package.json"), "utf8")) as { version: string }).version).toBe(NEWER);
    expect(readdirSync(join(globalPackage, "..")).filter(name => name.startsWith("."))).toEqual([]);
    expect(existsSync(join(copies, olderCopy, "dist", "cli.js"))).toBe(true);
    // The build works on after the update: its agent session finishes the step, and the run starts the next session,
    // still on 0.0.1, its kiln still the run's own copy.
    writeFileSync(release, "");
    await waitFor(() => calls() === 2, 90_000).catch(error => { throw new Error(terminal().slice(-3000), { cause: error }); });
    expect(sessionPaths()[1]!.split(delimiter)).toContain(join(realpathSync(copies), ".bin", olderCopy));
    expect(git(sandbox!, repo, "log", "--all", "--format=%s")).toContain("feat: the phase");
    expect(alive(runPid)).toBe(true);
    expect(((await (await fetch(`${runOrigin}/api/kiln-update`, { headers: runHeaders })).json()) as { running: string }).running).toBe("0.0.1");

    // A stop aimed at the older process reaches the newer home screen, and both end; the run keeps working.
    home.kill("SIGTERM");
    // The newer home's own code for a stop by SIGTERM, passed on by the older process.
    expect(await exited).toBe(143);
    // Said once, by the newer home: the older process says nothing of its own.
    expect(terminal().split("Kiln's home screen stopped.")).toHaveLength(2);
    expect(alive(runPid)).toBe(true);
  } finally { await chrome.close(); }
}, 240_000);

it("installs from a run's page and the home screen starts again on the new version, listing the build that finishes on the old one (AC-UPD-09)", async () => {
  const { home, terminal, address, runOrigin, runHeaders, runPid, calls } = await olderHomeWithRun();
  const pressed = await fetch(`${runOrigin}/api/kiln-update`, { method: "POST", headers: { ...runHeaders, Origin: runOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ action: "update" }) });
  expect(pressed.status).toBe(202);
  // The run's page says the build finishes where it is, and nothing about the home staying.
  await waitFor(async () => ((await (await fetch(`${runOrigin}/api/kiln-update`, { headers: runHeaders })).json()) as { stage: string }).stage === "installed", 60_000);
  const run = await (await fetch(`${runOrigin}/api/kiln-update`, { headers: runHeaders })).json() as { target: string; homeStays?: unknown };
  expect(run.target).toBe(NEWER);
  expect(run.homeStays).toBeUndefined();
  // The home screen starts again on the new version at the same address, as after its own install, and says which build stays behind.
  const homeState = async () => {
    const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())?.[1];
    return token ? await (await fetch(`${new URL(address).origin}/api/kiln-update`, { headers: { "X-Kiln-Token": token } })).json() as { stage: string; running: string; from?: string; finishing?: string[] } : undefined;
  };
  await waitFor(async () => (await homeState().catch(() => undefined))?.stage === "updated", 60_000).catch(error => { throw new Error(terminal().slice(-3000), { cause: error }); });
  expect(await homeState()).toMatchObject({ stage: "updated", running: NEWER, from: "0.0.1", finishing: ["Customer returns"] });
  expect(terminal()).toMatch(new RegExp(`\\d\\d:\\d\\d  ✓ Kiln ${NEWER.replaceAll(".", "\\.")} installed from a run's page\\. Starting the home screen again on ${NEWER.replaceAll(".", "\\.")}\\.\\n`));
  expect(terminal()).toContain(`Taking over acme-shop's home screen from Kiln 0.0.1…\n`);
  // Nothing was stopped: the older process holds the terminal, and the run works on.
  expect(home.exitCode).toBeNull();
  expect(alive(runPid)).toBe(true);
  expect(calls()).toBe(1);
}, 240_000);

it("installs from a run's page while the home screen waits to exit: the build finishes on its version, and the home stays and says why (AC-UPD-09, AC-UPD-10)", async () => {
  const { home, terminal, address, homeOrigin, headers, list, opened, runOrigin, runHeaders, runPid, calls } = await olderHomeWithRun();
  // The home screen waits to exit after the current step (AC-ONE-04), so it can't start again yet.
  expect((await fetch(`${homeOrigin}/api/home/exit`, { method: "POST", headers, body: JSON.stringify({ mode: "after_current_step", stops: (await list()).exit.token }) })).status).toBe(200);
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(opened.address, { width: 1280, height: 900 });
    // A run's strip says the build keeps going (AC-UPD-04); Update Kiln there installs (AC-UPD-07).
    await page.waitFor(`document.querySelector("[data-kiln-update='idle'] [data-update-kiln]")`, 20_000);
    // The strip comes with the update's own reading; this line needs the run's first snapshot, which can arrive after it.
    await page.waitFor(`document.querySelector("[data-kiln-update='idle'] [data-keeps]")`, 20_000);
    expect(await page.evaluate<string>(`document.querySelector("[data-kiln-update='idle'] [data-keeps]").innerText`)).toBe("Updating stops nothing. This build keeps going on 0.0.1 until it finishes.");
    await page.click("[data-update-kiln]");
    await page.waitFor(`document.querySelector("[data-kiln-update='installed']")?.innerText.includes("stays on")`, 30_000).catch(error => { throw new Error(terminal().slice(-3000), { cause: error }); });
    expect(await page.evaluate<string>(`document.querySelector("[data-done-line]").innerText`)).toBe(`This build finishes on 0.0.1. Everything you start from now on uses ${NEWER}. The home screen is waiting to exit after the current step, so it stays on 0.0.1. Run kiln again once it has exited.`);
    // The home screen says the same, on its strip and in its terminal (AC-UPD-10).
    const homePage = await chrome.open(address, { width: 1280, height: 900 });
    await homePage.waitFor(`document.querySelector("[data-kiln-update='stays']")`, 20_000);
    expect(await homePage.evaluate<string>(`document.querySelector("[data-kiln-update]").innerText.replace(/\\s+/g, " ").trim()`)).toBe(`Kiln ${NEWER} is installed This home screen is waiting to exit after the current step, so it stays on 0.0.1. Run kiln again once it has exited. What's new`);
    const state = await (await fetch(`${homeOrigin}/api/kiln-update`, { headers })).json() as { stage: string; stays?: { why: string } };
    expect(state).toMatchObject({ stage: "stays", stays: { why: "exit_waiting" } });
    expect(terminal()).toMatch(new RegExp(`\\d\\d:\\d\\d  ✓ Kiln ${NEWER.replaceAll(".", "\\.")} installed from a run's page\\. This home screen is waiting to exit after the current step, so it stays on 0\\.0\\.1\\. Run kiln again once it has exited\\.\\n`));
    // Nothing was stopped or started again.
    expect(home.exitCode).toBeNull();
    expect(alive(runPid)).toBe(true);
    expect(calls()).toBe(1);
    expect((await fetch(`${runOrigin}/api/kiln-update`, { headers: runHeaders })).status).toBe(200);
  } finally { await chrome.close(); }
}, 240_000);

it("stays on its version and says why when the newer home screen ends before taking over, or can't start again here (AC-UPD-10)", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "acme-shop");
  const repo = createRepository(sandbox, "acme-shop", origin.url);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // npm's global Kiln is already the newer release, so Update Kiln skips npm and goes straight to starting the home again.
  // That newer Kiln ends at once, saying why, as one that can't take over does.
  const globalRoot = join(sandbox.root, "global");
  const globalPackage = join(globalRoot, "@ensodynamics", "kiln");
  mkdirSync(join(globalPackage, "dist"), { recursive: true });
  writeFileSync(join(globalPackage, "package.json"), JSON.stringify({ name: "@ensodynamics/kiln", version: "1.7.0" }));
  writeFileSync(join(globalPackage, "dist", "cli.js"), `process.stderr.write("kiln: couldn't read the lock.\\n"); process.exit(1);\n`);
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);
  writeFileSync(join(bin, "npm"), `#!/bin/sh\nif [ "$1" = "root" ]; then echo "${globalRoot}"; exit 0; fi\nexit 1\n`);
  chmodSync(join(bin, "npm"), 0o755);
  registry = createServer((_request, response) => void response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ name: "@ensodynamics/kiln", version: "1.7.0" })));
  await new Promise<void>(resolve => registry!.listen(0, "127.0.0.1", resolve));
  const env = { ...sandbox.env, GIT_OPTIONAL_LOCKS: "0", KILN_NO_BROWSER: "1", KILN_NPM_REGISTRY: `http://127.0.0.1:${(registry.address() as AddressInfo).port}`, KILN_CHANGELOG_URL: "http://127.0.0.1:1/changelog", PATH: [bin, sandbox.env.PATH ?? process.env.PATH ?? ""].join(delimiter), KILN_PORT_RANGE: await reservePortRange() };

  for (const platform of ["darwin", "win32"] as const) {
    const signals = new EventEmitter();
    let output = "";
    let address = "";
    const update = new KilnUpdate({ version: "1.6.1", build: { kind: "release" }, env, where: "home", write: line => (output += `${line}\n`), packageRoot: globalPackage, platform });
    const done = runHome({ cwd: repo, env, signals, stdout: { write: text => (output += text) }, stderr: { write: text => (output += text) }, openBrowser: async url => { address = url; return { kind: "opened" }; } },
      { build: { version: "1.6.1", build: { kind: "release" } }, kilnUpdate: update, platform });
    try {
      await waitFor(() => !!address && output.includes("is out."), 20_000);
      const homeOrigin = new URL(address).origin;
      const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]!;
      const headers = { "X-Kiln-Token": token, Origin: homeOrigin, "Content-Type": "application/json" };
      expect((await fetch(`${homeOrigin}/api/kiln-update`, { method: "POST", headers, body: JSON.stringify({ action: "update" }) })).status).toBe(202);
      await waitFor(async () => ((await (await fetch(`${homeOrigin}/api/kiln-update`, { headers })).json()) as { stage: string }).stage === "stays", 20_000);
      const state = await (await fetch(`${homeOrigin}/api/kiln-update`, { headers })).json() as { stays: unknown; target: string };
      if (platform === "win32") {
        expect(state).toMatchObject({ target: "1.7.0", stays: { why: "no_hand_over" } });
        expect(output).toMatch(/\d\d:\d\d {2}✓ Kiln 1\.7\.0 installed\. This home screen can't start again by itself here, so it stays on 1\.6\.1\. Use Exit Kiln once nothing is working, then run kiln again\.\n/);
      } else {
        // The newer Kiln's own last line is the reason; its line also reached this terminal.
        expect(state).toMatchObject({ target: "1.7.0", stays: { why: "failed", reason: "couldn't read the lock." } });
        expect(output).toContain("kiln: couldn't read the lock.\n");
        expect(output).toMatch(/\d\d:\d\d {2}The home screen couldn't start again on it: couldn't read the lock\. It stays on 1\.6\.1\. Use Exit Kiln once nothing is working, then run kiln again\.\n/);
      }
      // The home carries on as it was.
      expect((await fetch(`${homeOrigin}/api/home/list`, { headers })).status).toBe(200);
    } finally { signals.emit("SIGTERM"); await done; }
  }
}, 120_000);
