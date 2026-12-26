// A stopped phase's facts and words (run restart "A Stopped Phase's Facts", "Whether the
// conversation can be reopened", "Carry on"): the latest launch and conversation, What Kiln found
// for each kind of failed launch, the reopen check's sentences and fix command, and the carry-on prompt.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appendJsonLine } from "../state/state-files.js";
import { sessionFiles } from "../session/claude-session.js";
import { auditRunAgainPrompt, carryOnPrompt, CARRY_ON_MESSAGE_LIMIT } from "../session/prompts.js";
import { SCHEMA_VERSION, writeSessionRecord, type SessionRecord, type SessionRun } from "../state/records.js";
import { defectWords, fixCommandFor, reopenSentence, shellWord } from "./reopen-check.js";
import { agentMessage } from "../session/run-verdict.js";
import { conversationBegan, interruptedReopening, lastMessageLeft, lastRecordedRun, lastRunIndexThatRan, latestConversation, latestLaunch, launchFailure, refusedBeforeWork, workSummary } from "./stopped-phase.js";

const directories: string[] = [];
afterEach(() => { for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true }); });
const state = () => { const directory = mkdtempSync(join(tmpdir(), "kiln-stopped-")); directories.push(directory); return directory; };
let count = 0;
function session(stateDirectory: string, runs: SessionRun[], agentId: "claude_code" | "codex" = "claude_code", init = false): SessionRecord {
  const record: SessionRecord = { schemaVersion: SCHEMA_VERSION, agentId, sessionId: `s${++count}`, phaseId: "1", kind: "phase", createdAt: "2026-11-11T21:00:00Z", model: "opus", modelDisplayName: "Opus", workingDirectory: "/w/acme-shop", runs, sleeps: [], steps: [] };
  writeSessionRecord(stateDirectory, record);
  const files = sessionFiles(stateDirectory, record);
  if (init) appendJsonLine(files.events, { at: runs[0]!.startedAt, event: { type: "system", subtype: "init" } });
  appendJsonLine(files.output, { line: 1, at: runs[0]?.startedAt ?? "", kind: "stderr", text: "No conversation found with session ID" });
  return record;
}
const run = (fields: Partial<SessionRun>): SessionRun => ({ startedAt: "2026-11-11T21:31:00Z", cause: "launch", ...fields });

describe("what the agent itself said last (Kiln Follow Your Run UI AC-NOW-01, AC-STOP-01)", () => {
  const result = (subtype: string, text: string, isError = true) => ({ subtype, text, isError });
  const antigravity = (turnError?: string) => ({ refusals: [], followUps: 0, commands: [], processOwner: "o", ...(turnError ? { turnError } : {}) });
  it.each([
    ["Cursor CLI's failure", run({ result: result("cursor_stop", "Cursor ended the turn: an error") })],
    ["Antigravity CLI's failure", run({ result: result("antigravity_stop", "Antigravity CLI ended before it answered."), antigravity: antigravity() })],
    ["an Antigravity CLI turn's own error", run({ result: result("error_during_execution", "stream closed"), antigravity: antigravity("stream closed") })],
    ["Claude Code's own notice of a used-up limit", run({ result: result("success", "You've hit your limit"), limitRefusal: { label: "5-hour window", at: "2026-11-11T21:32:00Z" } })],
    ["Claude Code's own text for an API error", run({ result: result("success", "API Error: 529 Overloaded.") })],
    ["a question Kiln couldn't read", run({ result: result("success", "Antigravity CLI asked a question.", false), antigravity: antigravity() })],
  ])("is never %s, and an earlier message still is", (_, failed) => {
    expect(agentMessage(failed)).toBeUndefined();
    const said = run({ result: result("success", "The form saves.", false) });
    expect(lastRecordedRun(session(state(), [said, failed]))).toBe(said);
  });
  it("is what an agent wrote before its turn failed", () => {
    expect(agentMessage(run({ result: result("error_during_execution", "I got half way."), antigravity: antigravity("stream closed") }))).toBe("I got half way.");
    expect(agentMessage(run({ result: result("error_max_turns", "Stopped here.") }))).toBe("Stopped here.");
  });
});

