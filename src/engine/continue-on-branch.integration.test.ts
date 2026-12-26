// Continuing a finished PRD on the branch that holds its later work (Kiln Pick Up Work Built by Hand
// AC-PICKUP-01, 02, 03, 06 and AC-HAND-01): the plan check, the press, setup and the run itself,
// through the real engine and Git, with the stand-in claude and gh. No paid model calls.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import type { LocalServer } from "../server/local-server.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, landingSession, pullRequestSession, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { createGithubOrigin, createRepository, git } from "../test-support/git-repositories.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { stopWaitingFor } from "../test-support/held-instruction.js";
import { instruct } from "../test-support/launch-failures.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { writePrdRecord } from "../state/records.js";
import { observePlan, readBaseline, retainBaseline } from "./plan-reconciliation.js";
import { recordedPlan } from "./plan-reading.js";
import { runWords } from "./run-words.js";
import { BRANCH_BY_START_FROM } from "./setting-rows.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined; let browser: HeadlessChrome | undefined;
afterEach(async () => { await browser?.close(); browser = undefined; await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); h = undefined; });

const DIRECTORY = "docs/prds/returns";
const OWN = "feature/returns";
const LATER = "feature/return-labels";
const DELIVERY = "docs(returns): delivery audit complete (whole PRD), every criterion implemented";
const phase = (id: number, title: string, closed: boolean) => `# Phase ${id}: ${title}\n\n${closed ? "**Closed:** 2026-12-01\n\n" : ""}## Acceptance criteria covered\nAC-RETURNS-01\n\n## Phase dependencies\n${id === 1 ? "None" : id - 1}.\n`;
const files = {
  "returns-prd.md": "# PRD: Returns\n\n## Acceptance Criteria\n- [ ] **AC-RETURNS-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": phase(1, "Return value", false),
};
const audit = { actions: [{ auditReport: {} }, { result: "Audit ended." }, { exit: 0 }] };

interface Finished { h: Harness; run: (...args: string[]) => string; write: (file: string, text: string) => void; merged: string; built: string }

/** A run that built Phase 1 and delivered it by a squash merge, its branch deleted, as a person finds it later. */
async function finishedRun(sessions: ScenarioSession[]): Promise<Finished> {
  const current = h = await createHarness({ folder: "returns", files, sessions, auditCycles: true });
  const run = (...args: string[]) => git(current.sandbox, current.repository, ...args).trim();
  const write = (file: string, text: string) => writeFileSync(join(current.repository, file), text);
  current.useGithubOrigin();
  write(".gitignore", ".proof/\n"); run("add", "--", ".gitignore"); run("commit", "-qm", "chore: ignore transient requests"); run("push", "-q", "origin", "develop");
  const start = run("rev-parse", "HEAD");
  run("switch", "-qc", OWN);
  write(`${DIRECTORY}/phase-1-value.md`, phase(1, "Return value", true)); write("value.mjs", "export const value = () => 42;\n");
  run("add", "-A"); run("commit", "-qm", "feat(returns): return the value");
  const built = run("rev-parse", "HEAD");
  const source = observePlan(current.repository, DIRECTORY);
  run("switch", "-q", "develop"); run("merge", "-q", "--squash", OWN); run("commit", "-qm", "feat(returns): return the value (#12)"); run("push", "-q", "origin", "develop");
  const merged = run("rev-parse", "HEAD");
  run("branch", "-qD", OWN);
  const { record } = current.engine;
  const done = { sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: start, pushedSha: built } } };
  record.settings.featureBranch = OWN;
  record.repositories = [{ name: "acme-shop", kind: "prd", mainCheckoutPath: current.repository, github: "acme/acme-shop", baseBranch: "develop", worktreePath: join(current.sandbox.root, "removed-returns"), baseCommit: start, setupCompletedAt: "2026-12-01T10:00:00Z" }];
  record.startedAt = record.setupCompletedAt = "2026-12-01T10:00:00Z"; record.completedAt = "2026-12-01T12:00:00Z";
  record.plan = recordedPlan(source.plan);
  record.phases["1"] = { ...done, doneAt: "2026-12-01T11:00:00Z" }; record.phases.pr = { ...done, doneAt: "2026-12-01T12:00:00Z" };
  record.planReconciliation = { baselineId: retainBaseline(current.stateDirectory, { formatVersion: 1, normalizerVersion: 1, prdDirectory: DIRECTORY, active: source, sources: [], completions: {} }).id };
  record.pullRequests = [{ repository: "acme-shop", number: 12, title: "Returns", url: "https://github.com/acme/acme-shop/pull/12", head: OWN, base: "develop", commits: 1, additions: 2, deletions: 0 }];
  current.setPullRequestViews({ "acme/acme-shop#12": recordedPullRequest("merged", { number: 12, base: "develop", url: "https://github.com/acme/acme-shop/pull/12", head: built, mergeCommit: merged }) });
  writePrdRecord(current.stateDirectory, record);
  const hosted = await startFixtureController({ engine: current.engine, folderName: "returns", featureName: "Returns", token: record.token });
  server = hosted.server; release = hosted.release;
  return { h: current, run, write, merged, built };
}

