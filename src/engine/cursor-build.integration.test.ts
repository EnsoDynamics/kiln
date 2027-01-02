import { AgentActivity } from "../session/agent-activity.js";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { afterEach, expect, it, vi } from "vitest";
import fs, { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { configureCursorOnly, installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { findExecutable } from "../platform/helper-process.js";
import { takeCursorCliLock } from "../billing/cursor-cli-lock.js";
import { sessionFiles } from "../session/claude-session.js";
import { LAUNCH_CONTROLS, LAUNCH_STOPPED_FIRST, type LaunchControls } from "../session/launch-end.js";
import { sentForms } from "../session/prompts.js";
import { readPendingLaunch } from "../state/pending-launch.js";
import { blindToLeftovers, expectCarriedOnFromEarlier, expectedEarlier, expectEndedWhenItFailed, expectLaunchedAgain, expectWaitedToLook, failingLaunches, instruct, leftByEarlierKiln, processRunning, recordsOf, slowTerminalChecks } from "../test-support/launch-failures.js";
import { buildSnapshot, sessionIdentity } from "./snapshot.js";
import { cacheSnapshot, handoffProjection, inspectionSnapshot } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { writeSessionRecord } from "../state/records.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { runPrdOn, writePrdSettings } from "../test-support/model-choices.js";
import { aMinuteLater, processListStandIn, UNREAD_NOTICE } from "../test-support/process-list-stand-in.js";

let h: Harness | undefined;
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); await h?.cleanup(); });
const phaseCard = (engine: Harness["engine"]) => buildSnapshot(engine).work!.find(one => one.key === "1")!;
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each(["manual", "automatic"] as const)("resumes a Grok Build-only phase on the exact conversation after a confirmed quota refusal (%s)", async mode => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  const scenario = join(root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan.", ...(mode === "automatic" ? { resetInSeconds: 5 } : {}) }));
  const engine = await configureCursorOnly(h);
  engine.record.settings.resumeAfterUsageLimit = true;
  const start = await engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toMatchObject({ ok: true });
  await engine.settled();
  const first = engine.latestSession("1");
  expect(first?.runs[0]?.cursor, JSON.stringify({ stop: engine.record.phases["1"]?.stop?.kind, cursor: first?.runs[0]?.cursor?.failure, result: first?.runs[0]?.result })).toMatchObject({ settled: true, terminal: true });
  expect(first?.runs[0]?.limitRefusal).toMatchObject({ agentId: "cursor" });
  // An error Cursor itself answered with stays the result, unlike Kiln's account of an end (Kiln Run It Again AC-PAGE-01, AC-AGAIN-01).
  expect(first?.runs[0]?.result).toMatchObject({ subtype: "error_during_execution", isError: true, text: expect.stringContaining("Usage limit reached") });
  if (mode === "automatic") {
    await waitFor(() => engine.latestSession("1")?.runs.length === 2, 30000);
    await engine.settled();
    const latest = engine.latestSession("1")!;
    expect(latest.runs[1]).toMatchObject({ cause: "limit_resume", cursor: { settled: true }, limitRefusal: { agentId: "cursor" } });
    expect(cursorTurns(root)[1]!.prompt).toContain("on the Grok Build account signed in now");
    expect(engine.record.phases["1"]?.wait).toBeUndefined();
    // A second refusal stops with the limit as the reason, and makes no third attempt on its own.
    expect(engine.record.phases["1"]?.stop).toMatchObject({ kind: "done_check", limit: { label: "Grok Build usage", resetsAt: expect.any(String) } });
    const attempts = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line));
    expect(attempts.map(turn => [turn.chat, turn.model])).toEqual([[first!.cursor!.chatId, attempts[0].model], [first!.cursor!.chatId, attempts[0].model]]);
    // The manual resume path continues the same conversation.
    writeFileSync(scenario, JSON.stringify({ status: "success" }));
    expect(await engine.resume({ ...recoveryRequest(engine), note: "Continue after the limit." })).toMatchObject({ ok: true });
    await engine.settled();
    expect(cursorTurns(root)).toHaveLength(3);
    expect(cursorTurns(root).at(-1)).toMatchObject({ chat: first!.cursor!.chatId, resume: true, prompt: expect.stringContaining("Continue after the limit.") });
    return;
  }
  expect(engine.record.phases["1"]?.wait).toBeUndefined();
  // With no reset instant, the stop gives the limit as the reason and offers no automatic time.
  expect(engine.record.phases["1"]?.stop).toMatchObject({ kind: "done_check", limit: { label: "Grok Build usage" } });
  expect(engine.record.phases["1"]?.stop?.limit?.resetsAt).toBeUndefined();
  // Its conversation still opens on the model it began on once another is chosen (Kiln Follow Your Run UI AC-STOP-02).
  await runPrdOn(engine, { agentId: "cursor", model: "composer-2.5", parameters: { fast: true } });
  await engine.refreshAgents();
  expect(phaseCard(engine).terminal).toMatchObject({ kind: "reopens", command: expect.stringContaining("fast=false") });
  await runPrdOn(engine, { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } });
  writeFileSync(scenario, JSON.stringify({ exitAfterInput: true }));
  const response = await engine.resume({ ...recoveryRequest(engine), note: "Use the earlier context." });
  expect(response, JSON.stringify(response)).toMatchObject({ ok: true });
  await engine.settled();
  const interrupted = engine.latestSession("1")!;
  expect(interrupted.cursor?.chatId).toBe(first!.cursor!.chatId);
  expect(interrupted.runs.at(-1)).toMatchObject({ exitCode: 1, cursor: { settled: true }, result: { text: expect.stringContaining("Grok Build exited before reporting a terminal result") } });
  // Cursor said nothing in that run, so Kiln's own sentence is never shown as its last message (Kiln Run It Again AC-PAGE-01).
  expect(buildSnapshot(engine).needsYou!.finalMessage ?? "").not.toContain("Grok Build exited");
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Finish in this conversation." })).toMatchObject({ ok: true });
  await engine.settled();
  const turns = join(root, "cursor-turns.jsonl");
  expect(existsSync(turns)).toBe(true);
  const [initial, continued, completed, ...extra] = readFileSync(turns, "utf8").trimEnd().split("\n").map(line => JSON.parse(line));
  expect(extra).toEqual([]);
  expect(completed.chat).toBe(first!.cursor!.chatId);
  expect(completed.prompt).toContain("Finish in this conversation.");
  expect(initial.prompt).toContain(join(root, "claude-config/skills/implement-from-requirements/SKILL.md"));
  expect(continued).toMatchObject({ chat: first!.cursor!.chatId, resume: true, cwd: initial.cwd, model: initial.model });
  expect(continued.prompt).toContain("Use the earlier context.");
  expect(engine.latestSession("1")?.runs.at(-1)).toMatchObject({ exitCode: 0, control: { delivered: true } });
});

