// The plan read (Kiln Requirements Stages, technical design "Reading it"): one short session, on
// the Requirements stages choice, in an empty directory under the state root. It belongs to no
// PRD record, so no PRD's totals count it; its files are kept under
// `<state root>/requirements-plan/<session id>/`. It has a 10-minute limit, no resume and no
// done check: its only result is the `kiln-plan` block. Which choice it runs on, fallbacks
// included, is decided before it is called, under the same model, usage and spending rules as
// every other session (Kiln Cursor CLI and Ordered Fallbacks, "Delivery and evidence").

import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { AGENT_NAMES, SCHEMA_VERSION, writeSessionRecord, type AgentId, type SessionRecord, type SessionRun } from "../state/records.js";
import { ensurePrivateDirectory } from "../state/state-files.js";
import { launchArguments, runSessionProcess, type SessionControl } from "../session/claude-session.js";
import type { LaunchControls } from "../session/launch-end.js";
import { runCodexSession } from "../session/codex-session.js";
import { runCursorSession } from "../session/cursor-session.js";
import { antigravityClosing, cursorPromptText, cursorUnattendedPrompt, planReadPrompt } from "../session/prompts.js";
import type { BillingSummary } from "../billing/inspection.js";
import { PLAN_READ_LIMIT_MS, readPlanBlock, type PlanBindings, type PlanStage } from "./plan.js";
import type { Skill } from "./stages.js";
import { ANTIGRAVITY_ENV } from "../agents/antigravity.js";
import { runAntigravitySession } from "../session/antigravity-session.js";

/** The state root's folder that holds every plan-read session; its name is the sessions' storage key. */
export const PLAN_SESSIONS = "requirements-plan";

export interface PlanReadOptions {
  agentId: AgentId;
  /** `launchSpec`: a Cursor choice's saved configuration, which the Cursor launch requires. */
  /** `base`: an Antigravity CLI choice's base model as the account offers it now, which its session sets and confirms. */
  choice: { model: string; modelName: string; effort?: string; launchSpec?: string; base?: string | undefined };
  claude: string;
  codex?: string;
  cursor?: string;
  antigravity?: string;
  /** Antigravity CLI's terminal sandbox can't run here, so its session runs in always-approve mode. */
  withoutSandbox?: boolean;
  /** A Cursor launch's reviewed billing, saved on its run, and the check before its prompt that it still holds. */
  billing?: BillingSummary;
  checkSpending?: () => void;
  /** The launch decision, saved on the session record so the choice and any fallback can be inspected. */
  launch?: SessionRecord["launch"];
  env: NodeJS.ProcessEnv;
  root: string;
  skillPath: string;
  methodFolder: string;
  signal: AbortSignal;
  limitMs?: number;
  /** How Claude Code's launch is checked and ended, as a session's is. */
  launchControls?: LaunchControls;
}

export type PlanReadResult = { ok: true; stages: PlanStage[]; reviewSkill: Skill; bindings?: PlanBindings; bindingsProblem?: string; sessionId: string } | PlanReadFailure;
export interface PlanReadFailure {
  ok: false; reason: string; sessionId?: string;
  /** Kiln stopped it: no failure is saved. */
  stopped?: true;
  /** The provider refused before any model or tool work: the session as recorded, from which the next permitted position is decided (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-03). */
  refused?: SessionRecord;
}

/**
 *   await runPlanRead({ agentId: "claude_code", choice: { model: "claude-fable-5-2", modelName: "Fable 5.2", effort: "high" }, … })
 *   // { ok: true, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, …], reviewSkill: { … }, sessionId }
 */
