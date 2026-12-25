// Real Git/worktrees and durable engine commands; provider fixtures supplement actual-provider proof.
// A moved base, restart, controller death and uncertain writes are in continuation-recovery.integration.test.ts.
import { existsSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";
import { runFacts } from "./run-facts.js";
import { runKilnCommand } from "../kiln-command.js";
import { runLine } from "../control/run-line.js";
import { createCometContinuation } from "../test-support/comet-continuation-fixture.js";
import { effectiveAudit } from "../audit/workflow.js";
import { saveSettings } from "../models/model-defaults-edit.js";
import type { Harness } from "../test-support/engine-harness.js";
import { landingSession, pullRequestSession, waitFor } from "../test-support/engine-harness.js";
import { writeSettings } from "../test-support/model-choices.js";
import { git } from "../test-support/git-repositories.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { formatSummaryLine } from "../underway-output.js";
import { terminalColors } from "../terminal-output.js";
import { readPrdRecord, SCHEMA_VERSION, writePrdRecord, writeSessionRecord } from "../state/records.js";
import { newRequirements } from "../requirements/stages.js";
import { continuationFixture, reviewContinuationSpending } from "../test-support/continuation-execution-fixture.js";
let h: Harness;
afterEach(async () => { vi.restoreAllMocks(); await h?.engine.stop("sigint"); await h?.cleanup(); });
const { fixture, request } = continuationFixture(() => h, next => { h = next; });

it("accepts once from current bases, archives earlier completion and starts a fresh phase conversation", async () => {
  await fixture();
  h.engine.record.requirementsBefore = [{ key: "phase-split#1", title: "Phase plan", skill: "phase-split" }];
  // Kiln ran one requirements stage of its own in that run.
  const refined = { sessionId: "earlier-stage", phaseId: "req-refine-1", startedAt: "2026-10-01T08:00:00.000Z", endedAt: "2026-10-01T08:25:00.000Z" };
  h.engine.record.requirements = { ...newRequirements(), phase: "closed", stages: [{ activityId: "refine-1", key: "autonomous-prd-refinement#1", task: "stage", ran: [{ skill: "autonomous-prd-refinement", title: "Refine the PRD" }], reaches: [], pushedSha: "0".repeat(40), startedAt: refined.startedAt }] };
  // A session of its own worked feedback in after it.
  const worked = { sessionId: "earlier-feedback", phaseId: "req-fb-1", startedAt: "2026-10-01T08:30:00.000Z", endedAt: "2026-10-01T08:40:00.000Z" };
  h.engine.record.requirements.stages.push({ activityId: "fb-1", key: "kiln:feedback#1", task: "feedback", ran: [], reaches: [], pushedSha: "1".repeat(40), startedAt: worked.startedAt });
  h.engine.record.requirements.feedback.push({ id: "m1", operationId: "op-m1", text: "Count crates too.", at: worked.startedAt, state: "applied", appliedAt: worked.endedAt, appliedCommit: "1".repeat(40), appliedBy: "fb-1" } as never);
  h.engine.record.journey = { furthest: 1 };
  // Phase 7 was finished past a check its person waived.
  const ran = { sessionId: "earlier-phase-7", phaseId: "7", startedAt: "2026-10-01T09:00:00.000Z", endedAt: "2026-10-01T09:48:00.000Z" };
  for (const one of [ran, refined, worked]) writeSessionRecord(h.stateDirectory, { schemaVersion: SCHEMA_VERSION, sessionId: one.sessionId, phaseId: one.phaseId, kind: "phase", agentId: "claude_code", createdAt: one.startedAt, model: "opus", modelDisplayName: "Opus", workingDirectory: h.repository, sleeps: [], steps: [], runs: [{ cause: "launch", startedAt: one.startedAt, endedAt: one.endedAt, exitCode: 0 }] });
  h.engine.record.phases[refined.phaseId] = { doneAt: refined.endedAt, sessionIds: [refined.sessionId], finishedByPerson: false, repositories: {} };
  h.engine.record.phases[worked.phaseId] = { doneAt: worked.endedAt, sessionIds: [worked.sessionId], finishedByPerson: false, repositories: {} };
  h.engine.record.phases["7"] = { doneAt: h.engine.record.completedAt!, sessionIds: [ran.sessionId], finishedByPerson: true, outsideConfirmations: [], repositories: {}, completionChecks: [{ name: "Closed", passed: true, facts: [] }, { name: "Pushed", passed: true, waived: true, facts: [] }] } as unknown as (typeof h.engine.record.phases)[string];
  // Phase 5 was marked done past its open document, and phase 4 left out under a waived plan problem.
  const reopened = (id: string) => { const row = h.engine.record.plan!.find(one => one.id === id)!; row.closed = false; };
  h.engine.record.phases["5"] = structuredClone(h.engine.record.phases["7"]);
  h.engine.record.phases["4"] = { sessionIds: [], finishedByPerson: false, repositories: {}, skippedByWaiver: "waiver-4" } as unknown as (typeof h.engine.record.phases)[string];
  const old = structuredClone(h.engine.record);
  let settingsChange: ReturnType<Engine["changeSettings"]> | undefined;
  const off = h.engine.onChange(() => { if (h.engine.settingUp && !settingsChange) settingsChange = h.engine.changeSettings({ keepAwake: !old.settings.keepAwake }); });
  const check = await h.engine.checkCompletedPlan();
  expect(check.status).toBe("available");
  const body = request(check.result!.proposal!.id, "continue-once");
  const answer = await h.engine.continuationCommand("accept", body);
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await reviewContinuationSpending(h.engine);
  off(); expect(await settingsChange).toMatchObject({ ok: false, reason: expect.stringContaining("preparing") });
  expect(h.engine.record.settings.keepAwake).toBe(old.settings.keepAwake);
  expect(h.engine.record.executionId).not.toBe(old.executionId);
  expect(h.engine.record.completedAt).toBeUndefined();
  expect(h.engine.record.continuation?.executions).toHaveLength(1);
  expect(h.engine.historicalExecution(old.executionId!)?.record.completedAt).toBe(old.completedAt);
  expect(h.engine.historicalExecution(old.executionId!)?.record.pullRequests).toEqual(old.pullRequests);
  expect(h.engine.historicalExecution(old.executionId!)?.record.developmentAuthorization).toEqual(old.developmentAuthorization);
  expect(h.engine.record.phases.pr).toBeUndefined();
  expect(h.engine.record.completionAudits).toMatchObject({ policy: "required", activities: [] });
  expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: false, grants: [] });
  expect(git(h.sandbox, h.engine.record.settings.worktreePath, "rev-parse", "HEAD").trim()).toBe(check.result!.proposal!.repositories[0]!.baseRevision);
  expect(h.claudeCalls()).toHaveLength(1);
  // The earlier run's Requirements rows stay in the plan, and the bar starts again from this run's own work (Kiln Follow Your Run UI AC-PLAN-01, AC-JOURNEY-03).
  const drawn = buildSnapshot(h.engine);
  expect(drawn.plan!.sections[0]).toMatchObject({ done: true, rows: [{ title: "Phase plan", doneBefore: true }, { title: "Refine the PRD", state: "done" }] });
  // That run's finished feedback session is still opened from the row it follows, in that run (AC-SESSION-01).
  expect(drawn.endedStages).toMatchObject([{ activityId: "fb-1", key: "kiln:feedback#1", execution: old.executionId, details: { sessionId: "earlier-feedback" } }]);
  expect(drawn.plan!.requirementRows!.find(row => row.activityId === "refine-1")).toMatchObject({ execution: old.executionId, feedback: [{ session: "req-fb-1" }] });
  expect(drawn.journey!.fill).toBeLessThan(0.75);
  // Kiln refined the PRD in that run and never the design, as the tab and a command both say (AC-MODELS-04).
  const { requirements, refining_design: refining } = h.engine.modelsTab.view().table!.rows;
  expect([requirements.reason, refining.reason]).toEqual(["Done", "Done before Kiln"]);
  let said = "";
  const write = (text: string) => said += text;
  expect(await runKilnCommand(["model-defaults", "set", "--row", "refining-design", "--first-agent", "claude_code", "--first-model", "sonnet", "--first-effort", "low", "--prd", h.engine.record.prdDirectory!, "--json"], { cwd: h.engine.record.settings.worktreePath, env: h.env, stdout: { write }, stderr: { write } }), said).not.toBe(0);
  expect(JSON.parse(said).errors).toEqual([expect.objectContaining({ code: "setting_fixed", message: expect.stringContaining("Done before Kiln") })]);
  // What was waived in the earlier run still stands on its row (AC-PLAN-04).
  expect(drawn.phases.find(row => row.id === "7")).toMatchObject({ state: "done", waivedChecks: 1 });
  expect(drawn.phases.find(row => row.id === "6")?.waivedChecks).toBeUndefined();
  // Both are over in this run too, whatever their documents say, with nothing to change on them.
  for (const id of ["4", "5"]) reopened(id);
  const carried = buildSnapshot(h.engine).phases;
  expect(carried.find(row => row.id === "5")).toMatchObject({ state: "done", waivedChecks: 1 });
  expect(carried.find(row => row.id === "4")).toMatchObject({ state: "done", skippedByWaiver: true });
  // The terminal counts all eight the same way.
  expect(formatSummaryLine(h.engine, terminalColors({ isTTY: false }, {}))).toContain("8 of 15 phases done");
  for (const id of ["4", "5"]) expect(carried.find(row => row.id === id)!.model?.change?.available ?? false, id).toBe(false);
  // Its session page says how long it ran, and so does the stage's (Kiln Follow Your Run UI AC-SESSION-01).
  expect(drawn.phases.find(row => row.id === "7")?.timing).toMatchObject({ runningMs: 48 * 60_000 });
  expect(drawn.plan!.sections[0]!.rows[1]!.timing).toMatchObject({ runningMs: 25 * 60_000 });
  expect(h.engine.record.phases["9"]?.sessionIds).toHaveLength(1);
  expect((await h.engine.continuationCommand("accept", body)).ok).toBe(true);
  expect((await h.engine.continuationCommand("accept", { ...body, commandId: "same-proposal-second-id" })).ok).toBe(true);
  expect(h.engine.record.continuation?.executions).toHaveLength(1); expect(h.claudeCalls()).toHaveLength(1);
});

