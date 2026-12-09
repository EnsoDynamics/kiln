// The home screen's fetch of origin on real repositories with a local bare origin (Kiln Home Status
// and Navigation AC-FETCH-01, AC-FETCH-03, AC-FETCH-04; technical design "Fetching Origin"): every
// branch on origin is read into origin/, branches origin dropped are pruned, refs the person's own
// configuration maps into origin/ from elsewhere are kept, and nothing local changes. What the fetch
// brings in is then placed by the scan. The page's top line and the running home are proved in
// src/home/home.integration.test.ts.

import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { fetchOrigin, OriginFetcher, type FetchState } from "./fetch.js";
import { scanRepository } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const refs = (repo: string, prefix: string) => git(sandbox!, repo, "for-each-ref", "--format=%(refname)", prefix).split("\n").filter(Boolean).sort();

/** A repository with a bare origin, and a teammate's clone of that origin that pushes to it. */
function shared() {
  sandbox = createSandbox();
  const bare = createBareOrigin(sandbox, "shop");
  const repo = createRepository(sandbox, "shop", bare);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "remote", "set-head", "origin", "develop");
  const teammate = join(sandbox.root, "teammate");
  git(sandbox, sandbox.root, "clone", "-q", bare, teammate);
  return { bare, repo, teammate };
}

it("reads every branch on origin, prunes what origin dropped, keeps the person's own mappings, and changes nothing local (AC-FETCH-01, AC-FETCH-03)", async () => {
  const { bare, repo, teammate } = shared();
  // A branch origin will drop, already known here.
  git(sandbox!, teammate, "push", "-q", "origin", "develop:old-work");
  git(sandbox!, repo, "fetch", "-q", "origin");
  expect(refs(repo, "refs/remotes/origin")).toContain("refs/remotes/origin/old-work");
  // A pull request ref the person's configuration maps into origin/pr/, and a clone narrowed to one branch.
  git(sandbox!, bare, "update-ref", "refs/pull/7/head", git(sandbox!, bare, "rev-parse", "develop").trim());
  git(sandbox!, repo, "config", "--replace-all", "remote.origin.fetch", "+refs/heads/develop:refs/remotes/origin/develop");
  git(sandbox!, repo, "config", "--add", "remote.origin.fetch", "+refs/pull/*/head:refs/remotes/origin/pr/*");
  git(sandbox!, repo, "fetch", "-q", "origin");
  expect(refs(repo, "refs/remotes/origin/pr")).toEqual(["refs/remotes/origin/pr/7"]);
  // The teammate adds a branch and a tag, and drops old-work.
  git(sandbox!, teammate, "switch", "-q", "-c", "prd/return-labels");
  commitFiles(sandbox!, teammate, "docs/changes/return-labels", { "return-labels-prd.md": "# PRD: Return labels\n" });
  git(sandbox!, teammate, "push", "-q", "origin", "prd/return-labels");
  git(sandbox!, teammate, "tag", "v1");
  git(sandbox!, teammate, "push", "-q", "origin", "v1", ":old-work");
  // The teammate moves origin's shared branch on: a pull would bring it into local develop.
  git(sandbox!, teammate, "switch", "-q", "develop");
  commitFiles(sandbox!, teammate, "docs/changes/gift-wrap", { "gift-wrap-prd.md": "# PRD: Gift wrap\n" });
  git(sandbox!, teammate, "push", "-q", "origin", "develop");
  const moved = git(sandbox!, teammate, "rev-parse", "develop");
  // Local state the fetch must leave alone: a branch of its own, the checkout and an uncommitted file.
  git(sandbox!, repo, "switch", "-q", "-c", "feature/mine");
  commitFiles(sandbox!, repo, "notes", { "mine.md": "mine\n" });
  // A linked worktree with the shared branch checked out, tracking origin's, and an uncommitted file in it.
  const linked = join(sandbox!.root, "shop-develop");
  git(sandbox!, repo, "worktree", "add", "-q", linked, "develop");
  writeFileSync(join(linked, "draft.md"), "draft\n");
  expect(git(sandbox!, linked, "rev-parse", "--abbrev-ref", "develop@{upstream}").trim()).toBe("origin/develop");
  const worktree = () => ({ head: git(sandbox!, linked, "rev-parse", "HEAD"), branch: git(sandbox!, linked, "branch", "--show-current"), status: git(sandbox!, linked, "status", "--porcelain") });
  const linkedBefore = worktree();
  const before = { head: git(sandbox!, repo, "rev-parse", "HEAD"), branch: git(sandbox!, repo, "branch", "--show-current"), heads: refs(repo, "refs/heads"), develop: git(sandbox!, repo, "rev-parse", "develop"), status: git(sandbox!, repo, "status", "--porcelain"), worktrees: git(sandbox!, repo, "worktree", "list", "--porcelain") };
  git(sandbox!, repo, "remote", "set-head", "origin", "-d");
  rmSync(join(repo, ".git", "FETCH_HEAD"), { force: true });

  expect(await fetchOrigin({ git: "git", env: sandbox!.env }, repo)).toBe("fetched");

  expect(refs(repo, "refs/remotes/origin")).toEqual(["refs/remotes/origin/develop", "refs/remotes/origin/pr/7", "refs/remotes/origin/prd/return-labels"]);
  expect(refs(repo, "refs/tags")).toEqual([]);
  expect(existsSync(join(repo, ".git", "FETCH_HEAD"))).toBe(false);
  expect({ head: git(sandbox!, repo, "rev-parse", "HEAD"), branch: git(sandbox!, repo, "branch", "--show-current"), heads: refs(repo, "refs/heads"), develop: git(sandbox!, repo, "rev-parse", "develop"), status: git(sandbox!, repo, "status", "--porcelain"), worktrees: git(sandbox!, repo, "worktree", "list", "--porcelain") }).toEqual(before);
  // Origin's shared branch moved and the fetch read it, but local develop, the linked worktree and its uncommitted file stay as they were.
  expect(git(sandbox!, repo, "rev-parse", "origin/develop")).toBe(moved);
  expect(before.develop).not.toBe(moved);
  expect(worktree()).toEqual(linkedBefore);
  expect(linkedBefore.status).toContain("draft.md");
  // The person's own fetch configuration is unchanged.
  expect(git(sandbox!, repo, "config", "--get-all", "remote.origin.fetch").trim().split("\n")).toEqual(["+refs/heads/develop:refs/remotes/origin/develop", "+refs/pull/*/head:refs/remotes/origin/pr/*"]);
});

