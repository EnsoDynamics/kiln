// Exit Kiln on the home screen (Kiln Home Status and Navigation AC-EXIT-02 to 07; technical design
// "Exit Kiln", "Stopping a run"): a real home process and the real runs it starts, scripted provider
// sessions gated on a file so a run is provably working, and the home's own routes as its exit page
// sends them. No paid calls. The run's side of the hold is in src/engine/exit-hold.integration.test.ts.

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, git, installStandIns, type Sandbox } from "../test-support/git-repositories.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { landingSession } from "../test-support/engine-harness.js";
import { prdStateDirectory, readJsonLines, stateRoot } from "../state/state-files.js";
import { allLines } from "./place.js";
import type { HomeList } from "./home.js";
import type { Snapshot } from "../engine/snapshot.js";
import { EXIT_HOLD_HOME_REASON, type ExitNotice } from "../engine/engine.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { methodOf, takePlanLock, updatePlanFile } from "../requirements/plan.js";
import { processStartTime } from "../platform/process-start-time.js";

let sandbox: Sandbox | undefined;
const pids: number[] = [];
interface KilnProcess { child: ChildProcess; out: () => string; exited: Promise<number | null> }
let processes: KilnProcess[] = [];
beforeEach(() => { processes = []; pids.length = 0; });
afterEach(async () => {
  // SIGTERM is Kiln's ordinary stop: each Kiln ends its sessions and Git helpers before it exits, so none is
  // left writing into the sandbox as it is removed (SIGKILL would orphan them). SIGKILL only what outlives 20 seconds.
  const live = [...processes.filter(one => one.child.exitCode === null && one.child.signalCode === null).map(one => one.child.pid!), ...pids];
  const signal = (pid: number, name: NodeJS.Signals) => { try { process.kill(pid, name); } catch { /* Already ended. */ } };
  for (const pid of live) signal(pid, "SIGTERM");
  const deadline = Date.now() + 20_000;
  while (live.some(alive) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  for (const pid of live) signal(pid, "SIGKILL");
  await Promise.all(processes.map(one => one.exited));
  await sandbox?.cleanup(); sandbox = undefined;
});

const CLI = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
const FOLDER = "docs/prds/customer-returns";

function kilnProcess(cwd: string, args: string[], env: NodeJS.ProcessEnv): KilnProcess {
  const child = spawn(process.execPath, [CLI, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout!.setEncoding("utf8").on("data", (text: string) => (out += text));
  child.stderr!.setEncoding("utf8").on("data", (text: string) => (out += text));
  const exited = new Promise<number | null>(resolve => child.once("exit", code => resolve(code)));
  const one = { child, out: () => out, exited };
  processes.push(one);
  return one;
}

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/**
 * A repository holding the fixture build PRD and a quiet one, a home process in it, and the scenario
 * its runs' sessions follow. `release` lets the first phase session land.
 */
async function setUp(sessions: (release: string) => unknown[], beforeHome?: (sandbox: Sandbox, repo: string) => Promise<void>) {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "acme-shop");
  const repo = createRepository(sandbox, "acme-shop", origin.url);
  commitFiles(sandbox, repo, FOLDER, prdDirectoryFiles());
  commitFiles(sandbox, repo, "docs/changes/gift-wrap", { "gift-wrap-prd.md": "# PRD: Gift wrap\n" });
  // Two more build PRDs, so several runs can work at once.
  for (const [folder, title] of [["order-export", "Order export"], ["stock-alerts", "Stock alerts"]]) {
    commitFiles(sandbox, repo, `docs/prds/${folder}`, Object.fromEntries(Object.entries(prdDirectoryFiles()).map(([name, text]) => [name === "customer-returns-prd.md" ? `${folder}-prd.md` : name, name === "customer-returns-prd.md" ? text.replace("# PRD: Customer returns", `# PRD: ${title}`) : text])));
  }
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);
  const release = join(sandbox.root, "release");
  const scenario = join(sandbox.root, "sessions.json");
  writeFileSync(scenario, JSON.stringify({ sessions: sessions(release) }));
  const first = Number((await reservePortRange()).split("-")[0]);
  // The gh stand-in logs every call it is given here, so a test can see an exit asked GitHub to change nothing.
  const ghState = join(sandbox.root, "gh-state.json");
  const env = { ...sandbox.env, GIT_OPTIONAL_LOCKS: "0", KILN_STANDIN_SCENARIO: scenario, KILN_STANDIN_GH_STATE: ghState, KILN_NO_BROWSER: "1", PATH: [bin, sandbox.env.PATH ?? process.env.PATH ?? ""].join(delimiter), KILN_PORT_RANGE: `${first}-${Math.min(first + 40, 65535)}` };
  await beforeHome?.(sandbox, repo);
  const home = kilnProcess(repo, [], env);
  await waitFor(() => /is at (http:\S+\/home)/.test(home.out()), 30_000);
  const address = /is at (http:\S+\/home)/.exec(home.out())![1]!;
  const homeOrigin = new URL(address).origin;
  const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]!;
  const headers = { "X-Kiln-Token": token, Origin: homeOrigin, "Content-Type": "application/json" };
  const list = async () => await (await fetch(`${homeOrigin}/api/home/list`, { headers })).json() as HomeList;
  const post = async (route: string, body?: unknown) => {
    const response = await fetch(`${homeOrigin}${route}`, { method: "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() as { ok: boolean; outcome?: string; code?: string; reason?: string; list?: HomeList } };
  };
  /** Opens a line in a Kiln the home starts, and gives the run's page requests. */
  const open = async (title: string) => {
    await waitFor(async () => allLines(await list()).some(item => item.title === title), 20_000);
    const item = allLines(await list()).find(one => one.title === title)!;
    const opened = await post("/api/home/open", { item: item.id });
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    const runAddress = (opened.body as { address?: string }).address!;
    const runOrigin = new URL(runAddress).origin;
    const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(runAddress)).text())![1]!;
    const runHeaders = { "X-Kiln-Token": runToken, Origin: runOrigin, "Content-Type": "application/json" };
    const pid = (await (await fetch(`${runOrigin}/api/control/v1/capabilities`, { headers: runHeaders })).json() as { instance: { pid: number } }).instance.pid;
    pids.push(pid);
    const snapshot = async () => await (await fetch(`${runOrigin}/api/snapshot`, { headers: runHeaders })).json() as Snapshot;
    await waitFor(async () => (await snapshot()).home?.startedHere === true, 20_000);
    return {
      pid, snapshot, id: item.id, address: runAddress,
      start: async () => {
        // Start as the harness presses it, no start preview; refused until Kiln has read the agents' models, as the page's button waits for.
        let answer = "";
        await waitFor(async () => {
          const response = await fetch(`${runOrigin}/api/start`, { method: "POST", headers: runHeaders, body: JSON.stringify({ refinementConfirmed: true }) });
          answer = await response.text();
          return response.status === 200;
        }, 30_000).catch(error => { throw new Error(answer, { cause: error }); });
      },
    };
  };
  /** The home's event stream, as its page holds it. */
  const events = () => {
    let received = "";
    void fetch(`${homeOrigin}/api/home/events?token=${token}`).then(async response => {
      const reader = response.body!.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; received += Buffer.from(value).toString("utf8"); }
    }).catch(() => undefined);
    return () => received;
  };
  const calls = () => readJsonLines<{ prompt: string }>(`${scenario}.calls.jsonl`).length;
  /** A `kiln` command run to its end in the repository, as a person or bot runs it, with its JSON answer. */
  const cli = async (args: string[]) => {
    const one = kilnProcess(repo, [...args, "--json"], env);
    const code = await one.exited;
    const out = one.out();
    return { code, out, json: <T = CliAnswer>() => JSON.parse(out.slice(out.indexOf("{"))) as T };
  };
  /** A run started with `kiln run` in its own terminal, started building. */
  const ownRun = async (folder: string) => {
    const own = kilnProcess(repo, ["run", folder], { ...env, KILN_PORT_RANGE: await reservePortRange() });
    await waitFor(() => /http:\/\/127\.0\.0\.1:\d+\/[\w-]+/.test(own.out()), 30_000);
    const runAddress = /(http:\/\/127\.0\.0\.1:\d+\/[\w-]+)/.exec(own.out())![1]!;
    const runOrigin = new URL(runAddress).origin;
    const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(runAddress)).text())![1]!;
    // Start is refused until Kiln has read the agents' models, as the page's button waits for.
    let answer = "";
    await waitFor(async () => {
      const response = await fetch(`${runOrigin}/api/start`, { method: "POST", headers: { "X-Kiln-Token": runToken, Origin: runOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ refinementConfirmed: true }) });
      answer = await response.text();
      return response.status === 200;
    }, 30_000).catch(error => { throw new Error(answer, { cause: error }); });
    const headers = { "X-Kiln-Token": runToken, Origin: runOrigin };
    return { ...own, address: runAddress, snapshot: async () => await (await fetch(`${runOrigin}/api/snapshot`, { headers })).json() as Snapshot };
  };
  const stateDirectory = prdStateDirectory(stateRoot(env), repo, "acme-shop", FOLDER);
  /** Every gh call that would change a pull request. */
  const prChanges = () => readJsonLines<string[]>(`${ghState}.calls.jsonl`).filter(args => args[0] === "pr" && !["view", "list", "status", "checks", "diff"].includes(args[1]!));
  /** The calls gh was given at all, so a test can see the log is being written. */
  const ghCalls = () => readJsonLines<string[]>(`${ghState}.calls.jsonl`).length;
  return { repo, home, list, post, open, events, calls, cli, ownRun, stateDirectory, env, prChanges, ghCalls, homeOrigin, release: () => writeFileSync(release, "go") };
}

