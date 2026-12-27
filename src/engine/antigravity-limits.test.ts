// The rules for a limit reached during work on Antigravity CLI (Kiln Antigravity CLI AC-LIMIT-02,
// AC-LIMIT-04; technical design, "Reaching a Limit During Work" and "The wait").
import { describe, expect, it } from "vitest";
import type { AgentAccount } from "../agents/metadata.js";
import { limitSentence } from "../session/usage-limit.js";
import { antigravityWaitSchedule, groupOf, limitRefusalOf, normalEndCanBeLimit, reportedRefusalOf, stoppingAndBlocking, waitVerdict } from "./antigravity-limits.js";

type Limit = AgentAccount["limits"][number];
const GEMINI = ["gemini-4-neon", "gemini-4-hydrogen"]; const OTHER = ["claude-opus-5-5"];
const limit = (kind: string, label: string, name: "gemini" | "claude_gpt", percent: number | undefined, resetsAt?: string): Limit =>
  ({ kind, label, ...(percent === undefined ? {} : { percent }), ...(resetsAt ? { resetsAt } : {}), scope: { by: "group", name, models: name === "gemini" ? GEMINI : OTHER } }) as Limit;
/** A reading with each limit at the percent given: the 5-hour and weekly Gemini limits, then the Claude and GPT pair. */
function reading(percents: [number | undefined, number | undefined, number, number], resets: [string | undefined, string | undefined] = ["2026-12-17T18:00:00Z", "2026-12-21T00:00:00Z"], more: Partial<AgentAccount> = {}) {
  return { limits: [
    limit("antigravity_gemini_5h", "5-hour · Gemini", "gemini", percents[0], resets[0]), limit("antigravity_gemini_weekly", "Weekly · Gemini", "gemini", percents[1], resets[1]),
    limit("antigravity_3p_5h", "5-hour · Claude and GPT", "claude_gpt", percents[2]), limit("antigravity_3p_weekly", "Weekly · Claude and GPT", "claude_gpt", percents[3]),
  ], ...more } as Pick<AgentAccount, "error" | "limitsError" | "limits" | "aiCredits">;
}
const AT = "2026-12-17T15:00:00Z";

describe("the group of limits a model draws on", () => {
  it("is the one whose limits list the base model, and none for a model no group lists", () => {
    expect(groupOf(reading([10, 10, 10, 10]), "gemini-4-neon")).toBe("gemini");
    expect(groupOf(reading([10, 10, 10, 10]), "claude-opus-5-5")).toBe("claude_gpt");
    expect(groupOf(reading([10, 10, 10, 10]), "gemini-9-xenon")).toBeUndefined();
  });
});

describe("a turn's end read as a usage-limit stop (AC-LIMIT-04)", () => {
  it("names the used-up limit as the Accounts card does, with that limit's reset", () => {
    expect(limitRefusalOf(reading([100, 40, 0, 0]), "gemini", AT)).toEqual({ agentId: "antigravity", rateLimitType: "antigravity_gemini_5h", label: "5-hour · Gemini", resetsAt: "2026-12-17T18:00:00Z", at: AT });
    expect(limitRefusalOf(reading([40, 100, 0, 0]), "gemini", AT)).toMatchObject({ label: "Weekly · Gemini", resetsAt: "2026-12-21T00:00:00Z" });
  });
  it("waits for the later reset when both limits are used up, and for none when either has no reset time", () => {
    expect(limitRefusalOf(reading([100, 100, 0, 0]), "gemini", AT)).toMatchObject({ label: "Weekly · Gemini", resetsAt: "2026-12-21T00:00:00Z" });
    const open = limitRefusalOf(reading([100, 100, 0, 0], [undefined, "2026-12-21T00:00:00Z"]), "gemini", AT)!;
    expect(open).toMatchObject({ label: "5-hour · Gemini" });
    expect(open.resetsAt).toBeUndefined();
  });
  it("never counts the other pair: a full Claude and GPT limit isn't a Gemini session's stop (AC-LIMIT-02)", () => {
    expect(limitRefusalOf(reading([40, 40, 100, 100]), "gemini", AT)).toBeUndefined();
    expect(limitRefusalOf(reading([40, 40, 100, 100]), "claude_gpt", AT)).toMatchObject({ rateLimitType: "antigravity_3p_5h", label: "5-hour · Claude and GPT" });
  });
  it("is no limit stop when the reading failed, a limit isn't reported, or the session has no group", () => {
    expect(limitRefusalOf(reading([100, 100, 0, 0], undefined, { limitsError: "Usage couldn't be read." }), "gemini", AT)).toBeUndefined();
    expect(limitRefusalOf(reading([undefined, undefined, 0, 0]), "gemini", AT)).toBeUndefined();
    expect(limitRefusalOf(reading([100, 100, 100, 100]), null, AT)).toBeUndefined();
  });
  it("reads a normal end as a limit only with AI credits off or absent, never with them on or unknown", () => {
    expect(normalEndCanBeLimit(reading([100, 0, 0, 0], undefined, { aiCredits: "off" }))).toBe(true);
    expect(normalEndCanBeLimit(reading([100, 0, 0, 0]))).toBe(true);
    expect(normalEndCanBeLimit(reading([100, 0, 0, 0], undefined, { aiCredits: "on" }))).toBe(false);
    expect(normalEndCanBeLimit(reading([100, 0, 0, 0], undefined, { aiCredits: "unknown" }))).toBe(false);
  });
  it("is said in a sentence by its window and group", () => {
    expect(limitSentence("5-hour · Gemini")).toBe("the 5-hour Gemini usage limit");
    expect(limitSentence("Weekly · Claude and GPT")).toBe("the weekly Claude and GPT usage limit");
  });
});

