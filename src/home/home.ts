// The home screen (Kiln Requirements Stages AC-HOME-01 to 13; technical design "The Home
// Screen"): `kiln new`, or `kiln` with nothing named, starts a Kiln process with no engine for the
// repository it was run in, or for each repository directly inside a folder that isn't one. It
// serves the view at `/home`, keeps the list current from a cheap fingerprint read every 5
// seconds, and opens each item in a Kiln of its own, started as a child of its terminal. Ctrl+C
// stops the home screen and every Kiln it started. Apart from the plan read, it starts no session
// and changes no run.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import type { Server } from "node:http";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";
import { enumerateWork, privateJson, readWork, type SavedWork } from "../control/private-state.js";
import { probeRun, tellRun, type RunProbe } from "../control/client.js";
import { runGit } from "../engine/git-reads.js";
import { findExecutable } from "../platform/helper-process.js";
import { openBrowser, type BrowserOpening } from "../platform/open-browser.js";
import { activePlanRead, BINDINGS_VERSION, bindingsSettled, readPlanFile, updatePlanFile, type RequirementsPlan } from "../requirements/plan.js";
import { modelDefaultsPath, settingsRevision } from "../models/model-defaults.js";
import { sessionCommand } from "./session-command.js";
import { SECURITY_HEADERS, TOKEN_HEADER } from "../server/local-server.js";
import { takeInstanceLock, viewAddress, PORT_RANGE, type InstanceLockContent } from "../state/instance-lock.js";
import { ensurePrivateDirectory, newToken, prdStateDirectory, stateRoot } from "../state/state-files.js";
import { homeRoute, readPlanForHome, type HomePlanResult, type HomePlanRoute } from "./home-plan.js";
import { ignoredMaterial, LISTING_FILES, savedTimes, uncommittedFiles } from "./source-files.js";
import { homeLineId, linePath, newestFirst, repositoriesIn, runActivity, scanRepository, type HomeItem, type MethodForHome, type RepositoryScan } from "./scan.js";
import { allLines, GROUPS, type Group } from "./place.js";
import { unknown } from "./next-step.js";
import { withUnknownNextStep } from "./why.js";
import { stopLine } from "./stop-line.js";
import { changeSetAside, isSetAside, readSetAside, setAsideStamp } from "./set-aside.js";
import { OriginFetcher, type FetchState } from "./fetch.js";
import { HOME_EXIT_WAITING_ENV, HOME_PID_ENV, HOME_START_TIME_ENV, homeStateDirectory, type HomeMessage } from "./home-link.js";
import { KilnUpdate, type SwitchAnswer } from "../kiln-update.js";
import { keepsBuildingText, staysText, type StaysWhy } from "../kiln-update-text.js";
import { installKilnUpdateRoutes } from "../server/kiln-update-routes.js";
import { startSuccessor, UPDATED_FROM_ENV, type Successor } from "./home-update.js";
import { terminalColors } from "../terminal-output.js";
import type { ExitMode, ExitNotice } from "../engine/engine.js";
import { isProcessLive, processStartTime } from "../platform/process-start-time.js";
import { askToHandOver, buildLine, handsOver, holderLine, isNewerBuild, keepsRunningText, processPlace, waitForEnd, type KilnBuild } from "./hand-over.js";
import type { CommandContext } from "../kiln-command.js";

/** The home list the page shows (Kiln Home Status and Navigation, technical design "The home list"): every line in one group, in the groups' order. */
export interface HomeList extends Record<Group, HomeItem[]> {
  /** `scanning`: the repositories whose first scan hasn't landed yet, while the lines of those that have already show (Kiln Home Next Step AC-NEXT-08). */
  /** `sessionCommand` is the command that starts the person's agent in the repository, for one repository on a path that can be quoted (AC-HOME-06). */
  scope: { kind: "repository" | "folder"; name: string; sharedBranch?: string; sessionCommand?: string; repositories: string[]; nothingFound: string[]; scanning?: string[] };
  /**
   * `failure` says why a read failed or couldn't launch, and beside a wait, why the provider refused it first; `kept`: the lines
   * still use the plan read before. The rest is what the read ran on and why (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-06, AC-ROUTE-04).
   */
  plan: { status: "reading" | "read" | "failed" | "none"; failure?: string; waitsForBilling?: true; kept?: true; reading?: HomePlanRoute } & HomePlanRoute;
  /** How many lines are under Needs you and under Working now, whatever repository filter is chosen. */
  counts: { needsYou: number; working: number };
  /** The fetch of each repository's origin: under way, or when the last finished and which origins couldn't be reached (AC-FETCH-01 to 04). */
  fetch: FetchState;
  /** Set when the set-aside file can't be read: every line shows in its other group, and Set aside and Put back are unavailable. */
  setAsideProblem?: string;
  /** Exit Kiln (AC-EXIT-02 to 06): open or waiting; the token for exactly the runs it stops; those runs; and the working runs it doesn't stop. */
  exit: HomeExit;
  /** Where this home screen runs from and since when (Kiln Home Find Your Work AC-WHERE-01, AC-WHERE-03): only a running home's list carries it. */
  runsFrom?: HomeRunsFrom;
}

/** The home list's `runsFrom` (Kiln Home Find Your Work, technical design "Interfaces"). */
export interface HomeRunsFrom {
  /** The absolute path of the repository or folder the home screen is for. */
  path: string;
  /** The same, with the person's home folder as "~". */
  shown: string;
  /** When this home screen took its place, ISO 8601, UTC. */
  startedAt: string;
}

/** The home list's `exit` (technical design, "The home list"). */
export interface HomeExit {
  state: "open" | "waiting";
  /** Made from the runs the caller was shown as stopping; `POST /api/home/exit` refuses a request whose token no longer matches. */
  token: string;
  /** The runs this home started that are working, waiting for usage, unconfirmed, or whose state can't be read. */
  stops: { id: string; title: string; doing?: { text: string; since?: string }; unreadable?: true; kind?: "working" | "waiting" | "unconfirmed" }[];
  /** Working runs this home didn't start, which keep running (AC-EXIT-03). */
  keepsRunning: { id: string; title: string; doing?: { text: string; since?: string } }[];
}

export interface HomeScope { kind: "repository" | "folder"; path: string; name: string; repositories: { name: string; path: string }[] }

/** How many slow history reads run at once while lines show Checking (Kiln Home Next Step AC-NEXT-08). */
const CHECKS_AT_ONCE = 2;
/** How long a plan read that couldn't launch goes before its accounts are read again, so a sign-in or a subscription starts it; changed settings are noticed at once. */
const PLAN_RECHECK_MS = 60_000;
/** How often the fingerprint is read (technical design, "Keeping the home list current"). */
const FINGERPRINT_MS = 5_000;
const HEARTBEAT_MS = 5_000;
/** How long a Kiln started for an item has to name its port. */
const CHILD_READY_MS = 60_000;
/** How long the home's exit answer and the pages' `exited` event have to go out before the home ends. */
const HOME_EXIT_DELAY_MS = 250;
/** The longest a newer `kiln` waits for an older home that agreed to hand over to end (Kiln One Home Screen AC-ONE-06). */
const HAND_OVER_WAIT_MS = 30_000;
/** How old a run's answer that it isn't working may be when a Ctrl+C acts on it: an older one is asked for again (Kiln Home Find Your Work, technical design "Ctrl+C"). */
const CTRL_C_ANSWER_MS = 250;
/** How long a Ctrl+C asks for before a run with no answer that recent counts as one whose state can't be read. */
const CTRL_C_ASK_MS = 5_000;
/** How long, from the question being printed, a second Ctrl+C counts (RULE-001, seconds). */
export const CTRL_C_WINDOW_MS = 10_000;

/**
 * A path with the person's home folder as "~" (AC-WHERE-01).
 *
 *   shownPath("/home/sam/code/acme", "/home/sam")  // "~/code/acme"
 */
export function shownPath(path: string, home: string | undefined): string {
  if (!home) return path;
  const fromHome = relative(realpathOr(home), realpathOr(path));
  if (fromHome === ".." || fromHome.startsWith(`..${sep}`) || isAbsolute(fromHome)) return path;
  return fromHome ? `~${sep}${fromHome}` : "~";
}

/**
 * The terminal tab's title a home screen sets (AC-WHERE-02): Kiln, what it is for, then how many runs a Ctrl+C there would
 * interrupt, if any. The name loses its control characters, so a folder's name can't carry an escape sequence.
 *
 *   terminalTitle("acme", 2)  // "Kiln · acme · 2 working"
 *   terminalTitle("acme", 0)  // "Kiln · acme"
 */
export function terminalTitle(name: string, interrupts: number): string {
  // eslint-disable-next-line no-control-regex
  return `Kiln · ${name.replace(/[\u0000-\u001f\u007f-\u009f]/g, "")}${interrupts ? ` · ${interrupts} working` : ""}`;
}

/** What the terminal is sent to save its title and set Kiln's, in one write (technical design "Interfaces", the terminal). */
export const titleSaveAndSet = (title: string): string => `\x1b[22;0t\x1b]0;${title}\x07`;
/** What it is sent to set Kiln's title again as the number changes. */
export const titleSet = (title: string): string => `\x1b]0;${title}\x07`;
/** What it is sent at the end: an empty title, then the saved one restored where the terminal keeps one. */
export const TITLE_PUT_BACK = "\x1b]0;\x07\x1b[23;0t";

/** A run a Ctrl+C would interrupt, as the exit page lists it (AC-STOP-01). */
type Interrupted = HomeExit["stops"][number];

/**
 * What a first Ctrl+C prints when it would interrupt runs (AC-STOP-01; the terminal mockup's state 2): each run by name with the
 * exit page's own words for it, then that nothing has stopped and how long a second press counts.
 *
 *   ctrlCQuestion([{ id, title: "Warehouse Pick Lists", doing: { text: "Implementing phase 3", since } }], now)
 *   // "Ctrl+C would interrupt 1 run this home screen started:\n  Warehouse Pick Lists   Implementing phase 3 · 42 min on this step\n…"
 */
export function ctrlCQuestion(named: Pick<Interrupted, "title" | "doing" | "unreadable">[], now: Date, windowMs = CTRL_C_WINDOW_MS): string {
  const width = Math.max(...named.map(one => one.title.length));
  const one = named.length === 1;
  return [`Ctrl+C would interrupt ${named.length} ${one ? "run" : "runs"} this home screen started:`,
    ...named.map(run => `  ${run.title.padEnd(width)}   ${stopLine(run, now)}`),
    `Nothing has stopped. Press Ctrl+C again within ${Math.round(windowMs / 1000)} seconds to stop ${one ? "it" : "them"} and exit.`,
    `To let ${one ? "it finish its" : "each finish its"} current step first, use Exit Kiln on the page.`].join("\n") + "\n";
}

/**
 * What a second Ctrl+C prints as it stops the runs the question named (the terminal mockup's state 3).
 *
 *   interruptingLine(["Warehouse Pick Lists", "Supplier price updates"])  // "Interrupting Warehouse Pick Lists and Supplier price updates…"
 */
