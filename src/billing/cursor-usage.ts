// Read the native /usage command in a disposable terminal. Nothing is submitted without
// the exact local command menu. The isolated workspace vetoes every model prompt.
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { findExecutable, runHelper } from "../platform/helper-process.js";
import { CURSOR_POOL_LABELS, type CursorPool } from "../models/counted-limits.js";

/**
 * Cursor's account usage, read whole from one panel (Kiln Accounts and Usage, "Account Readings"):
 * each pool the panel gives a percent for, the cycle's reset day as the panel names it (a day, no
 * time or zone, shown only and never scheduling anything), and the on-demand setting.
 */
export interface CursorUsage {
  pools: { pool: CursorPool; percent: number }[];
  resetsOn?: string;
  onDemand: { state: "off" | "on" | "unknown"; limit?: string };
  observedAt: string;
}

/** Why a panel read gave no pool readings. Each is shown as the reason both pools read Unknown. */
export const CURSOR_USAGE_NEEDS_TMUX = "Reading Cursor's usage needs `tmux`, which isn't installed.";
export const CURSOR_USAGE_OLDER_LAYOUT = "Cursor's usage panel doesn't name its pools yet, so Kiln can't read them.";
export const CURSOR_USAGE_UNREADABLE = "Kiln couldn't read Cursor's usage panel.";
export const CURSOR_USAGE_ACCOUNT_CHANGED = "The signed-in Cursor account changed while its usage was read.";

/** The outcome of one panel read: the usage, or why there is none. `failed` is a read that didn't finish, as opposed to a panel with no pools. */
export type CursorPanelRead = { usage: CursorUsage } | { problem: string; failed: boolean };

/** Box-drawing characters and the blanks beside them, at the start or the end of a captured line. */
const BORDERS_AT_START = /^[\s\u2500-\u257F]+/;
const BORDERS_AT_END = /[\s\u2500-\u257F]+$/;

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?";

/**
 * Parses the panel whole, from the captured screen around it. Undefined when the text isn't the usage report. A report whose rows name
 * no pool (the older Included, Auto and API layout) has no pools; a pool row with no percent, such
 * as a dollar figure, is left out.
 *
 *   parseCursorPanel("Monthly plan and on-demand usage\nCursor Models 4% used\nOther Models 97% used\nResets Dec 15\nOn-Demand Disabled", at)
 *   // { pools: [{ pool: "cursor_models", percent: 4 }, { pool: "other_models", percent: 97 }], resetsOn: "Dec 15", onDemand: { state: "off" }, observedAt: at }
 */
export function parseCursorPanel(screen: string, observedAt: string): CursorUsage | undefined {
  // A captured screen draws the panel inside a box: each row's borders are dropped, so a row reads as the panel's text alone.
  const panel = screen.split(/\r?\n/).map(line => line.replace(BORDERS_AT_START, "").replace(BORDERS_AT_END, "")).join("\n");
  if (!/Monthly plan and on-demand usage/i.test(panel)) return undefined;
  const legacy = ["Included", "Auto", "API"].every(label => new RegExp("^\\s*" + label + "\\s+\\d+(?:\\.\\d+)?% used", "mi").test(panel));
  const pools: CursorUsage["pools"] = [];
  for (const pool of Object.keys(CURSOR_POOL_LABELS) as CursorPool[]) {
    const rows = [...panel.matchAll(new RegExp("^\\s*" + CURSOR_POOL_LABELS[pool] + "[ \\t]+(\\d+(?:\\.\\d+)?)% used\\b", "gmi"))];
    const percent = rows.length === 1 ? Number(rows[0]![1]) : NaN;
    if (Number.isFinite(percent) && percent <= 100) pools.push({ pool, percent });
  }
  // Both pool rows drawn, whatever they hold, or the older layout's three: the report has finished drawing.
  const named = Object.values(CURSOR_POOL_LABELS).every(label => new RegExp("^\\s*" + label + "\\b", "mi").test(panel));
  if (!legacy && !named) return undefined;
  const reset = panel.match(new RegExp("\\bResets?\\b(?:\\s+on)?\\s*:?\\s*(" + MONTH + "\\s+\\d{1,2}(?:,\\s*\\d{4})?)", "i"))?.[1]?.replace(/\s+/g, " ");
  return { pools, ...(reset ? { resetsOn: reset } : {}), onDemand: onDemandOf(panel), observedAt };
}