/** What a `kiln` command answers with `--json`. */
interface CliAnswer<Data = Record<string, unknown>> { ok: boolean; data: Data; errors: { code: string; message: string; next_command?: string }[] }
/** What `kiln status --json` answers for one PRD. */
interface StatusAnswer { status_token: string; controls: { name: string; available: boolean; modes?: string[] }[] }

const gated = (release: string, file = "src/intake.txt") => ({ actions: [{ waitForFile: release }, ...landingSession(file).actions] });
const lastLine = (out: string) => out.trimEnd().split("\n").at(-1);

/** Every JSON file under a directory, as text: where the session records sit. */
function jsonUnder(directory: string): string {
  let text = "";
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) text += jsonUnder(path);
    else if (name.endsWith(".json")) text += readFileSync(path, "utf8");
  }
  return text;
}

it("with nothing working, lists no run, even one it started that waits for the person, stops every run it started and exits with code 0 and its last line (AC-EXIT-02, AC-EXIT-03, AC-EXIT-07)", async () => {
  const s = await setUp(() => [{ actions: [{ result: "Which fields does the returns form need?" }, { exit: 0 }] }]);
  const gift = await s.open("Gift wrap");
  // A run this home started, stopped for the person: under Needs you, not working, so the exit page lists nothing (AC-EXIT-03).
  const returns = await s.open("Customer returns");
  await returns.start();
  await waitFor(async () => (await s.list()).needsYou.some(item => item.title === "Customer returns" && item.startedHere), 30_000);
  const exit = (await s.list()).exit;
  expect(exit).toMatchObject({ state: "open", stops: [], keepsRunning: [] });
  // A mode that doesn't fit is refused, and nothing stops.
  expect(await s.post("/api/home/exit", { mode: "now", stops: exit.token })).toMatchObject({ status: 409, body: { code: "exit_unavailable" } });
  // So is kiln home exit --after-current-step: refused with its reason, and the home neither waits nor exits (AC-CLI-01).
  const after = await s.cli(["home", "exit", "--after-current-step", "--only-if-status-matches", exit.token]);
  expect(after.code, after.out).toBe(3);
  expect(after.json().errors[0]).toMatchObject({ code: "exit_unavailable", message: "Nothing is working, so nothing is interrupted. Use Exit Kiln." });
  expect(s.home.child.exitCode).toBeNull();
  expect((await s.list()).exit.state).toBe("open");
  const told = s.events();
  await new Promise(resolve => setTimeout(resolve, 300));
  const before = gitState(s.repo);
  const pullRequestChanges = s.prChanges();
  expect(await s.post("/api/home/exit", { mode: "nothing_working", stops: exit.token })).toEqual({ status: 200, body: { ok: true, outcome: "exited" } });
  expect(await s.home.exited).toBe(0);
  await waitFor(() => !alive(gift.pid) && !alive(returns.pid), 15_000);
  // No agent process is left, and no ref, worktree, file or pull request changed (AC-EXIT-04, by AC-EXIT-06's Exit Kiln).
  await waitFor(() => !agentProcessLeft(), 10_000);
  expect(gitState(s.repo)).toBe(before);
  expect(s.prChanges()).toEqual(pullRequestChanges);
  expect(lastLine(s.home.out())).toBe(`Kiln's home screen exited from the page. Run cd ${s.repo} && kiln to open it again.`);
  // Every page is told, with the home named and nothing interrupted.
  const notice = JSON.parse(/event: exited\ndata: (.+)\n/.exec(told())![1]!) as ExitNotice;
  expect(notice).toMatchObject({ what: "home", via: "browser", command: `cd ${s.repo} && kiln` });
  expect(notice.interrupted).toBeUndefined();
}, 120_000);

