// `kiln home` (Kiln Home Status and Navigation AC-CLI-01, AC-CLI-02; technical design "Command
// line" and "Where the home commands run"): the home screen's list, Set aside, Put back, Fetch and
// the exit choices, for the home screen of the folder the command is run in. When a home screen is
// running for that folder the command asks it, since only it knows which runs it started and
// whether it waits to exit. Otherwise the list, Set aside, Put back and Fetch are done in the
// command's own process with the functions the home uses, and the exit commands stop nothing.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { runGit } from "../engine/git-reads.js";
import { findExecutable } from "../platform/helper-process.js";
import { isProcessLive } from "../platform/process-start-time.js";
import { privateJson } from "../control/private-state.js";
import type { ParsedCommand } from "../control/help.js";
import { ControlFailure, errorFact, result, type Result } from "../control/result.js";
import type { InstanceLockContent } from "../state/instance-lock.js";
import { stateRoot } from "../state/state-files.js";
import { buildHomeList, homeScope, knownMethods, setAsideRefusal, type HomeList, type HomeScope } from "./home.js";
import { TOKEN_HEADER } from "../server/local-server.js";
import { allLines, GROUPS } from "./place.js";
import type { HomeItem } from "./scan.js";
import { changeSetAside } from "./set-aside.js";
import { OriginFetcher, type FetchState } from "./fetch.js";

/** A home screen running for the scope: where it answers and its token. */
interface RunningHome { address: string; token: string }

type ExitMode = "after_current_step" | "now" | "nothing_working";

/** How long `kiln home fetch` watches a running home's fetch before it gives up on the home. */
const FETCH_WATCH_MS = 15 * 60_000;
const FETCH_POLL_MS = 250;

/**
 * Runs one `kiln home` command and returns its common result.
 *
 *   await homeCommand(parseCommand(["home", "list"]), context)  // { ok: true, data: { home: { running: false, … }, needs_you: [ … ], … } }
 */
