// What Pause now waits for in an Antigravity CLI session, and when it cancels the turn (Kiln
// Antigravity CLI technical design, "Pause now"). The session's actions are tracked by their
// announcement and status in the stream; a subagent's commands never reach the stream, so they
// are read from the program's direct child processes. No Node imports: this is the rule alone,
// and the session driver supplies the stream, the process scan and the gate.

/** A direct child of the program, as the process scan sees it. */
export interface ChildProcess { pid: number; startTime: string; /** `ps`'s `stat` column. */ stat: string }

/** How a pause treats an announced action. */
export type ActionKind = "command" | "daemon" | "timer" | "check" | "other";

export interface TrackedAction {
  /** The gate operation's key: the call ID, with `#2`, `#3` for a call ID announced again. */
  key: string;
  callId: string;
  kind: ActionKind;
  announcedAt: string;
  settled: boolean;
  /** Announced after the stop was recorded: it never started. */
  afterStop?: true;
  /** Announced while held and moved the session on: never claims a process unless the hold is withdrawn. */
  triggeredCancel?: true;
  /** The command process this announcement claimed. */
  process?: { pid: number; startTime: string };
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Whether an announced action only checks on work under way, so announcing it never cancels the
 * turn ("Actions that only check"). Read from the action's name and input: its kind and title
 * don't tell them apart.
 *
 *   onlyChecks("manage_task", { Action: "status" })                         // true
 *   onlyChecks("manage_task", { Action: "kill" })                           // false
 *   onlyChecks("read_file", { Path: "/w/.system_generated/tasks/3.log" })   // true
 *   onlyChecks("run_command", { CommandLine: "npm test" })                  // false
 */
export function onlyChecks(name: string, rawInput: unknown): boolean {
  const input = record(rawInput);
  if (name === "manage_task") return input.Action === "list" || input.Action === "status";
  if (name === "manage_subagents") return input.Action === "list";
  if (name === "schedule" || name === "update_steps") return true;
  if (name === "read_file") {
    const path = typeof input.Path === "string" ? input.Path : "";
    return /(?:^|[\\/])\.system_generated(?:[\\/]|$)/.test(path) || /subagent/i.test(path) && /transcript/i.test(path);
  }
  return false;
}

/**
 * How a pause treats an announced action: a daemon never finishes and a `schedule` timer only
 * fires, so neither is waited for; an action that only checks is waited for and never cancels.
 *
 *   actionKind("run_command", { CommandLine: "npm run dev", IsDaemon: true })  // "daemon"
 *   actionKind("schedule", { DurationSeconds: 45, Prompt: "check" })          // "timer"
 */
export function actionKind(name: string, rawInput: unknown): ActionKind {
  if (name === "run_command") return record(rawInput).IsDaemon === true ? "daemon" : "command";
  if (name === "schedule") return "timer";
  return onlyChecks(name, rawInput) ? "check" : "other";
}

/**
 * Whether a direct child of the program is a command: it leads its own session on a terminal,
 * which is `s` and `+` in `ps`'s `stat` column on macOS. The program's helpers lead no group, and
 * the person's own Antigravity hooks lead a group but never a session.
 *
 *   isCommandProcess("Ss+")  // true
 *   isCommandProcess("S+")   // false
 *   isCommandProcess("Ss")   // false
 */
export function isCommandProcess(stat: string): boolean {
  return stat.includes("s") && stat.includes("+");
}

/**
 * The program's direct children from `ps -axo pid=,ppid=,stat=,lstart=`: one scan gives each
 * child's state and start time, so a command is told apart without a second call.
 *
 *   parseChildren("  812   640 Ss+  Sat Oct 17 18:48:00 2026\n  640     1 S    Sat Oct 17 18:40:11 2026\n", 640, "Sat Oct 17 18:40:11 2026")
 *   // [{ pid: 812, stat: "Ss+", startTime: "Sat Oct 17 18:48:00 2026" }]
 */
export function parseChildren(stdout: string, parent: number, startedAt: string | undefined): ChildProcess[] | undefined {
  // Only a scan identifying this attempt's parent can establish cleanup ownership.
  let parentMatches = false;
  const children: ChildProcess[] = [];
  for (const line of stdout.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S.*?)\s*$/.exec(line);
    if (match && Number(match[1]) === parent && match[4] === startedAt) parentMatches = true;
    if (match && Number(match[2]) === parent) children.push({ pid: Number(match[1]), stat: match[3]!, startTime: match[4]! });
  }
  return parentMatches ? children : undefined;
}

/**
 * The actions and command processes of one attempt, and what a pending Pause now waits for.
 *
 *   const ledger = new PauseLedger();
 *   ledger.announce("call_1", "run_command", { CommandLine: "npm test" }, at);
 *   ledger.hold();                 // waits for call_1
 *   ledger.settle("call_1");
 *   ledger.verdict()               // "cancel": nothing it waits for is still running
 */