// AC-USAGE-03: a reset instant schedules nothing when automatic recovery is off, and a
// billing-cycle date alone schedules nothing when it is on; both stop with the limit and keep the chat.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each([
  ["automatic recovery is off", false, { resetInSeconds: 8 }],
  ["only a billing-cycle date is given", true, { error: "You've reached your monthly usage limit. Your usage resets at 2026-12-15 with your billing cycle." }],
  ["the refusal's text comes only as Grok Build's last message", false, { errorInMessage: true, resetInSeconds: 8 }],
] as const)("makes no automatic Grok Build retry when %s", async (_case, automatic, refusal) => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan.", ...refusal }));
  const engine = await configureCursorOnly(h);
  expect(await engine.changeSettings({ resumeAfterUsageLimit: automatic })).toEqual({ ok: true });
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const chat = engine.latestSession("1")!.cursor!.chatId;
  expect(engine.latestSession("1")!.runs[0]?.limitRefusal).toMatchObject({ agentId: "cursor" });
  expect(engine.record.phases["1"]?.wait).toBeUndefined();
  expect(engine.record.phases["1"]?.stop).toMatchObject({ kind: "done_check", limit: { label: "Grok Build usage" } });
  const reset = engine.record.phases["1"]?.stop?.limit?.resetsAt;
  expect(reset === undefined).toBe(automatic);
  // Cross the reset Cursor actually reported, with time for an unwanted dispatch.
  const remaining = reset ? Math.max(0, Date.parse(reset) - Date.now()) : 0;
  await new Promise(resolve => setTimeout(resolve, remaining + 1500));
  await engine.settled();
  expect(cursorTurns(root)).toHaveLength(1);
  expect(engine.latestSession("1")!.runs).toHaveLength(1);
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(cursorTurns(root).at(-1)).toMatchObject({ chat, resume: true });
});

// AC-USAGE-03: an access failure when the automatic retry is due holds it with the reason,
// sends nothing, and keeps the conversation for a manual resume.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("holds the automatic Grok Build retry when Grok Build is signed out at the reset, keeping the chat", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root, scenario = join(root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan.", resetInSeconds: 10 }));
  usagePanel(root, "disabled");
  h.env.KILN_CURSOR_USAGE_REPORT = join(root, "cursor-usage.json");
  const engine = await configureCursorOnly(h);
  engine.record.settings.resumeAfterUsageLimit = true;
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const chat = engine.latestSession("1")!.cursor!.chatId;
  expect(engine.record.phases["1"]?.wait).toBeDefined();
  // AC-RUN-02: the wait shows Cursor's limit, its reset as the moment of the resume, and Cursor's account.
  const resetsAt = engine.latestSession("1")!.runs[0]!.limitRefusal!.resetsAt!;
  await waitFor(() => buildSnapshot(engine).waiting?.limit.account !== undefined, 2500);
  expect(Date.now()).toBeLessThan(Date.parse(resetsAt));
  expect(buildSnapshot(engine).waiting!.limit).toMatchObject({ agentId: "cursor", label: "Grok Build usage", resetsAt, automaticResume: { label: "Grok Build usage", at: resetsAt }, account: { email: engine.readers.cursor.state.account!.email }, allowancesObservation: { state: "current" } });
  h.env.KILN_CURSOR_FIXTURE = "signed-out";
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  await waitFor(() => engine.record.billing?.hold !== undefined, 30000);
  await engine.settled();
  expect(engine.record.billing?.hold).toMatchObject({ phaseKey: "1", action: "resume", reason: "Sign in to Grok Build and resume this conversation." });
  expect(cursorTurns(root)).toHaveLength(1);
  expect(engine.latestSession("1")!.cursor!.chatId).toBe(chat);
  h.env.KILN_CURSOR_FIXTURE = "personal";
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(cursorTurns(root).at(-1)).toMatchObject({ chat, resume: true });
});

