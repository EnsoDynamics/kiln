// The slow reads a home scan defers (Kiln Home Next Step AC-NEXT-08; technical design, "Progressive display"): the
// hand-run audit history and a Finished line's landing walk leave only their own line waiting, Checking or without its
// date, and a scan after the queued read settles it. Real repositories, read by the real scan.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type RepositoryScan } from "./scan.js";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import type { PrdRecord } from "../state/records.js";
import { AuditStore } from "../audit/storage.js";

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

// Catches a started run's audit currentness read, which reads the run's worktrees and hashes every file they hold, run inline and
// holding up every line in the repository, a line counted Ready to merge or past its audit before it is read, and a re-read that
// finds nothing changed asking for another scan, which would rescan the home without end.
it("leaves only a started run's line Checking while Kiln reads whether its audit still covers its work, and settles it after (AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createGithubOrigin(sandbox, "acme", "shop").url);
  commit(repo, { "docs/changes/coupons/coupons-prd.md": prd("Coupons") }, "docs(coupons): draft PRD");
  commit(repo, { "docs/changes/returns/returns-prd.md": prd("Returns"), "docs/changes/returns/phase-1-part.md": phase("1") }, "docs(returns): phase plan");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "switch", "-qc", "feature/returns");
  commit(repo, { "docs/changes/returns/phase-1-part.md": phase("1", "**Closed:** 2026-11-01\n\n"), "src/returns.ts": "export {};\n" }, "feat(returns): build part 1 (Phase 1 of returns)");
  git(sandbox, repo, "switch", "-q", "develop");
  // A started run whose delivery audit settled with a passed report: whether it still covers the work is read from the run's worktrees.
  const path = "docs/changes/returns";
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: "returns", settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: "returns", prdDirectoryFromRoot: path }, undefined) });
  one.startedAt = "2026-11-01T00:00:00Z"; one.settings.featureBranch = "feature/returns";
  one.plan = [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }] as unknown as NonNullable<PrdRecord["plan"]>;
  const directory = join(sandbox.root, "state", "returns");
  mkdirSync(directory, { recursive: true });
  const report = { schemaVersion: 2, executionId: "e", activityId: "d1", kind: "delivery_audit", outcome: "passed", summary: "", completionPhases: [], needsYou: [] };
  const accepted = new AuditStore(directory).put({ id: "r", activityId: "d1", reportDigest: "", reportBytes: JSON.stringify(report), at: "2026-11-02T01:00:00Z", revision: 1, disposition: "recorded", checks: [], nextAction: "test_audit" });
  one.completionAudits = { revision: 1, policy: "required", activities: [{ activityId: "d1", sequence: 1, kind: "delivery_audit", round: 1, continuationIndex: 1, createdAt: "2026-11-02T00:00:00Z", sessionIds: [], reportPath: "", snapshots: [], attempts: [], acceptedResult: accepted }], evidence: [] } as unknown as NonNullable<PrdRecord["completionAudits"]>;
  one.phases = { "1": { sessionIds: [], doneAt: "2026-11-01T01:00:00Z" }, "audit-d1": { sessionIds: [], doneAt: "2026-11-02T01:00:00Z" } } as unknown as PrdRecord["phases"];
  const work: SavedWork = { root: join(sandbox.root, "state"), directory, record: one, canonical: path, observedAt: new Date().toISOString() };

  const scan = () => scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [work], probe: async () => ({ state: "not_running" }), evidence: "defer" });
  const line = (found: RepositoryScan, title: string) => found.items.find(item => item.where === `docs/changes/${title}/`)!;

  const first = await scan();
  expect(line(first, "returns")).toMatchObject({ nextStep: { state: "checking", lead: "Checking next step…" } });
  expect(line(first, "returns").group).not.toBe("needsYou");
  expect(JSON.stringify(line(first, "returns").track)).not.toMatch(/"status":"(next|needs_you)"/);
  expect(line(first, "coupons").nextStep?.state).not.toBe("checking");
  expect(first.checks).toHaveLength(1);

  await first.checks[0]!();
  // This audit has no snapshot to compare, so it no longer covers the work, and the delivery audit is due again, as the run would route it.
  const settled = await scan();
  expect(line(settled, "returns").nextStep).toMatchObject({ state: "known", lead: "Next session runs", title: "Delivery audit" });
  // The answer shown is read again behind it, and a read that finds nothing changed asks for no scan.
  expect(settled.checks).toHaveLength(1);
  expect(await settled.checks[0]!()).toBe(false);
});
