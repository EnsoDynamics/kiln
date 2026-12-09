// A working line's words and how long it has been at it (Kiln Home Status and Navigation AC-GROUP-03).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import { atItFor, doingWords, finishedPhases, landedWords, landingReference, quietFor } from "./home.js";

const now = new Date("2026-12-03T15:42:00Z");

it("says what a working run is doing and, under it, how long it has been at this step", () => {
  const working = { state: { kind: "working" as const, words: "Implementing phase 3", since: "2026-12-03T15:00:00Z" } };
  expect(doingWords(working, now)).toBe("Implementing phase 3");
  expect(atItFor(working, now)).toBe("42 min on this step");
  expect(atItFor({ state: { kind: "working", words: "Setting up the worktree…" } }, now)).toBeUndefined();
});

it("says the usage limit a run waits for and when it resets, and how long it has waited (AC-GROUP-03)", () => {
  const limited = { state: { kind: "usage_limit" as const, words: "Waiting for the 5-hour usage limit", since: "2026-12-03T14:30:00Z", resetsAt: "2026-12-03T22:00:00Z" } };
  expect(doingWords(limited, now)).toBe("Waiting for the 5-hour usage limit, resets 5:00 PM");
  expect(atItFor(limited, now)).toBe("1h 12m on this step");
});

it("gives an Idle or Needs you line no time at it", () => {
  expect(atItFor({ state: { kind: "paused", words: "Paused", since: "2026-12-03T15:00:00Z" } }, now)).toBeUndefined();
});

// Catches an Idle line that doesn't say how long ago its documents last changed, or says it wrongly (AC-GROUP-04).
it("says how long ago an Idle line's documents last changed", () => {
  expect(quietFor({ lastChanged: "2026-12-03T15:30:00Z" }, now)).toBe("Documents changed 12 min ago");
  expect(quietFor({ lastChanged: "2026-12-03T13:12:00Z" }, now)).toBe("Documents changed 2h 30m ago");
  expect(quietFor({}, now)).toBeUndefined();
});

describe("a Finished line's words (Kiln Home Next Step AC-READ-01, AC-FIN-01, AC-FIN-02)", () => {
  it("says how it was built, cancelled phases apart from built ones, including a plan cancelled in full", () => {
    expect(finishedPhases({ build: "phased", phases: 11, cancelled: 1 })).toBe("11 phases built, 1 cancelled");
    expect(finishedPhases({ build: "phased", phases: 0, cancelled: 2 })).toBe("0 phases built, 2 cancelled");
    expect(finishedPhases({ build: "phased", phases: 2 })).toBe("2 phases");
    expect(finishedPhases({ build: "phased", phases: 1 })).toBe("1 phase");
    expect(finishedPhases({ build: "whole", phases: 0 })).toBe("Built whole, not split into phases");
  });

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
    expect(landingReference(at("pull_request", "build", { number: 36, url: `${url}pull/36` }))).toEqual({ words: "Pull request #36", url: `${url}pull/36` });
    expect(landingReference(at("local_merge", "build", { url: `${url}commit/${sha}` }))).toEqual({ words: "No pull request · merge a5ce1c35", url: `${url}commit/${sha}` });
    expect(landingReference(at("merge"))).toEqual({ words: "No pull request recorded · merge a5ce1c35" });
    expect(landingReference(at("commit"))).toEqual({ words: "No pull request recorded · commit a5ce1c35" });
    expect(landingReference({})).toBeUndefined();
  });
});
