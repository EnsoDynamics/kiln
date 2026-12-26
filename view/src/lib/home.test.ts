// A working line's words and how long it has been at it (Kiln Home Status and Navigation AC-GROUP-03).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import { atItFor, doingWords, landedWords, landingReference, lastChangedWords, trackStepLabel } from "./home.js";

const now = new Date("2026-12-03T15:42:00Z");

it("says what a working run is doing and, under it, how long it has been at this step", () => {
  const working = { state: { kind: "working" as const, words: "Implementing phase 3", since: "2026-12-03T15:00:00Z" } };
  expect(doingWords(working, now)).toBe("Implementing phase 3");
  expect(atItFor(working, now)).toBe("42 min on this step");
  expect(atItFor({ state: { kind: "working", words: "Setting up the worktree…" } }, now)).toBeUndefined();
  // Disconnected home page stops counting running time and prefixes working/waiting states with Last known (AC-LIVE-01).
  expect(doingWords(working, now, false)).toBe("Last known: Implementing phase 3");
  expect(atItFor(working, now, false)).toBeUndefined();
});

it("says the usage limit a run waits for and when it resets, and how long it has waited (AC-GROUP-03)", () => {
  const limited = { state: { kind: "usage_limit" as const, words: "Waiting for the 5-hour usage limit", since: "2026-12-03T14:30:00Z", resetsAt: "2026-12-03T22:00:00Z" } };
  expect(doingWords(limited, now)).toBe("Waiting for the 5-hour usage limit, resets 5:00 PM");
  expect(atItFor(limited, now)).toBe("1h 12m on this step");
});

it("gives an Idle or Needs you line no time at it", () => {
  expect(atItFor({ state: { kind: "paused", words: "Paused", since: "2026-12-03T15:00:00Z" } }, now)).toBeUndefined();
});

// Catches a line whose Last changed fact under More says it wrongly (Kiln Home Next Step AC-LINE-02).
it("says how long ago a line's documents last changed", () => {
  expect(lastChangedWords("2026-12-03T15:30:00Z", now)).toBe("12 min ago");
  expect(lastChangedWords("2026-12-03T13:12:00Z", now)).toBe("2h 30m ago");
  expect(lastChangedWords("2026-11-29T11:42:00Z", now)).toBe("4 days ago");
  expect(lastChangedWords("2026-09-21T21:45:00Z", now)).toBe("2 months ago");
});

// Catches a tip and its accessible name saying different things, or a working line's step not saying the line's lead (AC-PATH-08).
it("gives a track step's tip words as its accessible name, with its skill, status and skip reason", () => {
  expect(trackStepLabel({ title: "Refine the PRD", skill: "autonomous-prd-refinement", status: "next" }, "PRD")).toBe("PRD: Refine the PRD, autonomous-prd-refinement. Next.");
  expect(trackStepLabel({ title: "Test audit of the whole PRD", skill: "test-audit", status: "skipped", reason: "Turned off in this PRD's settings." }, "Audits")).toBe("Audits: Test audit of the whole PRD, test-audit. Skipped. Turned off in this PRD's settings.");
  expect(trackStepLabel({ title: "Review the technical design", skill: "review-technical-design", status: "waiting_for_usage" }, "Technical design")).toBe("Technical design: Review the technical design, review-technical-design. Waiting for usage.");
  expect(trackStepLabel({ title: "Merge feature/a into develop", status: "needs_you" }, "Merge")).toBe("Merge: Merge feature/a into develop. Needs you.");
  expect(trackStepLabel({ title: "Phase 3", skill: "implement-from-requirements", status: "running_now" }, "Build", undefined, false)).toBe("Build: Phase 3, implement-from-requirements. Last known: Running now.");
});

describe("a Finished line's words (Kiln Home Next Step AC-FIN-01, AC-FIN-02)", () => {
  // Catches a direct commit said to be merged, a cancellation dated as a build, and a reference that hides how the work got there.
  it("says merged into, or on, the shared branch with the date, and names the pull request or the commit", () => {
    const landedAt = "2026-12-08T14:04:27Z";
    const sha = "a5ce1c35".padEnd(40, "0");
    const url = "https://github.com/acme/shop/";
    const at = (kind: "pull_request" | "local_merge" | "merge" | "commit", subject: "build" | "cancellation" = "build", extra = {}) =>
      ({ sharedBranch: "develop", landedAt, landing: { subject, kind, commit: sha, ...extra } });
    expect(landedWords(at("pull_request", "build", { number: 36 }))).toBe("Merged into develop Dec 8, 2026");
    expect(landedWords(at("local_merge"))).toBe("Merged into develop Dec 8, 2026");
    expect(landedWords(at("commit"))).toBe("On develop Dec 8, 2026");
    expect(landedWords(at("commit", "cancellation"))).toBe("Cancellation on develop Dec 8, 2026");
    expect(landedWords(at("pull_request", "cancellation", { number: 3 }))).toBe("Cancellation merged into develop Dec 8, 2026");
    expect(landedWords({ sharedBranch: "trunk" })).toBe("On trunk");
    expect(landedWords({ sharedBranch: "trunk", phases: 2, cancelled: 1 })).toBe("On trunk");
    // While the home is still finding where it landed, it says so rather than look like a build with no landing (Kiln Home Next Step AC-NEXT-08).
    expect(landedWords({ sharedBranch: "trunk", landingChecking: true })).toBe("Checking where it reached trunk…");
    expect(landingReference(at("pull_request", "build", { number: 36, url: `${url}pull/36` }))).toEqual({ words: "Pull request #36", url: `${url}pull/36` });
    expect(landingReference(at("local_merge", "build", { url: `${url}commit/${sha}` }))).toEqual({ words: "No pull request · merge a5ce1c35", url: `${url}commit/${sha}` });
    expect(landingReference(at("merge"))).toEqual({ words: "No pull request recorded · merge a5ce1c35" });
    expect(landingReference(at("commit"))).toEqual({ words: "No pull request recorded · commit a5ce1c35" });
    expect(landingReference({})).toBeUndefined();
  });
});
