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
import SwitchAccountCommand from "./SwitchAccountCommand.svelte";
import type { AccountEntry as Entry, AccountsView } from "../../../src/engine/accounts-view.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { billingHeading, type BillingCard } from "../../../src/billing/cards.js";
import { accountsSample, API_CARD, documentsFoundSnapshot, pausedSnapshot, runningSnapshot, RUNNING_NOW, type AccountsState } from "../../../src/test-support/sample-snapshots.js";
import { defaultsEntries, failedLine, fallsLine, handedOverLine, headlineLine, closenessWords, pickerHeadline, resetDay, tagText, thresholdLine } from "../lib/accounts.js";
import { antigravityAccountOf, attemptOutcome } from "../../../src/agents/metadata.js";
import { accountReadingOf } from "../../../src/engine/account-readings.js";
import { button } from "../test-support/page-parts.js";
import { buildAccounts } from "../../../src/engine/accounts.js";

/**
 * Antigravity CLI's entry as the server builds it from a reading of a Google AI Pro account: the Gemini pair at
 * `gemini` percent, the Claude and GPT pair at `other` (Kiln Antigravity CLI AC-LIMIT-02, AC-RUN-02).
 */
function antigravityEntry(gemini: number, other: number, sandboxProblem?: string): Entry {
  const AT = "2026-12-17T16:30:00.000Z";
  const limit = (id: string, kind: string, label: string, group: "gemini" | "claude_gpt", percent: number) =>
    ({ id, kind, label, group, models: group === "gemini" ? ["gemini-neon", "gemini-4-neon"] : ["claude-opus", "claude-opus-5-5"], percent });
  const account = antigravityAccountOf({ at: AT, startedAt: AT, installed: true, version: "1.5.32", email: "sam@example.com", authMethod: "consumer", plan: "Google AI Pro", tier: "g1-pro-tier", accountKind: "personal",
    config: { aiCredits: "off", toolPermission: "request-review" },
    limits: [limit("gemini-5h", "antigravity_gemini_5h", "5-hour · Gemini", "gemini", gemini), limit("gemini-weekly", "antigravity_gemini_weekly", "Weekly · Gemini", "gemini", gemini - 2),
      limit("3p-5h", "antigravity_claude_gpt_5h", "5-hour · Claude and GPT", "claude_gpt", other), limit("3p-weekly", "antigravity_claude_gpt_weekly", "Weekly · Claude and GPT", "claude_gpt", other)] });
  const outcome = attemptOutcome("antigravity", account);
  const reading = accountReadingOf("antigravity", { account, at: AT, outcome, lastGood: { at: AT, account } }, { needed: false, reading: false, sandboxProblem });
  return buildAccounts({ readings: [reading], installed: ["antigravity"], needed: [], named: [], problems: {}, models: {}, policy: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80, antigravity: 95 }, paused: false, refreshing: false }, [])
    .entries.find(one => one.agentId === "antigravity")!;
}

