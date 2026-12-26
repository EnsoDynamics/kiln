// `kiln run` on a feature already underway, as a person runs it: it re-checks a stop and carries
// on, says a PRD is already running, and shows a completed feature from its record, staying in
// the foreground with its browser view served until Ctrl+C (AC-KEEP-01).

import { nextViewSnapshot, viewEventReader } from "./test-support/view-event-stream.js";
import { spawn, spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { launchChrome } from "./test-support/headless-chrome.js";
import { recoveryRequest } from "./test-support/phase-recovery-request.js";
import { runPrdOn } from "./test-support/model-choices.js";
import { buildSnapshot } from "./engine/snapshot.js";
import { Engine, type UnderwayDecision } from "./engine/engine.js";
import { readReceipts } from "./control/commands.js";
import { runKilnCommand } from "./kiln-command.js";
import { isCloudServer } from "./platform/cloud-server.js";
import { endProcessTree } from "./platform/helper-process.js";
import type { BrowserOpening } from "./platform/open-browser.js";
import { isProcessLive } from "./platform/process-start-time.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness } from "./test-support/engine-harness.js";
import { PHASES, prdDirectoryFiles } from "./test-support/fixture-documents.js";
import { git } from "./test-support/git-repositories.js";
import { holdInstruction } from "./test-support/held-instruction.js";
import { reservePortRange } from "./test-support/os-ports.js";
import { readPrdRecord, writePrdRecord } from "./state/records.js";
import { stateRoot } from "./state/state-files.js";
import { readWork } from "./control/private-state.js";
import { statusProjection } from "./control/projection.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
let harness: Harness | undefined;
afterEach(() => harness?.cleanup());
let ports = "";
beforeEach(async () => { ports = await reservePortRange(); });

function kilnEnv(h: Harness): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(h.env).filter(([key]) => key.toUpperCase() !== "PATH"));
  return { ...env, PATH: [join(h.sandbox.root, "bin"), h.env.PATH ?? h.env.Path ?? ""].join(delimiter), KILN_NO_BROWSER: "1", KILN_PORT_RANGE: ports };
}

/**
 * A runner whose logind refuses keep-awake (Linux CI) adds Kiln's one honest error line for it;
 * these tests are about the other lines, so it is left out of what they compare. The first
 * line, which names Kiln's version, is left out too, and checked on its own where a stopped phase is checked again.
 */
const withoutKeepAwakeError = (stdout: string) =>
  stdout
    .split("\n")
    .filter((line, index) => !line.startsWith("✗ Can’t keep this computer awake") && !(index === 0 && /^Kiln \d+\.\d+\.\d+/.test(line)))
    .join("\n");

function kilnRun(h: Harness) {
  const result = spawnSync(process.execPath, [cli, "run", "docs/prds/customer-returns", "--resume"], { cwd: h.repository, env: kilnEnv(h), encoding: "utf8", timeout: 50_000 });
  return { exitCode: result.status, stdout: withoutKeepAwakeError(result.stdout), stderr: result.stderr };
}

/**
 * `kiln run` in this process until its output shows `until`, then Ctrl+C, as a person stops a
 * Kiln that would otherwise stay in the foreground. The stop's own line is the output's last.
 */
async function kilnRunUntil(h: Harness, until: (stdout: string) => boolean, whileRunning?: (rawStdout: () => string) => Promise<void>, resumeImmediately = true, opening: BrowserOpening = { kind: "opened" }, path = "docs/prds/customer-returns") {
  let stdout = "";
  let stderr = "";
  const signals = new EventEmitter();
  /** Each browser open: the address, and how many sessions had been launched by then. */
  const opened: { address: string; claudeCalls: number }[] = [];
  const done = runKilnCommand(["run", path, ...(resumeImmediately ? ["--resume"] : [])], {
    cwd: h.repository,
    env: kilnEnv(h),
    stdout: { write: (text: string) => (stdout += text) },
    stderr: { write: (text: string) => (stderr += text) },
    signals,
    openBrowser: async (address) => {
      opened.push({ address, claudeCalls: h.claudeCalls().length });
      return opening;
    },
  });
  let ended = false;
  void done.then(() => (ended = true));
  let exitCode: number;
  try {
    await waitFor(() => ended || until(withoutKeepAwakeError(stdout)), 40_000);
    expect(until(withoutKeepAwakeError(stdout)), `kiln run ended before its output showed what the test waits for:\n${stdout}${stderr}`).toBe(true);
    // What Kiln does next settles before the stop, so the stop's line says where it waits.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await whileRunning?.(() => stdout);
  } finally {
    // An assertion or callback timeout must not leave this separate CLI engine/server
    // running: the harness owns the original engine, not the one runKilnCommand made.
    signals.emit("SIGINT");
    exitCode = await done;
  }
  return { exitCode, stdout: withoutKeepAwakeError(stdout), stderr, opened };
}

const time = String.raw`[ \d]\d:\d\d`;
const opened = String.raw` Opened http://127\.0\.0\.1:\d+/customer-returns`;

