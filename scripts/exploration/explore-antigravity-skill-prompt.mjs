// Exploration script — not part of the main program.
// Question: Antigravity has no skill tool; a session opens a skill with read_file of its SKILL.md.
// Kiln's progress steps count a read only when its Path is the skill's file in the `/skills` list.
// Does a plain "Use the <skill> skill ..." prompt make the agent read that file, or does it need
// the opener Codex and Cursor CLI get ("Read and use the installed <skill> skill at `<path>` ...")?
//
//   node scripts/exploration/explore-antigravity-skill-prompt.mjs
//        [--model gemini-4-hydrogen] [--effort low] [--agy <path to agy>]
//
// Works in a throwaway git repository in the temp folder holding a tiny skill in `.agents/skills`
// (a folder Antigravity reads) and a decoy copy of the same name in `.claude/skills` (one it doesn't).
// Prints the `/skills` list for the repository, then runs two short conversations, one per prompt
// form, each in its own `agy acp` program, and prints one JSON line per action, its update and the
// result text (local paths scrubbed). Reads no credentials or settings. Deletes the repository and
// stops the programs it started. Uses the signed-in account's included allowance: two model turns.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const model = opt("model", "gemini-4-hydrogen"); const effort = opt("effort", "low"); const agy = opt("agy", "agy");
const env = { ...process.env, CMUX_ANTIGRAVITY_HOOKS_DISABLED: "1" };
const name = "probe-greeting";
const root = realpathSync(mkdtempSync(join(tmpdir(), "agy-skill-")));
const skill = (marker) => `---\nname: ${name}\ndescription: Writes the probe greeting file. Use when asked to write the probe greeting.\n---\n\n# Probe greeting\n\nWrite a file named greeting.txt in the repository root containing exactly \`${marker}\`, then reply with the word done.\n`;
for (const [folder, marker] of [[".agents", "REAL-7731"], [".claude", "DECOY-2209"]]) {
  mkdirSync(join(root, folder, "skills", name), { recursive: true });
  writeFileSync(join(root, folder, "skills", name, "SKILL.md"), skill(marker));
}
const git = (...a) => execFileSync("git", ["-C", root, ...a], { stdio: "ignore" });
git("init", "-q"); git("add", "."); git("-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-qm", "start");
const scrub = (v) => JSON.stringify(v ?? null).replaceAll(root, "<repo>").replace(/\/(?:Users|home)\/[^/"\\]+/g, "~").replace(/(?:\/private)?\/var\/folders\/[^"\\]*/g, "<temp>").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>");

let listed;
try {
  const raw = execFileSync(agy, ["-p", "/skills", "--output-format", "json"], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
  listed = raw.match(new RegExp(`[^"\\s]*${name}[^"\\s]*SKILL\\.md`, "g")) ?? [];
  console.log(`{"skills_list_paths_for_${name}":${scrub([...new Set(listed)])}}`);
} catch (e) { console.log(`{"skills_list_error":${scrub(String(e.message).slice(0, 300))}}`); }
const skillPath = join(root, ".agents", "skills", name, "SKILL.md");

const task = "Write the probe greeting for this repository. Nobody is watching; don't ask questions.";
const prompts = {
  plain: `Use the ${name} skill to write the probe greeting.\n\n${task}`,
  opener: `Read and use the installed ${name} skill at \`${skillPath}\` for the phase below. Use the published skills unchanged, following their handoffs.\n\n${task}`,
};

async function run(form) {
  let t0 = Date.now();
  const out = (kind, data) => console.log(`{"form":"${form}","t":${((Date.now() - t0) / 1000).toFixed(1)},"${kind}":${scrub(data).slice(0, 3000)}}`);
  rmSync(join(root, "greeting.txt"), { force: true });
  const child = spawn(agy, ["acp"], { cwd: root, env, stdio: ["pipe", "pipe", "ignore"] });
  let id = 0; const waiting = new Map(); let text = "";
  const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  const call = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); send({ id: n, method, params }); });
  const flush = () => { if (text) out("message", text); text = ""; };
  createInterface({ input: child.stdout }).on("line", (line) => {
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.id !== undefined && !m.method) { waiting.get(m.id)?.(m.error ? { error: m.error } : m.result); return; }
    if (m.method === "session/request_permission") {
      flush(); out("permission_request", m.params?.toolCall?.title ?? m.params);
      send({ id: m.id, result: { outcome: { outcome: "selected", optionId: m.params.options.find((o) => o.kind.startsWith("allow")).optionId } } }); return;
    }
    if (m.id !== undefined) { send({ id: m.id, error: { code: -32601, message: "unsupported" } }); return; }
    const u = m.params?.update; if (!u) return;
    if (u.sessionUpdate === "agent_message_chunk") { text += u.content?.text ?? ""; return; }
    if (u.sessionUpdate === "tool_call") { flush(); out("tool_call", { kind: u.kind, title: u.title, rawInput: u.rawInput }); }
    else if (u.sessionUpdate === "tool_call_update" && u.status) { flush(); out("tool_call_update", { status: u.status }); }
  });
  const limit = setTimeout(() => { out("gave_up", null); child.kill(); }, 240_000);
  await call("initialize", { protocolVersion: 1, clientCapabilities: {} });
  const { sessionId } = await call("session/new", { cwd: root, mcpServers: [] });
  for (const [configId, value] of [["model", model], ["thought_level", effort], ["mode", "auto"]]) {
    const r = await call("session/set_config_option", { sessionId, configId, value });
    out("set", { configId, value, now: r?.configOptions?.find((o) => o.id === configId)?.currentValue, error: r?.error });
  }
  t0 = Date.now(); out("prompt", prompts[form]);
  const end = await call("session/prompt", { sessionId, prompt: [{ type: "text", text: prompts[form] }] });
  flush(); out("turn_end", end);
  let greeting = null; try { greeting = execFileSync("cat", [join(root, "greeting.txt")], { encoding: "utf8" }).trim(); } catch { /* no version to record */ }
  out("greeting_file", greeting);
  clearTimeout(limit); child.stdin.end();
  await new Promise((resolve) => { if (child.exitCode !== null) resolve(); child.on("exit", resolve); setTimeout(() => { child.kill(); resolve(); }, 15000).unref(); });
}

try { for (const form of ["plain", "opener"]) await run(form); }
finally { rmSync(root, { recursive: true, force: true }); }
