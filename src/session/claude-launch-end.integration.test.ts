// A Claude Code launch that never gets its work (Kiln Run It Again AC-RETRY-04): it is saved as
// ended with what Kiln found, leaves no process, and Kiln knows whether its prompt was taken.

import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { endedBeforeItBegan } from "../engine/launch-again.js";
import { readSessionRecord, SCHEMA_VERSION, type SessionRecord } from "../state/records.js";
import { expectEndedWhenItFailed, failingLaunches, IDENTITY_FAILURE, processRunning, scriptedAgent, type IdentityOutcome } from "../test-support/launch-failures.js";
import { reconcileClaudeHandoff } from "./claude-handoff.js";
import { runPlanRead } from "../requirements/plan-read.js";
import { runSessionProcess, sessionFiles } from "./claude-session.js";
import { LAUNCH_STOPPED_FIRST } from "./launch-end.js";

const folders: string[] = [];
afterEach(() => Promise.all(folders.splice(0).map(folder => rm(folder, { recursive: true, force: true, maxRetries: 5 }))));

/** Writes its first line of input to `received`, then does `then`. `row` appends a record to the saved conversation. */
const agent = (folder: string, then: string) => scriptedAgent(folder, "claude", `
import { appendFileSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
const id = process.argv[process.argv.indexOf("--session-id") + 1];
const row = record => { mkdirSync(${JSON.stringify(join(folder, "config", "projects", "work"))}, { recursive: true }); appendFileSync(${JSON.stringify(join(folder, "config", "projects", "work"))} + "/" + id + ".jsonl", typeof record === "string" ? record : JSON.stringify({ sessionId: id, ...record }) + "\\n", { mode: 0o600 }); };
const emit = event => process.stdout.write(JSON.stringify({ session_id: id, ...event }) + "\\n");
let text = "";
process.stdin.on("data", chunk => { text += chunk; if (!text.includes("\\n")) return; appendFileSync(${JSON.stringify(join(folder, "received"))}, text); const prompt = JSON.parse(text).message.content; text = ""; ${then} });
`);

const newSession = () => ({ schemaVersion: SCHEMA_VERSION, sessionId: "s-1", kind: "phase", phaseId: "1", agentId: "claude_code", model: "opus", runs: [], steps: [], sleeps: [] }) as unknown as SessionRecord;

async function launch(then: string, options: { identity?: IdentityOutcome[]; cause?: "launch" | "resume"; before?: string } = {}) {
  const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
  mkdirSync(join(folder, "config", "projects", "work"), { recursive: true, mode: 0o700 });
  const transcript = join(folder, "config", "projects", "work", "s-1.jsonl");
  if (options.before) writeFileSync(transcript, options.before, { mode: 0o600 });
  const launches = failingLaunches(options.identity ?? []);
  const record = newSession();
  const run = await runSessionProcess({ claude: agent(folder, then), args: ["--session-id", "s-1"], cwd: folder, env: { ...process.env, CLAUDE_CONFIG_DIR: join(folder, "config") }, prompt: "Build it.", cause: options.cause ?? "launch", stateDirectory: join(folder, "state"), record, launchControls: launches.controls,
    control: { operationId: "op-1", attemptId: "try-1" }, series: { seriesId: "try-1", launchTry: 1 } } as unknown as Parameters<typeof runSessionProcess>[0]);
  const saved = readSessionRecord(join(folder, "state"), "1", "s-1")!;
  expect(saved.runs).toHaveLength(1);
  expect(saved.runs[0]!.endedAt).toBeDefined();
  expect(launches.pids.every(pid => !processRunning(pid))).toBe(true);
  return { run, launches, saved: saved.runs[0]!, record, folder, transcript, received: existsSync(join(folder, "received")) ? readFileSync(join(folder, "received"), "utf8") : undefined };
}

