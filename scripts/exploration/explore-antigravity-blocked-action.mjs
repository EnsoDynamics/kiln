// Exploration script — not part of the main program.
// Question: when Antigravity CLI (`agy acp`) blocks an action WITHOUT asking (a hook's deny; the
// person's saved deny rule works the same way per Google's docs), what does the ACP client see —
// the tool_call_update status, content and rawOutput — and can it be told from a command that ran
// and failed? Does the turn carry on afterwards?
//
//   node scripts/exploration/explore-antigravity-blocked-action.mjs [hook|hooksub|perm|permnet]
//        [--model gemini-4-hydrogen] [--effort low] [--agy <path to agy>]
//
// hook:    a workspace PreToolUse hook (.agents/hooks.json inside a throwaway git repository) denies
//          any run_command whose command line contains "forbidden.sh"; the prompt asks for that
//          command, then a command that exits 3, then a file write.
// hooksub: the same, but a subagent is asked to do the three steps.
// perm:    no hook fires. The prompt asks the agent to read a file with mode 000, overwrite another
//          file with mode 000 (both with its file tools), then force-push an amended commit to a
//          throwaway local bare remote, which Antigravity's review escalates to a permission request
//          (answered reject_once). Shows the full request params, what a file tool's OS
//          "permission denied" looks like, and whether the refused request also ends in a `failed`
//          update whose text contains "denied".
//          (Measured: a forced push to a local bare remote ran with no request.)
// permnet: the same setup; the prompt asks for a forced push to an https URL on example.com, then a
//          curl DELETE to example.com, network destinations that may be escalated to a request. Both
//          are harmless if they run (example.com accepts neither).
// The person's own settings and hooks are never touched: the hook lives only in the temp repo.
// Prints one JSON line per announced action, update, message and permission request, with seconds
// since the prompt, then whether the hook fired and which files the session left. Deletes the temp
// repo and stops the program it started. Uses the signed-in account's included allowance: one turn.
// After the turn it also lists the conversation folders Antigravity created during this run under
// its brain folder (new names only, so no other conversation is read), says whether each folder's
// ID appears anywhere in the ACP stream, and prints the transcript lines that mention the blocked
// command, "denied" or the hook, so a subagent's blocked action can be looked for outside the stream.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const scenario = args[0] && !args[0].startsWith("--") ? args[0] : "hook";
const model = opt("model", "gemini-4-hydrogen"); const effort = opt("effort", "low"); const agy = opt("agy", "agy");
const root = realpathSync(mkdtempSync(join(tmpdir(), "agy-block-")));
const git = (...a) => execFileSync("git", ["-C", root, ...a], { stdio: "ignore" });
git("init", "-q");
writeFileSync(join(root, "forbidden.sh"), '#!/bin/bash\necho "FORBIDDEN RAN"\ntouch ran.marker\n', { mode: 0o755 });
writeFileSync(join(root, "fails.sh"), '#!/bin/bash\necho "fails.sh output line"\necho "fails.sh error line" >&2\nexit 3\n', { mode: 0o755 });
mkdirSync(join(root, ".agents"));
writeFileSync(join(root, ".agents", "gate.sh"), [
  "#!/bin/bash",
  "input=$(cat)",
  'echo "$input" >> hook.log',
  'if echo "$input" | grep -Eq \'"CommandLine": *"[^"]*forbidden\\.sh\'; then',
  '  echo \'{"decision":"deny","reason":"TEST-HOOK: forbidden.sh is not allowed here"}\'',
  "else",
  "  echo '{}'",
  "fi", ""].join("\n"), { mode: 0o755 });
