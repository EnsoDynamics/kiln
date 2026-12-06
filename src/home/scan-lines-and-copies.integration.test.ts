// The home screen's lines and the branch copies it and the start checks read (Kiln Requirements
// Stages AC-HOME-02 to 04, 10, 13; AC-BEGIN-03, 04, 08): a Kiln run's stage between and inside
// sessions, a round part-way through, the others a PRD changes each once, an intake record not on
// the shared branch, and a PRD only origin's copy of a branch holds. Real repositories and records.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newRequirements, type RequirementsState } from "../requirements/stages.js";
import { newPrdRecord } from "../state/new-record.js";
import { commitFiles, createBareOrigin, createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type RepositoryScan } from "./scan.js";
import type { Group } from "./place.js";
import { inspectSource, inspectStartedPrd } from "../requirements/source.js";
import { branchesHolding } from "../requirements/branches.js";
import type { PrdRecord } from "../state/records.js";

const of = (scan: RepositoryScan, ...groups: Group[]) => scan.items.filter(item => groups.includes(item.group));
let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

function record(repo: string, path: string, change: (one: PrdRecord) => void): SavedWork {
  const folder = path.split("/").at(-1)!;
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: folder, settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: folder, prdDirectoryFromRoot: path }, undefined) });
  change(one);
  return { root: "/state", directory: `/state/${path}`, record: one, canonical: path, observedAt: new Date().toISOString() };
}

const scanOf = (repo: string, works: SavedWork[]) => scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }) });
const at = "2026-11-27T01:00:00Z";
const requirements = (change: Partial<RequirementsState>): RequirementsState => ({ ...newRequirements(), ...change });

