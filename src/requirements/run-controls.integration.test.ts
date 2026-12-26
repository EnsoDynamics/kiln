// A running requirements run's controls, plan and stage models (Kiln Requirements Stages, Phase 8):
// a plan read that lands mid-session shows at once, a billing hold on a stage is rechecked as its
// Needs you is and pushes, a review with no plan runs under the key and skill its row shows, and a
// PRD's first plan says a saved choice no longer applies. Real engine and disposable Git; the
// scripted stand-in plays each session, the plan read included.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeModelDefaults } from "../test-support/model-choices.js";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { readWork } from "../control/private-state.js";
import { statusProjection } from "../control/projection.js";
import { stateRoot } from "../state/state-files.js";
import { DESIGN, PHASES, PRD } from "../test-support/fixture-documents.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { git } from "../test-support/git-repositories.js";
import { failingLaunches, IDENTITY_FAILURE, instruct } from "../test-support/launch-failures.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { saidWorking } from "../test-support/working-marks.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { planPath, readPlanFile } from "./plan.js";

let h: Harness;
afterEach(async () => { await h?.cleanup(); });

const folder = "count-boxes";
const dir = `docs/prds/${folder}`;
const prd = `${dir}/${folder}-prd.md`;
const review = `${dir}/${folder}-stakeholder-review.html`;

type Stage = [skill: string, title: string, reaches?: string[]];
const planBlock = (stages: Stage[]) => "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: stages.map(([skill, title, reaches]) => ({ skill, title, reaches: reaches ?? [] })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
const TODAY: Stage[] = [
  ["prd-writing-standards", "Write the PRD"], ["autonomous-prd-refinement", "Refine the PRD", ["prd_refined"]],
  ["technical-design-writing-standards", "Technical design"], ["review-technical-design", "Design review"],
  ["autonomous-design-refinement", "Refine the design", ["design_ready"]], ["phase-split", "Phase plan", ["requirements_finished"]],
];
const report = (ran: string[], next: string, milestones: string[], reaches: string[] = [], messages: { id: string; outcome: "worked_in" }[] = []) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: ran.map(skill => ({ skill, title: skill })), finished: true,
  next: { kind: next === "build" ? "build" : "requirements", skill: next, title: next, reaches },
  milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir, messages,
}) + "\n```" });
const view = () => buildSnapshot(h.engine).requirements!;

it.each([["review", "stops"], ["review", "reaches a usage limit"], ["feedback", "stops"]] as const)("checks billing again before launching a %s session, which then %s (AC-STAGE-04)", async (task, then) => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  // The stand-in Claude Code takes live messages; a live-messages notice recorded for its version turns them off, so feedback waits for a fresh session.
  h.engine.record.compatibility = [{ feature: "live_messages", agentId: "claude_code", agentVersion: "2.1.332", detail: "user_message_uuids was not a list of message IDs", observedAt: new Date().toISOString() }];
  const started = join(h.sandbox.root, "stage-started");
  const finish = join(h.sandbox.root, "stage-finish");
  const resetsAt = Math.floor(Date.now() / 1000) + 3_600;
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ touch: started }, { waitForFile: finish }, { write: { path: prd, content: PRD } }, { commit: "refine PRD" },
      report(["refine"], "design", ["prd_refined"]), { exit: 0 }] },
    { actions: then === "stops" ? [{ result: "Not finished." }, { exit: 0 }] : [{ refuse: { rateLimitType: "five_hour", resetsAt } }, { exit: 1 }] },
  ] }));
  const engine = h.engine;
  expect(await engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(started));
  if (task === "feedback") expect(await engine.addFeedback("Count crates too.")).toMatchObject({ ok: true });
  h.env.KILN_STANDIN_API_ORG = "fixture-api-org"; h.env.ANTHROPIC_API_KEY = "changed-billing-route-canary";
  writeFileSync(finish, "");
  await engine.settled();
  const stage = engine.record.requirements?.stages.at(-1);
  expect(stage?.task).toBe(task);
  expect(engine.record.billing?.hold).toMatchObject({ phaseKey: `req-${stage?.activityId}` });
  expect(h.claudeCalls()).toHaveLength(1);
  await engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: engine.billing.view.next!.readingId, kind: "paid", approved: true });
  expect(await engine.checkAgain(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(h.claudeCalls()).toHaveLength(2);
  expect(h.claudeCalls()[1]!.prompt).toContain(task === "review" ? "Make or refresh the stakeholder review" : "Message m-1:\nCount crates too.");
  // The session that makes the review the first time has a command on its card like any other work (Kiln Follow Your Run UI AC-STOP-02, AC-STOP-04).
  const card = buildSnapshot(engine).work!.find(one => one.key === `req-${stage!.activityId}`)!;
  expect([card.kind, card.state, card.terminal]).toEqual([task, then === "stops" ? "needs_you" : "waiting", expect.objectContaining(then === "stops"
    ? { kind: "reopens", lead: "Or finish it in a terminal, then check again", command: expect.stringMatching(/ && claude --resume \S+$/) }
    : { kind: "signs_in", lead: expect.stringContaining("then press Resume now"), command: "claude auth login" })]);
});

