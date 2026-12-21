// What a run knows about the home screen that lists it (Kiln Home Status and Navigation AC-NAV-02,
// AC-NAV-03, AC-NAV-05; technical design "One Tab"). A home sends each live run it lists its
// address, name, process identity and counts over the run's control API; the run keeps the latest
// message from the one home it follows and its snapshot carries it to every page as `home`, which
// draws All work and the counts. The run follows the home that started it, named by the identity in
// its environment; any other run follows the first live home that tells it about itself, until that
// home is gone. A run its home started notices the home is gone when its standard input, a pipe the
// home holds open and never writes to, ends; any other followed home is checked every five seconds
// with signal 0 to its pid. Nothing here is saved.

import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { stateRoot } from "../state/state-files.js";

/** Where a run started by a home screen finds that home's identity. */
export const HOME_PID_ENV = "KILN_HOME_PID";
export const HOME_START_TIME_ENV = "KILN_HOME_PROCESS_START_TIME";
/** Set by a home that starts a run while it waits to exit: the run is held before any message could reach it (technical design, "Exit after the current step"). */
export const HOME_EXIT_WAITING_ENV = "KILN_HOME_EXIT_WAITING";

export interface HomeIdentity { pid: number; processStartTime: string }

/** The message a home sends a run (`POST /api/control/v1/home`). */
export interface HomeMessage {
  home: { directory: string; address: string; name: string; pid: number; process_start_time: string };
  needs_you: number;
  working: number;
  exit: "open" | "waiting";
}

/** The snapshot's `home`: what every page of the run shows of the home it follows. */
export interface HomeView {
  address: string; name: string; needsYou: number; working: number; startedHere: boolean;
  /** The home that started this run waits to exit after the current step (AC-EXIT-05). */
  exiting?: true;
  /** This run has finished its current step and holds until that home exits (technical design, "Exit after the current step"). */
  held?: true;
}

const CHECK_MS = 5_000;

/** The state directory of the home screen for `folder`, where its lock and token are. */
export function homeStateDirectory(env: NodeJS.ProcessEnv, folder: string): string {
  return join(stateRoot(env), "home", createHash("sha256").update(folder).digest("hex").slice(0, 8));
}

/** The identity of the home that started this run, from its environment; undefined for a run started with `kiln run`. */
export function startingHome(env: NodeJS.ProcessEnv): HomeIdentity | undefined {
  const pid = Number(env[HOME_PID_ENV]);
  const processStartTime = env[HOME_START_TIME_ENV];
  return Number.isSafeInteger(pid) && pid > 0 && processStartTime ? { pid, processStartTime } : undefined;
}

/**
 * The run's link to the home it follows.
 *
 *   const link = new HomeLink({ started: startingHome(process.env), stdin: process.stdin });
 *   link.receive(message)  // true when the message is from the home this run follows
 *   link.view()            // { address: "http://127.0.0.1:4790/home", name: "acme", needsYou: 2, working: 1, startedHere: true }
 */
export class HomeLink {
  private message: HomeMessage | undefined;
  /** The home that started this run, until it is gone. */
  private started: HomeIdentity | undefined;
  private timer: NodeJS.Timeout | undefined;
  private readonly listeners = new Set<() => void>();
  private stdin: Readable | undefined;

  /** The home that started this run waits to exit, from its environment until its first message says otherwise. */
  private waitingFromStart: boolean;

  constructor(options: { started?: HomeIdentity; stdin?: Readable; alive?: (pid: number) => boolean; platform?: NodeJS.Platform; exitWaiting?: boolean } = {}) {
    this.started = options.started;
    this.waitingFromStart = !!options.started && !!options.exitWaiting;
    this.alive = options.alive ?? processAlive;
    this.platform = options.platform ?? process.platform;
    if (this.started && options.stdin) {
      // Read only to see the stream end: the operating system closes the pipe when the home process ends, however it ends.
      this.stdin = options.stdin;
      const gone = () => this.homeGone();
      this.stdin.on("end", gone);
      this.stdin.on("error", gone);
      this.stdin.on("close", gone);
      this.stdin.resume();
    }
  }

  private readonly alive: (pid: number) => boolean;
  private readonly platform: NodeJS.Platform;