export async function homeCommand(parsed: ParsedCommand, context: { cwd: string; env: NodeJS.ProcessEnv }): Promise<Result> {
  const sub = parsed.contract.path[1];
  if (!sub) throw new ControlFailure("invalid_input", "Name a home command: list, set-aside, put-back, fetch, exit or keep-open. Use kiln home --help.", 2);
  const git = findExecutable("git", context.env);
  if (!git) throw new ControlFailure("state_unavailable", "git isn't on the PATH, so Kiln can't find the home screen's repositories.");
  const scope = await homeScope(context.cwd, git, context.env);
  const running = await runningHome(scope, context.env);
  const facts = running ? { running: true, address: running.address } : { running: false, reason: notRunning(scope) };

  // With no home running, the list settles every line's checks before it answers, from the plan already saved (technical design, "Progressive display").
  if (sub === "list") {
    if (running) return result({ data: projectList(await askList(running), facts) });
    // The plan line says what read the plan the lines use, and why, or why there is none (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-06, AC-ROUTE-04).
    const { methods, plan } = await knownMethods(scope, context.env, join(stateRoot(context.env), "home"));
    return result({ data: projectList(await buildHomeList(scope, context.env, git, plan, { methods, evidence: "wait" }), facts) });
  }

  if (sub === "set-aside" || sub === "put-back") {
    const list = running ? await askList(running) : await buildHomeList(scope, context.env, git, { status: "none" });
    const line = await lineAt(allLines(list), parsed.positionals[0]!, context.cwd, git, context.env);
    if (running) {
      const answer = await ask(running, "POST", `/api/home/${sub}`, { item: line.id });
      if (answer.status === 404) throw new ControlFailure("target_not_found", reasonOf(answer.body) ?? "The home screen no longer lists that line.", 2);
      if (answer.status !== 200) throw new ControlFailure("control_unavailable", reasonOf(answer.body) ?? `The home screen refused ${sub}.`, 3);
    } else {
      // As the home's own routes: Set aside only where the line offers it; setting aside a line already set aside, or putting back one that isn't, succeeds.
      if (list.setAsideProblem) throw new ControlFailure("control_unavailable", list.setAsideProblem, 3);
      if (sub === "set-aside" && !line.canSetAside && line.group !== "setAside") throw new ControlFailure("control_unavailable", setAsideRefusal(line), 3);
      const changed = await changeSetAside(stateRoot(context.env), { [sub === "set-aside" ? "add" : "remove"]: [{ checkout: line.checkout, path: line.path }] });
      if (!changed.ok) throw new ControlFailure("control_unavailable", changed.problem, 3);
    }
    return result({ data: { home: facts, outcome: sub === "set-aside" ? "set_aside" : "put_back", line: { id: line.id, title: line.title, path: line.path, run_path: runPath(line) } } });
  }

  if (sub === "fetch") return result({ data: { home: facts, fetch: snake(running ? await fetchThrough(running) : await new OriginFetcher({ git, env: context.env }, scope.repositories, () => undefined).fetch()) } });

  if (sub === "exit") {
    if (!running) return result({ data: { home: facts, outcome: "not_running", message: `${notRunning(scope)} Nothing was stopped.` } });
    const mode: ExitMode = parsed.flags["after-current-step"] ? "after_current_step" : parsed.flags.now ? "now" : "nothing_working";
    // A running home's exit is made against the list it gave: its token is required then, and only then.
    if (typeof parsed.flags["only-if-status-matches"] !== "string") throw new ControlFailure("invalid_input", "A home screen is running for this folder: pass --only-if-status-matches with data.exit.token from kiln home list --json.", 2);
    const answer = await ask(running, "POST", "/api/home/exit", { mode, stops: String(parsed.flags["only-if-status-matches"]), via: "command_line" });
    const body = answer.body as { ok?: boolean; code?: string; reason?: string; list?: HomeList } | undefined;
    if (answer.status === 200 && body?.ok) return result({ data: { home: facts, outcome: mode === "after_current_step" ? "waiting" : "exiting", mode } });
    if (body?.code === "stale_status_token") return result({ data: { home: facts, ...(body.list ? { list: projectList(body.list, facts) } : {}) } }, [errorFact("stale_status_token", body.reason ?? "The runs this exit would stop changed. Read the list again.", ["kiln", "home", "list", "--json"])]);
    // A mode that doesn't fit now, such as the one Exit Kiln with a run working (AC-EXIT-04, AC-EXIT-06).
    if (body?.code === "exit_unavailable") return result({ data: { home: facts } }, [errorFact("exit_unavailable", body.reason ?? "That exit doesn't fit now.", ["kiln", "home", "list", "--json"])]);
    throw new ControlFailure("controller_unreachable", body?.reason ?? "The home screen's answer to the exit couldn't be read.");
  }

  if (sub === "keep-open") {
    if (!running) return result({ data: { home: facts, outcome: "not_running", message: `${notRunning(scope)} Nothing was stopped.` } });
    const answer = await ask(running, "POST", "/api/home/keep-open", {});
    // A home already exiting answers, refusing: that is no reason to say it didn't answer.
    if ((answer.body as { code?: string } | undefined)?.code === "exit_unavailable") return result({ data: { home: facts } }, [errorFact("exit_unavailable", reasonOf(answer.body) ?? "The home screen is exiting.", ["kiln", "home", "list", "--json"])]);
    if (answer.status !== 200) throw new ControlFailure("controller_unreachable", reasonOf(answer.body) ?? "The home screen's answer to Keep Kiln open couldn't be read.");
    return result({ data: { home: facts, outcome: "open" } });
  }
  throw new ControlFailure("command_not_found", "Unknown command. Use kiln home --help.", 2);
}

const notRunning = (scope: HomeScope) => `No home screen is running for ${scope.name}.`;

/** The home screen running for the scope, found from its state directory's instance lock and token as the home writes them. */
async function runningHome(scope: HomeScope, env: NodeJS.ProcessEnv): Promise<RunningHome | undefined> {
  const root = stateRoot(env);
  const directory = join(root, "home", createHash("sha256").update(scope.path).digest("hex").slice(0, 8));
  const lockPath = join(directory, "instance.lock");
  if (!existsSync(lockPath)) return undefined;
  let lock: InstanceLockContent;
  try { lock = privateJson<InstanceLockContent>(root, lockPath); } catch { return undefined; }
  if (!Number.isSafeInteger(lock.pid) || !Number.isInteger(lock.port) || !(await isProcessLive(lock.pid, lock.processStartTime))) return undefined;
  let token: string;
  try { token = readFileSync(join(directory, "token"), "utf8").trim(); }
  catch { throw new ControlFailure("state_unavailable", `A home screen is running for ${scope.name}, but Kiln couldn't read its token.`); }
  return { address: `http://127.0.0.1:${lock.port}`, token };
}

