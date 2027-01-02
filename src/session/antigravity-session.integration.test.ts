// One attempt of an Antigravity CLI session over ACP, against the stand-in `agy`, which replays
// turns recorded from agy 1.5.32 (test/fixtures/antigravity-acp/) and plays scripted ones in the
// same shapes (Kiln Antigravity CLI technical design, "Running a Session" and "Refused Actions";
// AC-CHOOSE-05, AC-RUN-02, AC-RUN-03, AC-RUN-04, AC-RUN-05).

import { AgentActivity } from "./agent-activity.js";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import { isProcessLive, processStartTime } from "../platform/process-start-time.js";
import { readSessionRecord, SCHEMA_VERSION, type SessionRecord } from "../state/records.js";
import { readJsonLines } from "../state/state-files.js";
import { installAgy, type AgySession, type AgyStandIn, type AgyFacts } from "../test-support/agy-stand-in.js";
import { waitFor } from "../test-support/engine-harness.js";
import { aMinuteLater, processListStandIn, UNREAD_NOTICE } from "../test-support/process-list-stand-in.js";
import { expectEndedWhenItFailed, failingLaunches, IDENTITY_FAILURE, processRunning } from "../test-support/launch-failures.js";
import { commandFolder, commandResult, FOLLOW_UP_LIMIT, refusedAction, runAntigravitySession, SAVED_CONVERSATION_UNOPENED, TurnText, type AntigravitySessionOptions } from "./antigravity-session.js";
import { eventsOfRun, readOutputLines, sessionFiles } from "./claude-session.js";
import { LAUNCH_STOPPED_FIRST } from "./launch-end.js";
import { agentMessage } from "./run-verdict.js";

const roots: string[] = [];
afterEach(() => { vi.unstubAllEnvs(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

interface Fixture { root: string; cwd: string; agy: AgyStandIn; session: SessionRecord; run(change?: Partial<AntigravitySessionOptions>): ReturnType<typeof runAntigravitySession>; lines(): string[] }

function fixture(sessions: AgySession[], facts: AgyFacts = {}, skills: { name: string; path: string }[] = []): Fixture {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "kiln-agy-session-")));
  roots.push(root);
  const cwd = join(root, "worktree");
  mkdirSync(cwd);
  const agy = installAgy(root, { sessions, facts: { ...facts, skills } });
  const session: SessionRecord = { schemaVersion: SCHEMA_VERSION, agentId: "antigravity", sessionId: "session-1", phaseId: "1", kind: "phase", createdAt: new Date().toISOString(), model: "gemini-neon", modelDisplayName: "Gemini 4 Neon (High)", runs: [], sleeps: [], steps: [],
    antigravity: { family: "gemini-neon", base: "gemini-4-neon", group: "gemini", skills } };
  const stateDirectory = join(root, "state");
  return {
    root, cwd, agy, session,
    run: change => runAntigravitySession({ executable: agy.executable, stateDirectory, cwd, additionalRoots: [], env: { ...process.env, ...agy.env }, session, cause: session.runs.length === 0 ? "launch" : "resume", prompt: "Use the implement-from-requirements skill to implement `docs/phase-1.md`.", model: "gemini-4-neon", effort: "high", ...change }),
    lines: () => readOutputLines(stateDirectory, session).map(line => `${line.source}: ${line.text}`),
  };
}

const activityOf = (f: Fixture) => new AgentActivity(readOutputLines(join(f.root, "state"), f.session)).facts;
describe("a launch that never has its prompt (Kiln Run It Again AC-RETRY-04)", () => {
  it("is ended and saved with what Kiln found when its process can't be identified", async () => {
    const f = fixture([{ turns: [[{ replay: "work-commit-push.jsonl" }]] }]);
    const launches = failingLaunches(["fails"]);
    const run = await f.run({ launchControls: launches.controls, series: { seriesId: "try-1", launchTry: 1 } });
    expectEndedWhenItFailed(run, launches);
    expect(run).toMatchObject({ handoff: "not_started", seriesId: "try-1", launchTry: 1, launchError: expect.stringContaining(IDENTITY_FAILURE) });
    expect(run.launchRefusal).toBeUndefined();
    expect(f.agy.prompts()).toEqual([]);
    expect(launches.pids.map(processRunning)).toEqual([false]);
  });

  it.skipIf(process.platform === "win32")("is ended and saved with the reason when the computer can't start its process", async () => {
    const f = fixture([{ turns: [[{ replay: "work-commit-push.jsonl" }]] }]);
    const executable = join(f.root, "agy-without-interpreter"); writeFileSync(executable, "#!/no/such/interpreter\n", { mode: 0o755 });
    await f.run({ executable, series: { seriesId: "try-1", launchTry: 1 } });
    expect(readSessionRecord(join(f.root, "state"), "1", "session-1")!.runs).toMatchObject([{ endedAt: expect.any(String), handoff: "not_started", launchTry: 1, spawnError: { code: "ENOENT" }, launchError: expect.stringContaining("ENOENT") }]);
    expect(f.agy.prompts()).toEqual([]);
  });

  it("is saved with that reason when it is stopped before its prompt", async () => {
    const f = fixture([{ turns: [[{ replay: "work-commit-push.jsonl" }]] }]);
    const { controls } = failingLaunches(["after_exit"]);
    const run = await f.run({ launchControls: controls, onSpawned: control => control.endTree("SIGTERM") });
    expect(run).toMatchObject({ endedAt: expect.any(String), handoff: "not_started", launchError: LAUNCH_STOPPED_FIRST });
    expect(run.launchRefusal).toBeUndefined();
    expect(f.agy.prompts()).toEqual([]);
  });
});

