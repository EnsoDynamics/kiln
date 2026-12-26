// A session's process can end while a program it started still holds its output open, and then its
// close event never comes (Kiln Run It Again AC-LIVE-01).

import { spawn } from "node:child_process";
import { expect, it } from "vitest";
import { childEnd } from "./child-end.js";
import { CodexWorkRpc } from "./codex-work-rpc.js";

const holder = "setInterval(() => {}, 1000)";
const session = `
  const holder = require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(holder)}], { stdio: ["ignore", "inherit", "inherit"] });
  process.stdout.write("holder " + holder.pid + "\\n", () => process.exit(3));
`;

it("ends with the process, and with what it wrote, while a program it started holds its output open", async () => {
  const child = spawn(process.execPath, ["-e", session], { stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  child.stdout.on("data", (text: Buffer) => { said += text.toString("utf8"); });
  try {
    expect(await childEnd(child, { everyMs: 20, quiet: 3, most: 200 }).closed).toEqual([3, null]);
    expect(said).toMatch(/^holder \d+\n$/);
    expect(() => process.kill(Number(said.slice(7)), 0)).not.toThrow();
  } finally { process.kill(Number(said.slice(7)), "SIGKILL"); }
});

// On Windows Codex runs under a supervisor of its own.
it.skipIf(process.platform === "win32")("ends Codex's work with its server, while a program that started holds its output open", async () => {
  let said = "";
  const rpc = new CodexWorkRpc({ executable: process.execPath, args: ["-e", session.replace("process.stdout.write", "process.stderr.write")], cwd: process.cwd(), env: process.env, onMessage: () => {}, onStderr: text => { said += text; } });
  try {
    expect((await rpc.failed).message).toBe("Codex work server disconnected before cleanup.");
    expect(() => process.kill(Number(said.slice(7)), 0)).not.toThrow();
  } finally { process.kill(Number(said.slice(7)), "SIGKILL"); }
});
