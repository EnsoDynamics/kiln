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
import { auditKey, effectiveAudit, hasEffectiveResult, latestTestContinues } from "../audit/workflow.js";
import type { AuditActivity } from "../audit/contracts.js";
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

/** Whether an audit's checked work still covers the work, as `auditCurrentness` answers for the run (`auditNext`). */
export type AuditCurrentness = (activity: AuditActivity) => Promise<{ deliveryCurrent: boolean; testsCurrent: boolean }>;
/** Whether nothing changed between each audit's acceptance and the next one's start, as `untouchedBetweenAudits` answers for the run. */
export type AuditsUntouched = (chain: AuditActivity[]) => boolean;

/**
 * A started run's audits, as its record says (AC-PATH-09, first row of the table), routed as the
 * run's own `auditNext` routes them. An audit whose loop limit in force is 0 is turned off. Once the
 * run delivered, both stay done, a fix pushed after delivery included (READ-002), until an eligible
 * phase the run never planned or built appears. While the run is under way, an audit is done when the
 * run will not run it again: it settled after every phase the run built with a result that sends the
 * run on, and still covers the work, or its loops ran out with the last one settled (AC-LAST-03). A
 * loop still under way is not done, a test audit that changed the implementation sends the run back
 * to the delivery audit, and a test audit whose saved test work is still to be worked through is not
 * done. `current` answers whether a settled audit's checked work still covers the work; an audit
 * settled before Kiln kept results has none to check, and is read from its record alone.
 */
export async function runAudits(record: PrdRecord, stateDirectory: string, leaves: readonly PlannedPhase[], current?: AuditCurrentness, untouched?: AuditsUntouched): Promise<AuditSteps> {
  const limits = limitsInForce(record);
  const off = (kind: LoopKind) => limitOf(limits, kind) === 0;
  const planned = new Set((record.plan ?? []).map(phase => phase.id));
  // A phase that isn't built, or one the run neither planned nor built, reopens the audits (a phase added after delivery).
  // A record that saved no plan can't tell an added phase apart.
  const reopened = leaves.some(leaf => !leaf.closed || planned.size > 0 && !planned.has(leaf.id) && !record.phases[leaf.id]?.doneAt);
  const skipped = (kind: LoopKind, step: AuditStep): AuditStep => off(kind) ? { status: "skipped", reason: TURNED_OFF } : step;
  const answer = (delivery: AuditStep, test: AuditStep): AuditSteps => ({ delivery: skipped("delivery", delivery), test: skipped("test", test) });
  if (record.completedAt && !reopened) return answer(done, done);
  if (reopened) return answer(toCome, toCome);

  const activities = record.completionAudits?.activities ?? [];
  const settled = (activity: AuditActivity | undefined): activity is AuditActivity => !!activity && !!record.phases[auditKey(activity)]?.doneAt;
  // A kind is closed for good once its loops ran out and the last one settled: a loop still under way may yet send the run on (AC-LAST-03).
  const closed = (kind: LoopKind) => kindClosed(record, kind) && (off(kind) || settled(activities.findLast(one => one.kind === `${kind}_audit`)));
  // A phase finished after an audit settled is work that audit didn't cover, such as a completion phase it added.
  const builtSince = (activity: AuditActivity) => { const at = record.phases[auditKey(activity)]!.doneAt!; return leaves.some(leaf => { const doneAt = record.phases[leaf.id]?.doneAt; return !!doneAt && doneAt > at; }); };
  const result = (activity: AuditActivity) => { try { return effectiveAudit(stateDirectory, activity); } catch { return undefined; } };

  const delivery = activities.findLast(one => one.kind === "delivery_audit");
  const deliveryResult = settled(delivery) ? result(delivery) : undefined;
  const deliverySettled = settled(delivery) && !builtSince(delivery) && (!hasEffectiveResult(delivery) || deliveryResult?.outcome === "passed");
  const tests = activities.findLast(one => one.kind === "test_audit" && one.sequence > (delivery?.sequence ?? 0));
  const testResult = settled(tests) ? result(tests) : undefined;
  // A test audit that changed the implementation sends the run back to the delivery audit (AC-NEUTRAL-06).
  if (!closed("delivery") && testResult?.changedImplementation) return answer(toCome, toCome);
  if (!closed("delivery") && !deliverySettled) return answer(toCome, toCome);
  const check = (activity: AuditActivity) => current && hasEffectiveResult(activity) ? current(activity).catch(() => ({ deliveryCurrent: false, testsCurrent: false })) : Promise.resolve({ deliveryCurrent: true, testsCurrent: true });
  // The delivery audit's own work, unless a test audit after it vouches for it: one that says what it changed, with nothing changed between them.
  if (!closed("delivery") && settled(delivery)) {
    const vouched = settled(tests) && testResult?.changedImplementation !== undefined && !!untouched?.([delivery, ...activities.filter(one => one.kind === "test_audit" && one.sequence > delivery.sequence && hasEffectiveResult(one))]);
    if (!vouched && !(await check(delivery)).deliveryCurrent) return answer(toCome, toCome);
  }
  // The run checks the latest settled audit's work against the work now: changed since, the audit no longer covers it.
  const checked = settled(tests) && !builtSince(tests) ? tests : !closed("delivery") ? delivery : undefined;
  const coverage = checked ? await check(checked) : { deliveryCurrent: true, testsCurrent: true };
  if (!closed("delivery") && !coverage.deliveryCurrent) return answer(toCome, toCome);

  const testDone = closed("test") ? !continues(record, stateDirectory)
    : settled(tests) && !builtSince(tests) && coverage.testsCurrent && (!hasEffectiveResult(tests) || testResult?.outcome === "passed") && !continues(record, stateDirectory);
  return answer(done, testDone ? done : toCome);
}

