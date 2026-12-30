import { MetadataUnanswered } from "./codex-metadata-rpc.js";
import { cursorSkills } from "./cursor-skills.js";
import { findExecutable } from "../platform/helper-process.js";
import { readCursorCatalog } from "./cursor-catalog.js";
import { NEAR_LIMIT_PERCENT, NOT_REPORTED, NOT_SIGNED_IN, readAuthStatus, type AccountStatus } from "../account/claude-account.js";
import { readCursorAccount, type CursorAccountReading } from "../billing/cursor.js";
import { CURSOR_USAGE_UNREADABLE } from "../billing/cursor-usage.js";
import { CURSOR_LIMIT_LABEL, CURSOR_LIMIT_SCOPE } from "../models/counted-limits.js";
import { ANTIGRAVITY_ENV, ANTIGRAVITY_NOT_SIGNED_IN, missingSkillProblem, readAntigravity, readSkills, SETTINGS_UNREAD, signInOf, STRICT_TOOL_PERMISSION, type AntigravityReading } from "./antigravity.js";
import { withEarlierPlan } from "../billing/antigravity.js";
// Selection-scoped metadata. Provider reads never create a conversation or a model turn.
import type { AccountView } from "../account/claude-account.js";
import { ClaudeInfo, type ClaudeInfoSource, ACCOUNT_REFRESH_MS } from "../account/claude-info.js";
import { readLaunchCatalogue, readSkillList, type ModelEntry } from "../account/model-list.js";
import { type AgentId } from "../state/records.js";
import { METHOD_ENTRY_SKILL, METHOD_SKILLS, readCodexMetadata } from "./codex-metadata.js";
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

/**
 * What a limit counts for: a model named in the ID, a surface, or, for Antigravity CLI, a group of
 * models with the base models and families it covers (Kiln Antigravity CLI, "Data Models").
 */
export type LimitScope = { by: "model" | "surface"; name: string } | { by: "group"; name: import("./antigravity-models.js").AntigravityGroup; models: string[] };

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
  /** Cursor's on-demand setting, from its usage read (the CLI's pay-as-you-go mode). */
  onDemand?: import("../billing/cursor-usage.js").CursorUsage["onDemand"];
  /** Antigravity CLI: how the account pays, how it signed in, its Cloud project, and whether a plan's AI credits are on (Kiln Antigravity CLI, "Data Models"). */
  accountKind?: import("./antigravity-models.js").AccountKind;
  authMethod?: string;
  project?: string;
  location?: string;
  aiCredits?: "on" | "off" | "unknown";
  limits: { /** A reset day with no time, shown only; no reader gives one now that Grok Build gives a reset time in `resetsAt`. */ resetsOn?: string; scope?: LimitScope; /** A Codex bucket's `normalModelSlug`. */ modelSlug?: string; /** A Codex bucket's `limitName`. */ limitName?: string; id?: string; kind: string; label: string; shortLabel: string; percent?: number; resetsAt?: string; durationMinutes?: number; nearLimit: boolean }[];
}
/**
 * The latest attempt at an agent's account reading (Kiln Accounts and Usage, "Account Readings"):
 * what it read, when it finished, whether it read, failed or found no one signed in, and the last
 * attempt that read, kept so a failed attempt can say when the last good reading was and keep its
 * identity and plan. A launch's own Claude Code auth check isn't an attempt; its usage reads are.
 */
export interface AccountAttempt {
  account: AgentAccount;
  at: string;
  outcome: "read" | "failed" | "signed_out";
  lastGood?: { at: string; account: AgentAccount };
}

/** How an attempt ended, by each reader's own rules for a sign-out and a failed read. */
export function attemptOutcome(agentId: AgentId, account: AgentAccount): AccountAttempt["outcome"] {
  if (agentId === "claude_code" && account.error === NOT_SIGNED_IN) return "signed_out";
  if (agentId === "codex" && account.error?.startsWith("Sign in to Codex")) return "signed_out";
  if (agentId === "antigravity" && account.error === ANTIGRAVITY_NOT_SIGNED_IN) return "signed_out";
  if (account.error || account.stale || account.limitsStale || account.accountReadFailed) return "failed";
  if (account.limitsError && account.limitsError !== NOT_REPORTED) return "failed";
  return "read";
}