it("uses billing approval given before Start for the later feedback session (AC-STAGE-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  // The stand-in Claude Code takes live messages; a live-messages notice recorded for its version turns them off, so feedback waits for a fresh session.
  h.engine.record.compatibility = [{ feature: "live_messages", agentId: "claude_code", agentVersion: "2.1.332", detail: "user_message_uuids was not a list of message IDs", observedAt: new Date().toISOString() }];
  await waitFor(() => view().plan.status === "failed");
  const started = join(h.sandbox.root, "stage-started");
  const finish = join(h.sandbox.root, "stage-finish");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ touch: started }, { waitForFile: finish }, { write: { path: prd, content: PRD } }, { commit: "draft" },
      report(["draft"], "refine", []), { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nCount crates too.\n" } }, { commit: "feedback" },
      report([], "refine", [], [], [{ id: "m-1", outcome: "worked_in" }]), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] }));
  const engine = h.engine;
  h.env.KILN_STANDIN_API_ORG = "fixture-api-org"; h.env.ANTHROPIC_API_KEY = "approval-before-start-canary";
  await engine.refreshBilling();
  expect(await engine.start()).toMatchObject({ ok: false });
  expect(h.claudeCalls()).toHaveLength(0);
  await engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: engine.billing.view.next!.readingId, kind: "paid", approved: true });
  expect(await engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(started));
  expect(await engine.addFeedback("Count crates too.")).toMatchObject({ ok: true });
  writeFileSync(finish, "");
  await engine.settled();
  expect(engine.record.billing?.hold).toBeUndefined();
  expect(h.claudeCalls()[1]!.prompt).toContain("Message m-1:\nCount crates too.");
  expect(view().feedback[0]).toMatchObject({ state: "applied", appliedCommit: expect.any(String) });
});

it("keeps earlier launches on the completed stage after its commit is pushed", async () => {
  const launches = failingLaunches(["fails", "ok"]);
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, engineOptions: { launchControls: launches.controls }, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, report(["draft"], "refine", []), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(view().rows[0]).toMatchObject({ state: "done", details: { sessionId: expect.any(String), earlierLaunches: [{ at: expect.any(String), found: expect.stringContaining(IDENTITY_FAILURE) }] } });
});

it("pushes the current stage before Pause after holds a waiting feedback session (AC-STAGE-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  // The stand-in Claude Code takes live messages; a live-messages notice recorded for its version turns them off, so feedback waits for a fresh session.
  h.engine.record.compatibility = [{ feature: "live_messages", agentId: "claude_code", agentVersion: "2.1.332", detail: "user_message_uuids was not a list of message IDs", observedAt: new Date().toISOString() }];
  const started = join(h.sandbox.root, "stage-started");
  const finish = join(h.sandbox.root, "stage-finish");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ touch: started }, { waitForFile: finish }, { write: { path: prd, content: PRD } }, { commit: "draft" },
      report(["draft"], "refine", []), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] }));
  const engine = h.engine;
  expect(await engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(started));
  expect(engine.pause()).toMatchObject({ ok: true });
  expect(await engine.addFeedback("Count crates too.")).toMatchObject({ ok: true });
  writeFileSync(finish, "");
  await engine.settled();
  expect(buildSnapshot(engine).pause).toEqual({ pending: false, active: true, requestedAt: expect.any(String) });
  const pushed = git(h.sandbox, h.origin, "rev-parse", `refs/heads/${engine.record.settings.featureBranch}`).trim();
  expect(pushed).toBe(git(h.sandbox, engine.worktreePath, "rev-parse", "HEAD").trim());
  expect(view().feedback[0]).toMatchObject({ state: "waiting" });
  expect(h.claudeCalls()).toHaveLength(1);
  expect(await engine.start()).toMatchObject({ ok: true });
  await engine.settled();
  expect(h.claudeCalls()[1]!.prompt).toContain("Message m-1:\nCount crates too.");
  expect(engine.pause()).toMatchObject({ ok: false, reason: expect.stringContaining("Needs you") });
});

it.each(["early", "final"] as const)("clears a pending Pause after at the %s review (AC-STAGE-04)", async kind => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  const started = join(h.sandbox.root, "stage-started");
  const finish = join(h.sandbox.root, "stage-finish");
  const finalFiles = kind === "final" ? [
    { write: { path: `${dir}/technical-design.md`, content: DESIGN } },
    { write: { path: `${dir}/phase-1-return-intake.md`, content: PHASES["phase-1-return-intake.md"]! } },
  ] : [];
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ touch: started }, { waitForFile: finish }, { write: { path: prd, content: PRD } }, ...finalFiles,
      { write: { path: review, content: "<h1>Stakeholder review</h1>" } }, { commit: "refinement and review" },
      report(["refine", "stakeholder-review-package"], kind === "final" ? "build" : "design", ["prd_refined", "review_made"]), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] }));
  const engine = h.engine;
  expect(await engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(started));
  expect(engine.pause()).toMatchObject({ ok: true });
  expect(buildSnapshot(engine).pause).toEqual({ pending: true, active: false, requestedAt: expect.any(String), words: expect.anything() });
  writeFileSync(finish, "");
  await engine.settled();
  expect(engine.reviewStop).toBe(kind);
  expect(buildSnapshot(engine).pause).toMatchObject({ pending: false, active: false });
  expect(h.claudeCalls()).toHaveLength(1);
  if (kind === "early") {
    expect(await engine.resume()).toMatchObject({ ok: true });
    await engine.settled();
    expect(h.claudeCalls()).toHaveLength(2);
  } else {
    expect(engine.requirementsBuildPlan).toMatchObject({ ok: true });
    expect(h.claudeCalls()).toHaveLength(1);
  }
});

