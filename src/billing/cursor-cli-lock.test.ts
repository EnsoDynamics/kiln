import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { takeCursorCliLock } from "./cursor-cli-lock.js";

const homes: string[] = [];
afterEach(() => { for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true }); });
const home = () => { const dir = mkdtempSync(join(tmpdir(), "kiln-cursor-lock-home-")); homes.push(dir); return { ...process.env, GROK_HOME: dir }; };
const lockOf = (env: NodeJS.ProcessEnv) => join(tmpdir(), "kiln-cursor-cli-" + createHash("sha256").update(resolve(env.GROK_HOME!)).digest("hex").slice(0, 16) + ".lock");

// Cursor CLI 2.0.13 creates no conversation for a terminal that starts while `agent usage` runs.
it("lets one usage read or terminal start hold it at a time, for the same Grok Build home only", async () => {
  const env = home();
  const order: string[] = [];
  const first = await takeCursorCliLock(env);
  const second = takeCursorCliLock(env).then(release => { order.push("second"); return release; });
  // Another Cursor home is not held up.
  (await takeCursorCliLock(home()))();
  await new Promise(resolve => setTimeout(resolve, 300));
  order.push("first released"); first(); first();
  (await second)();
  expect(order).toEqual(["first released", "second"]);
  expect(existsSync(lockOf(env))).toBe(false);
});

it("takes over a lock whose holder process has exited", async () => {
  const env = home();
  const gone = spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], { encoding: "utf8" }).stdout;
  mkdirSync(lockOf(env));
  writeFileSync(join(lockOf(env), "owner"), gone + ":token");
  const release = await takeCursorCliLock(env);
  release();
  expect(existsSync(lockOf(env))).toBe(false);
});

it("stops waiting when cancelled, as when the person presses Stop", async () => {
  const env = home();
  const held = await takeCursorCliLock(env);
  let stop = false;
  const waiting = takeCursorCliLock(env, () => stop);
  setTimeout(() => { stop = true; }, 200);
  await expect(waiting).rejects.toThrow("Cancelled while waiting");
  held();
});
