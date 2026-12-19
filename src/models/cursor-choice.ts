// A Cursor catalog ID can identify multiple configurations. The native launch specification
// identifies the base model and carries the provider's complete set of parameter values.
export type CursorParameters = Record<string, string | boolean>;
export interface CursorChoice {
  agentId: "cursor";
  model: string;
  parameters: CursorParameters;
  launchSpec?: string;
  effort?: never;
  family?: never;
}

const token = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const validToken = (value: unknown): value is string => typeof value === "string" && token.test(value);

export function cursorChoice(value: unknown): CursorChoice | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const raw = value as Record<string, unknown>;
  if (raw.agentId !== "cursor" || !validToken(raw.model) || Object.keys(raw).some(k => !["agentId", "model", "parameters", "launchSpec"].includes(k))) return;
  if (!raw.parameters || typeof raw.parameters !== "object" || Array.isArray(raw.parameters)) return;
  const pairs = Object.entries(raw.parameters);
  if (pairs.length > 32 || pairs.some(([key, val]) => !validToken(key) || (typeof val !== "boolean" && !validToken(val)))) return;
  if (raw.launchSpec !== undefined) {
    const native = typeof raw.launchSpec === "string" ? parseCursorSpec(raw.launchSpec) : undefined;
    if (!native || native.model !== raw.model || Object.keys(native.parameters).length !== pairs.length || pairs.some(([id, val]) => native.parameters[id] !== val)) return;
  }
  return { agentId: "cursor", model: raw.model, parameters: Object.fromEntries(pairs), ...(typeof raw.launchSpec === "string" ? { launchSpec: raw.launchSpec } : {}) };
}

export function parseCursorSpec(spec: string): CursorChoice | undefined {
  const match = /^([^\]]+)\[([^\]]*)\]$/.exec(spec);
  if (!match || !validToken(match[1])) return;
  const parameters: CursorParameters = Object.create(null);
  for (const part of match[2] ? match[2].split(",") : []) {
    const [id, value, extra] = part.split("=");
    if (!validToken(id) || !validToken(value) || extra !== undefined || Object.hasOwn(parameters, id)) return;
    parameters[id] = value === "true" ? true : value === "false" ? false : value;
  }
  return { agentId: "cursor", model: match[1], parameters };
}

export function cursorKey(choice: CursorChoice): string {
  const pairs = Object.entries(choice.parameters).sort(([a], [b]) => a.localeCompare(b));
  return `${choice.model}[${pairs.map(([id, value]) => `${id}=${value}`).join(",")}]`;
}

// Unknown names stay unavailable until a provider identifies them as a fixed model family.
// The native catalog includes automatic routing entries alongside those models.
export function namedCursorModel(id: string): boolean {
  return /^(?:claude-(?:opus|sonnet|haiku|fable)-\d|gpt-\d|composer-\d|grok-\d|gemini-\d|muse-(?:wonder|spark)-\d|kimi-k\d|glm-\d|deepseek-v\d)/i.test(id) && !/(?:^|[-._:])(?:auto|default|router|automatic)(?:$|[-._:])/i.test(id);
}

/** Decode the model input shared by the terminal and the durable control command. */
export function controlModelChoice(inputs: Record<string, unknown>): import("./model-defaults.js").ModelChoice | undefined {
  const { agent_id, model, effort } = inputs;
  if (typeof model !== "string") return;
  if (agent_id === "cursor") {
    if (effort !== undefined) return;
    if (inputs.parameters !== undefined) return cursorChoice({ agentId: agent_id, model, parameters: inputs.parameters, ...(inputs.launchSpec === undefined ? {} : { launchSpec: inputs.launchSpec }) });
    return inputs.launchSpec === undefined ? parseCursorSpec(model) : undefined;
  }
  if (inputs.parameters !== undefined || inputs.launchSpec !== undefined) return;
  if ((agent_id !== "claude_code" && agent_id !== "codex" && agent_id !== "antigravity") || !/^[\w.:-]{1,128}$/.test(model)) return;
  if (effort !== undefined && (typeof effort !== "string" || !/^[a-z]{1,32}$/.test(effort))) return;
  return { agentId: agent_id, model, ...(typeof effort === "string" ? { effort } : {}) };
}

export function editorKey(choice: import("./model-defaults.js").FamilyChoice): string {
  return choice.agentId === "cursor" ? choice.model && cursorKey(choice) : choice.family;
}

export function editorFamily(agent: string, value: string, effort?: string): import("./model-defaults.js").FamilyChoice {
  if (agent === "cursor") return parseCursorSpec(value) ?? { agentId: "cursor", model: "", parameters: {} };
  if (agent !== "codex" && agent !== "claude_code" && agent !== "antigravity") throw new Error("Choose an installed agent.");
  return { agentId: agent, family: value, ...(effort ? { effort } : {}) };
}
