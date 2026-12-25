// When "Saved as your defaults." ends on both tabs (Kiln Follow Your Run UI AC-DEFAULTS-01).
import { expect, it } from "vitest";
import { stillSaved } from "./tab-line.js";

it("holds until something on the tab changes, differs again from anywhere, or the pull request opens", () => {
  const saved = { standing: "defaults", canSave: false } as const;
  expect(stillSaved(saved, true)).toBe(true);
  expect(stillSaved(saved, false)).toBe(false);
  expect(stillSaved({ standing: "own", canSave: true }, true)).toBe(false);
  expect(stillSaved({ standing: "closed", canSave: false }, true)).toBe(false);
});
