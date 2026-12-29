// Kiln Home Status and Navigation, "Billing Cards": how the readings Kiln takes for each
// activity's choices become one card for each account (AC-BILL-02, AC-BILL-04, AC-BILL-06). The
// readings here are written by hand, so every grouping case is reachable; the engine's own
// readings reach the same function in `both-agents.integration.test.ts` and
// `cursor-build.integration.test.ts`.
import { CURSOR_LIMIT_SCOPE, countedFor } from "../models/counted-limits.js";
import { describe, expect, it } from "vitest";
import type { BillingView } from "../billing/authority.js";
import type { BillingSummary } from "../billing/inspection.js";
import type { ReviewedCharge } from "../billing/spending.js";
import type { AgentId } from "../state/records.js";
import { providerTerms } from "../billing/provider-terms.js";
import { billingCards } from "./billing-cards.js";
import { Engine, spendingHoldsOf } from "./engine.js";

const at = "2026-11-30T18:00:00.000Z";
type Standing = "used" | "alternative" | "skipped";
interface Target { agentId: AgentId; model: string; activity: string; required: boolean; slot?: number; skipped?: string }
interface Fake {
  targets: Target[];
  /** Keyed by agent and model; an agent no target names is read under the empty model. */
  views: Record<string, Partial<BillingView> & { about?: "model" | "account" }>;
  planned?: { activity: string; started?: { agentId: AgentId; model: string }; choices: { slot: number; standing: Standing; target: { agentId: AgentId; model: string } }[] }[];
  billing?: { lastLaunch?: Partial<Record<AgentId, BillingSummary>>; spending?: { decisions: { id: string; agentId: AgentId; acceptedAt: string; withdrawnAt?: string }[] }; hold?: { observed: { agentId: AgentId } } };
  pending?: boolean;
  /** Cursor's account reading: each pool's percent and when it was read. */
  monthly?: { percent: number; observedAt: string };
}

const charge = (payer: string, route: string, required: ReviewedCharge["required"], more: Partial<ReviewedCharge> = {}): ReviewedCharge => ({
  payer, plan: "", route, trigger: "API inference from the first request", exposure: "Organization limit unreadable, potentially uncapped",
  instructions: "The organization owner can check billing.", settingsUrl: "https://example.invalid/limits", routeId: `${payer}:${route}`, required, readingId: `reading-${payer}`, termsId: `terms-${payer}`, ...more });
const summary = (agentId: AgentId, change: Partial<BillingSummary> = {}): BillingSummary => ({ agentId, route: "subscription", sources: [], observedAt: at, diagnostics: [], approved: false, ...change });
const read = (next: BillingSummary, charges: ReviewedCharge[], more: Record<string, unknown> = {}): Partial<BillingView> => ({ canLaunch: true,
  next: { ...next, spending: { charges, permitted: true }, readingId: charges[0]?.readingId ?? "", canApprove: false, canClear: false, ...more } });
const unread = (next: BillingSummary, reason: string): Partial<BillingView> => ({ canLaunch: false, next: { ...next, readingId: "", canApprove: false, canClear: false, readinessError: reason } });

function cards(fake: Fake) {
  const engine = {
    record: { billing: fake.billing },
    spendingTargets: () => fake.targets,
    plannedChoices: () => fake.planned ?? [],
    // The engine's own rule for which models are read apart: each Cursor model, and Claude Code's extended-context ones.
    billingTarget: Engine.prototype.billingTarget,
    cursorLimitReading: (model: string) => fake.monthly && countedFor({ scope: CURSOR_LIMIT_SCOPE }, model) ? { label: "Grok Build models", ...fake.monthly } : undefined,
    billing: {
      pending: fake.pending ?? false,
      forTarget: (target: { agentId: AgentId; model: string }): BillingView => ({ executionId: "execution-1", pending: false, canLaunch: false, ...fake.views[`${target.agentId}:${target.model}`] }),
      reasonAbout: (target: { agentId: AgentId; model: string }) => fake.views[`${target.agentId}:${target.model}`]?.about,
    },
  };
  return billingCards(engine as unknown as Engine);
}
const phase = (agentId: AgentId, model: string, activity = "Phase 1", slot = 0): Target => ({ agentId, model, activity, required: slot === 0, slot });

