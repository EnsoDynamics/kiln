// What makes an open home screen read a repository again (Kiln Home Find Your Work AC-RECENT-01): every save under the folders it
// lists, in the checkout and in each worktree, changes the repository's part of the fingerprint, and nothing else does.

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { commitFiles, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { repositoryPrint } from "./home.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

// Catches a second save of an uncommitted file, a first edit in another worktree, or a save Git ignores leaving the open page's times old.
it("changes with each save of an uncommitted or ignored listed file, in the checkout and in another worktree", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop");
  commitFiles(sandbox, repo, ".", { ".gitignore": "source-material/private/\n.DS_Store\n" });
  commitFiles(sandbox, repo, "docs/initiatives/growth", { "growth-initiative-prds.md": "# Growth Initiative PRDs\n" });
  commitFiles(sandbox, repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  const side = join(sandbox.root, "side");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "side", side);
  let minute = 0;
  const save = (file: string) => { const at = new Date(Date.UTC(2026, 9, 1, 12, minute++)); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `Saved ${minute}\n`); utimesSync(file, at, at); };
  const print = () => repositoryPrint({ path: repo }, sandbox!.env, "git");

  let last = await print();
  for (const file of [join(repo, "source-material/boxes/boxes-brief.md"), join(side, "source-material/boxes/boxes-brief.md"), join(side, "docs/initiatives/growth/growth-initiative-prds.md"), join(repo, "source-material/private/private-brief.md")]) {
    for (const time of ["first", "second"]) {
      save(file);
      const now = await print();
      expect(now, `${time} save of ${file}`).not.toBe(last);
      last = now;
    }
  }
  // An ignored file beside committed material, and a file outside the folders listed, are no change to the list.
  save(join(repo, "source-material/boxes/.DS_Store"));
  save(join(repo, "src/shop.ts"));
  expect(await print()).toBe(last);
});
