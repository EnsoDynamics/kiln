// What a person can run in a terminal to go on from a stop, a pause, a wait or a review, or why
// there is nothing to run yet (Kiln Follow Your Run UI AC-STOP-02, AC-SESSION-03; technical design,
// "One Answer for Every Stop"). One rule for every kind of work: `terminal-view.ts` reads the facts
// from the engine, and the page and `kiln status` show what this says. Pure: no clock, no files.

import { NOT_SIGNED_IN } from "../account/claude-account.js";
import { ANTIGRAVITY_NOT_SIGNED_IN } from "../agents/antigravity-models.js";
import { AGENT_NAMES } from "../state/agent-ids.js";
import type { AgentId } from "../state/records.js";
import { signInCommand } from "./terminal-commands.js";

/** Whether an agent can be opened in a terminal now, or why not. */
export type AgentStanding = "ready" | "signed_out" | { refused: string };

/** The second command below a usage-limit stop's own: another account of the same agent. */
export interface AnotherAccount { lead: string; command: string }

export type TerminalAnswer =
  | { kind: "reopens"; lead: string; command: string; also?: AnotherAccount }
  | { kind: "starts_new"; lead: string; command: string; line: string; also?: AnotherAccount }
  | { kind: "signs_in"; lead: string; command: string; line?: string }
  | { kind: "later"; line: string }
  | { kind: "withheld"; line: string }
  | { kind: "none"; line?: string };

/** What the person does in the terminal, which words the line above the command. */
export type TerminalPurpose = "finish" | "fix" | "settle" | "run_step" | "carry_on" | "talk" | "talk_first" | "finished";

/** The button that goes on once the terminal's work is done; without one, the page has nothing to press. */
export type TerminalButton = "Check again" | "Resume" | "Resume Kiln" | "Resume now" | "Continue" | "Send reply & continue" | "Start again";

export interface TerminalFacts {
  purpose: TerminalPurpose;
  button?: TerminalButton;
  /** Nothing is left for a session to do here; the words that say so, when the page needs any. */
  none?: { line?: string };
  /** The work waits for this agent's usage to reset. */
  waitsFor?: AgentId;
  /** When it goes on once another account is signed in, where the person has nothing to press for it. */
  goesOn?: string;
  /** Kiln runs a session on the work, or will go on with it by itself: when its command will show. */
  held?: string;
  /** The conversation today's reopen check allows. */
  conversation?: { agentId: AgentId; standing: AgentStanding; command: string };
  /** A new session: how its command's line reads. `command` writes the session's instructions, so it is asked for only when it will be shown. */
  fresh?: { agentId: AgentId; standing: AgentStanding; line: string; command: () => { command: string } | { problem: string } };
  /** Whatever conversation there is, the terminal starts a new session: something must be settled first. */
  settles?: true;
  /** Finished work whose conversation can't be reopened: why. */
  gone?: string;
  /** The agent whose usage limit stopped the work, and whether it is still thought to be used up. */
  limit?: AgentId;
  /** What goes on from a usage limit once another account is signed in, where the stop's button only checks: Resume, unless the stop has none. */
  afterLimit?: TerminalButton;
}

const LEADS: Record<TerminalPurpose, (button: TerminalButton | undefined) => string> = {
  finish: button => `Or finish it in a terminal, then ${pressed(button)}`,
  fix: button => `Fix it in a terminal, then ${pressed(button)}`,
  settle: button => `Settle them in a terminal, then ${pressed(button)}`,
  run_step: () => "Run it in a terminal, commit what it writes, then reset Kiln for this PRD",
  carry_on: button => `Or carry it on in a terminal, then ${pressed(button)}`,
  talk: () => "Or talk it through in a terminal",
  talk_first: () => "Or talk it through in a terminal first",
  finished: () => "Go back to this conversation in a terminal",
};
/** A button as the end of a sentence says it: "then check again", "then resume". */
const pressed = (button: TerminalButton | undefined): string => button === undefined || button === "Check again" ? "check again" : button === "Continue" || button === "Send reply & continue" ? `press ${button}` : "resume";