it("opens the rows the new phases use while they are offered, starts them on what the rows then say, and fixes every row once accepted (Kiln Follow Your Run UI AC-SETTINGS-01, AC-MODELS-04, AC-DEFAULTS-01)", async () => {
  await fixture();
  const { engine } = h;
  const reasons = (at = h.engine) => Object.fromEntries(at.settingsTab.rows().map(row => [row.key, row.reason ?? "open"]));
  const models = (at = h.engine) => Object.fromEntries(Object.entries(at.modelsTab.view().table!.rows).map(([key, row]) => [key, row.reason ?? "open"]));
  // Finished: nothing can change, and the line says what the PRD ran with.
  expect(reasons()).toMatchObject({ phases_at_once: "Done", extra_steps: "Done", delivery_audit_loops: "Done", test_audit_loops: "Done" });
  expect(engine.settingsTab.view()).toMatchObject({ standing: "closed", canSave: false });
  expect(engine.modelsTab.view().standing).toBe("closed");
  expect(await engine.changeSettings({ phasesRun: { choice: "in_parallel", atMost: 2 } })).toMatchObject({ ok: false, code: "setting_fixed" });

  const check = await engine.checkCompletedPlan();
  const { id } = check.result!.proposal!;
  expect(reasons()).toMatchObject({ early_review: "Done before Kiln", phases_at_once: "open", extra_steps: "open", delivery_audit_loops: "open", test_audit_loops: "open", pull_request: "open", resume_after_usage_limit: "open", early_merges: "Off until the new phases have started", branch: "The new phases start on a new branch from the base" });
  expect(models()).toEqual({ requirements: "Done before Kiln", refining_design: "Done before Kiln", demanding: "open", standard: "open", mechanical: "open", preflight: "open", audits: "open", pull_request: "open" });
  expect(engine.modelsTab.view().standing).toBe("defaults");
  // The figures are for the offered phases, which are the ones left to start.
  expect(engine.phasesAtOnce()).toMatchObject({ basis: "remaining", carryingOn: [] });
  expect(engine.phasesAtOnce()[2].groups.flat().sort()).toEqual(check.result!.added.map(phase => phase.id).sort());
  expect(await engine.changeSettings({ phasesRun: { choice: "in_parallel", atMost: 2 } }, { deliveryLimit: 0 })).toEqual({ ok: true });
  expect(engine.settingsTab.view()).toMatchObject({ standing: "own", canSave: true, canGoBack: true, newPhases: true });
  // Merging automatically, turned on now, is for the new phases' pull request, never the finished one.
  expect(await engine.changeSettings({ autoMerge: true })).toEqual({ ok: true });
  expect(engine.settingsTab.rows().find(row => row.key === "pull_request")).toMatchObject({ value: true });
  expect(engine.record.autoMergeNextRun).toBe(true);
  const sonnet = { agentId: "claude_code" as const, family: "sonnet", effort: "low" };
  expect(saveSettings(engine.settingsPaths, "this_prd", { rows: Object.fromEntries((["demanding", "standard", "mechanical"] as const).map(row => [row, { first: sonnet }])) }, engine.modelContext.lists)).toMatchObject({ ok: true });
  engine.modelChoicesChanged();

  // Neither change makes the acceptance refuse the offer as a changed plan; every row is fixed until the new run starts.
  let accepted: { settings: Record<string, string>; models: Record<string, string>; answer: ReturnType<Engine["changeSettings"]> } | undefined;
  const off = engine.onChange(() => { if (engine.settingUp && !accepted) accepted = { settings: reasons(), models: models(), answer: engine.changeSettings({ keepAwake: false }) }; });
  const answer = await engine.continuationCommand("accept", request(id, "continue-with-changes"));
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await engine.settled(); off();
  expect(accepted!.settings).toMatchObject({ phases_at_once: "Set until the new phases start", pull_request: "Set until the new phases start" });
  expect(accepted!.models).toMatchObject({ standard: "Set until the new phases start", requirements: "Done before Kiln" });
  expect(await accepted!.answer).toMatchObject({ ok: false });

  // The new run has them, and its own rows to change; what the requirements ran with stays.
  expect(engine.record.settings).toMatchObject({ phasesRun: { max: 2 }, auditLoops: { deliveryLimit: 0 }, autoMerge: true });
  expect(engine.record).not.toHaveProperty("autoMergeNextRun");
  // It runs on a new branch, whichever the finished run did, so its base branch is still named as such (AC-SAME-01).
  expect(buildSnapshot(engine).settings.startedOn).toBe("new");
  const { args } = h.claudeCalls()[0]!;
  expect(args.slice(args.indexOf("--model"), args.indexOf("--model") + 2)[1]).toContain("sonnet");
  expect(reasons()).toMatchObject({ phases_at_once: "open", early_merges: "open", branch: "Set when the run started" });
  expect(models()).toMatchObject({ requirements: "Done before Kiln", standard: "open", audits: "open" });
});