describe("one card for each account", () => {
  it("puts every model of one account on one card, keyed by the agent and the account its base charge names", () => {
    const account = summary("cursor", { email: "sam@acme-shop.dev", plan: "Pro" });
    const base = charge("sam@acme-shop.dev", "Grok Build Pro", "subscription");
    const [card, ...more] = cards({ targets: [phase("cursor", "composer-2.5[fast=false]"), phase("cursor", "claude-opus-4-8", "Phase 2")],
      views: { "cursor:composer-2.5[fast=false]": read(account, [base]), "cursor:claude-opus-4-8": read({ ...account, route: "settings" }, [base]) } });
    expect(more).toEqual([]);
    expect(card).toMatchObject({ id: "cursor:sam@acme-shop.dev:Grok Build Pro", agent: "Grok Build", title: "Grok Build account", identity: "sam@acme-shop.dev", plan: "Pro", billed: "subscription", pending: false,
      line: "Billing follows your Grok Build account settings.", settingsUrl: "https://cursor.com/dashboard?tab=spending" });
    expect(card).not.toHaveProperty("separate");
    expect(card).not.toHaveProperty("held");
  });

  it("gives two readings of one agent that name different payers a card each, in the order they are read", () => {
    const made = cards({ targets: [phase("cursor", "composer-2.5"), phase("cursor", "claude-opus-4-8", "Phase 2")],
      views: { "cursor:composer-2.5": read(summary("cursor", { email: "sam@acme-shop.dev" }), [charge("sam@acme-shop.dev", "Grok Build Pro", "subscription")]),
        "cursor:claude-opus-4-8": read(summary("cursor", { email: "team@acme-shop.dev" }), [charge("team@acme-shop.dev", "Grok Build Teams", "subscription")]) } });
    expect(made.map(card => card.id)).toEqual(["cursor:sam@acme-shop.dev:Grok Build Pro", "cursor:team@acme-shop.dev:Grok Build Teams"]);
    expect(made.map(card => card.identity)).toEqual(["sam@acme-shop.dev", "team@acme-shop.dev"]);
  });

  it("keeps a further charge in the same reading on the same card", () => {
    const made = cards({ targets: [phase("claude_code", "claude-fable-5-2")],
      views: { "claude_code:": read(summary("claude_code", { email: "alex@acme-shop.dev" }), [charge("alex@acme-shop.dev", "Claude subscription", "subscription"), charge("alex@acme-shop.dev", "First-use credits", "included")]) } });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ id: "claude_code:alex@acme-shop.dev:Claude subscription", billed: "subscription" });
  });

  it("shows no card for an agent Kiln has read nothing about, and keeps the card of one no activity names once it has a reading, an acceptance or a launch", () => {
    expect(cards({ targets: [], views: {} })).toEqual([]);
    const own = cards({ targets: [], views: { "codex:": read(summary("codex", { email: "alex@acme-shop.dev", plan: "Plus" }), [charge("alex@acme-shop.dev", "ChatGPT Plus", "subscription")]) } });
    expect(own.map(card => card.title)).toEqual(["ChatGPT account"]);
    const launched = cards({ targets: [], views: {}, billing: { lastLaunch: { codex: summary("codex", { email: "alex@acme-shop.dev", plan: "Plus" }) } } });
    expect(launched).toHaveLength(1);
    expect(launched[0]).toMatchObject({ title: "ChatGPT account", billed: "unknown", lastLaunch: { email: "alex@acme-shop.dev" } });
    // A Cursor card known only from its last launch has no reading to say its usage from, so it has no usage line (AC-BILL-04).
    const cursor = cards({ targets: [], views: {}, billing: { lastLaunch: { cursor: summary("cursor", { email: "sam@acme-shop.dev", plan: "Pro" }) } } });
    expect(cursor).toHaveLength(1);
    expect(cursor[0]).toMatchObject({ title: "Grok Build account", lastLaunch: { email: "sam@acme-shop.dev" } });
    expect(cursor[0]).not.toHaveProperty("usage");
  });
});

