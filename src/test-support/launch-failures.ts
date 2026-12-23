// Ways to make an agent's launch fail before it has its work, for the tests of what Kiln does next
// (Kiln Run It Again): an identity read that fails, and a stand-in agent that is a script.

import { chmodSync, cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, vi } from "vitest";
import type { Receipt } from "../control/commands.js";
import type { Engine } from "../engine/engine.js";
import * as helperProcess from "../platform/helper-process.js";
import { processStartTime } from "../platform/process-start-time.js";
import { LAUNCH_CONTROLS, type LaunchControls } from "../session/launch-end.js";
import type { SessionRecord } from "../state/records.js";
import type { Harness } from "./engine-harness.js";

export const IDENTITY_FAILURE = "Process identity lookup failed: it took longer than 5 seconds";

/** What a launch's identity read does: `ok` reads it, `fails` times out, `after_exit` waits for the process to end by itself. */
export type IdentityOutcome = "ok" | "fails" | "after_exit";

/**
 * Launch controls whose identity reads take the next of `outcomes`, then read normally, and whose
 * waits are short. `pids` is every process Kiln launched, in order.
 *
 *   const launches = failingLaunches(["fails", "fails"]);
 *   await createHarness({ sessions, engineOptions: { launchControls: launches.controls } });
 */
export function failingLaunches(outcomes: IdentityOutcome[]): { controls: LaunchControls; pids: number[] } {
  const left = [...outcomes];
  const pids: number[] = [];
  return { pids, controls: { ...LAUNCH_CONTROLS, terminateMs: 500, cleanupMs: 2000, readIdentity: async (pid, options) => {
    pids.push(pid);
    const outcome = left.shift() ?? "ok";
    if (outcome === "fails") throw new Error(IDENTITY_FAILURE);
    if (outcome === "after_exit") { while (processRunning(pid)) await new Promise(resolve => setTimeout(resolve, 20)); return undefined; }
    return processStartTime(pid, options);
  } } };
}

export function processRunning(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/**
 * Has Kiln's checks for another terminal with a conversation open time out while `fails` says so:
 * how many did. A slow computer is the only real cause, which a test can't bring about.
 */
export function slowTerminalChecks(fails: () => boolean): { count: number } {
  const slow = { count: 0 }; const { runHelper } = helperProcess;
  vi.spyOn(helperProcess, "runHelper").mockImplementation((executable, args, options) => {
    if (executable !== "/bin/ps" || !args.some(arg => arg.endsWith("uid=,command=")) || !fails()) return runHelper(executable, args, options);
    slow.count++;
    return runHelper(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { ...options, timeoutMs: 50 });
  });
  return slow;
}

/**
 * Has phase 1's first launch start a program that ends neither when its input closes nor when Kiln
 * ends it, as one stuck in the kernel does, and shortens Kiln's wait for it. Give it an identity
 * read that fails, so that launch is one Kiln ends; `end` then ends the program.
 *
 *   await harness(["fails"], sessions, { processWatchMs: 50 });
 *   const stuck = stuckFirstLaunch(h, launches);
 */
export function stuckFirstLaunch(h: Harness, launches: ReturnType<typeof failingLaunches>): { end: () => void } {
  Object.assign(launches.controls, { terminateMs: 100, cleanupMs: 200 });
  const { claude } = h.tools; const working = readFileSync(claude);
  h.engine.onChange(() => {
    const [first] = h.engine.record.phases["1"]?.sessionIds.length ? recordsOf(h.engine, "1") : [];
    if (first?.runs[0]) writeFileSync(claude, first.runs[0].endedAt ? working : "#!/bin/sh\nexec /bin/sleep 600\n");
  });
  const { endProcessTree } = helperProcess;
  const ending = vi.spyOn(helperProcess, "endProcessTree").mockImplementation((pid, signal) => pid === launches.pids[0] ? Promise.resolve() : endProcessTree(pid, signal));
  return { end: () => { ending.mockRestore(); void endProcessTree(launches.pids[0], "SIGKILL"); } };
}

/**
 * After each launch whose identity read fails, has Kiln's looks for what that launch left running
 * fail too, until the fifth one after Kiln says it can't tell. Too many open files is the real
 * cause, which a test can't bring about. `couldLook` is when each such launch could be checked
 * again. Give the engine a short `processWatchMs`.
 */
export function blindToLeftovers(engine: Engine, launches: ReturnType<typeof failingLaunches>): { couldLook: number[] } {
  const couldLook: number[] = []; let blind = false, looks = 0;
  const { readIdentity } = launches.controls;
  launches.controls.readIdentity = async (pid, options) => {
    try { return await readIdentity(pid, options); }
    catch (error) { blind = true; looks = 0; throw error; }
  };
  const { spawnPiped } = helperProcess;
  vi.spyOn(helperProcess, "spawnPiped").mockImplementation((executable, args, options) => {
    if (!blind || !args[0]?.endsWith("codex-process-owners.mjs")) return spawnPiped(executable, args, options);
    if (engine.unconfirmedSessions.length && ++looks === 5) { blind = false; couldLook.push(Date.now()); }
    throw Object.assign(new Error("spawn EMFILE"), { code: "EMFILE" });
  });
  return { couldLook };
}

/** Checks phase 1's new session and its reopened conversation, each launched once more after `blindToLeftovers`: neither was until Kiln could look again. */
export function expectWaitedToLook(engine: Engine, couldLook: number[]): void {
  const { runs } = recordsOf(engine, "1")[1]!;
  expect(couldLook).toHaveLength(2);
  for (const [index, run] of [runs[0]!, runs[2]!].entries()) expect(Date.parse(run.startedAt), `launch ${index}`).toBeGreaterThanOrEqual(couldLook[index]!);
}

/** Every record an activity has, in the order they were launched. */
export const recordsOf = (engine: Engine, key: string): SessionRecord[] => engine.record.phases[key]!.sessionIds.map(id => engine.sessionRecord(key, id)!);

/** Checks an activity whose first launch ended before it began and whose second, a new session with the same choice, had its work. `records` narrows one started again since to its last series. */
export function expectLaunchedAgain(engine: Engine, key: string, records = recordsOf(engine, key)): void {
  const [first, second, ...more] = records;
  expect(more, key).toEqual([]);
  expect(first!.runs, key).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining(IDENTITY_FAILURE), endedAt: expect.any(String) }]);
  expect(second!.runs[0], key).toMatchObject({ launchTry: 2, seriesId: first!.runs[0]!.seriesId, handoff: "confirmed" });
  expect(second!.relaunchOf, key).toEqual({ sessionId: first!.sessionId, run: 0, reason: "ended_before_began" });
  // The same instruction, whole: each run keeps the digest of what it was given to send.
  expect(first!.runs[0]!.control!.promptDigest, key).toMatch(/^[0-9a-f]{64}$/);
  expect(second!.runs[0]!.control!.promptDigest, key).toBe(first!.runs[0]!.control!.promptDigest);
  for (const same of ["agentId", "model", "effort", "kind", "phaseId", "workingDirectory"] as const) expect(second![same], `${key} ${same}`).toEqual(first![same]);
}

