// Passive CLI observations. A model catalog entry never establishes a payer.
import { resolve } from "node:path";
import { namedCursorModel, parseCursorSpec } from "../models/cursor-choice.js";
import { CURSOR_USAGE_ACCOUNT_CHANGED, CURSOR_USAGE_NOT_REPORTED, onDemandSpending, readCursorUsage, type CursorUsage } from "./cursor-usage.js";
import { runHelper } from "../platform/helper-process.js";
import { cursorHome } from "../session/cursor-admission.js";
import type { Inspection, BillingSummary } from "./inspection.js";

/** CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Cursor through an API connection billed apart from the subscription. */
export const cursorApiConnection = (env: NodeJS.ProcessEnv): boolean => !!(env.CURSOR_API_KEY || env.CURSOR_API_ENDPOINT);
/** The individual plans Kiln runs Grok Build on, by the `subscriptionTier` its `about` command reports. */
const CURSOR_PLANS = /^(?:pro|pro[ _-]?(?:\+|plus)|ultra)$/i;
/**
 * Whether Kiln runs Grok Build on this plan. A team's seat is refused by its team, whatever its plan.
 *
 *   cursorPlanSupported("Ultra")     // true
 *   cursorPlanSupported("Business")  // false
 */
export const cursorPlanSupported = (plan: string): boolean => CURSOR_PLANS.test(plan.trim());
const cursorPlanUnsupported = (plan: string): string => `Kiln runs Grok Build on an individual Pro, Pro+ or Ultra plan. This account is on the ${plan} plan.`;
/** Native resume uses the saved conversation and its current CLI credentials. An
 * unavailable account detail is optional. Positive evidence of a different route is not. */
