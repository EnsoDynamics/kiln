// The home scan's reads of every branch, asked by the version of a folder rather than by branch (`readFolderTrees`): the same
// answers as reading each branch itself, from Git calls that don't grow with the branches. Real repositories and real Git.

import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, expect, it } from "vitest";
import { scanRepository } from "../home/scan.js";
import { createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { changedDirectories } from "./branches.js";
import { filesAt, folderTreeAt, prdFoldersAt, readFolderTrees, sourceFoldersNamedAt } from "./commit-reads.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

/** Branches written straight into the repository, each one commit on `from` with its files put in or, where null, taken out; `path@` is a submodule at that commit. */
function branches(repo: string, list: { name: string; from: string; files: Record<string, string | null> }[]): void {
  const stream = list.map(({ name, from, files }) => [`commit refs/heads/${name}`, "committer Ada <ada@example.com> 1790000000 +0000", `data ${name.length}`, name, `from ${from}`,
    ...Object.entries(files).map(([file, content]) => content === null ? `D ${file}` : file.endsWith("@") ? `M 160000 ${content} ${file.slice(0, -1)}` : `M 100644 inline ${file}\ndata ${Buffer.byteLength(content)}\n${content}`), ""].join("\n")).join("\n");
  execFileSync("git", ["fast-import", "--quiet", "--force"], { cwd: repo, env: sandbox!.env, input: `${stream}\n` });
}
const prd = (title: string) => `# PRD: ${title}\n\n## Summary\n\n${title} work.\n`;
const tipOf = (repo: string, branch: string) => git(sandbox!, repo, "rev-parse", `refs/heads/${branch}`).trim();

/** Everything the scan asks of a branch's folders. */
async function answers(repo: string, tips: string[], shared: string[]) {
  const context = { git: "git", env: sandbox!.env };
  return Promise.all(tips.map(async tip => ({
    folders: await prdFoldersAt(context, repo, tip), source: await filesAt(context, repo, tip, "source-material"), initiatives: await filesAt(context, repo, tip, "docs/initiatives"),
    named: await sourceFoldersNamedAt(context, repo, tip), changed: await changedDirectories(context, repo, tip, shared),
  })));
}

// Catches a branch without a folder, with another branch's copy of it, or with a file in its place read as anything but what that branch holds.
it("reads each branch's folders the same by their trees as from the branch itself", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop");
  const start = git(sandbox, repo, "rev-parse", "HEAD").trim();
  const base = { "docs/changes/returns/returns-prd.md": prd("Returns"), "docs/prds/shop/shop-prd.md": prd("Shop"), "docs/guide.md": "From source-material/old-notes/.\n", "source-material/labels/labels-brief.md": "# Labels\n" };
  branches(repo, [{ name: "shared", from: start, files: base }]);
  branches(repo, [
    // Origin's copy of the shared branch, whose docs/changes moved on while docs/prds stayed.
    { name: "shared-ahead", from: "refs/heads/shared", files: { "docs/changes/coupons/coupons-prd.md": prd("Coupons") } },
    { name: "no-docs", from: start, files: { "src/a.ts": "export {};\n" } },
    { name: "code-only", from: "refs/heads/shared", files: { "src/b.ts": "export {};\n" } },
    { name: "own-prd", from: "refs/heads/shared", files: { "docs/changes/loyalty/loyalty-prd.md": prd("Loyalty"), "docs/initiatives/growth/growth-initiative-prds.md": "# Growth\n" } },
    { name: "edited-prd", from: "refs/heads/shared", files: { "docs/prds/shop/shop-prd.md": prd("Shop again") } },
    { name: "own-source", from: "refs/heads/shared", files: { "source-material/gifts/gifts-brief.md": "# Gifts\n", "docs/guide.md": "From source-material/other/.\n" } },
    { name: "file-for-folder", from: start, files: { "docs/prds": "Not a folder.\n", "docs/changes/one/one-prd.md": prd("One") } },
    { name: "submodules", from: start, files: { ".gitmodules": '[submodule "m"]\n\tpath = source-material\n\turl = ../m\n', "source-material@": "1".repeat(40), "docs/prds@": "1".repeat(40) } },
    { name: "removed-prd", from: "refs/heads/shared", files: { "docs/changes/returns/returns-prd.md": null } },
  ]);
  const names = ["shared", "shared-ahead", "no-docs", "code-only", "own-prd", "edited-prd", "own-source", "file-for-folder", "removed-prd", "submodules"];
  const tips = names.map(name => tipOf(repo, name));
  const shared = tips.slice(0, 2);
  // Answers are kept by the repository's path, so a copy elsewhere is read with none of them.
  const copy = join(sandbox.root, "shop-copy");
  const refused = join(sandbox.root, "shop-refused");
  for (const to of [copy, refused]) cpSync(repo, to, { recursive: true });

  const direct = await answers(copy, tips, shared);
  expect(tips.every(tip => folderTreeAt(copy, tip, "docs") === undefined)).toBe(true);
  await readFolderTrees({ git: "git", env: sandbox.env }, repo, tips);
  expect(folderTreeAt(repo, tips[2]!, "docs/changes")).toBeNull();
  expect(folderTreeAt(repo, tips[7]!, "docs/prds")).toBeUndefined();
  // Git's one call can't tell a submodule from a folder that isn't there.
  expect(folderTreeAt(repo, tips[9]!, "source-material")).toBeUndefined();
  expect(direct[9]!.source).toEqual(["source-material"]);
  expect(await answers(repo, tips, shared)).toEqual(direct);
  expect(Object.fromEntries(names.map((name, at) => [name, direct[at]!.changed]))).toEqual({ shared: [], "shared-ahead": [], "no-docs": [], "code-only": [], "own-prd": ["docs/changes/loyalty"],
    "edited-prd": ["docs/prds/shop"], "own-source": [], "file-for-folder": ["docs/changes/one"], "removed-prd": [], submodules: [] });

  // A Git that can't answer the one call for every branch: each branch is read itself.
  await readFolderTrees({ git: process.execPath, env: sandbox.env }, refused, tips);
  expect(await answers(refused, tips, shared)).toEqual(direct);
}, 30_000);