// A long launch prompt shows in Cursor's editor as one collapsed paste, and an Enter that
// arrives with the paste can be lost with it. Found by the packaged proof on CLI 2026.11.22-e9042b2.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("submits a launch prompt whose first Enter Grok Build lost with the paste, exactly once", async () => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", launchSwallowEnter: 1 }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs[0]!;
  expect(run, JSON.stringify(run.cursor?.failure)).toMatchObject({ exitCode: 0, control: { submitted: true, delivered: true }, cursor: { settled: true } });
  const turns = readFileSync(join(h.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n");
  expect(turns).toHaveLength(1);
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("stops at Needs you when Grok Build never takes the launch prompt, instead of waiting", async () => {
  // Each of the three launches (Kiln Run It Again AC-RETRY-01) waits for its prompt to be taken.
  h = await createHarness({ sessions: [], engineOptions: { launchControls: { ...LAUNCH_CONTROLS, submitMs: 3000 } } });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", launchSwallowEnter: 9 }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs[0]!;
  expect(run.cursor).toMatchObject({ settled: true, promptUnsentAt: expect.any(String), failure: expect.stringMatching(/never sent it, so nothing reached the model/) });
  expect(run.cursor?.inputAttemptedAt).toBeUndefined();
  expect(engine.commands.blocked).toBe(false);
  expect(existsSync(join(h.sandbox.root, "cursor-turns.jsonl"))).toBe(false);
  expect(engine.record.phases["1"]?.stop, JSON.stringify(engine.record.phases["1"])).toBeDefined();
  expect(engine.phaseSessions("1")).toHaveLength(3);
  expect(buildSnapshot(engine).needsYou?.launchFailure).toMatchObject({ ran: "agent", launches: 3, error: expect.stringMatching(/never sent it/) });
}, 60_000);

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("lists a launch that ended before it began as soon as the next one is working, and opens a conversation again the same way, each once Kiln can tell that nothing is left running (AC-RETRY-01, AC-RETRY-02)", async () => {
  const launches = failingLaunches(["fails", "ok", "fails"]);
  h = await createHarness({ sessions: [], engineOptions: { launchControls: launches.controls, processWatchMs: 50 } });
  const release = join(h.sandbox.root, "release");
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ live: { tools: [{ command: "first", waitFor: release }] } }));
  const engine = await configureCursorOnly(h);
  const { couldLook } = blindToLeftovers(engine, launches);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => launches.pids.length === 2 && recordsOf(engine, "1").at(-1)?.runs[0]?.control?.submitted === true, 30_000);
  expectLaunchedAgain(engine, "1");
  const [ended, next] = recordsOf(engine, "1"); expectEndedWhenItFailed(ended!.runs[0]!, launches, Date.parse(next!.runs[0]!.startedAt));
  expect(buildSnapshot(engine).activities!.find(one => one.id === "1")!.details!.earlierLaunches).toEqual(expectedEarlier(engine, "1"));
  writeFileSync(release, "");
  await engine.settled();
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  const reopened = () => recordsOf(engine, "1")[1]!; let prompt: string | undefined;
  engine.onChange(() => { if (reopened().runs.length === 2) prompt ??= readPendingLaunch(h!.stateDirectory, reopened())?.prompt; });
  expect(await engine.resume({ ...recoveryRequest(engine), note: "The orders table." })).toMatchObject({ ok: true });
  await engine.settled();
  // A Kiln started again would know what that launch was to send by its saved digest (AC-HOLD-04).
  expect(sentForms(prompt!, "cursor", "phase", [], true).map(sent => createHash("sha256").update(sent).digest("hex"))).toContain(reopened().runs[1]!.control!.promptDigest);
  expect(recordsOf(engine, "1")[1]!.runs.map(run => [run.launchTry, run.handoff])).toEqual([[2, "confirmed"], [1, "not_started"], [2, "confirmed"]]);
  expect(cursorTurns(h.sandbox.root).filter(turn => turn.prompt.includes("The orders table."))).toHaveLength(1);
  expectWaitedToLook(engine, couldLook);
  expect(launches.pids.filter(processRunning)).toEqual([]);
}, 60_000);

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("goes on with the launches of a phase that an earlier Kiln left (Kiln Run It Again AC-HOLD-04)", async () => {
  const launches = failingLaunches(["fails"]);
  h = await createHarness({ sessions: [], engineOptions: { launchControls: launches.controls, launchBackoffMs: [60_000, 60_000], processWatchMs: 50 } });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => { const run = engine.record.phases["1"]?.sessionIds.length ? recordsOf(engine, "1")[0]!.runs[0] : undefined; return run?.launchError !== undefined && run.endedAt !== undefined; }, 30_000);
  await leftByEarlierKiln(h, "1");
  await expectCarriedOnFromEarlier(h, "1");
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("saves why a launch ended when Kiln stops before its prompt was sent (Kiln Run It Again AC-RETRY-04)", async () => {
  let stopped: Promise<unknown> | undefined;
  const launchControls: LaunchControls = { ...LAUNCH_CONTROLS, readIdentity: (...looked) => { stopped ??= h!.engine.stop("sigint"); return LAUNCH_CONTROLS.readIdentity(...looked); } };
  h = await createHarness({ sessions: [], engineOptions: { launchControls } });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => stopped !== undefined, 30_000); await stopped;
  expect(recordsOf(engine, "1").flatMap(one => one.runs)).toMatchObject([{ endedAt: expect.any(String), handoff: "not_started", launchError: LAUNCH_STOPPED_FIRST }]);
  expect(cursorTurns(h.sandbox.root)).toEqual([]);
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("launches again after its own folder couldn't be made, a folder's trust or a check for a terminal got no answer, but not while a terminal has the conversation open (Kiln Run It Again AC-RETRY-01, AC-RETRY-04)", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root, scenario = join(root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan.", trustCrashes: true }));
  const engine = await configureCursorOnly(h);
  // Beside the worktree, so the launch adds the folder and has Cursor CLI trust it.
  engine.record.settings.workspaceFolder = join(root, "beside");
  const runs = () => (engine.record.phases["1"]?.sessionIds.length ? recordsOf(engine, "1") : []).flatMap(one => one.runs);
  let answers = false;
  engine.onChange(() => {
    if (answers || !runs()[1]?.endedAt) return;
    answers = true; // Once, since the third launch reads the file.
    writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  });
  // The folder is made in /tmp itself, which a test can't fill up.
  const { mkdtempSync } = fs;
  try {
    fs.mkdtempSync = ((prefix: string, ...more: []) => {
      if (prefix === "/tmp/kiln-cr-" && !runs()[0]?.endedAt) throw Object.assign(new Error("ENOSPC: no space left on device, mkdtemp"), { code: "ENOSPC" });
      return mkdtempSync(prefix, ...more);
    }) as typeof mkdtempSync;
    syncBuiltinESMExports();
    expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await engine.settled();
  } finally { fs.mkdtempSync = mkdtempSync; syncBuiltinESMExports(); }
  expect(runs(), JSON.stringify(buildSnapshot(engine).needsYou)).toMatchObject([
    { launchTry: 1, handoff: "not_started", endedAt: expect.any(String), launchError: expect.stringContaining("ENOSPC"), cursor: { settled: true } },
    { launchTry: 2, handoff: "not_started", endedAt: expect.any(String), launchError: expect.stringContaining("could not trust"), cursor: { settled: true } },
    { launchTry: 3, handoff: "confirmed" },
  ]);
  expect(buildSnapshot(engine).needsYou!.earlierLaunches).toHaveLength(2);
  const slow = slowTerminalChecks(() => runs().length === 4 && !runs()[3]!.endedAt);
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(slow.count).toBe(1);
  expect(runs().slice(3)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining("Cannot check whether another terminal") }, { launchTry: 2, handoff: "confirmed" }]);
  expect(cursorTurns(root)).toHaveLength(2);
  const elsewhere = join(root, "elsewhere"); mkdirSync(elsewhere);
  writeFileSync(join(elsewhere, "agent"), "setInterval(() => {}, 1 << 30);\n");
  const terminal = spawn(process.execPath, [join(elsewhere, "agent"), "--resume", engine.latestSession("1")!.cursor!.chatId!], { stdio: "ignore" });
  try {
    await engine.resume(recoveryRequest(engine));
    await engine.settled();
    expect(runs().slice(5)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchRefusal: { kind: "reopen" } }]);
    expect(cursorTurns(root)).toHaveLength(2);
  } finally { terminal.kill("SIGKILL"); }
}, 60_000);

// Kiln refuses a launch it can't set up before Cursor's own facts are recorded, which leaves the conversation as it was.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("ends a resume it can't set up with the reason, once, and resumes the conversation afterwards (Kiln Run It Again AC-RETRY-04, AC-HOLD-01)", async () => {
  h = await createHarness({ sessions: [] });
  const scenario = join(h.sandbox.root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  const path = h.env.PATH;
  h.env.PATH = "/usr/bin:/bin:/usr/sbin:/sbin";
  await engine.resume(recoveryRequest(engine));
  await engine.settled();
  const [session, ...others] = recordsOf(engine, "1");
  expect(others).toEqual([]);
  expect(session!.runs).toHaveLength(2);
  expect(session!.runs[1]).toMatchObject({ handoff: "not_started", endedAt: expect.any(String), launchError: "Install tmux to run Grok Build sessions.", launchRefusal: { kind: "session" } });
  expect(engine.commands.blocked).toBe(false);
  h.env.PATH = path;
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(recordsOf(engine, "1")[0]!.runs.at(-1)).toMatchObject({ exitCode: 0, handoff: "confirmed", cursor: { settled: true } });
});

// Cursor saves a prompt with its whitespace normalized, so a note with a tab or a run of blank
// lines, or an embedded audit report ending in a newline, must not read as a different prompt.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("resumes with a note holding a tab and a run of blank lines, and accounts for the saved prompt", async () => {
  h = await createHarness({ sessions: [] });
  const scenario = join(h.sandbox.root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Use\tthe earlier context.\n\n\n\nThen finish." })).toMatchObject({ ok: true });
  await engine.settled();
  const resumed = engine.latestSession("1")!.runs.at(-1)!;
  expect(resumed, resumed.cursor?.failure).toMatchObject({ exitCode: 0, control: { submitted: true }, cursor: { settled: true } });
  expect(resumed.cursor?.failure).toBeUndefined();
  const turns = readFileSync(join(h.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { prompt: string });
  expect(turns.at(-1)!.prompt).toContain("Use  the earlier context.\n\nThen finish.");
});

