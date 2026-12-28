// A branch that already has the build's name in one of its repositories, on real repositories, and
// the command Kiln gives for it run for real, in every shell this platform has for a person to paste
// it into (Kiln Start the Build Repositories AC-TAKEN-01 to 03).
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGithubOrigin, createRepository, createSandbox, git, sameInstant, type Sandbox } from "../test-support/git-repositories.js";
import { runInTerminal, terminalShells } from "../test-support/terminal.js";
import { readBranchNameInUse, type BranchNameInUse } from "./branch-name-in-use.js";
import { originBranches, type GitContext } from "./git-reads.js";
import type { OtherPrdBranch } from "./start-from.js";

const BRANCH = "prd/customer-returns";
let sandbox: Sandbox;
let context: GitContext;
beforeAll(() => { sandbox = createSandbox(); context = { git: "git", env: sandbox.env }; });
afterAll(() => sandbox.cleanup());

let made = 0;
/** A checkout of `acme/<name>` on develop, its origin served from this machine. */
function checkoutOf(purpose: string) {
  const name = `${purpose}-${++made}`;
  const origin = createGithubOrigin(sandbox, "acme", name);
  const checkout = createRepository(sandbox, name, origin.url);
  const at = (...args: string[]) => git(sandbox, checkout, ...args).trim();
  at("push", "-q", "-u", "origin", "develop");
  return { checkout, bare: origin.bare, at, url: origin.url };
}
function commit(cwd: string, message: string, at?: string): string {
  const dated = at ? { ...sandbox, env: { ...sandbox.env, GIT_COMMITTER_DATE: at } } : sandbox;
  git(dated, cwd, "commit", "-q", "--allow-empty", "-m", message);
  return git(sandbox, cwd, "rev-parse", "HEAD").trim();
}
async function read(checkout: string, { base = "develop", others = [] }: { base?: string; others?: OtherPrdBranch[] } = {}) {
  const origin = await originBranches(context, checkout);
  if (!origin.ok) throw new Error(origin.error);
  return readBranchNameInUse({ git: context, checkout, branch: BRANCH, base, origin: origin.value, others });
}
const inUse = async (...args: Parameters<typeof read>) => {
  const found = await read(...args);
  if (!found || "unread" in found) throw new Error(`Nothing in use: ${JSON.stringify(found)}`);
  return found;
};
/** Every branch, in the checkout or on origin, with its commit. */
const branches = (cwd: string) => Object.fromEntries(git(sandbox, cwd, "for-each-ref", "--format=%(refname:strip=2) %(objectname)", "refs/heads/").trim().split("\n").map((line) => line.split(" ")));