describe("a reading during the wait (AC-LIMIT-02)", () => {
  it("shows usage left once neither limit of the session's pair is at 100%, whatever the other pair reads", () => {
    expect(waitVerdict(reading([100, 40, 0, 0]), "gemini")).toBe("no_usage_left");
    expect(waitVerdict(reading([40, 100, 0, 0]), "gemini")).toBe("no_usage_left");
    expect(waitVerdict(reading([99, 99, 100, 100]), "gemini")).toBe("usage_left");
  });
  it("can't decide when the reading failed", () => {
    expect(waitVerdict(reading([0, 0, 0, 0], undefined, { error: "Not signed in." }), "gemini")).toBe("undecided");
  });
  const after = (r: ReturnType<typeof reading>, startedAt = "2026-12-17T15:05:00Z") => ({ ...r, startedAt });
  const stop = limitRefusalOf(reading([100, 40, 0, 0]), "gemini", AT)!;
  it("is taken again a minute after the latest reset of the used-up limits, and not at all while one has no reset time", () => {
    expect(antigravityWaitSchedule(stop, after(reading([100, 40, 0, 0])), "gemini")).toEqual({ label: "5-hour · Gemini", at: "2026-12-17T18:01:00.000Z" });
    expect(antigravityWaitSchedule(stop, after(reading([100, 100, 0, 0])), "gemini")).toEqual({ label: "Weekly · Gemini", at: "2026-12-21T00:01:00.000Z" });
    expect(antigravityWaitSchedule(stop, after(reading([100, 100, 0, 0], [undefined, "2026-12-21T00:00:00Z"])), "gemini")).toEqual({ label: "5-hour · Gemini" });
    expect(antigravityWaitSchedule(stop, after(reading([40, 40, 100, 100])), "gemini")).toEqual({ label: "5-hour · Gemini" });
  });
  it("follows a reset that moved during the wait, and keeps the stop's own reset until a readable reading after the stop", () => {
    expect(antigravityWaitSchedule(stop, after(reading([100, 40, 0, 0], ["2026-12-17T19:30:00Z", "2026-12-21T00:00:00Z"])), "gemini").at).toBe("2026-12-17T19:31:00.000Z");
    expect(antigravityWaitSchedule(stop, undefined, "gemini")).toEqual({ label: "5-hour · Gemini", at: "2026-12-17T18:01:00.000Z" });
    expect(antigravityWaitSchedule(stop, after(reading([100, 100, 0, 0]), "2026-12-17T14:00:00Z"), "gemini").at).toBe("2026-12-17T18:01:00.000Z");
    expect(antigravityWaitSchedule(stop, after(reading([0, 0, 0, 0], undefined, { limitsError: "Usage couldn't be read." })), "gemini").at).toBe("2026-12-17T18:01:00.000Z");
  });
  it("finds the stopping limit's row and the other counted limit still at 100%, never the other pair's", () => {
    const both = stoppingAndBlocking(reading([100, 100, 100, 100]), stop, "gemini");
    expect(both.row).toMatchObject({ label: "5-hour · Gemini", percent: 100 });
    expect(both.blocking).toMatchObject({ label: "Weekly · Gemini", resetsAt: "2026-12-21T00:00:00Z" });
    expect(stoppingAndBlocking(reading([30, 40, 100, 100]), stop, "gemini")).toEqual({ row: expect.objectContaining({ percent: 30 }) });
  });
});