describe("readings with no charge (AC-BILL-06)", () => {
  const account = summary("cursor", { email: "sam@acme-shop.dev", plan: "Pro" });
  const base = charge("sam@acme-shop.dev", "Grok Build Pro", "subscription");
  const cannot = "Kiln cannot identify what this Grok Build account charges. Sign in again, then recheck.";

  it("joins a reading about the account to the agent's one card with a charge, which says why", () => {
    const made = cards({ targets: [phase("cursor", "composer-2.5"), phase("cursor", "other", "Phase 2")],
      views: { "cursor:composer-2.5": read(account, [base]), "cursor:other": { ...unread(account, cannot), about: "account" } } });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ id: "cursor:sam@acme-shop.dev:Grok Build Pro", billed: "subscription", unusable: { reason: cannot } });
  });

  it("links Anthropic's usage settings on an Anthropic API credential whose organization Kiln can't identify, and no other provider's (AC-ACCT-05)", () => {
    const why = "Kiln cannot identify the billing organization and contract for this API or cloud credential.";
    const api = summary("claude_code", { route: "metered", provider: "Anthropic API", plan: "Anthropic API" });
    // The case is the one Kiln's own provider terms can't qualify: a reading with no organization has no charge and is unavailable.
    const terms = providerTerms({ summary: api, identity: {}, launchEnv: {} } as never);
    expect(terms.charges).toEqual([]);
    expect(terms.unavailable).toMatch(/cannot identify the billing organization/);
    const [card] = cards({ targets: [], views: { "claude_code:": { ...unread(api, terms.unavailable!), about: "account" } } });
    expect(card).toMatchObject({ title: "Anthropic API", billed: "unknown", unusable: { reason: terms.unavailable }, settingsUrl: "https://platform.claude.com/settings/limits" });
    expect(card).not.toHaveProperty("separate");
    const [other] = cards({ targets: [], views: { "claude_code:": { ...unread({ ...api, provider: "Amazon Bedrock" }, why), about: "account" } } });
    expect(other!.title).toBe("Amazon Bedrock");
    expect(other).not.toHaveProperty("settingsUrl");
  });

  it("puts an agent's readings with no charge on one card when none has a charge, billed unknown", () => {
    const made = cards({ targets: [phase("cursor", "composer-2.5"), phase("cursor", "other", "Phase 2")],
      views: { "cursor:composer-2.5": { ...unread(account, cannot), about: "account" }, "cursor:other": { ...unread(account, cannot), about: "account" } } });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ id: "cursor:", title: "Grok Build account", billed: "unknown", unusable: { reason: cannot } });
    // Cursor CLI's card still says its usage, as Unknown with the reason, never 0% (AC-BILL-04).
    expect(made[0]!.usage).toEqual([{ label: "Usage", percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }]);
  });

  it("gives each such reading a card of its own when the agent has more than one card with a charge", () => {
    const made = cards({ targets: [phase("cursor", "a"), phase("cursor", "b", "Phase 2"), phase("cursor", "c", "Phase 3")],
      views: { "cursor:a": read(account, [base]), "cursor:b": read(summary("cursor", { email: "team@acme-shop.dev" }), [charge("team@acme-shop.dev", "Grok Build Teams", "subscription")]),
        "cursor:c": { ...unread(account, cannot), about: "account" } } });
    expect(made.map(card => card.id)).toEqual(["cursor:sam@acme-shop.dev:Grok Build Pro", "cursor:team@acme-shop.dev:Grok Build Teams", "cursor::c"]);
    expect(made.map(card => card.unusable?.reason)).toEqual([undefined, undefined, cannot]);
  });

  it("puts a reason about one model on no card, and still gives the agent one card with its account and no reason", () => {
    const model = "Grok Build has not established every payer for other.";
    const beside = cards({ targets: [phase("cursor", "composer-2.5"), phase("cursor", "other", "Phase 2")],
      views: { "cursor:composer-2.5": read(account, [base]), "cursor:other": { ...unread(account, model), about: "model" } } });
    expect(beside).toHaveLength(1);
    expect(beside[0]).not.toHaveProperty("unusable");
    expect(JSON.stringify(beside)).not.toContain(model);
    const alone = cards({ targets: [phase("cursor", "other")], views: { "cursor:other": { ...unread(account, model), about: "model" } } });
    expect(alone).toHaveLength(1);
    expect(alone[0]).toMatchObject({ id: "cursor:", title: "Grok Build account", identity: "sam@acme-shop.dev", plan: "Pro", billed: "unknown" });
    expect(alone[0]).not.toHaveProperty("unusable");
    expect(alone[0]).not.toHaveProperty("checking");
    expect(alone[0]!.usage).toEqual([{ label: "Usage", percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }]);
    expect(JSON.stringify(alone)).not.toContain(model);
  });

  it("says it is still checking for a reading in flight, alone or beside a card with a charge", () => {
    const alone = cards({ targets: [phase("cursor", "composer-2.5")], views: { "cursor:composer-2.5": { pending: true } }, pending: true });
    expect(alone).toEqual([{ id: "cursor:", agentId: "cursor", agent: "Grok Build", title: "Grok Build", line: "Checking how Grok Build is billed…", billed: "unknown", checking: true, pending: true }]);
    const beside = cards({ targets: [phase("cursor", "composer-2.5"), phase("cursor", "other", "Phase 2")], views: { "cursor:composer-2.5": read(account, [base]), "cursor:other": { pending: true } } });
    expect(beside).toHaveLength(1);
    expect(beside[0]).toMatchObject({ billed: "subscription", checking: true });
  });
});