/** Phase 2 built and closed by hand on a branch cut from develop, then a delivery audit, with nothing pushed. */
function laterWork({ run, write }: Finished, options: { closed?: boolean; audited?: boolean } = {}): string {
  run("switch", "-qc", LATER);
  write(`${DIRECTORY}/phase-2-labels.md`, phase(2, "Return labels", options.closed !== false)); write("labels.mjs", "export const label = () => 'RET';\n");
  run("add", "-A"); run("commit", "-qm", "feat(returns): print return labels");
  if (options.audited) run("commit", "-q", "--allow-empty", "-m", DELIVERY);
  const tip = run("rev-parse", "HEAD");
  run("switch", "-q", "develop");
  return tip;
}

const press = (current: Harness, proposalId = current.engine.record.completedPlanCheck!.result!.proposal!.id, commandId = `press-${Math.random().toString(36).slice(2)}`) =>
  current.engine.continuationCommand("accept", { proposalId, commandId, executionId: current.engine.record.executionId!, statusToken: current.engine.controlView().token });
const auditPrompts = (current: Harness) => current.claudeCalls().map(call => /^Run (Delivery|Test) audit/.exec(call.prompt)?.[1]).filter(Boolean);

// Catches later work on an unmerged branch still reading as no new phases, the branch's own worktree or commits being replaced, develop being written to, and an audit run by hand being run again.
it("continues on the branch that holds later work, in its worktree, counting the delivery audit run by hand", { timeout: 120_000 }, async () => {
  const finished = await finishedRun([pullRequestSession(31)]);
  const { h: current, run, write, merged } = finished;
  const tip = laterWork(finished, { audited: true });
  const worktree = join(current.sandbox.root, "by-hand", "return-labels"); mkdirSync(join(current.sandbox.root, "by-hand"));
  run("worktree", "add", "-q", worktree, LATER);
  writeFileSync(join(worktree, "notes.txt"), "mine\n"); mkdirSync(join(worktree, ".proof")); writeFileSync(join(worktree, ".proof", "keep.txt"), "mine\n");
  writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession(31)], auditSessions: [audit, audit] }));
  // A phase planned on this machine's develop and not pushed, which needs the branch's Phase 2: it doesn't hide the branch, and continuing there never pushes it (AC-PICKUP-02).
  write(`${DIRECTORY}/phase-3-emails.md`, phase(3, "Return emails", false)); run("add", "--", DIRECTORY); run("commit", "-qm", "docs(returns): plan return emails");
  const localPlan = run("rev-parse", "develop");

  const check = await current.engine.checkCompletedPlan();
  expect(check.errors).toEqual([]);
  expect(check.result!.problems).toEqual([]);
  expect(check).toMatchObject({ status: "available", result: {
    source: { kind: "branch", branch: LATER, revision: tip }, added: [],
    addedSinceRun: [{ id: "2", closedOn: LATER }], countedByHand: [{ kind: "delivery_audit", subject: DELIVERY }],
    continueLabel: { kind: "step", step: "test_audit" },
    startFrom: { selected: { branch: LATER }, choices: [{ branch: LATER, available: true, aheadOfOrigin: 2, uncommittedCount: 1, prdUncommitted: [] }] },
  } });
  // What the offer goes on with follows the audit limits, each saved by itself on the Settings tab (Kiln Follow Your Run UI AC-SETTINGS-01).
  const goesOn = () => current.engine.record.completedPlanCheck!.result!.continueLabel;
  expect(await current.engine.changeSettings({}, { testLimit: 0 })).toEqual({ ok: true });
  expect(goesOn()).toEqual({ kind: "step", step: "pull_request" });
  expect(await current.engine.changeSettings({}, { testLimit: 4 })).toEqual({ ok: true });
  expect(goesOn()).toEqual({ kind: "step", step: "test_audit" });
  // A file count that changed since the page loaded changes the offer's id and nothing the press asks about.
  rmSync(join(worktree, "notes.txt"));
  const pressed = check.result!.proposal!.id;
  expect(await press(current, pressed)).toMatchObject({ ok: true, acceptance: { branch: LATER, pressedProposalId: pressed } });
  await current.engine.settled();

  const { record } = current.engine;
  expect(record.continuation!.acceptances.at(-1)).toMatchObject({ state: "active" });
  expect(record.settings.featureBranch).toBe(LATER);
  expect(record.repositories[0]).toMatchObject({ runStartCommit: tip, baseCommit: merged, adoptedWorktree: true });
  expect(record.startedFrom).toBe(`Started from ${LATER} at ${tip.slice(0, 7)}.`);
  expect(record.completedAt, JSON.stringify(Object.entries(record.phases).map(([key, facts]) => [key, facts.stop]))).toBeDefined();
  expect(auditPrompts(current)).toEqual(["Test"]);
  // Its base is only merged into, since the branch was there already (Kiln Follow Your Run UI AC-SAME-01).
  expect(buildSnapshot(current.engine).settings.startedOn).toBe("existing");
  expect((buildSnapshot(current.engine).activities ?? []).filter(row => row.byHand).map(row => row.title)).toEqual(["Delivery audit"]);
  // Its row opens a page of its own, which says who ran it in place of a session Kiln never had (AC-HAND-02).
  browser = await launchChrome(); const page = await browser.open(server!.address);
  await page.waitFor(`[...document.querySelectorAll("#panel-plan li a")].some(a => a.textContent === "Delivery audit")`, 30_000);
  await page.evaluate(`[...document.querySelectorAll("#panel-plan li a")].find(a => a.textContent === "Delivery audit").click()`);
  await page.waitFor(`document.querySelector(".detail h2")?.textContent === "Delivery audit"`, 10_000);
  const detail = await page.evaluate<string>(`document.querySelector("main[data-page=session]").innerText`);
  expect(detail).toMatch(/Run by hand · \w{3} \d+ · “docs\(returns\): delivery audit complete \(whole PRD\), every criterion implemented”/);
  expect(detail).not.toMatch(/Session ID|Model and effort|saved session output/i);
  expect(record.pullRequests).toMatchObject([{ number: 31, head: LATER, base: "develop" }]);
  // Phase 2 is in the baseline as finished outside the run, at the branch's tip; Phase 1 as the base's, by the squash merge.
  const { completions } = readBaseline(current.stateDirectory, record.continuationBaselineId!);
  expect(completions["2"]).toMatchObject({ kind: "external", revision: tip });
  expect(completions["2"]!.repositories!["acme-shop"]!.integration).toBeUndefined();
  expect(completions["1"]!.repositories!["acme-shop"]!.integration).toMatchObject({ baseRevision: merged });
  // The person's file and commits are as they were, and develop was never written to.
  expect(readFileSync(join(worktree, ".proof", "keep.txt"), "utf8")).toBe("mine\n");
  expect(run("merge-base", tip, `origin/${LATER}`)).toBe(tip);
  expect([run("rev-parse", "develop"), run("rev-parse", "origin/develop")]).toEqual([localPlan, merged]);
});

