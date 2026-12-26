// What a failed launch's saved reason may hold (Kiln Run It Again AC-RETRY-04): what Kiln found,
// with no credential in it and no longer than a page can show.

import { expect, it } from "vitest";
import { launchErrorText } from "./launch-end.js";

it.each([
  ["a credential the agent was given", "refused canary-value-1 for this account", "refused [removed] for this account"],
  ["a bearer header", "401 from Authorization: Bearer abc.def-ghi", "401 from Authorization: Bearer [removed]"],
  ["something that looks like a key", "bad key sk-proj_abcdefgh123", "bad key [removed]"],
])("leaves out %s", (_, message, saved) => {
  expect(launchErrorText(new Error(message), { ANTHROPIC_API_KEY: "canary-value-1", HOME: "/refused" })).toBe(saved);
});

it("keeps a long one's start", () => {
  const saved = launchErrorText("spawn failed ".repeat(200), {});
  expect(saved).toHaveLength(1000);
  expect(saved).toMatch(/^spawn failed .*…$/);
});
