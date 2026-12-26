// A stand-in for the `claude` executable in Kiln's tests, not part of the main program. It
// reads the launch prompt from stdin the way Claude Code does with --input-format stream-json,
// writes stream-json events, and does real work in the worktree (Closed lines, commits, pushes,
// splits, pull requests) as its scenario says, so the engine's checks run against real Git.
//
// KILN_STANDIN_SCENARIO names a JSON file: { "sessions": [ { "actions": [ … ] }, … ] }; each
// launch takes the next session. Audit launches take `auditSessions` and build preflight launches
// `preflightSessions` in the same way, and a requirements plan read `planSessions`, each with its own count.
// With "phaseSessions": { "1": [ … ], "2": [ … ] }, a phase session takes the next of its own phase's, so
// phases running at once don't depend on which launches first. Every launch is logged, with its arguments and prompt, to
// <scenario>.calls.jsonl, with its PATH. Actions:
//   { "skill": "enso-method:implement-from-requirements" }   a top-level Skill call
//   { "text": "Building phase 1." }                           an assistant text block
//   { "partial": "Buil" }                                     a partial-message delta (stream_event)
//   { "close": true }                                         Closed line on the prompt's phase doc
//   { "write": { "path": "src/a.txt", "content": "…" } }      a file in the worktree, relative to it; an absolute path is used as is
//   { "stage": "src/a.txt" }                                  a Bash call running git add on that path, without committing
//   { "commit": "feat: x" }                                   a Bash call running git add -A and git commit
//   { "push": true }                                          a Bash call running git push -u origin <branch>
//   { "split": [ { "id": "2a", "slug": "first", "title": "First" }, … ] }   splits the launched phase
//   { "openPullRequest": { "number": 7, "isDraft": false } }  adds a pull request to the gh stand-in's state; with
//                                                             "repository": "<name>", in that repository, its
//                                                             owner/name and base read from the prompt's list
//   { "addRepository": "<name>" }                             a Bash call running `kiln add-repository <name>`; its exit
//                                                             status and output go to <scenario>.add-repository.jsonl
// write, stage, commit and push take "repository": "<name>": they run in that repository's worktree,
// the folder of that name in the session's folder (a workspace), or else beside it.
//   { "bash": "<command>" }                                   a Bash call running the command with sh in the session's folder
//   { "powershell": "<command>" }                             a PowerShell tool call, run nowhere
//   { "stderr": "text" }                                      a line on stderr
//   { "waitForFile": "<path>" }                               blocks until the file exists
//   { "result": "final message" }                             the result event; then waits for stdin to close
//   { "exit": 0 }                                             the exit code (default 0)
//   { "work": "<command>" }                                   a foreground Bash call that runs until interrupted;
//                                                             with "ctrlCFile": "<path>", that file appearing is a Ctrl+C
//   { "touch": "<path>" }                                     creates the file, so a test knows the session got here
//   { "sleepFor": 300 }                                       waits that many milliseconds
//   { "replay": "proof-gate-1/<recording>.jsonl" }            every event a real session wrote, from test/fixtures/, but its init
//   { "refuse": { "rateLimitType": "five_hour", "resetsAt": <Unix seconds> } }
//                                                             a request refused by a usage limit, as the Agent SDK types it:
//                                                             the rejected rate_limit_event, the synthetic assistant message
//                                                             with error "rate_limit", and an error result; a null field is left out
//   { "killSelf": "SIGKILL" }                                 flushes its output, then ends on that signal, as a lost process does
//   { "lingeringChild": 3000 }                                 leaves a silent child in its process group for that many
//                                                             milliseconds after it exits, so the attempt has not settled
// { "liveMessages": <n>, "malformedUuids": true } answers live inputs with user_message_uuids as one string, not a list.
// A session may also say { "noInit": true }: a resume whose transcript is gone, as proof gate 1
// recorded it (no init, one error result, the same line on stderr, exit 1), and
// { "ignoreInterrupt": true }: the interrupt request and SIGINT are ignored, so only a forced
// end stops it, and { "noTranscript": true }: no transcript is kept, as with Claude Code's
// CLAUDE_CODE_SKIP_PROMPT_HISTORY.
//
// Like Claude Code, a session keeps its transcript in <CLAUDE_CONFIG_DIR>/projects/<folder>/<id>.jsonl:
// each tool call an assistant record and its result a user record, with timestamp, cwd and
// sessionId. A resumed session appends to the file it already has. Replayed events aren't added.
//
// The interrupt control request on stdin, or SIGINT, ends the turn the way proof gate 1 recorded
// it: the running tool's result "The user doesn't want to proceed with this tool use", the text
// "[Request interrupted by user for tool use]", a result with subtype error_during_execution,
// and exit code 1 for the request, 0 for SIGINT.

