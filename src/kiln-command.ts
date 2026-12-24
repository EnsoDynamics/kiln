import { modelDefaultsPath } from "./models/model-defaults.js";
import { newRequirements } from "./requirements/stages.js";
import { documentsStand, standsWithRound } from "./requirements/branches.js";
import { runHome } from "./home/home.js";
import { prdDeliveries } from "./engine/prd-deliveries.js";
import { otherStartedBranches } from "./engine/start-from.js";
import { startButtonOf } from "./engine/start-card.js";
import { expandHome } from "./engine/worktree-setup.js";
import { startPath, writtenDirectory } from "./requirements/run-path.js";
import { preflightKey } from "./state/activity-keys.js";
import { PREFLIGHT_TITLE } from "./engine/preflight.js";
import { runPreparation } from "./preparation-command.js";
import { writeDurableMetadata } from "./control/durable-file.js";
import { enumerateWork, readWork, retainedAliases } from "./control/private-state.js";
import { runInspectionCommand } from "./control/client.js";
import { runDelivery } from "./delivery-command.js";
import { runAudit } from "./audit-command.js";
import { commandContracts } from "./control/help.js";
import { readFileSync } from "node:fs";
import { readBuildInfo, versionLine } from "./build-info.js";
import { KilnUpdate } from "./kiln-update.js";
import { tellHomeToSwitch } from "./home/home-update.js";
// The `kiln` command line: `kiln run <path>` (PRD AC-START-01, AC-CLI-02) resolves the PRD,
// takes the PRD's instance lock and port, and moves the feature forward (AC-CLI-01; technical
// design, "Where a Feature Stands"). `kiln add-repository <name>` asks a running Kiln for a
// repository (multi-repo AC-ADD-01; add-repository-command.ts).

import { basename, dirname, resolve, join } from "node:path";
import { Engine, type ResetOutcome, type ResetStartChecks, type StopReport, type TerminalEvent } from "./engine/engine.js";
import { recoverReset, resetFailureReason } from "./engine/reset.js";
import { recordedStageNumber } from "./engine/run-facts.js";
import { activityKeyKind } from "./state/activity-keys.js";
import type { Receipt } from "./control/commands.js";
import { originBranches } from "./engine/git-reads.js";
import { documentsFound, PR_TITLE } from "./engine/snapshot.js";
import { defaultBaseBranch, defaultSettings, prdTreeAtHead } from "./engine/worktree-setup.js";
import { findExecutable, WINDOWS_CTRL_C_GRACE_MS } from "./platform/helper-process.js";
import { isCloudServer } from "./platform/cloud-server.js";
import { KeepAwake } from "./platform/keep-awake.js";
import { openBrowser, type BrowserOpening } from "./platform/open-browser.js";
import { structureOf, type PhasePlan } from "./plan/phase-plan.js";
import { runAddRepository } from "./add-repository-command.js";
import type { FoundRepository } from "./engine/repositories.js";
import type { NamedRepositoryRow } from "./engine/plan-repositories.js";
import { featureNameFor, resolvePrdPath, type PrdLocation } from "./prd-location.js";
import { startLocalServer, type LocalServer } from "./server/local-server.js";
import { HOME_EXIT_WAITING_ENV, HomeLink, startingHome } from "./home/home-link.js";
import type { Readable } from "node:stream";
import { runStartChecks, startChecksPassed } from "./start-checks.js";
import { newPrdRecord } from "./state/new-record.js";
import { takeInstanceLock, viewAddress, PORT_RANGE } from "./state/instance-lock.js";
import { NewerSchemaError, readPrdRecord, writePrdRecord, type InterruptCause, type PrdRecord } from "./state/records.js";
import { prdStateDirectory, stateRoot } from "./state/state-files.js";
import { TransientStatus, formatDocumentsFound, formatOpenedLine, formatPhaseLine, formatRepositoryLine, formatResetLine, formatStartedLine, formatStartFailure, planColumns, terminalColors, type TerminalColors } from "./terminal-output.js";
import { formatCompletedPlanCheck, formatDecisionLine, formatFolderMissing, formatSummaryLine } from "./underway-output.js";
import { terminalWaivers, type AuditWaiverReader } from "./control/waiver-facts.js";
import { AuditStore } from "./audit/storage.js";
import type { AuditWaiverResult } from "./engine/waivers.js";
import { copyCommandDirectory } from "./installed-copy.js";
import { fileURLToPath } from "node:url";

export interface CommandContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  stdout: { write(text: string): unknown; isTTY?: boolean };
  stderr: { write(text: string): unknown; isTTY?: boolean };
  /** Where SIGINT, SIGHUP and SIGTERM arrive: the process itself, or a stand-in in tests. */
  signals?: { on(event: NodeJS.Signals, listener: () => void): unknown; off(event: NodeJS.Signals, listener: () => void): unknown };
  /**
   * Opens the browser view; resolves with what came of it. The platform's opener unless a test
   * gives one; `KILN_NO_BROWSER=1` leaves the browser alone, for tests that run the built command.
   */
  openBrowser?: (address: string) => Promise<BrowserOpening>;
  /** Called once the browser view is served, with its address; for tests. */
  onServing?: (address: string) => void;
  /** Standard input: a run the home screen started watches it end to notice that home is gone (Kiln Home Status and Navigation, "One Tab"). */
  stdin?: Readable;
}

/** Exit code for a command line Kiln can't act on: no path, an unknown command, a path that isn't one PRD. */
export const EXIT_USAGE = 2;
/** Exit code when a start check fails, the PRD is already running, or Kiln can't go on. */
export const EXIT_START_CHECKS_FAILED = 1;

/** Exit codes after a stop, 128 plus the signal's number, as a shell reports them. */
export const EXIT_SIGNALLED: Record<InterruptCause & ("sigint" | "sighup" | "sigterm"), number> = { sigint: 130, sighup: 129, sigterm: 143 };

const STOP_SIGNALS = ["SIGINT", "SIGHUP", "SIGTERM"] as const;

/**
 * Ctrl+C, a closed terminal and SIGTERM, handled the same way (AC-KEEP-02; technical design,
 * "Stopping a session"): the engine runs the stop sequence, and once it is done the command
 * returns, releasing the instance lock, then prints one line. A second Ctrl+C skips the rest of
 * the stop's wait. A closed terminal has nowhere to print.
 */
