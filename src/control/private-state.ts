import { validPrdDirectory } from "../requirements/git.js";
import { sourcePath } from "../requirements/source.js";
import { startPath } from "../requirements/run-path.js";
/** Read-only owner-controlled state access. Never invokes migration-writing readers. */
import { lstatSync, openSync, closeSync, readSync, fstatSync, readdirSync, opendirSync, realpathSync, existsSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep, basename } from "node:path";
import { migrateRecord, SCHEMA_VERSION, type PrdRecord } from "../state/records.js";
import { stateRoot } from "../state/state-files.js";
import { findExecutable } from "../platform/helper-process.js";
import { resolvePrdPath } from "../prd-location.js";
import { ControlFailure, errorFact, type ControlError } from "./result.js";

export function deadlineCheck(deadline: number): void {
  if (Date.now() > deadline) throw new ControlFailure("state_unavailable", "The saved-state read deadline expired; inventory may be incomplete.");
}
export function checkedPath(root: string, path: string): void {
  const part = relative(resolve(root), resolve(path));
  if (part === ".." || part.startsWith(`..${sep}`) || resolve(root, part) !== resolve(path)) throw new ControlFailure("ownership_mismatch", "State path escapes the Kiln context.", 3);
  let current = resolve(root);
  for (const segment of ["", ...part.split(sep).filter(Boolean)]) {
    if (segment) current = join(current, segment);
    const stat = lstatSync(current);
    if (stat.isSymbolicLink() || (process.getuid && stat.uid !== process.getuid()) || (process.platform !== "win32" && ((stat.mode & 0o022) !== 0 || (stat.mode & 0o400) === 0 || (stat.isDirectory() && (stat.mode & 0o100) === 0)))) {
      throw new ControlFailure("ownership_mismatch", "Kiln state must be readable, owner controlled and free of symlinks or shared write permissions.", 3);
    }
  }
}
/** One atomic record is a bounded allocation; aggregate history is disk-spooled. */
export const INSPECTION_RECORD_BYTES = 16 * 1024 * 1024;
export function privateBytes(root: string, path: string, deadline = Date.now() + 5000): Buffer {
  deadlineCheck(deadline); checkedPath(root, path);
  if (!lstatSync(path).isFile()) throw new ControlFailure("state_unavailable", "Saved inspection metadata is not a regular file.");
  const fd = openSync(path, "r");
  try {
    const size = fstatSync(fd).size;
    if (size > INSPECTION_RECORD_BYTES) throw new ControlFailure("state_unavailable", "A saved inspection record exceeds the 16 MiB read-memory budget; the result is incomplete.");
    const bytes = Buffer.allocUnsafe(size); let n = 0;
    while (n < size) { deadlineCheck(deadline); const count = readSync(fd, bytes, n, Math.min(65536, size - n), n); if (!count) throw new ControlFailure("state_unavailable", "Saved state changed during the read."); n += count; }
    deadlineCheck(deadline); return bytes;
  } finally { closeSync(fd); }
}
export function privateJson<T>(root: string, path: string, deadline = Date.now() + 5000): T {
  const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(privateBytes(root, path, deadline))) as T;
  deadlineCheck(deadline); return parsed;
}
export function privateNames(root: string, path: string): string[] {
  checkedPath(root, path);
  return readdirSync(path).sort();
}
/** Classify entries while listing them. Temporary files can be renamed before a later stat. */
function privateDirectoryNames(root: string, path: string, deadline: number): string[] {
  checkedPath(root, path);
  const names = readdirSync(path, { withFileTypes: true })
    .filter(entry => entry.isDirectory() || entry.isSymbolicLink())
    .map(entry => entry.name).sort();
  deadlineCheck(deadline);
  return names;
}
/** History scans avoid allocating an entire directory before their first deadline check. */
export function* privateEntries(root: string, path: string, deadline: number): Generator<string> {
  deadlineCheck(deadline); checkedPath(root, path);
  const directory = opendirSync(path);
  try {
    for (;;) { deadlineCheck(deadline); const entry = directory.readSync(); if (!entry) break; yield entry.name; }
  } finally { directory.closeSync(); }
}
export interface SavedWork { root: string; directory: string; record: PrdRecord; canonical: string; observedAt: string }
export function readWork(root: string, directory: string): SavedWork {
  const raw = privateJson<PrdRecord>(root, join(directory, "prd.json"));
  if (!raw || !Number.isInteger(raw.schemaVersion) || raw.schemaVersion > SCHEMA_VERSION || raw.schemaVersion < 1) throw new ControlFailure("instance_incompatible", "Saved state has an unsupported schema; update Kiln.");
  if (!raw.executionId) {
    const evidence = privateJson<{ executionId: string }>(root, join(directory, "audit-migration.json"));
    if (!evidence.executionId) throw new ControlFailure("state_unavailable", "Saved execution identity is unavailable; run kiln run to upgrade under its exclusive lock.");
    raw.executionId = evidence.executionId;
  }
  if (!raw.repository || typeof raw.repository.mainCheckoutPath !== "string" || (!raw.origin && !validPrdDirectory(raw.prdDirectory) || raw.origin && !sourcePath(raw.origin.path) && !validPrdDirectory(raw.origin.path) || raw.prdDirectory !== undefined && !validPrdDirectory(raw.prdDirectory)) || typeof raw.token !== "string" || !/^[a-f0-9]{64}$/.test(raw.token)) throw new ControlFailure("state_unavailable", "Invalid saved PRD identity.");
  const record = migrateRecord(structuredClone(raw));
  if (!record.phases || !record.pause || !Array.isArray(record.repositories) || !Object.values(record.phases).every(f => Array.isArray(f.sessionIds))) throw new ControlFailure("state_unavailable", "Invalid saved phase inventory.");
  return { root, directory, record, canonical: resolve(record.repository.mainCheckoutPath, startPath(record)), observedAt: statSync(join(directory, "prd.json")).mtime.toISOString() };
}
/** `unreadableKeys` names saved folders that could not be read; `scanPartial` means some folders were never listed at all. */
export interface WorkScan { work: SavedWork[]; errors: ControlError[]; unreadableKeys: string[]; scanPartial: boolean }
export function enumerateWork(env: NodeJS.ProcessEnv, deadline = Date.now() + 5000): WorkScan {
  const root = stateRoot(env); const work: SavedWork[] = []; const errors: ControlError[] = []; const unreadableKeys: string[] = []; let scanPartial = false;
  try {
    try { lstatSync(root); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { work, errors, unreadableKeys, scanPartial };
      throw error;
    }
    for (const repository of privateDirectoryNames(root, root, deadline)) {
      deadlineCheck(deadline);
      // The home screens' folders and the plan reads' sessions hold no run (Kiln Requirements Stages, "Data Models").
      if (repository === "home" || repository === "requirements-plan") continue;
      const repo = join(root, repository);
      try {
        for (const name of privateDirectoryNames(root, repo, deadline)) {
          deadlineCheck(deadline);
          const directory = join(repo, name);
          try {
            // A folder holding nothing never saved any work; the ownership checks still apply to it.
            if (!privateNames(root, directory).length) continue;
            work.push(readWork(root, directory));
          } catch (e) {
            unreadableKeys.push(name);
            errors.push(errorFact(e instanceof ControlFailure ? e.code : "state_unavailable", `Cannot inspect saved work ${repository}/${name}.`));
          }
        }
      } catch { scanPartial = true; errors.push(errorFact("state_unavailable", `Cannot enumerate saved repository ${repository}.`)); }
    }
  } catch { scanPartial = true; errors.push(errorFact("state_unavailable", "Cannot enumerate the Kiln state root within its read deadline.")); }
  return { work, errors, unreadableKeys, scanPartial };
}
/**
 * The saved-folder key a PRD path would have, whichever checkout it is in, or undefined for a
 * path that cannot be a PRD. Every stored path and alias ends in its repository-relative PRD directory.
 *
 *   savedKeyFor("/any/docs/prds/returns/returns-prd.md")  // "docs--prds--returns"
 *   savedKeyFor("/any/notes/todo.md")                     // undefined
 */
