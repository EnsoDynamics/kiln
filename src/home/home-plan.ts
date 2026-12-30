// The plan read the home screen starts when it opens (Kiln Requirements Stages AC-PLAN-03;
// technical design "Reading it"). The home process has no engine, so it resolves the Requirements
// stages row's choice as one-model mode and the fallback policy give it, checks each position's
// readiness and billing, and takes the plan lock itself, then runs the same read every PRD's Kiln
// runs (Kiln Cursor CLI and Ordered Fallbacks, "Delivery and evidence"). It never starts the read
// on a metered route: that waits for a PRD's billing approval. It belongs to no run.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { AgentInfo, cursorAccountOf, type AgentAccount } from "../agents/metadata.js";
import { METHOD_ENTRY_SKILL, readCodexMetadata } from "../agents/codex-metadata.js";
import { readAccount } from "../account/claude-account.js";
import { resolveSkill } from "../audit/workflow.js";
import { codexBillingSummary } from "../billing/codex.js";
import { inspectCursor } from "../billing/cursor.js";
import { classify, readInventory, type BillingSummary, type Inspection } from "../billing/inspection.js";
import { codexCredential, providerTerms } from "../billing/provider-terms.js";
import { emptySpending, reviewSpending } from "../billing/spending.js";
import { installRemedy, launchRecord, planReadRoute, type PlanReadRoute } from "../engine/activity-models.js";
import { cursorChoice } from "../models/cursor-choice.js";
import { fallbackInForce, modelDefaultsPath, modelModeOf, namesAntigravity, readModelDefaults, settingsRevision } from "../models/model-defaults.js";
import { chooseRoute, passedOver, toDecisionChoice, type RouteCandidate } from "../models/ordered-route.js";
import { configuredFallbacks, resolveNotStarted, startChoice, type ModelList, type ResolvedChoice } from "../models/resolver.js";
import { everyThreshold } from "../models/thresholds.js";
import { executableAvailable } from "../platform/helper-process.js";
import { processStartTime } from "../platform/process-start-time.js";
import { cursorParent, CURSOR_PARENT_UNQUALIFIED } from "../session/cursor-admission.js";
import { launchArguments } from "../session/claude-session.js";
import { AGENT_IDS, AGENT_NAMES, type AgentId } from "../state/records.js";
import { activePlanRead, bindingsSettled, findFailure, findPlan, methodOf, planEntry, planRanOn, readPlanFile, takePlanLock, updatePlanFile, type PlanFailure, type PlanFile, type PlanRanOn, type RequirementsPlan } from "../requirements/plan.js";
import { runPlanRead } from "../requirements/plan-read.js";
import { inspectAntigravity } from "../billing/antigravity.js";

export interface HomePlanOptions {
  repository: string;
  tools: { claude: string; codex?: string; cursor?: string; antigravity?: string };
  env: NodeJS.ProcessEnv;
  /** The home's own state directory, where the agent readers keep what they read. */
  homeState: string;
  /** Only the plan already saved for the installed method: no read is started (`kiln home list` with no home running). */
  knownOnly?: boolean;
  /** With `knownOnly`, also the plan an earlier read made on a fallback, when the first choice's agent has none, or one whose display bindings are still to be read: `kiln home list` reads no usage to pick the route with. */
  fallbackPlans?: boolean;
  /** Home can observe the cache and its live read while it waits to exit. Rechecked before launching a session. */
  canStart?: () => boolean;
  /** The route an earlier read was refused on (`refusedOn`): while it resolves the same, the provider isn't asked again. */
  refused?: HomePlanResult;
  /** Called as a read starts, with what it runs on. */
  reading?: (route: HomePlanRoute) => void;
  signal: AbortSignal;
}

/** What a read ran on and why, with the agent named as the home list names it. */
export type HomePlanRoute = Omit<PlanReadRoute, "ranOnAgent"> & { agent?: string };

/** What came of it, for the home list's plan line and for tests. */
export type HomePlanOutcome = "read" | "known" | "failed" | "metered" | "busy" | "unavailable";