/** The On-Demand row: off, on with its monthly limit when it names one, or unknown. */
function onDemandOf(panel: string): CursorUsage["onDemand"] {
  const row = panel.match(/^\s*On-Demand[ \t]+([^\r\n]+)/im)?.[1]?.trim();
  if (row?.startsWith("Disabled") || /On-demand usage is off/i.test(panel)) return { state: "off" };
  const cap = row?.match(/^\$[\d,.]+\s*\/\s*\$([\d,]+(?:\.\d{2})?)\b/);
  if (cap) return { state: "on", limit: `USD ${cap[1]} per month` };
  if (/No monthly limit/i.test(panel)) return { state: "on", limit: "No monthly spending limit" };
  if (row?.startsWith("Enabled") || row && Number(row.match(/^\$([\d,.]+)/)?.[1]?.replaceAll(",", "")) > 0) return { state: "on" };
  return { state: "unknown" };
}

/** The billing review's status and exposure for the on-demand setting a panel read. */
export function onDemandSpending(onDemand: CursorUsage["onDemand"]): { status: "overflow-off" | "payable" | "overflow-unknown"; exposure?: string } {
  if (onDemand.state === "off") return { status: "overflow-off" };
  if (onDemand.state === "on") return { status: "payable", ...(onDemand.limit ? { exposure: onDemand.limit } : {}) };
  return { status: "overflow-unknown" };
}

/**
 * One panel read, bracketed by `sameAccount`, which reads the account before and after the panel:
 * a sign-in that changed during the read gives no usage. Without `tmux` nothing is read.
 * `onCapture` sees each screen captured, as captured, for a person checking a real panel.
 */
export async function readCursorUsage(executable: string, env: NodeJS.ProcessEnv, signal: AbortSignal, sameAccount: (env: NodeJS.ProcessEnv) => Promise<boolean>, onCapture?: (screen: string) => void): Promise<CursorPanelRead> {
  const tmux = findExecutable("tmux", env);
  if (!tmux) return { problem: CURSOR_USAGE_NEEDS_TMUX, failed: false };
  const directory = await mkdtemp(join(tmpdir(), "kiln-cursor-usage-"));
  // macOS sockets have a short pathname limit. Use tmux's socket directory.
  const socket = basename(directory);
  const isolated = { ...env, CURSOR_CONFIG_DIR: join(directory, "profile") };
  const options = { cwd: directory, env: isolated, signal, timeoutMs: 5_000 };
  const call = (args: string[]) => runHelper(tmux, ["-L", socket, "-f", "/dev/null", ...args], options);
  const unreadable: CursorPanelRead = { problem: CURSOR_USAGE_UNREADABLE, failed: true };
  const screen = async (matches: (text: string) => boolean, timeout: number) => {
    const until = Date.now() + timeout;
    do {
      const capture = await call(["capture-pane", "-p", "-J", "-t", "usage"]);
      if (capture.exitCode !== 0) return;
      onCapture?.(capture.stdout);
      if (matches(capture.stdout)) return capture.stdout;
      await delay(100, undefined, { signal });
    } while (Date.now() < until);
  };
  try {
    if (!await sameAccount(isolated)) return { problem: CURSOR_USAGE_ACCOUNT_CHANGED, failed: true };
    const hooks = join(directory, ".cursor");
    await mkdir(hooks);
    await writeFile(join(hooks, "hooks.json"), JSON.stringify({ version: 1, hooks: { beforeSubmitPrompt: [{ command: "echo '{\"continue\":false}'", failClosed: true }] } }));
    const spawned = await call(["new-session", "-d", "-s", "usage", "-x", "120", "-y", "42", executable, "--trust", "--mode", "ask"]);
    if (spawned.exitCode !== 0 || !await screen(s => /Plan, search, build anything|Add a follow-up|Ask anything|Type a message|for commands/i.test(s), 8_000)) return unreadable;
    if ((await call(["send-keys", "-t", "usage", "-l", "/usage"])).exitCode !== 0) return unreadable;
    if (!await screen(s => /plan and on-demand usage/i.test(s) && /\/usage/.test(s), 3_000)) return unreadable;
    if ((await call(["send-keys", "-t", "usage", "Enter"])).exitCode !== 0) return unreadable;
    // The reading is timed when its panel is captured (technical design, "The schedule").
    let usage: CursorUsage | undefined;
    const panel = await screen(s => (usage = parseCursorPanel(s, new Date().toISOString())) !== undefined, 8_000);
    if (!panel || !usage) return unreadable;
    if (!await sameAccount(isolated)) return { problem: CURSOR_USAGE_ACCOUNT_CHANGED, failed: true };
    return { usage };
  } finally {
    await runHelper(tmux, ["-L", socket, "kill-server"], { cwd: directory, env, timeoutMs: 3_000 });
    await rm(directory, { recursive: true, force: true });
  }
}
