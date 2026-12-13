// Model choices for tests (Kiln Phase Model Tiers): a whole PRD runs on one choice, as a PRD
// saved before per-activity choices keeps its old one (AC-KEEP-02), or Model defaults are written
// for every PRD on the test's computer, or one PRD is given settings of its own (Kiln Model Modes).

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Snapshot } from "../engine/snapshot.js";
import { waitFor } from "./engine-harness.js";
import type { Engine } from "../engine/engine.js";
import type { AgentId } from "../state/records.js";
import { MODEL_DEFAULTS_SCHEMA, modelDefaultsPath, prdSettingsPath, type DefaultsRow, type FallbackUse, type FamilyChoice, type ModelChoice, type ModelMode } from "../models/model-defaults.js";

/** The Codex choice the Codex fixtures offer: the latest GPT Sol at high. */
export const CODEX_CHOICE = { agentId: "codex", model: "gpt-6.1-sol", effort: "high" } satisfies ModelChoice;

/**
 * Runs every activity of the engine's PRD that hasn't started on one choice, marked Changed by
 * you, as a PRD whose saved choice was kept (AC-KEEP-02), and reads that choice's agent.
 *
 *   await runPrdOn(h.engine);                                          // every activity on Codex · GPT Sol · high
 *   await runPrdOn(h.engine, { agentId: "claude_code", model: "sonnet", effort: "low" });
 */
export async function runPrdOn(engine: Engine, choice: ModelChoice = CODEX_CHOICE, refresh = true): Promise<void> {
  engine.record.settings.modelChoices.kept = { ...choice };
  engine.modelChoicesChanged();
  if (refresh) await engine.refreshAgents();
}

/** Writes Model defaults for every PRD on the test's computer: the rows given, the rest Kiln's own. */
export function writeModelDefaults(env: NodeJS.ProcessEnv, rows: Partial<Record<"demanding" | "standard" | "mechanical" | "audits" | "requirements" | "refining_design", { first?: FamilyChoice; fallback?: FamilyChoice }>>, fallback?: { enabled?: boolean; threshold?: number }): string {
  const path = modelDefaultsPath(env);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, rows, ...(fallback ? { fallback } : {}) }));
  return path;
}

/** What a current settings file holds: only the fields the person set (Kiln Model Modes, "Settings files"). */
export interface SavedSettings {
  mode?: ModelMode;
  oneModel?: FamilyChoice;
  /** `fallbacks` is a row's ordered list as saved; `fallback` its first alone. */
  rows?: Partial<Record<DefaultsRow, { first?: FamilyChoice; fallback?: FamilyChoice; fallbacks?: FamilyChoice[] }>>;
  /** `threshold` is written as every agent's, as a save of it does; `thresholds` as given. */
  fallback?: { use?: FallbackUse; threshold?: number; thresholds?: Partial<Record<AgentId, number>> };
  /** Choices saved for a requirements skill, for every PRD. */
  skills?: Record<string, FamilyChoice>;
}

/** The settings as schema 5 holds them: one `threshold` becomes every agent's. */
function asWritten(settings: SavedSettings): object {
  if (settings.fallback?.threshold === undefined) return settings;
  const { threshold, ...fallback } = settings.fallback;
  return { ...settings, fallback: { ...fallback, thresholds: { claude_code: threshold, codex: threshold, cursor: threshold, ...fallback.thresholds } } };
}

/**
 * Writes Model defaults as this version saves them, for every PRD on the test's computer: the
 * settings come from a written file until the page and the commands save them.
 *
 *   writeSettings(h.env, { fallback: { use: "everything" } });
 */
export function writeSettings(env: NodeJS.ProcessEnv, settings: SavedSettings): string {
  const path = modelDefaultsPath(env);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ schemaVersion: MODEL_DEFAULTS_SCHEMA, ...asWritten(settings) }));
  return path;
}

/**
 * Gives one PRD settings of its own, in its state directory, which it then reads in place of Model defaults.
 *
 *   writePrdSettings(h.stateDirectory, { mode: "one_model" });
 */
export function writePrdSettings(stateDirectory: string, settings: SavedSettings): string {
  const path = prdSettingsPath(stateDirectory);
  writeFileSync(path, JSON.stringify({ schemaVersion: MODEL_DEFAULTS_SCHEMA, ...asWritten(settings) }));
  return path;
}

/** Wait for the fixture accounts to finish their passive billing reads. */
export async function acceptFixtureWarning(address: string, token: string): Promise<void> {
  const origin = new URL(address).origin;
  const headers = { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" };
  const snapshot = async () => (await (await fetch(origin + "/api/snapshot", { headers })).json()) as Snapshot;
  await waitFor(async () => (await snapshot()).agents.every(a => !a.pending && !a.billing?.pending));

}

/** Switch the launch credential to another scripted subscription. */
export async function reviewSwitchedClaudeAccount(engine: Engine, env: NodeJS.ProcessEnv, account: { email?: string; orgId?: string }) {
  const path = join(engine.stateDirectory, "fixture-claude-account.json");
  env.KILN_STANDIN_ACCOUNT = path;
  writeFileSync(path, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", email: account.email, orgId: account.orgId, subscriptionType: "max" }));
  await engine.refreshBilling(true);
  const billing = engine.billing.view;
  if (!billing.canLaunch) throw new Error("Expected the switched subscription to continue.");
}

export async function reviewCodexFixtureWarning(engine: Engine, env: NodeJS.ProcessEnv) {
  const target = engine.billingTarget("codex", "");
  await engine.billing.refresh(engine.billingCwd, env, [], true, target);

}

/** Introduce a separate billing route while the run is stopped, then restore its subscription. */
export async function introduceExternalBilling(engine: Engine) {
  const env = engine.environment;
  const old = env.ANTHROPIC_API_KEY;
  const org = env.KILN_STANDIN_API_ORG;
  env.KILN_STANDIN_API_ORG = "fixture-api-org";
  env.ANTHROPIC_API_KEY = "offline-test-credential";
  await engine.refreshBilling(true);
  return async () => {
    if (old === undefined) delete env.ANTHROPIC_API_KEY;
    else env.ANTHROPIC_API_KEY = old;
    if (org === undefined) delete env.KILN_STANDIN_API_ORG;
    else env.KILN_STANDIN_API_ORG = org;
    await engine.refreshBilling(true);
  };
}
