// Each agent the run can use, on the screens (Kiln Phase Model Tiers AC-AGENTS-01 to 04, AC-PICK-07;
// mockups 1, 3 and 5): readiness, account and billing for each needed agent, Start held only by an
// agent an activity needs, the in-use account marked, and a stop that launches on the row's choice.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { BillingView } from "../../../src/billing/authority.js";
import type { BillingCard } from "../../../src/billing/cards.js";
import { billingHeading, cardReading } from "../../../src/billing/cards.js";
import type { AgentView, Snapshot } from "../../../src/engine/snapshot.js";
import { accountsSample, API_CARD, claudeAgent, documentsFoundSnapshot, needsYouMessageSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { startCard } from "../../../src/engine/start-card.js";
import { modelNotes, planRow, runsOn } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const documentsFound = (snapshot: Snapshot) => strip(renderPage({ snapshot, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW }).body);
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
const waitingScreen = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW }).body);
const needsYou = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW }).body);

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
  // The Accounts card's entries, as the server builds them for these agents (Kiln Accounts and Usage AC-ACCT-01).
  const [claudeEntry, codexEntry] = accountsSample("near_limit").entries;
  snapshot.accounts = { reading: false, entries: [{ ...claudeEntry!, tag: "first_choice" }, { ...codexEntry!, tag: "used_later" }] };
  return snapshot;
}

const holds = (snapshot: Snapshot) => startCard(snapshot)!.holds.map(hold => hold.text);

