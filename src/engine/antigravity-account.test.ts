// Antigravity CLI's entry on the Accounts card, from its reading to what the card shows (Kiln
// Antigravity CLI AC-LIMIT-01, AC-BILL-03, AC-READY-01): its four limits, Not reported for one
// Antigravity leaves out, no limits for an account charged separately, how the account pays, and
// what to run when it isn't signed in.
import { describe, expect, it } from "vitest";
import { antigravityAccountOf, attemptOutcome, type AccountAttempt, type AgentAccount } from "../agents/metadata.js";
import type { AntigravityReading } from "../agents/antigravity.js";
import { ANTIGRAVITY_NOT_SIGNED_IN, ANTIGRAVITY_SIGN_IN_REMEDY } from "../agents/antigravity-models.js";
import { accountsText } from "../control/accounts-text.js";
import { accountReadingOf } from "./account-readings.js";
import { ANTIGRAVITY_PLAN_UNKNOWN, ANTIGRAVITY_SIGN_IN_UNKNOWN, antigravityBillingLine, buildAccounts, type AccountsContext } from "./accounts.js";

const AT = "2026-12-17T16:30:00.000Z";
const THRESHOLDS = { claude_code: 95, codex: 95, cursor: 95, antigravity: 95 };
const limit = (id: string, kind: string, label: string, group: "gemini" | "claude_gpt", percent?: number, resetsAt?: string) =>
  ({ id, kind, label, group, models: group === "gemini" ? ["gemini-neon", "gemini-4-neon"] : ["claude-opus", "claude-opus-5-5"], ...(percent === undefined ? {} : { percent }), ...(resetsAt ? { resetsAt } : {}) });
const PLAN: AntigravityReading = {
  at: AT, startedAt: AT, installed: true, version: "1.5.32", email: "sam@example.com", authMethod: "consumer", plan: "Google AI Pro", tier: "g1-pro-tier", accountKind: "personal",
  config: { aiCredits: "off", toolPermission: "request-review" },
  // The Claude and GPT 5-hour limit is left out of the report.
  limits: [limit("gemini-5h", "antigravity_gemini_5h", "5-hour · Gemini", "gemini", 70.6, "2026-12-17T18:00:00Z"), limit("gemini-weekly", "antigravity_gemini_weekly", "Weekly · Gemini", "gemini", 38, "2026-12-21T00:00:00Z"),
    limit("3p-weekly", "antigravity_claude_gpt_weekly", "Weekly · Claude and GPT", "claude_gpt", 12)],
};
/** The reading with some facts changed; one set to undefined is one the reading doesn't have. */
function plan(change: { [K in keyof AntigravityReading]?: AntigravityReading[K] | undefined }): AntigravityReading {
  const reading: Record<string, unknown> = { ...PLAN, ...change };
  for (const key of Object.keys(reading)) if (reading[key] === undefined) delete reading[key];
  return reading as unknown as AntigravityReading;
}
const attempt = (account: AgentAccount): AccountAttempt => {
  const outcome = attemptOutcome("antigravity", account);
  return { account, at: AT, outcome, ...(outcome === "read" ? { lastGood: { at: AT, account } } : {}) };
};
function entry(reading: AntigravityReading, change: Partial<AccountsContext> = {}) {
  const shown = accountReadingOf("antigravity", attempt(antigravityAccountOf(reading)), { needed: false, reading: false });
  const context: AccountsContext = { readings: [shown], installed: ["antigravity"], needed: [], named: [], problems: {}, models: {}, policy: "threshold", thresholds: THRESHOLDS, paused: false, refreshing: false, ...change };
  return buildAccounts(context, []).entries.find(one => one.agentId === "antigravity")!;
}

