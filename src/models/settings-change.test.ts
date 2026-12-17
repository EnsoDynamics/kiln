// The changes a save sends (Kiln Model Modes AC-SAVE-03; Kiln Accounts and Usage AC-VIEW-02): a
// change goes with what the page shows under a choice it changes, and nothing else.

import { describe, expect, it } from "vitest";
import { carried, sameChoice, sameFallbacks, type SettingsChange } from "./settings-change.js";

const every = (percent: number) => ({ claude_code: percent, codex: percent, cursor: percent, antigravity: percent });
/** Antigravity CLI's threshold isn't in the file, as after an upgrade. */
const unset = { claude_code: true, codex: true, cursor: true, antigravity: false };
const opus = (effort: string) => ({ agentId: "claude_code" as const, family: "opus", effort });
const sol = (effort: string) => ({ agentId: "codex" as const, family: "sol", effort });

describe("a change with what the page shows under it (AC-SAVE-03)", () => {
  it("adds the one model or the threshold only to a change that selects their choice and names none", () => {
    const shown = { oneModel: sol("high"), fallback: { use: "never" as const, thresholds: every(70) } };
    expect(carried({ mode: "recommended" }, shown)).toEqual({ mode: "recommended" });
    expect(carried({ mode: "one_model" }, shown)).toEqual({ mode: "one_model", oneModel: sol("high") });
    expect(carried({ mode: "one_model", oneModel: opus("low") }, shown)).toEqual({ mode: "one_model", oneModel: opus("low") });
    expect(carried({ fallback: { use: "threshold" } }, shown)).toEqual({ fallback: { use: "threshold", threshold: 70 } });
    expect(carried({ fallback: { use: "threshold", threshold: 50 } }, shown)).toEqual({ fallback: { use: "threshold", threshold: 50 } });
    expect(carried({ fallback: { use: "never" } }, shown)).toEqual({ fallback: { use: "never" } });
    // With agents set apart, the threshold setting goes with each agent's shown (Kiln Accounts and Usage AC-THRESH-01).
    const apart = { ...shown, fallback: { use: "never" as const, thresholds: { ...every(95), cursor: 80 }, set: unset } };
    expect(carried({ fallback: { use: "threshold" } }, apart)).toEqual({ fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80 } } });
  });

  it("copies the one model it carries, so a later change to what is shown can't reach the change", () => {
    const shown = { oneModel: { agentId: "cursor" as const, model: "astra", parameters: { fast: true } }, fallback: { use: "never" as const, thresholds: every(95) } };
    const change = carried<SettingsChange>({ mode: "one_model" }, shown);
    shown.oneModel.parameters.fast = false;
    expect(change.oneModel).toEqual({ agentId: "cursor", model: "astra", parameters: { fast: true } });
  });
});

describe("comparing choices", () => {
  it("counts agent, family and effort", () => {
    expect(sameChoice(opus("high"), opus("high"))).toBe(true);
    expect(sameChoice(opus("high"), opus("low"))).toBe(false);
    expect(sameChoice(opus("high"), sol("high"))).toBe(false);
    expect(sameFallbacks([sol("high")], [sol("high")])).toBe(true);
    expect(sameFallbacks([sol("high")], [sol("high"), opus("high")])).toBe(false);
  });
});
