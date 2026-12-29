/**
 * The Pause now state (Kiln Pause Now technical design, "The Pause Now State"): the one projection
 * of a takeover hold that is not delivery recovery. The header, phase plan row, pause panel,
 * paused page, `kiln run`'s lines and `kiln status` all read it, never the hold's internals.
 * No Node imports: the browser view uses it too.
 *
 *   pausingRow({ phase: "pausing", running: [{ tool: "Bash", input: "npm test" }], stopped: false, ... })
 *   // { kind: "command", title: "Pausing — finishing the command it is running.", lines: ["Bash(npm test)"], lid: true }
 */
export interface OperationLabel { tool: string; input?: string }

export interface PauseNowView {
  phase: "pausing" | "paused";
  /** Whose conversation is pausing. Absent from a state saved by an earlier Kiln, which reads as Claude. */
  agent?: "Claude" | "Grok Build" | "Antigravity";
  /** The running header's key for the activity: the leaf a split phase is working on ("2b" for launched "2"), or the audit's key. */
  activityKey: string;
  /** The running header's name for the activity at that time: "phase 2b", "delivery audit loop 2". */
  label: string;
  requestedAt: string;
  /** Present exactly when `phase` is "paused". */
  releasedAt?: string;
  /** The gate recorded the stop or the attempt ended: Cancel is withheld from here on. */
  stopped: boolean;
  /** Top-level operations still running and not backgrounded, oldest first. */
  running: OperationLabel[];
  /** Processes Claude started that the pause is still waiting on. */
  background?: { pid?: number; command?: string }[];
  /** The newest-admitted top-level operation in flight at the press and not backgrounded. */
  lastCommand?: OperationLabel;
  /**
   * An Antigravity session's commands the pause stopped, oldest first: ones the cancelled turn left
   * running in the background, and ones still running when the conversation was released (Kiln
   * Antigravity CLI, "What cancelling interrupts").
   */
  stoppedCommands?: OperationLabel[];
  /** The last thing the agent said before the stop. */
  lastSaid?: string;
  /** Seconds since the last observed activity, from 30 on (AC-TAKE-05). */
  waitingSeconds?: number;
  /** Anything other than ordinary waiting for the attempt or its evidence. */
  obstacle?: { code: string; reason: string };
  cancel: { available: boolean; reason?: string };
  /** An attempt recovered from an earlier Kiln with no gate: the card says the session ended on its own. */
  gateless?: boolean;
  /** A phase paused on its own while another phase is running or can start: the panel says the others carry on in place of the lid line (Kiln Parallel Phases AC-STOP-03). */
  othersCarryOn?: true;
  /** Set while Kiln can't confirm whether the pausing session's process still runs (Kiln Run It Again AC-LIVE-01). */
  unconfirmed?: { since: string; reason: string };
}

/** The line that takes the lid sentence's place while the other phases carry on beside a phase paused on its own. */
export const OTHERS_CARRY_ON = "The other phases carry on. Only the phases that wait for this one are held.";

/** The run's Pause now (Kiln Parallel Phases AC-STOP-02): a row per running phase, and its Cancel until the stop. */
export interface RunPauseView {
  instructionId: string;
  requestedAt: string;
  /** Paused once every phase it acts on has come to rest or is done. */
  phase: "pausing" | "paused";
  rows: RunPauseRow[];
  cancel: { available: boolean; reason?: string };
  /** The live targets of the phases the run held, which its Cancel carries. */
  targets: import("./target.js").LiveTarget[];
}

export interface RunPauseRow {
  /** The phase as the running header names it. */
  activityKey: string;
  kind: "pausing" | "paused" | "at_rest" | "finishing" | "finished" | "on_its_own" | "starts_after";
  text: string;
}

export const LID_SENTENCE = "You can close the lid now: if the computer sleeps first, the pause completes when it wakes, and nothing new starts.";
export const BACKGROUND_NOTE = "Kiln won’t stop it for you; if it’s a server that keeps running, stop it and the pause completes.";
export const ALREADY_PAUSED = "Kiln had already paused. Press Resume once it’s paused to carry on.";

/** `Bash(npm test -- src/refunds)`, or the bare tool name with no input. */
export const operationText = (label: OperationLabel): string => label.input ? `${label.tool}(${label.input})` : label.tool;
/** A Bash command by its input alone, any other tool as `Tool(input)` (the paused card's sentence). */
export const commandText = (label: OperationLabel): string => (label.tool === "Bash" || label.tool === "Shell") && label.input ? label.input : operationText(label);
/** "npm run dev (process 48213)", the command alone with no pid, or "process 48213" alone with no command. */
export const backgroundText = (entry: { pid?: number; command?: string }): string => entry.command && entry.pid ? `${entry.command} (process ${entry.pid})` : entry.command ?? `process ${entry.pid}`;

