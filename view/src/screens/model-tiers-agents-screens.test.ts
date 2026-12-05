// Each agent the run can use, on the screens (Kiln Phase Model Tiers AC-AGENTS-01 to 04, AC-PICK-07;
// mockups 1, 3 and 5): readiness, account and billing for each needed agent, Start held only by an
// agent an activity needs, the in-use account marked, and a stop that launches on the row's choice.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { BillingView } from "../../../src/billing/authority.js";
import type { BillingCard } from "../../../src/billing/cards.js";
import { billingHeading, cardReading } from "../../../src/billing/cards.js";
import type { AgentView, Snapshot } from "../../../src/engine/snapshot.js";
import { claudeAgent, documentsFoundSnapshot, needsYouMessageSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { startState } from "../lib/documents-found.js";
import DocumentsFound from "./DocumentsFound.svelte";
import NeedsYou from "./NeedsYou.svelte";
import Running from "./Running.svelte";
import Waiting from "./Waiting.svelte";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const documentsFound = (snapshot: Snapshot) => strip(render(DocumentsFound, { props: { snapshot, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW } }).body);
const running = (snapshot: Snapshot) => strip(render(Running, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body);
const waitingScreen = (snapshot: Snapshot) => strip(render(Waiting, { props: { snapshot, now: RUNNING_NOW } }).body);
const needsYou = (snapshot: Snapshot) => strip(render(NeedsYou, { props: { snapshot, now: RUNNING_NOW } }).body);

const CLAUDE_BILLING: BillingView = {
  executionId: "e",
  pending: false,
  next: { agentId: "claude_code", route: "subscription", sources: [], email: "alex@acme-shop.dev", observedAt: "2026-10-17T13:15:00Z", diagnostics: [], approved: false, readingId: "r", canApprove: false, canClear: false },
  canLaunch: true,
};
const CODEX_BILLING: BillingView = {
  executionId: "e",
  pending: false,
  next: { agentId: "codex", route: "subscription", sources: [], email: "sam@acme-shop.dev", plan: "Pro", observedAt: "2026-10-17T13:15:00Z", diagnostics: [], approved: false, readingId: "", canApprove: false, canClear: false },
  canLaunch: true,
};

function codexAgent(change: Partial<AgentView> = {}): AgentView {
  return {
    agentId: "codex", agent: "Codex", installed: true, pending: false, neededBy: { activities: ["3"], fallbackOnly: false },
    account: { agentId: "codex", email: "sam@acme-shop.dev", plan: "Pro", startedAt: "2026-10-17T15:45:00Z", updatedAt: "2026-10-17T15:45:00Z", limitsObservedAt: "2026-10-17T15:45:00Z", limits: [{ kind: "weekly_all", label: "Weekly", shortLabel: "weekly", percent: 30, nearLimit: false }] },
    billing: CODEX_BILLING,
    ...change,
  };
}

/** An agent's billing card, headed from its reading as the snapshot heads it. */
function cardOf(agent: AgentView): BillingCard[] {
  const next = agent.billing?.next;
  if (!next) return [];
  return [{ id: `${agent.agentId}:`, agentId: agent.agentId, agent: agent.agent, ...billingHeading(next), billed: next.route === "subscription" ? "subscription" : "unknown", reading: cardReading(next), pending: false }];
}

/** Documents found with Claude Code and Codex both needed, each with its account and billing. */
function twoAgents(claude: Partial<AgentView> = {}, codex: Partial<AgentView> = {}): Snapshot {
  const snapshot = documentsFoundSnapshot();
  snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { billing: CLAUDE_BILLING, ...claude }), codexAgent(codex)];
  snapshot.billingCards = snapshot.agents.flatMap(cardOf);
  return snapshot;
}