// Cursor saves the model's closing narration and its report as one final message.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("reads a Grok Build preflight's report after the narration before it, and stops on its items", async () => {
  h = await createHarness({ sessions: [], preflight: true });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", finalText: "All checks are done. I changed nothing in the worktree.\n\nPreflight: 1 item needs you\n\n1. Run `gh auth login`.\n\n2 phases." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const activity = engine.record.preflight!.activities.at(-1)!;
  expect(activity.result).toMatchObject({ outcome: "items", headline: "Preflight: 1 item needs you", items: ["Run `gh auth login`."] });
  expect(engine.latestSession("1")).toBeUndefined();
});

// What `agent usage --json` reports to the passive usage read: the monthly limit at 10%, with this pay-as-you-go mode.
const usagePanel = (root: string, mode: string) => writeFileSync(join(root, "cursor-usage.json"), JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 10, resetsAt: "2026-12-24T16:44:36Z", payAsYouGo: { mode }, partialFailure: null }));
const cursorTurns = (root: string) => existsSync(join(root, "cursor-turns.jsonl")) ? readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { chat: string; prompt: string; resume?: boolean; model: string; addDirs?: string[]; sandbox?: string; alwaysApprove?: boolean; hooksEnabled?: (string | null)[] }) : [];

// AC-SPEND-01 and AC-RUN-07: a controlled paid transition. The account crosses into payable
// on-demand charges between the reviewed reading and the launch; Kiln asks for nothing more.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("launches a Grok Build subscription that has crossed into payable on-demand charges with no Kiln spending decision", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  usagePanel(root, "disabled");
  const engine = await configureCursorOnly(h);
  engine.modelChoicesChanged(); await engine.refreshBilling();
  const route = () => buildSnapshot(engine).agents.find(a => a.agentId === "cursor")!.spendingRoutes![0]!;
  await waitFor(() => !!route().billing.next?.spending, 20000);
  expect(route().billing.next!.spending!.charges).toEqual([expect.objectContaining({ required: "subscription", route: "Cursor personal included pools" })]);
  // Composer 2.5 draws on the allowance Cursor CLI reports, so its route shows that meter.
  expect(route().meter).toMatchObject({ label: "Grok Build models", percent: 10 });
  // AC-MODEL-01: the review names the exact configuration it reviews, not only the model ID.
  expect(route().model).toBe("composer-2.5[fast=false]");
  usagePanel(root, "enabled");
  engine.modelChoicesChanged(); await engine.refreshBilling();
  // Cursor CLI 2.x reports that pay-as-you-go is on but not its limit.
  await waitFor(() => route().billing.next?.spending?.charges[0]?.exposure === "Spending limit unreadable, potentially uncapped", 20000);
  expect(route().billing).toMatchObject({ canLaunch: true, decisions: [], next: { canApprove: false, spending: { permitted: true, charges: [{ required: "subscription", exposure: "Spending limit unreadable, potentially uncapped" }] } } });
  const start = await engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toEqual({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs[0]!;
  expect(run, JSON.stringify(run.cursor?.failure)).toMatchObject({ exitCode: 0, billing: { route: "subscription", approved: true } });
  expect(run.billing!.spending!.charges).toEqual([expect.objectContaining({ required: "subscription", exposure: "Spending limit unreadable, potentially uncapped" })]);
  expect(engine.record.billing?.spending?.decisions ?? []).toEqual([]);
  expect(engine.record.billing?.hold).toBeUndefined();
  expect(cursorTurns(root)).toHaveLength(1);
});

// AC-SPEND-04: a missing optional account reading never interrupts the saved conversation.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("resumes the same Grok Build chat when every optional account reading fails", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root, scenario = join(root, "cursor-scenario.json");
  // A confirmed quota refusal leaves a saved conversation to resume.
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const chat = engine.latestSession("1")!.cursor!.chatId;
  h.env.KILN_CURSOR_FIXTURE_ACCOUNT_FAILS = "1";
  await engine.refreshBilling();
  // A fresh launch stays refused, but the saved chat's terminal resume is still offered, on the stopped page and by kiln handoff.
  const target = engine.billingTarget("cursor", engine.latestSession("1")!.cursor!.launchSpec);
  expect(engine.billing.forTarget(target).next?.readinessError).toMatch(/Cannot identify the signed-in Grok Build user/);
  expect(engine.billing.forTarget(target).canLaunch).toBe(false);
  expect(buildSnapshot(engine).needsYou?.resumeCommand).toContain(`--resume ${chat}`);
  const handoff = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), engine.latestSession("1")!.sessionId, h.env, engine);
  expect(handoff.data).toMatchObject({ resumable: true, resume_command: expect.stringContaining(`--resume ${chat}`) });
  // With Kiln not running too, unless the terminal carries a Cursor API key or endpoint.
  cacheSnapshot(engine, inspectionSnapshot(engine));
  const offline = (env: NodeJS.ProcessEnv) => handoffProjection(readWork(stateRoot(env), h!.stateDirectory), engine.latestSession("1")!.sessionId, env);
  expect((await offline(h.env)).data).toMatchObject({ resumable: true, resume_command: expect.stringContaining(`--resume ${chat}`) });
  for (const key of ["CURSOR_API_KEY", "CURSOR_API_ENDPOINT"]) expect((await offline({ ...h.env, [key]: "terminal-canary" })).data).toMatchObject({ resumable: false, resume_command: null });
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  // The reading fails again after the last look at the account, as the saved chat reopens.
  const admission = engine as unknown as { recheckPreparationAdmission(...args: unknown[]): Promise<void> };
  const recheck = admission.recheckPreparationAdmission.bind(engine);
  admission.recheckPreparationAdmission = async (...args) => { await recheck(...args); await engine.refreshBilling(true); };
  const response = await engine.resume(recoveryRequest(engine));
  expect(response, JSON.stringify(response)).toMatchObject({ ok: true });
  await engine.settled();
  expect(engine.record.billing?.hold).toBeUndefined();
  const [first, resumed, ...extra] = cursorTurns(root);
  expect(extra).toEqual([]);
  expect(resumed).toMatchObject({ chat, resume: true, model: first!.model });
  expect(engine.latestSession("1")!.cursor!.chatId).toBe(chat);
  expect(engine.latestSession("1")!.runs.at(-1)).toMatchObject({ exitCode: 0, billing: { route: "subscription" } });
});

// AC-SPEND-04: an actual sign-out is honored, and the conversation is kept for when the person signs back in.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("holds a Grok Build resume after sign-out, keeping the chat, and resumes it once signed in again", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root, scenario = join(root, "cursor-scenario.json");
  // A confirmed quota refusal leaves a saved conversation to resume.
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const chat = engine.latestSession("1")!.cursor!.chatId;
  h.env.KILN_CURSOR_FIXTURE = "signed-out";
  // A sign-out withholds the terminal resume as well (AC-SPEND-04).
  expect(buildSnapshot(engine).needsYou?.resumeCommand).toContain(`--resume ${chat}`);
  await engine.refreshBilling();
  expect(buildSnapshot(engine).needsYou?.resumeCommand).toBeUndefined();
  const handoff = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), engine.latestSession("1")!.sessionId, h.env, engine);
  expect(handoff.data).toMatchObject({ resumable: false, resume_command: null });
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  await engine.resume(recoveryRequest(engine));
  await engine.settled();
  expect(engine.record.billing?.hold).toMatchObject({ phaseKey: "1", action: "resume", reason: expect.stringContaining("Sign in to Grok Build") });
  expect(cursorTurns(root)).toHaveLength(1);
  expect(engine.latestSession("1")!.cursor!.chatId).toBe(chat);
  h.env.KILN_CURSOR_FIXTURE = "personal";
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(cursorTurns(root).at(-1)).toMatchObject({ chat, resume: true });
});