export class PauseLedger {
  readonly actions: TrackedAction[] = [];
  /** Every direct child classified as a command, by PID and start time, with the action that claimed it. */
  private commands = new Map<string, { pid: number; startTime: string; claimedBy?: string; alive: boolean }>();
  /** Commands already classified, so each is classified once. */
  private seen = new Set<string>();
  private waitedActions: Set<string> | undefined;
  private waitedProcesses = new Set<string>();
  /** A subagent's command started after the hold. */
  private newSubagentCommand = false;
  /** An action that does more than check was announced after the hold. */
  private movedOn = false;
  private stopRecorded = false;

  get held(): boolean { return this.waitedActions !== undefined; }

  /** An announcement is its own action: a call ID announced again gets the next key. */
  announce(callId: string, name: string, rawInput: unknown, at: string): TrackedAction {
    const earlier = this.actions.filter(action => action.callId === callId).length;
    const kind = actionKind(name, rawInput);
    const triggered = this.held && kind !== "check" && kind !== "timer";
    const action: TrackedAction = { key: earlier === 0 ? callId : `${callId}#${earlier + 1}`, callId, kind, announcedAt: at, settled: false, ...(this.stopRecorded ? { afterStop: true as const } : {}), ...(triggered ? { triggeredCancel: true as const } : {}) };
    this.actions.push(action);
    // Announced after the hold: never added to what the pause waits for, and more than a check means the agent has moved on.
    if (triggered) this.movedOn = true;
    return action;
  }

  /** An update settles the latest still-unsettled announcement with its call ID. */
  settle(callId: string): TrackedAction | undefined {
    const action = this.actions.findLast(one => one.callId === callId && !one.settled);
    if (action) action.settled = true;
    return action;
  }

  /**
   * One scan of the program's direct children. Each new one is classified once; a new command is
   * claimed by the oldest announced command with no process yet, and one nobody claims is a
   * subagent's. Returns the actions that claimed a process in this scan.
   */
  processes(children: ChildProcess[]): TrackedAction[] {
    const alive = new Set(children.map(child => `${child.pid}:${child.startTime}`));
    for (const [id, command] of this.commands) command.alive = alive.has(id);
    const claimed: TrackedAction[] = [];
    for (const child of children) {
      const id = `${child.pid}:${child.startTime}`;
      if (this.seen.has(id)) continue;
      // Not yet leading its own session on a terminal: a command that has just started looks like
      // this until it does, so it is looked at again in the next scan rather than set aside.
      if (!isCommandProcess(child.stat)) continue;
      this.seen.add(id);
      const claimant = this.actions.find(action => (action.kind === "command" || action.kind === "daemon") && !action.process && !action.settled && !action.afterStop && !action.triggeredCancel);
      this.commands.set(id, { pid: child.pid, startTime: child.startTime, alive: true, ...(claimant ? { claimedBy: claimant.key } : {}) });
      if (claimant) { claimant.process = { pid: child.pid, startTime: child.startTime }; claimed.push(claimant); }
      else if (this.held) this.newSubagentCommand = true;
    }
    return claimed;
  }

  /**
   * The hold: notes what the pause waits for. Every action announced and not completed, except a
   * timer or a daemon, and every subagent command then running. Nothing announced or started
   * later is added.
   */
  hold(): void {
    if (this.held) return;
    this.waitedActions = new Set(this.actions.filter(action => !action.settled && action.kind !== "timer" && action.kind !== "daemon").map(action => action.key));
    this.waitedProcesses = new Set([...this.commands].filter(([, command]) => command.alive && !command.claimedBy).map(([id]) => id));
    this.newSubagentCommand = false; this.movedOn = false;
  }

  /** The hold was withdrawn: nothing is waited for, and later announcements are ordinary again. */
  release(): void {
    this.waitedActions = undefined; this.waitedProcesses = new Set();
    this.newSubagentCommand = false; this.movedOn = false;
    for (const action of this.actions) delete action.triggeredCancel;
  }

  /** The gate keys of the actions noted at the hold: what can still finish after the press. */
  waitedKeys(): string[] { return [...(this.waitedActions ?? [])]; }

  private sessionActionsWaited(): boolean {
    return this.actions.some(action => this.waitedActions!.has(action.key) && !action.settled);
  }

  /**
   * Whether to cancel the turn now ("Pause now", step 3): nothing it waits for is still running;
   * the session announced an action that does more than check; or a subagent started a new
   * command and none of the session's own actions is still among those waited for.
   */
  verdict(): "cancel" | "wait" {
    if (!this.held) return "wait";
    if (this.movedOn) return "cancel";
    const actions = this.sessionActionsWaited();
    if (this.newSubagentCommand && !actions) return "cancel";
    const processes = [...this.waitedProcesses].some(id => this.commands.get(id)?.alive);
    return actions || processes ? "wait" : "cancel";
  }

  /** The stop was recorded: an action announced from here on never started. */
  stop(): void { this.stopRecorded = true; }
}
