// The check for new phases a finished run's page makes (Kiln After Delivery AC-WAIT-01), shared by the
// merge's card, whose Check now also reads GitHub again, and the offer under the pull request.

import type { CompletedPlanCheck } from "../../../src/engine/completed-plan-discovery.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { checkForNewPhases, type PageConfig } from "./api.js";

export class NewPhasesCheck {
  checking = $state(false);
  problem = $state<string | undefined>();
  private answered = $state<CompletedPlanCheck | undefined>();

  constructor(private readonly facts: () => { config: PageConfig; snapshot: Snapshot; connected: boolean }) {}

  /** The latest check: the HTTP answer is applied at once, and the event stream may bring the same check later (the newer one wins). */
  get latest(): CompletedPlanCheck | undefined {
    const streamed = this.facts().snapshot.continuation?.check;
    const { answered } = this;
    if (!answered || !streamed) return streamed ?? answered;
    const later = Date.parse(answered.attemptedAt) - Date.parse(streamed.attemptedAt);
    return later > 0 || later === 0 && streamed.status === "checking" ? answered : streamed;
  }
  get busy(): boolean { return this.checking || this.latest?.status === "checking"; }

  /** `press`: a person asked for it. */
  async now(press: boolean): Promise<void> {
    if (!this.facts().connected || this.checking) return;
    this.checking = true;
    this.problem = undefined;
    try {
      const answer = await checkForNewPhases(this.facts().config, press);
      if (answer.check) this.answered = answer.check;
      else this.problem = answer.reason ?? "Could not check for new phases. Try again.";
    } catch (failure) { this.problem = (failure as Error).message; }
    finally { this.checking = false; }
  }
}
