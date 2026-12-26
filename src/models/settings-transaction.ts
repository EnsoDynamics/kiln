// A process-scoped SQLite write lock serializes settings access across Kiln controllers and
// standalone commands. The OS releases it on process death. The durable JSON record survives
// that death and is replayed while holding the lock, before exposing either settings file.
import { randomUUID } from "node:crypto";
import { closeSync, existsSync, fsyncSync, openSync, statSync, unlinkSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
// Node 22 emits an experimental-module notice on first import, including in --json commands.
import type { DatabaseSync } from "node:sqlite";
import { processStartTimeSync } from "../platform/process-start-time.js";
import { writeDurableMetadata } from "../control/durable-file.js";
import { ensurePrivateDirectory, readJson } from "../state/state-files.js";

interface SettingsCommit { revision: string; id: string; defaultsPath: string; defaults: unknown; settingsPath: string; settings: unknown }
const held = new Set<string>();
const journalPath = (root: string) => join(root, "model-settings-transaction.json");

export class SettingsRecoveryPending extends Error {
  constructor(readonly transactionId: string, cause: unknown) {
    super(`Settings save ${transactionId} was committed. Recovery is pending: ${(cause as Error).message}`, { cause });
  }
}

function removeDurably(path: string): void {
  if (existsSync(path)) unlinkSync(path);
  if (process.platform === "win32") return;
  const directory = openSync(dirname(path), "r");
  try { fsyncSync(directory); } finally { closeSync(directory); }
}

function validateCommit(root: string, commit: SettingsCommit): void {
  const within = (path: string) => typeof path === "string" && isAbsolute(path) && !relative(root, path).startsWith("..") && !isAbsolute(relative(root, path));
  if (!commit || typeof commit.id !== "string" || typeof commit.revision !== "string" || !within(commit.defaultsPath) || dirname(commit.defaultsPath) !== root || basename(commit.defaultsPath) !== "model-defaults.json" || !within(commit.settingsPath) || basename(commit.settingsPath) !== "model-settings.json" || !commit.defaults || (commit.settings !== null && typeof commit.settings !== "object")) throw new Error("Invalid settings transaction. Repair the settings journal before reading or saving.");
}

function complete(root: string, commit: SettingsCommit): void {
  validateCommit(root, commit);
  try {
    writeDurableMetadata(commit.defaultsPath, commit.defaults);
    if (commit.settings === null) removeDurably(commit.settingsPath);
    else writeDurableMetadata(commit.settingsPath, commit.settings);
    removeDurably(journalPath(root));
  } catch (error) {
    throw new SettingsRecoveryPending(commit.id, error);
  }
}

/**
 * Writes Model defaults and removes a PRD's own settings as one change, inside `withSettingsLock`:
 * the journal is written first, so a crash between the two is finished by the next read.
 *
 *   commitDefaultsAndFollow(defaultsPath, { schemaVersion: 6, … }, settingsPath)
 */
export function commitDefaultsAndFollow(defaultsPath: string, defaults: object, settingsPath: string): void {
  const root = dirname(resolve(defaultsPath));
  const commit: SettingsCommit = { revision: `${Date.now()}`, id: randomUUID(), defaultsPath: resolve(defaultsPath), defaults, settingsPath: resolve(settingsPath), settings: null };
  validateCommit(root, commit);
  writeDurableMetadata(journalPath(root), commit);
  complete(root, commit);
}

let database: typeof DatabaseSync | undefined;

function openLock(path: string): DatabaseSync {
  if (!database) {
    const emit = process.emitWarning;
    try {
      // Limit suppression to the synchronous initialization of this specific built-in.
      process.emitWarning = function (...args: unknown[]) {
        if (args[0] !== "SQLite is an experimental feature and might change at any time") Reflect.apply(emit, process, args);
      };
      database = process.getBuiltinModule("node:sqlite").DatabaseSync;
    } finally { process.emitWarning = emit; }
  }
  return new database(path);
}

export function withSettingsLock<T>(defaultsPath: string, work: () => T): T {
  const root = dirname(resolve(defaultsPath));
  if (held.has(root)) return work();
  ensurePrivateDirectory(root);
  const path = join(root, "model-settings-lock.sqlite");
  closeSync(openSync(path, "a", 0o600));
  const lock = openLock(path);
  try {
    lock.exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE");
    held.add(root);
    const pending = readJson<SettingsCommit>(journalPath(root));
    if (pending) complete(root, pending);
    return work();
  } finally {
    held.delete(root);
    lock.close();
  }
}

/** Each file's identity: a rename gives a replaced file a new inode, so any save changes it. */
function fileKeys(paths: (string | undefined)[]): string {
  return paths.map(path => {
    if (path === undefined) return "-";
    try { const stat = statSync(path, { bigint: true }); return `${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`; }
    catch { return "missing"; }
  }).join("|");
}

/**
 * Reads settings without the write lock, which every Kiln process on the machine shares: waiting on it
 * froze the controller's main thread for seconds while other controllers read. Both files are replaced
 * by rename, so a read that found no save in progress, and the same `files` before and after, saw one
 * consistent state. Otherwise the read is taken under the lock, which also finishes a pending save.
 *
 *   withSettingsRead(defaultsPath, [defaultsPath, settingsPath], () => readInForce(paths))
 */
export function withSettingsRead<T>(defaultsPath: string, files: (string | undefined)[], work: () => T): T {
  const root = dirname(resolve(defaultsPath));
  if (held.has(root)) return work();
  const journal = journalPath(root);
  if (!existsSync(journal)) {
    const before = fileKeys(files);
    const result = work();
    if (!existsSync(journal) && fileKeys(files) === before) return result;
  }
  return withSettingsLock(defaultsPath, work);
}

/** Old controllers do not participate in the state-root lock. Coordinate the upgrade before writing. */
export function olderSettingsWriter(defaultsPath: string): string | undefined {
  const root = dirname(resolve(defaultsPath));
  const registry = readJson<Record<string, unknown>>(join(root, "ports.json"));
  for (const directory of Object.keys(registry ?? {})) {
    const holder = readJson<{ pid: number; processStartTime?: string; modelSettingsSchema?: number }>(join(directory, "instance.lock"));
    if (!holder || (holder.modelSettingsSchema ?? 0) >= 3 || !Number.isSafeInteger(holder.pid) || holder.pid <= 0) continue;
    try { process.kill(holder.pid, 0); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") continue; }
    const start = holder.processStartTime && processStartTimeSync(holder.pid);
    if (start && start !== holder.processStartTime) continue;
    return `Close the older Kiln controller and its editors for ${directory}, update Kiln, then save again.`;
  }
}
