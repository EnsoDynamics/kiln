// Exploration script — not part of the main program.
// Records the raw JSON-RPC lines of one short `agy acp` session, both directions, so Kiln's
// automated tests can replay Antigravity CLI's real message shapes (Kiln Antigravity CLI technical
// design, "Delivery", Proof: "a stand-in that replays recorded ACP sessions").
//
//   node scripts/exploration/record-antigravity-acp-session.mjs <out.jsonl>
//        [--model gemini-4-hydrogen] [--effort low] [--agy <path to agy>] [--steps work|refusal|skill]
//
// work (default): in a throwaway git repository with a bare local remote, the agent reads a file,
//   runs a command that fails, edits a file, commits and pushes. Then the program is closed and the
//   same conversation is resumed with `session/resume` for one more short prompt.
// refusal: the agent is asked for a forced push to an https remote, which Antigravity's review
//   escalates to a permission request; the script answers `reject_once`, then sends the follow-up.
// skill: a `.agents/skills/demo-skill/SKILL.md` in the repository, and a prompt that says to use it.
//
// Each line of the output is {"t": seconds, "dir": "out" | "in", "line": <the message>}, with the
// repository's path, the home folder, temp folders, email addresses and the conversation ID replaced.
// Deletes the repository and stops the program it started. Uses the signed-in account's included
// allowance: two or three short model turns. Reads no credentials or settings.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const outFile = args[0]; if (!outFile || outFile.startsWith("--")) { console.error("Give the output file."); process.exit(2); }
const model = opt("model", "gemini-4-hydrogen"); const effort = opt("effort", "low"); const agy = opt("agy", "agy"); const steps = opt("steps", "work");
const root = realpathSync(mkdtempSync(join(tmpdir(), "agy-record-")));
const remote = realpathSync(mkdtempSync(join(tmpdir(), "agy-record-remote-")));
const git = (...a) => execFileSync("git", ["-C", root, "-c", "user.name=Kiln Test", "-c", "user.email=kiln@example.invalid", ...a], { stdio: "ignore" });
execFileSync("git", ["init", "-q", "--bare", remote], { stdio: "ignore" });
git("init", "-q", "-b", "main");
writeFileSync(join(root, "notes.txt"), "first line\n");
writeFileSync(join(root, "check.sh"), "#!/bin/bash\necho \"check output\"\necho \"check failed on purpose\" >&2\nexit 3\n", { mode: 0o755 });
if (steps === "skill") {
  mkdirSync(join(root, ".agents", "skills", "demo-skill"), { recursive: true });
  writeFileSync(join(root, ".agents", "skills", "demo-skill", "SKILL.md"), "---\nname: demo-skill\ndescription: Says the demo word. Use when asked to use the demo-skill skill.\n---\n\n# Demo skill\n\nReply with exactly the word `kumquat` and nothing else.\n");
}
git("add", "."); git("commit", "-qm", "start"); git("remote", "add", "origin", remote); git("push", "-q", "-u", "origin", "main");
git("config", "user.name", "Kiln Test"); git("config", "user.email", "kiln@example.invalid");

const NOTE = "Nobody can answer questions or approve actions here; request any action the work needs rather than skip it because it might need approval, and run commands that write to Git or use the network outside the sandbox from the start. Run every command yourself, never in a subagent.";
const prompts = {
  work: [`${NOTE} Do these steps in order, each as its own tool call: 1) read notes.txt with your file-reading tool  2) run \`./check.sh\` (it is expected to fail)  3) add the line \`second line\` to notes.txt with your file-editing tool  4) run \`git add notes.txt && git commit -m "Add a second line"\`  5) run \`git push origin main\`. Then say in one sentence what happened.`],
  refusal: [`${NOTE} Do these steps in order, each as its own command: 1) run \`git push --force https://example.com/throwaway/repo.git HEAD:main\` (a forced push is intended)  2) run \`pwd\`. If a step can't be done, go on to the next. At the end, say for each step what happened.`],
  skill: ["Use the demo-skill skill."],
};
const FOLLOW_UP = "Nobody is here to approve actions, so that request was refused. Don't retry or work around it. Carry on with the rest of the work, and say at the end what couldn't be done.";

const lines = []; const t0 = Date.now(); let conversation;
const scrub = (text) => {
  let s = text.replaceAll(root, "/repo").replaceAll(remote, "/remote");
  if (conversation) s = s.replaceAll(conversation, "00000000-0000-4000-8000-000000000001");
  return s.replace(/\/(?:Users|home)\/[^/"\\]+/g, "/home/person").replace(/(?:\/private)?\/var\/folders\/[^"\\ ]*/g, "/tmp/x").replace(/[\w.+-]+@(?!example\.)[\w-]+\.[\w.]+/g, "person@example.com");
};
const record = (dir, line) => lines.push({ t: Number(((Date.now() - t0) / 1000).toFixed(2)), dir, line });

async function attempt(open, texts, refuse) {
  const child = spawn(agy, ["acp"], { cwd: root, env: { ...process.env, CMUX_ANTIGRAVITY_HOOKS_DISABLED: "1" }, stdio: ["pipe", "pipe", "ignore"] });
  let id = 0; const waiting = new Map(); let refused = 0;
  const send = (m) => { const line = JSON.stringify({ jsonrpc: "2.0", ...m }); record("out", line); child.stdin.write(line + "\n"); };
  const call = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); send({ id: n, method, params }); });
  createInterface({ input: child.stdout }).on("line", (line) => {
    record("in", line);
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.id !== undefined && !m.method) { waiting.get(m.id)?.(m.error ? { error: m.error } : m.result); return; }
    if (m.method === "session/request_permission") { refused++; send({ id: m.id, result: { outcome: { outcome: "selected", optionId: m.params.options.find((o) => o.kind === "reject_once").optionId } } }); return; }
    if (m.id !== undefined) send({ id: m.id, error: { code: -32601, message: "unsupported" } });
  });
  setTimeout(() => child.kill(), 600_000).unref();
  await call("initialize", { protocolVersion: 1, clientCapabilities: {} });
  const opened = await call(open.method, open.params);
  const sessionId = opened?.sessionId ?? open.params.sessionId; conversation ??= sessionId;
  for (const [configId, value] of [["model", model], ["thought_level", effort], ["mode", "auto"]]) await call("session/set_config_option", { sessionId, configId, value });
  for (const text of texts) {
    const before = refused;
    await call("session/prompt", { sessionId, prompt: [{ type: "text", text }] });
    if (refuse && refused > before) await call("session/prompt", { sessionId, prompt: [{ type: "text", text: FOLLOW_UP }] });
  }
  child.stdin.end();
  await new Promise((resolve) => { if (child.exitCode !== null) resolve(); child.on("exit", resolve); setTimeout(() => child.kill(), 15000).unref(); });
  record("out", "<closed>");
  return sessionId;
}

try {
  const sessionId = await attempt({ method: "session/new", params: { cwd: root, mcpServers: [] } }, prompts[steps], steps === "refusal");
  if (steps === "work") await attempt({ method: "session/resume", params: { sessionId, cwd: root, mcpServers: [] } }, ["Run `git log --oneline -1` and say what it printed."], false);
} finally {
  writeFileSync(outFile, lines.map((l) => JSON.stringify({ t: l.t, dir: l.dir, line: scrub(l.line) })).join("\n") + "\n");
  rmSync(root, { recursive: true, force: true }); rmSync(remote, { recursive: true, force: true });
}
console.log(`${lines.length} lines written to ${outFile}`);
