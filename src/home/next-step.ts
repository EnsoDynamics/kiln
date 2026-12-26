// What runs next on a home line (Kiln Home Next Step AC-NEXT-01 to 08; technical design, "Reading
// the method and the repository" and "The home list contract"). Each unfinished line leads with its
// next step: the session the method would run next, by its skill and in plain words, the action a
// person takes, or what a working run is on now and what follows. Where the evidence can't settle
// it, the line says so: Checking while a slow read runs, Unknown with the last fact Kiln could
// establish once the reads end without an answer.
//
// The installed method's plan names the requirements stages; its display bindings say, as data, what
// a repository shows of each stage run by hand. Kiln reads them without interpreting skill names.

import { createHash } from "node:crypto";
import { runGit, type GitContext } from "../engine/git-reads.js";
import { CHECKING_WHETHER_RUNNING, type UnconfirmedView } from "../engine/parallel-view.js";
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
/** The skill that plans a PRD's phases, the step a PRD built whole has gone past once its build is done (AC-PATH-03). */
export const PHASE_SPLIT_SKILL = "phase-split";
/** The skill that writes an intake record from raw material (AC-NEXT-06). */
export const INTAKE_SKILL = "requirements-intake";

export const known = (lead: NextLead, title: string, more: { skill?: string | undefined; detail?: string | undefined; then?: NextThen | undefined } = {}): NextStep =>
  ({ state: "known", lead, title, ...(more.skill ? { skill: more.skill } : {}), ...(more.detail ? { detail: more.detail } : {}), ...(more.then ? { then: more.then } : {}) });
export const unknown = (detail: string, fact?: string): NextStep => ({ state: "unknown", lead: "Next step unknown", ...(fact ? { title: fact } : {}), detail });
/**
 * While a run's Kiln can't tell whether its session still runs, that check, with what stands in its way (Kiln Run It Again AC-LIVE-01).
 *
 *   checkingSession({ since, reason: "ps timed out" })  // "Checking whether the session is still running…", with the reason as its detail
 */
export const checkingSession = (unconfirmed: UnconfirmedView): NextStep => known("Next step", CHECKING_WHETHER_RUNNING, { detail: unconfirmed.reason });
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

/** What the evidence shows of one stage: done, bound and not done, or nothing the method leaves for Kiln to read. */
export type StageShows = "done" | "not_done" | "unbound";
/** What a hand-run PRD's evidence settles: a stage of the plan, a skill a route names, the build, or nothing reliable. */
export type HandRunAnswer = (
  | { kind: "stage"; index: number; fact?: string }
  | { kind: "route"; skill: Skill; fact?: string }
  | { kind: "requirements_finished"; fact?: string }
  | { kind: "unknown"; fact?: string; reason: string }
) & {
  /** How many of the plan's stages, in order, the evidence shows the work has gone past: the furthest done, plus one. */
  done?: number;
  /** What the evidence shows of each of the plan's stages, in order, for the track's own evidence per step (AC-PATH-03); absent when the history couldn't be read. */
  stages?: StageShows[];
};

/** Reads one commit observation: whether such a commit is in the PRD's history, or undefined when the history can't be read. */
export type CommitReader = (words: string, after?: string) => Promise<boolean | undefined>;
/** What Kiln reads of a PRD's copy for its evidence: its folder's name and path from the repository's root, the files directly in it, a file's content by its path in the folder, and its scoped commits. */
export interface EvidenceSource { folder: string; directory: string; files: readonly string[]; content: (file: string) => Promise<string | undefined>; commits: CommitReader }

/**
 * Whether every observation holds in a PRD's copy: true, false, or undefined when something it needs couldn't be read.
 *
 *   await observed([{ file: "{name}-prd.md" }, { marker: "**Follow-on to:**" }], source)  // true for a follow-on PRD
 */
export async function observed(observations: readonly Observation[], source: EvidenceSource): Promise<boolean | undefined> {
  for (const one of observations) {
    const result = await holdsOne(one, source);
    if (result !== true) return result;
  }
  return true;
}

