// The Accounts card's rules on their own (Kiln Accounts and Usage, "The Accounts Card"): what an
// entry is, tags and order, limit names, threshold marks, what happens next, a fallback in use and
// the billing line, from contexts as the engine gathers them. The same rules through real engine
// states: accounts.integration.test.ts.
import { describe, expect, it } from "vitest";
import type { BillingCard } from "../billing/cards.js";
import type { AccountReading, AccountReadingLimit } from "./account-readings.js";
import { adjustedAccount, billingLineOf, buildAccounts, limitName, type AccountsContext, type RoutePick, type UsageAdjust } from "./accounts.js";
import { API_CARD } from "../test-support/sample-snapshots.js";

const AT = "2026-12-05T15:00:00.000Z";
const LATER = "2026-12-05T15:03:00.000Z";
const IN_3_DAYS = "2026-12-08T15:00:00.000Z";
const THRESHOLDS = { claude_code: 95, codex: 95, cursor: 80, antigravity: 95 };

const claudeLimits = (weekly: number): AccountReadingLimit[] => [
  { label: "5-hour window", kind: "session", state: "read", percent: 20 },
  { label: "Weekly", kind: "weekly_all", state: "read", percent: weekly, resetsAt: IN_3_DAYS },
  { label: "Weekly · Fable", kind: "weekly_scoped", state: "read", percent: 13, scope: { by: "model", name: "Fable" } },
];
const reading = (agentId: AccountReading["agentId"], change: Partial<AccountReading> = {}): AccountReading => ({
  agentId, needed: false, status: "read", email: "sam@acme.example", plan: "Pro", readAt: AT, reading: false,
  limits: agentId === "claude_code" ? claudeLimits(40) : agentId === "codex" ? [{ label: "codex · primary", kind: "codex:primary", state: "read", percent: 12, durationMinutes: 300 }]
    : [{ label: "Cursor models", kind: "monthly", state: "read", percent: 64, resetsAt: "2026-12-14T16:44:36.000Z" }],
  ...change,
});

/** Claude Code first, Codex Fallback 1, Cursor CLI installed and not used: Phase 3 runs on Claude Code. */
function context(change: { [K in keyof AccountsContext]?: AccountsContext[K] | undefined } = {}, subject: Partial<NonNullable<AccountsContext["subject"]>> = {}): AccountsContext {
  const built = {
    readings: [reading("claude_code"), reading("codex"), reading("cursor")], installed: ["claude_code", "codex", "cursor"], needed: ["claude_code", "codex"], problems: {}, models: {}, policy: "threshold", thresholds: THRESHOLDS, paused: false, refreshing: false,
    subject: { name: "phase 3", inUse: true, agentId: "claude_code", model: "opus", positions: [{ agentId: "claude_code", slot: 0 }, { agentId: "codex", slot: 1 }], ...subject },
    ...change,
  };
  // A field set to undefined is one the context leaves out, as the engine does.
  for (const key of Object.keys(built) as (keyof typeof built)[]) if (built[key] === undefined) delete built[key];
  return built as AccountsContext;
}
const tags = (view: ReturnType<typeof buildAccounts>) => view.entries.map(entry => [entry.agentId, entry.tag, entry.slot].filter(Boolean).join(" "));
const entryOf = (view: ReturnType<typeof buildAccounts>, agentId: string) => view.entries.find(entry => entry.agentId === agentId)!;

/** A route preview as the engine's: on `first` unless its usage is past its threshold, then on `fallback`. */
function preview(first: RoutePick, fallback: RoutePick, firstPercent: number, threshold = THRESHOLDS[first.agentId]): (adjust?: UsageAdjust) => RoutePick {
  return adjust => {
    const percent = adjust?.agentId === first.agentId ? adjust.past ? adjust.threshold : Math.min(firstPercent, adjust.threshold - 1) : firstPercent;
    return percent >= threshold ? fallback : first;
  };
}
const CLAUDE = { agentId: "claude_code" as const, model: "opus" };
const CODEX = { agentId: "codex" as const, model: "gpt-6.1-sol" };