/** Whether the latest settled test audit's test work is still to be worked through; a result Kiln can't read leaves it outstanding. */
function continues(record: PrdRecord, stateDirectory: string): boolean {
  try { return latestTestContinues({ record, stateDirectory }); }
  catch { return true; }
}

/** The commit an audit run by hand was recorded in, with its date and subject as the page quotes them. */
export interface AuditCommit { commit: string; committedAt: string; subject: string }
interface Commit { sha: string; committedAt: string; subject: string; files: string[] }
const auditCommit = (one: Commit): AuditCommit => ({ commit: one.sha, committedAt: new Date(one.committedAt).toISOString(), subject: one.subject });

/** A test file: its edits never make a clean delivery audit stale. */
const isTestPath = (path: string) => /(^|\/)(tests?|__tests__|spec|test-support)\//.test(path) || /\.(test|spec|integration\.test)\.[^/]+$/.test(path) || /(^|\/)test_[^/]+$|_test\.[^/]+$/.test(path);
const scopeOf = (subject: string) => subject.match(/^\w+\(([^)]+)\)!?:/)?.[1];
const DELIVERY_VERDICT = /delivery audit complete \(whole PRD\)/i;
/** A whole-PRD verdict that found gaps counts the criteria incomplete and names the completion phases it added. */
const VERDICT_GAPS = /\bincomplete\b|\badded\b/i;
const AUDIT_RECORD = /delivery audit complete|test audit/i;

async function commitsIn(git: GitContext, cwd: string, range: string[]): Promise<Commit[] | undefined> {
  const result = await runGit(git, cwd, ["--literal-pathspecs", "log", "--topo-order", "--no-renames", "--format=%x00%H%x09%cI%x09%s", "--name-only", ...range]);
  if (result.exitCode !== 0) return undefined;
  return result.stdout.split("\0").filter(Boolean).map(chunk => {
    const [head, ...files] = chunk.split("\n");
    const [sha, committedAt, ...subject] = head!.split("\t");
    return { sha: sha!, committedAt: committedAt!, subject: subject.join("\t"), files: files.map(file => file.trim()).filter(Boolean) };
  });
}

/**
 * Work built by hand: its audits as the repository at `tip` shows them (AC-PATH-09, second row of the
 * table). The delivery audit is done when the newest delivery verdict for the whole PRD, under the
 * scope this PRD's commits use, found no gap, every phase was closed at it, no phase was added since,
 * and nothing changed after it on the build's own history: its PRD folder's documents or any other
 * file, a new one included, apart from test files, audit records, another PRD's documents and
 * Markdown notes outside the PRD's folder that the verdict's tree already held and the build's own commits up to the verdict never
 * changed.
 * The test audit is done when the delivery audit is,
 * and `test-audit.md` was last written after that verdict with a Status line that reads Done. History
 * Kiln can't read leaves both to come.
 *
 * Commits the shared branch holds (`shared`, its tips) are other work brought in by a merge, never this
 * build's, so they neither make a verdict stale nor stand as this PRD's verdict.
 *
 * `leavesAt` reads the plan at a commit: whether it is phased, and its eligible leaves.
 */
