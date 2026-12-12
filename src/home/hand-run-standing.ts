// Which whole-PRD audits were run by hand and still cover the work at a commit (Kiln Pick Up Work
// Built by Hand AC-HAND-01, AC-HAND-03; technical design, "Counting Audits Run by Hand"). The home's
// line, Start, and Continue on a finished run all read it here, so Kiln's first step is the step the
// line names. The rules are Kiln Home Next Step's AC-PATH-09: `handRunAudits` for the PRD's own
// repository, `unchangedElsewhere` for each other one the plan names.

import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { GitContext } from "../engine/git-reads.js";
import { besideAddressPath } from "../engine/plan-repositories.js";
import { repositoriesParent } from "../engine/repositories.js";
import type { PlannedPhase } from "../plan/phase-plan.js";
import { readRepositoryName, sameAddressPath } from "../plan/repository-names.js";
import { readBranchRefs } from "../requirements/branches.js";
import { cached, isCached, leavesAt, showAt } from "../requirements/commit-reads.js";
import { sharedBranchOf, tipsOf } from "../requirements/line-copy.js";
import { handRunAudits, unchangedElsewhere, type AuditCommit } from "./audits.js";

export interface HandRunStanding {
  delivery: { status: "done" | "to_come"; verdict?: AuditCommit };
  test: { status: "done" | "to_come"; recordedBy?: AuditCommit };
}

/** Another repository as the caller read it: its checkout, the branch's tip there, and its base's tip on origin. */
export interface AlsoTip { checkout: string; tip: string; baseTips: string[] }

export interface HandRunStandingInput {
  git: GitContext;
  /** The PRD's repository, and the commit read there. */
  cwd: string;
  tip: string;
  directory: string;
  /** The commits that hold other work: the base's copies, and the heads a confirmed merge delivered. */
  sharedTips: readonly string[];
  /** The other repositories the plan changes, as `repositoriesElsewhere` names them. */
  alsoRepositories: readonly string[];
  /** The branch the work is on, read in each other repository. */
  branch: string | undefined;
  /** Each other repository's commits, for a caller that read them; one without an entry leaves both audits to come. The home omits it and each checkout's refs are read. */
  alsoTips?: readonly AlsoTip[];
}

const standingKey = (input: Pick<HandRunStandingInput, "cwd" | "tip" | "directory" | "sharedTips">) => `audits\0${input.cwd}\0${input.tip}\0${input.sharedTips.join(",")}\0${input.directory}`;
/** Whether the slow history walk behind `handRunStanding` was already read for these commits, so a deferred scan can show its answer. */
export const handRunStandingRead = (input: Pick<HandRunStandingInput, "cwd" | "tip" | "directory" | "sharedTips">): boolean => isCached(standingKey(input));

const real = (path: string) => { try { return realpathSync(path); } catch { return path; } };

/**
 * The audits run by hand that cover the work at `tip`. Nothing counts unless every eligible phase is
 * closed there.
 *
 *   await handRunStanding({ git, cwd, tip: "9f3c…", directory, sharedTips, alsoRepositories: [], branch: "feature/return-labels" })
 *   // { delivery: { status: "done", verdict: { commit: "4c1e…", committedAt: "…", subject: "docs(return-labels): delivery audit complete (whole PRD)" } },
 *   //   test: { status: "to_come" } }
 */
export async function handRunStanding(input: HandRunStandingInput): Promise<HandRunStanding> {
  const { git, cwd, tip, directory } = input;
  const toCome: HandRunStanding = { delivery: { status: "to_come" }, test: { status: "to_come" } };
  const found = await cached(standingKey(input), async (): Promise<HandRunStanding> => {
    const at = await leavesAt(git, cwd, tip, directory);
    if (!at.phased || !at.leaves.every((leaf: PlannedPhase) => leaf.closed)) return toCome;
    const read = await handRunAudits({ git, cwd, tip, directory, shared: input.sharedTips, leaves: at.leaves, leavesAt: commit => leavesAt(git, cwd, commit, directory), testAudit: await showAt(git, cwd, tip, `${directory}/test-audit.md`) });
    if (read.delivery.status !== "done") return toCome;
    return { delivery: { status: "done", verdict: read.verdict! }, test: read.test.status === "done" ? { status: "done", recordedBy: read.recordedBy! } : { status: "to_come" } };
  });
  if (found.delivery.status !== "done") return found;
  // A change in another repository the plan names since the verdict leaves both to come, as one in this repository does.
  const checkouts = input.alsoRepositories.map(other => checkoutBeside(git, cwd, other));
  const entryOf = (checkout: string) => input.alsoTips?.find(one => real(one.checkout) === real(checkout));
  const sharedOf = async (other: string) => {
    const refs = await readBranchRefs(git, other);
    return [...new Set([...tipsOf(refs, await sharedBranchOf(git, other, new Set(refs.remote.keys()))), ...entryOf(other)?.baseTips ?? []])];
  };
  return await unchangedElsewhere({ git, checkouts, branch: input.branch, since: found.delivery.verdict!.committedAt, sharedOf, ...(input.alsoTips ? { tipOf: (checkout: string) => entryOf(checkout)?.tip } : {}) }) ? found : toCome;
}

/**
 * The other repositories a plan's `**Repositories:**` lines name, as the home's line names them before a run:
 * a folder name as written, an address path in lower case; the PRD's own drops out however it is written.
 */
export function repositoriesElsewhere(phases: readonly { repositories: readonly string[] }[], own: { name: string; address?: string | undefined }): string[] {
  const named = (written: string) => {
    const read = readRepositoryName(written);
    if (read.kind !== "path") return written;
    return own.address && sameAddressPath(read.addressPath, own.address) ? own.name : read.addressPath.toLowerCase();
  };
  return [...new Set(phases.flatMap(phase => phase.repositories.map(named)))].filter(one => one !== own.name);
}

/**
 * The checkout of another repository a plan names, beside this one as the engine finds it (`besideAddressPath`): the folder
 * whose origin has that address path, or, for a name that is no address, the folder of exactly that name. Undefined when none.
 */
export function checkoutBeside(git: GitContext, cwd: string, other: string): string | undefined {
  let parent: string;
  try { parent = repositoriesParent(cwd); } catch { return undefined; }
  let folders: string[];
  try { folders = readdirSync(parent); } catch { return undefined; }
  const wanted = other.toLowerCase();
  const byAddress = folders.find(folder => besideAddressPath(cwd, folder, git.env)?.toLowerCase() === wanted);
  const byName = folders.find(folder => folder === other.split("/").at(-1) && besideAddressPath(cwd, folder, git.env) === undefined && existsSync(join(parent, folder, ".git")));
  const found = byAddress ?? byName;
  return found ? join(parent, found) : undefined;
}
