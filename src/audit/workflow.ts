/** Audit routing consumes immutable accepted results, never provider prose or exits. */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import type { PrdRecord, SessionRecord } from "../state/records.js";
import { readSessionRecord } from "../state/records.js";
import { LaunchFailed } from "../session/launch-end.js";
import { claudeConfigFolder } from "../session/transcripts.js";
import { readSkillList } from "../account/model-list.js";
import { cursorSkills } from "../agents/cursor-skills.js";
import { readCodexMetadata } from "../agents/codex-metadata.js";
import { ANTIGRAVITY_ENV, readSkills } from "../agents/antigravity.js";
import { auditCurrentness, type AdmissionContext } from "./admission.js";
import { compareSnapshots } from "./snapshots.js";
import { AuditRefusal, type AuditActivity, type AuditKind, type WorkSnapshot } from "./contracts.js";
import { effectiveAudit, effectiveSnapshot, hasEffectiveResult } from "./effective-result.js";
import { AuditStore, hashBytes } from "./storage.js";
import { preflightKey } from "../state/activity-keys.js";
export { acceptedAudit, classifyAuditReport, countedOutcome, effectiveAudit, effectiveSnapshot, hasEffectiveResult, phasesBeyondInitial, waiveAudit, waiveUnstartedAudit, type AuditReportClass, type AuditWaiverRecorded, type EffectiveAudit } from "./effective-result.js";

export interface ExecutionActivity {
  activityId: string; sequence: number; kind: "requirements" | "implementation" | AuditKind | "final_delivery" | "preflight" | "merge" | "plan_push";
  key: string; phaseId?: string; createdAt: string;
}
export const auditKey = (activity: Pick<AuditActivity, "activityId">) => `audit-${activity.activityId}`;
export const auditLabel = (kind: AuditKind) => kind === "delivery_audit" ? "Delivery audit" : "Test audit";
/** Upgrade only observed history, retaining original timestamps and session paths. */
export function activityHistory(record: PrdRecord, stateDirectory: string): ExecutionActivity[] {
  if (record.activities) return record.activities;
  const observed: Omit<ExecutionActivity, "sequence">[] = [];
  for (const [key, facts] of Object.entries(record.phases)) {
    const sessions = facts.sessionIds.map(id => readSessionRecord(stateDirectory, key, id)).filter((s): s is SessionRecord => !!s);
    const first = sessions.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    const audit = record.completionAudits?.activities.find(a => auditKey(a) === key);
    const preflight = record.preflight?.activities.find(a => preflightKey(a.activityId) === key);
    if (audit) observed.push({ activityId: audit.activityId, kind: audit.kind, key, createdAt: audit.createdAt });
    else if (preflight) observed.push({ activityId: preflight.activityId, kind: "preflight", key, createdAt: preflight.createdAt });
    else if (first) observed.push({ activityId: first.activityId ?? first.sessionId, kind: key === "pr" ? "final_delivery" : "implementation", key, ...(key === "pr" ? {} : { phaseId: key }), createdAt: first.createdAt });
  }
  for (const audit of record.completionAudits?.activities ?? []) if (!observed.some(a => a.activityId === audit.activityId)) observed.push({ activityId: audit.activityId, key: auditKey(audit), kind: audit.kind, createdAt: audit.createdAt });
  record.activities = observed.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((a, i) => ({ ...a, sequence: i + 1 }));
  return record.activities;
}
export function observeActivity(record: PrdRecord, stateDirectory: string, key: string, kind: ExecutionActivity["kind"], at: string, id: string = randomUUID()): ExecutionActivity {
  const history = activityHistory(record, stateDirectory);
  const prior = history.findLast(a => a.key === key);
  if (prior) return prior;
  const activity: ExecutionActivity = { activityId: id, sequence: Math.max(0, ...history.map(a => a.sequence)) + 1, kind, key, ...(kind === "implementation" ? { phaseId: key } : {}), createdAt: at };
  history.push(activity); return activity;
}
/**
 * Reused by every completion entry point and again after repository finalization. Each audit
 * routes on its effective result, so an audit marked complete counts as its report allows
 * (AC-WAIVE-12) and is measured for currentness from its waiver snapshot. A closed kind
 * (Kiln Deliver When Audit Loops Run Out AC-LAST-03) gets no new audit: a closed delivery kind
 * goes on as if its latest audit had passed and were current, and a closed test kind leads to a
 * session of test fixes while the latest settled test activity counts `continue_test`, otherwise
 * to final delivery.
 */
