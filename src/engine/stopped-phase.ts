// A stopped phase's facts (run restart technical design, "A Stopped Phase's Facts"): whether a
// conversation ever began, which session is the latest launch and which the latest conversation,
// the phase's work, why the latest launch never began a conversation, and whether the latest
// Claude conversation can be reopened.

import { claudeHistoryAvailability } from "../session/transcripts.js";
import { UNREAD_QUESTION } from "../session/session-question.js";
import { readOutputLines, runReportedInit } from "../session/claude-session.js";
import type { CheckResult, PhaseFacts, SessionRecord, SessionRun } from "../state/records.js";
import { CHECK_NAMES } from "./checks.js";
import { runGit, type GitContext } from "./git-reads.js";
import { fixCommandFor, type ReopenCheck } from "./reopen-check.js";
import { PLAN_CHECK } from "./waivers.js";

/** A run began a conversation: Claude's stream reported `init`; for Codex, a turn was accepted or its dispatch is ambiguous. */
export function runBegan(stateDirectory: string, session: SessionRecord, runIndex: number): boolean {
  const run = session.runs[runIndex];
  if (!run) return false;
  if (session.agentId === "cursor") return !!run.control?.submitted;
  // Antigravity CLI: its first prompt was written, after its model, effort and mode were confirmed.
  if (session.agentId === "antigravity") return !!run.antigravity?.promptedAt;
  if (session.agentId === "codex") return !!run.codex?.turnId || run.codex?.reconciliation === "ambiguous";
  return runReportedInit(stateDirectory, session, runIndex);
}

/** Some run of the session began a conversation. */
export function conversationBegan(stateDirectory: string, session: SessionRecord): boolean {
  // Claude's init sets the session's concrete model, so a session that has one began without reading its events.
  if (session.runs.length === 0) return false;
  if (session.agentId !== "codex" && session.agentId !== "antigravity" && session.initModel !== undefined) return true;
  return session.runs.some((_, index) => runBegan(stateDirectory, session, index));
}

/**
 * A run's result in the agent's own words. Cursor CLI's and Antigravity CLI's readers save why a run
 * failed as its result, which is Kiln's sentence and never something the agent said. Nor is Claude
 * Code's own text for a used-up limit or an API error: a run it gave up on ends with that text as a
 * result that is both a success and an error.
 *
 *   agentResult({ result: { subtype: "cursor_stop", isError: true, text: "Cursor ended the turn: an error" }, … })  // undefined
 */
export function agentResult(run: SessionRun | undefined): string | undefined {
  const { result } = run ?? {};
  if (!result?.text?.trim() || result.subtype === "cursor_stop" || result.subtype === "antigravity_stop") return undefined;
  if ((run!.limitRefusal || result.subtype === "success") && result.isError && !run!.codex && !run!.cursor && !run!.antigravity) return undefined;
  if (run!.antigravity && (result.isError && result.text === run!.antigravity.turnError || result.text === UNREAD_QUESTION)) return undefined;
  return result.text;
}

/**
 * A session's last recorded final message: the one the carry-on prompt carries and a stopped
 * phase's first card shows (run restart "A Stopped Phase's Facts", Case).
 *
 *   lastRecordedRun(session)?.result?.text  // "Blocked before any code."
 */
export function lastRecordedRun(session: SessionRecord): SessionRun | undefined {
  return session.runs.findLast(run => agentResult(run) !== undefined);
}

/** The session whose latest run started last; a record with no run is never the latest launch. */
export function latestLaunch(sessions: readonly SessionRecord[]): SessionRecord | undefined {
  let latest: SessionRecord | undefined;
  for (const session of sessions) {
    const started = session.runs.at(-1)?.startedAt;
    if (started === undefined) continue;
    if (!latest || started >= latest.runs.at(-1)!.startedAt) latest = session;
  }
  return latest;
}

/** The last session in the phase's list that began a conversation. */
export function latestConversation(stateDirectory: string, sessions: readonly SessionRecord[]): SessionRecord | undefined {
  return sessions.findLast(session => conversationBegan(stateDirectory, session));
}

/**
 * Whether a stop recorded on this work is a phase plan Kiln couldn't read, which is the whole run's
 * and not the work's own. One an earlier Kiln saved has no mark: a plan stop that asks about no
 * repository, on work no session ran for, is one.
 */
