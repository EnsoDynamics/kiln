// A run with Phases run set to In parallel, driven through the engine with scripted sessions over
// real git (Kiln Parallel Phases AC-TREE-01 to 04, AC-MERGE-01 to 03): a phase's own worktree made,
// its session in it, its work landed and checked, and the worktree removed; a landing left
// unfinished, resumed, marked complete, and with the branch gone; the feature branch Kiln can't
// bring current; and a change back to One at a time.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { FEATURE, LAND, markComplete, parallelHarness, parallelSession, planOf } from "../test-support/parallel-run.js";
import { writePrdRecord } from "../state/records.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { buildSnapshot } from "./snapshot.js";
import { STARTING } from "./terminal-view.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });

async function parallelRun(...args: Parameters<typeof parallelHarness>) {
  const made = await parallelHarness(...args);
  harness = made.h;
  return made;
}

const failingFacts = (h: Harness) => buildSnapshot(h.engine).needsYou!.checks!.filter(check => !check.passed).flatMap(check => check.facts);
const branchOf = (phase: string) => `wt/customer-returns-phase-${phase}`;

/**
 * The git calls of Kiln's own that would put work into a branch: a push, commit, rebase, cherry-pick
 * or merge other than the fast-forward that moves the PRD's worktree, read past any `-C <dir>` or
 * `-c <setting>` before the command (AC-MERGE-02).
 *
 *   landingCalls(["-C /w push origin HEAD:f", "merge --ff-only origin/f", "merge-base a b"])  // ["-C /w push origin HEAD:f"]
 */
function landingCalls(calls: string[]): string[] {
  return calls.filter(call => {
    const [command, ...rest] = call.replace(/^((-C|-c) \S+ |--\S+ )*/, "").split(" ");
    if (command === "merge" || command === "pull") return !rest.includes("--ff-only");
    return ["push", "commit", "commit-tree", "rebase", "cherry-pick", "am", "revert"].includes(command!);
  });
}