/** Google AI Plus, which has no AI credits; its tier name was never seen, so its plan name counts too (ACCT-001). */
const aiPlusPlan = (reading: Pick<AntigravityReading, "tier" | "plan">) => /plus/i.test(reading.tier ?? "") || /\bplus\b/i.test(reading.plan ?? "");

/**
 * Antigravity CLI's reading as an account (Kiln Antigravity CLI AC-LIMIT-01, AC-BILL-03): the
 * limits it reports, each scoped to its group of models; none for an account charged separately.
 */
export function antigravityAccountOf(reading: AntigravityReading): AgentAccount {
  const account: AgentAccount = { agentId: "antigravity", startedAt: reading.startedAt, updatedAt: reading.at, limits: [] };
  if (reading.email) account.email = reading.email;
  if (reading.plan) account.plan = reading.plan;
  if (reading.authMethod) account.authMethod = reading.authMethod;
  if (reading.accountKind) account.accountKind = reading.accountKind;
  if (reading.config?.project) account.project = reading.config.project;
  if (reading.config?.location) account.location = reading.config.location;
  // Only a Google AI Pro or Ultra plan has AI credits, so no Cloud sign-in and no Google AI Plus plan does; a setting Kiln couldn't read is unknown, never off (AC-BILL-03).
  if ((reading.tier === undefined || reading.tier.startsWith("g1-")) && !aiPlusPlan(reading) && reading.accountKind !== "api_key" && signInOf(reading.authMethod, reading.config) !== "cloud") account.aiCredits = reading.config?.aiCredits ?? "unknown";
  if (reading.signedOut) account.error = ANTIGRAVITY_NOT_SIGNED_IN;
  else if (reading.failed || reading.tooOld) account.error = reading.problem!;
  if (reading.limits) {
    account.limits = reading.limits.map(limit => ({ id: limit.id, kind: limit.kind, label: limit.label, shortLabel: limit.label, scope: { by: "group" as const, name: limit.group, models: limit.models },
      ...(limit.percent === undefined ? {} : { percent: limit.percent }), ...(limit.resetsAt ? { resetsAt: limit.resetsAt } : {}), nearLimit: limit.percent !== undefined && limit.percent >= NEAR_LIMIT_PERCENT }));
    account.limitsObservedAt = reading.at;
  } else if (!reading.signedOut && reading.accountKind !== "api_key" && reading.accountKind !== "cloud_project") account.limitsError = reading.usageProblem ?? reading.problem ?? "Kiln couldn't read Antigravity's usage report.";
  return account;
}

/** Cursor's account reading as an account with its limit for Cursor's own models, scoped to Composer (`CURSOR_LIMIT_SCOPE`). */
export function cursorAccountOf(reading: CursorAccountReading): AgentAccount {
  const account: AgentAccount = { agentId: "cursor", startedAt: reading.startedAt, updatedAt: reading.at, limits: [] };
  if (reading.account?.email) account.email = reading.account.email;
  if (reading.account?.plan) account.plan = reading.account.plan;
  if (reading.account?.id) account.accountId = reading.account.id;
  if (reading.problem) account.error = reading.problem;
  const usage = reading.usage;
  if (usage) {
    account.onDemand = usage.onDemand;
    if (usage.limit) {
      const { percent, resetsAt } = usage.limit;
      account.limits = [{ kind: "monthly", label: CURSOR_LIMIT_LABEL, shortLabel: CURSOR_LIMIT_LABEL, scope: CURSOR_LIMIT_SCOPE, percent, nearLimit: percent >= NEAR_LIMIT_PERCENT, ...(resetsAt ? { resetsAt } : {}) }];
    }
    if (account.limits.length) account.limitsObservedAt = usage.observedAt;
  }
  if (!account.limits.length) account.limitsError = reading.usageProblem ?? reading.problem ?? CURSOR_USAGE_UNREADABLE;
  return account;
}