describe("Documents found with two agents (AC-AGENTS-01, AC-AGENTS-02)", () => {
  it("shows each needed agent's account and billing summary, Claude's with its recheck and Codex's as a summary", () => {
    const page = documentsFound(twoAgents());
    const words = text(page);
    // Claude Code is in use, so its account is marked; Codex's account panel carries its own mark (AC-AGENTS-03).
    expect(words).toContain("Claude Code · in use now alex@acme-shop.dev · Max plan");
    expect(words).toContain("Codex sam@acme-shop.dev · Pro");
    expect(words).not.toContain("Codex · in use now");
    expect(words).toContain("Codex account sam@acme-shop.dev");
    expect(page).toContain('aria-label="Claude billing"');
    expect(page).toContain('aria-label="Codex billing"');
    expect(words).toContain("Billing follows your Claude account settings.");
    expect(words).toContain("Billing follows your ChatGPT account settings.");
    expect(words).toContain("Codex account");
  });

  it("shows the billing summary of an agent only a fallback names, without holding Start", () => {
    const metered: BillingView = { ...CLAUDE_BILLING, canLaunch: false, next: { ...CLAUDE_BILLING.next!, route: "metered", email: undefined, canApprove: true } };
    const snapshot = twoAgents({ neededBy: { activities: [], fallbackOnly: true }, billing: metered }, { neededBy: { activities: ["1", "2b", "3"], fallbackOnly: false } });
    // The engine puts the warning and its acceptance on the paying account's card (Kiln Home Status and Navigation AC-BILL-02).
    snapshot.billingCards[0] = { ...snapshot.billingCards[0]!, billed: "separate", separate: { terms: "API inference from the first request. Organization limit unreadable.", instructions: "Check Anthropic Console billing.", usedBy: [{ activity: "Phase 1", as: "Fallback 1" }], executionId: "e", readingId: "r", canAccept: true } };
    const page = documentsFound(snapshot);
    expect(page).toContain('aria-label="Claude billing"');
    expect(page).toContain('aria-label="Codex billing"');
    expect(text(page)).toContain("API payer identity unavailable");
    expect(text(page)).toContain("Used by: Phase 1, as Fallback 1.");
    expect(text(page)).toContain("Allow separate charges for this run.");
    expect(startState(snapshot, true, true).enabled).toBe(true);
  });

  it("holds Start with the reason when an agent an activity needs isn't ready", () => {
    const reason = "Codex isn't ready: Run codex login in a terminal. Needed by phase 3.";
    const snapshot = twoAgents({}, { readinessErrors: ["Run codex login in a terminal."] });
    snapshot.settings.models.problem = reason;
    expect(startState(snapshot, true, true)).toEqual({ enabled: false, note: reason });
    const page = documentsFound(snapshot);
    expect(text(page)).toContain(reason);
    expect(text(page)).toContain("Run codex login in a terminal.");
  });

  it("holds Start while any needed agent is still being read, then with the engine's own reason: the models' problem before the billing hold", () => {
    expect(startState(twoAgents({}, { pending: true }), true, true)).toEqual({ enabled: false, note: "Checking Codex information…" });
    expect(startState(twoAgents({ billing: { ...CLAUDE_BILLING, pending: true } }), true, true)).toEqual({ enabled: false, note: "Checking Claude settings…" });
    // The page runs no billing rule: billing that can't launch holds Start only through the engine's reading, which names the
    // account's card and what to do there (Kiln Home Status and Navigation AC-BILL-01).
    const cannotLaunch = twoAgents({ billing: { ...CLAUDE_BILLING, canLaunch: false, next: { ...CLAUDE_BILLING.next!, readinessError: "Approve API billing first." } } });
    expect(startState(cannotLaunch, true, true).enabled).toBe(true);
    const hold = "Billing holds Phase 1. Allow separate charges in the Anthropic API card.";
    const held = twoAgents();
    held.settings.models.spendingHold = hold;
    expect(startState(held, true, true)).toEqual({ enabled: false, note: hold });
    expect(text(documentsFound(held))).toContain(hold);
    // An agent that isn't ready is the reason first, as Start refuses in that order.
    const problem = "Claude Code isn't ready: Claude Code 2.0 is older than the 2.1 Kiln needs. Needed by Phase 1.";
    held.settings.models.problem = problem;
    expect(startState(held, true, true).note).toBe(problem);
    // Still being read comes before both.
    held.agents[1]!.pending = true;
    expect(startState(held, true, true).note).toBe("Checking Codex information…");
  });

  it("marks a Claude Code limit at or above the fallback's threshold before Start (AC-AGENTS-03)", () => {
    const snapshot = twoAgents();
    const account = snapshot.agents[0]!.account!;
    snapshot.agents[0]!.account = { ...account, limits: account.limits.map((limit, index) => index === 0 ? { ...limit, overThreshold: true as const } : limit) };
    // Each account is marked against its own agent's threshold (Kiln Accounts and Usage AC-THRESH-04).
    snapshot.settings.models.fallback = { use: "threshold", enabled: true, thresholds: { claude_code: 10, codex: 95, cursor: 95 } };
    expect(text(documentsFound(snapshot))).toMatch(/Used: 5-hour \d+% \(above your 10% threshold\)/);
    snapshot.settings.models.fallback = { use: "never", enabled: false, thresholds: { claude_code: 10, codex: 10, cursor: 10 } };
    expect(text(documentsFound(snapshot))).not.toContain("above your");
  });

  it("keeps Start available with the fallback's warning when only a fallback's agent isn't ready", () => {
    const snapshot = twoAgents({}, { neededBy: { activities: [], fallbackOnly: true }, readinessErrors: ["Codex isn't signed in."], billing: { ...CODEX_BILLING, canLaunch: false } });
    snapshot.settings.models.fallback = { use: "threshold", enabled: true, thresholds: { claude_code: 95, codex: 95, cursor: 95 }, warning: { agent: "Codex", agentId: "codex", problem: "Codex isn't signed in.", remedy: "Fix it in a terminal, then press Refresh agent information." } };
    expect(startState(snapshot, true, true)).toEqual({ enabled: true });
    const words = text(documentsFound(snapshot));
    expect(words).toContain("The fallback’s agent, Codex, isn’t ready Codex isn't signed in. Fix it in a terminal, then press Refresh agent information. Until then, this run waits at a usage limit as if the fallback were off.");
  });

  it("keeps Start available when Claude Code, needed only by a fallback, has billing that can't launch", () => {
    const snapshot = twoAgents({ neededBy: { activities: [], fallbackOnly: true }, billing: { ...CLAUDE_BILLING, canLaunch: false } }, { inUse: true });
    expect(startState(snapshot, true, true)).toEqual({ enabled: true });
  });
});

