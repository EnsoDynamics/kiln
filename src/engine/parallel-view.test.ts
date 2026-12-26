// The words every surface says about phases side by side (Kiln Parallel Phases AC-PAGE-02 to
// AC-PAGE-04): the header's pill, subject and additions, each plan row's line, the Runs alone why,
// the one-line header for the terminal and home screen, and the bringing-in line.

import { describe, expect, it } from "vitest";
import { stepStates } from "../session/session-output.js";
import { atMergeBack, bringingInHeading, bringingInLine, HEADER_ORDER, headerAdditions, headerLabel, headerSubject, headerText, homeNeedsLine, planWaitLine, runsAloneWhy } from "./parallel-view.js";

describe("the header (AC-PAGE-03)", () => {
  // Catches the state row picking a later state over an earlier one: the engine takes the first of these any phase in progress is in.
  it("ranks Needs you, then Interrupted, Running, Pausing, Paused, Waiting for usage and, last, a session it can't check", () => {
    expect(HEADER_ORDER).toEqual(["needs_you", "interrupted", "running", "pausing", "paused", "waiting", "unconfirmed"]);
  });

  it("names the phases running, pausing or paused", () => {
    expect(headerLabel({ kind: "running", phases: ["3", "4"], inProgress: 2 })).toBe("Running phases 3 and 4");
    expect(headerLabel({ kind: "running", phases: ["3"], inProgress: 2 })).toBe("Running phase 3");
    expect(headerLabel({ kind: "paused", phases: ["3", "4"], inProgress: 2 })).toBe("Paused in phases 3 and 4");
    expect(headerLabel({ kind: "pausing", phases: ["3"], inProgress: 2 })).toBe("Pausing phase 3");
    expect(headerLabel({ kind: "needs_you", phases: ["3"], inProgress: 2 })).toBe("Needs you");
    expect(headerLabel({ kind: "waiting", phases: ["4"], inProgress: 2 })).toBe("Waiting for usage");
  });

  it("names the stop of the whole run ahead of any phase, else the phase and its title", () => {
    expect(headerSubject({ kind: "needs_you", phases: ["3"], inProgress: 2, title: "Return labels" })).toBe("Phase 3 · Return labels");
    expect(headerSubject({ kind: "needs_you", phases: ["3", "5"], inProgress: 2 })).toBe("Phases 3 and 5");
    expect(headerSubject({ kind: "needs_you", phases: [], inProgress: 2, runStop: { title: "The phase plan doesn't read", stoppedAt: "2026-12-17T10:00:00Z" } })).toBe("The phase plan doesn't read");
    expect(headerSubject({ kind: "running", phases: ["3", "4"], inProgress: 2 })).toBeUndefined();
  });

  it("names an unfinished preflight beside the phases before them (Kiln Follow Your Run UI AC-JOURNEY-04)", () => {
    expect(headerLabel({ kind: "running", preflight: true, phases: [], inProgress: 2 })).toBe("Running preflight");
    expect(headerLabel({ kind: "paused", preflight: true, phases: ["3"], inProgress: 1 })).toBe("Paused in preflight and phase 3");
    expect(headerSubject({ kind: "needs_you", preflight: true, phases: [], inProgress: 2 })).toBe("Preflight");
    expect(headerSubject({ kind: "interrupted", preflight: true, phases: ["3", "4"], inProgress: 2 })).toBe("Preflight and phases 3 and 4");
    // A restart that left nothing to name says the state alone.
    expect(headerSubject({ kind: "interrupted", phases: [], inProgress: 2 })).toBeUndefined();
    expect(homeNeedsLine("", { subject: "Preflight and phase 3", additions: ["up to 2 at once"] })).toBe("Preflight and phase 3 stopped · up to 2 at once.");
  });

  it("adds the maximum and the first row of the table that applies, only with In parallel", () => {
    expect(headerAdditions({ maximum: 2, addition: { kind: "run_stopped" } })).toEqual(["up to 2 at once", "nothing new starts until it is resolved"]);
    expect(headerAdditions({ maximum: 3, addition: { kind: "wait_for_stopped", phases: ["5", "7"], stopped: "3" } })).toEqual(["up to 3 at once", "phases 5 and 7 wait for phase 3"]);
    expect(headerAdditions({ maximum: 2, addition: { kind: "wait_for_stopped", phases: ["5"], stopped: "3" } })[1]).toBe("phase 5 waits for phase 3");
    expect(headerAdditions({ maximum: 2, addition: { kind: "runs_alone", phase: "5" } })[1]).toBe("phase 5 runs alone");
    expect(headerAdditions({ maximum: 2, addition: { kind: "starts_when_one_finishes", phase: "6" } })[1]).toBe("phase 6 starts when one finishes");
    expect(headerAdditions({ maximum: 2, addition: { kind: "nothing_else" } })[1]).toBe("nothing else can start yet");
    expect(headerAdditions({ state: { kind: "running", phases: ["3", "4"], inProgress: 2 } })).toEqual([]);
  });

  it("says the same in one line for the terminal and the home screen", () => {
    expect(headerText({ state: { kind: "running", phases: ["3", "4"], inProgress: 2 }, maximum: 2, addition: { kind: "nothing_else" } }, "")).toBe("running phases 3 and 4 · up to 2 at once · nothing else can start yet");
    expect(headerText({ state: { kind: "needs_you", phases: ["3"], inProgress: 2, title: "Return labels" }, maximum: 2, addition: { kind: "wait_for_stopped", phases: ["5"], stopped: "3" } }, "")).toBe("needs you · Phase 3 · Return labels · up to 2 at once · phase 5 waits for phase 3");
    // One phase under In parallel keeps today's words, with the additions after them.
    expect(headerText({ maximum: 2, addition: { kind: "starts_when_one_finishes", phase: "6" } }, "Running phase 3")).toBe("running phase 3 · up to 2 at once · phase 6 starts when one finishes");
  });
});