class StopControl {
  engine: Engine | undefined;
  /** The local server, closed once the engine's stop is done and before the lock is released. */
  server: LocalServer | undefined;
  /** The grey line saying what Kiln is busy with at startup, erased before anything else is printed. */
  readonly status: TransientStatus;
  /** What a stop prints when no engine is running yet. */
  fallback: StopReport = { text: "Kiln stopped.", grey: "Nothing was started." };
  /** What is stopping Kiln: a signal, or Exit Kiln on a finished run. */
  cause: (typeof STOP_SIGNALS)[number] | "EXIT" | undefined;
  private report: StopReport | undefined;
  private resolveDone!: (code: number) => void;
  /** Resolves with the exit code once a stop has finished. */
  readonly done = new Promise<number>((resolve) => (this.resolveDone = resolve));
  private readonly listeners = new Map<NodeJS.Signals, () => void>();

  constructor(private readonly context: CommandContext) {
    this.status = new TransientStatus(context.stdout, context.env);
    for (const signal of STOP_SIGNALS) {
      const listener = () => this.onSignal(signal);
      this.listeners.set(signal, listener);
      context.signals?.on(signal, listener);
    }
  }

  get stopping(): boolean {
    return this.cause !== undefined;
  }

  /** Ends the run with `code`, as when a reset step fails and the run has nothing left to serve. */
  end(code: number): void {
    this.resolveDone(code);
  }

  /**
   * Exit Kiln, from a finished run's page or `kiln exit` (Kiln After Delivery AC-EXIT-02): the
   * ordinary stop path, which releases keep-awake and helpers, closes the server and the instance
   * lock and prints the exit's last line, ending with code 0. A signal already stopping wins.
   */
  exit(): void {
    if (this.cause !== undefined) return;
    this.cause = "EXIT";
    this.status.hold();
    this.engine?.closeReaders();
    const stopped = this.engine ? this.engine.stop("sigterm") : Promise.resolve(this.fallback);
    void stopped.then(async (report) => {
      await this.server?.close();
      this.report = report;
      this.resolveDone(0);
    });
  }

  private onSignal(signal: (typeof STOP_SIGNALS)[number]): void {
    const cause = signal.toLowerCase() as "sigint" | "sighup" | "sigterm";
    if (this.cause !== undefined) {
      // A second Ctrl+C skips the rest of the wait, an exit's included.
      void this.engine?.stop(cause);
      return;
    }
    this.cause = signal;
    this.status.hold();
    this.engine?.closeReaders();
    const stopped = this.engine ? this.engine.stop(cause) : Promise.resolve(this.fallback);
    void stopped.then(async (report) => {
      // Step 5 of the stop: keep-awake was released by the engine; the server closes next.
      await this.server?.close();
      this.report = report;
      this.resolveDone(EXIT_SIGNALLED[cause]);
    });
  }

  /** Removes the handlers, then prints the stop's line, after the instance lock is released. */
  finish(): void {
    for (const [signal, listener] of this.listeners) this.context.signals?.off(signal, listener);
    this.status.clear();
    if (!this.report || this.cause === "SIGHUP") return;
    const colors = terminalColors(this.context.stdout, this.context.env);
    this.context.stdout.write(`${this.report.text}${this.report.grey ? ` ${colors.grey(this.report.grey)}` : ""}\n`);
  }
}

/**
 * Runs the `kiln` command line and returns its exit code.
 *
 *   await runKilnCommand(["run", "docs/prds/customer-returns/"], context)  // 0 when every start check passes
 */
