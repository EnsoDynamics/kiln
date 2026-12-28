// Every kind of work Kiln gives an agent, on Antigravity CLI (Kiln Antigravity CLI AC-RUN-01,
// AC-RUN-03): the preflight, phases, the pull request and the merge; both audits and their
// fixes; the plan read and a requirements stage; the plan push; and what a stop shows and how a
// stopped conversation is picked up again. Real engine, real Git, the stand-in `agy` over ACP.
import { spawn } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import { auditKey } from "../audit/workflow.js";
import type { Receipt } from "../control/commands.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { updatePlanFile } from "../requirements/plan.js";
import type { LocalServer } from "../server/local-server.js";
import { MERGE_KEY } from "../state/activity-keys.js";
import { writePrdRecord, writeSessionRecord } from "../state/records.js";
import { antigravityHarness, GEMINI_NEON_HIGH } from "../test-support/antigravity-engine.js";
import type { AgySession, AgyStandIn } from "../test-support/agy-stand-in.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { landingSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { runPrdOn, writeSettings } from "../test-support/model-choices.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import type { Engine } from "./engine.js";
import { recordedPlan } from "./plan-reading.js";
import { observePlan, retainBaseline } from "./plan-reconciliation.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined; let agy: AgyStandIn; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); h = undefined; });

const MARK_MERGED = fileURLToPath(new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url));
const KEY = "acme/acme-shop#218";
const SUMMARY = "Brought develop into the branch; no conflicts. Unit tests pass. Pushed and merged #218.";
/** A phase's work: the skill read, the change, the closed phase, the commit and the push. */
const landing = (file = "src/change.txt"): AgySession => ({ turns: [[{ skill: "implement-from-requirements" }, { write: { path: file, content: "work\n" } }, { close: true }, { commit: `feat: ${file}` }, { push: true }, { text: "Phase landed." }]] });
const pullRequest: AgySession = { turns: [[{ openPullRequest: { number: 218 } }, { text: "Opened #218." }]] };
const audit = (behavior: Record<string, unknown> = {}): AgySession => ({ turns: [[{ auditReport: behavior }, { text: "Audit ended." }]] });
const session = (engine: Engine, key = "1") => engine.latestSession(key)!;
let commands = 0;
async function control(engine: Engine, action: string, inputs: Record<string, unknown> = {}): Promise<Receipt> {
  const command_id = `antigravity-${++commands}`;
  const answer = engine.commands.submit({ command_id, execution_id: engine.record.executionId!, status_token: engine.controlView().token, action, inputs });
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await engine.commands.settled(); await engine.settled();
  return engine.commands.lookup(command_id).operation as Receipt;
}