function savedKeyFor(target: string): string | undefined {
  const directory = basename(target) === `${basename(dirname(target))}-prd.md` ? dirname(target) : target;
  const kind = basename(dirname(directory));
  if (basename(dirname(dirname(directory))) !== "docs" || (kind !== "prds" && kind !== "changes")) return undefined;
  return `docs--${kind}--${basename(directory)}`;
}
function normalizedRetained(path: string): string {
  let ancestor = resolve(path); const suffix: string[] = [];
  while (!existsSync(ancestor)) {
    const parent = dirname(ancestor); if (parent === ancestor) break;
    suffix.unshift(basename(ancestor)); ancestor = parent;
  }
  return resolve(realpathSync(ancestor), ...suffix);
}
export async function targetWork(input: string, cwd: string, env: NodeJS.ProcessEnv, deadline = Date.now() + 5000): Promise<SavedWork> {
  let target = normalizedRetained(resolve(cwd, input));
  const git = findExecutable("git", env);
  if (git && existsSync(target)) {
    const resolution = await resolvePrdPath(target, cwd, git, env, { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())), timeoutMs: Math.max(1, deadline - Date.now()) });
    deadlineCheck(deadline);
    if ("location" in resolution) target = resolve(resolution.location.mainCheckoutPath, resolution.location.prdDirectoryFromRoot);
  }
  const found = enumerateWork(env, deadline);
  const unresolvedKeys = [...found.unreadableKeys];
  const matching = found.work.filter(w => {
    const written = w.record.prdDirectory && resolve(w.record.repository.mainCheckoutPath, w.record.prdDirectory);
    if (written && (target === written || target === join(written, `${basename(written)}-prd.md`))) return true;
    if (target === w.canonical || target === join(w.canonical, `${basename(w.canonical)}-prd.md`)) return true;
    try { return retainedAliases(w).includes(target); }
    catch { unresolvedKeys.push(basename(w.directory)); return false; }
  });
  if (matching.length > 1) throw new ControlFailure("ambiguous_target", "More than one saved execution matches the exact PRD path.", 2);
  if (!matching.length) {
    // An unreadable record only stands in the way of a path it could be.
    const key = savedKeyFor(target);
    if (found.scanPartial || key !== undefined && unresolvedKeys.includes(key)) throw new ControlFailure("state_unavailable", "Some saved records could not be read; the target cannot be resolved completely.");
    throw new ControlFailure("target_not_found", "No saved work matches this PRD file or directory. Use kiln status --json.", 2);
  }
  return matching[0]!;
}
export const safeSelector = (s: string): boolean => /^[a-zA-Z0-9_.-]{1,200}$/.test(s) && s !== "." && s !== "..";

