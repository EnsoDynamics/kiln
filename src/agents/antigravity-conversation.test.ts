// Whether an Antigravity CLI conversation is open in a terminal (Kiln Antigravity CLI technical
// design, "Two controllers"; AC-CTRL-03, AC-RUN-04): the lock is checked with the real `lsof`
// against a file a real process holds open, and the process list with the real `ps`.

import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ANTIGRAVITY_OWNERSHIP_UNKNOWN, ANTIGRAVITY_TERMINAL_IN_USE, antigravityOwns, antigravityPresenceLock, requireNoAntigravityTerminal } from "./antigravity-conversation.js";

const ID = "5f0c2a9e-1111-4222-8333-444455556666";
const mac = process.platform === "darwin";
const folders: string[] = [];
const children: ChildProcess[] = [];
afterEach(() => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
function home(): NodeJS.ProcessEnv {
  const folder = mkdtempSync(join(tmpdir(), "kiln-antigravity-terminal-"));
  folders.push(folder);
  return { ...process.env, HOME: folder };
}
/** A stand-in for `ps` or `lsof` that prints `stdout` and exits with `code`. */
function tool(env: NodeJS.ProcessEnv, name: string, stdout: string, code = 0, stderr = ""): string {
  const path = join(env.HOME!, name);
  writeFileSync(path, `#!/bin/sh\nprintf '%b' ${JSON.stringify(stdout)}\nprintf '%s' ${JSON.stringify(stderr)} >&2\nexit ${code}\n`);
  chmodSync(path, 0o755);
  return path;
}
const started = (child: ChildProcess) => new Promise<void>((resolve, reject) => { child.once("spawn", () => setTimeout(resolve, 200)); child.once("error", reject); });
const outcome = (check: Promise<void>) => check.then(() => "nobody", (error: { code?: string; message: string }) => `${error.code}: ${error.message}`);

describe("a command line with the conversation open", () => {
  it("is the installed program, under either name, naming the ID by any of its three options", () => {
    for (const line of [`agy --conversation ${ID} --model gemini-4-neon-high`, `/opt/homebrew/bin/antigravity -r ${ID}`, `/usr/local/bin/agy --resume=${ID}`, `agy --model x --resume ${ID}`]) expect([line, antigravityOwns(line, ID)]).toEqual([line, true]);
    for (const line of ["agy acp --add-dir /work", `agy --conversation ${ID}-other`, `agy --conversation other-${ID}`, `tmux new-session agy --resume ${ID}`, `vim notes-agy --resume ${ID}`, `agy --note ${ID}`, "agy"]) expect([line, antigravityOwns(line, ID)]).toEqual([line, false]);
  });
});

describe("looking for the conversation in a terminal", () => {
  it.skipIf(!mac)("finds nobody when no lock file exists, or the file a closed session left behind is held by no one, and never touches the file", async () => {
    const env = home();
    await expect(outcome(requireNoAntigravityTerminal(env, ID))).resolves.toBe("nobody");
    const lock = antigravityPresenceLock(env, ID);
    expect(lock).toBe(join(env.HOME!, ".gemini", "antigravity-cli", "presence", `${ID}.lock`));
    mkdirSync(dirname(lock), { recursive: true });
    writeFileSync(lock, "");
    const before = statSync(lock);
    await expect(outcome(requireNoAntigravityTerminal(env, ID))).resolves.toBe("nobody");
    expect(existsSync(lock)).toBe(true);
    expect(readFileSync(lock, "utf8")).toBe("");
    expect(statSync(lock).mtimeMs).toBe(before.mtimeMs);
  });

  it.skipIf(!mac)("refuses while a process holds the lock open, and passes once it has exited", async () => {
    const env = home();
    const lock = antigravityPresenceLock(env, ID);
    mkdirSync(dirname(lock), { recursive: true });
    writeFileSync(lock, "");
    const holder = spawn("/usr/bin/tail", ["-f", lock], { stdio: "ignore" });
    children.push(holder);
    await started(holder);
    await expect(outcome(requireNoAntigravityTerminal(env, ID))).resolves.toBe(`terminal_in_use: ${ANTIGRAVITY_TERMINAL_IN_USE}`);
    // Another conversation's lock holds nothing of this one.
    await expect(outcome(requireNoAntigravityTerminal(env, "another-conversation"))).resolves.toBe("nobody");
    const gone = new Promise(resolve => holder.once("close", resolve));
    holder.kill("SIGKILL");
    await gone;
    await expect(outcome(requireNoAntigravityTerminal(env, ID))).resolves.toBe("nobody");
  });

  it.skipIf(!mac)("refuses while a process of the installed program names the conversation, with no lock held", async () => {
    const env = home();
    // A process whose command line reads `agy … --conversation <id>`, as the paused page's command starts one.
    const terminal = spawn("/bin/bash", ["-c", `exec -a agy /bin/sh -c 'sleep 60; :' --conversation ${ID}`], { stdio: "ignore" });
    children.push(terminal);
    await started(terminal);
    await expect(outcome(requireNoAntigravityTerminal(env, ID))).resolves.toBe(`terminal_in_use: ${ANTIGRAVITY_TERMINAL_IN_USE}`);
    await expect(outcome(requireNoAntigravityTerminal(env, "another-conversation"))).resolves.toBe("nobody");
  });

  it("can't decide when ps fails or lsof answers with anything but process IDs or nothing", async () => {
    const env = home();
    const unknown = `ownership_unknown: ${ANTIGRAVITY_OWNERSHIP_UNKNOWN}`;
    const platform = "darwin" as const;
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps: tool(env, "ps-fails", "", 1) }))).resolves.toBe(unknown);
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps: join(env.HOME!, "no-such-ps") }))).resolves.toBe(unknown);
    const lock = antigravityPresenceLock(env, ID);
    mkdirSync(dirname(lock), { recursive: true });
    writeFileSync(lock, "");
    const ps = tool(env, "ps-empty", "");
    // Exit 1 with a complaint is lsof failing, not nobody holding the file.
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps, lsof: tool(env, "lsof-complains", "", 1, "lsof: status error") }))).resolves.toBe(unknown);
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps, lsof: tool(env, "lsof-garbage", "COMMAND PID\n", 0) }))).resolves.toBe(unknown);
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps, lsof: tool(env, "lsof-odd-exit", "", 2) }))).resolves.toBe(unknown);
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps, lsof: join(env.HOME!, "no-such-lsof") }))).resolves.toBe(unknown);
    // The two answers it does read.
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps, lsof: tool(env, "lsof-held", "812\n4410\n", 0) }))).resolves.toBe(`terminal_in_use: ${ANTIGRAVITY_TERMINAL_IN_USE}`);
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps, lsof: tool(env, "lsof-nobody", "", 1) }))).resolves.toBe("nobody");
    // Another person's process naming the ID is not this person's terminal.
    const others = tool(env, "ps-others", `  ${(process.getuid?.() ?? 0) + 1} agy --conversation ${ID}\n`);
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps: others, lsof: tool(env, "lsof-nobody", "", 1) }))).resolves.toBe("nobody");
    const mine = tool(env, "ps-mine", `  ${process.getuid?.() ?? 0} /opt/homebrew/bin/antigravity -r ${ID}\n`);
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform, ps: mine, lsof: tool(env, "lsof-nobody", "", 1) }))).resolves.toBe(`terminal_in_use: ${ANTIGRAVITY_TERMINAL_IN_USE}`);
  }, 20_000); // About twenty stand-in ps and lsof processes, one after another.

  it("doesn't check where Kiln can't see a terminal", async () => {
    const env = home();
    await expect(outcome(requireNoAntigravityTerminal(env, ID, { platform: "linux", ps: join(env.HOME!, "no-such-ps") }))).resolves.toBe("nobody");
  });
});
