// What a stopped audit has done so far, read from real Git (Kiln Run It Again AC-PAGE-03, AC-AGAIN-01):
// which phase documents count as the completion phases it added, the ones the plan can't place
// included, so its page never says "Nothing yet" of an audit that left one.

import { afterEach, describe, expect, it } from "vitest";
import { commitFiles, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { findExecutable } from "../platform/helper-process.js";
import { auditRunAgainPrompt } from "../session/prompts.js";
import { readAuditWork, type AuditWork } from "./stopped-audit.js";

let sandbox: Sandbox;
afterEach(async () => { await sandbox.cleanup(); });

const DIRECTORY = "docs/prds/returns";
const phase = (id: string, title: string, more = "") => `# Phase ${id}: ${title}\n${more}`;
const FIRST = { "phase-1-form.md": phase("1", "Form"), "phase-2-labels.md": phase("2", "Labels") };

/** The audit's work after `change` is committed on top of the two phases its first snapshot had. */
async function workAfter(change: (repository: string) => void): Promise<AuditWork> {
  sandbox = createSandbox();
  const repository = createRepository(sandbox, "acme-shop");
  commitFiles(sandbox, repository, DIRECTORY, FIRST);
  const startCommit = git(sandbox, repository, "rev-parse", "HEAD").trim();
  change(repository);
  const work = await readAuditWork({ git: findExecutable("git", sandbox.env)!, env: sandbox.env }, {
    repositories: [{ name: "acme-shop", worktreePath: repository, baseBranch: "develop", startCommit }], branch: "develop", prdWorktree: repository, prdDirectory: DIRECTORY, reportPath: "report.json",
    first: {
      requirements: { repository: "acme-shop" }, cancelled: ["3"], plan: [{ id: "1" }, { id: "2" }],
      repositories: [{ repository: "acme-shop", files: Object.fromEntries(Object.keys(FIRST).map(name => [`${DIRECTORY}/${name}`, {}])) }],
    } as never,
  });
  if ("unknown" in work) throw new Error(work.unknown);
  return work;
}
const added = (files: Record<string, string>) => workAfter(repository => commitFiles(sandbox, repository, DIRECTORY, files));

describe("the completion phases an audit added", () => {
  it("are those its first snapshot didn't have, in the plan's order", async () => {
    const work = await added({ "phase-5-exports.md": phase("5", "Exports"), "phase-4-refunds.md": phase("4", "Refunds") });
    expect(work.completionPhases).toEqual([{ id: "4", title: "Refunds" }, { id: "5", title: "Exports" }]);
    expect(work.nothingYet).toBe(false);
  });

  it.each<[string, Record<string, string>, { file: string; problem: string }[]]>([
    ["has an id Kiln can't read", { "phase-x-exports.md": phase("x", "Exports") }, [{ file: "phase-x-exports.md", problem: `phase-x-exports.md has a phase id Kiln can't read: "x".` }]],
    ["repeats an earlier phase's id, though its file sorts first", { "phase-2-exports.md": phase("2", "Exports") }, [{ file: "phase-2-exports.md", problem: "phase-2-exports.md and phase-2-labels.md both have phase id 2." }]],
    ["shares an unreadable id with another", { "phase-x-a.md": phase("x", "A"), "phase-x-b.md": phase("x", "B") }, ["a", "b"].map(one => ({ file: `phase-x-${one}.md`, problem: `phase-x-${one}.md has a phase id Kiln can't read: "x".` }))],
    ["shares its id with another it added", { "phase-4-a.md": phase("4", "A"), "phase-4-b.md": phase("4", "B") }, ["a", "b"].map(one => ({ file: `phase-4-${one}.md`, problem: "phase-4-a.md and phase-4-b.md both have phase id 4." }))],
    ["is a child its parent doesn't list", { "phase-2a-exports.md": phase("2a", "Exports") }, [{ file: "phase-2a-exports.md", problem: "phase-2a-exports.md is phase 2a, but phase-2-labels.md doesn't list it under ## Split into." }]],
    ["was split from a phase that isn't in the plan either", { "phase-2a-exports.md": phase("2a", "Exports", "\n## Split into\n\n| Phase | What |\n|---|---|\n| 2a1 | Rows |\n"), "phase-2a1-rows.md": phase("2a1", "Rows") }, [
      { file: "phase-2a-exports.md", problem: "phase-2a-exports.md is phase 2a, but phase-2-labels.md doesn't list it under ## Split into." },
      { file: "phase-2a1-rows.md", problem: "phase-2a1-rows.md is phase 2a1, and the phase it was split from isn't in the plan either." }]],
  ])("include one that %s, saying why the plan can't place it", async (_why, files, unplaced) => {
    const work = await added(files);
    expect(work.completionPhases.map(one => one.unplaced)).toEqual(unplaced);
    expect(work.nothingYet).toBe(false);
    const prompt = auditRunAgainPrompt({ auditSession: "Run the audit.", deliveryAudit: true, earlierSession: true, work: work.repositories, multiRepository: false, reportPath: "report.json", reportExists: false, completionPhases: work.completionPhases });
    for (const { file, problem } of unplaced) { expect(prompt).toContain(`\`${file}\``); expect(prompt).toContain(problem); }
  });

  it("leave out one the audit cancelled and one it only renamed", async () => {
    const work = await workAfter(repository => {
      git(sandbox, repository, "mv", `${DIRECTORY}/phase-2-labels.md`, `${DIRECTORY}/phase-2-printed-labels.md`);
      commitFiles(sandbox, repository, DIRECTORY, { "phase-4-refunds.md": phase("4", "Refunds", "\n**Cancelled:** 2026-12-20 — folded into phase 2\n") });
    });
    expect(work.completionPhases).toEqual([]);
  });
});
