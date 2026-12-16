// Ctrl+C and the tab's title in a home screen's terminal (Kiln Home Find Your Work AC-WHERE-02,
// AC-STOP-01, AC-STOP-02; technical design "Verification", The terminal): a real home process whose
// output is a pseudo-terminal, made by the system's `script` program, with scripted sessions gated
// on a file so a run is provably working. Ctrl+C is typed into script's input as the byte \x03, so
// the terminal turns it into the interrupt, and it reaches the home and not the runs it started.
// No paid calls.

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, onTestFailed } from "vitest";
import { landingSession, waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, git, installStandIns, type Sandbox } from "../test-support/git-repositories.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { allLines } from "./place.js";
import { stateRoot } from "../state/state-files.js";
import { scanForHome, TITLE_PUT_BACK, titleSaveAndSet, titleSet, type HomeList } from "./home.js";

const CLI = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
const REAL_GIT = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
const unix = process.platform !== "win32";

let sandbox: Sandbox | undefined;
const started: ChildProcess[] = [];
const pids: number[] = [];
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
afterEach(async () => {
  const signal = (pid: number, name: NodeJS.Signals) => { try { process.kill(pid, name); } catch { /* Already ended. */ } };
  // SIGTERM is Kiln's ordinary stop: each Kiln ends its sessions before it exits.
  const live = [...started.filter(one => one.exitCode === null && one.signalCode === null).map(one => one.pid!), ...pids];
  for (const pid of live) signal(pid, "SIGTERM");
  const deadline = Date.now() + 20_000;
  while (live.some(alive) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  for (const pid of live) signal(pid, "SIGKILL");
  started.length = 0; pids.length = 0;
  await sandbox?.cleanup(); sandbox = undefined;
});

/**
 * `kiln` in `cwd`, its output a pseudo-terminal when `terminal`: under util-linux `script -e -E never -c` on Linux, and on macOS
 * under BSD script with `cat` in front, since BSD script refuses a socket as its input. Its input stays open between presses.
 */
function homeProcess(cwd: string, env: NodeJS.ProcessEnv, terminal = true) {
  const quote = (one: string) => `'${one.replace(/'/g, "'\\''")}'`;
  const [command, args] = !terminal ? [process.execPath, [CLI]]
    : process.platform === "darwin" ? ["/bin/sh", ["-c", 'cat | script -q /dev/null "$@"', "sh", process.execPath, CLI]]
      : ["script", ["-q", "-e", "-E", "never", "-c", [process.execPath, CLI].map(quote).join(" "), "/dev/null"]];
  const child = spawn(command as string, args as string[], { cwd, env: { ...env, SHELL: "/bin/sh" }, stdio: ["pipe", "pipe", "pipe"] });
  started.push(child);
  let out = "";
  child.stdout!.setEncoding("utf8").on("data", (text: string) => (out += text));
  child.stderr!.setEncoding("utf8").on("data", (text: string) => (out += text));
  const exited = new Promise<number | null>(resolve => child.once("exit", code => resolve(code)));
  return {
    child, exited, out: () => out,
    /** Ctrl+C: through the terminal when there is one, else the interrupt sent straight to the process. */
    press: () => { if (terminal) child.stdin!.write("\x03"); else child.kill("SIGINT"); },
  };
}

/** A repository with three build PRDs and a quiet one, and the environment a home there runs in. */
async function setUp(sessions: (release: string) => unknown[]) {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "acme-shop");
  const repo = createRepository(sandbox, "acme-shop", origin.url);
  commitFiles(sandbox, repo, "docs/prds/customer-returns", prdDirectoryFiles());
  commitFiles(sandbox, repo, "docs/changes/gift-wrap", { "gift-wrap-prd.md": "# PRD: Gift wrap\n" });
  for (const [folder, title] of [["order-export", "Order export"]]) {
    commitFiles(sandbox, repo, `docs/prds/${folder}`, Object.fromEntries(Object.entries(prdDirectoryFiles()).map(([name, text]) => [name === "customer-returns-prd.md" ? `${folder}-prd.md` : name, name === "customer-returns-prd.md" ? text.replace("# PRD: Customer returns", `# PRD: ${title}`) : text])));
  }
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);
  const release = join(sandbox.root, "release");
  const scenario = join(sandbox.root, "sessions.json");
  writeFileSync(scenario, JSON.stringify({ sessions: sessions(release) }));
  // A git placed first on the PATH that holds the home's own repository read while a test asks it to: once `armed` holds the
  // home's process id, the first read of a repository scan (`for-each-ref` with `committerdate:unix`) that the home itself
  // calls waits, up to a bound, for `released`. Every other read goes through, so the runs' reads and the fingerprint's do.
  const armed = join(sandbox.root, "armed");
  const released = join(sandbox.root, "released");
  writeFileSync(join(bin, "git"), `#!/bin/sh
if [ -f '${armed}' ] && [ "$PPID" = "$(cat '${armed}')" ]; then
  case "$*" in *committerdate:unix*) n=0; while [ ! -f '${released}' ] && [ $n -lt 300 ]; do sleep 0.1; n=$((n+1)); done;; esac
fi
exec '${REAL_GIT}' "$@"
`);
  chmodSync(join(bin, "git"), 0o755);
  const first = Number((await reservePortRange()).split("-")[0]);
  const env = { ...sandbox.env, GIT_OPTIONAL_LOCKS: "0", KILN_STANDIN_SCENARIO: scenario, KILN_NO_BROWSER: "1", PATH: [bin, sandbox.env.PATH ?? process.env.PATH ?? ""].join(delimiter), KILN_PORT_RANGE: `${first}-${Math.min(first + 40, 65535)}` };
  return { sandbox, repo, env, release: () => writeFileSync(release, "go"), hold: (pid: number) => writeFileSync(armed, String(pid)), letGo: () => writeFileSync(released, "go") };
}

