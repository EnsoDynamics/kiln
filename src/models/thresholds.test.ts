import { describe, expect, it } from "vitest";
import { fallsBackWords, thresholdsWithPhases } from "./thresholds.js";

describe("an account's threshold with phases in parallel (Kiln Parallel Phases AC-THRESH-01, AC-THRESH-02)", () => {
  it("comes down 5 points for each phase on the account beyond the first, never below 1", () => {
    expect(thresholdsWithPhases({ claude_code: 95, codex: 95, cursor: 80, antigravity: 95 }, { claude_code: 3, codex: 1 })).toEqual({ claude_code: 85, codex: 95, cursor: 80, antigravity: 95 });
    expect(thresholdsWithPhases({ claude_code: 6, codex: 95, cursor: 80, antigravity: 95 }, { claude_code: 3 }).claude_code).toBe(1);
  });

  it("states the rule at the number chosen, from more phases while more are on the account than it allows", () => {
    expect(fallsBackWords(95)).toBe("Falls back at 95%");
    expect(fallsBackWords(95, { maximum: 2, phases: 1 })).toBe("Falls back at 90% while two phases are in progress on it · 95% for one");
    expect(fallsBackWords(95, { maximum: 3, phases: 0 })).toBe("Falls back at 85% while three phases are in progress on it · 90% for two · 95% for one");
    expect(fallsBackWords(80, { maximum: 2, phases: 3 })).toBe("Falls back at 70% while three phases are in progress on it · 75% for two · 80% for one");
  });
});