// Catches an accepted branch with nothing left to build, whose next step is an audit and not a phase, starting its sessions by itself after Stop waiting.
it("goes on with an audit on the accepted branch only at Resume Kiln once Kiln stopped waiting for an instruction (Kiln Run It Again AC-HOLD-03)", { timeout: 120_000 }, async () => {
  const finished = await finishedRun([pullRequestSession(31)]);
  const { h: current } = finished; const { executionId } = current.engine.record;
  laterWork(finished, { audited: true });
  writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession(31)], auditSessions: [audit, audit] }));
  expect(await current.engine.checkCompletedPlan()).toMatchObject({ status: "available", result: { added: [], continueLabel: { kind: "step", step: "test_audit" } } });
  // Kiln stops short between the acceptance and its preparation.
  const preparing = vi.spyOn(current.engine as unknown as { prepareContinuation(): Promise<void> }, "prepareContinuation").mockResolvedValue();
  expect(await press(current)).toMatchObject({ ok: true }); await current.engine.settled();
  await stopWaitingFor(current.engine, current.stateDirectory);
  preparing.mockRestore();
  await current.engine.continue(); await current.engine.settled();
  expect([current.engine.record.executionId, current.claudeCalls()]).toEqual([executionId, []]);
  const page = buildSnapshot(current.engine);
  expect(page).toMatchObject({ feature: { state: "complete" }, restartReview: { action: "start" }, continuation: { acceptance: { state: "preparing" } } });
  expect(runWords(page)).toEqual({ kind: "interrupted", label: "Interrupted" });
  expect(await instruct(current.engine, "continue")).toMatchObject({ state: "completed" }); await current.engine.settled();
  expect(current.engine.record.executionId).not.toBe(executionId);
  expect(auditPrompts(current)).toEqual(["Test"]);
});