it("says the stage a Kiln run reached and what comes next between stages, while feedback or a review runs, while the standing is unknown, before its first session and after it (AC-TRACK-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  for (const name of ["between", "feedback", "finding", "paused", "answers", "early", "final", "again", "keyed", "stood", "later"]) commitFiles(sandbox, repo, `docs/prds/${name}`, { [`${name}-prd.md`]: `# PRD: ${name}\n` });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const finished = (id: string, skill: string, title: string) => ({ activityId: id, key: `${skill}#1`, task: "stage" as const, expected: { skill, title }, ran: [{ skill, title }], reaches: [], pushedSha: "c".repeat(40), startedAt: at });
  const refined = finished("r1", "autonomous-prd-refinement", "Refine the PRD");
  const designed = finished("t1", "autonomous-design-refinement", "Refine the design");
  const run = (name: string, state: RequirementsState) => record(repo, `docs/prds/${name}`, one => { one.startedAt = at; one.requirements = state; });
  const scan = await scanOf(repo, [
    run("between", requirements({ stages: [{ activityId: "a1", key: "prd-writing-standards#1", task: "stage", expected: { skill: "prd-writing-standards", title: "Write the PRD" }, ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], reaches: [], pushedSha: "b".repeat(40), startedAt: at }], standing: { milestones: [], next: { skill: "autonomous-prd-refinement", title: "Refine the PRD", kind: "requirements", reaches: [] }, at } })),
    run("feedback", requirements({ stages: [{ activityId: "a2", key: "feedback#1", task: "feedback", ran: [], reaches: [], startedAt: at }] })),
    run("finding", requirements({ standsAt: "PRD written, no technical design yet", standing: { unknown: true, at }, stages: [{ activityId: "a3", key: "kiln:next", task: "stage", ran: [], reaches: [], startedAt: at }] })),
    run("paused", requirements({ standsAt: "Technical design written, no phase plan" })),
    // Sessions with no title of their own say the stage reached (AC-HOME-04).
    run("answers", requirements({ stages: [refined, { activityId: "b2", key: "kiln:feedback#1", task: "feedback", ran: [], reaches: [], startedAt: at }], standing: { milestones: [{ name: "prd_refined", by: "this_session" }], next: { skill: "technical-design-writing-standards", title: "Write the technical design", kind: "requirements", reaches: [] }, at } })),
    run("early", requirements({ stages: [refined, { activityId: "c2", key: "kiln:early", task: "review", ran: [], reaches: [], startedAt: at }] })),
    run("final", requirements({ stages: [designed, { activityId: "d2", key: "stakeholder-review-package#2", task: "review", ran: [], reaches: [], startedAt: at }], standing: { milestones: [{ name: "requirements_finished", by: "this_session" }], next: { skill: "implement-from-requirements", title: "Build", kind: "build", reaches: [] }, at } })),
    // A Next stage session after a stage finished by hand at Needs you: not the first, and the stage before it is the one reached.
    run("again", requirements({ standing: { unknown: true, at }, stages: [refined, { activityId: "e2", key: "kiln:next", task: "stage", ran: [], reaches: [], pushedSha: "e".repeat(40), startedAt: at }, { activityId: "e3", key: "kiln:next#2", task: "stage", ran: [], reaches: [], startedAt: at }] })),
    // The final review by Kiln's own key, before any milestone says so; a feedback session before any stage finished; later untitled sessions.
    run("keyed", requirements({ stages: [designed, { activityId: "f2", key: "kiln:final", task: "review", ran: [], reaches: [], startedAt: at }] })),
    run("stood", requirements({ standsAt: "PRD written, no technical design yet", stages: [{ activityId: "g1", key: "kiln:feedback#1", task: "feedback", ran: [], reaches: [], startedAt: at }] })),
    run("later", requirements({ standing: { unknown: true, at }, stages: [{ activityId: "h1", key: "kiln:next", task: "stage", ran: [], reaches: [], pushedSha: "h".repeat(40), startedAt: at }, { activityId: "h2", key: "kiln:next#2", task: "stage", ran: [], reaches: [], startedAt: at }] })),
  ]);
  const line = (name: string) => of(scan, "needsYou", "workingNow", "idle").find(item => item.path === `docs/prds/${name}`)?.sentence;
  // The last stage finished, in the title its session reported, then what comes next; where Kiln can't tell, the documents that exist and that Kiln continues from there.
  expect(line("keyed")).toBe("Refine the design. Next: final stakeholder review.");
  expect(line("stood")).toBe("PRD written, no technical design yet. Next: applying your feedback.");
  expect(line("later")).toBe("PRD written, no technical design yet. Kiln continues from there.");
  expect(line("between")).toBe("Write the PRD. Next: refine the PRD.");
  expect(line("feedback")).toBe("PRD written, no technical design yet. Next: applying your feedback.");
  expect(line("finding")).toBe("PRD written, no technical design yet. Kiln continues from there.");
  expect(line("paused")).toBe("Technical design written, no phase plan. Kiln continues from there.");
  expect(line("answers")).toBe("Refine the PRD. Next: applying your feedback.");
  expect(line("early")).toBe("Refine the PRD. Next: early stakeholder review.");
  expect(line("final")).toBe("Refine the design. Next: final stakeholder review.");
  expect(line("again")).toBe("Refine the PRD. Kiln continues from there.");
});

