// What a newer `kiln` does when the home screen already running can't or won't hand over (Kiln One Home
// Screen AC-ONE-04 to 06; technical design "The New Kiln"): `runHome` in-process against a holder the test
// stands up, this test process's own identity in the scope's lock and a local server on its port answering
// as each case needs. The hand-over itself, with real homes and a real run, is in home-hand-over.integration.test.ts.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createRepository, createSandbox, type Sandbox } from "../test-support/git-repositories.js";
import { reservePort } from "../test-support/os-ports.js";
import { processStartTime } from "../platform/process-start-time.js";
import { stateRoot } from "../state/state-files.js";
import type { HomeLockRecord } from "../state/instance-lock.js";
import { runHome } from "./home.js";

let sandbox: Sandbox | undefined;
let server: Server | undefined;
afterEach(async () => { server?.close(); server = undefined; await sandbox?.cleanup(); sandbox = undefined; });

const OLDER: HomeLockRecord = { version: "1.0.0", build: { kind: "release" }, handsOver: 1 };

/** A repository whose home lock names this live process at a port where `answer` serves the hand-over request. */
async function heldBy(home: HomeLockRecord | undefined, answer: (route: string, lock: string) => { status: number; body: unknown } | "never") {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "acme-shop");
  const port = await reservePort();
  const routes: string[] = [];
  let lockPath = "";
  server = createServer((request, response) => {
    routes.push(`${request.method} ${request.url}`);
    request.resume();
    request.on("end", () => { const given = answer(request.url ?? "", lockPath); if (given === "never") return; const { status, body } = given; response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(body)); });
  });
  await new Promise<void>(done => server!.listen(port, "127.0.0.1", done));
  const env = { ...sandbox.env, KILN_NO_BROWSER: "1", KILN_PORT_RANGE: `${port}-${port}` };
  const directory = join(stateRoot(env), "home", createHash("sha256").update(realpathSync.native(repo)).digest("hex").slice(0, 8));
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  lockPath = join(directory, "instance.lock");
  writeFileSync(lockPath, JSON.stringify({ pid: process.pid, processStartTime: await processStartTime(process.pid), port, ...(home ? { home } : {}) }), { mode: 0o600 });
  let out = "";
  let err = "";
  let opened: string | undefined;
  const context = { cwd: repo, env, stdout: { write: (text: string) => (out += text) }, stderr: { write: (text: string) => (err += text) }, openBrowser: async (url: string) => { opened = url; return { kind: "opened" as const }; } };
  return { port, routes, lock: () => readFileSync(lockPath, "utf8"), run: async (options: { handOverWaitMs?: number; handOverAskMs?: number } = {}) => ({ code: await runHome(context, { build: { version: "9.9.9", build: { kind: "release" } }, ...options }), out, err, opened }) };
}

it("opens a home screen from before hand-overs, says where it runs, and how to get this Kiln instead (AC-ONE-05)", async () => {
  const held = await heldBy(undefined, () => ({ status: 404, body: {} }));
  const { code, out, err, opened } = await held.run();
  expect(code, err).toBe(0);
  expect(opened).toBe(`http://127.0.0.1:${held.port}/home`);
  expect(out).toMatch(new RegExp(`^Kiln's home screen for acme-shop is already running at http://127\\.0\\.0\\.1:${held.port}/home\\nIt started \\w{3} \\d+, .* as process ${process.pid}, on a Kiln from before home screens could hand over\\. To use this Kiln, use Exit Kiln there once nothing it started is working, then run kiln again\\.\\n$`));
  // It never asks a home that can't hand over.
  expect(held.routes).toEqual([]);
});

it("opens an older home screen waiting to exit after the current step, and says to run kiln again once it has (AC-ONE-04)", async () => {
  const held = await heldBy(OLDER, () => ({ status: 409, body: { ok: false, code: "exit_waiting", reason: "The home screen is waiting to exit after the current step." } }));
  const { code, out, opened } = await held.run();
  expect(code).toBe(0);
  expect(opened).toBe(`http://127.0.0.1:${held.port}/home`);
  expect(out).toMatch(new RegExp(`already running at http://127\\.0\\.0\\.1:${held.port}/home\\nIt runs Kiln 1\\.0\\.0, and started .* as process ${process.pid}\\.\\nIt is waiting to exit after the current step, so it doesn't hand over to this Kiln\\. Run kiln again once it has exited\\.\\n$`));
  expect(held.routes).toEqual(["POST /api/home/hand-over"]);
});