export function interruptingLine(titles: string[]): string {
  return `Interrupting ${titles.length <= 1 ? titles.join("") : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)!}`}…`;
}

/** The repository the folder is in, found from any folder inside it, else the folder with the repositories directly inside it (AC-HOME-08, AC-HOME-09). */
export async function homeScope(cwd: string, git: string, env: NodeJS.ProcessEnv): Promise<HomeScope> {
  const context = { git, env };
  const listed = await runGit(context, cwd, ["worktree", "list", "--porcelain"]);
  const first = listed.exitCode === 0 ? /^worktree (.+)$/m.exec(listed.stdout)?.[1] : undefined;
  if (first) {
    const top = await runGit(context, first.trim(), ["rev-parse", "--show-toplevel"]);
    const main = realpathSync.native(resolve(top.exitCode === 0 ? top.stdout.trim() : first.trim()));
    const name = basename(main) || main;
    return { kind: "repository", path: main, name, repositories: [{ name, path: main }] };
  }
  const folder = realpathSync.native(cwd);
  // A linked worktree counts as its main checkout's repository, never as one of its own (AC-HOME-09, AC-HOME-13).
  const repositories = new Map<string, { name: string; path: string }>();
  for (const one of repositoriesIn(folder)) {
    const main = await mainCheckoutOf(context, realpathSync.native(one.path));
    if (!repositories.has(main)) repositories.set(main, { name: basename(main), path: main });
  }
  return { kind: "folder", path: folder, name: basename(folder) || folder, repositories: [...repositories.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

/** The main checkout of the repository a checkout or linked worktree belongs to: the first entry `git worktree list` gives. */
async function mainCheckoutOf(context: { git: string; env: NodeJS.ProcessEnv }, path: string): Promise<string> {
  if (!statSync(join(path, ".git")).isFile()) return path;
  const listed = await runGit(context, path, ["worktree", "list", "--porcelain"]);
  const first = listed.exitCode === 0 ? /^worktree (.+)$/m.exec(listed.stdout)?.[1]?.trim() : undefined;
  if (!first) return path;
  const top = await runGit(context, first, ["rev-parse", "--show-toplevel"]);
  try { return realpathSync.native(resolve(top.exitCode === 0 ? top.stdout.trim() : first)); } catch { return path; }
}

/** What scanning one repository for the home list needs, beyond the repository itself. */
export interface HomeScanOptions {
  onProbe?: (work: SavedWork, probe: RunProbe) => void;
  starting?: (work: SavedWork, since: number) => boolean;
  /** Each repository's installed method plan, by its path (Kiln Home Next Step): a repository absent here has none. */
  methods?: Map<string, MethodForHome>;
  /** `defer` leaves lines needing a slow history read Checking and returns each read in the scan's `checks` (AC-NEXT-08). */
  evidence?: "wait" | "defer";
  /** How each run is probed: the home shares one probe of each run between a rescan's scans and its fingerprint. */
  probe?: ProbeRun;
}

/**
 * One repository's scan for the home list, on its own, so a folder's repositories are scanned side by side and each one's lines
 * show as soon as its own scan lands (AC-HOME-09, Kiln Home Next Step AC-NEXT-08). `onProbe` sees each recorded run's probe, so
 * the home can send each live run its message.
 */
export async function scanForHome(repository: { name: string; path: string }, env: NodeJS.ProcessEnv, git: string, extra: HomeScanOptions = {}): Promise<RepositoryScan> {
  const works = enumerateWork(env).work;
  const aside = readSetAside(stateRoot(env));
  const own = works.filter(work => resolve(work.record.repository.mainCheckoutPath) === repository.path);
  const method = extra.methods?.get(repository.path);
  // The scan asks every run at once as it begins; each answer reaches `onProbe` as it lands, even one the scan didn't wait for,
  // such as a run opened from source material and not yet started, so the scan never waits on a probe to tell a run about the home.
  const asked = new Map<SavedWork, number>();
  const ask = extra.probe ?? timedProbe;
  const starting = extra.starting;
  return scanRepository({ git: { git, env }, repository, works: own, allWorks: works, probe: async work => {
    const { began, result } = ask(work);
    asked.set(work, began);
    const probe = await result;
    extra.onProbe?.(work, probe);
    return probe;
  }, ...(aside.ok ? { setAside: aside.file } : {}), ...(starting ? { starting: (work: SavedWork) => starting(work, asked.get(work) ?? performance.now()) } : {}),
    ...(method ? { method } : {}), ...(extra.evidence ? { evidence: extra.evidence } : {}) });
}

/**
 * One list across the scope's repositories (AC-HOME-09): each line names its repository, and those with nothing found are named.
 * Every repository is scanned at once, and the list is made when all have landed: what `kiln home list` gives with no home running.
 */
export async function buildHomeList(scope: HomeScope, env: NodeJS.ProcessEnv, git: string, plan: HomeList["plan"], extra: HomeScanOptions & { fetch?: FetchState; startedHere?: (line: HomeItem) => boolean; exitState?: HomeExit["state"] } = {}): Promise<HomeList> {
  const scans = await Promise.all(scope.repositories.map(repository => scanForHome(repository, env, git, extra)));
  return composeHomeList(scope, env, scans, plan, { ...extra, fresh: scans });
}

/**
 * The home list from each repository's latest scan, in the scope's order (AC-HOME-09). A repository with no scan yet is named
 * under `scope.scanning`, neither among those with nothing found nor with lines, so the page shows what has landed (AC-NEXT-08).
 * `fresh` are the scans just made: only their runs that worked since being set aside leave Set aside, so a line set aside again
 * since an older scan stays set aside.
 */
export async function composeHomeList(scope: HomeScope, env: NodeJS.ProcessEnv, scanned: (RepositoryScan | undefined)[], plan: HomeList["plan"], extra: { fetch?: FetchState; startedHere?: (line: HomeItem) => boolean; ownedRuns?: () => Map<string, OwnedRun>; ended?: Pick<ReadonlySet<string>, "has">; exitState?: HomeExit["state"]; fresh?: RepositoryScan[] } = {}): Promise<HomeList> {
  const root = stateRoot(env);
  const aside = readSetAside(root);
  const scans = scanned.filter((one): one is RepositoryScan => !!one);
  const scanning = scope.repositories.filter((_, index) => !scanned[index]).map(one => one.name);
  const shared = new Set(scans.map(scan => scan.sharedBranch));
  const items = scans.flatMap(scan => scan.items);
  // A set-aside line that starts working, worked since, or is finished is no longer set aside; one that waits for the person stays set aside (AC-ASIDE-04).
  if (aside.ok) {
    const remove = [...items.filter(line => (line.group === "workingNow" || line.group === "finished") && isSetAside(aside.file, line.checkout, line.path)).map(line => ({ checkout: line.checkout, path: line.path })), ...(extra.fresh ?? []).flatMap(scan => scan.workedSinceAside)];
    if (remove.length) await changeSetAside(root, { remove });
  }
  const exitState = extra.exitState ?? "open";
  // Ownership belongs to this publication. Scans are reused even after a child has ended.
  const owned = extra.ownedRuns?.();
  const { lines, exit } = ownedLines(items, line => !!owned?.has(line.id) || !!extra.startedHere?.(line), exitState, owned, extra.ended);
  const groups = Object.fromEntries(GROUPS.map(group => [group, lines.filter(line => line.group === group).sort(group === "finished" ? newestMerge : newestFirst)])) as Record<Group, HomeItem[]>;
  const only = [...shared][0];
  const command = sessionCommand(scope.path);
  return {
    scope: { kind: scope.kind, name: scope.name, ...(shared.size === 1 && only && !scanning.length ? { sharedBranch: only } : {}), ...(scope.kind === "repository" && command ? { sessionCommand: command } : {}), repositories: scope.repositories.map(one => one.name), nothingFound: scans.filter(scan => !scan.items.length).map(scan => scan.name), ...(scanning.length ? { scanning } : {}) },
    plan, ...groups, counts: { needsYou: groups.needsYou.length, working: groups.workingNow.length }, fetch: extra.fetch ?? { state: "idle", unreachable: [] },
    ...(aside.ok ? {} : { setAsideProblem: aside.problem }), exit,
  };
}

/** The lines marked with the runs this home started, and with those a waiting home waits for, beside the exit they give. */
function ownedLines(items: HomeItem[], startedHere: (line: HomeItem) => boolean, exitState: HomeExit["state"], owned?: ReadonlyMap<string, OwnedRun>, ended?: Pick<ReadonlySet<string>, "has">): { lines: HomeItem[]; exit: HomeExit } {
  const lines = items.map(item => {
    const line = { ...item };
    delete line.startedHere;
    delete line.waitedFor;
    return startedHere(item) ? { ...line, startedHere: true as const } : line;
  });
  const exit = homeExit(lines, exitState, owned, ended);
  // Each run the waiting home waits for says on its line that the home screen exits after this (AC-EXIT-05).
  if (exitState === "waiting") for (const line of lines) if (line.startedHere && exit.stops.some(one => one.id === line.id)) line.waitedFor = true;
  return { lines, exit };
}

/**
 * What Exit Kiln stops (AC-EXIT-02, AC-EXIT-03; technical design, "The exit page"): the runs this
 * home started that are under Working now or go on with a step while they wait for the person, and
 * those it started whose state can't be read, or whose session its Kiln can't check, which count as
 * working; the working runs it didn't start keep running. The token is made from exactly
 * the runs it stops, so a press against a list that has changed is refused.
 *
 * `owned`: this home's live runs. A run's latest answer decides whether it is stopped, over a line that a slow or failed scan
 * left behind. `ended`: lines of runs this home started that have ended since their repository was last scanned.
 *
 *   homeExit(lines, "open").stops  // [{ id: "…", title: "Store credit", doing: { text: "Implementing phase 3", since: "…" } }]
 */
export function homeExit(lines: HomeItem[], state: HomeExit["state"], owned: ReadonlyMap<string, OwnedRun> = new Map(), ended: Pick<ReadonlySet<string>, "has"> = new Set<string>()): HomeExit {
  const doing = (line: HomeItem) => {
    const step = line.state && (line.state.kind === "working" || line.state.kind === "usage_limit" || line.state.kind === "unconfirmed") ? line.state : line.goingOn;
    const kind = line.state?.kind === "unconfirmed" ? "unconfirmed" as const : line.state?.kind === "usage_limit" ? "waiting" as const : undefined;
    return step ? { doing: { text: step.words, ...(step.since ? { since: step.since } : {}) }, ...(kind ? { kind } : {}) } : {};
  };
  // A run still starting can't answer yet: it counts as a run whose state can't be read.
  const unread = (line: HomeItem) => line.state?.kind === "unreadable" || !!line.starting;
  const byId = new Map<string, Interrupted>();
  for (const line of lines) {
    const run = owned.get(line.id);
    const stop = run?.activity ? interruptedRun(run, line.title)
      : line.startedHere && (line.group === "workingNow" || line.state?.kind === "unconfirmed" || line.goingOn || unread(line)) ? { id: line.id, title: line.title, ...(unread(line) ? { unreadable: true as const } : doing(line)) } : undefined;
    if (stop) byId.set(line.id, stop);
  }
  const listed = new Set(lines.map(line => line.id));
  for (const run of owned.values()) {
    const stop = listed.has(run.id) ? undefined : interruptedRun(run);
    if (stop) byId.set(run.id, stop);
  }
  const stops = [...byId.values()];
  const keepsRunning = lines.filter(line => !line.startedHere && !ended.has(line.id) && (line.group === "workingNow" || line.goingOn)).map(line => ({ id: line.id, title: line.title, ...doing(line) }));
  const token = createHash("sha256").update(JSON.stringify(stops.map(one => one.id).sort())).digest("base64url").slice(0, 22);
  return { state, token, stops, keepsRunning };
}

/** The agents a plan read can run on. */
function planTools(env: NodeJS.ProcessEnv): { claude: string; codex?: string; cursor?: string; antigravity?: string } {
  const codex = findExecutable("codex", env);
  const cursor = findExecutable("agent", env);
  const antigravity = findExecutable("agy", env);
  return { claude: findExecutable("claude", env) ?? "claude", ...(codex ? { codex } : {}), ...(cursor ? { cursor } : {}), ...(antigravity ? { antigravity } : {}) };
}

/**
 * Each repository's installed method plan as already saved, with no read started (`kiln home list` with no home running), and
 * the plans saved for earlier methods (Kiln Home Next Step AC-NEXT-07).
 */
export async function knownMethods(scope: HomeScope, env: NodeJS.ProcessEnv, homeState: string): Promise<{ methods: Map<string, MethodForHome>; plan: HomeList["plan"] }> {
  const tools = planTools(env);
  const methods = new Map<string, MethodForHome>();
  const retained = retainedPlans(env);
  const results: HomePlanResult[] = [];
  for (const repository of scope.repositories) {
    const read = await readPlanForHome({ repository: repository.path, tools, env, homeState, signal: new AbortController().signal, knownOnly: true, fallbackPlans: true }).catch(() => undefined);
    if (read) results.push(read);
    methods.set(repository.path, read?.plan ? { status: "read", plan: read.plan, retained } : { status: "unavailable", retained });
  }
  return { methods, plan: planLine(results) };
}

/**
 * One line for the scope's reads: a failed read first, then a wait for billing, then read, each with what that read ran on and why
 * (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-06). Its reason is that read's own, never an older failure saved for another method (AC-PLAN-05).
 */
export function planLine(results: HomePlanResult[], active?: HomePlanRoute): HomeList["plan"] {
  const about = ({ agent, ranOn, fallback, claudeCodeMissing, substituteSlot, savedPrimary }: HomePlanResult): HomePlanRoute => ({ ...(agent ? { agent } : {}), ...(ranOn ? { ranOn } : {}), ...(fallback ? { fallback } : {}), ...(claudeCodeMissing ? { claudeCodeMissing } : {}), ...(substituteSlot ? { substituteSlot } : {}), ...(savedPrimary ? { savedPrimary } : {}) });
  const said = (one: HomePlanResult) => ({ ...(one.failure ? { failure: one.failure } : {}), ...(one.plan ? { kept: true as const } : {}), ...about(one) });
  const busy = results.find(one => one.outcome === "busy");
  const reading = active ?? (busy ? about(busy) : undefined);
  const failed = results.find(one => !one.waitsForBilling && (one.failure || one.outcome === "failed"));
  if (failed) return { status: "failed", ...said(failed), ...(reading ? { reading } : {}) };
  const waiting = results.find(one => one.waitsForBilling);
  if (waiting) return { status: "none", waitsForBilling: true, ...said(waiting), ...(reading ? { reading } : {}) };
  if (reading) return { status: "reading", ...reading };
  const read = results.filter(one => one.plan);
  if (!read.length) return { status: "none" };
  return { status: "read", ...about(read.find(one => one.fallback || one.claudeCodeMissing) ?? read[0]!) };
}

/**
 * Whether a repository's plan result stays as it was rather than taking `result`: a retry of a held read that the wait to exit
 * held before it launched learned nothing, so the reason it was held for, or its wait for billing, stays on the page (AC-READING-03).
 *
 *   keepsEarlierResult({ outcome: "metered", waitsForBilling: true, held: true }, { outcome: "unavailable", held: true }, false)  // true
 */
export function keepsEarlierResult(earlier: HomePlanResult | undefined, result: HomePlanResult, mayStart: boolean): boolean {
  // Held with nothing to say: no plan, or only the plan already kept beside the read (`beside` in home-plan.ts).
  const learnedNothing = !!result.held && !result.failure && !result.waitsForBilling && (result.outcome === "unavailable" || result.outcome === "known" && !!earlier?.plan);
  return learnedNothing && !mayStart && !!earlier?.held && earlier.outcome !== "busy";
}

/** Every plan saved on this computer, for any agent and method. */
export function retainedPlans(env: NodeJS.ProcessEnv): RequirementsPlan[] {
  return Object.values(readPlanFile(dirname(modelDefaultsPath(env))).plans).flatMap(plans => Object.values(plans));
}

/** Finished lines, the newest merge first (AC-DONE-01). */
const newestMerge = (a: HomeItem, b: HomeItem) => (b.finished?.landedAt ? Date.parse(b.finished.landedAt) : 0) - (a.finished?.landedAt ? Date.parse(a.finished.landedAt) : 0);

/** The folders the home lists lines from. */
const LISTED_FOLDERS = ["source-material", "docs/prds", "docs/changes", "docs/initiatives"];

/** One repository's part of the fingerprint: its refs, its worktrees, and each worktree's files in the folders it lists that Git has no commit for, each with when it was last saved. */
export async function repositoryPrint(repository: { path: string }, env: NodeJS.ProcessEnv, git: string): Promise<string> {
  const context = { git, env };
  const reads = await Promise.all([
    ["for-each-ref", "--format=%(refname) %(objectname)", "refs/heads/", "refs/remotes/origin/"],
    ["worktree", "list", "--porcelain"],
  ].map(args => runGit(context, repository.path, args)));
  const here = realpathOr(repository.path);
  const others = [...reads[1]!.stdout.matchAll(/^worktree (.+)$/gm)].map(match => match[1]!).filter(path => realpathOr(path) !== here);
  // Saving a file that already had changes leaves its status as it was, so its time counts too (Kiln Home Find Your Work AC-RECENT-01).
  const saved = await Promise.all([repository.path, ...others].map(async worktree => {
    const [uncommitted, unseen] = await Promise.all([uncommittedFiles(context, worktree, LISTED_FOLDERS), ignoredMaterial(context, worktree, LISTING_FILES)]);
    return JSON.stringify([...uncommitted, ...unseen.map(file => ({ status: "!!", file }))].map(({ status, file }) => [status, file, savedTimes(worktree, [file])[0] ?? null]));
  }));
  return [...reads.map(read => read.stdout), ...saved].join("");
}

function realpathOr(path: string): string {
  try { return realpathSync.native(path); } catch { return resolve(path); }
}

/**
 * A cheap read that changes whenever the list could: each repository's refs and the status of the folders it lists, Kiln's records,
 * each running Kiln's state. Every repository is read at once. `parts` are each repository's part already taken, as a rescan takes
 * each one just before that repository's scan; `probe` is how each live run is asked, shared with the scans it fingerprints.
 */
async function fingerprint(scope: HomeScope, env: NodeJS.ProcessEnv, git: string, given: { parts?: Promise<string>[]; probe?: ProbeRun } = {}): Promise<string> {
  const root = stateRoot(env);
  const works = enumerateWork(env).work;
  // The files are read before anything is awaited, so they are never newer than the scans this fingerprint is taken for.
  const stamps = works.map(work => ["prd.json", "instance.lock"].map(file => { try { return `${work.directory}/${file}:${statSync(join(work.directory, file)).mtimeMs}`; } catch { return `${work.directory}/${file}:-`; } }).join(""));
  let plan = "";
  try { plan = String(statSync(join(root, "requirements-plan.json")).mtimeMs); } catch { /* No plan file yet. */ }
  // A change made by another home screen or by a command shows (Set Aside).
  const aside = setAsideStamp(root);
  const live = works.map(work => existsSync(join(work.directory, "instance.lock")));
  const ask = given.probe ?? timedProbe;
  // Every live run is asked at once, up to two seconds each, and hashed in order.
  const [parts, probes] = await Promise.all([Promise.all(given.parts ?? scope.repositories.map(one => repositoryPrint(one, env, git))), Promise.all(works.map((work, index) => live[index] ? ask(work).result : undefined))]);
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  works.forEach((_, index) => {
    hash.update(stamps[index]!);
    // A live run's state and its `line`: new words rebuild the list even when the state hasn't changed, and the clock alone never does.
    // Whether it follows a live home too: when the home a run followed is gone, this home rebuilds and tells the run about itself (One Tab).
    const probe = probes[index];
    if (probe) hash.update(`${probe.state}\0${JSON.stringify(probe.line ?? null)}\0${probe.followsHome ?? "-"}`);
  });
  hash.update(plan).update(aside);
  return hash.digest("hex");
}

interface TimedProbe { began: number; result: Promise<RunProbe> }
type ProbeRun = (work: SavedWork) => TimedProbe;

function timedProbe(work: SavedWork): TimedProbe {
  return { began: performance.now(), result: probeRun(work) };
}

/** How long a live run's last answer stands while its Kiln is too slow to answer again. */
export const SLOW_RUN_HOLD_MS = 30_000;

/**
 * A run's answer as its line is placed. A Kiln at the same address that gives no readable answer
 * this time, usually one too busy to answer within the probe's deadline, is slow, not unreadable:
 * its last readable answer stands for `SLOW_RUN_HOLD_MS`, so a busy run's line doesn't flip between
 * its state and "Kiln can't read its state" on every probe. Past that, or from a Kiln at another
 * address, the answer is taken as it is. Only lines are placed this way: Ctrl+C and the exit list go by each answer.
 *
 *   steadyProbe({ at: 0, probe: { state: "waiting_for_you", address: a } }, { state: "unreadable", address: a }, 5_000)
 *   // { state: "waiting_for_you", address: a }
 */
export function steadyProbe(last: { at: number; probe: RunProbe } | undefined, answered: RunProbe, now: number): RunProbe {
  const slow = answered.state === "unreadable" && !!answered.address && last?.probe.address === answered.address && now - last.at < SLOW_RUN_HOLD_MS;
  return slow ? last!.probe : answered;
}

/** Each run's scan and fingerprint share both the answer and the time the probe began. */
function probeOnce(ask: ProbeRun = timedProbe): ProbeRun {
  const asked = new Map<string, TimedProbe>();
  return work => { let probe = asked.get(work.directory); if (!probe) asked.set(work.directory, probe = ask(work)); return probe; };
}

/**
 * The line `kiln new` prints before it reads the repositories, so a slow read isn't taken for a hang.
 *
 *   startingLine({ kind: "folder", name: "acme", repositories: [a, b], … }, "1.5.1")  // "Kiln 1.5.1 · reading 2 repositories in acme…"
 *   startingLine({ kind: "repository", name: "acme", … })                               // "Kiln · reading acme…"
 */
export function startingLine(scope: HomeScope, version?: string): string {
  const count = scope.repositories.length;
  const what = scope.kind === "folder" ? `${count} ${count === 1 ? "repository" : "repositories"} in ${scope.name}` : scope.name;
  return `Kiln${version ? ` ${version}` : ""} · reading ${what}…`;
}

/**
 * `readyAt`: when its view answered, as `performance.now()` reads, so its controller is serving (until then the run is starting).
 * `answer`: the run's answer to the probe that began last.
 */
interface Child { process: ChildProcess; item: HomeItem; stateDirectory: string; readyAt?: number; lastWork?: SavedWork; answer?: { began: number; probe: RunProbe } }

const childIsLive = (child: { process: Pick<ChildProcess, "exitCode" | "signalCode"> }): boolean =>
  child.process.exitCode === null && child.process.signalCode === null;

/** A live run this home started that has a line of its own. `activity` is absent until it has been asked, and `work` when its record can't be read. */
interface OwnedRun { id: string; title: string; work?: SavedWork; activity?: Pick<ReturnType<typeof runActivity>, "state" | "doing" | "goingOn"> }

/** The run as Ctrl+C and Exit Kiln name it, or undefined when neither would interrupt it (AC-STOP-01). */
function interruptedRun({ id, title: opened, activity }: OwnedRun, title = opened): Interrupted | undefined {
  if (activity?.state === "unreadable") return { id, title, unreadable: true };
  const step = activity?.doing ?? activity?.goingOn;
  if (!step) return undefined;
  const { words, since } = step;
  const kind = activity?.state === "unconfirmed" ? "unconfirmed" as const : activity?.doing?.kind === "usage_limit" ? "waiting" as const : undefined;
  return { id, title, doing: { text: words, ...(since ? { since } : {}) }, ...(kind ? { kind } : {}) };
}

/** A live child's saved line, including an unreadable record for work known to have a line of its own. */
function readOwnedRun(root: string, child: Child): OwnedRun | undefined {
  const { title } = child.item;
  let work: SavedWork;
  try { work = readWork(root, child.stateDirectory); }
  catch (error) {
    const known = child.lastWork?.record;
    // The missing-file case also occurs when a legacy record is present but its migration
    // evidence is missing. Only an actually absent record can be treated as never saved.
    if (!runActivity(known, undefined).ownLine && (error as NodeJS.ErrnoException).code === "ENOENT") {
      try { lstatSync(join(child.stateDirectory, "prd.json")); }
      catch (missing) { if ((missing as NodeJS.ErrnoException).code === "ENOENT") return undefined; }
    }
    return { id: homeLineId(child.item.checkout, linePath(known, known?.prdDirectory ?? child.item.path)), title, activity: { state: "unreadable" } };
  }
  child.lastWork = work;
  if (!runActivity(work.record, undefined).ownLine) return undefined;
  return { id: homeLineId(child.item.checkout, linePath(work.record, work.record.prdDirectory ?? child.item.path)), title, work,
    ...(child.answer ? { activity: runActivity(work.record, child.answer.probe) } : {}) };
}

/**
 * What a list build asks to learn whether this home was still starting `work`'s run at any moment since `since`,
 * a `performance.now()` reading: one of `children`, the runs it spawned, is that run, hasn't ended, and hadn't
 * answered by then (AC-GROUP-05). `children` is read at each question, never when this is called: a build asks with
 * the time a probe began, once that probe finds the run unreadable. Read as the build begins, a run spawned while
 * the build was under way would be missed; read only after the probe, so would one that answered just after it.
 *
 *   startingRuns(children)(work, probeBegan)  // true
 */
export function startingRuns(children: Iterable<{ process: Pick<ChildProcess, "exitCode" | "signalCode">; stateDirectory: string; readyAt?: number }>): (work: SavedWork, since: number) => boolean {
  return (work, since) => {
    for (const child of children) {
      if (child.stateDirectory === work.directory && childIsLive(child) && (child.readyAt === undefined || child.readyAt >= since)) return true;
    }
    return false;
  };
}

/**
 * `kiln new`, or `kiln` with no arguments (AC-HOME-01). Returns the exit code.
 *
 *   await runHome(context)  // 130 after Ctrl+C
 */
export async function runHome(context: CommandContext, options: { viewDirectory?: string; kilnCommand?: string[]; childEnv?: NodeJS.ProcessEnv; version?: string; build?: KilnBuild; handOverWaitMs?: number; handOverAskMs?: number; planRecheckMs?: number; platform?: NodeJS.Platform; kilnUpdate?: KilnUpdate; startSuccessor?: typeof startSuccessor } = {}): Promise<number> {
  // A home screen Update Kiln started, in the place of one on this version (technical design, "The Home Screen Starts Again").
  const updatedFrom = context.env[UPDATED_FROM_ENV] || undefined;
  const git = findExecutable("git", context.env);
  if (!git) { context.stderr.write("kiln: git isn't on the PATH.\n"); return 1; }
  const scope = await homeScope(context.cwd, git, context.env);
  const root = stateRoot(context.env);
  const directory = homeStateDirectory(context.env, scope.path);
  ensurePrivateDirectory(directory);
  const tokenFile = join(directory, "token");
  if (!existsSync(tokenFile)) writeFileSync(tokenFile, newToken(), { mode: 0o600 });
  const token = readFileSync(tokenFile, "utf8").trim();
  const range = context.env.KILN_PORT_RANGE ? (() => { const [first, last] = context.env.KILN_PORT_RANGE!.split("-").map(Number); return { first: first!, last: last! }; })() : PORT_RANGE;
  // The build this home records in its lock, so a newer Kiln knows it is older and that it hands over (Kiln One Home Screen).
  // On Windows a run shares its home's console, so closing that window after a hand-over would end it: a home there never hands over.
  const record = options.build ? { home: { version: options.build.version, ...(options.build.build ? { build: options.build.build } : {}), handsOver: process.platform === "win32" ? 0 as const : 1 as const } } : {};
  let lock = await takeInstanceLock(root, directory, { range, ...record });
  const open = context.openBrowser ?? ((address: string, signal?: AbortSignal): Promise<BrowserOpening> =>
    context.env.KILN_NO_BROWSER === "1" ? Promise.resolve({ kind: "opened" }) : openBrowser(address, context.env, process.platform, signal));
  // A newer build takes over from an older home that can hand over (AC-ONE-02); one that can't, or won't, opens (AC-ONE-04, AC-ONE-05).
  let tookOver: { from: string; keepsRunning: string[] } | undefined;
  let refusal: string | undefined;
  const theirs = !lock.taken && lock.reason === "already_running" ? handsOver(lock.holder) : undefined;
  if (!lock.taken && lock.reason === "already_running" && options.build && theirs && isNewerBuild(options.build, theirs)) {
    const holder = lock.holder;
    const from = buildLine(theirs);
    const answer = await askToHandOver(lock.port, token, { by: buildLine(options.build), pid: process.pid, from: { pid: holder.pid, processStartTime: holder.processStartTime } }, options.handOverAskMs);
    // Released once its process has ended or its lock no longer names it: it releases the lock only after closing its server.
    const holds = async () => await isProcessLive(holder.pid, holder.processStartTime) && readLockHolder(directory)?.pid === holder.pid;
    // A home that went while it was asked, as when another `kiln` took over first, is no failure: take the lock again (AC-ONE-07).
    if (answer.kind === "failed" && await holds()) {
      context.stderr.write(`kiln: Kiln's home screen for ${scope.name}, from Kiln ${from} (process ${holder.pid}), didn't hand over to this Kiln: ${answer.reason.replace(/\.$/, "")}. It and its runs carry on as they were.\n`);
      return 1;
    }
    if (answer.kind === "refused") refusal = answer.code === "exit_waiting" ? "It is waiting to exit after the current step, so it doesn't hand over to this Kiln. Run kiln again once it has exited." : "It is exiting, so it doesn't hand over to this Kiln. Run kiln again once it has exited.";
    else {
      if (answer.kind === "accepted") context.stdout.write(`Taking over ${scope.name}'s home screen from Kiln ${from}…\n`);
      if (!await waitForEnd(holds, options.handOverWaitMs ?? HAND_OVER_WAIT_MS)) {
        context.stderr.write(`kiln: Kiln's home screen for ${scope.name}, from Kiln ${from}, agreed to hand over but still holds its place after ${(options.handOverWaitMs ?? HAND_OVER_WAIT_MS) / 1000} seconds (process ${holder.pid}). This Kiln started nothing.\n`);
        return 1;
      }
      // Another `kiln` asked first: it takes the place, and this one opens it, without asking it to hand over (AC-ONE-07).
      if (answer.kind === "handing_over" && answer.to !== undefined) {
        const to = answer.to;
        await waitForEnd(async () => isRunning(to) && readLockHolder(directory)?.pid !== to, options.handOverWaitMs ?? HAND_OVER_WAIT_MS);
      }
      lock = await takeInstanceLock(root, directory, { range, ...record });
      if (lock.taken && answer.kind === "accepted") tookOver = { from, keepsRunning: answer.keepsRunning };
    }
  }
  if (!lock.taken) {
    if (lock.reason === "already_running") {
      // A `kiln` for the same scope that doesn't take over opens the running one's address, and says which Kiln it is and where (AC-ONE-05).
      const address = viewAddress(lock.port, "home");
      // Started by Update Kiln, the page it would open is already open on the home that stayed.
      if (!updatedFrom) await open(address);
      context.stdout.write(`Kiln's home screen for ${scope.name} is already running at ${address}\n${holderLine(lock.holder, await processPlace(lock.holder.pid, context.env))}\n${refusal ? `${refusal}\n` : ""}`);
      return 0;
    }
    context.stderr.write(lock.reason === "port_in_use" ? `kiln: port ${lock.port}, kept for this home screen, is in use by another program.\n` : `kiln: every port from ${range.first} to ${range.last} is in use.\n`);
    return 1;
  }

  // Reading a folder of many repositories takes a while before the address can be printed; say so first.
  context.stdout.write(`${startingLine(scope, options.version)}\n`);
  // Where this home screen runs from and since when, on its page and in `kiln status` (Kiln Home Find Your Work AC-WHERE-01, AC-WHERE-03).
  const runsFrom: HomeRunsFrom = { path: scope.path, shown: shownPath(scope.path, context.env.HOME || homedir()), startedAt: new Date().toISOString() };
  // Kiln's own updates (Kiln Update Notice): the check, the terminal notice, the strip's state and Update Kiln.
  const runningVersion = options.build?.version;
  const update = options.kilnUpdate ?? (options.build ? new KilnUpdate({ version: options.build.version, build: options.build.build, env: context.env, where: "home", write: line => context.stdout.write(`${line}\n`), amber: terminalColors(context.stdout, context.env).amber }) : undefined);

  const abort = new AbortController();
  const children = new Set<Child>();
  const streams = new Set<SSEStreamingApi>();
  // The home reads each repository's plan as it opens, so the first list it serves already says so (AC-PLAN-03).
  let plan: HomeList["plan"] = { status: "reading" };
  // The home's identity, which each run it starts carries in its environment and each message names (One Tab).
  const homeStart = await processStartTime(process.pid).catch((error: unknown) => {
    context.stderr.write(`kiln: couldn't read this home screen's process start time, so runs won't show All work or the counts: ${error instanceof Error ? error.message : String(error)}\n`);
    return undefined;
  });
  // Each repository's origin, fetched in the background whenever the page is shown (AC-FETCH-01): the list never waits for it.
  // The fetch state the page has been told. A list build reports this one, never the fetcher's own: a build that began before
  // the fetch finished would otherwise say origin was fetched over a scan missing what the fetch found.
  let shownFetch: FetchState = { state: "idle", unreachable: [] };
  const fetcher = new OriginFetcher({ git, env: context.env, signal: abort.signal }, scope.repositories, state => {
    const show = () => { shownFetch = state; list = { ...list, fetch: state }; publish(); };
    // Once the fetch finishes, the list is rebuilt from a scan begun after it before the page says origin was fetched. Always,
    // not only when the fingerprint changed: a check already under way may have taken the new fingerprint without its list landing yet.
    if (state.state === "idle") void rescan().catch(() => undefined).then(show);
    else show();
  });
  // Exit Kiln (AC-EXIT-04 to 07): open, or waiting to exit after the current step; and once it exits, its notice.
  let exitState: HomeExit["state"] = "open";
  let exitVia: ExitNotice["via"] = "browser";
  let exitNotice: ExitNotice | undefined;
  // Handing over to a newer Kiln (Kiln One Home Screen): its version line and process, once this home has agreed.
  // `toSuccessor`: to the newer home screen Update Kiln started in this one's terminal (Kiln Update Notice).
  let handOver: { by: string; pid: number; toSuccessor: boolean } | undefined;
  // The newer home screen Update Kiln started, until it takes over or ends.
  let successor: Successor | undefined;
  /**
   * After Update Kiln installed `version` (from this home's page or a run's), starts the home screen again on it by the
   * hand-over, or says why it stays (Kiln Update Notice AC-UPD-08, AC-UPD-10; technical design, "The Home Screen Starts Again").
   */
  const startAgainOn = (version: string, via: "home" | "run"): SwitchAnswer => {
    const installed = `✓ Kiln ${version} installed${via === "run" ? " from a run's page" : ""}.`;
    const stays = (why: StaysWhy, reason?: string): SwitchAnswer => {
      update!.staysOn(version, why, reason);
      update!.say(`${installed} ${staysText(why, runningVersion!, reason)}`);
      return { stays: { why, ...(reason ? { reason } : {}), running: runningVersion! } };
    };
    if (successor) { update!.restarting(version); return { restarting: true }; }
    if (stopping || exitNotice) return stays("exiting");
    if (exitState === "waiting") return stays("exit_waiting");
    if (handOver) return stays("failed", "another Kiln is already taking its place");
    if ((options.platform ?? process.platform) === "win32") return stays("no_hand_over");
    const globalPackage = update!.installedPackage;
    if (!globalPackage) return stays("failed", "Kiln couldn't find npm's global Kiln package");
    update!.restarting(version);
    update!.say(`${installed} Starting the home screen again on ${version}.`);
    const started = (options.startSuccessor ?? startSuccessor)(globalPackage, { cwd: context.cwd, env: context.env, from: runningVersion!, stderr: context.stderr });
    successor = started;
    void started.exited.then(({ code, lastError }) => {
      if (handOver?.toSuccessor) return;
      // It ended without taking this home's place: this home carries on as it was (AC-UPD-10).
      successor = undefined;
      const why: StaysWhy = stopping || exitNotice ? "exiting" : exitState === "waiting" ? "exit_waiting" : "failed";
      update!.staysOn(version, why, why === "failed" ? lastError ?? `it ended with code ${code}` : undefined);
      update!.say(staysText(why, runningVersion!, why === "failed" ? lastError ?? `it ended with code ${code}` : undefined));
    });
    return { restarting: true };
  };
  if (update) update.onInstalled = version => { startAgainOn(version, "home"); };
  // Set once Ctrl+C or a signal began stopping the home: it then hands over to no one.
  let stopping = false;
  let finishHome!: (code: number) => void;
  const stopped = new Promise<number>(done => { finishHome = done; });
  // The runs it started that were still running when it handed over, for its last terminal line.
  let handedOver: string[] | undefined;
  const liveChildren = () => [...children].filter(childIsLive);
  const ownedRuns = () => new Map<string, OwnedRun>(liveChildren().flatMap(child => {
    const run = readOwnedRun(root, child);
    return run ? [[run.id, run]] : [];
  }));
  const starting = startingRuns(children);
  // Lines of runs this home started that ended after their repository was last scanned, by id, with their checkout.
  const ended = new Map<string, { checkout: string }>();
  /**
   * The exit list and the title follow the runs themselves, not only the scans that place their lines: a run that ends, starts
   * or stops working shows at once, even when its repository's refresh is slow or fails (Kiln Home Find Your Work AC-WHERE-02).
   * Everything else on the list stays as the last scans gave it.
   */
  const refreshExit = () => {
    if (abort.signal.aborted || exitNotice || handOver) return;
    const owned = ownedRuns();
    const { lines, exit } = ownedLines(allLines(list), line => owned.has(line.id), exitState, owned, ended);
    const groups = Object.fromEntries(GROUPS.map(group => [group, lines.filter(line => line.group === group)])) as Record<Group, HomeItem[]>;
    list = { ...list, ...groups, exit };
    publish();
  };
  // Each run's last readable answer, by its state directory, for the probes it is too slow to answer (steadyProbe).
  const readable = new Map<string, { began: number; at: number; probe: RunProbe }>();
  /** A run's answer as it is: what Ctrl+C, the exit list and the title go by, where a run that may be working must never pass as quiet. */
  const askRun: ProbeRun = work => {
    const { began, result } = timedProbe(work);
    return { began, result: result.then(answered => {
      const kept = readable.get(work.directory);
      if (answered.state === "not_running") readable.delete(work.directory);
      else if (answered.state !== "unreadable" && (!kept || began >= kept.began)) readable.set(work.directory, { began, at: performance.now(), probe: answered });
      const child = liveChildren().find(one => one.stateDirectory === work.directory);
      if (!child) return answered;
      // The controller lock can be missing while a process we started is still alive.
      const probe: RunProbe = answered.state === "not_running" ? { state: "unreadable" } : answered;
      if (!child.answer || began >= child.answer.began) {
        const said = (one: RunProbe | undefined) => one && JSON.stringify(runActivity(work.record, one));
        const changed = said(child.answer?.probe) !== said(probe);
        child.answer = { began, probe };
        if (changed) refreshExit();
      }
      return probe;
    }) };
  };
  /** A run's answer as its line is placed: a briefly slow run keeps its last answer, so its line doesn't flicker (steadyProbe). */
  const placeRun: ProbeRun = work => {
    const { began, result } = askRun(work);
    return { began, result: result.then(answered => steadyProbe(readable.get(work.directory), answered, performance.now())) };
  };
  const childEnded = (child: Child) => {
    children.delete(child);
    const id = readOwnedRun(root, child)?.id;
    if (id) ended.set(id, { checkout: child.item.checkout });
    refreshExit();
    void rescan().catch(() => undefined);
  };
  // Each repository's installed method plan: being read until the home's own read of it ends (Kiln Home Next Step).
  const methods = new Map<string, MethodForHome>(scope.repositories.map(one => [one.path, { status: "reading" }]));
  // The slow history reads lines wait on, by repository: run a few at a time after the lines are shown, each settling its line on
  // the next scan (AC-NEXT-08). A repository's newer scan replaces its older one's: a read already run for the same commit is a cache hit.
  const pendingChecks = new Map<string, (() => Promise<void | false>)[]>();
  let checking = 0;
  let checksSettled: ReturnType<typeof setTimeout> | undefined;
  // Until the home has its rescan, a read that lands only marks that one is owed.
  const afterChecks: { scan?: () => void } = {};
  let owedScan = false;
  const nextCheck = () => { for (const queue of pendingChecks.values()) if (queue.length) return queue.shift(); return undefined; };
  const runChecks = () => {
    if (abort.signal.aborted) return;
    for (let check = checking < CHECKS_AT_ONCE ? nextCheck() : undefined; check; check = checking < CHECKS_AT_ONCE ? nextCheck() : undefined) {
      checking++;
      void check().catch(() => undefined).then(changed => {
        checking--;
        // One scan once a batch of reads lands, not one per read; a read that found nothing changed needs none.
        if (changed !== false && !abort.signal.aborted) {
          clearTimeout(checksSettled);
          checksSettled = setTimeout(() => { if (afterChecks.scan) afterChecks.scan(); else owedScan = true; }, 50);
        }
        runChecks();
      });
    }
  };
  const listeners = new Set<() => void>();
  // The terminal tab's title (AC-WHERE-02): written only to a terminal and kept current with the list.
  const terminal = context.stdout.isTTY === true;
  let titleShown: string | undefined;
  const refreshTitle = () => {
    // Nothing more once the home is ending: the title is put back after its last scan could land.
    if (titleShown === undefined || stopping || exitNotice || handOver) return;
    const next = terminalTitle(scope.name, list.exit.stops.length);
    if (next !== titleShown) { titleShown = next; context.stdout.write(titleSet(next)); }
  };
  const publish = () => { refreshTitle(); for (const listener of listeners) listener(); };
  // Each repository's latest scan, in the scope's order, and the runs it probed for the message the home sends each live one.
  // Until a repository's first scan lands it has none, and the page names it as still being read (AC-NEXT-08).
  const scans: (RepositoryScan | undefined)[] = scope.repositories.map(() => undefined);
  const probedBy: Map<string, { work: SavedWork; probe: RunProbe }>[] = scope.repositories.map(() => new Map());
  const probed = () => new Map(probedBy.flatMap(one => [...one]));
  // The fetch state the page was last told, as it is when the list is made: a slow scan must not bring back "fetching".
  const compose = (fresh: RepositoryScan[] = []) => composeHomeList(scope, context.env, scans, plan, { ownedRuns, ended, exitState, fresh });
  // A scan can yield while composing. Always install it with the plan and fetch state current at publication.
  const withLiveState = (scanned: HomeList): HomeList => ({ ...scanned, plan, fetch: shownFetch, runsFrom });
  let list: HomeList = withLiveState(await compose());
  // The fingerprint the list was last scanned from: until the first rescan takes it, the timer has nothing to compare.
  let print: string | undefined;
  /**
   * One scan of a repository; its lines are published as soon as it lands, never waiting for another repository (AC-NEXT-08).
   * `given`: the repository's fingerprint part, taken before the scan reads anything, and the rescan's one probe of each run.
   */
  type Given = { part?: Promise<string>; probe?: ProbeRun };
  const scanOne = async (index: number, given: Given = {}) => {
    if (abort.signal.aborted) return;
    const repository = scope.repositories[index]!;
    const seen = new Map<string, { work: SavedWork; probe: RunProbe }>();
    let landed = false;
    const endedBefore = [...ended].filter(([, { checkout }]) => checkout === repository.path);
    await given.part?.catch(() => undefined);
    // A probe that lands after the scan, from a run the scan placed without waiting for it, still tells that run about the home.
    let scanned: RepositoryScan;
    try {
      scanned = await scanForHome(repository, context.env, git, { onProbe: (work, probe) => { seen.set(work.directory, { work, probe }); if (landed) tellRunsSoon(); }, starting, methods, evidence: "defer", probe: given.probe ?? placeRun });
    } catch (error) {
      const previous = scans[index];
      if (previous?.items.some(one => one.nextStep?.state === "checking") && methods.get(repository.path)?.status !== "reading") {
        // The refresh could not settle the steps it was checking. Keep the last facts and show why no step is known.
        const detail = `Kiln couldn't refresh the repository: ${error instanceof Error ? error.message : String(error)}`;
        const items = previous.items.map(one => {
          if (one.nextStep?.state !== "checking") return one;
          const nextStep = unknown(detail, one.nextStep.title);
          return { ...one, nextStep, ...(one.why ? { why: withUnknownNextStep(one.why, one.nextStep, nextStep) } : {}) };
        });
        scans[index] = { ...previous, items };
        list = withLiveState(await compose());
      }
      refreshExit();
      throw error;
    }
    landed = true;
    scans[index] = scanned;
    for (const [id, mark] of endedBefore) if (ended.get(id) === mark) ended.delete(id);
    probedBy[index] = seen;
    pendingChecks.set(repository.path, [...scanned.checks]);
    queueMicrotask(runChecks);
    list = withLiveState(await compose([scanned]));
    if (!exitNotice) publish();
  };
  // At most one scan of a repository runs at a time, and the requests that arrive meanwhile share one more scan after it, begun
  // after them all: a burst of rescans costs each repository two scans, not one each.
  const running: (Promise<void> | undefined)[] = scope.repositories.map(() => undefined);
  const again: (Promise<void> | undefined)[] = scope.repositories.map(() => undefined);
  // The scan that follows the one running takes what the latest request gave it; a request that gave nothing keeps an earlier one's
  // fingerprint part, so the rescan that took it never stores a fingerprint newer than the scan it waited for.
  const againGiven: Given[] = scope.repositories.map(() => ({}));
  const rescanOne = (index: number, given: Given = {}): Promise<void> => {
    if (!running[index]) return (running[index] = scanOne(index, given).finally(() => { running[index] = undefined; }));
    // A regular scan keeps its fingerprint and the probes it came from together. Other requests share it if it is already queued.
    if (!again[index] || given.part) againGiven[index] = given;
    return (again[index] ??= running[index]!.catch(() => undefined).then(() => { again[index] = undefined; return rescanOne(index, againGiven[index]); }));
  };
  /** Scans every repository side by side; resolves once each has a scan begun after this call has landed (AC-HOME-09, AC-NEXT-08). */
  const rebuild = async (given: { parts?: Promise<string>[]; probe?: ProbeRun } = {}) => {
    await Promise.all(scope.repositories.map((_, index) => rescanOne(index, { ...(given.parts ? { part: given.parts[index]! } : {}), ...(given.probe ? { probe: given.probe } : {}) })));
    // Exit state or a run started here may have changed while the scans ran.
    list = withLiveState(await compose());
  };
  // Known once the server is listening; until then no run is told anything.
  let homeAddress: string | undefined = undefined;
  /**
   * The home's message to each live run it lists, after every list it builds (One Tab): its address,
   * name and identity, and the two counts, so every page of the run shows All work and the counts.
   */
  const tellRuns = async () => {
    if (!homeAddress || !homeStart || abort.signal.aborted) return;
    const message: HomeMessage = { home: { directory: scope.path, address: homeAddress, name: scope.name, pid: process.pid, process_start_time: homeStart }, needs_you: list.counts.needsYou, working: list.counts.working, exit: exitState };
    // Each answer is waited for up to five seconds, so a change of exit state reaches every run before the list is read again.
    await Promise.all([...probed().values()].filter(({ probe }) => probe.takesHome && probe.controller && probe.state !== "not_running" && probe.state !== "unreadable").map(({ work, probe }) => tellRun(work, probe.controller!, message)));
  };
  // Late probes landing together send the runs one message, not one each.
  let tellQueued = false;
  const tellRunsSoon = () => { if (tellQueued) return; tellQueued = true; setTimeout(() => { tellQueued = false; void tellRuns(); }, 50); };
  // Each rescan takes the fingerprint it scans from, so a change it saw and that is undone before the next fingerprint read still
  // differs from it, and the list is read again. No scan waits for the whole fingerprint (AC-NEXT-08): each repository's scan waits
  // only for its own part, read just before it, and the scans and the fingerprint read each run's state from the same probe.
  const takeFingerprint = () => {
    const probe = probeOnce(placeRun);
    const parts = scope.repositories.map(one => repositoryPrint(one, context.env, git));
    const value = fingerprint(scope, context.env, git, { parts, probe }).catch(() => undefined);
    return { probe, parts, value };
  };
  const rescan = async (taken?: ReturnType<typeof takeFingerprint>) => {
    if (abort.signal.aborted) return;
    const { probe, parts, value } = taken ?? takeFingerprint();
    await Promise.all([rebuild({ parts, probe }), value.then(next => { if (next !== undefined) print = next; })]);
    publish(); void tellRuns();
    // Waiting to exit: once no run this home started is working, the home exits (AC-EXIT-04).
    if (exitState === "waiting" && !list.exit.stops.length) void exitHome(exitVia, false);
  };
  afterChecks.scan = () => void rescan().catch(() => undefined);
  if (owedScan) afterChecks.scan();
  // Until the first rescan has every repository's fingerprint, the runs this home started are still asked on each tick, so the
  // title's count and the exit list follow them while one slow repository is read (AC-WHERE-02, AC-WHERE-03).
  let askingOwned = false;
  const askOwnedRuns = async () => {
    if (askingOwned) return;
    askingOwned = true;
    try {
      await Promise.all(liveChildren().flatMap(child => {
        if (!existsSync(join(child.stateDirectory, "instance.lock"))) return [];
        try { return [askRun(readWork(root, child.stateDirectory)).result.catch(() => undefined)]; } catch { return []; }
      }));
    } finally { askingOwned = false; }
  };
  const checkFingerprint = async () => {
    if (abort.signal.aborted) return;
    if (print === undefined) return askOwnedRuns();
    const taken = takeFingerprint();
    const before = new Set(children);
    const next = await taken.value;
    if (next === undefined || next === print) return;
    refreshExit();
    // A run that ended since it was asked would be listed as still working: its repository is read afresh.
    await rescan([...before].every(child => children.has(child)) ? taken : undefined);
  };

  // The plan read the home screen starts when it opens, for each repository it lists (AC-PLAN-03).
  const planResults: (HomePlanResult | undefined)[] = scope.repositories.map(() => undefined);
  let readingPlans = false;
  // Read again pressed while a held read was being looked at again: it runs next.
  let readAgainNext = false;
  let plansReadOn = { settings: "", file: "", at: 0 };
  const planMayStart = () => exitState !== "waiting" && !stopping && !exitNotice && !handOver && !abort.signal.aborted;
  const planInputs = () => {
    let file = "";
    try { file = String(statSync(join(root, "requirements-plan.json")).mtimeMs); } catch { /* No plan file yet. */ }
    return { settings: settingsRevision({ defaultsPath: modelDefaultsPath(context.env) }), file };
  };
  const showPlan = (next: HomeList["plan"]) => {
    plan = next;
    list = { ...list, plan };
    if (!exitNotice && !handOver) publish();
  };
  // A plan read another Kiln has under way, such as Read again on a run's page: the progress line shows it as this home's own
  // read would (AC-READING-01, AC-READING-02). Its key tells when it starts, changes or ends.
  let observed: { route?: HomePlanRoute; key: string } = { key: "" };
  const observation = (other: Awaited<ReturnType<typeof activePlanRead>>): typeof observed =>
    other ? { route: homeRoute(other.ranOn), key: JSON.stringify([other.pid, other.startedAt, homeRoute(other.ranOn)]) } : { key: "" };
  /** `force`: Read again. `only`: the repositories whose read couldn't launch, tried again quietly, so the page says Reading only once one starts. */
  const readPlans = async ({ force = false, only }: { force?: boolean; only?: Set<number> } = {}) => {
    if (readingPlans) return;
    readingPlans = true;
    const { settings, file } = planInputs();
    try {
      const tools = planTools(context.env);
      // Read again asks for a fresh read: the failures saved for it no longer hold it back.
      if (force) {
        try {
          updatePlanFile(root, file => {
            for (const agent of Object.keys(file.failures)) file.failures[agent] = {};
            for (const plans of Object.values(file.plans)) for (const one of Object.values(plans)) if (one.bindings?.version !== BINDINGS_VERSION) delete one.bindingsFailure;
          });
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          showPlan({ status: "failed", failure: `Kiln couldn't clear the saved plan failures: ${detail}`, ...(plan.kept ? { kept: true } : {}) });
          return;
        }
      }
      if (!only) {
        showPlan({ status: "reading" });
        if (!force) void rescan().catch(() => undefined);
      }
      const resultsExcept = (index?: number) => planResults.filter((one, slot): one is HomePlanResult => one !== undefined && slot !== index);
      const read = (index: number, knownOnly: boolean) => readPlanForHome({ repository: scope.repositories[index]!.path, tools, env: context.env, homeState: directory, signal: abort.signal, canStart: planMayStart,
        reading: route => showPlan(planLine(resultsExcept(index), route)), ...(knownOnly ? { knownOnly } : {}), ...(only && planResults[index] ? { refused: planResults[index] } : {}) })
        .catch((error: unknown): HomePlanResult => ({ outcome: "failed", failure: error instanceof Error ? error.message : "Kiln couldn't prepare the plan read.", held: true }));
      const keep = (index: number, result: HomePlanResult) => {
        if (keepsEarlierResult(planResults[index], result, planMayStart())) return;
        planResults[index] = result;
        const retained = retainedPlans(context.env);
        methods.set(scope.repositories[index]!.path, result.plan ? { status: "read", plan: result.plan, retained }
          : { status: result.outcome === "busy" ? "reading" : "unavailable", retained });
      };
      // Each repository's lines settle as its own plan arrives, not after every other repository's read (AC-NEXT-08).
      const settle = (index: number, result: HomePlanResult) => {
        keep(index, result);
        void rescanOne(index).catch(() => undefined);
      };
      const asked = scope.repositories.map((_, index) => index).filter(index => !only || only.has(index));
      // A plan already saved for a repository's method is found for every repository at once, so none waits on another's read.
      const saved = new Set((await Promise.all(asked.map(async index => {
        const known = await read(index, true);
        if (!known.plan || !bindingsSettled(known.plan)) return [];
        settle(index, known);
        return [index];
      }))).flat());
      // The reads that can start an agent session go one at a time: repositories on the same method then share one paid read.
      const rest = asked.filter(index => !saved.has(index));
      for (const index of rest) {
        if (abort.signal.aborted) return;
        const result = await read(index, false);
        if (index === rest.at(-1)) keep(index, result); else settle(index, result);
      }
      if (abort.signal.aborted) return;
      // Another Kiln's read may have ended while this one ran: what is under way now is shown, not what was.
      observed = observation(await activePlanRead(root).catch(() => undefined));
      showPlan(planLine(resultsExcept(), observed.route));
      void rescan().catch(() => undefined);
    } finally {
      readingPlans = false;
      // A lock holder can finish while we publish its busy result. Compare with the file from before the attempt in that case.
      plansReadOn = { settings, file: planResults.some(one => one?.outcome === "busy") ? file : planInputs().file, at: Date.now() };
      runQueuedPlanRead();
    }
  };
  const runQueuedPlanRead = () => {
    if (!readAgainNext || readingPlans || !planMayStart()) return;
    readAgainNext = false;
    void readPlans({ force: true });
  };
  // A read that couldn't launch starts once its choice, the plan file or its account changes; nothing more starts from a home
  // screen waiting to exit (AC-CHOICE-01, AC-SPEND-01).
  const recheckPlans = async () => {
    if (readingPlans || stopping || exitNotice || handOver || abort.signal.aborted) return;
    // A read another Kiln starts once this home's own reads have settled, or while it waits to exit, shows too.
    const now = observation(await activePlanRead(root).catch(() => undefined));
    const ended = !!observed.key && observed.key !== now.key;
    if (now.key !== observed.key) {
      observed = now;
      if (!readingPlans && planResults.some(one => one)) showPlan(planLine(planResults.filter((one): one is HomePlanResult => !!one), now.route));
    }
    if (readingPlans || stopping || exitNotice || handOver || abort.signal.aborted) return;
    const inputs = planInputs();
    const settings = inputs.settings !== plansReadOn.settings;
    const changed = ended || inputs.file !== plansReadOn.file;
    if (!settings && !changed && Date.now() - plansReadOn.at < (options.planRecheckMs ?? PLAN_RECHECK_MS)) return;
    // A wait still needs to notice the end of a plan read that another Kiln started. Once the plan file changes, what another
    // Kiln saved replaces a failure shown here, and a plan it read replaces "couldn't be read".
    const unsettled = (one: HomePlanResult | undefined) => !!one && !(one.plan && bindingsSettled(one.plan) && !one.failure);
    const only = new Set(planResults.flatMap((one, index) => (planMayStart() ? one?.held || settings && one?.failure : one?.outcome === "busy") || changed && unsettled(one) ? [index] : []));
    if (only.size) await readPlans({ only }); else plansReadOn = { ...inputs, at: Date.now() };
  };
  const timer = setInterval(() => { void checkFingerprint().catch(() => undefined); void recheckPlans().catch(() => undefined); }, FINGERPRINT_MS);
  timer.unref();
  const stopBackgroundWork = () => {
    abort.abort();
    clearTimeout(checksSettled);
    pendingChecks.clear();
    clearInterval(timer);
  };

  const viewDirectory = options.viewDirectory ?? fileURLToPath(new URL("../../dist/view/", import.meta.url));
  const viewRoot = existsSync(viewDirectory) ? realpathSync.native(viewDirectory) : viewDirectory;
  const allowedHosts = new Set([`127.0.0.1:${lock.port}`, `localhost:${lock.port}`]);
  const app = new Hono();
  app.use("*", async (c, next) => {
    const host = (c.req.header("host") ?? "").toLowerCase();
    if (!allowedHosts.has(host)) return refuse(c, 403, "Kiln answers only at its own address.");
    // Handing over: nothing more is served, so neither a page nor the newer kiln mistakes this server for the new one.
    if (handOver && c.req.path !== "/api/home/hand-over") return c.json({ ok: false, reason: "This home screen is handing over to a newer Kiln." }, 503);
    if (c.req.path.startsWith("/api/")) {
      const given = c.req.header(TOKEN_HEADER) ?? (c.req.path === "/api/home/events" ? c.req.query("token") : undefined);
      if (!given || given.length !== token.length || !timingSafeEqual(Buffer.from(given), Buffer.from(token))) return refuse(c, 403, "This request doesn't carry Kiln's token.");
      if (c.req.method !== "GET" && c.req.header("origin") !== `http://${host}`) return refuse(c, 403, "This request comes from another site.");
    }
    await next();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(name, value);
  });
  app.get("/api/home/events", (c) => streamSSE(c, async (stream) => {
    streams.add(stream);
    const send = () => void stream.writeSSE({ event: "home", data: JSON.stringify(list) });
    listeners.add(send);
    send();
    const heartbeat = setInterval(() => void stream.writeSSE({ event: "heartbeat", data: new Date().toISOString() }), HEARTBEAT_MS);
    await new Promise<void>((done) => stream.onAbort(done));
    clearInterval(heartbeat);
    listeners.delete(send);
    streams.delete(stream);
  }));
  app.get("/api/home/list", (c) => c.json(list));
  app.post("/api/home/open", async (c) => {
    const body = await c.req.json().catch(() => undefined) as { item?: unknown } | undefined;
    if (stopping || exitNotice || handOver) return refuse(c, 409, "The home screen is exiting.");
    const item = allLines(list).find(one => one.id === body?.item);
    if (!item) return refuse(c, 404, "Kiln no longer lists that item. Reload the page.");
    try { return c.json({ ok: true, address: await ensureKiln(item) }); }
    catch (error) { return c.json({ ok: false, reason: (error as Error).message }, 502); }
  });
  // Set aside and Put back (AC-ASIDE-01, AC-ASIDE-02): only where the line offers it; setting aside a line already set aside, or putting back one that isn't, succeeds.
  const routes: [string, (one: HomeItem) => boolean, "add" | "remove"][] = [["set-aside", one => one.canSetAside || one.group === "setAside", "add"], ["put-back", () => true, "remove"]];
  for (const [route, offered, change] of routes) {
    app.post(`/api/home/${route}`, async (c) => {
      const body = await c.req.json().catch(() => undefined) as { item?: unknown } | undefined;
      const item = allLines(list).find(one => one.id === body?.item);
      if (!item) return refuse(c, 404, "Kiln no longer lists that line. Reload the page.");
      if (list.setAsideProblem) return refuse(c, 409, list.setAsideProblem);
      if (!offered(item)) return refuse(c, 409, setAsideRefusal(item));
      const changed = await changeSetAside(root, { [change]: [{ checkout: item.checkout, path: item.path }] });
      if (!changed.ok) return refuse(c, 409, changed.problem);
      // Only the line's own repository is read again, so the answer never waits for another repository's scan (Kiln Home Next Step AC-NEXT-08).
      const index = scope.repositories.findIndex(one => one.path === item.checkout);
      if (index < 0) throw new Error(`Kiln lists ${item.title} from ${item.checkout}, which is not a repository it reads.`);
      await rescanOne(index);
      void tellRuns();
      if (exitState === "waiting" && !list.exit.stops.length) void exitHome(exitVia, false);
      return c.json({ ok: true });
    });
  }
  // Fetch, from the page's first load, its Fetch link and each time its tab is shown (AC-FETCH-01, AC-FETCH-02): starts a fetch or joins the one running, and answers at once.
  app.post("/api/home/fetch", (c) => { void fetcher.fetch(); return c.json({ ok: true, fetch: fetcher.state }); });
  // Exit Kiln (AC-EXIT-02 to 06; technical design, "Interfaces"): against the token of the runs the caller was shown as stopping.
  app.post("/api/home/exit", async (c) => {
    const body = await c.req.json().catch(() => undefined) as { mode?: unknown; stops?: unknown; via?: unknown } | undefined;
    const mode = body?.mode as ExitMode;
    if (!["after_current_step", "now", "nothing_working"].includes(mode) || typeof body?.stops !== "string") return c.json({ ok: false, code: "invalid_input", reason: "Send { mode: after_current_step | now | nothing_working, stops: <token> }." }, 400);
    if (stopping || exitNotice) return c.json({ ok: false, code: "exit_unavailable", reason: "The home screen is exiting." }, 409);
    // Read afresh: a run can start or stop working between the page being shown and the press.
    await rebuild(); publish();
    // A hand-over accepted while the list was read wins: its runs are let go, never stopped (Kiln One Home Screen).
    if (handOver) return c.json({ ok: false, code: "exit_unavailable", reason: "The home screen is handing over to a newer Kiln." }, 409);
    if (stopping || exitNotice) return c.json({ ok: false, code: "exit_unavailable", reason: "The home screen is exiting." }, 409);
    if (body.stops !== list.exit.token) return c.json({ ok: false, code: "stale_status_token", reason: "The runs exiting would stop have changed. Review them and choose again.", list }, 409);
    const working = list.exit.stops.length > 0;
    if (mode === "nothing_working" && working) return c.json({ ok: false, code: "exit_unavailable", reason: "A run this home screen started is working. Choose Exit after the current step or Exit now." }, 409);
    if (mode !== "nothing_working" && !working) return c.json({ ok: false, code: "exit_unavailable", reason: "Nothing is working, so nothing is interrupted. Use Exit Kiln." }, 409);
    const via = body.via === "command_line" ? "command_line" : "browser";
    if (mode === "after_current_step") {
      if (exitState === "open") { exitState = "waiting"; exitVia = via; await tellRuns(); await rescan(); }
      return c.json({ ok: true, outcome: "exit_waiting" });
    }
    void exitHome(via, mode === "now");
    return c.json({ ok: true, outcome: "exited" });
  });
  // The update strip's state and its buttons, and a run's request that this home start again on what it installed (Kiln Update Notice, "Routes").
  installKilnUpdateRoutes(app, update);
  app.post("/api/kiln-update/switch", async (c) => {
    if (!update) return refuse(c, 404, "This Kiln doesn't check for updates.");
    // This home is installing itself: it starts again on what it installs once that finishes.
    if (update.busy) return refuse(c, 409, "This home screen is already updating Kiln.");
    const installed = await update.ensureGlobalPackage() ? update.installedVersion() : undefined;
    if (!update.isNewer(installed)) return refuse(c, 409, "npm's global Kiln isn't newer than this home screen.");
    return c.json(startAgainOn(installed, "run"));
  });
  // A newer Kiln asks this home to hand over (Kiln One Home Screen AC-ONE-02, AC-ONE-04): it ends without stopping any run.
  app.post("/api/home/hand-over", async (c) => {
    const body = await c.req.json().catch(() => undefined) as { by?: unknown; pid?: unknown; from?: { pid?: unknown; processStartTime?: unknown } } | undefined;
    if (typeof body?.by !== "string" || !Number.isInteger(body.pid) || !Number.isInteger(body.from?.pid) || typeof body.from?.processStartTime !== "string") return c.json({ ok: false, code: "invalid_input", reason: "Send { by: <version line>, pid: <process>, from: { pid, processStartTime } }." }, 400);
    // Only the home the asker found in the lock hands over: one that started since, at the same address, is not it (AC-ONE-07).
    if (body.from.pid !== process.pid || body.from.processStartTime !== homeStart) return c.json({ ok: false, code: "not_this_home", reason: "This is not the home screen that was asked to hand over." }, 409);
    if (handOver) return c.json({ ok: false, code: "handing_over", to: handOver.pid, reason: "The home screen is already handing over to a newer Kiln." }, 409);
    if (exitNotice || stopping) return c.json({ ok: false, code: "exiting", reason: "The home screen is exiting." }, 409);
    if (exitState === "waiting") return c.json({ ok: false, code: "exit_waiting", reason: "The home screen is waiting to exit after the current step." }, 409);
    handOver = { by: body.by, pid: body.pid as number, toSuccessor: successor !== undefined && successor.pid === body.pid };
    const keepsRunning = liveChildren().map(child => child.item.title);
    handOverHome(keepsRunning);
    return c.json({ ok: true, keepsRunning }, 202);
  });
  // Keep Kiln open (AC-EXIT-05): cancels a wait; succeeds when the home isn't waiting.
  app.post("/api/home/keep-open", async (c) => {
    if (stopping || exitNotice) return c.json({ ok: false, code: "exit_unavailable", reason: "The home screen is exiting." }, 409);
    if (exitState === "waiting") {
      exitState = "open";
      plansReadOn.at = 0; // Reconsider plan reads held during the exit wait on the next poll.
      runQueuedPlanRead();
      await tellRuns();
      await rescan();
      return c.json({ ok: true, outcome: "kept_open" });
    }
    return c.json({ ok: true, outcome: "not_waiting" });
  });
  app.post("/api/requirements-plan/read", async (c) => {
    if (plan.status === "reading" || plan.reading) return refuse(c, 409, "Kiln is reading the plan now.");
    // Nothing more starts from a home screen waiting to exit.
    if (!planMayStart()) return refuse(c, 409, "The home screen is exiting.");
    if (readingPlans) readAgainNext = true; else void readPlans({ force: true });
    return c.json({ ok: true });
  });
  app.all("/api/*", (c) => refuse(c, 404, "No such API."));
  app.get("/assets/*", (c) => {
    const file = resolve(viewRoot, `.${c.req.path}`);
    if (!file.startsWith(viewRoot + sep) || !existsSync(file) || !statSync(file).isFile()) return c.text("Not found", 404);
    return c.body(readFileSync(file), 200, { "Content-Type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream" });
  });
  // The exit page is a client route of the home's view, served at its own address so it loads and reloads there.
  for (const path of ["/home", "/home/exit"]) app.get(path, (c) => {
    const index = join(viewRoot, "index.html");
    if (!existsSync(index)) return c.text("Kiln's browser view isn't built.", 500);
    const html = readFileSync(index, "utf8").replace("__KILN_TITLE__", () => `${escapeHtml(scope.name)} · Kiln`).replace("__KILN_TOKEN__", () => token).replace("__KILN_BASE__", () => "/home");
    return c.html(html);
  });
  app.get("/", (c) => c.redirect("/home", 302));
  app.all("*", (c) => c.text("Not found", 404));

  /** Makes sure the item's Kiln is running and answers its address (technical design, "Opening an item"). */
  async function ensureKiln(item: HomeItem): Promise<string> {
    if (abort.signal.aborted) throw new Error("The home screen is exiting.");
    const work = findWork(context.env, item);
    const stateDirectory = work?.directory ?? prdStateDirectory(root, item.checkout, basename(item.checkout), item.path);
    const folder = basename(work?.record.origin?.path ?? item.path);
    const live = liveLock(stateDirectory);
    if (live) return viewAddress(live.port, folder);
    const command = options.kilnCommand ?? [process.execPath, fileURLToPath(new URL("../cli.js", import.meta.url))];
    const args = [...command.slice(1), "run", item.path, ...(item.startBranch ? ["--branch", item.startBranch] : []), "--no-open"];
    // The home's identity in the run's environment, and a standard input the home holds open and never writes to:
    // its end tells the run this home is gone, however the home ends (One Tab, "Noticing the home is gone").
    // A run started while the home waits to exit is held before any message could reach it (Exit after the current step).
    const identity = homeStart ? { [HOME_PID_ENV]: String(process.pid), [HOME_START_TIME_ENV]: homeStart, ...(exitState === "waiting" ? { [HOME_EXIT_WAITING_ENV]: "1" } : {}) } : {};
    const child = spawn(command[0]!, args, { cwd: item.checkout, env: withoutUpdatedFrom({ ...context.env, ...options.childEnv, ...identity }), stdio: ["pipe", "pipe", "pipe"],
      // Its own process group, so a terminal's Ctrl+C reaches it once, from the home, as its own Ctrl+C would.
      detached: process.platform !== "win32" });
    // Never written to; an error on it as the run ends is nothing to report.
    child.stdin?.on("error", () => undefined);
    const entry: Child = { process: child, item, stateDirectory, ...(work ? { lastWork: work } : {}) };
    children.add(entry);
    // Its terminal lines print in the home's terminal, prefixed with its title.
    let tail = "";
    const relay = (chunk: Buffer, to: CommandContext["stdout"]) => {
      const text = chunk.toString("utf8");
      tail = (tail + text).slice(-2000);
      for (const line of text.split(/\r?\n/)) if (line.trim()) to.write(`${item.title} · ${line}\n`);
    };
    child.stdout!.on("data", (chunk: Buffer) => relay(chunk, context.stdout));
    child.stderr!.on("data", (chunk: Buffer) => relay(chunk, context.stderr));
    let exited: number | null | undefined;
    child.once("exit", (code) => { exited = code; childEnded(entry); });
    let spawnError: Error | undefined;
    child.once("error", (error) => { spawnError = error; childEnded(entry); });
    void rescan().catch(() => undefined);
    const deadline = Date.now() + CHILD_READY_MS;
    while (Date.now() < deadline) {
      if (abort.signal.aborted) throw new Error("The home screen is exiting.");
      if (spawnError) throw spawnError;
      const held = liveLock(stateDirectory);
      if (held && held.pid === child.pid) {
        // The lock names the port before the view is served; wait for it to answer.
        const at = viewAddress(held.port, folder);
        const response = await fetch(at, { signal: AbortSignal.any([AbortSignal.timeout(1000), abort.signal]) }).catch(() => undefined);
        if (response?.ok && !abort.signal.aborted) {
          entry.readyAt = performance.now();
          void rescan().catch(() => undefined);
          return at;
        }
      }
      if (exited !== undefined) throw new Error(lastLines(tail) || `kiln run ${item.path} ended before it opened.`);
      await new Promise(done => setTimeout(done, 100));
    }
    // One that never answers is no longer starting: its line then says Kiln can't read its state.
    entry.readyAt = performance.now();
    throw new Error(`kiln run ${item.path} didn't open within a minute.`);
  }

  /** The command that opens this home screen again (AC-EXIT-07). */
  const reopenCommand = `cd ${/^[\w./~-]+$/.test(scope.path) ? scope.path : `'${scope.path.replace(/'/g, "'\\''")}'`} && kiln`;
  /**
   * Exit Kiln from the home screen (technical design, "Exit now, and exit with nothing working",
   * "Stopping a run"): every page is told, the plan read is aborted, each run this home started is
   * asked to stop as Ctrl+C would stop it, or signalled when it doesn't answer, and the home exits
   * with code 0 once they have ended. `interrupting`: Exit now, which lists the runs it interrupts.
   */
  async function exitHome(via: ExitNotice["via"], interrupting: boolean): Promise<void> {
    if (stopping || exitNotice || handOver) return;
    const { stops, keepsRunning } = list.exit;
    const notice: ExitNotice = { at: new Date().toISOString(), via, command: reopenCommand, what: "home", name: scope.name,
      ...(interrupting && stops.length ? { interrupted: stops.map(one => ({ title: one.title, ...(one.doing ? { doing: one.doing.text } : {}), ...(one.unreadable ? { unreadable: true as const } : {}) })) } : {}),
      ...(keepsRunning.length ? { keepsRunning: keepsRunning.map(one => ({ title: one.title, ...(one.doing ? { doing: one.doing.text } : {}) })) } : {}) };
    exitNotice = notice; exitVia = via;
    for (const stream of streams) void stream.writeSSE({ event: "exited", data: JSON.stringify(notice) });
    stopBackgroundWork();
    await Promise.all([...children].map(child => stopChild(child, notice)));
    // The exit's answer and the pages' `exited` event go out before the server closes, as a run's own exit waits.
    setTimeout(() => finishHome(0), HOME_EXIT_DELAY_MS);
  }
  /** Asks a run this home started to stop (`POST /api/control/v1/stop`); a run that doesn't answer within five seconds is signalled as today. */
  function stopChild(child: Child, notice: ExitNotice): Promise<void> {
    return new Promise<void>((ended) => {
      if (child.process.exitCode !== null || child.process.signalCode !== null) { ended(); return; }
      child.process.once("exit", () => ended());
      void (async () => {
        const work = findWork(context.env, child.item);
        const probe = work ? probed().get(work.directory)?.probe ?? await probeRun(work) : undefined;
        const asked = !!work && !!probe?.controller && !!homeStart && await askToStop(work, probe.controller, { home: { pid: process.pid, process_start_time: homeStart }, notice });
        if (!asked) child.process.kill("SIGINT");
      })();
    });
  }

  /**
   * Hands over to a newer Kiln (Kiln One Home Screen technical design, "The Hand-Over Request"): every page is told to
   * move, the plan read and fetch are aborted as an exit aborts them, and each run this home started is let go without
   * being stopped. Its pipes are read until that moment and then closed, so a run's write never blocks on this home;
   * the run sees its home gone and carries on as one no live home started. Then the home exits with code 0.
   */
  function handOverHome(keepsRunning: string[]): void {
    // `update`: Update Kiln started the home screen taking this one's place, so the page keeps its list under the strip.
    for (const stream of streams) void stream.writeSSE({ event: "replaced", data: JSON.stringify({ by: handOver!.by, ...(handOver!.toSuccessor ? { update: update!.view() } : {}) }) });
    stopBackgroundWork();
    handedOver = keepsRunning;
    for (const child of children) {
      child.process.removeAllListeners("exit");
      for (const pipe of [child.process.stdin, child.process.stdout, child.process.stderr]) pipe?.destroy();
      child.process.unref();
    }
    children.clear();
    setTimeout(() => finishHome(0), HOME_EXIT_DELAY_MS);
  }

  /**
   * The runs a press would interrupt, from answers asked for after it: it never waits for a repository's scan, so no run can
   * start work unseen behind one. One run can take its whole two seconds to answer while another starts work, so a run that said
   * it wasn't working is asked again until every such answer is recent; a run opened meanwhile is asked too.
   */
  const wouldInterrupt = async (): Promise<Interrupted[]> => {
    const pressed = performance.now();
    const answers = new Map<Child, { at: number; run?: Interrupted }>();
    const titled = (run: OwnedRun) => interruptedRun(run, allLines(list).find(line => line.id === run.id)?.title);
    const ask = async (child: Child, probe: ProbeRun) => {
      const owned = readOwnedRun(root, child);
      const run = owned && titled(owned.work ? { ...owned, activity: runActivity(owned.work.record, await probe(owned.work).result) } : owned);
      answers.set(child, { at: performance.now(), ...(run ? { run } : {}) });
    };
    for (;;) {
      const now = performance.now();
      const due = liveChildren().filter(child => { const answer = answers.get(child); return !answer || !answer.run && now - answer.at > CTRL_C_ANSWER_MS; });
      if (due.length && now - pressed <= CTRL_C_ASK_MS) {
        const probe = probeOnce(askRun);
        await Promise.all(due.map(child => ask(child, probe)));
        continue;
      }
      const late = due.flatMap(child => { const owned = readOwnedRun(root, child); return owned ? [titled({ ...owned, activity: { state: "unreadable" } })!] : []; });
      return [...new Map([...liveChildren().flatMap(child => answers.get(child)?.run ?? []), ...late].map(run => [run.id, run])).values()];
    }
  };

  const stop = (signal: NodeJS.Signals) => {
    // Each further Ctrl+C, stop signal or closed terminal reaches the runs too, as before this home asked first: a second one cuts
    // short a run's wait for a session that doesn't stop (AC-STOP-02). The runs are in their own process groups, so only this reaches them.
    if (stopping) { for (const child of liveChildren()) if (child.process.pid !== undefined) child.process.kill(signal); return; }
    stopping = true;
    stopBackgroundWork();
    const waits = liveChildren().filter(child => child.process.pid !== undefined).map(child => new Promise<void>(ended => {
      child.process.once("exit", () => ended());
      child.process.kill(signal);
    }));
    void Promise.all(waits).then(() => finishHome(signal === "SIGINT" ? 130 : signal === "SIGHUP" ? 129 : 143));
  };
  // A question is valid only for the same interrupted lines. Presses while a check is pending do nothing.
  let asked: { ids: Set<string>; at: number } | undefined;
  let deciding = false;
  // On Windows a Ctrl+C reaches the runs too, sharing the console, so it stops everything at once (AC-STOP-02, PLAT-001). `platform` is for tests and decides only this: how runs are spawned, handed over and opened still follows the real platform.
  const asks = terminal && (options.platform ?? process.platform) !== "win32";
  const interrupt = () => {
    if (!asks || abort.signal.aborted) { stop("SIGINT"); return; }
    if (deciding) return;
    if (!liveChildren().length) { stop("SIGINT"); return; }
    deciding = true;
    const pressed = performance.now();
    void (async () => {
      const named = await wouldInterrupt();
      if (abort.signal.aborted) return;
      if (!named.length) { stop("SIGINT"); return; }
      // A run whose saved record can't be read was never asked, so nothing else has said so yet.
      refreshExit();
      if (asked && pressed - asked.at <= CTRL_C_WINDOW_MS && asked.ids.size === named.length && named.every(one => asked!.ids.has(one.id))) {
        context.stdout.write(`${interruptingLine(named.map(one => one.title))}\n`);
        stop("SIGINT");
        return;
      }
      context.stdout.write(`\n${ctrlCQuestion(named, new Date())}`);
      asked = { ids: new Set(named.map(one => one.id)), at: performance.now() };
      // The lines on the page catch up with what the press found, and nothing waits for them.
      const checkouts = new Set(liveChildren().map(child => child.item.checkout));
      scope.repositories.forEach((repository, index) => { if (checkouts.has(repository.path)) void rescanOne(index).catch(() => undefined); });
    })().catch((error: unknown) => {
      asked = undefined;
      context.stderr.write(`kiln: couldn't check which runs Ctrl+C would interrupt: ${error instanceof Error ? error.message : String(error)}\n`);
    }).finally(() => { deciding = false; });
  };

  const signals = { SIGINT: interrupt, SIGHUP: () => stop("SIGHUP"), SIGTERM: () => stop("SIGTERM") } as const;
  const signalHandlers = Object.entries(signals) as [keyof typeof signals, () => void][];
  for (const [signal, listener] of signalHandlers) context.signals?.on(signal, listener);
  let server: Server | undefined;
  let code: number;
  try {
    await new Promise<void>((done, reject) => {
      server = serve({ fetch: app.fetch, port: lock.port, hostname: "127.0.0.1" }, () => done()) as Server;
      server.once("error", reject);
    });
    if (abort.signal.aborted) code = await stopped;
    else {
      const address = viewAddress(lock.port, "home");
      homeAddress = address;
      context.stdout.write(`● Kiln's home screen for ${scope.name} is at ${address}\n`);
      // Started again by Update Kiln, it says which builds finish on the old version, and its strip says it updated (AC-UPD-08).
      if (updatedFrom) {
        const finishing = tookOver?.keepsRunning ?? [];
        if (finishing.length) context.stdout.write(`${keepsBuildingText(finishing, updatedFrom)!.replace(/^Updating stops nothing\. /, "")}\n`);
        update?.updated(updatedFrom, finishing);
      } else if (tookOver) context.stdout.write(`It took the place of the home screen from Kiln ${tookOver.from}.${tookOver.keepsRunning.length ? ` ${keepsRunningText(tookOver.keepsRunning)}.` : ""}\n`);
      if (terminal) {
        titleShown = terminalTitle(scope.name, list.exit.stops.length);
        context.stdout.write(titleSaveAndSet(titleShown));
      }
      void readPlans();
      void tellRuns();
      // The home fetches each origin when it starts (AC-FETCH-01).
      void fetcher.fetch();
      update?.start();
      // A request or signal can finish Home while the platform is still opening the browser. A home Update Kiln started opens
      // nothing: the page it replaces reloads onto it.
      code = await Promise.race([stopped, (updatedFrom ? Promise.resolve() : open(address, abort.signal)).then(() => stopped)]);
    }
  } catch (error) {
    stop("SIGINT");
    await stopped;
    throw error;
  } finally {
    update?.stop();
    for (const stream of streams) stream.abort();
    const closing = server;
    if (closing) await new Promise<void>((done) => { closing.close(() => done()); closing.closeAllConnections(); });
    // The tab no longer shows Kiln's title, however the home ended (AC-WHERE-02): put back before the lock is released, so a
    // home screen that takes its place, and sets its own title once it holds the lock, keeps its title.
    if (titleShown !== undefined) context.stdout.write(TITLE_PUT_BACK);
    lock.release();
    for (const [signal, listener] of signalHandlers) context.signals?.off(signal, listener);
    // Where it was exited from, and the command that opens it again (AC-EXIT-04). Handing over to its own successor it says
    // nothing: the successor's lines say it (Kiln Update Notice AC-UPD-08).
    if (!handOver?.toSuccessor) {
      if (handOver && handedOver) context.stdout.write(`Kiln's home screen handed over to Kiln ${handOver.by} (process ${handOver.pid}).${handedOver.length ? ` ${keepsRunningText(handedOver)}; ${handedOver.length === 1 ? "its lines now show" : "their lines now show"} only on ${handedOver.length === 1 ? "its page" : "their pages"}.` : ""}\n`);
      else context.stdout.write(exitNotice ? `Kiln's home screen exited from ${exitNotice.via === "browser" ? "the page" : "the command line"}. Run ${exitNotice.command} to open it again.\n` : "Kiln's home screen stopped.\n");
    }
  }
  // Handed over to the newer home screen Update Kiln started in this terminal: this process stays as the terminal's hold on
  // it until it ends (Kiln Update Notice AC-UPD-08).
  if (handOver?.toSuccessor && successor) return await waitForSuccessor(successor, context.signals);
  return code;
}

