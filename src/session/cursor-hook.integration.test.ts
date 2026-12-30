// Kiln Cursor CLI and Ordered Fallbacks AC-RUN-02, on Cursor CLI 2.x: the attempt plugin's hook,
// run as the CLI runs it, against a controller that is gone. Cursor blocks a tool or a prompt only
// on exit 2, so those two events must exit 2; any other event exits 1, which Cursor shows and
// carries on past. A tool's completion is still kept for recovery.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

const hook = join(process.cwd(), "dist/session/cursor-hook.js");
let dir: string;
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const run = (event: string, payload: object) => spawnSync(process.execPath, [hook, join(dir, "gone.sock"), event, join(dir, "completed-tools")], { input: JSON.stringify({ hook_event_name: event, session_id: "chat-1", ...payload }), encoding: "utf8" });

it("blocks a tool and a prompt when the controller is gone, and keeps a completion for recovery", () => {
  dir = mkdtempSync(join(tmpdir(), "kiln-cursor-hook-"));
  expect(run("PreToolUse", { tool_name: "run_terminal_command", tool_use_id: "call-1" }).status).toBe(2);
  expect(run("UserPromptSubmit", { prompt: "go" }).status).toBe(2);
  const done = run("PostToolUse", { tool_name: "run_terminal_command", tool_use_id: "call-1" });
  expect(done.status).toBe(1);
  expect(done.stderr).toContain("Kiln could not account for this Grok Build operation");
  const [kept] = readdirSync(join(dir, "completed-tools"));
  expect(JSON.parse(readFileSync(join(dir, "completed-tools", kept!), "utf8"))).toEqual({ chat: "chat-1", tool: "run_terminal_command", id: "call-1" });
  expect(run("Stop", {}).status).toBe(1);
});
