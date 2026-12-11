// A cancelled phase on the home screen (Kiln Home Next Step AC-READ-01): neither built nor left to
// build, counted apart on a Finished line, never named next, and a plan whose every phase was
// cancelled is finished once merged. Real repositories, read by the real scan.

import { stageNames, statuses } from "../test-support/home-track.js";
import { afterEach, expect, it } from "vitest";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { allBuiltWords, scanRepository } from "./scan.js";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newRequirements } from "../requirements/stages.js";
import { newPrdRecord } from "../state/new-record.js";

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

// Catches an unmerged plan cancelled in full counting a cancelled phase as built or to build, or naming one next (AC-READ-01).
it("counts an unmerged plan cancelled in full apart, with no phase on its track and none named next", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "feature/dropped");
  commitFiles(sandbox, repo, "docs/changes/dropped", { "dropped-prd.md": prd("Dropped"), "technical-design.md": design, "phase-1-part.md": cancelled("1"), "phase-2-part.md": cancelled("2") });
  git(sandbox, repo, "switch", "-q", "develop");
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const line = scan.items.find(item => item.title === "Dropped")!;
  expect(line).toMatchObject({ group: "idle", branch: { name: "feature/dropped", marks: ["not_merged"] }, nextStep: { title: "Delivery audit", skill: "delivery-audit", detail: "0 of 0 phases built, 2 cancelled" } });
  expect(Object.keys(statuses(line)).filter(key => key.startsWith("phase:"))).toEqual([]);
  expect(stageNames(line)).toContain("Build");
});

// Catches a line Kiln's requirements run holds counting a cancelled phase as written (AC-READ-01).
it("says a requirements run's phase plan cancelled in full is 0 written, 2 cancelled", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "feature/dropped");
  commitFiles(sandbox, repo, "docs/prds/dropped", { "dropped-prd.md": prd("Dropped"), "dropped-technical-design.md": design, "phase-1-part.md": cancelled("1"), "phase-2-part.md": cancelled("2") });
  git(sandbox, repo, "switch", "-q", "develop");
  const path = "docs/prds/dropped";
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: "dropped", settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: "dropped", prdDirectoryFromRoot: path }, undefined) });
  const at = "2026-11-27T01:00:00Z";
  // A feedback round under way: the line says what the documents show.
  one.startedAt = at; one.settings.featureBranch = "feature/dropped";
  one.requirements = { ...newRequirements(), stages: [{ activityId: "a1", key: "feedback#1", task: "feedback", ran: [], reaches: [], startedAt: at }] };
  const work: SavedWork = { root: "/state", directory: `/state/${path}`, record: one, canonical: path, observedAt: new Date().toISOString() };
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [work], probe: async () => ({ state: "not_running" }) });
  const line = scan.items.find(item => item.path === path)!;
  expect(line.nextStep?.title).toBe("Phase plan of 0 written, 2 cancelled");
  expect(Object.keys(statuses(line)).filter(key => key.startsWith("phase:"))).toEqual([]);
});
