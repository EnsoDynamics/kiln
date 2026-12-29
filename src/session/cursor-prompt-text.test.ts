// Cursor saves a pasted prompt with its whitespace normalized. Recorded on the native CLI
// 2026.11.22-e9042b2: Kiln sends that form, so its check of the saved row compares like with like.
import { describe, expect, it } from "vitest";
import { cursorPromptText } from "./prompts.js";

describe("the prompt text Kiln sends Grok Build", () => {
  it("is already in the form Grok Build saves, so Grok Build changes nothing", () => {
    expect(cursorPromptText("line with trailing spaces   \n\tline starting with a tab\nA\n\n\n\nB after three blank lines\nC\r\nD after CRLF\n  indented line"))
      .toBe("line with trailing spaces   \n  line starting with a tab\nA\n\nB after three blank lines\nC\n\nD after CRLF\n  indented line");
  });

  it("collapses the blank line an embedded report's own newline adds before the next section", () => {
    expect(cursorPromptText('Prior accepted work:\n{\n  "outcome": "passed"\n}\n\n\nCurrent development authority')).toBe('Prior accepted work:\n{\n  "outcome": "passed"\n}\n\nCurrent development authority');
  });

  it("drops blank lines at the start and end, and leaves normalized text unchanged", () => {
    expect(cursorPromptText("\n\nRun it.\n\n")).toBe("Run it.");
    const normal = "Run it.\n\n  Then report.";
    expect(cursorPromptText(normal)).toBe(normal);
  });
});
