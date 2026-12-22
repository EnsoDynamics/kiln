// The stand-in itself: a test run killed before its cleanup must leave no stand-in behind, and launches
// that start together must each take a scripted session of their own.
import { afterEach, describe, expect, it } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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

describe("the stand-in claude's scenario", () => {
  // Loaded into each stand-in ahead of its script. A process that has just checked, read or added to a counter waits
  // there until as many as KILN_TEST_TOGETHER have reached the same one, so none can take its session in between.
  const HOLD_AT_COUNTER = `
    const fs = require("node:fs");
    const { basename, join } = require("node:path");
    const meeting = process.env.KILN_TEST_MEETING;
    const together = Number(process.env.KILN_TEST_TOGETHER);
    let met = false;
    const meet = path => {
      if (met || !/[.-]count$/.test(String(path))) return;
      met = true;
      const arrivals = join(meeting, basename(String(path)));
      fs.mkdirSync(arrivals, { recursive: true });
      fs.writeFileSync(join(arrivals, String(process.pid)), "");
      const deadline = Date.now() + 10000;
      while (fs.readdirSync(arrivals).length < together) {
        if (Date.now() > deadline) { process.stderr.write("The other launches never reached the counter."); process.exit(3); }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
      }
    };
    for (const name of ["existsSync", "readFileSync", "appendFileSync"]) {
      const real = fs[name];
      fs[name] = (path, ...rest) => { const answer = real(path, ...rest); meet(path); return answer; };
    }
    require("node:module").syncBuiltinESMExports();`;
  const standIn = fileURLToPath(new URL("../../test/stand-ins/claude-stand-in.mjs", import.meta.url));
  const PROMPTS = {
    main: "Use the implement-from-requirements skill.",
    phase: "Use the implement-from-requirements skill to implement `docs/prds/returns/phase-2-credit.md`.",
    audit: "Run Delivery audit on the whole governing PRD.",
    preflight: "Run the Enso Method's build preflight.",
    plan: "Read the installed Enso Method's requirements plan.",
  };
  type Kind = keyof typeof PROMPTS;

  it("gives launches that take their sessions at the same moment one each, in every kind's own count", async () => {
    const sandbox = createSandbox(); cleanups.push(() => sandbox.cleanup());
    const scenario = join(sandbox.root, "scenario.json");
    const hold = join(sandbox.root, "hold-at-counter.cjs");
    writeFileSync(hold, HOLD_AT_COUNTER);
    const scripted = (kind: Kind) => [0, 1, 2, 3].map(index => ({ actions: [{ result: `${kind} ${index}` }] }));
    writeFileSync(scenario, JSON.stringify({ sessions: scripted("main"), phaseSessions: { "2": scripted("phase") }, auditSessions: scripted("audit"), preflightSessions: scripted("preflight"), planSessions: scripted("plan") }));
    /** One launch, answering with its result event's words. */
    const launch = async (kind: Kind, round: number) => {
      const meeting = join(sandbox.root, `round-${round}`);
      mkdirSync(meeting, { recursive: true });
      const child = spawn(process.execPath, ["--require", hold, standIn, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--session-id", `${kind}-${round}`, "--model", "opus"],
        { cwd: sandbox.root, env: { ...sandbox.env, KILN_STANDIN_SCENARIO: scenario, KILN_TEST_MEETING: meeting, KILN_TEST_TOGETHER: "2" }, stdio: "pipe" });
      let out = ""; let err = "";
      child.stdout.on("data", chunk => { out += String(chunk); });
      child.stderr.on("data", chunk => { err += String(chunk); });
      child.stdin.end(`${JSON.stringify({ type: "user", message: { role: "user", content: PROMPTS[kind] } })}\n`);
      const code = await new Promise(resolve => child.once("close", resolve));
      expect(code, err).toBe(0);
      const events = out.trim().split("\n").map(line => JSON.parse(line) as { type: string; result?: string });
      return events.find(event => event.type === "result")?.result;
    };
    const kinds = Object.keys(PROMPTS) as Kind[];
    // Two launches of each kind at once, twice: the second round starts from the counts the first left.
    for (const round of [0, 1]) {
      const taken = await Promise.all(kinds.flatMap(kind => [launch(kind, round), launch(kind, round)]));
      expect(taken.sort()).toEqual(kinds.flatMap(kind => [`${kind} ${round * 2}`, `${kind} ${round * 2 + 1}`]).sort());
    }
  });
});