describe("kiln run on a feature underway", () => {
  it("closes its test CLI server even when the browser callback fails", async () => {
    harness = await createHarness({ sessions: [{ actions: [{ result: "Waiting for a decision." }] }] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const calls = h.claudeCalls();
    let address: string | undefined;
    await expect(kilnRunUntil(h, stdout => / Opened http/.test(stdout), async stdout => {
      address = /Opened (\S+)/.exec(stdout())![1]!;
      throw new Error("Browser callback failed.");
    })).rejects.toThrow("Browser callback failed.");
    expect(address).toBeDefined();
    await expect(fetch(address!)).rejects.toThrow();
    expect(h.claudeCalls()).toEqual(calls);
  });
  it("over SSH, says where the view is and how to tunnel to it after the line saying what Kiln does next", async () => {
    harness = await createHarness({ sessions: [{ actions: [{ result: "Waiting for a decision." }] }] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const run = await kilnRunUntil(h, stdout => stdout.includes("For example: ssh"), undefined, true, { kind: "remote" });
    const address = /view is at (\S+)/.exec(run.stdout)![1]!;
    const port = new URL(address).port;
    expect(run.stdout.split("\n").slice(1, 4)).toEqual([
      "● Phase 1 still needs you.",
      `● Kiln’s view is at ${address} on this remote machine. Open it from your own computer through an SSH tunnel to port ${port}.`,
      `  For example: ssh -N -L ${port}:127.0.0.1:${port} <this host>`,
    ]);
  });
  it("checks a stopped phase again, and carries on with the next phase once the person has finished it", async () => {
    harness = await createHarness({
      sessions: [{ actions: [{ close: true }, { commit: "feat: intake" }, { result: "Done." }] }, landingSession("src/b.txt"), { actions: [{ result: "I need a decision on the dashboard's columns." }] }],
    });
    const h = harness;
    // Model choices saved with the PRD before Start are kept: a later kiln run starts its sessions with them.
    await runPrdOn(h.engine, { agentId: "claude_code", model: "sonnet", effort: "max" });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.stop).toBeDefined();

    // Nothing changed yet: it still needs the person, and nothing starts (AC-STOP-08).
    // While it waits at Needs you, its browser view and event stream are served (AC-VIEW-05).
    let servedAtNeedsYou: { page: number; state?: string } | undefined;
    const still = await kilnRunUntil(
      h,
      (stdout) => stdout.includes("● Phase 1 still needs you."),
      async (stdout) => {
        // The version comes before what the checks found (AC-START-09).
        expect(stdout()).toMatch(/^Kiln \d+\.\d+\.\d+.*\nCustomer returns /);
        const address = /Opened (\S+)/.exec(stdout())![1]!;
        const page = (await fetch(address)).status;
        const abort = new AbortController();
        const events = await fetch(`${new URL(address).origin}/api/events?token=${h.engine.record.token}`, { signal: abort.signal });
        const readEvent = viewEventReader(events);
        const snapshot = await nextViewSnapshot(readEvent);
        abort.abort();
        servedAtNeedsYou = { page, state: snapshot.feature.state };
      },
    );
    expect(servedAtNeedsYou).toEqual({ page: 200, state: "needs_you" });
    const stillLines = still.stdout.trimEnd().split("\n");
    expect(stillLines[0]).toBe("Customer returns  ·  2 of 4 phases done  ·  phase 1 needs you");
    expect(stillLines[1]).toMatch(new RegExp(`^● Phase 1 still needs you\\.${opened}$`));
    expect(stillLines.at(-1)).toBe("Kiln stopped. Phase 1 still needs you; kiln run checks it again.");
    expect(h.claudeCalls()).toHaveLength(1);

    git(h.sandbox, h.engine.worktreePath, "push", "-q", "-u", "origin", "feature/customer-returns");
    // Unrelated shared-checkout edits still bypass startup checks (AC-START-02).
    // HANDBACK-03 now requires a coherent readable plan; missing required documents
    // are covered by added-plan-handback.integration.test.ts and cannot be ignored.
    writeFileSync(join(h.repository, "scratch.txt"), "the person's own work\n");
    const result = await kilnRunUntil(h, (stdout) => stdout.includes("Returns dashboard  stopped"));
    expect(result.stderr).toBe("");
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines[0]).toBe("Customer returns  ·  2 of 4 phases done  ·  phase 1 needs you");
    expect(lines[1]).toMatch(new RegExp(`^● Phase 1 is done, finished by you\\. Starting phase 2b, Store credit\\.${opened}$`));
    expect(lines[2]).toMatch(new RegExp(`^${time}  2b  Store credit       started$`));
    expect(lines[3]).toMatch(new RegExp(`^${time}  2b  Store credit       done · pushed [0-9a-f]{7}$`));
    expect(lines[4]).toMatch(new RegExp(`^${time}  3   Returns dashboard  started$`));
    expect(lines[5]).toMatch(new RegExp(`^${time}  3   Returns dashboard  stopped · waiting for you at http://127\\.0\\.0\\.1:\\d+/\\S+$`));
    // Kiln waited at Needs you in the foreground until Ctrl+C (AC-KEEP-01).
    expect(lines[6]).toBe("Kiln stopped. Phase 3 still needs you; kiln run checks it again.");
    expect(lines).toHaveLength(7);
    expect(result.exitCode).toBe(130);
    expect(h.claudeCalls()).toHaveLength(3);
    for (const call of h.claudeCalls().slice(1)) expect(call.args.join(" ")).toContain("--model sonnet --effort max");
    // The browser opened on the address the ● line gives, before the next phase's session spawned (AC-START-03).
    expect(result.opened).toEqual([{ address: /Opened (\S+)$/.exec(lines[1]!)![1], claudeCalls: 1 }]);
  });

  it("says the PRD is already running, with its address, and starts nothing, while another kiln run holds it", async () => {
    harness = await createHarness({ sessions: [{ actions: [{ close: true }, { commit: "feat: intake" }, { result: "Done." }] }] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    git(h.sandbox, h.engine.worktreePath, "push", "-q", "-u", "origin", "feature/customer-returns");
    const release = join(h.sandbox.root, "release");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ result: "unused" }] }, { actions: [{ waitForFile: release }, { result: "Stopping." }] }] }));

    const holder = spawn(process.execPath, [cli, "run", "docs/prds/customer-returns", "--resume"], { cwd: h.repository, env: kilnEnv(h), stdio: "ignore" });
    const exited = new Promise((resolve) => holder.once("exit", resolve));
    let holderAddress: string | undefined;
    const deadline = Date.now() + 30_000;
    while (h.claudeCalls().length < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
    expect(h.claudeCalls()).toHaveLength(2);

    try {
      const second = kilnRun(h);
      expect(second.stdout).toMatch(/^Customer returns is already running at http:\/\/127\.0\.0\.1:\d+\/customer-returns\n$/);
      expect(second.exitCode).toBe(1);
      expect(h.claudeCalls()).toHaveLength(2);
      holderAddress = /at (\S+)\n/.exec(second.stdout)![1];
      // The address it gives is the holder's own browser view.
      expect((await fetch(holderAddress!)).status).toBe(200);
    } finally {
      writeFileSync(release, "");
      // The holder stays in the foreground at Needs you; it is stopped as a person would.
      // On Windows a kill ends only Kiln's own process, so its children are ended with it.
      if (process.platform === "win32") endProcessTree(holder.pid, "SIGTERM");
      else holder.kill("SIGINT");
      await exited;
    }
  });

  it("serves its view on a paused feature, where Start carries on (AC-VIEW-05, AC-VIEW-02)", async () => {
    harness = await createHarness({ sessions: [] });
    const h = harness;
    const release = join(h.sandbox.root, "release");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession().actions] }, { actions: [{ result: "Stopping here." }] }] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.claudeCalls().length === 1);
    h.engine.pause();
    writeFileSync(release, "");
    await h.engine.settled();
    expect(h.engine.record.pause.activeSince).toBeDefined();

    let served: { page: number; state?: string; start: number } | undefined;
    await kilnRunUntil(
      h,
      (stdout) => / Opened http/.test(stdout),
      async (stdout) => {
        const address = /Opened (\S+)/.exec(stdout())![1]!;
        const origin = new URL(address).origin;
        const page = (await fetch(address)).status;
        const abort = new AbortController();
        const events = await fetch(`${origin}/api/events?token=${h.engine.record.token}`, { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20_000)]) });
        const readEvent = viewEventReader(events);
        // Phase 2b uses Claude Code. Let its passive billing and model checks
        // finish before pressing Start on the paused page.
        let current;
        for (;;) {
          current = await nextViewSnapshot(readEvent);
          const agent = current.agents.find(entry => entry.agentId === "claude_code");
          if (agent && !agent.pending && agent.billing?.canLaunch !== false && !current.exit?.holds) break;
        }
        abort.abort();
        const state = current.feature.state;
        const response = await fetch(`${origin}/api/start`, { method: "POST", headers: { "X-Kiln-Token": h.engine.record.token, Origin: origin } });
        const start = response.status;
        expect(start, await response.text()).toBe(200);
        await waitFor(() => h.claudeCalls().length === 2);
        served = { page, state, start };
      },
    );
    expect(served).toEqual({ page: 200, state: "paused", start: 200 });
    expect(h.claudeCalls()[1]!.prompt).toContain("phase-2b-store-credit.md");
  });

  it("shows a completed feature and automatically backfills delivery history without starting a session", async () => {
    harness = await createHarness({ sessions: [landingSession("a"), landingSession("b"), landingSession("c"), pullRequestSession(218)] });
    const h = harness; h.useGithubOrigin();
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const ghCalls = h.ghCalls().length;
    const modelCalls = h.claudeCalls().length;
    const completedAt = h.engine.record.completedAt;
    const pullRequests = structuredClone(h.engine.record.pullRequests);
    const result = await kilnRunUntil(h, (stdout) => stdout.includes("It checks as soon as it confirms the merge."), async () => {
      await waitFor(() => readPrdRecord(h.stateDirectory)?.deliveryHistory !== undefined, 10_000);
      const record = readPrdRecord(h.stateDirectory)!;
      expect(record.completedAt).toBe(completedAt);
      expect(record.pullRequests).toEqual(pullRequests);
      expect(record.deliveryHistory?.repositories[0]?.workCommitCount).toBe(3);
    });
    const lines = result.stdout.trimEnd().split("\n");
    // GitHub shows the pull request still open, so the terminal gives the card's waiting sentence, never a plan to reconcile (Kiln After Delivery AC-WAIT-01, AC-WAIT-02).
    expect(lines[0]).toBe("Customer returns  ·  4 of 4 phases done  ·  needs you · merge #218");
    expect(lines[1]).toContain("New phases: Kiln can check for them once #218 has merged into develop. It checks as soon as it confirms the merge.");
    expect(lines[1]).not.toContain("Plan needs reconciliation");
    expect(lines[1]).not.toContain("No new phases found");
    expect(lines[1]).toMatch(new RegExp(`${opened}$`));
    expect(lines[2]).toBe("Kiln stopped. Customer returns needs you: merge #218.");
    expect(result.exitCode).toBe(130);
    expect(h.claudeCalls()).toHaveLength(modelCalls);
    // One reading of the pull request, with its checks and how far behind it is, then the delivery history's three commit reads.
    const calls = h.ghCalls().slice(ghCalls);
    expect(calls.filter(args => args[0] === "pr" && args[1] === "view")).toEqual([["pr", "view", "218", "--repo", "github.com/acme/acme-shop", "--json", "number,state,mergedAt,mergeCommit,headRefOid,baseRefName,mergeable,mergeStateStatus,body,createdAt"], ["pr", "view", "218", "--repo", "github.com/acme/acme-shop", "--json", "statusCheckRollup"]]);
    expect(calls.filter(args => args[0] === "api" && args.some(arg => arg.includes("/compare/")))).toHaveLength(1);
    expect(calls.filter(args => args[0] === "api" && args.some(arg => arg.includes("/commits/") && arg.endsWith("/pulls?per_page=100")))).toHaveLength(3);
    expect(calls).toHaveLength(6);
  });

  it("opens a finished run while an instruction is held, and once the check that follows Stop waiting failed, so either can be settled (Kiln Run It Again AC-HOLD-03, AC-HOLD-04)", async () => {
    const files = Object.fromEntries(Object.entries(prdDirectoryFiles()).filter(([name]) => !Object.keys(PHASES).includes(name)));
    harness = await createHarness({ files: { ...files, "phase-1-part.md": "# Phase 1: Part 1\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone.\n" }, sessions: [pullRequestSession(218)] });
    const h = harness; h.useGithubOrigin();
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.record.completedAt, JSON.stringify(buildSnapshot(h.engine).needsYou)).toBeDefined();
    const calls = h.claudeCalls().length;
    const held = await holdInstruction(h.engine, h.stateDirectory, { action: "settings", inputs: { keep_awake: h.engine.record.settings.keepAwake }, fixed: true });
    h.engine.close();
    const kiln = async (...args: string[]) => {
      let stdout = "";
      await runKilnCommand([args[0]!, "docs/prds/customer-returns", ...args.slice(1), "--json"], { cwd: h.repository, env: kilnEnv(h), stdout: { write: (text: string) => (stdout += text) }, stderr: { write: () => true } });
      return JSON.parse(stdout) as Record<string, unknown>;
    };
    const released = await kilnRunUntil(h, stdout => new RegExp(opened).test(stdout), async () => {
      const status = await kiln("status");
      expect(status).toMatchObject({ held_instruction: { receipt_id: held.id, command: "settings" } });
      // The check for new phases has no receipt, so it is refused outside the journal, naming what holds it back.
      expect(await kiln("check-for-new-phases")).toMatchObject({ errors: [{ code: "busy", message: expect.stringContaining("“Change this run’s settings”") }] });
      await kiln("stop-waiting", "--only-if-status-matches", status.status_token as string, "--command-id", "release");
      await waitFor(() => readReceipts(h.stateDirectory).find(one => one.command_id === "release")?.stage === "settled");
      expect(await kiln("status")).toMatchObject({ state: "complete", held_instruction: null, check_failed: null });
    });
    expect(released.exitCode, released.stderr).toBe(130);

    const release = readReceipts(h.stateDirectory).find(one => one.command_id === "release")!;
    writePrdRecord(h.stateDirectory, { ...readPrdRecord(h.stateDirectory)!, restartReviewBarrier: { releasedReceiptId: held.id, releaseOperationId: release.id, state: "check_failed", error: "The plan's folder could not be listed." } });
    const checked = await kilnRunUntil(h, stdout => new RegExp(opened).test(stdout), async () => expect(await kiln("status")).toMatchObject({ state: "complete", held_instruction: null, check_failed: null }));
    expect(checked.exitCode, checked.stderr).toBe(130);
    expect(readPrdRecord(h.stateDirectory)!.restartReviewBarrier).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(calls);
  });
});