// Catches work added to the run's own branch after its merge left unoffered, and a branch that lacks what the run delivered continued on.
it("offers the run's own branch once it holds a later phase, and blocks a branch without the finished run's work", async () => {
  const { h: current, run, write, built } = await finishedRun([]);
  const older = "feature/older-cut";
  for (const [branch, from] of [[older, `${built}~1`], [OWN, built]] as const) {
    run("switch", "-qc", branch, from);
    write(`${DIRECTORY}/phase-2-labels.md`, phase(2, "Return labels", false)); run("add", "-A"); run("commit", "-qm", "docs(returns): plan return labels");
  }
  run("switch", "-q", "develop");
  await current.engine.checkCompletedPlan();
  expect(await current.engine.chooseContinuationStart({ branch: OWN })).toMatchObject({ ok: true, check: { status: "available", result: { source: { kind: "branch", branch: OWN }, added: [{ id: "2" }], problems: [] } } });
  const blocked = await current.engine.chooseContinuationStart({ branch: older });
  expect(blocked).toMatchObject({ ok: true, check: { status: "blocked", result: { source: { branch: older }, proposal: { readiness: "blocked" } } } });
  expect(blocked.ok && blocked.check.result!.problems.join(" ")).toContain(`is not in ${older}.`);
});

// Catches a phase still to build being skipped, or built on a new branch, when the branch has no worktree yet.
it("builds the phases the branch leaves open, in a worktree of its own", { timeout: 120_000 }, async () => {
  const sessions = [landingSession("emails.mjs", "export const email = () => 'sent';\n"), pullRequestSession(31)];
  const finished = await finishedRun(sessions);
  const { h: current, run, write } = finished;
  laterWork(finished);
  run("switch", "-q", LATER); write(`${DIRECTORY}/phase-3-emails.md`, phase(3, "Return emails", false)); run("add", "-A"); run("commit", "-qm", "docs(returns): plan return emails");
  const tip = run("rev-parse", "HEAD"); run("push", "-q", "origin", LATER); run("switch", "-q", "develop"); run("branch", "-qD", LATER);
  writeFileSync(current.scenarioPath, JSON.stringify({ sessions, auditSessions: [audit, audit, audit] }));

  const check = await current.engine.checkCompletedPlan();
  expect(check).toMatchObject({ status: "available", result: { added: [{ id: "3" }], addedSinceRun: [{ id: "2", closedOn: LATER }, { id: "3" }], continueLabel: { kind: "phases", count: 1 } } });
  // The offer has Start from, so the Settings tab sends the person there for the branch (Kiln Follow Your Run UI AC-SETTINGS-01).
  expect(current.engine.settingsTab.rows().find(row => row.key === "branch")).toMatchObject({ canChange: false, reason: BRANCH_BY_START_FROM });
  expect(await press(current)).toMatchObject({ ok: true });
  await current.engine.settled();
  const { record } = current.engine;
  expect(record.completedAt, JSON.stringify(Object.entries(record.phases).map(([key, facts]) => [key, facts.stop]))).toBeDefined();
  expect(current.claudeCalls()[0]!.cwd).toBe(record.repositories[0]!.worktreePath);
  expect(record.phases["2"]).toBeUndefined();
  expect(record.phases["3"]?.doneAt).toBeDefined();
  expect(auditPrompts(current)).toEqual(["Delivery", "Test"]);
  expect(existsSync(join(record.repositories[0]!.worktreePath, "labels.mjs"))).toBe(true);
  expect(run("merge-base", tip, `origin/${LATER}`)).toBe(tip);
});

