// A stand-in for the `agy` executable in Kiln's tests, not part of the main program. It answers
// the commands behind a reading (`--version`, `models`, `usage --json`, `-p /config`, `-p /skills`)
// and serves `agy acp` sessions over JSON-RPC in the shapes recorded from agy 1.5.32
// (test/fixtures/antigravity-acp/), doing real work in the worktree as its scenario says so the
// engine's checks run against real Git.
//
// KILN_AGY_STANDIN names a folder:
//   facts.json      what readings answer; every field optional:
//                   { version, models, signedOut, config, usage, skills: [{ name, path }], signIn: { email, authMethod },
//                     tier: { name, id }, acpNotSignedIn, refuseConfig: "<configId>", readsBack: { <configId>: "<value>" },
//                     resumeError: { code, message },
//                     noSandbox: "<reason>" (why the terminal sandbox can't run: `/config` logs it and `auto` mode is refused) }
//   scenario.json   { "sessions": [ { "turns": [ [ <action>, … ], … ] }, … ] }: each conversation that
//                   gets a prompt takes the next session, and each `session/prompt` in the process its next turn.
//                   A process whose scenario has no turn left ends the turn with no text.
//   runs.jsonl      every run: its arguments, folder, CMUX_ANTIGRAVITY_HOOKS_DISABLED, process-owner mark and whole environment
//   prompts.jsonl   every prompt: the conversation, whether it was resumed, the model, effort and mode in force, and the text
//   configs.jsonl   every session/set_config_option: the conversation, whether it was resumed, the setting and the value asked for
// A conversation opens on a model and effort no test picks, so a prompt on the picked ones proves Kiln set them.
// A plan read (an `acp` run with `--gemini-dir`) takes no session.
//
// Actions:
//   { "text": "Done." }                        the agent's message, sent in two pieces
//   { "thought": "…" }                         a thought
//   { "skill": "implement-from-requirements" } a read_file of that skill's file from the /skills list
//   { "read": "<path>" }                       a read_file of any path
//   { "run": "<command>", "bypass": true }     a run_command, run for real with sh in the session's folder
//   { "write": { "path", "content" } }         an edit_file; the file is written
//   { "close": true }                          Closed line on the prompt's phase doc
//   { "commit": "feat: x" } { "push": true }   run_commands for git add -A && git commit, and git push -u origin <branch>
//   { "openPullRequest": { "number": 7 } }     adds a pull request to the gh stand-in's state
//   { "subagent": "<prompt>", "output": "…" }  an invoke_subagent carrying that prompt, finished with that output
//   { "ask": { "question": "…", "options": ["a", "b"] } }   an ask_question left pending; the turn ends
//   { "permission": { "name": "run_command", "rawInput": { "CommandLine": "…" }, "locations": [], "waitForFile": "<path>" } }
//                                              a permission request; refused, the action fails and the turn ends. With
//                                              "waitForFile", the announced action asks only once that file exists.
//   { "blocked": { "name": "edit_file", "path": "<path>" } }   an action a hook denied: failed, with no request
//   { "update": { … } }                        any session/update, as given
//   { "request": { "method": "…", "params": {} } }   any other request from the program
//   { "daemon": "<command>" }                  starts a detached process that outlives the turn and the program
//   { "command": "<command>", "background": true, "asDaemon": true }
//                                              a run_command run as the program runs one, a direct child that leads its own
//                                              session on a terminal (macOS, with python3). The turn waits for it, unless
//                                              "background" (it stays in progress and completes when it exits) or "asDaemon"
//                                              (announced with IsDaemon, it outlives the turn and the program).
//   { "subagentCommand": "<command>" }         a command a subagent runs: the same kind of process, never announced
//   { "action": { "name": "manage_task", "rawInput": { "Action": "status" }, "open": true } }
//                                              any other action, completed at once unless "open"
//   { "error": { "code": -32603, "message": "…" } }   the prompt fails with this error
//   { "raw": "not json" }                      a line on stdout as given
//   { "stopReason": "max_tokens" }             the turn ends with this reason
//   { "waitForFile": "<path>" } { "sleepFor": 300 } { "touch": "<path>" } { "stderr": "text" } { "exit": 1 }
//   { "auditReport": { "gap": true } }         an audit's scripted work and report, as audit-report-fixture.mjs plays it
//   { "replay": "skill-read.jsonl" }           every message of a recorded turn, from test/fixtures/antigravity-acp/
//
// A `session/prompt` that arrives while a turn plays ends that turn `end_turn` once its running command has finished, and the
// prompt's own turn is the conversation's next. `session/cancel` fails every command still running and ends the turn `cancelled`.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const folder = process.env.KILN_AGY_STANDIN;
if (!folder) { process.stderr.write("KILN_AGY_STANDIN is not set.\n"); process.exit(2); }
const read = (name, fallback) => existsSync(join(folder, name)) ? JSON.parse(readFileSync(join(folder, name), "utf8")) : fallback;
const facts = read("facts.json", {});
appendFileSync(join(folder, "runs.jsonl"), `${JSON.stringify({ args, cwd: process.cwd(), hooks: process.env.CMUX_ANTIGRAVITY_HOOKS_DISABLED, owner: process.env.KILN_CODEX_PROCESS_OWNER, env: process.env })}\n`);
delete process.env.GIT_TRACE2_EVENT;

