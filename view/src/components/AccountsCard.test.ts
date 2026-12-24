// Kiln Accounts and Usage, the Accounts card as a run's pages draw it (mockups 1 to 4 and 10 A to
// D): AC-ACCT-01 to 06, AC-NEXT-01 to 03, AC-READ-01 and 02, AC-PAY-01. The server decides every
// fact in `accounts`; these read what the page draws of them. The separate-charges warning and
// its acceptance carry over the coverage of the billing card they replace (Kiln Home Status and
// Navigation AC-BILL-02, AC-BILL-06).
process.env.TZ = "America/New_York";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import AccountsCard from "./AccountsCard.svelte";
import AccountEntry from "./AccountEntry.svelte";
import type { AccountEntry as Entry, AccountsView } from "../../../src/engine/accounts-view.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { billingHeading, type BillingCard } from "../../../src/billing/cards.js";
import { accountsSample, API_CARD, documentsFoundSnapshot, pausedSnapshot, runningSnapshot, RUNNING_NOW, type AccountsState } from "../../../src/test-support/sample-snapshots.js";
import { defaultsEntries, failedLine, handedOverLine, headlineLine, nextLine, pickerHeadline, resetDay, tagText, thresholdLine } from "../lib/accounts.js";
import { antigravityAccountOf, attemptOutcome } from "../../../src/agents/metadata.js";
import { accountReadingOf } from "../../../src/engine/account-readings.js";
import { buildAccounts } from "../../../src/engine/accounts.js";

/**
 * Antigravity CLI's entry as the server builds it from a reading of a Google AI Pro account: the Gemini pair at
 * `gemini` percent, the Claude and GPT pair at `other` (Kiln Antigravity CLI AC-LIMIT-02, AC-RUN-02).
 */
function antigravityEntry(gemini: number, other: number): Entry {
  const AT = "2026-12-17T16:30:00.000Z";
  const limit = (id: string, kind: string, label: string, group: "gemini" | "claude_gpt", percent: number) =>
    ({ id, kind, label, group, models: group === "gemini" ? ["gemini-neon", "gemini-4-neon"] : ["claude-opus", "claude-opus-5-5"], percent });
  const account = antigravityAccountOf({ at: AT, startedAt: AT, installed: true, version: "1.5.32", email: "sam@example.com", authMethod: "consumer", plan: "Google AI Pro", tier: "g1-pro-tier", accountKind: "personal",
    config: { aiCredits: "off", toolPermission: "request-review" },
    limits: [limit("gemini-5h", "antigravity_gemini_5h", "5-hour · Gemini", "gemini", gemini), limit("gemini-weekly", "antigravity_gemini_weekly", "Weekly · Gemini", "gemini", gemini - 2),
      limit("3p-5h", "antigravity_claude_gpt_5h", "5-hour · Claude and GPT", "claude_gpt", other), limit("3p-weekly", "antigravity_claude_gpt_weekly", "Weekly · Claude and GPT", "claude_gpt", other)] });
  const outcome = attemptOutcome("antigravity", account);
  const reading = accountReadingOf("antigravity", { account, at: AT, outcome, lastGood: { at: AT, account } }, { needed: false, reading: false });
  return buildAccounts({ readings: [reading], installed: ["antigravity"], needed: [], problems: {}, models: {}, policy: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80, antigravity: 95 }, paused: false, refreshing: false }, [])
    .entries.find(one => one.agentId === "antigravity")!;
}

const html = (accounts: AccountsView, options: { snapshot?: Snapshot; connected?: boolean } = {}) => {
  const snapshot = options.snapshot ?? runningSnapshot();
  snapshot.accounts = accounts;
  return render(AccountsCard, { props: { snapshot, connected: options.connected ?? true, now: RUNNING_NOW } }).body.replace(/<!--[\s\S]*?-->/g, "");
};
const sample = (state: AccountsState, options?: { snapshot?: Snapshot; connected?: boolean }) => html(accountsSample(state), options);
/** Markup without its tooltips, which stay hidden until pointed at, focused or pressed (Cursor CLI's Always-approve tag, AC-RUN-08). */
const shown = (body: string) => body.replace(/<span [^>]*role="tooltip"[^>]*>(?:<span[^>]*>(?:[^<]|<span[^>]*>[^<]*<\/span>)*<\/span>)*<\/span>/g, "");
const all = (body: string) => body.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const words = (body: string) => all(shown(body));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** One entry's markup, by its agent's name in the order the card lists them. */
const entry = (body: string, agent: string) => {
  const parts = body.split(/(?=<div class="acct(?: [^"]*)?" data-account=)/);
  return parts.find((part) => part.includes(`<span class="aname`) && new RegExp(`class="aname[^"]*">${escape(agent)}<`).test(part)) ?? "";
};
const order = (body: string) => [...body.matchAll(/class="aname[^"]*">([^<]+)</g)].map((match) => match[1]);

describe("the card's heading and its one Refresh (AC-ACCT-01, AC-ACCT-06)", () => {
  it("is headed Accounts with how long ago they were read and one Refresh, usable while connected", () => {
    const body = sample("near_limit");
    expect(words(body)).toMatch(/^Accounts Read 2 min ago Refresh /);
    expect(body.match(/>Refresh<\/button>/g)).toHaveLength(1);
    expect(body).toMatch(/<button type="button" class="linkbtn[^"]*" data-refresh(?![^>]*disabled)[^>]*>Refresh</);
    expect(words(body)).not.toMatch(/Recheck billing|Refresh Codex information|Refresh Cursor information|Refresh agent information/);
  });

  it("disables Refresh while the page isn't connected", () => {
    expect(sample("near_limit", { connected: false })).toMatch(/data-refresh[^>]*disabled/);
  });

  it("says Reading usage in place of the time and Refresh while a Refresh's reads are in flight (mockup 10 B)", () => {
    const body = sample("reading");
    expect(words(body)).toMatch(/^Accounts Reading usage Claude Code In use now/);
    expect(body).toContain('role="status"');
    expect(body).not.toContain("data-refresh");
    expect(words(body)).not.toContain("Read 2 min ago");
    // When disconnected, the Reading usage spinner stops and Refresh stays disabled (Kiln Run It Again AC-LIVE-01).
    const lost = sample("reading", { connected: false });
    expect(words(lost)).not.toContain("Reading usage");
    expect(lost).not.toMatch(/class="[^"]*\bspin\b/);
    expect(lost).toMatch(/data-refresh[^>]*disabled/);
  });

  it("says the accounts haven't been read before any entry has a reading", () => {
    expect(words(html({ reading: false, entries: [] }))).toBe("Accounts Not read yet Refresh");
  });
});