describe("a route billed separately (AC-BILL-02)", () => {
  const api = summary("claude_code", { route: "metered", provider: "Anthropic API", orgId: "fixture-api-payer", sources: ["ANTHROPIC_API_KEY"] });
  const paid = (more: Partial<ReviewedCharge> = {}) => charge("fixture-api-payer", "Anthropic API", "paid", more);
  const choice = (standing: Standing, slot = 0) => ({ slot, standing, target: { agentId: "claude_code" as const, model: "claude-fable-5-2" } });

  it("carries the terms, who would use the route and as which choice, and what the tick posts, and is held until accepted", () => {
    const [card] = cards({ targets: [phase("claude_code", "claude-fable-5-2")], views: { "claude_code:": read(api, [paid()], { canApprove: true }) },
      planned: [{ activity: "Phase 1", choices: [choice("used")] }, { activity: "Phase 2", choices: [choice("alternative", 1)] }, { activity: "Phase 3", started: { agentId: "claude_code", model: "claude-fable-5-2" }, choices: [] }] });
    expect(card).toMatchObject({ id: "claude_code:fixture-api-payer:Anthropic API", title: "Anthropic API", identity: "fixture-api-payer", billed: "separate", held: true, settingsUrl: "https://example.invalid/limits" });
    expect(card!.separate).toEqual({ terms: "API inference from the first request. Organization limit unreadable, potentially uncapped.", instructions: "The organization owner can check billing.",
      usedBy: [{ activity: "Phase 1", as: "First choice" }, { activity: "Phase 2", as: "Fallback 1" }, { activity: "Phase 3", as: "the choice it started on" }],
      executionId: "execution-1", readingId: "reading-fixture-api-payer", canAccept: true });
    // The card keeps the reading's own facts and none of the view's controls.
    expect(card!.reading).toMatchObject({ provider: "Anthropic API", sources: ["ANTHROPIC_API_KEY"] });
    for (const key of ["spending", "readingId", "canApprove", "canClear"]) expect(card!.reading).not.toHaveProperty(key);
  });

  it("links Anthropic's usage settings in Details from the route's own terms, warned or not (AC-ACCT-05)", () => {
    const qualified = summary("claude_code", { route: "metered", provider: "Anthropic API", plan: "Anthropic API", orgId: "fixture-api-payer" });
    const [terms] = providerTerms({ summary: qualified, identity: {}, launchEnv: {} } as never).charges;
    expect(terms).toMatchObject({ route: "Anthropic API", settingsUrl: "https://platform.claude.com/settings/limits" });
    const charged = read(qualified, [paid({ settingsUrl: terms!.settingsUrl })], { canApprove: true });
    const [warned] = cards({ targets: [phase("claude_code", "claude-fable-5-2")], views: { "claude_code:": charged }, planned: [{ activity: "Phase 1", choices: [choice("used")] }] });
    expect(warned).toMatchObject({ billed: "separate", separate: expect.any(Object), settingsUrl: "https://platform.claude.com/settings/limits" });
    const [unwarned] = cards({ targets: [], views: { "claude_code:": charged } });
    expect(unwarned).not.toHaveProperty("separate");
    expect(unwarned!.settingsUrl).toBe("https://platform.claude.com/settings/limits");
  });

  it("names no activity whose choice of the route is skipped, or that chose another agent", () => {
    const [card] = cards({ targets: [phase("claude_code", "claude-fable-5-2", "Phase 1", 1), phase("claude_code", "claude-fable-5-2", "Phase 2")], views: { "claude_code:": read(api, [paid()], { canApprove: true }) },
      planned: [{ activity: "Phase 1", choices: [{ slot: 0, standing: "used", target: { agentId: "codex", model: "gpt-5.5" } }, choice("skipped", 1)] }, { activity: "Phase 2", choices: [choice("used")] }] });
    expect(card!.separate!.usedBy).toEqual([{ activity: "Phase 2", as: "First choice" }]);
  });

  it("shows no warning, tick or hold when no activity would use the route and no billing hold names it, saying only how the account is billed (AC-BILL-03)", () => {
    // A skipped choice's reading, and an agent no unfinished activity names, both still read a separately billed route.
    for (const fake of [
      { targets: [phase("claude_code", "claude-fable-5-2", "Phase 1", 1)], planned: [{ activity: "Phase 1", choices: [{ slot: 0, standing: "used" as const, target: { agentId: "codex" as const, model: "gpt-5.5" } }, choice("skipped", 1)] }] },
      { targets: [], planned: [] },
    ]) {
      const [card] = cards({ ...fake, views: { "claude_code:": read(api, [paid()], { canApprove: true }) } });
      expect(card).toMatchObject({ title: "Anthropic API", billed: "separate" });
      expect(card).not.toHaveProperty("separate");
      // Details still links the route's settings (AC-ACCT-05).
      expect(card!.settingsUrl).toBe("https://example.invalid/limits");
      expect(card).not.toHaveProperty("held");
    }
  });

  it("keeps the warning and the tick on a route no activity would use while a billing hold names its agent", () => {
    const [card] = cards({ targets: [], views: { "claude_code:": read(api, [paid()], { canApprove: true }) }, billing: { hold: { observed: { agentId: "claude_code" } } } });
    expect(card).toMatchObject({ held: true, separate: { usedBy: [], canAccept: true } });
  });

  it("says when the route was accepted, and no longer holds", () => {
    const [card] = cards({ targets: [phase("claude_code", "claude-fable-5-2")], views: { "claude_code:": read(api, [paid({ paidId: "decision-1" })]) },
      planned: [{ activity: "Phase 1", choices: [choice("used")] }], billing: { spending: { decisions: [{ id: "decision-1", agentId: "claude_code", acceptedAt: "2026-11-30T18:05:00.000Z" }] } } });
    expect(card!.separate).toMatchObject({ accepted: { at: "2026-11-30T18:05:00.000Z" }, canAccept: false });
    expect(card).not.toHaveProperty("held");
  });

  it("offers the tick only for the reading Kiln holds", () => {
    const stale = cards({ targets: [phase("claude_code", "claude-fable-5-2")], views: { "claude_code:": read(api, [paid()], { canApprove: true, readingId: "another-reading" }) },
      planned: [{ activity: "Phase 1", choices: [choice("used")] }] });
    expect(stale[0]!.separate!.canAccept).toBe(false);
  });

  it("is held when a billing hold names the agent, whatever its route", () => {
    const sub = read(summary("claude_code", { email: "alex@acme-shop.dev" }), [charge("alex@acme-shop.dev", "Claude subscription", "subscription")]);
    const made = cards({ targets: [phase("claude_code", "claude-fable-5-2")], views: { "claude_code:": sub }, billing: { hold: { observed: { agentId: "claude_code" } } } });
    expect(made[0]).toMatchObject({ billed: "subscription", held: true });
  });
});

