// Kiln Cursor CLI and Ordered Fallbacks AC-RUN-05 and AC-RUN-06: how a live instruction is encoded,
// recognised in the saved conversation and reconciled, and what Kiln reads off the native screen
// and process list. The screens and the command line have the form the installed CLI gave them, 2026.11.22.
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { SCHEMA_VERSION, type CursorRunFacts, type SessionRecord, type SessionRun } from "../state/records.js";
import { closeCursorGate, cursorEditorReady, cursorEditorText, cursorInputEvidence, cursorOwns, cursorSettlement, requireNoCursorTerminal } from "./cursor-session.js";
import { cursorHistoryDigest, cursorInstruction, cursorInstructionDigest, cursorTurn, recordedCursorTurn } from "./cursor-transcript.js";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const user = (text: string) => ({ role: "user", message: { content: [{ type: "text", text: `<timestamp>Monday, Jan 5, 2026, 9:00 AM (UTC)</timestamp>\n<user_query>\n${text}\n</user_query>` }] } });
const said = (text: string) => ({ role: "assistant", message: { content: [{ type: "text", text }] } });
const ended = (status = "success") => ({ type: "turn_ended", status });
function transcript(rows: object[]): string {
  const home = mkdtempSync(join(tmpdir(), "cursor-live-")); dirs.push(home);
  const directory = join(home, ".cursor/projects/project/agent-transcripts/chat"); mkdirSync(directory, { recursive: true });
  const path = join(directory, "chat.jsonl");
  writeFileSync(path, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  return path;
}

it("encodes an instruction as one ASCII line with no CLI syntax, and decoding reproduces the text exactly", () => {
  const text = "  /usage @src/a.ts “quoted” \\ 'x'\n\ttab\u0007 😀 trailing  ";
  const wire = cursorInstruction("9b2e", text);
  expect(wire).toMatch(/^[\x20-\x7e]+$/);
  expect(wire).not.toContain("@");
  expect(wire.startsWith('{"id":"9b2e","instruction":"')).toBe(true);
  expect(JSON.parse(wire)).toEqual({ id: "9b2e", instruction: text });
  // The 4,000-unit limit is on the original; the transport carries the longer encoded form whole.
  const long = "é".repeat(4000);
  expect(JSON.parse(cursorInstruction("id", long)).instruction).toBe(long);
  expect(cursorInstruction("id", long).length).toBeGreaterThan(24000);
  expect(cursorInstructionDigest("9b2e", text)).toBe(sha(wire));
});

it("reads instruction rows only in the order Kiln wrote them, and refuses a stranger's row", () => {
  const prompt = "Build the phase.\n<user_query>\nquoted tag"; const a = cursorInstruction("a", "first"); const b = cursorInstruction("b", "second");
  const rows = [user(prompt), said("working"), user(a), said("got a"), user(b), ended()];
  const path = transcript(rows);
  expect(cursorTurn(path, [], prompt, [sha(a), sha(b)])).toMatchObject({ status: "success", inputs: [{ seen: true, answered: true }, { seen: true, answered: false }], finalText: "got a" });
  // An instruction that may never have been written can be absent while a later one is present.
  expect(cursorTurn(path, [], prompt, [sha("never written"), sha(a), sha(b)])!.inputs.map(input => input.seen)).toEqual([false, true, true]);
  expect(() => cursorTurn(path, [], prompt, [sha(b), sha(a)])).toThrow(/different prompt/);
  expect(() => cursorTurn(path, [], prompt, [sha(a)])).toThrow(/different prompt/);
  expect(() => cursorTurn(path, [], prompt)).toThrow(/different prompt/);
  expect(() => cursorTurn(path, [], "another prompt", [sha(a), sha(b)])).toThrow(/different prompt/);
  // A row that is the object with one character changed is not this receipt's row.
  expect(() => cursorTurn(transcript([user(prompt), user(a.replace("first", "First"))]), [], prompt, [sha(a)])).toThrow(/different prompt/);
});

it("accounts for an attempt whose conversation holds its instruction, and never for a stranger's turn", () => {
  const prompt = "Continue."; const wire = cursorInstruction("a", "steer");
  const facts: CursorRunFacts = { attemptId: "attempt", processOwner: "owner", outstanding: {}, delegates: 0, priorMessages: 0, priorDigest: cursorHistoryDigest([]), inputAttemptedAt: "2026-11-30T00:00:00.000Z", inputs: [{ id: "a", digest: sha(wire), attemptedAt: "2026-11-30T00:00:01.000Z", writtenAt: "2026-11-30T00:00:01.100Z" }] };
  const run: SessionRun = { startedAt: facts.inputAttemptedAt!, endedAt: "2026-11-30T00:01:00.000Z", cause: "resume", cursor: facts, control: { attemptId: "attempt", operationId: "op", promptDigest: sha(prompt) } };
  const session = (path: string): SessionRecord => ({ schemaVersion: SCHEMA_VERSION, sessionId: "local", phaseId: "1", kind: "phase", agentId: "cursor", model: "opus", modelDisplayName: "Opus", createdAt: run.startedAt, runs: [run], sleeps: [], steps: [], cursor: { chatId: "chat", launchSpec: "spec", transcript: path } });
  const answered = transcript([user(prompt), said("working"), user(wire), said("steered"), ended()]);
  expect(recordedCursorTurn(answered, facts, run.control)).toMatchObject({ subsequentTurn: false, inputs: [{ seen: true, answered: true }] });
  expect(cursorSettlement(session(answered), structuredClone(facts), tmpdir())).toBeUndefined();
  // A reconnect reads the same receipt from history: its own intact row and an answer after it.
  expect(cursorInputEvidence(session(answered), run)).toEqual([
    { event: { type: "assistant", session_id: "chat", user_message_uuid: "a" }, at: run.endedAt },
    { event: { type: "result", session_id: "chat", user_message_uuids: ["a"] }, at: run.endedAt },
  ]);
  // The row alone, with nothing after it, confirms nothing.
  expect(cursorInputEvidence(session(transcript([user(prompt), said("working"), user(wire)])), run)).toEqual([]);
  expect(cursorInputEvidence(session(transcript([user(prompt), said("working"), ended()])), run)).toEqual([]);
  // An instruction proven unsent has no row, so a row there is someone else's turn.
  const unsent = { ...facts, inputs: [{ ...facts.inputs![0]!, outcome: "not_sent" as const }] };
  expect(recordedCursorTurn(answered, unsent, run.control)).toMatchObject({ subsequentTurn: true });
  expect(cursorSettlement(session(answered), unsent, tmpdir())).toMatch(/last input/);
  expect(cursorInputEvidence(session(answered), { ...run, cursor: unsent })).toEqual([]);
});

const rule = (glyph: string) => " " + glyph.repeat(138);
const screen = (editor: string[], above: string[] = []) => ["  $ sleep 12 1.3s", ...above, " ⠰⠰ Running  85 tokens", rule("▄"), ...editor, rule("▀"), "  1 task", "  Claude Opus 4.8 300K High · 8.2%   Auto-review", "  /private/tmp/workspace"].join("\n");
it("writes an instruction only into the empty follow-up editor", () => {
  const ready = screen(["  → Add a follow-up                                  ctrl+c to stop "]);
  expect(cursorEditorText(ready)).toContain("→ Add a follow-up");
  expect(cursorEditorReady(ready)).toBe(true);
  // Text in the editor, a queued follow-up, a permission question, the launch editor and a shell prompt are all other focuses.
  const typed = screen(['  {"id":"3f8a9da2","instruction":"Reply"}']);
  expect(cursorEditorText(typed)).toContain("3f8a9da2");
  expect(cursorEditorReady(typed)).toBe(false);
  const queued = screen(["  → Add a follow-up   ctrl+c to stop "], [" ┌─ follow-ups ──────────┐", ' │ ○ {"id":"3f8a9da2","instruction":"Reply"} │', " │ enter steer · ↑ select/edit · esc cancel │", " └────────────┘"]);
  expect(cursorEditorReady(queued)).toBe(false);
  expect(cursorEditorText(queued)).not.toContain("3f8a9da2");
  expect(cursorEditorReady(screen(["  → Add a follow-up"], ["  Allow once   Always allow   Reject"]))).toBe(false);
  expect(cursorEditorReady(screen(["  → Plan, search, build anything"]))).toBe(false);
  expect(cursorEditorReady("user@host workspace % ")).toBe(false);
  expect(cursorEditorText("user@host workspace % ")).toBe("");
});

it("recognises the Cursor CLI holding a conversation open from its full command line", () => {
  const chat = "0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b";
  const native = `/home/person/.local/bin/agent --disable-sigusr1 --use-system-ca /home/person/.local/share/cursor-agent/versions/2026.11.22-e9042b2/index.js --model claude-opus-4-8[thinking=true,context=300k,effort=high] --resume ${chat}`;
  expect(cursorOwns(native, chat)).toBe(true);
  expect(cursorOwns(`agent --resume=${chat}`, chat)).toBe(true);
  expect(cursorOwns(`/opt/node/bin/node /home/person/.local/share/cursor-agent/versions/x/index.js --resume ${chat}`, chat)).toBe(true);
  expect(cursorOwns(native, "00000000-0000-4000-8000-000000000000")).toBe(false);
  expect(cursorOwns(native.replace(" --resume " + chat, ""), chat)).toBe(false);
  // The multiplexer that started it carries the same words and is not the CLI; neither is another program.
  expect(cursorOwns(`tmux -L kiln new-session -d /home/person/.local/bin/agent --resume ${chat}`, chat)).toBe(false);
  expect(cursorOwns(`/home/person/.local/bin/claude --resume ${chat}`, chat)).toBe(false);
  expect(cursorOwns(`grep -- --resume ${chat}`, chat)).toBe(false);
});

it("closes the gate of an attempt whose controller died, leaving unaccounted work open", async () => {
  const { createGate, readGate, withGate } = await import("../live/gate.js");
  const directory = mkdtempSync(join(tmpdir(), "cursor-gate-")); dirs.push(directory);
  const target = { executionId: "e", activityId: "a", activityKey: "1", sessionId: "s", providerSessionId: "chat", attemptId: "attempt" };
  const attempt = (settled: boolean): SessionRun => ({ startedAt: "2026-11-30T00:00:00.000Z", cause: "launch", live: { attemptId: "attempt", agentId: "cursor", gateDirectory: directory, configRoot: directory, profile: "cursor/darwin" }, cursor: { attemptId: "attempt", processOwner: "owner", outstanding: {}, delegates: 0, settled } });
  createGate(directory, target);
  await withGate(directory, state => {
    state.held = { operationId: "pause", instructionId: "pause", requestedAt: "2026-11-30T00:00:01.000Z" };
    state.inputs = { message: { terminal: false } };
    state.operations.tool = { name: "Shell", admittedAt: "2026-11-30T00:00:00.500Z" };
  });
  // Work Kiln could not account for keeps its operation open, so the hold does not release on it.
  await closeCursorGate(attempt(false));
  expect(readGate(directory)).toMatchObject({ sealed: true, stop: { by: "seal", operationId: "pause" }, inputs: { message: { terminal: true } } });
  expect(readGate(directory).operations.tool!.settled).toBeUndefined();
  const stoppedAt = readGate(directory).stop!.at;
  await closeCursorGate(attempt(true));
  expect(readGate(directory).operations.tool!.settled).toBe(true);
  // The stop is written once.
  expect(readGate(directory).stop!.at).toBe(stoppedAt);
});

it("holds hand-back when it cannot read the process list, as ownership it could not establish", async () => {
  await expect(requireNoCursorTerminal("0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b", join(tmpdir(), "kiln-no-such-folder"))).rejects.toMatchObject({ code: "ownership_unknown", message: "Cannot check whether another terminal owns this Cursor conversation." });
  await expect(requireNoCursorTerminal("0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b", tmpdir())).resolves.toBeUndefined();
});

