// The slow reads a home scan defers (Kiln Home Next Step AC-NEXT-08; technical design, "Progressive display"): the
// hand-run audit history and a Finished line's landing walk leave only their own line waiting, Checking or without its
// date, and a scan after the queued read settles it. Real repositories, read by the real scan.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type RepositoryScan } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const prd = (title: string) => `# PRD: ${title}\n\n## Summary\n\n${title} work.\n`;
const phase = (id: string, line = "") => `# Phase ${id}: Part ${id}\n\n${line}## Acceptance criteria covered\nAC-X-0${id}\n`;

function commit(repo: string, files: Record<string, string>, message: string): void {
  for (const [file, content] of Object.entries(files)) { mkdirSync(join(repo, file, ".."), { recursive: true }); writeFileSync(join(repo, file), content); }
  execFileSync("git", ["add", "-A"], { cwd: repo, env: sandbox!.env });
  execFileSync("git", ["commit", "-q", "-m", message], { cwd: repo, env: sandbox!.env });
}

// Catches the hand-run audit read or the landing walk run inline, holding up every line in the scope, and a deferred audit
// read that lets its line look Ready to merge or name an audit before the history says which one is due.
it("leaves only the line whose audit history or landing is still being read waiting, and settles it on the scan after the read (AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createGithubOrigin(sandbox, "acme", "shop").url);
  // Returns: every phase built by hand on its branch, no audit yet: the delivery audit is next once the history is read.
  commit(repo, { "docs/changes/returns/returns-prd.md": prd("Returns"), "docs/changes/returns/phase-1-part.md": phase("1") }, "docs(returns): phase plan");
  // Labels: built on a branch and merged by pull request: Finished, linked once its landing is read.
  commit(repo, { "docs/changes/labels/labels-prd.md": prd("Labels"), "docs/changes/labels/phase-1-part.md": phase("1") }, "docs(labels): phase plan");
  git(sandbox, repo, "switch", "-qc", "feature/labels");
  commit(repo, { "docs/changes/labels/phase-1-part.md": phase("1", "**Closed:** 2026-11-01\n\n") }, "feat(labels): build part 1 (Phase 1 of labels)");
  git(sandbox, repo, "switch", "-q", "develop");
  execFileSync("git", ["merge", "-q", "--no-ff", "-m", "Merge pull request #7 from acme/feature/labels", "feature/labels"], { cwd: repo, env: sandbox.env });
  // Coupons: a PRD only, read without any deferred history.
  commit(repo, { "docs/changes/coupons/coupons-prd.md": prd("Coupons") }, "docs(coupons): draft PRD");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "switch", "-qc", "feature/returns");
  commit(repo, { "docs/changes/returns/phase-1-part.md": phase("1", "**Closed:** 2026-11-01\n\n"), "src/returns.ts": "export {};\n" }, "feat(returns): build part 1 (Phase 1 of returns)");
  git(sandbox, repo, "switch", "-q", "develop");

  const scan = () => scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), evidence: "defer" });
  const line = (found: RepositoryScan, title: string) => found.items.find(item => item.title === title)!;

  const first = await scan();
  expect(line(first, "Returns")).toMatchObject({ group: "idle", nextStep: { state: "checking", lead: "Checking next step…", title: "1 of 1 phase built" }, button: "open" });
  expect(JSON.stringify(line(first, "Returns").track)).not.toMatch(/"status":"(next|needs_you)"/);
  expect(line(first, "Labels")).toMatchObject({ group: "finished", finished: { build: "phased", phases: 1, sharedBranch: "develop" } });
  expect(line(first, "Labels").finished).not.toHaveProperty("landing");
  expect(line(first, "Labels").finished).toMatchObject({ landingChecking: true });
  expect(line(first, "Coupons")).toMatchObject({ button: "open" });
  expect(first.checks.length).toBeGreaterThanOrEqual(2);

  for (const check of first.checks) await check();
  const settled = await scan();
  expect(line(settled, "Returns").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "delivery-audit" });
  expect(line(settled, "Labels").finished).toMatchObject({ landing: { kind: "pull_request", number: 7 } });
  expect(line(settled, "Labels").finished?.landedAt).toBeDefined();
  expect(line(settled, "Labels").finished).not.toHaveProperty("landingChecking");
  expect(settled.checks).toEqual([]);
});
