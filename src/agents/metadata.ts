import { cursorSkills } from "./cursor-skills.js";
import { findExecutable } from "../platform/helper-process.js";
import { readCursorCatalog } from "./cursor-catalog.js";
import { NOT_SIGNED_IN, readAuthStatus, type AccountStatus } from "../account/claude-account.js";
// Selection-scoped metadata. Provider reads never create a conversation or a model turn.
import type { AccountView } from "../account/claude-account.js";
import { ClaudeInfo, type ClaudeInfoSource, ACCOUNT_REFRESH_MS } from "../account/claude-info.js";
import { readLaunchCatalogue, readSkillList, type ModelEntry } from "../account/model-list.js";
import { type AgentId } from "../state/records.js";
import { METHOD_SKILLS, readCodexMetadata } from "./codex-metadata.js";
import { runHelper } from "../platform/helper-process.js";
import { belowMinimumProblem, compareToMinimum } from "./tooling-minimums.js";

/**
 * Claude Code below its minimum is a readiness blocker (AC-AGENT-05), read on Documents found and
 * again before every launch. A version Kiln can't read blocks nothing here; billing and live
 * control then keep their conservative side (technical design, Version comparison).
 */
async function claudeVersionBlocker(claude: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<string | undefined> {
  const read = await runHelper(claude, ["--version"], { cwd, env, signal });
  const reading = compareToMinimum("claudeCode", read.exitCode === 0 ? read.stdout : undefined);
  return reading.state === "below_minimum" ? belowMinimumProblem("claudeCode", reading.version!) : undefined;
}

export interface AgentAccount extends Omit<AccountView, "limits"> {
  /** The subscription identity lookup failed without reporting a sign-out or an unsupported sign-in. */
  accountReadFailed?: boolean;
  /** Usage is independent of auth-only readiness and retains its own reading time. */
  limitsObservedAt?: string | undefined;
  limitsStale?: boolean;
  /** Codex usage keeps its source workspace even when later auth reads omit routing. */
  limitsAccountId?: string | undefined;
  credits?: import("../billing/inspection.js").WorkspaceCredits[];
  codexUsage?: { state: "allowed" | "blocked" | "unknown"; reason: string; administrative?: boolean };
  codexUsageObservedAt?: string;
  codexUsageStale?: boolean;
  agentId?: AgentId;
  accountId?: string;
  routingAccountId?: string;
  stale?: boolean;
  lastSuccessfulAt?: string;
  limits: { /** A Cursor pool is `{ by: "pool", name: "cursor_models" | "other_models" }` (Kiln Accounts and Usage, "Snapshot"). */ scope?: { by: "model" | "surface" | "pool"; name: string }; /** A Codex bucket's `normalModelSlug`. */ modelSlug?: string; /** A Codex bucket's `limitName`. */ limitName?: string; id?: string; kind: string; label: string; shortLabel: string; percent?: number; resetsAt?: string; durationMinutes?: number; nearLimit: boolean }[];
}
export interface MetadataState {
  agentId: AgentId;
  generation: number;
  pending: boolean;
  models?: ModelEntry[] | undefined;
  modelListError?: string | undefined;
  account?: AgentAccount | undefined;
  blockers: string[];
  /**
   * Optional skills, never readiness blockers: whether `build-preflight` is enabled in every read
   * launch directory (build preflight "Interfaces"). Absent until a read finished.
   */
  optionalSkills?: { buildPreflight: boolean };
  auditSkills?: { delivery_audit: boolean; test_audit: boolean };
}

/** Whether one enabled skill of that name is listed, as `<name>` or `enso-method:<name>`. */
export function listsOneSkill(names: readonly string[], name: string): boolean {
  return names.filter(one => one === name || one === `enso-method:${name}`).length === 1;
}
function auditSkills(lists: string[][]) {
  const available = (name: string) => lists.length > 0 && lists.every(list => listsOneSkill(list, name));
  return { delivery_audit: available("delivery-audit"), test_audit: available("test-audit") };
}

function sameAccountContext(previous: AgentAccount, current: AgentAccount): boolean {
  if (previous.agentId === "claude_code" && current.agentId === "claude_code") {
    return !!(current.email || current.orgId) && previous.email === current.email && previous.orgId === current.orgId && previous.plan === current.plan;
  }
  if (previous.email !== current.email || previous.plan !== current.plan) return false;
  const beforeIds = [previous.accountId, previous.routingAccountId, previous.limitsAccountId].filter((id): id is string => !!id);
  const afterIds = [current.accountId, current.routingAccountId].filter((id): id is string => !!id);
  if (new Set([...beforeIds, ...afterIds]).size > 1) return false;
  return !!current.email?.trim() || afterIds.some(id => beforeIds.includes(id));
}
export class AgentInfo {
  /** The last Claude Code version blocker read, kept across account-only updates. */
  private claudeVersionProblem: string | undefined;
  state: MetadataState;
  claude: ClaudeInfoSource;
  private readonly ownClaude: boolean;
  private readonly listeners = new Set<() => void>();
  private timer: NodeJS.Timeout | undefined;
  private reading: Promise<void> | undefined;
  private readingContexts = "";
  private cursorScope: string | undefined;
  private readonly cursorGroups = new Set<string>();
  private cursorRead: Promise<void> = Promise.resolve();
  private cursorGeneration = 0;

  /** Expand an actual native model in response to a picker search. Concurrent editors share the read. */
  async cursorPresets(group: string): Promise<ModelEntry[]> {
    if (this.state.agentId !== "cursor") return [];
    if (this.reading) await this.reading;
    if (!this.state.models?.some(entry => entry.cursor?.model === group)) return [];
    const generation = this.cursorGeneration;
    const read = async () => {
      if (this.cursorGroups.has(group) || generation !== this.cursorGeneration) return;
      let scope: string | undefined;
      const models = await readCursorCatalog(this.options.executable.cursor ?? "agent", { cwd: this.options.cwd, env: this.options.env, signal: this.abort.signal }, { group, scope: value => { scope = value; } });
      if (generation !== this.cursorGeneration || this.abort.signal.aborted) return;
      const old = scope === this.cursorScope ? this.state.models ?? [] : [];
      if (scope !== this.cursorScope) this.cursorGroups.clear();
      const combined = new Map(old.filter(item => item.cursor?.model !== group).map(item => [item.value, item]));
      for (const item of models) combined.set(item.value, item);
      this.state.models = [...combined.values()];
      this.cursorScope = scope;
      this.cursorGroups.add(group);
      this.changed();
    };
    const pending = this.cursorRead.then(read).catch(error => {
      if (generation === this.cursorGeneration) {
        this.cursorGroups.clear();
        this.state.models = undefined;
        this.state.modelListError = (error as Error).message;
        this.changed();
      }
      throw error;
    });
    this.cursorRead = pending.catch(() => {});
    await pending;
    return this.state.models?.filter(item => item.cursor?.model === group) ?? [];
  }
  private contexts: string[];
  private readonly abort = new AbortController();
  private offClaude;
  private lastClaudeAccount: AccountView | undefined;
  constructor(private options: { agentId: AgentId; cursorChoices?: import("../models/cursor-choice.js").CursorChoice[]; savedCursorChoices?: () => import("../models/cursor-choice.js").CursorChoice[]; generation?: number; claude?: ClaudeInfoSource; executable: { claude: string; codex?: string; cursor?: string }; cwd: string; claudeCwd: string; env: NodeJS.ProcessEnv }) {
    this.contexts = [options.cwd];
    this.state = { agentId: options.agentId, generation: options.generation ?? 0, pending: true, blockers: [] };
    this.ownClaude = !options.claude;
    this.claude = options.claude ?? new ClaudeInfo({ claude: options.executable.claude, cwd: options.claudeCwd, env: options.env });
    this.offClaude = this.claude.onChange(() => this.claudeChanged());
  }
  /**
   * Reads now and on the existing schedule (AC-USAGE-02). While `needed` says the run doesn't need
   * this agent, only its model list is read, and only now (Kiln Phase Model Tiers, "Agents").
   */
  start(needed: () => boolean = () => true): void {
    void (needed() ? this.refresh() : this.refreshModels());
    this.timer = setInterval(() => { if (needed() && this.state.agentId !== "cursor") void this.refresh(); }, ACCOUNT_REFRESH_MS);
    this.timer.unref();
  }
  /** The model list alone, for an agent the run doesn't need: Claude Code's catalogue, or Codex's one metadata read. */
  async refreshModels(): Promise<void> {
    if (this.state.agentId !== "claude_code") return this.refresh();
    // The optional build-preflight skill is read too: a planned Preflight row on a finished run's Continue offer needs it.
    const state = this.state;
    const [, skills] = await Promise.all([this.refreshClaudeModels(), Promise.all(this.contexts.map(cwd => readSkillList({ claude: this.options.executable.claude, cwd, env: this.options.env, signal: this.abort.signal })))]);
    if (state !== this.state || this.abort.signal.aborted) return;
    state.auditSkills = auditSkills(skills.map(result => result.ok ? result.skills : []));
    state.optionalSkills = { buildPreflight: skills.length > 0 && skills.every(result => result.ok && listsOneSkill(result.skills, "build-preflight")) };
    this.changed();
  }
  refresh(directories = this.contexts): Promise<void> {
    const cwds = [...new Set(directories)];
    const contextKey = JSON.stringify(cwds);
    if (this.reading) return this.readingContexts === contextKey ? this.reading : this.reading.then(() => this.refresh(cwds));
    this.contexts = cwds;
    this.readingContexts = contextKey;
    const state = this.state;
    const previous = state.account;
    state.pending = true;
    this.changed();
    const read = async () => {
      if (state.agentId === "cursor") {
        this.cursorGeneration++;
        this.cursorGroups.clear();
        state.models = undefined;
        try {
          state.modelListError = undefined;
          const models = await readCursorCatalog(this.options.executable.cursor ?? "agent", { cwd: this.options.cwd, env: this.options.env, signal: this.abort.signal }, {
            choices: this.options.cursorChoices ?? this.options.savedCursorChoices?.() ?? [],
            scope: key => { this.cursorScope = key; },
            publish: entries => {
              if (state === this.state && !this.abort.signal.aborted) { state.models = entries; this.changed(); }
            },
          });
          if (state !== this.state || this.abort.signal.aborted) return;
          state.models = models;
          state.modelListError = undefined;
          const installed = cursorSkills(cwds, this.options.env);
          state.blockers = METHOD_SKILLS.filter(name => installed.get(name)?.size !== 1).map(name => `Enable exactly one installed ${name} skill for Cursor in the assigned workspace.`);
          if (process.platform !== "darwin" || !findExecutable("tmux", this.options.env)) state.blockers.push("Cursor execution requires the qualified macOS native terminal and tmux.");
          state.optionalSkills = { buildPreflight: installed.get("build-preflight")?.size === 1 };
          state.auditSkills = { delivery_audit: installed.get("delivery-audit")?.size === 1, test_audit: installed.get("test-audit")?.size === 1 };
        } catch (error) {
          if (state !== this.state || this.abort.signal.aborted) return;
          state.models = undefined;
          state.modelListError = error instanceof Error ? error.message : "Refresh the Cursor model catalog.";
          state.blockers = [state.modelListError];
        }
      } else if (state.agentId === "codex") {
        const result = await readCodexMetadata({ executable: this.options.executable.codex, cwd: this.options.cwd, cwds, env: this.options.env, signal: this.abort.signal });
        if (this.state !== state || this.abort.signal.aborted) return;
        state.models = result.models; state.modelListError = result.modelListError;
        state.blockers = result.blockers;
        state.account = result.account;
        state.auditSkills = auditSkills(result.skills.map(one => one.entries.filter(entry => entry.enabled).map(entry => entry.name)));
        state.optionalSkills = { buildPreflight: result.skills.length > 0 && result.skills.every(one => one.entries.some(entry => entry.enabled && (entry.name === "build-preflight" || entry.name === "enso-method:build-preflight"))) };
      } else {
        const [, , versionBlocker] = await Promise.all([this.claude.refreshAccount(), this.claude.refreshModels?.(), claudeVersionBlocker(this.options.executable.claude, this.options.cwd, this.options.env, this.abort.signal)]);
        if (this.state !== state || this.abort.signal.aborted) return;
        this.claudeVersionProblem = versionBlocker;
        this.updateClaude();
        const skills = await Promise.all(cwds.map(async cwd => ({ cwd, result: await readSkillList({ claude: this.options.executable.claude, cwd, env: this.options.env, signal: this.abort.signal }) })));
        if (this.state !== state || this.abort.signal.aborted) return;
        state.auditSkills = auditSkills(skills.map(({ result }) => result.ok ? result.skills : []));
        state.optionalSkills = { buildPreflight: skills.length > 0 && skills.every(({ result }) => result.ok && listsOneSkill(result.skills, "build-preflight")) };
        for (const { cwd, result } of skills) {
          if (!result.ok) {
            state.blockers.push(`Could not inspect enabled Claude Code skills in ${cwd}: recheck agent information.`);
            continue;
          }
          for (const required of METHOD_SKILLS) {
            if (!result.skills.some(name => name === required || name === `enso-method:${required}`)) state.blockers.push(`Enable or install the Enso Method ${required} skill for Claude Code in ${cwd}.`);
          }
        }
      }
      if (state.account?.error && previous && !previous.error) {
        state.account = { ...previous, stale: true, codexUsageStale: true, lastSuccessfulAt: previous.updatedAt, error: state.account.error };
        delete state.account.credits;
      }
      else if (state.account?.limitsError && previous?.limitsObservedAt && sameAccountContext(previous, state.account)) {
        state.account = { ...state.account, limits: previous.limits, limitsObservedAt: previous.limitsObservedAt, limitsStale: true, ...(state.agentId === "codex" ? { limitsAccountId: previous.limitsAccountId } : {}) };
      }
    };
    const pending = read().catch(() => {
      if (this.state === state) { if (state.account) { delete state.account.credits; state.account.stale = true; state.account.codexUsageStale = true; } state.models = undefined; state.modelListError = "Could not refresh agent metadata."; state.blockers = ["Could not refresh agent readiness. Check the selected agent in a terminal."]; }
    }).finally(() => {
      if (this.state === state && !this.abort.signal.aborted) { state.pending = false; this.reading = undefined; this.changed(); }
    });
    this.reading = pending;
    return pending;
  }
  /** Publish the required catalogue independently of an optional account/usage refresh. */
  async refreshClaudeModels(): Promise<void> {
    const state = this.state;
    await this.claude.refreshModels?.();
    if (state !== this.state || this.abort.signal.aborted) return;
    state.models = this.claude.models; state.modelListError = this.claude.modelListError;
    // A models-only read (an agent the run doesn't need) ends the reader's pending state unless a full read is under way.
    if (!this.reading) state.pending = false;
    this.changed();
  }
  /** Required Claude launch readiness uses the inspected auth inputs; optional usage is independent. */
  async refreshClaudeForLaunch(cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<AccountStatus & { delegateModels?: string[]; accountReadFailed?: boolean }> {
    const state = this.state;
    const startedAt = new Date().toISOString();
    let authObservedAt = startedAt;
    const [auth, , skills, versionBlocker] = await Promise.all([
      readAuthStatus({ claude: this.options.executable.claude, cwd, env, signal }).then(auth => { authObservedAt = new Date().toISOString(); return auth; }),
      this.claude.refreshModels?.(),
      Promise.all([...new Set([cwd, ...this.contexts])].map(async directory => ({ directory, result: await readLaunchCatalogue({ claude: this.options.executable.claude, cwd: directory, env, signal }) }))),
      claudeVersionBlocker(this.options.executable.claude, cwd, env, signal),
    ]);
    // A switch to another agent before or during this read leaves that agent's catalogue and account alone.
    if (state !== this.state || signal.aborted || state.agentId !== "claude_code") return { error: "Claude readiness check was cancelled." };
    state.models = this.claude.models;
    state.modelListError = this.claude.modelListError;
    this.claudeVersionProblem = versionBlocker;
    state.blockers = versionBlocker ? [versionBlocker] : [];
    for (const { result } of skills) {
      if (!result.ok) state.blockers.push("Could not inspect enabled Claude Code skills. Recheck agent information.");
      else for (const required of METHOD_SKILLS) if (!result.skills.some(name => name === required || name === `enso-method:${required}`)) state.blockers.push(`Enable or install the Enso Method ${required} skill for Claude Code.`);
    }
    const readinessBlocker = state.blockers.join(" ");
    if (auth.error) state.blockers.push(auth.error);
    const previous = state.account;
    const account: AgentAccount = { ...auth, agentId: "claude_code", startedAt, updatedAt: authObservedAt, limits: [] };
    const source = this.claude.account;
    const sourceUsage: AgentAccount | undefined = source?.limitsObservedAt && !source.error && !source.limitsError ? { ...source, agentId: "claude_code" } : undefined;
    // An intermediate auth context may have cleared the display. The independent
    // full reader can still establish dated usage for the account now authenticated.
    const usage = previous?.limitsObservedAt && sameAccountContext(previous, account) ? previous : sourceUsage && sameAccountContext(sourceUsage, account) ? sourceUsage : undefined;
    if (usage && !auth.error) {
      account.limits = usage.limits;
      if (usage.limitsObservedAt) account.limitsObservedAt = usage.limitsObservedAt;
      account.limitsStale = true;
      if (usage.limitsError) account.limitsError = usage.limitsError;
      if (usage.extraUsage) account.extraUsage = usage.extraUsage;
    } else account.limitsError = "Usage has not been observed for the current authenticated account.";
    if (auth.error && previous) {
      state.account = { ...previous, error: auth.error, stale: true, limitsStale: true };
    } else state.account = account;
    this.changed();
    const delegateModels = skills.flatMap(({ result }) => result.ok ? result.delegateModels : []);
    if (readinessBlocker) return { ...auth, error: readinessBlocker };
    if (auth.error && auth.error !== NOT_SIGNED_IN) return { ...auth, accountReadFailed: true, delegateModels };
    return { ...auth, delegateModels };
  }
  private claudeChanged(): void {
    if (this.state.agentId !== "claude_code" || this.state.pending || this.abort.signal.aborted) return;
    // Model catalogue notifications carry no new identity or usage observation.
    if (this.claude.account === this.lastClaudeAccount) {
      this.state.models = this.claude.models; this.state.modelListError = this.claude.modelListError;
      this.changed(); return;
    }
    const previous = this.state.account;
    this.updateClaude();
    const account = this.state.account;
    if (this.claude.refreshModels && (previous?.email !== account?.email || previous?.orgId !== account?.orgId || previous?.plan !== account?.plan || previous?.error !== account?.error)) {
      this.state.models = undefined;
      void this.refresh();
    } else this.changed();
  }
  private updateClaude(): void {
    this.state.models = this.claude.models;
    this.state.modelListError = this.claude.modelListError;
    this.lastClaudeAccount = this.claude.account;
    this.state.account = this.claude.account ? { ...this.claude.account, agentId: "claude_code" } : undefined;
    this.state.blockers = [...(this.claudeVersionProblem ? [this.claudeVersionProblem] : []), ...!this.claude.account ? ["Claude Code account is unavailable. Check claude auth login in a terminal."] : this.claude.account.error ? [this.claude.account.error] : []];
  }
  onChange(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private changed(): void { for (const listener of this.listeners) listener(); }
  close(): void { clearInterval(this.timer); this.abort.abort(); this.offClaude(); if (this.ownClaude && this.claude instanceof ClaudeInfo) this.claude.close(); }
}
