# Phase 6: Say everything each repository needs, with a way out that works

**Closed:** 2026-12-27

**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “The Repository Check”, “A Branch Name Already in Use” and “Starting the Build”
**Model tier:** standard

## Summary

Make the repository check find every need at each check, keep one repository's trouble from hiding the others, and give each need an action the person can take. Keep the answers, buttons and offers in the Branch section usable while anything there is still open.

## Acceptance criteria covered

AC-LIST-01 (completes it; owned by phase 1), AC-LIST-03 (completes it; owned by phase 1), AC-HOLD-01 (completes it; owned by phase 1), AC-HOLD-02 (completes it; owned by phase 1), AC-HOLD-03 (completes it; owned by phase 1), AC-HOLD-04 (completes it; owned by phase 1), AC-TAKEN-02 (completes it; owned by phase 1), AC-TAKEN-03 (completes it; owned by phase 1), AC-SETUP-04 (completes it; owned by phase 2)

## What the audit found missing

- **AC-LIST-01** When the first check at a final review fails or returns early, the whole list disappears. `review-repositories.ts::run` marks the check finished although nothing was read, so `engine.ts::buildRepositories` drops the plan's names and returns `[]`. Two ways in: a check that throws (next entry), and `engine.ts::readReview` returning on a `resolvePrdPath` problem without calling `take`.
- **AC-HOLD-01** One file system error rejects the check for every repository, so all the other needs are lost. `repository-cloning.ts::cloneOffers` calls `readdirSync(parent)` unguarded, from `repository-check.ts::checkRepositories` and, before a start from finished documents, from `engine.ts::runFieldChecks`. `realPathOfNearestAncestor` on another PRD's recorded checkout can throw in `start-from.ts::classifyBranch` and `branch-name-in-use.ts::readBranchNameInUse`.
- **AC-HOLD-01** An origin that answers `ls-remote` but can't be fetched from is a need only at the press. `repository-check.ts::readFound` calls `fetchIfMissing` only when `input.press` is set, so the card shows nothing until then and **Check again** clears the need. A start from finished documents holds on it at every check (`worktree-setup.ts::checkFields`).
- **AC-HOLD-01** Some reasons on an existing branch don't say what to do before checking again. `repository-check.ts::readExistingBranch` passes on, unchanged, reasons from `start-from.ts::classifyBranch` and `readRepository`: a branch that shares no history with the base, and each “couldn't read”, “couldn't list”, “couldn't compare” and “couldn't count” reason.
- **AC-HOLD-01** `repository-check.ts::readExistingBranch` returns as soon as the feature branch is also the chosen base, so nothing else wrong with that branch is said until another base is chosen: it is checked out in the person's own checkout, it is another PRD's, its local copy is behind or has diverged, or git can't list the worktrees.
- **AC-HOLD-01** `repository-check.ts::readFolderContents` says “Move that checkout” for any worktree the target folder is inside. That is the wrong way out in two states. When the run's own PRD worktree is the workspace folder, or holds it (a **Worktree** field set to `<parent>/.worktrees/<PRD folder>`, or an existing branch's worktree there), moving it breaks the run. When the record is a locked one whose folder is gone, there is nothing to move: git reports no `prunable` for it, and `classifyBranch` already has the unlock-and-prune words.
- **AC-HOLD-02** `engine.ts::readReview` drops the terminal lines a start from finished documents prints to explain why a checkout wasn't found: Kiln no longer remembers an answer and why, or couldn't read a folder while searching. At the review it ignores `runStartChecks`' `lines`; during feedback it calls `resolvePlanRepositories` with no `say`.
- **AC-HOLD-02** When git fails while an answer is checked, giving the same folder again from the page never checks it again. `local-server.ts::locateAtStop` answers 503 with neither `retryWithNewCommand` nor `operation`, so `view/src/lib/api.ts::sendInstruction` sends the same command ID each time and gets the saved failure back until the page is reloaded.
- **AC-HOLD-03** Before a start from finished documents that an earlier Start left partly set up, the question's folder field, **Use this folder** and **Check again** are disabled. `engine.ts::settingMoments` works out `branchFixed: "bases"` from `plannedRepositories`, which leaves out a repository Kiln is asking about, so the Branch row closes and `BranchSettings.svelte` disables `RepositoryQuestion`.
- **AC-HOLD-04** No check runs when the final review comes back after a missing PRD worktree folder is put back. `engine.ts::leaveFolderMissing` prepares and decides, and `decideNextActivity` returns the review without `checkOpeningReview`, so no repository has been read and the old “doesn't exist” problem keeps holding the start. The Folder missing page itself stays as it is.
- **AC-LIST-03** A repository a session was adding when Kiln stopped, after git made the branch, still shows its base as a choice, and Kiln's own branch there reads as someone else's. `worktree-setup.ts::isUnsettled` counts only entries of kind `named`, which decides `repository-check.ts::baseIsFixed`, `madeCommit` and `build-setup.ts::settleUnfinishedSetup`.
- **AC-TAKEN-02** Once every listed base is fixed, the row's **Check again** under the rename command is disabled: `engine.ts::settingMoments` sets `basesOpen` only while some base isn't fixed, and `BranchSettings.svelte` passes the closed row to `TakenBranch`. A stopped setup followed by someone pushing the name to origin reaches it.
- **AC-TAKEN-03** Kiln's own branch, still at the commit it was made at, is called a name already in use when the person's checkout or another worktree has it checked out. `repository-check.ts::readFound` relies on `worktree-setup.ts::isOwnBranchAt`, which requires that no worktree has the branch, and the row then tells the person to rename it. `build-setup.ts::cutBranch` has the right words for this state (“Switch that folder to another branch”). The technical design's “in no worktree” states the rule without a reason for departing from the criterion, so it changes too. A branch that has moved, or whose name is on origin, stays in use as now.
- **AC-SETUP-04** The offer to bring an existing branch up to date can't be seen or unticked once every listed base is fixed, though the next press still applies it. It has the same cause as AC-TAKEN-02 above: `BranchSettings.svelte` draws the offer only while the Branch row is open. A setup that stops after making the last repository's local branch from origin's reaches it.
- **AC-SETUP-04** **Start the build** doesn't pause on a branch that moved since the last check the person waited for in two states. `review-repositories.ts::remember` forgets a repository a later waited check couldn't read. It also has nothing to compare for a branch Kiln cut there in a setup that stopped, because `repository-check.ts::readFound` gives that row no `preview`; someone's commit on it then goes into the build unsaid.
- **AC-SETUP-04** With no `preview`, a worktree git finished there although a hook failed is used by the next press without the row showing it or its count of uncommitted files.

## Phase dependencies

3 (branch ownership and stopped setups), 5 (the repository check and its rows)
