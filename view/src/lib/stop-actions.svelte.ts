// What the buttons of stopped work do, on its card and wherever else they stand (Kiln Follow Your Run
// UI AC-STOP-01, AC-WAIVE-01). A stop that names the conversation it would hand back is answered about
// that conversation alone; any other is answered as the run's one stop. What was typed and what Kiln
// answered live on the stop's page (`RecoveryPages`), so an answer about a stop that has moved on is
// dropped.

import { sameRecoveryTarget } from "../../../src/engine/phase-recovery.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { ItemChange, MarkCompleteOffer } from "../../../src/engine/waivers.js";
import { activityAgent, billingHolds } from "./agents.js";
import { carryOn, checkAgain, markComplete, reopenCheckAgain, resume, resumePhase, startAgain, verifyPhase, type CommandAnswer, type PageConfig } from "./api.js";
import type { Connection } from "./connection.svelte.js";
import type { PhaseRecoveryPage } from "./phase-recovery-page.js";

type NeedsYou = NonNullable<Snapshot["needsYou"]>;
type Press = NonNullable<PhaseRecoveryPage["pending"]>;

export class StopActions {
  readonly #config: PageConfig;
  readonly #connection: Connection | undefined;
  readonly #read: () => { snapshot: Snapshot; page: PhaseRecoveryPage; connected: boolean };
  /** Bringing the branch up to date first, for every press that starts or resumes the phase (run restart AC-CURRENT-01). */
  catchUp = $state(true);
  /** The stopped audit's own card is starting it again, which holds every other press on the card (Kiln Run It Again AC-PAGE-02). */
  auditStarting = $state(false);

  /**
   *   const actions = new StopActions(config, connection, () => ({ snapshot, page, connected }));
   *   actions.resume()  // sends what is typed, or nothing
   */
  constructor(config: PageConfig, connection: Connection | undefined, read: () => { snapshot: Snapshot; page: PhaseRecoveryPage; connected: boolean }) {
    this.#config = config; this.#connection = connection; this.#read = read;
  }

