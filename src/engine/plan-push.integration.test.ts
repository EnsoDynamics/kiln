// Kiln After Delivery, Phase 3 (Continue pushes the plan first) with real Git, a local bare origin
// behind the run's GitHub address, scripted provider sessions and the control journal. No paid
// model calls. The push session "pushes" with real Git from the person's main checkout; Kiln
// decides Done only from its own reading of origin's base branch.
import { afterEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHarness, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { git } from "../test-support/git-repositories.js";
import { observePlan, retainBaseline } from "./plan-reconciliation.js";
import { recordedPlan } from "./plan-reading.js";
import { SCHEMA_VERSION, writePrdRecord, writeSessionRecord, type PrdRecord } from "../state/records.js";
import { stopWaitingFor } from "../test-support/held-instruction.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { buildSnapshot } from "./snapshot.js";
import { runWords } from "./run-words.js";
import { runLine } from "../control/run-line.js";
import { statusProjection } from "../control/projection.js";
import { afterDeliveryFacts, afterDeliveryText } from "../control/delivered-facts.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { readAcceptance } from "./continuation-state.js";
import { planPushKey } from "../state/activity-keys.js";
import { formatDecisionLine } from "../underway-output.js";
import { terminalColors } from "../terminal-output.js";
import type { Receipt } from "../control/commands.js";
import type { Engine } from "./engine.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import { saidWorking } from "../test-support/working-marks.js";
import { configureCursorOnly } from "../test-support/cursor-picker-fixture.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { reviewCodexFixtureWarning } from "../test-support/model-choices.js";
import { findExecutable } from "../platform/helper-process.js";

let h: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

const folder = "comet-library"; const directory = `docs/prds/${folder}`;
const phase = "# Phase 1: Catalog\n\n**Closed:** 2026-10-01\n\n## Acceptance criteria covered\nAC-COMET-01\n";
const lending = "# Phase 9: Lending\n\n## Acceptance criteria covered\nAC-COMET-01\n\n## Phase dependencies\n1.\n";
const reservations = "# Phase 10: Reservations\n\n## Acceptance criteria covered\nAC-COMET-01\n\n## Phase dependencies\n1.\n";

/** The push session's scripted push, a plain `git push` from the main checkout, as the prompt says. */
const pushing = (before: Record<string, unknown>[] = []): ScenarioSession => ({ actions: [...before, { bash: "git push -q origin develop" }, { result: "Pushed a41c0d2 to develop." }, { exit: 0 }] });
const stopping = (message: string): ScenarioSession => ({ actions: [{ result: message }, { exit: 0 }] });
/** Phase 9's session in the build Continue starts: it stops, which is enough to show the build began. */
const building: ScenarioSession = { actions: [{ result: "Started phase 9." }, { exit: 0 }] };

/** A finished, merged run of phase 1, whose main checkout then commits phase 9 to develop without pushing it. */
let claude: ScriptedClaude | undefined;
async function finished(sessions: ScenarioSession[]): Promise<Harness> {
  claude = new ScriptedClaude(() => new Date());
  claude.queue(...Array.from({ length: 40 }, () => signedIn([usageRow("session", 40)])));
  h = await createHarness({ folder, auditCycles: true, sessions, engineOptions: { claude }, files: { "comet-prd.md": "# PRD: Comet\n\n## Acceptance Criteria\n\n- [ ] **AC-COMET-01** Find books.\n", "comet-technical-design.md": "# Design\nCatalog.\n", "phase-1-catalog.md": phase } });
  h.useGithubOrigin();
  const source = observePlan(h.repository, directory); const revision = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
  const record = h.engine.record;
  record.repositories = [{ name: "acme-shop", kind: "prd", mainCheckoutPath: h.repository, github: "acme/acme-shop", baseBranch: "develop", worktreePath: join(h.sandbox.root, "old-workspace"), baseCommit: revision, setupCompletedAt: "2026-10-01T10:00:00Z" }];
  record.setupCompletedAt = "2026-10-01T10:00:00Z"; record.startedAt = "2026-10-01T10:00:00Z"; record.completedAt = "2026-10-01T12:00:00Z";
  record.plan = recordedPlan(source.plan);
  record.phases["1"] = { doneAt: "2026-10-01T11:00:00Z", sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
  record.phases.pr = { doneAt: "2026-10-01T12:00:00Z", sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
  record.planReconciliation = { baselineId: retainBaseline(h.stateDirectory, { formatVersion: 1, normalizerVersion: 1, prdDirectory: directory, active: source, sources: [], completions: { "1": { kind: "external", revision } } }).id };
  record.pullRequests = [{ repository: "acme-shop", number: 12, title: "Comet catalog delivered", url: "https://github.com/acme/acme-shop/pull/12", head: "feature/comet-library", base: "develop", commits: 2, additions: 20, deletions: 0 }];
  h.setPullRequestViews({ "acme/acme-shop#12": recordedPullRequest("merged", { number: 12, base: "develop", url: "https://github.com/acme/acme-shop/pull/12", mergeCommit: revision }) });
  writePrdRecord(h.stateDirectory, record);
  commitLocally("phase-9-lending.md", lending, "docs(comet): add lending");
  return h;
}
function commitLocally(file: string, text: string, message: string): string {
  writeFileSync(join(h!.repository, directory, file), text);
  git(h!.sandbox, h!.repository, "add", join(directory, file)); git(h!.sandbox, h!.repository, "commit", "-qm", message);
  return git(h!.sandbox, h!.repository, "rev-parse", "HEAD").trim();
}
const remoteHead = () => git(h!.sandbox, h!.origin, "rev-parse", "refs/heads/develop").trim();
const localHead = () => git(h!.sandbox, h!.repository, "rev-parse", "HEAD").trim();
/** The offer read from the main checkout, as the page's load reads it. */
async function offer() {
  const check = await h!.engine.checkCompletedPlan();
  expect(check).toMatchObject({ status: "available", result: { source: { kind: "main_checkout" } } });
  return check.result!.proposal!;
}
/** Continue, from the page. */
async function pressContinue(proposalId: string, commandId = "continue-1") {
  const answer = await h!.engine.continuationCommand("accept", { proposalId, executionId: h!.engine.record.executionId!, commandId, statusToken: h!.engine.controlView().token });
  return answer;
}
let commands = 0;
async function control(action: string, inputs: Record<string, unknown> = {}): Promise<Receipt> {
  const command_id = `push-${++commands}`;
  const answer = h!.engine.commands.submit({ command_id, execution_id: h!.engine.record.executionId!, status_token: h!.engine.controlView().token, action, inputs });
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await h!.engine.commands.settled(); await h!.engine.settled();
  return h!.engine.commands.lookup(command_id).operation as Receipt;
}
const pushCalls = () => h!.claudeCalls().filter(call => call.prompt.includes("You are pushing the plan of"));
const buildCalls = () => h!.claudeCalls().filter(call => call.prompt.includes("phase-9-lending.md") && !call.prompt.includes("You are pushing the plan of"));
const status = () => statusProjection(readWork(stateRoot(h!.env), h!.stateDirectory), h!.engine) as unknown as { after_delivery: Parameters<typeof afterDeliveryText>[0] & Record<string, unknown>; controls: { name: string; available: boolean; reason: string | null }[] };
/** Waits until the build Continue started has activated its fresh execution and run phase 9's session. */
async function buildStarted(completedExecutionId: string) {
  await waitFor(() => h!.engine.record.executionId !== completedExecutionId && buildCalls().length > 0, 30_000);
  expect(h!.engine.record.billing?.hold).toBeUndefined();
  await h!.engine.settled();
}

/** From here on every account reading shows the 5-hour window used up, so a wait holds until the test resumes it. */
function atLimit(): void {
  (claude as unknown as { queued: unknown[] }).queued.length = 0;
  const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
  claude!.queue(...Array.from({ length: 40 }, () => signedIn([usageRow("session", 100, resetsAt)])));
}
/** A push session refused by the 5-hour usage limit before it pushed anything. */
const refused = (): ScenarioSession => ({ actions: [{ text: "Checking the commits." }, { refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] });
/** A push session that runs until the test interrupts it, saying when it started. */
const hanging = (started: string): ScenarioSession => ({ actions: [{ touch: started }, { work: "git fetch origin develop" }] });
/** The next `kiln run`: a new engine over the record on disk, prepared and judged, with the restart review. */
async function kilnRun(): Promise<Awaited<ReturnType<Engine["decide"]>>> {
  h!.engine = h!.reopenFromDisk();
  await h!.engine.refreshAgents();
  expect(await h!.engine.prepare()).toEqual({ ok: true });
  const decision = await h!.engine.decide({ review: true });
  await h!.engine.continue();
  await h!.engine.settled();
  return decision;
}

describe("Continue pushes the plan first (Kiln After Delivery AC-BACK-05, AC-MERGE-05, AC-MERGE-06, AC-BOT-01, AC-BOT-02)", () => {
  it("one press pushes from the main checkout, checks again and starts the build with no second press", async () => {
    // The push session takes a measurable time, so its share of the PRD's totals can be seen (AC-MERGE-05).
    await finished([pushing([{ sleepFor: 1_500 }]), building]);
    writeFileSync(join(h!.repository, "scratch.txt"), "uncommitted, not Kiln's\n");
    // The run's effort changed after the build: the push session takes the run's agent, model and effort as they are now (AC-MERGE-05).
    // It runs on the Pull request choice (Kiln Preflight and Pull Request Models AC-SPLIT-01), changed here the way the page changes it.
    const choice = h!.engine.launchChoice(planPushKey("not-yet-started"));
    if (choice.agentId !== "claude_code") throw new Error("Expected the installed Claude Code choice.");
    const effort = h!.engine.modelEntry(choice.model)!.supportedEffortLevels.find(level => level !== choice.effort)!;
    h!.engine.record.settings.modelChoices.pullRequest = { agentId: choice.agentId, model: choice.model, effort }; h!.engine.modelChoicesChanged();
    const proposal = await offer();
    expect(proposal.commits).toEqual([{ sha: localHead(), subject: "docs(comet): add lending", onlyDocuments: true }]);
    const finishedExecution = h!.engine.record.executionId!;
    const tip = localHead();

    const answer = await pressContinue(proposal.id);
    expect(answer).toMatchObject({ ok: true, status: 202 });
    const key = (answer as { planPush: string }).planPush;
    expect(key).toMatch(/^plan-push-/);
    await buildStarted(finishedExecution);

    // One push session, in the main checkout alone, with the commits and the rules (AC-BACK-05).
    expect(pushCalls()).toHaveLength(1);
    const call = pushCalls()[0]!;
    expect(call.cwd).toBe(h!.repository);
    expect(call.args).not.toContain("--add-dir");
    expect(call.args.slice(call.args.indexOf("--model"), call.args.indexOf("--model") + 4)).toEqual(["--model", choice.model, "--effort", effort]);
    for (const line of ["Work only in the main checkout", `- ${tip.slice(0, 7)} docs(comet): add lending`, "push nothing and end there", "Push with a plain `git push origin develop`. Never force-push.", "Never stash, commit, change or discard uncommitted work", "abort the merge (`git merge --abort`)", "No reply permits a forced push or touching uncommitted work.", "end there, naming the documents and what needs deciding.", "If the push is refused, by branch protection or a repository hook, end there with the refusal word for word.", "If a commit above touches anything but this PRD's documents, push nothing and end there. Your last message names those commits, with their subjects, and says nothing was pushed."]) expect(call.prompt).toContain(line);
    expect(remoteHead()).toBe(tip);
    expect(readFileSync(join(h!.repository, "scratch.txt"), "utf8")).toBe("uncommitted, not Kiln's\n");

    // The build started from the base holding the documents, after the push: exactly one acceptance, linked to the push.
    const acceptances = h!.engine.record.continuation!.acceptances.filter(row => row.state !== "superseded");
    expect(acceptances).toHaveLength(1);
    const acceptance = readAcceptance(h!.stateDirectory, acceptances[0]!.id);
    expect(acceptance.planPushKey).toBe(key);
    expect(acceptance.proposal.source).toEqual({ kind: "remote_base", branch: "develop", revision: tip });
    expect(acceptance.repositories[0]!.baseCommit).toBe(tip);

    // The fresh execution shows the Push the plan row Done before its first added phase, read from the archived execution.
    const rows = buildSnapshot(h!.engine).phases;
    const at = rows.findIndex(row => row.id === key);
    expect(rows[at]).toMatchObject({ kind: "plan_push", title: "Push the plan", state: "done", executionId: finishedExecution });
    expect(rows[at + 1]?.id).toBe("9");
    expect(rows[at]!.details?.sessionId).toBeDefined();
    // Its session page has the commits it pushed (Kiln Follow Your Run UI AC-SESSION-01).
    expect((await h!.engine.workRecord(key, finishedExecution))!.repositories).toMatchObject([{ commits: [{ sha: tip, subject: "docs(comet): add lending" }] }]);
    // The archived execution keeps the push's facts and session, closed.
    const archived = h!.engine.historicalExecution(finishedExecution)!.record;
    const push = archived.afterDelivery!.planPushes![0]!;
    expect(push).toMatchObject({ operationId: key.replace("plan-push-", ""), doneAt: expect.any(String), closedAt: expect.any(String), offered: [{ id: "9", phaseScopeDigest: expect.any(String) }] });
    expect(archived.phases[key]!.sessionIds).toHaveLength(1);
    const pushSession = h!.engine.sessionRecord(key, archived.phases[key]!.sessionIds[0]!)!;
    expect(pushSession).toMatchObject({ agentId: "claude_code", kind: "plan_push", model: choice.model, effort });
    // The finished execution's running time, carried into the PRD's totals, counts the push session: phase 1 ran no session of its own (AC-MERGE-05, time totals AC-TOTAL-02).
    const pushRun = pushSession.runs[0]!;
    const summary = h!.engine.record.continuation!.executions.find(row => row.executionId === finishedExecution)!;
    expect(summary.runningMs).toBeGreaterThanOrEqual(Date.parse(pushRun.endedAt!) - Date.parse(pushRun.startedAt));
    expect(summary.runningMs).toBeGreaterThanOrEqual(1_500);
  });

  // Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04: before the press, after it, and once the build it led to runs.
  it("says what the push would run on and why, and keeps the decision once the build it led to starts", async () => {
    await finished([pushing(), building]);
    const { writeSettings } = await import("../test-support/model-choices.js");
    const row = { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "low" } } as const;
    writeSettings(h!.env, { fallback: { use: "everything" }, rows: { demanding: row, standard: row, mechanical: row, audits: row, preflight: row, pull_request: row } });
    h!.engine.modelChoicesChanged();
    const proposal = await offer();
    const decision = { used: true, slot: 1, forEverything: true, first: { agentId: "codex" } };
    expect(buildSnapshot(h!.engine).afterDelivery!.planPushModel).toMatchObject({ state: "will_run_on", choice: { agentId: "claude_code" }, fallback: decision });
    const finishedExecution = h!.engine.record.executionId!;
    const answer = await pressContinue(proposal.id);
    expect(answer).toMatchObject({ ok: true });
    await buildStarted(finishedExecution);
    const pushed = buildSnapshot(h!.engine).phases.find(one => one.id === (answer as { planPush: string }).planPush)!;
    expect(pushed).toMatchObject({ executionId: finishedExecution, model: { state: "ran_on", fallback: decision }, details: { agent: "Claude Code", fallback: decision } });
  });

  // Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-03: the restart tries remaining fallbacks, and with none left waits as before.
  it.each(["no fallback", "a fallback"] as const)("after a restart that follows a usage limit refused before any work, with %s left to try, waits for the reset or goes on to it", async (left) => {
    await finished([{ actions: [{ replay: "usage-limit/controlled-before-work.jsonl" }, { exit: 1 }] }]);
    if (left === "a fallback") {
      const { writeSettings } = await import("../test-support/model-choices.js");
      codex = codexWorkFixture();
      Object.assign(h!.tools, { codex: codex.options.executable });
      codex.configureEnvironment(h!.env);
      codex.set({ dynamicRecord: true, stateDirectory: h!.stateDirectory });
      const row = { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, fallbacks: [{ agentId: "claude_code", family: "opus", effort: "low" }, { agentId: "codex", family: "sol", effort: "high" }] } as const;
      writeSettings(h!.env, { fallback: { use: "everything" }, rows: { demanding: row, standard: row, mechanical: row, audits: row, preflight: row, pull_request: row } } as never);
      h!.engine = h!.reopenFromDisk();
      await h!.engine.refreshAgents();
      await reviewCodexFixtureWarning(h!.engine, h!.env);
    }
    const proposal = await offer();
    atLimit();
    // Kiln dies deciding what follows the refusal.
    const deciding = h!.engine as unknown as { decideLaunch: (...args: unknown[]) => Promise<unknown> };
    const decide = deciding.decideLaunch.bind(deciding);
    let stalled = false;
    deciding.decideLaunch = async (...args) => { if (args[2]) { stalled = true; return new Promise(() => {}); } return decide(...args); };
    const answer = await pressContinue(proposal.id);
    expect(answer).toMatchObject({ ok: true });
    const key = (answer as { planPush: string }).planPush;
    await waitFor(() => stalled, 30_000);
    h!.engine = h!.reopenFromDisk();
    await h!.engine.refreshAgents();
    expect(await h!.engine.prepare()).toEqual({ ok: true });
    if (left === "a fallback") {
      expect(await h!.engine.decide()).toMatchObject({ kind: "start_plan_push" });
      await h!.engine.continue();
      await waitFor(() => h!.engine.record.phases[key]!.sessionIds.length === 2, 30_000); await h!.engine.settled();
      expect(h!.engine.record.phases[key]!.sessionIds.map(id => h!.engine.sessionRecord(key, id)!)).toMatchObject([{ agentId: "claude_code", launch: { fallback: { slot: 1 } } }, { agentId: "codex", launch: { fallback: { slot: 2 } } }]);
      return;
    }
    expect(await h!.engine.decide({ review: true })).toMatchObject({ kind: "waiting", phaseKey: key });
    expect(h!.engine.record.phases[key]!.stop).toBeUndefined();
    expect(pushCalls()).toHaveLength(1);
  });

  // Kiln Cursor CLI and Ordered Fallbacks AC-RUN-01: on Cursor alone, the push session runs on Cursor in the main checkout and the build follows on Cursor.
  it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("pushes the plan on Grok Build alone, from the main checkout, and starts the build on Grok Build", async () => {
    await finished([]);
    const root = h!.sandbox.root;
    // The push waits for a gate, briefly, so the running Cursor session is observed.
    const gate = join(root, "push-gate");
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", shell: `while [ ! -f "${gate}" ]; do sleep 0.05; done; git push -q origin develop || true` }));
    await configureCursorOnly(h!);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const tip = localHead();
    const answer = await pressContinue(proposal.id);
    expect(answer).toMatchObject({ ok: true, status: 202 });
    const key = (answer as { planPush: string }).planPush;
    // Kiln Cursor CLI and Ordered Fallbacks AC-RUN-03: the existing restriction by activity applies on Cursor,
    // so the push session offers no message, Pause now or pause after, for the existing reason.
    try {
      await waitFor(() => h!.engine.latestSession(key)?.agentId === "cursor" && h!.engine.latestSession(key)!.runs.at(-1)?.endedAt === undefined);
      expect(h!.engine.liveTarget()).toBeUndefined();
      const controls = h!.engine.controlView().controls;
      for (const name of ["message", "take-over", "request-pause"]) expect(controls.find(one => one.name === name), name).toMatchObject({ available: false, reason: "Like the pull request session, the push session can’t be messaged, paused or taken over while it runs." });
    } finally { writeFileSync(gate, ""); }
    const turns = () => existsSync(join(root, "cursor-turns.jsonl")) ? readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { prompt: string; cwd: string }) : [];
    await waitFor(() => h!.engine.stoppedPhaseKey() !== undefined || h!.engine.record.executionId !== finishedExecution && turns().some(turn => turn.prompt.includes("phase-9-lending.md") && !turn.prompt.includes("You are pushing the plan of")), 60_000);
    await h!.engine.settled();
    expect(h!.engine.record.executionId, JSON.stringify(buildSnapshot(h!.engine).needsYou)).not.toBe(finishedExecution);
    const pushTurns = turns().filter(turn => turn.prompt.includes("You are pushing the plan of"));
    expect(pushTurns).toHaveLength(1);
    expect(realpathSync(pushTurns[0]!.cwd)).toBe(realpathSync(h!.repository));
    expect(pushTurns[0]!.prompt).toContain("Push with a plain `git push origin develop`. Never force-push.");
    expect(remoteHead()).toBe(tip);
    const archived = h!.engine.historicalExecution(finishedExecution)!.record;
    expect(archived.afterDelivery!.planPushes![0]!).toMatchObject({ operationId: key.replace("plan-push-", ""), doneAt: expect.any(String) });
    expect(h!.engine.sessionRecord(key, archived.phases[key]!.sessionIds[0]!)).toMatchObject({ agentId: "cursor", kind: "plan_push" });
    expect(h!.engine.latestSession("9")?.agentId).toBe("cursor");
    expect(h!.claudeCalls()).toEqual([]);
  });

  it("shows the push on the finished page while it runs, with no live controls, and kiln status says so", async () => {
    const gate = join(tmpdir(), `kiln-push-gate-${process.pid}-${Date.now()}`);
    await finished([pushing([{ waitForFile: gate }]), building]);
    // Kiln's merge session ran for 12 minutes once the build was complete.
    const merge = { startedAt: "2026-10-01T12:05:00.000Z", endedAt: "2026-10-01T12:17:00.000Z" };
    writeSessionRecord(h!.stateDirectory, { schemaVersion: SCHEMA_VERSION, sessionId: "merge-session", phaseId: "merge", kind: "merge", agentId: "claude_code", createdAt: merge.startedAt, model: "opus", modelDisplayName: "Opus", workingDirectory: h!.repository, sleeps: [], steps: [], runs: [{ cause: "launch", ...merge, exitCode: 0 }] });
    h!.engine.record.phases.merge = { doneAt: merge.endedAt, sessionIds: ["merge-session"], finishedByPerson: false, repositories: {} };
    const mergeTime = () => buildSnapshot(h!.engine).journey!.parts[3]!.runningMs;
    const proposal = await offer();
    expect(mergeTime()).toBe(12 * 60_000);
    const finishedExecution = h!.engine.record.executionId!;
    const answer = await pressContinue(proposal.id);
    const key = (answer as { planPush: string }).planPush;
    // Read the page once the internal resume that launched the push has finished dispatching it, as it stays while the push runs.
    await waitFor(() => pushCalls().length === 1 && h!.engine.current?.processRunning === true && !h!.engine.commands.busy);
    const page = buildSnapshot(h!.engine);
    // Merge keeps its time while the push is open (Kiln Follow Your Run UI AC-JOURNEY-02).
    expect(mergeTime()).toBe(12 * 60_000);
    expect(page.feature.state).toBe("complete");
    expect(page.afterDelivery?.planPush).toMatchObject({ key, state: "running", proposalId: proposal.id });
    expect(page.phases.at(-1)).toMatchObject({ id: key, kind: "plan_push", title: "Push the plan", state: "implementing" });
    // While Kiln can't check its process, nothing says the push is running (Kiln Run It Again AC-LIVE-01).
    const unconfirmed = { since: "2026-12-23T10:00:00.000Z", reason: "ps took longer than 5 seconds." };
    h!.engine.current!.livenessUnconfirmed = { ...unconfirmed, lastConfirmedAt: "2026-12-23T09:59:55.000Z" };
    const checking = buildSnapshot(h!.engine);
    expect(checking.afterDelivery?.planPush).toMatchObject({ key, state: "unconfirmed", unconfirmed });
    expect(runWords(checking)).toEqual({ kind: "unconfirmed", label: "Checking session" });
    delete h!.engine.current!.livenessUnconfirmed;
    // The row names the running session, so the card's Watch the session opens its live output (AC-MERGE-05).
    const session = h!.engine.latestSession(key)!;
    expect(page.phases.at(-1)!.details?.sessionId).toBe(session.sessionId);
    expect(page.afterDelivery?.planPush?.sessionId).toBe(session.sessionId);
    // The header reads Pushing the plan while it runs (AC-MERGE-05's table).
    expect(page.header).toMatchObject({ state: "running", words: "Pushing the plan" });
    // Like the pull request session: no message, pause or takeover, and the page says why (AC-MERGE-05).
    const controls = h!.engine.controlView().controls;
    for (const name of ["message", "take-over", "request-pause"]) expect(controls.find(one => one.name === name)).toMatchObject({ available: false, reason: "Like the pull request session, the push session can’t be messaged, paused or taken over while it runs." });
    expect(controls.find(one => one.name === "reset")?.reason).toBe("A session is still running. Reset becomes available when it ends.");
    // The run is working while its push runs, so its own exit offers both choices (Kiln Home Status and Navigation AC-EXIT-08; technical design, "A run's own Exit Kiln", The control).
    expect(controls.find(one => one.name === "exit")).toMatchObject({ available: true, modes: ["after_current_step", "now"] });
    expect(afterDeliveryText(status().after_delivery, false)).toBe("Pushing the plan: the push session is running.");
    expect(h!.engine.newPhaseControls().find(one => one.name === "continue-with-phases")).toMatchObject({ available: false });
    writeFileSync(gate, "");
    await buildStarted(finishedExecution);
  });

  it("keeps the waiting pull request's command beside the push: when it will show while the push runs, and the command at its stop (Kiln Follow Your Run UI AC-STOP-02, AC-SESSION-03)", async () => {
    const gate = join(tmpdir(), `kiln-push-gate-${process.pid}-${Date.now()}`);
    await finished([{ actions: [{ waitForFile: gate }, ...stopping("I stopped before pushing.").actions] }]);
    // Closed without merging, and the person checked for new phases all the same: it isn't merged, so it still waits for them.
    h!.setPullRequestViews({ "acme/acme-shop#12": recordedPullRequest("closed", { number: 12, base: "develop", url: "https://github.com/acme/acme-shop/pull/12" }) });
    const { result } = await h!.engine.checkCompletedPlan({ press: true });
    // The pull request's session page and the merge's card give the same answer.
    const waiting = () => { const page = buildSnapshot(h!.engine); expect(page.work!.find(card => card.kind === "merge")!.terminal).toEqual(page.sessionTerminals!.pr); return page.sessionTerminals!.pr; };
    const alone = waiting();
    expect(alone).toMatchObject({ kind: "starts_new", command: expect.stringContaining("claude") });
    // The bar and the plan stay the delivered run's beside the push, with the pull request still the person's (AC-JOURNEY-03).
    const place = () => { const { journey, plan } = buildSnapshot(h!.engine); return { fill: journey!.fill, done: journey!.parts.map(part => part.done), audits: plan!.sections[2]!.rows.length, merge: plan!.sections[3]!.rows[0]!.pill }; };
    const before = place();
    expect(before).toMatchObject({ audits: 0, merge: "Needs you" });
    const answer = await pressContinue(result!.proposal!.id);
    const key = (answer as { planPush: string }).planPush;
    try {
      await waitFor(() => pushCalls().length === 1);
      expect(waiting()).toEqual({ kind: "later", line: "Kiln is still working on this PRD. The command shows here once the run stops, pauses, finishes or waits for you." });
      expect(place()).toEqual(before);
      expect(buildSnapshot(h!.engine).header).toMatchObject({ words: "Pushing the plan", beside: { label: "Waiting for you", value: "Reopen #12" } });
    } finally { writeFileSync(gate, ""); }
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    expect(waiting()).toMatchObject({ kind: "starts_new", command: expect.stringContaining("claude") });
    expect(place()).toEqual(before);
    // Nothing planned lies ahead of a delivered run (AC-PARALLEL-02).
    expect(buildSnapshot(h!.engine).workHeading).toBeUndefined();
  });

  it("stops at Needs you when the local base holds another commit, then a reply pushes it too and the build starts", async () => {
    const message = "develop on this machine holds another commit that would be pushed along, c93e1b4 “wip: gift card copy”. Nothing was pushed. Reply to push it too, and the session pushes it with the plan.";
    await finished([stopping(message), pushing(), building]);
    writeFileSync(join(h!.repository, "gift-cards.txt"), "copy\n"); git(h!.sandbox, h!.repository, "add", "gift-cards.txt"); git(h!.sandbox, h!.repository, "commit", "-qm", "wip: gift card copy");
    // An uncommitted edit to this PRD's own document, made before the press (AC-BACK-03).
    const prdDocument = join(h!.repository, directory, "comet-prd.md");
    const edited = `${readFileSync(prdDocument, "utf8")}\n- [ ] **AC-COMET-02** Draft, not committed.\n`;
    writeFileSync(prdDocument, edited);
    const proposal = await offer();
    expect(proposal.commits?.map(commit => commit.onlyDocuments)).toEqual([true, false]);
    const before = remoteHead();
    const finishedExecution = h!.engine.record.executionId!;
    const answer = await pressContinue(proposal.id);
    const key = (answer as { planPush: string }).planPush;
    await waitFor(() => pushCalls().length === 1);
    expect(pushCalls()[0]!.prompt).toContain("wip: gift card copy (touches more than this PRD's documents)");
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    expect(remoteHead()).toBe(before);
    // The existing Needs you page: the last message word for word, Resume and Check again, no Mark complete, carry-on or fresh session (AC-MERGE-06).
    const page = buildSnapshot(h!.engine);
    expect(page.feature.state).toBe("needs_you");
    expect(page.needsYou).toMatchObject({ phaseId: key, kind: "plan_push_check", finalMessage: message });
    // A push stop on a finished run offers Exit Kiln too (Kiln After Delivery AC-EXIT-01).
    expect(page.exit).toMatchObject({ available: true });
    expect(page.needsYou?.checks).toEqual([expect.objectContaining({ name: "origin/develop", passed: false })]);
    expect(h!.engine.markCompleteOffer()).toMatchObject({ offered: false });
    expect(h!.engine.carryOnControl().offered).toBe(false);
    expect(h!.engine.startAgainControl().offered).toBe(false);
    // The terminal command opens that same session, and the stop offers no Continue (no fresh push session).
    const stopped = h!.engine.latestSession(key)!;
    expect(page.needsYou?.resumeCommand).toContain(`claude --resume ${stopped.sessionId}`);
    // On its card, from the main checkout it works in (Kiln Follow Your Run UI AC-STOP-02).
    expect(terminalOffer(h!.engine, key, page)).toMatchObject({ kind: "reopens", command: expect.stringMatching(new RegExp(`^cd ${h!.repository} && claude --resume ${stopped.sessionId}$`)) });
    expect(h!.engine.newPhaseControls().find(one => one.name === "continue-with-phases")).toMatchObject({ available: false });
    expect(afterDeliveryText(status().after_delivery, false)).toBe("Pushing the plan: the push session stopped before pushing the plan; it needs you.");
    // Check again reads origin and keeps the stop.
    expect(await control("check-again")).toMatchObject({ state: "completed", outcome: "completion_checks_failed" });
    expect(h!.engine.stoppedPhaseKey()).toBe(key);

    const reply = await control("reply", { message: "Push it too." });
    expect(reply).toMatchObject({ state: "completed" });
    await buildStarted(finishedExecution);
    expect(pushCalls()).toHaveLength(1);
    // The resume went to the same session with the reply first and the push session's carry-on (AC-MERGE-06).
    const resumed = h!.claudeCalls().find(call => call.prompt.includes("Carry on pushing this PRD's documents"))!;
    expect(resumed.prompt).toContain("Push it too.");
    // Whatever the reply says, the resumed session is told again that the first message's rules on force-pushing and uncommitted work still apply, and the uncommitted edit is untouched (AC-BACK-03).
    expect(resumed.prompt).toContain("Everything in the first message still applies");
    expect(resumed.prompt).toContain("never force-push, never stash, commit, change or discard uncommitted work");
    expect(readFileSync(prdDocument, "utf8")).toBe(edited);
    expect(git(h!.sandbox, h!.repository, "status", "--porcelain", "--", join(directory, "comet-prd.md")).trim()).toBe(`M ${directory}/comet-prd.md`);
    expect(resumed.args).toContain("--resume"); expect(resumed.args).toContain(stopped.sessionId);
    expect(resumed.cwd).toBe(h!.repository);
    expect(remoteHead()).toBe(git(h!.sandbox, h!.repository, "rev-parse", "develop").trim());
  });

  it("stops at Needs you with the refusal word for word when origin's hook refuses the push, origin unchanged (AC-BACK-05)", async () => {
    const refusal = "remote: develop is protected: pushes need a reviewed pull request";
    // The push session pushes for real and the origin's pre-receive hook refuses; its last message quotes the refusal.
    await finished([{ actions: [{ bash: "git push -q origin develop" }, { result: `The push was refused: ${refusal}. Nothing was pushed.` }, { exit: 0 }] }]);
    writeFileSync(join(h!.origin, "hooks", "pre-receive"), `#!/bin/sh\necho "develop is protected: pushes need a reviewed pull request" >&2\nexit 1\n`, { mode: 0o755 });
    const proposal = await offer();
    const before = remoteHead();
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    expect(remoteHead()).toBe(before);
    expect(localHead()).not.toBe(before);
    const page = buildSnapshot(h!.engine);
    expect(page.feature.state).toBe("needs_you");
    expect(page.needsYou).toMatchObject({ phaseId: key, kind: "plan_push_check", finalMessage: `The push was refused: ${refusal}. Nothing was pushed.` });
    expect(h!.engine.record.continuation?.acceptances ?? []).toEqual([]);
    expect(buildCalls()).toEqual([]);
  });

  it("shows the offer with the readiness results that keep Continue unavailable when origin gained a blocking change, starting nothing (AC-BACK-05)", async () => {
    const gate = join(tmpdir(), `kiln-push-gate-${process.pid}-${Date.now()}`);
    await finished([pushing([{ waitForFile: gate }, { bash: "git pull -q --no-rebase --no-edit origin develop" }])]);
    const proposal = await offer();
    expect(proposal.readiness).toBe("ready");
    const finishedExecution = h!.engine.record.executionId!;
    await pressContinue(proposal.id);
    await waitFor(() => pushCalls().length === 1);
    // While the push session works, someone pushes phase 10, which names a repository this machine doesn't have.
    const elsewhere = join(h!.sandbox.root, "elsewhere");
    git(h!.sandbox, h!.sandbox.root, "clone", "-q", "-b", "develop", h!.origin, elsewhere);
    writeFileSync(join(elsewhere, directory, "phase-10-reservations.md"), reservations.replace("## Acceptance criteria covered", "**Repositories:** lending-api\n\n## Acceptance criteria covered"));
    git(h!.sandbox, elsewhere, "add", "-A"); git(h!.sandbox, elsewhere, "commit", "-qm", "docs(comet): add reservations"); git(h!.sandbox, elsewhere, "push", "-q", "origin", "develop");
    writeFileSync(gate, "");
    await waitFor(() => !!h!.engine.record.afterDelivery?.planPushes?.[0]?.closedAt);
    await h!.engine.settled();
    expect(h!.engine.record.executionId).toBe(finishedExecution);
    expect(h!.engine.record.continuation?.acceptances ?? []).toEqual([]);
    const check = h!.engine.record.completedPlanCheck!;
    expect(check).toMatchObject({ status: "blocked", result: { source: { kind: "remote_base" }, added: [{ id: "9" }, { id: "10" }] } });
    expect(check.result?.proposal?.readiness).toBe("blocked");
    expect(check.result?.proposal?.problems).toEqual([expect.stringContaining("names lending-api, which isn’t in ")]);
    expect(h!.engine.newPhaseControls().find(one => one.name === "continue-with-phases")).toMatchObject({ available: false, reason: expect.stringContaining("The offer to continue isn't ready: ") });
    expect(buildCalls()).toEqual([]);
    expect(buildSnapshot(h!.engine).feature.state).toBe("complete");
  });

  it("shows what could not be checked when the check after the push fails, starting nothing (AC-BACK-05)", async () => {
    const gate = join(tmpdir(), `kiln-push-gate-${process.pid}-${Date.now()}`);
    await finished([pushing([{ waitForFile: gate }, { bash: "git pull -q --no-rebase --no-edit origin develop" }])]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    await pressContinue(proposal.id);
    await waitFor(() => pushCalls().length === 1);
    // While the push session works, someone pushes a phase document no plan lists, so the plan after the push can't be read.
    const elsewhere = join(h!.sandbox.root, "elsewhere");
    git(h!.sandbox, h!.sandbox.root, "clone", "-q", "-b", "develop", h!.origin, elsewhere);
    writeFileSync(join(elsewhere, directory, "phase-1a-catalog-fixes.md"), "# Phase 1a: Catalog fixes\n\n## Acceptance criteria covered\nAC-COMET-01\n");
    git(h!.sandbox, elsewhere, "add", "-A"); git(h!.sandbox, elsewhere, "commit", "-qm", "docs(comet): add catalog fixes"); git(h!.sandbox, elsewhere, "push", "-q", "origin", "develop");
    writeFileSync(gate, "");
    await waitFor(() => !!h!.engine.record.afterDelivery?.planPushes?.[0]?.closedAt);
    await h!.engine.settled();
    expect(remoteHead()).toBe(localHead());
    expect(h!.engine.record.afterDelivery!.planPushes![0]!.doneAt).toEqual(expect.any(String));
    expect(h!.engine.record.executionId).toBe(finishedExecution);
    expect(h!.engine.record.continuation?.acceptances ?? []).toEqual([]);
    expect(h!.engine.record.completedPlanCheck).toMatchObject({ status: "failed", errors: ["phase-1a-catalog-fixes.md is phase 1a, but phase-1-catalog.md doesn't list it under ## Split into."] });
    expect(h!.engine.newPhaseControls().find(one => one.name === "continue-with-phases")?.available).toBe(false);
    expect(buildCalls()).toEqual([]);
    expect(buildSnapshot(h!.engine).feature.state).toBe("complete");
  });

  it("is Done when the person pushes by hand during a stop: Check again starts the build without resuming", async () => {
    await finished([stopping("The push was refused: remote rejected develop (protected branch hook declined)."), building]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    expect(buildSnapshot(h!.engine).needsYou?.finalMessage).toBe("The push was refused: remote rejected develop (protected branch hook declined).");
    git(h!.sandbox, h!.repository, "push", "-q", "origin", "develop");
    expect(await control("check-again")).toMatchObject({ state: "completed", outcome: "already_done" });
    await buildStarted(finishedExecution);
    expect(h!.claudeCalls().filter(call => call.prompt.includes("Carry on pushing"))).toEqual([]);
  });

  it("Resume with no reply at a push stop resumes the same session once, which pushes, and the build starts (AC-MERGE-06)", async () => {
    await finished([stopping("The push timed out talking to origin. Nothing was pushed."), pushing(), building]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    const stopped = h!.engine.latestSession(key)!;
    expect(await control("resume")).toMatchObject({ state: "completed" });
    await buildStarted(finishedExecution);
    const resumes = h!.claudeCalls().filter(call => call.args.includes("--resume"));
    expect(resumes).toHaveLength(1);
    expect(resumes[0]!.args).toContain(stopped.sessionId);
    expect(resumes[0]!.prompt).toContain("Carry on pushing this PRD's documents");
    expect(pushCalls()).toHaveLength(1);
    expect(remoteHead()).toBe(localHead());
  });

  it("Resume after a hand push at a push stop is already done: no resume, and the build starts (AC-MERGE-06)", async () => {
    await finished([stopping("The push was refused: remote rejected develop (protected branch hook declined)."), building]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    git(h!.sandbox, h!.repository, "push", "-q", "origin", "develop");
    expect(await control("resume")).toMatchObject({ state: "completed", outcome: "already_done" });
    await buildStarted(finishedExecution);
    expect(h!.claudeCalls().filter(call => call.args.includes("--resume"))).toEqual([]);
    expect(pushCalls()).toHaveLength(1);
  });

  it("shows a refreshed offer for a fresh choice when the push brings in other phases, and nothing starts", async () => {
    const gate = join(tmpdir(), `kiln-push-gate-${process.pid}-${Date.now()}`);
    await finished([pushing([{ waitForFile: gate }, { bash: "git pull -q --no-rebase --no-edit origin develop" }]), { actions: [{ result: "Started phase 9." }, { exit: 0 }] }]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    // While the push session works, someone else pushes phase 10 to origin/develop; the session merges it in.
    await waitFor(() => pushCalls().length === 1);
    const elsewhere = join(h!.sandbox.root, "elsewhere");
    git(h!.sandbox, h!.sandbox.root, "clone", "-q", "-b", "develop", h!.origin, elsewhere);
    writeFileSync(join(elsewhere, directory, "phase-10-reservations.md"), reservations);
    git(h!.sandbox, elsewhere, "add", "-A"); git(h!.sandbox, elsewhere, "commit", "-qm", "docs(comet): add reservations"); git(h!.sandbox, elsewhere, "push", "-q", "origin", "develop");
    writeFileSync(gate, "");
    await waitFor(() => !!h!.engine.record.afterDelivery?.planPushes?.[0]?.closedAt);
    await h!.engine.settled();
    expect(h!.engine.record.executionId).toBe(finishedExecution);
    expect(h!.engine.record.continuation?.acceptances ?? []).toEqual([]);
    const check = h!.engine.record.completedPlanCheck!;
    expect(check).toMatchObject({ status: "available", result: { source: { kind: "remote_base" }, added: [{ id: "9" }, { id: "10" }], followsPush: key } });
    expect(h!.engine.record.afterDelivery!.planPushes![0]).toMatchObject({ doneAt: expect.any(String), closedAt: expect.any(String), refreshedScope: check.result!.proposal!.scopeDigest });
    expect(buildSnapshot(h!.engine).feature.state).toBe("complete");
    // The re-check showed an offer that does not match, so Exit Kiln is offered again (Kiln After Delivery AC-EXIT-01).
    expect(h!.engine.controlView().controls.find(one => one.name === "exit")).toMatchObject({ available: true });
    // A person's acceptance of the refreshed offer carries the push, so the build shows its row.
    const accepted = await pressContinue(check.result!.proposal!.id, "continue-2");
    expect(accepted).toMatchObject({ ok: true });
    const acceptance = h!.engine.record.continuation!.acceptances.find(row => row.state !== "superseded")!;
    expect(readAcceptance(h!.stateDirectory, acceptance.id).planPushKey).toBe(key);
    await buildStarted(finishedExecution);
    expect(h!.claudeCalls()).toHaveLength(2);
    expect(buildSnapshot(h!.engine).phases.find(row => row.id === key)).toMatchObject({ state: "done", executionId: finishedExecution });
  });

  it("is Done, and starts nothing, when the person withdraws the plan by resetting the local base", async () => {
    await finished([stopping("Waiting for you.")]);
    const proposal = await offer();
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    git(h!.sandbox, h!.repository, "reset", "-q", "--hard", remoteHead());
    expect(await control("check-again")).toMatchObject({ state: "completed", outcome: "already_done" });
    await waitFor(() => !!h!.engine.record.afterDelivery?.planPushes?.[0]?.closedAt);
    await h!.engine.settled();
    expect(h!.engine.record.completedPlanCheck).toMatchObject({ status: "unchanged" });
    expect(h!.engine.record.continuation?.acceptances ?? []).toEqual([]);
    expect(buildSnapshot(h!.engine).feature.state).toBe("complete");
  });

  it("starts the build at the next kiln run when Kiln stopped after Done and before its check", async () => {
    await finished([stopping("Waiting for you."), building]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    // The plan reaches origin, and Kiln records Done, then stops before the check that follows.
    git(h!.sandbox, h!.repository, "push", "-q", "origin", "develop");
    const record = JSON.parse(JSON.stringify(h!.engine.record)) as PrdRecord;
    const push = record.afterDelivery!.planPushes![0]!;
    // Closed once its stop has cleared and before Done, the push session is what Kiln stopped before (Kiln Follow Your Run UI AC-JOURNEY-04).
    const { stop } = h!.engine.record.phases[key]!;
    delete h!.engine.record.phases[key]!.stop;
    expect((h!.engine as unknown as { describeStop(): unknown }).describeStop()).toEqual({ text: "Kiln stopped before the push session went on.", grey: "kiln run picks it back up." });
    h!.engine.record.phases[key]!.stop = stop!;
    push.doneAt = new Date().toISOString(); delete record.phases[key]!.stop; record.phases[key]!.doneAt = push.doneAt;
    await h!.engine.stop("sigint");
    writePrdRecord(h!.stateDirectory, record);
    const engine = h!.reopenFromDisk();
    const decision = await engine.decide({ review: true });
    expect(decision).toEqual({ kind: "plan_push_accepting" });
    // The push's session has ended, and its page says when its command will show (Kiln Follow Your Run UI AC-SESSION-03).
    expect(buildSnapshot(engine).sessionTerminals![key]).toEqual({ kind: "later", line: "Kiln is still working on this PRD. The command shows here once the run stops, pauses, finishes or waits for you." });
    // While the push is past Done and its check may start the build, the run is working: its exit offers after the current step and now (Kiln Home Status and Navigation AC-EXIT-08, replacing Kiln After Delivery AC-EXIT-01).
    expect(engine.controlView().controls.find(one => one.name === "exit")).toMatchObject({ available: true, modes: ["after_current_step", "now"] });
    // Closed now, the terminal names the check that is still to come, not the pull request the run is long past (Kiln Follow Your Run UI AC-JOURNEY-04).
    expect((engine as unknown as { describeStop(): unknown }).describeStop()).toEqual({ text: "Kiln stopped while checking for new phases.", grey: "kiln run checks again." });
    expect(formatDecisionLine(decision, engine, terminalColors({}, {}))).toContain("The plan is pushed. Checking for new phases again before starting the build.");
    await engine.continue();
    await buildStarted(finishedExecution);
    expect(engine.record.continuation!.acceptances.filter(row => row.state !== "superseded")).toHaveLength(1);
    expect(engine.commands.all().filter(receipt => receipt.state === "indeterminate")).toEqual([]);
    expect(existsSync(join(h!.repository, ".git"))).toBe(true);
    expect(planPushKey(push.operationId)).toBe(key);
  });
  it("reads the pushed plan again only at Resume Kiln once Kiln stopped waiting for an instruction, across a restart with --resume (Kiln Run It Again AC-HOLD-03)", async () => {
    await finished([stopping("Waiting for you."), building]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    // A review left from an earlier release ends with this press, or it would hold a restart's --resume back.
    h!.engine.record.restartReviewBarrier = { releasedReceiptId: "released", releaseOperationId: "release", state: "ready" };
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    expect(h!.engine.record.restartReviewBarrier).toBeUndefined();
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    git(h!.sandbox, h!.repository, "push", "-q", "origin", "develop");
    const { record } = h!.engine; const push = record.afterDelivery!.planPushes![0]!;
    push.doneAt = new Date().toISOString(); delete record.phases[key]!.stop; record.phases[key]!.doneAt = push.doneAt;
    await stopWaitingFor(h!.engine, h!.stateDirectory);
    const waits = () => {
      expect(h!.engine.record.executionId).toBe(finishedExecution); expect(h!.engine.record.continuation).toBeUndefined();
      const page = buildSnapshot(h!.engine);
      expect(page).toMatchObject({ feature: { state: "complete" }, restartReview: { activityKey: key, action: "start" }, afterDelivery: { planPush: { state: "interrupted", pushed: true } } });
      expect(runWords(page)).toEqual({ kind: "interrupted", label: "Interrupted" });
      expect((page.activities ?? page.phases).find(row => row.id === key)).toMatchObject({ state: "done" });
      expect(buildCalls()).toHaveLength(0);
    };
    waits();
    await h!.engine.stop("sigint");
    const engine = h!.reopenFromDisk();
    expect(await engine.prepare()).toEqual({ ok: true });
    await engine.decide({ resume: true }); await engine.continue(); waits();
    // Pressed before this Kiln has read its agents: reading the pushed plan needs none.
    expect(await control("continue")).toMatchObject({ state: "completed" });
    await buildStarted(finishedExecution);
    expect(engine.record.restartReviewBarrier).toBeUndefined();
  });

  it("waits for usage on the Waiting screen naming Push the plan; its resume reads origin first, so a hand push starts the build without resuming", async () => {
    await finished([refused(), building]);
    atLimit();
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.waitingPhaseKey() === key);
    const page = buildSnapshot(h!.engine);
    expect(page.feature.state).toBe("waiting");
    expect(page.waiting).toMatchObject({ phaseId: key });
    expect(page.header).toMatchObject({ state: "waiting", words: "Waiting for usage", beside: { value: "Nothing needed from you" } });
    // Nothing planned lies ahead of the delivered run (Kiln Follow Your Run UI AC-JOURNEY-03, AC-PARALLEL-02).
    expect([page.workHeading, page.plan!.sections[2]!.rows]).toEqual([undefined, []]);
    expect(afterDeliveryText(status().after_delivery, false)).toBe("Pushing the plan: the push session is waiting for usage.");
    // The Waiting screen of a push session's wait offers Exit Kiln (Kiln After Delivery AC-EXIT-01).
    expect(page.exit).toMatchObject({ available: true });
    git(h!.sandbox, h!.repository, "push", "-q", "origin", "develop");
    expect(await control("resume")).toMatchObject({ state: "completed", outcome: "already_done" });
    await buildStarted(finishedExecution);
    expect(h!.claudeCalls().filter(call => call.args.includes("--resume"))).toEqual([]);
  });

  it("keeps the usage limit on a push session's stop when origin can't be read after it (Kiln Follow Your Run UI AC-STOP-04)", async () => {
    const { actions } = refused();
    await finished([{ actions: [{ bash: "git remote set-url origin /missing.git" }, ...actions] }]);
    atLimit();
    const key = ((await pressContinue((await offer()).id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.record.phases[key]?.stop !== undefined);
    expect(h!.engine.record.phases[key]!.stop!.limit).toMatchObject({ resetsAt: expect.any(String) });
  });

  it("holds the push session's launch for billing at Needs you, pushing nothing, then launches it metered once billing is approved and Check again is pressed (AC-MERGE-05)", async () => {
    await finished([pushing(), building]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const before = remoteHead();
    // The launch environment changed after the run finished: the run's billing limits hold the push session's launch.
    h!.env.KILN_STANDIN_API_ORG = "fixture-api-org"; h!.env.ANTHROPIC_API_KEY = "push-billing-canary";
    await h!.engine.refreshBilling();
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await h!.engine.settled();
    expect(h!.engine.record.billing?.hold).toMatchObject({ phaseKey: key, action: "launch" });
    expect(pushCalls()).toEqual([]);
    expect(remoteHead()).toBe(before);
    const page = buildSnapshot(h!.engine);
    expect(page.feature.state).toBe("needs_you");
    expect(page.afterDelivery!.planPush!.state).toBe("stopped"); expect(saidWorking(h!)).toEqual([]);
    expect(page.afterDelivery!.planPush!.state).toBe("stopped");
    // Its row takes another model, since no agent has run on the one it has (Kiln Follow Your Run UI AC-PLAN-02).
    expect(page.phases.find(row => row.id === key)!.model!.change).toMatchObject({ available: true });
    expect(await h!.engine.changeModel("pull_request", { agentId: "claude_code", model: "sonnet", effort: "low" })).toEqual({ ok: true });
    expect(buildSnapshot(h!.engine).phases.find(row => row.id === key)!.model).toMatchObject({ choice: { modelName: "Sonnet 5.5", effort: "low" } });
    for (const other of ["audits", "preflight", { phase: "1" }] as const) expect(h!.engine.checkModelChange(other, "default"), JSON.stringify(other)).toMatchObject({ ok: false, status: 409 });
    // The push is the next work, then the phases Kiln starts once the plan is pushed (AC-ACCOUNTS-02).
    expect(h!.engine.accountsContext(key, false).next?.name).toBe("the push");
    const { rowsAhead, launchOrder } = h!.engine as unknown as { rowsAhead(): { key: string }[]; launchOrder(rows: { key: string }[], current: string): string[] };
    expect(launchOrder.call(h!.engine, rowsAhead.call(h!.engine), key).filter(one => one === key || /^\d/.test(one))).toEqual([key, "9"]);
    // Billing that refuses the launch refuses a terminal session too, with the reason (Kiln Follow Your Run UI AC-STOP-02).
    expect(terminalOffer(h!.engine, key, page)).toEqual({ kind: "withheld", line: expect.stringMatching(/API/) });
    expect(afterDeliveryText(status().after_delivery, false)).toBe("Pushing the plan: the push session stopped before pushing the plan; it needs you.");

    // A check that couldn't read origin is recorded as one that didn't finish (Kiln Follow Your Run UI AC-WAIVE-01).
    const url = git(h!.sandbox, h!.repository, "config", "remote.origin.url").trim();
    git(h!.sandbox, h!.repository, "remote", "set-url", "origin", join(h!.sandbox.root, "missing.git"));
    await control("check-again");
    expect(h!.engine.record.billing!.hold!.run).toMatchObject({ origin: "recheck", finished: false });
    git(h!.sandbox, h!.repository, "remote", "set-url", "origin", url);

    await h!.engine.billingCommand("approval", { executionId: h!.engine.record.executionId, readingId: h!.engine.billing.view.next!.readingId, kind: "paid", approved: true });
    await control("check-again");
    await waitFor(() => pushCalls().length === 1 && remoteHead() !== before, 30_000);
    const ran = h!.engine.sessionRecord(key, h!.engine.historicalExecution(finishedExecution)!.record.phases[key]!.sessionIds[0]!)!;
    expect(ran.model).toContain("sonnet");
    expect(ran.runs[0]!.billing).toMatchObject({ route: "metered", approved: true });
    expect(remoteHead()).toBe(localHead());
  });

  it("holds a push interrupted by Ctrl+C on the finished page until Resume, which carries on the same session and starts the build", async () => {
    const started = join(tmpdir(), `kiln-push-started-${process.pid}-${Date.now()}`);
    await finished([hanging(started), pushing(), building]);
    const proposal = await offer();
    const finishedExecution = h!.engine.record.executionId!;
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => existsSync(started));
    const session = h!.engine.latestSession(key)!;
    // What the terminal prints names the push, not a phase (Kiln Follow Your Run UI AC-JOURNEY-04).
    expect(await h!.engine.stop("sigint")).toMatchObject({ text: "Interrupted the push session." });
    expect(afterDeliveryText(afterDeliveryFacts(h!.reopenFromDisk().record) as Parameters<typeof afterDeliveryText>[0], false)).toBe("Pushing the plan, interrupted: resume with kiln continue.");

    expect(await kilnRun()).toMatchObject({ kind: "resume", phaseKey: key });
    const page = buildSnapshot(h!.engine);
    expect(page.feature.state).toBe("complete");
    expect(page.afterDelivery!.planPush!.state).toBe("interrupted");
    expect(page.phases.at(-1)).toMatchObject({ id: key, interrupted: true });
    expect(page.header).toMatchObject({ state: "interrupted", words: "Interrupted", beside: { value: "Resume Kiln" } });
    // What the home screen reads of it says the same (Kiln Follow Your Run UI AC-JOURNEY-04).
    expect(runLine(h!.engine, page)).toMatchObject({ working: false, words: { kind: "interrupted", label: "Interrupted" } });
    // Held at the restart review, the push session runs nothing, so Exit Kiln is offered (Kiln After Delivery AC-EXIT-01).
    expect(page.exit).toMatchObject({ available: true });
    expect(h!.engine.record.preflight?.due).toBeUndefined();
    expect(h!.claudeCalls().filter(call => call.args.includes("--resume"))).toEqual([]);

    await control("continue");
    await buildStarted(finishedExecution);
    const resumed = h!.claudeCalls().filter(call => call.args.includes("--resume"));
    expect(resumed).toHaveLength(1);
    expect(resumed[0]!.args).toContain(session.sessionId);
    expect(resumed[0]!.prompt).toContain("Carry on pushing this PRD's documents");
    expect(remoteHead()).toBe(git(h!.sandbox, h!.repository, "rev-parse", "develop").trim());
  });

  it("refuses Resume at a push stop while the main checkout is on another branch, naming it", async () => {
    await finished([stopping("Waiting for you.\n\n```kiln-question\nShall I push it?\n```")]);
    const proposal = await offer();
    const key = ((await pressContinue(proposal.id)) as { planPush: string }).planPush;
    await waitFor(() => h!.engine.stoppedPhaseKey() === key);
    const stop = () => buildSnapshot(h!.engine).work!.find(card => card.key === key)!.stop!;
    expect(stop()).toMatchObject({ question: "Shall I push it?" });
    git(h!.sandbox, h!.repository, "checkout", "-qb", "feature/gift-cards");
    const answer = await h!.engine.resume({});
    expect(answer).toMatchObject({ ok: false, code: "plan_push_folder_not_ready", reason: `Kiln can't push the plan from the main checkout at ${h!.engine.record.repository.mainCheckoutPath}: it is on feature/gift-cards, not develop. Switch it back to develop, then press Resume.` });
    expect(h!.claudeCalls().filter(call => call.args.includes("--resume"))).toEqual([]);
    expect(h!.engine.stoppedPhaseKey()).toBe(key);
    // The question has had its turn: the card now lists what the push lacks (Kiln Follow Your Run UI AC-STOP-01).
    expect(stop().question).toBeUndefined();
    expect(stop().missing!.length).toBeGreaterThan(0);
  });

  it("pushes first through kiln continue-with-phases too, and a later press after the first push closed opens a new key with the first push's facts unchanged", async () => {
    await finished([stopping("Waiting for you."), stopping("Waiting again.")]);
    const proposal = await offer();
    // kiln continue-with-phases submits the journal's continuation acceptance from the command line (control/server.ts).
    const retryToken = h!.engine.controlView().token;
    const answer = h!.engine.commands.submitInternal({ command_id: "cli-continue", execution_id: h!.engine.record.executionId!, status_token: retryToken, action: "continuation-accept", inputs: { proposal_id: proposal.id, via: "command_line" } });
    expect(answer.ok).toBe(true);
    await h!.engine.commands.settled();
    expect(h!.engine.commands.lookup("cli-continue").operation).toMatchObject({ state: "completed", outcome: "plan_push_started" });
    const first = h!.engine.record.afterDelivery!.planPushes![0]!;
    expect(first.via).toBe("command_line");
    const firstKey = planPushKey(first.operationId);
    await waitFor(() => h!.engine.stoppedPhaseKey() === firstKey);
    // A retried kiln continue-with-phases sends the same command id: the saved receipt, no second push or session (AC-BOT-01).
    const retried = h!.engine.commands.submitInternal({ command_id: "cli-continue", execution_id: h!.engine.record.executionId!, status_token: retryToken, action: "continuation-accept", inputs: { proposal_id: proposal.id, via: "command_line" } });
    expect(retried.ok, JSON.stringify(retried)).toBe(true);
    await h!.engine.commands.settled();
    expect(h!.engine.commands.lookup("cli-continue").operation).toMatchObject({ state: "completed", outcome: "plan_push_started" });
    expect(h!.engine.record.afterDelivery!.planPushes).toHaveLength(1);
    expect(h!.engine.record.phases[firstKey]!.sessionIds).toHaveLength(1);
    // The person withdraws the plan by resetting the local base: Check again finds the push Done, and the check that follows finds nothing to build.
    git(h!.sandbox, h!.repository, "reset", "-q", "--hard", remoteHead());
    expect(await control("check-again")).toMatchObject({ outcome: "already_done" });
    await waitFor(() => !!first.closedAt);
    await h!.engine.settled();
    const saved = JSON.stringify(h!.engine.record.afterDelivery!.planPushes![0]);
    // A new phase committed locally: the next Continue opens a new key and a new session.
    commitLocally("phase-9-lending.md", lending, "docs(comet): add lending again");
    const second = ((await pressContinue((await offer()).id, "continue-2")) as { planPush: string }).planPush;
    expect(second).not.toBe(firstKey);
    await waitFor(() => h!.engine.stoppedPhaseKey() === second);
    expect(JSON.stringify(h!.engine.record.afterDelivery!.planPushes![0])).toBe(saved);
    expect(h!.engine.record.phases[second]!.sessionIds).toHaveLength(1);
    expect(h!.engine.record.phases[second]!.sessionIds[0]).not.toBe(h!.engine.record.phases[firstKey]!.sessionIds[0]);
  });
});
