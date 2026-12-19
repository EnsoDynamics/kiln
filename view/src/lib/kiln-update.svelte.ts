// The page's copy of its Kiln's update state (Kiln Update Notice technical design, "The Strip"): asked for when the page loads,
// then every minute, so a recheck that finds a release reaches an open page within a minute (AC-UPD-02), and every second
// while an install or a restart is under way. The buttons post to the same route and take its answer.
//
//   const update = new KilnUpdateState(config);
//   update.start();          // update.view: { running: "1.6.1", latest: "1.7.0", stage: "idle", … } once Kiln answers
//   await update.act("later");

import type { KilnUpdateView } from "../../../src/kiln-update.js";
import type { PageConfig } from "./api.js";

export type { KilnUpdateView };

const IDLE_MS = 60_000;
const BUSY_MS = 1_000;

export class KilnUpdateState {
  view = $state<KilnUpdateView | undefined>();
  /** What a refused press said, until the next one. */
  problem = $state<string | undefined>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(private readonly config: PageConfig, private readonly options: { idleMs?: number; busyMs?: number } = {}) {}

  start(): void { this.stopped = false; void this.poll(); }
  stop(): void { this.stopped = true; clearTimeout(this.timer); }

  /** Update Kiln, Later, the pill, or closing a finished state. */
  async act(action: "update" | "later" | "show" | "close"): Promise<void> {
    this.problem = undefined;
    try {
      const response = await fetch("/api/kiln-update", { method: "POST", headers: { "X-Kiln-Token": this.config.token, "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const answer = await response.json() as { update?: KilnUpdateView; reason?: string };
      if (answer.update) this.view = answer.update;
      if (!response.ok) this.problem = answer.reason ?? response.statusText;
    } catch (error) {
      this.problem = `Kiln didn't answer: ${(error as Error).message}`;
    }
    if (action === "update") this.schedule();
  }

  private async poll(): Promise<void> {
    try {
      const response = await fetch("/api/kiln-update", { headers: { "X-Kiln-Token": this.config.token } });
      // A Kiln handing over answers 503 until it closes: the state stays as last read.
      // null: this Kiln doesn't check for updates, so there is nothing to show.
      if (response.ok) this.view = (await response.json() as KilnUpdateView | null) ?? undefined;
    } catch { /* Disconnected: the state stays as last read. */ }
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.stopped) return;
    const busy = this.view?.stage === "installing" || this.view?.stage === "restarting";
    this.timer = setTimeout(() => void this.poll(), busy ? this.options.busyMs ?? BUSY_MS : this.options.idleMs ?? IDLE_MS);
  }
}

/** Whether the strip shows: a newer release not folded away, or an update's own state not yet closed (AC-UPD-03, AC-UPD-06). */
export function stripShows(view: KilnUpdateView | undefined): boolean {
  if (!view) return false;
  if (view.stage === "idle") return !!view.latest && !view.folded;
  if (view.stage === "failed") return !view.folded;
  return !view.closed;
}

/** The pill's version, while the strip is folded away (AC-UPD-06). */
export function pillVersion(view: KilnUpdateView | undefined): string | undefined {
  return view?.latest && view.folded && (view.stage === "idle" || view.stage === "failed") ? view.latest : undefined;
}
