// An account reading as the Accounts card and `kiln account` read it (Kiln Accounts and Usage
// AC-READ-01, AC-READ-02; "Account Readings", "A limit's state"): a failed attempt reads Unknown
// with when it failed and when the last good reading was, never the kept percentage; signed out is
// told apart from a failed read; Not reported stays apart from Unknown; Cursor's pool for its own models always shows.
import { describe, expect, it } from "vitest";
import { NOT_REPORTED, NOT_SIGNED_IN } from "../account/claude-account.js";
import { attemptOutcome, cursorAccountOf, type AccountAttempt, type AgentAccount } from "../agents/metadata.js";
import { accountReadingOf } from "./account-readings.js";

const good = "2026-12-05T17:00:00.000Z", now = "2026-12-05T17:05:00.000Z";
const codexAccount: AgentAccount = { agentId: "codex", startedAt: good, updatedAt: good, email: "alex@acme-shop.dev", plan: "pro", accountId: "ws-1", limitsObservedAt: good,
  credits: [{ bucketId: "b", accountId: "ws-1", observedAt: good, scope: "workspace", balance: "12" }],
  limits: [{ kind: "codex", label: "Codex", shortLabel: "Codex", percent: 62, durationMinutes: 300, resetsAt: "2026-12-05T20:00:00Z", nearLimit: false },
    { kind: "other", label: "GPT Astra", shortLabel: "GPT Astra", limitName: "GPT Astra", percent: 4, durationMinutes: 10080, nearLimit: false }] };
const attempt = (account: AgentAccount, at: string, previous?: AccountAttempt): AccountAttempt => {
  const outcome = attemptOutcome(account.agentId!, account);
  const lastGood = outcome === "read" ? { at, account } : outcome === "signed_out" ? undefined : previous?.lastGood;
  return { account, at, outcome, ...(lastGood ? { lastGood } : {}) };
};
const context = { needed: false, reading: false, now: Date.parse(now) };

describe("a reading that read", () => {
  it("gives each limit read with its percent and the fields the counted-limits rule reads, copied unchanged", () => {
    expect(accountReadingOf("codex", attempt(codexAccount, good), context)).toEqual({ agentId: "codex", needed: false, reading: false, status: "read", readAt: good,
      email: "alex@acme-shop.dev", plan: "pro", accountId: "ws-1", credits: codexAccount.credits,
      limits: [{ label: "Codex", kind: "codex", state: "read", percent: 62, durationMinutes: 300, resetsAt: "2026-12-05T20:00:00Z" },
        { label: "GPT Astra", kind: "other", state: "read", percent: 4, durationMinutes: 10080, limitName: "GPT Astra" }] });
  });

  it("says Not reported, never Unknown, where Claude Code reports no figure for the plan", () => {
    const account: AgentAccount = { agentId: "claude_code", startedAt: good, updatedAt: good, email: "sam@acme-shop.dev", limits: [], limitsError: NOT_REPORTED, plan: "Team plan" };
    expect(accountReadingOf("claude_code", attempt(account, good), context)).toMatchObject({ status: "read", notReported: NOT_REPORTED, limits: [] });
    expect(accountReadingOf("claude_code", attempt(account, good), context)).not.toHaveProperty("failed");
  });
});

describe("a reading Kiln couldn't get (AC-READ-02)", () => {
  it("reads every limit Unknown with no percent, says when it failed and when the last good reading was, and keeps that reading's identity, plan and credits", () => {
    const first = attempt(codexAccount, good);
    const failedAccount: AgentAccount = { agentId: "codex", startedAt: now, updatedAt: now, limits: [], error: "Could not read Codex account. Check codex login in a terminal." };
    const reading = accountReadingOf("codex", attempt(failedAccount, now, first), context);
    expect(reading).toMatchObject({ status: "failed", readAt: now, failed: { at: now, lastGoodAt: good }, email: "alex@acme-shop.dev", plan: "pro", credits: codexAccount.credits,
      usageProblem: "Could not read Codex account. Check codex login in a terminal.", limits: [{ label: "Codex", state: "unknown" }, { label: "GPT Astra", state: "unknown" }] });
    expect(reading.limits.some(limit => "percent" in limit)).toBe(false);
  });

  it("reads a retained, stale percentage as Unknown too", () => {
    const first = attempt(codexAccount, good);
    const kept: AgentAccount = { ...codexAccount, limitsStale: true, limitsError: "Codex account identity changed during the usage reading." };
    expect(accountReadingOf("codex", attempt(kept, now, first), context)).toMatchObject({ status: "failed", failed: { at: now, lastGoodAt: good }, limits: [{ state: "unknown" }, { state: "unknown" }] });
  });

  it("has no last good time when no attempt has read yet", () => {
    const failedAccount: AgentAccount = { agentId: "codex", startedAt: now, updatedAt: now, limits: [], error: "Codex metadata failed." };
    expect(accountReadingOf("codex", attempt(failedAccount, now), context)).toMatchObject({ status: "failed", failed: { at: now }, limits: [] });
    expect(accountReadingOf("codex", attempt(failedAccount, now), context).failed).not.toHaveProperty("lastGoodAt");
  });

  it("tells signed out apart from a failed read, by each reader's own rule", () => {
    const claude: AgentAccount = { agentId: "claude_code", startedAt: now, updatedAt: now, limits: [], error: NOT_SIGNED_IN };
    expect(accountReadingOf("claude_code", attempt(claude, now), context)).toEqual({ agentId: "claude_code", needed: false, reading: false, status: "signed_out", limits: [], readAt: now });
    const codex: AgentAccount = { agentId: "codex", startedAt: now, updatedAt: now, limits: [], error: "Sign in to Codex with ChatGPT in a terminal: codex login. API-key-only accounts are not supported." };
    expect(accountReadingOf("codex", attempt(codex, now), context).status).toBe("signed_out");
  });

  it("has no read time before the first attempt", () => {
    expect(accountReadingOf("codex", undefined, { needed: true, reading: true })).toEqual({ agentId: "codex", needed: true, reading: true, status: "unread", limits: [] });
  });
});