export function planReadStop({ stop, sessionIds }: Pick<PhaseFacts, "stop" | "sessionIds">): boolean {
  return !!stop && (!!stop.planRead || stop.kind === "plan" && !stop.repository && !stop.locate?.length && !sessionIds.length && stop.checks.every(check => check.name === PLAN_CHECK));
}

/** Whether a row is about the phase plan being read or the feature branch being current, which are the whole run's, whichever work met them. */
export const planOrBranchRow = (check: CheckResult): boolean => check.name === PLAN_CHECK || check.name === CHECK_NAMES.featureBranch;

/** Whether a failed row is the unread plan itself, or only repeats its problem because nothing else could be judged without it. */
const overThePlan = (problems: ReadonlySet<unknown>, check: CheckResult): boolean => planOrBranchRow(check) || check.facts.length > 0 && check.facts.every(fact => problems.has(fact));
/**
 * What a stop lacks beside a phase plan Kiln couldn't read or a feature branch that isn't current,
 * which no session of the work's knows of (Kiln Follow Your Run UI AC-STOP-02, AC-STOP-03).
 *
 *   failedBesidePlan([planCheck(unread), { name: "Everything committed", passed: false, … }])  // [the second]
 */
export function failedBesidePlan(checks: readonly CheckResult[]): CheckResult[] {
  const failed = checks.filter(check => !check.passed);
  const problems = new Set<unknown>(failed.filter(planOrBranchRow).flatMap(check => check.facts));
  return failed.filter(check => !overThePlan(problems, check));
}

export interface PhaseWork {
  /** `unmerged`: how many of a phase's commits, in a folder of its own, the feature branch doesn't have yet. */
  repositories: { name: string; commits: { sha: string; subject: string }[]; uncommittedFiles: number; unmerged?: number }[];
  builtNothing: boolean;
}
export type WorkRead = PhaseWork | { unknown: string };

export interface WorkRepository { name: string; /** What a failed read names it by (find repositories anywhere AC-FOLDER-02); absent: its name. */ label?: string; worktreePath: string; baseBranch: string; startCommit: string | undefined; /** The other phases' work, left out of this one's when the feature branch brought it in. */ others?: OtherPhaseWork[] }
/** `built`: the phase is done by its own work, so a branch that ends at its tip was only brought up to it. */
export interface OtherPhaseWork { tip: string; startCommit: string; built: boolean }

/**
 * Per set-up repository: the commits the feature branch's tip has that neither the phase's start
 * commit there nor the base's tip on origin has, and the worktree's uncommitted files. A read
 * that fails makes the work unknown, naming the read. `mergesInto`: the feature branch a phase in a
 * folder of its own merges back into, by which its commits still to merge are counted.
 *
 *   await readPhaseWork(git, [{ name: "harbor-ledger", worktreePath, baseBranch: "develop", startCommit }], "feature/x")
 *   // { repositories: [{ name: "harbor-ledger", commits: [], uncommittedFiles: 0 }], builtNothing: true }
 */