import { Buffer } from "node:buffer";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
// Billing contract qualification is passive and never consumes a scenario.
if (args[0] === "--version") { while (process.env.KILN_STANDIN_VERSION_WAIT && !existsSync(process.env.KILN_STANDIN_VERSION_WAIT)) await new Promise(resolve => setTimeout(resolve, 25)); if (process.env.KILN_STANDIN_VERSION_FAILS) { process.stderr.write("version unavailable\n"); process.exit(1); } process.stdout.write(`${process.env.KILN_STANDIN_VERSION ?? "2.1.332 (Claude Code)"}\n`); process.exit(0); }
const scenarioPath = process.env.KILN_STANDIN_SCENARIO;
// A waiting stand-in gives up once the test's sandbox is gone, or once the Kiln that launched
// it is: a test run killed before its cleanup leaves the sandbox behind, and would otherwise
// leave the stand-in polling forever under init. Intentional supervisor-crash proofs can
// name their test worker as KILN_STANDIN_OWNER_PID; that worker then owns the lifetime.
const launcher = process.ppid;
const owner = process.env.KILN_STANDIN_OWNER_PID;
const ownerAlive = () => { try { process.kill(Number(owner), 0); return true; } catch { return false; } };
const abandoned = () => !existsSync(scenarioPath) || process.ppid !== launcher && !(owner && /^[1-9]\d*$/.test(owner) && ownerAlive());
// The session's git calls are the session's, not Kiln's: they stay out of the harness's log of Kiln's.
delete process.env.GIT_TRACE2_EVENT;

