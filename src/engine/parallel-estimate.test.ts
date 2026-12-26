import { describe, expect, it } from "vitest";
import { readPhasePlan, planStartProblems, type PhaseFile } from "../plan/phase-plan.js";
import { estimateParallelPhases, phasesAtOnceEstimate } from "./parallel-estimate.js";
import { planStructure, recordedPlan } from "./plan-reading.js";
import { phasesToStart, startedLeafIds } from "./phase-schedule.js";

function phase(id: string, dependencies?: string, preamble = "", more = ""): PhaseFile {
  return {
    fileName: `phase-${id}-fixture.md`,
    markdown: `# Phase ${id}: Fixture\n${preamble}\n## Acceptance criteria covered\nAC-FIX-01\n${dependencies === undefined ? "" : `## Phase dependencies\n${dependencies}\n`}${more}`,
  };
}
function split(children: string[]): string {
  return "\n## Split into\n\n| Phase |\n| --- |\n" + children.map(id => `| [${id}](phase-${id}-fixture.md) |\n`).join("");
}

describe("strict phase dependencies", () => {
  it.each([
    ["**None.**", []],
    ["__Phase 1__ (the queue (and its tests)), and\n Phases 2 and 3.", ["1", "2", "3"]],
    ["- [phase 9](./phase-1-fixture.md#heading) — queue\n- 2 – list\n\nPhase 3: the card", ["1", "2", "3"]],
    ["1 - the table; Phase 2 — list", ["1", "2"]],
    [undefined, "every_earlier"],
    ["", "every_earlier"],
    ["None. Build first.", "every_earlier"],
    ["1–3", "every_earlier"],
    ["1, all prior phases", "every_earlier"],
    ["1. More prose", "every_earlier"],
    ["1 — the queue, phase 3", "every_earlier"],
    ["1 — the queue, 3", "every_earlier"],
    ["[1](read-the-notes.md)", "every_earlier"],
    ["[1](phase-%XYZ.md)", "every_earlier"],
    ["1 (unclosed", "every_earlier"],
    ["1 and 4", "every_earlier"],
    ["1 and 5", "every_earlier"],
    ["1 and 6", "every_earlier"],
  ])("records %s as %j (AC-START-02)", (text, expected) => {
    const plan = readPhasePlan([phase("1"), phase("2"), phase("3"), phase("4", text), phase("5")]);
    expect(recordedPlan(plan).find(row => row.id === "4")?.waits).toEqual(expected);
  });

  it("expands nested splits, inherits each ancestor's waits and counts cancelled phases as done", () => {
    const plan = readPhasePlan([
      phase("1", "None"), phase("2", "None", "**Cancelled:** 2026-12-15"),
      phase("3", "1", "", split(["3a", "3b", "3c"])), phase("3a", "None", "", split(["3a1", "3a2"])),
      phase("3a1", "None"), phase("3a2", "3a1"), phase("3b", "3a"), phase("3c", "None", "**Cancelled:** 2026-12-15"),
      phase("4", "3 and 2"), phase("5", "2"), phase("6", undefined, "", split(["6a"])), phase("6a", "None"),
      phase("7", "7a", "", split(["7a", "7b"])), phase("7a", "None"), phase("7b", "7"),
    ]);
    const waits = Object.fromEntries(recordedPlan(plan).map(row => [row.id, row.waits]));
    expect(waits).toMatchObject({
      "3a1": ["1"], "3a2": ["1", "3a1"], "3b": ["1", "3a1", "3a2"],
      "4": ["3a1", "3a2", "3b"], "5": [], "6a": ["1", "3a1", "3a2", "3b", "4", "5"],
      "7": "every_earlier", "7a": ["1", "3a1", "3a2", "3b", "4", "5", "6a"], "7b": "every_earlier",
    });
    expect(Object.keys(waits)).not.toEqual(expect.arrayContaining(["2", "3c"]));
  });

  it("keeps derived waits and solo metadata out of structural comparison and keeps today's Start checks", () => {
    const original = readPhasePlan([phase("1", "None"), phase("2", "None")]);
    const changed = readPhasePlan([phase("1", "None"), phase("2", "1 — depends on 9", "**Attended:** By hand")]);
    expect(planStartProblems(changed, "docs/prds/fixture")).toEqual([]);
    expect(recordedPlan(changed)[1]).toMatchObject({ waits: "every_earlier", runsAlone: { reason: "attended" } });
    expect(planStructure(recordedPlan(original))).toEqual(planStructure(recordedPlan(changed)));
  });
});

