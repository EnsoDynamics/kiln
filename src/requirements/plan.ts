// The requirements plan (Kiln Requirements Stages, technical design "The Requirements Plan"): one
// file for the computer, holding each agent's plan by the fingerprint of the installed method it
// was read from. The plan is for showing; nothing that runs depends on it except which model a
// stage starts on. Kiln holds no list of the method's stages: every entry comes from a plan read.

import { createHash, randomBytes } from "node:crypto";
import { existsSync, linkSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, isAbsolute, sep } from "node:path";
import { readJson, writeJsonAtomically, ensurePrivateDirectory } from "../state/state-files.js";
import { isProcessLive } from "../platform/process-start-time.js";
import { claudeConfigFolder } from "../session/transcripts.js";
import { MILESTONES, type MilestoneName, type Skill } from "./stages.js";
import type { AgentId, SessionRecord } from "../state/records.js";
import type { DecisionChoice } from "../models/launch-decision.js";

export const PLAN_FILE = "requirements-plan.json";
export const PLAN_LOCK = "requirements-plan.lock";
/** A plan read's limit (technical design, "Reading it"). */
export const PLAN_READ_LIMIT_MS = 10 * 60_000;
const UNUSED_MS = 30 * 24 * 60 * 60_000;

export interface PlanStage extends Skill { reaches: MilestoneName[] }
/**
 * What the repository shows of one stage, for the home screen (Kiln Home Next Step, technical design "Reading the method and the
 * repository"): read from the method by the plan read, as data. A file is PRD-relative, `{name}` standing for the PRD folder's
 * name and `*` for any run of characters within a name; a commit is a commit in the PRD's history, under the scope its commits
 * use, whose subject holds the words given, after the commit that added the file `after` names when it names one; a marker is a
 * header line beginning with the words given, such as `**Follow-on to:**`, in the file `in` names (the PRD when it names none); and
 * a fresh artifact is a file whose recorded source hashes, such as an overview's or a review package's `source-manifest`, still
 * match every source in the PRD's folder, and record the file `of` names when it names one.
 */
export type Observation = { file: string } | { noFile: string } | { commit: string; after?: string } | { marker: string; in?: string } | { fresh: string; of?: string };
/** A stage's evidence: `done` holds when every observation does, and `underway` when a run of it is in progress. `fact` names it done, as in "PRD draft recorded". */
export interface StageEvidence { done?: Observation[]; underway?: Observation[]; fact?: string }
/** A case the method routes before its plan order: when every observation holds, the target is next, a stage by index or a skill outside the plan. */
export interface PlanRoute { when: Observation[]; target: { stage: number } | Skill }
/** The version of the display bindings Kiln reads; a plan saved with none, or an older version, is read again for the home screen. */
export const BINDINGS_VERSION = 2;
export interface PlanBindings { version: typeof BINDINGS_VERSION; stages: StageEvidence[]; routes: PlanRoute[] }
export interface RequirementsPlan {
  methodUpdatedAt: string; readAt: string; usedAt: string; stages: PlanStage[]; reviewSkill: Skill;
  /** What the repository shows of each stage, saved with the rows that define it (absent on a plan read before it, or when it didn't read). */
  bindings?: PlanBindings;
  /** Why the bindings couldn't be read, so a scan doesn't read the plan again for them. */
  bindingsFailure?: PlanFailure;
  /** The choice that read it and the decision that picked that choice, so every later screen can say why (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-06, AC-ROUTE-04). */
  ranOn?: PlanRanOn;
}
type Launch = NonNullable<SessionRecord["launch"]>;
/**
 * What a plan read ran on: its agent and choice, and from the launch decision, the fallback it used or the limit that opened the
 * list, and that Codex stood in because Claude Code isn't installed. A plan an earlier Kiln saved has no `choice`.
 */
export interface PlanRanOn extends Pick<Launch, "from" | "fallback" | "claudeCodeMissing" | "substituteSlot" | "savedPrimary"> { agentId: AgentId; choice?: DecisionChoice }