describe("the billing used at the last launch", () => {
  const sam = summary("cursor", { email: "sam@acme-shop.dev" });
  const team = summary("cursor", { email: "team@acme-shop.dev" });
  const samCharge = charge("sam@acme-shop.dev", "Grok Build Pro", "subscription");
  const teamCharge = charge("team@acme-shop.dev", "Grok Build Teams", "subscription");
  const two = { targets: [phase("cursor", "a"), phase("cursor", "b", "Phase 2")], views: { "cursor:a": read(sam, [samCharge]), "cursor:b": read(team, [teamCharge]) } };

  it("shows on the card its base charge matches", () => {
    const made = cards({ ...two, billing: { lastLaunch: { cursor: { ...team, spending: { charges: [teamCharge], permitted: true } } } } });
    expect(made.map(card => card.lastLaunch?.email)).toEqual([undefined, "team@acme-shop.dev"]);
  });

  it("shows on the agent's first card when no card matches it", () => {
    const made = cards({ ...two, billing: { lastLaunch: { cursor: summary("cursor", { email: "old@acme-shop.dev" }) } } });
    expect(made.map(card => card.lastLaunch?.email)).toEqual(["old@acme-shop.dev", undefined]);
  });
});

describe("Grok Build's usage on its card (AC-BILL-04)", () => {
  const account = summary("cursor", { email: "sam@acme-shop.dev", plan: "Pro" });
  const base = charge("sam@acme-shop.dev", "Grok Build Pro", "subscription");
  const unknown = "Kiln couldn't read the usage that applies to the selected model.";
  const usageOf = (views: Fake["views"], monthly?: Fake["monthly"]) => cards({ targets: Object.keys(views).map((key, index) => phase("cursor", key.slice("cursor:".length), `Phase ${index + 1}`)), views, ...(monthly ? { monthly } : {}) })[0]!.usage;

  it("has one line for Grok Build's limit, with the percentage and the time it was read, however old", () => {
    const old = "2026-01-02T03:04:05.000Z";
    expect(usageOf({ "cursor:composer-2.5[fast=false]": read(account, [base]), "cursor:composer-2.5[fast=true]": read(account, [base]) }, { percent: 37, observedAt: old }))
      .toEqual([{ label: "Grok Build models", percent: 37, readAt: old }]);
  });

  it("adds an unknown Other models line, never 0%, beside it for another provider's model", () => {
    expect(usageOf({ "cursor:composer-2.5[fast=false]": read(account, [base]), "cursor:claude-opus-4-8[reasoning_effort=high]": read(account, [base]) }, { percent: 37, observedAt: at }))
      .toEqual([{ label: "Grok Build models", percent: 37, readAt: at }, { label: "Other models", percent: null, unread: unknown }]);
  });

  it("has one unknown line, never 0%, when the limit wasn't read", () => {
    expect(usageOf({ "cursor:composer-2.5": read(account, [base]), "cursor:claude-opus-4-8": read(account, [base]) })).toEqual([{ label: "Usage", percent: null, unread: unknown }]);
  });

  it("gives the other agents' cards no usage lines", () => {
    const [card] = cards({ targets: [phase("codex", "gpt-5.5")], views: { "codex:": read(summary("codex", { email: "alex@acme-shop.dev" }), [charge("alex@acme-shop.dev", "ChatGPT Plus", "subscription")]) } });
    expect(card).not.toHaveProperty("usage");
  });
});

