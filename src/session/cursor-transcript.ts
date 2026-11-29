// Cursor rewrites the transcript on continuation and keeps only the newest turn_ended row.
import { createHash } from "node:crypto";
import type { CursorRunFacts, SessionRun } from "../state/records.js";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

interface Block { type: string; text?: string; name?: string; input?: Record<string, unknown> }
interface Row { role?: string; type?: string; status?: string; error?: string; message?: { content: Block[] } }

export function cursorTranscriptPath(home: string, chat: string): string | undefined {
  const projects = join(home, ".cursor", "projects");
  if (!existsSync(projects)) return;
  const matches = readdirSync(projects, { withFileTypes: true }).filter(d => d.isDirectory())
    .map(d => join(projects, d.name, "agent-transcripts", chat, chat + ".jsonl")).filter(p => existsSync(p));
  if (matches.length > 1) throw new Error("More than one Cursor project has this conversation.");
  return matches[0];
}

export function cursorHistory(path: string): string[] {
  const rows = readFileSync(path, "utf8").trimEnd().split("\n").filter(Boolean);
  return rows.filter(line => (JSON.parse(line) as Row).role);
}

export const cursorHistoryDigest = (rows: string[]) => createHash("sha256").update(rows.join("\n")).digest("hex");

/** Identify this input after the exact conversation prefix observed before launch. */
export function recordedCursorTurn(path: string, facts: CursorRunFacts, control: SessionRun["control"]) {
  if (!control || facts.priorMessages === undefined || !facts.priorDigest) return;
  const history = cursorHistory(path);
  if (cursorHistoryDigest(history.slice(0, facts.priorMessages)) !== facts.priorDigest) return;
  const rows = history.slice(facts.priorMessages).map(line => JSON.parse(line) as Row);
  const input = rows[0]?.message?.content?.[0]?.text;
  const end = "\n</user_query>";
  if (rows[0]?.role !== "user" || !input?.endsWith(end)) return;
  const starts = [...input.matchAll(/<user_query>\n/g)];
  if (!starts.some(match => createHash("sha256").update(input.slice(match.index! + match[0].length, -end.length)).digest("hex") === control.promptDigest)) return;
  const nextInput = rows.findIndex((r, i) => i > 0 && r.role === "user");
  return { subsequentTurn: nextInput >= 0, blocks: rows.slice(1, nextInput < 0 ? undefined : nextInput).flatMap(row => row.role === "assistant" ? row.message?.content ?? [] : []) };
}

export function cursorTurn(path: string, prior: string[], prompt: string) {
  const lines = readFileSync(path, "utf8").trimEnd().split("\n").filter(Boolean);
  const rows = lines.map(line => JSON.parse(line) as Row);
  const messages = rows.flatMap((row, index) => row.role ? [{ row, line: lines[index] }] : []);
  if (messages.length <= prior.length) return;
  if (prior.some((line, i) => messages[i]?.line !== line)) throw new Error("The saved Cursor conversation changed under this attempt.");
  const added = messages.slice(prior.length).map(entry => entry.row);
  const query = added[0]?.message?.content?.[0]?.text;
  if (added[0]?.role !== "user" || !query?.endsWith("<user_query>\n" + prompt + "\n</user_query>") || added.slice(1).some(row => row.role === "user")) throw new Error("Cursor received a different prompt in the saved conversation.");
  const assistant = added.filter(row => row.role === "assistant");
  const blocks = assistant.flatMap(row => row.message?.content ?? []);
  const finalText = assistant.at(-1)?.message?.content.filter(block => block.type === "text").map(block => block.text ?? "").join("\n");
  const terminal = rows.at(-1);
  return { blocks, finalText, error: terminal?.type === "turn_ended" && typeof terminal.error === "string" ? terminal.error : undefined, status: terminal?.type === "turn_ended" ? terminal.status ?? "unknown" : undefined };
}

/** Only a provider-reported terminal error can identify quota or a reset for this request. */
export function cursorQuotaRefusal(error: string, at: Date) {
  if (!/\b(?:usage limit (?:reached|exceeded)|(?:hit|reached|exceeded) (?:your |the )?(?:monthly |included )?usage limit|usageLimitExceeded)\b/i.test(error)) return;
  const resets = [...error.matchAll(/\b(?:resets? at|resets_at)\s*[:=]?\s*(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))\b/gi)];
  const time = resets.length === 1 ? Date.parse(resets[0]![1]!) : NaN;
  return { agentId: "cursor" as const, label: "Cursor usage", at: at.toISOString(), ...(time > at.getTime() ? { resetsAt: new Date(time).toISOString() } : {}) };
}
