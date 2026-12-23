// The view's live link to Kiln: one event stream per open tab, carrying a snapshot on connect
// and on every change, new output lines and live text of the working session, and a heartbeat
// every 5 seconds. A stream error, or no heartbeat for 15 seconds, is a lost connection;
// EventSource keeps retrying, and the first snapshot back restores the live view (technical
// design, "Connection").

import type { ExitNotice } from "../../../src/engine/engine.js";
import { piecesInProgress } from "../../../src/engine/run-state.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { OutputLine, PartialText } from "../../../src/session/session-output.js";
import type { PageConfig } from "./api.js";

const HEARTBEAT_TIMEOUT_MS = 15_000;

export type OutputEvent = { sessionId: string; lines: OutputLine[] };
export type PartialEvent = { sessionId: string } & PartialText;

export class Connection {
  snapshot = $state<Snapshot | undefined>(undefined);
  connected = $state(false);
  /** A control result that must survive the screen changing. */
  notice = $state<string | undefined>(undefined);
  /** Set once Kiln was exited (Kiln After Delivery AC-EXIT-02): the page says so and stops reconnecting. */
  exited = $state<ExitNotice | undefined>(undefined);
  /** True from then on. A plain field: a screen the exit removes still reads `exited` as it was before. */
  ended = false;
  /** When the last event arrived, for "updated <n>s ago" and, once disconnected, "last seen". */
  lastEventAt = $state<number | undefined>(undefined);
  private source: EventSource | undefined;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private readonly outputListeners = new Set<(event: OutputEvent) => void>();
  private readonly partialListeners = new Set<(event: PartialEvent) => void>();

  constructor(private readonly config: PageConfig) {}

  open(): void {
    const source = new EventSource(`/api/events?token=${encodeURIComponent(this.config.token)}`);
    this.source = source;
    source.addEventListener("snapshot", (event) => {
      this.snapshot = JSON.parse((event as MessageEvent<string>).data) as Snapshot;
      this.config.controlToken = this.snapshot.controlToken;
      this.config.statusOrder = Number((event as MessageEvent<string>).lastEventId);
      // Each phase in progress carries its own token; actions go to the phase a card or page is about, else the shown one (Kiln Parallel Phases AC-PAGE-01).
      const inProgress = piecesInProgress(this.snapshot);
      if (inProgress.length) this.config.phases = Object.fromEntries(inProgress.map(phase => [phase.key, phase.controlToken])); else delete this.config.phases;
      const focused = inProgress.find(phase => phase.key === this.config.focus) ?? inProgress.find((phase) => phase.shown);
      if (focused) this.config.phase = { key: focused.key, token: focused.controlToken }; else delete this.config.phase;
      this.alive();
    });
    source.addEventListener("output", (event) => {
      const output = JSON.parse((event as MessageEvent<string>).data) as OutputEvent;
      for (const listener of this.outputListeners) listener(output);
      this.alive();
    });
    source.addEventListener("partial", (event) => {
      const partial = JSON.parse((event as MessageEvent<string>).data) as PartialEvent;
      for (const listener of this.partialListeners) listener(partial);
      this.alive();
    });
    source.addEventListener("exited", (event) => {
      this.ended = true;
      this.exited = JSON.parse((event as MessageEvent<string>).data) as ExitNotice;
      // Kiln is ending: no reconnecting, so the page never shows the disconnected banner.
      this.close();
    });
    source.addEventListener("heartbeat", () => this.alive());
    source.addEventListener("error", () => this.lost());
  }

  close(): void {
    clearTimeout(this.watchdog);
    this.source?.close();
  }

  onOutput(listener: (event: OutputEvent) => void): () => void {
    this.outputListeners.add(listener);
    return () => this.outputListeners.delete(listener);
  }

  onPartial(listener: (event: PartialEvent) => void): () => void {
    this.partialListeners.add(listener);
    return () => this.partialListeners.delete(listener);
  }

  private alive(): void {
    this.connected = true;
    this.lastEventAt = Date.now();
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.lost(), HEARTBEAT_TIMEOUT_MS);
  }

  private lost(): void {
    clearTimeout(this.watchdog);
    this.connected = false;
  }
}
