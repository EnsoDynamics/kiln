// Having Kiln run a stopped audit again (Kiln Run It Again AC-PAGE-02 to 05, AC-AGAIN-01 to 03): a new
// session of the same audit that is told what the earlier one left, on the choice picked for it. Real
// engine, journal, local server, Git and processes against the stand-in Claude Code; no paid model calls.

import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import type { AuditResult } from "../audit/contracts.js";
import { AuditStore } from "../audit/storage.js";
import { auditKey } from "../audit/workflow.js";
import { cacheSnapshot, handoffProjection, inspectionSnapshot } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { antigravityConversationFile } from "../agents/antigravity-conversation.js";
import type { LocalServer } from "../server/local-server.js";
import { readPrdRecord, writePrdRecord, writeSessionRecord, type SessionRecord, type SessionRun } from "../state/records.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { processStartTime } from "../platform/process-start-time.js";
import { createHarness, pullRequestSession, waitFor, type Harness, type HarnessOptions } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCursorBeside } from "../test-support/cursor-picker-fixture.js";
import { findExecutable } from "../platform/helper-process.js";
import { antigravityHarness } from "../test-support/antigravity-engine.js";
import type { AgyStandIn } from "../test-support/agy-stand-in.js";
import { introduceExternalBilling } from "../test-support/model-choices.js";
import { git } from "../test-support/git-repositories.js";
import { heldAcrossRestart } from "../test-support/held-instruction.js";
import { expectLaunchedAgain, failingLaunches, instruct, killedOutright, processRunning, recordsOf, submitTo, type IdentityOutcome } from "../test-support/launch-failures.js";
import type { Receipt } from "../control/commands.js";
import { Engine } from "./engine.js";
import { KILN_STOPPED_FIRST } from "./saved-sessions.js";
import { buildSnapshot } from "./snapshot.js";
import { prdTreeAtHead } from "./worktree-setup.js";

let h: Harness; let server: LocalServer | undefined; let release: (() => void) | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
const setCodex = (value: Record<string, unknown>) => codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, ordinaryUsageAllowed: true, ...value });
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await h.cleanup(); await codex?.sandbox.cleanup(); codex = undefined; });

const directory = "docs/prds/proof";
const files = {
  "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
  "value.mjs": "export const value = () => 42;\n",
  "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
};
const passes = (behavior: Record<string, unknown> = {}) => ({ actions: [{ auditReport: behavior }, { result: "Audit ended." }, { exit: 0 }] });
/** An audit session that ends with no report and whose conversation Claude Code didn't keep. */
const lost = (actions: Record<string, unknown>[] = [], message = "The staging job is blocked.") => ({ noTranscript: true, actions: [...actions, { result: message }, { exit: 0 }] });
/** With `agySessions`, Antigravity is installed too, though nothing in the run needs it; with `other`, that agent. */
async function auditRun(auditSessions: unknown[], engineOptions: HarnessOptions["engineOptions"] = {}, agySessions?: Parameters<typeof antigravityHarness>[0], other?: "codex" | "cursor"): Promise<AgyStandIn | undefined> {
  const made = agySessions && await antigravityHarness(agySessions, {}, { folder: "proof", files, auditCycles: true, choose: false });
  h = made?.h ?? await createHarness({ folder: "proof", files, sessions: [], auditCycles: true, engineOptions });
  if (other) {
    if (other === "codex") { codex = codexWorkFixture(); Object.assign(h.tools, { codex: codex.options.executable }); codex.configureEnvironment(h.env); setCodex({}); }
    else installCursorBeside(h);
    const { paths, record } = h.engine; h.engine.close();
    const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, paths.prdDirectoryFromRoot);
    h.engine = new Engine({ prdTree: prdTree!, paths, record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, onTerminal: event => h.events.push(event) });
  }
  h.useGithubOrigin();
  writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [pullRequestSession()], auditSessions }));
  const hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
  server = hosted.server; release = hosted.release;
  if (made || other) await h.engine.refreshAgents();
  expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await h.engine.settled();
  return made?.agy;
}
function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...value }; for (const key of keys) delete copy[key];
  return copy;
}
/** A time some seconds after a run ended: which run an event belongs to goes by time. */
const after = (run: SessionRun, seconds: number) => new Date(Date.parse(run.endedAt!) + seconds * 1000).toISOString();
/** Claude Code's saved conversation of a session. */
function transcriptOf(session: SessionRecord): string {
  const projects = join(h.env.CLAUDE_CONFIG_DIR!, "projects");
  return join(projects, readdirSync(projects, { recursive: true }).map(String).find(one => one.endsWith(`${session.sessionId}.jsonl`))!);
}
const audits = () => h.engine.record.completionAudits!.activities;
const stop = () => buildSnapshot(h.engine).needsYou!;
const page = () => stop().audit!;
const post = async (path: string, body: unknown, id?: string) => {
  const headers: Record<string, string> = { "Content-Type": "application/json", "X-Kiln-Token": h.engine.record.token, Origin: new URL(server!.address).origin, ...(id ? { "X-Kiln-Status": h.engine.controlView().token, "X-Kiln-Command-Id": id } : {}) };
  const response = await fetch(new URL(path, server!.address), { method: "POST", headers, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
};
const offered = () => h.engine.controlView().controls.filter(one => one.available).map(one => one.name);
const refused = () => { const answer = h.engine.commands.submit({ command_id: `refused-${++refusals}`, execution_id: h.engine.record.executionId!, status_token: h.engine.controlView().token, action: "run-audit-again", inputs: {} }, "caller", true); return answer.ok ? undefined : answer.errors[0]!.message; };
let refusals = 0;
async function cli(args: string[], stdin = "") {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), args[0]!, join(h.repository, h.engine.record.prdDirectory!), ...args.slice(1), "--json"], { cwd: h.sandbox.root, env: h.env, stdio: ["pipe", "pipe", "pipe"] });
  let output = ""; let error = "";
  child.stdout.on("data", part => { output += String(part); }); child.stderr.on("data", part => { error += String(part); });
  child.stdin.end(stdin);
  const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
  return { code, error, body: JSON.parse(output) as Record<string, unknown> };
}
const modelOf = (args: string[]) => ({ model: args[args.indexOf("--model") + 1], effort: args[args.indexOf("--effort") + 1] });