describe("kiln run on a feature waiting for usage (usage-limit recovery AC-AUTO-03, AC-LIMIT-05)", () => {
  it("says it is waiting, starts the wait again with a fresh reading, and resumes the session once the account has usage left", async () => {
    const reset = Math.floor(Date.now() / 1000) + 3_600;
    harness = await createHarness({
      sessions: [{ actions: [{ text: "Building the intake form." }, { refuse: { rateLimitType: "five_hour", resetsAt: reset } }, { exit: 1 }] }, landingSession("src/intake.txt")],
    });
    const h = harness;
    // The first kiln run had no account reader: the wait was recorded, and Kiln was stopped.
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    h.engine.close();

    // The stand-in's /usage shows the 5-hour window at 5%: the restarted wait's reading has usage left.
    const result = await kilnRunUntil(h, (stdout) => /Return intake +done/.test(stdout));
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines[0]).toMatch(/^Customer returns {2}· {2}\d of 4 phases done {2}· {2}phase 1 is waiting for usage$/);
    expect(lines[1]).toMatch(new RegExp(`^● Phase 1 is waiting for usage \\(5-hour window, resets (?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) )?\\d{1,2}:\\d\\d [AP]M\\)\\.${opened}$`));
    expect(lines[2]).toMatch(new RegExp(`^${time}  1   Return intake      resumed$`));
    expect(lines[3]).toMatch(new RegExp(`^${time}  1   Return intake      done · pushed [0-9a-f]{7}$`));
    const runs = h.engine.latestSession("1")!.runs;
    expect(h.claudeCalls()[1]!.args).toContain("--resume");
    expect(h.claudeCalls()[1]!.prompt).toContain("because Claude Code's usage limit (the 5-hour usage limit) refused its request.");
    expect(runs).toHaveLength(2);
    expect(runs[1]).toMatchObject({ cause: "limit_resume", account: { email: "alex@acme-shop.dev" } });
  });
});

