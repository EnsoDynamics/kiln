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
import { cursorParent, checkCursorParent, checkReportedCursorModel, type CursorHook } from "./cursor-admission.js";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const spec = "claude-opus-4-8[context=300k,thinking=true,fast=false,effort=high]";

it("admits the qualified native configuration and checks the actual workspace and every effective parameter", () => {
  const profile = mkdtempSync(join(tmpdir(), "cursor-admission-")); dirs.push(profile);
  const work = join(profile, "work"); mkdirSync(work);
  const selected = cursorParent(spec)!;
  const parameters = Object.entries(selected.selected.parameters).map(([id, value]) => ({ id, value: String(value) }));
  const persist = (params: typeof parameters) => writeFileSync(join(profile, "cli-config.json"), JSON.stringify({ selectedModel: { modelId: selected.selected.model, parameters: params } }));
  persist(parameters);
  const hook: CursorHook = { hook_event_name: "beforeSubmitPrompt", model: selected.hookModel, conversation_id: "chat", generation_id: "turn", workspace_roots: [work] };
  expect(() => checkCursorParent(profile, spec, hook, [work])).not.toThrow();
  expect(() => checkCursorParent(profile, spec.replace("300k", "1m"), hook, [work])).toThrow(/effective parameters/);
  expect(() => checkCursorParent(profile, spec, { ...hook, workspace_roots: [profile, work] }, [work])).toThrow(/workspace roots/);
  expect(() => checkCursorParent(profile, spec, { ...hook, model: "auto" }, [work])).toThrow(/qualified parent/);
  persist(parameters.filter(row => row.id !== "fast"));
  expect(() => checkCursorParent(profile, spec, hook, [work])).toThrow(/effective parameters/);
  persist([...parameters, parameters[0]!]);
  expect(() => checkCursorParent(profile, spec, hook, [work])).toThrow(/effective parameters/);
});

it("launches the saved choice with exactly the parameters it names, with or without the retired fast parameter", () => {
  // Cursor's catalog offered fast=false for Opus 4.8 until 2026-11-30 UTC and has since dropped the parameter.
  const current = "claude-opus-4-8[effort=high,context=1m,thinking=true]";
  expect(cursorParent(current)).toMatchObject({ spec: "claude-opus-4-8[thinking=true,context=1m,effort=high]", selected: { parameters: { thinking: true, context: "1m", effort: "high" } } });
  expect(cursorParent(spec)!.spec).toBe("claude-opus-4-8[thinking=true,context=300k,effort=high,fast=false]");
  expect(cursorParent(current.replace("]", ",fast=true]"))).toBeUndefined();
  const profile = mkdtempSync(join(tmpdir(), "cursor-admission-")); dirs.push(profile);
  const work = join(profile, "work"); mkdirSync(work);
  const parent = cursorParent(current)!;
  const hook: CursorHook = { hook_event_name: "beforeSubmitPrompt", model: parent.hookModel, conversation_id: "chat", generation_id: "turn", workspace_roots: [work] };
  const persist = (parameters: Record<string, string>) => writeFileSync(join(profile, "cli-config.json"), JSON.stringify({ selectedModel: { modelId: "claude-opus-4-8", parameters: Object.entries(parameters).map(([id, value]) => ({ id, value })) } }));
  persist({ thinking: "true", context: "1m", effort: "high" });
  expect(() => checkCursorParent(profile, current, hook, [work])).not.toThrow();
  // A profile that still carries the parameter is a different configuration from the saved one.
  persist({ thinking: "true", context: "1m", effort: "high", fast: "false" });
  expect(() => checkCursorParent(profile, current, hook, [work])).toThrow(/effective parameters/);
});

it("refuses unqualified, unnamed and incomplete native specifications", () => {
  for (const choice of [undefined, "auto", "default[]", "claude-opus-4-8", spec.replace("context=300k,", ""), spec.replace("high", "low")])
    expect(cursorParent(choice)).toBeUndefined();
});

it("continues without optional model evidence and reports an explicit context substitution", () => {
  const parent = cursorParent(spec)!;
  const event: CursorHook = { hook_event_name: "sessionStart", conversation_id: "chat", generation_id: "" };
  expect(checkReportedCursorModel(parent, event)).toBe(false);
  expect(checkReportedCursorModel(parent, { ...event, model: parent.hookModel })).toBe(false);
  expect(checkReportedCursorModel(parent, { ...event, model: parent.selected.model })).toBe(false);
  expect(() => checkReportedCursorModel(parent, { ...event, model_params: [{ id: "context", value: "1m" }] })).toThrow(/context/);
  expect(checkReportedCursorModel(parent, { ...event, model_id: parent.selected.model, model_params: Object.entries(parent.selected.parameters).map(([id, value]) => ({ id, value })) })).toBe(true);
});

