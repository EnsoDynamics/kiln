// Placing and steps (Kiln Home Status and Navigation AC-GROUP-01, AC-GROUP-02, AC-TRACK-01,
// AC-TRACK-02): the first row of AC-GROUP-01's table that fits wins, and the track never runs backwards.

import { expect, it } from "vitest";
import { needsYouRow, placeWork, stepsOf, type PlaceFacts } from "./place.js";

const quiet: PlaceFacts = { unreadable: false, everyPhaseBuilt: false, merged: false, working: false, stoppedAtNeedsYou: false, reviewReady: false, onlyMergeLeft: false, folderMissing: false, roundPartWay: false, setAside: false };

it("places each piece of work by the first row of AC-GROUP-01's table that fits (AC-GROUP-01)", () => {
  // A Kiln whose state can't be read is Idle, whatever else holds.
  expect(placeWork({ ...quiet, unreadable: true, working: true, reviewReady: true, everyPhaseBuilt: true, merged: true })).toBe("idle");
  // Built and merged is Finished only with nothing still live about it.
  expect(placeWork({ ...quiet, everyPhaseBuilt: true, merged: true })).toBe("finished");
  expect(placeWork({ ...quiet, everyPhaseBuilt: true, merged: true, working: true })).toBe("workingNow");
  expect(placeWork({ ...quiet, everyPhaseBuilt: true, merged: true, stoppedAtNeedsYou: true })).toBe("needsYou");
  expect(placeWork({ ...quiet, everyPhaseBuilt: true, merged: true, roundPartWay: true })).toBe("idle");
  // A line that waits for the person is Needs you unless the person set it aside (AC-ASIDE-01).
  expect(placeWork({ ...quiet, reviewReady: true })).toBe("needsYou");
  expect(placeWork({ ...quiet, folderMissing: true })).toBe("needsYou");
  expect(placeWork({ ...quiet, reviewReady: true, setAside: true })).toBe("setAside");
  expect(placeWork({ ...quiet, folderMissing: true, setAside: true })).toBe("setAside");
  expect(placeWork({ ...quiet, stoppedAtNeedsYou: true, setAside: true })).toBe("setAside");
  // Only the merge left is Needs you unless the run is still working on it.
  expect(placeWork({ ...quiet, onlyMergeLeft: true })).toBe("needsYou");
  expect(placeWork({ ...quiet, onlyMergeLeft: true, working: true })).toBe("workingNow");
  // Working outranks set aside; set aside outranks the source groups and Idle (AC-ASIDE-01).
  expect(placeWork({ ...quiet, working: true, setAside: true })).toBe("workingNow");
  expect(placeWork({ ...quiet, setAside: true, source: "ready" })).toBe("setAside");
  expect(placeWork({ ...quiet, setAside: true })).toBe("setAside");
  expect(placeWork({ ...quiet, source: "ready" })).toBe("ready");
  expect(placeWork({ ...quiet, source: "notReady" })).toBe("notReady");
  expect(placeWork(quiet)).toBe("idle");
});

it("gives a Needs you line the first row of AC-GROUP-02 that fits (AC-GROUP-02)", () => {
  expect(needsYouRow({ ...quiet, folderMissing: true, reviewReady: true, stoppedAtNeedsYou: true })).toBe("folder_missing");
  expect(needsYouRow({ ...quiet, reviewReady: true, stoppedAtNeedsYou: true })).toBe("review");
  expect(needsYouRow({ ...quiet, stoppedAtNeedsYou: true, onlyMergeLeft: true })).toBe("needs_you");
  expect(needsYouRow({ ...quiet, onlyMergeLeft: true })).toBe("ready_to_merge");
});

it("marks steps done up to the latest done, the next one current and the rest empty (AC-TRACK-01, AC-TRACK-02)", () => {
  const none = { source: false, prd: false, design: false, plan: false, build: false };
  expect(stepsOf(none)).toEqual({ source: "current", prd: "empty", design: "empty", plan: "empty", build: "empty" });
  // A later step done makes every earlier one done, so the track never runs backwards.
  expect(stepsOf({ ...none, design: true })).toEqual({ source: "done", prd: "done", design: "done", plan: "current", build: "empty" });
  expect(stepsOf({ ...none, source: true, plan: true })).toEqual({ source: "done", prd: "done", design: "done", plan: "done", build: "current" });
  expect(stepsOf({ source: true, prd: true, design: true, plan: true, build: true })).toEqual({ source: "done", prd: "done", design: "done", plan: "done", build: "done" });
});