describe("Grok Build's limit for its own models (AC-READ-01)", () => {
  const panel = { startedAt: good, at: good, account: { id: "42", email: "sam@acme-shop.dev", plan: "Pro" } };
  // As `AgentInfo.landCursorReading` records it: the outcome is the reading's own, so a report with no percent is a read.
  const read = (reading: Parameters<typeof cursorAccountOf>[0]): AccountAttempt => {
    const account = cursorAccountOf(reading);
    return reading.failed ? { account, at: reading.at, outcome: "failed" } : { account, at: reading.at, outcome: "read", lastGood: { at: reading.at, account } };
  };
  const usage = { limit: { percent: 97, resetsAt: "2026-12-24T16:44:36.000Z" }, onDemand: { state: "off" as const }, observedAt: good };

  it("shows the limit with its percent and reset time, scoped to Composer, and the on-demand setting", () => {
    const reading = accountReadingOf("cursor", read({ ...panel, usage: { ...usage, onDemand: { state: "on" } } }), context);
    expect(reading).toMatchObject({ status: "read", plan: "Pro", accountId: "42", onDemand: { state: "on" },
      limits: [{ label: "Grok Build models", state: "read", percent: 97, resetsAt: "2026-12-24T16:44:36.000Z" }] });
    expect(reading.limits[0]!.scope).toEqual({ by: "model", name: "composer" });
    expect(reading).not.toHaveProperty("usageProblem");
  });

  it("reads the limit Unknown, with the reason, when the report gave no percent; that is not a failed read", () => {
    const reading = accountReadingOf("cursor", read({ ...panel, usage: { onDemand: { state: "off" }, observedAt: good }, usageProblem: "Grok Build reported no monthly usage percent for this plan." }), context);
    expect(reading).toMatchObject({ status: "read", onDemand: { state: "off" }, usageProblem: "Grok Build reported no monthly usage percent for this plan.", limits: [{ label: "Grok Build models", state: "unknown" }] });
  });

  it("reads the limit Unknown once the reading is older than the schedule's interval plus two minutes", () => {
    const at = read({ ...panel, usage });
    expect(accountReadingOf("cursor", at, { ...context, now: Date.parse(good) + 7 * 60_000 }).limits.map(limit => limit.state)).toEqual(["read"]);
    const old = accountReadingOf("cursor", at, { ...context, now: Date.parse(good) + 7 * 60_000 + 1 });
    expect(old.limits.map(limit => limit.state)).toEqual(["unknown"]);
    expect(old.usageProblem).toMatch(/too old/);
  });

  it("after a failed attempt keeps the last good on-demand setting, identity and plan, never its percent", () => {
    const first = read({ ...panel, usage });
    const failed = cursorAccountOf({ startedAt: now, at: now, account: panel.account, usageProblem: "Kiln couldn't read Grok Build's usage.", failed: true });
    const reading = accountReadingOf("cursor", { account: failed, at: now, outcome: "failed", lastGood: first.lastGood! }, context);
    expect(reading).toMatchObject({ status: "failed", failed: { at: now, lastGoodAt: good }, plan: "Pro", email: "sam@acme-shop.dev", onDemand: { state: "off" },
      usageProblem: "Kiln couldn't read Grok Build's usage.", limits: [{ label: "Grok Build models", state: "unknown" }] });
  });
});