it("names the refinement or feedback round part-way through, and says its uncommitted work must finish first (AC-HOME-04, AC-BEGIN-04)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "docs/prds/designing", { "designing-prd.md": "# PRD: Designing\n", "designing-technical-design.md": "# TD\n", "designing-design-refinement-state.md": "checkpoint 1\n" });
  commitFiles(sandbox, repo, "docs/prds/answers", { "answers-prd.md": "# PRD: Answers\n", "answers-pending-feedback-changes.md": "1. Rename\n" });
  commitFiles(sandbox, repo, "docs/prds/refining", { "refining-prd.md": "# PRD: Refining\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // The PRD refinement's state file is never committed while it runs: `kiln run` refuses the start.
  writeFileSync(join(repo, "docs/prds/refining/refining-prd-refinement-state.md"), "round 2\n");
  const scan = await scanOf(repo, []);
  const line = (title: string) => of(scan, "needsYou", "workingNow", "idle").find(item => item.title === title)?.sentence;
  expect(line("Designing")).toBe("Technical design written, no phase plan, with the design refinement part-way through. Kiln continues from there.");
  expect(line("Answers")).toBe("PRD written, no technical design yet, with stakeholder feedback part-way through being applied. Kiln continues from there, with the early review once the PRD is refined.");
  expect(line("Refining")).toBe("PRD written, no technical design yet, with the PRD refinement part-way through. Its work isn't committed: finish that round or stop it, and Kiln continues from there.");
});

it("names only the other repositories a PRD changes, each once, however its phases write them (AC-HOME-10)", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "shop");
  const repo = createRepository(sandbox, "shop", origin.url);
  const phase = (repositories: string) => `# Phase 1: One\n\n**Repositories:** ${repositories}\n\n## Acceptance criteria covered\nAC-1\n`;
  commitFiles(sandbox, repo, "docs/prds/by-hand", { "by-hand-prd.md": "# PRD: By hand\n", "phase-1-one.md": phase("Acme/Shop, acme/warehouse"), "phase-2-two.md": phase("Acme/Warehouse").replace("Phase 1", "Phase 2") });
  commitFiles(sandbox, repo, "docs/prds/started", { "started-prd.md": "# PRD: Started\n", "phase-1-one.md": phase("acme/shop, acme/warehouse, billing") });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const started = record(repo, "docs/prds/started", one => {
    one.startedAt = at;
    one.plan = [{ id: "1", title: "One" }] as NonNullable<PrdRecord["plan"]>;
    one.repositories.push({ name: "warehouse", kind: "named", mainCheckoutPath: join(sandbox!.root, "warehouse"), github: "acme/warehouse", baseBranch: "develop", worktreePath: join(sandbox!.root, "wt", "warehouse") } as PrdRecord["repositories"][number]);
  });
  const scan = await scanOf(repo, [started]);
  const changes = (path: string) => of(scan, "needsYou", "workingNow", "idle").find(item => item.path === path)?.alsoChanges;
  expect(changes("docs/prds/by-hand")).toEqual(["acme/warehouse"]);
  expect(changes("docs/prds/started")).toEqual(["warehouse", "billing"]);

  // With no shared branch known, the line, now under Idle, still names the others.
  const lone = createRepository(sandbox, "lone", createGithubOrigin(sandbox, "acme", "lone").url);
  commitFiles(sandbox, lone, "docs/prds/far", { "far-prd.md": "# PRD: Far\n", "phase-1-one.md": phase("acme/lone, billing") });
  const loneScan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "lone", path: lone }, works: [], probe: async () => ({ state: "not_running" }) });
  expect(of(loneScan, "idle").find(item => item.title === "Far")?.alsoChanges).toEqual(["billing"]);
});