describe("the plan's rows (AC-PAGE-04)", () => {
  it("says what each phase that hasn't started waits for", () => {
    expect(planWaitLine({ reason: "after", phases: ["3"], stopped: { phase: "3", state: "needs_you" } })).toBe("After phase 3, which needs you");
    // After Resume Kiln, until each phase it picks up is running, waiting, stopped or done (AC-PAGE-04).
    expect(planWaitLine({ reason: "run_held", hold: "recovery" })).toBe("Waits until Kiln has picked up the phases in progress");
    expect(planWaitLine({ reason: "after", phases: ["3", "4"], stopped: { phase: "4", state: "paused" } })).toBe("After phases 3 and 4; phase 4 is paused");
    expect(planWaitLine({ reason: "after", phases: ["3b"], part: { phase: "3b", of: "3" }, stopped: { phase: "3b", state: "interrupted" } })).toBe("After phase 3b, part of phase 3, which is interrupted");
    expect(planWaitLine({ reason: "after", phases: ["3b"], part: { phase: "3b", of: "3" } })).toBe("After phase 3b, part of phase 3");
    expect(planWaitLine({ reason: "no_place" })).toBe("Starts when a phase in progress finishes");
    expect(planWaitLine({ reason: "account_at_limit", agent: "Codex" })).toBe("Waits for Codex usage");
    expect(planWaitLine({ reason: "waits_to_run_alone", phases: ["3", "4"] })).toBe("Runs alone: waits for phases 3 and 4 to finish");
    expect(planWaitLine({ reason: "behind_runs_alone", phase: "5" })).toBe("After phase 5, which runs alone");
    expect(planWaitLine({ reason: "run_held", hold: "run_stop" })).toBe("Waits for the run's stop to be resolved");
    // Catches a row losing what a dependency or the run's hold is waiting on (AC-PAGE-04, rows 1 and 2).
    expect(planWaitLine({ reason: "after", phases: ["3"], stopped: { phase: "3", state: "waiting" } })).toBe("After phase 3, which is waiting for usage");
    expect(planWaitLine({ reason: "run_held", hold: "pause" })).toBe("Waits for the run's pause to end");
    expect(planWaitLine({ reason: "run_held", hold: "pause_after" })).toBe("Waits: the run pauses after the phases in progress");
    expect(planWaitLine({ reason: "run_held", hold: "billing" })).toBe("Waits for the billing decision");
    expect(planWaitLine({ reason: "run_held", hold: "restart" })).toBe("Waits for Resume Kiln");
  });

  it("says why a phase runs alone", () => {
    expect(runsAloneWhy({ reason: "merge_in", phases: ["8"] })).toBe("merges in phase 8");
    expect(runsAloneWhy({ reason: "early_merge", branch: "develop" })).toBe("merges early to develop");
    expect(runsAloneWhy({ reason: "attended" })).toBe("planned as needing you there");
    expect(runsAloneWhy({ reason: "one_at_a_time" })).toBe("started one at a time");
  });
});