describe.skipIf(process.platform === "win32")("a launch that fails before its prompt is sent", () => {
  it("is ended and saved with the reason, and sends nothing, when its process can't be identified", async () => {
    const { saved, received, launches } = await launch("", { identity: ["fails"] });
    expectEndedWhenItFailed(saved, launches);
    expect(saved).toMatchObject({ handoff: "not_started", launchTry: 1, seriesId: "try-1", launchError: expect.stringContaining(IDENTITY_FAILURE) });
    expect(saved.control?.submitted).toBeUndefined();
    expect(received).toBeUndefined();
  });
  it("is ended and saved with the reason when the computer can't start its process", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
    const claude = join(folder, "claude"); writeFileSync(claude, "#!/no/such/interpreter\n", { mode: 0o755 });
    const record = newSession();
    await runSessionProcess({ claude, args: ["--session-id", "s-1"], cwd: folder, env: process.env, prompt: "Build it.", cause: "launch", stateDirectory: join(folder, "state"), record });
    const { runs } = readSessionRecord(join(folder, "state"), "1", "s-1")!;
    expect(runs).toMatchObject([{ handoff: "not_started", endedAt: expect.any(String), spawnError: { code: "ENOENT" }, launchError: expect.stringContaining("ENOENT") }]);
    expect(endedBeforeItBegan(runs[0]!)).toBe(true);
  });
  it("is ended and saved with that reason, and sent no prompt, when it is stopped before its prompt though it goes on running", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
    const received = join(folder, "received");
    const claude = scriptedAgent(folder, "claude", `import { appendFileSync } from "node:fs"; process.stdin.on("data", chunk => appendFileSync(${JSON.stringify(received)}, chunk)); setTimeout(() => {}, 5000);`);
    const launches = failingLaunches([]); const record = newSession();
    await runSessionProcess({ claude, args: ["--session-id", "s-1"], cwd: folder, env: process.env, prompt: "Build it.", cause: "launch", stateDirectory: join(folder, "state"), record, launchControls: launches.controls, onSpawned: control => control.interrupt() });
    expect(readSessionRecord(join(folder, "state"), "1", "s-1")!.runs).toMatchObject([{ endedAt: expect.any(String), handoff: "not_started", signal: "SIGTERM", launchError: LAUNCH_STOPPED_FIRST }]);
    expect(existsSync(received) ? readFileSync(received, "utf8") : "").not.toContain("Build it.");
    expect(launches.pids.map(processRunning)).toEqual([false]);
  });
  it("is ended outright when it ignores being asked to end", async () => {
    // The identity read fails only once the process ignores SIGTERM, so the end has to be the forced one.
    const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
    const claude = scriptedAgent(folder, "claude", `import { writeFileSync } from "node:fs"; process.on("SIGTERM", () => {}); process.stdin.resume(); setInterval(() => {}, 1000); writeFileSync(${JSON.stringify(join(folder, "ready"))}, "");`);
    const launches = failingLaunches(["fails"]);
    const readIdentity = launches.controls.readIdentity;
    launches.controls.readIdentity = async (pid, options) => { while (!existsSync(join(folder, "ready"))) await new Promise(resolve => setTimeout(resolve, 20)); return readIdentity(pid, options); };
    const record = newSession();
    const run = await runSessionProcess({ claude, args: ["--session-id", "s-1"], cwd: folder, env: process.env, prompt: "Build it.", cause: "launch", stateDirectory: join(folder, "state"), record, launchControls: launches.controls });
    expect(run).toMatchObject({ signal: "SIGKILL", handoff: "not_started" });
    expect(run.cleanupUnresolved).toBeUndefined();
    expect(processRunning(launches.pids[0]!)).toBe(false);
  });
  it("is not made again while something it started is still running, and is settled once that has gone", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
    // Exits as its input closes and leaves a process of its own behind, which no signal from Kiln reaches, as one stuck in the kernel.
    const claude = scriptedAgent(folder, "claude", `import { spawn } from "node:child_process"; import { writeFileSync } from "node:fs"; spawn("sleep", ["60"], { stdio: "ignore" }).unref(); process.stdin.resume(); writeFileSync(${JSON.stringify(join(folder, "ready"))}, "");`);
    const launches = failingLaunches(["fails"]);
    const readIdentity = launches.controls.readIdentity;
    launches.controls.readIdentity = async (pid, options) => { while (!existsSync(join(folder, "ready"))) await new Promise(resolve => setTimeout(resolve, 20)); return readIdentity(pid, options); };
    const kill = process.kill.bind(process);
    const signals = vi.spyOn(process, "kill").mockImplementation((pid, signal) => signal === 0 ? kill(pid, 0) : true);
    const record = newSession();
    try {
      const run = await runSessionProcess({ claude, args: ["--session-id", "s-1"], cwd: folder, env: process.env, prompt: "Build it.", cause: "launch", stateDirectory: join(folder, "state"), record, launchControls: { ...launches.controls, cleanupMs: 300 } });
      expect(run).toMatchObject({ exitCode: 0, handoff: "not_started", cleanupUnresolved: expect.stringContaining("left processes running") });
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(run.cleanupUnresolved).toBeDefined();
      expect(endedBeforeItBegan(run)).toBe(false);
    } finally { signals.mockRestore(); kill(-launches.pids[0]!, "SIGKILL"); }
    await vi.waitFor(() => expect(readSessionRecord(join(folder, "state"), "1", "s-1")!.runs[0]!.cleanupUnresolved).toBeUndefined(), 3_000);
    expect(endedBeforeItBegan(record.runs[0]!)).toBe(true);
  });
  it("is saved as ended when what it wrote can't be saved", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
    const record = newSession(); const stateDirectory = join(folder, "state");
    const files = sessionFiles(stateDirectory, record);
    mkdirSync(files.directory, { recursive: true }); writeFileSync(files.events, "", { mode: 0o400 });
    await expect(runSessionProcess({ claude: agent(folder, `emit({ type: "system", subtype: "status" });`), args: ["--session-id", "s-1"], cwd: folder, env: process.env, prompt: "Build it.", cause: "launch", stateDirectory, record, launchControls: failingLaunches([]).controls })).rejects.toThrow(/EACCES/);
    expect(readSessionRecord(stateDirectory, "1", "s-1")!.runs).toMatchObject([{ endedAt: expect.any(String), handoff: "send_intent", launchError: expect.stringContaining("EACCES") }]);
  });
  it("is not sent its prompt once it has exited", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
    const claude = scriptedAgent(folder, "claude", `process.stderr.write("settings could not be read\\n"); process.exitCode = 3;`);
    const record = newSession();
    const run = await runSessionProcess({ claude, args: ["--session-id", "s-1"], cwd: folder, env: process.env, prompt: "Build it.", cause: "launch", stateDirectory: join(folder, "state"), record, launchControls: failingLaunches(["after_exit"]).controls });
    expect(run).toMatchObject({ exitCode: 3, handoff: "not_started", launchError: "Claude Code ended before Kiln sent it anything." });
    expect(readFileSync(sessionFiles(join(folder, "state"), record).stderr, "utf8")).toContain("settings could not be read");
  });
});

