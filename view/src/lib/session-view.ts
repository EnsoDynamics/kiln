// How a session's saved lines are read on its page (Kiln Follow Your Run UI, "The Session Page"), and
// the short tail a stop's card shows.

import { actionVerb } from "../../../src/session/action-verbs.js";
import type { OutputLine } from "../../../src/session/session-output.js";

export const LIVE_ENTRY_LIMIT = 100;

/** Numbered entries can arrive from HTTP and SSE in either order. */
export function mergeOutput(current: OutputLine[], incoming: OutputLine[], recent: boolean): OutputLine[] {
  const byNumber = new Map(current.map(line => [line.line, line]));
  for (const line of incoming) byNumber.set(line.line, line);
  const ordered = [...byNumber.values()].sort((a, b) => a.line - b.line);
  return recent ? ordered.slice(-LIVE_ENTRY_LIMIT) : ordered;
}

/** Only known tool names are formatted as calls; reviewer prose stays prose. */
export function outputCall(line: Pick<OutputLine, "source" | "text">): { name: string; input: string } | undefined {
  if (!["tool", "skill", "reviewer", "subagent"].includes(line.source)) return;
  const match = /^(Bash|Read|Edit|Write|Grep|Glob|Agent|Task|Skill|NotebookEdit|WebFetch|WebSearch|mcp__\S+)\s+([\s\S]*)$/.exec(line.text);
  if (match) return { name: match[1]!, input: match[2]! };
}

export type SessionEntry =
  /** What the agent said, or with `from` its reviewer or subagent. */
  | { kind: "say"; line: number; at: string; text: string; from?: string; timestampSource?: OutputLine["timestampSource"] }
  /** What it did, with what that printed and what the subagent it started did folded under it. */
  | { kind: "action"; line: number; at: string; verb: string; target: string; output: string[]; failed?: true; under: SessionEntry[] }
  /** An error or an exit that belongs to no action. */
  | { kind: "note"; line: number; at: string; text: string; from: "stderr" | "exit" };
export type SessionAction = Extract<SessionEntry, { kind: "action" }>;

/** Codex's own record of an action that ended, as sessions saved before Kiln read its result have it beside the line that started it. */
const ENDED = /^(fileChange|mcpToolCall|dynamicToolCall|collabAgentToolCall|subAgentActivity|webSearch): \{/;

const SPEAKERS: ReadonlySet<string> = new Set(["claude", "codex", "cursor", "antigravity"]);

/**
 * A session's lines as what its agent said and did, in order. A line names the action it belongs to;
 * in a session saved before lines did, it belongs to the action before it.
 *
 *   sessionEntries(lines) // [{ kind: "say", text: "Running the tests." }, { kind: "action", verb: "Run", target: "npm test", output: ["12 passed"], … }]
 */
export function sessionEntries(lines: readonly OutputLine[]): SessionEntry[] {
  const entries: SessionEntry[] = [];
  const byId = new Map<string, SessionAction>();
  let last: SessionAction | undefined;
  const act = (line: OutputLine): SessionAction | undefined => {
    const old = line.verb === undefined ? outputCall(line) : undefined;
    if (line.verb === undefined && !old && line.source !== "tool" && line.source !== "skill") return undefined;
    return { kind: "action", line: line.line, at: line.at, verb: line.verb ?? (old ? actionVerb(old.name) : line.source === "skill" ? "Skill" : "Tool"), target: line.target ?? old?.input ?? line.text, output: [], under: [] };
  };
  for (const line of lines) {
    const { source, at, text } = line;
    if (line.verb === undefined && line.itemId?.endsWith("-complete") && ENDED.test(text)) continue;
    const base = { line: line.line, at };
    const owner = line.actionId === undefined ? undefined : byId.get(line.actionId);
    if (SPEAKERS.has(source)) {
      if (text.trim()) entries.push({ kind: "say", ...base, text, ...(line.timestampSource ? { timestampSource: line.timestampSource } : {}) });
    } else if (source === "tool" || source === "skill") {
      last = act(line)!;
      if (line.actionId !== undefined) byId.set(line.actionId, last);
      entries.push(last);
    } else if (source === "subagent" || source === "reviewer") {
      const parent = owner ?? (line.actionId === undefined ? last : undefined);
      const own = act(line) ?? { kind: "say" as const, ...base, text, from: line.threadId ? `${source} ${line.threadId}` : source, ...(line.timestampSource ? { timestampSource: line.timestampSource } : {}) };
      (parent?.under ?? entries).push(own);
    } else if (source === "exit" || source === "stderr" && line.actionId === undefined) entries.push({ kind: "note", ...base, text, from: source });
    else {
      let action = owner ?? (line.actionId === undefined ? last : undefined);
      // What an action printed can be loaded before the action itself.
      if (!action) { action = { kind: "action", ...base, verb: "Output", target: "", output: [], under: [] }; entries.push(action); if (line.actionId !== undefined) byId.set(line.actionId, action); }
      if (text.trim()) action.output.push(text);
      if (source === "stderr") action.failed = true;
    }
  }
  return entries;
}

/**
 * The stop page needs a small tail, even when one saved record contains a whole file. A tool call
 * shows its first row and a tool's output its last two (the newest output its last four), so the
 * calls and what they ended with fit;
 * an empty record, such as an image a tool read, takes no row. The session's last message, which
 * the server sends ahead of the tail when the tail has none, is kept whatever the tail took.
 */
export function outputTail(lines: OutputLine[]): { lines: OutputLine[]; hidden: boolean } {
  const isMessage = (line: OutputLine) => line.source === "claude" || line.source === "codex" || line.source === "cursor" || line.source === "antigravity";
  const lead = lines.length > 1 && isMessage(lines[0]!) && !lines.slice(1).some(isMessage) ? lines[0]! : undefined;
  const preview: OutputLine[] = [];
  let remainingLines = 10, remainingCharacters = 2400, hidden = false;
  let outputRows = 4;
  for (let index = lines.length - 1; index >= (lead ? 1 : 0); index--) {
    const line = lines[index]!;
    if (line.text.trim() === "") continue;
    if (remainingLines === 0 || remainingCharacters === 0) { hidden = true; break; }
    const shaped = shape(line, line.source === "out" ? Math.min(outputRows, remainingLines) : remainingLines, remainingCharacters);
    if (line.source === "out") outputRows = 2;
    preview.unshift({ ...line, text: shaped.text });
    remainingLines -= shaped.rows;
    remainingCharacters -= shaped.text.length;
    hidden ||= shaped.text !== line.text;
  }
  if (lead) {
    const shaped = shape(lead, 4, 960);
    // Saved records are numbered in order: a gap after the message is output left out.
    hidden ||= shaped.text !== lead.text || lines[1]!.line !== lead.line + 1;
    preview.unshift({ ...lead, text: shaped.text });
  }
  return { lines: preview, hidden };
}

function shape(line: OutputLine, maxRows: number, maxCharacters: number): { text: string; rows: number } {
  const clip = (row: string) => row.length > 240 ? `…${row.slice(-239)}` : row;
  if (line.source === "tool" || line.source === "skill") {
    const [first, ...more] = line.text.split(/\r\n|\r|\n/);
    const limit = Math.min(240, maxCharacters);
    const text = first!.length > limit ? `${first!.slice(0, limit - 1)}…` : more.length ? `${first} …` : first!;
    return { text, rows: 1 };
  }
  const rows = line.text.slice(-maxCharacters).split(/\r\n|\r|\n/).slice(-maxRows);
  const text = rows.map(clip).join("\n");
  return { text, rows: rows.length };
}
