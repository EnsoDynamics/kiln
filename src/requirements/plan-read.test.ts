import { describe, expect, it } from "vitest";
import { runPlanRead } from "./plan-read.js";

describe("the plan read on Cursor CLI", () => {
  it("refuses before starting a session when the choice has no saved configuration, so Cursor's own default never runs (AC-MODEL-02)", async () => {
    const result = await runPlanRead({ agentId: "cursor", choice: { model: "composer-2.5", modelName: "Composer 2.5" }, claude: "claude", env: {}, root: "/nonexistent", skillPath: "using-the-enso-method", methodFolder: "/nonexistent", signal: new AbortController().signal });
    expect(result).toEqual({ ok: false, reason: "The Requirements stages choice on Cursor CLI has no saved configuration and reviewed billing to read the plan on." });
  });
});

describe("the plan read on Antigravity CLI", () => {
  it("refuses before starting a session when the account doesn't offer the chosen model now, so Antigravity's own default never runs (Kiln Antigravity CLI AC-CHOOSE-05)", async () => {
    const result = await runPlanRead({ agentId: "antigravity", choice: { model: "gemini-neon", modelName: "Gemini 4 Neon", effort: "high" }, claude: "claude", env: {}, root: "/nonexistent", skillPath: "using-the-enso-method", methodFolder: "/nonexistent", signal: new AbortController().signal });
    expect(result).toEqual({ ok: false, reason: "Antigravity CLI's model list doesn't offer Gemini 4 Neon." });
  });
});
