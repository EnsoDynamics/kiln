// Controlled native terminal for build/recovery integration, paired with real Cursor qualification.
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
const args = process.argv.slice(2);
const arg = name => args[args.indexOf(name) + 1];
const root = process.env.KILN_CURSOR_TEST_ROOT;
// The passive /usage read opens Cursor in ask mode in a disposable workspace outside the test root.
// It shows the panel the test wrote to cursor-usage-panel.txt; with none, it exits, so usage reads as unknown.
if (arg("--mode") === "ask" && !args.includes("--model")) {
  const panel = join(root ?? "", "cursor-usage-panel.txt");
  if (!root || !existsSync(panel)) process.exit(1);
  let typed = "", shown = "Ask anything";
  const draw = () => process.stdout.write("\x1b[2J\x1b[H" + shown + "\n");
  process.stdin.setRawMode(true); draw();
  process.stdin.on("data", chunk => {
    for (const key of chunk.toString()) {
      if (key === "\r" && typed === "/usage") shown = readFileSync(panel, "utf8");
      else if (key !== "\r") { typed += key; if (typed === "/usage") shown = "/usage    Monthly plan and on-demand usage"; }
      draw();
    }
  });
  setInterval(() => {}, 3600000);
  await new Promise(() => {});
}
if (!root || !process.cwd().startsWith(root + "/")) throw Error("This fixture requires its private test workspace.");
const resume = args.includes("--resume");
const chat = resume ? arg("--resume") : randomUUID();
const profile = process.env.CURSOR_CONFIG_DIR;
const model = arg("--model");
// The native CLI refuses a model the account no longer offers before it opens any conversation.
if (existsSync(join(root, "cursor-scenario.json")) && JSON.parse(readFileSync(join(root, "cursor-scenario.json"), "utf8")).refuseModel) {
  await new Promise(() => process.stdout.write("Cannot use this model: " + model + ". Available models: auto, composer-2.5\n", () => process.exit(1)));
}
const transcript = join(process.env.HOME, ".cursor/projects/fixture/agent-transcripts", chat, chat + ".jsonl");
mkdirSync(dirname(transcript), { recursive: true });
// The native CLI saves a prompt with its whitespace normalized, as recorded on 2026.11.22-e9042b2:
// a carriage return becomes a line break, a tab two spaces, and a run of blank lines one.
const saved = text => text.replace(/\r/g, "\n").replace(/\t/g, "  ").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
const publish = async prompt => {
  const previous = existsSync(transcript) ? readFileSync(transcript, "utf8").trim().split("\n").map(JSON.parse).filter(row => row.role) : [];
  const scenario = JSON.parse(readFileSync(join(root, "cursor-scenario.json"), "utf8"));
  if (scenario.resetInSeconds) {
    scenario.error += " Resets at " + new Date(Date.now() + 1000 * scenario.resetInSeconds).toISOString();
    delete scenario.resetInSeconds;
  }
  if (!resume && scenario.preparationRelease) {
    if (!existsSync(scenario.preparationRelease)) {
      setTimeout(() => publish(prompt), 50);
      return;
    }
    const { hooks } = JSON.parse(readFileSync(join(arg("--plugin-dir"), "hooks/hooks.json"), "utf8"));
    const generation = randomUUID();
    for (const command of ["git diff --quiet HEAD && git rev-parse HEAD && ./validate", 'touch "$KILN_TEST_REPAIR"', "git diff --quiet HEAD && git rev-parse HEAD && ./validate"]) {
      const event = { conversation_id: chat, generation_id: generation, tool_name: "Shell", tool_use_id: randomUUID(), cwd: process.cwd(), tool_input: { command } };
      const hook = (name, extra) => execFileSync("/bin/sh", ["-c", hooks[name][0].command], { input: JSON.stringify({ ...event, ...extra, hook_event_name: name }) });
      hook("preToolUse", {});
      const result = spawnSync("sh", ["-c", command], { encoding: "utf8" });
      hook(result.status === 0 ? "postToolUse" : "postToolUseFailure", { tool_output: JSON.stringify({ exitCode: result.status, stdout: result.stdout, stderr: result.stderr }) });
    }
  }
  if (scenario.audit && prompt.includes("Pinned CLI:")) {
    const { auditReportFixture } = await import("./audit-report-fixture.mjs");
    await auditReportFixture({ prompt, toolCall: () => randomUUID(), toolResult: () => {} });
  }
  appendFileSync(join(root, "cursor-turns.jsonl"), JSON.stringify({ chat, model, prompt, cwd: process.cwd(), resume }) + "\n");
  const rows = [...previous, { role: "user", message: { content: [{ type: "text", text: "<user_query>\n" + saved(prompt) + "\n</user_query>" }] } },
    { role: "assistant", message: { content: [{ type: "text", text: scenario.finalText ?? "Fixture build progress." }] } }, { type: "turn_ended", ...scenario }];
  if (scenario.exitAfterInput) rows.splice(-2);
  writeFileSync(transcript, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  if (scenario.exitAfterInput) setTimeout(() => process.exit(1), 600);
};
// Live control: a scripted turn whose tools pass through the attempt plugin's hooks, with the
// native follow-up queue. A message pasted while a generation runs waits in the queue and is
// submitted when that generation ends, as the native CLI does; Enter with text in the editor
// submits it. `cursor-tools.jsonl` records what each tool call came to.
//   live: { tools: [{ command, waitFor?, repeatPre? } | { confirm: true | file } | { task: [{ command, waitFor? }], unended? } | { stray: true }], afterInstruction?: [{ command }], preSubmit?: true, swallowEnter?: 1, editor?: "typed", dropFollowUp?: true, delegateUnsaved?: true }
const scenarioNow = () => JSON.parse(readFileSync(join(root, "cursor-scenario.json"), "utf8"));
async function live(prompt, first) {
  const rule = glyph => " " + glyph.repeat(60);
  const { hooks } = JSON.parse(readFileSync(join(arg("--plugin-dir"), "hooks/hooks.json"), "utf8"));
  const hook = (name, event) => {
    const result = spawnSync("/bin/sh", ["-c", hooks[name][0].command], { input: JSON.stringify({ conversation_id: chat, model: "claude-opus-4-8", hook_event_name: name, ...event }), encoding: "utf8" });
    return result.status === 0 ? JSON.parse(result.stdout || "{}") : { blocked: true };
  };
  const record = row => appendFileSync(join(root, "cursor-tools.jsonl"), JSON.stringify({ chat, ...row }) + "\n");
  const rows = existsSync(transcript) ? readFileSync(transcript, "utf8").trim().split("\n").map(JSON.parse).filter(row => row.role) : [];
  const save = ended => writeFileSync(transcript, [...rows, ...(ended ? [{ type: "turn_ended", status: ended }] : [])].map(row => JSON.stringify(row)).join("\n") + "\n");
  const say = text => rows.push({ role: "assistant", message: { content: [{ type: "text", text }] } });
  let begun = first;
  let typed = ""; let queued; let running = false; let swallow = scenarioNow().live.swallowEnter ?? 0;
  let menu = ""; let confirmed;
  const draw = () => process.stdout.write("\x1b[2J\x1b[H" + menu + (queued ? " ┌─ follow-ups ─────┐\n │ ○ " + queued + "\n └─ enter steer ─┘\n" : "") + rule("▄") + "\n  " + (typed || (scenarioNow().live.editor === "typed" ? "a draft the person typed" : "→ Add a follow-up")) + "\n" + rule("▀") + "\n");
  async function generation(text, tools, instruction) {
    running = true; draw();
    const scenario = scenarioNow();
    const id = randomUUID();
    if (scenario.live.preSubmit && hook("beforeSubmitPrompt", { generation_id: id, prompt: text, model: "claude-opus-4-8-thinking-high", workspace_roots: [process.cwd()] }).blocked) { record({ generation: id, outcome: "prompt_blocked" }); running = false; draw(); return; }
    appendFileSync(join(root, "cursor-turns.jsonl"), JSON.stringify({ chat, model, prompt: text, cwd: process.cwd(), resume, ...(instruction ? { instruction: true } : {}) }) + "\n");
    rows.push({ role: "user", message: { content: [{ type: "text", text: "<timestamp>fixture</timestamp>\n<user_query>\n" + saved(text) + "\n</user_query>" }] } });
    save();
    let held = false;
    for (const tool of tools) {
      // Cursor's own confirmation for its file delete tool, which waits for a person.
      // `confirm` names the file, relative to the workspace or absolute; y deletes it, as the native menu does.
      if (tool.confirm) {
        const file = tool.confirm === true ? "scratch.txt" : tool.confirm;
        const event = { generation_id: id, tool_name: "Delete", tool_use_id: randomUUID(), tool_input: { file_path: resolve(process.cwd(), file) } };
        if (hook("preToolUse", event).permission === "deny") { record({ generation: id, command: "Delete", outcome: "denied" }); continue; }
        // `menuFile` names a different file in the menu; `confirmDelay` keeps the menu drawn that long after y.
        menu = " Delete file: " + (tool.menuFile ?? file) + "\n Delete this file?\n  → Delete (y)\n    Keep (n)\n"; draw();
        await new Promise(resolve => { confirmed = resolve; });
        if (tool.confirmDelay) await new Promise(resolve => setTimeout(resolve, tool.confirmDelay));
        menu = ""; draw();
        hook("postToolUse", { ...event, tool_output: "{}" });
        rows.push({ role: "assistant", message: { content: [{ type: "tool_use", name: "Delete", input: event.tool_input }] } }); save();
        record({ generation: id, command: "Delete", outcome: "deleted" });
        continue;
      }
      // A tool event from a conversation this chat never started, with no Task open.
      if (tool.stray) { const other = randomUUID(); const admitted = hook("preToolUse", { conversation_id: other, session_id: other, generation_id: other, tool_name: "Shell", tool_use_id: randomUUID(), cwd: "", tool_input: { command: "stray", cwd: "" } }); record({ generation: other, command: "stray", outcome: admitted.blocked ? "blocked" : admitted.permission === "deny" ? "denied" : "ran" }); continue; }
      if (tool.task) {
        // A delegate: the parent's Task, then the child's own tools under the child's conversation,
        // whose ID is also its generation's, saved beside the parent's as subagents/<ID>.jsonl.
        const task = { generation_id: id, tool_name: "Task", tool_use_id: randomUUID(), tool_input: { description: "fixture delegate" } };
        if (hook("preToolUse", task).permission === "deny") { record({ generation: id, command: "Task", outcome: "denied" }); continue; }
        const child = randomUUID();
        // The native CLI saves the child's file a few seconds after its first tool; `delegateUnsaved` never saves it.
        const childFile = join(dirname(transcript), "subagents", child + ".jsonl");
        const saveChild = () => { if (scenario.live.delegateUnsaved || existsSync(childFile)) return; mkdirSync(dirname(childFile), { recursive: true }); writeFileSync(childFile, JSON.stringify({ role: "user", message: { content: [{ type: "text", text: "fixture delegate" }] } }) + "\n"); };
        for (const step of tool.task) {
          if (step.waitFor) while (!existsSync(step.waitFor)) await new Promise(resolve => setTimeout(resolve, 40));
          const event = { conversation_id: child, session_id: child, generation_id: child, model: "claude-opus-4-8", tool_name: "Shell", tool_use_id: randomUUID(), cwd: "", tool_input: { command: step.command, cwd: "" } };
          const admitted = hook("preToolUse", event);
          if (admitted.blocked || admitted.permission === "deny") { record({ generation: child, command: step.command, outcome: admitted.blocked ? "blocked" : "denied", notice: admitted.user_message, delegate: true }); continue; }
          hook("postToolUse", { ...event, tool_output: JSON.stringify({ exitCode: 0, output: "" }) });
          record({ generation: child, command: step.command, outcome: "ran", delegate: true });
          saveChild();
        }
        // `unended`: the delegate returns to the parent but its transcript gets no end row, as a
        // delegate Cursor cut off when Kiln refused its tool under Pause now.
        if (existsSync(childFile) && !tool.unended) appendFileSync(childFile, JSON.stringify({ type: "turn_ended", status: "success" }) + "\n");
        hook("postToolUse", { ...task, tool_output: JSON.stringify({ status: "success", agentId: child }) });
        rows.push({ role: "assistant", message: { content: [{ type: "tool_use", name: "Task", input: task.tool_input }] } }); save();
        record({ generation: id, command: "Task", outcome: "ran" });
        continue;
      }
      const event = { generation_id: id, tool_name: "Shell", tool_use_id: randomUUID(), cwd: "", tool_input: { command: tool.command, cwd: "" } };
      const admitted = hook("preToolUse", event);
      // The native CLI shows the model only a refusal's user_message, as "Rejected: <user_message>".
      if (admitted.blocked || admitted.permission === "deny") {
        record({ generation: id, command: tool.command, outcome: admitted.blocked ? "blocked" : "denied", notice: admitted.user_message });
        if (!admitted.blocked) hook("postToolUseFailure", { ...event, failure_type: "error", error_message: "Rejected" });
        say("That step was held, so I am stopping here."); held = true; break;
      }
      if (tool.waitFor) while (!existsSync(tool.waitFor)) await new Promise(resolve => setTimeout(resolve, 40));
      // The native CLI can ask again for the same call after reviewing it (`repeatPre`).
      if (tool.repeatPre) {
        const again = hook("preToolUse", event);
        if (again.blocked || again.permission === "deny") { record({ generation: id, command: tool.command, outcome: again.blocked ? "blocked" : "denied", notice: again.user_message }); hook("postToolUseFailure", { ...event, failure_type: "error", error_message: "Rejected" }); continue; }
      }
      const after = hook("postToolUse", { ...event, tool_output: JSON.stringify({ exitCode: 0, output: "" }) });
      // The native CLI saves a step's row once the step has completed.
      rows.push({ role: "assistant", message: { content: [{ type: "tool_use", name: "Shell", input: { command: tool.command } }] } }); save();
      record({ generation: id, command: tool.command, outcome: "ran", ...(after.additional_context ? { notice: after.additional_context } : {}) });
    }
    if (scenario.audit && text.includes("Pinned CLI:")) {
      const { auditReportFixture } = await import("./audit-report-fixture.mjs");
      await auditReportFixture({ prompt: text, toolCall: () => randomUUID(), toolResult: () => {} });
    }
    if (!held) say(instruction ? "Instruction received." : "Fixture build progress.");
    save(scenario.status ?? "success");
    running = false; draw();
    // The native queue submits its follow-up once the generation before it has ended.
    if (queued && !scenarioNow().live.dropFollowUp) { const next = queued; queued = undefined; setTimeout(() => generation(next, scenarioNow().live.afterInstruction ?? [], true), 300); }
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
      if (menu && input.startsWith("y")) { input = input.slice(1); const answer = confirmed; confirmed = undefined; answer?.(); continue; }
      if (!input.startsWith("\r")) break;
      input = input.slice(1);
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
if (existsSync(join(root, "cursor-scenario.json")) && scenarioNow().live) {
  if (resume) {
    if (!existsSync(transcript)) throw Error("Saved conversation missing");
    live(args.at(-1), true);
  } else {
    const [modelId, suffix] = model.split("[");
    const parameters = suffix.slice(0, -1).split(",").map(pair => { const [id, value] = pair.split("="); return { id, value }; });
    writeFileSync(join(profile, "cli-config.json"), JSON.stringify({ selectedModel: { modelId, parameters } }));
    const config = JSON.parse(readFileSync(join(arg("--plugin-dir"), "hooks/hooks.json"), "utf8"));
    execFileSync("/bin/sh", ["-c", config.hooks.sessionStart[0].command], { input: JSON.stringify({ hook_event_name: "sessionStart", conversation_id: chat, model: "claude-opus-4-8-thinking-high", workspace_roots: [process.cwd()] }) });
    // The first prompt arrives as an ordinary paste into the idle editor.
    await live(undefined, false);
  }
} else if (resume) {
  if (!existsSync(transcript)) throw Error("Saved conversation missing");
  publish(args.at(-1));
} else {
  const [modelId, suffix] = model.split("[");
  const parameters = suffix.slice(0, -1).split(",").map(pair => { const [id, value] = pair.split("="); return { id, value }; });
  writeFileSync(join(profile, "cli-config.json"), JSON.stringify({ selectedModel: { modelId, parameters } }));
  const config = JSON.parse(readFileSync(join(arg("--plugin-dir"), "hooks/hooks.json"), "utf8"));
  execFileSync("/bin/sh", ["-c", config.hooks.sessionStart[0].command], { input: JSON.stringify({ hook_event_name: "sessionStart", conversation_id: chat, model: "claude-opus-4-8-thinking-high", workspace_roots: [process.cwd()] }) });
  // The native editor: a long paste shows as one collapsed entry, and an Enter that arrives with
  // the paste can be lost with it (`launchSwallowEnter` such Enters), leaving the prompt unsent.
  const rule = glyph => " " + glyph.repeat(60);
  let typed = ""; let editor = "→ Plan, search, build anything"; let swallow = existsSync(join(root, "cursor-scenario.json")) ? JSON.parse(readFileSync(join(root, "cursor-scenario.json"), "utf8")).launchSwallowEnter ?? 0 : 0;
  const draw = () => process.stdout.write("\x1b[2J\x1b[H" + rule("▄") + "\n  " + editor + "\n" + rule("▀") + "\n");
  process.stdin.setRawMode(true);
  process.stdout.write("\x1b[?2004h"); draw();
  let input = "";
  process.stdin.on("data", chunk => {
    input += chunk.toString();
    for (;;) {
      const open = "\x1b[200~", close = "\x1b[201~";
      const end = input.startsWith(open) ? input.indexOf(close) : -1;
      if (input.startsWith(open) && end < 0) break;
      if (end >= 0) { typed += input.slice(open.length, end).replaceAll("\r", "\n"); input = input.slice(end + close.length); editor = "→ [Pasted text #1 +" + typed.split("\n").length + " lines]"; draw(); continue; }
      if (!input.startsWith("\r")) break;
      input = input.slice(1);
      if (!typed) continue;
      if (swallow > 0) { swallow--; continue; }
      const text = typed; typed = ""; editor = "→ Add a follow-up"; draw();
      publish(text);
    }
  });
}
setInterval(() => {}, 3600000);