describe("a run with phases in parallel", () => {
  it("builds each phase in a worktree of its own, lands it, and removes the worktree and branch", async () => {
    const { h, prd, own, run, branches } = await parallelRun(["None", "None", "1 and 2"], [pullRequestSession()], { logGit: true, phaseSessions: {
      1: [parallelSession("src/one.txt")], 2: [parallelSession("src/two.txt")], 3: [parallelSession("src/three.txt")],
    } });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();

    // The first two start together, in either order.
    const calls = h.claudeCalls();
    calls.unshift(...calls.splice(0, 2).sort((a, b) => a.cwd.localeCompare(b.cwd)));
    expect(calls.map(call => call.cwd)).toEqual([own("1"), own("2"), own("3"), prd]);
    expect(calls[0]!.prompt).toContain(`on branch \`${branchOf("1")}\``);
    expect(calls[0]!.prompt).toContain("Other phases of this PRD are being built beside this one");
    expect(calls[0]!.prompt).not.toContain("not a parallel-session worktree");
    expect(calls[0]!.prompt).not.toMatch(/\b(?:works?|runs?) alone\b/i);
    // It may write in the PRD's folder too, where its last landing step acts.
    expect(calls[0]!.args[calls[0]!.args.indexOf("--add-dir") + 1]).toBe(join(own("1"), ".."));
    expect(calls[0]!.args).toContain(join(prd, ".."));
    // Phase 3 starts from a commit that holds the work of both phases it waits for.
    const cut = h.engine.record.phases["3"]!.repositories["acme-shop"]!.startCommit;
    expect(run(h.repository, "ls-tree", "-r", "--name-only", cut, "src")).toMatch(/src\/one\.txt[^]*src\/two\.txt/);
    expect(h.engine.record.phases["1"]).toMatchObject({ worksIn: "own_workspace", parallel: { branch: branchOf("1"), removedAt: expect.any(String) as string } });
    for (const phase of ["1", "2", "3"]) expect(existsSync(own(phase))).toBe(false);
    expect(branches()).toEqual(["develop", FEATURE]);
    // Every phase's work is in the one feature branch, on origin and in the PRD's worktree.
    const tip = run(h.origin, "rev-parse", FEATURE);
    expect(run(prd, "rev-parse", "HEAD")).toBe(tip);
    for (const file of ["one", "two", "three"]) expect(existsSync(join(prd, "src", `${file}.txt`))).toBe(true);
    // Each phase's session page has its own commits alone, and its steps end in Merge back (Kiln Follow Your Run UI AC-SESSION-01).
    for (const phase of ["1", "2", "3"]) {
      const found = (await h.engine.workRecord(phase))!;
      expect(found.steps.at(-1)!.name).toBe("Merge back");
      const files = found.repositories.flatMap(one => one.commits).map(commit => run(prd, "show", "--format=", "--name-only", commit.sha));
      expect(files.length, phase).toBeGreaterThan(0);
      for (const other of ["one", "two", "three"].filter((_, at) => String(at + 1) !== phase)) expect(files.join(" ")).not.toContain(`src/${other}.txt`);
    }
    // Kiln pushed, merged and rebased nothing for a phase (AC-MERGE-02), however its git call is shaped.
    expect(landingCalls(["-C /w push -q origin HEAD:f", "-c a=b -C /w rebase origin/f", "--no-pager commit -m x", "merge origin/f", "merge --ff-only origin/f", "merge-base a b", "-C /w status"]))
      .toEqual(["-C /w push -q origin HEAD:f", "-c a=b -C /w rebase origin/f", "--no-pager commit -m x", "merge origin/f"]);
    expect(h.kilnGitCalls().length).toBeGreaterThan(0);
    expect(landingCalls(h.kilnGitCalls())).toEqual([]);
    const snapshot = buildSnapshot(h.engine);
    expect(snapshot.phases.filter(row => row.state === "done").map(row => row.id)).toEqual(["1", "2", "3", "pr"]);
  });

  it("shows the phase's own worktree while it runs, and Merge back as its last step", async () => {
    const { h, own } = await parallelRun(["None"], []);
    const hold = join(h.sandbox.root, "hold");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [parallelSession("src/one.txt", { hold }), pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(`${hold}.here`));
    // The session can touch the file before Kiln has read the rebase from its output.
    await waitFor(() => buildSnapshot(h.engine).current?.steps.at(-1)?.state === "current");
    const current = buildSnapshot(h.engine).current!;
    expect(current.branch).toBe(branchOf("1"));
    expect(current.worktreePath).toContain("customer-returns-phase-1/acme-shop");
    expect(current.steps.at(-1)).toMatchObject({ name: "Merge back", state: "current" });
    expect(existsSync(own("1"))).toBe(true);
    writeFileSync(hold, "");
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
  });

  it("makes Merge back current at the session's first rebase after its commit, before any push (AC-MERGE-01)", async () => {
    const { h } = await parallelRun(["None"], []);
    const hold = join(h.sandbox.root, "hold");
    const session = { actions: [
      { skill: "enso-method:implement-from-requirements" },
      { write: { path: "src/one.txt", content: "one\n" } }, { close: true },
      { skill: "enso-method:test-hardening" },
      { commit: "feat: one" },
      // The merge back begins by bringing in the feature branch as it now stands; nothing is pushed yet.
      { bash: `git rebase -q ${FEATURE}` },
      { touch: `${hold}.here` }, { waitForFile: hold },
      { bash: `git push -q origin HEAD:${FEATURE}` },
      { result: "The phase is finished." }, { exit: 0 },
    ] };
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [session, pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(`${hold}.here`));
    // The session can touch the file before Kiln has read the rebase from its output.
    await waitFor(() => buildSnapshot(h.engine).current?.steps.at(-1)?.state === "current");
    expect(git(h.sandbox, h.origin, "branch", "--list", FEATURE).trim()).toBe("");
    const steps = buildSnapshot(h.engine).current!.steps;
    expect(steps.at(-1)).toMatchObject({ name: "Merge back", state: "current" });
    expect(steps.find(step => step.name === "Test & commit")!.state).toBe("finished");
    writeFileSync(hold, "");
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
  });

  it("shows Merge back as the last step before the phase's session exists, while its workspace is set up (AC-MERGE-01)", async () => {
    const { h } = await parallelRun(["None"], [parallelSession("src/one.txt"), pullRequestSession()]);
    // Phase 1's workspace setup is held, so the card is drawn before any session of the phase is launched.
    let setUp!: () => void;
    const held = new Promise<void>(go => { setUp = go; });
    const inside = h.engine as unknown as { readyPlace(key: string, known?: unknown): Promise<boolean> };
    const readyPlace = inside.readyPlace.bind(h.engine);
    let reached = false;
    inside.readyPlace = async (key, known) => { if (key === "1") { reached = true; await held; } return readyPlace(key, known); };
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => reached);
    const snapshot = buildSnapshot(h.engine), current = snapshot.current!;
    expect(current.phaseId).toBe("1");
    expect(h.engine.current!.session).toBeUndefined();
    // With no session yet there is none to pause, and either pause leaves the phase for later (Kiln Follow Your Run UI AC-SESSION-03, AC-PAUSE-01).
    expect(snapshot.work).toMatchObject([{ key: "1", state: "running", terminal: { kind: "later", line: STARTING } }]);
    expect(snapshot.pause.words).toMatchObject({
      now: { available: false, line: "Its session hasn’t started yet, so there is nothing to stop." },
      after: { line: "Starts nothing new, then waits. Phase 1 hasn’t started its session, so it starts once you resume." },
    });
    expect(h.claudeCalls()).toHaveLength(0);
    expect(current.steps.at(-1)!.name).toBe("Merge back");
    expect(current.steps.map(step => step.name)).not.toContain("Push");
    setUp();
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
  });

  it("stops a phase whose work hasn't landed, keeps its worktree, and finishes it on Resume", async () => {
    const { h, own } = await parallelRun(["None"], [
      parallelSession("src/one.txt", { land: false }),
      { actions: [LAND, { result: "Landed." }, { exit: 0 }] },
      pullRequestSession(),
    ], { logGit: true });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    const stop = buildSnapshot(h.engine).needsYou!;
    expect(stop.workspace).toEqual({ folder: expect.stringContaining("customer-returns-phase-1") as string, branch: branchOf("1") });
    expect(stop.checks!.filter(check => !check.passed).map(check => check.name)).toEqual(["Phase doc closed", "Merged back"]);
    expect(stop.checks![0]!.facts).toEqual([`No Closed line in phase-1-part.md on ${FEATURE} yet`]);
    expect(existsSync(join(own("1"), "src/one.txt"))).toBe(true);
    expect((await h.engine.resetPreview()).workspaces).toEqual([{ phaseId: "1", folder: expect.stringContaining("customer-returns-phase-1") as string, branch: branchOf("1") }]);
    expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
    await h.engine.settled();
    const calls = h.claudeCalls();
    expect(calls[0]!.prompt).toContain("Other phases of this PRD are being built beside this one");
    expect(calls[0]!.prompt).toContain("Work by the method's rules for working beside another session");
    expect(calls[0]!.prompt).toContain(`commit to \`${branchOf("1")}\`, land it on \`${FEATURE}\` on origin without forcing`);
    expect(calls[0]!.prompt).toContain(`and the PRD's worktree, \`${h.engine.worktreePath}\``);
    expect(calls[0]!.prompt).not.toContain("Work only in this worktree");
    expect(calls[0]!.prompt).not.toContain("not a parallel-session worktree");
    expect(calls[1]!.cwd).toBe(own("1"));
    expect(calls[1]!.prompt).toContain(`Other phases of this PRD are being built beside this one, so stay on \`${branchOf("1")}\` and land your work on \`${FEATURE}\` as the first message says. Everything in the first message still applies.`);
    expect(calls[1]!.prompt).not.toContain("Work only in this worktree");
    expect(calls[1]!.prompt).not.toContain("not a parallel-session worktree");
    expect(calls[1]!.prompt).not.toMatch(/\b(?:works?|runs?) alone\b/i);
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(existsSync(own("1"))).toBe(false);
    // The stop and the Resume landed nothing either: the phase's own session did (AC-MERGE-02).
    expect(landingCalls(h.kilnGitCalls())).toEqual([]);
  });

  it("marks such a phase complete without its work: the worktree stays, and the next phase starts", async () => {
    const { h, prd, own, run, branches } = await parallelRun(["None", "1"], [
      parallelSession("src/one.txt", { land: false }), parallelSession("src/two.txt"), pullRequestSession(),
    ], { logGit: true });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    // Nothing that depends on it starts while it is stopped.
    expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.record.phases["2"]).toBeUndefined();
    // While phase 2 works, phase 1's own folder is nobody else's, so its page gives its conversation (Kiln Follow Your Run UI AC-SESSION-03).
    const beside = new Set<string | undefined>();
    h.engine.onChange(() => { if (h.engine.forPhase("2", () => h.engine.current?.processRunning && h.engine.current.phaseKey === "2")) beside.add(buildSnapshot(h.engine).sessionTerminals?.["1"]?.kind); });
    await markComplete(h.engine);
    await h.engine.settled();
    expect([...beside]).toEqual(["reopens"]);
    expect(h.claudeCalls().map(call => call.cwd)).toEqual([own("1"), own("2"), prd]);
    expect(existsSync(join(own("1"), "src/one.txt"))).toBe(true);
    expect(branches()).toEqual(["develop", FEATURE, branchOf("1")]);
    expect(h.engine.record.phases["1"]!.repositories["acme-shop"]!.pushedSha).toBeUndefined();
    // What was waived is this phase's own branch, not the feature branch.
    expect(h.engine.record.phases["1"]!.repositories["acme-shop"]!.waivedHead).toBe(run(h.repository, "rev-parse", branchOf("1")));
    expect(run(h.origin, "ls-tree", "-r", "--name-only", FEATURE)).not.toContain("src/one.txt");
    // Marking it complete merged, committed and pushed nothing of its work (AC-MERGE-02).
    expect(landingCalls(h.kilnGitCalls())).toEqual([]);
  });

  it("says so when the worktree and branch have gone, and makes both again on Resume", async () => {
    const { h, own, run } = await parallelRun(["None"], [
      parallelSession("src/one.txt", { land: false }),
      { actions: [{ write: { path: "src/again.txt", content: "again\n" } }, { close: true }, { commit: "feat: again" }, LAND, { result: "Done." }, { exit: 0 }] },
      pullRequestSession(),
    ]);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    run(h.repository, "worktree", "remove", "--force", own("1"));
    run(h.repository, "branch", "-D", branchOf("1"));
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(buildSnapshot(h.engine).needsYou!.workspace).toMatchObject({ allGone: true, closedOnOrigin: false });
    // Going on is said to leave only what was merged back (Kiln Follow Your Run UI AC-WAIVE-02).
    const offer = h.engine.markCompleteOffer();
    expect(offer.offered && offer.sentence).toContain("Phase 1’s own folder and its branch are gone, so the final pull request has only what was merged back from them.");
    expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.claudeCalls()[1]!.cwd).toBe(own("1"));
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
  });

  it("runs a phase that needs the person in the PRD's worktree, with nothing of its own", async () => {
    const { h, prd, own } = await parallelRun(["None", "None"], [landingSession("src/one.txt"), parallelSession("src/two.txt"), pullRequestSession()], {
      files: { ...planOf(["None", "None"]), "phase-1-part.md": "# Phase 1: Part 1\n\n**Attended:** the person signs in\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone\n" },
    });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const calls = h.claudeCalls();
    expect(calls.map(call => call.cwd)).toEqual([prd, own("2"), prd]);
    expect(calls[0]!.prompt).not.toContain("being built beside");
    expect(h.engine.record.phases["1"]).toMatchObject({ worksIn: "prd_worktree", doneAt: expect.any(String) as string });
    expect(h.engine.record.phases["1"]!.parallel).toBeUndefined();
    expect(h.engine.record.completedAt).toBeDefined();
  });

  it("works in the PRD's worktree again after a change to One at a time", async () => {
    const { h, prd, own } = await parallelRun(["None", "1"], []);
    const hold = join(h.sandbox.root, "hold"); const second = join(h.sandbox.root, "second");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [parallelSession("src/one.txt", { hold }), { actions: [{ touch: `${second}.here` }, { waitForFile: second }, ...landingSession("src/two.txt").actions] }, pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(`${hold}.here`));
    expect(await h.engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    // The plan is still read from the feature branch, where a document only in the working files isn't.
    const stray = join(prd, "docs/prds/customer-returns/phase-3-stray.md");
    writeFileSync(stray, "# Phase 3: Stray\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone\n");
    writeFileSync(hold, "");
    await waitFor(() => existsSync(`${second}.here`));
    expect(buildSnapshot(h.engine).phases.filter(row => row.file).map(row => row.id)).toEqual(["1", "2"]);
    expect(existsSync(join(prd, "src/one.txt"))).toBe(true);
    rmSync(stray); writeFileSync(second, "");
    await h.engine.settled();
    const calls = h.claudeCalls();
    expect(calls.map(call => call.cwd)).toEqual([own("1"), prd, prd]);
    expect(calls[1]!.prompt).not.toContain("being built beside");
    expect(h.engine.record.completedAt).toBeDefined();
  });

  it.each(["between checks", "while a check is running"])("clears the run's stop at a change to One at a time made %s, when no phase has worked beside another", async when => {
    const attended = "# Phase 1: Part 1\n\n**Attended:** the person signs in\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone\n";
    const { h, prd, run } = await parallelRun(["None", "None"], [], { files: { ...planOf(["None", "None"]), "phase-1-part.md": attended } });
    const hold = join(h.sandbox.root, "hold");
    const first = landingSession("src/one.txt");
    first.actions.splice(-2, 0, { touch: `${hold}.here` }, { waitForFile: hold });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first, landingSession("src/two.txt"), pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(`${hold}.here`));
    expect(h.engine.pause()).toMatchObject({ ok: true });
    writeFileSync(hold, "");
    await h.engine.settled();
    // Each side gains a commit the other lacks.
    run(prd, "commit", "-q", "--allow-empty", "-m", "chore: theirs");
    run(prd, "push", "-q", "origin", FEATURE);
    run(prd, "reset", "-q", "--hard", "HEAD~1");
    run(prd, "commit", "-q", "--allow-empty", "-m", "chore: mine");
    expect(await h.engine.start()).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("run");
    const checks = h.engine as unknown as { checking: boolean };
    if (when === "while a check is running") checks.checking = true;
    expect(await h.engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    if (when === "while a check is running") {
      checks.checking = false;
      expect(h.engine.stoppedPhaseKey()).toBe("run");
      expect(await h.engine.checkAgain({})).toMatchObject({ ok: true });
    }
    await h.engine.settled();
    expect(h.engine.record.phases.run?.stop).toBeUndefined();
    expect(h.claudeCalls()[1]!.cwd).toBe(prd);
  });

  it("makes a phase ready where it was first put, whatever is chosen when its stop is checked again", async () => {
    const { h, own, branches } = await parallelRun(["None", "1"], [parallelSession("src/one.txt"), landingSession("src/two.txt"), pullRequestSession()]);
    // Something of this name that Kiln didn't make, holding a file.
    const leftover = join(own("1"), "..");
    mkdirSync(leftover, { recursive: true });
    writeFileSync(join(leftover, "notes.txt"), "mine\n");
    let whileSettingUp: ReturnType<typeof h.engine.phasesAtOnce> | undefined;
    const stopWatching = h.engine.onChange(() => {
      if (!whileSettingUp && h.engine.phasesInProgress().includes("1") && !h.engine.latestSession("1") && !h.engine.record.phases["1"]?.stop) {
        whileSettingUp = h.engine.phasesAtOnce();
      }
    });
    try {
      await h.engine.start({ refinementConfirmed: true });
      await waitFor(() => h.engine.stoppedPhaseKey() === "1");
    } finally { stopWatching(); }
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(failingFacts(h).join(" ")).toContain("customer-returns-phase-1");
    expect(h.claudeCalls()).toEqual([]);
    const estimates = buildSnapshot(h.engine).estimates!;
    for (const maximum of [2, 3] as const) {
      expect(whileSettingUp?.[maximum].groups).toEqual([["2"]]);
      expect(estimates[maximum].groups).toEqual([["2"]]);
    }
    expect(await h.engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(h.claudeCalls()).toEqual([]);
    expect(readFileSync(join(leftover, "notes.txt"), "utf8")).toBe("mine\n");
    rmSync(leftover, { recursive: true });
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "advance"))).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.claudeCalls()[0]!.cwd).toBe(own("1"));
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(branches()).toEqual(["develop", FEATURE]);
  });

  it("removes a worktree prepared for a phase that then starts in the PRD's worktree under One at a time", async () => {
    harness = await createHarness({ files: planOf(["None", "None"]), sessions: [] });
    const h = harness;
    const hold = join(h.sandbox.root, "hold");
    const first = landingSession("src/one.txt");
    first.actions.splice(-2, 0, { touch: `${hold}.here` }, { waitForFile: hold });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first, landingSession("src/two.txt"), pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(`${hold}.here`));
    // As the record and folder stand once a phase gave its place back before its first session.
    const prepared = join(h.sandbox.root, ".worktrees", "customer-returns-phase-2");
    git(h.sandbox, h.repository, "worktree", "add", "-q", "-b", branchOf("2"), join(prepared, "acme-shop"), FEATURE);
    const startCommit = git(h.sandbox, h.repository, "rev-parse", FEATURE).trim();
    h.engine.record.phases["2"] = { sessionIds: [], finishedByPerson: false, repositories: { "acme-shop": { startCommit, worktreePath: join(prepared, "acme-shop") } }, parallel: { workspaceFolder: prepared, branch: branchOf("2") } };
    writeFileSync(hold, "");
    await h.engine.settled();
    expect(h.claudeCalls()[1]!.cwd).toBe(h.engine.worktreePath);
    expect(existsSync(prepared)).toBe(false);
    expect(h.engine.record.phases["2"]!.parallel).toBeUndefined();
    expect(h.engine.record.completedAt).toBeDefined();
  });

  it("doesn't count a phase done while its Closed line is only on the local feature branch", async () => {
    const { h, prd, own, run } = await parallelRun(["None"], []);
    const doc = "docs/prds/customer-returns/phase-1-part.md";
    const wrongPlace = { bash: `cd "${prd}" && echo one > one.txt && sed -i.bak '1a\\
**Closed:** 2026-12-16
' ${doc} && rm ${doc}.bak && git add one.txt ${doc} && git commit -q -m "feat: one"` };
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [wrongPlace, { result: "Done." }, { exit: 0 }] }, pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(failingFacts(h)).toEqual([`Closed line in phase-1-part.md isn't in ${FEATURE} on origin yet`]);
    expect(existsSync(own("1"))).toBe(true);
    run(prd, "push", "-q", "origin", FEATURE);
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "advance"))).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.record.completedAt).toBeDefined();
  });

  it("stops the run, not a phase, when the PRD's worktree can't move forward, and carries on once it can", async () => {
    const { h, prd, own, branches } = await parallelRun(["None", "1"], []);
    const inTheWay = { bash: `mkdir -p "${prd}/src" && echo mine > "${prd}/src/one.txt"` };
    const first = parallelSession("src/one.txt");
    first.actions.splice(-2, 0, inTheWay);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first, parallelSession("src/two.txt"), pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    // Phase 1's work is on origin, so it is done whatever the PRD's worktree holds.
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(h.engine.stoppedPhaseKey()).toBe("run");
    expect(h.claudeCalls()).toHaveLength(1);
    const stop = buildSnapshot(h.engine).needsYou!;
    expect(stop.workspace).toBeUndefined();
    expect(stop.checks!.map(check => [check.name, check.passed])).toEqual([["Feature branch current", false]]);
    expect(stop.checks![0]!.facts.join(" ")).toContain("acme-shop");
    expect(readFileSync(join(prd, "src/one.txt"), "utf8")).toBe("mine\n");
    // The run's own card says so with no phase in progress too (Kiln Follow Your Run UI AC-STOP-03).
    const view = buildSnapshot(h.engine);
    expect(view.inProgress ?? []).toEqual([]);
    expect(view.runStops).toMatchObject([{ title: "The feature branch isn’t current", found: { missing: [{ name: "Feature branch current", facts: stop.checks![0]!.facts }] } }]);
    expect(view.runStopLine).toMatch(/^Nothing new starts until it’s up to date\./);
    expect(await h.engine.checkAgain({})).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("run");
    // Still behind after the person's own check, it can't be passed over (Kiln Follow Your Run UI AC-WAIVE-01).
    expect(h.engine.markCompleteOffer()).toEqual({ offered: false, reason: "Fix the feature branch, then Check again" });
    rmSync(join(prd, "src/one.txt"));
    expect(await h.engine.checkAgain({})).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.claudeCalls()[1]!.cwd).toBe(own("2"));
    expect(h.engine.record.completedAt).toBeDefined();
    expect(existsSync(own("1"))).toBe(false);
    expect(branches()).toEqual(["develop", FEATURE]);
  });

  it("stops a phase whose check finds the feature branch and origin apart, naming both tips, and finishes it once they agree", async () => {
    const { h, prd, run } = await parallelRun(["None"], []);
    const first = parallelSession("src/one.txt");
    first.actions.splice(-2, 0, { bash: `cd "${prd}" && echo mine > mine.txt && git add mine.txt && git commit -q -m "chore: mine"` });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first, pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    // A branch that isn't current stops the whole run, beside the phase that met it (Kiln Follow Your Run UI AC-STOP-03).
    expect(h.engine.record.phases["1"]!.stop).toBeDefined();
    expect(h.engine.stoppedPhaseKey()).toBe("run");
    const facts = h.engine.record.phases["1"]!.stop!.checks.filter(check => !check.passed).flatMap(check => check.facts).join(" ");
    for (const tip of [run(prd, "rev-parse", "HEAD"), run(h.origin, "rev-parse", FEATURE)]) expect(facts).toContain(tip.slice(0, 7));
    run(prd, "reset", "-q", "--hard", `origin/${FEATURE}`);
    expect(await h.engine.checkAgain({})).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "advance"))).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(h.engine.record.completedAt).toBeDefined();
  });

  it("counts a phase closed outside the run once its Closed line is on origin, and stops the run while it is only local", async () => {
    const { h, prd, run } = await parallelRun(["None", "1"], []);
    const doc = "docs/prds/customer-returns/phase-2-part.md";
    const outside = { bash: `cd "${prd}" && git merge -q --ff-only origin/${FEATURE} && sed -i.bak '1a\\
**Closed:** 2026-12-16
' ${doc} && rm ${doc}.bak && git add ${doc} && git commit -q -m "docs: close part 2"` };
    const first = parallelSession("src/one.txt");
    first.actions.splice(-2, 0, outside);
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first, pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(run(prd, "show", `HEAD:${doc}`)).toContain("**Closed:**");
    expect(h.engine.stoppedPhaseKey()).toBe("run");
    expect(buildSnapshot(h.engine).needsYou!.checks![0]!.facts.join(" ")).toContain("isn't on origin yet");
    run(prd, "push", "-q", "origin", FEATURE);
    // Files another tool left in the PRD's worktree hold it too, named (Kiln v1 AC-STOP-03).
    mkdirSync(join(prd, ".remotion"));
    for (const name of ["a.bin", "b.bin"]) writeFileSync(join(prd, ".remotion", name), name);
    await h.engine.checkAgain({});
    await h.engine.settled();
    expect(buildSnapshot(h.engine).needsYou!.checks![0]!.facts.join(" ")).toContain("2 new files in .remotion/, not committed");
    rmSync(join(prd, ".remotion"), { recursive: true });
    expect(await h.engine.checkAgain({})).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(h.engine.record.completedAt).toBeDefined();
    // Closed by hand while the run was on, it is done, never done before Kiln (Kiln Follow Your Run UI AC-PLAN-01, AC-JOURNEY-02).
    expect(h.engine.record.closedBefore).toEqual([]);
    const { plan, journey } = buildSnapshot(h.engine);
    expect(plan!.sections[1]!.rows.filter(row => row.kind === "phase").map(row => row.pill)).toEqual(["Done", "Done"]);
    expect(journey!.parts[1]!.words).toBe("Done");
  });

  it("removes, after a restart, the worktree of a phase that finished just before Kiln stopped", async () => {
    const { h, own, branches } = await parallelRun(["None", "1"], []);
    const hold = join(h.sandbox.root, "hold");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [parallelSession("src/one.txt", { hold })] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(`${hold}.here`));
    expect(h.engine.pause()).toMatchObject({ ok: true });
    writeFileSync(hold, "");
    await h.engine.settled();
    expect(h.engine.record.pause.activeSince).toBeDefined();
    expect(existsSync(own("1"))).toBe(false);
    // As the record and the folder stood between phase 1's done check and its removal.
    git(h.sandbox, h.repository, "worktree", "add", "-q", "-b", branchOf("1"), own("1"), FEATURE);
    delete h.engine.record.phases["1"]!.parallel!.removedAt;
    writePrdRecord(h.stateDirectory, h.engine.record);
    const again = h.reopenFromDisk();
    await again.continue();
    expect(existsSync(own("1"))).toBe(false);
    expect(branches()).toEqual(["develop", FEATURE]);
    expect(again.record.phases["1"]!.parallel!.removedAt).toBeDefined();
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("keeps a finished phase's worktree that git refuses to remove, and says why on its row", async () => {
    const { h, own } = await parallelRun(["None"], []);
    const hold = join(h.sandbox.root, "hold");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [parallelSession("src/one.txt", { hold }), pullRequestSession()] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(`${hold}.here`));
    git(h.sandbox, h.repository, "worktree", "lock", "--reason", "kept by the person", own("1"));
    writeFileSync(hold, "");
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(existsSync(own("1"))).toBe(true);
    const row = buildSnapshot(h.engine).phases.find(one => one.id === "1")!;
    expect(row.state).toBe("done");
    expect(row.workspaceKept).toMatchObject({ branch: branchOf("1"), reason: expect.stringMatching(/lock/) as string });
    // The run carries on past it.
    expect(h.engine.record.completedAt).toBeDefined();
  });

  it("judges development delivery from the phase's own worktree, counts a waived assessment as accepted, and refuses it a checkpoint", async () => {
    const { h, own } = await parallelRun(["None", "1"], [parallelSession("src/one.txt"), parallelSession("src/two.txt"), pullRequestSession()]);
    await h.engine.changeSettings({ developmentDeployments: { enabled: true, targets: [{ target: { repository: "github.com/acme/acme-shop", baseBranch: "develop" } }] } });
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.claudeCalls()[0]!.prompt).toContain("Record this phase's development-delivery assessment after the landing push succeeds");
    expect(failingFacts(h)).toEqual(["Phase 1 needs a current development-delivery assessment."]);
    expect(existsSync(own("1"))).toBe(true);
    const status = h.engine.deliveryStatus("1") as { executionId: string; revision: number; documentsDigest: string };
    const assess = (checkpoints: unknown[]) => h.engine.deliveryCommand("assessment", { executionId: status.executionId, revision: status.revision, phaseId: "1", documentsDigest: status.documentsDigest, required: false, criteria: ["AC-RET-01"], reason: "Nothing here needs development.", checkpoints }, "1");
    expect(await assess([{ id: "early" }])).toMatchObject({ ok: false, reason: expect.stringContaining("works in a workspace of its own") as string });
    expect(await assess([])).toMatchObject({ ok: true });
    // A check already under way waits for another phase's work on the delivery records, which a refusal would put back.
    const inner = h.engine as unknown as { inDeliveryTurn<T>(work: () => Promise<T>): Promise<T>; activeCheck?: string };
    const checked = h.engine.checkAgain(recoveryRequest(h.engine, "advance"));
    await waitFor(() => h.engine.forPhase("1", () => inner.activeCheck) !== undefined);
    let end!: () => void; const other = inner.inDeliveryTurn(() => new Promise<void>(resolve => { end = resolve; }));
    await new Promise(resolve => setTimeout(resolve, 1500));
    expect(h.engine.record.phases["1"]!.doneAt).toBeUndefined();
    end(); await other;
    expect(await checked).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(existsSync(own("1"))).toBe(false);
    // A waived assessment counts as accepted on the documents the phase built from.
    expect(failingFacts(h)).toEqual(["Phase 2 needs a current development-delivery assessment."]);
    await markComplete(h.engine);
    await h.engine.settled();
    expect(h.engine.record.developmentDelivery!.accepted).toContainEqual(expect.objectContaining({ phaseId: "2" }));
    expect(h.engine.record.phases["2"]!.stop).toBeUndefined();
    expect(h.claudeCalls().map(call => call.cwd).slice(0, 2)).toEqual([own("1"), own("2")]);
  });
});
