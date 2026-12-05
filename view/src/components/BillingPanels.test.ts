// Kiln Home Status and Navigation AC-BILL-01 to AC-BILL-04 and AC-BILL-06, as the cards render:
// one card for each account, the separate-charges warning with its terms, who would use the
// route and the acceptance in the card of the account that pays, Cursor CLI's usage with the time
// it was read, and an account Kiln can't use saying why. The snapshot puts the cards together
// (`src/engine/billing-cards.test.ts`); these read what the page shows of them.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BillingPanels from "./BillingPanels.svelte";
import type { BillingCard } from "../../../src/billing/cards.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";

const at = "2026-11-30T18:00:00.000Z";
const reading = { agentId: "claude_code" as const, route: "subscription" as const, approved: false, observedAt: at, sources: [], diagnostics: [], email: "alex@acme-shop.dev" };
const subscription: BillingCard = { id: "claude_code:alex@acme-shop.dev:Claude subscription", agentId: "claude_code", agent: "Claude Code", title: "Claude subscription", identity: "alex@acme-shop.dev",
  billed: "subscription", line: "Billing follows your Claude account settings.", reading, pending: false };
const separate = (accepted?: string): BillingCard => ({ id: "claude_code:fixture-api-payer:Anthropic API", agentId: "claude_code", agent: "Claude Code", title: "Anthropic API", identity: "fixture-api-payer",
  billed: "separate", line: "Charged separately from Claude subscription usage. Anthropic billing settings apply.", settingsUrl: "https://platform.claude.com/settings/limits",
  reading: { ...reading, route: "metered", provider: "Anthropic API", email: undefined, sources: ["ANTHROPIC_API_KEY"] }, pending: false, ...(accepted ? {} : { held: true as const }),
  separate: { terms: "API inference, including delegated work, from the first request. Organization limit unreadable, potentially uncapped.", instructions: "The organization owner can check Anthropic Console billing.",
    usedBy: [{ activity: "Phase 1", as: "First choice" }, { activity: "Phase 2", as: "First choice" }, { activity: "the delivery audit", as: "Fallback 1" }],
    executionId: "execution-1", readingId: "reading-1", canAccept: !accepted, ...(accepted ? { accepted: { at: accepted } } : {}) } });
const cursor = (usage: BillingCard["usage"], change: Partial<BillingCard> = {}): BillingCard => ({ id: "cursor:sam@acme-shop.dev:Cursor Pro", agentId: "cursor", agent: "Cursor CLI", title: "Cursor account", identity: "sam@acme-shop.dev", plan: "Pro",
  billed: "subscription", line: "Billing follows your Cursor account settings.", settingsUrl: "https://cursor.com/dashboard?tab=spending",
  reading: { agentId: "cursor", route: "subscription", approved: false, observedAt: at, sources: [], diagnostics: [], email: "sam@acme-shop.dev", plan: "Pro" }, pending: false, ...(usage ? { usage } : {}), ...change });
const snapshot = (cards: BillingCard[], state = "not_started"): Snapshot => ({ feature: { state }, agents: [], billingCards: cards }) as unknown as Snapshot;
const html = (cards: BillingCard[], state?: string) => render(BillingPanels, { props: { snapshot: snapshot(cards, state) } }).body.replace(/<!--[\s\S]*?-->/g, "");
const words = (body: string) => body.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ");
const card = (body: string, id: string) => new RegExp(`<section[^>]*data-billing-card="${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[\\s\\S]*?</section>`).exec(body)?.[0] ?? "";

describe("the card of an account billed separately (AC-BILL-02)", () => {
  it("carries the warning, the charge terms, the activities that would use the route and the acceptance", () => {
    const body = html([subscription, separate()]);
    const paying = words(card(body, separate().id));
    expect(paying).toContain("Anthropic API fixture-api-payer");
    expect(paying).toContain("Charged separately from your subscription");
    expect(paying).toContain("API inference, including delegated work, from the first request. Organization limit unreadable, potentially uncapped.");
    expect(paying).toContain("Used by: Phase 1 and Phase 2, as First choice; the delivery audit, as Fallback 1.");
    expect(paying).toContain("The organization owner can check Anthropic Console billing.");
    expect(paying).toContain("Allow separate charges for this run.");
    expect(card(body, separate().id)).toMatch(/<input type="checkbox"(?![^>]*\schecked)(?![^>]*\sdisabled)[^>]*>/);
    // The warning is in the paying account's card only: the subscription's card beside it says how it is billed and no more.
    const other = words(card(body, subscription.id));
    expect(other).toContain("Claude subscription alex@acme-shop.dev");
    expect(other).toContain("Billing follows your Claude account settings.");
    expect(other).not.toMatch(/Charged separately|Allow separate charges|Used by/);
    expect(body.match(/data-separate-charges/g)).toHaveLength(1);
  });

  it("says an accepted route holds for this run, ticked, with no way to withdraw it", () => {
    const body = card(html([separate("2026-11-30T18:05:00.000Z")]), separate().id);
    expect(words(body)).toContain("Accepted for this run.");
    expect(words(body)).not.toContain("Allow separate charges for this run.");
    expect(body).toMatch(/<input type="checkbox"[^>]*checked[^>]*disabled|<input type="checkbox"[^>]*disabled[^>]*checked/);
    expect(words(body)).not.toMatch(/withdraw|revoke|clear/i);
  });

  it("offers no tick while the reading it would accept is not the one Kiln holds", () => {
    const stale = separate(); stale.separate!.canAccept = false;
    expect(card(html([stale]), stale.id)).toMatch(/<input type="checkbox"[^>]*\sdisabled[^>]*>/);
  });
});