// The one reading Start's refusal and the snapshot's `settings.models.spendingHold` both use. Its rule is the one Start
// had before the cards (what Start requires is unchanged); the engine's own readings reach it in the integration tests
// named at the top, and the cases here are the ones those can't easily stage.
describe("what holds Start (AC-BILL-01)", () => {
  const api = summary("claude_code", { route: "metered", provider: "Anthropic API", orgId: "fixture-api-payer" });
  const cursorAccount = summary("cursor", { email: "sam@acme-shop.dev", plan: "Pro" });
  const usable = read(summary("codex", { email: "alex@acme-shop.dev" }), [charge("alex@acme-shop.dev", "ChatGPT Plus", "subscription")]);
  const unaccepted: Partial<BillingView> = { canLaunch: false, next: { ...api, spending: { charges: [charge("fixture-api-payer", "Anthropic API", "paid")], permitted: false }, readingId: "reading-1", canApprove: true, canClear: false } };
  const views: Fake["views"] = { "codex:": usable, "claude_code:": unaccepted,
    "cursor:account": { ...unread(cursorAccount, "This managed Grok Build route has not been qualified."), about: "account" },
    "cursor:model": { ...unread(cursorAccount, "Grok Build has not established every payer for model."), about: "model" },
    "cursor:pending": { pending: true }, "cursor:fine": read(cursorAccount, [charge("sam@acme-shop.dev", "Grok Build Pro", "subscription")]) };
  const fake = () => {
    const engine = { billingTarget: Engine.prototype.billingTarget, choiceBilling: (Engine.prototype as unknown as { choiceBilling: unknown }).choiceBilling,
      billing: { forTarget: (target: { agentId: AgentId; model: string }): BillingView => ({ executionId: "execution-1", pending: false, canLaunch: false, ...views[`${target.agentId}:${target.model}`] }),
        reasonAbout: (target: { agentId: AgentId; model: string }) => views[`${target.agentId}:${target.model}`]?.about } };
    return engine as unknown as Engine;
  };
  const hold = (targets: Target[]) => Engine.prototype.spendingHold.call(fake(), targets);
  const all = (targets: Target[], said?: string[]) => spendingHoldsOf(fake(), targets, said);
  const choice = (agentId: AgentId, model: string, slot: number, more: Partial<Target> = {}): Target => ({ agentId, model, activity: "Phase 1", required: false, slot, ...more });

  it("holds nothing when every required choice can launch, whatever a choice that isn't required needs", () => {
    expect(hold([choice("codex", "gpt", 0, { required: true }), choice("claude_code", "fable", 1)])).toBeUndefined();
  });

  it("holds when any required choice can't launch, though another can", () => {
    expect(hold([choice("codex", "gpt", 0, { required: true }), choice("claude_code", "fable", 1, { required: true })])).toBe("Billing holds Phase 1. Allow separate charges in the Anthropic API card.");
  });

  it("with no choice required, holds only when none can launch", () => {
    expect(hold([choice("claude_code", "fable", 0), choice("codex", "gpt", 1)])).toBeUndefined();
    expect(hold([choice("claude_code", "fable", 0), choice("cursor", "account", 1)])).toBe("Billing holds Phase 1. Allow separate charges in the Anthropic API card. Read why Kiln can't use the account in the Grok Build account card.");
  });

  it("gives a reason about one model itself, with the choice it is about, and names each card once", () => {
    expect(hold([choice("cursor", "model", 0, { required: true }), choice("cursor", "account", 1, { required: true }), choice("cursor", "account", 2, { required: true })]))
      .toBe("Billing holds Phase 1. First choice on Grok Build: Grok Build has not established every payer for model. Read why Kiln can't use the account in the Grok Build account card.");
  });

  it("lists what settles each held activity once, and leaves out a choice skipped for a reason already said (Kiln Follow Your Run UI AC-START-07)", () => {
    const skipped = "Codex is not on PATH.";
    const targets = [choice("claude_code", "fable", 0, { required: true }), choice("claude_code", "fable", 0, { required: true, activity: "Phase 2" }),
      choice("codex", "gpt", 0, { required: true, activity: "Phase 3", skipped }), choice("cursor", "account", 0, { required: true, activity: "the test audit" }),
      choice("codex", "gpt", 0, { activity: "Phase 4", skipped }), choice("claude_code", "fable", 1, { activity: "Phase 4", skipped: "Claude Code isn't ready." })];
    const charges = "Billing holds Phase 1. Allow separate charges in the Anthropic API card.";
    const account = "Billing holds the test audit. Read why Kiln can't use the account in the Grok Build account card.";
    expect(all(targets)).toEqual([charges, `Phase 3: ${skipped}`, account]);
    expect(all(targets, [`Codex isn't ready: ${skipped} Needed by Phase 3.`])).toEqual([charges, account]);
    // Where no choice can run, the charges the person can allow are said beside why the other is skipped, whichever comes first.
    const both = [choice("claude_code", "fable", 0, { activity: "Phase 5" }), choice("codex", "gpt", 1, { activity: "Phase 5", skipped })];
    for (const order of [both, [...both].reverse()]) expect(all(order).sort()).toEqual(["Billing holds Phase 5. Allow separate charges in the Anthropic API card.", `Phase 5: ${skipped}`]);
  });

  it("says Kiln is still checking when a needed reading isn't in yet", () => {
    expect(hold([choice("cursor", "pending", 0, { required: true })])).toBe("Billing holds Phase 1. Kiln is still checking how Grok Build is billed.");
  });

  it("gives the skip reasons, worded as before, when a choice whose billing could launch is skipped", () => {
    expect(hold([choice("codex", "gpt", 0, { required: true, skipped: "Codex's usage couldn't be read." })])).toBe("Phase 1: Codex's usage couldn't be read.");
    expect(hold([choice("codex", "gpt", 0, { skipped: "Codex's usage couldn't be read." }), choice("cursor", "fine", 1, { skipped: "Grok Build is at 97% of its limit." })]))
      .toBe("Phase 1: Codex's usage couldn't be read. Grok Build is at 97% of its limit.");
  });

  it("reports the first activity it holds, in plan order", () => {
    expect(hold([choice("codex", "gpt", 0, { required: true }), choice("claude_code", "fable", 0, { required: true, activity: "Phase 2" }), choice("cursor", "pending", 0, { required: true, activity: "Phase 3" })]))
      .toBe("Billing holds Phase 2. Allow separate charges in the Anthropic API card.");
  });
});