/**
 * The outcome, and for a failed read the reason saved for the agent and method this read read (AC-PLAN-05); with a plan known
 * for the repository's installed method, that plan, whose rows and bindings name each line's next step (Kiln Home Next Step).
 * A plan read again for its display bindings keeps its rows: the outcome is `known`, with why the read for them failed or waits.
 * The route: what the read ran on, and why it ran on a fallback, kept its first choice although a limit opened the list, or ran
 * on Codex because Claude Code isn't installed (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-06, AC-ROUTE-04).
 */
export interface HomePlanResult extends HomePlanRoute {
  outcome: HomePlanOutcome;
  failure?: string;
  plan?: RequirementsPlan;
  /** The read waits for a PRD's billing approval. */
  waitsForBilling?: true;
  /** No read is saved for it, so one starts once what held it changes (AC-CHOICE-01, AC-SPEND-01). */
  held?: true;
  /** The route as it stood when its provider refused the read. */
  refusedOn?: string;
}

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
  if (!read.ok) return { outcome: "failed", failure: read.reason, held: true };
  const revision = settingsRevision({ defaultsPath: defaultsFile });
  const defaults = read.defaults;
  const tools = options.tools;
  const executable: Record<AgentId, string | undefined> = { claude_code: tools.claude, codex: tools.codex, cursor: tools.cursor, antigravity: tools.antigravity };
  const installed = (agentId: AgentId) => !!executable[agentId] && executableAvailable(executable[agentId]!, env);
  // What this computer starts with while no model choice is saved: under it one model runs everything and no fallback is in force (Kiln Antigravity CLI AC-CHOOSE-06).
  const starts = startChoice(Object.fromEntries(AGENT_IDS.map(agentId => [agentId, { installed: installed(agentId) }])));
  const policy = fallbackInForce({ ...defaults, mode: modelModeOf(defaults, starts) });
  // The Requirements stages row's choice as the settings in force give it, one-model mode included (AC-CHOICE-01).
  const choices = (lists: Partial<Record<AgentId, ModelList>>) => {
    const resolved = resolveNotStarted({ defaults, source: "defaults", row: "requirements", claudeCodeInstalled: installed("claude_code"), lists });
    const first = { ...(resolved.everything?.first ?? resolved), slot: resolved.substituteSlot ?? 0 };
    return { resolved, first, alternatives: policy === "never" ? [] : configuredFallbacks({ defaults, row: "requirements", lists }, first) };
  };
  const missing = (agentId: AgentId): ModelList => ({ installed: false, error: installRemedy(agentId) });

  // The plan already known for the agent the row names needs no route and no model list. An agent that can't be used there is left to the route.
  const named = choices(Object.fromEntries(AGENT_IDS.map(agentId => [agentId, installed(agentId) ? { installed: true, pending: true } : missing(agentId)])));
  const tentative: Lookup = installed(named.resolved.agentId) ? await lookup(options, root, named.resolved.agentId) : {};
  const launchHeld = () => options.canStart?.() === false;
  if (options.knownOnly || launchHeld()) {
    const own: HomePlanResult = tentative.outcome ?? (tentative.known ? knownResult(tentative.known.plan) : tentative.missing ? { outcome: "failed", failure: tentative.missing, held: true } : { outcome: "unavailable" });
    if (own.outcome === "busy" || options.knownOnly && !options.fallbackPlans || own.plan && bindingsSettled(own.plan)) return own;
    if (!options.knownOnly) {
      // An observed read may be on a fallback even when the first choice couldn't be looked up.
      const holder = await activePlanRead(root);
      if (holder) return busyResult(holder.ranOn, own.plan);
    }
    let failure: HomePlanResult | undefined = own.failure ? own : undefined;
    for (const { agentId } of named.alternatives) {
      const other = installed(agentId) ? (await lookup({ ...options, knownOnly: true }, root, agentId)).outcome : undefined;
      if (other?.fallback?.used && other.plan && (!own.plan || bindingsSettled(other.plan))) return other;
      if (other?.fallback?.used && other.outcome === "failed") failure ??= other;
    }
    const answer = own.plan ? own : failure ?? own;
    if (!options.knownOnly && (answer.outcome === "unavailable" || answer.plan && !bindingsSettled(answer.plan))) return { ...answer, held: true };
    return answer;
  }
  if (tentative.outcome) return tentative.outcome;

  // A plan saved before Kiln read its display bindings is read again for them, once. When that comes to nothing its rows stand,
  // and a failure is saved on the plan, so each scan doesn't read again (Kiln Home Next Step).
  let kept: KnownPlan | undefined = tentative.known;
  // What came of that read is said beside those rows (AC-MODEL-06).
  const beside = (result: HomePlanResult): HomePlanResult => kept && !result.plan
    ? { ...result, outcome: result.outcome === "busy" ? "busy" : "known", plan: kept.plan } : result;
  // A read that couldn't launch, or that its provider refused, is reported and never saved: nothing about the method was learned, so it is tried again (AC-PLAN-05).
  const held = (reason: string, refusal?: Refusal): HomePlanResult => beside({ outcome: "failed", failure: reason, held: true, ...(refusal ? { ...homeRoute(refusal.ranOn), refusedOn: refusal.route } : {}) });
  const waits = (refusal?: Refusal): HomePlanResult => beside({ outcome: "metered", waitsForBilling: true, held: true, ...(refusal ? { failure: refusal.reason, ...homeRoute(refusal.ranOn), refusedOn: refusal.route } : {}) });
  const savedCursorChoices = () => [defaults.oneModel, ...Object.values(defaults.rows).flatMap(row => [row.first, ...row.fallbacks])].flatMap(value => { const one = value && cursorChoice(value); return one ? [one] : []; });
  // Antigravity CLI is read only when a choice names it, so work that doesn't never waits on it (Kiln Antigravity CLI AC-CHOOSE-07).
  const readNow = (agentId: AgentId) => installed(agentId) && (agentId !== "antigravity" || namesAntigravity(defaults) || starts?.agentId === "antigravity");
  const infos = new Map(AGENT_IDS.filter(readNow).map(agentId => [agentId, new AgentInfo({ agentId, executable: tools, cwd: repository, claudeCwd: options.homeState, env, ...(agentId === "cursor" ? { savedCursorChoices } : {}) })]));
  try {
    await Promise.all([...infos.values()].map(info => info.refreshModels()));
    if (signal.aborted) return "unavailable";
    const lists: Partial<Record<AgentId, ModelList>> = Object.fromEntries(AGENT_IDS.map(agentId => {
      const state = infos.get(agentId)?.state;
      return [agentId, state ? { installed: true, models: state.models, error: state.modelListError } : missing(agentId)];
    }));
    const { resolved, first, alternatives } = choices(lists);
    const thresholds = everyThreshold(defaults.fallback.thresholds);

    // Each position's readiness and billing, read for this read, then the route the policy picks (AC-ROUTE-01, AC-ROUTE-02, AC-SPEND-02).
    const key = randomBytes(32).toString("hex");
    const billed = new Map<number, { inspection: Inspection; summary: BillingSummary }>();
    const candidate = async (position: ResolvedChoice & { slot: number }): Promise<RouteCandidate> => {
      const choice = toDecisionChoice(position);
      const usage = { agentId: position.agentId, model: choice.model, account: undefined as AgentAccount | undefined, models: infos.get(position.agentId)?.state.models };
      const problem = await (async (): Promise<string | undefined> => {
        if (!installed(position.agentId)) return installRemedy(position.agentId);
        const state = infos.get(position.agentId)!.state;
        if (position.agentId !== "claude_code" && state.blockers.length) return state.blockers.join(" ");
        if (position.problem) return position.problem;
        if (position.agentId === "cursor" && !cursorParent(position.launchSpec)) return CURSOR_PARENT_UNQUALIFIED;
        if (!position.model) return `${AGENT_NAMES[position.agentId]}'s model list doesn't offer ${position.modelName}.`;
        // A fallback reads its own copy of the method, so one without it is passed over (AC-ROUTE-05).
        const own = position.slot === first.slot ? undefined : await lookup(options, root, position.agentId);
        if (own?.missing) return own.missing;
        const inspection = await inspect(options, executable, infos, position);
        const summary = inspection.summary;
        summary.spending = reviewSpending(key, emptySpending(), inspection.evidence ?? providerTerms(inspection));
        if (inspection.readinessError) return inspection.readinessError;
        // Usage is read whatever the billing says, so a first choice over its limit opens the list as a launch's does.
        if (policy === "threshold") usage.account = await usageOf(options, infos, position.agentId, inspection);
        // A route Kiln can't identify has nothing to approve: its reason is the one shown.
        if (summary.spending.unavailable) return summary.spending.unavailable;
        // A separate charge is approved for a PRD, which the home screen has none of; any other route that isn't permitted is refused.
        if (summary.spending.charges.some(charge => charge.required === "paid")) return NEEDS_APPROVAL;
        if (!summary.spending.permitted) return "Check the account's billing in a PRD's Accounts card before Kiln reads the plan.";
        billed.set(position.slot, { inspection, summary });
        return undefined;
      })();
      return { ...choice, slot: position.slot, usage, ...(problem ? { problem } : {}) };
    };
    const candidates = await Promise.all([first, ...alternatives].map(candidate));
    if (signal.aborted) return "unavailable";
    const routeNow = JSON.stringify([policy, thresholds, ...candidates.map(one => [one.slot, one.agentId, one.launchSpec ?? one.model, one.effort, one.problem, billed.get(one.slot)?.inspection.identity])]);
    const routeHash = createHash("sha256").update(routeNow).digest("hex");
    if (options.refused?.refusedOn === routeHash) return options.refused;
    let route = chooseRoute(policy, thresholds, candidates[0]!, candidates.slice(1));
    const attempted: number[] = [];
    // Each pass is one attempt; only a definitive pre-work refusal moves to the next permitted position, as a launch's does (AC-ROUTE-03).
    for (let refusal: Refusal | undefined; ;) {
      if (signal.aborted) return "unavailable";
      if (launchHeld()) return beside({ outcome: "unavailable", held: true });
      const picked = route.choice;
      // A blocked first choice keeps its wait or stop: a billing approval it needs waits for a PRD's (AC-PLAN-03).
      const problem = route.problem ?? (route.fallback?.used ? undefined : picked.problem);
      if (problem) {
        // A list with no position that can run waits when an untried one needs only that approval; any other stop is the read's failure.
        const untried = refusal ? candidates.filter(one => one.slot > Math.max(...attempted)) : policy === "everything" && candidates.length > 1 ? candidates.slice(1) : [picked];
        return untried.some(one => one.problem === NEEDS_APPROVAL) ? waits(refusal) : held(problem, refusal);
      }
      const found = picked.agentId === resolved.agentId && tentative.method ? tentative : await lookup(options, root, picked.agentId);
      if (found.missing) return held(found.missing, refusal);
      if (found.outcome) return beside(found.outcome);
      const method = found.method!;
      const { fingerprint } = method;
      const { inspection, summary } = billed.get(picked.slot)!;
      attempted.push(picked.slot);
      const launch = { ...launchRecord(resolved), ...(route.fallback ? { fallback: route.fallback } : {}), attemptedSlots: [...attempted] };
      if (!route.fallback) delete launch.fallback;
      const choice = toDecisionChoice(picked);
      const ranOn = planRanOn(choice, launch);
      const startedAt = new Date().toISOString();
      const release = await takePlanLock(root, { agentId: picked.agentId, fingerprint, startedAt, pid: process.pid, processStartTime: await processStartTime(process.pid) ?? "", ranOn });
      if (!release) return beside(busyResult(readPlanFile(root).reading?.ranOn));
      try {
        // Another Kiln may have read it while this one chose its route and waited for the lock: what it saved stands (AC-ROUTE-03).
        const now = readPlanFile(root);
        const landed = savedAnswer(now, picked.agentId, fingerprint);
        if (landed) return beside(landed);
        const plan = findPlan(now, picked.agentId, fingerprint);
        kept = plan ? { agentId: picked.agentId, fingerprint, plan } : kept;
        if (signal.aborted) return "unavailable";
        if (launchHeld()) return beside({ outcome: "unavailable", held: true });
        options.reading?.(homeRoute(ranOn));
        const result = await runPlanRead({ agentId: picked.agentId, choice: { ...choice, ...(picked.agentId === "antigravity" ? { base: infos.get("antigravity")?.state.models?.find(entry => entry.value === choice.model)?.resolvedModel } : {}) }, claude: tools.claude, ...(tools.codex ? { codex: tools.codex } : {}), ...(tools.cursor ? { cursor: tools.cursor } : {}), ...(tools.antigravity ? { antigravity: tools.antigravity } : {}), ...(infos.get("antigravity")?.sandboxProblem ? { withoutSandbox: true } : {}), env: inspection.launchEnv, root, skillPath: found.skillPath!, methodFolder: method.folder, signal, launch, billing: summary });
        const at = new Date().toISOString();
        const failed = (reason: string): HomePlanResult => {
          const failure: PlanFailure = { reason, at, ranOn };
          // Only the kept plan's own agent failing marks it: another agent's failed read is saved under that agent.
          const file = updatePlanFile(root, one => { const own = one.plans[picked.agentId]?.[fingerprint]; if (own) own.bindingsFailure = failure; else (one.failures[picked.agentId] ??= {})[fingerprint] = failure; });
          const own = findPlan(file, picked.agentId, fingerprint);
          return own ? knownResult(own) : beside(failedResult(failure));
        };
        if (result.ok) {
          // An upgrade attaches the bindings to the saved rows, which a run already on this method holds its cursor against;
          // a read whose stages differ is no upgrade, so its bindings, which follow its own stages, aren't kept.
          if (plan) {
            const same = plan.stages.length === result.stages.length && plan.stages.every((stage, i) => stage.skill === result.stages[i]?.skill);
            if (!same || !result.bindings) return failed(same ? result.bindingsProblem ?? "The plan read gave no evidence for its stages." : "The plan read again for its evidence gave different stages.");
            const bindings = result.bindings;
            const upgrade = (one: RequirementsPlan) => { one.bindings = bindings; delete one.bindingsFailure; one.ranOn = ranOn; return one; };
            const file = updatePlanFile(root, one => { const saved = one.plans[picked.agentId]?.[fingerprint]; if (saved) upgrade(saved); });
            return planResult("read", findPlan(file, picked.agentId, fingerprint) ?? upgrade({ ...plan }));
          }
          const entry: RequirementsPlan = { ...planEntry(method, result, at), ranOn };
          updatePlanFile(root, one => {
            (one.plans[picked.agentId] ??= {})[fingerprint] = entry;
            delete one.failures[picked.agentId]?.[fingerprint];
          });
          return planResult("read", entry);
        }
        if (result.stopped) return beside({ outcome: "unavailable" });
        if (!result.refused) return failed(result.reason);
        refusal = { reason: result.reason, ranOn, route: routeHash };
        // Settings saved since the route was chosen are decided on afresh, as a launch's are.
        if (settingsRevision({ defaultsPath: defaultsFile }) !== revision) return held(result.reason, { ...refusal, route: "" });
        const passed = passedOver(policy, candidates[0]!, candidates.slice(1), { slot: picked.slot, attempted, fallback: route.fallback }, result.refused.runs.at(-1)!.preWorkRefusal!);
        if (!passed) return held(result.reason, refusal);
        route = chooseRoute(policy, thresholds, candidates[0]!, candidates.slice(1), passed);
      } finally { release(); }
    }
  } catch (error) {
    if (signal.aborted) return "unavailable";
    return held(error instanceof Error ? error.message : "Kiln couldn't prepare the plan read.");
  } finally { for (const info of infos.values()) info.close(); }
}