describe("the spending card is gone (AC-BILL-01, AC-BILL-03)", () => {
  it("shows no card headed Spending for this execution and no Recheck spending button, with or without a separate route", () => {
    for (const cards of [[subscription], [subscription, separate()], [separate("2026-11-30T18:05:00.000Z"), cursor(undefined)]]) {
      const body = html(cards);
      expect(body).not.toContain("Spending review");
      expect(words(body)).not.toMatch(/Spending for this execution|Recheck spending|review spending/i);
      expect(body.match(/<section /g)).toHaveLength(cards.length);
    }
  });

  it("shows no separate-charges warning, tick or spending list when every account is on a subscription", () => {
    const body = html([subscription, cursor([{ label: "Cursor Models", percent: 12, readAt: at }])]);
    expect(body).not.toContain("data-separate-charges");
    expect(body).not.toContain('type="checkbox"');
    expect(words(body)).not.toMatch(/Charged separately|separate charges|Used by|Alternative|Skipped|Required/);
    // Each card still says how its account is billed, as today.
    expect(words(body)).toContain("Billing follows your Claude account settings.");
    expect(words(body)).toContain("Billing follows your Cursor account settings.");
  });
});

// Also what Kiln Cursor CLI and Ordered Fallbacks AC-USAGE-02 asks of the account view: unknown told apart from 0%, and the
// meter with its observation time when known. The usage lines these replace were on the account panels.
describe("the Cursor CLI account card (AC-BILL-04)", () => {
  it("names the signed-in account and plan, says how it is billed, and shows each usage reading with the time it was read", () => {
    const body = card(html([cursor([{ label: "Cursor Models", percent: 0, readAt: at }, { label: "Other Models", percent: 37, readAt: at }])]), cursor(undefined).id);
    expect(body).toContain('aria-label="Cursor billing"');
    const text = words(body);
    expect(text).toContain("Cursor account sam@acme-shop.dev Plan: Pro Billing follows your Cursor account settings.");
    expect(text).toContain("Cursor Models 0%");
    expect(text).toContain("Other Models 37%");
    expect(body.match(new RegExp(`<time datetime="${at}"`, "g"))).toHaveLength(2);
    expect(body).toMatch(/role="meter" aria-label="Cursor Models used"[^>]*aria-valuenow="0"/);
  });

  it("says a reading Kiln couldn't get is unknown, never 0%, with no meter and no time", () => {
    const body = card(html([cursor([{ label: "Cursor Models", percent: 0, readAt: at }, { label: "Other Models", percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }])]), cursor(undefined).id);
    const unread = /<div class="limit[^"]*" data-usage="Other Models">[\s\S]*$/.exec(body)![0];
    expect(words(unread)).toContain("Other Models Unknown Kiln couldn't read the usage that applies to the selected model.");
    expect(unread).not.toMatch(/0%|role="meter"|<time /);
    expect(body.match(/role="meter"/g)).toHaveLength(1);
    // With no pool read at all, the card has one unknown line.
    const none = card(html([cursor([{ label: "Usage", percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }])]), cursor(undefined).id);
    expect(words(none)).toContain("Usage Unknown Kiln couldn't read the usage that applies to the selected model.");
    expect(none).not.toMatch(/\d%|role="meter"|<time /);
  });

  it("shows the billing used at its last launch once it has run, as the others do", () => {
    const launched = cursor(undefined, { lastLaunch: { agentId: "cursor", route: "subscription", approved: false, observedAt: at, sources: [], diagnostics: [], email: "sam@acme-shop.dev", plan: "Pro" } });
    const before = words(html([launched]));
    expect(before).toContain("Billing for the next run");
    expect(before).not.toContain("Billing used to launch this session");
    const after = words(html([launched], "implementing"));
    expect(after).toContain("Billing used to launch this session Cursor account sam@acme-shop.dev Plan: Pro Billing follows your Cursor account settings.");
  });
});

describe("an account Kiln can't use (AC-BILL-06)", () => {
  it("says why in its card, and that it is still checking while it is", () => {
    const unusable: BillingCard = { ...cursor(undefined), billed: "unknown", held: true, unusable: { reason: "Kiln cannot identify what this Cursor account charges. Sign in again with cursor-agent login, then recheck." } };
    const body = card(html([unusable]), unusable.id);
    expect(words(body)).toContain("Kiln cannot identify what this Cursor account charges. Sign in again with cursor-agent login, then recheck.");
    expect(body).toContain("data-unusable");
    expect(body).not.toContain("data-separate-charges");
    const checking: BillingCard = { id: "cursor:", agentId: "cursor", agent: "Cursor CLI", title: "Cursor CLI", billed: "unknown", line: "Checking how Cursor CLI is billed…", checking: true, pending: true };
    expect(words(html([checking]))).toContain("Checking Cursor information…");
  });
});
