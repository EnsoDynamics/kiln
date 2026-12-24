// What an address names, and what its session page reads (Kiln Follow Your Run UI AC-BACK-01,
// AC-SESSION-01; technical design, "The Session Page").

import { expect, it } from "vitest";
import type { PhaseView, RequirementsRow } from "../../../src/engine/snapshot.js";
import { runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { addressed, sessionRow } from "./plan.js";

it("takes the address of a phase its session split to the first of its parts, however often it was split", () => {
  const row = (id: string, more: Partial<PhaseView> = {}) => ({ id, title: id, file: "", finishedByPerson: false, state: "done", ...more }) as PhaseView;
  const snapshot = { ...runningSnapshot(), phases: [row("1"), row("2", { state: "split", splitInto: ["2a", "2b"] }), row("2a", { state: "split", splitInto: ["2a1", "2a2"] }), row("2a1"), row("2a2"), row("2b")] };
  expect(["1", "2", "2a", "2b", "gone"].map(key => addressed(snapshot, key))).toEqual(["1", "2a1", "2a1", "2b", "gone"]);
});

it("finds a finished requirements session that has no row in the plan, by the run that ran it", () => {
  const ended = { key: "kiln:feedback#1", activityId: "fb-1", title: "Applying your feedback", state: "done" } as RequirementsRow;
  const snapshot = { ...runningSnapshot(), endedStages: [ended, { ...ended, title: "An earlier run's", execution: "exec-1" }] };
  expect([sessionRow(snapshot, "req-fb-1")?.title, sessionRow(snapshot, "req-fb-1", "exec-1")?.title, sessionRow(snapshot, "req-fb-2")]).toEqual(["Applying your feedback", "An earlier run's", undefined]);
});
