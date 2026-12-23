// What one look at a recorded process may conclude (Kiln Run It Again AC-LIVE-01): only a process
// the computer says isn't there, or whose PID another process now has, is one that has ended.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, it } from "vitest";
import { endedFromStat, probeOf, probeProcess, processStartTime } from "./process-start-time.js";

const started = process.platform === "win32" ? "639000000000000000" : "Tue Dec 22 14:03:11 2026";
const answer = (result: Partial<Parameters<typeof probeOf>[0]>, platform?: NodeJS.Platform) => probeOf({ exitCode: 0, stdout: "", stderr: "", ...result }, started, platform);

it.each([
  ["the recorded process", { stdout: `${started}\n` }, "alive"],
  ["another process with its PID", { stdout: process.platform === "win32" ? "639000000000000001" : "Tue Dec 22 15:00:00 2026" }, "gone"],
  ["no such process", { exitCode: 1 }, "gone", "darwin"],
  ["no such process, from PowerShell", { exitCode: 1, stderr: "+ FullyQualifiedErrorId : NoProcessFoundForGivenId,Microsoft.PowerShell.Commands.GetProcessCommand" }, "gone", "win32"],
  ["PowerShell ending without a word", { exitCode: 1 }, "inconclusive", "win32"],
  ["ps ending without a word, by any code but its own for no such process", { exitCode: 126 }, "inconclusive", "darwin"],
  ["a timeout", { exitCode: null, failure: "timed out after 5 seconds" }, "inconclusive"],
  ["a helper that couldn't start", { exitCode: null, failure: "spawn /bin/ps EAGAIN" }, "inconclusive"],
  ["an error", { exitCode: 1, stderr: "ps: Operation not permitted" }, "inconclusive"],
  ["nothing it can read", { stdout: "\n" }, "inconclusive"],
] as const)("reads %s", (_, result, state, platform?: NodeJS.Platform) => {
  expect(answer(result, platform).state).toBe(state);
});

it("counts a process its parent hasn't collected as ended, whatever its name holds", () => {
  expect(endedFromStat("42 (my (Z) name) S 1 42 42 0 -1")).toBe(false);
  expect(endedFromStat("42 (my (odd) name) Z 1 42 42 0 -1")).toBe(true);
});

it("tells a running process from one that has ended", async () => {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  const startTime = (await processStartTime(child.pid!))!;
  expect(await probeProcess(child.pid!, startTime, { timeoutMs: 5000 })).toEqual({ state: "alive" });
  child.kill("SIGKILL");
  await once(child, "exit");
  expect(await probeProcess(child.pid!, startTime, { timeoutMs: 5000 })).toEqual({ state: "gone" });
});
