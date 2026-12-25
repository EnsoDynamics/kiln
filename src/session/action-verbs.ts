// What the page calls an agent's action, whichever tool the agent used for it (Kiln Follow Your Run UI
// technical design, "What the Agent Said and Is Doing"). No imports: the page reads it too, for a
// session saved before its lines named their actions.

/** Each agent's tool names, by the verb the page shows. A tool that isn't here shows its own name. */
const VERBS: Record<string, readonly string[]> = {
  Run: ["Bash", "PowerShell", "Shell", "run_terminal_command", "run_command", "commandExecution"],
  Read: ["Read", "NotebookRead", "ReadFile", "read_file", "view_file"],
  Edit: ["Edit", "MultiEdit", "Write", "NotebookEdit", "StrReplace", "EditFile", "Delete", "delete_file", "edit_file", "create_file", "write_file", "fileChange"],
  Search: ["Grep", "Glob", "LS", "SemanticSearch", "WebSearch", "grep_search", "file_search", "list_directory", "list_dir", "search_web", "webSearch"],
  Agent: ["Agent", "Task", "spawn_subagent", "invoke_subagent", "collabAgentToolCall", "subAgentActivity"],
  Skill: ["Skill"],
};
const VERB_OF = new Map(Object.entries(VERBS).flatMap(([verb, names]) => names.map(name => [name, verb] as const)));

/** `Run` for `Bash`; a tool that isn't in the table keeps its own name. */
export const actionVerb = (tool: string): string => VERB_OF.get(tool) ?? tool;
