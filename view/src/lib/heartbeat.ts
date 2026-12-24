// When a page takes its Kiln for lost (Kiln v1 technical design, "Connection"): each event on its
// stream, a heartbeat every 5 seconds included, starts a wait, and none for 15 seconds ends it. A
// Kiln that hangs or is suspended keeps the stream open, so no stream error says it has gone.

const HEARTBEAT_TIMEOUT_MS = 15_000;

/**
 *   const heartbeat = new Heartbeat(() => (connected = false));
 *   heartbeat.heard();  // on every event; `lost` runs 15 seconds after the last one
 *   heartbeat.stop();   // the page stops listening
 */
export class Heartbeat {
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly lost: () => void) {}
  heard(): void { this.stop(); this.timer = setTimeout(this.lost, HEARTBEAT_TIMEOUT_MS); }
  stop(): void { clearTimeout(this.timer); }
}