export interface PausingRow {
  kind: "command" | "before_next" | "stopped" | "background" | "obstacle" | "unconfirmed";
  title: string;
  /** The running commands or background processes, one per line. */
  lines: string[];
  /** Whether the lid sentence follows (never for an obstacle or a background process). */
  lid: boolean;
  /** The background row's closing sentence. */
  note?: string;
  /** Today's waiting line, shown below the row from 30 seconds after the last observed activity. */
  waiting?: string;
}

/** The pause panel's row while pausing (AC-PAUSE-03), in the design's precedence. */
export function pausingRow(view: Pick<PauseNowView, "running" | "background" | "stopped" | "waitingSeconds" | "obstacle" | "agent" | "unconfirmed">): PausingRow {
  const agent = view.agent ?? "Claude";
  const waiting = view.waitingSeconds !== undefined && view.waitingSeconds >= 30 ? { waiting: `Waiting ${view.waitingSeconds} seconds since the last observed activity.` } : {};
  if (view.obstacle) return { kind: "obstacle", title: "Pausing", lines: [], lid: false, ...waiting };
  if (view.unconfirmed) return { kind: "unconfirmed", title: "Pausing — checking whether the session is still running.", lines: [], lid: false, ...waiting };
  if (view.running.length) return { kind: "command", title: "Pausing — finishing the command it is running.", lines: view.running.map(operationText), lid: true, ...waiting };
  if (view.background?.length) return { kind: "background", title: `Pausing — waiting for a process ${agent} started to end:`, lines: view.background.map(backgroundText), lid: false, note: BACKGROUND_NOTE, ...waiting };
  if (view.stopped) return { kind: "stopped", title: `Pausing — ${agent} has stopped; Kiln is checking nothing is still running.`, lines: [], lid: true, ...waiting };
  return { kind: "before_next", title: `Pausing — ${agent} isn't running a command; Kiln stops it before its next one.`, lines: [], lid: true, ...waiting };
}

/**
 * What still holds one phase up while the run's Pause now takes hold, when it is more than the
 * command it is running (Kiln Follow Your Run UI AC-PAUSE-02), in `pausingRow`'s precedence.
 *
 *   pauseWaitsText("Phase 3", { running: [], stopped: true, background: [{ command: "npm run dev", pid: 48213 }], ... })
 *   // "Phase 3 has stopped, and the pause waits for a process Claude started to end: npm run dev (process 48213). Kiln won’t stop it for you; …"
 */
export function pauseWaitsText(phase: string, view: Pick<PauseNowView, "running" | "background" | "stopped" | "obstacle" | "agent">): string | undefined {
  if (view.obstacle) return `${phase} is still pausing. ${view.obstacle.reason}`;
  if (view.running.length || !view.background?.length) return undefined;
  return `${phase} ${view.stopped ? "has stopped, and the pause" : "is still pausing, and"} waits for a process ${view.agent ?? "Claude"} started to end: ${view.background.map(backgroundText).join("; ")}. ${BACKGROUND_NOTE}`;
}

/** The command row's sentence after the command: "Kiln starts no more work after it." then the lid sentence. */
export const COMMAND_FOLLOW = "Kiln starts no more work after it.";

/** `kiln status`'s text while pausing: the row's title, then its lines joined with "; ", or the obstacle's reason. */
export function pausingStatusText(view: PauseNowView): string {
  if (view.obstacle) return `Pausing — ${view.obstacle.reason}`;
  if (view.unconfirmed) return `Pausing — checking whether the session is still running (${view.unconfirmed.reason}).`;
  const row = pausingRow(view);
  return row.lines.length ? `${row.title} ${row.lines.join("; ")}` : row.title;
}

/** The paused card's sentence (AC-PAUSE-05). */
export function pausedSentence(view: Pick<PauseNowView, "lastCommand" | "gateless" | "agent" | "stoppedCommands">): string {
  if (view.gateless) return "The session ended on its own. Nothing is running.";
  const opening = view.lastCommand ? `Kiln stopped after ${commandText(view.lastCommand)} finished.` : `Kiln stopped before ${view.agent ?? "Claude"}'s next command.`;
  return `${opening}${stoppedSentence(view.stoppedCommands)} Nothing is running.`;
}

/**
 * The paused card's sentence for the background commands an Antigravity pause stopped (Kiln
 * Antigravity CLI AC-CTRL-01), with its leading space, or nothing when none was stopped.
 *
 *   stoppedSentence([{ tool: "Bash", input: "npm run dev" }])  // " It also stopped npm run dev, which was running in the background."
 */
export function stoppedSentence(stopped: OperationLabel[] | undefined): string {
  if (!stopped?.length) return "";
  const names = stopped.map(commandText);
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
  return ` It also stopped ${list}, which ${names.length === 1 ? "was" : "were"} running in the background.`;
}
