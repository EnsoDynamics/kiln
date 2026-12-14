// A newer Kiln takes over from an older home screen without touching its run (Kiln One Home Screen AC-ONE-02,
// AC-ONE-03, AC-ONE-04, AC-ONE-07; technical design "The Hand-Over Request", "The New Kiln", "The Page"): real
// home processes and the real run the older one starts, with scripted provider sessions gated on a file so the
// run is provably mid-step throughout. The older Kiln is a copy of this build whose package says 0.0.1. No paid calls.
// The refusals against a stand-in holder are in home-hand-over-refusals.integration.test.ts.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { landingSession, waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, git, installStandIns, type Sandbox } from "../test-support/git-repositories.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { prdStateDirectory, readJsonLines, stateRoot } from "../state/state-files.js";
import { allLines } from "./place.js";
import type { HomeList } from "./home.js";
import type { Snapshot } from "../engine/snapshot.js";
import { launchChrome } from "../test-support/headless-chrome.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const NEWER = join(ROOT, "dist/cli.js");
const FOLDER = "docs/prds/customer-returns";

let sandbox: Sandbox | undefined;
const pids: number[] = [];
interface KilnProcess { child: ChildProcess; out: () => string; exited: Promise<number | null> }
let processes: KilnProcess[] = [];
afterEach(async () => {
  // SIGTERM is Kiln's ordinary stop, so no session is left writing into the sandbox as it is removed; SIGKILL only what outlives it.
  const live = [...processes.filter(one => one.child.exitCode === null && one.child.signalCode === null).map(one => one.child.pid!), ...pids];
  const signal = (pid: number, name: NodeJS.Signals) => { try { process.kill(pid, name); } catch { /* Already ended. */ } };
  for (const pid of live) signal(pid, "SIGTERM");
  const deadline = Date.now() + 20_000;
  while (live.some(alive) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  for (const pid of live) signal(pid, "SIGKILL");
  await Promise.all(processes.map(one => one.exited));
  processes = []; pids.length = 0;
  await sandbox?.cleanup(); sandbox = undefined;
});

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function kilnProcess(cli: string, cwd: string, env: NodeJS.ProcessEnv): KilnProcess {
  const child = spawn(process.execPath, [cli], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout!.setEncoding("utf8").on("data", (text: string) => (out += text));
  child.stderr!.setEncoding("utf8").on("data", (text: string) => (out += text));
  const exited = new Promise<number | null>(resolve => child.once("exit", code => resolve(code)));
  const one = { child, out: () => out, exited };
  processes.push(one);
  return one;
}

/** This build, copied as Kiln 0.0.1: its own package beside its own dist, so it and every run it starts run that copy. */
function olderKiln(root: string): string {
  const copy = join(root, "older-kiln");
  cpSync(join(ROOT, "dist"), join(copy, "dist"), { recursive: true });
  cpSync(join(ROOT, "prompts"), join(copy, "prompts"), { recursive: true });
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string };
  writeFileSync(join(copy, "package.json"), JSON.stringify({ ...manifest, version: "0.0.1" }));
  symlinkSync(join(ROOT, "node_modules"), join(copy, "node_modules"));
  return join(copy, "dist/cli.js");
}

/**
 * The run's saved record under its state directory, as text: its PRD record and each session's. The live files beside them,
 * such as the admission gate and the cache of what its page shows, change as the run itself works and are left out.
 */
function recordUnder(directory: string): string {
  let text = "";
  for (const name of readdirSync(directory).sort()) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) text += recordUnder(path);
    else if (name === "prd.json" || name === "session.json") text += `${name}\n${readFileSync(path, "utf8")}\n`;
  }
  return text;
}