  /** Takes a home's message. Accepted only from the home this run follows, or, following none, from the first live home that sends one. */
  receive(message: HomeMessage): boolean {
    const from = message.home;
    const following = this.message?.home;
    if (this.started && (from.pid !== this.started.pid || from.process_start_time !== this.started.processStartTime)) return false;
    if (!this.started && following && (following.pid !== from.pid || following.process_start_time !== from.process_start_time)) return false;
    const changed = JSON.stringify(this.message) !== JSON.stringify(message) || this.waitingFromStart && message.exit !== "waiting";
    this.message = message;
    this.waitingFromStart = false;
    // A home this run has no pipe from is checked every five seconds; on Windows the home that started it is too, since a forced kill there isn't proved to end the pipe.
    if (!this.started || this.platform === "win32") this.watch(from.pid);
    if (changed) this.changed();
    return true;
  }

  /** Whether the run follows a live home: the status answer's `follows_home`. */
  get follows(): boolean { return !!this.message; }

  /** The followed home's folder and address, while it is followed. */
  get followed(): { folder: string; address: string } | undefined {
    return this.message ? { folder: this.message.home.directory, address: this.message.home.address } : undefined;
  }

  /** Whether the run follows the home that started it. */
  get startedHere(): boolean { return !!this.message && !!this.started; }

  /** Whether a live home started this run: only that home's Exit Kiln stops it (AC-EXIT-01). */
  get startedByLiveHome(): boolean { return !!this.started; }

  /** Whether the home that started this run waits to exit after the current step, so the run holds (AC-EXIT-04). */
  get exitWaiting(): boolean { return !!this.started && (this.waitingFromStart || this.message?.exit === "waiting"); }

  /** Whether `identity` is the live home that started this run, the only one whose stop request it takes (technical design, "Stopping a run"). */
  isStartingHome(identity: { pid: number; process_start_time: string }): boolean {
    return !!this.started && this.started.pid === identity.pid && this.started.processStartTime === identity.process_start_time;
  }

  view(): HomeView | undefined {
    const message = this.message;
    return message ? { address: message.home.address, name: message.home.name, needsYou: message.needs_you, working: message.working, startedHere: this.startedHere } : undefined;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Stops watching: the run is ending. Its standard input is let go so the process can exit. */
  dispose(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    if (this.stdin) { this.stdin.removeAllListeners(); this.stdin.pause(); (this.stdin as Readable & { unref?: () => void }).unref?.(); this.stdin = undefined; }
  }

  private watch(pid: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => { if (!this.alive(pid)) this.homeGone(); }, CHECK_MS);
    this.timer.unref();
  }

  /** The home this run followed is gone: All work and the counts go, and the run may follow another home that lists it. */
  private homeGone(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    const had = !!this.message || !!this.started;
    this.message = undefined;
    this.waitingFromStart = false;
    // A run whose starting home ended is started by no live home from now on, as a run started with `kiln run` is.
    this.started = undefined;
    if (this.stdin) { const stream = this.stdin; this.stdin = undefined; stream.removeAllListeners(); stream.pause(); (stream as Readable & { unref?: () => void }).unref?.(); }
    if (had) this.changed();
  }

  private changed(): void { for (const listener of this.listeners) listener(); }
}

function processAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
}

/** Validates a home message's body; a string says what is wrong. */
export function homeMessageOf(body: unknown): HomeMessage | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Send the home's message.";
  const value = body as Record<string, unknown>;
  const home = value.home as Record<string, unknown> | undefined;
  if (!home || typeof home !== "object") return "The message names no home.";
  for (const field of ["directory", "address", "name", "process_start_time"] as const) if (typeof home[field] !== "string" || !home[field]) return `The home's ${field} is missing.`;
  if (!Number.isSafeInteger(home.pid) || (home.pid as number) <= 0) return "The home's pid is missing.";
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(home.address as string)) return "The home's address must be on this computer.";
  for (const field of ["needs_you", "working"] as const) if (!Number.isSafeInteger(value[field]) || (value[field] as number) < 0) return `${field} must be a count.`;
  if (value.exit !== "open" && value.exit !== "waiting") return "exit must be open or waiting.";
  return { home: { directory: home.directory as string, address: home.address as string, name: home.name as string, pid: home.pid as number, process_start_time: home.process_start_time as string }, needs_you: value.needs_you as number, working: value.working as number, exit: value.exit };
}