const say = text => process.stdout.write(`${text}\n`);
const command = (name, data) => JSON.stringify({ num_turns: 0, command: { name, data } });
const MODELS = "Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-medium\tGemini 4 Neon (Medium)\ngemini-4-hydrogen-high\tGemini 4 Hydrogen (High)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\n";
const USAGE = command("usage", { groups: [
  { name: "Gemini Models", description: "Models within this group: Gemini 4 Neon, Gemini 4 Hydrogen", buckets: [
    { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.9, reset_time: "2099-01-07T00:00:00Z" }, { id: "gemini-5h", window: "5h", remaining_fraction: 0.8, reset_time: "2099-01-01T05:00:00Z" }] },
  { name: "Claude and GPT models", description: "Models within this group: Claude Opus 5.5", buckets: [
    { id: "3p-weekly", window: "weekly", remaining_fraction: 1 }, { id: "3p-5h", window: "5h", remaining_fraction: 1 }] },
] });
const skills = facts.skills ?? [];

if (args[0] === "--version") { say(facts.version ?? "1.5.32"); process.exit(0); }
if (args[0] === "models") {
  if (facts.signedOut) { process.stderr.write("Please sign in to use Antigravity CLI.\n"); process.exit(1); }
  process.stdout.write(facts.models ?? MODELS); process.exit(0);
}
if (args[0] === "usage") {
  const usage = facts.usage ?? USAGE;
  say(typeof usage === "string" ? usage : command("usage", usage)); process.exit(0);
}
if (args[0] === "-p" && args[1] === "/config") {
  const log = args[args.indexOf("--log-file") + 1];
  const signIn = facts.signIn === null ? undefined : facts.signIn ?? { email: "sam@example.com", authMethod: "consumer" };
  const sandbox = facts.noSandbox ? `W1227 15:51:08.058556       1 store.go:34] Terminal sandbox unavailable: ${facts.noSandbox}\n` : "";
  if (log && (signIn || sandbox)) writeFileSync(log, `${sandbox}${signIn ? `I applyAuthResult: email=${signIn.email}, authMethod=${signIn.authMethod}\n` : ""}`);
  say(command("config", { config: facts.config ?? { useG1Credits: false, toolPermission: "request-review" } })); process.exit(0);
}
if (args[0] === "-p" && args[1] === "/skills") { say(command("skills", { skills })); process.exit(0); }
if (args[0] !== "acp") process.exit(3);