it("places what the fetch brings in: a PRD only origin holds is listed On origin only, and source material the local shared branch lacks says to pull it (AC-FETCH-03, AC-BRANCH-02)", async () => {
  const { repo, teammate } = shared();
  commitFiles(sandbox!, teammate, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  git(sandbox!, teammate, "push", "-q", "origin", "develop");
  git(sandbox!, teammate, "switch", "-q", "-c", "prd/return-labels");
  commitFiles(sandbox!, teammate, "docs/changes/return-labels", { "return-labels-prd.md": "# PRD: Return labels\n" });
  git(sandbox!, teammate, "push", "-q", "origin", "prd/return-labels");
  const scan = () => scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const titles = async () => (await scan()).items.map(item => item.title).sort();
  // Before the fetch nothing on this machine knows of either.
  expect(await titles()).toEqual([]);

  expect(await fetchOrigin({ git: "git", env: sandbox!.env }, repo)).toBe("fetched");

  const items = (await scan()).items;
  expect(items.find(item => item.title === "Return labels")).toMatchObject({ group: "idle", branch: { name: "prd/return-labels", marks: expect.arrayContaining(["origin_only"]) } });
  expect(items.find(item => item.title === "Boxes")).toMatchObject({ group: "notReady", nextStep: { title: "Committed on origin's develop only. Bring your local develop up to date and it moves up." }, branch: { name: "develop", marks: ["origin_only"] } });
  // Still nothing local: develop wasn't pulled.
  expect(git(sandbox!, repo, "rev-parse", "develop")).not.toBe(git(sandbox!, repo, "rev-parse", "origin/develop"));
});

it("names each repository whose origin couldn't be reached, treats one with no origin as fine, and joins a fetch already running (AC-FETCH-04)", async () => {
  const { repo } = shared();
  const lonely = createRepository(sandbox!, "lonely");
  const lost = createRepository(sandbox!, "lost", join(sandbox!.root, "nowhere.git"));
  const context = { git: "git", env: sandbox!.env };
  expect(await fetchOrigin(context, lonely)).toBe("no_origin");
  expect(await fetchOrigin(context, lost)).toBe("unreachable");

  const seen: FetchState[] = [];
  const fetcher = new OriginFetcher(context, [{ name: "shop", path: repo }, { name: "lonely", path: lonely }, { name: "lost", path: lost }], state => seen.push(structuredClone(state)), () => new Date("2026-12-03T15:00:00Z"));
  const first = fetcher.fetch();
  const second = fetcher.fetch();
  expect(second).toBe(first);
  expect(await first).toEqual({ state: "idle", lastFetchedAt: "2026-12-03T15:00:00.000Z", unreachable: ["lost"] });
  expect(seen.map(state => state.state)).toEqual(["fetching", "idle"]);
  // The next fetch starts afresh, and while it runs the previous outcome is kept.
  const third = fetcher.fetch();
  expect(third).not.toBe(first);
  expect(fetcher.state).toMatchObject({ state: "fetching", unreachable: ["lost"] });
  await third;
});