export async function runKilnCommand(args: string[], context: CommandContext): Promise<number> {
  // AC-HELP-03: answered before anything else, so it needs no controller, Git or sign-in. A build
  // other than the release's names its commit and when it was built (build-info.ts).
  if (args.length === 1 && (args[0] === "--version" || args[0] === "-v")) {
    context.stdout.write(`${versionLine(KILN_VERSION, readBuildInfo(new URL("./build-info.json", import.meta.url)))}\n`);
    return 0;
  }
  // `kiln` with nothing named, or `kiln new`, opens the home screen (Kiln Requirements Stages AC-HOME-01).
  if (args.length === 0 || args.length === 1 && args[0] === "new") {
    const build = readBuildInfo(new URL("./build-info.json", import.meta.url));
    return runHome(context, { version: versionLine(KILN_VERSION, build), build: { version: KILN_VERSION, ...(build ? { build } : {}) } });
  }
  // Help and unknown commands are answered here from the command contracts.
  const inspection = await runInspectionCommand(args, context);
  if (inspection !== undefined) return inspection;
  const [command, ...rest] = args;
  if (command === "preparation") return runPreparation(rest, context);
  if (command === "delivery") return runDelivery(rest, context);
  if (command === "audit") return runAudit(rest, context);
  if (command === "add-repository") return runAddRepository(rest, context);
  if (command === "new") { context.stderr.write("kiln: kiln new takes no arguments.\nUsage: kiln new\nUse kiln new --help for details.\n"); return EXIT_USAGE; }
  if (rest.length === 0) return usageError(context);
  const resumeImmediately = rest.includes("--resume");
  let paths = rest.filter(arg => arg !== "--resume");
  // --branch picks among the branches that hold a PRD directory (Kiln Requirements Stages, "What `kiln run` accepts").
  const branchAt = paths.indexOf("--branch");
  const branchName = branchAt >= 0 ? paths[branchAt + 1] : undefined;
  if (branchAt >= 0) {
    if (branchName === undefined || branchName.startsWith("-") || paths.lastIndexOf("--branch") !== branchAt) return usageError(context, "kiln: --branch takes one branch name.");
    paths = paths.filter((_, index) => index !== branchAt && index !== branchAt + 1);
  }
  // A Kiln the home screen starts doesn't open its view at launch: the home page opens it (technical design, "Opening an item").
  const noOpen = paths.includes("--no-open");
  paths = paths.filter(arg => arg !== "--no-open");
  const planned = paths.length === 3 && paths[1] === "--prd" && /^[^/\\]+$/.test(paths[2]!) && ![".", ".."].includes(paths[2]!);
  if ((!planned && paths.length !== 1) || paths[0]!.startsWith("-") || rest.filter(arg => arg === "--resume").length > 1) return usageError(context, "kiln: kiln run takes one path and an optional --resume.");

  const pathArgument = planned ? join(paths[0]!, paths[2]!) : paths[0]!;
  const errColors = terminalColors(context.stderr, context.env);
  const git = findExecutable("git", context.env);
  if (!git) {
    // Without git the path can't be checked, so the name comes from the folder the path names.
    const absolute = resolve(context.cwd, pathArgument);
    const featureName = featureNameFor(basename(absolute.endsWith("-prd.md") ? dirname(absolute) : absolute));
    const problems = ["git isn't on the PATH."];

    if (!findExecutable("gh", context.env)) problems.push("gh isn't on the PATH.");
    context.stderr.write(`${formatStartFailure(featureName, "", { missingDocuments: [], problems }, errColors)}\n`);
    return EXIT_START_CHECKS_FAILED;
  }

  let resolution = await resolvePrdPath(pathArgument, context.cwd, git, context.env);
  if ("problem" in resolution) {
    const target = resolve(context.cwd, pathArgument);
    const matches = enumerateWork(context.env).work.filter(({ record }) => {
      if (!record.origin || !record.prdDirectory) return false;
      const dir = resolve(record.repository.mainCheckoutPath, record.prdDirectory);
      return target === dir || target === join(dir, basename(dir) + "-prd.md");
    });
    if (matches.length > 1) return usageError(context, "More than one run matches this path.");
    if (matches[0]) resolution = await resolvePrdPath(matches[0].canonical, context.cwd, git, context.env);
  }
  if ("problem" in resolution) return usageError(context, `kiln: ${resolution.problem}`);
  const { location } = resolution;
  const tools = { git, gh: findExecutable("gh", context.env), claude: findExecutable("claude", context.env), codex: findExecutable("codex", context.env), cursor: findExecutable("agent", context.env), antigravity: findExecutable("agy", context.env) };

  // The first step after resolving the PRD: its instance lock, which settles its port (AC-MULTI-04).
  const root = stateRoot(context.env);
  const direct = prdStateDirectory(root, location.mainCheckoutPath, location.repositoryName, location.prdDirectoryFromRoot);
  const matching = enumerateWork(context.env).work.filter(work => work.record.repository.mainCheckoutPath === location.mainCheckoutPath && work.record.origin && (work.record.origin.path === location.prdDirectoryFromRoot || work.record.prdDirectory === location.prdDirectoryFromRoot));
  if (matching.length > 1) return usageError(context, "More than one run matches this path.");
  const stateDirectory = matching[0]?.directory ?? direct;
  if (matching[0]) await followWrittenPrd(location, matching[0].record, context.cwd, git, context.env);
  const range = portRange(context.env);
  if ("problem" in range) {
    context.stderr.write(`${range.problem}\n`);
    return EXIT_START_CHECKS_FAILED;
  }
  const lock = await takeInstanceLock(root, stateDirectory, { range });
  if (!lock.taken) {
    if (lock.reason === "already_running") {
      context.stdout.write(`${location.featureName} is already running at ${viewAddress(lock.port, location.folderName)}\n`);
    } else if (lock.reason === "port_in_use") {
      context.stderr.write(`kiln: port ${lock.port}, kept for ${location.featureName}, is in use by another program. Free it and run kiln run again.\n`);
    } else {
      context.stderr.write(`kiln: every port from ${range.first} to ${range.last} is in use by a running kiln or another program.\n`);
    }
    return EXIT_START_CHECKS_FAILED;
  }

  const stop = new StopControl(context);
  // The home screen this run follows, the one that started it when its environment names one (Kiln Home Status and Navigation, "One Tab").
  const homeLink = new HomeLink({ ...(startingHome(context.env) ? { started: startingHome(context.env)! } : {}), ...(context.stdin ? { stdin: context.stdin } : {}), exitWaiting: context.env[HOME_EXIT_WAITING_ENV] === "1" });
  const run: KilnRun = { location, tools, context, stop, stateDirectory, port: lock.port, resumeImmediately, repositoryLinesSaid: new Set(), homeLink, ...(branchName !== undefined ? { branch: branchName } : {}), ...(noOpen ? { noOpen } : {}) };
  try {
    let record: PrdRecord | undefined;
    try {
      // A reset a stop or a failing step left unfinished is finished before the record is read (run restart "Recovery").
      recoverReset(stateDirectory, modelDefaultsPath(context.env));
    } catch (error) {
      context.stderr.write(`kiln: ${error instanceof Error ? error.message : String(error)}\n`);
      return EXIT_START_CHECKS_FAILED;
    }
    try {
      record = readPrdRecord(stateDirectory);
    } catch (error) {
      if (!(error instanceof NewerSchemaError)) throw error;
      context.stderr.write(`kiln: ${error.message}\n`);
      return EXIT_START_CHECKS_FAILED;
    }
    if (resumeImmediately && record?.startedAt === undefined) return usageError(context, "kiln: --resume requires an already-started execution. Run without --resume and start it on its page first.");
    // Which Kiln this is, before any check that takes a while (AC-START-09). A home screen that starts a run has said its own.
    if (!startingHome(context.env)) context.stdout.write(`${terminalColors(context.stdout, context.env).grey(`Kiln ${versionLine(KILN_VERSION, readBuildInfo(new URL("./build-info.json", import.meta.url)))}`)}\n`);
    const work = record?.startedAt === undefined ? notStarted(run, record) : underway(run, record);
    return await Promise.race([work, stop.done]);
  } finally {
    stop.status.clear();
    stop.engine?.close();
    await stop.server?.close();
    homeLink.dispose();
    lock.release();
    stop.finish();
  }
}

/**
 * A run from source material reset after its draft starts as the PRD it wrote, on the branch that
 * holds it (AC-BEGIN-08): the location moves to that PRD, keeping the run's folder name and title.
 */
async function followWrittenPrd(location: PrdLocation, saved: PrdRecord, cwd: string, git: string, env: NodeJS.ProcessEnv): Promise<void> {
  if (saved.prdDirectory && saved.startedAt === undefined && saved.prdDirectory !== location.prdDirectoryFromRoot) {
    const written = await resolvePrdPath(join(location.mainCheckoutPath, saved.prdDirectory), cwd, git, env);
    if ("location" in written) Object.assign(location, written.location);
  }
  location.folderName = basename(startPath(saved));
  location.featureName = saved.featureName;
}

interface KilnRun {
  resumeImmediately: boolean;
  location: PrdLocation;
  tools: { git: string; gh: string | undefined; claude: string | undefined; codex: string | undefined; cursor: string | undefined; antigravity: string | undefined };
  context: CommandContext;
  stop: StopControl;
  stateDirectory: string;
  port: number;
  /** What the search and the remembered answers said in this `kiln run`, each once (find repositories anywhere). */
  repositoryLinesSaid: Set<string>;
  /** `--branch`: which of the branches holding the PRD directory is the start. */
  branch?: string;
  /** `--no-open`: started by the home screen, whose page opens the view. */
  noOpen?: boolean;
  homeLink: HomeLink;
}

/** What the start checks need beyond the location: the saved repositories, the lines said, and for a PRD started by hand the branches no candidate (AC-BEGIN-08). */
function startContext(run: KilnRun, record: PrdRecord | undefined) {
  const main = run.location.mainCheckoutPath;
  const exclude = new Set(otherStartedBranches(run.stateDirectory).filter(other => resolve(expandHome(other.mainCheckoutPath)) === resolve(main)).map(other => other.branch));
  return { entries: record?.repositories ?? [], said: run.repositoryLinesSaid, exclude, ...(run.branch !== undefined ? { branch: run.branch } : {}), ...(record ? { deliveries: prdDeliveries(record, run.stateDirectory) } : {}) };
}