/** A plan saved for one agent's copy of the method. */
interface KnownPlan { agentId: AgentId; fingerprint: string; plan: RequirementsPlan }
/** A read its provider refused before any work: why, what it ran on, and the route it was refused on. */
interface Refusal { reason: string; ranOn: PlanRanOn; route: string }
/** `outcome` when the plan file already answers; `missing` when the agent has no copy of the method Kiln can read; otherwise the method to read, and the plan saved for it whose display bindings are still to be read. */
interface Lookup { outcome?: HomePlanResult; missing?: string; method?: ReturnType<typeof methodOf>; skillPath?: string; known?: KnownPlan }

/** What a plan read runs on, as the home list names it. */
export const homeRoute = (ranOn: PlanRanOn | undefined): HomePlanRoute => {
  const { ranOnAgent, ...route } = planReadRoute(ranOn);
  return { ...(ranOnAgent ? { agent: ranOnAgent } : {}), ...route };
};
const failedResult = (failure: PlanFailure): HomePlanResult => ({ outcome: "failed", failure: failure.reason, ...homeRoute(failure.ranOn) });
/** A plan with what read it and why; one whose display bindings couldn't be read says that read's reason too (AC-MODEL-06). */
const planResult = (outcome: "read" | "known", plan: RequirementsPlan): HomePlanResult => {
  const missing = plan.bindings ? undefined : plan.bindingsFailure;
  return { outcome, plan, ...(missing ? { failure: missing.reason } : {}), ...homeRoute(missing?.ranOn ?? plan.ranOn) };
};
const knownResult = (plan: RequirementsPlan): HomePlanResult => planResult("known", plan);
const busyResult = (ranOn: PlanRanOn | undefined, plan?: RequirementsPlan): HomePlanResult =>
  ({ outcome: "busy", held: true, ...homeRoute(ranOn), ...(plan ? { plan } : {}) });