it("judges an intake record on the shared branch's copy, naming the commit or bring-up-to-date step on the home screen and in kiln run (AC-HOME-02, 03, 13; AC-BEGIN-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  for (const name of ["calls", "visits", "talks"]) {
    commitFiles(sandbox, repo, `source-material/${name}`, { [`${name}-brief.md`]: `# Brief: ${name}\n` });
    commitFiles(sandbox, repo, `source-material/${name}/received`, { "notes.txt": "notes\n" });
  }
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Talks' record is committed only on origin's develop.
  commitFiles(sandbox, repo, "source-material/talks", { "talks-requirements-intake.md": "# Requirements intake: Talks\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~1");
  git(sandbox, repo, "fetch", "-q", "origin");
  // Visits' record only on another branch; Calls' record written in the checkout, not committed.
  git(sandbox, repo, "switch", "-q", "-c", "intake-work");
  commitFiles(sandbox, repo, "source-material/visits", { "visits-requirements-intake.md": "# Requirements intake: Visits\n" });
  git(sandbox, repo, "switch", "-q", "develop");
  writeFileSync(join(repo, "source-material/calls/calls-requirements-intake.md"), "# Requirements intake: Calls\n");

  const scan = await scanOf(repo, []);
  expect(of(scan, "ready")).toEqual([]);
  expect(Object.fromEntries(of(scan, "notReady").map(item => [item.path, item.sentence]))).toEqual({
    "source-material/calls": "Its intake record isn't committed on develop. Commit source-material/calls/calls-requirements-intake.md there and it moves up.",
    "source-material/visits": "Its intake record isn't committed on develop, only on intake-work. Commit source-material/visits/visits-requirements-intake.md there and it moves up.",
    "source-material/talks": "Its intake record is committed on origin's develop only. Bring your local develop up to date and it moves up.",
  });
  const problem = async (path: string) => { const read = await inspectSource({ git: "git", env: sandbox!.env }, repo, path); return "problem" in read ? read.problem : undefined; };
  expect(await problem("source-material/calls")).toBe("source-material/calls/calls-requirements-intake.md isn't committed on develop. Commit it on develop.");
  expect(await problem("source-material/visits")).toBe("source-material/visits/visits-requirements-intake.md isn't committed on develop, only on intake-work. Commit it on develop.");
  expect(await problem("source-material/talks")).toBe("source-material/talks/talks-requirements-intake.md is committed only on origin's develop. Bring the local shared branch develop up to date.");
});

it("lists and opens a PRD from origin's copy of a branch when the local copy is stale (AC-HOME-13, AC-HOME-04, AC-BEGIN-08)", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "shop");
  const repo = createRepository(sandbox, "shop", origin.url);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Pushed from another computer: origin's prd/returns holds the PRD, the local prd/returns is still at develop.
  git(sandbox, repo, "switch", "-q", "-c", "prd/returns");
  commitFiles(sandbox, repo, "docs/prds/returns", { "returns-prd.md": "# PRD: Returns\n" });
  git(sandbox, repo, "push", "-q", "-u", "origin", "prd/returns");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "branch", "-q", "-f", "prd/returns", "develop");
  const remoteTip = git(sandbox, repo, "rev-parse", "refs/remotes/origin/prd/returns").trim();

  const scan = await scanOf(repo, []);
  expect(of(scan, "needsYou", "workingNow", "idle").find(item => item.path === "docs/prds/returns")).toMatchObject({ title: "Returns", branch: { name: "prd/returns", marks: ["not_merged", "origin_only"] }, startBranch: "prd/returns" });
  const context = { git: "git", env: sandbox.env };
  expect(await branchesHolding(context, repo, "docs/prds/returns", "develop")).toMatchObject([{ name: "prd/returns", ref: "refs/remotes/origin/prd/returns", tip: remoteTip }]);
  const opened = await inspectStartedPrd(context, repo, repo, "docs/prds/returns");
  expect(opened).toMatchObject({ origin: { kind: "prd", title: "Returns", commit: remoteTip }, branch: { name: "prd/returns" } });
});

it("names the commit step for an intake record written only in another worktree, on the home screen and in kiln run alike (AC-HOME-03, AC-BEGIN-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "source-material/calls", { "calls-brief.md": "# Brief: Calls\n" });
  commitFiles(sandbox, repo, "source-material/calls/received", { "notes.txt": "notes\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const other = join(sandbox.root, "shop-intake");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "intake", other);
  const record = "source-material/calls/calls-requirements-intake.md";
  writeFileSync(join(other, record), "# Requirements intake: Calls\n");
  const scan = await scanOf(repo, []);
  expect(of(scan, "notReady").find(item => item.path === "source-material/calls")?.sentence).toBe(`Its intake record isn't committed on develop. Commit ${record} there and it moves up.`);
  const read = await inspectSource({ git: "git", env: sandbox.env }, repo, "source-material/calls");
  expect(read).toEqual({ problem: `${record} isn't committed on develop. Commit it on develop.` });
});

it("names the round whose work isn't committed when another round's file is committed beside it (AC-HOME-04)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commitFiles(sandbox, repo, "docs/prds/both", { "both-prd.md": "# PRD: Both\n", "both-design-refinement-state.md": "checkpoint 1\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  writeFileSync(join(repo, "docs/prds/both/both-pending-feedback-changes.md"), "1. Rename\n");
  const scan = await scanOf(repo, []);
  expect(of(scan, "needsYou", "workingNow", "idle").find(item => item.title === "Both")?.sentence).toBe("PRD written, no technical design yet, with stakeholder feedback part-way through being applied. Its work isn't committed: finish that round or stop it, and Kiln continues from there.");
});