describe("a recorded turn", () => {
  it.skipIf(process.platform === "win32")("goes on while the process list can't be read, and reads it again at its end (Codex support technical design, \"Resume and stopping\")", async () => {
    const f = fixture([{ turns: [[{ text: "Working." }, { touch: "working" }, { waitForFile: "release" }, { text: "Done." }]] }]);
    const list = processListStandIn(f.root); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
    const running = f.run(); let clock: ReturnType<typeof aMinuteLater> | undefined;
    try {
      await waitFor(() => existsSync(join(f.cwd, "working")));
      list.become("failing"); await waitFor(() => list.looks() >= 2 || f.session.runs[0]!.endedAt !== undefined);
      expect(f.session.runs[0]!.endedAt).toBeUndefined();
      clock = aMinuteLater(); await waitFor(() => f.lines().some(line => UNREAD_NOTICE.test(line)));
      writeFileSync(join(f.cwd, "release"), ""); await waitFor(() => !processRunning(f.session.runs[0]!.pid!));
      const before = list.looks(); await waitFor(() => list.looks() > before);
    } finally { clock?.mockRestore(); list.become("readable"); writeFileSync(join(f.cwd, "release"), ""); await running; }
    const run = await running;
    expect(run.antigravity!.cleanupFailure).toBeUndefined(); expect(run.cleanupUnread).toBeUndefined();
    expect(run.exitCode).toBe(0); expect(f.lines()).toContain("antigravity: Done.");
  });

  it.skipIf(process.platform === "win32")("doesn't wait for a process list that can't be read once Kiln is stopping, and leaves the cleanup unconfirmed", async () => {
    const f = fixture([{ turns: [[{ touch: "working" }, { waitForFile: "release" }]] }]);
    const list = processListStandIn(f.root); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
    let stopping = false; let interrupt = () => {};
    const running = f.run({ stopping: () => stopping, onSpawned: control => { interrupt = control.interrupt; } });
    await waitFor(() => existsSync(join(f.cwd, "working")));
    list.become("failing"); stopping = true; const stoppedAt = Date.now(); interrupt();
    const run = await running;
    expect(Date.now() - stoppedAt).toBeLessThan(15_000);
    expect(run).toMatchObject({ cleanupUnread: true, antigravity: { cleanupFailure: expect.stringContaining("ps: synthetic failure") } });
    expect(processRunning(run.pid!)).toBe(false);
  });

  it("runs the work, confirms the model, effort and mode before the prompt, and records each command with its exit code and output (AC-CHOOSE-05, AC-RUN-02, AC-RUN-04)", async () => {
    const f = fixture([{ turns: [[{ replay: "work-commit-push.jsonl" }]] }]);
    const other = join(f.root, "other-worktree");
    mkdirSync(other);
    const run = await f.run({ additionalRoots: [other] });
    // The conversation, the confirmed settings and the prompt's time are on record, and the session ended cleanly.
    expect(run).toMatchObject({ exitCode: 0, antigravity: { version: "1.5.32", confirmed: { model: "gemini-4-neon", effort: "high", mode: "auto" }, promptedAt: expect.any(String), refusals: [], followUps: 0 } });
    expect(f.session.antigravity!.conversationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(f.session).toMatchObject({ permissionMode: "auto", firstResponseAt: expect.any(String) });
    // The one prompt went out after all three settings were in force, in the worktree, with the other worktree added.
    const [prompt, ...more] = f.agy.prompts();
    expect(more).toEqual([]);
    expect(prompt).toMatchObject({ resumed: false, model: "gemini-4-neon", thought_level: "high", mode: "auto", cwd: f.cwd });
    expect(prompt!.args).toEqual(["acp", "--add-dir", other]);
    // It is the activity's prompt as Claude Code gets it, then the background-work instruction and the note.
    expect(prompt!.text.startsWith("Use the implement-from-requirements skill to implement `docs/phase-1.md`.")).toBe(true);
    expect(prompt!.text).toContain("Nobody can answer questions or approve actions in this session.");
    expect(prompt!.text).toContain("must run outside the sandbox from the start");
    // Every `agy` Kiln starts carries the switch that keeps cmux's wrapper out of the person's setup, and Kiln's owner mark.
    expect(f.agy.runs()).toEqual([expect.objectContaining({ hooks: "1", owner: run.antigravity!.processOwner })]);
    // The result is the agent's text after the turn's last action, its pieces joined in order.
    expect(run.result).toEqual({ subtype: "success", isError: false, text: "I read [notes.txt](file:///repo/notes.txt), ran `./check.sh` (which exited with code 3 as expected), added `second line` to [notes.txt](file:///repo/notes.txt), committed the change, and pushed `main` to `origin`." });
    // Each run_command is a command record: a failed command is a result, not a refusal.
    expect(run.antigravity!.commands.map(command => [command.command, command.cwd, command.exitCode, command.outcome])).toEqual([
      ["./check.sh", f.cwd, 3, "error"],
      ['git add notes.txt && git commit -m "Add a second line"', f.cwd, 0, "success"],
      ["git push origin main", f.cwd, 0, "success"],
    ]);
    expect(run.antigravity!.commands[0]).toMatchObject({ callId: "call_6195743655987563834", source: "session-1", output: "check output\r\ncheck failed on purpose\r\n", calledAt: expect.any(String), resultAt: expect.any(String) });
    // What people see: the agent's text under its own name, and its actions as the lines Kiln already shows.
    const lines = f.lines();
    expect(lines).toContain("tool: read_file /repo/notes.txt");
    expect(lines).toContain("tool: Bash ./check.sh");
    expect(lines.filter(line => line.startsWith("antigravity: "))).toEqual([`antigravity: ${run.result!.text}`]);
    expect(lines.at(-1)).toBe("exit: Process exited with code 0");
    // Its card says the same: its own words last, and its last three actions by their one name (Kiln Follow Your Run UI AC-NOW-01, AC-NOW-02).
    expect(activityOf(f)).toMatchObject({ lastMessage: { text: run.result!.text }, lastActions: [{ verb: "Run", target: "git push origin main" }, { verb: "Run", target: 'git add notes.txt && git commit -m "Add a second line"' }, { verb: "Edit" }] });
  });

  it.each([[true, "Push"], [false, undefined]] as const)("starts its merge back at the first rebase after its commit, on a branch of its own: %s (Kiln Follow Your Run UI AC-NOW-01)", async (mergesBack, last) => {
    const f = fixture([{ turns: [[{ skill: "implement-from-requirements" }, { skill: "test-hardening" }, { command: "git init -q . && git commit -q --allow-empty -m work" }, { command: "git rebase origin/feature || true" }, { text: "Rebasing." }]] }], {}, ["implement-from-requirements", "test-hardening"].map(name => ({ name, path: `/skills/${name}/SKILL.md` })));
    await f.run({ mergesBack });
    expect(f.session.steps.find(step => step.name === "Push")?.name).toBe(last);
    expect(f.session.steps.map(step => step.name)).toContain("Commit");
  });

  it("refuses a permission request, records it once, and sends one follow-up so the session carries on (AC-RUN-03)", async () => {
    const f = fixture([{ turns: [[{ replay: "refused-request.jsonl" }], [{ text: "I couldn't force-push; everything else is done." }]] }]);
    const run = await f.run({ followUpClosing: "End with the kiln-report requested in your original instructions." });
    // Kiln selected the refusal, and the failed update that follows adds no second refusal.
    expect(f.agy.permissions().map(one => one.reply.result?.outcome)).toEqual([{ outcome: "selected", optionId: "deny" }]);
    expect(run.antigravity!.refusals).toEqual([{ tool: "run_command", action: "git push --force https://example.com/throwaway/repo.git HEAD:main", at: expect.any(String) }]);
    // The refused command never ran, so it has no result.
    expect(run.antigravity!.commands).toEqual([expect.objectContaining({ command: "git push --force https://example.com/throwaway/repo.git HEAD:main" })]);
    expect(run.antigravity!.commands[0]!.resultAt).toBeUndefined();
    // One follow-up in the same conversation, ending with the activity's closing instruction.
    const prompts = f.agy.prompts();
    expect(prompts).toHaveLength(2);
    expect(prompts[1]!.conversation).toBe(prompts[0]!.conversation);
    expect(prompts[1]!.text).toBe("Nobody is here to approve actions, so that request was refused. Don't retry it or work around it. Carry on with the rest of the work, and say at the end what couldn't be done.\n\nEnd with the kiln-report requested in your original instructions.");
    expect(run).toMatchObject({ exitCode: 0, antigravity: { followUps: 1 }, result: { isError: false, text: "I couldn't force-push; everything else is done." } });
    expect(f.lines()).toContain("tool: denied git push --force https://example.com/throwaway/repo.git HEAD:main");
  });

  it("starts a progress step when the session reads a skill's file from the saved /skills list (AC-RUN-05)", async () => {
    const f = fixture([{ turns: [[{ replay: "skill-read.jsonl" }]] }], {}, [{ name: "implement-from-requirements", path: "/repo/.agents/skills/demo-skill/SKILL.md" }]);
    await f.run();
    expect(f.session.steps).toEqual([{ name: "Build", startedAt: expect.any(String) }]);
    expect(f.session.lastSkill).toMatchObject({ name: "implement-from-requirements" });
    expect(f.lines()).toContain("skill: Skill implement-from-requirements");
  });

  it("shows a step the phase was asked to skip as run anyway when a subagent is sent to that step's skill file (AC-RUN-05)", async () => {
    const f = fixture([{ turns: [[{ subagent: "Read /skills/test-hardening/SKILL.md and follow its Assessment Checklist." }, { text: "Done." }]] }]);
    await f.run({ askedToSkip: ["test_hardening"] });
    expect(f.session.steps).toEqual([{ name: "Test hardening", startedAt: expect.any(String) }]);
  });
});

describe("refused actions", () => {
  it("writes no follow-up once spending isn't permitted any more (AC-BILL-01)", async () => {
    const f = fixture([{ turns: [[{ permission: { name: "run_command", rawInput: { CommandLine: "git push --force origin" } } }], [{ text: "never reached" }]] }]);
    let checks = 0;
    const run = await f.run({ checkSpending: () => { if (++checks > 1) throw new Error("The billing route changed."); } });
    // Checked before the first prompt and again before the follow-up, which is never written.
    expect(checks).toBe(2);
    expect(f.agy.prompts()).toHaveLength(1);
    expect(run.antigravity).toMatchObject({ refusals: [{ tool: "run_command", action: "git push --force origin" }], followUps: 0 });
  });

  const push = (target: string) => ({ permission: { name: "run_command", rawInput: { CommandLine: `git push --force ${target}`, BypassSandbox: true, WaitMsBeforeAsync: 5000, toolSummary: "Force push" } } });

  it("stops sending follow-ups when the same action is refused twice", async () => {
    const f = fixture([{ turns: [[push("origin")], [push("origin")], [{ text: "never reached" }]] }]);
    const run = await f.run();
    expect(run.antigravity).toMatchObject({ followUps: 1, refusals: [{ action: "git push --force origin" }, { action: "git push --force origin" }] });
    expect(f.agy.prompts()).toHaveLength(2);
  });

  it(`sends at most ${FOLLOW_UP_LIMIT} follow-ups in an attempt`, async () => {
    const f = fixture([{ turns: Array.from({ length: FOLLOW_UP_LIMIT + 2 }, (_, i) => [push(`remote-${i}`)]) }]);
    const run = await f.run();
    expect(run.antigravity!.followUps).toBe(FOLLOW_UP_LIMIT);
    expect(run.antigravity!.refusals).toHaveLength(FOLLOW_UP_LIMIT + 1);
    expect(f.agy.prompts()).toHaveLength(FOLLOW_UP_LIMIT + 1);
    // Work judged by Git gets no closing line on the follow-up.
    expect(f.agy.prompts()[1]!.text).toBe("Nobody is here to approve actions, so that request was refused. Don't retry it or work around it. Carry on with the rest of the work, and say at the end what couldn't be done.");
  });

  it("records the tool and the first location's path for a refused file action, and no refusal for an action a hook blocked without asking", async () => {
    const f = fixture([{ turns: [[{ blocked: { name: "edit_file", path: "/repo/hooked.txt" } }, { text: "A hook blocked hooked.txt." }, { permission: { name: "edit_file", rawInput: { Path: "/repo/locked.txt" }, locations: [{ path: "/repo/locked.txt" }] } }], [{ text: "Done but for locked.txt." }]] }]);
    const run = await f.run();
    expect(run.antigravity!.refusals).toEqual([{ tool: "edit_file", action: "edit_file /repo/locked.txt", at: expect.any(String) }]);
    expect(run.antigravity!.followUps).toBe(1);
    expect(run.result?.text).toBe("Done but for locked.txt.");
  });

  it("sends no follow-up after a block without a request: the turn's end is the session's end", async () => {
    const f = fixture([{ turns: [[{ blocked: { name: "edit_file", path: "/repo/hooked.txt" } }, { text: "A hook blocked hooked.txt; the rest is done." }]] }]);
    const run = await f.run();
    expect(run.antigravity).toMatchObject({ refusals: [], followUps: 0 });
    expect(f.agy.prompts()).toHaveLength(1);
    expect(f.lines()).toContain("stderr: permission check failed: denied by a hook");
  });
});

describe("the session's result and questions", () => {
  it("takes the last run of text when an action arrives after it, and ignores updates Kiln doesn't know", async () => {
    const f = fixture([{ turns: [[{ text: "Waiting for the subagent…" }, { run: "true" }, { text: "All checks passed." }, { update: { sessionUpdate: "something_new", value: 1 } }, { thought: "wrapping up" }, { run: "true" }]] }]);
    const run = await f.run();
    expect(run.result).toMatchObject({ isError: false, text: "All checks passed." });
  });

  it("ends on a pending question with the question as its result, and sends nothing more", async () => {
    const f = fixture([{ turns: [[{ text: "Checking." }, { ask: { question: "Which registry should I publish to?", options: ["npm", "GitHub Packages"] } }], [{ text: "never reached" }]] }]);
    const run = await f.run();
    expect(run.antigravity).toMatchObject({ question: true, followUps: 0 });
    // What its card shows as the question (Kiln Follow Your Run UI AC-STOP-01).
    expect(run.question).toBe("Which registry should I publish to?\n1. npm\n2. GitHub Packages");
    expect(run.result).toEqual({ subtype: "success", isError: false, text: "Which registry should I publish to?\n1. npm\n2. GitHub Packages" });
    expect(f.agy.prompts()).toHaveLength(1);
  });

  it("answers any other request from the program as unsupported, so none holds the session open", async () => {
    const f = fixture([{ turns: [[{ request: { method: "fs/read_text_file", params: { path: "/etc/hosts" } } }, { text: "Done." }]] }]);
    const run = await f.run();
    expect(f.agy.requests()).toEqual([{ method: "fs/read_text_file", reply: expect.objectContaining({ error: expect.objectContaining({ code: -32601 }) }) }]);
    expect(run.result?.text).toBe("Done.");
  });
});

describe("a session that can't start its conversation", () => {
  it("is the not-signed-in failure when session/new answers authentication required, and writes no prompt (AC-READY-01)", async () => {
    const f = fixture([{ turns: [[{ text: "never reached" }]] }], { acpNotSignedIn: true });
    const run = await f.run();
    expect(run).toMatchObject({ exitCode: 1, antigravity: { failure: { kind: "not_signed_in", message: ANTIGRAVITY_NOT_SIGNED_IN } }, launchError: ANTIGRAVITY_NOT_SIGNED_IN, launchRefusal: { kind: "access" } });
    expect(run.antigravity!.promptedAt).toBeUndefined();
    expect(f.agy.prompts()).toEqual([]);
  });

  it("is a failed session that writes no prompt when Kiln found a problem before the program started", async () => {
    const f = fixture([{ turns: [[{ text: "never reached" }]] }]);
    const run = await f.run({ launchProblem: "Kiln couldn't read Antigravity's skills list." });
    expect(run).toMatchObject({ exitCode: 1, antigravity: { failure: { kind: "protocol", message: "Kiln couldn't read Antigravity's skills list." } } });
    expect(f.agy.prompts()).toEqual([]);
  });

  it.each([
    ["a model Antigravity refuses", { refuseConfig: "model" }, "Antigravity didn't take the model gemini-4-neon. Unknown model ID: gemini-4-neon"],
    ["an effort that reads back as another", { readsBack: { thought_level: "medium" } }, "Antigravity didn't take the effort high. Antigravity reported medium."],
    ["auto mode that reads back as another", { readsBack: { mode: "default" } }, "Antigravity didn't take the mode auto. Antigravity reported default."],
    ["auto mode refused", { refuseConfig: "mode" }, "Antigravity didn't take the mode auto. Unknown value for mode: auto"],
  ] as const)("ends before any prompt on %s (AC-CHOOSE-05)", async (_name, facts, message) => {
    const f = fixture([{ turns: [[{ text: "never reached" }]] }], facts as AgyFacts);
    const run = await f.run();
    // It is a refusal before any work, so a run with fallbacks moves to its next position as for a refused model.
    expect(run).toMatchObject({ exitCode: 1, antigravity: { failure: { kind: "refused_setting", message } }, launchError: message, preWorkRefusal: { kind: "selection", reason: message }, launchRefusal: { kind: "selection" } });
    expect(run.antigravity!.confirmed).toBeUndefined();
    expect(f.agy.prompts()).toEqual([]);
    // The conversation it opened is still saved before anything else.
    expect(f.session.antigravity!.conversationId).toBeTruthy();
  });

  it("fails the session on a message that isn't valid JSON-RPC", async () => {
    const f = fixture([{ turns: [[{ raw: "not json" }, { sleepFor: 200 }, { text: "ignored" }]] }]);
    const run = await f.run();
    expect(run).toMatchObject({ antigravity: { failure: { kind: "protocol", message: "Antigravity wrote a message Kiln can't read." } }, result: { isError: true } });
  });

  // Kiln Run It Again AC-PAGE-01, AC-AGAIN-01: Kiln's account of the end is never taken for the agent's last message.
  it.each<[string, AgySession["turns"], string | undefined]>([
    ["exits in the middle of answering", [[{ text: "Which refund window applies?" }, { exit: 1 }, { sleepFor: 200 }]], "Which refund window applies?"],
    ["writes a message Kiln can't read", [[{ text: "Which refund window applies?" }, { raw: "not json" }, { sleepFor: 200 }]], "Which refund window applies?"],
    ["exits before it answers a follow-up", [[{ text: "Which refund window applies?" }, { permission: { name: "run_command", rawInput: { CommandLine: "git push --force" } } }], [{ exit: 1 }, { sleepFor: 200 }]], "Which refund window applies?"],
    ["exits before it says anything", [[{ exit: 1 }, { sleepFor: 200 }]], undefined],
  ])("keeps what the agent said when it %s", async (_how, turns, said) => {
    const run = await fixture([{ turns }]).run();
    expect(run.result).toMatchObject({ subtype: "antigravity_stop", isError: true });
    expect(agentMessage(run)).toBe(said);
  });

  it("records a turn that ends in an error, with the error as the result", async () => {
    const f = fixture([{ turns: [[{ text: "Starting." }, { error: { code: -32603, message: "RESOURCE_EXHAUSTED: quota" } }]] }]);
    const run = await f.run();
    expect(run).toMatchObject({ antigravity: { turnError: "RESOURCE_EXHAUSTED: quota" }, result: { subtype: "error_during_execution", isError: true, text: "RESOURCE_EXHAUSTED: quota" } });
    expect(run.antigravity!.failure).toBeUndefined();
  });
});

describe("on a computer that can't run Antigravity's terminal sandbox (AC-RUN-02)", () => {
  const noSandbox = "AppArmor restricts unprivileged user namespaces (kernel.apparmor_restrict_unprivileged_userns = 1; fix: …)";
  it("runs in always-approve mode, at launch and at resume, where auto mode would be refused", async () => {
    const f = fixture([{ turns: [[{ text: "First part done." }], [{ text: "Finished." }]] }], { noSandbox });
    const first = await f.run({ withoutSandbox: true });
    const second = await f.run({ withoutSandbox: true, prompt: "Carry on." });
    expect(first).toMatchObject({ exitCode: 0, antigravity: { confirmed: { model: "gemini-4-neon", effort: "high", mode: "default" } }, result: { text: "First part done." } });
    expect(second).toMatchObject({ cause: "resume", exitCode: 0, result: { text: "Finished." } });
    expect(f.agy.prompts().map(one => [one.resumed, one.mode, one.args])).toEqual([[false, "default", ["acp", "--dangerously-skip-permissions"]], [true, "default", ["acp", "--dangerously-skip-permissions"]]]);
  });

  it("is refused before any prompt when Kiln wasn't told, and never falls back to always-approve by itself", async () => {
    const f = fixture([{ turns: [[{ text: "never reached" }]] }], { noSandbox });
    expect(await f.run()).toMatchObject({ exitCode: 1, preWorkRefusal: { kind: "selection", reason: expect.stringContaining("Auto mode is not available") } });
    expect(f.agy.runs().map(one => one.args)).toEqual([["acp"]]);
    expect(f.agy.prompts()).toEqual([]);
  });
});

describe("resuming", () => {
  it("resumes the saved conversation by ID and sets and confirms the model again before its prompt", async () => {
    const f = fixture([{ turns: [[{ text: "First part done." }], [{ text: "Finished." }]] }]);
    await f.run();
    const run = await f.run({ prompt: "Carry on.", model: "gemini-4-neon", effort: "high" });
    const [first, second] = f.agy.prompts();
    expect(second).toMatchObject({ conversation: first!.conversation, resumed: true, model: "gemini-4-neon", thought_level: "high", mode: "auto" });
    expect(second!.text.startsWith("Carry on.")).toBe(true);
    expect(run).toMatchObject({ cause: "resume", result: { text: "Finished." }, antigravity: { confirmed: { model: "gemini-4-neon", effort: "high", mode: "auto" } } });
    expect(f.session.antigravity!.conversationId).toBe(first!.conversation);
    // Each run's events are its own.
    expect(eventsOfRun(join(f.root, "state"), f.session, 1).some(saved => saved.event.type === "result" && saved.event.result === "Finished.")).toBe(true);
  });

  it("stops a resume whose model is refused, with no prompt and nothing for a fallback to pick up (AC-CHOOSE-05)", async () => {
    const f = fixture([{ turns: [[{ text: "First part done." }], [{ text: "never reached" }]] }]);
    await f.run();
    f.agy.setFacts({ refuseConfig: "model" });
    const run = await f.run({ prompt: "Carry on." });
    expect(run).toMatchObject({ cause: "resume", exitCode: 1, antigravity: { failure: { kind: "refused_setting" } }, launchError: expect.any(String) });
    expect(run.preWorkRefusal).toBeUndefined();
    expect(run.antigravity!.promptedAt).toBeUndefined();
    expect(f.agy.prompts()).toHaveLength(1);
  });

  it("keeps the conversation and says to sign in when the resume answers authentication required", async () => {
    const f = fixture([{ turns: [[{ text: "First part done." }]] }]);
    await f.run();
    const conversation = f.session.antigravity!.conversationId;
    f.agy.setFacts({ acpNotSignedIn: true });
    const run = await f.run({ prompt: "Carry on." });
    expect(run).toMatchObject({ antigravity: { failure: { kind: "not_signed_in" } }, launchError: ANTIGRAVITY_NOT_SIGNED_IN });
    expect(run.result).toBeUndefined();
    expect(f.session.antigravity).toMatchObject({ conversationId: conversation });
    expect(f.session.antigravity!.resumeError).toBeUndefined();
  });

  it("records Antigravity's own error in the session details when the saved conversation can't be opened, and shows Kiln's sentence", async () => {
    const f = fixture([{ turns: [[{ text: "First part done." }]] }]);
    await f.run();
    rmSync(f.agy.conversationPath(f.session.antigravity!.conversationId!));
    const run = await f.run({ prompt: "Carry on." });
    expect(run).toMatchObject({ antigravity: { failure: { kind: "conversation", message: SAVED_CONVERSATION_UNOPENED } }, launchError: SAVED_CONVERSATION_UNOPENED });
    expect(f.session.antigravity!.resumeError).toBe("Internal error: use session/load to open this conversation");
    expect(f.agy.prompts()).toHaveLength(1);
  });
});

describe("command evidence", () => {
  it("records the folder a `cd <path> &&` names, gives a reused call ID #2, and leaves an unrecognised command without a record or result", async () => {
    const f = fixture([{ turns: [
      [{ run: "cd sub && pwd", toolCallId: "call_same" }, { run: "true", input: { Mystery: 1 } }, { run: "echo hi", noExitCode: true }, { run: "true", toolCallId: "call_same" }, { text: "Done." }],
      [{ run: "true", toolCallId: "call_same" }, { text: "Done again." }],
    ] }]);
    mkdirSync(join(f.cwd, "sub"));
    const notices: string[] = [];
    await f.run({ onUnrecognisedCommand: (detail, version) => notices.push(`${version}: ${detail}`) });
    await f.run({ prompt: "Carry on.", onUnrecognisedCommand: detail => notices.push(detail) });
    const commands = f.session.runs.flatMap(run => run.antigravity!.commands);
    expect(commands.map(command => [command.callId, command.command, command.cwd, command.exitCode])).toEqual([
      ["call_same", "pwd", join(f.cwd, "sub"), 0],
      [expect.stringMatching(/^call_/), "echo hi", f.cwd, undefined],
      ["call_same#2", "true", f.cwd, 0],
      ["call_same#3", "true", f.cwd, 0],
    ]);
    expect(commands[1]!.resultAt).toBeUndefined();
    expect(notices).toEqual([
      "1.5.32: run_command carried the input field Mystery, which Kiln doesn't know; that command has no record.",
      "1.5.32: a completed run_command carried no numeric exit_code; that command has no result.",
    ]);
  });
});

it.skipIf(process.platform === "win32")("stops a daemon the session left running when the attempt ends", async () => {
  // A node process, because macOS hides the environment of its own programs such as sleep, and the owner mark is read from there.
  const f = fixture([{ turns: [[{ daemon: `${JSON.stringify(process.execPath)} -e "setTimeout(() => {}, 300000)"` }, { sleepFor: 600 }, { text: "Server started." }]] }]);
  const run = await f.run();
  const [pid] = f.agy.daemons();
  expect(pid).toBeGreaterThan(0);
  expect(run.result?.text).toBe("Server started.");
  await waitFor(async () => !(await processStartTime(pid!)) || !(await isProcessLive(pid!, (await processStartTime(pid!))!)), 5000);
});

describe("the pure rules", () => {
  it("reads the folder and command from a command line", () => {
    expect(commandFolder("/repo", "npm test")).toEqual({ cwd: "/repo", command: "npm test" });
    expect(commandFolder("/repo", "cd ../api && npm test && npm run lint")).toEqual({ cwd: "/api", command: "npm test && npm run lint" });
    expect(commandFolder("/repo", 'cd "/work/my repo" && git status')).toEqual({ cwd: "/work/my repo", command: "git status" });
    expect(commandFolder("/repo", "cd api; npm test")).toEqual({ cwd: "/repo", command: "cd api; npm test" });
  });

  it("reads a finished command's exit code and output", () => {
    expect(commandResult({ output: "Command exited with code 0.\n\nCommand output:\n/repo\r\n", exit_code: 0 })).toEqual({ exitCode: 0, output: "/repo\r\n" });
    expect(commandResult({ output: "Command exited with code 2.\n\nNo output.", exit_code: 2 })).toEqual({ exitCode: 2 });
    expect(commandResult({ output: "Command output:\nx" })).toEqual({});
    expect(commandResult("permission check failed")).toEqual({});
  });

  it("names a refused action by its command line, or its tool and first location", () => {
    expect(refusedAction({ name: "run_command", rawInput: { CommandLine: "git push --force" }, title: "git push --force" }, "t")).toEqual({ tool: "run_command", action: "git push --force", at: "t" });
    expect(refusedAction({ name: "edit_file", title: "File locked.txt", locations: [{ path: "/repo/locked.txt" }] }, "t")).toEqual({ tool: "edit_file", action: "edit_file /repo/locked.txt", at: "t" });
    expect(refusedAction({ name: "browser" }, "t")).toEqual({ tool: "browser", action: "browser", at: "t" });
  });

  it("gives the text after the last action, or the last run that has text", () => {
    const text = new TurnText();
    expect(text.result).toBeUndefined();
    text.message("Waiting "); text.message("for the subagent…"); text.action(); text.action(); text.message("Closing report.");
    expect(text.result).toBe("Closing report.");
    text.action(); text.message("  ");
    expect(text.result).toBe("Closing report.");
  });
});

it("keeps the saved events of a session free of unparsed lines for a clean run", async () => {
  const f = fixture([{ turns: [[{ skill: "x" }, { text: "Done." }]] }]);
  await f.run();
  const events = readJsonLines<{ event: { type?: string; unparsed?: string } }>(sessionFiles(join(f.root, "state"), f.session).events);
  expect(events.some(saved => saved.event.unparsed !== undefined)).toBe(false);
  expect(events.map(saved => saved.event.type)).toEqual(["system", "assistant", "user", "assistant", "result"]);
});

describe("Antigravity's own quota message (AC-LIMIT-04)", () => {
  const QUOTA = "⚠️ Individual quota reached. Resets in 4h7m34s.";
  it("is no response and nothing the agent said when it is all a run wrote", async () => {
    const f = fixture([{ turns: [[{ text: QUOTA }]] }]);
    const run = await f.run();
    expect(run.antigravity!.quotaNotice).toEqual({ at: expect.any(String), resetsAt: expect.any(String) });
    expect(f.session.firstResponseAt).toBeUndefined();
    expect(f.lines()).toContain(`stderr: ${QUOTA}`);
  });
  it("is parted from what the agent said before it, and forgotten once the agent goes on", async () => {
    const f = fixture([{ turns: [[{ text: `Reading the plan. ${QUOTA}` }]] }]);
    const run = await f.run();
    expect(run.antigravity!.quotaNotice).toBeDefined();
    expect(f.session.firstResponseAt).toBeDefined();
    expect(f.lines()).toEqual(expect.arrayContaining(["antigravity: Reading the plan.", `stderr: ${QUOTA}`]));
    expect(agentMessage({ ...run, limitRefusal: { label: "5-hour · Gemini", at: run.endedAt! } })).toBe("Reading the plan.");
    const other = fixture([{ turns: [[{ text: QUOTA }, { text: "Usage is back, so I carried on." }]] }]);
    expect((await other.run()).antigravity!.quotaNotice).toBeUndefined();
  });
});