  get stop(): NeedsYou { return this.#read().snapshot.needsYou!; }
  get pending(): Press | undefined { return this.#read().page.pending; }
  /** Kiln hasn't let go of the conversation yet; a pause that has taken hold stays paused through later observations (Kiln Pause Now, "When Paused begins"). */
  get stillHeld(): boolean {
    const live = this.#read().snapshot.liveControl;
    return live?.takeover?.state === "pending" && live.pauseNow?.phase !== "paused";
  }
  /** A held conversation that can't be reopened, which a new session carries on from (run restart AC-CARRY-06). */
  get heldCarryOn(): boolean { return !!this.#read().snapshot.liveControl && !!this.stop.carryOn; }
  get offersCatchUp(): boolean { return !!this.stop.catchUp && !this.#read().snapshot.liveControl; }

  /** A press is under way, or none can be sent. */
  get busy(): boolean {
    const { snapshot, page, connected } = this.#read();
    return !connected || this.auditStarting || !!page.pending || !!this.stop.checking || this.stillHeld && !this.heldCarryOn || !!snapshot.liveControl?.reviewRequired?.length;
  }
  get resumeBlocked(): boolean {
    const { snapshot } = this.#read();
    return this.busy || !!snapshot.exit?.holds || billingHolds(snapshot, activityAgent(snapshot, this.stop.phaseId).agentId, this.stop.phaseId);
  }
  /** Check again at a preflight's stop starts a session, which an exit holds back. */
  get checkBlocked(): boolean { return this.busy || !!this.stop.preflight && !!this.#read().snapshot.exit?.holds; }
  /** A held conversation's review and pause don't keep a new session from carrying on from it. */
  get carryBlocked(): boolean { const { page, connected } = this.#read(); return this.heldCarryOn ? !connected || !!page.pending : this.busy; }
  /** The offer to go on without a fix: the one pressed stays on show while its checks run. */
  get offer(): Extract<MarkCompleteOffer, { offered: true }> | undefined {
    const { page } = this.#read();
    return this.stop.markComplete?.offered ? this.stop.markComplete : page.pending === "mark" ? page.markOffer : undefined;
  }

  /** One press: its answer is told on the page only while the same stop stands. */
  async #press(action: Press, send: () => Promise<CommandAnswer>, then: (answer: CommandAnswer & { ok: true }, page: PhaseRecoveryPage) => void = () => {}): Promise<void> {
    const { page } = this.#read();
    const { phaseId, stoppedAt, phaseRecovery } = this.stop;
    page.pending = action; page.feedbackFrom = action; delete page.feedback;
    const answer = await send();
    delete page.pending;
    const now = this.#read().snapshot.needsYou;
    if (phaseRecovery ? !sameRecoveryTarget(now?.phaseRecovery?.target, phaseRecovery.target) : now?.phaseId !== phaseId || now.stoppedAt !== stoppedAt) return;
    if (!answer.ok) { page.feedback = answer.reason; page.unsent = !!page.draft; return; }
    then(answer, page);
  }

  readonly #settled = (answer: CommandAnswer & { ok: true }, page: PhaseRecoveryPage) => {
    if (answer.outcome === "already_complete") { page.choice = true; page.unsent = !!page.draft; }
    else if (answer.outcome === "still_stopped") page.choice = false;
    else if (answer.outcome === "resume_requested") page.feedback = "Resume requested. Kiln is checking launch readiness; reply delivery is not yet confirmed.";
  };

  resume = async (): Promise<void> => {
    if (this.resumeBlocked) return;
    const { draft } = this.#read().page;
    const target = this.stop.phaseRecovery?.target;
    const upToDate = this.offersCatchUp && this.catchUp;
    if (target) return this.#press(draft.trim() ? "reply" : "resume", () => resumePhase(this.#config, target, draft.trim() ? draft : undefined, upToDate), this.#settled);
    if (this.#connection) this.#connection.notice = undefined;
    await this.#press(draft.trim() ? "reply" : "resume", async () => {
      const answer = await resume(this.#config, draft, upToDate);
      if (answer.ok && answer.noteSkipped && this.#connection) this.#connection.notice = "Your reply was not sent: the work was already complete, so Kiln continued the plan.";
      return answer;
    });
  };

  check = async (): Promise<void> => {
    if (this.checkBlocked) return;
    const { page } = this.#read();
    delete page.markChanges; delete page.markError;
    const target = this.stop.phaseRecovery?.target;
    await this.#press("verify", () => target ? verifyPhase(this.#config, target, "verify") : checkAgain(this.#config), this.#settled);
  };

  /** Resume found the work complete: on to the next step, leaving any reply unsent. */
  advance = async (): Promise<void> => {
    const target = this.stop.phaseRecovery?.target;
    if (this.busy || !target) return;
    await this.#press("advance", () => verifyPhase(this.#config, target, "advance"), this.#settled);
  };

  /** Going on without a fix, on the check it was offered on (AC-WAIVE-02). */
  goOn = async (): Promise<void> => {
    const { offer } = this;
    const { snapshot, page } = this.#read();
    if (this.busy || !offer) return;
    const live = this.stop.phaseRecovery?.target.live;
    page.markOffer = offer; delete page.markChanges; delete page.markError;
    await this.#press("mark", () => markComplete(this.#config, { checkRunId: offer.checkRunId, ...(live ? { target: live } : {}), ...(live && snapshot.unsentReplies?.length ? { withoutSendingReply: true as const } : {}) }), (answer, told) => {
      if (answer.outcome === "check_results_changed") told.markChanges = (answer.changes as ItemChange[] | undefined) ?? [];
      else if (answer.outcome === "check_unavailable") told.markError = String(answer.reason ?? "Kiln couldn’t finish checking. Nothing was marked done.");
    });
    delete page.markOffer;
  };

  /** A reply to a new session, when the conversation can't be reopened (run restart AC-CARRY-01, AC-CARRY-06). */
  carry = async (): Promise<void> => {
    if (this.carryBlocked) return;
    const { draft } = this.#read().page;
    const target = this.stop.phaseRecovery?.target;
    await this.#press("carry", () => carryOn(this.#config, { ...(draft.trim() ? { note: draft } : {}), ...(target ? { target: target.live ?? target } : {}), ...(this.heldCarryOn ? {} : { bringUpToDate: this.offersCatchUp && this.catchUp }) }), (answer, page) => {
      if (target) this.#settled(answer, page);
      else if (answer.outcome === "already_complete") page.feedback = "The work is already complete. Check again to go on.";
    });
  };

  startAgain = async (): Promise<void> => {
    if (this.busy) return;
    await this.#press("start", () => startAgain(this.#config, this.offersCatchUp && this.catchUp));
  };

  /** Whether the saved conversation can be reopened by now (run restart AC-CARRY-02). */
  reopenCheck = async (): Promise<void> => {
    if (this.carryBlocked) return;
    await this.#press("reopen", () => reopenCheckAgain(this.#config));
  };
}
