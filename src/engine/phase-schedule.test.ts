import { describe, expect, it } from "vitest";
import { phasesBesideNext, phasesWaitingFor, schedulePhases } from "./phase-schedule.js";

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

  it("holds back a phase whose launch would land on an account at its limit, with no place, and goes on to the next", () => {
    const atLimit = new Set(["claude_code"] as const);
    const forecast = (id: string) => id === "5" ? "codex" as const : "claude_code" as const;
    expect(answer(plan, { maximum: 3, holding: new Set(["1"]), atLimit, forecast })).toEqual({ starts: ["5"], waits: {
      2: { reason: "waits_for", phases: ["1"] }, 3: { reason: "account_at_limit", agentId: "claude_code" }, 4: { reason: "waits_for", phases: ["1", "2", "3"] },
    } });
    // Its turn comes back when the wait ends, or when the forecast moves off that account.
    expect(answer(plan, { maximum: 3, holding: new Set(["1"]), atLimit: new Set(), forecast }).starts).toEqual(["3", "5"]);
    expect(answer(plan, { maximum: 3, holding: new Set(["1"]), atLimit, forecast: () => "codex" }).starts).toEqual(["3", "5"]);
    expect(answer(plan, { holding: new Set(["1", "2"]), atLimit, forecast })).toEqual({ starts: [], waits: {
      3: { reason: "account_at_limit", agentId: "claude_code" }, 4: { reason: "waits_for", phases: ["1", "2", "3"] }, 5: { reason: "no_place" },
    } });
    // A phase that runs alone, and one under One at a time, launch as they do today.
    expect(answer([{ id: "1", waits: [], runsAlone: attended }], { atLimit, forecast }).starts).toEqual(["1"]);
    expect(answer(plan, { maximum: 1, atLimit, forecast }).starts).toEqual(["1"]);
  });

  it("stops at a phase that runs alone until nothing holds a place, then starts nothing beside it", () => {
    const solo = [{ id: "1", waits: [] }, { id: "2", waits: [], runsAlone: attended }, { id: "3", waits: [] }];
    expect(answer(solo, { maximum: 3 })).toEqual({ starts: ["1"], waits: { 2: { reason: "waits_to_run_alone", phases: ["1"] }, 3: { reason: "behind_runs_alone", phase: "2" } } });
    expect(answer(solo, { maximum: 3, done: new Set(["1"]) })).toEqual({ starts: ["2"], waits: { 3: { reason: "behind_runs_alone", phase: "2" } } });
    expect(answer(solo, { maximum: 3, done: new Set(["1"]), holding: new Set(["2"]), alone: new Set(["2"]) }).waits).toEqual({ 3: { reason: "behind_runs_alone", phase: "2" } });
    // One that would start in its own workspace behind it names the account at its limit first; one that runs alone launches as today (AC-PAGE-04).
    const atLimit = new Set(["claude_code"] as const);
    const forecast = (id: string) => id === "4" ? "codex" as const : "claude_code" as const;
    const behind = [...solo, { id: "4", waits: [] }, { id: "5", waits: [], runsAlone: attended }];
    expect(answer(behind, { maximum: 3, done: new Set(["1"]), holding: new Set(["2"]), alone: new Set(["2"]), atLimit, forecast }).waits).toEqual({
      3: { reason: "account_at_limit", agentId: "claude_code" }, 4: { reason: "behind_runs_alone", phase: "2" }, 5: { reason: "behind_runs_alone", phase: "2" },
    });
    // The first row that applies (AC-PAGE-04): a hold on the whole run comes before a phase that runs alone, whether it is about to start or holds a place.
    expect(answer(solo, { maximum: 3, done: new Set(["1"]), held: "pause" }).waits).toEqual({ 2: { reason: "run_held", hold: "pause" }, 3: { reason: "run_held", hold: "pause" } });
    expect(answer(solo, { maximum: 3, done: new Set(["1"]), holding: new Set(["2"]), alone: new Set(["2"]), held: "run_stop" }).waits).toEqual({ 3: { reason: "run_held", hold: "run_stop" } });
    // And following a phase that runs alone and is about to start comes before waiting for a place, with every place held.
    const full = [{ id: "1", waits: [] }, { id: "2", waits: [] }, { id: "3", waits: [], runsAlone: attended }, { id: "4", waits: [] }];
    expect(answer(full, { holding: new Set(["1", "2"]) }).waits).toEqual({ 3: { reason: "waits_to_run_alone", phases: ["1", "2"] }, 4: { reason: "behind_runs_alone", phase: "3" } });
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

describe("the forecast and the phases beside the next activity (Kiln Parallel Phases AC-THRESH-01, AC-THRESH-02)", () => {
  it("asks about each phase it would start beside those the pass has already decided, and says where each was forecast", () => {
    const asked: string[] = [];
    const forecast = (id: string, decided: readonly { id: string; agentId: string }[]) => { asked.push(`${id}:${decided.map(one => `${one.id}@${one.agentId}`).join(",")}`); return decided.length ? "codex" as const : "claude_code" as const; };
    const { starts, agents } = schedulePhases([{ id: "1", waits: [] }, { id: "2", waits: [] }, { id: "3", waits: [] }], state({ forecast }));
    expect(starts).toEqual(["1", "2"]);
    expect(asked).toEqual(["1:", "2:1@claude_code"]);
    expect(Object.fromEntries(agents)).toEqual({ 1: "claude_code", 2: "codex" });
  });

  it("counts on each agent the phases in progress the next phase needn't wait for, up to one fewer than the maximum", () => {
    const leaves = [{ id: "1", waits: [] }, { id: "2", waits: [] }, { id: "3", waits: [] }, { id: "4", waits: ["1"] }, { id: "5", waits: "every_earlier" as const }, { id: "6", waits: ["2"] }];
    const placed = [{ id: "1", agentId: "claude_code" as const }, { id: "2", agentId: "claude_code" as const }, { id: "3", agentId: "codex" as const }];
    expect(phasesBesideNext(leaves, "6", placed, 3)).toEqual({ claude_code: 2, codex: 2 });
    expect(phasesBesideNext(leaves, "4", placed, 3)).toEqual({ claude_code: 2, codex: 2 });
    // No more than the maximum allows beside it.
    expect(phasesBesideNext([...leaves, { id: "7", waits: [] }], "7", placed, 2)).toEqual({ claude_code: 2, codex: 2 });
    expect(phasesBesideNext([...leaves, { id: "7", waits: [] }], "7", placed, 3)).toEqual({ claude_code: 3, codex: 2 });
    // Every earlier phase, and work that waits for every phase in progress, meet each agent's own.
    expect(phasesBesideNext(leaves, "5", placed, 3)).toEqual({});
    expect(phasesBesideNext(leaves, undefined, placed, 3)).toEqual({});
    // A named phase that was split stands for its parts.
    expect(phasesBesideNext([{ id: "2a", waits: [] }, { id: "2b", waits: [] }, { id: "3", waits: ["2"] }], "3", [{ id: "2a", agentId: "claude_code" }], 2)).toEqual({});
  });

  it("names the phases that start once one is done, never one that still waits for another unfinished phase", () => {
    const leaves = [{ id: "3" }, { id: "4", waits: [] }, { id: "5", waits: ["3"] }, { id: "6", waits: ["3", "4"] }, { id: "7", waits: "every_earlier" as const }];
    expect(phasesWaitingFor(leaves, "3", new Set())).toEqual(["5"]);
    expect(phasesWaitingFor(leaves, "3", new Set(["4"]))).toEqual(["5", "6"]);
    expect(phasesWaitingFor(leaves, "3", new Set(["4", "5", "6"]))).toEqual(["7"]);
    // A named phase that was split stands for its parts, and waits for all of them.
    expect(phasesWaitingFor([{ id: "2a", waits: [] }, { id: "2b", waits: [] }, { id: "3", waits: ["2"] }], "2b", new Set(["2a"]))).toEqual(["3"]);
    expect(phasesWaitingFor([{ id: "2a", waits: [] }, { id: "2b", waits: [] }, { id: "3", waits: ["2"] }], "2b", new Set())).toEqual([]);
  });
});