/** The card with Unused accounts pressed, so each entry is as the server gave it; `every: false` draws it closed, as it opens. */
const html = (accounts: AccountsView, options: { snapshot?: Snapshot; connected?: boolean; every?: boolean } = {}) => {
  const snapshot = options.snapshot ?? runningSnapshot();
  snapshot.accounts = accounts;
  return render(AccountsCard, { props: { snapshot, connected: options.connected ?? true, now: RUNNING_NOW, every: options.every ?? true } }).body.replace(/<!--[\s\S]*?-->/g, "");
};
const sample = (state: AccountsState, options?: { snapshot?: Snapshot; connected?: boolean; every?: boolean }) => html(accountsSample(state), options);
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
    expect(words(body)).toMatch(/^Accounts · % used Read 2 min ago Refresh /);
    expect(body.match(/>Refresh<\/button>/g)).toHaveLength(1);
    expect(body).toMatch(/<button type="button" class="linkbtn[^"]*" data-refresh(?![^>]*disabled)[^>]*>Refresh</);
    expect(words(body)).not.toMatch(/Recheck billing|Refresh Codex information|Refresh Grok Build information|Refresh agent information/);
  });

  it("disables Refresh while the page isn't connected", () => {
    expect(sample("near_limit", { connected: false })).toMatch(/data-refresh[^>]*disabled/);
  });

  it("says Reading usage in place of the time and Refresh while a Refresh's reads are in flight (mockup 10 B)", () => {
    const body = sample("reading");
    expect(words(body)).toMatch(/^Accounts · % used Reading usage Claude Code In use now/);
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
    expect(order(body)).toEqual(["Codex", "Claude Code", "Grok Build"]);
    expect(words(body)).toMatch(/Codex In use now .* Claude Code First choice .* Grok Build Always-approve Not used by this run/);
    expect(entry(body, "Codex")).toMatch(/class="tag[^"]* on/);
    expect(entry(body, "Grok Build")).toMatch(/class="tag[^"]* dash/);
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

  it("shows Grok Build's monthly limit with its meter and reset, and its on-demand setting in the billing line", () => {
    const body = html({ reading: false, entries: [{ ...accountsSample("near_limit").entries[2]!, tag: "first_choice", shown: "in_use" }] });
    expect(words(body)).toContain("Grok Build models resets in 14d 64%");
    expect(body.match(/role="meter"/g)).toHaveLength(1);
    expect(words(body)).toContain("Grok Build plan. On-demand spending is off.");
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
    const cursor = entry(sample("reading_failed"), "Grok Build");
    expect(words(cursor)).toBe("Grok Build Always-approve Not used by this run Usage unknown Show usage Hide unused accounts");
    expect(cursor).not.toMatch(/\d%/);
  });

  it("opened, says Unknown with no meter and no percent for its limit, when it failed and when the last good reading was", () => {
    const failed = accountsSample("reading_failed").entries[2]!;
    const body = html({ reading: false, entries: [{ ...failed, tag: "fallback", shown: "named", slot: 2 }] });
    expect(words(body)).toContain("Grok Build models Unknown");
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
    const body = html({ reading: false, entries: [{ ...unfailed, tag: "fallback", shown: "named", slot: 2, usageProblem: "Kiln couldn't read Grok Build's usage from `agent usage --json`." }] });
    expect(words(body)).toContain("Grok Build models Unknown Kiln couldn't read Grok Build's usage from agent usage --json .");
    expect(body).toMatch(/<p class="quiet[^"]*" data-usage-problem="">Kiln couldn't read Grok Build's usage from <span class="code-inline">agent usage --json<\/span>/);
    // An entry with no reason draws no note.
    expect(html({ reading: false, entries: [{ ...unfailed, tag: "fallback", shown: "named", slot: 2 }] })).not.toContain("data-usage-problem");
  });
});