/**
 * Waits for the newer home screen this one started to end, and gives its exit code. Ctrl+C reaches it from the terminal, both
 * being in the terminal's foreground process group, so this process ignores it; a stop or hang-up aimed at this process is
 * passed on (Kiln Update Notice technical design, "The old home while the successor starts").
 */
async function waitForSuccessor(successor: Successor, signals: CommandContext["signals"]): Promise<number> {
  const ignore = () => undefined;
  const passOn = (signal: NodeJS.Signals) => () => successor.kill(signal);
  const handlers: [NodeJS.Signals, () => void][] = [["SIGINT", ignore], ["SIGTERM", passOn("SIGTERM")], ["SIGHUP", passOn("SIGHUP")]];
  for (const [signal, handler] of handlers) signals?.on(signal, handler);
  try { return (await successor.exited).code; }
  finally { for (const [signal, handler] of handlers) signals?.off(signal, handler); }
}

/** The home's stop request to a run it started (technical design, "Stopping a run"): true once the run accepted it. */
async function askToStop(work: SavedWork, controller: string, body: unknown): Promise<boolean> {
  try {
    const response = await fetch(`${controller}/api/control/v1/stop`, { method: "POST", headers: { Origin: controller, "X-Kiln-Token": work.record.token, "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(5000), body: JSON.stringify(body) });
    return response.status === 202;
  } catch { return false; }
}

function findWork(env: NodeJS.ProcessEnv, item: HomeItem): SavedWork | undefined {
  return enumerateWork(env).work.find(work => resolve(work.record.repository.mainCheckoutPath) === item.checkout && (work.record.origin?.path === item.path || work.record.prdDirectory === item.path));
}

/** Whether a process is still running, by signal 0. */
function isRunning(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
}

/** Who the scope's lock names, alive or not. */
function readLockHolder(stateDirectory: string): InstanceLockContent | undefined {
  try { return JSON.parse(readFileSync(join(stateDirectory, "instance.lock"), "utf8")) as InstanceLockContent; } catch { return undefined; }
}

/** The instance lock's holder when it is alive. */
function liveLock(stateDirectory: string): InstanceLockContent | undefined {
  const path = join(stateDirectory, "instance.lock");
  if (!existsSync(path)) return undefined;
  try {
    const lock = privateJson<InstanceLockContent>(dirname(dirname(stateDirectory)), path);
    process.kill(lock.pid, 0);
    return lock;
  } catch { return undefined; }
}

const lastLines = (text: string) => text.trim().split(/\r?\n/).slice(-4).join("\n");

const CONTENT_TYPES: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".woff": "font/woff", ".svg": "image/svg+xml", ".png": "image/png" };

/** Why a line has no Set aside (AC-ASIDE-01); `kiln home` gives the same reason. */
export function setAsideRefusal(item: HomeItem): string {
  if (item.group === "workingNow") return "A line that is working can't be set aside.";
  if (item.group === "finished") return "A finished line can't be set aside.";
  if (item.starting) return "Kiln is still starting this run and can't read its state yet; it can't be set aside.";
  if (item.state?.kind === "unreadable") return "Kiln can't read this run's state, so it may be working; it can't be set aside.";
  if (item.state?.kind === "unconfirmed") return "Kiln is checking whether this run's session is still running; it can't be set aside.";
  return "This line can't be set aside.";
}

/** A run's environment, without the marker that says Update Kiln started this home screen. */
function withoutUpdatedFrom(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { [UPDATED_FROM_ENV]: _from, ...rest } = env;
  void _from;
  return rest;
}

function refuse(c: Context, status: 403 | 404 | 409, reason: string) { return c.json({ ok: false, reason }, status); }
function escapeHtml(text: string): string { return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`); }