export async function readPhaseWork(git: GitContext, repositories: readonly WorkRepository[], branch: string, mergesInto?: string): Promise<WorkRead> {
  const readOne = async (entry: WorkRepository): Promise<PhaseWork["repositories"][number] | string> => {
    let commits: { sha: string; subject: string }[] = [];
    let unmerged = 0;
    // A repository with no start commit for the phase has no commits of the phase.
    if (entry.startCommit) {
      const base = `refs/remotes/origin/${entry.baseBranch}`;
      const hasBase = await runGit(git, entry.worktreePath, ["rev-parse", "--verify", "--quiet", `${base}^{commit}`]);
      const log = await runGit(git, entry.worktreePath, ["log", "--format=%H%x09%s", `refs/heads/${branch}`, `^${entry.startCommit}`, ...(hasBase.exitCode === 0 ? [`^${base}`] : []), "--"]);
      if (log.exitCode !== 0) return `Kiln couldn't read ${entry.label ?? entry.name}'s commits.`;
      commits = log.stdout.split(/\r?\n/).filter(line => line.includes("\t")).map(line => { const [sha, ...subject] = line.split("\t"); return { sha: sha!, subject: subject.join("\t") }; });
      // Another phase's own commits are the ones its branch was built by, never what it merged in, which can be this phase's.
      // They came into this branch only when it was built on that phase's tip: one that landed later was built on this phase's.
      const at = async (ref: string) => (await runGit(git, entry.worktreePath, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])).stdout.trim();
      let former: string[] | undefined;
      const formerTips = async () => former ??= [...new Set((await runGit(git, entry.worktreePath, ["reflog", "show", "--format=%H", `refs/heads/${branch}`, "--"])).stdout.split(/\r?\n/).filter(Boolean))];
      const here = commits.length && entry.others?.length ? await at(`refs/heads/${branch}`) : "";
      for (const other of commits.length ? entry.others ?? [] : []) {
        const tip = await at(other.tip);
        if (!tip || tip === here && !other.built || (await runGit(git, entry.worktreePath, ["merge-base", "--is-ancestor", tip, here])).exitCode !== 0) continue;
        // What this branch held before it took that phase in is this phase's, even where the other rebased onto it. Git's own log of the branch says so; without one there is only the ancestry.
        const before: string[] = [];
        for (const held of (await formerTips()).filter(one => one !== here)) if ((await runGit(git, entry.worktreePath, ["merge-base", "--is-ancestor", tip, held])).exitCode === 1) before.push(`^${held}`);
        const own = await runGit(git, entry.worktreePath, ["rev-list", "--first-parent", tip, `^${other.startCommit}`, ...before, "--"]);
        if (own.exitCode !== 0) return `Kiln couldn't read ${entry.label ?? entry.name}'s commits.`;
        const theirs = new Set(own.stdout.split(/\r?\n/));
        commits = commits.filter(commit => !theirs.has(commit.sha));
      }
      if (mergesInto !== undefined && commits.length) {
        const refs = await runGit(git, entry.worktreePath, ["for-each-ref", "--format=%(refname)", `refs/heads/${mergesInto}`, `refs/remotes/origin/${mergesInto}`]);
        const left = await runGit(git, entry.worktreePath, ["rev-list", `refs/heads/${branch}`, `^${entry.startCommit}`, ...refs.stdout.split(/\r?\n/).filter(Boolean).map(ref => `^${ref}`), "--"]);
        if (refs.exitCode !== 0 || left.exitCode !== 0) return `Kiln couldn't read ${entry.label ?? entry.name}'s commits.`;
        const waits = new Set(left.stdout.split(/\r?\n/));
        unmerged = commits.filter(commit => waits.has(commit.sha)).length;
      }
    }
    // A read never takes the index lock, so it can't make a catch-up's fast-forward fail (run restart AC-CURRENT-01).
    const status = await runGit(git, entry.worktreePath, ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all"]);
    if (status.exitCode !== 0) return `Kiln couldn't read ${entry.label ?? entry.name}'s uncommitted changes.`;
    const uncommittedFiles = status.stdout.split(/\r?\n/).filter(line => line.trim() !== "").length;
    return { name: entry.name, commits, uncommittedFiles, ...(mergesInto === undefined ? {} : { unmerged }) };
  };
  const results = await Promise.all(repositories.map(readOne));
  const failed = results.find((result): result is string => typeof result === "string");
  if (failed) return { unknown: failed };
  const read = results as PhaseWork["repositories"];
  return { repositories: read, builtNothing: read.every(entry => entry.commits.length === 0 && entry.uncommittedFiles === 0) };
}

/** "No commits · no uncommitted changes", "2 commits · 3 uncommitted files". */
export function workSummary(work: PhaseWork): string {
  const commits = work.repositories.reduce((sum, entry) => sum + entry.commits.length, 0);
  const files = work.repositories.reduce((sum, entry) => sum + entry.uncommittedFiles, 0);
  return `${commits === 0 ? "No commits" : `${commits} ${commits === 1 ? "commit" : "commits"}`} · ${files === 0 ? "no uncommitted changes" : `${files} uncommitted ${files === 1 ? "file" : "files"}`}`;
}

export interface LaunchFailure { ran: "claude" | "codex" | "agent" | "agy"; folder: string; sentence: string; error: string; at: string }

const CAUSE_WORDS = { sigint: "Ctrl+C", sighup: "the terminal closed", sigterm: "Kiln was stopped", sleep: "the computer slept" } as const;

