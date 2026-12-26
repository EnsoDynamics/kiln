import { expect, vi } from "vitest";
import { readGate } from "../live/gate.js";
import * as auditWorkflow from "../audit/workflow.js";
// A feature ready to run through the engine in a test: a real repository whose `origin` is a
// local bare repository, the fixture PRD pushed to `develop`, the stand-in `claude` and `gh`,
// and a fresh record, as Documents found would leave it just before Start.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inspectSource } from "../requirements/source.js";
import { newRequirements } from "../requirements/stages.js";
import { Engine, type EngineOptions, type TerminalEvent } from "../engine/engine.js";
import { originBranches } from "../engine/git-reads.js";
import { defaultSettings, prdTreeAtHead } from "../engine/worktree-setup.js";
import { findExecutable } from "../platform/helper-process.js";
import { featureNameFor } from "../prd-location.js";
import { newPrdRecord } from "../state/new-record.js";
import { readPrdRecord } from "../state/records.js";
import { readJsonLines, prdStateDirectory, stateRoot } from "../state/state-files.js";
import { FOLDER, prdDirectoryFiles, prdWithClosedPhases } from "./fixture-documents.js";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, installStandIns, type Sandbox } from "./git-repositories.js";

export interface ScenarioSession {
  actions: Record<string, unknown>[];
  /** A resume whose transcript is gone (the stand-in's header lists these). */
  noInit?: boolean;
  /** No transcript is kept. */
  noTranscript?: boolean;
}

export interface Harness {
  sandbox: Sandbox;
  repository: string;
  origin: string;
  engine: Engine;
  events: TerminalEvent[];
  env: NodeJS.ProcessEnv;
  scenarioPath: string;
  ghStatePath: string;
  stateDirectory: string;
  tools: { git: string; gh: string; claude: string };
  /** Every launch of the stand-in `claude`: its arguments, working directory and prompt. */
  /** Every session launch but requirements plan reads, which take their own scripts and belong to no PRD. */
  claudeCalls(): { args: string[]; cwd: string; prompt: string }[];
  /** The requirements plan reads launched. */
  planReadCalls(): { args: string[]; cwd: string; prompt: string }[];
  ghCalls(): string[][];
  setPulls(pulls: unknown[] | { fail: string }): void;
  /** Sets what `gh pr view` answers, keyed "<owner>/<name>#<n>" (see recordedPullRequest), keeping the stand-in's other state. */
  setPullRequestViews(views: Record<string, unknown>): void;
  /** Gives the repository the GitHub origin a real run has (acme/acme-shop), served by the local bare origin, so the main checkout is found (Kiln After Delivery, "The Plan Check", step 2). */
  useGithubOrigin(): void;
  /** A new engine over the same record and state, as the next `kiln run` makes. */
  reopen(): Engine;
  /**
   * A new engine over the record as it is on disk, as the next `kiln run` after a stop reads it:
   * a stopped engine's in-memory record may hold what it was told not to write.
   */
  reopenFromDisk(): Engine;
  /** A new feature's engine for another PRD folder in the same repository, sharing the scenario. */
  engineFor(folder: string): Promise<Engine>;
  /** The git calls Kiln itself made, when `logGit` is on: one argument list per call. */
  kilnGitCalls(): string[];
  cleanup(): Promise<void>;
}

export interface HarnessOptions {
  /** Existing workflow scenarios start after the test user has reviewed the personal subscription. */
  reviewSpending?: boolean;
  /** Existing boundary tests isolate audits as an already-current gate. Audit workflow
   * tests opt into real routing; installed-provider proofs cover the actual boundary. */
  auditCycles?: boolean;
  /** Installs a `build-preflight` skill, so every Start runs the build preflight first (build preflight AC-PREFLIGHT-01). */
  preflight?: boolean;
  sessions: ScenarioSession[];
  /** The scripts of phases that may run at once, by phase id; a phase named here takes none of `sessions`. */
  phaseSessions?: Record<string, ScenarioSession[]>;
  /** Requirements plan reads, each taking the next; with none, a read returns no plan. */
  planSessions?: ScenarioSession[];
  folder?: string;
  sourceBrief?: string;
  files?: Record<string, string>;
  /** Overrides the stand-in claude path, such as a missing executable. */
  claude?: string;
  /** More PRD folders committed beside the first, with the same fixture documents. */
  extraFolders?: string[];
  /** The repository's only branch, `develop` unless given; origin's default branch too. */
  branch?: string;
  /** Engine options every engine this harness makes gets, such as a sleep reader or keep-awake. */
  engineOptions?: Partial<EngineOptions>;
  /**
   * Logs every git call Kiln makes, through git's own event trace (GIT_TRACE2_EVENT) in Kiln's
   * environment, so it works on every platform with no wrapper for cmd.exe to expand `%` in.
   */
  logGit?: boolean;
  /** Kiln's git in place of the real one, such as a script that holds one command; the harness's own git calls stay real. */
  git?: string;
}

