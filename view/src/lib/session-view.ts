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

export function outputPreview(text: string, maxLines: number, maxCharacters: number): { text: string; hidden: boolean; extraLines: number } {
  const rows = text.split("\n");
  const preview = rows.slice(0, maxLines).join("\n").slice(0, maxCharacters);
  return { text: preview, hidden: preview.length < text.length, extraLines: Math.max(0, rows.length - preview.split("\n").length) };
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
