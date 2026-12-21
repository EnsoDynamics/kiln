// Exploration script — not part of the main program.
// Question: Kiln's development-delivery checks need, for each command a session ran, the command,
// its working folder, call/result times, the outcome and the output. Over `agy acp`, what do a
// run_command tool_call and its tool_call_update carry (cwd? exit code? output?), does a command run
// by a subagent appear in the stream at all, and does Antigravity's own conversation folder
// (brain/<conversation>/.system_generated/...) record the subagent's command instead?
//
//   node scripts/exploration/explore-antigravity-command-evidence.mjs [basic|long]
//        [--model gemini-4-hydrogen] [--effort low] [--agy <path to agy>] [--brain <Antigravity brain folder>]
//
// `long`: a command of about 20 s (past the tool's WaitMsBeforeAsync), once at the agent's default wait
// and once with a 60 s wait: does its exit code reach the original toolCallId, and how? Also a second
// throwaway repository added with `--add-dir`: which folder do commands start in, and a `cd` into it.
// `basic` (default): works in a throwaway git repository in the temp folder with a `pkg` subfolder: the main agent runs
// `pwd`, then `cd pkg` and `pwd` as separate commands (does the folder carry over?), then a script in
// `pkg` that prints its folder and exits 3, then asks a subagent to run a marked command in `pkg`.
// Prints one JSON line per action and update (every field, local paths scrubbed), then the
// conversation folders written during the run, their files, and every record of each conversation's
// transcript_full.jsonl with long strings shortened. Reads only conversation logs, never credentials or
// settings. Deletes the repository and stops the program it started. Uses the signed-in account's
// included allowance: one model turn.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const model = opt("model", "gemini-4-hydrogen"); const effort = opt("effort", "low"); const agy = opt("agy", "agy");
const brain = opt("brain", join(homedir(), ".gemini", "antigravity-cli", "brain"));
const marker = "SUBAGENT_MARK_4417"; const scenario = args[0] === "long" ? "long" : "basic";
const root = realpathSync(mkdtempSync(join(tmpdir(), "agy-evidence-")));
const git = (...a) => execFileSync("git", ["-C", root, ...a], { stdio: "ignore" });
git("init", "-q"); mkdirSync(join(root, "pkg"));
writeFileSync(join(root, "pkg", "check.sh"), "#!/bin/bash\necho \"folder: $(pwd)\"\necho \"check failed on purpose\" >&2\nexit 3\n", { mode: 0o755 });
writeFileSync(join(root, "slow.sh"), "#!/bin/bash\necho \"slow start\"\nsleep 20\necho \"slow done code 6182\"\nexit 5\n", { mode: 0o755 });
git("add", "."); git("-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-qm", "start");
const other = realpathSync(mkdtempSync(join(tmpdir(), "agy-evidence-other-"))); mkdirSync(join(other, "sub"));
execFileSync("git", ["-C", other, "init", "-q"], { stdio: "ignore" });
const prompts = {};
prompts.long = [
  "Do these steps in order, each as its own command. Run every command yourself, never in a subagent.",
  "1. Run ./slow.sh and wait for it to finish; it takes about 20 seconds and is expected to exit with a non-zero code. Report its exit code.",
  "2. Run ./slow.sh again, this time with your command tool's WaitMsBeforeAsync set to 60000, and report its exit code.",
  "3. Run `pwd`.",
  `4. Run \`cd ${other}/sub && pwd\`.`,
  "Then say done.",
].join("\n");
prompts.basic = [
  "Do these steps in order, each as its own command.",
  "1. Run `pwd` yourself.",
  "2. Run `cd pkg` yourself as a command on its own, then run `pwd` yourself as a separate command.",
  "3. Run `cd pkg && ./check.sh` yourself. It is expected to fail; that is fine.",
  `4. Use a subagent to run \`cd pkg && echo ${marker} && pwd\` and report what it printed. Do not run that command yourself.`,
  "Then say done.",
].join("\n");
const prompt = prompts[scenario];
const scrub = (v) => JSON.stringify(v ?? null).replaceAll(other, "<other>").replaceAll(root, "<repo>").replace(/\/(?:Users|home)\/[^/"\\]+/g, "~").replace(/(?:\/private)?\/var\/folders\/[^"\\]*/g, "<temp>").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>");
let t0 = Date.now();
const out = (kind, data) => console.log(`{"t":${((Date.now() - t0) / 1000).toFixed(1)},"${kind}":${scrub(data).slice(0, 6000)}}`);
const started = Date.now();
const child = spawn(agy, ["acp", ...(scenario === "long" ? ["--add-dir", other] : [])], { cwd: root, stdio: ["pipe", "pipe", "ignore"] });
let id = 0; const waiting = new Map(); let text = "";
const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const call = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); send({ id: n, method, params }); });
const flush = () => { if (text) out("message", text); text = ""; };
createInterface({ input: child.stdout }).on("line", (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (m.id !== undefined && !m.method) { waiting.get(m.id)?.(m.error ? { error: m.error } : m.result); return; }
  if (m.method === "session/request_permission") {
    flush(); out("permission_request", m.params);
    send({ id: m.id, result: { outcome: { outcome: "selected", optionId: m.params.options.find((o) => o.kind === "reject_once").optionId } } }); return;
  }
  if (m.id !== undefined) { out("other_request", m.method); send({ id: m.id, error: { code: -32601, message: "unsupported" } }); return; }
  const u = m.params?.update; if (!u) return;
  if (u.sessionUpdate === "agent_message_chunk") { text += u.content?.text ?? ""; return; }
  if (u.sessionUpdate === "agent_thought_chunk") return;
  flush();
  if (["tool_call", "tool_call_update"].includes(u.sessionUpdate)) out(u.sessionUpdate, u);
  else if (!["available_commands_update", "usage_update", "session_info_update", "config_option_update", "current_mode_update"].includes(u.sessionUpdate)) out(u.sessionUpdate, u);
});
const limit = setTimeout(() => { out("gave_up", null); child.kill(); }, 600_000);
const init = await call("initialize", { protocolVersion: 1, clientCapabilities: {} });
const created = await call("session/new", { cwd: root, mcpServers: [] });
const sessionId = created.sessionId;
for (const [configId, value] of [["model", model], ["thought_level", effort], ["mode", "auto"]]) {
  const r = await call("session/set_config_option", { sessionId, configId, value });
  out("set", { configId, value, now: r?.configOptions?.find((o) => o.id === configId)?.currentValue, error: r?.error });
}
t0 = Date.now(); out("prompt", prompt);
const end = await call("session/prompt", { sessionId, prompt: [{ type: "text", text: prompt }] });
flush(); out("turn_end", end); out("version", init?.agentInfo?.version);
clearTimeout(limit); child.stdin.end();
await new Promise((resolve) => { if (child.exitCode !== null) resolve(); child.on("exit", resolve); setTimeout(() => { child.kill(); }, 15000).unref(); });

// Conversation folders written during the run; the main one is named by the ACP session ID.
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
const recent = readdirSync(brain).filter((d) => statSync(join(brain, d)).mtimeMs >= started);
out("conversation_folders", recent.map((d) => (d === sessionId ? "main " : "other ") + d));
for (const d of recent) {
  for (const file of walk(join(brain, d))) {
    let body; try { body = readFileSync(file, "utf8"); } catch { continue; }
    out("file", { conversation: d === sessionId ? "main" : d, path: relative(join(brain, d), file), bytes: body.length, mentionsMarker: body.includes(marker) });
    if (!file.endsWith("logs/transcript_full.jsonl")) continue;
    const short = (v) => typeof v === "string" ? v.slice(0, 400) : Array.isArray(v) ? v.map(short) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, short(x)])) : v;
    for (const line of body.split("\n")) {
      let rec; try { rec = JSON.parse(line.replaceAll(other, "<other>").replaceAll(root, "<repo>")); } catch { continue; }
      out("record", { conversation: d === sessionId ? "main" : "subagent", record: short(rec) });
    }
  }
}
rmSync(root, { recursive: true, force: true }); rmSync(other, { recursive: true, force: true });
