// The parent model of a session Kiln starts on Cursor CLI 2.x (Grok Build), and how the CLI is
// told it (technical design, "Phase 10 session driver on Cursor CLI 2.x"). `--model` takes the
// plain ID with only `fast` in brackets, and reasoning effort has its own flag. The session store's
// `grok-asked-model` records the configuration the CLI resolved, such as
// `claude-opus-5-5[context=300k,effort=low,fast=false]`.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cursorKey, parseCursorSpec, type CursorChoice } from "../models/cursor-choice.js";
import { LaunchRefused } from "./launch-end.js";

/** Where Cursor CLI 2.x keeps its sign-in, sessions and transcripts. */
export function cursorHome(env: NodeJS.ProcessEnv): string {
  return env.GROK_HOME || join(env.HOME ?? homedir(), ".grok");
}

/**
 * The launch arguments for a choice: the plain ID, `fast` in brackets when the choice names it,
 * and `--reasoning-effort`. Any other setting has no launch form on 2.x, so the choice can't launch.
 *
 *   cursorLaunchArguments({ agentId: "cursor", model: "composer-2.5", parameters: { fast: false } })
 *   // ["--model", "composer-2.5[fast=false]"]
 *   cursorLaunchArguments({ agentId: "cursor", model: "claude-opus-5-5", parameters: { fast: false, reasoning_effort: "low" } })
 *   // ["--model", "claude-opus-5-5[fast=false]", "--reasoning-effort", "low"]
 */
export function cursorLaunchArguments(choice: CursorChoice): string[] | undefined {
  const { fast, reasoning_effort: effort, ...other } = choice.parameters;
  if (Object.keys(other).length || fast !== undefined && typeof fast !== "boolean" || effort !== undefined && typeof effort !== "string") return;
  return ["--model", choice.model + (fast === undefined ? "" : `[fast=${fast}]`), ...(effort === undefined ? [] : ["--reasoning-effort", effort])];
}

/**
 * The model arguments a person's own terminal gives to resume a saved conversation: the session's
 * saved configuration, or its plain model ID when that configuration has no 2.x launch form.
 *
 *   cursorModelArguments("composer-2.5[fast=false]")  // ["--model", "composer-2.5[fast=false]"]
 */
export function cursorModelArguments(spec: string): string[] {
  const selected = parseCursorSpec(spec);
  return selected ? cursorLaunchArguments(selected) ?? ["--model", selected.model] : ["--model", spec];
}

/**
 * The parent configurations qualified on Cursor CLI 2.x (MODEL-001): Composer 2.5 at standard
 * speed, requalified on 2.0.13. The two Opus 4.8 Thinking High presets were qualified on
 * `2026.11.22`; 2.x no longer offers them, and their settings have no 2.x launch form.
 */
export function cursorParent(spec: string | undefined) {
  const selected = spec && parseCursorSpec(spec);
  if (!selected || selected.model !== "composer-2.5" || cursorKey(selected) !== cursorKey({ ...selected, parameters: { fast: false } })) return;
  const args = cursorLaunchArguments(selected);
  return args && { selected, spec: cursorKey(selected), args };
}

/** Said when a saved Cursor choice is not one Kiln has qualified on the installed CLI. */
export const CURSOR_PARENT_UNQUALIFIED = "Select a qualified Grok Build model: Composer 2.5 at standard speed.";

/**
 * The configuration the CLI resolved for this session, from `grok-asked-model` in its session
 * store, or undefined when the CLI has not written it.
 *
 *   askedCursorModel("/home/person/.grok", "3f8a…")
 *   // { text: "composer-2.5[fast=false]", model: "composer-2.5", settings: { fast: "false" } }
 */
export function askedCursorModel(home: string, chat: string): { text: string; model: string; settings: Record<string, string> } | undefined {
  const file = join(home, "agent-host", "sessions", chat, "grok-asked-model");
  if (!existsSync(file)) return;
  const text = readFileSync(file, "utf8").trim();
  const match = /^([^[\]\s]+)(?:\[([^\]]*)\])?$/.exec(text);
  if (!match) throw new Error("Grok Build recorded a model Kiln can't read: " + text.slice(0, 120));
  const settings: Record<string, string> = {};
  for (const pair of match[2] ? match[2].split(",") : []) {
    const [id, value] = pair.split("=");
    if (id && value !== undefined) settings[id] = value;
  }
  return { text, model: match[1]!, settings };
}

/**
 * Checks the configuration the CLI resolved against the saved choice: the same model, and each
 * setting the choice names (`reasoning_effort` is recorded as `effort`). A setting the choice
 * doesn't name, such as the context window, is the model's own. Throws on a difference.
 */
export function checkAskedCursorModel(selected: CursorChoice, asked: NonNullable<ReturnType<typeof askedCursorModel>>): void {
  if (asked.model !== selected.model) throw new LaunchRefused("selection", `Grok Build started ${asked.model} in place of the saved ${selected.model}. Press Refresh in the Accounts card and review the selection.`);
  for (const [id, value] of Object.entries(selected.parameters)) {
    const recorded = asked.settings[id === "reasoning_effort" ? "effort" : id];
    if (recorded === undefined) throw new LaunchRefused("selection", `Grok Build did not confirm the saved ${id} setting for ${selected.model}.`);
    if (recorded !== String(value)) throw new LaunchRefused("selection", `Grok Build started ${selected.model} with ${id}=${recorded} in place of the saved ${id}=${value}. Press Refresh in the Accounts card and review the selection.`);
  }
}

/**
 * A hook event as Cursor CLI 2.x sends it to a plugin's matcher groups, in its Claude spelling.
 * Tool events carry no prompt ID; `UserPromptSubmit`, `Stop`, `StopFailure` and `StopCancelled`
 * do. A delegate's own events carry its own `session_id`, which `SubagentStart` names as `subagentId`.
 */
export interface CursorHook {
  hook_event_name: string;
  session_id: string;
  promptId?: string;
  cwd?: string;
  workspaceRoot?: string;
  transcript_path?: string;
  source?: string;
  reason?: string;
  prompt?: string;
  tool_name?: string;
  tool_use_id?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: Record<string, unknown>;
  error?: string;
  error_details?: string;
  last_assistant_message?: string;
  subagentId?: string;
  subagentType?: string;
  notification_type?: string;
  backgroundTasks?: unknown[];
}