export async function auditNext(context: AdmissionContext): Promise<AuditKind | "continue_test" | "final_delivery"> {
  const state = context.record.completionAudits;
  if (!state) throw new AuditRefusal("missing_evidence", "Completion audit policy is missing; reopen with a compatible Kiln.");
  if (state.policy === "legacy_complete" && context.record.completedAt) return "final_delivery";
  const closed = context.closed ?? { delivery: false, test: false };
  const testAudit = (): "test_audit" | "continue_test" | "final_delivery" => !closed.test ? "test_audit" : latestTestContinues(context) ? "continue_test" : "final_delivery";
  const delivery = state.activities.findLast(a => a.kind === "delivery_audit");
  // With the delivery kind closed and no delivery audit, as at a limit of 0, the test audits are judged
  // as after a delivery audit that passed and is current (Kiln Optional Implementation Steps, "A Limit of 0").
  if (!delivery && !closed.delivery) return "delivery_audit";
  const settled = delivery && effectiveAudit(context.stateDirectory, delivery);
  if (delivery && !closed.delivery && (!settled || settled.outcome !== "passed" || !context.record.phases[auditKey(delivery)]?.doneAt)) return "delivery_audit";
  const tests = state.activities.findLast(a => a.kind === "test_audit" && a.sequence > (delivery?.sequence ?? 0));
  const testResult = tests && effectiveAudit(context.stateDirectory, tests);
  const testSettled = !!testResult && !!context.record.phases[auditKey(tests)]?.doneAt;
  // The test audit's own statement decides whether its changes need a fresh delivery audit (AC-NEUTRAL-06):
  // one that says it changed only tests and records is judged from its own snapshot, not the delivery audit's.
  // A test audit marked complete with no usable report counts as having changed only tests (AC-WAIVE-12).
  if (!closed.delivery && testSettled && testResult.changedImplementation) return "delivery_audit";
  if (delivery && !closed.delivery) {
    // Trusted only when nothing changed between one audit's acceptance and the next one's start, such as a person's edit during a stop.
    const vouchedTests = testSettled && testResult.changedImplementation !== undefined && untouchedBetweenAudits(context, [delivery, ...state.activities.filter(a => a.kind === "test_audit" && a.sequence > delivery.sequence && hasEffectiveResult(a))]);
    if (!vouchedTests && !(await auditCurrentness(context, delivery)).deliveryCurrent) return "delivery_audit";
  }
  if (!tests || !testSettled) return testAudit();
  const current = await auditCurrentness(context, tests);
  if (!closed.delivery && !current.deliveryCurrent) return "delivery_audit";
  if (!current.testsCurrent) return testAudit();
  if (testResult.outcome === "continue_test") return "continue_test";
  return testResult.outcome === "passed" ? "final_delivery" : testAudit();
}
/** Whether the latest settled test audit counts as `continue_test`, so its saved test work is still to be worked through (AC-LAST-03). */
export function latestTestContinues(context: Pick<AdmissionContext, "record" | "stateDirectory">): boolean {
  const latest = context.record.completionAudits?.activities.findLast(a => a.kind === "test_audit" && !!context.record.phases[auditKey(a)]?.doneAt && hasEffectiveResult(a));
  return !!latest && effectiveAudit(context.stateDirectory, latest)?.countedOutcome === "continue_test";
}
/** Whether each audit's checked work is what the next one started from (accepted or waiver snapshot). */
export function untouchedBetweenAudits(context: AdmissionContext, chain: AuditActivity[]): boolean {
  const store = new AuditStore(context.stateDirectory);
  // One completed with no snapshot of the work vouches for nothing.
  if (chain.some(audit => !audit.snapshots.length)) return false;
  return chain.slice(1).every((next, index) => compareSnapshots(context.record, effectiveSnapshot(context.stateDirectory, chain[index]!, store), store.read<WorkSnapshot>(next.snapshots[0]!)).deliveryCurrent);
}
/**
 * A test continuation may follow only a settled test audit whose effective result is `continue_test`,
 * accepted or counted at a waiver (AC-NEUTRAL-05, AC-WAIVE-12).
 */