describe("which session is the latest launch and which the latest conversation", () => {
  it("takes the session whose latest run started last, never a record with no run, and the last that began a conversation", () => {
    const directory = state();
    const began = session(directory, [run({ startedAt: "2026-11-11T21:00:00Z", pid: 1, exitCode: 0 })], "claude_code", true);
    const failed = session(directory, [run({ startedAt: "2026-11-11T21:40:00Z", pid: 2, exitCode: 1 })]);
    const held = session(directory, []);
    expect(latestLaunch([began, failed, held])?.sessionId).toBe(failed.sessionId);
    expect(latestConversation(directory, [began, failed, held])?.sessionId).toBe(began.sessionId);
    // A resume of the earlier conversation makes it the latest launch again.
    began.runs.push(run({ startedAt: "2026-11-11T21:50:00Z", cause: "person_resume", pid: 3 }));
    expect(latestLaunch([began, failed, held])?.sessionId).toBe(began.sessionId);
  });
});

it("keeps the agent's response when an older Kiln saved its own launch error as a result", () => {
  const response = run({ handoff: "confirmed", result: { subtype: "response", isError: false, text: "Which table?" } });
  const failure = run({ handoff: "not_started", result: { subtype: "cursor_stop", isError: true, text: "No server." } });
  expect(lastRecordedRun(session(state(), [response, failure]))).toBe(response);
});

describe("which run a stopped session is described by (Kiln Run It Again AC-PAGE-01)", () => {
  const settled = { settled: true } as unknown as NonNullable<SessionRun["cursor"]>;
  const began = run({ endedAt: "x", handoff: "confirmed", control: { submitted: true } as unknown as NonNullable<SessionRun["control"]> });
  const resume = (fields: Partial<SessionRun>) => run({ cause: "resume", pid: 5, endedAt: "y", handoff: "not_started", ...fields });
  const cursor = (runs: SessionRun[]): SessionRecord => ({ ...session(state(), []), agentId: "cursor", runs });
  it("is the latest, leaving out reopenings that failed", () => {
    const index = (runs: SessionRun[]) => lastRunIndexThatRan(state(), cursor(runs));
    expect(index([began])).toBe(0);
    expect(index([began, resume({})])).toBe(0);
    expect(index([began, resume({}), resume({ interruptedBy: "sleep" })])).toBe(0);
    expect(index([began, resume({ interruptedBy: "sighup" })])).toBe(1);
    expect(index([began, resume({ handoff: "confirmed", cursor: settled }), resume({})])).toBe(1);
    expect(index([began, resume({ limitRefusal: { label: "5-hour" } as unknown as NonNullable<SessionRun["limitRefusal"]> })])).toBe(1);
  });
  it("names a reopening interrupted before it had its prompt, and no other", () => {
    const cutOff = (runs: SessionRun[]) => interruptedReopening(state(), cursor(runs));
    const interrupted = resume({ interruptedBy: "sighup", interruptedAt: "y" });
    expect(cutOff([began, interrupted])).toBe(interrupted);
    expect(cutOff([interrupted])).toBeUndefined();
    expect(cutOff([began, resume({})])).toBeUndefined();
    expect(cutOff([began, resume({ interruptedBy: "sleep" })])).toBeUndefined();
    expect(cutOff([began, resume({ interruptedBy: "sighup", handoff: "confirmed", cursor: settled })])).toBeUndefined();
    // Kiln was killed before Codex said whether it took the message, so the page can't say the Resume had begun.
    const ambiguous = run({ cause: "person_resume", interruptedBy: "kiln_stopped", handoff: "send_intent", codex: { reconciliation: "ambiguous" } as never });
    expect(interruptedReopening(state(), session(state(), [run({ codex: { turnId: "t" } as never }), ambiguous], "codex"))).toBe(ambiguous);
  });
  it("counts a Cursor run whose prompt Kiln proved from the saved conversation as begun (AC-PAGE-02)", () => {
    expect(conversationBegan(state(), cursor([run({ handoff: "confirmed", control: {} as unknown as NonNullable<SessionRun["control"]>, cursor: settled })]))).toBe(true);
    expect(conversationBegan(state(), cursor([run({ handoff: "send_intent", control: {} as unknown as NonNullable<SessionRun["control"]> })]))).toBe(false);
  });
});