describe("Ctrl+C and a closed terminal", () => {
  /** Phase 1 finished by the person, so the next kiln run starts phase 2b, whose session works until interrupted. */
  async function underwayAtPhase2b(working: (h: Harness) => string) {
    harness = await createHarness({ sessions: [{ actions: [{ close: true }, { commit: "feat: intake" }, { result: "Done." }] }] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    git(h.sandbox, h.engine.worktreePath, "push", "-q", "-u", "origin", "feature/customer-returns");
    writeFileSync(
      h.scenarioPath,
      JSON.stringify({
        sessions: [
          { actions: [{ result: "unused" }] },
          { actions: [{ write: { path: "src/credit.txt", content: "half\n" } }, { touch: working(h) }, { work: "npm test" }] },
          landingSession("src/credit.txt"),
        ],
      }),
    );
    return h;
  }

  // macOS and Linux: Windows's hold is a PowerShell process with no command line to find it by.
  it.skipIf(process.platform === "win32")("keeps the computer awake while a phase's session works, and lets it sleep once Kiln stops (AC-KEEP-06)", async () => {
    const h = await underwayAtPhase2b((harness) => join(harness.sandbox.root, "working"));
    // Kiln's own hold, tied to this process: `caffeinate -i -w <pid>` on macOS, a wait on the pid under systemd-inhibit or gnome-session-inhibit on Linux.
    const held = () => spawnSync("pgrep", ["-f", process.platform === "darwin" ? `caffeinate -i -w ${process.pid}$` : `while kill -0 ${process.pid} 2>`]).status === 0;
    expect(held()).toBe(false);
    let whileWorking: { held: boolean; saidItCant: boolean } | undefined;
    await kilnRunUntil(
      h,
      () => existsSync(join(h.sandbox.root, "working")),
      async (stdout) => {
        // Linux runners whose logind refuses the hold get Kiln's line saying so instead.
        whileWorking = { held: held(), saidItCant: stdout().includes("✗ Can’t keep this computer awake") };
      },
    );
    // A recognized cloud server never sleeps when idle, so Kiln neither holds it awake nor says it can't.
    if (isCloudServer(process.platform, kilnEnv(h))) expect(whileWorking).toEqual({ held: false, saidItCant: false });
    else expect(whileWorking!.held || whileWorking!.saidItCant).toBe(true);
    if (process.platform === "darwin") expect(whileWorking!.held).toBe(true);
    await waitFor(() => !held(), 10_000);
  });

  it.skipIf(process.platform === "win32")("interrupts the phase in progress, prints the drawn line and exits; the next kiln run resumes that session", async () => {
    // A terminal's Ctrl+C sends SIGINT to its foreground process group: Kiln, but not the
    // session, which Kiln spawned in its own group.
    const working = (h: Harness) => join(h.sandbox.root, "working");
    const h = await underwayAtPhase2b(working);
    const kiln = spawn(process.execPath, [cli, "run", "docs/prds/customer-returns", "--resume"], { cwd: h.repository, env: kilnEnv(h), stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    kiln.stdout!.setEncoding("utf8").on("data", (text: string) => (stdout += text));
    const exited = new Promise<number | null>((resolve) => kiln.once("exit", (code) => resolve(code)));
    await waitFor(() => existsSync(working(h)));
    kiln.kill("SIGINT");
    expect(await exited).toBe(130);

    // A runner whose logind refuses keep-awake adds its one error line, which this test isn't about.
    const lines = withoutKeepAwakeError(stdout).trimEnd().split("\n");
    expect(lines[1]).toMatch(new RegExp(`^● Phase 1 is done, finished by you\\. Starting phase 2b, Store credit\\.${opened}$`));
    expect(lines[2]).toMatch(new RegExp(`^${time}  2b  Store credit       started$`));
    expect(lines.at(-1)).toBe("Interrupted phase 2b, Store credit. Its session and uncommitted work are kept.");
    expect(lines).toHaveLength(4);
    const session = h.reopenFromDisk().latestSession("2b")!;
    const run = session.runs[0]!;
    expect(run).toMatchObject({ interruptedBy: "sigint", endedAt: expect.any(String) });
    expect(await isProcessLive(run.pid!, run.processStartTime)).toBe(false);

    const result = await kilnRunUntil(h, (stdout) => stdout.includes("Store credit       done"));
    const next = result.stdout.trimEnd().split("\n");
    expect(next[0]).toBe("Customer returns  ·  2 of 4 phases done  ·  phase 2b was interrupted");
    expect(next[1]).toMatch(new RegExp(`^● Resuming phase 2b’s session ${session.sessionId.slice(0, 8)}\\.${opened}$`));
    expect(next[2]).toMatch(new RegExp(`^${time}  2b  Store credit       resumed$`));
    expect(next[3]).toMatch(new RegExp(`^${time}  2b  Store credit       done · pushed [0-9a-f]{7}$`));
    expect(h.claudeCalls()[2]!.args).toContain("--resume");
  });

  /** Runs kiln run in this process, sending it `signal` once phase 2b's session is working. */
  async function runAndSignal(h: Harness, working: string, signal: NodeJS.Signals) {
    const signals = new EventEmitter();
    let stdout = "";
    let finished: number | undefined;
    const done = runKilnCommand(["run", "docs/prds/customer-returns", "--resume"], {
      cwd: h.repository,
      env: kilnEnv(h),
      stdout: { write: (text: string) => (stdout += text) },
      stderr: { write: (text: string) => (stdout += text) },
      signals,
    }).then((code) => (finished = code));
    // A kiln run that ends before the session works says why, rather than leaving a bare timeout.
    await waitFor(() => {
      if (finished !== undefined) throw new Error(`kiln run ended with ${finished} before the session worked:\n${stdout}`);
      return existsSync(working);
    });
    signals.emit(signal);
    return { code: await done, stdout };
  }

  it("stops the same way wherever the signal comes from, on every platform", async () => {
    const working = (h: Harness) => join(h.sandbox.root, "working");
    const h = await underwayAtPhase2b(working);
    const result = await runAndSignal(h, working(h), "SIGINT");
    expect(result.code).toBe(130);
    expect(withoutKeepAwakeError(result.stdout).trimEnd().split("\n").at(-1)).toBe("Interrupted phase 2b, Store credit. Its session and uncommitted work are kept.");
    const run = h.reopenFromDisk().latestSession("2b")!.runs[0]!;
    expect(run.interruptedBy).toBe("sigint");
    expect(await isProcessLive(run.pid!, run.processStartTime)).toBe(false);
  });

  it("prints nothing when the terminal closed, and records it as the cause", async () => {
    const working = (h: Harness) => join(h.sandbox.root, "working");
    const h = await underwayAtPhase2b(working);
    const result = await runAndSignal(h, working(h), "SIGHUP");
    expect(result.code).toBe(129);
    expect(result.stdout).not.toContain("Interrupted");
    expect(h.reopenFromDisk().latestSession("2b")!.runs[0]!.interruptedBy).toBe("sighup");
  });
});


describe("restart review before model work", () => {
  it("shows completed and planned phases, then resumes from the real browser button", async () => {
    harness = await createHarness({ sessions: [{ actions: [{ close: true }, { commit: "feat: intake" }, { result: "Done." }] }, { actions: [{ result: "Need a decision." }] }] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    git(h.sandbox, h.engine.worktreePath, "push", "-q", "-u", "origin", "feature/customer-returns");
    const chrome = await launchChrome();
    try {
      await kilnRunUntil(h, stdout => stdout.includes("Press Resume Kiln on its page to go on"), async stdout => {
        expect(h.claudeCalls()).toHaveLength(1);
        const address = /Opened (\S+)/.exec(stdout())![1]!;
        const page = await chrome.open(address, { width: 1200, height: 1000 });
        try {
          await page.waitFor("[...document.querySelectorAll('button')].some(e => e.textContent.includes('Resume Kiln'))");
          const words = await page.evaluate<string>("document.body.innerText");
          expect(words).toContain("2 of 4 done");
          expect(words).toContain("Store credit"); expect(words).toContain("Returns dashboard");
          // The card that resumes it names the phase that starts next (Kiln Follow Your Run UI AC-STOP-03).
          expect(words).toContain("Kiln was stopped before phase 2b started");
          await page.waitFor("[...document.querySelectorAll('button')].some(e => e.textContent.includes('Resume Kiln') && !e.disabled)");
          expect(h.claudeCalls()).toHaveLength(1);
          writeFileSync("/tmp/kiln-restart-overview-desktop.png", await page.screenshot());
          const narrow = await chrome.open(address, { width: 390, height: 844 });
          try {
            await narrow.waitFor("document.body.innerText.includes('Resume Kiln')");
            writeFileSync("/tmp/kiln-restart-overview-narrow.png", await narrow.screenshot());
            expect(await narrow.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
          } finally { await narrow.close(); }
          await page.evaluate("[...document.querySelectorAll('button')].find(e => e.textContent.includes('Resume Kiln')).click()");
          await waitFor(() => h.claudeCalls().length === 2);
          // The resumed session builds nothing, and its card says so once Kiln has read the phase's work (run restart AC-CASE-01).
          await page.waitFor("document.body.innerText.includes('It has built nothing: no commits and no uncommitted changes.')");
          expect(page.problems).toEqual([]);
        } finally { await page.close(); }
      }, false);
    } finally { await chrome.close(); }
    expect(h.claudeCalls()[1]!.prompt).toContain("phase-2b-store-credit.md");
  });

  it("holds an interrupted conversation and exposes status-bound bot Continue", async () => {
    harness = await createHarness({ sessions: [] });
    const h = harness;
    const marker = join(h.sandbox.root, "interrupted-work");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ touch: marker }, { work: "npm test" }] }, { actions: [{ result: "Stopped again." }] }] }));
    await h.engine.start({ refinementConfirmed: true }); await waitFor(() => existsSync(marker));
    await h.engine.stop("sigint"); h.engine.close(); rmSync(marker);
    const saved = readPrdRecord(h.stateDirectory)!;
    saved.settings.modelChoices.kept = { agentId: "claude_code", model: "unavailable-next-model", effort: "high" };
    writePrdRecord(h.stateDirectory, saved);
    await kilnRunUntil(h, stdout => stdout.includes("Press Resume Kiln on its page to go on"), async stdout => {
      expect(h.claudeCalls()).toHaveLength(1);
      const address = /Opened (\S+)/.exec(stdout())![1]!;
      let statusOutput = "";
      const status = spawn(process.execPath, [cli, "status", join(h.repository, "docs/prds/customer-returns"), "--json"], { cwd: h.repository, env: kilnEnv(h), stdio: ["ignore", "pipe", "pipe"] });
      status.stdout!.on("data", (b: Buffer) => statusOutput += b.toString());
      expect(await new Promise(resolve => status.once("exit", resolve)), statusOutput).toBe(0);
      const answer = JSON.parse(statusOutput);
      const control = answer.controls.find((c: { name: string }) => c.name === "continue");
      expect(control.available).toBe(true);
      expect(answer.state).toBe("paused");
      // Use the documented CLI command so browser and bot take the same engine path.
      const child = spawn(process.execPath, [cli, "continue", join(h.repository, "docs/prds/customer-returns"), "--only-if-status-matches", answer.status_token, "--command-id", "restart-review-continue", "--json"], { cwd: h.repository, env: kilnEnv(h), stdio: ["ignore", "pipe", "pipe"] });
      let output = ""; child.stdout!.on("data", (b: Buffer) => output += b.toString());
      const code = await new Promise(resolve => child.once("exit", resolve));
      expect(code, output).toBe(0);
      await waitFor(() => h.claudeCalls().length === 2);
      expect(h.claudeCalls()[1]!.args).toContain("--resume");
      const original = h.engine.latestSession("1")!;
      expect(h.claudeCalls()[1]!.args).toContain(original.initModel ?? original.model);
      expect(h.claudeCalls()[1]!.args).not.toContain("unavailable-next-model");
      expect((await fetch(address)).status).toBe(200);
    }, false);
  });

  it("does not restart automatic usage recovery until explicitly continued", async () => {
    harness = await createHarness({ sessions: [{ actions: [{ refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now()/1000)+3600 } }, { exit: 1 }] }, { actions: [{ result: "Ready again." }] }] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); h.engine.close();
    const again = h.reopenFromDisk();
    try {
      expect(await again.decide({ review: true })).toMatchObject({ kind: "waiting" });
      await again.continue();
      expect(buildSnapshot(again)).toMatchObject({ feature: { state: "paused" }, restartReview: { activityKey: "1", action: "wait" } });
      // Until then its card and Resume Kiln's list still say what it waits for (Kiln Follow Your Run UI AC-STOP-03, AC-STOP-04).
      const limit = { agent: "Claude Code", limit: { resetsAt: expect.any(String) } };
      expect(buildSnapshot(again).work).toMatchObject([{ key: "1", state: "waiting", wait: { ...limit, heldBy: "restart", resumeNow: false }, terminal: { kind: "signs_in" } }]);
      expect(buildSnapshot(again).restart!.rows).toMatchObject([{ key: "1", action: "wait", limit }]);
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(h.claudeCalls()).toHaveLength(1);
      expect(await again.start()).toEqual({ ok: true }); await again.settled();
      await waitFor(() => h.claudeCalls().length === 2);
    } finally { again.close(); }
  });

  it("rejects --resume for unstarted work without saving a started execution", async () => {
    harness = await createHarness({ sessions: [] }); const h = harness;
    const signals = new EventEmitter(); let stderr = "";
    const code = await runKilnCommand(["run", "docs/prds/customer-returns", "--resume"], { cwd: h.repository, env: kilnEnv(h), signals, stdout: { write: () => {} }, stderr: { write: s => stderr += s } });
    expect(code).toBe(2); expect(stderr).toContain("requires an already-started execution");
    expect(readPrdRecord(h.stateDirectory)?.startedAt).toBeUndefined(); expect(h.claudeCalls()).toHaveLength(0);
  });
});