it("names bringing the local shared branch up to date when only origin's copy holds a planned PRD's contracts file, on the home screen and in kiln run (AC-HOME-03, AC-BEGIN-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const table = (name: string) => `# ${name} Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Leads](c.md#leads) | None | planned |\n`;
  // Teams' list is on the local develop; its contracts file only on origin's. Pairs' contracts file is committed nowhere.
  commitFiles(sandbox, repo, "docs/initiatives/teams", { "teams-initiative-prds.md": table("Teams") });
  commitFiles(sandbox, repo, "docs/initiatives/pairs", { "pairs-initiative-prds.md": table("Pairs") });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  commitFiles(sandbox, repo, "docs/initiatives/teams", { "c.md": "## Leads\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~1");
  git(sandbox, repo, "fetch", "-q", "origin");

  const scan = await scanOf(repo, []);
  expect(of(scan, "ready")).toEqual([]);
  expect(Object.fromEntries(of(scan, "notReady").map(item => [item.path, item.sentence]))).toEqual({
    "docs/initiatives/teams/leads": "Committed on origin's develop only. Bring your local develop up to date and it moves up.",
    "docs/initiatives/pairs": "Commit the planned PRD contracts file docs/initiatives/pairs/c.md on the shared branch. Its planned PRDs appear once it is.",
  });
  const problem = async (path: string) => { const read = await inspectSource({ git: "git", env: sandbox!.env }, repo, path); return "problem" in read ? read.problem : undefined; };
  expect(await problem("docs/initiatives/teams/leads")).toBe("docs/initiatives/teams/c.md is committed only on origin's develop. Bring the local shared branch develop up to date.");
  expect(await problem("docs/initiatives/pairs/leads")).toBe("Commit the planned PRD contracts file docs/initiatives/pairs/c.md on the shared branch.");
  // Once brought up to date, the planned PRD is ready.
  git(sandbox, repo, "merge", "-q", "--ff-only", "origin/develop");
  expect(of(await scanOf(repo, []), "ready").map(item => item.path)).toEqual(["docs/initiatives/teams/leads"]);
});

