// Read the plan's usage limit with the CLI's own `agent usage --json`. It sends no model request
// and changes no setting, so it runs in the person's own profile.
import { takeCursorCliLock } from "./cursor-cli-lock.js";
import { runHelper } from "../platform/helper-process.js";
import { wholePercent } from "../agents/usage-figures.js";

/**
 * Cursor's account usage, read whole from one `agent usage --json` (Kiln Accounts and Usage,
 * "Account Readings"): the plan's monthly allowance for Cursor's own models with its percent used
 * and reset time, when the CLI gives a percent, and the on-demand setting (the CLI's pay-as-you-go
 * mode). The CLI reports no allowance for other providers' models.
 */
export interface CursorUsage {
  limit?: { percent: number; resetsAt?: string };
  onDemand: { state: "off" | "on" | "unknown"; limit?: string };
  observedAt: string;
}

/** Why a read gave no percent. Each is shown as the reason Cursor's limit reads Unknown. */
export const CURSOR_USAGE_UNREADABLE = "Kiln couldn't read Grok Build's usage from `agent usage --json`.";
export const CURSOR_USAGE_NOT_REPORTED = "Grok Build reported no monthly usage percent for this plan.";
export const CURSOR_USAGE_ACCOUNT_CHANGED = "The signed-in Grok Build account changed while its usage was read.";

/** The outcome of one read: the usage, or why there is none. `failed` is a read that didn't finish, as opposed to a report with no percent. */
export type CursorUsageRead = { usage: CursorUsage } | { problem: string; failed: boolean };

/**
 * Parses what `agent usage --json` printed. Undefined when it isn't a whole usage report: the
 * report is missing, its status isn't `ok`, or it names a partial failure, all of which are a read
 * that failed. A whole report whose period isn't monthly or that gives no percent from 0 to 100
 * has no limit.
 *
 *   parseCursorUsage('{"status":"ok","plan":"Pro","period":"monthly","usedPercent":7.5,"resetsAt":"2026-12-24T16:44:36Z","payAsYouGo":{"mode":"disabled"},"partialFailure":null}', at)
 *   // { limit: { percent: 7, resetsAt: "2026-12-24T16:44:36.000Z" }, onDemand: { state: "off" }, observedAt: at }
 */
export function parseCursorUsage(stdout: string, observedAt: string): CursorUsage | undefined {
  let report: unknown;
  try { report = JSON.parse(stdout); } catch { return undefined; }
  if (!report || typeof report !== "object" || Array.isArray(report) || typeof (report as { status?: unknown }).status !== "string") return undefined;
  const { status, period, usedPercent, resetsAt, partialFailure, payAsYouGo } = report as Record<string, unknown>;
  if (status !== "ok" || (partialFailure !== null && partialFailure !== undefined)) return undefined;
  const usage: CursorUsage = { onDemand: onDemandOf(payAsYouGo), observedAt };
  const percent = typeof usedPercent === "number" && Number.isFinite(usedPercent) && usedPercent >= 0 && usedPercent <= 100 ? wholePercent(usedPercent) : undefined;
  if (period === "monthly" && percent !== undefined) {
    const reset = typeof resetsAt === "string" && Number.isFinite(Date.parse(resetsAt)) ? new Date(resetsAt).toISOString() : undefined;
    usage.limit = { percent, ...(reset ? { resetsAt: reset } : {}) };
  }
  return usage;
}

/** The pay-as-you-go mode as the on-demand setting: `disabled` is off, any other mode is on with no limit Kiln can read, none is unknown. */
function onDemandOf(payAsYouGo: unknown): CursorUsage["onDemand"] {
  const mode = payAsYouGo && typeof payAsYouGo === "object" ? (payAsYouGo as { mode?: unknown }).mode : undefined;
  if (mode === "disabled") return { state: "off" };
  if (typeof mode === "string" && mode.trim()) return { state: "on" };
  return { state: "unknown" };
}

/** The billing review's status and exposure for the on-demand setting a read gave. */
export function onDemandSpending(onDemand: CursorUsage["onDemand"]): { status: "overflow-off" | "payable" | "overflow-unknown"; exposure?: string } {
  if (onDemand.state === "off") return { status: "overflow-off" };
  if (onDemand.state === "on") return { status: "payable", ...(onDemand.limit ? { exposure: onDemand.limit } : {}) };
  return { status: "overflow-unknown" };
}

/**
 * One usage read, bracketed by `sameAccount`, which reads the account before and after it: a
 * sign-in that changed during the read gives no usage. The reading is timed when the CLI answers.
 */
export async function readCursorUsage(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal, sameAccount: () => Promise<boolean>): Promise<CursorUsageRead> {
  if (!await sameAccount()) return { problem: CURSOR_USAGE_ACCOUNT_CHANGED, failed: true };
  // The CLI asks its background service, which may need to start first.
  // A terminal that starts while this read runs opens no conversation.
  const release = await takeCursorCliLock(env, () => !!signal?.aborted);
  const result = await runHelper(executable, ["usage", "--json"], { cwd, env, signal, timeoutMs: 20_000 }).finally(release);
  const usage = result.exitCode === 0 ? parseCursorUsage(result.stdout, new Date().toISOString()) : undefined;
  if (!usage) return { problem: CURSOR_USAGE_UNREADABLE, failed: true };
  if (!await sameAccount()) return { problem: CURSOR_USAGE_ACCOUNT_CHANGED, failed: true };
  return { usage };
}
