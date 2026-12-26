import type { SessionControl } from "../session/claude-session.js";
import type { BillingSummary } from "../billing/inspection.js";
import type { Receipt } from "../control/commands.js";
import type { DoneCheckOutcome } from "./checks.js";
import type { CurrentPhase, LivenessUnconfirmed, RepositoryCommits, ResumeRequest } from "./engine.js";
import type { LaunchesUnderWay } from "./launch-again.js";
import type { PhaseRecoveryTarget } from "./phase-recovery.js";
import type { CatchUpOffer } from "./start-from.js";
import type { WorkRead } from "./stopped-phase.js";
import type { AuditLaunch, AuditWork, AuditWorkRead } from "./stopped-audit.js";
import type { SessionRun } from "../state/records.js";

/** Whose check a stop's recheck is: the person's own Check again, Kiln's, or a Resume's, which leaves the last asker standing. */
export type CheckAsker = "person" | "kept" | "kiln";

/**
 * What the engine holds for one activity in progress (Kiln Parallel Phases, "A lane"): its session,
 * the checks and launch under way for it, and what was last read of its work. A run has one lane
 * for everything that works in the PRD's worktree, and one more for each phase in a workspace of
 * its own. The engine's fields of the same names read and write the lane its code is running in.
 */
export class Lane {
  /** @param key the phase that works in its own workspace, or undefined for the run's one lane. */
  constructor(readonly key?: string) {}

  current: CurrentPhase | undefined;
  /** The live session process's controls, while one runs. */
  control: SessionControl | undefined;
  /** The instruction whose launch this lane is about to make. */
  controlDispatch: Receipt | undefined;
  /** A drive asked for while an instruction was being applied; taken once it settles. */
  kickPending = false;
  /** A scheduler pass asked for during the one under way. */
  passAsked = false;
  /** True while Check again's check runs. */
  checking = false;
  /** Whose check runs here (Kiln Follow Your Run UI AC-WAIVE-01); absent, Kiln's own. */
  checkAsker: CheckAsker | undefined;
  /** The run whose end is being judged, so a stop recorded from it keeps what the session asked (Kiln Follow Your Run UI AC-STOP-01). */
  endedRun: { phaseKey: string; run: SessionRun } | undefined;
  driving: Promise<void> | undefined;
  /** The phase whose check is running, for the line a stop prints. */
  activeCheck: string | undefined;
  /** An interrupted session `kiln run` decided to resume, once its ● line is printed. */
  pendingResume: string | undefined;
  /** Kiln is settling what comes next, before any of it starts, when its stop yields to a pause that is due (Kiln Follow Your Run UI AC-PAUSE-02). */
  decidingNext = false;
  /** An automatic launch or resume that reached another phase's pending billing approval. */
  launchHeldByBilling = false;
  /** Being picked up after a restart: nothing new starts until it runs again, waits again, is stopped or is done. */
  recovering = false;
  /** A Resume, Resume now or end of a wait whose check failed: the loop resumes that session next, with any note. */
  requestedResume: ResumeRequest | undefined;
  /** Carry on or Start again at a stopped phase, or a stopped audit run again: the loop launches a new session next (run restart "Starting a Session at a Stop"; Kiln Run It Again AC-AGAIN-01). */
  requestedLaunch: { phaseKey: string; kind: "carry_on" | "start_again"; note?: string } | { phaseKey: string; kind: "run_again"; launch: AuditLaunch & { work: AuditWork }; note?: string } | undefined;
  /** An interrupted session between its verdict and its resumed process, for the line a stop prints. */
  interruptedKey: string | undefined;
  /** The wait being watched in this run of Kiln: how many readings it has judged, and its reset timer. */
  waitWatch: { phaseKey: string; readings: number; resetTimer?: NodeJS.Timeout } | undefined;
  /** The wait whose end is being checked and resumed, while `checking` holds. */
  endingWait: string | undefined;
  /** The wait is over, but something holds its resume: the journal, or the run. The scheduler takes it up again. */
  resumeDue = false;
  /** The wait whose fallback choice is being worked out. */
  fallbackWaitCheck: string | undefined;
  /** The stopped phase's commits, as last read from Git (Full session output). */
  stoppedCommits: { phaseKey: string; commits: RepositoryCommits[] } | undefined;
  stoppedCommitsReading: Promise<void> | undefined;
  lastCommitRefresh = 0;
  /** A stopped or held phase's work, as last read from Git (run restart "Work"). */
  stoppedWork: { phaseKey: string; read: WorkRead } | undefined;
  /** A stopped audit's work, as last read (Kiln Run It Again, "Work"). */
  stoppedAuditWork: { phaseKey: string; read: AuditWorkRead } | undefined;
  /** What is left of a stopped parallel phase's workspace, read with its work (Kiln Parallel Phases AC-MERGE-03). */
  stoppedWorkspace: { phaseKey: string; gone: string[]; closedOnOrigin?: boolean | undefined } | undefined;
  /** A stopped phase's catch-up offer, read with its work; absent until the first read finishes (run restart "Catching a Branch Up"). */
  stoppedCatchUp: { phaseKey: string; offer: CatchUpOffer | undefined } | undefined;
  /** How the session-starting command being applied treats an untouched branch, and what it moved. */
  catchUpRequest: { mode: "ticked" | "if_qualifies" | "leave"; moved: { repository: string; branch: string; from: string; to: string; commits: number }[] } | undefined;
  /** The catch-up rows and session a launched prompt carried, told once its run reports init or a turn. */
  pendingTell: { sessionId: string; rows: number[]; files: boolean } | undefined;
  /** The billing facts the launch under way was allowed on. */
  billingLaunch: BillingSummary | undefined;
  /** Set while a process run that cleared its phase's stop has not yet returned, so a takeover reconciliation doesn't record the stop again (run restart AC-CARRY-06). */
  launchClearedStop: string | undefined;
  /** The launches being made until the agent has its work, the waits between them included (Kiln Run It Again). */
  launchSeries: LaunchesUnderWay | undefined;
  /** The activity whose launch was called off before it was made, so nothing about its last session is judged. */
  launchCancelled: string | undefined;
  /** The latest completion check, for Mark complete's act after its rerun. */
  lastDoneCheck: { key: string; outcome: DoneCheckOutcome } | undefined;
  phaseCheckError: { target: PhaseRecoveryTarget; reason: string; attemptedAt: string } | undefined;
  /** Read-only inspection ownership spans asynchronous resume preflight before current exists. */
  inspectionResumingSession: string | undefined;
  /** The hold whose carry-on found the phase already complete: its advance is offered on the carry-on ownership check (AC-CARRY-06). */
  heldAdvance: string | undefined;
  /** A left-over session process being stopped, which a stop waits for so none is left behind. */
  orphanStop: Promise<void> | undefined;
  /** A session a killed Kiln left running, which this one only observes. */
  recoveredLive = false;
  recoveredTimer: NodeJS.Timeout | undefined;
  /** The run whose process is being looked at now. */
  lookingAt: SessionRun | undefined;
  /** The reading of this lane's takeover hold under way. */
  takeoverReading: Promise<void> | undefined;
  /** A Resume or carry-on from this lane's hold is starting its session. */
  returningTakeover = false;
  /** The background-process lookup's last result, keyed by the hold it was read for; derived each second, never saved. */
  pauseNowProcesses: { operationId: string; entries: { pid: number; command?: string }[] } | undefined;
  /** The last thing the agent said before a Pause now stop, read once per hold from its saved events. */
  pauseNowSaid: { operationId: string; text: string | undefined } | undefined;

