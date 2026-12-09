// Which whole-PRD audits still cover a line's work (Kiln Home Next Step AC-PATH-09, AC-READ-02;
// technical design, "Phase membership and audit decisions"). After the last phase of a phase plan
// come the delivery audit, then the test audit. A PRD built whole in one session schedules
// neither. A started run's record decides for its own work; work built by hand is read from the
// repository: the newest scoped whole-PRD delivery verdict, whether anything the build owns
// changed after it, and the test audit's Status line.
//
//   auditsSettled({ delivery: { status: "done" }, test: { status: "skipped", reason: TURNED_OFF } })  // true
//   auditsSettled({ delivery: { status: "done" }, test: { status: "to_come" } })                      // false

import { runGit, type GitContext } from "../engine/git-reads.js";
import { auditKey, latestTestContinues } from "../audit/workflow.js";
import { kindClosed, limitOf, limitsInForce, type LoopKind } from "../state/audit-loops.js";
import type { PlannedPhase } from "../plan/phase-plan.js";
import type { PrdRecord } from "../state/records.js";

export type AuditStatus = "done" | "to_come" | "skipped";
export interface AuditStep { status: AuditStatus; reason?: string }
/** The two whole-PRD audits, in the order the method runs them. */
export interface AuditSteps { delivery: AuditStep; test: AuditStep }

/** A Skipped step's tip, by why it is skipped (TRACK-002). */
export const METHOD_SKIPS = "The method doesn't run it for this PRD.";
export const TURNED_OFF = "Turned off in this PRD's settings.";

const toCome: AuditStep = { status: "to_come" };
const done: AuditStep = { status: "done" };

/** Whether no audit is left to run: each is done or skipped. */
export const auditsSettled = (steps: AuditSteps): boolean => steps.delivery.status !== "to_come" && steps.test.status !== "to_come";

/** A PRD built whole in one session: the method schedules neither audit, and only the merge follows the build. */
export function wholeBuildAudits(): AuditSteps {
  return { delivery: { status: "skipped", reason: METHOD_SKIPS }, test: { status: "skipped", reason: METHOD_SKIPS } };
}

/**
 * A started run's audits, as its record says (AC-PATH-09, first row of the table). An audit whose
 * loop limit in force is 0 is turned off. Once the run delivered, both stay done, a fix pushed after
 * delivery included (READ-002), until an eligible phase the run never planned or built appears. While
 * the run is under way, an audit is done when the run settled one after every phase it built and will
 * not allocate another, or when its loops ran out (AC-LAST-03); a test audit whose saved test work is
 * still to be worked through is not done.
 */
export function runAudits(record: PrdRecord, stateDirectory: string, leaves: readonly PlannedPhase[]): AuditSteps {
  const limits = limitsInForce(record);
  const off = (kind: LoopKind) => limitOf(limits, kind) === 0;
  const planned = new Set((record.plan ?? []).map(phase => phase.id));
  // A phase that isn't built, or one the run neither planned nor built, reopens the audits (a phase added after delivery).
  // A record that saved no plan can't tell an added phase apart.
  const reopened = leaves.some(leaf => !leaf.closed || planned.size > 0 && !planned.has(leaf.id) && !record.phases[leaf.id]?.doneAt);
  const settledAt = (kind: "delivery_audit" | "test_audit") => (record.completionAudits?.activities ?? []).filter(one => one.kind === kind).map(one => record.phases[auditKey(one)]?.doneAt).filter((at): at is string => !!at).sort().at(-1);
  // A phase finished after an audit settled is work that audit didn't cover, such as a completion phase it added.
  const builtSince = (at: string) => leaves.some(leaf => { const doneAt = record.phases[leaf.id]?.doneAt; return !!doneAt && doneAt > at; });

  const delivered = !!record.completedAt && !reopened;
  const deliveryAt = settledAt("delivery_audit");
  const deliveryDone = delivered || !reopened && (kindClosed(record, "delivery") || !!deliveryAt && !builtSince(deliveryAt));
  const delivery: AuditStep = off("delivery") ? { status: "skipped", reason: TURNED_OFF } : deliveryDone ? done : toCome;

  let test: AuditStep;
  if (off("test")) test = { status: "skipped", reason: TURNED_OFF };
  else if (delivered) test = done;
  else {
    const testAt = settledAt("test_audit");
    // A test audit counts only after the delivery audit it follows, unless that one is turned off.
    const follows = !!testAt && (delivery.status === "skipped" || !deliveryAt || testAt > deliveryAt);
    const settled = delivery.status !== "to_come" && !reopened && (kindClosed(record, "test") || follows && !builtSince(testAt!));
    test = settled && !continues(record, stateDirectory) ? done : toCome;
  }
  return { delivery, test };
}

/** Whether the latest settled test audit's test work is still to be worked through; a result Kiln can't read leaves it outstanding. */
function continues(record: PrdRecord, stateDirectory: string): boolean {
  try { return latestTestContinues({ record, stateDirectory }); }
  catch { return true; }
}

interface Commit { sha: string; subject: string; files: string[] }