it("starts one new session of a stopped delivery audit, told what the earlier one left, whose own conversation leads the page next", async () => {
  await auditRun([
    lost([{ write: { path: `${directory}/phase-2-repair.md`, content: "# Phase 2: Repair value\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Summary\nReturn it.\n\n## Phase dependencies\nNone.\n" } }, { commit: "docs(proof): add completion phase 2" }, { write: { path: `${directory}/notes.md`, content: "half done\n" } }]),
    { actions: [{ result: "Still looking." }, { exit: 0 }] },
    { noInit: true, actions: [] },
  ]);
  const key = auditKey(audits()[0]!);
  expect(page()).toMatchObject({ kind: "delivery_audit", began: true, mainCard: "run_again", reopen: { state: "unavailable", reason: "missing" }, work: { completionPhases: [{ id: "2", title: "Repair value" }], reportExists: false, nothingYet: false }, runAgain: { available: true, startsFrom: "earlier_session" } });
  const left = { completionPhases: [{ id: "2", title: "Repair value" }], repositories: [{ commits: [{ subject: "docs(proof): add completion phase 2" }], uncommittedFiles: 1 }] };
  expect(page().work).toMatchObject(left);
  expect(stop()).toMatchObject({ resumeOffered: false, finalMessage: "The staging job is blocked." });
  expect(offered()).toContain("run-audit-again");
  expect(offered()).not.toContain("resume");
  const first = recordsOf(h.engine, key)[0]!;

  // A second press while the first is under way, on the token both pages held, starts nothing more.
  const token = h.engine.controlView().token;
  const press = (id: string) => h.engine.commands.submit({ command_id: id, execution_id: h.engine.record.executionId!, status_token: token, action: "run-audit-again", inputs: { message: "The staging job is fixed." } }, "caller", true);
  expect(press("again-1").ok).toBe(true);
  expect(press("again-1").ok).toBe(true);
  expect(press("again-2").ok).toBe(false);
  await h.engine.commands.settled("again-1");
  expect(h.engine.commands.lookup("again-1").operation).toMatchObject({ state: "completed", outcome: "session_started", effects: { session: "started" } });
  await h.engine.settled();

  const calls = h.claudeCalls(); expect(calls).toHaveLength(2);
  const prompt = calls[1]!.prompt;
  for (const part of [`Pinned CLI:`, "delivery-audit", "do not start it over", "add none of them a second time", "docs(proof): add completion phase 2", "Phase 2", "The staging job is fixed.", `No report yet at \`${audits()[0]!.reportPath}\``, "BEGIN EARLIER SESSION'S LAST MESSAGE\nThe staging job is blocked.\nEND"]) expect(prompt, part).toContain(part);
  expect(calls[1]!.args).not.toContain("--resume");
  // The same audit and loop, in the same worktree and on the same branch, with the earlier session kept in its history.
  expect(calls[1]!.cwd).toBe(calls[0]!.cwd);
  expect(git(h.sandbox, calls[1]!.cwd, "branch", "--show-current").trim()).toBe(h.engine.record.settings.featureBranch);
  expect(audits()).toHaveLength(1);
  const [kept, again] = recordsOf(h.engine, key);
  expect(kept!.sessionId).toBe(first.sessionId); expect(kept!.runs).toEqual(first.runs);
  expect(again).toMatchObject({ startedAs: "run_again" });
  expect(audits()[0]!.sessionIds).toEqual([kept!.sessionId, again!.sessionId]);
  expect(git(h.sandbox, h.engine.worktreePath, "log", "--format=%s", "--", `${directory}/phase-2-repair.md`).trim().split("\n")).toHaveLength(1);
  // Its conversation can be reopened, so the page now leads with Resume and offers no other launch.
  // The work is still counted from the audit's first session.
  expect(page()).toMatchObject({ mainCard: "reply", reopen: { state: "available" }, work: left });
  expect(page().runAgain).toBeUndefined();
  expect(stop().resumeOffered).toBe(true);
  expect(offered()).not.toContain("run-audit-again");
  expect(refused()).toBe("Running the audit again isn't offered here.");
  expect(h.claudeCalls()).toHaveLength(2);

  // Claude Code refuses to reopen it: the page says what Kiln found, and offers to run the audit again (AC-PAGE-01, AC-PAGE-02).
  await instruct(h.engine, "resume");
  await h.engine.settled();
  expect(recordsOf(h.engine, key)).toHaveLength(2);
  expect(h.claudeCalls().at(-1)!.args).toContain("--resume");
  expect(page()).toMatchObject({ began: false, mainCard: "run_again", reopen: { state: "unavailable", reason: "reopen_failed" }, earlierMessage: "Still looking.", runAgain: { available: true } });
  expect(stop().launchFailure).toMatchObject({ launches: 1, sentence: expect.stringContaining("before beginning a conversation") });
  // While Claude Code may have taken the prompt, nothing says the launch ended before it began.
  const last = recordsOf(h.engine, key).at(-1)!; Object.assign(last.runs.at(-1)!, { handoff: "send_intent", deliveryUnresolved: "Claude Code may have received the prompt." }); writeSessionRecord(h.stateDirectory, last);
  expect(page()).toMatchObject({ began: false, mainCard: "none" });
  expect(stop().launchFailure).toBeUndefined();
  expect((await cli(["handoff"])).body.data).toMatchObject({ resumable: false, resume_command: null, reason: expect.stringContaining("is safe to go on with") });
  // Check again finds the prompt nowhere in the saved conversation, and the card is back (AC-PAGE-02).
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(recordsOf(h.engine, key).at(-1)!.runs.at(-1)!.deliveryUnresolved).toBeUndefined();
  expect(page()).toMatchObject({ mainCard: "run_again", runAgain: { available: true } });
}, 60_000);

it("runs each stopped audit again on its own choice, keeps the loop count, and leaves the Audits choice to the audits after it", async () => {
  await auditRun([lost(), lost(), passes(), lost(), passes()]);
  const delivery = auditKey(audits()[0]!);
  const audited = modelOf(h.claudeCalls()[0]!.args);
  expect(page()).toMatchObject({ mainCard: "run_again", work: { nothingYet: true }, runAgain: { runsOn: { agentId: "claude_code", effort: audited.effort } } });

  const rowModel = () => buildSnapshot(h.engine).activities!.find(one => one.id === delivery)!.model;
  expect(rowModel()).toMatchObject({ state: "running_on", choice: { effort: audited.effort } });
  // The preview names the pick and saves nothing.
  const saved = JSON.stringify(h.engine.record);
  expect((await post("/api/run-audit-again/preview", { choice: { agentId: "claude_code", model: "sonnet", effort: "low" } })).body).toMatchObject({ ok: true, available: true, choice: { agent: "Claude Code", effort: "low" } });
  expect((await post("/api/run-audit-again/preview", { choice: { agentId: "claude_code", model: "no-such-model", effort: "low" } })).body).toMatchObject({ ok: true, available: false, reason: expect.stringMatching(/.+/) });
  expect((await post("/api/run-audit-again/preview", { choice: { agentId: "claude_code" } })).status).toBe(400);
  expect(JSON.stringify(h.engine.record)).toBe(saved);
  expect(h.claudeCalls()).toHaveLength(1);

  // The page's button, with the person's note, which reaches the session (AC-AGAIN-01).
  expect((await post("/api/run-audit-again", { note: "Leave the seed data alone.", choice: { agentId: "claude_code", model: "sonnet", effort: "low" } }, "press-1")).body).toMatchObject({ ok: true, outcome: "session_started" });
  await h.engine.settled();
  expect(h.claudeCalls()[1]!.prompt).toContain("Leave the seed data alone.");
  expect(modelOf(h.claudeCalls()[1]!.args)).toEqual({ model: "sonnet", effort: "low" });
  // Its row says what it runs on now, not what it first ran on (AC-PAGE-04).
  expect(rowModel()).toMatchObject({ state: "running_on", choice: { agentId: "claude_code", modelName: expect.stringContaining("Sonnet"), effort: "low" } });
  // It stopped too, and the next session keeps to the pick with none made (AC-PAGE-04).
  const picked = page().runAgain!.runsOn; expect(picked).toMatchObject({ agentId: "claude_code", effort: "low" }); expect(picked.modelName).toContain("Sonnet");
  expect((await post("/api/run-audit-again", {}, "press-2")).body).toMatchObject({ ok: true, outcome: "session_started" });
  await h.engine.settled();
  expect(modelOf(h.claudeCalls()[2]!.args)).toEqual({ model: "claude-sonnet-5-5", effort: "low" });
  // It passed on the pick, and the test audit after it ran on the PRD's Audits choice as before.
  expect(audits()[0]).toMatchObject({ round: 1, runOn: { effort: "low" }, acceptedResult: expect.anything() });
  expect(h.engine.record.phases[delivery]!.doneAt).toBeDefined();
  expect(modelOf(h.claudeCalls()[3]!.args)).toEqual(audited);
  expect(page()).toMatchObject({ kind: "test_audit", mainCard: "run_again", runAgain: { runsOn: { effort: audited.effort } } });
  // What the delivery audit committed before this one's first session is none of its work (AC-PAGE-03).
  expect(git(h.sandbox, h.engine.worktreePath, "log", "--format=%H", "origin/develop..HEAD").trim()).not.toBe("");
  expect(page().work).toMatchObject({ repositories: [{ commits: [], uncommittedFiles: 0 }], completionPhases: [], nothingYet: true });
  // The same through the command, with a note and a choice (AC-AGAIN-03).
  const status = await cli(["status"]);
  expect((status.body.controls as { name: string; available: boolean }[]).find(one => one.name === "run-audit-again")).toMatchObject({ available: true, reason: null });
  const flags = ["--only-if-status-matches", String(status.body.status_token), "--command-id"];
  expect(await cli(["run-audit-again", "--model", "sonnet", ...flags, "cli-1"])).toMatchObject({ code: 2 });
  expect(await cli(["run-audit-again", "--only-if-status-matches", "stale:token", "--command-id", "cli-2"])).toMatchObject({ code: 3 });
  expect(h.claudeCalls()).toHaveLength(4);
  // Its note comes from standard input or a file, and not from both.
  const note = join(h.sandbox.root, "note.txt"); writeFileSync(note, "From a file.\n");
  const both = await cli(["run-audit-again", "--message-file", note, "--message-from-stdin", ...flags, "cli-both"], "From stdin.\n");
  expect(both.code).toBe(2); expect(JSON.stringify(both.body)).toContain("At most one of --message-file, --message-from-stdin");
  expect(h.claudeCalls()).toHaveLength(4);
  const started = await cli(["run-audit-again", "--message-from-stdin", "--agent", "claude_code", "--model", "sonnet", "--effort", "low", ...flags, "cli-3"], "Only the refund tests are left.");
  expect(started.code, started.error).toBe(0);
  await h.engine.commands.settled("cli-3");
  expect(h.engine.commands.lookup("cli-3").operation).toMatchObject({ state: "completed", outcome: "session_started", effects: { session: "started" } });
  await h.engine.settled();
  expect(modelOf(h.claudeCalls()[4]!.args)).toEqual({ model: "sonnet", effort: "low" });
  for (const part of ["test-audit", "Only the refund tests are left."]) expect(h.claudeCalls()[4]!.prompt).toContain(part);
  expect(audits().map(one => [one.kind, one.round, one.sessionIds.length])).toEqual([["delivery_audit", 1, 3], ["test_audit", 1, 2]]);
  expect(h.engine.record.completedAt).toBeDefined();
}, 90_000);

