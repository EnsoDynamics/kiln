// One home screen per place (Kiln One Home Screen): whether a `kiln` that finds a home screen already
// running takes it over, asking that home to hand over, and the line that says which Kiln the running
// home screen is and where it runs when it stays (technical design, "The New Kiln").

import { buildDetails, type BuildInfo } from "../build-label.js";
import { findExecutable, runHelper } from "../platform/helper-process.js";
import type { HomeLockRecord, InstanceLockContent } from "../state/instance-lock.js";

/** A build of Kiln: its package version and what `dist/build-info.json` says, absent when run from source. */
export interface KilnBuild { version: string; build?: BuildInfo }

/**
 * Whether `mine` is newer than `theirs`: a higher version, or the same version built later from development.
 * A release and a development build of one version, or a build run from source, are never newer than each
 * other, so two installs on one computer can't take a home screen back and forth.
 *
 *   isNewerBuild({ version: "1.6.0" }, { version: "1.5.9" })  // true
 *   isNewerBuild(dev("1.5.1", "2026-12-10T03:33:00Z"), dev("1.5.1", "2026-12-08T21:59:00Z"))  // true
 *   isNewerBuild({ version: "1.5.1", build: { kind: "release" } }, dev("1.5.1", "2026-12-08T21:59:00Z"))  // false
 */
export function isNewerBuild(mine: KilnBuild, theirs: KilnBuild): boolean {
  const a = versionNumbers(mine.version), b = versionNumbers(theirs.version);
  if (!a || !b) return false;
  for (let index = 0; index < 3; index++) if (a[index] !== b[index]) return a[index]! > b[index]!;
  return mine.build?.kind === "development" && theirs.build?.kind === "development" && Date.parse(mine.build.builtAt) > Date.parse(theirs.build.builtAt);
}