/** What the plan file already answers for one agent's copy of the method: a plan with nothing left to read, or a read that failed. */
function savedAnswer(file: PlanFile, agentId: AgentId, fingerprint: string): HomePlanResult | undefined {
  const plan = findPlan(file, agentId, fingerprint);
  if (plan) return bindingsSettled(plan) ? knownResult(plan) : undefined;
  const failure = findFailure(file, agentId, fingerprint);
  return failure && failedResult(failure);
}

/** The method as one agent has it installed, and whether its plan is known, failed or being read already. */
async function lookup(options: HomePlanOptions, root: string, agentId: AgentId): Promise<Lookup> {
  const { tools, env, signal, repository } = options;
  const found = await resolveSkill({ name: METHOD_ENTRY_SKILL, agent: agentId, cwd: repository, claude: tools.claude, ...(tools.codex ? { codex: tools.codex } : {}), ...(tools.antigravity ? { antigravity: tools.antigravity } : {}), env, signal });
  if (found.kind !== "found") return { missing: found.message };
  let method: ReturnType<typeof methodOf>;
  try { method = methodOf(found.skill.path, env); } catch (error) { return { missing: `Kiln can't read the installed method: ${(error as Error).message}` }; }
  const file = readPlanFile(root);
  const saved = savedAnswer(file, agentId, method.fingerprint);
  if (saved) return { outcome: saved };
  const plan = findPlan(file, agentId, method.fingerprint);
  if (options.knownOnly) return { outcome: plan ? knownResult(plan) : { outcome: "unavailable" } };
  const holder = await activePlanRead(root);
  if (holder) return { outcome: busyResult(holder.ranOn, plan) };
  return { method, skillPath: found.skill.path, ...(plan ? { known: { agentId, fingerprint: method.fingerprint, plan } } : {}) };
}

/** One position's billing, read as a launch reads it. */
async function inspect(options: HomePlanOptions, executable: Record<AgentId, string | undefined>, infos: Map<AgentId, AgentInfo>, position: ResolvedChoice): Promise<Inspection> {
  const { env, signal, repository } = options;
  if (position.agentId === "cursor") return inspectCursor(executable.cursor!, repository, env, signal, position.launchSpec ?? position.model ?? "");
  // Antigravity CLI's billing comes from the account reading this read already took ("How the account pays").
  if (position.agentId === "antigravity") return inspectAntigravity(executable.antigravity!, repository, env, signal, { panel: () => infos.get("antigravity")!.readAntigravityAccount() });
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
  if (agentId === "codex") { await infos.get("codex")!.refresh(() => [options.repository]); return infos.get("codex")!.state.account; }
  if (agentId === "antigravity") return infos.get("antigravity")!.state.account;
  const account = await readAccount({ claude: options.tools.claude, cwd: options.homeState, env: inspection.launchEnv, signal: options.signal, usageTimeoutMs: 5_000 });
  return { ...account, agentId: "claude_code" };
}
