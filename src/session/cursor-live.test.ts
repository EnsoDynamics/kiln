// Kiln Cursor CLI and Ordered Fallbacks AC-RUN-05 and AC-RUN-06: how a live instruction is encoded,
// recognised in the saved conversation and reconciled, and what Kiln reads off the native screen
// and process list. The screens and the command lines have the form Cursor CLI 2.0.13 gave them.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { SCHEMA_VERSION, type CursorRunFacts, type SessionRecord, type SessionRun } from "../state/records.js";
import { closeCursorGate, cursorAddedFolders, disarmCursorPlugin, cursorEditorReady, cursorEditorText, cursorInputEvidence, cursorOwns, cursorSettlement, requireNoCursorTerminal } from "./cursor-session.js";
import { sessionFiles } from "./claude-session.js";
import { cursorHistoryDigest, cursorInstruction, cursorInstructionDigest, cursorTurn, recordedCursorTurn } from "./cursor-transcript.js";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const user = (text: string) => ({ role: "user", message: { content: [{ type: "text", text: `<timestamp>Monday, Jan 5, 2026, 9:00 AM (UTC)</timestamp>\n<user_query>\n${text}\n</user_query>` }] } });
const said = (text: string) => ({ role: "assistant", message: { content: [{ type: "text", text }] } });
function transcript(rows: object[]): string {
  const home = mkdtempSync(join(tmpdir(), "cursor-live-")); dirs.push(home);
  const directory = join(home, "agent-host/projects/project/agent-transcripts/chat"); mkdirSync(directory, { recursive: true });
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
  const rows = [user(prompt), said("working"), user(a), said("got a"), user(b)];
  const path = transcript(rows);
  expect(cursorTurn(path, [], prompt, [sha(a), sha(b)])).toMatchObject({ inputs: [{ seen: true, answered: true }, { seen: true, answered: false }], finalText: "got a" });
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
  const answered = transcript([user(prompt), said("working"), user(wire), said("steered")]);
  expect(recordedCursorTurn(answered, facts, run.control)).toMatchObject({ subsequentTurn: false, inputs: [{ seen: true, answered: true }] });
  expect(cursorSettlement(session(answered), structuredClone(facts), tmpdir())).toBeUndefined();
  // A reconnect reads the same receipt from history: its own intact row and an answer after it.
  expect(cursorInputEvidence(session(answered), run)).toEqual([
    { event: { type: "assistant", session_id: "chat", user_message_uuid: "a" }, at: run.endedAt },
    { event: { type: "result", session_id: "chat", user_message_uuids: ["a"] }, at: run.endedAt },
  ]);
  // The row alone, with nothing after it, confirms nothing.
  expect(cursorInputEvidence(session(transcript([user(prompt), said("working"), user(wire)])), run)).toEqual([]);
  expect(cursorInputEvidence(session(transcript([user(prompt), said("working")])), run)).toEqual([]);
  // An instruction proven unsent has no row, so a row there is someone else's turn.
  const unsent = { ...facts, inputs: [{ ...facts.inputs![0]!, outcome: "not_sent" as const }] };
  expect(recordedCursorTurn(answered, unsent, run.control)).toMatchObject({ subsequentTurn: true });
  expect(cursorSettlement(session(answered), unsent, tmpdir())).toMatch(/last input/);
  expect(cursorInputEvidence(session(answered), { ...run, cursor: unsent })).toEqual([]);
});

// Cursor CLI 2.0.13's screen: the conversation, then the editor box with the model in its footer.
const box = (rows: string[]) => ["  ╭" + "─".repeat(134) + "╮", ...rows.map(row => "  │ " + row.padEnd(132) + " │"), "  ╰" + "─".repeat(105) + " Composer 2.5 · auto-review ─╯", "", "  Shift+Tab:mode  │  Ctrl+c:cancel  │  Ctrl+x:shortcuts"];
const screen = (rows: string[], above: string[] = []) => ["     ❯ Build the phase.                                    2:48 PM", ...above, "   ⠴ Thinking… 4s                                     [stop]", ...box(rows)].join("\n");
it("writes an instruction only into the empty prompt editor", () => {
  const ready = screen(["❯"]);
  expect(cursorEditorText(ready)).toBe("");
  expect(cursorEditorReady(ready)).toBe(true);
  // Text in the editor, a queued message, a permission prompt and a shell prompt are all other focuses.
  const typed = screen(['❯ {"id":"3f8a9da2","instruction":"Reply"}']);
  expect(cursorEditorText(typed)).toBe('{"id":"3f8a9da2","instruction":"Reply"}');
  expect(cursorEditorReady(typed)).toBe(false);
  const queued = screen(["❯"], ["   ▾ Queued 1", '     #1 {"id":"3f8a9da2","instruction":"Reply"}']);
  expect(cursorEditorReady(queued)).toBe(false);
  expect(cursorEditorText(queued)).toBe("");
  const permission = ["     ◆ Delete scratch.txt", "  ┃  ›  Allow Delete /private/tmp/workspace/scratch.txt?", "  ┃", "  ┃  2 (●) Yes", "  ┃  3 (○) No, reject (type to add feedback)", "  2/3:select  │  Tab:next option  │  Ctrl+c:cancel"].join("\n");
  expect(cursorEditorReady(permission)).toBe(false);
  expect(cursorEditorReady(screen(["❯"], ["  ┃  ›  Allow run_terminal_command rm -rf build?"]))).toBe(false);
  expect(cursorEditorReady("user@host workspace % ")).toBe(false);
  expect(cursorEditorText("user@host workspace % ")).toBe("");
  // A long paste can push the box's top edge off the screen; every row above its bottom edge is then the editor's.
  expect(cursorEditorText(["  │ ❯ " + "x".repeat(40), "  │ more │", "  ╰" + "─".repeat(20) + " Composer 2.5 · auto-review ─╯"].join("\n"))).toContain("more");
});