/** The choice a read ran on and its decision, as saved with its plan or its failure. */
export function planRanOn(choice: DecisionChoice, launch: Launch): PlanRanOn {
  const { fallback } = launch;
  return {
    agentId: choice.agentId, from: launch.from, choice,
    ...(fallback && (fallback.used || fallback.limit) ? { fallback } : {}),
    ...(launch.claudeCodeMissing ? { claudeCodeMissing: true as const } : {}),
    ...(launch.substituteSlot ? { substituteSlot: launch.substituteSlot } : {}),
    ...(launch.savedPrimary ? { savedPrimary: launch.savedPrimary } : {}),
  };
}
/** A read that launched and failed: why, and what it ran on. */
export interface PlanFailure { reason: string; at: string; ranOn?: PlanRanOn }
export interface PlanFile {
  schemaVersion: 1;
  plans: Record<string, Record<string, RequirementsPlan>>;
  reading?: { agentId: string; fingerprint: string; startedAt: string; pid: number; processStartTime: string; /** What the read under way runs on, for another Kiln's screen. */ ranOn?: PlanRanOn };
  failures: Record<string, Record<string, PlanFailure>>;
}

export const planPath = (root: string) => join(root, PLAN_FILE);

/** The plan file as it now stands; a missing or unreadable one is empty (it is Kiln's own cache). */
export function readPlanFile(root: string): PlanFile {
  let raw: unknown;
  try { raw = readJson<unknown>(planPath(root)); } catch { raw = undefined; }
  const file = raw as Partial<PlanFile> | undefined;
  if (!file || file.schemaVersion !== 1 || typeof file.plans !== "object" || !file.plans) return { schemaVersion: 1, plans: {}, failures: {} };
  return { schemaVersion: 1, plans: file.plans, failures: file.failures ?? {}, ...(file.reading ? { reading: file.reading } : {}) };
}

/** Changes the plan file: a plan not used for 30 days is dropped on every write. */
export function updatePlanFile(root: string, change: (file: PlanFile) => void, now = new Date()): PlanFile {
  const file = readPlanFile(root);
  change(file);
  for (const plans of Object.values(file.plans)) {
    for (const [fingerprint, plan] of Object.entries(plans)) if (now.getTime() - Date.parse(plan.usedAt) > UNUSED_MS) delete plans[fingerprint];
  }
  writeJsonAtomically(planPath(root), file);
  return file;
}

export function findPlan(file: PlanFile, agentId: string, fingerprint: string): RequirementsPlan | undefined { return file.plans[agentId]?.[fingerprint]; }
/** The agent's plan read most recently before the one for `fingerprint`: the method as it stood before (AC-MODEL-04). */
export function earlierPlan(file: PlanFile, agentId: string, fingerprint: string): RequirementsPlan | undefined {
  const plans = file.plans[agentId] ?? {};
  const now = plans[fingerprint];
  return Object.entries(plans).filter(([one, plan]) => one !== fingerprint && (!now || plan.readAt < now.readAt)).map(([, plan]) => plan).sort((a, b) => b.readAt.localeCompare(a.readAt))[0];
}
export function findFailure(file: PlanFile, agentId: string, fingerprint: string): PlanFailure | undefined { return file.failures[agentId]?.[fingerprint]; }

/**
 * The installed method a plan is read from (technical design, "Reading it"): the skills folder
 * the entry skill's `SKILL.md` resolves into, a hash of the name and bytes of every
 * `<skill>/SKILL.md` in it, and when it was last updated: the plugin registry's `lastUpdated`
 * when the copy is the registry's install path, otherwise the newest of those files' times.
 *
 *   methodOf("/…/enso-method/skills/using-the-enso-method/SKILL.md", process.env)
 *   // { folder: "/…/enso-method/skills", fingerprint: "9f2c…", updatedAt: "2026-11-19T…" }
 */