it("follows the person's defaults again when the offer that had opened its rows goes away (Kiln Follow Your Run UI AC-DEFAULTS-03)", async () => {
  await fixture();
  const { engine } = h;
  await engine.checkCompletedPlan();
  // It has models of its own: the one row changed here comes back to the defaults, and another, never touched here, no longer matches them.
  const choice = (family: string) => ({ first: { agentId: "claude_code" as const, family, effort: "low" as const } });
  const mine = (family: string) => { expect(saveSettings(engine.settingsPaths, "this_prd", { rows: { mechanical: choice(family) } }, engine.modelContext.lists)).toMatchObject({ ok: true }); engine.modelChoicesChanged(); };
  mine("opus");
  writeSettings(h.env, { rows: { mechanical: choice("sonnet"), standard: choice("haiku") } });
  mine("sonnet");
  const own = engine.settingsPaths.settingsPath;
  expect([existsSync(own), engine.modelsTab.view().standing]).toEqual([true, "own"]);
  // The next check finds nothing new, so the row that differs can't change any more.
  delete engine.record.completedPlanCheck!.result;
  (engine as unknown as { save(): void }).save();
  await vi.waitFor(() => expect(existsSync(own)).toBe(false));
});

it("while Continue sets up its build, offers only the two exits of a working run and refuses the one Exit Kiln pressed anyway (Kiln Home Status and Navigation AC-EXIT-08, replacing Kiln After Delivery AC-EXIT-01)", async () => {
  await fixture();
  const reason = "The run is working. Choose Exit after the current step or Exit now.";
  expect(h.engine.exitControl()).toEqual({ available: true });
  expect(h.engine.exitModes()).toEqual(["nothing_working"]);
  let seen: { control: ReturnType<Engine["exitControl"]>; modes: ReturnType<Engine["exitModes"]>; listed: unknown; press: { ok: boolean; errors?: { code: string; message: string }[] } } | undefined;
  const off = h.engine.onChange(() => {
    if (!h.engine.settingUp || seen) return;
    const control = h.engine.exitControl(); const listed = h.engine.controlView().controls.find(one => one.name === "exit");
    seen = { control, modes: h.engine.exitModes(), listed, press: { ok: true } };
    seen.press = h.engine.commands.submit({ command_id: "exit-during-setup", execution_id: h.engine.record.executionId!, status_token: h.engine.controlView().token, action: "exit", inputs: { via: "command_line" } }) as { ok: boolean; errors?: { code: string; message: string }[] };
  });
  const check = await h.engine.checkCompletedPlan();
  const answer = await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "continue-exit"));
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await h.engine.settled(); off();
  expect(seen).toBeDefined();
  expect(seen!.control).toEqual({ available: true });
  expect(seen!.modes).toEqual(["after_current_step", "now"]);
  expect(seen!.listed).toMatchObject({ available: true, modes: ["after_current_step", "now"] });
  expect(seen!.press.ok).toBe(false);
  expect(seen!.press.errors?.[0]).toMatchObject({ code: "exit_unavailable", message: reason });
  // Nothing ended: the build Continue started runs its first phase.
  expect(h.engine.exitControl().reason).not.toBe("Kiln is exiting.");
  expect(h.engine.record.phases["9"]?.sessionIds).toHaveLength(1);
});

// Catches a preparing continuation's home line saying "Setting up the worktree…" with the finished run's original start as its time.
it("while Continue prepares its work, the status line gives the page's words since preparation began (Kiln Home Status and Navigation AC-GROUP-03)", async () => {
  await fixture();
  const { statusProjection } = await import("../control/projection.js");
  const { readWork } = await import("../control/private-state.js");
  const { stateRoot } = await import("../state/state-files.js");
  const originalStart = h.engine.record.startedAt;
  let seen: { line: unknown; stop: unknown; since?: string } | undefined;
  const off = h.engine.onChange(() => {
    if (!h.engine.settingUp || seen) return;
    seen = { line: (statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine) as { line?: unknown }).line, stop: (h.engine as unknown as { describeStop(): unknown }).describeStop(), ...(h.engine.preparingSince ? { since: h.engine.preparingSince } : {}) };
  });
  const check = await h.engine.checkCompletedPlan();
  const before = new Date().toISOString();
  expect((await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "continue-line"))).ok).toBe(true);
  await h.engine.settled(); off();
  expect(seen?.since && seen.since >= before).toBe(true);
  expect(seen!.line).toEqual({ working: true, held: false, paused: false, words: { kind: "setting_up", label: "Preparing additional work" }, doing: { text: "Preparing additional work", since: seen!.since } });
  expect(seen!.since).not.toBe(originalStart);
  // Closed meanwhile, the terminal says what Kiln was doing, never that the run is complete (Kiln Follow Your Run UI AC-JOURNEY-04).
  expect(seen!.stop).toEqual({ text: "Kiln stopped while preparing the new phases.", grey: "kiln run goes on with it." });
});

it("carries no merge permission into the execution Continue starts: the earlier merge stays with its own delivery (Kiln After Delivery AC-MERGE-02)", async () => {
  await fixture();
  // The finished execution's merge, pressed and done, as its record keeps it.
  const pressed = { operationId: "earlier-merge-press", requestedAt: "2026-10-02T10:00:00Z", via: "browser" as const, pullRequests: (h.engine.record.pullRequests ?? []).map(({ repository, number }) => ({ repository, number })), pressHeads: [], doneAt: "2026-10-02T10:20:00Z", closedAt: "2026-10-02T10:20:00Z" };
  h.engine.record.afterDelivery = { ...(h.engine.record.afterDelivery ?? { pullRequests: [] }), merge: pressed };
  writePrdRecord(h.stateDirectory, h.engine.record);
  const oldId = h.engine.record.executionId!;
  expect(h.engine.mergeControl().reason).toBe("A merge session was already started for this delivery.");
  const check = await h.engine.checkCompletedPlan();
  expect((await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "continue-after-merge"))).ok).toBe(true);
  await h.engine.settled();
  expect(h.engine.record.executionId).not.toBe(oldId);
  // The new execution holds no merge activity and no press; its own finished delivery will be offered afresh.
  expect(h.engine.record.afterDelivery?.merge).toBeUndefined();
  expect(readPrdRecord(h.stateDirectory)!.afterDelivery?.merge).toBeUndefined();
  expect(h.engine.mergeControl().reason).not.toBe("A merge session was already started for this delivery.");
  expect(JSON.stringify(h.engine.record.settings)).not.toContain("merge");
  expect(h.engine.historicalExecution(oldId)!.record.afterDelivery!.merge).toEqual(pressed);
});