async function holdsOne(one: Observation, source: EvidenceSource): Promise<boolean | undefined> {
  const { folder, files } = source;
  if ("file" in one) return files.some(file => matches(one.file, folder, file));
  if ("noFile" in one) return !files.some(file => matches(one.noFile, folder, file));
  if ("commit" in one) return source.commits(one.commit, one.after);
  if ("marker" in one) {
    const file = files.find(name => matches(one.in ?? "{name}-prd.md", folder, name));
    if (!file) return false;
    const text = await source.content(file);
    if (text === undefined) return undefined;
    // A header line: before the first section, outside code fences.
    const head = text.split(/^## /m)[0]!.replace(/^```[\s\S]*?^```/gm, "");
    return head.split("\n").some(line => line.trimStart().startsWith(one.marker));
  }
  return fresh(one, source);
}

/**
 * Whether an artifact is current (technical design, "Reading the method and the repository"): its embedded `source-manifest`
 * records a hash for each source, and every source in the PRD's folder still has that hash; with `of`, it records that file.
 */
async function fresh(one: { fresh: string; of?: string }, source: EvidenceSource): Promise<boolean | undefined> {
  const { folder, files } = source;
  const artifact = files.find(name => matches(one.fresh, folder, name));
  if (!artifact) return false;
  const text = await source.content(artifact);
  if (text === undefined) return undefined;
  const block = [...text.matchAll(/<script\b[^>]*\bid="source-manifest"[^>]*>([\s\S]*?)<\/script>/g)];
  if (block.length !== 1) return false;
  let sources: Record<string, unknown>;
  try { sources = (JSON.parse(block[0]![1]!) as { sources?: Record<string, unknown> }).sources ?? {}; } catch { return false; }
  // The sources in the PRD's folder, by their path inside it: a manifest names them from the repository's root.
  const inFolder = Object.entries(sources).flatMap(([path, hash]) => path.startsWith(`${source.directory}/`) && typeof hash === "string" ? [[path.slice(source.directory.length + 1), hash] as const] : []);
  if (one.of && !inFolder.some(([path]) => !path.includes("/") && matches(one.of!, folder, path))) return false;
  for (const [path, hash] of inFolder) {
    const now = await source.content(path);
    if (now === undefined) return undefined;
    if (createHash("sha256").update(now).digest("hex") !== hash) return false;
  }
  return true;
}

/**
 * Which requirements stage a PRD run by hand stands before (AC-NEXT-03): the routes first, in the method's order, then the stage
 * after the furthest one its evidence shows done. A stage whose completion leaves nothing Kiln reads can't be shown not done, so
 * when it is the one that would be next the answer is unknown, as it is when a read fails, the plan has no bindings, or the records
 * conflict: a route or a run under way for a stage the evidence shows done, or either behind the furthest stage done.
 *
 *   await handRunStage(plan, source)  // { kind: "stage", index: 1, fact: "PRD draft recorded", done: 1, stages: ["done", "not_done", …] }
 */
export async function handRunStage(plan: Pick<RequirementsPlan, "stages" | "bindings">, source: EvidenceSource): Promise<HandRunAnswer> {
  const bindings = plan.bindings;
  if (!bindings) return { kind: "unknown", reason: "Kiln hasn't read how the installed method's stages show in a repository." };
  const unread = (fact?: string): HandRunAnswer => ({ kind: "unknown", ...(fact ? { fact } : {}), reason: "Kiln couldn't read this PRD's history." });
  const shows: StageShows[] = [];
  for (const evidence of bindings.stages) {
    if (!evidence.done) { shows.push("unbound"); continue; }
    const holds = await observed(evidence.done, source);
    if (holds === undefined) return unread();
    shows.push(holds ? "done" : "not_done");
  }
  const furthest = shows.lastIndexOf("done");
  const fact = furthest >= 0 ? factOf(plan.stages, bindings, furthest) : undefined;
  const count = { done: furthest + 1, stages: shows };
  const facts = fact ? { fact } : {};
  const conflict = (what: string): HandRunAnswer => ({ kind: "unknown", ...facts, reason: `Its records conflict: ${what}`, ...count });
  for (const route of bindings.routes) {
    const holds = await observed(route.when, source);
    if (holds === undefined) return unread(fact);
    if (!holds) continue;
    if (!("stage" in route.target)) return { kind: "route", skill: route.target, ...facts, ...count };
    // A route back to a stage the evidence shows done, such as a refinement's state file beside its completion commit, conflicts.
    if (shows[route.target.stage] === "done") return conflict(`${lowerFirst(plan.stages[route.target.stage]!.title)} shows both done and under way.`);
    // So does one to a stage behind the furthest done, which the track draws Skipped: the work went past it (AC-PATH-05).
    if (route.target.stage <= furthest) return conflict(`${lowerFirst(plan.stages[route.target.stage]!.title)} shows under way after ${lowerFirst(plan.stages[furthest]!.title)} is done.`);
    return { kind: "stage", index: route.target.stage, ...facts, ...count };
  }
  // A stage the repository shows under way past the furthest one done, such as a refinement whose state file is still there, is the one to resume.
  const underway: number[] = [];
  for (let index = 0; index < bindings.stages.length; index++) {
    const show = bindings.stages[index]?.underway;
    if (!show?.length) continue;
    const holds = await observed(show, source);
    if (holds === undefined) return unread(fact);
    if (holds) underway.push(index);
  }
  const behind = underway.find(index => index <= furthest);
  if (behind !== undefined) return conflict(shows[behind] === "done" ? `${lowerFirst(plan.stages[behind]!.title)} shows both done and under way.` : `${lowerFirst(plan.stages[behind]!.title)} shows under way after ${lowerFirst(plan.stages[furthest]!.title)} is done.`);
  if (underway.length > 1) return conflict("more than one stage shows under way.");
  if (underway.length && underway[0]! < plan.stages.length) return { kind: "stage", index: underway[0]!, ...facts, ...count };
  // A PRD whose history records no stage done, such as a PRD file alone, settles nothing.
  if (furthest < 0) return { kind: "unknown", reason: "Its history records no stage of the method's as done.", stages: shows };
  const next = furthest + 1;
  if (next >= plan.stages.length) return { kind: "requirements_finished", ...facts, ...count };
  if (shows[next] === "unbound") return { kind: "unknown", ...facts, reason: `The method leaves no record Kiln reads of whether ${lowerFirst(plan.stages[next]!.title)} ran.`, ...count };
  return { kind: "stage", index: next, ...facts, ...count };
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const factOf = (stages: readonly PlanStage[], bindings: PlanBindings, index: number) => bindings.stages[index]?.fact ?? `${stages[index]!.title}: done`;

interface Commit { sha: string; subject: string; files: string[] }
const scopeOf = (subject: string) => subject.match(/^\w+\(([^)]+)\)!?:/)?.[1];

/** Whether a repository is a shallow clone, read once per checkout until it changes: a fetch that deepens it is rare. */
const shallowRead = new Map<string, Promise<{ exitCode: number | null; stdout: string }>>();
const shallowness = (git: GitContext, cwd: string) => {
  if (!shallowRead.has(cwd)) shallowRead.set(cwd, runGit(git, cwd, ["rev-parse", "--is-shallow-repository"]).then(result => { if (result.exitCode !== 0 || result.stdout.trim() === "true") shallowRead.delete(cwd); return result; }));
  return shallowRead.get(cwd)!;
};

/**
 * The commit observations of a PRD's history at `tip` (technical design, "Evidence for hand-run work"): every commit since the
 * one that introduced the PRD, empty ones included, under a scope the PRD's own commits use, in its folder as it is named now or
 * was named before a rename. `after` names a file in the PRD's folder; the commit must descend from the one that first added a
 * file matching it. A problem, with its reason, when the history can't be read whole: a failed read, or a shallow clone that
 * could hide a later step.
 */
export async function commitReader(git: GitContext, cwd: string, tip: string, directory: string): Promise<{ read: CommitReader; scopes: Set<string>; since?: string } | { problem: string }> {
  const failed = { problem: "Kiln couldn't read this PRD's history." };
  const shallow = await shallowness(git, cwd);
  if (shallow.exitCode !== 0) return failed;
  if (shallow.stdout.trim() === "true") return { problem: "This repository is a shallow clone, so its history may hide a later step." };
  const folder = directory.split("/").at(-1)!;
  const prdFile = `${directory}/${folder}-prd.md`;
  // Followed through renames: each commit's path for the PRD file names the folder it was in then.
  const introduced = await runGit(git, cwd, ["--literal-pathspecs", "log", "--follow", "--format=%x00%H", "--name-only", tip, "--", prdFile]);
  if (introduced.exitCode !== 0) return failed;
  const trail = introduced.stdout.split("\0").filter(Boolean).map(chunk => { const [sha, ...paths] = chunk.split("\n").map(line => line.trim()).filter(Boolean); return { sha: sha!, path: paths.at(-1) }; });
  const first = trail.at(-1)?.sha;
  if (!first) return { read: async () => false, scopes: new Set() };
  // Every name the PRD's folder has had, the current one first.
  const directories = [...new Set([directory, ...trail.map(one => one.path).filter((path): path is string => !!path).map(path => path.split("/").slice(0, -1).join("/"))])];
  const parent = (await runGit(git, cwd, ["rev-parse", "--verify", "--quiet", `${first}^`])).stdout.trim();
  const log = await runGit(git, cwd, ["--literal-pathspecs", "log", "--topo-order", "--no-renames", "--format=%x00%H%x09%s", "--name-only", tip, ...(parent ? [`^${parent}`] : [])]);
  if (log.exitCode !== 0) return failed;
  const history: Commit[] = log.stdout.split("\0").filter(Boolean).map(chunk => {
    const [head, ...files] = chunk.split("\n");
    const [sha, ...subject] = head!.split("\t");
    return { sha: sha!, subject: subject.join("\t"), files: files.map(file => file.trim()).filter(Boolean) };
  });
  // The folder a path is directly or deeply in, of the names the PRD's folder has had.
  const folderOf = (file: string) => directories.find(one => file.startsWith(`${one}/`));
  const scopes = new Set(history.filter(commit => commit.files.some(file => !!folderOf(file))).map(commit => scopeOf(commit.subject)).filter((one): one is string => !!one));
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
    // The oldest commit that touched a file matching `after`, under the folder's name at the time: the one that added it.
    const added = history.findLast(commit => commit.files.some(file => { const at = folderOf(file); return !!at && matches(after, at.split("/").at(-1)!, file.slice(at.length + 1)); }));
    if (!added) return false;
    for (const commit of found) if (await descends(added.sha, commit.sha)) return true;
    return false;
  };
  return { read, scopes, since: first };
}
