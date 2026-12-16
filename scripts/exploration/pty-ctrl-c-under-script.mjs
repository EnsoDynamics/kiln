#!/usr/bin/env node
// Exploration for kiln-home-find-your-work, design refinement Q2: does the system's `script`
// program give a child a pseudo-terminal, turn a Ctrl+C byte (\x03) written to script's piped
// stdin into SIGINT for the child, and pass the child's exit code on — on macOS (BSD script)
// and Linux (util-linux script)? Read-only: writes nothing but its own child's stdout.
//
// Result (2026-12-15): passes on macOS with the cat wrapper below; Linux untried (no Linux host
// reachable), invocation taken from util-linux 2.39.3 source (lib/pty-session.c, term-utils/script.c).
//
// Usage: node scripts/exploration/pty-ctrl-c-under-script.mjs (CI runs it on Ubuntu; it exits 1 unless all four hold)
// Expected: "isTTY=true", the title sequence seen, "got SIGINT", exit code 130 on both platforms.
import { spawn } from "node:child_process";
import { clearTimeout } from "node:timers";

if (process.argv[2] === "--child") {
  process.stdout.write(`\x1b]0;probe title\x07isTTY=${process.stdout.isTTY === true}\n`);
  process.on("SIGINT", () => { process.stdout.write("got SIGINT\n"); process.exit(130); });
  setInterval(() => {}, 1000);
} else {
  const child = `${JSON.stringify(process.execPath)} ${JSON.stringify(new URL(import.meta.url).pathname)} --child`;
  const [cmd, args] = process.platform === "darwin"
    // BSD script refuses a socket on stdin ("tcgetattr/ioctl: Operation not supported on socket"),
    // and Node's stdio "pipe" is a socketpair, so cat turns it into a real pipe first.
    ? ["/bin/sh", ["-c", 'cat | script -q /dev/null "$@"', "sh", process.execPath, new URL(import.meta.url).pathname, "--child"]]
    : ["script", ["-q", "-e", "-E", "never", "-c", child, "/dev/null"]];
  const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  let typed = false;
  p.stdout.on("data", d => {
    out += d;
    if (!typed && out.includes("isTTY=")) { typed = true; p.stdin.write("\x03"); p.stdin.end(); }
  });
  const timer = setTimeout(() => { console.log("TIMEOUT"); p.kill("SIGKILL"); }, 10000);
  p.on("exit", code => {
    clearTimeout(timer);
    const titleSeen = out.includes("\x1b]0;probe title\x07");
    console.log(JSON.stringify({ platform: process.platform, out, titleSeen, code }));
    // Fails unless every expectation holds, so CI's step settles PLAT-003 on the Ubuntu runner.
    if (!(out.includes("isTTY=true") && titleSeen && out.includes("got SIGINT") && code === 130)) process.exitCode = 1;
  });
}
