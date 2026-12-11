// The plan read the home screen starts when it opens (Kiln Requirements Stages AC-PLAN-03;
// technical design "Reading it"). The home process has no engine, so it resolves the Requirements
// stages row's choice as one-model mode and the fallback policy give it, checks each position's
// readiness and billing, and takes the plan lock itself, then runs the same read every PRD's Kiln
// runs (Kiln Cursor CLI and Ordered Fallbacks, "Delivery and evidence"). It never starts the read
// on a metered route: that waits for a PRD's billing approval. It belongs to no run.

import { randomBytes, randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { AgentInfo, cursorAccountOf, type AgentAccount } from "../agents/metadata.js";
import { readCodexMetadata } from "../agents/codex-metadata.js";
import { readAccount } from "../account/claude-account.js";
import { resolveSkill } from "../audit/workflow.js";
import { codexBillingSummary } from "../billing/codex.js";
import { inspectCursor } from "../billing/cursor.js";
import { classify, readInventory, type BillingSummary, type Inspection } from "../billing/inspection.js";
import { codexCredential, providerTerms } from "../billing/provider-terms.js";
import { emptySpending, reviewSpending } from "../billing/spending.js";
import { fallbackView, installRemedy, type FallbackView } from "../engine/activity-models.js";
import { cursorChoice } from "../models/cursor-choice.js";
import { fallbackInForce, modelDefaultsPath, readModelDefaults } from "../models/model-defaults.js";
import { chooseRoute, toDecisionChoice, type RouteCandidate } from "../models/ordered-route.js";
import { configuredFallbacks, resolveNotStarted, type ModelList, type ResolvedChoice } from "../models/resolver.js";
import { everyThreshold } from "../models/thresholds.js";
import { executableAvailable } from "../platform/helper-process.js";
import { isProcessLive, processStartTime } from "../platform/process-start-time.js";
import { cursorParent, CURSOR_PARENT_UNQUALIFIED } from "../session/cursor-admission.js";
import { launchArguments } from "../session/claude-session.js";
import { AGENT_IDS, AGENT_NAMES, type AgentId, type SessionRecord } from "../state/records.js";
import { findFailure, findPlan, methodOf, planRanOn, readPlanFile, takePlanLock, updatePlanFile } from "../requirements/plan.js";
import { runPlanRead } from "../requirements/plan-read.js";

export interface HomePlanOptions {
  repository: string;
  tools: { claude: string; codex?: string; cursor?: string };
  env: NodeJS.ProcessEnv;
  /** The home's own state directory, where the agent readers keep what they read. */
  homeState: string;
  signal: AbortSignal;
}

/** What came of it, for the home list's plan line and for tests. */
export type HomePlanOutcome = "read" | "known" | "failed" | "metered" | "busy" | "unavailable";

/**
 * The outcome, and for a failed read the reason saved for the agent and method this read read
 * (AC-PLAN-05). `agent` and `fallback`: the agent a read ran on, and why it ran on a fallback or
 * kept its first choice although a limit opened the list (AC-MODEL-06).
 */
export interface HomePlanResult { outcome: HomePlanOutcome; failure?: string; agent?: string; fallback?: FallbackView }

/**
 *   await readPlanForHome({ repository: "/work/acme-shop", tools, env, homeState, signal })  // { outcome: "read" }
 *   // { outcome: "failed", failure: "Claude Code isn't signed in." }
 */
export async function readPlanForHome(options: HomePlanOptions): Promise<HomePlanResult> {
  const outcome = await readPlan(options);
  return typeof outcome === "string" ? { outcome } : outcome;
}

/** A position's problem when its billing needs a PRD's approval, which the home screen can't give. */
const NEEDS_APPROVAL = "Its billing needs a PRD's approval first.";

async function readPlan(options: HomePlanOptions): Promise<HomePlanOutcome | HomePlanResult> {
  const { env, signal, repository } = options;
  const defaultsFile = modelDefaultsPath(env);
  const root = dirname(defaultsFile);
  const read = readModelDefaults(defaultsFile);
  if (!read.ok) return "unavailable";
  const defaults = read.defaults;
  const tools = options.tools;
  const executable: Record<AgentId, string | undefined> = { claude_code: tools.claude, codex: tools.codex, cursor: tools.cursor };
  const installed = (agentId: AgentId) => !!executable[agentId] && executableAvailable(executable[agentId]!, env);
  const savedCursorChoices = () => [defaults.oneModel, ...Object.values(defaults.rows).flatMap(row => [row.first, ...row.fallbacks])].flatMap(value => { const one = value && cursorChoice(value); return one ? [one] : []; });
  const infos = new Map(AGENT_IDS.filter(installed).map(agentId => [agentId, new AgentInfo({ agentId, executable: tools, cwd: repository, claudeCwd: options.homeState, env, ...(agentId === "cursor" ? { savedCursorChoices } : {}) })]));
  try {
    await Promise.all([...infos.values()].map(info => info.refreshModels()));
    if (signal.aborted) return "unavailable";
    const lists: Partial<Record<AgentId, ModelList>> = Object.fromEntries(AGENT_IDS.map(agentId => {
      const state = infos.get(agentId)?.state;
      return [agentId, state ? { installed: true, models: state.models, error: state.modelListError } : { installed: false, error: installRemedy(agentId) }];
    }));
    // The Requirements stages row's choice as the settings in force give it, one-model mode included (AC-CHOICE-01).
    const resolved = resolveNotStarted({ defaults, source: "defaults", row: "requirements", claudeCodeInstalled: installed("claude_code"), lists });
    const first = { ...(resolved.everything?.first ?? resolved), slot: resolved.substituteSlot ?? 0 };
    const policy = fallbackInForce(defaults);
    const thresholds = everyThreshold(defaults.fallback.thresholds);
    const alternatives = policy === "never" ? [] : configuredFallbacks({ defaults, row: "requirements", lists }, first);

    // The plan already known for the agent the row names needs no route. An agent that can't be used there is left to the route.
    const tentative = installed(resolved.agentId) ? await lookup(options, root, resolved.agentId) : {};
    if (tentative.outcome && tentative.outcome !== "unavailable") return tentative.outcome;

    // Each position's readiness and billing, read for this read, then the route the policy picks (AC-ROUTE-01, AC-ROUTE-02, AC-SPEND-02).
    const key = randomBytes(32).toString("hex");
    const billed = new Map<number, { inspection: Inspection; summary: BillingSummary }>();
    const candidate = async (position: ResolvedChoice & { slot: number }): Promise<RouteCandidate> => {
      const choice = toDecisionChoice(position);
      const usage = { agentId: position.agentId, model: choice.model, account: undefined as AgentAccount | undefined, models: infos.get(position.agentId)?.state.models };
      const problem = await (async (): Promise<string | undefined> => {
        if (!installed(position.agentId)) return installRemedy(position.agentId);
        if (position.problem) return position.problem;
        if (position.agentId === "cursor" && !cursorParent(position.launchSpec)) return CURSOR_PARENT_UNQUALIFIED;
        if (!position.model) return `${AGENT_NAMES[position.agentId]}'s model list doesn't offer ${position.modelName}.`;
        const inspection = await inspect(options, executable, infos, position);
        const summary = inspection.summary;
        summary.spending = reviewSpending(key, emptySpending(), inspection.evidence ?? providerTerms(inspection));
        if (inspection.readinessError) return inspection.readinessError;
        // Usage is read whatever the billing says, so a first choice over its limit opens the list as a launch's does.
        if (policy === "threshold") usage.account = await usageOf(options, infos, position.agentId, inspection);
        // A separate charge is approved for a PRD, which the home screen has none of; any other route that isn't permitted is refused.
        if (summary.route === "metered" || summary.spending.charges.some(charge => charge.required === "paid")) return NEEDS_APPROVAL;
        if (!summary.spending.permitted) return summary.spending.unavailable ?? "Check the account's billing in a PRD's Accounts card before Kiln reads the plan.";
        billed.set(position.slot, { inspection, summary });
        return undefined;
      })();
      return { ...choice, slot: position.slot, usage, ...(problem ? { problem } : {}) };
    };
    const candidates = await Promise.all([first, ...alternatives].map(candidate));
    if (signal.aborted) return "unavailable";
    const route = chooseRoute(policy, thresholds, candidates[0]!, candidates.slice(1));
    const picked = route.choice;
    // A blocked first choice keeps its wait or stop: a billing approval it needs waits for a PRD's (AC-PLAN-03).
    const problem = route.problem ?? (route.fallback?.used ? undefined : picked.problem);
    if (problem) {
      // Always with every configured fallback waiting on approval waits too; any other stop is the read's failure.
      const exhausted = policy === "everything" && candidates.length > 1;
      const approvals = exhausted ? candidates.slice(1).every(one => one.problem === NEEDS_APPROVAL) : picked.problem === NEEDS_APPROVAL;
      return approvals ? "metered" : failed(problem);
    }
    const decided = route.fallback ? { fallback: fallbackView(route.fallback, resolved.from) } : {};
    const shown = route.fallback && (route.fallback.used || route.fallback.limit) ? { agent: AGENT_NAMES[picked.agentId], ...decided } : {};
    const found = picked.agentId === resolved.agentId && tentative.method ? tentative : await lookup(options, root, picked.agentId);
    if (found.outcome) return found.outcome;
    const { inspection, summary } = billed.get(picked.slot)!;
    const launch: NonNullable<SessionRecord["launch"]> = { from: resolved.from, ...(route.fallback ? { fallback: route.fallback } : {}) };
    const startedAt = new Date().toISOString();
    const release = await takePlanLock(root, { agentId: picked.agentId, fingerprint: found.method!.fingerprint, startedAt, pid: process.pid, processStartTime: await processStartTime(process.pid) ?? "" });
    if (!release) return "busy";
    try {
      const result = await runPlanRead({ agentId: picked.agentId, choice: { model: picked.model, modelName: picked.modelName, ...(picked.effort ? { effort: picked.effort } : {}), ...(picked.launchSpec ? { launchSpec: picked.launchSpec } : {}) },
        claude: tools.claude, ...(tools.codex ? { codex: tools.codex } : {}), ...(tools.cursor ? { cursor: tools.cursor } : {}), env: inspection.launchEnv, root, skillPath: found.skillPath!, methodFolder: found.method!.folder, signal, launch, billing: summary });
      const at = new Date().toISOString();
      const fingerprint = found.method!.fingerprint;
      if (result.ok) {
        updatePlanFile(root, one => {
          (one.plans[picked.agentId] ??= {})[fingerprint] = { methodUpdatedAt: found.method!.updatedAt, readAt: at, usedAt: at, stages: result.stages, reviewSkill: result.reviewSkill, ...planRanOn(picked.agentId, launch) };
          delete one.failures[picked.agentId]?.[fingerprint];
        });
        return { outcome: "read", ...shown };
      }
      if (result.stopped) return "unavailable";
      updatePlanFile(root, one => { (one.failures[picked.agentId] ??= {})[fingerprint] = { reason: result.reason, at }; });
      return { outcome: "failed", failure: result.reason, ...shown };
    } finally { release(); }
  } catch (error) {
    if (signal.aborted) return "unavailable";
    return failed(error instanceof Error ? error.message : "Kiln couldn't prepare the plan read.");
  } finally { for (const info of infos.values()) info.close(); }
}

/** A read that couldn't launch is reported and never saved: nothing about the method was learned, so the next scan tries again (AC-PLAN-05). */
const failed = (reason: string): HomePlanResult => ({ outcome: "failed", failure: reason });

/** The method as one agent has it installed, and whether its plan is known, failed or being read already. */
async function lookup(options: HomePlanOptions, root: string, agentId: AgentId): Promise<{ outcome?: HomePlanOutcome | HomePlanResult; method?: ReturnType<typeof methodOf>; skillPath?: string }> {
  const { tools, env, signal, repository } = options;
  const found = await resolveSkill({ name: "using-the-enso-method", agent: agentId, cwd: repository, claude: tools.claude, ...(tools.codex ? { codex: tools.codex } : {}), env, signal });
  if (found.kind !== "found") return { outcome: "unavailable" };
  let method: ReturnType<typeof methodOf>;
  try { method = methodOf(found.skill.path, env); } catch { return { outcome: "unavailable" }; }
  const file = readPlanFile(root);
  const known = findPlan(file, agentId, method.fingerprint);
  // A plan read on a fallback still says why (AC-MODEL-06).
  if (known) return { outcome: known.ranOn ? { outcome: "known", agent: AGENT_NAMES[known.ranOn.agentId], fallback: fallbackView(known.ranOn.fallback, known.ranOn.from) } : "known" };
  const saved = findFailure(file, agentId, method.fingerprint);
  if (saved) return { outcome: { outcome: "failed", failure: saved.reason } };
  if (file.reading && await isProcessLive(file.reading.pid, file.reading.processStartTime)) return { outcome: "busy" };
  return { method, skillPath: found.skill.path };
}

/** One position's billing, read as a launch reads it. */
async function inspect(options: HomePlanOptions, executable: Record<AgentId, string | undefined>, infos: Map<AgentId, AgentInfo>, position: ResolvedChoice): Promise<Inspection> {
  const { env, signal, repository } = options;
  if (position.agentId === "cursor") return inspectCursor(executable.cursor!, repository, env, signal, position.launchSpec ?? position.model ?? "");
  if (position.agentId === "codex") {
    const metadata = await readCodexMetadata({ executable: executable.codex, cwd: repository, cwds: [repository], env, signal, subscriptionContinuation: true });
    const summary = codexBillingSummary(metadata.account);
    const readinessError = metadata.blockers.join(" ") || (metadata.account.accountReadFailed ? "Could not read Codex account. Check codex login in a terminal." : undefined);
    return { summary, identity: codexCredential(summary, env), launchEnv: env, ...(readinessError ? { readinessError } : {}) };
  }
  const inventory = await readInventory({ executable: executable.claude_code!, cwd: repository, env, args: launchArguments(randomUUID(), position.model!, position.effort), signal });
  const auth = await infos.get("claude_code")!.refreshClaudeForLaunch(repository, inventory.projected, signal);
  return classify({ cwd: repository, env, read: inventory, auth, at: new Date().toISOString() });
}

/** One agent's usage, read for this read: the threshold policy decides on it (AC-ROUTE-01). */
async function usageOf(options: HomePlanOptions, infos: Map<AgentId, AgentInfo>, agentId: AgentId, inspection: Inspection): Promise<AgentAccount | undefined> {
  if (agentId === "cursor") return inspection.cursorUsage && cursorAccountOf(inspection.cursorUsage);
  if (agentId === "codex") { await infos.get("codex")!.refresh([options.repository]); return infos.get("codex")!.state.account; }
  const account = await readAccount({ claude: options.tools.claude, cwd: options.homeState, env: inspection.launchEnv, signal: options.signal, usageTimeoutMs: 5_000 });
  return { ...account, agentId: "claude_code" };
}