/**
 * The git calls Kiln started, from git's event trace, each as its arguments joined by spaces. A
 * git that git itself starts (such as the checkout inside `worktree add`) has its parent's session
 * ID before a slash in its own, so only calls with no parent are Kiln's.
 *
 *   kilnGitCalls(gitLog)  // ["rev-parse --show-toplevel", "status --porcelain", …]
 */
function kilnGitCalls(gitLog: string): string[] {
  if (!existsSync(gitLog)) return [];
  return readFileSync(gitLog, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as { event: string; sid: string; argv?: string[] })
    .filter((event) => event.event === "start" && !event.sid.includes("/"))
    .map((event) => event.argv!.slice(1).join(" "));
}

const PLAN_READ_PROMPT = /^Read the installed Enso Method's requirements plan/;

/** What a stand-in has logged so far. A line counts once it has ended, since a test can read the log while the stand-in is still writing one. */
const loggedCalls = <T>(path: string): T[] => (existsSync(path) ? readFileSync(path, "utf8") : "").split("\n").slice(0, -1).map((line) => JSON.parse(line) as T);

export async function createHarness(options: HarnessOptions): Promise<Harness> {
  const auditGate = options.auditCycles ? undefined : vi.spyOn(auditWorkflow, "auditNext").mockResolvedValue("final_delivery");
  const sandbox = createSandbox();
  const origin = createBareOrigin(sandbox, "acme-shop");
  const repository = createRepository(sandbox, "acme-shop", origin);
  const folder = options.folder ?? FOLDER;
  if (options.sourceBrief) commitFiles(sandbox, repository, `source-material/${folder}`, { [`${folder}-brief.md`]: options.sourceBrief });
  else commitFiles(sandbox, repository, `docs/prds/${folder}`, options.files ?? prdDirectoryFiles());
  for (const extra of options.extraFolders ?? []) {
    const files = Object.fromEntries(Object.entries(prdDirectoryFiles()).map(([name, text]) => [name === `${FOLDER}-prd.md` ? `${extra}-prd.md` : name, text]));
    commitFiles(sandbox, repository, `docs/prds/${extra}`, files);
  }
  const branch = options.branch ?? "develop";
  if (branch !== "develop") {
    git(sandbox, repository, "branch", "-q", "-m", "develop", branch);
    git(sandbox, origin, "symbolic-ref", "HEAD", `refs/heads/${branch}`);
  }
  git(sandbox, repository, "push", "-q", "origin", branch);

  if (options.preflight) installPreflightSkill(sandbox.root);
  const standIns = installStandIns(join(sandbox.root, "bin"));
  const scenarioPath = join(sandbox.root, "scenario.json");
  const ghStatePath = join(sandbox.root, "gh-state.json");
  writeFileSync(scenarioPath, JSON.stringify({ sessions: options.sessions, ...(options.phaseSessions ? { phaseSessions: options.phaseSessions } : {}), ...(options.planSessions ? { planSessions: options.planSessions } : {}) }));
  writeFileSync(ghStatePath, JSON.stringify({ pulls: [] }));
  const env: NodeJS.ProcessEnv = { ...sandbox.env, KILN_STANDIN_VERSION: "2.1.332", KILN_STANDIN_SCENARIO: scenarioPath, KILN_STANDIN_GH_STATE: ghStatePath };
  const realGit = findExecutable("git", env)!;
  // The harness's own git calls aren't Kiln's, so they run without the trace.
  const gitContext = { git: realGit, env: { ...env } };
  const gitLog = join(sandbox.root, "kiln-git.log");
  if (options.logGit) env.GIT_TRACE2_EVENT = gitLog;
  const tools = { git: options.git ?? realGit, gh: standIns.gh, claude: options.claude ?? standIns.claude };
  const events: TerminalEvent[] = [];

  const newFeature = async (name: string) => {
    const paths = { mainCheckoutPath: repository, repositoryName: "acme-shop", folderName: name, prdDirectoryFromRoot: options.sourceBrief ? `source-material/${name}` : `docs/prds/${name}`, featureName: featureNameFor(name) };
    const branches = await originBranches(gitContext, repository);
    const record = newPrdRecord({
      mainCheckoutPath: repository,
      repositoryName: "acme-shop",
      github: "acme/acme-shop",
      prdDirectoryFromRoot: paths.prdDirectoryFromRoot,
      featureName: paths.featureName,
      settings: defaultSettings(paths, branches.ok ? branches.value : undefined),
    });
    if (options.sourceBrief) {
      const source = await inspectSource(gitContext, repository, paths.prdDirectoryFromRoot);
      if ("problem" in source) throw new Error(source.problem);
      delete record.prdDirectory;
      record.origin = source.origin;
      record.requirements = newRequirements();
      const skill = join(sandbox.root, "claude-config", "skills", "using-the-enso-method");
      mkdirSync(skill, { recursive: true });
      writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
    }
    const stateDirectory = prdStateDirectory(stateRoot(env), repository, "acme-shop", paths.prdDirectoryFromRoot);
    const prdTree = await prdTreeAtHead(gitContext, repository, paths.prdDirectoryFromRoot);
    return { paths, record, stateDirectory, prdTree };
  };
  const feature = await newFeature(folder);
  const engines = new Set<Engine>();
  const engineOver = (f: Awaited<ReturnType<typeof newFeature>>, record = f.record) => {
    const engine = new Engine({
      paths: f.paths,
      tools,
      env,
      stateDirectory: f.stateDirectory,
      record,
      ...(f.prdTree ? { prdTree: f.prdTree } : {}),
      onTerminal: (event) => events.push(event),
      originRetryMs: 0,
      // No real sleep readings in tests unless one asks: a test machine that sleeps mid-run mustn't change a verdict.
      sleepReader: { next: () => Promise.resolve([]) },
      // A launch that fails is made again after moments, not the 5 and 15 seconds a person's Kiln waits.
      launchBackoffMs: [20, 20],
      ...options.engineOptions,
    });
    engines.add(engine);
    return engine;
  };
  const make = () => engineOver(feature, harness.engine?.record ?? feature.record);
  const stateDirectory = feature.stateDirectory;

  async function prepareFixtureAgent(engine: Engine) {
    // The readings Kiln takes as it starts finish first, so the Refresh below reads again rather than joining them, as a person's later press would.
    await waitFor(() => engine.installedAgents().every(id => !engine.readers[id].state.pending));
    await engine.refreshAgents();
    if (options.reviewSpending !== false && !options.claude) {
      const next = engine.billing.view.next;
      if (next?.spending?.charges[0]?.required === "warning") {
        await engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: next.readingId, kind: "warning", approved: true });
      }
    }
  }
  const harness: Harness = {
    sandbox,
    repository,
    origin,
    engine: undefined as unknown as Engine,
    events,
    env,
    scenarioPath,
    ghStatePath,
    stateDirectory,
    tools,
    claudeCalls: () => loggedCalls<{ args: string[]; cwd: string; prompt: string }>(`${scenarioPath}.calls.jsonl`).filter(call => !PLAN_READ_PROMPT.test(call.prompt)),
    planReadCalls: () => loggedCalls<{ args: string[]; cwd: string; prompt: string }>(`${scenarioPath}.calls.jsonl`).filter(call => PLAN_READ_PROMPT.test(call.prompt)),
    ghCalls: () => loggedCalls(`${ghStatePath}.calls.jsonl`),
    setPulls: (pulls) => writeFileSync(ghStatePath, JSON.stringify(Array.isArray(pulls) ? { pulls } : pulls)),
    useGithubOrigin: () => {
      git(sandbox, repository, "config", `url.${origin}.insteadOf`, "https://github.com/acme/acme-shop.git");
      git(sandbox, repository, "remote", "set-url", "origin", "https://github.com/acme/acme-shop.git");
    },
    setPullRequestViews: (views) => writeFileSync(ghStatePath, JSON.stringify({ ...JSON.parse(readFileSync(ghStatePath, "utf8")) as object, views })),
    reopen: () => { harness.engine.close(); return harness.engine = make(); },
    reopenFromDisk: () => { harness.engine.close(); return harness.engine = engineOver(feature, readPrdRecord(feature.stateDirectory)!); },
    engineFor: async (name) => { const engine = engineOver(await newFeature(name)); await prepareFixtureAgent(engine); return engine; },
    kilnGitCalls: () => kilnGitCalls(gitLog),
    cleanup: async () => {
      // close() releases watchers; stop() also drains the sessions and Git helpers that
      // may still be writing into the sandbox. Remove it only after they have stopped. A test
      // that sets harness.engine to an Engine it built itself has that one stopped too.
      await Promise.all([...new Set([...engines, harness.engine])].map(engine => engine.stop("sigint")));
      auditGate?.mockRestore();
      await sandbox.cleanup();
    },
  };
  harness.engine = make();
  await prepareFixtureAgent(harness.engine);
  return harness;
}