describe("the Accounts card on Model defaults (AC-VIEW-05)", () => {
  const onDefaults = (accounts: AccountsView, thresholds?: Record<string, number>, disabled = false) => {
    const snapshot = runningSnapshot();
    snapshot.accounts = accounts;
    return render(AccountsCard, { props: { snapshot, connected: true, now: RUNNING_NOW, defaults: { thresholds, roles: { claude_code: "First choice", codex: "Fallback" }, disabled } } }).body.replace(/<!--[\s\S]*?-->/g, "");
  };

  it("lists every agent in a fixed order, Claude Code then Codex then Grok Build, whatever the run's order", () => {
    // The run's card leads with the account in use; Model defaults' never reorders.
    expect(order(onDefaults(accountsSample("fallback_in_use"), { claude_code: 95, codex: 95, cursor: 80 }))).toEqual(["Claude Code", "Codex", "Grok Build"]);
  });

  it("draws every entry in full with its place among the choices, and no tag, next-step line, billing line or Details", () => {
    const body = onDefaults(accountsSample("near_limit"), { claude_code: 95, codex: 95, cursor: 80 });
    expect(body).not.toContain("data-tag");
    expect(words(body)).not.toMatch(/In use now|Fallback 1|Show usage|Details|Claude subscription|ChatGPT plan|Grok Build plan|close to|next phase/);
    expect(words(entry(body, "Claude Code"))).toMatch(/^Claude Code First choice sam@acme\.example · Max plan Weekly resets in 3d 84%/);
    expect(words(entry(body, "Codex"))).toMatch(/^Codex Fallback /);
    expect(words(entry(body, "Grok Build"))).toMatch(/^Grok Build Always-approve Not used /);
    expect(body).toMatch(/<div class="grid[ "]/);
  });

  it("marks each read limit at the thresholds in view and names each agent's, past at or above it", () => {
    const body = onDefaults(accountsSample("near_limit"), { claude_code: 80, codex: 95, cursor: 80 });
    expect(words(entry(body, "Claude Code"))).toContain("Falls back at 80%");
    expect(words(entry(body, "Grok Build"))).toContain("Falls back at 80%");
    expect(entry(body, "Claude Code")).toMatch(/class="tick[^"]* past" data-threshold="80"/);
    expect(entry(body, "Codex")).toMatch(/data-threshold="95"/);
    expect(entry(body, "Codex")).not.toMatch(/class="tick[^"]* past"/);
  });

  it("carries no mark under Never, Always or one model, when no thresholds are in view", () => {
    const body = onDefaults(accountsSample("near_limit"), undefined);
    expect(body).not.toMatch(/class="tick/);
    expect(words(body)).not.toMatch(/Falls back (at|to)/);
  });

  it("says an account charged separately has no limit to read, without the separate-charges warning", () => {
    const body = onDefaults(accountsSample("separate_charges"), { claude_code: 95, codex: 95, cursor: 80 });
    expect(words(entry(body, "Claude Code"))).toBe("Claude Code First choice Organization acme-engineering · Anthropic API key Charged separately from a subscription, so there is no usage limit to read.");
  });

  it("says when a failed reading failed and when the last one was", () => {
    expect(words(entry(onDefaults(accountsSample("reading_failed"), { claude_code: 95, codex: 95, cursor: 80 }), "Grok Build"))).toMatch(/Usage could not be read at .*The last reading was/);
  });

  it("pins every limit of every agent, each with its reset and percent, and its threshold line (AC-DEFAULTS-01)", () => {
    const body = onDefaults(accountsSample("near_limit"), { claude_code: 95, codex: 95, cursor: 80 });
    expect(words(entry(body, "Claude Code"))).toBe("Claude Code First choice sam@acme.example · Max plan Weekly resets in 3d 84% Weekly · Fable resets in 3d 13% 5-hour Not reported Falls back at 95%");
    expect(words(entry(body, "Codex"))).toBe("Codex Fallback sam@acme.example · Pro plan 5-hour resets in 2h 10m 12% Weekly resets in 5d 31% Falls back at 95%");
    expect(words(entry(body, "Grok Build"))).toBe("Grok Build Always-approve Not used sam@acme.example · Pro plan Grok Build models resets in 14d 64% Other models Not reported Falls back at 80%");
    expect(entry(body, "Codex").match(/role="meter"/g)).toHaveLength(2);
    expect(entry(body, "Grok Build").match(/role="meter"/g)).toHaveLength(1);
  });

  it("says a limit the provider doesn't report is Not reported, and the limit of a failed reading Unknown, with no meter and no percent (AC-DEFAULTS-01, AC-READ-02)", () => {
    const thresholds = { claude_code: 95, codex: 95, cursor: 80 };
    const claude = entry(onDefaults(accountsSample("near_limit"), thresholds), "Claude Code");
    const fiveHour = /<div class="limit[^"]*" data-limit="5-hour"[\s\S]*?<\/div>\s*<\/div>/.exec(claude)![0];
    expect(words(fiveHour)).toBe("5-hour Not reported");
    expect(fiveHour).not.toMatch(/role="meter"|%/);
    const cursor = entry(onDefaults(accountsSample("reading_failed"), thresholds), "Grok Build");
    expect(words(cursor)).toContain("Grok Build models Unknown");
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
    const entries = accountsSample("near_limit").entries.map((one, index) => index === 0 ? { ...one, threshold: 90, rule: { own: 95, maximum: 2 as const, phases: 2 }, phasesHandedOver: [{ activity: "phase 4", to: { agentId: "codex" as const, agent: "Codex" }, limit: "Weekly", met: 90 }] } : one);
    const [claude] = defaultsEntries(entries, { claude_code: 95 });
    expect(claude).not.toHaveProperty("rule");
    expect(claude).not.toHaveProperty("phasesHandedOver");
    expect(claude!.threshold).toBe(95);
    const body = words(render(AccountEntry, { props: { entry: claude!, plain: true, now: RUNNING_NOW, connected: true, launched: true } }).body);
    expect(body).toContain("Falls back at 95%");
    expect(body).not.toMatch(/while two phases|it met/);
  });
});

