// Catalog reads use only ACP's read-only model list. Cursor CLI 2.x (Grok Build) ignores
// CURSOR_CONFIG_DIR, so changing a picker control would rewrite the person's own model preference:
// the catalog never sets one (technical design, "Choosing and saving a model").
import type { ModelEntry } from "../account/model-list.js";
import { cursorChoice, cursorKey, namedCursorModel, type CursorChoice } from "../models/cursor-choice.js";
import { runHelper } from "../platform/helper-process.js";
import { MetadataRpc } from "./codex-metadata-rpc.js";

const methods = new Set(["initialize", "authenticate", "cursor/list_available_models"]);
const refresh = "Cannot read the Cursor model catalog. Press Refresh in the Accounts card or update Cursor CLI.";
interface Context { cwd: string; env: NodeJS.ProcessEnv; signal: AbortSignal }
interface Option { id: string; currentValue: string; options: { value: string }[] }
interface NativeModel { name: string; value: string; configOptions: Option[] }

async function inspect(executable: string, args: string[], context: Context) {
  const result = await runHelper(executable, [...args, "--format", "json"], { ...context, timeoutMs: 15_000 });
  if (result.exitCode !== 0) throw new Error(args[0] === "status" ? "Cursor sign-in failed. Run agent login, then press Refresh in the Accounts card." : refresh);
  try { return JSON.parse(result.stdout); } catch { throw new Error(refresh); }
}

async function identity(executable: string, context: Context) {
  const status = await inspect(executable, ["status"], context);
  if (!status.isAuthenticated || !status.userInfo?.userId) throw new Error("Sign in to Cursor with agent login, then press Refresh in the Accounts card.");
  const [about, team] = await Promise.all([inspect(executable, ["about"], context), inspect(executable, ["team", "list"], context)]);
  if (!about.cliVersion || !Array.isArray(team.teams)) throw new Error(refresh);
  const active = team.teams.filter((entry: { isActive: boolean }) => entry.isActive);
  if (active.length !== (team.teams.length ? 1 : 0)) throw new Error("Select the active Cursor team, then press Refresh in the Accounts card.");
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

/** `launchSpec` is the native spec, its settings in the order the model declares them, as Cursor CLI `2026.11.22` launched it. */
function entryFor(selected: CursorChoice, name: string, launchSpec: string): ModelEntry {
  const key = cursorKey(selected);
  const details = Object.entries(selected.parameters).map(([id, value]) => `${id}=${value}`).join(", ");
  return { value: key, resolvedModel: selected.model, cursor: { ...selected, launchSpec }, displayName: [name, details].filter(Boolean).join(" · "), description: name, supportsEffort: false, supportedEffortLevels: [], supportsAutoMode: false };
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
 *   // [{ value: "composer-2.5[fast=true]", resolvedModel: "composer-2.5", displayName: "Composer 2.5 · fast=true", … }]
 */
export async function readCursorCatalog(executable: string, context: Context, request: CatalogRequest = {}): Promise<ModelEntry[]> {
  const before = await identity(executable, context);
  const rpc = new MetadataRpc(executable, context.cwd, context.env, context.signal, 30_000, ["acp"], "Cursor", methods);
  let models: NativeModel[];
  try {
    await rpc.call("initialize", { protocolVersion: 1, clientCapabilities: { _meta: { parameterizedModelPicker: true } }, clientInfo: { name: "kiln", version: "1" } });
    await rpc.call("authenticate", { methodId: "cursor_login" });
    const catalog = await rpc.call<{ models: unknown }>("cursor/list_available_models");
    if (!Array.isArray(catalog?.models) || !catalog.models.every(wellFormed)) throw new Error(refresh);
    models = catalog.models.filter(model => namedCursorModel(model.value));
  } finally { await rpc.close(); }
  if (!sameAccount(before, await identity(executable, context))) throw new Error("Cursor account or team changed. Press Refresh in the Accounts card.");
  const entries = new Map<string, ModelEntry>();
  const add = (item: NativeModel, wanted: Record<string, string>) => {
    const selected = configuration(item, wanted);
    const launchSpec = `${item.value}[${item.configOptions.map(option => `${option.id}=${wanted[option.id]}`).join(",")}]`;
    if (selected && !entries.has(cursorKey(selected))) entries.set(cursorKey(selected), entryFor(selected, item.name, launchSpec));
  };
  for (const item of models) add(item, Object.fromEntries(item.configOptions.map(option => [option.id, option.currentValue])));
  for (const item of models) {
    if (item.value === request.group) for (const wanted of combinations(item.configOptions)) add(item, wanted);
    for (const choice of request.choices ?? []) if (choice.model === item.value) add(item, Object.fromEntries(Object.entries(choice.parameters).map(([id, value]) => [id, String(value)])));
  }
  request.publish?.([...entries.values()]);
  request.scope?.(JSON.stringify(before));
  if (!entries.size) throw new Error("Cursor offers no verified named models on this account. Check team access, then press Refresh in the Accounts card.");
  return [...entries.values()];
}