export function continuablePredecessor(context: Pick<AdmissionContext, "record" | "stateDirectory">): AuditActivity | undefined {
  const predecessor = context.record.completionAudits?.activities.findLast(a => a.kind === "test_audit");
  if (!predecessor || !context.record.phases[auditKey(predecessor)]?.doneAt) return undefined;
  return effectiveAudit(context.stateDirectory, predecessor)?.outcome === "continue_test" ? predecessor : undefined;
}
export interface SkillOptions { agent: string; claude: string; codex?: string; antigravity?: string; cwd: string; env: NodeJS.ProcessEnv; signal: AbortSignal }
export type SkillResolution = { kind: "unanswered"; message: string } | { kind: "found"; skill: NonNullable<AuditActivity["skill"]> } | { kind: "absent"; message: string } | { kind: "unresolvable"; message: string };

/** Discover enabled skills at the launch directory; ambiguity is a visible refusal. */
export async function resolveAuditSkill(options: SkillOptions & { kind: AuditKind }): Promise<NonNullable<AuditActivity["skill"]>> {
  const name = options.kind === "delivery_audit" ? "delivery-audit" : "test-audit";
  const resolved = await resolveSkill({ ...options, name });
  if (resolved.kind === "unanswered") throw new LaunchFailed(resolved.message);
  if (resolved.kind !== "found") throw new Error(resolved.message);
  return resolved.skill;
}

/**
 * One enabled installed skill by name, `<name>` or `enso-method:<name>` (build preflight "When the
 * Preflight Is Due", step 1). Absent: neither name is listed, which is distinct from unresolvable.
 * Unresolvable: both names listed on Claude Code, zero or several distinct real files, or a local file error.
 * An agent that never answered is distinct from all three.
 */
