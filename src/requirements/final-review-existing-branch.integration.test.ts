// The final review of a run on a branch that already exists, over several repositories (Kiln Start
// the Build Repositories AC-SETUP-04): when a branch Kiln cut in a setup that stopped is read as
// anyone's, and what a worktree changed since the last check does to a press. Disposable Git, the
// page's own requests and a real engine.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { displayPath } from "../engine/worktree-setup.js";
import { waitFor } from "../test-support/engine-harness.js";
import { atFinalReview, BRANCH, card, checked, endFinalReview, h, holds, repository, requirements, serve, snapshot, worktree } from "../test-support/final-review.js";
import { git } from "../test-support/git-repositories.js";

afterEach(endFinalReview);

const built = { actions: [{ result: "Working." }, { exit: 0 }] };
const onExisting = async (bringUpToDate: boolean) => {
  git(h.sandbox, h.repository, "branch", BRANCH, "develop");
  expect(await h.engine.changeStart({ from: "existing", bringUpToDate })).toMatchObject({ ok: true });
  expect(await h.engine.changeSettings({ featureBranch: BRANCH })).toMatchObject({ ok: true });
};
/** What the person sees of the branch in each repository not set up yet, and the offer to bring it up to date. */
const seen = () => { const { repositories, catchUp } = snapshot().requirements!.start!; return { repositories, offered: catchUp?.repositories ?? [] }; };
/** The branch as the last check read it in one of them. */
const read = (name: string) => h.engine.reviewRepositories.preview!.repositories.find(one => one.name === name);
const seenIn = (name: string) => seen().repositories.find(one => one.name === name);
const entry = (name: string) => h.engine.record.repositories.find(one => one.name === name);

it("reads a branch Kiln cut in a setup that stopped as any other once someone commits on it, pushes it or opens it elsewhere (AC-SETUP-04)", async () => {
  const names = ["committed", "pushed", "opened"] as const;
  const made = {} as Record<(typeof names)[number], ReturnType<typeof repository>>;
  await atFinalReview([requirements(`acme-shop, ${names.join(", ")}`), built], {}, async () => {
    for (const name of names) {
      const one = made[name] = repository(name);
      // Git makes the branch, then can't write its files.
      mkdirSync(join(one.checkout, ".git", "info"), { recursive: true });
      writeFileSync(join(one.checkout, ".git", "info", "attributes"), "* filter=full-disk\n");
      one.git("config", "filter.full-disk.smudge", "exit 1"); one.git("config", "filter.full-disk.required", "true");
    }
    await onExisting(true);
  });
  const post = await serve();
  await checked();
  const ready = async () => { await checked(); await waitFor(() => !h.engine.stepUnderWay); };
  const check = async () => { expect((await post("start/check")).status).toBe(200); await ready(); expect(holds()).toEqual([]); };
  /** A press that stops as it makes one repository's worktree, whose base branch then moves on; the disk has room again. */
  const stopsAt = async (name: (typeof names)[number]) => {
    expect(await post("build/start")).toMatchObject({ status: 409, body: { reason: expect.stringContaining(`Kiln made ${name}’s branch, but couldn’t make its worktree.`) } });
    await ready();
    const one = made[name];
    rmSync(join(one.checkout, ".git", "info", "attributes"));
    const cut = one.git("rev-parse", BRANCH);
    one.git("commit", "-q", "--allow-empty", "-m", "later"); one.git("push", "-q", "origin", "develop");
    await check();
    // As Kiln cut it, it is used as it is, and nothing offers to bring it up to date, though it is behind.
    expect([seenIn(name), seen().offered]).toEqual([undefined, []]);
    return cut;
  };
  expect(seen().repositories.map(one => [one.name, one.hasBranch])).toEqual([["committed", false], ["pushed", false], ["opened", false]]);

  // Someone's commit on it is theirs: it is shown with it, and the build works on that commit.
  const first = await stopsAt("committed");
  const { committed, pushed, opened } = made;
  const theirs = committed.git("commit-tree", `${first}^{tree}`, "-p", first, "-m", "someone's");
  committed.git("update-ref", `refs/heads/${BRANCH}`, theirs);
  await check();
  expect(seenIn("committed")).toMatchObject({ hasBranch: true });
  expect(read("committed")).toMatchObject({ tip: theirs, tipFrom: "local", ownCommits: 1, behind: 1 });
  expect(seen().offered).toEqual([]);

  // Pushed, it is offered up to date as any untouched branch is, and is brought there.
  const second = await stopsAt("pushed");
  expect([git(h.sandbox, worktree("committed"), "rev-parse", "HEAD").trim(), entry("committed")!.setupCompletedAt !== undefined]).toEqual([theirs, true]);
  pushed.git("push", "-q", "origin", BRANCH);
  await check();
  expect(seenIn("pushed")).toMatchObject({ hasBranch: true });
  expect(read("pushed")).toMatchObject({ tip: second, originTip: second, behind: 1 });
  expect(seen().offered).toEqual([{ name: "pushed", label: "pushed", branch: BRANCH, base: "develop", behind: 1 }]);

  // Opened in a worktree of someone's own, that is where the build works, with their files.
  const third = await stopsAt("opened");
  expect([git(h.sandbox, worktree("pushed"), "rev-parse", "HEAD").trim(), pushed.onOrigin(BRANCH)]).toEqual([pushed.onOrigin("develop"), pushed.onOrigin("develop")]);
  expect(h.engine.record.branchCatchUps).toMatchObject([{ repository: "pushed", from: second, commits: 1 }]);
  const elsewhere = join(h.sandbox.root, "looking");
  opened.git("worktree", "add", "-q", elsewhere, BRANCH);
  writeFileSync(join(elsewhere, "mine.txt"), "unfinished");
  await check();
  expect(seenIn("opened")).toMatchObject({ hasBranch: true, worktree: { path: displayPath(elsewhere), uncommittedFiles: 1 } });
  expect(await post("build/start")).toMatchObject({ status: 200 });
  expect(entry("opened")).toMatchObject({ adoptedWorktree: true, worktreePath: elsewhere, setupCompletedAt: expect.any(String) });
  expect([git(h.sandbox, elsewhere, "rev-parse", "HEAD").trim(), git(h.sandbox, elsewhere, "status", "--porcelain").trim()]).toEqual([third, "?? mine.txt"]);
  await h.engine.settled();
}, 60_000);