it("keeps Needs you resumable when automatic usage recovery is switched off during restart review", async () => {
  harness = await createHarness({ sessions: [{ actions: [{ refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now()/1000)+3600 } }, { exit: 1 }] }, { actions: [{ result: "Still needs input." }] }] });
  const h = harness;
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); h.engine.close();
  const again = h.reopenFromDisk();
  try {
    await again.decide({ review: true });
    expect(again.restartReview?.action).toBe("wait");
    expect(await again.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    expect(buildSnapshot(again).feature.state).toBe("needs_you");
    expect(again.restartReview).toBeUndefined();
    expect(again.controlView().controls.find(c => c.name === "resume")?.available).toBe(true);
    await again.refreshBilling();
    expect(await again.resume(recoveryRequest(again))).toMatchObject({ ok: true }); await again.settled();
    expect(h.claudeCalls()).toHaveLength(2);
  } finally { again.close(); }
});


/** Finish only the selected disposable fixture phases as a person would in a terminal. */
function finishFixturePhases(h: Harness, ids: string[]) {
  const files = ids.map(id => join(h.engine.record.prdDirectory!, h.engine.record.plan!.find(row => row.id === id)!.file));
  for (const file of files) {
    const path = join(h.engine.worktreePath, file);
    writeFileSync(path, readFileSync(path, "utf8").replace("\n", "\n\n**Closed:** 2026-10-29\n"));
  }
  git(h.sandbox, h.engine.worktreePath, "add", "--", ...files);
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "feat: finish fixture phases in terminal");
  git(h.sandbox, h.engine.worktreePath, "push", "-q", "-u", "origin", "feature/customer-returns");
}