export function methodOf(skillPath: string, env: NodeJS.ProcessEnv): { folder: string; fingerprint: string; updatedAt: string } {
  const folder = dirname(dirname(realpathSync(skillPath)));
  const hash = createHash("sha256");
  let newest = 0;
  for (const name of readdirSync(folder).sort()) {
    const file = join(folder, name, "SKILL.md");
    let stat;
    try { stat = statSync(file); } catch { continue; }
    if (!stat.isFile()) continue;
    hash.update(`${name}\0${stat.size}\0`).update(readFileSync(file)).update("\0");
    newest = Math.max(newest, stat.mtimeMs);
  }
  return { folder, fingerprint: hash.digest("hex"), updatedAt: registryUpdated(folder, env) ?? new Date(newest).toISOString() };
}

function registryUpdated(folder: string, env: NodeJS.ProcessEnv): string | undefined {
  try {
    const registry = JSON.parse(readFileSync(join(claudeConfigFolder(env), "plugins", "installed_plugins.json"), "utf8")) as { plugins?: Record<string, { installPath?: string; lastUpdated?: string }[]> };
    for (const entries of Object.values(registry.plugins ?? {})) for (const entry of entries) {
      if (!entry.installPath || !entry.lastUpdated || !existsSync(entry.installPath)) continue;
      const from = relative(realpathSync(entry.installPath), folder);
      if (!isAbsolute(from) && from !== ".." && !from.startsWith(`..${sep}`)) return entry.lastUpdated;
    }
  } catch { /* No registry, or one Kiln can't read: the files' own times. */ }
  return undefined;
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

/**
 * The plan read's answer: the last `kiln-plan` block of its final message (technical design,
 * "Interfaces"). A block that doesn't read is no plan, and the reason says why.
 */
export function readPlanBlock(message: string): { stages: PlanStage[]; reviewSkill: Skill; bindings?: PlanBindings; bindingsProblem?: string } | { problem: string } {
  const block = [...message.matchAll(/^ {0,3}```kiln-plan[^\S\r\n]*\r?\n([\s\S]*?)^ {0,3}```[^\S\r\n]*\r?$/gm)].at(-1);
  if (!block) return { problem: "The session reading the plan ended without returning a plan." };
  let value: unknown;
  try { value = JSON.parse(block[1]!); } catch { return { problem: "The plan the session returned isn't valid JSON." }; }
  if (!object(value) || value.kilnPlan !== 1) return { problem: "The plan the session returned isn't one Kiln reads." };
  if (!Array.isArray(value.stages) || !value.stages.length) return { problem: "The plan the session returned has no stages." };
  const stages: PlanStage[] = [];
  for (const stage of value.stages) {
    if (!object(stage) || !nonempty(stage.skill) || !nonempty(stage.title) || !Array.isArray(stage.reaches)) return { problem: "The plan the session returned has a stage Kiln can't read." };
    const unknown = stage.reaches.find(name => !MILESTONES.some(one => one === name));
    if (unknown !== undefined) return { problem: `The plan the session returned names a milestone Kiln doesn't know: ${String(unknown)}.` };
    stages.push({ skill: stage.skill, title: stage.title, reaches: stage.reaches as MilestoneName[] });
  }
  const review = value.reviewSkill;
  if (!object(review) || !nonempty(review.skill) || !nonempty(review.title)) return { problem: "The plan the session returned doesn't name the stakeholder review's skill." };
  const read = readBindings(value, stages.length);
  return { stages, reviewSkill: { skill: review.skill, title: review.title }, ...("problem" in read ? { bindingsProblem: read.problem } : read.bindings ? { bindings: read.bindings } : {}) };
}

/** A file pattern a binding may name: inside the PRD folder, a name of letters, digits, `.`, `_`, `-`, `{name}` and `*`. */
const safePattern = (value: unknown): value is string => typeof value === "string" && /^(?:[\w.*-]|\{name\})+$/.test(value) && !value.startsWith(".") && value.length <= 120;
const phrase = (value: unknown): value is string => nonempty(value) && value.length <= 120 && !/[\r\n]/.test(value);

function readObservations(value: unknown): Observation[] | undefined {
  if (!Array.isArray(value) || !value.length) return undefined;
  const out: Observation[] = [];
  for (const one of value) {
    if (!object(one)) return undefined;
    if (safePattern(one.file) && Object.keys(one).length === 1) out.push({ file: one.file });
    else if (safePattern(one.noFile) && Object.keys(one).length === 1) out.push({ noFile: one.noFile });
    else if (phrase(one.commit) && (one.after === undefined || safePattern(one.after)) && Object.keys(one).every(key => key === "commit" || key === "after")) out.push({ commit: one.commit, ...(one.after !== undefined ? { after: one.after as string } : {}) });
    else if (phrase(one.marker) && (one.in === undefined || safePattern(one.in)) && Object.keys(one).every(key => key === "marker" || key === "in")) out.push({ marker: one.marker, ...(one.in !== undefined ? { in: one.in as string } : {}) });
    else if (safePattern(one.fresh) && (one.of === undefined || safePattern(one.of)) && Object.keys(one).every(key => key === "fresh" || key === "of")) out.push({ fresh: one.fresh, ...(one.of !== undefined ? { of: one.of as string } : {}) });
    else return undefined;
  }
  return out;
}

/**
 * The display bindings of a `kiln-plan` block (`evidence: 2`): each stage's `done`, `underway` and `fact`, and the `routes` the
 * method takes before its plan order. None when the block has no `evidence`; a problem when they don't read, the rows still kept.
 */
function readBindings(value: Record<string, unknown>, count: number): { bindings?: PlanBindings } | { problem: string } {
  if (value.evidence === undefined) return {};
  if (value.evidence !== BINDINGS_VERSION) return { problem: "The plan's evidence is a version Kiln doesn't read." };
  const stages: StageEvidence[] = [];
  for (const stage of value.stages as Record<string, unknown>[]) {
    const evidence: StageEvidence = {};
    for (const key of ["done", "underway"] as const) {
      if (stage[key] === undefined) continue;
      const read = readObservations(stage[key]);
      if (!read) return { problem: `The plan's evidence for ${String(stage.title)} isn't evidence Kiln reads.` };
      evidence[key] = read;
    }
    if (stage.fact !== undefined) { if (!phrase(stage.fact)) return { problem: `The plan's evidence for ${String(stage.title)} isn't evidence Kiln reads.` }; evidence.fact = stage.fact; }
    stages.push(evidence);
  }
  const routes: PlanRoute[] = [];
  if (value.routes !== undefined && !Array.isArray(value.routes)) return { problem: "The plan's routes aren't a list." };
  for (const route of (value.routes as unknown[] | undefined) ?? []) {
    const when = object(route) ? readObservations(route.when) : undefined;
    const target = object(route) ? route.target : undefined;
    if (!when || !object(target)) return { problem: "The plan has a route Kiln can't read." };
    if (typeof target.stage === "number") {
      if (!Number.isInteger(target.stage) || target.stage < 0 || target.stage >= count) return { problem: "The plan has a route to a stage it doesn't list." };
      routes.push({ when, target: { stage: target.stage } });
    } else if (skill(target)) routes.push({ when, target: { skill: target.skill, title: target.title } });
    else return { problem: "The plan has a route Kiln can't read." };
  }
  return { bindings: { version: BINDINGS_VERSION, stages, routes } };
}

const skill = (value: unknown): value is Skill => object(value) && nonempty(value.skill) && nonempty(value.title);

/**
 * The plan file's entry for a read, saved by every plan reader alike: the rows and, when they read, the bindings with them.
 *
 *   planEntry({ updatedAt }, { stages, reviewSkill, bindings }, at)  // { methodUpdatedAt, readAt: at, usedAt: at, stages, reviewSkill, bindings }
 */
export function planEntry(method: { updatedAt: string }, read: { stages: PlanStage[]; reviewSkill: Skill; bindings?: PlanBindings; bindingsProblem?: string }, at: string): RequirementsPlan {
  return { methodUpdatedAt: method.updatedAt, readAt: at, usedAt: at, stages: read.stages, reviewSkill: read.reviewSkill,
    ...(read.bindings ? { bindings: read.bindings } : { bindingsFailure: { reason: read.bindingsProblem ?? "The plan read gave no evidence for its stages.", at } }) };
}

/** Whether a saved plan has the bindings the home screen reads, or a saved reason they couldn't be read. */
export const bindingsSettled = (plan: RequirementsPlan): boolean => plan.bindings?.version === BINDINGS_VERSION || !!plan.bindingsFailure;

/** Each entry's stage key, `<skill>#<occurrence>`, counting that skill's earlier entries in the plan only (technical design, "Data Models"). */
export function planKeys(stages: Pick<PlanStage, "skill">[]): string[] {
  const seen = new Map<string, number>();
  return stages.map(stage => { const n = (seen.get(stage.skill) ?? 0) + 1; seen.set(stage.skill, n); return `${stage.skill}#${n}`; });
}

/**
 * What changed between the plan a PRD showed and the new one, compared by skill name (AC-PLAN-07):
 * the stages no longer in it, the new ones, and the count before and after.
 *
 *   planChanges([a, b, c], [a, bc])  // ["No longer in the plan: b, c.", "New in the plan: bc.", "The plan has 2 stages where it had 3."]
 */
export function planChanges(before: PlanStage[] | undefined, after: PlanStage[]): string[] {
  if (!before) return [`The plan has ${after.length} stage${after.length === 1 ? "" : "s"}.`];
  const had = new Set(before.map(stage => stage.skill));
  const has = new Set(after.map(stage => stage.skill));
  const gone = before.filter(stage => !has.has(stage.skill)).map(stage => stage.title);
  const added = after.filter(stage => !had.has(stage.skill)).map(stage => stage.title);
  return [
    ...(gone.length ? [`No longer in the plan: ${gone.join(", ")}.`] : []),
    ...(added.length ? [`New in the plan: ${added.join(", ")}.`] : []),
    before.length === after.length ? `The plan still has ${after.length} stages.` : `The plan has ${after.length} stages where it had ${before.length}.`,
  ];
}

/**
 * Where the cursor goes when the plan changes (technical design, "When the plan changes"): to the
 * new plan's entry with the key of the old cursor's entry; otherwise to the entry after the
 * latest entry before the old cursor whose key the new plan holds; otherwise the start.
 */
export function remapCursor(before: PlanStage[] | undefined, after: PlanStage[], cursor: number): number {
  if (!before) return 0;
  const oldKeys = planKeys(before);
  const newKeys = planKeys(after);
  const at = oldKeys[cursor];
  if (at !== undefined && newKeys.includes(at)) return newKeys.indexOf(at);
  for (let i = Math.min(cursor, oldKeys.length) - 1; i >= 0; i--) {
    const found = newKeys.indexOf(oldKeys[i]!);
    if (found >= 0) return found + 1;
  }
  return 0;
}

/** How long a takeover, or a lock naming no holder, stands before it counts as left behind. */
const LOCK_LEFT_MS = 30_000;

/** Creates a lock file holding `content` whole, or nothing: false when one is already there. */
function createLock(path: string, content: string): boolean {
  const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  writeFileSync(temporary, content, { mode: 0o600 });
  try { linkSync(temporary, path); return true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "EEXIST") return false; throw error; }
  finally { rmSync(temporary, { force: true }); }
}