it("releases a tool interrupted between callbacks only with its own native completion receipt", () => {
  const state = mkdtempSync(join(tmpdir(), "cursor-result-")); dirs.push(state);
  const session: SessionRecord = { schemaVersion: SCHEMA_VERSION, sessionId: "local", phaseId: "1", kind: "phase", agentId: "cursor", model: "opus", modelDisplayName: "Opus", createdAt: new Date().toISOString(), runs: [], sleeps: [], steps: [], cursor: { chatId: "chat", launchSpec: spec } };
  const facts: CursorRunFacts = { attemptId: "attempt", processOwner: "owner", generation: "turn", outstanding: { shell: "Shell" }, delegates: 0 };
  const name = createHash("sha256").update("shell").digest("hex") + ".json";
  const file = join(sessionFiles(state, session).directory, "attempt", "completed-tools", name);
  expect(cursorSettlement(session, facts, state)).toMatch(/unaccounted/);
  writeJsonAtomically(file, { chat: "chat", id: "shell", tool: "Shell", generation: "other" });
  expect(cursorSettlement(session, facts, state)).toMatch(/unaccounted/);
  writeJsonAtomically(file, { chat: "chat", id: "shell", tool: "Shell", generation: "turn" });
  expect(cursorSettlement(session, facts, state)).toBeUndefined();
  expect(facts.outstanding).toEqual({});
});


it("recovers a previously unseen parent Task and waits for its native child to finish", async () => {
  const home = mkdtempSync(join(tmpdir(), "cursor-task-")); dirs.push(home);
  const chat = "chat";
  const prompt = "Continue the build.";
  const facts: CursorRunFacts = { attemptId: "attempt", processOwner: "owner", delegates: 0, outstanding: {}, inputAttemptedAt: new Date().toISOString(), priorMessages: 0, priorDigest: cursorHistoryDigest([]) };
  const run = { startedAt: facts.inputAttemptedAt!, cause: "resume" as const, cursor: facts, control: { attemptId: "attempt", operationId: "resume", promptDigest: createHash("sha256").update(prompt).digest("hex") } };
  const session: SessionRecord = { schemaVersion: SCHEMA_VERSION, sessionId: "local", phaseId: "1", kind: "phase", agentId: "cursor", model: "opus", modelDisplayName: "Opus", createdAt: run.startedAt, runs: [run], sleeps: [], steps: [], cursor: { chatId: chat, launchSpec: spec } };
  expect(cursorSettlement(session, facts, home, home)).toMatch(/last input/);
  const directory = join(home, ".cursor/projects/project/agent-transcripts", chat);
  const children = join(directory, "subagents");
  mkdirSync(children, { recursive: true });
  writeFileSync(join(directory, chat + ".jsonl"), [
    { role: "user", message: { content: [{ type: "text", text: "<user_query>\n" + prompt + "\n</user_query>" }] } },
    { role: "assistant", message: { content: [{ type: "tool_use", name: "Task" }] } },
  ].map(r => JSON.stringify(r)).join("\n"));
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

it("qualifies Composer 2.5 at standard speed only, checked by the model its hook names", () => {
  const parent = cursorParent("composer-2.5[fast=false]")!;
  expect(parent).toMatchObject({ spec: "composer-2.5[fast=false]", hookModel: "composer-2.5", selected: { model: "composer-2.5", parameters: { fast: false } } });
  for (const choice of ["composer-2.5[fast=true]", "composer-2.5", "composer-2.5-fast", "composer-2[fast=false]"]) expect(cursorParent(choice)).toBeUndefined();
  const event: CursorHook = { hook_event_name: "sessionStart", conversation_id: "chat", generation_id: "" };
  expect(checkReportedCursorModel(parent, { ...event, model: "composer-2.5" })).toBe(false);
  // On resume the hook names the fast preset by its own ID: a substitution Kiln reports.
  expect(() => checkReportedCursorModel(parent, { ...event, model: "composer-2.5-fast" })).toThrow(/different parent model/);
});