// The review's terminal hand-back is judged by billing as a stopped phase's is (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04).
it("withholds the review's terminal resume for a separate API route or a sign-out, never for a failed optional account reading (AC-SPEND-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { write: { path: review, content: "<h1>Stakeholder review</h1>" } }, { commit: "refinement and review" },
      report(["refine", "stakeholder-review-package"], "design", ["prd_refined", "review_made"]), { exit: 0 }] },
  ] }));
  const engine = h.engine;
  expect(await engine.start()).toMatchObject({ ok: true });
  await engine.settled();
  expect(engine.reviewStop).toBe("early");
  const { session } = engine.reviewHandBack()!;
  // The stage's own launch left the reading the review judges by; no refresh is needed.
  await waitFor(() => !!view().review!.resumeCommand);
  expect(view().review!.resumeCommand).toContain(`claude --resume ${session.sessionId}`);
  // The review's own terminal command, for talking it through (Kiln Follow Your Run UI AC-REVIEW-01, AC-STOP-02).
  expect(terminalOffer(engine, "review")).toEqual({ kind: "reopens", lead: "Or talk it through in a terminal", command: expect.stringContaining(`claude --resume ${session.sessionId}`) });
  // So does the page of the session that wrote it (Kiln Follow Your Run UI AC-SESSION-03).
  expect(Object.values(buildSnapshot(engine).sessionTerminals!)).toEqual([terminalOffer(engine, "review")]);
  // kiln status gives the same command with the review (Kiln Follow Your Run UI AC-CLI-01).
  expect(statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine).requirements).toMatchObject({ review: { kind: "early", terminal_command: { kind: "reopens", state: "current", command: (terminalOffer(engine, "review") as { command: string }).command } } });
  // With that conversation gone, a new session is told what waits and where to read it.
  const conversation = join(h.sandbox.root, readdirSync(h.sandbox.root, { recursive: true, encoding: "utf8" }).find(path => path.endsWith(`${session.sessionId}.jsonl`) && path.includes("projects"))!);
  renameSync(conversation, `${conversation}.kept`);
  expect(terminalOffer(engine, "review")).toMatchObject({ kind: "starts_new", lead: "Or talk it through in a terminal", line: "Starts a new session that is told what is waiting, because the conversation that wrote it can’t be reopened.", told: expect.stringContaining(review) });
  renameSync(`${conversation}.kept`, conversation);
  // An Anthropic API credential now in effect routes the conversation to separate API billing.
  h.env.ANTHROPIC_API_KEY = "review-api-route-canary";
  await engine.refreshBilling(true);
  expect(view().review!.resumeCommand).toBeUndefined();
  // Nor is a fresh session offered on it: the page gives the reason instead.
  expect(view().review).toMatchObject({ freshSessionCommand: "", terminalSpendingReason: expect.stringMatching(/API/) });
  expect(terminalOffer(engine, "review")).toEqual({ kind: "withheld", line: view().review!.terminalSpendingReason });
  delete h.env.ANTHROPIC_API_KEY;
  // An actual sign-out withholds it.
  const authFile = join(h.sandbox.root, "review-auth.json");
  h.env.KILN_STANDIN_ACCOUNT = authFile;
  writeFileSync(authFile, JSON.stringify({ loggedIn: false }));
  await engine.refreshBilling(true);
  expect(view().review!.resumeCommand).toBeUndefined();
  expect(view().review).toMatchObject({ freshSessionCommand: "", terminalSpendingReason: expect.stringMatching(/sign/i) });
  // An optional account reading that fails doesn't.
  writeFileSync(authFile, "unreadable");
  await engine.refreshBilling(true);
  expect(view().review!.resumeCommand).toContain(`claude --resume ${session.sessionId}`);
  // A fresh session is a new launch, which that account reading still refuses, as on a stopped phase's page.
  expect(view().review).toMatchObject({ freshSessionCommand: "", terminalSpendingReason: expect.any(String) });
  // Nor does a settings reading that failed, even when taken again: it found no separate route. A fresh session
  // waits for a reading, and the reason says Kiln couldn't check the account, not that the plan doesn't qualify.
  delete h.env.KILN_STANDIN_ACCOUNT;
  h.env.KILN_STANDIN_VERSION_FAILS = "1";
  await engine.refreshBilling(true);
  expect(view().review!.resumeCommand).toContain(`claude --resume ${session.sessionId}`);
  expect(view().review).toMatchObject({ freshSessionCommand: "", terminalSpendingReason: "Kiln couldn't check the Claude Code account: reading its settings failed." });
  // Detected metered evidence on a failed reading still withholds it.
  h.env.ANTHROPIC_API_KEY = "review-api-route-canary";
  await engine.refreshBilling(true);
  expect(view().review!.resumeCommand).toBeUndefined();
  delete h.env.ANTHROPIC_API_KEY;
  delete h.env.KILN_STANDIN_VERSION_FAILS;
});

// The Codex variant: the review's command resumes the Codex thread in its saved home, a failed account reading keeps it, a sign-out withholds it (AC-SPEND-04).
it("offers the review's Codex thread in a terminal on a failed account reading and withholds it on a sign-out (AC-SPEND-04)", async () => {
  const codex = codexWorkFixture();
  try {
    h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
    await waitFor(() => h.engine.planView().status === "failed");
    Object.assign(h.tools, { codex: codex.options.executable });
    codex.configureEnvironment(h.env);
    const script = join(h.sandbox.root, "write-review.mjs");
    writeFileSync(script, `
      import { mkdirSync, writeFileSync } from "node:fs";
      import { execFileSync } from "node:child_process";
      mkdirSync(${JSON.stringify(dir)}, { recursive: true });
      writeFileSync(${JSON.stringify(prd)}, ${JSON.stringify(PRD)});
      writeFileSync(${JSON.stringify(review)}, "<h1>Stakeholder review</h1>");
      execFileSync("git", ["add", ${JSON.stringify(dir)}]);
      execFileSync("git", ["commit", "-qm", "refinement and review"]);
    `);
    const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
    const method = join(codex.home, "skills", "using-the-enso-method");
    mkdirSync(method, { recursive: true });
    const codexSkill = join(method, "SKILL.md");
    writeFileSync(codexSkill, "# Codex requirements method\n");
    codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, itemFirst: true, ordinaryUsageAllowed: true,
      additionalSkills: ["using-the-enso-method"], skill: codexSkill, command: `${quote(process.execPath)} ${quote(script)}`,
      finalText: report(["refine", "stakeholder-review-package"], "design", ["prd_refined", "review_made"]).result });
    const engine = h.reopen();
    await engine.refreshAgents();
    expect(await engine.changeStageModel("kiln:next", { agentId: "codex", model: "gpt-6.1-sol", effort: "high" }, false)).toMatchObject({ ok: true });
    expect(await engine.start()).toMatchObject({ ok: true });
    await engine.settled();
    expect(engine.reviewStop).toBe("early");
    const { session } = engine.reviewHandBack()!;
    expect(session.agentId).toBe("codex");
    await engine.refreshBilling(true);
    expect(buildSnapshot(engine).requirements!.review!.resumeCommand).toMatch(/codex resume/);
    codex.set({ accountReadError: true });
    await engine.refreshBilling(true);
    expect(buildSnapshot(engine).requirements!.review!.resumeCommand).toMatch(/codex resume/);
    codex.set({ accountReadError: false, signedOut: true });
    await engine.refreshBilling(true);
    expect(buildSnapshot(engine).requirements!.review!.resumeCommand).toBeUndefined();
  } finally {
    await h?.engine.stop("sigint");
    await codex.sandbox.cleanup();
  }
}, 40_000);

