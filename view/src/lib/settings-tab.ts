// What the Settings tab's rows say (Kiln Follow Your Run UI AC-SETTINGS-01, AC-SETTINGS-04,
// AC-DEFAULTS-04): the line under each name, and the question asked before Kiln may merge.

import type { MergeBranch } from "../../../src/engine/engine.js";
import type { SettingRowView } from "../../../src/engine/setting-rows.js";
import { NEW_PHASES_ACCEPTED, SETTING_RUN_UP } from "../../../src/engine/setting-rows.js";
import type { RepositoryRow, Snapshot } from "../../../src/engine/snapshot.js";
import { joinAnd } from "./documents-found.js";

const named = (branches: readonly MergeBranch[]) => branches.filter(branch => branch.target);
const unread = (branches: readonly MergeBranch[]) => branches.filter(branch => !branch.target).map(branch => branch.label);

/**
 * Where Kiln's merges land: "develop", or "develop in acme-shop and main in acme-payments". A PRD
 * of several repositories names each, also when only one of them is asked about.
 */
export function mergeInto(branches: readonly MergeBranch[], several = branches.length > 1): string {
  const known = named(branches);
  if (!known.length) return several ? "each repository’s base branch" : "the base branch";
  return !several ? known[0]!.target!.baseBranch : joinAnd(known.map(branch => `${branch.target!.baseBranch} in ${branch.label}`));
}

/** The base branches by name alone, for what a merge may set off: "develop or main". */
function anyBase(branches: readonly MergeBranch[]): string {
  const bases = [...new Set(named(branches).map(branch => branch.target!.baseBranch))];
  return bases.length ? bases.length === 1 ? bases[0]! : `${bases.slice(0, -1).join(", ")} or ${bases.at(-1)}` : "it";
}

const EVERY_PRD_WAITS = "Every new PRD starts with Wait for me";

/** Under Final pull request: when it opens, into what, and who merges it. */
export function pullRequestHelp(facts: { auto: boolean; /** Kiln left the merge to the person all the same, and why. */ left?: "held" | "refused" | undefined; branches: readonly MergeBranch[]; audits: boolean; /** Where the merge is once the person has nothing left to press; `none`: the work was merged without a pull request. */ merge?: "started" | "merged" | "none" | undefined }): string {
  if (facts.merge === "none") return `This run has no pull request to merge. ${EVERY_PRD_WAITS}`;
  if (facts.merge) return `${facts.merge === "merged" ? "Merged into" : "Kiln has started merging it into"} ${mergeInto(facts.branches)}. ${EVERY_PRD_WAITS}`;
  if (facts.auto && facts.left) return `Merge automatically is on, but ${facts.left === "held" ? "the last audit reported a critical finding" : "Kiln couldn’t start the merge by itself"}, so Kiln waits for you to press Merge. ${EVERY_PRD_WAITS}`;
  const several = facts.branches.length > 1;
  const it = several ? "them" : "it"; const into = mergeInto(facts.branches);
  return facts.auto ? `Kiln merges ${it} into ${into} once ${several ? "their" : "its"} checks pass. ${EVERY_PRD_WAITS}`
    : `Opened into ${into} once every phase${facts.audits ? " and audit" : ""} is done. Kiln merges ${it} when you press Merge. ${EVERY_PRD_WAITS}`;
}

/** Why early merges can't be allowed yet: no repository's base branch can be read, so there is nothing to agree to. */
export const noBranchToMergeInto = (branches: readonly MergeBranch[]): string | undefined => named(branches).length ? undefined
  : branches.length ? `Kiln can’t read ${branches.length === 1 ? `${branches[0]!.label}’s base branch` : `the base branches of ${joinAnd(unread(branches))}`} yet, so there is nowhere to merge. Try again once it can.` : "No repository is set up yet, so there is nowhere to merge.";

export const earlyMergesHelp = (branches: readonly MergeBranch[]): string => `Merge into ${mergeInto(branches)} during the build, when a phase needs a deployment to check its work. Off on every new PRD`;

export interface MergeQuestion { title: string; body: string; yes: string }

/**
 * What a person agrees to before Kiln may merge (AC-SETTINGS-04): the base branch in each
 * repository, and that a merge may start a deployment. A repository Kiln can't read is named
 * without a branch; an early merge into it isn't agreed to. `several` says the PRD has more
 * repositories than the question asks about.
 *
 *   mergeQuestion("early", branches).title  // "Allow Kiln to merge into develop during the build?"
 */