it.each([false, true])("holds the next final/audit activity before launch (audits enabled: %s)", async auditCycles => {
  harness = await createHarness({ auditCycles, sessions: [{ actions: [{ result: "Need input." }] }, { actions: [{ result: "Need input for final activity." }] }] });
  const h = harness;
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); h.engine.close();
  finishFixturePhases(h, ["1", "2b", "3"]);
  const again = h.reopenFromDisk();
  try {
    const decision = await again.decide({ review: true });
    expect(decision.kind).toBe(auditCycles ? "start_audit" : "start_pull_request");
    expect(again.restartReview).toMatchObject({ action: "start", activityKey: auditCycles ? expect.stringMatching(/^audit-/) : "pr" });
    await again.continue();
    expect(h.claudeCalls()).toHaveLength(1);
    expect(buildSnapshot(again).feature.state).toBe("paused");
    await again.refreshAgents();
    expect(await again.start()).toEqual({ ok: true }); await again.settled();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(again.restartReview).toBeUndefined();
  } finally { again.close(); }
});

it("rechecks terminal completion while reviewing instead of resuming the old conversation", async () => {
  harness = await createHarness({ sessions: [] }); const h = harness;
  const marker = join(h.sandbox.root, "interrupted-work");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ touch: marker }, { work: "npm test" }] }, { actions: [{ result: "Need input in the next phase." }] }] }));
  await h.engine.start({ refinementConfirmed: true }); await waitFor(() => existsSync(marker));
  await h.engine.stop("sigint"); h.engine.close();
  const again = h.reopenFromDisk();
  try {
    expect(await again.decide({ review: true })).toMatchObject({ kind: "resume", phaseKey: "1" });
    await again.continue(); expect(h.claudeCalls()).toHaveLength(1);
    finishFixturePhases(h, ["1"]);
    expect(await again.start()).toEqual({ ok: true }); await again.settled();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(h.claudeCalls()[1]!.args).not.toContain("--resume");
    expect(h.claudeCalls()[1]!.prompt).toContain("phase-2b-store-credit.md");
    expect(again.record.phases["1"]?.doneAt).toBeDefined();
  } finally { again.close(); }
});

