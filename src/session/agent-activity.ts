// What an agent said last and is doing now, from its session's output lines (Kiln Follow Your Run UI
// technical design, "What the Agent Said and Is Doing"). Every reader names its actions through the
// one table in action-verbs.ts, so the page and the engine never look at an agent's own tool names.

import { isAbsolute, relative } from "node:path";
import type { OutputLine } from "./session-output.js";
import { actionVerb } from "./action-verbs.js";
import { toolMainInput } from "./tool-main-input.js";

export interface NamedAction {
  verb: string;
  target: string;
}

/** An action as an output line carries it: its first line has the verb and target, and what it printed has only the id. */
export type LineAction = Pick<OutputLine, "actionId" | "verb" | "target">;

/**
 * An action's verb and target. A path inside the session's folder is given from there.
 *
 *   namedAction("Bash", { command: "npm test" }, "/work/app")               // { verb: "Run", target: "npm test" }
 *   namedAction("Edit", { file_path: "/work/app/src/a.ts" }, "/work/app")  // { verb: "Edit", target: "src/a.ts" }
 */
export function namedAction(tool: string, input: Record<string, unknown> | undefined, folder?: string): NamedAction {
  const target = toolMainInput(input) ?? "";
  return { verb: actionVerb(tool), target: folder && isAbsolute(target) && !target.includes("\n") ? within(folder, target) : target };
}

/** A path from the session's folder, or as it is when it lies outside. */
export function within(folder: string, path: string): string {
  const inside = relative(folder, path);
  return inside === "" ? "." : inside.startsWith("..") || isAbsolute(inside) ? path : inside;
}

export interface AgentActivityFacts {
  /** The agent's last message to the person, with the line it is saved on. Subagents' messages don't count. */
  lastMessage?: { text: string; at: string; line: number };
  /** The action open longest. Absent while the agent is thinking. */
  running?: NamedAction & { since: string };
  /** The last three actions that ended, newest first. */
  lastActions: (NamedAction & { at: string })[];
}

const MESSAGES = new Set(["claude", "codex", "cursor", "antigravity"]);

/**
 * Holds one session's facts. Feed it each saved line, in order.
 *
 *   const activity = new AgentActivity(savedLines);
 *   activity.read(line);
 *   activity.facts.running  // { verb: "Run", target: "npm test", since: "2026-12-05T21:41:00.000Z" }
 */
export class AgentActivity {
  private readonly open = new Map<string, NamedAction & { since: string }>();
  private lastMessage: AgentActivityFacts["lastMessage"];
  private ended: AgentActivityFacts["lastActions"] = [];

  constructor(saved: readonly OutputLine[] = []) {
    for (const line of saved) this.read(line);
    this.endTurn();
  }

  read(line: OutputLine): void {
    if (MESSAGES.has(line.source)) {
      if (line.text.trim()) this.lastMessage = { text: line.text, at: line.at, line: line.line };
      return;
    }
    if (line.source === "subagent" || line.source === "reviewer" || line.actionId === undefined) return;
    if (line.verb !== undefined) {
      const action = { verb: line.verb, target: line.target ?? "" };
      // A skill opens at once and prints nothing.
      if (line.source === "skill") this.end({ ...action, at: line.at });
      else this.open.set(line.actionId, { ...action, since: line.at });
      return;
    }
    this.finish(line.actionId, line.at);
  }

  /** An action ended; one already ended stays as it was. */
  finish(actionId: string, at: string): void {
    const action = this.open.get(actionId);
    if (!action) return;
    this.open.delete(actionId);
    this.end({ verb: action.verb, target: action.target, at });
  }

  /** The agent's turn or process ended: an action still open then never reports its end. */
  endTurn(): void {
    this.open.clear();
  }

  get facts(): AgentActivityFacts {
    const running = this.open.values().next().value;
    return { ...(this.lastMessage ? { lastMessage: this.lastMessage } : {}), ...(running ? { running } : {}), lastActions: this.ended };
  }

  private end(action: AgentActivityFacts["lastActions"][number]): void {
    this.ended = [action, ...this.ended].slice(0, 3);
  }
}