it("takes the note for kiln run-audit-again from a file (AC-AGAIN-03)", async () => {
  await auditRun([lost(), lost()]);
  const note = join(h.sandbox.root, "note.txt"); writeFileSync(note, "Only the refund tests are left.\n");
  const status = await cli(["status"]);
  const started = await cli(["run-audit-again", "--message-file", note, "--only-if-status-matches", String(status.body.status_token), "--command-id", "cli-file"]);
  expect(started.code, started.error).toBe(0);
  await h.engine.commands.settled("cli-file"); await h.engine.settled();
  expect(h.claudeCalls()[1]!.prompt).toContain("Only the refund tests are left.");
});

it("keeps a Run again instruction through an unanswered audit skill check", async () => {
  await auditRun([lost(), lost()]);
  const key = auditKey(audits()[0]!);
  h.env.KILN_STANDIN_SKILLS_DISCONNECT = "1";
  h.engine.onChange(() => {
    if (h.engine.commands.all().some(one => one.instruction.action === "run-audit-again" && one.launch_try === 1)) delete h.env.KILN_STANDIN_SKILLS_DISCONNECT;
  });
  const result = await instruct(h.engine, "run-audit-again", { message: "Check the chair count." });
  expect(result, JSON.stringify(result)).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  const resumed = recordsOf(h.engine, key).slice(1);
  expect(resumed.map(one => one.runs[0]?.handoff)).toEqual(["not_started", "confirmed"]);
  expect(h.claudeCalls()[1]!.prompt).toContain("delivery-audit/SKILL.md");
  expect(h.claudeCalls()[1]!.prompt).toContain("Check the chair count.");
  expect(h.claudeCalls()[1]!.prompt).not.toContain("{{skillPath:");
});

it("keeps the choice an audit had when a series on another never began, and tells the page so", async () => {
  const failing: IdentityOutcome[] = ["fails", "fails", "fails"];
  const launches = failingLaunches([...failing, ...failing, "fails", "ok"]);
  await auditRun([passes(), passes()], { launchControls: launches.controls });
  const key = auditKey(audits()[0]!);
  expect(stop()).toMatchObject({ launchFailure: { launches: 3 } });
  expect(page()).toMatchObject({ began: false, mainCard: "run_again", work: { nothingYet: true }, runAgain: { startsFrom: "nothing", available: true } });
  expect(page().reopen).toBeUndefined();
  const before = page().runAgain!.runsOn;

  const choice = { agent_id: "claude_code", model: "sonnet", effort: "low" };
  expect(await instruct(h.engine, "run-audit-again", choice)).toMatchObject({ state: "failed", effects: { session: "not_started" } });
  await h.engine.settled();
  expect(recordsOf(h.engine, key)).toHaveLength(6);
  expect(audits()[0]!.runOn).toBeUndefined();
  expect(page().runAgain!.runsOn).toEqual(before);
  expect(stop()).toMatchObject({ launchFailure: { launches: 3 } });

  // Kiln's own second try of a press keeps the choice pressed, and the audit takes it once its session has its work.
  expect(await instruct(h.engine, "run-audit-again", choice)).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  expectLaunchedAgain(h.engine, key, recordsOf(h.engine, key).slice(6));
  expect(modelOf(h.claudeCalls()[0]!.args)).toEqual({ model: "sonnet", effort: "low" });
  expect(h.claudeCalls()[0]!.prompt).toContain("No earlier session of it began.");
  expect(h.claudeCalls()[0]!.prompt).not.toContain("EARLIER SESSION'S LAST MESSAGE");
  expect(audits()[0]).toMatchObject({ runOn: { effort: "low" } });
  expect(launches.pids.filter(processRunning)).toEqual([]);
}, 90_000);

