// How a failed Everything committed check names what is uncommitted (PRD AC-STOP-03), read from a real
// Git worktree. That each check says these words is proved where the checks run.
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeEach, expect, it } from "vitest";
import { createSandbox, git } from "../test-support/git-repositories.js";
import { uncommittedFact } from "./uncommitted-files.js";

const sandbox = createSandbox();
const repo = join(sandbox.root, "acme-shop");
afterAll(() => sandbox.cleanup());

const run = (...args: string[]) => git(sandbox, repo, ...args);
const write = (...paths: string[]) => { for (const path of paths) { mkdirSync(dirname(join(repo, path)), { recursive: true }); writeFileSync(join(repo, path), `${path}\n`); } };
const fact = async () => {
  const read = await uncommittedFact({ git: "git", env: sandbox.env }, sandbox.root, repo);
  if ("error" in read) throw new Error(read.error);
  return read.fact;
};

beforeEach(() => {
  rmSync(repo, { recursive: true, force: true });
  mkdirSync(repo);
  run("init", "-q");
  write("README.md", "src/orders.ts", "src/refunds.ts", "src/labels.ts", "src/old.ts");
  run("add", "-A"); run("commit", "-q", "-m", "init");
});

it("says nothing for a clean worktree, and gives Git's error for one it can't read", async () => {
  expect(await fact()).toBeUndefined();
  expect(await uncommittedFact({ git: "git", env: sandbox.env }, sandbox.root, join(sandbox.root, "gone"))).toEqual({ error: expect.stringContaining("gone") });
});

it("shows a folder of new files as one item, at the topmost folder the last commit lacks, staged or not", async () => {
  write(...Array.from({ length: 17 }, (_, at) => `.remotion/chrome/linux/${at}.bin`), ".remotion/version.txt");
  expect(await fact()).toBe("18 new files in .remotion/, not committed");
  run("add", "-A");
  expect(await fact()).toBe("18 new files in .remotion/, not committed");
  // Staged, then edited again.
  writeFileSync(join(repo, ".remotion/version.txt"), "edited\n");
  expect(await fact()).toBe("18 new files in .remotion/, not committed");
  // Inside a folder the last commit has, only the new part of the path is the item.
  run("reset", "-q", "--hard");
  write("src/email/receipt.ts", "src/email/parts/total.ts");
  expect(await fact()).toBe("2 new files in src/email/, not committed");
  // A folder the last commit has, at any depth, is not a new one.
  run("add", "-A"); run("commit", "-q", "-m", "email");
  write("src/email/parts/fee.ts", "src/email/parts/tax.ts");
  expect(await fact()).toBe("2 new files (src/email/parts/fee.ts and src/email/parts/tax.ts), not committed");
});

it("tells changed files from new ones, and names a folder's only file by its own path", async () => {
  writeFileSync(join(repo, "README.md"), "edited\n");
  expect(await fact()).toBe("1 changed file (README.md), not committed");
  rmSync(join(repo, "src/orders.ts"));
  renameSync(join(repo, "src/old.ts"), join(repo, "src/new name é.ts")); run("add", "-A", "src/old.ts", "src/new name é.ts");
  write("drafts/one.txt", "notes/a.txt", "notes/b.txt", "src/extra.ts");
  expect(await fact()).toBe("3 changed files (README.md, src/new name é.ts and src/orders.ts) and 4 new files (2 in notes/, drafts/one.txt and src/extra.ts), not committed");
});

it("names three items of a kind, folders first, and counts the files in the rest", async () => {
  for (const file of ["README.md", "src/labels.ts", "src/old.ts", "src/orders.ts", "src/refunds.ts"]) writeFileSync(join(repo, file), "edited\n");
  write("a.txt", "b.txt", "c.txt", "d.txt", "zebra/1.txt", "zebra/2.txt");
  const words = "5 changed files (README.md, src/labels.ts, src/old.ts and 2 more) and 6 new files (2 in zebra/, a.txt, b.txt and 2 more), not committed";
  expect(await fact()).toBe(words);
  // Staging some of it changes nothing uncommitted, so it changes no word.
  run("add", "d.txt", "src/refunds.ts");
  expect(await fact()).toBe(words);
  run("reset", "-q", "--hard"); run("clean", "-qfd");
  write(...["d1", "d2", "d3", "d4"].flatMap(folder => [`${folder}/1.txt`, `${folder}/2.txt`]), "d4/3.txt");
  expect(await fact()).toBe("9 new files (2 in d1/, 2 in d2/, 2 in d3/ and 3 more), not committed");
});

it("calls a repository inside the worktree a folder", async () => {
  mkdirSync(join(repo, "vendor/tool"), { recursive: true });
  git(sandbox, join(repo, "vendor/tool"), "init", "-q");
  git(sandbox, join(repo, "vendor/tool"), "commit", "-q", "--allow-empty", "-m", "init");
  expect(await fact()).toBe("1 new folder (vendor/tool/), not committed");
  write("b.txt");
  expect(await fact()).toBe("2 new files (b.txt and vendor/tool/), not committed");
});

// Windows allows no control character in a file's name.
it.skipIf(process.platform === "win32")("quotes a name that would act on the terminal it is printed in", async () => {
  write("a\n\u001b[2Jb\u009b.txt");
  expect(await fact()).toBe('1 new file ("a\\n\\u001b[2Jb\\u009b.txt"), not committed');
});