/**
 * A typed `kiln run --branch` is a person's choice of Start from, saved as one when it decided the
 * branch: the checkout holds no phase documents for the PRD. The home's own, sent with `--no-open`,
 * says only which branch its line reads (Kiln Pick Up Work Built by Hand AC-PICKUP-06).
 */
function saveTypedBranch(run: KilnRun, record: PrdRecord, report: Awaited<ReturnType<typeof runStartChecks>>): void {
  if (run.branch === undefined || run.noOpen || record.start || openBranch(report) !== run.branch) return;
  if (!report.startedByHand && !report.branchDocuments) return;
  record.start = { from: "existing", bringUpToDate: true };
  record.settings.featureBranch = run.branch;
}

/** The branch the start checks found holding the PRD's later work, when one does. */
const openBranch = (report: Awaited<ReturnType<typeof runStartChecks>>): string | undefined => (report.startedByHand?.branch ?? report.holdingBranch)?.name;

/** A PRD started by hand: where its documents stand, and the branch that holds it (AC-BEGIN-04). */
function adoptStartedByHand(record: PrdRecord, report: Awaited<ReturnType<typeof runStartChecks>>): void {
  if (!report.startedByHand || !record.requirements) return;
  const files = (report.origin?.files ?? []).map(file => basename(file));
  const folder = basename(record.prdDirectory!);
  // A committed round part-way through, which `kiln run` accepts, is named as the home screen names it (AC-BEGIN-04).
  const cancelled = report.plan ? structureOf(report.plan).filter(phase => phase.cancelled).map(phase => phase.fileName) : [];
  record.requirements.standsAt = standsWithRound(documentsStand(files, folder, cancelled), file => files.includes(file), folder);
  if (files.some(file => file === "technical-design.md" || file === `${folder}-technical-design.md`)) record.requirements.designFound = true;
  else delete record.requirements.designFound;
  const branch = report.startedByHand.branch;
  if (branch) record.requirements.holdingBranch = branch.name;
  else delete record.requirements.holdingBranch;
}

/**
 * A PRD whose phase plan the start checks found: today's Documents found with no requirements side,
 * even over a never-started record written before the plan existed, since a record never started
 * is not a run (AC-BEGIN-05).
 */
function adoptBuild(record: PrdRecord, report: Awaited<ReturnType<typeof runStartChecks>>): void {
  if (report.origin || !report.plan || record.startedAt !== undefined) return;
  delete record.requirements;
  if (record.origin?.kind === "prd") delete record.origin;
}

/** An engine over the PRD's record, with keep-awake for the sessions it runs. */
function makeEngine(
  run: KilnRun,
  record: PrdRecord,
  write: (line: string) => void,
  start?: { prdTree: string | undefined; plan: PhasePlan | undefined; repositories: FoundRepository[]; named?: NamedRepositoryRow[] },
  startChecks?: () => Promise<ResetStartChecks>,
): Engine {
  const { location, tools, context } = run;
  const colors = terminalColors(context.stdout, context.env);
  // Known from the instance lock, so a stop raised before the view is served still says where (AC-START-09).
  const address = viewAddress(run.port, location.folderName);
  const keepAwake = new KeepAwake({ featureName: location.featureName, env: context.env, notNeeded: isCloudServer(process.platform, context.env), onError: (message) => write(`${colors.amber("✗")} ${message}`) });
  const engine: Engine = new Engine({
    openStakeholderReview: async () => {
      const url = `${address}/stakeholder-review`;
      if (context.openBrowser) await context.openBrowser(url);
      else if (context.env.KILN_NO_BROWSER !== "1") await openBrowser(url, context.env);
    },
    paths: {
      mainCheckoutPath: location.mainCheckoutPath,
      suppliedCheckoutPath: location.checkoutRoot,
      repositoryName: location.repositoryName,
      folderName: location.folderName,
      prdDirectoryFromRoot: location.prdDirectoryFromRoot,
      featureName: location.featureName,
    },
    // A missing gh or claude fails its call, and so the check or session that needed it, as git's errors do.
    tools: { git: tools.git, gh: tools.gh ?? "gh", claude: tools.claude ?? "claude", ...(tools.codex ? { codex: tools.codex } : {}), cursor: tools.cursor ?? "agent", ...(tools.antigravity ? { antigravity: tools.antigravity } : {}) },
    env: context.env,
    stateDirectory: run.stateDirectory,
    record,
    ...(start?.prdTree === undefined ? {} : { prdTree: start.prdTree }),
    ...(start?.plan === undefined ? {} : { startPlan: start.plan }),
    ...(start === undefined ? {} : { namedRepositories: start.repositories }),
    ...(start?.named === undefined ? {} : { named: start.named }),
    ...kilnBinDirectory(context.env),
    onTerminal: (event) => {
      // Startup already prints the retained check in its ordinary decision line.
      if (event.kind === "completed_plan_checked" && !run.stop.server) return;
      if (event.kind === "folder_missing") event = { ...event, ...(run.stop.server ? { address: run.stop.server.address } : {}) };
      event = labelledEvent(event, (name) => engine.labelOf(name));
      write(formatTerminalEvent(event, engine.record, colors, (id) => new AuditStore(run.stateDirectory).read<AuditWaiverResult>(id), address) + (event.kind === "completed_plan_checked" ? ` Review ${run.stop.server!.address}` : ""));
    },
    keepAwake,
    onReset: (receipt) => afterReset(run, receipt),
    onExit: () => run.stop.exit(),
    ...(startChecks ? { startChecks } : {}),
  });
  const savedInspection = readWork(stateRoot(context.env), run.stateDirectory);
  const aliases = [...new Set([...retainedAliases(savedInspection).filter(path => !path.endsWith("-prd.md")), location.prdDirectory])];
  writeDurableMetadata(join(run.stateDirectory, "inspection-aliases.json"), { version: 1, execution_id: record.executionId!, canonical: savedInspection.canonical, aliases: aliases.map(path => ({ path, provenance: "git_resolved_at_controller_start" })) });
  run.stop.engine = engine;
  let historyRequested = false;
  const readHistoryOnce = () => {
    if (!historyRequested && engine.currentlyComplete && !run.stop.stopping) {
      historyRequested = true;
      void engine.refreshDeliveryHistory();
    }
  };
  engine.onChange(readHistoryOnce);
  queueMicrotask(readHistoryOnce);
  return engine;
}