export async function resolveSkill(options: SkillOptions & { name: string }): Promise<SkillResolution> {
  const { name } = options;
  const unanswered = (message: string): SkillResolution => ({ kind: "unanswered", message });
  const unresolvable = (message: string): SkillResolution => ({ kind: "unresolvable", message });
  const absent: SkillResolution = { kind: "absent", message: `Enable exactly one ${name} skill in ${options.cwd}.` };
  let candidates: string[] = [];
  try {
    if (options.agent === "cursor") {
      candidates = [...(cursorSkills([options.cwd], options.env).get(name) ?? [])];
      if (!candidates.length) return absent;
    } else if (options.agent === "antigravity") {
      // Antigravity CLI lists the skills it loads in a folder, each with its path ("Progress steps").
      const listed = await readSkills(options.antigravity ?? "agy", undefined, options.cwd, { ...options.env, ...ANTIGRAVITY_ENV }, options.signal);
      if (!listed) return unanswered(`Kiln couldn't read the skills Antigravity CLI loads in ${options.cwd}.`);
      candidates = listed.filter(skill => [name, `enso-method:${name}`].includes(skill.name)).map(skill => skill.path.endsWith(".md") ? skill.path : join(skill.path, "SKILL.md"));
      if (!candidates.length) return absent;
    } else if (options.agent === "codex") {
      const metadata = await readCodexMetadata({ executable: options.codex, cwd: options.cwd, cwds: [options.cwd], env: options.env, signal: options.signal });
      if (metadata.unanswered) return unanswered(metadata.unanswered);
      if (metadata.blockers.length) return unresolvable(metadata.blockers.join("\n"));
      const entries = (metadata.skills[0]?.entries ?? []).filter(s => s.enabled && [name, `enso-method:${name}`].includes(s.name));
      if (!entries.length) return { kind: "absent", message: `Cannot resolve one enabled installed ${name} source in ${options.cwd}; found 0.` };
      candidates = entries.map(s => s.path);
    } else {
      const enabled = await readSkillList({ claude: options.claude, cwd: options.cwd, env: options.env, signal: options.signal });
      if (!enabled.ok) return unanswered(enabled.error);
      const names = enabled.skills.filter(s => [name, `enso-method:${name}`].includes(s));
      if (!names.length) return absent;
      if (names.length !== 1) return unresolvable(`Enable exactly one ${name} skill in ${options.cwd}.`);
      const config = claudeConfigFolder(options.env);
      if (names[0] === name) {
        for (let root = options.cwd;; root = dirname(root)) {
          const candidate = join(root, ".claude", "skills", name, "SKILL.md");
          if (existsSync(candidate)) { candidates.push(candidate); break; }
          if (dirname(root) === root) break;
        }
        if (!candidates.length && existsSync(join(config, "skills", name, "SKILL.md"))) candidates.push(join(config, "skills", name, "SKILL.md"));
      } else {
        const registry = JSON.parse(readFileSync(join(config, "plugins", "installed_plugins.json"), "utf8")) as { plugins: Record<string, { installPath: string; projectPath?: string }[]> };
        for (const [key, entries] of Object.entries(registry.plugins)) if (key.startsWith("enso-method@")) for (const entry of entries) {
          if (entry.projectPath) { const from = relative(entry.projectPath, options.cwd); if (isAbsolute(from) || from === ".." || from.startsWith(`..${sep}`)) continue; }
          // A directory marketplace is loaded from its directory, not from the install cache the registry names.
          candidates.push(join(directoryPluginRoot(config, key.slice("enso-method@".length)) ?? entry.installPath, "skills", name, "SKILL.md"));
        }
      }
    }
    const paths = [...new Set(candidates.filter(p => existsSync(p)).map(p => realpathSync(p)))];
    if (paths.length !== 1) return unresolvable(`Cannot resolve one enabled installed ${name} source in ${options.cwd}; found ${paths.length}.`);
    return { kind: "found", skill: { name, path: paths[0]!, digest: hashBytes(readFileSync(paths[0]!)) } };
  } catch (error) {
    return unresolvable((error as Error).message);
  }
}

/**
 * The enso-method plugin's folder when its marketplace is a local directory: Claude Code loads its
 * skills from there, while `installed_plugins.json` keeps naming the copy cached at install.
 * Undefined for any other marketplace, or when the marketplace files do not say.
 */
function directoryPluginRoot(config: string, marketplace: string): string | undefined {
  const file = join(config, "plugins", "known_marketplaces.json");
  if (!existsSync(file)) return undefined;
  const known = JSON.parse(readFileSync(file, "utf8")) as Record<string, { source?: { source?: string; path?: string }; installLocation?: string }>;
  const entry = known[marketplace];
  const path = entry?.source?.source === "directory" ? entry.source.path ?? entry.installLocation : undefined;
  if (!path) return undefined;
  const manifestFile = join(path, ".claude-plugin", "marketplace.json");
  if (!existsSync(manifestFile)) return undefined;
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as { plugins?: { name: string; source?: unknown }[] };
  const plugin = manifest.plugins?.find(one => one.name === "enso-method");
  return typeof plugin?.source === "string" ? join(path, plugin.source) : undefined;
}
