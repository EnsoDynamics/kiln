// A PRD built whole in one session, and what each line's work is (Kiln Home Status and Navigation
// AC-DONE-01, AC-DONE-02, AC-TRACK-02, AC-TRACK-05): a PRD with no phase document is built when the
// PRD itself carries a Closed line, Finished once that copy is on the shared branch, and its phase
// documents decide once it has one. Real repositories, read by the real scan.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

/** Commits `files` under `directory` with a committer date of its own, so which commit a date comes from shows. */
function commitAt(repo: string, directory: string, files: Record<string, string>, date: string): void {
  mkdirSync(join(repo, directory), { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(repo, directory, name), content);
  const env = { ...sandbox!.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  execFileSync("git", ["add", "-A"], { cwd: repo, env });
  execFileSync("git", ["commit", "-q", "-m", `change ${directory}`], { cwd: repo, env });
}

const prd = (title: string, header: string, summary?: string) => `# PRD: ${title}\n\n${header}${summary === undefined ? "" : `## Summary\n\n${summary}\n\n`}## Business Context\n\nWhy.\n`;
const design = "# Technical Design\n";

// Catches a PRD built in one session listing forever as "Technical design written, no phase plan", a Closed line
// further down the PRD counting, a Finished date that moves when later work edits the PRD, a PRD closed on a branch
// reading as Finished before the merge, and a line showing Markdown marks or more than the Summary's first paragraph.
it("files a closed PRD with no phase document under Finished once merged, and gives each PRD line its Summary (AC-DONE-01, AC-DONE-02, AC-TRACK-02, AC-TRACK-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const whole = "docs/changes/returns";
  // Built whole with no technical design, as a small change may be: the PRD step is done because the PRD is closed.
  commitAt(repo, whole, { "returns-prd.md": prd("Returns", "") }, "2026-11-01T10:00:00Z");
  commitAt(repo, whole, { "returns-prd.md": prd("Returns", "**Closed:** 2026-11-02\n\n") }, "2026-11-02T10:00:00Z");
  // Later work marks a criterion superseded: the PRD changes, its Closed line doesn't.
  commitAt(repo, whole, { "returns-prd.md": prd("Returns", "**Closed:** 2026-11-02\n\n**Superseded in part by:** later work\n\n") }, "2026-11-20T10:00:00Z");
  commitFiles(sandbox, repo, "docs/changes/designed", { "designed-prd.md": prd("Designed", ""), "technical-design.md": design });
  // A Closed line inside a section is not the PRD's.
  commitFiles(sandbox, repo, "docs/changes/quoted", { "quoted-prd.md": prd("Quoted", "", "**Closed:** is the line a finished leaf carries."), "technical-design.md": design });
  // A closed PRD that later gained a phase document: the phase documents decide.
  commitFiles(sandbox, repo, "docs/changes/reopened", { "reopened-prd.md": prd("Reopened", "**Closed:** 2026-11-03\n\n"), "technical-design.md": design, "phase-1-fix.md": "# Phase 1: Fix\n" });
  commitFiles(sandbox, repo, "docs/changes/labels", { "labels-prd.md": prd("Labels", ""), "technical-design.md": design });
  commitFiles(sandbox, repo, "source-material/digest", { "digest-brief.md": "# Brief: Digest\n\n## Summary\n\nA weekly email.\n" });
  commitFiles(sandbox, repo, "docs/changes/carts", { "carts-prd.md": prd("Carts", "**Source:** a request.\n\n", "Customers **save** a cart and come back to it\nfrom any device, with `saved_carts` kept for 30 days. See [the mockup](mockups/carts.html).\n\nA second paragraph stays out.") });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Coupons is closed on a branch merged by pull request: its date is the merge commit's.
  commitFiles(sandbox, repo, "docs/changes/coupons", { "coupons-prd.md": prd("Coupons", ""), "technical-design.md": design });
  git(sandbox, repo, "switch", "-qc", "feature/coupons");
  commitAt(repo, "docs/changes/coupons", { "coupons-prd.md": prd("Coupons", "**Closed:** 2026-11-05\n\n") }, "2026-11-05T10:00:00Z");
  git(sandbox, repo, "switch", "-q", "develop");
  const mergeEnv = { ...sandbox.env, GIT_AUTHOR_DATE: "2026-11-07T10:00:00Z", GIT_COMMITTER_DATE: "2026-11-07T10:00:00Z" };
  execFileSync("git", ["merge", "-q", "--no-ff", "-m", "Merge feature/coupons", "feature/coupons"], { cwd: repo, env: mergeEnv });
  git(sandbox, repo, "branch", "-qD", "feature/coupons");
  git(sandbox, repo, "push", "-q", "origin", "develop");
  // Labels is closed on a branch not merged yet.
  git(sandbox, repo, "switch", "-qc", "feature/labels");
  commitFiles(sandbox, repo, "docs/changes/labels", { "labels-prd.md": prd("Labels", "**Closed:** 2026-11-04\n\n") });
  git(sandbox, repo, "switch", "-q", "develop");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const line = (title: string) => scan.items.find(item => item.title === title)!;

  expect(line("Returns")).toMatchObject({ group: "finished", finished: { phases: 0, sharedBranch: "develop" }, steps: { source: "done", prd: "done", design: "done", plan: "done", build: "done" } });
  expect(Date.parse(line("Returns").finished!.landedAt!)).toBe(Date.parse("2026-11-02T10:00:00Z"));
  expect(line("Coupons")).toMatchObject({ group: "finished", finished: { phases: 0 } });
  expect(Date.parse(line("Coupons").finished!.landedAt!)).toBe(Date.parse("2026-11-07T10:00:00Z"));
  expect(line("Designed")).toMatchObject({ group: "idle", sentence: "Technical design written, no phase plan. Kiln continues from there." });
  expect(line("Quoted")).toMatchObject({ group: "idle", sentence: "Technical design written, no phase plan. Kiln continues from there." });
  expect(line("Reopened")).toMatchObject({ group: "idle", steps: { plan: "current", build: "empty" }, sentence: "Phase plan of 1 written. Kiln continues from there." });
  expect(line("Labels")).toMatchObject({
    group: "needsYou", state: { kind: "ready_to_merge" }, branch: { name: "feature/labels", marks: ["not_merged"] },
    sentence: "It is built whole, not split into phases. feature/labels isn't merged into develop yet.",
  });
  expect(line("Carts").summary).toBe("Customers save a cart and come back to it from any device, with saved_carts kept for 30 days. See the mockup.");
  expect(line("Designed")).not.toHaveProperty("summary");
  // Source material keeps the line it has, with no summary.
  expect(scan.items.find(item => item.where.startsWith("source-material/digest"))).toBeDefined();
  expect(scan.items.find(item => item.where.startsWith("source-material/digest"))).not.toHaveProperty("summary");
});
