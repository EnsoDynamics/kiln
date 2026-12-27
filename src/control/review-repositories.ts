// What the final review can tell a terminal, including while the controller is closed.
import type { Engine } from "../engine/engine.js";
import { readPlanAt } from "../engine/plan-reading.js";
import { planNames } from "../engine/plan-repositories.js";
import { baseSetAt, isNamed, savedBase, unreadRepositories } from "../engine/repository-check.js";
import { repositoriesStand } from "../engine/start-card.js";
import { otherPrdWarning } from "../engine/taken-branch-words.js";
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
  const phases = engine?.buildPhases ?? (read && read.ok ? read.plan.phases : []);
  const saved = record.requirements?.repositories;
  const rows = liveRows ?? unreadRepositories(record.repositories,
    [...saved ?? [], ...planNames(phases, record.repository.name).map(one => one.name)], address => savedBase(saved, record.settings.bases, address));
  if (rows.length < 2) return null;
  const checking = engine?.checkingRepositories;
  const finished = engine?.reviewRepositories.finished;
  const pause = engine?.reviewRepositories.paused;
  function next(name: string, ...args: string[]) {
    const argv = control?.controls.some(one => one.name === name && one.available)
      ? ["kiln", name, canonical, ...args, "--only-if-status-matches", control.token, "--command-id", NEW_COMMAND_ID] : null;
    return { next_argv: argv, next_command: argv && commandText(argv) };
  }
  return {
    checking: checking !== undefined,
    line: !engine ? "Kiln checks the repositories once it is open." : repositoriesStand(rows, { ...(checking === undefined ? {} : { checking }), existingBranch: record.start?.from === "existing" }),
    reason: pause ? `${pause.detail} ${pause.caution}` : record.requirements?.finalBuildRefusal ?? null,
    repositories: rows.map(row => ({
      address_path: row.addressPath ?? null, label: row.label, holds_prd: row.kind === "prd",
      phases: phases.filter(phase => phase.splitInto === undefined && (phase.repositories.length ? phase.repositories.some(name => isNamed(row, name)) : row.kind === "prd")).map(phase => phase.id),
      checkout_folder: row.mainCheckoutPath ?? null, located_by: row.located ?? null,
      base_branch: row.baseBranch || null, base_branches: row.baseBranches ?? null,
      base_can_change: !row.baseFixed && (!engine || engine.buildRepositoriesOpen), base_set: row.baseFixed ? baseSetAt(row) : null,
      needs: !finished ? null : row.needs.map(need => {
        const question = need.kind === "where" || need.kind === "which" ? row.question : undefined;
        const locate = (folder: string) => next("locate-repository", question!.repository, folder);
        const other = need.taken?.otherPrd;
        return {
          kind: need.kind, text: need.text, other_prd: other?.feature ?? null, warning: other ? otherPrdWarning(other) : null,
          git_command: need.taken?.command ?? question?.clone?.command ?? null, clone_folder: question?.clone?.folder ?? null,
          checkouts: question?.checkouts.map(c => ({ ...c, remembered: !!c.remembered, ...(c.pickable ? locate(c.folder) : {}) })),
          ...(question ? locate(question.clone?.folder ?? "<folder>") : need.kind === "base" && row.addressPath
            ? next("settings", "--repository", row.addressPath, "--base-branch", "<branch>") : next("check-again")),
        };
      }),
    })),
  };
}

/** Text status uses the same paths and executable instructions as JSON. */
export function reviewText(review: ReturnType<typeof reviewFacts> | undefined): string | undefined {
  if (!review) return;
  const lines = [`Repositories: ${review.line}`];
  if (review.reason) lines.push(review.reason);
  for (const row of review.repositories) {
    lines.push(`  ${row.address_path ?? row.label} (${row.phases.length ? "phases " + row.phases.join(", ") : "no phases"}) — ${row.checkout_folder ?? "checkout unknown"} — ${row.base_branch ?? "base unknown"} (${row.base_can_change ? "can change" : "fixed"})`);
    for (const need of row.needs ?? []) {
      lines.push(`    ${need.text}`);
      for (const line of [need.warning, need.git_command, need.clone_folder, need.next_command]) if (line) lines.push(`    ${line}`);
      for (const c of need.checkouts ?? []) lines.push(`    ${c.next_command ?? c.folder}`);
    }
  }
  return lines.join("\n");
}