/** A phase session that does the work and lands it: build, close, commit, push, and a final message. */
export function landingSession(file = "src/change.txt", content = "work\n"): ScenarioSession {
  return {
    actions: [
      { skill: "enso-method:implement-from-requirements" },
      { write: { path: file, content } },
      { skill: "enso-method:deliverable-review" },
      { close: true },
      { commit: "feat: the phase" },
      { skill: "enso-method:refactor-pass" },
      { push: true },
      { result: "Phase landed." },
      { exit: 0 },
    ],
  };
}

/** A successful exit alone would also allow unrecognised input. Check the actual saved operations. */
export function expectScriptedCheckpoints(h: Harness, key: string, tools: string[]) {
  if (process.platform !== "darwin") return;
  const live = h.engine.latestSession(key)!.runs.at(-1)!.live!;
  const gate = readGate(live.gateDirectory);
  expect(gate.contract).toBeUndefined();
  expect(Object.values(gate.operations)).toMatchObject(tools.map(name => ({ name, hookSettled: true, settled: true })));

  const hooks = readJsonLines<{
    event: string; status: number; inProcess: boolean;
    input: { session_id: string; tool_use_id?: string; tool_calls?: { tool_use_id: string }[] };
  }>(`${h.scenarioPath}.hooks.jsonl`).filter(call => call.input.session_id === gate.target.providerSessionId);
  expect(hooks.map(({ event, input, status, inProcess }) => [event, input.tool_use_id ?? input.tool_calls?.[0]?.tool_use_id, status, inProcess]))
    .toEqual(Object.keys(gate.operations).flatMap(id => [
      ["PreToolUse", id, 0, true], ["PostToolUse", id, 0, true], ["PostToolBatch", id, 0, true],
    ]));
}

