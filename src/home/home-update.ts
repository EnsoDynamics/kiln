// Update Kiln and the home screen (Kiln Update Notice technical design, "The Home Screen Starts Again", "On a Run's Page"):
// the newer home screen an update starts in the old one's terminal, and a run's request that its home start again.
//
//   const successor = startSuccessor("/usr/local/lib/node_modules/@ensodynamics/kiln", { cwd, env, from: "1.6.1" });
//   await successor.exited  // { code: 0, lastError: undefined } once the newer home screen ends
//   await tellHomeToSwitch(env, { folder: "/code/acme", address: "http://127.0.0.1:4700/home" })  // { restarting: true }

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SwitchAnswer } from "../kiln-update.js";
import { homeStateDirectory } from "./home-link.js";

/** Set on the newer home screen Update Kiln starts: the version it started again from (technical design). */
export const UPDATED_FROM_ENV = "KILN_HOME_UPDATED_FROM";

/** A newer home screen this one started, in its terminal. */
export interface Successor {
  pid: number | undefined;
  /** Its exit code, or 128 + the signal's number when a signal ended it, and its last line on standard error. */
  exited: Promise<{ code: number; lastError: string | undefined }>;
  /** Passes a stop signal on to it. */
  kill(signal: NodeJS.Signals): void;
}

/**
 * Starts `kiln` from npm's global package, with standard input and output inherited, so it shares this home's terminal
 * and foreground process group, and standard error passed through while its last line is kept.
 */
export function startSuccessor(globalPackage: string, options: { cwd: string; env: NodeJS.ProcessEnv; from: string; stderr: { write(text: string): unknown } }): Successor {
  const child = spawn(process.execPath, [join(globalPackage, "dist", "cli.js")], {
    cwd: options.cwd,
    env: { ...options.env, [UPDATED_FROM_ENV]: options.from },
    stdio: ["inherit", "inherit", "pipe"],
  });
  let lastError: string | undefined;
  child.stderr!.setEncoding("utf8").on("data", (text: string) => {
    options.stderr.write(text);
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length) lastError = lines.at(-1)!.replace(/^kiln: /, "");
  });
  const exited = new Promise<{ code: number; lastError: string | undefined }>(resolve => {
    child.once("error", error => resolve({ code: 1, lastError: error.message }));
    child.once("close", (code, signal) => resolve({ code: code ?? 128 + (signal ? signalNumber(signal) : 0), lastError }));
  });
  return { pid: child.pid, exited, kill: signal => { try { child.kill(signal); } catch { /* Already ended. */ } } };
}

function signalNumber(signal: NodeJS.Signals): number {
  return ({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15 } as Record<string, number>)[signal] ?? 0;
}

/**
 * After an install from a run's page, asks the home screen the run follows to start again on the new version (AC-UPD-09),
 * with the home's own token. Undefined when the home doesn't answer: the run's install stands either way.
 */
export async function tellHomeToSwitch(env: NodeJS.ProcessEnv, home: { folder: string; address: string }): Promise<SwitchAnswer | undefined> {
  try {
    const token = readFileSync(join(homeStateDirectory(env, home.folder), "token"), "utf8").trim();
    const origin = new URL(home.address).origin;
    const response = await fetch(`${origin}/api/kiln-update/switch`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(15_000), body: "{}" });
    if (response.status !== 200) return undefined;
    const answer = await response.json() as SwitchAnswer;
    return "restarting" in answer || "stays" in answer ? answer : undefined;
  } catch {
    return undefined;
  }
}