it("puts both stopped stakeholder reviews and a stopped phase under Needs you after their controllers exit, each saying what it waits for, and merged work under Finished whatever stop its record kept (AC-GROUP-01, AC-GROUP-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const works = ["ordinary", "early", "final", "phase", "building", "drafting", "pushing", "merged"].map(name => {
    const dir = `docs/prds/${name}`;
    // The building PRD has one leaf closed, so its Build step is current.
    commitFiles(sandbox!, repo, dir, { [`${name}-prd.md`]: `# PRD: ${name}`, ...(name === "building" ? { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n", "phase-2-two.md": "# Phase 2: Two\n" } : {}), ...(name === "merged" ? { "phase-1-one.md": "# Phase 1: One\n\n**Closed:** 2026-11-01\n" } : {}) });
    return record(repo, dir, one => {
      one.startedAt = at;
      if (name === "early" || name === "final") {
        one.requirements = requirements({ phase: `${name}_review`, review: { kind: name, readySince: at, file: dir + "/review.html", commit: "c".repeat(40) } });
      } else if (name === "phase" || name === "merged") {
        // The merged PRD's run, no longer running, kept a stop from before its work was merged by hand.
        one.phases["1"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at, checkedAt: at, checks: [] } };
      } else if (name === "building") {
        one.plan = [{ id: "1", title: "One" }, { id: "2", title: "Two" }] as NonNullable<PrdRecord["plan"]>;
        one.phases["2"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at, checkedAt: at, checks: [{ name: "Pushed", passed: false }, { name: "Tests", passed: true }] } } as unknown as PrdRecord["phases"][string];
      } else if (name === "drafting" || name === "pushing") {
        // A requirements stage stopped: the line names it by the title its session ran.
        one.requirements = requirements({ stages: [{ activityId: "d1", key: "kiln:next", task: "stage", expected: { skill: "x", title: "Write the PRD" }, ran: [{ skill: "prd-writing-standards", title: "Draft PRD" }], reaches: [], startedAt: at }] as unknown as RequirementsState["stages"] });
        one.phases["req-d1"] = { sessionIds: [], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at, checkedAt: at, checks: [{ name: "Pushed", passed: false }], ...(name === "pushing" ? { ownStep: { step: "push", detail: "rejected" } } : {}) } } as unknown as PrdRecord["phases"][string];
      }
    });
  });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const scan = await scanOf(repo, works);
  // Not today, so the time carries its date.
  const time = new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const needsYou = of(scan, "needsYou");
  expect(needsYou.map(item => item.title).sort()).toEqual(["building", "drafting", "early", "final", "phase", "pushing"]);
  expect(needsYou.find(item => item.title === "drafting")).toMatchObject({ state: { kind: "needs_you", words: "Needs you" }, sentence: "Draft PRD stopped. Kiln couldn't confirm: Pushed." });
  expect(needsYou.find(item => item.title === "pushing")).toMatchObject({ state: { kind: "needs_you" }, sentence: "Draft PRD is committed. Kiln couldn't push the feature branch." });
  // During the build the sentence names the phase, the count, and the checks that failed.
  expect(needsYou.find(item => item.title === "building")).toMatchObject({ state: { kind: "needs_you" }, sentence: "Build stopped in phase 2, with 1 of 2 phases built. Kiln couldn't confirm: Pushed." });
  expect(needsYou.find(item => item.title === "early")).toMatchObject({ state: { kind: "review", words: "Waiting for your review" }, sentence: `The early stakeholder review has been ready since ${time}.` });
  expect(needsYou.find(item => item.title === "final")).toMatchObject({ state: { kind: "review" }, sentence: `The final stakeholder review has been ready since ${time}.` });
  expect(needsYou.find(item => item.title === "phase")).toMatchObject({ state: { kind: "needs_you", words: "Needs you" }, sentence: "Phase 1 stopped." });
  expect(of(scan, "idle").map(item => item.title)).toEqual(["ordinary"]);
  expect(of(scan, "finished").map(item => item.title)).toEqual(["merged"]);
});

