// A parallel phase's workspace against real repositories with a real origin (Kiln Parallel Phases,
// "Verification", Git behavior): the cut, landing one after the other, the done check, removal,
// what is refused, and what a half-made or leftover workspace becomes.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { PhaseFacts, RepositoryEntry } from "../state/records.js";
import { createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import * as helpers from "../platform/helper-process.js";
import { runGit } from "./git-reads.js";
import { runParallelDoneCheck, type DoneCheckOutcome } from "./checks.js";
import { proveClosedOutside } from "./plan-commit.js";
import type { PlanRead } from "./plan-reading.js";
import { addToWorkspace, bringCurrent, makeWorkspace, phaseWorkspaceNames, readWorkspaceState, removePrepared, removeWorkspace, restoreWorkspace, type WorkspaceContext } from "./phase-workspace.js";

const FEATURE = "feature/gift-cards";
let sandbox: Sandbox;
let context: WorkspaceContext;
const save = () => undefined;
const run = (cwd: string, ...args: string[]) => git(sandbox, cwd, ...args).trim();
const freshFacts = (): PhaseFacts => ({ sessionIds: [], finishedByPerson: false, repositories: {} });

beforeEach(() => {
  sandbox = createSandbox();
  context = { git: { git: "git", env: sandbox.env }, branch: FEATURE, originRetryMs: 0, lockRetryMs: 0, folderRetryMs: 0, labelOf: name => name };
});
afterEach(() => sandbox.cleanup());

/** A set-up repository: its checkout, its origin and the PRD's worktree on the feature branch. */
function repository(name: string, kind: "prd" | "named" = "prd", options: { pushed?: boolean } = {}): RepositoryEntry {
  const bare = createBareOrigin(sandbox, name);
  const checkout = createRepository(sandbox, name, bare);
  run(checkout, "push", "-q", "origin", "develop");
  const worktreePath = join(sandbox.root, ".worktrees", "gift-cards", name);
  run(checkout, "worktree", "add", "-q", "--no-track", "-b", FEATURE, worktreePath, "develop");
  if (options.pushed !== false) run(worktreePath, "push", "-q", "origin", FEATURE);
  return { name, kind, mainCheckoutPath: checkout, github: `acme/${name}`, baseBranch: "develop", worktreePath, baseCommit: run(checkout, "rev-parse", "develop"), setupCompletedAt: "2026-12-16T00:00:00.000Z" } as RepositoryEntry;
}

async function make(facts: PhaseFacts, phaseId: string, repositories: RepositoryEntry[]) {
  const current = await bringCurrent(context, repositories);
  if (!current.ok) throw new Error(current.problem.check.facts.join(" "));
  return makeWorkspace(context, { facts, phaseId, prdFolder: "gift-cards", prdWorkspaceFolder: join(sandbox.root, ".worktrees", "gift-cards"), repositories, origins: current.origins, save });
}

/** What a session does in its worktree: a commit, then the method's landing steps. */
function commit(worktree: string, file: string, text = file) {
  writeFileSync(join(worktree, file), text);
  run(worktree, "add", file);
  run(worktree, "commit", "-q", "-m", `add ${file}`);
}
function land(worktree: string) {
  run(worktree, "fetch", "-q", "origin");
  run(worktree, "rebase", "-q", `origin/${FEATURE}`);
  run(worktree, "push", "-q", "origin", `HEAD:${FEATURE}`);
}

const closedPlan = (id: string): PlanRead => ({ ok: true, plan: { phases: [{ id, title: id, fileName: `phase-${id}.md`, closed: true, cancelled: false }], problems: [] } }) as unknown as PlanRead;
const check = (facts: PhaseFacts, id: string, repositories: RepositoryEntry[], notInWorkspace: string[] = []): Promise<DoneCheckOutcome> => runParallelDoneCheck({
  git: context.git, plan: closedPlan(id), launchedLeafId: id, notInWorkspace, phaseBranch: facts.parallel!.branch, featureBranch: FEATURE, knownOrigins: {}, originRetryMs: 0, closedOnOrigin: async () => facts.repositories[repositories[0]!.name]!.startCommit,
  repositories: repositories.filter(entry => facts.repositories[entry.name]).map(entry => ({ ...entry, baseCommit: entry.baseCommit, worktreePath: facts.repositories[entry.name]!.worktreePath!, startCommit: facts.repositories[entry.name]!.startCommit })),
});
const remove = async (facts: PhaseFacts, repositories: RepositoryEntry[]) => {
  const current = await bringCurrent(context, repositories);
  if (!current.ok) throw new Error(current.problem.check.facts.join(" "));
  return removeWorkspace(context, { facts, repositories, origins: current.origins, save });
};

// Git reads its sibling worktree registrations during add. A list submitted between
// two adds must see the first complete registration and none of the second.
test("worktree commands in one checkout take turns when phases start together", async () => {
  const checkout = createRepository(sandbox, "product");
  const add = (id: string) => runGit(context.git, checkout, ["worktree", "add", "-b", `wt/${id}`, join(sandbox.root, id, "product")]);
  const other = createRepository(sandbox, "other");
  const list = ["worktree", "list", "--porcelain"];
  const stop = new AbortController();
  // Observe real process launches before yielding. Only the first add, an unrelated
  // checkout's list and an ordinary read can start immediately.
  const launches = vi.spyOn(helpers, "runHelper");
  const calls = [
    add("one"),
    runGit({ ...context.git, signal: stop.signal }, checkout, list),
    runGit(context.git, checkout, list),
    add("two"),
    runGit(context.git, other, list),
    runGit(context.git, checkout, ["rev-parse", "HEAD"]),
  ] as const;
  const started = launches.mock.calls.map(([, args, options]) => [options.cwd, ...args.slice(0, 2)]);
  launches.mockRestore();
  stop.abort();
  const [first, cancelled, between, second, independent, head] = await Promise.all(calls);
  expect(started).toEqual([[checkout, "worktree", "add"], [other, "worktree", "list"], [checkout, "rev-parse", "HEAD"]]);
  expect(cancelled.failure).toBe(helpers.STOPPING_FAILURE);
  for (const result of [first, between, second, independent, head]) expect(result.exitCode, result.stderr).toBe(0);
  expect(between.stdout).toContain("branch refs/heads/wt/one");
  expect(between.stdout).not.toContain("branch refs/heads/wt/two");
  expect(run(checkout, "worktree", "list", "--porcelain")).toContain("branch refs/heads/wt/two");
});

test("two phases land one after the other, each is done only once its work is on origin, and their workspaces go", async () => {
  const product = repository("product");
  const first = freshFacts(); const second = freshFacts();
  expect(await make(first, "1", [product])).toEqual({ ok: true });
  expect(await make(second, "2", [product])).toEqual({ ok: true });
  // Beside the PRD's workspace folder, named for the PRD and the phase, on a branch with no upstream.
  expect(first.parallel).toEqual({ workspaceFolder: join(sandbox.root, ".worktrees", "gift-cards-phase-1"), branch: "wt/gift-cards-phase-1" });
  const one = first.repositories.product!.worktreePath!; const two = second.repositories.product!.worktreePath!;
  expect(one).toBe(join(first.parallel!.workspaceFolder, "product"));
  expect(run(one, "branch", "--show-current")).toBe("wt/gift-cards-phase-1");
  expect(run(one, "for-each-ref", "--format=%(upstream)", "refs/heads/wt/gift-cards-phase-1")).toBe("");

  first.parallel!.startedAt = second.parallel!.startedAt = "2026-12-16T10:00:00.000Z";
  commit(one, "one.txt"); commit(two, "two.txt");
  const early = await check(first, "1", [product]);
  expect(early.passed).toBe(false);
  expect(early.checks.map(row => [row.name, row.passed])).toEqual([["Phase doc closed", true], ["Everything committed", true], ["Merged back", false]]);
  expect(early.checks[2]!.facts[0]).toMatch(/^[0-9a-f]{7} isn't in feature\/gift-cards on origin$/);
  expect(early.checks[2]!.items).toMatchObject([{ kind: "repository_work", subject: "product" }]);

  land(one); land(two);
  writeFileSync(join(one, "left.txt"), "left");
  expect((await check(first, "1", [product])).checks.map(row => [row.name, row.passed, row.facts])).toContainEqual(["Everything committed", false, ["1 new file (left.txt), not committed"]]);
  rmSync(join(one, "left.txt"));
  const done = await check(second, "2", [product]);
  expect(done.passed).toBe(true);
  expect(done.pushedShas).toEqual({ product: run(two, "rev-parse", "HEAD") });
  expect((await check(first, "1", [product])).passed).toBe(true);

  expect(await remove(first, [product])).toBe("removed");
  expect(existsSync(first.parallel!.workspaceFolder)).toBe(false);
  expect(first.parallel!.removedAt).toBeDefined();
  // The PRD's worktree came up to both phases' work, and only Kiln's own branch went.
  expect(readFileSync(join(product.worktreePath, "two.txt"), "utf8")).toBe("two.txt");
  expect(run(product.mainCheckoutPath, "branch", "--format=%(refname:short)").split("\n").sort()).toEqual(["develop", FEATURE, "wt/gift-cards-phase-2"]);
  expect(await remove(second, [product])).toBe("removed");
  // Nothing was removed from origin.
  expect(run(product.mainCheckoutPath, "ls-remote", "--heads", "origin")).toContain(`refs/heads/${FEATURE}`);
});

test("a phase in several repositories has a worktree of each, and one it didn't change passes at its starting commit", async () => {
  const product = repository("product");
  const returns = repository("returns-api", "named", { pushed: false });
  const facts = freshFacts();
  expect(await make(facts, "2", [product, returns])).toEqual({ ok: true });
  const { workspaceFolder } = facts.parallel!;
  expect(existsSync(join(workspaceFolder, "product", "README.md")) && existsSync(join(workspaceFolder, "returns-api", "README.md"))).toBe(true);
  commit(join(workspaceFolder, "product"), "one.txt"); land(join(workspaceFolder, "product"));
  // returns-api has no feature branch on origin and no change of this phase's.
  const outcome = await check(facts, "2", [product, returns], ["storefront"]);
  expect(outcome.passed).toBe(true);
  expect(outcome.checks[2]!.facts).toEqual([expect.stringMatching(/^product: [0-9a-f]{7} is in feature\/gift-cards on origin$/), "returns-api: no changes to merge back", "storefront: not in this phase's workspace"]);
  // A file left uncommitted in the second repository's own worktree fails the check, naming that repository (AC-MERGE-01).
  writeFileSync(join(workspaceFolder, "returns-api", "draft.txt"), "draft\n");
  const dirty = await check(facts, "2", [product, returns]);
  expect(dirty.passed).toBe(false);
  expect(dirty.checks[1]).toMatchObject({ name: "Everything committed", passed: false, facts: ["returns-api: 1 new file (draft.txt), not committed"] });
  rmSync(join(workspaceFolder, "returns-api", "draft.txt"));
  // So does a file in the PRD's own worktree of it, for a phase closed outside the run.
  writeFileSync(join(returns.worktreePath, "draft.txt"), "draft\n");
  const tip = run(product.worktreePath, "ls-remote", "origin", `refs/heads/${FEATURE}`).split("\t")[0]!;
  expect(await proveClosedOutside(context, { phaseId: "2", prd: product, repositories: [product, returns], directory: "docs", commit: { revision: tip, origin: tip } })).toEqual({ ok: false, facts: ["returns-api: 1 new file (draft.txt), not committed"] });
  rmSync(join(returns.worktreePath, "draft.txt"));
  commit(join(workspaceFolder, "returns-api"), "api.txt");
  expect((await check(facts, "2", [product, returns])).checks[2]!.facts).toEqual([expect.stringMatching(/^returns-api: [0-9a-f]{7} hasn't merged back: feature\/gift-cards isn't on origin yet$/)]);
  // A repository added mid-phase gets the phase's own worktree, on its own branch.
  const extra = repository("storefront", "named");
  expect(await addToWorkspace(context, facts, extra, save)).toEqual({ ok: true });
  expect(run(join(workspaceFolder, "storefront"), "branch", "--show-current")).toBe("wt/gift-cards-phase-2");
});

test("a removal is refused, and loses nothing, when work hasn't merged back or a file is uncommitted", async () => {
  const product = repository("product");
  const facts = freshFacts();
  await make(facts, "1", [product]);
  facts.parallel!.startedAt = "2026-12-16T10:00:00.000Z";
  const worktree = facts.repositories.product!.worktreePath!;
  commit(worktree, "one.txt");
  expect(await remove(facts, [product])).toBe("refused");
  expect(facts.parallel!.removalRefused).toMatchObject({ repository: "product", message: "wt/gift-cards-phase-1 holds commits that aren't in feature/gift-cards on origin" });
  expect(existsSync(join(worktree, "one.txt"))).toBe(true);
  land(worktree);
  writeFileSync(join(worktree, "notes.txt"), "keep me");
  expect(await remove(facts, [product])).toBe("refused");
  expect(facts.parallel!.removalRefused!.message).toContain("contains modified or untracked files");
  expect(readFileSync(join(worktree, "notes.txt"), "utf8")).toBe("keep me");
  // A file left beside the worktrees keeps the folder, though git's part is finished.
  rmSync(join(worktree, "notes.txt"));
  writeFileSync(join(facts.parallel!.workspaceFolder, "left.txt"), "keep me too");
  expect(await remove(facts, [product])).toBe("refused");
  expect(facts.parallel!.removalRefused).toMatchObject({ message: expect.stringContaining("still holds left.txt") });
  expect(facts.parallel!.removalRefused!.repository).toBeUndefined();
  // Once it is gone, the removal that stopped partway finishes.
  rmSync(join(facts.parallel!.workspaceFolder, "left.txt"));
  expect(await remove(facts, [product])).toBe("removed");
  expect(facts.parallel!.removalRefused).toBeUndefined();
});

test("bringing the PRD's worktree current stops on diverged history, files in the way, a held lock and an origin it can't reach", async () => {
  const product = repository("product");
  const other = join(sandbox.root, "other");
  run(sandbox.root, "clone", "-q", "-b", FEATURE, join(sandbox.root, "product.git"), other);
  commit(other, "shared.txt"); run(other, "push", "-q", "origin", FEATURE);
  const before = run(product.worktreePath, "rev-parse", "HEAD");
  const problem = async () => { const result = await bringCurrent(context, [product]); if (result.ok) throw new Error("expected a problem"); return result.problem; };

  writeFileSync(join(product.worktreePath, "shared.txt"), "mine");
  const inTheWay = await problem();
  expect(inTheWay.check).toMatchObject({ name: "Feature branch current", passed: false });
  expect(inTheWay.check.facts[0]).toMatch(/^product: feature\/gift-cards can't move from [0-9a-f]{7} to [0-9a-f]{7} .*: shared\.txt\. Commit or move them in the PRD's worktree, then Check again$/);
  expect(readFileSync(join(product.worktreePath, "shared.txt"), "utf8")).toBe("mine");
  rmSync(join(product.worktreePath, "shared.txt"));

  const lock = join(run(product.worktreePath, "rev-parse", "--absolute-git-dir"), "index.lock");
  writeFileSync(lock, "");
  const held = await problem();
  expect(held).toMatchObject({ lock: true, check: { name: "Feature branch current" } });
  expect(held.check.facts[0]).toContain("index.lock");
  // A lock let go while Kiln waits is no refusal at all.
  context.lockRetryMs = 10_000;
  setTimeout(() => rmSync(lock), 300);
  expect(await bringCurrent(context, [product])).toMatchObject({ ok: true });
  expect(existsSync(join(product.worktreePath, "shared.txt"))).toBe(true);

  commit(product.worktreePath, "local.txt"); commit(other, "remote.txt"); run(other, "push", "-q", "origin", FEATURE);
  const diverged = await problem();
  const [local, origin] = [run(product.worktreePath, "rev-parse", "--short=7", "HEAD"), run(other, "rev-parse", "--short=7", "HEAD")];
  expect(diverged.check.facts).toEqual([`product: ${FEATURE} is at ${local} in the PRD's worktree and at ${origin} on origin, and neither holds the other's work`]);
  expect(run(product.worktreePath, "log", "--format=%s", `${before}..HEAD`)).toBe("add local.txt\nadd shared.txt");

  rmSync(join(sandbox.root, "product.git"), { recursive: true });
  expect(await problem()).toMatchObject({ unavailable: true, check: { name: "Phase plan reads", facts: [expect.stringMatching(/^Couldn't reach origin in product: /)] } });
});

test("a workspace left partway is finished from its record, and an unused branch moves up to the feature branch", async () => {
  const product = repository("product"); const returns = repository("returns-api", "named");
  const facts = freshFacts();
  await make(facts, "2", [product, returns]);
  const worktree = facts.repositories.product!.worktreePath!;
  const start = facts.repositories.product!.startCommit;
  // Kiln stopped after recording it: one repository has neither worktree nor branch, the other lost its folder.
  run(returns.mainCheckoutPath, "worktree", "remove", facts.repositories["returns-api"]!.worktreePath!);
  run(returns.mainCheckoutPath, "branch", "-D", facts.parallel!.branch);
  rmSync(worktree, { recursive: true });
  commit(product.worktreePath, "landed.txt"); run(product.worktreePath, "push", "-q", "origin", FEATURE);
  expect(await make(facts, "2", [product, returns])).toEqual({ ok: true });
  expect(existsSync(join(worktree, "landed.txt"))).toBe(true);
  expect(facts.repositories.product!.startCommit).not.toBe(start);
  expect(facts.repositories.product!.startCommit).toBe(run(product.worktreePath, "rev-parse", "HEAD"));
  expect(existsSync(facts.repositories["returns-api"]!.worktreePath!)).toBe(true);
  // Never used, so it can go without a merge back, and its entry goes with it.
  expect(await removePrepared(context, { facts, repositories: [product, returns], save })).toBe("removed");
  expect(facts).toEqual(freshFacts());
});

test("something at the phase's name that its facts don't list is cleared only when nothing can be lost", async () => {
  const product = repository("product");
  const names = phaseWorkspaceNames("gift-cards", "3", join(sandbox.root, ".worktrees", "gift-cards"), [product]);
  const refused = { ok: false, facts: [expect.stringMatching(/may hold work that hasn't merged back/)] };
  // A folder that isn't one of the PRD's worktrees.
  mkdirSync(names.workspaceFolder, { recursive: true });
  writeFileSync(join(names.workspaceFolder, "mine.txt"), "mine");
  const facts = freshFacts();
  expect(await make(facts, "3", [product])).toEqual(refused);
  expect(facts.parallel).toBeUndefined();
  expect(readFileSync(join(names.workspaceFolder, "mine.txt"), "utf8")).toBe("mine");
  rmSync(names.workspaceFolder, { recursive: true });
  // A branch with work that isn't on origin, named with its repository.
  const leftover = freshFacts();
  await make(leftover, "3", [product]);
  commit(leftover.repositories.product!.worktreePath!, "unmerged.txt");
  const outcome = await make(facts, "3", [product]);
  expect(outcome).toEqual(refused);
  expect(!outcome.ok && outcome.facts[0]).toContain(`${names.branch} in product`);
  expect(existsSync(join(leftover.repositories.product!.worktreePath!, "unmerged.txt"))).toBe(true);
  // The same workspace once its work has merged back.
  land(leftover.repositories.product!.worktreePath!);
  expect(await make(facts, "3", [product])).toEqual({ ok: true });
  expect(existsSync(join(facts.repositories.product!.worktreePath!, "unmerged.txt"))).toBe(true);
  expect(facts.repositories.product!.startCommit).toBe(run(product.worktreePath, "rev-parse", "HEAD"));
});

test("a worktree that has gone is made again before a resume, with its branch's work when the branch remains", async () => {
  const product = repository("product");
  const facts = freshFacts();
  await make(facts, "1", [product]);
  facts.parallel!.startedAt = "2026-12-16T10:00:00.000Z";
  const worktree = facts.repositories.product!.worktreePath!;
  commit(worktree, "one.txt");
  rmSync(facts.parallel!.workspaceFolder, { recursive: true });
  expect(await readWorkspaceState(context.git, facts, [product])).toEqual({ branchGone: [], worktreeGone: ["product"] });
  expect(await restoreWorkspace(context, facts, [product], save)).toEqual({ ok: true });
  expect(existsSync(join(worktree, "one.txt"))).toBe(true);
  // With the branch gone too, Kiln can't tell whether its work merged back, and says so.
  run(product.mainCheckoutPath, "worktree", "remove", "--force", worktree);
  run(product.mainCheckoutPath, "branch", "-D", facts.parallel!.branch);
  const outcome = await check(facts, "1", [product]);
  expect(outcome.checks[2]).toMatchObject({ passed: false, facts: ["wt/gift-cards-phase-1 is gone, so Kiln can't tell whether its work merged back"] });
  expect(outcome.checks[1]!.passed).toBe(true);
  expect(await restoreWorkspace(context, facts, [product], save)).toEqual({ ok: true });
  expect(existsSync(join(worktree, "one.txt"))).toBe(false);
  // Work on another branch, or in a rebase left unfinished, never passes as merged back.
  run(worktree, "checkout", "-q", "--detach");
  expect((await check(facts, "1", [product])).checks[2]!.facts).toEqual(["The worktree is on a detached HEAD, not wt/gift-cards-phase-1"]);
});

test("one repository whose worktree is outside the workspace folder has its phases beside that worktree", () => {
  const entry = { name: "product", kind: "prd", worktreePath: "/elsewhere/trees/product" } as RepositoryEntry;
  expect(phaseWorkspaceNames("gift-cards", "2a", "/work/.worktrees/gift-cards", [entry]).workspaceFolder).toBe(join("/elsewhere/trees", "gift-cards-phase-2a"));
  expect(phaseWorkspaceNames("gift-cards", "2a", "/work/.worktrees/gift-cards", [entry, { ...entry, name: "api" }]).workspaceFolder).toBe(join("/work/.worktrees", "gift-cards-phase-2a"));
});