export async function inspectCursorContinuation(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<Inspection> {
  const summary: BillingSummary = { agentId: "cursor", route: "subscription", approved: false, observedAt: new Date().toISOString(), sources: [], diagnostics: [] };
  const refuse = (readinessError: string): Inspection => ({ summary: { ...summary, route: "settings" }, launchEnv: env, identity: null, readinessError });
  if (cursorApiConnection(env)) return refuse("The current Grok Build API connection has separate, unqualified billing. Restore the native subscription or choose a qualified route.");
  const options = { cwd, env, signal, timeoutMs: 5000 };
  const [auth, about, membership, bedrock] = await Promise.all([
    ["status", "--format", "json"], ["about", "--format", "json"], ["team", "list", "--format", "json"], ["bedrock", "status"],
  ].map(args => runHelper(executable, args, options)));
  signal.throwIfAborted();
  const parsed = (result: typeof auth) => {
    if (result?.exitCode !== 0) return;
    try { return JSON.parse(result.stdout); } catch { return; }
  };
  const login = parsed(auth), info = parsed(about), teams = parsed(membership)?.teams;
  if (login?.isAuthenticated === false) return refuse("Sign in to Grok Build and resume this conversation.");
  if (/^Enabled: yes\s*$/mi.test(bedrock?.stdout ?? "") || info?.agentHost) return refuse("The current Grok Build connection uses an unqualified external billing route.");
  if (Array.isArray(teams) && teams.length) return refuse("The current Grok Build seat has not been qualified for this billing route.");
  if (info?.subscriptionTier && !cursorPlanSupported(String(info.subscriptionTier))) return refuse(cursorPlanUnsupported(String(info.subscriptionTier)));
  if (info?.cliVersion !== undefined && !cursorSessionsSupported(info.cliVersion)) return refuse(CURSOR_SESSIONS_UNSUPPORTED);
  if (typeof info?.subscriptionTier === "string") summary.plan = info.subscriptionTier;
  const email = info?.userEmail ?? login?.userInfo?.email;
  if (typeof email === "string" && email) summary.email = email;
  if (login?.userInfo?.userId) summary.accountId = String(login.userInfo.userId);
  return { summary, identity: null, launchEnv: env, evidence: { agentId: "cursor", credential: null, subscription: true, charges: [{
    payer: summary.email ?? "Signed-in Cursor subscription", plan: summary.plan ?? "Cursor subscription", route: "Cursor personal included pools",
    trigger: "On-demand charges after the included allowance, including native delegate requests", status: "overflow-unknown",
    exposure: "Your subscription settings apply", instructions: "Review on-demand usage in Grok Build Dashboard → Spending.", settingsUrl: "https://cursor.com/dashboard?tab=spending",
  }] } };
}

/** Why a Cursor session can't launch or resume on a Cursor CLI older than 2.x: Kiln's session driver is proven only on 2.x (technical design, "Phase 10 session driver on Cursor CLI 2.x"). */
export const CURSOR_SESSIONS_UNSUPPORTED = "Kiln runs Grok Build sessions only on Grok Build 2.x. Install a 2.x release (agent update brings an older CLI up to date), then press Refresh in the Accounts card.";

/**
 * Whether Kiln's session driver has been qualified on this CLI version: major version 2, which
 * Cursor CLI (Grok Build) reports as `2.0.13`. The older `2026.11.22` form is not.
 *
 *   cursorSessionsSupported("2.0.13")              // true
 *   cursorSessionsSupported("2026.11.22-e9042b2")  // false
 */
export function cursorSessionsSupported(version: unknown): boolean {
  return typeof version === "string" && /^2\.\d+\.\d+(?:[-+]|$)/.test(version);
}

/** The signed-in Cursor user as the native account commands report it. */
interface CursorLogin { id?: string | undefined; email?: string | undefined; team: string | null; plan: string; version?: unknown; host?: unknown }

class CursorSignedOut extends Error {}
/** Said of a Cursor CLI that reports no signed-in user. */
export const CURSOR_SIGNED_OUT = "Sign in to Grok Build in a terminal: agent login.";
const CURSOR_UNIDENTIFIED = "Cannot identify the signed-in Grok Build user, active team and plan. Check agent status and refresh.";

/** The account read, tried once more after a failure: the native account commands now and then exit 1 and then succeed. A user signed out is said at once. */
function cursorAccountReader(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal) {
  const options = { cwd, env, signal, timeoutMs: 5_000 };
  async function readAccount(profile: NodeJS.ProcessEnv): Promise<CursorLogin> {
    const [status, about, team] = await Promise.all([["status"], ["about"], ["team", "list"]].map(args => runHelper(executable, [...args, "--format", "json"], { ...options, env: profile })));
    if (status?.exitCode === 0) {
      let login: { isAuthenticated?: unknown } | undefined;
      try { login = JSON.parse(status.stdout); } catch { /* read as unidentified below */ }
      if (login?.isAuthenticated === false) throw new CursorSignedOut();
    }
    if ([status, about, team].some(r => r?.exitCode !== 0)) throw new Error();
    const login = JSON.parse(status!.stdout), info = JSON.parse(about!.stdout), teams = JSON.parse(team!.stdout).teams;
    const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
    const userId = login.userInfo?.userId;
    const validId = nonempty(userId) || Number.isSafeInteger(userId) && userId > 0;
    if (login.isAuthenticated !== true || !nonempty(info.subscriptionTier) || !Array.isArray(teams)) throw new Error();
    const loginEmail = login.userInfo?.email;
    const email = nonempty(info.userEmail) ? info.userEmail : nonempty(loginEmail) ? loginEmail : undefined;
    if (teams.some(team => !team || typeof team.isActive !== "boolean" || !(nonempty(team.id) || Number.isSafeInteger(team.id) && team.id > 0))) throw new Error();
    const active = teams.filter(t => t.isActive === true);
    if (teams.length && active.length !== 1) throw new Error();
    return { id: validId ? String(userId) : undefined, email, team: active.length ? String(active[0].id) : null, plan: info.subscriptionTier, version: info.cliVersion, host: info.agentHost };
  }
  return async function account(profile = env): Promise<CursorLogin> {
    try { return await readAccount(profile); }
    catch (error) {
      if (error instanceof CursorSignedOut || signal.aborted) throw error;
      await new Promise(resolve => setTimeout(resolve, 500));
      return readAccount(profile);
    }
  };
}

/**
 * The passive checks that decide whether Kiln reads usage and launches on this account, for any
 * model: Bedrock off, no managed team, no API connection or agent host, a supported plan, a reported
 * version. The reason the first that fails gives is about the account (AC-BILL-06).
 */
async function cursorAccountProblem(first: CursorLogin, executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<string | undefined> {
  const bedrock = await runHelper(executable, ["bedrock", "status"], { cwd, env, signal, timeoutMs: 5_000 });
  if (bedrock.exitCode !== 0 || !/^Enabled: no\s*$/m.test(bedrock.stdout)) return "Verify the AWS inference payer and any separate Grok Build fee, or disable Bedrock and refresh.";
  if (first.team !== null) return "Ask the workspace owner to verify the member’s seat, payer and spending terms. This managed Grok Build route has not been qualified.";
  if (cursorApiConnection(env)) return "CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Grok Build through an API connection with separate, unqualified billing. Unset it to use the signed-in subscription.";
  if (first.host !== null) return "The current Grok Build connection uses an agent host, an unqualified external billing route. Use the signed-in subscription without an agent host.";
  if (!cursorPlanSupported(first.plan)) return cursorPlanUnsupported(first.plan);
  if (typeof first.version !== "string" || !first.version.length) return "Grok Build didn't report its version, so Kiln can't confirm its billing. Update Grok Build and recheck.";
  return undefined;
}

/** Whether the route the checks passed on still holds after the usage read. */
async function routeStillQualified(final: CursorLogin, executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<boolean> {
  const bedrock = await runHelper(executable, ["bedrock", "status"], { cwd, env, signal, timeoutMs: 5_000 });
  return bedrock.exitCode === 0 && /^Enabled: no\s*$/m.test(bedrock.stdout) && final.host === null && final.team === null && cursorPlanSupported(final.plan);
}

/**
 * Cursor CLI's account reading (Kiln Accounts and Usage, "Account Readings"): who is signed in, the
 * plan, and, once the account's passive checks pass, its usage, whatever models the run chose. The
 * usage read is bracketed by account reads, so a sign-in that changed during it gives no usage.
 * `at` is when the attempt finished. `failed` marks an attempt that didn't finish reading; a
 * signed-out user, a check that fails or a report with no percent is a reading.
 *
 *   await readCursorAccount("agent", cwd, env, signal)
 *   // { at, account: { id: "42", email: "sam@acme-shop.dev", plan: "Pro" }, usage: { limit: { percent: 7, resetsAt }, onDemand: { state: "off" }, observedAt } }
 */
export interface CursorAccountReading {
  startedAt: string;
  at: string;
  signedOut?: true;
  /** The account couldn't be read, or isn't one Kiln reads usage for; no usage was read. */
  problem?: string;
  account?: { id?: string | undefined; email?: string | undefined; plan: string };
  usage?: CursorUsage;
  /** Why the read gave no percent: an unreadable report, a sign-in change during the read, or a report with no monthly percent. */
  usageProblem?: string;
  failed?: true;
}

export async function readCursorAccount(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<CursorAccountReading> {
  const startedAt = new Date().toISOString();
  const done = (reading: Omit<CursorAccountReading, "startedAt" | "at">): CursorAccountReading => ({ startedAt, at: new Date().toISOString(), ...reading });
  const account = cursorAccountReader(executable, cwd, env, signal);
  let first: CursorLogin;
  try { first = await account(); }
  catch (error) { return done(error instanceof CursorSignedOut ? { signedOut: true, problem: CURSOR_SIGNED_OUT } : { problem: CURSOR_UNIDENTIFIED, failed: true }); }
  const identity = { id: first.id, email: first.email, plan: first.plan };
  try {
    const problem = await cursorAccountProblem(first, executable, cwd, env, signal);
    if (problem) return done({ account: identity, problem });
    const read = await readCursorUsage(executable, cwd, env, signal, async () => JSON.stringify(await account()) === JSON.stringify(first));
    const final = await account();
    if (final.id !== first.id || !await routeStillQualified(final, executable, cwd, env, signal)) return done({ account: identity, usageProblem: CURSOR_USAGE_ACCOUNT_CHANGED, failed: true });
    if ("problem" in read) return done({ account: identity, usageProblem: read.problem, ...(read.failed ? { failed: true as const } : {}) });
    return done({ account: identity, usage: read.usage, ...(read.usage.limit ? {} : { usageProblem: CURSOR_USAGE_NOT_REPORTED }) });
  } catch {
    if (signal.aborted) throw new Error("Grok Build's account reading was cancelled.");
    return done({ account: identity, problem: CURSOR_UNIDENTIFIED, failed: true });
  }
}

/**
 * The billing reading of one Cursor model. A qualified model reads the account's usage: its own
 * read, bracketed, for a launch, or `panel`, the account reading every Cursor target shares,
 * otherwise. An own read's usage rides the inspection (`cursorUsage`) so it can replace the account
 * reading when the signed-in account is unchanged. A model refused here, or a CLI Kiln's session
 * driver hasn't been qualified on, reads no usage.
 */
export async function inspectCursor(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal, model: string, panel?: () => Promise<CursorAccountReading>): Promise<Inspection> {
  const summary: BillingSummary = { agentId: "cursor", route: "settings", approved: false, observedAt: new Date().toISOString(), sources: [], diagnostics: [] };
  const unavailable = (reason: string, about?: "model"): Inspection => ({ summary, identity: null, launchEnv: env, readinessError: reason, ...(about ? { reasonAbout: about } : {}) });
  // A fact that can't be read is optional for a saved conversation (AC-SPEND-04): it continues on the
  // terms native resume establishes, which refuse only on positive evidence, a sign-out included.
  const unread = async (reason: string): Promise<Inspection> => {
    const continuation = await inspectCursorContinuation(executable, cwd, env, signal);
    return continuation.readinessError || !continuation.evidence ? unavailable(reason) : { ...unavailable(reason), canContinueSubscription: true, continuation: continuation.evidence };
  };
  const account = cursorAccountReader(executable, cwd, env, signal);
  try {
    const startedAt = new Date().toISOString();
    const first = await account();
    summary.plan = first.plan;
    if (first.team ?? first.id) summary.accountId = (first.team ?? first.id)!;
    if (first.email) summary.email = first.email;
    // What stops every model on the account is a reason about the account; only a model outside the qualified list is one about the model (AC-BILL-06).
    const problem = await cursorAccountProblem(first, executable, cwd, env, signal);
    if (problem) return await unread(problem);
    const selectedModel = parseCursorSpec(model)?.model ?? (namedCursorModel(model) ? model : undefined);
    if (selectedModel && /^(?:composer-2\.5(?:-fast)?|claude-opus-4[-.]8(?:-thinking)?)$/.test(selectedModel)) {
      if (!cursorSessionsSupported(first.version)) return unavailable(CURSOR_SESSIONS_UNSUPPORTED);
      let usage: CursorUsage | undefined;
      let own: CursorAccountReading | undefined;
      if (panel) {
        const shared = await panel();
        if (shared.account?.id !== undefined && shared.account.id === first.id) usage = shared.usage;
      } else {
        const read = await readCursorUsage(executable, cwd, env, signal, async () => JSON.stringify(await account()) === JSON.stringify(first));
        if ("usage" in read) usage = read.usage;
        own = { startedAt, at: "", account: { id: first.id, email: first.email, plan: first.plan }, ...("usage" in read ? { usage: read.usage, ...(read.usage.limit ? {} : { usageProblem: CURSOR_USAGE_NOT_REPORTED }) } : { usageProblem: read.problem, ...(read.failed ? { failed: true as const } : {}) }) };
      }
      const final = await account();
      if (!await routeStillQualified(final, executable, cwd, env, signal)) return await unread("The effective Grok Build billing route changed. Check the new route before using it.");
      if (final.id) summary.accountId = final.id;
      else delete summary.accountId;
      if (final.email) summary.email = final.email; else delete summary.email;
      const sameUser = final.id !== undefined && final.id === first.id;
      const payer = final.email ?? final.id ?? "Signed-in Cursor subscription";
      summary.route = "subscription";
      const spending = sameUser && usage ? onDemandSpending(usage.onDemand) : undefined;
      const identity = { user: final.id, team: first.team, profile: resolve(cursorHome(env)), host: first.host };
      return { summary, identity, launchEnv: env, ...(own && sameUser ? { cursorUsage: { ...own, at: new Date().toISOString() } } : {}), evidence: { agentId: "cursor", credential: identity, subscription: true, charges: [{
        payer, plan: first.plan, route: "Cursor personal included pools", trigger: "On-demand charges after the included allowance, including native delegate requests",
        exposure: spending?.exposure ?? "Spending limit unreadable, potentially uncapped", status: spending?.status ?? "overflow-unknown",
        instructions: "The account owner can disable on-demand usage in Grok Build Dashboard → Spending. Concurrent or in-flight turns can incur charges if that setting changes.", settingsUrl: "https://cursor.com/dashboard?tab=spending",
      }] } };
    }
    return unavailable(`Grok Build has not established every payer for ${model || "this selection"} and its delegated models. Check external keys in Grok Build Settings → Models, or choose a qualified route.`, "model");
  } catch (error) {
    // A sign-out is not a failed read.
    if (error instanceof CursorSignedOut || signal.aborted) return unavailable(CURSOR_UNIDENTIFIED);
    return await unread(CURSOR_UNIDENTIFIED);
  }
}