it("hands an older home screen over to a newer Kiln at the same address, its run working on untouched, once it isn't waiting to exit (AC-ONE-02, AC-ONE-03, AC-ONE-04, AC-ONE-07)", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "acme-shop");
  const repo = createRepository(sandbox, "acme-shop", origin.url);
  commitFiles(sandbox, repo, FOLDER, prdDirectoryFiles());
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);
  const release = join(sandbox.root, "release");
  const scenario = join(sandbox.root, "sessions.json");
  // Phase 1's session waits for the gate; phase 2's starts only once phase 1 has landed.
  writeFileSync(scenario, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }, { actions: [{ waitForFile: join(sandbox.root, "never") }] }] }));
  const first = Number((await reservePortRange()).split("-")[0]);
  const env = { ...sandbox.env, GIT_OPTIONAL_LOCKS: "0", KILN_STANDIN_SCENARIO: scenario, KILN_NO_BROWSER: "1", PATH: [bin, sandbox.env.PATH ?? process.env.PATH ?? ""].join(delimiter), KILN_PORT_RANGE: `${first}-${Math.min(first + 40, 65535)}` };
  const calls = () => readJsonLines<{ prompt: string }>(`${scenario}.calls.jsonl`).length;

  // The older home screen, and the run it starts.
  const older = kilnProcess(olderKiln(sandbox.root), repo, env);
  await waitFor(() => /is at (http:\S+\/home)/.test(older.out()), 30_000);
  const address = /is at (http:\S+\/home)/.exec(older.out())![1]!;
  const homeOrigin = new URL(address).origin;
  const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]!;
  const headers = { "X-Kiln-Token": token, Origin: homeOrigin, "Content-Type": "application/json" };
  const list = async () => await (await fetch(`${homeOrigin}/api/home/list`, { headers })).json() as HomeList;
  const post = async (route: string, body?: unknown) => (await fetch(`${homeOrigin}${route}`, { method: "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })).status;
  await waitFor(async () => allLines(await list()).some(item => item.title === "Customer returns"), 20_000);
  const opened = await (await fetch(`${homeOrigin}/api/home/open`, { method: "POST", headers, body: JSON.stringify({ item: allLines(await list()).find(one => one.title === "Customer returns")!.id }) })).json() as { address: string };
  const runOrigin = new URL(opened.address).origin;
  const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(opened.address)).text())![1]!;
  const runHeaders = { "X-Kiln-Token": runToken, Origin: runOrigin, "Content-Type": "application/json" };
  const runPid = (await (await fetch(`${runOrigin}/api/control/v1/capabilities`, { headers: runHeaders })).json() as { instance: { pid: number } }).instance.pid;
  pids.push(runPid);
  const snapshot = async () => await (await fetch(`${runOrigin}/api/snapshot`, { headers: runHeaders })).json() as Snapshot;
  await waitFor(async () => (await snapshot()).home?.startedHere === true, 20_000);
  await waitFor(async () => (await fetch(`${runOrigin}/api/start`, { method: "POST", headers: runHeaders, body: JSON.stringify({ refinementConfirmed: true }) })).status === 200, 30_000);
  await waitFor(async () => (await list()).exit.stops.some(stop => stop.title === "Customer returns") && calls() === 1, 30_000);

  // The older home's page, and its event stream as a page holds it.
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(address, { width: 1280, height: 900 });
    await page.waitFor(`document.querySelector("li[data-item]")`, 20_000);
    await page.evaluate("window.__olderPage = true");
    // What the page says while it moves, kept where the reload can't wipe it.
    await page.evaluate(`new MutationObserver(() => { const moving = document.querySelector("[data-moving]"); if (moving) sessionStorage.setItem("moving", moving.textContent); }).observe(document.body, { childList: true, subtree: true, characterData: true })`);
    let received = "";
    void fetch(`${homeOrigin}/api/home/events?token=${token}`).then(async response => {
      const reader = response.body!.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; received += Buffer.from(value).toString("utf8"); }
    }).catch(() => undefined);

    // Waiting to exit after the current step, it keeps the person's choice: a newer kiln opens it and says why (AC-ONE-04).
    expect(await post("/api/home/exit", { mode: "after_current_step", stops: (await list()).exit.token })).toBe(200);
    const refused = kilnProcess(NEWER, repo, env);
    expect(await refused.exited).toBe(0);
    expect(refused.out()).toMatch(new RegExp(`^Kiln's home screen for acme-shop is already running at ${address.replaceAll(".", "\\.")}\\nIt runs Kiln 0\\.0\\.1 · dev .*, and started .*as process ${older.child.pid}\\.\\nIt is waiting to exit after the current step, so it doesn't hand over to this Kiln\\. Run kiln again once it has exited\\.\\n$`));
    expect(older.child.exitCode).toBeNull();
    expect(await post("/api/home/keep-open")).toBe(200);

    // Two newer kilns at once: one takes over, the other opens it (AC-ONE-02, AC-ONE-07).
    const record = prdStateDirectory(stateRoot(env), repo, "acme-shop", FOLDER);
    const olderLock = JSON.parse(readFileSync(join(stateRoot(env), "home", createHash("sha256").update(realpathSync.native(repo)).digest("hex").slice(0, 8), "instance.lock"), "utf8")) as { pid: number; processStartTime: string };
    expect(olderLock.pid).toBe(older.child.pid);
    const before = recordUnder(record);
    const a = kilnProcess(NEWER, repo, env);
    const b = kilnProcess(NEWER, repo, env);
    expect(await older.exited).toBe(0);
    const loser = await Promise.race([a.exited.then(() => a), b.exited.then(() => b)]);
    const winner = loser === a ? b : a;
    expect(older.out().trimEnd().split("\n").at(-1)).toMatch(new RegExp(`^Kiln's home screen handed over to Kiln \\d+\\.\\d+\\.\\d+.* \\(process ${winner.child.pid}\\)\\. Customer returns keeps running; its lines now show only on its page\\.$`));
    expect(await loser.exited, loser.out()).toBe(0);
    await waitFor(() => winner.out().includes("It took the place"), 30_000).catch(error => { throw new Error(`WINNER(${winner.child.exitCode}):\n${winner.out()}\nLOSER:\n${loser.out()}\nOLDER:\n${older.out().slice(-1500)}`, { cause: error }); });
    expect(winner.child.exitCode).toBeNull();
    expect(winner.out()).toMatch(new RegExp(`^Taking over acme-shop's home screen from Kiln 0\\.0\\.1 · dev .*…\\nKiln \\S+ .*· reading acme-shop…\\n● Kiln's home screen for acme-shop is at ${address.replaceAll(".", "\\.")}\\nIt took the place of the home screen from Kiln 0\\.0\\.1 · dev .*\\. Customer returns keeps running\\.\\n`));
    expect(loser.out()).toMatch(new RegExp(`already running at ${address.replaceAll(".", "\\.")}\\nIt runs Kiln \\d+\\.\\d+\\.\\d+.*as process ${winner.child.pid}\\.\\n$`));
    expect(received).toMatch(/event: replaced\ndata: \{"by":"\d+\.\d+\.\d+[^"]*"\}/);

    // The run never noticed but for its home: the same process, mid-step, its record as it was (AC-ONE-03).
    expect(alive(runPid)).toBe(true);
    expect(calls()).toBe(1);
    expect(recordUnder(record)).toBe(before);
    // It now follows the new home, which didn't start it, so that home's Exit Kiln keeps it running.
    await waitFor(async () => { const home = (await snapshot()).home; return !!home && home.startedHere === false; }, 20_000);
    await waitFor(async () => (await list()).exit.keepsRunning.some(one => one.title === "Customer returns") && (await list()).workingNow.some(one => one.title === "Customer returns"), 20_000);
    // The page open on the older home said it was moving, then reloaded into the new one.
    await page.waitFor(`!window.__olderPage && document.querySelector("li[data-item]")`, 30_000);
    expect(await page.evaluate<string>(`sessionStorage.getItem("moving")`)).toMatch(/^Moving to Kiln \d+\.\d+\.\d+.*…$/);
    // The new home, at the same address, won't hand over on behalf of the older one it replaced.
    const stale = await fetch(`${homeOrigin}/api/home/hand-over`, { method: "POST", headers, body: JSON.stringify({ by: "99.0.0", pid: process.pid, from: { pid: olderLock.pid, processStartTime: olderLock.processStartTime } }) });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ code: "not_this_home" });
    expect(winner.child.exitCode).toBeNull();

    // Its gate opens: phase 1 lands and phase 2 starts, in the same process.
    writeFileSync(release, "go");
    await waitFor(() => calls() >= 2, 60_000).catch(async error => { throw new Error(`${JSON.stringify(await snapshot().catch(e => String(e))).slice(0, 4000)}\nruns: ${calls()} alive ${alive(runPid)}`, { cause: error }); });
    expect(alive(runPid)).toBe(true);
  } finally { await chrome.close(); }
}, 240_000);