describe("Documents found with two agents (AC-AGENTS-01, AC-AGENTS-02)", () => {
  it("shows each needed agent's account in one Accounts card, with no billing cards beside it (Kiln Accounts and Usage AC-ACCT-01)", () => {
    const page = documentsFound(twoAgents());
    const words = text(page);
    expect(words).toMatch(/Accounts · % used Not read yet Refresh Claude Code First choice sam@acme\.example · Max plan [^]*Codex Used later [^]*5-hour resets in 2h 10m 12% [^]*Weekly [^]*31%/);
    expect(words).toContain("Claude subscription. Usage credits apply past the plan allowance.");
    expect(page).not.toMatch(/aria-label="(Claude|Codex) billing"/);
    expect(words).not.toMatch(/Codex account|in use now|Refresh agent information|Refresh Codex information|Recheck billing/);
  });

  it("puts the separate-charges warning of an agent only a fallback names in its entry, without holding Start", () => {
    const metered: BillingView = { ...CLAUDE_BILLING, canLaunch: false, next: { ...CLAUDE_BILLING.next!, route: "metered", email: undefined, canApprove: true } };
    const snapshot = twoAgents({ neededBy: { activities: [], fallbackOnly: true }, billing: metered }, { neededBy: { activities: ["1", "2b", "3"], fallbackOnly: false } });
    const paying = { ...accountsSample("separate_charges").entries[0]!, tag: "fallback" as const, slot: 1 as const, billing: { ...API_CARD, separate: { ...API_CARD.separate!, usedBy: [{ activity: "Phase 1", as: "Fallback 1" }] } } };
    snapshot.accounts.entries = [snapshot.accounts.entries[1]!, paying];
    const words = text(documentsFound(snapshot));
    expect(words).toContain("Claude Code Fallback 1 Organization acme-engineering · Anthropic API key · Anthropic API. Billed for each request. Details Charged separately from a subscription Anthropic bills this API account");
    expect(words).toContain("Used by: Phase 1, as Fallback 1. They wait for this choice.");
    expect(words).toContain("Allow separate charges for this run");
    expect(holds(snapshot)).toEqual([]);
  });

  it("holds Start with the reason when an agent an activity needs isn't ready", () => {
    const reason = "Codex isn't ready: Run codex login in a terminal. Needed by phase 3.";
    const snapshot = twoAgents({}, { readinessErrors: ["Run codex login in a terminal."] });
    snapshot.settings.models.problem = reason;
    expect(holds(snapshot)).toEqual([reason]);
    const page = documentsFound(snapshot);
    expect(text(page)).toContain(reason);
    expect(text(page)).toContain("Run codex login in a terminal.");
  });

  it("holds Start while any needed agent is still being read, then with the engine's own reason: the models' problem before the billing hold", () => {
    expect(holds(twoAgents({}, { pending: true }))).toEqual(["Checking Codex information…"]);
    expect(holds(twoAgents({ billing: { ...CLAUDE_BILLING, pending: true } }))).toEqual(["Checking Claude settings…"]);
    // The page runs no billing rule: billing that can't launch holds Start only through the engine's reading, which names the
    // account's card and what to do there (Kiln Home Status and Navigation AC-BILL-01).
    const cannotLaunch = twoAgents({ billing: { ...CLAUDE_BILLING, canLaunch: false, next: { ...CLAUDE_BILLING.next!, readinessError: "Approve API billing first." } } });
    expect(holds(cannotLaunch)).toEqual([]);
    const hold = "Billing holds Phase 1. Allow separate charges in the Anthropic API card.";
    const held = twoAgents();
    held.settings.models.spendingHold = hold;
    expect(holds(held)).toEqual([hold]);
    expect(text(documentsFound(held))).toContain(hold);
    // An agent that isn't ready is told in place of the billing it can't be judged by, as Start refuses in that order.
    const problem = "Claude Code isn't ready: Claude Code 2.0 is older than the 2.1 Kiln needs. Needed by Phase 1.";
    held.settings.models.problem = problem;
    expect(holds(held)).toEqual([problem]);
    // An agent still being read is said too: the card names everything that holds the start (Kiln Follow Your Run UI AC-START-07).
    held.agents[1]!.pending = true;
    expect(holds(held)).toEqual([problem, "Checking Codex information…"]);
  });

  it("marks each limit at its own agent's threshold before Start, and none while fallbacks are off (Kiln Accounts and Usage AC-NEXT-01)", () => {
    const snapshot = twoAgents();
    const page = documentsFound(snapshot);
    expect(page.match(/class="tick[^"]*" data-threshold="95"/g)).toHaveLength(4);
    expect(text(page)).toContain("Fall back to Codex at 95%");
    snapshot.accounts = accountsSample("fallback_never");
    expect(documentsFound(snapshot)).not.toContain('data-threshold');
    expect(text(documentsFound(snapshot))).not.toMatch(/Falls back (at|to)/);
  });

  it("keeps Start available with the fallback's warning when only a fallback's agent isn't ready", () => {
    const snapshot = twoAgents({}, { neededBy: { activities: [], fallbackOnly: true }, readinessErrors: ["Codex isn't signed in."], billing: { ...CODEX_BILLING, canLaunch: false } });
    snapshot.settings.models.fallback = { use: "threshold", enabled: true, thresholds: { claude_code: 95, codex: 95, cursor: 95, antigravity: 95 }, warning: { agent: "Codex", agentId: "codex", problem: "Codex isn't signed in.", remedy: "Fix it in a terminal, then press Refresh in the Accounts card." } };
    expect(holds(snapshot)).toEqual([]);
    const words = text(documentsFound(snapshot));
    expect(words).toContain("The fallback’s agent, Codex, isn’t ready Codex isn't signed in. Fix it in a terminal, then press Refresh in the Accounts card. Until then, this run waits at a usage limit as if the fallback were off.");
  });

  it("keeps Start available when Claude Code, needed only by a fallback, has billing that can't launch", () => {
    const snapshot = twoAgents({ neededBy: { activities: [], fallbackOnly: true }, billing: { ...CLAUDE_BILLING, canLaunch: false } }, { inUse: true });
    expect(holds(snapshot)).toEqual([]);
  });
});

describe("the Accounts card on Running (Kiln Accounts and Usage AC-ACCT-01, AC-ACCT-02)", () => {
  it("lists the account in use first, marked, then the others in the server's order, in place of the account panels", () => {
    const snapshot = runningSnapshot();
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account), codexAgent()];
    snapshot.accounts = accountsSample("near_limit");
    const page = running(snapshot);
    expect(text(page)).toMatch(/Accounts · % used Read 2 min ago Refresh Claude Code In use now sam@acme\.example[^]*Codex Fallback 1 [^]*5-hour resets in 2h 10m 12% [^]*Weekly [^]*31%/);
    expect(text(page)).not.toMatch(/the Claude account|Your Claude account|Codex account/);
  });

  it("marks a limit past its agent's threshold on its meter", () => {
    const snapshot = runningSnapshot();
    snapshot.accounts = accountsSample("near_limit");
    const claude = snapshot.accounts.entries[0]!;
    claude.limits = claude.limits.map(limit => limit.label === "Weekly" ? { ...limit, percent: 96, past: true as const } : limit);
    expect(running(snapshot)).toMatch(/aria-label="Weekly used, past its 95% threshold"/);
  });
});