describe("parallel estimates", () => {
  const mockupPlan = recordedPlan(readPhasePlan([
    phase("1", "None"), phase("2", "1"), phase("3", "2"), phase("4", "2"),
    phase("5", "3"), phase("6", "2"), phase("7", "3 and 4"), phase("8", "6"),
  ]));

  it("matches the mockups' figures and diagram, subtracts started phases and includes new phases", () => {
    expect(estimateParallelPhases(mockupPlan, new Set(), 2)).toEqual({
      groups: [["1"], ["2"], ["3", "4"], ["5", "6"], ["7", "8"]], time: "A third less", tokenIncrease: 6,
    });
    expect(estimateParallelPhases(mockupPlan, new Set(), 3)).toEqual({
      groups: [["1"], ["2"], ["3", "4", "6"], ["5", "7", "8"]], time: "Half the time", tokenIncrease: 8,
    });
    expect(estimateParallelPhases(mockupPlan, new Set(["1", "2", "3", "4"]), 2)).toEqual({
      groups: [["5", "6"], ["7", "8"]], time: "Half the time", tokenIncrease: 4,
    });
    const added = [...mockupPlan, ...recordedPlan(readPhasePlan([phase("9", "None", "**Added by delivery audit:** 2026-12-15")]))];
    expect(estimateParallelPhases(added, new Set(["1", "2", "3", "4", "5", "6", "7", "8"]), 2)).toMatchObject({
      groups: [["9"]], time: "No change", tokenIncrease: 0,
    });
  });

  it("is worked out from six phases that can all run together until the phases are planned, then from those left to start, then from the whole plan (Kiln Follow Your Run UI AC-SETTINGS-02, AC-SETTINGS-03)", () => {
    expect(phasesAtOnceEstimate([], new Set())).toMatchObject({
      basis: "at_best", carryingOn: [], 2: { groups: [["1", "2"], ["3", "4"], ["5", "6"]], tokenIncrease: 6 }, 3: { groups: [["1", "2", "3"], ["4", "5", "6"]], tokenIncrease: 8 },
    });
    expect(phasesAtOnceEstimate(mockupPlan, new Set(["1", "2", "3", "4"]), ["3", "4"])).toMatchObject({ basis: "remaining", carryingOn: ["3", "4"], 2: { groups: [["5", "6"], ["7", "8"]], time: "Half the time" } });
    // Every phase has started or closed, so there is nothing left to work out but what the plan as a whole allows.
    const built = mockupPlan.map(one => ({ ...one, closed: true }));
    const whole = { basis: "whole_plan", 2: { groups: [["1"], ["2"], ["3", "4"], ["5", "6"], ["7", "8"]], time: "A third less" } };
    expect(phasesAtOnceEstimate(built, new Set())).toMatchObject(whole);
    expect(phasesAtOnceEstimate(mockupPlan, new Set(mockupPlan.map(one => one.id)), ["8"])).toMatchObject({ ...whole, carryingOn: ["8"] });
  });

  it("gives phases the same length even when their model tiers differ (AC-EST-02)", () => {
    const plan = recordedPlan(readPhasePlan([
      phase("1", "None", "**Model tier:** demanding — shared release work"),
      phase("2", "None", "**Model tier:** mechanical"),
      phase("3", "1 and 2", "**Model tier:** standard"),
    ]));
    expect(plan.map(row => row.modelTier?.tier)).toEqual(["demanding", "mechanical", "standard"]);
    expect(estimateParallelPhases(plan, new Set(), 2)).toMatchObject({ groups: [["1", "2"], ["3"]], time: "A third less" });
  });

  it("respects all solo barriers, then finishes a chain without promising savings", () => {
    const plan = recordedPlan(readPhasePlan([
      phase("1", "None"), phase("2", "None", "**Attended:** A person checks this"),
      phase("3", "None", "**Early merge:** develop, for AC-FIX-01"), phase("4", "None", "", "\n## Phase-specific notes\n- **First step: merge Phase 1 and Phase 2.** Merge the prepared work."),
      phase("5", "None"),
    ]));
    expect(plan[2]!.runsAlone).toEqual({ reason: "early_merge", branch: "develop" });
    expect(plan[3]!.runsAlone).toEqual({ reason: "merge_in", phases: ["1", "2"] });
    expect(estimateParallelPhases(plan, new Set(), 3)).toEqual({
      groups: [["1"], ["2"], ["3"], ["4"], ["5"]], time: "No change", tokenIncrease: 0,
    });
    expect(phasesToStart(plan, { maximum: 3, done: new Set(), holding: new Set(["1"]) })).toEqual([]);
    expect(phasesToStart(plan, { maximum: 1, done: new Set(["1"]), holding: new Set() })).toEqual(["2"]);
  });

  it("starts a phase with an Early merge line only with nothing beside it, and nothing beside it once it runs (AC-ALONE-01)", () => {
    const plan = recordedPlan(readPhasePlan([phase("1", "None"), phase("2", "None", "**Early merge:** develop, for AC-FIX-01"), phase("3", "None")]));
    // Phases 1 and 3 need nothing, but Phase 2 comes between them and merges early: only Phase 1 starts.
    expect(phasesToStart(plan, { maximum: 3, done: new Set(), holding: new Set() })).toEqual(["1"]);
    // It waits for Phase 1, then starts on its own, and Phase 3 waits behind it.
    expect(phasesToStart(plan, { maximum: 3, done: new Set(), holding: new Set(["1"]) })).toEqual([]);
    expect(phasesToStart(plan, { maximum: 3, done: new Set(["1"]), holding: new Set() })).toEqual(["2"]);
    expect(phasesToStart(plan, { maximum: 3, done: new Set(["1"]), holding: new Set(["2"]), alone: new Set(["2"]) })).toEqual([]);
    expect(phasesToStart(plan, { maximum: 3, done: new Set(["1", "2"]), holding: new Set() })).toEqual(["3"]);
  });

  it("waits for all earlier leaves when any dependency is unreadable, without blocking independent work", () => {
    const plan = recordedPlan(readPhasePlan([phase("1", "None"), phase("2", "1"), phase("3", "1, all prior phases"), phase("4", "None")]));
    expect(estimateParallelPhases(plan, new Set(), 3).groups).toEqual([["1", "4"], ["2"], ["3"]]);
  });

  it("never rounds time saved up, and uses the first leaf of a started split", () => {
    const plan = recordedPlan(readPhasePlan(Array.from({ length: 11 }, (_, index) => {
      const id = String(index + 1);
      return phase(id, index < 2 ? "None" : `Phase ${index}`);
    })));
    expect(estimateParallelPhases(plan, new Set(), 2)).toMatchObject({
      time: "Under a tenth less", tokenIncrease: 2,
    });
    expect([...startedLeafIds([{ id: "2a" }, { id: "2b" }, { id: "3" }], ["2"])]).toEqual(["2a"]);
  });

  it.each([
    [1, 2, "Half the time"], [2, 5, "A third less"],
    [1, 3, "A third less"], [2, 7, "A quarter less"],
    [1, 4, "A quarter less"], [2, 9, "A fifth less"],
    [1, 5, "A fifth less"], [1, 6, "A tenth less"],
    [1, 10, "A tenth less"], [1, 11, "Under a tenth less"],
  ] as const)("prints %s groups that save a phase out of %s planned phases as %s (AC-EST-02)", (pairs, total, expected) => {
    // Each pair runs together, followed by one phase at a time. A pair saves one phase's time.
    const files: PhaseFile[] = [];
    let previous = "None";
    for (let id = 1; id <= total;) {
      const group = id <= 2 * pairs ? [id, id + 1] : [id];
      for (const member of group) files.push(phase(String(member), previous));
      previous = group.join(" and ");
      id += group.length;
    }
    const plan = recordedPlan(readPhasePlan(files));
    expect(estimateParallelPhases(plan, new Set(), 2).time).toBe(expected);
  });
});
