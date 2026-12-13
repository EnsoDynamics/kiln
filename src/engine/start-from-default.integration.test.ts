// What Start from selects before anyone chooses (Kiln Pick Up Work Built by Hand AC-PICKUP-06;
// technical design, "Choosing the Branch", Documents found): the branch the home's line reads, worked
// out again at each open and never saved as a choice, through the real engine, Git and the home's scan.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { scanRepository } from "../home/scan.js";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import { createHarness, landingSession, type Harness } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { git } from "../test-support/git-repositories.js";

let harness: Harness | undefined;
afterEach(() => harness?.cleanup());

const DIRECTORY = "docs/prds/customer-returns";
const startPlan = () => readPhasePlan(Object.entries(prdDirectoryFiles()).filter(([name]) => isPhaseFileName(name)).map(([fileName, markdown]) => ({ fileName, markdown })));

/** A commit on `branch`, cut from develop when new, appending a line to one of the PRD's documents; pushed unless `local`. */
function edit(h: Harness, branch: string, file: string, minute: number, local = false): void {
  const run = (...args: string[]) => git(h.sandbox, h.repository, ...args);
  const exists = run("branch", "--list", branch).trim() !== "";
  run("switch", "-q", ...(exists ? [branch] : ["-c", branch, "develop"]));
  writeFileSync(join(h.repository, DIRECTORY, file), `${prdDirectoryFiles()[file]!}\nEdited at ${minute}.\n`);
  h.sandbox.env.GIT_COMMITTER_DATE = `2026-11-20T10:${String(minute).padStart(2, "0")}:00Z`;
  run("commit", "-qam", `edit ${file}`);
  delete h.sandbox.env.GIT_COMMITTER_DATE;
  if (!local) run("push", "-q", "-u", "origin", branch);
  run("switch", "-q", "develop");
}

/** The branch the home's line reads for the PRD. */
async function homeBranch(h: Harness): Promise<string | undefined> {
  const scan = await scanRepository({ git: { git: h.tools.git, env: h.env }, repository: { name: "acme-shop", path: h.repository }, works: [], probe: async () => ({ state: "not_running" }) });
  return scan.items.find(item => item.path === DIRECTORY)?.branch?.name;
}

// Catches Documents found selecting the newest branch over the one carrying phase work, a default saved as if a person
// chose it, a default left behind when the home's line moves, a person's choice dropped while its branch still exists or
// while origin can't be read, and one kept after every repository lost the branch.
it("selects the branch the home's line reads at each open, and keeps a person's choice until its branch is gone", async () => {
  const h = harness = await createHarness({ sessions: [], engineOptions: { startPlan: startPlan() } });
  const { engine } = h;
  const settings = engine.record.settings;
  const own = "feature/customer-returns";

  // No branch holds later work: Kiln's own name.
  settings.featureBranch = "prd/customer-returns";
  await engine.openStartFrom();
  expect(settings.featureBranch).toBe(own);
  expect(engine.startChoice.from).toBe("new");

  // The branch with phase work is selected over a newer one that only edits the PRD and over a branch with Kiln's own name.
  edit(h, "work/returns-phases", "phase-1-return-intake.md", 1);
  edit(h, "work/returns-notes", "customer-returns-prd.md", 2);
  edit(h, own, "customer-returns-prd.md", 3);
  await engine.openStartFrom();
  expect(settings.featureBranch).toBe("work/returns-phases");
  expect(await homeBranch(h)).toBe("work/returns-phases");
  await engine.refreshStartPreview();
  expect(engine.startChoice.from).toBe("existing");
  expect(engine.record.start).toBeUndefined();

  // The line moves to newer phase work, and so does the next open; its unpushed commits are counted.
  edit(h, "work/returns-more", "phase-3-returns-dashboard.md", 4);
  edit(h, "work/returns-more", "phase-1-return-intake.md", 5, true);
  await engine.openStartFrom();
  expect(settings.featureBranch).toBe("work/returns-more");
  expect(await homeBranch(h)).toBe("work/returns-more");
  expect((await engine.refreshStartPreview())!.repositories[0]).toMatchObject({ tipFrom: "local", ownCommits: 2, aheadOfOrigin: 1 });

  // Gone from origin with no local copy, though this machine still has its last fetch: never selected.
  git(h.sandbox, h.repository, "branch", "-q", "-D", "work/returns-more");
  git(h.sandbox, h.origin, "branch", "-q", "-D", "work/returns-more");
  await engine.openStartFrom();
  expect(settings.featureBranch).toBe("work/returns-phases");

  // A person's choice stays when the line reads another branch, and when origin can't be read.
  expect(await engine.changeSettings({ featureBranch: "work/returns-notes" })).toMatchObject({ ok: true });
  expect(engine.record.start).toMatchObject({ from: "existing" });
  await engine.openStartFrom();
  expect(settings.featureBranch).toBe("work/returns-notes");
  git(h.sandbox, h.repository, "branch", "-q", "-D", "work/returns-notes");
  git(h.sandbox, h.origin, "branch", "-q", "-D", "work/returns-notes");
  git(h.sandbox, h.repository, "remote", "set-url", "origin", join(h.sandbox.root, "unreachable.git"));
  await engine.openStartFrom();
  expect(settings.featureBranch).toBe("work/returns-notes");
  // With origin back and the branch in neither place, the default applies again.
  git(h.sandbox, h.repository, "remote", "set-url", "origin", h.origin);
  await engine.openStartFrom();
  expect(engine.record.start).toBeUndefined();
  expect(settings.featureBranch).toBe("work/returns-phases");
});

// Catches an origin-only branch selected for phase work it no longer holds, because its last fetch was read instead of its tip now.
it("reads a branch only origin has at its tip there, and works the default out again when it moved", async () => {
  const h = harness = await createHarness({ sessions: [landingSession()], engineOptions: { startPlan: startPlan() } });
  edit(h, "work/older", "phase-1-return-intake.md", 1);
  edit(h, "work/moved", "phase-1-return-intake.md", 2);
  git(h.sandbox, h.repository, "branch", "-q", "-D", "work/moved");
  // Someone else puts the moved branch's phase document back as develop has it, unseen by this machine.
  const other = join(h.sandbox.root, "other");
  git(h.sandbox, h.sandbox.root, "clone", "-q", "-b", "work/moved", h.origin, other);
  writeFileSync(join(other, DIRECTORY, "phase-1-return-intake.md"), prdDirectoryFiles()["phase-1-return-intake.md"]!);
  git(h.sandbox, other, "commit", "-qam", "revert");
  git(h.sandbox, other, "push", "-q", "origin", "work/moved");
  await h.engine.openStartFrom();
  expect(h.engine.record.settings.featureBranch).toBe("work/older");
});
