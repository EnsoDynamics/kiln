// What a person can run in a terminal at a stop, from a real engine with real Git and the stand-in
// agent (Kiln Follow Your Run UI AC-STOP-02, AC-SESSION-03; technical design, "Terminal Commands"):
// the conversation Kiln let go of, a new session told where the work stands, or signing in first.
// The stops of a plan, a branch, an audit, the items that hold a run, a preflight, a step before the
// PRD, a merge and a push are proved where each is made, in its own tests.
import { chmodSync, existsSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHarness, landingSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import type { TakeoverHold } from "../live/target.js";
import { holding } from "../test-support/holds.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { buildSnapshot } from "./snapshot.js";
import { STARTING } from "./terminal-view.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const QUESTION = "Should a refund go to the card or to store credit?";
/** The same question asked through Claude's own tool, which a headless session answers with an error. */
const asksByTool: ScenarioSession = { actions: [{ rawEvent: { type: "assistant", parent_tool_use_id: null, message: { model: "claude-opus-5-5", content: [{ type: "tool_use", id: "q1", name: "AskUserQuestion", input: { questions: [{ question: QUESTION, options: [{ label: "Card" }, { label: "Store credit" }] }] } }] } }, withNewline: true }, { result: "The form saves." }, { exit: 0 }], noTranscript: true };
const asks = (more: Partial<ScenarioSession> = {}): ScenarioSession => ({ actions: [{ result: `The form saves.\n\n\`\`\`kiln-question\n${QUESTION}\n\`\`\`` }, { exit: 0 }], ...more });
async function stoppedAt(...sessions: ScenarioSession[]): Promise<Harness> {
  h = await createHarness({ sessions });
  await h.engine.start({ refinementConfirmed: true });
  await h.engine.settled();
  return h;
}
const recheck = async ({ engine }: Harness) => { expect(await engine.checkAgain(recoveryRequest(engine, "verify"))).toMatchObject({ ok: true, outcome: "still_stopped" }); await engine.settled(); };

describe("a phase that stopped", () => {
  it("asks its own question and reopens its conversation; signed out, it signs in first, and Check again then gives the conversation back", async () => {
    const current = await stoppedAt(asks());
    const session = current.engine.latestSession("1")!;
    const reopens = { kind: "reopens", lead: "Or finish it in a terminal, then check again", command: expect.stringMatching(new RegExp(`^cd \\S+ && claude --resume ${session.sessionId}$`)) };
    expect(terminalOffer(current.engine, "1")).toEqual(reopens);
    expect(buildSnapshot(current.engine).work).toMatchObject([{ key: "1", state: "needs_you", stop: { question: QUESTION }, said: { text: "The form saves." } }]);
    expect(buildSnapshot(current.engine).work![0]!.stop!.missing).toBeUndefined();

    const account = join(current.sandbox.root, "account.json");
    current.env.KILN_STANDIN_ACCOUNT = account;
    writeFileSync(account, JSON.stringify({ loggedIn: false }));
    await current.engine.refreshAgents();
    expect(terminalOffer(current.engine, "1")).toMatchObject({ kind: "signs_in", command: "claude auth login", line: expect.stringContaining("Press Check again afterwards") });
    // Signed in again in a terminal, which Kiln can't see until it looks.
    writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", email: "person@example.test" }));
    expect(terminalOffer(current.engine, "1")).toMatchObject({ kind: "signs_in" });
    // While the press is under way Kiln may be about to use the conversation, so no command shows.
    const pressed = recheck(current);
    expect(terminalOffer(current.engine, "1")).toEqual({ kind: "later", line: STARTING });
    await pressed;
    expect(terminalOffer(current.engine, "1")).toEqual(reopens);
    // An agent that can't be used, or that is gone, gives its reason and what settles it in the command's place, and the command back once it can be.
    current.env.KILN_STANDIN_VERSION = "2.1.310";
    await current.engine.refreshAgents();
    expect(terminalOffer(current.engine, "1")).toEqual({ kind: "withheld", line: expect.stringContaining("Claude Code 2.1.310 is older than Kiln supports. Install Claude Code 2.1.311 or later: claude update") });
    delete current.env.KILN_STANDIN_VERSION;
    const { claude } = current.tools;
    current.tools.claude = join(current.sandbox.root, "missing-claude");
    await current.engine.refreshAgents();
    expect(terminalOffer(current.engine, "1")).toEqual({ kind: "withheld", line: expect.stringMatching(/^Claude Code is not on PATH\. Install Claude Code .* and sign in\.$/) });
    current.tools.claude = claude!;
    await current.engine.refreshAgents();
    expect(terminalOffer(current.engine, "1")).toEqual(reopens);
    // The person's own check brought the list out under the question.
    expect(buildSnapshot(current.engine).work![0]!.stop).toMatchObject({ question: QUESTION, missing: expect.arrayContaining([expect.objectContaining({ name: "Phase document closed" })]) });

    // A Resume that can't read the plan starts no session: the question has had its turn, and the list stands alone.
    const plan = join(current.engine.worktreePath, "docs/prds/customer-returns/phase-1-return-intake.md");
    chmodSync(plan, 0o000);
    expect(await current.engine.resume(recoveryRequest(current.engine)).then(answer => answer.ok, () => false)).toBe(false);
    chmodSync(plan, 0o644);
    expect(current.engine.latestSession("1")!.runs).toHaveLength(1);
    const after = buildSnapshot(current.engine).work![0]!.stop!;
    expect(after.question).toBeUndefined();
    expect(after.missing!.map(one => one.name)).toContain("Phase document closed");
  });

  it("starts a new session told where it stands once its conversation is gone, from a private file outside the repository, or says why it can't", async () => {
    const current = await stoppedAt(asksByTool);
    expect(buildSnapshot(current.engine).work![0]!.stop!.question).toBe(`${QUESTION}\n1. Card\n2. Store credit`);
    const offer = terminalOffer(current.engine, "1")!;
    expect(offer).toMatchObject({ kind: "starts_new", line: "Starts a new session that is told where the work stands, because its conversation can’t be reopened.", command: `cd ${current.engine.worktreePath} && claude 'Phase 1 stopped before it was done. Read ${offer.file} first and follow it.'` });
    expect(offer.file).toBe(join(current.stateDirectory, "terminal-sessions", "1.md"));
    expect(statSync(offer.file!).mode & 0o777).toBe(0o600);
    // What Kiln's own prompt says for a fresh session, with what is missing and what was asked and said.
    for (const part of [buildSnapshot(current.engine).needsYou!.freshSessionPrompt.split("\n")[0]!, "- Phase doc closed", `> ${QUESTION}`, "> The form saves."]) expect(offer.told).toContain(part);
    expect(git(current.sandbox, current.engine.worktreePath, "status", "--porcelain")).toBe("");

    // The conversation is gone after a pause, and something else may still use its folder: no command, and why (Kiln Run Restart AC-CARRY-06).
    const target = { executionId: current.engine.record.executionId!, activityId: "phase-1", activityKey: "1", sessionId: "saved", attemptId: "saved", providerSessionId: "saved" };
    const obstacle = "Claude is open on this conversation in a terminal. Exit it first.";
    const paused = { target, operationId: "op", instructionId: "instruction", requestedAt: "2026-11-08T00:00:00Z", state: "pending", observedAt: "2026-11-08T00:00:00Z", reason: "Paused for takeover.", history: { state: "unavailable", reason: "missing" }, releasedAt: "2026-11-08T00:00:01Z" } satisfies TakeoverHold;
    current.engine.record.liveControl = holding({ ...paused, carryOnObstacle: obstacle });
    expect(terminalOffer(current.engine, "1")).toEqual({ kind: "withheld", line: obstacle });
    current.engine.record.liveControl = holding(paused);
    expect(terminalOffer(current.engine, "1")).toMatchObject({ kind: "starts_new" });
    delete current.engine.record.liveControl;

    // Checked again, the file says what that check found.
    expect(offer.told).not.toContain("not committed");
    writeFileSync(join(current.engine.worktreePath, "left-behind.txt"), "half\n");
    await recheck(current);
    expect(terminalOffer(current.engine, "1")!.told).toContain("1 new file (left-behind.txt), not committed");

    // A folder that can't be written withholds the command and says why.
    rmSync(dirname(offer.file!), { recursive: true });
    writeFileSync(dirname(offer.file!), "in the way");
    expect(terminalOffer(current.engine, "1")).toEqual({ kind: "withheld", line: expect.stringMatching(/^Kiln couldn’t write the file that tells a new session where this stands: /) });
    rmSync(dirname(offer.file!));
    expect(terminalOffer(current.engine, "1")).toEqual(expect.objectContaining({ kind: "starts_new", file: offer.file }));
  });
});

describe("a stop over the phase plan or the feature branch", () => {
  it("starts a new session told what Kiln found, though the phase it stands on has a conversation", async () => {
    const landing = landingSession();
    const current = await stoppedAt({ ...landing, actions: [{ bash: "rm docs/prds/customer-returns/phase-2b-store-credit.md" }, ...landing.actions] });
    // The phase lacks nothing else, so the plan's stop is the whole run's and stands without a card for it (AC-STOP-03).
    const snapshot = buildSnapshot(current.engine);
    expect(snapshot.work ?? []).toEqual([]);
    expect(snapshot.runStops).toMatchObject([{ title: "The phase plan needs fixing", terminal: { kind: "starts_new" } }]);
    expect(snapshot.runStops![0]!.checks.filter(check => !check.passed).map(check => check.name)).toEqual(["Phase plan reads"]);
    const offer = terminalOffer(current.engine, "1")!;
    expect(offer).toMatchObject({ kind: "starts_new", lead: "Fix it in a terminal, then check again", line: "Starts a new session that already knows the problem. Kiln found this itself, so the work’s own session doesn’t know of it." });
    expect(offer.told).toContain("phase-2-refunds.md lists 2b, which has no file.");

    // Beside work its own session left undone, that conversation is the one to go on with.
    writeFileSync(join(current.engine.worktreePath, "left-behind.txt"), "half\n");
    await recheck(current);
    const beside = buildSnapshot(current.engine);
    expect(beside.runStops).toMatchObject([{ title: "The phase plan needs fixing" }]);
    expect(beside.work![0]!.stop!.missing!.flatMap(one => one.facts).join(" ")).toContain("not committed");
    expect(beside.work![0]!.terminal).toMatchObject({ kind: "reopens", command: expect.stringContaining(`claude --resume ${current.engine.latestSession("1")!.sessionId}`) });
  });
});

describe("work Kiln still has, and work that is finished (AC-SESSION-03)", () => {
  it("says when a running phase's command will show, and holds a finished one's back until the run is at rest", async () => {
    h = await createHarness({ sessions: [] });
    const current = h, release = join(current.sandbox.root, "release");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [landingSession(), { actions: [{ waitForFile: release }, { result: "I stopped." }, { exit: 0 }] }] }));
    await current.engine.start({ refinementConfirmed: true });
    const second = () => current.engine.record.plan?.map(phase => phase.id).find(id => id !== "1" && current.engine.latestSession(id));
    await waitFor(() => current.claudeCalls().length === 2 && second() !== undefined);
    const key = second()!;
    const finished = () => buildSnapshot(current.engine).sessionTerminals!["1"];
    expect(terminalOffer(current.engine, key)).toEqual({ kind: "later", line: process.platform === "darwin"
      ? "Pause it first. The command shows here once the session has stopped, so two sessions never work on it at once."
      : "Kiln can’t pause this session. The command shows here once it needs you, so two sessions never work on it at once." });
    expect(finished()).toEqual({ kind: "later", line: "Kiln is still working on this PRD. The command shows here once the run stops, pauses, finishes or waits for you." });
    writeFileSync(release, "");
    await current.engine.settled();
    expect(terminalOffer(current.engine, key)).toMatchObject({ kind: "reopens" });
    expect(finished()).toEqual({ kind: "reopens", lead: "Go back to this conversation in a terminal", command: expect.stringContaining(`claude --resume ${current.engine.latestSession("1")!.sessionId}`) });
  });
});