/** The command that signs in to another account of an agent whose usage ran out. */
export function anotherAccount(agentId: AgentId, button: TerminalButton | undefined, goesOn?: string): AnotherAccount {
  return { lead: `Or use another ${AGENT_NAMES[agentId]} account: sign in to it in a terminal, ${goesOn ? `and ${goesOn}` : `then ${button === "Start again" ? "start it again" : `press ${button ?? "Resume"}`}`}`, command: signInCommand(agentId) };
}

/** Signing in to an agent before its command can run, and what to press once that is done. */
function signsIn(agentId: AgentId, button: TerminalButton | undefined): TerminalAnswer {
  return { kind: "signs_in", lead: `Sign in to ${AGENT_NAMES[agentId]} in a terminal first`, command: signInCommand(agentId),
    line: `${AGENT_NAMES[agentId]} is signed out. ${button === "Check again" ? "Press Check again afterwards" : "Press Refresh on the Accounts card afterwards"}, and the command to go on shows here.` };
}

/**
 * The first of the design's answers that applies.
 *
 *   terminalAnswer({ purpose: "finish", button: "Check again", conversation: { agentId: "claude_code", standing: "ready", command: "cd ~/work && claude --resume 7f3a" } })
 *   // { kind: "reopens", lead: "Or finish it in a terminal, then check again", command: "cd ~/work && claude --resume 7f3a" }
 */
export function terminalAnswer(facts: TerminalFacts): TerminalAnswer {
  const { purpose, button, conversation, fresh } = facts;
  if (facts.none) return { kind: "none", ...facts.none };
  if (facts.waitsFor) return { kind: "signs_in", ...anotherAccount(facts.waitsFor, button, facts.goesOn) };
  if (facts.held !== undefined) return { kind: "later", line: facts.held };
  const opens = !facts.settles && conversation ? conversation : purpose === "finished" ? undefined : fresh;
  if (!opens) return { kind: "none", line: facts.gone ?? "This conversation can’t be reopened." };
  if (opens.standing === "signed_out") return signsIn(opens.agentId, button);
  if (opens.standing !== "ready") return { kind: "withheld", line: opens.standing.refused };
  const lead = LEADS[purpose](button);
  const also = facts.limit ? { also: anotherAccount(facts.limit, button === "Check again" ? facts.afterLimit : button) } : {};
  if (opens === conversation) return { kind: "reopens", lead, command: conversation.command, ...also };
  const made = fresh!.command();
  if ("problem" in made) return { kind: "withheld", line: made.problem };
  return { kind: "starts_new", lead, command: made.command, line: `${fresh!.line}${facts.limit ? " Run it after the reset, or after switching accounts." : ""}`, ...also };
}

/** Readiness problems that say only that Kiln couldn't read something, not that anything is wrong. */
const UNREAD = /^(?:could not|kiln couldn.t|codex metadata failed|cursor sign-in failed|claude code account is unavailable)|couldn.t be read/i;
/** Readiness problems that say nobody is signed in to the agent. */
const SIGNED_OUT = (problem: string) => problem === NOT_SIGNED_IN || problem === ANTIGRAVITY_NOT_SIGNED_IN || /^sign in to (?:codex|cursor)/i.test(problem);
/** What only Kiln's own sessions need, never one a person opens. */
const KILN_ONLY = /native terminal and tmux/;

/**
 * Whether an agent can be opened in a person's own terminal, from what its readers last found. A
 * reading that merely failed is no reason: the agent itself says what is wrong when it opens.
 *
 *   agentStanding({ installed: true, problems: ["Not signed in to Claude Code. Run `claude auth login`."] })  // "signed_out"
 *   agentStanding({ installed: true, problems: ["Could not read Codex account. Check codex login in a terminal."] })  // "ready"
 */
export function agentStanding(agent: { installed: boolean; remedy: string; signedOut?: boolean; problems: readonly string[] }): AgentStanding {
  if (!agent.installed) return { refused: agent.remedy };
  if (agent.signedOut || agent.problems.some(SIGNED_OUT)) return "signed_out";
  const refused = agent.problems.filter(problem => !UNREAD.test(problem) && !KILN_ONLY.test(problem));
  return refused.length ? { refused: refused.join(" ") } : "ready";
}