export async function handRunAudits(input: { git: GitContext; cwd: string; tip: string; directory: string; shared: readonly string[]; leaves: readonly PlannedPhase[]; leavesAt: (commit: string) => Promise<{ phased: boolean; leaves: readonly PlannedPhase[] }>; testAudit: string }): Promise<AuditSteps & { verdict?: AuditCommit; recordedBy?: AuditCommit }> {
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

  // Every commit after the verdict on the build's own history is this build's work: the shared branch's are excluded below.
  const after = await commitsIn(git, cwd, [tip, `^${verdict.sha}`, ...notShared]);
  if (!after) return unknown;
  // An audit's record commit may amend criteria in the PRD folder; one that also changes code is a fix like any other.
  const auditRecord = (commit: Commit) => scoped(commit) && AUDIT_RECORD.test(commit.subject) && commit.files.every(file => inFolder(file) || isTestPath(file));
  // Markdown the build's own commits changed up to the verdict is part of the build, such as a guide it requires or a skill's SKILL.md.
  const builtMarkdown = new Set(own.slice(own.indexOf(verdict)).flatMap(commit => commit.files.filter(file => /\.md$/i.test(file))));
  // Work no implementation owns stays out: another PRD's documents, and notes in Markdown outside the PRD's folder that the build
  // never changed, such as a changelog entry.
  const otherWork = (file: string) => /^docs\/(?:prds|changes)\/[^/]+\//.test(file) || /\.md$/i.test(file) && !builtMarkdown.has(file);
  // A Markdown file outside the folder that the verdict's tree lacks is new work since the audit, such as a skill's new reference.
  const notes = [...new Set(after.flatMap(commit => commit.files.filter(file => !inFolder(file) && otherWork(file) && /\.md$/i.test(file))))];
  const atVerdictTree = new Set(notes.length ? (await runGit(git, cwd, ["--literal-pathspecs", "ls-tree", "-r", "--name-only", verdict.sha, "--", ...notes])).stdout.split("\n").filter(Boolean) : []);
  for (const file of notes) if (!atVerdictTree.has(file) && !/^docs\/(?:prds|changes)\/[^/]+\//.test(file)) builtMarkdown.add(file);
  const changesBuild = (commit: Commit) => !auditRecord(commit) && commit.files.some(file => inFolder(file) ? file !== auditFile : !isTestPath(file) && !otherWork(file));
  if (after.some(changesBuild)) return unknown;

  // The commit that last wrote the test audit's record, or the scoped test-audit commit that reaffirmed it.
  const testRecorded = after.find(commit => commit.files.includes(auditFile)) ?? after.find(commit => scoped(commit) && /test audit/i.test(commit.subject));
  const testDone = !!testRecorded && /^\*\*Status:\*\*\s*Done\b/m.test(input.testAudit);
  return { delivery: done, test: testDone ? done : toCome, verdict: auditCommit(verdict), ...(testDone ? { recordedBy: auditCommit(testRecorded) } : {}) };
}

/**
 * Whether nothing changed in another repository a hand-run plan names since its delivery verdict (AC-PATH-09; technical design,
 * "Phase membership and audit decisions"): its checkout beside this one, its copy of the build's branch, and no commit there after
 * the verdict's time that its shared branch lacks and that changes a file other than a test. A SHA in the PRD's repository
 * establishes ancestry only there, so the verdict's time is the baseline; a checkout or branch Kiln can't find can't establish it,
 * and the audit stays outstanding. `tipOf` gives the branch's commit in a checkout, for a caller that read it; without it the
 * checkout's own refs are read.
 */
export async function unchangedElsewhere(input: { git: GitContext; checkouts: readonly (string | undefined)[]; branch: string | undefined; since: string; sharedOf: (cwd: string) => Promise<readonly string[]>; tipOf?: (cwd: string) => string | undefined }): Promise<boolean> {
  if (!input.checkouts.length) return true;
  if (!input.branch) return false;
  for (const cwd of input.checkouts) {
    if (!cwd) return false;
    const tip = input.tipOf ? input.tipOf(cwd) : (await runGit(input.git, cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${input.branch}^{commit}`])).stdout.trim()
      || (await runGit(input.git, cwd, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${input.branch}^{commit}`])).stdout.trim();
    if (!tip) return false;
    const changes = await commitsIn(input.git, cwd, [`--since=${input.since}`, tip, ...(await input.sharedOf(cwd)).map(one => `^${one}`)]);
    if (!changes || changes.some(commit => commit.files.some(file => !isTestPath(file)))) return false;
  }
  return true;
}
