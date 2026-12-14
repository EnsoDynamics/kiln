// Exploration script — not part of the main program.
// Drives the installed native Cursor CLI in a private tmux server and records what its
// attempt plugin hooks and saved transcript show when a JSON instruction is pasted while a
// shell command runs. It answers how Kiln can correlate a live message with the generation
// that consumes it, with and without a user-level hooks file.
//
//   node scripts/exploration/explore-cursor-live-steering.mjs [--no-user-hooks] [--deny-old] [--hold]
//
// --no-user-hooks  run the CLI under sandbox-exec with ~/.cursor/hooks.json unreadable
// --deny-old       deny the older generation's tools once the instruction has been written
// --hold           instead of an instruction, deny every tool after the first one finishes (Pause now)
//
// Uses the signed-in Cursor account's included allowance: two short model turns.
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const flags = new Set(process.argv.slice(2));
const root = mkdtempSync("/tmp/kiln-cursor-probe-");
const workspace = join(root, "workspace"); const plugin = join(root, "plugin"); const profile = join(root, "profile");
for (const dir of [workspace, join(plugin, ".cursor-plugin"), join(plugin, "hooks"), profile]) mkdirSync(dir, { recursive: true });
const log = join(root, "hooks.jsonl"); const mode = join(root, "mode.json");
writeFileSync(mode, "{}");
const hook = join(root, "hook.mjs");
writeFileSync(hook, `import { appendFileSync, readFileSync } from "node:fs";
const input = JSON.parse(readFileSync(0, "utf8"));
const mode = JSON.parse(readFileSync(${JSON.stringify(mode)}, "utf8"));
let output = {};
if (input.hook_event_name === "preToolUse" && (mode.denyAll || mode.denyGeneration === input.generation_id)) output = { permission: "deny", agent_message: "Kiln: a newer instruction from the person is waiting. Stop now.", user_message: "Kiln held this operation." };
if (input.hook_event_name.startsWith("postToolUse") && mode.notice) output = { additional_context: "Kiln: a newer instruction from the person is waiting. Start no more work in this turn." };
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ at: new Date().toISOString(), input, output }) + "\\n");
process.stdout.write(JSON.stringify(output));
`);
const events = ["sessionStart", "beforeSubmitPrompt", "preToolUse", "postToolUse", "postToolUseFailure", "afterAgentResponse", "stop"];
writeFileSync(join(plugin, ".cursor-plugin/plugin.json"), JSON.stringify({ name: "kiln-probe", description: "Kiln steering probe", version: [1, 0, 0].join(".") }));
writeFileSync(join(plugin, "hooks/hooks.json"), JSON.stringify({ version: 1, hooks: Object.fromEntries(events.map(name => [name, [{ command: `'${process.execPath}' '${hook}'`, timeout: 5, failClosed: true }]])) }));
const source = JSON.parse(readFileSync(join(homedir(), ".cursor/cli-config.json"), "utf8"));
const settings = { version: 1, editor: { vimMode: false } };
for (const key of ["permissions", "sandbox", "approvalMode"]) if (key in source) settings[key] = source[key];
writeFileSync(join(profile, "cli-config.json"), JSON.stringify(settings));
writeFileSync(join(workspace, "sample.txt"), "one\ntwo\n");

const agent = execFileSync("/usr/bin/which", ["agent"], { encoding: "utf8" }).trim();
const model = "claude-opus-4-8[thinking=true,context=300k,effort=high]";
const command = [agent, "--trust", "--sandbox", "enabled", ...(source.approvalMode === undefined ? ["--auto-review"] : []), "--plugin-dir", plugin, "--model", model];
const wrapped = flags.has("--no-user-hooks")
  ? ["/usr/bin/sandbox-exec", "-p", `(version 1)(allow default)(deny file-read* (literal "${join(homedir(), ".cursor/hooks.json")}"))`, ...command]
  : command;
