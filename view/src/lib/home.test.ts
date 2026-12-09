// A working line's words and how long it has been at it (Kiln Home Status and Navigation AC-GROUP-03).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import { atItFor, doingWords, finishedPhases, namesRepository, quietFor } from "./home.js";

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

// Catches a Finished line on a one-repository home screen that names no repository (AC-DONE-01).
it("names the repository on every Finished line, and on every line of a home screen over a folder", () => {
  const finished = { finished: { phases: 4, mergedInto: "develop" } };
  expect(namesRepository(finished, false)).toBe(true);
  expect(namesRepository({}, false)).toBe(false);
  expect(namesRepository({}, true)).toBe(true);
});

// Catches an Idle line that doesn't say how long ago its documents last changed, or says it wrongly (AC-GROUP-04).
it("says how long ago an Idle line's documents last changed", () => {
  expect(quietFor({ lastChanged: "2026-12-03T15:30:00Z" }, now)).toBe("Documents changed 12 min ago");
  expect(quietFor({ lastChanged: "2026-12-03T13:12:00Z" }, now)).toBe("Documents changed 2h 30m ago");
  expect(quietFor({}, now)).toBeUndefined();
});

describe("finishedPhases (Kiln Home Next Step AC-READ-01)", () => {
  it("counts cancelled phases apart from built ones, including a plan cancelled in full", () => {
    expect(finishedPhases(11, 1)).toBe("11 phases built, 1 cancelled");
    expect(finishedPhases(0, 2)).toBe("0 phases built, 2 cancelled");
    expect(finishedPhases(2)).toBe("2 phases");
    expect(finishedPhases(0)).toBe("Not split");
  });
});
