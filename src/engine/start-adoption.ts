// What the start checks found, taken into a record that hasn't started: a PRD begun by hand gets
// its requirements and where it stands, and one whose phase plan is there is a build (Kiln Follow
// Your Run UI AC-START-04). `kiln run`, a reset and Check again on the start card take it the same way.

import { basename } from "node:path";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { readPhasePlan, structureOf } from "../plan/phase-plan.js";
import { documentsStand, standsWithRound } from "../requirements/branches.js";
import { newRequirements } from "../requirements/stages.js";
import type { StartCheckReport } from "../start-checks.js";
import type { PrdRecord } from "../state/records.js";
import { runGit, type GitContext } from "./git-reads.js";

const holdsDesign = (files: readonly string[], folder: string) => files.some(file => file === "technical-design.md" || file === `${folder}-technical-design.md`);

/** Saves where a PRD begun by hand stands, from its documents' names; whether that changed anything. */
export function setWhereItStands(requirements: NonNullable<PrdRecord["requirements"]>, files: string[], folder: string, cancelled: string[]): boolean {
  // A committed round part-way through, which `kiln run` accepts, is named as the home screen names it (Kiln Requirements Stages AC-BEGIN-04).
  const standsAt = standsWithRound(documentsStand(files, folder, cancelled), file => files.includes(file), folder);
  const design = holdsDesign(files, folder);
  if (requirements.standsAt === standsAt && !!requirements.designFound === design) return false;
  requirements.standsAt = standsAt;
  if (design) requirements.designFound = true; else delete requirements.designFound;
  return true;
}

/** A PRD started by hand: where its documents stand, and the branch that holds it (AC-BEGIN-04). */
export function adoptStartedByHand(record: PrdRecord, report: StartCheckReport): void {
  if (!report.startedByHand || !record.requirements) return;
  const cancelled = report.plan ? structureOf(report.plan).filter(phase => phase.cancelled).map(phase => phase.fileName) : [];
  setWhereItStands(record.requirements, (report.origin?.files ?? []).map(file => basename(file)), basename(record.prdDirectory!), cancelled);
  const branch = report.startedByHand.branch;
  if (branch) record.requirements.holdingBranch = branch.name;
  else delete record.requirements.holdingBranch;
}

/**
 * A PRD whose phase plan the start checks found: today's Documents found with no requirements side,
 * even over a never-started record written before the plan existed, since a record never started
 * is not a run (AC-BEGIN-05).
 */
export function adoptBuild(record: PrdRecord, report: StartCheckReport): void {
  if (report.origin || !report.plan || record.startedAt !== undefined) return;
  delete record.requirements;
  if (record.origin?.kind === "prd") delete record.origin;
}

/**
 * What a reset's start page, or Check again on any start page, takes from the start checks. A read
 * that failed before it could say where the PRD stands still starts from its requirements when no
 * phase document was found anywhere, and the next read that succeeds says where.
 */
export function adoptStartChecks(record: PrdRecord, report: StartCheckReport): void {
  const unread = !!record.origin && !report.origin && !report.plan && !report.branchDocuments && report.found.phaseDocCount === 0;
  if (report.startedByHand || record.origin && (!record.prdDirectory || unread)) {
    // The source material keeps its origin once a PRD was written from it; a PRD started by hand takes the one Kiln read.
    if (!record.prdDirectory || !record.origin || record.origin.kind === "prd") record.origin = report.origin ?? record.origin!;
    if (!record.prdDirectory) record.featureName = record.origin.title;
    if (!record.requirements) {
      record.requirements = newRequirements();
      record.settings.waitAtEarlyReview ??= true;
      record.settings.modelChoices.stages ??= {};
    }
    adoptStartedByHand(record, report);
    if (unread && record.prdDirectory && record.requirements.standsAt === undefined) {
      const folder = basename(record.prdDirectory);
      setWhereItStands(record.requirements, [`${folder}-prd.md`, ...(report.found.designFile ? [report.found.designFile] : [])], folder, []);
    }
  }
  adoptBuild(record, report);
}

/** The documents in a PRD's folder at a commit, and those of its phases that are cancelled; undefined when Git can't read them. */
export async function documentsAt(git: GitContext, cwd: string, commit: string, directory: string): Promise<{ files: string[]; cancelled: string[] } | undefined> {
  const listed = await runGit(git, cwd, ["--literal-pathspecs", "ls-tree", "--name-only", "-z", commit, "--", `${directory}/`]);
  if (listed.exitCode !== 0) return undefined;
  const files = listed.stdout.split("\0").filter(Boolean).map(path => basename(path));
  const phases = await Promise.all(files.filter(isPhaseFileName).map(async fileName => ({ fileName, markdown: (await runGit(git, cwd, ["show", `${commit}:${directory}/${fileName}`])).stdout })));
  return { files, cancelled: phases.length ? structureOf(readPhasePlan(phases)).filter(phase => phase.cancelled).map(phase => phase.fileName) : [] };
}
