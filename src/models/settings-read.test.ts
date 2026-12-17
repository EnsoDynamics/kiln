import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { readModelDefaults, settingsInForce, settingsRevision } from "./model-defaults.js";
import { withSettingsRead } from "./settings-transaction.js";

let root: string | undefined;
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined; });

/** Another Kiln process holding the settings write lock, as a save does, until it is ended. Resolves once the lock is held. */
function holdLock(lockFile: string): Promise<() => void> {
  const script = `const { DatabaseSync } = require("node:sqlite"); const db = new DatabaseSync(${JSON.stringify(lockFile)}); db.exec("BEGIN IMMEDIATE"); process.stdout.write("held"); setTimeout(() => {}, 60_000);`;
  const child = spawn(process.execPath, ["--no-warnings", "-e", script], { stdio: ["ignore", "pipe", "inherit"] });
  return new Promise((resolve, reject) => {
    child.stdout.once("data", () => resolve(() => child.kill()));
    child.once("exit", code => reject(new Error(`lock holder exited ${code}`)));
  });
}

// Every settings read took this machine-wide lock and waited for it on the main thread, freezing a controller for seconds while others read.
it("reads settings without waiting on another process's settings lock", async () => {
  root = mkdtempSync(join(tmpdir(), "kiln-settings-read-"));
  const paths = { defaultsPath: join(root, "model-defaults.json"), settingsPath: join(root, "prd", "model-settings.json") };
  mkdirSync(join(root, "prd"));
  writeFileSync(paths.defaultsPath, JSON.stringify({ schemaVersion: 5, fallback: { use: "never" } }));
  writeFileSync(paths.settingsPath, JSON.stringify({ schemaVersion: 5, fallback: { use: "everything" } }));
  const release = await holdLock(join(root, "model-settings-lock.sqlite"));
  try {
    const started = Date.now();
    expect(readModelDefaults(paths.defaultsPath)).toMatchObject({ ok: true, defaults: { fallback: { use: "never" } } });
    expect(settingsInForce(paths)).toMatchObject({ source: "prd", read: { ok: true, defaults: { fallback: { use: "everything" } } } });
    expect(settingsRevision(paths)).toMatch(/^\d.*\|\d/);
    expect(Date.now() - started).toBeLessThan(500);
  } finally { release(); }
});

it("reads again under the lock when a save replaced a file during the read", () => {
  root = mkdtempSync(join(tmpdir(), "kiln-settings-read-"));
  const file = join(root, "model-defaults.json");
  writeFileSync(file, "first");
  let reads = 0;
  // The first read is overtaken by a save, which replaces the file as every settings save does.
  const result = withSettingsRead(file, [file], () => { reads += 1; if (reads === 1) { writeFileSync(`${file}.tmp`, "second"); renameSync(`${file}.tmp`, file); } return readFileSync(file, "utf8"); });
  expect([reads, result]).toEqual([2, "second"]);
});

it("reads under the lock, finishing the save first, while a save's record is left in progress", () => {
  root = mkdtempSync(join(tmpdir(), "kiln-settings-read-"));
  const defaultsPath = join(root, "model-defaults.json");
  writeFileSync(defaultsPath, JSON.stringify({ schemaVersion: 5, fallback: { use: "never" } }));
  // A save that recorded what it writes and was interrupted before writing it.
  const settingsPath = join(root, "prd", "model-settings.json");
  mkdirSync(join(root, "prd"));
  writeFileSync(join(root, "model-settings-transaction.json"), JSON.stringify({ revision: "r", id: "interrupted", defaultsPath, defaults: { schemaVersion: 5, fallback: { use: "everything" } }, settingsPath, settings: null }));
  expect(readModelDefaults(defaultsPath)).toMatchObject({ ok: true, defaults: { fallback: { use: "everything" } } });
});