describe("Antigravity CLI's entry (AC-LIMIT-01)", () => {
  it("shows its four limits in order, each read with its whole percent and reset, and Not reported for one Antigravity leaves out", () => {
    const shown = entry(PLAN);
    expect(shown).toMatchObject({ agent: "Antigravity CLI", identity: "sam@example.com", plan: "Google AI Pro", usage: "read", threshold: 95 });
    expect(shown.limits.map(one => [one.label, one.state, one.percent, one.resetsAt])).toEqual([
      ["5-hour · Gemini", "read", 70, "2026-12-17T18:00:00Z"],
      ["Weekly · Gemini", "read", 38, "2026-12-21T00:00:00Z"],
      ["5-hour · Claude and GPT", "not_reported", undefined, undefined],
      ["Weekly · Claude and GPT", "read", 12, undefined],
    ]);
  });

  it("reads every limit Unknown when the usage report can't be read, never guessed", () => {
    const shown = entry(plan({ limits: undefined, usageProblem: "Kiln couldn't read Antigravity CLI's usage report. Press Refresh in the Accounts card." }));
    expect(shown.limits.map(one => one.state)).toEqual(["unknown", "unknown", "unknown", "unknown"]);
    expect(shown.limits.some(one => one.percent !== undefined)).toBe(false);
  });

  it("shows no limits for an account charged separately, and who bills it", () => {
    const shown = entry(plan({ accountKind: "api_key", authMethod: "gemini-api-key", email: undefined, plan: undefined, tier: undefined, limits: undefined }));
    expect(shown).toMatchObject({ usage: "separate", limits: [], identity: "Gemini API key", billingLine: "Gemini API. Billed for each request." });
  });

  it("shows who is signed in and the plan as unknown when Kiln can't read them, never guessed", () => {
    const shown = entry(plan({ email: undefined, plan: undefined, tier: undefined, accountKind: "unidentified", config: undefined }));
    expect(shown.identity).toBe(ANTIGRAVITY_SIGN_IN_UNKNOWN);
    // The entry itself says the plan is unknown: Model defaults' form has no billing line to say it.
    expect(shown.plan).toBe(ANTIGRAVITY_PLAN_UNKNOWN);
    expect(shown.billingLine).toBe("Plan unknown. Kiln couldn't read whether AI credits are on.");
    // A plan Kiln did read is shown as read, and an account with no attempt yet claims nothing.
    expect(entry(plan({ email: undefined })).plan).toBe("Google AI Pro");
    const unread = accountReadingOf("antigravity", undefined, { needed: false, reading: false });
    expect(buildAccounts({ readings: [unread], installed: ["antigravity"], needed: [], named: [], problems: {}, models: {}, policy: "threshold", thresholds: THRESHOLDS, paused: false, refreshing: false }, []).entries.find(one => one.agentId === "antigravity")).not.toHaveProperty("plan");
  });

  it("reads every limit Unknown, with no percent, after a failed reading, and keeps who is signed in and the plan (Accounts and Usage AC-READ-02)", () => {
    const good = antigravityAccountOf(PLAN);
    const failed = antigravityAccountOf({ at: "2026-12-17T16:35:00.000Z", startedAt: AT, installed: true, version: "1.5.32", failed: true, problem: "Kiln couldn't read Antigravity CLI's model list. Press Refresh in the Accounts card." });
    const reading = accountReadingOf("antigravity", { account: failed, at: "2026-12-17T16:35:00.000Z", outcome: attemptOutcome("antigravity", failed), lastGood: { at: AT, account: good } }, { needed: false, reading: false });
    expect(reading).toMatchObject({ status: "failed", email: "sam@example.com", plan: "Google AI Pro", failed: { at: "2026-12-17T16:35:00.000Z", lastGoodAt: AT } });
    // The last good reading's limits name the rows, never their percentages: the reported 5-hour Gemini limit was at 70.6%.
    expect(reading.limits.map(one => [one.label, one.state, one.percent])).toEqual([
      ["5-hour · Gemini", "unknown", undefined], ["Weekly · Gemini", "unknown", undefined], ["5-hour · Claude and GPT", "unknown", undefined], ["Weekly · Claude and GPT", "unknown", undefined],
    ]);
    const shown = buildAccounts({ readings: [reading], installed: ["antigravity"], needed: [], named: [], problems: {}, models: {}, policy: "threshold", thresholds: THRESHOLDS, paused: false, refreshing: false }, []).entries.find(one => one.agentId === "antigravity")!;
    expect(shown.limits.map(one => [one.state, one.percent])).toEqual([["unknown", undefined], ["unknown", undefined], ["unknown", undefined], ["unknown", undefined]]);
    expect(shown).toMatchObject({ usage: "unknown", identity: "sam@example.com", plan: "Google AI Pro" });
    expect(shown).not.toHaveProperty("headline");
    expect(shown).not.toHaveProperty("threshold");
  });

  it("names who bills an account charged separately even when it holds a billing card", () => {
    const card = { id: "antigravity:", agentId: "antigravity", billed: "separate", identity: "Account identity unavailable", title: "Antigravity CLI account", line: "" } as unknown as Parameters<typeof buildAccounts>[1][number];
    const reading = accountReadingOf("antigravity", attempt(antigravityAccountOf(plan({ accountKind: "api_key", authMethod: "gemini-api-key", email: undefined, plan: undefined, tier: undefined, limits: undefined }))), { needed: true, reading: false });
    const shown = buildAccounts({ readings: [reading], installed: ["antigravity"], needed: ["antigravity"], named: [], problems: {}, models: {}, policy: "threshold", thresholds: THRESHOLDS, paused: false, refreshing: false }, [card]).entries.find(one => one.agentId === "antigravity")!;
    expect(shown).toMatchObject({ identity: "Gemini API key", plan: "Gemini API key" });
  });

  it("says which command to run when it isn't signed in (AC-READY-01)", () => {
    const signedOut: AntigravityReading = { at: AT, startedAt: AT, installed: true, version: "1.5.32", signedOut: true };
    const shown = entry(signedOut);
    expect(shown).toMatchObject({ usage: "none", limits: [], noAccount: { reason: "signed_out", remedy: ANTIGRAVITY_SIGN_IN_REMEDY } });
    // The entry's one line puts "Not signed in." before the remedy, as for every agent, so it reads as AC-READY-01's sentence, once.
    expect(`Not signed in. ${shown.noAccount!.remedy}`).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
    // `kiln account` prints the same line.
    expect(accountsText([{ agent_name: "Antigravity CLI", tag: "not_used", slot: null, no_account: shown.noAccount, limits: [], usage: "none" }])).toBe(`Accounts\nAntigravity CLI · Not used by this run\n  ${ANTIGRAVITY_NOT_SIGNED_IN}`);
    expect(entry(signedOut, { needed: ["antigravity"], named: [], problems: { antigravity: ANTIGRAVITY_NOT_SIGNED_IN } }).problem).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
  });

  it("says how to install it when it isn't installed", () => {
    const shown = buildAccounts({ readings: [], installed: [], needed: [], named: [], problems: {}, models: {}, policy: "never", paused: false, refreshing: false }, []).entries.find(one => one.agentId === "antigravity")!;
    expect(shown.noAccount).toEqual({ reason: "not_installed", remedy: expect.stringContaining("Install Antigravity CLI 1.5.32 or newer, sign in with agy login") });
  });
});