describe("tags and order (AC-ACCT-02)", () => {
  it("tags each row of the table and orders by it after the lead entry", () => {
    expect(tags(buildAccounts(context(), []))).toEqual(["claude_code in_use", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    // Not in use: the first choice is First choice and leads.
    expect(tags(buildAccounts(context({}, { inUse: false }), []))).toEqual(["claude_code first_choice", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    // An agent the run needs that holds no position for the subject is Used later.
    expect(tags(buildAccounts(context({ needed: ["claude_code", "codex", "cursor"] }), []))).toEqual(["claude_code in_use", "codex fallback 1", "cursor used_later", "antigravity not_used"]);
    // Cursor as Fallback 2.
    expect(tags(buildAccounts(context({ needed: ["claude_code", "codex", "cursor"] }, { positions: [{ agentId: "claude_code", slot: 0 }, { agentId: "codex", slot: 1 }, { agentId: "cursor", slot: 2 }] }), []))).toEqual(["claude_code in_use", "codex fallback 1", "cursor fallback 2", "antigravity not_used"]);
  });

  it("lists the entries after the lead in the table's order, Fallback 1 before Fallback 2 and Used later after them, whatever the agents' own order", () => {
    const all = ["claude_code", "codex", "cursor"] as AccountsContext["needed"];
    expect(tags(buildAccounts(context({ needed: all }, { positions: [{ agentId: "claude_code", slot: 0 }, { agentId: "cursor", slot: 1 }, { agentId: "codex", slot: 2 }] }), []))).toEqual(["claude_code in_use", "cursor fallback 1", "codex fallback 2", "antigravity not_used"]);
    expect(tags(buildAccounts(context({ needed: all }, { positions: [{ agentId: "claude_code", slot: 0 }, { agentId: "cursor", slot: 1 }] }), []))).toEqual(["claude_code in_use", "cursor fallback 1", "codex used_later", "antigravity not_used"]);
    // Not used by this run comes last: Codex, needed by none, after Cursor CLI, Used later.
    expect(tags(buildAccounts(context({ needed: ["claude_code", "cursor"] }, { positions: [{ agentId: "claude_code", slot: 0 }] }), []))).toEqual(["claude_code in_use", "cursor used_later", "codex not_used", "antigravity not_used"]);
  });

  it("leads with the account the subject will run on, keeping its own tag, under Always use configured fallbacks", () => {
    const view = buildAccounts(context({ policy: "everything" }, { inUse: false, agentId: "codex" }), []);
    expect(tags(view)).toEqual(["codex fallback 1", "claude_code first_choice", "cursor not_used", "antigravity not_used"]);
    // Fallback 2 when Fallback 1 can't be used.
    const second = buildAccounts(context({ policy: "everything", needed: ["claude_code", "codex", "cursor"] }, { inUse: false, agentId: "cursor", positions: [{ agentId: "claude_code", slot: 0 }, { agentId: "codex", slot: 1 }, { agentId: "cursor", slot: 2 }] }), []);
    expect(tags(second)).toEqual(["cursor fallback 2", "claude_code first_choice", "codex fallback 1", "antigravity not_used"]);
  });

  it("gives a started activity's agent the place it launched from when the settings in force don't list it, demoting whoever holds it", () => {
    const view = buildAccounts(context({}, { inUse: false, agentId: "cursor", continuing: { agentId: "cursor", place: 1 } }), []);
    expect(tags(view)).toEqual(["cursor fallback 1", "claude_code first_choice", "codex used_later", "antigravity not_used"]);
  });

  it("has no lead with no subject, and keeps every card of an agent together, the account's first", () => {
    const view = buildAccounts(context({ subject: undefined }), []);
    expect(tags(view)).toEqual(["claude_code used_later", "codex used_later", "cursor not_used", "antigravity not_used"]);
    const other: BillingCard = { ...API_CARD, id: "claude_code:other@acme.example:subscription", billed: "subscription", reading: { ...API_CARD.reading!, email: "other@acme.example", route: "subscription" } };
    const own: BillingCard = { ...other, id: "claude_code:sam@acme.example:subscription", reading: { ...other.reading!, email: "sam@acme.example" } };
    const cards = buildAccounts(context(), [other, own]).entries.filter(entry => entry.agentId === "claude_code");
    // The account's entry carries the card whose payer its reading names, with the limits; the other card follows, with none.
    expect(cards.map(entry => [entry.id, entry.tag, entry.limits.length, entry.usage])).toEqual([[own.id, "in_use", 3, "read"], [other.id, "in_use", 0, "unknown"]]);
  });

  it("keeps each entry's id its own when another account signs in and the agent's card still names the last one (AC-ACCT-01, AC-DEFAULTS-01)", () => {
    // Cursor CLI's card, read before the switch with no charge yet, takes the agent's plain id, as the account's own entry does without a card.
    const stale: BillingCard = { id: "cursor:", agentId: "cursor", agent: "Cursor CLI", title: "Cursor CLI", line: "Checking how Cursor CLI is billed…", billed: "unknown", pending: true,
      reading: { agentId: "cursor", route: "subscription", approved: false, observedAt: AT, sources: [], diagnostics: [], email: "cursor@example.test" } };
    const view = buildAccounts(context({ readings: [reading("claude_code"), reading("codex"), reading("cursor", { email: "other-user@example.test" })] }), [stale]);
    const cursor = view.entries.filter(entry => entry.agentId === "cursor");
    // The new account's entry, with its limits, then the card that still names the last account.
    expect(cursor.map(entry => [entry.identity, entry.limits.length])).toEqual([["other-user@example.test", 2], [undefined, 0]]);
    expect(cursor[1]!.billing).toBe(stale);
    // A page lists the entries by id, so no two share one.
    const ids = view.entries.map(entry => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(cursor.every(entry => entry.id.startsWith("cursor:"))).toBe(true);
  });

  it("gives an agent the run needs that can't be used an entry that says why, and one the run doesn't need that is signed out an entry saying how to sign in", () => {
    const view = buildAccounts(context({ readings: [reading("claude_code"), reading("codex", { status: "signed_out", limits: [] }), reading("cursor", { status: "signed_out", limits: [], reading: true })], problems: { codex: "Codex isn't signed in." } }), []);
    expect(tags(view)).toEqual(["claude_code in_use", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    expect(entryOf(view, "codex")).toMatchObject({ id: "codex:", usage: "none", limits: [], problem: "Codex isn't signed in." });
    expect(entryOf(view, "codex")).not.toHaveProperty("identity");
    // The needed agent's problem entry is unchanged: it carries no line of its own.
    expect(entryOf(view, "codex")).not.toHaveProperty("noAccount");
    expect(entryOf(view, "cursor")).toMatchObject({ usage: "none", limits: [], reading: true, noAccount: { reason: "signed_out", remedy: "Run `agent login` in a terminal, then press Refresh in the Accounts card." } });
    expect(entryOf(view, "cursor")).not.toHaveProperty("problem");
    // A billing card left from an earlier sign-in shows nowhere: not on the entry, and not as an entry of its own.
    const stale = buildAccounts(context({ readings: [reading("claude_code"), reading("codex"), reading("cursor", { status: "signed_out", limits: [] })] }), [{ id: "cursor:old-user@example.test", agentId: "cursor", agent: "Cursor CLI", title: "Cursor CLI", line: "Cursor plan.", billed: "subscription", pending: false, reading: { agentId: "cursor", route: "subscription", approved: false, observedAt: AT, sources: [], diagnostics: [], email: "old-user@example.test" } }]);
    expect(stale.entries.filter(one => one.agentId === "cursor")).toEqual([expect.objectContaining({ id: "cursor:", noAccount: expect.objectContaining({ reason: "signed_out" }) })]);
    expect(entryOf(stale, "cursor")).not.toHaveProperty("billing");
  });

  it("gives an agent the run doesn't need that isn't installed an entry saying how to install it", () => {
    const view = buildAccounts(context({ readings: [reading("claude_code"), reading("codex")], installed: ["claude_code", "codex"] }), []);
    expect(tags(view)).toEqual(["claude_code in_use", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    expect(entryOf(view, "cursor")).toMatchObject({ id: "cursor:", usage: "none", limits: [], noAccount: { reason: "not_installed", remedy: expect.stringContaining("Install the Cursor CLI") } });
    expect(entryOf(view, "cursor")).not.toHaveProperty("readAt");
  });
});

describe("limit names, marks and the headline (AC-ACCT-03, AC-ACCT-04, AC-NEXT-01)", () => {
  it("names Claude Code's limits by kind, Codex's by window and model, and Cursor's by pool", () => {
    expect(claudeLimits(40).map(limit => limitName("claude_code", limit))).toEqual(["5-hour", "Weekly", "Weekly · Fable"]);
    expect(limitName("codex", { label: "codex · primary", kind: "codex:primary", durationMinutes: 300 })).toBe("5-hour");
    expect(limitName("codex", { label: "astra [x] · secondary", kind: "x", durationMinutes: 10080, limitName: "GPT Astra" })).toBe("Weekly · GPT Astra");
    expect(limitName("codex", { label: "x · primary", kind: "x", durationMinutes: 10080, modelSlug: "gpt-6.2-astra" })).toBe("Weekly · gpt-6.2-astra");
    expect(limitName("codex", { label: "codex · primary", kind: "codex:primary", durationMinutes: 60 })).toBe("codex · primary");
    expect(limitName("cursor", { label: "Cursor models", kind: "monthly" })).toBe("Cursor models");
  });

  it("marks each read limit near at 80% and past at its own agent's threshold, Cursor's included, and names the threshold only at the threshold setting", () => {
    const view = buildAccounts(context({ readings: [reading("claude_code", { limits: claudeLimits(96) }), reading("codex"), reading("cursor", { limits: [{ label: "Cursor models", kind: "monthly", state: "read", percent: 82, resetsAt: "2026-12-14T16:44:36.000Z" }] })] }), []);
    expect(entryOf(view, "claude_code")).toMatchObject({ threshold: 95, limits: [{ label: "5-hour", near: false }, { label: "Weekly", percent: 96, near: true, past: true }, { label: "Weekly · Fable", near: false }] });
    expect(entryOf(view, "cursor")).toMatchObject({ threshold: 80, limits: [{ label: "Cursor models", percent: 82, near: true, past: true }, { label: "Other models", state: "not_reported", near: false }], headline: { label: "Cursor models", percent: 82, resetsAt: "2026-12-14T16:44:36.000Z" } });
    const never = buildAccounts(context({ policy: "never", thresholds: undefined, readings: [reading("claude_code", { limits: claudeLimits(96) })] }), []);
    expect(entryOf(never, "claude_code")).not.toHaveProperty("threshold");
    expect(entryOf(never, "claude_code").limits.some(limit => limit.past)).toBe(false);
  });

  it("shows who is signed in and the plan", () => {
    expect(entryOf(buildAccounts(context(), []), "claude_code")).toMatchObject({ identity: "sam@acme.example", plan: "Pro" });
  });

  it("marks a limit near from 80% exactly, and past from its agent's threshold exactly", () => {
    const weeklyAt = (percent: number) => entryOf(buildAccounts(context({ readings: [reading("claude_code", { limits: claudeLimits(percent) }), reading("codex")] }), []), "claude_code").limits[1]!;
    expect(weeklyAt(80)).toMatchObject({ label: "Weekly", percent: 80, near: true });
    expect(weeklyAt(79)).toMatchObject({ label: "Weekly", percent: 79, near: false });
    expect(weeklyAt(95)).toMatchObject({ label: "Weekly", percent: 95, past: true });
    expect(weeklyAt(94)).not.toHaveProperty("past");
  });

  it("sums up an account the run doesn't use by its highest reading", () => {
    expect(entryOf(buildAccounts(context(), []), "cursor")).toMatchObject({ tag: "not_used", headline: { label: "Cursor models", percent: 64, resetsAt: "2026-12-14T16:44:36.000Z" } });
  });

  it("carries the reason a read attempt's limits read Unknown, and none when the attempt failed (which has its own line) or the limits read", () => {
    const unknownLimit: AccountReadingLimit[] = [{ label: "Cursor models", kind: "monthly", state: "unknown" }];
    const reason = "Cursor CLI reported no monthly usage percent for this plan.";
    const noPercent = buildAccounts(context({ readings: [reading("claude_code"), reading("codex"), reading("cursor", { limits: unknownLimit, usageProblem: reason })] }), []);
    // With no figure for Cursor models, Other models isn't added: the entry's usage is unknown.
    expect(entryOf(noPercent, "cursor")).toMatchObject({ usage: "unknown", usageProblem: reason, limits: [{ state: "unknown" }] });
    expect(entryOf(noPercent, "cursor").limits).toHaveLength(1);
    expect(entryOf(noPercent, "cursor")).not.toHaveProperty("failed");
    const failed = buildAccounts(context({ readings: [reading("claude_code"), reading("codex"), reading("cursor", { status: "failed", readAt: LATER, failed: { at: LATER }, limits: unknownLimit, usageProblem: "Kiln couldn't read Cursor's usage." })] }), []);
    expect(entryOf(failed, "cursor")).not.toHaveProperty("usageProblem");
    // A reason left on a reading whose limits all read isn't drawn.
    expect(entryOf(buildAccounts(context({ readings: [reading("claude_code", { usageProblem: "stale reason" }), reading("codex"), reading("cursor")] }), []), "claude_code")).not.toHaveProperty("usageProblem");
  });

  it("reads a failed attempt Unknown with its times, keeping the last good identity, and Not reported where the provider gives no figure", () => {
    const failed = reading("cursor", { status: "failed", readAt: LATER, failed: { at: LATER, lastGoodAt: AT }, onDemand: { state: "off" },
      limits: [{ label: "Cursor models", kind: "monthly", state: "unknown" }] });
    const view = buildAccounts(context({ readings: [reading("claude_code"), reading("codex"), failed] }), []);
    expect(entryOf(view, "cursor")).toMatchObject({ usage: "unknown", identity: "sam@acme.example", failed: { at: LATER, lastGoodAt: AT }, readAt: LATER, billingLine: "Cursor plan. On-demand spending is off.",
      limits: [{ label: "Cursor models", state: "unknown" }] });
    expect(entryOf(view, "cursor")).not.toHaveProperty("headline");
    expect(entryOf(view, "cursor")).not.toHaveProperty("threshold");
    // The heading reads the oldest entry's time.
    expect(view.readAt).toBe(AT);
    const unreported = buildAccounts(context({ readings: [reading("claude_code", { limits: [], notReported: "Claude Code didn't report this plan's usage limits." })] }), []);
    expect(entryOf(unreported, "claude_code")).toMatchObject({ usage: "read", limits: [{ label: "5-hour", state: "not_reported" }, { label: "Weekly", state: "not_reported" }] });
    const noSession = buildAccounts(context({ readings: [reading("claude_code", { limits: claudeLimits(40).slice(1) })] }), []);
    expect(entryOf(noSession, "claude_code").limits.map(limit => [limit.label, limit.state])).toEqual([["Weekly", "read"], ["Weekly · Fable", "read"], ["5-hour", "not_reported"]]);
  });

  it("says when a Refresh's reads are in flight, overall and for each entry", () => {
    const view = buildAccounts(context({ refreshing: true, readings: [reading("claude_code", { reading: true }), reading("codex")] }), []);
    expect(view.reading).toBe(true);
    expect(entryOf(view, "claude_code").reading).toBe(true);
    expect(entryOf(view, "codex")).not.toHaveProperty("reading");
  });
});

describe("what happens next (AC-NEXT-02)", () => {
  const close = (percent: number, next: AccountsContext["next"]) => entryOf(buildAccounts(context({ readings: [reading("claude_code", { limits: claudeLimits(percent) }), reading("codex")], next }), []), "claude_code").next;

  it("close names where the next activity starts once this account is past its threshold; past where it starts now", () => {
    expect(close(84, { name: "the next phase", preview: preview(CLAUDE, CODEX, 84) })).toEqual({ state: "close", limit: "Weekly", activity: "the next phase", to: { agentId: "codex", agent: "Codex" } });
    expect(close(97, { name: "the next phase", preview: preview(CLAUDE, CODEX, 97) })).toEqual({ state: "past", limit: "Weekly", activity: "the next phase", to: { agentId: "codex", agent: "Codex" } });
    // The fallback can't be used: it stays.
    expect(close(97, { name: "the next phase", preview: preview(CLAUDE, CLAUDE, 97) })).toEqual({ state: "past", limit: "Weekly", activity: "the next phase", stays: true });
    // Below 80%, no line.
    expect(close(70, { name: "the next phase", preview: preview(CLAUDE, CODEX, 70) })).toBeUndefined();
  });

  it("says close from 80% up to one below the threshold and past at it, and that it stays when the next activity starts here either way", () => {
    const next = (percent: number) => ({ name: "the next phase", preview: preview(CLAUDE, CODEX, percent) });
    expect(close(80, next(80))).toEqual({ state: "close", limit: "Weekly", activity: "the next phase", to: { agentId: "codex", agent: "Codex" } });
    expect(close(79, next(79))).toBeUndefined();
    expect(close(94, next(94))).toMatchObject({ state: "close", limit: "Weekly" });
    expect(close(95, next(95))).toMatchObject({ state: "past", limit: "Weekly" });
    // Close, and the fallback can't take the next activity once this account is past: it stays.
    expect(close(84, { name: "the next phase", preview: preview(CLAUDE, CLAUDE, 84) })).toEqual({ state: "close", limit: "Weekly", activity: "the next phase", stays: true });
  });

  it("says today's line from 80% under Never, Always or one model, and nothing below it", () => {
    const today = (policy: AccountsContext["policy"], percent: number) => entryOf(buildAccounts(context({ policy, thresholds: undefined, readings: [reading("claude_code", { limits: claudeLimits(percent) }), reading("codex")], next: { name: "the next phase", preview: () => CLAUDE } }), []), "claude_code").next;
    // One model reads as never.
    for (const policy of ["never", "everything"] as const) {
      expect(today(policy, 80)).toEqual({ state: "close_to_limit", limit: "Weekly" });
      expect(today(policy, 79)).toBeUndefined();
    }
  });

  it("reads the limits counted for the model the next activity starts on here, else for the model the activity runs on", () => {
    const FABLE = "claude-fable-5-2";
    const limits: AccountReadingLimit[] = [{ label: "Weekly · Fable", kind: "weekly_scoped", state: "read", percent: 97, scope: { by: "model", name: "Fable" } }, { label: "Weekly", kind: "weekly_all", state: "read", percent: 40 }];
    const line = (subjectModel: string, next: AccountsContext["next"]) => entryOf(buildAccounts(context({ readings: [reading("claude_code", { limits }), reading("codex")], next }, { model: subjectModel }), []), "claude_code").next;
    // The activity runs on Opus; the next one starts here on Fable, whose limit is past.
    expect(line("opus", { name: "the next phase", preview: () => ({ agentId: "claude_code", model: FABLE }) })).toEqual({ state: "past", limit: "Weekly · Fable", activity: "the next phase", stays: true });
    // The activity runs on Fable; the next one starts here on Opus, for which the Fable limit doesn't count.
    expect(line(FABLE, { name: "the next phase", preview: () => CLAUDE })).toBeUndefined();
    // The next one starts on Codex anyway, so the line names nothing next and reads for the model the activity runs on.
    expect(line(FABLE, { name: "the next phase", preview: () => CODEX })).toEqual({ state: "past", limit: "Weekly · Fable" });
    expect(line("opus", { name: "the next phase", preview: () => CODEX })).toBeUndefined();
  });

  it("says past for a limit at a threshold below 80, and nothing below that threshold", () => {
    const low = (percent: number) => entryOf(buildAccounts(context({ thresholds: { ...THRESHOLDS, claude_code: 60 }, readings: [reading("claude_code", { limits: claudeLimits(percent) }), reading("codex")], next: { name: "phase 4", preview: preview(CLAUDE, CODEX, percent, 60) } }), []), "claude_code");
    expect(low(65).next).toEqual({ state: "past", limit: "Weekly", activity: "phase 4", to: { agentId: "codex", agent: "Codex" } });
    expect(low(65).limits[1]).toMatchObject({ past: true, near: false });
    expect(low(60).next).toMatchObject({ state: "past", limit: "Weekly" });
    expect(low(55).next).toBeUndefined();
  });

  it("says only close or past when the next activity starts elsewhere anyway, its start is unknown, or none follows (NEXT-001)", () => {
    expect(close(84, { name: "the pull request", preview: () => CODEX })).toEqual({ state: "close", limit: "Weekly" });
    expect(close(97, { name: "phase 4", unknown: true })).toEqual({ state: "past", limit: "Weekly" });
    expect(close(97, undefined)).toEqual({ state: "past", limit: "Weekly" });
  });

  it("takes a held decision's or recovering attempt's pick, with no preview: stays when it is this account's, whatever it reads", () => {
    expect(close(97, { name: "phase 4", pick: CLAUDE })).toEqual({ state: "past", limit: "Weekly", activity: "phase 4", stays: true });
    expect(close(97, { name: "phase 4", pick: CODEX })).toEqual({ state: "past", limit: "Weekly" });
  });

  it("reads only limits counted for the model: a limit scoped to another model keeps its mark but sets no line", () => {
    const limits: AccountReadingLimit[] = [{ label: "Weekly · Fable", kind: "weekly_scoped", state: "read", percent: 97, scope: { by: "model", name: "Fable" } }, { label: "Weekly", kind: "weekly_all", state: "read", percent: 40 }];
    const view = buildAccounts(context({ readings: [reading("claude_code", { limits })], next: { name: "the next phase", preview: () => CLAUDE } }), []);
    expect(entryOf(view, "claude_code").next).toBeUndefined();
    expect(entryOf(view, "claude_code").limits[0]).toMatchObject({ past: true });
  });

  it("says today's line under Never, Always or one model, and only on the lead entry", () => {
    const view = buildAccounts(context({ policy: "everything", thresholds: undefined, readings: [reading("claude_code", { limits: claudeLimits(84) }), reading("codex", { limits: [{ label: "codex · primary", kind: "codex:primary", state: "read", percent: 90, durationMinutes: 300 }] })] }), []);
    expect(entryOf(view, "claude_code").next).toEqual({ state: "close_to_limit", limit: "Weekly" });
    expect(entryOf(view, "codex")).not.toHaveProperty("next");
  });
});

describe("a fallback in use (AC-NEXT-03)", () => {
  it("puts the started line on the limit's agent, with the limit while it reads past its threshold", () => {
    const started = { to: "codex" as const, limit: { agentId: "claude_code" as const, label: "Weekly" }, firstModel: "opus" };
    const past = buildAccounts(context({ readings: [reading("claude_code", { limits: claudeLimits(96) }), reading("codex")] }, { agentId: "codex", started }), []);
    expect(entryOf(past, "claude_code").handedOver).toEqual({ started: true, activity: "phase 3", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly", resetsAt: IN_3_DAYS });
    const reset = buildAccounts(context({}, { agentId: "codex", started }), []);
    expect(entryOf(reset, "claude_code").handedOver).toEqual({ started: true, activity: "phase 3", to: { agentId: "codex", agent: "Codex" } });
    // A recorded label that names no row: the highest past limit counted for the first choice's model.
    const blocked = buildAccounts(context({ readings: [reading("claude_code", { limits: claudeLimits(96) }), reading("codex")] }, { agentId: "codex", started: { ...started, limit: { agentId: "claude_code", label: "The provider refused the first choice before any work." } } }), []);
    expect(entryOf(blocked, "claude_code").handedOver).toMatchObject({ limit: "Weekly" });
  });

  it("puts the heads-up's future tense on the first choice's entry", () => {
    const view = buildAccounts(context({ readings: [reading("claude_code", { limits: claudeLimits(96) }), reading("codex"), reading("cursor")] }, { inUse: false, agentId: "codex", name: "phase 4", headsUp: { to: "codex", limit: { agentId: "claude_code", label: "Weekly" }, firstModel: "opus" } }), []);
    expect(tags(view)).toEqual(["codex fallback 1", "claude_code first_choice", "cursor not_used", "antigravity not_used"]);
    expect(entryOf(view, "claude_code").handedOver).toEqual({ started: false, activity: "phase 4", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly", resetsAt: IN_3_DAYS });
  });
});

describe("details and separate charges (AC-ACCT-05, AC-PAY-01)", () => {
  it("shows an account billed outside a subscription with its card's warning, no limits, and says so", () => {
    const view = buildAccounts(context({ readings: [{ ...reading("claude_code", { orgId: "acme-engineering" }), email: "subscription@acme.example" }, reading("codex")] }), [API_CARD]);
    expect(entryOf(view, "claude_code")).toMatchObject({ id: API_CARD.id, usage: "separate", limits: [], identity: "Organization acme-engineering", billingLine: "Anthropic API. Billed for each request.", billing: { separate: { canAccept: true } } });
    expect(entryOf(view, "claude_code")).not.toHaveProperty("threshold");
  });

  it("writes the billing line from the account reading: the plan with its credits or on-demand setting", () => {
    expect(billingLineOf("claude_code", reading("claude_code", { extraUsage: { enabled: true, observedAt: AT } }), undefined)).toBe("Claude subscription. Usage credits apply past the plan allowance.");
    expect(billingLineOf("codex", reading("codex", { credits: [{ bucketId: "workspace", accountId: "ws", observedAt: AT, scope: "workspace", balance: "58905.6489265000" }] }), undefined)).toBe("ChatGPT plan. 58,906 workspace credits available.");
    // A pool the reading marks unlimited is never called unlimited (billing safeguards).
    expect(billingLineOf("codex", reading("codex", { credits: [{ bucketId: "a", accountId: "ws", observedAt: AT, scope: "workspace", hasCredits: true, unlimited: true }] }), undefined)).toBe("ChatGPT plan. Workspace credits available.");
    expect(billingLineOf("cursor", reading("cursor", { onDemand: { state: "off" } }), undefined)).toBe("Cursor plan. On-demand spending is off.");
    expect(billingLineOf("cursor", reading("cursor", { onDemand: { state: "on", limit: "USD 200 per month" } }), undefined)).toBe("Cursor plan. On-demand spending is on, up to USD 200 per month.");
    // A failed attempt with no good reading yet.
    expect(billingLineOf("cursor", reading("cursor", { status: "failed" }), undefined)).toBe("Cursor plan. Kiln couldn't read whether on-demand spending is on.");
    expect(billingLineOf("cursor", reading("cursor", { status: "unread" }), undefined)).toBeUndefined();
  });

  it("shows how to switch accounts in the lead entry on the Paused page only", () => {
    const paused = buildAccounts(context({ paused: true }, { inUse: false }), []);
    expect(paused.entries.map(entry => entry.switchAccount === true)).toEqual([true, false, false, false]);
    expect(buildAccounts(context(), []).entries.some(entry => entry.switchAccount)).toBe(false);
  });
});

describe("the second route preview's usage", () => {
  it("takes every limit below the threshold, one at it with `past`, and lifts Codex's usage block; another agent's account is unchanged", () => {
    const account = { startedAt: AT, updatedAt: AT, limits: [{ kind: "weekly_all", label: "Weekly", shortLabel: "weekly", percent: 97, nearLimit: true }, { kind: "session", label: "5-hour window", shortLabel: "5-hour", percent: 20, nearLimit: false }],
      codexUsage: { state: "blocked" as const, reason: "blocked" } };
    expect(adjustedAccount(account, "claude_code", { agentId: "claude_code", threshold: 95 })!.limits.map(limit => limit.percent)).toEqual([94, 20]);
    expect(adjustedAccount(account, "claude_code", { agentId: "claude_code", threshold: 95, past: { label: "5-hour window", kind: "session" } })!.limits.map(limit => limit.percent)).toEqual([94, 95]);
    expect(adjustedAccount(account, "codex", { agentId: "codex", threshold: 95 })).not.toHaveProperty("codexUsage");
    expect(adjustedAccount(account, "codex", { agentId: "claude_code", threshold: 95 })).toBe(account);
  });
});

describe("with phases in parallel (Kiln Parallel Phases AC-THRESH-02, AC-CARD-01)", () => {
  const RULE = { maximum: 2, own: THRESHOLDS };
  /** Two phases holding a place: `on` gives each agent's count and its earliest phase's position; phase 6 is the next activity, not in use. */
  const parallel = (on: AccountsContext["phasesOn"], change: Parameters<typeof context>[0] = {}, subject: Parameters<typeof context>[1] = {}) =>
    context({ rule: RULE, several: true, phasesOn: on, readings: [reading("claude_code", { limits: claudeLimits(92) }), reading("codex"), reading("cursor")], ...change }, { name: "phase 6", inUse: false, ...subject });

  it("tags every account a phase is on In use, with how many, and leads with the one most phases are on, then the earliest phase's", () => {
    const both = buildAccounts(parallel({ claude_code: { count: 2, first: 0 } }, { thresholds: { ...THRESHOLDS, claude_code: 90 } }), []);
    expect(tags(both)).toEqual(["claude_code in_use", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    expect(entryOf(both, "claude_code")).toMatchObject({ phases: 2, threshold: 90, rule: { own: 95, maximum: 2, phases: 2 } });
    // One phase on each: the account the earlier phase is on leads, whichever agent it is.
    const split = buildAccounts(parallel({ codex: { count: 1, first: 0 }, claude_code: { count: 1, first: 1 } }), []);
    expect(tags(split)).toEqual(["codex in_use", "claude_code in_use", "cursor not_used", "antigravity not_used"]);
    // More phases outrank an earlier phase.
    const three = buildAccounts(parallel({ codex: { count: 1, first: 0 }, claude_code: { count: 2, first: 1 } }, { rule: { maximum: 3, own: THRESHOLDS } }), []);
    expect(tags(three).slice(0, 2)).toEqual(["claude_code in_use", "codex in_use"]);
  });

  it("marks the threshold in force and judges where the next activity starts at the figure it would meet", () => {
    // Weekly at 92%: close to the 95% in force for one phase, past the 90% the next phase would meet beside it.
    const view = buildAccounts(parallel({ claude_code: { count: 1, first: 0 } }, { nextMeets: { ...THRESHOLDS, claude_code: 90 }, next: { name: "the next phase", preview: preview(CLAUDE, CODEX, 92, 90) } }), []);
    const lead = entryOf(view, "claude_code");
    expect(lead.limits.find(limit => limit.label === "Weekly")!.past).toBeUndefined();
    expect(lead.next).toEqual({ state: "close", limit: "Weekly", activity: "the next phase", to: { agentId: "codex", agent: "Codex" }, meets: 90, metPast: true });
    // Below the figure it would meet: where it starts once past that figure.
    const below = buildAccounts(parallel({ claude_code: { count: 2, first: 0 } }, { thresholds: { ...THRESHOLDS, claude_code: 90 }, nextMeets: THRESHOLDS, next: { name: "the next phase", preview: preview(CLAUDE, CODEX, 92) } }), []);
    expect(entryOf(below, "claude_code").next).toEqual({ state: "past", limit: "Weekly", activity: "the next phase", to: { agentId: "codex", agent: "Codex" }, meets: 95 });
    expect(entryOf(below, "claude_code").limits.find(limit => limit.label === "Weekly")!.past).toBe(true);
  });

  it("labels other accounts by the next activity while both phases are on one account", () => {
    const onClaude = { claude_code: { count: 2, first: 0 } };
    const needed: AccountsContext["needed"] = ["claude_code", "codex", "cursor"];
    const withSecondFallback = buildAccounts(parallel(onClaude, { needed }, { positions: [{ agentId: "codex", slot: 0 }, { agentId: "claude_code", slot: 1 }, { agentId: "cursor", slot: 2 }] }), []);
    expect(tags(withSecondFallback)).toEqual(["claude_code in_use", "codex first_choice", "cursor fallback 2", "antigravity not_used"]);
    const withLaterAccount = buildAccounts(parallel(onClaude, { needed }, { positions: [{ agentId: "cursor", slot: 0 }, { agentId: "claude_code", slot: 1 }] }), []);
    expect(tags(withLaterAccount)).toEqual(["claude_code in_use", "cursor first_choice", "codex used_later", "antigravity not_used"]);
  });

  it("names each phase that started on a fallback with the figure it met, on the entry of the limit's account", () => {
    const view = buildAccounts(parallel({ claude_code: { count: 1, first: 0 }, codex: { count: 1, first: 1 } }, { handovers: [{ name: "phase 4", to: "codex", limit: { agentId: "claude_code", label: "Weekly" }, firstModel: "opus", met: 90 }] }), []);
    expect(entryOf(view, "claude_code").phasesHandedOver).toEqual([{ started: true, activity: "phase 4", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly", met: 90 }]);
    // With one phase in progress, the subject's own started session carries the figure too.
    const one = buildAccounts(context({ rule: RULE, phasesOn: { codex: { count: 1, first: 0 } } }, { agentId: "codex", started: { to: "codex", limit: { agentId: "claude_code", label: "Weekly" }, firstModel: "opus", met: 95 } }), []);
    expect(entryOf(one, "claude_code").handedOver).toEqual({ started: true, activity: "phase 3", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly", met: 95 });
  });
});
