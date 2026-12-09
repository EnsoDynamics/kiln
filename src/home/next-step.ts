// What runs next on a home line (Kiln Home Next Step AC-NEXT-01 to 08; technical design, "Reading
// the method and the repository" and "The home list contract"). Each unfinished line leads with its
// next step: the session the method would run next, by its skill and in plain words, the action a
// person takes, or what a working run is on now and what follows. Where the evidence can't settle
// it, the line says so: Checking while a slow read runs, Unknown with the last fact Kiln could
// establish once the reads end without an answer.
//
// The installed method's plan names the requirements stages; its display bindings say, as data, what
// a repository shows of each stage run by hand. Kiln reads them without interpreting skill names.

import { runGit, type GitContext } from "../engine/git-reads.js";
import type { PlannedPhase } from "../plan/phase-plan.js";
import type { Observation, PlanBindings, PlanStage, RequirementsPlan } from "../requirements/plan.js";
import type { Skill } from "../requirements/stages.js";

export type NextLead = "Next session runs" | "Next step" | "Running now" | "Waiting for usage" | "Needs you";
/** What follows a working line's step, where Kiln can name it. */
export interface NextThen { title: string; skill?: string }
/**
 * A line's next step (technical design, "The home list contract"). Known: its lead, the step in plain words (`title`), the
 * skill a session runs where it is one, `detail` saying more quietly what is done or why, and on a working line what follows.
 * Checking and Unknown name no skill: `title` is the last fact Kiln could establish, `detail` the reason.
 */
export type NextStep =
  | { state: "known"; lead: NextLead; title: string; skill?: string; detail?: string; then?: NextThen }
  | { state: "checking"; lead: "Checking next step…"; title?: string }
  | { state: "unknown"; lead: "Next step unknown"; title?: string; detail: string };

/** The skill that builds a phase, or a PRD built whole, and the two whole-PRD audits, as the method names them. */
export const BUILD_SKILL = "implement-from-requirements";
export const DELIVERY_AUDIT: Skill = { skill: "delivery-audit", title: "Delivery audit" };
export const TEST_AUDIT: Skill = { skill: "test-audit", title: "Test audit" };
/** The skill that writes an intake record from raw material (AC-NEXT-06). */
export const INTAKE_SKILL = "requirements-intake";

export const known = (lead: NextLead, title: string, more: { skill?: string | undefined; detail?: string | undefined; then?: NextThen | undefined } = {}): NextStep =>
  ({ state: "known", lead, title, ...(more.skill ? { skill: more.skill } : {}), ...(more.detail ? { detail: more.detail } : {}), ...(more.then ? { then: more.then } : {}) });
export const unknown = (detail: string, fact?: string): NextStep => ({ state: "unknown", lead: "Next step unknown", ...(fact ? { title: fact } : {}), detail });
export const checking = (fact?: string): NextStep => ({ state: "checking", lead: "Checking next step…", ...(fact ? { title: fact } : {}) });

/**
 * The next phase to build, with its place among the plan's eligible leaves (AC-NEXT-02, third row).
 *
 *   phaseStep(leaves, leaves[4])  // "Phase 4a: Printing from the handheld (5 of 7)"
 *   phaseStep([only], only)       // "Phase 1: Returns (the only phase)"
 */
export function phaseStep(leaves: readonly PlannedPhase[], leaf: PlannedPhase): string {
  const place = leaves.length === 1 ? "the only phase" : `${leaves.indexOf(leaf) + 1} of ${leaves.length}`;
  return `Phase ${leaf.id}: ${leaf.title.replace(/^Phase\s+\S+?:\s*/i, "")} (${place})`;
}

/**
 * The merge as a line names it (AC-NEXT-02, last row): its branch into the shared branch, or, when the documents are on the
 * shared branch itself, the finished build.
 *
 *   mergeStep("feature/returns", "develop")  // "Merge feature/returns into develop"
 *   mergeStep(undefined, "develop")          // "Merge the finished build into develop"
 */
