// What a person has typed and been told on each stopped piece of work, kept while the start, run and
// session pages take turns, so an unsent reply is still there on the page they go to (Kiln Follow
// Your Run UI, "When the Connection Is Lost"). It lives for this page visit only.

import type { PhaseRecoveryView } from "../../../src/engine/phase-recovery.js";
import { recoveryPageFor, type PhaseRecoveryPage } from "./phase-recovery-page.js";

const empty = (): PhaseRecoveryPage => ({ key: "", draft: "", choice: false, unsent: false });

export class RecoveryPages {
  #pages = $state<Record<string, PhaseRecoveryPage>>({});

  /** The page state of one piece of work, by the key its actions are sent with. */
  of(key: string): PhaseRecoveryPage { return this.#pages[key] ?? empty(); }

  /**
   * Follows the work's stop: a new one starts an empty page (`recoveryPageFor`).
   *
   *   pages.follow(card.entryKey, snapshot.needsYou)  // in an effect, before `of`
   */
  follow(key: string, stop: { stoppedAt: string; phaseRecovery?: Pick<PhaseRecoveryView, "target" | "attemptStartedAt"> } | undefined): void {
    const page = this.of(key);
    const next = recoveryPageFor(page, stop?.phaseRecovery, stop?.stoppedAt);
    if (next !== page) this.#pages[key] = next;
  }
}
