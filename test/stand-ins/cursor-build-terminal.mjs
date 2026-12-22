// Controlled native terminal for build/recovery integration, emulating Cursor CLI 2.x (Grok Build)
// as measured on 2.0.13 (technical design, "Cursor CLI 2.x (Grok Build), measured 2026-12-07" and
// "Phase 10 session driver on Cursor CLI 2.x"), paired with real Cursor qualification.
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
const args = process.argv.slice(2);
const arg = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
const root = process.env.KILN_CURSOR_TEST_ROOT;
if (!root || !process.cwd().startsWith(root + "/")) throw Error("This fixture requires its private test workspace.");
const resume = args.includes("--resume");
const chat = resume ? arg("--resume") : arg("-s") ?? arg("--session-id") ?? randomUUID();
const model = arg("--model");
const effort = arg("--reasoning-effort");
const home = process.env.GROK_HOME || join(process.env.HOME, ".grok");
// A resumed conversation keeps its folders: the CLI refuses --add-dir with --resume.
if (resume && args.includes("--add-dir")) {
  process.stderr.write("error: the argument '--add-dir <DIR>' cannot be used with '--resume [<SESSION_ID_OR_TITLE>]'\n");
  process.exit(2);
}
// An added folder must be trusted, or the CLI creates no conversation and says so above its editor.
const trustedFolders = existsSync(join(home, "trusted_folders.toml")) ? readFileSync(join(home, "trusted_folders.toml"), "utf8") : "";
// Cursor CLI shows the permission mode on the editor's border and reports it with every hook.
const alwaysApprove = args.includes("--always-approve");
const mode = alwaysApprove ? "always-approve" : "auto-review";
const addDirs = args.flatMap((value, i) => args[i - 1] === "--add-dir" ? [value] : []);
// A folder that contains, or sits inside, another of the session's folders is refused the same way.
const sessionFolders = [process.cwd(), ...addDirs].map(folder => realpathSync(folder));
const overlapping = sessionFolders.slice(1).find((folder, i) => sessionFolders.slice(0, i + 1).some(other => folder === other || folder.startsWith(other + "/") || other.startsWith(folder + "/")));
if (overlapping) {
  process.stdout.write("\x1b[2J\x1b[H   Session creation failed: " + overlapping + ": overlaps a folder already one of the session's\n        folders\n  ╭" + "─".repeat(60) + "╮\n  │ ❯" + " ".repeat(58) + "│\n  ╰" + "─".repeat(36) + " Composer 2.5 ─╯\n");
  await new Promise(() => setInterval(() => {}, 3600000));
}
const untrusted = addDirs.find(folder => !trustedFolders.includes(JSON.stringify(realpathSync(folder))));
if (untrusted) {
  process.stdout.write("\x1b[2J\x1b[H   Session creation failed: " + untrusted + ": not trusted; run grok there with `--trust` to\n        trust it\n  ╭" + "─".repeat(60) + "╮\n  │ ❯" + " ".repeat(58) + "│\n  ╰" + "─".repeat(36) + " Composer 2.5 ─╯\n");
  await new Promise(() => setInterval(() => {}, 3600000));
}
const scenarioNow = () => existsSync(join(root, "cursor-scenario.json")) ? JSON.parse(readFileSync(join(root, "cursor-scenario.json"), "utf8")) : {};
// A model the CLI can't resolve opens no conversation: no hook fires, and its footer shows the raw string.
if (scenarioNow().refuseModel) {
  process.stdout.write("\x1b[2J\x1b[H  ╭" + "─".repeat(60) + "╮\n  │ ❯" + " ".repeat(58) + "│\n  ╰" + "─".repeat(30) + " " + model + " · " + mode + " ─╯\n");
  await new Promise(() => setInterval(() => {}, 3600000));
}
// The session store records the configuration the CLI resolved when it started the conversation:
// the ID, then its settings in brackets, effort as `effort`. `askedModel` records another, as a CLI that substituted one does;
// `noAskedModel` records none.
const sessionStore = join(home, "agent-host", "sessions", chat);
mkdirSync(sessionStore, { recursive: true });
// The CLI records it only when it starts a conversation: a resume leaves the first launch's record.
if (resume) { /* kept */ }
else if (scenarioNow().noAskedModel) rmSync(join(sessionStore, "grok-asked-model"), { force: true });
else {
  const [id, suffix] = model.split("[");
  const settings = Object.fromEntries((suffix ? suffix.slice(0, -1).split(",") : []).map(pair => pair.split("=")));
  if (effort) settings.effort = effort;
  const keys = Object.keys(settings).sort();
  writeFileSync(join(sessionStore, "grok-asked-model"), scenarioNow().askedModel ?? id + (keys.length ? "[" + keys.map(key => key + "=" + settings[key]).join(",") + "]" : ""));
}
const transcript = join(home, "agent-host/projects/fixture/agent-transcripts", chat, chat + ".jsonl");
mkdirSync(dirname(transcript), { recursive: true });
// The native CLI saves a prompt with its whitespace normalized: a carriage return becomes a line
// break, a tab two spaces, and a run of blank lines one.
const saved = text => text.replace(/\r/g, "\n").replace(/\t/g, "  ").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
const userRow = text => ({ role: "user", message: { content: [{ type: "text", text: "<timestamp>fixture</timestamp>\n<user_query>\n" + saved(text) + "\n</user_query>" }] } });
// The attempt plugin's hooks, as matcher groups. A hook that exits 2 blocks what it guards. Like
// Cursor CLI 2.0.13, a session keeps the plugin folder it was created with: a resume reads that
// folder's current hooks and ignores the one it is given.
const bound = join(sessionStore, "plugin-dir");
if (!resume) writeFileSync(bound, arg("--plugin-dir"));
const { hooks } = JSON.parse(readFileSync(join(readFileSync(bound, "utf8"), "hooks/hooks.json"), "utf8"));
const hook = (name, event) => {
  if (!hooks[name]) return {};
  const result = spawnSync("/bin/sh", ["-c", hooks[name][0].hooks[0].command], { input: JSON.stringify({ session_id: chat, cwd: process.cwd(), workspaceRoot: process.cwd(), permissionMode: alwaysApprove ? "bypassPermissions" : "auto", hook_event_name: name, ...event }), encoding: "utf8" });
  const reply = result.status === 0 ? JSON.parse(result.stdout || "{}") : { blocked: true };
  const decision = reply.hookSpecificOutput?.permissionDecision ?? reply.decision;
  return { ...reply, denied: decision === "deny", notice: reply.hookSpecificOutput?.permissionDecisionReason ?? reply.hookSpecificOutput?.additionalContext };
};
/**
 * How the turn ends: a completion's Stop, an API error's StopFailure, or an interrupt's StopCancelled.
 * `errorInMessage`: a refusal, whose explanation rides only on the last assistant message.
 */