/** A terminal event with each repository shown by its label, not Kiln's name for it (find repositories anywhere AC-FOLDER-02). */
export function labelledEvent(event: TerminalEvent, label: (name: string) => string): TerminalEvent {
  if (event.kind === "repository_added") return { ...event, name: label(event.name) };
  if (event.kind === "phase" && event.pushes) return { ...event, pushes: event.pushes.map((push) => ({ ...push, name: label(push.name) })) };
  if (event.kind === "pull_request" && event.opened) return { ...event, opened: event.opened.map((pull) => ({ ...pull, repository: label(pull.repository) })) };
  return event;
}

/** How long a failed reset's answer has to reach the page before the run closes the server and exits. */
const RESET_EXIT_DELAY_MS = 250;

/**
 * Step 5 of a reset, once the old journal settled its receipt (run restart "Doing it"): the start
 * checks, the not-started engine over the fresh record, published to the open pages, and the one
 * Reset line. A step that failed, or a step 5 that throws, ends the run with exit 1.
 */
async function afterReset(run: KilnRun, receipt: Receipt): Promise<ResetOutcome> {
  const fail = (reason: string): ResetOutcome => {
    run.context.stderr.write(`kiln: ${reason}\n`);
    // The page's answer goes out first; then the run closes the server, releases the lock and exits 1.
    setTimeout(() => run.stop.end(EXIT_START_CHECKS_FAILED), RESET_EXIT_DELAY_MS).unref();
    return { ok: false, reason };
  };
  if (receipt.state !== "completed") return fail(receipt.reason ?? resetFailureReason("the reset was interrupted"));
  try {
    const engine = await resetEngine(run);
    run.stop.server!.replaceEngine(engine);
    engine.checkBase();
    terminalWriter(run)(formatResetLine(new Date(), terminalColors(run.context.stdout, run.context.env)));
    return { ok: true, controlToken: engine.controlView().token };
  } catch (error) {
    return fail(`Kiln was reset but couldn't open the start page: ${error instanceof Error ? error.message : String(error)}. Run kiln run again.`);
  }
}

/**
 * The not-started engine a reset builds, as `kiln run` builds one for a saved not-started record,
 * without exiting when a check fails: the page shows the failure and Start waits (AC-RESET-04).
 */
async function resetEngine(run: KilnRun): Promise<Engine> {
  const { location, tools, context } = run;
  const git = { git: tools.git, env: context.env };
  const fresh = readPrdRecord(run.stateDirectory);
  if (fresh) await followWrittenPrd(location, fresh, context.cwd, tools.git, context.env);
  const startChecks = async (): Promise<ResetStartChecks> => {
    // gh is looked up on the PATH again, so installing it clears "gh isn't on the PATH." on reload.
    const report = await runStartChecks(location, { ...tools, gh: findExecutable("gh", context.env) }, context.env, undefined, startContext(run, readPrdRecord(run.stateDirectory)));
    return { report, prdTree: await prdTreeAtHead(git, location.checkoutRoot, location.prdDirectoryFromRoot) };
  };
  const checks = await startChecks();
  const record = readPrdRecord(run.stateDirectory);
  if (!record) throw new Error("the fresh record is missing");
  if (checks.report.github) record.repository.github = checks.report.github;
  if (record.origin && (!record.prdDirectory || checks.report.startedByHand)) {
    // The source material keeps its origin once a PRD was written from it; a PRD started by hand takes the one Kiln read.
    if (!record.prdDirectory || record.origin.kind === "prd") record.origin = checks.report.origin ?? record.origin;
    if (!record.prdDirectory) record.featureName = record.origin.title;
    record.requirements = newRequirements();
    record.settings.waitAtEarlyReview = true;
    record.settings.modelChoices.stages = {};
    adoptStartedByHand(record, checks.report);
  }
  adoptBuild(record, checks.report);
  await fillNamedBases(git, record, checks.report.repositories);
  writePrdRecord(run.stateDirectory, record);
  const engine = makeEngine(run, record, terminalWriter(run), { prdTree: checks.prdTree, plan: checks.report.plan, repositories: checks.report.repositories, named: checks.report.named }, startChecks);
  engine.resetStart = checks;
  await engine.openStartFrom({ branch: openBranch(checks.report) });
  return engine;
}

/** Each named repository without a base starts from v1's rule: develop on its origin, else origin's default branch (AC-SPACE-01). */
async function fillNamedBases(git: { git: string; env: NodeJS.ProcessEnv }, record: PrdRecord, repositories: FoundRepository[]): Promise<void> {
  const unset = repositories.filter((repository) => record.settings.bases[repository.name] === undefined);
  const origins = await Promise.all(unset.map((repository) => originBranches(git, repository.mainCheckoutPath)));
  unset.forEach((repository, index) => {
    const origin = origins[index]!;
    if (origin.ok) record.settings.bases[repository.name] = defaultBaseBranch(origin.value);
  });
}

/** Nothing more is printed once a stop begins; its own line comes last. */
function terminalWriter(run: KilnRun): (line: string) => void {
  return (line) => {
    if (run.stop.stopping) return;
    run.stop.status.clear();
    run.context.stdout.write(`${line}\n`);
  };
}

/** Shown on a terminal while `kiln run` checks things, each erased once the line it waits for prints. */
const STARTUP_STATUS = {
  startChecks: "Checking the documents and repositories…",
  reading: "Reading the plan and repositories…",
  deciding: "Checking what comes next; this can take a minute…",
};

/** One update state per `kiln run` process, however many times it serves the view (Kiln Update Notice, "One Update State per Kiln Process"). */
let kilnUpdate: KilnUpdate | undefined;

/** The run's update state: its terminal notice goes to the run's terminal unless a home screen started it (AC-UPD-01). */
function runUpdate(run: KilnRun): KilnUpdate {
  if (kilnUpdate) return kilnUpdate;
  const startedByHome = !!startingHome(run.context.env);
  const write = terminalWriter(run);
  const update = new KilnUpdate({ version: KILN_VERSION, build: readBuildInfo(new URL("./build-info.json", import.meta.url)), env: run.context.env, where: "run",
    ...(startedByHome ? {} : { write, amber: terminalColors(run.context.stdout, run.context.env).amber }) });
  // After an install from this run's page: the run finishes on its version, and the home it follows starts again on the new one (AC-UPD-09).
  update.onInstalled = async (version) => {
    update.say(`✓ Kiln ${version} installed. This run finishes on ${KILN_VERSION}.`);
    const followed = run.homeLink.followed;
    if (followed) update.homeAnswered(await tellHomeToSwitch(run.context.env, followed));
  };
  update.start();
  return kilnUpdate = update;
}