it("keeps a phase finished before Continue closed in the build Continue started, while its own phases still get their checks (Kiln After Delivery AC-BACK-01)", async () => {
  await fixture();
  const { landingSession } = await import("../test-support/engine-harness.js");
  const { COMET_DIRECTORY, cometPhase } = await import("../test-support/comet-continuation-fixture.js");
  const { buildSnapshot } = await import("./snapshot.js");
  const { writeFileSync } = await import("node:fs");
  // Phase 9's session also removes finished phase 3's Closed line; phase 10's reopens phase 9, which this build finished.
  const reopen = (id: number, extra = "") => ({ write: { path: `${COMET_DIRECTORY}/phase-${id}-catalog.md`, content: cometPhase(id) + extra } });
  const landing = (file: string, write: object) => { const session = landingSession(file); session.actions.splice(1, 0, write as never); return session; };
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [landing("capability-9.txt", reopen(3)), landing("capability-10.txt", reopen(9, "\n## Phase dependencies\n8.\n"))] }));
  const check = await h.engine.checkCompletedPlan();
  expect((await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "continue-carried"))).ok).toBe(true);
  await reviewContinuationSpending(h.engine);
  expect(h.engine.record.continuationBaselineId).toMatch(/^[a-f0-9]{64}$/);
  // Phase 3 counts as closed whatever its document says: never launched, shown done, no reopened-phase stop.
  expect(h.engine.record.phases["9"]?.doneAt).toBeDefined();
  expect(h.engine.record.plan?.find(phase => phase.id === "3")?.closed).toBe(true);
  expect(buildSnapshot(h.engine).phases.find(row => row.id === "3")?.state).toBe("done");
  expect(h.engine.record.phases["3"]).toBeUndefined();
  expect(h.claudeCalls().map(call => call.prompt).filter(prompt => /Phase 3\b/.test(prompt))).toEqual([]);
  // Phase 9 was built by this execution: removing its Closed line stops the plan read as before.
  expect(h.engine.record.phases["10"]?.sessionIds.length).toBe(1);
  expect(h.engine.record.planReconciliation?.check).toMatchObject({ status: "failed", problem: expect.stringContaining("Phase 9 (phase-9-catalog.md) was reopened.") });
  expect(h.engine.record.planReconciliation?.check?.problem).not.toContain("Phase 3");
}, 120_000);

it.skipIf(process.platform !== "darwin")("starts preparation while holding dependent implementation until independent verification", async () => {
  const f = await fixture(false);
  const { writeFileSync, chmodSync } = await import("node:fs"); const { join } = await import("node:path");
  const { COMET_DIRECTORY, cometPhase } = await import("../test-support/comet-continuation-fixture.js");
  git(h.sandbox, h.repository, "checkout", "-q", "wt/catalog-accessibility");
  writeFileSync(join(h.repository, "validate"), "#!/bin/sh\nexit 0\n"); chmodSync(join(h.repository, "validate"), 0o755);
  git(h.sandbox, h.repository, "add", "validate"); git(h.sandbox, h.repository, "commit", "-qm", "test: validation script");
  const sha = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
  git(h.sandbox, h.repository, "checkout", "-q", "develop");
  f.write("phase-9-catalog.md", cometPhase(9) + `\n## Phase dependencies\n8.\n\n## Phase-specific notes\nFirst step: merge Phase 8. Merge the local branch \`wt/catalog-accessibility\` at \`${sha}\` into this phase's branch before building.\n\nVerify before building: run \`./validate\`.\n`);
  git(h.sandbox, h.repository, "add", COMET_DIRECTORY); git(h.sandbox, h.repository, "commit", "-qm", "test: planned preparation"); f.publish();
  const check = await h.engine.checkCompletedPlan(); expect(check.status).toBe("available");
  expect(check.result!.proposal!.prerequisites.find(row => row.phaseId === "8")?.status).toBe("preparation_available");
  expect(await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "prep-not-yet-verified"))).toMatchObject({ ok: true });
  await reviewContinuationSpending(h.engine);
  expect(h.engine.record.preparation?.stage).toBe("preparation"); expect(h.claudeCalls()).toHaveLength(1);
  expect(h.engine.latestSession("9")?.runs).toHaveLength(1);
  expect(h.engine.record.phases["9"]?.doneAt).toBeUndefined();
});

it("prepares every repository from its current base and retains a collision for an exact retry", async () => {
  const f = await fixture();
  const { createGithubOrigin, createRepository } = await import("../test-support/git-repositories.js");
  const { writeFileSync, mkdirSync, renameSync, readFileSync } = await import("node:fs"); const { join } = await import("node:path");
  const { COMET_DIRECTORY } = await import("../test-support/comet-continuation-fixture.js");
  const origin = createGithubOrigin(h.sandbox, "fictional", "lending-api"); const repository = createRepository(h.sandbox, "lending-api", origin.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  git(h.sandbox, repository, "push", "-q", "origin", "develop");
  const path = join(h.repository, COMET_DIRECTORY, "phase-9-catalog.md"); writeFileSync(path, readFileSync(path, "utf8").replace("\n\n## Acceptance", "\n\n**Repositories:** lending-api\n\n## Acceptance"));
  git(h.sandbox, h.repository, "add", COMET_DIRECTORY); git(h.sandbox, h.repository, "commit", "-qm", "test: add lending repository"); f.publish();
  writeFileSync(join(h.repository, "unrelated-user-work.txt"), "Keep this unrelated user work.\n");
  const check = await h.engine.checkCompletedPlan(); expect(check.status, JSON.stringify(check)).toBe("available");
  expect(check.result!.proposal!.repositories).toHaveLength(2);
  // Allow early merges asks about the run the new phases start, so it names the repository only they use (Kiln Follow Your Run UI AC-SETTINGS-04).
  expect(h.engine.mergeBranches().map(one => [one.label, one.target?.baseBranch, one.setUp])).toEqual([["comet-library", "develop", true], ["lending-api", "develop", false]]);
  // Inject a real occupied path after durable acceptance, before setup. No Git result is faked.
  const { vi } = await import("vitest");
  const save = (h.engine as unknown as { save(): void }).save.bind(h.engine);
  let occupied: string | undefined;
  const checkpoint = vi.spyOn(h.engine as unknown as { save(): void }, "save").mockImplementation(() => {
    save();
    const row = h.engine.record.continuation?.acceptances.at(-1);
    if (row && !occupied && h.engine.continuationAcceptance(row.id)!.repositories.some(repo => repo.name === "comet-library" && repo.ready)) {
      const { repositories } = h.engine.continuationAcceptance(row.id)!;
      occupied = repositories.find(repo => repo.name === "lending-api")!.worktreePath;
      mkdirSync(occupied, { recursive: true }); writeFileSync(join(occupied, "user.txt"), "Do not replace me.\n");
    }
  });
  try { expect((await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "multi-collision"))).ok).toBe(true); await h.engine.settled(); }
  finally { checkpoint.mockRestore(); }
  const acceptance = h.engine.continuationAcceptance()!;
  expect(acceptance.state, JSON.stringify({ acceptance, fault: h.engine.commands.fault, events: h.events })).toBe("blocked"); expect(h.claudeCalls()).toHaveLength(0);
  // The home screen is told the preparation stopped, so its line says so (Kiln Follow Your Run UI AC-JOURNEY-04).
  expect(runLine(h.engine, buildSnapshot(h.engine))).toMatchObject({ working: false, preparation_stopped: true });
  expect(readFileSync(join(occupied!, "user.txt"), "utf8")).toBe("Do not replace me.\n");
  renameSync(occupied!, `${occupied!}-preserved-user-work`);
  const answer = await h.engine.continuationCommand("retry", { acceptanceId: acceptance.id, commandId: "retry-owned-setup", executionId: acceptance.completedExecutionId, statusToken: h.engine.controlView().token });
  expect(answer.ok, JSON.stringify(answer)).toBe(true); await reviewContinuationSpending(h.engine);
  expect(h.engine.record.executionId).toBe(acceptance.newExecutionId); expect(h.engine.record.repositories).toHaveLength(2); expect(h.claudeCalls()).toHaveLength(1);
  for (const repo of h.engine.record.repositories) expect(git(h.sandbox, repo.worktreePath, "rev-parse", "HEAD").trim()).toBe(check.result!.proposal!.repositories.find(row => row.name === repo.name)!.baseRevision);
  expect(readFileSync(join(h.repository, "unrelated-user-work.txt"), "utf8")).toBe("Keep this unrelated user work.\n");
});