it("shows a plan read that finishes during the first session at once, with every entry planned from the first (AC-PLAN-05)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-controls-"));
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder,
    planSessions: [{ actions: [{ touch: join(signals, "reading") }, { waitForFile: join(signals, "read") }, { result: "The stages:\n" + planBlock(TODAY) }, { exit: 0 }] }],
    sessions: [{ actions: [{ touch: join(signals, "drafting") }, { waitForFile: join(signals, "go") }, { result: "Not finished." }, { exit: 0 }] }] });
  await h.engine.refreshAgents();
  await waitFor(() => existsSync(join(signals, "reading")), 20_000);
  // Start doesn't wait for the plan: the first session runs as the Next stage row.
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(join(signals, "drafting")), 20_000);
  expect(view().plan.status).toBe("reading");
  writeFileSync(join(signals, "read"), "");
  // The read lands while that session runs, and the PRD, which showed no plan, takes it at once.
  await waitFor(() => view().plan.status === "read", 20_000);
  expect(h.engine.record.requirements!.planFingerprint).toBeDefined();
  expect(view().plan.canReadAgain).toBe(true);
  expect(view().rows.map(row => [row.key, row.state])).toEqual([
    ["kiln:next", "running"], ["prd-writing-standards#1", "planned"], ["autonomous-prd-refinement#1", "planned"], ["kiln:early", "planned"],
    ["technical-design-writing-standards#1", "planned"], ["review-technical-design#1", "planned"], ["autonomous-design-refinement#1", "planned"],
    ["phase-split#1", "planned"], ["kiln:final", "planned"], ["build", "planned"],
  ]);
  writeFileSync(join(signals, "go"), "");
  await h.engine.settled();
});

