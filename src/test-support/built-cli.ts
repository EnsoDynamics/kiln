// The built `kiln` command as a person or a bot runs it, in a harness's own home. Needs `dist/` (npm run build).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Harness } from "./engine-harness.js";

export interface CliAnswer { code: number | null; stdout: string; json(): Record<string, unknown> }

/** `const cli = cliRunner(h); await cli(["status", path, "--json"])`. A command that prints to stderr or takes over 30 seconds fails the test. */
export function cliRunner(h: Harness): (args: string[]) => Promise<CliAnswer> {
  return async args => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: h.sandbox.root, env: h.env, stdio: ["ignore", "pipe", "pipe"], timeout: 30_000, killSignal: "SIGKILL" });
    let stdout = ""; let stderr = "";
    child.stdout.on("data", data => stdout += String(data)); child.stderr.on("data", data => stderr += String(data));
    const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
    if (stderr) throw new Error(`kiln ${args.join(" ")} printed to stderr: ${stderr}`);
    return { code, stdout, json: () => JSON.parse(stdout) as Record<string, unknown> };
  };
}
