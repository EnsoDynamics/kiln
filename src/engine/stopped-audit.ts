// A stopped audit's facts (Kiln Run It Again technical design, "A Stopped Audit's Page"): the work
// the audit has done so far, what its page's main card is, and what running it again starts on.

import { access } from "node:fs/promises";
import { join } from "node:path";
import type { AuditActivity, AuditKind, AuditPick, WorkSnapshot } from "../audit/contracts.js";
import type { DecisionChoice } from "../models/launch-decision.js";
import type { SessionRecord } from "../state/records.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import type { ChoiceView } from "./activity-models.js";
import { readPhaseFiles } from "./completed-plan-sources.js";
import type { GitContext } from "./git-reads.js";
import type { ReopenCheck } from "./reopen-check.js";
import { readPhaseWork, type PhaseWork, type WorkRepository } from "./stopped-phase.js";

/** The page's main card (AC-PAGE-02): none under a safety problem, today's reply card while the conversation can be reopened, else run again. */
export type AuditCard = "none" | "reply" | "run_again";

export interface AuditWork {
  repositories: PhaseWork["repositories"];
  /** The phases on the PRD's branch that the audit's first snapshot didn't have, in the plan's order. */
  completionPhases: { id: string; title: string }[];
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
  /** An earlier conversation's last message, when the latest launch began none. */
  earlierMessage?: string;
  runAgain?: { available: boolean; reason?: string; startsFrom: "earlier_session" | "nothing"; runsOn: ChoiceView };
}

export interface AuditWorkSource {
  repositories: readonly WorkRepository[];
  branch: string;
  /** The PRD repository's worktree, and the PRD's directory in it. */
  prdWorktree: string;
  prdDirectory: string;
  /** The audit's first snapshot; undefined before one was taken, when no session of it has run. */
  first: Pick<WorkSnapshot, "plan"> | undefined;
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
    const known = new Set(source.first?.plan.map(phase => phase.id));
    const plan = readPhasePlan(await readPhaseFiles(git, source.prdWorktree, source.prdDirectory, `refs/heads/${source.branch}`));
    completionPhases = source.first ? plan.phases.filter(phase => !known.has(phase.id)).map(phase => ({ id: phase.id, title: phase.title })) : [];
  } catch { return { unknown: "Kiln couldn't read the phase plan on the PRD's branch." }; }
  let reportExists: boolean;
  try { await access(join(source.prdWorktree, source.reportPath)); reportExists = true; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return { unknown: `Kiln couldn't read the audit's report at ${source.reportPath}.` };
    reportExists = false;
  }
  return { repositories: work.repositories, completionPhases, reportExists, nothingYet: work.builtNothing && completionPhases.length === 0 && !reportExists };
}
