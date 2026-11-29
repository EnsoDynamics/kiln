// Passive CLI observations. A model catalog entry never establishes a payer.
import { resolve } from "node:path";
import { homedir } from "node:os";
import { namedCursorModel, parseCursorSpec } from "../models/cursor-choice.js";
import { readCursorUsage } from "./cursor-usage.js";
import { runHelper } from "../platform/helper-process.js";
import type { Inspection, BillingSummary } from "./inspection.js";

export async function inspectCursor(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal, model: string): Promise<Inspection> {
  const options = { cwd, env, signal, timeoutMs: 5_000 };
  const summary: BillingSummary = { agentId: "cursor", route: "settings", approved: false, observedAt: new Date().toISOString(), sources: [], diagnostics: [] };
  const unavailable = (reason: string): Inspection => ({ summary, identity: null, launchEnv: env, readinessError: reason });
  async function account(profile = env) {
    const [status, about, team] = await Promise.all([["status"], ["about"], ["team", "list"]].map(args => runHelper(executable, [...args, "--format", "json"], { ...options, env: profile })));
    if ([status, about, team].some(r => r?.exitCode !== 0)) throw new Error();
    const login = JSON.parse(status!.stdout), info = JSON.parse(about!.stdout), teams = JSON.parse(team!.stdout).teams;
    const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
    const userId = login.userInfo?.userId;
    const validId = nonempty(userId) || Number.isSafeInteger(userId) && userId > 0;
    if (login.isAuthenticated !== true || !validId || !nonempty(info.subscriptionTier) || !Array.isArray(teams)) throw new Error();
    const loginEmail = login.userInfo.email;
    if (loginEmail != null && !nonempty(loginEmail) || info.userEmail != null && !nonempty(info.userEmail) || loginEmail && info.userEmail && loginEmail !== info.userEmail) throw new Error();
    if (teams.some(team => !team || typeof team.isActive !== "boolean" || !(nonempty(team.id) || Number.isSafeInteger(team.id) && team.id > 0))) throw new Error();
    const active = teams.filter(t => t.isActive === true);
    if (teams.length && active.length !== 1) throw new Error();
    return { id: String(userId), email: info.userEmail ?? loginEmail, team: active.length ? String(active[0].id) : null, plan: info.subscriptionTier, version: info.cliVersion, host: info.agentHost };
  }
  try {
    const first = await account();
    const bedrock = await runHelper(executable, ["bedrock", "status"], options);
    const last = await account();
    if (JSON.stringify(first) !== JSON.stringify(last)) return unavailable("The Cursor account or active team changed during inspection. Refresh spending.");
    summary.plan = first.plan;
    summary.accountId = first.team ?? first.id;
    if (first.email) summary.email = first.email;
    if (bedrock.exitCode !== 0 || !/^Enabled: no\s*$/m.test(bedrock.stdout)) return unavailable("Verify the AWS inference payer and any separate Cursor fee, or disable Bedrock and refresh.");
    if (first.team !== null) return unavailable("Ask the workspace owner to verify the member’s seat, payer and spending terms. This managed Cursor route has not been qualified.");
    const selectedModel = parseCursorSpec(model)?.model ?? (namedCursorModel(model) ? model : undefined);
    if (first.plan === "Pro" && typeof first.version === "string" && first.version.length > 0 && first.host === null && !env.CURSOR_API_ENDPOINT && !env.CURSOR_API_KEY && selectedModel && /^(?:composer-2\.5(?:-fast)?|claude-opus-4[-.]8(?:-thinking)?)$/.test(selectedModel)) {
      const usage = await readCursorUsage(executable, env, signal, async isolated => JSON.stringify(await account(isolated)) === JSON.stringify(first), selectedModel);
      if (!usage) return unavailable("Could not confirm the included pools for this personal plan. Check agent /usage and the local terminal helper (tmux), then refresh.");
      const final = await account();
      const finalBedrock = await runHelper(executable, ["bedrock", "status"], options);
      if (JSON.stringify(first) !== JSON.stringify(final) || finalBedrock.exitCode !== 0 || !/^Enabled: no\s*$/m.test(finalBedrock.stdout)) return unavailable("The Cursor account or Bedrock route changed. Refresh spending.");
      const payer = first.email || first.id;
      summary.route = "subscription";
      if (usage.meter) summary.meter = { ...usage.meter, observedAt: usage.observedAt };
      const identity = { user: first.id, team: first.team, profile: resolve(env.CURSOR_CONFIG_DIR ?? resolve(env.HOME ?? homedir(), ".cursor")), host: first.host };
      return { summary, identity, launchEnv: env, evidence: { agentId: "cursor", credential: identity, charges: [{
        payer, plan: first.plan, route: "Cursor personal included pools", trigger: "On-demand charges after the included allowance, including native delegate requests",
        exposure: usage.exposure ?? "Spending limit unreadable, potentially uncapped", status: usage.status,
        instructions: "The account owner can disable on-demand usage in Cursor Dashboard → Spending. Concurrent or in-flight turns can incur charges if that setting changes.", settingsUrl: "https://cursor.com/dashboard?tab=spending",
      }] } };
    }
    return unavailable(`Cursor has not established every payer for ${model || "this selection"} and its delegated models. Check external keys in Cursor Settings → Models, or choose a qualified route.`);
  } catch { return unavailable("Cannot identify the signed-in Cursor user, active team and plan. Check agent status and refresh."); }
}