const contentOf = (path: string): string | undefined => { try { return readFileSync(path, "utf8"); } catch { return undefined; } };
const ageOf = (path: string): number => { try { return Date.now() - statSync(path).mtimeMs; } catch { return 0; } };

/** Removes the lock file holding `content`, and never one that replaced it since it was read: that one is put back. */
function removeLeft(path: string, content: string): void {
  const aside = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  try { renameSync(path, aside); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
  try { if (contentOf(aside) !== content) linkSync(aside, path); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  finally { rmSync(aside, { force: true }); }
}

/** Whether the lock holding `content` still belongs to a live reader: the holder it names, or for one an earlier Kiln wrote, the plan file's `reading`. */
async function lockHeld(root: string, path: string, content: string): Promise<boolean> {
  let named: { pid?: unknown; processStartTime?: unknown } | undefined;
  try { named = JSON.parse(content) as typeof named; } catch { /* An earlier Kiln's lock holds its process id alone. */ }
  if (typeof named === "object" && typeof named?.pid === "number" && typeof named.processStartTime === "string") return isProcessLive(named.pid, named.processStartTime);
  const reading = readPlanFile(root).reading;
  return reading ? isProcessLive(reading.pid, reading.processStartTime) : ageOf(path) < LOCK_LEFT_MS;
}

/**
 * The lock that lets one process read the plan at a time (technical design, "Reading it"),
 * created exclusively beside the plan file and naming its holder. A lock whose holder is no longer
 * alive is taken over by one process at a time, so two that find it can't both hold it. Returns a
 * release, which removes the lock only while it is still this holder's, or undefined when another
 * live process holds it.
 */
export async function takePlanLock(root: string, holder: NonNullable<PlanFile["reading"]>): Promise<(() => void) | undefined> {
  ensurePrivateDirectory(root);
  const path = join(root, PLAN_LOCK);
  const own = JSON.stringify({ pid: holder.pid, processStartTime: holder.processStartTime, id: randomBytes(8).toString("hex") });
  if (!createLock(path, own)) {
    const found = contentOf(path);
    if (found !== undefined && await lockHeld(root, path, found)) return undefined;
    const takeover = `${path}.takeover`;
    const before = contentOf(takeover);
    if (before !== undefined && ageOf(takeover) > LOCK_LEFT_MS) removeLeft(takeover, before);
    if (!createLock(takeover, own)) return undefined;
    try {
      // Read again now that no one else can take it over: the process before this one may hold it. Only a lock judged left behind is removed.
      const left = contentOf(path);
      if (left !== undefined) { if (await lockHeld(root, path, left)) return undefined; removeLeft(path, left); }
      if (!createLock(path, own)) return undefined;
    } finally { if (contentOf(takeover) === own) rmSync(takeover, { force: true }); }
  }
  // A lock whose holder was never written down would hold every later read back while this process lives.
  try { updatePlanFile(root, file => { file.reading = holder; }); }
  catch (error) { if (contentOf(path) === own) rmSync(path, { force: true }); throw error; }
  return () => {
    if (contentOf(path) !== own) return;
    try { updatePlanFile(root, file => { if (file.reading?.pid === holder.pid && file.reading.startedAt === holder.startedAt) delete file.reading; }); }
    finally { rmSync(path, { force: true }); }
  };
}

/**
 * The plan read under way now, by any Kiln: the plan file's `reading` while the lock it took is still there and its process is
 * alive. A `reading` left behind by a release whose write failed names no read once the lock is gone, even while its Kiln lives.
 *
 *   await activePlanRead(root)  // { agentId: "claude_code", pid: 4242, … } while another Kiln reads the plan
 */
export async function activePlanRead(root: string): Promise<PlanFile["reading"]> {
  const reading = readPlanFile(root).reading;
  if (!reading) return undefined;
  const content = contentOf(join(root, PLAN_LOCK));
  if (content === undefined) return undefined;
  let named: { pid?: unknown; processStartTime?: unknown } | undefined;
  try { named = JSON.parse(content) as typeof named; } catch { /* An earlier Kiln's lock holds its process id alone. */ }
  if (typeof named === "object" && typeof named?.pid === "number" && (named.pid !== reading.pid || named.processStartTime !== reading.processStartTime)) return undefined;
  return await isProcessLive(reading.pid, reading.processStartTime) ? reading : undefined;
}
