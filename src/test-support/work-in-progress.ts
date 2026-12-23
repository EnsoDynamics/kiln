// The work in progress of Kiln Follow Your Run UI's mockups (docs/changes/kiln-follow-your-run-ui/
// mockups/): one phase or several at once, each with its session, what its agent last said and is
// doing, and the accounts beside them, for the card and session page tests.

import type { RunFacts } from "../engine/run-view.js";
import type { PhaseInProgressView, Snapshot } from "../engine/snapshot.js";
import type { WorkFacts } from "../engine/work-cards.js";
import type { LiveTarget } from "../live/target.js";
import { building, phase, phases } from "./run-states.js";
import { accountsSample, RUNNING_NOW } from "./sample-snapshots.js";

const ago = (seconds: number) => new Date(RUNNING_NOW - seconds * 1000).toISOString();
export const SAID: Readonly<Record<string, string>> = {
  "3": "The reviewer found one gap. AC-REFUND-04 asks for the refund to leave out the original shipping charge, and the code refunds the full order total. Fixing it.",
  "4": "AC-LABEL-03 says a refused label leaves the return open. No test would notice if it closed the return, so I am adding one against the carrier’s sandbox.",
};
export const targetOf = (key: string): LiveTarget => ({ executionId: "execution", activityId: `activity-${key}`, activityKey: key, sessionId: `session-${key}`, providerSessionId: `session-${key}`, attemptId: `attempt-${key}` });

/** Phases at work: `atWork(["3", "4"])` is two at once, each running a command. */
export function atWork(ids: string[], change: (entry: PhaseInProgressView, snapshot: Snapshot) => void = () => {}): { snapshot: Snapshot; facts: RunFacts } {
  const snapshot = building(phases(2, ids).map(row => ids.includes(row.id) ? phase(row.id, "implementing", { sessionStartedAt: ago(3720), tier: { value: row.id === "3" ? "demanding" : "standard", from: "plan" } as never }) : row), Object.fromEntries(ids.map(id => [id, "running"])));
  const accounts = accountsSample("near_limit");
  Object.assign(accounts.entries[0]!, { shown: "in_use", ...(ids.length > 1 ? { phases: ids.length } : {}) });
  snapshot.accounts = accounts;
  snapshot.home = { address: "http://127.0.0.1:41250/home", name: "Home", needsYou: 0, working: 2, startedHere: true };
  for (const entry of snapshot.inProgress!) {
    const id = entry.phaseId;
    entry.controlToken = `token-${id}`;
    entry.current = {
      phaseId: id, agentId: "claude_code", sessionId: `session-${id}`, startedAt: ago(3720), model: id === "3" ? "Fable 5.2" : "Opus 5.5", effort: id === "3" ? "high" : "medium", tier: { value: id === "3" ? "demanding" : "standard", from: "plan" },
      steps: ["Build", "Deliverable review", "Test hardening", "Test & commit", "Refactor pass", ids.length > 1 ? "Merge back" : "Push"].map((name, at) => ({ name, state: at === 0 ? "finished" : at === 1 ? "current" : "unreached" })), commits: [],
    } as unknown as NonNullable<Snapshot["current"]>;
    entry.liveControl = { target: targetOf(id), label: `Phase ${id}`, observedAt: ago(1), available: true, reason: "", input: { available: true, reason: "", pending: 0 } };
    change(entry, snapshot);
  }
  const atOnce = snapshot.settingsRows.rows.find(row => row.key === "phases_at_once");
  if (atOnce) atOnce.value = ids.length > 1 ? 2 : 1;
  if (ids.length > 1) {
    snapshot.parallelHeader!.addition = { kind: "starts_when_one_finishes", phase: "6" };
    snapshot.pause = { pending: false, active: false, runOffer: { available: true, targets: ids.map(targetOf) } };
  } else {
    const [only] = snapshot.inProgress!;
    Object.assign(snapshot, { current: only!.current, liveControl: only!.liveControl });
    snapshot.feature.currentPhaseId = only!.phaseId;
    delete snapshot.inProgress;
    delete snapshot.parallelHeader;
    snapshot.settings.phasesRun = { choice: "one_at_a_time", atMost: 2 } as never;
  }
  return { snapshot, facts: { work: Object.fromEntries(ids.map(id => [id, factsOf(id)])) } };
}

export function factsOf(id: string, more: Partial<WorkFacts> = {}): WorkFacts {
  return { agentId: "claude_code", stage: "running", activity: {
    lastMessage: { text: SAID[id] ?? `Working on phase ${id}.`, at: ago(64), line: 412 },
    running: { verb: "Run", target: id === "3" ? "npm test -- returns/refund" : "npm test -- returns/labels", since: ago(12) },
    lastActions: [{ verb: "Edit", target: "src/returns/refund.ts", at: ago(34) }, { verb: "Read", target: "src/returns/refund.ts", at: ago(61) }, { verb: "Agent", target: "reviewer re-reads the phase against AC-REFUND-01 to 06", at: ago(125) }],
  }, ...more };
}

/** The two phases at once after Pause now took hold on both, or on `only` one of them. */
export function pausedWork(only?: string): ReturnType<typeof atWork> {
  const held = (id: string) => only === undefined || only === id;
  const work = atWork(["3", "4"], entry => {
    if (!held(entry.phaseId)) return;
    const id = entry.phaseId, target = targetOf(id), stoppedAt = ago(120);
    entry.state = "needs_you";
    entry.headerState = "paused";
    entry.needsYou = { phaseId: id, kind: "done_check", stoppedAt, sessionId: target.sessionId, agent: "Claude Code", model: entry.current!.model, effort: entry.current!.effort, sessionStartedAt: entry.current!.startedAt, steps: entry.current!.steps, checks: [], resumeOffered: true,
      resumeCommand: `cd ~/devel/customer-returns && claude --resume ${target.sessionId}`, freshSessionCommand: "cd ~/devel/customer-returns && claude", freshSessionPrompt: `Continue phase ${id}.`,
      phaseRecovery: { target: { executionId: "execution", phaseKey: id, sessionId: target.sessionId, stoppedAt, live: target }, completion: "incomplete" } } as unknown as NonNullable<Snapshot["needsYou"]>;
    delete entry.current;
    entry.liveControl = { ...entry.liveControl!, available: false, reason: "Paused.", input: { available: false, reason: "Paused.", pending: 0 },
      pauseNow: { phase: "paused", activityKey: id, label: `phase ${id}`, requestedAt: ago(180), releasedAt: stoppedAt, stopped: true, running: [], lastCommand: { tool: "Bash", input: "npm test -- returns/refund" }, lastSaid: SAID[id]!, cancel: { available: false } } };
  });
  Object.assign(work.snapshot.parallelHeader!, { state: only ? { kind: "running", phases: ["3", "4"].filter(id => id !== only), inProgress: 2 } : { kind: "paused", phases: ["3", "4"], inProgress: 2 } });
  if (only) return work;
  work.snapshot.pause = { pending: false, active: false, run: { instructionId: "run-1", requestedAt: ago(180), phase: "paused", rows: [], cancel: { available: false }, targets: [] }, resumeAll: { pauseInstructionId: "run-1" } } as unknown as Snapshot["pause"];
  return work;
}