it.each(["had ended", "was still running, and ends"])("gives the audit its picked choice after Kiln was killed with it unsaved, when its session %s", async when => {
  await auditRun([lost(), { actions: [{ waitForFile: "never-written" }] }]);
  const running = when === "had ended" ? undefined : spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  const runningSince = running && await processStartTime(running.pid!);
  const key = auditKey(audits()[0]!);
  submitTo(h.engine, "run-audit-again", { agent_id: "claude_code", model: "sonnet", effort: "low" });
  await waitFor(() => audits()[0]!.runOn !== undefined && !h.engine.commands.all().some(one => one.state === "in_progress"));
  const session = structuredClone(recordsOf(h.engine, key).at(-1)!);
  expect(session).toMatchObject({ startedAs: "run_again" }); expect(session.auditLaunch).toBeUndefined();
  // While it runs, nothing starts another.
  expect(refused()).toMatch(/isn't offered here|Kiln is checking, dispatching/);
  // Killed after the session had its work, before Kiln had saved what the audit took on with it.
  const { fromSession, ...runOn } = audits()[0]!.runOn!; expect(fromSession).toBe(session.sessionId);
  const engine = await killedOutright(h, () => {
    const record = readPrdRecord(h.stateDirectory)!;
    delete record.completionAudits!.activities[0]!.runOn;
    writePrdRecord(h.stateDirectory, record);
    if (running) Object.assign(session.runs[0]!, { pid: running.pid, processStartTime: runningSince, handoff: "send_intent" });
    writeSessionRecord(h.stateDirectory, { ...session, auditLaunch: { runOn } });
  });
  expect(await engine.prepare()).toEqual({ ok: true });
  await engine.decide({ review: true });
  if (running) {
    // Whether it has its work isn't known until its process is seen to end.
    expect(engine.record.completionAudits!.activities[0]!.runOn).toBeUndefined();
    running.kill("SIGKILL");
    await waitFor(() => recordsOf(engine, key).at(-1)!.runs[0]!.endedAt !== undefined && engine.record.completionAudits!.activities[0]!.runOn !== undefined);
  }
  expect(engine.record.completionAudits!.activities[0]!.runOn).toEqual({ ...runOn, fromSession: session.sessionId });
  expect(recordsOf(engine, key).at(-1)!.auditLaunch).toBeUndefined();
  if (!running) await heldAcrossRestart(h);
}, 60_000);

it("offers nothing that launches under a safety problem or a running session, and moves the audit to another agent when billing holds its own", async () => {
  const agy = (await auditRun([lost(), passes()], {}, [{ turns: [[{ auditReport: {} }, { text: "Audit ended." }]] }]))!;
  const key = auditKey(audits()[0]!);
  const session = recordsOf(h.engine, key)[0]!;
  const run = session.runs.at(-1)!;
  // A process of the audit's session Kiln can't account for: no launch until it clears (AC-PAGE-02).
  run.cleanupUnresolved = "Process 4242 may still be this session's.";
  writeSessionRecord(h.stateDirectory, session);
  expect(page()).toMatchObject({ mainCard: "none" }); expect(page().runAgain).toBeUndefined();
  expect(stop().resumeOffered).toBe(false);
  expect(offered()).toEqual(expect.arrayContaining(["check-again"])); expect(offered()).not.toContain("run-audit-again"); expect(offered()).not.toContain("resume");
  expect(refused()).toBe("Running the audit again isn't offered here.");
  // The other agents' own safety problems, each beside the same run once that is settled (AC-PAGE-02).
  delete run.cleanupUnresolved;
  const at = session.createdAt;
  const turn = { intentAt: at, dispatch: { at }, turnId: "turn-1", requested: { model: "m" }, account: { at }, profile: { version: "x", cwd: "", writableRoots: [], repositories: [], skills: [] }, humanRequests: [], modelActivityAt: [], terminal: { status: "completed" }, cleanup: "tracked_processes_stopped", reconciliation: "settled" };
  const unsafe: [string, SessionRecord["agentId"], Record<string, unknown>, Record<string, unknown>][] = [
    ["Antigravity CLI cleanup", "antigravity", { antigravity: { promptedAt: at, cleanupFailure: "Process 4242 may still be running." } }, { antigravity: { promptedAt: at, cleanup: "tracked_processes_stopped" } }],
    ["Codex cleanup", "codex", { codex: { ...turn, cleanup: "unknown" } }, { codex: turn }],
    ["Codex dispatch", "codex", { codex: { ...turn, reconciliation: "ambiguous" } }, { codex: turn }],
    ["Cursor CLI work", "cursor", { cursor: { inputAttemptedAt: at, settled: false } }, { cursor: { inputAttemptedAt: at, settled: true } }],
  ];
  for (const [name, agentId, problem, settled] of unsafe) {
    const save = (facts: Record<string, unknown>) => writeSessionRecord(h.stateDirectory, { ...without(session, "initModel"), agentId, runs: [{ ...run, ...facts }] } as SessionRecord);
    save(settled); expect(page().mainCard, `${name}, settled`).not.toBe("none");
    save(problem); expect(page().mainCard, name).toBe("none"); expect(page().runAgain, name).toBeUndefined();
    expect(stop().resumeOffered, name).toBe(false);
    expect(offered(), name).not.toContain("run-audit-again"); expect(offered(), name).not.toContain("resume");
    expect(refused(), name).toBe("Running the audit again isn't offered here.");
    // Check again settles these agents' own, once nothing of the session is left, and the card is back.
    if (agentId === "codex") continue;
    if (agentId === "cursor") save({ cursor: { attemptId: "attempt-1", outstanding: {}, settled: false } });
    expect(page().mainCard, name).toBe("none");
    expect(await instruct(h.engine, "check-again"), name).toMatchObject({ state: "completed" }); await h.engine.settled();
    const cleared = recordsOf(h.engine, key)[0]!.runs.at(-1)!;
    expect(agentId === "cursor" ? cleared.cursor!.settled : cleared.antigravity!.cleanupFailure === undefined, name).toBe(true);
    expect(page(), name).toMatchObject({ mainCard: "run_again", runAgain: {} });
  }
  run.cleanupUnresolved = "Process 4242 may still be this session's.";
  writeSessionRecord(h.stateDirectory, session);
  expect(page()).toMatchObject({ mainCard: "none" });
  // Check again finds nothing left of it, and the card is back with no restart.
  expect(await instruct(h.engine, "check-again")).toMatchObject({ state: "completed" });
  await h.engine.settled();
  expect(page()).toMatchObject({ mainCard: "run_again", runAgain: { available: true } });

  // A session running for the PRD, with this stop still on record (AC-AGAIN-02).
  const engine = h.engine as unknown as { current: unknown }; const current = engine.current; engine.current = { phaseKey: "1", commits: [], processRunning: true };
  try { expect(page().runAgain).toMatchObject({ available: false, reason: "A session for this PRD is running." }); } finally { engine.current = current; }

  // A choice on an agent the run doesn't otherwise need is read once, however often the page asks
  // again on the facts that read publishes (AC-PAGE-04).
  // Only Claude Code is read whenever the run doesn't need it, and this run does, so that one answer is stood in for.
  const needed = vi.spyOn(h.engine as unknown as { isNeeded(agent: string): boolean }, "isNeeded").mockReturnValue(false);
  const reads = vi.spyOn(h.engine.readers.claude_code, "refresh");
  const sonnet = { agentId: "claude_code" as const, model: "sonnet", effort: "low" };
  const neon = { agentId: "antigravity" as const, model: "gemini-neon", effort: "medium" };
  for (let asked = 0; asked < 3; asked++) expect(await h.engine.previewAuditAgain(sonnet)).toMatchObject({ ok: true, choice: { agentId: "claude_code" } });
  expect(reads).toHaveBeenCalledTimes(1);
  needed.mockRestore(); reads.mockRestore();
  expect(await h.engine.previewAuditAgain(neon)).toMatchObject({ ok: true, available: true, choice: { agentId: "antigravity" } });

  // Billing that would stop the launch holds the button, with its reason (AC-AGAIN-02).
  await introduceExternalBilling(h.engine);
  expect(page().runAgain).toMatchObject({ available: false, reason: expect.stringContaining("Billing restrictions would stop a launch") });
  expect(refused()).toBe(page().runAgain!.reason);
  expect(h.claudeCalls()).toHaveLength(1);
  // An agent it doesn't hold still starts, with its own copy of the audit skill (AC-PAGE-04).
  // Its account is the one in use while that session runs.
  const inUse = () => buildSnapshot(h.engine).agents.find(one => one.inUse)?.agentId;
  expect(inUse()).toBe("claude_code");
  const used: unknown[] = []; h.engine.onChange(() => { if (h.engine.current?.phaseKey === key && h.engine.current.processRunning && audits()[0]!.runOn) used.push(inUse()); });
  expect((await post("/api/run-audit-again", { choice: neon }, "move")).body).toMatchObject({ ok: true, outcome: "session_started" });
  await h.engine.settled();
  expect([...new Set(used)]).toEqual(["antigravity"]);
  expect(agy.prompts()[0]).toMatchObject({ thought_level: expect.stringMatching(/medium/i), text: expect.stringContaining("agy-skills/delivery-audit/SKILL.md") });
  expect(audits()[0]).toMatchObject({ runOn: { agentId: "antigravity", effort: "medium" }, skill: { path: expect.stringContaining("agy-skills") }, acceptedResult: expect.anything() });
  expect(h.claudeCalls()).toHaveLength(1);
}, 60_000);

it("goes on from a report the earlier session's work left since the stop, without starting a session", async () => {
  // A conversation with no response of the model's: the audit hasn't started, and Resume still reopens it (AC-PAGE-02).
  const silent = { actions: [{ rawEvent: { type: "result", subtype: "success", is_error: false, result: "Still looking." } }, { exit: 0 }] };
  await auditRun([silent, silent]);
  expect(page()).toMatchObject({ mainCard: "reply", reopen: { state: "available" } });
  // A safety problem comes before that conversation: nothing is offered until Check again finds its process gone, and the page says why (AC-PAGE-02).
  const left = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  try {
    const unsettled = recordsOf(h.engine, auditKey(audits()[0]!))[0]!; const run = unsettled.runs[0]!;
    Object.assign(run, { pid: left.pid, processStartTime: await processStartTime(left.pid!), cleanupUnresolved: "Process 4242 may still be this session's." });
    writeSessionRecord(h.stateDirectory, unsettled);
    expect(page().mainCard).toBe("none");
    await instruct(h.engine, "check-again"); await h.engine.settled();
    expect(stop()).toMatchObject({ resumeOffered: false, audit: { mainCard: "none" } }); expect(page().runAgain).toBeUndefined();
    expect(stop().checks).toContainEqual(expect.objectContaining({ name: "Agent process cleanup and dispatch", passed: false, facts: ["Process 4242 may still be this session's."] }));
    expect(offered()).not.toContain("resume"); expect(offered()).not.toContain("run-audit-again");
  } finally { left.kill("SIGKILL"); }
  await waitFor(() => !processRunning(left.pid!));
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(page()).toMatchObject({ mainCard: "reply", reopen: { state: "available" } }); expect(stop().resumeOffered).toBe(true);
  // Stopped because its conversation couldn't be reopened, it has only a fresh session to give a terminal, until Check again finds the conversation back (AC-PAGE-06).
  const session = recordsOf(h.engine, auditKey(audits()[0]!))[0]!;
  const kept = transcriptOf(session);
  h.engine.record.phases[auditKey(audits()[0]!)]!.stop!.kind = "not_resumable"; renameSync(kept, `${kept}.away`);
  expect(stop()).toMatchObject({ kind: "not_resumable", audit: { mainCard: "run_again" } }); expect(stop().resumeCommand).toBeUndefined();
  renameSync(`${kept}.away`, kept);
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(stop()).toMatchObject({ kind: "not_resumable", resumeOffered: true, audit: { mainCard: "reply" }, resumeCommand: expect.stringContaining(`--resume ${session.sessionId}`) });
  const handoff = await cli(["handoff"]);
  expect(handoff.body.data, handoff.error).toMatchObject({ resumable: true, resume_command: stop().resumeCommand });
  await instruct(h.engine, "resume"); await h.engine.settled();
  expect(recordsOf(h.engine, auditKey(audits()[0]!))).toHaveLength(1);
  expect(h.claudeCalls()[1]!.args).toContain("--resume");
  // A changed Audits choice moves it off that conversation, so the page offers a new session on the new one.
  h.engine.record.settings.modelChoices.audits = { agentId: "claude_code", model: "sonnet", effort: "low" }; h.engine.modelChoicesChanged();
  expect(page()).toMatchObject({ mainCard: "run_again", reopen: { state: "available" }, runAgain: { available: true, runsOn: { effort: "low" } } });
  expect(stop().resumeOffered).toBe(false);
  const audit = audits()[0]!; const cwd = h.engine.worktreePath;
  mkdirSync(dirname(join(cwd, audit.reportPath)), { recursive: true });
  writeFileSync(join(cwd, audit.reportPath), JSON.stringify({ schemaVersion: 2, executionId: h.engine.record.executionId, activityId: audit.activityId, kind: audit.kind, outcome: "passed", summary: "Nothing left.", completionPhases: [], needsYou: [] }, null, 2));
  const token = h.engine.controlView().token;
  git(h.sandbox, cwd, "add", "--", audit.reportPath); git(h.sandbox, cwd, "commit", "-qm", "docs(audit): record the audit"); git(h.sandbox, cwd, "push", "-q", "origin", "HEAD");
  expect(h.engine.commands.submit({ command_id: "late", execution_id: h.engine.record.executionId!, status_token: token, action: "run-audit-again", inputs: { message: "Not needed." } }, "caller", true).ok).toBe(true);
  await h.engine.commands.settled("late");
  expect(h.engine.commands.lookup("late").operation as Receipt).toMatchObject({ state: "completed", outcome: "audit_already_complete", effects: { session: "not_started" }, reply_text: "Not needed." });
  await h.engine.settled();
  expect(audits()[0]!.acceptedResult).toBeDefined();
  expect(recordsOf(h.engine, auditKey(audit))).toHaveLength(1);
}, 60_000);

it("still leads with Resume when the Audits choice moved off a conversation whose attempt Kiln keeps for recovery (AC-PAGE-02)", async () => {
  // Claude Code took the prompt and died before the model said anything: the audit hasn't started, and what became of that attempt isn't known.
  await auditRun([{ actions: [{ exit: 1 }] }, passes(), passes()]);
  const key = auditKey(audits()[0]!); const [session] = recordsOf(h.engine, key);
  expect(session!.firstResponseAt).toBeUndefined();
  h.engine.record.settings.modelChoices.audits = { agentId: "claude_code", model: "sonnet", effort: "low" }; h.engine.modelChoicesChanged();
  expect(page()).toMatchObject({ mainCard: "reply", reopen: { state: "available" } }); expect(page().runAgain).toBeUndefined();
  expect(stop().resumeOffered).toBe(true); expect(offered()).not.toContain("run-audit-again");
  await instruct(h.engine, "resume"); await h.engine.settled();
  const { args } = h.claudeCalls()[1]!; expect(args[args.indexOf("--resume") + 1]).toBe(session!.sessionId);
  expect(audits()[0]!.acceptedResult).toBeDefined();
});

it("can still reopen the earlier conversation, on what it ran on, after no session began on another choice (AC-PAGE-04)", async () => {
  const launches = failingLaunches(["ok", "fails", "fails", "fails"]);
  await auditRun([{ actions: [{ result: "Still looking." }, { exit: 0 }] }, passes(), passes()], { launchControls: launches.controls });
  const key = auditKey(audits()[0]!); const [first] = recordsOf(h.engine, key);
  const kept = transcriptOf(first!); renameSync(kept, `${kept}.away`);
  await instruct(h.engine, "check-again"); await h.engine.settled();
  const before = page().runAgain!.runsOn;
  expect(await instruct(h.engine, "run-audit-again", { agent_id: "claude_code", model: "sonnet", effort: "low" })).toMatchObject({ state: "failed", effects: { session: "not_started" } });
  await h.engine.settled();
  expect(page()).toMatchObject({ began: false, mainCard: "run_again", runAgain: { runsOn: before } });
  renameSync(`${kept}.away`, kept);
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(page()).toMatchObject({ mainCard: "reply", reopen: { state: "available" } });
  expect(await instruct(h.engine, "resume")).toMatchObject({ state: "completed", effects: { session: "resumed" } }); await h.engine.settled();
  const calls = h.claudeCalls(); const { args } = calls[1]!;
  expect(args[args.indexOf("--resume") + 1]).toBe(first!.sessionId);
  expect(modelOf(args)).toEqual({ model: first!.initModel, effort: modelOf(calls[0]!.args).effort });
  expect(audits()[0]!.acceptedResult).toBeDefined();
});

it("keeps the items of the audit's latest valid report when a later session's report is refused", async () => {
  await auditRun([{ noTranscript: true, actions: [{ auditReport: { blocked: true } }, { result: "Blocked." }, { exit: 0 }] }, { noTranscript: true, actions: [{ auditReport: { wrongExecution: true } }, { result: "Reported again." }, { exit: 0 }] }]);
  const items = () => buildSnapshot(h.engine).items;
  const listed = items(); expect(listed).toMatchObject([{ problem: "Required evidence is unavailable." }]);
  await instruct(h.engine, "run-audit-again"); await h.engine.settled();
  expect(recordsOf(h.engine, auditKey(audits()[0]!))).toHaveLength(2);
  // The new session is told the earlier one's report is there (AC-AGAIN-01).
  expect(h.claudeCalls()[1]!.prompt).toContain(`A report is at \`${audits()[0]!.reportPath}\``);
  expect(new AuditStore(h.stateDirectory).read<AuditResult>(audits()[0]!.attempts.at(-1)!).refusal).toBeDefined();
  expect(page().mainCard).toBe("run_again");
  expect(items()).toEqual(listed);
  // Of two valid reports, the later one's items are the ones listed.
  const store = new AuditStore(h.stateDirectory); const first = store.read<AuditResult>(audits()[0]!.attempts[0]!);
  const later = store.put({ ...first, reportBytes: first.reportBytes!.replace("Required evidence is unavailable.", "The staging job has no owner.") });
  const attempts = audits()[0]!.attempts;
  attempts.splice(attempts.findIndex(id => store.read<AuditResult>(id).refusal), 0, later);
  expect(items()).toMatchObject([{ problem: "The staging job has no owner." }]);
});

it("keeps the page a stopped batch of test fixes has today, with nothing that runs it again (AC-PAGE-01)", async () => {
  await auditRun([passes(), passes({ continueTest: true, fixBatches: [{ criteria: ["AC-PROOF-01"] }] }), lost()]);
  expect(audits().map(one => [one.kind, one.continuationIndex])).toEqual([["delivery_audit", 1], ["test_audit", 1], ["test_audit", 2]]);
  expect(stop()).toMatchObject({ phaseId: auditKey(audits()[2]!), finalMessage: "The staging job is blocked." });
  expect(stop().audit).toBeUndefined();
  expect(offered()).toContain("check-again"); expect(offered()).not.toContain("run-audit-again");
  expect(refused()).toBe("Running the audit again isn't offered here.");
  expect(h.claudeCalls()).toHaveLength(3);
});

it("starts no replacement for a session refused at a usage limit while the audit's work can't be read, and says why", async () => {
  await auditRun([lost(), { actions: [{ refuse: { rateLimitType: "five_hour" }, zeroUsage: true }, { exit: 1 }] }]);
  const key = auditKey(audits()[0]!);
  await instruct(h.engine, "run-audit-again", { agent_id: "claude_code", model: "sonnet", effort: "low" }); await h.engine.settled();
  expect(h.engine.waitingPhaseKey()).toBe(key);
  const unread = vi.spyOn(h.engine as unknown as { refreshStoppedAuditWork(): Promise<unknown> }, "refreshStoppedAuditWork").mockResolvedValue({ unknown: "Kiln couldn't read acme-shop's commits." });
  expect(await h.engine.resume({})).toMatchObject({ ok: true }); await h.engine.settled();
  unread.mockRestore();
  expect(h.claudeCalls()).toHaveLength(2);
  expect(stop()).toMatchObject({ kind: "done_check", checks: [{ name: "The audit's work", passed: false, facts: ["Kiln couldn't read acme-shop's commits."] }] });
  expect(h.engine.waitingPhaseKey()).toBeUndefined(); expect(h.engine.checking).toBe(false); expect(offered()).toContain("check-again");
});

it("gives the session that replaces one refused at a usage limit everything the refused one was told, and any new note", async () => {
  const refusedAtOnce = { actions: [{ refuse: { rateLimitType: "five_hour" }, zeroUsage: true }, { exit: 1 }] };
  await auditRun([lost([{ write: { path: `${directory}/notes.md`, content: "half done\n" } }, { commit: "docs(proof): note the findings" }]), refusedAtOnce, refusedAtOnce, passes(), passes()]);
  const key = auditKey(audits()[0]!);
  await instruct(h.engine, "run-audit-again", { agent_id: "claude_code", model: "sonnet", effort: "low", message: "The staging job is fixed." });
  await h.engine.settled();
  expect(recordsOf(h.engine, key).at(-1)!.runs[0]).toMatchObject({ preWorkRefusal: { kind: "quota" }, note: "The staging job is fixed." });
  expect(h.engine.waitingPhaseKey()).toBe(key);
  // Its replacement is first stopped at a launch check, and goes on from there once that clears.
  const signedOut = vi.spyOn(h.engine as unknown as { selectionIssue(): string | undefined }, "selectionIssue").mockReturnValue("Claude Code isn't signed in.");
  expect(await h.engine.resume({})).toMatchObject({ ok: true }); await h.engine.settled();
  // An agent that isn't signed in keeps the page it has today (AC-PAGE-01).
  expect(stop().kind).toBe("selection"); expect(stop().audit).toBeUndefined(); expect(h.claudeCalls()).toHaveLength(2);
  signedOut.mockRestore();
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(recordsOf(h.engine, key)).toHaveLength(3);
  // Refused again, with the person's reply to that stop.
  expect(h.engine.waitingPhaseKey()).toBe(key);
  await h.engine.changeSettings({ resumeAfterUsageLimit: false }); await h.engine.settled();
  expect(stop().limit).toBeDefined();
  expect(await h.engine.resume({ note: "The export is fixed too." })).toMatchObject({ ok: true }); await h.engine.settled();
  const sessions = recordsOf(h.engine, key); expect(sessions).toHaveLength(4);
  const calls = h.claudeCalls().slice(1, 4);
  for (const [index, call] of calls.entries()) {
    expect(sessions[index + 1]).toMatchObject({ startedAs: "run_again" });
    expect(call.args).not.toContain("--resume"); expect(modelOf(call.args).effort).toBe("low");
    for (const part of ["delivery-audit", "do not start it over", "docs(proof): note the findings", "The staging job is fixed.", "BEGIN EARLIER SESSION'S LAST MESSAGE\nThe staging job is blocked.\nEND"]) expect(call.prompt, `${index}: ${part}`).toContain(part);
    expect(call.prompt.includes("The export is fixed too.")).toBe(index === 2);
  }
  expect(audits()[0]!.acceptedResult).toBeDefined();
});

it("keeps the page a billing hold has today, on an audit that stopped (AC-PAGE-01)", async () => {
  // Its conversation can be picked up, so Resume is what meets the billing.
  await auditRun([{ actions: [{ text: "Which table?" }, { result: "Which table?" }, { exit: 0 }] }]);
  const key = auditKey(audits()[0]!);
  expect(page()).toMatchObject({ mainCard: "reply" });
  const restore = await introduceExternalBilling(h.engine);
  await h.engine.resume({}); await h.engine.settled();
  expect(h.engine.record.billing?.hold?.phaseKey).toBe(key);
  expect(stop()).toMatchObject({ phaseId: key, kind: "billing" }); expect(stop().audit).toBeUndefined();
  expect(offered()).not.toContain("run-audit-again"); expect(h.claudeCalls()).toHaveLength(1);
  await restore();
});

it("describes the session by the run that ended last, whichever agent ran it and whether or not Kiln launched it again (AC-PAGE-01)", async () => {
  // Refused at a usage limit partway, then its conversation goes as Kiln resumes it: Kiln finds that before it launches anything.
  await auditRun([{ actions: [{ text: "Reading the plan." }, { refuse: { rateLimitType: "five_hour" } }, { exit: 1 }] }]);
  const key = auditKey(audits()[0]!);
  expect(h.engine.waitingPhaseKey()).toBe(key);
  const session = recordsOf(h.engine, key)[0]!; const [first] = session.runs;
  const kept = transcriptOf(session); const refresh = h.engine.billing.refresh.bind(h.engine.billing);
  vi.spyOn(h.engine.billing, "refresh").mockImplementation(async (...args) => { const reading = await refresh(...args); rmSync(kept, { force: true }); return reading; });
  expect(await h.engine.resume({})).toMatchObject({ ok: true }); await h.engine.settled();
  expect(recordsOf(h.engine, key)[0]!.runs).toHaveLength(1);
  expect(stop()).toMatchObject({ kind: "not_resumable", stoppedAt: first!.endedAt, endedOnItsOwn: true, audit: { mainCard: "run_again" } });
  // The usage limit's line is Claude Code's, not something the agent said.
  expect(stop().finalMessage).toBeUndefined(); expect(JSON.stringify(stop().lastLines)).toContain("Reading the plan.");
  expect(stop().stoppedAtIsLastOutput).toBeUndefined();

  // Its later run was interrupted, and the conversation had gone by the time Kiln came back to it.
  const cut = after(first!, 60);
  const interrupted: SessionRun = { startedAt: after(first!, 30), endedAt: cut, interruptedAt: cut, interruptedBy: "sighup", cause: "person_resume", pid: 4242, handoff: "confirmed" };
  const answered = { ...without(first!, "limitRefusal"), result: { subtype: "response", isError: false, text: "Which table?" } };
  const settled = { settled: true, terminal: true, inputAttemptedAt: first!.startedAt } as NonNullable<SessionRun["cursor"]>;
  const agents: [string, Partial<SessionRecord>, Partial<SessionRun>][] = [
    ["Cursor CLI", { agentId: "cursor", cursor: { chatId: "chat", launchSpec: "composer-2[]" } as unknown as NonNullable<SessionRecord["cursor"]> }, { cursor: settled }],
    ["Antigravity CLI", { agentId: "antigravity", antigravity: { conversationId: "gone" } as NonNullable<SessionRecord["antigravity"]> }, { antigravity: { promptedAt: first!.startedAt, cleanup: "tracked_processes_stopped" } as unknown as NonNullable<SessionRun["antigravity"]> }],
  ];
  for (const [name, agent, facts] of agents) {
    writeSessionRecord(h.stateDirectory, { ...without(session, "initModel"), ...agent, runs: [{ ...answered, ...facts, handoff: "confirmed" }, { ...interrupted, ...facts }] });
    expect(stop(), name).toMatchObject({ kind: "not_resumable", stoppedAt: interrupted.interruptedAt });
    for (const absent of ["endedOnItsOwn", "pressedResume", "stoppedAtIsLastOutput", "finalMessage"] as const) expect(stop()[absent], `${name} ${absent}`).toBeUndefined();
  }
}, 60_000);

it("says how a Resume was interrupted before it had its prompt, above the earlier message, with Resume still there (AC-PAGE-01)", async () => {
  await auditRun([{ actions: [{ result: "Which table?" }, { exit: 0 }] }]);
  const session = recordsOf(h.engine, auditKey(audits()[0]!))[0]!;
  const [first] = session.runs; const at = after(first!, 60);
  session.runs.push({ startedAt: after(first!, 59), endedAt: at, interruptedAt: at, interruptedBy: "sighup", cause: "person_resume", pid: 4242, handoff: "not_started" });
  writeSessionRecord(h.stateDirectory, session);
  expect(stop()).toMatchObject({ kind: "done_check", stoppedAt: at, interrupted: { at, atIsLastOutput: false }, resumeOffered: true, resumeCommand: expect.stringContaining("--resume"), audit: { began: false, mainCard: "reply", earlierMessage: "Which table?" } });
  expect(stop().launchFailure).toBeUndefined(); expect(stop().finalMessage).toBeUndefined();
  // An interruption the stop already had is older than this one.
  h.engine.record.phases[auditKey(audits()[0]!)]!.stop!.interrupted = { at: after(first!, 1), atIsLastOutput: false };
  expect(stop()).toMatchObject({ stoppedAt: at, interrupted: { at } });
  // A reopening Kiln made by itself and was stopped in reads the same: when it was interrupted, never that it failed.
  session.runs[1] = { startedAt: after(first!, 59), endedAt: at, cause: "resume", handoff: "not_started", launchError: KILN_STOPPED_FIRST };
  writeSessionRecord(h.stateDirectory, session);
  h.engine.record.phases[auditKey(audits()[0]!)]!.stop!.interrupted = { at, atIsLastOutput: false };
  expect(stop()).toMatchObject({ stoppedAt: at, interrupted: { at }, resumeOffered: true, audit: { began: false, earlierMessage: "Which table?" } });
  expect(stop().launchFailure).toBeUndefined();
});

it("reads an audit's unknown start again at Check again, and settles one that can be known (AC-PAGE-02)", async () => {
  const silent = { actions: [{ rawEvent: { type: "result", subtype: "success", is_error: false, result: "Still looking." } }, { exit: 0 }] };
  await auditRun([silent], {}, undefined, "codex");
  const key = auditKey(audits()[0]!); const saved = recordsOf(h.engine, key)[0]!; const session = without(saved, "initModel");
  // Its conversation moved to Codex, whose history can't be read, then whose file has gone.
  const thread = { agentId: "codex", conversation: { threadId: "gone", codexHome: codex!.home }, codex: { launchIntent: { version: "x", cwd: "", writableRoots: [], repositories: [], skills: [] }, originalAccount: { at: saved.createdAt } } } as unknown as Partial<SessionRecord>;
  const ran = { ...saved.runs[0]!, handoff: "confirmed", codex: { intentAt: saved.createdAt, dispatch: { at: saved.createdAt }, turnId: "turn-1", requested: { model: "m" }, account: { at: saved.createdAt }, profile: { version: "x", cwd: "", writableRoots: [], repositories: [], skills: [] }, humanRequests: [], modelActivityAt: [], terminal: { status: "completed" }, cleanup: "tracked_processes_stopped", reconciliation: "settled" } } as unknown as SessionRun;
  writeSessionRecord(h.stateDirectory, { ...session, ...thread, runs: [ran] });
  mkdirSync(join(codex!.home, "sessions"), { recursive: true }); writeFileSync(join(codex!.home, "sessions", "gone.jsonl"), "");
  h.engine.unknownStarts.set(key, "Codex didn't answer.");
  setCodex({ lostThreadFile: true });
  await (h.engine as unknown as { refreshCodexConversations(key: string): Promise<void> }).refreshCodexConversations(key);
  expect(page()).toMatchObject({ mainCard: "run_again", runAgain: { available: false, reason: "Kiln can't tell whether this audit has started. Codex didn't answer." } });
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(page()).toMatchObject({ mainCard: "run_again", runAgain: { available: true } });
  // Codex and Antigravity save their conversation's ID before its first prompt: with none sent there is no conversation for a terminal to open (AC-PAGE-06).
  setCodex({});
  const neverBegan = { ...saved.runs[0]!, handoff: "not_started" as const }; delete neverBegan.result;
  // The audit's choice is the one each ran on, so only what began decides.
  const matches = vi.spyOn(h.engine, "reopenMatchesChoice").mockReturnValue(true);
  const unsent = without(ran.codex!, "turnId", "dispatch");
  const conversation = antigravityConversationFile(h.env, "saved"); mkdirSync(dirname(conversation), { recursive: true }); writeFileSync(conversation, "");
  for (const [name, agent] of [
    ["Codex", { ...thread, runs: [{ ...neverBegan, codex: unsent }] }],
    ["Antigravity CLI", { agentId: "antigravity", antigravity: { conversationId: "saved" }, runs: [{ ...neverBegan, antigravity: { cleanup: "tracked_processes_stopped" } }] }],
  ] as unknown as [string, Partial<SessionRecord>][]) {
    writeSessionRecord(h.stateDirectory, { ...session, ...agent });
    expect(h.engine.reopenCheck(key), name).toEqual({ state: "available" });
    expect(stop(), name).toMatchObject({ kind: "done_check", resumeOffered: false, audit: { began: false, mainCard: "run_again" }, freshSessionPrompt: expect.stringContaining("delivery-audit") });
    expect(stop().resumeCommand, name).toBeUndefined();
    // Each agent still has it, and `kiln handoff` offers it no more than the page does.
    h.env.PATH = `${dirname(codex!.options.executable!)}${delimiter}${h.env.PATH}`;
    // So it is once Kiln has closed, from the page it saved last (with no rows, which leaves the choice out of it here too).
    const withheld = { resumable: false, resume_command: null, reason: expect.stringContaining("no conversation to go on with") };
    expect((await cli(["handoff"])).body.data, name).toMatchObject(withheld);
    cacheSnapshot(h.engine, { ...inspectionSnapshot(h.engine), activities: [], phases: [] });
    expect((await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), session.sessionId, h.env)).data, name).toMatchObject(withheld);
  }
  matches.mockRestore();
  // A Cursor attempt whose work Kiln accounted for has settled, though its turn's end was never seen.
  const cursor = (settled: boolean) => writeSessionRecord(h.stateDirectory, { ...session, agentId: "cursor", runs: [{ ...saved.runs[0]!, handoff: "confirmed", cursor: { inputAttemptedAt: saved.createdAt, settled } as NonNullable<SessionRun["cursor"]> }] });
  cursor(false); expect(await h.engine.readStart(key)).toBe("unknown");
  cursor(true); expect(await h.engine.readStart(key)).toBe("not_started"); expect(h.engine.unknownStarts.has(key)).toBe(false);
}, 60_000);