// Catches another repository set up away from the branch's own folder or from the wrong commit, preparation that failed starting the run anyway, a Retry over a branch that moved since, and a fresh press refused because the last one never finished.
it("sets up another repository beside the branch's worktree; a preparation that failed and a branch that moved meanwhile need a fresh press", { timeout: 120_000 }, async () => {
  const both = ["acme-shop", "acme-mail"];
  const sessions: ScenarioSession[] = [{ actions: [...both.map(repository => ({ write: { repository, path: "emails.mjs", content: "export const email = () => 'sent';\n" } })), { close: true }, ...both.map(repository => ({ commit: "feat(returns): send return emails", repository })), ...both.map(repository => ({ push: true, repository })), { result: "Phase landed." }, { exit: 0 }] }];
  const finished = await finishedRun(sessions);
  const { h: current, run, write, merged } = finished;
  const mail = createRepository(current.sandbox, "acme-mail", createGithubOrigin(current.sandbox, "acme", "acme-mail").url); git(current.sandbox, mail, "push", "-q", "origin", "develop");
  Object.assign(current.env, current.sandbox.env, { HOME: current.sandbox.root });
  const mailBase = git(current.sandbox, mail, "rev-parse", "develop").trim();
  laterWork(finished, { audited: true });
  run("switch", "-q", LATER); write(`${DIRECTORY}/phase-3-emails.md`, phase(3, "Return emails", false).replace("\n\n", "\n\n**Repositories:** acme-mail\n\n")); run("add", "-A"); run("commit", "-qm", "docs(returns): plan return emails"); run("switch", "-q", "develop");
  const folder = join(current.sandbox.root, "by-hand"); mkdirSync(folder); run("worktree", "add", "-q", join(folder, "acme-shop"), LATER);
  writeFileSync(current.scenarioPath, JSON.stringify({ sessions, auditSessions: [audit, audit, audit] }));
  const before = current.engine.record.executionId;

  const check = await current.engine.checkCompletedPlan();
  expect(check.result!.problems).toEqual([]);
  // A phase is left, so the delivery audit run by hand no longer covers the plan.
  expect(check).toMatchObject({ status: "available", result: { added: [{ id: "3" }], proposal: { repositories: [{ name: "acme-shop" }, { name: "acme-mail" }] } } });
  expect(check.result!.countedByHand).toBeUndefined();

  // Another Git command holds the branch's name in acme-mail, so it can't be cut there yet.
  const lock = join(mail, ".git", "refs", "heads", `${LATER}.lock`); mkdirSync(join(lock, ".."), { recursive: true }); writeFileSync(lock, "");
  await press(current); await current.engine.settled();
  const { record } = current.engine;
  const blocked = record.continuation!.acceptances.at(-1)!;
  expect(blocked).toMatchObject({ state: "blocked", reason: expect.stringContaining(LATER) });
  expect([record.executionId, current.claudeCalls()]).toEqual([before, []]);
  rmSync(lock);

  git(current.sandbox, join(folder, "acme-shop"), "commit", "-q", "--allow-empty", "-m", "chore(returns): more by hand"); const tip = run("rev-parse", LATER);
  await current.engine.continuationCommand("retry", { acceptanceId: blocked.id, commandId: "retry-moved", executionId: before!, statusToken: current.engine.controlView().token }); await current.engine.settled();
  expect(record.continuation!.acceptances.at(-1)).toMatchObject({ id: blocked.id, state: "blocked", reason: expect.stringContaining(`${LATER} moved in acme-shop`) });

  await current.engine.checkCompletedPlan({ press: true });
  expect(await press(current)).toMatchObject({ ok: true }); await current.engine.settled();
  expect(current.engine.record.continuation!.acceptances.map(one => one.state)).toEqual(["superseded", "active"]);
  const [shop, other] = current.engine.record.repositories;
  expect(shop).toMatchObject({ name: "acme-shop", runStartCommit: tip, adoptedWorktree: true });
  expect(other).toMatchObject({ name: "acme-mail", baseCommit: mailBase }); expect(other!.adoptedWorktree).toBeUndefined();
  expect(realpathSync(other!.worktreePath)).toBe(realpathSync(join(folder, "acme-mail")));
  expect(git(current.sandbox, join(folder, "acme-mail"), "branch", "--show-current").trim()).toBe(LATER);
  expect(current.engine.record.phases["3"]?.doneAt, JSON.stringify(current.engine.record.phases["3"]?.stop)).toBeDefined();
  expect([run("rev-parse", "origin/develop"), git(current.sandbox, mail, "rev-parse", "origin/develop").trim()]).toEqual([merged, mailBase]);
});