/** Reach delivery with one real build, commit and push when earlier phases are incidental. */
export function finalPhaseRun(pullRequest = pullRequestSession(), ...after: ScenarioSession[]) {
  return {
    files: prdWithClosedPhases("phase-1-return-intake.md", "phase-2b-store-credit.md"),
    sessions: [landingSession("src/dashboard.txt"), pullRequest, ...after],
  };
}

/** The pull-request session that opens a pull request ready for review. */
export function pullRequestSession(number = 218, isDraft = false): ScenarioSession {
  return { actions: [{ openPullRequest: { number, isDraft } }, { result: `Opened #${number}.` }, { exit: 0 }] };
}

/** Resolves once `condition` holds, polling every 25 ms; fails after `ms`. */
export async function waitFor(condition: () => boolean | Promise<boolean>, ms = 20_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error("Timed out waiting.");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export function readWorktreeFile(harness: Harness, path: string): string | undefined {
  const full = join(harness.engine.worktreePath, path);
  return existsSync(full) ? readFileSync(full, "utf8") : undefined;
}

/** The `build-preflight` skill in the sandbox's Claude configuration; without it, a run starts with no preflight (AC-PREFLIGHT-05). */
export function installPreflightSkill(sandboxRoot: string): void {
  const directory = join(sandboxRoot, "claude-config", "skills", "build-preflight");
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "SKILL.md"), "---\nname: build-preflight\ndescription: Kiln test fixture\n---\n# build-preflight\n");
}