describe("a stop Antigravity's own quota message made (AC-LIMIT-02, AC-LIMIT-04)", () => {
  const FIVE_HOUR = "2026-12-17T18:00:00Z", WEEKLY = "2026-12-21T00:00:00Z";
  const notice = { resetsAt: "2026-12-17T18:00:04.000Z" };
  const at = (r: ReturnType<typeof reading>, startedAt = "2026-12-17T15:05:00Z") => ({ ...r, startedAt });
  const stop = reportedRefusalOf(notice, reading([99, 40, 0, 0]), "gemini", AT);
  it("names the limit whose reset the message gives, though it reads under 100%", () => {
    expect(stop).toEqual({ agentId: "antigravity", rateLimitType: "antigravity_gemini_5h", label: "5-hour · Gemini", resetsAt: FIVE_HOUR, at: AT, reported: { percent: 99 } });
    expect(reportedRefusalOf({ resetsAt: WEEKLY }, reading([40, 99, 0, 0]), "gemini", AT)).toMatchObject({ label: "Weekly · Gemini", resetsAt: WEEKLY });
  });
  it("is the limit at 100% when the reading shows one", () => {
    expect(reportedRefusalOf(notice, reading([99, 100, 0, 0]), "gemini", AT)).toEqual({ agentId: "antigravity", rateLimitType: "antigravity_gemini_weekly", label: "Weekly · Gemini", resetsAt: WEEKLY, at: AT });
    // The Claude and GPT limits report no reset: the message's own is kept.
    expect(reportedRefusalOf(notice, reading([0, 0, 100, 0]), "claude_gpt", AT)).toMatchObject({ label: "5-hour · Claude and GPT", resetsAt: notice.resetsAt });
  });
  it("names no limit when none has that reset or there is no reading, and keeps the message's reset", () => {
    const unnamed = { agentId: "antigravity", label: "A usage limit", resetsAt: notice.resetsAt, at: AT, reported: {} };
    expect(reportedRefusalOf(notice, undefined, "gemini", AT)).toEqual(unnamed);
    expect(reportedRefusalOf(notice, reading([99, 40, 0, 0]), null, AT)).toEqual(unnamed);
    expect(reportedRefusalOf({}, reading([99, 40, 0, 0]), "gemini", AT)).toEqual({ agentId: "antigravity", label: "A usage limit", at: AT, reported: {} });
  });
  it("holds the wait while the named limit still reads as it did, and schedules a reading a minute after its reset", () => {
    expect(waitVerdict(at(reading([99, 40, 0, 0])), "gemini", stop)).toBe("no_usage_left");
    expect(antigravityWaitSchedule(stop, at(reading([99, 40, 0, 0])), "gemini")).toEqual({ label: "5-hour · Gemini", at: "2026-12-17T18:01:00.000Z" });
  });
  it("ends at a reading after the reset, one that shows a new window, more usage left, or another account", () => {
    expect(waitVerdict(at(reading([99, 40, 0, 0]), "2026-12-17T18:01:00Z"), "gemini", stop)).toBe("usage_left");
    expect(waitVerdict(at(reading([99, 40, 0, 0]), "2026-12-17T18:00:30Z"), "gemini", stop)).toBe("no_usage_left");
    expect(waitVerdict(at(reading([99, 40, 0, 0], ["2026-12-17T23:00:00Z", WEEKLY])), "gemini", stop)).toBe("usage_left");
    expect(waitVerdict(at(reading([50, 40, 0, 0])), "gemini", stop)).toBe("usage_left");
    expect(waitVerdict(at(reading([99, 40, 0, 0], undefined, { email: "robin@example.com" })), "gemini", { ...stop, account: { email: "sam@example.com" } })).toBe("usage_left");
  });
  it("goes on for the other limit of the pair at 100% after its own reset", () => {
    expect(waitVerdict(at(reading([0, 100, 0, 0]), "2026-12-17T18:01:00Z"), "gemini", stop)).toBe("no_usage_left");
  });
  it("can't be decided before the reset when no limit was named, and keeps the message's reset", () => {
    const unnamed = reportedRefusalOf(notice, undefined, "gemini", AT);
    expect(waitVerdict(at(reading([99, 40, 0, 0])), "gemini", unnamed)).toBe("undecided");
    expect(antigravityWaitSchedule(unnamed, at(reading([99, 40, 0, 0])), "gemini")).toEqual({ label: "A usage limit", at: "2026-12-17T18:01:04.000Z" });
    expect(waitVerdict(at(reading([99, 40, 0, 0]), "2026-12-17T18:01:04Z"), "gemini", unnamed)).toBe("usage_left");
  });
});