// What a held launch, a billing hold and a terminal command say to do when the reading gives no reason of its own: the
// account's card and what to do there, never a review of spending (AC-BILL-01).
describe("what to do about a launch billing holds (AC-BILL-01)", () => {
  const remedy = (next: BillingSummary | undefined, tail: string) => Engine.prototype.billingRemedy.call(undefined as unknown as Engine, next, tail);
  const api = summary("claude_code", { route: "metered", provider: "Anthropic API", orgId: "fixture-api-payer" });
  const withCharge = (next: BillingSummary, one: ReviewedCharge): BillingSummary => ({ ...next, spending: { charges: [one], permitted: false } });

  it("names the card where separate charges are allowed, for each place it is said", () => {
    const unaccepted = withCharge(api, charge("fixture-api-payer", "Anthropic API", "paid"));
    expect(remedy(unaccepted, "first")).toBe("Allow separate charges in the Anthropic API card first.");
    expect(remedy(unaccepted, "before continuing")).toBe("Allow separate charges in the Anthropic API card before continuing.");
    expect(remedy(unaccepted, "before resuming")).toBe("Allow separate charges in the Anthropic API card before resuming.");
    expect(remedy(unaccepted, "before opening a terminal session")).toBe("Allow separate charges in the Anthropic API card before opening a terminal session.");
  });

  it("points at the card for anything else, and at the account's card when nothing was read", () => {
    expect(remedy(withCharge(api, charge("fixture-api-payer", "Anthropic API", "paid", { paidId: "decision-1" })), "before resuming")).toBe("Check the Anthropic API card before resuming.");
    expect(remedy(withCharge(summary("cursor", { email: "sam@acme-shop.dev" }), charge("sam@acme-shop.dev", "Grok Build Pro", "subscription")), "before continuing")).toBe("Check the Grok Build account card before continuing.");
    expect(remedy(undefined, "before continuing")).toBe("Press Refresh in the Accounts card before continuing.");
  });
});

