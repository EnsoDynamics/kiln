// Recovery from an earlier Kiln version whose independent test runner might still own the worktree.
import { once } from "node:events";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { afterEach, expect } from "vitest";
import { processStartTime } from "../platform/process-start-time.js";
import { createGate, withGate } from "../live/gate.js";
import { writePrdRecord } from "../state/records.js";
import { cleanUpPreparation, fixture, h, nativeIt, resumePreparation } from "../test-support/preparation-execution-fixture.js";

afterEach(cleanUpPreparation);

nativeIt.each(["launcher", "descendant"])("reconciles a legacy verifier's live %s before letting the agent resume", async owner => {
  const f = await fixture();
  await f.accept();
  const state = h.engine.record.preparation!;
  const binding = state.bindings[0]!;
  const directory = join(h.stateDirectory, "preparation-checks", "legacy");
  createGate(directory, { executionId: h.engine.record.executionId!, activityId: "preparation-9", activityKey: "9", sessionId: "legacy", providerSessionId: "legacy", attemptId: "legacy" });
  const child = spawn(process.execPath, ["-e", "process.stdin.resume()"], { stdio: ["pipe", "ignore", "ignore"] });
  const exit = once(child, "exit");
  try {
    const start = await processStartTime(child.pid!);
    expect(start).toBeTruthy();
    let launcher = { pid: child.pid!, startTime: start! };
    if (owner === "descendant") {
      await withGate(directory, gate => { gate.tracked.push(launcher); });
      const former = spawn(process.execPath, ["-e", "process.stdin.resume()"], { stdio: ["pipe", "ignore", "ignore"] });
      const ended = once(former, "exit");
      try {
        const identity = await processStartTime(former.pid!);
        expect(identity).toBeTruthy();
        launcher = { pid: former.pid!, startTime: identity! };
      } finally { former.stdin.end(); await ended; }
    }
    state.attempts.push({ id: "legacy", bindingId: binding.id, checkIndex: 0, checkpointId: "a".repeat(64),
      executable: "./validate", environmentDigest: "b".repeat(64), argv: [], directory: h.engine.worktreePath,
      timeoutSeconds: 10, startedAt: new Date().toISOString(), gateDirectory: directory, output: join(directory, "output.txt"),
      outcome: owner === "launcher" ? "running" : "failed", pid: launcher.pid, processStartTime: launcher.startTime });
    writePrdRecord(h.stateDirectory, h.engine.record);
    await f.submit();
    expect(state.reason).toMatch(/owns|alive/i);
    h.engine.close(); h.engine = f.make(); await h.engine.prepare(); await h.engine.decide();
    expect(h.engine.latestSession("9")!.runs).toHaveLength(1);
    expect(h.engine.record.preparation!.attempts).toHaveLength(1);
    child.stdin.end(); await exit;
    await resumePreparation();
    expect(h.engine.record.preparation!.attempts.map(row => row.outcome)).toEqual(["interrupted"]);
    expect(h.engine.record.preparation!.stage).toBe("implementation");
  } finally { child.stdin.end(); await exit; }
}, 120_000);