describe("one phase after a restart (AC-STOP-03)", () => {
  it("keeps the interrupted phase's steps, and its conversation for a terminal until Resume Kiln", async () => {
    h = await createHarness({ sessions: [], engineOptions: { stopWaitMs: 500 } });
    const current = h, reached = join(current.sandbox.root, "reached");
    writeFileSync(current.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ skill: "enso-method:implement-from-requirements" }, { skill: "enso-method:deliverable-review" }, { touch: reached }, { waitForFile: join(current.sandbox.root, "never") }] }] }));
    await current.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(reached) && buildSnapshot(current.engine).current!.steps.some(step => step.name === "Deliverable review" && step.state === "current"));
    expect(current.engine.pause()).toEqual({ ok: true });
    await current.engine.stop("sigint");
    const engine = current.reopenFromDisk();
    await engine.decide({ review: true });
    const snapshot = buildSnapshot(engine);
    expect(snapshot.restart!.rows).toMatchObject([{ key: "1", action: "resume" }]);
    // It takes messages again once resumed only where its agent takes them at all (AC-MESSAGE-01).
    const reason = process.platform === "darwin" ? "It can be messaged once Kiln has resumed it." : "Claude Code can’t be messaged here.";
    expect(snapshot.work).toMatchObject([{ key: "1", state: "interrupted", message: { available: false, reason } }]);
    const last = engine.latestSession("1")!;
    expect([last, { ...last, agentId: "codex" as const }, { ...last, runs: [{ ...last.runs[0]!, live: { messageContract: "unrecognised" } as never }] }].map(session => engine.takesMessages(session))).toEqual([process.platform === "darwin", false, false]);
    expect(snapshot.work![0]!.steps!.slice(0, 2).map(step => [step.name, step.state])).toEqual([["Build", "finished"], ["Deliverable review", "current"]]);
    expect(terminalOffer(engine, "1", snapshot)).toMatchObject({ kind: "reopens", lead: "Or carry it on in a terminal, then resume" });
    // The pause chosen before the restart can still be taken back while the run waits for Resume Kiln (AC-PAUSE-02).
    expect(snapshot.pause).toMatchObject({ pending: true });
    expect(engine.controlView().controls.find(one => one.name === "cancel-pause")).toMatchObject({ available: true });
    expect(engine.cancelPause()).toEqual({ ok: true });
    expect(buildSnapshot(engine)).toMatchObject({ pause: { pending: false }, work: [{ key: "1", state: "interrupted" }] });
    engine.close();
  });
});
