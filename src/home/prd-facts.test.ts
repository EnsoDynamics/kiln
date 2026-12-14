// What the home screen reads from a PRD file itself (Kiln Home Status and Navigation AC-TRACK-05,
// AC-DONE-02): the PRD's own Closed line, and its Summary's first paragraph as plain text.

import { expect, it } from "vitest";
import { prdClosed, prdClosedReference, summaryOf } from "./prd-facts.js";

it("reads a Closed line only before the PRD's first section, outside code fences (AC-DONE-02)", () => {
  expect(prdClosed("# PRD: Returns\n\n**Closed:** 2026-11-02\n\n## Summary\n\nText.\n")).toBe(true);
  expect(prdClosed("# PRD: Returns\n\n**Closed:** 2026-11-02\n")).toBe(true);
  expect(prdClosed("# PRD: Returns\n\n## Summary\n\n**Closed:** 2026-11-02\n")).toBe(false);
  expect(prdClosed("# PRD: Returns\n\n```\n**Closed:** 2026-11-02\n```\n\n## Summary\n")).toBe(false);
  expect(prdClosed("")).toBe(false);
});

it("gives the Summary's first paragraph as plain text, and nothing without one (AC-TRACK-05)", () => {
  expect(summaryOf("# PRD: A\n\n## Summary\n\nFirst **bold** and *soft* and _under_ with `code`\nand [a link](x.md) and ![a picture](p.png).\n\nSecond.\n")).toBe("First bold and soft and under with code and a link and a picture.");
  // A heading right after it ends it; snake_case words and arithmetic keep their marks.
  expect(summaryOf("# PRD: A\n\n## Summary\nUses saved_carts_v2 and 2 * 3 * 4.\n## Business Context\n")).toBe("Uses saved_carts_v2 and 2 * 3 * 4.");
  // A list as the first block is read as the paragraph's lines.
  expect(summaryOf("# PRD: A\n\n## Summary\n\n- One thing\n- Another\n")).toBe("- One thing - Another");
  expect(summaryOf("# PRD: A\n\n## Summary\n\n## Next\n")).toBeUndefined();
  expect(summaryOf("# PRD: A\n\n## Business Context\n\nText.\n")).toBeUndefined();
  expect(summaryOf("# PRD: A\n\n```\n## Summary\n```\n\nText.\n")).toBeUndefined();
});

// Catches a restored Closed line dated by its repair, and a commit link elsewhere in the PRD read as the closure's (AC-READ-03).
it("reads the commit a PRD's Closed line links, and nothing from a Closed line without one", () => {
  expect(prdClosedReference("# PRD: Returns\n\n**Closed:** 2026-12-06 · [landed in 361d5412](https://github.com/o/r/commit/361d5412)\n\n## Summary\n")).toBe("361d5412");
  expect(prdClosedReference("# PRD: Returns\n\n**Closed:** 2026-12-06\n\n## Summary\n\nSee [the fix](https://github.com/o/r/commit/361d5412).\n")).toBeUndefined();
  expect(prdClosedReference("# PRD: Returns\n\n**Closed:** 2026-12-06 · [notes](notes.md)\n")).toBeUndefined();
});