describe("what happens next counts only the chosen model's pair of limits (AC-LIMIT-02)", () => {
  const GEMINI = { agentId: "antigravity" as const, model: "gemini-neon" };
  const CLAUDE = { agentId: "claude_code" as const, model: "opus" };
  /** Antigravity CLI leads, running `model`, with Claude Code as Fallback 1; the next phase starts on `now`, and on Claude Code once a limit is past. */
  const leading = (reading: AntigravityReading, model: string, now: "antigravity" | "claude_code" = "antigravity") => entry(reading, {
    needed: ["antigravity", "claude_code"],
    subject: { name: "phase 3", inUse: true, agentId: "antigravity", model, positions: [{ agentId: "antigravity", slot: 0 }, { agentId: "claude_code", slot: 1 }] },
    next: { name: "phase 4", choices: [{ ...GEMINI, model, ...(now === "claude_code" ? { usedUp: true as const } : {}) }, CLAUDE], preview: adjust => adjust?.past || !adjust && now === "claude_code" ? CLAUDE : { ...GEMINI, model } },
  });
  const reading = (gemini5h: number, geminiWeekly: number, other: number) => plan({ limits: [
    limit("gemini-5h", "antigravity_gemini_5h", "5-hour · Gemini", "gemini", gemini5h, "2026-12-17T18:00:00Z"), limit("gemini-weekly", "antigravity_gemini_weekly", "Weekly · Gemini", "gemini", geminiWeekly, "2026-12-21T00:00:00Z"),
    limit("3p-5h", "antigravity_claude_gpt_5h", "5-hour · Claude and GPT", "claude_gpt", other), limit("3p-weekly", "antigravity_claude_gpt_weekly", "Weekly · Claude and GPT", "claude_gpt", other)] });

  it("says nothing of a used-up Claude and GPT pair to a Gemini model, and names the Gemini limit past the threshold", () => {
    // Both Claude and GPT limits at 100%, Gemini at 40% and 38%: a Gemini Neon phase stays here and the line names no limit.
    const gemini = leading(reading(40, 38, 100), "gemini-neon");
    expect(gemini.closeness).toBeUndefined();
    // The other pair keeps its own marks.
    expect(gemini.limits.map(one => [one.label, one.past ?? false])).toEqual([["5-hour · Gemini", false], ["Weekly · Gemini", false], ["5-hour · Claude and GPT", true], ["Weekly · Claude and GPT", true]]);
    // The reverse: 5-hour · Gemini at 97% is past Antigravity CLI's threshold of 95, so the next phase goes to Claude Code.
    expect(leading(reading(97, 38, 0), "gemini-neon", "claude_code").closeness).toEqual({ state: "past", mark: 95, percent: 97, fallback: true, limit: "5-hour · Gemini", activity: "phase 4", to: { agentId: "claude_code", agent: "Claude Code" } });
  });

  it("reads the Claude and GPT pair for a Claude model on Antigravity CLI, never the Gemini pair", () => {
    expect(leading(reading(100, 100, 40), "claude-opus").closeness).toBeUndefined();
    expect(leading(reading(10, 10, 96), "claude-opus", "claude_code").closeness).toEqual({ state: "past", mark: 95, percent: 96, fallback: true, limit: "5-hour · Claude and GPT", activity: "phase 4", to: { agentId: "claude_code", agent: "Claude Code" } });
  });
});

