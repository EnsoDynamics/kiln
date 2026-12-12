// A cancelled phase is out of the plan wherever a run reads it: never started, never counted,
// never offered as added work, including against a plan Kiln retained before it read
// cancellations (Kiln Home Next Step AC-READ-01; Kiln v1 AC-RUN-01, AC-RUN-04; Kiln After
// Delivery AC-BACK-01).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, pullRequestSession, landingSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { git } from "../test-support/git-repositories.js";
import { PLAN_NORMALIZER_VERSION, observePlan, readBaseline, retainBaseline, type PlanBaseline, type PlanSource } from "./plan-reconciliation.js";
import { recordedPlan } from "./plan-reading.js";
import { buildSnapshot } from "./snapshot.js";
import { writePrdRecord } from "../state/records.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import type { Sleep } from "../platform/sleep-readings.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const STORE_CREDIT = "phase-2b-store-credit.md";
const cancelled = (markdown: string) => markdown.replace(/^(# Phase .*\n)/, "$1**Cancelled:** 2026-12-01 — store credit dropped\n");
const phaseEvents = (harness: Harness) => harness.events.flatMap(event => event.kind === "phase" ? [`${event.phaseId} ${event.event}`] : event.kind === "pull_request" ? [`PR ${event.event}`] : []);

/** The plan as a Kiln before cancellations retained it: no structure, normalizer version 4. */
function preChange(baseline: PlanBaseline): Omit<PlanBaseline, "id"> {
  const strip = (source: PlanSource): PlanSource => { const { structure: _structure, ...plan } = source.plan; void _structure; return { ...source, plan }; };
  const { id: _id, ...body } = baseline; void _id;
  return { ...body, normalizerVersion: 4, active: strip(body.active), sources: body.sources.map(strip) };
}

it("never starts a cancelled leaf on a fresh plan, and leaves it out of the run's plan and count", async () => {
  const files = prdDirectoryFiles();
  h = await createHarness({ files: { ...files, [STORE_CREDIT]: cancelled(files[STORE_CREDIT]!) }, sessions: [landingSession("src/intake.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)] });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  // Phase 3 depends on the cancelled 2b: it contributes no outstanding work.
  expect(phaseEvents(h)).toEqual(["1 started", "1 done", "3 started", "3 done", "PR started", "PR opened"]);
  expect(h.engine.record.completedAt).toBeDefined();
  expect(h.engine.record.plan?.map(phase => phase.id)).toEqual(["1", "2", "2a", "3"]);
  const snapshot = buildSnapshot(h.engine);
  expect(snapshot.phases.map(phase => phase.id)).not.toContain("2b");
  expect(snapshot.feature).toMatchObject({ phasesDone: 3, phasesTotal: 3 });
});

it("recomputes the next leaf when a phase is cancelled mid-run against a plan retained before cancellations", async () => {
  const gate = (harness: Harness) => join(harness.sandbox.root, "phase-1-may-finish");
  const files = prdDirectoryFiles();
  const phaseOne: ScenarioSession = { actions: [
    { waitForFile: "__GATE__" },
    { skill: "enso-method:implement-from-requirements" },
    { write: { path: "src/intake.txt", content: "work\n" } },
    // The person running the PRD cancels 2b while phase 1 builds.
    { write: { path: `docs/prds/customer-returns/${STORE_CREDIT}`, content: cancelled(files[STORE_CREDIT]!) } },
    { skill: "enso-method:deliverable-review" }, { close: true }, { commit: "feat: the phase" }, { skill: "enso-method:refactor-pass" }, { push: true },
    { result: "Phase landed." }, { exit: 0 },
  ] };
  h = await createHarness({ sessions: [phaseOne, landingSession("src/dashboard.txt"), pullRequestSession(218)] });
  const harness = h;
  // Point the gate at a file in this sandbox, which exists only once the harness does.
  const scenario = JSON.parse(readFileSync(harness.scenarioPath, "utf8")) as { sessions: ScenarioSession[] };
  (scenario.sessions[0]!.actions[0] as { waitForFile: string }).waitForFile = gate(harness);
  writeFileSync(harness.scenarioPath, JSON.stringify(scenario));

  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => phaseEvents(harness).includes("1 started"));
  // The run's retained plan, as a Kiln before cancellations wrote it.
  const current = readBaseline(harness.stateDirectory, harness.engine.record.planReconciliation!.baselineId!);
  const legacy = retainBaseline(harness.stateDirectory, preChange(current));
  harness.engine.record.planReconciliation!.baselineId = legacy.id;
  const legacyBytes = readFileSync(join(harness.stateDirectory, "plans", `${legacy.id}.json`), "utf8");
  writeFileSync(gate(harness), "");
  await harness.engine.settled();

  expect(phaseEvents(harness)).toEqual(["1 started", "1 done", "3 started", "3 done", "PR started", "PR opened"]);
  // The retained bytes stay as they were; the comparison uses a reparsed baseline that reads the cancellation.
  expect(readFileSync(join(harness.stateDirectory, "plans", `${legacy.id}.json`), "utf8")).toBe(legacyBytes);
  const now = readBaseline(harness.stateDirectory, harness.engine.record.planReconciliation!.baselineId!);
  expect(now.normalizerVersion).toBe(PLAN_NORMALIZER_VERSION);
  expect(Object.keys(now.completions).sort()).toEqual(["1", "2a", "3"]);
});

// Catches the run's page keeping a row, or the paused run's next marker, on a phase cancelled while the run worked (AC-READ-01).
it("shows no row and no next marker for a phase cancelled mid-run on the paused run's page", async () => {
  const gate = (harness: Harness) => join(harness.sandbox.root, "phase-1-may-finish");
  const files = prdDirectoryFiles();
  h = await createHarness({ sessions: [] });
  const harness = h;
  writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [{ actions: [
    { waitForFile: gate(harness) }, { skill: "enso-method:implement-from-requirements" }, { write: { path: "src/intake.txt", content: "work\n" } },
    { write: { path: `docs/prds/customer-returns/${STORE_CREDIT}`, content: cancelled(files[STORE_CREDIT]!) } },
    { skill: "enso-method:deliverable-review" }, { close: true }, { commit: "feat: the phase" }, { skill: "enso-method:refactor-pass" }, { push: true },
    { result: "Phase landed." }, { exit: 0 },
  ] }, landingSession("src/dashboard.txt"), pullRequestSession(218)] }));
  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => phaseEvents(harness).includes("1 started"));
  expect(harness.engine.pause()).toMatchObject({ ok: true });
  writeFileSync(gate(harness), "");
  await harness.engine.settled();
  expect(harness.engine.record.pause.activeSince).toBeDefined();

  const page = buildSnapshot(harness.engine);
  expect(page.phases.map(phase => phase.id)).not.toContain("2b");
  expect(page.phases.filter(phase => phase.state === "next").map(phase => phase.id)).toEqual(["3"]);
  expect(page.feature).toMatchObject({ phasesDone: 2, phasesTotal: 3 });
  expect(await harness.engine.start()).toMatchObject({ ok: true });
  await harness.engine.settled();
  expect(phaseEvents(harness)).toEqual(["1 started", "1 done", "3 started", "3 done", "PR started", "PR opened"]);
});

it("offers no added work for a cancelled phase on a delivered run with a retained pre-change plan, and only the open one beside it", async () => {
  const folder = "comet-library"; const directory = `docs/prds/${folder}`;
  const closedPhase = "# Phase 1: Catalog\n\n**Closed:** 2026-10-01\n\n## Acceptance criteria covered\nAC-COMET-01\n";
  const added = (id: string, extra = "") => `# Phase ${id}: Lending ${id}\n${extra}\n## Acceptance criteria covered\nAC-COMET-01\n\n## Phase dependencies\n1.\n`;
  h = await createHarness({ folder, sessions: [], logGit: true, files: { "comet-prd.md": "# PRD: Comet\n\n## Acceptance Criteria\n\n- [ ] **AC-COMET-01** Find books.\n", "comet-technical-design.md": "# Design\nCatalog.\n", "phase-1-catalog.md": closedPhase } });
  const harness = h;
  git(harness.sandbox, harness.repository, "config", `url.${harness.origin}.insteadOf`, "https://github.com/acme/acme-shop.git");
  git(harness.sandbox, harness.repository, "remote", "set-url", "origin", "https://github.com/acme/acme-shop.git");
  const source = observePlan(harness.repository, directory); const revision = git(harness.sandbox, harness.repository, "rev-parse", "HEAD").trim();
  const record = harness.engine.record;
  record.repositories = [{ name: "acme-shop", kind: "prd", mainCheckoutPath: harness.repository, github: "acme/acme-shop", baseBranch: "develop", worktreePath: join(harness.sandbox.root, "old-workspace"), baseCommit: revision, setupCompletedAt: "2026-10-01T10:00:00Z" }];
  record.setupCompletedAt = record.startedAt = "2026-10-01T10:00:00Z";
  record.completedAt = "2026-10-01T12:00:00Z";
  record.plan = recordedPlan(source.plan);
  for (const id of ["1", "pr"]) record.phases[id] = { doneAt: record.completedAt, sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
  const fresh = retainBaseline(harness.stateDirectory, { formatVersion: 1, normalizerVersion: PLAN_NORMALIZER_VERSION, prdDirectory: directory, active: source, sources: [], completions: { "1": { kind: "external", scopeRepositories: [], revision } } });
  const legacy = retainBaseline(harness.stateDirectory, preChange(fresh));
  record.planReconciliation = { baselineId: legacy.id };
  record.pullRequests = [{ repository: "acme-shop", number: 12, title: "Comet catalog delivered", url: "https://github.com/acme/acme-shop/pull/12", head: "feature/comet-library", base: "develop", commits: 2, additions: 20, deletions: 0 }];
  harness.setPullRequestViews({ "acme/acme-shop#12": recordedPullRequest("merged", { number: 12, base: "develop", url: "https://github.com/acme/acme-shop/pull/12", mergeCommit: revision }) });
  writePrdRecord(harness.stateDirectory, record);
  const publish = () => { git(harness.sandbox, harness.repository, "add", directory); git(harness.sandbox, harness.repository, "commit", "-qm", "test(comet): extend plan"); git(harness.sandbox, harness.repository, "push", "-q", "origin", "develop"); };

  writeFileSync(join(harness.repository, directory, "phase-9-lending.md"), added("9", "**Cancelled:** 2026-12-01\n")); publish();
  const none = await harness.engine.checkCompletedPlan();
  expect(none, JSON.stringify(none)).toMatchObject({ status: "unchanged", result: { added: [] } });

  writeFileSync(join(harness.repository, directory, "phase-10-returns.md"), added("10")); publish();
  const some = await harness.engine.checkCompletedPlan();
  expect(some, JSON.stringify(some)).toMatchObject({ status: "available", result: { added: [{ id: "10" }] } });
  expect(some.result?.added).toHaveLength(1);
  expect(existsSync(join(harness.stateDirectory, "plans", `${legacy.id}.json`))).toBe(true);
  expect(harness.claudeCalls()).toEqual([]);
});

it("moves past a phase stopped at Needs you and cancelled since, keeping the record of its session", async () => {
  // Phase 1 builds but never writes its Closed line: the done check stops it.
  const unclosed: ScenarioSession = { actions: [
    { skill: "enso-method:implement-from-requirements" }, { write: { path: "src/intake.txt", content: "work\n" } },
    { commit: "feat: the phase" }, { push: true }, { result: "Phase landed." }, { exit: 0 },
  ] };
  h = await createHarness({ sessions: [unclosed, landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)] });
  const harness = h;
  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await harness.engine.settled();
  expect(harness.engine.record.phases["1"]?.stop?.kind).toBe("done_check");
  const sessionIds = harness.engine.record.phases["1"]!.sessionIds;

  // The person cancels phase 1 on the run's branch, then resumes.
  const worktree = harness.engine.worktreePath;
  const file = join(worktree, "docs/prds/customer-returns/phase-1-return-intake.md");
  writeFileSync(file, cancelled(readFileSync(file, "utf8")));
  git(harness.sandbox, worktree, "commit", "-qam", "docs(customer-returns): cancel phase 1");
  git(harness.sandbox, worktree, "push", "-q");
  const resumed = await harness.engine.resume(recoveryRequest(harness.engine));
  expect(resumed, JSON.stringify(resumed)).toMatchObject({ ok: true });
  await harness.engine.settled();

  expect(phaseEvents(harness).slice(-6)).toEqual(["2b started", "2b done", "3 started", "3 done", "PR started", "PR opened"]);
  expect(harness.engine.record.phases["1"]).toMatchObject({ sessionIds });
  expect(harness.engine.record.phases["1"]?.stop).toBeUndefined();
  expect(harness.claudeCalls()).toHaveLength(4);
});

/** Cancels a phase on the run's branch, committing only its document, as the person running the PRD would. */
function cancelOnBranch(harness: Harness, fileName: string): void {
  const worktree = harness.engine.worktreePath;
  const path = `docs/prds/customer-returns/${fileName}`;
  writeFileSync(join(worktree, path), cancelled(readFileSync(join(worktree, path), "utf8")));
  git(harness.sandbox, worktree, "commit", "-qm", `docs(customer-returns): cancel ${fileName}`, "--", path);
  git(harness.sandbox, worktree, "push", "-q", "-u", "origin", "feature/customer-returns");
}

it("starts no new session for a phase cancelled since it stopped when the person chooses Start again", async () => {
  // Phase 1's session ends before its conversation begins, so its stop offers Start again.
  h = await createHarness({ sessions: [{ noInit: true, actions: [] }, landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218)] });
  const harness = h;
  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await harness.engine.settled();
  expect(harness.engine.record.phases["1"]?.stop).toBeDefined();
  expect(harness.engine.startAgainControl().offered).toBe(true);

  cancelOnBranch(harness, "phase-1-return-intake.md");
  // Through the command, as the page and `kiln start-again` send it: it reports the run moved on, not a session started.
  const submitted = harness.engine.commands.submit({ command_id: "start-again-cancelled", execution_id: harness.engine.record.executionId, status_token: harness.engine.controlView().token, action: "start-again", inputs: {} });
  expect(submitted.ok, JSON.stringify(submitted)).toBe(true);
  await harness.engine.commands.settled();
  expect(harness.engine.record.controlApplied).toMatchObject({ outcome: "advanced" });
  await harness.engine.settled();

  expect(phaseEvents(harness).filter(event => event.startsWith("1 "))).toEqual(["1 started", "1 stopped"]);
  expect(phaseEvents(harness).slice(-6)).toEqual(["2b started", "2b done", "3 started", "3 done", "PR started", "PR opened"]);
  expect(harness.engine.record.phases["1"]?.stop).toBeUndefined();
  expect(harness.claudeCalls()).toHaveLength(4);
});