it.skipIf(process.platform === "win32")("a requirements plan read whose launch fails says what Kiln found", async () => {
  const folder = mkdtempSync(join(tmpdir(), "kiln-launch-end-")); folders.push(folder);
  const read = await runPlanRead({ agentId: "claude_code", choice: { model: "opus", modelName: "Opus" }, claude: agent(folder, ""), env: process.env, root: join(folder, "state"), skillPath: join(folder, "SKILL.md"), methodFolder: folder,
    signal: new AbortController().signal, launchControls: failingLaunches(["fails"]).controls });
  expect(read).toMatchObject({ ok: false, reason: expect.stringMatching(new RegExp(`couldn't start: .*${IDENTITY_FAILURE}`)) });
});

describe.skipIf(process.platform === "win32")("a run that ends without saying whether it had its prompt", () => {
  it("is cleared when the saved conversation is as it was before", async () => {
    const fresh = await launch("process.exit(1);");
    expect(fresh.received).toContain("Build it.");
    expect(fresh.saved).toMatchObject({ handoff: "unconfirmed_cleared", priorTranscript: { exists: false }, control: { submitted: true } });
    const reopened = await launch("process.exit(1);", { cause: "resume", before: `{"type":"user","sessionId":"s-1","message":{"content":"Earlier."}}\n` });
    expect(reopened.saved).toMatchObject({ handoff: "unconfirmed_cleared", priorTranscript: { exists: true, path: reopened.transcript } });
    expect(reopened.saved.launchRefusal).toBeUndefined();
  });
  it("had its prompt when the saved conversation holds it", async () => {
    const { saved } = await launch(`row({ type: "user", message: { content: prompt } }); process.exit(1);`);
    expect(saved.handoff).toBe("confirmed");
  });
  it("stays unsettled while its history can't settle it, until a later check can", async () => {
    const { saved, record, folder, transcript } = await launch(`row("{ broken\\n"); process.exit(1);`);
    expect(saved).toMatchObject({ handoff: "send_intent", deliveryUnresolved: expect.stringContaining("a line Kiln can't read") });
    writeFileSync(transcript, ""); appendFileSync(transcript, `${JSON.stringify({ type: "assistant", sessionId: "s-1", message: { content: [] } })}\n`);
    expect(await reconcileClaudeHandoff(join(folder, "state"), record, 0, join(folder, "config"))).toBeUndefined();
    expect(record.runs[0]).toMatchObject({ handoff: "confirmed" });
    expect(record.runs[0]!.deliveryUnresolved).toBeUndefined();
  });
  it("stays unsettled while a process it started is still running", async () => {
    const { saved } = await launch(`spawn(process.execPath, ["-e", "setTimeout(() => {}, 800)"], { stdio: "ignore" }); setTimeout(() => process.exit(1), 100);`);
    expect(saved).toMatchObject({ handoff: "send_intent", deliveryUnresolved: expect.stringContaining("has left processes running") });
  });
  it("is Claude Code's refusal when it won't reopen the conversation", async () => {
    const { saved } = await launch(`emit({ type: "result", subtype: "error_during_execution", is_error: true, num_turns: 0, errors: ["No conversation found with session ID: s-1"] }); process.stderr.write("No conversation found with session ID: s-1\\n"); process.exitCode = 1; process.stdin.destroy();`, { cause: "resume" });
    expect(saved).toMatchObject({ handoff: "unconfirmed_cleared", launchRefusal: { kind: "reopen", message: "No conversation found with session ID: s-1" } });
  });
});
