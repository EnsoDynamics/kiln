import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import * as identities from "../platform/process-start-time.js";
import { processStartTime } from "../platform/process-start-time.js";
import { createGate, readGate, withGate } from "./gate.js";
import { captureOwnedProcesses } from "./owned-processes.js";

// The scan runs every 250 ms for each live session; rewriting the gate under its lock each time, with its fsyncs, kept the controller's main thread busy most of the time.
it.skipIf(process.platform === "win32")("leaves the gate unwritten on a scan that finds nothing new", async () => {
  const directory = mkdtempSync(join(tmpdir(), "kiln-owned-scan-"));
  // A root with no descendants: a process that is running and starts nothing.
  const root = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"], { stdio: "ignore" });
  try {
    createGate(directory, { executionId: "e", activityId: "a", activityKey: "1", sessionId: "s", providerSessionId: "s", attemptId: "t" });
    const start = (await processStartTime(root.pid!))!;
    await captureOwnedProcesses(directory, root.pid!, start);
    const after = readGate(directory);
    expect(after).toMatchObject({ version: 2, processObservations: [] });
    expect(after.obstacle).toBeUndefined();
    const gate = join(directory, "gate.json");
    const written = statSync(gate, { bigint: true });
    await captureOwnedProcesses(directory, root.pid!, start);
    await captureOwnedProcesses(directory, root.pid!, start);
    const now = statSync(gate, { bigint: true });
    expect([now.ino, now.mtimeNs]).toEqual([written.ino, written.mtimeNs]);
  } finally { root.kill(); rmSync(directory, { recursive: true, force: true }); }
});

it.skipIf(process.platform === "win32")("reads Kiln's own start time once, not on every gate update", async () => {
  const directory = mkdtempSync(join(tmpdir(), "kiln-owned-scan-"));
  try {
    createGate(directory, { executionId: "e", activityId: "a", activityKey: "1", sessionId: "s", providerSessionId: "s", attemptId: "t" });
    await withGate(directory, () => {});
    const reads = vi.spyOn(identities, "processStartTime");
    await withGate(directory, state => { state.observedAt = new Date().toISOString(); });
    await withGate(directory, state => { state.observedAt = new Date().toISOString(); });
    expect(reads.mock.calls.filter(([pid]) => pid === process.pid)).toEqual([]);
    reads.mockRestore();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