it("keeps the choice an audit had when Kiln can't show a session on another had its prompt (AC-PAGE-04)", async () => {
  await auditRun([{ noTranscript: true, actions: [{ rawEvent: { type: "result", subtype: "success", is_error: false, result: "Still looking." } }, { exit: 0 }] }, lost()]);
  const key = auditKey(audits()[0]!); const before = page().runAgain!.runsOn;
  await instruct(h.engine, "run-audit-again", { agent_id: "claude_code", model: "sonnet", effort: "low" }); await h.engine.settled();
  const picked = recordsOf(h.engine, key)[1]!;
  const session = without(picked, "firstResponseAt", "initModel"); delete h.engine.record.phases[key]!.startedSessionId; delete audits()[0]!.runOn;
  session.runs = [{ ...without(session.runs[0]!, "result"), handoff: "unconfirmed_cleared", interruptedBy: "sighup" }];
  writeSessionRecord(h.stateDirectory, session);
  expect(page().runAgain!.runsOn).toEqual(before);
});

it("keeps the page, the earlier conversation and the audit's choice when Codex refuses the settings picked, and passes a Codex usage limit by for the message really left", async () => {
  await auditRun([lost(), passes(), passes()], {}, undefined, "codex");
  const key = auditKey(audits()[0]!); const before = page().runAgain!.runsOn;
  const pick = { agent_id: "codex", model: "gpt-6.1-sol", effort: "high" };
  setCodex({ mismatch: true });
  await instruct(h.engine, "run-audit-again", pick); await h.engine.settled();
  const refusedRecord = recordsOf(h.engine, key)[1]!;
  expect(refusedRecord).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol", effort: "high", startedAs: "run_again" });
  expect(stop()).toMatchObject({ kind: "done_check", launchFailure: { ran: "codex" }, audit: { began: false, mainCard: "run_again", earlierMessage: "The staging job is blocked.", runAgain: { available: true, startsFrom: "earlier_session", runsOn: before } } });
  expect(stop().checks[0]).toMatchObject({ name: "Codex launch settings", passed: false, facts: [expect.stringContaining("This launch was on Codex")] });
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(recordsOf(h.engine, key)).toHaveLength(2); expect(h.claudeCalls()).toHaveLength(1);
  expect(page()).toMatchObject({ mainCard: "run_again", runAgain: { runsOn: before } });

  // Codex takes the settings and answers the prompt with an error, having begun no turn: the audit's own choice stays (AC-PAGE-04).
  setCodex({ turnStartError: { code: -32000, message: "Authentication required" } });
  await instruct(h.engine, "run-audit-again", pick); await h.engine.settled();
  expect(recordsOf(h.engine, key)[2]!.runs).toMatchObject([{ handoff: "not_started", launchError: expect.stringContaining("Authentication required") }]);
  expect(audits()[0]!.runOn).toBeUndefined();
  expect(page()).toMatchObject({ began: false, mainCard: "run_again", earlierMessage: "The staging job is blocked.", earlierAgent: "Claude Code", runAgain: { available: true, runsOn: before } });

  // Codex is at its limit at once: that session left nothing, so the one that replaces it is told what the first one said.
  setCodex({ usageRefusal: true });
  await h.engine.changeSettings({ resumeAfterUsageLimit: false });
  await instruct(h.engine, "run-audit-again", pick); await h.engine.settled();
  expect(recordsOf(h.engine, key).at(-1)!.runs[0]!.limitRefusal).toMatchObject({ agentId: "codex" });
  // Its conversation goes too, so the page describes the refused run without calling it an interruption (AC-PAGE-01), and offers a new session.
  setCodex({ lostThreadFile: true });
  expect(await h.engine.resume({})).toMatchObject({ ok: true }); await h.engine.settled();
  expect(recordsOf(h.engine, key)).toHaveLength(4);
  expect(stop()).toMatchObject({ kind: "not_resumable", endedOnItsOwn: true, audit: { mainCard: "run_again" } });
  // Reopened since, and failed again: it still left nothing, so the page and the prompt keep to what the first one said (AC-AGAIN-01).
  const limited = recordsOf(h.engine, key).at(-1)!;
  limited.runs.push({ startedAt: after(limited.runs.at(-1)!, 1), endedAt: after(limited.runs.at(-1)!, 2), cause: "person_resume", handoff: "not_started", launchError: "Codex didn't start." });
  writeSessionRecord(h.stateDirectory, limited);
  expect(page()).toMatchObject({ began: false, earlierMessage: "The staging job is blocked." });
  const started = () => codex!.calls().filter(call => call.method === "turn/start");
  const count = started().length;
  await instruct(h.engine, "run-audit-again", { ...pick, message: "The limit has lifted." }); await h.engine.settled();
  expect(started()).toHaveLength(count + 1);
  expect(JSON.stringify(started().at(-1)!.params)).toContain("BEGIN EARLIER SESSION'S LAST MESSAGE\\nThe staging job is blocked.\\nEND");
  // The audit keeps to the pick, from the first session on it that had its work (AC-PAGE-04).
  expect(started().at(-1)!.params).toMatchObject({ model: "gpt-6.1-sol", effort: "high" });
  expect(audits()[0]!.runOn).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol", effort: "high", fromSession: limited.sessionId });
  // What Kiln couldn't settle of that Codex session keeps the page without a card, until Check again settles it (AC-PAGE-02).
  setCodex({}); await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(page().mainCard).toBe("reply");
  for (const unsettled of [{ cleanup: "unknown" }, { reconciliation: "ambiguous" }] as const) {
    const last = recordsOf(h.engine, key).at(-1)!; Object.assign(last.runs.at(-1)!.codex!, unsettled); writeSessionRecord(h.stateDirectory, last);
    expect(page().mainCard, JSON.stringify(unsettled)).toBe("none");
    await instruct(h.engine, "check-again"); await h.engine.settled();
    expect(recordsOf(h.engine, key).at(-1)!.runs.at(-1)!.codex).toMatchObject({ cleanup: "tracked_processes_stopped", reconciliation: "settled" });
    expect(page().mainCard, JSON.stringify(unsettled)).toBe("reply");
  }
}, 90_000);

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("runs the audit on a Cursor CLI model picked for it, with its parameters, and keeps to that for its next session (AC-PAGE-04)", async () => {
  await auditRun([lost()], {}, undefined, "cursor");
  const root = h.sandbox.root; const key = auditKey(audits()[0]!);
  const turns = () => readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { model: string; prompt: string });
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  const choice = { agentId: "cursor" as const, model: "composer-2.5", parameters: { fast: false } };
  expect(await h.engine.previewAuditAgain(choice)).toMatchObject({ ok: true, available: true, choice });
  expect((await post("/api/run-audit-again", { choice }, "cursor-pick")).body).toMatchObject({ ok: true, outcome: "session_started" });
  await h.engine.settled();
  const on = { agentId: "cursor", model: "composer-2.5", cursor: { launchSpec: "composer-2.5[fast=false]" } };
  const picked = recordsOf(h.engine, key)[1]!;
  expect(picked).toMatchObject({ ...on, startedAs: "run_again" });
  expect(audits()[0]!.runOn).toMatchObject({ ...choice, fromSession: picked.sessionId });
  expect(turns()).toMatchObject([{ prompt: expect.stringContaining("delivery-audit/SKILL.md") }]);
  // Its conversation gone, a new session with nothing picked is on the same.
  rmSync(picked.cursor!.transcript!);
  await instruct(h.engine, "check-again"); await h.engine.settled();
  expect(page()).toMatchObject({ mainCard: "run_again", runAgain: { available: true, runsOn: choice } });
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", audit: true }));
  await instruct(h.engine, "run-audit-again"); await h.engine.settled();
  expect(recordsOf(h.engine, key)[2]).toMatchObject(on);
  expect(turns()[1]!.model).toBe(turns()[0]!.model);
  expect(audits()[0]!.acceptedResult).toBeDefined();
}, 90_000);

