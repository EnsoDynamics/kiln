// A cancelled phase on the home screen (Kiln Home Next Step AC-READ-01): neither built nor left to
// build, counted apart on a Finished line, never named next, and a plan whose every phase was
// cancelled is finished once merged. Real repositories, read by the real scan.

import { stageNames, statuses } from "../test-support/home-track.js";
import { afterEach, expect, it } from "vitest";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { allBuiltWords, scanRepository } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const prd = (title: string) => `# PRD: ${title}\n\n## Summary\n\n${title} work.\n`;
const design = "# Technical Design\n";
const phase = (id: string, line = "") => `# Phase ${id}: Part ${id}\n${line}\n## Acceptance criteria covered\nAC-X-01\n`;
const closed = (id: string) => phase(id, "**Closed:** 2026-11-01\n");
const cancelled = (id: string) => phase(id, "**Cancelled:** 2026-11-02\n");

it("counts cancelled phases apart, never names one next, and lists a plan cancelled in full as finished", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  // Eleven built and one cancelled, as Kiln Continue Added Phases is: built, and Finished once merged.
  const lending: Record<string, string> = { "lending-prd.md": prd("Lending"), "technical-design.md": design };
  for (let id = 1; id <= 11; id++) lending[`phase-${id}-part.md`] = closed(String(id));
  lending["phase-12-part.md"] = cancelled("12");
  commitFiles(sandbox, repo, "docs/changes/lending", lending);
  // Every phase cancelled before any was built.
  commitFiles(sandbox, repo, "docs/changes/dropped", { "dropped-prd.md": prd("Dropped"), "technical-design.md": design, "phase-1-part.md": cancelled("1"), "phase-2-part.md": cancelled("2") });
  // A build under way whose next phase in order was cancelled.
  commitFiles(sandbox, repo, "docs/changes/returns", { "returns-prd.md": prd("Returns"), "technical-design.md": design, "phase-1-part.md": closed("1"), "phase-2-part.md": cancelled("2"), "phase-3-part.md": phase("3") });
  // Cancelled alongside a phase document Kiln can't read: nothing establishes the plan is cancelled in full.
  commitFiles(sandbox, repo, "docs/changes/unread", { "unread-prd.md": prd("Unread"), "technical-design.md": design, "phase-1-part.md": cancelled("1"), "phase-notes.md": "# Notes\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const line = (title: string) => scan.items.find(item => item.title === title)!;

  expect(line("Lending")).toMatchObject({ group: "finished", finished: { phases: 11, cancelled: 1, sharedBranch: "develop" } });
  expect(line("Dropped")).toMatchObject({ group: "finished", finished: { phases: 0, cancelled: 2, sharedBranch: "develop" } });
  expect(line("Unread").group).not.toBe("finished");
  expect(line("Unread").group).not.toBe("needsYou");
  expect(line("Returns").group).not.toBe("finished");
  // The cancelled phase has no piece on the track and Build counts only eligible phases (AC-READ-01, AC-PATH-07).
  expect(stageNames(line("Returns"))).toContain("Build · 1 of 2 phases");
  expect(Object.keys(statuses(line("Returns"))).filter(key => key.startsWith("phase:"))).toEqual(["phase:1", "phase:3"]);
  expect(line("Returns").nextStep).toMatchObject({ title: expect.stringMatching(/^Phase 3: .*\(2 of 2\)$/), detail: "1 of 2 phases built, 1 cancelled" });
});

it("says how many phases are built on a Ready to merge line, cancelled ones apart", () => {
  expect(allBuiltWords(11, 1)).toBe("All 11 phases are built, 1 cancelled");
  expect(allBuiltWords(1, 0)).toBe("Its 1 phase is built");
  expect(allBuiltWords(0, 2)).toBe("Its 2 phases are cancelled");
});
