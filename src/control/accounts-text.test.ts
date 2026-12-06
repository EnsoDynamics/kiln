// `kiln account`'s text lines for the Accounts card (Kiln Accounts and Usage AC-CLI-01).
import { describe, expect, it } from "vitest";
import { accountsText } from "./accounts-text.js";
import { publicAccountEntry } from "./projection.js";

describe("kiln account's Accounts lines", () => {
  it("reports every account as the card shows it: tag, identity, plan, each limit or its state, threshold, billing and read time", () => {
    const text = accountsText([
      { agent_name: "Claude Code", tag: "in_use", slot: null, identity: "sam@acme.example", plan: "Max plan", usage: "read", threshold: 95, billing: "Claude subscription.", read_at: "2026-12-05T15:00:00Z", failed: null, reading: false, problem: null,
        limits: [{ label: "Weekly", state: "read", percent: 96, resets_at: "2026-12-08T15:00:00Z", resets_on: null, past_threshold: true }, { label: "5-hour", state: "not_reported", percent: null }] },
      { agent_name: "Cursor CLI", tag: "not_used", slot: null, identity: "sam@acme.example", plan: "Pro", usage: "unknown", threshold: null, billing: "Cursor plan. On-demand spending is off.", read_at: "2026-12-05T15:05:00Z",
        failed: { at: "2026-12-05T15:05:00Z", last_good_at: "2026-12-05T14:00:00Z" }, limits: [{ label: "Cursor models", state: "unknown" }, { label: "Other models", state: "unknown" }] },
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
      "Cursor CLI · Not used by this run · sam@acme.example · Pro",
      "  Cursor models Unknown",
      "  Other models Unknown",
      "  Cursor plan. On-demand spending is off.",
      "  Usage could not be read at 2026-12-05T15:05:00Z. The last reading was at 2026-12-05T14:00:00Z.",
      "Codex · Fallback 1",
      "  Codex isn't signed in.",
    ].join("\n"));
  });

  it("says why the limits read Unknown, beneath them", () => {
    expect(accountsText([{ agent_name: "Cursor CLI", tag: "not_used", slot: null, usage: "unknown", usage_problem: "Reading Cursor's usage needs `tmux`, which isn't installed.", limits: [{ label: "Cursor models", state: "unknown" }, { label: "Other models", state: "unknown" }] }]))
      .toBe("Accounts\nCursor CLI · Not used by this run\n  Cursor models Unknown\n  Other models Unknown\n  Reading Cursor's usage needs `tmux`, which isn't installed.");
  });

  it("reports the reason in the entry's data as usage_problem, null when there is none", () => {
    const base = { id: "cursor:", agentId: "cursor" as const, agent: "Cursor CLI", tag: "not_used" as const, usage: "unknown" as const, limits: [] };
    expect(publicAccountEntry({ ...base, usageProblem: "Cursor's usage panel doesn't name its pools yet, so Kiln can't read them." })).toMatchObject({ usage_problem: "Cursor's usage panel doesn't name its pools yet, so Kiln can't read them." });
    expect(publicAccountEntry(base)).toMatchObject({ usage_problem: null });
  });

  it("prints nothing without accounts, as with no live controller", () => {
    expect(accountsText(undefined)).toBeUndefined();
  });
});
