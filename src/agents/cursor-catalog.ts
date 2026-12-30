// Catalog reads use only ACP's read-only model list. Cursor CLI 2.x (Grok Build) ignores
// CURSOR_CONFIG_DIR, so changing a picker control would rewrite the person's own model preference:
// the catalog never sets one (technical design, "Choosing and saving a model"). Each model's context
// window comes from the CLI's own model cache, read and never written.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cursorHome } from "../session/cursor-admission.js";
import type { ModelEntry } from "../account/model-list.js";
import { cursorChoice, cursorKey, namedCursorModel, type CursorChoice } from "../models/cursor-choice.js";
import { runHelper } from "../platform/helper-process.js";
import { MetadataRpc, MetadataUnanswered } from "./codex-metadata-rpc.js";

const methods = new Set(["initialize", "authenticate", "cursor/list_available_models"]);
const refresh = "Cannot read the Grok Build model catalog. Press Refresh in the Accounts card or update Grok Build.";
interface Context { cwd: string; env: NodeJS.ProcessEnv; signal: AbortSignal }
interface Option { id: string; currentValue: string; options: { value: string }[] }
interface NativeModel { name: string; value: string; configOptions: Option[] }

async function inspect(executable: string, args: string[], context: Context) {
  const result = await runHelper(executable, [...args, "--format", "json"], { ...context, timeoutMs: 15_000 });
  if (result.exitCode !== 0) {
    if (/sign[ -]?in|login|unauthenticated/i.test(result.stderr + result.stdout)) throw new Error("Grok Build sign-in failed. Run agent login, then press Refresh in the Accounts card.");
    throw new MetadataUnanswered(refresh);
  }
  try { return JSON.parse(result.stdout); } catch { throw new MetadataUnanswered(refresh); }
}

async function identity(executable: string, context: Context) {
  const status = await inspect(executable, ["status"], context);
  if (typeof status?.isAuthenticated !== "boolean") throw new MetadataUnanswered(refresh);
  if (!status.isAuthenticated || !status.userInfo?.userId) throw new Error("Sign in to Grok Build with agent login, then press Refresh in the Accounts card.");
  const [about, team] = await Promise.all([inspect(executable, ["about"], context), inspect(executable, ["team", "list"], context)]);
  if (!about?.cliVersion || !Array.isArray(team?.teams)) throw new MetadataUnanswered(refresh);
  const active = team.teams.filter((entry: { isActive: boolean }) => entry.isActive);
  if (active.length !== (team.teams.length ? 1 : 0)) throw new Error("Select the active Grok Build team, then press Refresh in the Accounts card.");
  return { user: String(status.userInfo.userId), version: String(about.cliVersion), team: active[0]?.id ?? null };
}

function sameAccount(a: Awaited<ReturnType<typeof identity>>, b: Awaited<ReturnType<typeof identity>>): boolean {
  return a.user === b.user && a.version === b.version && a.team === b.team;
}

// Every combination of the values a model's settings offer, each its own configuration.
function combinations(options: Option[]): Record<string, string>[] {
  let items: Record<string, string>[] = [{}];
  for (const option of options) {
    if (option.options.length * items.length > 1024) throw new Error(refresh);
    items = option.options.flatMap(({ value }) => items.map(prior => ({ ...prior, [option.id]: value })));
  }
  return items;
}

function wellFormed(model: unknown): model is NativeModel {
  const item = model as NativeModel;
  return !!item && typeof item.value === "string" && typeof item.name === "string" && Array.isArray(item.configOptions)
    && item.configOptions.every(option => typeof option?.id === "string" && typeof option.currentValue === "string" && Array.isArray(option.options) && option.options.every(value => typeof value?.value === "string"));
}

/**
 * The configuration a model's settings name, as a choice, when every setting is one the model
 * declares and every value one it offers. A choice with a setting the model doesn't declare, or
 * missing one it does, is not one of its configurations.
 */
function configuration(item: NativeModel, wanted: Record<string, string>): CursorChoice | undefined {
  if (Object.keys(wanted).length !== item.configOptions.length) return;
  if (item.configOptions.some(option => !option.options.some(value => value.value === wanted[option.id]))) return;
  const parameters = Object.fromEntries(Object.entries(wanted).map(([id, value]) => [id, value === "true" ? true : value === "false" ? false : value]));
  return cursorChoice({ agentId: "cursor", model: item.value, parameters });
}

/**
 * Each model's context window, in tokens, by model ID, from the model cache Cursor CLI 2.x keeps
 * for the signed-in account (`$GROK_HOME/agent-host/models_cache.json`): the window `--model <id>`
 * starts with. ACP's model list carries none, and its `session/new`, which does, saves a session
 * in the person's own history. Empty when the cache is missing, unreadable or written by another
 * CLI version than `version`: results then show no context.
 *
 *   contextWindows(env, "2.0.15")  // Map { "composer-2.5" => 200000, "claude-opus-5-5" => 300000, … }
 */
