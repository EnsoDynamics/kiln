// The mockups' sample data as Snapshots (fictional), for the view's tests: Documents found,
// then the progress screens, then the multi-repo delivery mockups' PRD across repositories.

import type { AgentView, PhaseView, RepositoryDetails, RepositoryRow, Snapshot, WaiverView } from "../engine/snapshot.js";
import { billingHeading, cardReading, type BillingCard } from "../billing/cards.js";
import type { StoppedAuditView } from "../engine/stopped-audit.js";
import type { CheckItem, MarkCompleteOffer, WaiverRef } from "../engine/waivers.js";
import { goingOnWords, type GoingOn } from "../engine/going-on.js";
import type { CheckResult } from "../state/records.js";
import type { OutputLine } from "../session/session-output.js";
import { outsideWorkspacePrompt } from "../session/prompts.js";
import type { LiveTarget, TakeoverHold } from "../live/target.js";
import type { PauseNowView } from "../live/pause-now.js";
import type { AccountEntry, AccountsView } from "../engine/accounts-view.js";
import { phasesAtOnceEstimate } from "../engine/parallel-estimate.js";
import { sampleModelsTab, sampleSettingsRows } from "./sample-tabs.js";

/**
 * Each agent's billing as one account card, headed from its next reading (or its last launch) as the snapshot heads it:
 * for a view fixture that sets `agents[].billing` by hand, after it has.
 */
export function withBillingCards<T extends Pick<Snapshot, "agents" | "billingCards">>(snapshot: T): T {
  snapshot.billingCards = snapshot.agents.flatMap((agent): BillingCard[] => {
    const next = agent.billing?.next;
    const launched = agent.billing?.lastLaunch;
    const summary = next ?? launched;
    if (!summary) return [];
    return [{ id: `${agent.agentId}:`, agentId: agent.agentId, agent: agent.agent, ...billingHeading(summary), billed: summary.route === "subscription" ? "subscription" : "unknown",
      ...(launched ? { lastLaunch: launched } : {}), ...(next ? { reading: cardReading(next) } : {}), pending: !!agent.billing?.pending }];
  });
  return snapshot;
}

/** The sample PRD's plan: phases 1, 2 (split into 2a and 2b), 3 and 4, each waiting for the ones before it but the last. */
const SAMPLE_PLAN = [["1", []], ["2a", ["1"]], ["2b", ["2a"]], ["3", ["2b"]], ["4", ["2b"]]].map(([id, waits]) => ({ id: id as string, title: "", file: "", closed: false, repositories: [], waits: waits as string[] }));

