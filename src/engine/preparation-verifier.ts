import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readlinkSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { gitRead, remoteBase } from "./completed-plan-sources.js";
import { runGit, type GitContext } from "./git-reads.js";
import { shellWord } from "./reopen-check.js";
import { readGate } from "../live/gate.js";
import { captureOwnedProcesses } from "../live/owned-processes.js";
import { requireExited } from "../live/ownership.js";
import type { PrdRecord } from "../state/records.js";
import { mergeTargetKey, type CommandEvidence } from "../state/development-delivery.js";
import { preparationAttemptNeedsReconciliation, preparationDigest, type PreparationCheckpoint, type PreparationCheckAttempt } from "./preparation-state.js";

interface PreparationContext {
  record: PrdRecord;
  git: GitContext;
  save(): void;
  label?(name: string): string;
}
function inside(root: string, path: string): string {
  const canonical = realpathSync(path); const delta = relative(realpathSync(root), canonical);
  if (delta === ".." || delta.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute(delta)) throw new Error(`Preparation path escapes its assigned worktree: ${path}`);
  return canonical;
}
export async function preparationCheckpoint(context: PreparationContext): Promise<PreparationCheckpoint> {
  const { record, git } = context; const state = record.preparation!;
  const label = (name: string) => context.label?.(name) ?? name;
  const repositories: PreparationCheckpoint["repositories"] = [];
  for (const repo of record.repositories.filter(repo => repo.setupCompletedAt)) {
    const root = realpathSync(repo.worktreePath);
    if (root !== resolve(repo.worktreePath) || lstatSync(repo.worktreePath).isSymbolicLink()) throw new Error(`Restore the canonical assigned worktree ${repo.worktreePath}.`);
    const branch = (await gitRead(git, root, ["branch", "--show-current"])).trim();
    const head = (await gitRead(git, root, ["rev-parse", "HEAD"])).trim();
    const tree = (await gitRead(git, root, ["rev-parse", "HEAD^{tree}"])).trim();
    const index = await gitRead(git, root, ["status", "--porcelain=v1", "--untracked-files=all"]);
    if (branch !== record.settings.featureBranch || index.trim()) throw new Error(`Commit the prepared source and resolve conflicts in ${label(repo.name)} on its assigned branch before verification. Unrelated files remain intact.`);
    const origin = (await gitRead(git, root, ["config", "--get", "remote.origin.url"])).trim();
    const { parseGithubOrigin } = await import("../github-origin.js");
    const identity = parseGithubOrigin(origin);
    if (!identity || `${identity.owner}/${identity.name}`.toLowerCase() !== repo.github.toLowerCase()) throw new Error(`Repository identity changed in ${label(repo.name)}.`);
    const names = (await gitRead(git, root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])).split("\0").filter(Boolean).sort();
    const fingerprint = createHash("sha256");
    for (const name of names) {
      const path = resolve(root, name); inside(root, dirname(path)); const stat = lstatSync(path);
      if (!stat.isFile() && !stat.isSymbolicLink()) throw new Error(`Unsupported source entry ${label(repo.name)}/${name}.`);
      fingerprint.update(JSON.stringify([name, stat.mode, stat.isSymbolicLink() ? readlinkSync(path) : createHash("sha256").update(readFileSync(path)).digest("hex")]));
    }
    repositories.push({ name: repo.name, identity: repo.github, worktree: root, branch, head, tree, index, files: fingerprint.digest("hex") });
  }
  for (const binding of state.bindings) {
    const repo = record.repositories.find(repo => repo.name === binding.repository)!;
    if (!repo || repo.github !== binding.repositoryIdentity) throw new Error(`Preparation repository ${label(binding.repository)} is unavailable.`);
    const source = (await gitRead(git, repo.mainCheckoutPath, ["rev-parse", "--verify", "--end-of-options", `${binding.sourceRef}^{commit}`])).trim();
    if (source !== binding.sourceRevision) throw new Error(`Preparation source ${binding.sourceRef} moved. Reconcile the pinned source before retrying.`);
    const covered = await runGit(git, repo.worktreePath, ["merge-base", "--is-ancestor", binding.sourceRevision, "HEAD"]);
    if (covered.exitCode !== 0) throw new Error(`Integrate the pinned ${label(binding.repository)} source ${binding.sourceRevision} before dependent implementation.`);
    if (binding.authorization === "delivery_target") {
      const target = { repository: `github.com/${binding.repositoryIdentity}`.toLowerCase(), baseBranch: binding.baseBranch };
      if (!record.developmentAuthorization?.enabled || !record.developmentAuthorization.grants.some(grant => mergeTargetKey(grant.target) === mergeTargetKey(target) && grant.target.environment === undefined)) throw new Error(`The exact fresh-run target grant for ${label(binding.repository)}/${binding.baseBranch} is unavailable.`);
      const base = await remoteBase(git, repo.mainCheckoutPath, binding.baseBranch);
      if ((await runGit(git, repo.mainCheckoutPath, ["merge-base", "--is-ancestor", binding.sourceRevision, base])).exitCode !== 0 || (await runGit(git, repo.worktreePath, ["merge-base", "--is-ancestor", base, "HEAD"])).exitCode !== 0) throw new Error(`Verify the pinned preparation in origin/${binding.baseBranch} and synchronize ${label(binding.repository)}'s assigned branch before continuing.`);
    } else if (binding.destination !== "assigned_feature" && binding.destination !== record.settings.featureBranch) throw new Error("Preparation destination no longer matches the assigned branch.");
  }
  // Existing checkpoint records include this field. Agent-run tests depend on the prepared Git source.
  const environment = preparationDigest("agent-run-tests");
  return { id: preparationDigest({ repositories, environment }), repositories, environment };
}
export async function reconcilePreparationAttempt(attempt: PreparationCheckAttempt): Promise<void> {
  if (!attempt.pid || !attempt.processStartTime || !existsSync(attempt.gateDirectory)) throw new Error("Verification launch/process ownership is unresolved. Reconcile that check and its external effects before retrying preparation.");
  await requireExited({ pid: attempt.pid, processStartTime: attempt.processStartTime });
  let gate = readGate(attempt.gateDirectory);
  if (gate.obstacle || gate.processObservations?.length) {
    await captureOwnedProcesses(attempt.gateDirectory, attempt.pid, attempt.processStartTime);
    gate = readGate(attempt.gateDirectory);
  }
  if (gate.obstacle || gate.processObservations?.length) throw new Error(gate.obstacle ?? "Verification descendant ownership remains unresolved.");
  for (const process of gate.tracked) await requireExited({ pid: process.pid, processStartTime: process.startTime });
}
/** The agent's shell reports the tested revision and the test result in one tool call. */
export function preparationTestCommand(command: string): string {
  return `git diff --quiet HEAD && git rev-parse HEAD && ${command}`;
}