export interface MetadataState {
  agentId: AgentId;
  generation: number;
  pending: boolean;
  models?: ModelEntry[] | undefined;
  modelListError?: string | undefined;
  account?: AgentAccount | undefined;
  blockers: string[];
  /** Why the agent never answered the last read, when nothing it did answer refuses a launch: a launch goes ahead and asks again (Kiln Run It Again technical design, "Ended before it began"). */
  unanswered?: string | undefined;
  /**
   * Optional skills, never readiness blockers: whether `build-preflight` is enabled in every read
   * launch directory (build preflight "Interfaces"). Absent until a read finished.
   */
  optionalSkills?: { buildPreflight: boolean };
  auditSkills?: { delivery_audit: boolean; test_audit: boolean };
  /** Whether the method's entry skill is enabled in every read launch directory, which requirements sessions and plan reads need; absent until it could be read. */
  entrySkill?: boolean | undefined;
}

/** Whether one enabled skill of that name is listed, as `<name>` or `enso-method:<name>`. */
export function listsOneSkill(names: readonly string[], name: string): boolean {
  return names.filter(one => one === name || one === `enso-method:${name}`).length === 1;
}
function auditSkills(lists: string[][]) {
  const available = (name: string) => lists.length > 0 && lists.every(list => listsOneSkill(list, name));
  return { delivery_audit: available("delivery-audit"), test_audit: available("test-audit") };
}