describe("tags and order (AC-ACCT-02)", () => {
  it("names each tag as the PRD's table does", () => {
    expect(tagText({ tag: "in_use" })).toBe("In use now");
    expect(tagText({ tag: "first_choice" })).toBe("First choice");
    expect(tagText({ tag: "fallback", slot: 1 })).toBe("Fallback 1");
    expect(tagText({ tag: "fallback", slot: 2 })).toBe("Fallback 2");
    expect(tagText({ tag: "used_later" })).toBe("Used later");
    expect(tagText({ tag: "not_used" })).toBe("Not used by this run");
  });

  it("draws the entries in the order the server gives, each with its tag, the one in use marked", () => {
    const body = sample("fallback_in_use");
    expect(order(body)).toEqual(["Codex", "Claude Code", "Cursor CLI"]);
    expect(words(body)).toMatch(/Codex In use now .* Claude Code First choice .* Cursor CLI Always-approve Not used by this run/);
    expect(entry(body, "Codex")).toMatch(/class="tag[^"]* on/);
    expect(entry(body, "Cursor CLI")).toMatch(/class="tag[^"]* dash/);
    const later: Entry = { ...accountsSample("near_limit").entries[1]!, tag: "used_later" };
    expect(words(html({ reading: false, entries: [later] }))).toContain("Codex Used later");
    // An account the run uses later is drawn in full, as every entry of an account the run uses is (AC-ACCT-03).
    const laterBody = html({ reading: false, entries: [later] });
    expect(laterBody.match(/role="meter"/g)?.length).toBe(later.limits.filter(limit => limit.state === "read").length);
    expect(later.limits.length).toBeGreaterThan(0);
    expect(words(laterBody)).not.toContain("Show usage");
    expect(words(sample("near_limit"))).toContain("Codex Fallback 1");
  });
});

describe("a full entry (AC-ACCT-03, AC-READ-01)", () => {
  it("shows the identity and plan, each limit with its percent, meter and reset, and the billing line", () => {
    const claude = words(entry(sample("near_limit"), "Claude Code"));
    expect(claude).toContain("Claude Code In use now sam@acme.example · Max plan");
    expect(claude).toContain("Weekly resets in 3d 84%");
    expect(claude).toContain("Weekly · Fable resets in 3d 13%");
    expect(claude).toContain("Claude subscription. Usage credits apply past the plan allowance. Details");
    expect(entry(sample("near_limit"), "Codex")).toMatch(/role="meter" aria-label="5-hour used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="12"/);
    expect(words(entry(sample("near_limit"), "Codex"))).toContain("5-hour resets in 2h 10m 12%");
  });

  it("marks a limit at 80% or above", () => {
    const claude = entry(sample("near_limit"), "Claude Code");
    expect(claude).toMatch(/class="lpct[^"]* near[^"]*">84%/);
    expect(claude).toMatch(/aria-valuenow="84"><span class="fill[^"]* near/);
    expect(claude).not.toMatch(/class="lpct[^"]* near[^"]*">13%/);
  });

  it("shows Cursor CLI's monthly limit with its meter and reset, and its on-demand setting in the billing line", () => {
    const body = html({ reading: false, entries: [{ ...accountsSample("near_limit").entries[2]!, tag: "first_choice" }] });
    expect(words(body)).toContain("Cursor models resets in 14d 64%");
    expect(body.match(/role="meter"/g)).toHaveLength(1);
    expect(words(body)).toContain("Cursor plan. On-demand spending is off.");
    expect(words(body)).not.toMatch(/\$\d/);
  });

  it("says a limit the provider doesn't report is Not reported, with no meter", () => {
    const claude = entry(sample("near_limit"), "Claude Code");
    const fiveHour = /<div class="limit[^"]*" data-limit="5-hour"[\s\S]*?<\/div>\s*<\/div>/.exec(claude)![0];
    expect(words(fiveHour)).toBe("5-hour Not reported");
    expect(fiveHour).not.toMatch(/role="meter"|%/);
  });

  it("says why a needed agent can't be used, in its entry", () => {
    expect(words(entry(sample("needed_signed_out"), "Codex"))).toContain("Codex Fallback 1 Codex isn't signed in. Run codex login in a terminal, then press Refresh.");
  });
});

describe("a reading Kiln couldn't get (AC-READ-02)", () => {
  it("says Usage unknown on the one line, never 0%", () => {
    const cursor = entry(sample("reading_failed"), "Cursor CLI");
    expect(words(cursor)).toBe("Cursor CLI Always-approve Not used by this run Usage unknown Show usage");
    expect(cursor).not.toMatch(/\d%/);
  });

  it("opened, says Unknown with no meter and no percent for its limit, when it failed and when the last good reading was", () => {
    const failed = accountsSample("reading_failed").entries[2]!;
    const body = html({ reading: false, entries: [{ ...failed, tag: "fallback", slot: 2 }] });
    expect(words(body)).toContain("Cursor models Unknown");
    expect(body).not.toMatch(/role="meter"|\d%/);
    expect(words(body)).toContain("Usage could not be read at 9:12 AM. The last reading was yesterday at 3:20 PM.");
    expect(failedLine({ at: "2026-10-17T13:12:00Z" }, new Date(RUNNING_NOW))).toBe("Usage could not be read at 9:12 AM. Kiln has no earlier reading.");
  });
});