describe("how the account pays (AC-BILL-03)", () => {
  it("names the plan, then whether AI credits are on, off or unknown, never off for a setting Kiln couldn't read", () => {
    expect(entry(PLAN).billingLine).toBe("Google AI Pro plan. AI credits are off.");
    expect(entry(plan({ config: { aiCredits: "on" } })).billingLine).toBe("Google AI Pro plan. AI credits are on.");
    expect(entry(plan({ config: { aiCredits: "unknown" } })).billingLine).toBe("Google AI Pro plan. Kiln couldn't read whether AI credits are on.");
    expect(entry(plan({ config: undefined })).billingLine).toBe("Google AI Pro plan. Kiln couldn't read whether AI credits are on.");
    // The Ultra plan, as Google AI Ultra reported it (tier g1-ultra-lite-tier), can use AI credits too.
    expect(entry(plan({ plan: "Google AI Ultra", tier: "g1-ultra-lite-tier", config: { aiCredits: "on" } })).billingLine).toBe("Google AI Ultra plan. AI credits are on.");
    expect(entry(plan({ plan: "Google AI Ultra", tier: "g1-ultra-lite-tier", config: { aiCredits: "off" } })).billingLine).toBe("Google AI Ultra plan. AI credits are off.");
  });

  it("leaves AI credits out for a free account and one charged separately, which have none", () => {
    expect(entry(plan({ plan: "Free", tier: "free-tier", email: "sam@gmail.com" })).billingLine).toBe("Free plan.");
    // AI credits are a Google AI Pro or Ultra plan's: Google AI Plus has none, whatever the setting reads (its tier name is inferred, ACCT-001).
    for (const aiCredits of ["on", "off", "unknown"] as const) expect(entry(plan({ plan: "Google AI Plus", tier: "g1-plus-tier", config: { aiCredits } })).billingLine).toBe("Google AI Plus plan.");
    // By its plan name alone: a tier name without "plus", or no tier when an earlier reading's plan is kept.
    expect(entry(plan({ plan: "Google AI Plus", tier: "g1-tier-2", config: { aiCredits: "on" } })).billingLine).toBe("Google AI Plus plan.");
    expect(entry(plan({ plan: "Google AI Plus", tier: undefined, config: { aiCredits: "on" } })).billingLine).toBe("Google AI Plus plan.");
    expect(antigravityBillingLine({ accountKind: "cloud_project", aiCredits: "on" })).toBe("Google Cloud project. Billed for each request.");
    // A Cloud sign-in whose license Kiln couldn't read is no Google AI plan either.
    expect(entry(plan({ plan: undefined, tier: undefined, authMethod: "agent-platform", accountKind: "unidentified", config: { aiCredits: "unknown", project: "acme-shop-ai" } })).billingLine).toBe("Plan unknown.");
  });
});
