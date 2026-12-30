import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { cursorHistoryDigest } from "./cursor-transcript.js";
import { deliveredInHistory } from "../control/delivery-evidence.js";
import { cursorSettlement } from "./cursor-session.js";
import { sessionFiles } from "./claude-session.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { SCHEMA_VERSION, type CursorRunFacts, type SessionRecord } from "../state/records.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { askedCursorModel, checkAskedCursorModel, cursorLaunchArguments, cursorModelArguments, cursorParent } from "./cursor-admission.js";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const spec = "composer-2.5[fast=false]";

it("launches a choice with its ID, fast in brackets and effort as its own flag, and refuses any other setting", () => {
  expect(cursorLaunchArguments({ agentId: "cursor", model: "composer-2.5", parameters: { fast: false } })).toEqual(["--model", "composer-2.5[fast=false]"]);
  expect(cursorLaunchArguments({ agentId: "cursor", model: "claude-opus-5-5", parameters: { fast: false, reasoning_effort: "low" } })).toEqual(["--model", "claude-opus-5-5[fast=false]", "--reasoning-effort", "low"]);
  expect(cursorLaunchArguments({ agentId: "cursor", model: "gpt-6", parameters: {} })).toEqual(["--model", "gpt-6"]);
  // A bracketed setting other than fast resolves to no session on Cursor CLI 2.x.
  expect(cursorLaunchArguments({ agentId: "cursor", model: "claude-opus-4-8", parameters: { thinking: true, context: "300k", effort: "high" } })).toBeUndefined();
  expect(cursorModelArguments("claude-opus-4-8[thinking=true,context=300k,effort=high]")).toEqual(["--model", "claude-opus-4-8"]);
  expect(cursorModelArguments(spec)).toEqual(["--model", spec]);
});

it("qualifies Composer 2.5 at standard speed only", () => {
  expect(cursorParent(spec)).toMatchObject({ spec, args: ["--model", spec], selected: { model: "composer-2.5", parameters: { fast: false } } });
  for (const choice of [undefined, "auto", "default[]", "composer-2.5[fast=true]", "composer-2.5", "composer-2.5-fast", "composer-2[fast=false]",
    "claude-opus-4-8[thinking=true,context=300k,effort=high]", "claude-opus-4-8[context=1m,thinking=true,fast=false,effort=high]"]) expect(cursorParent(choice)).toBeUndefined();
});