export async function runPlanRead(options: PlanReadOptions): Promise<PlanReadResult> {
  // A Cursor read launches only on its saved configuration, with its reviewed billing: never Cursor's default model.
  if (options.agentId === "antigravity" && !options.choice.base) return { ok: false, reason: `Antigravity CLI's model list doesn't offer ${options.choice.modelName}.` };
  if (options.agentId === "cursor" && (!options.choice.launchSpec || !options.billing)) return { ok: false, reason: "The Requirements stages choice on Cursor CLI has no saved configuration and reviewed billing to read the plan on." };
  const sessionId = randomUUID();
  const directory = join(options.root, PLAN_SESSIONS, sessionId, "work");
  ensurePrivateDirectory(directory);
  const record: SessionRecord = {
    schemaVersion: SCHEMA_VERSION, sessionId, phaseId: PLAN_SESSIONS, kind: "requirements", agentId: options.agentId,
    createdAt: new Date().toISOString(), model: options.choice.model, modelDisplayName: options.choice.modelName,
    ...(options.choice.effort ? { effort: options.choice.effort } : {}), workingDirectory: directory, runs: [], sleeps: [], steps: [],
    ...(options.agentId === "cursor" ? { cursor: { launchSpec: options.choice.launchSpec! } } : {}),
    ...(options.agentId === "antigravity" ? { antigravity: { family: options.choice.model, base: options.choice.base!, group: null, skills: [] } } : {}), ...(options.launch ? { launch: options.launch } : {}),
  };
  writeSessionRecord(options.root, record);
  const prompt = planReadPrompt({ skillPath: options.skillPath, methodFolder: options.methodFolder });
  let control: SessionControl | undefined;
  let timedOut = false;
  const end = () => control?.endTree("SIGTERM");
  const timer = setTimeout(() => { timedOut = true; end(); }, options.limitMs ?? PLAN_READ_LIMIT_MS);
  timer.unref();
  options.signal.addEventListener("abort", end, { once: true });
  let run: SessionRun;
  try {
    if (options.agentId === "cursor") {
      const text = cursorPromptText(cursorUnattendedPrompt(prompt));
      await runCursorSession({ executable: options.cursor ?? "agent", cwd: directory, additionalRoots: [], env: options.env, prompt: text, stateDirectory: options.root, session: record, cause: "launch", billing: options.billing!,
        control: { operationId: randomUUID(), attemptId: randomUUID(), promptDigest: createHash("sha256").update(text).digest("hex") },
        checkSpending: () => options.checkSpending?.(), onSubmitted: () => {}, onSpawned: one => { control = one; }, output: () => {}, changed: () => {}, stopping: () => timedOut || options.signal.aborted });
      run = record.runs.at(-1)!;
    } else if (options.agentId === "antigravity") {
      run = await runAntigravitySession({ executable: options.antigravity ?? "agy", stateDirectory: options.root, cwd: directory, additionalRoots: [], env: { ...options.env, ...ANTIGRAVITY_ENV }, session: record, cause: "launch", prompt,
        model: options.choice.base!, ...(options.withoutSandbox ? { withoutSandbox: true } : {}), ...(options.choice.effort ? { effort: options.choice.effort } : {}), followUpClosing: antigravityClosing("plan")!, ...(options.billing ? { billing: options.billing } : {}),
        checkSpending: () => options.checkSpending?.(), onSpawned: one => { control = one; }, stopping: () => timedOut || options.signal.aborted });
    } else run = options.agentId === "codex"
      ? await runCodexSession({ executable: options.codex ?? "codex", cwd: directory, writableRoots: [directory], repositories: [], planRead: true, env: options.env, signal: options.signal, record, stateDirectory: options.root, prompt, cause: "launch", onSpawned: one => { control = one; } })
      : await runSessionProcess({ claude: options.claude, args: launchArguments(sessionId, record.model, record.effort), cwd: directory, env: options.env, prompt, cause: "launch", stateDirectory: options.root, record, onSpawned: one => { control = one; }, ...(options.launchControls ? { launchControls: options.launchControls } : {}) });
  } catch (error) {
    if (options.signal.aborted) return { ok: false, reason: "Kiln stopped while the plan was being read.", sessionId, stopped: true };
    return { ok: false, reason: `The session reading the plan couldn't start: ${(error as Error).message}`, sessionId };
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", end);
  }
  if (timedOut) return { ok: false, reason: "The session reading the plan ran past its 10-minute limit.", sessionId };
  if (options.signal.aborted) return { ok: false, reason: "Kiln stopped while the plan was being read.", sessionId, stopped: true };
  // A launch Kiln ended before it had its prompt has no process error, only what Kiln found.
  if (options.agentId === "claude_code" && run.launchError && run.handoff === "not_started" && !run.spawnError) return { ok: false, reason: `The session reading the plan couldn't start: ${run.launchError}`, sessionId };
  if (run.spawnError) return { ok: false, reason: `The session reading the plan couldn't start: ${run.spawnError.message}`, sessionId };
  if (run.preWorkRefusal && !run.interruptedBy) return { ok: false, reason: run.preWorkRefusal.reason, sessionId, refused: record };
  const failure = providerFailure(options.agentId, run);
  // A Cursor attempt that failed reports why in place of the reply, and a Codex turn on another model or effort isn't the read Kiln asked for (AC-MODEL-02).
  if (failure && ((options.agentId === "cursor" || options.agentId === "antigravity") && run.result?.isError || run.codex?.verificationFailure)) return { ok: false, reason: failure, sessionId };
  const read = readPlanBlock(run.result?.text ?? "");
  if ("problem" in read) return { ok: false, reason: failure ?? read.problem, sessionId };
  return { ok: true, ...read, sessionId };
}

/** Why the provider ended a session that started, as it said it; undefined when it named no failure. */
function providerFailure(agentId: AgentId, run: SessionRun): string | undefined {
  if (run.limitRefusal) return `The session reading the plan stopped at ${AGENT_NAMES[agentId]}'s usage limit (${run.limitRefusal.label}).`;
  const ended = run.codex?.terminal?.error as { message?: unknown } | undefined;
  const said = run.codex ? run.codex.verificationFailure ?? (typeof ended?.message === "string" ? ended.message : run.codex.failure) : run.result?.isError ? run.result.text?.trim() : undefined;
  return said ? `The session reading the plan stopped: ${said}` : undefined;
}
