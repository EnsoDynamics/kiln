import { expect, it } from "vitest";
import { CodexOutputReader } from "./codex-output.js";
import { stepStates } from "./session-output.js";
import type { SessionRecord } from "../state/records.js";
import { codexResumeCommand } from "../engine/terminal-commands.js";
import { resolve } from "node:path";

const at = "2026-10-23T18:00:00Z";
function session(): SessionRecord {
  return { schemaVersion: 4, agentId: "codex", sessionId: "local", phaseId: "1", kind: "phase", createdAt: at, model: "gpt-6.1-sol", effort: "high", modelDisplayName: "GPT-6.1-Sol", runs: [], sleeps: [], steps: [], conversation: { threadId: "parent" }, codex: { originalAccount: { at }, launchIntent: { version: "0.162.1", cwd: "/tmp", writableRoots: ["/tmp"], repositories: [{ path: "/tmp", branch: "feature/proof" }], skills: [{ name: "enso-method:deliverable-review", path: resolve("/skills/deliverable-review/SKILL.md") }, { name: "enso-method:test-hardening", path: resolve("/skills/test-hardening/SKILL.md") }, { name: "enso-method:refactor-pass", path: resolve("/skills/refactor-pass/SKILL.md") }] } } };
}

it("records only literal activity and never invents completion or fills earlier steps", () => {
  const record = session(); const reader = new CodexOutputReader(record, 0);
  const read = (command: string) => reader.read({ method: "item/started", params: { threadId: "parent", turnId: "t", item: { id: command, type: "commandExecution", cwd: "/tmp", command } } }, at);
  read("echo 'cat /skills/deliverable-review/SKILL.md; git commit; git push'");
  expect(record.steps).toEqual([]);
  read("/bin/zsh -lc 'cat /skills/deliverable-review/SKILL.md; git commit -m proof; git push'");
  expect(record.steps.map(step => step.name)).toEqual(["Deliverable review", "Commit", "Push"]);
  expect(stepStates(record.steps, "codex").map(step => [step.name, step.state])).toEqual([["Build", "unobserved"], ["Deliverable review", "observed"], ["Test hardening", "unobserved"], ["Test & commit", "observed"], ["Refactor pass", "unobserved"], ["Push", "observed"]]);
  expect(stepStates(record.steps).find(step => step.name === "Test & commit")?.state).toBe("finished");
});

it("deduplicates replay by thread, turn, item and source while separating child text and timestamp provenance", () => {
  const record = session(); const reader = new CodexOutputReader(record, 0);
  const event = { method: "item/completed", params: { threadId: "child", turnId: "child-turn", item: { id: "i", type: "agentMessage", text: "Child report" } } };
  const lines = reader.read(event, at, "turn").lines;
  expect(lines).toEqual([expect.objectContaining({ source: "subagent", threadId: "child", turnId: "child-turn", itemId: "i", parentThreadId: "parent", timestampSource: "turn", text: "Child report" })]);
  expect(reader.read(event, at).lines).toEqual([]);
  expect(new CodexOutputReader(record, lines.length, lines).read(event, at).lines).toEqual([]);
  expect(reader.read({ method: "item/agentMessage/delta", params: { threadId: "child", itemId: "next", delta: "partial" } }, at).partial).toEqual({ source: "subagent", threadId: "child", itemId: "next", text: "partial" });
  expect(reader.read({ ...event, params: { ...event.params, threadId: "parent" } }, at).lines[0]?.source).toBe("codex");
});

it("quotes every saved Codex command argument for POSIX and PowerShell", () => {
  const record = session(); record.model = "model'$(echo bad)"; record.effort = "high'quoted";
  const command = codexResumeCommand("/tmp/a ' folder", record, "darwin");
  expect(command).toContain("cd '/tmp/a '\\'' folder'");
  expect(command).toContain("'model'\\''$(echo bad)'");
  expect(command).toContain("model_reasoning_effort=");
  expect(codexResumeCommand("C:\\a ' folder", record, "win32")).toContain("'model''$(echo bad)'");
  delete record.effort;
  expect(codexResumeCommand("/tmp", record)).not.toContain("model_reasoning_effort");
});