it("refuses a stale token, observes a plan read while waiting for a working run, keeps open on request, and exits once the step ends (AC-EXIT-04 to 06, AC-READING-02)", async () => {
  let releaseExternalPlan: (() => void) | undefined;
  let holdExternalPlan: (() => Promise<() => void>) | undefined;
  let savePlanFailure: (() => void) | undefined;
  const s = await setUp(release => [gated(release), landingSession("src/credit.txt")], async (fixture, repo) => {
    const skill = join(fixture.root, "claude-config", "skills", "using-the-enso-method", "SKILL.md");
    mkdirSync(dirname(skill), { recursive: true });
    writeFileSync(skill, "---\nname: using-the-enso-method\n---\n# Test method\n");
    const { fingerprint } = methodOf(skill, fixture.env);
    const root = dirname(modelDefaultsPath(fixture.env));
    const start = (await processStartTime(process.pid))!;
    holdExternalPlan = async () => {
      const release = await takePlanLock(root, {
        agentId: "claude_code", fingerprint, startedAt: new Date().toISOString(),
        pid: process.pid, processStartTime: start, ranOn: { agentId: "claude_code", from: "model_defaults" },
      });
      expect(release).toBeTypeOf("function");
      return release!;
    };
    releaseExternalPlan = await holdExternalPlan();
    savePlanFailure = () => updatePlanFile(root, file => {
      file.failures.claude_code = { [fingerprint]: { reason: "Another plan reader reported a failure.", at: new Date().toISOString() } };
    });
    commitFiles(fixture, repo, "source-material/pickup", { "pickup-brief.md": "# Brief: Pickup\n" });
  });
  await waitFor(async () => {
    const list = await s.list();
    return list.plan.status === "reading" && list.plan.agent === "Claude Code" && list.ready.some(item => item.nextStep?.state === "checking");
  }, 20_000);
  const returns = await s.open("Customer returns");
  const before = (await s.list()).exit.token;
  await returns.start();
  // Setting up the worktree is a step of its own, which would end the wait: act once phase 1 runs.
  await waitFor(async () => (await s.list()).exit.stops.some(stop => stop.title === "Customer returns" && stop.doing?.text === "Running phase 1"), 30_000);
  const working = await s.list();
  expect(working.exit.state).toBe("open");
  // The list the page showed is no longer the list: refused with the current one, nothing stopped (AC-EXIT-06).
  const stale = await s.post("/api/home/exit", { mode: "now", stops: before });
  expect(stale).toMatchObject({ status: 409, body: { code: "stale_status_token" } });
  expect(stale.body.list!.exit.token).toBe(working.exit.token);
  expect(await s.post("/api/home/exit", { mode: "nothing_working", stops: working.exit.token })).toMatchObject({ status: 409, body: { code: "exit_unavailable" } });
  // Exit after the current step: the home waits, the line says so, and the run hears it.
  expect(await s.post("/api/home/exit", { mode: "after_current_step", stops: working.exit.token })).toEqual({ status: 200, body: { ok: true, outcome: "exit_waiting" } });
  expect((await s.list()).exit.state).toBe("waiting");
  expect(allLines(await s.list()).find(item => item.title === "Customer returns")).toMatchObject({ startedHere: true, waitedFor: true });
  await waitFor(async () => (await returns.snapshot()).home?.exiting === true, 10_000);
  // The other reader left without saving an answer. Home settles its checking rows without launching a replacement.
  releaseExternalPlan!();
  await waitFor(async () => {
    const list = await s.list();
    return list.exit.state === "waiting" && list.plan.status === "none" && !list.plan.reading
      && list.ready.some(item => item.title === "Pickup" && item.nextStep?.state === "unknown");
  }, 20_000);
  // A read another Kiln starts while the home waits shows on the progress line too, and leaves once it ends (AC-READING-01, AC-READING-02).
  const duringWait = await holdExternalPlan!();
  await waitFor(async () => { const list = await s.list(); return list.exit.state === "waiting" && list.plan.status === "reading"; }, 20_000);
  duringWait();
  await waitFor(async () => { const list = await s.list(); return list.exit.state === "waiting" && list.plan.status === "none" && !list.plan.reading; }, 20_000);
  expect(await s.post("/api/requirements-plan/read")).toMatchObject({ status: 409, body: { reason: "The home screen is exiting." } });
  // Keep Kiln open: the wait is cancelled everywhere.
  savePlanFailure!();
  expect(await s.post("/api/home/keep-open")).toEqual({ status: 200, body: { ok: true, outcome: "kept_open" } });
  expect((await s.list()).exit.state).toBe("open");
  await waitFor(async () => (await s.list()).plan.failure === "Another plan reader reported a failure.", 20_000);
  await waitFor(async () => (await returns.snapshot()).home?.exiting === undefined, 10_000);
  expect(await s.post("/api/home/keep-open")).toEqual({ status: 200, body: { ok: true, outcome: "not_waiting" } });
  // A second external read saves its failure before the working run's step ends.
  const finishExternalPlan = await holdExternalPlan!();
  expect(await s.post("/api/requirements-plan/read")).toMatchObject({ status: 200 });
  await waitFor(async () => {
    const { plan } = await s.list();
    return plan.status === "reading" && plan.agent === "Claude Code";
  }, 20_000);
  expect(await s.post("/api/home/exit", { mode: "after_current_step", stops: (await s.list()).exit.token })).toMatchObject({ status: 200 });
  savePlanFailure!();
  finishExternalPlan();
  await waitFor(async () => {
    const { exit, plan } = await s.list();
    return exit.state === "waiting" && plan.status === "failed" && !plan.reading && plan.failure === "Another plan reader reported a failure.";
  }, 20_000);
  // The step ends: the run starts no next phase and the home exits.
  // The step lands and pushes a commit on the run's branch; the exit itself adds, removes or moves no branch or worktree, and asks GitHub for nothing (AC-EXIT-04).
  const shape = branchesAndWorktrees(s.repo);
  const pullRequestChanges = s.prChanges();
  s.release();
  expect(await s.home.exited).toBe(0);
  await waitFor(() => !alive(returns.pid), 15_000);
  expect(s.calls()).toBe(1);
  await waitFor(() => !agentProcessLeft(), 10_000);
  expect(branchesAndWorktrees(s.repo)).toBe(shape);
  expect(s.prChanges()).toEqual(pullRequestChanges);
  expect(lastLine(s.home.out())).toBe(`Kiln's home screen exited from the page. Run cd ${s.repo} && kiln to open it again.`);
}, 180_000);