it("requires fresh billing authority and carries no earlier paid approval into the new execution", async () => {
  await fixture();
  h.env.ANTHROPIC_API_KEY = "synthetic-continuation-billing-canary";
  await h.engine.refreshBilling(); await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.pending);
  const { BILLING_CONTRACT } = await import("../billing/contract.js");
  const { writePrdRecord } = await import("../state/records.js");
  const oldId = h.engine.record.executionId!;
  h.engine.record.billing!.approval = { executionId: oldId, contextFingerprint: h.engine.record.billing!.current!.fingerprint, approvedAt: "2026-10-01T10:00:00Z", contractVersion: BILLING_CONTRACT };
  h.engine.record.billing!.current!.summary.approved = true;
  writePrdRecord(h.stateDirectory, h.engine.record);
  const check = await h.engine.checkCompletedPlan();
  expect(h.engine.record.billing!.approval).toBeDefined();
  expect((await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "fresh-billing"))).ok).toBe(true);
  await h.engine.settled();
  expect(h.engine.record.billing?.approval).toBeUndefined(); expect(h.engine.record.billing?.hold).toBeDefined(); expect(h.claudeCalls()).toHaveLength(0);
  expect(h.engine.historicalExecution(oldId)!.record.billing!.approval!.executionId).toBe(oldId);
  expect(h.engine.latestSession("9")?.runs).toHaveLength(0);
});

it("offers Not now and a fresh choice in the real browser, then retains readable legacy delivery history", async () => {
  const f = await fixture();
  const { writeFileSync } = await import("node:fs"); const { join } = await import("node:path");
  const { writeSessionRecord, writePrdRecord, SCHEMA_VERSION } = await import("../state/records.js");
  const { sessionFiles } = await import("../session/claude-session.js");
  const legacy = { schemaVersion: SCHEMA_VERSION, sessionId: "historical-final-session", phaseId: "pr", kind: "pull_request" as const, agentId: "claude_code" as const, createdAt: "2026-10-01T11:00:00Z", model: "opus", modelDisplayName: "Opus", workingDirectory: h.repository, runs: [{ startedAt: "2026-10-01T11:00:00Z", endedAt: "2026-10-01T12:00:00Z", cause: "launch" as const }], sleeps: [], steps: [] };
  writeSessionRecord(h.stateDirectory, legacy); h.engine.record.phases.pr!.sessionIds.push(legacy.sessionId); writePrdRecord(h.stateDirectory, h.engine.record);
  writeFileSync(sessionFiles(h.stateDirectory, legacy).output, Array.from({ length: 205 }, (_, index) => JSON.stringify({ line: index + 1, at: legacy.createdAt, source: "claude", text: index === 0 ? "Beginning of earlier conversation." : "Earlier Comet final delivery output." })).join("\n") + "\n");
  const oldId = h.engine.record.executionId!;
  const { startFixtureController } = await import("../test-support/controller-server.js"); const { launchChrome } = await import("../test-support/headless-chrome.js");
  const hosted = await startFixtureController({ engine: h.engine, folderName: "library-catalog", featureName: "Comet Library", token: h.engine.record.token });
  const chrome = await launchChrome();
  const origin = new URL(hosted.server.address).origin;
  const get = async (path: string) => fetch(origin + path, { headers: { "X-Kiln-Token": h.engine.record.token } });
  try {
    for (const width of [1200, 390]) {
      const loaded = h.engine.record.completedPlanCheck?.attemptedAt;
      const page = await chrome.open(hosted.server.address, { width, height: 1100 });
      try {
        const button = (label: string) => `Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === ${JSON.stringify(label)})`;
        // Every page load runs one check (Kiln After Delivery "The Delivery Reading"); let it finish first.
        await waitFor(() => h.engine.record.completedPlanCheck?.attemptedAt !== loaded && !h.engine.checking);
        await page.waitFor(`${button("Continue with 7 phases")} && !${button("Continue with 7 phases")}.disabled`);
        await page.evaluate(`${button("Not now")}.click()`);
        await page.waitFor("document.body.innerText.includes('Additional work is available when you are ready.')");
        expect(h.claudeCalls()).toHaveLength(0);
        await page.evaluate(`${button("Show continuation offer")}.click()`);
        await page.waitFor(`${button("Continue with 7 phases")} && !${button("Continue with 7 phases")}.disabled`);
        expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
        writeFileSync(`/tmp/kiln-continuation-offer-${width}.png`, await page.screenshot());
        if (width === 390) {
          writeFileSync(join(h.repository, "new-base.txt"), "Fresh delivery prerequisite.\n"); git(h.sandbox, h.repository, "add", "new-base.txt"); git(h.sandbox, h.repository, "commit", "-qm", "test: stale browser offer"); f.publish();
          await page.evaluate(`${button("Continue with 7 phases")}.click()`);
          await page.waitFor("document.body.innerText.includes('Review the refreshed offer')"); expect(h.claudeCalls()).toHaveLength(0);
          await page.waitFor(`${button("Continue with 7 phases")} && !${button("Continue with 7 phases")}.disabled`);
          await page.evaluate(`${button("Continue with 7 phases")}.click()`);
          await waitFor(() => h.engine.record.executionId !== oldId && h.claudeCalls().length === 1, 60_000);
          await reviewContinuationSpending(h.engine);
          expect(h.claudeCalls()).toHaveLength(1);
          await page.waitFor("document.body.innerText.includes('Earlier deliveries') && document.body.innerText.includes('View earlier phases and sessions')");
          // It stands at the foot of the page, under the open tab (Kiln Follow Your Run UI AC-KEEP-01).
          expect(await page.evaluate(`(() => { const earlier = ${button("View earlier phases and sessions")}.getBoundingClientRect(); return earlier.top >= document.querySelector("[role=tabpanel]:not([hidden])").getBoundingClientRect().bottom; })()`)).toBe(true);
          await page.evaluate(`${button("View earlier phases and sessions")}.click()`);
          await page.waitFor("document.body.innerText.includes('Read earlier session')");
          await page.evaluate(`${button("Read earlier session")}.click()`);
          await page.waitFor("document.body.innerText.includes('Earlier Comet final delivery output.')");
          await page.evaluate(`${button("Load earlier session output")}.click()`);
          await page.waitFor("document.body.innerText.includes('Beginning of earlier conversation.') && document.body.innerText.includes('Showing 205 of 205 saved lines.')");
          expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
          writeFileSync("/tmp/kiln-continuation-history-390.png", await page.screenshot());
          expect(page.problems).toEqual([`Failed to load resource: the server responded with a status of 409 (Conflict) ${origin}/api/continuation/accept`]);
        }
      } finally { await page.close(); }
    }
    const history = await (await get("/api/executions")).json() as { executions: { executionId: string; completedAt: string }[] };
    expect(history.executions).toMatchObject([{ executionId: oldId, completedAt: "2026-10-01T12:00:00Z" }]);
    // Its running time is saved with it, for the PRD total (time totals AC-TOTAL-02).
    expect(h.engine.record.continuation!.executions[0]!.runningMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(history)).not.toContain(h.engine.record.token);
    expect((await get(`/api/sessions/${legacy.sessionId}/output`)).status).toBe(404);
    const old = await (await get(`/api/executions/${oldId}`)).json() as { execution: { phases: { doneAt: string }[]; sessions: { phaseKey: string; sessionId: string }[] } };
    expect(old.execution.phases[0]!.doneAt).toBe("2026-10-01T11:00:00Z");
    expect(old.execution.sessions).toContainEqual({ phaseKey: "pr", sessionId: legacy.sessionId });
    expect((await get("/api/executions/unknown-execution")).status).toBe(404);
  } finally { await chrome.close(); await hosted.server.close(); hosted.release(); }
}, 120_000);