// ---- An ACP session ----
const planRead = args.includes("--gemini-dir");
const tier = facts.tier === null ? undefined : facts.tier ?? { name: "Google AI Ultra", id: "g1-ultra-lite-tier" };
const send = message => say(JSON.stringify({ jsonrpc: "2.0", ...message }));
const conversations = join(process.env.HOME ?? homedir(), ".gemini", "antigravity-cli", "conversations");
const state = { sessionId: undefined, resumed: false, config: { model: "gemini-3-stand-in-default", thought_level: "minimal", mode: "default" } };
const configOptions = () => Object.entries(state.config).map(([id, currentValue]) => ({ id, currentValue, options: [] }));
const update = one => send({ method: "session/update", params: { sessionId: state.sessionId, update: one } });
let callCount = 0;
const callId = () => `call_${process.pid}_${++callCount}`;
let requestCount = 0;
const waiting = new Map();
const request = (method, params) => new Promise(resolve => { const id = String(++requestCount); waiting.set(id, resolve); send({ id, method, params }); });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The session this conversation plays: taken once, at its first prompt, and kept across resumes. */
function sessionScript(prompt) {
  const taken = read("taken.json", {});
  if (taken[state.sessionId] === undefined) {
    taken[state.sessionId] = { index: Object.keys(taken).length, turn: 0 };
    writeFileSync(join(folder, "taken.json"), JSON.stringify(taken));
  }
  const mine = taken[state.sessionId];
  const turn = read("scenario.json", { sessions: [] }).sessions[mine.index]?.turns?.[mine.turn] ?? [];
  mine.turn++;
  // The phase doc the conversation's first prompt named: a follow-up doesn't name it again.
  mine.phaseDoc ??= phaseDocIn(prompt);
  writeFileSync(join(folder, "taken.json"), JSON.stringify(taken));
  return { turn, phaseDoc: mine.phaseDoc };
}
const phaseDocIn = prompt => /implement `([^`]+)`/.exec(prompt)?.[1] ?? /Carry on with `([^`]+)`/.exec(prompt)?.[1];

function tool(name, rawInput, extra = {}) {
  const toolCallId = extra.toolCallId ?? callId();
  const call = { toolCallId, name, kind: extra.kind ?? "other", title: extra.title ?? name, ...(extra.locations ? { locations: extra.locations } : {}), rawInput };
  update({ sessionUpdate: "tool_call", ...call, status: "in_progress" });
  return call;
}
const finish = (call, status, rawOutput, text) => update({ sessionUpdate: "tool_call_update", ...call, status, rawOutput, content: [{ type: "content", content: { type: "text", text: text ?? (typeof rawOutput === "string" ? rawOutput : rawOutput?.output ?? "") } }] });

function runCommand(commandLine, extra = {}) {
  const call = tool("run_command", { ...(extra.bypass ? { BypassSandbox: true } : {}), CommandLine: commandLine, WaitMsBeforeAsync: 5000, toolSummary: extra.summary ?? "Run a command", ...(extra.input ?? {}) }, { kind: "execute", title: commandLine, ...(extra.toolCallId ? { toolCallId: extra.toolCallId } : {}) });
  const result = spawnSync("sh", ["-c", commandLine], { cwd: process.cwd(), encoding: "utf8", env: process.env });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.replace(/\n/g, "\r\n");
  const code = result.status ?? 1;
  finish(call, "completed", extra.noExitCode ? { output: `Command exited.\n\nCommand output:\n${output}` } : { output: output ? `Command exited with code ${code}.\n\nCommand output:\n${output}` : `Command exited with code ${code}.\n\nNo output.`, exit_code: code });
  return code;
}

/** The commands started with `command` or `subagentCommand` and still running. */
const running = new Set();
const ptyCommand = fileURLToPath(new URL("./pty-command.py", import.meta.url));
function startCommand(commandLine, { announce = true, asDaemon: daemon = false } = {}) {
  const call = announce ? tool("run_command", { CommandLine: commandLine, ...(daemon ? { IsDaemon: true } : {}), WaitMsBeforeAsync: 5000, toolSummary: "Run a command" }, { kind: "execute", title: commandLine }) : undefined;
  const child = spawn("python3", [ptyCommand, commandLine], { cwd: process.cwd(), env: process.env, stdio: daemon ? "ignore" : ["ignore", "pipe", "pipe"] });
  const entry = { child, call, cancelled: false };
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream?.setEncoding("utf8").on("data", text => { output += text; });
  running.add(entry);
  if (daemon) { appendFileSync(join(folder, "daemons.jsonl"), `${JSON.stringify({ pid: child.pid })}\n`); child.unref(); }
  entry.ended = new Promise(resolve => child.on("close", code => {
    running.delete(entry);
    if (call && entry.cancelled) finish(call, "failed", "the command was cancelled");
    else if (call) finish(call, "completed", { output: output ? `Command exited with code ${code ?? 1}.\n\nCommand output:\n${output.replace(/\n/g, "\r\n")}` : `Command exited with code ${code ?? 1}.\n\nNo output.`, exit_code: code ?? 1 });
    resolve();
  }));
  return entry;
}
/** Cancelling ends everything the session has running: each command fails, and the turn ends `cancelled`. */
function cancelCommands() {
  for (const entry of running) { entry.cancelled = true; try { process.kill(-entry.child.pid, "SIGKILL"); } catch { /* It has already exited. */ } }
}

async function play({ turn: actions, phaseDoc }, prompt) {
  const branch = () => execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: process.cwd(), encoding: "utf8" }).trim();
  for (const action of actions) {
    if (cancelled) return "cancelled";
    // A later prompt ends this turn, as a finished turn ends.
    if (queuedPrompts > 0) return "end_turn";
    if (action.text !== undefined) {
      const messageId = `step-${callCount + 1}-${Math.random().toString(36).slice(2, 6)}`, half = Math.ceil(action.text.length / 2);
      for (const text of [action.text.slice(0, half), action.text.slice(half)]) if (text) update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text }, messageId });
    } else if (action.thought !== undefined) update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: action.thought }, messageId: `thought-${callCount}` });
    else if (action.skill) {
      const path = skills.find(skill => skill.name === action.skill)?.path ?? action.skill;
      finish(tool("read_file", { Path: path }, { kind: "read", title: "File SKILL.md", locations: [{ path }] }), "completed", "Showing lines 1-1 of 1\n1: skill");
    } else if (action.read) finish(tool("read_file", { Path: action.read }, { kind: "read", title: `File ${action.read}`, locations: [{ path: action.read }] }), "completed", "Showing lines 1-1 of 1\n1: text");
    else if (action.run !== undefined) runCommand(action.run, action);
    else if (action.write) {
      const path = isAbsolute(action.write.path) ? action.write.path : join(process.cwd(), action.write.path);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, action.write.content);
      finish(tool("edit_file", { Path: path, Replacement: action.write.content, Target: "" }, { kind: "edit", title: `File ${action.write.path}`, locations: [{ path }] }), "completed", {}, "");
    } else if (action.close) {
      const path = join(process.cwd(), phaseDoc);
      const lines = readFileSync(path, "utf8").split("\n");
      lines.splice(1, 0, "", "**Closed:** 2026-10-17");
      writeFileSync(path, lines.join("\n"));
      finish(tool("edit_file", { Path: path, Replacement: "**Closed:** 2026-10-17", Target: "" }, { kind: "edit", title: "File phase doc", locations: [{ path }] }), "completed", {}, "");
    } else if (action.commit) runCommand(`git add -A && git commit -q -m ${JSON.stringify(action.commit)}`, { bypass: true, summary: "Commit the work" });
    else if (action.push) runCommand(`git push -q -u origin ${branch()}`, { bypass: true, summary: "Push the branch" });
    else if (action.openPullRequest) {
      const statePath = process.env.KILN_STANDIN_GH_STATE;
      const gh = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { pulls: [] };
      const base = /into `([^`]+)`/.exec(prompt)?.[1] ?? action.openPullRequest.base ?? "develop";
      gh.pulls.push({ repo: "acme/acme-shop", number: action.openPullRequest.number, title: action.openPullRequest.title ?? "Customer returns", url: `https://github.com/acme/acme-shop/pull/${action.openPullRequest.number}`, isDraft: action.openPullRequest.isDraft ?? false, isCrossRepository: false, headRefName: branch(), baseRefName: base, additions: 120, deletions: 4, commits: [{ oid: "a" }, { oid: "b" }] });
      writeFileSync(statePath, JSON.stringify(gh));
      runCommand(`echo ${gh.pulls.at(-1).url}`, { bypass: true, summary: "Open the pull request" });
    } else if (action.subagent !== undefined) finish(tool("invoke_subagent", { Prompt: action.subagent, AgentName: "reviewer" }, { kind: "other", title: "Subagent reviewer" }), "completed", action.output ?? "Subagent finished.");
    else if (action.ask) {
      const call = tool("ask_question", { questions: [{ question: action.ask.question, options: action.ask.options ?? [], is_multi_select: false }] }, { kind: "other", title: "Question" });
      update({ sessionUpdate: "tool_call_update", ...call, status: "pending" });
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: `${action.ask.question}\n${(action.ask.options ?? []).map((option, i) => `${i + 1}. ${option}`).join("\n")}` }, messageId: `question-${callCount}` });
      return "end_turn";
    } else if (action.permission) {
      const one = action.permission;
      const call = { toolCallId: callId(), name: one.name, kind: one.name === "run_command" ? "execute" : "edit", title: one.rawInput?.CommandLine ?? `File ${one.locations?.[0]?.path ?? ""}`, ...(one.locations ? { locations: one.locations } : {}), rawInput: one.rawInput ?? {} };
      update({ sessionUpdate: "tool_call", ...call, status: "in_progress" });
      // The action is under way until the file exists: a later prompt doesn't end the turn before it asks.
      if (one.waitForFile) while (!existsSync(one.waitForFile)) { if (!existsSync(folder)) process.exit(0); await sleep(25); }
      const reply = await request("session/request_permission", { sessionId: state.sessionId, toolCall: { ...call, status: "pending" }, options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }, { optionId: "deny", name: "Deny", kind: "reject_once" }] });
      appendFileSync(join(folder, "permissions.jsonl"), `${JSON.stringify({ toolCall: call, reply })}\n`);
      if (reply?.result?.outcome?.optionId !== "allow") {
        finish(call, "failed", `permission check failed: user denied permission to run command: ${call.title}`);
        // Antigravity ends its turn when a request is refused.
        return "end_turn";
      }
      finish(call, "completed", one.name === "run_command" ? { output: "Command exited with code 0.\n\nNo output.", exit_code: 0 } : {});
    } else if (action.blocked) {
      const path = action.blocked.path;
      finish(tool(action.blocked.name, { Path: path }, { kind: "edit", title: `File ${path}`, locations: [{ path }] }), "failed", "permission check failed: denied by a hook");
    } else if (action.update) update(action.update);
    else if (action.request) appendFileSync(join(folder, "requests.jsonl"), `${JSON.stringify({ method: action.request.method, reply: await Promise.race([request(action.request.method, action.request.params ?? {}), sleep(5000)]) })}\n`);
    else if (action.daemon) {
      const child = spawn("sh", ["-c", action.daemon], { cwd: process.cwd(), env: process.env, detached: true, stdio: "ignore" });
      appendFileSync(join(folder, "daemons.jsonl"), `${JSON.stringify({ pid: child.pid })}\n`);
      child.unref();
      const call = tool("run_command", { CommandLine: action.daemon, IsDaemon: true, WaitMsBeforeAsync: 500, toolSummary: "Start a server" }, { kind: "execute", title: action.daemon });
      update({ sessionUpdate: "tool_call_update", ...call, status: "in_progress" });
    } else if (action.command !== undefined) {
      const entry = startCommand(action.command, action);
      if (!action.background && !action.asDaemon) await entry.ended;
    } else if (action.subagentCommand !== undefined) startCommand(action.subagentCommand, { announce: false });
    else if (action.action) {
      const call = tool(action.action.name, action.action.rawInput ?? {}, { kind: action.action.kind ?? "other", title: `Run ${action.action.name}` });
      if (!action.action.open) finish(call, "completed", action.action.output ?? "");
    } else if (action.error) return { error: action.error };
    else if (action.raw !== undefined) say(action.raw);
    else if (action.stopReason) return action.stopReason;
    else if (action.waitForFile) { while (!existsSync(action.waitForFile)) { if (!existsSync(folder)) process.exit(0); if (cancelled) return "cancelled"; if (queuedPrompts > 0) return "end_turn"; await sleep(25); } }
    else if (action.sleepFor) await sleep(action.sleepFor);
    else if (action.touch) writeFileSync(action.touch, "");
    else if (action.stderr) process.stderr.write(`${action.stderr}\n`);
    else if (action.exit !== undefined) process.stdout.write("", () => process.exit(action.exit));
    else if (action.auditReport) {
      // The audit's scripted work (audit-report-fixture.mjs), shown as Antigravity's own actions.
      const { auditReportFixture } = await import("./audit-report-fixture.mjs");
      const open = new Map();
      const toolCall = (name, input) => {
        const path = name === "Skill" ? skills.find(skill => skill.name === input.skill)?.path ?? input.skill : input.file_path;
        const call = name === "Bash" ? tool("run_command", { BypassSandbox: true, CommandLine: input.command, WaitMsBeforeAsync: 5000, toolSummary: "Run a command" }, { kind: "execute", title: input.command })
          : tool(name === "Skill" ? "read_file" : "edit_file", { Path: path }, { kind: name === "Skill" ? "read" : "edit", title: `File ${path}`, locations: [{ path }] });
        open.set(call.toolCallId, { call, name });
        return call.toolCallId;
      };
      const toolResult = (id, output, failed) => {
        const { call, name } = open.get(id);
        if (name === "Bash") finish(call, "completed", { output: `Command exited with code ${failed ? 1 : 0}.\n\nCommand output:\n${String(output).replace(/\n/g, "\r\n")}`, exit_code: failed ? 1 : 0 });
        else finish(call, "completed", name === "Skill" ? "Showing lines 1-1 of 1\n1: skill" : {}, name === "Skill" ? undefined : "");
      };
      await auditReportFixture({ prompt, toolCall, toolResult, behavior: action.auditReport });
    }
    else if (action.replay) {
      const recorded = readFileSync(fileURLToPath(new URL(`../fixtures/antigravity-acp/${action.replay}`, import.meta.url)), "utf8").split("\n").filter(Boolean).map(line => JSON.parse(line));
      for (const message of recorded) {
        if (message.method === "session/request_permission") { appendFileSync(join(folder, "permissions.jsonl"), `${JSON.stringify({ toolCall: message.params.toolCall, reply: await request(message.method, { ...message.params, sessionId: state.sessionId }) })}\n`); continue; }
        if (message.method === "session/update") send({ method: message.method, params: { ...message.params, sessionId: state.sessionId } });
      }
    }
  }
  return cancelled ? "cancelled" : "end_turn";
}

