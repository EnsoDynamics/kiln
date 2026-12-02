// A process's start time, read the same way for Kiln itself and for its children, so a
// recorded PID is never mistaken for a different process that reused it (technical design,
// "Ports and one Kiln per PRD", "Process start time").

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runHelper } from "./helper-process.js";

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

function linuxStartTime(pid: number): string | undefined {
  try {
    return linuxStartTimeFromStat(readFileSync(`/proc/${pid}/stat`, "utf8"));
  } catch {
    return undefined;
  }
}

/** True when the process with this PID is running and started at `startTime`. */
export async function isProcessLive(pid: number, startTime: string | undefined): Promise<boolean> {
  if (startTime === undefined) return false;
  return (await processStartTime(pid)) === startTime;
}