describe("what a session left the audit after it (Kiln Run It Again AC-AGAIN-01)", () => {
  const limit = { limitRefusal: { label: "5-hour" } as unknown as NonNullable<SessionRun["limitRefusal"]>, handoff: "confirmed" as const, result: { subtype: "success", isError: true, text: "You've hit your limit" } };
  const record = (runs: SessionRun[], firstResponseAt?: string) => ({ runs, ...(firstResponseAt ? { firstResponseAt } : {}) }) as unknown as SessionRecord;
  it("is nothing for one refused at a usage limit before any work, though it was reopened since", () => {
    expect(refusedBeforeWork(record([run(limit)]))).toBe(true);
    expect(refusedBeforeWork(record([run(limit), run({ cause: "person_resume", handoff: "not_started" })]))).toBe(true);
    expect(refusedBeforeWork(record([run({ preWorkRefusal: { kind: "quota", reason: "limit" } })]))).toBe(true);
    expect(refusedBeforeWork(record([run(limit)], "2026-11-11T21:32:00Z"))).toBe(false);
    expect(refusedBeforeWork(record([run({ handoff: "confirmed" })]))).toBe(false);
  });
  it("is its own last message, never the limit's", () => {
    const answered = run({ handoff: "confirmed", result: { subtype: "success", isError: false, text: "Which table?" } });
    expect(lastMessageLeft(record([answered, run(limit)]))).toBe("Which table?");
    expect(lastMessageLeft(record([run(limit)]))).toBeUndefined();
  });
});

describe("What Kiln found (AC-CASE-04)", () => {
  const found = (runs: SessionRun[], agentId: "claude_code" | "codex" = "claude_code", folder = "/w/acme-shop") => { const directory = state(); return launchFailure(directory, session(directory, runs, agentId), folder, "/w/acme-shop"); };
  it("words each kind of failed launch by the first matching row", () => {
    expect(found([run({ endedAt: "x", spawnError: { code: "CODEX_PREFLIGHT", message: "codex refused the profile" } })], "codex")).toMatchObject({ ran: "codex", sentence: "Kiln ran `codex` in the worktree, and it couldn't start a session.", error: "codex refused the profile" });
    // A check Codex gave no answer to, and any failure before Codex was started at all.
    expect(found([run({ endedAt: "x", launchError: "Kiln's check of Codex before the launch got no answer." })], "codex")).toMatchObject({ sentence: "Kiln ran `codex` in the worktree, and it couldn't start a session.", error: "Kiln's check of Codex before the launch got no answer." });
    expect(found([run({ endedAt: "x", spawnError: { code: "EMFILE", message: "spawn codex EMFILE" }, codex: {} as NonNullable<SessionRun["codex"]> })], "codex")).toMatchObject({ sentence: "Kiln ran `codex` in the worktree, and the computer couldn't start it.", error: "spawn codex EMFILE" });
    expect(found([run({ endedAt: "x", spawnError: { code: "EAGAIN", message: "spawn claude EAGAIN" } })])).toMatchObject({ sentence: "Kiln ran `claude` in the worktree, and the computer couldn't start it.", error: "No conversation found with session ID" });
    expect(found([run({ pid: 4, interruptedBy: "sleep", interruptedAt: "y" })])!.sentence).toBe("Kiln ran `claude` in the worktree, and it was interrupted (the computer slept) before beginning a conversation.");
    expect(found([run({ pid: 4, endedAt: "y", exitCode: 1 })])!.sentence).toBe("Kiln ran `claude` in the worktree, and it exited with code 1 before beginning a conversation.");
    // Kiln closed its input because the launch failed, so how it exited is Kiln's doing.
    expect(found([run({ pid: 4, endedAt: "y", exitCode: 0, launchError: "Kiln couldn't confirm the process." })])!.sentence).toBe("Kiln ran `claude` in the worktree, and it stopped before beginning a conversation.");
    expect(found([run({ pid: 4, endedAt: "y", signal: "SIGKILL" })])!.sentence).toBe("Kiln ran `claude` in the worktree, and it was ended by SIGKILL before beginning a conversation.");
    expect(found([run({ pid: 4, endedAt: "y", codex: { failure: "turn/start failed" } as NonNullable<SessionRun["codex"]> })], "codex")).toMatchObject({ sentence: "Kiln ran `codex` in the worktree, and it stopped before beginning a conversation.", error: "turn/start failed" });
    expect(found([run({ pid: 4 })])!.sentence).toBe("Kiln ran `claude` in the worktree, and it stopped before beginning a conversation.");
    // A session folder other than the PRD's worktree is named.
    expect(found([run({ pid: 4, endedAt: "y", exitCode: 1 })], "claude_code", "/w/workspace")!.sentence).toContain("in /w/workspace,");
  });
  it("counts every launch of the series, whatever ended the last one, and only that one when its prompt may have been taken (Kiln Run It Again AC-PAGE-01)", () => {
    const series = { pid: 4, endedAt: "y", seriesId: "s" };
    expect(found([run({ ...series, launchTry: 3, handoff: "not_started", interruptedBy: "sigint" })])!.launches).toBe(3);
    expect(found([run({ ...series, launchTry: 2, handoff: "not_started", preWorkRefusal: { kind: "selection", reason: "That model isn't offered." } })])!.launches).toBe(2);
    expect(found([run({ ...series, launchTry: 3, handoff: "not_started" })])!.launches).toBe(3);
    expect(found([run({ ...series, launchTry: 3, handoff: "not_started", cleanupUnresolved: "Process 4 is still running." })])!.launches).toBe(3);
    expect(found([run({ ...series, launchTry: 2, handoff: "send_intent" })])!.launches).toBe(1);
    expect(found([run({ pid: 4, endedAt: "y", exitCode: 1 })])!.launches).toBe(1);
  });
  it("is absent once the session began a conversation", () => {
    const directory = state();
    expect(launchFailure(directory, session(directory, [run({ pid: 4, endedAt: "y", exitCode: 0 })], "claude_code", true), "/w/acme-shop", "/w/acme-shop")).toBeUndefined();
  });
});