it("Exit now interrupts a working run as Ctrl+C does, naming what it was doing, and exits (AC-EXIT-04, AC-EXIT-07)", async () => {
  const s = await setUp(release => [gated(release)]);
  const returns = await s.open("Customer returns");
  await returns.start();
  // The step's start time reaches the home once the session's run is recorded.
  await waitFor(async () => (await s.list()).exit.stops.some(stop => stop.title === "Customer returns" && stop.doing?.text === "Running phase 1" && !!stop.doing.since), 30_000);
  // Where it was interrupted is the run's own status line, as the home list shows it.
  const stop = (await s.list()).exit.stops.find(stop => stop.title === "Customer returns")!;
  const doing = stop.doing!.text;
  expect(doing).toBe("Running phase 1");
  // How long it has been at it: since the step started, no later than now (AC-EXIT-02).
  expect(Date.parse(stop.doing!.since!)).toBeLessThanOrEqual(Date.now());
  expect(Date.now() - Date.parse(stop.doing!.since!)).toBeLessThan(120_000);
  // The run's page's Exit Kiln leads to the home's exit page, which lists the run with its step and time (AC-EXIT-01, AC-EXIT-02).
  let heard: (() => string) | undefined;
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(returns.address, { width: 1280, height: 900 });
    await page.waitFor(`document.querySelector("[data-exit-kiln]")`, 20_000);
    await page.evaluate(`document.querySelector("[data-exit-kiln]").click()`);
    await page.waitFor(`location.href === ${JSON.stringify(`${s.homeOrigin}/home/exit`)} && document.querySelectorAll("[data-stop]").length === 1`, 20_000);
    expect(await page.evaluate<string>(`document.querySelector("[data-stop]").innerText`)).toMatch(/^Customer returns\s+Running phase 1 · .+ on this step$/);
    // The page's own choices reach the home: Exit after the current step makes it wait, and Keep Kiln open cancels that (AC-EXIT-04, AC-EXIT-05).
    await page.click(`[data-mode="after_current_step"]`);
    await waitFor(async () => (await s.list()).exit.state === "waiting", 10_000);
    await waitFor(async () => (await returns.snapshot()).home?.exiting === true, 10_000);
    await page.waitFor(`!!document.querySelector("[data-keep-open]") && !document.querySelector("[data-keep-open]").disabled`, 10_000);
    await page.click("[data-keep-open]");
    await waitFor(async () => (await s.list()).exit.state === "open", 10_000);
    await waitFor(async () => (await returns.snapshot()).home?.exiting === undefined, 10_000);
    expect(alive(returns.pid)).toBe(true);
    const told = s.events();
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(await s.post("/api/home/exit", { mode: "now", stops: (await s.list()).exit.token, via: "command_line" })).toEqual({ status: 200, body: { ok: true, outcome: "exited" } });
    // While it stops its runs, Keep Kiln open is refused as the exit it is too late for, not left unanswered.
    expect(await s.post("/api/home/keep-open")).toMatchObject({ status: 409, body: { code: "exit_unavailable" } });
    // The open exit page says the home screen exited, in its header too, with no counts and no Exit Kiln (AC-EXIT-07).
    await page.waitFor(`document.body.innerText.includes("The home screen has exited.")`, 20_000);
    expect(await page.evaluate<string>(`document.querySelector("header").innerText`)).toContain("Home screen exited");
    expect(await page.evaluate<boolean>(`Boolean(document.querySelector("[data-exit-kiln]") || document.querySelector("[data-testid=counts]"))`)).toBe(false);
    expect(await page.evaluate<string>("document.body.innerText")).toContain("Interrupted while running phase 1. It picks up there next time.");
    await page.close();
    heard = told;
  } finally { await chrome.close(); }
  const told = heard!;
  expect(await s.home.exited).toBe(0);
  await waitFor(() => !alive(returns.pid), 30_000);
  const notice = JSON.parse(/event: exited\ndata: (.+)\n/.exec(told())![1]!) as ExitNotice;
  expect(notice).toMatchObject({ what: "home", via: "command_line", interrupted: [{ title: "Customer returns", doing }] });
  expect(lastLine(s.home.out())).toBe(`Kiln's home screen exited from the command line. Run cd ${s.repo} && kiln to open it again.`);
  // Recorded as Ctrl+C records it, so the run picks up there next time.
  expect(jsonUnder(s.stateDirectory)).toMatch(/"interruptedBy":\s*"sigint"/);
}, 180_000);

