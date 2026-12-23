// The Models tab's rows whose work is over and the choices each keeps (Kiln Follow Your Run UI
// AC-MODELS-04; technical design "Rows That Are Over").

import { expect, it } from "vitest";
import type { FamilyChoice } from "./model-defaults.js";
import { DEFAULTS_ROWS } from "./model-rows.js";
import { assertRowsOver, carriedRowsOver, rowsOver, savedRowsOver, type ChoicesInForce, type RowsOverMoments } from "./rows-over.js";
import { everyThreshold } from "./thresholds.js";

const choice = (family: string): FamilyChoice => ({ agentId: "claude_code", family, effort: "high" });
const inForce = (family: string, mode: ChoicesInForce["mode"] = "recommended"): ChoicesInForce => ({
  mode, oneModel: choice("haiku"), use: "threshold", thresholds: everyThreshold({}),
  rows: Object.fromEntries(DEFAULTS_ROWS.map(row => [row, { first: choice(family), fallbacks: [choice("sonnet")] }])) as ChoicesInForce["rows"],
});
const NONE: RowsOverMoments = { requirementsOver: false, buildOver: false, preflightOver: false, mergeStarted: false };

it("are over one after another: the Requirements rows, Preflight, the phases with Audits, then Final pull request", () => {
  expect(rowsOver(NONE)).toEqual([]);
  expect(rowsOver({ ...NONE, requirementsOver: true }).sort()).toEqual(["refining_design", "requirements"]);
  expect(rowsOver({ ...NONE, preflightOver: true })).toEqual(["preflight"]);
  // The build's end ends Preflight too, one that never ran included.
  expect(rowsOver({ ...NONE, buildOver: true }).sort()).toEqual(["audits", "demanding", "mechanical", "preflight", "standard"]);
  expect(rowsOver({ requirementsOver: true, buildOver: true, preflightOver: true, mergeStarted: true }).sort()).toEqual([...DEFAULTS_ROWS].sort());
});

it("keep the choices in force when each came to be over, until it opens again", () => {
  const first = savedRowsOver(undefined, ["preflight"], inForce("opus"), "2026-12-01T10:00:00Z");
  expect(first).toEqual({ rows: { preflight: { first: choice("opus"), fallbacks: [choice("sonnet")], at: "2026-12-01T10:00:00Z" } } });
  // The models changed since: the row that was over keeps its own, and the new one takes these.
  const next = savedRowsOver(first, ["preflight", "audits"], inForce("fable"), "2026-12-01T11:00:00Z");
  expect(next!.rows.preflight).toEqual(first!.rows.preflight);
  expect(next!.rows.audits).toMatchObject({ first: choice("fable"), at: "2026-12-01T11:00:00Z" });
  // Preflight opened again, as after a pause between phases, and is over a second time.
  const open = savedRowsOver(next, ["audits"], inForce("fable"), "2026-12-01T12:00:00Z");
  expect(open!.rows).not.toHaveProperty("preflight");
  expect(savedRowsOver(open, ["preflight", "audits"], inForce("sonnet"), "2026-12-01T13:00:00Z")!.rows.preflight!.first).toEqual(choice("sonnet"));
  expect(savedRowsOver(next, [], inForce("fable"), "2026-12-01T12:00:00Z")).toBeUndefined();
});

it("keep the one model with no fallback under One for everything, and how models were picked once every row is over", () => {
  const all = savedRowsOver(undefined, DEFAULTS_ROWS, inForce("opus", "one_model"), "2026-12-01T10:00:00Z")!;
  expect(all.rows.audits).toMatchObject({ first: choice("haiku"), fallbacks: [] });
  expect(all.all).toMatchObject({ mode: "one_model", oneModel: choice("haiku"), use: "threshold" });
  expect(savedRowsOver(all, DEFAULTS_ROWS, inForce("fable"), "2026-12-01T11:00:00Z")).toEqual(all);
  expect(() => assertRowsOver(all)).not.toThrow();
  // A run that goes on after this one starts with what its requirements ran with, and nothing else.
  expect(Object.keys(carriedRowsOver(all)!.rows).sort()).toEqual(["refining_design", "requirements"]);
  expect(carriedRowsOver(savedRowsOver(undefined, ["preflight"], inForce("opus"), "2026-12-01T10:00:00Z"))).toBeUndefined();
});