let work = Promise.resolve();
let cancelled = false;
/** Prompts received whose turn hasn't started: one of them ends the turn that is playing. */
let queuedPrompts = 0;
createInterface({ input: process.stdin }).on("line", line => {
  const message = JSON.parse(line);
  if (message.method === undefined) { waiting.get(String(message.id))?.(message); waiting.delete(String(message.id)); return; }
  if (message.method === "session/cancel") { cancelled = true; cancelCommands(); return; }
  if (message.method === "session/prompt") queuedPrompts++;
  work = work.then(async () => {
    const { id, method, params } = message;
    if (method === "initialize") send({ id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: { resume: {}, close: {} } }, agentInfo: { name: "Antigravity ACP Server", version: facts.version ?? "1.5.32" }, authMethods: [] } });
    else if (method === "session/new" || method === "session/resume") {
      if (facts.acpNotSignedIn) { send({ id, error: { code: -32000, message: "Authentication required" } }); return; }
      if (method === "session/resume") {
        if (facts.resumeError) { send({ id, error: facts.resumeError }); return; }
        if (!existsSync(join(conversations, `${params.sessionId}.db`))) { send({ id, error: { code: -32603, message: "Internal error: use session/load to open this conversation" } }); return; }
        state.sessionId = params.sessionId; state.resumed = true;
      } else state.sessionId = planRead ? "plan-read" : randomUUID();
      send({ id, result: { sessionId: state.sessionId, models: { availableModels: [], currentModelId: state.config.model }, modes: { currentModeId: "default", availableModes: [] }, configOptions: configOptions(), ...(tier ? { _meta: { antigravity: { tier } } } : {}) } });
    } else if (method === "session/set_config_option") {
      appendFileSync(join(folder, "configs.jsonl"), `${JSON.stringify({ conversation: state.sessionId, resumed: state.resumed, configId: params.configId, value: params.value })}\n`);
      if (facts.noSandbox && params.configId === "mode" && params.value === "auto") { send({ id, error: { code: -32602, message: "Auto mode is not available: it needs the OS terminal sandbox and may not be rolled out to you yet" } }); return; }
      if (facts.refuseConfig === params.configId) { send({ id, error: { code: -32602, message: params.configId === "model" ? `Unknown model ID: ${params.value}` : `Unknown value for ${params.configId}: ${params.value}` } }); return; }
      state.config[params.configId] = facts.readsBack?.[params.configId] ?? params.value;
      send({ id, result: { configOptions: configOptions() } });
      if (params.configId === "mode") update({ sessionUpdate: "current_mode_update", currentModeId: state.config.mode });
    } else if (method === "session/prompt") {
      queuedPrompts--;
      const text = params.prompt.map(part => part.text ?? "").join("");
      // The conversation is saved once it has a prompt.
      mkdirSync(conversations, { recursive: true });
      writeFileSync(join(conversations, `${state.sessionId}.db`), "");
      appendFileSync(join(folder, "prompts.jsonl"), `${JSON.stringify({ conversation: state.sessionId, resumed: state.resumed, ...state.config, cwd: process.cwd(), args, text })}\n`);
      const end = await play(sessionScript(text), text);
      if (end && typeof end === "object") send({ id, error: end.error });
      else send({ id, result: { stopReason: cancelled ? "cancelled" : end, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } } });
    } else send({ id, error: { code: -32601, message: "Method not found" } });
  });
});
// The program exits about a second after its input closes; the stand-in doesn't wait that long.
process.stdin.on("end", () => { void work.then(() => process.stdout.write("", () => process.exit(0))); });
