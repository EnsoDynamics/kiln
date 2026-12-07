// Catalog reads use only native picker operations. Changing picker controls writes the native
// preference, so the helper runs in a disposable profile and verifies its account on both ends.
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelEntry } from "../account/model-list.js";
import { cursorChoice, cursorKey, namedCursorModel, parseCursorSpec, type CursorChoice } from "../models/cursor-choice.js";
import { runHelper } from "../platform/helper-process.js";
import { MetadataRpc } from "./codex-metadata-rpc.js";

const methods = new Set(["initialize", "authenticate", "cursor/list_available_models", "session/new", "session/set_config_option"]);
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

// Walk adjacent combinations so a valid transition usually needs a single native selection.
// Only the tuple the picker actually selects and persists becomes an entry.
function candidates(options: Option[]): Record<string, string>[] {
  let items: Record<string, string>[] = [{}];
  for (const option of options) {
    if (!Array.isArray(option.options) || option.options.length * items.length > 1024) throw new Error(refresh);
    items = option.options.flatMap(({ value }, index) => (index % 2 ? items.slice().reverse() : items).map(prior => ({ ...prior, [option.id]: value })));
  }
  return items;
}

async function initialize(rpc: MetadataRpc, parameterized: boolean) {
  await rpc.call("initialize", { protocolVersion: 1, clientCapabilities: { _meta: { parameterizedModelPicker: parameterized } }, clientInfo: { name: "kiln", version: "1" } });
  await rpc.call("authenticate", { methodId: "cursor_login" });
}

function entryFor(selected: CursorChoice, name: string, launchSpec = cursorKey(selected)): ModelEntry {
  const key = cursorKey(selected);
  const details = Object.entries(selected.parameters).map(([id, value]) => `${id}=${value}`).join(", ");
  return { value: key, resolvedModel: selected.model, cursor: { ...selected, launchSpec }, displayName: [name, details].filter(Boolean).join(" · "), description: name, supportsEffort: false, supportedEffortLevels: [], supportsAutoMode: false };
}

interface CatalogRequest {
  // A settings command checks only the explicit variants it reads or writes.
  choices?: CursorChoice[];
  group?: string;
  scope?: (id: string) => void;
  // The browser reader publishes verified entries as they arrive.
  publish?: (entries: ModelEntry[]) => void;
}

async function readPresets(rpc: MetadataRpc, directory: string, profile: string, entries: Map<string, ModelEntry>, request: CatalogRequest, publish: () => Promise<void>): Promise<void> {
  await initialize(rpc, true);
  const { models } = await rpc.call<{ models: NativeModel[] }>("cursor/list_available_models");
  if (!Array.isArray(models)) throw new Error(refresh);
  const named = models.filter(model => namedCursorModel(model.value));
  if (!named.length) return;
  const { sessionId } = await rpc.call<{ sessionId: string }>("session/new", { cwd: directory, mcpServers: [] });
  const select = async (configId: string, value: string) => {
    const { configOptions } = await rpc.call<{ configOptions: Option[] }>("session/set_config_option", { sessionId, configId, value });
    return Object.fromEntries(configOptions.map(option => [option.id, option.currentValue]));
  };
  for (const item of named) {
    const requested = item.value === request.group ? undefined : (request.choices ?? []).filter(choice => choice.model === item.value && !entries.has(cursorKey(choice)));
    if (requested && !requested.length) continue;
    let current = await select("model", item.value);
    if (current.model !== item.value) continue;
    for (const wanted of requested?.map(choice => Object.fromEntries(Object.entries(choice.parameters).map(([id, value]) => [id, String(value)]))) ?? candidates(item.configOptions)) {
      if (Object.keys(wanted).some(id => !item.configOptions.some(option => option.id === id) && current[id] !== wanted[id])) continue;
      if (item.configOptions.some(option => !option.options.some(value => value.value === wanted[option.id]))) continue;
      for (const [id, value] of Object.entries(wanted)) if (current[id] !== value) current = await select(id, value);
      if (current.model !== item.value || Object.entries(wanted).some(([id, value]) => current[id] !== value)) continue;
      const { selectedModel, model } = JSON.parse(await readFile(join(profile, "cli-config.json"), "utf8"));
      if (selectedModel?.modelId !== item.value || !Array.isArray(selectedModel.parameters)) continue;
      const parameters = Object.fromEntries(selectedModel.parameters.map(({ id, value }: { id: string; value: string }) => [id, value === "true" ? true : value === "false" ? false : value]));
      if (Object.entries(wanted).some(([id, value]) => String(parameters[id]) !== value)) continue;
      const selected = cursorChoice({ agentId: "cursor", model: item.value, parameters });
      if (!selected) continue;
      const key = cursorKey(selected);
      if (!entries.has(key)) entries.set(key, entryFor(selected, model?.displayName ?? item.name));
    }
    if (!requested) await publish();
  }
}

export async function readCursorCatalog(executable: string, context: Context, request: CatalogRequest = {}): Promise<ModelEntry[]> {
  const before = await identity(executable, context);
  const directory = await mkdtemp(join(tmpdir(), "kiln-cursor-picker-"));
  const profile = join(directory, "profile");
  try {
    await mkdir(profile, { mode: 0o700 });
    const isolated = { ...context, cwd: directory, env: { ...context.env, CURSOR_CONFIG_DIR: profile } };
    if (before.team !== null) {
      const selected = await runHelper(executable, ["team", "switch", String(before.team), "--format", "json"], isolated);
      if (selected.exitCode !== 0) throw new Error("Could not read models for the active Cursor team. Check agent team list and refresh.");
    }
    if (!sameAccount(before, await identity(executable, isolated))) throw new Error("Cursor account or team differs in the catalog reader. Check sign-in and refresh.");
    const entries = new Map<string, ModelEntry>();
    const publish = async () => {
      if (!sameAccount(before, await identity(executable, context))) throw new Error("Cursor account or team changed. Press Refresh in the Accounts card.");
      request.publish?.([...entries.values()]);
    };
    // Ordinary ACP returns complete native presets in one read. They can be used immediately;
    // the parameterized picker then verifies additional reachable configurations.
    const initial = new MetadataRpc(executable, directory, isolated.env, context.signal, 30_000, ["acp"], "Cursor", methods);
    try {
      await initialize(initial, false);
      const catalog = await initial.call<{ models: NativeModel[] }>("cursor/list_available_models");
      const names = new Map(catalog.models.filter(model => namedCursorModel(model.value)).map(model => [model.value, model.name]));
      const result = await initial.call<{ models: { availableModels: { modelId: string; name: string }[] } }>("session/new", { cwd: directory, mcpServers: [] });
      for (const item of result.models.availableModels) {
        const selected = parseCursorSpec(item.modelId);
        if (!selected || !names.has(selected.model)) continue;
        const entry = entryFor(selected, names.get(selected.model)!, item.modelId);
        entries.set(entry.value, entry);
      }
    } finally { await initial.close(); }
    await publish();
    if (request.group || request.choices?.some(choice => !entries.has(cursorKey(choice)))) {
      const rpc = new MetadataRpc(executable, directory, isolated.env, context.signal, 120_000, ["acp"], "Cursor", methods);
      try { await readPresets(rpc, directory, profile, entries, request, publish); }
      finally { await rpc.close(); }
    }
    await publish();
    request.scope?.(JSON.stringify(before));
    if (!entries.size) throw new Error("Cursor offers no verified named models on this account. Check team access, then press Refresh in the Accounts card.");
    return [...entries.values()];
  } finally { await rm(directory, { recursive: true, force: true }); }
}