it.each(["merge", "squash"])("finishes revised-scope audits and audit-added work, then preserves two distinct deliveries after a prior %s", async integration => {
  const f = await fixture(integration === "merge");
  const { writeFileSync, readFileSync } = await import("node:fs"); const { join } = await import("node:path");
  const { COMET_DIRECTORY, cometPhase } = await import("../test-support/comet-continuation-fixture.js");
  if (integration === "squash") {
    git(h.sandbox, h.repository, "merge", "--squash", "wt/catalog-accessibility"); git(h.sandbox, h.repository, "commit", "-qm", "test: squash previously completed work");
    const resultSha = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
    const prd = join(h.repository, COMET_DIRECTORY, "library-catalog-prd.md"); writeFileSync(prd, readFileSync(prd, "utf8").replace(f.externalRevision, resultSha));
    git(h.sandbox, h.repository, "add", COMET_DIRECTORY); git(h.sandbox, h.repository, "commit", "-qm", "test: record integrated external evidence"); f.publish();
    const { readBaseline, retainBaseline } = await import("./plan-reconciliation.js");
    const { id: _id, ...baseline } = readBaseline(h.stateDirectory, h.engine.record.planReconciliation!.baselineId!); void _id;
    baseline.completions["1"]!.revision = f.externalRevision;
    baseline.completions["1"]!.repositories = { "comet-library": { identity: "fictional/comet-library", revision: f.externalRevision } };
    h.engine.record.planReconciliation!.baselineId = retainBaseline(h.stateDirectory, baseline).id;
    const { emptyDevelopmentLedger } = await import("../state/development-delivery.js");
    h.engine.record.developmentDelivery = emptyDevelopmentLedger();
    h.engine.record.developmentDelivery.checkpoints.push({ id: "prior-squash", executionId: h.engine.record.executionId!, phaseId: "1", target: { repository: "github.com/fictional/comet-library", baseBranch: "develop", environment: "test" }, featureBranch: "wt/catalog-accessibility", headSha: f.externalRevision, baseSha: resultSha, criteria: ["AC-COMET-01"], dependsOn: [], workflowSource: { path: ".github/workflows/dev.yml", revision: f.externalRevision }, requirements: [], requiredChecks: [], requireReview: false, createdAt: "2026-10-01T11:00:00Z", operations: [], evidence: [], merge: { number: 22, url: "https://github.com/fictional/comet-library/pull/22", sourceHead: f.externalRevision, mergedHead: f.externalRevision, resultSha, method: "squash", mergedAt: "2026-10-01T11:00:00Z" } });
    h.engine.record.deliveryHistory = { checkedAt: "2026-10-01T12:00:00Z", repositories: [{ repository: "comet-library", workCommitCount: 1, unattributedCommitCount: 0, problems: [], events: [{ kind: "merge", repository: "comet-library", commit: resultSha, title: "Verified earlier introduction", target: "develop", url: "https://github.com/fictional/comet-library/commit/" + resultSha, workCommits: [f.externalRevision], broader: false }] }] };
    const { writePrdRecord } = await import("../state/records.js"); writePrdRecord(h.stateDirectory, h.engine.record);
  }
  const original = structuredClone(h.engine.record);
  const { startFixtureController } = await import("../test-support/controller-server.js");
  const audit = (behavior = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
  writeFileSync(join(h.repository, COMET_DIRECTORY, "value.mjs"), "export const value = () => 42;\n");
  writeFileSync(join(h.repository, COMET_DIRECTORY, "value.test.mjs"), "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n");
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n");
  git(h.sandbox, h.repository, "add", COMET_DIRECTORY, ".gitignore"); git(h.sandbox, h.repository, "commit", "-qm", "test: seed audit evidence"); f.publish();
  const delivery = (number: number) => ({ actions: [{ openPullRequest: { number, repository: "comet-library" } }, ...pullRequestSession(number).actions.slice(1)] });
  const sessions = [...Array.from({ length: 7 }, (_, index) => landingSession(`capability-${index + 9}.txt`, `Capability ${index + 9}.\n`)), landingSession("audit-repair.txt", "Audit completion work.\n"), delivery(41)];
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions, auditSessions: [audit({ gap: true }), audit(), audit()] }));
  const hosted = await startFixtureController({ engine: h.engine, folderName: "library-catalog", featureName: "Comet Library", token: h.engine.record.token });
  try {
    const check = await h.engine.checkCompletedPlan();
    expect((await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "first-full-delivery"))).ok).toBe(true);
    await reviewContinuationSpending(h.engine);
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeDefined();
    expect(h.engine.record.phases["16"]?.doneAt).toBeDefined();
    expect(h.engine.record.continuation!.acceptances).toHaveLength(1);
    if (integration === "squash") expect(h.engine.record.continuation!.executions[0]!.deliveries.map(row => row.url)).toContain("https://github.com/fictional/comet-library/pull/22");
    expect(h.engine.record.completionAudits!.activities.map(row => row.kind)).toEqual(["delivery_audit", "delivery_audit", "test_audit"]);
    expect(h.engine.record.completionAudits!.activities.every(row => row.acceptedResult)).toBe(true);
    expect(h.engine.record.pullRequests?.map(row => row.number)).toEqual([41]);
    // An actual completed current scope can retain a non-empty earlier target grant.
    // All its closed work is already in the accepted baseline on the next cycle.
    h.engine.record.developmentAuthorization = { revision: 3, enabled: true, grants: [{ target: { repository: "github.com/fictional/comet-library", baseBranch: "develop" }, confirmedAt: "2026-10-01T10:00:00Z", source: "start" }] };
    h.engine.record.developmentDelivery!.currentComplete = true;
    const { writePrdRecord } = await import("../state/records.js"); writePrdRecord(h.stateDirectory, h.engine.record);
    const first = structuredClone(h.engine.record);
    const firstCalls = h.claudeCalls().length;
    git(h.sandbox, h.repository, "merge", "--no-edit", first.settings.featureBranch);
    f.write("phase-17-catalog.md", cometPhase(17) + "\n## Phase dependencies\n16.\n");
    git(h.sandbox, h.repository, "add", COMET_DIRECTORY); git(h.sandbox, h.repository, "commit", "-qm", "test: append a second continuation"); f.publish();
    // GitHub shows the first continuation's pull request merged, its merge commit in develop.
    h.setPullRequestViews({ "fictional/comet-library#41": recordedPullRequest("merged", { number: 41, base: "develop", mergeCommit: git(h.sandbox, h.repository, "rev-parse", "HEAD~1").trim() }) });
    // The provider fixture tracks consumed slots, so retain its earlier slots and append.
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [...sessions, landingSession("capability-17.txt", "Capability 17.\n"), delivery(42)], auditSessions: [audit({ gap: true }), audit(), audit(), audit(), audit()] }));
    const next = await h.engine.checkCompletedPlan(); expect(next.status, JSON.stringify(next)).toBe("available");
    expect(next.result!.proposal!.added.map(row => row.id)).toEqual(["17"]);
    expect((await h.engine.continuationCommand("accept", request(next.result!.proposal!.id, "second-full-delivery"))).ok).toBe(true);
    await reviewContinuationSpending(h.engine);
    expect(h.engine.record.completedAt, JSON.stringify(h.engine.record.phases)).toBeDefined();
    expect(new Set([original.executionId, first.executionId, h.engine.record.executionId]).size).toBe(3);
    expect(h.engine.record.pullRequests?.map(row => row.number)).toEqual([42]);
    expect(h.engine.record.continuation!.executions.map(row => row.executionId)).toEqual([original.executionId, first.executionId]);
    expect(h.engine.historicalExecution(first.executionId!)!.record.completedAt).toBe(first.completedAt);
    expect(h.engine.historicalExecution(first.executionId!)!.record.phases).toEqual(first.phases);
    expect(h.engine.historicalExecution(first.executionId!)!.record.developmentAuthorization).toEqual(first.developmentAuthorization);
    expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: false, grants: [] });
    expect(h.engine.historicalExecution(original.executionId!)!.record.pullRequests).toEqual(original.pullRequests);
    expect(h.engine.record.completionAudits!.activities.map(row => row.kind)).toEqual(["delivery_audit", "test_audit"]);
    expect(h.claudeCalls().slice(firstCalls).filter(row => row.prompt.includes("implement-from-requirements"))).toHaveLength(1);
    expect(readFileSync(join(h.engine.worktreePath, "audit-repair.txt"), "utf8")).toBe("Audit completion work.\n");
  } finally { await hosted.server.close(); hosted.release(); }
}, 300_000);

