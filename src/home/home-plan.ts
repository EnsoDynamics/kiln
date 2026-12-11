// The plan read the home screen starts when it opens (Kiln Requirements Stages AC-PLAN-03;
// technical design "Reading it"). The home process has no engine, so it resolves the Requirements
// stages row's first choice, checks billing and takes the plan lock itself, then runs the same
// read every PRD's Kiln runs. It never starts the read on a metered route: that waits for a PRD's
// billing approval. It belongs to no run.

import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { AgentInfo } from "../agents/metadata.js";
import { resolveSkill } from "../audit/workflow.js";
import { classify, readInventory } from "../billing/inspection.js";
import { modelDefaultsPath, readModelDefaults } from "../models/model-defaults.js";
import { resolveFamily } from "../models/resolver.js";
import { executableAvailable } from "../platform/helper-process.js";
import { isProcessLive, processStartTime } from "../platform/process-start-time.js";
import { launchArguments } from "../session/claude-session.js";
import { bindingsSettled, findFailure, findPlan, methodOf, planEntry, readPlanFile, takePlanLock, updatePlanFile, type RequirementsPlan } from "../requirements/plan.js";
import { runPlanRead } from "../requirements/plan-read.js";

export interface HomePlanOptions {
  repository: string;
  tools: { claude: string; codex?: string };
  env: NodeJS.ProcessEnv;
  /** The home's own state directory, where the agent readers keep what they read. */
  homeState: string;
  /** Only the plan already saved for the installed method: no read is started (`kiln home list` with no home running). */
  knownOnly?: boolean;
  signal: AbortSignal;
}

/** What came of it, for the home list's plan line and for tests. */
export type HomePlanOutcome = "read" | "known" | "failed" | "metered" | "busy" | "unavailable";

/**
 * The outcome, and for a failed read the reason saved for the agent and method this read read (AC-PLAN-05); with a plan known
 * for the repository's installed method, that plan, whose rows and bindings name each line's next step (Kiln Home Next Step).
 */
export interface HomePlanResult { outcome: HomePlanOutcome; failure?: string; plan?: RequirementsPlan }

/**
 *   await readPlanForHome({ repository: "/work/acme-shop", tools, env, homeState, signal })  // { outcome: "read" }
 *   // { outcome: "failed", failure: "Claude Code isn't signed in." }
 */
export async function readPlanForHome(options: HomePlanOptions): Promise<HomePlanResult> {
  const outcome = await readPlan(options);
  return typeof outcome === "string" ? { outcome } : outcome;
}