describe("why a limit reads Unknown (AC-READ-01)", () => {
  it("draws the reason quietly under the limits of a full entry, with its code in code type", () => {
    const failed = accountsSample("reading_failed").entries[2]!;
    const unfailed = { ...failed };
    delete unfailed.failed;
    const body = html({ reading: false, entries: [{ ...unfailed, tag: "fallback", slot: 2, usageProblem: "Kiln couldn't read Cursor's usage from `agent usage --json`." }] });
    expect(words(body)).toContain("Cursor models Unknown Kiln couldn't read Cursor's usage from agent usage --json .");
    expect(body).toMatch(/<p class="quiet[^"]*" data-usage-problem="">Kiln couldn't read Cursor's usage from <span class="code-inline">agent usage --json<\/span>/);
    // An entry with no reason draws no note.
    expect(html({ reading: false, entries: [{ ...unfailed, tag: "fallback", slot: 2 }] })).not.toContain("data-usage-problem");
  });
});

describe("the Accounts card on Model defaults (AC-VIEW-05)", () => {
  const onDefaults = (accounts: AccountsView, thresholds?: Record<string, number>, disabled = false) => {
    const snapshot = runningSnapshot();
    snapshot.accounts = accounts;
    return render(AccountsCard, { props: { snapshot, connected: true, now: RUNNING_NOW, defaults: { thresholds, disabled } } }).body.replace(/<!--[\s\S]*?-->/g, "");
  };

  it("lists every agent in a fixed order, Claude Code then Codex then Cursor CLI, whatever the run's order", () => {
    // The run's card leads with the account in use; Model defaults' never reorders.
    expect(order(onDefaults(accountsSample("fallback_in_use"), { claude_code: 95, codex: 95, cursor: 80 }))).toEqual(["Claude Code", "Codex", "Cursor CLI"]);
  });

  it("draws every entry in full with no tag, no next-step line, no billing line and no Details", () => {
    const body = onDefaults(accountsSample("near_limit"), { claude_code: 95, codex: 95, cursor: 80 });
    expect(body).not.toContain("data-tag");
    expect(words(body)).not.toMatch(/In use now|Fallback 1|Not used by this run|Show usage|Details|Claude subscription|ChatGPT plan|Cursor plan|close to|next phase/);
    expect(words(entry(body, "Claude Code"))).toMatch(/^Claude Code sam@acme\.example · Max plan Weekly resets in 3d 84%/);
    expect(body).toMatch(/<div class="grid[ "]/);
  });

  it("marks each read limit at the thresholds in view and names each agent's, past at or above it", () => {
    const body = onDefaults(accountsSample("near_limit"), { claude_code: 80, codex: 95, cursor: 80 });
    expect(words(entry(body, "Claude Code"))).toContain("Falls back at 80%");
    expect(words(entry(body, "Cursor CLI"))).toContain("Falls back at 80%");
    expect(entry(body, "Claude Code")).toMatch(/class="tick[^"]* past" data-threshold="80"/);
    expect(entry(body, "Codex")).toMatch(/data-threshold="95"/);
    expect(entry(body, "Codex")).not.toMatch(/class="tick[^"]* past"/);
  });

  it("carries no mark under Never, Always or one model, when no thresholds are in view", () => {
    const body = onDefaults(accountsSample("near_limit"), undefined);
    expect(body).not.toMatch(/class="tick/);
    expect(words(body)).not.toContain("Falls back at");
  });

  it("says an account charged separately has no limit to read, without the separate-charges warning", () => {
    const body = onDefaults(accountsSample("separate_charges"), { claude_code: 95, codex: 95, cursor: 80 });
    expect(words(entry(body, "Claude Code"))).toBe("Claude Code Organization acme-engineering · Anthropic API key Charged separately from a subscription, so there is no usage limit to read.");
  });

  it("says when a failed reading failed and when the last one was", () => {
    expect(words(entry(onDefaults(accountsSample("reading_failed"), { claude_code: 95, codex: 95, cursor: 80 }), "Cursor CLI"))).toMatch(/Usage could not be read at .*The last reading was/);
  });

  it("pins every limit of every agent, each with its reset and percent, and its threshold line (AC-DEFAULTS-01)", () => {
    const body = onDefaults(accountsSample("near_limit"), { claude_code: 95, codex: 95, cursor: 80 });
    expect(words(entry(body, "Claude Code"))).toBe("Claude Code sam@acme.example · Max plan Weekly resets in 3d 84% Weekly · Fable resets in 3d 13% 5-hour Not reported Falls back at 95%");
    expect(words(entry(body, "Codex"))).toBe("Codex sam@acme.example · Pro plan 5-hour resets in 2h 10m 12% Weekly resets in 5d 31% Falls back at 95%");
    expect(words(entry(body, "Cursor CLI"))).toBe("Cursor CLI Always-approve sam@acme.example · Pro plan Cursor models resets in 14d 64% Other models Not reported Falls back at 80%");
    expect(entry(body, "Codex").match(/role="meter"/g)).toHaveLength(2);
    expect(entry(body, "Cursor CLI").match(/role="meter"/g)).toHaveLength(1);
  });

  it("says a limit the provider doesn't report is Not reported, and the limit of a failed reading Unknown, with no meter and no percent (AC-DEFAULTS-01, AC-READ-02)", () => {
    const thresholds = { claude_code: 95, codex: 95, cursor: 80 };
    const claude = entry(onDefaults(accountsSample("near_limit"), thresholds), "Claude Code");
    const fiveHour = /<div class="limit[^"]*" data-limit="5-hour"[\s\S]*?<\/div>\s*<\/div>/.exec(claude)![0];
    expect(words(fiveHour)).toBe("5-hour Not reported");
    expect(fiveHour).not.toMatch(/role="meter"|%/);
    const cursor = entry(onDefaults(accountsSample("reading_failed"), thresholds), "Cursor CLI");
    expect(words(cursor)).toContain("Cursor models Unknown");
    expect(cursor).not.toMatch(/role="meter"|\d%/);
    expect(cursor).not.toMatch(/class="tick/);
  });

  it("disables its Refresh while a save is in flight", () => {
    expect(onDefaults(accountsSample("near_limit"), undefined, true)).toMatch(/data-refresh[^>]*disabled/);
  });

  it("takes each entry's threshold from the view, never from the run, and strips the run's lines", () => {
    const [claude, codex, cursor] = defaultsEntries(accountsSample("near_limit").entries, { codex: 30 });
    expect(claude).not.toHaveProperty("threshold");
    expect(claude).not.toHaveProperty("next");
    expect(codex!.threshold).toBe(30);
    expect(codex!.limits.map(limit => limit.past)).toEqual([undefined, true]);
    expect(cursor).not.toHaveProperty("threshold");
  });

  it("leaves out a run's parallel rule and the figures its phases met, so each agent's own threshold stands (Kiln Parallel Phases AC-THRESH-01)", () => {
    const entries = accountsSample("near_limit").entries.map((one, index) => index === 0 ? { ...one, threshold: 90, rule: { own: 95, maximum: 2 as const, phases: 2 }, phasesHandedOver: [{ started: true, activity: "phase 4", to: { agentId: "codex" as const, agent: "Codex" }, limit: "Weekly", met: 90 }] } : one);
    const [claude] = defaultsEntries(entries, { claude_code: 95 });
    expect(claude).not.toHaveProperty("rule");
    expect(claude).not.toHaveProperty("phasesHandedOver");
    expect(claude!.threshold).toBe(95);
    const body = words(render(AccountEntry, { props: { entry: claude!, now: RUNNING_NOW, connected: true, closeToLimit: "", launched: true } }).body);
    expect(body).toContain("Falls back at 95%");
    expect(body).not.toMatch(/while two phases|it met/);
  });
});

