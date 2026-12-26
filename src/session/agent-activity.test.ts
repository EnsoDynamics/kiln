// What an agent said last and is doing, read from each agent's own output (Kiln Follow Your Run UI
// AC-NOW-01, AC-NOW-02, AC-SESSION-01). Antigravity CLI's recorded turn is read in
// antigravity-session.integration.test.ts and Cursor's in ../engine/cursor-build.integration.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LiveActivities, SavedActivities } from "../engine/session-activities.js";
import type { SessionRecord } from "../state/records.js";
import { AgentActivity, namedAction } from "./agent-activity.js";
import { CodexOutputReader } from "./codex-output.js";
import { SessionOutputReader, type OutputLine, type StreamEvent } from "./session-output.js";

const at = (second: number) => `2026-12-05T21:41:${String(second).padStart(2, "0")}.000Z`;
const line = (number: number, source: OutputLine["source"], text: string, more: Partial<OutputLine> = {}): OutputLine => ({ line: number, at: at(number), source, text, ...more });

describe("the one name each agent's tool goes by", () => {
  it.each([
    ["Claude Code", "Bash", { command: "npm test" }, { verb: "Run", target: "npm test" }],
    ["Claude Code", "Write", { file_path: "/work/app/src/a.ts" }, { verb: "Edit", target: "src/a.ts" }],
    ["Codex", "commandExecution", { command: "npm test" }, { verb: "Run", target: "npm test" }],
    ["Cursor", "StrReplace", { file_path: "/work/app/src/a.ts" }, { verb: "Edit", target: "src/a.ts" }],
    ["Antigravity CLI", "view_file", { path: "/work/app/src/a.ts" }, { verb: "Read", target: "src/a.ts" }],
    ["any agent, outside its folder", "Read", { file_path: "/etc/hosts" }, { verb: "Read", target: "/etc/hosts" }],
    ["a tool Kiln doesn't know", "mcp__tracker__find", {}, { verb: "mcp__tracker__find", target: "" }],
  ])("%s: %s", (_agent, tool, input, named) => {
    expect(namedAction(tool, input, "/work/app")).toEqual(named);
  });
});