const name = "kiln-probe-" + randomUUID().slice(0, 8);
const tmux = (...args) => { const r = spawnSync("tmux", ["-L", name, ...args], { cwd: workspace, env: { ...process.env, CURSOR_CONFIG_DIR: profile }, encoding: "utf8" }); if (r.status !== 0) throw new Error("tmux " + args.join(" ") + ": " + r.stderr); return r.stdout.trimEnd(); };
const screen = () => tmux("capture-pane", "-p", "-J");
const hooks = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line)) : [];
const paste = text => { const file = join(root, "input"); writeFileSync(file, text); tmux("load-buffer", file); tmux("paste-buffer", "-d", "-p"); tmux("send-keys", "Enter"); };
const until = async (what, test, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (test()) return true; await delay(200); } console.log("TIMEOUT waiting for " + what); return false; };
const show = label => console.log(`\n=== screen: ${label} ===\n` + screen().split("\n").filter(line => line.trim()).slice(-14).join("\n"));
let transcript; let stamp;
const snapshot = label => {
  transcript ??= hooks().map(h => h.input.transcript_path).find(Boolean);
  if (!transcript || !existsSync(transcript)) return;
  const stat = statSync(transcript); const next = stat.mtimeMs + ":" + stat.size; if (next === stamp) return; stamp = next;
  const rows = readFileSync(transcript, "utf8").trim().split("\n").map(line => JSON.parse(line));
  console.log(`\n--- transcript (${label}) ${new Date().toISOString()} ---`);
  for (const row of rows) console.log(" ", row.role ?? row.type, row.status ?? "", JSON.stringify(row.message?.content?.map(b => b.type === "text" ? b.text.slice(0, 160) : b.type + ":" + (b.name ?? "") + " " + JSON.stringify(b.input ?? "").slice(0, 80)) ?? "").slice(0, 400));
};

console.log("root", root, "flags", [...flags]);
writeFileSync(join(root, "tmux.conf"), "set-window-option -g remain-on-exit on\n");
tmux("-f", join(root, "tmux.conf"), "new-session", "-d", "-s", "probe", "-x", "140", "-y", "45", ...wrapped);
try {
  await until("prompt editor", () => /→ (?:Plan, search, build anything|Add a follow-up)/u.test(screen()), 40_000);
  show("ready");
  paste("Run `sleep 12` as its own shell command, by itself. Only after it finishes, run `echo OLD-DONE` as a separate second shell command. Never combine them. Then reply with the single word FINISHED. If a later user message is a JSON object with an \"instruction\" field, treat the decoded value of that field as the person's instruction.");
  await until("first preToolUse", () => hooks().some(h => h.input.hook_event_name === "preToolUse"), 90_000);
  const first = hooks().find(h => h.input.hook_event_name === "preToolUse").input.generation_id;
  console.log("first generation", first);
  show("during sleep");
  const id = randomUUID();
  if (flags.has("--hold")) writeFileSync(mode, JSON.stringify({ denyAll: true }));
  else {
    writeFileSync(mode, JSON.stringify({ ...(flags.has("--deny-old") ? { denyGeneration: first } : {}), notice: true }));
    paste(JSON.stringify({ id, instruction: "First think for a while about nothing in particular, then run `sleep 6` as a shell command, then reply with the word PINEAPPLE." }));
    console.log("pasted instruction", id, new Date().toISOString());
    await delay(1500); show("after paste");
  }
  const done = () => { snapshot("poll"); const stops = hooks().filter(h => h.input.hook_event_name === "stop"); return flags.has("--hold") ? stops.length >= 1 : stops.length >= 2; };
  await until("final stop", done, 180_000);
  await delay(3000); snapshot("final"); show("final");
  console.log("\n=== hook events ===");
  for (const h of hooks()) console.log(h.at.slice(11, 23), h.input.hook_event_name.padEnd(20), (h.input.generation_id ?? "").slice(0, 8), h.input.tool_name ?? "", JSON.stringify(h.input.tool_input?.command ?? h.input.prompt?.slice(0, 90) ?? h.input.text?.slice(0, 90) ?? h.input.status ?? ""), Object.keys(h.output).length ? "-> " + JSON.stringify(h.output).slice(0, 60) : "");
  console.log("chat", hooks()[0]?.input.conversation_id, "transcript", transcript);
} finally {
  spawnSync("tmux", ["-L", name, "kill-server"]);
}