// Kiln's helper calls, which aren't sessions and take no scenario: the account, `/usage` and
// the Agent SDK's model list. Each is logged with its working directory and process id to
// <scenario>.helpers.jsonl. KILN_STANDIN_ACCOUNT names a JSON file to print for
// `auth status --json`; KILN_STANDIN_MODELS one holding { "models": [ … ] } or { "fail": "…" }, which
// with "modelsOnly" leaves the skill reads working.
// Without them, the account is signed in on a Max plan and the usage and models are proof
// gate 1's recordings.
const fixtures = fileURLToPath(new URL("../fixtures/proof-gate-1/", import.meta.url));
const logHelper = (kind) => scenarioPath && appendFileSync(`${scenarioPath}.helpers.jsonl`, `${JSON.stringify({ kind, args, cwd: process.cwd(), pid: process.pid })}\n`);
const isSession = args.includes("--session-id") || args.includes("--resume");
if (args[0] === "auth" && args[1] === "status") {
  logHelper("account");
  const authCalls = scenarioPath ? readFileSync(`${scenarioPath}.helpers.jsonl`, "utf8").split("\n").filter(line => line.includes('"kind":"account"')).length : 1;
  const authWait = authCalls > 1 ? process.env.KILN_STANDIN_AUTH_AFTER_WAIT : process.env.KILN_STANDIN_AUTH_WAIT;
  while (authWait && !existsSync(authWait)) await new Promise(resolve => setTimeout(resolve, 25));
  if (process.env.KILN_STANDIN_AUTH_OBSERVED) writeFileSync(process.env.KILN_STANDIN_AUTH_OBSERVED, new Date().toISOString());
  const account = process.env.KILN_STANDIN_ACCOUNT;
  const api = process.env.KILN_STANDIN_API_ORG && (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  process.stdout.write(account ? readFileSync(account, "utf8") : api ? JSON.stringify({ loggedIn: true, authMethod: "api_key", apiProvider: "firstParty", orgId: process.env.KILN_STANDIN_API_ORG }) : JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", orgId: "org-alex", email: "alex@acme-shop.dev", subscriptionType: "max" }));
  process.stdout.write("", () => process.exit(0));
  await new Promise(() => {});
}
if (!isSession && args[0] === "-p" && args[1] === "/usage") {
  logHelper("usage");
  while (process.env.KILN_STANDIN_USAGE_WAIT && !existsSync(process.env.KILN_STANDIN_USAGE_WAIT)) await new Promise(resolve => setTimeout(resolve, 25));
  process.stdout.write(readFileSync(process.env.KILN_STANDIN_USAGE ?? join(fixtures, "usage-report-idle.jsonl"), "utf8"), () => process.exit(0));
  await new Promise(() => {});
}
if (!isSession && args.includes("--input-format")) {
  const skillsRead = args.includes("--setting-sources=user,project,local");
  logHelper(skillsRead ? "skills" : "models");
  if (skillsRead && process.env.KILN_STANDIN_SKILLS_DISCONNECT) process.exit(1);
  const metadataWait = skillsRead ? process.env.KILN_STANDIN_SKILLS_WAIT : process.env.KILN_STANDIN_MODELS_WAIT;
  while (metadataWait && !existsSync(metadataWait)) await new Promise(resolve => setTimeout(resolve, 25));
  const modelsPath = process.env.KILN_STANDIN_MODELS;
  const given = modelsPath ? JSON.parse(readFileSync(modelsPath, "utf8")) : undefined;
  const answer = given && !(skillsRead && given.modelsOnly) ? given : { models: JSON.parse(readFileSync(join(fixtures, "supported-models.json"), "utf8")).models };
  if (answer.fail) {
    process.stderr.write(`${answer.fail}\n`);
    process.stderr.write("", () => process.exit(1));
    await new Promise(() => {});
  }
  // The Agent SDK's initialize request; its answer carries the model list, as Claude Code's does.
  let buffer = "";
  process.stdin.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    let newline;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      const message = line.trim() ? JSON.parse(line) : undefined;
      if (message?.type === "control_request" && message.request?.subtype === "initialize") {
        const supplied = process.env.KILN_STANDIN_COMMANDS ? JSON.parse(readFileSync(process.env.KILN_STANDIN_COMMANDS, "utf8")) : undefined;
        const names = supplied ? (Array.isArray(supplied) ? supplied : supplied[process.cwd()] ?? []) : readdirSync(join(process.env.CLAUDE_CONFIG_DIR, "skills"));
        const response = { commands: names.map(name => ({ name, description: "Kiln test skill", argumentHint: "" })), agents: answer.agents ?? [], output_style: "default", available_output_styles: ["default"], models: answer.models, account: {} };
        process.stdout.write(`${JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: message.request_id, response } })}\n`);
      }
    }
  });
  process.stdin.on("end", () => process.exit(0));
  await new Promise(() => {});
}
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
// KILN_STANDIN_REJECT_ARGUMENT names a launch argument this Claude Code no longer takes: a
// session launched with it exits before its first event, naming it, as a CLI rejecting an option does.
const rejectedArgument = process.env.KILN_STANDIN_REJECT_ARGUMENT;
if (isSession && rejectedArgument && args.includes(rejectedArgument)) {
  appendFileSync(`${scenarioPath}.rejected.jsonl`, `${JSON.stringify({ args })}\n`);
  process.stderr.write(`error: unknown option '${rejectedArgument}'\n`);
  process.stderr.write("", () => process.exit(1));
  await new Promise(() => {});
}
const sessionId = flag("--session-id") ?? flag("--resume");
const model = args[args.indexOf("--model") + 1];
// Whether this run has emitted a model response: Claude Code never reports a successful result without one.
let responded = false;
const emit = (event) => { if (event.type === "assistant" && event.message?.model !== "<synthetic>") responded = true; process.stdout.write(`${JSON.stringify({ session_id: sessionId, ...event })}\n`); };
// The worktree an action works in: the session's folder, or a repository's worktree in or beside it.
const worktreeOf = (repository) => {
  if (!repository) return process.cwd();
  const inside = join(process.cwd(), repository);
  return existsSync(inside) ? inside : join(dirname(process.cwd()), repository);
};
const git = (...gitArgs) => gitIn(process.cwd(), ...gitArgs);
const gitIn = (cwd, ...gitArgs) => execFileSync("git", gitArgs, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
let toolId = 0;
const transcriptPath = () => {
  const projects = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
  const existing = existsSync(projects) ? readdirSync(projects).map((name) => join(projects, name, `${sessionId}.jsonl`)).find((file) => existsSync(file)) : undefined;
  return existing ?? join(projects, process.cwd().replace(/[^A-Za-z0-9]/g, "-"), `${sessionId}.jsonl`);
};
const keepRecord = (type, message) => {
  if (session?.noTranscript || !sessionId) return;
  const path = transcriptPath();
  mkdirSync(dirname(path), { recursive: true });
  // Owner-only, as Claude Code writes it: a looser umask must not make Kiln read the history as unsafe.
  appendFileSync(path, `${JSON.stringify({ type, sessionId, timestamp: new Date().toISOString(), cwd: process.cwd(), message })}\n`, { mode: 0o600 });
};
// Launched with --settings, the stand-in processes each hook Kiln gave it, as Claude Code
// does: PreToolUse before a tool runs (a deny, or exit 2, and the tool doesn't run), PostToolUse
// or PostToolUseFailure after its result, then PostToolBatch (continue: false ends the turn).
// Each hook call is logged to <scenario>.hooks.jsonl. KILN_STANDIN_HOOK_MUTATION changes what
// Kiln reads: "no-tool-use-id" leaves tool_use_id out of every hook input, "no-post-tool-use-id"
// out of PostToolUse only; "post-tool-use-fails" makes PostToolUse exit 2 without running Kiln's
// hook, as a hook that crashed or timed out does; "batch-other-session" names another conversation
// in PostToolBatch, which Kiln's hook refuses. PostToolBatch carries the batch's tool calls with
// their results, and a PostToolBatch hook that fails (exit 2) stops the session, as Claude Code's
// does: its result has no text and `terminal_reason: hook_stopped`.
const hookSettings = (() => { const value = flag("--settings"); return value ? JSON.parse(value).hooks ?? {} : {}; })();
const checkpointPath = fileURLToPath(new URL("../../dist/live/checkpoint-hook.js", import.meta.url));
const runHooks = async (eventName, fields) => {
  const answers = [];
  for (const group of hookSettings[eventName] ?? []) {
    for (const hook of group.hooks ?? []) answers.push(await runHook(hook, eventName, fields));
  }
  return answers;
};
const runHook = async (hook, eventName, fields) => {
  const mutation = process.env.KILN_STANDIN_HOOK_MUTATION;
  const input = { session_id: sessionId, hook_event_name: eventName, ...fields };
  if (mutation === "no-tool-use-id" || mutation === "no-post-tool-use-id" && eventName === "PostToolUse") delete input.tool_use_id;
  if (mutation === "batch-other-session" && eventName === "PostToolBatch") input.session_id = "another-conversation";
  // Under the test runner Kiln names its hook beside its TypeScript source; the packaged hook is
  // the built one (npm run test:integration builds first), as the hook's own tests use.
  const hookArgs = (hook.args ?? []).map(arg => /[\\/]src[\\/]live[\\/]checkpoint-hook\.js$/.test(arg) && !existsSync(arg) ? arg.replace(/([\\/])src([\\/]live[\\/]checkpoint-hook\.js)$/, "$1dist$2") : arg);
  if (mutation === "post-tool-use-fails" && eventName === "PostToolUse") {
    appendFileSync(`${scenarioPath}.hooks.jsonl`, `${JSON.stringify({ event: eventName, input, status: 2, stdout: "", stderr: "hook failed" })}\n`);
    return { status: 2, output: undefined };
  }
  // Only plain scripted workflows can share the handler. Mutations, live interactions
  // and any change to the command under test exercise the actual subprocess and timeout.
  const inProcess = scriptedWorkflow && !mutation && hook.type === "command" && hook.command === process.execPath
    && hookArgs.length === 2 && hookArgs[0] === checkpointPath && hook.timeout === 10 && hook.onFailure === "block";
  const json = JSON.stringify(input);
  const run = inProcess
    ? await (await import("../../dist/live/checkpoint-handler.js")).runCheckpoint(hookArgs[1], [Buffer.from(json)])
    : spawnSync(hook.command, hookArgs, { input: json, encoding: "utf8", timeout: (hook.timeout ?? 60) * 1000 });
  appendFileSync(`${scenarioPath}.hooks.jsonl`, `${JSON.stringify({ event: eventName, input, inProcess, status: run.status, stdout: run.stdout, stderr: run.stderr })}\n`);
  return { status: run.status, output: run.status === 0 && run.stdout.trim() ? JSON.parse(run.stdout) : undefined };
};
const toolNames = new Map();
const toolInputs = new Map();
const deniedTools = new Set();
/** `continue`: a PostToolBatch hook answered continue: false; `failed`: one exited 2. */
let turnStopped;
const toolCall = async (name, input) => {
  const id = `toolu_stand_in_${process.pid}_${++toolId}`;
  const message = { model: "claude-opus-5-5", content: [{ type: "tool_use", id, name, input }] };
  keepRecord("assistant", message);
  emit({ type: "assistant", parent_tool_use_id: null, message });
  toolNames.set(id, name);
  toolInputs.set(id, input);
  if ((await runHooks("PreToolUse", { tool_name: name, tool_use_id: id, tool_input: input })).some(answer => answer.status === 2 || answer.output?.hookSpecificOutput?.permissionDecision === "deny")) deniedTools.add(id);
  return id;
};
// A call rejected after its PreToolUse hook (rejection metadata given, as the auto-mode
// classifier's) gets no post hook; Claude Code sends the rejection in tool_result_meta.
const toolResult = async (id, content, isError = false, rejection) => {
  const denied = deniedTools.has(id) || rejection !== undefined;
  const message = { content: [{ type: "tool_result", tool_use_id: id, content: deniedTools.has(id) ? "Denied by a PreToolUse hook." : content, is_error: isError || denied }] };
  // As in Claude Code, the post hook runs before the tool's result is sent on.
  if (!denied) await runHooks(isError ? "PostToolUseFailure" : "PostToolUse", { tool_name: toolNames.get(id), tool_use_id: id, ...(isError ? { error: content } : { tool_response: content }) });
  keepRecord("user", message);
  emit({ type: "user", parent_tool_use_id: null, message, ...(rejection ? { tool_result_meta: [{ id, ...rejection }] } : {}) });
  const batch = await runHooks("PostToolBatch", { tool_calls: [{ tool_name: toolNames.get(id), tool_input: toolInputs.get(id), tool_use_id: id, tool_response: content }] });
  if (batch.some(answer => answer.output?.continue === false)) turnStopped = "continue";
  else if (batch.some(answer => answer.status === 2)) turnStopped = "failed";
};

let stdinText = "";
let stdinBuffer = "";
const liveInputs = [];
let firstInput = true;
let stdinClosed = false;
let interruptBy;
let onInterrupt = () => {};
// Claude Code stops the tool it was running when the turn is interrupted.
let onInterruptCleanup = () => {};
const interrupt = (by) => {
  if (interruptBy !== undefined || session?.ignoreInterrupt) return;
  interruptBy = by;
  onInterrupt();
};
let session;
// On Windows writes to a pipe are asynchronous, so exiting at once can lose the last events;
// the stand-in exits only once stdout and stderr have flushed, as Claude Code's own output does.
const exitAfterFlush = (code) =>
  new Promise(() => process.stdout.write("", () => process.stderr.write("", () => process.exit(code))));
const firstLine = new Promise((resolve) => {
  process.stdin.on("data", (chunk) => {
    stdinText += chunk.toString("utf8");
    stdinBuffer += chunk.toString("utf8");
    const lines = stdinBuffer.split("\n"); stdinBuffer = lines.pop();
    for (const line of lines) {
      if (firstInput) { firstInput = false; resolve(line); continue; }
      const input = JSON.parse(line);
      if (input.type === "control_request") interrupt("request");
      if (input.type === "user") { liveInputs.push(input); appendFileSync(`${scenarioPath}.live-inputs.jsonl`, `${JSON.stringify(input)}\n`); }
    }
  });
  process.stdin.on("end", () => {
    stdinClosed = true;
    resolve(stdinText);
  });
});
const stdinEnd = new Promise((resolve) => process.stdin.on("end", resolve));
process.on("SIGINT", () => interrupt("sigint"));

const inputLine = await firstLine;
if (!inputLine) process.exit(0); // Empty-stdin pre-dispatch refusal has no model turn.
// A supported installation has a session registry that Kiln can inspect after the process exits.
if (process.env.CLAUDE_CONFIG_DIR) mkdirSync(join(process.env.CLAUDE_CONFIG_DIR, "sessions"), { recursive: true });
const message = JSON.parse(inputLine);
const prompt = message?.message?.content ?? "";
const isAudit = /^Run (Delivery audit|Test audit) on the whole governing PRD/.test(prompt) || /Carry on with the assigned (Delivery audit|Test audit),/.test(prompt);
// A build preflight's launch or Kiln's resume of one takes the next of `preflightSessions`; with none, it reports ready.
const isPreflight = /^Run the Enso Method's build preflight/.test(prompt) || /Carry on with the build preflight/.test(prompt);
// A requirements plan read takes the next of `planSessions`; with none, it returns no plan, so the read fails and is not retried.
const isPlanRead = /^Read the installed Enso Method's requirements plan/.test(prompt);
const scenario = JSON.parse(readFileSync(scenarioPath, "utf8"));
const launchedPhase = /-phase-([^/\\]+)(?:[/\\]|$)/.exec(process.cwd())?.[1] ?? /\/phase-([0-9a-z.]+)-[^/\s]*\.md/.exec(prompt)?.[1];
const ownSessions = isAudit || isPreflight || isPlanRead || launchedPhase === undefined ? undefined : scenario.phaseSessions?.[launchedPhase];
const counterPath = `${scenarioPath}.${isAudit ? "audit-" : isPreflight ? "preflight-" : isPlanRead ? "plan-" : ownSessions ? `phase-${launchedPhase}-` : ""}count`;
// Launches can start together, so each appends a line of its own, which no other write can split or
// replace, and takes the session at that line's place in the file.
const claim = randomUUID();
appendFileSync(counterPath, `${claim}\n`);
const index = readFileSync(counterPath, "utf8").split("\n").indexOf(claim);
appendFileSync(`${scenarioPath}.calls.jsonl`, `${JSON.stringify({ args, cwd: process.cwd(), prompt, path: process.env.PATH ?? process.env.Path })}\n`);
session = (ownSessions ? ownSessions[index] : isPlanRead ? scenario.planSessions?.[index] ?? { actions: [{ result: "No plan in this scenario." }, { exit: 0 }] } : isAudit ? scenario.auditSessions?.[index] ?? { actions: [{ auditReport: {} }, { result: "Audit recorded." }, { exit: 0 }] } : isPreflight ? scenario.preflightSessions?.[index] ?? { actions: [{ skill: "enso-method:build-preflight" }, { result: "Preflight: ready\n\nThe build runs to the end without stopping." }, { exit: 0 }] } : scenario.sessions[index]) ?? { actions: [{ result: "No scenario for this launch." }, { exit: 1 }] };

if (session.noInit) {
  const error = `No conversation found with session ID: ${sessionId}`;
  emit({ type: "result", subtype: "error_during_execution", is_error: true, errors: [error] });
  process.stderr.write(`${error}\n`);
  await exitAfterFlush(1);
}

// A launch held before it reports init, as a slow `claude --resume` is: `{ "beforeInit": { "touch": path, "waitForFile": path } }`.
if (session.beforeInit) {
  writeFileSync(session.beforeInit.touch, "");
  while (!existsSync(session.beforeInit.waitForFile)) {
    if (abandoned()) process.exit(1);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

// A resumed session's prompt names its phase doc as "Carry on with `…`" and no branch: the
// session already knows its branch, so the stand-in reads the one checked out.
const phaseDoc = /implement `([^`]+)`/.exec(prompt)?.[1] ?? /Carry on with `([^`]+)`/.exec(prompt)?.[1];
const reportsStage = session.actions.some(action => typeof action.result === "string" && action.result.startsWith("```kiln-report\n"));
const scriptedWorkflow = session.actions.some(action => ((phaseDoc || reportsStage) && action.commit) || (isAudit && action.auditReport))
  && session.actions.every(action => action.skill || action.write || action.close || action.commit || action.push
    // A requirements session may hold its document write while feedback arrives.
    || (reportsStage && (action.touch || action.waitForFile))
    || (action.auditReport && !action.auditReport.beforeSubmitFile) || action.result !== undefined || action.exit !== undefined);
const branch = /on branch `([^`]+)`/.exec(prompt)?.[1] ?? /from `([^`]+)` into/.exec(prompt)?.[1] ?? currentBranch();
function currentBranch() {
  try {
    return git("symbolic-ref", "--short", "HEAD").trim();
  } catch {
    // A session in a workspace folder, which isn't a checkout.
    return undefined;
  }
}

// An alias resolves to its concrete model, as in proof gate 1's model list.
const concrete = { opus: "claude-opus-5-5", fable: "claude-fable-5-1", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };
emit({ type: "system", subtype: "init", model: concrete[model] ?? model, permissionMode: "auto", claude_code_version: process.env.KILN_STANDIN_VERSION ?? "2.1.332 (Claude Code)" });
// Claude Code records the prompt as the session's first record, so every session that started has a transcript.
keepRecord("user", { role: "user", content: prompt });

let exitCode = 0;
let resultSent = false;
const endInterrupted = async (toolUseId) => {
  onInterruptCleanup();
  if (toolUseId) await toolResult(toolUseId, "The user doesn't want to proceed with this tool use. The tool use was rejected.", true);
  emit({ type: "user", parent_tool_use_id: null, message: { content: [{ type: "text", text: "[Request interrupted by user for tool use]" }] } });
  emit({ type: "result", subtype: "error_during_execution", is_error: true });
  return exitAfterFlush(interruptBy === "sigint" ? 0 : 1);
};
for (const action of session.actions) {
  if (interruptBy !== undefined) await endInterrupted();
  // A PostToolBatch hook answered continue: false: the turn ends there, as Claude Code's does.
  if (turnStopped) { emit({ type: "result", subtype: "success", is_error: false, terminal_reason: "hook_stopped", result: turnStopped === "failed" ? "" : "Stopped by a hook." }); resultSent = true; break; }
  if (action.work) {
    const id = await toolCall("Bash", { command: action.work });
    // The running tool is a real child process, as Claude Code's Bash tool is; its PID is
    // written to KILN_STANDIN_TOOL_PID_FILE when set, so a test can see it is ended too.
    const tool = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    if (process.env.KILN_STANDIN_TOOL_PID_FILE) writeFileSync(process.env.KILN_STANDIN_TOOL_PID_FILE, String(tool.pid));
    onInterruptCleanup = () => tool.kill();
    await new Promise((resolve) => {
      onInterrupt = resolve;
      if (interruptBy !== undefined) resolve();
      // Gives up once abandoned, so a failed test leaves no process behind.
      // A ctrlCFile that appears is the console's Ctrl+C, for Windows, where Node can't send SIGINT.
      setInterval(() => {
        if (abandoned()) process.exit(1);
        if (action.ctrlCFile && existsSync(action.ctrlCFile)) interrupt("sigint");
      }, 200);
    });
    await endInterrupted(id);
  } else if (action.touch) {
    writeFileSync(action.touch, "");
  } else if (action.sleepFor) {
    await new Promise((resolve) => setTimeout(resolve, action.sleepFor));
  } else if (action.auditReport) {
    const {auditReportFixture} = await import('./audit-report-fixture.mjs');
    const auditPrompt = prompt.includes('Pinned CLI:') ? prompt : readFileSync(`${scenarioPath}.calls.jsonl`, 'utf8').trim().split('\n').map(line=>JSON.parse(line)).find(call=>call.args.includes(sessionId)&&call.prompt.includes('Pinned CLI:')).prompt;
    await auditReportFixture({prompt:auditPrompt,sessionId,transcriptPath,toolCall,toolResult,behavior:action.auditReport});
  } else if (action.skill) {
    const id = await toolCall("Skill", { skill: action.skill });
    await toolResult(id, `Launching skill: ${action.skill}`);
  } else if (action.agent) {
    // A subagent call, such as a reviewer sent to a skill's own file: { agent: { prompt, description? } }.
    const id = await toolCall("Agent", { description: action.agent.description ?? "Reviewer", prompt: action.agent.prompt, subagent_type: "general-purpose" });
    await toolResult(id, action.agent.result ?? "Review complete.");
  } else if (action.partial) {
    emit({ type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: action.partial } } });
  } else if (action.text) {
    emit({ type: "assistant", parent_tool_use_id: null, message: { model: "claude-opus-5-5", content: [{ type: "text", text: action.text }] } });
  } else if (action.close) {
    const path = join(process.cwd(), phaseDoc);
    const lines = readFileSync(path, "utf8").split("\n");
    lines.splice(1, 0, "", "**Closed:** 2026-10-17");
    writeFileSync(path, lines.join("\n"));
    await toolResult(await toolCall("Edit", { file_path: path }), "Edited.");
  } else if (action.write) {
    const path = isAbsolute(action.write.path) ? action.write.path : join(worktreeOf(action.write.repository), action.write.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, action.write.content);
    await toolResult(await toolCall("Write", { file_path: path }), "Written.");
  } else if (action.stage) {
    await toolResult(await toolCall("Bash", { command: `git add ${action.stage}` }), gitIn(worktreeOf(action.repository), "add", "--", action.stage));
  } else if (action.commit) {
    const cwd = worktreeOf(action.repository);
    const id = await toolCall("Bash", { command: `${action.repository ? `cd ${cwd} && ` : ""}git add -A && git commit -q -F - <<'EOF'\n${action.commit}\nEOF` });
    gitIn(cwd, "add", "-A");
    gitIn(cwd, "commit", "-q", "-m", action.commit);
    await toolResult(id, gitIn(cwd, "log", "--oneline", "-1"));
  } else if (action.addRepository) {
    const id = await toolCall("Bash", { command: `kiln add-repository ${action.addRepository}` });
    const run = spawnSync("kiln", ["add-repository", action.addRepository], { cwd: process.cwd(), encoding: "utf8", shell: process.platform === "win32" });
    // What the session was told, for a test to read.
    appendFileSync(`${scenarioPath}.add-repository.jsonl`, `${JSON.stringify({ name: action.addRepository, status: run.status, stdout: run.stdout, stderr: run.stderr })}\n`);
    await toolResult(id, `${run.stdout ?? ""}${run.stderr ?? ""}`, run.status !== 0);
  } else if (action.push) {
    const cwd = worktreeOf(action.repository);
    const id = await toolCall("Bash", { command: `${action.repository ? `cd ${cwd} && ` : ""}git push -u origin ${branch} 2>&1 | tail -3` });
    let output;
    try {
      output = execFileSync("git", ["push", "-q", "-u", "origin", branch], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      output = String(error.stderr);
    }
    await toolResult(id, output || "pushed");
  } else if (action.split) {
    const path = join(process.cwd(), phaseDoc);
    const directory = dirname(path);
    const original = readFileSync(path, "utf8");
    const id = /phase-([^-]+)-/.exec(phaseDoc)[1];
    const rows = action.split.map((child) => `| [${child.id}](phase-${child.id}-${child.slug}.md) | ${child.title} |`).join("\n");
    const title = /^# (.*)$/m.exec(original)[1];
    writeFileSync(path, `# ${title} — split into ${action.split.map((child) => child.id).join(" and ")}\n\n## Split into\n\n| Phase | Title |\n|---|---|\n${rows}\n\n## Phase dependencies\nNone.\n`);
    for (const child of action.split) {
      writeFileSync(
        join(directory, `phase-${child.id}-${child.slug}.md`),
        `# Phase ${child.id}: ${child.title}\n${child.closed ? "\n**Closed:** 2026-10-17\n" : ""}\n## Acceptance criteria covered\n${child.criteria ?? "AC-RET-01"}\n\n## Phase dependencies\nNone.\n`,
      );
    }
    await toolResult(await toolCall("Write", { file_path: path }), `Split phase ${id}.`);
  } else if (action.openPullRequest) {
    const statePath = process.env.KILN_STANDIN_GH_STATE;
    const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { pulls: [] };
    // A resumed session's prompt doesn't name the base; the fixture's base is develop.
    const name = action.openPullRequest.repository;
    const listed = name ? new RegExp(`- \`${name}\` \\(\`([^\`]+)\`\\), worktree \`[^\`]+\`, into \`([^\`]+)\``).exec(prompt) : undefined;
    const repo = listed?.[1] ?? "acme/acme-shop";
    const base = listed?.[2] ?? /into `([^`]+)`/.exec(prompt)?.[1] ?? action.openPullRequest.base ?? "develop";
    state.pulls.push({
      repo,
      number: action.openPullRequest.number,
      title: action.openPullRequest.title ?? "Customer returns",
      url: `https://github.com/${repo}/pull/${action.openPullRequest.number}`,
      isDraft: action.openPullRequest.isDraft ?? false,
      isCrossRepository: false,
      headRefName: branch,
      baseRefName: base,
      additions: 120,
      deletions: 4,
      commits: [{ oid: "a" }, { oid: "b" }],
    });
    writeFileSync(statePath, JSON.stringify(state));
    await toolResult(await toolCall("Bash", { command: `gh pr create --repo github.com/${repo} --head ${branch} --base ${base}` }), state.pulls.at(-1).url);
  } else if (action.bash) {
    const folder = process.cwd();
    process.chdir(worktreeOf(action.repository));
    const id = await toolCall("Bash", { command: action.bash });
    const run = deniedTools.has(id) ? { stdout: "", stderr: "", status: 1 } : spawnSync("sh", ["-c", action.bash], { cwd: process.cwd(), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    await toolResult(id, `${run.stdout ?? ""}${run.stderr ?? ""}`, run.status !== 0);
    process.chdir(folder);
  } else if (action.rejected) {
    await toolResult(await toolCall("Bash", { command: action.rejected.command }), "Error: Permission for this action was denied.", true, action.rejected.meta);
  } else if (action.powershell) {
    await toolResult(await toolCall("PowerShell", { command: action.powershell }), "");
  } else if (action.stderr) {
    process.stderr.write(`${action.stderr}\n`);
  } else if (action.runUntil) {
    // A Bash command that runs until a file appears, then returns: the command a Pause now waits for.
    const id = await toolCall("Bash", { command: action.runUntil.command });
    if (!deniedTools.has(id)) while (!existsSync(action.runUntil.file)) {
      if (abandoned()) process.exit(1);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await toolResult(id, deniedTools.has(id) ? "" : "finished");
  } else if (action.background) {
    // A background Bash, as Claude Code reports one: its task starts, then its "running in background"
    // result arrives; with `until`, its task ends once that file appears, followed by a turn of its own.
    const id = await toolCall("Bash", { command: action.background.command, run_in_background: true });
    const task = { task_id: `task_${id}`, run_id: "run_1" };
    if (!deniedTools.has(id)) emit({ type: "system", subtype: "task_started", ...task, tool_use_id: id });
    await toolResult(id, deniedTools.has(id) ? "" : `Command running in background with ID: ${task.task_id}`);
    if (action.background.until && !deniedTools.has(id)) {
      if (action.background.result !== undefined) { emit({ type: "result", subtype: "success", is_error: false, result: action.background.result }); }
      while (!existsSync(action.background.until)) {
        if (abandoned()) process.exit(1);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      emit({ type: "system", subtype: "task_notification", ...task, tool_use_id: id, status: "completed" });
    }
  } else if (action.waitForFile) {
    // Gives up once abandoned, so a failed test leaves no process behind.
    while (!existsSync(action.waitForFile)) {
      if (abandoned()) process.exit(1);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } else if (action.replay) {
    // The recording's own init is left out: the stand-in has sent one for this launch.
    const recording = readFileSync(fileURLToPath(new URL(`../fixtures/${action.replay}`, import.meta.url)), "utf8");
    for (const { event } of recording.trim().split("\n").map((line) => JSON.parse(line))) {
      if (event.type === "system" && event.subtype === "init") continue;
      emit({ ...event, session_id: sessionId });
      if (event.type === "result") resultSent = true;
    }
  } else if (action.refuse) {
    const info = Object.fromEntries(Object.entries({ status: "rejected", ...action.refuse }).filter(([, value]) => value !== null));
    emit({ type: "rate_limit_event", rate_limit_info: info });
    emit({ type: "assistant", parent_tool_use_id: null, error: "rate_limit", message: { model: "<synthetic>", content: [{ type: "text", text: "You've hit your limit" }] } });
    const usage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    emit({ type: "result", subtype: "success", is_error: true, result: "You've hit your limit",
      ...(action.zeroUsage ? { usage, total_cost_usd: 0 } : {}) });
    resultSent = true;
  } else if (action.liveMessages) {
    // Each live input now includes its own provider account and spending check.
    const until = Date.now() + 15000 + action.liveMessages * 1500;
    while (liveInputs.length < action.liveMessages && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 20));
    if (liveInputs.length < action.liveMessages) throw new Error("Live fixture did not receive its expected inputs.");
    const inputs = liveInputs.splice(0, action.liveMessages);
    const uuids = inputs.map(input => input.uuid);
    if (action.reverseOrder) uuids.reverse();
    for (const input of inputs) { keepRecord("user", input.message); emit(input); }
    if (action.consumptionEvents) for (const observation of action.consumptionEvents) {
      const correlated = observation.indices.map(i => inputs[i].uuid);
      emit(observation.type === "assistant" ? { type: "assistant", user_message_uuids: correlated, message: { content: [{ type: "text", text: "Read the selected live inputs." }] } } : { type: "result", subtype: "success", is_error: false, user_message_uuids: correlated, result: "Selected live inputs accounted." });
    }
    else if (action.readOnly) emit({ type: "assistant", user_message_uuids: uuids, message: { content: [{ type: "text", text: "Read the live inputs." }] } });
    else if (!action.uncorrelated) emit({ type: "result", subtype: "success", is_error: false, ...(action.wrongSession ? { session_id: "wrong-conversation" } : {}), user_message_uuids: action.malformedUuids ? uuids.join(",") : uuids, queued_turn_count: 0, result: "Live instructions accounted." });
    if (action.exitAfter) await exitAfterFlush(0);
  } else if (action.result !== undefined) {
    // The result's text is the model's last message, so a run that responded with nothing else sends it as one first.
    if (!responded) emit({ type: "assistant", parent_tool_use_id: null, message: { model: "claude-opus-5-5", content: [{ type: "text", text: action.result }] } });
    emit({ type: "result", subtype: "success", is_error: false, result: action.result });
    resultSent = true;
  } else if (action.rawEvent) {
    process.stdout.write(JSON.stringify({ session_id: sessionId, ...action.rawEvent }) + (action.withNewline ? "\n" : ""));
  } else if (action.killSelf) {
    await new Promise((resolve) => process.stdout.write("", () => process.stderr.write("", resolve)));
    process.kill(process.pid, action.killSelf);
    await new Promise(() => {});
  } else if (action.lingeringChild) {
    spawn(process.execPath, ["-e", `setTimeout(() => {}, ${Number(action.lingeringChild)})`], { stdio: "ignore" }).unref();
  } else if (action.exitNow !== undefined) {
    await exitAfterFlush(action.exitNow);
  } else if (action.exit !== undefined) {
    exitCode = action.exit;
  }
}
if (turnStopped && !resultSent) { emit({ type: "result", subtype: "success", is_error: false, terminal_reason: "hook_stopped", result: turnStopped === "failed" ? "" : "Stopped by a hook." }); resultSent = true; }
// Claude Code keeps reading its input after a result; Kiln closes stdin and then it exits.
if (resultSent && !stdinClosed) await stdinEnd;
await exitAfterFlush(exitCode);