it("confirms the configuration Grok Build's session store records against the saved choice", () => {
  const home = mkdtempSync(join(tmpdir(), "cursor-asked-")); dirs.push(home);
  const store = join(home, "agent-host", "sessions", "chat"); mkdirSync(store, { recursive: true });
  expect(askedCursorModel(home, "chat")).toBeUndefined();
  const record = (text: string) => { writeFileSync(join(store, "grok-asked-model"), text + "\n"); return askedCursorModel(home, "chat")!; };
  const selected = cursorParent(spec)!.selected;
  expect(record("composer-2.5[fast=false]")).toEqual({ text: "composer-2.5[fast=false]", model: "composer-2.5", settings: { fast: "false" } });
  expect(() => checkAskedCursorModel(selected, record("composer-2.5[fast=false]"))).not.toThrow();
  expect(() => checkAskedCursorModel(selected, record("composer-2.5[fast=true]"))).toThrow("Grok Build started composer-2.5 with fast=true in place of the saved fast=false.");
  expect(() => checkAskedCursorModel(selected, record("composer-2"))).toThrow("Grok Build started composer-2 in place of the saved composer-2.5.");
  expect(() => checkAskedCursorModel(selected, record("composer-2.5"))).toThrow("Grok Build did not confirm the saved fast setting for composer-2.5.");
  // Effort is recorded as `effort`; a setting the choice doesn't name, such as the context window, is the model's own.
  const opus = { agentId: "cursor" as const, model: "claude-opus-5-5", parameters: { fast: false, reasoning_effort: "low" } };
  expect(() => checkAskedCursorModel(opus, record("claude-opus-5-5[context=300k,effort=low,fast=false]"))).not.toThrow();
  expect(() => checkAskedCursorModel(opus, record("claude-opus-5-5[context=300k,effort=high,fast=false]"))).toThrow(/reasoning_effort=high/);
  expect(() => record("not a [model")).toThrow(/can't read/);
});

it("releases a tool interrupted between callbacks only with its own native completion receipt", () => {
  const state = mkdtempSync(join(tmpdir(), "cursor-result-")); dirs.push(state);
  const session: SessionRecord = { schemaVersion: SCHEMA_VERSION, sessionId: "local", phaseId: "1", kind: "phase", agentId: "cursor", model: "opus", modelDisplayName: "Opus", createdAt: new Date().toISOString(), runs: [], sleeps: [], steps: [], cursor: { chatId: "chat", launchSpec: spec } };
  const facts: CursorRunFacts = { attemptId: "attempt", processOwner: "owner", generation: "turn", outstanding: { shell: "Shell" }, delegates: 0 };
  const name = createHash("sha256").update("shell").digest("hex") + ".json";
  const file = join(sessionFiles(state, session).directory, "attempt", "completed-tools", name);
  expect(cursorSettlement(session, facts, state)).toMatch(/unaccounted/);
  writeJsonAtomically(file, { chat: "another chat", id: "shell", tool: "Shell" });
  expect(cursorSettlement(session, facts, state)).toMatch(/unaccounted/);
  writeJsonAtomically(file, { chat: "chat", id: "shell", tool: "Shell" });
  expect(cursorSettlement(session, facts, state)).toBeUndefined();
  expect(facts.outstanding).toEqual({});
});


it("recovers a parent Task Kiln never saw and waits for its native child to finish", async () => {
  const home = mkdtempSync(join(tmpdir(), "cursor-task-")); dirs.push(home);
  const chat = "chat";
  const prompt = "Continue the build.";
  const facts: CursorRunFacts = { attemptId: "attempt", processOwner: "owner", delegates: 0, outstanding: {}, inputAttemptedAt: new Date().toISOString(), priorMessages: 0, priorDigest: cursorHistoryDigest([]) };
  const run = { startedAt: facts.inputAttemptedAt!, cause: "resume" as const, cursor: facts, control: { attemptId: "attempt", operationId: "resume", promptDigest: createHash("sha256").update(prompt).digest("hex") } };
  const session: SessionRecord = { schemaVersion: SCHEMA_VERSION, sessionId: "local", phaseId: "1", kind: "phase", agentId: "cursor", model: "opus", modelDisplayName: "Opus", createdAt: run.startedAt, runs: [run], sleeps: [], steps: [], cursor: { chatId: chat, launchSpec: spec } };
  expect(cursorSettlement(session, facts, home, home)).toMatch(/last input/);
  const directory = join(home, "agent-host/projects/project/agent-transcripts", chat);
  const children = join(directory, "subagents");
  mkdirSync(children, { recursive: true });
  writeFileSync(join(directory, chat + ".jsonl"), [
    { role: "user", message: { content: [{ type: "text", text: "<timestamp>Tue Dec 8</timestamp>\n<user_query>\n" + prompt + "\n</user_query>" }] } },
    { role: "assistant", message: { content: [{ type: "tool_use", name: "Task" }] } },
  ].map(r => JSON.stringify(r)).join("\n"));
  // Cursor CLI 2.x saves a parent transcript with no end row: a delegate is waited for by its own saved conversation.
  writeFileSync(join(children, "child.jsonl"), JSON.stringify({ role: "user", message: { content: [{ type: "text", text: "review" }] } }));
  expect(cursorSettlement(session, facts, home, home)).toMatch(/terminal state/);
  expect(await deliveredInHistory(session, run, {})).toBe(true);
  expect(await deliveredInHistory(session, { ...run, control: { ...run.control, promptDigest: "different" } }, {})).toBe(false);
  writeFileSync(join(children, "child.jsonl"), JSON.stringify({ type: "turn_ended", status: "success" }));
  expect(cursorSettlement(session, facts, home, home)).toBeUndefined();
  expect(facts.interruptedDelegates).toBeUndefined();
  // A delegate cut off when the attempt's processes were stopped, as by Pause now, has no end row.
  writeFileSync(join(children, "child.jsonl"), JSON.stringify({ role: "user", message: { content: [{ type: "text", text: "review" }] } }));
  // A turn that ended normally with an unfinished delegate still fails.
  expect(cursorSettlement(session, facts, home, home)).toMatch(/terminal state/);
  expect(cursorSettlement(session, facts, home, home, true)).toBeUndefined();
  expect(facts.interruptedDelegates).toEqual(["child.jsonl"]);
});
