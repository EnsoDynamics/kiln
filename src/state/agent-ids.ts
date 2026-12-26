// The agents Kiln runs and the names it shows for them. No file access, so the page's bundle can
// carry it as well as the engine.
export type AgentId = "claude_code" | "codex" | "cursor" | "antigravity";
export const AGENT_NAMES: Record<AgentId, string> = { claude_code: "Claude Code", codex: "Codex", cursor: "Cursor CLI", antigravity: "Antigravity CLI" };
/** An agent as its button and its own messages name it: "Merge with Claude". */
export const AGENT_SAID: Record<AgentId, string> = { claude_code: "Claude", codex: "Codex", cursor: "Cursor", antigravity: "Antigravity" };
export const AGENT_IDS: readonly AgentId[] = ["claude_code", "codex", "cursor", "antigravity"];