it("starts both loop counts at zero on Continue with N phases, keeping the two limits (Kiln Deliver When Audit Loops Run Out AC-LAST-02, AC-CHOICE-02)", async () => {
  const f = await createCometContinuation(); h = f.h; f.integrate();
  h.engine.close();
  // The finished run had used both limits.
  const saved = readPrdRecord(h.stateDirectory)!;
  saved.settings.auditLoops = { deliveryLimit: 1, testLimit: 1 };
  // An optional step turned off carries into the continuation as the limits do (Kiln Optional Implementation Steps AC-STEPS-02).
  saved.settings.stepsOff = ["refactor_pass"];
  // So does Auto merge when done, and the new build decides for its own delivery (Kiln After Delivery AC-MERGE-10, AC-MERGE-02).
  saved.settings.autoMerge = true;
  saved.afterDelivery = { ...(saved.afterDelivery ?? { pullRequests: [] }), autoMerge: { at: "2026-10-01T13:30:00.000Z", outcome: "held" } };
  saved.auditLoops = { epochs: [{ kind: "delivery", at: "2026-10-01T10:00:00.000Z", cause: "start", loopsBefore: 0 }, { kind: "test", at: "2026-10-01T10:00:00.000Z", cause: "start", loopsBefore: 0 }], loops: [{ kind: "delivery", number: 1, startedAt: "2026-10-01T11:00:00.000Z", activityKey: "audit-a" }, { kind: "test", number: 1, startedAt: "2026-10-01T12:00:00.000Z", activityKey: "audit-b" }], atPullRequest: { at: "2026-10-01T13:00:00.000Z", deliveryLimit: 1, testLimit: 1 } };
  writePrdRecord(h.stateDirectory, saved);
  h.engine = new Engine({ paths: { ...h.engine.paths, repositoryName: "comet-library" }, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, record: readPrdRecord(h.stateDirectory)!, sleepReader: { next: async () => [] }, originRetryMs: 0 });
  await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.pending && !h.engine.billing.busy);
  // The limits can be changed for the new phases once they are offered, below the old counts too (Kiln Follow Your Run UI AC-SETTINGS-01).
  const check = await h.engine.checkCompletedPlan();
  expect(await h.engine.changeSettings({ auditLoops: { deliveryLimit: 1, testLimit: 2 } })).toEqual({ ok: true });
  const answer = await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "continue-loops"));
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await h.engine.settled();
  expect(h.engine.record.settings.auditLoops).toEqual({ deliveryLimit: 1, testLimit: 2 });
  expect(h.engine.record.settings.stepsOff).toEqual(["refactor_pass"]);
  expect(h.engine.record.settings.autoMerge).toBe(true);
  expect(h.engine.record.afterDelivery?.autoMerge).toBeUndefined();
  expect(h.engine.record.auditLoops).toEqual({ epochs: [{ kind: "delivery", at: h.engine.record.startedAt, cause: "start", loopsBefore: 0 }, { kind: "test", at: h.engine.record.startedAt, cause: "start", loopsBefore: 0 }], loops: [] });
  // The earlier run's loops stay in its archived record and are not counted again.
  expect(h.engine.historicalExecution(saved.executionId!)?.record.auditLoops?.loops).toHaveLength(2);
});

it("after Continue with N phases, the phases a delivery audit adds at its last loop are built and the run moves on (Kiln Deliver When Audit Loops Run Out AC-LAST-01, AC-LAST-03; AC-CONTINUE-05 in part)", async () => {
  const f = await createCometContinuation(); h = f.h; f.integrate();
  const { cpSync, rmSync, writeFileSync } = await import("node:fs"); const { join } = await import("node:path");
  const { COMET_DIRECTORY } = await import("../test-support/comet-continuation-fixture.js");
  writeFileSync(join(h.repository, COMET_DIRECTORY, "value.mjs"), "export const value = () => 42;\n");
  writeFileSync(join(h.repository, COMET_DIRECTORY, "value.test.mjs"), "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n");
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n");
  git(h.sandbox, h.repository, "add", COMET_DIRECTORY, ".gitignore"); git(h.sandbox, h.repository, "commit", "-qm", "test: seed audit evidence"); f.publish();
  h.engine.close();
  const saved = readPrdRecord(h.stateDirectory)!;
  saved.settings.auditLoops = { deliveryLimit: 1, testLimit: 3 };
  // The refactor pass is off for this PRD (Kiln Optional Implementation Steps AC-PASS-01).
  saved.settings.stepsOff = ["refactor_pass"];
  writePrdRecord(h.stateDirectory, saved);
  h.engine = new Engine({ paths: { ...h.engine.paths, repositoryName: "comet-library" }, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, record: readPrdRecord(h.stateDirectory)!, sleepReader: { next: async () => [] }, originRetryMs: 0 });
  await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.pending && !h.engine.billing.busy);
  const audit = (behavior = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
  const sessions = [...Array.from({ length: 7 }, (_, index) => landingSession(`capability-${index + 9}.txt`, `Capability ${index + 9}.\n`)), landingSession("audit-repair.txt", "Audit completion work.\n"), pullRequestSession(41)];
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions, auditSessions: [audit({ gap: true }), audit()] }));
  const { startFixtureController } = await import("../test-support/controller-server.js");
  const hosted = await startFixtureController({ engine: h.engine, folderName: "library-catalog", featureName: "Comet Library", token: h.engine.record.token });
  try {
    const check = await h.engine.checkCompletedPlan();
    expect((await h.engine.continuationCommand("accept", request(check.result!.proposal!.id, "continue-gated"))).ok).toBe(true);
    await reviewContinuationSpending(h.engine);
    const audits = h.engine.record.completionAudits!.activities;
    // Delivery audit loop 1 · max 1 adds a phase; it is built, and no delivery audit runs after it: the test audit, then the pull request.
    expect(audits.map(row => row.kind)).toEqual(["delivery_audit", "test_audit"]);
    const added = effectiveAudit(h.stateDirectory, audits[0]!)!.completionPhases();
    expect(added).toHaveLength(1);
    expect(h.engine.record.phases[added[0]!]!.doneAt).toBeTruthy();
    // The time of a phase an audit added counts under Audits, and so does that of the parts it is then split into (Kiln Follow Your Run UI AC-JOURNEY-02).
    const times = () => runFacts(h!.engine, buildSnapshot(h!.engine), { includeTiming: true }).sectionMs!;
    const whole = times();
    expect(whole.audits).toBeGreaterThan(0);
    const { record } = h.engine; const kept = structuredClone({ plan: record.plan!, phases: record.phases });
    const parent = record.plan!.find(phase => phase.id === added[0])!; const part = `${added[0]}a`;
    record.plan = [...record.plan!.map(phase => phase === parent ? { ...phase, splitInto: [part] } : phase), { ...parent, id: part }];
    record.phases[part] = record.phases[added[0]!]!; delete record.phases[added[0]!];
    cpSync(join(h.stateDirectory, added[0]!), join(h.stateDirectory, part), { recursive: true });
    expect([times().audits, times().phases]).toEqual([whole.audits, whole.phases]);
    Object.assign(record, kept); rmSync(join(h.stateDirectory, part), { recursive: true });
    // Each phase the continuation added, and the phase the delivery audit added, is asked to skip the refactor pass (Kiln Optional Implementation Steps AC-PASS-01).
    const phasePrompts = h.claudeCalls().map(call => call.prompt).filter(prompt => prompt.startsWith("Use the implement-from-requirements skill"));
    expect(phasePrompts.filter(prompt => prompt.includes("phase-9-"))).toHaveLength(1);
    expect(phasePrompts.filter(prompt => prompt.includes(h.engine.fileOf(added[0]!)!))).toHaveLength(1);
    for (const prompt of phasePrompts) expect(prompt).toContain("The person running this PRD has asked to skip the refactor pass in this phase.");
    expect(h.engine.record.auditLoops!.loops.map(loop => [loop.kind, loop.number])).toEqual([["delivery", 1], ["test", 1]]);
    // Nothing stops at a loop limit: the run reaches final delivery (whose pull request this fixture does not open).
    expect(Object.entries(h.engine.record.phases).filter(([, facts]) => facts.stop).map(([key]) => key)).toEqual(["pr"]);
    expect(h.engine.record.auditLoops!.atPullRequest).toMatchObject({ deliveryLimit: 1, testLimit: 3 });
  } finally { await hosted.server.close(); hosted.release(); }
}, 300_000);

