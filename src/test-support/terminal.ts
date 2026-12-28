// Runs a command Kiln gives a person as their own terminal would, for tests that prove what it does.

import { spawnSync } from "node:child_process";
import { findExecutable } from "../platform/helper-process.js";

/** The shells a person may paste a command into here: `sh`, or on Windows its own PowerShell and PowerShell 7 where it is installed. */
export function terminalShells(env: NodeJS.ProcessEnv): string[] {
  if (process.platform !== "win32") return ["sh"];
  return ["powershell", "pwsh"].filter((shell) => findExecutable(shell, env));
}

/** Runs it from `cwd`, and answers whether the shell reported success, with everything it said. */
export function runInTerminal(shell: string, command: string, cwd: string, env: NodeJS.ProcessEnv): { ok: boolean; said: string } {
  const { status, stdout, stderr } = spawnSync(shell, shell === "sh" ? ["-c", command] : ["-NoProfile", "-NonInteractive", "-Command", command], { cwd, env, encoding: "utf8" });
  return { ok: status === 0, said: stdout + stderr };
}