export interface AliasRecord { version: 1; execution_id: string; canonical: string; aliases: { path: string; provenance: "git_resolved_at_controller_start" }[] }
export function retainedAliases(work: SavedWork): string[] {
  const path = join(work.directory, "inspection-aliases.json");
  if (!existsSync(path)) return [];
  const saved = privateJson<AliasRecord>(work.root, path);
  // A crash may leave the preceding controller's path aliases after durable activation.
  // They resolve this same PRD only; they confer no session or command authority.
  const rotated = work.record.continuation?.acceptances.some(row => row.id === work.record.continuation!.currentAcceptanceId && row.state === "active" && row.completedExecutionId === saved.execution_id && row.newExecutionId === work.record.executionId)
    // ...or by a base-branch start from the Folder missing page (missing worktree recovery, "Data Models").
    || work.record.folderSetupStart?.fromExecutionId === saved.execution_id;
  if (saved.version !== 1 || saved.execution_id !== work.record.executionId && !rotated || saved.canonical !== work.canonical || !Array.isArray(saved.aliases) || !saved.aliases.every(a => a.provenance === "git_resolved_at_controller_start" && typeof a.path === "string" && resolve(a.path) === a.path)) throw new ControlFailure("state_unavailable", "Saved PRD alias provenance is unavailable.");
  return saved.aliases.flatMap(a => [a.path, join(a.path, `${basename(a.path)}-prd.md`)]);
}
