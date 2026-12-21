// Folders under source-material/ that Kiln can't start from (Kiln Home Unrecognized Source Folders AC-FOLDER-01 to 05,
// AC-FIX-02 to 04 for what the panel is given): real repositories with a local bare origin, scanned as the home scans them.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type HomeItem } from "./scan.js";
import { sessionCommand } from "./session-command.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const scanOf = (repo: string, setAside = { schemaVersion: 1 as const, repositories: {} as Record<string, Record<string, { at: string }>> }) =>
  scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), setAside });
const prompt = (folder: string, where = "is already in this repository") =>
  `Use the Enso Method's requirements-intake skill. source-material/${folder}/ ${where}, but it was brought in without that skill, so Kiln can't find its brief. Finish bringing it in, commit it on develop, and stop there.`;
const sentence = (folder: string) => `One file here is probably the brief, but it isn't named ${folder}-brief.md, so Kiln won't start from it.`;

function shop() {
  const origin = createBareOrigin(sandbox!, "shop");
  const repo = createRepository(sandbox!, "shop", origin);
  git(sandbox!, repo, "push", "-qu", "origin", "develop");
  return repo;
}

// Catches such a folder silently skipped, listed with a track, a button to open it or the plan's next step, counted with ignored
// files, dated by today rather than its commits, or given a prompt for the wrong branch or repository.
it("lists a folder holding none of the names Kiln starts from under Not ready yet, with its summary, Needs you sentence, files and fix, however old (AC-FOLDER-01, AC-FOLDER-03, AC-FOLDER-04, AC-FIX-02 to 04)", async () => {
  sandbox = createSandbox();
  const repo = shop();
  sandbox.env.GIT_COMMITTER_DATE = "2019-03-01T12:00:00Z";
  commitFiles(sandbox, repo, "source-material/store-hours-export", { "store-hours-export-requirements-brief-2026-12-11.md": "# What we want\n" });
  commitFiles(sandbox, repo, "source-material/store-hours-export/notes", { "email-thread.md": "Thread\n" });
  delete sandbox.env.GIT_COMMITTER_DATE;
  commitFiles(sandbox, repo, "source-material/one-note", { "note.md": "One\n" });
  // Ignored files don't count, and a folder holding nothing else is not listed.
  writeFileSync(join(repo, ".gitignore"), "*.log\n");
  git(sandbox, repo, "add", ".gitignore"); git(sandbox, repo, "commit", "-qm", "ignore logs");
  writeFileSync(join(repo, "source-material/one-note/debug.log"), "noise\n");
  mkdirSync(join(repo, "source-material/only-ignored"));
  writeFileSync(join(repo, "source-material/only-ignored/run.log"), "noise\n");
  // Beside them, material Kiln can start from keeps its own line.
  commitFiles(sandbox, repo, "source-material/gift-wrap", { "gift-wrap-brief.md": "# Brief: Gift wrap\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");

  const scan = await scanOf(repo);
  const line = (folder: string) => scan.items.find(one => one.path === `source-material/${folder}`);
  expect(line("only-ignored")).toBeUndefined();
  expect(line("gift-wrap")).toMatchObject({ group: "ready", button: "review_and_start" });
  // Source material carries no track (Kiln Home Find Your Work AC-TRACK-01).
  expect(line("gift-wrap")).not.toHaveProperty("track");

  const old = line("store-hours-export")!;
  expect(old).toMatchObject({
    group: "notReady", title: "Store hours export", where: "source-material/store-hours-export/",
    summary: "In source-material/, 2 files, none named as a brief.",
    nextStep: { state: "known", lead: "Needs you", title: sentence("store-hours-export") },
    branch: { name: "develop", marks: [] }, canSetAside: true, canPutBack: false,
    unstartable: { brief: "store-hours-export-brief.md", files: ["notes/email-thread.md", "store-hours-export-requirements-brief-2026-12-11.md"], fix: { command: sessionCommand(repo), prompt: prompt("store-hours-export") } },
  });
  expect(old).not.toHaveProperty("track");
  expect(old).not.toHaveProperty("button");
  expect(old.nextStep).not.toHaveProperty("skill");
  // No age limit: a folder last changed in 2019 is listed, dated by its commit.
  expect(old.lastChanged!.slice(0, 4)).toBe("2019");
  // One file, and the ignored log beside it isn't counted.
  expect(line("one-note")).toMatchObject({ summary: "In source-material/, 1 file, none named as a brief.", unstartable: { files: ["note.md"] } });

  // Set aside hides it as it hides any Not ready yet line.
  const aside = await scanOf(repo, { schemaVersion: 1, repositories: { [repo]: { "source-material/store-hours-export": { at: "2026-12-11T00:00:00Z" } } } });
  expect(aside.items.find(one => one.path === "source-material/store-hours-export")).toMatchObject({ group: "setAside", canPutBack: true });
});

// Catches feedback listed as new work, a folder a PRD was written from brought back, or a document's mention of a longer name
// hiding a folder whose name it begins with.
it("leaves feedback folders and folders something was written from off the home screen (AC-FOLDER-01, AC-FOLDER-02)", async () => {
  sandbox = createSandbox();
  const repo = shop();
  commitFiles(sandbox, repo, "source-material/acme-feedback-2026-11-03", { "reply.md": "Feedback\n" });
  commitFiles(sandbox, repo, "source-material/discovery-findings-2026-12-04", { "findings.md": "Findings\n" });
  commitFiles(sandbox, repo, "source-material/bulk-edit", { "notes.md": "Notes\n" });
  commitFiles(sandbox, repo, "docs/changes/bulk-edit", { "bulk-edit-prd.md": "# PRD: Bulk edit\n" });
  // A document under docs/ on another branch names one folder's path, and a longer name beginning with another's.
  commitFiles(sandbox, repo, "source-material/gift-wrap-handoff-2026-10-19", { "handoff.md": "Handoff\n" });
  commitFiles(sandbox, repo, "source-material/labels", { "labels-notes.md": "Notes\n" });
  commitFiles(sandbox, repo, "source-material/café-réponse", { "reply.md": "Reply\n" });
  git(sandbox, repo, "switch", "-q", "-c", "prd/gift-wrap");
  commitFiles(sandbox, repo, "docs/changes/gift-wrap", { "gift-wrap-prd.md": "# PRD: Gift wrap\n\nFrom `source-material/gift-wrap-handoff-2026-10-19/handoff.md`, [the reply](source-material/café-réponse/reply.md) and source-material/labels-v2.\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  // A name that only looks like feedback, with no date, is new work.
  commitFiles(sandbox, repo, "source-material/stakeholder-feedback", { "notes.md": "Notes\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  // The copy on disk is the one counted: committed, then emptied in the checkout but for an ignored file, it has no files and is not listed.
  commitFiles(sandbox, repo, ".", { ".gitignore": "*.log\n" });
  commitFiles(sandbox, repo, "source-material/emptied", { "notes.md": "Notes\n" });
  rmSync(join(repo, "source-material/emptied/notes.md"));
  writeFileSync(join(repo, "source-material/emptied/run.log"), "noise\n");

  const listed = (await scanOf(repo)).items.filter(one => one.path.startsWith("source-material/")).map(one => one.path).sort();
  expect(listed).toEqual(["source-material/labels", "source-material/stakeholder-feedback"]);
});

// Catches a fix offered for material the local shared branch doesn't have yet, a command for the wrong worktree, a prompt that
// says the folder is already on the shared branch when it is only on another branch, or a line placed where the shared branch is unknown.
it("changes what the line asks by where the folder is: origin only, the checkout, another worktree, another branch, no shared branch (AC-FOLDER-05)", async () => {
  sandbox = createSandbox();
  const repo = shop();
  // Committed only on origin's develop.
  commitFiles(sandbox, repo, "source-material/origin-notes", { "notes.md": "Notes\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~1");
  git(sandbox, repo, "fetch", "-q", "origin");
  // Only on another branch, only in the checkout and not committed, and only in another worktree.
  git(sandbox, repo, "switch", "-q", "-c", "side");
  commitFiles(sandbox, repo, "source-material/side-notes", { "side.md": "Side\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  mkdirSync(join(repo, "source-material/draft-notes"), { recursive: true });
  writeFileSync(join(repo, "source-material/draft-notes/idea.md"), "Idea\n");
  const linked = join(sandbox.root, "shop-linked");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "linked", linked, "develop");
  mkdirSync(join(linked, "source-material/linked-notes"), { recursive: true });
  writeFileSync(join(linked, "source-material/linked-notes/a.md"), "A\n");
  writeFileSync(join(linked, "source-material/linked-notes/b.md"), "B\n");
  // Committed on the linked worktree's own branch: on disk in another worktree comes before on another branch.
  commitFiles(sandbox, linked, "source-material/linked-committed", { "c.md": "C\n" });

  const scan = await scanOf(repo);
  const line = (folder: string) => scan.items.find(one => one.path === `source-material/${folder}`)!;
  expect(line("origin-notes")).toMatchObject({ group: "notReady", summary: "In source-material/, 1 file, none named as a brief.", branch: { marks: ["origin_only"] },
    nextStep: { state: "known", lead: "Next step", title: "Committed on origin's develop only. Bring your local develop up to date, and Kiln shows what to fix." }, unstartable: { files: ["notes.md"] } });
  expect(line("origin-notes").unstartable).not.toHaveProperty("fix");
  expect(line("draft-notes")).toMatchObject({ nextStep: { lead: "Needs you", title: sentence("draft-notes") }, branch: { marks: ["not_committed"] },
    unstartable: { files: ["idea.md"], fix: { command: sessionCommand(repo), prompt: prompt("draft-notes") } } });
  expect(line("linked-notes")).toMatchObject({ nextStep: { lead: "Needs you" }, summary: "In source-material/, 2 files, none named as a brief.",
    unstartable: { files: ["a.md", "b.md"], fix: { command: sessionCommand(linked), prompt: prompt("linked-notes") } } });
  expect(line("linked-committed")).toMatchObject({ nextStep: { lead: "Needs you" },
    unstartable: { files: ["c.md"], fix: { command: sessionCommand(linked), prompt: prompt("linked-committed") } } });
  expect(line("side-notes")).toMatchObject({ nextStep: { lead: "Needs you" }, branch: { marks: ["not_committed"] },
    unstartable: { files: ["side.md"], fix: { command: sessionCommand(repo), prompt: prompt("side-notes", "is on the branch side of this repository") } } });
  for (const folder of ["origin-notes", "draft-notes", "linked-notes", "side-notes"]) expect(line(folder)).not.toHaveProperty("track");

  // Without a shared branch Kiln can tell, the line says how to fix that first, and offers no panel.
  const lone = createRepository(sandbox, "lone");
  commitFiles(sandbox, lone, "source-material/loose", { "loose.md": "Loose\n" });
  const unplaced = (await scanOf(lone)).items.find(one => one.path === "source-material/loose")! as HomeItem;
  expect(unplaced).toMatchObject({ group: "notReady", summary: "In source-material/, 1 file, none named as a brief.",
    nextStep: { state: "known", lead: "Next step", title: "Kiln can't tell the shared branch. Run git remote set-head origin --auto, and this is placed." }, unstartable: { files: ["loose.md"] } });
  expect(unplaced.unstartable).not.toHaveProperty("fix");
  expect(unplaced).not.toHaveProperty("track");
});
