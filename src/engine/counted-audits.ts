// Audits run by hand that Start, or Continue on a finished run, counts as done (Kiln Pick Up Work
// Built by Hand AC-HAND-01; technical design, "Counting Audits Run by Hand"). `handRunAt` reads which
// ones cover the work at a commit, `captureCountedAudits` stores each one's result and the committed
// work it covers, and `addCountedAudits` puts them on the record, in the caller's one save.

import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import { captureSnapshot } from "../audit/snapshots.js";
import { AuditStore } from "../audit/storage.js";
import type { AuditActivity, AuditKind, CountedAuditResult } from "../audit/contracts.js";
import { auditKey, observeActivity } from "../audit/workflow.js";
import { handRunStanding, repositoriesElsewhere, type AlsoTip, type HandRunStanding } from "../home/hand-run-standing.js";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import { filesAt, leavesAt, showAt } from "../requirements/commit-reads.js";
import { limitOf, type AuditLoopSettings } from "../state/audit-loops.js";
import { writtenDirectory } from "../requirements/run-path.js";
import type { PrdRecord, RepositoryEntry } from "../state/records.js";
import type { GitContext } from "./git-reads.js";

/** An audit counted from work done by hand, as the page, the terminal and `kiln status` name it. */
export interface CountedByHand { kind: AuditKind; commit: string; committedAt: string; subject: string }

/** The audits a reading found done, the delivery audit first. */
export function countedByHand(standing: HandRunStanding): CountedByHand[] {
  return [
    ...(standing.delivery.status === "done" ? [{ kind: "delivery_audit" as const, ...standing.delivery.verdict! }] : []),
    ...(standing.test.status === "done" ? [{ kind: "test_audit" as const, ...standing.test.recordedBy! }] : []),
  ];
}

/** Those the loop limits leave on: an audit whose limit is 0 is skipped, never counted (AC-ZERO-02). */
export function countedWithin<One extends { kind: AuditKind }>(counted: readonly One[], limits: AuditLoopSettings): One[] {
  return counted.filter(one => limitOf(limits, one.kind === "delivery_audit" ? "delivery" : "test") > 0);
}

/**
 * The audits run by hand that cover the work committed at `tip`, in the order they ran. `shared` is
 * asked for only when every phase is closed there, since nothing counts otherwise.
 *
 *   await handRunAt({ git, cwd, tip, directory, branch: "feature/return-labels", own: { name: "product", address: "acme/product" },
 *     shared: async () => [baseTip], alsoTips: [] })
 *   // [{ kind: "delivery_audit", commit: "4c1e…", committedAt: "2026-12-10T…", subject: "docs(return-labels): delivery audit complete (whole PRD)" }]
 */
export async function handRunAt(input: { git: GitContext; cwd: string; tip: string; directory: string; branch: string; own: { name: string; address?: string }; shared: () => Promise<readonly string[]>; alsoTips: readonly AlsoTip[] }): Promise<CountedByHand[]> {
  const { git, cwd, tip, directory } = input;
  const at = await leavesAt(git, cwd, tip, directory);
  if (!at.phased || !at.leaves.every(leaf => leaf.closed)) return [];
  const names = (await filesAt(git, cwd, tip, directory)).filter(file => posix.dirname(file) === directory).map(file => posix.basename(file)).filter(isPhaseFileName);
  const plan = readPhasePlan(await Promise.all(names.map(async fileName => ({ fileName, markdown: await showAt(git, cwd, tip, `${directory}/${fileName}`) }))));
  return countedByHand(await handRunStanding({ git, cwd, tip, directory, sharedTips: await input.shared(), branch: input.branch,
    alsoRepositories: repositoriesElsewhere(plan.phases, input.own), alsoTips: input.alsoTips }));
}

/** An audit about to be counted: its activity, with its result and snapshot already stored. */
export type CapturedAudit = Omit<AuditActivity, "sequence">;

/**
 * Stores each counted audit's result and the work it covers: what is committed in each repository at
 * the commit given, never an uncommitted file. The record isn't changed.
 */
export async function captureCountedAudits(input: { record: PrdRecord; stateDirectory: string; git: GitContext; counted: readonly CountedByHand[]; commitOf: (repository: RepositoryEntry) => string; readAtTip: string; at: string; label?: (name: string) => string }): Promise<CapturedAudit[]> {
  const { record, at } = input;
  const store = new AuditStore(input.stateDirectory);
  const captured: CapturedAudit[] = [];
  for (const { kind, ...commit } of input.counted) {
    const activityId = randomUUID();
    const activity: CapturedAudit = { activityId, kind, round: 1, continuationIndex: 1, createdAt: at, sessionIds: [], reportPath: `${writtenDirectory(record)}/kiln-audit-${activityId}.json`, snapshots: [], attempts: [] };
    const snapshotRef = store.put(await captureSnapshot({ record, activity: { ...activity, sequence: captured.length + 1 }, git: input.git, now: at, commitOf: input.commitOf, ...(input.label ? { label: input.label } : {}) }));
    const result: CountedAuditResult = { kind: "counted_by_hand", activityId, ...commit, snapshotRef, readAtTip: input.readAtTip, at };
    captured.push({ ...activity, snapshots: [snapshotRef], countedResult: store.put(result) });
  }
  return captured;
}

/** Puts captured audits on the record as done. No loop is counted: Kiln ran none. The caller saves. */
export function addCountedAudits(record: PrdRecord, stateDirectory: string, captured: readonly CapturedAudit[]): void {
  if (!captured.length) return;
  const state = record.completionAudits!;
  for (const audit of captured) {
    const key = auditKey(audit);
    const { sequence } = observeActivity(record, stateDirectory, key, audit.kind, audit.createdAt, audit.activityId);
    state.activities.push({ ...audit, sequence });
    record.phases[key] = { sessionIds: [], finishedByPerson: false, repositories: {}, doneAt: audit.createdAt };
  }
  state.revision++;
}
