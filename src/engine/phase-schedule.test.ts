import { describe, expect, it } from "vitest";
import { schedulePhases } from "./phase-schedule.js";

const attended = { reason: "attended" } as const;
const state = (over: Partial<Parameters<typeof schedulePhases>[1]> = {}) => ({ maximum: 2 as const, done: new Set<string>(), holding: new Set<string>(), ...over });
const answer = (leaves: Parameters<typeof schedulePhases>[0], over: Partial<Parameters<typeof schedulePhases>[1]> = {}) => {
  const { starts, waits } = schedulePhases(leaves, state(over));
  return { starts, waits: Object.fromEntries(waits) };
};

describe("the schedule", () => {
  const plan = [{ id: "1", waits: [] }, { id: "2", waits: ["1"] }, { id: "3", waits: [] }, { id: "4", waits: "every_earlier" as const }, { id: "5", waits: [] }];

  it("starts in plan order up to the maximum and gives every other phase its one reason", () => {
    expect(answer(plan)).toEqual({ starts: ["1", "3"], waits: {
      2: { reason: "waits_for", phases: ["1"] }, 4: { reason: "waits_for", phases: ["1", "2", "3"] }, 5: { reason: "no_place" },
    } });
    // A finished phase frees its place, and the phases that named it can start.
    expect(answer(plan, { done: new Set(["1"]), holding: new Set(["3"]) }).starts).toEqual(["2"]);
    expect(answer(plan, { maximum: 3, done: new Set(["1"]), holding: new Set(["3"]) }).starts).toEqual(["2", "5"]);
    expect(answer(plan, { done: new Set(["1"]), holding: new Set(["2", "3"]) }).starts).toEqual([]);
  });

  it("counts a phase the plan no longer has, skipped or cancelled, as done for the phases that wait for it", () => {
    expect(answer([{ id: "1", waits: [] }, { id: "3", waits: ["2"] }], { maximum: 3 }).starts).toEqual(["1", "3"]);
    expect(answer([{ id: "1", waits: [] }, { id: "3", waits: "every_earlier" }], { done: new Set(["1"]) }).starts).toEqual(["3"]);
  });

  it("starts nothing while the run is held, and still names a phase's own dependency first", () => {
    expect(answer(plan, { held: "run_stop" })).toEqual({ starts: [], waits: {
      1: { reason: "run_held", hold: "run_stop" }, 2: { reason: "waits_for", phases: ["1"] }, 3: { reason: "run_held", hold: "run_stop" },
      4: { reason: "waits_for", phases: ["1", "2", "3"] }, 5: { reason: "run_held", hold: "run_stop" },
    } });
  });

  it("stops at a phase that runs alone until nothing holds a place, then starts nothing beside it", () => {
    const solo = [{ id: "1", waits: [] }, { id: "2", waits: [], runsAlone: attended }, { id: "3", waits: [] }];
    expect(answer(solo, { maximum: 3 })).toEqual({ starts: ["1"], waits: { 2: { reason: "waits_to_run_alone", phases: ["1"] }, 3: { reason: "behind_runs_alone", phase: "2" } } });
    expect(answer(solo, { maximum: 3, done: new Set(["1"]) })).toEqual({ starts: ["2"], waits: { 3: { reason: "behind_runs_alone", phase: "2" } } });
    expect(answer(solo, { maximum: 3, done: new Set(["1"]), holding: new Set(["2"]), alone: new Set(["2"]) }).waits).toEqual({ 3: { reason: "behind_runs_alone", phase: "2" } });
    // One that can't start yet is no barrier.
    expect(answer([{ id: "1", waits: [] }, { id: "2", waits: ["1"], runsAlone: attended }, { id: "3", waits: [] }]).starts).toEqual(["1", "3"]);
  });

  it("keeps a phase started under One at a time alone, and lets a running split's part that asks for a person run on beside others", () => {
    const two = [{ id: "1", waits: [] }, { id: "2", waits: [] }];
    expect(answer(two, { holding: new Set(["1"]), alone: new Set(["1"]) })).toEqual({ starts: [], waits: { 2: { reason: "behind_runs_alone", phase: "1" } } });
    const split = [{ id: "1a", waits: [], runsAlone: attended }, { id: "1b", waits: ["1a"] }, { id: "2", waits: [] }];
    expect(answer(split, { holding: new Set(["1a"]) })).toEqual({ starts: ["2"], waits: { "1b": { reason: "waits_for", phases: ["1a"] } } });
  });

  it("goes in plan order under One at a time, whatever the dependencies say, and starts nothing beside a phase still in progress", () => {
    const odd = [{ id: "1", waits: [] }, { id: "2", waits: [] }, { id: "3", waits: [], runsAlone: attended }];
    expect(answer(odd, { maximum: 1 })).toEqual({ starts: ["1"], waits: { 2: { reason: "waits_for", phases: ["1"] }, 3: { reason: "waits_for", phases: ["1"] } } });
    expect(answer(odd, { maximum: 1, done: new Set(["1", "2"]) }).starts).toEqual(["3"]);
    expect(answer(odd, { maximum: 1, holding: new Set(["2"]) })).toEqual({ starts: [], waits: { 1: { reason: "no_place" }, 3: { reason: "no_place" } } });
  });
});