it("ends with an error and opens nothing when an older home screen never answers, refuses the request, or agrees and keeps its place (AC-ONE-06)", async () => {
  const silent = await heldBy(OLDER, () => "never");
  const silentLock = silent.lock();
  const unanswered = await silent.run({ handOverAskMs: 500 });
  // It carries on as it was: the new kiln left its lock alone.
  expect(silent.lock()).toBe(silentLock);
  expect(unanswered.code).toBe(1);
  expect(unanswered.opened).toBeUndefined();
  expect(unanswered.out).toBe("");
  expect(unanswered.err).toMatch(new RegExp(`^kiln: Kiln's home screen for acme-shop, from Kiln 1\\.0\\.0 \\(process ${process.pid}\\), didn't hand over to this Kiln: it didn't answer the request to hand over \\(.+\\)\\. It and its runs carry on as they were\\.\n$`));
  server!.closeAllConnections(); server!.close();
  await sandbox!.cleanup();

  const refusing = await heldBy(OLDER, () => ({ status: 403, body: { ok: false, reason: "This request doesn't carry Kiln's token." } }));
  const refusingLock = refusing.lock();
  const refused = await refusing.run();
  expect(refusing.lock()).toBe(refusingLock);
  expect(refused.code).toBe(1);
  expect(refused.opened).toBeUndefined();
  expect(refused.out).toBe("");
  expect(refused.err).toBe(`kiln: Kiln's home screen for acme-shop, from Kiln 1.0.0 (process ${process.pid}), didn't hand over to this Kiln: it answered the request to hand over with 403: This request doesn't carry Kiln's token. It and its runs carry on as they were.\n`);
  server!.close();
  await sandbox!.cleanup();

  const stuck = await heldBy(OLDER, () => ({ status: 202, body: { ok: true, keepsRunning: [] } }));
  const stuckLock = stuck.lock();
  const kept = await stuck.run({ handOverWaitMs: 300 });
  expect(stuck.lock()).toBe(stuckLock);
  expect(kept.code).toBe(1);
  expect(kept.opened).toBeUndefined();
  expect(kept.out).toBe("Taking over acme-shop's home screen from Kiln 1.0.0…\n");
  expect(kept.err).toBe(`kiln: Kiln's home screen for acme-shop, from Kiln 1.0.0, agreed to hand over but still holds its place after 0.3 seconds (process ${process.pid}). This Kiln started nothing.\n`);
});

it("opens, without asking, a home screen on Windows or of a newer Kiln, and one that is exiting after asking (AC-ONE-04, AC-ONE-05)", async () => {
  const cases: { home: HomeLockRecord; answer: { status: number; body: unknown }; asked: boolean; line: RegExp }[] = [
    { home: { version: "1.0.0", build: { kind: "release" }, handsOver: 0 }, answer: { status: 404, body: {} }, asked: false,
      line: /^It runs Kiln 1\.0\.0, and started .* as process \d+\. A home screen on Windows doesn't hand over\. To use this Kiln, use Exit Kiln there once nothing it started is working, then run kiln again\.\n$/ },
    { home: { version: "99.0.0", build: { kind: "release" }, handsOver: 1 }, answer: { status: 404, body: {} }, asked: false,
      line: /^It runs Kiln 99\.0\.0, and started .* as process \d+\.\n$/ },
    { home: OLDER, answer: { status: 409, body: { ok: false, code: "exiting", reason: "The home screen is exiting." } }, asked: true,
      line: /^It runs Kiln 1\.0\.0, and started .* as process \d+\.\nIt is exiting, so it doesn't hand over to this Kiln\. Run kiln again once it has exited\.\n$/ },
  ];
  for (const one of cases) {
    const held = await heldBy(one.home, () => one.answer);
    const { code, out, err, opened } = await held.run();
    expect(code, err).toBe(0);
    expect(opened).toBe(`http://127.0.0.1:${held.port}/home`);
    expect(out.slice(out.indexOf("\n") + 1)).toMatch(one.line);
    expect(held.routes).toEqual(one.asked ? ["POST /api/home/hand-over"] : []);
    server!.close(); server = undefined;
    await sandbox!.cleanup(); sandbox = undefined;
  }
});

it("opens the home screen of the kiln the older one is already handing over to, once that kiln holds its place (AC-ONE-07)", async () => {
  // The kiln the older home agreed with: a live process whose identity the lock will name.
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
  try {
    await new Promise(resolve => setTimeout(resolve, 100));
    const otherStart = await processStartTime(other.pid!);
    const held = await heldBy(OLDER, (_route, lock) => {
      // As the older home ends, the other kiln takes the lock, at the same port.
      setTimeout(() => writeFileSync(lock, JSON.stringify({ pid: other.pid, processStartTime: otherStart, port: JSON.parse(readFileSync(lock, "utf8")).port, home: { version: "9.9.9", build: { kind: "release" }, handsOver: 1 } })), 200);
      return { status: 409, body: { ok: false, code: "handing_over", to: other.pid, reason: "The home screen is already handing over to a newer Kiln." } };
    });
    const { code, out, err, opened } = await held.run();
    expect(code, err).toBe(0);
    expect(held.routes).toEqual(["POST /api/home/hand-over"]);
    expect(opened).toBe(`http://127.0.0.1:${held.port}/home`);
    expect(out).toMatch(new RegExp(`^Kiln's home screen for acme-shop is already running at http://127\\.0\\.0\\.1:${held.port}/home\nIt runs Kiln 9\\.9\\.9, and started .* as process ${other.pid}\\.\n$`));
  } finally { other.kill(); }
});
