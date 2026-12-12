// The assigned work as commits hold it (Kiln Pick Up Work Built by Hand, "The counted audit's
// snapshot"): an audit counted from work done by hand covers committed work only, so both sides of
// its currentness read a commit's files, never the worktree's.

import { createHash } from "node:crypto";
import { posix } from "node:path";
import { spawnDetached } from "../platform/helper-process.js";
import type { GitContext } from "../engine/git-reads.js";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import type { PlanRead } from "../engine/plan-reading.js";
import type { RepositoryEntry } from "../state/records.js";
import { AuditRefusal } from "./contracts.js";
import { gitText } from "./snapshots.js";

/** Each blob's SHA-256, kept by its Git identity: a blob never changes. */
const digests = new Map<string, string>();

/** The SHA-256 of each blob's bytes, read in one `git cat-file --batch`. */
async function digestsOf(git: GitContext, repo: RepositoryEntry, blobs: string[], label: string): Promise<(blob: string) => string> {
  const missing = [...new Set(blobs)].filter(blob => !digests.has(blob));
  if (missing.length) {
    if (digests.size > 200_000) digests.clear();
    const refused = (reason: string) => new AuditRefusal("evidence_unavailable", `${label}: ${reason}`, 503);
    await new Promise<void>((resolve, reject) => {
      const child = spawnDetached(git.git, ["cat-file", "--batch"], { cwd: repo.worktreePath, env: git.env, stdin: "pipe" });
      const stop = () => { child.kill("SIGKILL"); };
      git.signal?.addEventListener("abort", stop, { once: true });
      let held: Buffer = Buffer.alloc(0);
      let current: { blob: string; left: number; hash: ReturnType<typeof createHash> } | undefined;
      let problem: string | undefined;
      let count = 0;
      const take = (chunk: Buffer) => {
        let rest = held.length ? Buffer.concat([held, chunk]) : chunk;
        held = Buffer.alloc(0);
        while (rest.length && !problem) {
          if (!current) {
            const end = rest.indexOf(10);
            if (end < 0) { held = rest; return; }
            const [blob, type, size] = rest.subarray(0, end).toString("utf8").split(" ");
            if (type !== "blob") { problem = `Git could not read ${blob}.`; stop(); return; }
            current = { blob: blob!, left: Number(size), hash: createHash("sha256") };
            rest = rest.subarray(end + 1);
          }
          const body = rest.subarray(0, current.left);
          current.hash.update(body); current.left -= body.length; rest = rest.subarray(body.length);
          // Each object ends with a newline of its own.
          if (current.left > 0 || !rest.length) return;
          rest = rest.subarray(1);
          digests.set(current.blob, current.hash.digest("hex")); current = undefined; count += 1;
        }
      };
      child.stdout!.on("data", take);
      child.stderr!.resume();
      child.stdin!.on("error", () => undefined);
      child.on("error", error => reject(refused(error.message)));
      child.on("close", code => {
        git.signal?.removeEventListener("abort", stop);
        if (problem || code !== 0 || count !== missing.length) reject(refused(problem ?? "Git file read failed")); else resolve();
      });
      child.stdin!.end(missing.map(blob => `${blob}\n`).join(""));
    });
  }
  return blob => digests.get(blob)!;
}

export interface CommittedFile { blob: string; digest: string; mode: string }
/** Every file a commit holds, with the digest its bytes have. */
export async function committedFiles(git: GitContext, repo: RepositoryEntry, commit: string, label: string): Promise<Map<string, CommittedFile>> {
  const rows = (await gitText(git, repo, ["ls-tree", "-r", "-z", "--full-tree", commit], label)).split("\0").filter(Boolean).map(row => {
    const [meta, path] = [row.slice(0, row.indexOf("\t")), row.slice(row.indexOf("\t") + 1)];
    const [mode, , blob] = meta.split(" ");
    if (mode === "160000") throw new AuditRefusal("missing_evidence", `Submodule content needs an assigned repository: ${label}/${path}`);
    return { path, mode: mode!, blob: blob! };
  });
  const digest = await digestsOf(git, repo, rows.map(row => row.blob), label);
  return new Map(rows.map(({ path, mode, blob }) => [path, { blob, digest: digest(blob), mode }]));
}

/** The phase plan a commit holds, judged as `readPlanAt` judges a worktree's. */
export async function committedPlan(git: GitContext, repo: RepositoryEntry, commit: string, directory: string, paths: Iterable<string>, label: string): Promise<PlanRead> {
  const files = [...paths].filter(path => posix.dirname(path) === directory && isPhaseFileName(posix.basename(path)));
  if (!files.length) return { ok: false, problem: `No phase documents in ${directory} at ${commit.slice(0, 7)}` };
  const plan = readPhasePlan(await Promise.all(files.map(async path => ({ fileName: posix.basename(path), markdown: await gitText(git, repo, ["show", `${commit}:${path}`], label) }))));
  return plan.problems.length ? { ok: false, problem: plan.problems.join(" ") } : { ok: true, plan };
}