/** Serves the browser view, then opens it; resolves with its address and what came of opening it. */
async function serveAndOpen(run: KilnRun, engine: Engine, documents?: Parameters<typeof startLocalServer>[0]["documents"]): Promise<{ address: string; opening: BrowserOpening }> {
  const server = await startLocalServer({
    engine,
    ...(documents ? { documents } : {}),
    kilnUpdate: runUpdate(run),
    port: run.port,
    folderName: run.location.folderName,
    featureName: run.location.featureName,
    token: engine.record.token,
    homeLink: run.homeLink,
  });
  run.stop.server = server;
  run.context.onServing?.(server.address);
  const open = run.noOpen ? async (): Promise<BrowserOpening> => ({ kind: "opened" }) : run.context.openBrowser ?? ((address: string): Promise<BrowserOpening> => (run.context.env.KILN_NO_BROWSER === "1" ? Promise.resolve({ kind: "opened" }) : openBrowser(address, run.context.env)));
  return { address: server.address, opening: await open(server.address) };
}

/**
 * A feature not started: the start checks (AC-START-02), then Documents found, served by an
 * engine over the PRD's record, written now if this is the PRD's first `kiln run`. Kiln then
 * waits in the foreground for Start, and works on from there (AC-KEEP-01).
 */
async function notStarted(run: KilnRun, record: PrdRecord | undefined, startError?: string): Promise<number> {
  const { location, tools, context, stop } = run;
  const errColors = terminalColors(context.stderr, context.env);
  stop.status.show(STARTUP_STATUS.startChecks);
  const report = await runStartChecks(location, tools, context.env, undefined, startContext(run, record));
  // On Windows a Ctrl+C ends the checks' git and gh calls too, possibly before Kiln's handler
  // runs; a moment's wait lets the stop be seen before a failure is reported.
  if (!startChecksPassed(report) && process.platform === "win32") await new Promise((resolve) => setTimeout(resolve, WINDOWS_CTRL_C_GRACE_MS));
  if (stop.stopping) return stop.done;
  if (!startChecksPassed(report)) {
    stop.status.clear();
    context.stderr.write(`${formatStartFailure(location.featureName, location.prdDirectoryFromRoot, report, errColors)}\n`);
    return EXIT_START_CHECKS_FAILED;
  }

  const git = { git: tools.git, env: context.env };
  const paths = { mainCheckoutPath: location.mainCheckoutPath, repositoryName: location.repositoryName, folderName: location.folderName, prdDirectoryFromRoot: location.prdDirectoryFromRoot };
  const prdTree = await prdTreeAtHead(git, location.checkoutRoot, location.prdDirectoryFromRoot);
  if (record === undefined) {
    // The PRD's first kiln run: its record, with the default settings (AC-START-07, UI-004).
    const origin = await originBranches(git, location.mainCheckoutPath);
    record = newPrdRecord({
      mainCheckoutPath: location.mainCheckoutPath,
      repositoryName: location.repositoryName,
      github: report.github!,
      prdDirectoryFromRoot: location.prdDirectoryFromRoot,
      featureName: location.featureName,
      settings: defaultSettings(paths, origin.ok ? origin.value : undefined),
    });
  } else {
    record.repository.github = report.github!;
  }
  if (report.origin) {
    // Source material keeps its origin once a PRD was written from it (technical design, "Run identity").
    const written = record.origin && record.origin.kind !== "prd" && record.prdDirectory && report.startedByHand;
    if (!written) {
      record.origin = report.origin;
      record.featureName = location.featureName = report.origin.title;
    }
    record.requirements ??= newRequirements();
    record.settings.waitAtEarlyReview ??= true;
    record.settings.modelChoices.stages ??= {};
    if (report.origin.kind !== "prd" && record.prdDirectory === report.origin.path) delete record.prdDirectory;
    adoptStartedByHand(record, report);
  }
  adoptBuild(record, report);
  saveTypedBranch(run, record, report);
  await fillNamedBases(git, record, report.repositories);
  if (stop.stopping) return stop.done;
  writePrdRecord(run.stateDirectory, record);

  const write = terminalWriter(run);
  const engine = makeEngine(run, record, write, { prdTree, plan: report.plan, repositories: report.repositories, named: report.named });
  for (const text of run.repositoryLinesSaid) engine.repositoryLinesSaid.add(text);
  await engine.openStartFrom({ branch: openBranch(report) });
  if (startError !== undefined) engine.startError = startError;
  const branchDocuments = report.branchDocuments;
  const documents = report.plan && documentsFound(location.prdDirectory, location.folderName, report.plan, { ...report.found, repositories: report.repositories, namedCount: report.named.length }, engine.labelOf(location.repositoryName), ...(branchDocuments ? [(name: string) => branchDocuments[`${location.prdDirectoryFromRoot}/${name}`] ?? ""] : []));
  const outColors = terminalColors(context.stdout, context.env);
  for (const text of report.lines) write(formatRepositoryLine(new Date(), text, outColors));
  const locating = engine.locatingRepositories.map((row) => row.question!.repository);
  if (report.startedByHand && record.requirements?.standsAt) write(`Found ${record.featureName}, started by hand: ${record.requirements.standsAt}${report.startedByHand.branch ? `, on ${report.startedByHand.branch.name}` : ""}. Waiting for you to start it.`);
  else if (report.origin) write(`Found ${report.origin.title} at ${report.origin.commit.slice(0, 7)}. Waiting for you to start it.`);
  else write(formatDocumentsFound(location.featureName, report.found, outColors, engine.plannedRepositories.length + locating.length, locating.length));
  const { address, opening } = await serveAndOpen(run, engine, documents);
  write(formatOpenedLine(address, opening, outColors, { button: startButtonOf(record), locating }));
  // Kiln lives in its terminal until Ctrl+C or a closed terminal (AC-KEEP-01); Start comes from the view.
  return stop.done;
}