it("rechecks a billing hold on a stage by Everything committed, pushes and moves on, never by phase documents (AC-STAGE-02, AC-STAGE-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    // The draft leaves a file uncommitted: Needs you, as a phase stops.
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, { write: { path: `${dir}/notes.md`, content: "Notes.\n" } }, report(["prd-writing-standards"], "autonomous-prd-refinement", []), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "failed", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const key = h.engine.stoppedPhaseKey()!;
  expect(key).toMatch(/^req-/);
  // A changed credential holds Resume before the session runs again: a resume hold on a session with runs.
  h.env.KILN_STANDIN_API_ORG = "fixture-api-org"; h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
  expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.billing?.hold).toMatchObject({ phaseKey: key });
  expect(h.claudeCalls()).toHaveLength(1);
  // Check again with the work still uncommitted names it, on the hold.
  expect(await h.engine.checkAgain(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.billing?.hold?.checks?.find(check => check.name === "Everything committed")).toMatchObject({ passed: false, facts: [expect.stringContaining("notes.md")] });
  expect(h.engine.record.phases[key]!.doneAt).toBeUndefined();
  // The person commits it; Check again finds everything committed, pushes and moves on.
  git(h.sandbox, h.engine.worktreePath, "add", "-A");
  git(h.sandbox, h.engine.worktreePath, "commit", "-q", "-m", "notes");
  const head = git(h.sandbox, h.engine.worktreePath, "rev-parse", "HEAD").trim();
  expect(await h.engine.checkAgain(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.phases[key]!.doneAt).toBeDefined();
  expect(h.engine.record.requirements!.stages[0]!.pushedSha).toBe(head);
  expect(git(h.sandbox, h.origin, "rev-parse", `refs/heads/${h.engine.record.settings.featureBranch}`).trim()).toBe(head);
  // The session's report said it finished its stage, so Kiln records it from that report.
  expect(h.engine.record.requirements!.standing).toMatchObject({ next: { skill: "autonomous-prd-refinement" } });
  // The next stage's launch meets the same unapproved billing: a launch hold on a stage that never ran.
  const next = `req-${h.engine.record.requirements!.stages[1]!.activityId}`;
  expect(h.engine.record.billing?.hold).toMatchObject({ phaseKey: next }); expect(saidWorking(h)).toEqual([]);
  expect(h.claudeCalls()).toHaveLength(1);
  // Check again there, with billing still unapproved and everything committed, moves on as a stage finished by hand does, without running a session or reading phase documents.
  expect(await h.engine.checkAgain(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.phases[next]!.doneAt).toBeDefined();
  expect(h.engine.latestSession(next)?.runs ?? []).toHaveLength(0);
  expect(h.engine.record.requirements!.standing).toMatchObject({ unknown: true });
  expect(h.claudeCalls()).toHaveLength(1);
  // A stage settled by hand is a stage done, on its own row, though no session reported it (Kiln Follow Your Run UI AC-JOURNEY-02).
  expect(view().rows.filter(row => row.state === "done").map(row => row.key)).toEqual(h.engine.record.requirements!.stages.slice(0, 2).map(stage => stage.key));
  expect(new Set(view().rows.map(row => row.key)).size).toBe(view().rows.length);
  // Once billing is approved, Check again at the next launch hold clears it and the stage launches.
  const third = `req-${h.engine.record.requirements!.stages[2]!.activityId}`;
  expect(h.engine.record.billing?.hold).toMatchObject({ phaseKey: third });
  await h.engine.billingCommand("approval", { executionId: h.engine.record.executionId, readingId: h.engine.billing.view.next!.readingId, kind: "paid", approved: true });
  expect(await h.engine.checkAgain(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.claudeCalls()).toHaveLength(2);
  expect(h.engine.record.phases[third]!.doneAt).toBeUndefined();
});

it.each([false, true])("carries a reply at Needs you into a new stage session or releases Resume if its skill is missing (%s)", async missing => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    // Refused by a usage limit before any response.
    { actions: [{ refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  await h.engine.changeSettings({ resumeAfterUsageLimit: false });
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "failed", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const key = h.engine.stoppedPhaseKey()!;
  expect(key).toMatch(/^req-/);
  expect(h.engine.startedSessionOf(key)).toBeUndefined();
  // Work is left in the worktree, so Resume goes on in a new session, which is given the reply.
  writeFileSync(join(h.engine.worktreePath, "notes.md"), "Notes.\n");
  if (missing) {
    const path = join(h.sandbox.root, "claude-config", "skills", "using-the-enso-method", "SKILL.md");
    renameSync(path, path + ".disabled");
    const failed = await instruct(h.engine, "resume");
    expect(failed).toMatchObject({ state: "failed", reason: expect.stringContaining("using-the-enso-method") });
    expect(h.engine.commands.blocked).toBe(false);
    renameSync(path + ".disabled", path);
    expect(await instruct(h.engine, "check-again")).toMatchObject({ state: "completed" });
    await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(2);
    return;
  }
  const resumed = await h.engine.resume({ ...recoveryRequest(h.engine), note: "Count crates as well." });
  expect(resumed, JSON.stringify(resumed)).toMatchObject({ ok: true });
  await h.engine.settled();
  const call = h.claudeCalls()[1]!;
  expect(call.args).not.toContain("--resume");
  expect(call.prompt).toContain("Count crates as well.");
});

it("gives a stage's Needs you its own prompt, and a stage whose conversation can't be reopened carry-on, with Check again judging it as a stage (AC-STAGE-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ result: "Not finished.\n\n```kiln-question\nAre crates in scope?\n```" }, { exit: 0 }] },
    // Resume reopens nothing: the conversation can't be reopened.
    { noInit: true, actions: [] },
    // The carry-on's fresh session finishes the draft.
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, report(["prd-writing-standards"], "autonomous-prd-refinement", []), { exit: 0 }] },
  ] });
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "failed", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const key = h.engine.stoppedPhaseKey()!;
  expect(key).toMatch(/^req-/);
  // The fresh-session prompt is the stage session's own, never a phase's.
  const stop = buildSnapshot(h.engine).needsYou!;
  const sessionId = h.engine.latestSession(key)!.sessionId;
  expect(stop).toMatchObject({ phaseId: key, sessionId, resumeOffered: true,
    resumeCommand: expect.stringContaining(`claude --resume ${sessionId}`) });
  expect(stop.resumeCommand).toContain(h.engine.worktreePath);
  expect(terminalOffer(h.engine, key)).toMatchObject({ kind: "reopens", lead: "Or finish it in a terminal, then check again" });
  // It asked before it gave a report, and its card asks it (Kiln Follow Your Run UI AC-STOP-01).
  expect(buildSnapshot(h.engine).work).toMatchObject([{ kind: "stage", stop: { question: "Are crates in scope?" }, said: { text: "Not finished." } }]);
  const prompt = stop.freshSessionPrompt!;
  expect(prompt).toContain("run exactly its next requirements stage");
  expect(prompt).toContain("If the next step precedes PRD drafting, is the build, or the work already stands at one of these holds, run nothing and report where it stands.");
  expect(prompt).toContain("Feature branch:");
  expect(prompt).not.toContain("implement-from-requirements");
  expect(prompt).not.toContain("Closed");
  // It names the entry skill the stage's session was launched with.
  const skillPath = h.engine.record.requirements!.stages[0]!.skillPath!;
  expect(skillPath).toMatch(/using-the-enso-method/);
  expect(prompt).toContain(`using-the-enso-method skill at ${skillPath}`);
  writeFileSync(join(h.engine.worktreePath, "notes.md"), "Notes.\n");
  expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.phases[key]?.stop?.kind).toBe("not_resumable");
  expect(buildSnapshot(h.engine).needsYou).toMatchObject({ carryOn: { available: true }, resumeOffered: false });
  // Check again judges the stage by Everything committed, and the stop stays one carry-on ends.
  expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true });
  expect(h.engine.record.phases[key]?.stop).toMatchObject({ kind: "not_resumable", checks: [expect.objectContaining({ name: "Everything committed", passed: false })] });
  expect(h.engine.record.phases[key]?.doneAt).toBeUndefined();
  // Carry on starts a fresh session of the stage with its own prompt and the reply.
  git(h.sandbox, h.engine.worktreePath, "add", "notes.md");
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "notes");
  // Work still left, so carry-on starts a fresh session rather than moving on.
  writeFileSync(join(h.engine.worktreePath, "more.md"), "More.\n");
  expect(await h.engine.carryOn({ ...recoveryRequest(h.engine), note: "Count crates as well." })).toMatchObject({ ok: true });
  await waitFor(() => h.claudeCalls().length >= 3, 20_000);
  const call = h.claudeCalls()[2]!;
  expect(call.args).not.toContain("--resume");
  expect(call.prompt).toContain("run exactly its next requirements stage");
  expect(call.prompt).toContain("Count crates as well.");
});