describe("the picker's headline and the threshold line (AC-DEFAULTS-04, AC-THRESH-05)", () => {
  const [claude, codex, cursor] = accountsSample("near_limit").entries;
  it("is the account's highest reading for an agent not chosen", () => {
    expect(pickerHeadline(claude)).toEqual({ text: "Weekly 84% used", percent: 84, near: true });
    expect(pickerHeadline(codex)).toEqual({ text: "Weekly 31% used", percent: 31, near: false });
    expect(pickerHeadline(undefined)).toEqual({ text: "Usage is unknown" });
    expect(pickerHeadline({ usage: "separate", limits: [] })).toEqual({ text: "Charged separately" });
  });

  it("follows the chosen model on Antigravity CLI: a Gemini model shows the Gemini pair, a Claude model the Claude and GPT pair (Kiln Antigravity CLI AC-LIMIT-02)", () => {
    const antigravity = antigravityEntry(40, 100);
    expect(pickerHeadline(antigravity, "gemini-neon")).toEqual({ text: "5-hour · Gemini 40% used", percent: 40, near: false });
    expect(pickerHeadline(antigravity, "claude-opus")).toEqual({ text: "5-hour · Claude and GPT 100% used", percent: 100, near: true });
    expect(pickerHeadline(antigravityEntry(97, 12), "claude-opus").text).toBe("5-hour · Claude and GPT 12% used");
  });

  it("follows the chosen model: a Codex limit for one model counts only for it, and Cursor's limit counts for Composer, leaving another provider's model unknown", () => {
    const scoped = { ...codex!, limits: [...codex!.limits, { label: "Weekly · Astra", state: "read" as const, percent: 77, near: false, modelSlug: "gpt-6.2-astra" }] };
    expect(pickerHeadline(scoped, "gpt-6.2-astra").text).toBe("Weekly · Astra 77% used");
    expect(pickerHeadline(scoped, "gpt-6.2-sol").text).toBe("Weekly 31% used");
    expect(pickerHeadline(cursor, "composer-2.5").text).toBe("Cursor models 64% used");
    expect(pickerHeadline(cursor, "claude-opus-4-8").text).toBe("Usage is unknown");
    // The Claude Code limit for one model counts only for that model.
    expect(pickerHeadline(claude, "claude-fable-5").text).toBe("Weekly 84% used");
  });

  it("gives the plan and reading beside a threshold, and says the next launch may go to a fallback once the threshold is at or below it", () => {
    expect(thresholdLine(claude, 95)).toBe("Max plan · Weekly at 84% now");
    // The first percentage above the reading says nothing of a fallback; the reading itself does.
    expect(thresholdLine(claude, 85)).toBe("Max plan · Weekly at 84% now");
    expect(thresholdLine(claude, 84)).toBe("Max plan · Weekly at 84% now, so its next launch may go to a fallback");
    expect(thresholdLine(claude, 50)).toBe("Max plan · Weekly at 84% now, so its next launch may go to a fallback");
    expect(thresholdLine({ usage: "separate", plan: "Anthropic API key" }, 95)).toBe("Anthropic API key · no usage limit to read");
    expect(thresholdLine({ usage: "unknown", plan: "Pro plan" }, 80)).toBe("Pro plan · usage unknown");
  });
});