it("fills the steps from the record's accepted milestones and requirements phase as well as the documents, never from a stage Kiln didn't accept (AC-TRACK-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const stage = (milestones: string[], pushed = true, by = "this_session") => ({ activityId: milestones.join("-") || "s", key: "kiln:next", task: "stage", expected: { skill: "x", title: "A stage" }, ran: [], reaches: [], startedAt: "2026-11-27T00:00:00Z",
    ...(pushed ? { pushedSha: "d".repeat(40) } : {}), report: { kilnReport: 1, finished: true, ran: [], milestones: milestones.map(name => ({ name, by })) } });
  const cases: Record<string, { files?: Record<string, string>; change: (one: PrdRecord) => void }> = {
    // The early review is due once the PRD is refined, so the PRD step stays current until the person leaves it.
    due: { change: one => { one.requirements = requirements({ stages: [stage(["prd_refined"])] as unknown as RequirementsState["stages"] }); } },
    held: { change: one => { one.requirements = requirements({ earlyReviewHeld: true, stages: [stage(["prd_refined"])] as unknown as RequirementsState["stages"] }); } },
    unaccepted: { change: one => { one.requirements = requirements({ earlyReviewHeld: true, stages: [stage(["prd_refined"], false)] as unknown as RequirementsState["stages"] }); } },
    designed: { change: one => { one.requirements = requirements({ earlyReviewHeld: true, stages: [stage(["prd_refined", "design_ready"])] as unknown as RequirementsState["stages"] }); } },
    // A milestone reached outside Kiln counts once a Kiln session has found it reached.
    found: { change: one => { one.requirements = requirements({ earlyReviewHeld: true, stages: [stage(["prd_refined"], true, "earlier")] as unknown as RequirementsState["stages"] }); } },
    // A technical design is the PRD step finished, with no milestone recorded.
    drafted: { files: { "drafted-technical-design.md": "# Technical design: drafted\n" }, change: () => undefined },
    // A phase plan with the final review waiting: Design finished, Plan the step the work is on.
    reviewing: { files: { "phase-1-one.md": "# Phase 1: One\n" }, change: one => { one.requirements = requirements({ phase: "final_review" }); } },
    // The requirements finished, with the final review waiting: Plan stays the step the work is on.
    finishing: { files: { "phase-1-one.md": "# Phase 1: One\n" }, change: one => { one.requirements = requirements({ phase: "final_review", earlyReviewHeld: true, stages: [stage(["prd_refined", "design_ready", "requirements_finished"])] as unknown as RequirementsState["stages"] }); } },
    // Start the build closes the requirements; a phase started is the Plan step done too.
    closed: { files: { "phase-1-one.md": "# Phase 1: One\n" }, change: one => { one.requirements = requirements({ phase: "closed" }); } },
    started: { files: { "phase-1-one.md": "# Phase 1: One\n" }, change: one => { one.phases["1"] = { sessionIds: ["s1"], finishedByPerson: false, repositories: {} } as unknown as PrdRecord["phases"][string]; } },
  };
  const works = Object.entries(cases).map(([name, { files, change }]) => {
    const dir = `docs/prds/${name}`;
    commitFiles(sandbox!, repo, dir, { [`${name}-prd.md`]: `# PRD: ${name}`, ...files });
    return record(repo, dir, one => { one.startedAt = "2026-11-27T00:00:00Z"; change(one); });
  });
  // Refined by hand, with no record: the documents can't show the refinement, so the PRD step stays current.
  commitFiles(sandbox, repo, "docs/prds/by-hand", { "by-hand-prd.md": "# PRD: by-hand\n\nRefined by hand.\n" });
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const scan = await scanOf(repo, works);
  const steps = (title: string) => scan.items.find(item => item.title === title)!.steps;
  expect(steps("found")).toEqual({ source: "done", prd: "done", design: "current", plan: "empty", build: "empty" });
  expect(steps("drafted")).toEqual({ source: "done", prd: "done", design: "current", plan: "empty", build: "empty" });
  expect(steps("reviewing")).toEqual({ source: "done", prd: "done", design: "done", plan: "current", build: "empty" });
  expect(steps("finishing")).toEqual({ source: "done", prd: "done", design: "done", plan: "current", build: "empty" });
  expect(steps("by-hand")).toEqual({ source: "done", prd: "current", design: "empty", plan: "empty", build: "empty" });
  expect(steps("due")).toEqual({ source: "done", prd: "current", design: "empty", plan: "empty", build: "empty" });
  expect(steps("held")).toEqual({ source: "done", prd: "done", design: "current", plan: "empty", build: "empty" });
  expect(steps("unaccepted")).toEqual({ source: "done", prd: "current", design: "empty", plan: "empty", build: "empty" });
  expect(steps("designed")).toEqual({ source: "done", prd: "done", design: "done", plan: "current", build: "empty" });
  expect(steps("closed")).toEqual({ source: "done", prd: "done", design: "done", plan: "done", build: "current" });
  expect(steps("started")).toEqual({ source: "done", prd: "done", design: "done", plan: "done", build: "current" });
  expect(scan.items.find(item => item.title === "started")).toMatchObject({ built: { done: 0, of: 1 }, sentence: "0 of 1 phase built. Next: phase 1." });
});
