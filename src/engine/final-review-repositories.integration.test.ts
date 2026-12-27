// The repositories a build uses, checked and set up at the final review, on real repositories with
// their own origins and without a run around them (Kiln Start the Build Repositories AC-LIST-01 to
// 04, AC-HOLD-01 to 03, AC-SETUP-01, AC-SETUP-03; technical design, "The Repository Check",
// "Starting the Build").
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrdRecord, RepositoryEntry, Settings } from "../state/records.js";
import { createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { runInTerminal, terminalShells } from "../test-support/terminal.js";
import { settleUnfinishedSetup, setUpForBuild, type BuildSetupHost } from "./build-setup.js";
import { setUpExistingBranch } from "./existing-branch-setup.js";
import type { GitContext } from "./git-reads.js";
import { gitMadeMark, madeBranchMark, makeBranch } from "./made-branch.js";
import { resolvePlanRepositories } from "./plan-repositories.js";
import { baseSetAt, basesAfter, checkRepositories, listedRepositories, phasesNaming, unreadRepositories, type ReviewRepository } from "./repository-check.js";
import type { OtherPrdBranch } from "./start-from.js";
import { cloneOffers } from "./repository-cloning.js";
import { addEntryWorktree, displayPath, undoEntry } from "./worktree-setup.js";
import { wholePathForm } from "../plan/repository-names.js";

const BRANCH = "prd/customer-returns";
let sandbox: Sandbox;
beforeAll(() => { sandbox = createSandbox(); });
afterAll(() => sandbox.cleanup());

let made = 0;
/** A folder of checkouts with the PRD's repository in it, its run started: `shop`, on its feature branch in its own worktree. */
function workspace(folder = "") {
  const owner = `acme${++made}`;
  const root = join(sandbox.root, folder || owner);
  mkdirSync(root, { recursive: true });
  /** A repository on GitHub with `develop` and `main`, and its checkout, here unless `at` puts it elsewhere or nowhere. */
  const repository = (name: string, at: string | undefined = name) => {
    const origin = createGithubOrigin(sandbox, owner, name);
    const checkout = createRepository(sandbox, join(folder || owner, at ?? `.seed-${name}`), origin.url);
    git(sandbox, checkout, "push", "-q", "origin", "develop", "develop:refs/heads/main");
    return { address: `${owner}/${name}`, bare: origin.bare, checkout, git: (...args: string[]) => git(sandbox, checkout, ...args).trim() };
  };
  const shop = repository("shop");
  const workspaceFolder = join(root, ".worktrees", "customer-returns");
  shop.git("worktree", "add", "-q", "--no-track", "-b", BRANCH, join(workspaceFolder, "shop"), "develop");
  const settings = { workspaceFolder, worktreePath: join(workspaceFolder, "shop"), featureBranch: BRANCH, baseBranch: "develop", bases: {} } as unknown as Settings;
  const entries: RepositoryEntry[] = [{ name: "shop", kind: "prd", mainCheckoutPath: shop.checkout, github: shop.address, baseBranch: "develop", worktreePath: join(workspaceFolder, "shop"), baseCommit: shop.git("rev-parse", "develop"), setupCompletedAt: "2026-12-14T14:05:00.000Z" }];
  const record = { repositories: entries, settings, requirements: { phase: "final_review" } } as unknown as PrdRecord;
  const mark = madeBranchMark(`run-${made}`);
  const context: GitContext = { git: "git", env: sandbox.env };
  const bases: Record<string, string> = {};
  /** Checks the repositories the plan names, as the final review does. */
  const check = async (named: string[], options: { adding?: boolean; changing?: string[]; existingBranch?: boolean; others?: OtherPrdBranch[] } = {}): Promise<ReviewRepository[]> => {
    const prd = { name: "shop", mainCheckoutPath: shop.checkout, github: shop.address };
    const reached = await resolvePlanRepositories({ git: context, env: { ...sandbox.env, XDG_STATE_HOME: join(root, ".state") }, prd, entries: record.repositories, phases: [{ fileName: "phase-1-intake.md", repositories: named }], home: sandbox.root, lookAgain: true, ...(options.changing ? { changing: options.changing } : {}) });
    return checkRepositories({ git: context, prd, entries: record.repositories, reached, settings, chosenBase: address => bases[address], existingBranch: options.existingBranch ?? false, others: options.others ?? [], mark, adding: options.adding ?? false });
  };
  let saves = 0;
  const host = (over: Partial<BuildSetupHost> = {}): BuildSetupHost => ({ git: context, record, mark, stopping: () => false, now: () => new Date("2026-12-26T12:00:00Z"), save: () => { saves++; }, changed: () => {}, labelOf: entry => entry.name, ...over });
  const entry = (name: string) => record.repositories.find(one => one.name === name);
  /** Sets them up until Kiln is killed as it makes the given save: git is as it was then, and the record as it was last saved. */
  const killedAt = async (save: number, rows: ReviewRepository[]) => {
    let made = 0, saved = structuredClone(record);
    await expect(setUpForBuild(host({ save: () => { if (++made === save) throw new Error("Killed."); saved = structuredClone(record); } }), rows)).rejects.toThrow("Killed.");
    Object.assign(record, saved);
  };
  return { killedAt, root, owner, shop, repository, workspaceFolder, settings, record, bases, check, host, entry, saves: () => saves };
}
const needs = (rows: ReviewRepository[]) => Object.fromEntries(rows.filter(row => row.needs.length).map(row => [row.label, row.needs.map(need => [need.kind, need.text])]));
/** Makes git fail once it has made a checkout's branch, as a full disk does while it writes the files. */
function failsToCheckOut(checkout: string) {
  mkdirSync(join(checkout, ".git", "info"), { recursive: true });
  writeFileSync(join(checkout, ".git", "info", "attributes"), "* filter=full-disk\n");
  git(sandbox, checkout, "config", "filter.full-disk.smudge", "exit 1");
  git(sandbox, checkout, "config", "filter.full-disk.required", "true");
  return () => rmSync(join(checkout, ".git", "info", "attributes"));
}

/** Moves a branch on on origin alone, and gives the file there that holds the new files' list: without it, origin still lists its branches and can't be fetched from. */
function pushedElsewhere(repository: { bare: string; checkout: string }, branch = "develop"): string {
  // Made in the bare repository itself, so the checkout holds none of it.
  const blob = git(sandbox, repository.bare, "hash-object", "-w", join(repository.checkout, ".git", "HEAD")).trim();
  const tree = execFileSync("git", ["-C", repository.bare, "mktree"], { env: sandbox.env, input: `100644 blob ${blob}\tnew.txt\n`, encoding: "utf8" }).trim();
  const commit = git(sandbox, repository.bare, "-c", "user.name=Ada", "-c", "user.email=ada@example.com", "commit-tree", tree, "-p", branch, "-m", "elsewhere").trim();
  git(sandbox, repository.bare, "update-ref", `refs/heads/${branch}`, commit);
  return join(repository.bare, "objects", tree.slice(0, 2), tree.slice(2));
}

describe("the list (AC-LIST-01 to 04)", () => {
  it("holds the PRD's repository, then every one a phase names in plan order, then one set up that the plan no longer names", async () => {
    const w = workspace();
    const [notifications, docs] = [w.repository("notifications"), w.repository("docs")];
    w.record.repositories.push({ ...w.record.repositories[0]!, name: "legacy", kind: "added", github: `${w.owner}/legacy`, mainCheckoutPath: w.shop.checkout });
    const rows = await w.check([docs.address, "notifications", notifications.address]);
    expect(rows.map(row => [row.label, row.addressPath, row.written, row.baseFixed, row.baseBranch, row.located])).toEqual([
      ["shop", w.shop.address, ["shop"], true, "develop", undefined],
      ["docs", docs.address, [docs.address], false, "develop", expect.anything()],
      ["notifications", notifications.address, ["notifications", notifications.address], false, "develop", expect.anything()],
      ["legacy", `${w.owner}/legacy`, [], true, "develop", undefined],
    ]);
    expect(rows[1]!.baseBranches).toEqual(expect.arrayContaining(["develop", "main"]));
    // When a fixed one was set: at the start, by a session that asked for it, or by Start the build (AC-LIST-03).
    expect(rows.map(baseSetAt)).toEqual(["run_start", "build_start", "build_start", "session"]);
  });

  it.each([["before", true], ["after", false]])("keeps a repository apart from a folder of the same name that isn't there, named %s it, and one set up when the plan names only that folder", async (_order, first) => {
    const w = workspace();
    const api = w.repository("api", "one/api");
    w.bases[api.address] = "main";
    const named = first ? ["api", api.address] : [api.address, "api"];
    const rows = await w.check(named);
    const [found, folder] = [rows.find(row => row.addressPath === api.address)!, rows.find(row => row.addressPath === undefined)!];
    expect([rows.length, found.name, folder.name]).toEqual([3, "api", "api (not found)"]);
    expect([found.baseBranch, found.needs, folder.needs.map(need => need.kind)]).toEqual(["main", [], ["other"]]);
    // Each phase goes to the one it names, whichever came first (AC-LIST-01).
    const phases = [{ id: "1", repositories: ["api"] }, { id: "2", repositories: [api.address] }];
    expect([phasesNaming(phases, found), phasesNaming(phases, folder)]).toEqual([["2"], ["1"]]);
    // What the record keeps gives the same list and phases before the next check (AC-PLAN-01).
    expect(basesAfter(rows, [], () => undefined)).toEqual({ api: "main" });
    const unread = unreadRepositories(w.record.repositories, { listed: listedRepositories(rows, []), names: named }, address => w.bases[address]);
    expect(unread.map(row => [row.name, row.addressPath, phasesNaming(phases, row)])).toEqual(rows.map(row => [row.name, row.addressPath, phasesNaming(phases, row)]));

    api.git("worktree", "add", "-q", "--no-track", "-b", BRANCH, join(w.workspaceFolder, "api"), "develop");
    w.record.repositories.push({ ...w.record.repositories[0]!, name: "api", kind: "named", github: api.address, mainCheckoutPath: api.checkout, worktreePath: join(w.workspaceFolder, "api") });
    expect((await w.check(["api"])).map(row => [row.name, row.addressPath, row.setUp])).toEqual([["shop", w.shop.address, true], ["api (not found)", undefined, false], ["api", api.address, true]]);
  });

  it("fills in origin's default branch where there is no develop", async () => {
    const w = workspace();
    const docs = w.repository("docs");
    git(sandbox, docs.bare, "symbolic-ref", "HEAD", "refs/heads/main");
    docs.git("push", "-q", "origin", ":develop");
    expect((await w.check([docs.address]))[1]).toMatchObject({ baseBranch: "main", needs: [] });
  });
});

describe("what a repository needs before the build can start (AC-HOLD-01)", () => {
  it("says only that a set up repository's worktree can't be read, and its origin only when that can't be reached either", async () => {
    const w = workspace();
    const unread = ["other", expect.stringMatching(/^shop: Kiln couldn’t read its worktree at /)];
    rmSync(w.settings.worktreePath, { recursive: true });
    expect(needs(await w.check([]))).toEqual({ shop: [unread] });
    renameSync(w.shop.bare, `${w.shop.bare}.away`);
    expect(needs(await w.check([]))).toEqual({ shop: [unread, ["origin", expect.stringMatching(/^shop: Couldn’t reach origin: /)]] });
  });

  it("says what stands in the worktree's folder beside a name that reaches nothing, on a new branch, once it is known which folder", async () => {
    const w = workspace();
    mkdirSync(join(w.workspaceFolder, "api"), { recursive: true }); writeFileSync(join(w.workspaceFolder, "api", "notes.txt"), "mine");
    const missing = ["other", expect.stringMatching(/Put its checkout there, then check again\.$/)], inTheWay = ["other", expect.stringMatching(/^api: Kiln can’t make its worktree at .+ already exists and isn’t empty\. Move or delete it, then check again\.$/)];
    expect(needs(await w.check(["api"]))).toEqual({ api: [missing, inTheWay] });
    // An existing branch may have its worktree elsewhere.
    expect(needs(await w.check(["api"], { existingBranch: true }))).toEqual({ api: [missing] });
    // Another repository has that folder's name, so the folder is that one's need.
    const { address } = w.repository("api", "one/api");
    expect((await w.check(["api", address])).map(row => [row.name, row.needs.length])).toEqual([["shop", 0], ["api (not found)", 1], ["api", 1]]);
  });

  const cases: [string, (w: ReturnType<typeof workspace>) => { named: string[]; needs: Record<string, [string, unknown][]>; settle?: () => void }][] = [
    ["no checkout", w => ({ named: [`${w.owner}/gone`], needs: { gone: [["where", `Tell Kiln where ${w.owner}/gone is, or clone it.`]] }, settle: () => { w.repository("gone"); } })],
    ["several checkouts", w => {
      const api = w.repository("api", "one/api");
      git(sandbox, w.root, "clone", "-q", api.git("remote", "get-url", "origin"), "two/api");
      return { named: [api.address], needs: { api: [["which", `Choose which checkout of ${api.address} Kiln uses.`]] }, settle: () => rmSync(join(w.root, "two"), { recursive: true }) };
    }],
    ["no checkout, and something in the folder of its worktree", w => {
      const folder = join(w.workspaceFolder, "gone");
      mkdirSync(folder); writeFileSync(join(folder, "notes.txt"), "mine");
      return { named: [`${w.owner}/gone`], needs: { gone: [["where", expect.any(String)], ["other", expect.stringMatching(/^gone: .*already exists and isn’t empty\. Move or delete it, then check again\.$/)]] }, settle: () => { rmSync(folder, { recursive: true }); w.repository("gone"); } };
    }],
    ["several checkouts, and something in the folder of its worktree", w => {
      const api = w.repository("api", "one/api"), folder = join(w.workspaceFolder, "api");
      git(sandbox, w.root, "clone", "-q", api.git("remote", "get-url", "origin"), "two/api");
      mkdirSync(folder); writeFileSync(join(folder, "notes.txt"), "mine");
      return { named: [api.address], needs: { api: [["which", expect.any(String)], ["other", expect.stringContaining("isn’t empty")]] }, settle: () => { rmSync(folder, { recursive: true }); rmSync(join(w.root, "two"), { recursive: true }); } };
    }],
    ["an origin that can't be reached", w => {
      const docs = w.repository("docs");
      renameSync(docs.bare, `${docs.bare}.away`);
      return { named: [docs.address], needs: { docs: [["origin", expect.stringMatching(/^docs’s base branch: Couldn’t reach origin: ./)]] }, settle: () => renameSync(`${docs.bare}.away`, docs.bare) };
    }],
    ["a base branch that is no longer on origin", w => {
      const docs = w.repository("docs");
      w.bases[docs.address] = "release/2.4";
      return { named: [docs.address], needs: { docs: [["base", "docs’s base branch: release/2.4 isn’t on origin."]] }, settle: () => { docs.git("push", "-q", "origin", "develop:refs/heads/release/2.4"); } };
    }],
    ["the branch's name in use", w => {
      const notifications = w.repository("notifications");
      notifications.git("branch", BRANCH);
      return { named: ["notifications"], needs: { notifications: [["taken", `Free the branch name ${BRANCH} in notifications.`]] }, settle: () => { notifications.git("branch", "-m", BRANCH, `${BRANCH}-old`); } };
    }],
    ["a folder the plan names that isn't there", w => ({ named: ["reports"], needs: { reports: [["other", expect.stringMatching(/^reports: .*Put its checkout there, then check again\.$/)]] }, settle: () => { w.repository("reports"); } })],
    ["something in the folder of its worktree", w => {
      w.repository("docs");
      const folder = join(w.workspaceFolder, "docs");
      mkdirSync(folder); writeFileSync(join(folder, "notes.txt"), "mine");
      return { named: ["docs"], needs: { docs: [["other", `docs: Kiln can’t make its worktree at ${displayPath(folder)}, because that folder already exists and isn’t empty. Move or delete it, then check again.`]] }, settle: () => renameSync(folder, `${folder}-mine`) };
    }],
    ["a base branch not chosen, where origin has neither a develop nor a default branch", w => {
      const docs = w.repository("docs");
      git(sandbox, docs.bare, "symbolic-ref", "HEAD", "refs/heads/gone");
      docs.git("push", "-q", "origin", ":develop");
      return { named: [docs.address], needs: { docs: [["base", "docs’s base branch: Choose a base branch."]] }, settle: () => { w.bases[docs.address] = "main"; } };
    }],
    ["a worktree git still lists though its folder is gone", w => {
      const docs = w.repository("docs");
      const folder = join(w.workspaceFolder, "docs");
      docs.git("worktree", "add", "-q", "--detach", folder); rmSync(folder, { recursive: true });
      return { named: ["docs"], needs: { docs: [["other", expect.stringMatching(/^docs: git still lists a worktree at .+, though that folder is gone\. Clear it with git .+ worktree prune, then check again\.$/)]] }, settle: () => { docs.git("worktree", "prune"); } };
    }],
    ["a worktree git still lists though its folder is a plain one now", w => {
      const docs = w.repository("docs");
      const folder = join(w.workspaceFolder, "docs");
      docs.git("worktree", "add", "-q", "--detach", folder); rmSync(folder, { recursive: true });
      mkdirSync(folder); writeFileSync(join(folder, "notes.txt"), "mine");
      return { named: ["docs"], needs: { docs: [["other", expect.stringMatching(/^docs: git still lists a worktree at .+, though that folder is no longer one\. Move or delete what is there, then clear the worktree with git .+ worktree prune, then check again\.$/)]] }, settle: () => { rmSync(folder, { recursive: true }); docs.git("worktree", "prune"); } };
    }],
    ["a locked worktree git still lists though its folder is a plain one now", w => {
      const docs = w.repository("docs");
      const folder = join(w.workspaceFolder, "docs");
      docs.git("worktree", "add", "-q", "--detach", folder); docs.git("worktree", "lock", folder); rmSync(folder, { recursive: true });
      mkdirSync(folder); writeFileSync(join(folder, "notes.txt"), "mine");
      return { named: ["docs"], needs: { docs: [["other", expect.stringMatching(/^docs: git still lists a worktree at .+ Move or delete what is there, then clear the worktree with git .+ worktree unlock .+, then git .+ worktree prune, then check again\.$/)]] }, settle: () => { rmSync(folder, { recursive: true }); docs.git("worktree", "unlock", folder); docs.git("worktree", "prune"); } };
    }],
    ["an origin that answers but can't be fetched from", w => {
      const docs = w.repository("docs");
      const lost = pushedElsewhere(docs);
      renameSync(lost, `${lost}.away`);
      return { named: ["docs"], needs: { docs: [["origin", expect.stringMatching(/^docs’s base branch: Couldn’t reach origin: ./)]] }, settle: () => renameSync(`${lost}.away`, lost) };
    }],
    ["a locked worktree git still lists though its folder is gone, around the folder of its own", w => {
      const docs = w.repository("docs");
      const around = join(w.root, "lost");
      docs.git("worktree", "add", "-q", "--detach", around); docs.git("worktree", "lock", around); rmSync(around, { recursive: true });
      w.settings.workspaceFolder = join(around, "inside");
      return { named: ["docs"], needs: { docs: [["other", expect.stringMatching(/^docs: git still lists a worktree at .+lost, though that folder is gone\. Clear it with git .+ worktree unlock .+, then git .+ worktree prune, then check again\.$/)]] }, settle: () => { docs.git("worktree", "unlock", around); docs.git("worktree", "prune"); } };
    }],
    ["a folder of its worktree inside someone's checkout", w => {
      const docs = w.repository("docs");
      w.settings.workspaceFolder = join(docs.checkout, "trees");
      return { named: ["docs"], needs: { docs: [["other", expect.stringMatching(/^docs: Kiln can’t make its worktree at .+ is inside a checkout of docs\. Move that checkout, then check again\.$/)]] }, settle: () => { w.settings.workspaceFolder = w.workspaceFolder; } };
    }],
    ["a folder of its worktree inside the run's own", w => {
      w.repository("docs");
      w.settings.workspaceFolder = w.settings.worktreePath;
      return { named: ["docs"], needs: { docs: [["other", expect.stringMatching(/ is inside a worktree this run already works in\. Press Reset Kiln for this PRD, which keeps the branch and its commits\. Then remove that worktree with git -C .+shop worktree remove .+shop, and start again on prd\/customer-returns, under A branch that exists\.$/)]] }, settle: () => { w.settings.workspaceFolder = w.workspaceFolder; } };
    }],
    ["a repository set up already whose branch has moved on on origin", w => {
      w.repository("docs");
      const { worktreePath } = w.settings;
      git(sandbox, worktreePath, "commit", "-q", "--allow-empty", "-m", "elsewhere"); git(sandbox, worktreePath, "push", "-q", "origin", BRANCH); git(sandbox, worktreePath, "reset", "-q", "--hard", "HEAD~");
      return { named: ["docs"], needs: { shop: [["other", `shop: ${BRANCH} on origin has commits that its worktree doesn’t. Bring them in with git pull --no-rebase origin ${BRANCH} in ${displayPath(worktreePath)}, then check again.`]] }, settle: () => { git(sandbox, worktreePath, "pull", "-q", "--no-rebase", "origin", BRANCH); } };
    }],
    ["a repository set up already whose origin can't be reached", w => {
      w.repository("docs");
      renameSync(w.shop.bare, `${w.shop.bare}.away`);
      return { named: ["docs"], needs: { shop: [["origin", expect.stringMatching(/^shop: Couldn’t reach origin: ./)]] }, settle: () => renameSync(`${w.shop.bare}.away`, w.shop.bare) };
    }],
    ["a repository set up already whose worktree is on another branch", w => {
      git(sandbox, w.settings.worktreePath, "switch", "-q", "-c", "aside");
      w.repository("docs");
      return { named: ["docs"], needs: { shop: [["other", `shop: its worktree at ${displayPath(w.settings.worktreePath)} must be on ${BRANCH}. Switch it to that branch, then check again.`]] }, settle: () => { git(sandbox, w.settings.worktreePath, "switch", "-q", BRANCH); } };
    }],
  ];
  it.each(cases)("%s is said in one sentence, and is gone once it is settled", async (_what, arrange) => {
    const w = workspace();
    const { named, needs: expected, settle } = arrange(w);
    expect(needs(await w.check(named))).toEqual(expected);
    settle!();
    expect(needs(await w.check(named))).toEqual({});
  });

  it("on an existing branch, accepts its name but needs a free folder unless it already has a worktree (AC-SETUP-04)", async () => {
    const w = workspace();
    const docs = w.repository("docs");
    docs.git("branch", BRANCH);
    mkdirSync(join(w.workspaceFolder, "docs")); writeFileSync(join(w.workspaceFolder, "docs", "notes.txt"), "mine");
    expect((await w.check(["docs"]))[1]!.needs.map(need => need.kind)).toEqual(["taken", "other"]);
    const check = async () => (await w.check(["docs"], { existingBranch: true }))[1]!;
    expect(await check()).toMatchObject({ baseBranch: "develop", needs: [{ kind: "other", detail: expect.stringContaining("isn’t empty") }] });
    const outside = join(w.root, "adopted");
    docs.git("worktree", "add", "-q", outside, BRANCH);
    expect(await check()).toMatchObject({ needs: [], preview: { worktree: { path: outside } } });
    // Stopped with its worktree made and its catch-up still to do: a finished worktree isn't a finished setup there.
    const tip = docs.git("rev-parse", BRANCH);
    w.record.start = { from: "existing", bringUpToDate: true };
    w.record.repositories.push({ ...w.record.repositories[0]!, name: "docs", kind: "named", github: docs.address, mainCheckoutPath: docs.checkout, worktreePath: outside, runStartCommit: tip, createdBranch: { name: BRANCH, commit: tip, baseBranch: "develop" } });
    delete w.entry("docs")!.setupCompletedAt;
    expect(await settleUnfinishedSetup(w.host())).toBe(true);
    expect(w.entry("docs")).toMatchObject({ createdBranch: { name: BRANCH, commit: tip } });
    expect(w.entry("docs")).not.toHaveProperty("setupCompletedAt");
    expect(await check()).toMatchObject({ setUp: false, preview: { worktree: { path: outside } } });
  });

  it("on an existing branch, asks for a fixed base branch back on origin while the branch still has to be compared with it", async () => {
    const w = workspace();
    const api = w.repository("api");
    api.git("branch", BRANCH, "develop"); api.git("push", "-q", "origin", BRANCH);
    // Kiln made the local branch from origin's before a setup stopped, which fixed the base branch.
    w.record.repositories.push({ name: "api", kind: "named", mainCheckoutPath: api.checkout, github: api.address, baseBranch: "release", worktreePath: join(w.workspaceFolder, "api"), createdBranch: { name: BRANCH, commit: api.git("rev-parse", BRANCH), baseBranch: "release" } });
    expect(needs(await w.check([api.address], { existingBranch: true }))).toEqual({ api: [["other", "api: its base branch, release, is no longer on origin. Put it back there, then check again."]] });
    api.git("push", "-q", "origin", "develop:refs/heads/release");
    expect((await w.check([api.address], { existingBranch: true }))[1]).toMatchObject({ needs: [], baseFixed: true, startCommit: api.git("rev-parse", "develop") });
    // The local branch is made only once its upstream is written, so one a stopped setup left always has it (AC-SETUP-04).
    const tip = api.git("rev-parse", BRANCH), lock = join(api.checkout, ".git", "config.lock");
    const set = () => setUpExistingBranch(w.host().git, { ...w.entry("api")!, runStartCommit: tip }, BRANCH, "api", { again: "then check again.", refresh: "Check again." }, { mark: "any", made: () => {} });
    api.git("branch", "-D", BRANCH); writeFileSync(lock, "");
    expect([(await set()).ok, api.git("branch", "--list", BRANCH)]).toEqual([false, ""]);
    rmSync(lock);
    expect([(await set()).ok, api.git("rev-parse", "--abbrev-ref", `${BRANCH}@{upstream}`)]).toEqual([true, `origin/${BRANCH}`]);
  });

  it("on an existing branch, says what is in the worktree's folder beside an origin that can't be reached", async () => {
    const w = workspace();
    const docs = w.repository("docs");
    renameSync(docs.bare, `${docs.bare}.away`);
    mkdirSync(join(w.workspaceFolder, "docs")); writeFileSync(join(w.workspaceFolder, "docs", "notes.txt"), "mine");
    expect((await w.check(["docs"], { existingBranch: true }))[1]!.needs.map(need => need.kind)).toEqual(["origin", "other"]);
  });

  it("on an existing branch another PRD built, says to rename it there, never to choose another", async () => {
    const w = workspace();
    const docs = w.repository("docs");
    docs.git("branch", BRANCH);
    const others = [{ mainCheckoutPath: docs.checkout, branch: BRANCH, featureName: "Gift cards" }];
    const [need, ...more] = (await w.check(["docs"], { existingBranch: true, others }))[1]!.needs;
    expect([need?.kind, more]).toEqual(["other", []]);
    expect(need!.text).toMatch(/^docs: .*Gift cards.*Rename it in that checkout and on its origin, then check again\.$/);
    expect(need!.text).not.toContain("Choose another");
    // What is in the folder is said beside it, and beside a base branch that can't be used.
    mkdirSync(join(w.workspaceFolder, "docs")); writeFileSync(join(w.workspaceFolder, "docs", "notes.txt"), "mine");
    expect((await w.check(["docs"], { existingBranch: true, others }))[1]!.needs.map(one => one.kind)).toEqual(["other", "other"]);
    docs.git("push", "-q", "origin", BRANCH); w.bases[docs.address] = BRANCH;
    expect((await w.check(["docs"], { existingBranch: true }))[1]!.needs.map(one => one.kind)).toEqual(["base", "other"]);
  });

  it("says once that a file stands where the workspace folder goes, or above it, when every worktree is adopted elsewhere too", async () => {
    const w = workspace();
    const docs = w.repository("docs"); w.repository("api");
    const file = join(w.root, "a-file"); writeFileSync(file, "mine");
    for (const folder of [file, join(file, "below")]) {
      w.settings.workspaceFolder = folder;
      const said = needs(await w.check(["docs", "api"]));
      expect(Object.keys(said)).toEqual(["docs"]);
      expect(said.docs!.filter(([, text]) => String(text).includes("isn’t a folder"))).toHaveLength(1);
    }
    w.settings.workspaceFolder = file;
    docs.git("branch", BRANCH); docs.git("worktree", "add", "-q", join(w.root, "adopted"), BRANCH);
    expect(needs(await w.check(["docs"], { existingBranch: true }))).toEqual({ docs: [["other", `docs: Kiln can’t use the workspace folder ${displayPath(file)}, because that isn’t a folder. Move or delete it, then check again.`]] });
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("keeps every other need when one worktree's folder can't be read", async () => {
    const w = workspace();
    w.repository("docs");
    const folder = join(w.workspaceFolder, "docs"); mkdirSync(folder); chmodSync(folder, 0);
    try {
      expect(needs(await w.check(["docs", `${w.owner}/gone`]))).toEqual({
        docs: [["other", expect.stringMatching(/^docs: Kiln couldn’t read .+ Fix that, then check again\.$/)]], gone: [["where", expect.any(String)]],
      });
    } finally { chmodSync(folder, 0o755); }
  });

  // The other needs are kept, and the clone command is still offered (AC-HOLD-03).
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("keeps every other need when the folder the repositories are in can't be listed, or another PRD's checkout can't be read", async () => {
    const w = workspace();
    const docs = w.repository("docs");
    docs.git("branch", BRANCH);
    const shut = join(w.root, "shut"); mkdirSync(shut); chmodSync(shut, 0);
    const others = [{ mainCheckoutPath: join(shut, "docs"), branch: BRANCH, featureName: "Gift cards" }];
    // Something there has the name already, though Kiln can't list it.
    mkdirSync(join(w.root, "gone")); writeFileSync(join(w.root, "gone", "notes.txt"), "mine");
    // Entered, never listed.
    chmodSync(w.root, 0o311);
    try {
      const rows = await w.check(["docs", `${w.owner}/gone`]);
      expect(needs(rows)).toEqual({ docs: [["other", expect.stringMatching(/^docs: Couldn't read .+ Fix that, then check again\.$/)]], gone: [["where", expect.any(String)]] });
      expect(rows[2]!.question!.clone!.folder).toBe(join(w.root, wholePathForm(`${w.owner}/gone`)));
      chmodSync(w.root, 0o755);
      // Nor is another worktree of the same repository in a folder Kiln can't read.
      chmodSync(shut, 0o755); docs.git("worktree", "add", "-q", "--detach", join(shut, "mine")); chmodSync(shut, 0);
      expect(needs(await w.check(["docs", `${w.owner}/gone`], { others }))).toEqual({ docs: [["taken", `Free the branch name ${BRANCH} in docs.`]], gone: [["where", expect.any(String)]] });
      expect(needs(await w.check(["docs"], { others, existingBranch: true }))).toEqual({});
    } finally { chmodSync(w.root, 0o755); chmodSync(shut, 0o755); }
  });

  it("on an existing branch, says what to do about one that shares no history with its base, by whether the base can still change", async () => {
    const w = workspace();
    const docs = w.repository("docs");
    const alone = docs.git("commit-tree", docs.git("rev-parse", "develop^{tree}"), "-m", "alone");
    docs.git("branch", BRANCH, alone);
    let another: unknown;
    const said = async () => { const rows = await w.check(["docs"], { existingBranch: true }); another = rows[1]!.needs[0]!.anotherBase; return needs(rows); };
    const start = `docs: ${BRANCH} shares no history with develop, so Kiln can't start from it.`;
    expect(await said()).toEqual({ docs: [["other", `${start} Choose another base branch, or rename that branch in its checkout and on its origin, then check again.`]] });
    expect(another).toBe(true);
    w.record.repositories.push({ name: "docs", kind: "named", mainCheckoutPath: docs.checkout, github: docs.address, baseBranch: "develop", worktreePath: join(w.workspaceFolder, "docs"), createdBranch: { name: BRANCH, commit: docs.git("rev-parse", "develop"), baseBranch: "develop" } });
    expect(await said()).toEqual({ docs: [["other", `${start} Rename that branch in its checkout and on its origin, then check again.`]] });
    expect(another).toBeUndefined();
  });

  const unusable: [string, (w: ReturnType<typeof workspace>, docs: ReturnType<ReturnType<typeof workspace>["repository"]>, elsewhere: string) => OtherPrdBranch[] | void, RegExp][] = [
    ["is another PRD's", (_w, docs) => [{ mainCheckoutPath: docs.checkout, branch: BRANCH, featureName: "Gift cards" }], /Gift cards/],
    ["was left half made", (_w, docs) => { writeFileSync(join(docs.checkout, ".git", "worktrees", "elsewhere", "locked"), "initializing"); }, /elsewhere/],
    ["holds something else now", (_w, _docs, elsewhere) => { rmSync(elsewhere, { recursive: true }); mkdirSync(elsewhere); writeFileSync(join(elsewhere, "notes.txt"), "mine"); }, /Git still records this branch at /],
  ];
  it.each(unusable)("on an existing branch whose worktree elsewhere %s, says at once what is in the folder a new one needs", async (_what, arrange, said) => {
    const w = workspace();
    const docs = w.repository("docs"), elsewhere = join(w.root, "elsewhere");
    docs.git("worktree", "add", "-q", "-b", BRANCH, elsewhere);
    const others = arrange(w, docs, elsewhere) ?? [];
    mkdirSync(join(w.workspaceFolder, "docs")); writeFileSync(join(w.workspaceFolder, "docs", "notes.txt"), "mine");
    expect(needs(await w.check(["docs"], { existingBranch: true, others }))).toEqual({ docs: [["other", expect.stringMatching(said)], ["other", expect.stringContaining("isn’t empty")]] });
  });

  it("on an existing branch whose worktree was in that very folder, which is a plain one now, says so once with everything to do", async () => {
    const w = workspace();
    const docs = w.repository("docs"), folder = join(w.workspaceFolder, "docs");
    docs.git("worktree", "add", "-q", "-b", BRANCH, folder); rmSync(folder, { recursive: true });
    mkdirSync(folder); writeFileSync(join(folder, "notes.txt"), "mine");
    expect(needs(await w.check(["docs"], { existingBranch: true }))).toEqual({ docs: [["other", expect.stringMatching(/though that folder is no longer one\. Move or delete what is there, then clear the worktree with git .+ worktree prune, then check again\.$/)]] });
    rmSync(folder, { recursive: true }); docs.git("worktree", "prune");
    expect(needs(await w.check(["docs"], { existingBranch: true }))).toEqual({});
  });

  it.each([["isn't on origin", "release/2.4"], ["is the feature branch", BRANCH]])("on an existing branch, says its worktree's files can't be read beside a base branch that %s", async (_what, base) => {
    const w = workspace();
    const docs = w.repository("docs");
    docs.git("worktree", "add", "-q", "-b", BRANCH, join(w.root, "adopted")); docs.git("push", "-q", "origin", BRANCH);
    writeFileSync(join(docs.checkout, ".git", "worktrees", "adopted", "index"), "not an index");
    w.bases[docs.address] = base;
    expect(needs(await w.check(["docs"], { existingBranch: true }))).toMatchObject({ docs: [["base", expect.any(String)], ["other", expect.stringMatching(/uncommitted files\. Fix that, then check again\.$/)]] });
  });

  it.each([["its address", (address: string) => address], ["its folder's name", () => "api"]])("asks where a repository is, with its clone command, when a setup that stopped made its branch and its checkout is gone, named by %s (AC-HOLD-03)", async (_how, name) => {
    const w = workspace();
    const api = w.repository("api");
    w.bases[api.address] = "main";
    failsToCheckOut(api.checkout);
    expect(await setUpForBuild(w.host(), await w.check([api.address]))).toMatchObject({ ok: false });
    expect(w.entry("api")).toMatchObject({ createdBranch: { name: BRANCH }, baseBranch: "main" });
    // Only its origin is said while that can't be read, never a guess at whose the branch is.
    renameSync(api.bare, `${api.bare}.away`);
    expect((await w.check([api.address]))[1]!.needs.map(need => need.kind)).toEqual(["origin"]);
    renameSync(`${api.bare}.away`, api.bare);
    // Where the search doesn't look.
    const away = join(w.root, ".moved"); renameSync(api.checkout, away);
    if (name(api.address) === "api") {
      // A folder's name reaches nothing once the folder is gone.
      expect(needs(await w.check(["api"]))).toEqual({ api: [["other", expect.stringMatching(/Put its checkout there, then check again\.$/)]] });
    } else {
      const [, row] = await w.check([api.address]);
      expect(row).toMatchObject({ name: "api", baseFixed: true, baseBranch: "main", needs: [{ kind: "where", text: `Tell Kiln where ${api.address} is, or clone it.` }], question: { clone: { folder: api.checkout } } });
    }
    // Put back, it goes on from what was made there.
    renameSync(away, api.checkout); rmSync(join(api.checkout, ".git", "info", "attributes"));
    expect((await w.check([name(api.address)]))[1]).toMatchObject({ needs: [], baseFixed: true, baseBranch: "main", mainCheckoutPath: api.checkout });
    // A new clone holds nothing of it, so its base branch can be chosen again.
    rmSync(api.checkout, { recursive: true });
    git(sandbox, w.root, "clone", "-q", `${api.bare}`, "api"); git(sandbox, join(w.root, "api"), "remote", "set-url", "origin", w.shop.git("remote", "get-url", "origin").replace("shop", "api"));
    expect((await w.check([name(api.address)]))[1]).toMatchObject({ needs: [], baseFixed: false, mainCheckoutPath: join(w.root, "api") });
    // Nor does one in another folder where someone made a branch of the name.
    w.entry("api")!.mainCheckoutPath = join(w.root, "before", "api");
    api.git("commit", "-q", "--allow-empty", "-m", "someone's"); api.git("branch", BRANCH);
    expect((await w.check([name(api.address)]))[1]).toMatchObject({ needs: [{ kind: "taken" }], baseFixed: false });
  });

  it("on an existing branch, says to fix what git couldn't read", async () => {
    const w = workspace();
    const docs = w.repository("docs");
    const adopted = join(w.root, "adopted");
    docs.git("worktree", "add", "-q", "-b", BRANCH, adopted);
    writeFileSync(join(docs.checkout, ".git", "worktrees", "adopted", "index"), "not an index");
    expect(needs(await w.check(["docs"], { existingBranch: true }))).toEqual({ docs: [["other", expect.stringMatching(/^docs: .*adopted's uncommitted files\. Fix that, then check again\.$/)]] });
    // Nor compare: the local branch is at a commit that isn't there.
    const api = w.repository("api");
    api.git("push", "-q", "origin", `develop:refs/heads/${BRANCH}`);
    mkdirSync(join(api.checkout, ".git", "refs", "heads", "prd"), { recursive: true });
    writeFileSync(join(api.checkout, ".git", "refs", "heads", BRANCH), `${"1".repeat(40)}\n`);
    expect(needs(await w.check(["api"], { existingBranch: true }))).toEqual({ api: [["other", expect.stringMatching(/^api: .*couldn't compare .+ Fix that, then check again\.$/s)]] });
  });

  const besides: [string, (w: ReturnType<typeof workspace>, docs: ReturnType<ReturnType<typeof workspace>["repository"]>) => OtherPrdBranch[] | void, RegExp][] = [
    ["it is checked out in the person's own checkout", (_w, docs) => { docs.git("switch", "-q", BRANCH); }, /^docs: .*checked out in/],
    ["it is another PRD's", (_w, docs) => [{ mainCheckoutPath: docs.checkout, branch: BRANCH, featureName: "Gift cards" }], /^docs: .*Gift cards.*Rename it in that checkout and on its origin, then check again\.$/],
    ["its local copy is behind", (w, docs) => { docs.git("worktree", "add", "-q", join(w.root, "behind"), BRANCH); docs.git("switch", "-q", "--detach"); docs.git("commit", "-q", "--allow-empty", "-m", "on origin"); docs.git("push", "-q", "origin", `HEAD:refs/heads/${BRANCH}`); docs.git("switch", "-q", "develop"); }, /^docs: .*behind/],
  ];
  it.each(besides)("on an existing branch chosen as the base too, says both that and that %s", async (_what, arrange, said) => {
    const w = workspace();
    const docs = w.repository("docs");
    docs.git("branch", BRANCH); docs.git("push", "-q", "origin", BRANCH);
    w.bases[docs.address] = BRANCH;
    const others = arrange(w, docs) ?? [];
    expect(needs(await w.check(["docs"], { existingBranch: true, others }))).toEqual({ docs: [["base", `docs’s base branch: ${BRANCH} is the feature branch. Choose another base branch.`], ["other", expect.stringMatching(said)]] });
  });

  it("says every need at once: two in one repository, and others in others", async () => {
    const w = workspace();
    const notifications = w.repository("notifications");
    notifications.git("branch", BRANCH);
    w.bases[notifications.address] = "gone";
    w.repository("docs");
    const rows = await w.check(["notifications", `${w.owner}/loyalty-api`, "docs"]);
    expect(rows.map(row => row.needs.map(need => need.kind))).toEqual([[], ["base", "taken"], ["where"], []]);
    // With no base branch to compare with, the row says only where the branch is.
    expect(rows[1]!.needs[1]!.taken).not.toHaveProperty("commits");
  });
});

describe("the clone command (AC-HOLD-03)", () => {
  /** The person's terminal reaches GitHub at every address; here each is served from this machine. */
  const online = (): NodeJS.ProcessEnv => {
    const places = ["git@github.com:", "ssh://git@github.com/", "https://github.com/", "work-github:"];
    return { ...sandbox.env, GIT_CONFIG_COUNT: String(places.length), ...Object.fromEntries(places.flatMap((place, n) => [[`GIT_CONFIG_KEY_${n}`, `url.${join(sandbox.root, "github").replaceAll("\\", "/")}/.insteadOf`], [`GIT_CONFIG_VALUE_${n}`, place]])) };
  };
  const cloneOf = (row: ReviewRepository) => { if (!row.question?.clone) throw new Error(`No clone command for ${row.label}`); return row.question.clone; };
  const [shell] = terminalShells(process.env);
  /** Repositories on GitHub that aren't on this computer. */
  const elsewhere = (w: ReturnType<typeof workspace>, owner: string, name: string) => {
    const { bare } = createGithubOrigin(sandbox, owner, name);
    git(sandbox, w.shop.checkout, "push", "-q", bare, "develop");
    return `${owner}/${name}`;
  };

  it.each([
    ["git@github.com:%/shop.git", "git@github.com:"], ["ssh://git@github.com/%/shop.git", "ssh://git@github.com/"], ["https://github.com/%/shop", "https://github.com/"], ["https://ada:t0ken@github.com/%/shop.git", "https://github.com/"],
  ])("from %s clones it beside the PRD's repository, where the next check finds it", async (form, from) => {
    const w = workspace();
    const missing = elsewhere(w, w.owner, "loyalty-api");
    // Kiln reads the address and never connects to it here: the PRD's repository stays set up over its own.
    const own = w.shop.git("remote", "get-url", "origin");
    w.shop.git("remote", "set-url", "origin", form.replace("%", w.owner));
    const clone = cloneOf((await w.check([missing]))[1]!);
    w.shop.git("remote", "set-url", "origin", own);
    expect(clone).toEqual({ command: expect.stringContaining(`${from}${missing}`), folder: join(w.root, "loyalty-api") });
    expect(clone.command).not.toContain("t0ken");
    expect(runInTerminal(shell!, clone.command, sandbox.root, online())).toMatchObject({ ok: true });
    // Found with no answer from the person. Its origin is the person's own way in, which only their terminal has here.
    const found = (await w.check([missing]))[1]!;
    expect([found.mainCheckoutPath, found.question, found.needs.filter(need => need.kind !== "origin")]).toEqual([clone.folder, undefined, []]);
  });

  it.each([["is missing", undefined], ["leads outside GitHub", "https://gitlab.com/acme/shop.git"]])("is GitHub's own web address when the PRD's repository's origin %s", async (_what, url) => {
    const w = workspace();
    if (url) w.shop.git("remote", "set-url", "origin", url); else w.shop.git("remote", "remove", "origin");
    expect(cloneOf((await w.check([`${w.owner}/loyalty-api`]))[1]!).command).toContain(`https://github.com/${w.owner}/loyalty-api.git`);
  });

  it("never goes to a folder of the home folder that the search passes over", async () => {
    const w = workspace();
    const offer = async (home: string) => (await cloneOffers({ git: "git", env: { ...sandbox.env, HOME: home, USERPROFILE: home } }, w.shop.checkout, ["acme/Music"], "darwin")).get("acme/Music")!.folder;
    expect(await offer(w.root)).toBe(join(w.root, wholePathForm("acme/Music")));
    expect(await offer(sandbox.root)).toBe(join(w.root, "Music"));
  });

  it.each(terminalShells(process.env))("goes to a folder of its own for each of two with one short name, a name already taken and a dotted name, under a path with a space, in %s", async terminal => {
    const w = workspace(`acme shop ${made}`);
    mkdirSync(join(w.root, "taken"));
    const missing = [elsewhere(w, w.owner, "taken"), elsewhere(w, w.owner, "api"), elsewhere(w, `${w.owner}-labs`, "api"), elsewhere(w, w.owner, ".github")];
    const rows = (await w.check(missing)).slice(1);
    const folders = rows.map(row => cloneOf(row).folder);
    expect(new Set(folders).size).toBe(4);
    expect(folders.every(folder => !existsSync(folder) && !folder.slice(w.root.length + 1).startsWith("."))).toBe(true);
    expect(folders[1]).toBe(join(w.root, "api"));
    for (const row of rows) expect(runInTerminal(terminal, cloneOf(row).command, sandbox.root, online())).toMatchObject({ ok: true });
    expect((await w.check(missing)).slice(1).map(row => [row.mainCheckoutPath, row.needs])).toEqual(folders.map(folder => [folder, []]));
  });
});

describe("setting the repositories up (AC-SETUP-01, AC-SETUP-03)", () => {
  it("gives each its branch from the chosen base as origin has it now, and its worktree in the workspace folder", async () => {
    const w = workspace();
    const [api, docs] = [w.repository("api"), w.repository("docs")];
    w.bases[docs.address] = "main";
    // Someone else moved both on since these checkouts last fetched.
    const other = join(w.root, "other", "docs");
    git(sandbox, w.root, "clone", "-q", "-b", "main", docs.git("remote", "get-url", "origin"), other);
    git(sandbox, other, "commit", "-q", "--allow-empty", "-m", "on main"); git(sandbox, other, "push", "-q");
    rmSync(other, { recursive: true });
    const rows = await w.check([api.address, docs.address]);
    expect(await setUpForBuild(w.host(), rows)).toEqual({ ok: true });
    expect(w.record.repositories.map(one => [one.name, one.kind, one.baseBranch, one.worktreePath, one.setupCompletedAt !== undefined])).toEqual([
      ["shop", "prd", "develop", join(w.workspaceFolder, "shop"), true], ["api", "named", "develop", join(w.workspaceFolder, "api"), true], ["docs", "named", "main", join(w.workspaceFolder, "docs"), true]]);
    const head = (name: string) => git(sandbox, join(w.workspaceFolder, name), "rev-parse", "HEAD").trim();
    expect([head("api"), head("docs")]).toEqual([api.git("rev-parse", "develop"), git(sandbox, docs.bare, "rev-parse", "main").trim()]);
    expect(git(sandbox, join(w.workspaceFolder, "docs"), "branch", "--show-current").trim()).toBe(BRANCH);
    // Set up, they need nothing, and their base branches are fixed.
    expect((await w.check([api.address, docs.address])).map(row => [row.baseFixed, row.needs])).toEqual([[true, []], [true, []], [true, []]]);
  });

  it("stops at one git can't make, says why, keeps what it made, and makes only what is missing the next time", async () => {
    const w = workspace();
    const [notifications, api, docs] = [w.repository("notifications"), w.repository("loyalty-api"), w.repository("docs")];
    const plan = [notifications.address, api.address, docs.address];
    const space = failsToCheckOut(api.checkout);
    const stopped = await setUpForBuild(w.host(), await w.check(plan));
    expect(stopped).toEqual({ ok: false, reason: expect.stringMatching(/^Kiln made loyalty-api’s branch, but couldn’t make its worktree\. git said: .+ notifications is set up\. Start the build again, and Kiln makes only what’s missing\.$/s) });
    expect(w.record.requirements!.finalBuildRefusal).toBe((stopped as { reason: string }).reason);
    const cut = api.git("rev-parse", BRANCH);
    // Its branch is Kiln's own: never a name in use, and its base branch is fixed (AC-LIST-03, AC-TAKEN-03). The one after it is as it was.
    const rows = await w.check(plan);
    expect(rows.map(row => [row.label, row.setUp, row.baseFixed, row.needs])).toEqual([["shop", true, true, []], ["notifications", true, true, []], ["loyalty-api", false, true, []], ["docs", false, false, []]]);
    expect([w.entry("docs"), docs.git("branch", "--list", BRANCH)]).toEqual([undefined, ""]);
    space();
    // The person opens Kiln's branch elsewhere just before a press sets it up: the reason says so, and the branch is still called Kiln's.
    const ready = await w.check(plan);
    renameSync(api.bare, `${api.bare}-away`);
    expect(await setUpForBuild(w.host(), ready)).toEqual({ ok: false, reason: expect.stringContaining("Couldn’t reach origin") });
    renameSync(`${api.bare}-away`, api.bare);
    const elsewhere = join(w.root, "looking");
    api.git("worktree", "add", "-q", elsewhere, BRANCH);
    expect(await setUpForBuild(w.host(), ready)).toEqual({ ok: false, reason: `Kiln made loyalty-api’s branch, but couldn’t make its worktree: ${BRANCH} is checked out in ${displayPath(elsewhere)}. Switch that folder to another branch. notifications is set up. Start the build again, and Kiln makes only what’s missing.` });
    api.git("worktree", "remove", elsewhere);
    // The base moves on meanwhile: the branch Kiln made stays where it is.
    api.git("commit", "-q", "--allow-empty", "-m", "later"); api.git("push", "-q", "origin", "develop");
    const before = { ...w.entry("notifications")! };
    expect(await setUpForBuild(w.host(), await w.check(plan))).toEqual({ ok: true });
    expect(w.entry("notifications")).toEqual(before);
    expect(git(sandbox, join(w.workspaceFolder, "loyalty-api"), "rev-parse", "HEAD").trim()).toBe(cut);
    expect(w.record.repositories.map(one => [one.name, one.setupCompletedAt !== undefined, one.createdBranch])).toEqual(["shop", "notifications", "loyalty-api", "docs"].map(name => [name, true, undefined]));
  });

  it("uses the worktree git finished though a hook of the repository's failed after it, and never calls its branch someone else's (AC-TAKEN-03)", async () => {
    const w = workspace();
    const api = w.repository("api");
    const hook = join(api.checkout, ".git", "hooks", "post-checkout");
    mkdirSync(join(hook, ".."), { recursive: true });
    writeFileSync(hook, "#!/bin/sh\necho 'git-lfs was not found on your path' >&2\nexit 2\n", { mode: 0o755 });
    expect(await setUpForBuild(w.host(), await w.check([api.address]))).toEqual({ ok: false, reason: expect.stringContaining("git-lfs was not found on your path") });
    const [, row] = await w.check([api.address]);
    expect(row).toMatchObject({ setUp: false, baseFixed: true, needs: [] });
    expect(await setUpForBuild(w.host(), await w.check([api.address]))).toEqual({ ok: true });
    expect(w.entry("api")).toMatchObject({ setupCompletedAt: expect.any(String), baseCommit: api.git("rev-parse", "develop") });
    // One that has moved on since is work Kiln didn't record, so it is said as any branch with the name is.
    const w2 = workspace();
    const docs = w2.repository("docs");
    writeFileSync(join(docs.checkout, ".git", "hooks", "post-checkout"), "#!/bin/sh\nexit 2\n", { mode: 0o755 });
    await setUpForBuild(w2.host(), await w2.check([docs.address]));
    git(sandbox, join(w2.workspaceFolder, "docs"), "commit", "-q", "--allow-empty", "-m", "someone's");
    expect((await w2.check([docs.address]))[1]!.needs.map(need => need.kind)).toEqual(["taken", "other"]);
  });

  it("on an existing branch, shows the worktree git finished though a hook failed, with its uncommitted files, and the branch alone before that (AC-SETUP-04)", async () => {
    const w = workspace();
    const api = w.repository("api");
    writeFileSync(join(api.checkout, ".git", "hooks", "post-checkout"), "#!/bin/sh\nexit 2\n", { mode: 0o755 });
    // No branch of that name was in api, so Kiln cuts it there itself.
    w.record.start = { from: "existing", bringUpToDate: false };
    const check = async () => (await w.check([api.address], { existingBranch: true }))[1]!;
    const space = failsToCheckOut(api.checkout);
    expect(await setUpForBuild(w.host(), [await check()])).toMatchObject({ ok: false });
    space();
    const made = api.git("rev-parse", BRANCH);
    const alone = await check();
    expect(alone).toMatchObject({ needs: [], baseFixed: true, startCommit: made, cut: { hasBranch: true, tip: made } });
    expect([alone.preview, alone.cut!.worktree]).toEqual([undefined, undefined]);
    expect(await setUpForBuild(w.host(), [alone])).toMatchObject({ ok: false });
    const path = join(w.workspaceFolder, "api");
    writeFileSync(join(path, "one.txt"), "1"); writeFileSync(join(path, "two.txt"), "2");
    const finished = await check();
    expect(finished).toMatchObject({ needs: [], cut: { tip: made, worktree: { path, adopted: true, uncommittedFiles: 2 } } });
    // Set up, the build's first session is told of those files as of any adopted worktree's.
    expect(await setUpForBuild(w.host(), [finished])).toEqual({ ok: true });
    expect(w.entry("api")).toMatchObject({ kind: "named", adoptedWorktree: true });
  });

  it("says to switch the folder that has Kiln's own branch open, never to rename it, until the branch moves or its name is on origin (AC-TAKEN-03)", async () => {
    const w = workspace();
    const api = w.repository("api");
    const space = failsToCheckOut(api.checkout);
    await setUpForBuild(w.host(), await w.check([api.address]));
    space();
    const said = async () => needs(await w.check([api.address]));
    const openIn = (folder: string) => ({ api: [["other", `api: ${BRANCH} is checked out in ${displayPath(folder)}. Switch that folder to another branch, then check again.`]] });
    api.git("switch", "-q", BRANCH);
    expect(await said()).toEqual(openIn(api.checkout));
    api.git("switch", "-q", "develop");
    const looking = join(w.root, "looking");
    api.git("worktree", "add", "-q", looking, BRANCH);
    expect(await said()).toEqual(openIn(looking));
    // A folder that has gone can't be switched.
    renameSync(looking, `${looking}.away`);
    expect(await said()).toEqual({ api: [["other", expect.stringMatching(/^api: git still lists a worktree at .+looking, though that folder is gone\. Clear it with git .+ worktree prune, then check again\.$/)]] });
    renameSync(`${looking}.away`, looking);
    const taken = { api: [["taken", `Free the branch name ${BRANCH} in api.`]] };
    api.git("push", "-q", "origin", BRANCH);
    expect(await said()).toEqual(taken);
    api.git("push", "-q", "origin", `:${BRANCH}`);
    git(sandbox, looking, "commit", "-q", "--allow-empty", "-m", "someone's");
    expect(await said()).toEqual(taken);
  });

  it("makes nothing in git when the record can't be saved first", async () => {
    const w = workspace();
    const api = w.repository("api");
    const rows = await w.check([api.address]);
    await expect(setUpForBuild(w.host({ save: () => { throw new Error("The disk is full."); } }), rows)).rejects.toThrow("The disk is full.");
    expect([w.record.repositories.map(one => one.name), api.git("branch", "--list", BRANCH), readdirSync(w.workspaceFolder)]).toEqual([["shop"], "", ["shop"]]);
  });

  // Someone else can make the branch between the press's check and the setup, at the very commit Kiln would start from (AC-TAKEN-03).
  const theirs: [string, (w: ReturnType<typeof workspace>, api: ReturnType<ReturnType<typeof workspace>["repository"]>) => void, string[]][] = [
    ["a branch in the checkout, by another run of Kiln,", (_w, api) => { api.git("update-ref", "--create-reflog", "-m", madeBranchMark("another-run"), `refs/heads/${BRANCH}`, api.git("rev-parse", "develop")); }, ["taken"]],
    ["a worktree in the folder Kiln would use", (w, api) => { api.git("worktree", "add", "-q", "--no-track", "-b", BRANCH, join(w.workspaceFolder, "api"), "develop"); }, ["taken", "other"]],
    ["a branch on origin", (_w, api) => { api.git("push", "-q", "origin", `develop:refs/heads/${BRANCH}`); }, ["taken"]],
  ];
  it.each(theirs)("never takes over %s that someone else made since the press's check", async (_what, make, kinds) => {
    const w = workspace();
    const api = w.repository("api");
    const rows = await w.check([api.address]);
    make(w, api);
    const before = api.git("for-each-ref"), listed = api.git("worktree", "list");
    expect(await setUpForBuild(w.host(), rows)).toEqual({ ok: false, reason: expect.stringMatching(/^Kiln couldn’t set up api: .*prd\/customer-returns (already exists in api and isn’t the branch Kiln made|is now on origin in api, and Kiln didn’t push it)\. Start the build again/) });
    expect([api.git("for-each-ref"), api.git("worktree", "list"), w.entry("api")]).toEqual([before, listed, undefined]);
    const [, row] = await w.check([api.address]);
    expect([row!.baseFixed, row!.needs.map(need => need.kind)]).toEqual([false, kinds]);
  });
  it.each(theirs.slice(0, 2))("never calls %s Kiln's when someone else made it after Kiln stopped", async (_what, make, kinds) => {
    const w = workspace();
    const api = w.repository("api");
    const rows = await w.check([api.address]);
    expect(await setUpForBuild(w.host({ git: { git: "git", env: sandbox.env, signal: AbortSignal.abort() }, stopping: () => true }), rows)).toEqual({ ok: false });
    expect(w.entry("api")).toMatchObject({ baseCommit: api.git("rev-parse", "develop") });
    make(w, api);
    // Nor does making Kiln's own move it, however late it appeared.
    const at = api.git("rev-parse", BRANCH);
    api.git("commit", "-q", "--allow-empty", "-m", "later");
    expect([await makeBranch(w.host().git, api.checkout, BRANCH, api.git("rev-parse", "develop"), "any"), api.git("rev-parse", BRANCH)]).toEqual([expect.any(String), at]);
    expect(await settleUnfinishedSetup(w.host())).toBe(true);
    expect(w.entry("api")).toBeUndefined();
    const [, row] = await w.check([api.address]);
    expect([row!.baseFixed, row!.needs.map(need => need.kind)]).toEqual([false, kinds]);
  });

  it("adds a worktree on, and keeps for the next try, only a branch Kiln made, never someone else's at the same commit", async () => {
    const w = workspace();
    const api = w.repository("api");
    const at = api.git("rev-parse", "develop"), path = join(w.workspaceFolder, "api"), mark = gitMadeMark(at);
    const begun = (): RepositoryEntry => ({ name: "api", kind: "added", mainCheckoutPath: api.checkout, github: api.address, baseBranch: "develop", worktreePath: path, baseCommit: at });
    const add = (entry: RepositoryEntry) => addEntryWorktree(w.host().git, entry, BRANCH, "then ask again.", false, "api", mark);
    const refused = { ok: false, error: `${BRANCH} already exists in api and isn't the branch Kiln made.` };
    const undone = async () => { const entry = begun(); await undoEntry(w.host().git, entry, BRANCH, mark); return [entry.baseCommit, entry.createdBranch?.commit]; };
    api.git("branch", BRANCH, "develop");
    expect([await add(begun()), await undone()]).toEqual([refused, [undefined, undefined]]);
    api.git("worktree", "add", "-q", path, BRANCH);
    expect([await add(begun()), await undone()]).toEqual([refused, [undefined, undefined]]);
    api.git("worktree", "remove", path); api.git("branch", "-D", BRANCH);
    // Its own is known again, also where the person's git keeps no reflog.
    api.git("config", "core.logAllRefUpdates", "false");
    expect(await add(begun())).toEqual({ ok: true });
    api.git("worktree", "remove", path);
    expect([await undone(), await add(begun())]).toEqual([[undefined, at], { ok: true }]);
    // While git can't answer, whose it is stays open.
    const entry = begun();
    await undoEntry({ git: join(sandbox.root, "no-git"), env: sandbox.env }, entry, BRANCH, mark);
    expect(entry).toEqual(begun());
  });

  describe("Kiln stopped during it", () => {
    /** Two repositories being set up when Kiln is killed as it makes the given save, and what the next start makes of them. */
    const killed = async (save: number, then?: (w: ReturnType<typeof workspace>, api: ReturnType<ReturnType<typeof workspace>["repository"]>) => void) => {
      const w = workspace();
      const [api, docs] = [w.repository("api"), w.repository("docs")];
      const plan = [api.address, docs.address];
      await w.killedAt(save, await w.check(plan));
      expect(w.record.repositories.map(one => [one.name, one.baseCommit !== undefined, one.setupCompletedAt !== undefined])).toEqual([["shop", true, true], ["api", true, false], ["docs", true, false]]);
      then?.(w, api);
      expect(await settleUnfinishedSetup(w.host())).toBe(true);
      return { w, plan, api, checked: await w.check(plan) };
    };
    const finished = async ({ w, plan }: Awaited<ReturnType<typeof killed>>) => {
      expect(await setUpForBuild(w.host(), await w.check(plan))).toEqual({ ok: true });
      expect(["api", "docs"].map(name => git(sandbox, join(w.workspaceFolder, name), "branch", "--show-current").trim())).toEqual([BRANCH, BRANCH]);
    };
    const STOPPED = "Kiln stopped while it was setting up the repositories.";
    const AGAIN = "Start the build again, and Kiln makes only what’s missing.";

    it("after the save: nothing was made, and both are as they were", async () => {
      const w = workspace();
      const plan = [w.repository("api").address, w.repository("docs").address];
      // The first save, then the end of Kiln: nothing git answers after it counts.
      expect(await setUpForBuild(w.host({ git: { git: "git", env: sandbox.env, signal: AbortSignal.abort() }, stopping: () => true }), await w.check(plan))).toEqual({ ok: false });
      expect([w.saves(), w.record.repositories.map(one => [one.name, one.baseCommit !== undefined])]).toEqual([1, [["shop", true], ["api", true], ["docs", true]]]);
      expect(await settleUnfinishedSetup(w.host())).toBe(true);
      expect([w.record.requirements!.finalBuildRefusal, w.record.repositories.map(one => one.name)]).toEqual([`${STOPPED} ${AGAIN}`, ["shop"]]);
      expect((await w.check(plan)).map(row => [row.baseFixed, row.needs])).toEqual([[true, []], [false, []], [false, []]]);
    });
    it("after a branch, before the record says so: it stays Kiln's, and is no name in use", async () => {
      const run = await killed(2);
      expect(run.w.entry("api")).toMatchObject({ createdBranch: { name: BRANCH, commit: run.api.git("rev-parse", BRANCH), baseBranch: "develop" } });
      expect(run.checked.map(row => [row.baseFixed, row.needs])).toEqual([[true, []], [true, []], [false, []]]);
      await finished(run);
    });
    it("partway through a worktree: the row gives the command that removes it, never the branch as a name in use", async () => {
      let removes: string[] = [];
      const run = await killed(3, (w, api) => {
        const path = join(w.workspaceFolder, "api");
        api.git("worktree", "lock", "--reason", "initializing", path);
        removes = ["-C", displayPath(api.checkout), "worktree", "remove", "-f", "-f", displayPath(path)];
      });
      expect(needs(run.checked)).toEqual({ api: [["other", expect.stringContaining(`was left half made. Remove it with git ${removes.join(" ")}, then check again.`)]] });
      // Said beside an origin that can't be reached, on an existing branch too.
      renameSync(run.api.bare, `${run.api.bare}.away`);
      expect((await run.w.check(run.plan, { existingBranch: true }))[1]!.needs.map(need => need.kind)).toEqual(["origin", "other"]);
      renameSync(`${run.api.bare}.away`, run.api.bare);
      run.api.git("worktree", "remove", "-f", "-f", join(run.w.workspaceFolder, "api"));
      expect(needs(await run.w.check(run.plan))).toEqual({});
      await finished(run);
    });
    it("between two repositories: the one git had finished is set up", async () => {
      const run = await killed(3);
      expect(run.w.record.requirements!.finalBuildRefusal).toBe(`${STOPPED} api is set up. ${AGAIN}`);
      expect(run.checked.map(row => [row.setUp, row.needs])).toEqual([[true, []], [true, []], [false, []]]);
      await finished(run);
    });
    // A session's kiln add-repository has git make the branch with the worktree (AC-LIST-03).
    it.each([["the branch alone", false], ["the branch and its worktree", true]])("while a session was adding one, after git made %s: the base is fixed and the branch is Kiln's", async (_what, finished) => {
      const w = workspace();
      const api = w.repository("api");
      const at = api.git("rev-parse", "develop"), path = join(w.workspaceFolder, "api");
      w.record.repositories.push({ name: "api", kind: "added", mainCheckoutPath: api.checkout, github: api.address, baseBranch: "develop", worktreePath: path, baseCommit: at, addedInPhase: "1" });
      // As the session's addition makes it.
      expect(await addEntryWorktree(w.host().git, w.entry("api")!, BRANCH, "then check again.")).toEqual({ ok: true });
      if (!finished) api.git("worktree", "remove", path);
      const kilns = { setUp: false, baseFixed: true, needs: [] };
      const row = async () => (await w.check([api.address]))[1]!;
      expect(await row()).toMatchObject(kilns);
      expect(baseSetAt(await row())).toBe("session");
      // One a session is adding now is left to it, and asked about again: nothing there is called half made.
      expect(needs(await w.check([api.address], { adding: true }))).toEqual({ api: [["other", "api: a session is adding it now. Wait for that to finish, then check again."]] });
      expect([await settleUnfinishedSetup(w.host({ adding: () => true })), w.entry("api")!.createdBranch]).toEqual([false, undefined]);
      expect(await settleUnfinishedSetup(w.host())).toBe(true);
      expect(w.entry("api")).toMatchObject({ kind: "added", createdBranch: { name: BRANCH, commit: at, baseBranch: "develop" } });
      // That stopped no setup of the build's, so the card says nothing.
      expect(w.record.requirements).not.toHaveProperty("finalBuildRefusal");
      expect(await row()).toMatchObject(kilns);
      expect(await setUpForBuild(w.host(), await w.check([api.address]))).toEqual({ ok: true });
      expect([w.entry("api")!.setupCompletedAt !== undefined, git(sandbox, path, "rev-parse", "HEAD").trim()]).toEqual([true, at]);
      // The press finished it, but the session had fixed its base branch.
      expect([w.entry("api")!.kind, baseSetAt(await row())]).toEqual(["named", "session"]);
    });
    it("while a session was adding one, and someone else made the branch: it is a name in use", async () => {
      const w = workspace();
      const api = w.repository("api");
      w.record.repositories.push({ name: "api", kind: "added", mainCheckoutPath: api.checkout, github: api.address, baseBranch: "develop", worktreePath: join(w.workspaceFolder, "api"), baseCommit: api.git("rev-parse", "develop") });
      api.git("branch", BRANCH, "develop");
      expect(await settleUnfinishedSetup(w.host())).toBe(true);
      expect(w.entry("api")).toBeUndefined();
      expect((await w.check([api.address]))[1]).toMatchObject({ baseFixed: false, needs: [{ kind: "taken" }] });
    });
    it("and git can't answer when it opens again: whose branch it is stays open, with the base branch, until git can", async () => {
      const w = workspace();
      const api = w.repository("api");
      await w.killedAt(2, await w.check([api.address]));
      const unreadable = { git: { git: join(sandbox.root, "no-git"), env: sandbox.env } };
      expect(await settleUnfinishedSetup(w.host(unreadable))).toBe(false);
      expect(w.entry("api")).toMatchObject({ baseCommit: expect.any(String) });
      expect(w.entry("api")).not.toHaveProperty("createdBranch");
      // Read by a check meanwhile, the branch is known for Kiln's, so the next press can go on.
      expect((await w.check([api.address]))[1]).toMatchObject({ setUp: false, baseFixed: true, needs: [] });
      // A press says for itself why it stops, so asking again as part of one adds nothing to the card.
      delete w.record.requirements!.finalBuildRefusal;
      expect(await settleUnfinishedSetup(w.host(), true)).toBe(true);
      expect([w.entry("api")!.createdBranch?.commit, w.record.requirements!.finalBuildRefusal]).toEqual([api.git("rev-parse", BRANCH), undefined]);
      expect(await setUpForBuild(w.host(), await w.check([api.address]))).toEqual({ ok: true });
    });
  });
});