  /** Whether this lane is starting a session: a launch under way, or the wait before it is made again, but not while Kiln waits for what the last one left running. */
  get starting(): boolean { return this.launchSeries !== undefined && !this.launchSeries.held && this.launchSeries.leftover === undefined; }

  /**
   * Whether this lane is shown as working (Kiln Run It Again, "One predicate"): a session is being
   * started, or its process was found running the last time Kiln looked. A process Kiln can't check,
   * or has found gone, still holds the lane (`current.processRunning`) until its runner returns.
   */
  get working(): boolean { return this.starting || processConfirmed(this.current); }

  /** Kiln can't tell whether this lane's process still runs: since when, why, and when it last knew. */
  get unconfirmed(): LivenessUnconfirmed | undefined {
    const { current } = this;
    return this.starting || !current?.processRunning || current.goneAt !== undefined ? undefined : current.livenessUnconfirmed;
  }

  /** Whether a phase's own controls wait on it: something is running, starting or being checked here. */
  get busy(): boolean { return this.checking || this.driving !== undefined; }

  /** Whether a check runs here, or a press is starting a session: `checking` lasts from the press until the session runs or the result is recorded. */
  get startsSession(): boolean { return this.checking || this.returningTakeover || this.controlDispatch !== undefined || this.requestedResume !== undefined || this.requestedLaunch !== undefined; }
}

/** Whether an activity's process was running the last time Kiln looked at it. */
export function processConfirmed(current: CurrentPhase | undefined): boolean {
  return current?.processRunning === true && current.goneAt === undefined && current.livenessUnconfirmed === undefined;
}
