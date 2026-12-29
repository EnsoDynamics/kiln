// `kiln account`'s text lines for the Accounts card (Kiln Accounts and Usage AC-CLI-01).
import { describe, expect, it } from "vitest";
import { accountsText } from "./accounts-text.js";
import { publicAccountEntry } from "./projection.js";

describe("kiln account's Accounts lines", () => {
  it("reports every account as the card shows it: tag, identity, plan, each limit or its state, threshold, billing and read time", () => {
    const text = accountsText([
      { agent_name: "Claude Code", tag: "in_use", slot: null, identity: "sam@acme.example", plan: "Max plan", usage: "read", threshold: 95, billing: "Claude subscription.", read_at: "2026-12-05T15:00:00Z", failed: null, reading: false, problem: null,
        limits: [{ label: "Weekly", state: "read", percent: 96, resets_at: "2026-12-08T15:00:00Z", resets_on: null, past_threshold: true }, { label: "5-hour", state: "not_reported", percent: null }] },
      { agent_name: "Grok Build", tag: "not_used", slot: null, identity: "sam@acme.example", plan: "Pro", usage: "unknown", threshold: null, billing: "Grok Build plan. On-demand spending is off.", read_at: "2026-12-05T15:05:00Z",
        failed: { at: "2026-12-05T15:05:00Z", last_good_at: "2026-12-05T14:00:00Z" }, limits: [{ label: "Grok Build models", state: "unknown" }, { label: "Other models", state: "unknown" }] },
      { agent_name: "Codex", tag: "fallback", slot: 1, usage: "none", limits: [], problem: "Codex isn't signed in." },
    ]);
    expect(text).toBe([
      "Accounts",
      "Claude Code · In use now · sam@acme.example · Max plan",
      "  Weekly 96% (past its threshold), resets 2026-12-08T15:00:00Z",
      "  5-hour Not reported",
      "  Falls back at 95%",
      "  Claude subscription.",
      "  Read 2026-12-05T15:00:00Z",
      "Grok Build · Not used by this run · sam@acme.example · Pro",
      "  Grok Build models Unknown",
      "  Other models Unknown",
      "  Grok Build plan. On-demand spending is off.",
      "  Usage could not be read at 2026-12-05T15:05:00Z. The last reading was at 2026-12-05T14:00:00Z.",
      "Codex · Fallback 1",
      "  Codex isn't signed in.",
    ].join("\n"));
  });

  it("says why the limits read Unknown, beneath them", () => {
    expect(accountsText([{ agent_name: "Grok Build", tag: "not_used", slot: null, usage: "unknown", usage_problem: "Kiln couldn't read Grok Build's usage from `agent usage --json`.", limits: [{ label: "Grok Build models", state: "unknown" }, { label: "Other models", state: "unknown" }] }]))
      .toBe("Accounts\nGrok Build · Not used by this run\n  Grok Build models Unknown\n  Other models Unknown\n  Kiln couldn't read Grok Build's usage from `agent usage --json`.");
  });

  it("reports the reason in the entry's data as usage_problem, null when there is none", () => {
    const base = { id: "cursor:", agentId: "cursor" as const, agent: "Grok Build", shown: "in_use" as const, tag: "not_used" as const, usage: "unknown" as const, limits: [] };
    expect(publicAccountEntry({ ...base, usageProblem: "Grok Build reported no monthly usage percent for this plan." })).toMatchObject({ usage_problem: "Grok Build reported no monthly usage percent for this plan." });
    expect(publicAccountEntry(base)).toMatchObject({ usage_problem: null });
  });

  it("reports each limit's reset: the time a window resets, and the day a Grok Build pool does", () => {
    const base = { id: "x", agent: "Claude Code", shown: "in_use" as const, tag: "in_use" as const, usage: "read" as const };
    expect(publicAccountEntry({ ...base, agentId: "claude_code", limits: [{ label: "Weekly", state: "read", percent: 84, resetsAt: "2026-12-08T15:00:00.000Z", near: true }] }).limits)
      .toEqual([{ label: "Weekly", state: "read", percent: 84, resets_at: "2026-12-08T15:00:00.000Z", resets_on: null, near: true, past_threshold: false }]);
    expect(publicAccountEntry({ ...base, agentId: "cursor", agent: "Grok Build", limits: [{ label: "Other models", state: "read", percent: 64, resetsOn: "2026-12-14", near: false, scope: { by: "pool", name: "other_models" } }] }).limits)
      .toEqual([{ label: "Other models", state: "read", percent: 64, resets_at: null, resets_on: "2026-12-14", near: false, past_threshold: false }]);
  });

  it("says an agent the run doesn't need isn't installed or isn't signed in, with how to fix it, in the entry's data and its line (AC-ACCT-01)", () => {
    const noAccount = { reason: "signed_out" as const, remedy: "Run `agent login` in a terminal, then press Refresh in the Accounts card." };
    const data = publicAccountEntry({ id: "cursor:", agentId: "cursor", agent: "Grok Build", shown: "in_use" as const, tag: "not_used", usage: "none", limits: [], noAccount });
    expect(data).toMatchObject({ no_account: noAccount, problem: null });
    expect(accountsText([data])).toBe("Accounts\nGrok Build · Not used by this run\n  Not signed in. Run `agent login` in a terminal, then press Refresh in the Accounts card.");
    expect(publicAccountEntry({ id: "codex:", agentId: "codex", agent: "Codex", shown: "in_use" as const, tag: "in_use", usage: "read", limits: [] })).toMatchObject({ no_account: null });
  });

  it("says how many phases an account is in use by, and the rule with phases in parallel (Kiln Parallel Phases AC-THRESH-02, AC-CARD-01)", () => {
    const text = accountsText([{ agent_name: "Claude Code", tag: "in_use", slot: null, phases: 2, usage: "read", threshold: 90, falls_back: "Falls back at 90% while two phases are in progress on it · 95% for one", limits: [] }]);
    expect(text).toBe("Accounts\nClaude Code · In use by 2 phases\n  Falls back at 90% while two phases are in progress on it · 95% for one");
  });

  it("prints nothing without accounts, as with no live controller", () => {
    expect(accountsText(undefined)).toBeUndefined();
  });
});