// Catches any read of the scan going back to one Git call per branch, which holds a repository with hundreds of them for a minute.
it("scans a repository with many branches in the Git calls one with a few takes", async () => {
  sandbox = createSandbox();
  let calls = 0;
  const count = () => { calls++; };
  const scanned = async (name: string, many: number) => {
    const repo = createRepository(sandbox!, name, createGithubOrigin(sandbox!, "acme", name).url);
    const develop = (files: Record<string, string>) => {
      branches(repo, [{ name: "develop", from: tipOf(repo, "develop"), files }]);
      git(sandbox!, repo, "reset", "-q", "--hard");
      git(sandbox!, repo, "push", "-q", "origin", "develop");
    };
    develop({ "docs/changes/returns/returns-prd.md": prd("Returns"), "source-material/notes/talk.md": "Notes.\n" });
    branches(repo, Array.from({ length: many }, (_, at) => ({ name: `feature/${at}`, from: "refs/heads/develop", files: { [`src/${at}.ts`]: "export {};\n" } })));
    const scan = async () => {
      calls = 0;
      subscribe("child_process", count);
      try {
        const found = await scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name, path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
        return { calls, lines: found.items.map(line => line.title) };
      } finally { unsubscribe("child_process", count); }
    };
    const current = await scan();
    // The shared branch's documents move on, so every branch holds an older copy of them.
    develop({ "docs/changes/coupons/coupons-prd.md": prd("Coupons") });
    return { current, older: await scan() };
  };
  const few = await scanned("few", 2);
  const many = await scanned("many", 60);
  expect(few.current.calls).toBeGreaterThan(5);
  expect(many.current).toEqual(few.current);
  expect(many.current.lines).toContain("Returns");
  // A branch with an older copy takes one call, for whether its own commits changed it.
  expect(many.older.calls - few.older.calls).toBeLessThanOrEqual(58);
  expect(many.older.lines).toEqual(few.older.lines);
  expect(many.older.lines).toContain("Coupons");
}, 30_000);