describe.each(terminalShells(process.env))("the rename command, in %s", (shell) => {
  const run = (taken: BranchNameInUse) => runInTerminal(shell, taken.command, sandbox.root, sandbox.env);

  it("renames a branch only the checkout has, open in a worktree of its own", async () => {
    const { checkout, bare, at } = checkoutOf("local only");
    at("switch", "-q", "-c", BRANCH);
    commit(checkout, "one", "2026-11-30T10:00:00Z"); commit(checkout, "two", "2026-12-01T10:00:00Z");
    const last = commit(checkout, "three", "2026-12-02T10:15:00Z");
    at("switch", "-q", "develop");
    const worktree = join(sandbox.root, `worktree ${made}`);
    at("worktree", "add", "-q", worktree, BRANCH);
    const taken = await inUse(checkout);
    expect(taken).toMatchObject({ branch: BRANCH, where: "checkout", commits: { base: "develop", count: 3 }, free: `${BRANCH}-old`, renamesOnOrigin: false });
    expect(Date.parse(taken.commits!.last!)).toBe(Date.parse("2026-12-02T10:15:00Z"));
    // Reading and showing it changed nothing.
    expect(branches(checkout)[BRANCH]).toBe(last);
    expect(run(taken)).toMatchObject({ ok: true });
    expect([branches(checkout)[BRANCH], branches(checkout)[`${BRANCH}-old`], git(sandbox, worktree, "branch", "--show-current").trim()]).toEqual([undefined, last, `${BRANCH}-old`]);
    expect(Object.keys(branches(bare))).toEqual(["develop"]);
    expect(await read(checkout)).toBeUndefined();
  });

  it("renames a branch only origin has, whose commits the checkout never had", async () => {
    const { checkout, bare, url } = checkoutOf("origin-only");
    const other = join(sandbox.root, `other-${made}`);
    git(sandbox, sandbox.root, "clone", "-q", url, other);
    git(sandbox, other, "switch", "-q", "-c", BRANCH);
    commit(other, "earlier", "2026-11-30T10:00:00Z");
    const theirs = commit(other, "from another computer", "2026-12-04T08:30:00Z");
    git(sandbox, other, "push", "-q", "origin", BRANCH);
    const taken = await inUse(checkout);
    expect(taken).toMatchObject({ where: "origin", commits: { count: 2, last: sameInstant("2026-12-04T08:30:00Z") as unknown }, renamesOnOrigin: true });
    // Its commits were brought in to be counted, and no branch or remote-tracking name was made of them.
    expect(git(sandbox, checkout, "for-each-ref", "--format=%(refname)").trim().split("\n").filter((ref) => ref.includes(BRANCH))).toEqual([]);
    expect(run(taken)).toMatchObject({ ok: true });
    expect(branches(bare)).toEqual({ develop: expect.any(String), [`${BRANCH}-old`]: theirs });
    expect(await read(checkout)).toBeUndefined();
  });

  it("renames both copies, each keeping its own commits, and the checkout's follows the new name", async () => {
    const { checkout, bare, at, url } = checkoutOf("both");
    at("switch", "-q", "-c", BRANCH); commit(checkout, "shared"); at("push", "-q", "-u", "origin", BRANCH);
    const mine = commit(checkout, "only here"); at("switch", "-q", "develop");
    const other = join(sandbox.root, `other-${made}`);
    git(sandbox, sandbox.root, "clone", "-q", "-b", BRANCH, url, other);
    const theirs = commit(other, "only on origin"); git(sandbox, other, "push", "-q");
    const taken = await inUse(checkout);
    expect(taken).toMatchObject({ where: "both", commits: { count: 3 }, renamesOnOrigin: true });
    expect(run(taken)).toMatchObject({ ok: true });
    expect([branches(checkout)[`${BRANCH}-old`], branches(bare)[`${BRANCH}-old`]]).toEqual([mine, theirs]);
    expect([branches(checkout)[BRANCH], branches(bare)[BRANCH]]).toEqual([undefined, undefined]);
    expect(at("rev-parse", "--abbrev-ref", `${BRANCH}-old@{upstream}`)).toBe(`origin/${BRANCH}-old`);
    expect(await read(checkout)).toBeUndefined();
  });

  it("leaves one whose branch on origin is gone, as after its pull request, following nothing, so it can't take in what Kiln pushes under the old name", async () => {
    const { checkout, at } = checkoutOf("merged");
    at("switch", "-q", "-c", BRANCH); const mine = commit(checkout, "merged long ago"); at("push", "-q", "-u", "origin", BRANCH);
    at("push", "-q", "origin", "--delete", BRANCH); at("switch", "-q", "develop");
    expect(run(await inUse(checkout))).toMatchObject({ ok: true });
    expect([branches(checkout)[`${BRANCH}-old`], at("for-each-ref", "--format=%(upstream)", `refs/heads/${BRANCH}-old`)]).toEqual([mine, ""]);
    expect(await read(checkout)).toBeUndefined();
  });

  it("frees both names in a clone that follows one branch, though the new one can't be followed there", async () => {
    const { bare, url } = checkoutOf("seed");
    const checkout = join(sandbox.root, `single-${made}`);
    git(sandbox, sandbox.root, "clone", "-q", "--single-branch", "-b", "develop", url, checkout);
    git(sandbox, checkout, "switch", "-q", "-c", BRANCH);
    const mine = commit(checkout, "mine");
    git(sandbox, checkout, "push", "-q", "-u", "origin", BRANCH); git(sandbox, checkout, "switch", "-q", "develop");
    run(await inUse(checkout));
    expect([branches(checkout)[BRANCH], branches(bare)[BRANCH], branches(checkout)[`${BRANCH}-old`], branches(bare)[`${BRANCH}-old`]]).toEqual([undefined, undefined, mine, mine]);
    expect(await read(checkout)).toBeUndefined();
  });

  it("renames nothing when someone pushed since the check, and the next check gives a command that does", async () => {
    const { checkout, bare, at, url } = checkoutOf("pushed-since");
    at("switch", "-q", "-c", BRANCH); const mine = commit(checkout, "mine"); at("push", "-q", "-u", "origin", BRANCH); at("switch", "-q", "develop");
    const taken = await inUse(checkout);
    const other = join(sandbox.root, `other-${made}`);
    git(sandbox, sandbox.root, "clone", "-q", "-b", BRANCH, url, other);
    const pushed = commit(other, "pushed since"); git(sandbox, other, "push", "-q");
    expect(run(taken).said).toMatch(/stale info/);
    expect([branches(checkout)[BRANCH], branches(bare)[BRANCH], branches(checkout)[taken.free], branches(bare)[taken.free]]).toEqual([mine, pushed, undefined, undefined]);
    expect(run(await inUse(checkout))).toMatchObject({ ok: true });
    expect([branches(checkout)[taken.free], branches(bare)[taken.free]]).toEqual([mine, pushed]);
  });

  // One at the branch's own commit is the case git's push takes for up to date, and one behind it the case it would fast-forward.
  it.each<[string, (repository: ReturnType<typeof checkoutOf>, free: string) => void]>([
    ["on origin, at the same commit", ({ at }, free) => { at("push", "-q", "origin", `${BRANCH}:refs/heads/${free}`); }],
    ["on origin, at an earlier commit", ({ at }, free) => { at("push", "-q", "origin", `develop:refs/heads/${free}`); }],
    ["in the checkout", ({ at }, free) => { at("branch", free, "develop"); }],
    ["in the checkout, by a branch whose name goes on from it", ({ at }, free) => { at("branch", `${free}/notes`, "develop"); }],
  ])("renames nothing when the free name was taken since the check %s, and the next check gives another", async (_where, take) => {
    const repository = checkoutOf("taken-since");
    const { checkout, bare, at } = repository;
    at("switch", "-q", "-c", BRANCH); const mine = commit(checkout, "mine"); at("push", "-q", "-u", "origin", BRANCH); at("switch", "-q", "develop");
    const taken = await inUse(checkout);
    take(repository, taken.free);
    const before = [branches(checkout), branches(bare)];
    run(taken);
    expect([branches(checkout), branches(bare)]).toEqual(before);
    const again = await inUse(checkout);
    expect(again.free).toBe(`${BRANCH}-old-2`);
    expect(run(again)).toMatchObject({ ok: true });
    expect([branches(checkout)[again.free], branches(bare)[again.free]]).toEqual([mine, mine]);
  });

  it.each<[string, (repository: ReturnType<typeof checkoutOf>, free: string) => void]>([
    ["its free name was taken on origin since the check", ({ at }, free) => { at("push", "-q", "origin", `develop:refs/heads/${free}`); }],
    ["origin can't be reached to say whether its free name was", ({ at }) => { at("remote", "set-url", "origin", join(sandbox.root, "gone")); }],
  ])("leaves a branch only the checkout has when %s", async (_why, meanwhile) => {
    const repository = checkoutOf("checkout-only");
    const { checkout, at } = repository;
    at("branch", BRANCH);
    const taken = await inUse(checkout);
    meanwhile(repository, taken.free);
    run(taken);
    expect(Object.keys(branches(checkout))).toEqual(["develop", BRANCH]);
  });
});