it("moves a stage whose conversation can't be reopened on when Check again finds everything committed (AC-STAGE-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
    { noInit: true, actions: [] },
    { actions: [{ result: "Not finished either." }, { exit: 0 }] },
  ] });
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "failed", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const key = h.engine.stoppedPhaseKey()!;
  writeFileSync(join(h.engine.worktreePath, "notes.md"), "Notes.\n");
  expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.phases[key]?.stop?.kind).toBe("not_resumable");
  // The person finishes the stage by hand and commits it.
  mkdirSync(join(h.engine.worktreePath, dir), { recursive: true });
  writeFileSync(join(h.engine.worktreePath, prd), PRD);
  git(h.sandbox, h.engine.worktreePath, "add", ".");
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "draft by hand");
  expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true, outcome: "advanced" });
  expect(h.engine.record.phases[key]?.doneAt).toBeDefined();
  expect(h.engine.record.phases[key]?.stop).toBeUndefined();
  expect(h.engine.record.requirements!.standing).toMatchObject({ unknown: true });
  // The next stage session finds where the PRD stands.
  await h.engine.settled();
  expect(h.claudeCalls()).toHaveLength(3);
  expect(h.claudeCalls()[2]!.args).not.toContain("--resume");
});

it("counts a stage settled by hand once, on its own row, whatever its session reported (Kiln Follow Your Run UI AC-JOURNEY-02)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-by-hand-"));
  const unfinished = { result: report(["prd-writing-standards"], "prd-writing-standards", []).result.replace('"finished":true', '"finished":false') };
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: "The stages:\n" + planBlock(TODAY) }, { exit: 0 }] }], sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "half a draft" }, unfinished, { exit: 0 }] },
    { actions: [{ result: "No report at all." }, { exit: 0 }] },
    { actions: [{ touch: join(signals, "third") }, { waitForFile: join(signals, "go") }, report(["autonomous-prd-refinement"], "technical-design-writing-standards", []), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "read", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const seen = () => { const { plan, journey } = buildSnapshot(h.engine); return { done: journey!.parts[0]!.words, rows: plan!.sections[0]!.rows.filter(row => row.pill === "Done").map(row => row.title), titles: plan!.sections[0]!.rows.map(row => row.title) }; };
  const all = seen().titles;
  // The first says its stage isn't finished, and the person's Check again settles it as it stands.
  expect(await h.engine.checkAgain(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.claudeCalls()).toHaveLength(2);
  expect(seen()).toMatchObject({ done: "1 of 8 done", rows: ["prd-writing-standards"] });
  // The second leaves no report, and is settled the same way.
  expect(await h.engine.checkAgain(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await waitFor(() => existsSync(join(signals, "third")), 20_000);
  const { done, rows, titles } = seen();
  expect([done, rows.length]).toEqual(["2 of 8 done", 2]);
  expect(h.engine.record.requirements!.stages.slice(0, 2).map(stage => stage.key)).toEqual(["prd-writing-standards#1", "autonomous-prd-refinement#1"]);
  // Nothing is listed twice: the plan's rows and the one session still finding where the PRD stands.
  expect(titles).toHaveLength(all.length + 1);
  // The third finds the second one's stage unfinished and runs it: that stage is still one row, now with its own name.
  writeFileSync(join(signals, "go"), "");
  await h.engine.settled();
  expect(h.claudeCalls()).toHaveLength(4);
  expect(seen()).toMatchObject({ done: "2 of 8 done", rows: ["prd-writing-standards", "autonomous-prd-refinement"] });
  expect(seen().titles).toHaveLength(all.length);
  rmSync(signals, { recursive: true, force: true });
});

it("keeps every stage's one row when the plan is read while a stage it lists twice runs (Kiln Follow Your Run UI AC-PLAN-01)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-listed-twice-"));
  const at = (name: string) => join(signals, name);
  const twice: Stage[] = [["prd-writing-standards", "Write the PRD"], ["technical-design-writing-standards", "Technical design", ["prd_refined"]], ["technical-design-overview", "Design overview"], ["autonomous-design-refinement", "Refine the design", ["design_ready"]], ["technical-design-overview", "Design overview, refined"], ["phase-split", "Phase plan", ["requirements_finished"]]];
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder,
    planSessions: [{ actions: [{ touch: at("reading") }, { waitForFile: at("read") }, { result: "The stages:\n" + planBlock(twice) }, { exit: 0 }] }],
    sessions: [
      { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, { result: "No report." }, { exit: 0 }] },
      { actions: [report(["technical-design-writing-standards"], "technical-design-overview", []), { exit: 0 }] },
      { actions: [{ touch: at("overview") }, { waitForFile: at("go") }, { result: "Not finished." }, { exit: 0 }] },
    ] });
  await h.engine.refreshAgents();
  await waitFor(() => existsSync(at("reading")), 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(await h.engine.checkAgain(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await waitFor(() => existsSync(at("overview")), 20_000);
  // Before any plan is read, the stage done without a report counts beside the one that named itself (AC-JOURNEY-02).
  expect(buildSnapshot(h.engine).journey!.parts[0]!.words).toBe("2 done");
  writeFileSync(at("read"), "");
  await waitFor(() => view().plan.status === "read", 20_000);
  expect(view().rows.map(row => [row.key, row.state])).toEqual([
    ["prd-writing-standards#1", "done"], ["technical-design-writing-standards#1", "done"], ["technical-design-overview#1", "running"], ["kiln:early", "planned"], ["autonomous-design-refinement#1", "planned"],
    ["technical-design-overview#2", "planned"], ["phase-split#1", "planned"], ["kiln:final", "planned"], ["build", "planned"],
  ]);
  expect(buildSnapshot(h.engine).journey!.parts[0]!.words).toBe("2 of 8 done");
  writeFileSync(at("go"), "");
  await h.engine.settled();
  rmSync(signals, { recursive: true, force: true });
});

it("moves the plan past the entries a feedback session's report at a stop puts behind the work, and says where Kiln continues (AC-PLAN-06)", async () => {
  const feedbackReport = { result: "```kiln-report\n" + JSON.stringify({
    kilnReport: 1, ran: [], finished: true, next: { kind: "requirements", skill: "technical-design-writing-standards", title: "Technical design", reaches: [] },
    milestones: [{ name: "prd_refined", by: "this_session" }], prdDirectory: dir, messages: [{ id: "m-1", outcome: "worked_in" }],
  }) + "\n```" };
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: "The stages:\n" + planBlock(TODAY) }, { exit: 0 }] }], sessions: [
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
    // The feedback session refines the PRD the person wrote by hand and reports the early stop's milestone.
    { actions: [{ write: { path: prd, content: PRD + "\nRefined with the feedback.\n" } }, { commit: "feedback" }, feedbackReport, { exit: 0 }] },
    { actions: [{ write: { path: review, content: "<h1>Early</h1>" } }, { commit: "review" }, { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "stakeholder-review-package", title: "Stakeholder review" }], finished: true }) + "\n```" }, { exit: 0 }] },
  ] });
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "read", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  // The person finishes the draft by hand at Needs you, with feedback waiting: the standing is unknown and feedback runs first.
  mkdirSync(join(h.engine.worktreePath, dir), { recursive: true });
  writeFileSync(join(h.engine.worktreePath, prd), PRD);
  git(h.sandbox, h.engine.worktreePath, "add", prd);
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "draft by hand");
  expect(await h.engine.addFeedback("Count crates as well.")).toMatchObject({ ok: true });
  await h.engine.settled();
  const checked = await h.engine.checkAgain(recoveryRequest(h.engine));
  expect(checked, JSON.stringify(checked)).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("early");
  expect(h.engine.record.requirements!.stages.map(stage => stage.task)).toEqual(["stage", "feedback", "review"]);
  expect(view().notice?.changes).toContain("Kiln continues from Technical design, where the method found this PRD stands.");
  // The run began from source material, so no stage it passed over was done before Kiln (Kiln Follow Your Run UI AC-PLAN-01).
  expect(h.engine.record.requirementsBefore).toBeUndefined();
  expect(buildSnapshot(h.engine).plan!.sections[0]!.rows.filter(row => row.doneBefore)).toEqual([]);
  // Write and Refine are behind the work: the early review lists only what comes after them.
  expect(view().rows.filter(row => row.state === "planned" || row.state === "next").map(row => row.key)).toEqual([
    "technical-design-writing-standards#1", "review-technical-design#1", "autonomous-design-refinement#1", "phase-split#1", "kiln:final", "build",
  ]);
});