/** A feature underway: finish any setup, judge what the record says, serve the view, and carry on (AC-CLI-01). */
async function underway(run: KilnRun, record: PrdRecord): Promise<number> {
  const { context, stop } = run;
  const colors = terminalColors(context.stdout, context.env);
  const write = terminalWriter(run);
  const engine = makeEngine(run, record, write);
  stop.status.show(STARTUP_STATUS.reading);
  {
    const prepared = await engine.prepare();
    if (stop.stopping) return await stop.done;
    if (!prepared.ok) {
      // Setup failed and was undone, so the feature isn't underway: Documents found, showing git's error.
      engine.close();
      return notStarted(run, engine.record, engine.startError);
    }
  }
  // A missing folder is the answer (AC-GONE-03): no summary or ● line, nothing judged or started. A live session an
  // earlier Kiln left is still adopted and watched, so Start waits for it and its end is recorded (AC-SAFE-01).
  if (engine.folderMissing) {
    await engine.adoptLeftOverLive();
    const { address, opening } = await serveAndOpen(run, engine);
    if (engine.folderMissing) write(formatFolderMissing(engine.folderMissing, opening.kind === "opened" ? address : undefined, colors));
    if (opening.kind !== "opened") write(formatOpenedLine(address, opening, colors));
    stop.status.clear();
    engine.startupFinished();
    return stop.done;
  }
  write(formatSummaryLine(engine, colors));
  // Judging a stopped or interrupted phase reruns its checks, and choosing an agent can read each one's usage; say it takes a while.
  stop.status.show(STARTUP_STATUS.deciding);
  const decision = await engine.decide({ review: !run.resumeImmediately, resume: run.resumeImmediately });
  if (stop.stopping) return await stop.done;
  const { address, opening } = await serveAndOpen(run, engine);
  const openedAddress = opening.kind === "opened" ? address : undefined;
  // A folder can go missing between the plan read and the judgement; the guard in decide() then answers.
  const missing = engine.folderMissing as Engine["folderMissing"];
  if (decision.kind === "folder_missing" && missing) write(formatFolderMissing(missing, openedAddress, colors));
  else write(formatDecisionLine(decision, engine, colors, openedAddress));
  if (opening.kind !== "opened") write(formatOpenedLine(address, opening, colors));
  stop.status.clear();
  engine.startupFinished();
  // Default restarts stay at review; --resume permits eligible continuation after serving.
  await engine.continue();
  // Kiln stays in the foreground, through Needs you, a pause and Complete, until Ctrl+C (AC-KEEP-01).
  return stop.done;
}

/**
 * A terminal event's line. A phase, audit or final delivery that completes with waived checks says
 * so, with the waiver's time and source and any warning marker (waivers AC-WAIVE-10):
 *
 *   "19:16  3   Dev delivery fixes   complete · 1 check waived 2026-11-01 19:16 EST · browser · alex"
 */
export function formatTerminalEvent(event: TerminalEvent, record: PrdRecord, colors: TerminalColors, readAudit?: AuditWaiverReader, viewAddress?: string): string {
  const line = formatEventLine(event, record, colors, viewAddress);
  const key = event.kind === "phase" && event.event === "done" ? event.phaseId : event.kind === "audit" && event.event === "done" ? (event.preflight ? preflightKey(event.activityId) : `audit-${event.activityId}`) : event.kind === "pull_request" && (event.event === "completed" || event.event === "opened") ? "pr" : undefined;
  if (key === undefined || !record.phases?.[key]?.doneAt) return line;
  const { suffix, warnings } = terminalWaivers(record, key, readAudit);
  const notes = warnings.map(warning => `\n${" ".repeat(10)}${colors.amber(warning)}`).join("");
  if (!suffix) return `${line}${notes}`;
  const complete = (at: Date, id: string, title: string) => `${formatPhaseLine(at, id, title, { kind: "completed", summary: "" }, planColumns(record.plan ?? []), colors)} ${colors.amber(suffix)}${notes}`;
  // A phase completed on its own waiver, or one that pushed nothing, reads complete, never done · pushed.
  if (event.kind === "phase" && (record.phases[key]?.waiverId || (!event.pushedSha && !event.pushes?.length))) return complete(event.at, event.phaseId, event.title);
  // A preflight marked complete reads as a waived audit's line; one whose Codex check was waived and read no report says No report too.
  if (event.kind === "audit" && event.preflight) return event.preflight.outcome === "no_report" ? `${line} ${colors.amber(suffix)}${notes}` : complete(event.at, "PF", PREFLIGHT_TITLE);
  // An audit completed with waived checks reads complete · 1 check waived, never Audit result recorded.
  if (event.kind === "audit") return complete(event.at, "", auditTitle(event));
  // A final delivery completed on a waiver with no pull request opened is Final delivery complete, never opened #0.
  if (event.kind === "pull_request" && event.event === "opened" && !event.number && !event.opened?.length) return complete(event.at, "PR", "Final delivery");
  return `${line} ${colors.amber(suffix)}${notes}`;
}

/**
 * The build preflight's line, printed as an audit titled Preflight with id PF (build preflight
 * "Display Contract"): Ready prints "complete · Ready"; No report prints "complete · No report" in
 * amber, with its reason on an amber note line beneath when it launched no session.
 */
function preflightLine(event: Extract<TerminalEvent, { kind: "audit" }>, columns: ReturnType<typeof planColumns>, colors: TerminalColors, where: { viewAddress?: string }): string {
  if (event.event !== "done") return formatPhaseLine(event.at, "PF", PREFLIGHT_TITLE, event.event === "waiting" ? { kind: "waiting", label: event.limit?.label ?? "A usage limit", ...(event.limit?.resetsAt ? { resetsAt: event.limit.resetsAt } : {}) } : { kind: event.event, ...where }, columns, colors);
  if (event.preflight?.outcome === "ready") return formatPhaseLine(event.at, "PF", PREFLIGHT_TITLE, { kind: "completed", summary: "Ready" }, columns, colors);
  if (event.preflight?.outcome === "no_report") {
    const line = formatPhaseLine(event.at, "PF", PREFLIGHT_TITLE, { kind: "completed", summary: "No report", warn: true }, columns, colors);
    return event.preflight.reason ? `${line}\n${" ".repeat(10)}${colors.amber(event.preflight.reason)}` : line;
  }
  return formatPhaseLine(event.at, "PF", PREFLIGHT_TITLE, { kind: "completed", summary: "" }, columns, colors);
}

/** An audit's title on its terminal line: "Delivery audit · Loop 1 · max 4", "Fixing tests · Batch 1 of 2 from test audit loop 1 · 17 gaps" (AC-AUDIT-01, Kiln Planned Test Fix Batches AC-BATCH-03). */
function auditTitle(event: Extract<TerminalEvent, { kind: "audit" }>): string {
  return event.line ? `${event.title} · ${event.line}` : event.title;
}

/** What stands for a piece of work in the terminal's second column: a phase by its id, a requirements stage by the mark in its circle on the plan, "R2" (Kiln Follow Your Run UI AC-JOURNEY-04). */
const lineId = (record: PrdRecord, key: string) => activityKeyKind(key) === "requirements" ? `R${recordedStageNumber(record, key) ?? ""}` : key;