describe("what the row says", () => {
  it.each([["origin", "2026-12-03T09:00:00Z", "2026-12-05T16:45:00Z"], ["the checkout", "2026-12-06T07:20:00Z", "2026-12-04T09:00:00Z"]])("counts what both copies hold, each with commits of its own, and dates the newest when it is on %s", async (_newest, here, there) => {
    const { checkout, at } = checkoutOf("diverged");
    at("switch", "-q", "-c", BRANCH); commit(checkout, "shared", "2026-12-01T10:00:00Z");
    commit(checkout, "on origin", there); at("push", "-q", "origin", BRANCH); at("reset", "-q", "--hard", "HEAD~");
    commit(checkout, "only here", here); at("switch", "-q", "develop");
    expect(await inUse(checkout)).toMatchObject({ where: "both", commits: { base: "develop", count: 3, last: sameInstant([here, there].sort().at(-1)!) as unknown } });
  });

  it("counts from the chosen base branch, and gives the first name that is free in both places", async () => {
    const { checkout, at } = checkoutOf("names");
    at("branch", BRANCH);
    at("branch", `${BRANCH}-old`);
    // Git can't make a branch another one's name goes on from.
    at("push", "-q", "origin", `develop:refs/heads/${BRANCH}-old-2/notes`);
    at("push", "-q", "origin", "develop:refs/heads/release"); commit(checkout, "on develop"); at("branch", "-f", BRANCH, "HEAD"); at("push", "-q", "origin", "develop");
    expect(await inUse(checkout)).toMatchObject({ commits: { base: "develop", count: 0 }, free: `${BRANCH}-old-3` });
    expect(await inUse(checkout, { base: "release" })).toMatchObject({ commits: { base: "release", count: 1 } });
    expect((await inUse(checkout, { base: "" })).commits).toBeUndefined();
  });

  it("says which PRD's branch it is, only when that PRD's is this checkout's", async () => {
    const { checkout, at } = checkoutOf("other-prd");
    at("branch", BRANCH);
    const other = { branch: BRANCH, featureName: "Gift cards" };
    expect((await inUse(checkout, { others: [{ ...other, mainCheckoutPath: join(sandbox.root, "elsewhere") }, { ...other, mainCheckoutPath: checkout, phaseId: "2" }] })).otherPrd).toEqual({ feature: "Gift cards", phase: "2" });
    expect((await inUse(checkout, { others: [{ ...other, mainCheckoutPath: join(sandbox.root, "elsewhere") }] })).otherPrd).toBeUndefined();
  });
});
