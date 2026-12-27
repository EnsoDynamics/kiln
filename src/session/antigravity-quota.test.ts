// Antigravity CLI's quota message, as a person's run showed it on 2026-12-27 (Kiln Antigravity CLI AC-LIMIT-04).
import { describe, expect, it } from "vitest";
import { quotaNotice } from "./antigravity-quota.js";

const AT = "2026-12-27T20:54:00Z";
const NOTICE = "⚠️ Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4h7m34s.";

describe("Antigravity CLI's quota message", () => {
  it("is read with the reset it gives, alone or after what the agent said", () => {
    expect(quotaNotice(NOTICE, AT)).toEqual({ text: NOTICE, resetsAt: "2026-12-28T01:01:34.000Z" });
    expect(quotaNotice(`${NOTICE}\n`, AT)?.resetsAt).toBe("2026-12-28T01:01:34.000Z");
    expect(quotaNotice(`Reading the plan.${NOTICE}`, AT)).toEqual({ text: NOTICE, resetsAt: "2026-12-28T01:01:34.000Z" });
    expect(quotaNotice("Third-party quota reached. Resets in 3d2h.", AT)?.resetsAt).toBe("2026-12-30T22:54:00.000Z");
  });
  it("has no reset when the message gives none", () => {
    expect(quotaNotice("⚠ Individual quota reached.", AT)).toEqual({ text: "⚠ Individual quota reached." });
  });
  it("isn't read from text that only mentions one", () => {
    expect(quotaNotice("I handled the case where the individual quota reached its cap. Resets in 4h.", AT)).toBeUndefined();
    expect(quotaNotice(`${NOTICE}\nThe form now shows that message.`, AT)).toBeUndefined();
    expect(quotaNotice(undefined, AT)).toBeUndefined();
  });
});