/** A home started in the repository, with its page's requests: its list, opening a line, and starting the run it opened. */
async function startHome(s: Awaited<ReturnType<typeof setUp>>, terminal = true) {
  const home = homeProcess(s.repo, s.env, terminal);
  onTestFailed(() => { console.log(JSON.stringify(home.out().slice(-6000))); });
  await waitFor(() => /is at (http:\S+\/home)/.test(home.out()), 30_000);
  const address = /is at (http:\S+\/home)/.exec(home.out())![1]!;
  const origin = new URL(address).origin;
  const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]!;
  const headers = { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" };
  const list = async () => await (await fetch(`${origin}/api/home/list`, { headers })).json() as HomeList;
  const pid = homePid(s.env, s.repo);
  /** Opens a line in a Kiln the home starts; `start` presses Start on it, so its gated session works. */
  const open = async (title: string) => {
    await waitFor(async () => allLines(await list()).some(item => item.title === title), 20_000);
    const item = allLines(await list()).find(one => one.title === title)!;
    const opened = await fetch(`${origin}/api/home/open`, { method: "POST", headers, body: JSON.stringify({ item: item.id }) });
    const runAddress = (await opened.json() as { address: string }).address;
    const runOrigin = new URL(runAddress).origin;
    const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(runAddress)).text())![1]!;
    const runHeaders = { "X-Kiln-Token": runToken, Origin: runOrigin, "Content-Type": "application/json" };
    const runPid = (await (await fetch(`${runOrigin}/api/control/v1/capabilities`, { headers: runHeaders })).json() as { instance: { pid: number } }).instance.pid;
    pids.push(runPid);
    return {
      pid: runPid,
      start: async () => {
        let answer = "";
        await waitFor(async () => {
          const response = await fetch(`${runOrigin}/api/start`, { method: "POST", headers: runHeaders, body: JSON.stringify({ refinementConfirmed: true }) });
          answer = await response.text();
          return response.status === 200;
        }, 30_000).catch(error => { throw new Error(answer, { cause: error }); });
      },
    };
  };
  /**
   * Waits until the home lists exactly these runs as ones a Ctrl+C would interrupt, each past setting up and into its first phase's
   * session: between the phase starting and its session starting, a run says what it is doing but not since when.
   */
  const interrupts = async (titles: string[]) => waitFor(async () => {
    const stops = (await list()).exit.stops;
    return JSON.stringify(stops.map(one => one.title).sort()) === JSON.stringify([...titles].sort()) && stops.every(one => one.doing?.text === "Implementing phase 1" && !!one.doing.since);
  }, 45_000);
  /**
   * The home's exit code once it has ended. Script's input is closed only then: on macOS `cat` would otherwise hold the pipeline
   * open after script has passed the home's code on, and end of input doesn't end a home.
   */
  const ended = async () => { await waitFor(() => !alive(pid), 60_000); home.child.stdin!.end(); return await home.exited; };
  const post = async (path: string, body: unknown) => { const response = await fetch(`${origin}${path}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: response.status, body: await response.json() as unknown }; };
  return { ...home, list, open, interrupts, pid, ended, post };
}

/** The home's process id, from the lock in its state directory. */
function homePid(env: NodeJS.ProcessEnv, path: string): number {
  const directory = join(stateRoot(env), "home", createHash("sha256").update(path).digest("hex").slice(0, 8));
  return (JSON.parse(readFileSync(join(directory, "instance.lock"), "utf8")) as { pid: number }).pid;
}

const QUESTION = "Ctrl+C would interrupt";
/** The output after the last time `marker` appeared. */
const after = (text: string, marker: string) => text.slice(text.lastIndexOf(marker));
const questions = (text: string) => text.split(QUESTION).length - 1;

it.runIf(unix)("names its terminal tab, asks before a Ctrl+C interrupts a working run, asks again after the window or once the runs change, and a second press stops with Ctrl+C's code (AC-WHERE-02, AC-STOP-01)", async () => {
  const s = await setUp(release => [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }, { actions: [{ waitForFile: release }, ...landingSession("src/export.txt").actions] }]);
  const home = await startHome(s);
  // The title is saved and set once start-up is complete, after the address line (AC-WHERE-02).
  await waitFor(() => home.out().includes(titleSaveAndSet("Kiln · acme-shop")), 10_000);
  expect(home.out().indexOf(titleSaveAndSet("Kiln · acme-shop"))).toBeGreaterThan(home.out().indexOf("is at http"));
  const returns = await home.open("Customer returns");
  const gift = await home.open("Gift wrap");
  await returns.start();
  await home.interrupts(["Customer returns"]);
  // The number follows the runs a Ctrl+C would interrupt.
  await waitFor(() => home.out().includes(titleSet("Kiln · acme-shop · 1 working")), 15_000);

  // A first press stops nothing and lists the working run, not the one waiting to start (AC-STOP-01).
  home.press();
  await waitFor(() => questions(home.out()) === 1, 15_000);
  const asked = after(home.out(), QUESTION);
  expect(asked).toMatch(/^Ctrl\+C would interrupt 1 run this home screen started:\r?\n {2}Customer returns {3}Implementing phase 1 · \d+ min on this step\r?\nNothing has stopped\. Press Ctrl\+C again within 10 seconds to stop it and exit\.\r?\nTo let it finish its current step first, use Exit Kiln on the page\./);
  expect(asked).not.toContain("Gift wrap");
  expect([home.child.exitCode, alive(returns.pid), alive(gift.pid)]).toEqual([null, true, true]);

  // After the window a press is a first press again.
  await new Promise(resolve => setTimeout(resolve, 10_500));
  home.press();
  await waitFor(() => questions(home.out()) === 2, 15_000);
  expect(alive(returns.pid)).toBe(true);

  // Within the window, once a run the question didn't name has started working, a press asks again, naming both.
  const askedAt = Date.now();
  const exportRun = await home.open("Order export");
  await exportRun.start();
  await home.interrupts(["Customer returns", "Order export"]);
  expect(Date.now() - askedAt).toBeLessThan(10_000);
  home.press();
  await waitFor(() => questions(home.out()) === 3, 15_000);
  expect(after(home.out(), QUESTION)).toMatch(/would interrupt 2 runs[\s\S]*Customer returns[\s\S]*Order export[\s\S]*to stop them and exit\.\r?\nTo let each finish its current step first/);
  await waitFor(() => home.out().includes(titleSet("Kiln · acme-shop · 2 working")), 15_000);

  // A second press within the window stops the home and its runs, as Ctrl+C does, and the tab's title is put back.
  home.press();
  expect(await home.ended()).toBe(130);
  await waitFor(() => !alive(returns.pid) && !alive(exportRun.pid) && !alive(gift.pid), 30_000);
  const end = after(home.out(), "Interrupting");
  expect(end).toMatch(/^Interrupting Customer returns and Order export…\r?\n/);
  expect(end.indexOf(TITLE_PUT_BACK)).toBeGreaterThan(0);
  expect(end.indexOf(TITLE_PUT_BACK)).toBeLessThan(end.indexOf("Kiln's home screen stopped."));
  expect(end.lastIndexOf("\x1b]0;Kiln")).toBe(-1);
}, 240_000);

it.runIf(unix)("a press with nothing working stops at once, and a press whose rescan is held past three seconds names only the working run, then the late rescan refreshes the title (AC-STOP-01, AC-WHERE-02)", async () => {
  const s = await setUp(release => [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }]);
  const home = await startHome(s);
  await waitFor(() => home.out().includes(titleSaveAndSet("Kiln · acme-shop")), 10_000);
  const returns = await home.open("Customer returns");
  const gift = await home.open("Gift wrap");
  await returns.start();
  await home.interrupts(["Customer returns"]);
  // Held past three seconds, the press decides on its own probes: the working run is named, the idle one isn't.
  s.hold(home.pid);
  const pressed = Date.now();
  home.press();
  await waitFor(() => questions(home.out()) === 1, 15_000);
  expect(Date.now() - pressed).toBeGreaterThanOrEqual(3_000);
  expect(after(home.out(), QUESTION)).toMatch(/would interrupt 1 run[\s\S]*Customer returns {3}Implementing phase 1/);
  expect(after(home.out(), QUESTION)).not.toContain("Gift wrap");
  // Released, the late rescan lands; the step then lands too, and nothing is working: the title loses its number.
  s.letGo();
  s.release();
  await home.interrupts([]);
  await waitFor(() => after(home.out(), "\x1b]0;").startsWith(titleSet("Kiln · acme-shop")), 30_000);
  // With nothing working a press stops everything at once, asking nothing.
  home.press();
  expect(await home.ended()).toBe(130);
  expect(questions(home.out())).toBe(1);
  await waitFor(() => !alive(returns.pid) && !alive(gift.pid), 30_000);
  const end = after(home.out(), TITLE_PUT_BACK);
  expect(end.startsWith(TITLE_PUT_BACK)).toBe(true);
  expect(end.lastIndexOf("\x1b]0;Kiln")).toBe(-1);
}, 240_000);

it.runIf(unix)("with its output not a terminal, writes no title, and an interrupt stops a working run at once (AC-WHERE-02, AC-STOP-02)", async () => {
  const s = await setUp(release => [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }]);
  const home = await startHome(s, false);
  const returns = await home.open("Customer returns");
  await returns.start();
  await home.interrupts(["Customer returns"]);
  home.press();
  expect(await home.ended()).toBe(130);
  await waitFor(() => !alive(returns.pid), 30_000);
  expect(home.out()).not.toContain(QUESTION);
  expect(home.out()).not.toContain("\x1b]0;");
  expect(home.out()).not.toContain("\x1b[22;0t");
}, 180_000);

// Catches a title left behind, or written again by a late refresh, when the home exits from its page (AC-WHERE-02).
it.runIf(unix)("Exit Kiln from the page puts the tab's title back, and nothing writes it again (AC-WHERE-02)", async () => {
  const s = await setUp(release => [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }]);
  const home = await startHome(s);
  await waitFor(() => home.out().includes(titleSaveAndSet("Kiln · acme-shop")), 10_000);
  expect(await home.post("/api/home/exit", { mode: "nothing_working", stops: (await home.list()).exit.token })).toEqual({ status: 200, body: { ok: true, outcome: "exited" } });
  expect(await home.ended()).toBe(0);
  const end = after(home.out(), TITLE_PUT_BACK);
  expect(end.startsWith(TITLE_PUT_BACK)).toBe(true);
  expect(end.lastIndexOf("\x1b]0;Kiln")).toBe(-1);
}, 120_000);

it.runIf(unix).each([["SIGTERM", 143], ["SIGHUP", 129]] as const)("a stop signal (%s) while a working run would be interrupted stops at once, and puts the title back (AC-STOP-02, AC-WHERE-02)", async (signal, code) => {
  const s = await setUp(release => [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }]);
  const home = await startHome(s);
  const returns = await home.open("Customer returns");
  await returns.start();
  await home.interrupts(["Customer returns"]);
  process.kill(home.pid, signal);
  expect(await home.ended()).toBe(code);
  await waitFor(() => !alive(returns.pid), 30_000);
  expect(home.out()).not.toContain(QUESTION);
  expect(home.out()).toContain(TITLE_PUT_BACK);
}, 180_000);

it.runIf(unix && process.getuid?.() !== 0)("a press whose rescan fails decides at once on its own probes, and a second press stops (AC-STOP-01)", async () => {
  const s = await setUp(release => [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }]);
  const spare = join(s.repo, "source-material", "spare");
  mkdirSync(spare, { recursive: true });
  writeFileSync(join(spare, "spare-brief.md"), "# Brief: Spare\n");
  const home = await startHome(s);
  const returns = await home.open("Customer returns");
  await returns.start();
  await home.interrupts(["Customer returns"]);
  // A folder under source-material/ made unreadable after start-up: listing it throws, so the repository's scan rejects.
  chmodSync(spare, 0o000);
  try {
    await expect(scanForHome({ name: "acme-shop", path: s.repo }, s.env, REAL_GIT)).rejects.toThrow();
    const pressed = Date.now();
    home.press();
    await waitFor(() => questions(home.out()) === 1, 15_000);
    expect(Date.now() - pressed).toBeLessThan(3_000);
    expect(after(home.out(), QUESTION)).toMatch(/would interrupt 1 run[\s\S]*Customer returns {3}Implementing phase 1/);
    home.press();
    expect(await home.ended()).toBe(130);
    await waitFor(() => !alive(returns.pid), 30_000);
    expect(home.out()).toContain("Interrupting Customer returns…");
  } finally { chmodSync(spare, 0o755); }
}, 180_000);