describe("why the conversation can't be reopened (AC-CARRY-02)", () => {
  it("words each reason as the table does", () => {
    expect(reopenSentence({ state: "unavailable", reason: "missing" })).toBe("Claude Code has no saved conversation for this session.");
    expect(reopenSentence({ state: "unavailable", reason: "unsafe", path: "/p", defects: ["writable_by_others"], fixCommand: "chmod o-w /p" })).toBe("Kiln won't hand the saved conversation back to an agent to act on unattended, because /p can be changed by other accounts on this computer. To remove their access, run this, then check again:");
    expect(reopenSentence({ state: "unavailable", reason: "unsafe", path: "/p", defects: ["link", "other_owner"] })).toBe("Kiln won't hand the saved conversation back to an agent to act on unattended, because /p is a link and belongs to another account.");
    expect(reopenSentence({ state: "unavailable", reason: "not_a_file", path: "/p/x.jsonl" })).toBe("The saved conversation isn't an ordinary file: /p/x.jsonl.");
    expect(reopenSentence({ state: "unavailable", reason: "no_messages" })).toBe("The saved conversation has no messages Kiln can reopen.");
    expect(reopenSentence({ state: "unavailable", reason: "unreadable" })).toBe("Kiln couldn't read the saved conversation.");
    expect(reopenSentence({ state: "unavailable", reason: "reopen_failed" })).toBe("Kiln tried to reopen the conversation, and the agent stopped before it began.");
    expect(reopenSentence({ state: "unavailable", reason: "codex", detail: "Codex conversation cannot be opened: deadline" })).toBe("Codex conversation cannot be opened: deadline");
    expect(defectWords(["writable_by_others", "link", "other_owner"])).toBe("can be changed by other accounts on this computer, is a link and belongs to another account");
  });
  it("gives a fix command only when removing others' write access would clear it, quoted for the shell", () => {
    expect(fixCommandFor("/home/dev/.claude/projects/-home-dev", ["writable_by_others"], true)).toBe("chmod o-w /home/dev/.claude/projects/-home-dev");
    expect(fixCommandFor("/home/dev/x.jsonl", ["writable_by_others"], false)).toBe("chmod go-w /home/dev/x.jsonl");
    expect(fixCommandFor("/p", ["link"], true)).toBeUndefined();
    expect(fixCommandFor("/p", ["writable_by_others", "other_owner"], true)).toBeUndefined();
    expect(shellWord("/a b/it's")).toBe(`'/a b/it'\\''s'`);
  });
});

