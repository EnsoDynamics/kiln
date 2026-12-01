import { describe, expect, it } from "vitest";
import { runPlanRead } from "./plan-read.js";

describe("the plan read on Cursor CLI", () => {
  it("refuses before starting a session, since the read launches only Claude Code or Codex", async () => {
    const result = await runPlanRead({ agentId: "cursor", choice: { model: "composer-2.5", modelName: "Composer 2.5" }, claude: "claude", env: {}, root: "/nonexistent", skillPath: "using-the-enso-method", methodFolder: "/nonexistent", signal: new AbortController().signal });
    expect(result).toEqual({ ok: false, reason: "Kiln reads the requirements plan with Claude Code or Codex, not Cursor CLI. Choose one of them for the Requirements stages row." });
  });
});