/** The launches the session's details list before the one that began: when each ended and what Kiln found. */
export const expectedEarlier = (engine: Engine, key: string) => recordsOf(engine, key)[0]!.runs.filter(run => run.handoff === "not_started").map(run => ({ at: run.endedAt, found: expect.stringContaining(IDENTITY_FAILURE) as string }));

let commandCount = 0;
/** Gives an engine one journal instruction as a program does; its command ID. */
export function submitTo(engine: Engine, action: string, inputs: Record<string, unknown> = {}): string {
  const command_id = `launch-${++commandCount}`;
  const answer = engine.commands.submit({ command_id, execution_id: engine.record.executionId!, status_token: engine.controlView().token, action, inputs }, "caller", true);
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  return command_id;
}
/** Gives one instruction and resolves with its settled receipt. */
export async function instruct(engine: Engine, action: string, inputs: Record<string, unknown> = {}): Promise<Receipt> {
  const command_id = submitTo(engine, action, inputs);
  await engine.commands.settled(command_id);
  return engine.commands.lookup(command_id).operation as Receipt;
}

/** An executable that runs `source` as a Node module, for an agent process that does one exact thing. */
export function scriptedAgent(folder: string, name: string, source: string): string {
  const script = join(folder, `${name}.mjs`);
  writeFileSync(script, source);
  const executable = join(folder, process.platform === "win32" ? `${name}.cmd` : name);
  writeFileSync(executable, process.platform === "win32" ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  if (process.platform !== "win32") chmodSync(executable, 0o755);
  return executable;
}

/**
 * Leaves an engine's saved state as Kiln being killed outright at this moment would, whose
 * sessions ended with it: what it had saved by now, and nothing of what it saves as it stops.
 * `edit` changes that state before the next Kiln reads it.
 *
 *   const engine = await killedOutright(h);  // the Kiln started next, not yet prepared
 */
export async function killedOutright(h: Harness, edit?: () => void): Promise<Engine> {
  const saved = join(h.sandbox.root, "state-when-killed");
  cpSync(h.stateDirectory, saved, { recursive: true });
  // Ended first, so nothing the stop sends reaches one.
  for (const key of Object.keys(h.engine.record.phases)) {
    const run = recordsOf(h.engine, key).at(-1)?.runs.at(-1);
    if (run?.pid !== undefined && run.endedAt === undefined && processRunning(run.pid)) process.kill(run.pid, "SIGKILL");
  }
  await h.engine.stop("sigint");
  rmSync(h.stateDirectory, { recursive: true });
  renameSync(saved, h.stateDirectory);
  edit?.();
  return h.reopenFromDisk();
}
