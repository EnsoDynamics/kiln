// What a stop and a session's details say of an Antigravity CLI session, from its saved record
// alone (Kiln Antigravity CLI AC-RUN-03, AC-RUN-05; technical design, "The refusal record" and
// "Take over and hand back"). The stop itself, through the engine, is in
// antigravity-refused-actions.integration.test.ts.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { antigravityConversationExists, antigravityConversationFile } from "../agents/antigravity-conversation.js";
import { providerConversationId } from "../control/projection.js";
import type { AntigravityRunFacts, SessionRecord, SessionRun } from "../state/records.js";
import { refusedActionsOf, sessionIdentity } from "./snapshot.js";
import { antigravityCommand, antigravityResumeCommand } from "./terminal-commands.js";

const facts = (change: Partial<AntigravityRunFacts> = {}): AntigravityRunFacts => ({ refusals: [], followUps: 0, commands: [], processOwner: "owner-1", ...change });
const run = (antigravity?: AntigravityRunFacts): SessionRun => ({ startedAt: "2026-12-17T15:00:00Z", ...(antigravity ? { antigravity } : {}) }) as SessionRun;
const session = (runs: SessionRun[], change: Partial<SessionRecord> = {}): SessionRecord => ({
  sessionId: "kiln-session-1", agentId: "antigravity", model: "Gemini 4 Neon", effort: "high", runs,
  antigravity: { family: "gemini-4-neon", base: "gemini-4-neon", group: "gemini", conversationId: "5f0c2a9e", skills: [] },
  ...change,
}) as unknown as SessionRecord;

const PUSH = { tool: "run_command", action: "git push --force origin main", at: "2026-12-17T15:31:02Z" };
const WRITE = { tool: "write_file", action: "write_file ~/.gitconfig", at: "2026-12-17T15:40:00Z" };
const PULL_REQUEST = { tool: "run_command", action: "gh pr merge 218", at: "2026-12-17T16:02:00Z" };

describe("the refused actions a stop names (AC-RUN-03)", () => {
  it("gathers every run's refusals in the order they happened, as the tool, the action and the time", () => {
    const resumed = session([run(facts({ refusals: [PUSH, WRITE] })), run(), run(facts({ refusals: [{ ...PULL_REQUEST, extra: "not shown" } as never] }))]);
    expect(refusedActionsOf(resumed)).toEqual([PUSH, WRITE, PULL_REQUEST]);
  });

  it("is absent when no run refused anything", () => {
    expect(refusedActionsOf(session([run(facts()), run()]))).toBeUndefined();
    expect(refusedActionsOf(session([]))).toBeUndefined();
  });
});

describe("an Antigravity CLI session's identity (AC-RUN-05)", () => {
  it("names the agent, its conversation, and the model and effort asked for and confirmed", () => {
    const confirmed = { model: "gemini-4-neon", effort: "high", mode: "agent" };
    expect(sessionIdentity(session([run(facts({ confirmed }))]))).toEqual({
      agentId: "antigravity", agent: "Antigravity CLI", providerSessionId: "5f0c2a9e",
      requested: { model: "Gemini 4 Neon", effort: "high" }, effective: { model: "gemini-4-neon", effort: "high" },
    });
  });

  it("carries why the conversation couldn't be opened, and nothing a run didn't record", () => {
    const failed = session([run(facts({ failure: { kind: "conversation", message: "agy: conversation not found" } }))], { antigravity: { family: "gemini-4-neon", base: "gemini-4-neon", group: "gemini", conversationId: "5f0c2a9e", resumeError: "agy: conversation 5f0c2a9e not found", skills: [] } } as never);
    const identity = sessionIdentity(failed);
    expect(identity.resumeError).toBe("agy: conversation 5f0c2a9e not found");
    expect(identity).not.toHaveProperty("effective");
    // `agy`'s own wording for a run that failed isn't put on the stopped page.
    expect(identity).not.toHaveProperty("failure");
  });

  it("carries Kiln's reason for ending a run, which isn't the agent's last message, and no error the provider gave", () => {
    const ended = (subtype: string) => sessionIdentity(session([{ ...run(facts({})), result: { subtype, isError: true, text: "Antigravity CLI exited before answering." } } as SessionRun])).failure;
    expect(ended("antigravity_stop")).toBe("Antigravity CLI exited before answering.");
    expect(ended("error_during_execution")).toBeUndefined();
  });

  it("is the conversation the control API names for the session", () => {
    expect(providerConversationId(session([]))).toBe("5f0c2a9e");
    expect(providerConversationId(session([], { antigravity: { family: "gemini-4-neon", base: "gemini-4-neon", group: "gemini", skills: [] } } as never))).toBeUndefined();
  });
});

describe("the terminal commands for an Antigravity CLI session (\"Take over and hand back\")", () => {
  it("starts a fresh session with agy in the worktree", () => {
    expect(antigravityCommand("/work/acme shop", [], "darwin")).toBe("cd '/work/acme shop' && agy");
    expect(antigravityCommand("C:\\work\\acme", [], "win32")).toBe("cd 'C:\\work\\acme'; agy");
  });

  it("reopens the conversation on the base model with its effort", () => {
    expect(antigravityResumeCommand("/work/acme-shop", session([]), "darwin")).toBe("cd /work/acme-shop && agy --conversation 5f0c2a9e --model gemini-4-neon-high");
    expect(antigravityResumeCommand("/work/acme-shop", session([], { effort: undefined } as never), "darwin")).toBe("cd /work/acme-shop && agy --conversation 5f0c2a9e --model gemini-4-neon");
  });

  it("refuses a session with no conversation to reopen", () => {
    const never = session([], { antigravity: { family: "gemini-4-neon", base: "gemini-4-neon", group: "gemini", skills: [] } } as never);
    expect(() => antigravityResumeCommand("/work/acme-shop", never, "darwin")).toThrow("Antigravity CLI conversation identity is missing.");
  });
});

describe("whether a conversation still exists (AC-RUN-04: its file is never opened)", () => {
  it("looks only for the conversation's file under the person's home", () => {
    const home = mkdtempSync(join(tmpdir(), "kiln-agy-home-"));
    try {
      const env = { HOME: home };
      expect(antigravityConversationFile(env, "5f0c2a9e")).toBe(join(home, ".gemini", "antigravity-cli", "conversations", "5f0c2a9e.db"));
      expect(antigravityConversationExists(env, "5f0c2a9e")).toBe(false);
      mkdirSync(join(home, ".gemini", "antigravity-cli", "conversations"), { recursive: true });
      // Not a database: only the file's presence is read.
      writeFileSync(antigravityConversationFile(env, "5f0c2a9e"), "");
      expect(antigravityConversationExists(env, "5f0c2a9e")).toBe(true);
      expect(antigravityConversationExists(env, "another")).toBe(false);
    } finally { rmSync(home, { recursive: true, force: true }); }
  });
});