function formatEventLine(event: TerminalEvent, record: PrdRecord, colors: TerminalColors, viewAddress?: string): string {
  const columns = planColumns(record.plan ?? []);
  const where = viewAddress === undefined ? {} : { viewAddress };
  switch (event.kind) {
    case "completed_plan_checked": return formatCompletedPlanCheck(event.check, writtenDirectory(record));
    case "folder_missing": return formatFolderMissing(event.view, event.address, colors);
    case "plan_updated": return `${event.at.toLocaleTimeString()}  Added phases ${event.addedPhaseIds.join(", ")} · ${event.remainingCount} unfinished phases remain. Plan: ${event.source}`;
    case "audit":
      if (event.preflight) return preflightLine(event, columns, colors, where);
      return formatPhaseLine(event.at, "", auditTitle(event), event.event === "done" ? { kind: "completed", summary: "Audit result recorded" } : event.event === "waiting" ? { kind: "waiting", label: event.limit?.label ?? "A usage limit", ...(event.limit?.resetsAt ? { resetsAt: event.limit.resetsAt } : {}) } : { kind: event.event, ...where }, columns, colors);
    case "delivery": return `${event.at.toLocaleTimeString()}  ${event.repository} · ${event.environment} · ${event.stage}: ${event.outcome}`;
    case "prd_started":
      return formatStartedLine(event.at, event.branch, event.baseBranch, colors, event.repositoryCount);
    case "phase":
      return formatPhaseLine(
        event.at,
        lineId(record, event.phaseId),
        event.title,
        event.event === "done"
          ? { kind: "done", pushedSha: event.pushedSha ?? "", ...(event.pushes ? { pushes: event.pushes } : {}) }
          : event.event === "waiting"
            ? { kind: "waiting", label: event.limit?.label ?? "A usage limit", ...(event.limit?.resetsAt === undefined ? {} : { resetsAt: event.limit.resetsAt }) }
            : { kind: event.event, ...where },
        columns,
        colors,
      );
    case "repository_added":
      return formatPhaseLine(event.at, lineId(record, event.phaseId), event.title, { kind: "added", name: event.name }, columns, colors);
    case "pull_request":
      return formatPhaseLine(
        event.at,
        "PR",
        record.developmentAuthorization?.enabled ? "Finalize delivery" : PR_TITLE,
        event.event === "completed"
          ? { kind: "completed", summary: event.summary ?? "Work already merged" }
        : event.event === "opened"
          ? { kind: "opened", number: event.number ?? 0, ...(event.opened ? { opened: event.opened } : {}) }
          : event.event === "waiting"
            ? { kind: "waiting", label: event.limit?.label ?? "A usage limit", ...(event.limit?.resetsAt === undefined ? {} : { resetsAt: event.limit.resetsAt }) }
            : { kind: event.event, ...where },
        columns,
        colors,
      );
    case "merge":
      return formatPhaseLine(
        event.at,
        "M",
        "Merge",
        event.event === "merged"
          ? { kind: "completed", summary: event.summary ?? "Merged" }
          : event.event === "waiting"
            ? { kind: "waiting", label: event.limit?.label ?? "A usage limit", ...(event.limit?.resetsAt === undefined ? {} : { resetsAt: event.limit.resetsAt }) }
            : { kind: event.event, ...where },
        columns,
        colors,
      );
    case "plan_push":
      return formatPhaseLine(
        event.at,
        "P",
        "Push the plan",
        event.event === "pushed"
          ? { kind: "completed", summary: "Pushed" }
          : event.event === "waiting"
            ? { kind: "waiting", label: event.limit?.label ?? "A usage limit", ...(event.limit?.resetsAt === undefined ? {} : { resetsAt: event.limit.resetsAt }) }
            : { kind: event.event, ...where },
        columns,
        colors,
      );
    case "run":
      return formatPhaseLine(event.at, "R", "The run", { kind: event.event, ...where }, columns, colors);
    case "message":
      return `${colors.amber("✗")} ${event.text}`;
    case "repository_line":
      return formatRepositoryLine(event.at, event.text, colors, event.rest);
  }
}

/**
 * The ports Kiln assigns from: 4700 to 4799, or the block `KILN_PORT_RANGE=<first>-<last>` names
 * (technical design, "Ports and one Kiln per PRD"), so that machines whose views are tunnelled
 * to one computer can each keep to their own block. A value that isn't two ports from 1024 to
 * 65535, the first no greater than the last, is refused rather than ignored:
 *
 *   portRange({ KILN_PORT_RANGE: "4800-4899" })  // { first: 4800, last: 4899 }
 *   portRange({ KILN_PORT_RANGE: "4899-4800" })  // { problem: "kiln: KILN_PORT_RANGE is 4899-4800; …" }
 */
function portRange(env: NodeJS.ProcessEnv): { first: number; last: number } | { problem: string } {
  const value = env.KILN_PORT_RANGE;
  if (value === undefined || value === "") return PORT_RANGE;
  const match = /^(\d+)-(\d+)$/.exec(value);
  const first = Number(match?.[1]);
  const last = Number(match?.[2]);
  if (match && first >= 1024 && last <= 65535 && first <= last) return { first, last };
  return { problem: `kiln: KILN_PORT_RANGE is ${value}; it must be <first>-<last>, two ports from 1024 to 65535 with the first no greater than the last, such as 4800-4899.` };
}

/**
 * On macOS and Linux, the directory of the `kiln` the person ran, put first on each session's
 * PATH so `kiln add-repository` reaches this Kiln: npm links `kiln` to `dist/cli.js`, and Node
 * keeps the link's path in `process.argv[1]`. On Windows npm's shim hides it, so PATH is left
 * as it is (multi-repo technical design, "The command"). Running from a private copy, it is
 * the copy's own `kiln`, since npm's may be a newer version by now (Kiln Upgrade While Running, AC-UPG-01).
 */
function kilnBinDirectory(env: NodeJS.ProcessEnv): { kilnBinDirectory?: string } {
  const copy = copyCommandDirectory(fileURLToPath(new URL("..", import.meta.url)), env);
  if (copy) return { kilnBinDirectory: copy };
  const script = process.argv[1];
  if (process.platform === "win32" || script === undefined || basename(script) !== "kiln") return {};
  return { kilnBinDirectory: dirname(script) };
}

/** The installed package's version, from Kiln's own `package.json`. */
const KILN_VERSION = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;

const RUN_USAGE = `Usage: ${commandContracts.find(c => c.path.join(" ") === "run")!.usage}`;

/**
 * A `kiln run` usage error shows only `kiln run`'s usage (AC-HELP-04):
 *
 *   kiln: kiln run takes one path and an optional --resume.
 *   Usage: kiln run <PRD-path> [--resume]
 *   Use kiln run --help for details.
 */
function usageError(context: CommandContext, message?: string): number {
  context.stderr.write(`${message ? `${message}\n` : ""}${RUN_USAGE}\nUse kiln run --help for details.\n`);
  return EXIT_USAGE;
}