export function mergeStep(branch: string | undefined, shared: string): string {
  return branch && branch !== shared ? `Merge ${branch} into ${shared}` : `Merge the finished build into ${shared}`;
}

/** Whether a file name matches a binding's pattern, `{name}` standing for the PRD folder's name and `*` for any run of characters. */
export function matches(pattern: string, folder: string, file: string): boolean {
  const source = pattern.replaceAll("{name}", "\u0000").split("").map(char => char === "\u0000" ? folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : char === "*" ? "[^/]*" : char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
  return new RegExp(`^${source}$`).test(file);
}

/** What a hand-run PRD's evidence settles: a stage of the plan, a skill a route names, the build, or nothing reliable. */
export type HandRunAnswer = (
  | { kind: "stage"; index: number; fact?: string }
  | { kind: "route"; skill: Skill; fact?: string }
  | { kind: "requirements_finished"; fact?: string }
  | { kind: "unknown"; fact?: string; reason: string }
) & { /** How many of the plan's stages, in order, the evidence shows done: the track fills that many (AC-PATH-03). */ done?: number };

/** Reads one commit observation: whether such a commit is in the PRD's history, or undefined when the history can't be read. */
export type CommitReader = (words: string, after?: string) => Promise<boolean | undefined>;

/**
 * Which requirements stage a PRD run by hand stands before (AC-NEXT-03): the routes first, in the method's order, then the stage
 * after the furthest one its evidence shows done. A stage whose completion leaves nothing Kiln reads can't be shown not done, so
 * when it is the one that would be next the answer is unknown, as it is when a read fails or the plan has no bindings.
 *
 *   await handRunStage(plan, "returns", ["returns-prd.md"], commits)  // { kind: "stage", index: 1, fact: "PRD draft recorded" }
 */
export async function handRunStage(plan: Pick<RequirementsPlan, "stages" | "bindings">, folder: string, files: readonly string[], commits: CommitReader): Promise<HandRunAnswer> {
  const bindings = plan.bindings;
  if (!bindings) return { kind: "unknown", reason: "Kiln hasn't read how the installed method's stages show in a repository." };
  let failed = false;
  const holds = async (observations: readonly Observation[]): Promise<boolean> => {
    for (const one of observations) {
      let result: boolean | undefined;
      if ("file" in one) result = files.some(file => matches(one.file, folder, file));
      else if ("noFile" in one) result = !files.some(file => matches(one.noFile, folder, file));
      else result = await commits(one.commit, one.after);
      if (result === undefined) { failed = true; return false; }
      if (!result) return false;
    }
    return true;
  };
  const done: (boolean | undefined)[] = [];
  for (const evidence of bindings.stages) done.push(evidence.done ? await holds(evidence.done) : undefined);
  const furthest = done.lastIndexOf(true);
  const fact = furthest >= 0 ? factOf(plan.stages, bindings, furthest) : undefined;
  const count = { done: furthest + 1 };
  for (const route of bindings.routes) {
    if (!await holds(route.when)) continue;
    if (failed) break;
    return "stage" in route.target ? { kind: "stage", index: route.target.stage, ...(fact ? { fact } : {}), ...count } : { kind: "route", skill: route.target, ...(fact ? { fact } : {}), ...count };
  }
  // A stage the repository shows under way past the furthest one done, such as a refinement whose state file is still there, is the one to resume.
  let underway = -1;
  for (let index = bindings.stages.length - 1; index > furthest && underway < 0; index--) {
    const shows = bindings.stages[index]?.underway;
    if (shows?.length && await holds(shows)) underway = index;
  }
  if (failed) return { kind: "unknown", ...(fact ? { fact } : {}), reason: "Kiln couldn't read this PRD's history.", ...count };
  if (underway >= 0 && underway < plan.stages.length) return { kind: "stage", index: underway, ...(fact ? { fact } : {}), ...count };
  // A PRD whose history records no stage done, such as a PRD file alone, settles nothing.
  if (furthest < 0) return { kind: "unknown", reason: "Its history records no stage of the method's as done." };
  const next = furthest + 1;
  if (next >= plan.stages.length) return { kind: "requirements_finished", ...(fact ? { fact } : {}), ...count };
  if (done[next] === undefined) return { kind: "unknown", ...(fact ? { fact } : {}), reason: `The method leaves no record Kiln reads of whether ${lowerFirst(plan.stages[next]!.title)} ran.`, ...count };
  return { kind: "stage", index: next, ...(fact ? { fact } : {}), ...count };
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const factOf = (stages: readonly PlanStage[], bindings: PlanBindings, index: number) => bindings.stages[index]?.fact ?? `${stages[index]!.title}: done`;

interface Commit { sha: string; subject: string; files: string[] }
const scopeOf = (subject: string) => subject.match(/^\w+\(([^)]+)\)!?:/)?.[1];

/**
 * The commit observations of a PRD's history at `tip` (technical design, "Evidence for hand-run work"): every commit since the
 * one that introduced the PRD, empty ones included, under a scope the PRD's own commits use. `after` names a file in the PRD's
 * folder; the commit must descend from the one that first added a file matching it. Undefined from a read that failed.
 */
export async function commitReader(git: GitContext, cwd: string, tip: string, directory: string): Promise<{ read: CommitReader; scopes: Set<string>; since?: string } | undefined> {
  const folder = directory.split("/").at(-1)!;
  const prdFile = `${directory}/${folder}-prd.md`;
  const introduced = await runGit(git, cwd, ["--literal-pathspecs", "log", "--follow", "--format=%H", tip, "--", prdFile]);
  if (introduced.exitCode !== 0) return undefined;
  const first = introduced.stdout.trim().split("\n").filter(Boolean).at(-1);
  if (!first) return { read: async () => false, scopes: new Set() };
  const parent = (await runGit(git, cwd, ["rev-parse", "--verify", "--quiet", `${first}^`])).stdout.trim();
  const log = await runGit(git, cwd, ["--literal-pathspecs", "log", "--topo-order", "--no-renames", "--format=%x00%H%x09%s", "--name-only", tip, ...(parent ? [`^${parent}`] : [])]);
  if (log.exitCode !== 0) return undefined;
  const history: Commit[] = log.stdout.split("\0").filter(Boolean).map(chunk => {
    const [head, ...files] = chunk.split("\n");
    const [sha, ...subject] = head!.split("\t");
    return { sha: sha!, subject: subject.join("\t"), files: files.map(file => file.trim()).filter(Boolean) };
  });
  const inFolder = (file: string) => file.startsWith(`${directory}/`);
  const scopes = new Set(history.filter(commit => commit.files.some(inFolder)).map(commit => scopeOf(commit.subject)).filter((one): one is string => !!one));
  const ancestry = new Map<string, boolean>();
  const descends = async (from: string, to: string) => {
    const key = `${from}\0${to}`;
    if (!ancestry.has(key)) ancestry.set(key, from !== to && (await runGit(git, cwd, ["merge-base", "--is-ancestor", from, to])).exitCode === 0);
    return ancestry.get(key)!;
  };
  const read: CommitReader = async (words, after) => {
    const wanted = words.toLowerCase();
    const found = history.filter(commit => scopes.has(scopeOf(commit.subject) ?? "") && commit.subject.toLowerCase().includes(wanted));
    if (!after) return found.length > 0;
    // The oldest commit that touched a file matching `after`: the one that added it.
    const added = history.findLast(commit => commit.files.some(file => inFolder(file) && matches(after, folder, file.slice(directory.length + 1))));
    if (!added) return false;
    for (const commit of found) if (await descends(added.sha, commit.sha)) return true;
    return false;
  };
  return { read, scopes, since: first };
}
