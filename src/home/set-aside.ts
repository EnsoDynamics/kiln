// The set-aside file (Kiln Home Status and Navigation AC-ASIDE-03; technical design "Set Aside" and
// "Data Models"): one file in the state root, keyed by the repository's main checkout and the
// line's start path, so every home screen on the computer that lists the work agrees and nothing
// is written into a repository. Written atomically under an exclusive lock file.

import { statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensurePrivateDirectory, readJson, writeJsonAtomically } from "../state/state-files.js";

export const SET_ASIDE_SCHEMA = 1;

export interface SetAsideFile {
  schemaVersion: number;
  repositories: Record<string, Record<string, { at: string }>>;
}

/** What the home reads: the entries, or why the file can't be used. */
export type SetAsideRead = { ok: true; file: SetAsideFile } | { ok: false; problem: string };

export const setAsidePath = (root: string) => join(root, "home-set-aside.json");

/**
 * Reads the file. One written by a newer Kiln is refused, and nothing is written to it.
 *
 *   readSetAside(root)  // { ok: true, file: { schemaVersion: 1, repositories: {} } }
 */
export function readSetAside(root: string): SetAsideRead {
  let file: SetAsideFile | undefined;
  try { file = readJson<SetAsideFile>(setAsidePath(root)); }
  catch (error) { return { ok: false, problem: `Kiln couldn't read ${setAsidePath(root)}: ${(error as Error).message}` }; }
  if (!file) return { ok: true, file: { schemaVersion: SET_ASIDE_SCHEMA, repositories: {} } };
  if (typeof file.schemaVersion !== "number" || typeof file.repositories !== "object" || file.repositories === null) return { ok: false, problem: `${setAsidePath(root)} isn't a set-aside file Kiln can read.` };
  if (file.schemaVersion > SET_ASIDE_SCHEMA) return { ok: false, problem: `${setAsidePath(root)} was written by a newer Kiln. Update Kiln to set work aside or put it back.` };
  return { ok: true, file };
}

/** Whether a line is set aside. */
export const isSetAside = (file: SetAsideFile, checkout: string, path: string) => !!file.repositories[checkout]?.[path];
/** When a line was set aside, if it is. */
export const setAsideAt = (file: SetAsideFile, checkout: string, path: string): string | undefined => file.repositories[checkout]?.[path]?.at;

/** The file's modification time, for the home's fingerprint: a change made by another home screen or a command shows. */
export function setAsideStamp(root: string): string {
  try { return String(statSync(setAsidePath(root)).mtimeMs); } catch { return "-"; }
}

/**
 * Changes the file under its lock: adds or removes lines. Removing one that isn't there, or adding
 * one that is, changes nothing.
 *
 *   await changeSetAside(root, { add: [{ checkout, path }] })
 */
export async function changeSetAside(root: string, change: { add?: { checkout: string; path: string }[]; remove?: { checkout: string; path: string }[] }, now = () => new Date()): Promise<SetAsideRead> {
  return withLock(root, () => {
    const read = readSetAside(root);
    if (!read.ok) return read;
    const file = read.file;
    let changed = false;
    for (const one of change.add ?? []) {
      if (isSetAside(file, one.checkout, one.path)) continue;
      (file.repositories[one.checkout] ??= {})[one.path] = { at: now().toISOString() };
      changed = true;
    }
    for (const one of change.remove ?? []) {
      if (!isSetAside(file, one.checkout, one.path)) continue;
      delete file.repositories[one.checkout]![one.path];
      if (!Object.keys(file.repositories[one.checkout]!).length) delete file.repositories[one.checkout];
      changed = true;
    }
    if (changed) writeJsonAtomically(setAsidePath(root), { ...file, schemaVersion: SET_ASIDE_SCHEMA });
    return { ok: true, file };
  });
}

const STALE_LOCK_MS = 30_000;

async function withLock<T>(root: string, work: () => T): Promise<T> {
  ensurePrivateDirectory(root);
  const lockPath = `${setAsidePath(root)}.lock`;
  const deadline = Date.now() + 10_000;
  for (;;) {
    try { writeFileSync(lockPath, String(process.pid), { flag: "wx", mode: 0o600 }); break; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try { if (Date.now() - statSync(lockPath).mtimeMs > STALE_LOCK_MS) unlinkSync(lockPath); } catch { /* Released in the meantime. */ }
      if (Date.now() > deadline) throw new Error(`Couldn't take ${lockPath}; another Kiln is holding it.`, { cause: error });
      await new Promise(done => setTimeout(done, 50));
    }
  }
  try { return work(); }
  finally { try { unlinkSync(lockPath); } catch { /* Already gone. */ } }
}