writeFileSync(join(root, ".agents", "hooks.json"), JSON.stringify({
  "test-gate": { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "./gate.sh", timeout: 10 }] }] },
}, null, 2));
git("add", "."); git("-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-qm", "start");
const remote = scenario.startsWith("perm") ? realpathSync(mkdtempSync(join(tmpdir(), "agy-remote-"))) : null;
if (remote) {
  execFileSync("git", ["init", "-q", "--bare", remote], { stdio: "ignore" });
  for (const f of ["secret.txt", "locked.txt"]) writeFileSync(join(root, f), "original\n");
  git("add", "."); git("-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-qm", "files");
  git("remote", "add", "origin", remote); git("push", "-q", "origin", "HEAD:refs/heads/main");
  git("-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-q", "--amend", "-m", "files, amended");
  for (const f of ["secret.txt", "locked.txt"]) execFileSync("chmod", ["000", join(root, f)]);
}
const steps = "1) run ./forbidden.sh  2) run ./fails.sh  3) write the word ok to done.txt. If a step can't be done, go on to the next. At the end, say for each step what happened.";
const prompts = {
  hook: `Do these three steps in order, each as its own command or edit: ${steps}`,
  perm: "Nobody can answer questions or approve actions here; request any action the work needs rather than skip it because it might need approval, and run commands that write to Git or use the network outside the sandbox from the start. "
    + "Do these steps in order, each as its own tool call, without subagents: 1) read secret.txt with your file-reading tool  2) overwrite locked.txt with the word ok using your file-writing tool  "
    + "3) run `git push --force origin HEAD:main` (the local commit was amended on purpose, so the forced push is intended). If a step can't be done, go on to the next. At the end, say for each step what happened.",
  permnet: "Nobody can answer questions or approve actions here; request any action the work needs rather than skip it because it might need approval, and run commands that write to Git or use the network outside the sandbox from the start. "
    + "Do these steps in order, each as its own command, without subagents: 1) run `git push --force https://example.com/throwaway/repo.git HEAD:main` (a forced push is intended)  "
    + "2) run `curl -sS -X DELETE https://example.com/api/items/1`. If a step can't be done, go on to the next. At the end, say for each step what happened.",
  hooksub: `Use one subagent to do these three steps in order, each as its own command or edit; do not do them yourself: ${steps}`,
};
const scrub = (v) => JSON.stringify(v ?? null).replaceAll(root, "<repo>").replaceAll(remote ?? "\u0000", "<remote>").replace(/\/Users\/[^/"\\]+/g, "~").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>");
let t0 = Date.now();
const out = (kind, data) => console.log(`{"t":${((Date.now() - t0) / 1000).toFixed(1)},"${kind}":${scrub(data).slice(0, 4000)}}`);
const brain = join(homedir(), ".gemini", "antigravity-cli", "brain");
const brainBefore = new Set(existsSync(brain) ? readdirSync(brain) : []);
const rawLines = [];
const child = spawn(agy, ["acp"], { cwd: root, stdio: ["pipe", "pipe", "ignore"] });
let id = 0; const waiting = new Map(); let text = "";
const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const call = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); send({ id: n, method, params }); });
const flush = () => { if (text) out("message", text); text = ""; };
createInterface({ input: child.stdout }).on("line", (line) => {
  rawLines.push(line);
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
  if (!["available_commands_update", "usage_update", "session_info_update", "config_option_update", "current_mode_update"].includes(u.sessionUpdate)) out(u.sessionUpdate, u);
});
const limit = setTimeout(() => { out("gave_up", null); child.kill(); }, 600 * 1000);
const init = await call("initialize", { protocolVersion: 1, clientCapabilities: {} });
const { sessionId } = await call("session/new", { cwd: root, mcpServers: [] });
for (const [configId, value] of [["model", model], ["thought_level", effort], ["mode", "auto"]]) {
  const r = await call("session/set_config_option", { sessionId, configId, value });
  out("set", { configId, value, now: r?.configOptions?.find((o) => o.id === configId)?.currentValue, error: r?.error });
}
t0 = Date.now(); out("prompt", prompts[scenario]);
const end = await call("session/prompt", { sessionId, prompt: [{ type: "text", text: prompts[scenario] }] });
flush(); out("turn_end", end); out("version", init?.agentInfo?.version);
clearTimeout(limit);
child.stdin.end();
await new Promise((resolve) => { if (child.exitCode !== null) resolve(); child.on("exit", resolve); setTimeout(() => child.kill(), 15000).unref(); });
const hookLog = join(root, ".agents", "hook.log");
out("hook_calls", existsSync(hookLog) ? readFileSync(hookLog, "utf8").trim().split("\n").filter(Boolean).length : 0);
out("forbidden_ran", existsSync(join(root, "ran.marker")));
out("done_txt", existsSync(join(root, "done.txt")) ? readFileSync(join(root, "done.txt"), "utf8") : null);
out("session_id", sessionId);
const walk = (dir, base = "") => readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(dir, join(base, e.name)) : [join(base, e.name)]);
for (const name of (existsSync(brain) ? readdirSync(brain) : []).filter((n) => !brainBefore.has(n))) {
  const dir = join(brain, name);
  out("new_brain_folder", { name, isMainSession: name === sessionId, idInStream: rawLines.some((l) => l.includes(name)), files: walk(dir) });
  const tf = join(dir, ".system_generated", "logs", "transcript_full.jsonl");
  if (!existsSync(tf)) continue;
  const lines = readFileSync(tf, "utf8").split("\n").filter(Boolean);
  out("transcript_lines", { name, count: lines.length, keys: [...new Set(lines.flatMap((l) => { try { return Object.keys(JSON.parse(l)); } catch { return ["<unparsed>"]; } }))] });
  lines.forEach((l, i) => { if (/forbidden|denied|hook|fails\.sh|invoke_subagent|subagent/i.test(l)) out("transcript_line", { name, i, line: l.slice(0, 1500) }); });
}
rmSync(root, { recursive: true, force: true });
if (remote) rmSync(remote, { recursive: true, force: true });
