// The worktree reader and the Git reader apply one link rule (Kiln Linked Documents AC-LINK-01,
// AC-LINK-02, AC-LINK-06): the same documents, digest and unfollowed links for the same tree, against real Git.
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { findExecutable } from "../platform/helper-process.js";
import { commitFiles, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { readGitPlan } from "./completed-plan-sources.js";
import { PLAN_LIMIT, observeActivePlan, readLinkedDocuments } from "./plan-reconciliation.js";

const directory = "docs/prds/customer-returns";
let sandbox: Sandbox; let repository: string;
beforeEach(() => { sandbox = createSandbox(); repository = createRepository(sandbox, "shop"); });
afterEach(() => sandbox.cleanup());
const head = () => git(sandbox, repository, "rev-parse", "HEAD").trim();
const context = () => ({ git: findExecutable("git", sandbox.env)!, env: sandbox.env });

it("reads the same documents, digest and unfollowed links from the worktree and from Git", async () => {
  const files = prdDirectoryFiles();
  files["technical-design.md"] += [
    "", "[Missing](../../../billing-service/docs/event-history.md)", "[Section](../../../billing-service/docs/event-history.md#retention)",
    "[Outside](../../../../elsewhere.md)", "[Folder](notes.md)", "[Through a link](linked-folder/rules.md)", "[Earlier](earlier.md)", "",
  ].join("\n");
  files["earlier.md"] = "# Earlier\n\n[Missing again](../../../billing-service/docs/event-history.md)\n";
  commitFiles(sandbox, repository, directory, files);
  mkdirSync(join(repository, directory, "notes.md")); writeFileSync(join(repository, directory, "notes.md", "keep.txt"), "x\n");
  mkdirSync(join(repository, "rules")); writeFileSync(join(repository, "rules", "rules.md"), "# Rules\n");
  symlinkSync("../../../rules", join(repository, directory, "linked-folder"));
  git(sandbox, repository, "add", "-A"); git(sandbox, repository, "commit", "-qm", "add notes and links");

  const worktree = observeActivePlan(repository, directory);
  const fromGit = await readGitPlan(context(), repository, directory, head());
  const design = `${directory}/technical-design.md`;
  const expected = [
    { from: design, href: "../../../../elsewhere.md", target: "../../../../elsewhere.md", reason: "outside the repository" },
    { from: design, href: "../../../billing-service/docs/event-history.md", target: "billing-service/docs/event-history.md", reason: "not in this repository" },
    { from: design, href: "../../../billing-service/docs/event-history.md#retention", target: "billing-service/docs/event-history.md", reason: "not in this repository" },
    { from: design, href: "notes.md", target: `${directory}/notes.md`, reason: "not a file" },
    { from: design, href: "linked-folder/rules.md", target: `${directory}/linked-folder/rules.md`, reason: "a symbolic link" },
    // The same broken link inside earlier.md, which Kiln reached by a link, is not recorded (AC-LINK-06).
  ];
  expect(worktree.unfollowed).toEqual(expected);
  expect(fromGit.unfollowed).toEqual(expected);
  expect(Object.keys(fromGit.source.documents).sort()).toEqual(Object.keys(worktree.source.documents).sort());
  expect(fromGit.source.digest).toBe(worktree.source.digest);
});

it("reads one step from the PRD's own documents, however far the links lead on (AC-LINK-06)", async () => {
  const files = prdDirectoryFiles();
  const design = files["technical-design.md"] += "\n[Background](background.md)\n";
  // Past the first document the chain is larger than the limit, and it holds a broken link and pointer.
  const filler = "x".repeat(PLAN_LIMIT / 2);
  files["background.md"] = "# Background\n\n[More](background-more.md)\n[Gone](gone.md)\n\nReplaces: AC-OLD-01 in `docs/prds/customer-returns/never-written.md`\n";
  files["background-more.md"] = `# More\n\n[Last](background-last.md)\n\n${filler}\n`;
  files["background-last.md"] = `# Last\n\n${filler}\n`;
  // A pointer's target is read like a linked document: its own links are not followed either.
  files["assumptions.md"] += "\nReplaces: AC-OLD-01 in `docs/prds/customer-returns/old-rules.md`\n";
  files["old-rules.md"] = "# Old rules\n\n[Older](older-rules.md)\n";
  files["older-rules.md"] = "# Older rules\n";
  commitFiles(sandbox, repository, directory, files);

  const worktree = observeActivePlan(repository, directory);
  const fromGit = await readGitPlan(context(), repository, directory, head());
  for (const read of [worktree, fromGit]) {
    expect(Object.keys(read.source.documents).filter(file => file.includes("background"))).toEqual([`${directory}/background.md`]);
    expect(Object.keys(read.source.documents).filter(file => file.includes("rules"))).toEqual([`${directory}/old-rules.md`]);
    expect(read.unfollowed).toEqual([]);
  }
  expect(fromGit.source.digest).toBe(worktree.source.digest);

  // The limit still bounds the documents the PRD's own documents link to.
  commitFiles(sandbox, repository, directory, { "technical-design.md": `${design}[More](background-more.md)\n[Last](background-last.md)\n` });
  expect(() => readLinkedDocuments(repository, directory)).toThrow(`plan_too_large: maximum ${PLAN_LIMIT} document bytes`);
  await expect(readGitPlan(context(), repository, directory, head())).rejects.toThrow(`plan_too_large: maximum ${PLAN_LIMIT} document bytes`);
});

// File modes don't stop root, and Windows ignores them.
it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("still stops on a linked file it finds but can't read (AC-LINK-02)", () => {
  const files = prdDirectoryFiles(); files["technical-design.md"] += "\n[Rules](rules.md)\n"; files["rules.md"] = "# Rules\n";
  commitFiles(sandbox, repository, directory, files);
  const rules = join(repository, directory, "rules.md"); chmodSync(rules, 0o000);
  try { expect(() => readLinkedDocuments(repository, directory)).toThrow(/EACCES|permission denied/i); }
  finally { chmodSync(rules, 0o644); }
});

it("keeps another seed's pointer required in the Git reader too, whatever order the seeds link in (AC-LINK-02)", async () => {
  const files = prdDirectoryFiles();
  files["assumptions.md"] += "\n[Old rules](old-rules.md)\n";
  files["technical-design.md"] += "\nReplaces: AC-OLD-01 in `docs/prds/customer-returns/old-rules.md`\n";
  commitFiles(sandbox, repository, directory, files);
  await expect(readGitPlan(context(), repository, directory, head())).rejects.toThrow("Missing or unsafe document");
  expect(() => readLinkedDocuments(repository, directory)).toThrow("Linked document is missing: docs/prds/customer-returns/old-rules.md");
});

it("records a pointer whose line names another repository instead of stopping on it, in both readers (AC-LINK-01, AC-LINK-02)", async () => {
  const files = prdDirectoryFiles(); const design = `${directory}/technical-design.md`;
  const original = files["technical-design.md"]!;
  const lines: [line: string, href: string, target: string, repository: string][] = [
    ["Replaces in part: AC-OLD-05 in the `billing-service` repository's `docs/event-history.md` (retention only)", "docs/event-history.md", "docs/event-history.md", "billing-service"],
    ["Replaces in part: `ledger` repository, `docs/changes/exports/technical-design.md`, §Retries", "docs/changes/exports/technical-design.md", "docs/changes/exports/technical-design.md", "ledger"],
    // The same path in a second repository is a second document.
    ["Superseded in part by: AC-NEW-01 in `docs/event-history.md` in the `acme/reports` repository (the export)", "docs/event-history.md", "docs/event-history.md", "acme/reports"],
    ["Superseded by: [Exports](../../../../ledger/docs/exports.md) in the `ledger` repository", "../../../../ledger/docs/exports.md", "../../../../ledger/docs/exports.md", "ledger"],
    // A path that is also a link is one pointer, read by where the link leads.
    ["Replaces: AC-OLD-07 in the `ledger` repository's design, [`docs/refunds.md`](../../../../ledger/docs/refunds.md)", "../../../../ledger/docs/refunds.md", "../../../../ledger/docs/refunds.md", "ledger"],
  ];
  // A pointer to a full address is not a local link, whatever its text.
  files["technical-design.md"] = `${original}\n${lines.map(([line]) => `- ${line}`).join("\n")}\n- Replaces: AC-OLD-08 in [\`docs/taxes.md\`](https://github.com/acme/ledger/blob/main/docs/taxes.md)\n`;
  commitFiles(sandbox, repository, directory, files);
  const worktree = observeActivePlan(repository, directory);
  const fromGit = await readGitPlan(context(), repository, directory, head());
  const expected = lines.map(([, href, target, name]) => ({ from: design, href, target, reason: `in the ${name} repository` }));
  expect(worktree.unfollowed).toHaveLength(expected.length);
  expect(worktree.unfollowed).toEqual(expect.arrayContaining(expected));
  expect(fromGit.unfollowed).toEqual(worktree.unfollowed);
  expect(fromGit.source.digest).toBe(worktree.source.digest);

  // The line may name the PRD's own repository, so a file that is there is read as before.
  commitFiles(sandbox, repository, "docs", { "event-history.md": "# Event history\n" });
  expect(Object.keys(observeActivePlan(repository, directory).source.documents)).toContain("docs/event-history.md");
  expect(Object.keys((await readGitPlan(context(), repository, directory, head())).source.documents)).toContain("docs/event-history.md");
});

it.each([
  ["the line names no repository", "Replaces in part: AC-OLD-05 in `docs/gone.md` (retention only)"],
  ["a repository is named only in the note", "Replaces in part: AC-OLD-05 (the `ledger` repository only) in `docs/gone.md`"],
  ["a repository is named for another document on the line", "Replaces: AC-OLD-05 in `docs/gone.md` and AC-OLD-06 in the `ledger` repository's `docs/exports.md`"],
  ["a repository's own document comes earlier on the line", "Replaces: the `ledger` repository's retry rule and AC-OLD-06 in `docs/gone.md`"],
  ["an earlier repository's document ends at a comma", "Replaces: AC-OLD-05 in the `ledger` repository's exports rules, AC-OLD-06 in `docs/gone.md`"],
  ["the next line names a repository", "Replaces: AC-OLD-05 in `docs/gone.md`\nin the `ledger` repository, retries change"],
  ["the next line names a repository after a link", "Replaces: AC-OLD-05 in [rules](../../gone.md)\nin the `ledger` repository, retries change"],
])("still stops on a missing pointer target when %s, naming the document that points at it (AC-LINK-02)", async (_, line) => {
  const files = prdDirectoryFiles(); files["technical-design.md"] += `\n${line}\n`;
  commitFiles(sandbox, repository, directory, files);
  const by = `(named on a "Replaces:" or "Superseded by:" line in ${directory}/technical-design.md).`;
  const hint = "If it is in another repository, name that repository on the line: in the `<repository>` repository's `docs/gone.md`.";
  expect(() => readLinkedDocuments(repository, directory)).toThrow(`Linked document is missing: docs/gone.md ${by} ${hint}`);
  await expect(readGitPlan(context(), repository, directory, head())).rejects.toThrow(`:docs/gone.md ${by} Restore the required document and check again. ${hint}`);
  await expect(readGitPlan(context(), repository, directory, head(), repository)).rejects.toThrow(`Linked document is missing: docs/gone.md ${by} ${hint}`);
});