describe("the account panel (AC-AGENTS-03)", () => {
  it("shows the in-use agent's account first, marked, then the other needed agent's", () => {
    const snapshot = runningSnapshot();
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account), codexAgent()];
    const words = text(running(snapshot));
    expect(words).toMatch(/Claude account · in use now alex@acme-shop\.dev[^]*Codex account sam@acme-shop\.dev/);
    expect(words).not.toContain("Codex account · in use now");
  });

  it("marks a limit above the fallback's threshold", () => {
    const snapshot = runningSnapshot();
    const account = snapshot.agents[0]!.account!;
    snapshot.agents = [claudeAgent(undefined, { account: { ...account, inUse: true, limits: [{ ...account.limits[1]!, percent: 97, overThreshold: true }] } }), codexAgent()];
    snapshot.settings.models.fallback = { use: "threshold", enabled: true, thresholds: { claude_code: 95, codex: 95, cursor: 95 } };
    expect(text(running(snapshot))).toContain("above your 95% threshold");
  });

  it("marks nothing with one agent, as today", () => {
    expect(text(running(runningSnapshot()))).not.toContain("in use now");
  });
});

describe("a stop on an activity that hasn't started (AC-AGENTS-04, AC-PICK-07)", () => {
  it("offers a fresh session on the row's current choice, Codex, and no reopen card, though the session ran on Claude Code", () => {
    const snapshot = needsYouMessageSnapshot();
    const stop = snapshot.needsYou!;
    stop.agent = "Claude Code";
    stop.agentId = "claude_code";
    stop.resumeOffered = false;
    delete stop.resumeCommand;
    stop.freshSessionCommand = "cd ~/devel/acme-shop-kiln/customer-returns\ncodex";
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6-astra", modelName: "GPT-6-Astra", effort: "high" } } } : row);
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true, neededBy: { activities: ["2b"], fallbackOnly: false } })];
    const words = text(needsYou(snapshot));
    expect(words).toContain("Start a fresh Codex session in the worktree");
    expect(words).not.toContain("Open the same");
    expect(words).toContain("Last message from Claude Code");
  });

  it("says the reply goes to a new session on the current choice when the activity hasn't started (AC-PICK-07)", () => {
    const snapshot = needsYouMessageSnapshot();
    snapshot.needsYou!.resumeOffered = true;
    snapshot.needsYou!.newSession = true;
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6-astra", modelName: "GPT-6-Astra", effort: "high" } } } : row);
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true, neededBy: { activities: ["2b"], fallbackOnly: false } })];
    const words = text(needsYou(snapshot));
    expect(words).toContain("Your reply goes to a new Codex session");
    expect(words).not.toContain("Your reply goes to the same");
  });

  it("labels the current card by the activity's own agent, Codex, while Claude Code is also listed (AC-AGENTS-04)", () => {
    const snapshot = runningSnapshot();
    snapshot.current = { ...snapshot.current!, agent: "Codex", agentId: "codex", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.2-sol", modelName: "GPT-6.2-Sol", effort: "high" } };
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true })];
    const words = text(running(snapshot));
    expect(words).toContain("Codex · GPT-6.2-Sol");
    expect(words).not.toMatch(/Claude Code · GPT/);
  });

  it("words a wait on an activity that hasn't started, moved to Codex, by Codex and a new session (AC-PICK-07, AC-AGENTS-04)", () => {
    const snapshot = waitingSnapshot();
    snapshot.waiting = { ...snapshot.waiting!, newSession: true, agent: "Claude Code", agentId: "claude_code" };
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.2-sol", modelName: "GPT-6.2-Sol", effort: "high" } } } : row);
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true, neededBy: { activities: ["2b"], fallbackOnly: false } })];
    const words = text(waitingScreen(snapshot));
    expect(words).toContain("Sign in to another Codex account");
    expect(words).toContain("starts a new Codex session");
    expect(words).toContain("when fresh provider permission allows an attempt");
    expect(words).not.toContain("picks up the same session");
  });
});