it("a home killed while it waits lifts the hold, and the run carries on (AC-EXIT-05, AC-NAV-04)", async () => {
  const s = await setUp(release => [gated(release), landingSession("src/credit.txt"), { actions: [{ waitForFile: join(sandbox!.root, "never") }] }]);
  const returns = await s.open("Customer returns");
  await returns.start();
  // Setting up the worktree is a step of its own, which would end the wait: act once phase 1 runs.
  await waitFor(async () => (await s.list()).exit.stops.some(stop => stop.title === "Customer returns" && stop.doing?.text === "Running phase 1"), 30_000);
  expect(await s.post("/api/home/exit", { mode: "after_current_step", stops: (await s.list()).exit.token })).toMatchObject({ status: 200 });
  await waitFor(async () => (await returns.snapshot()).home?.exiting === true, 10_000);
  s.home.child.kill("SIGKILL");
  await s.home.exited;
  await waitFor(async () => (await returns.snapshot()).home === undefined, 10_000);
  // With its home screen gone, the run exits alone: its own exit choices, on its page and from kiln status, while it still works (AC-EXIT-01).
  expect((await returns.snapshot()).exit).toMatchObject({ available: true, modes: ["after_current_step", "now"], working: true });
  expect((await s.cli(["status", FOLDER])).json<StatusAnswer>().controls.find(one => one.name === "exit")).toMatchObject({ available: true, modes: ["after_current_step", "now"] });
  s.release();
  // Phase 1 lands and phase 2 starts: nothing holds the run any more.
  await waitFor(() => s.calls() >= 2, 60_000);
  expect(alive(returns.pid)).toBe(true);
}, 180_000);

// Catches a page change, a return to the home or a closed tab that pauses, holds or stops a working run (AC-NAV-04), and a run page other than its first that loses All work (AC-NAV-02).
it("keeps a run it started and a run started with kiln run working while the person moves between a run's pages, returns home and closes the tab (AC-NAV-02, AC-NAV-04)", async () => {
  const s = await setUp(release => [gated(release), gated(release, "src/stock.txt"), landingSession("src/credit.txt"), landingSession("src/credit.txt"), { actions: [{ waitForFile: `${release}-never` }] }, { actions: [{ waitForFile: `${release}-never` }] }]);
  const returns = await s.open("Customer returns");
  await returns.start();
  const own = await s.ownRun("docs/prds/stock-alerts");
  const working = async () => (await s.list()).workingNow.map(item => item.title).sort();
  await waitFor(async () => (await working()).join() === "Customer returns,Stock alerts", 30_000);
  const homeAddress = `${s.homeOrigin}/home`;
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(homeAddress, { width: 1280, height: 900 });
    const button = `document.querySelector(${JSON.stringify(`li[data-item=${JSON.stringify(returns.id)}] button[data-open]`)})`;
    await page.waitFor(`${button} && !${button}.disabled`, 20_000);
    await page.click(`li[data-item=${JSON.stringify(returns.id)}] button[data-open]`);
    await page.waitFor(`location.href.startsWith(${JSON.stringify(returns.address)})`, 20_000);
    // A session's page leads back to the run, and the run's page to the home (Kiln Follow Your Run UI AC-BACK-01).
    await page.navigate(`location.href = ${JSON.stringify(`${returns.address}/phase/1`)}`);
    await page.waitFor(`location.pathname.endsWith("/phase/1") && !!document.querySelector('main[data-page=session]')`, 20_000);
    expect(await page.evaluate(`document.querySelector("[data-all-work]")`)).toBeNull();
    await page.click("[data-back]");
    await page.waitFor(`document.querySelector("[data-all-work]")?.href === ${JSON.stringify(homeAddress)}`, 10_000);
    // The run's page counts what the home lists: both runs working, nothing needing the person (AC-NAV-03).
    await page.waitFor(`document.querySelector('[data-testid="counts"]')?.textContent === "2 working"`, 10_000);
    await page.click("[data-all-work]");
    await page.waitFor(`location.href === ${JSON.stringify(homeAddress)} && document.querySelectorAll("li[data-item]").length > 0`, 20_000);
    await page.close();
  } finally { await chrome.close(); }
  // The tab is gone: both runs still work, neither paused nor held, and the home waits to exit for nothing.
  await new Promise(resolve => setTimeout(resolve, 1_000));
  expect(await working()).toEqual(["Customer returns", "Stock alerts"]);
  expect((await s.list()).exit.state).toBe("open");
  for (const run of [returns, own]) {
    const snapshot = await run.snapshot();
    // `words` is what Pause would offer.
    expect(snapshot.pause).toEqual({ pending: false, active: false, words: expect.anything() });
    expect(snapshot.home?.exiting).toBeUndefined();
    expect(snapshot.home?.held).toBeUndefined();
    expect(snapshot.feature.state).toBe("implementing");
  }
  expect(alive(returns.pid)).toBe(true);
  expect(own.child.exitCode).toBeNull();
  // Released, each lands its phase and starts the next.
  s.release();
  await waitFor(() => s.calls() >= 4, 60_000);
  for (const run of [returns, own]) await waitFor(async () => (await run.snapshot()).activities?.find(row => row.id === "1")?.state === "done", 30_000);
}, 180_000);

/** The repository's refs, worktrees and working state: what an exit must leave as it was. */
function gitState(repo: string): string {
  return ["for-each-ref", "worktree list --porcelain", "status --porcelain"].map(args => git(sandbox!, repo, ...args.split(" "))).join("\n");
}

/**
 * Every local branch's name and every worktree's folder and branch, without the commits they point at: what a step
 * that lands and pushes its phase leaves as it was, so only the exit could change them.
 */
function branchesAndWorktrees(repo: string): string {
  const refs = git(sandbox!, repo, "for-each-ref", "--format=%(refname)", "refs/heads");
  const worktrees = git(sandbox!, repo, "worktree", "list", "--porcelain").split("\n").filter(line => /^(worktree|branch) /.test(line)).join("\n");
  return `${refs}\n${worktrees}`;
}

/** Whether any process still runs an agent stand-in from the sandbox's `bin`. */
const agentProcessLeft = () => execFileSync("ps", ["-ax", "-o", "command="], { encoding: "utf8" }).includes(join(sandbox!.root, "bin"));