// Some shell tools report the session folder and put the worktree in an explicit cd.
function ranInDirectory(call: CommandEvidence, directory: string, command: string): boolean {
  const invocation = call.command.trim();
  if (resolve(call.cwd) === directory && invocation === command) return true;
  return [directory, relative(call.cwd, directory)].some(path =>
    path && invocation === `cd ${shellWord(path)} && ${command}`);
}

/** Legacy checkpoints also hashed the retired runner's environment. Git inputs remain comparable. */
export function samePreparedSource(current: PreparationCheckpoint, saved: PreparationCheckpoint): boolean {
  return preparationDigest(current.repositories) === preparationDigest(saved.repositories);
}

export async function verifyPreparation(context: PreparationContext, readCommands: () => Promise<CommandEvidence[]>, startedAt: string): Promise<void> {
  const state = context.record.preparation!;
  for (const attempt of state.attempts.filter(preparationAttemptNeedsReconciliation)) {
    await reconcilePreparationAttempt(attempt);
    throw new Error("The earlier verification process exited without a recorded result. Resume preparation to reconcile its external effects.");
  }
  const checkpoint = await preparationCheckpoint(context);
  const previous = state.verifiedCheckpoint;
  if (previous && !samePreparedSource(checkpoint, previous)) {
    throw new Error("Prepared source moved after verification. Resume preparation to check the current work.");
  }
  state.stage = "verification";
  state.checkpoint = checkpoint;
  context.save();
  if (!previous && state.bindings.some(binding => binding.checks.length)) {
    const commands = await readCommands();
    for (const binding of state.bindings) {
      const repository = checkpoint.repositories.find(repo => repo.name === binding.repository)!;
      for (const check of binding.checks) {
        const directory = inside(repository.worktree, resolve(repository.worktree, check.directory));
        const latest = commands.filter(call => ranInDirectory(call, directory, preparationTestCommand(check.command)) && Date.parse(call.calledAt) >= Date.parse(startedAt))
          .sort((a, b) => Date.parse(b.calledAt) - Date.parse(a.calledAt))[0];
        if (!latest?.resultAt || latest.outcome !== "success" || latest.output?.split(/\r?\n/, 1)[0]?.trim() !== repository.head) {
          throw new Error(`The preparation session has no passing result for ${check.command} on prepared commit ${repository.head} in ${repository.name}/${check.directory}. Resume preparation to complete the test.`);
        }
      }
    }
  }
  state.verifiedCheckpoint = checkpoint;
  context.save();
}
