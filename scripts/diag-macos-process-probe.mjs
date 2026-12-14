// Temporary probe for the macOS runner: how process-group and start-time checks behave there.
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
const child = spawn(process.execPath, ["-e", "setTimeout(()=>{},300)"], { detached: true, stdio: "ignore" });
const pid = child.pid;
const lstart = () => { try { return execFileSync("/bin/ps", ["-o", "lstart=", "-p", String(pid)], { env: { ...process.env, TZ: "UTC", LC_ALL: "C" }, encoding: "utf8" }).trim(); } catch (e) { return `ps failed: ${e.status} ${e.stderr}`; } };
const group = () => { try { process.kill(-pid, 0); return "alive"; } catch (e) { return e.code; } };
console.log("running:", { pid, lstart: lstart(), group: group() });
await once(child, "exit");
for (const wait of [0, 100, 1000]) { await new Promise(r => setTimeout(r, wait)); console.log(`exited +${wait}ms:`, { lstart: lstart(), group: group() }); }
console.log("uid", process.getuid(), "pgid of self via ps:", execFileSync("/bin/ps", ["-o", "pgid=,sess=,tty=", "-p", String(process.pid)], { encoding: "utf8" }).trim());
console.log("TMUX", process.env.TMUX ?? "", "TERM", process.env.TERM ?? "", "TMPDIR", process.env.TMPDIR ?? "");