describe("a stop on an activity that hasn't started (AC-AGENTS-04, AC-PICK-07)", () => {
  it("keeps the last message under the agent that sent it, Claude Code, though the row now runs on Codex", () => {
    const snapshot = needsYouMessageSnapshot();
    const stop = snapshot.needsYou!;
    stop.agent = "Claude Code";
    stop.agentId = "claude_code";
    stop.resumeOffered = false;
    delete stop.resumeCommand;
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6-astra", modelName: "GPT-6-Astra", effort: "high" } } } : row);
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true, neededBy: { activities: ["2b"], fallbackOnly: false } })];
    const words = text(needsYou(snapshot));
    expect(words).toContain("Agent Claude Code");
    expect(words).toContain("Claude said last");
    expect(words).not.toContain("claude --resume");
  });

  it("says the reply goes to a new session on the current choice when the activity hasn't started (AC-PICK-07)", () => {
    const snapshot = needsYouMessageSnapshot();
    snapshot.needsYou!.resumeOffered = true;
    snapshot.needsYou!.newSession = true;
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6-astra", modelName: "GPT-6-Astra", effort: "high" } } } : row);
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true, neededBy: { activities: ["2b"], fallbackOnly: false } })];
    const words = text(needsYou(snapshot));
    expect(words).toContain("Resume goes to a new Codex session on this activity’s model, since it never got a response.");
    expect(words).not.toContain("same Claude session");
  });

  it("labels the current card by the activity's own agent, Codex, while Claude Code is also listed (AC-AGENTS-04)", () => {
    const snapshot = runningSnapshot();
    snapshot.current = { ...snapshot.current!, agent: "Codex", agentId: "codex", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.2-sol", modelName: "GPT-6.2-Sol", effort: "high" } };
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true })];
    const words = text(running(snapshot));
    expect(words).toContain("Agent Codex Model GPT-6.2-Sol Effort High");
    expect(words).not.toMatch(/Agent Claude Code Model GPT/);
  });

  it("words a wait on an activity that hasn't started, moved to Codex, by Codex (AC-PICK-07, AC-AGENTS-04)", () => {
    const snapshot = waitingSnapshot();
    snapshot.waiting = { ...snapshot.waiting!, newSession: true, agent: "Claude Code", agentId: "claude_code", limit: { label: "A usage limit", resetPassed: false, agentId: "codex" } };
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.2-sol", modelName: "GPT-6.2-Sol", effort: "high" } } } : row);
    snapshot.agents = [claudeAgent(snapshot.agents[0]!.account, { inUse: undefined }), codexAgent({ inUse: true, neededBy: { activities: ["2b"], fallbackOnly: false } })];
    const words = text(waitingScreen(snapshot));
    expect(words).toContain("This now runs on Codex, which has no usage left. It carries on by itself once Codex has usage left.");
    expect(words).not.toContain("Claude Code’s 5-hour usage limit");
    // A reading of Codex's account shows which limit holds it, and when that one resets (Kiln Follow Your Run UI AC-STOP-04).
    snapshot.waiting = { ...snapshot.waiting, limit: { ...waitingSnapshot().waiting!.limit, agentId: "codex" } };
    expect(text(waitingScreen(snapshot))).toMatch(/This now runs on Codex\. Codex’s 5-hour usage limit is used up\. It carries on by itself at [^.]*, when the limit resets\./);
  });
});

