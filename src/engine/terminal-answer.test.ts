// The terminal answer's one rule for every kind of work (Kiln Follow Your Run UI AC-STOP-02,
// AC-SESSION-03; technical design, "One Answer for Every Stop"): each answer, and which comes first.
// Where the facts come from is proved in the engine's own tests.

import { describe, expect, it, vi } from "vitest";
import { NOT_SIGNED_IN } from "../account/claude-account.js";
import { ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import { newSessionCommand, signInCommand } from "./terminal-commands.js";
import { agentStanding, terminalAnswer, type TerminalFacts } from "./terminal-answer.js";

const conversation: TerminalFacts["conversation"] = { agentId: "claude_code", standing: "ready", command: "cd ~/work && claude --resume 7f3a" };
const LINE = "Starts a new session that already knows the problem.";
const fresh = (standing: NonNullable<TerminalFacts["fresh"]>["standing"] = "ready"): NonNullable<TerminalFacts["fresh"]> => ({ agentId: "codex", standing, line: LINE, command: () => ({ command: "cd ~/work && codex 'Read stop.md first'" }) });
type Change = { [Fact in keyof TerminalFacts]?: TerminalFacts[Fact] | undefined };
const stopped = (more: Change = {}) => terminalAnswer({ purpose: "finish", button: "Check again", conversation, fresh: fresh(), ...more } as TerminalFacts);

describe("what a person can run in a terminal", () => {
  it("reopens the conversation when there is one", () => {
    expect(stopped()).toEqual({ kind: "reopens", lead: "Or finish it in a terminal, then check again", command: conversation.command });
  });

  it("starts a new session, and says so, with no conversation or when something must be settled first", () => {
    const started = { kind: "starts_new", command: "cd ~/work && codex 'Read stop.md first'", line: LINE };
    expect(stopped({ conversation: undefined })).toMatchObject(started);
    expect(stopped({ settles: true, purpose: "settle" })).toMatchObject({ ...started, lead: "Settle them in a terminal, then check again" });
  });

  it("gives no answer while Kiln has the work, and signs in while it waits for usage", () => {
    expect(stopped({ held: "Pause it first." })).toEqual({ kind: "later", line: "Pause it first." });
    expect(stopped({ held: "Pause it first.", waitsFor: "codex", button: "Resume now" })).toEqual({ kind: "signs_in", lead: "Or use another Codex account: sign in to it in a terminal, then press Resume now", command: signInCommand("codex") });
    expect(stopped({ none: {}, held: "Pause it first.", waitsFor: "codex" })).toEqual({ kind: "none" });
  });

  it("puts the sign-in to another account second at a usage limit, and says when a new session can run", () => {
    const also = { lead: "Or use another Claude Code account: sign in to it in a terminal, then press Resume", command: signInCommand("claude_code") };
    expect(stopped({ limit: "claude_code" })).toMatchObject({ kind: "reopens", command: conversation.command, also });
    expect(stopped({ limit: "claude_code", conversation: undefined })).toMatchObject({ kind: "starts_new", line: `${LINE} Run it after the reset, or after switching accounts.`, also });
    // Where the stop has no Resume, it names what the stop has in its place.
    const lead = (afterLimit: TerminalFacts["afterLimit"]) => (stopped({ limit: "claude_code", conversation: undefined, afterLimit }) as { also: { lead: string } }).also.lead;
    expect((["Send reply & continue", "Start again", "Check again"] as const).map(lead)).toEqual(["press Send reply & continue", "start it again", "press Check again"].map(end => `Or use another Claude Code account: sign in to it in a terminal, then ${end}`));
  });

  it("signs in to a signed-out agent first, naming what shows the command afterwards", () => {
    expect(stopped({ conversation: { ...conversation, standing: "signed_out" } })).toEqual({ kind: "signs_in", lead: "Sign in to Claude Code in a terminal first", command: signInCommand("claude_code"), line: "Claude Code is signed out. Press Check again afterwards, and the command to go on shows here." });
    expect(stopped({ conversation: undefined, fresh: fresh("signed_out"), button: "Resume" })).toMatchObject({ kind: "signs_in", command: signInCommand("codex"), line: expect.stringContaining("Press Refresh on the Accounts card afterwards") });
  });

  it("withholds it with the reason when the agent is refused, or its instructions couldn't be written", () => {
    const refused = { refused: "Codex 0.1 is too old." };
    expect(stopped({ conversation: { ...conversation, standing: refused } })).toEqual({ kind: "withheld", line: refused.refused });
    const command = vi.fn(() => ({ problem: "Kiln couldn’t write this command’s instructions." }));
    expect(stopped({ conversation: undefined, fresh: { ...fresh(refused), command } })).toEqual({ kind: "withheld", line: refused.refused });
    // Nothing is written for a session that can't be offered.
    expect(command).not.toHaveBeenCalled();
    expect(stopped({ conversation: undefined, fresh: { ...fresh(), command } })).toEqual({ kind: "withheld", line: "Kiln couldn’t write this command’s instructions." });
  });

  it("offers finished work its own conversation, never a new session (AC-SESSION-03)", () => {
    expect(stopped({ purpose: "finished", button: undefined })).toMatchObject({ kind: "reopens", lead: "Go back to this conversation in a terminal" });
    expect(stopped({ purpose: "finished", button: undefined, conversation: undefined, gone: "Kiln removes the folder it was built in." })).toEqual({ kind: "none", line: "Kiln removes the folder it was built in." });
  });

  it.each<[Change, string]>([
    [{ purpose: "fix" }, "Fix it in a terminal, then check again"],
    [{ purpose: "run_step" }, "Run it in a terminal, commit what it writes, then reset Kiln for this PRD"],
    [{ purpose: "carry_on", button: "Resume" }, "Or carry it on in a terminal, then resume"],
    [{ purpose: "carry_on", button: "Resume Kiln" }, "Or carry it on in a terminal, then resume"],
    [{ purpose: "carry_on", button: "Continue" }, "Or carry it on in a terminal, then press Continue"],
    [{ purpose: "talk" }, "Or talk it through in a terminal"],
  ])("leads into the command for %o", (more, lead) => expect(stopped(more)).toMatchObject({ lead }));
});

it.each<[Parameters<typeof newSessionCommand>[0], string]>([
  ["claude_code", "cd /work/acme-shop && claude 'Phase 3 stopped. Read /state/3.md first and follow it.'"],
  ["codex", "cd /work/acme-shop && codex 'Phase 3 stopped. Read /state/3.md first and follow it.'"],
  ["cursor", "cd /work/acme-shop && agent --model composer-3 'Phase 3 stopped. Read /state/3.md first and follow it.'"],
  ["antigravity", "cd /work/acme-shop && agy -i 'Phase 3 stopped. Read /state/3.md first and follow it.'"],
])("starts a new session of %s on its opening words (AC-STOP-02)", (agentId, command) => expect(newSessionCommand(agentId, "/work/acme-shop", "composer-3", "Phase 3 stopped. Read /state/3.md first and follow it.")).toBe(command));

describe("whether an agent can be opened in a person's own terminal", () => {
  const agent = (more: Partial<Parameters<typeof agentStanding>[0]> = {}) => agentStanding({ installed: true, remedy: "Install Codex, then check again.", problems: [], ...more });
  it("is ready when nothing is wrong, or when Kiln only couldn't read something", () => {
    expect(agent()).toBe("ready");
    expect(agent({ problems: ["Could not read Codex account. Check codex login in a terminal."] })).toBe("ready");
  });
  it.each([NOT_SIGNED_IN, ANTIGRAVITY_NOT_SIGNED_IN, "Sign in to Codex with codex login."])("is signed out with %s", problem => expect(agent({ problems: [problem, "Too old."] })).toBe("signed_out"));
  it("is signed out when its account says so, and refused with the remedy when it isn't installed or can't be used", () => {
    expect(agent({ signedOut: true })).toBe("signed_out");
    expect(agent({ installed: false, signedOut: true })).toEqual({ refused: "Install Codex, then check again." });
    expect(agent({ problems: ["Could not read usage.", "Codex 0.1 is too old.", "The implement skill is missing."] })).toEqual({ refused: "Codex 0.1 is too old. The implement skill is missing." });
  });
});
