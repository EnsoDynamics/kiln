// When a hook ends a Claude session, Claude Code's stream says only `terminal_reason: hook_stopped`.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createGate, recordHookFailure, withGate } from "../live/gate.js";
import type { SessionRun } from "../state/records.js";
import { hookStopLine } from "./claude-session.js";

const target = { executionId: "execution", activityId: "activity", activityKey: "1", sessionId: "conversation", providerSessionId: "conversation", attemptId: "attempt" };
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const gate = () => { const root = mkdtempSync(join(tmpdir(), "kiln-hook-stop-")); roots.push(root); createGate(root, target); return root; };
const stopped = (extra: Partial<SessionRun> = {}): SessionRun => ({ cause: "launch", startedAt: "2026-12-08T18:27:00Z", result: { subtype: "success", isError: false, text: "", terminalReason: "hook_stopped" }, ...extra });
const live = (gateDirectory: string) => ({ live: { gateDirectory } as NonNullable<SessionRun["live"]> });
const GENERIC = "A hook stopped Claude Code before the session finished. Claude Code keeps the hook's reason in the session's transcript, which resuming the session shows.";

it("gives Kiln's own checkpoint failure on PostToolBatch during this run, the latest one", () => {
  const root = gate();
  recordHookFailure(root, { at: "2026-12-08T18:00:00Z", event: "PostToolBatch", reason: "before this run" });
  recordHookFailure(root, { at: "2026-12-08T18:28:00Z", event: "PostToolBatch", reason: "Kiln checkpoint unavailable: first" });
  recordHookFailure(root, { at: "2026-12-08T18:28:30Z", reason: "Kiln checkpoint unavailable: Hook input too large." });
  recordHookFailure(root, { at: "2026-12-08T18:28:40Z", event: "PreToolUse", reason: "a denied tool, which doesn't stop the session" });
  expect(hookStopLine(stopped(live(root)))).toBe("Kiln's checkpoint hook failed, so Claude Code stopped the session: Kiln checkpoint unavailable: Hook input too large.");
});

it("says a hook stopped it when no Kiln failure explains it, and nothing for Kiln's own pause or an ordinary ending", async () => {
  const root = gate();
  expect(hookStopLine(stopped(live(root)))).toBe(GENERIC);
  expect(hookStopLine(stopped())).toBe(GENERIC);
  await withGate(root, state => { state.checkpoint = "2026-12-08T18:28:59Z"; });
  expect(hookStopLine(stopped(live(root)))).toBeUndefined();
  expect(hookStopLine({ ...stopped(), result: { subtype: "success", isError: false, text: "Phase landed." , terminalReason: "hook_stopped" } })).toBeUndefined();
  expect(hookStopLine({ ...stopped(), result: { subtype: "success", isError: false, text: "" } })).toBeUndefined();
});