// What a plan row says about its choices (Kiln Follow Your Run UI AC-PLAN-02): the one it runs on, and
// Kiln Home Status and Navigation AC-BILL-05 and AC-BILL-06's reasons, read from the engine's
// `model.choices` (`src/engine/both-agents.integration.test.ts`,
// `src/engine/cursor-build.integration.test.ts`). The Models tab lists the fallbacks.
describe("what an activity runs on, and why, on its own row (AC-PLAN-02, AC-BILL-05, AC-BILL-06)", () => {
  const claude = { agentId: "claude_code" as const, agent: "Claude Code", model: "claude-fable-5-2", modelName: "Fable 5.2", effort: "high" };
  const codex = { agentId: "codex" as const, agent: "Codex", model: "gpt-6-astra", modelName: "GPT-6-Astra", effort: "high" };
  const cursor = { agentId: "cursor" as const, agent: "Grok Build", model: "other-model", modelName: "Other Model" };
  const modelReason = "Grok Build has not established every payer for other-model.";
  const withRow = (model: Snapshot["phases"][number]["model"]) => {
    const snapshot = twoAgents();
    const plan = snapshot.documents!.plan!;
    plan.phases = plan.phases.map(row => ({ ...row, model: row.id === "2b" ? model : undefined }));
    return documentsFound(snapshot);
  };

  it("shows the one choice the row runs on, without its fallbacks, and says when it runs on a separate charge", () => {
    const body = withRow({ state: "will_run_on", choice: claude, choices: [
      { slot: 0, choice: claude, standing: "used", why: "once separate charges are allowed in the Anthropic API card" },
      { slot: 1, choice: codex, standing: "alternative", why: "used if Claude Code reaches 95% of its limit" },
      { slot: 2, choice: cursor, standing: "skipped", why: modelReason },
    ] });
    expect(runsOn(body, "2b")).toBe("Fable 5.2 · high Claude Code");
    expect(modelNotes(body, "2b")).toEqual({ billing: "It runs once separate charges are allowed in the Anthropic API card." });
    expect(text(planRow(body, "2b"))).not.toMatch(/GPT-6-Astra|Other Model|Fallback|First choice/);
  });

  it("shows the fallback in place of the first choice while usage would send the phase to it, with what was skipped said once (Kiln Phase Model Tiers AC-FALLBACK-04)", () => {
    const forecast = { choice: codex, slot: 2, limit: { agent: "Claude Code", label: "weekly limit", percent: 96 }, threshold: 95, skipped: [modelReason] };
    const choices = [{ slot: 0, choice: claude, standing: "used" as const }, { slot: 1, choice: cursor, standing: "skipped" as const, why: modelReason }, { slot: 2, choice: codex, standing: "alternative" as const, why: "used if Claude Code reaches 95% of its limit" }];
    for (const body of [withRow({ state: "will_run_on", choice: claude, choices, forecast }), withRow({ state: "will_run_on", choice: claude, forecast })]) {
      expect(runsOn(body, "2b")).toBe("GPT-6-Astra · high Codex Fallback 2");
      expect(modelNotes(body, "2b")).toEqual({ forecast: `It starts on this fallback only if Claude Code is still at or above 95% when it launches. Its first choice is Claude Code · Fable 5.2 · high. ${modelReason}` });
      expect(text(body).split(modelReason)).toHaveLength(2);
    }
  });

  it("names a Grok Build configuration's distinguishing settings on the row (Kiln Grok Build and Ordered Fallbacks AC-MODEL-01)", () => {
    const composer = { agentId: "cursor" as const, agent: "Grok Build", model: "composer-2.5", modelName: "Composer 2.5 · fast=false", parameters: { fast: false }, launchSpec: "composer-2.5[fast=false]" };
    expect(runsOn(withRow({ state: "will_run_on", choice: composer, choices: [{ slot: 0, choice: composer, standing: "used" }] }), "2b")).toBe("Composer 2.5 · fast=false Grok Build");
  });

  it("says nothing about a row whose choice is simply used, and why where none of its choices can be", () => {
    expect(modelNotes(withRow({ state: "will_run_on", choice: claude, choices: [{ slot: 0, choice: claude, standing: "used" }] }), "2b")).toEqual({});
    const skipped = withRow({ state: "will_run_on", choice: cursor, choices: [{ slot: 0, choice: cursor, standing: "skipped", why: modelReason }, { slot: 1, choice: codex, standing: "skipped", why: "Codex isn't signed in." }] });
    expect(runsOn(skipped, "2b")).toBe("Other Model Grok Build");
    expect(modelNotes(skipped, "2b")).toEqual({ "choice-0": modelReason, "choice-1": "Fallback 1: Codex isn't signed in." });
  });
});