/** One request to the running home, with its token, and its origin on a change. A home that doesn't answer is `controller_unreachable`. */
async function ask(home: RunningHome, method: "GET" | "POST", route: string, body?: unknown): Promise<{ status: number; body: unknown }> {
  try {
    const response = await fetch(`${home.address}${route}`, { method, headers: { [TOKEN_HEADER]: home.token, ...(method === "POST" ? { Origin: home.address, "Content-Type": "application/json" } : {}) }, redirect: "error", signal: AbortSignal.timeout(5000), ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json().catch(() => undefined) };
  } catch { throw new ControlFailure("controller_unreachable", "The home screen running for this folder didn't answer."); }
}

async function askList(home: RunningHome): Promise<HomeList> {
  const answer = await ask(home, "GET", "/api/home/list");
  if (answer.status !== 200 || !answer.body || typeof answer.body !== "object") throw new ControlFailure("controller_unreachable", "The home screen running for this folder didn't give its list.");
  return answer.body as HomeList;
}

const reasonOf = (body: unknown) => typeof (body as { reason?: unknown } | undefined)?.reason === "string" ? (body as { reason: string }).reason : undefined;

/**
 * Asks the running home to fetch, then watches its list until that fetch, or the one it joined,
 * has finished: `idle`, with a `lastFetchedAt` no earlier than the request. One that stops
 * answering is `controller_unreachable`; the command never fetches in its own process instead.
 */
async function fetchThrough(home: RunningHome): Promise<FetchState> {
  const requested = Date.now();
  const started = await ask(home, "POST", "/api/home/fetch", {});
  if (started.status !== 200) throw new ControlFailure("controller_unreachable", reasonOf(started.body) ?? "The home screen didn't start the fetch.");
  for (const deadline = requested + FETCH_WATCH_MS; Date.now() < deadline; await new Promise(done => setTimeout(done, FETCH_POLL_MS))) {
    const { fetch: state } = await askList(home);
    if (state.state === "idle" && state.lastFetchedAt && Date.parse(state.lastFetchedAt) >= requested) return state;
  }
  throw new ControlFailure("controller_unreachable", "The home screen's fetch didn't finish within 15 minutes.");
}

/** The path `kiln run` takes for a line, from anywhere. */
const runPath = (line: HomeItem) => join(line.checkout, line.path);

/**
 * The line a command names by the path `kiln run` takes for it, resolved from the folder the
 * command is run in. A path inside a linked worktree names the same line in its main checkout, and
 * a PRD file names its directory's line.
 */
async function lineAt(lines: HomeItem[], given: string, cwd: string, git: string, env: NodeJS.ProcessEnv): Promise<HomeItem> {
  const target = canonical(resolve(cwd, given));
  const targets = new Set([target, ...(target.endsWith("-prd.md") ? [dirname(target)] : [])]);
  let found = lines.filter(line => targets.has(canonical(runPath(line))));
  if (!found.length) {
    // From a linked worktree: the same path from its main checkout.
    const top = await runGit({ git, env }, existingAncestor(target), ["rev-parse", "--show-toplevel"]);
    const listed = await runGit({ git, env }, existingAncestor(target), ["worktree", "list", "--porcelain"]);
    const main = listed.exitCode === 0 ? /^worktree (.+)$/m.exec(listed.stdout)?.[1]?.trim() : undefined;
    if (top.exitCode === 0 && main) {
      const from = canonical(top.stdout.trim());
      const paths = [...targets].filter(one => one === from || one.startsWith(from + sep)).map(one => relative(from, one).split(sep).join("/"));
      found = lines.filter(line => canonical(line.checkout) === canonical(main) && paths.includes(trimSlashes(line.path)));
    }
  }
  if (found.length > 1) throw new ControlFailure("ambiguous_target", `More than one line on the home screen is at ${given}.`, 2);
  if (!found[0]) throw new ControlFailure("target_not_found", `The home screen lists nothing at ${given}. kiln home list gives each line's path.`, 2);
  return found[0];
}

const trimSlashes = (path: string) => path.replace(/[/\\]+$/, "");
function canonical(path: string): string {
  const trimmed = trimSlashes(path) || path;
  try { return realpathSync.native(trimmed); } catch { return trimmed; }
}
function existingAncestor(path: string): string {
  let at = path;
  while (!existsSync(at) && dirname(at) !== at) at = dirname(at);
  return at;
}

/** camelCase keys, and the group names, as the command line's other answers give them: snake_case. */
const toSnake = (key: string) => key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
function snake(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(snake);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [toSnake(key), snake(inner)]));
}