// Kiln Home Status and Navigation AC-BILL-05 and AC-BILL-06, as a plan row shows them: the
// engine's `model.choices` (`src/engine/both-agents.integration.test.ts`,
// `src/engine/cursor-build.integration.test.ts`) read from the page before Start.
describe("each activity's choices on its own row (AC-BILL-05, AC-BILL-06)", () => {
  const claude = { agentId: "claude_code" as const, agent: "Claude Code", model: "claude-fable-5-2", modelName: "Fable 5.2", effort: "high" };
  const codex = { agentId: "codex" as const, agent: "Codex", model: "gpt-6-astra", modelName: "GPT-6-Astra", effort: "high" };
  const cursor = { agentId: "cursor" as const, agent: "Cursor CLI", model: "other-model", modelName: "Other Model" };
  const modelReason = "Cursor has not established every payer for other-model.";
  const rowOf = (body: string) => /<span class="full choices[^"]*" data-choices[^>]*>[\s\S]*?<\/span>\s*<\/span>\s*(?=<|$)/.exec(body)?.[0] ?? "";
  const withRow = (model: Snapshot["phases"][number]["model"]) => {
    const snapshot = twoAgents();
    const plan = snapshot.documents!.plan!;
    plan.phases = plan.phases.map(row => ({ ...row, model: row.id === "2b" ? model : undefined }));
    return documentsFound(snapshot);
  };

  it("lists the first choice and each fallback in order, with whether it is used, an alternative or skipped, and why", () => {
    const body = withRow({ state: "will_run_on", choice: claude, choices: [
      { slot: 0, choice: claude, standing: "used", why: "once separate charges are allowed in the Anthropic API card" },
      { slot: 1, choice: codex, standing: "alternative", why: "used if Claude Code reaches 95% of its limit" },
      { slot: 2, choice: cursor, standing: "skipped", why: modelReason },
    ] });
    expect(body.match(/data-choices/g)).toHaveLength(1);
    expect(body.match(/data-standing="(\w+)"/g)).toEqual(['data-standing="used"', 'data-standing="alternative"', 'data-standing="skipped"']);
    expect(text(rowOf(body))).toBe([
      "First choice Claude Code · Fable 5.2 · high · Used, once separate charges are allowed in the Anthropic API card.",
      "Fallback 1 Codex · GPT-6-Astra · high · Alternative, used if Claude Code reaches 95% of its limit.",
      `Fallback 2 Cursor CLI · Other Model · Skipped. ${modelReason}`,
    ].join(" "));
  });

  it("says why a choice is skipped once on the row: the heads-up beside the list doesn't repeat it, and no account card states it", () => {
    const forecast = { choice: codex, slot: 2, limit: { agent: "Claude Code", label: "weekly limit", percent: 96 }, threshold: 95, skipped: [modelReason] };
    const choices = [{ slot: 0, choice: claude, standing: "used" as const }, { slot: 1, choice: cursor, standing: "skipped" as const, why: modelReason }, { slot: 2, choice: codex, standing: "alternative" as const, why: "used if Claude Code reaches 95% of its limit" }];
    const body = withRow({ state: "will_run_on", choice: claude, choices, forecast });
    expect(text(body)).toContain("Or on Codex · GPT-6-Astra · high (forecast: Fallback 2), if Claude Code is still at or above 95% when it launches.");
    expect(text(body).split(modelReason)).toHaveLength(2);
    // A row that lists no choices keeps the heads-up's own account of what was skipped.
    const unlisted = withRow({ state: "will_run_on", choice: claude, forecast });
    expect(unlisted).not.toContain("data-choices");
    expect(text(unlisted).split(modelReason)).toHaveLength(2);
  });

  it("lists nothing more for a row whose one choice is simply used, and lists a single choice that isn't", () => {
    expect(withRow({ state: "will_run_on", choice: claude, choices: [{ slot: 0, choice: claude, standing: "used" }] })).not.toContain("data-choices");
    const skipped = withRow({ state: "will_run_on", choice: cursor, choices: [{ slot: 0, choice: cursor, standing: "skipped", why: modelReason }] });
    expect(text(rowOf(skipped))).toBe(`First choice Cursor CLI · Other Model · Skipped. ${modelReason}`);
  });
});
