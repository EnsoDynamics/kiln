// Read the native /usage command in a disposable terminal. Nothing is submitted without
// the exact local command menu. The isolated workspace vetoes every model prompt.
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { findExecutable, runHelper } from "../platform/helper-process.js";

/** Current Pro plans separate first-party and third-party pools. Legacy Auto/API labels
 * do not positively identify either percentage for a named model. */
export function cursorModelMeter(panel: string, model: string) {
  const label = /^composer-2\.5(?:-fast)?$/.test(model) ? "Cursor Models"
    : /^claude-opus-4[-.]8(?:-thinking)?$/.test(model) ? "Other Models" : undefined;
  if (!label) return;
  const rows = [...panel.matchAll(new RegExp("^\\s*" + label + "[ \\t]+(\\d+(?:\\.\\d+)?)% used\\b", "gmi"))];
  if (rows.length !== 1) return;
  const percent = Number(rows[0]![1]);
  return percent <= 100 ? { label, percent } : undefined;
}

export function legacyCursorUsage(panel: string) {
  if (!/Monthly plan and on-demand usage/i.test(panel) || ![["Included", "Auto", "API"], ["Cursor Models", "Other Models"]].some(labels => labels.every(label => new RegExp("^\\s*" + label + "\\s+\\d+(?:\\.\\d+)?% used", "mi").test(panel)))) return;
  const row = panel.match(/^\s*On-Demand[ \t]+([^\r\n]+)/im)?.[1]?.trim();
  if (row?.startsWith("Disabled") || /On-demand usage is off/i.test(panel)) return { status: "overflow-off" as const };
  const cap = row?.match(/^\$[\d,.]+\s*\/\s*\$([\d,]+(?:\.\d{2})?)\b/);
  if (cap) return { status: "payable" as const, exposure: `USD ${cap[1]} per month` };
  if (/No monthly limit/i.test(panel)) return { status: "payable" as const, exposure: "No monthly spending limit" };
  if (row?.startsWith("Enabled") || row && Number(row.match(/^\$([\d,.]+)/)?.[1]?.replaceAll(",", "")) > 0) return { status: "payable" as const };
  return { status: "overflow-unknown" as const };
}

export async function readCursorUsage(executable: string, env: NodeJS.ProcessEnv, signal: AbortSignal, sameAccount: (env: NodeJS.ProcessEnv) => Promise<boolean>, model: string) {
  const tmux = findExecutable("tmux", env);
  if (!tmux) return;
  const directory = await mkdtemp(join(tmpdir(), "kiln-cursor-usage-"));
  // macOS sockets have a short pathname limit. Use tmux's socket directory.
  const socket = basename(directory);
  const isolated = { ...env, CURSOR_CONFIG_DIR: join(directory, "profile") };
  const options = { cwd: directory, env: isolated, signal, timeoutMs: 5_000 };
  const call = (args: string[]) => runHelper(tmux, ["-L", socket, "-f", "/dev/null", ...args], options);
  const screen = async (matches: (text: string) => boolean, timeout: number) => {
    const until = Date.now() + timeout;
    do {
      const capture = await call(["capture-pane", "-p", "-J", "-t", "usage"]);
      if (capture.exitCode !== 0) return;
      if (matches(capture.stdout)) return capture.stdout;
      await delay(100, undefined, { signal });
    } while (Date.now() < until);
  };
  try {
    if (!await sameAccount(isolated)) return;
    const hooks = join(directory, ".cursor");
    await mkdir(hooks);
    await writeFile(join(hooks, "hooks.json"), JSON.stringify({ version: 1, hooks: { beforeSubmitPrompt: [{ command: "echo '{\"continue\":false}'", failClosed: true }] } }));
    const spawned = await call(["new-session", "-d", "-s", "usage", "-x", "120", "-y", "42", executable, "--trust", "--mode", "ask"]);
    if (spawned.exitCode !== 0 || !await screen(s => /Plan, search, build anything|Add a follow-up|Ask anything|Type a message|for commands/i.test(s), 8_000)) return;
    if ((await call(["send-keys", "-t", "usage", "-l", "/usage"])).exitCode !== 0) return;
    if (!await screen(s => /plan and on-demand usage/i.test(s) && /\/usage/.test(s), 3_000)) return;
    if ((await call(["send-keys", "-t", "usage", "Enter"])).exitCode !== 0) return;
    const panel = await screen(s => legacyCursorUsage(s) !== undefined, 8_000);
    if (!panel || !await sameAccount(isolated)) return;
    const spending = legacyCursorUsage(panel);
    return spending && { ...spending, meter: cursorModelMeter(panel, model), observedAt: new Date().toISOString() };
  } finally {
    await runHelper(tmux, ["-L", socket, "kill-server"], { cwd: directory, env, timeoutMs: 3_000 });
    await rm(directory, { recursive: true, force: true });
  }
}
