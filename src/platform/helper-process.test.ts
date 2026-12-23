import childProcess from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, realpathSync, rmSync, writeFileSync, chmodSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { findExecutable, runHelper, spawnPiped, STOPPING_FAILURE } from "./helper-process.js";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "kiln-helper-")));
// Windows holds a folder while a process killed in it is still exiting, so removal retries.
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe("findExecutable", () => {
  it("finds the first match on the PATH and nothing for a name that isn't there", () => {
    const first = join(root, "first");
    const second = join(root, "second");
    mkdirSync(first);
    mkdirSync(second);
    const fileName = process.platform === "win32" ? "tool.cmd" : "tool";
    // npm puts an extensionless shell script beside claude.cmd; Windows must not pick it.
    if (process.platform === "win32") writeFileSync(join(first, "tool"), "");
    for (const directory of [first, second]) {
      writeFileSync(join(directory, fileName), "");
      if (process.platform !== "win32") chmodSync(join(directory, fileName), 0o755);
    }
    const env = { PATH: [join(root, "missing"), first, second].join(delimiter), PATHEXT: ".EXE;.cmd" };
    expect(findExecutable("tool", env)).toBe(join(first, fileName));
    expect(findExecutable("absent", env)).toBeUndefined();
  });

  it.skipIf(process.platform === "win32")("skips a file that isn't executable", () => {
    const directory = join(root, "not-executable");
    mkdirSync(directory);
    writeFileSync(join(directory, "plain"), "");
    expect(findExecutable("plain", { PATH: directory })).toBeUndefined();
  });
});

describe("runHelper", () => {
  const node = process.execPath;

  it("returns exit code and output, with stdin closed and terminal prompts off", async () => {
    const script = "process.stdin.resume(); process.stdin.on('end', () => { console.log(process.env.GIT_TERMINAL_PROMPT); console.error('err'); process.exit(3); });";
    const result = await runHelper(node, ["-e", script], { cwd: root });
    expect(result).toEqual({ exitCode: 3, stdout: "0\n", stderr: "err\n" });
  });

  it("ends a call that runs past its timeout and reports the timeout as its failure", async () => {
    const started = Date.now();
    const result = await runHelper(node, ["-e", "setTimeout(() => {}, 30000)"], { cwd: tmpdir(), timeoutMs: 300 });
    expect(result.exitCode).toBeNull();
    expect(result.failure).toBe("timed out after 0.3 seconds");
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("reports an executable that can't be started", async () => {
    const result = await runHelper(join(root, "no-such-program"), [], { cwd: root });
    expect(result.exitCode).toBeNull();
    expect(result.failure).toMatch(/ENOENT/);
  });
});

// Only a computer out of file handles makes Node give a child like this one, so its spawn is replaced.
it("throws at once when Node gives a child with no pipes, and takes the error Node reports for it later", () => {
  const { spawn } = childProcess; const child = new EventEmitter();
  try {
    childProcess.spawn = (() => child) as unknown as typeof spawn; syncBuiltinESMExports();
    expect(() => spawnPiped("codex", ["app-server"], { cwd: root, env: {}, stdin: "pipe" })).toThrow(expect.objectContaining({ code: "EMFILE" }));
  } finally { childProcess.spawn = spawn; syncBuiltinESMExports(); }
  // An error nothing listens for would end Kiln.
  expect(() => child.emit("error", new Error("spawn codex EMFILE"))).not.toThrow();
});

describe("a helper call when Kiln stops", () => {
  const node = process.execPath;

  // POSIX signals permit a real child to delay shutdown. Windows uses taskkill instead.
  it.skipIf(process.platform === "win32").each(["abort", "timeout"] as const)("waits for actual child closure after %s before releasing its files", async cause => {
    const ready = join(root, `${cause}-ready`);
    const finished = join(root, `${cause}-finished`);
    const stopping = new AbortController();
    const script = `const fs=require('node:fs');
      const finish=()=>setTimeout(()=>{ fs.writeFileSync(${JSON.stringify(finished)},'closed'); process.exit(0); },100);
      process.on('SIGINT',finish); process.on('SIGTERM',finish);
      fs.writeFileSync(${JSON.stringify(ready)},String(process.pid)); setInterval(()=>{},1000);`;
    const running = runHelper(node, ["-e", script], { cwd: root, signal: stopping.signal, timeoutMs: cause === "timeout" ? 1000 : 10_000 });
    await vi.waitFor(() => expect(existsSync(ready)).toBe(true));
    if (cause === "abort") stopping.abort();
    expect(await running).toMatchObject({ exitCode: null, failure: cause === "abort" ? STOPPING_FAILURE : "timed out after 1 seconds" });
    expect(readFileSync(finished, "utf8")).toBe("closed");
    const pid = Number(readFileSync(ready, "utf8"));
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it.skipIf(process.platform === "win32")("kills a real child that ignores cancellation before resolving", async () => {
    const ready = join(root, "stubborn-ready");
    const stopping = new AbortController();
    const script = `process.on('SIGINT',()=>{}); process.on('SIGTERM',()=>{}); require('node:fs').writeFileSync(${JSON.stringify(ready)},String(process.pid)); setInterval(()=>{},1000);`;
    const running = runHelper(node, ["-e", script], { cwd: root, signal: stopping.signal });
    await vi.waitFor(() => expect(existsSync(ready)).toBe(true));
    stopping.abort();
    expect(await running).toMatchObject({ exitCode: null, failure: STOPPING_FAILURE });
    expect(() => process.kill(Number(readFileSync(ready, "utf8")), 0)).toThrow();
  });

  it("fails at once when the stop has already begun, and ends a running call, reading as the stop's result", async () => {
    const stopped = new AbortController();
    stopped.abort();
    expect(await runHelper(node, ["-e", "process.exit(0)"], { cwd: root, signal: stopped.signal })).toMatchObject({ exitCode: null, failure: STOPPING_FAILURE });

    const stopping = new AbortController();
    const began = Date.now();
    const running = runHelper(node, ["-e", "setTimeout(() => {}, 30000)"], { cwd: root, signal: stopping.signal });
    setTimeout(() => stopping.abort(), 200);
    expect(await running).toMatchObject({ exitCode: null, failure: STOPPING_FAILURE });
    expect(Date.now() - began).toBeLessThan(5_000);
  });

  it("reads a call the Ctrl+C ended before Kiln's handler ran as the stop's, on Windows, where the call shares Kiln's console", async () => {
    // The console's Ctrl+C ends the call (exit 130 here) a moment before Kiln's handler aborts.
    const stopping = new AbortController();
    const result = runHelper(node, ["-e", "process.exit(130)"], { cwd: root, signal: stopping.signal });
    setTimeout(() => stopping.abort(), 400);
    if (process.platform === "win32") expect(await result).toMatchObject({ exitCode: null, failure: STOPPING_FAILURE });
    // On macOS and Linux the call is in its own process group, so a Ctrl+C never reaches it: an exit is its own.
    else expect(await result).toMatchObject({ exitCode: 130 });
  });
});

