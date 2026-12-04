// Passive CLI observations. A model catalog entry never establishes a payer.
import { resolve } from "node:path";
import { homedir } from "node:os";
import { namedCursorModel, parseCursorSpec } from "../models/cursor-choice.js";
import { readCursorUsage } from "./cursor-usage.js";
import { runHelper } from "../platform/helper-process.js";
import type { Inspection, BillingSummary } from "./inspection.js";

/** Native resume uses the saved conversation and its current CLI credentials. An
 * unavailable account detail is optional. Positive evidence of a different route is not. */
export async function inspectCursorContinuation(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<Inspection> {
  const summary: BillingSummary = { agentId: "cursor", route: "subscription", approved: false, observedAt: new Date().toISOString(), sources: [], diagnostics: [] };
  const refuse = (readinessError: string): Inspection => ({ summary: { ...summary, route: "settings" }, launchEnv: env, identity: null, readinessError });
  if (env.CURSOR_API_KEY || env.CURSOR_API_ENDPOINT) return refuse("The current Cursor API connection has separate, unqualified billing. Restore the native subscription or choose a qualified route.");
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
  if (login?.isAuthenticated === false) return refuse("Sign in to Cursor and resume this conversation.");
  if (/^Enabled: yes\s*$/mi.test(bedrock?.stdout ?? "") || info?.agentHost) return refuse("The current Cursor connection uses an unqualified external billing route.");
  if (Array.isArray(teams) && teams.length || info?.subscriptionTier && info.subscriptionTier !== "Pro") return refuse("The current Cursor seat has not been qualified for this billing route.");
  if (typeof info?.subscriptionTier === "string") summary.plan = info.subscriptionTier;
  const email = info?.userEmail ?? login?.userInfo?.email;
  if (typeof email === "string" && email) summary.email = email;
  if (login?.userInfo?.userId) summary.accountId = String(login.userInfo.userId);
  return { summary, identity: null, launchEnv: env, evidence: { agentId: "cursor", credential: null, subscription: true, charges: [{
    payer: summary.email ?? "Signed-in Cursor subscription", plan: summary.plan ?? "Cursor subscription", route: "Cursor personal included pools",
    trigger: "On-demand charges after the included allowance, including native delegate requests", status: "overflow-unknown",
    exposure: "Your subscription settings apply", instructions: "Review on-demand usage in Cursor Dashboard → Spending.", settingsUrl: "https://cursor.com/dashboard?tab=spending",
  }] } };
}

export async function inspectCursor(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal, model: string): Promise<Inspection> {
  const options = { cwd, env, signal, timeoutMs: 5_000 };
  const summary: BillingSummary = { agentId: "cursor", route: "settings", approved: false, observedAt: new Date().toISOString(), sources: [], diagnostics: [] };
  const unavailable = (reason: string, about?: "model"): Inspection => ({ summary, identity: null, launchEnv: env, readinessError: reason, ...(about ? { reasonAbout: about } : {}) });
  /** The account read, tried once more after a failure: the native account commands now and then exit 1 and then succeed. */
  async function account(profile = env) {
    try { return await readAccount(profile); }
    catch {
      if (signal.aborted) throw new Error();
      await new Promise(resolve => setTimeout(resolve, 500));
      return readAccount(profile);
    }
  }
  async function readAccount(profile: NodeJS.ProcessEnv) {
    const [status, about, team] = await Promise.all([["status"], ["about"], ["team", "list"]].map(args => runHelper(executable, [...args, "--format", "json"], { ...options, env: profile })));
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
  try {
    const first = await account();
    const bedrock = await runHelper(executable, ["bedrock", "status"], options);
    summary.plan = first.plan;
    if (first.team ?? first.id) summary.accountId = (first.team ?? first.id)!;
    if (first.email) summary.email = first.email;
    if (bedrock.exitCode !== 0 || !/^Enabled: no\s*$/m.test(bedrock.stdout)) return unavailable("Verify the AWS inference payer and any separate Cursor fee, or disable Bedrock and refresh.");
    if (first.team !== null) return unavailable("Ask the workspace owner to verify the member’s seat, payer and spending terms. This managed Cursor route has not been qualified.");
    // What stops every model on the account is a reason about the account; only a model outside the qualified list is one about the model (AC-BILL-06).
    if (env.CURSOR_API_KEY || env.CURSOR_API_ENDPOINT) return unavailable("CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Cursor through an API connection with separate, unqualified billing. Unset it to use the signed-in subscription.");
    if (first.host !== null) return unavailable("The current Cursor connection uses an agent host, an unqualified external billing route. Use the signed-in subscription without an agent host.");
    if (first.plan !== "Pro") return unavailable(`Kiln has qualified Cursor's Pro plan only; this account's ${first.plan} plan has not been qualified.`);
    if (typeof first.version !== "string" || !first.version.length) return unavailable("Cursor CLI didn't report its version, so Kiln can't confirm its billing. Update Cursor CLI and recheck.");
    const selectedModel = parseCursorSpec(model)?.model ?? (namedCursorModel(model) ? model : undefined);
    if (selectedModel && /^(?:composer-2\.5(?:-fast)?|claude-opus-4[-.]8(?:-thinking)?)$/.test(selectedModel)) {
      const usage = await readCursorUsage(executable, env, signal, async isolated => JSON.stringify(await account(isolated)) === JSON.stringify(first), selectedModel);
      const final = await account();
      const finalBedrock = await runHelper(executable, ["bedrock", "status"], options);
      if (finalBedrock.exitCode !== 0 || !/^Enabled: no\s*$/m.test(finalBedrock.stdout) || final.host !== null || final.team !== null || final.plan !== "Pro") return unavailable("The effective Cursor billing route changed. Check the new route before using it.");
      if (final.id) summary.accountId = final.id;
      else delete summary.accountId;
      summary.email = final.email;
      const sameUser = final.id !== undefined && final.id === first.id;
      const payer = final.email ?? final.id ?? "Signed-in Cursor subscription";
      summary.route = "subscription";
      if (sameUser && usage?.meter) summary.meter = { ...usage.meter, observedAt: usage.observedAt };
      const identity = { user: final.id, team: first.team, profile: resolve(env.CURSOR_CONFIG_DIR ?? resolve(env.HOME ?? homedir(), ".cursor")), host: first.host };
      return { summary, identity, launchEnv: env, evidence: { agentId: "cursor", credential: identity, subscription: true, charges: [{
        payer, plan: first.plan, route: "Cursor personal included pools", trigger: "On-demand charges after the included allowance, including native delegate requests",
        exposure: (sameUser ? usage?.exposure : undefined) ?? "Spending limit unreadable, potentially uncapped", status: sameUser && usage ? usage.status : "overflow-unknown",
        instructions: "The account owner can disable on-demand usage in Cursor Dashboard → Spending. Concurrent or in-flight turns can incur charges if that setting changes.", settingsUrl: "https://cursor.com/dashboard?tab=spending",
      }] } };
    }
    return unavailable(`Cursor has not established every payer for ${model || "this selection"} and its delegated models. Check external keys in Cursor Settings → Models, or choose a qualified route.`, "model");
  } catch { return unavailable("Cannot identify the signed-in Cursor user, active team and plan. Check agent status and refresh."); }
}
