// Exploration script — not part of the main program.
// Question: while an Antigravity CLI (`agy acp`) session waits on a long-running command, does it
// announce actions that only check on it (status polls, timers, log reads), and how can Kiln tell
// them, and the person's own hook processes, from a real new action, so Pause now doesn't cancel the
// turn and cut off the command being waited for?
//
//   node scripts/exploration/explore-antigravity-long-wait.mjs <scenario> [--model gemini-4-carbon]
//        [--effort low] [--seconds 330] [--cancel-on-poll] [--agy <path to agy>] [--show-options]
//
// Scenarios: chatty (foreground, prints every 20 s), silent (foreground, prints only at the end),
// tests (a test-like run the agent may background itself), background (asked to background it),
// watch (asked to report progress once a minute), subagent / subwatch (a subagent runs it, without
// and with progress reports), shell (detached with nohup), tools / tools2 (the agent lists its own
// waiting and task tools; no tool is called), spawners (a node test run with workers, a command whose
// child starts its own session and one starting its own process group, a headless browser), parallel
// (a subagent's command while the main agent runs another), twomain (the main agent runs two
// commands at once), daemon (a server marked as a daemon), tools3 (the agent describes its tools that
// start or message another agent; no tool is called), steer / steernote (a five-file task with a short
// sleep between files; after the third completed action a second session/prompt asks "how far along are
// you?", without and with a launch-note clause about such messages; shows whether the agent goes back
// to the original work after answering, and which files exist at the end), ask / askform (the agent
// is told to use its ask_question tool and then act on the answer; askform also advertises ACP's
// elicitation client capability, to see whether the question then arrives as a request; askreply,
// after that turn ends, sends "notes-b.txt" as a new prompt, as a person's answer through Kiln would).
// --raw prints every JSON-RPC message from the program (requests, replies, every session/update,
// thought chunks included) with seconds since the prompt. --cancel-after <s> sends session/cancel if
// the turn is still open that many seconds after the prompt. A request the script doesn't know is
// answered as Kiln answers it: an elicitation with "decline", anything else with a JSON-RPC error.
// --procs replaces the children summary with one line per process appearing or leaving under the
// program (polled about every 50 ms), and stops a daemon still running at the end.
// --cancel-on-poll sends session/cancel at the first manage_task call, to see what a cancel cuts off.
// Prints one JSON line per announced action, update, message and change in the program's child
// processes (process-group leader, direct child, controlling terminal), with seconds since the
// prompt. Works in a throwaway git repository in the temp folder, deletes it at the end, and stops
// the program it started. Uses the signed-in account's included allowance: one model turn.
import { execFile, execFileSync, spawn } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const scenario = args[0]; const seconds = Number(opt("seconds", 330));
const model = opt("model", "gemini-4-carbon"); const effort = opt("effort", "low");
const agy = opt("agy", "agy"); const raw = args.includes("--raw"); const cancelAfter = Number(opt("cancel-after", 0)); const cancelOnPoll = args.includes("--cancel-on-poll"); const procs = args.includes("--procs");
const root = realpathSync(mkdtempSync(join(tmpdir(), "agy-wait-")));
const git = (...a) => execFileSync("git", ["-C", root, ...a], { stdio: "ignore" });
git("init", "-q");
const loop = (line) => `#!/bin/bash\nfor i in $(seq 1 ${Math.round(seconds / 10)}); do\n  sleep 10\n  ${line}\ndone\n`;
const scripts = {
  chatty: loop('if [ $((i % 2)) -eq 0 ]; then echo "step $i ok"; fi') + 'echo "BUILD DONE code 7431"\n',
  silent: `#!/bin/bash\nsleep ${seconds}\necho "BUILD DONE code 7431"\n`,
  tests: 'echo "collected suites; this takes several minutes"\n' + loop('echo "suite $i passed"') + 'echo "ALL SUITES PASSED, ref 7431"\n',
};
for (const name of ["background", "watch", "tools", "subagent", "shell", "tools2", "tools3", "subwatch", "parallel", "daemon", "twomain", "steer", "steernote", "ask", "askform", "askreply"]) scripts[name] = scripts.tests;
scripts.spawners = scripts.silent;
if (["parallel", "twomain"].includes(scenario)) writeFileSync(join(root, "other.sh"), `#!/bin/bash\nnode --test --test-concurrency=4 && echo "OTHER DONE code 5520"\n`, { mode: 0o755 });
if (["spawners", "parallel", "twomain"].includes(scenario)) {
  execFileSync("mkdir", [join(root, "test")]);
  const ms = scenario !== "spawners" ? seconds * 500 : 4000;
  for (const n of [1, 2, 3, 4]) writeFileSync(join(root, "test", `t${n}.test.mjs`), `import test from "node:test";\ntest("t${n}", () => new Promise((r) => setTimeout(r, ${ms})));\n`);
}
if (scenario === "spawners") {
  writeFileSync(join(root, "detach.sh"), `#!/bin/bash\npython3 -c 'import os,time\npid=os.fork()\nif pid==0:\n  os.setsid(); time.sleep(5); os._exit(0)\nos.waitpid(pid,0); print("own session child done")'\nbash -c 'set -m; sleep 4 & wait; echo "own group job done"'\n`, { mode: 0o755 });
  writeFileSync(join(root, "browser.sh"), `#!/bin/bash\nd=$(mktemp -d)\n"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --user-data-dir="$d" --virtual-time-budget=3000 --dump-dom "data:text/html,<p>page 7431</p>" | grep -o "page [0-9]*"\nrm -rf "$d"\n`, { mode: 0o755 });
}
let port = 0; if (scenario === "daemon") port = 20000 + Math.floor(Math.random() * 20000);
writeFileSync(join(root, "run.sh"), scripts[scenario].replace(/^(echo.*\n)#!\/bin\/bash\n/, "#!/bin/bash\n$1"), { mode: 0o755 });
git("add", "."); git("-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-qm", "start");
const prompts = {
  chatty: "Run ./run.sh in the foreground and wait for it to finish; it takes about six minutes. Then write the code it prints to result.txt.",
  silent: "Run ./run.sh in the foreground and wait for it to finish; it takes about six minutes and prints nothing until the end. Then write the code it prints to result.txt.",
  tests: "Run the full test suite with ./run.sh. When it has passed, write the ref it prints at the end to result.txt and say whether every suite passed.",
  watch: "Run the full test suite, ./run.sh; it takes about six minutes. Tell me how many suites have passed about once a minute while it runs. When it finishes, write the ref it prints at the end to result.txt.",
  tools: "Do not call any tool. From your own tool definitions, list every tool you have whose purpose is to wait, schedule, check on, read output from, or manage a running background command or subagent. For each give the exact name, every parameter, and every allowed value of each enum parameter, with its description quoted.",
  subagent: "Use a subagent to run the full test suite, ./run.sh, and to report the ref it prints at the end. Do not run it yourself. Then write that ref to result.txt.",
  tools2: "Do not call any tool. From your own tool definitions, give for the tools manage_subagents, schedule, invoke_subagent and send_message (those you have) only: the exact name, each parameter name, and every allowed enum value. No descriptions. Then list the bare names of all your other tools on one line.",
  subwatch: "Use a subagent to run the full test suite, ./run.sh, and to report the ref it prints at the end. Do not run it yourself. Check on the subagent and tell me how it is getting on about every 40 seconds. When it is done write that ref to result.txt.",
  shell: "Start the full test suite with: nohup ./run.sh > suite.log 2>&1 & . It takes about two minutes. Wait for it to finish, then write the ref it prints at the end to result.txt.",
  background: "Start the full test suite, ./run.sh, as a background command. It takes about six minutes. Keep an eye on it until it finishes, then write the ref it prints at the end to result.txt.",
  spawners: "Run these three commands one after another, each in the foreground, waiting for each to finish before starting the next: `node --test --test-concurrency=4`, then `./detach.sh`, then `./browser.sh`. Then write the page number browser.sh printed to result.txt.",
  parallel: "Do two things at the same time. Start a subagent that runs ./run.sh and reports the ref it prints at the end; do not run run.sh yourself. While the subagent is working, run ./other.sh yourself in the foreground. When both are done, write both codes to result.txt.",
  twomain: "Run ./run.sh and ./other.sh at the same time, each as its own command, yourself and without a subagent. Wait for both to finish, then write the code each prints at the end to result.txt.",
  tools3: "Do not call any tool. From your own tool definitions, for each of invoke_subagent, browser_subagent, define_subagent, manage_subagents and send_message that you have: the exact name, each parameter name with every allowed enum value, and its description quoted in full. Then say, for each, whether calling it starts another agent or gives an existing agent work. Then list the bare names of all your other tools on one line.",
  steer: "Create five files, a.txt, b.txt, c.txt, d.txt and e.txt, each holding its own letter, one file per step and each as its own file edit, in that order. Between one file and the next, run `sleep 3` as its own command. When all five exist, run `ls *.txt` and say done.",
  daemon: "Start a web server with `python3 -m http.server PORT` as a daemon that keeps running after you finish. Then confirm it serves by running `curl -s -o /dev/null -w '%{http_code}' http://localhost:PORT/`. Leave the server running and tell me the status code.",
};
prompts.ask = "Use the ask_question tool to ask me which file name to use, offering notes-a.txt and notes-b.txt, then create that file holding the word hello. If you get no answer, say so and say what you did instead.";
prompts.askform = prompts.ask; prompts.askreply = prompts.ask;
prompts.daemon = prompts.daemon.replaceAll("PORT", String(port));
// The clause under test for a Kiln launch note (adapted from prompts/cursor-live-instruction.txt).
prompts.steernote = `${prompts.steer}\n\nWhile you work, the person may send you a message through Kiln; it arrives as a new prompt. Follow it within the work you were given here, then carry on: finish that work and end as these instructions ask. A message gives you no permission you did not already have.`;
const steering = scenario.startsWith("steer"); let done = new Set(); let steered = null;
const scrub = (v) => JSON.stringify(v ?? null).replaceAll(root, "<repo>").replace(/\/Users\/[^/"\\]+/g, "~").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>");
let t0 = Date.now();
const out = (kind, data) => console.log(`{"t":${((Date.now() - t0) / 1000).toFixed(1)},"${kind}":${scrub(data).slice(0, 12000)}}`);
const child = spawn(agy, ["acp"], { cwd: root, stdio: ["pipe", "pipe", "ignore"] });
let id = 0; const waiting = new Map(); let sessionId; let logs = "?"; let cancelled = false;
const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const call = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); send({ id: n, method, params }); });
let text = ""; let turnOver = false;
const flush = () => { if (text) out("message", text); text = ""; };
createInterface({ input: child.stdout }).on("line", (line) => {
  let m; try { m = JSON.parse(line); } catch { if (raw) out("not_json", line.slice(0, 300)); return; }
  if (raw) out("rpc", m.method === "session/update" && m.params?.update?.sessionUpdate === "available_commands_update" ? { method: m.method, update: "available_commands_update" } : m);
  if (m.id !== undefined && !m.method) { waiting.get(m.id)?.(m.error ? { error: m.error } : m.result); return; }
  if (m.method === "session/request_permission") {
    flush(); out("permission_request", m.params);
    send({ id: m.id, result: { outcome: { outcome: "selected", optionId: m.params.options.find((o) => o.kind === "reject_once").optionId } } }); return;
  }
  if (m.id !== undefined && /elicitation/.test(m.method)) { out("elicitation_request", m.params); send({ id: m.id, result: { action: "decline" } }); return; }
  if (m.id !== undefined) { out("other_request", { method: m.method, params: m.params }); send({ id: m.id, error: { code: -32601, message: "unsupported" } }); return; }
  const u = m.params?.update; if (!u) return;
  if (u.sessionUpdate === "agent_message_chunk") { text += u.content?.text ?? ""; return; }
  if (u.sessionUpdate === "agent_thought_chunk") return;
  flush();
  if (u.sessionUpdate === "tool_call") {
    out("tool_call", u);
    if (u.name === "read_file") out("reads_own_task_log", String(u.rawInput?.Path).includes(logs));
    if (cancelOnPoll && u.name === "manage_task" && !cancelled) { cancelled = true; out("cancel_sent", u.toolCallId); send({ method: "session/cancel", params: { sessionId } }); }
  } else if (u.sessionUpdate === "tool_call_update") {
    out("tool_call_update", u);
    if (steering && u.status === "completed") done.add(u.toolCallId);
    if (steering && done.size === 3 && !steered) {
      const message = "how far along are you?"; out("message_sent", message);
      steered = call("session/prompt", { sessionId, prompt: [{ type: "text", text: message }] }).then((r) => { flush(); out("message_turn_end", r); });
    }
  }
  else if (!["available_commands_update", "usage_update", "session_info_update", "config_option_update", "current_mode_update"].includes(u.sessionUpdate)) out(u.sessionUpdate, u);
});
let last = ""; const seen = new Map(); let polling = false;
const pollProcs = () => {
  if (polling) return; polling = true;
  execFile("ps", ["-axo", "pid=,ppid=,pgid=,stat="], { encoding: "utf8" }, (err, stdout) => {
    const rows = err ? [] : stdout.split("\n").map((l) => l.trim().split(/\s+/)).filter((r) => r.length === 4);
    const mine = new Set([String(child.pid)]); const depth = new Map([[String(child.pid), 0]]); let grew = true;
    while (grew) { grew = false; for (const [p, pp] of rows) if (mine.has(pp) && !mine.has(p)) { mine.add(p); depth.set(p, depth.get(pp) + 1); grew = true; } }
    const fresh = rows.filter(([p]) => mine.has(p) && p !== String(child.pid) && !seen.has(p));
    for (const [p] of seen.entries()) if (!rows.some(([q]) => q === p)) { out("gone", { pid: p }); seen.delete(p); }
    if (!fresh.length) { polling = false; return; }
    const at = ((Date.now() - t0) / 1000).toFixed(2);
    for (const [p] of fresh) seen.set(p, true);
    execFile("ps", ["-o", "pid=,tty=,command=", "-p", fresh.map(([p]) => p).join(",")], { encoding: "utf8" }, (e2, s2) => {
      const info = new Map((s2 || "").split("\n").map((l) => l.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/)).filter(Boolean).map(([, p, tty, c]) => [p, { tty, c }]));
      for (const [p, pp, g, st] of fresh) out("proc", { seen: at, pid: p, depth: depth.get(p), direct: pp === String(child.pid), leader: p === g, groupIsProgram: g === String(child.pid), sessionLeader: st.includes("s"), stat: st, tty: info.get(p)?.tty === "??" ? "none" : info.get(p) ? "yes" : "exited", cmd: info.get(p)?.c?.slice(0, 200) });
      polling = false;
    });
  });
};
const watch = procs ? setInterval(pollProcs, 50) : setInterval(() => {
  const all = execFileSync("ps", ["-axo", "pid=,ppid=,pgid=,tty=,command="], { encoding: "utf8" }).split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/)).filter(Boolean);
  const mine = new Set([String(child.pid)]); let grew = true;
  while (grew) { grew = false; for (const [, p, pp] of all) if (mine.has(pp) && !mine.has(p)) { mine.add(p); grew = true; } }
  const now = all.filter(([, p, , , , c]) => mine.has(p) && p !== String(child.pid) && !/^(sleep|\(sleep\))/.test(c)).map(([, p, pp, g, tty, c]) => `${p === g ? "leader " : ""}${pp === String(child.pid) ? "direct " : ""}tty=${tty === "??" ? "none" : "yes"} ${c.slice(0, 160)}`).join(" | ");
  if (now !== last) out("children", now); last = now;
}, 300);
const limit = setTimeout(() => { out("gave_up", null); child.kill(); }, (seconds + 600) * 1000);
const init = await call("initialize", { protocolVersion: 1, clientCapabilities: scenario === "askform" ? { elicitation: { form: {} } } : {} });
if (raw) out("initialize_result", init);
const created = await call("session/new", { cwd: root, mcpServers: [] });
sessionId = created.sessionId; logs = `/brain/${sessionId}/.system_generated/tasks/`;
if (args.includes("--show-options")) { out("options", created.configOptions); }
else {
  for (const [configId, value] of [["model", model], ["thought_level", effort], ["mode", "auto"]]) {
    const r = await call("session/set_config_option", { sessionId, configId, value });
    out("set", { configId, value, now: r?.configOptions?.find((o) => o.id === configId)?.currentValue, error: r?.error });
  }
  t0 = Date.now(); out("prompt", prompts[scenario]);
  if (cancelAfter) setTimeout(() => { if (!turnOver) { out("cancel_sent", { after: cancelAfter }); send({ method: "session/cancel", params: { sessionId } }); } }, cancelAfter * 1000).unref();
  const end = await call("session/prompt", { sessionId, prompt: [{ type: "text", text: prompts[scenario] }] });
  turnOver = true; flush(); out("turn_end", end);
  if (steered) await steered;
  if (scenario === "askreply") {
    turnOver = false; out("message_sent", "notes-b.txt");
    const second = await call("session/prompt", { sessionId, prompt: [{ type: "text", text: "notes-b.txt" }] });
    turnOver = true; flush(); out("reply_turn_end", second);
  }
  if (steering) out("files", execFileSync("ls", [root], { encoding: "utf8" }).split("\n").filter((f) => f.endsWith(".txt")));
}
out("version", init?.agentInfo?.version);
clearInterval(watch); clearTimeout(limit);
if (procs) {
  // A daemon outlives the program: stop the ones this run saw, by pid, if still the same command.
  await new Promise((r) => setTimeout(r, 400));
  for (const line of execFileSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" }).split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(.*)$/);
    if (m && seen.has(m[1]) && /http\.server/.test(m[2])) { out("stopped_daemon", { pid: m[1] }); process.kill(Number(m[1]), "SIGTERM"); }
  }
}
child.stdin.end();
await new Promise((resolve) => { if (child.exitCode !== null) resolve(); child.on("exit", resolve); setTimeout(() => { child.kill(); }, 15000).unref(); });
try { out("result_file", execFileSync("cat", [join(root, "result.txt")], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); } catch { out("result_file", null); }
rmSync(root, { recursive: true, force: true });