it("with no plan, still checks the Requirements stages row at Start after the Next stage row is changed (AC-PICK-06)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  // The Requirements stages row names a family this account's model list doesn't offer.
  writeModelDefaults(h.env, { requirements: { first: { agentId: "claude_code", family: "mythos", effort: "high" } } });
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  // The row lists its first choice as skipped with the reason, stated there once (Kiln Home Status and Navigation AC-BILL-06).
  await waitFor(() => view().rows[0]!.model?.choices?.[0]?.standing === "skipped", 20_000);
  expect(view().rows[0]!.model!.choices![0]!.why).toContain("Claude Code doesn't offer Mythos on this account.");
  expect(view().rows[0]!.model!.problem).toBeUndefined();
  expect(await h.engine.start()).toMatchObject({ ok: false, reason: expect.stringContaining("Claude Code doesn't offer Mythos on this account.") });
  // Changing only the first session's model leaves every later stage on the row that can't run, so Start still refuses and names that row.
  expect(await h.engine.changeStageModel("kiln:next", { agentId: "claude_code", model: "opus", effort: "high" }, false)).toEqual({ ok: true });
  expect(view().rows[0]!.model).toMatchObject({ from: "changed", choice: { model: "opus" } });
  const refused = await h.engine.start();
  expect(refused).toMatchObject({ ok: false, reason: expect.stringContaining("Claude Code doesn't offer Mythos on this account.") });
  expect((refused as { reason: string }).reason).toContain("Requirements stages row");
});

it("with no plan, a report that puts the technical design next leaves the early review's skill unknown, and keeps Kiln's name for the review row once it has run (AC-PLAN-01, AC-MODEL-03)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-controls-"));
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, report(["prd-writing-standards"], "autonomous-prd-refinement", []), { exit: 0 }] },
    // The refinement reaches the early stop, and its report names the stage after the stop: the technical design.
    { actions: [{ touch: join(signals, "refining") }, { waitForFile: join(signals, "go") }, { write: { path: prd, content: PRD + "\nRefined.\n" } }, { commit: "refine" }, report(["autonomous-prd-refinement"], "technical-design-writing-standards", ["prd_refined"], ["design_ready"]), { exit: 0 }] },
    { actions: [{ write: { path: review, content: "<h1>Early review</h1>" } }, { commit: "review" }, { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "stakeholder-review-package", title: "Stakeholder review" }], finished: true }) + "\n```" }, { exit: 0 }] },
  ] });
  // A choice remembered for the technical design must not reach the review that runs before it.
  writeFileSync(modelDefaultsPath(h.env), JSON.stringify({ schemaVersion: 1, rows: {}, skills: { "technical-design-writing-standards": { agentId: "claude_code", family: "sonnet", effort: "medium" } } }));
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "failed", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(join(signals, "refining")), 20_000);
  h.engine.pause();
  writeFileSync(join(signals, "go"), "");
  await h.engine.settled();
  const next = view().rows.find(row => row.state === "next")!;
  expect(next).toMatchObject({ key: "kiln:early", title: "Early stakeholder review", model: { from: "model_defaults", choice: { model: expect.stringContaining("fable") } } });
  expect(next.skill).toBeUndefined();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("early");
  // The review ran on the Requirements stages default, and its row keeps Kiln's name with the skill its own report gave.
  expect(h.claudeCalls()[2]!.args.join(" ")).toContain("fable");
  expect(view().rows.find(row => row.key === "kiln:early")).toMatchObject({ title: "Early stakeholder review", skill: "stakeholder-review-package", state: "done", addedByKiln: "early" });
});