// AC-VIEW-02: exact provider output content must survive normalization, not just exist.
it("retains Codex errors, command results and timestamped final messages", () => {
  const reader = new CodexOutputReader(session(), 0);
  expect(reader.read({ method: "error", params: { error: { message: "Model access refused", codexErrorInfo: "unauthorized" }, willRetry: false } }, at).lines).toEqual([
    expect.objectContaining({ agentId: "codex", source: "stderr", at, timestampSource: "arrival", text: '{"error":{"message":"Model access refused","codexErrorInfo":"unauthorized"},"willRetry":false}' }),
  ]);
  for (const [exitCode, status, source] of [[0, "completed", "out"], [7, "failed", "stderr"]] as const) {
    const lines = reader.read({ method: "item/completed", params: { threadId: "parent", turnId: "turn", item: { id: `command-${exitCode}`, type: "commandExecution", command: "npm test", aggregatedOutput: "Expected test output", status, exitCode } } }, at).lines;
    expect(lines).toEqual([
      expect.objectContaining({ source: "tool", text: "npm test", at, threadId: "parent", turnId: "turn" }),
      expect.objectContaining({ source, text: `Expected test output\nCommand ${status}; exit ${exitCode}`, at, agentId: "codex" }),
    ]);
  }
  expect(reader.read({ method: "item/completed", params: { threadId: "parent", turnId: "turn", item: { id: "final", type: "agentMessage", phase: "final", text: "Final Codex result" } } }, at).lines).toEqual([
    expect.objectContaining({ source: "codex", text: "Final Codex result", at, agentId: "codex", threadId: "parent", turnId: "turn", itemId: "final" }),
  ]);
});

// AC-VIEW-03: every named method step must stay separate and evidence-backed.
it("observes each published method skill without claiming completion of other steps", () => {
  const record = session();
  const skills = [
    ["implement-from-requirements", "Build"], ["deliverable-review", "Deliverable review"],
    ["test-hardening", "Test hardening"], ["refactor-pass", "Refactor pass"],
  ] as const;
  record.codex!.launchIntent.skills = skills.map(([name]) => ({ name: `enso-method:${name}`, path: resolve(`/skills/${name}/SKILL.md`) }));
  const reader = new CodexOutputReader(record, 0);
  for (const [index, [name, step]] of skills.entries()) {
    reader.read({ method: "item/started", params: { threadId: "parent", turnId: "turn", item: { id: name, type: "commandExecution", cwd: "/tmp", command: `cat /skills/${name}/SKILL.md` } } }, at);
    expect(record.steps.map(s => s.name)).toEqual(skills.slice(0, index + 1).map(([, expected]) => expected));
    expect(stepStates(record.steps, "codex").find(s => s.name === step)?.state).toBe("observed");
    expect(record.steps).toEqual(skills.slice(0, index + 1).map(([, name]) => ({ name, startedAt: at })));
  }
  expect(stepStates(record.steps, "codex").filter(s => s.state === "unobserved").map(s => s.name)).toEqual(["Test & commit", "Push"]);
});

it("in a phase asked to skip a review, starts it only when a child thread reads its skill file (Kiln Optional Implementation Steps AC-SHOW-05)", () => {
  const record = session(); const reader = new CodexOutputReader(record, 0, [], ["deliverable_review"]);
  const read = (threadId: string, id: string, command: string) => reader.read({ method: "item/started", params: { threadId, turnId: "t", item: { id, type: "commandExecution", cwd: "/tmp", command } } }, at);
  read("parent", "p", "cat /skills/deliverable-review/SKILL.md");
  expect(record.steps).toEqual([]);
  expect(record.lastSkill).toBeUndefined();
  read("child", "c", "sed -n 1,200p /skills/deliverable-review/SKILL.md");
  expect(record.steps.map(step => step.name)).toEqual(["Deliverable review"]);
  expect(record.lastSkill?.name).toBe("deliverable-review");
});

it("never starts a step from a child's read of a skill the phase was not asked to skip, nor from a child's commit", () => {
  const record = session(); const reader = new CodexOutputReader(record, 0, [], ["test_hardening"]);
  reader.read({ method: "item/started", params: { threadId: "child", turnId: "t", item: { id: "c", type: "commandExecution", cwd: "/tmp", command: "cat /skills/deliverable-review/SKILL.md; git commit -m x" } } }, at);
  expect(record.steps).toEqual([]);
});

