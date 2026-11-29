// Model choices for tests (Kiln Phase Model Tiers): a whole PRD runs on one choice, as a PRD
// saved before per-activity choices keeps its old one (AC-KEEP-02), or Model defaults are written
// for every PRD on the test's computer, or one PRD is given settings of its own (Kiln Model Modes).

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Snapshot } from "../engine/snapshot.js";
import { waitFor } from "./engine-harness.js";
import type { Engine } from "../engine/engine.js";
import { modelDefaultsPath, prdSettingsPath, type DefaultsRow, type FallbackUse, type FamilyChoice, type ModelChoice, type ModelMode } from "../models/model-defaults.js";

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
  if (refresh) {
    await engine.refreshAgents();
    const billing = engine.billing.forTarget(engine.billingTarget(choice.agentId, choice.model));
    for (const charge of billing.next?.spending?.charges ?? []) {
      if (charge.required === "warning" && !charge.warningId) await engine.billingCommand("approval", { executionId: billing.executionId, readingId: charge.readingId, kind: "warning", approved: true });
    }
  }
}

/** Writes Model defaults for every PRD on the test's computer: the rows given, the rest Kiln's own. */
export function writeModelDefaults(env: NodeJS.ProcessEnv, rows: Partial<Record<"demanding" | "standard" | "mechanical" | "audits", { first?: FamilyChoice; fallback?: FamilyChoice }>>, fallback?: { enabled?: boolean; threshold?: number }): string {
  const path = modelDefaultsPath(env);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, rows, ...(fallback ? { fallback } : {}) }));
  return path;
}

/** What a schema 2 settings file holds: only the fields the person set (Kiln Model Modes, "Settings files"). */
export interface SavedSettings {
  mode?: ModelMode;
  oneModel?: FamilyChoice;
  rows?: Partial<Record<DefaultsRow, { first?: FamilyChoice; fallback?: FamilyChoice }>>;
  fallback?: { use?: FallbackUse; threshold?: number };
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
  writeFileSync(path, JSON.stringify({ schemaVersion: 2, ...settings }));
  return path;
}

/**
 * Gives one PRD settings of its own, in its state directory, which it then reads in place of Model defaults.
 *
 *   writePrdSettings(h.stateDirectory, { mode: "one_model" });
 */
export function writePrdSettings(stateDirectory: string, settings: SavedSettings): string {
  const path = prdSettingsPath(stateDirectory);
  writeFileSync(path, JSON.stringify({ schemaVersion: 2, ...settings }));
  return path;
}

/** Complete the stand-in personal account's warning through the same controller route as the browser. */
export async function acceptFixtureWarning(address: string, token: string): Promise<void> {
  const origin = new URL(address).origin;
  const headers = { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" };
  const snapshot = async () => (await (await fetch(origin + "/api/snapshot", { headers })).json()) as Snapshot;
  await waitFor(async () => (await snapshot()).agents.every(a => !a.pending && !a.billing?.pending));
  for (const agent of (await snapshot()).agents) {
    const billing = agent.billing;
    const charge = billing?.next?.spending?.charges.find(c => c.required === "warning" && !c.warningId);
    if (!billing || !charge || !billing.next?.canApprove) continue;
    const response = await fetch(origin + "/api/billing/approval", { method: "POST", headers, body: JSON.stringify({ executionId: billing.executionId, readingId: charge.readingId, kind: "warning", approved: true }) });
    if (!response.ok) throw new Error("The fixture spending warning could not be acknowledged: " + await response.text());
  }
}

/** Switch both the launch credential and the warning decision to the scripted account. */
export async function reviewSwitchedClaudeAccount(engine: Engine, env: NodeJS.ProcessEnv, account: { email?: string; orgId?: string }) {
  const path = join(engine.stateDirectory, "fixture-claude-account.json");
  env.KILN_STANDIN_ACCOUNT = path;
  writeFileSync(path, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", email: account.email, orgId: account.orgId, subscriptionType: "max" }));
  await engine.refreshBilling(true);
  const billing = engine.billing.view;
  const charge = billing.next?.spending?.charges.find(c => c.required === "warning" && !c.warningId);
  if (!charge) throw new Error("Expected the new Claude account to need its own spending warning.");
  await engine.billingCommand("approval", { executionId: billing.executionId, readingId: charge.readingId, kind: "warning", approved: true });
}

export async function reviewCodexFixtureWarning(engine: Engine, env: NodeJS.ProcessEnv) {
  const target = engine.billingTarget("codex", "");
  await engine.billing.refresh(engine.billingCwd, env, [], true, target);
  const billing = engine.billing.forTarget(target);
  const charge = billing.next?.spending?.charges[0];
  if (charge?.required === "warning" && !charge.warningId) {
    await engine.billingCommand("approval", { executionId: billing.executionId, readingId: charge.readingId, kind: "warning", approved: true });
  }
}

/** Withdraw the fixture's reviewed seat through the real authority, as on the spending panel. */
export async function withdrawFixtureWarning(engine: Engine) {
  const view = engine.billing.view;
  const warning = view.decisions!.find(d => d.kind === "warning")!;
  await engine.billingCommand("clear", { executionId: view.executionId, decisionId: warning.id });
  return async () => {
    await engine.refreshBilling(true);
    await engine.billingCommand("approval", { executionId: view.executionId, readingId: engine.billing.view.next!.readingId, kind: "warning", approved: true });
  };
}