// AC-RUN-02: Cursor's own output reaches the phase output, its text as its own messages and its tool steps as tool lines.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("keeps a Grok Build turn going while the process list can't be read, and confirms its cleanup once it can (Codex support technical design, \"Resume and stopping\")", async () => {
  h = await createHarness({ sessions: [] });
  const list = processListStandIn(h.sandbox.root); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
  const release = join(h.sandbox.root, "release");
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", shell: `touch '${release}.waiting'; while [ ! -f '${release}' ]; do sleep 0.05; done` }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  const run = () => engine.latestSession("1")!.runs[0]!;
  await waitFor(() => existsSync(`${release}.waiting`), 30_000);
  list.become("failing"); await waitFor(() => list.looks() >= 2 || run().endedAt !== undefined);
  expect(run().endedAt).toBeUndefined();
  aMinuteLater(); await waitFor(() => engine.outputLines(engine.latestSession("1")!).some(line => UNREAD_NOTICE.test(line.text)));
  writeFileSync(release, ""); await waitFor(() => !processRunning(run().pid!), 30_000);
  const before = list.looks(); await waitFor(() => list.looks() > before);
  list.become("readable"); await engine.settled();
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
  expect(run().cursor!.cleanupFailure).toBeUndefined(); expect(run().cleanupUnread).toBeUndefined();
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("shows a Grok Build phase's text and tool steps in the phase output", async () => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", toolUse: "Shell", finalText: "Implemented the phase and ran its tests." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const session = engine.latestSession("1")!;
  expect(session.runs[0], JSON.stringify(session.runs[0]?.cursor?.failure)).toMatchObject({ exitCode: 0 });
  const lines = engine.outputLines(session).map(line => [line.source, line.text]);
  expect(lines).toContainEqual(["cursor", "Implemented the phase and ran its tests."]);
  // The step says what ran, and the session's last output comes from its saved lines (AC-RUN-02).
  expect(lines).toContainEqual(["tool", "Shell git status"]);
  expect(engine.runLastOutputAt(session, 0)).toBe(engine.outputLines(session).at(-1)!.at);
  // Its card names the step as every agent's is named (Kiln Follow Your Run UI AC-NOW-01, AC-NOW-02).
  expect(new AgentActivity(engine.outputLines(session)).facts).toMatchObject({ lastMessage: { text: "Implemented the phase and ran its tests." }, lastActions: [{ verb: "Run", target: "git status" }] });
});

// Kiln v1 AC-KEEP-04 for Cursor: a run the computer's sleep cut off is checked and resumed in its conversation;
// one whose agent answered after the wake ended on its own.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each([["cut off", true], ["answered after the wake", false]] as const)("judges a Grok Build run a sleep %s", async (_case, cutOff) => {
  let root = ""; let slept = false;
  const at = new Date(Date.now() - 600_000).toISOString();
  const sleepReader = { next: () => {
    if (slept || !root || !existsSync(join(root, cutOff ? "cursor-turns.jsonl" : "slept"))) return Promise.resolve([]);
    slept = true;
    if (cutOff) writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
    else setTimeout(() => writeFileSync(join(root, "slept.found"), ""), 50);
    return Promise.resolve([{ at, seconds: 600 }]);
  } };
  h = await createHarness({ sessions: [], engineOptions: { sleepReader, sleepCheckMs: cutOff ? 3_600_000 : 50 } });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify(cutOff ? { toolUse: "Shell", exitAfterInput: true }
    : { status: "error", error: "Connection lost.", shell: `touch '${h.sandbox.root}/slept'; while [ ! -f '${h.sandbox.root}/slept.found' ]; do sleep 0.05; done` }));
  const engine = await configureCursorOnly(h);
  root = h.sandbox.root;
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const session = engine.latestSession("1")!;
  expect(session.sleeps, JSON.stringify(session.runs.map(run => run.cursor?.failure))).toEqual([{ at, seconds: 600, detectedAt: expect.any(String), run: 0 }]);
  if (!cutOff) {
    expect(session.runs).toHaveLength(1);
    expect(session.runs[0]!.interruptedBy).toBeUndefined();
    return;
  }
  expect(session.runs[0]).toMatchObject({ interruptedBy: "sleep", interruptedAt: at });
  expect(session.runs[1]).toMatchObject({ cause: "resume", exitCode: 0 });
  expect(cursorTurns(root)[1]).toMatchObject({ chat: session.cursor!.chatId, resume: true, prompt: expect.stringContaining("(the computer slept)") });
});

// AC-RUN-02: a turn that ends with background work running waits for the turn Cursor wakes for it, whose reply is the result.
// The attempt then empties its hooks, so a person's own resume of the conversation runs none of Kiln's guards.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("waits through a turn Grok Build wakes for finished background work, then empties its hooks", async () => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", background: true, finalText: "Started the background check.", wokenText: "The background check passed." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const session = engine.latestSession("1")!;
  expect(session.runs[0], JSON.stringify(session.runs[0]?.cursor?.failure)).toMatchObject({ exitCode: 0, result: { isError: false, text: "The background check passed." } });
  const hooks = join(sessionFiles(engine.stateDirectory, session).directory, "cursor-plugin/hooks/hooks.json");
  expect(JSON.parse(readFileSync(hooks, "utf8"))).toEqual({ hooks: {} });
});

// AC-RUN-02: the result is the final message the Stop hook reports when the saved conversation has not caught up with it.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("takes the result from the Stop hook when the saved final row trails it", async () => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", finalRowLate: true, finalText: "Implemented the phase; every test passes." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const session = engine.latestSession("1")!;
  expect(session.runs[0], JSON.stringify(session.runs[0]?.cursor?.failure)).toMatchObject({ exitCode: 0, result: { isError: false, text: "Implemented the phase; every test passes." } });
  // Its card reads the session's output, which has the late message too, once (Kiln Follow Your Run UI AC-NOW-01).
  expect(engine.outputLines(session).filter(line => line.text.includes("Implemented the phase; every test passes."))).toHaveLength(1);
});

// AC-RUN-02: an interrupted turn, or a step Cursor's own permission settings refuse, stops the phase with the reason and never marks it complete.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each([
  ["an interrupted turn", { status: "cancelled" }, "Grok Build ended the turn: the turn was cancelled"],
  ["a refused permission", { status: "success", permissionDenied: true }, "Grok Build's permission settings refused"],
] as const)("stops at Needs you on %s, never marking the phase complete", async (_case, scenario, message) => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify(scenario));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs.at(-1)!;
  expect(run, JSON.stringify(run.cursor?.failure)).toMatchObject({ exitCode: 1, result: { isError: true, text: expect.stringContaining(message) } });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(engine.record.phases["1"]?.stop).toBeDefined();
  // The page and the prompt carry what Cursor said, not Kiln's account of the end (Kiln Run It Again AC-PAGE-01, AC-AGAIN-01, Kiln Follow Your Run UI AC-STOP-01).
  expect(run.result!.agentText).toBe("Fixture build progress.");
  expect(buildSnapshot(engine).needsYou!.finalMessage).toBe("Fixture build progress.");
  expect(phaseCard(engine).said?.text ?? "").not.toContain(message);
});