/** A test file: its edits never make a clean delivery audit stale. */
const isTestPath = (path: string) => /(^|\/)(tests?|__tests__|spec|test-support)\//.test(path) || /\.(test|spec|integration\.test)\.[^/]+$/.test(path) || /(^|\/)test_[^/]+$|_test\.[^/]+$/.test(path);
const scopeOf = (subject: string) => subject.match(/^\w+\(([^)]+)\)!?:/)?.[1];
const DELIVERY_VERDICT = /delivery audit complete \(whole PRD\)/i;
/** A whole-PRD verdict that found gaps counts the criteria incomplete and names the completion phases it added. */
const VERDICT_GAPS = /\bincomplete\b|\badded\b/i;
const AUDIT_RECORD = /delivery audit complete|test audit/i;

async function commitsIn(git: GitContext, cwd: string, range: string[]): Promise<Commit[] | undefined> {
  const result = await runGit(git, cwd, ["--literal-pathspecs", "log", "--topo-order", "--no-renames", "--format=%x00%H%x09%s", "--name-only", ...range]);
  if (result.exitCode !== 0) return undefined;
  return result.stdout.split("\0").filter(Boolean).map(chunk => {
    const [head, ...files] = chunk.split("\n");
    const [sha, ...subject] = head!.split("\t");
    return { sha: sha!, subject: subject.join("\t"), files: files.map(file => file.trim()).filter(Boolean) };
  });
}

/**
 * Work built by hand: its audits as the repository at `tip` shows them (AC-PATH-09, second row of the
 * table). The delivery audit is done when the newest delivery verdict for the whole PRD, under the
 * scope this PRD's commits use, found no gap, every phase was closed at it, no phase was added since,
 * and nothing the build owns changed after it: its PRD folder's documents, or a file its commits
 * changed, apart from test files and audit records. The test audit is done when the delivery audit is,
 * and `test-audit.md` was last written after that verdict with a Status line that reads Done. History
 * Kiln can't read leaves both to come.
 *
 * Commits the shared branch holds (`shared`, its tips) are other work brought in by a merge, never this
 * build's, so they neither make a verdict stale nor stand as this PRD's verdict.
 *
 * `leavesAt` reads the plan at a commit: whether it is phased, and its eligible leaves.
 */
export async function handRunAudits(input: { git: GitContext; cwd: string; tip: string; directory: string; shared: readonly string[]; leaves: readonly PlannedPhase[]; leavesAt: (commit: string) => Promise<{ phased: boolean; leaves: readonly PlannedPhase[] }>; testAudit: string }): Promise<AuditSteps> {
  const { git, cwd, tip, directory } = input;
  const unknown = { delivery: toCome, test: toCome };
  const inFolder = (file: string) => file.startsWith(`${directory}/`);
  const auditFile = `${directory}/test-audit.md`;
  // Since the commit that brought the PRD in: its scope and its build's files are read from there.
  const prdFile = `${directory}/${directory.split("/").at(-1)}-prd.md`;
  // Followed through a rename of the PRD file: its oldest commit is the one that brought it in.
  const introduced = (await runGit(git, cwd, ["--literal-pathspecs", "log", "--follow", "--format=%H", tip, "--", prdFile])).stdout.trim().split("\n").filter(Boolean).at(-1);
  if (!introduced) return unknown;
  const parent = (await runGit(git, cwd, ["rev-parse", "--verify", "--quiet", `${introduced}^`])).stdout.trim();
  const history = await commitsIn(git, cwd, parent ? [tip, `^${parent}`] : [tip]);
  if (!history) return unknown;
  const scopes = new Set(history.filter(commit => commit.files.some(inFolder)).map(commit => scopeOf(commit.subject)).filter((one): one is string => !!one));
  const scoped = (commit: Commit) => scopes.has(scopeOf(commit.subject) ?? "");
  const notShared = input.shared.map(one => `^${one}`);
  const own = await commitsIn(git, cwd, [tip, ...notShared, ...(parent ? [`^${parent}`] : [])]);
  if (!own) return unknown;
  const verdict = own.find(commit => scoped(commit) && DELIVERY_VERDICT.test(commit.subject));
  if (!verdict) return unknown;

  const atVerdict = await input.leavesAt(verdict.sha);
  const ids = new Set(atVerdict.leaves.map(leaf => leaf.id));
  const clean = !VERDICT_GAPS.test(verdict.subject) && atVerdict.phased && atVerdict.leaves.every(leaf => leaf.closed) && input.leaves.every(leaf => ids.has(leaf.id));
  if (!clean) return unknown;

  // What the build owns: the files changed by the commits that changed its PRD folder, as a phase's build commits its closure with its code.
  const owned = new Set(history.filter(commit => commit.files.some(inFolder)).flatMap(commit => commit.files).filter(file => !inFolder(file) && !isTestPath(file)));
  const after = await commitsIn(git, cwd, [tip, `^${verdict.sha}`, ...notShared]);
  if (!after) return unknown;
  // An audit's record commit may amend criteria in the PRD folder; one that also changes code is a fix like any other.
  const auditRecord = (commit: Commit) => scoped(commit) && AUDIT_RECORD.test(commit.subject) && commit.files.every(file => inFolder(file) || isTestPath(file));
  const changesBuild = (commit: Commit) => !auditRecord(commit) && commit.files.some(file => inFolder(file) ? file !== auditFile : owned.has(file) && !isTestPath(file));
  if (after.some(changesBuild)) return unknown;

  const testWritten = after.some(commit => commit.files.includes(auditFile) || scoped(commit) && /test audit/i.test(commit.subject));
  const testDone = testWritten && /^\*\*Status:\*\*\s*Done\b/m.test(input.testAudit);
  return { delivery: done, test: testDone ? done : toCome };
}
