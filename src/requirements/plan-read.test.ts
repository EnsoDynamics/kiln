import { describe, expect, it } from "vitest";
import { runPlanRead } from "./plan-read.js";
import { ANTIGRAVITY_LAUNCH_UNAVAILABLE } from "../agents/antigravity-models.js";

describe("the plan read on Cursor CLI", () => {
  it("refuses before starting a session when the choice has no saved configuration, so Cursor's own default never runs (AC-MODEL-02)", async () => {
    const result = await runPlanRead({ agentId: "cursor", choice: { model: "composer-2.5", modelName: "Composer 2.5" }, claude: "claude", env: {}, root: "/nonexistent", skillPath: "using-the-enso-method", methodFolder: "/nonexistent", signal: new AbortController().signal });
    expect(result).toEqual({ ok: false, reason: "The Requirements stages choice on Cursor CLI has no saved configuration and reviewed billing to read the plan on." });
  });
});

describe("the plan read on Antigravity CLI", () => {
  it("refuses before starting a session, naming Antigravity CLI, until Kiln can run work on it (Kiln Antigravity CLI, phase 1)", async () => {
    const result = await runPlanRead({ agentId: "antigravity", choice: { model: "gemini-neon", modelName: "Gemini 4 Neon", effort: "high" }, claude: "claude", env: {}, root: "/nonexistent", skillPath: "using-the-enso-method", methodFolder: "/nonexistent", signal: new AbortController().signal });
    expect(result).toEqual({ ok: false, reason: ANTIGRAVITY_LAUNCH_UNAVAILABLE });
  });
});