it("recognises the Grok Build holding a conversation open from its full command line", () => {
  const chat = "0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b";
  const native = `/home/person/.local/bin/agent --trust --sandbox disabled --always-approve --plugin-dir /tmp/kiln-cr-x/plugin --model composer-2.5[fast=false] --resume ${chat} -- Continue.`;
  expect(cursorOwns(native, chat)).toBe(true);
  // A fresh conversation Kiln named is open under `-s`.
  expect(cursorOwns(`/home/person/.local/bin/agent --trust --model composer-2.5[fast=false] -s ${chat}`, chat)).toBe(true);
  expect(cursorOwns(`agent --session-id ${chat}`, chat)).toBe(true);
  expect(cursorOwns(`/usr/local/bin/node /home/person/.grok/runtime/grok -s ${chat}`, chat)).toBe(true);
  // The CLI's own agent-host service names no conversation.
  expect(cursorOwns("/home/person/.local/bin/agent host-server", chat)).toBe(false);
  expect(cursorOwns(`agent --resume=${chat}`, chat)).toBe(true);
  expect(cursorOwns(`/opt/node/bin/node /home/person/.local/share/cursor-agent/versions/x/index.js --resume ${chat}`, chat)).toBe(true);
  expect(cursorOwns(native, "00000000-0000-4000-8000-000000000000")).toBe(false);
  expect(cursorOwns(native.replace(" --resume " + chat, ""), chat)).toBe(false);
  // The multiplexer that started it carries the same words and is not the CLI; neither is another program.
  expect(cursorOwns(`tmux -L kiln new-session -d /home/person/.local/bin/agent --resume ${chat}`, chat)).toBe(false);
  expect(cursorOwns(`/home/person/.local/bin/claude --resume ${chat}`, chat)).toBe(false);
  expect(cursorOwns(`grep -- --resume ${chat}`, chat)).toBe(false);
});

it("reads past a row Grok Build wrote itself to wake the conversation, and still refuses a typed stranger", () => {
  const prompt = "Build the phase.";
  const wake = { role: "user", message: { content: [{ type: "text", text: "<user_query>Perform any necessary follow-up actions in response to the subagent completion above.</user_query>" }] } };
  const path = transcript([user(prompt), said("started the check"), wake, said("the check passed")]);
  expect(cursorTurn(path, [], prompt)).toMatchObject({ finalText: "the check passed" });
  expect(() => cursorTurn(transcript([user(prompt), said("started"), user("a person's own prompt")]), [], prompt)).toThrow(/different prompt/);
});

it("empties a conversation's attempt plugin hooks, and writes none where there are none", () => {
  const state = mkdtempSync(join(tmpdir(), "cursor-plugin-")); dirs.push(state);
  const record = { kind: "phase", phaseId: "1", sessionId: "s" } as SessionRecord;
  const hooks = join(sessionFiles(state, record).directory, "cursor-plugin/hooks/hooks.json");
  disarmCursorPlugin(state, record);
  expect(existsSync(hooks)).toBe(false);
  mkdirSync(dirname(hooks), { recursive: true });
  writeFileSync(hooks, JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "guard" }] }] } }));
  disarmCursorPlugin(state, record);
  expect(JSON.parse(readFileSync(hooks, "utf8"))).toEqual({ hooks: {} });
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
  await expect(requireNoCursorTerminal("0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b", join(tmpdir(), "kiln-no-such-folder"))).rejects.toMatchObject({ code: "ownership_unknown", message: "Cannot check whether another terminal owns this Grok Build conversation." });
  await expect(requireNoCursorTerminal("0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b", tmpdir())).resolves.toBeUndefined();
});


// Cursor CLI 2.0.13 refuses an added folder that contains or sits inside another of the session's folders.
it("adds only the folders that overlap neither the working directory nor each other", () => {
  expect(cursorAddedFolders("/w/.worktrees/p/app", ["/w", "/w/.worktrees/p/app/sub", "/elsewhere/lib", "/elsewhere/lib/inner", "/other"])).toEqual(["/elsewhere/lib", "/other"]);
  expect(cursorAddedFolders("/w", ["/elsewhere/app"])).toEqual(["/elsewhere/app"]);
});