it("resumes no interrupted session of a phase cancelled before Kiln restarted, and starts the next eligible leaf", async () => {
  const working = (harness: Harness) => join(harness.sandbox.root, "working");
  h = await createHarness({ sessions: [] });
  const harness = h;
  writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ skill: "enso-method:implement-from-requirements" }, { write: { path: "src/partial.txt", content: "half done\n" } }, { touch: working(harness) }, { work: "npm test" }] },
    landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218),
  ] }));
  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => existsSync(working(harness)));
  await harness.engine.stop("sighup");
  const sessionIds = harness.engine.record.phases["1"]!.sessionIds;

  cancelOnBranch(harness, "phase-1-return-intake.md");
  const engine = harness.reopenFromDisk();
  await engine.prepare();
  // No resume, and phase 1 is not reported done: it is out of the plan.
  expect(await engine.decide()).toEqual({ kind: "start_phase", phaseId: "2b" });
  await engine.continue();
  await engine.settled();

  const calls = harness.claudeCalls();
  expect(calls).toHaveLength(4);
  expect(calls.slice(1).some(call => call.args.includes("--resume"))).toBe(false);
  expect(engine.record.phases["1"]).toMatchObject({ sessionIds });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(engine.record.completedAt).toBeDefined();
});

// Catches the recorded plan, the order source under a waived plan problem, still listing a phase cancelled since: with every
// readable phase cancelled, the fallback started one (Phase 11 of Kiln Home Next Step, AC-READ-01).
it("leaves phases cancelled since out of the recorded plan the run falls back to when no phase reads", async () => {
  const release = (harness: Harness) => join(harness.sandbox.root, "release");
  h = await createHarness({ sessions: [] });
  const harness = h;
  writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release(harness) }, ...landingSession().actions] }] }));
  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => harness.claudeCalls().length === 1);
  expect(harness.engine.record.plan?.map(phase => phase.id)).toEqual(["1", "2", "2a", "2b", "3"]);

  // Every phase document is cancelled in the run's worktree: the recorded plan still lists them all.
  const directory = join(harness.engine.worktreePath, "docs/prds/customer-returns");
  for (const fileName of harness.engine.record.plan!.map(phase => phase.file)) writeFileSync(join(directory, fileName), cancelled(readFileSync(join(directory, fileName), "utf8")));
  const order = (harness.engine as unknown as { orderSource(): { id: string }[] }).orderSource();
  expect(order.map(phase => phase.id)).toEqual([]);
  await harness.engine.stop("sighup");
});