describe("an account the run doesn't use is one line (AC-ACCT-04)", () => {
  it("shows the agent, its tag and its highest reading with that limit's reset, and Show usage", () => {
    const cursor = entry(sample("near_limit"), "Cursor CLI");
    expect(words(cursor)).toBe("Cursor CLI Always-approve Not used by this run Cursor models 64% used, resets in 14d Show usage");
    expect(cursor).not.toMatch(/role="meter"/);
    expect(cursor).toMatch(/aria-expanded="false"[^>]*>Show usage/);
    expect(words(entry(sample("fallback_never"), "Codex"))).toBe("Codex Not used by this run Weekly 31% used, resets in 5d Show usage");
  });

  it("says the account is charged separately when it carries no warning", () => {
    const separate: Entry = { id: "claude_code:api", agentId: "claude_code", agent: "Claude Code", tag: "not_used", usage: "separate", limits: [], billing: { ...API_CARD } };
    delete separate.billing!.separate;
    expect(words(html({ reading: false, entries: [separate] }))).toBe("Accounts Not read yet Refresh Claude Code Not used by this run Charged separately from a subscription Show usage");
  });

  it("says an agent with no account to read isn't installed or isn't signed in, how to fix it, and that a Refresh is reading it, with no Show usage (AC-ACCT-01)", () => {
    const codex: Entry = { id: "codex:", agentId: "codex", agent: "Codex", tag: "not_used", usage: "none", limits: [], reading: true, noAccount: { reason: "signed_out", remedy: "Run `codex login` in a terminal, then press Refresh in the Accounts card." } };
    const cursor: Entry = { id: "cursor:", agentId: "cursor", agent: "Cursor CLI", tag: "not_used", usage: "none", limits: [], noAccount: { reason: "not_installed", remedy: "Install the Cursor CLI on PATH and sign in with agent login, then press Refresh in the Accounts card." } };
    const body = html({ reading: true, entries: [codex, cursor] });
    expect(words(entry(body, "Codex"))).toBe("Codex Not used by this run Not signed in. Run codex login in a terminal, then press Refresh in the Accounts card. Reading…");
    expect(entry(body, "Codex")).toMatch(/class="code-inline">codex login</);
    expect(words(entry(body, "Cursor CLI"))).toBe("Cursor CLI Always-approve Not used by this run Not installed. Install the Cursor CLI on PATH and sign in with agent login, then press Refresh in the Accounts card.");
    expect(body).not.toMatch(/Show usage|Details/);
  });

  it("words its line from the headline", () => {
    const now = new Date(RUNNING_NOW);
    expect(headlineLine({ usage: "read", headline: { label: "Other models", percent: 64, resetsOn: "2026-12-14" } }, now)).toBe("Other models 64% used, resets Dec 14");
    expect(headlineLine({ usage: "read", headline: { label: "Weekly", percent: 31 } }, now)).toBe("Weekly 31% used");
    expect(headlineLine({ usage: "unknown" }, now)).toBe("Usage unknown");
    expect(resetDay("2026-12-14")).toBe("Dec 14");
    expect(resetDay("the 14th")).toBe("the 14th");
  });
});

// Show usage, Hide usage and Details are the page's own state: the server render draws them closed,
// so their opened forms are the entry drawn with that state set, as pressing them sets it.
const opened = (one: Entry, state: { opened?: boolean; details?: boolean }, snapshot: Snapshot = runningSnapshot()) =>
  render(AccountEntry, { props: { entry: one, now: RUNNING_NOW, connected: true, closeToLimit: "", launched: snapshot.feature.state !== "not_started", ...state } }).body.replace(/<!--[\s\S]*?-->/g, "");

describe("Show usage and Hide usage (AC-ACCT-04)", () => {
  it("opens the full entry in place, headed by the identity and Hide usage, and Hide usage closes it", () => {
    const cursor = accountsSample("near_limit").entries[2]!;
    const body = opened(cursor, { opened: true });
    expect(words(body)).toBe("Cursor CLI Always-approve Not used by this run sam@acme.example · Pro plan Hide usage Cursor models resets in 14d 64% Other models Not reported Falls back at 80% Cursor plan. On-demand spending is off. Details");
    expect(body).toMatch(/aria-expanded="true"[^>]*>Hide usage/);
    expect(body.match(/role="meter"/g)).toHaveLength(1);
    expect(words(opened(cursor, { opened: false }))).toBe("Cursor CLI Always-approve Not used by this run Cursor models 64% used, resets in 14d Show usage");
  });

  it("opened on a failed reading, shows its limit Unknown and when it failed (mockup 10 A)", () => {
    const body = opened(accountsSample("reading_failed").entries[2]!, { opened: true });
    expect(words(body)).toBe("Cursor CLI Always-approve Not used by this run sam@acme.example · Pro plan Hide usage Cursor models Unknown Usage could not be read at 9:12 AM. The last reading was yesterday at 3:20 PM. Cursor plan. On-demand spending is off. Details");
  });
});

describe("the threshold on each meter (AC-NEXT-01)", () => {
  it("marks each read limit at its agent's threshold and names it beneath the limits", () => {
    const claude = entry(sample("near_limit"), "Claude Code");
    expect(claude.match(/<span class="tick[^"]*" data-threshold="95" style="left: calc\(95% - 1px\);?"><\/span>/g)).toHaveLength(2);
    expect(words(claude)).toContain("Falls back at 95%");
    expect(words(entry(sample("near_limit"), "Codex"))).toContain("Falls back at 95%");
  });

  it("marks a limit at or above its threshold as past it", () => {
    const claude = entry(sample("fallback_in_use"), "Claude Code");
    expect(claude).toMatch(/data-limit="Weekly" data-state="read" data-past=""/);
    expect(claude).toMatch(/aria-label="Weekly used, past its 95% threshold"/);
    expect(claude).toMatch(/class="tick[^"]* past/);
    expect(claude).not.toMatch(/data-limit="Weekly · Fable"[^>]*data-past/);
  });

  it("carries no mark and names no threshold while the entry has none", () => {
    const body = sample("fallback_never");
    expect(body).not.toContain('class="tick');
    expect(words(body)).not.toContain("Falls back at");
  });
});

