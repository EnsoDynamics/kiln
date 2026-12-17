// The agents Kiln runs and the names it shows for them. No file access, so the page's bundle can
// carry it as well as the engine.
export type AgentId = "claude_code" | "codex" | "cursor" | "antigravity";
export const AGENT_NAMES: Record<AgentId, string> = { claude_code: "Claude Code", codex: "Codex", cursor: "Cursor CLI", antigravity: "Antigravity CLI" };
export const AGENT_IDS: readonly AgentId[] = ["claude_code", "codex", "cursor", "antigravity"];