it("from the command line: lists the exits a working home offers, waits after the current step with a run held under Idle and a line opened then held, refuses a started run's own exit, keeps open, then Exit now stops only the runs it started; the run in its own terminal then exits alone (AC-EXIT-01 to 05, AC-EXIT-08, AC-CLI-01, AC-CLI-02, AC-GROUP-04)", async () => {
  const s = await setUp(release => [gated(release), gated(`${release}-b`, "src/credit.txt"), gated(`${release}-c`, "src/stock.txt"), { actions: [{ waitForFile: `${release}-never` }] }]);
  const returns = await s.open("Customer returns");
  await returns.start();
  await waitFor(() => s.calls() >= 1, 30_000);
  const orders = await s.open("Order export");
  await orders.start();
  await waitFor(() => s.calls() >= 2, 30_000);
  // A run started in its own terminal, working too: the home's exit doesn't stop it (AC-EXIT-03).
  const own = await s.ownRun("docs/prds/stock-alerts");
  await waitFor(() => s.calls() >= 3, 30_000);
  await waitFor(async () => (await s.list()).exit.stops.length === 2 && (await s.list()).exit.keepsRunning.length === 1, 30_000);
  const exit = (await s.list()).exit;
  expect(exit.stops.map(stop => stop.title).sort()).toEqual(["Customer returns", "Order export"]);
  expect(exit.keepsRunning.map(run => run.title)).toEqual(["Stock alerts"]);

  // kiln home list offers the two exits with the runs they stop, and not the one Exit Kiln (AC-CLI-02).
  const listed = await s.cli(["home", "list"]);
  expect(listed.code, listed.out).toBe(0);
  type Controls = { controls: { name: string; mode?: string; available: boolean; reason: string | null; stops?: { title: string }[] }[]; exit: { token: string } };
  const listAnswer = listed.json<CliAnswer<Controls>>().data;
  const controls = listAnswer.controls;
  expect(controls.filter(one => one.name === "exit").map(one => [one.mode, one.available, one.reason])).toEqual([["after_current_step", true, null], ["now", true, null],
    ["nothing_working", false, "A run this home screen started is working, or Kiln can't read its state: exit after the current step, or now."]]);
  expect(controls.find(one => one.mode === "now")!.stops!.map(stop => stop.title).sort()).toEqual(["Customer returns", "Order export"]);
  const token = listAnswer.exit.token;
  expect(token).toBe(exit.token);

  // A run this home started can't exit alone: kiln exit points at kiln home exit (AC-EXIT-01).
  const status = await s.cli(["status", FOLDER]);
  const statusAnswer = status.json<StatusAnswer>();
  expect(statusAnswer.controls.find(one => one.name === "exit")).toMatchObject({ available: false });
  const alone = await s.cli(["exit", FOLDER, "--only-if-status-matches", statusAnswer.status_token, "--command-id", "exit-alone"]);
  expect(alone.code, alone.out).toBe(3);
  expect(alone.json().errors[0]).toMatchObject({ code: "control_unavailable" });
  expect(alone.json().errors[0]!.next_command).toContain("kiln home exit");

  // kiln home exit with no flag is the one Exit Kiln: refused while runs it started work, with its reason and the list command; nothing stops (AC-CLI-01, AC-EXIT-06).
  const one = await s.cli(["home", "exit", "--only-if-status-matches", token]);
  expect(one.code, one.out).toBe(3);
  expect(one.json().errors[0]).toMatchObject({ code: "exit_unavailable", message: "A run this home screen started is working. Choose Exit after the current step or Exit now." });
  expect(one.json().errors[0]!.next_command).toContain("kiln home list --json");
  expect(s.home.child.exitCode).toBeNull();
  expect((await s.list()).exit).toMatchObject({ state: "open", token });
  expect(alive(returns.pid) && alive(orders.pid)).toBe(true);

  // Exit after the current step from the command line: the home waits (AC-CLI-01, AC-EXIT-04).
  const waiting = await s.cli(["home", "exit", "--after-current-step", "--only-if-status-matches", token]);
  expect(waiting.code, waiting.out).toBe(0);
  expect(waiting.json().data).toMatchObject({ outcome: "waiting", mode: "after_current_step" });
  // While the home waits, kiln home list says why Exit after the current step isn't offered again; Exit now still is (AC-CLI-02).
  const waitingControls = (await s.cli(["home", "list"])).json<CliAnswer<Controls>>().data.controls.filter(one => one.name === "exit");
  expect(waitingControls.map(one => [one.mode, one.available, one.reason])).toEqual([["after_current_step", false, "The home screen is already exiting after the current step."], ["now", true, null],
    ["nothing_working", false, "A run this home screen started is working, or Kiln can't read its state: exit after the current step, or now."]]);
  // Nothing more starts while it waits: a line opened now opens held, its Start unavailable (AC-EXIT-04; technical design §Exit Kiln).
  const gift = await s.open("Gift wrap");
  expect((await gift.snapshot()).exit?.holds).toBe(EXIT_HOLD_HOME_REASON);

  // Customer returns finishes its step and holds: listed under Idle as held, with no time on it (`toEqual` admits no `since`) (AC-GROUP-04, AC-EXIT-05).
  writeFileSync(join(sandbox!.root, "release"), "go");
  await waitFor(async () => (await s.list()).idle.some(item => item.title === "Customer returns" && item.state?.kind === "held"), 30_000);
  const held = (await s.list()).idle.find(item => item.title === "Customer returns")!;
  expect(held.state).toEqual({ kind: "held", words: "Step finished · ends when the home screen exits" });
  // kiln home list gives each line's state as the page shows it (AC-CLI-02).
  const heldListed = (await s.cli(["home", "list"])).json<CliAnswer<{ idle: { title: string; state: unknown; group: string }[]; working_now: { title: string; state: { kind: string; words: string }; controls: { name: string; available: boolean; reason: string | null }[] }[] }>>().data;
  expect(heldListed.idle.find(line => line.title === "Customer returns")).toMatchObject({ group: "idle", state: { kind: "held", words: "Step finished · ends when the home screen exits" } });
  expect(heldListed.working_now.find(line => line.title === "Order export")!.state).toMatchObject({ kind: "working", words: "Running phase 1" });
  // A working line's Set aside isn't available, and says why (AC-CLI-02).
  expect(heldListed.working_now.find(line => line.title === "Order export")!.controls[0]).toEqual({ name: "set-aside", available: false, reason: "A line that is working can't be set aside.", invocation: expect.any(Array) });
  expect((await s.list()).workingNow.map(item => item.title).sort()).toEqual(["Order export", "Stock alerts"]);
  expect(s.calls()).toBe(3);
  expect(s.home.child.exitCode).toBeNull();

  // Keep Kiln open from the command line: the held run carries on into its next phase (AC-CLI-01, AC-EXIT-05).
  const kept = await s.cli(["home", "keep-open"]);
  expect(kept.code, kept.out).toBe(0);
  expect((await s.list()).exit.state).toBe("open");
  await waitFor(() => s.calls() >= 4, 30_000);
  await waitFor(async () => (await s.list()).workingNow.some(item => item.title === "Customer returns"), 30_000);

  // Exit now from the command line: both runs it started are interrupted, the own-terminal run keeps working, and no ref, worktree or file changes (AC-EXIT-03, AC-EXIT-04).
  const before = gitState(s.repo);
  // No pull request changes: gh is asked to change none (AC-EXIT-04).
  const pullRequestChanges = s.prChanges();
  const told = s.events();
  await new Promise(resolve => setTimeout(resolve, 300));
  const now = await s.cli(["home", "exit", "--now", "--only-if-status-matches", (await s.list()).exit.token]);
  expect(now.code, now.out).toBe(0);
  expect(now.json().data).toMatchObject({ outcome: "exiting", mode: "now" });
  expect(await s.home.exited).toBe(0);
  await waitFor(() => !alive(returns.pid) && !alive(orders.pid), 30_000);
  const notice = JSON.parse(/event: exited\ndata: (.+)\n/.exec(told())![1]!) as ExitNotice;
  expect(notice.interrupted!.map(run => run.title).sort()).toEqual(["Customer returns", "Order export"]);
  expect(notice.keepsRunning).toEqual([{ title: "Stock alerts", doing: "Running phase 1" }]);
  expect(own.child.exitCode).toBeNull();
  // With the home screen gone, its exit commands stop nothing, the run in its own terminal included, and say so (AC-CLI-02).
  for (const args of [["home", "exit", "--now"], ["home", "exit", "--after-current-step"]]) {
    const answer = await s.cli(args);
    expect(answer.code, answer.out).toBe(0);
    expect(answer.json<CliAnswer<{ outcome: string; message: string }>>().data).toMatchObject({ outcome: "not_running", message: expect.stringContaining("Nothing was stopped.") });
  }
  expect(own.child.exitCode).toBeNull();
  expect((await s.cli(["status", "docs/prds/stock-alerts"])).json<StatusAnswer>().controls.find(one => one.name === "exit")).toMatchObject({ available: true });
  expect(gitState(s.repo)).toBe(before);
  expect(s.prChanges()).toEqual(pullRequestChanges);

  // The run in its own terminal, still working, exits alone from the command line (AC-EXIT-08): after the current step waits, kiln cancel-exit keeps it open, and Exit now ends kiln run with code 0 and no agent process left.
  const STOCK = "docs/prds/stock-alerts";
  const ownStatus = async () => (await s.cli(["status", STOCK])).json<StatusAnswer>();
  expect((await ownStatus()).controls.find(one => one.name === "exit")).toMatchObject({ available: true, modes: ["after_current_step", "now"] });
  const ownWait = await s.cli(["exit", STOCK, "--after-current-step", "--only-if-status-matches", (await ownStatus()).status_token, "--command-id", "own-wait"]);
  expect(ownWait.code, ownWait.out).toBe(0);
  const outcome = async (id: string) => ((await s.cli(["command-status", STOCK, "--command-id", id])).json<{ operation: { outcome: string | null } }>()).operation.outcome;
  await waitFor(async () => await outcome("own-wait") === "exit_waiting", 15_000);
  const cancelled = await s.cli(["cancel-exit", STOCK, "--only-if-status-matches", (await ownStatus()).status_token, "--command-id", "own-cancel"]);
  expect(cancelled.code, cancelled.out).toBe(0);
  await waitFor(async () => await outcome("own-cancel") === "exit_cancelled", 15_000);
  expect(own.child.exitCode).toBeNull();
  const ownNow = await s.cli(["exit", STOCK, "--now", "--only-if-status-matches", (await ownStatus()).status_token, "--command-id", "own-now"]);
  expect(ownNow.code, ownNow.out).toBe(0);
  expect(await own.exited).toBe(0);
  // Every process left started from the sandbox (each stand-in agent runs from its bin) is gone.
  await waitFor(() => !execFileSync("ps", ["-ax", "-o", "command="], { encoding: "utf8" }).includes(sandbox!.root), 10_000);
  expect(gitState(s.repo)).toBe(before);
}, 240_000);