// AC-RUN-02: a blocking question stops the phase with the question, never marks it complete, and sends nothing more.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("stops at Needs you with Grok Build's question when it asks one, sending no further turn", async () => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", askQuestion: "Which database should the import use?" }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs[0]!;
  expect(run).toMatchObject({ exitCode: 1, result: { isError: true, text: expect.stringContaining("Grok Build needs an answer. Which database should the import use?"), agentText: "Which database should the import use?" } });
  expect(run.question).toContain("Which database should the import use?");
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(engine.record.phases["1"]?.stop, JSON.stringify(engine.record.phases["1"])).toBeDefined();
  expect(buildSnapshot(engine).needsYou).toMatchObject({ phaseId: "1", agentId: "cursor", providerSessionId: engine.latestSession("1")!.cursor!.chatId, question: "Which database should the import use?", resumeOffered: true });
  expect(engine.latestSession("1")!.runs).toHaveLength(1);
  expect(cursorTurns(h.sandbox.root)).toHaveLength(1);
  // The card asks it once, in the agent's words (Kiln Follow Your Run UI AC-STOP-01).
  expect(phaseCard(engine).stop!.question).toBe("Which database should the import use?");
  expect(phaseCard(engine).said).toBeUndefined();
  // A model the account's whole list lacks withholds the command; a list that wasn't read doesn't (AC-STOP-02, AC-STOP-05).
  const { state } = engine.readers.cursor, models = state.models!, spec = engine.latestSession("1")!.cursor!.launchSpec;
  const reopens = { command: expect.stringContaining(`--model '${spec}' --resume `) };
  const terminal = () => phaseCard(engine).terminal;
  expect(terminal()).toMatchObject(reopens);
  state.models = models.filter(one => one.value !== spec);
  expect(terminal()).not.toHaveProperty("command");
  expect(JSON.stringify(terminal())).toContain("Grok Build no longer offers");
  delete state.models;
  expect(terminal()).toMatchObject(reopens);
  state.models = models;
  // AC-RUN-03: a chat that can't be reopened says why, to the page and to anything else reading the snapshot.
  const asked = engine.latestSession("1")!, elsewhere = join(h.sandbox.root, "old-folder");
  writeSessionRecord(h.stateDirectory, { ...asked, workingDirectory: elsewhere });
  expect(buildSnapshot(engine).needsYou!.reopen).toMatchObject({ state: "unavailable", reason: "cursor", detail: `Grok Build reopens this conversation only in ${elsewhere}, which is no longer this run's folder.` });
  // Its command then starts a new session, withheld the same way when the account no longer offers the model.
  expect(terminal()).toMatchObject({ kind: "starts_new", command: expect.stringContaining(spec) });
  state.models = models.filter(one => one.value !== spec);
  expect(terminal()).not.toHaveProperty("command");
  expect(JSON.stringify(terminal())).toContain("Grok Build no longer offers");
});

// AC-MODEL-02: a saved or imported automatic Cursor choice is never launched; it must be replaced first.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each([
  ["saved on the PRD's record", "auto"],
  ["imported in the PRD's settings file", "default"],
] as const)("refuses to start a Grok Build choice of %s that names an automatic route (%s)", async (where, model) => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  const engine = await configureCursorOnly(h);
  const automatic = { agentId: "cursor" as const, model, parameters: {} };
  if (where === "saved on the PRD's record") engine.record.settings.modelChoices.kept = automatic;
  else { delete engine.record.settings.modelChoices.kept; writePrdSettings(engine.stateDirectory, { mode: "one_model", oneModel: automatic }); }
  engine.modelChoicesChanged(); await engine.refreshAgents();
  const start = await engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toMatchObject({ ok: false, reason: expect.stringContaining(`Grok Build no longer offers ${model}[] on this account. Press Refresh in the Accounts card or choose a replacement.`) });
  await engine.settled();
  expect(engine.latestSession("1")).toBeUndefined();
  expect(existsSync(join(h.sandbox.root, "cursor-turns.jsonl"))).toBe(false);
});

// AC-MODEL-02: Kiln records the model it asked for apart from the configuration Cursor's session store confirms. The CLI records it only when it starts a conversation, so a resume records none.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("keeps the requested model apart from confirmed evidence, and a resume confirms none", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root, scenario = join(root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  // A workspace folder beside the worktree, not around it, is a folder the launch adds. Every other
  // test keeps the default around the worktree, which the stand-in, like Cursor CLI, refuses to add.
  engine.record.settings.workspaceFolder = join(root, "beside");
  mkdirSync(engine.record.settings.workspaceFolder, { recursive: true });
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const saved = "composer-2.5[fast=false]";
  expect(sessionIdentity(engine.latestSession("1")!)).toMatchObject({ requested: { model: saved }, effective: { model: saved } });
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  const resumed = engine.latestSession("1")!;
  expect(resumed.runs.at(-1), JSON.stringify(resumed.runs.at(-1)?.cursor?.failure)).toMatchObject({ exitCode: 0 });
  expect(resumed.runs.at(-1)?.cursor).not.toHaveProperty("confirmedModel");
  // A fresh launch names the folders the session works in, each trusted first; a resume keeps them and names none.
  const [fresh, again] = cursorTurns(root);
  expect(fresh!.addDirs).toEqual([join(root, "beside")]);
  const trusted = readFileSync(join(h.env.GROK_HOME ?? join(h.env.HOME!, ".grok"), "trusted_folders.toml"), "utf8");
  for (const folder of fresh!.addDirs!) expect(trusted).toContain(JSON.stringify(realpathSync(folder)));
  expect(again).toMatchObject({ resume: true, addDirs: [] });
  // Both run with the CLI's sandbox off, which on macOS keeps git from the keychain's credentials.
  expect([fresh!.sandbox, again!.sandbox]).toEqual(["disabled", "disabled"]);
  expect([fresh!.alwaysApprove, again!.alwaysApprove]).toEqual([true, true]);
  // The person's Claude Code and Cursor hook files are not loaded, on a launch or a resume.
  expect([fresh!.hooksEnabled, again!.hooksEnabled]).toEqual([["false", "false"], ["false", "false"]]);
  const identity = sessionIdentity(resumed);
  expect(identity.requested).toEqual({ model: saved });
  expect(identity).not.toHaveProperty("effective");
  expect(cursorTurns(root).map(turn => turn.model)).toEqual(Array(2).fill(saved));
});