describe("the kinds of work Antigravity CLI does (AC-RUN-01)", () => {
  // Catches the engine no longer telling an Antigravity session that its phase merges back, so its last step never starts.
  it("shows a phase in a folder of its own merging back from its first rebase (Kiln Follow Your Run UI AC-NOW-01)", async () => {
    const own: AgySession = { turns: [[{ skill: "implement-from-requirements" }, { skill: "test-hardening" }, { command: "git commit -q --allow-empty -m work" }, { command: "git fetch -q origin && git rebase -q origin/develop" }, { text: "Rebasing." }]] };
    const made = await antigravityHarness([own]);
    ({ h, agy } = made); const engine = made.engine;
    expect(await engine.changeSettings({ phasesRun: { choice: "in_parallel" } })).toMatchObject({ ok: true });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    expect(engine.placeOf("1").own).toBe(true);
    expect(session(engine).steps.map(step => step.name)).toContain("Push");
  });

  it("runs the preflight, every phase, the pull request and the merge, named as Antigravity CLI wherever the agent shows (AC-RUN-02, AC-RUN-05)", async () => {
    const merging: AgySession = { turns: [[{ run: `git push -q origin HEAD:develop && node "${MARK_MERGED}" ${KEY} "$(git rev-parse HEAD)"`, bypass: true }, { text: SUMMARY }]] };
    const made = await antigravityHarness([{ turns: [[{ skill: "build-preflight" }, { permission: { name: "run_command", rawInput: { CommandLine: "gh auth refresh" } } }], [{ subagent: "Check that the build tools are installed, and report as the preflight skill says.", output: "Preflight: 2 items need you\n1. Install Node 24.\n2. Sign in to gh." }, { text: "Preflight: ready" }]] }, landing("src/intake.txt"), landing("src/credit.txt"), landing("src/dashboard.txt"), pullRequest, merging], {}, { preflight: true, skills: ["build-preflight"] });
    ({ h, agy } = made); const engine = made.engine;
    h.useGithubOrigin();
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    expect(engine.record.completedAt, JSON.stringify(buildSnapshot(engine).needsYou)).toBeDefined();
    // The preflight's report is taken as written, not a subagent's, which reported items for a person; each phase and the pull request are Done by Kiln's checks.
    expect(engine.record.preflight?.activities.map(one => one.result?.outcome)).toEqual(["ready"]);
    expect(JSON.stringify(engine.record.preflight?.activities[0]?.result)).not.toContain("Install Node 24");
    // A request the preflight made was refused: it was asked to report again, its report decided, and the refusal failed nothing (AC-RUN-03).
    expect(agy.prompts()[1]!.text).toBe("Nobody is here to approve actions, so that request was refused. Don't retry it or work around it. Carry on with the rest of the work, and say at the end what couldn't be done.\n\nEnd with the skill's report as your final message, its fixed first line first (`Preflight: ready` or `Preflight: N items need you`) with nothing before it. Sort any check you couldn't run by the skill's own rules.");
    for (const key of ["1", "2b", "3", "pr"]) expect(session(engine, key), key).toMatchObject({ agentId: "antigravity", model: "gemini-neon", effort: "high" });
    expect(agy.prompts()).toHaveLength(6);
    expect(agy.prompts().every(one => one.model === "gemini-4-neon" && one.thought_level === "high" && one.mode === "auto")).toBe(true);
    // The current page names the agent with its model and effort (AC-RUN-05).
    const page = buildSnapshot(engine);
    expect(page.phases.find(one => one.id === "1")!.details).toMatchObject({ agent: "Antigravity CLI", model: "Gemini 4 Neon", effort: "high" });

    // Merge with the agent: one more Antigravity session, and Merged only from GitHub's own reading.
    h.setPullRequestViews({ [KEY]: recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head: git(h.sandbox, engine.worktreePath, "rev-parse", "HEAD").trim() }) });
    expect((await engine.checkCompletedPlan()).status).toBe("awaiting_merge");
    expect(buildSnapshot(engine).afterDelivery?.offer).toMatchObject({ kind: "offered", available: true, note: expect.stringContaining("Merge with Antigravity starts one more session") });
    expect(await control(engine, "merge", { via: "command_line" })).toMatchObject({ state: "completed", outcome: "merge_started" });
    await engine.settled();
    expect(session(engine, MERGE_KEY)).toMatchObject({ kind: "merge", agentId: "antigravity", antigravity: { base: "gemini-4-neon" } });
    expect(engine.record.afterDelivery!.merge).toMatchObject({ summary: SUMMARY });
    expect(engine.record.afterDelivery!.pullRequests[0]).toMatchObject({ state: "merged" });
    expect(h.claudeCalls()).toEqual([]);
  }, 240_000);

  it("runs both audits, the completion phase one adds and the test audit's fixing session, then delivers", async () => {
    const directory = "docs/prds/proof";
    const files = {
      "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
      "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
      "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
      "value.mjs": "export const value = () => 42;\n",
      "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
    };
    const made = await antigravityHarness([audit({ gap: true }), landing(`${directory}/repair.txt`), audit(), audit({ continueTest: true }), audit(), pullRequest], {}, { folder: "proof", files, auditCycles: true, choose: false });
    ({ h, agy } = made); const engine = made.engine;
    h.useGithubOrigin();
    writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
    const hosted = await startFixtureController({ engine, folderName: "proof", featureName: "Audit value", token: engine.record.token });
    server = hosted.server; release = hosted.release;
    await runPrdOn(engine, GEMINI_NEON_HIGH);
    expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await engine.settled();
    const activities = engine.record.completionAudits!.activities;
    expect(activities.map(one => [one.kind, one.continuationIndex]), JSON.stringify(buildSnapshot(engine).needsYou)).toEqual([["delivery_audit", 1], ["delivery_audit", 1], ["test_audit", 1], ["test_audit", 2]]);
    for (const activity of activities) {
      expect(activity.acceptedResult).toBeTruthy();
      expect(session(engine, auditKey(activity)).agentId).toBe("antigravity");
    }
    expect(session(engine, "2")).toMatchObject({ agentId: "antigravity" });
    expect(engine.record.phases["2"]?.doneAt, JSON.stringify(engine.record.phases["2"]?.stop)).toEqual(expect.any(String));
    // The skill each audit runs is the file Antigravity's own /skills list names.
    const prompts = agy.prompts().map(one => one.text);
    expect(prompts.map(text => text.includes("agy-skills/delivery-audit/SKILL.md") ? "delivery" : text.includes("agy-skills/test-audit/SKILL.md") ? "test" : /phase-2-repair\.md/.test(text) ? "phase 2" : /Open one pull request/.test(text) ? "pr" : text.slice(0, 80))).toEqual(["delivery", "phase 2", "delivery", "test", "test", "pr"]);
    expect(engine.record.completedAt, JSON.stringify(buildSnapshot(engine).needsYou)).toEqual(expect.any(String));
    expect(h.claudeCalls()).toEqual([]);
  }, 300_000);

  it("reads the requirements plan in always-approve mode where the terminal sandbox can't run (AC-RUN-02)", async () => {
    const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
    const made = await antigravityHarness([{ turns: [[{ text: plan }]] }], { noSandbox: "AppArmor restricts unprivileged user namespaces" }, { sourceBrief: "# Count boxes\n", folder: "count-boxes", planSessions: [], choose: false, skills: ["prd-writing-standards", "phase-split", "stakeholder-review-package"] });
    ({ h, agy } = made);
    await waitFor(() => h!.engine.planView().status !== "reading" && !h!.engine.planReadingSince);
    writeSettings(h.env, { rows: { requirements: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" } } } });
    updatePlanFile(dirname(modelDefaultsPath(h.env)), file => { file.failures = {}; });
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await waitFor(() => engine.planView().status === "read", 60_000);
    expect(agy.prompts()).toHaveLength(1);
    expect(agy.prompts()[0]).toMatchObject({ mode: "default", args: expect.arrayContaining(["--dangerously-skip-permissions"]) });
  }, 120_000);

  it("reads the requirements plan and runs a requirements stage, ending each with what Kiln reads", async () => {
    const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
    const made = await antigravityHarness([{ turns: [[{ permission: { name: "run_command", rawInput: { CommandLine: "curl https://example.com" } } }], [{ text: plan }]] }, { turns: [[{ skill: "prd-writing-standards" }, { permission: { name: "run_command", rawInput: { CommandLine: "git push --force" } } }], [{ text: "I need a moment." }]] }], {}, { sourceBrief: "# Count boxes\n", folder: "count-boxes", planSessions: [], choose: false, skills: ["prd-writing-standards", "phase-split", "stakeholder-review-package"] });
    ({ h, agy } = made);
    await waitFor(() => h!.engine.planView().status !== "reading" && !h!.engine.planReadingSince);
    writeSettings(h.env, { rows: { requirements: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" } } } });
    updatePlanFile(dirname(modelDefaultsPath(h.env)), file => { file.failures = {}; });
    const engine = h.reopenFromDisk();
    await engine.refreshAgents();
    await waitFor(() => engine.planView().status === "read", 60_000);
    // The plan read ran in a private folder on the stage row's model, and was told how to end.
    const [read, readAgain] = agy.prompts();
    expect(readAgain!.text.endsWith("End with the kiln-plan block requested in your original instructions.")).toBe(true);
    expect(read).toMatchObject({ model: "gemini-4-neon", thought_level: "high", mode: "auto" });
    expect(read!.text.split("Nobody can answer questions or approve actions in this session.")).toHaveLength(2);
    expect(read!.cwd).not.toBe(h.repository);

    const started = await engine.start();
    expect(started, JSON.stringify(started)).toMatchObject({ ok: true });
    await engine.settled();
    const [, , stage, stageAgain, ...more] = agy.prompts();
    expect(more).toEqual([]);
    expect(stageAgain!.text.endsWith("End with the kiln-report requested in your original instructions.")).toBe(true);
    expect(stage).toMatchObject({ model: "gemini-4-neon", thought_level: "high", resumed: false, text: expect.stringContaining("run exactly its next requirements stage") });
    const key = Object.keys(engine.record.phases).find(one => one.startsWith("req-"))!;
    expect(session(engine, key)).toMatchObject({ kind: "requirements", agentId: "antigravity", antigravity: { family: "gemini-neon", base: "gemini-4-neon" } });
    // No report: the stage isn't finished on the session's word, and it stops for the person.
    expect(engine.record.phases[key]!.stop).toBeDefined();
    expect(h.claudeCalls()).toEqual([]);
  }, 180_000);

  it("pushes the plan from the main checkout when Continue needs it, then starts the build", async () => {
    const folder = "comet-library"; const directory = `docs/prds/${folder}`;
    const pushing: AgySession = { turns: [[{ run: "git push -q origin develop", bypass: true }, { text: "Pushed the plan to develop." }]] };
    const made = await antigravityHarness([pushing, { turns: [[{ text: "Started phase 9." }]] }], {}, { folder, auditCycles: true, files: { "comet-prd.md": "# PRD: Comet\n\n## Acceptance Criteria\n\n- [ ] **AC-COMET-01** Find books.\n", "comet-technical-design.md": "# Design\nCatalog.\n", "phase-1-catalog.md": "# Phase 1: Catalog\n\n**Closed:** 2026-10-01\n\n## Acceptance criteria covered\nAC-COMET-01\n" } });
    ({ h, agy } = made); const engine = made.engine;
    h.useGithubOrigin();
    // A finished, merged run of phase 1, whose main checkout then commits phase 9 to develop without pushing it.
    const source = observePlan(h.repository, directory); const revision = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
    const record = engine.record;
    record.repositories = [{ name: "acme-shop", kind: "prd", mainCheckoutPath: h.repository, github: "acme/acme-shop", baseBranch: "develop", worktreePath: join(h.sandbox.root, "old-workspace"), baseCommit: revision, setupCompletedAt: "2026-10-01T10:00:00Z" }];
    record.setupCompletedAt = "2026-10-01T10:00:00Z"; record.startedAt = "2026-10-01T10:00:00Z"; record.completedAt = "2026-10-01T12:00:00Z";
    record.plan = recordedPlan(source.plan);
    record.phases["1"] = { doneAt: "2026-10-01T11:00:00Z", sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
    record.phases.pr = { doneAt: "2026-10-01T12:00:00Z", sessionIds: [], finishedByPerson: true, outsideConfirmations: [], repositories: { "acme-shop": { startCommit: revision, pushedSha: revision } } };
    record.planReconciliation = { baselineId: retainBaseline(h.stateDirectory, { formatVersion: 1, normalizerVersion: 1, prdDirectory: directory, active: source, sources: [], completions: { "1": { kind: "external", revision } } }).id };
    record.pullRequests = [{ repository: "acme-shop", number: 12, title: "Comet catalog delivered", url: "https://github.com/acme/acme-shop/pull/12", head: "feature/comet-library", base: "develop", commits: 2, additions: 20, deletions: 0 }];
    h.setPullRequestViews({ "acme/acme-shop#12": recordedPullRequest("merged", { number: 12, base: "develop", url: "https://github.com/acme/acme-shop/pull/12", mergeCommit: revision }) });
    writePrdRecord(h.stateDirectory, record);
    writeFileSync(join(h.repository, directory, "phase-9-lending.md"), "# Phase 9: Lending\n\n## Acceptance criteria covered\nAC-COMET-01\n\n## Phase dependencies\n1.\n");
    git(h.sandbox, h.repository, "add", join(directory, "phase-9-lending.md")); git(h.sandbox, h.repository, "commit", "-qm", "docs(comet): add lending");
    const tip = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();

    const check = await engine.checkCompletedPlan();
    expect(check).toMatchObject({ status: "available", result: { source: { kind: "main_checkout" } } });
    const finishedExecution = engine.record.executionId!;
    const answer = await engine.continuationCommand("accept", { proposalId: check.result!.proposal!.id, executionId: finishedExecution, commandId: "continue-1", statusToken: engine.controlView().token });
    expect(answer).toMatchObject({ ok: true, status: 202 });
    const key = (answer as { planPush: string }).planPush;
    await waitFor(() => engine.record.executionId !== finishedExecution && agy.prompts().length === 2, 60_000);
    await engine.settled();
    // One Antigravity session in the main checkout pushed the plan; Kiln read origin itself before the build began.
    const [push, build] = agy.prompts();
    expect(push).toMatchObject({ model: "gemini-4-neon", thought_level: "high", cwd: h.repository, text: expect.stringContaining("You are pushing the plan of") });
    const archived = engine.historicalExecution(finishedExecution)!.record;
    expect(engine.sessionRecord(key, archived.phases[key]!.sessionIds[0]!)).toMatchObject({ kind: "plan_push", agentId: "antigravity", antigravity: { base: "gemini-4-neon" } });
    expect(git(h.sandbox, h.origin, "rev-parse", "refs/heads/develop").trim()).toBe(tip);
    expect(build!.text).toContain("phase-9-lending.md");
    expect(h.claudeCalls()).toEqual([]);
  }, 240_000);
});

describe("a stop on Antigravity CLI", () => {
  it("doesn't fail work Git shows done over a refused action, and names the refused action when the phase then stops (AC-RUN-03)", async () => {
    const force = { permission: { name: "run_command", rawInput: { CommandLine: "git push --force origin develop" } } };
    const finishing = [{ write: { path: "src/intake.txt", content: "work\n" } }, { close: true }, { commit: "feat: intake" }, { push: true }, { text: "Phase landed; I couldn't force-push." }];
    const made = await antigravityHarness([{ turns: [[{ skill: "implement-from-requirements" }, force], finishing] }, { turns: [[{ skill: "implement-from-requirements" }, force], [{ text: "Phase landed." }]] }]);
    ({ h, agy } = made); const engine = made.engine;
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    // Phase 1: the refusal is recorded, the session was told to carry on, and Git decides it is Done.
    const first = session(engine, "1");
    expect(engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(first.runs[0]!.antigravity).toMatchObject({ refusals: [{ tool: "run_command", action: "git push --force origin develop" }], followUps: 1 });
    expect(agy.permissions()[0]!.reply.result?.outcome).toMatchObject({ optionId: "deny" });
    expect(agy.prompts()[1]!.text).toContain("Nobody is here to approve actions, so that request was refused.");
    // Phase 2b: the same refusal, and the phase isn't done: Needs you names the refused action.
    expect(engine.record.phases["2b"]!.stop).toMatchObject({ kind: "done_check" });
    expect(buildSnapshot(engine).needsYou).toMatchObject({ phaseId: "2b", refusedActions: [{ tool: "run_command", action: "git push --force origin develop" }] });
    expect(h.claudeCalls()).toEqual([]);
  }, 180_000);

  it("keeps the conversation when a resume finds Antigravity CLI signed out, and refuses Resume once its saved file is gone", async () => {
    const made = await antigravityHarness([{ turns: [[{ text: "Which mapping should I use?" }], [{ text: "Still unsure." }]] }]);
    ({ h, agy } = made); const engine = made.engine;
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    const first = session(engine);
    const saved = agy.conversationPath(first.antigravity!.conversationId!);
    expect(existsSync(saved)).toBe(true);

    // The sign-in lapsed: the resume fails with the instruction, and the conversation stays resumable.
    agy.setFacts(made.facts({ acpNotSignedIn: true }));
    await engine.resume(recoveryRequest(engine)); await engine.settled();
    expect(session(engine).sessionId).toBe(first.sessionId);
    expect(session(engine).runs.at(-1)!.result).toBeUndefined();
    expect(session(engine).runs.at(-1)!.launchError).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
    expect(session(engine).antigravity!.resumeError).toBeUndefined();
    expect(agy.prompts()).toHaveLength(1);
    // Kiln doesn't make the refused launch again (Kiln Run It Again AC-RETRY-01).
    expect(session(engine).runs).toHaveLength(2);
    // Its card gives the reason as Kiln's, and keeps what the agent said last (Kiln Follow Your Run UI AC-STOP-01).
    const stopped = buildSnapshot(engine);
    expect(stopped.needsYou!.finalMessage).toBe("Which mapping should I use?");
    expect(stopped.needsYou!.launchFailure?.error).toBe(ANTIGRAVITY_NOT_SIGNED_IN);
    expect(stopped.work!.find(one => one.key === "1")).toMatchObject({ said: { by: "Antigravity", text: "Which mapping should I use?" }, stop: { heading: "Kiln couldn’t start phase 1", error: ANTIGRAVITY_NOT_SIGNED_IN, resume: true } });

    // Signed in again, the same conversation resumes.
    agy.setFacts(made.facts());
    await engine.resume(recoveryRequest(engine)); await engine.settled();
    expect(agy.prompts()[1]).toMatchObject({ conversation: first.antigravity!.conversationId, resumed: true, model: "gemini-4-neon", thought_level: "high" });

    // Its saved file removed: Resume is refused, and the page says why the conversation can't be reopened.
    rmSync(saved);
    expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: false, code: "recovery_unavailable" });
    expect(engine.reopenCheck("1")).toEqual({ state: "unavailable", reason: "antigravity", detail: "Antigravity CLI has no saved conversation for this session." });
    expect(agy.prompts()).toHaveLength(2);
  }, 180_000);

  it("stops what a session left running when Kiln restarts, then resumes the same conversation", async () => {
    const flag = (root: string) => join(root, "working");
    const made = await antigravityHarness([]);
    ({ h, agy } = made); const engine = made.engine;
    agy.setSessions([{ turns: [[{ skill: "implement-from-requirements" }, { touch: flag(h.sandbox.root) }, { waitForFile: join(h.sandbox.root, "never") }], landing().turns[0]!] }, landing()]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => existsSync(flag(h!.sandbox.root)), 60_000);
    await engine.stop("sigint");
    // As if Kiln had been killed outright, with a process the session started still alive.
    const stopped = session(engine);
    const run = stopped.runs[0]!;
    for (const field of ["endedAt", "interruptedBy", "interruptedAt", "exitCode", "result"] as const) delete run[field];
    const left = spawn(process.execPath, ["-e", "setTimeout(() => {}, 300000)"], { detached: true, stdio: "ignore", env: { ...process.env, KILN_CODEX_PROCESS_OWNER: run.antigravity!.processOwner } });
    left.unref();
    const gone = new Promise<void>(resolve => left.once("exit", () => resolve()));
    writeSessionRecord(h.stateDirectory, stopped);

    const reopened = h.reopenFromDisk();
    await reopened.refreshAgents();
    await reopened.prepare();
    expect((await reopened.decide()).kind).toBe("resume");
    await reopened.continue();
    // Never two processes on one conversation: what the earlier Kiln's session started is stopped before the resume.
    await gone;
    await waitFor(() => reopened.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(reopened).sessionId).toBe(stopped.sessionId);
    expect(agy.prompts()[1]).toMatchObject({ conversation: stopped.antigravity!.conversationId, resumed: true, model: "gemini-4-neon" });
  }, 120_000);

  it("doesn't reopen a conversation while its last attempt's program can't be stopped, and resumes once it has gone", async () => {
    const flag = (root: string) => join(root, "working");
    const made = await antigravityHarness([]);
    ({ h, agy } = made); const engine = made.engine;
    agy.setSessions([{ turns: [[{ skill: "implement-from-requirements" }, { touch: flag(h.sandbox.root) }, { waitForFile: join(h.sandbox.root, "never") }], landing().turns[0]!] }, landing()]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => existsSync(flag(h!.sandbox.root)), 60_000);
    await engine.stop("sigint");
    // As if Kiln had been killed before it recorded when the program started: a process is alive under the saved ID, and Kiln can't tell it is its own.
    const stopped = session(engine);
    const run = stopped.runs[0]!;
    for (const field of ["endedAt", "interruptedBy", "interruptedAt", "exitCode", "result", "processStartTime"] as const) delete run[field];
    const left = spawn(process.execPath, ["-e", "setTimeout(() => {}, 300000)"], { detached: true, stdio: "ignore" });
    left.unref();
    const gone = new Promise<void>(resolve => left.once("exit", () => resolve()));
    run.pid = left.pid!;
    writeSessionRecord(h.stateDirectory, stopped);

    try {
    const reopened = h.reopenFromDisk();
    await reopened.refreshAgents();
    await reopened.prepare();
    await reopened.decide();
    await reopened.continue();
    // Nothing was sent to the conversation, the process was left alone, and the stop says what to do.
    const problem = `Process ${left.pid} is running, and Kiln can't tell whether it is the one it started for this session. Kiln leaves it alone and starts nothing else for this step until it has ended.`;
    await waitFor(() => reopened.record.phases["1"]?.stop !== undefined, 60_000);
    expect(reopened.record.phases["1"]!.stop!.checks).toContainEqual(expect.objectContaining({ name: "Agent process cleanup and dispatch", passed: false, facts: [problem] }));
    expect(session(reopened).runs[0]!.cleanupUnresolved).toBe(problem);
    expect(agy.prompts()).toHaveLength(1);
    expect(left.exitCode).toBeNull();

    // Resume isn't offered while the problem stands; Check again tries the stop again, and with the process gone the conversation resumes.
    expect(await reopened.resume(recoveryRequest(reopened))).toMatchObject({ ok: false, code: "recovery_unavailable" });
    left.kill(); await gone;
    expect(await reopened.checkAgain(recoveryRequest(reopened, "verify"))).toMatchObject({ ok: true, outcome: "still_stopped" });
    expect(session(reopened).runs[0]!.cleanupUnresolved).toBeUndefined();
    expect(await reopened.resume(recoveryRequest(reopened))).toMatchObject({ ok: true });
    await waitFor(() => reopened.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(agy.prompts()[1]).toMatchObject({ conversation: stopped.antigravity!.conversationId, resumed: true });
    } finally { left.kill(); }
  }, 120_000);

  it("sends an interrupted resume whose saved conversation is gone to the person, and launches nothing", async () => {
    const made = await antigravityHarness([]);
    ({ h, agy } = made); const engine = made.engine;
    const working = join(h.sandbox.root, "working");
    agy.setSessions([{ turns: [[{ text: "Which mapping should I use?" }], [{ text: "Carrying on with the intake form." }, { touch: working }, { waitForFile: join(h.sandbox.root, "never") }]] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    await engine.resume(recoveryRequest(engine));
    await waitFor(() => existsSync(working), 60_000);
    await engine.stop("sigint");
    rmSync(agy.conversationPath(session(engine).antigravity!.conversationId!));

    const reopened = h.reopenFromDisk();
    await reopened.refreshAgents();
    await reopened.prepare();
    expect((await reopened.decide()).kind).toBe("resume");
    await reopened.continue();
    expect(reopened.record.phases["1"]!.stop).toMatchObject({ kind: "not_resumable" });
    expect(JSON.stringify(buildSnapshot(reopened).needsYou)).toContain("Antigravity CLI has no saved conversation for this session.");
    expect(agy.prompts()).toHaveLength(2);
  }, 120_000);
});

describe("a run that names Antigravity CLI nowhere (AC-CHOOSE-07)", () => {
  it.each([["isn't signed in", { signedOut: true }], ["can't report its usage", { usage: "not a usage report" }]])("starts, runs and finishes phase 1 on Claude Code while an installed Antigravity CLI %s", async (_, facts) => {
    const made = await antigravityHarness([], facts, { sessions: [landingSession()], choose: false });
    ({ h, agy } = made); const engine = made.engine;
    await engine.refreshAgents();
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine)).toMatchObject({ agentId: "claude_code" });
    expect(agy.prompts()).toEqual([]);
  }, 120_000);
});