it("with no plan, runs the stop's review under the key and skill its row shows, with its Change and the choice remembered for that skill (AC-MODEL-01, AC-MODEL-03)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-controls-"));
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, report(["prd-writing-standards"], "autonomous-prd-refinement", []), { exit: 0 }] },
    // The refinement reaches the early stop, and its report names the method's review skill next.
    { actions: [{ touch: join(signals, "refining") }, { waitForFile: join(signals, "go") }, { write: { path: prd, content: PRD + "\nRefined.\n" } }, { commit: "refine" }, report(["autonomous-prd-refinement"], "stakeholder-review-package", ["prd_refined"], ["review_made"]), { exit: 0 }] },
    { actions: [{ write: { path: review, content: "<h1>Early review</h1>" } }, { commit: "review" }, { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "stakeholder-review-package", title: "Stakeholder review" }], finished: true }) + "\n```" }, { exit: 0 }] },
  ] });
  writeFileSync(modelDefaultsPath(h.env), JSON.stringify({ schemaVersion: 1, rows: {}, skills: { "stakeholder-review-package": { agentId: "claude_code", family: "sonnet", effort: "medium" } } }));
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "failed", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(join(signals, "refining")), 20_000);
  h.engine.pause();
  writeFileSync(join(signals, "go"), "");
  await h.engine.settled();
  expect(h.engine.record.pause.activeSince).toBeDefined();
  // The Next row is the early review, keyed as its launch is, with the report's skill and the choice saved for it.
  const next = () => view().rows.find(row => row.state === "next")!;
  expect(next()).toMatchObject({ key: "kiln:early", title: "Early stakeholder review", skill: "stakeholder-review-package", model: { from: "saved", choice: { model: "sonnet", effort: "medium" }, change: { available: true } } });
  // A Change on that row is the one the launch uses.
  expect(await h.engine.changeStageModel("kiln:early", { agentId: "claude_code", model: "opus", effort: "high" }, false)).toEqual({ ok: true });
  expect(next().model).toMatchObject({ from: "changed", choice: { model: "opus", effort: "high" } });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("early");
  const launched = h.engine.record.requirements!.stages[2]!;
  expect(launched).toMatchObject({ key: "kiln:early", task: "review", expected: { skill: "stakeholder-review-package" } });
  const args = h.claudeCalls()[2]!.args;
  expect(args[args.indexOf("--model") + 1]).toBe("opus");
  // Once launched, the review row keeps the skill, so its Change can remember it for every PRD.
  expect(view().rows.find(row => row.key === "kiln:early")).toMatchObject({ skill: "stakeholder-review-package", state: "done" });
});

it("says on a PRD's first plan that a saved choice no longer applies, when the method changed after it was saved (AC-MODEL-04)", async () => {
  const UPDATED: Stage[] = [
    ["prd-writing-standards", "Write the PRD"], ["autonomous-prd-refinement", "Refine the PRD", ["prd_refined"]],
    ["technical-design-writing-standards", "Technical design"], ["design-review-and-refinement", "Review and refine the design", ["design_ready"]],
    ["phase-split", "Phase plan", ["requirements_finished"]],
  ];
  const signals = mkdtempSync(join(tmpdir(), "kiln-controls-"));
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ waitForFile: join(signals, "read") }, { result: planBlock(UPDATED) }, { exit: 0 }] }], sessions: [] });
  // The computer's earlier plan, from the method as it stood when the choice was saved, still in use within the last 30 days.
  const root = h.engine.planRoot;
  const used = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  writeJsonAtomically(planPath(root), { ...readPlanFile(root), plans: { claude_code: { "earlier-method": { methodUpdatedAt: "2026-10-01T00:00:00Z", readAt: "2026-10-01T00:00:00Z", usedAt: used, stages: TODAY.map(([skill, title, reaches]) => ({ skill, title, reaches: reaches ?? [] })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } } } } });
  writeFileSync(modelDefaultsPath(h.env), JSON.stringify({ schemaVersion: 1, rows: {}, skills: { "review-technical-design": { agentId: "claude_code", family: "sonnet", effort: "medium" } } }));
  h.engine.modelChoicesChanged();
  writeFileSync(join(signals, "read"), "");
  await h.engine.refreshAgents();
  await waitFor(() => view().plan.status === "read", 20_000);
  const row = (key: string) => view().rows.find(one => one.key === key)!;
  // The stage that replaced the saved skill runs on its default and says so; a stage the earlier plan had says nothing.
  expect(row("design-review-and-refinement#1")).toMatchObject({ savedChoiceUnmatched: { skill: "review-technical-design" }, model: { from: "model_defaults" } });
  expect(row("technical-design-writing-standards#1").savedChoiceUnmatched).toBeUndefined();
  expect(view().notice).toBeUndefined();
});