describe("the carry-on prompt (AC-CARRY-05)", () => {
  const values = { freshSession: "Use the implement-from-requirements skill to implement `docs/x/phase-1.md`.", work: [{ name: "acme-shop", commits: [{ sha: "a1b2c3d4e5f6", subject: "wip: form" }], uncommittedFiles: 2 }], multiRepository: false };
  it("is the fresh-session prompt, the reply with its policy, the last message verbatim and the work", () => {
    const prompt = carryOnPrompt({ ...values, note: " Merged now. ", lastMessage: "Blocked: `import` missing {{x}}." });
    const parts = prompt.split("\n\n");
    expect(parts[0]).toBe(values.freshSession);
    expect(prompt.indexOf("The person running Kiln says:\n\nMerged now.")).toBeGreaterThan(0);
    expect(prompt.indexOf("This session runs unattended.")).toBeGreaterThan(prompt.indexOf("Merged now."));
    expect(prompt).toContain("Blocked: `import` missing {{x}}.");
    expect(prompt).toContain("- `a1b2c3d` wip: form\n- 2 uncommitted files");
  });
  it("says when no message was recorded, leaves out an empty reply, and cuts a long message at 16,000 characters", () => {
    const none = carryOnPrompt(values);
    expect(none).toContain("No final message was recorded.");
    expect(none).not.toContain("The person running Kiln says:");
    const long = carryOnPrompt({ ...values, lastMessage: "x".repeat(CARRY_ON_MESSAGE_LIMIT + 50) });
    expect(long).toContain(`${"x".repeat(CARRY_ON_MESSAGE_LIMIT)}\n\n[Kiln cut this message at 16,000 characters.]`);
    expect(long).not.toContain("x".repeat(CARRY_ON_MESSAGE_LIMIT + 1));
  });
  it("names each repository's work when there are several", () => {
    expect(carryOnPrompt({ ...values, multiRepository: true, work: [...values.work, { name: "storefront", commits: [], uncommittedFiles: 0 }] })).toContain("- `storefront`:\n  - No commits\n  - No uncommitted files");
  });
});

describe("an agent's own last message (Kiln Run It Again AC-PAGE-01, AC-AGAIN-01)", () => {
  const asked = run({ result: { subtype: "response", isError: false, text: "Which table?" } });
  const kilns = (subtype: string, agentText?: string) => run({ cause: "person_resume", result: { subtype, isError: true, text: "Kiln's own words.", ...(agentText === undefined ? {} : { agentText }) } });
  it.each(["cursor_stop", "antigravity_stop"])("is never Kiln's own account of a run that ended (%s), but what the agent said in it, or before it", subtype => {
    const directory = state();
    expect(lastMessageLeft(session(directory, [asked, kilns(subtype)]))).toBe("Which table?");
    expect(lastRecordedRun(session(directory, [asked, kilns(subtype)]))).toBe(asked);
    expect(lastMessageLeft(session(directory, [asked, kilns(subtype, "Adding the table.")]))).toBe("Adding the table.");
    expect(lastMessageLeft(session(directory, [kilns(subtype, "  ")]))).toBeUndefined();
  });
  it("is the error its provider answered with, when that is how the run ended", () => {
    expect(lastMessageLeft(session(state(), [asked, run({ result: { subtype: "error_during_execution", isError: true, text: "Overloaded" } })]))).toBe("Overloaded");
  });
});

describe("the work line", () => {
  it("counts commits and uncommitted files across repositories", () => {
    expect(workSummary({ repositories: [{ name: "a", commits: [], uncommittedFiles: 0 }], builtNothing: true })).toBe("No commits · no uncommitted changes");
    expect(workSummary({ repositories: [{ name: "a", commits: [{ sha: "1", subject: "" }, { sha: "2", subject: "" }], uncommittedFiles: 3 }], builtNothing: false })).toBe("2 commits · 3 uncommitted files");
  });
});

describe("the prompt that runs a stopped audit again (Kiln Run It Again AC-AGAIN-01)", () => {
  const values = { auditSession: "Run the audit.", earlierSession: true, work: [{ name: "acme-shop", commits: [], uncommittedFiles: 0 }], multiRepository: false, reportPath: "docs/x/report.json", reportExists: false };
  it("lists the completion phases already added, to reconcile and not add twice, for a delivery audit and a test audit alike", () => {
    for (const deliveryAudit of [true, false]) {
      const prompt = auditRunAgainPrompt({ ...values, deliveryAudit, completionPhases: [{ id: "5", title: "Export returns" }] });
      expect(prompt).toContain("- Completion phases already added to the plan:\n  - Phase 5: Export returns");
      expect(prompt).toContain("add none of them a second time");
    }
    expect(auditRunAgainPrompt({ ...values, deliveryAudit: true, completionPhases: [] })).toContain("- No completion phase added to the plan");
    const none = auditRunAgainPrompt({ ...values, deliveryAudit: false, completionPhases: [] });
    expect(none).not.toMatch(/completion phase/i);
  });
});