export function mergeQuestion(kind: "automatic" | "early", branches: readonly MergeBranch[], several?: boolean): MergeQuestion {
  const into = mergeInto(branches, several); const base = anyBase(branches); const unknown = unread(branches);
  if (kind === "early") return {
    title: `Allow Kiln to merge into ${into} during the build?`,
    body: `CI/CD on ${base} may deploy as soon as a merge lands.${unknown.length ? ` ${joinAnd(unknown)} ${unknown.length === 1 ? "isn’t" : "aren’t"} covered: Kiln can’t read ${unknown.length === 1 ? "its" : "their"} base branch yet.` : ""}`,
    yes: "Yes, allow early merges",
  };
  return {
    title: `Merge into ${into} without waiting for you?`,
    body: `Kiln brings ${branches.length > 1 ? "each base branch" : base === "it" ? "the base branch" : base} in, resolves conflicts, waits for the checks on GitHub and merges. CI/CD on ${base} may deploy once it lands.${unknown.length ? ` This covers ${joinAnd(unknown)} too, whose base branch Kiln can’t read yet.` : ""}`,
    yes: "Yes, merge automatically",
  };
}

const LOOPS = {
  delivery: { what: "Each loop finds anything not fully built, then builds it", lost: "At 0 the delivery audit is skipped, so nothing checks afterwards that every criterion was built" },
  test: { what: "Each loop finds weak or missing tests, then fixes them", lost: "At 0 the test audit is skipped, so nothing checks afterwards that the tests would notice a broken criterion" },
};
/** Under an audit's limit: what a loop does, or at 0 what is lost and the number a new PRD starts with. */
export const loopsHelp = (audit: "delivery" | "test", loops: number, newPrd: number): string => loops === 0 ? `${LOOPS[audit].lost}. Every new PRD starts with ${newPrd}` : LOOPS[audit].what;

const AT_THE_LIMIT = { delivery: "Kiln builds the phases from it and goes on to the test audit", test: "Kiln finishes the work from it and opens the pull request, after a delivery audit if one is left" };
/**
 * Behind the icon beside an audit's limit: what a loop and the limit are, and that 0 skips the
 * audit (Kiln Planned Test Fix Batches AC-MAX-02; Kiln Optional Implementation Steps AC-ZERO-03).
 */
export const loopsExplained = (audit: "delivery" | "test", loops: number): string => `Each loop is one ${audit} audit plus the work it finds. A run makes only the loops it needs; this is the most it will make. Set it to 0 to skip the ${audit} audit.${loops === 0 ? "" : ` If a run reaches loop ${loops}, ${AT_THE_LIMIT[audit]}.`}`;

export const resumeHelp = (on: boolean): string => on ? "Carries on by itself when the limit resets" : "Stops and shows you how to finish by hand";

/** Whether a row that can't be changed still draws its choice: its reason says nothing about what was chosen. */
export const showsChoice = (row: SettingRowView): boolean => row.canChange || row.reason === NEW_PHASES_ACCEPTED || row.reason === SETTING_RUN_UP;

/** "Phases 1 to 3 and 6": three or more numbers in a row become a range. */
export function phasesNamed(ids: readonly string[]): string {
  const parts: string[][] = [];
  for (const id of ids) {
    const run = parts.at(-1);
    if (run && /^\d+$/.test(id) && Number(id) === Number(run.at(-1)) + 1) run.push(id); else parts.push([id]);
  }
  return `${ids.length === 1 ? "Phase" : "Phases"} ${joinAnd(parts.flatMap(run => run.length > 2 ? [`${run[0]} to ${run.at(-1)}`] : run))}`;
}

/** What a repository of the PRD is there for: that it holds the PRD, the phase that added it, and the phases that change it. */
export function repositoryWork(snapshot: Snapshot, row: RepositoryRow): string {
  // The final review's rows say themselves which phases name them.
  const planned = snapshot.documents?.plan?.phases ?? snapshot.phases.filter(phase => phase.kind === undefined || phase.kind === "implementation");
  const changed = planned.filter(phase => phase.splitInto === undefined && (phase.repositories?.length ? phase.repositories.includes(row.label) || phase.repositories.includes(row.name) : row.kind === "prd")).map(phase => phase.id);
  const phases = row.phases ?? changed;
  return [row.kind === "prd" ? "Holds the PRD." : undefined, row.addedInPhase === undefined ? undefined : `Added in phase ${row.addedInPhase}.`, phases.length ? phasesNamed(phases) : undefined].filter(Boolean).join(" ").replace(/\.$/, "");
}