describe("what happens next (AC-NEXT-02)", () => {
  it("says the account in use is close to its threshold and where the next phase starts past it", () => {
    expect(words(entry(sample("near_limit"), "Claude Code"))).toContain("Falls back at 95% Close to its threshold. Past it, the next phase starts on Codex.");
    expect(words(entry(sample("near_limit"), "Codex"))).not.toMatch(/Close to|Past its/);
  });

  it("names the first activity before Start (mockup 10 C)", () => {
    const body = sample("before_start", { snapshot: documentsFoundSnapshot() });
    expect(words(entry(body, "Claude Code"))).toContain("Claude Code First choice");
    expect(words(entry(body, "Claude Code"))).toContain("Close to its threshold. Past it, the preflight starts on Codex.");
  });

  it("keeps a close limit's line under Never, Always or one model, as each page said it", () => {
    expect(words(entry(sample("fallback_never"), "Claude Code"))).toContain("Close to the limit. Pause after this phase to switch accounts.");
    expect(words(entry(sample("fallback_never", { snapshot: pausedSnapshot() }), "Claude Code"))).toContain("Close to the limit. Switch accounts before you start the next phase.");
    expect(words(entry(sample("fallback_never", { snapshot: documentsFoundSnapshot() }), "Claude Code"))).toContain("Close to the limit. Sign in to another account before starting.");
  });

  it("words past, stays, and a line with nothing next", () => {
    const lead = { agent: "Claude Code" };
    expect(nextLine({ ...lead, next: { state: "past", limit: "Weekly", activity: "phase 4", to: { agentId: "codex", agent: "Codex" } } }, "")).toBe("Past its threshold. Phase 4 starts on Codex.");
    expect(nextLine({ ...lead, next: { state: "close", limit: "Weekly", activity: "the next phase", stays: true } }, "")).toBe("Close to its threshold. Past it, the next phase stays on Claude Code.");
    expect(nextLine({ ...lead, next: { state: "past", limit: "Weekly", activity: "phase 4", stays: true } }, "")).toBe("Past its threshold. Phase 4 stays on Claude Code.");
    expect(nextLine({ ...lead, next: { state: "close", limit: "Weekly" } }, "")).toBe("Close to its threshold.");
    expect(nextLine({ ...lead, next: { state: "past", limit: "Weekly" } }, "")).toBe("Past its threshold.");
    expect(nextLine({ ...lead, next: { state: "close_to_limit", limit: "Weekly" } }, "Close to the limit.")).toBe("Close to the limit.");
    expect(nextLine(lead, "")).toBeUndefined();
  });
});

describe("a fallback in use (AC-NEXT-03)", () => {
  it("says on the first choice's entry that it is past its threshold until the limit resets, and which phase started on the fallback", () => {
    expect(words(entry(sample("fallback_in_use"), "Claude Code"))).toContain("Falls back at 95% Past its threshold until Weekly resets in 3d. Phase 4 started on Codex.");
  });

  it("says it in the future tense while nothing is in use and the next phase will start on the fallback", () => {
    const body = sample("starts_on_fallback");
    expect(order(body)).toEqual(["Codex", "Claude Code", "Cursor CLI"]);
    expect(words(entry(body, "Claude Code"))).toContain("Past its threshold until Weekly resets in 3d. Phase 4 starts on Codex.");
  });

  it("says only which activity started where once the limit no longer reads past its threshold", () => {
    expect(handedOverLine({ started: true, activity: "phase 4", to: { agentId: "codex", agent: "Codex" } }, new Date(RUNNING_NOW))).toBe("Phase 4 started on Codex.");
  });

  it("names the limit when it has no reset, or its reset has passed", () => {
    const now = new Date(RUNNING_NOW);
    const handedOver = { started: true, activity: "phase 4", to: { agentId: "codex" as const, agent: "Codex" }, limit: "Weekly" };
    expect(handedOverLine(handedOver, now)).toBe("Past its threshold on Weekly. Phase 4 started on Codex.");
    expect(handedOverLine({ ...handedOver, resetsAt: new Date(now.getTime() - 60_000).toISOString() }, now)).toBe("Past its threshold on Weekly. Phase 4 started on Codex.");
  });
});