describe("an agent's activity", () => {
  it("Claude Code: keeps its own last message, the action open longest and the last three that ended, never a subagent's", () => {
    const reader = new SessionOutputReader(0, { folder: "/work/app" });
    const say = (content: unknown[], second: number, parent?: string) => reader.readEvent({ type: "assistant", parent_tool_use_id: parent ?? null, message: { content } } as unknown as StreamEvent, at(second));
    const ends = (id: string, second: number, parent?: string) => reader.readEvent({ type: "user", parent_tool_use_id: parent ?? null, message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] } } as unknown as StreamEvent, at(second));
    const uses = (id: string, name: string, input: Record<string, unknown>) => ({ type: "tool_use", id, name, input });
    say([{ type: "text", text: "Reading the refund rules." }, uses("a", "Read", { file_path: "/work/app/src/refund.ts" })], 1);
    ends("a", 2);
    say([uses("b", "Agent", { description: "Review the change" })], 3);
    // A subagent's work carries the action that started it, so two at once fold under their own.
    expect(say([{ type: "text", text: "A subagent's words." }, uses("c", "Bash", { command: "ls" })], 4, "b").map(one => [one.source, one.actionId])).toEqual([["subagent", "b"], ["subagent", "b"]]);
    expect(reader.activity.facts).toEqual({ lastMessage: { text: "Reading the refund rules.", at: at(1), line: 1 }, running: { verb: "Agent", target: "Review the change", since: at(3) }, lastActions: [{ verb: "Read", target: "src/refund.ts", at: at(2) }] });
    ends("c", 5, "b"); ends("b", 6);
    for (const [index, id] of ["d", "e"].entries()) { say([uses(id, "Bash", { command: `npm test ${id}` })], 7 + index); ends(id, 8 + index); }
    expect(reader.activity.facts.running).toBeUndefined();
    expect(reader.activity.facts.lastActions.map(action => action.target)).toEqual(["npm test e", "npm test d", "Review the change"]);
  });

  it("Codex: names a command and a file change from the session's folder, ends each when it completes, and leaves out a child thread's", () => {
    const record = { sessionId: "local", steps: [], conversation: { threadId: "parent" }, codex: { launchIntent: { skills: [] } } } as unknown as SessionRecord;
    const reader = new CodexOutputReader(record, 0, [], [], false, "/work/app");
    const item = (when: "started" | "completed", item: Record<string, unknown>, second: number, threadId = "parent") => reader.read({ method: `item/${when}`, params: { threadId, turnId: "t", item } }, at(second));
    item("completed", { id: "m", type: "agentMessage", text: "Fixing the total." }, 1);
    item("completed", { id: "m2", type: "agentMessage", text: "A child's words." }, 2, "child");
    item("started", { id: "c", type: "commandExecution", command: "npm test", cwd: "/work/app" }, 3);
    expect(reader.activity.facts).toMatchObject({ lastMessage: { text: "Fixing the total.", at: at(1) }, running: { verb: "Run", target: "npm test", since: at(3) }, lastActions: [] });
    item("completed", { id: "c", type: "commandExecution", command: "npm test", cwd: "/work/app", exitCode: 1, status: "failed", aggregatedOutput: "1 failed" }, 4);
    item("completed", { id: "f", type: "fileChange", changes: [{ path: "/work/app/src/refund.ts" }] }, 5);
    expect(reader.activity.facts.running).toBeUndefined();
    expect(reader.activity.facts.lastActions).toEqual([{ verb: "Edit", target: "src/refund.ts", at: at(5) }, { verb: "Run", target: "npm test", at: at(4) }]);
  });

  it("reads a saved session as it ended: an action left open isn't running", () => {
    const saved = [line(1, "cursor", "Checking."), line(2, "tool", "Shell npm test", { actionId: "x", verb: "Run", target: "npm test" })];
    const activity = new AgentActivity(saved);
    expect(activity.facts).toEqual({ lastMessage: { text: "Checking.", at: at(1), line: 1 }, lastActions: [] });
    const folder = mkdtempSync(join(tmpdir(), "kiln-activity-"));
    try {
      const file = join(folder, "output.jsonl"); const files = new SavedActivities();
      expect(files.of(file)).toEqual({ lastActions: [] });
      const write = (lines: OutputLine[]) => writeFileSync(file, lines.map(one => `${JSON.stringify(one)}\n`).join(""));
      write(saved);
      expect(files.of(file)).toEqual(activity.facts);
      // Unchanged, it isn't read again; once it grows, it is.
      expect(files.of(file)).toBe(files.of(file));
      write([...saved, line(3, "cursor", "Done.")]);
      expect(files.of(file).lastMessage?.text).toBe("Done.");
    } finally { rmSync(folder, { recursive: true, force: true }); }
  });
});

describe("what the engine publishes of a running session", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }); });
  afterEach(() => { vi.useRealTimers(); });
  it("is at most one change a second for each session, always the newest, and none once its process ended", () => {
    const publish = vi.fn(); const live = new LiveActivities(publish);
    const one = new AgentActivity(), other = new AgentActivity();
    const says = (activity: AgentActivity, id: string, number: number) => { activity.read(line(number, "claude", `${id} ${number}`)); live.note(id, activity); };
    says(one, "one", 1);
    expect(publish).toHaveBeenCalledTimes(1);
    for (let number = 2; number <= 20; number++) says(one, "one", number);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(live.of("one")?.lastMessage?.text).toBe("one 1");
    says(other, "other", 1);
    expect(publish).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(999);
    expect(live.of("one")?.lastMessage?.text).toBe("one 1");
    vi.advanceTimersByTime(1);
    expect(live.of("one")?.lastMessage?.text).toBe("one 20");
    expect(publish).toHaveBeenCalledTimes(3);
    says(one, "one", 21);
    live.end("one");
    vi.advanceTimersByTime(5_000);
    expect(publish).toHaveBeenCalledTimes(3);
    expect(live.of("one")).toBeUndefined();
  });
});