it("a run started with kiln run, listed by a working home: its own exit page's choices reach it, Exit now names where it was interrupted and keeps All work, and Exit after the current step from the command line ends the real process once its step lands (AC-EXIT-07, AC-EXIT-08, AC-CLI-01)", async () => {
  const s = await setUp(release => [gated(release, "src/stock.txt"), gated(`${release}-b`, "src/order.txt"), { actions: [{ waitForFile: `${release}-never` }] }]);
  const STOCK = "docs/prds/stock-alerts";
  const ORDERS = "docs/prds/order-export";
  const stock = await s.ownRun(STOCK);
  await waitFor(() => s.calls() >= 1, 30_000);
  // While it works, its snapshot says what it is doing and since when, as its exit page lists it (AC-EXIT-08).
  await waitFor(async () => (await stock.snapshot()).exit?.doing?.text === "Running phase 1", 20_000);
  const doing = (await stock.snapshot()).exit!.doing!;
  expect(doing.text).toBe("Running phase 1");
  expect(Date.parse(doing.since!)).toBeLessThanOrEqual(Date.now());
  await waitFor(async () => (await s.list()).workingNow.some(item => item.title === "Stock alerts"), 30_000);
  const stockState = prdStateDirectory(stateRoot(s.env), s.repo, "acme-shop", STOCK);
  const text = "document.body.innerText";

  const chrome = await launchChrome();
  try {
    const page = await chrome.open(stock.address, { width: 1280, height: 900 });
    const openExitPage = async () => {
      await page.waitFor(`document.querySelector("[data-exit-kiln]")`, 20_000);
      await page.evaluate(`document.querySelector("[data-exit-kiln]").click()`);
      await page.waitFor(`location.pathname.endsWith("/exit") && document.querySelectorAll("[data-stop]").length === 1`, 20_000);
    };
    // Its header's Exit Kiln opens its own exit page: the run with its step and time, both choices, and the home's quiet line.
    await page.waitFor(`document.querySelector("[data-all-work]")`, 20_000);
    await openExitPage();
    expect(await page.evaluate<string>(`document.querySelector("[data-stop]").innerText`)).toMatch(/^Stock alerts\s+Running phase 1 · .+ on this step$/);
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-mode]")].map(button => button.dataset.mode)`)).toEqual(["after_current_step", "now"]);
    expect(await page.evaluate<string>(`document.querySelector("[data-keeps]").innerText`)).toBe("Not affected. The acme-shop home screen keeps running, with the runs it started.");
    // Exit after the current step reaches the run: it waits, and its page says so.
    await page.evaluate(`document.querySelector('[data-mode="after_current_step"]').click()`);
    await waitFor(async () => (await stock.snapshot()).exit?.waiting === true, 15_000);
    await page.waitFor(`${text}.includes("Stock alerts exits after its current step: Running phase 1.")`, 15_000);
    // Keep Kiln open on the run's page, in the banner that says so, cancels the wait, and the run keeps working.
    await page.waitFor(`!!document.querySelector("[data-exit-banner] [data-keep-open]") && !document.querySelector("[data-exit-banner] [data-keep-open]").disabled`, 15_000);
    await page.evaluate(`document.querySelector("[data-exit-banner] [data-keep-open]").click()`);
    await waitFor(async () => (await stock.snapshot()).exit?.waiting === undefined, 15_000);
    await page.waitFor(`!document.querySelector("[data-exit-banner]")`, 15_000);
    expect(stock.child.exitCode).toBeNull();
    // Waiting again, Keep Kiln open on its exit page cancels the wait too.
    await openExitPage();
    await page.evaluate(`document.querySelector('[data-mode="after_current_step"]').click()`);
    await waitFor(async () => (await stock.snapshot()).exit?.waiting === true, 15_000);
    await page.waitFor(`!!document.querySelector("[data-exit-banner] [data-keep-open]")`, 15_000);
    await openExitPage();
    await page.evaluate(`document.querySelector(".choice [data-keep-open]").click()`);
    await waitFor(async () => (await stock.snapshot()).exit?.waiting === undefined, 15_000);
    // The page shows the wait cancelled before the next press: a press sent with the status the page held while it waited is refused as out of date.
    await page.waitFor(`!document.querySelector("[data-exit-waiting]") && !document.querySelector("[data-exit-banner]")`, 15_000);
    expect(stock.child.exitCode).toBeNull();
    // Exit now reaches the run: interrupted as Ctrl+C interrupts it, and the page names where, keeping All work.
    const homeAddress = `${s.homeOrigin}/home`;
    const before = gitState(s.repo);
    const pullRequestChanges = s.prChanges();
    await openExitPage();
    await page.evaluate(`document.querySelector('[data-mode="now"]').click()`);
    await page.waitFor(`${text}.includes("Stock alerts has exited.")`, 20_000);
    const shown = await page.evaluate<string>(text);
    expect(shown).toContain("Interrupted while running phase 1. It picks up there next time.");
    expect(shown).toContain("kiln run docs/prds/stock-alerts");
    expect(shown).not.toMatch(/Kiln has exited|Nothing is running/);
    expect(await page.evaluate<string>(`document.querySelector("header").innerText`)).toContain("Stock alerts exited");
    expect(await page.evaluate<boolean>(`Boolean(document.querySelector("[data-exit-kiln]") || document.querySelector("[data-testid=counts]"))`)).toBe(false);
    expect(await page.evaluate<string>(`document.querySelector("[data-all-work]").href`)).toBe(homeAddress);
    expect(await stock.exited).toBe(0);
    expect(lastLine(stock.out())).toMatch(/^Kiln exited from the page\..* Run kiln run docs\/prds\/stock-alerts to open it again\.$/);
    expect(jsonUnder(stockState)).toMatch(/"interruptedBy":\s*"sigint"/);
    expect(gitState(s.repo)).toBe(before);
    expect(s.prChanges()).toEqual(pullRequestChanges);
    await page.close();
  } finally { await chrome.close(); }

  // A second run, exited after its current step from the command line: once its step lands, the real kiln run ends with code 0, starting no next phase (AC-EXIT-08, AC-CLI-01).
  const orders = await s.ownRun(ORDERS);
  await waitFor(() => s.calls() >= 2, 30_000);
  const status = (await s.cli(["status", ORDERS])).json<StatusAnswer>();
  const waited = await s.cli(["exit", ORDERS, "--after-current-step", "--only-if-status-matches", status.status_token, "--command-id", "orders-wait"]);
  expect(waited.code, waited.out).toBe(0);
  await waitFor(async () => ((await s.cli(["command-status", ORDERS, "--command-id", "orders-wait"])).json<{ operation: { outcome: string | null } }>()).operation.outcome === "exit_waiting", 15_000);
  expect(orders.child.exitCode).toBeNull();
  writeFileSync(join(sandbox!.root, "release-b"), "go");
  await waitFor(() => orders.child.exitCode !== null, 60_000);
  expect(orders.child.exitCode).toBe(0);
  expect(s.calls()).toBe(2);
  expect(lastLine(orders.out())).toBe("Kiln exited from the command line. Run kiln run docs/prds/order-export to open it again.");
  // Phase 1 landed before it ended, and no agent process is left for either run.
  expect(git(sandbox!, s.repo, "log", "--all", "--format=%s")).toContain("feat: the phase");
  await waitFor(() => !execFileSync("ps", ["-ax", "-o", "command="], { encoding: "utf8" }).includes(join(sandbox!.root, "bin")), 10_000);
  expect(s.home.child.exitCode).toBeNull();
}, 240_000);