it("launches on the pick though a later session of the audit never responded and its history can't be read (AC-PAGE-04, AC-AGAIN-01)", async () => {
  const silent = { actions: [{ rawEvent: { type: "result", subtype: "success", is_error: false, result: "Still looking." } }, { exit: 0 }] };
  await auditRun([lost(), silent, lost()]);
  const key = auditKey(audits()[0]!);
  await instruct(h.engine, "run-audit-again"); await h.engine.settled();
  const unread = transcriptOf(recordsOf(h.engine, key)[1]!); rmSync(unread); mkdirSync(unread);
  expect(page()).toMatchObject({ mainCard: "run_again", runAgain: { available: true } });
  const receipt = await instruct(h.engine, "run-audit-again", { agent_id: "claude_code", model: "sonnet", effort: "low", message: "The export is fixed." }); await h.engine.settled();
  expect(receipt, JSON.stringify(stop().checks)).toMatchObject({ state: "completed", effects: { session: "started" } });
  expect(h.claudeCalls()).toHaveLength(3);
  expect(modelOf(h.claudeCalls()[2]!.args)).toEqual({ model: "sonnet", effort: "low" });
  expect(h.claudeCalls()[2]!.prompt).toContain("The export is fixed.");
  expect(stop()).toMatchObject({ kind: "done_check", audit: { mainCard: "run_again", runAgain: { runsOn: { effort: "low" } } } });
});