async function readPlan(options: HomePlanOptions): Promise<HomePlanOutcome | HomePlanResult> {
  const { env, signal, repository } = options;
  const defaultsFile = modelDefaultsPath(env);
  const root = dirname(defaultsFile);
  const defaults = readModelDefaults(defaultsFile);
  if (!defaults.ok) return "unavailable";
  const row = defaults.defaults.rows.requirements;
  const choice = row.first.agentId === "claude_code" && !executableAvailable(options.tools.claude, env) ? row.fallbacks.find(fallback => fallback.agentId !== "claude_code") ?? row.first : row.first;
  const agentId = choice.agentId;
  const found = await resolveSkill({ name: "using-the-enso-method", agent: agentId, cwd: repository, claude: options.tools.claude, ...(options.tools.codex ? { codex: options.tools.codex } : {}), env, signal });
  if (found.kind !== "found") return "unavailable";
  let method: ReturnType<typeof methodOf>;
  try { method = methodOf(found.skill.path, env); } catch { return "unavailable"; }
  const file = readPlanFile(root);
  const known = findPlan(file, agentId, method.fingerprint);
  // A plan saved before Kiln read its display bindings is read again for them, once: a failure is saved on the plan (Kiln Home Next Step).
  if (known && bindingsSettled(known)) return { outcome: "known", plan: known };
  if (known && options.knownOnly) return { outcome: "known", plan: known };
  if (options.knownOnly) return "unavailable";
  const saved = findFailure(file, agentId, method.fingerprint);
  if (saved) return { outcome: "failed", failure: saved.reason };
  if (file.reading && await isProcessLive(file.reading.pid, file.reading.processStartTime)) return known ? { outcome: "known", plan: known } : "busy";
  // A read that couldn't launch is reported and never saved: nothing about the method was learned, so the next scan tries again (AC-PLAN-05).
  // An upgrade for the bindings that fails keeps the rows and saves why, so each scan doesn't read again.
  const failed = (reason: string): HomePlanResult => known ? { outcome: "known", plan: keepWithout(root, agentId, method.fingerprint, reason) ?? known } : { outcome: "failed", failure: reason };
  const info = new AgentInfo({ agentId, executable: options.tools, cwd: repository, claudeCwd: options.homeState, env });
  let launchEnv = env;
  let resolved: ReturnType<typeof resolveFamily>;
  try {
    await info.refreshModels();
    if (signal.aborted) return "unavailable";
    resolved = resolveFamily(choice, { ...(info.state.models ? { models: info.state.models } : {}), ...(info.state.modelListError ? { error: info.state.modelListError } : {}) });
    if (resolved.problem || !resolved.model) return failed(resolved.problem ?? "The Requirements stages choice has no model to read the plan on.");
    if (agentId === "claude_code") {
      const read = await readInventory({ executable: options.tools.claude, cwd: repository, env, args: launchArguments(randomUUID(), resolved.model, resolved.effort), signal });
      const auth = await info.refreshClaudeForLaunch(repository, read.projected, signal);
      const inspection = classify({ cwd: repository, env, read, auth, at: new Date().toISOString() });
      // On a metered route the read waits for a PRD's billing approval (AC-PLAN-03).
      if (inspection.summary.route === "metered") return known ? { outcome: "known", plan: known } : "metered";
      if (inspection.readinessError) return failed(inspection.readinessError);
      launchEnv = inspection.launchEnv;
    }
  } catch (error) {
    if (signal.aborted) return "unavailable";
    return failed(error instanceof Error ? error.message : "Kiln couldn't prepare the plan read.");
  } finally { info.close(); }
  const startedAt = new Date().toISOString();
  const release = await takePlanLock(root, { agentId, fingerprint: method.fingerprint, startedAt, pid: process.pid, processStartTime: await processStartTime(process.pid) ?? "" });
  if (!release) return known ? { outcome: "known", plan: known } : "busy";
  try {
    const result = await runPlanRead({ agentId, choice: { model: resolved.model, modelName: resolved.modelName, ...(resolved.effort ? { effort: resolved.effort } : {}) }, claude: options.tools.claude, ...(options.tools.codex ? { codex: options.tools.codex } : {}), env: launchEnv, root, skillPath: found.skill.path, methodFolder: method.folder, signal });
    const at = new Date().toISOString();
    if (result.ok) {
      // An upgrade attaches the bindings to the saved rows, which a run already on this method holds its cursor against;
      // a read whose stages differ is no upgrade, so its bindings, which follow its own stages, aren't kept.
      if (known) {
        const same = known.stages.length === result.stages.length && known.stages.every((stage, i) => stage.skill === result.stages[i]?.skill);
        if (!same || !result.bindings) return failed(same ? result.bindingsProblem ?? "The plan read gave no evidence for its stages." : "The plan read again for its evidence gave different stages.");
        const bindings = result.bindings;
        const file = updatePlanFile(root, one => { const plan = one.plans[agentId]?.[method.fingerprint]; if (plan) { plan.bindings = bindings; delete plan.bindingsFailure; } });
        return { outcome: "read", plan: findPlan(file, agentId, method.fingerprint) ?? { ...known, bindings } };
      }
      const entry = planEntry(method, result, at);
      updatePlanFile(root, one => {
        (one.plans[agentId] ??= {})[method.fingerprint] = entry;
        delete one.failures[agentId]?.[method.fingerprint];
      });
      return { outcome: "read", plan: entry };
    }
    if (result.stopped) return known ? { outcome: "known", plan: known } : "unavailable";
    if (known) return failed(result.reason);
    updatePlanFile(root, one => { (one.failures[agentId] ??= {})[method.fingerprint] = { reason: result.reason, at }; });
    return { outcome: "failed", failure: result.reason };
  } finally { release(); }
}

/** Saves why a known plan's bindings couldn't be read, keeping its rows, and gives the plan as saved. */
function keepWithout(root: string, agentId: string, fingerprint: string, reason: string): RequirementsPlan | undefined {
  const file = updatePlanFile(root, one => { const plan = one.plans[agentId]?.[fingerprint]; if (plan) plan.bindingsFailure = { reason, at: new Date().toISOString() }; });
  return findPlan(file, agentId, fingerprint);
}
