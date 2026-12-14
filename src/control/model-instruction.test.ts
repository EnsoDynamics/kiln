// The model command's journal inputs after the Preflight and Pull request rows were split
// (Kiln Preflight and Pull Request Models AC-SPLIT-02, AC-SPLIT-03).

import { describe, expect, it } from "vitest";
import { REMOVED_PREFLIGHT_PR } from "../models/model-defaults.js";
import { validateInstruction } from "./commands.js";
import { ControlFailure } from "./result.js";

const instruction = (inputs: Record<string, unknown>) => ({ action: "model", command_id: "cmd-1", execution_id: "exec-1", status_token: "token", inputs: { agent_id: "claude_code", model: "sonnet", effort: "low", ...inputs } });

describe("the model command's targets", () => {
  it("admits the Preflight and Pull request targets", () => {
    expect(validateInstruction(instruction({ preflight: true })).inputs).toMatchObject({ preflight: true });
    expect(validateInstruction(instruction({ pull_request: true })).inputs).toMatchObject({ pull_request: true });
  });

  it("refuses the shared target when given, and reads one an older Kiln already admitted as it was saved", () => {
    let failure: unknown;
    try { validateInstruction(instruction({ preflight_pr: true })); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(ControlFailure);
    expect(failure).toMatchObject({ code: "removed_command", message: REMOVED_PREFLIGHT_PR });
    expect(validateInstruction(instruction({ preflight_pr: true }), true).inputs).toMatchObject({ preflight_pr: true, model: "sonnet" });
    // A saved one is still checked as any target is: one target, and a choice or Use the default.
    expect(() => validateInstruction(instruction({ preflight_pr: true, audits: true }), true)).toThrow("Choose one target");
    expect(() => validateInstruction(instruction({ preflight_pr: "yes" }), true)).toThrow("Choose one target");
    expect(() => validateInstruction({ ...instruction({ preflight_pr: true }), inputs: { preflight_pr: true } }, true)).toThrow("Give --agent and --model");
  });
});