// AC-RUN-01: a conversation Cursor CLI refuses to create stops at once with the CLI's own reason, and nothing is sent.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("stops at once with Grok Build's reason when it refuses to create the conversation", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", trustNothing: true }));
  const engine = await configureCursorOnly(h);
  // A workspace folder beside the worktree, not around it, is a folder the launch adds.
  engine.record.settings.workspaceFolder = join(root, "beside");
  mkdirSync(engine.record.settings.workspaceFolder, { recursive: true });
  const startedAt = Date.now();
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs.at(-1)!;
  expect(run.cursor?.failure).toMatch(/^Grok Build could not open the conversation: \S+: not trusted; run grok there with `--trust` to trust it$/);
  expect(Date.now() - startedAt).toBeLessThan(30_000);
  expect(engine.phaseSessions("1")).toHaveLength(1);
  // Nor is a folder Cursor CLI refuses to trust, in its own words, tried again.
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", trustSays: "You are not authorized to use this workspace." }));
  expect(await instruct(engine, "start-again")).toMatchObject({ state: "failed", effects: { session: "not_started" } });
  await engine.settled();
  expect(recordsOf(engine, "1").slice(1).flatMap(one => one.runs)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchRefusal: { kind: "access", message: expect.stringContaining("could not trust") } }]);
  expect(cursorTurns(root)).toHaveLength(0);
});

// Cursor CLI 2.x creates no conversation when a terminal starts while another Kiln reads usage from the same Cursor home.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("launches no Grok Build terminal while another Kiln holds the Grok Build lock", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  const engine = await configureCursorOnly(h);
  const release = await takeCursorCliLock(h.env);
  const started = engine.start({ refinementConfirmed: true });
  try {
    await new Promise(resolve => setTimeout(resolve, 1500));
    expect(engine.latestSession("1")?.runs ?? []).toHaveLength(0);
    expect(cursorTurns(root)).toHaveLength(0);
  } finally { release(); }
  expect(await started).toMatchObject({ ok: true });
  await engine.settled();
  expect(engine.latestSession("1")!.runs.at(-1)!.cursor).toMatchObject({ settled: true, terminal: true });
  expect(cursorTurns(root)).toHaveLength(1);
});

// AC-MODEL-02: a substitution Cursor's session store reports, or no record of the model at all, stops the work before the prompt and names it, keeping the conversation.
// The missing record waits out the 10 s Kiln gives the CLI on each launch.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each([
  ["reports a substituted setting", { askedModel: "composer-2.5[fast=true]" }, "Grok Build started composer-2.5 with fast=true in place of the saved fast=false."],
  ["records no model", { noAskedModel: true }, "Grok Build did not confirm the saved model before its prompt."],
] as const)("stops a launch whose session %s, before its prompt", async (_case, scenario, message) => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", ...scenario }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const session = engine.latestSession("1")!;
  expect(session.runs.at(-1)).toMatchObject({ exitCode: 1, handoff: "not_started", launchError: expect.stringContaining(message) });
  expect(session.runs.at(-1)?.result).toBeUndefined();
  const chat = session.cursor!.chatId;
  expect(chat).toBeTruthy();
  expect(cursorTurns(root)).toHaveLength(0);
  // Only a recorded substitution refuses the launch (Kiln Run It Again AC-RETRY-01).
  expect(recordsOf(engine, "1").flatMap(one => one.runs).map(run => run.launchTry)).toEqual("noAskedModel" in scenario ? [1, 2, 3] : [1]);
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(buildSnapshot(engine).phases.find(phase => phase.id === "1")?.details).toMatchObject({ agentId: "cursor", providerSessionId: chat, requested: { model: "composer-2.5[fast=false]" }, failure: expect.stringContaining(message) });
});

