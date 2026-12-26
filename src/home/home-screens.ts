// The home screens `kiln status` lists (Kiln Home Find Your Work AC-WHERE-03; technical design
// "Where Kiln Is Running", `kiln status`): each live lock under the state root's `home/` folder,
// then that home's own list, asked with its token, since only a home knows which runs it started.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { errorFact, type ControlError } from "../control/result.js";
import { CHECKING_SESSION } from "../engine/parallel-view.js";
import { processStartTime } from "../platform/process-start-time.js";
import { readInstanceLock } from "../state/instance-lock.js";
import { stateRoot } from "../state/state-files.js";
import { TOKEN_HEADER } from "../server/local-server.js";
import { moment, processPlace } from "./hand-over.js";
import { shownPath } from "./home.js";

/** One running home screen in `kiln status`'s result (technical design "Interfaces"): `null` is unknown, never empty. */
export interface HomeScreenRow {
  name: string | null;
  path: string | null;
  address: string;
  pid: number;
  started_at: string | null;
  /** The runs a Ctrl+C there would interrupt, as its exit page lists them. */
  interrupts: { title: string; doing: string | null; since: string | null; unreadable: boolean; state?: "working" | "waiting" | "unconfirmed" }[] | null;
  unknown_reason: string | null;
}

/** How long a home screen has to answer, within the inventory's own deadline. */
const HOME_ANSWER_MS = 2_000;

/**
 * Every home screen the current user has running, asked all at once, with an error for each that doesn't answer or whose
 * token can't be read. A lock that can't be read, or names a process that has ended, is a home that isn't running. Where Kiln
 * can't check the process, as when a sandboxed shell can't run `/bin/ps`, the home is asked anyway: one that answers is listed,
 * and one that doesn't is listed as not answering, never left out.
 *
 *   await homeScreens(env, Date.now() + 15000)  // { rows: [{ name: "acme", path: "/home/sam/code/acme", … }], errors: [] }
 */
export async function homeScreens(env: NodeJS.ProcessEnv, deadline: number): Promise<{ rows: HomeScreenRow[]; errors: ControlError[] }> {
  const folder = join(stateRoot(env), "home");
  let directories: string[];
  try { directories = existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).filter(one => one.isDirectory()).map(one => join(folder, one.name)) : []; }
  // A folder Kiln can't read hides whatever home screens it holds: the inventory says it is incomplete rather than listing none.
  catch { return { rows: [], errors: [errorFact("state_unavailable", `Kiln couldn't read ${folder}, so it can't list the home screens running.`)] }; }
  const found = await Promise.all(directories.map(async directory => {
    const lock = readInstanceLock(directory);
    if (!lock) return undefined;
    let unchecked: string | undefined;
    // Past the deadline the home isn't asked, so neither is the computer.
    if (Date.now() < deadline) try {
      if (await processStartTime(lock.pid, { timeoutMs: Math.max(1, Math.min(HOME_ANSWER_MS, deadline - Date.now())) }) !== lock.processStartTime) return undefined;
    } catch (error) { unchecked = error instanceof Error ? error.message : String(error); }
    const screen = await homeScreen(directory, lock.pid, lock.port, env, deadline);
    if (unchecked === undefined || !screen.error) return screen;
    const why = ` Kiln couldn't check whether its process is still running either (${unchecked}).`;
    return { row: { ...screen.row, unknown_reason: `${screen.row.unknown_reason ?? ""}${why}` }, error: { ...screen.error, message: `${screen.error.message}${why}` } };
  }));
  const answered = found.filter(one => !!one);
  // By path, then address; one whose path is unknown after the known ones, by address.
  const rows = answered.map(one => one.row).sort((a, b) => Number(a.path === null) - Number(b.path === null) || (a.path ?? "").localeCompare(b.path ?? "") || a.address.localeCompare(b.address));
  return { rows, errors: answered.flatMap(one => one.error ? [one.error] : []) };
}