describe("a requirements stage in the terminal (Kiln Follow Your Run UI AC-JOURNEY-04)", () => {
  it("is named by its number, never by the key it is saved under, in what kiln run prints, what a stop says and a pause", async () => {
    const folder = "count-boxes", directory = `docs/prds/${folder}`;
    const block = (name: string, body: object) => ({ result: `\`\`\`${name}\n${JSON.stringify(body)}\n\`\`\`` });
    const plan = block("kiln-plan", { kilnPlan: 1, stages: [["prd-writing-standards", "Write the PRD", []], ["autonomous-prd-refinement", "Refine the PRD", ["prd_refined"]], ["technical-design-writing-standards", "Technical design", ["design_ready"]], ["phase-split", "Phase plan", ["requirements_finished"]]].map(([skill, title, reaches]) => ({ skill, title, reaches })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } });
    const drafted = block("kiln-report", { kilnReport: 1, ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], finished: true, next: { kind: "requirements", skill: "autonomous-prd-refinement", title: "Refine the PRD", reaches: ["prd_refined"] }, milestones: [], prdDirectory: directory });
    harness = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [plan, { exit: 0 }] }], sessions: [], engineOptions: { stopWaitMs: 500 } });
    const h = harness;
    const refining = join(h.sandbox.root, "refining"), never = join(h.sandbox.root, "never");
    writeFileSync(h.scenarioPath, JSON.stringify({ planSessions: [{ actions: [plan, { exit: 0 }] }], sessions: [
      { actions: [{ write: { path: `${directory}/${folder}-prd.md`, content: "# PRD: Count boxes\n" } }, { commit: "draft" }, drafted, { exit: 0 }] },
      { actions: [{ text: "Reading the PRD." }, { touch: refining }, { waitForFile: never }] }, { actions: [{ waitForFile: never }] },
    ] }));
    await h.engine.refreshAgents();
    await waitFor(() => buildSnapshot(h.engine).requirements!.plan.status === "read", 20_000);
    expect(await h.engine.start()).toMatchObject({ ok: true });
    await waitFor(() => existsSync(refining));
    // A pause names the stage it waits for, to kiln status too.
    expect(h.engine.pause()).toEqual({ ok: true });
    expect(statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine).pause_status).toBe("Will pause after Stage 2 finishes. Current work continues.");
    expect(h.engine.cancelPause()).toEqual({ ok: true });
    expect(await h.engine.stop("sigint")).toEqual({ text: "Interrupted stage 2, Refine the PRD.", grey: "Its session and uncommitted work are kept." });
    h.engine.close();
    const { stdout } = await kilnRunUntil(h, out => / R2 .* resumed/.test(out), undefined, true, { kind: "opened" }, `source-material/${folder}`);
    expect(stdout).toMatch(new RegExp(`^${time}  R2  *Refine the PRD  *resumed$`, "m"));
    expect(stdout.trimEnd().split("\n").at(-1)).toBe("Interrupted stage 2, Refine the PRD. Its session and uncommitted work are kept.");
    expect(stdout).not.toContain("req-");
  });
});

