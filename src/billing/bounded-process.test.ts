import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boundedRead, boundedReadRetried } from "./bounded-process.js";

/** Holds the event loop, as a busy controller does, so no timer or I/O callback runs meanwhile: at least `ms`, and until 300 ms after `file` appears, time for the child that wrote it to exit. */
function blockUntil(file: string, ms: number) {
  const until = Date.now() + ms;
  while (!existsSync(file)) { /* blocked */ }
  const exited = Date.now() + 300;
  while (Date.now() < Math.max(until, exited)) { /* blocked */ }
}

describe("boundedRead", () => {
  it("returns the output of a child that finished while the event loop was blocked past the deadline", async () => {
    const done = join(mkdtempSync(join(tmpdir(), "kiln-blocked-")), "done");
    // The deadline timer fires 100 ms after spawn (one second of the limit is kept for cleanup).
    const read = boundedRead(process.execPath, ["-e", `process.stdout.write('2.1.311 (Claude Code)', () => { require('node:fs').writeFileSync(${JSON.stringify(done)}, ''); process.exit(0); })`], { cwd: process.cwd(), env: process.env, timeoutMs: 1100 });
    // Blocked until the child has written and is exiting, and past the deadline: the timer and the child's output are both due when it ends.
    blockUntil(done, 1200);
    await expect(read).resolves.toEqual({ stdout: "2.1.311 (Claude Code)", exitCode: 0 });
  });

  it("still times out a child that is still running at the deadline", async () => {
    const started = Date.now();
    const read = await boundedRead(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"], { cwd: process.cwd(), env: process.env, timeoutMs: 1100 });
    expect(read).toEqual({ diagnostic: "inspection_timeout" });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("ends a child whose descendant still holds its output open a second after the deadline", async () => {
    const started = Date.now();
    // The leader exits at once; the descendant it leaves keeps the output pipe open.
    const script = "require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], { stdio: 'inherit' }).unref()";
    const read = await boundedRead(process.execPath, ["-e", script], { cwd: process.cwd(), env: process.env, timeoutMs: 2000 });
    expect(read).toEqual({ diagnostic: "inspection_timeout" });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("takes a reading that failed once more, and returns the second attempt", async () => {
    const marker = join(mkdtempSync(join(tmpdir(), "kiln-retry-")), "tried");
    // Fails on the first run, leaving the marker; answers on the second.
    const script = `const fs = require('node:fs'); if (!fs.existsSync(${JSON.stringify(marker)})) { fs.writeFileSync(${JSON.stringify(marker)}, ''); process.exit(1); } process.stdout.write('ok')`;
    await expect(boundedReadRetried(process.execPath, ["-e", script], { cwd: process.cwd(), env: process.env, timeoutMs: 5000 })).resolves.toEqual({ stdout: "ok", exitCode: 0 });
  });

  it("takes a reading that keeps failing exactly twice, and a spawn that fails twice too", async () => {
    const runs = join(mkdtempSync(join(tmpdir(), "kiln-retry-")), "runs");
    const script = `require('node:fs').appendFileSync(${JSON.stringify(runs)}, 'x'); process.exit(1)`;
    await expect(boundedReadRetried(process.execPath, ["-e", script], { cwd: process.cwd(), env: process.env, timeoutMs: 5000 })).resolves.toEqual({ diagnostic: "inspection_read_failed" });
    expect(readFileSync(runs, "utf8")).toBe("xx");
    await expect(boundedReadRetried(join(tmpdir(), "kiln-no-such-claude"), ["--version"], { cwd: process.cwd(), env: process.env, timeoutMs: 5000 })).resolves.toEqual({ diagnostic: "inspection_spawn_failed" });
  });
});
