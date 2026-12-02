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

const digest = (text: string) => createHash("sha256").update(text).digest("hex");
const END = "\n</user_query>";

/** Whether a saved user row carries exactly this text as its query. The prompt may itself contain the opening tag. */
function carries(row: Row | undefined, wanted: string): boolean {
  const text = row?.message?.content?.[0]?.text;
  if (row?.role !== "user" || !text?.endsWith(END)) return false;
  return [...text.matchAll(/<user_query>\n/g)].some(match => digest(text.slice(match.index + match[0].length, -END.length)) === wanted);
}

/**
 * The single-line JSON Kiln pastes for a live instruction (technical design, "Delivering a
 * literal instruction"). Control characters, non-ASCII characters and `@` are escaped, so no
 * CLI syntax or keystroke reaches the editor. Decoding `instruction` reproduces the text exactly.
 *
 *   cursorInstruction("9b2e…", "/usage @file")  // {"id":"9b2e…","instruction":"/usage \u0040file"}
 */
export function cursorInstruction(id: string, instruction: string): string {
  return JSON.stringify({ id, instruction }).replace(/[\u007f-\uffff@]/g, unit => "\\u" + unit.charCodeAt(0).toString(16).padStart(4, "0"));
}
export const cursorInstructionDigest = (id: string, instruction: string) => digest(cursorInstruction(id, instruction));

/**
 * Reads the rows after this attempt's prompt. A later user row must be one of the live
 * instructions Kiln wrote, in the order it wrote them; one that may not have been written can be
 * absent. `answered` needs an assistant row after the instruction's own row.
 */
function readTurn(added: Row[], prompt: string, inputs: string[], terminal: Row | undefined) {
  if (!carries(added[0], prompt)) return;
  const found = inputs.map(() => ({ seen: false, answered: false }));
  let next = 0; let current: { seen: boolean; answered: boolean } | undefined; let stray = false;
  for (const row of added.slice(1)) {
    if (row.role === "assistant" && current) current.answered = true;
    if (row.role !== "user") continue;
    const index = inputs.findIndex((wanted, n) => n >= next && carries(row, wanted));
    if (index < 0) { stray = true; break; }
    next = index + 1; current = found[index]!; current.seen = true;
  }
  const assistant = added.filter(row => row.role === "assistant");
  return {
    stray, inputs: found, blocks: assistant.flatMap(row => row.message?.content ?? []),
    finalText: assistant.at(-1)?.message?.content.filter(block => block.type === "text").map(block => block.text ?? "").join("\n"),
    error: terminal?.type === "turn_ended" && typeof terminal.error === "string" ? terminal.error : undefined,
    status: terminal?.type === "turn_ended" ? terminal.status ?? "unknown" : undefined,
  };
}

/** Identify this input after the exact conversation prefix observed before launch. */
export function recordedCursorTurn(path: string, facts: CursorRunFacts, control: SessionRun["control"]) {
  if (!control || facts.priorMessages === undefined || !facts.priorDigest) return;
  const lines = readFileSync(path, "utf8").trimEnd().split("\n").filter(Boolean);
  const history = lines.filter(line => (JSON.parse(line) as Row).role);
  if (cursorHistoryDigest(history.slice(0, facts.priorMessages)) !== facts.priorDigest) return;
  const rows = history.slice(facts.priorMessages).map(line => JSON.parse(line) as Row);
  // An instruction proven unsent never reached the terminal, so its row would be a stranger's.
  const turn = readTurn(rows, control.promptDigest, (facts.inputs ?? []).filter(input => input.outcome !== "not_sent").map(input => input.digest), JSON.parse(lines.at(-1)!) as Row);
  return turn && { subsequentTurn: turn.stray, blocks: turn.blocks, inputs: turn.inputs, status: turn.status };
}

export function cursorTurn(path: string, prior: string[], prompt: string, inputs: string[] = []) {
  const lines = readFileSync(path, "utf8").trimEnd().split("\n").filter(Boolean);
  const rows = lines.map(line => JSON.parse(line) as Row);
  const messages = rows.flatMap((row, index) => row.role ? [{ row, line: lines[index] }] : []);
  if (messages.length <= prior.length) return;
  if (prior.some((line, i) => messages[i]?.line !== line)) throw new Error("The saved Cursor conversation changed under this attempt.");
  const turn = readTurn(messages.slice(prior.length).map(entry => entry.row), digest(prompt), inputs, rows.at(-1));
  if (!turn || turn.stray) throw new Error("Cursor received a different prompt in the saved conversation.");
  return turn;
}

/** Only a provider-reported terminal error can identify quota or a reset for this request. */
export function cursorQuotaRefusal(error: string, at: Date) {
  if (!/\b(?:usage limit (?:reached|exceeded)|(?:hit|reached|exceeded) (?:your |the )?(?:monthly |included )?usage limit|usageLimitExceeded)\b/i.test(error)) return;
  const resets = [...error.matchAll(/\b(?:resets? at|resets_at)\s*[:=]?\s*(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))\b/gi)];
  const time = resets.length === 1 ? Date.parse(resets[0]![1]!) : NaN;
  return { agentId: "cursor" as const, label: "Cursor usage", at: at.toISOString(), ...(time > at.getTime() ? { resetsAt: new Date(time).toISOString() } : {}) };
}
