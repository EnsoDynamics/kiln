// The home page's one plan line, and `kiln home list`'s, from each repository's plan read (Kiln Cursor
// CLI and Ordered Fallbacks AC-MODEL-06, AC-ROUTE-04, AC-SPEND-02).

import { expect, it } from "vitest";
import { planLine } from "./home.js";
import type { HomePlanResult } from "./home-plan.js";

const plan = { stages: [] } as unknown as NonNullable<HomePlanResult["plan"]>;
const fallback = { used: true, slot: 1 } as NonNullable<HomePlanResult["fallback"]>;

it.each<[string, HomePlanResult[], object]>([
  ["a kept plan whose second read failed", [{ outcome: "known", plan, failure: "Refused.", agent: "Codex" }], { status: "failed", failure: "Refused.", kept: true, agent: "Codex" }],
  ["a kept plan whose second read waits for billing", [{ outcome: "known", plan, waitsForBilling: true }], { status: "none", waitsForBilling: true, kept: true }],
  ["a refusal before a wait for billing", [{ outcome: "metered", waitsForBilling: true, failure: "Refused.", agent: "Codex" }], { status: "none", waitsForBilling: true, failure: "Refused.", agent: "Codex" }],
  ["a plan read on a fallback, beside one that wasn't", [{ outcome: "known", plan, agent: "Claude Code" }, { outcome: "known", plan, agent: "Codex", fallback }], { status: "read", agent: "Codex", fallback }],
  ["a failed read among others", [{ outcome: "known", plan }, { outcome: "metered", waitsForBilling: true }, { outcome: "failed", failure: "Codex is not on PATH." }], { status: "failed", failure: "Codex is not on PATH." }],
  ["a live plan lock beside a failure", [{ outcome: "busy", agent: "Claude Code" }, { outcome: "failed", failure: "Codex is not on PATH." }], { status: "failed", failure: "Codex is not on PATH.", reading: { agent: "Claude Code" } }],
  ["a live plan lock beside a billing wait", [{ outcome: "busy", agent: "Codex" }, { outcome: "metered", waitsForBilling: true }], { status: "none", waitsForBilling: true, reading: { agent: "Codex" } }],
  ["no read", [{ outcome: "unavailable" }], { status: "none" }],
])("says %s", (_, results, line) => { expect(planLine(results)).toEqual(line); });
