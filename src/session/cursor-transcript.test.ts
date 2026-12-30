import { expect, it } from "vitest";
import { cursorQuotaRefusal } from "./cursor-transcript.js";

// AC-USAGE-03: only a confirmed quota refusal with one reliable future reset instant can schedule a retry.
const at = new Date("2026-12-01T12:00:00.000Z");

it.each([
  ["a future reset instant", "Usage limit reached. Resets at 2026-12-01T12:05:00Z", "2026-12-01T12:05:00.000Z"],
  ["a future reset instant with an offset", "You've hit your usage limit (resets_at=2026-12-01T08:30:00-04:00)", "2026-12-01T12:30:00.000Z"],
  ["a reset instant already past", "Usage limit reached. Resets at 2026-12-01T11:59:00Z", undefined],
  ["two reset instants", "Usage limit exceeded. Resets at 2026-12-01T12:05:00Z, or resets at 2026-12-01T13:00:00Z", undefined],
  ["a billing-cycle date alone", "You've reached your monthly usage limit. Your usage resets at 2026-12-15 with your billing cycle.", undefined],
  ["no reset at all", "Usage limit reached. Check your plan.", undefined],
])("reads a Grok Build quota refusal with %s", (_case, error, resetsAt) => {
  const refusal = cursorQuotaRefusal(error, at);
  expect(refusal).toEqual({ agentId: "cursor", label: "Grok Build usage", at: at.toISOString(), ...(resetsAt ? { resetsAt } : {}) });
});

it.each([
  "Connection reset by peer at 2026-12-01T12:05:00Z",
  "Rate limited. Try again later.",
  "Cannot use this model: claude-opus-4-8. Available models: auto",
])("does not treat %j as a quota refusal", error => {
  expect(cursorQuotaRefusal(error, at)).toBeUndefined();
});