/** A line without the reason the page's panel gives. */
function withoutWhy(one: HomeItem): Omit<HomeItem, "why"> {
  const rest = { ...one };
  delete rest.why;
  return rest;
}

/**
 * `kiln home list`'s `data` (AC-CLI-02): the home list in snake_case, each line with its group,
 * whether this home started it, and its Set aside and Put back controls; the home's own controls
 * for Fetch, the three exits and Keep Kiln open. With no home running, `fetch`, `exit` and each
 * line's `started_here` are null, and `home.reason` says why.
 */
export function projectList(list: HomeList, home: { running: boolean; address?: string; reason?: string }): Record<string, unknown> {
  const problem = list.setAsideProblem;
  // A line outside Finished with no track gives a null one: source material, set aside or not (Kiln Home Find Your Work AC-CLI-01), and
  // a folder Kiln can't start from, which gives its summary and next step; its panel's files and prompt stay on the page (Kiln Home
  // Unrecognized Source Folders AC-CLI-01). The panel's reason and prompt are the page's alone: the command lists no reason (Kiln Home Why Is This Here, Out of Scope).
  const line = (whole: Omit<HomeItem, "why">) => { const one = { ...whole }; delete one.unstartable; return {
    ...(snake(one) as Record<string, unknown>),
    ...(one.group !== "finished" && !one.track ? { track: null } : {}),
    group: toSnake(one.group),
    run_path: runPath(one),
    started_here: home.running ? !!one.startedHere : null,
    waited_for: home.running ? !!one.waitedFor : null,
    controls: [
      { name: "set-aside", available: !problem && one.canSetAside, reason: problem ?? (one.canSetAside ? null : one.group === "setAside" ? "This line is already set aside." : setAsideRefusal(one)), invocation: ["kiln", "home", "set-aside", runPath(one)] },
      { name: "put-back", available: !problem && one.canPutBack, reason: problem ?? (one.canPutBack ? null : "This line isn't set aside."), invocation: ["kiln", "home", "put-back", runPath(one)] },
    ].map(control => ({ ...control, reason: control.available ? null : control.reason })),
  }; };
  const exit = home.running ? list.exit : undefined;
  const groups = Object.fromEntries(GROUPS.map(group => [toSnake(group), list[group].map(one => line(withoutWhy(one)))]));
  return {
    home,
    scope: snake(list.scope), plan: snake(list.plan), counts: snake(list.counts),
    fetch: home.running ? snake(list.fetch) : null,
    exit: exit ? snake(exit) : null,
    ...(problem ? { set_aside_problem: problem } : {}),
    controls: homeControls(home, exit),
    ...groups,
  };
}

/** Fetch, the three exits and Keep Kiln open, each available now or with why not, and its invocation. */
function homeControls(home: { running: boolean; reason?: string }, exit: HomeList["exit"] | undefined): Record<string, unknown>[] {
  const fetch = { name: "fetch", available: true, reason: null, invocation: ["kiln", "home", "fetch"] };
  if (!home.running || !exit) {
    const reason = `${home.reason ?? "No home screen is running here."} There is nothing to exit.`;
    return [fetch,
      ...(["after_current_step", "now", "nothing_working"] as const).map(mode => ({ name: "exit", mode, available: false, reason, stops: [], invocation: null })),
      { name: "keep-open", available: false, reason, invocation: null }];
  }
  // A run this home started that is working, or whose state can't be read, is stopped by either choice (technical design, "The exit page").
  const working = exit.stops.length > 0;
  const waiting = exit.state === "waiting";
  const flag: Record<ExitMode, string[]> = { after_current_step: ["--after-current-step"], now: ["--now"], nothing_working: [] };
  const why: Record<ExitMode, string | null> = {
    after_current_step: !working ? "Nothing this home screen started is working; the one Exit Kiln exits now." : waiting ? "The home screen is already exiting after the current step." : null,
    now: !working ? "Nothing this home screen started is working; the one Exit Kiln exits now." : null,
    nothing_working: working ? "A run this home screen started is working, or Kiln can't read its state: exit after the current step, or now." : null,
  };
  return [fetch,
    ...(["after_current_step", "now", "nothing_working"] as const).map(mode => ({ name: "exit", mode, available: why[mode] === null, reason: why[mode], stops: snake(exit.stops), invocation: ["kiln", "home", "exit", ...flag[mode], "--only-if-status-matches", exit.token] })),
    { name: "keep-open", available: true, reason: null, invocation: ["kiln", "home", "keep-open"] }];
}