/** Whether every directory's enabled skills list the method's entry skill once; undefined while a list couldn't be read. */
function entrySkill(lists: (readonly string[] | undefined)[]): boolean | undefined {
  return lists.length === 0 || lists.some(list => !list) ? undefined : lists.every(list => listsOneSkill(list!, METHOD_ENTRY_SKILL));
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
  /** The latest attempt at this agent's account reading, read by the Accounts card and `kiln account`. */
  accountAttempt: AccountAttempt | undefined;
  private cursorAccountRead: Promise<CursorAccountReading> | undefined;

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
  /** The folders skills are read in, asked for at each read, since a worktree can be made or removed between two. */
  private contexts: () => string[];
  private readonly abort = new AbortController();
  private offClaude;
  private lastClaudeAccount: AccountView | undefined;
  /** The Claude Code reading last noted as an attempt. */
  private notedClaude: AccountView | undefined;
  constructor(private options: { agentId: AgentId; cursorChoices?: import("../models/cursor-choice.js").CursorChoice[]; savedCursorChoices?: () => import("../models/cursor-choice.js").CursorChoice[]; generation?: number; claude?: ClaudeInfoSource; executable: { claude: string; codex?: string; cursor?: string; antigravity?: string }; cwd: string; claudeCwd: string; env: NodeJS.ProcessEnv }) {
    this.contexts = () => [options.cwd];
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
    const [, skills] = await Promise.all([this.refreshClaudeModels(), Promise.all([...new Set(this.contexts())].map(cwd => readSkillList({ claude: this.options.executable.claude, cwd, env: this.options.env, signal: this.abort.signal })))]);
    if (state !== this.state || this.abort.signal.aborted) return;
    state.auditSkills = auditSkills(skills.map(result => result.ok ? result.skills : []));
    state.entrySkill = entrySkill(skills.map(result => result.ok ? result.skills : undefined));
    state.optionalSkills = { buildPreflight: skills.length > 0 && skills.every(result => result.ok && listsOneSkill(result.skills, "build-preflight")) };
    this.changed();
  }
  /** Reads everything again; `directories` are the folders this read and later ones check skills in, else the last given. */
  refresh(directories?: () => string[]): Promise<void> {
    // Once closed nothing is read again, a refresh queued behind the last read included.
    if (this.abort.signal.aborted) return Promise.resolve();
    const contexts = directories ?? this.contexts;
    const cwds = [...new Set(contexts())];
    const contextKey = JSON.stringify(cwds);
    if (this.reading && this.readingContexts !== contextKey) return this.reading.then(() => this.refresh(directories));
    // A read that joins one of the same folders still sets where later ones look: these can name other folders by then.
    this.contexts = contexts;
    if (this.reading) return this.reading;
    this.readingContexts = contextKey;
    const state = this.state;
    const previous = state.account;
    state.pending = true;
    this.changed();
    const read = async () => {
      if (state.agentId === "cursor") {
        this.cursorGeneration++;
        this.cursorGroups.clear();
        const previousModels = state.models;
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
          state.unanswered = undefined;
          state.modelListError = undefined;
          const installed = cursorSkills(cwds, this.options.env);
          state.blockers = METHOD_SKILLS.filter(name => installed.get(name)?.size !== 1).map(name => `Enable exactly one installed ${name} skill for Grok Build in the assigned workspace.`);
          if (process.platform !== "darwin" || !findExecutable("tmux", this.options.env)) state.blockers.push("Grok Build execution requires the qualified macOS native terminal and tmux.");
          state.optionalSkills = { buildPreflight: installed.get("build-preflight")?.size === 1 };
          state.entrySkill = installed.get(METHOD_ENTRY_SKILL)?.size === 1;
          state.auditSkills = { delivery_audit: installed.get("delivery-audit")?.size === 1, test_audit: installed.get("test-audit")?.size === 1 };
        } catch (error) {
          if (state !== this.state || this.abort.signal.aborted) return;
          state.unanswered = error instanceof MetadataUnanswered ? error.message : undefined;
          state.models = state.unanswered ? previousModels : undefined;
          state.modelListError = error instanceof Error ? error.message : "Grok Build's model catalog couldn't be read. Press Refresh in the Accounts card.";
          state.blockers = [state.modelListError];
        }
      } else if (state.agentId === "antigravity") {
        await this.refreshAntigravity(state, cwds);
      } else if (state.agentId === "codex") {
        const result = await readCodexMetadata({ executable: this.options.executable.codex, cwd: this.options.cwd, cwds, env: this.options.env, signal: this.abort.signal });
        if (this.state !== state || this.abort.signal.aborted) return;
        // The last list Codex gave still names the models a launch can ask for, and its skills still say what it can run.
        state.models = result.models ?? (result.unanswered ? state.models : undefined); state.modelListError = result.modelListError;
        state.blockers = result.blockers; state.unanswered = result.unanswered;
        state.account = result.account;
        if (!result.unanswered || result.skills.length) {
          const enabled = result.skills.map(one => one.entries.filter(entry => entry.enabled).map(entry => entry.name));
          state.auditSkills = auditSkills(enabled);
          state.entrySkill = entrySkill(enabled);
          state.optionalSkills = { buildPreflight: result.skills.length > 0 && result.skills.every(one => one.entries.some(entry => entry.enabled && (entry.name === "build-preflight" || entry.name === "enso-method:build-preflight"))) };
        }
      } else {
        const [, , versionBlocker] = await Promise.all([this.claude.refreshAccount(), this.switchedModels ?? this.claude.refreshModels?.(), claudeVersionBlocker(this.options.executable.claude, this.options.cwd, this.options.env, this.abort.signal)]);
        if (this.state !== state || this.abort.signal.aborted) return;
        this.claudeVersionProblem = versionBlocker;
        this.updateClaude();
        const skills = await Promise.all(cwds.map(async cwd => ({ cwd, result: await readSkillList({ claude: this.options.executable.claude, cwd, env: this.options.env, signal: this.abort.signal }) })));
        if (this.state !== state || this.abort.signal.aborted) return;
        const missing = skills.find(({ result }) => !result.ok);
        const refused = state.blockers.length > 0 && !state.unanswered;
        if (missing && !refused && skills.every(({ result }) => !result.ok || METHOD_SKILLS.every(name => listsOneSkill(result.skills, name)))) {
          const unread = `Could not inspect enabled Claude Code skills in ${missing.cwd}. Press Refresh in the Accounts card.`;
          state.unanswered ??= unread;
          state.blockers.push(unread);
          return;
        }
        state.auditSkills = auditSkills(skills.map(({ result }) => result.ok ? result.skills : []));
        state.entrySkill = entrySkill(skills.map(({ result }) => result.ok ? result.skills : undefined));
        state.optionalSkills = { buildPreflight: skills.length > 0 && skills.every(({ result }) => result.ok && listsOneSkill(result.skills, "build-preflight")) };
        for (const { cwd, result } of skills) {
          if (!result.ok) {
            state.blockers.push(`Could not inspect enabled Claude Code skills in ${cwd}. Press Refresh in the Accounts card.`);
            continue;
          }
          for (const required of METHOD_SKILLS) {
            if (!result.skills.some(name => name === required || name === `enso-method:${required}`)) { state.blockers.push(`Enable or install the Enso Method ${required} skill for Claude Code in ${cwd}.`); state.unanswered = undefined; }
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
      if (this.state === state) { if (state.account) { delete state.account.credits; state.account.stale = true; state.account.codexUsageStale = true; } state.models = undefined; state.unanswered = undefined; state.modelListError = "Could not refresh agent metadata."; state.blockers = ["Could not refresh agent readiness. Check the selected agent in a terminal."]; }
    }).finally(() => {
      if (this.state === state && !this.abort.signal.aborted) {
        state.pending = false; this.reading = undefined; this.switchedModels = undefined;
        // Codex's one metadata read is its account reading; Claude Code's is noted as its account arrives.
        if ((state.agentId === "codex" || state.agentId === "antigravity") && state.account) this.noteAttempt(state.account);
        this.changed();
      }
    });
    this.reading = pending;
    return pending;
  }
  /** Antigravity CLI's latest reading as read, for the billing check, which needs facts the account doesn't keep (its tier). */
  private antigravityReading: AntigravityReading | undefined;
  /** Why Antigravity's terminal sandbox can't run here, so a session runs in always-approve mode; undefined where it can (Kiln Antigravity CLI AC-RUN-02). */
  sandboxProblem: string | undefined;
  /**
   * Takes what a reading says of the terminal sandbox, a launch's own reading included, so a session
   * and the account's tag go by the latest. One that never saw the settings says nothing: the last that did stands.
   */
  noteSandbox(reading: AntigravityReading): void {
    if (reading.config) this.sandboxProblem = reading.sandboxProblem;
  }
  /**
   * Antigravity CLI's account reading for a billing check that isn't a launch's: it joins a read in
   * flight, as a Refresh starts, and takes one only when none has been taken, so every billing
   * target reads the one reading the Accounts card shows.
   */
  async readAntigravityAccount(): Promise<AntigravityReading | undefined> {
    if (this.state.agentId !== "antigravity") throw new Error("Only Antigravity's reader takes an Antigravity account reading.");
    // A read tells its listeners it is pending before it can be joined: a billing check one of them starts lets it get under way first, never starting a second.
    if (this.state.pending && !this.reading) await Promise.resolve();
    if (this.reading || !this.antigravityReading) await this.refresh();
    return this.antigravityReading;
  }
  /**
   * Antigravity CLI's reading (Kiln Antigravity CLI technical design, "One reading", "Not ready"):
   * its models, account and limits, then the skills it loads in each folder the run works in. Each
   * failed check is a readiness blocker saying what is wrong and how to fix it (AC-READY-02).
   */
  private async refreshAntigravity(state: MetadataState, cwds: string[]): Promise<void> {
    const executable = this.options.executable.antigravity ?? "agy";
    const env = { ...this.options.env, ...ANTIGRAVITY_ENV };
    // A plan read that fails keeps an earlier good answer for the same email and sign-in method ("How the account pays").
    const reading = withEarlierPlan(await readAntigravity(executable, this.options.cwd, env, this.abort.signal), state.account, this.accountAttempt?.lastGood?.account);
    if (state !== this.state || this.abort.signal.aborted) return;
    this.antigravityReading = reading;
    this.noteSandbox(reading);
    state.account = reading.installed ? antigravityAccountOf(reading) : undefined;
    state.unanswered = reading.failed && !reading.signedOut ? reading.problem : undefined;
    state.models = reading.models ?? (state.unanswered ? state.models : undefined);
    state.modelListError = reading.models ? undefined : reading.signedOut ? ANTIGRAVITY_NOT_SIGNED_IN : reading.problem ?? "Install Antigravity on PATH, sign in with agy login, then press Refresh in the Accounts card.";
    state.blockers = reading.models ? [] : [state.modelListError!];
    if (state.unanswered) return;
    if (!reading.models) { state.auditSkills = { delivery_audit: false, test_audit: false }; state.optionalSkills = { buildPreflight: false }; state.entrySkill = undefined; return; }
    // Settings Kiln couldn't read are a failed check too: an account that still reads as personal would otherwise start with Tool Permission unchecked.
    if (!reading.config) state.blockers.push(SETTINGS_UNREAD);
    else if (reading.config.toolPermission === "strict") state.blockers.push(STRICT_TOOL_PERMISSION);
    const lists = await Promise.all(cwds.map(async cwd => ({ cwd, skills: await readSkills(executable, reading.version, cwd, env, this.abort.signal) })));
    if (state !== this.state || this.abort.signal.aborted) return;
    const names = lists.map(one => one.skills?.map(skill => skill.name));
    for (const { cwd, skills } of lists) {
      if (!skills) { state.blockers.push(`Kiln couldn't read the skills Antigravity loads in ${cwd}. Press Refresh in the Accounts card.`); continue; }
      for (const required of METHOD_SKILLS) if (!listsOneSkill(skills.map(skill => skill.name), required)) state.blockers.push(missingSkillProblem(required, cwd));
    }
    if (state.blockers.length && state.blockers.every(reason => reason === SETTINGS_UNREAD || reason.startsWith("Kiln couldn't read the skills"))) {
      state.unanswered = state.blockers[0];
      if (names.some(list => !list)) return;
    }
    state.auditSkills = auditSkills(names.map(list => list ?? []));
    state.entrySkill = entrySkill(names);
    state.optionalSkills = { buildPreflight: names.length > 0 && names.every(list => !!list && listsOneSkill(list, "build-preflight")) };
  }
  /** A launch needs the replacement catalogue without waiting for the second usage or skills read. */
  private switchedModels: Promise<void> | undefined;
  get pendingClaudeModels(): Promise<void> | undefined {
    return this.state.models ? undefined : this.switchedModels ?? this.reading;
  }
  /** Publish the required catalogue independently of an optional account/usage refresh. */
  async refreshClaudeModels(): Promise<void> {
    const state = this.state;
    const signedIn = this.claudeSignIn;
    await this.claude.refreshModels?.();
    if (state !== this.state || this.abort.signal.aborted || signedIn !== this.claudeSignIn) return;
    this.takeClaudeModels();
    // A models-only read (an agent the run doesn't need) ends the reader's pending state unless a full read is under way.
    if (!this.reading) state.pending = false;
    this.changed();
  }
  /** Required Claude launch readiness uses the inspected auth inputs; optional usage is independent. */
  /** `since`: when the billing reading this sign-in read belongs to began; usage observed after it is as fresh as the reading. */
  async refreshClaudeForLaunch(cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal, since?: string): Promise<AccountStatus & { delegateModels?: string[]; accountReadFailed?: boolean; readingFailed?: true }> {
    const state = this.state;
    const startedAt = new Date().toISOString();
    let authObservedAt = startedAt;
    const [auth, , skills, versionBlocker] = await Promise.all([
      readAuthStatus({ claude: this.options.executable.claude, cwd, env, signal }).then(auth => { authObservedAt = new Date().toISOString(); return auth; }),
      this.claude.refreshModels?.(),
      Promise.all([...new Set([cwd, ...this.contexts()])].map(async directory => ({ directory, result: await readLaunchCatalogue({ claude: this.options.executable.claude, cwd: directory, env, signal }) }))),
      claudeVersionBlocker(this.options.executable.claude, cwd, env, signal),
    ]);
    // A switch to another agent before or during this read leaves that agent's catalogue and account alone.
    if (state !== this.state || signal.aborted || state.agentId !== "claude_code") return { error: "Claude readiness check was cancelled." };
    this.claudeVersionProblem = versionBlocker;
    this.noteClaudeSignIn(auth);
    state.blockers = versionBlocker ? [versionBlocker] : [];
    for (const { result } of skills) {
      if (!result.ok) state.blockers.push("Could not inspect enabled Claude Code skills. Press Refresh in the Accounts card.");
      else for (const required of METHOD_SKILLS) if (!result.skills.some(name => name === required || name === `enso-method:${required}`)) state.blockers.push(`Enable or install the Enso Method ${required} skill for Claude Code.`);
    }
    const readinessBlocker = state.blockers.join(" ");
    const blockers = state.blockers.length;
    const unread = skills.filter(({ result }) => !result.ok).length;
    const failedRead = !!auth.error && auth.error !== NOT_SIGNED_IN;
    if (auth.error) state.blockers.push(auth.error);
    state.unanswered = blockers === unread && (!auth.error || failedRead) ? state.blockers[0] : undefined;
    this.takeClaudeModels();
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
      // Usage observed after the billing reading began, as when the one Refresh starts a full read beside it, is as fresh as this reading.
      if (!usage.limitsObservedAt || Date.parse(usage.limitsObservedAt) < Date.parse(since ?? startedAt)) account.limitsStale = true;
      if (usage.limitsError) account.limitsError = usage.limitsError;
      if (usage.extraUsage) account.extraUsage = usage.extraUsage;
    } else account.limitsError = "Usage has not been observed for the current authenticated account.";
    if (auth.error && previous) {
      state.account = { ...previous, error: auth.error, stale: true, limitsStale: true };
    } else state.account = account;
    this.changed();
    const delegateModels = skills.flatMap(({ result }) => result.ok ? result.delegateModels : []);
    // Only reads that didn't complete stand in the way: nothing was found for the person to fix.
    const readingFailed = (failedRead || !auth.error && unread > 0) && blockers === unread;
    if (readinessBlocker) return { ...auth, error: readinessBlocker, ...(readingFailed ? { readingFailed } : {}) };
    if (failedRead) return { ...auth, accountReadFailed: true, readingFailed: true, delegateModels };
    return { ...auth, delegateModels };
  }
  private claudeChanged(): void {
    if (this.state.agentId !== "claude_code" || this.state.pending || this.abort.signal.aborted) return;
    // Model catalogue notifications carry no new identity or usage observation.
    if (this.claude.account === this.lastClaudeAccount) {
      this.takeClaudeModels();
      this.changed(); return;
    }
    const previous = this.state.account;
    const signedIn = this.claudeSignIn;
    this.updateClaude();
    const account = this.state.account;
    if (this.claude.refreshModels && (previous?.email !== account?.email || previous?.orgId !== account?.orgId || previous?.plan !== account?.plan || previous?.error !== account?.error)) {
      // A sign-in check that got no answer names no other account, so the list read for this one stays.
      if (signedIn !== this.claudeSignIn) {
        this.state.models = undefined;
        this.state.modelListError = undefined;
        this.switchedModels = this.refreshClaudeModels();
      }
      void this.refresh();
    } else this.changed();
  }
  /** Who Claude Code last said was signed in. A model list is kept only while that is unchanged. */
  private claudeSignIn: string | undefined;
  private noteClaudeSignIn(account: AccountStatus): void {
    if (account.error && account.error !== NOT_SIGNED_IN) return;
    const signedIn = JSON.stringify([account.error, account.email, account.orgId, account.plan]);
    if (signedIn !== this.claudeSignIn) this.state.models = undefined;
    this.claudeSignIn = signedIn;
  }
  /**
   * Takes Claude Code's model list as last read. No failure of that read refuses anything, so the
   * list it gave before stays, and a launch that needs it asks again. Call it once the blockers are set.
   */
  private takeClaudeModels(): void {
    const { state } = this;
    state.models = this.claude.models ?? (this.claude.modelListError ? state.models : undefined);
    state.modelListError = this.claude.modelListError;
    if (!state.blockers.length) state.unanswered = state.modelListError;
  }
  private updateClaude(): void {
    const arrived = this.claude.account !== this.notedClaude;
    this.lastClaudeAccount = this.claude.account;
    this.state.account = this.claude.account ? { ...this.claude.account, agentId: "claude_code" } : undefined;
    if (arrived && this.state.account) { this.notedClaude = this.claude.account; this.noteAttempt(this.state.account); }
    const signIn = this.claude.account ? this.claude.account.error : "Claude Code account is unavailable. Check claude auth login in a terminal.";
    this.state.blockers = [this.claudeVersionProblem, signIn].filter(problem => problem !== undefined);
    // Only signed out is an answer that refuses a launch; any other error is a check that got none.
    this.state.unanswered = this.claudeVersionProblem || signIn === NOT_SIGNED_IN ? undefined : signIn;
    if (this.claude.account) this.noteClaudeSignIn(this.claude.account);
    this.takeClaudeModels();
  }
  /** Records an attempt that finished now. */
  private noteAttempt(account: AgentAccount, outcome = attemptOutcome(this.state.agentId, account), at = new Date().toISOString()): void {
    const lastGood = outcome === "read" ? { at, account } : outcome === "signed_out" ? undefined : this.accountAttempt?.lastGood;
    this.accountAttempt = { account, at, outcome, ...(lastGood ? { lastGood } : {}) };
  }

  /**
   * Cursor CLI's account reading: sign-in, plan and the whole usage report, read once whatever
   * models the run chose. A read asked for while one runs joins it, so a Refresh takes one
   * usage read and every Cursor target reads its pool from it.
   */
  readCursorAccount(): Promise<CursorAccountReading> {
    if (this.state.agentId !== "cursor") throw new Error("Only Grok Build's reader takes a Grok Build account reading.");
    if (this.cursorAccountRead) return this.cursorAccountRead;
    const read = readCursorAccount(this.options.executable.cursor ?? "agent", this.options.cwd, this.options.env, this.abort.signal)
      .then(reading => { this.landCursorReading(reading); return reading; })
      .finally(() => { if (this.cursorAccountRead === read) this.cursorAccountRead = undefined; });
    this.cursorAccountRead = read;
    return read;
  }

  /** Whether a Cursor account reading is in flight. */
  get readingCursorAccount(): boolean { return this.cursorAccountRead !== undefined; }

  /**
   * A Cursor account reading that finished. Whichever attempt finished last is the reading. A
   * launch's own usage read replaces it only when the signed-in account is unchanged.
   */
  landCursorReading(reading: CursorAccountReading, fromLaunch = false): void {
    if (this.state.agentId !== "cursor" || this.abort.signal.aborted) return;
    if (this.accountAttempt && Date.parse(this.accountAttempt.at) > Date.parse(reading.at)) return;
    const held = this.state.account?.accountId;
    if (fromLaunch && held !== undefined && reading.account?.id !== held) return;
    const account = cursorAccountOf(reading);
    this.state.account = account;
    this.noteAttempt(account, reading.signedOut ? "signed_out" : reading.failed ? "failed" : "read", reading.at);
    this.changed();
  }

  onChange(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private changed(): void { for (const listener of this.listeners) listener(); }
  close(): void { clearInterval(this.timer); this.abort.abort(); this.offClaude(); if (this.ownClaude && this.claude instanceof ClaudeInfo) this.claude.close(); }
}