export function contextWindows(env: NodeJS.ProcessEnv, version: string): Map<string, number> {
  const windows = new Map<string, number>();
  let cache: { grok_version?: unknown; models?: Record<string, { name?: unknown; contextTokenLimit?: unknown }> };
  try { cache = JSON.parse(readFileSync(join(cursorHome(env), "agent-host", "models_cache.json"), "utf8")); } catch { return windows; }
  if (cache?.grok_version !== version) return windows;
  for (const model of Object.values(cache?.models ?? {})) {
    if (typeof model?.name === "string" && Number.isSafeInteger(model.contextTokenLimit) && (model.contextTokenLimit as number) > 0) windows.set(model.name, model.contextTokenLimit as number);
  }
  return windows;
}

/** A context window as a result names it: `200K context`, `1M context`. */
export function contextLabel(tokens: number): string {
  return tokens >= 1_000_000 && tokens % 1_000_000 === 0 ? `${tokens / 1_000_000}M context` : `${Math.round(tokens / 1000)}K context`;
}

/**
 * `launchSpec` is the native spec, its settings in the order the model declares them, as Cursor CLI `2026.11.22` launched it.
 * `context` is the model's window; a choice whose own settings name its context shows that instead.
 */
function entryFor(selected: CursorChoice, name: string, launchSpec: string, context?: number): ModelEntry {
  const key = cursorKey(selected);
  const details = Object.entries(selected.parameters).map(([id, value]) => `${id}=${value}`).join(", ");
  return { value: key, resolvedModel: selected.model, cursor: { ...selected, launchSpec }, displayName: [name, details, context && !("context" in selected.parameters) ? contextLabel(context) : ""].filter(Boolean).join(" · "), description: name, supportsEffort: false, supportedEffortLevels: [], supportsAutoMode: false };
}

interface CatalogRequest {
  // A settings command checks only the explicit variants it reads or writes.
  choices?: CursorChoice[];
  // A model searched for: every configuration its settings offer.
  group?: string;
  scope?: (id: string) => void;
  // The browser reader publishes verified entries as they arrive.
  publish?: (entries: ModelEntry[]) => void;
}

/**
 * Cursor's named models from ACP's `cursor/list_available_models`, read between two reads of the
 * signed-in user, active team and CLI version. Each model's entry is its settings' current values,
 * the configuration `--model <id>` alone starts. The model named by `group`, and each requested
 * choice the list declares, add their configurations too.
 *
 *   await readCursorCatalog("agent", context)
 *   // [{ value: "composer-2.5[fast=true]", resolvedModel: "composer-2.5", displayName: "Composer 2.5 · fast=true · 200K context", … }]
 */
export async function readCursorCatalog(executable: string, context: Context, request: CatalogRequest = {}): Promise<ModelEntry[]> {
  const before = await identity(executable, context);
  const rpc = new MetadataRpc(executable, context.cwd, context.env, context.signal, 30_000, ["acp"], "cursor", methods);
  let models: NativeModel[];
  try {
    await rpc.call("initialize", { protocolVersion: 1, clientCapabilities: { _meta: { parameterizedModelPicker: true } }, clientInfo: { name: "kiln", version: "1" } });
    await rpc.call("authenticate", { methodId: "cursor_login" });
    const catalog = await rpc.call<{ models: unknown }>("cursor/list_available_models");
    if (!Array.isArray(catalog?.models) || !catalog.models.every(wellFormed)) throw new MetadataUnanswered(refresh);
    models = catalog.models.filter(model => namedCursorModel(model.value));
  } finally { await rpc.close(); }
  if (!sameAccount(before, await identity(executable, context))) throw new Error("Grok Build account or team changed. Press Refresh in the Accounts card.");
  const entries = new Map<string, ModelEntry>();
  const windows = contextWindows(context.env, before.version);
  const add = (item: NativeModel, wanted: Record<string, string>) => {
    const selected = configuration(item, wanted);
    const launchSpec = `${item.value}[${item.configOptions.map(option => `${option.id}=${wanted[option.id]}`).join(",")}]`;
    if (selected && !entries.has(cursorKey(selected))) entries.set(cursorKey(selected), entryFor(selected, item.name, launchSpec, windows.get(item.value)));
  };
  for (const item of models) add(item, Object.fromEntries(item.configOptions.map(option => [option.id, option.currentValue])));
  for (const item of models) {
    if (item.value === request.group) for (const wanted of combinations(item.configOptions)) add(item, wanted);
    for (const choice of request.choices ?? []) if (choice.model === item.value) add(item, Object.fromEntries(Object.entries(choice.parameters).map(([id, value]) => [id, String(value)])));
  }
  request.publish?.([...entries.values()]);
  request.scope?.(JSON.stringify(before));
  if (!entries.size) throw new Error("Grok Build offers no verified named models on this account. Check team access, then press Refresh in the Accounts card.");
  return [...entries.values()];
}
