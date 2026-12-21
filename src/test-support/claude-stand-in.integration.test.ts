// The stand-in itself: a test run killed before its cleanup must leave no stand-in behind.
import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { findExecutable } from "../platform/helper-process.js";
import { createSandbox, fixtureAgentPath, installStandIns } from "./git-repositories.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map(close => close())); });
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

it("finds only explicitly installed agents in a sandbox, even with a host agent on PATH", async () => {
  const host = createSandbox(); cleanups.push(() => host.cleanup());
  const bin = join(host.root, "bin");
  installStandIns(bin);
  if (process.platform !== "win32") symlinkSync(process.execPath, join(bin, "tmux"));
  const original = process.env.PATH;
  try {
    process.env.PATH = [bin, original].join(delimiter);
    expect(findExecutable("claude", process.env)).toBeDefined();
    const sandbox = createSandbox(); cleanups.push(() => sandbox.cleanup());
    if (process.platform === "win32") sandbox.env.PATH = fixtureAgentPath(sandbox.env);
    for (const name of ["claude", "codex", "agent", "agy"]) expect(findExecutable(name, sandbox.env)).toBeUndefined();
    expect(findExecutable("git", sandbox.env)).toBeDefined();
    if (process.platform !== "win32") expect(realpathSync(findExecutable("tmux", sandbox.env)!)).toBe(realpathSync(process.execPath));
    const local = join(sandbox.root, "bin");
    installStandIns(local);
    expect(dirname(findExecutable("claude", { ...sandbox.env, PATH: [local, sandbox.env.PATH].join(delimiter) })!)).toBe(local);
  } finally {
    if (original === undefined) delete process.env.PATH;
    else process.env.PATH = original;
  }
});

describe("the stand-in claude's lifetime", () => {
  it.skipIf(process.platform === "win32").each(["beforeInit", "action"])("gives up waiting once the launcher dies during %s, though the sandbox remains", async stage => {
    const sandbox = createSandbox(); cleanups.push(() => sandbox.cleanup());
    const { claude } = installStandIns(join(sandbox.root, "bin"));
    const scenario = join(sandbox.root, "scenario.json");
    const touch = join(sandbox.root, "waiting");
    const waitForFile = join(sandbox.root, "never");
    const session = stage === "beforeInit" ? { beforeInit: { touch, waitForFile }, actions: [] }
      : { actions: [{ touch }, { waitForFile }, { result: "Unreachable." }] };
    writeFileSync(scenario, JSON.stringify({ sessions: [session] }));
    // A launcher that starts the stand-in, hands it a prompt, reports its PID and exits at once,
    // as a Kiln in a killed test worker does, leaving the sandbox and its scenario in place.
    const launcher = `
      const { spawn } = require("node:child_process");
      const child = spawn(process.argv[1], ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--session-id", "orphan", "--model", "opus"], { cwd: process.argv[2], stdio: ["pipe", "ignore", "ignore"], detached: true });
      child.stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: "Use the implement-from-requirements skill." } }) + "\\n");
      const { existsSync } = require("node:fs");
      const deadline = Date.now() + 10000;
      setInterval(() => {
        if (existsSync(process.argv[3])) { process.stdout.write(String(child.pid)); process.exit(0); }
        if (child.exitCode !== null || Date.now() > deadline) { child.kill(); process.exit(1); }
      }, 25);`;
    const run = spawnSync(process.execPath, ["-e", launcher, claude, sandbox.root, touch], { env: { ...sandbox.env, KILN_STANDIN_SCENARIO: scenario }, encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    const pid = Number(run.stdout);
    expect(pid).toBeGreaterThan(0);
    const deadline = Date.now() + 5_000;
    while (alive(pid) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
    const survived = alive(pid);
    if (survived) process.kill(pid);
    expect(survived).toBe(false);
    expect(existsSync(scenario)).toBe(true);
  });
});