it("pauses a press when the branch's worktree changed since the last check the person waited for, and goes on after a new one (AC-SETUP-04)", async () => {
  let api!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, api"), built], {}, async () => { api = repository("api"); api.git("branch", BRANCH); await onExisting(false); });
  const post = await serve();
  await checked();
  expect(seenIn("api")).toEqual({ name: "api", hasBranch: true });
  const outside = join(h.sandbox.root, "my-work");
  api.git("worktree", "add", "-q", outside, BRANCH);
  // A page that connects checks by itself, which nobody waited for.
  await h.engine.rerunStartChecks(false); await h.engine.reviewRepositories.settled();
  expect(await post("build/start")).toMatchObject({ status: 409, body: { code: "start_changed" } });
  expect(card().paused).toEqual({
    headline: "This branch’s worktree changed", changed: ["worktree"],
    detail: `Kiln would work in ${displayPath(outside)} in api, which wasn’t this branch’s worktree when the last check.`,
    caution: "Only start if that folder is yours and nothing else is running there.",
  });
  expect([h.engine.reviewStop, h.engine.record.repositories.map(one => one.name)]).toEqual(["final", ["acme-shop"]]);
  // Checked again, the person has seen it: nothing pauses, and the build works there.
  expect((await post("start/check")).status).toBe(200);
  await checked();
  expect([card().paused, seenIn("api")!.worktree]).toEqual([undefined, expect.objectContaining({ path: displayPath(outside), uncommittedFiles: 0 })]);
  expect(await post("build/start")).toMatchObject({ status: 200 });
  expect(entry("api")).toMatchObject({ adoptedWorktree: true, worktreePath: outside });
  await h.engine.settled();
}, 60_000);