// AC-RUN-01: Cursor alone builds a phase, the ordinary workspace, Git and delivery checks close it, and the next phase starts on Cursor.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("carries a Grok Build-only build through each phase and the pull request, each closed by the ordinary checks", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", land: true }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const keys = ["1", "2b", "3", "pr"];
  for (const key of keys) {
    expect(engine.record.phases[key]?.doneAt, JSON.stringify({ key, stop: engine.record.phases[key]?.stop })).toEqual(expect.any(String));
    expect(engine.latestSession(key)?.agentId).toBe("cursor");
  }
  expect(engine.record.completedAt).toEqual(expect.any(String));
  // One conversation per activity, each started on the saved model in its own order.
  const turns = cursorTurns(root) as { chat: string; resume?: boolean; model: string; prompt: string }[];
  expect(turns.map(turn => turn.resume)).toEqual([false, false, false, false]);
  expect(new Set(turns.map(turn => turn.chat)).size).toBe(4);
  expect(turns.map(turn => /`(docs\/prds\/customer-returns\/phase-[^`]+\.md)`/.exec(turn.prompt)?.[1])).toEqual(["docs/prds/customer-returns/phase-1-return-intake.md", "docs/prds/customer-returns/phase-2b-store-credit.md", "docs/prds/customer-returns/phase-3-returns-dashboard.md", undefined]);
  for (const turn of turns.slice(0, 3)) expect(turn.prompt).toContain(join(root, "claude-config/skills/implement-from-requirements/SKILL.md"));
  expect(turns[3]!.prompt).toMatch(/Open one pull request/);
  expect(JSON.parse(readFileSync(h.env.KILN_STANDIN_GH_STATE!, "utf8")).pulls).toEqual([expect.objectContaining({ number: 31, headRefName: "feature/customer-returns", baseRefName: "develop" })]);
  expect(h.claudeCalls()).toEqual([]);
});

// AC-RUN-01: Cursor uses the required installed Enso skills, so Start waits until exactly one of each is installed.
// Cursor CLI 2.x reads its own `.grok` folder (`$GROK_HOME` for the person's) and never Codex's.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each(["missing", "installed twice", "installed twice, once in Grok Build's own folder", "installed only for Codex"] as const)("refuses to start a Grok Build build while a required skill is %s", async state => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  const engine = await configureCursorOnly(h);
  const skill = join(root, "claude-config/skills/implement-from-requirements");
  const copy = (folder: string) => { mkdirSync(join(root, folder), { recursive: true }); cpSync(skill, join(root, folder, "implement-from-requirements"), { recursive: true }); };
  if (state === "missing") rmSync(skill, { recursive: true });
  else if (state === "installed twice") copy(".agents/skills");
  else if (state === "installed twice, once in Grok Build's own folder") { h.env.GROK_HOME = join(root, "grok-home"); copy("grok-home/skills"); }
  else { copy(".codex/skills"); rmSync(skill, { recursive: true }); }
  await engine.refreshAgents();
  const start = await engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toMatchObject({ ok: false, reason: expect.stringContaining("Enable exactly one installed implement-from-requirements skill for Grok Build in the assigned workspace.") });
  await engine.settled();
  expect(engine.latestSession("1")).toBeUndefined();
  expect(cursorTurns(root)).toEqual([]);
});

// AC-MODEL-07: a Cursor-only installation with no saved choice waits for a named Cursor model;
// Start is refused with that reason and nothing reaches Cursor.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("refuses to start a Grok Build-only build until a named Grok Build model is chosen", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  Object.assign(h.env, { HOME: root, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal" });
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  Object.assign(h.tools, { cursor: installCursorPicker(join(root, "bin")), claude: join(root, "missing-claude"), codex: join(root, "missing-codex") });
  const engine = h.reopenFromDisk();
  await engine.refreshAgents();
  const start = await engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toMatchObject({ ok: false, reason: expect.stringContaining("Choose a named Grok Build model to finish setup.") });
  await engine.settled();
  expect(engine.latestSession("1")).toBeUndefined();
  expect(cursorTurns(root)).toEqual([]);
});

// Kiln Home Status and Navigation AC-BILL-04 and AC-BILL-06: Cursor CLI's account card, put together from the readings Kiln
// takes of the stand-in CLI's account, plan and usage, and where a reason shows when Kiln can't use the account or one model.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("gives Grok Build an account card with its usage and last launch, an account reason on the card and a model reason on the rows", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  usagePanel(root, "disabled");
  // The catalog also lists a named model outside the qualified list, for the model reason below.
  h.env.KILN_CURSOR_FIXTURE_UNQUALIFIED = "1";
  const engine = await configureCursorOnly(h);
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  engine.record.plan = recordedPlan(read.plan);
  engine.modelChoicesChanged(); await engine.refreshBilling();
  const cards = () => buildSnapshot(engine).billingCards;
  const card = () => cards().find(one => one.agentId === "cursor")!;
  const firstChoice = () => { const view = buildSnapshot(engine); return (view.activities ?? view.phases).find(one => one.id === "1")!.model!.choices![0]!; };
  const spec = "composer-2.5[fast=false]";
  await waitFor(() => !!card()?.usage, 20000);
  // The signed-in account and plan, how it is billed, and the usage Composer 2.5 draws on.
  expect(cards()).toHaveLength(1);
  expect(card()).toMatchObject({ id: "cursor:cursor@example.test:Cursor personal included pools", agent: "Grok Build", title: "Grok Build account", identity: "cursor@example.test", plan: "Pro", billed: "subscription",
    line: "Billing follows your Grok Build account settings.", usage: [{ label: "Grok Build models", percent: 10 }] });
  for (const absent of ["separate", "unusable", "lastLaunch", "held"]) expect(card()).not.toHaveProperty(absent);
  expect(firstChoice()).toMatchObject({ slot: 0, standing: "used", choice: { agentId: "cursor" } });
  // AC-MODEL-01: the plan row the page shows before Start names the exact configuration, parameters included.
  const configuration = { agent: "Grok Build", model: "composer-2.5", modelName: "Composer 2.5 · fast=false", parameters: { fast: false }, launchSpec: spec };
  expect(firstChoice().choice).toMatchObject(configuration);
  expect(buildSnapshot(engine).phases.find(one => one.id === "1")!.model).toMatchObject({ state: "will_run_on", choice: configuration });
  expect(buildSnapshot(engine).settings.models.spendingHold).toBeUndefined();

  // A usage reading Kiln couldn't get is unknown with the reason, never 0%.
  rmSync(join(root, "cursor-usage.json"));
  await engine.refreshBilling(true);
  expect(card().usage).toEqual([{ label: "Usage", percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }]);
  usagePanel(root, "disabled");

  // An account Kiln can't use says why in its card, which names no model and no activity; the row points at the card.
  h.env.KILN_CURSOR_FIXTURE = "managed";
  await engine.refreshBilling(true);
  expect(cards()).toHaveLength(1);
  expect(card()).toMatchObject({ title: "Grok Build account", identity: "cursor@example.test", billed: "unknown", unusable: { reason: "Ask the workspace owner to verify the member’s seat, payer and spending terms. This managed Grok Build route has not been qualified." } });
  const shown: Partial<ReturnType<typeof card>> = { ...card() };
  delete shown.reading;
  expect(JSON.stringify(shown)).not.toMatch(/claude-opus|Phase \d|audit|pull request/);
  expect(firstChoice()).toMatchObject({ standing: "skipped", why: "Kiln can't use this account. The Grok Build account card says why." });
  const accountHold = "Billing holds Phase 1. Read why Kiln can't use the account in the Grok Build account card.";
  expect(buildSnapshot(engine).settings.models.spendingHold).toBe(accountHold);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: accountHold });

  // An API key that routes Cursor elsewhere stops every model on the account: its reason is the account's, on the card (AC-BILL-06).
  h.env.KILN_CURSOR_FIXTURE = "personal";
  h.env.CURSOR_API_KEY = "fixture-external-key";
  await engine.refreshBilling(true);
  expect(cards()).toHaveLength(1);
  expect(card()).toMatchObject({ title: "Grok Build account", billed: "unknown", unusable: { reason: expect.stringMatching(/^CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Grok Build/) },
    usage: [{ label: "Usage", percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }] });
  expect(firstChoice()).toMatchObject({ standing: "skipped", why: "Kiln can't use this account. The Grok Build account card says why." });
  expect(buildSnapshot(engine).settings.models.spendingHold).toBe(accountHold);
  delete h.env.CURSOR_API_KEY;

  // A reason about one model, a model outside the qualified list, shows on the row of each activity that chose it, and on no card.
  // Billing's own reason for it is about the model too (`cursor-reason-about.integration.test.ts`), so the card states neither.
  await runPrdOn(engine, { agentId: "cursor", model: "gpt-6.2-sol", parameters: { context: "300k", fast: false, thinking: true, effort: "high" } });
  await engine.refreshBilling(true);
  const unqualified = firstChoice().choice.launchSpec;
  expect(unqualified).toMatch(/^gpt-6\.2-sol\[/);
  const modelReason = "Select a qualified Grok Build model: Composer 2.5 at standard speed.";
  expect(cards()).toHaveLength(1);
  expect(card()).toMatchObject({ title: "Grok Build account", identity: "cursor@example.test", plan: "Pro", billed: "unknown",
    usage: [{ label: "Usage", percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }] });
  expect(card()).not.toHaveProperty("unusable");
  expect(JSON.stringify(cards())).not.toMatch(/has not established|qualified Grok Build model|gpt-6\.2/);
  expect(firstChoice()).toMatchObject({ standing: "skipped", why: modelReason });
  const sameModel = (view => (view.activities ?? view.phases).filter(one => one.model?.choices?.[0]?.choice.launchSpec === unqualified))(buildSnapshot(engine));
  expect(sameModel.length).toBeGreaterThan(1);
  for (const row of sameModel) expect(row.model!.choices![0]).toMatchObject({ standing: "skipped", why: modelReason });
  // Stated once, on the choice: not again as the row's problem (AC-BILL-06).
  for (const row of sameModel) expect(row.model!.problem).toBeUndefined();
  // Start's hold gives billing's own reason, about the model, with the choice it is about.
  const modelHold = `Billing holds Phase 1. First choice on Grok Build: Grok Build has not established every payer for ${unqualified} and its delegated models. Check external keys in Grok Build Settings → Models, or choose a qualified route.`;
  expect(buildSnapshot(engine).settings.models.spendingHold).toBe(modelHold);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: modelHold });
  expect(cursorTurns(root)).toEqual([]);
  await runPrdOn(engine, { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } });
  expect(firstChoice().choice.launchSpec).toBe(spec);

  // Once Cursor CLI has run, its card also shows the billing used at its last launch.
  await engine.refreshBilling(true);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => engine.latestSession("1")?.runs[0]?.endedAt !== undefined, 60000);
  await engine.settled();
  expect(card().lastLaunch).toMatchObject({ agentId: "cursor", route: "subscription", email: "cursor@example.test", plan: "Pro" });
});