it("a phase is at Merge back when the step is current, or seen where steps are only observed (AC-PAGE-02)", () => {
  const merging = [{ name: "Build", startedAt: "2026-12-17T10:00:00Z" }, { name: "Push", startedAt: "2026-12-17T10:30:00Z" }] as Parameters<typeof stepStates>[0];
  expect(atMergeBack(stepStates(merging, "claude_code", true))).toBe(true);
  // Codex's steps are only observed.
  expect(atMergeBack(stepStates(merging, "codex", true))).toBe(true);
  // A session resumed with a note shows its current step as observed.
  expect(atMergeBack(stepStates(merging, "claude_code", true).map(step => step.state === "current" ? { ...step, state: "observed" } : step))).toBe(true);
  expect(atMergeBack(stepStates(merging.slice(0, 1), "codex", true))).toBe(false);
  expect(atMergeBack(stepStates(merging, "claude_code", false))).toBe(false);
});

it("a phase at Merge back names whose work it brings in, and that it re-runs the tests (AC-PAGE-02)", () => {
  expect(bringingInHeading(["4"])).toBe("Bringing in phase 4");
  expect(bringingInLine(["4"])).toBe("Phase 4 merged back first. This session is combining both phases’ work and re-running the tests before it merges back.");
  expect(bringingInLine(["4", "5"])).toMatch(/^Phases 4 and 5 merged back first\..*re-running the tests before it merges back\.$/);
});

it("a home Needs you line names the whole run's stop or the stopped phases, then the additions, as the header does (AC-PAGE-03)", () => {
  expect(homeNeedsLine("Build stopped in phase 3.", { subject: "Billing needs a decision", additions: ["up to 2 at once", "nothing new starts until it is resolved"] })).toBe("Billing needs a decision · up to 2 at once · nothing new starts until it is resolved.");
  expect(homeNeedsLine("Build stopped in phase 3.", { subject: "Phases 3 and 4", additions: ["up to 2 at once"] })).toBe("Phases 3 and 4 stopped · up to 2 at once.");
  expect(homeNeedsLine("Build stopped in phase 3.", { additions: ["up to 2 at once"] })).toBe("Build stopped in phase 3. Up to 2 at once.");
  expect(homeNeedsLine("Build stopped in phase 3.", undefined)).toBe("Build stopped in phase 3.");
  expect(headerText({ state: { kind: "needs_you", phases: [], inProgress: 2, runStop: { title: "Billing needs a decision", stoppedAt: "2026-10-17T15:50:00Z" } }, maximum: 2, addition: { kind: "run_stopped" } }, "", "11:50 AM"))
    .toBe("needs you · Billing needs a decision · stopped 11:50 AM · up to 2 at once · nothing new starts until it is resolved");
});