it("a bot sees the delivery waiting to merge and checks a closed pull request with kiln check-for-new-phases, as Check now does (Kiln After Delivery AC-BOT-01, AC-BOT-02)", async () => {
  await fixture();
  const { spawn } = await import("node:child_process"); const { fileURLToPath } = await import("node:url"); const { join } = await import("node:path");
  const { startFixtureController } = await import("../test-support/controller-server.js");
  const { COMET_DIRECTORY } = await import("../test-support/comet-continuation-fixture.js");
  h.setPullRequestViews({ "fictional/comet-library#12": recordedPullRequest("closed", { number: 12, base: "develop" }) });
  await h.engine.checkCompletedPlan();
  const hosted = await startFixtureController({ engine: h.engine, folderName: "library-catalog", featureName: "Comet Library", token: h.engine.record.token });
  const cli = async (args: string[]) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: h.sandbox.root, env: h.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; child.stdout.on("data", data => stdout += String(data));
    const code = await new Promise<number | null>(resolve => child.once("close", resolve));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a status read the test walks freely
    return { code, stdout, json: () => JSON.parse(stdout) as Record<string, any> };
  };
  const target = join(h.repository, COMET_DIRECTORY);
  try {
    const waiting = (await cli(["status", target, "--json"])).json();
    expect(waiting.after_delivery).toMatchObject({ waiting: true, readError: null, pullRequests: [{ repository: "comet-library", number: 12, state: "closed" }] });
    expect(waiting.continuation).toMatchObject({ check: { status: "awaiting_merge" }, waiting: { repository: "comet-library", number: 12, baseBranch: "develop", closed: true }, summary: "New phases: Kiln can check for them once #12 has merged into develop." });
    expect((await cli(["status", target])).stdout).toContain("New phases: Kiln can check for them once #12 has merged into develop.");
    const check = await cli(["check-for-new-phases", target, "--json"]);
    expect(check.code, check.stdout).toBe(0);
    expect(check.json().data).toMatchObject({ check: { status: "available" }, answer: { source: { kind: "remote_base", branch: "develop" }, origin: { kind: "commit", subject: "test(comet): publish revised plan" }, phases: expect.arrayContaining([{ id: "9", title: "Catalog capability 9" }]) } });
    expect(h.engine.record.afterDelivery?.checkedWhileClosedAt).toBeDefined();
    const answered = (await cli(["status", target])).stdout;
    // The commit that added the phases, by its message too, as the page names it (Kiln After Delivery AC-BOT-02).
    expect(answered).toMatch(/7 phases were added to this PRD after Kiln finished it: 9, 10, 11, 12, 13, 14, 15, in commit [0-9a-f]{7} “test\(comet\): publish revised plan” on origin\/develop \(/);
    expect(answered).not.toContain("Plan needs reconciliation");
  } finally { await hosted.server.close(); hosted.release(); }
}, 120_000);

it("a bot checks a finished run for new phases and continues it from the command line (Kiln Deliver When Audit Loops Run Out AC-BOT-01)", async () => {
  await fixture();
  const { spawn } = await import("node:child_process"); const { fileURLToPath } = await import("node:url"); const { join } = await import("node:path");
  const { startFixtureController } = await import("../test-support/controller-server.js");
  const { COMET_DIRECTORY } = await import("../test-support/comet-continuation-fixture.js");
  const hosted = await startFixtureController({ engine: h.engine, folderName: "library-catalog", featureName: "Comet Library", token: h.engine.record.token });
  const cli = async (args: string[]) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: h.sandbox.root, env: h.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; child.stdout.on("data", data => stdout += String(data));
    const code = await new Promise<number | null>(resolve => child.once("close", resolve));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a status read the test walks freely
    return { code, stdout, json: () => JSON.parse(stdout) as Record<string, any> };
  };
  const target = join(h.repository, COMET_DIRECTORY);
  const control = async (name: string) => (await cli(["status", target, "--json"])).json().controls.find((c: { name: string }) => c.name === name);
  try {
    const before = h.engine.record.executionId;
    expect(await control("check-for-new-phases")).toMatchObject({ available: true, reason: null, invocation: ["kiln", "check-for-new-phases", target] });
    expect(await control("continue-with-phases")).toMatchObject({ available: false, reason: "No new phases are offered. Check for new phases first." });
    const check = await cli(["check-for-new-phases", target, "--json"]);
    expect(check.code, check.stdout).toBe(0);
    const proposal = check.json().data.proposal;
    expect(check.json().data.check).toMatchObject({ status: "available" });
    expect(proposal).toMatchObject({ id: h.engine.record.completedPlanCheck!.result!.proposal!.id, readiness: "ready" });
    expect(proposal.phases.length).toBeGreaterThan(0);
    expect(await control("continue-with-phases")).toMatchObject({ available: true, reason: null });
    const token = (await cli(["status", target, "--json"])).json().status_token as string;
    // A stale status token is refused before anything is accepted (AC-BOT-01 targeting).
    const stale = await cli(["continue-with-phases", target, "--proposal", proposal.id, "--only-if-status-matches", `${token}-stale`, "--command-id", "bot-continue-stale", "--json"]);
    expect(stale.code, stale.stdout).toBe(3);
    expect(stale.json().errors[0].code).toBe("stale_status_token");
    expect(h.engine.record.continuation?.acceptances ?? []).toEqual([]);
    expect(h.engine.record.executionId).toBe(before);
    const go = await cli(["continue-with-phases", target, "--proposal", proposal.id, "--only-if-status-matches", token, "--command-id", "bot-continue", "--json"]);
    expect(go.code, go.stdout).toBe(0);
    await h.engine.commands.settled(); await h.engine.settled();
    expect(h.engine.commands.lookup("bot-continue").operation).toMatchObject({ state: "completed", outcome: "completed", action: "continuation-accept" });
    expect(h.engine.record.continuation?.acceptances.filter(row => row.commandId === "bot-continue")).toHaveLength(1);
    expect(h.engine.record.executionId).not.toBe(before);
  } finally { await hosted.server.close(); hosted.release(); }
}, 180_000);
