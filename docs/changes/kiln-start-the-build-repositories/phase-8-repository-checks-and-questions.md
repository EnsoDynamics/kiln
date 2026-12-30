# Phase 8: Keep every repository's needs and questions right as things change

**Closed:** 2026-12-27
**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “The Repository Check” and “The Start Card”
**Model tier:** standard

## Summary

Say each repository's real needs at once, at both starts, and ask where a repository is whenever its checkout is gone. Keep the list, the start card and the person's answers right when the plan changes, a check fails or is replaced, or a missing folder comes back.

## Acceptance criteria covered

AC-LIST-01 (completes it; owned by phase 1), AC-LIST-04 (completes it; owned by phase 1), AC-CARD-01 (completes it; owned by phase 1), AC-HOLD-01 (completes it; owned by phase 1), AC-HOLD-02 (completes it; owned by phase 1), AC-HOLD-03 (completes it; owned by phase 1), AC-HOLD-04 (completes it; owned by phase 1), AC-PLAN-01 (completes it; owned by phase 1), AC-SAME-01 (completes it; owned by phase 2)

## What the audit found missing

- **AC-LIST-01, AC-PLAN-01, AC-CARD-01** When the phase documents change at the final review and the person then sends feedback, or presses **Recheck the documents** with a stakeholder review that no longer matches, a repository they newly name is not listed until the session ends or a page connects. `engine.ts::leaveReview` keeps the changed names but starts a check only if one was already running. A PRD that was in one repository shows no list and no line at all.
- **AC-LIST-01, AC-CARD-01** The same list and line are absent when a one-repository plan comes to name several and the next check fails or returns before it reads them. `engine.ts::buildRepositories` leaves out the plan's names once any earlier check has finished and nothing is kept in `requirements.repositories`.
- **AC-CARD-01** After an answer, the card can count a repository nothing has read as ready, with a blank branch (“3 from develop, 1 from ”). `review-repositories.ts::showAnswer` clears the row's needs without marking it `unread`, and a check that then fails never reaches `take`.
- **AC-LIST-04** While the plan can't be read at the final review, **Change** answers ok and does nothing, because `engine.ts::readReview` returns before `take`.
- **AC-HOLD-01** On an existing branch, a folder standing where the worktree would go isn't said when another worktree has the branch but Kiln can't use it: it is another PRD's, was left half made, or its folder now holds something else. `repository-check.ts::readFound` works out `adopted` before `classifyBranch` has judged that worktree. The need appears only after the first one is settled.
- **AC-HOLD-01** On a run with a new branch, the same folder isn't checked while the row asks where the repository is or which checkout to use, so that need too appears only after the answer (`repository-check.ts::checkRepositories`).
- **AC-HOLD-01** `repository-check.ts::readExistingBranch` returns before `start-from.ts::readRepository` when the base branch isn't on origin or is the feature branch, so uncommitted files Kiln can't read in the branch's worktree aren't said beside the base need.
- **AC-HOLD-01** The row says to move a checkout where there is none. When git still lists a worktree whose folder was replaced by a plain one, `worktree-setup.ts::checkoutHolding`, called from `repository-check.ts::readFolderContents`, treats the `prunable` record as a real checkout. The way out is clearing git's record and what stands in the folder.
- **AC-HOLD-01, AC-HOLD-03** When **Start the build** made the branch in a repository and then stopped, and its checkout is later moved or deleted, the row says “Couldn't reach origin: spawn … ENOENT” and that Kiln couldn't list its worktrees, with no question and no clone command. `repository-finding.ts::resolveNames` returns the recorded entry, by address or by folder name, without checking that its checkout is there. A start from finished documents after a Start that stopped partway goes through the same code. `repository-check.ts::madeCommit` also adds a need about the branch while origin is unread.
- **AC-HOLD-02** When a newer check replaces one still running, the terminal prints “Kiln couldn't read … while searching for checkouts (Kiln is stopping).” `engine.ts::readReview` prints the stopped search's lines before its result is dropped.
- **AC-HOLD-02** Pressing **Change** can open the question with an error about a folder refused earlier. `engine.ts::locateAtReview` keeps a refused answer for a row that isn't asking, and `changeLocationAtReview` doesn't clear it.
- **AC-HOLD-02** While the check after an answer runs, another answer, **Change**, a base branch or the tick to bring a branch up to date is refused as if another instruction owned control. `engine.ts::locateAtReview` waits for its check inside the `locate-repository` instruction, where the design has a newer check replace one still running.
- **AC-HOLD-02, AC-HOLD-04** While feedback is worked in and the session's own stop asks about a repository the list also asks about, an answer goes only to the stop (`engine.ts`, the `locate-repository` case, to `locateAtStop`). The row and the card go on asking, and nothing checks that repository again.
- **AC-HOLD-04** No check runs when the final review comes back through **Start** on the Folder missing page. `engine.ts::runBranchStart` ends without `checkOpeningReview`, which `leaveFolderMissing` calls, so an old “doesn't exist” problem keeps holding the start. The page itself stays as it is.
- **AC-SAME-01** Before a start on an existing branch whose own plan can't be read (its origin doesn't answer, or the branch is checked out in the person's own checkout), a repository Kiln asks about, or whose named folder is gone, drops off the list, the card's line and the merge questions, with its question and clone command. With no other repository besides the PRD's, the whole list goes, and the PRD repository's own origin need with it. `start-from.ts::existingBranchPreview` leaves `asking`, `named` and `unusable` empty there, and `engine.ts::locatingRepositories`, `namedRows` and `missingStartRepositories` read only the preview.
- **AC-SAME-01** Before a start on an existing branch, a press that finds a checkout gone shows an origin need and a Feature branch error, with no question or clone command until **Check again**. `existingBranchPreview` takes the repository as found before the press before it looks at what the names reach now, and `engine.ts::start` doesn't look the names up again on an existing branch.
- **AC-SAME-01** Before a start on an existing branch, when the PRD's repository is the only one found, `engine.ts::existingBranchFields` checks the one-repository **Worktree** folder, a field the page doesn't show for several repositories. A problem there can't be settled where the card's link leads, and one with the chosen workspace folder isn't said. It counts only `preview.repositories`, not `asking` or `unusable`.
- **AC-SAME-01** Before a start on an existing branch that has its worktrees already, an origin that can't be read makes the card also say that the workspace folder is in the way and to choose a new one. `existingBranchPreview` gives that repository no `worktree`, so `existingBranchFields` takes its own worktree for something else.
- **AC-SAME-01** Two named folders with the same reason give two needs with the same text, and `StartCard.svelte` keys its list by need and text, so Svelte would refuse the duplicate key and the card would fail to draw. This was read in the code, not run; `start-card.ts::startHolds` keeps both on purpose.

## Phase dependencies

6 (the repository check and its ways out), 7 (the start card's rows before a start)
