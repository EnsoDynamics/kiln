// A process's start time, read the same way for Kiln itself and for its children, so a
// recorded PID is never mistaken for a different process that reused it (technical design,
// "Ports and one Kiln per PRD", "Process start time").

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runHelper, type HelperResult } from "./helper-process.js";

/**
 * The process's start time as the operating system reports it, or undefined when the process
 * is gone. Values are opaque: compare them only with values from this same reader.
 *
 *   await processStartTime(process.pid)  // "1234567" on Linux, "Sat Oct 17 18:48:00 2026" on macOS
 */
export async function processStartTime(pid: number, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<string | undefined> {
  options.signal?.throwIfAborted();
  if (process.platform === "linux") return linuxStartTime(pid);
  const command = startTimeCommand(pid);
  const result = await runHelper(command.executable, command.args, { cwd: process.cwd(), env: command.env, ...options });
  options.signal?.throwIfAborted();
  if (result.failure && options.timeoutMs !== undefined) throw new Error(`Process identity lookup failed: ${result.failure}`);
  return result.exitCode === 0 ? parsedStartTime(result.stdout) : undefined;
}

function startTimeCommand(pid: number) {
  if (process.platform === "win32") {
    const executable = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    return { executable, args: ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`], env: process.env };
  }
  return { executable: "/bin/ps", args: ["-o", "lstart=", "-p", String(pid)], env: { ...process.env, TZ: "UTC", LC_ALL: "C" } };
}

function parsedStartTime(stdout: string): string | undefined {
  const value = stdout.trim();
  return value && (process.platform !== "win32" || /^\d+$/.test(value)) ? value : undefined;
}

/** Same identity as processStartTime, for the synchronous settings upgrade check. */
export function processStartTimeSync(pid: number): string | undefined {
  if (process.platform === "linux") return linuxStartTime(pid);
  const command = startTimeCommand(pid);
  try { return parsedStartTime(execFileSync(command.executable, command.args, { env: command.env, encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] })); }
  catch { return undefined; }
}

/**
 * Field 22 of `/proc/<pid>/stat`, counted after the last `)`, since the command name in field 2
 * can hold spaces and parentheses.
 *
 *   linuxStartTimeFromStat("42 (my (odd) name) S 1 42 42 0 -1 ...")  // field 22
 */
export function linuxStartTimeFromStat(stat: string): string | undefined {
  const afterName = stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\s+/);
  // afterName[0] is field 3, so field 22 is index 19.
  return afterName[19];
}

/**
 * Whether the process has exited and its parent hasn't collected it yet, as in a container whose
 * first process never does: field 3 is Z or X, and the entry stays with its start time.
 *
 *   endedFromStat("42 (claude) Z 1 42 42 0 -1 ...")  // true
 */
export function endedFromStat(stat: string): boolean {
  return /^[ZXx]$/.test(stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\s+/)[0] ?? "");
}

function linuxStartTime(pid: number): string | undefined {
  try {
    return linuxStartTimeFromStat(readFileSync(`/proc/${pid}/stat`, "utf8"));
  } catch {
    return undefined;
  }
}

/** What one bounded look at a process found (Kiln Run It Again technical design, "The process watch"). */
export type ProcessProbe = { state: "alive" } | { state: "gone" } | { state: "inconclusive"; reason: string };

/** What one bounded read of a PID's start time found. */
export type ProcessIdentity = { state: "found"; startTime: string } | Exclude<ProcessProbe, { state: "alive" }>;

/**
 * The start time of whatever process has this PID now, telling one that isn't there from a read that
 * failed or timed out, which `processStartTime` gives as undefined alike.
 *
 *   await identifyProcess(4242, { timeoutMs: 5000 })  // { state: "found", startTime: "Tue Dec 22 14:03:11 2026" }
 */
export async function identifyProcess(pid: number, options: { signal?: AbortSignal; timeoutMs: number }): Promise<ProcessIdentity> {
  options.signal?.throwIfAborted();
  if (process.platform === "linux") {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      return endedFromStat(stat) ? { state: "gone" } : identityFrom(linuxStartTimeFromStat(stat));
    }
    catch (error) {
      const { code, message } = error as NodeJS.ErrnoException;
      return code === "ENOENT" || code === "ESRCH" ? { state: "gone" } : { state: "inconclusive", reason: message };
    }
  }
  const command = startTimeCommand(pid);
  const result = await runHelper(command.executable, command.args, { cwd: process.cwd(), env: command.env, ...options });
  options.signal?.throwIfAborted();
  return identityOf(result);
}

/**
 * Whether the process Kiln recorded is still running. A read that failed or timed out says neither:
 * a caller never takes it for a process that has ended.
 *
 *   await probeProcess(4242, "Tue Dec 22 14:03:11 2026", { timeoutMs: 5000 })  // { state: "alive" }
 */
export async function probeProcess(pid: number, startTime: string, options: { signal?: AbortSignal; timeoutMs: number }): Promise<ProcessProbe> {
  return compared(await identifyProcess(pid, options), startTime);
}

/** What the start-time command's own answer says about the process. `ps` finds no process by exiting 1 with nothing written; PowerShell names the error it found none with. Any other failure is the command's own. */
export function probeOf(result: HelperResult, startTime: string, platform: NodeJS.Platform = process.platform): ProcessProbe {
  return compared(identityOf(result, platform), startTime);
}

function identityOf(result: HelperResult, platform: NodeJS.Platform = process.platform): ProcessIdentity {
  if (result.failure !== undefined) return { state: "inconclusive", reason: `The computer's process list couldn't be read: ${result.failure}.` };
  const said = result.stderr.trim();
  if (result.exitCode !== 0) return (platform === "win32" ? said.includes("NoProcessFoundForGivenId") : result.exitCode === 1 && !said) ? { state: "gone" }
    : { state: "inconclusive", reason: `The computer's process list couldn't be read: ${said.slice(0, 300).replace(/\.$/, "") || `the command that reads it ended with exit code ${result.exitCode}`}.` };
  return identityFrom(parsedStartTime(result.stdout));
}

const identityFrom = (found: string | undefined): ProcessIdentity => found === undefined ? { state: "inconclusive", reason: "The computer's answer about the process couldn't be read." } : { state: "found", startTime: found };

const compared = (found: ProcessIdentity, startTime: string): ProcessProbe => found.state !== "found" ? found : { state: found.startTime === startTime ? "alive" : "gone" };

/**
 * True when the process with this PID is running and started at `startTime`. A read that failed is
 * false too, as for one that has ended: where that would be taken for its end, use `probeProcess`.
 */
export async function isProcessLive(pid: number, startTime: string | undefined): Promise<boolean> {
  if (startTime === undefined) return false;
  return (await processStartTime(pid)) === startTime;
}
