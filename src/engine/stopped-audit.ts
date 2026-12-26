// A stopped audit's facts (Kiln Run It Again technical design, "A Stopped Audit's Page"): the work
// the audit has done so far, what its page's main card is, and what running it again starts on.

import { access } from "node:fs/promises";
import { join } from "node:path";
import type { AuditActivity, AuditKind, AuditPick, WorkSnapshot } from "../audit/contracts.js";
import type { DecisionChoice } from "../models/launch-decision.js";
import type { SessionRecord } from "../state/records.js";
import { readPhaseDocument } from "../plan/phase-document.js";
import { readPhasePlan, structureOf, type PhaseFile } from "../plan/phase-plan.js";
import type { ChoiceView } from "./activity-models.js";
import { gitRead, readPhaseFiles } from "./completed-plan-sources.js";
import type { GitContext } from "./git-reads.js";
import type { ReopenCheck } from "./reopen-check.js";
import { commitsGained, readPhaseWork, type PhaseWork, type WorkRepository } from "./stopped-phase.js";

/** The page's main card (AC-PAGE-02): none under a safety problem, today's reply card while the conversation can be reopened, else run again. */
export type AuditCard = "none" | "reply" | "run_again";

/** A phase the audit added. `unplaced`: its document isn't in the phase plan, and why. */
export interface CompletionPhase { id: string; title: string; unplaced?: { file: string; problem: string } }

export interface AuditWork {
  repositories: PhaseWork["repositories"];
  /** The phases the audit's commits added that its first snapshot didn't have, in the plan's order, then those the plan can't place. */
  completionPhases: CompletionPhase[];
  reportExists: boolean;
  nothingYet: boolean;
}
export type AuditWorkRead = AuditWork | { unknown: string };

/** A run-again launch, worked out before the stop is given up: its decision, the choice picked for it and the skill it uses. */
export interface AuditLaunch {
  /** Absent for an audit that keeps to what it started on. */
  decision?: { choice: DecisionChoice; launch: NonNullable<SessionRecord["launch"]>; read: boolean };
  pick?: AuditPick;
  skill?: NonNullable<AuditActivity["skill"]>;
}

/** What `needsYou.audit` publishes. */
export interface StoppedAuditView {
  kind: AuditKind;
  /** Whether the latest launch began a conversation. */
  began: boolean;
  mainCard: AuditCard;
  /** Absent until the first read finishes. */
  work?: AuditWorkRead;
  /** Whether the latest conversation can be reopened; absent when none began. `available` beside `run_again` means the audit's choice moved off it. */
  reopen?: ReopenCheck;
  /** An earlier conversation's last message, when the latest launch began none, and the agent that left it. */
  earlierMessage?: string;
  earlierAgent?: string;
  runAgain?: { available: boolean; reason?: string; startsFrom: "earlier_session" | "nothing"; runsOn: ChoiceView };
}

export interface AuditWorkSource {
  repositories: readonly WorkRepository[];
  branch: string;
  /** The PRD repository's worktree, and the PRD's directory in it. */
  prdWorktree: string;
  prdDirectory: string;
  /** The audit's first snapshot; undefined before one was taken, when no session of it has run. */
  first: Pick<WorkSnapshot, "plan" | "cancelled" | "requirements" | "repositories"> | undefined;
  /** The assigned report, relative to the PRD repository. */
  reportPath: string;
}

/**
 * What a stopped audit has done so far (AC-PAGE-03): each repository's commits since the audit's
 * first session started and its uncommitted files, the completion phases those commits added, and
 * whether the report is there. One read that fails makes the whole of it unknown, naming the read,
 * so "Nothing yet" is only ever said of work that was read.
 *
 *   await readAuditWork(git, source)
 *   // { repositories: [{ name: "harbor-ledger", commits: [{ sha, subject: "docs: add phase 4" }], uncommittedFiles: 0 }],
 *   //   completionPhases: [{ id: "4", title: "Restore exports" }], reportExists: false, nothingYet: false }
 */
