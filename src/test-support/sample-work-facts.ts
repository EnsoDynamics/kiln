// What the engine would know of the work in a sample snapshot (`RunFacts.work`), read back from what
// the sample's stop, wait or review says of its session, so a card drawn from one has its agent's last
// message and its terminal command as a real run's does.

import type { RunFacts } from "../engine/run-view.js";
import type { PhaseInProgressView, Snapshot } from "../engine/snapshot.js";
import { newSessionCommand } from "../engine/terminal-commands.js";
import { terminalAnswer, type TerminalAnswer, type TerminalButton, type TerminalPurpose } from "../engine/terminal-answer.js";
import { STOPPING, WAIT_BUTTONS } from "../engine/terminal-view.js";
import type { WorkFacts } from "../engine/work-cards.js";
import type { AgentId } from "../state/records.js";

type Stop = Partial<Pick<NonNullable<Snapshot["needsYou"]>, "agentId" | "resumeCommand" | "freshSessionCommand" | "terminalSpendingReason" | "limit">>;

/** The new session's own line, as a stop whose conversation can't be reopened words it. */
export const TOLD_LINE = "Starts a new session that is told where the work stands, because its conversation can’t be reopened.";
/** Where a sample's new session reads what it is told. */
export const instructionsFile = (key: string) => `/home/person/.kiln/state/customer-returns/terminal-sessions/${key}.md`;

/**
 * The terminal answer of a sample stop, by today's one rule: its conversation when the sample gives a
 * command that reopens it, else a new session, unless the sample says billing withholds one.
 *
 *   sampleTerminal("2b", needsYou)  // { kind: "reopens", lead: "Or finish it in a terminal, then check again", command: "cd ~/… && claude --resume 7c1e…" }
 */
export function sampleTerminal(key: string, stop: Stop, purpose: TerminalPurpose = "finish", button: TerminalButton = "Check again"): TerminalAnswer {
  const agentId: AgentId = stop.agentId ?? "claude_code";
  if (stop.terminalSpendingReason && !stop.resumeCommand) return { kind: "withheld", line: stop.terminalSpendingReason };
  const command = newSessionCommand(agentId, "/home/person/devel/acme-shop-kiln/customer-returns", "composer-2.5", `The work on ${key} stopped before it was done. Read ${instructionsFile(key)} first and follow it.`, "darwin");
  return terminalAnswer({ purpose, button, ...(stop.limit ? { limit: agentId } : {}),
    ...(stop.resumeCommand ? { conversation: { agentId, standing: "ready", command: stop.resumeCommand } } : {}),
    fresh: { agentId, standing: "ready", line: TOLD_LINE, command: () => ({ command }) } });
}

/** `facts` with what a sample's own stops and waits say of their work, where it gives nothing for them itself. */
export function withSampleWork(snapshot: Snapshot, facts: RunFacts = {}): RunFacts {
  const work: Record<string, WorkFacts> = {};
  const all: Pick<PhaseInProgressView, "needsYou" | "waiting" | "liveControl" | "resumeHeldBy">[] = [snapshot, ...(snapshot.inProgress ?? [])];
  for (const { needsYou: stop, waiting, liveControl, resumeHeldBy } of all) {
    if (stop) {
      const pausing = liveControl?.pauseNow?.phase === "pausing", paused = !!liveControl?.pauseNow;
      work[stop.phaseId] = { stage: "checking", ...(stop.agentId ? { agentId: stop.agentId } : stop.sessionId ? { agentId: "claude_code" as const } : {}),
        ...(stop.finalMessage === undefined || paused ? {} : { activity: { lastActions: [], lastMessage: { text: stop.finalMessage, at: stop.sessionEndedAt ?? stop.stoppedAt, line: stop.outputLineCount ?? 1 } } }),
        ...(pausing ? { terminal: terminalAnswer({ purpose: "carry_on", held: STOPPING }) } : stop.kind === "loop_limit" || stop.bookkeeping ? { terminal: { kind: "none" as const } } : { terminal: sampleTerminal(stop.phaseId, stop, paused ? "carry_on" : stop.preflight ? "settle" : "finish", paused ? "Resume" : "Check again") }) };
    }
    if (waiting) {
      const agentId = waiting.agentId ?? "claude_code";
      work[waiting.phaseId] = { stage: "checking", agentId, terminal: terminalAnswer({ purpose: "finish", waitsFor: agentId, button: WAIT_BUTTONS[snapshot.restartReview ? "restart" : resumeHeldBy?.reason ?? (snapshot.pause.active ? "pause" : "itself")] }) };
    }
  }
  for (const { activityKey: key, action } of snapshot.restartReview?.phases ?? []) if (action === "resume") {
    work[key] = { stage: "preparing", agentId: "claude_code", terminal: sampleTerminal(key, { resumeCommand: "cd /home/person/devel/acme-shop-kiln/customer-returns && claude --resume 7c1e52d0-8f4b-4a7e-9d61-2b8a90c1f3e4" }, "carry_on", "Resume Kiln") };
  }
  return { ...facts, work: Object.fromEntries([...new Set([...Object.keys(work), ...Object.keys(facts.work ?? {})])].map(key => [key, { ...work[key], ...facts.work?.[key] } as WorkFacts])) };
}
