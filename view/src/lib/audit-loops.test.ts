import { describe, expect, it } from "vitest";
import { LOOP_STOP_LINE } from "./audit-loops.js";

describe("the stored loop stop (AC-STOP-05)", () => {
  it("gives a stored loop stop the engine's one line", () => {
    expect(LOOP_STOP_LINE).toBe("Kiln no longer stops at a loop limit. Check again to go on.");
  });
});
