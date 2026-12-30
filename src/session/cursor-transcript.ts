// The conversation Cursor CLI 2.x saves under its agent host: one row per message, with no end
// row in the parent's transcript (a turn's end is its Stop hook). A delegate's transcript beside it,
// `subagents/<ID>.jsonl`, does end with a `turn_ended` row.
import { createHash } from "node:crypto";
import type { CursorRunFacts, SessionRun } from "../state/records.js";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

interface Block { type: string; text?: string; name?: string; input?: Record<string, unknown> }
interface Row { role?: string; type?: string; status?: string; error?: string; message?: { content: Block[] } }

/**
 * The saved conversation for a chat, under Cursor's home (`cursorHome`).
 *
 *   cursorTranscriptPath("/home/person/.grok", "3f8a…")
 *   // "/home/person/.grok/agent-host/projects/<workspace slug>/agent-transcripts/3f8a…/3f8a….jsonl"
 */
export function cursorTranscriptPath(home: string, chat: string): string | undefined {
  const projects = join(home, "agent-host", "projects");
  if (!existsSync(projects)) return;
  const matches = readdirSync(projects, { withFileTypes: true }).filter(d => d.isDirectory())
    .map(d => join(projects, d.name, "agent-transcripts", chat, chat + ".jsonl")).filter(p => existsSync(p));
  if (matches.length > 1) throw new Error("More than one Grok Build project has this conversation.");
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
 * Whether a saved user row is one Cursor wrote itself, to wake the conversation once its
 * background work finished. A typed or pasted prompt is saved after a timestamp, on lines of its own.
 *
 *   woken({ role: "user", message: { content: [{ type: "text", text: "<user_query>Perform any necessary follow-up actions…</user_query>" }] } })  // true
 */
function woken(row: Row): boolean {
  const text = row.message?.content?.[0]?.text ?? "";
  return text.startsWith("<user_query>") && !text.startsWith("<user_query>\n");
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
function readTurn(added: Row[], prompt: string, inputs: string[]) {
  if (!carries(added[0], prompt)) return;
  const found = inputs.map(() => ({ seen: false, answered: false }));
  let next = 0; let current: { seen: boolean; answered: boolean } | undefined; let stray = false;
  for (const row of added.slice(1)) {
    if (row.role === "assistant" && current) current.answered = true;
    if (row.role !== "user" || woken(row)) continue;
    const index = inputs.findIndex((wanted, n) => n >= next && carries(row, wanted));
    if (index < 0) { stray = true; break; }
    next = index + 1; current = found[index]!; current.seen = true;
  }
  const assistant = added.filter(row => row.role === "assistant");
  return {
    stray, inputs: found, blocks: assistant.flatMap(row => row.message?.content ?? []),
    finalText: assistant.at(-1)?.message?.content.filter(block => block.type === "text").map(block => block.text ?? "").join("\n"),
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
  const turn = readTurn(rows, control.promptDigest, (facts.inputs ?? []).filter(input => input.outcome !== "not_sent").map(input => input.digest));
  return turn && { subsequentTurn: turn.stray, blocks: turn.blocks, inputs: turn.inputs };
}

export function cursorTurn(path: string, prior: string[], prompt: string, inputs: string[] = []) {
  const lines = readFileSync(path, "utf8").trimEnd().split("\n").filter(Boolean);
  const rows = lines.map(line => JSON.parse(line) as Row);
  const messages = rows.flatMap((row, index) => row.role ? [{ row, line: lines[index] }] : []);
  if (messages.length <= prior.length) return;
  if (prior.some((line, i) => messages[i]?.line !== line)) throw new Error("The saved Grok Build conversation changed under this attempt.");
  const turn = readTurn(messages.slice(prior.length).map(entry => entry.row), digest(prompt), inputs);
  if (!turn || turn.stray) throw new Error("Grok Build received a different prompt in the saved conversation.");
  return turn;
}

/**
 * Only a provider-reported terminal error can identify quota or a reset for this request.
 *
 *   cursorQuotaRefusal("You've hit your usage limit You've saved $35 on API model usage this month with Pro. …", now)
 *   // { agentId: "cursor", label: "Cursor usage", at: "…" }, with no reset: a billing-cycle date is not one
 */
export function cursorQuotaRefusal(error: string, at: Date) {
  if (!/\b(?:usage limit (?:reached|exceeded)|(?:hit|reached|exceeded) (?:your |the )?(?:monthly |included )?usage limit|usageLimitExceeded)\b/i.test(error)) return;
  const resets = [...error.matchAll(/\b(?:resets? at|resets_at)\s*[:=]?\s*(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))\b/gi)];
  const time = resets.length === 1 ? Date.parse(resets[0]![1]!) : NaN;
  return { agentId: "cursor" as const, label: "Grok Build usage", at: at.toISOString(), ...(time > at.getTime() ? { resetsAt: new Date(time).toISOString() } : {}) };
}