/**
 * What Kiln found when the latest launch has a run and never began a conversation (AC-CASE-04):
 * the first matching row of the design's table.
 */
/** `outputLines` reads the session's saved output, so a caller with a bounded reader (inspection) supplies it. */
export function launchFailure(stateDirectory: string, session: SessionRecord, folder: string, worktreePath: string, outputLines: (session: SessionRecord) => { text: string }[] = one => readOutputLines(stateDirectory, one)): LaunchFailure | undefined {
  const runIndex = session.runs.length - 1;
  const run = session.runs[runIndex];
  if (!run || conversationBegan(stateDirectory, session)) return undefined;
  const ran = session.agentId === "cursor" ? "agent" : session.agentId === "codex" ? "codex" : session.agentId === "antigravity" ? "agy" : "claude";
  const where = folder === worktreePath ? "the worktree" : folder;
  const lastLines = () => {
    const lines = outputLines(session).slice(-10).map(line => line.text);
    return lines.length ? lines.join("\n") : "Kiln recorded no output.";
  };
  const codexFailure = (run: SessionRun) => run.codex?.failure;
  let sentence: string; let error: string;
  if (ran === "codex" && run.spawnError?.code === "CODEX_PREFLIGHT") { sentence = `Kiln ran \`codex\` in ${where}, and it couldn't start a session.`; error = run.spawnError.message; }
  else if (run.pid === undefined) { sentence = `Kiln ran \`${ran}\` in ${where}, and the computer couldn't start it.`; error = ran === "codex" ? codexFailure(run) ?? run.spawnError?.message ?? lastLines() : lastLines(); }
  else if (run.interruptedBy) { sentence = `Kiln ran \`${ran}\` in ${where}, and it was interrupted (${CAUSE_WORDS[run.interruptedBy]}) before beginning a conversation.`; error = ran === "codex" ? codexFailure(run) ?? lastLines() : lastLines(); }
  else if (ran === "claude" && (run.exitCode !== undefined || run.signal !== undefined)) { sentence = `Kiln ran \`claude\` in ${where}, and it ${run.signal !== undefined ? `was ended by ${run.signal}` : `exited with code ${run.exitCode}`} before beginning a conversation.`; error = lastLines(); }
  else if (run.antigravity?.failure) { sentence = `Kiln ran \`agy\` in ${where}, and it stopped before beginning a conversation.`; error = run.antigravity.failure.message; }
  else if (ran === "codex" && codexFailure(run)) { sentence = `Kiln ran \`codex\` in ${where}, and it stopped before beginning a conversation.`; error = codexFailure(run)!; }
  else { sentence = `Kiln ran \`${ran}\` in ${where}, and it stopped before beginning a conversation.`; error = lastLines(); }
  return { ran, folder, sentence, error, at: run.startedAt };
}

/**
 * The Claude reopen check for a stopped phase's latest conversation: `reopen_failed` when its last
 * run is a resumed run that spawned and ended without reporting `init`; otherwise the saved file's
 * own availability. `fromHold` is a hold's check, which reads the file alone.
 */
export function claudeReopenCheck(env: NodeJS.ProcessEnv, stateDirectory: string, session: SessionRecord, fromHold = false): ReopenCheck {
  const runIndex = session.runs.length - 1;
  const run = session.runs[runIndex];
  // Only a run Kiln watched end (an exit code or signal) is known to have ended without `init`; a recovered run's observed exit is not.
  if (!fromHold && run && run.cause !== "launch" && run.pid !== undefined && run.endedAt !== undefined && (run.exitCode !== undefined || run.signal !== undefined) && !runReportedInit(stateDirectory, session, runIndex)) return { state: "unavailable", reason: "reopen_failed" };
  const history = claudeHistoryAvailability(env, session.sessionId);
  if (history.available) return { state: "available" };
  const reason = history.code ?? "unreadable";
  if (reason === "unsafe") {
    const fixCommand = history.path && history.defects ? fixCommandFor(history.path, history.defects, history.folder === true) : undefined;
    return { state: "unavailable", reason, ...(history.path ? { path: history.path } : {}), defects: history.defects ?? [], ...(fixCommand ? { fixCommand } : {}) };
  }
  return { state: "unavailable", reason, ...(reason === "not_a_file" && history.path ? { path: history.path } : {}) };
}