describe("Details (AC-ACCT-05)", () => {
  it("is closed until pressed, on every full entry", () => {
    const body = sample("near_limit");
    expect(body).not.toContain("data-details");
    expect(body.match(/aria-expanded="false"[^>]*>Details</g)).toHaveLength(2);
  });

  it("holds the identifiers, the credits, the billing at the last launch in this run and the provider's usage settings", () => {
    const claude = accountsSample("near_limit").entries[0]!;
    const body = opened(claude, { details: true });
    expect(body).toMatch(/aria-expanded="true"[^>]*>Hide details/);
    const facts = words(/<div class="facts[^"]*" data-details[\s\S]*?<\/div>/.exec(body)![0]);
    expect(facts).toBe("Organization 7c1e04b2-5d3a-4f8e-9b61-2a0d4c7e9f13 Usage credits On. Your account's spending limits apply. Billing at the last launch Claude subscription, Max plan, sam@acme.example, organization 7c1e04b2-5d3a-4f8e-9b61-2a0d4c7e9f13, read 7:04 AM. Settings are checked before the next launch. Claude usage settings ↗");
    expect(body).toContain('href="https://claude.ai/settings/usage"');
    const codex = words(opened(accountsSample("near_limit").entries[1]!, { details: true }));
    expect(codex).toContain("Workspace credits [workspace] 58,906 · workspace account ws-acme · read 11:45 AM");
    expect(codex).toContain("ChatGPT usage settings ↗");
    // Disconnected, the billing card's facts are last known, as the card said before the Accounts card.
    const offline = words(render(AccountEntry, { props: { entry: accountsSample("near_limit").entries[1]!, now: RUNNING_NOW, connected: false, closeToLimit: "", launched: true, details: true } }).body);
    expect(offline).toContain("Last known workspace credits [workspace] 58,906");
    expect(words(render(AccountEntry, { props: { entry: claude, now: RUNNING_NOW, connected: false, closeToLimit: "", launched: true, details: true } }).body)).toContain("Last known billing at the last launch Claude subscription, Max plan");
    // A run with no billing recorded at its last launch says so rather than showing nothing.
    const noHistory = { ...claude.billing! }; delete noHistory.lastLaunch;
    expect(words(opened({ ...claude, billing: noHistory }, { details: true }))).toContain("Billing at the last launch Billing for the previous run is unavailable.");
    // Before Start, no launch in this run has billing to show.
    expect(words(opened(claude, { details: true }, documentsFoundSnapshot()))).not.toContain("Billing at the last launch");
  });

  it("links Cursor's usage settings", () => {
    const body = opened(accountsSample("near_limit").entries[2]!, { opened: true, details: true });
    const facts = words(/<div class="facts[^"]*" data-details[\s\S]*?<\/div>/.exec(body)![0]);
    expect(facts).toContain("Cursor usage settings ↗");
    expect(body).toContain('href="https://cursor.com/dashboard?tab=spending"');
  });

  it("links the provider's usage settings for an account billed through the Anthropic API that no activity uses", () => {
    const card = { ...API_CARD }; delete card.separate; delete card.held;
    const unused: Entry = { id: card.id, agentId: "claude_code", agent: "Claude Code", tag: "not_used", identity: "Organization acme-engineering", plan: "Anthropic API key", usage: "separate", limits: [], billingLine: "Anthropic API. Billed for each request.", billing: card };
    const body = opened(unused, { opened: true, details: true });
    expect(body).toContain('href="https://platform.claude.com/settings/limits"');
    expect(words(body)).toContain("Anthropic API billing settings ↗");
  });

  it("links the provider's usage settings for an Anthropic API credential Kiln can't qualify", () => {
    const reading = { ...API_CARD.reading! }; delete reading.orgId;
    const card: BillingCard = { id: "claude_code:", agentId: "claude_code", agent: "Claude Code", ...billingHeading(reading), billed: "unknown", unusable: { reason: "Kiln cannot identify the billing organization and contract for this API or cloud credential." }, reading, pending: false };
    const unqualified: Entry = { id: card.id, agentId: "claude_code", agent: "Claude Code", tag: "not_used", usage: "unknown", limits: [], billing: card };
    const body = opened(unqualified, { opened: true, details: true });
    expect(body).toContain('href="https://platform.claude.com/settings/limits"');
    expect(words(body)).toContain("Anthropic API billing settings ↗");
  });

  it("keeps the line on how to switch accounts in the lead entry on Paused", () => {
    const body = render(AccountsCard, { props: { snapshot: pausedSnapshot(), connected: true, now: RUNNING_NOW } }).body;
    expect(words(body)).toContain("To switch accounts, run this in another terminal, then press Start. The next phase uses whichever account is signed in. claude auth login");
    expect(words(sample("near_limit"))).not.toContain("To switch accounts");
  });
});

describe("separate charges in the account that pays (AC-PAY-01)", () => {
  it("draws the paying account in full, with the warning, the activities that wait on the choice and the acceptance, and no limits", () => {
    const claude = entry(sample("separate_charges"), "Claude Code");
    const text = words(claude);
    expect(text).toContain("Claude Code In use now Organization acme-engineering · Anthropic API key");
    expect(text).toContain("Charged separately from a subscription Anthropic bills this API account for each request, from the first one. No spending limit is known.");
    expect(text).toContain("Used by: Phase 4, Phase 5, the audits and the pull request, as First choice. They wait for this choice.");
    expect(text).toContain("The organization owner can check Anthropic Console billing. Open Anthropic API billing settings ↗");
    expect(text).toContain("Allow separate charges for this run");
    expect(text).toContain("No usage limits: charged separately from a subscription.");
    expect(text).toContain("Anthropic API. Billed for each request. Details");
    expect(claude).toMatch(/<input type="checkbox"(?![^>]*\schecked)(?![^>]*\sdisabled)[^>]*>/);
    expect(claude).not.toMatch(/role="meter"/);
    expect(sample("separate_charges").match(/data-separate-charges/g)).toHaveLength(1);
  });

  it("draws it in full whatever its tag", () => {
    const paying = { ...accountsSample("separate_charges").entries[0]!, tag: "not_used" as const };
    const body = html({ reading: false, entries: [paying] });
    expect(body).toContain("data-separate-charges");
    expect(words(body)).not.toContain("Show usage");
  });

  it("says an accepted route holds for this run, ticked, with no way to withdraw it", () => {
    const paying = accountsSample("separate_charges").entries[0]!;
    const accepted: Entry = { ...paying, billing: { ...API_CARD, separate: { ...API_CARD.separate!, accepted: { at: "2026-10-17T15:40:00Z" } } } };
    const body = html({ reading: false, entries: [accepted] });
    expect(words(body)).toContain("Accepted for this run.");
    expect(words(body)).not.toContain("Allow separate charges for this run");
    expect(body).toMatch(/<input type="checkbox"[^>]*checked[^>]*disabled|<input type="checkbox"[^>]*disabled[^>]*checked/);
    expect(words(body)).not.toMatch(/withdraw|revoke/i);
  });

  it("offers no tick while the reading it would accept is not the one Kiln holds, while its account is read, or while disconnected", () => {
    const paying = accountsSample("separate_charges").entries[0]!;
    const stale: Entry = { ...paying, billing: { ...API_CARD, separate: { ...API_CARD.separate!, canAccept: false } } };
    expect(html({ reading: false, entries: [stale] })).toMatch(/<input type="checkbox"[^>]*\sdisabled[^>]*>/);
    expect(html({ reading: true, entries: [{ ...paying, reading: true }] })).toMatch(/<input type="checkbox"[^>]*\sdisabled[^>]*>/);
    expect(html({ reading: false, entries: [paying] }, { connected: false })).toMatch(/<input type="checkbox"[^>]*\sdisabled[^>]*>/);
  });

  it("says why Kiln can't use an account, from its billing card", () => {
    const cursor = accountsSample("near_limit").entries[2]!;
    const unusable: Entry = { ...cursor, tag: "first_choice", billing: { ...cursor.billing!, unusable: { reason: "Kiln cannot identify what this Cursor account charges. Sign in again with cursor-agent login, then recheck." } } };
    const body = html({ reading: false, entries: [unusable] });
    expect(words(body)).toContain("Kiln cannot identify what this Cursor account charges.");
    expect(body).toContain("data-unusable");
  });
});

// Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08: Cursor CLI's entry says Kiln runs it in
// always-approve mode, on a run's card and on Model defaults; the other agents' entries don't.
// Pointing, focusing and pressing are proved in src/server/accounts-show-usage-browser.integration.test.ts.
describe("Cursor CLI's Always-approve tag (Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08)", () => {
  const tagged = (body: string) => [...body.matchAll(/class="aname[^"]*">([^<]+)<\/span><span class="aa[^"]*" data-always-approve/g)].map(match => match[1]);

  it("sits beside Cursor CLI's name and no other, on a run's card and on Model defaults", () => {
    for (const state of ["near_limit", "fallback_in_use"] as const) expect(tagged(sample(state))).toEqual(["Cursor CLI"]);
    const snapshot = runningSnapshot();
    snapshot.accounts = accountsSample("near_limit");
    const defaults = render(AccountsCard, { props: { snapshot, connected: true, now: RUNNING_NOW, defaults: { thresholds: {} } } }).body.replace(/<!--[\s\S]*?-->/g, "");
    expect(tagged(defaults)).toEqual(["Cursor CLI"]);
  });

  it("isn't on Antigravity CLI's entry, which runs without always-approve, on a run's card or on Model defaults (Kiln Antigravity CLI AC-RUN-02)", () => {
    const accounts = accountsSample("near_limit");
    accounts.entries.push({ ...antigravityEntry(40, 12), tag: "fallback", slot: 2 });
    const card = html(accounts);
    expect(order(card)).toContain("Antigravity CLI");
    expect(tagged(card)).toEqual(["Cursor CLI"]);
    expect(entry(card, "Antigravity CLI")).not.toMatch(/data-always-approve|Always-approve/);
    const snapshot = runningSnapshot();
    snapshot.accounts = accounts;
    const defaults = render(AccountsCard, { props: { snapshot, connected: true, now: RUNNING_NOW, defaults: { thresholds: {} } } }).body.replace(/<!--[\s\S]*?-->/g, "");
    expect(order(defaults)).toContain("Antigravity CLI");
    expect(tagged(defaults)).toEqual(["Cursor CLI"]);
  });

  it("carries the explanation, hidden until asked for, with no control that changes the mode", () => {
    const cursor = entry(sample("near_limit"), "Cursor CLI");
    const tag = cursor.slice(cursor.indexOf("data-always-approve"), cursor.indexOf('role="tooltip"') + 600);
    expect(words(tag)).toContain("Always-approve");
    expect(tag).toMatch(/<button type="button" class="info[^"]*" aria-label="Cursor sessions approve their own actions" aria-expanded="false" aria-describedby="(always-approve-[^"]+)"/);
    const described = tag.match(/aria-describedby="([^"]+)"/)![1];
    expect(tag).toContain(`id="${described}" role="tooltip"`);
    expect(all(cursor)).toContain("Cursor sessions approve their own actions Cursor CLI's auto-review stops for a person on some ordinary commands, such as a commit written with $(…) , so an unattended phase would wait at Needs you. Kiln starts Cursor in always-approve mode instead: no Cursor safety review, though Kiln's own checks still apply. A later Kiln release goes back to auto-review once Cursor CLI can approve these commands.");
    expect(cursor).not.toMatch(/<input|<select|Turn off|Use auto-review/i);
  });
});

describe("with phases in parallel (Kiln Parallel Phases AC-THRESH-02, AC-CARD-01; mockups 5 and 15)", () => {
  it("tags an account with how many phases are on it, ticks the threshold in force, and states the rule beneath the limits", () => {
    const view = accountsSample("near_limit");
    const claude = view.entries.find(one => one.agentId === "claude_code")!;
    Object.assign(claude, { phases: 2, threshold: 90, rule: { own: 95, maximum: 2, phases: 2 } });
    const body = entry(html(view), "Claude Code");
    expect(words(body)).toContain("Claude Code In use by 2 phases");
    expect(body).toContain('data-threshold="90"');
    expect(words(body)).toContain("Falls back at 90% while two phases are in progress on it · 95% for one");
  });

  it("names the figure the next phase would meet, and the one a phase that started on a fallback met", () => {
    const lead = { agent: "Claude Code", next: { state: "close" as const, limit: "Weekly", activity: "the next phase", to: { agentId: "codex" as const, agent: "Codex" } } };
    expect(nextLine({ ...lead, next: { ...lead.next, meets: 90, metPast: true } }, "")).toBe("Close to its threshold. The next phase starts on Codex: Weekly is past the 90% it would meet.");
    expect(nextLine({ ...lead, next: { ...lead.next, meets: 90 } }, "")).toBe("Close to its threshold. Past 90%, the next phase starts on Codex.");
    expect(nextLine({ ...lead, next: { ...lead.next, state: "past", meets: 95 } }, "")).toBe("Past its threshold. The next phase still starts on Claude Code: Weekly is below the 95% it would meet.");
    expect(nextLine({ ...lead, next: { ...lead.next, state: "past", meets: 85, metPast: true } }, "")).toBe("Past its threshold. The next phase starts on Codex: Weekly is past the 85% it would meet.");
    expect(handedOverLine({ started: true, activity: "phase 4", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly", met: 90 }, new Date(RUNNING_NOW))).toBe("Phase 4 started on Codex: Weekly was past the 90% it met.");
    expect(tagText({ tag: "in_use", phases: 1 })).toBe("In use now");
  });
});