const PLAN_ONLY = "feature/returns-plan";
// Catches a choice under Start from that isn't saved, isn't checked for or changes what a press builds; a press that goes ahead over the PRD's uncommitted files or on a branch that moved; and the command line choosing differently from the page.
it("chooses where to start from on the page and from the command line, and pauses a press on a branch that moved", { timeout: 180_000 }, async () => {
  const finished = await finishedRun([pullRequestSession(31)]);
  const { h: current, run, write, merged } = finished;
  const { record } = current.engine; const before = record.executionId;
  // One branch that only edits a phase document, one with Phase 2 built, and develop itself holding an unfinished Phase 3.
  run("switch", "-qc", PLAN_ONLY); write(`${DIRECTORY}/phase-1-value.md`, `${phase(1, "Return value", true)}\nAlso covers refunds.\n`); run("commit", "-qam", "docs(returns): cover refunds in phase 1"); run("switch", "-q", "develop");
  laterWork(finished);
  write(`${DIRECTORY}/phase-3-emails.md`, phase(3, "Return emails", false).replace("\n2.\n", "\n1.\n")); run("add", "-A"); run("commit", "-qm", "docs(returns): plan return emails"); run("push", "-q", "origin", "develop");
  const worktree = join(current.sandbox.root, "return-labels"); run("worktree", "add", "-q", worktree, LATER);
  writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [pullRequestSession(31)], auditSessions: [audit, audit, audit] }));

  browser = await launchChrome(); const page = await browser.open(server!.address);
  const shows = (text: string) => page.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, 30_000);
  const choose = (label: string) => page.evaluate(`(() => { const s = document.querySelector("#continue-from"); s.selectedIndex = [...s.options].findIndex(o => o.text.startsWith(${JSON.stringify(label)})); s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  const button = `[...document.querySelectorAll(".plan-check button")].find(b => b.textContent.startsWith("Continue with"))`;
  await shows("Continue with the delivery audit");
  expect(await page.evaluate(`document.querySelector("#continue-from").selectedOptions[0].text`)).toMatch(new RegExp(`^${LATER}`));
  expect(await page.evaluate(`[...document.querySelector("#continue-from").options].map(o => o.text.split(" · ")[0]).sort()`)).toEqual(["A new branch from develop", LATER, PLAN_ONLY].sort());

  await choose(PLAN_ONLY);
  await shows("This PRD’s phase plan changed after Kiln finished it"); await shows(`Phase 1 · Return value · edited on ${PLAN_ONLY}`);
  expect(record.continuationStartFrom).toEqual({ branch: PLAN_ONLY });
  await choose("A new branch");
  await shows("Continue with 1 phase"); await shows("on a new branch from develop");
  // The choice stays until the person makes another one.
  expect((await current.engine.checkCompletedPlan({ press: true })).result).toMatchObject({ source: { kind: "remote_base" }, added: [{ id: "3" }], startFrom: { selected: { newFromBase: true } } });

  writeFileSync(join(worktree, DIRECTORY, "phase-2-labels.md"), "half an edit\n");
  await choose(LATER);
  await shows("phase-2-labels.md isn’t committed. Commit or discard it in ");
  // The base can still be continued from, so the command isn't withdrawn with the selected branch's offer.
  expect(current.engine.newPhaseControls().find(one => one.name === "continue-with-phases")).toMatchObject({ available: true, reason: null });
  expect(await page.evaluate(`${button}.disabled`)).toBe(true);
  git(current.sandbox, worktree, "checkout", "--", ".");
  await page.evaluate(`[...document.querySelectorAll(".plan-check button")].find(b => b.textContent === "Check for new phases").click()`);
  await page.waitFor(`${button} && !${button}.disabled`, 30_000);

  // A commit made there after the page was drawn pauses the press, and the page says so above Continue.
  git(current.sandbox, worktree, "commit", "-q", "--allow-empty", "-m", "chore(returns): more by hand"); const tip = run("rev-parse", LATER);
  await page.evaluate(`${button}.click()`);
  await shows("Someone may be working on this branch");
  expect([record.continuation?.acceptances ?? [], record.executionId]).toEqual([[], before]);

  const post = async (body: unknown) => { const answer = await fetch(new URL("/api/continuation/start-from", server!.address), { method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": record.token, Origin: new URL(server!.address).origin }, body: JSON.stringify(body) }); return { status: answer.status, body: await answer.json() as Record<string, unknown> }; };
  expect(await post({ branch: "feature/gift-cards" })).toMatchObject({ status: 422, body: { ok: false, code: "start_from_not_offered", reason: expect.stringContaining("feature/gift-cards isn’t offered under Start from. Choose "), startFrom: { selected: { branch: LATER } } } });
  expect((await post({ branch: LATER, newFromBase: true })).status).toBe(400);

  const cli = async (args: string[]) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: current.sandbox.root, env: current.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; child.stdout.on("data", data => stdout += String(data));
    const code = await new Promise<number | null>(resolve => child.once("close", resolve));
    return { code, stdout };
  };
  const target = join(current.repository, DIRECTORY);
  const status = async () => JSON.parse((await cli(["status", target, "--json"])).stdout) as { status_token: string; continuation: Record<string, Record<string, unknown>> };
  const go = async (id: string, ...start: string[]) => { const answer = await cli(["continue-with-phases", target, ...start, "--only-if-status-matches", (await status()).status_token, "--command-id", id, "--json"]); await current.engine.commands.settled(); return answer; };
  expect((await status()).continuation).toMatchObject({ answer: { startFrom: { selected: { branch: LATER } }, addedSinceRun: [{ id: "2", closedOn: LATER }] }, proposal: { continueLabel: { kind: "step", step: "delivery_audit" } } });
  expect((await cli(["status", target])).stdout).toContain(`* ${LATER}`);
  expect((await go("neither")).code).toBe(2);
  expect((await go("both", "--branch", LATER, "--new-branch")).code).toBe(2);
  await go("unknown", "--branch", "feature/gift-cards");
  expect(current.engine.commands.lookup("unknown").operation).toMatchObject({ outcome: "prerequisite_blocked", reason: expect.stringContaining("feature/gift-cards isn’t offered") });
  // With --new-branch the proposal must be the base's own offer, not the branch's.
  await go("other-offer", "--new-branch", "--proposal", record.completedPlanCheck!.result!.proposal!.id);
  expect(current.engine.commands.lookup("other-offer").operation).toMatchObject({ outcome: "proposal_changed" });
  expect(record.executionId).toBe(before);

  const pressed = await go("on-the-branch", "--branch", LATER);
  expect(pressed.code, pressed.stdout).toBe(0);
  await current.engine.settled();
  expect(current.engine.record.continuation!.acceptances.at(-1)).toMatchObject({ state: "active" });
  expect(current.engine.record.settings.featureBranch).toBe(LATER);
  expect(current.engine.record.repositories[0]).toMatchObject({ runStartCommit: tip, adoptedWorktree: true });
  expect(current.engine.record.completedAt).toBeDefined();
  expect(auditPrompts(current)).toEqual(["Delivery", "Test"]);
  expect(run("log", "--format=%s", `${merged}..origin/develop`)).toBe("docs(returns): plan return emails");
});
