// The copy a PRD's line reads, worked out against origin as it is now (Kiln Pick Up Work Built by
// Hand, "When origin has moved"): what Documents found and a finished run's page use, so they can
// differ from the home's line only by what changed on origin since the home's last fetch.

import { ensureObjects, gitError, originBranches, runGit, type OriginBranches } from "../engine/git-reads.js";
import { defaultBaseBranch, SETUP_TIMEOUT_MS } from "../engine/worktree-setup.js";
import { readBranchRefs } from "./branches.js";
import { lineCopy, refsAtOrigin, sharedBranchOf, type BranchRefs, type LineCopy, type LineCopyInput } from "./line-copy.js";

export interface LineAtOrigin {
  copy: LineCopy;
  refs: BranchRefs;
  /** The shared branch compared against, when it can be told. */
  shared?: string;
  /** Why origin couldn't be read or fetched from: nothing is left out then. */
  originError?: string;
}

/**
 * Asks origin, then chooses the copy: branches origin no longer has are left out, the base is read at
 * the tip just read, and a branch only origin has is fetched and read at its tip there, the choice
 * made again when it moved. Writes no ref.
 *
 *   const { copy } = await lineAtOrigin({ git, cwd, directory: "docs/changes/return-labels", otherRunBranches: new Set() })
 */
export async function lineAtOrigin(input: Omit<LineCopyInput, "refs" | "shared"> & { origin?: { ok: true; value: OriginBranches } | { ok: false; error: string } }): Promise<LineAtOrigin> {
  const { git, cwd } = input;
  const origin = input.origin ?? await originBranches(git, cwd);
  const read = await readBranchRefs(git, cwd);
  if (!origin.ok) {
    const shared = await sharedBranchOf(git, cwd, new Set(read.remote.keys()));
    return { copy: await lineCopy({ ...input, refs: read, shared }), refs: read, ...(shared ? { shared } : {}), originError: origin.error };
  }
  const shared = defaultBaseBranch(origin.value) || undefined;
  const base = shared ?? input.record?.settings.baseBranch;
  let originError: string | undefined;
  const fetched = async (tip: string): Promise<boolean> => {
    const failed = await ensureObjects(git, cwd, tip, SETUP_TIMEOUT_MS);
    if (failed) originError ??= `Couldn’t reach origin: ${gitError(failed)}`;
    return !failed;
  };
  const baseTip = base ? origin.value.branches.get(base) : undefined;
  let refs = refsAtOrigin(read, origin.value, baseTip === undefined || await fetched(baseTip) ? base : undefined);
  // A delivered head nobody here has fetched: without it, work pushed to the pull request from elsewhere reads as later work.
  for (const head of new Set((input.deliveries ?? []).flatMap(one => one.heads))) await ensureObjects(git, cwd, head, SETUP_TIMEOUT_MS);
  for (;;) {
    const copy = await lineCopy({ ...input, refs, shared });
    const moved = copy.holding.flatMap(one => {
      const tip = origin.value.branches.get(one.name);
      return !refs.local.has(one.name) && tip !== undefined && tip !== one.tip ? [{ ...one, tip }] : [];
    });
    const remote = new Map(refs.remote);
    let changed = false;
    for (const one of moved) {
      if (!await fetched(one.tip)) continue;
      const date = await runGit(git, cwd, ["show", "-s", "--format=%ct", one.tip]);
      remote.set(one.name, { ...one, date: Number(date.stdout.trim()) || one.date });
      changed = true;
    }
    if (!changed) return { copy, refs, ...(shared ? { shared } : {}), ...(originError ? { originError } : {}) };
    refs = { local: refs.local, remote };
  }
}