// The engine's own rule for what an activity's row says of each choice whose billing Kiln can't use (AC-BILL-06): a
// reason about one model is given on the row itself; a reason about the account sends the person to that account's card.
describe("each choice's standing on an activity's row (AC-BILL-06)", () => {
  const cursorAccount = summary("cursor", { email: "sam@acme-shop.dev", plan: "Pro" });
  const views: Fake["views"] = {
    "cursor:model": { ...unread(cursorAccount, "Grok Build has not established every payer for model."), about: "model" },
    "cursor:account": { ...unread(cursorAccount, "This managed Grok Build route has not been qualified."), about: "account" },
    "codex:": read(summary("codex", { email: "alex@acme-shop.dev" }), [charge("alex@acme-shop.dev", "ChatGPT Plus", "subscription")]),
  };
  const candidate = (agentId: AgentId, model: string, slot: number) => ({ agentId, model, modelName: model, slot, usage: { agentId, model, account: undefined } });
  const standings = (choices: ReturnType<typeof candidate>[]) => {
    const engine = { billingTarget: Engine.prototype.billingTarget, choiceBilling: (Engine.prototype as unknown as { choiceBilling: unknown }).choiceBilling,
      fallbackReadyProblem: () => undefined,
      billing: { forTarget: (target: { agentId: AgentId; model: string }): BillingView => ({ executionId: "execution-1", pending: false, canLaunch: false, ...views[`${target.agentId}:${target.model}`] }),
        reasonAbout: (target: { agentId: AgentId; model: string }) => views[`${target.agentId}:${target.model}`]?.about } };
    const [primary, ...alternatives] = choices;
    const route = { key: "phase:1", row: "Phase 1", kind: undefined, plan: { policy: "never", threshold: 90, first: {}, alternatives: alternatives.map(() => ({})) }, primary, alternatives };
    const standingsOf = (Engine.prototype as unknown as { standings: (this: unknown, r: unknown) => { slot: number; standing: Standing; why?: string }[] }).standings;
    return standingsOf.call(engine, route).map(one => ({ slot: one.slot, standing: one.standing, why: one.why }));
  };

  it("gives a model's own reason on the row, and sends an account's reason to its card without stating it", () => {
    expect(standings([candidate("cursor", "model", 0), candidate("cursor", "account", 1), candidate("codex", "gpt", 2)])).toEqual([
      { slot: 0, standing: "skipped", why: "Grok Build has not established every payer for model." },
      { slot: 1, standing: "skipped", why: "Kiln can't use this account. The Grok Build account card says why." },
      { slot: 2, standing: "alternative", why: "used if the choices before it can't be used" },
    ]);
  });
});