describe("the picker's headline and the threshold line (AC-DEFAULTS-04, AC-THRESH-05)", () => {
  const [claude, codex, cursor] = accountsSample("near_limit").entries;
  it("is the account's highest reading for an agent not chosen", () => {
    expect(pickerHeadline(claude)).toEqual({ text: "Weekly 84% used", near: true });
    expect(pickerHeadline(codex)).toEqual({ text: "Weekly 31% used", near: false });
    expect(pickerHeadline(undefined)).toEqual({ text: "Usage is unknown" });
    expect(pickerHeadline({ usage: "separate", limits: [] })).toEqual({ text: "Charged separately" });
  });

  it("follows the chosen model on Antigravity: a Gemini model shows the Gemini pair, a Claude model the Claude and GPT pair (Kiln Antigravity AC-LIMIT-02)", () => {
    const antigravity = antigravityEntry(40, 100);
    expect(pickerHeadline(antigravity, "gemini-neon")).toEqual({ text: "5-hour · Gemini 40% used", near: false });
    expect(pickerHeadline(antigravity, "claude-opus")).toEqual({ text: "5-hour · Claude and GPT 100% used", near: true });
    expect(pickerHeadline(antigravityEntry(97, 12), "claude-opus").text).toBe("5-hour · Claude and GPT 12% used");
  });

  it("follows the chosen model: a Codex limit for one model counts only for it, and Grok Build's limit counts for Composer, leaving another provider's model unknown", () => {
    const scoped = { ...codex!, limits: [...codex!.limits, { label: "Weekly · Astra", state: "read" as const, percent: 77, near: false, modelSlug: "gpt-6.2-astra" }] };
    expect(pickerHeadline(scoped, "gpt-6.2-astra").text).toBe("Weekly · Astra 77% used");
    expect(pickerHeadline(scoped, "gpt-6.2-sol").text).toBe("Weekly 31% used");
    expect(pickerHeadline(cursor, "composer-2.5").text).toBe("Grok Build models 64% used");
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
    const cursor = entry(sample("near_limit"), "Grok Build");
    expect(words(cursor)).toBe("Grok Build Always-approve Not used by this run Grok Build models 64% used, resets in 14d Show usage Hide unused accounts");
    expect(cursor).not.toMatch(/role="meter"/);
    expect(cursor).toMatch(/aria-expanded="false"[^>]*>Show usage/);
    expect(words(entry(sample("fallback_never"), "Codex"))).toBe("Codex Not used by this run Weekly 31% used, resets in 5d Show usage");
  });

  it("says the account is charged separately when it carries no warning", () => {
    const separate: Entry = { id: "claude_code:api", agentId: "claude_code", agent: "Claude Code", tag: "not_used", shown: "other", usage: "separate", limits: [], billing: { ...API_CARD } };
    delete separate.billing!.separate;
    expect(words(html({ reading: false, entries: [separate] }))).toBe("Accounts · % used Not read yet Refresh Claude Code Not used by this run Charged separately from a subscription Show usage Hide unused accounts");
  });

  it("says an agent with no account to read isn't installed or isn't signed in, how to fix it, and that a Refresh is reading it, with no Show usage (AC-ACCT-01)", () => {
    const codex: Entry = { id: "codex:", agentId: "codex", agent: "Codex", tag: "not_used", shown: "other", usage: "none", limits: [], reading: true, noAccount: { reason: "signed_out", remedy: "Run `codex login` in a terminal, then press Refresh in the Accounts card." } };
    const cursor: Entry = { id: "cursor:", agentId: "cursor", agent: "Grok Build", tag: "not_used", shown: "other", usage: "none", limits: [], noAccount: { reason: "not_installed", remedy: "Install the Grok Build command (agent) on PATH and sign in with agent login, then press Refresh in the Accounts card." } };
    const body = html({ reading: true, entries: [codex, cursor] });
    expect(words(entry(body, "Codex"))).toBe("Codex Not used by this run Not signed in. Run codex login in a terminal, then press Refresh in the Accounts card. Reading…");
    expect(entry(body, "Codex")).toMatch(/class="code-inline">codex login</);
    expect(words(entry(body, "Grok Build"))).toBe("Grok Build Always-approve Not used by this run Not installed. Install the Grok Build command (agent) on PATH and sign in with agent login, then press Refresh in the Accounts card. Hide unused accounts");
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
  render(AccountEntry, { props: { entry: one, now: RUNNING_NOW, connected: true, form: one.shown === "other" ? "other" as const : "full" as const, launched: snapshot.feature.state !== "not_started", ...state } }).body.replace(/<!--[\s\S]*?-->/g, "");

describe("Show usage and Hide usage (AC-ACCT-04)", () => {
  it("opens the full entry in place, headed by the identity and Hide usage, and Hide usage closes it", () => {
    const cursor = accountsSample("near_limit").entries[2]!;
    const body = opened(cursor, { opened: true });
    expect(words(body)).toBe("Grok Build Always-approve Not used by this run sam@acme.example · Pro plan Hide usage Grok Build models resets in 14d 64% Other models Not reported Falls back at 80% Grok Build plan. On-demand spending is off. Details");
    expect(body).toMatch(/aria-expanded="true"[^>]*>Hide usage/);
    expect(body.match(/role="meter"/g)).toHaveLength(1);
    expect(words(opened(cursor, { opened: false }))).toBe("Grok Build Always-approve Not used by this run Grok Build models 64% used, resets in 14d Show usage");
  });

  it("opened on a failed reading, shows its limit Unknown and when it failed (mockup 10 A)", () => {
    const body = opened(accountsSample("reading_failed").entries[2]!, { opened: true });
    expect(words(body)).toBe("Grok Build Always-approve Not used by this run sam@acme.example · Pro plan Hide usage Grok Build models Unknown Usage could not be read at 9:12 AM. The last reading was yesterday at 3:20 PM. Grok Build plan. On-demand spending is off. Details");
  });
});

describe("the threshold on each meter (AC-NEXT-01)", () => {
  it("marks each read limit at its agent's threshold and labels the first meter", () => {
    const claude = entry(sample("near_limit"), "Claude Code");
    expect(claude.match(/<span class="tick[^"]*" data-threshold="95" style="left: calc\(95% - 1px\);?"><\/span>/g)).toHaveLength(2);
    expect(words(claude)).toContain("Fall back to Codex at 95%");
    expect(words(entry(sample("near_limit"), "Codex"))).toContain("Eligible below 95%");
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
    expect(words(body)).not.toMatch(/Falls back (at|to)/);
  });
});

describe("the line about the next work (Kiln Follow Your Run UI AC-ACCOUNTS-02)", () => {
  it("says how far the account is from falling back, and offers another account", () => {
    const claude = entry(sample("near_limit"), "Claude Code");
    expect(words(claude)).toContain("11 points from falling back to Codex Use another Claude account");
    expect(claude).toMatch(/aria-expanded="false" data-switch-account/);
    expect(words(entry(sample("near_limit"), "Codex"))).not.toMatch(/points from|Use another/);
  });

  it.each([["claude_code", "Claude", "claude auth login"], ["codex", "Codex", "codex login"], ["cursor", "Grok Build", "agent login"], ["antigravity", "Antigravity", "agy login"]] as const)("offers another %s account by its agent's name, with the command that signs in to one", (agentId, name, command) => {
    const close: Entry = { ...accountsSample("near_limit").entries[0]!, agentId, closeness: { state: "close", points: 4, mark: 95, percent: 91, limit: "Weekly", activity: "phase 6", fallback: true } };
    expect(words(button(render(AccountEntry, { props: { entry: close, now: RUNNING_NOW, connected: true, launched: true } }).body, "account"))).toBe(`Use another ${name} account`);
    expect(/data-command="([^"]*)"/.exec(render(SwitchAccountCommand, { props: { agentId } }).body)?.[1]).toBe(command);
  });

  it("stands under a named entry too, with the other account", () => {
    const view = accountsSample("near_limit");
    Object.assign(view.entries[0]!, { shown: "named", tag: "first_choice" });
    expect(words(entry(html(view, { every: false }), "Claude Code"))).toContain("11 points from falling back to Codex Use another Claude account");
  });

  it("stands under an account the work named doesn't start on, which stays in view while it has something to say", () => {
    const view = accountsSample("near_limit");
    Object.assign(view.entries[0]!, { shown: "other", tag: "not_used" });
    expect(words(entry(html(view, { every: false }), "Claude Code"))).toMatch(/Show usage 11 points from falling back to Codex Use another Claude account$/);
  });

  it("counts to the limit itself with nowhere to fall back to", () => {
    expect(words(entry(sample("fallback_never"), "Claude Code"))).toContain("Waits for the reset at a usage limit 16 points from its usage limit Use another Claude account");
  });

  it("words the points left, and past the mark where the work starts and why", () => {
    const at = (closeness: Partial<NonNullable<Entry["closeness"]>>) => closenessWords({ agent: "Claude Code", closeness: { mark: 95, percent: 92, limit: "Weekly", activity: "phase 6", fallback: true, ...closeness } as NonNullable<Entry["closeness"]> });
    const codex = { agentId: "codex" as const, agent: "Codex" };
    expect(at({ state: "close", points: 1, to: codex })).toEqual({ headline: "1 point from falling back to Codex" });
    expect(at({ state: "close", points: 3 })).toEqual({ headline: "3 points from its 95% mark", detail: "Phase 6 still starts there: no other choice can take it." });
    expect(at({ state: "past", mark: 90, beside: 2, to: codex })).toEqual({ headline: "Phase 6 starts on Codex", detail: "Claude Code’s weekly limit is at 92%. A second phase only starts there below 90%." });
    expect(at({ state: "past", mark: 85, beside: 3, limit: "Weekly · Fable", usedUp: ["Codex"], to: { agentId: "antigravity", agent: "Antigravity" } })).toEqual({ headline: "Phase 6 starts on Antigravity", detail: "Claude Code’s weekly Fable limit is at 92%. A third phase only starts there below 85%. Codex is used up." });
    expect(at({ state: "past", mark: 90, to: codex })?.detail).toBe("Claude Code’s weekly limit is at 92%. New work only starts there below 90%.");
    expect(at({ state: "past", usedUp: ["Codex"] })).toEqual({ headline: "Phase 6 still starts on Claude Code", detail: "Claude Code’s weekly limit is at 92%. Codex is used up. No other choice can take it." });
    expect(closenessWords({ agent: "Claude Code" })).toBeUndefined();
  });
});

describe("what the card shows of each account (Kiln Follow Your Run UI AC-ACCOUNTS-01)", () => {
  it("shows all named accounts in full, and leaves out an account no choice names", () => {
    const body = sample("near_limit", { every: false });
    expect(order(body)).toEqual(["Claude Code", "Codex"]);
    expect(words(entry(body, "Claude Code"))).toContain("Weekly resets in 3d 84%");
    expect(words(entry(body, "Codex"))).toContain("ChatGPT Pro plan · 58,906 workspace credits available.");
    expect(words(body)).toContain("Unused accounts (1)");
    expect(entry(body, "Codex").match(/role="meter"/g)).toHaveLength(2);
    expect(body).toMatch(/aria-expanded="false" data-every-limit/);
  });

  it("Unused accounts adds a line for the one no choice names", () => {
    const body = sample("near_limit");
    expect(order(body)).toEqual(["Claude Code", "Codex", "Grok Build"]);
    expect(entry(body, "Codex").match(/role="meter"/g)).toHaveLength(2);
    expect(words(entry(body, "Grok Build"))).toContain("Not used by this run Grok Build models 64% used, resets in 14d");
    expect(words(body)).toMatch(/Hide unused accounts$/);
  });

  it("marks the first reported window and keeps both Antigravity pools visible without expanding", () => {
    const agy: Entry = { ...antigravityEntry(12, 0), shown: "named", tag: "fallback", slot: 2, falls: "nowhere" };
    const codex: Entry = { ...accountsSample("near_limit").entries[1]!, threshold: 85, falls: { agentId: "antigravity", agent: "Antigravity" } };
    codex.limits = [{ label: "Earlier", state: "not_reported", near: false }, ...codex.limits];
    const card = html({ reading: false, entries: [codex, agy] }, { every: false });
    expect(card).not.toContain("data-every-limit");
    expect(words(card)).toContain("Fall back to Antigravity at 85%");
    expect(entry(card, "Codex").match(/data-threshold="85"/g)).toHaveLength(2);
    const last = entry(card, "Antigravity");
    expect(last.match(/role="meter"/g)).toHaveLength(2);
    expect(words(last)).toContain("Eligible below 95%");
    expect(words(last)).toContain("Google AI Pro · AI credits off");
    expect(words(last)).toContain("Claude and GPT 5-hour 0% Weekly 0%");

    const active: Entry = { ...agy, tag: "in_use", shown: "in_use", lastFallback: true, threshold: 25,
      limits: agy.limits.map(limit => limit.scope?.name === "gemini" ? { label: limit.label, scope: limit.scope, state: "not_reported", near: false } : limit) };
    const onlyOtherPool = html({ reading: false, entries: [active] });
    expect(words(onlyOtherPool)).toContain("25% · Eligible below this mark");
    expect(onlyOtherPool).toContain('aria-label="5-hour · Claude and GPT used"');
  });

  it("offers nothing to open when every account is in use, and keeps separate charges in full however it is used", () => {
    const view = accountsSample("separate_charges");
    expect(html({ ...view, entries: view.entries.slice(0, 1) }, { every: false })).not.toContain("data-every-limit");
    expect(words(html({ ...view, entries: [{ ...view.entries[0]!, tag: "not_used", shown: "other" }] }, { every: false }))).toContain("Anthropic bills this API account for each request");
  });

  it("says where new work goes from an account, and at what figure", () => {
    const codex = { agentId: "codex" as const, agent: "Codex" };
    expect(fallsLine({ falls: codex, threshold: 95 }, true)).toBe("Falls back to Codex at 95%");
    expect(fallsLine({ falls: codex, threshold: 90, rule: { own: 95, maximum: 2, phases: 1 } }, true)).toBe("Falls back to Codex at 90% with two phases on it, 95% with one");
    expect(fallsLine({ falls: codex, threshold: 90, rule: { own: 95, maximum: 3, phases: 2 } }, true)).toBe("Falls back to Codex at 85% with three phases on it, 90% with two, 95% with one");
    expect(fallsLine({ falls: codex }, true)).toBe("Falls back to Codex at a usage limit");
    expect(fallsLine({ falls: "nowhere" }, true)).toBe("Waits for the reset at a usage limit");
    expect(fallsLine({ falls: "nowhere" }, false)).toBe("Stops at a usage limit and shows you how to finish by hand");
    expect(fallsLine({ falls: "skipped" }, true)).toBe("Nothing new starts here. Fallbacks are used for everything");
    expect(fallsLine({ threshold: 95 }, true)).toBe("Falls back at 95%");
  });
});

describe("a fallback in use (AC-NEXT-03)", () => {
  it("says on the first choice's entry that it is past its threshold until the limit resets, and which phase started on the fallback", () => {
    expect(words(entry(sample("fallback_in_use"), "Claude Code"))).toContain("Past its threshold until Weekly resets in 3d. Phase 4 started on Codex.");
  });

  it("says where the next phase starts while nothing is in use", () => {
    const body = sample("starts_on_fallback");
    expect(order(body)).toEqual(["Codex", "Claude Code", "Grok Build"]);
    expect(words(entry(body, "Claude Code"))).toContain("Phase 4 starts on Codex Claude Code’s weekly limit is at 96%. New work only starts there below 95%. Use another Claude account");
  });

  it("says only which activity started where once the limit no longer reads past its threshold", () => {
    expect(handedOverLine({ activity: "phase 4", to: { agentId: "codex", agent: "Codex" } }, new Date(RUNNING_NOW))).toBe("Phase 4 started on Codex.");
  });

  it("names the limit when it has no reset, or its reset has passed", () => {
    const now = new Date(RUNNING_NOW);
    const handedOver = { activity: "phase 4", to: { agentId: "codex" as const, agent: "Codex" }, limit: "Weekly" };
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
    const offline = words(render(AccountEntry, { props: { entry: accountsSample("near_limit").entries[1]!, now: RUNNING_NOW, connected: false, launched: true, details: true } }).body);
    expect(offline).toContain("Last known workspace credits [workspace] 58,906");
    expect(words(render(AccountEntry, { props: { entry: claude, now: RUNNING_NOW, connected: false, launched: true, details: true } }).body)).toContain("Last known billing at the last launch Claude subscription, Max plan");
    // A run with no billing recorded at its last launch says so rather than showing nothing.
    const noHistory = { ...claude.billing! }; delete noHistory.lastLaunch;
    expect(words(opened({ ...claude, billing: noHistory }, { details: true }))).toContain("Billing at the last launch Billing for the previous run is unavailable.");
    // Before Start, no launch in this run has billing to show.
    expect(words(opened(claude, { details: true }, documentsFoundSnapshot()))).not.toContain("Billing at the last launch");
  });

  it("links Grok Build's usage settings", () => {
    const body = opened(accountsSample("near_limit").entries[2]!, { opened: true, details: true });
    const facts = words(/<div class="facts[^"]*" data-details[\s\S]*?<\/div>/.exec(body)![0]);
    expect(facts).toContain("Grok Build usage settings ↗");
    expect(body).toContain('href="https://cursor.com/dashboard?tab=spending"');
  });

  it("links the provider's usage settings for an account billed through the Anthropic API that no activity uses", () => {
    const card = { ...API_CARD }; delete card.separate; delete card.held;
    const unused: Entry = { id: card.id, agentId: "claude_code", agent: "Claude Code", tag: "not_used", shown: "other", identity: "Organization acme-engineering", plan: "Anthropic API key", usage: "separate", limits: [], billingLine: "Anthropic API. Billed for each request.", billing: card };
    const body = opened(unused, { opened: true, details: true });
    expect(body).toContain('href="https://platform.claude.com/settings/limits"');
    expect(words(body)).toContain("Anthropic API billing settings ↗");
  });

  it("links the provider's usage settings for an Anthropic API credential Kiln can't qualify", () => {
    const reading = { ...API_CARD.reading! }; delete reading.orgId;
    const card: BillingCard = { id: "claude_code:", agentId: "claude_code", agent: "Claude Code", ...billingHeading(reading), billed: "unknown", unusable: { reason: "Kiln cannot identify the billing organization and contract for this API or cloud credential." }, reading, pending: false };
    const unqualified: Entry = { id: card.id, agentId: "claude_code", agent: "Claude Code", tag: "not_used", shown: "other", usage: "unknown", limits: [], billing: card };
    const body = opened(unqualified, { opened: true, details: true });
    expect(body).toContain('href="https://platform.claude.com/settings/limits"');
    expect(words(body)).toContain("Anthropic API billing settings ↗");
  });

  it("offers another account in the lead entry on Paused", () => {
    const body = render(AccountsCard, { props: { snapshot: pausedSnapshot(), connected: true, now: RUNNING_NOW } }).body;
    expect(words(body)).toContain("Use another Claude account");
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
    const unusable: Entry = { ...cursor, tag: "first_choice", shown: "in_use", billing: { ...cursor.billing!, unusable: { reason: "Kiln cannot identify what this Grok Build account charges. Sign in again with cursor-agent login, then recheck." } } };
    const body = html({ reading: false, entries: [unusable] });
    expect(words(body)).toContain("Kiln cannot identify what this Grok Build account charges.");
    expect(body).toContain("data-unusable");
  });
});

// Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08: Cursor CLI's entry says Kiln runs it in
// always-approve mode, on a run's card and on Model defaults; the other agents' entries don't.
// Pointing, focusing and pressing are proved in src/server/accounts-show-usage-browser.integration.test.ts.
describe("Grok Build's Always-approve tag (Kiln Grok Build and Ordered Fallbacks AC-RUN-08)", () => {
  const tagged = (body: string) => [...body.matchAll(/class="aname[^"]*">([^<]+)<\/span><span class="aa[^"]*" data-always-approve/g)].map(match => match[1]);

  it("sits beside Grok Build's name and no other, on a run's card and on Model defaults", () => {
    for (const state of ["near_limit", "fallback_in_use"] as const) expect(tagged(sample(state))).toEqual(["Grok Build"]);
    const snapshot = runningSnapshot();
    snapshot.accounts = accountsSample("near_limit");
    const defaults = render(AccountsCard, { props: { snapshot, connected: true, now: RUNNING_NOW, defaults: { thresholds: {}, roles: {} } } }).body.replace(/<!--[\s\S]*?-->/g, "");
    expect(tagged(defaults)).toEqual(["Grok Build"]);
  });

  it("is on Antigravity's entry where its terminal sandbox can't run, with the reason and its own explanation (Kiln Antigravity AC-RUN-02)", () => {
    const accounts = accountsSample("near_limit");
    accounts.entries.push({ ...antigravityEntry(40, 12, "AppArmor restricts unprivileged user namespaces"), tag: "fallback", shown: "named", slot: 2 });
    const card = html(accounts);
    expect(tagged(card)).toEqual(["Grok Build", "Antigravity"]);
    const antigravity = all(entry(card, "Antigravity"));
    expect(antigravity).toContain("Antigravity sessions approve their own actions here Antigravity's reviewed mode needs its terminal sandbox, which this computer can't run: AppArmor restricts unprivileged user namespaces. Kiln starts Antigravity in always-approve mode instead: no sandbox and no Antigravity safety review, though Kiln's own checks still apply. Kiln's README says how to turn the sandbox on. Kiln then goes back to the reviewed mode.");
    expect(antigravity).not.toContain("Grok Build");
    const snapshot = runningSnapshot();
    snapshot.accounts = accounts;
    const defaults = render(AccountsCard, { props: { snapshot, connected: true, now: RUNNING_NOW, defaults: { thresholds: {}, roles: {} } } }).body.replace(/<!--[\s\S]*?-->/g, "");
    expect(tagged(defaults)).toEqual(["Grok Build", "Antigravity"]);
  });

  it("isn't on Antigravity's entry, which runs without always-approve, on a run's card or on Model defaults (Kiln Antigravity AC-RUN-02)", () => {
    const accounts = accountsSample("near_limit");
    accounts.entries.push({ ...antigravityEntry(40, 12), tag: "fallback", shown: "named", slot: 2 });
    const card = html(accounts);
    expect(order(card)).toContain("Antigravity");
    expect(tagged(card)).toEqual(["Grok Build"]);
    expect(entry(card, "Antigravity")).not.toMatch(/data-always-approve|Always-approve/);
    const snapshot = runningSnapshot();
    snapshot.accounts = accounts;
    const defaults = render(AccountsCard, { props: { snapshot, connected: true, now: RUNNING_NOW, defaults: { thresholds: {}, roles: {} } } }).body.replace(/<!--[\s\S]*?-->/g, "");
    expect(order(defaults)).toContain("Antigravity");
    expect(tagged(defaults)).toEqual(["Grok Build"]);
  });

  it("carries the explanation, hidden until asked for, with no control that changes the mode", () => {
    const cursor = entry(sample("near_limit"), "Grok Build");
    const tag = cursor.slice(cursor.indexOf("data-always-approve"), cursor.indexOf('role="tooltip"') + 600);
    expect(words(tag)).toContain("Always-approve");
    expect(tag).toMatch(/<button type="button" class="info[^"]*" aria-label="Grok Build sessions approve their own actions" aria-expanded="false" aria-describedby="(always-approve-[^"]+)"/);
    const described = tag.match(/aria-describedby="([^"]+)"/)![1];
    expect(tag).toContain(`id="${described}" role="tooltip"`);
    expect(all(cursor)).toContain("Grok Build sessions approve their own actions Grok Build's auto-review stops for a person on some ordinary commands, such as a commit written with $(…) , so an unattended phase would wait at Needs you. Kiln starts Grok Build in always-approve mode instead: no Grok Build safety review, though Kiln's own checks still apply. A later Kiln release goes back to auto-review once Grok Build can approve these commands.");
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
    expect(words(body)).toContain("Falls back to Codex at 90% with two phases on it, 95% with one");
  });

  it("names the figure a phase that started on a fallback met", () => {
    expect(handedOverLine({ activity: "phase 4", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly", met: 90 }, new Date(RUNNING_NOW))).toBe("Phase 4 started on Codex: Weekly was past the 90% it met.");
    expect(tagText({ tag: "in_use", phases: 1 })).toBe("In use now");
  });
});
