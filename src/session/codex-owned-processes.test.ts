import { afterEach, describe, expect, it, vi } from "vitest";
import * as helpers from "../platform/helper-process.js";
import type { SessionRun } from "../state/records.js";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as identities from "../platform/process-start-time.js";
import { waitFor } from "../test-support/engine-harness.js";
import { processListStandIn } from "../test-support/process-list-stand-in.js";
import { CodexOwnedProcesses, OwnershipUnread, stopCodexOwnedProcesses, untilRead } from "./codex-owned-processes.js";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const PROCESS_OWNER = "00000000-0000-4000-8000-000000000000";

// Narrow failure injection; the session integration suite also uses real ps,
// the ownership helper, saved PID/start identities and disposable OS processes.
describe.skipIf(process.platform === "win32")("Codex process-inventory diagnostics", () => {
  it("keeps a pause watcher's new command when an older inventory returns without it", async () => {
    const spawn = helpers.spawnPiped;
    const program = `process.stdin.resume(); process.stdin.on('end', () => process.stdout.write('{"processes":[[123,1]],"owned":[]}'));`;
    vi.spyOn(helpers, "spawnPiped").mockImplementation((_executable, _args, options) => spawn(process.execPath, ["-e", program], options));
    const old = { pid: 456, startTime: "earlier" };
    const recent = { pid: 789, startTime: "new" };
    const run = { pid: 123, antigravity: { processOwner: "00000000-0000-4000-8000-000000000000", ownedProcesses: [old] } } as SessionRun;
    const monitor = new CodexOwnedProcesses(run, () => undefined, () => undefined, () => undefined);
    try {
      const pending = monitor.start();
      monitor.remember(recent);
      await pending;
      expect(run.antigravity!.ownedProcesses).toEqual([recent]);
    } finally { await monitor.close(); }
  });

  it.each([
    { result: { exitCode: 1, stdout: "PRIVATE_PROCESS_CANARY", stderr: "ps: access denied\n" + "x".repeat(10_000) + "DIAGNOSTIC_TAIL_CANARY" }, details: ["exit 1", "ps: access denied"] },
    { result: { exitCode: null, stdout: "", stderr: "", failure: "timed out after 5 seconds" }, details: ["timed out after 5 seconds"] },
    { result: { exitCode: null, stdout: "", stderr: "", failure: "ended by SIGTERM" }, details: ["SIGTERM"] },
    { result: { exitCode: null, stdout: "", stderr: "", failure: "spawn /bin/ps EAGAIN" }, details: ["EAGAIN"] },
  ])("retains $details instead of the generic failure", async ({ result, details }) => {
    const spawn = helpers.spawnPiped;
    // Inject only the helper's failing OS-query result; use real Node pipes and exit.
    const program = `process.stdin.resume(); process.stdin.on('end',()=>{ process.stdout.write(${JSON.stringify(result.stdout)}); process.stderr.write(${JSON.stringify(result.stderr || result.failure || "")},()=>process.exit(1)); });`;
    vi.spyOn(helpers, "spawnPiped").mockImplementation((_executable, _args, options) => spawn(process.execPath, ["-e", program], options));
    const monitor = new CodexOwnedProcesses({ pid: 123, codex: { processOwner: "00000000-0000-4000-8000-000000000000" } } as SessionRun, () => undefined, () => undefined, () => undefined);
    const error = await monitor.start().catch(error => error as Error);
    expect(error).toBeInstanceOf(Error);
    for (const detail of details) expect((error as Error).message).toContain(detail);
    expect((error as Error).message).toContain("Could not establish Codex process ownership");
    expect((error as Error).message).not.toContain("PRIVATE_PROCESS_CANARY");
    expect((error as Error).message).not.toContain("DIAGNOSTIC_TAIL_CANARY");
    expect((error as Error).message.length).toBeLessThan(2300);
  });

  it("says once that the list has gone unread a while and once that it is read again, and reports no failure", async () => {
    const directory = mkdtempSync(join(tmpdir(), "kiln-unread-list-"));
    const list = processListStandIn(directory); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
    const said: string[] = []; const failures: Error[] = [];
    const monitor = new CodexOwnedProcesses({ pid: process.pid, codex: { processOwner: PROCESS_OWNER } } as SessionRun, () => undefined, error => failures.push(error), text => said.push(text), { everyMs: 10, unreadEveryMs: 10, longestMs: 10, sayAfterMs: 200 });
    try {
      await monitor.start();
      list.become("failing"); await waitFor(() => said.length === 1);
      const looks = list.looks(); await waitFor(() => list.looks() >= looks + 3);
      expect(said).toEqual([expect.stringContaining("The session keeps working, and Kiln keeps trying.")]);
      expect(said[0]).toContain("ps: synthetic failure");
      list.become("readable"); await waitFor(() => said.length === 2);
      expect(said[1]).toBe("Kiln can read this computer's process list again.");
      expect(failures).toEqual([]); expect(monitor.failure).toBeUndefined();
    } finally { await monitor.close(); rmSync(directory, { recursive: true, force: true }); }
  });

  it("waits at least as long as the last look took before the next", async () => {
    const spawn = helpers.spawnPiped; const began: number[] = [];
    const program = `process.stdin.resume(); process.stdin.on('end', () => setTimeout(() => process.stdout.write('{"processes":[[123,1]],"owned":[]}'), 300));`;
    vi.spyOn(helpers, "spawnPiped").mockImplementation((_executable, _args, options) => { began.push(Date.now()); return spawn(process.execPath, ["-e", program], options); });
    const monitor = new CodexOwnedProcesses({ pid: 123, codex: { processOwner: PROCESS_OWNER } } as SessionRun, () => undefined, () => undefined, () => undefined, { everyMs: 10, unreadEveryMs: 10, longestMs: 5000, sayAfterMs: 60_000 });
    try { await monitor.start(); await waitFor(() => began.length === 3); } finally { await monitor.close(); }
    expect(began[2]! - began[1]!).toBeGreaterThanOrEqual(590);
  });

  it("reads a list again only while Kiln isn't stopping, and never after a fault", async () => {
    let looks = 0;
    const unread = async () => { looks++; throw new OwnershipUnread("unread"); };
    await expect(untilRead(unread, 30_000, () => true)).rejects.toThrow("unread"); expect(looks).toBe(1);
    await expect(untilRead(async () => { looks++; throw new Error("fault"); }, 30_000)).rejects.toThrow("fault"); expect(looks).toBe(2);
    await expect(untilRead(async () => looks++ < 3 ? unread() : "read", 30_000)).resolves.toBe("read");
  });

  it("ends the work visibly when the notice can't be saved, and leaves no rejection behind", async () => {
    const directory = mkdtempSync(join(tmpdir(), "kiln-unsaved-notice-"));
    const list = processListStandIn(directory); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
    const failures: Error[] = [];
    const monitor = new CodexOwnedProcesses({ pid: process.pid, codex: { processOwner: PROCESS_OWNER } } as SessionRun, () => undefined, error => { failures.push(error); throw new Error("disk full again"); }, () => { throw new Error("disk full"); }, { everyMs: 10, unreadEveryMs: 10, longestMs: 10, sayAfterMs: 0 });
    try { await monitor.start(); list.become("failing"); await waitFor(() => failures.length > 0); expect(failures[0]!.message).toBe("disk full"); }
    finally { await monitor.close(); rmSync(directory, { recursive: true, force: true }); }
  });

  it("takes a list past its bound for a fault, not one to read again", async () => {
    const directory = mkdtempSync(join(tmpdir(), "kiln-endless-list-"));
    const list = processListStandIn(directory); vi.stubEnv("NODE_OPTIONS", list.nodeOptions); list.become("endless");
    const monitor = new CodexOwnedProcesses({ pid: process.pid, codex: { processOwner: PROCESS_OWNER } } as SessionRun, () => undefined, () => undefined, () => undefined);
    try {
      const error = await monitor.start().catch((error: unknown) => error);
      expect(error).toBeInstanceOf(Error); expect(error).not.toBeInstanceOf(OwnershipUnread);
      expect((error as Error).message).toContain("Process inventory bound exceeded");
    } finally { await monitor.close(); rmSync(directory, { recursive: true, force: true }); }
  });

  it("neither signals a process it couldn't ask about nor counts it as ended", async () => {
    const child = helpers.spawnDetached(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { cwd: process.cwd(), env: { ...process.env, KILN_CODEX_PROCESS_OWNER: PROCESS_OWNER }, stdin: "ignore" });
    try {
      await once(child, "spawn");
      const startTime = (await identities.processStartTime(child.pid!))!;
      const run = { pid: child.pid, processStartTime: startTime, codex: { processOwner: PROCESS_OWNER } } as SessionRun;
      // One PID's read failing while the list itself answers can't be brought about for real.
      const probe = vi.spyOn(identities, "probeProcess").mockResolvedValue({ state: "inconclusive", reason: "timed out after 5 seconds" });
      await expect(stopCodexOwnedProcesses(run, { graceMs: 50 })).rejects.toThrow("couldn't tell whether a process Codex started is still running");
      expect(run.cleanupUnread).toBe(true);
      expect(child.exitCode ?? child.signalCode).toBeNull();
      probe.mockRestore();
      // The same for one known only by its owner mark, which no saved identity names.
      const marked = { codex: { processOwner: PROCESS_OWNER } } as SessionRun;
      const identify = vi.spyOn(identities, "identifyProcess").mockResolvedValue({ state: "inconclusive", reason: "timed out after 5 seconds" });
      await expect(stopCodexOwnedProcesses(marked, { graceMs: 50 })).rejects.toThrow("couldn't tell whether a process Codex started is still running");
      expect(marked.cleanupUnread).toBe(true); expect(child.exitCode ?? child.signalCode).toBeNull();
      identify.mockRestore();
      await stopCodexOwnedProcesses(run);
      expect(run.cleanupUnread).toBeUndefined();
      expect(await identities.probeProcess(child.pid!, startTime, { timeoutMs: 5000 })).toEqual({ state: "gone" });
    } finally { await helpers.endProcessTree(child.pid, "SIGKILL"); }
  });
});