it("in a phase asked to skip test hardening and the refactor pass, starts test hardening at its child read and the refactor pass at the parent's read", () => {
  const record = session(); const reader = new CodexOutputReader(record, 0, [], ["test_hardening", "refactor_pass"]);
  const read = (threadId: string, id: string, command: string) => reader.read({ method: "item/started", params: { threadId, turnId: "t", item: { id, type: "commandExecution", cwd: "/tmp", command } } }, at);
  read("parent", "p1", "cat /skills/test-hardening/SKILL.md");
  expect(record.steps).toEqual([]);
  read("child", "c1", "cat /skills/test-hardening/SKILL.md");
  read("parent", "p2", "cat /skills/refactor-pass/SKILL.md");
  expect(record.steps.map(step => step.name)).toEqual(["Test hardening", "Refactor pass"]);
});

it("starts a merge back at the first landing command after the commit, only for a phase on a branch of its own (Kiln Parallel Phases AC-MERGE-01)", () => {
  const run = (mergesBack: boolean, ...commands: string[]) => {
    const record = session(); const reader = new CodexOutputReader(record, 0, [], [], mergesBack);
    for (const command of commands) reader.read({ method: "item/started", params: { threadId: "parent", turnId: "t", item: { id: command, type: "commandExecution", cwd: "/tmp", command } } }, at);
    return record.steps.map(step => step.name);
  };
  expect(run(true, "git commit -m one", "git fetch origin")).toEqual(["Commit"]);
  expect(run(true, "git rebase origin/feature/x", "git commit -m one")).toEqual(["Commit"]);
  expect(run(true, "git commit -m one", "git rebase origin/feature/x")).toEqual(["Commit", "Push"]);
  expect(run(false, "git commit -m one", "git rebase origin/feature/x")).toEqual(["Commit"]);
});

// Catches an action other than a command shown a second time, as raw JSON, when it finishes (Kiln Follow Your Run UI AC-SESSION-01).
it("shows a file change or a tool call once, and what came of it as its result", () => {
  const reader = new CodexOutputReader(session(), 0);
  const read = (stage: "started" | "completed", item: object) => reader.read({ method: `item/${stage}`, params: { threadId: "parent", turnId: "t", item } }, at).lines.map(line => [line.source, line.text]);
  const change = { id: "f1", type: "fileChange", changes: [{ path: "src/a.ts", diff: "+const a = 1;" }] };
  expect(read("started", { ...change, status: "inProgress" })).toEqual([["tool", expect.stringContaining("fileChange")]]);
  expect(read("completed", { ...change, status: "completed" })).toEqual([["out", "+const a = 1;"]]);
  const call = { id: "m1", type: "mcpToolCall", server: "docs", tool: "search" };
  expect(read("started", { ...call, status: "inProgress" })).toHaveLength(1);
  expect(read("completed", { ...call, status: "completed", result: { content: [{ type: "text", text: "Two pages found." }] } })).toEqual([["out", "Two pages found."]]);
  // Refused, and never seen to start: named once, then why.
  expect(read("completed", { ...call, id: "m2", status: "failed", error: { message: "No such tool" } })).toEqual([["tool", expect.stringContaining("mcpToolCall")], ["stderr", "No such tool"]]);
  // What only the completion carries: a search's words, a structured answer, what a child agent said.
  const search = { id: "w1", type: "webSearch" };
  expect(read("started", { ...search, query: "" })).toHaveLength(1);
  expect(read("completed", { ...search, query: "refund rules" })).toEqual([["out", "refund rules"]]);
  expect(read("completed", { ...call, id: "m3", status: "completed", result: { content: [], structuredContent: { pages: 2 } } })).toContainEqual(["out", '{"pages":2}']);
  expect(read("completed", { id: "c1", type: "collabAgentToolCall", tool: "wait", status: "completed", agentsStates: { child: { status: "completed", message: "No findings." } } })).toContainEqual(["out", "No findings."]);
});
