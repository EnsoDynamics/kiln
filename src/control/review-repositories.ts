// What the final review can tell a terminal, including while the controller is closed.
import type { Engine } from "../engine/engine.js";
import { readPlanAt } from "../engine/plan-reading.js";
import { besideAddressPath, planNames } from "../engine/plan-repositories.js";
import { readRepositoryName, sameAddressPath } from "../plan/repository-names.js";
import { baseSetAt, phasesNaming, savedBase, unreadRepositories } from "../engine/repository-check.js";
import { repositoriesStand } from "../engine/start-card.js";
import { branchHolds, otherPrdWarning, RENAMES_ON_ORIGIN } from "../engine/taken-branch-words.js";
import { expandHome } from "../engine/worktree-setup.js";
import type { PrdRecord } from "../state/records.js";
import { commandText } from "./result.js";
import { NEW_COMMAND_ID } from "./waiver-facts.js";

function savedReview(record: PrdRecord) {
  const state = record.requirements;
  if (!state) return false;
  if (state.phase === "final_review") return true;
  const review = state.review;
  return state.phase === "stages" && review?.kind === "final"
    && (review.feedbackSentAt === undefined || state.afterFinalFeedback !== undefined)
    && !state.stages.some(stage => stage.task === "stage" && stage.startedAt >= (review.refreshedAt ?? review.readySince));
}

/** Saved choices survive a restart. The checks, including their commands, belong to the live controller. */
export function reviewFacts(record: PrdRecord, canonical: string, engine?: Engine, control?: ReturnType<Engine["controlView"]>) {
  const liveRows = engine?.buildRepositories;
  if (liveRows ? liveRows.length < 2 : !savedReview(record)) return null;
  const prd = record.repositories.find(row => row.kind === "prd");
  const read = !engine && record.prdDirectory && readPlanAt(expandHome(prd?.worktreePath ?? record.settings.worktreePath), record.prdDirectory);
  const saved = record.requirements?.repositories;
  const reviewed = record.requirements?.reviewedPhases;
  // While feedback is worked in, a session may have left the plan half written.
  const planned = read && read.ok && (record.requirements?.phase === "final_review" || !reviewed) ? read.plan.phases : reviewed ?? [];
  const phases = engine?.buildPhases ?? planned;
  const holdsPrd = (name: string) => readRepositoryName(name).kind === "folder" && !!prd && sameAddressPath(besideAddressPath(prd.mainCheckoutPath, name) ?? "", prd.github);
  const rows = liveRows ?? unreadRepositories(record.repositories,
    { listed: saved, names: planNames(phases, record.repository.name).map(one => one.name).filter(name => !holdsPrd(name)) }, address => savedBase(saved, record.settings.bases, address));
  if (rows.length < 2) return null;
  const checking = engine?.checkingRepositories;
  const finished = engine?.reviewRepositories.finished;
  const pause = engine?.reviewRepositories.paused;
  // As the page's list of branches: none while Kiln asks about the checkout, or with no branch to choose. Closed, Kiln has read no origin, so it says only what is fixed.
  const canChoose = (row: (typeof rows)[number]) => !row.baseFixed && (engine ? engine.buildRepositoriesOpen && !row.question && !!row.baseBranches?.length : row.addressPath !== undefined);
  function next(name: string, ...args: string[]) {
    // While feedback is worked in, check-again reads again what stopped its session, never the repositories.
    const offered = name !== "check-again" || engine?.reviewStop === "final";
    const argv = offered && control?.controls.some(one => one.name === name && one.available)
      ? ["kiln", name, canonical, ...args, "--only-if-status-matches", control.token, "--command-id", NEW_COMMAND_ID] : null;
    return { next_argv: argv, next_command: argv && commandText(argv) };
  }
  return {
    checking: checking !== undefined,
    line: !engine ? "Kiln checks the repositories once it is open." : repositoriesStand(rows, { ...(checking === undefined ? {} : { checking }), existingBranch: record.start?.from === "existing" }),
    reason: pause ? `${pause.detail} ${pause.caution}` : record.requirements?.finalBuildRefusal ?? null,
    repositories: rows.map(row => ({
      address_path: row.addressPath ?? null, label: row.label, holds_prd: row.kind === "prd",
      phases: phasesNaming(phases, row),
      checkout_folder: row.mainCheckoutPath ?? null, located_by: row.located ?? null,
      base_branch: row.baseBranch || null, base_branches: row.baseBranches ?? null,
      base_can_change: canChoose(row), base_set: row.baseFixed ? baseSetAt(row) : null,
      needs: !finished || row.unread ? null : row.needs.map(need => {
        const question = need.kind === "where" || need.kind === "which" ? row.question : undefined;
        const locate = (folder: string) => next("locate-repository", question!.repository, folder);
        const { taken } = need;
        const other = taken?.otherPrd;
        return {
          kind: need.kind, text: need.text, other_prd: other?.feature ?? null, warning: other ? otherPrdWarning(other) : null,
          taken_branch: taken ? { name: taken.branch, where: taken.where, base_branch: taken.commits?.base ?? null, commits_not_in_base: taken.commits?.count ?? null, last_commit_at: taken.commits?.last ?? null, renames_on_origin: taken.renamesOnOrigin } : null,
          git_command: taken?.command ?? question?.clone?.command ?? null, clone_folder: question?.clone?.folder ?? null,
          checkouts: question?.checkouts.map(c => ({ ...c, remembered: !!c.remembered, ...(c.pickable ? locate(c.folder) : {}) })),
          ...(question ? locate(question.clone?.folder ?? "<folder>") : (need.kind === "base" || need.anotherBase) && canChoose(row)
            ? next("settings", "--repository", row.addressPath!, "--base-branch", "<branch>") : next("check-again")),
        };
      }),
    })),
  };
}

/** Text status uses the same paths and executable instructions as JSON. */
export function reviewText(review: ReturnType<typeof reviewFacts> | undefined, now = new Date()): string | undefined {
  if (!review) return;
  const lines = [`Repositories: ${review.line}`];
  if (review.reason) lines.push(review.reason);
  for (const row of review.repositories) {
    lines.push(`  ${row.address_path ?? row.label} (${row.phases.length ? "phases " + row.phases.join(", ") : "no phases"}) — ${row.checkout_folder ?? "checkout unknown"} — ${row.base_branch ?? "base unknown"} (${row.base_can_change ? "can change" : row.base_set ? "fixed" : "can’t change now"})`);
    for (const need of row.needs ?? []) {
      lines.push(`    ${need.text}`);
      const taken = need.taken_branch;
      const holds = taken && `${row.label} already has a branch named ${taken.name}, ${branchHolds({ where: taken.where, ...(taken.base_branch === null ? {} : { commits: { base: taken.base_branch, count: taken.commits_not_in_base!, ...(taken.last_commit_at === null ? {} : { last: taken.last_commit_at }) } }) }, now)}`;
      for (const line of [holds, need.warning, taken?.renames_on_origin ? RENAMES_ON_ORIGIN : null, need.git_command, need.clone_folder, need.next_command]) if (line) lines.push(`    ${line}`);
      for (const c of need.checkouts ?? []) lines.push(`    ${c.next_command ?? c.folder}`);
    }
  }
  return lines.join("\n");
}