// Catches a session the computer's sleep interrupted being resumed, or judged done, after its phase was cancelled (AC-READ-01).
it("resumes no session a sleep interrupted once its phase is cancelled, and starts the next eligible leaf", async () => {
  let slept = "";
  // One sleep of ten minutes, reported the first time it is read after the flag exists; then `<flag>.found` is written.
  let reported = false;
  const sleepReader = { next: (): Promise<Sleep[]> => {
    if (reported || !slept || !existsSync(slept)) return Promise.resolve([]);
    reported = true;
    setTimeout(() => writeFileSync(`${slept}.found`, ""), 20);
    return Promise.resolve([{ at: new Date(Date.now() - 600_000).toISOString(), seconds: 600 }]);
  } };
  h = await createHarness({ sessions: [], engineOptions: { sleepReader, sleepCheckMs: 50 } });
  const harness = h;
  slept = join(harness.sandbox.root, "slept");
  const intake = "docs/prds/customer-returns/phase-1-return-intake.md";
  const files = prdDirectoryFiles();
  writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [
    // The person cancels phase 1 while it works; the computer then sleeps and the session gives up with no response.
    // Kiln reads the session's last response before the sleep, so the exit after waking is an interruption.
    { actions: [{ skill: "enso-method:implement-from-requirements" },
      { write: { path: intake, content: cancelled(files["phase-1-return-intake.md"]!) } }, { commit: "docs(customer-returns): cancel phase 1" }, { push: true },
      { text: "Building the intake form." }, { waitForFile: `${slept}.found` }, { stderr: "API Error: Connection error." }, { exit: 1 }] },
    landingSession("src/credit.txt"), landingSession("src/dashboard.txt"), pullRequestSession(218),
  ] }));
  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => { const session = harness.engine.latestSession("1"); return session !== undefined && harness.engine.outputLines(session).some(line => line.text === "Building the intake form."); });
  writeFileSync(slept, "");
  await harness.engine.settled();

  const session = harness.engine.latestSession("1")!;
  expect(session.runs).toHaveLength(1);
  expect(session.runs[0]).toMatchObject({ interruptedBy: "sleep" });
  expect(harness.engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(harness.claudeCalls().slice(1).some(call => call.args.includes("--resume"))).toBe(false);
  expect(phaseEvents(harness)).toEqual(["1 started", "2b started", "2b done", "3 started", "3 done", "PR started", "PR opened"]);
});
