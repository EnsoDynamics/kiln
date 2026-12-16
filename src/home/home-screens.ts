// The home screens `kiln status` lists (Kiln Home Find Your Work AC-WHERE-03; technical design
// "Where Kiln Is Running", `kiln status`): each live lock under the state root's `home/` folder,
// then that home's own list, asked with its token, since only a home knows which runs it started.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { errorFact, type ControlError } from "../control/result.js";
import { liveInstance } from "../state/instance-lock.js";
import { stateRoot } from "../state/state-files.js";
import { TOKEN_HEADER } from "../server/local-server.js";
import { moment, processPlace } from "./hand-over.js";
import { shownPath, type HomeList } from "./home.js";

/** One running home screen in `kiln status`'s result (technical design "Interfaces"): `null` is unknown, never empty. */
export interface HomeScreenRow {
  name: string | null;
  path: string | null;
  address: string;
  pid: number;
  started_at: string | null;
  /** The runs a Ctrl+C there would interrupt, as its exit page lists them. */
  interrupts: { title: string; doing: string | null; since: string | null; unreadable: boolean }[] | null;
  unknown_reason: string | null;
}

/** How long a home screen has to answer, within the inventory's own deadline. */
const HOME_ANSWER_MS = 2_000;

/**
 * Every home screen the current user has running, asked all at once, with an error for each that doesn't answer or whose
 * token can't be read. A lock that can't be read, or names a process that has ended, is a home that isn't running.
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
    const lock = await liveInstance(directory).catch(() => undefined);
    return lock ? await homeScreen(directory, lock.pid, lock.port, env, deadline) : undefined;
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
  let body: Partial<HomeList> & { reason?: unknown };
  try { body = await response.json() as typeof body; } catch { return unreachable("its answer couldn't be read."); }
  // The home's own reason, such as handing over to a newer Kiln.
  if (!response.ok) return unreachable(typeof body.reason === "string" ? body.reason : `it refused the request (${response.status}).`);
  if (!body.scope || !body.exit) return unreachable("its answer couldn't be read.");
  const interrupts = body.exit.stops.map(stop => ({ title: stop.title, doing: stop.doing?.text ?? null, since: stop.doing?.since ?? null, unreadable: !!stop.unreadable }));
  if (body.runsFrom) return { row: { name: body.scope.name, path: body.runsFrom.path, address, pid, started_at: body.runsFrom.startedAt, interrupts, unknown_reason: null } };
  // A home from before it said where it runs from: its process's start time where the computer says, and the path unknown.
  const started = (await processPlace(pid, env).catch(() => ({ startedAt: undefined }))).startedAt;
  return { row: { name: body.scope.name, path: null, address, pid, started_at: started ? started.toISOString() : null, interrupts, unknown_reason: "It runs a Kiln from before home screens said where they run from." } };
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
      const titles = Math.max(...row.interrupts.map(one => one.title.length));
      for (const run of row.interrupts) lines.push(`    ${run.unreadable ? "unknown" : "working"}   ${run.title.padEnd(titles)}   ${run.unreadable ? "Kiln can't read its state" : run.doing ?? "Working"}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