const endTurn = (promptId, scenario) => {
  if (scenario.status === "error") {
    // Start the reset window at the refusal, after processing the prompt and tools.
    const reset = scenario.resetInSeconds ? " Resets at " + new Date(Date.now() + 1000 * scenario.resetInSeconds).toISOString() : "";
    const reason = (scenario.error ?? "error") + reset;
    return hook("StopFailure", { promptId, error: "rate_limit", ...(scenario.errorInMessage ? { last_assistant_message: reason } : { error_details: reason }) });
  }
  return scenario.status === "cancelled" ? hook("StopCancelled", { promptId }) : hook("Stop", { promptId, reason: "end_turn", last_assistant_message: scenario.finalText ?? "" });
};
const shell = command => {
  const result = spawnSync("sh", ["-c", command], { encoding: "utf8" });
  return { type: "Bash", exit_code: result.status, output_for_prompt: JSON.stringify({ output: result.stdout + result.stderr, exitCode: result.status }), current_dir: process.cwd() };
};
// `land`: a phase turn builds, closes, commits and pushes its phase, as implement-from-requirements does.
function landPhase(prompt) {
  const phaseDoc = /Use the implement-from-requirements skill to implement `([^`]+\.md)`/.exec(prompt)?.[1];
  if (phaseDoc) {
    const doc = join(process.cwd(), phaseDoc);
    const lines = readFileSync(doc, "utf8").split("\n");
    lines.splice(1, 0, "", "**Closed:** 2026-11-30");
    writeFileSync(doc, lines.join("\n"));
    writeFileSync(join(process.cwd(), "cursor-" + phaseDoc.split("/").at(-1).replace(/\.md$/, ".txt")), "built by Cursor\n");
    const gitHere = (...a) => execFileSync("git", a, { cwd: process.cwd(), stdio: "pipe" });
    gitHere("add", "-A"); gitHere("commit", "-q", "-m", "feat: " + phaseDoc.split("/").at(-1)); gitHere("push", "-q", "-u", "origin", "HEAD");
  }
}
/** One turn of a non-live scenario: its prompt is admitted, its work done, its rows saved, then its Stop hook. */
const publish = async prompt => {
  const previous = existsSync(transcript) ? readFileSync(transcript, "utf8").trim().split("\n").map(JSON.parse) : [];
  const scenario = scenarioNow();
  if (!resume && scenario.preparationRelease && !existsSync(scenario.preparationRelease)) {
    setTimeout(() => publish(prompt), 50);
    return;
  }
  const promptId = randomUUID();
  if (hook("UserPromptSubmit", { promptId, prompt }).blocked) return;
  if (!resume && scenario.preparationRelease) {
    for (const command of ["git diff --quiet HEAD && git rev-parse HEAD && ./validate", 'touch "$KILN_TEST_REPAIR"', "git diff --quiet HEAD && git rev-parse HEAD && ./validate"]) {
      const event = { tool_name: "run_terminal_command", tool_use_id: randomUUID(), tool_input: { command } };
      hook("PreToolUse", event);
      const response = shell(command);
      hook("PostToolUse", { ...event, tool_response: response });
    }
  }
  if (scenario.audit && prompt.includes("Pinned CLI:")) {
    const { auditReportFixture } = await import("./audit-report-fixture.mjs");
    // `auditBehaviors`: the audit fixture's behavior for each audit turn in order, such as a gap
    // that adds a completion phase; an audit turn past the list reports nothing left.
    const turnsFile = join(root, "cursor-turns.jsonl");
    const earlier = existsSync(turnsFile) ? readFileSync(turnsFile, "utf8").trim().split("\n").filter(line => line && JSON.parse(line).prompt.includes("Pinned CLI:")).length : 0;
    await auditReportFixture({ prompt, toolCall: () => randomUUID(), toolResult: () => {}, behavior: scenario.auditBehaviors?.[earlier] ?? {} });
  }
  if (scenario.land) landPhase(prompt);
  // `land` also opens the pull request a delivery turn asks for, in the gh stand-in's state.
  if (scenario.land && /Open one pull request/.test(prompt)) {
    const statePath = process.env.KILN_STANDIN_GH_STATE;
    const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { pulls: [] };
    const head = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: process.cwd(), encoding: "utf8" }).trim();
    const base = /into `([^`]+)`/.exec(prompt)?.[1] ?? "develop";
    state.pulls.push({ repo: "acme/acme-shop", number: 31, title: "Customer returns", url: "https://github.com/acme/acme-shop/pull/31", isDraft: false, isCrossRepository: false, headRefName: head, baseRefName: base, additions: 12, deletions: 0, commits: [{ oid: "a" }] });
    writeFileSync(statePath, JSON.stringify(state));
  }
  // `toolUse`: a shell step the turn runs through the hooks before its text.
  if (scenario.toolUse) {
    const event = { tool_name: "run_terminal_command", tool_use_id: randomUUID(), transcript_path: transcript, tool_input: { command: "git status" } };
    hook("PreToolUse", event);
    hook("PostToolUse", { ...event, tool_response: shell("git status") });
  }
  // `permissionDenied`: Cursor's own permission settings refuse a step, as its PermissionDenied hook reports.
  if (scenario.permissionDenied) hook("PermissionDenied", { tool_name: "run_terminal_command", tool_use_id: randomUUID(), tool_input: { command: "git push" } });
  // `shell`: a command the turn runs with sh in its folder, such as a merge, before it ends.
  if (scenario.shell) execFileSync("/bin/sh", ["-c", scenario.shell], { cwd: process.cwd(), stdio: "pipe" });
  appendFileSync(join(root, "cursor-turns.jsonl"), JSON.stringify({ chat, model, ...(effort ? { effort } : {}), prompt, cwd: process.cwd(), resume, addDirs, sandbox: arg("--sandbox"), alwaysApprove, hooksEnabled: [process.env.GROK_CLAUDE_HOOKS_ENABLED, process.env.GROK_CURSOR_HOOKS_ENABLED] }) + "\n");
  // `toolUse` names a tool the turn shows before its text. `askQuestion` ends the turn on Cursor's
  // question tool, which waits for a person: its hook is refused and the turn never ends.
  const tool = name => ({ role: "assistant", message: { content: [{ type: "tool_use", name, input: name === "AskQuestion" ? { question: scenario.askQuestion } : { command: "git status" } }] } });
  const rows = [...previous, userRow(prompt), ...(scenario.toolUse ? [tool(scenario.toolUse)] : []),
    { role: "assistant", message: { content: [{ type: "text", text: scenario.finalText ?? "Fixture build progress." }] } }];
  if (scenario.exitAfterInput) rows.splice(-1);
  if (scenario.askQuestion) rows.splice(-1, 1, tool("AskQuestion"));
  writeFileSync(transcript, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  if (scenario.askQuestion) { hook("PreToolUse", { tool_name: "ask_user_question", tool_use_id: randomUUID(), tool_input: { questions: [{ question: scenario.askQuestion }] } }); return; }
  if (scenario.exitAfterInput) { setTimeout(() => process.exit(1), 600); return; }
  // `background`: the turn ends with a background delegate still running. When it finishes, the CLI
  // wakes the conversation for a turn of its own: a user row it writes, no UserPromptSubmit, tools
  // that read the finished work's output, and a Stop under a prompt ID Kiln never saw.
  if (scenario.background) {
    hook("Stop", { promptId, reason: "end_turn", last_assistant_message: scenario.finalText ?? "", backgroundTasks: [{ id: randomUUID(), type: "subagent", status: "running", description: "fixture background work" }] });
    await new Promise(resolve => setTimeout(resolve, 1500));
    const reading = { tool_name: "get_command_or_subagent_output", tool_use_id: randomUUID(), tool_input: { id: "fixture background work" } };
    if (hook("PreToolUse", reading).denied) throw new Error("Kiln refused the woken turn's tool.");
    hook("PostToolUse", { ...reading, tool_response: { output: "done" } });
    const woken = scenario.wokenText ?? "Background work finished.";
    rows.push({ role: "user", message: { content: [{ type: "text", text: "<user_query>Perform any necessary follow-up actions in response to the subagent completion above.</user_query>" }] } },
      { role: "assistant", message: { content: [{ type: "text", text: woken }] } });
    writeFileSync(transcript, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
    hook("Stop", { promptId: randomUUID(), reason: "end_turn", last_assistant_message: woken, backgroundTasks: [] });
    return;
  }
  // `finalRowLate`: the final assistant row is saved only after the Stop hook reports it.
  if (scenario.finalRowLate) {
    writeFileSync(transcript, rows.slice(0, -1).map(row => JSON.stringify(row)).join("\n") + "\n");
    endTurn(promptId, scenario);
    setTimeout(() => writeFileSync(transcript, rows.map(row => JSON.stringify(row)).join("\n") + "\n"), 5000);
    return;
  }
  endTurn(promptId, scenario);
};
// The 2.x editor: a box whose rows begin with ❯, its footer naming the model. A message waiting in
// the queue shows above it as "▾ Queued 1".
const box = (text, queued) => (queued ? "  ▾ Queued 1\n    #1 " + queued.split("\n")[0].slice(0, 60) + "\n" : "") + "  ╭" + "─".repeat(60) + "╮\n  │ ❯ " + text.padEnd(57) + "│\n  ╰" + "─".repeat(36) + " Composer 2.5 · " + mode + " ─╯\n";
// Live control: a scripted turn whose tools pass through the attempt plugin's hooks, with the
// native follow-up queue. A message pasted while a generation runs waits in the queue and is
// submitted when that generation ends, as the native CLI does; Enter with text in the editor
// submits it. `cursor-tools.jsonl` records what each tool call came to.
//   live: { tools: [{ command, waitFor?, repeatPre?, briefPrompt?, runFor?, landsPhase?, reports? } | { confirm: true | file, menuFile?, confirmDelay? } | { task: [{ command, waitFor? }], unended? } | { stray: true }], afterInstruction?: [{ command }], swallowEnter?: 1, editor?: "typed", dropFollowUp?: true, delegateUnsaved?: true }
async function live(prompt, first) {
  const record = row => appendFileSync(join(root, "cursor-tools.jsonl"), JSON.stringify({ chat, ...row }) + "\n");
  const rows = existsSync(transcript) ? readFileSync(transcript, "utf8").trim().split("\n").map(JSON.parse) : [];
  const save = () => writeFileSync(transcript, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  const say = text => rows.push({ role: "assistant", message: { content: [{ type: "text", text }] } });
  let begun = first;
  let typed = ""; let queued; let running = false; let swallow = scenarioNow().live.swallowEnter ?? 0;
  let menu = ""; let confirmed;
  const draw = () => process.stdout.write("\x1b[2J\x1b[H" + (running ? "  ⠴ Thinking… [stop]\n" : "  Worked for 1s\n") + (menu || box(typed.includes("\n") ? "[Pasted text #1 +" + typed.split("\n").length + " lines]" : typed || (scenarioNow().live.editor === "typed" ? "a draft the person typed" : ""), queued)));
  async function generation(text, tools, instruction) {
    running = true; draw();
    const scenario = scenarioNow();
    const id = randomUUID();
    if (hook("UserPromptSubmit", { promptId: id, prompt: text }).blocked) { record({ generation: id, outcome: "prompt_blocked" }); running = false; draw(); return; }
    appendFileSync(join(root, "cursor-turns.jsonl"), JSON.stringify({ chat, model, prompt: text, cwd: process.cwd(), resume, ...(instruction ? { instruction: true } : {}) }) + "\n");
    rows.push(userRow(text));
    save();
    let held = false; let reported = false;
    for (const tool of tools) {
      // Cursor's permission prompt for its file delete tool, which waits for a person. `confirm`
      // names the file, relative to the workspace or absolute; Enter on the selected Yes deletes it.
      if (tool.confirm) {
        const file = resolve(process.cwd(), tool.confirm === true ? "scratch.txt" : tool.confirm);
        const event = { tool_name: "Delete", tool_use_id: randomUUID(), tool_input: { file_path: file } };
        const admitted = hook("PreToolUse", event);
        if (admitted.blocked || admitted.denied) { record({ generation: id, command: "Delete", outcome: admitted.blocked ? "blocked" : "denied" }); continue; }
        // `menuFile` names a different file in the prompt; `confirmDelay` keeps the prompt drawn that long after Enter.
        menu = "  ┃  ›  Allow Delete " + (tool.menuFile ? resolve(process.cwd(), tool.menuFile) : file) + "?\n  ┃\n  ┃  2 (●) Yes\n  ┃  3 (○) No, reject (type to add feedback)\n"; draw();
        hook("Notification", { notification_type: "permission_prompt", message: "Tool permission requested" });
        await new Promise(resolve => { confirmed = resolve; });
        if (tool.confirmDelay) await new Promise(resolve => setTimeout(resolve, tool.confirmDelay));
        menu = ""; draw();
        hook("PostToolUse", { ...event, tool_response: { success: { path: file, deletedFile: file } } });
        rows.push({ role: "assistant", message: { content: [{ type: "tool_use", name: "Delete", input: event.tool_input }] } }); save();
        record({ generation: id, command: "Delete", outcome: "deleted" });
        continue;
      }
      // A tool event from a conversation this chat never started.
      if (tool.stray) { const other = randomUUID(); const admitted = hook("PreToolUse", { session_id: other, tool_name: "run_terminal_command", tool_use_id: randomUUID(), tool_input: { command: "stray" } }); record({ generation: other, command: "stray", outcome: admitted.blocked ? "blocked" : admitted.denied ? "denied" : "ran" }); continue; }
      if (tool.task) {
        // A delegate: the parent's spawn_subagent and SubagentStart naming the child, then the
        // child's own prompt and tools under its own session, saved beside the parent's as subagents/<ID>.jsonl.
        const task = { tool_name: "spawn_subagent", tool_use_id: randomUUID(), tool_input: { description: "fixture delegate", prompt: "fixture delegate", background: false } };
        const admitted = hook("PreToolUse", task);
        if (admitted.blocked || admitted.denied) { record({ generation: id, command: "Task", outcome: admitted.blocked ? "blocked" : "denied" }); continue; }
        const child = randomUUID();
        hook("SubagentStart", { promptId: id, subagentId: child, subagentType: "general" });
        hook("UserPromptSubmit", { session_id: child, promptId: randomUUID(), prompt: "fixture delegate", subagentType: "general" });
        // The native CLI saves the child's file a few seconds after its first tool; `delegateUnsaved` never saves it.
        const childFile = join(dirname(transcript), "subagents", child + ".jsonl");
        const saveChild = () => { if (scenario.live.delegateUnsaved || existsSync(childFile)) return; mkdirSync(dirname(childFile), { recursive: true }); writeFileSync(childFile, JSON.stringify(userRow("fixture delegate")) + "\n"); };
        for (const step of tool.task) {
          if (step.waitFor) while (!existsSync(step.waitFor)) await new Promise(resolve => setTimeout(resolve, 40));
          const event = { session_id: child, subagentType: "general", tool_name: "run_terminal_command", tool_use_id: randomUUID(), tool_input: { command: step.command } };
          const answer = hook("PreToolUse", event);
          if (answer.blocked || answer.denied) { record({ generation: child, command: step.command, outcome: answer.blocked ? "blocked" : "denied", notice: answer.notice, delegate: true }); continue; }
          hook("PostToolUse", { ...event, tool_response: shell("true") });
          record({ generation: child, command: step.command, outcome: "ran", delegate: true });
          saveChild();
        }
        // `unended`: the delegate returns to the parent but its transcript gets no end row and its
        // end is never reported, as a delegate Cursor cut off when Kiln refused its tool under Pause now.
        if (!tool.unended) {
          if (existsSync(childFile)) appendFileSync(childFile, JSON.stringify({ type: "turn_ended", status: "success" }) + "\n");
          hook("SubagentStop", { session_id: child, subagentType: "general", last_assistant_message: "done" });
        }
        hook("PostToolUse", { ...task, tool_response: { success: { conversationSteps: 1, agentId: child, durationMs: 10 } } });
        rows.push({ role: "assistant", message: { content: [{ type: "tool_use", name: "Task", input: task.tool_input }] } }); save();
        record({ generation: id, command: "Task", outcome: "ran" });
        continue;
      }
      const event = { tool_name: "run_terminal_command", tool_use_id: randomUUID(), transcript_path: transcript, tool_input: { command: tool.command } };
      const admitted = hook("PreToolUse", event);
      // The model sees a refusal's reason; a denied call fires no PostToolUse.
      if (admitted.blocked || admitted.denied) {
        record({ generation: id, command: tool.command, outcome: admitted.blocked ? "blocked" : "denied", notice: admitted.notice });
        say("That step was held, so I am stopping here."); held = true; break;
      }
      if (tool.waitFor) while (!existsSync(tool.waitFor)) await new Promise(resolve => setTimeout(resolve, 40));
      // In always-approve mode the native CLI can draw and report a permission prompt, then answer
      // it itself: `briefPrompt` keeps it drawn that many milliseconds, and `runFor` is how long the
      // approved command then runs before it finishes.
      if (tool.briefPrompt) {
        menu = "  ┃  ›  Allow Shell " + tool.command + "?\n  ┃\n  ┃  1 (●) Yes\n  ┃  2 (○) No, reject (type to add feedback)\n"; draw();
        hook("Notification", { notification_type: "permission_prompt", message: "Tool permission requested" });
        await new Promise(resolve => setTimeout(resolve, tool.briefPrompt));
        menu = ""; draw();
        if (tool.runFor) await new Promise(resolve => setTimeout(resolve, tool.runFor));
      }
      // The native CLI can ask again for the same call after reviewing it (`repeatPre`).
      if (tool.repeatPre) {
        const again = hook("PreToolUse", event);
        if (again.blocked || again.denied) { record({ generation: id, command: tool.command, outcome: again.blocked ? "blocked" : "denied", notice: again.notice }); continue; }
      }
      const after = hook("PostToolUse", { ...event, tool_response: shell("true") });
      // The native CLI saves a step's row once the step has completed.
      rows.push({ role: "assistant", message: { content: [{ type: "tool_use", name: "Shell", input: { command: tool.command } }] } }); save();
      record({ generation: id, command: tool.command, outcome: "ran", ...(after.notice ? { notice: after.notice } : {}) });
      // The command itself completes the work: `landsPhase` lands the phase and `reports` submits the
      // audit report, so the evidence exists even when a later step of the turn is held.
      if (tool.landsPhase) landPhase(text);
      if (tool.reports && scenario.audit && text.includes("Pinned CLI:")) {
        const { auditReportFixture } = await import("./audit-report-fixture.mjs");
        await auditReportFixture({ prompt: text, toolCall: () => randomUUID(), toolResult: () => {} });
        reported = true;
      }
    }
    // A turn whose step was held ends there, so it submits no audit report.
    if (!held && !reported && scenario.audit && text.includes("Pinned CLI:")) {
      const { auditReportFixture } = await import("./audit-report-fixture.mjs");
      await auditReportFixture({ prompt: text, toolCall: () => randomUUID(), toolResult: () => {} });
    }
    // `land` in live mode: a turn that was not held lands its phase before it ends.
    if (!held && scenarioNow().land) landPhase(text);
    if (!held) say(instruction ? "Instruction received." : "Fixture build progress.");
    save();
    running = false;
    endTurn(id, scenario);
    draw();
    // The native queue submits its follow-up about 0.1 s after the generation before it has ended.
    if (queued && !scenarioNow().live.dropFollowUp) { const next = queued; queued = undefined; setTimeout(() => generation(next, scenarioNow().live.afterInstruction ?? [], true), 100); }
  }
  process.stdin.setRawMode(true);
  process.stdout.write("\x1b[?2004h");
  setInterval(draw, 150);
  let input = "";
  process.stdin.on("data", chunk => {
    input += chunk.toString();
    for (;;) {
      const open = "\x1b[200~", close = "\x1b[201~";
      const end = input.startsWith(open) ? input.indexOf(close) : -1;
      if (input.startsWith(open) && end < 0) break;
      if (end >= 0) { typed += input.slice(open.length, end).replaceAll("\r", "\n"); input = input.slice(end + close.length); draw(); continue; }
      if (!input.startsWith("\r")) break;
      input = input.slice(1);
      // Enter answers an open permission prompt with its selected Yes.
      if (menu) { const answer = confirmed; confirmed = undefined; answer?.(); continue; }
      if (!typed) continue;
      // Only a follow-up's Enter is ever lost with its paste.
      if (swallow > 0 && begun) { swallow--; continue; }
      const text = typed; typed = "";
      if (running) { queued = text; draw(); continue; }
      // A fresh terminal's first submission is the launch prompt; every later one is a follow-up.
      const opening = !begun; begun = true;
      generation(text, (opening ? scenarioNow().live.tools : scenarioNow().live.afterInstruction) ?? [], !opening);
    }
  });
  if (first) await generation(prompt, scenarioNow().live.tools ?? [], false); else draw();
}
// A fresh conversation opens before its prompt; a resumed one loads, then takes the prompt given after `--`.
hook("SessionStart", { source: resume ? "load" : "new" });
if (resume && !existsSync(transcript)) throw Error("Saved conversation missing");
if (scenarioNow().live) {
  if (resume) live(args.at(-1), true);
  // The first prompt arrives as an ordinary paste into the idle editor.
  else await live(undefined, false);
} else if (resume) {
  publish(args.at(-1));
} else {
  // A long paste shows as one collapsed entry, and an Enter that arrives with the paste can be
  // lost with it (`launchSwallowEnter` such Enters), leaving the prompt unsent in the editor.
  let typed = ""; let editor = ""; let swallow = scenarioNow().launchSwallowEnter ?? 0;
  const draw = () => process.stdout.write("\x1b[2J\x1b[H" + box(editor));
  process.stdin.setRawMode(true);
  process.stdout.write("\x1b[?2004h"); draw();
  let input = "";
  process.stdin.on("data", chunk => {
    input += chunk.toString();
    for (;;) {
      const open = "\x1b[200~", close = "\x1b[201~";
      const end = input.startsWith(open) ? input.indexOf(close) : -1;
      if (input.startsWith(open) && end < 0) break;
      if (end >= 0) { typed += input.slice(open.length, end).replaceAll("\r", "\n"); input = input.slice(end + close.length); editor = "[Pasted text #1 +" + typed.split("\n").length + " lines]"; draw(); continue; }
      if (!input.startsWith("\r")) break;
      input = input.slice(1);
      if (!typed) continue;
      if (swallow > 0) { swallow--; continue; }
      const text = typed; typed = ""; editor = ""; draw();
      publish(text);
    }
  });
}
setInterval(() => {}, 3600000);
