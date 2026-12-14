// What a requirements session is told about browsers (Kiln Requirements Stages, "What a session is told"):
// nothing opened in a visible browser, since Kiln opens the review for the person, while headless rendering stays allowed.
import { describe, expect, it } from "vitest";
import { requirementsPrompt } from "./prompts.js";

const values = { skillPath: "/skills/using-the-enso-method/SKILL.md", work: "docs/prds/customer-returns", worktree: "/work/customer-returns", branch: "prd/customer-returns", holds: "requirements_finished" };

describe.each(["stage", "review", "feedback"] as const)("the requirements %s prompt", task => {
  const prompt = requirementsPrompt(task, values);

  it("opens nothing in a visible browser, the review included", () => {
    expect(prompt).toContain("Open nothing in a visible browser, the review included, since Kiln opens it for the person;");
    expect(prompt).not.toContain("open a browser");
  });

  it("lets the session render pages headlessly", () => {
    expect(prompt).toContain("rendering pages in a headless browser, such as capturing screenshots or checking a page you made, is allowed.");
  });

  it("still forbids the rest of what it forbade", () => {
    expect(prompt).toContain("Do not open a pull request, merge, build, or change branches.");
  });
});