describe("the line a stop prints (AC-START-09)", () => {
  const stoppedLines = (stdout: string) => stdout.split("\n").filter(line => /\s{2}stopped\b/.test(line));
  const says = (line: string | undefined) => expect(line).toMatch(new RegExp(`^${time}  2b  Store credit\\s+stopped · waiting for you at http://127\\.0\\.0\\.1:\\d+/customer-returns$`));
  /** Phase 1 done and a pause in effect before 2b, so the next `kiln run` is the first to reach 2b. */
  async function pausedBefore2b(sessionAfter: Record<string, unknown>[]) {
    harness = await createHarness({ sessions: [{ actions: [{ result: "unused" }] }] });
    const h = harness;
    const release = join(h.sandbox.root, "release");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession().actions] }, { actions: sessionAfter }] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.claudeCalls().length === 1);
    h.engine.pause();
    writeFileSync(release, "");
    await h.engine.settled();
    const saved = readPrdRecord(h.stateDirectory)!;
    saved.pause = {};
    return { h, saved };
  }

  it("prints for a stop that used to be silent: a saved model no longer offered", async () => {
    const { h, saved } = await pausedBefore2b([{ result: "unused" }]);
    saved.settings.modelChoices.kept = { agentId: "claude_code", model: "retired-sol" };
    writePrdRecord(h.stateDirectory, saved);
    const run = await kilnRunUntil(h, stdout => /Store credit\s+stopped/.test(stdout));
    expect(readPrdRecord(h.stateDirectory)!.phases["2b"]!.stop!.kind).toBe("selection");
    expect(stoppedLines(run.stdout)).toHaveLength(1);
    says(stoppedLines(run.stdout)[0]);
    expect(run.stdout).not.toContain("retired-sol");
  });

  it("prints exactly one line for a stop whose path always printed", async () => {
    const { h, saved } = await pausedBefore2b([{ result: "I need a decision." }]);
    writePrdRecord(h.stateDirectory, saved);
    const run = await kilnRunUntil(h, stdout => /Store credit\s+stopped/.test(stdout));
    expect(readPrdRecord(h.stateDirectory)!.phases["2b"]!.stop!.kind).toBe("done_check");
    expect(stoppedLines(run.stdout)).toHaveLength(1);
    says(stoppedLines(run.stdout)[0]);
  });

  it("gives the address for a stop raised before the view is served", async () => {
    const { h, saved } = await pausedBefore2b([{ result: "unused" }]);
    writePrdRecord(h.stateDirectory, saved);
    const decide = Engine.prototype.decide;
    // The window a recovered session's timer can land in: after the quiet decision, before the server.
    const spy = vi.spyOn(Engine.prototype, "decide").mockImplementation(async function (this: Engine, options) {
      await decide.call(this, options);
      (this as unknown as { recordStop(key: string, kind: string, checks: unknown[]): void }).recordStop("2b", "selection", [{ name: "Agent selection and readiness", passed: false, facts: ["Raised before the view."] }]);
      return { kind: "needs_you", phaseKey: "2b", again: false } satisfies UnderwayDecision;
    });
    try {
      const run = await kilnRunUntil(h, stdout => /Store credit\s+stopped/.test(stdout));
      expect(stoppedLines(run.stdout)).toHaveLength(1);
      says(stoppedLines(run.stdout)[0]);
      expect(stoppedLines(run.stdout)[0]).toContain(run.opened[0]!.address);
    } finally { spy.mockRestore(); }
  });
});
