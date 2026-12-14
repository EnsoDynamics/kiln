// The line a finished run's PRD shows when its work carried on by hand (Kiln Pick Up Work Built by Hand AC-PICKUP-06,
// AC-HAND-03; technical design, "Choosing the Branch"): a delivery merged by squash counts as merged once Kiln confirmed
// it, a branch counts as later work only for phase documents its own commits changed, and audits run by hand on the
// branch the line reads are the ones it shows. Real repositories and records, read by the real scan.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import { commitWholePrdAudits, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const prd = (title: string) => `# PRD: ${title}\n\n## Summary\n\n${title} work.\n`;
const phase = (id: string, closed: boolean, extra = "") => `# Phase ${id}: Part ${id}\n\n${closed ? "**Closed:** 2026-11-01\n\n" : ""}## Acceptance criteria covered\nAC-X-0${id}\n${extra}`;

/** Writes files by repository path and commits them; returns the commit. */
function commit(repo: string, subject: string, files: Record<string, string>): string {
  for (const [file, content] of Object.entries(files)) { mkdirSync(join(repo, file, ".."), { recursive: true }); writeFileSync(join(repo, file), content); }
  git(sandbox!, repo, "add", "-A");
  git(sandbox!, repo, "commit", "-q", "-m", subject);
  return git(sandbox!, repo, "rev-parse", "HEAD").trim();
}

/** A run that finished on `feature/<folder>` with phase 1 built, its pull request squash-merged into develop, and what Kiln read of it. */
function delivered(repo: string, folder: string, options: { confirmed?: boolean; limits?: { deliveryLimit: number; testLimit: number } } = {}): SavedWork {
  const path = `docs/changes/${folder}`;
  git(sandbox!, repo, "switch", "-q", "develop");
  commit(repo, `docs(${folder}): phase plan`, { [`${path}/${folder}-prd.md`]: prd(folder), [`${path}/phase-1-part.md`]: phase("1", false) });
  git(sandbox!, repo, "switch", "-q", "-c", `feature/${folder}`);
  const head = commit(repo, `feat(${folder}): build part 1`, { [`${path}/phase-1-part.md`]: phase("1", true), [`src/${folder}.ts`]: "export {};\n" });
  git(sandbox!, repo, "switch", "-q", "develop");
  git(sandbox!, repo, "merge", "-q", "--squash", `feature/${folder}`);
  git(sandbox!, repo, "commit", "-q", "-m", `feat(${folder}): the pull request (#1)`);
  const mergeCommit = git(sandbox!, repo, "rev-parse", "HEAD").trim();
  const at = "2026-11-02T10:00:00.000Z";
  const record = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: folder, settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: folder, prdDirectoryFromRoot: path }, undefined) });
  Object.assign(record, { startedAt: at, setupCompletedAt: at, completedAt: at, plan: [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }],
    pullRequests: [{ repository: "shop", number: 1, title: folder, url: "u", head: `feature/${folder}`, base: "develop", commits: 1, additions: 1, deletions: 0 }],
    ...(options.confirmed === false ? {} : { afterDelivery: { pullRequests: [{ repository: "shop", number: 1, state: "merged", mergedAt: at, mergeCommit, mergedHead: head, readAt: at }] } }) });
  record.settings.featureBranch = `feature/${folder}`;
  record.settings.baseBranch = "develop";
  if (options.limits) record.settings.auditLoops = options.limits as NonNullable<typeof record.settings.auditLoops>;
  record.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, github: "acme/shop", baseBranch: "develop", worktreePath: join(sandbox!.root, "gone", folder), setupCompletedAt: at }];
  const directory = join(sandbox!.root, "state", folder);
  mkdirSync(directory, { recursive: true });
  return { root: join(sandbox!.root, "state"), directory, record, canonical: path, observedAt: at };
}

