// runGit's limit on git processes at once. Node stands in for git, so the calls are real processes
// on every platform.
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { STOPPING_FAILURE } from "../platform/helper-process.js";
import { GIT_AT_ONCE, runGit } from "./git-reads.js";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "kiln-git-at-once-")));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const context = { git: process.execPath, env: process.env };

// Each call marks itself present, says how many calls it sees present, waits, and leaves.
const marking = (ms: number) => ["-e", `const fs=require("fs"),p=require("path");const me=p.join(${JSON.stringify(root)},String(process.pid));fs.writeFileSync(me,"");console.log(fs.readdirSync(${JSON.stringify(root)}).length);setTimeout(()=>fs.rmSync(me),${ms});`];

it("runs no more git processes at once than its limit, and every call still gets its answer", async () => {
  const calls = GIT_AT_ONCE * 3;
  const results = await Promise.all(Array.from({ length: calls }, () => runGit(context, root, marking(400))));
  expect(results.every(result => result.exitCode === 0)).toBe(true);
  const seen = results.map(result => Number(result.stdout.trim()));
  expect(Math.max(...seen)).toBeLessThanOrEqual(GIT_AT_ONCE);
  // The calls did run side by side, up to the limit.
  expect(Math.max(...seen)).toBeGreaterThan(1);
}, 30_000);

it("ends a call still waiting for its turn as soon as Kiln stops", async () => {
  const busy = Array.from({ length: GIT_AT_ONCE }, () => runGit(context, root, ["-e", "setTimeout(()=>{},1500)"]));
  const stop = new AbortController();
  const waiting = runGit({ ...context, signal: stop.signal }, root, ["-e", "console.log('ran')"]);
  const started = performance.now();
  stop.abort();
  expect(await waiting).toEqual({ exitCode: null, stdout: "", stderr: "", failure: STOPPING_FAILURE });
  expect(performance.now() - started).toBeLessThan(1000);
  // The calls it waited behind finish, and the slots come back for the next.
  expect((await Promise.all(busy)).every(result => result.exitCode === 0)).toBe(true);
  expect((await runGit(context, root, ["-e", "console.log('after')"])).stdout.trim()).toBe("after");
}, 30_000);