function versionNumbers(version: string): [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

/** The home record in a lock, when it is one this Kiln can read. */
function homeRecord(holder: InstanceLockContent): HomeLockRecord | undefined {
  const home = holder.home as Partial<HomeLockRecord> | undefined;
  return home && typeof home.version === "string" && (home.handsOver === 0 || home.handsOver === 1) ? home as HomeLockRecord : undefined;
}

/** The home record in a lock when that home answers the hand-over request. */
export function handsOver(holder: InstanceLockContent): HomeLockRecord | undefined {
  const home = homeRecord(holder);
  return home?.handsOver === 1 ? home : undefined;
}

/** The text `kiln --version` gives for a build, as in "1.5.1 · dev 70282d01 · built Dec 8, 4:59 PM EST". */
export function buildLine(build: KilnBuild, now = new Date(), format: { locale?: string; timeZone?: string } = {}): string {
  return `${build.version}${buildDetails(build.build, now, format)}`;
}

/** When a process started, the terminal it runs in and, when that terminal is a tmux pane, which one, where the computer says. */
export interface ProcessPlace { startedAt?: Date; terminal?: string; tmux?: string }

/**
 * Reads `ps -o etime= -o tty=`: the elapsed time as `[[dd-]hh:]mm:ss` and the terminal, `?` or `??` for none.
 *
 *   parseProcessPlace("2-00:01:11 pts/29", new Date("2026-12-11T13:42:22Z"))  // { startedAt: 2026-12-09T13:41:11Z, terminal: "pts/29" }
 *   parseProcessPlace("05:02 ??", now)                                          // { startedAt: now − 5 min 2 s }
 */
export function parseProcessPlace(output: string, now: Date): ProcessPlace {
  const [elapsed, terminal] = output.trim().split(/\s+/);
  const place: ProcessPlace = {};
  const match = elapsed ? /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(elapsed) : null;
  if (match) {
    const seconds = Number(match[1] ?? 0) * 86_400 + Number(match[2] ?? 0) * 3600 + Number(match[3]) * 60 + Number(match[4]);
    place.startedAt = new Date(now.getTime() - seconds * 1000);
  }
  if (terminal && !/^\?+$/.test(terminal) && terminal !== "-") place.terminal = terminal;
  return place;
}

/**
 * The tmux session and pane whose terminal is `terminal`, from `tmux list-panes -a` with
 * `#{pane_tty} #{session_name}:#{window_index}.#{pane_index}`.
 *
 *   tmuxPane("/dev/pts/29 returns-kiln:1.1\n/dev/pts/30 other:1.1", "pts/29")  // "returns-kiln:1.1"
 */
export function tmuxPane(listing: string, terminal: string): string | undefined {
  for (const line of listing.split(/\r?\n/)) {
    const space = line.indexOf(" ");
    if (space > 0 && line.slice(0, space) === `/dev/${terminal}`) return line.slice(space + 1).trim() || undefined;
  }
  return undefined;
}

/** Where a process runs, from `ps` on macOS and Linux and, when it has a terminal, `tmux`; nothing on Windows or when they give nothing it can read. */
export async function processPlace(pid: number, env: NodeJS.ProcessEnv = process.env, now = new Date()): Promise<ProcessPlace> {
  if (process.platform === "win32") return {};
  const result = await runHelper("/bin/ps", ["-o", "etime=", "-o", "tty=", "-p", String(pid)], { cwd: process.cwd(), env: { ...env, LC_ALL: "C" }, timeoutMs: 3000 }).catch(() => undefined);
  const place = result?.exitCode === 0 ? parseProcessPlace(result.stdout, now) : {};
  const tmux = place.terminal ? findExecutable("tmux", env) : undefined;
  if (tmux) {
    const panes = await runHelper(tmux, ["list-panes", "-a", "-F", "#{pane_tty} #{session_name}:#{window_index}.#{pane_index}"], { cwd: process.cwd(), env, timeoutMs: 3000 }).catch(() => undefined);
    const pane = panes?.exitCode === 0 ? tmuxPane(panes.stdout, place.terminal!) : undefined;
    if (pane) place.tmux = pane;
  }
  return place;
}

/**
 * The line under "already running" that says which Kiln the running home screen is and where it runs
 * (Kiln One Home Screen AC-ONE-05). `mine` is the Kiln that was just run.
 *
 *   holderLine(holder, { startedAt, terminal: "pts/29" }, mine)
 *   // "It runs Kiln 1.5.1 · dev 70282d01 · built Dec 8, 4:59 PM EST, and started Dec 10, 8:41 AM EST in terminal pts/29 as process 41873."
 *   holderLine(holderFromBeforeHandOver, { startedAt, terminal: "pts/29" }, mine)
 *   // "It started Dec 10, 8:41 AM EST in terminal pts/29 as process 41873, on a Kiln from before home screens could hand over. To use this Kiln, …"
 */
export function holderLine(holder: InstanceLockContent, place: ProcessPlace, now = new Date(), format: { locale?: string; timeZone?: string } = {}): string {
  const known = place.startedAt || place.terminal;
  const where = `${known ? "started " : "runs "}${place.startedAt ? `${moment(place.startedAt, now, format)} ` : ""}${place.terminal ? `in terminal ${place.terminal} ${place.tmux ? `(tmux ${place.tmux}) ` : ""}` : ""}as process ${holder.pid}`;
  const exitFirst = "To use this Kiln, use Exit Kiln there once nothing it started is working, then run kiln again.";
  const home = homeRecord(holder);
  if (home?.handsOver === 1) return `It runs Kiln ${buildLine(home, now, format)}, and ${where}.`;
  if (home) return `It runs Kiln ${buildLine(home, now, format)}, and ${where}. A home screen on Windows doesn't hand over. ${exitFirst}`;
  return `It ${where}, on a Kiln from before home screens could hand over. ${exitFirst}`;
}

/** "Dec 10, 8:41 AM EST", with the year when it isn't this year's, as the build time reads. */
export function moment(date: Date, now: Date, format: { locale?: string; timeZone?: string } = {}): string {
  const year = (one: Date) => new Intl.DateTimeFormat(format.locale, { year: "numeric", timeZone: format.timeZone }).format(one);
  return new Intl.DateTimeFormat(format.locale, { month: "short", day: "numeric", ...(year(date) === year(now) ? {} : { year: "numeric" }), hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: format.timeZone })
    .format(date).replace(/[\u202f\u00a0]/g, " ");
}

/** The older home's answer to the hand-over request. */
export type HandOverAnswer =
  | { kind: "accepted"; keepsRunning: string[] }
  | { kind: "refused"; code: "exit_waiting" | "exiting"; reason: string }
  /** It is already handing over to another `kiln`, the process `to`. */
  | { kind: "handing_over"; to?: number }
  | { kind: "failed"; reason: string };

/** Asks the home at `port` to hand over (`POST /api/home/hand-over`), with the scope's token, waiting up to five seconds. */
export async function askToHandOver(port: number, token: string, body: { by: string; pid: number; from: { pid: number; processStartTime: string } }, timeoutMs = 5000): Promise<HandOverAnswer> {
  const origin = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + timeoutMs;
  let response: Response | undefined;
  // A home writes its lock a moment before its server listens: a refused connection is asked again within the five seconds.
  for (;;) {
    try {
      response = await fetch(`${origin}/api/home/hand-over`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())), body: JSON.stringify(body) });
      break;
    } catch (error) {
      const refused = ((error as { cause?: { code?: string } }).cause?.code) === "ECONNREFUSED";
      if (!refused || Date.now() + 200 >= deadline) return { kind: "failed", reason: `it didn't answer the request to hand over (${(error as { cause?: Error }).cause?.message ?? (error as Error).message})` };
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
  const answer = await response.json().catch(() => undefined) as { code?: unknown; reason?: unknown; keepsRunning?: unknown } | undefined;
  if (response.status === 202 && Array.isArray(answer?.keepsRunning)) return { kind: "accepted", keepsRunning: answer.keepsRunning.filter((one): one is string => typeof one === "string") };
  if (response.status === 409 && answer?.code === "handing_over") return { kind: "handing_over", ...(Number.isInteger((answer as { to?: unknown }).to) ? { to: (answer as { to: number }).to } : {}) };
  if (response.status === 409 && (answer?.code === "exit_waiting" || answer?.code === "exiting")) return { kind: "refused", code: answer.code, reason: typeof answer.reason === "string" ? answer.reason : "" };
  return { kind: "failed", reason: `it answered the request to hand over with ${response.status}${typeof answer?.reason === "string" ? `: ${answer.reason}` : ""}` };
}

/** "Customer returns keeps running.", "A and B keep running.", or nothing. */
export function keepsRunningText(titles: string[]): string {
  if (!titles.length) return "";
  const names = titles.length === 1 ? titles[0]! : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;
  return `${names} ${titles.length === 1 ? "keeps" : "keep"} running`;
}

/** Waits until the older home no longer holds its place, checking every 100 ms; false once `timeoutMs` passes. */
export async function waitForEnd(holds: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (await holds()) {
    if (Date.now() > deadline) return false;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return true;
}