// Catches a squash-merged run's leftover branch taking a finished PRD out of Finished or hiding a phase added since, a
// later branch that changed no phase document read as later work, and audits run by hand on the branch the line reads
// left as to come.
it("reads a squash-merged run's later work by the phase documents its branches changed, and the audits run by hand there", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const doc = (folder: string, id: string) => `docs/changes/${folder}/phase-${id}-part.md`;
  const works: SavedWork[] = [];

  // Edited: develop later rewords the built phase, which the run's leftover branch doesn't have.
  works.push(delivered(repo, "edited"));
  commit(repo, "docs(edited): reword phase 1", { [doc("edited", "1")]: phase("1", true, "Reworded.\n") });
  // Unbuilt: a phase added on develop since, beside the run's leftover branch.
  works.push(delivered(repo, "unbuilt"));
  commit(repo, "docs(unbuilt): add phase 2", { [doc("unbuilt", "2")]: phase("2", false) });
  // Fixed: a code fix pushed to the run's branch after its merge; a second branch only edits the PRD.
  works.push(delivered(repo, "fixed"));
  git(sandbox, repo, "switch", "-q", "feature/fixed");
  commit(repo, "fix(fixed): a late fix", { "src/fixed.ts": "export const late = 1;\n" });
  git(sandbox, repo, "switch", "-q", "-c", "feature/fixed-notes", "develop");
  commit(repo, "docs(fixed): a note", { "docs/changes/fixed/fixed-prd.md": `${prd("fixed")}\nA note.\n` });
  // Behind: a branch cut before the run's phase closed, whose own commits changed only the PRD.
  works.push(delivered(repo, "behind"));
  git(sandbox, repo, "switch", "-q", "-c", "feature/behind-notes", "feature/behind~1");
  commit(repo, "docs(behind): a note", { "docs/changes/behind/behind-prd.md": `${prd("behind")}\nA note.\n` });
  // Extended: a phase added and built on another branch, with both audits run by hand there.
  works.push(delivered(repo, "extended"));
  git(sandbox, repo, "switch", "-q", "-c", "feature/extended-more");
  commit(repo, "feat(extended): build part 2", { [doc("extended", "2")]: phase("2", true), "src/extended-2.ts": "export {};\n" });
  commitWholePrdAudits(sandbox, repo, "docs/changes/extended");
  // Own: the phase was added on the run's own branch after its merge, its delivery audit run by hand, the test audit turned off.
  works.push(delivered(repo, "own", { limits: { deliveryLimit: 3, testLimit: 0 } }));
  git(sandbox, repo, "switch", "-q", "feature/own");
  commit(repo, "feat(own): build part 2", { [doc("own", "2")]: phase("2", true), "src/own-2.ts": "export {};\n" });
  git(sandbox, repo, "commit", "-q", "--allow-empty", "-m", "docs(own): delivery audit complete (whole PRD), every criterion implemented");
  // Unconfirmed: the same squash merge with no reading of it: Git's ancestry alone decides, as before.
  works.push(delivered(repo, "unconfirmed", { confirmed: false }));
  commit(repo, "docs(unconfirmed): add phase 2", { [doc("unconfirmed", "2")]: phase("2", false) });
  // Released: main took the plan by a squash release before the phase closed, so it holds a copy develop once had.
  works.push(delivered(repo, "released"));
  git(sandbox, repo, "switch", "-q", "-c", "main", "feature/released~2");
  commit(repo, "chore: release", { "docs/changes/released/released-prd.md": prd("released"), [doc("released", "1")]: phase("1", false) });
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "push", "-q", "origin", "develop");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }) });
  const line = (folder: string) => { const one = scan.items.find(item => item.path === `docs/changes/${folder}`)!; return { group: one.group, branch: one.branch?.name, state: one.state?.kind, audits: one.audits && [one.audits.delivery.status, one.audits.test.status] }; };
  expect(line("edited")).toMatchObject({ group: "finished" });
  expect(line("unbuilt")).toMatchObject({ branch: "develop" });
  expect(line("unbuilt").group).not.toBe("finished");
  expect(line("unbuilt").state).not.toBe("ready_to_merge");
  expect(line("fixed")).toMatchObject({ group: "finished" });
  expect(line("behind")).toMatchObject({ group: "finished" });
  expect(line("released")).toMatchObject({ group: "finished" });
  expect(line("extended")).toMatchObject({ branch: "feature/extended-more", state: "ready_to_merge", audits: ["done", "done"] });
  expect(line("own")).toMatchObject({ branch: "feature/own", state: "ready_to_merge", audits: ["done", "skipped"] });
  expect(line("unconfirmed")).toMatchObject({ branch: "feature/unconfirmed", state: "ready_to_merge" });
});