export async function readAuditWork(git: GitContext, source: AuditWorkSource): Promise<AuditWorkRead> {
  const work = await readPhaseWork(git, source.repositories, source.branch);
  if ("unknown" in work) return work;
  let completionPhases: AuditWork["completionPhases"];
  try {
    const files = await readPhaseFiles(git, source.prdWorktree, source.prdDirectory, `refs/heads/${source.branch}`);
    completionPhases = source.first ? phasesAdded(files, source.first, source.prdDirectory, await filesAdded(git, source)) : [];
  } catch { return { unknown: "Kiln couldn't read the phase plan on the PRD's branch." }; }
  let reportExists: boolean;
  try { await access(join(source.prdWorktree, source.reportPath)); reportExists = true; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return { unknown: `Kiln couldn't read the audit's report at ${source.reportPath}.` };
    reportExists = false;
  }
  return { repositories: work.repositories, completionPhases, reportExists, nothingYet: work.builtNothing && completionPhases.length === 0 && !reportExists };
}

/** The files in the PRD's directory that the audit's commits added, by their path in its repository: `-c` gives a merge commit's own, such as a phase renumbered beside the base's, and none it only brought in. */
async function filesAdded(git: GitContext, source: AuditWorkSource): Promise<Set<string>> {
  const entry = source.repositories.find(one => one.worktreePath === source.prdWorktree);
  if (!entry?.startCommit) return new Set();
  const range = await commitsGained(git, { ...entry, startCommit: entry.startCommit }, source.branch);
  return new Set((await gitRead(git, source.prdWorktree, ["log", "-z", "--format=", "--name-only", "--diff-filter=A", "--no-renames", "-c", "--full-history", ...range, "--", `${source.prdDirectory}/`])).split("\0").filter(Boolean));
}

/**
 * The phase documents the audit's commits added that weren't in its first snapshot. One the plan can't
 * place counts too, with why; a cancelled one doesn't, nor one the audit only renamed.
 */
function phasesAdded(files: PhaseFile[], first: NonNullable<AuditWorkSource["first"]>, prdDirectory: string, added: Set<string>): CompletionPhase[] {
  const plan = readPhasePlan(files);
  const structure = structureOf(plan);
  const knownIds = new Set([...first.plan.map(phase => phase.id), ...(first.cancelled ?? [])]);
  const knownFiles = first.repositories.find(one => one.repository === first.requirements.repository)?.files ?? {};
  const documents = files.map(file => readPhaseDocument(file.fileName, file.markdown));
  const placed: CompletionPhase[] = [], unplaced: CompletionPhase[] = [];
  const position = (fileName: string) => { const at = structure.findIndex(phase => phase.fileName === fileName); return at === -1 ? structure.length : at; };
  for (const document of documents.sort((a, b) => position(a.fileName) - position(b.fileName) || a.fileName.localeCompare(b.fileName))) {
    const { fileName, idText: id, title } = document;
    if (`${prdDirectory}/${fileName}` in knownFiles || !added.has(`${prdDirectory}/${fileName}`)) continue;
    const repeated = documents.some(other => other !== document && other.idText === id);
    if (knownIds.has(id) && !repeated) continue;
    const phase = structure.find(one => one.fileName === fileName);
    if (phase?.cancelled ?? document.cancelled) continue;
    if (phase && !repeated) { placed.push({ id, title }); continue; }
    const problem = plan.problems.find(one => one.startsWith(`${fileName} has a phase id`)) ?? plan.problems.find(one => repeated ? one.includes(fileName) && one.includes("both have phase id") : one.startsWith(`${fileName} is phase `))
      ?? `${fileName} is phase ${id}, and the phase it was split from isn't in the plan either.`;
    unplaced.push({ id, title, unplaced: { file: fileName, problem } });
  }
  return [...placed, ...unplaced];
}