export function documentsFoundSnapshot(overrides: { settings?: Partial<Snapshot["settings"]>; documents?: Partial<NonNullable<Snapshot["documents"]>> } & Partial<Omit<Snapshot, "settings" | "documents">> = {}): Snapshot {
  const { settings, documents, ...rest } = overrides;
  return {
    mergeAgent: "Claude Code",
    settingsRows: sampleSettingsRows(), modelsTab: sampleModelsTab({ over: { requirements: "Done before Kiln", refining_design: "Done before Kiln" } }), estimates: phasesAtOnceEstimate(SAMPLE_PLAN, new Set()),
    billingCards: [],
    accounts: { readAt: "2026-10-17T13:15:00Z", reading: false, entries: [{
      id: "claude_code:alex@acme-shop.dev", agentId: "claude_code", agent: "Claude Code", tag: "first_choice", shown: "in_use", subject: "1", identity: "alex@acme-shop.dev", plan: "Max plan", usage: "read", readAt: "2026-10-17T13:15:00Z",
      billingLine: "Claude subscription.",
      limits: [
        { label: "5-hour", state: "read", percent: 13, near: false },
        { label: "Weekly", state: "read", percent: 22, near: false },
        { label: "Weekly · Fable", state: "read", percent: 0, near: false, scope: { by: "model", name: "Fable" } },
      ],
    }] },
    feature: { name: "Customer returns", repositoryName: "acme-shop", repositoryLabel: "acme-shop", multiRepository: false, prdFolder: "docs/prds/customer-returns/", state: "not_started", phasesDone: 0, phasesTotal: 5 },
    documents: {
      prd: { file: "customer-returns-prd.md", criteriaCount: 14, firstLabel: "AC-RET-01", lastLabel: "AC-RET-14" },
      design: { file: "technical-design.md", criteriaCited: 14 },
      assumptions: { file: "assumptions.md", total: 11, notYetConfirmed: 2 },
      plan: {
        phaseDocCount: 6,
        leafCount: 5,
        closedCount: 0,
        phases: [
          { id: "1", title: "Return intake", closed: false, repositories: [] },
          { id: "2", title: "Refund routing", splitInto: ["2a", "2b"], closed: false, repositories: [] },
          { id: "2a", title: "Card refunds", closed: false, repositories: [] },
          { id: "2b", title: "Store credit", closed: false, repositories: [] },
          { id: "3", title: "Returns dashboard", closed: false, repositories: [] },
          { id: "4", title: "Restock check-in", closed: false, repositories: [] },
        ],
      },
      checks: [
        { name: "Every phase cites its criteria", passed: true },
        { name: "Dependencies point backward", passed: true },
        { name: "This PRD’s documents are committed", passed: true },
      ],
      ...documents,
    },
    settings: {
      models: { tiers: { demanding: 0, standard: 0, mechanical: 0, notRated: 4 }, source: "defaults", mode: "recommended", fallback: { use: "never", thresholds: { claude_code: 95, codex: 95, cursor: 95, antigravity: 95 }, enabled: false }, audits: { choice: { agentId: "claude_code", agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" }, changedByYou: false, change: { available: true } }, revision: "missing" },
      keepAwake: true,
      resumeAfterUsageLimit: true,
      workspaceFolder: "~/devel/.worktrees/customer-returns",
      worktreePath: "~/devel/acme-shop-kiln/customer-returns",
      featureBranch: "feature/customer-returns",
      baseBranch: "develop",
      baseBranches: ["develop", "main"],
      baseCheck: "ok",
      fixed: { workspaceFolder: true, featureBranch: false, worktreePath: false },
      fieldErrors: {},
      ...settings,
    },
    repositories: [
      { name: "acme-shop", label: "acme-shop", addressPath: "acme/acme-shop", checkoutFolder: "~/devel/acme-shop", kind: "prd", baseBranch: "develop", baseBranches: ["develop", "main"], baseCheck: "ok", worktreePath: "~/devel/acme-shop-kiln/customer-returns", fixed: false, fieldErrors: {} },
    ],
    phases: [],
    pause: { pending: false, active: false },
    agents: [claudeAgent({
      email: "alex@acme-shop.dev",
      plan: "Max plan",
      startedAt: "2026-10-17T13:15:00Z",
      updatedAt: "2026-10-17T13:15:00Z",
      limitsObservedAt: "2026-10-17T13:15:00Z",
      limits: [
        { kind: "session", label: "5-hour window", shortLabel: "5-hour", percent: 13, nearLimit: false },
        { kind: "weekly_all", label: "Weekly", shortLabel: "weekly", percent: 22, nearLimit: false },
        { kind: "weekly_scoped", scope: { by: "model", name: "Fable" }, label: "Weekly · Fable", shortLabel: "Fable", percent: 0, nearLimit: false },
      ],
    })],
    ...rest,
  };
}

export type AccountView = NonNullable<AgentView["account"]>;

export const CLAUDE_MODELS = [
  { value: "opus", displayName: "Opus 5.5", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { value: "fable", displayName: "Fable 5.1", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { value: "sonnet", displayName: "Sonnet 5.5", efforts: ["low", "medium", "high", "xhigh", "max"] },
];

/** Claude Code as the one agent every activity needs, in use, with this account. */
export function claudeAgent(account: AccountView | undefined, change: Partial<AgentView> = {}): AgentView {
  return { agentId: "claude_code", agent: "Claude Code", installed: true, pending: false, inUse: true, neededBy: { activities: ["1", "2a", "2b", "3", "4"], fallbackOnly: false }, models: CLAUDE_MODELS, ...(account ? { account: { ...account, inUse: true } } : {}), ...change };
}

/** The in-use agent's account in a sample snapshot. */
/** The agent entry the snapshot's current activity runs on. */
export function inUse(snapshot: Snapshot): AgentView {
  return snapshot.agents.find((agent) => agent.inUse)!;
}

/**
 * Makes one agent the run's only needed, in-use agent, keeping the in-use entry's account and billing:
 *
 *   useAgent(runningSnapshot(), "codex")  // a run whose every activity is on Codex
 */
export function useAgent(snapshot: Snapshot, agentId: AgentView["agentId"]): Snapshot {
  const current = snapshot.agents.find((agent) => agent.inUse) ?? snapshot.agents[0];
  snapshot.agents = [{ ...(current ?? claudeAgent(undefined)), agentId, agent: agentId === "codex" ? "Codex" : "Claude Code", inUse: true }];
  return snapshot;
}

export function inUseAccount(snapshot: Snapshot): AccountView | undefined {
  return snapshot.agents.find((agent) => agent.inUse)?.account;
}

// ---- The progress mockups' sample data (fictional). Times are the mockups' local times in
// New York (EDT, UTC−4); the tests that read them set TZ to America/New_York.

/** 11:47 AM on the mockups' day, when Running and Phase detail were drawn. */
export const RUNNING_NOW = Date.parse("2026-10-17T15:47:00Z");

const WORKTREE = "~/devel/acme-shop-kiln/customer-returns";
const BRANCH = "feature/customer-returns";

function details(from: string, to: string | undefined, effort: "high" | "medium", commitCount: number | undefined, latestCommit: string | undefined, sessionId: string): NonNullable<PhaseView["details"]> {
  return {
    from,
    ...(to ? { to } : {}),
    model: "Opus 5.5",
    effort,
    worktree: WORKTREE,
    branch: BRANCH,
    ...(commitCount === undefined ? {} : { commitCount }),
    ...(latestCommit ? { latestCommit } : {}),
    sessionId,
  };
}

const PHASE_1: PhaseView = {
  id: "1",
  title: "Return intake",
  file: "phase-1-return-intake.md",
  state: "done",
  sessionStartedAt: "2026-10-17T13:17:00Z",
  doneAt: "2026-10-17T14:09:00Z",
  pushedSha: "a1c4e09f3b2d",
  finishedByPerson: false,
  details: details("2026-10-17T13:17:00Z", "2026-10-17T14:09:00Z", "high", 3, "a1c4e09f3b2d", "4f2a9c1e-7b3d-4c8a-a5e6-1d9f0b2c7e34"),
};
const PHASE_2: PhaseView = { id: "2", title: "Refund routing", file: "phase-2-refund-routing.md", state: "split", splitInto: ["2a", "2b"], finishedByPerson: false };
const PHASE_2A: PhaseView = {
  id: "2a",
  title: "Card refunds",
  file: "phase-2a-card-refunds.md",
  state: "done",
  sessionStartedAt: "2026-10-17T14:09:00Z",
  doneAt: "2026-10-17T14:57:00Z",
  pushedSha: "5d81b37a90c1",
  finishedByPerson: false,
  details: details("2026-10-17T14:09:00Z", "2026-10-17T14:57:00Z", "medium", 4, "5d81b37a90c1", "9b0e3d72-1c5a-4f6e-b8d2-3a7c6e0f9d15"),
};
const PHASE_2B = { id: "2b", title: "Store credit", file: "phase-2b-store-credit.md", finishedByPerson: false } as const;
const PHASE_3 = { id: "3", title: "Returns dashboard", file: "phase-3-returns-dashboard.md", finishedByPerson: false } as const;
const PHASE_4: PhaseView = { id: "4", title: "Restock check-in", file: "phase-4-restock-check-in.md", state: "planned", finishedByPerson: false };

const SESSION_2B = "7c1e9f2a-4b6d-4e1a-9c3f-2d8b5a6e1f04";
const SESSION_3 = "e3b07d51-92c4-4f8e-a1d6-5c0f4e7b2a19";

function underwaySettings(): Snapshot["settings"] {
  const settings: Snapshot["settings"] = { ...documentsFoundSnapshot().settings, fixed: { workspaceFolder: true, featureBranch: true, worktreePath: true } };
  delete settings.baseBranches;
  delete settings.baseCheck;
  return settings;
}

/** The PRD's one repository once Kiln has set it up. */
const UNDERWAY_REPOSITORIES: RepositoryRow[] = [{ name: "acme-shop", label: "acme-shop", addressPath: "acme/acme-shop", checkoutFolder: "~/devel/acme-shop", kind: "prd", baseBranch: "develop", worktreePath: "~/devel/acme-shop-kiln/customer-returns", fixed: true, fieldErrors: {} }];

const ACCOUNT: AccountView = {
  email: "alex@acme-shop.dev",
  plan: "Max plan",
  startedAt: "2026-10-17T15:45:00Z",
  updatedAt: "2026-10-17T15:45:00Z",
  limitsObservedAt: "2026-10-17T15:45:00Z",
  limits: [
    { kind: "session", label: "5-hour window", shortLabel: "5-hour", percent: 82, resetsAt: "2026-10-17T16:59:00Z", nearLimit: true },
    { kind: "weekly_all", label: "Weekly", shortLabel: "weekly", percent: 41, resetsAt: "2026-10-21T16:00:00Z", nearLimit: false },
    { kind: "weekly_scoped", scope: { by: "model", name: "Fable" }, label: "Weekly · Fable", shortLabel: "Fable", percent: 6, resetsAt: "2026-10-21T16:00:00Z", nearLimit: false },
  ],
};

/** ACCOUNT as the Accounts card's entry: its 5-hour limit close, with fallbacks off, so the line is a close limit's. */
function accountEntry(tag: AccountEntry["tag"]): AccountEntry {
  return {
    id: "claude_code:alex@acme-shop.dev", agentId: "claude_code", agent: "Claude Code", tag, shown: "in_use", identity: "alex@acme-shop.dev", plan: "Max plan", usage: "read", readAt: "2026-10-17T15:45:00Z",
    billingLine: "Claude subscription.",
    limits: [
      { label: "5-hour", state: "read", percent: 82, resetsAt: "2026-10-17T16:59:00Z", near: true },
      { label: "Weekly", state: "read", percent: 41, resetsAt: "2026-10-21T16:00:00Z", near: false },
      { label: "Weekly · Fable", state: "read", percent: 6, resetsAt: "2026-10-21T16:00:00Z", near: false, scope: { by: "model", name: "Fable" } },
    ],
    falls: "nowhere", closeness: { state: "close", points: 18, mark: 100, percent: 82, limit: "5-hour", activity: "phase 3", fallback: false },
  };
}

function underway(rest: Partial<Snapshot> & Pick<Snapshot, "feature" | "phases">): Snapshot {
  const repositories = rest.repositories ?? UNDERWAY_REPOSITORIES;
  const over = rest.feature.state === "complete";
  const paused = rest.feature.state === "paused";
  return { mergeAgent: "Claude Code", repositories, estimates: phasesAtOnceEstimate(SAMPLE_PLAN, new Set(over ? SAMPLE_PLAN.map(phase => phase.id) : paused ? ["1", "2a"] : ["1", "2a", "2b"]), over || paused ? [] : ["2b"]),
    settingsRows: sampleSettingsRows({ runStarted: true, buildOver: over, pullRequestOpen: over }), modelsTab: sampleModelsTab({ over: { requirements: "Done before Kiln", refining_design: "Done before Kiln", preflight: "Done", ...(over ? { demanding: "Done", standard: "Done", mechanical: "Done", audits: "Done" } : {}) } }),
    pause: { pending: false, active: false }, agents: [claudeAgent(ACCOUNT)], billingCards: [],
    accounts: { readAt: "2026-10-17T15:45:00Z", reading: false, entries: [accountEntry("in_use")] }, ...rest,
    settings: { earlyMerges: { on: false, pending: false }, ...(rest.settings ?? underwaySettings()) } };
}

const FEATURE = { name: "Customer returns", repositoryName: "acme-shop", repositoryLabel: "acme-shop", multiRepository: false, prdFolder: "docs/prds/customer-returns/", phasesTotal: 5, startedAt: "2026-10-17T13:17:00Z" };

/** Running and Phase detail: phase 2b, Store credit, at Deliverable review, its reviewer working. */
export function runningSnapshot(): Snapshot {
  return underway({
    feature: { ...FEATURE, state: "implementing", currentPhaseId: "2b", phasesDone: 2 },
    phases: [PHASE_1, PHASE_2, PHASE_2A, { ...PHASE_2B, state: "implementing", sessionStartedAt: "2026-10-17T14:58:00Z" }, { ...PHASE_3, state: "planned" }, PHASE_4],
    current: {
      phaseId: "2b",
      sessionId: SESSION_2B,
      model: "Opus 5.5",
      effort: "high",
      startedAt: "2026-10-17T14:58:00Z",
      steps: [
        { name: "Build", state: "finished", startedAt: "2026-10-17T14:58:00Z" },
        { name: "Deliverable review", state: "current", startedAt: "2026-10-17T15:44:16Z" },
        { name: "Test hardening", state: "unreached" },
        { name: "Test & commit", state: "unreached" },
        { name: "Refactor pass", state: "unreached" },
        { name: "Push", state: "unreached" },
      ],
      seenInSession: { text: "deliverable-review skill started", at: "2026-10-17T15:45:00Z" },
      latestLine: { line: 1284, at: "2026-10-17T15:46:58Z", source: "reviewer", text: "The credit multiplier is applied before rounding; checking that against…" },
      repositories: [],
      reviewerWorking: true,
    },
  });
}

/** Phase detail's session output, as drawn. */
export const PHASE_DETAIL_LINES: OutputLine[] = [
  { line: 1277, at: "2026-10-17T15:44:02Z", source: "tool", text: "Bash pytest tests/returns -k store_credit -q" },
  { line: 1278, at: "2026-10-17T15:44:09Z", source: "out", text: "23 passed in 4.81s" },
  { line: 1279, at: "2026-10-17T15:44:15Z", source: "claude", text: "AC-RET-08 to AC-RET-10 have passing tests. Running deliverable review now." },
  { line: 1280, at: "2026-10-17T15:44:16Z", source: "skill", text: "Skill deliverable-review" },
  { line: 1281, at: "2026-10-17T15:45:01Z", source: "tool", text: "Agent fresh-eyes reviewer · 7 changed files" },
  { line: 1282, at: "2026-10-17T15:45:40Z", source: "reviewer", text: "Read src/returns/store_credit.py" },
  { line: 1283, at: "2026-10-17T15:46:22Z", source: "reviewer", text: "Read src/returns/models.py" },
];

/** Paused after phase 2a, with phase 2b next. */
export function pausedSnapshot(): Snapshot {
  return underway({
    feature: { ...FEATURE, state: "paused", phasesDone: 2 },
    phases: [PHASE_1, PHASE_2, PHASE_2A, { ...PHASE_2B, state: "next" }, { ...PHASE_3, state: "planned" }, PHASE_4],
    pause: { pending: false, active: true, requestedAt: "2026-10-17T14:20:00Z" },
    // No activity is in use: the lead is the account phase 2b will run on, with the line on how to switch accounts.
    accounts: { readAt: "2026-10-17T15:45:00Z", reading: false, entries: [{ ...accountEntry("first_choice"), subject: "2b", switchAccount: true }] },
  });
}

/** Needs you, ended with a message: phase 2b stopped at 11:52 AM. */
export function needsYouMessageSnapshot(): Snapshot {
  return underway({
    feature: { ...FEATURE, state: "needs_you", currentPhaseId: "2b", phasesDone: 2, stoppedAt: "2026-10-17T15:52:00Z" },
    phases: [PHASE_1, PHASE_2, PHASE_2A, { ...PHASE_2B, state: "needs_you", sessionStartedAt: "2026-10-17T14:58:00Z" }, { ...PHASE_3, state: "planned" }, PHASE_4],
    needsYou: {
      phaseId: "2b",
      kind: "done_check",
      stoppedAt: "2026-10-17T15:52:00Z",
      // A session that ended on its own, with its transcript: Resume is offered (usage-limit recovery AC-RESUME-01).
      resumeOffered: true,
      finalMessage:
        "**Critical finding, stopping to surface:** the reviewer found that develop has since added its own migration 0042 (gift cards), so this branch’s `0042_store_credits` clashes with it. The store-credit tests pass here, but the migration won’t apply once this branch meets develop.\n\nRecommendation: rebase feature/customer-returns on develop and renumber this migration to 0043. Nothing for 2b is committed yet.",
      exitCode: 0,
      lastSkill: { name: "deliverable-review", at: "2026-10-17T15:44:00Z" },
      checks: [
        { name: "Phase doc closed", passed: false, facts: ["No Closed line in phase-2b-store-credit.md"] },
        { name: "Everything committed", passed: false, facts: ["12 new files in src/store-credit/, not committed"] },
        { name: "Pushed", passed: true, facts: ["Matches origin at 5d81b37"] },
      ],
      checkedAt: "2026-10-17T15:52:00Z",
      resumeCommand: `cd ${WORKTREE} && claude --resume ${SESSION_2B}`,
      freshSessionPrompt: "Use the implement-from-requirements skill to implement `docs/prds/customer-returns/phase-2b-store-credit.md` …",
      freshSessionCommand: `cd ${WORKTREE} && claude`,
      outputLineCount: 612,
      sessionEndedAt: "2026-10-17T15:52:00Z",
      steps: [
        { name: "Build", state: "finished", startedAt: "2026-10-17T14:58:00Z" },
        { name: "Deliverable review", state: "current", startedAt: "2026-10-17T15:44:00Z" },
        { name: "Test hardening", state: "unreached" },
        { name: "Test & commit", state: "unreached" },
        { name: "Refactor pass", state: "unreached" },
        { name: "Push", state: "unreached" },
      ],
      sessionId: SESSION_2B,
      model: "Opus 5.5",
      effort: "high",
      sessionStartedAt: "2026-10-17T14:58:00Z",
      repositories: [],
    },
  });
}

/** Needs you, crashed: phase 3 exited 1 with no final message at 1:21 PM. */
export function needsYouCrashedSnapshot(): Snapshot {
  const done2b: PhaseView = { ...PHASE_2B, state: "done", sessionStartedAt: "2026-10-17T14:58:00Z", doneAt: "2026-10-17T16:17:00Z", pushedSha: "7f3a91c", finishedByPerson: true };
  return underway({
    feature: { ...FEATURE, state: "needs_you", currentPhaseId: "3", phasesDone: 3, stoppedAt: "2026-10-17T17:21:00Z" },
    phases: [PHASE_1, PHASE_2, PHASE_2A, done2b, { ...PHASE_3, state: "needs_you", sessionStartedAt: "2026-10-17T16:17:00Z" }, PHASE_4],
    needsYou: {
      phaseId: "3",
      kind: "done_check",
      stoppedAt: "2026-10-17T17:21:00Z",
      resumeOffered: true,
      exitCode: 1,
      lastSkill: { name: "test-hardening", at: "2026-10-17T17:15:00Z" },
      lastLines: [
        { line: 2028, at: "2026-10-17T17:20:51Z", source: "claude", text: "Running the dashboard Playwright suite. It needs the dev server on 5173; starting it." },
        { line: 2029, at: "2026-10-17T17:20:52Z", source: "tool", text: "Bash npm run dev &" },
        { line: 2030, at: "2026-10-17T17:20:55Z", source: "stderr", text: "Error: listen EADDRINUSE: address already in use :::5173" },
        { line: 2031, at: "2026-10-17T17:21:03Z", source: "exit", text: "Process exited with code 1" },
      ],
      checks: [
        { name: "Phase doc closed", passed: false, facts: ["No Closed line in phase-3-returns-dashboard.md"] },
        { name: "Everything committed", passed: true, facts: ["Latest commit a41c9e2, tree clean"] },
        { name: "Pushed", passed: false, facts: ["a41c9e2 isn’t on origin yet"] },
      ],
      checkedAt: "2026-10-17T17:21:00Z",
      steps: [
        { name: "Build", state: "finished", startedAt: "2026-10-17T16:17:00Z" },
        { name: "Deliverable review", state: "finished", startedAt: "2026-10-17T16:58:00Z" },
        { name: "Test hardening", state: "current", startedAt: "2026-10-17T17:15:00Z" },
        { name: "Test & commit", state: "unreached" },
        { name: "Refactor pass", state: "unreached" },
        { name: "Push", state: "unreached" },
      ],
      resumeCommand: `cd ${WORKTREE} && claude --resume ${SESSION_3}`,
      freshSessionPrompt: "Use the implement-from-requirements skill to implement `docs/prds/customer-returns/phase-3-returns-dashboard.md` …",
      freshSessionCommand: `cd ${WORKTREE} && claude`,
      outputLineCount: 2031,
      sessionEndedAt: "2026-10-17T17:21:03Z",
      sessionId: SESSION_3,
      model: "Opus 5.5",
      effort: "high",
      sessionStartedAt: "2026-10-17T16:17:00Z",
      repositories: [{ name: "acme-shop", commits: [{ sha: "a41c9e2d0b11", subject: "feat(returns): returns dashboard (phase 3)" }] }],
    },
  });
}

/**
 * Complete's PRD totals (time totals AC-TOTAL-02): the phase rows' 5h 37m of sessions, and the
 * minute between phases 2a and 2b, from 9:17 AM to 2:55 PM.
 */
const COMPLETE_TIMING = { runningMs: 337 * 60_000, waitingMs: 60_000, asOf: "2026-10-17T18:55:00Z" };

/** Complete: pull request #218 ready for review at 2:55 PM. */
export function completeSnapshot(): Snapshot {
  const done = (phase: { id: string; title: string; file: string }, from: string, to: string, sha: string, commits: number, sessionId: string, byPerson: boolean): PhaseView => ({
    ...phase,
    state: "done",
    sessionStartedAt: from,
    doneAt: to,
    pushedSha: sha,
    finishedByPerson: byPerson,
    details: details(from, to, "high", commits, sha, sessionId),
  });
  return underway({
    feature: { ...FEATURE, state: "complete", phasesDone: 5, completedAt: "2026-10-17T18:55:00Z", timing: COMPLETE_TIMING },
    phases: [
      PHASE_1,
      PHASE_2,
      PHASE_2A,
      done(PHASE_2B, "2026-10-17T14:58:00Z", "2026-10-17T16:17:00Z", "7f3a91c5e2aa", 2, SESSION_2B, true),
      done(PHASE_3, "2026-10-17T16:17:00Z", "2026-10-17T17:48:00Z", "b29e6f0c7d31", 5, SESSION_3, true),
      done({ id: "4", title: "Restock check-in", file: "phase-4-restock-check-in.md" }, "2026-10-17T17:48:00Z", "2026-10-17T18:46:00Z", "0c4d8a2e9f10", 3, "2d6c8f40-5e1b-4a9d-8c73-0f4e9b1a6d28", false),
      { id: "pr", kind: "final_delivery", title: "Final pull request", file: "pull request session", state: "done", sessionStartedAt: "2026-10-17T18:46:00Z", doneAt: "2026-10-17T18:55:00Z", finishedByPerson: false },
    ],
    pullRequests: [{ repository: "acme-shop", number: 218, title: "Customer returns: intake, refund routing, dashboard and restock", url: "https://github.com/acme/acme-shop/pull/218", head: BRANCH, base: "develop", commits: 17, additions: 2184, deletions: 312 }],
  });
}

// ---- The multi-repo delivery mockups' sample data (fictional): the same feature with its PRD in
// product and its code in returns-api and storefront, notifications added in phase 2b
// (docs/changes/kiln-multi-repo-delivery/mockups/).

const WORKSPACE = "~/devel/acme/.worktrees/customer-returns";
const MULTI_FEATURE = { ...FEATURE, repositoryName: "product", repositoryLabel: "product", multiRepository: true };

function multiRow(name: string, kind: RepositoryRow["kind"], baseBranch: string, extra: Partial<RepositoryRow> = {}): RepositoryRow {
  return { name, label: name, addressPath: `acme/${name}`, checkoutFolder: `~/devel/acme/${name}`, kind, baseBranch, worktreePath: `${WORKSPACE}/${name}`, fixed: true, fieldErrors: {}, ...extra };
}

/** Documents found for the PRD across three repositories (kiln-screen-documents-found-repositories.html). */
export function documentsFoundRepositoriesSnapshot(): Snapshot {
  const snapshot = documentsFoundSnapshot({ settings: { workspaceFolder: WORKSPACE, worktreePath: `${WORKSPACE}/product`, baseBranch: "main", baseBranches: ["main"], fixed: { workspaceFolder: false, featureBranch: false, worktreePath: false } } });
  const repositories: Record<string, string[]> = { "1": ["returns-api"], "2": ["returns-api"], "2a": ["returns-api"], "2b": ["returns-api", "storefront"], "3": ["storefront"], "4": ["returns-api"] };
  const documents = snapshot.documents!;
  return {
    ...snapshot,
    feature: { ...snapshot.feature, repositoryName: "product", repositoryLabel: "product", multiRepository: true },
    documents: {
      ...documents,
      plan: { ...documents.plan!, phases: documents.plan!.phases.map((phase) => ({ ...phase, repositories: repositories[phase.id]! })) },
      checks: [
        { name: "Every phase cites its criteria", passed: true },
        { name: "Dependencies point backward", passed: true },
        { name: "Repositories found on this computer", passed: true },
        { name: "This PRD’s documents are committed", passed: true },
      ],
    },
    repositories: [
      multiRow("product", "prd", "main", { baseBranches: ["main"], baseCheck: "ok", fixed: false }),
      multiRow("returns-api", "named", "develop", { baseBranches: ["develop", "main"], baseCheck: "ok", fixed: false }),
      multiRow("storefront", "named", "develop", { baseBranches: ["develop", "main"], baseCheck: "ok", fixed: false }),
    ],
  };
}

// ---- The find repositories anywhere mockup's sample data (fictional): product at ~/code/acme/product,
// returns-api beside it, storefront under acme-labs (docs/changes/kiln-find-repositories-anywhere/mockups/).

/**
 * Documents found in the mockup's states: 1 every repository found, 2 asks where storefront is,
 * 3 asks which of two checkouts, 4 after the answer, with Change.
 */
export function findRepositoriesSnapshot(state: 1 | 2 | 3 | 4): Snapshot {
  const base = documentsFoundRepositoriesSnapshot();
  const row = (name: string, addressPath: string, folder: string | undefined, kind: RepositoryRow["kind"], baseBranch: string, extra: Partial<RepositoryRow> = {}): RepositoryRow =>
    ({ name, label: name, addressPath, ...(folder ? { checkoutFolder: folder } : {}), kind, baseBranch, baseBranches: baseBranch ? [baseBranch, "main"].filter((one, index, all) => all.indexOf(one) === index) : [], baseCheck: "ok", worktreePath: `~/code/acme/.worktrees/customer-returns/${name}`, fixed: false, fieldErrors: {}, ...extra });
  const question = state === 2
    ? { kind: "where" as const, repository: "acme-labs/storefront", label: "storefront", searchedFrom: "~/code/acme", checkouts: [], found: 0 }
    : { kind: "which" as const, repository: "acme-labs/storefront", label: "storefront", searchedFrom: "~/code/acme", found: 2, checkouts: [
      { folder: "~/code/acme-labs/storefront", remote: "git@github.com:acme-labs/storefront.git", pickable: true },
      { folder: "~/code/archive/storefront", remote: "git@github.com:acme-labs/storefront.git", pickable: true },
    ] };
  const asking = state === 2 || state === 3;
  const storefront = asking
    ? row("storefront", "acme-labs/storefront", undefined, "named", "", { baseBranches: [], fixed: true, question })
    : row("storefront", "acme-labs/storefront", state === 4 ? "/Volumes/work/storefront" : "~/code/acme-labs/storefront", "named", "develop", { located: state === 4 ? "answer" : "search" });
  const documents = base.documents!;
  return {
    ...base,
    settings: { ...base.settings, workspaceFolder: "~/code/acme/.worktrees/customer-returns", ...(asking ? { startBlockedBy: state === 2 ? "Tell Kiln where acme-labs/storefront is to start." : "Tell Kiln which checkout of acme-labs/storefront to use to start." } : {}) },
    documents: { ...documents, checks: documents.checks.map((check) => (check.name === "Repositories found on this computer" && asking ? { name: "1 repository to locate", passed: true, locate: true as const } : check)) },
    repositories: [
      row("product", "acme/product", "~/code/acme/product", "prd", "main", { baseBranches: ["main"] }),
      row("returns-api", "acme/returns-api", "~/code/acme/returns-api", "named", "develop", { located: "beside" }),
      storefront,
    ],
  };
}

/** The four repositories once underway, notifications added in phase 2b. */
const MULTI_REPOSITORIES: RepositoryRow[] = [
  multiRow("product", "prd", "main"),
  multiRow("returns-api", "named", "develop"),
  multiRow("storefront", "named", "develop"),
  multiRow("notifications", "added", "main", { addedInPhase: "2b" }),
];

/** A screen underway across the four repositories: their settings and rows replace any one-repository snapshot's in `rest`. */
function multiUnderway(rest: Partial<Snapshot> & Pick<Snapshot, "feature" | "phases">): Snapshot {
  return underway({ ...rest, settings: { ...underwaySettings(), workspaceFolder: WORKSPACE, worktreePath: `${WORKSPACE}/product`, baseBranch: "main" }, repositories: MULTI_REPOSITORIES });
}

/** A repository's line in a phase's Details: its worktree and branch, commit count and latest commit. */
function inRepository(name: string, commitCount: number, latestCommit: string, addedInPhase?: string): RepositoryDetails {
  return { name, ...(addedInPhase ? { addedInPhase } : {}), worktree: `${WORKSPACE}/${name}`, branch: BRANCH, commitCount, latestCommit };
}

/** A Done phase across repositories: the snapshot keeps the PRD's repository's pushed commit and count beside the per-repository facts. */
function multiDone(phase: { id: string; title: string; file: string }, from: string, to: string, sessionId: string, effort: "high" | "medium", byPerson: boolean, repositories: RepositoryDetails[]): PhaseView {
  const product = repositories.find((repository) => repository.name === "product")!;
  return {
    ...phase,
    state: "done",
    sessionStartedAt: from,
    doneAt: to,
    pushedSha: product.latestCommit,
    finishedByPerson: byPerson,
    pushedRepositoryCount: repositories.length,
    details: { ...details(from, to, effort, product.commitCount, product.latestCommit, sessionId), worktree: `${WORKSPACE}/product`, repositories },
  };
}

const MULTI_PHASE_1 = multiDone(PHASE_1, "2026-10-17T13:17:00Z", "2026-10-17T14:09:00Z", "4f2a9c1e-7b3d-4c8a-a5e6-1d9f0b2c7e34", "high", false, [inRepository("product", 1, "3e8b2f1d4a07"), inRepository("returns-api", 2, "a1c4e09f3b2d")]);
const MULTI_PHASE_2A = multiDone(PHASE_2A, "2026-10-17T14:09:00Z", "2026-10-17T14:57:00Z", "9b0e3d72-1c5a-4f6e-b8d2-3a7c6e0f9d15", "medium", false, [inRepository("product", 1, "9a0c6e2b5d18"), inRepository("returns-api", 3, "5d81b37a90c1")]);

/** Complete: four pull requests ready for review at 2:55 PM (kiln-screen-complete-repositories.html). */
export function completeRepositoriesSnapshot(): Snapshot {
  const github = (repository: string, number: number) => `https://github.com/acme/${repository}/pull/${number}`;
  return multiUnderway({
    feature: { ...MULTI_FEATURE, state: "complete", phasesDone: 5, completedAt: "2026-10-17T18:55:00Z", timing: COMPLETE_TIMING },
    phases: [
      MULTI_PHASE_1,
      PHASE_2,
      MULTI_PHASE_2A,
      multiDone(PHASE_2B, "2026-10-17T14:58:00Z", "2026-10-17T16:17:00Z", SESSION_2B, "high", true, [
        inRepository("product", 1, "e07a4c8f2b91"),
        inRepository("returns-api", 2, "7f3d9a0c6e12"),
        inRepository("storefront", 1, "c41e8b5d7a03"),
        inRepository("notifications", 2, "2b6f1d3e9c48", "2b"),
      ]),
      multiDone(PHASE_3, "2026-10-17T16:17:00Z", "2026-10-17T17:48:00Z", SESSION_3, "high", true, [inRepository("product", 1, "2f7b9e0a4c65"), inRepository("storefront", 4, "8d4a1c6f0e27")]),
      multiDone({ id: "4", title: "Restock check-in", file: "phase-4-restock-check-in.md" }, "2026-10-17T17:48:00Z", "2026-10-17T18:46:00Z", "2d6c8f40-5e1b-4a9d-8c73-0f4e9b1a6d28", "high", false, [
        inRepository("product", 1, "61d2f0c8b3a4"),
        inRepository("returns-api", 2, "0b9e3a7d5f16"),
      ]),
      { id: "pr", kind: "final_delivery", title: "Final pull request", file: "pull request session", state: "done", sessionStartedAt: "2026-10-17T18:46:00Z", doneAt: "2026-10-17T18:55:00Z", finishedByPerson: false },
    ],
    pullRequests: [
      { repository: "product", number: 12, title: "Customer returns: phase documents", url: github("product", 12), head: BRANCH, base: "main", commits: 5, additions: 5, deletions: 0 },
      { repository: "returns-api", number: 57, title: "Customer returns: intake, refunds, store credit and restock", url: github("returns-api", 57), head: BRANCH, base: "develop", commits: 9, additions: 1402, deletions: 201 },
      { repository: "storefront", number: 218, title: "Customer returns: store credit and returns dashboard", url: github("storefront", 218), head: BRANCH, base: "develop", commits: 5, additions: 694, deletions: 103 },
      { repository: "notifications", number: 9, title: "Customer returns: store credit emails", url: github("notifications", 9), head: BRANCH, base: "main", commits: 2, additions: 88, deletions: 8 },
    ],
  });
}

/** Running across repositories: phase 2b, with commits so far in returns-api and in notifications, added during it. */
export function runningRepositoriesSnapshot(): Snapshot {
  const snapshot = runningSnapshot();
  return multiUnderway({
    ...snapshot,
    feature: { ...snapshot.feature, repositoryName: "product", repositoryLabel: "product", multiRepository: true },
    phases: [MULTI_PHASE_1, PHASE_2, MULTI_PHASE_2A, ...snapshot.phases.slice(3)],
    current: {
      ...snapshot.current!,
      repositories: [
        { name: "returns-api", commits: [{ sha: "7f3d9a0c6e12", subject: "feat(credit): store credit ledger (phase 2b)" }, { sha: "4c1a8e5b2d90", subject: "test(credit): ledger balances" }] },
        { name: "notifications", commits: [{ sha: "2b6f1d3e9c48", subject: "feat(emails): store credit issued email (phase 2b)" }] },
      ],
    },
  });
}

/** Needs you across repositories: phase 3 stopped with storefront's work not committed or pushed. */
export function needsYouRepositoriesSnapshot(): Snapshot {
  const snapshot = needsYouCrashedSnapshot();
  const complete = completeRepositoriesSnapshot();
  return multiUnderway({
    ...snapshot,
    feature: { ...snapshot.feature, repositoryName: "product", repositoryLabel: "product", multiRepository: true },
    phases: [...complete.phases.slice(0, 4), { ...PHASE_3, state: "needs_you", sessionStartedAt: "2026-10-17T16:17:00Z" }, PHASE_4],
    needsYou: {
      ...snapshot.needsYou!,
      checks: [
        { name: "Phase doc closed", passed: false, facts: ["No Closed line in phase-3-returns-dashboard.md"] },
        { name: "Everything committed", passed: false, facts: ["storefront: 3 changed files (README.md, src/email.ts and src/receipt.ts), not committed"] },
        { name: "Pushed", passed: false, facts: ["product: 2f7b9e0 on origin", "storefront: 8d4a1c6 isn’t on origin yet"] },
      ],
      repositories: [
        { name: "product", commits: [{ sha: "2f7b9e0a4c65", subject: "docs(returns): close phase 3" }] },
        { name: "storefront", commits: [{ sha: "8d4a1c6f0e27", subject: "feat(dashboard): returns list and filters (phase 3)" }] },
      ],
    },
  });
}

const OUTSIDE_SESSION = "4d9a2c7e-1f53-4b8e-9a06-3c5e7b1d2f88";
const DESIGN_SYSTEM = "~/devel/acme/design-system";

/**
 * Needs you after work outside the workspace (multi-repo AC-OUTSIDE-01 to 03), as the mockup
 * draws it: phase 3 closed, committed and pushed in every repository, but its session edited
 * and committed in design-system's own checkout; stopped at 1:20 PM.
 */
export function needsYouOutsideWorkspaceSnapshot(): Snapshot {
  const snapshot = needsYouRepositoriesSnapshot();
  const changes = [`Edited src/tokens/colors.ts in ${DESIGN_SYSTEM}`, `Committed 6b0d2fa to main in ${DESIGN_SYSTEM}`];
  return {
    ...snapshot,
    feature: { ...snapshot.feature, stoppedAt: "2026-10-17T17:20:00Z" },
    needsYou: {
      ...snapshot.needsYou!,
      stoppedAt: "2026-10-17T17:20:00Z",
      exitCode: 0,
      lastSkill: { name: "refactor-pass", at: "2026-10-17T17:18:00Z" },
      finalMessage:
        "**Phase 3 is done.** The returns dashboard is at `/admin/returns` in storefront: the returns list with status filters, a detail drawer, and approve and refund actions that call returns-api. All 14 Playwright tests pass, phase-3-returns-dashboard.md is closed, and storefront and product are pushed to feature/customer-returns.\n\nAlong the way I adjusted the badge colors in design-system. Pending and refunded were nearly the same amber in dark mode, so refunded now has its own token in `src/tokens/colors.ts`, committed there. Refactor pass: no refactor warranted.",
      checks: [
        { name: "Phase doc closed", passed: true, facts: ["Closed line in phase-3-returns-dashboard.md"] },
        { name: "Everything committed", passed: true, facts: ["Clean in product, returns-api, storefront and notifications"] },
        { name: "Pushed", passed: true, facts: ["product: 2f7b9e0 on origin", "returns-api: 7f3d9a0 on origin", "storefront: 8d4a1c6 on origin", "notifications: 2b6f1d3 on origin"] },
        { name: "Stayed in the workspace", passed: false, facts: [...changes, "Kiln changed nothing in that checkout, since it may hold other work too."] },
      ],
      checkedAt: "2026-10-17T17:20:00Z",
      resumeCommand: `cd ${WORKSPACE} && claude --resume ${OUTSIDE_SESSION}`,
      freshSessionCommand: `cd ${WORKSPACE} && claude`,
      outputLineCount: 1148,
      sessionEndedAt: "2026-10-17T17:20:00Z",
      sessionId: OUTSIDE_SESSION,
      outside: {
        changes,
        missingTranscripts: [],
        checkouts: ["design-system"],
        // Built from Kiln's own template, so the layout test proves it reads as the mockup draws it.
        prompt: outsideWorkspacePrompt({
          phaseName: "phase 3",
          facts: changes,
          checkouts: [{ shownPath: DESIGN_SYSTEM, name: "design-system", inWorkspace: false }],
          branch: BRANCH,
          multiRepository: true,
        }),
        confirmation: { offered: true, ticked: false },
      },
    },
  };
}

// ---- The usage-limit recovery mockups' sample data (fictional): phase 2b refused by the 5-hour
// usage limit at 2:28 PM, resetting at 3:40 PM, with Kiln's reading showing the same account at
// 100% (docs/changes/kiln-usage-limit-recovery/mockups/).

/** The clock both usage-limit mockups are drawn at: 2:28 PM in New York. */
export const USAGE_LIMIT_NOW = Date.parse("2026-10-17T18:28:00Z");

/** The limit as both mockups show it; the reading's reset carries fractions of a second, as a real one does. */
function fiveHourLimit(readAt: string): NonNullable<Snapshot["waiting"]>["limit"] {
  return {
    label: "5-hour window",
    resetsAt: "2026-10-17T19:40:00Z",
    resetPassed: false,
    account: { email: "alex@acme-shop.dev", plan: "Max plan", percent: 100, at: readAt, atLimitUntil: "2026-10-17T19:39:59.700Z" },
  };
}

/** The account panel's reading behind the limit card, the 5-hour window at 100%. */
function accountAtLimit(readAt: string): AccountView {
  return { ...ACCOUNT, startedAt: readAt, updatedAt: readAt, limitsObservedAt: readAt, limits: [{ ...ACCOUNT.limits[0]!, percent: 100, resetsAt: "2026-10-17T19:39:59.700Z" }, ...ACCOUNT.limits.slice(1)] };
}

function agentsAtLimit(readAt: string): AgentView[] {
  return [claudeAgent(accountAtLimit(readAt))];
}

const LIMIT_STEPS: NonNullable<NonNullable<Snapshot["waiting"]>["steps"]> = [
  { name: "Build", state: "current", startedAt: "2026-10-17T14:58:00Z" },
  { name: "Deliverable review", state: "unreached" },
  { name: "Test hardening", state: "unreached" },
  { name: "Test & commit", state: "unreached" },
  { name: "Refactor pass", state: "unreached" },
  { name: "Push", state: "unreached" },
];

/** Waiting for usage, just after the wait started (kiln-screen-waiting-for-usage.html). */
export function waitingSnapshot(): Snapshot {
  return underway({
    feature: { ...FEATURE, state: "waiting", currentPhaseId: "2b", phasesDone: 2 },
    phases: [PHASE_1, PHASE_2, PHASE_2A, { ...PHASE_2B, state: "waiting", sessionStartedAt: "2026-10-17T14:58:00Z" }, { ...PHASE_3, state: "planned" }, PHASE_4],
    agents: agentsAtLimit("2026-10-17T18:28:00Z"),
    waiting: {
      phaseId: "2b",
      since: "2026-10-17T18:28:00Z",
      limit: { ...fiveHourLimit("2026-10-17T18:28:00Z"), automaticResume: { label: "5-hour window", at: "2026-10-17T19:41:00Z" } },
      sessionId: SESSION_2B,
      stoppedAt: "2026-10-17T18:28:00Z",
      finalMessage: "The refund tests pass. Wiring store credit into the receipt email next.",
      exitCode: 1,
      lastSkill: { name: "implement-from-requirements", at: "2026-10-17T18:25:00Z" },
      outputLineCount: 248,
      model: "Opus 5.5",
      effort: "high",
      sessionStartedAt: "2026-10-17T14:58:00Z",
      sessionEndedAt: "2026-10-17T18:28:00Z",
      steps: LIMIT_STEPS,
      repositories: [],
    },
  });
}

/** Needs you after a usage limit, with Resume (kiln-screen-needs-you-usage-limit.html). */
export function needsYouUsageLimitSnapshot(): Snapshot {
  return underway({
    feature: { ...FEATURE, state: "needs_you", currentPhaseId: "2b", phasesDone: 2, stoppedAt: "2026-10-17T18:28:00Z" },
    phases: [PHASE_1, PHASE_2, PHASE_2A, { ...PHASE_2B, state: "needs_you", sessionStartedAt: "2026-10-17T14:58:00Z" }, { ...PHASE_3, state: "planned" }, PHASE_4],
    agents: agentsAtLimit("2026-10-17T18:27:00Z"),
    needsYou: {
      phaseId: "2b",
      kind: "done_check",
      stoppedAt: "2026-10-17T18:28:00Z",
      resumeOffered: true,
      finalMessage: "The refund tests pass. Wiring store credit into the receipt email next.",
      exitCode: 1,
      lastSkill: { name: "implement-from-requirements", at: "2026-10-17T18:25:00Z" },
      checks: [
        { name: "Phase doc closed", passed: false, facts: ["No Closed line in phase-2b-store-credit.md"] },
        { name: "Everything committed", passed: false, facts: ["3 changed files (README.md, src/email.ts and src/receipt.ts), not committed"] },
        { name: "Pushed", passed: true, facts: ["Matches origin at 5d81b37"] },
      ],
      checkedAt: "2026-10-17T18:28:00Z",
      resumeCommand: `cd ${WORKTREE} && claude --resume ${SESSION_2B}`,
      freshSessionPrompt: "Use the implement-from-requirements skill to implement `docs/prds/customer-returns/phase-2b-store-credit.md` …",
      freshSessionCommand: `cd ${WORKTREE} && claude`,
      outputLineCount: 248,
      sessionEndedAt: "2026-10-17T18:28:00Z",
      steps: LIMIT_STEPS,
      sessionId: SESSION_2B,
      model: "Opus 5.5",
      effort: "high",
      sessionStartedAt: "2026-10-17T14:58:00Z",
      repositories: [],
      limit: fiveHourLimit("2026-10-17T18:27:00Z"),
    },
  });
}

/** Complete with independently verified, broader delivery PR and direct merge evidence. */
export function completeDeliveryHistorySnapshot(): Snapshot {
  const snapshot = completeSnapshot();
  snapshot.pullRequests = [];
  snapshot.mergedBranches = [{ repository: "acme-shop", head: "feature/customer-returns", base: "develop", featureCommit: "c".repeat(40), baseCommit: "d".repeat(40), url: "https://github.com/acme/acme-shop/commit/" + "c".repeat(40) }];
  snapshot.deliveryHistory = { checkedAt: "2026-10-17T18:55:00Z", repositories: [{ repository: "acme-shop", workCommitCount: 6, unattributedCommitCount: 0, problems: [], events: [
    { kind: "pull_request", repository: "acme-shop", number: 3, commit: "e".repeat(40), title: "Release Customer returns", target: "main", url: "https://github.com/acme/acme-shop/pull/3", workCommits: ["a".repeat(40), "b".repeat(40)], broader: true, occurredAt: "2026-10-15T13:00:00Z" },
    { kind: "merge", repository: "acme-shop", commit: "f".repeat(40), title: "Close customer returns", target: "develop", url: "https://github.com/acme/acme-shop/commit/" + "f".repeat(40), workCommits: ["c".repeat(40)], broader: false, occurredAt: "2026-10-17T14:30:00Z" },
    { kind: "pull_request", repository: "acme-shop", number: 4, commit: "1".repeat(40), title: "Release intake fixes", target: "main", url: "https://github.com/acme/acme-shop/pull/4", workCommits: ["d".repeat(40)], broader: false, occurredAt: "2026-10-16T15:00:00Z" },
    { kind: "pull_request", repository: "acme-shop", number: 5, commit: "2".repeat(40), title: "Release store credit", target: "main", url: "https://github.com/acme/acme-shop/pull/5", workCommits: ["e".repeat(40)], broader: false, occurredAt: "2026-10-17T14:00:00Z" },
    { kind: "pull_request", repository: "acme-shop", number: 6, commit: "3".repeat(40), title: "Release returns acceptance", target: "main", url: "https://github.com/acme/acme-shop/pull/6", workCommits: ["f".repeat(40)], broader: true, occurredAt: "2026-10-17T15:00:00Z" },
    { kind: "merge", repository: "acme-shop", commit: "4".repeat(40), title: "Merge returns into another branch", target: "develop", url: "https://github.com/acme/acme-shop/commit/" + "4".repeat(40), workCommits: ["a".repeat(40), "b".repeat(40)], broader: false, occurredAt: "2026-10-17T15:30:00Z" },
  ] }] };
  return snapshot;
}

// ---- The completion waivers mockup's states (docs/changes/kiln-completion-waivers/mockups/),
// on this feature's phase 2b: a hand-back stop whose development verification Kiln refuses,
// Mark complete, and the displays after the waiver.

const DELIVERY_CHECK = "Required development delivery verified";
const DELIVERY_TEXT = "api-checkpoint / verify: /deployed_sha does not match its declared target/artifact.";
const DELIVERY_ITEM: CheckItem = { kind: "development_requirement", subject: "api-checkpoint/verify", text: DELIVERY_TEXT, against: "api-checkpoint@abcdef123456" };
export const WAIVER_AT = "2026-10-17T15:58:22Z";
export const WAIVER: WaiverView = {
  id: "waiver-2b", at: WAIVER_AT, activityKey: "2b", activity: "Phase 2b", effect: "completed",
  source: { via: "browser", account: "alex" }, checkRun: { id: "run-2b-recheck", at: "2026-10-17T15:56:05Z" },
  items: [{ check: DELIVERY_CHECK, kind: DELIVERY_ITEM.kind, subject: DELIVERY_ITEM.subject, text: DELIVERY_ITEM.text, against: DELIVERY_ITEM.against }],
};
const WAIVER_REF: WaiverRef = { waiverId: WAIVER.id, activityKey: "2b", at: WAIVER_AT, via: "browser", account: "alex" };

function handBackChecks(mixed: boolean): CheckResult[] {
  return [
    mixed ? { name: "Phase doc closed", passed: false, facts: ["No Closed line in phase-2b-store-credit.md"], items: [{ kind: "phase_closed", subject: "2b", text: "No Closed line in phase-2b-store-credit.md", against: "2b" }] } : { name: "Phase doc closed", passed: true, facts: ["phase-2b-store-credit.md has a Closed line"] },
    { name: "Everything committed", passed: true, facts: ["acme-shop: working tree is clean"] },
    mixed ? { name: "Pushed", passed: false, facts: ["acme-shop: 1 commit not pushed (head 4c1a9e07)"], items: [{ kind: "repository_work", subject: "acme-shop", text: "acme-shop: 1 commit not pushed (head 4c1a9e07)", against: "4c1a9e07:clean" }] } : { name: "Pushed", passed: true, facts: ["acme-shop: no commits waiting to be pushed"] },
    { name: DELIVERY_CHECK, passed: false, facts: [DELIVERY_TEXT], items: [{ ...DELIVERY_ITEM }] },
  ];
}

/** A going-on offer worded from its facts, as the engine words it. */
export function offerSample(goingOn: GoingOn, rest: Pick<Extract<MarkCompleteOffer, { offered: true }>, "checkRunId" | "items" | "nextActivity" | "activity"> & Partial<Extract<MarkCompleteOffer, { offered: true }>>): Extract<MarkCompleteOffer, { offered: true }> {
  const { title, lines, confirm } = goingOnWords(goingOn);
  const failing = goingOn.checks.length;
  return {
    offered: true, label: `Mark ${goingOn.name} done anyway`, goingOn, heading: title, sentence: lines, confirm, continueInOrder: false,
    failingChecks: failing, resultingLabel: `Complete · ${failing} check${failing === 1 ? "" : "s"} waived`, noReport: false, ...rest,
  };
}

/** The offer on phase 2b once a recheck the person asked for still fails (AC-WAIVE-02, AC-WAIVE-03). */
export function markCompleteOfferSample(mixed = false): Extract<MarkCompleteOffer, { offered: true }> {
  const failing = handBackChecks(mixed).filter(check => !check.passed);
  return offerSample({
    kind: "phase", name: "phase 2b", checks: failing.map(check => ({ name: check.name, found: check.facts })), resume: true,
    phase: { waiting: ["3"], commits: 0, notPushed: mixed, uncommittedFiles: 0, notClosed: mixed, built: "something", place: "prd_folder" },
  }, {
    activity: "Phase 2b", checkRunId: "run-2b-recheck", nextActivity: { kind: "phase", key: "3", title: "Returns dashboard" },
    items: failing.flatMap(check => check.items!.map(item => ({ check: check.name, kind: item.kind, subject: item.subject, text: item.text, against: item.against }))),
  });
}

/**
 * The hand-back page for phase 2b (waivers mockup states 1 to 4): before a recheck, the checks
 * from when Kiln stopped; after one, `rechecked`, Mark complete offered unless `checking`.
 */
export function handBackSnapshot(options: { resumeOffered?: boolean; rechecked?: boolean; checking?: boolean; mixed?: boolean } = {}): Snapshot {
  const { resumeOffered = true, rechecked = false, checking = false, mixed = false } = options;
  const snapshot = needsYouMessageSnapshot();
  const stop = snapshot.needsYou!;
  const checks = handBackChecks(mixed);
  const failed = checks.filter(check => !check.passed).length;
  const handBack: NonNullable<Snapshot["needsYou"]> = {
    ...stop,
    resumeOffered,
    checks,
    counts: { passed: checks.length - failed, waived: 0, failed },
    checkedAt: rechecked ? "2026-10-17T15:56:05Z" : "2026-10-17T15:52:00Z",
    checkRun: rechecked ? { id: "run-2b-recheck", at: "2026-10-17T15:56:05Z", origin: "recheck", finished: true, askedBy: "person" } : { id: "run-2b-stop", at: "2026-10-17T15:52:00Z", origin: "stop", finished: true },
    ...(rechecked ? { rowsAreCompletionChecks: true as const } : { recheckRunsAll: true as const }),
    markComplete: rechecked && !checking ? markCompleteOfferSample(mixed) : { offered: false, reason: checking ? "Kiln is checking." : "No check has run since Phase 2b stopped." },
    ...(checking ? { checking: true as const } : {}),
    phaseRecovery: { target: { executionId: "display-execution", phaseKey: "2b", sessionId: SESSION_2B, stoppedAt: "2026-10-17T15:52:00Z" }, completion: "incomplete" },
  };
  if (!resumeOffered) delete handBack.resumeCommand;
  snapshot.needsYou = handBack;
  return snapshot;
}

/** After phase 2b was marked complete (waivers mockup state 6): phase 3 running, 2b Complete · 1 check waived. */
export function waivedPhaseSnapshot(): Snapshot {
  const snapshot = runningSnapshot();
  const waivedChecks: CheckResult[] = [
    { name: "Phase doc closed", passed: true, facts: ["phase-2b-store-credit.md has a Closed line"] },
    { name: "Everything committed", passed: true, facts: ["acme-shop: working tree is clean"] },
    { name: "Pushed", passed: true, facts: ["acme-shop: no commits waiting to be pushed"] },
    { name: DELIVERY_CHECK, passed: true, waived: true, facts: [DELIVERY_TEXT], items: [{ ...DELIVERY_ITEM, waiver: WAIVER_REF }] },
  ];
  const done2b: PhaseView = {
    ...PHASE_2B, state: "done", sessionStartedAt: "2026-10-17T14:58:00Z", doneAt: WAIVER_AT, finishedByPerson: false,
    details: details("2026-10-17T14:58:00Z", WAIVER_AT, "high", 2, "7f3a91c5e2aa", SESSION_2B),
    waivedChecks: 1, waivedCompletion: { checks: waivedChecks, counts: { passed: 3, waived: 1, failed: 0 } }, waivers: [WAIVER],
  };
  snapshot.feature = { ...snapshot.feature, currentPhaseId: "3", phasesDone: 3 };
  snapshot.phases = [PHASE_1, PHASE_2, PHASE_2A, done2b, { ...PHASE_3, state: "implementing", sessionStartedAt: "2026-10-17T15:58:30Z" }, PHASE_4];
  snapshot.current = { ...snapshot.current!, phaseId: "3", sessionId: SESSION_3, startedAt: "2026-10-17T15:58:30Z" };
  snapshot.waivers = [WAIVER];
  return snapshot;
}

/**
 * Final delivery on the standard Needs you page (waivers mockup state 7): a carried waiver tags
 * its item within a check that still fails, and Mark complete sits below Check again.
 */
export function finalDeliveryNeedsYouSnapshot(): Snapshot {
  const snapshot = needsYouMessageSnapshot();
  const stop = snapshot.needsYou!;
  const checks: CheckResult[] = [{
    name: "Development delivery and remaining review", passed: false,
    facts: [DELIVERY_TEXT, "acme-shop: unresolved — no complete source-work delivery provenance."],
    items: [{ ...DELIVERY_ITEM, waiver: WAIVER_REF }, { kind: "other", subject: "acme-shop", text: "acme-shop: unresolved — no complete source-work delivery provenance.", against: "acme-shop=9e04c7d2" }],
  }];
  snapshot.feature = { ...snapshot.feature, currentPhaseId: "pr", phasesDone: 5 };
  snapshot.waivers = [WAIVER];
  snapshot.needsYou = {
    ...stop, phaseId: "pr", resumeOffered: true, checks, counts: { passed: 0, waived: 0, failed: 1 },
    checkedAt: "2026-10-17T16:41:00Z", checkRun: { id: "run-pr-recheck", at: "2026-10-17T16:41:00Z", origin: "recheck", finished: true, askedBy: "person" }, rowsAreCompletionChecks: true,
    markComplete: offerSample({ kind: "pull_request", name: "the final pull request", checks: [{ name: checks[0]!.name, found: [checks[0]!.facts[1]!] }], next: "The run then completes.", resume: true }, {
      activity: "Final delivery", checkRunId: "run-pr-recheck", nextActivity: { kind: "complete", key: "complete", title: "Complete" },
      items: [{ check: checks[0]!.name, kind: "other", subject: "acme-shop", text: checks[0]!.facts[1]!, against: "acme-shop=9e04c7d2" }],
    }),
  };
  return snapshot;
}

/**
 * Phase 2a stopped only on Kiln's record: Phase 2's session split Phase 2 midway and built 2a, and 2a's assessment no
 * longer matches the documents (AC-WAIVE-02's bookkeeping stop). Rechecked, so Mark complete is offered.
 */
export function bookkeepingNeedsYouSnapshot(): Snapshot {
  const snapshot = needsYouMessageSnapshot();
  const stale = "Phase 2a needs a current development-delivery assessment.";
  const checks: CheckResult[] = [{ name: DELIVERY_CHECK, passed: false, facts: [stale], items: [{ kind: "other", subject: stale, text: stale, against: "documents:8638ec13" }] }];
  // No session ran on 2a itself: its stop carries no session ending.
  const stop = { ...snapshot.needsYou! };
  for (const key of ["finalMessage", "exitCode", "lastSkill", "resumeCommand", "outputLineCount", "sessionEndedAt"] as const) delete stop[key];
  snapshot.feature = { ...snapshot.feature, currentPhaseId: "2a" };
  snapshot.needsYou = {
    ...stop, phaseId: "2a", kind: "done_check", resumeOffered: false, bookkeeping: { finishedBy: "2" }, checks, counts: { passed: 0, waived: 0, failed: 1 },
    checkedAt: "2026-10-17T16:41:00Z", checkRun: { id: "run-2a-recheck", at: "2026-10-17T16:41:00Z", origin: "recheck", finished: true, askedBy: "person" }, rowsAreCompletionChecks: true,
    markComplete: offerSample({ kind: "phase", name: "phase 2a", checks: [{ name: DELIVERY_CHECK, found: [stale] }], next: "Kiln then goes on with the run.", resume: false, phase: { waiting: [], commits: 0, notPushed: false, uncommittedFiles: 0, notClosed: false, built: "something", place: "merged_back", done: true } }, {
      activity: "Phase 2a", checkRunId: "run-2a-recheck", nextActivity: { kind: "phase", key: "2b", title: "Store credit" },
      items: [{ check: DELIVERY_CHECK, kind: "other", subject: stale, text: stale, against: "documents:8638ec13" }],
    }),
  };
  return snapshot;
}

/** A delivery audit with no usable report, marked complete (waivers mockup state 10, after Mark complete). */
export function noReportAuditSnapshot(): Snapshot {
  const snapshot = waivedPhaseSnapshot();
  const auditWaiver: WaiverView = { id: "waiver-audit", at: "2026-10-17T16:34:10Z", activityKey: "audit-da1", activity: "Delivery audit", effect: "completed", source: { via: "browser", account: "alex" }, checkRun: { id: "run-da1", at: "2026-10-17T16:33:00Z" }, items: [{ check: "Audit result recorded", kind: "other", subject: "No audit report yet.", text: "No audit report yet.", against: "acme-shop=0c4d8a2e9f10" }] };
  const reportCheck: CheckResult = { name: "Audit result recorded", passed: true, waived: true, facts: ["No audit report yet."], items: [{ kind: "other", subject: "No audit report yet.", text: "No audit report yet.", against: "acme-shop=0c4d8a2e9f10", waiver: { waiverId: auditWaiver.id, activityKey: "audit-da1", at: auditWaiver.at, via: "browser", account: "alex" } }] };
  const audit: PhaseView = {
    id: "audit-da1", activityId: "da1", kind: "delivery_audit", title: "Delivery audit", file: "Loop 1 · max 4", round: 1, continuationIndex: 1, state: "done", doneAt: auditWaiver.at, finishedByPerson: false,
    audit: { checks: [reportCheck], criteria: [], repositories: [], blockers: [], pendingActions: [] },
    waivedChecks: 1, waivedCompletion: { checks: [reportCheck], counts: { passed: 0, waived: 1, failed: 0 } }, waivers: [auditWaiver],
    warnings: [{ kind: "no_audit_report", text: "no audit report: Kiln couldn’t tell what this audit found" }],
  };
  snapshot.activities = [...snapshot.phases.filter(row => row.id !== "4"), audit, { id: "audit-ta1", activityId: "ta1", kind: "test_audit", title: "Test audit", file: "Loop 1 · max 4", round: 1, continuationIndex: 1, state: "implementing", finishedByPerson: false }];
  snapshot.waivers = [WAIVER, auditWaiver];
  return snapshot;
}

/** Complete after final delivery was marked complete (waivers mockup state 9). */
export function completeWaivedSnapshot(): Snapshot {
  const snapshot = completeSnapshot();
  const prWaiver: WaiverView = { ...WAIVER, id: "waiver-pr", activityKey: "pr", activity: "Final delivery", at: "2026-10-17T18:55:00Z" };
  snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, waivedChecks: 1, waivers: [WAIVER] } : row.id === "pr" ? { ...row, waivedChecks: 1, waivers: [prWaiver] } : row);
  snapshot.waivers = [WAIVER, prWaiver];
  return snapshot;
}

/** The Folder missing mockup's clock: Nov 6, 8:35 AM EST, when Kiln checked (missing worktree recovery mockup). */
export const FOLDER_MISSING_NOW = Date.parse("2026-11-06T13:35:00Z");
export type FolderMissingCase = "merged" | "unmerged" | "gone" | "elsewhere" | "occupied" | "multi" | "unknown";

/**
 * Folder missing, with the mockup's sample data for each of its page cases
 * (docs/changes/kiln-missing-worktree-recovery/mockups/kiln-missing-worktree-recovery.html).
 */
export function folderMissingSnapshot(which: FolderMissingCase): Snapshot {
  type View = NonNullable<Snapshot["folderMissing"]>;
  type Repo = View["repositories"][number];
  const BR = "feature/invoice-evidence-collection";
  const SAVED = "~/devel/.worktrees/invoice-evidence-collection/harbor-ledger";
  const PORTAL = "~/devel/.worktrees/invoice-evidence-collection/harbor-portal";
  const OCT23 = "2026-10-23T14:10:00Z"; const OCT24 = "2026-10-24T13:12:00Z";
  const at = (sha: string) => ({ sha: sha.padEnd(40, "0"), date: OCT24 });
  const repo = (overrides: Partial<Repo>): Repo => ({ name: "harbor-ledger", savedFolder: SAVED, branch: BR, baseBranch: "develop", baseSource: "origin", setUpAt: OCT23, state: "missing", gitRecord: "listed", featureBranch: {}, unknown: [], ...overrides });
  const developMerged = { source: "origin" as const, branch: "develop", sha: "0a3d75d".padEnd(40, "0"), total: 13, closed: 9, next: { id: "10", title: "Duplicate invoice guard" } };
  const develop = { source: "origin" as const, branch: "develop", sha: "7e21b90".padEnd(40, "0"), total: 5, closed: 3, next: { id: "4", title: "Run reports and alerts" } };
  const merged = { local: at("4c80c80"), origin: at("4c80c80"), relation: "same" as const, inBase: true };
  const unmergedBranch = { local: at("bec1115"), origin: at("bec1115"), relation: "same" as const, inBase: false, notInBaseCount: 3 };
  const restore = (path: string, repository = "harbor-ledger") => [`git -C ~/devel/${repository} worktree add -f ${path} ${BR}`];
  const cases: Record<FolderMissingCase, Omit<View, "checkedAt" | "factsId">> = {
    merged: { repositories: [repo({ featureBranch: merged, lastPushed: { sha: "bec1115".padEnd(40, "0"), phaseId: "4", onOrigin: true, inBase: true } })],
      plans: { saved: { total: 5, done: 4, readAt: OCT24, label: "out_of_date", comparedWith: "base" }, base: developMerged }, restoreCommands: restore(SAVED) },
    unmerged: { repositories: [repo({ featureBranch: unmergedBranch, lastPushed: { sha: "bec1115".padEnd(40, "0"), phaseId: "4", onOrigin: true, inBase: false } })],
      plans: { saved: { total: 5, done: 4, readAt: OCT24, label: "matches_branch", comparedWith: "branch" }, base: develop, branchOnly: ["4"] }, restoreCommands: restore(SAVED) },
    gone: { repositories: [repo({ gitRecord: "none", featureBranch: { gone: true }, lastPushed: { sha: "bec1115".padEnd(40, "0"), phaseId: "4", onOrigin: false, inBase: false } })],
      plans: { saved: { total: 5, done: 4, readAt: OCT24, label: "ahead", aheadPhases: ["4"], comparedWith: "base" }, base: develop }, restoreCommands: [] },
    elsewhere: { repositories: [repo({ gitRecord: "none", featureBranch: { ...merged, elsewhere: "~/devel/ledger-scratch" }, lastPushed: { sha: "bec1115".padEnd(40, "0"), phaseId: "4", onOrigin: true, inBase: true } })],
      plans: { saved: { total: 5, done: 4, readAt: OCT24, label: "out_of_date", comparedWith: "base" }, base: developMerged }, restoreCommands: [] },
    occupied: { repositories: [repo({ state: "holds_something_else", holds: "a plain folder, not a git worktree", gitRecord: "none", featureBranch: { origin: at("bec1115"), inBase: false, notInBaseCount: 3 }, lastPushed: { sha: "bec1115".padEnd(40, "0"), phaseId: "4", onOrigin: true, inBase: false } })],
      plans: { saved: { total: 5, done: 4, readAt: OCT24, label: "matches_branch", comparedWith: "branch" }, base: develop, branchOnly: ["4"] }, restoreCommands: [] },
    multi: { repositories: [
      repo({ state: "in_place", gitRecord: "listed", featureBranch: unmergedBranch, lastPushed: { sha: "bec1115".padEnd(40, "0"), phaseId: "4", onOrigin: true, inBase: false } }),
      repo({ name: "harbor-portal", savedFolder: PORTAL, featureBranch: { local: at("91c4e02"), origin: at("91c4e02"), relation: "same", inBase: false, notInBaseCount: 2 }, lastPushed: { sha: "91c4e02".padEnd(40, "0"), phaseId: "4", onOrigin: true, inBase: false } }),
    ], plans: { saved: { total: 5, done: 4, readAt: OCT24, label: "matches_branch", comparedWith: "branch" }, base: develop, branchOnly: ["4"] }, restoreCommands: restore(PORTAL, "harbor-portal") },
    unknown: { repositories: [repo({ baseSource: "local", featureBranch: { local: at("4c80c80"), inBase: true }, unknown: [`${BR} on origin`], lastPushed: { sha: "bec1115".padEnd(40, "0"), phaseId: "4", inBase: true } })],
      plans: { saved: { total: 5, done: 4, readAt: OCT24, label: "not_compared" }, base: { ...developMerged, source: "local" } }, restoreCommands: [], restoreUnknown: true },
  };
  const multi = which === "multi";
  cases[which].panel = folderMissingPanel(which);
  return underway({
    feature: { name: "Invoice evidence collection", repositoryName: "harbor-ledger", repositoryLabel: "harbor-ledger", multiRepository: multi, prdFolder: "docs/prds/invoice-evidence-collection/", state: "folder_missing", phasesDone: 4, phasesTotal: 5, startedAt: OCT23 },
    phases: ["1", "2", "3", "4"].map(id => ({ id, title: `Phase ${id} work`, file: `phase-${id}.md`, state: "done" as const, doneAt: OCT24, finishedByPerson: false })),
    folderMissing: { checkedAt: new Date(FOLDER_MISSING_NOW).toISOString(), factsId: "f".repeat(64), ...cases[which] },
  });
}

/** The setup panel each of the mockup's cases draws, with its sample words (missing worktree recovery AC-SETUP-01 to 07). */
function folderMissingPanel(which: FolderMissingCase): import("../engine/folder-setup.js").PanelView {
  if (which === "unknown") return { blocked: "Kiln couldn’t reach origin, so it can’t tell whether the branch there has work your checkout doesn’t, and can’t suggest where to start yet. Check the connection to origin, then check again." };
  type Panel = import("../engine/folder-setup.js").SetupPanel;
  const BR = "feature/invoice-evidence-collection"; const NEWBR = `${BR}-2`;
  const WT = "~/devel/.worktrees/invoice-evidence-collection"; const WT2 = "~/devel/.worktrees/invoice-evidence-collection-2";
  const SAVED = `${WT}/harbor-ledger`; const NEWDIR = `${WT2}/harbor-ledger`;
  const P: Record<string, string> = { 10: "Duplicate invoice guard", 11: "Supplier read rules", 12: "Run ledger and alerts", 13: "Review screens", 4: "Run reports and alerts", 5: "First week in production" };
  const run = (ids: string[], again = false) => ids.map((id, index) => ({ id, title: P[id]!, note: again ? "checked again" : index === 0 ? "runs first" : "then" }));
  const choice = (line: string) => ({ sha: "0".repeat(40), total: 5, done: 4, holdsAllWork: true, behindBase: false, line });
  const multi = which === "multi";
  const merged = which === "merged" || which === "elsewhere";
  const pick: "base" | "branch" = which === "unmerged" || which === "occupied" || multi ? "branch" : "base";
  const baseLine = merged ? "origin/develop at 0a3d75d · 13 phases, 9 done. Has all of this run’s work." : multi ? "A new workspace and branch in both repositories, from origin/develop at 7e21b90 · 5 phases, 3 done. Missing Phase 4’s work." : "origin/develop at 7e21b90 · 5 phases, 3 done. Missing Phase 4’s work.";
  const branchChoice = which === "gone" ? { unavailable: "Unavailable: the branch was deleted." }
    : which === "elsewhere" ? { unavailable: "Unavailable: it’s checked out in ~/devel/ledger-scratch, and git allows a branch in one folder at a time." }
    : merged ? { ...choice("Last commit 4c80c80 · 5 phases, all closed. Already merged into develop. Has all of this run’s work. Behind develop’s plan."), behindBase: true }
    : choice(multi ? "Re-creates harbor-portal’s worktree in the saved workspace and keeps harbor-ledger’s · last commit bec1115 · 5 phases, 4 done. Has all of this run’s work." : "Last commit bec1115 · 5 phases, 4 done. Has all of this run’s work.");
  const fromBase = pick === "base";
  const branch = fromBase ? NEWBR : BR;
  const preview: Omit<Panel["preview"], "lets"> = fromBase
    ? merged ? { done: "Phases 1–9 done on develop", run: run(["10", "11", "12", "13"]), again: [], startLabel: "Set up & start Phase 10" }
      : { done: "Phases 1–3 done on develop", run: run(["4", "5"]), again: ["4"], caution: [{ text: "Phase 4 will run again.", tone: "strong" }, { text: " Its pushed work (bec1115) was on the deleted branch and isn’t in develop." }], startLabel: "Set up & start Phase 4" }
    : { done: "Phases 1–4 done on the branch", run: run(["5"]), again: [], startLabel: "Set up & start Phase 5" };
  const lets: Panel["preview"]["lets"] = multi
    ? [{ allowed: true, parts: [{ text: "In each repository, commit and push to " }, { text: branch, tone: "code" }] }, { allowed: true, parts: [{ text: "In each repository, open one pull request into its base branch once every phase closes" }] }]
    : [{ allowed: true, parts: [{ text: "Commit and push to " }, { text: branch, tone: "code" }] }, { allowed: true, parts: [{ text: "Open one pull request into " }, { text: "develop", tone: "code" }, { text: " once every phase closes" }] }];
  if (!fromBase && which !== "occupied") lets.push({ allowed: true, parts: [{ text: "Clear git’s record of the missing folder " }, { text: multi ? `${WT}/harbor-portal` : SAVED, tone: "code" }] });
  // After delivery: the merge and, in the PRD's repository, the plan push (Kiln After Delivery AC-MERGE-08).
  lets.push({ allowed: true, parts: [{ text: "Merge the delivery’s pull requests only when you press Merge with Claude on the run page" }] });
  lets.push({ allowed: true, parts: [{ text: `${multi ? "In the PRD’s repository, push" : "Push"} this PRD’s documents to develop only when you press Continue on the run page` }] });
  lets.push({ allowed: false, parts: [{ text: "Never deploy or touch other branches" }] });
  const folder = fromBase ? (multi ? WT2 : NEWDIR) : which === "occupied" ? NEWDIR : multi ? WT : SAVED;
  return {
    suggested: pick, selected: pick, multi,
    choices: { base: choice(baseLine), branch: branchChoice },
    fields: { worktreePath: multi ? SAVED : folder, workspaceFolder: multi ? folder : fromBase ? WT2 : WT, featureBranch: branch, baseBranch: "develop", bases: multi ? { "harbor-portal": "develop" } : {}, keepAwake: true, resumeAfterUsageLimit: true },
    fixed: fromBase ? ["agentId"] : ["agentId", "featureBranch", "baseBranch", "bases", ...(multi ? ["workspaceFolder"] : [])],
    fieldErrors: {},
    helpLines: {
      folder: fromBase ? (multi ? "New: a folder named for the new branch, with a new worktree of each repository." : "New: a folder named for the new branch.") : which === "occupied" ? "New: the saved path holds something else, so Kiln uses a new folder." : multi ? "The run’s saved workspace. Kiln re-creates harbor-portal’s worktree in it and keeps harbor-ledger’s." : "The run’s saved path.",
      featureBranch: fromBase ? "New, so this run’s earlier branch and pull request stay separate." : which === "occupied" ? "The run’s existing branch, now only on origin. Kiln creates no new branch; your checkout gets a branch of the same name that tracks it." : "The run’s existing branch. Kiln creates no new branch.",
    },
    repositories: multi ? [{ name: "harbor-ledger", kind: "prd", baseBranch: "develop", baseChoices: ["develop", "main"] }, { name: "harbor-portal", kind: "named", baseBranch: "develop", baseChoices: ["develop", "main"] }] : [],
    baseChoices: ["develop", "main"],
    preview: { ...preview, lets },
    previewId: "e".repeat(64), draftRevision: 0,
  };
}

/** The audit loop mockup's sessions (Kiln Deliver When Audit Loops Run Out mockup screens 2 and 5). */
const AUDIT_SESSION = "4b1e9c2a-73f0-4d5e-9a61-0c8d2f7e5b13";
const TEST_SESSION = "9d27f5e0-1c84-4b6a-b3e2-6a0f8c41d7e9";

/** The audit loops as the snapshot gives them: both limits 4 by default, and each kind's runs against its limit in force. */
export function auditLoopsView(overrides: Partial<NonNullable<Snapshot["auditLoops"]>> = {}): NonNullable<Snapshot["auditLoops"]> {
  return {
    settings: { deliveryLimit: 4, testLimit: 4 },
    delivery: { used: 0, limit: 4, closed: false, floor: 0, skipped: false },
    test: { used: 0, limit: 4, closed: false, floor: 0, skipped: false },
    ...overrides,
  };
}

/**
 * A run on its last delivery audit loop (mockup screen 2): each delivery audit a loop with max 4 and
 * the phase it added after it, Phase 10 building and the test audit waiting. `current` is the
 * activity running: Phase 10 by default, or the given audit row with its position.
 */
export function closingAuditsSnapshot(current?: { id: string; position: NonNullable<NonNullable<Snapshot["auditLoops"]>["position"]> }): Snapshot {
  const snapshot = runningSnapshot();
  const done = { state: "done" as const, finishedByPerson: false };
  const audit = (n: number, extra: Partial<PhaseView> = {}): PhaseView => ({ id: `audit-da${n}`, activityId: `da${n}`, kind: "delivery_audit", title: "Delivery audit", file: `Loop ${n} · max 4`, round: n, continuationIndex: 1, ...done, loops: [{ kind: "delivery", number: n, limit: 4 }], ...extra });
  const phase = (id: string, title: string, extra: Partial<PhaseView> = {}): PhaseView => ({ id, title, file: `phase-${id}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.md`, ...done, ...extra });
  const activities: PhaseView[] = [
    phase("6", "Refunds for a returned item"), audit(1),
    phase("7", "Return labels for the remaining carriers"), audit(2),
    phase("8", "The returns window on the order page"), audit(3),
    phase("9", "Partial refunds for a bundle"), audit(4),
    phase("10", "Refund email shows the restocking fee", current ? {} : { state: "implementing" }),
    phase("11", "Return reason required on the form", { state: "planned" }),
    // A session of test fixes (a test audit continuation) carries no loop of its own: it names the loop it works from (Kiln After Delivery AC-AUDIT-01).
    { id: "audit-ta1", activityId: "ta1", kind: "test_audit", title: "Test audit", file: "Loop 1 · max 4", round: 1, continuationIndex: 1, ...done, loops: [{ kind: "test", number: 1, limit: 4 }] },
    { id: "audit-ta1-2", activityId: "ta1-2", kind: "test_audit", title: "Fixing tests", file: "From test audit loop 1 · session 1", round: 1, continuationIndex: 2, fixing: { loop: 1, session: 1 }, state: "planned", finishedByPerson: false },
  ];
  const running = current ? activities.find(row => row.id === current.id)! : activities.find(row => row.id === "10")!;
  running.state = "implementing";
  snapshot.feature = { ...snapshot.feature, currentPhaseId: running.id, phasesDone: 13, phasesTotal: 15 };
  snapshot.current = { ...snapshot.current!, phaseId: running.id, sessionId: running.kind === "test_audit" ? TEST_SESSION : AUDIT_SESSION };
  snapshot.activities = activities;
  snapshot.auditLoops = auditLoopsView({ delivery: { used: 4, limit: 4, closed: true, floor: 4, skipped: false }, test: { used: 1, limit: 4, closed: false, floor: 1, skipped: false }, ...(current ? { position: current.position } : {}) });
  return snapshot;
}

/**
 * Needs you on a `loop_limit` stop saved by Kiln 1.3.0 (technical design, "Upgrade"): no checks,
 * no Resume, Mark complete refused with the stop's one line, and the latest loop kept as the position.
 */
export function storedLoopStopSnapshot(): Snapshot {
  const snapshot = needsYouMessageSnapshot();
  const stop = { ...snapshot.needsYou! };
  for (const key of ["finalMessage", "exitCode", "lastSkill", "steps"] as const) delete stop[key];
  const audit: PhaseView = { id: "audit-ta4", activityId: "ta4", kind: "test_audit", title: "Test audit", file: "Loop 4 · max 4", round: 4, continuationIndex: 1, state: "needs_you", finishedByPerson: false, loops: [{ kind: "test", number: 4, limit: 4 }] };
  snapshot.feature = { ...snapshot.feature, currentPhaseId: audit.id, phasesDone: 5 };
  snapshot.needsYou = { ...stop, phaseId: audit.id, kind: "loop_limit", checks: [], counts: { passed: 0, waived: 0, failed: 0 }, resumeOffered: false, resumeCommand: `cd ${WORKTREE} && claude --resume ${TEST_SESSION}`, sessionId: TEST_SESSION, markComplete: { offered: false, reason: "Kiln no longer stops at a loop limit. Check again to go on." } };
  snapshot.auditLoops = auditLoopsView({ delivery: { used: 2, limit: 4, closed: false, floor: 2, skipped: false }, test: { used: 4, limit: 4, closed: true, floor: 4, skipped: false }, position: { audit: "test", loop: 4, limit: 4 } });
  snapshot.activities = [audit];
  return snapshot;
}

/**
 * A stopped delivery audit (Kiln Run It Again mockup state 1): it ended with no report after adding
 * a phase, and Claude Code kept no conversation. `audit` and `stop` change its facts for the other states.
 */
export function stoppedAuditSnapshot(audit: Partial<StoppedAuditView> = {}, stop: Partial<NonNullable<Snapshot["needsYou"]>> = {}): Snapshot {
  const snapshot = needsYouMessageSnapshot();
  const kind = audit.kind ?? "delivery_audit"; const test = kind === "test_audit";
  const id = test ? "audit-ta1" : "audit-da1"; const title = test ? "Test audit" : "Delivery audit";
  const stopped = snapshot.needsYou!; delete stopped.steps; delete stopped.resumeCommand;
  const row: PhaseView = { id, activityId: id.slice(6), kind, title, file: "Loop 1 · max 4", round: 1, continuationIndex: 1, state: "needs_you", finishedByPerson: false, loops: [{ kind: test ? "test" : "delivery", number: 1, limit: 4 }] };
  snapshot.phases = snapshot.phases.map(phase => ({ ...phase, state: "done" as const }));
  snapshot.feature = { ...snapshot.feature, currentPhaseId: id, phasesDone: snapshot.phases.length };
  snapshot.activities = [...snapshot.phases, row];
  snapshot.needsYou = {
    ...stopped, phaseId: id, resumeOffered: false, recheckRunsAll: true,
    finalMessage: "I added phase 5 for the missing export. The staging job is still blocked, so I stopped here.",
    checks: [
      { name: "Audit result recorded", passed: false, facts: ["No audit report at docs/prds/customer-returns/kiln-audit-3f2a9c1e.json yet. The audit session writes, commits and pushes it when the audit ends."] },
      { name: "Everything committed", passed: true, facts: ["Every assigned worktree is clean."] },
      { name: "Pushed", passed: true, facts: ["Every assigned head matches origin."] },
    ],
    freshSessionPrompt: `Carry on with the assigned ${title}, round 1, of the whole governing PRD at \`docs/prds/customer-returns/customer-returns-prd.md\`.`,
    ...stop,
    audit: {
      kind, began: true, mainCard: "run_again",
      work: { repositories: [{ name: "acme-shop", commits: [{ sha: "5d81b37", subject: "docs(returns): add phase 5" }], uncommittedFiles: 0 }], completionPhases: [{ id: "5", title: "Export returns" }], reportExists: false, nothingYet: false },
      reopen: { state: "unavailable", reason: "missing" },
      runAgain: { available: true, startsFrom: "earlier_session", runsOn: { agentId: "claude_code", agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" } },
      ...audit,
    },
  };
  return snapshot;
}

/** Pause now on phase 2b (Kiln Pause Now): pressed at 11:45 AM during `npm test -- src/refunds`, released at 11:46 AM. */
export const PAUSE_REQUESTED_AT = "2026-10-17T15:45:00Z";
export const PAUSE_RELEASED_AT = "2026-10-17T15:46:00Z";
export const PAUSE_TARGET: LiveTarget = { executionId: "display-execution", activityId: "act-2b", activityKey: "2b", sessionId: SESSION_2B, providerSessionId: SESSION_2B, attemptId: "attempt-2b" };

function pauseNowLive(pauseNow: PauseNowView, hold: Partial<TakeoverHold>): NonNullable<Snapshot["liveControl"]> {
  const takeover: TakeoverHold = { target: PAUSE_TARGET, operationId: "op-pause-2b", instructionId: "pause-now-2b", requestedAt: PAUSE_REQUESTED_AT, state: pauseNow.phase === "paused" ? "released" : "pending", observedAt: "2026-10-17T15:46:58Z", reason: "Pausing", ...(pauseNow.releasedAt ? { releasedAt: pauseNow.releasedAt } : {}), ...hold };
  return { target: PAUSE_TARGET, label: "Phase 2b", observedAt: "2026-10-17T15:46:58Z", available: false, reason: "Pause now is pausing or has paused this activity.", messages: [], reviewRequired: [], takeover, pauseNow };
}

/**
 * Pausing phase 2b (AC-PAUSE-03): Claude still running `npm test -- src/refunds`, Cancel offered.
 * With `exited`, Claude's process has ended and the feature is needs_you underneath, as after the stop.
 */
export function pausingSnapshot(view: Partial<PauseNowView> = {}, options: { exited?: boolean; hold?: Partial<TakeoverHold> } = {}): Snapshot {
  const pauseNow: PauseNowView = { phase: "pausing", activityKey: "2b", label: "phase 2b", requestedAt: PAUSE_REQUESTED_AT, stopped: false, running: [{ tool: "Bash", input: "npm test -- src/refunds" }], cancel: { available: true }, ...view };
  const snapshot = options.exited ? heldNeedsYou() : runningSnapshot();
  snapshot.liveControl = pauseNowLive(pauseNow, options.hold ?? {});
  return snapshot;
}

/** Paused in phase 2b (AC-PAUSE-05, 06): released at 11:46 AM after `npm test -- src/refunds` finished. */
export function pausedHoldSnapshot(view: Partial<PauseNowView> = {}, hold: Partial<TakeoverHold> = {}): Snapshot {
  const pauseNow: PauseNowView = {
    phase: "paused", activityKey: "2b", label: "phase 2b", requestedAt: PAUSE_REQUESTED_AT, releasedAt: PAUSE_RELEASED_AT, stopped: true, running: [],
    lastCommand: { tool: "Bash", input: "npm test -- src/refunds" }, lastSaid: "Running the refund tests, then I’ll wire store credit into the receipt email.", cancel: { available: false, reason: "Kiln had already paused. Press Resume once it’s paused to carry on." }, ...view,
  };
  const snapshot = heldNeedsYou();
  snapshot.liveControl = pauseNowLive(pauseNow, hold);
  return snapshot;
}

/** Phase 2b stopped under a Pause now hold: needs_you underneath, with the hold's live recovery target. */
function heldNeedsYou(): Snapshot {
  const snapshot = needsYouMessageSnapshot();
  snapshot.needsYou = { ...snapshot.needsYou!, stoppedAt: "2026-10-17T15:45:40Z", phaseRecovery: { target: { executionId: "display-execution", phaseKey: "2b", sessionId: SESSION_2B, stoppedAt: "2026-10-17T15:45:40Z", live: PAUSE_TARGET }, completion: "incomplete" } };
  return snapshot;
}

// ---- The Accounts card in the Kiln Accounts and Usage mockups' states (fictional), read at 11:45
// AM on the progress mockups' day (RUNNING_NOW, 11:47 AM EDT), so the heading says "Read 2 min ago".

const MINUTE = 60_000;
const at = (ms: number) => new Date(ms).toISOString();
/** When the mockups' accounts were read. */
export const ACCOUNTS_READ_AT = at(RUNNING_NOW - 2 * MINUTE);
const IN_3_DAYS = at(RUNNING_NOW + 3 * 24 * 60 * MINUTE);
const IN_5_DAYS = at(RUNNING_NOW + 5 * 24 * 60 * MINUTE);
const IN_2H_10M = at(RUNNING_NOW + 130 * MINUTE);
/** Cursor's monthly reset, 14 days and a few hours out. */
const IN_14_DAYS = at(RUNNING_NOW + (14 * 24 + 3) * 60 * MINUTE);

const CLAUDE_READING = { agentId: "claude_code" as const, route: "subscription" as const, approved: false, observedAt: ACCOUNTS_READ_AT, sources: [], diagnostics: [], email: "sam@acme.example", plan: "Max plan",
  orgId: "7c1e04b2-5d3a-4f8e-9b61-2a0d4c7e9f13", overflow: { enabled: true, observedAt: ACCOUNTS_READ_AT } };
const CLAUDE_CARD: BillingCard = { id: "claude_code:sam@acme.example:subscription", agentId: "claude_code", agent: "Claude Code", ...billingHeading(CLAUDE_READING), billed: "subscription", reading: CLAUDE_READING, pending: false,
  lastLaunch: { ...CLAUDE_READING, observedAt: "2026-10-17T11:04:00Z" } };
const CODEX_READING = { agentId: "codex" as const, route: "subscription" as const, approved: false, observedAt: ACCOUNTS_READ_AT, sources: [], diagnostics: [], email: "sam@acme.example", plan: "Pro plan",
  credits: [{ bucketId: "workspace", accountId: "ws-acme", observedAt: ACCOUNTS_READ_AT, scope: "workspace" as const, balance: "58906" }] };
const CODEX_CARD: BillingCard = { id: "codex:sam@acme.example:subscription", agentId: "codex", agent: "Codex", ...billingHeading(CODEX_READING), billed: "subscription", reading: CODEX_READING, pending: false };
const CURSOR_READING = { agentId: "cursor" as const, route: "subscription" as const, approved: false, observedAt: ACCOUNTS_READ_AT, sources: [], diagnostics: [], email: "sam@acme.example", plan: "Pro plan" };
const CURSOR_CARD: BillingCard = { id: "cursor:sam@acme.example:subscription", agentId: "cursor", agent: "Grok Build", ...billingHeading(CURSOR_READING), billed: "subscription", reading: CURSOR_READING, pending: false };
const API_READING = { agentId: "claude_code" as const, route: "metered" as const, provider: "Anthropic API", approved: false, observedAt: ACCOUNTS_READ_AT, sources: ["ANTHROPIC_API_KEY"], diagnostics: [], orgId: "acme-engineering" };
/** Claude Code signed in with an API key: billed for each request, with the warning and the acceptance. */
export const API_CARD: BillingCard = { id: "claude_code:acme-engineering:metered", agentId: "claude_code", agent: "Claude Code", ...billingHeading(API_READING), billed: "separate", settingsUrl: "https://platform.claude.com/settings/limits", reading: API_READING, pending: false, held: true,
  separate: { terms: "Anthropic bills this API account for each request, from the first one. No spending limit is known.", instructions: "The organization owner can check Anthropic Console billing.",
    usedBy: [{ activity: "Phase 4", as: "First choice" }, { activity: "Phase 5", as: "First choice" }, { activity: "the audits", as: "First choice" }, { activity: "the pull request", as: "First choice" }],
    executionId: "execution-1", readingId: "reading-1", canAccept: true } };

/** Claude Code with its weekly limit at 84%, close to its 95% threshold (mockup 1). */
function claudeEntry(change: Partial<AccountEntry> = {}): AccountEntry {
  return {
    id: CLAUDE_CARD.id, agentId: "claude_code", agent: "Claude Code", tag: "in_use", shown: "in_use", identity: "sam@acme.example", plan: "Max plan", usage: "read", readAt: ACCOUNTS_READ_AT, threshold: 95,
    billingLine: "Claude subscription. Usage credits apply past the plan allowance.", billing: CLAUDE_CARD,
    limits: [
      { label: "Weekly", state: "read", percent: 84, resetsAt: IN_3_DAYS, near: true },
      { label: "Weekly · Fable", state: "read", percent: 13, resetsAt: IN_3_DAYS, near: false, scope: { by: "model", name: "Fable" } },
      { label: "5-hour", state: "not_reported", near: false },
    ],
    headline: { label: "Weekly", percent: 84, resetsAt: IN_3_DAYS }, falls: { agentId: "codex", agent: "Codex" },
    ...change,
  };
}

function codexEntry(change: Partial<AccountEntry> = {}): AccountEntry {
  return {
    id: CODEX_CARD.id, agentId: "codex", agent: "Codex", tag: "fallback", shown: "named", slot: 1, identity: "sam@acme.example", plan: "Pro plan", usage: "read", readAt: ACCOUNTS_READ_AT, threshold: 95,
    billingLine: "ChatGPT plan. 58,906 workspace credits available.", billingSummary: "58,906 workspace credits available.", billing: CODEX_CARD,
    limits: [
      { label: "5-hour", state: "read", percent: 12, resetsAt: IN_2H_10M, near: false },
      { label: "Weekly", state: "read", percent: 31, resetsAt: IN_5_DAYS, near: false },
    ],
    headline: { label: "Weekly", percent: 31, resetsAt: IN_5_DAYS }, falls: "nowhere",
    ...change,
  };
}

/** Cursor CLI, signed in and not used by this run: its pool for Cursor's own models, which counts for Composer only, and Other models, which it gives no figure for. */
function cursorEntry(change: Partial<AccountEntry> = {}): AccountEntry {
  return {
    id: CURSOR_CARD.id, agentId: "cursor", agent: "Grok Build", tag: "not_used", shown: "other", identity: "sam@acme.example", plan: "Pro plan", usage: "read", readAt: ACCOUNTS_READ_AT, threshold: 80,
    billingLine: "Grok Build plan. On-demand spending is off.", billing: CURSOR_CARD,
    limits: [{ label: "Grok Build models", state: "read", percent: 64, resetsAt: IN_14_DAYS, near: false, scope: { by: "model", name: "composer" } }, { label: "Other models", state: "not_reported", near: false }],
    headline: { label: "Grok Build models", percent: 64, resetsAt: IN_14_DAYS },
    ...change,
  };
}

export type AccountsState = "near_limit" | "fallback_in_use" | "starts_on_fallback" | "separate_charges" | "reading_failed" | "reading" | "before_start" | "fallback_never" | "needed_signed_out";

/**
 * The Accounts card in one of the mockups' states:
 *
 *   accountsSample("near_limit")        // mockup 1: Claude Code in use, close to its threshold; Codex Fallback 1; Cursor CLI one line
 *   accountsSample("fallback_in_use")   // mockup 2: phase 4 started on Codex; Claude Code past its threshold until Weekly resets
 *   accountsSample("starts_on_fallback") // nothing in use, phase 4 starts on Codex
 *   accountsSample("separate_charges")  // mockup 3: Claude Code on an API key, with the warning and the acceptance
 *   accountsSample("reading_failed")    // mockup 4 and 10 A: Cursor CLI's reading failed, its limit Unknown
 *   accountsSample("reading")           // mockup 10 B: a Refresh's reads in flight
 *   accountsSample("before_start")      // mockup 10 C: Documents found, the line names the preflight
 *   accountsSample("fallback_never")    // mockup 10 D: no threshold marks, a close limit's line, Codex one line
 *   accountsSample("needed_signed_out") // Codex is the fallback and isn't signed in
 */
export function accountsSample(state: AccountsState): AccountsView {
  const view = (entries: AccountEntry[], reading = false): AccountsView => ({ readAt: ACCOUNTS_READ_AT, reading, entries });
  const close = { state: "close" as const, points: 11, mark: 95, percent: 84, limit: "Weekly", activity: "phase 3", fallback: true, to: { agentId: "codex" as const, agent: "Codex" } };
  switch (state) {
    case "near_limit": return view([claudeEntry({ closeness: close }), codexEntry(), cursorEntry()]);
    case "fallback_in_use": {
      const past = claudeEntry({ tag: "first_choice", shown: "named", limits: [{ label: "Weekly", state: "read", percent: 96, resetsAt: IN_3_DAYS, near: true, past: true }, ...claudeEntry().limits.slice(1)],
        headline: { label: "Weekly", percent: 96, resetsAt: IN_3_DAYS }, handedOver: { activity: "phase 4", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly", resetsAt: IN_3_DAYS } });
      return view([codexEntry({ tag: "in_use", shown: "in_use", limits: [{ label: "5-hour", state: "read", percent: 22, resetsAt: IN_2H_10M, near: false }, { label: "Weekly", state: "read", percent: 34, resetsAt: IN_5_DAYS, near: false }] }), past, cursorEntry()]);
    }
    case "starts_on_fallback": {
      // Nothing is in use: the lead is Codex, where phase 4 will start, keeping its own tag.
      const past = claudeEntry({ tag: "first_choice", shown: "named", limits: [{ label: "Weekly", state: "read", percent: 96, resetsAt: IN_3_DAYS, near: true, past: true }, ...claudeEntry().limits.slice(1)],
        headline: { label: "Weekly", percent: 96, resetsAt: IN_3_DAYS }, closeness: { state: "past", mark: 95, percent: 96, limit: "Weekly", activity: "phase 4", fallback: true, to: { agentId: "codex", agent: "Codex" } } });
      return view([codexEntry({ shown: "in_use" }), past, cursorEntry()]);
    }
    case "separate_charges": return view([
      { id: API_CARD.id, agentId: "claude_code", agent: "Claude Code", tag: "in_use", shown: "in_use", identity: "Organization acme-engineering", plan: "Anthropic API key", usage: "separate", limits: [], readAt: ACCOUNTS_READ_AT,
        billingLine: "Anthropic API. Billed for each request.", billing: API_CARD },
      codexEntry(), cursorEntry(),
    ]);
    case "reading_failed": return view([claudeEntry({ closeness: close }), codexEntry(), drop(cursorEntry({
      usage: "unknown", readAt: at(RUNNING_NOW - 155 * MINUTE),
      failed: { at: at(RUNNING_NOW - 155 * MINUTE), lastGoodAt: "2026-10-16T19:20:00Z" },
      limits: [{ label: "Grok Build models", state: "unknown", near: false, scope: { by: "model", name: "composer" } }],
    }), "headline", "threshold")]);
    case "reading": return view([claudeEntry({ closeness: close, reading: true }), codexEntry({ reading: true }), cursorEntry({ reading: true })], true);
    case "before_start": return view([claudeEntry({ tag: "first_choice", subject: "preflight", closeness: { ...close, activity: "the preflight" }, billing: drop(CLAUDE_CARD, "lastLaunch") }), codexEntry(), cursorEntry()]);
    case "fallback_never": return view([
      drop(claudeEntry({ falls: "nowhere", closeness: { state: "close", points: 16, mark: 100, percent: 84, limit: "Weekly", activity: "phase 3", fallback: false } }), "threshold"),
      drop(codexEntry({ tag: "not_used", shown: "other" }), "slot", "threshold"),
      drop(cursorEntry(), "threshold"),
    ]);
    case "needed_signed_out": return view([claudeEntry(),
      { id: "codex:", agentId: "codex", agent: "Codex", tag: "fallback", shown: "named", slot: 1, usage: "none", limits: [], problem: "Codex isn't signed in. Run codex login in a terminal, then press Refresh." }]);
  }
}

/** A copy without the named fields, as the snapshot leaves out what doesn't apply. */
function drop<T extends object>(value: T, ...keys: (keyof T)[]): T {
  const kept = { ...value };
  for (const key of keys) delete kept[key];
  return kept;
}