async function homeScreen(directory: string, pid: number, port: number, env: NodeJS.ProcessEnv, deadline: number): Promise<{ row: HomeScreenRow; error?: ControlError }> {
  const address = `http://127.0.0.1:${port}/home`;
  const unknown = (reason: string): HomeScreenRow => ({ name: null, path: null, address, pid, started_at: null, interrupts: null, unknown_reason: reason });
  // A home writes its token before it takes its lock, so a token missing beside a live lock is a lasting fault, not a start-up race.
  let token: string;
  try { token = readFileSync(join(directory, "token"), "utf8").trim(); }
  catch {
    return { row: unknown("Kiln couldn't read its token"), error: errorFact("state_unavailable", `A home screen is running at ${address} (process ${pid}), but Kiln couldn't read its token.`) };
  }
  const unreachable = (reason: string) => ({ row: unknown(reason), error: errorFact("controller_unreachable", `The home screen at ${address} (process ${pid}) didn't answer: ${reason}`) });
  // A home not asked before the inventory's deadline is unprobed, as a run is.
  if (Date.now() >= deadline) return { row: unknown("the inventory ran out of time before asking it."), error: errorFact("inventory_incomplete", `The home screen at ${address} (process ${pid}) was not asked before the inventory's deadline.`) };
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/api/home/list`, { headers: { [TOKEN_HEADER]: token }, redirect: "error", signal: AbortSignal.timeout(Math.max(1, Math.min(HOME_ANSWER_MS, deadline - Date.now()))) });
  } catch (error) {
    return unreachable((error as Error).name === "TimeoutError" ? "it gave no answer in time." : "its answer couldn't be read.");
  }
  const unreadableAnswer = "its answer couldn't be read.";
  let body: unknown;
  try { body = await response.json(); } catch { return unreachable(unreadableAnswer); }
  // The home's own reason, such as handing over to a newer Kiln.
  if (!response.ok) return unreachable(isObject(body) && typeof body.reason === "string" ? body.reason : `it refused the request (${response.status}).`);
  if (!isObject(body) || !isObject(body.scope) || typeof body.scope.name !== "string") return unreachable(unreadableAnswer);
  const name = body.scope.name;
  const interrupts = body.exit === undefined ? null : readInterrupts(body.exit);
  if (body.exit !== undefined && interrupts === null) return unreachable(unreadableAnswer);
  if (body.runsFrom !== undefined) {
    const { runsFrom } = body;
    if (!isObject(runsFrom) || typeof runsFrom.path !== "string" || !isAbsolute(runsFrom.path) || !isTimestamp(runsFrom.startedAt) || interrupts === null) {
      return unreachable(unreadableAnswer);
    }
    return { row: { name, path: runsFrom.path, address, pid, started_at: runsFrom.startedAt, interrupts, unknown_reason: null } };
  }
  // A home from before it said where it runs from: its process's start time where the computer says, and the path unknown.
  const started = (await processPlace(pid, env).catch(() => ({ startedAt: undefined }))).startedAt;
  const unknownReason = interrupts === null
    ? "It runs a Kiln from before home screens reported their location and interrupt list."
    : "It runs a Kiln from before home screens said where they run from.";
  return { row: { name, path: null, address, pid, started_at: started?.toISOString() ?? null, interrupts, unknown_reason: unknownReason } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const utc = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?(?:Z|\+00:00)$/.exec(value);
  if (!utc) return false;
  const time = Date.parse(value);
  // Date.parse can normalize an impossible day of the month.
  return Number.isFinite(time) && new Date(time).toISOString() === `${utc[1]}.${(utc[2] ?? "").padEnd(3, "0")}Z`;
}

/** Read only the exit facts status shares. Older lists may omit the step or its start time. */
function readInterrupts(exit: unknown): HomeScreenRow["interrupts"] {
  if (!isObject(exit) || !Array.isArray(exit.stops)) return null;
  const interrupts: NonNullable<HomeScreenRow["interrupts"]> = [];
  for (const stop of exit.stops as unknown[]) {
    if (!isObject(stop) || typeof stop.title !== "string") return null;
    const { doing, unreadable, kind } = stop;
    if (unreadable !== undefined && typeof unreadable !== "boolean") return null;
    if (kind !== undefined && kind !== "working" && kind !== "waiting" && kind !== "unconfirmed") return null;
    const state: { state?: "waiting" | "unconfirmed" } = kind === "waiting" ? { state: "waiting" } : kind === "unconfirmed" ? { state: "unconfirmed" } : {};
    if (doing === undefined) {
      interrupts.push({ title: stop.title, doing: null, since: null, unreadable: unreadable ?? false, ...state });
    } else {
      if (!isObject(doing) || typeof doing.text !== "string" || (doing.since !== undefined && !isTimestamp(doing.since))) return null;
      interrupts.push({ title: stop.title, doing: doing.text, since: doing.since ?? null, unreadable: unreadable ?? false, ...state });
    }
  }
  return interrupts;
}

/**
 * `kiln status`'s lead with no PRD named (the terminal mockup's state 4): how many home screens run, then one block each with
 * its path, start and address, and each run a Ctrl+C there would interrupt.
 *
 *   homeScreensLead(rows, now)
 *   // "Home screens: 1\n  ~/code/acme   started Dec 15, 9:12 AM EST   http://127.0.0.1:4790/home\n    working   Store credit   Implementing phase 3\n"
 */
export function homeScreensLead(rows: HomeScreenRow[], now: Date, home: string | undefined = homedir(), format: { locale?: string; timeZone?: string } = {}): string {
  if (!rows.length) return "Home screens: none\n";
  const where = (row: HomeScreenRow) => row.path === null ? "unknown" : shownPath(row.path, home);
  const width = Math.max(...rows.map(row => where(row).length));
  const lines = [`Home screens: ${rows.length}`];
  for (const row of rows) {
    if (row.name === null) { lines.push(`  ${row.address}   process ${row.pid}   ${row.unknown_reason ?? "unknown"}`); continue; }
    lines.push(`  ${where(row).padEnd(width)}   started ${row.started_at ? moment(new Date(row.started_at), now, format) : "unknown"}   ${row.address}`);
    if (row.interrupts === null) lines.push("    what it started is unknown");
    else if (!row.interrupts.length) lines.push("    nothing it started is working");
    else {
      const label = (run: NonNullable<HomeScreenRow["interrupts"]>[number]) =>
        run.unreadable ? "unknown"
        : run.state === "unconfirmed" || run.doing === CHECKING_SESSION ? "checking"
        : run.state === "waiting" || run.doing?.startsWith("Waiting for ") ? "waiting"
        : "working";
      const labels = Math.max(...row.interrupts.map(one => label(one).length));
      const titles = Math.max(...row.interrupts.map(one => one.title.length));
      for (const run of row.interrupts) {
        const tag = label(run);
        const detail = run.unreadable ? "Kiln can't read its state" : run.doing ?? (tag === "checking" ? CHECKING_SESSION : tag === "waiting" ? "Waiting for usage" : "Working");
        lines.push(`    ${tag.padEnd(labels)}   ${run.title.padEnd(titles)}   ${detail}`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}
